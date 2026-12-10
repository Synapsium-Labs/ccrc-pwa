// Single-definition scanners, one area of the guard that used to be one file (see ./helpers.ts for the doctrine and the shared walkers).
import { describe, it, expect } from 'vitest';
import { spawnSync } from 'node:child_process';
import { readFileSync, existsSync } from 'node:fs';
import path from 'node:path';
import { callsIn, parsedFile, sourceOfSymbol, symbolOf } from '../scan/symbols.js';
import { identifierReferences, parseSource, stringExpressions } from '../scan/parse.js';
import { hibernateActSites, sleepVerdictLadders } from '../census-w4/sleep.js';
import { retirePortReaders, retireRowSteps } from '../census-w4/retire.js';
import { RETIRE_STEPS } from '../../src/retire.js';
import { SLEEP_POLICY_NAMES } from '../../src/sleep.js';
import { SWITCHES } from '../../../shared/switches.js';
import { ALL, ALL_MJS, BASH, CLEANUP_SEED, HISTORY_DIR, HISTORY_MJS, ccrcRoot, codeLines, here, holdersOf, mjsUnder, prose, rel, stallCode, stallCodeText } from './helpers.js';


// D-5841 (D3, #755; plan docs/superpowers/plans/2026-10-17-coordinator-first-routing.md, Durability). APPENDED. The
// brief watch has ONE home: its two timers, its decider and the wave brief's subject are defined in
// `server/src/coord/briefwatch.ts` alone, and the subject is spelled on no other source code line, so `dispatchRun`'s
// brief and the pass that looks for it cannot drift apart. Code lines only (`stallCode`).
describe('the brief watch is defined once (D-5841)', () => {
  const holders = (re: RegExp): string[] =>
    ALL.filter((f) => rel(f).startsWith('server/src/') && re.test(stallCode(f))).map(rel).sort();
  const defines = (name: string): RegExp =>
    new RegExp(`\\bfunction\\s+${name}\\b|\\b(?:const|let|var)\\s+${name}\\s*=`);
  const HOME = 'server/src/coord/briefwatch.ts';

  it('CONTROL: the patterns see a definition and pass over comment lines', () => {
    expect(defines('briefStep').test('export function briefStep(b: B, now: number): BriefStep {')).toBe(true);
    expect(stallCodeText("// the subject is 'wave-brief'\nconst x = 1;")).not.toMatch(/'wave-brief'/);
  });

  it('the two timers are 5 and 10 minutes, defined in briefwatch.ts alone', () => {
    const src = stallCode(path.join(ccrcRoot, HOME));
    expect(src).toMatch(/export const BRIEF_RETRY_MS = 5 \* 60_000;/);
    expect(src).toMatch(/export const BRIEF_NOTICE_MS = 10 \* 60_000;/);
    for (const name of ['BRIEF_RETRY_MS', 'BRIEF_NOTICE_MS', 'BRIEF_RETRY_DETAIL', 'BRIEF_NOTICE_DETAIL',
      'WAVE_BRIEF_SUBJECT', 'briefStep', 'briefNotTakenSubject', 'briefNotTakenTag']) {
      expect(holders(defines(name)), name).toEqual([HOME]);
    }
  });

  it("the wave brief's subject is spelled on one source code line", () => {
    expect(holders(/['"]wave-brief['"]/)).toEqual([HOME]);
    expect(stallCode(path.join(ccrcRoot, 'server/src/coord/dispatch.ts'))).toMatch(/subject: WAVE_BRIEF_SUBJECT\b/);
  });
});


// D-5513 (plan docs/superpowers/plans/2026-10-18-accounts-connect.md, Task A10). APPENDED. The credential shapes have
// one home, `CREDENTIAL_MASKS` in `shared/api.ts`, beside the mask's two words; the egress mask has one home,
// `server/src/accounts/mask.ts`; and `redact.ts`'s approval-row redactor reads its generic `sk-` and JWT shapes from
// the registry rather than keeping a second copy that could drift from the egress mask's.
describe('the credential shapes and the egress mask each have one home (D-5513)', () => {
  const holders = (re: RegExp): string[] => ALL.filter((f) => re.test(stallCode(f))).map(rel).sort();
  const decl = (c: string): RegExp => new RegExp(`\\b(?:const|let|var|function|class)\\s+${c}\\b|\\btype\\s+${c}\\s*=|\\binterface\\s+${c}\\b`);
  it('CONTROL: the pattern sees a declaration and passes over a use', () => {
    expect(decl('CREDENTIAL_MASKS').test('export const CREDENTIAL_MASKS = [')).toBe(true);
    expect(decl('CREDENTIAL_MASKS').test("import { CREDENTIAL_MASKS } from '../../../shared/api.js';")).toBe(false);
  });
  it('the shapes and the mask words are declared once, in shared/api.ts', () => {
    for (const c of ['CREDENTIAL_MASKS', 'CredentialMask', 'CredentialMaskId', 'credentialMaskSource', 'SECRET_MASK',
      'SECRET_MASK_TOO_LARGE']) {
      expect(holders(decl(c)), c).toEqual(['shared/api.ts']);
    }
  });
  it('the mask lives in its one file', () => {
    for (const c of ['SecretMasker', 'DrawerMask', 'SHAPE_ONLY_MASKER', 'fingerprintOf', 'fingerprintGeneration',
      'fingerprintRow', 'fingerprintAnswerOf']) {   // the last two: D-5996
      expect(holders(decl(c)), c).toEqual(['server/src/accounts/mask.ts']);
    }
    expect(holders(decl('shapeMatchers')), 'shapeMatchers').toEqual(['server/src/accounts/shapes.ts']);   // D-7513
  });
  it("maskSecretAssigns's file and mask.ts read the shapes from CREDENTIAL_MASKS, and no other file spells one", () => {
    expect(holders(/\bcredentialMaskSource\('genericSk'\)/)).toEqual(['server/src/coord/redact.ts']);
    expect(holders(/\bcredentialMaskSource\('jwt'\)/)).toEqual(['server/src/coord/redact.ts']);
    // D-7513. The second reader is legitimately different (another host): the box frames reducer (Desktop polish wave
    // 187) runs on the test box, which cannot import `shapes.ts`, and asks only whether a frame holds a shape, to refuse it
    // whole; it masks nothing and spells no shape (the line below still holds it to that).
    expect(holders(/\bCREDENTIAL_MASKS\b/).filter((f) => f !== 'shared/api.ts')).toEqual(['server/src/accounts/shapes.ts', 'shared/framesReduce.ts']);
    // A second copy of a shape's source: the Anthropic family's prefix, the generic rule, or the JWT header pair.
    expect(holders(/sk-ant-\[|sk-\[A-Za-z0-9_-\]\{8,\}|eyJ\[A-Za-z0-9_-\]\+\\\.eyJ/)).toEqual(['shared/api.ts']);
  });
  it('the shape half has one owner: SecretMasker splices and walks through shapes.ts, and keeps no copy (D-7513)', () => {
    const mask = 'server/src/accounts/mask.ts';
    const named = (sym: string): string[] => callsIn(symbolOf(mask, sym)).map((c) => c.name ?? '');
    expect(named('SecretMasker.maskWithCarry')).toEqual(expect.arrayContaining(['shapeSpans', 'spliceMasked']));
    expect(named('SecretMasker.maskDeep')).toEqual(expect.arrayContaining(['walkStrings']));
    expect(parsedFile(mask).symbols.map((x) => x.name)).not.toContain('SecretMasker.walk');
    // and the shape-only mask splices the same spans: no private copy of shapeSpans behind SHAPE_MASK
    expect(callsIn(symbolOf('server/src/accounts/shapes.ts', 'maskShapes')).map((c) => c.name ?? ''))
      .toEqual(expect.arrayContaining(['shapeSpans', 'spliceMasked']));
    for (const c of ['shapeSpans', 'spliceMasked', 'walkStrings', 'SHAPE_MASK']) {
      expect(holders(decl(c)), c).toEqual(['server/src/accounts/shapes.ts']);
    }
  });
});


// Named workspaces review fixes: vocabularies the PWA and the server both read are declared ONCE in `shared/` and the
// other side imports them. Each was spelled twice before (the rename words' `BAD_TITLE_REASONS`; the Linear failure
// arms as the server's `LINEAR_FAILURES` beside the PWA's `LOOKUP_NOTE` keys, and the preview's wire type as a loose
// interface), which is how an arm gets added on one side only.
describe('the named-workspace vocabularies have one home each', () => {
  const holders = (re: RegExp): string[] => ALL.filter((f) => re.test(stallCode(f))).map(rel).sort();
  const decl = (c: string): RegExp => new RegExp(`\\b(?:const|let|var|function|class)\\s+${c}\\b|\\btype\\s+${c}\\s*=|\\binterface\\s+${c}\\b`);
  it('CONTROL: the pattern sees a declaration and passes over a use', () => {
    expect(decl('LINEAR_FAILURES').test("export const LINEAR_FAILURES = [")).toBe(true);
    expect(decl('LINEAR_FAILURES').test("import { LINEAR_FAILURES } from '../../../shared/linear';")).toBe(false);
  });
  it('the Linear failure arms and the preview answer are declared once, in shared/linear.ts', () => {
    for (const c of ['LINEAR_FAILURES', 'LinearFailure', 'ResolveAnswer']) expect(holders(decl(c)), c).toEqual(['shared/linear.ts']);
  });
  it('the bad-title reasons are declared once, in shared/refusal.ts, and no source spells the three words as a list', () => {
    for (const c of ['BAD_TITLE_REASONS', 'BadTitleReason']) expect(holders(decl(c)), c).toEqual(['shared/refusal.ts']);
    expect(holders(/'blank'\s*,\s*'control-characters'\s*,\s*'too-long'/)).toEqual(['shared/refusal.ts']);
  });
  it('the workspace id `${project}-${slug}` is spelled once, by workspaceId in shared/slug.ts', () => {
    const spelled = /`[^`]*\$\{\s*(?:ctx\.)?project\s*\}-\$\{\s*(?:ctx\.|preview\.|plan\.ask\.)?slug\s*\}/;
    expect(spelled.test('`${project}-${slug}`'), 'CONTROL: the pattern sees the spelling').toBe(true);
    expect(spelled.test('`new workspace ${project}-${preview.slug} · branch`'), 'CONTROL: and the preview line').toBe(true);
    expect(holders(spelled).filter((f) => f !== 'shared/slug.ts')).toEqual([]);
    expect(holders(/\bexport const workspaceId\b/)).toEqual(['shared/slug.ts']);
  });
});


// PATH IDENTITY W2 (spec 2026-10-12 §3.4). APPENDED, for the reason the blocks above state: `session-hook.test.ts`'s
// citation audit cites this file by line. A `collect` `done`'s leaf words (`meas.leaf`) are ONE L0 table's keys in
// `shared/api.ts`, and the runtime list derives from it. A second hand copy (a reader in `childReclaimSweep.ts` that
// lists the two words itself, say) would drift from ccd's emit census, which reads the L0 list. KNOWN WIDTH: the two
// words as a pair (a table, a union or an array) are seen; either word alone is ordinary copy and is not scanned.
describe('path identity W2: the collect leaf words are spelled once, in shared/api.ts', () => {
  const PAIR = /\bremoved:\s*true\b[^}]*\babsent:\s*true\b|\babsent:\s*true\b[^}]*\bremoved:\s*true\b|['"]removed['"]\s*[,|]\s*['"]absent['"]|['"]absent['"]\s*[,|]\s*['"]removed['"]/;
  const api = (): string => readFileSync(path.join(ccrcRoot, 'shared/api.ts'), 'utf8');

  it('CONTROL: the pair pattern sees a table, a union and an array, either way round, and passes over two comparisons', () => {
    expect(PAIR.test('const T = { removed: true, absent: true };')).toBe(true);
    expect(PAIR.test("type W = 'absent' | 'removed';")).toBe(true);
    expect(PAIR.test("const W = ['removed', 'absent'];")).toBe(true);
    expect(PAIR.test("x.word === 'removed' || x.word === 'absent'")).toBe(false);
  });

  it('COLLECT_LEAF_END_WORDS derives from its table', () => {
    expect(api()).toMatch(/export const COLLECT_LEAF_END_WORDS[^=]*=\s*\n?\s*Object\.keys\(COLLECT_LEAF_END_TABLE\)/);
    expect(api(), 'a hand-written array').not.toMatch(/export const COLLECT_LEAF_END_WORDS[^=]*=\s*\[/);
  });

  it('the two words are spelled as a vocabulary in shared/api.ts alone', () => {
    const holders = ALL.filter((f) => PAIR.test(readFileSync(f, 'utf8'))).map(rel).sort();
    expect(holders).toEqual(['shared/api.ts']);
  });
});


// W2-1 Task 1 (W2-D33): the exports the deploy lane reads are each defined once. APPENDED after the last describe, for
// the reason the CCRC HISTORY block above states; no import line is added. ALL_MJS, HISTORY_DIR, stallCode and rel are
// that block's.
describe('ccrc history: the deploy lane exports are each defined once (W2-D33; W2-1 Task 1)', () => {
  const DEFINES = (name: string): RegExp => new RegExp(`^\\s*(?:export\\s+)?function\\s+${name}\\s*\\(`);
  const definers = (name: string): string[] =>
    ALL_MJS.filter((f) => stallCode(f).split('\n').some((l) => DEFINES(name).test(l))).map(rel).sort();
  /** The body of the function whose head line `head` matches: from that line to the first line that is exactly `}`. */
  const bodyOfFn = (src: string, head: RegExp): string => {
    const lines = src.split('\n');
    const at = lines.findIndex((l) => head.test(l));
    if (at < 0) return '';
    const end = lines.findIndex((l, i) => i > at && l === '}');
    return lines.slice(at, end + 1).join('\n');
  };
  const DERIVE = path.join(HISTORY_DIR, 'derive.mjs');
  const RECALL = path.join(HISTORY_DIR, 'recall.mjs');
  const BLOB_SQL = ["'SELECT z FROM blobs WHERE blob_id = ?'", "'SELECT raw_len FROM blobs WHERE blob_id = ?'"] as const;

  it('CONTROL: the definition pattern sees a declaration, exported or not, and never a call or an import', () => {
    expect(DEFINES('stampAtOrBefore').test('export function stampAtOrBefore(rows, index) {')).toBe(true);
    expect(DEFINES('stampAtOrBefore').test('function stampAtOrBefore(copy, uuid) {')).toBe(true);
    expect(DEFINES('stampAtOrBefore').test('    fileAtEofAfterBoundary: eofAfterBoundary({ eofMs: holding.eof_ms, boundaryTsMs: stampAtOrBefore(copy.rows, copy.index.get(b.uuid)) }),')).toBe(false);
    expect(DEFINES('stampAtOrBefore').test('  secretUnits, summaryParts, stampAtOrBefore,')).toBe(false);
    expect(bodyOfFn('x\nfunction f(a) {\n  return a;\n}\ny', /^function f\(/)).toBe('function f(a) {\n  return a;\n}');
    expect(bodyOfFn('x\n', /^function f\(/), 'an absent head reads as no body').toBe('');
  });

  it('stampAtOrBefore is defined in lib.mjs alone, and derive.mjs imports it from lib', () => {
    expect(definers('stampAtOrBefore')).toEqual(['ccd/history/lib.mjs']);
    const block = /^import \{\n([^}]*)\} from '\.\/lib\.mjs';$/m.exec(stallCode(DERIVE));
    expect(block, 'derive.mjs has no multi-line named import from ./lib.mjs').not.toBeNull();
    expect(block![1]!.split(',').map((s) => s.trim())).toContain('stampAtOrBefore');
  });

  it('each blob SELECT is spelled once in shipped code, inside blobReadStmts, and stmts takes both from it', () => {
    for (const sql of BLOB_SQL) {
      expect(ALL_MJS.filter((f) => stallCode(f).includes(sql)).map(rel), sql).toEqual(['ccd/history/derive.mjs']);
      expect(stallCode(DERIVE).split(sql).length - 1, `${sql}: spelled more than once in derive.mjs`).toBe(1);
    }
    const reads = bodyOfFn(stallCode(DERIVE), /^export function blobReadStmts\(db\) \{$/);
    for (const sql of BLOB_SQL) expect(reads, `${sql} is not in blobReadStmts`).toContain(sql);
    expect((reads.match(/\.prepare\(/g) ?? []).length, 'blobReadStmts prepares exactly the two blob reads').toBe(2);
    expect(bodyOfFn(stallCode(DERIVE), /^function stmts\(db\) \{$/)).toContain('...blobReadStmts(db),');
  });

  it('pickExpandBody is called once in shipped code, by expandEntryBody, and expandEntryText reads through expandEntryBody', () => {
    const calls = ALL_MJS.flatMap((f) => stallCode(f).split('\n')
      .filter((l) => /\bpickExpandBody\(/.test(l) && !DEFINES('pickExpandBody').test(l)).map(() => rel(f)));
    expect(calls).toEqual(['ccd/history/recall.mjs']);
    const src = stallCode(RECALL);
    expect(bodyOfFn(src, /^export function expandEntryBody\(rc, e\) \{$/)).toMatch(/\bpickExpandBody\(/);
    const text = bodyOfFn(src, /^function expandEntryText\(rc, e\) \{$/);
    expect(text, 'expandEntryText is gone or its signature moved').not.toBe('');
    expect(text).toContain('expandEntryBody(rc, e)');
    expect(text, 'expandEntryText decodes no blob of its own').not.toMatch(/\bexpandBlob\(|\bexpandParse\(/);
  });
});


// CCRC HISTORY W2-1 TASK 2 (W2-D17): isSyntheticModel is the one angle-bracket model test. APPENDED, for the reason
// the blocks above state: session-hook.test.ts's citation audit cites this file by line. O14's `declares` reads const,
// let and var only, so a function needs its own scan: lib.mjs declares it and no other .mjs under ccd/history, deploy
// or shared does, and the angle-bracket test it holds is spelled on one code line of that corpus, its own.
describe('ccrc history W2-1 Task 2: isSyntheticModel is declared once, in lib.mjs, and holds the one angle-bracket test (W2-D17)', () => {
  const CORPUS = [...new Set([...HISTORY_MJS, ...mjsUnder(path.join(ccrcRoot, 'deploy')), ...mjsUnder(path.join(ccrcRoot, 'shared'))])];
  const declaresFn = (name: string): RegExp =>
    new RegExp(`(?:^|[\\s;])(?:export\\s+)?(?:(?:async\\s+)?function\\*?\\s+${name}\\b|(?:const|let|var)\\s+${name}\\b)`);
  const ANGLE_TEST = /startsWith\(\s*['"`]<['"`]\s*\)|endsWith\(\s*['"`]>['"`]\s*\)/;

  it('CONTROL: the corpus holds lib.mjs and the gate, and the two patterns see what they look for and nothing else', () => {
    expect(CORPUS.map(rel)).toEqual(expect.arrayContaining(['ccd/history/lib.mjs', 'deploy/history-gate.mjs']));
    expect(declaresFn('isSyntheticModel').test('export function isSyntheticModel(model) {')).toBe(true);
    expect(declaresFn('isSyntheticModel').test('function isSyntheticModel(m) {')).toBe(true);
    expect(declaresFn('isSyntheticModel').test("const isSyntheticModel = (m) => m === '<x>';")).toBe(true);
    expect(declaresFn('isSyntheticModel').test('    if (isSyntheticModel(row[5])) continue;')).toBe(false);
    expect(declaresFn('isSyntheticModel').test("import { EXIT, isSyntheticModel } from '../ccd/history/lib.mjs';")).toBe(false);
    expect(ANGLE_TEST.test("  return typeof model === 'string' && model.startsWith('<') && model.endsWith('>');")).toBe(true);
    expect(ANGLE_TEST.test("  if (leadText(content).trimStart().startsWith('<local-command-stdout>')) return 'harness';")).toBe(false);
  });

  it('lib.mjs is the one file of the corpus that declares isSyntheticModel', () => {
    expect(CORPUS.filter((f) => stallCode(f).split('\n').some((l) => declaresFn('isSyntheticModel').test(l))).map(rel).sort())
      .toEqual(['ccd/history/lib.mjs']);
  });

  it('the angle-bracket model test is spelled on one code line of the corpus, the return of lib.mjs\'s isSyntheticModel', () => {
    const hits = CORPUS.flatMap((f) => stallCode(f).split('\n').filter((l) => ANGLE_TEST.test(l)).map((l) => `${rel(f)}: ${l.trim()}`));
    expect(hits).toEqual(["ccd/history/lib.mjs: return typeof model === 'string' && model.startsWith('<') && model.endsWith('>');"]);
  });
});


// W2-2a Task 1 (W2-D38): the as-of cut is defined once, in lib.mjs. APPENDED after the last describe, for the reason the
// CCRC HISTORY block above states; no import line is added. ALL_MJS, stallCode and rel are that block's.
describe('ccrc history: the as-of cut is defined once, in lib.mjs (W2-D38; W2-2a Task 1)', () => {
  const DEFINES = (name: string): RegExp => new RegExp(`^\\s*(?:export\\s+)?(?:function\\s+${name}\\s*\\(|(?:const|let|var)\\s+${name}\\s*=)`);
  const definers = (name: string): string[] =>
    ALL_MJS.filter((f) => stallCode(f).split('\n').some((l) => DEFINES(name).test(l))).map(rel).sort();

  it('CONTROL: the pattern sees a function or binding declaration, exported or not, and never a call', () => {
    expect(DEFINES('asOfCut').test('export function asOfCut({ asof, boundary, copy, kept }) {')).toBe(true);
    expect(DEFINES('asOfCut').test('const asOfCut = (i) => i;')).toBe(true);
    expect(DEFINES('asOfEntrySql').test('function asOfEntrySql(alias) {')).toBe(true);
    expect(DEFINES('asOfCut').test('  const c = asOfCut({ asof, boundary, copy, kept });')).toBe(false);
    expect(DEFINES('asOfBinds').test('  const b = xlib.asOfBinds(cut);')).toBe(false);
  });

  it('asOfCut, asOfEntrySql, asOfBinds and the node, epoch and entry statements are each defined in lib.mjs alone', () => {
    for (const name of ['asOfCut', 'asOfEntrySql', 'asOfBinds', 'asOfHiddenNodesSql', 'asOfVisibleEpochsSql', 'asOfVisibleEntriesSql', 'asOfSummaryPickSql']) expect(definers(name), name).toEqual(['ccd/history/lib.mjs']);
  });
});


// ── W2-2a Task 5 (W2-D39): the three seam names, read once each, by name, in cli.mjs alone ─────────────────────────
// APPENDED after the file's last describe, for the reason the blocks above state: session-hook.test.ts's citation audit
// cites this file by line. The allow-list describe holds every read to a name it lists. This one holds the three seam
// names to their exact holders (spec §10.1, "pinned in exact-holders form"), so a second read, a read in another
// module, a computed read, a bracketed read or a quoted name each go red here.
describe('ccrc history W2-2a Task 5: the three CCRC_RECALL_ seam names are each read once, by name, in cli.mjs alone (W2-D39)', () => {
  const SEAM_NAME = /(process\.env\.)?(CCRC_RECALL_[A-Za-z0-9_]*)/g;
  const seamUses = (code: string): string[] =>
    [...code.matchAll(SEAM_NAME)].map((m) => `${m[1] === undefined ? 'named' : 'read'} ${m[2]}`);

  it('CONTROL: the needle tells a dotted read from a bare, bracketed or quoted name, and sees no comment line', () => {
    expect(seamUses('const a = process.env.CCRC_RECALL_ASOF ?? null;')).toEqual(['read CCRC_RECALL_ASOF']);
    expect(seamUses("const k = 'CCRC_RECALL_ARM'; const v = process.env[k];")).toEqual(['named CCRC_RECALL_ARM']);
    expect(seamUses("const s = process.env['CCRC_RECALL_SESSION'];")).toEqual(['named CCRC_RECALL_SESSION']);
    expect(seamUses(stallCodeText('  // CCRC_RECALL_ASOF is read below\n * CCRC_RECALL_ARM\nconst x = 1;'))).toEqual([]);
  });

  it('cli.mjs reads CCRC_RECALL_SESSION, CCRC_RECALL_ARM and CCRC_RECALL_ASOF once each, dotted, and no other history module names one', () => {
    const uses = HISTORY_MJS.flatMap((f) => seamUses(stallCode(f)).map((u) => `${rel(f)}: ${u}`)).sort();
    expect(uses).toEqual([
      'ccd/history/cli.mjs: read CCRC_RECALL_ARM',
      'ccd/history/cli.mjs: read CCRC_RECALL_ASOF',
      'ccd/history/cli.mjs: read CCRC_RECALL_SESSION',
    ]);
  });
});


// CODEX BRIDGE STAGE 1, TASK 5: the auth library's three side-file names (its checkpoint, its status file and its lock)
// are module constants in ccd/ccgpt-auth.py, and bash and node ask its CLI (`paths`, `secret-files`, `status`) rather
// than spell them. APPENDED, for the reason the blocks above state: session-hook.test.ts's citation audit cites this
// file by line. Tests, docs and README.md are prose about the names and are left out; the credential's own name,
// `auth.json`, is not covered (it is spelled in today's bash, tests and README).
describe('codex bridge Stage 1 Task 5: the auth library owns its side-file names', () => {
  it('the auth library\'s side-file names are spelled only in ccd/ccgpt-auth.py', () => {
    const r = spawnSync('git', ['-C', ccrcRoot, 'grep', '-l', '-e', 'auth.pending.json', '-e', 'auth.status.json',
      '-e', 'auth.json.lock', '--', ':!server/test', ':!docs', ':!README.md'], { encoding: 'utf8' });
    // git grep answers 1 for "no match" and above 1 for a failure: neither is the answer this row expects, and a
    // failure must never read as an empty list.
    if (r.status !== 0 && r.status !== 1) throw new Error(`git grep exited ${String(r.status)}: ${(r.stderr || '').trim()}`);
    expect(r.stdout.split('\n').filter(Boolean).sort()).toEqual(['ccd/ccgpt-auth.py']);
  });
});


// usage-user-agent (model-class-advance, D-8781): ccd/ccgpt-auth.py, which the catalogue probe and the usage poll both
// load, owns the Codex client version they say. This guard reds three second copies in shipped code (tests, docs and
// README.md are prose and left out): the floor's VALUE, the release cache's file NAME, and the user-agent's FORM, each
// matched as fixed text. One argued exception: the poll's `_UNVERSIONED_USER_AGENT`, the form with version 0.0.0, which
// it sends only when the library lacks the version reader, so a mismatched install still publishes; it may stand on
// that one line of ccd/ccgpt-usage.py. It does not red a floor under another value or spelling, nor the version's
// grammar, which has two argued copies (the library's comment names them).
describe('usage-user-agent: the floor, the cache name and the user-agent form are spelled once, in the auth library', () => {
  const LIB = 'ccd/ccgpt-auth.py';
  const floorOf = (src: string): string | undefined => /^CLIENT_VERSION_FLOOR = "(\d+\.\d+\.\d+)"$/m.exec(src)?.[1];
  const libText = (): string => readFileSync(path.join(ccrcRoot, LIB), 'utf8');
  /** Every `file:line` of shipped code holding `needle` as fixed text. */
  const shippedLines = (needle: string): string[] => {
    const r = spawnSync('git', ['-C', ccrcRoot, 'grep', '-n', '-F', '-e', needle, '--', ':!server/test', ':!docs', ':!README.md'],
      { encoding: 'utf8' });
    if (r.status !== 0 && r.status !== 1) throw new Error(`git grep exited ${String(r.status)}: ${(r.stderr || '').trim()}`);
    return r.stdout.split('\n').filter(Boolean);
  };
  const files = (lines: string[]): string[] => [...new Set(lines.map((l) => l.split(':')[0]!))].sort();

  it('CONTROL: the patterns read the library\'s lines and pass over a use of the name', () => {
    expect(floorOf('x = 1\nCLIENT_VERSION_FLOOR = "1.2.3"\n')).toBe('1.2.3');
    expect(floorOf('    floor = CLIENT_VERSION_FLOOR\n')).toBeUndefined();
    expect(/^CLIENT_RELEASE_NAME = "([^"]+)"/m.exec(libText())?.[1], 'the library names its cache file').toMatch(/\.json$/);
    expect(/^ {4}return "(codex_cli_rs\/%s [^"]+)" % version$/m.exec(libText())?.[1], 'the library builds the user-agent')
      .toMatch(/^codex_cli_rs\/%s \(/);
  });

  it('the floor\'s value appears in ccd/ccgpt-auth.py alone, and the probe carries no constant of its own', () => {
    const floor = floorOf(libText());
    expect(floor, 'ccd/ccgpt-auth.py declares no CLIENT_VERSION_FLOOR').toMatch(/^\d+\.\d+\.\d+$/);
    expect(files(shippedLines(floor!))).toEqual([LIB]);
    expect(shippedLines('CODEX_CLIENT_VERSION=')).toEqual([]);
  });

  it('the release cache\'s file name appears in ccd/ccgpt-auth.py alone', () => {
    const name = /^CLIENT_RELEASE_NAME = "([^"]+)"/m.exec(libText())![1]!;
    expect(files(shippedLines(name))).toEqual([LIB]);
  });

  it('the user-agent\'s form appears in ccd/ccgpt-auth.py, and beyond it only on the poll\'s fallback line', () => {
    const form = /^ {4}return "codex_cli_rs\/%s ([^"]+)" % version$/m.exec(libText())![1]!;
    const lines = shippedLines(form);
    expect(files(lines)).toEqual([LIB, 'ccd/ccgpt-usage.py']);
    const poll = lines.filter((l) => l.startsWith('ccd/ccgpt-usage.py:'));
    expect(poll, 'the poll spells the form only on its fallback line').toHaveLength(1);
    expect(poll[0]!.replace(/^ccd\/ccgpt-usage\.py:\d+:/, '')).toMatch(/^_UNVERSIONED_USER_AGENT = "codex_cli_rs\/0\.0\.0 /);
  });
});


// W2-2b Task 1 (W2-D42, W2-D44; O13, O14): the marker's parser, formatter and fold are defined once, in lib.mjs; the arm
// words are quoted once in ccd/history, on RECALL_ARMS' line; and every ccd/history code line naming headless-on's path
// is historyPaths' own field or the marker's one read, store.mjs's readBounded at HEADLESS_LIST_MAX_BYTES with no link
// followed. APPENDED after the last describe, for the reason the CCRC HISTORY block above states; no import line is
// added. HISTORY_MJS, ALL_MJS, stallCode and rel are that block's. KNOWN WIDTH: a path held in a variable, or
// destructured, on one line and read on a later line is not seen, as O13's own scans say of theirs.
describe('ccrc history: the headless marker and the arm words are defined once, in lib.mjs, and read one way (W2-D42, W2-D44; W2-2b Task 1)', () => {
  const DEFINES = (name: string): RegExp => new RegExp(`^\\s*(?:export\\s+)?(?:function\\s+${name}\\s*\\(|(?:const|let|var)\\s+${name}\\s*=)`);
  const definers = (name: string): string[] =>
    ALL_MJS.filter((f) => stallCode(f).split('\n').some((l) => DEFINES(name).test(l))).map(rel).sort();
  /** An arm word in quotes of any kind. */
  const ARM_WORD = /(['"`])(?:control|treatment)\1/;
  /** A code line naming the marker's path, through a historyPaths(...) result or SWITCHES. */
  const NAMES_MARKER = /\.headlessOn\b/;
  /** historyPaths' own field: the one line that may name the path without reading it. */
  const PATHS_FIELD = 'headlessOn: `${h}/${SWITCHES.headlessOn}`,';
  /** The marker's one read (W2-D44): readBounded at the marker's bound, no link followed. */
  const ONE_READ = /\breadBounded\([^,]*\.headlessOn, (?:[A-Za-z_$][\w$]*\.)?HEADLESS_LIST_MAX_BYTES, false\)/;
  const allowed = (l: string): boolean => !NAMES_MARKER.test(l) || l.trim() === PATHS_FIELD || ONE_READ.test(l);

  it('CONTROL: the patterns see a definition and not a call, a quoted arm word and not a longer one, and the one read and nothing else', () => {
    expect(DEFINES('parseHeadlessList').test('export function parseHeadlessList(text) {')).toBe(true);
    expect(DEFINES('headlessMarkerOf').test('const headlessMarkerOf = (r) => r;')).toBe(true);
    expect(DEFINES('formatHeadlessList').test('  const t = formatHeadlessList({ storeId, pairs });')).toBe(false);
    expect(ARM_WORD.test("export const RECALL_ARMS = Object.freeze(['control', 'treatment']);")).toBe(true);
    expect(ARM_WORD.test('if (arm === "treatment") return 8;')).toBe(true);
    expect(ARM_WORD.test("const c = 'controls';")).toBe(false);
    expect(ARM_WORD.test('if (RECALL_ARMS.includes(arm)) return null;')).toBe(false);
    expect(allowed('  const m = headlessMarkerOf(readBounded(P.headlessOn, HEADLESS_LIST_MAX_BYTES, false));')).toBe(true);
    expect(allowed('  const m = healthStore.readBounded(historyPaths(home).headlessOn, healthLib.HEADLESS_LIST_MAX_BYTES, false);')).toBe(true);
    expect(allowed(`    ${PATHS_FIELD}`)).toBe(true);
    expect(allowed('  const m = readBounded(P.headlessOn, CONTROL_FILE_MAX, false);')).toBe(false);
    expect(allowed('  const m = readBounded(P.headlessOn, HEADLESS_LIST_MAX_BYTES, true);')).toBe(false);
    expect(allowed("  const t = readFileSync(historyPaths(home).headlessOn, 'utf8');")).toBe(false);
    expect(allowed('  const armed = existsSync(P.headlessOn);')).toBe(false);
    expect(allowed('  const p = P.headlessOn;')).toBe(false);
  });

  it('parseHeadlessList, formatHeadlessList and headlessMarkerOf are each defined in lib.mjs alone', () => {
    for (const name of ['parseHeadlessList', 'formatHeadlessList', 'headlessMarkerOf']) expect(definers(name), name).toEqual(['ccd/history/lib.mjs']);
  });

  it('the arm words are quoted once in ccd/history, on RECALL_ARMS\' line in lib.mjs (W2-D42)', () => {
    const hits = HISTORY_MJS.flatMap((f) => stallCode(f).split('\n').filter((l) => ARM_WORD.test(l)).map((l) => `${rel(f)}: ${l.trim()}`));
    expect(hits).toEqual(["ccd/history/lib.mjs: export const RECALL_ARMS = Object.freeze(['control', 'treatment']);"]);
  });

  it('every ccd/history code line naming headless-on\'s path is historyPaths\' field or the marker\'s one bounded read (W2-D44; O13)', () => {
    const named = HISTORY_MJS.flatMap((f) => stallCode(f).split('\n').filter((l) => NAMES_MARKER.test(l)).map((l) => `${rel(f)}: ${l.trim()}`));
    expect(named, 'CONTROL: historyPaths names it').toContain(`ccd/history/lib.mjs: ${PATHS_FIELD}`);
    expect(named.filter((x) => !allowed(x.slice(x.indexOf(': ') + 2)))).toEqual([]);
  });
});


// D-5867 (plan docs/superpowers/plans/2026-10-20-consolidation-w1b-schedule-listing-redactor.md, Task C1l, Step 4;
// ARCH-66 (#801); spec §5.1 rule 3). The redactor ratchet, appended after the capability ratchet so no cited line above
// it moves. The JS/TS modules that spell redaction rule patterns of their own (`consolidationCensus.ts`'s
// `redactRuleTables`, `shared/redact.mjs` counted) were three: `coord/redact.ts`, `shared/docs.ts` and
// `ccd/history/lib.mjs`. PR 1 moved the first two into `shared/redact.mjs`; PR 2 moved the third (lib's BASE_RULES and
// CONTEXT_RULES are its history profiles), and the bound is one. The set may only shrink. The census is loaded inside the
// row, so this block adds no import line.
describe('one redaction rule table (ARCH-66): shared/redact.mjs (D-5867)', () => {
  it('exactly one module spells redaction rule patterns, shared/redact.mjs, and no TypeScript module is one', async () => {
    const { redactRuleTables } = await import('../consolidationCensus.js');
    const tables = redactRuleTables();
    expect(tables.length, `a new redaction rule table: ${tables.join(', ')}; add the rules to shared/redact.mjs`).toBe(1);
    expect(tables.filter((f) => /\.tsx?$/.test(f)), 'a TypeScript redaction table').toEqual([]);
    expect(tables).toEqual(['shared/redact.mjs']);
  });
});


describe('the tmp sweep\'s live-arm marker has no writer in the tree (fleet disk retention DR-8, D-6620)', () => {
  // `~/.ccrc/tmp-sweep-live-arm` arms the live arm's moves and its budget removals; without it the arm only records
  // what it would take. Like the stall watch's markers it is touched by hand and removed by hand, so nothing in the
  // tree may create it. Three halves: exactly one shell file names it on a code line (the sweep, which READS it);
  // in that file the name is assigned once and the variable is only ever tested with `-e`; and in TypeScript exactly
  // one file names it, shared/lifecycle.ts, which says so in a row's text and imports no node: module, so it cannot
  // write the marker.
  const NAME = 'tmp-sweep-live-arm';
  const SWEEP = path.join(ccrcRoot, 'ccd', 'ccd-tmp-sweep');

  it('CONTROL: the shell corpus was walked and the sweep is in it', () => {
    expect(BASH.map(rel)).toContain('ccd/ccd-tmp-sweep');
  });
  it('the sweep and the install\'s seed list are the shell files that name it', () => {
    expect(holdersOf(NAME)).toEqual(['ccd/ccd-tmp-sweep', CLEANUP_SEED]);
  });
  it('in the sweep it is assigned once and only ever tested with -e', () => {
    const lines = codeLines(SWEEP);
    expect(lines.filter((l) => l.includes(NAME)).map((l) => l.trim())).toEqual(['LIVE_ARM="$HOME/.ccrc/tmp-sweep-live-arm"']);
    const uses = lines.filter((l) => /\bLIVE_ARM\b/.test(l) && !l.includes(NAME)).map((l) => l.trim());
    expect(uses.length, 'CONTROL: the sweep reads it').toBeGreaterThan(0);
    for (const u of uses) expect(u, 'a use of LIVE_ARM that is not a -e test could write it').toMatch(/\[ -e "\$LIVE_ARM" \]/);
  });
  it('in TypeScript only the lifecycle manifest names it, and that file reaches no node: module', () => {
    expect(ALL.filter((f) => stallCode(f).includes(NAME)).map(rel)).toEqual(['shared/lifecycle.ts']);
    expect(stallCode(path.join(ccrcRoot, 'shared/lifecycle.ts'))).not.toMatch(/from\s+['"]node:|import\s*\(\s*['"]node:|\brequire\s*\(/);
  });
});


// CODEX BRIDGE STAGE 2, TASK 1: the upstream error codes (the seven sets) are module constants in
// ccd/codexbridge/errors.py, and every other reader imports errors.ALL_CODES rather than spell one. APPENDED, for the
// reason the blocks above state: session-hook.test.ts's citation audit cites this file by line. The codes are read from
// the module itself, so this row holds no second copy of them. ccd/ccgpt-usage.py and ccd/ccgpt-auth.py are left out:
// they classify other endpoints.
describe('codex bridge Stage 2 Task 1: the bridge owns the upstream error codes', () => {
  it('the upstream error codes are spelled once, in codexbridge/errors.py', () => {
    const py = spawnSync('python3', ['-I', '-c', [
      'import sys', 'sys.dont_write_bytecode = True', 'sys.path.insert(0, sys.argv[1])',
      'from codexbridge import errors', 'print("\\n".join(sorted(errors.ALL_CODES)))',
    ].join('\n'), path.join(ccrcRoot, 'ccd')], { encoding: 'utf8' });
    expect(py.status, py.stderr).toBe(0);
    const codes = py.stdout.split('\n').filter(Boolean);
    expect(codes.length).toBeGreaterThanOrEqual(16);
    const r = spawnSync('git', ['-C', ccrcRoot, 'grep', '-l', '-w', ...codes.flatMap((c) => ['-e', c]), '--',
      'ccd', 'shared', 'deploy', 'server/src', ':!ccd/ccgpt-usage.py', ':!ccd/ccgpt-auth.py'], { encoding: 'utf8' });
    // git grep answers 1 for "no match" and above 1 for a failure: neither is the answer this row expects, and a
    // failure must never read as an empty list.
    if (r.status !== 0 && r.status !== 1) throw new Error(`git grep exited ${String(r.status)}: ${(r.stderr || '').trim()}`);
    expect(r.stdout.split('\n').filter(Boolean).sort()).toEqual(['ccd/codexbridge/errors.py']);
  });
});


// The ack guard's single spelling (D-6777). Placed at the END of the file so
// the line anchors other documents cite in this file do not move. It reads
// `server/src/coord/store.ts` ALONE, never itself, so its needles are whole.
describe('one ack guard', () => {
  it('spells the ack guard ONCE — ackableDeliverySql, never a second copy of its clauses (D-6777)', () => {
    const store = readFileSync(path.join(ccrcRoot, 'server/src/coord/store.ts'), 'utf8');
    const CLAUSE = "AND ${prefix}rejectCode = 'undeliverable' AND ${prefix}lastError = ?";
    const BUILDER = 'const ackableDeliverySql = ';
    const EXCEPTION = "rejectCode = 'undeliverable' AND";
    expect(store.split(CLAUSE).length - 1, 'the ack guard clause is not written exactly once').toBe(1);
    expect(store.split(BUILDER).length - 1, 'the builder is not defined once').toBe(1);
    expect(store.split(EXCEPTION).length - 1, 'a second spelling of the replay-ceiling exception').toBe(1);
  });
});


// FLEET DISK RETENTION DR-15 (D-6627; spec 2026-10-23 §2.4). APPENDED, for the reason the blocks above state:
// `session-hook.test.ts`'s citation audit cites this file by line. The collector's LOOSE arm SHIPS SHADOWED: a loose
// `~/.cc-tmp` entry is removed only while `$REG/collect-loose-live` stands AND the lane itself is effectively live. The
// file is the operator's to touch BY HAND, as `collect-lane-live` is, so no line of shell names it and its one
// TypeScript spelling is its switchboard row, an L0 file that reaches no `node:` module and so cannot write it.
describe('fleet disk retention DR-15: the collector’s loose-arm marker has no writer in the tree', () => {
  const NAME = 'collect-loose-live';
  const DEFINER = 'shared/switches.ts';
  const WRITE = /\b(?:writeFile|appendFile|rename|symlink|copyFile|mkdir|truncate|unlink|rm)(?:Sync)?\s*\(|\.write\w*\s*\(/;

  it('no shell line but the install\'s seed list names it, and its one TS holder is its definer', () => {
    expect(holdersOf(NAME), 'a line of shell other than the install\'s seed list names it — a writer, or a reader this design never had').toEqual([CLEANUP_SEED]);
    expect(ALL.filter((f) => stallCode(f).includes(NAME)).map(rel).sort(), `spelled on a code line outside ${DEFINER}`)
      .toEqual([DEFINER]);
    expect(stallCode(path.join(ccrcRoot, DEFINER)), `${DEFINER} reaches a node: module or require — it could write the marker`)
      .not.toMatch(/from\s+['"]node:|import\s*\(\s*['"]node:|\brequire\s*\(/);
  });

  it('the files that name its constant are the definer and the executor, which reads it from the registry listing alone', () => {
    expect(WRITE.test('await deps.io.writeFile(`${dir}/${m}`, "");'), 'CONTROL: the pattern sees a write').toBe(true);
    const holders = ALL.filter((f) => stallCode(f).includes('COLLECT_LOOSE_LIVE_MARKER')).map(rel).sort();
    expect(holders).toEqual(['server/src/coord/collectTempRoot.ts', DEFINER]);
    for (const f of holders) expect(stallCode(path.join(ccrcRoot, f)), `${f} reaches a write`).not.toMatch(WRITE);
  });

  it('it is read in ONE place, nearest the argv: the job consults it after the lane’s own switch and before the loose verb', () => {
    // D-6114: keyed on the job's symbols (scan/symbols.ts), never a literal slice of the file. D-7168 (ARCH-44 C4k): the
    // job is its row, `TEMP_ORPHAN_RETIRE`, its port's readers and its act, so the order is the row's declaration.
    const EXEC = path.join(ccrcRoot, 'server/src/coord/collectTempRoot.ts');
    const reads = (text: string): number => stallCodeText(text).match(/(?<!RETIRE_STEPS)\.looseMarker\b/g)?.length ?? 0;
    expect(reads(sourceOfSymbol(EXEC, 'collectRetirePort')), 'the port reads the final listing’s marker once').toBe(1);
    expect(retirePortReaders(EXEC, 'collectRetirePort').filter((r) => reads(r.text) > 0).map((r) => r.step),
      'the marker is read in the loose-marker reader alone').toEqual([RETIRE_STEPS.looseMarker]);
    expect(reads(sourceOfSymbol(EXEC, 'collectTempRootAct')), 'the act reads the marker').toBe(0);
    const steps = retireRowSteps(EXEC, 'TEMP_ORPHAN_RETIRE').map((x) => x.step);
    const [live, marker] = [steps.indexOf(RETIRE_STEPS.live), steps.indexOf(RETIRE_STEPS.looseMarker)];
    expect([live, marker].every((i) => i > -1), 'an anchor is gone').toBe(true);
    expect(live).toBeLessThan(marker);
    expect(marker, 'the marker is the row’s last step, so it is read before the act').toBe(steps.length - 1);
    const act = symbolOf(EXEC, 'collectTempRootAct');
    const verbs = parsedFile(EXEC).calls.filter((c) => c.name === 'wsCollectLoose');
    expect(verbs.length, 'the loose verb is composed').toBeGreaterThan(0);
    expect(verbs.every((c) => act.start <= c.start && c.end <= act.end), 'the loose verb is composed outside the act').toBe(true);
  });
});


// FLEET DISK RETENTION (D-6643, spec 2026-10-23 §2.7.5). APPENDED, for the reason the blocks above state. The stale-archive
// arm SHIPS SHADOWED: until `$REG/stale-archive-live` exists it records "would archive" and never composes `ws-archive`.
// The file is the operator's to touch BY HAND on the fleet box, as `expire-lane-live` is, so no line of shell names it
// and its one TS holder is its definer, an L1 file that reaches no `node:` module and so cannot write it.
describe('fleet disk retention: the stale-archive arm’s live switch has no writer in the tree', () => {
  const NAME = 'stale-archive-live';
  const DEFINER = 'shared/switches.ts';

  it('no shell line but the install\'s seed list names it, and its one TS holder is its definer', () => {
    expect(holdersOf(NAME), 'a line of shell other than the install\'s seed list names it — a writer, or a reader this design never had').toEqual([CLEANUP_SEED]);
    expect(ALL.filter((f) => stallCode(f).includes(NAME)).map(rel).sort(), `spelled on a code line outside ${DEFINER}`)
      .toEqual([DEFINER]);
    expect(stallCode(path.join(ccrcRoot, DEFINER)), `${DEFINER} reaches a node: module or require — it could write the marker`)
      .not.toMatch(/from\s+['"]node:|import\s*\(\s*['"]node:|\brequire\s*\(/);
  });

  it('the files that name its constant are the definer, its re-exporter and the arm, and none reaches a write', () => {
    const WRITE = /\b(?:writeFile|appendFile|rename|symlink|copyFile|mkdir|truncate|unlink|rm)(?:Sync)?\s*\(|\.write\w*\s*\(/;
    expect(WRITE.test('await deps.io.writeFile(`${dir}/${m}`, "");'), 'CONTROL: the pattern sees a write').toBe(true);
    const holders = ALL.filter((f) => stallCode(f).includes('STALE_ARCHIVE_LIVE_MARKER')).map(rel).sort();
    expect(holders).toEqual(['server/src/archivedExpiry.ts', 'server/src/coord/staleArchive.ts', DEFINER]);
    for (const f of holders) expect(stallCode(path.join(ccrcRoot, f)), `${f} reaches a write`).not.toMatch(WRITE);
  });

  it('the arm’s verb is composed in one place: only the arm sends ws-archive its --if-no-pane flag', () => {
    const senders = ALL.filter((f) => /ifNoPane\s*:\s*true/.test(stallCode(f))).map(rel).sort();
    expect(senders).toEqual(['server/src/coord/staleArchive.ts']);
  });
});


// ARCH-77 (#812). APPENDED, for the reason the blocks above state. Child reclaim's own off switch is the operator's to touch
// BY HAND: its absence means armed, and no line of shell names it, so its one TypeScript spelling is its switchboard row, an L0
// file that reaches no `node:` module and so cannot write it. Its ONE reader is `coord/childReclaimDisabled.ts`, landed ahead
// of ARCH-44 by operator need; the other cleanup lanes never read it.
describe('ARCH-77: child reclaim’s off switch has no writer in the tree, and one reader', () => {
  const NAME = 'child-reclaim-disabled';
  const DEFINER = 'shared/switches.ts';
  const READER = 'server/src/coord/childReclaimDisabled.ts';

  it('no shell line names it, and its one TS holder is its definer', () => {
    expect(holdersOf(NAME), 'a line of shell names it — a writer, or a reader this design never had').toEqual([]);
    expect(ALL.filter((f) => stallCode(f).includes(NAME)).map(rel).sort(), `spelled on a code line outside ${DEFINER}`)
      .toEqual([DEFINER]);
    expect(stallCode(path.join(ccrcRoot, DEFINER)), `${DEFINER} reaches a node: module or require — it could write the marker`)
      .not.toMatch(/from\s+['"]node:|import\s*\(\s*['"]node:|\brequire\s*\(/);
  });

  it('the files that name its constant reach no write', () => {
    const WRITE = /\b(?:writeFile|appendFile|rename|symlink|copyFile|mkdir|truncate|unlink|rm)(?:Sync)?\s*\(|\.write\w*\s*\(/;
    expect(WRITE.test('await deps.io.writeFile(`${dir}/${m}`, "");'), 'CONTROL: the pattern sees a write').toBe(true);
    const holders = ALL.filter((f) => stallCode(f).includes('CHILD_RECLAIM_DISABLED_MARKER')).map(rel).sort();
    expect(holders).toEqual([READER, DEFINER].sort());
    for (const f of holders) expect(stallCode(path.join(ccrcRoot, f)), `${f} reaches a write`).not.toMatch(WRITE);
  });

  it('no other cleanup lane names it: expiry, collect, the dead-coordinator lane and stop-done are stopped by reclaim-paused alone', () => {
    const LANES = ['server/src/archivedExpiry.ts', 'server/src/sleepLane.ts', 'server/src/deadCoordinator.ts',
      'server/src/coord/expireArchived.ts', 'server/src/coord/endDeadCoordinator.ts', 'server/src/coord/collectTempRoot.ts',
      'server/src/coord/collectOrphanTree.ts', 'server/src/coord/staleArchive.ts'];
    for (const f of LANES) {
      const code = stallCode(path.join(ccrcRoot, f));
      expect(code, `${f} names the child-reclaim switch`).not.toMatch(/CHILD_RECLAIM_DISABLED|childReclaimDisabled|child-reclaim-disabled/);
    }
  });
});

// CODEX BRIDGE STAGE 2, TASK 10 (spec D20): the bridge's four file names are spelled once, in `laneManifest`
// (`deploy/models-op.mjs`), copied into `lane.json` as `bridgeFiles` and read from there by bash and Python; and the
// roster's two new exec fields reach bash only through that rendered file, never through a second `jq` over the
// roster. APPENDED, for the reason the block above states (session-hook.test.ts's citation audit cites this file by
// line). The file-name scan reads QUOTED literals only, over shipped code: a docstring that names a file in backticks
// is prose, and the test tree's fixtures plant the names on purpose.
describe('codex bridge Stage 2 Task 10: the bridge file names and the lane mode have one source each', () => {
  const BRIDGE_FILE_NAMES = ['bridge.stats.json', 'reasoning.sqlite', 'recordings', 'bridge.requests.jsonl'] as const;
  const shipped = (): string[] => {
    const r = spawnSync('git', ['-C', ccrcRoot, 'ls-files', '--', 'ccd', 'shared', 'deploy', 'server/src',
      'agent/src', 'pwa/src'], { encoding: 'utf8' });
    if (r.status !== 0) throw new Error(`git ls-files exited ${String(r.status)}: ${(r.stderr || '').trim()}`);
    return r.stdout.split('\n').filter(Boolean).filter((f) => existsSync(path.join(ccrcRoot, f)));
  };

  it('the bridge file names are spelled once, in laneManifest', () => {
    const files = shipped();
    expect(files, 'CONTROL: the corpus holds the writer').toContain('deploy/models-op.mjs');
    for (const name of BRIDGE_FILE_NAMES) {
      const escaped = name.replace(/[.*+?^$()|[\]\\{}]/g, (c) => `\\${c}`);
      const quoted = new RegExp(`['"]${escaped}['"]`);
      const holders = files.filter((f) => quoted.test(readFileSync(path.join(ccrcRoot, f), 'utf8'))).sort();
      expect(holders, name).toEqual(['deploy/models-op.mjs']);
    }
    // ...and inside that file, in laneManifest's own body, exactly once each.
    const src = readFileSync(path.join(ccrcRoot, 'deploy', 'models-op.mjs'), 'utf8');
    const start = src.indexOf('function laneManifest(');
    expect(start, 'laneManifest must be findable').toBeGreaterThan(-1);
    const body = src.slice(start, src.indexOf('\n}\n', start));
    for (const name of BRIDGE_FILE_NAMES) {
      const escaped = name.replace(/[.*+?^$()|[\]\\{}]/g, (c) => `\\${c}`);
      const quoted = new RegExp(`['"]${escaped}['"]`, 'g');
      expect((body.match(quoted) ?? []).length, `${name} in laneManifest`).toBe(1);
      expect((src.match(quoted) ?? []).length, `${name} in models-op.mjs`).toBe(1);
    }
  });

  it('no ccd file reads exec.bridge from the roster', () => {
    // A bare `.bridge` or `.upstream` is lane.json's (`_codex_lane_mode`, `_codex_lane_upstream`) and is not scanned.
    const ccd = shipped().filter((f) => f.startsWith('ccd/'));
    expect(ccd, 'CONTROL: the corpus holds ccd/ccrc').toContain('ccd/ccrc');
    const holders = ccd.filter((f) => /\bexec\.(bridge|upstream)\b/.test(readFileSync(path.join(ccrcRoot, f), 'utf8')));
    expect(holders).toEqual([]);
    // CONTROL: the one bash reader of the mode reads lane.json's key, so the scan above is not vacuously empty of
    // a reader.
    expect(readFileSync(path.join(ccrcRoot, 'ccd', 'ccrc'), 'utf8')).toMatch(/^_codex_lane_mode\(\)\s+\{/m);
  });
});


// D-7040 (ARCH-43, consolidation plan 2026-10-26 Task C4b; spec K1, C4 "Policies, not lanes"). APPENDED. The two sleep
// lanes share ONE hold ladder, `decideSleep` in `server/src/sleep.ts`, steered by each policy row's fields and never by
// its name. `sleepVerdictLadders` (the census in `census-w4/sleep.ts`: each server/src function whose body returns a
// `hold('viewer')` call) read 2 at C4b's base (`stopDone.ts#stopDoneVerdict`, `coord/hibernate.ts#hibernateVerdict`)
// and is pinned at 1 here; it may only shrink. The name scan walks `decideSleep`'s parsed body (`scan/symbols.ts`,
// `scan/parse.ts`), never a text match over the file: a read of `.name` (a comparison, a `switch`, a destructure), of
// `SLEEP_POLICY_NAMES`, or a quoted policy name is red.
describe('the sleep lanes share one ladder, which never asks which policy it runs (D-7040; ARCH-43)', () => {
  const HOME = 'server/src/sleep.ts';
  /** Every way `body` could ask which policy it runs, each as the source that does it. */
  const nameReads = (body: string): string[] => [
    ...identifierReferences(body, 'decideSleep.ts', new Set(['name', 'SLEEP_POLICY_NAMES'])).map((r) => r.context),
    ...stringExpressions(body, 'decideSleep.ts').filter((e) => (SLEEP_POLICY_NAMES as readonly string[]).includes(e.text)).map((e) => e.text),
  ];

  // D-7278: `depsShedVerdict` is NOT a sleep ladder, legitimately different: it decides another act (`ws-shed-deps`, never
  // `ccd hibernate`) over the population this ladder skips (a row with a stop stamp answers `stopped` here), and its
  // `viewer` hold is the same presence fact read again. It is named by symbol, so a second SLEEP ladder is still red.
  const NOT_SLEEP_LADDERS: readonly string[] = ['server/src/depsShed.ts#depsShedVerdict'];
  it('the sleep verdict ladders are one, decideSleep in sleep.ts (2 -> 1 at C4b; may only shrink)', () => {
    const all = sleepVerdictLadders().map((s) => s.symbol);
    expect(all.filter((s) => !NOT_SLEEP_LADDERS.includes(s))).toEqual([`${HOME}#decideSleep`]);
    expect(all.filter((s) => NOT_SLEEP_LADDERS.includes(s)), 'each named exception is still a ladder the census sees').toEqual(NOT_SLEEP_LADDERS);
  });

  it('CONTROL: the name scan sees a comparison, a switch, a destructure, the name list and a quoted name, and passes a field read', () => {
    const probe = (stmt: string): number => nameReads(`function decideSleep(i, policy) { ${stmt} }`).length;
    expect([
      "if (policy.name === 'run-done') return 1;",
      'switch (policy.name) { default: return 1; }',
      'const { name } = policy; return name;',
      'return SLEEP_POLICY_NAMES.indexOf(policy.held);',
      "return policy.held === 'idle-hours';",
    ].map(probe)).toEqual([2, 1, 2, 1, 1]);
    expect(probe('if (policy.turnVerdict && policy.entry.child) return 1;')).toBe(0);
  });

  it('decideSleep reads no policy name', () => {
    const body = sourceOfSymbol(HOME, 'decideSleep');
    expect(body, 'CONTROL: the slice is the ladder').toContain("hold('viewer')");
    expect(nameReads(body)).toEqual([]);
  });

  // C4d (C4b's review): a helper the ladder calls is the ladder's, so the scan walks decideSleep's in-file callees too —
  // every top-level function of the same file it names (a call or a value passed on), transitively, each once.
  /** `decideSleep`'s source, then that of every top-level function of the same source text it reaches by name. */
  const ladderSources = (text: string, root = 'decideSleep'): string[] => {
    const p = parseSource(text, 'sleep.ts');
    const tops = p.symbols.filter((x) => (x.kind === 'function' || x.kind === 'variable-function') && !x.name.includes('.'));
    const names = new Set(tops.map((x) => x.name));
    const out: string[] = [];
    const seen = new Set<string>();
    const visit = (name: string): void => {
      const fn = tops.find((x) => x.name === name);
      if (fn === undefined || seen.has(name)) return;
      seen.add(name);
      const body = p.text.slice(fn.start, fn.end);
      out.push(body);
      for (const r of identifierReferences(body, 'sleep.ts', names)) visit(r.name);
    };
    visit(root);
    return out;
  };

  it('CONTROL: the walk reaches a helper decideSleep calls, and a helper\'s helper, and the name scan catches the helper\'s compare', () => {
    const src = [
      "function isRunDone(p) { return p.name === 'run-done'; }",
      'function viaHelper(p) { return isRunDone(p); }',
      'function unrelated(p) { return p.name; }',
      'export function decideSleep(i, policy) { if (viaHelper(policy)) return 1; return 0; }',
    ].join('\n');
    const reached = ladderSources(src);
    expect(reached.map((b) => /function (\w+)/.exec(b)?.[1])).toEqual(['decideSleep', 'viaHelper', 'isRunDone']);
    expect(nameReads(reached[0]!), 'the ladder\'s own body asks nothing: only the walk sees the helper').toEqual([]);
    expect(reached.flatMap(nameReads)).toEqual(["p.name", 'run-done']);
  });

  it('decideSleep\'s in-file callees read no policy name either', () => {
    const reached = ladderSources(parsedFile(HOME).text);
    expect(reached[0], 'CONTROL: the walk starts at the ladder').toBe(sourceOfSymbol(HOME, 'decideSleep'));
    expect(reached.flatMap(nameReads)).toEqual([]);
  });
});

// D-7042 (ARCH-43, consolidation plan 2026-10-26 Task C4d; spec K1). APPENDED. The two sleep lanes share ONE executor,
// `sleepPass` and `sleepAct` in `server/src/sleepLane.ts`, over the per-policy `SLEEP_LANES` rows. `hibernateActSites`
// (`census-w4/sleep.ts`: each top-level server/src function that hands `runCcd` a `CCD_ARGV.hibernate(` argv, inline
// or bound first) read 2 at C4d's base (`stopDoneSweep.ts#stopDonePass` inline, `hibernateSweep.ts#actOn` bound) and is
// pinned at 1 here; it may only shrink. Every verb question is `ccdCan`'s: no capability site carries the retired
// `w4-held` tag, and the executor asks no verb through `verbSupported(`.
describe('the sleep lanes share one executor (D-7042; ARCH-43)', () => {
  const HOME = 'server/src/sleepLane.ts';

  // The renewal act's fresh start is NOT a sleep act, legitimately different (Overlord W1a renewal act, slug
  // renew-is-not-a-sleep-act): spec §3.3.11 H13 picks `ccd hibernate --roll --fresh` as `SessionHost.renew`'s act, which ends a
  // long-lived session's conversation and starts a fresh one under the same id; it never puts a session to sleep, it is the
  // port's ccd adapter, driven by the generations lane's renewal walk and never by the sleep executor's rows. It is named by
  // symbol, so a second SLEEP act site is still red.
  const NOT_SLEEP_ACTS: readonly string[] = ['server/src/continuity/ccdSessionHost.ts#ccdSessionHost'];
  it('the ccd hibernate act sites are one, sleepAct in sleepLane.ts (2 -> 1 at C4d; may only shrink)', () => {
    const all = hibernateActSites().map((s) => s.symbol);
    expect(all.filter((s) => !NOT_SLEEP_ACTS.includes(s))).toEqual([`${HOME}#sleepAct`]);
    expect(all.filter((s) => NOT_SLEEP_ACTS.includes(s)), 'each named exception is still an act site the census sees').toEqual(NOT_SLEEP_ACTS);
  });

  it('no capability site is held for W4, and sleepLane.ts asks no verb through verbSupported(', async () => {
    const { capabilityChoiceSites, W4_HELD_FILES } = await import('../consolidationCensus.js');
    const sites = await capabilityChoiceSites();
    expect(W4_HELD_FILES).toEqual([]);
    expect(sites.map((x): string => x.tag)).not.toContain('w4-held');
    const mine = sites.filter((x) => x.file === HOME);
    expect(mine.filter((x) => x.tag === 'verb' && x.form !== 'ccdCan').map((x) => `${x.line} ${x.text.trim()}`)).toEqual([]);
    expect(mine.some((x) => x.form === 'ccdCan'), 'CONTROL: the census reads the executor').toBe(true);
  });
});

// D-7079 (ARCH-72, consolidation plan 2026-10-27 W5 Task C5j; spec K16), built under the coordinator's ring ruling,
// option (a). APPENDED. `FleetState.ccdVerbs` has ONE writer, `recordCcdVerbs` in `server/src/fleetstate.ts`, beside
// the type: the ready frame (`remote/client.ts#onReady`), the remote refresh (`refreshcaps.ts#makeRefreshCaps`, handed
// the setter by the composition root under that ruling, so it imports `fleetstate.ts` only as a type) and local mode's
// one read (`index.ts`) all write through it. `ccdVerbsWriters()` (`census-w5/singleWriters.ts`) read 3 at C5j's base and is pinned at 1 here;
// it may only shrink. The two object-literal initialisers (`ccdVerbs: null`) are reported apart and are not writers.
describe('FleetState.ccdVerbs has one writer, recordCcdVerbs, handed to refreshcaps.ts by the composition root (D-7079; ARCH-72)', () => {
  it('the ccdVerbs writers are one, fleetstate.ts#recordCcdVerbs (3 -> 1 at C5j; may only shrink)', async () => {
    const { ccdVerbsWriters } = await import('../census-w5/singleWriters.js');
    const r = ccdVerbsWriters();
    expect(r.writers.map((s) => s.name)).toEqual(['fleetstate.ts#recordCcdVerbs']);
    expect(r.initialisers.map((s) => s.name).sort(), 'the initialisers, reported apart').toEqual(['index.ts#(module)', 'remote/client.ts#FleetClient']);
  });
});

// D-7166 (ARCH-44, consolidation plan 2026-10-27 Task C4i; spec K1, C4 "Policies, not lanes"). APPENDED. The three retire
// executors (temp-orphan, archive-expired, child-spent) share ONE gate decider, `decideRetire` in `server/src/retire.ts`,
// over the per-reason rows (`TEMP_ORPHAN_RETIRE`, `ARCHIVE_EXPIRED_RETIRE`, `CHILD_SPENT_RETIRE`). `retireDeciders()`
// (`census-w4/retire.ts`: each top-level server/src function declared to answer a `RetireDecision`) read 0 at C4i's base
// and is pinned at exactly 1 here. The decider never asks which reason it runs: no reference to the identifier `name`
// stands in its body (a comparison, a `switch` and a lookup alike), so every difference is a row field.
describe('the retire executors share one gate decider, decideRetire (D-7166; ARCH-44)', () => {
  const HOME = 'server/src/retire.ts';

  it('the retire gate deciders are one, retire.ts#decideRetire (0 -> 1 at C4i; exactly 1)', async () => {
    const { retireDeciders } = await import('../census-w4/retire.js');
    expect(retireDeciders().map((s) => s.symbol)).toEqual([`${HOME}#decideRetire`]);
  });

  it('decideRetire never reads a reason\'s name: the identifier `name` is referenced nowhere in its body', () => {
    const CONTROL = "function f(reason) { if (reason.name === 'child-spent') return 1; return 0; }";
    expect(identifierReferences(CONTROL, 'control.ts', new Set(['name'])), 'CONTROL: the scan sees a name compare').toHaveLength(1);
    expect(identifierReferences(sourceOfSymbol(HOME, 'decideRetire'), 'retire.ts', new Set(['name']))).toEqual([]);
  });
});

// D-7080 (ARCH-72, W5 plan 2026-10-27-consolidation-w5-ccd-helpers.md Task C5k; OA-C13 ruled (b) 2026-10-27). APPENDED.
// The usage sidecars (`$REG/usage/<id>.json`, its `.<id>.*.tmp` temps and `<id>.agents/`) have TWO deleters, and both
// are kept: `_usage_purge` in ccd, run by `_reg_purge` when a row dies, and the usage sweep's `reap_orphans`, which
// runs in ANOTHER PROCESS (a python timer with its own guard: no `$REG/<id>.uuid` and a readable `ts` more than a day
// old, so an unreadable row fails toward keeping the sidecar). Spec K16's "usage sidecars deleted only by
// `_usage_purge`" is recorded as NOT APPLIED under D-7080; option (a), a ccd verb the sweep would call, was not taken.
// The names come from the census (`census-w5/singleWriters.ts#usageSidecarDeleters`), never a source pin here. What
// each one removes for one orphan is pinned side by side in `server/test/usage-sidecar-removals.test.ts`.
describe('the usage-sidecar deleters are two, named, and may only shrink: _usage_purge and the sweep\'s reap_orphans, which runs in another process (D-7080; spec K16\'s "only by `_usage_purge`" not applied)', () => {
  it('usageSidecarDeleters() is exactly ccd/ccd#_usage_purge and ccd/ccd-usage-sweep.py#reap_orphans (2 at C5k\'s base; may only shrink)', async () => {
    const { usageSidecarDeleters } = await import('../census-w5/singleWriters.js');
    const r = usageSidecarDeleters();
    expect(r.deleters.map((s) => s.name)).toEqual(['ccd/ccd#_usage_purge', 'ccd/ccd-usage-sweep.py#reap_orphans']);
  });
});

// D-7168 (ARCH-44, consolidation plan 2026-10-27 Task C4k; spec §5.7 "reasons migrate one PR each"). APPENDED. The
// temp-orphan executor runs through the one retire loop (`retireLane.ts#retireAct`) over its row and port, so its
// hand-written gate ladder is gone. `retireGateLadders()` (`census-w4/retire.ts`) read 3 at C4k's base and is pinned at
// most 2 here; it may only shrink (C4l and C4m take it to 1, then 0), and no site outside the two remaining ladders
// may stand in it.
describe('the temp-orphan executor has no gate ladder of its own (D-7168; ARCH-44 C4k)', () => {
  it('retireGateLadders() is at most 2 (3 -> 2 at C4k; may only shrink), and only the two reasons not yet moved', async () => {
    const { retireGateLadders } = await import('../census-w4/retire.js');
    const sites = retireGateLadders().map((s) => s.symbol);
    expect(sites.length).toBeLessThanOrEqual(2);
    const LEFT = ['server/src/coord/childReclaim.ts#childReclaimOutcome', 'server/src/coord/expireArchived.ts#expireArchived'];
    expect(sites.filter((s) => !LEFT.includes(s)), 'a gate ladder outside the two reasons not yet moved').toEqual([]);
  });
});

// D-7169 (ARCH-44, consolidation plan 2026-10-27 Task C4l). APPENDED. `expireArchived` runs archive-expired's row,
// `ARCHIVE_EXPIRED_RETIRE`, through the one executor loop (`retireLane.ts#retireAct`). The expiry id gate of
// `id-argv-census.test.ts` now reads the id check alone, in `expiryIdJudge` (D-7204), so what its dropped capability half
// meant (the id refused before the capability is asked) is read here off the row's declaration, through `scan/parse.ts`'s
// `retireFacts` walk (D-7227): `id` before `capability` in the row's `decide`. The census modules are loaded inside the
// rows, so this block adds no import line.
describe('archive-expired runs through retireAct, its id judged before its capability (D-7169; ARCH-44)', () => {
  const ROW_FILE = 'server/src/coord/expireArchived.ts';
  /** The `RETIRE_STEPS` member each element of `row`'s `decide` array names, in declaration order. */
  const decideSteps = async (p: ReturnType<typeof parseSource>, row: string): Promise<string[]> => {
    const { retireFacts } = await import('../scan/parse.js');
    const decide = retireFacts(p).literals[row]?.properties.find((m) => m.name === 'decide');
    expect(decide?.elements, `${row} declares a decide array`).toBeTruthy();
    return (decide?.elements ?? []).map((e) => {
      const step = e.literal?.properties.find((m) => m.name === 'step');
      const at = step === undefined ? '' : p.text.slice(step.start, step.end);
      return /^step:\s*RETIRE_STEPS\.(\w+)$/.exec(at)?.[1] ?? `(unread: ${e.text})`;
    });
  };

  it('CONTROL: the declaration reader sees a decide array\'s steps in order, through as const', async () => {
    const SRC = [
      'export const ROW = {',
      '  decide: [{ step: RETIRE_STEPS.capability, sync: true }, { step: RETIRE_STEPS.id, sync: true }],',
      '} as const;',
    ].join('\n');
    expect(await decideSteps(parseSource(SRC, 'control.ts'), 'ROW')).toEqual(['capability', 'id']);
  });

  it('ARCHIVE_EXPIRED_RETIRE.decide declares id before capability, and both', async () => {
    const steps = await decideSteps(parsedFile(path.join(ccrcRoot, ROW_FILE)), 'ARCHIVE_EXPIRED_RETIRE');
    expect(steps).toContain('id');
    expect(steps).toContain('capability');
    expect(steps.indexOf('id'), steps.join(' < ')).toBeLessThan(steps.indexOf('capability'));
  });

  it('the retire gate ladders are at most 1, and only the one not yet moved (2 -> 1 at C4l, after C4k; may only shrink)', async () => {
    const { retireGateLadders } = await import('../census-w4/retire.js');
    const sites = retireGateLadders().map((s) => s.symbol);
    expect(sites.length, sites.join(', ')).toBeLessThanOrEqual(1);
    for (const s of sites) {
      expect(['server/src/coord/childReclaim.ts#childReclaimOutcome'], s).toContain(s);
    }
  });
});

// D-7170 (ARCH-44, consolidation plan 2026-10-27 Task C4m; spec §5.7 "reasons migrate one PR each"). APPENDED.
// `reclaimChild` runs child-spent's row, `CHILD_SPENT_RETIRE`, through the one executor loop (`retireLane.ts#retireAct`)
// over its port (`childReclaimRetirePort`), so the last hand-written retire gate ladder, `childReclaimOutcome`, is gone.
// `retireGateLadders()` (`census-w4/retire.ts`) read 3 at C4k's base and is exact at 0 here: the three executors share
// one body and one gate decider (`retire.ts#decideRetire`), and a new ladder anywhere under server/src is red.
describe('child-spent runs through retireAct, and no retire executor keeps a gate ladder of its own (D-7170; ARCH-44 C4m)', () => {
  it('retireGateLadders() is exactly 0 (3 -> 0 over C4k, C4l and C4m; 1 -> 0 at C4m)', async () => {
    const { retireGateLadders } = await import('../census-w4/retire.js');
    const sites = retireGateLadders().map((s) => s.symbol);
    expect(sites, sites.join(', ')).toEqual([]);
  });
});

// D-7171 (ARCH-44, consolidation plan 2026-10-27 Task C4n; spec K1 "Consumers move"). APPENDED. The four retire entries'
// queue calls (`watch.ts#execChildReclaim`, `#collectAct`, `#archivedExpiryPass` and the close route's
// `coord/routes.ts#childReclaimPort`) run through ONE owner, `retireExecutor.ts#retireExecutor` (L4, D-7198), whose body
// is the `KeyedQueue` call. `retireQueueOwners()` read 4 at C4n's base (each by (a), its own `queue.run` site) and is
// exact at 1 here; `retireQueueSites()` read 4 `via: queue.run` and 0 `via: retireExecutor`, and reads 0 and 4 here.
describe('a retire entry reaches the session queue through one owner, retireExecutor (D-7171; ARCH-44 C4n)', () => {
  it('retireQueueOwners() is exactly 1, retireExecutor.ts#retireExecutor (4 -> 1 at C4n)', async () => {
    const { retireQueueOwners } = await import('../census-w4/retire.js');
    const owners = retireQueueOwners().map((s) => s.symbol);
    expect(owners, owners.join(', ')).toEqual(['server/src/retireExecutor.ts#retireExecutor']);
  });

  it('no retire entry is queued through queue.run (4 -> 0 at C4n), and exactly 4 through retireExecutor (0 -> 4 at C4n)', async () => {
    const { retireQueueSites } = await import('../census-w4/retire.js');
    const sites = retireQueueSites();
    const via = (v: string): string[] => sites.filter((s) => s.via === v).map((s) => s.symbol);
    expect(via('queue.run'), via('queue.run').join(', ')).toEqual([]);
    expect(via('retireExecutor'), via('retireExecutor').join(', ')).toHaveLength(4);
  });
});

// D-7304 (ARCH-72, plan 2026-10-29-consolidation-k16-panescope-reader.md Task C5m; OA-C21 ruled (a) under D-7401).
// APPENDED. Spec K16's last bullet ("they share one reader of `$REG/<id>.panescope`") is met in ANOTHER FORM: the
// marker has one writer (`_panescope_record`) and one reader (`_end_cause`, the restart-cause classifier), both in
// ccd, and the two acts read no marker at all. The cap (`ccd-cap-scopes`) and the stop (`ccd-scope-sweep`) each read
// systemd's list of `tmux-spawn-*.scope` units, and those two reads stay two, pinned by name as legitimately
// different: the cap over-includes and fails toward capping, the stop under-includes and fails toward not stopping.
// Every name comes from the census (`census-w5/paneScopes.ts`, D-7303), never a source pin here; the marker check
// reads the two acts' parsed code lines (`census-w5/accountMarkers.ts#bashBodies`, comments stripped). The doctor's
// two read-only listers act on nothing and are reported, not pinned. The census modules are loaded inside the rows.
describe('the pane scope marker keeps one reader and one writer, and the two acts read no marker (D-7304; spec K16\'s last bullet met in another form, OA-C21 (a), D-7401)', () => {
  const CAP = 'ccd/ccd-cap-scopes';
  const SWEEP = 'ccd/ccd-scope-sweep';
  /** The marker's field token or path, as a whole word: `panescope`, not `_panescope_record`. */
  const MARKER_TOKEN = /(?<![A-Za-z0-9_])panescope(?![A-Za-z0-9_])/;

  it('panescopeReaders() is exactly ccd/ccd#_end_cause (1 at C5m\'s base; may only shrink)', async () => {
    const { panescopeReaders } = await import('../census-w5/paneScopes.js');
    expect(panescopeReaders().map((s) => s.name)).toEqual(['ccd/ccd#_end_cause']);
  });

  it('panescopeWriters() is exactly ccd/ccd#_panescope_record (1 at C5m\'s base; may only shrink); _reg_purge\'s suffix glob is reported apart, not counted', async () => {
    const { panescopeSuffixPurgers, panescopeWriterLines, panescopeWriters } = await import('../census-w5/paneScopes.js');
    const purgers = panescopeSuffixPurgers().map((s) => s.name);
    console.log(`D-7304 apart: panescopeSuffixPurgers ${purgers.join(', ')}; panescopeWriterLines ${panescopeWriterLines().length}`);
    expect(panescopeWriters().map((s) => s.name)).toEqual(['ccd/ccd#_panescope_record']);
  });

  it('neither act names the marker on a code line: ccd/ccd-cap-scopes and ccd/ccd-scope-sweep, 0 (pinned)', async () => {
    const { bashBodies, shippedBashPrograms } = await import('../census-w5/accountMarkers.js');
    const { panescopeReaders, panescopeWriters } = await import('../census-w5/paneScopes.js');
    expect(shippedBashPrograms(), 'both acts are shipped bash programs the census reads').toEqual(expect.arrayContaining([CAP, SWEEP]));
    const hits = [CAP, SWEEP].flatMap((file) => bashBodies(readFileSync(path.join(ccrcRoot, file), 'utf8'))
      .flatMap((b) => b.lines.filter((r) => MARKER_TOKEN.test(r.code)).map((r) => `${file}#${b.name}:${r.line}  ${r.raw.trim()}`)));
    expect(hits, 'a code line of an act that names the marker').toEqual([]);
    const sites = [...panescopeReaders(), ...panescopeWriters()].filter((s) => s.file === CAP || s.file === SWEEP);
    expect(sites.map((s) => s.name), 'a census reader or writer inside an act').toEqual([]);
  });

  it('the acting pane-scope listers are exactly the cap and the stop, two and legitimately different; the doctor\'s two read-only listers are reported apart, not pinned', async () => {
    const { paneScopeListers } = await import('../census-w5/paneScopes.js');
    const all = paneScopeListers();
    console.log(`D-7304 apart (read-only, act on nothing): ${all.filter((s) => !s.acts).map((s) => s.name).join(', ')}`);
    expect(all.filter((s) => s.acts).map((s) => s.name)).toEqual([`${CAP}#<top-level>`, `${SWEEP}#<top-level>`]);
  });

  it('the cap\'s list over-includes (no --plain, every slice, the first column), failing toward capping', async () => {
    const { paneScopeListers } = await import('../census-w5/paneScopes.js');
    const cap = paneScopeListers().filter((s) => s.acts && s.name === `${CAP}#<top-level>`);
    expect(cap.map((s) => ({ name: s.name, plain: s.plain }))).toEqual([{ name: `${CAP}#<top-level>`, plain: false }]);
  });

  it('the stop\'s list under-includes (--plain, then its own filters), failing toward not stopping: the opposite safety direction', async () => {
    const { paneScopeListers } = await import('../census-w5/paneScopes.js');
    const stop = paneScopeListers().filter((s) => s.acts && s.name === `${SWEEP}#<top-level>`);
    expect(stop.map((s) => ({ name: s.name, plain: s.plain }))).toEqual([{ name: `${SWEEP}#<top-level>`, plain: true }]);
  });

  it('paneScopeActs() is exactly the cap\'s set-property and the stop\'s stop (2 at C5m\'s base; may only shrink)', async () => {
    const { paneScopeActs } = await import('../census-w5/paneScopes.js');
    expect(paneScopeActs().map((s) => s.name)).toEqual([`${CAP}#<top-level>:set-property`, `${SWEEP}#<top-level>:stop`]);
  });
});

// Delegation broker wave 5, PR7 (Task 5.7.1, W5-X1): the adoption marker is declared ONCE, in its switchboard row; since PR8b
// (D-8112) its writer is ccd's `delegation-adopt` verb behind the operator's door, no longer hand-only.
describe('delegation PR7, PR8b: DELEGATION_ADOPT_MARKER is one switchboard row, written by its verb (W5-X1, D-8112)', () => {
  it('declared once, in shared/switches.ts, with a C5 row that defaults to shadow and names its one writer', () => {
    const DEF = /\bexport\s+const\s+DELEGATION_ADOPT_MARKER\s*=\s*'delegation-adopt'/;
    expect(ALL.filter((f) => DEF.test(stallCode(f))).map(rel)).toEqual(['shared/switches.ts']);
    const row = (SWITCHES as Record<string, { storage: unknown; writer: string; owner: string; default: string }>)['delegation-adopt'];
    expect(row, 'the switchboard has no delegation-adopt row').toBeDefined();
    expect(row!.storage).toEqual({ marker: 'delegation-adopt' });
    expect(row!.writer).toBe('ccd delegation-adopt, through POST /api/coord/delegation-adopt');
    expect(row!.owner).toBe('C5');
    expect(row!.default).toMatch(/^absent: shadow/);
  });
});

// Claude Code's identity beta is spelled once, as inbound.CLAUDE_CODE_BETA in ccd/codexbridge/inbound.py: the bridge
// tells a Claude Code request from any other by it (inbound.from_claude_code, which picks a substitution's family in
// server.py), and known.py explains the beta value by that constant, so the two can never drift apart. APPENDED, for
// the reason the blocks above state.
describe('codex bridge: Claude Code\'s identity beta is spelled once', () => {
  it('claude-code-20250219 is spelled in ccd/codexbridge/inbound.py alone', () => {
    const r = spawnSync('git', ['-C', ccrcRoot, 'grep', '-l', '-w', '-e', 'claude-code-20250219', '--',
      'ccd', 'shared', 'deploy', 'server/src'], { encoding: 'utf8' });
    // git grep answers 1 for "no match" and above 1 for a failure: neither is the answer this row expects, and a
    // failure must never read as an empty list.
    if (r.status !== 0 && r.status !== 1) throw new Error(`git grep exited ${String(r.status)}: ${(r.stderr || '').trim()}`);
    expect(r.stdout.split('\n').filter(Boolean).sort()).toEqual(['ccd/codexbridge/inbound.py']);
  });
});


// Overlord wave 168 (`response-masks-miss-pem`). APPENDED. A PEM private-key block has one finder, `pemBlockSpans` in
// `shared/redact.mjs`: the egress profiles' `pem-block` step and the response masks (`server/src/accounts/shapes.ts`)
// both read it, and no other source file spells the block's BEGIN or END line, so the two can never drift apart.
describe('a PEM private-key block has one finder (overlord wave 168)', () => {
  const FILES = [...new Set([...ALL, ...ALL_MJS])];
  const holders = (re: RegExp): string[] => FILES.filter((f) => re.test(stallCode(f))).map(rel).sort();
  const SPELLING = /PRIVATE KEY-----/;
  const DECL = /\bfunction\s+pemBlockSpans\b|\b(?:const|let|var)\s+pemBlockSpans\s*=/;
  it('CONTROL: the patterns see the spelling and a declaration, and pass over a use', () => {
    expect(SPELLING.test('const PEM_END = String.raw`-----END [A-Z ]*PRIVATE KEY-----`;')).toBe(true);
    expect(DECL.test('export function pemBlockSpans(text) {')).toBe(true);
    expect(DECL.test("import { pemBlockSpans } from '../../../shared/redact.js';")).toBe(false);
  });
  it("the block's BEGIN and END lines are spelt in shared/redact.mjs alone", () => {
    expect(holders(SPELLING)).toEqual(['shared/redact.mjs']);
  });
  it('pemBlockSpans is declared once, and both the pem-block step and the response masks read it', () => {
    expect(holders(DECL)).toEqual(['shared/redact.mjs']);
    expect(stallCode(path.join(ccrcRoot, 'shared/redact.mjs'))).toMatch(/function maskPemBlocks\([^)]*\) \{\n\s*const spans = pemBlockSpans\(text\);/);
    expect(callsIn(symbolOf('server/src/accounts/shapes.ts', 'shapeSpans')).map((c) => c.name ?? ''))
      .toEqual(expect.arrayContaining(['pemBlockSpans', 'pemRowSpans']));
  });
});
