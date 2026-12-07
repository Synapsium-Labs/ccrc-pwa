// FINAL REVIEW, gates finding 4 — the no-`gh` invariant used to be pinned by
// exactly one test in one file.
//
// The decisive experiment, reproduced on `4e8b689` before this fix: delete
// `test/whitelist-noghosts.test.ts` (32 tests) and add `gh: [['pr','view']]`
// to `EXEC_WHITELIST`, and the agent suite reports **99/99 PASS**, the server's
// cross-check **35/35 PASS**, and `tsc --noEmit` clean. One `rm` silently
// removed the branch's own stated most dangerous invariant.
//
// The human partner's ruling on this class is STRUCTURAL OVER TEXTUAL — the
// same ruling that replaced layer 2b's source scan with the `CcdArgv` brand
// after four regexes lost to four ways of naming a value. This file is the half
// of the answer that a test CAN carry: it asserts that the two type mechanisms
// in `whitelist.ts` actually produce compile errors (they are useless if they
// silently stop applying), and that the runtime self-audit actually throws when
// handed a widened list. The other half — the type annotations themselves and
// the import-time `auditExecWhitelist()` call — is not a test at all and does
// not depend on this file existing.
//
// WHY A SEPARATE tsc RUN AND NOT `@ts-expect-error`: identical to
// `server/test/ccdargv-brand.test.ts`. `agent/tsconfig.json` does not include
// `test/`, and the agent's vitest config has no typecheck block, so a
// `@ts-expect-error` written here is evaluated by no gate — a pin that cannot
// fail. Spawning tsc over projects that DO include the fixtures is the only
// form with teeth.
//
// WHAT THIS STILL DOES NOT COVER, disclosed rather than implied: nothing in a
// repository the editor fully controls can be made un-removable. Granting `gh`
// is now three coordinated edits to three separately named constants in
// `whitelist.ts` (the object literal, `EXEC_COMMANDS`, `FORBIDDEN_COMMANDS`),
// each of which says in its own name what it is for, plus deletions in two
// packages. What is closed is the class the old pin lost to: one `rm` of one
// file, and a diff that reads as ordinary.
import { describe, it, expect, vi } from 'vitest';
import { spawnSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  EXEC_COMMANDS,
  EXEC_WHITELIST,
  FORBIDDEN_COMMANDS,
  GRANTABLE_COMMANDS,
  REQUIRED_VERB_FLAG,
  auditExecWhitelist,
  isExecAllowed,
} from '../src/whitelist.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const agentRoot = path.resolve(here, '..');
const bypassDir = path.join(here, 'types', 'bypasses');

// `typescript/bin/tsc` is not an exported subpath, so resolve the package's
// main entry and walk to the bin next to lib/ — a bare `tsc` would depend on
// PATH, which this suite deliberately contains (contain-path.setup.ts).
const req = createRequire(import.meta.url);
const TSC = path.resolve(path.dirname(req.resolve('typescript')), '..', 'bin', 'tsc');

function typecheck(project: string): { code: number; out: string } {
  const r = spawnSync(process.execPath, [TSC, '-p', project, '--noEmit'], {
    cwd: agentRoot, encoding: 'utf8',
  });
  return { code: r.status ?? -1, out: `${r.stdout ?? ''}${r.stderr ?? ''}` };
}

const bypasses = typecheck('test/types/tsconfig.bypasses.json');
const positive = typecheck('test/types/tsconfig.ok.json');

/** Every distinct `TSxxxx` code tsc reported against one bypass fixture. */
const codesFor = (file: string): string[] => {
  const prefix = `test/types/bypasses/${file}(`;
  const codes = bypasses.out.split('\n')
    .filter((l) => l.startsWith(prefix))
    .map((l) => /error (TS\d+):/.exec(l)?.[1] ?? 'NO-CODE');
  return [...new Set(codes)].sort();
};

/** The CODES are asserted, not merely "it failed": a fixture failing on TS2304
 *  (cannot find name, e.g. after a rename or a moved import) would be a broken
 *  fixture wearing a passing pin. */
const EXPECTED: Record<string, { what: string; codes: string[] }> = {
  'g1-gh-key-above-ccd.ts':   { what: "the review's own mutation, written above the ccd key", codes: ['TS2353'] },
  'g2-gh-key-below-ccd.ts':   { what: 'the same grant written below it — a type has no notion of position', codes: ['TS2353'] },
  'g3-gh-as-exec-command.ts': { what: "widening the key union instead of the literal", codes: ['TS2322'] },
  'g4-missing-declared-key.ts': { what: 'the reverse drift: declared but not granted', codes: ['TS2741'] },
  // VERIFY ROUND 2, P1 — the same treatment one level down, on prefix VALUES.
  // Every g1..g4 mechanism reads the KEY SET; none of them looks inside a
  // prefix list, which is why the verifier could delete `--expect` with tsc
  // clean, the module-load audit silent and the server's cross-check at 37/37.
  'g5-ws-reap-without-expect.ts': { what: "the verifier's own mutation: ws-reap with no confirmation token", codes: ['TS2322'] },
  'g6-ws-reap-wrong-flag.ts':     { what: "the same grant with a plausible WRONG token (--session)", codes: ['TS2322'] },
  'g7-ws-rm-readmitted.ts':       { what: 'the unguarded legacy delete, re-admitted', codes: ['TS2322'] },
  'g8-empty-prefix.ts':           { what: 'an empty prefix — the widest grant expressible, as the smallest diff', codes: ['TS2322'] },
  // BUILD 4, D-283 (was D-B4-10)'s sibling finding: a two-token grant is only two tokens
  // wide while its verb is ENROLLED in `REQUIRED_VERB_FLAG`. `isExecAllowed` is
  // prefix-matching, so an unenrolled `['coord-pause']` still admits
  // `ccd coord-pause <anything…>` and every subset test stays green.
  'g9-coord-pause-without-state.ts': {
    what: 'the plan-review mutant: a two-token grant whose verb was never enrolled',
    codes: ['TS2322'],
  },
  // ACCOUNT POOLS wave 2a, g9's finding one verb over: a two-token grant is
  // only two tokens wide while its verb is ENROLLED in `REQUIRED_VERB_FLAG`.
  'g10-project-pool-without-project.ts': {
    what: 'the pool tag verb granted without the flag that is its whole argument surface',
    codes: ['TS2322'],
  },
  // ROUTING slice 1, g10's shape one verb over: `['route','--session']` ->
  // `['route']` keeps the verb and drops the flag that is its whole argument
  // surface; the enrolment in `REQUIRED_VERB_FLAG` is what makes it TS2322.
  'g11-route-without-session.ts': {
    what: 'the routing verb granted without --session',
    codes: ['TS2322'],
  },
  // TERMINAL DRAWER wave 2, the same shape one verb further on: a two-token
  // grant is only two tokens wide while its verb is ENROLLED in
  // `REQUIRED_VERB_FLAG`. It is g12 rather than g11 because routing slice 1
  // took that name first.
  'g12-win-size-without-session.ts': {
    what: 'the window-size verb granted without the flag that is its whole argument surface',
    codes: ['TS2322'],
  },
  // CHILD RECLAMATION wave 3, g5's shape for the second destructive verb with a
  // confirmation token: the enrolment, not the grant, is what refuses it.
  'g13-ws-reclaim-without-expect.ts': {
    what: 'the child-reclaim verb granted without its confirmation token',
    codes: ['TS2322'],
  },
  // CHILD RECLAMATION wave 4, g9's shape a fifth time: a two-token grant is
  // only two tokens wide while its verb is ENROLLED in `REQUIRED_VERB_FLAG`.
  'g14-reclaim-pause-without-state.ts': {
    what: 'the reclaim kill-switch granted without the flag that is its whole argument surface',
    codes: ['TS2322'],
  },
  // WORKSPACE LIFECYCLE wave 3, g13's shape for ws-reclaim's sibling: the archived workspace's teardown, enrolled on
  // its confirmation token, so the narrowed grant is a compile error.
  'g15-ws-expire-without-expect.ts': {
    what: 'the archived-workspace expiry verb granted without its confirmation token',
    codes: ['TS2322'],
  },
  // NATIVE DOCS READER wave 2, g14's shape for the four docs verbs: read-only, no confirmation token, so the flag is
  // each verb's whole argument surface, and the enrolment is what makes the narrowed grant a compile error.
  'g16-docs-index-without-all.ts': {
    what: 'the fleet-wide docs listing granted without --all, its whole argument surface',
    codes: ['TS2322'],
  },
  'g17-docs-tree-without-project.ts': {
    what: 'the docs tree verb granted without --project',
    codes: ['TS2322'],
  },
  'g18-docs-show-without-project.ts': {
    what: 'the docs show verb (one grant, both argv shapes) granted without --project',
    codes: ['TS2322'],
  },
  'g19-docs-fetch-without-project.ts': {
    what: 'the docs fetch verb granted without --project',
    codes: ['TS2322'],
  },
  // NATIVE DOCS READER wave 5b, g18's shape for the history verb: read-only, enrolled on `--project`, so the narrowed
  // grant is a compile error.
  'g28-docs-log-without-project.ts': {
    what: 'the docs history verb granted without --project',
    codes: ['TS2322'],
  },
  // W88 B3, g28's shape for the branch lookup verb: read-only, enrolled on `--project`, prefix data only (E11).
  'g34-docs-where-without-project.ts': {
    what: 'the docs branch lookup verb granted without --project',
    codes: ['TS2322'],
  },
  // CHILD RECLAMATION wave 7, g13's and g15's shape for the temp-root collector: enrolled on its confirmation token, so
  // the narrowed grant is a compile error.
  'g20-ws-collect-without-expect.ts': {
    what: 'the temp-root collector granted without its confirmation token',
    codes: ['TS2322'],
  },
  // NAMED WORKSPACES S9, g11's and g12's shape for the rename verb: enrolled on `--session`, its whole argument surface,
  // so the narrowed grant is a compile error.
  'g21-ws-title-without-session.ts': {
    what: 'the workspace rename verb granted without --session',
    codes: ['TS2322'],
  },
  // FLEET DISK RETENTION DR-18 (D-6630), g20's shape for the orphan-worktree verb: enrolled on its confirmation token, so
  // the narrowed grant is a compile error.
  'g22-ws-orphan-without-expect.ts': {
    what: 'the orphan-worktree verb granted without its confirmation token',
    codes: ['TS2322'],
  },
  // THE DEPS-SHED ARM (D-7278), g21's shape: enrolled on `--session`, so the narrowed grant is a compile error.
  'g23-ws-shed-deps-without-session.ts': {
    what: 'the deps-shed verb granted without --session',
    codes: ['TS2322'],
  },
  // THE TEST BOX SWITCH (D-7411), g14's shape: enrolled on `--state`, so the narrowed grant is a compile error.
  'g24-testbox-remote-without-state.ts': {
    what: 'the test box switch verb granted without --state',
    codes: ['TS2322'],
  },
  // THE SWEEP'S BUSY ARM SWITCH (D-7994), g14's shape: enrolled on `--state`, so the narrowed grant is a compile error.
  'g27-scope-sweep-busy-without-state.ts': {
    what: 'the busy arm switch verb granted without --state',
    codes: ['TS2322'],
  },
  // THE ADOPTION SWITCH (D-8112), g14's shape: enrolled on `--state`, so the narrowed grant is a compile error.
  'g28-delegation-adopt-without-state.ts': {
    what: 'the adoption switch verb granted without --state',
    codes: ['TS2322'],
  },
  // THE LEASE CARRIER (delegation broker wave 5, PR1), g23's shape: enrolled on `--lease`, so the narrowed grant is a
  // compile error.
  'g25-ws-lease-mark-without-lease.ts': {
    what: 'the lease carrier writer granted without --lease',
    codes: ['TS2322'],
  },
  // THE LEASE AUDIT (delegation broker wave 5, PR2), g25's shape: enrolled on `--lease`, so the narrowed grant is a
  // compile error.
  'g26-ws-lease-audit-without-lease.ts': {
    what: 'the lease audit granted without --lease',
    codes: ['TS2322'],
  },
  // ADD A PROJECT (add-project spec 2026-11-04 §4), g21's shape: enrolled on `--name`, its whole argument surface, so the
  // narrowed grant is a compile error.
  'g26-project-add-without-name.ts': {
    what: 'the project create verb granted without --name',
    codes: ['TS2322'],
  },
  // THE SKILL SELF-INSTALL (D-8126), g26's shape: enrolled on `--wrapper`, its whole argument surface, so the narrowed grant is
  // a compile error.
  'g31-skill-ensure-without-wrapper.ts': {
    what: 'the skill self-install verb granted without --wrapper',
    codes: ['TS2322'],
  },
  // NATIVE DOCS READER X2 wave P1, g28's shape for the range read: read-only, enrolled on `--project`, so the narrowed
  // grant is a compile error.
  'g32-docs-show-range-without-project.ts': {
    what: 'the docs range read granted without --project',
    codes: ['TS2322'],
  },
  // NATIVE DOCS READER X2 wave P2, g32's shape for the outside-folder read: read-only, enrolled on `--label`, so the
  // narrowed grant is a compile error. (`docs-folder` is deliberately not enrolled, so it has no fixture here.)
  'g33-docs-folder-read-without-label.ts': {
    what: 'the docs folder read granted without --label',
    codes: ['TS2322'],
  },
  // THE PANE-SCOPE STOP'S SWITCH (D-7902), g24's shape: enrolled on `--state`, so the narrowed grant is a compile error.
  'g27-pane-scope-stop-without-state.ts': {
    what: 'the pane-scope stop switch verb granted without --state',
    codes: ['TS2322'],
  },
  // THE POOL ANSWER (Overlord W1 pool set, plan Task 6), g15's shape: enrolled on `--session`, its whole argument surface,
  // so the narrowed grant is a compile error.
  'g29-pool-answer-without-session.ts': {
    what: 'the pool answer verb granted without --session',
    codes: ['TS2322'],
  },
  // THE SLEEP MARKERS' VERB (Overlord W1 ccd arms, plan Task 3), g29's shape: enrolled on `--session`, its whole argument
  // surface, so the narrowed grant is a compile error.
  'g30-keep-awake-without-session.ts': {
    what: 'the keep-awake verb granted without --session',
    codes: ['TS2322'],
  },
};

describe('mechanism 1+2 — granting `gh` fails to COMPILE, wherever it is written', () => {
  it('the bypass fixture project does not typecheck', () => {
    expect(bypasses.code, `tsc unexpectedly succeeded:\n${bypasses.out}`).not.toBe(0);
  });

  // Same guard as SAMPLES in whitelist-subset.test.ts: a fixture added without
  // an expectation, or an expectation whose fixture was deleted, is a hole.
  it('has an expectation for every fixture on disk, and a fixture for every expectation', () => {
    expect(readdirSync(bypassDir).filter((f) => f.endsWith('.ts')).sort())
      .toEqual(Object.keys(EXPECTED).sort());
  });

  it.each(Object.keys(EXPECTED))('%s', (file) => {
    const exp = EXPECTED[file]!;
    expect(codesFor(file), `${exp.what} — expected ${exp.codes.join('+')} from:\n${bypasses.out}`)
      .toEqual(exp.codes);
  });

  it('every whitelist literal in the fixtures uses the SHIPPED construct', () => {
    // ROUND 3, P4. g1/g2/g4 and the positive control's `good` were written
    // `const x: ExecWhitelist = { … }` while the real site at whitelist.ts:322
    // had become `} as const satisfies ExecWhitelist;`. The two are not the
    // same check — excess-property behaviour under `satisfies` has moved across
    // TS releases before — so a compile-failure pin in the annotation form
    // proves nothing about the form that ships. Measured after converting:
    // identical codes, TS2353 / TS2353 / TS2741, and the ok project still 0.
    //
    // Scanned, not listed, so a NINTH fixture written in the old form is caught
    // too. `export const live: ExecWhitelist = EXEC_WHITELIST` is deliberately
    // not matched: it checks the REAL value against the type, which is a
    // different and still-wanted question from building a literal.
    const dirs = [bypassDir, path.join(here, 'types', 'ok')];
    const offenders: string[] = [];
    for (const dir of dirs) {
      for (const f of readdirSync(dir).filter((n) => n.endsWith('.ts'))) {
        const src = readFileSync(path.join(dir, f), 'utf8');
        if (/:\s*ExecWhitelist\s*=\s*\{/.test(src)) offenders.push(path.join(path.basename(dir), f));
      }
    }
    expect(offenders, 'annotation-form whitelist literals; the real site uses `as const satisfies`').toEqual([]);
    // Guard the guard: the scan must be looking at files, and at ones that do
    // mention the type — otherwise "no offenders" is just an empty read.
    const mentions = dirs.flatMap((d) => readdirSync(d).filter((n) => n.endsWith('.ts'))
      .filter((n) => readFileSync(path.join(d, n), 'utf8').includes('ExecWhitelist')));
    expect(mentions.length).toBeGreaterThan(4);
  });

  it('g1 and g2 fail identically — the pin is position-independent', () => {
    // This is the specific improvement over the server's layer-3 source-text
    // slice, which starts at the `ccd` key and therefore could not see a grant
    // written above it (measured: server 35/35 PASS with the grant in place).
    expect(codesFor('g1-gh-key-above-ccd.ts')).toEqual(codesFor('g2-gh-key-below-ccd.ts'));
    expect(codesFor('g1-gh-key-above-ccd.ts')).not.toEqual([]);
  });
});

describe('the pins are not a blanket refusal, and they pin FORBIDDEN_COMMANDS itself', () => {
  it('the positive control compiles clean', () => {
    // It also carries `Assert<'gh' extends ForbiddenCommand>` and
    // `Equals<ExecCommand, 'tmux' | 'ccd'>`, so this assertion is what breaks
    // if the third edit — deleting `gh` from FORBIDDEN_COMMANDS — is made.
    expect(positive.out).toBe('');
    expect(positive.code).toBe(0);
  });

  it('the positive control really does assert the invariants, not just compile', () => {
    // Without this, emptying the fixture would make the test above pass
    // trivially while removing the only compile-level pin on FORBIDDEN_COMMANDS.
    const src = readFileSync(path.join(here, 'types', 'ok', 'legit-whitelist.ts'), 'utf8');
    expect(src).toContain("Assert<'gh' extends ForbiddenCommand ? true : false>");
    expect(src).toContain("Assert<Equals<ExecCommand, 'tmux' | 'ccd'>>");
    expect(src).toContain('export const good = {');
    // VERIFY ROUND 2, P1: and the value half. Without the positive control, a
    // `LawfulGrants` that collapsed to `never` for EVERY table (say, after a
    // rename left `IllegalGrant` matching nothing) would satisfy g5..g8 while
    // pinning nothing — "the bypasses fail" is only evidence when a legitimate
    // table still builds.
    expect(src).toContain('export const lawful: LawfulGrants<typeof lawfulTable>');
    expect(src).toContain("Equals<(typeof REQUIRED_VERB_FLAG)['ws-reap'], '--expect'>");
  });
});

describe('mechanism 3 — the runtime self-audit refuses to boot on a widened list', () => {
  // The audit is the layer that survives everything a type cannot see: a
  // deliberate cast, an `any`-typed value, array covariance, or a hand-edit of
  // the compiled dist/ JS on the fleet host. `ccdargv.ts` discloses those as
  // the brand's residual class; here they are closed, because the audit reads
  // the ACTUAL object's own keys at runtime after every cast has happened.
  it('throws on a `gh` grant — the real widened shape, not a stub', () => {
    const widened = {
      tmux: [['has-session']],
      ccd: [['start']],
      gh: [['pr', 'view']],
    };
    expect(() => auditExecWhitelist(widened)).toThrow(/forbidden command: gh/);
  });

  it.each(['gh', 'git', 'bash', 'curl', 'ssh', 'sudo', 'node', 'systemctl'])(
    'throws on a `%s` grant', (cmd) => {
      expect(() => auditExecWhitelist({ tmux: [], ccd: [], [cmd]: [[]] }))
        .toThrow(/forbidden command/);
    },
  );

  it('throws on a key that is merely undeclared — drift, not just danger', () => {
    // A grant nothing declares is the "route added, whitelist not updated,
    // green everywhere, 502 on the fleet" failure. Not forbidden, still wrong.
    expect(() => auditExecWhitelist({ tmux: [], ccd: [], jq: [['.']] }))
      .toThrow(/drifted from EXEC_COMMANDS/);
  });

  // VERIFY ROUND 2, item 3 — the availability objection, answered by drawing a
  // line rather than by keeping or dropping the throw wholesale. The audit now
  // refuses to boot ONLY for over-permission. A declared command with NO entry
  // cannot grant anything (the worst case is one route answering 502), so
  // killing an agent on a host running 11 live sessions for it was the wrong
  // trade; it is a loud non-fatal error now. It is still caught before a host
  // ever sees it by TS2741 (fixture g4), by the assertion above, and by layer 3
  // of the server's whitelist-subset.test.ts.
  it('does NOT throw when a declared command is merely MISSING — that grants nothing', () => {
    const spy = vi.spyOn(console, 'error').mockImplementation(() => {});
    try {
      expect(() => auditExecWhitelist({ tmux: [] })).not.toThrow();
      expect(spy).toHaveBeenCalledTimes(1);
      const msg = String(spy.mock.calls[0]?.[0] ?? '');
      expect(msg).toMatch(/drifted from EXEC_COMMANDS/);
      expect(msg).toMatch(/Missing grant\(s\): ccd/);
      // Diagnosability: the agent's own log prefix, so this line is findable
      // with the same grep as every other thing the agent ever printed.
      expect(msg.startsWith('ccrc-agent:')).toBe(true);
    } finally {
      spy.mockRestore();
    }
  });

  it('an UNDECLARED key is still fatal — missing is under-permission, extra is not', () => {
    // The pair that shows the line is drawn where the comment says it is, and
    // not simply "drift no longer throws".
    expect(() => auditExecWhitelist({ tmux: [], ccd: [], jq: [] }))
      .toThrow(/Undeclared grant\(s\): jq/);
  });

  it('every fatal message carries the agent log prefix and says it is refusing', () => {
    // The throw happens during ESM evaluation, before index.ts's body runs, so
    // nothing in the agent gets to format it — node prints it and exits. The
    // message is therefore the ENTIRE diagnostic, and it has to read like an
    // agent log line rather than a bare assertion.
    for (const bad of [
      { tmux: [], ccd: [], gh: [['pr', 'view']] },
      { tmux: [], ccd: [], jq: [] },
      { tmux: [], ccd: [['ws-reap']] },
      { tmux: [], ccd: [[]] },
    ]) {
      let msg = '';
      try { auditExecWhitelist(bad); } catch (e) { msg = e instanceof Error ? e.message : String(e); }
      expect(msg, JSON.stringify(bad)).not.toBe('');
      expect(msg.startsWith('ccrc-agent: '), msg).toBe(true);
      expect(msg, msg).toMatch(/Refusing to start\.$/);
    }
  });

  it('accepts the real list — the audit is not a blanket refusal', () => {
    expect(() => auditExecWhitelist()).not.toThrow();
    expect(() => auditExecWhitelist(EXEC_WHITELIST)).not.toThrow();
  });

  it('is actually called at module load, so a widened list is a boot failure', () => {
    // The mechanism is the CALL, not the function. If the call is deleted the
    // agent starts happily with a `gh` grant, so the call site is asserted.
    const src = readFileSync(path.join(agentRoot, 'src', 'whitelist.ts'), 'utf8');
    const topLevelCall = src.split('\n').some((l) => l === 'auditExecWhitelist();');
    expect(topLevelCall, 'whitelist.ts must call auditExecWhitelist() at module scope').toBe(true);
  });
});

// VERIFY ROUND 2, P1 — the runtime half of the value pin. The type above is
// erased at build time and the compiled `dist/whitelist.js` on the fleet host
// is a plain object literal; this is the mechanism that survives that, a cast,
// an `any`, and a `JSON.parse`.
describe('mechanism 3, values — a prefix that grants more than it names is a boot failure', () => {
  const withCcd = (prefixes: unknown[]): Record<string, unknown> => ({ tmux: [], ccd: prefixes });

  it('throws on a ws-reap with no confirmation token — the reported instance', () => {
    expect(() => auditExecWhitelist(withCcd([['start'], ['ws-reap']])))
      .toThrow(/only grantable with '--expect'/);
  });

  it('throws on a ws-reap with the WRONG token, not merely a missing one', () => {
    expect(() => auditExecWhitelist(withCcd([['ws-reap', '--session']])))
      .toThrow(/only grantable with '--expect'/);
    expect(() => auditExecWhitelist(withCcd([['ws-reap', '--expect']]))).not.toThrow();
    // Order matters: `--expect` has to be the token IMMEDIATELY after the verb,
    // because that is the only position `isExecAllowed`'s prefix rule pins. A
    // grant of `['ws-reap', '--session', '--expect']` would permit
    // `ccd ws-reap --session <id>` outright, since a prefix constrains only its
    // own length and nothing past it.
    expect(() => auditExecWhitelist(withCcd([['ws-reap', '--session', '--expect']])))
      .toThrow(/only grantable with '--expect'/);
  });

  // CHILD RECLAMATION wave 3, fix round 1 — `ws-reap`'s own case one verb over.
  // Without this, mutation row 2 (narrowing the shipped grant to `['ws-reclaim']`)
  // is caught only by the module-load crash every consumer of `whitelist.ts`
  // takes on import, which proves the crash fires, not that THIS verb's rule
  // is what fires it. This case runs the audit over a CONSTRUCTED table, so
  // the row reds here as an assertion instead.
  it('throws on a ws-expire with no confirmation token, the third destructive verb (workspace lifecycle wave 3)', () => {
    expect(() => auditExecWhitelist(withCcd([['ws-expire']])))
      .toThrow(/only grantable with '--expect'/);
    expect(() => auditExecWhitelist(withCcd([['ws-expire', '--session']])))
      .toThrow(/only grantable with '--expect'/);
    expect(() => auditExecWhitelist(withCcd([['ws-expire', '--expect']]))).not.toThrow();
  });

  it('throws on a ws-collect with no confirmation token, the fourth destructive verb (child reclamation wave 7)', () => {
    expect(() => auditExecWhitelist(withCcd([['ws-collect']])))
      .toThrow(/only grantable with '--expect'/);
    expect(() => auditExecWhitelist(withCcd([['ws-collect', '--session']])))
      .toThrow(/only grantable with '--expect'/);
    expect(() => auditExecWhitelist(withCcd([['ws-collect', '--expect']]))).not.toThrow();
  });

  it('throws on a testbox-remote without --state, and grants exactly the one prefix (D-7411)', () => {
    expect(() => auditExecWhitelist(withCcd([['testbox-remote']])))
      .toThrow(/only grantable with '--state'/);
    expect(() => auditExecWhitelist(withCcd([['testbox-remote', '--on']])))
      .toThrow(/only grantable with '--state'/);
    expect(() => auditExecWhitelist(withCcd([['testbox-remote', '--state']]))).not.toThrow();
    expect(EXEC_WHITELIST.ccd.filter((p) => p[0] === 'testbox-remote'), 'one testbox-remote grant, on --state')
      .toEqual([['testbox-remote', '--state']]);
  });

  it('throws on a pane-scope-stop without --state, and grants exactly the one prefix (D-7902)', () => {
    expect(() => auditExecWhitelist(withCcd([['pane-scope-stop']])))
      .toThrow(/only grantable with '--state'/);
    expect(() => auditExecWhitelist(withCcd([['pane-scope-stop', '--live']])))
      .toThrow(/only grantable with '--state'/);
    expect(() => auditExecWhitelist(withCcd([['pane-scope-stop', '--state']]))).not.toThrow();
    expect(EXEC_WHITELIST.ccd.filter((p) => p[0] === 'pane-scope-stop'), 'one pane-scope-stop grant, on --state')
      .toEqual([['pane-scope-stop', '--state']]);
  });

  it('throws on a scope-sweep-busy without --state, and grants exactly the one prefix (D-7994)', () => {
    expect(() => auditExecWhitelist(withCcd([['scope-sweep-busy']])))
      .toThrow(/only grantable with '--state'/);
    expect(() => auditExecWhitelist(withCcd([['scope-sweep-busy', '--on']])))
      .toThrow(/only grantable with '--state'/);
    expect(() => auditExecWhitelist(withCcd([['scope-sweep-busy', '--state']]))).not.toThrow();
    expect(EXEC_WHITELIST.ccd.filter((p) => p[0] === 'scope-sweep-busy'), 'one scope-sweep-busy grant, on --state')
      .toEqual([['scope-sweep-busy', '--state']]);
  });

  it('throws on a delegation-adopt without --state, and grants exactly the one prefix (D-8112)', () => {
    expect(() => auditExecWhitelist(withCcd([['delegation-adopt']])))
      .toThrow(/only grantable with '--state'/);
    expect(() => auditExecWhitelist(withCcd([['delegation-adopt', '--on']])))
      .toThrow(/only grantable with '--state'/);
    expect(() => auditExecWhitelist(withCcd([['delegation-adopt', '--state']]))).not.toThrow();
    expect(EXEC_WHITELIST.ccd.filter((p) => p[0] === 'delegation-adopt'), 'one delegation-adopt grant, on --state')
      .toEqual([['delegation-adopt', '--state']]);
  });

  it('throws on a pool-answer without --session, and grants exactly the one prefix (Overlord W1 pool set)', () => {
    expect(() => auditExecWhitelist(withCcd([['pool-answer']])))
      .toThrow(/only grantable with '--session'/);
    expect(() => auditExecWhitelist(withCcd([['pool-answer', '--all']])))
      .toThrow(/only grantable with '--session'/);
    expect(() => auditExecWhitelist(withCcd([['pool-answer', '--session']]))).not.toThrow();
    expect(EXEC_WHITELIST.ccd.filter((p) => p[0] === 'pool-answer'), 'one pool-answer grant, on --session')
      .toEqual([['pool-answer', '--session']]);
  });

  it('throws on a keep-awake without --session, and grants exactly the one prefix (Overlord W1 ccd arms)', () => {
    expect(() => auditExecWhitelist(withCcd([['keep-awake']])))
      .toThrow(/only grantable with '--session'/);
    expect(() => auditExecWhitelist(withCcd([['keep-awake', '--state']])))
      .toThrow(/only grantable with '--session'/);
    expect(() => auditExecWhitelist(withCcd([['keep-awake', '--session']]))).not.toThrow();
    expect(EXEC_WHITELIST.ccd.filter((p) => p[0] === 'keep-awake'), 'one keep-awake grant, on --session')
      .toEqual([['keep-awake', '--session']]);
  });

  it('throws on a ws-shed-deps without --session, and grants exactly the one prefix (D-7278)', () => {
    expect(() => auditExecWhitelist(withCcd([['ws-shed-deps']])))
      .toThrow(/only grantable with '--session'/);
    expect(() => auditExecWhitelist(withCcd([['ws-shed-deps', '--class']])))
      .toThrow(/only grantable with '--session'/);
    expect(() => auditExecWhitelist(withCcd([['ws-shed-deps', '--session']]))).not.toThrow();
    expect(EXEC_WHITELIST.ccd.filter((p) => p[0] === 'ws-shed-deps'), 'one ws-shed-deps grant, on --session')
      .toEqual([['ws-shed-deps', '--session']]);
  });

  it('W5-G2: throws on a ws-lease-mark without --lease, and grants exactly the one prefix (delegation broker wave 5)', () => {
    expect(() => auditExecWhitelist(withCcd([['ws-lease-mark']]))).toThrow();
    expect(() => auditExecWhitelist(withCcd([['ws-lease-mark', '--generation']]))).toThrow();
    expect(() => auditExecWhitelist(withCcd([['ws-lease-mark', '--lease']]))).not.toThrow();
    expect(REQUIRED_VERB_FLAG['ws-lease-mark']).toBe('--lease');
    expect(EXEC_WHITELIST.ccd.filter((p) => p[0] === 'ws-lease-mark'), 'one ws-lease-mark grant, on --lease')
      .toEqual([['ws-lease-mark', '--lease']]);
  });

  it('W5-G11: throws on a ws-lease-audit without --lease, and grants exactly the one prefix (delegation broker wave 5)', () => {
    expect(() => auditExecWhitelist(withCcd([['ws-lease-audit']]))).toThrow();
    expect(() => auditExecWhitelist(withCcd([['ws-lease-audit', '--generation']]))).toThrow();
    expect(() => auditExecWhitelist(withCcd([['ws-lease-audit', '--lease']]))).not.toThrow();
    expect(REQUIRED_VERB_FLAG['ws-lease-audit']).toBe('--lease');
    expect(EXEC_WHITELIST.ccd.filter((p) => p[0] === 'ws-lease-audit'), 'one ws-lease-audit grant, on --lease')
      .toEqual([['ws-lease-audit', '--lease']]);
  });

  it('throws on a ws-orphan with no confirmation token, and grants the audit modes without one (D-6630)', () => {
    expect(() => auditExecWhitelist(withCcd([['ws-orphan']])))
      .toThrow(/only grantable with '--expect'/);
    expect(() => auditExecWhitelist(withCcd([['ws-orphan', '--tree-hex']])))
      .toThrow(/only grantable with '--expect'/);
    expect(() => auditExecWhitelist(withCcd([['ws-orphan', '--expect']]))).not.toThrow();
    expect(() => auditExecWhitelist(withCcd([['ws-audit', '--orphans'], ['ws-audit', '--orphan-hex']]))).not.toThrow();
    expect(EXEC_WHITELIST.ccd.filter((p) => p[0] === 'ws-orphan'), 'one ws-orphan grant, on its token').toEqual([['ws-orphan', '--expect']]);
  });

  // NAMED WORKSPACES S9: `ws-title` is enrolled for its ARGUMENT SURFACE (`route`'s reason), so the audit refuses the bare
  // verb, the wrong flag and the flag out of place, over a CONSTRUCTED table.
  it('throws on a ws-title with no --session, the wrong flag, or the flag out of place (named workspaces S9)', () => {
    expect(() => auditExecWhitelist(withCcd([['ws-title']]))).toThrow(/only grantable with '--session'/);
    expect(() => auditExecWhitelist(withCcd([['ws-title', '--title']]))).toThrow(/only grantable with '--session'/);
    expect(() => auditExecWhitelist(withCcd([['ws-title', '--clear', '--session']]))).toThrow(/only grantable with '--session'/);
    expect(() => auditExecWhitelist(withCcd([['ws-title', '--session']]))).not.toThrow();
  });

  // ADD A PROJECT (add-project spec 2026-11-04 §4): `project-add` is enrolled for its ARGUMENT SURFACE, so the audit
  // refuses the bare verb, the wrong flag and the flag out of place, over a CONSTRUCTED table.
  it('throws on a project-add with no --name, the wrong flag, or the flag out of place (add-project)', () => {
    expect(() => auditExecWhitelist(withCcd([['project-add']]))).toThrow(/only grantable with '--name'/);
    expect(() => auditExecWhitelist(withCcd([['project-add', '--url']]))).toThrow(/only grantable with '--name'/);
    expect(() => auditExecWhitelist(withCcd([['project-add', '--empty', '--name']]))).toThrow(/only grantable with '--name'/);
    expect(() => auditExecWhitelist(withCcd([['project-add', '--name']]))).not.toThrow();
    expect(EXEC_WHITELIST.ccd.filter((p) => p[0] === 'project-add'), 'one project-add grant, on --name').toEqual([['project-add', '--name']]);
  });

  // THE SKILL SELF-INSTALL (D-8126): `skill-ensure` is enrolled for its ARGUMENT SURFACE, so the audit refuses the bare verb,
  // the wrong flag and the flag out of place, over a CONSTRUCTED table.
  it('throws on a skill-ensure with no --wrapper, the wrong flag, or the flag out of place (D-8126)', () => {
    expect(() => auditExecWhitelist(withCcd([['skill-ensure']]))).toThrow(/only grantable with '--wrapper'/);
    expect(() => auditExecWhitelist(withCcd([['skill-ensure', '--all']]))).toThrow(/only grantable with '--wrapper'/);
    expect(() => auditExecWhitelist(withCcd([['skill-ensure', 'lane-a', '--wrapper']]))).toThrow(/only grantable with '--wrapper'/);
    expect(() => auditExecWhitelist(withCcd([['skill-ensure', '--wrapper']]))).not.toThrow();
    expect(EXEC_WHITELIST.ccd.filter((p) => p[0] === 'skill-ensure'), 'one skill-ensure grant, on --wrapper').toEqual([['skill-ensure', '--wrapper']]);
  });

  // NATIVE DOCS READER wave 2: the four docs verbs, enrolled for their ARGUMENT SURFACE (`coord-pause`'s reason).
  // Run over CONSTRUCTED tables, so narrowing a shipped docs grant reds here as an assertion naming the verb's own
  // rule, not only as the module-load crash every importer of `whitelist.ts` takes. The flag must be the token
  // IMMEDIATELY after the verb, so a misplaced `--project` is refused like a missing one.
  it('throws on a docs verb with no flag, the wrong flag, or the flag out of place (docs W2)', () => {
    const REFUSED: readonly (readonly [prefix: readonly string[], flag: string])[] = [
      [['docs-index'], '--all'],
      [['docs-index', '--project'], '--all'],
      [['docs-tree'], '--project'],
      [['docs-show', '--all'], '--project'],
      [['docs-fetch'], '--project'],
      [['docs-log'], '--project'],
      [['docs-where'], '--project'],
      [['docs-where', '--section'], '--project'],
      [['docs-show', '--ref', '--project'], '--project'],
    ];
    for (const [prefix, flag] of REFUSED) {
      expect(() => auditExecWhitelist(withCcd([prefix])), prefix.join(' '))
        .toThrow(new RegExp(`only grantable with '${flag}'`));
    }
    const LAWFUL: readonly (readonly string[])[] = [
      ['docs-index', '--all'], ['docs-tree', '--project'], ['docs-show', '--project'], ['docs-fetch', '--project'],
      ['docs-log', '--project'], ['docs-where', '--project'],
    ];
    for (const prefix of LAWFUL) {
      expect(() => auditExecWhitelist(withCcd([prefix])), prefix.join(' ')).not.toThrow();
    }
  });

  it('throws on a ws-reclaim with no confirmation token, the second destructive verb', () => {
    expect(() => auditExecWhitelist(withCcd([['ws-reclaim']])))
      .toThrow(/only grantable with '--expect'/);
    expect(() => auditExecWhitelist(withCcd([['ws-reclaim', '--session']])))
      .toThrow(/only grantable with '--expect'/);
    expect(() => auditExecWhitelist(withCcd([['ws-reclaim', '--expect']]))).not.toThrow();
  });

  it('throws on a coord-pause grant with no --state — the flag is the whole grant', () => {
    // BUILD 4. Unlike `ws-reap`, nothing here is destructive: `--state` is not
    // a confirmation token, it is the verb's ENTIRE argument surface. A
    // one-token grant would permit every positional form `coord-pause` might
    // ever grow — for a route the PWA reaches with no token of any kind.
    expect(() => auditExecWhitelist(withCcd([['coord-pause']])))
      .toThrow(/only grantable with '--state'/);
    expect(() => auditExecWhitelist(withCcd([['coord-pause', '--session']])))
      .toThrow(/only grantable with '--state'/);
    expect(() => auditExecWhitelist(withCcd([['coord-pause', '--state']]))).not.toThrow();
  });

  it('throws on an ungrantable verb at the head of a prefix', () => {
    for (const verb of ['ws-rm', 'ws-gc']) {
      expect(() => auditExecWhitelist(withCcd([[verb]])), verb).toThrow(/ungrantable verb/);
      expect(() => auditExecWhitelist(withCcd([[verb, '--session']])), verb).toThrow(/ungrantable verb/);
    }
  });

  it('throws on an EMPTY prefix — vacuously true, so it grants every subcommand', () => {
    // `[].every(...)` is true, so `isExecAllowed('ccd', ['ws-rm', 'x'])` would
    // answer TRUE with one empty prefix present. Demonstrated, not asserted:
    expect([].every(() => false)).toBe(true);
    expect(() => auditExecWhitelist(withCcd([['start'], []]))).toThrow(/EMPTY prefix/);
  });

  it('throws on a prefix that is not a list of string tokens', () => {
    // A non-array prefix makes `p.every` THROW inside the lookup rather than
    // answer — the destructive-F7 class, one `try/catch` from being a hole.
    expect(() => auditExecWhitelist(withCcd(['ws-reap']))).toThrow(/not a list of string tokens/);
    expect(() => auditExecWhitelist(withCcd([[1, 2]]))).toThrow(/not a list of string tokens/);
  });

  it('a value that is not a prefix list at all is under-permission — loud, not fatal', () => {
    const spy = vi.spyOn(console, 'error').mockImplementation(() => {});
    try {
      expect(() => auditExecWhitelist({ tmux: [], ccd: 'nope' })).not.toThrow();
      expect(String(spy.mock.calls[0]?.[0] ?? '')).toMatch(/is not a list of argv prefixes/);
    } finally {
      spy.mockRestore();
    }
  });

  it('the SHIPPED table survives its own audit, and ws-reap really does carry --expect', () => {
    expect(() => auditExecWhitelist()).not.toThrow();
    const reap = EXEC_WHITELIST.ccd.filter((p) => p[0] === 'ws-reap');
    expect(reap.length, 'exactly one ws-reap grant').toBe(1);
    expect(reap[0]).toEqual(['ws-reap', '--expect']);
    expect(EXEC_WHITELIST.ccd.map((p) => p[0])).not.toContain('ws-rm');
    expect(EXEC_WHITELIST.ccd.map((p) => p[0])).not.toContain('ws-gc');
    expect(EXEC_WHITELIST.ccd.every((p) => p.length > 0)).toBe(true);
  });

  it('a token-free reap is refused by the lookup, not merely by the audit', () => {
    // The behavioural end of the same invariant, stated here as well as in
    // exec.test.ts and whitelist-noghosts.test.ts, because the verifier's
    // finding was precisely that deleting those two files re-opened it.
    expect(isExecAllowed('ccd', ['ws-reap', '--session', 'demo-quiet-basin'])).toBe(false);
    expect(isExecAllowed('ccd', ['ws-reap'])).toBe(false);
    expect(isExecAllowed('ccd', ['ws-reap', '--expect', 'a'.repeat(64), '--session', 'x'])).toBe(true);
  });
});

// VERIFY ROUND 2, P2 — the auditor must consult EXACTLY what the lookup
// consults. It did not: `Object.keys` is own-ENUMERABLE, `Object.hasOwn` is
// own-enumerable-OR-NOT, and one `Object.defineProperty(..., { enumerable:
// false })` granted `gh pr merge` with all three non-test mechanisms silent.
describe('the audit and the lookup ask the same question', () => {
  it('a NON-ENUMERABLE own key is a grant, and the audit sees it', () => {
    const sneaky: Record<string, unknown> = { tmux: [], ccd: [] };
    Object.defineProperty(sneaky, 'gh', { value: [['pr', 'merge']], enumerable: false });
    // The exact asymmetry that was exploitable, demonstrated on the fixture:
    expect(Object.keys(sneaky)).toEqual(['tmux', 'ccd']);
    expect(Object.hasOwn(sneaky, 'gh')).toBe(true);
    expect(() => auditExecWhitelist(sneaky)).toThrow(/forbidden command: gh/);
  });

  it('a non-enumerable UNDECLARED key is caught too, not just a forbidden one', () => {
    const sneaky: Record<string, unknown> = { tmux: [], ccd: [] };
    Object.defineProperty(sneaky, 'jq', { value: [['.']], enumerable: false });
    expect(() => auditExecWhitelist(sneaky)).toThrow(/Undeclared grant\(s\): jq/);
  });

  it('a SYMBOL-keyed grant lands in the drift branch instead of vanishing', () => {
    const sneaky: Record<PropertyKey, unknown> = { tmux: [], ccd: [] };
    sneaky[Symbol('gh')] = [['pr', 'merge']];
    expect(() => auditExecWhitelist(sneaky as Record<string, unknown>))
      .toThrow(/Undeclared grant\(s\): Symbol\(gh\)/);
  });

  // ROUND 3, P3 — SAID PLAINLY: the second half of the round-2 P2 fix, the
  // `GRANTABLE_COMMANDS.includes(cmd)` line in `isExecAllowed`, IS NOT PINNED
  // AND CANNOT BE. The round-2 report offered one measurement for "two changes
  // so both ask the same question", and that measurement (a non-enumerable key
  // planted on a FIXTURE, 11/11 -> 10 of 11 files failing) is produced entirely
  // by the auditor's `Reflect.ownKeys` change above. Measured in round 3:
  // delete the lookup's declared-set line and the agent suite is 191 passed /
  // 12 files, `tsc --noEmit -p agent` clean, and server/test/
  // whitelist-subset.test.ts 39/39. Nothing anywhere fails.
  //
  // That is a property of the design, not a gap someone can close. A
  // distinguishing input needs an OWN key of EXEC_WHITELIST that is not in
  // GRANTABLE_COMMANDS, and the three tests below are exactly the reasons no
  // such state is reachable. So they pin the PREMISE. If any one of them ever
  // fails, the declared-set line stops being redundant and starts being the
  // thing holding the door — which is the moment someone needs to read this.
  //
  // The alternative — giving `isExecAllowed` an injectable table the way
  // `auditExecWhitelist` has one — was considered and REJECTED. Injection into
  // the audit can only cause a false throw; injection into the lookup would
  // create an allow-path that does not exist today. A pin is not worth a
  // bypass primitive in the one function standing between the PWA and `exec`.
  describe('why the lookup\'s declared-set gate has no distinguishing input', () => {
    it('the real table is frozen, so no own key can be planted at runtime', () => {
      expect(Object.isFrozen(EXEC_WHITELIST)).toBe(true);
      expect(() => Object.defineProperty(EXEC_WHITELIST, 'gh', {
        value: [['pr', 'merge']], enumerable: false,
      })).toThrow(TypeError);
      expect(isExecAllowed('gh', ['pr', 'merge', '1'])).toBe(false);
    });

    it('its own-key set — enumerable or NOT, strings and symbols — IS the declared set', () => {
      // `Reflect.ownKeys`, not `Object.keys`: own-enumerable-only is the exact
      // blind spot the round-2 auditor fix existed to remove, and asserting the
      // premise with the blind mechanism would reintroduce it here.
      expect(Reflect.ownKeys(EXEC_WHITELIST).map(String).sort())
        .toEqual([...GRANTABLE_COMMANDS].sort());
    });

    it('and a key outside that set cannot survive module load anyway', () => {
      // The audit runs at import and refuses to boot, so even a source edit
      // planting a non-enumerable key above the freeze never reaches the
      // lookup. Asserted on a fixture because the real one would take the
      // process down with it.
      const planted: Record<string, unknown> = { tmux: [], ccd: [] };
      Object.defineProperty(planted, 'gh', { value: [['pr', 'merge']], enumerable: false });
      expect(() => auditExecWhitelist(planted)).toThrow(/forbidden command: gh/);
      // ...and the asymmetry the declared-set gate answers, shown on that same
      // fixture: `hasOwn` alone says yes to the planted key, the declared set
      // says no. This is a DEMONSTRATION of the reasoning, not a pin of the
      // shipped line — the shipped line is never reached with such a table.
      expect(Object.hasOwn(planted, 'gh')).toBe(true);
      expect((GRANTABLE_COMMANDS as readonly string[]).includes('gh')).toBe(false);
    });
  });
});

describe('the key set and the forbidden set, asserted as values', () => {
  it('EXEC_WHITELIST has exactly the two declared keys — position-independent', () => {
    expect(Object.keys(EXEC_WHITELIST).sort()).toEqual(['ccd', 'tmux']);
    expect([...EXEC_COMMANDS].sort()).toEqual(['ccd', 'tmux']);
    expect([...GRANTABLE_COMMANDS].sort()).toEqual(['ccd', 'tmux']);
  });

  it('gh is in FORBIDDEN_COMMANDS, alongside every shell-equivalent escape', () => {
    for (const cmd of ['gh', 'hub', 'git', 'bash', 'sh', 'env', 'node', 'ssh', 'curl', 'sudo', 'docker']) {
      expect(FORBIDDEN_COMMANDS as readonly string[], `${cmd} must stay forbidden`).toContain(cmd);
    }
  });

  it('every forbidden command is refused by isExecAllowed, with any argv', () => {
    for (const cmd of FORBIDDEN_COMMANDS) {
      expect(isExecAllowed(cmd, []), cmd).toBe(false);
      expect(isExecAllowed(cmd, ['pr', 'merge', '1']), cmd).toBe(false);
      expect(isExecAllowed(cmd, ['-c', 'echo hi']), cmd).toBe(false);
    }
  });

  it('the exported list is frozen — "exported for reading" holds at runtime too', () => {
    // Exporting it is what lets a different package assert its keys. Freezing
    // is what stops an `as any` reaching in and widening it in place; the type
    // alone cannot, exactly as the CcdArgv brand alone could not stop
    // `Object.assign` onto a minted argv (13S-F1).
    expect(Object.isFrozen(EXEC_WHITELIST)).toBe(true);
    expect(Object.isFrozen(EXEC_WHITELIST.ccd)).toBe(true);
    expect(Object.isFrozen(EXEC_WHITELIST.tmux)).toBe(true);
    expect(Object.isFrozen(EXEC_WHITELIST.ccd[0])).toBe(true);
    const loose = EXEC_WHITELIST as unknown as Record<string, string[][]>;
    expect(() => { loose['gh'] = [['pr', 'merge']]; }).toThrow(TypeError);
    expect(() => { loose['ccd']!.push(['ws-rm']); }).toThrow(TypeError);
    expect(Object.keys(EXEC_WHITELIST).sort()).toEqual(['ccd', 'tmux']);
    expect(isExecAllowed('gh', ['pr', 'merge', '1'])).toBe(false);
    expect(isExecAllowed('ccd', ['ws-rm', 'x'])).toBe(false);
  });
});

// The prototype-name refusal (gates finding 6 / destructive F7) is pinned by
// `whitelist-prototype.test.ts`, not here. One assertion stays, because it is
// about THIS file's subject: the audit's key set and the lookup's `hasOwn`
// guard have to agree that a prototype name is not a declared key.
describe('the declared key set and the lookup guard agree', () => {
  it('a prototype name is not an own key, so it can never be a grant', () => {
    expect(Object.hasOwn(EXEC_WHITELIST, 'constructor')).toBe(false);
    expect(Object.hasOwn(EXEC_WHITELIST, '__proto__')).toBe(false);
    expect(Object.keys(EXEC_WHITELIST)).not.toContain('constructor');
    expect(() => auditExecWhitelist({ tmux: [], ccd: [], constructor: [[]] }))
      .toThrow(/drifted from EXEC_COMMANDS/);
  });
});
