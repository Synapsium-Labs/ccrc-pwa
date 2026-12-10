// The BUILT listed libraries (interactive pages plan, wave LIB-1, Task LIB.4; design 2026-12-04 §3.3 "In the build" and
// "Offline"). Nothing in the source tree shows what the bundler and the PWA plugin emit, so this file runs the app's own
// `vite build` (its own config, into a temporary directory, as reader-built.test.ts does) and reads the output:
// - each listed file is one chunk of its own, named with the libraries' one prefix, whose text is the installed file's
//   text exactly: the shipped bytes still match the pinned digest;
// - no chunk the built index.html loads, nor any chunk reached from one through static `import` statements, holds a listed
//   file's text, so no library adds to the first paint;
// - the service worker precaches no library chunk (the parse and highlight worker chunks still are), and answers them by
//   one cache-first route whose pattern matches every library chunk's name and no other asset's;
// - that route keeps only an answer with status 200 whose content type names JavaScript, so the app's own HTML page,
//   which answers an address the server does not hold with 200, is never kept under a chunk's address.
// The build sets no `build.manifest`; chunks are found from the built index.html's module scripts and by content. A `?raw`
// import is emitted as a string literal with its quotes and newlines escaped, so a library chunk is found by importing
// each bare string module and hashing its default export (reader-built.test.ts's HASHER), and a library's text inside any
// other chunk by a marker: a window of the installed file's text made only of characters no escaping rewrites.
import { createHash } from 'node:crypto';
import { mkdtempSync, readFileSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { runInNewContext } from 'node:vm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { LISTED_FILES, type ListedFile } from '../src/docs/mockup/libraries';

const PWA = path.join(import.meta.dirname, '..');
const READER_ASSETS = path.join(PWA, 'node_modules', '@synapsium-labs', 'pinax-lib', 'assets');
let out = '';
let hashed: Array<{ file: string; sha256: string }> = [];

const BUILDER = `
import { build } from 'vite';
await build({ configFile: 'vite.config.ts', logLevel: 'error', build: { outDir: process.argv[1], emptyOutDir: true } });
`;

// reader-built.test.ts's HASHER: each bare string module under argv[1], imported, its default export hashed.
const HASHER = `
import { createHash } from 'node:crypto';
import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
const dir = process.argv[1];
const found = [];
for (const file of readdirSync(dir).filter((n) => n.endsWith('.js')).sort()) {
  const text = readFileSync(path.join(dir, file), 'utf8');
  if (/^\\s*import\\b/.test(text) || !/export\\s*\\{\\s*[\\w$]+\\s+as\\s+default\\s*\\}\\s*;?\\s*$/.test(text)) continue;
  let mod;
  try { mod = await import(pathToFileURL(path.join(dir, file)).href); } catch { continue; }
  if (typeof mod.default !== 'string') continue;
  found.push({ file, sha256: createHash('sha256').update(mod.default, 'utf8').digest('hex') });
}
process.stdout.write(JSON.stringify(found) + '\\n');
`;

const childEnv = (): Record<string, string> => {
  const env: Record<string, string> = { PATH: process.env['PATH'] ?? '', NODE_ENV: 'production' };
  if (process.env['HOME'] !== undefined) env['HOME'] = process.env['HOME'];
  return env;
};

beforeAll(() => {
  out = mkdtempSync(path.join(tmpdir(), 'ccrc-libraries-built-'));
  execFileSync(process.execPath, ['--input-type=module', '-e', BUILDER, out],
    { cwd: PWA, env: childEnv(), encoding: 'utf8', timeout: 170_000, stdio: ['ignore', 'pipe', 'pipe'] });
  const printed = execFileSync(process.execPath, ['--input-type=module', '-e', HASHER, path.join(out, 'assets')],
    { cwd: PWA, env: childEnv(), encoding: 'utf8', timeout: 60_000, stdio: ['ignore', 'pipe', 'pipe'] });
  hashed = JSON.parse(printed.trim().split('\n').pop() ?? '[]') as typeof hashed;
}, 240_000);

afterAll(() => {
  if (out) rmSync(out, { recursive: true, force: true });
});

const installed = (f: ListedFile): string => readFileSync(f.library === 'mermaid'
  ? path.join(READER_ASSETS, f.file) : path.join(PWA, 'node_modules', f.library, f.file), 'utf8');
const sha256 = (text: string): string => createHash('sha256').update(text, 'utf8').digest('hex');
const assets = (): string[] => readdirSync(path.join(out, 'assets')).filter((n) => n.endsWith('.js')).sort();
const chunkText = (name: string): string => readFileSync(path.join(out, 'assets', name), 'utf8');
const sw = (): string => readFileSync(path.join(out, 'sw.js'), 'utf8');

/** A window of 64 characters of `text`, from its middle onwards, made only of characters a string literal's escaping
 *  leaves alone: a library's text inside any chunk, however it was emitted. */
function markerOf(text: string): string {
  const safe = /[A-Za-z0-9_$.,=(){}:;+*!&|?[\] -]{64}/g;
  safe.lastIndex = Math.floor(text.length / 2);
  const m = safe.exec(text);
  if (m === null) throw new Error('no marker');
  return m[0];
}

/** The chunks the built index.html loads as module scripts or preloads, and every chunk reached from one through a static
 *  `import` or `export … from` (never an `import()`, which is the lazy path). */
function entryReach(): string[] {
  const html = readFileSync(path.join(out, 'index.html'), 'utf8');
  const start = [...html.matchAll(/<(?:script|link)\b[^>]*\b(?:src|href)="\/assets\/([^"]+\.js)"/g)].map((m) => m[1]!);
  expect(start.length, 'the built index.html loads a module').toBeGreaterThan(0);
  const seen = new Set<string>();
  const queue = [...start];
  while (queue.length > 0) {
    const name = queue.pop()!;
    if (seen.has(name)) continue;
    seen.add(name);
    for (const m of chunkText(name).matchAll(/(?:^|[;}\n])\s*(?:import|export)\s*(?:[^"'`();]*?\bfrom\s*)?["']\.\/([^"']+\.js)["']/g)) {
      queue.push(m[1]!);
    }
  }
  return [...seen].sort();
}

describe('LIB.4: the built listed libraries', () => {
  it('each listed file is one chunk of its own, prefixed, whose text is the installed file exactly', () => {
    const byFile = LISTED_FILES.map((f) => {
      const hits = hashed.filter((h) => h.sha256 === sha256(installed(f))).map((h) => h.file);
      expect(hits, `one chunk carries ${f.file}`).toHaveLength(1);
      return hits[0]!;
    });
    for (const name of byFile) expect(name).toMatch(/^listed-lib-[\w.-]+\.js$/);
    // And no other chunk takes the prefix.
    expect(assets().filter((n) => n.startsWith('listed-lib-')).sort()).toEqual([...byFile].sort());
    // Each marker is found in its own chunk, so the marker search below would see a library's text.
    LISTED_FILES.forEach((f, i) => expect(chunkText(byFile[i]!).includes(markerOf(installed(f))), f.file).toBe(true));
  });

  it('no entry reaches a library: no chunk the shell loads or statically imports holds a listed file\'s text', () => {
    const reach = entryReach();
    expect(reach.some((n) => /^index-/.test(n)), 'the walk starts at the entry chunk').toBe(true);
    const markers = LISTED_FILES.map((f) => ({ file: f.file, marker: markerOf(installed(f)) }));
    const found = reach.flatMap((n) => markers.filter((m) => chunkText(n).includes(m.marker)).map((m) => `${n} holds ${m.file}`));
    expect(found).toEqual([]);
    expect(reach.filter((n) => n.startsWith('listed-lib-'))).toEqual([]);
  });

  it('not precached: the service worker precaches no library chunk, and still precaches the parse and highlight workers', () => {
    const manifest = /precacheAndRoute\(\[(.*?)\],/s.exec(sw());
    expect(manifest, 'sw.js calls precacheAndRoute with a manifest').not.toBeNull();
    const urls = [...manifest![1]!.matchAll(/url:"([^"]+)"/g)].map((m) => m[1]!);
    expect(urls.filter((u) => path.posix.basename(u).startsWith('listed-lib-'))).toEqual([]);
    const markers = LISTED_FILES.map((f) => markerOf(installed(f)));
    const holding = urls.filter((u) => u.endsWith('.js') && markers.some((m) => readFileSync(path.join(out, u), 'utf8').includes(m)));
    expect(holding).toEqual([]);
    for (const re of [/^assets\/markdownWorker-[\w-]+\.js$/, /^assets\/markdownHighlightWorker-[\w-]+\.js$/]) {
      expect(urls.filter((u) => re.test(u)), String(re)).toHaveLength(1);
    }
  });

  it('cache first: one CacheFirst route, whose pattern matches every library chunk and no other asset', () => {
    const routes = [...sw().matchAll(/registerRoute\((\/(?:\\.|[^/\n\\])+\/[a-z]*),new \w+\.(\w+)\(/g)]
      .map((m) => ({ pattern: m[1]!, handler: m[2]! }));
    const first = routes.filter((r) => r.handler === 'CacheFirst');
    expect(first, JSON.stringify(routes)).toHaveLength(1);
    const body = /^\/(.*)\/([a-z]*)$/s.exec(first[0]!.pattern)!;
    const re = new RegExp(body[1]!, body[2]);
    const all = readdirSync(path.join(out), { recursive: true, withFileTypes: true }).filter((d) => d.isFile())
      .map((d) => `/${path.relative(out, path.join(d.parentPath, d.name)).split(path.sep).join('/')}`);
    const library = all.filter((u) => /^\/assets\/listed-lib-[\w.-]+\.js$/.test(u));
    expect(library).toHaveLength(LISTED_FILES.length);
    for (const u of library) expect(re.test(`https://console.example${u}`), u).toBe(true);
    expect(all.filter((u) => !library.includes(u) && re.test(`https://console.example${u}`))).toEqual([]);
  });

  it('kept only as a script: the route keeps a 200 answer whose type names JavaScript, never the app\'s HTML page', async () => {
    // An address the server does not hold is answered with the app's own page and status 200, so without this check
    // that page would be kept under a library chunk's address for good. The route's options are taken from the
    // generated worker as written and evaluated, with the worker's library namespace stood in, and the check they hold
    // is called with stand-in answers.
    const route = /registerRoute\(\/(?:\\.|[^/\n\\])+\/[a-z]*,new (\w+)\.CacheFirst\((\{.*?\})\),"GET"\)/s.exec(sw());
    expect(route, 'sw.js registers the cache-first route with options').not.toBeNull();
    const namespace = { ExpirationPlugin: class { config: unknown; constructor(config: unknown) { this.config = config; } } };
    const options = runInNewContext(`(${route![2]!})`, { [route![1]!]: namespace }) as {
      cacheName?: string;
      plugins?: Array<{ cacheWillUpdate?: (p: { response: Response }) => Promise<Response | null> }>;
    };
    expect(options.cacheName).toBe('listed-libraries');
    const checks = (options.plugins ?? []).flatMap((p) => (p.cacheWillUpdate === undefined ? [] : [p.cacheWillUpdate]));
    expect(checks, 'the route holds one check on what it keeps').toHaveLength(1);
    const kept = async (status: number, type: string | null): Promise<boolean> => {
      const response = new Response(status === 200 ? 'x' : null, {
        status, headers: type === null ? {} : { 'content-type': type },
      });
      return (await checks[0]!({ response })) === response;
    };
    expect(await kept(200, 'text/html; charset=utf-8'), 'the app page, 200').toBe(false);
    expect(await kept(200, null), 'a 200 answer naming no type').toBe(false);
    expect(await kept(404, 'text/javascript'), 'a 404').toBe(false);
    expect(await kept(200, 'text/javascript; charset=utf-8'), 'a script, 200').toBe(true);
    expect(await kept(200, 'application/javascript'), 'a script by its other type, 200').toBe(true);
  });
});
