// Every ccd call the server makes has to survive VERSION SKEW: the fleet host
// runs its own ccd, and a verb this branch added does not exist there yet. The
// answer for that is a 501 `{ok:false,error:'unsupported'}` (routes) or a
// silent skip (the level-triggered sweep) — never the call going out to die in
// ccd's own `[[ $# -eq N ]] || die "usage: ..."` and surfacing as a 502 "the
// archive failed".
//
// This file exists because the round-2 fix for that closed ONE route and then
// wrote into server.ts that it was "the ONE ccd route with no `verbSupported`
// gate (measured: server.ts:434, :456, :499 had it, the audit route did not)".
// The measurement was a grep for the routes that ALREADY HAD a gate, so the
// sentence was false the moment it was written: `/archive`, `/restore` and
// `FleetWatcher.archiveMerged` were all missing theirs, all three the same
// verb generation, all three added by the same branch. A prose completeness
// claim is the expensive kind of wrong, because the next reader stops looking.
//
// So the claim is made here instead, by parse, and it is made in BOTH
// directions:
//   - no call site may be ungated unless its verb is in UNGATED_BY_DECISION;
//   - every verb in UNGATED_BY_DECISION must still have an ungated call site,
//     so the exemption list cannot rot into a lie either.
// The discovery half is a directory walk plus a scan of `server/src`, so a
// FOURTH forgotten call site fails this test rather than needing anyone to
// remember it.
//
// WHAT THIS DOES NOT COVER, stated plainly rather than left to be assumed: the
// scan recognises a call site by the literal text `CCD_ARGV.<name>(`, and a
// gate by the literal text `verbSupported(` somewhere in the enclosing
// function, or (D-5866) a `ccdCan(<state>, '<row>')` there whose row emits
// the call site's own verb. Code that reaches `deps.runCcd` with an argv obtained some other
// way — a `CcdArgv` passed in as a parameter, an aliased `const A = CCD_ARGV`,
// a table lookup `CCD_ARGV[k]` — is invisible to it, and a `verbSupported`
// call in a sibling branch of the same function counts as a gate even if the
// call site's own path skips it. It catches the honest omission, which is the
// failure this branch actually shipped three times; it is not a proof against
// someone routing around it. `ccdargv-brand.test.ts` and
// `whitelist-subset.test.ts` are what police argv PROVENANCE; this only
// polices whether the site asked the skew question.
import { describe, it, expect } from 'vitest';
import { readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { CCD_ARGV, CCD_CAN } from '../src/ccdargv.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const srcRoot = path.resolve(here, '..', 'src');

/**
 * The ccd verbs whose call sites are deliberately left ungated, keyed by VERB
 * (`argv[0]`) rather than by file:line so ordinary edits cannot rot the list.
 *
 * Every one of them predates this branch and has been in `ccd caps` since
 * before the fleet handshake carried a verb list at all, so there is no
 * deployed ccd that answers the handshake and lacks them — the gate would be
 * dead code. Everything this branch ADDED (`pr-state`, `pr-open`,
 * `ws-archive`, `ws-restore`, `ws-audit`, `ws-reap`) is skew-exposed and is
 * absent from this list on purpose.
 */
const UNGATED_BY_DECISION: ReadonlySet<string> = new Set([
  'start', 'enable', 'ensure', 'ws-add', 'stop', 'swap',
]);

/**
 * Verbs whose skew question is answered by a CAPABILITY token rather than by
 * `verbSupported` at all. `route` is one of them:
 * `routing spec 2026-09-14 §5.3`'s `POST /api/sessions/:id/route` handler
 * gates on `capSupported(deps.fleetState, ROUTE_APPLY_CAP)` alone, the same
 * pattern this file's sibling `ROUTE_ARGV_CAP`/`POOLS_CAP` call sites already
 * use and already document (`server.ts`'s "REFUSE ON NO EVIDENCE —
 * `capSupported`, never `verbSupported`" comment beside the `POOLS_CAP`
 * cross-pool gate) — a literal `verbSupported(argv)` call there would be dead
 * weight, not a second guarantee: `capSupported(ROUTE_APPLY_CAP)` can only
 * read true when the deployed `cmd_caps` echoed `route-apply-v1`, and a box
 * that echoes a FLAG capability for a verb necessarily emits the bare verb
 * name in the same breath, so the base verb's presence is already implied.
 * `verbSupported`'s permit-on-no-evidence default would in fact be WEAKER
 * here than the `capSupported` refuse-on-no-evidence gate already sitting at
 * that call site, so adding it would read as a second check while providing
 * none.
 *
 * Scoped to exactly these verbs, not accepted blanket for every call site
 * (`'ignores a bare capSupported for a verb outside the set'` below pins the
 * boundary) — a verb whose skew is genuinely about ccd not knowing the VERB
 * AT ALL (this branch's own `NEW_GENERATION` list) still needs a real
 * `verbSupported` call, and widening this past named verbs would let a
 * missing one hide behind an unrelated `capSupported` in the same function.
 *
 * The other two members argue the same way. `ws-reclaim` (child-reclamation
 * wave 3): the executor composes it only behind
 * `capSupported(deps.fleetState, RECLAIM_CAP)` — no `reclaim-v1` token, no
 * argv. `reclaim-pause` (wave 4): its route gates on
 * `capSupported(deps.fleetState, RECLAIM_PAUSE_CAP)` alone. For both, a box
 * that echoes the token necessarily dispatches the verb, so `route`'s
 * argument above holds for each of them unchanged. `ws-expire` (workspace
 * lifecycle wave 3b): the expiry executor composes it only behind
 * `capSupported(deps.fleetState, EXPIRE_CAP)`, asked again in the act's own
 * scope (`coord/expireArchived.ts`), and the same argument holds.
 *
 * The four Docs verbs (docs W2, spec 2026-10-01 section 2 (a)) argue it once more: a box that echoes `docs-v1`
 * dispatches all four at their final arity, so the token is the gate, and `capSupported` refuses on no evidence where
 * `verbSupported` would permit. Their two call-site functions (`docs/ccdsource.ts`'s `readDocs` and `fetchDocs`)
 * carry the token check behind a `caps` arm of their own, which this scan does not read: `docs-source.test.ts` pins
 * that arm by behaviour.
 *
 * `ws-collect` (child reclamation wave 9, spec 2026-09-22 §5.10) argues it once more: the collector lane's act job
 * (`coord/collectTempRoot.ts`'s `collectTempRoot`) composes it only behind `capSupported(deps.fleetState, COLLECT_CAP)`,
 * asked at the job's start and again after its last await. The job's own `ws-audit` is composed in `collectAudit`, a
 * separate function, so this scope holds no `verbSupported(` and this entry is the act site's gate here; the second
 * ask's place is pinned in `collect-lane-scans.test.ts`.
 */
const CAP_GATED_VERBS: ReadonlySet<string> = new Set([
  'route', 'ws-reclaim', 'reclaim-pause', 'ws-expire', 'ws-collect', 'docs-index', 'docs-tree', 'docs-show', 'docs-fetch', 'docs-log', 'docs-where',
  // X2 P1.2: the range verb, read through `ccdCan`'s `docsShowRange` row (`DOCS_RANGE_CAP`); the docs range route is its call site.
  'docs-show-range',
  // X2 P2.1 and P2.2: the outside-folder verbs, read through `ccdCan`'s `docsFolder*` rows (`DOCS_FOLDERS_CAP`); P2.3's folder doors are their call sites.
  'docs-folder', 'docs-folder-read',
  // D-6784: sent only behind the `pr-landing-v1` capability word (CCD_CAN's `capRow`); PL-4's lane is its one call site.
  'pr-landing',
  // The Overlord W1 ccd arms (cross-plan ruling X8): `keep-awake` is read through `capRow(KEEP_AWAKE_CAP)`, refusing on no
  // evidence, so a box whose ccd lacks it answers `capability-missing`; designation A is its call site.
  'keep-awake',
]);

/**
 * Args that make each `CCD_ARGV` entry build without throwing, keyed by
 * `CCD_ARGV` key — `VERB_OF` only needs `built[0]`, the literal verb string,
 * so any well-shaped input works. The bare four-string probe below covers
 * every entry except `routeSet`, whose SECOND parameter is a `RouteFields`
 * object (`ROUTE_WRITABLE_FIELDS.filter((f) => fields[f] !== undefined)`,
 * `src/ccdargv.ts`): a bare string `'x'` indexes to `undefined` for every
 * field name, `pairs.length` comes out 0, and `routeSet` throws by design
 * (`ccd route` refuses an argv with no `--set` pair) — at MODULE LOAD, before
 * a single test in this file runs, which is why this suite's own redness was
 * indistinguishable from the branch's routing changes until measured
 * (fix round 1, finding #2). This is a TEST-HARNESS fix only: `routeSet`'s
 * throw is correct production behaviour for a real empty-fields caller, and
 * nothing about it changes here.
 */
const PROBE_ARGS: Partial<Record<string, readonly unknown[]>> = {
  routeSet: ['x', { effort: 'x' }, null],
  // `wsTitle`'s second parameter is a `WsTitleChange` object, not a string (named workspaces S9).
  wsTitle: ['x', { title: 'x' }],
  // An orphaned tree travels as even-length lowercase hex; the builders refuse anything else (D-6630). The probe passes valid hex so the table loads.
  wsOrphanAudit: ['00'],
  wsOrphan: ['x', '00', false, null],
  wsShedDeps: ['x', 'child', false, null],
  // Delegation broker wave 5 PR3: `wsAddWorkerBase` refuses a --base that is not a full commit id; the probe passes one.
  wsAddWorkerBase: ['x', null, null, 7, 'a'.repeat(40), null, false],
  // Delegation broker wave 5: `leaseMark` takes one object and refuses a value its verb would refuse as usage.
  leaseMark: [{ leaseId: '0f8e6a8c-1b2d-4c3e-9f00-0123456789ab', generation: 2, project: 'demo', adminRecord: 'agent-a', parentId: 'lane-a-demo', parentIncarnation: '11111111-2222-4333-8444-555555555555', activityId: 'act-1', source: 'agent', state: 'adopted', journalSeq: 9, expiresAtMs: 1767225600000, releaseReason: null, promoted: null }],
  // `leaseAudit` refuses a lease id that is not one and a generation below 1; the probe passes a valid pair so the table loads.
  leaseAudit: ['0f8e6a8c-1b2d-4c3e-9f00-0123456789ab', 1, false],
  // A loose entry travels as even-length lowercase hex; the builders refuse anything else, which is correct production behaviour (D-6626). The probe passes valid hex so the table loads.
  wsCollectLooseAudit: ['00'],
  wsCollectLoose: ['x', '00', null],
  wsCollectNewClassStop: ['0'.repeat(64)],
  // D-6784: `prLanding` takes a list of {id, pr} pairs, not a string.
  prLanding: ['x', [{ id: 'x', pr: 1 }]],
  // Landing order wave 5c: `prStatePr`'s pr number is checked (`PR_NUMBER_RE`), so the default probe `'x'` would throw at load.
  prStatePr: ['x', 1],
  // D-8147: `prTemplate` checks the team key against Linear's upper-case grammar, so the default probe `'x'` would throw at load.
  prTemplate: ['x', 'KEY'],
  // Overlord W1a (fresh start): `hibernate`'s fourth argument is a mode word (`sleep`, `roll` or `fresh`), not a flag, so the default probe `'x'` names no mode.
  hibernate: ['x', null, null, 'sleep'],
  // W88: `docsWhere` refuses a value outside the grammar (a section outside the set), so the default probe `'x'` would throw at load.
  docsWhere: ['x', 'specs', 'a.md'],
  // X2 P1.2: `docsShowRange`'s second parameter is the place (`{commit}` or `{branch, head}`) and its last the step, not strings.
  docsShowRange: ['x', { commit: 'x' }, 'specs', 'a.md', 'x', 'prepare'],
  // X2 P2.2: `docsFolderRead`'s second parameter is the read (`{op: ...}`), not a string.
  docsFolderRead: ['x', { op: 'tree' }],
};

/** `CCD_ARGV` key -> the verb it emits, taken from the table itself rather
 *  than from a second copy of the mapping that could disagree with it. */
const VERB_OF: Record<string, string> = Object.fromEntries(
  Object.entries(CCD_ARGV).map(([k, fn]) => {
    const args = PROBE_ARGS[k] ?? ['x', 'x', 'x', 'x'];
    const built = (fn as (...a: unknown[]) => readonly string[])(...args);
    return [k, built[0] ?? ''];
  }),
);

/** Blank out comments and string/template bodies, preserving every byte
 *  position and newline so line numbers and brace depth stay true. Without
 *  this, `CCD_ARGV.ensure('x')` inside ccdargv.ts's own doc comment reads as a
 *  call site, and prose mentioning `verbSupported` reads as a gate. */
function blankCommentsAndStrings(text: string, keepStrings = false): string {
  const out = text.split('');
  const blank = (a: number, b: number): void => {
    for (let k = a; k < b; k++) if (out[k] !== '\n') out[k] = ' ';
  };
  let i = 0;
  while (i < text.length) {
    const c = text[i];
    const d = text[i + 1];
    if (c === '/' && d === '/') {
      const j = text.indexOf('\n', i);
      const e = j < 0 ? text.length : j;
      blank(i, e); i = e;
    } else if (c === '/' && d === '*') {
      const j = text.indexOf('*/', i + 2);
      const e = j < 0 ? text.length : j + 2;
      blank(i, e); i = e;
    } else if (c === "'" || c === '"' || c === '`') {
      let j = i + 1;
      while (j < text.length) {
        if (text[j] === '\\') j += 2;
        else if (text[j] === c) break;
        else j++;
      }
      if (!keepStrings) blank(i + 1, Math.min(j, text.length));
      i = Math.min(j + 1, text.length);
    } else i++;
  }
  return out.join('');
}

const CONTROL_KEYWORD = /^(if|for|while|switch|catch|do|try|else|return|typeof|await)$/;

/** Is this the header line of a function/method/route-handler body, as opposed
 *  to a `for`/`if` block? That distinction is what makes the enclosing scope a
 *  unit a gate can sensibly live in. */
function isHandlerHead(head: string): boolean {
  if (/app\.(get|post|put|patch|delete)\s*\(/.test(head)) return true;
  // A signature WRAPPED across lines — `server/src` writes ten-odd of these
  // (`clip.ts`, `hookstate.ts`, `registry.ts`, `prstate.ts`, `coord/gitref.ts`
  // …), and `coord/dispatch.ts`'s `dispatchRun` became the first one that also
  // makes a ccd call (Build 4, Task 1's fourth parameter pushed it over).
  // The line carrying the `{` is then the PARAMETER LIST's own closing line —
  // no name, no `(` — so the name-anchored match below cannot see it and the
  // site resolved `scope: null`, which this suite reports as an ungated call
  // site: a false offender, loud rather than silent, but still a scanner that
  // could not read the tree it scans. This arm reads that closing line for
  // what it is. It can only ever pick a NEARER enclosing brace than the
  // fallback did, i.e. search LESS text for a gate — so it cannot turn an
  // ungated site green.
  if (/^\s*\)\s*(?::[^{]*)?(?:=>\s*)?\{\s*$/.test(head)) return true;
  const m = /^\s*(?:export\s+)?(?:private\s+|public\s+|protected\s+)?(?:static\s+)?(?:async\s+)?(?:function\s+)?([A-Za-z_]\w*)\s*\(/.exec(head);
  if (!m || CONTROL_KEYWORD.test(m[1]!)) return false;
  return /\)\s*(?::[^{]*)?\{\s*$/.test(head);
}

/** `body` is the scope with comments AND strings blanked; `src` blanks comments only, so a `ccdCan` row literal is
 *  readable there (D-5866). */
interface Site { file: string; line: number; key: string; verb: string; gated: boolean; scope: string | null; body: string; src: string }

/** D-5866 (Task C1k): the verbs a `ccdCan(<state>, <row>)` call in `code[from, to)` asks about. The row is a
 *  `CCD_ARGV` key, read from the ORIGINAL text at the call's own argument span (`code` has its strings blanked), so a
 *  ternary between two rows (`ok ? 'wsHold' : 'wsRelease'`) gates both, and each row maps to its verb through
 *  `VERB_OF`. A `ccdCan(` in a comment or a string is blanked in `code` and is never read. */
function canVerbsIn(text: string, code: string, from: number, to: number): Set<string> {
  const out = new Set<string>();
  const re = /\bccdCan\s*\(/g;
  re.lastIndex = from;
  let m: RegExpExecArray | null;
  while ((m = re.exec(code)) !== null && m.index < to) {
    let end = m.index + m[0].length; let depth = 1;
    while (end < code.length && depth > 0) {
      if (code[end] === '(') depth++;
      else if (code[end] === ')') depth--;
      end++;
    }
    for (const r of text.slice(m.index, end).matchAll(/'([A-Za-z]\w*)'/g)) {
      const verb = VERB_OF[r[1]!];
      if (verb !== undefined) out.add(verb);
    }
  }
  return out;
}

function scanCcdCallSites(text: string, file: string): Site[] {
  const code = blankCommentsAndStrings(text);
  const prose = blankCommentsAndStrings(text, true);
  const depthStack: number[] = [];
  const chains: number[][] = new Array(code.length);
  for (let i = 0; i < code.length; i++) {
    if (code[i] === '{') depthStack.push(i);
    else if (code[i] === '}') depthStack.pop();
    chains[i] = depthStack.slice();
  }
  const lineStart = (i: number): number => code.lastIndexOf('\n', i) + 1;
  const lineOf = (i: number): number => code.slice(0, i).split('\n').length;
  const sites: Site[] = [];
  const re = /CCD_ARGV\.([A-Za-z]\w*)\s*\(/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(code)) !== null) {
    const key = m[1]!;
    // A NAME READ IS NOT A CALL SITE. `CCD_ARGV.<name>(…)[0]` takes the VERB
    // out of a built argv and throws the argv away; nothing is ever run, so
    // there is no skew question to ask and no gate that could answer it. The
    // one such site today is `pools.ts`'s `PROJECT_POOL_VERB`, which reads the
    // verb off the builder precisely so the token is not spelled a second
    // time (spec §5.11 — the verb's PRESENCE in `ccd caps` is the evidence
    // that the deployed ccd honours pools).
    //
    // THE RULE IS DELIBERATELY NARROW: the `[0]` must follow the call's own
    // closing paren immediately. `deps.runCcd(CCD_ARGV.foo(x))` and
    // `const argv = CCD_ARGV.foo(x)` are untouched by it, so it cannot hide a
    // real call site. The alternative — putting `project-pool` in
    // `UNGATED_BY_DECISION` — is what this wave's own mutation row calls the
    // way to SILENCE row 18, and it would exempt every future call site of
    // that verb along with this non-call.
    let after = m.index + m[0].length; let argDepth = 1;
    while (after < code.length && argDepth > 0) {
      if (code[after] === '(') argDepth++;
      else if (code[after] === ')') argDepth--;
      after++;
    }
    if (code.slice(after, after + 3) === '[0]') continue;
    const chain = chains[m.index] ?? [];
    let open: number | null = null;
    for (let k = chain.length - 1; k >= 0; k--) {
      const b = chain[k]!;
      if (isHandlerHead(code.slice(lineStart(b), b + 1))) { open = b; break; }
    }
    if (open === null) {
      sites.push({ file, line: lineOf(m.index), key, verb: VERB_OF[key] ?? key, gated: false, scope: null, body: '', src: '' });
      continue;
    }
    let depth = 0; let end = code.length;
    for (let i = open; i < code.length; i++) {
      if (code[i] === '{') depth++;
      else if (code[i] === '}') { depth--; if (depth === 0) { end = i; break; } }
    }
    const verb = VERB_OF[key] ?? key;
    const scopeText = code.slice(open, end);
    sites.push({
      file, line: lineOf(m.index), key, verb,
      gated: /verbSupported\s*\(/.test(scopeText)
        || (CAP_GATED_VERBS.has(verb) && /capSupported\s*\(/.test(scopeText))
        || canVerbsIn(text, code, open, end).has(verb),
      scope: text.slice(text.lastIndexOf('\n', open) + 1, open + 1).trim(),
      body: scopeText,
      src: prose.slice(open, end),
    });
  }
  return sites;
}

function tsFilesUnder(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((e) => (
    e.isDirectory() ? tsFilesUnder(path.join(dir, e.name))
      : e.name.endsWith('.ts') ? [path.join(dir, e.name)] : []
  ));
}

const ALL_SITES: Site[] = tsFilesUnder(srcRoot).sort().flatMap(
  (f) => scanCcdCallSites(readFileSync(f, 'utf8'), path.relative(srcRoot, f)),
);
const show = (s: Site): string => `${s.file}:${s.line} ${s.key} (${s.verb})`;

// ── The scanner has to be shown to work before its silence means anything ──
// A parse that matches nothing passes every completeness assertion below
// vacuously. These four run it over inputs whose answer is known by
// construction, so "no ungated sites" cannot mean "no sites".
describe('the scanner itself', () => {
  const wrap = (body: string): string => `import { CCD_ARGV, verbSupported } from './ccdargv.js';\nexport function build(deps: D) {\n${body}\n}\n`;

  it('sees an ungated call site', () => {
    const [s] = scanCcdCallSites(wrap(`  app.post('/x', async (req, reply) => {\n    return run(reply, CCD_ARGV.wsArchive(id));\n  });`), 'f.ts');
    expect(s!.key).toBe('wsArchive');
    expect(s!.verb).toBe('ws-archive');
    expect(s!.gated).toBe(false);
  });

  it('sees a gated call site', () => {
    const [s] = scanCcdCallSites(wrap(`  app.post('/x', async (req, reply) => {\n    const argv = CCD_ARGV.wsArchive(id);\n    if (!verbSupported(deps.fleetState, argv)) return reply.code(501).send({});\n    return run(reply, argv);\n  });`), 'f.ts');
    expect(s!.gated).toBe(true);
  });

  it('counts a bare capSupported( as the gate for a CAP_GATED_VERBS verb (fix round 1, finding #2)', () => {
    const [s] = scanCcdCallSites(wrap(
      `  app.post('/x', async (req, reply) => {\n    if (!capSupported(deps.fleetState, ROUTE_APPLY_CAP)) return reply.code(501).send({});\n    return run(reply, CCD_ARGV.routeApply(id, f, v, dec));\n  });`,
    ), 'f.ts');
    expect(s!.key).toBe('routeApply');
    expect(s!.verb).toBe('route');
    expect(s!.gated).toBe(true);
  });

  it('does NOT count a bare capSupported( as a gate for a verb outside CAP_GATED_VERBS', () => {
    // The concession is scoped to named verbs, not blanket — otherwise an
    // unrelated `capSupported` call anywhere in a handler could silence a
    // genuinely missing `verbSupported` check on a brand-new verb.
    const [s] = scanCcdCallSites(wrap(
      `  app.post('/x', async (req, reply) => {\n    if (!capSupported(deps.fleetState, POOLS_CAP)) return reply.code(501).send({});\n    return run(reply, CCD_ARGV.wsArchive(id));\n  });`,
    ), 'f.ts');
    expect(s!.verb).toBe('ws-archive');
    expect(s!.gated).toBe(false);
  });

  it('does not count a NEIGHBOURING route\'s gate as this route\'s gate', () => {
    // The scope is the handler, not the file: two adjacent routes are exactly
    // the shape that shipped broken, so a scanner that read file-wide would
    // have called the shipped bug clean.
    const sites = scanCcdCallSites(wrap(
      `  app.post('/a', async (req, reply) => {\n    const argv = CCD_ARGV.wsAudit(id);\n    if (!verbSupported(deps.fleetState, argv)) return reply.code(501).send({});\n    return run(reply, argv);\n  });\n`
      + `  app.post('/b', async (req, reply) => {\n    return run(reply, CCD_ARGV.wsRestore(id));\n  });`), 'f.ts');
    expect(sites.map((s) => [s.key, s.gated])).toEqual([['wsAudit', true], ['wsRestore', false]]);
  });

  it('resolves the scope of a function whose SIGNATURE spans lines, gated and ungated alike', () => {
    // The shape `coord/dispatch.ts` now has, and the shape that used to
    // resolve `scope: null`. Both verdicts must still be reachable through
    // it — a widening that made every wrapped signature read "gated" would
    // be worse than the blind spot it fixed.
    const wrapped = (body: string): string =>
      'import { CCD_ARGV, verbSupported } from \'./ccdargv.js\';\n'
      + 'export async function act(\n  deps: D, id: number, brief: unknown, items: unknown,\n'
      + '): Promise<Out> {\n' + body + '\n}\n';
    const [gated] = scanCcdCallSites(wrapped(
      '  const argv = CCD_ARGV.wsHold(id, reason);\n'
      + '  if (!verbSupported(deps.fleetState, argv)) return { ok: false };\n'
      + '  return deps.runCcd(argv);'), 'f.ts');
    expect(gated!.scope, 'a wrapped signature must still resolve a scope').not.toBeNull();
    expect([gated!.key, gated!.gated]).toEqual(['wsHold', true]);

    const [ungated] = scanCcdCallSites(wrapped('  return deps.runCcd(CCD_ARGV.wsArchive(id));'), 'f.ts');
    expect(ungated!.scope).not.toBeNull();
    expect([ungated!.key, ungated!.gated]).toEqual(['wsArchive', false]);
  });

  // D-5866 (Task C1k): `ccdCan(state, row)` is a gate for the verb its ROW emits, never for another verb.
  it('counts a ccdCan( as the gate for its own row\'s verb', () => {
    const [s] = scanCcdCallSites(wrap(`  app.post('/x', async (req, reply) => {\n    const argv = CCD_ARGV.wsArchive(id);\n    if (!ccdCan(deps.fleetState, 'wsArchive')) return reply.code(501).send({});\n    return run(reply, argv);\n  });`), 'f.ts');
    expect(s!.gated).toBe(true);
  });

  it('does NOT count a ccdCan( for another row\'s verb as this site\'s gate', () => {
    const [s] = scanCcdCallSites(wrap(`  app.post('/x', async (req, reply) => {\n    const argv = CCD_ARGV.wsArchive(id);\n    if (!ccdCan(deps.fleetState, 'wsReclaim')) return reply.code(501).send({});\n    return run(reply, argv);\n  });`), 'f.ts');
    expect(s!.gated).toBe(false);
  });

  it('a ccdCan( over a ternary of two rows gates both rows\' sites', () => {
    const sites = scanCcdCallSites(wrap(`  app.post('/x', async (req, reply) => {\n    const argv = ok ? CCD_ARGV.wsHold(id, r, null) : CCD_ARGV.wsRelease(id, null);\n    if (!ccdCan(deps.fleetState, ok ? 'wsHold' : 'wsRelease')) return reply.code(501).send({});\n    return run(reply, argv);\n  });`), 'f.ts');
    expect(sites.map((x) => [x.key, x.gated])).toEqual([['wsHold', true], ['wsRelease', true]]);
  });

  it('a ccdCan( named only in a comment or a string is not a gate', () => {
    const [s] = scanCcdCallSites(wrap(`  app.post('/x', async (req, reply) => {\n    // ccdCan(deps.fleetState, 'wsArchive')\n    const note = "ccdCan(deps.fleetState, 'wsArchive')";\n    return run(reply, CCD_ARGV.wsArchive(id));\n  });`), 'f.ts');
    expect(s!.gated).toBe(false);
  });

  it('ignores a call site and a gate that are only mentioned in a comment', () => {
    const sites = scanCcdCallSites(
      `/** Do not write CCD_ARGV.ensure('x') here. */\n// nor claim verbSupported() in prose\nexport const x = 1;\n`, 'f.ts');
    expect(sites).toEqual([]);
  });
});

describe('every ccd call site in server/src answers the version-skew question', () => {
  it('finds call sites in both files that make them, and resolves a scope for each', () => {
    expect(ALL_SITES.length).toBeGreaterThan(0);
    expect(ALL_SITES.filter((s) => s.file === 'server.ts').length).toBeGreaterThan(0);
    expect(ALL_SITES.filter((s) => s.file === 'watch.ts').length).toBeGreaterThan(0);
    // A site whose enclosing function the scanner could not identify is a
    // scanner failure, not a pass — it would otherwise report `gated: false`
    // and be silently absorbed by the exemption list.
    expect(ALL_SITES.filter((s) => s.scope === null).map(show)).toEqual([]);
    // Both verdicts occur, so neither is stuck.
    expect(ALL_SITES.some((s) => s.gated)).toBe(true);
    expect(ALL_SITES.some((s) => !s.gated)).toBe(true);
  });

  it('a NAME READ is not a call site, and only when the [0] is immediate', () => {
    // Both directions, because a scanner rule that only ever excludes is a
    // rule that can hide the thing it was written beside.
    expect(scanCcdCallSites(
      "const V: string = CCD_ARGV.projectPoolClear('')[0] ?? '';\n", 'f.ts'),
    'reading the verb name off the builder is not a call').toEqual([]);
    const real = scanCcdCallSites(
      "import { CCD_ARGV } from './ccdargv.js';\nexport function build(deps: D) {\n"
      + '  return deps.runCcd(CCD_ARGV.projectPoolClear(p));\n}\n', 'f.ts');
    expect(real.length, 'but an actual call to the same verb still is one').toBe(1);
    expect(real[0]!.gated).toBe(false);
  });

  it('has no ungated call site outside UNGATED_BY_DECISION', () => {
    const offenders = ALL_SITES.filter((s) => !s.gated && !UNGATED_BY_DECISION.has(s.verb));
    expect(offenders.map(show)).toEqual([]);
  });

  it('does not carry an exemption that no longer has an ungated call site', () => {
    // The other direction. Without it the list decays into folklore, and the
    // next reader trusts a name in it that means nothing.
    const ungated = new Set(ALL_SITES.filter((s) => !s.gated).map((s) => s.verb));
    expect([...UNGATED_BY_DECISION].filter((v) => !ungated.has(v))).toEqual([]);
  });

  it('gates every verb this branch added, at every one of its call sites', () => {
    // The direct pin for NF10 and its round-3 reopening. Named explicitly (not
    // derived) because these six are the finding, and a derivation from
    // UNGATED_BY_DECISION would let a mistaken addition to that set silently
    // excuse one of them.
        // `project-pool` joins the six: it is the newest skew-exposed verb, and
    // `verbSupported`'s permit-on-no-evidence default means a route that forgets
    // the gate sends it to a box that answers `die "usage: ..."` -> 502 "the tag
    // failed", which reads as a broken feature rather than an old fleet host.
    // `ws-reclaim` (child reclamation, wave 3) joins too: its one call site
    // (`coord/childReclaim.ts`'s `childReclaimAct`) is gated by
    // `capSupported(RECLAIM_CAP)` — CAP_GATED_VERBS above — because a verb
    // that never existed must REFUSE on no evidence, and `verbSupported`
    // permits on none. Named here so the site cannot vanish or lose its gate.
    // The four Docs verbs (docs W2) join for `ws-reclaim`'s reason: each is gated by `capSupported(DOCS_CAP)` in
    // CAP_GATED_VERBS above, and naming them here reds a vanished call site or a lost gate.
    // `docs-log` (docs W5b-1) joins the Docs verbs for the same reason: gated by `ccdCan`'s `docsLog` row (`DOCS_LOG_CAP`),
    // so naming it reds a vanished call site or a lost gate.
    // `ws-collect` (child reclamation wave 9) joins for the same reason: naming it reds a vanished act site or a lost gate.
    // `project-add` (add-project spec 2026-11-04 §4) joins for `project-pool`'s reason: its one site is
    // `planProjectAdd` (`projectAdd.ts`), gated by `ccdCan`'s `verbRow`, and naming it reds a vanished site or a lost gate.
const NEW_GENERATION = ['pr-state', 'pr-open', 'ws-archive', 'ws-restore', 'ws-audit', 'ws-reap', 'project-pool',
  'ws-reclaim', 'docs-index', 'docs-tree', 'docs-show', 'docs-fetch', 'docs-log', 'docs-where', 'docs-show-range', 'ws-collect', 'project-add'];
    for (const verb of NEW_GENERATION) {
      const sites = ALL_SITES.filter((s) => s.verb === verb);
      expect(sites.length, `${verb} has no call site at all`).toBeGreaterThan(0);
      expect(sites.filter((s) => !s.gated).map(show), verb).toEqual([]);
    }
  });
});

// Child reclamation wave 9 (spec 2026-09-22 §5.10). The collector's audit is the OLD verb `ws-audit`, so the scan
// above already requires `verbSupported(` in its scope. The FLAG's question, `collect-v1`, is asked there too, as
// `learnExpiry` asks `EXPIRE_CAP` before its audit: a box that stopped advertising the token is never audited. The
// one site is the executor's `collectAudit`, which the learning audit and the act job both call.
// `ws-audit` itself is never added to CAP_GATED_VERBS.
describe('every wsCollectAudit( scope asks the collector’s capability too (spec §5.10)', () => {
  // D-5866 (Task C1k): the collector's gate is `capSupported(…, COLLECT_CAP)` or `ccdCan(<state>, 'wsCollect')`, read
  // on `src` (comments blanked, the row literal kept); no other row and no other token.
  const COLLECT_GATE = /capSupported\s*\(\s*[\w.]+\s*,\s*COLLECT_CAP\s*\)|ccdCan\s*\(\s*[\w.]+\s*,\s*'wsCollect'\s*\)/;
  const AUDIT_VERB_GATE = /verbSupported\s*\(|ccdCan\s*\(\s*[\w.]+\s*,\s*'wsCollectAudit'\s*\)/;
  const sites = ALL_SITES.filter((s) => s.key === 'wsCollectAudit');

  it('CONTROL: the gate pattern sees the call, not another token, and not prose', () => {
    expect(COLLECT_GATE.test('if (!capSupported(deps.fleetState, COLLECT_CAP)) return x;')).toBe(true);
    expect(COLLECT_GATE.test('if (!capSupported(deps.fleetState, RECLAIM_PAUSE_CAP)) return x;')).toBe(false);
    expect(COLLECT_GATE.test("if (!ccdCan(deps.fleetState, 'wsCollect')) return x;")).toBe(true);
    expect(COLLECT_GATE.test("if (!ccdCan(deps.fleetState, 'wsReclaim')) return x;"), 'another row is not the collector\'s gate').toBe(false);
    expect(COLLECT_GATE.test("if (!ccdCan(deps.fleetState, 'wsCollectAudit')) return x;"), 'the audit row is not the token').toBe(false);
    expect(AUDIT_VERB_GATE.test("if (!ccdCan(deps.fleetState, 'wsCollectAudit')) return x;")).toBe(true);
    expect(AUDIT_VERB_GATE.test("if (!ccdCan(deps.fleetState, 'wsCollect')) return x;")).toBe(false);
    const [s] = scanCcdCallSites('export function f(deps: D) {\n  // capSupported(deps.fleetState, COLLECT_CAP)\n'
      + '  return deps.runCcd(CCD_ARGV.wsCollectAudit(id));\n}\n', 'f.ts');
    expect(COLLECT_GATE.test(s!.src), 'a comment is not a gate').toBe(false);
    const [c] = scanCcdCallSites("export function f(deps: D) {\n  // ccdCan(deps.fleetState, 'wsCollect')\n"
      + '  return deps.runCcd(CCD_ARGV.wsCollectAudit(id));\n}\n', 'f.ts');
    expect(COLLECT_GATE.test(c!.src), 'a commented ccdCan is not a gate').toBe(false);
  });

  it('the one site is the executor’s collectAudit, shared by the learning audit and the act job', () => {
    expect([...new Set(sites.map((s) => s.file))]).toEqual(['coord/collectTempRoot.ts']);
    expect(sites.length).toBe(1);
  });

  it('each holds capSupported(…, COLLECT_CAP) and verbSupported( in its own scope', () => {
    expect(sites.filter((s) => !COLLECT_GATE.test(s.src)).map(show)).toEqual([]);
    expect(sites.filter((s) => !AUDIT_VERB_GATE.test(s.src)).map(show)).toEqual([]);
  });
});

// D-5866 (Task C1k; ARCH-71 #806). `CCD_CAN` is the one table `ccdCan(state, row)` answers from, keyed by `CCD_ARGV`
// row name. These rows hold it to this file's own vocabulary, so the table and the scan above cannot disagree.
describe('CCD_CAN agrees with the verb-gate vocabulary (D-5866)', () => {
  const rows = Object.keys(CCD_ARGV) as (keyof typeof CCD_ARGV)[];

  it('every CCD_ARGV row has a CCD_CAN entry, and CCD_CAN names no other row', () => {
    // The type-level half: `CCD_CAN satisfies Record<keyof typeof CCD_ARGV, CanRow>` in `ccdargv.ts`, so a row with
    // no entry is a compile error there too. This is the runtime half.
    expect(Object.keys(CCD_CAN).sort()).toEqual([...rows].sort());
  });

  it('every CAP_GATED_VERBS verb\'s CCD_CAN rows default to refuse', () => {
    const wrong = rows.filter((r) => CAP_GATED_VERBS.has(VERB_OF[r]!))
      .filter((r) => { const c = CCD_CAN[r]; return c === 'none' || c.default !== 'refuse'; });
    expect(wrong).toEqual([]);
    expect(rows.filter((r) => CAP_GATED_VERBS.has(VERB_OF[r]!)).length, 'CONTROL: the filter found rows').toBeGreaterThan(0);
  });

  /** Rows of an ungated-by-decision verb that carry a FLAG an older ccd does not know, so the row is gated by that flag's
   *  capability (refuse on no evidence) while the verb's other rows stay ungated. Delegation broker wave 5 PR3: `ws-add`'s
   *  `--base`, which an older ccd binds as the project (D-6164). */
  const FLAG_GATED_ROWS: ReadonlySet<string> = new Set(['wsAddWorkerBase']);

  it('a row is ungated (\'none\') exactly when its verb is in UNGATED_BY_DECISION', () => {
    expect(rows.filter((r) => !FLAG_GATED_ROWS.has(r))
      .filter((r) => (CCD_CAN[r] === 'none') !== UNGATED_BY_DECISION.has(VERB_OF[r]!))).toEqual([]);
  });

  it('W5-G17e: a flag-gated row of an ungated verb refuses on no evidence, and is the only exception', () => {
    for (const r of FLAG_GATED_ROWS) {
      expect(rows, r).toContain(r);
      expect(UNGATED_BY_DECISION.has(VERB_OF[r]!), `${r}'s verb is ungated by decision`).toBe(true);
      const c = CCD_CAN[r as keyof typeof CCD_CAN];
      expect(c !== 'none' && c.default === 'refuse', `${r} refuses on no evidence`).toBe(true);
    }
    expect([...FLAG_GATED_ROWS]).toEqual(['wsAddWorkerBase']);
  });

  it('a permitting row is answered by its own verb name, spelled as the builder spells it', () => {
    // A `permit` row's token is the verb `ccd caps` lists (`verbSupported`'s question). Held equal to the builder's
    // first argv word here, so the verb is not a second, drifting spelling.
    const drift = rows.filter((r) => { const c = CCD_CAN[r]; return c !== 'none' && c.default === 'permit' && c.token !== VERB_OF[r]; });
    expect(drift).toEqual([]);
  });

  it('a refusing row is answered by a capability token, never by its bare verb name', () => {
    const bare = rows.filter((r) => { const c = CCD_CAN[r]; return c !== 'none' && c.default === 'refuse' && c.token === VERB_OF[r]; });
    expect(bare).toEqual([]);
  });
});
