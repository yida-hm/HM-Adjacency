import { mkdir, mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { THEME_KEY as APP_THEME_KEY } from '../src/ui/theme';
import { deriveKey, gatePage, ITERATIONS, lockBuild, openSealed, SALT, seal, THEME_KEY } from './password-gate.mjs';

const SLOW = 30_000; // each key takes PBKDF2's 600,000 rounds

describe('sealing the app', () => {
  it('opens with the right password, also with spaces round it, and not with a wrong one', async () => {
    const app = { js: 'console.log("app")', css: 'body{margin:0}' };
    const sealed = await seal(app, 'blue whale tuesday');
    expect(await openSealed(sealed, await deriveKey('  blue whale tuesday\n', SALT, ITERATIONS))).toEqual(app);
    await expect(openSealed(sealed, await deriveKey('blue whale', SALT, ITERATIONS))).rejects.toThrow();
  }, SLOW);

  it('makes the same key every time, so a remembered key still opens the next publish', async () => {
    const key = await deriveKey('blue whale tuesday', SALT, ITERATIONS);
    const raw = await crypto.subtle.exportKey('raw', key);
    const again = await crypto.subtle.importKey('raw', raw, 'AES-GCM', false, ['decrypt']);
    const next = await seal({ js: 'v2', css: '' }, 'blue whale tuesday');
    expect((await openSealed(next, again)).js).toBe('v2');
  }, SLOW);
});

describe('the sign-in page', () => {
  it('is a page whose script parses, pointing at the sealed file', () => {
    const page = gatePage('app-0123456789ab.bin');
    expect(page).toContain('"./app-0123456789ab.bin"');
    expect(page).toContain('name="robots" content="noindex, nofollow"');
    const scripts = [...page.matchAll(/<script(?: type="module")?>([\s\S]*?)<\/script>/g)].map((m) => m[1]);
    expect(scripts).toHaveLength(2);
    const AsyncFunction = (async () => {}).constructor;
    for (const s of scripts) expect(() => new AsyncFunction(s)).not.toThrow();
  });

  it('opens light or dark as the tool was last set', () => {
    expect(THEME_KEY).toBe(APP_THEME_KEY);
    expect(gatePage('app-0123456789ab.bin')).toContain(`THEME_KEY = ${JSON.stringify(APP_THEME_KEY)}`);
  });
});

describe('lockBuild', () => {
  let dir;
  afterEach(async () => { if (dir) await rm(dir, { recursive: true, force: true }); });

  async function fakeBuild(files) {
    dir = await mkdtemp(join(tmpdir(), 'hm-gate-'));
    await mkdir(join(dir, 'assets'));
    await writeFile(join(dir, 'index.html'),
      '<html><head><script type="module" crossorigin src="./assets/index-a1.js"></script>\n' +
      '<link rel="stylesheet" crossorigin href="./assets/index-b2.css"></head><body><div id="root"></div></body></html>');
    for (const [name, text] of Object.entries(files)) await writeFile(join(dir, 'assets', name), text);
    await writeFile(join(dir, 'icon-192.png'), 'png');
  }

  it('leaves only the sign-in page, the icon and the sealed app, which opens with the password', async () => {
    await fakeBuild({ 'index-a1.js': 'const secret = "PLAIN-APP-CODE";', 'index-b2.css': '.x{color:red}' });
    const { file } = await lockBuild(dir, 'blue whale tuesday');
    expect(file).toMatch(/^app-[0-9a-f]{12}\.bin$/);
    expect((await readdir(dir)).sort()).toEqual([file, 'icon-192.png', 'index.html'].sort());
    const page = await readFile(join(dir, 'index.html'), 'utf8');
    const sealed = await readFile(join(dir, file));
    expect(page).not.toContain('PLAIN-APP-CODE');
    expect(sealed.includes('PLAIN-APP-CODE')).toBe(false);
    expect(page).toContain(file);
    const app = await openSealed(sealed, await deriveKey('blue whale tuesday', SALT, ITERATIONS));
    expect(app).toEqual({ js: 'const secret = "PLAIN-APP-CODE";', css: '.x{color:red}' });
  }, SLOW);

  it('refuses a normal build, whose split-off files and fonts would stay readable', async () => {
    await fakeBuild({ 'index-a1.js': 'x', 'index-b2.css': 'y', 'hmBrief-c3.js': 'z', 'font.woff2': 'f' });
    await expect(lockBuild(dir, 'blue whale tuesday')).rejects.toThrow(/font\.woff2, hmBrief-c3\.js/);
  });

  it('refuses an empty password', async () => {
    await fakeBuild({ 'index-a1.js': 'x', 'index-b2.css': 'y' });
    await expect(lockBuild(dir, '   ')).rejects.toThrow(/empty/);
  });
});
