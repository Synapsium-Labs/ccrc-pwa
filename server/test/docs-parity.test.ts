// Docs parity (spec 2026-10-01): a value the Docs feature spells in more than one place is held equal here, and a
// value it spells in one place is held to that one place where single-definition.test.ts cannot see it.
// Docs W1a Task 5 lands M7.3's TS half: one DOCS_PAGE_PREFIX across the four TS roots. Later W1 tasks append the
// helper's rows below (row 48, row 62, M3.12, helper hygiene); W4 appends M7.3's doctor half. APPEND ONLY.
// W8a edits M7.9's block in place for the shared Markdown library's import specifiers (rich-docs spec A21, M8.18):
// the one exception to append-only, recorded in its plan.
// X1's wave C edits M7.9's block in place a second time (D-8995), retiring the library exception (A21, M8.18): the
// library is now `@synapsium-labs/pinax-lib`, whose name holds no needle, so the PWA imports it with nothing to
// except, and the old name is a hit everywhere in the PWA.
import { describe, it, expect } from 'vitest';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { DOCS_PAGE_PREFIX } from '../../shared/docs.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const ccrcRoot = path.resolve(here, '..', '..');
const rel = (p: string): string => path.relative(ccrcRoot, p);

/** single-definition.test.ts's four ROOTS, walked the same way: `.ts`/`.tsx` only, and `__`-prefixed entries
 *  skipped, because those are transient mutants a parallel suite writes and deletes (`boot.test.ts`). */
const TS_ROOTS = ['shared', path.join('server', 'src'), path.join('pwa', 'src'), path.join('agent', 'src')]
  .map((r) => path.join(ccrcRoot, r));
function tsSources(dir: string): string[] {
  const out: string[] = [];
  for (const e of readdirSync(dir)) {
    if (e.startsWith('__')) continue;
    const p = path.join(dir, e);
    if (statSync(p).isDirectory()) { out.push(...tsSources(p)); continue; }
    if (/\.tsx?$/.test(p)) out.push(p);
  }
  return out;
}

/** One entry per DECLARATION of DOCS_PAGE_PREFIX, named by its file: exported or not, const, let or var. An
 *  import, a use, a re-export and a comment declare nothing. */
const PREFIX_DEF = /^\s*(?:export\s+)?(?:const|let|var)\s+DOCS_PAGE_PREFIX\s*=/gm;
function prefixDefs(files: readonly (readonly [string, string])[]): string[] {
  const out: string[] = [];
  for (const [name, text] of files) {
    const n = text.match(PREFIX_DEF)?.length ?? 0;
    for (let i = 0; i < n; i++) out.push(name);
  }
  return out;
}

describe('M7.3 (TS half): one DOCS_PAGE_PREFIX across the four TS roots', () => {
  it('CONTROL: the scan counts every declaration shape, two in one file as two, and nothing else', () => {
    expect(prefixDefs([
      ['a.ts', "export const DOCS_PAGE_PREFIX = '/docs';"],
      ['b.ts', "  const DOCS_PAGE_PREFIX='/docs';\nlet DOCS_PAGE_PREFIX = p;"],
      ['c.ts', [
        "import { DOCS_PAGE_PREFIX } from '../../shared/docs.js';",
        "const p = DOCS_PAGE_PREFIX + '/';",
        "// const DOCS_PAGE_PREFIX = '/docs' (prose)",
        'export { DOCS_PAGE_PREFIX };',
        "if (u.startsWith(DOCS_PAGE_PREFIX)) return '/docs';",
      ].join('\n')],
    ])).toEqual(['a.ts', 'b.ts', 'b.ts']);
  });

  it('is declared exactly once, in shared/docs.ts', () => {
    const files = TS_ROOTS.flatMap(tsSources).map((f) => [rel(f), readFileSync(f, 'utf8')] as const);
    // Vacuity: the walk reached all four roots, so an empty result could not pass the pin below.
    for (const want of ['shared/docs.ts', 'server/src/index.ts', 'pwa/src/app.tsx', 'agent/src/server.ts']) {
      expect(files.map(([name]) => name), want).toContain(want);
    }
    expect(prefixDefs(files)).toEqual(['shared/docs.ts']);
  });

  it("its value is '/docs': the declaration is that literal, and the import reads it", () => {
    expect(DOCS_PAGE_PREFIX).toBe('/docs');
    expect(readFileSync(path.join(ccrcRoot, 'shared', 'docs.ts'), 'utf8'))
      .toMatch(/^export const DOCS_PAGE_PREFIX = '\/docs';$/m);
  });
});

// ---- Task 6: the helper's FAILURES and REDACT_RULES (row 48), one redactor in two languages (row 62, helper
// half), and the helper source's hygiene (spec 2026-10-01 section 2 (a) Shape, (b) exit contract and One redactor,
// section 7.2) ----
// The python side is the SHIPPED helper, extracted out of ccd/ccd's heredoc and imported as a module (`unitJson`).
// Aliased imports: this block sits below the file's own imports, so it binds no local name those may already bind.
// It reuses the module scope's `readFileSync` and `path`; ccd/ccd's own path is `CCD`, never spelled here
// (`single-definition.test.ts`, "one path to the ccd script").
import { afterAll as afterAllT6 } from 'vitest';
import { spawnSync as spawnSyncT6 } from 'node:child_process';
import { writeFileSync as writeFileT6 } from 'node:fs';
import {
  DOCS_CCD_FAILURES as ccdFailuresT6, redactDocsText as redactTextT6,
} from '../../shared/docs.js';
import { pythonRedactorTables as pythonRedactorTablesT6 } from './census-w5/redactors.js';
import { CCD as ccdScriptT6, makeCcdHarness as harnessT6 } from './ccdWsHelpers.js';
import { REAL_PYTHON3 as realPythonT6 } from './ccdDocsHelpers.js';
import {
  DOCS_PY_CLOSE as pyCloseT6, DOCS_PY_OPEN as pyOpenT6, docsHelperSource as helperSourceT6, pyLiteral as pyLiteralT6,
  unitJson as unitJsonT6,
} from './docsHelperPy.js';

describe('the helper FAILURES equal shared/docs.ts, and its redaction is shared/redact.mjs\'s (row 48)', () => {
  const h = harnessT6('ccd-docs-');
  afterAllT6(() => h.cleanup());
  /** Read when a case runs, never at collection: a missing helper reds these cases, not the file's others. */
  const src = (): string => helperSourceT6();

  it('FAILURES is exactly DOCS_CCD_FAILURES, as a set, in both directions', () => {
    const py = unitJsonT6<string[]>(h.home, 'out(sorted(H.FAILURES))');
    const ts: readonly string[] = ccdFailuresT6;
    expect(new Set(ts).size, 'DOCS_CCD_FAILURES holds no word twice').toBe(ts.length);
    expect(py.filter((w) => !ts.includes(w)), 'in the helper only').toEqual([]);
    expect(ts.filter((w) => !py.includes(w)), 'in shared/docs.ts only').toEqual([]);
    expect(py).toHaveLength(ts.length);
    // The range words (X2 P1.2) are ccd's: each is in both sets, and none is hidden by the set comparison above.
    for (const w of ['snapshot-gone', 'range-too-large', 'prepare-busy']) {
      expect(py, `${w} in the helper`).toContain(w);
      expect(ts, `${w} in DOCS_CCD_FAILURES`).toContain(w);
    }
  });

  it('the helper has no python rule table (D-7077)', () => {
    expect(pythonRedactorTablesT6()).toEqual([]);
  });

  it('the helper\'s redact runs the docs profile through the CLI, and without one it redacts nothing by a copy (D-7077)', () => {
    const s = 'fatal: https://u:tok@example.invalid/x?token=t\nAuthorization: Bearer y';
    const py = unitJsonT6<[string, string, string]>(h.home, [
      `s = ${JSON.stringify(s)}`,
      'class NoCli(H.Sys):',
      '    redact_cli = None',
      'try:',
      '    NoCli().redact(s)',
      "    bare = 'answered'",
      'except H.RedactorFailed:',
      "    bare = 'RedactorFailed'",
      'out([H.redact(s), bare, type(H.SYS).redact_cli])',
    ].join('\n'));
    expect(py).toEqual([redactTextT6(s), 'RedactorFailed', path.resolve(ccdScriptT6, '..', '..', 'shared', 'redact-cli.mjs')]);
  });

  it('each is ONE single-line NAME= literal, between the docs-parity markers', () => {
    expect(pyLiteralT6(src(), 'FAILURES')).toMatch(/^frozenset\(\{'[a-z-]+'(?:,'[a-z-]+')*\}\)$/);
    const lines = src().split('\n');
    const begin = lines.indexOf('# docs-parity: begin');
    const end = lines.indexOf('# docs-parity: end');
    for (const name of ['FAILURES']) {
      const at = lines.findIndex((l) => l.startsWith(`${name}=`));
      expect(at > begin && at < end, `${name} sits inside the block`).toBe(true);
    }
  });

  it('CONTROL: pyLiteral counts a second binding in any spelling, and refuses one that is not canonical', () => {
    expect(pyLiteralT6('A=1\nAB=2\nif A == 1:\n    B = A\n', 'A')).toBe('1');
    expect(() => pyLiteralT6('A=1\n    A = 2\n', 'A')).toThrow(/bound 2 times/);
    expect(() => pyLiteralT6('A=1\nA: int = 2\n', 'A')).toThrow(/bound 2 times/);
    expect(() => pyLiteralT6('A=1\nA += 2\n', 'A')).toThrow(/bound 2 times/);
    expect(() => pyLiteralT6('A=1\ndef A():\n    pass\n', 'A')).toThrow(/bound 2 times/);
    expect(() => pyLiteralT6('A = 1\n', 'A')).toThrow(/not the single-line/);
    expect(() => pyLiteralT6('B=1\n', 'A')).toThrow(/bound 0 times/);
  });
});

describe('one redactor: the helper and shared/docs.ts agree over one corpus (row 62, helper half)', () => {
  const h = harnessT6('ccd-docs-');
  afterAllT6(() => h.cleanup());
  // Token bodies are built at run time, so this public file never carries a contiguous token-shaped literal.
  const BODY24 = 'A1b2'.repeat(6);
  const CORPUS: readonly string[] = [
    '',
    'fatal: could not read from remote repository.',
    'https://u:tok@example.invalid/x',
    'fatal: unable to access https://u:tok@example.invalid/x.git/: 403',
    'https://a:b@h1/ https://c:d@h2/',
    'https://example.invalid/a/b@c',
    'GET /x?access_token=abc&x=1',
    'GET /x?a=1&token=z',
    'GET /x?my_token=abc',
    `remote: gho_${BODY24} rejected`,
    `ghs_${BODY24} ghu_${BODY24} (ghp_${BODY24})`,
    `ghp_${'a'.repeat(19)}`,
    `ghx_${BODY24}`,
    'Authorization: Basic xyz',
    'before\n> Authorization: Bearer y\nafter',
    'line1\r\nAuthorization: x\r\nline3',
    'a\rAuthorization: x\rb',
    'a\u{2028}Authorization: x\u{2029}b',
    'Authorization: a\nx\nAuthorization: b',
    'x\nAuthorization:',
    'a https://u:p@h/x?token=t&access_token=q\nAuthorization: Bearer y\nz',
    'https://u\u{001c}tok@h/x',
    'https://u\u{00a0}tok@h/x',
    'https://u\u{feff}tok@h/x',
    'https://u\u{d800}tok@h/x',
    'https://u tok@h/x',
    'https://u\ttok@h/x',
    'caf\u{00e9} https://\u{00e9}:\u{6587}@example.invalid/',
  ];

  it('H.redact and redactDocsText give every corpus string the same result', () => {
    const file = path.join(h.home, 'redact-corpus.json');
    writeFileT6(file, JSON.stringify(CORPUS));
    const py = unitJsonT6<string[]>(h.home, [
      'import json',
      `C = json.load(open(${JSON.stringify(file)}, encoding='utf-8'))`,
      'out([H.redact(s) for s in C])',
    ].join('\n'));
    const ts = CORPUS.map(redactTextT6);
    expect(py).toHaveLength(CORPUS.length);
    expect(CORPUS.filter((_s, i) => py[i] !== ts[i])).toEqual([]);
    // Vacuity: the corpus exercises both outcomes, so agreement is not agreement to do nothing.
    expect(CORPUS.filter((s, i) => ts[i] !== s).length).toBeGreaterThanOrEqual(12);
    expect(CORPUS.filter((s, i) => ts[i] === s).length).toBeGreaterThanOrEqual(6);
  });

  // The fourth rule runs over unbounded text before the helper's cut: its work is linear in the line, in both
  // languages. One 1 MiB line with no newline and no Authorization matches nothing, so every start is tried.
  it('H.redact redacts one 1 MiB line with no newline and no Authorization in under 2000 ms', () => {
    const r = unitJsonT6<{ ms: number; same: boolean }>(h.home, [
      'import time',
      "line = 'x' * (1024 * 1024)",
      't0 = time.monotonic()',
      'got = H.redact(line)',
      "out({'ms': (time.monotonic() - t0) * 1000, 'same': got == line})",
    ].join('\n'), { timeoutMs: 600_000 });
    expect(r.same).toBe(true);
    expect(r.ms).toBeLessThan(2000);
  }, 600_000);

  it('the helper\'s redactor is idempotent over the same corpus', () => {
    const file = path.join(h.home, 'redact-idem.json');
    writeFileT6(file, JSON.stringify(CORPUS));
    const py = unitJsonT6<boolean[]>(h.home, [
      'import json',
      `C = json.load(open(${JSON.stringify(file)}, encoding='utf-8'))`,
      'out([H.redact(H.redact(s)) == H.redact(s) for s in C])',
    ].join('\n'));
    expect(py).toEqual(CORPUS.map(() => true));
  });
});

describe('the helper source: one write, python 3.8, ASCII, and its section markers (spec section 2 (a), (b), 7.2)', () => {
  const h = harnessT6('ccd-docs-');
  afterAllT6(() => h.cleanup());
  /** Read when a case runs, never at collection: a missing helper reds these cases, not the file's others. */
  const src = (): string => helperSourceT6();
  /** The skeleton every later W1 task inserts its code after (one section each), in file order. */
  const MARKERS = [
    '# ===== docs: header =====', '# docs-parity: begin', '# docs-parity: end', '# ===== docs: core =====',
    '# ===== docs: grammar =====', '# ===== docs: runner =====', '# ===== docs: discovery =====',
    '# ===== docs: refs =====', '# ===== docs: listing =====', '# ===== docs: stamps =====',
    '# ===== docs: index =====', '# ===== docs: holders =====', '# ===== docs: drafts =====',
    '# ===== docs: tree =====', '# ===== docs: show =====', '# ===== docs: log =====', '# ===== docs: fetch =====',
    '# ===== docs: range =====', '# ===== docs: entry =====',
  ];
  const parse38 = (code: string) => spawnSyncT6(realPythonT6,
    ['-c', 'import ast, sys; ast.parse(sys.stdin.read(), feature_version=(3, 8))'], { input: code, encoding: 'utf8' });

  it('writes stdout in exactly one place, and never through print', () => {
    expect(src().match(/\bsys\.stdout\b/g) ?? []).toHaveLength(1);
    expect(src()).toMatch(/^ {4}sys\.stdout\.buffer\.write\(out\)$/m);
    // Word-bounded: `valid_fingerprint(` (Task 7) ends in the same five letters and is not a call to print.
    expect(src().match(/\bprint\(/g) ?? []).toEqual([]);
  });

  it('reads its argv by fixed index: no option-parsing library', () => {
    expect(src()).not.toMatch(/\bargparse\b|\bgetopt\b|\ballow_abbrev\b/);
  });

  it('parses as python 3.8 (and CONTROL: the same check refuses a 3.10 match statement)', () => {
    const r = parse38(src());
    expect(r.status, r.stderr).toBe(0);
    expect(parse38('match x:\n    case 1:\n        pass\n').status).not.toBe(0);
    expect(src()).not.toMatch(/\.remove(?:prefix|suffix)\(|\bfunctools\.cache\b|\bzoneinfo\b/);
  });

  it('is pure ASCII', () => {
    expect(src().split('\n').flatMap((l, i) => (/[^\x00-\x7f]/.test(l) ? [`${i + 1}: ${l}`] : []))).toEqual([]);
  });

  it('holds every section marker exactly once, in the skeleton\'s order', () => {
    const lines = src().split('\n');
    const at = MARKERS.map((m) => lines.flatMap((l, i) => (l === m ? [i] : [])));
    expect(at.map((hits) => hits.length)).toEqual(MARKERS.map(() => 1));
    const order = at.map((hits) => hits[0]!);
    expect(order).toEqual([...order].sort((a, b) => a - b));
  });

  it('the opener and the terminator are each one whole line of ccd/ccd; the extractor refuses anything else', () => {
    const ccd = readFileSync(ccdScriptT6, 'utf8').split('\n');
    expect(ccd.filter((l) => l === pyOpenT6)).toHaveLength(1);
    expect(ccd.filter((l) => l === pyCloseT6)).toHaveLength(1);
    // CONTROL: planted texts.
    expect(helperSourceT6(['x', pyOpenT6, 'import json', pyCloseT6, 'y'].join('\n'))).toBe('import json\n');
    expect(() => helperSourceT6(['x', pyOpenT6, 'a', pyCloseT6, pyOpenT6, 'b'].join('\n'))).toThrow(/opener/);
    expect(() => helperSourceT6(['x', pyOpenT6, 'a'].join('\n'))).toThrow(/terminator/);
    expect(() => helperSourceT6(['x', pyOpenT6, '', pyCloseT6].join('\n'))).toThrow(/no program/);
    expect(() => helperSourceT6(['x', pyCloseT6, 'a', pyOpenT6].join('\n'))).toThrow(/no program/);
  });

  it('importing the helper runs nothing, and VERBS names exactly the nine verbs', () => {
    // X2 P2.1 and P2.2 add the folder registry's verb and the folder read; W88 adds docs-where.
    expect(unitJsonT6<string[]>(h.home, 'out(sorted(H.VERBS))'))
      .toEqual(['docs-fetch', 'docs-folder', 'docs-folder-read', 'docs-index', 'docs-log', 'docs-show', 'docs-show-range',
        'docs-tree', 'docs-where']);
  });
});

// ---- Task 7: row 48, the rest of the parity block (spec 2026-10-01 section 2 (j) row 48) ----
// The helper's `# docs-parity: begin` / `# docs-parity: end` block holds one single-line `NAME=` literal per value
// `shared/docs.ts` declares and ccd enforces. Each is compared BY VALUE (the module imported, the attribute as
// JSON), its assignment is counted (exactly one, via `pyLiteral`), and the block's names are held equal to the
// table in both directions, so a literal added on one side only is red. Every import is aliased: this block sits
// below the file's own imports and binds no name they, or a later task's block, may bind.
import * as parityL0 from '../../shared/docs.js';
import { DOCS_SECTION_GATED as parityGated } from '../src/docs/policy.js';
import { makeCcdHarness as harnessForParity } from './ccdWsHelpers.js';
import {
  docsHelperSource as helperSourceForParity, pyLiteral as literalForParity, unitJson as unitForParity,
} from './docsHelperPy.js';

describe('the helper parity block equals shared/docs.ts, by value and in both directions (row 48)', () => {
  const PARITY: readonly (readonly [string, unknown])[] = [
    ['PROJECT_RE', parityL0.DOCS_PROJECT_RE_BODY],
    ['BARE_REF_RE', parityL0.DOCS_BARE_REF_RE_BODY],
    ['REF_MAX_CHARS', parityL0.DOCS_REF_MAX_CHARS],
    ['QUALIFIED_PREFIX_RE', parityL0.DOCS_QUALIFIED_PREFIX_RE_BODY],
    ['QUALIFIED_RE', parityL0.DOCS_QUALIFIED_REF_RE_BODY],
    ['SHA_RE', parityL0.DOCS_SHA_RE_BODY],
    ['SECTION_RE', parityL0.DOCS_SECTION_RE_BODY],
    ['REL_PATH_RE', parityL0.DOCS_REL_PATH_RE_BODY],
    ['FINGERPRINT_RE', parityL0.DOCS_FINGERPRINT_RE_BODY],
    ['MAX_BYTES_RE', parityL0.DOCS_MAX_BYTES_RE_BODY],
    ['PATH_EXCLUDED_CATEGORIES', parityL0.DOCS_PATH_EXCLUDED_CATEGORIES],
    ['PATH_EXCLUDED_RANGES', parityL0.DOCS_PATH_EXCLUDED_RANGES],
    ['PATH_MAX_BYTES', parityL0.DOCS_PATH_MAX_BYTES],
    ['PATH_MAX_COMPONENT_BYTES', parityL0.DOCS_PATH_MAX_COMPONENT_BYTES],
    ['PATH_MAX_DEPTH', parityL0.DOCS_PATH_MAX_DEPTH],
    ['DOCS_MAX_FILE_BYTES', parityL0.DOCS_MAX_FILE_BYTES],
    ['DOCS_MAX_ANSWER_BYTES', parityL0.DOCS_MAX_ANSWER_BYTES],
    ['DOCS_MAX_LISTING_WIRE_BYTES', parityL0.DOCS_MAX_LISTING_WIRE_BYTES],
    ['DOCS_MAX_ENTRIES', parityL0.DOCS_MAX_ENTRIES],
    ['DOCS_DRAFT_HASH_BUDGET', parityL0.DOCS_DRAFT_HASH_BUDGET],
    ['DOCS_MAX_DRAFTS', parityL0.DOCS_MAX_DRAFTS],
    ['DOCS_FETCH_MIN_INTERVAL_MS', parityL0.DOCS_FETCH_MIN_INTERVAL_MS],
    ['DOCS_LOG_MAX_ENTRIES', parityL0.DOCS_LOG_MAX_ENTRIES],
    ['DOCS_LOG_SUBJECT_MAX_CHARS', parityL0.DOCS_LOG_SUBJECT_MAX_CHARS],
    ['DOCS_LOG_AUTHOR_MAX_CHARS', parityL0.DOCS_LOG_AUTHOR_MAX_CHARS],
    ['DOCS_LOG_MAX_WIRE_BYTES', parityL0.DOCS_LOG_MAX_WIRE_BYTES],
    // W88: docs-where's four bounds.
    ['DOCS_WHERE_MAX_REFS', parityL0.DOCS_WHERE_MAX_REFS],
    ['DOCS_WHERE_MAX_SIDES', parityL0.DOCS_WHERE_MAX_SIDES],
    ['DOCS_WHERE_MAX_TOUCH', parityL0.DOCS_WHERE_MAX_TOUCH],
    ['DOCS_WHERE_MAX_LISTED', parityL0.DOCS_WHERE_MAX_LISTED],
    // X2 P1.2: the range verb's frame, ceiling and prepare budget, and the stat pin's modified-time grammar.
    ['DOCS_RANGE_FRAME_BYTES', parityL0.DOCS_RANGE_FRAME_BYTES],
    ['DOCS_RANGE_MAX_BYTES', parityL0.DOCS_RANGE_MAX_BYTES],
    ['DOCS_RANGE_PREPARE_BUDGET_MS', parityL0.DOCS_RANGE_PREPARE_BUDGET_MS],
    ['MTIME_NS_RE', parityL0.DOCS_MTIME_NS_RE_BODY],
    // X2 P2.1: the outside-folder label grammar, which ccd checks before any path join.
    ['FOLDER_LABEL_RE', parityL0.DOCS_FOLDER_LABEL_RE_BODY],
    // X2 P4.1: how many newest names docs-index carries per section.
    ['DOCS_INDEX_NEWEST_PER_SECTION', parityL0.DOCS_INDEX_NEWEST_PER_SECTION],
  ];
  /** The block's other names, each compared in its own shape: SECTIONS as ordered pairs (below), SECTIONS_V3 against
   *  the slugs `DOCS_SECTION_GATED` tags `sections-v3` (below, W95 1.4), FAILURES as a set and REDACT_RULES rule by
   *  rule (Task 6's row-48 cases above). */
  const OTHERS = ['SECTIONS', 'SECTIONS_V3', 'FAILURES'];
  /** The caps among them: each must be its own integer literal in the helper, never an expression or an alias. */
  const CAPS = ['REF_MAX_CHARS', 'PATH_MAX_BYTES', 'PATH_MAX_COMPONENT_BYTES', 'PATH_MAX_DEPTH', 'DOCS_MAX_FILE_BYTES',
    'DOCS_MAX_ANSWER_BYTES', 'DOCS_MAX_LISTING_WIRE_BYTES', 'DOCS_MAX_ENTRIES', 'DOCS_DRAFT_HASH_BUDGET',
    'DOCS_MAX_DRAFTS', 'DOCS_FETCH_MIN_INTERVAL_MS', 'DOCS_LOG_MAX_ENTRIES', 'DOCS_LOG_SUBJECT_MAX_CHARS',
    'DOCS_LOG_AUTHOR_MAX_CHARS', 'DOCS_LOG_MAX_WIRE_BYTES', 'DOCS_RANGE_FRAME_BYTES', 'DOCS_RANGE_MAX_BYTES',
    'DOCS_RANGE_PREPARE_BUDGET_MS', 'DOCS_INDEX_NEWEST_PER_SECTION', 'DOCS_WHERE_MAX_REFS', 'DOCS_WHERE_MAX_SIDES',
    'DOCS_WHERE_MAX_TOUCH', 'DOCS_WHERE_MAX_LISTED'];
  /** Read per case, never at collection: a missing marker reds these cases, not the whole file. */
  const src = (): string => helperSourceForParity();
  const home = harnessForParity('ccd-docs-parity-').home;
  type Measured = { values: Record<string, unknown>; sections: [string, string][]; sectionsV3: string[] };
  /** One unit run for the whole table, taken by the first case that needs it. */
  let measured: Measured | undefined;
  const py = (): Measured => {
    if (measured === undefined) {
      measured = unitForParity<Measured>(home, `
import json
NAMES = json.loads(${JSON.stringify(JSON.stringify(PARITY.map(([n]) => n)))})
out({'values': {n: getattr(H, n) for n in NAMES}, 'sections': [list(p) for p in H.SECTIONS.items()],
     'sectionsV3': list(H.SECTIONS_V3)})
`);
    }
    return measured;
  };

  it.each(PARITY.map(([n, v]) => [n, v] as const))('%s in the helper equals its shared/docs.ts value', (name, ts) => {
    expect(Object.keys(py().values)).toContain(name);
    expect(py().values[name]).toEqual(ts);
  });

  it('SECTIONS equals DOC_SECTIONS as ORDERED pairs (the order is the listing order)', () => {
    expect(py().sections).toEqual(Object.entries(parityL0.DOC_SECTIONS));
  });

  it("SECTIONS_V3 equals the slugs DOCS_SECTION_GATED tags 'sections-v3', as a set and in SECTIONS order (W95 1.4)", () => {
    // The two gates are one fact: ccd serves a section only behind `--sections v3` exactly when the server asks for it
    // only behind the `docs-sections-v3` word.
    const gated = Object.entries(parityGated).filter(([, tag]) => tag === 'sections-v3').map(([slug]) => slug);
    const v3 = py().sectionsV3;
    expect(v3.length, 'at least one section is gated behind the third word').toBeGreaterThan(0);
    expect(new Set(v3).size, 'SECTIONS_V3 names no slug twice').toBe(v3.length);
    expect([...v3].sort(), 'as a set, in both directions').toEqual([...gated].sort());
    const order = py().sections.map(([slug]) => slug);
    expect(v3.every((s) => order.includes(s)), 'each is a SECTIONS slug').toBe(true);
    expect(v3, 'in SECTIONS order').toEqual(order.filter((s) => v3.includes(s)));
    expect(v3, 'in DOC_SECTIONS order').toEqual(Object.keys(parityL0.DOC_SECTIONS).filter((s) => v3.includes(s)));
    // The literal is one line in the block, a tuple of quoted slugs.
    expect(literalForParity(src(), 'SECTIONS_V3')).toMatch(/^\('[a-z-]+'(?:,\s*'[a-z-]+')*,?\)$/);
  });

  it('docs-parity: ccd range literals equal shared', () => {
    // The frame, the range ceiling and the mtime grammar, by value, each its own single-line literal in the block.
    expect(py().values['DOCS_RANGE_FRAME_BYTES']).toBe(524288);
    expect(py().values['DOCS_RANGE_MAX_BYTES']).toBe(67108864);
    expect(py().values['DOCS_RANGE_FRAME_BYTES']).toBe(parityL0.DOCS_RANGE_FRAME_BYTES);
    expect(py().values['DOCS_RANGE_MAX_BYTES']).toBe(parityL0.DOCS_RANGE_MAX_BYTES);
    expect(py().values['MTIME_NS_RE']).toBe(parityL0.DOCS_MTIME_NS_RE_BODY);
    const lines = src().split('\n');
    const begin = lines.indexOf('# docs-parity: begin');
    const end = lines.indexOf('# docs-parity: end');
    for (const n of ['DOCS_RANGE_FRAME_BYTES', 'DOCS_RANGE_MAX_BYTES', 'MTIME_NS_RE']) {
      const at = lines.findIndex((l) => l.startsWith(`${n}=`));
      expect(at > begin && at < end, `${n} sits inside the block`).toBe(true);
    }
  });

  it('QUALIFIED_RE and SECTION_RE are DERIVED in the helper, never pasted copies', () => {
    expect(literalForParity(src(), 'QUALIFIED_RE')).toBe('QUALIFIED_PREFIX_RE+BARE_REF_RE');
    expect(literalForParity(src(), 'SECTION_RE')).toBe("'|'.join(SECTIONS)");
  });

  it('every cap is its own integer literal', () => {
    for (const n of CAPS) expect(literalForParity(src(), n), n).toMatch(/^[1-9][0-9]*$/);
  });

  it('the block between the docs-parity markers holds exactly the table, in both directions', () => {
    const lines = src().split('\n');
    const begin = lines.indexOf('# docs-parity: begin');
    const end = lines.indexOf('# docs-parity: end');
    expect(begin, 'the begin marker').toBeGreaterThanOrEqual(0);
    expect(end, 'the end marker, after the begin marker').toBeGreaterThan(begin);
    const names = lines.slice(begin + 1, end)
      .filter((l) => l.trim() !== '' && !l.startsWith('#'))
      .map((l) => /^([A-Za-z_][A-Za-z0-9_]*)=/.exec(l)?.[1] ?? `<not a single-line NAME= literal: ${l}>`);
    expect([...names].sort()).toEqual([...PARITY.map(([n]) => n), ...OTHERS].sort());
  });

  it('every table name has exactly one assignment in the helper source', () => {
    for (const n of [...PARITY.map(([name]) => name), ...OTHERS]) {
      expect(literalForParity(src(), n).length, n).toBeGreaterThan(0);
    }
  });
});

// ---- Task 8: M3.12, the GitHub slug is one rule in two languages ----
// `_gh_repo_slug` (ccd/ccd) stays the one definition for ccd's write paths; the docs helper's `slug_from_url` is
// a copy (spec 2026-10-01 section 3.11), bound here by verdict over one corpus. Each URL is set on ONE fixture
// repository and read by both sides: bash through `git config --get` inside `_gh_repo_slug`, python through the
// hardened runner (`origin_url`), and python again on the literal string.
//
// This block imports under names of its own: an appended block cannot assume the file head's import list, and
// binding one name twice is a SyntaxError.
import * as slugVitest from 'vitest';
import * as slugPath from 'node:path';
import * as slugWs from './ccdWsHelpers.js';
import * as slugPy from './docsHelperPy.js';

/** A python string literal. JSON's escapes are valid python escapes, and a non-ASCII character goes into the
 *  UTF-8 source as itself, which python reads as UTF-8 by default. */
const slugQ = (v: string): string => JSON.stringify(v);

slugVitest.describe('M3.12: slug_from_url gives _gh_repo_slug\'s verdict on every origin URL', () => {
  let h: slugWs.CcdHarness;
  let main = '';
  slugVitest.beforeAll(() => {
    h = slugWs.makeCcdHarness('ccd-docs-');
    main = h.makeRepo('demo');
  });
  slugVitest.afterAll(() => h.cleanup());

  /** [what the row is, the URL, the slug both sides must answer (null: none)]. */
  const CORPUS: ReadonlyArray<readonly [string, string, string | null]> = [
    ['https', 'https://github.com/o/r', 'o/r'],
    ['https with .git', 'https://github.com/o/r.git', 'o/r'],
    ['scp form', 'git@github.com:o/r.git', 'o/r'],
    ['ssh form', 'ssh://git@github.com/o/r.git', 'o/r'],
    ['a host that is not GitHub', 'https://example.invalid/o/r', null],
    ['three segments', 'https://github.com/o/r/x', null],
    ['a space in the name', 'https://github.com/o/r r', null],
    ['the empty string', '', null],
    ['an owner and no name', 'https://github.com/o', null],
    ['http, not https', 'http://github.com/o/r', null],
    ['userinfo before the host', 'https://u:tok' + '@github.com/o/r', null],
    ['exactly ONE prefix strips (decision 11)', 'git@github.com:https://github.com/o/r', null],
    ['only ONE trailing .git strips', 'https://github.com/o/r.git.git', 'o/r.git'],
    ['a bare owner/name: no prefix matched (decision 11)', 'example-org/example-repo', null],
    ['a bare ../x (decision 11)', '../x', null],
    ['a bare ./x (decision 11)', './x', null],
    ['a bare .x/y (decision 11)', '.x/y', null],
    ['a bare x/.y: no prefix matched, though .y is a valid name (decision 11)', 'x/.y', null],
    ['.. after a real prefix (decision 11)', 'https://github.com/../x', null],
    ['. after a real prefix (decision 11)', 'git@github.com:./x', null],
    ['a leading-dot owner after a real prefix (decision 11)', 'ssh://git@github.com/.x/y.git', null],
    ['a leading-dot NAME after a real prefix is a slug (decision 11)', 'https://github.com/x/.y', 'x/.y'],
    ['a leading-dot name in the ssh form', 'ssh://git@github.com/x/.y', 'x/.y'],
    ['a dotfiles repository in the scp form', 'git@github.com:user/.dotfiles.git', 'user/.dotfiles'],
    ['.. as the name after a real prefix (decision 11)', 'https://github.com/x/..', null],
    ['a GitLab scp form', 'git' + '@gitlab.com:o/r', null],
    ['dots INSIDE both segments stay accepted', 'git@github.com:o.x/r..y.git', 'o.x/r..y'],
    ['a trailing dot is not a leading one', 'https://github.com/o/r.', 'o/r.'],
    ['one .git strips, leaving . as the name (decision 11)', 'https://github.com/o/..git', null],
    ['. as the owner after the https prefix (decision 11)', 'https://github.com/./x', null],
    ['an organisation\'s .github repository is a slug (decision 11)', 'https://github.com/org/.github', 'org/.github'],
    ['a leading-dot OWNER is refused even with a .git (decision 11)', 'git@github.com:.x/y.git', null],
    // Non-ASCII letters: bash's ranges collate under a UTF-8 locale unless the function pins LC_ALL=C, and python's
    // match by code point. The test inherits the caller's locale, so on a host whose LANG collates these rows are
    // the ones that catch a missing pin.
    ['a non-ASCII letter in the name', `https://github.com/o/r${String.fromCharCode(0xe9)}`, null],
    ['a non-ASCII letter in the owner', `https://github.com/${String.fromCharCode(0xf3)}/r`, null],
    ['a fullwidth letter', `git@github.com:${String.fromCharCode(0xff4f)}/r.git`, null],
  ];

  slugVitest.it('every row: bash, the runner read and the literal string agree, and match the table', () => {
    const local = ['the fixture\'s own local origin', slugPath.join(h.home, 'origins', 'demo.git'), null] as const;
    const rows = [...CORPUS, local];
    const named = rows.filter(([, , want]) => want !== null).length;
    // Not vacuous in either direction: an always-null or an always-named pair could not pass.
    slugVitest.expect(named).toBeGreaterThanOrEqual(5);
    slugVitest.expect(rows.length - named).toBeGreaterThanOrEqual(5);
    for (const [label, url, want] of rows) {
      h.git(main, 'config', 'remote.origin.url', url);
      let bash: string | null;
      try { bash = h.sh('_gh_repo_slug "$DOCS_SLUG_MAIN"', { DOCS_SLUG_MAIN: main }); } catch { bash = null; }
      const py = slugPy.unitJson<{ read: string | null; viaRunner: string | null; direct: string | null; github: unknown }>(
        h.home, [
          `ctx = H.Ctx('docs-tree', ${slugQ(slugPath.join(h.home, 'projects'))}, ${slugQ(slugPath.join(h.home, 'worktrees'))},`,
          `            ${slugQ(slugPath.join(h.home, '.cc-sessions'))}, H.SYS.monotonic())`,
          `dl = H.Deadline(H.HELPER_DEADLINE_S['docs-tree'])`,
          `url = H.origin_url(H.discover(ctx, 'demo', dl), dl)`,
          `out({'read': url, 'viaRunner': None if url is None else H.slug_from_url(url),`,
          `     'direct': H.slug_from_url(${slugQ(url)}), 'github': H.github_of(url)})`,
          '',
        ].join('\n'));
      slugVitest.expect(bash, label).toBe(want);
      slugVitest.expect(py.read, label).toBe(url);
      slugVitest.expect(py.direct, label).toBe(bash);
      slugVitest.expect(py.viaRunner, label).toBe(bash);
      slugVitest.expect(py.github, label).toEqual(bash === null ? { state: 'none' } : { state: 'named', slug: bash });
    }
  }, 120_000);
});

// ---- Docs W4 Task 9: M7.9, ccrc does not know a standalone docs server (spec 2026-10-01 sections 1 and 7.3) ----
// Two needles, both built from parts so this file never spells either whole. The DIRECTORY needle may appear in the
// shipped source (ccd/, deploy/, server/src, pwa/src, agent/src, shared/) only inside the two existing ruling
// comments that explain why it is NOT special-cased, one in ccd/ccrc and one in ccd/ccrc-doctor-checks, each
// located by its anchor sentence and taken as the paragraph around it (contiguous comment lines with text; a bare
// `#` or a code line ends it), never by a line number. The NAME needle, case-insensitive, appears nowhere in
// pwa/src or in pwa/vite.config.ts. The file list is git's: tracked files plus untracked ones git would not ignore
// (so a scratch copy with a fresh `git init` scans the same set, and a gitignored secret is never read); a file
// holding a NUL byte is skipped as binary.
// Raw text on purpose: a needle in a comment counts. NOT EXHAUSTIVE. Known evasions: a name split across two
// lines; a name built from parts in code (as this block builds its own); the directory needle in another case;
// either needle in an excluded tree (server/test, docs/, README.md, CLAUDE.md, a gitignored file); and the name
// needle anywhere outside pwa/src and pwa/vite.config.ts.
// Imports under names of its own (this block is appended below others that bind theirs).
import * as m79Vitest from 'vitest';
import * as m79Fs from 'node:fs';
import * as m79Path from 'node:path';
import * as m79Cp from 'node:child_process';

const M79_DIR = ['claude', 'docs' + '-preview'].join('-');
const M79_NAME = ['doc', 'server'].join('');
// The name needle had one exception (rich-docs spec A21, M8.18): the shared Markdown library's import specifiers in
// pwa/src, while its package was named after the needle. The package is `@synapsium-labs/pinax-lib` since 1.2.0, so the
// exception is retired (D-8995): no import specifier is excepted, and the old package's name is a hit like any other.
/** The two ruling comments: file -> the anchor sentence that locates the paragraph. */
const M79_RULINGS: ReadonlyMap<string, string> = new Map([
  ['ccd/ccrc', 'A named `.' + M79_DIR + '` skip used to sit here.'],
  ['ccd/ccrc-doctor-checks', 'NO `.' + M79_DIR + '` SPECIAL CASE, DELIBERATELY'],
]);
const M79_ROOTS = ['ccd', 'deploy', 'server/src', 'pwa/src', 'agent/src', 'shared'];
const M79_PWA_CONFIG = 'pwa/vite.config.ts';

/** Every violation in `files` ([repo-relative path, text]), one line each; empty means clean. */
function m79Scan(files: ReadonlyArray<readonly [string, string]>): string[] {
  const out: string[] = [];
  const names = new Set(files.map(([name]) => name));
  for (const ruled of M79_RULINGS.keys()) if (!names.has(ruled)) out.push(`${ruled}: not scanned`);
  for (const [name, text] of files) {
    const lines = text.split('\n');
    const allowed = new Set<number>();
    const anchor = M79_RULINGS.get(name);
    if (anchor !== undefined) {
      const at = lines.flatMap((l, i) => (l.includes(anchor) ? [i] : []));
      if (at.length !== 1) out.push(`${name}: the ruling comment's anchor sentence appears ${at.length} times, want 1`);
      else {
        const prose = (i: number): boolean => /^\s*#\s*\S/.test(lines[i] ?? '');
        let lo = at[0] ?? 0;
        let hi = lo;
        while (lo > 0 && prose(lo - 1)) lo--;
        while (hi + 1 < lines.length && prose(hi + 1)) hi++;
        for (let i = lo; i <= hi; i++) allowed.add(i);
      }
    }
    const pwa = name.startsWith('pwa/src/') || name === M79_PWA_CONFIG;
    lines.forEach((line, i) => {
      if (line.includes(M79_DIR) && !allowed.has(i)) {
        out.push(`${name}:${i + 1}: the directory name outside the two ruling comments`);
      }
      if (pwa && line.toLowerCase().includes(M79_NAME)) {
        out.push(`${name}:${i + 1}: the standalone server's name in the PWA`);
      }
    });
  }
  return out;
}

/** The scanned files as git lists them (tracked, plus untracked and not ignored), text only. */
function m79Files(): Array<readonly [string, string]> {
  const listed = m79Cp.execFileSync(
    'git', ['ls-files', '-z', '--cached', '--others', '--exclude-standard', '--', ...M79_ROOTS, M79_PWA_CONFIG],
    { cwd: ccrcRoot, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 },
  );
  const out: Array<readonly [string, string]> = [];
  for (const name of new Set(listed.split('\0').filter((n) => n !== ''))) {
    const abs = m79Path.join(ccrcRoot, name);
    if (!m79Fs.existsSync(abs) || !m79Fs.statSync(abs).isFile()) continue;
    const bytes = m79Fs.readFileSync(abs);
    if (bytes.includes(0)) continue;
    out.push([name, bytes.toString('utf8')]);
  }
  return out;
}

m79Vitest.describe('M7.9: the tree does not know a standalone docs server', () => {
  const files = m79Files();
  const textOf = (name: string): string => files.find(([n]) => n === name)?.[1] ?? '';
  const swapped = (name: string, text: string): Array<readonly [string, string]> =>
    files.map(([n, t]) => [n, n === name ? text : t] as const);
  /** The violations a planted copy adds over the real tree's own, so each CONTROL proves the scanner alone. */
  const added = (planted: ReadonlyArray<readonly [string, string]>): string[] => {
    const base = new Set(m79Scan(files));
    return m79Scan(planted).filter((v) => !base.has(v));
  };

  m79Vitest.it('reaches every root, and both ruling comments carry the directory needle', () => {
    const names = files.map(([n]) => n);
    for (const want of [
      'ccd/ccrc', 'ccd/ccrc-doctor-checks', 'deploy/deploy.sh', 'server/src/index.ts', 'pwa/src/app.tsx',
      'pwa/src/lib/sw-denylist.ts', 'agent/src/server.ts', 'shared/docs.ts', M79_PWA_CONFIG,
    ]) m79Vitest.expect(names, want).toContain(want);
    for (const ruled of M79_RULINGS.keys()) m79Vitest.expect(textOf(ruled), ruled).toContain(M79_DIR);
  });

  m79Vitest.it('the shipped source is clean', () => {
    m79Vitest.expect(m79Scan(files)).toEqual([]);
  });

  m79Vitest.it('CONTROL: the old sw-denylist comment line, planted in a copy of the scanned text, is a hit', () => {
    const swFile = 'pwa/src/lib/sw-denylist.ts';
    const old = '// a ' + M79_NAME + ' at `/docs` and a preview at `/fleet` behind the same';
    const n = textOf(swFile).split('\n').length;
    m79Vitest.expect(added(swapped(swFile, textOf(swFile) + '\n' + old)))
      .toEqual([`${swFile}:${n + 1}: the standalone server's name in the PWA`]);
    const cfgN = textOf(M79_PWA_CONFIG).split('\n').length;
    m79Vitest.expect(added(swapped(M79_PWA_CONFIG, textOf(M79_PWA_CONFIG) + '\n// a Doc' + 'Server')))
      .toEqual([`${M79_PWA_CONFIG}:${cfgN + 1}: the standalone server's name in the PWA`]);
  });

  m79Vitest.it('CONTROL: the directory needle outside the ruling paragraph is a hit, inside it is not', () => {
    const dep = 'deploy/deploy.sh';
    const depN = textOf(dep).split('\n').length;
    m79Vitest.expect(added(swapped(dep, textOf(dep) + '\nSKIP="$HOME/.' + M79_DIR + '"')))
      .toEqual([`${dep}:${depN + 1}: the directory name outside the two ruling comments`]);
    const ccrc = 'ccd/ccrc';
    const lines = textOf(ccrc).split('\n');
    const at = lines.findIndex((l) => l.includes(M79_RULINGS.get(ccrc) ?? '\0'));
    m79Vitest.expect(at, 'the anchor sentence is in ccd/ccrc').toBeGreaterThanOrEqual(0);
    // One more line of the same paragraph is still inside it.
    const inside = [...lines.slice(0, at + 1), '    # see ~/.' + M79_DIR, ...lines.slice(at + 1)].join('\n');
    m79Vitest.expect(added(swapped(ccrc, inside))).toEqual([]);
    // The same line split off by a bare `#` is a paragraph of its own, so it is outside.
    const past = [...lines.slice(0, at), '    # see ~/.' + M79_DIR, '    #', ...lines.slice(at)].join('\n');
    m79Vitest.expect(added(swapped(ccrc, past)))
      .toContain(`${ccrc}:${at + 1}: the directory name outside the two ruling comments`);
  });

  m79Vitest.it('CONTROL: a ruling comment whose anchor sentence moved or doubled is a hit, never a silent pass', () => {
    const doctor = 'ccd/ccrc-doctor-checks';
    const anchor = M79_RULINGS.get(doctor) ?? '\0';
    m79Vitest.expect(added(swapped(doctor, textOf(doctor).replace(anchor, 'NO SPECIAL CASE'))))
      .toContain(`${doctor}: the ruling comment's anchor sentence appears 0 times, want 1`);
    m79Vitest.expect(added(swapped(doctor, textOf(doctor) + '\n# ' + anchor)))
      .toContain(`${doctor}: the ruling comment's anchor sentence appears 2 times, want 1`);
    m79Vitest.expect(added(files.filter(([n]) => n !== doctor))).toEqual([`${doctor}: not scanned`]);
  });

  // ---- W8a (rich-docs spec A21, M8.18): the shared Markdown library's import specifiers in pwa/src ----
  // Retired by X1's wave C (D-8995): the three cases that held an old-name import specifier green now hold it a hit, so
  // restoring the exception reds them; the library's new name is not a hit because it holds no needle. The old-name
  // cases below them marked the exception's edges and are now plain needle hits, kept as a record of those edges.
  const SRC_FILE = 'pwa/src/app.tsx';
  const hitLine = (file: string): string => {
    const n = textOf(file).split('\n').length;
    return `${file}:${n + 1}: the standalone server's name in the PWA`;
  };

  m79Vitest.it('M8.18 (retired, D-8995): the library\'s new import specifiers in pwa/src hold no needle and are not hits', () => {
    m79Vitest.expect(added(swapped(SRC_FILE, textOf(SRC_FILE) + '\n' +
      "import { frameCsp } from '@synapsium-labs/pinax-lib/frame';\n" +
      "import { mountDocFrame } from '@synapsium-labs/pinax-lib/host';\n" +
      "const r = await import('@synapsium-labs/pinax-lib/render');\n" +
      'const g = await import("@synapsium-labs/pinax-lib/assets/frame/guard.js?raw");'))).toEqual([]);
  });

  m79Vitest.it('M8.18 (retired, D-8995): an old-name /frame import specifier in pwa/src is a hit', () => {
    m79Vitest.expect(added(swapped(SRC_FILE, textOf(SRC_FILE) + '\n' +
      "import { frameCsp } from '@synapsium-labs/docserver/frame';"))).toEqual([hitLine(SRC_FILE)]);
  });

  m79Vitest.it('M8.18 (retired, D-8995): old-name /host and /render import specifiers in pwa/src are hits', () => {
    const n = textOf(SRC_FILE).split('\n').length;
    m79Vitest.expect(added(swapped(SRC_FILE, textOf(SRC_FILE) + '\n' +
      "import { mountDocFrame } from '@synapsium-labs/docserver/host';\n" +
      "const r = await import('@synapsium-labs/docserver/render');")))
      .toEqual([`${SRC_FILE}:${n + 1}: the standalone server's name in the PWA`, `${SRC_FILE}:${n + 2}: the standalone server's name in the PWA`]);
  });

  m79Vitest.it('M8.18 (retired, D-8995): an old-name /assets ?raw dynamic import specifier in pwa/src is a hit', () => {
    m79Vitest.expect(added(swapped(SRC_FILE, textOf(SRC_FILE) + '\n' +
      'const g = await import("@synapsium-labs/docserver/assets/frame/guard.js?raw");'))).toEqual([hitLine(SRC_FILE)]);
  });

  m79Vitest.it('M8.18: the word in a pwa/src comment is a hit', () => {
    m79Vitest.expect(added(swapped(SRC_FILE, textOf(SRC_FILE) + '\n// the ' + M79_NAME + ' mount')))
      .toEqual([hitLine(SRC_FILE)]);
  });

  m79Vitest.it('M8.18: the specifier in a string that is not an import is a hit', () => {
    m79Vitest.expect(added(swapped(SRC_FILE, textOf(SRC_FILE) + "\nconst s = '@synapsium-labs/docserver/frame';")))
      .toEqual([hitLine(SRC_FILE)]);
  });

  m79Vitest.it('M8.18: a comment that quotes a full specifier is a hit', () => {
    m79Vitest.expect(added(swapped(SRC_FILE, textOf(SRC_FILE) + "\n// copied from '@synapsium-labs/docserver/frame' by hand")))
      .toEqual([hitLine(SRC_FILE)]);
  });

  m79Vitest.it('M8.18: a string that is not an import and holds a full specifier is a hit', () => {
    m79Vitest.expect(added(swapped(SRC_FILE, textOf(SRC_FILE) + "\nconst s = \"built from '@synapsium-labs/docserver/host'\";")))
      .toEqual([hitLine(SRC_FILE)]);
  });

  m79Vitest.it('M8.18: an /assets specifier with a .. segment is a hit', () => {
    m79Vitest.expect(added(swapped(SRC_FILE, textOf(SRC_FILE) + "\nconst g = await import('@synapsium-labs/docserver/assets/../x?raw');")))
      .toEqual([hitLine(SRC_FILE)]);
  });

  m79Vitest.it('M8.18: another scope is a hit', () => {
    m79Vitest.expect(added(swapped(SRC_FILE, textOf(SRC_FILE) + "\nimport x from '@other/docserver/frame';")))
      .toEqual([hitLine(SRC_FILE)]);
  });

  m79Vitest.it('M8.18: a longer name is a hit', () => {
    m79Vitest.expect(added(swapped(SRC_FILE, textOf(SRC_FILE) + "\nimport x from '@synapsium-labs/docserverx/frame';")))
      .toEqual([hitLine(SRC_FILE)]);
  });

  m79Vitest.it('M8.18: a trailing comment after a library import is a hit', () => {
    m79Vitest.expect(added(swapped(SRC_FILE, textOf(SRC_FILE) + "\nimport { frameCsp } from '@synapsium-labs/docserver/frame'; // " + M79_NAME)))
      .toEqual([hitLine(SRC_FILE)]);
  });

  m79Vitest.it('M8.18: /frame?raw is a hit', () => {
    m79Vitest.expect(added(swapped(SRC_FILE, textOf(SRC_FILE) + "\nconst f = await import('@synapsium-labs/docserver/frame?raw');")))
      .toEqual([hitLine(SRC_FILE)]);
  });

  m79Vitest.it('M8.18: the bare package specifier is a hit', () => {
    m79Vitest.expect(added(swapped(SRC_FILE, textOf(SRC_FILE) + "\nimport * as d from '@synapsium-labs/docserver';")))
      .toEqual([hitLine(SRC_FILE)]);
  });

  m79Vitest.it('M8.18: a library specifier in pwa/vite.config.ts is a hit', () => {
    m79Vitest.expect(added(swapped(M79_PWA_CONFIG, textOf(M79_PWA_CONFIG) + "\nimport { frameCsp } from '@synapsium-labs/docserver/frame';")))
      .toEqual([hitLine(M79_PWA_CONFIG)]);
  });
});

// ---- Docs W4 Task 10: M7.3's doctor half, one prefix in ccd/ccrc-doctor-checks (spec 2026-10-01 sections 7.2 and 7.10) ----
// `docs-sw` builds its ERE and every message from ONE assignment, `CCRC_DOCS_PAGE_PREFIX='/docs'`, at the end of the
// doctor file. This block holds that assignment to exactly one line, its value equal to the `DOCS_PAGE_PREFIX` the TS
// half above reads (the module scope's import), the quoted prefix to one occurrence in the whole file, and the
// check's own body to the variable: it spells the prefix nowhere and reads `$CCRC_DOCS_PAGE_PREFIX`.
// Raw text on purpose: a quoted prefix in a comment counts. NOT EXHAUSTIVE. Known evasions: a second prefix set
// through `declare`, `export`, `readonly`, `local`, `printf -v` or `read`, or on a line that starts with something
// else (`x=1; CCRC_DOCS_PAGE_PREFIX=...`); the prefix built from parts or spelled unquoted outside the check's body;
// and any spelling in a file other than ccd/ccrc-doctor-checks.
// It reuses the module scope's `describe`, `it`, `expect`, `readFileSync`, `path`, `ccrcRoot` and `DOCS_PAGE_PREFIX`.
const M73_DOCTOR = 'ccd/ccrc-doctor-checks';
const M73_ASSIGN = /^\s*CCRC_DOCS_PAGE_PREFIX=(.*)$/;

/** What the doctor file says about the prefix: each assignment line's value with one pair of surrounding quotes
 *  removed, how many times the quoted prefix appears anywhere, and the body of `_check_docs-sw` ('' when absent). */
function m73Doctor(text: string, prefix: string): { values: string[]; quoted: number; body: string } {
  const lines = text.split('\n');
  const values = lines.flatMap((l) => {
    const m = M73_ASSIGN.exec(l);
    if (m === null) return [];
    const raw = (m[1] ?? '').trim();
    const q = /^'([^']*)'$/.exec(raw) ?? /^"([^"]*)"$/.exec(raw);
    return [q === null ? raw : (q[1] ?? '')];
  });
  const quoted = text.split(`'${prefix}'`).length - 1 + text.split(`"${prefix}"`).length - 1;
  const start = lines.findIndex((l) => l.startsWith('_check_docs-sw() {'));
  const end = start < 0 ? -1 : lines.findIndex((l, i) => i > start && l === '}');
  const body = start < 0 || end < 0 ? '' : lines.slice(start + 1, end).join('\n');
  return { values, quoted, body };
}

describe("M7.3 (doctor half): one CCRC_DOCS_PAGE_PREFIX in the doctor file, equal to shared/docs.ts's", () => {
  const text = readFileSync(path.join(ccrcRoot, M73_DOCTOR), 'utf8');
  const got = m73Doctor(text, DOCS_PAGE_PREFIX);

  it('CONTROL: the scan reads every assignment line and quote form, counts quoted literals, and finds the body', () => {
    const planted = [
      "CCRC_DOCS_PAGE_PREFIX='/docs'",
      '  CCRC_DOCS_PAGE_PREFIX="/doc"',
      'CCRC_DOCS_PAGE_PREFIX=/x',
      "declare CCRC_DOCS_PAGE_PREFIX='/y'",
      "# a comment naming '/docs' counts as a literal",
      '_check_docs-sw() {',
      '  echo "$CCRC_DOCS_PAGE_PREFIX"',
      '}',
    ].join('\n');
    expect(m73Doctor(planted, '/docs')).toEqual({
      values: ['/docs', '/doc', '/x'], quoted: 2, body: '  echo "$CCRC_DOCS_PAGE_PREFIX"',
    });
    expect(m73Doctor('', '/docs')).toEqual({ values: [], quoted: 0, body: '' });
  });

  it('is assigned on exactly one line, and its value is DOCS_PAGE_PREFIX', () => {
    expect(got.values).toEqual([DOCS_PAGE_PREFIX]);
    expect(text).toMatch(new RegExp(`^CCRC_DOCS_PAGE_PREFIX='${DOCS_PAGE_PREFIX}'$`, 'm'));
  });

  it('the quoted prefix appears once in the whole file: the assignment', () => {
    expect(got.quoted).toBe(1);
  });

  it("_check_docs-sw reads the variable and never spells the prefix", () => {
    expect(got.body, '_check_docs-sw() not found, or not closed by a bare } at column 0').not.toBe('');
    expect(got.body).toContain('$CCRC_DOCS_PAGE_PREFIX');
    expect(got.body.includes(DOCS_PAGE_PREFIX), 'a spelled prefix in the check: interpolate the variable').toBe(false);
  });
});

// ---- The Linear central key (#1444), its redactor task: a Linear API key is masked by its `lin_api_` prefix in the
// docs profile as in egress, and the helper follows with no python table of its own, because it runs the docs profile
// through shared/redact-cli.mjs. A prefix added to the egress profile alone reds the first case; a python rule table
// added for it reds "the helper has no python rule table" above. The key body is built at run time, so this public
// file carries no contiguous token-shaped literal. ----
describe('the docs profile masks a Linear API key by its prefix, and the helper follows through the CLI (#1444)', () => {
  const h = harnessT6('ccd-docs-');
  afterAllT6(() => h.cleanup());
  const KEY = ['lin', 'api', 'fixtureK3y0001'].join('_');
  const ROWS: readonly (readonly [input: string, output: string])[] = [
    [`key ${KEY} rejected`, 'key lin_api_*** rejected'],
    [`export LINEAR=${KEY}_two`, 'export LINEAR=lin_api_***'],
    ['the lin_api_ prefix alone', 'the lin_api_ prefix alone'],
  ];

  it('redactDocsText masks the key and keeps a bare prefix', () => {
    expect(ROWS.map(([input]) => redactTextT6(input))).toEqual(ROWS.map(([, output]) => output));
  });

  it('H.redact gives the same answer, with no python rule table', () => {
    const file = path.join(h.home, 'redact-linear.json');
    writeFileT6(file, JSON.stringify(ROWS.map(([input]) => input)));
    const py = unitJsonT6<string[]>(h.home, [
      'import json',
      `C = json.load(open(${JSON.stringify(file)}, encoding='utf-8'))`,
      'out([H.redact(s) for s in C])',
    ].join('\n'));
    expect(py).toEqual(ROWS.map(([, output]) => output));
    expect(pythonRedactorTablesT6()).toEqual([]);
  });
});

// ---- Docs W5b-1 Task 11: the doctor's one cap literal (rich-docs spec A12) ----
// `ccd/ccrc-doctor-checks` names the five `ccd caps` words the Docs screen's features need in ONE assignment,
// `CCRC_DOCTOR_DOCS_CAPS`, because a shell file cannot import the server's constants (W5b's two, X2's range and
// folders words, placed by P2.1 Step 0, and the programmes section's word, W95 1.4). This block holds that one line
// equal to the five constants joined by a space, so a word renamed on one side reds here. Every import is aliased.
import * as docsCapsVitest from 'vitest';
import * as docsCapsFs from 'node:fs';
import * as docsCapsPath from 'node:path';
import {
  DOCS_LOG_CAP as docsLogCapForDoctor, DOCS_SECTIONS_CAP as docsSectionsCapForDoctor,
  DOCS_RANGE_CAP as docsRangeCapForDoctor, DOCS_FOLDERS_CAP as docsFoldersCapForDoctor,
  DOCS_SECTIONS_V3_CAP as docsSectionsV3CapForDoctor,
} from '../src/ccdargv.js';

docsCapsVitest.describe("CCRC_DOCTOR_DOCS_CAPS is one literal, equal to ccdargv's five docs cap constants", () => {
  const text = docsCapsFs.readFileSync(docsCapsPath.join(ccrcRoot, 'ccd', 'ccrc-doctor-checks'), 'utf8');
  const lines = text.split('\n').filter((l) => /^\s*CCRC_DOCTOR_DOCS_CAPS=/.test(l));

  docsCapsVitest.it('is assigned on exactly one line, its value the five constants joined by a space', () => {
    docsCapsVitest.expect(lines).toHaveLength(1);
    docsCapsVitest.expect(lines[0]).toBe(`CCRC_DOCTOR_DOCS_CAPS='${[docsLogCapForDoctor, docsSectionsCapForDoctor,
      docsRangeCapForDoctor, docsFoldersCapForDoctor, docsSectionsV3CapForDoctor].join(' ')}'`);
  });
});
