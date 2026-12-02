'use strict';

/* End-to-end HTTP tests against the real Worker + local D1 emulation, driven
 * through `wrangler dev`. No Cloudflare account or network access needed —
 * `wrangler dev` runs entirely locally (Miniflare) unless given --remote. */

const assert = require('assert');
const crypto = require('crypto');
const path = require('path');
const fs = require('fs');
const os = require('os');
const { spawn, execFileSync } = require('child_process');

const ROOT = path.join(__dirname, '..');
const PORT = 8799;
const BASE = 'http://127.0.0.1:' + PORT;
const WRANGLER = process.platform === 'win32' ? 'npx.cmd' : 'npx';

let passed = 0;
const results = [];
function test(name, fn) {
  results.push({ name, fn });
}

// Each run gets its own local D1 state, so lockout counters and accounts from
// an earlier run can never leak into this one.
const PERSIST = fs.mkdtempSync(path.join(os.tmpdir(), 'cadence-api-'));
const COOKIE_NAME = '__Host-cadence_session';

const uuid = () => crypto.randomUUID();
const TODAY = '2026-08-18';
const PASSWORD = 'correct horse battery';

/** JSON API call as a same-site browser tab would make it. */
const j = (p, options = {}, cookie) =>
  fetch(
    BASE + p,
    Object.assign({}, options, {
      redirect: 'manual',
      headers: Object.assign(
        { 'Content-Type': 'application/json', Origin: BASE },
        cookie ? { Cookie: COOKIE_NAME + '=' + cookie } : {},
        options.headers || {}
      ),
    })
  ).then(async (r) => ({ status: r.status, body: await r.json().catch(() => null) }));

/** Raw request that does not follow redirects. */
const raw = (p, options = {}, cookie) =>
  fetch(BASE + p, Object.assign({ redirect: 'manual' }, options, {
    headers: Object.assign({}, cookie ? { Cookie: COOKIE_NAME + '=' + cookie } : {}, options.headers || {}),
  }));

function cookieFrom(res) {
  const all = res.headers.getSetCookie ? res.headers.getSetCookie() : [res.headers.get('set-cookie') || ''];
  for (const c of all) {
    const m = c.match(new RegExp('^' + COOKIE_NAME + '=([^;]*)'));
    if (m) return { value: m[1], header: c };
  }
  return null;
}

/** Posts a sign-in form. Returns { status, location, cookie, header, html }. */
async function postForm(p, fields, { cookie, origin = BASE } = {}) {
  const headers = { 'Content-Type': 'application/x-www-form-urlencoded' };
  if (origin) headers.Origin = origin;
  const r = await raw(p, { method: 'POST', headers, body: new URLSearchParams(fields).toString() }, cookie);
  const c = cookieFrom(r);
  return {
    status: r.status,
    location: r.headers.get('location'),
    retryAfter: r.headers.get('retry-after'),
    cookie: c && c.value,
    header: c && c.header,
    html: await r.text(),
  };
}

const register = (name, password = PASSWORD, extra = {}) =>
  postForm('/register', Object.assign({ name, password, confirm: password }, extra));
const login = (name, password = PASSWORD, extra = {}) => postForm('/login', Object.assign({ name, password }, extra));

/** A fresh signed-in account: { name, cookie, ws }. */
async function account() {
  const name = 'user-' + uuid().slice(0, 8);
  const r = await register(name);
  assert.strictEqual(r.status, 303, 'registration redirects');
  const me = await j('/api/me', {}, r.cookie);
  return { name, cookie: r.cookie, ws: me.body.workspaceId };
}

const session = (over) =>
  Object.assign(
    {
      id: uuid(),
      mode: 'focus',
      seconds: 1500,
      planned: 1500,
      completed: true,
      category: 'DEEP WORK',
      startedAt: Date.now() - 1500000,
      endedAt: Date.now(),
      localDate: TODAY,
    },
    over
  );

/** Runs SQL straight against the local D1 file. Goes through a temp --file
 *  rather than --command: on Windows, --command has to survive a cmd.exe
 *  shell hop that mangles quoting. */
function sql(statement) {
  const sqlFile = path.join(os.tmpdir(), 'cadence-sql-' + crypto.randomUUID() + '.sql');
  fs.writeFileSync(sqlFile, statement);
  try {
    const out = execFileSync(
      WRANGLER,
      ['wrangler', 'd1', 'execute', 'cadence', '--local', '--persist-to', PERSIST, '--json', '--file', sqlFile],
      { cwd: ROOT, encoding: 'utf8', shell: process.platform === 'win32' }
    );
    const parsed = JSON.parse(out);
    return (parsed[0] && parsed[0].results) || [];
  } finally {
    fs.unlinkSync(sqlFile);
  }
}

/* ------------------------------------------------------------------ *
 * the gate
 * ------------------------------------------------------------------ */

test('health check stays public', async () => {
  const r = await j('/api/health');
  assert.strictEqual(r.status, 200);
  assert.strictEqual(r.body.ok, true);
});

test('signed out, every page redirects to /login and every API call is 401', async () => {
  const root = await raw('/');
  assert.strictEqual(root.status, 303);
  assert.strictEqual(new URL(root.headers.get('location')).pathname, '/login');

  const page = await raw('/living-themes.html');
  assert.strictEqual(page.status, 303);
  assert.strictEqual(new URL(page.headers.get('location')).searchParams.get('next'), '/living-themes.html');

  assert.strictEqual((await raw('/sync.js')).status, 303, 'scripts are not public');
  assert.strictEqual((await raw('/desktop/Cadence-Desktop.zip')).status, 303, 'downloads are not public');
  assert.strictEqual((await j('/api/me')).status, 401);
  assert.strictEqual((await j('/api/workspaces/' + uuid() + '/state')).status, 401);
  assert.strictEqual((await j('/api/workspaces', { method: 'POST', body: '{}' })).status, 401, 'no anonymous workspaces');
});

test('the sign-in pages and the icon are public', async () => {
  const loginPage = await raw('/login');
  assert.strictEqual(loginPage.status, 200);
  const html = await loginPage.text();
  assert.ok(html.includes('action="/login"') && html.includes('type="password"'));
  assert.strictEqual(loginPage.headers.get('cache-control'), 'no-store');
  assert.strictEqual((await raw('/register')).status, 200);
  const icon = await raw('/favicon.svg');
  assert.strictEqual(icon.status, 200);
  assert.strictEqual(icon.headers.get('content-type'), 'image/svg+xml');
});

test('a forged cookie is refused', async () => {
  assert.strictEqual((await j('/api/me', {}, 'A'.repeat(43))).status, 401);
  assert.strictEqual((await j('/api/me', {}, 'not a token')).status, 401);
});

/* ------------------------------------------------------------------ *
 * accounts
 * ------------------------------------------------------------------ */

test('registering signs in with a hardened session cookie and a fresh workspace', async () => {
  const name = 'Ada-' + uuid().slice(0, 8);
  const r = await register(name);
  assert.strictEqual(r.status, 303);
  assert.strictEqual(new URL(r.location).pathname, '/');
  assert.match(r.cookie, /^[A-Za-z0-9_-]{43}$/);
  for (const flag of ['HttpOnly', 'Secure', 'SameSite=Strict', 'Path=/', 'Max-Age=43200']) {
    assert.ok(r.header.includes(flag), 'cookie has ' + flag);
  }
  const me = await j('/api/me', {}, r.cookie);
  assert.strictEqual(me.status, 200);
  assert.strictEqual(me.body.name, name);
  assert.match(me.body.workspaceId, /^[0-9a-f-]{36}$/);
});

test('the app page carries the signed-in account ahead of sync.js', async () => {
  const { name, cookie, ws } = await account();
  const r = await raw('/', {}, cookie);
  const html = await r.text();
  assert.strictEqual(r.status, 200);
  assert.ok(html.includes('<x-dc>'), 'design component root present');
  const at = html.indexOf('window.CADENCE_ACCOUNT=');
  assert.ok(at > 0 && at < html.indexOf('src="./sync.js"'), 'account is defined before the sync layer');
  assert.ok(html.includes(JSON.stringify({ name, workspaceId: ws })));
  assert.strictEqual((await raw('/sync.js', {}, cookie)).status, 200, 'assets load once signed in');
});

test('signing in resolves to the same workspace, case-insensitively', async () => {
  const name = 'Grace-' + uuid().slice(0, 8);
  const reg = await register(name);
  const first = (await j('/api/me', {}, reg.cookie)).body;

  const r = await login(name.toUpperCase());
  assert.strictEqual(r.status, 303);
  const me = (await j('/api/me', {}, r.cookie)).body;
  assert.strictEqual(me.workspaceId, first.workspaceId);
  assert.strictEqual(me.name, name, 'display casing is preserved as typed');
  assert.notStrictEqual(r.cookie, reg.cookie, 'each device gets its own session');
});

test('a taken name is refused regardless of casing', async () => {
  const name = 'Linus-' + uuid().slice(0, 8);
  await register(name);
  const dup = await register(name.toLowerCase());
  assert.strictEqual(dup.status, 409);
  assert.ok(dup.html.includes('already taken'));
  assert.strictEqual(dup.cookie, null);
});

test('a wrong password and an unknown name get the same answer', async () => {
  const name = 'Alan-' + uuid().slice(0, 8);
  await register(name);

  const wrong = await login(name, 'not the password');
  const missing = await login('nobody-' + uuid().slice(0, 8));
  for (const r of [wrong, missing]) {
    assert.strictEqual(r.status, 401);
    assert.strictEqual(r.cookie, null, 'no session on failure');
    assert.ok(r.html.includes('Incorrect name or password.'));
  }
  // A success clears this address's failure count for the tests that follow.
  assert.strictEqual((await login(name)).status, 303);
});

test('registration validates the name and password', async () => {
  const bad = async (fields) => (await postForm('/register', fields)).status;
  assert.strictEqual(await bad({ name: '   ', password: PASSWORD, confirm: PASSWORD }), 400);
  assert.strictEqual(await bad({ password: PASSWORD, confirm: PASSWORD }), 400);
  assert.strictEqual(await bad({ name: 'x'.repeat(41), password: PASSWORD, confirm: PASSWORD }), 400);
  assert.strictEqual(await bad({ name: 'Shorty', password: 'short', confirm: 'short' }), 400);
  assert.strictEqual(await bad({ name: 'Mismatch', password: PASSWORD, confirm: PASSWORD + '!' }), 400);
});

test('passwords are stored only as salted PBKDF2 hashes', async () => {
  const a = 'Vault-' + uuid().slice(0, 8);
  const b = 'Vault-' + uuid().slice(0, 8);
  await register(a);
  await register(b);
  const rows = sql(`SELECT name_lower, password_hash, pin_hash FROM users WHERE name_lower IN ('${a.toLowerCase()}', '${b.toLowerCase()}');`);
  assert.strictEqual(rows.length, 2);
  for (const row of rows) {
    assert.match(row.password_hash, /^pbkdf2-sha256\$100000\$[A-Za-z0-9+/=]+\$[A-Za-z0-9+/=]+$/);
    assert.ok(!row.password_hash.includes(PASSWORD));
    assert.strictEqual(row.pin_hash, null);
  }
  assert.notStrictEqual(rows[0].password_hash, rows[1].password_hash, 'salts must differ');
});

test('session tokens are stored only as hashes', async () => {
  const { cookie } = await account();
  const hash = crypto.createHash('sha256').update(cookie).digest('hex');
  assert.strictEqual(sql(`SELECT id FROM auth_sessions WHERE id = '${cookie}';`).length, 0);
  assert.strictEqual(sql(`SELECT id FROM auth_sessions WHERE id = '${hash}';`).length, 1);
});

test('sign-in and API writes must come from this site', async () => {
  const name = 'Origin-' + uuid().slice(0, 8);
  await register(name);
  assert.strictEqual((await postForm('/login', { name, password: PASSWORD }, { origin: null })).status, 403);
  assert.strictEqual((await postForm('/login', { name, password: PASSWORD }, { origin: 'https://evil.example' })).status, 403);
  assert.strictEqual((await postForm('/register', { name: 'x' + name, password: PASSWORD, confirm: PASSWORD }, { origin: 'https://evil.example' })).status, 403);

  const { cookie, ws } = await account();
  const cross = await j('/api/workspaces/' + ws + '/sessions', {
    method: 'POST',
    headers: { Origin: 'https://evil.example' },
    body: JSON.stringify({ sessions: [session()] }),
  }, cookie);
  assert.strictEqual(cross.status, 403);
  assert.strictEqual((await raw('/logout', { method: 'POST', headers: { Origin: 'https://evil.example' } }, cookie)).status, 403);
});

test('?next= returns to a page on this site and nowhere else', async () => {
  const name = 'Next-' + uuid().slice(0, 8);
  await register(name);
  const ok = await login(name, PASSWORD, { next: '/living-themes.html?scene=nebula' });
  assert.strictEqual(new URL(ok.location).pathname + new URL(ok.location).search, '/living-themes.html?scene=nebula');
  for (const next of ['//evil.example/', 'https://evil.example/', '/\\evil.example', '/logout']) {
    const r = await login(name, PASSWORD, { next });
    assert.strictEqual(r.location, BASE + '/', 'refused ' + next);
  }
});

test('signing out ends the session on the server', async () => {
  const { cookie } = await account();
  const r = await raw('/logout', { method: 'POST', headers: { Origin: BASE } }, cookie);
  assert.strictEqual(r.status, 303);
  assert.strictEqual(new URL(r.headers.get('location')).pathname, '/login');
  assert.ok(cookieFrom(r).header.includes('Max-Age=0'), 'cookie is cleared');
  assert.strictEqual((await j('/api/me', {}, cookie)).status, 401, 'the old token is dead');
});

test('an account can only reach its own workspace', async () => {
  const a = await account();
  const b = await account();
  assert.strictEqual((await j('/api/workspaces/' + b.ws + '/state', {}, a.cookie)).status, 403);
  const write = await j('/api/workspaces/' + b.ws + '/sessions', {
    method: 'POST',
    body: JSON.stringify({ sessions: [session()] }),
  }, a.cookie);
  assert.strictEqual(write.status, 403);
  assert.strictEqual((await j('/api/workspaces/not-a-uuid/state', {}, a.cookie)).status, 400);
});

test('a PIN-era account signs in with its PIN once, then must choose a password', async () => {
  const name = 'Legacy-' + uuid().slice(0, 8);
  const pin = '774411';
  const salt = crypto.randomBytes(16);
  const pinHash = salt.toString('hex') + ':' + crypto.createHash('sha256').update(Buffer.concat([salt, Buffer.from(pin)])).digest('hex');
  const ws = uuid();
  const now = Date.now();
  sql(
    `INSERT INTO workspaces (id, created_at, seen_at) VALUES ('${ws}', ${now}, ${now});` +
      `INSERT INTO users (id, name, name_lower, pin_hash, workspace_id, created_at) VALUES ('${uuid()}', '${name}', '${name.toLowerCase()}', '${pinHash}', '${ws}', ${now});`
  );

  const r = await login(name, pin);
  assert.strictEqual(r.status, 303);
  assert.strictEqual(new URL(r.location).pathname, '/account/password');
  const pinSession = r.cookie;

  const app = await raw('/', {}, pinSession);
  assert.strictEqual(new URL(app.headers.get('location')).pathname, '/account/password', 'the app waits for a password');
  assert.strictEqual((await j('/api/workspaces/' + ws + '/state', {}, pinSession)).status, 403);
  assert.strictEqual((await raw('/account/password', {}, pinSession)).status, 200);

  const mismatch = await postForm('/account/password', { password: PASSWORD, confirm: 'different!!' }, { cookie: pinSession });
  assert.strictEqual(mismatch.status, 400);

  const set = await postForm('/account/password', { password: PASSWORD, confirm: PASSWORD }, { cookie: pinSession });
  assert.strictEqual(set.status, 303);
  assert.ok(set.cookie && set.cookie !== pinSession, 'a new session replaces the PIN one');
  assert.strictEqual((await j('/api/me', {}, pinSession)).status, 401, 'PIN sessions end');
  assert.strictEqual((await j('/api/me', {}, set.cookie)).body.workspaceId, ws, 'history stays with the account');

  assert.strictEqual((await login(name, pin)).status, 401, 'the PIN no longer works');
  assert.strictEqual((await login(name)).status, 303, 'the new password does');
  assert.strictEqual(sql(`SELECT pin_hash FROM users WHERE name_lower = '${name.toLowerCase()}';`)[0].pin_hash, null);
});

/* ------------------------------------------------------------------ *
 * workspace data (unchanged behaviour, now behind a session)
 * ------------------------------------------------------------------ */

test('sessions round-trip and survive a fresh read', async () => {
  const { cookie, ws } = await account();
  const s = session();
  const post = await j('/api/workspaces/' + ws + '/sessions', { method: 'POST', body: JSON.stringify({ sessions: [s] }) }, cookie);
  assert.strictEqual(post.body.written, 1);

  const state = await j('/api/workspaces/' + ws + '/state', {}, cookie);
  assert.strictEqual(state.body.sessions.length, 1);
  assert.strictEqual(state.body.sessions[0].id, s.id);
  assert.strictEqual(state.body.sessions[0].seconds, 1500);
});

test('replaying the same session id never double-counts', async () => {
  const { cookie, ws } = await account();
  const s = session();
  const payload = { method: 'POST', body: JSON.stringify({ sessions: [s, s] }) };
  const first = await j('/api/workspaces/' + ws + '/sessions', payload, cookie);
  const second = await j('/api/workspaces/' + ws + '/sessions', payload, cookie);

  assert.strictEqual(first.body.written, 1, 'duplicate inside one batch collapses');
  assert.strictEqual(second.body.written, 0, 'retrying the whole batch is a no-op');

  const state = await j('/api/workspaces/' + ws + '/state', {}, cookie);
  assert.strictEqual(state.body.sessions.length, 1);
});

test('malformed sessions are rejected without poisoning the batch', async () => {
  const { cookie, ws } = await account();
  const r = await j('/api/workspaces/' + ws + '/sessions', {
    method: 'POST',
    body: JSON.stringify({
      sessions: [
        session(),
        session({ mode: 'nap' }),
        session({ localDate: 'yesterday' }),
        session({ seconds: -5 }),
        session({ seconds: 999999 }),
        { id: 'nope' },
      ],
    }),
  }, cookie);
  assert.strictEqual(r.body.written, 1);
  assert.strictEqual(r.body.rejected, 5);
});

test('analytics are computed server-side from the log', async () => {
  const { cookie, ws } = await account();
  await j('/api/workspaces/' + ws + '/sessions', {
    method: 'POST',
    body: JSON.stringify({
      sessions: [
        session({ seconds: 7200, category: 'DEEP WORK' }),
        session({ seconds: 4800, category: 'DESIGN' }),
        session({ seconds: 3600, localDate: '2026-08-17', category: 'ADMIN' }),
      ],
    }),
  }, cookie);

  const a = (await j('/api/workspaces/' + ws + '/analytics?today=' + TODAY, {}, cookie)).body;
  assert.strictEqual(a.focusToday.text, '3h 20m');
  assert.strictEqual(a.sessionsToday.count, 2);
  assert.strictEqual(a.streak.days, 2);
  assert.strictEqual(a.categories[0].name, 'DEEP WORK');
  assert.strictEqual(a.week.totalText, '4H 20M TOTAL');
});

test('analytics reject a missing or malformed date', async () => {
  const { cookie, ws } = await account();
  assert.strictEqual((await j('/api/workspaces/' + ws + '/analytics', {}, cookie)).status, 400);
  assert.strictEqual((await j('/api/workspaces/' + ws + '/analytics?today=18-08-2026', {}, cookie)).status, 400);
});

test('tasks merge last-write-wins and keep tombstones', async () => {
  const { cookie, ws } = await account();
  const id = uuid();
  const put = (tasks) => j('/api/workspaces/' + ws + '/tasks', { method: 'PUT', body: JSON.stringify({ tasks }) }, cookie);

  await put([{ id, name: 'Write memo', category: 'DEEP WORK', updatedAt: 1000 }]);
  const stale = await put([{ id, name: 'STALE', updatedAt: 500 }]);
  assert.strictEqual(stale.body.tasks[0].name, 'Write memo');

  const fresh = await put([{ id, name: 'Write memo v2', updatedAt: 2000 }]);
  assert.strictEqual(fresh.body.tasks[0].name, 'Write memo v2');

  const gone = await put([{ id, name: 'Write memo v2', deleted: true, updatedAt: 3000 }]);
  assert.strictEqual(gone.body.tasks[0].deleted, true, 'delete must replicate, not vanish');
});

test('settings persist and resist stale overwrites', async () => {
  const { cookie, ws } = await account();
  const settings = { durations: { focus: 50, short: 10, long: 20 }, autoStart: false, sound: true, theme: 'ember' };
  const put = (body) => j('/api/workspaces/' + ws + '/settings', { method: 'PUT', body: JSON.stringify(body) }, cookie);

  await put({ settings, updatedAt: 5000 });
  const stale = await put({ settings: { theme: 'mist' }, updatedAt: 100 });
  assert.strictEqual(stale.body.settings.theme, 'ember');

  const state = await j('/api/workspaces/' + ws + '/state', {}, cookie);
  assert.strictEqual(state.body.settings.durations.focus, 50);
  assert.strictEqual(state.body.settings.autoStart, false);
});

test('two devices on one account converge; another account stays isolated', async () => {
  const shared = await account();
  const phone = (await login(shared.name)).cookie;
  const other = await account();
  const post = (acct, cookie, s) =>
    j('/api/workspaces/' + acct.ws + '/sessions', { method: 'POST', body: JSON.stringify({ sessions: [s] }) }, cookie);

  await post(shared, shared.cookie, session({ seconds: 1500, deviceId: 'laptop' }));
  await post(shared, phone, session({ seconds: 900, deviceId: 'phone' }));
  await post(other, other.cookie, session({ seconds: 3600 }));

  const a = (await j('/api/workspaces/' + shared.ws + '/analytics?today=' + TODAY, {}, phone)).body;
  assert.strictEqual(a.sessionsToday.count, 2, 'both devices contribute');
  assert.strictEqual(a.focusToday.text, '40m');

  const b = (await j('/api/workspaces/' + other.ws + '/analytics?today=' + TODAY, {}, other.cookie)).body;
  assert.strictEqual(b.focusToday.text, '1h', 'other workspace must not leak in');
});

test('shared timer syncs progress, rejects stale transitions and records partial focus once', async () => {
  const acct = await account(), ws = acct.ws, c = acct.cookie;
  const endpoint = '/api/workspaces/' + ws + '/timer';
  assert.strictEqual((await j(endpoint, {}, c)).body.timer, null);
  const now = Date.now();
  const timer = { id: uuid(), changeId: uuid(), mode: 'focus', round: 3, planned: 1500,
    remaining: 900, running: true, deadline: now + 900000, startedAt: now - 600000,
    localDate: TODAY, category: 'DESIGN' };
  const put = (t, baseChangeId, session) => j(endpoint, { method: 'PUT', body: JSON.stringify({ timer: t, baseChangeId, session }) }, c);
  assert.strictEqual((await put(timer, null)).status, 200);
  const otherDevice = (await j(endpoint, {}, (await login(acct.name)).cookie)).body;
  assert.strictEqual(otherDevice.timer.round, 3);
  assert.strictEqual(otherDevice.timer.deadline, timer.deadline);
  const live = (await j('/api/workspaces/' + ws + '/analytics?today=' + TODAY, {}, c)).body;
  assert.strictEqual(live.focusToday.text, '10m');
  const paused = { ...timer, changeId: uuid(), running: false, deadline: 0 };
  assert.strictEqual((await put(paused, timer.changeId)).status, 200);
  assert.strictEqual((await put({ ...timer, changeId: uuid(), round: 1 }, timer.changeId)).status, 409);
  const next = { ...paused, id: uuid(), changeId: uuid(), mode: 'short', planned: 300, remaining: 300 };
  const partial = { id: timer.id, mode: 'focus', seconds: 600, planned: 1500, completed: false,
    startedAt: timer.startedAt, endedAt: now, localDate: TODAY, category: 'DESIGN' };
  const competing = await Promise.all([
    put(next, paused.changeId, partial),
    put({ ...next, id: uuid(), changeId: uuid() }, paused.changeId, partial)
  ]);
  assert.deepStrictEqual(competing.map(r => r.status).sort(), [200, 409]);
  const winner = competing.find(r => r.status === 200).body.timer;
  assert.strictEqual((await put(winner, paused.changeId, partial)).status, 200, 'lost-response retry is idempotent');
  const state = (await j('/api/workspaces/' + ws + '/state', {}, c)).body;
  assert.strictEqual(state.sessions.length, 1);
  assert.strictEqual(state.sessions[0].seconds, 600);
  const saved = (await j('/api/workspaces/' + ws + '/analytics?today=' + TODAY, {}, c)).body;
  assert.strictEqual(saved.focusToday.text, '10m');
  assert.strictEqual(saved.sessionsToday.count, 1);
  assert.strictEqual((await put({ ...winner, round: 9 }, winner.changeId)).status, 400);
  assert.strictEqual((await j('/api/workspaces/' + uuid() + '/timer', {}, c)).status, 403, 'another workspace is off limits');
  assert.strictEqual((await j(endpoint)).status, 401, 'signed out');
});

/* Keep this last: it locks this address out of signing in for 15 minutes. */
test('five failed sign-ins from one address pause sign-in', async () => {
  const name = 'Locked-' + uuid().slice(0, 8);
  await register(name);
  for (let i = 0; i < 5; i++) assert.strictEqual((await login(name, 'wrong password ' + i)).status, 401);
  const locked = await login(name);
  assert.strictEqual(locked.status, 429, 'even the right password waits');
  assert.ok(Number(locked.retryAfter) > 0);
  assert.ok(locked.html.includes('Too many attempts'));
  assert.strictEqual(locked.cookie, null);
});


/* ------------------------------------------------------------------ */

async function waitForServer(timeoutMs) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    try {
      const r = await fetch(BASE + '/api/health');
      if (r.ok) return;
    } catch {
      /* not up yet */
    }
    await new Promise((resolve) => setTimeout(resolve, 300));
  }
  throw new Error('wrangler dev did not become ready in time');
}

(async () => {
  const win = process.platform === 'win32';

  console.log('\napplying local D1 schema…');
  execFileSync(WRANGLER, ['wrangler', 'd1', 'migrations', 'apply', 'cadence', '--local', '--persist-to', PERSIST], {
    cwd: ROOT,
    stdio: 'inherit',
    shell: win,
  });

  console.log('\nstarting wrangler dev on :' + PORT + ' …');
  // REGISTER_LIMIT lifts the per-address cap on new accounts: every test here
  // registers from the same address.
  const proc = spawn(WRANGLER, ['wrangler', 'dev', '--port', String(PORT), '--ip', '127.0.0.1', '--persist-to', PERSIST, '--var', 'REGISTER_LIMIT:1000'], {
    cwd: ROOT,
    stdio: ['ignore', 'pipe', 'pipe'],
    shell: win,
    // Own process group, so the whole npx → wrangler → workerd tree can be stopped.
    detached: !win,
  });
  let log = '';
  proc.stdout.on('data', (d) => (log += d));
  proc.stderr.on('data', (d) => (log += d));

  try {
    await waitForServer(30000);
    console.log('\napi end-to-end (Worker + local D1)');

    for (const { name, fn } of results) {
      try {
        await fn();
        passed++;
        console.log('  ok  ' + name);
      } catch (err) {
        console.error('  FAIL  ' + name + '\n        ' + err.message);
        process.exitCode = 1;
      }
    }

    console.log('\n' + passed + '/' + results.length + ' api tests passed');
  } catch (err) {
    console.error('\n' + err.message);
    console.error(log.slice(-4000));
    process.exitCode = 1;
  } finally {
    // On Windows, proc is the cmd.exe shell wrapper (spawned with shell:true);
    // killing it alone leaves the actual wrangler/workerd process tree running.
    // taskkill /T walks the whole tree instead.
    if (win) {
      try {
        execFileSync('taskkill', ['/PID', String(proc.pid), '/T', '/F'], { stdio: 'ignore' });
      } catch {
        /* already gone */
      }
    } else {
      try {
        process.kill(-proc.pid, 'SIGTERM');
      } catch {
        proc.kill();
      }
    }
    proc.stdout.destroy();
    proc.stderr.destroy();
  }
})();
