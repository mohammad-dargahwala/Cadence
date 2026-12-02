'use strict';

/* Sign-in for the whole site, modelled on the APUSH site's: a server-rendered
 * /login page, a password checked against a slow salted hash, and an
 * HttpOnly session cookie. Nothing but the sign-in pages is served without a
 * session. Cadence keeps self-registration, so each account has its own
 * password in D1 instead of one account set by Worker secrets.
 *
 * - Passwords are checked against a salted PBKDF2-SHA256 hash (100,000
 *   rounds, the Workers maximum) with a constant-time comparison. The hash is
 *   computed even for an unknown name, so a miss costs the same time.
 * - Sessions are random 256-bit tokens in a __Host- cookie (Secure, HttpOnly,
 *   SameSite=Strict). D1 stores only the token's SHA-256, so a database leak
 *   cannot be replayed as a cookie. Sessions end after 12 hours, on sign-out,
 *   or as soon as the account's password changes.
 * - Failed sign-ins are limited to 5 per IP address per 15 minutes and 30 per
 *   account per hour. New accounts are limited per IP address per hour.
 * - Accounts made before passwords existed still hold a salted SHA-256 PIN
 *   hash. That PIN signs them in once, straight to a page where they must
 *   choose a password; the PIN hash is then dropped. */

const encoder = new TextEncoder();
const ITERATIONS = 100000;
const SESSION_COOKIE = '__Host-cadence_session';
const SESSION_SECONDS = 12 * 60 * 60;
const IP_LIMIT = 5;
const IP_WINDOW = 15 * 60;
const ACCOUNT_LIMIT = 30;
const ACCOUNT_WINDOW = 60 * 60;
const REGISTER_LIMIT = 10;
const REGISTER_WINDOW = 60 * 60;

const MAX_NAME = 40;
const MIN_PASSWORD = 8;
const MAX_PASSWORD = 200;

const b64 = (bytes) => btoa(String.fromCharCode(...new Uint8Array(bytes)));
const unb64 = (text) => Uint8Array.from(atob(text), (ch) => ch.charCodeAt(0));
const b64url = (bytes) => b64(bytes).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const hex = (bytes) => Array.from(new Uint8Array(bytes), (b) => b.toString(16).padStart(2, '0')).join('');
const sha256 = async (text) => hex(await crypto.subtle.digest('SHA-256', encoder.encode(text)));
const now = () => Math.floor(Date.now() / 1000);

/* ------------------------------------------------------------------ *
 * input bounds
 * ------------------------------------------------------------------ */

function validateName(raw) {
  const name = String(raw == null ? '' : raw).trim();
  if (!name || name.length > MAX_NAME) return null;
  return name;
}

function validatePassword(raw) {
  const password = String(raw == null ? '' : raw);
  if (password.length < MIN_PASSWORD || password.length > MAX_PASSWORD) return null;
  return password;
}

/* ------------------------------------------------------------------ *
 * hashing
 * ------------------------------------------------------------------ */

function sameBytes(a, b) {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a[i] ^ b[i];
  return diff === 0;
}

async function derive(password, salt, iterations) {
  const key = await crypto.subtle.importKey('raw', encoder.encode(password), 'PBKDF2', false, ['deriveBits']);
  return new Uint8Array(
    await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt, iterations }, key, 256)
  );
}

/** 'pbkdf2-sha256$rounds$saltB64$hashB64' */
async function hashPassword(password) {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  return 'pbkdf2-sha256$' + ITERATIONS + '$' + b64(salt) + '$' + b64(await derive(password, salt, ITERATIONS));
}

// A well-formed dummy hash, so an unknown name costs the same time as a wrong password.
const DUMMY = 'pbkdf2-sha256$100000$AAAAAAAAAAAAAAAAAAAAAA==$AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA=';

async function passwordMatches(password, stored) {
  const [scheme, rounds, salt, expected] = String(stored).split('$');
  if (scheme !== 'pbkdf2-sha256' || !/^\d+$/.test(rounds) || Number(rounds) > ITERATIONS) return false;
  try {
    return sameBytes(await derive(password, unb64(salt), Number(rounds)), unb64(expected));
  } catch {
    return false;
  }
}

/* Legacy 'saltHex:sha256Hex' PIN hashes from the name + PIN era. */
async function pinMatches(pin, stored) {
  const [saltHex, expected] = String(stored || '').split(':');
  if (!saltHex || !expected || !/^\d{4,8}$/.test(pin) || !/^[0-9a-f]+$/i.test(saltHex)) return false;
  const salt = Uint8Array.from(saltHex.match(/../g), (h) => parseInt(h, 16));
  const pinBytes = encoder.encode(pin);
  const joined = new Uint8Array(salt.length + pinBytes.length);
  joined.set(salt);
  joined.set(pinBytes, salt.length);
  const actual = hex(await crypto.subtle.digest('SHA-256', joined));
  return sameBytes(encoder.encode(actual), encoder.encode(expected.toLowerCase()));
}

/**
 * Checks a sign-in. Returns 'ok', 'legacy' (signed in with an old PIN and
 * must now choose a password) or null. Always runs one PBKDF2 derivation.
 */
async function checkCredentials(user, password) {
  const ok = await passwordMatches(password, (user && user.passwordHash) || DUMMY);
  if (user && user.passwordHash) return ok ? 'ok' : null;
  if (user && user.pinHash && (await pinMatches(password, user.pinHash))) return 'legacy';
  return null;
}

/* ------------------------------------------------------------------ *
 * lockout
 * ------------------------------------------------------------------ */

const ipKey = (ip) => 'ip:' + ip;
const accountKey = (name) => 'user:' + String(name).toLowerCase();
const registerKey = (ip) => 'register:' + ip;

/** Seconds until every given [key, limit, window] allows another try, or 0. */
async function lockedFor(db, rules) {
  const t = now();
  const keys = rules.map((r) => r[0]);
  const { results } = await db
    .prepare('SELECT key, failures, window_start FROM login_attempts WHERE key IN (' + keys.map(() => '?').join(', ') + ')')
    .bind(...keys)
    .all();
  let wait = 0;
  for (const row of results || []) {
    const [, limit, windowLength] = rules.find((r) => r[0] === row.key);
    const ends = row.window_start + windowLength;
    if (row.failures >= limit && ends > t) wait = Math.max(wait, ends - t);
  }
  return wait;
}

async function recordAttempt(db, rules) {
  const t = now();
  const stmt = db.prepare(
    'INSERT INTO login_attempts (key, failures, window_start) VALUES (?, 1, ?) ON CONFLICT(key) DO UPDATE SET ' +
      'failures = CASE WHEN window_start + ? <= ? THEN 1 ELSE failures + 1 END, ' +
      'window_start = CASE WHEN window_start + ? <= ? THEN ? ELSE window_start END'
  );
  await db.batch(rules.map(([key, , windowLength]) => stmt.bind(key, t, windowLength, t, windowLength, t, t)));
}

const signInRules = (ip, name) => [
  [ipKey(ip), IP_LIMIT, IP_WINDOW],
  [accountKey(name), ACCOUNT_LIMIT, ACCOUNT_WINDOW],
];
const registerRules = (ip, limit) => [[registerKey(ip), limit || REGISTER_LIMIT, REGISTER_WINDOW]];

const clearFailures = (db, ip) => db.prepare('DELETE FROM login_attempts WHERE key = ?').bind(ipKey(ip)).run();

/* ------------------------------------------------------------------ *
 * sessions
 * ------------------------------------------------------------------ */

// Ties a session to the account's current credential: a new password signs every device out.
const credentialVersion = (user) => sha256(user.id + '\n' + (user.passwordHash || user.pinHash || '')).then((v) => v.slice(0, 32));

async function createSession(db, user) {
  const token = b64url(crypto.getRandomValues(new Uint8Array(32)));
  const t = now();
  await db.batch([
    db.prepare('DELETE FROM auth_sessions WHERE expires_at <= ?').bind(t),
    db
      .prepare('INSERT INTO auth_sessions (id, user_id, version, created_at, expires_at) VALUES (?, ?, ?, ?, ?)')
      .bind(await sha256(token), user.id, await credentialVersion(user), t, t + SESSION_SECONDS),
  ]);
  return token;
}

function tokenFrom(request) {
  for (const part of (request.headers.get('cookie') || '').split(';')) {
    const [name, ...value] = part.trim().split('=');
    if (name === SESSION_COOKIE && /^[A-Za-z0-9_-]{43}$/.test(value.join('='))) return value.join('=');
  }
  return null;
}

/** The signed-in account ({ id, name, workspaceId, needsPassword }), or null. */
async function currentUser(request, db) {
  const token = tokenFrom(request);
  if (!token || !db) return null;
  const row = await db
    .prepare(
      'SELECT s.version, s.expires_at, u.id, u.name, u.workspace_id, u.password_hash, u.pin_hash ' +
        'FROM auth_sessions s JOIN users u ON u.id = s.user_id WHERE s.id = ?'
    )
    .bind(await sha256(token))
    .first();
  if (!row || row.expires_at <= now()) return null;
  const user = {
    id: row.id,
    name: row.name,
    workspaceId: row.workspace_id,
    passwordHash: row.password_hash,
    pinHash: row.pin_hash,
  };
  if (row.version !== (await credentialVersion(user))) return null;
  return { id: user.id, name: user.name, workspaceId: user.workspaceId, needsPassword: !user.passwordHash };
}

async function endSession(request, db) {
  const token = tokenFrom(request);
  if (token && db) await db.prepare('DELETE FROM auth_sessions WHERE id = ?').bind(await sha256(token)).run();
}

const endAllSessions = (db, userId) => db.prepare('DELETE FROM auth_sessions WHERE user_id = ?').bind(userId).run();

const sessionCookie = (token) =>
  SESSION_COOKIE + '=' + token + '; Path=/; Max-Age=' + SESSION_SECONDS + '; Secure; HttpOnly; SameSite=Strict';
const clearedCookie = SESSION_COOKIE + '=; Path=/; Max-Age=0; Secure; HttpOnly; SameSite=Strict';

module.exports = {
  SESSION_COOKIE,
  SESSION_SECONDS,
  MAX_NAME,
  MIN_PASSWORD,
  MAX_PASSWORD,
  validateName,
  validatePassword,
  hashPassword,
  checkCredentials,
  lockedFor,
  recordAttempt,
  signInRules,
  registerRules,
  clearFailures,
  createSession,
  currentUser,
  endSession,
  endAllSessions,
  sessionCookie,
  clearedCookie,
};
