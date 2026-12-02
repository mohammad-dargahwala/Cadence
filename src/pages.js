'use strict';

/* Server-rendered sign-in pages: /login, /register and /account/password.
 * Plain HTML forms that POST back to the Worker, so they work before any of
 * the app's JavaScript loads and the password never touches page scripts.
 * Styled after the app's own dark sign-in card. */

const { MAX_NAME, MIN_PASSWORD, MAX_PASSWORD } = require('./auth');

const escape = (value) =>
  String(value == null ? '' : value).replace(/[&<>"']/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[ch]);

const STYLE = `
:root{color-scheme:dark;--bg:#0e1013;--card:rgba(255,255,255,.045);--card-b:rgba(255,255,255,.09);--pill:rgba(255,255,255,.06);
--fg:#f2f3f5;--fg2:rgba(242,243,245,.70);--fg3:rgba(242,243,245,.40);--accent:#4cd9b0;--accent2:#7cb4f5;--btn-fg:#0b0d10}
*{box-sizing:border-box}
html,body{margin:0;min-height:100%;background:var(--bg);color:var(--fg);font:400 14px/1.5 'Instrument Sans',system-ui,sans-serif}
body{min-height:100vh;display:grid;place-items:center;padding:32px 16px;
background:radial-gradient(60% 50% at 30% 20%,rgba(76,217,176,.10),transparent 70%),radial-gradient(50% 45% at 75% 80%,rgba(124,180,245,.09),transparent 70%),var(--bg)}
main{width:100%;max-width:360px;display:flex;flex-direction:column;align-items:center;gap:26px}
.brand{display:flex;align-items:center;gap:12px;text-decoration:none;color:inherit}
.brand i{width:30px;height:30px;border-radius:9px;background:var(--accent);box-shadow:0 8px 22px -4px rgba(76,217,176,.5)}
.brand b{display:block;font:600 15px/1 'Instrument Sans',sans-serif;letter-spacing:-.015em}
.brand small{display:block;margin-top:3px;font:400 10px/1 'IBM Plex Mono',monospace;color:var(--fg3);letter-spacing:.14em}
form{width:100%;display:flex;flex-direction:column;gap:16px;padding:26px;background:var(--card);border:1px solid var(--card-b);border-radius:18px;backdrop-filter:blur(20px)}
h1{margin:0;font:600 14px 'Instrument Sans',sans-serif}
.blurb{margin:-10px 0 0;font-size:12.5px;line-height:1.6;color:var(--fg2)}
label{display:flex;flex-direction:column;gap:9px;font:400 10px 'IBM Plex Mono',monospace;letter-spacing:.14em;color:var(--fg3);text-transform:uppercase}
input{height:44px;padding:0 16px;background:var(--pill);border:1px solid var(--card-b);border-radius:13px;color:var(--fg);font:400 15px 'Instrument Sans',sans-serif;letter-spacing:normal;text-transform:none;outline:none}
input:focus{border-color:var(--accent)}
.error{display:flex;align-items:center;gap:10px;margin:0;padding:11px 14px;border:1px solid var(--card-b);border-radius:13px;background:var(--pill);font-size:12px;color:var(--fg2)}
.error:before{content:'';width:7px;height:7px;flex:none;border-radius:999px;background:var(--accent2)}
button{height:44px;border:0;border-radius:13px;background:var(--accent);color:var(--btn-fg);font:600 13px 'Instrument Sans',sans-serif;cursor:pointer}
button:active{transform:scale(.97)}
.switch{margin:0;text-align:center;font-size:12px;color:var(--fg3)}
.switch a{color:var(--accent);font-weight:500;text-decoration:none}
.foot{margin:0;max-width:360px;text-align:center;font-size:11.5px;line-height:1.6;color:var(--fg3)}
`;

function page(title, inner, { status = 200, headers = {} } = {}) {
  const html =
    '<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">' +
    '<meta name="robots" content="noindex"><title>' + escape(title) + ' · Cadence</title>' +
    '<link rel="icon" type="image/svg+xml" href="/favicon.svg">' +
    '<link rel="preconnect" href="https://fonts.googleapis.com"><link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>' +
    '<link href="https://fonts.googleapis.com/css2?family=Instrument+Sans:wght@400;500;600&family=IBM+Plex+Mono:wght@400&display=swap" rel="stylesheet">' +
    '<style>' + STYLE + '</style></head><body><main>' +
    '<a class="brand" href="/login"><i></i><span><b>Cadence</b><small>POMODORO</small></span></a>' +
    inner +
    '</main></body></html>';
  return new Response(html, {
    status,
    headers: {
      'content-type': 'text/html; charset=utf-8',
      'cache-control': 'no-store',
      'x-frame-options': 'DENY',
      'referrer-policy': 'same-origin',
      ...headers,
    },
  });
}

const errorBlock = (error) => (error ? '<p class="error" role="alert">' + escape(error) + '</p>' : '');
const nextField = (next) => '<input type="hidden" name="next" value="' + escape(next) + '">';
const withNext = (path, next) => (next && next !== '/' ? path + '?next=' + encodeURIComponent(next) : path);

function loginPage(next, { error = '', name = '', status, headers } = {}) {
  return page(
    'Sign in',
    '<form method="post" action="/login">' +
      '<h1>Welcome back</h1><p class="blurb">Sign in to pick up your tasks, settings and focus history.</p>' +
      errorBlock(error) +
      '<label>Name<input name="name" autocomplete="username" autocapitalize="none" spellcheck="false" required maxlength="' + MAX_NAME + '" value="' + escape(name) + '"' + (name ? '' : ' autofocus') + '></label>' +
      '<label>Password<input name="password" type="password" autocomplete="current-password" required maxlength="' + MAX_PASSWORD + '"' + (name ? ' autofocus' : '') + '></label>' +
      nextField(next) +
      '<button type="submit">Sign in</button>' +
      '<p class="switch">No account yet? <a href="' + escape(withNext('/register', next)) + '">Create one</a></p>' +
      '</form>' +
      '<p class="foot">Had a PIN before? Enter it as your password once, then choose a new password.</p>',
    { status, headers }
  );
}

function registerPage(next, { error = '', name = '', status, headers } = {}) {
  return page(
    'Create an account',
    '<form method="post" action="/register">' +
      '<h1>Create an account</h1><p class="blurb">Pick a name and a password. Use them on any device to reach the same focus history.</p>' +
      errorBlock(error) +
      '<label>Name<input name="name" autocomplete="username" autocapitalize="none" spellcheck="false" required maxlength="' + MAX_NAME + '" value="' + escape(name) + '"' + (name ? '' : ' autofocus') + '></label>' +
      '<label>Password<input name="password" type="password" autocomplete="new-password" required minlength="' + MIN_PASSWORD + '" maxlength="' + MAX_PASSWORD + '"' + (name ? ' autofocus' : '') + '></label>' +
      '<label>Confirm password<input name="confirm" type="password" autocomplete="new-password" required minlength="' + MIN_PASSWORD + '" maxlength="' + MAX_PASSWORD + '"></label>' +
      nextField(next) +
      '<button type="submit">Create account</button>' +
      '<p class="switch">Already have an account? <a href="' + escape(withNext('/login', next)) + '">Sign in</a></p>' +
      '</form>' +
      '<p class="foot">Passwords need at least ' + MIN_PASSWORD + ' characters.</p>',
    { status, headers }
  );
}

function passwordPage(next, name, { error = '', status, headers } = {}) {
  return page(
    'Choose a password',
    '<form method="post" action="/account/password">' +
      '<h1>Choose a password</h1><p class="blurb">Cadence now uses passwords instead of PINs. Choose one for <strong>' + escape(name) + '</strong> to continue. Your PIN will stop working.</p>' +
      errorBlock(error) +
      '<input type="text" name="name" value="' + escape(name) + '" autocomplete="username" hidden readonly>' +
      '<label>New password<input name="password" type="password" autocomplete="new-password" required minlength="' + MIN_PASSWORD + '" maxlength="' + MAX_PASSWORD + '" autofocus></label>' +
      '<label>Confirm password<input name="confirm" type="password" autocomplete="new-password" required minlength="' + MIN_PASSWORD + '" maxlength="' + MAX_PASSWORD + '"></label>' +
      nextField(next) +
      '<button type="submit">Save password</button>' +
      '</form>' +
      '<form method="post" action="/logout" style="all:unset"><p class="switch"><button type="submit" style="all:unset;cursor:pointer;color:var(--accent);font-weight:500">Sign out</button></p></form>',
    { status, headers }
  );
}

module.exports = { escape, page, loginPage, registerPage, passwordPage };
