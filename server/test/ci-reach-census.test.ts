/**
 * Pins the light-PR reach list (`.github/ci/reach.mjs`) to what the tests
 * actually read. A package's FOREIGN list says what its tests never read; this
 * census scans every path literal in the pwa, ui and agent test/source trees
 * that leaves its own tree and goes red when one resolves under a FOREIGN
 * prefix without a READS entry, so the list cannot drift from the tests.
 *
 * The browser leg is scanned over what it can actually load: pwa/src, ui/src,
 * pwa/browser, and the pwa/test modules the browser files import (followed
 * transitively), never the whole pwa/test tree. The pwa unit suite renders
 * docs/ (markdown-guard, markdown-parse, docs-markdown), and the browser tests
 * read nothing under it on an ordinary run (the one read, a measurement's, is in the callback of a hook that the
 * measure switch skips: see the stated form below), which is what lets docs/ be foreign to `browser` and
 * never to `pwa` (the queue's browser skip, the owner's ruling of 2026-11-02).
 *
 * D-7868 (the operator's direction of 2026-11-03): docs/ is foreign to the agent tests and to `pwa-build` (the pwa
 * typecheck, the pwa build and Storybook), so a docs-only change skips them. The agent trees are scanned for a docs/
 * read like any other foreign one, and from the repository root below; the pwa build's inputs (the source trees it
 * compiles, the test and browser trees its typecheck includes, and its tsconfig, vite and Storybook configs) are
 * scanned for any path that resolves under docs/.
 *
 * A read joined from the repository root (`path.join(REPO, 'docs', ...)`) has no `..` segment, so the plain scan cannot
 * see it. A second arm finds those through the file's root bindings and judges them for the files of the trees whose
 * packages include `browser` (the browser leg) or `pwa-build`: each one is an offender unless it is in the measured form
 * (inside the callback of a test case or a hook of a `describe.runIf(MEASURE)` block, or in a helper called only from
 * such callbacks), whose callbacks no CI leg runs. The planted cases at the end of this file pin the arm.
 */
import { describe, it, expect } from 'vitest';
import { readdirSync, readFileSync, statSync, existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { skipsTests } from '../../.github/ci/reach.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');

/** Each scanned tree, and the reach package whose tests it holds. pwa/test is the pwa suite's; the browser leg's
 *  share of it is `browserImports()`, scanned below. */
const TREES: Array<{ dir: string; pkgs: string[] }> = [
  { dir: 'pwa/src', pkgs: ['pwa', 'browser', 'pwa-build'] },
  { dir: 'pwa/generated', pkgs: ['pwa', 'browser', 'pwa-build'] },
  { dir: 'pwa/test', pkgs: ['pwa'] },
  { dir: 'pwa/browser', pkgs: ['pwa', 'browser', 'pwa-build'] },
  { dir: 'ui/src', pkgs: ['pwa', 'browser', 'pwa-build'] },
  { dir: 'agent/src', pkgs: ['agent'] },
  { dir: 'agent/test', pkgs: ['agent'] },
];

function walk(dir: string, out: string[] = []): string[] {
  if (!existsSync(dir)) return out;
  for (const e of readdirSync(dir, { withFileTypes: true })) {
    if (e.name === 'node_modules' || e.name === 'dist') continue;
    const p = path.join(dir, e.name);
    if (e.isDirectory()) walk(p, out);
    else if (/\.(ts|tsx|mjs|js)$/.test(e.name)) out.push(p);
  }
  return out;
}

/** Every repo-relative path a file's `path.join/resolve` call or relative string literal points at. */
function targetsOf(file: string): string[] {
  return targetsOfText(path.relative(ROOT, file), readFileSync(file, 'utf8'));
}

/** The same scan over TEXT, for the file at the repo-relative path `rel`: a planted case needs no file on disk. */
function targetsOfText(rel: string, text: string): string[] {
  const here = path.resolve(ROOT, path.dirname(rel));
  const found = new Set<string>();
  for (const m of text.matchAll(/path\.(?:join|resolve)\(([^;]*?)\)/gs)) {
    const segs = [...m[1].matchAll(/'([^'\n]*)'|"([^"\n]*)"/g)].map((x) => x[1] ?? x[2]);
    if (!segs.some((s) => s === '..' || s.startsWith('../'))) continue;
    found.add(path.relative(ROOT, path.resolve(here, ...segs)));
  }
  for (const m of text.matchAll(/['"`](\.\.\/[^'"`\n$]*)['"`]/g)) {
    found.add(path.relative(ROOT, path.resolve(here, m[1])));
  }
  return [...found];
}

// A read JOINED FROM THE REPOSITORY ROOT has no `..` segment in its own call, so the scan above cannot see it:
//   const REPO = path.resolve(import.meta.dirname, '..', '..');
//   readFileSync(path.join(REPO, 'docs', 'conventions', 'a.html'));
// This arm sees it. A root binding is a top-level `const NAME = path.resolve|join(<this file's directory>, <literals>)`
// (or the bare `resolve|join(`, after an import from `node:path`) that lands inside the repository (the base is
// `import.meta.dirname`, `__dirname` or `here`). Every `path.join|resolve(NAME, <literals>)` on a bound NAME is a read of
// that repo-relative path, as far as its literal arguments go (it stops at the first argument that is not a literal).
//
// THE STATED FORM for a read behind the measure switch. A root-joined read in a file the browser leg runs is admitted
// only when the file imports `MEASURE` from `./measurement` AND the read sits
//   (a) inside the callback of a test case or a hook (`it`, `beforeAll`, `beforeEach`, `afterAll`, `afterEach`) that
//       sits inside a top-level `describe.runIf(MEASURE)(` block, or
//   (b) inside a top-level helper (`const NAME =` or `function NAME` at the start of a line, not exported, whose value is a
//       function) whose every use of `NAME` elsewhere in the file is a call `NAME(` inside such a callback, with at least
//       one call.
// WHY THE BLOCK'S BODY IS NOT ENOUGH: when `MEASURE` is false, `describe.runIf` makes a skipped suite, but the runner
// still calls the suite's own function when the file is collected; only the bodies of its test cases and hooks are
// skipped. So a read in the block's body, in a loop there that registers cases, or in an initialiser that runs when the
// body runs, happens on an ordinary run, and is an offender. The block ends where its brackets close (or at the first
// later line that starts with a closing brace, if that is sooner), whatever follows the brace; a measured block for which
// no end is found is itself an offender.
// Anything else is a read the leg makes at import or in an unswitched case, so it is an offender. No CI leg sets
// `CCRC_MEASURE`, so the cases and hooks of a measured block never run there, and a read inside one never happens there.
//
// Limits, stated: the MEASURE import is judged by its text alone, and only the `pwa/test` modules a browser file imports
// are followed (see `browserImports`); each of those needs a deliberate construction, which this census, a guard
// against accident, does not try to catch.
const ROOT_BINDING = /^const\s+(\w+)\s*=\s*(?:path\.)?(?:resolve|join)\(\s*(?:import\.meta\.dirname|__dirname|here)\s*((?:,\s*(?:'[^'\n]*'|"[^"\n]*")\s*)*),?\s*\)\s*;/gm;
const ROOT_READ = /(?<![\w.$])(?:path\.)?(?:join|resolve)\(\s*(\w+)\s*((?:,\s*(?:'[^'\n]*'|"[^"\n]*")\s*)*)/g;
const MEASURE_IMPORT = /^import\s*\{[^}]*\bMEASURE\b[^}]*\}\s*from\s*['"]\.\/measurement(?:\.js)?['"]/m;
const LITERAL = /'([^'\n]*)'|"([^"\n]*)"/g;
/** The calls whose callback bodies a skipped block does not run. */
const CALLBACK_CALL = /(?<![\w.$])(?:it|beforeAll|beforeEach|afterAll|afterEach)\s*\(/g;
/** A top-level helper's first line, when its value is a function (an arrow, a `function` expression or a declaration). */
const FUNCTION_VALUED = /^(?:const\s+\w+\s*(?::[^=\n]+)?=\s*(?:async\s*)?(?:\([^()\n]*\)\s*(?::[^=\n]+?)?\s*=>|\w+\s*=>|function\b)|(?:async\s+)?function\s+\w+)/;

interface RootRead { target: string; offset: number }

/** Every root-joined read in `text` (the file at repo-relative `rel`), with the character offset of its call. */
function rootJoinedReads(rel: string, text: string): RootRead[] {
  const here = path.resolve(ROOT, path.dirname(rel));
  const bound = new Map<string, string>();
  for (const m of text.matchAll(ROOT_BINDING)) {
    const segs = [...m[2]!.matchAll(LITERAL)].map((x) => x[1] ?? x[2]!);
    const dir = path.relative(ROOT, path.resolve(here, ...segs));
    if (dir === '..' || dir.startsWith(`..${path.sep}`) || path.isAbsolute(dir)) continue;
    bound.set(m[1]!, dir);
  }
  const reads: RootRead[] = [];
  for (const m of text.matchAll(ROOT_READ)) {
    const dir = bound.get(m[1]!);
    if (dir === undefined) continue;
    const segs = [...m[2]!.matchAll(LITERAL)].map((x) => x[1] ?? x[2]!);
    const target = path.relative(ROOT, path.resolve(ROOT, dir, ...segs));
    if (target === '' || target === '..' || target.startsWith(`..${path.sep}`)) continue;
    reads.push({ target, offset: m.index });
  }
  return reads;
}

/** `text` with the inside of every comment, string and template literal blanked to spaces (line ends kept), so the same
 *  offsets read the same place and a bracket, a closing brace or a name inside a string or a comment counts for nothing. */
function maskText(text: string): string {
  const blank = (s: string): string => s.replace(/[^\n\r]/g, ' ');
  let out = '';
  let i = 0;
  while (i < text.length) {
    const c = text[i]!;
    if (c === '/' && text[i + 1] === '/') {
      let j = i;
      while (j < text.length && text[j] !== '\n') j++;
      out += blank(text.slice(i, j)); i = j; continue;
    }
    if (c === '/' && text[i + 1] === '*') {
      const e = text.indexOf('*/', i + 2);
      const j = e < 0 ? text.length : e + 2;
      out += blank(text.slice(i, j)); i = j; continue;
    }
    if (c === "'" || c === '"' || c === '`') {
      let j = i + 1;
      while (j < text.length && text[j] !== c && (c === '`' || text[j] !== '\n')) j += text[j] === '\\' ? 2 : 1;
      const closed = text[j] === c;
      out += c + blank(text.slice(i + 1, Math.min(j, text.length))) + (closed ? c : '');
      i = closed ? j + 1 : j; continue;
    }
    out += c; i++;
  }
  return out;
}

/** The index of the bracket that closes the one opening at `open` (in masked text), or -1 when it never closes. */
function closerOf(masked: string, open: number): number {
  let depth = 0;
  for (let i = open; i < masked.length; i++) {
    const c = masked[i]!;
    if (c === '(' || c === '[' || c === '{') depth++;
    else if (c === ')' || c === ']' || c === '}') { depth--; if (depth === 0) return i; }
  }
  return -1;
}

/** The character ranges of the top-level measured blocks, from a `describe.runIf(MEASURE)(` line to where its brackets
 *  close, or to the first later line that starts with a closing brace or parenthesis if that comes sooner, whatever follows
 *  it. `unended` counts the measured starts whose brackets never close: each is a fault of its own. */
function measuredBlocks(masked: string): { blocks: Array<[number, number]>; unended: number } {
  const blocks: Array<[number, number]> = [];
  let unended = 0;
  for (const m of masked.matchAll(/^describe\.runIf\(MEASURE\)\(/gm)) {
    const open = m.index + m[0].length - 1;
    const byBrackets = closerOf(masked, open);
    if (byBrackets < 0) { unended++; continue; }
    const column0 = /\n[})]/.exec(masked.slice(open));
    blocks.push([m.index, Math.min(byBrackets, column0 === null ? byBrackets : open + column0.index + 1) + 1]);
  }
  return { blocks, unended };
}

/** The character ranges of the callbacks of the five calls (`it` and the four hooks) that sit inside a measured block:
 *  from the callback's own arrow or `function` to the bracket that closes the call. Whatever stands before it in the call
 *  (the title, a wrapping call) is not inside. */
function callbackRanges(masked: string, blocks: Array<[number, number]>): Array<[number, number]> {
  const out: Array<[number, number]> = [];
  for (const m of masked.matchAll(CALLBACK_CALL)) {
    if (!blocks.some(([a, b]) => m.index >= a && m.index < b)) continue;
    const open = m.index + m[0].length - 1;
    const close = closerOf(masked, open);
    if (close < 0) continue;
    const fn = /=>|\bfunction\b/.exec(masked.slice(open, close));
    if (fn !== null) out.push([open + fn.index, close]);
  }
  return out;
}

/** The character ranges of the top-level, unexported helpers whose value is a function: a `const NAME =` or `function NAME`
 *  line, to the line before the next line at column 0 that is not a continuation (blank, indented, or starting `}`, `)` or `]`). */
function helperRanges(masked: string): Array<{ name: string; from: number; to: number }> {
  const lines = masked.split('\n');
  const starts: number[] = [];
  let at = 0;
  for (const l of lines) { starts.push(at); at += l.length + 1; }
  const out: Array<{ name: string; from: number; to: number }> = [];
  for (let i = 0; i < lines.length; i++) {
    const m = /^(?:const\s+(\w+)\s*(?::[^=\n]+)?=|(?:async\s+)?function\s+(\w+))/.exec(lines[i]!);
    if (m === null || !FUNCTION_VALUED.test(lines[i]!)) continue;
    let j = i + 1;
    while (j < lines.length && /^(?:$|[\s})\]])/.test(lines[j]!)) j++;
    out.push({ name: (m[1] ?? m[2])!, from: starts[i]!, to: j < lines.length ? starts[j]! : masked.length });
  }
  return out;
}

/** Whether the root-joined read at `offset` is in the measured form (see the stated form above). */
function inMeasuredForm(text: string, offset: number): boolean {
  if (!MEASURE_IMPORT.test(text)) return false;
  const masked = maskText(text);
  const callbacks = callbackRanges(masked, measuredBlocks(masked).blocks);
  const inCallback = (o: number): boolean => callbacks.some(([a, b]) => o >= a && o < b);
  if (inCallback(offset)) return true;
  const helper = helperRanges(masked).find((h) => offset >= h.from && offset < h.to);
  if (helper === undefined) return false;
  let calls = 0;
  for (const m of masked.matchAll(new RegExp(`\\b${helper.name}\\b`, 'g'))) {
    if (m.index >= helper.from && m.index < helper.to) continue;
    // A use that is not a call, or a call outside the callbacks of a measured block, spoils the form.
    if (masked[m.index + helper.name.length] !== '(' || !inCallback(m.index)) return false;
    calls++;
  }
  return calls > 0;
}

/** The root-joined reads of `text` that are NOT in the measured form: each one the browser leg may make in CI. */
function unmeasuredRootReads(rel: string, text: string): string[] {
  return rootJoinedReads(rel, text).filter((r) => !inMeasuredForm(text, r.offset)).map((r) => r.target);
}

/** A relative module specifier in an import, a re-export, a dynamic import or a require. */
const RELATIVE_IMPORT = /(?:\bfrom|\bimport|\bimport\s*\(|\brequire\s*\()\s*['"](\.{1,2}\/[^'"]+)['"]/g;
const RESOLVE_EXT = ['', '.ts', '.tsx', '.mts', '.mjs', '.js', '/index.ts', '/index.tsx'];

/** The pwa/test files the browser leg loads: every one a pwa/browser file imports, followed through pwa/test's own
 *  imports. Absolute paths, sorted. An import that leaves pwa/test (pwa/src, ui/src, shared/) is not followed:
 *  pwa/src and ui/src are scanned whole, and shared/ is foreign to nobody. */
function browserImports(): string[] {
  const testDir = path.join(ROOT, 'pwa', 'test') + path.sep;
  const seen = new Set<string>();
  const queue = walk(path.join(ROOT, 'pwa', 'browser'));
  while (queue.length > 0) {
    const file = queue.pop()!;
    for (const m of readFileSync(file, 'utf8').matchAll(RELATIVE_IMPORT)) {
      const base = path.resolve(path.dirname(file), m[1]!.replace(/\.js$/, ''));
      const hit = RESOLVE_EXT.map((e) => base + e).find((c) => existsSync(c) && statSync(c).isFile());
      if (hit === undefined || !hit.startsWith(testDir) || seen.has(hit)) continue;
      seen.add(hit);
      queue.push(hit);
    }
  }
  return [...seen].sort();
}

// A tsconfig's text without its comments: line and block comments outside strings (a glob like src/** is a string).
function stripJsonComments(text: string): string {
  let out = '';
  for (let i = 0; i < text.length; i++) {
    const c = text[i]!;
    if (c === '"') {
      let j = i + 1;
      while (j < text.length && text[j] !== '"') j += text[j] === '\\' ? 2 : 1;
      out += text.slice(i, j + 1); i = j; continue;
    }
    if (c === '/' && text[i + 1] === '/') { while (i < text.length && text[i] !== '\n') i++; out += '\n'; continue; }
    if (c === '/' && text[i + 1] === '*') { const end = text.indexOf('*/', i + 2); i = end < 0 ? text.length : end + 1; continue; }
    out += c;
  }
  return out;
}

/** Every finding of `files` whose target `pkg` would skip on: a read the reach list does not know about. */
function offendersOf(files: string[], pkgs: string[]): string[] {
  return files.flatMap((file) => offendersOfText(path.relative(ROOT, file), readFileSync(file, 'utf8'), pkgs));
}

/** The same judgement over TEXT, for the file at the repo-relative path `rel`. A file of a tree whose packages include `browser`
 *  (the browser leg) or `pwa-build` (the pwa typecheck, build and Storybook, which compile those same files, so judging them
 *  alike is only stricter) is judged on its root-joined reads outside the measured form, and on a measured block with no end,
 *  as well as on `targetsOfText`. */
function offendersOfText(rel: string, text: string, pkgs: string[]): string[] {
  const targets = new Set(targetsOfText(rel, text));
  const offenders: string[] = [];
  if (pkgs.some((p) => p === 'browser' || p === 'pwa-build')) {
    for (const t of unmeasuredRootReads(rel, text)) targets.add(t);
    if (measuredBlocks(maskText(text)).unended > 0) offenders.push(`${rel} opens a measured block that has no end`);
  }
  for (const target of targets) {
    if (target.startsWith('..')) continue;
    const probe = existsSync(path.join(ROOT, target)) && statSync(path.join(ROOT, target)).isDirectory() ? `${target}/x` : target;
    for (const pkg of pkgs) {
      if (skipsTests(pkg, [probe])) offenders.push(`${rel} reads ${target}, foreign to ${pkg}`);
    }
  }
  return offenders;
}

describe('the reach list follows what the tests read across trees', () => {
  for (const { dir, pkgs } of TREES) {
    it(`${dir}: no path literal resolves under a foreign prefix of ${pkgs.join('/')}`, () => {
      expect(offendersOf(walk(path.join(ROOT, dir)), pkgs)).toEqual([]);
    });
  }

  it('pwa/test, as far as the browser files import it: no path literal resolves under a foreign prefix of browser', () => {
    const files = browserImports();
    // Guard the guard: the browser files import the fleet fixture, so an empty closure means the walk went blind.
    expect(files.map((f) => path.relative(ROOT, f)), 'the browser files import no pwa/test module — the walk went blind')
      .toContain('pwa/test/fleetFixture.ts');
    expect(offendersOf(files, ['browser'])).toEqual([]);
  });

  it('the build the browser leg serves names no docs/ path: vite.config.ts and the browser config', () => {
    for (const f of ['pwa/vite.config.ts', 'pwa/vitest.browser.config.ts']) {
      const docs = targetsOf(path.join(ROOT, f)).filter((t) => t === 'docs' || t.startsWith('docs/'));
      expect(docs, `${f} reads docs/, so a docs-only change could change what the browser tests load`).toEqual([]);
    }
  });

  it('sees the docs/ reads that keep docs/ off the pwa suite\'s FOREIGN list, and none of them is a browser import', () => {
    const reads = walk(path.join(ROOT, 'pwa', 'test'))
      .filter((f) => targetsOf(f).some((t) => t === 'docs' || t.startsWith('docs/')))
      .map((f) => path.relative(ROOT, f));
    expect(reads, 'no pwa test reads docs/ any more — re-derive whether docs/ may be foreign to pwa').toContain('pwa/test/markdown-guard.test.ts');
    for (const f of reads) expect(skipsTests('pwa', [`${f}`]), f).toBe(false);
    expect(skipsTests('pwa', ['docs/superpowers/specs/x.md']), 'docs/ became foreign to the pwa suite, which renders it').toBe(false);
    const imported = browserImports().map((f) => path.relative(ROOT, f));
    expect(reads.filter((f) => imported.includes(f)), 'a browser file imports a pwa/test module that reads docs/').toEqual([]);
  });

  // The agent suite is all-or-nothing and skips when every change is under pwa/ or ui/, so an agent test that reads
  // either tree from disk by a ROOT-relative path (no `..` segment, so the scan above cannot see it) must go red here.
  // The server suite needs no such census: it is selected from a strace of each test (openat, stat, getdents64), so
  // a server test that reads pwa/src from disk carries those paths in its map record.
  // docs/ too since D-7868: a docs-only change skips the agent tests, so one that reads docs/ by a root-relative path
  // must go red here as well.
  it('agent: no fs path names pwa/, ui/ or docs/ from the repository root', () => {
    const offenders: string[] = [];
    for (const dir of ['agent/src', 'agent/test']) {
      for (const file of walk(path.join(ROOT, dir))) {
        const text = readFileSync(file, 'utf8');
        for (const m of text.matchAll(/path\.(?:join|resolve)\(([^;]*?)\)/gs)) {
          const segs = [...m[1].matchAll(/'([^'\n]*)'|"([^"\n]*)"/g)].map((x) => x[1] ?? x[2]);
          if (segs.some((g) => g === 'pwa' || g === 'ui' || g === 'docs' || /^(?:pwa|ui|docs)\//.test(g))) offenders.push(`${path.relative(ROOT, file)}: ${m[0].slice(0, 80)}`);
        }
        for (const m of text.matchAll(/['"`](?:(?:pwa|ui)\/(?:src|test|browser|public)\b|docs\/)[^'"`\n]*['"`]/g)) {
          // A path READS lists for the agent (the manual) runs the agent tests when it changes: not an offender.
          if (!skipsTests('agent', [m[0].slice(1, -1)])) continue;
          offenders.push(`${path.relative(ROOT, file)}: ${m[0]}`);
        }
      }
    }
    expect(offenders).toEqual([]);
  });

  it('agent: its vitest config and setup files name no docs/ path (D-7868)', () => {
    const cfg = path.join(ROOT, 'agent', 'vitest.config.ts');
    const list = /setupFiles:\s*\[([^\]]*)\]/.exec(readFileSync(cfg, 'utf8'))?.[1] ?? '';
    const setups = [...list.matchAll(/['"]([^'"]+)['"]/g)].map((m) => path.resolve(ROOT, 'agent', m[1]!));
    // Guard the guard: the config names its two setup files.
    expect(setups.map((f) => path.relative(ROOT, f)).sort()).toEqual(['agent/test/contain-path.setup.ts', 'server/test/git-env.setup.mjs']);
    for (const f of [cfg, ...setups]) {
      const docs = targetsOf(f).filter((t) => t === 'docs' || t.startsWith('docs/'));
      expect(docs, `${path.relative(ROOT, f)} reads docs/, so a docs-only change could change what the agent tests see`).toEqual([]);
      expect(readFileSync(f, 'utf8'), path.relative(ROOT, f)).not.toMatch(/['"`]docs\//);
    }
  });

  // The pwa build's inputs (D-7868): `pwa-static` typechecks pwa (src, test, browser, spike, its two configs and
  // ../shared) and ui (src, .storybook, vite.config.ts), checks the palettes and builds Storybook; `build-pwa` runs the
  // vite build; `storybook-a11y` builds and renders the stories. DERIVED: every tsconfig, vite config and Storybook
  // config file in pwa/ and ui/, and every tree a tsconfig includes, is read here.
  it('pwa-build: no tsconfig, vite or Storybook config, and nothing a tsconfig includes, names a path under docs/', () => {
    const configs = ['pwa', 'ui'].flatMap((pkg) => readdirSync(path.join(ROOT, pkg))
      .filter((n) => /^(?:tsconfig[\w.-]*\.json|vite[\w.-]*\.config\.[mc]?[tj]s|vitest[\w.-]*\.config\.[mc]?[tj]s)$/.test(n))
      .map((n) => path.join(ROOT, pkg, n)));
    configs.push(...walk(path.join(ROOT, 'ui', '.storybook')));
    expect(configs.map((f) => path.relative(ROOT, f)), 'the config walk went blind').toEqual(expect.arrayContaining(
      ['pwa/tsconfig.json', 'pwa/vite.config.ts', 'ui/tsconfig.json', 'ui/.storybook/main.ts']));
    const underDocs = (t: string): boolean => t === 'docs' || t.startsWith('docs/') || t.startsWith(`docs${path.sep}`);
    for (const f of configs) {
      const rel = path.relative(ROOT, f);
      expect(targetsOf(f).filter(underDocs), `${rel} names a path under docs/`).toEqual([]);
      if (!f.endsWith('.json')) continue;
      // A tsconfig's include, files and extends: each resolves outside docs/, and each included tree imports nothing
      // under it (a type-only or raw import of a document would put docs/ into the typecheck).
      const json = JSON.parse(stripJsonComments(readFileSync(f, 'utf8'))) as
        { include?: string[]; files?: string[]; extends?: string };
      const entries = [...(json.include ?? []), ...(json.files ?? []), ...(json.extends ? [json.extends] : [])];
      for (const e of entries) {
        const target = path.relative(ROOT, path.resolve(path.dirname(f), e.replace(/\/?\*.*$/, '') || '.'));
        expect(underDocs(target), `${rel} includes ${e}, under docs/`).toBe(false);
        const dir = path.join(ROOT, target);
        if (!existsSync(dir) || !statSync(dir).isDirectory() || target === 'pwa' || target === 'ui') continue;
        for (const file of walk(dir)) {
          for (const m of readFileSync(file, 'utf8').matchAll(RELATIVE_IMPORT)) {
            const to = path.relative(ROOT, path.resolve(path.dirname(file), m[1]!));
            expect(underDocs(to), `${path.relative(ROOT, file)} imports ${m[1]}, under docs/`).toBe(false);
          }
        }
      }
    }
  });

  it('sees the two reads that motivated the list (a pane fixture and laneSchedule.ts)', () => {
    const all = TREES.filter((t) => t.dir.startsWith('pwa/')).flatMap((t) => walk(path.join(ROOT, t.dir))).flatMap(targetsOf);
    expect(all.some((t) => t.startsWith('server/test/fixtures/panes'))).toBe(true);
    expect(all).toContain('server/src/laneSchedule.ts');
  });

  // The root-joined arm. Guard the guard: it must see the lab page's read, in the measured form, or it went blind.
  it('root-joined reads: sees the lab case\'s read of docs/ and admits it in the measured form', () => {
    const rel = 'pwa/browser/docs-lab-pages.browser.test.ts';
    const text = readFileSync(path.join(ROOT, rel), 'utf8');
    const reads = rootJoinedReads(rel, text);
    expect(reads.filter((r) => r.target === 'docs' || r.target.startsWith('docs/')).length,
      'the arm no longer sees the lab case\'s read of docs/ — it went blind').toBeGreaterThan(0);
    expect(reads.filter((r) => !inMeasuredForm(text, r.offset)), 'the lab case\'s read left the measured form').toEqual([]);
    expect(offendersOfText(rel, text, ['browser', 'pwa-build'])).toEqual([]);
  });

  describe('root-joined reads: planted cases, judged by the functions the tree uses', () => {
    const REL = 'pwa/browser/planted.browser.test.ts';
    const BIND = "const REPO = path.resolve(import.meta.dirname, '..', '..');";
    const MEASURE_IMPORT_LINE = "import { MEASURE } from './measurement';";
    const READ = "readFileSync(path.join(REPO, 'docs', 'conventions', 'a.html'))";
    const HELPER = "const labFile = (n: string) => readFileSync(path.join(REPO, 'docs', n));";
    const planted = (...lines: string[]): string => `${lines.join('\n')}\n`;
    const judged = (text: string): string[] => offendersOfText(REL, text, ['browser']);

    it('P1: a root-joined read at the top level is an offender, foreign to browser', () => {
      expect(judged(planted(BIND, `const x = ${READ};`))).toEqual([`${REL} reads docs/conventions/a.html, foreign to browser`]);
    });

    const START = "describe.runIf(MEASURE)('x', () => {";
    const OFFENDER = `${REL} reads docs/conventions/a.html, foreign to browser`;
    /** The five calls whose callback bodies a skipped (`runIf(false)`) block never runs: a test case and the four hooks. */
    const CALLBACKS = ['it', 'beforeAll', 'beforeEach', 'afterAll', 'afterEach'];
    const inCallback = (name: string, ...body: string[]): string[] =>
      [`  ${name}(${name === 'it' ? "'a', " : ''}async () => {`, ...body.map((l) => `    ${l}`), '  });'];

    it('P2: the read inside a test case or a hook of the measured block, with the import, is admitted', () => {
      for (const name of CALLBACKS) {
        expect(judged(planted(MEASURE_IMPORT_LINE, BIND, START, ...inCallback(name, `const x = ${READ};`), '});')), name).toEqual([]);
      }
      expect(judged(planted(MEASURE_IMPORT_LINE, BIND, START, '  beforeAll(async () => {', `    const x = ${READ};`, '  }, 240_000);', '});'))).toEqual([]);
    });

    it('P2b: the same read in the block\'s own body is an offender: a skipped block still calls its callback', () => {
      expect(judged(planted(MEASURE_IMPORT_LINE, BIND, START, `  const x = ${READ};`, '});'))).toEqual([OFFENDER]);
      // A loop that registers cases, and an initialiser that runs when the body runs, are the body too.
      expect(judged(planted(MEASURE_IMPORT_LINE, BIND, START, "  for (const n of readdirSync(path.join(REPO, 'docs', 'conventions', 'a.html'))) {",
        "    it(n, () => {});", '  }', '});'))).toEqual([OFFENDER]);
      expect(judged(planted(MEASURE_IMPORT_LINE, BIND, START, `  const lab = makeLab(${READ});`, '  beforeAll(() => { lab.start(); });', '});'))).toEqual([OFFENDER]);
    });

    it('P3: a helper called only inside a test case or a hook of the measured block is admitted; a call in the body or at the top level is an offender', () => {
      const hooked = [START, "  beforeAll(() => {", "    const y = labFile('a.html');", '  });', '});'];
      expect(judged(planted(MEASURE_IMPORT_LINE, BIND, HELPER, '', ...hooked))).toEqual([]);
      expect(judged(planted(MEASURE_IMPORT_LINE, BIND, HELPER, '', "const z = labFile('b.html');", '', ...hooked)))
        .toEqual([`${REL} reads docs, foreign to browser`]);
      // The block's body runs when the file is collected, so a helper called there reads there.
      expect(judged(planted(MEASURE_IMPORT_LINE, BIND, HELPER, '', START, "  const y = labFile('a.html');", '});')))
        .toEqual([`${REL} reads docs, foreign to browser`]);
    });

    it('P3c: a helper whose own initialiser reads (an immediately invoked function) is an offender, though only a hook calls it', () => {
      const iife = "const labFile = (() => { const b = readFileSync(path.join(REPO, 'docs', 'a.html')); return (n: string) => b; })();";
      expect(judged(planted(MEASURE_IMPORT_LINE, BIND, iife, '', START, '  beforeAll(() => {', "    labFile('a.html');", '  });', '});')))
        .toEqual([`${REL} reads docs/a.html, foreign to browser`]);
    });

    // The end of a measured block is where its brackets close, whatever follows the closing brace.
    const CLOSERS: Array<[string, string]> = [
      ['a timeout number', '}, 180_000);'], ['an options object', '}, { timeout: 120_000 });'],
      ['no semicolon', '})'], ['a trailing comment', '}); // the measured block'], ['the plain closer', '});'],
    ];
    const afterBlock = (closer: string, eol = '\n'): string => [MEASURE_IMPORT_LINE, BIND, START, ...inCallback('beforeAll', `const x = ${READ};`),
      closer, `const after = ${READ};`].join(eol) + eol;

    it('P6: a measured block ends where it truly ends, so a read after it is an offender whatever closes the block', () => {
      for (const [what, closer] of CLOSERS) expect(judged(afterBlock(closer)), what).toEqual([OFFENDER]);
      expect(judged(afterBlock('});', '\r\n')), 'CRLF line ends').toEqual([OFFENDER]);
      expect(judged(afterBlock('}, 180_000);', '\r\n')), 'CRLF line ends and a timeout number').toEqual([OFFENDER]);
    });

    it('P6b: a measured block with no end is itself an offender', () => {
      const open = planted(MEASURE_IMPORT_LINE, BIND, START, ...inCallback('beforeAll', `const x = ${READ};`));
      expect(judged(open)).toContain(`${REL} opens a measured block that has no end`);
    });

    it('P7: the bare join and resolve spellings are seen; an array\'s join is not a read', () => {
      const bare = "const REPO = resolve(import.meta.dirname, '..', '..');";
      expect(judged(planted("import { join, resolve } from 'node:path';", bare, "const x = readFileSync(join(REPO, 'docs', 'a.html'));")))
        .toEqual([`${REL} reads docs/a.html, foreign to browser`]);
      expect(judged(planted(bare, "const s = ['a', 'b'].join(',');"))).toEqual([]);
    });

    it('P3b: a helper never called, or used without a call, is an offender', () => {
      expect(judged(planted(MEASURE_IMPORT_LINE, BIND, HELPER))).toHaveLength(1);
      expect(judged(planted(MEASURE_IMPORT_LINE, BIND, HELPER, '', "describe.runIf(MEASURE)('x', () => {", '  const y = [1].map(labFile);', '});')))
        .toHaveLength(1);
    });

    it('P4: the measured block without the MEASURE import from ./measurement is an offender', () => {
      expect(judged(planted(BIND, "describe.runIf(MEASURE)('x', () => {", `  const x = ${READ};`, '});'))).toHaveLength(1);
      expect(judged(planted("import { MEASURE } from './elsewhere';", BIND, "describe.runIf(MEASURE)('x', () => {", `  const x = ${READ};`, '});')))
        .toHaveLength(1);
    });

    it('P5: a read that resolves under pwa/src/docs is not a read of docs/', () => {
      expect(judged(planted(BIND, "const a = path.join(import.meta.dirname, '..', 'src', 'docs', 'x.ts');",
        "const b = path.join(REPO, 'pwa', 'src', 'docs');"))).toEqual([]);
    });
  });
});
