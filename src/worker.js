'use strict';

/* Cadence — Cloudflare Worker entrypoint.
 *
 * Every request reaches fetch() below (wrangler.toml sets
 * assets.run_worker_first = true), because the whole site sits behind
 * sign-in: only the sign-in pages, the favicon and the health check are
 * public. Static files in public/ are served from the Workers Assets binding
 * once a session checks out. D1 is the persistence layer. */

const store = require('./db');
const { analytics } = require('./analytics');
const auth = require('./auth');
const pages = require('./pages');
const { handleArtwork } = require('./artwork');
const timerStore = require('./timer');
const notion = require('./notion-sessions');

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const HOME = '/';

function json(data, status = 200, headers = {}) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { 'content-type': 'application/json', 'cache-control': 'no-store', ...headers },
  });
}

const text = (body, status, headers = {}) =>
  new Response(body, { status, headers: { 'content-type': 'text/plain; charset=utf-8', ...headers } });

const seeOther = (url, target, headers = {}) =>
  new Response(null, {
    status: 303,
    headers: { location: new URL(target, url).toString(), 'cache-control': 'no-store', ...headers },
  });

/* Sign-in, sign-out and API writes must come from this site. */
const sameOrigin = (request, url) =>
  request.headers.get('origin') === url.origin &&
  ['same-origin', null].includes(request.headers.get('sec-fetch-site'));

async function readJson(request) {
  try {
    return await request.json();
  } catch {
    return {};
  }
}

/** Reads a urlencoded form of at most `limit` bytes; null if it isn't one. */
async function readForm(request, limit = 4096) {
  if (!/^application\/x-www-form-urlencoded(?:;|$)/i.test(request.headers.get('content-type') || '')) return null;
  if (Number(request.headers.get('content-length')) > limit) return null;
  const raw = await request.text();
  if (raw.length > limit) return null;
  return new URLSearchParams(raw);
}

const clientIp = (request) => request.headers.get('cf-connecting-ip') || 'unknown';

/* ---------------------------------------------------------------- *
 * sign-in
 * ---------------------------------------------------------------- */

// Where to go after signing in: a path on this site, never another host.
function nextPath(value, url) {
  if (typeof value !== 'string' || !value.startsWith('/') || value.startsWith('//') || value.includes('\\')) return HOME;
  const target = new URL(value, url.origin);
  if (target.origin !== url.origin || /^\/(log(in|out)|register|account)\b/.test(target.pathname)) return HOME;
  return target.pathname + target.search;
}

const waitMessage = (wait) =>
  'Too many attempts. Try again in ' + Math.ceil(wait / 60) + ' minute' + (wait > 60 ? 's' : '') + '.';

async function loginRoute(request, url, env) {
  if (request.method === 'GET' || request.method === 'HEAD') {
    const next = nextPath(url.searchParams.get('next'), url);
    if (await auth.currentUser(request, env.DB).catch(() => null)) return seeOther(url, next);
    return pages.loginPage(next);
  }
  if (request.method !== 'POST') return text('Method not allowed', 405, { allow: 'GET, POST' });
  if (!sameOrigin(request, url)) return text('Sign in from this site.', 403);
  const form = await readForm(request);
  if (!form) return text('Invalid request.', 400);

  const name = (form.get('name') || '').trim().slice(0, auth.MAX_NAME);
  const password = (form.get('password') || '').slice(0, auth.MAX_PASSWORD);
  const next = nextPath(form.get('next'), url);
  const ip = clientIp(request);
  const rules = auth.signInRules(ip, name);
  try {
    const wait = await auth.lockedFor(env.DB, rules);
    if (wait) return pages.loginPage(next, { error: waitMessage(wait), name, status: 429, headers: { 'retry-after': String(wait) } });

    const user = name ? await store.findUserByName(env.DB, name) : null;
    const result = await auth.checkCredentials(user, password);
    if (!result) {
      await auth.recordAttempt(env.DB, rules);
      console.warn(JSON.stringify({ event: 'login_failed' }));
      return pages.loginPage(next, { error: 'Incorrect name or password.', name, status: 401 });
    }
    await auth.clearFailures(env.DB, ip);
    const token = await auth.createSession(env.DB, user);
    const target = result === 'legacy' ? '/account/password' + (next === HOME ? '' : '?next=' + encodeURIComponent(next)) : next;
    return seeOther(url, target, { 'set-cookie': auth.sessionCookie(token) });
  } catch (err) {
    console.error(JSON.stringify({ event: 'login_error', name: err.name, message: err.message }));
    return pages.loginPage(next, { error: 'Sign-in is unavailable right now. Please try again.', name, status: 503 });
  }
}

async function registerRoute(request, url, env) {
  if (request.method === 'GET' || request.method === 'HEAD') {
    const next = nextPath(url.searchParams.get('next'), url);
    if (await auth.currentUser(request, env.DB).catch(() => null)) return seeOther(url, next);
    return pages.registerPage(next);
  }
  if (request.method !== 'POST') return text('Method not allowed', 405, { allow: 'GET, POST' });
  if (!sameOrigin(request, url)) return text('Register from this site.', 403);
  const form = await readForm(request);
  if (!form) return text('Invalid request.', 400);

  const rawName = (form.get('name') || '').slice(0, 200);
  const password = form.get('password') || '';
  const next = nextPath(form.get('next'), url);
  const shown = rawName.trim().slice(0, auth.MAX_NAME);
  const fail = (error, status = 400, headers) => pages.registerPage(next, { error, name: shown, status, headers });

  const name = auth.validateName(rawName);
  if (!name) return fail('Enter a name of ' + auth.MAX_NAME + ' characters or fewer.');
  if (!auth.validatePassword(password)) return fail('Use a password of ' + auth.MIN_PASSWORD + ' to ' + auth.MAX_PASSWORD + ' characters.');
  if (password !== form.get('confirm')) return fail('The two passwords do not match.');

  const rules = auth.registerRules(clientIp(request), Number(env.REGISTER_LIMIT) || 0);
  try {
    const wait = await auth.lockedFor(env.DB, rules);
    if (wait) return fail(waitMessage(wait), 429, { 'retry-after': String(wait) });
    if (await store.findUserByName(env.DB, name)) return fail('That name is already taken.', 409);

    const passwordHash = await auth.hashPassword(password);
    const workspaceId = await store.createWorkspace(env.DB);
    let user;
    try {
      user = await store.createUser(env.DB, name, passwordHash, workspaceId);
    } catch (err) {
      // Lost a race for the same name between the check above and the insert.
      if (/UNIQUE/i.test(String(err && err.message))) return fail('That name is already taken.', 409);
      throw err;
    }
    await auth.recordAttempt(env.DB, rules);
    const token = await auth.createSession(env.DB, user);
    return seeOther(url, next, { 'set-cookie': auth.sessionCookie(token) });
  } catch (err) {
    console.error(JSON.stringify({ event: 'register_error', name: err.name, message: err.message }));
    return fail('Creating accounts is unavailable right now. Please try again.', 503);
  }
}

/* Accounts from the PIN era land here after signing in with their PIN. */
async function passwordRoute(request, url, env, user) {
  const next = nextPath(request.method === 'POST' ? null : url.searchParams.get('next'), url);
  if (!user.needsPassword) return seeOther(url, next);
  if (request.method === 'GET' || request.method === 'HEAD') return pages.passwordPage(next, user.name);
  if (request.method !== 'POST') return text('Method not allowed', 405, { allow: 'GET, POST' });
  if (!sameOrigin(request, url)) return text('Submit from this site.', 403);
  const form = await readForm(request);
  if (!form) return text('Invalid request.', 400);

  const target = nextPath(form.get('next'), url);
  const password = form.get('password') || '';
  if (!auth.validatePassword(password)) {
    return pages.passwordPage(target, user.name, { error: 'Use a password of ' + auth.MIN_PASSWORD + ' to ' + auth.MAX_PASSWORD + ' characters.', status: 400 });
  }
  if (password !== form.get('confirm')) {
    return pages.passwordPage(target, user.name, { error: 'The two passwords do not match.', status: 400 });
  }
  const passwordHash = await auth.hashPassword(password);
  await store.setPassword(env.DB, user.id, passwordHash);
  // The new password signs out every other device that held a PIN session.
  await auth.endAllSessions(env.DB, user.id);
  const token = await auth.createSession(env.DB, { id: user.id, passwordHash });
  return seeOther(url, target, { 'set-cookie': auth.sessionCookie(token) });
}

async function logoutRoute(request, url, env) {
  if (request.method !== 'POST') return seeOther(url, HOME);
  if (!sameOrigin(request, url)) return text('Sign out from this site.', 403);
  await auth.endSession(request, env.DB).catch(() => {});
  return seeOther(url, '/login', { 'set-cookie': auth.clearedCookie, 'clear-site-data': '"cache"' });
}

/* The app page, with the signed-in account written in ahead of sync.js so
 * the store knows whose workspace it is before it first renders. */
async function appPage(url, env, user) {
  const asset = await env.ASSETS.fetch(new URL('/Pomodoro.dc.html', url));
  if (!asset.ok) return asset;
  const account = JSON.stringify({ name: user.name, workspaceId: user.workspaceId }).replace(/</g, '\\u003c');
  const html = (await asset.text()).replace(
    '<script src="./sync.js"></script>',
    '<script>window.CADENCE_ACCOUNT=' + account + ';</script>\n<script src="./sync.js"></script>'
  );
  return new Response(html, {
    headers: { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store', 'x-frame-options': 'DENY' },
  });
}

/* ---------------------------------------------------------------- *
 * workspace routes
 * ---------------------------------------------------------------- */

/** Full pull. `since` lets a returning tab fetch only new session events. */
async function handleState(env, workspaceId, url) {
  const since = Number(url.searchParams.get('since')) || 0;
  const settings = await store.getSettings(env.DB, workspaceId);
  return json({
    workspaceId,
    serverTime: Date.now(),
    sessions: await notion.readSessions(env, workspaceId, { since }),
    tasks: await store.getTasks(env.DB, workspaceId),
    settings: settings ? settings.payload : null,
    settingsUpdatedAt: settings ? settings.updatedAt : 0,
  });
}

/** Append-only session push. Idempotent: replaying the same client-generated
 *  ids is a no-op, so an unreliable network can retry without double-counting. */
async function handleSessions(request, env, workspaceId, ctx) {
  const body = await readJson(request);
  const raw = Array.isArray(body.sessions) ? body.sessions : [];
  if (raw.length > 500) return json({ error: 'too_many_sessions' }, 413);

  const clean = [];
  for (const s of raw) {
    if (!s || !UUID_RE.test(String(s.id || ''))) continue;
    if (!['focus', 'short', 'long'].includes(s.mode)) continue;
    if (!DATE_RE.test(String(s.localDate || ''))) continue;
    const seconds = Number(s.seconds);
    if (!Number.isFinite(seconds) || seconds < 0 || seconds > 24 * 3600) continue;
    clean.push({
      id: String(s.id),
      mode: s.mode,
      seconds,
      planned: Number(s.planned) || 0,
      completed: s.completed !== false,
      taskId: s.taskId ? String(s.taskId).slice(0, 64) : null,
      category: s.category ? String(s.category).slice(0, 80) : null,
      startedAt: Number(s.startedAt) || Date.now(),
      endedAt: Number(s.endedAt) || Date.now(),
      localDate: String(s.localDate),
      deviceId: s.deviceId ? String(s.deviceId).slice(0, 64) : null,
    });
  }

  const written = await store.insertSessions(env.DB, workspaceId, clean);
  if (written && notion.configured(env)) ctx.waitUntil(exportHistory(env, workspaceId));
  return json({ accepted: clean.length, written, rejected: raw.length - clean.length });
}

async function handleTasks(request, env, workspaceId) {
  const body = await readJson(request);
  const raw = Array.isArray(body.tasks) ? body.tasks : [];
  if (raw.length > 1000) return json({ error: 'too_many_tasks' }, 413);
  await store.putTasks(
    env.DB,
    workspaceId,
    raw.filter((t) => t && t.id != null)
  );
  return json({ tasks: await store.getTasks(env.DB, workspaceId) });
}

async function handleSettings(request, env, workspaceId) {
  const body = await readJson(request);
  const payload = body.settings;
  if (!payload || typeof payload !== 'object') return json({ error: 'bad_settings' }, 400);
  await store.putSettings(env.DB, workspaceId, payload, body.updatedAt);
  const saved = await store.getSettings(env.DB, workspaceId);
  return json({ settings: saved ? saved.payload : null, updatedAt: saved ? saved.updatedAt : 0 });
}

async function handleAnalytics(env, workspaceId, url) {
  const today = url.searchParams.get('today') || '';
  if (!DATE_RE.test(today)) return json({ error: 'bad_today' }, 400);
  return json(await analytics(env, workspaceId, today, { goal: url.searchParams.get('goal') }));
}

async function handleTimer(request, env, workspaceId, ctx) {
  if (request.method === 'GET') return json({ timer: await timerStore.getTimer(env.DB, workspaceId), serverTime: Date.now() });
  const body = await readJson(request);
  const timer = timerStore.cleanTimer(body.timer);
  if (!timer || (body.baseChangeId !== null && !UUID_RE.test(body.baseChangeId || ''))) return json({ error: 'bad_timer' }, 400);
  const session = body.session || null;
  if (session && (!UUID_RE.test(session.id || '') || !['focus','short','long'].includes(session.mode) ||
      !Number.isFinite(session.seconds) || session.seconds < 0 || session.seconds > 10800 ||
      !Number.isFinite(session.planned) || session.planned < session.seconds || session.planned > 10800 ||
      !Number.isFinite(session.startedAt) || !Number.isFinite(session.endedAt) ||
      !DATE_RE.test(session.localDate || '') || session.id === timer.id)) return json({ error: 'bad_session' }, 400);
  const result = await timerStore.putTimer(env.DB, workspaceId, timer, body.baseChangeId, session);
  if (session && result.accepted && notion.configured(env)) ctx.waitUntil(exportHistory(env, workspaceId));
  return json({ ...result, serverTime: Date.now() }, result.accepted ? 200 : 409);
}

/* ---------------------------------------------------------------- *
 * router
 * ---------------------------------------------------------------- */

const WORKSPACE_ROUTE = /^\/api\/workspaces\/([^/]+)\/(state|sessions|tasks|settings|analytics|timer)$/;

async function exportHistory(env, workspaceId) {
  try {
    await notion.exportPending(env, workspaceId);
  } catch (error) {
    console.error('[notion sessions]', error.message);
  }
}

// Served without a session: the sign-in pages need the icon, and uptime checks need health.
const PUBLIC_ROUTES = new Set(['/favicon.svg', '/favicon.ico', '/api/health']);

async function route(request, env, url, ctx) {
  const pathname = url.pathname.replace(/\/+$/, '') || '/';
  const method = request.method;
  const read = method === 'GET' || method === 'HEAD';

  if (pathname === '/login') return loginRoute(request, url, env);
  if (pathname === '/register') return registerRoute(request, url, env);
  if (pathname === '/logout') return logoutRoute(request, url, env);

  if (PUBLIC_ROUTES.has(pathname)) {
    if (pathname === '/api/health') return json({ ok: true, at: Date.now() });
    if (pathname === '/favicon.ico') return new Response(null, { status: 204 });
    // Production's asset store has handed this back as application/octet-stream, which
    // browsers will not render as an icon, so the type is set here rather than trusted.
    const icon = await env.ASSETS.fetch(request);
    if (!icon.ok) return icon;
    const headers = new Headers(icon.headers);
    headers.set('content-type', 'image/svg+xml');
    return new Response(icon.body, { status: icon.status, headers });
  }

  const user = await auth.currentUser(request, env.DB).catch((err) => {
    console.error(JSON.stringify({ event: 'session_check_failed', name: err.name, message: err.message }));
    return null;
  });
  if (!user) {
    if (!read || pathname.startsWith('/api/')) return json({ error: 'signed_out', signIn: '/login' }, 401);
    return seeOther(url, pathname === '/' ? '/login' : '/login?next=' + encodeURIComponent(url.pathname + url.search));
  }

  // An account still on its old PIN has to choose a password before anything else.
  if (pathname === '/account/password') return passwordRoute(request, url, env, user);
  if (user.needsPassword) {
    if (!read || pathname.startsWith('/api/')) return json({ error: 'password_required' }, 403);
    return seeOther(url, '/account/password');
  }

  if (pathname.startsWith('/api/')) {
    if (!read && !sameOrigin(request, url)) return json({ error: 'cross_site' }, 403);

    if (pathname === '/api/me' && read) return json({ name: user.name, workspaceId: user.workspaceId });
    if (pathname === '/api/artwork' && (method === 'GET' || method === 'POST')) return handleArtwork(request);

    const wsMatch = pathname.match(WORKSPACE_ROUTE);
    if (wsMatch) {
      const [, workspaceId, resource] = wsMatch;
      if (!UUID_RE.test(workspaceId)) return json({ error: 'bad_workspace_id' }, 400);
      // The id in the path is no longer a credential on its own: it has to be this account's.
      if (workspaceId.toLowerCase() !== String(user.workspaceId).toLowerCase()) return json({ error: 'forbidden' }, 403);
      const workspace = await store.ensureWorkspace(env.DB, user.workspaceId);
      if (!workspace) return json({ error: 'no_such_workspace' }, 404);

      if (resource === 'state' && method === 'GET') return handleState(env, user.workspaceId, url);
      if (resource === 'sessions' && method === 'POST') return handleSessions(request, env, user.workspaceId, ctx);
      if (resource === 'tasks' && method === 'PUT') return handleTasks(request, env, user.workspaceId);
      if (resource === 'settings' && method === 'PUT') return handleSettings(request, env, user.workspaceId);
      if (resource === 'analytics' && method === 'GET') return handleAnalytics(env, user.workspaceId, url);
      if (resource === 'timer' && (method === 'GET' || method === 'PUT')) return handleTimer(request, env, user.workspaceId, ctx);
    }
    return json({ error: 'not_found' }, 404);
  }

  if (!read) return text('Method not allowed', 405, { allow: 'GET, HEAD' });
  if (pathname === '/') return appPage(url, env, user);
  if (/^\/Pomodoro\.dc(\.html)?$/.test(pathname)) return seeOther(url, '/');
  return env.ASSETS.fetch(request);
}

export default {
  async scheduled(_event, env, ctx) {
    ctx.waitUntil(exportHistory(env));
  },

  async fetch(request, env, ctx) {
    const url = new URL(request.url);
    try {
      return await route(request, env, url, ctx);
    } catch (err) {
      console.error('[worker]', request.method, url.pathname, err);
      return url.pathname.startsWith('/api/') ? json({ error: 'server_error' }, 500) : text('Something went wrong.', 500);
    }
  },
};
