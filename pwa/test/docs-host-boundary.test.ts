// The Docs host seam's source guard (the session document drawer, build wave 1, Task 1.3; spec 2026-11-30 4.2): no file of the
// Docs reader reads the browser's address or writes its history except through `DocsHost` (`docs/docsHost.ts`), so a second
// host (the drawer's, build wave 2) sees every such read and write. It reads every `.ts` and `.tsx` file under `pwa/src/docs/`
// and `pwa/src/screens/DocsScreen.tsx` with the repository's one parser (`server/test/scan/parse.ts`), so comments and string
// literals are never read as code, and fails on a BARE use of a pattern below: a call of the function by its own name, or a read
// of the History or Location member on `history` or `location` itself. A `window.` or `globalThis.` prefix counts as bare; any
// other object before the name does not (`host.follow`, `places.host`, a local's own `.state`), and a declaration, an import or
// export specifier or an object member's name is no use at all. `scrollIntoView` is no pattern: the drawer drops `reveal` (spec 4.3).
//
// Mutation table (each change, alone, and the hit it prints):
//   `navigate(t.href)` back in DocLink.tsx ..................... DocLink.tsx navigate(
//   the fragment report as `window.location.pathname` .......... DocLink.tsx location.pathname
//   `history.state` read back in MockupView.tsx ................ MockupView.tsx history.state
//   `docNow()` back in ReaderFrame.tsx ......................... ReaderFrame.tsx docNow(
//   `onPop(sync)` back in readerHistory.ts ..................... readerHistory.ts onPop(
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { ts } from '../../server/test/scan/parse';
import { filesUnder } from './sourceScan';

const PWA = path.resolve(__dirname, '..');

/** The functions whose bare call is a read of the address or a write of history, by another name. */
const CALLS = [
  'navigate', 'replaceFragment', 'startPlaces', 'onPop', 'docNow', 'setPlaceHost', 'setReaderPlaceHost', 'setReaderModeHandle',
] as const;
/** The History and Location members read or called on the object itself. */
const MEMBERS: Readonly<Record<'history' | 'location', readonly string[]>> = {
  history: ['pushState', 'replaceState', 'back', 'go', 'forward', 'state'],
  location: ['pathname', 'search', 'hash'],
};
const HISTORY_AND_LOCATION = [
  ...MEMBERS.history.map((m) => `history.${m}`), ...MEMBERS.location.map((m) => `location.${m}`),
];

/** Each allowance: the patterns one exact path may use, and why. */
const ALLOWED: Readonly<Record<string, { readonly patterns: readonly string[] | 'all'; readonly why: string }>> = {
  'src/docs/browserDocsHost.ts': { patterns: 'all', why: 'the browser adapter: every member forwards to today\'s function' },
  'src/docs/reader/places.ts': {
    patterns: [...HISTORY_AND_LOCATION, 'replaceFragment(', 'setPlaceHost(', 'docNow('],
    why: 'the browser adapter\'s visit, which `openVisit` forwards to (not edited in wave 1)',
  },
  'src/docs/reader/layoutPref.ts': {
    patterns: ['location.pathname', 'location.search'],
    why: 'the layout address slot\'s empty default: today\'s inline read, so the module imports no adapter',
  },
  'src/screens/DocsScreen.tsx': {
    patterns: ['setReaderModeHandle('],
    why: 'the outside door, set only on the page (wave 2 gates it on the screen\'s surface)',
  },
};

/** The object `e` names when it is `history` or `location` itself, bare or after `window.` or `globalThis.`. */
function bareGlobal(e: ts.Expression): 'history' | 'location' | null {
  const name = (n: ts.Expression): string | null => (ts.isIdentifier(n) ? n.text : null);
  let id = name(e);
  if (id === null && ts.isPropertyAccessExpression(e) && ['window', 'globalThis'].includes(name(e.expression) ?? '')) id = e.name.text;
  return id === 'history' || id === 'location' ? id : null;
}

/** The callee's own name when the call is bare: `f(` or `window.f(` / `globalThis.f(`. */
function bareCallee(e: ts.Expression): string | null {
  if (ts.isIdentifier(e)) return e.text;
  if (ts.isPropertyAccessExpression(e) && ts.isIdentifier(e.expression) && ['window', 'globalThis'].includes(e.expression.text)) {
    return e.name.text;
  }
  return null;
}

/** Every bare use in one file: `<pattern>` and its 1-based line. */
function usesIn(file: string, text: string): { readonly pattern: string; readonly line: number }[] {
  const sf = ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true, file.endsWith('.tsx') ? ts.ScriptKind.TSX : ts.ScriptKind.TS);
  const out: { pattern: string; line: number }[] = [];
  const lineOf = (n: ts.Node): number => sf.getLineAndCharacterOfPosition(n.getStart(sf)).line + 1;
  const visit = (n: ts.Node): void => {
    if (ts.isCallExpression(n)) {
      const callee = bareCallee(n.expression);
      if (callee !== null && (CALLS as readonly string[]).includes(callee)) out.push({ pattern: `${callee}(`, line: lineOf(n) });
    }
    if (ts.isPropertyAccessExpression(n)) {
      const obj = bareGlobal(n.expression);
      if (obj !== null && MEMBERS[obj].includes(n.name.text)) out.push({ pattern: `${obj}.${n.name.text}`, line: lineOf(n) });
    }
    ts.forEachChild(n, visit);
  };
  visit(sf);
  return out;
}

/** The files the guard reads, relative to `pwa/`. */
function scanned(): string[] {
  const keep = (name: string): boolean => /\.tsx?$/.test(name) && !name.endsWith('.d.ts');
  return [...filesUnder(PWA, 'src/docs', keep), 'src/screens/DocsScreen.tsx'];
}

/** Every bare use the allowances do not cover, as `<path>:<line> <pattern>`, sorted. */
function hits(): string[] {
  const out: string[] = [];
  for (const rel of scanned()) {
    const allowed = ALLOWED[rel]?.patterns;
    if (allowed === 'all') continue;
    for (const u of usesIn(rel, readFileSync(path.join(PWA, rel), 'utf8'))) {
      if (allowed?.includes(u.pattern) === true) continue;
      out.push(`${rel}:${u.line} ${u.pattern}`);
    }
  }
  return out.sort((a, b) => a.localeCompare(b, 'en', { numeric: true }));
}

describe('the Docs host seam: no Docs file reads the address or writes history around DocsHost', () => {
  it('reads the Docs tree and the Docs screen, and every allowance names a file it reads', () => {
    const files = scanned();
    expect(files.length, 'the Docs tree is read').toBeGreaterThan(50);
    expect(files).toContain('src/screens/DocsScreen.tsx');
    for (const p of Object.keys(ALLOWED)) expect(files, `the allowance for ${p} names a file the guard reads`).toContain(p);
  });

  it('finds a bare use, and only a bare one (the matcher itself)', () => {
    const src = [
      '// navigate(x) and history.state in a comment',
      'const s = "location.hash and docNow()";',
      'function navigate(href: string) { return href; }',
      'import { onPop } from "./x";',
      'const o = { navigate: 1, state: 2 };',
      'host.follow(a); places.host(null); local.history.state; win.location.pathname;',
      'navigate(a); window.navigate(b); globalThis.location.hash; history.back(); window.history.state;',
    ].join('\n');
    expect(usesIn('probe.ts', src).map((u) => `${u.line} ${u.pattern}`)).toEqual([
      '7 navigate(', '7 navigate(', '7 location.hash', '7 history.back', '7 history.state',
    ]);
  });

  it('every read of the address and write of history in the Docs reader goes through the host', () => {
    expect(hits()).toEqual([]);
  });
});
