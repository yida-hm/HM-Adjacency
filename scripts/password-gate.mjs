/**
 * The trial password gate for the published site.
 *
 * `lockBuild` takes a `vite build --mode locked` build (one JS file and one CSS file, with the fonts and images
 * inside them), encrypts both with a key made from the trial password, and replaces index.html with a sign-in page.
 * The site then holds only the sign-in page and the encrypted app: without the password there is nothing to read
 * or run. The app's source is still public on GitHub while the repository is public.
 *
 * Encryption: AES-GCM 256 with a key from PBKDF2-SHA-256 (600,000 rounds). The salt is fixed for this app, so the
 * key stays the same from one publish to the next and colleagues who ticked "Remember me" stay signed in until the
 * password changes.
 */
import { createHash } from 'node:crypto';
import { readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

export const SALT = 'HM Adjacency trial gate v1';
export const ITERATIONS = 600_000;
/** Where a signed-in browser keeps the key (localStorage with "Remember me", sessionStorage without). */
export const STORE = 'hm-adjacency-trial-key';
/** The tool's light or dark choice (src/ui/theme.ts), so the sign-in page matches it. */
export const THEME_KEY = 'hm-adjacency-theme';

// deriveKey and openSealed also run in the browser: gatePage() copies their source into the sign-in page.
// Keep them to plain JavaScript with no backticks and no imports.

/** The AES key for a password. Spaces at either end are ignored, so a pasted password still works. */
export async function deriveKey(password, salt, iterations) {
  const enc = new TextEncoder();
  const base = await crypto.subtle.importKey('raw', enc.encode(password.trim().normalize('NFC')), 'PBKDF2', false, ['deriveKey']);
  return crypto.subtle.deriveKey(
    { name: 'PBKDF2', hash: 'SHA-256', salt: enc.encode(salt), iterations },
    base, { name: 'AES-GCM', length: 256 }, true, ['encrypt', 'decrypt'],
  );
}

/** Decrypts a sealed file (12-byte IV, then the ciphertext) to the app: { js, css }. Throws on a wrong key. */
export async function openSealed(sealed, key) {
  const bytes = new Uint8Array(sealed);
  const plain = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: bytes.slice(0, 12) }, key, bytes.slice(12));
  return JSON.parse(new TextDecoder().decode(plain));
}

/** Encrypts the app ({ js, css }) with the password. */
export async function seal(app, password) {
  const key = await deriveKey(password, SALT, ITERATIONS);
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const data = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, new TextEncoder().encode(JSON.stringify(app))));
  const out = new Uint8Array(iv.length + data.length);
  out.set(iv);
  out.set(data, iv.length);
  return out;
}

/** The sign-in page. `bin` is the encrypted app's file name, next to index.html. */
export function gatePage(bin) {
  const constants = `const BIN = ${JSON.stringify(`./${bin}`)}, SALT = ${JSON.stringify(SALT)}, ITERATIONS = ${ITERATIONS}, STORE = ${JSON.stringify(STORE)};`;
  return `<!doctype html>
<html lang="en" class="gated">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex, nofollow">
<meta name="theme-color" content="#0D5C58">
<link rel="icon" href="./icon-192.png">
<title>HM Adjacency</title>
<script>
// Signed in before? Show "Opening" instead of the form while the app is decrypted. ?signout forgets the password.
// Also sets light or dark before anything is drawn.
(function () {
  var STORE = ${JSON.stringify(STORE)}, THEME_KEY = ${JSON.stringify(THEME_KEY)};
  try {
    if (/[?&]signout(=|&|$)/.test(location.search)) {
      localStorage.removeItem(STORE); sessionStorage.removeItem(STORE);
      history.replaceState(null, "", location.pathname + location.hash);
    }
    if (localStorage.getItem(STORE) || sessionStorage.getItem(STORE)) document.documentElement.classList.add("checking");
  } catch (e) {}
  var t = null;
  try { t = localStorage.getItem(THEME_KEY); } catch (e) {}
  if (t !== "light" && t !== "dark") t = window.matchMedia && matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light";
  document.documentElement.dataset.theme = t;
})();
</script>
<style>
html.gated {
  color-scheme: light;
  --bg: #f6f8fa; --card: #ffffff; --hair: #e3e7eb; --line: #c9cbcc; --ink: #111111; --ink-2: #3c3c3c; --mute: #6b6d6e;
  --navy: #0D5C58; --mid: #018961; --focus: #017A56; --primary: #017A56; --primary-hover: #0D5C58; --danger: #b3261e;
  --field: #ffffff; --shadow: rgba(13, 92, 88, .08);
}
html.gated[data-theme="dark"] {
  color-scheme: dark;
  --bg: #11161c; --card: #192028; --hair: #2a333d; --line: #46525e; --ink: #e7ebef; --ink-2: #c2c9d0; --mute: #8f9aa5;
  --navy: #d3ebe1; --mid: #4fc497; --focus: #7fd3b0; --primary: #0f7a57; --primary-hover: #13936a; --danger: #ff8f85;
  --field: #11161c; --shadow: rgba(0, 0, 0, .4);
}
html.gated, html.gated body { margin: 0; min-height: 100%; }
html.gated body {
  background: var(--bg); color: var(--ink);
  font-family: "HK Grotesk Pro", "HK Grotesk", "Hanken Grotesk", "Segoe UI", Roboto, Helvetica, Arial, sans-serif;
  font-size: 15px; font-variant-ligatures: no-common-ligatures;
}
#gate { min-height: 100vh; display: grid; place-items: center; padding: 24px; box-sizing: border-box; }
#gate form {
  width: min(380px, 100%); box-sizing: border-box; background: var(--card); border: 1px solid var(--hair); border-radius: 10px;
  padding: 26px 28px 22px; box-shadow: 0 1px 2px rgba(17, 17, 17, .04), 0 10px 28px var(--shadow);
}
#gate .brand { display: flex; align-items: center; gap: 10px; margin: -6px 0 16px -8px; }
#gate .brand img { width: 52px; height: 52px; }
html.gated[data-theme="dark"] #gate .brand img { width: 40px; height: 40px; margin: 0 4px 0 8px; border-radius: 8px; }
#gate h1 { margin: 0; font-size: 20px; font-weight: 600; color: var(--navy); }
#gate .brand small { display: block; margin-top: 1px; font-size: 13px; color: var(--mute); }
#gate .lead { margin: 0 0 18px; color: var(--ink-2); font-size: 14px; line-height: 1.45; }
#gate label[for="pw"] { display: block; margin-bottom: 6px; font-size: 13px; font-weight: 600; color: var(--navy); }
#gate input[type="password"] {
  width: 100%; box-sizing: border-box; padding: 9px 11px; font: inherit; color: var(--ink); background: var(--field);
  border: 1px solid var(--line); border-radius: 6px;
}
#gate input[type="password"]:focus { outline: 2px solid var(--mid); outline-offset: 1px; border-color: var(--focus); }
#gate .check { display: flex; align-items: center; gap: 8px; margin-top: 12px; font-size: 13px; color: var(--ink-2); }
#gate .msg { min-height: 20px; margin: 10px 0 8px; font-size: 13px; line-height: 1.4; color: var(--danger); }
#gate button {
  width: 100%; padding: 10px; font: inherit; font-weight: 600; color: #ffffff; background: var(--primary);
  border: 0; border-radius: 6px; cursor: pointer;
}
#gate button:hover:not(:disabled) { background: var(--primary-hover); }
#gate button:disabled { opacity: .75; cursor: progress; }
#gate .note { margin: 16px 0 0; padding-top: 14px; border-top: 1px solid var(--hair); font-size: 12px; line-height: 1.45; color: var(--mute); }
#gate .opening { display: none; margin: 4px 0 2px; color: var(--ink-2); }
html.checking #gate form > :not(.brand):not(.opening) { display: none; }
html.checking #gate .opening { display: block; }
</style>
</head>
<body>
<main id="gate">
  <form id="gate-form" autocomplete="on">
    <div class="brand">
      <img src="./icon-192.png" alt="">
      <div><h1>HM Adjacency</h1><small>Holmes Miller · trial</small></div>
    </div>
    <p class="opening">Opening…</p>
    <p class="lead">Enter the trial password you were given.</p>
    <label for="pw">Password</label>
    <input id="pw" name="password" type="password" autocomplete="current-password" required autofocus>
    <label class="check"><input id="remember" type="checkbox" checked> Remember me on this computer</label>
    <p id="msg" class="msg" role="alert"></p>
    <button id="go" type="submit">Open</button>
    <p class="note">The projects you make stay in this browser. Nothing you enter in the tool is sent anywhere.</p>
  </form>
</main>
<div id="root"></div>
<script type="module">
${constants}
${deriveKey.toString()}
${openSealed.toString()}
const $ = (id) => document.getElementById(id);
const sealed = fetch(BIN).then((r) => { if (!r.ok) throw new Error("HTTP " + r.status); return r.arrayBuffer(); });
const toB64 = (buf) => btoa(String.fromCharCode(...new Uint8Array(buf)));
const fromB64 = (text) => Uint8Array.from(atob(text), (c) => c.charCodeAt(0));
const say = (text) => { $("msg").textContent = text; };
function saved() { try { return localStorage.getItem(STORE) || sessionStorage.getItem(STORE); } catch (e) { return null; } }
function forget() { try { localStorage.removeItem(STORE); sessionStorage.removeItem(STORE); } catch (e) {} }
function showForm() { document.documentElement.classList.remove("checking"); $("pw").focus(); }

async function load() {
  try { return await sealed; } catch (e) {
    say("Couldn’t load the tool (" + e.message + "). Check your connection and reload the page.");
    return null;
  }
}

function start(app) {
  document.documentElement.classList.remove("gated", "checking");
  $("gate").remove();
  const style = document.createElement("style");
  style.textContent = app.css;
  document.head.append(style);
  const script = document.createElement("script");
  script.type = "module";
  script.textContent = app.js;
  document.body.append(script);
}

$("gate-form").addEventListener("submit", async (e) => {
  e.preventDefault();
  const pw = $("pw").value;
  if (!pw.trim()) return;
  $("go").disabled = true;
  $("go").textContent = "Opening…";
  say("");
  try {
    const buf = await load();
    if (!buf) return;
    const key = await deriveKey(pw, SALT, ITERATIONS);
    let app;
    try { app = await openSealed(buf, key); } catch (err) {
      say("That password isn’t right.");
      $("pw").select();
      return;
    }
    try {
      const raw = toB64(await crypto.subtle.exportKey("raw", key));
      ($("remember").checked ? localStorage : sessionStorage).setItem(STORE, raw);
    } catch (err) { /* private browsing: open without remembering */ }
    start(app);
  } finally {
    if ($("go")) { $("go").disabled = false; $("go").textContent = "Open"; }
  }
});

const remembered = saved();
if (remembered) {
  const buf = await load();
  let app = null;
  if (buf) {
    try {
      const key = await crypto.subtle.importKey("raw", fromB64(remembered), "AES-GCM", false, ["decrypt"]);
      app = await openSealed(buf, key);
    } catch (err) { forget(); }
  }
  if (app) start(app); else showForm();
}
</script>
</body>
</html>
`;
}

/**
 * Locks a `vite build --mode locked` build in `dir`: the JS and CSS go into one encrypted file
 * (app-<hash>.bin), assets/ is removed and index.html becomes the sign-in page. Returns the file name and size.
 */
export async function lockBuild(dir, password) {
  if (!password || !password.trim()) throw new Error('The trial password is empty.');
  const html = await readFile(join(dir, 'index.html'), 'utf8');
  const scripts = [...html.matchAll(/<script\b[^>]*\ssrc="\.\/([^"]+\.js)"[^>]*><\/script>/g)].map((m) => m[1]);
  const styles = [...html.matchAll(/<link\b[^>]*rel="stylesheet"[^>]*\shref="\.\/([^"]+\.css)"[^>]*>/g)].map((m) => m[1]);
  const notLocked = 'Build it with "vite build --mode locked" (npm run build:locked).';
  if (scripts.length !== 1) throw new Error(`Expected one script in ${dir}/index.html, found ${scripts.length}. ${notLocked}`);
  // Anything else in assets/ (split-off code, fonts, images) would be left readable without the password.
  const inPage = new Set([...scripts, ...styles]);
  const extra = (await readdir(join(dir, 'assets'))).filter((f) => !inPage.has(`assets/${f}`)).sort();
  if (extra.length) throw new Error(`These files would stay unlocked: ${extra.join(', ')}. ${notLocked}`);

  const app = {
    js: await readFile(join(dir, scripts[0]), 'utf8'),
    css: (await Promise.all(styles.map((s) => readFile(join(dir, s), 'utf8')))).join('\n'),
  };
  const sealed = await seal(app, password);
  const file = `app-${createHash('sha256').update(sealed).digest('hex').slice(0, 12)}.bin`;
  await rm(join(dir, 'assets'), { recursive: true, force: true });
  await writeFile(join(dir, file), sealed);
  await writeFile(join(dir, 'index.html'), gatePage(file));
  return { file, bytes: sealed.length };
}
