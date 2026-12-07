// ccd owns worktree lifecycle beside the tmux and systemd lifecycle it already
// owns. These tests source ccd under an isolated HOME, exactly as
// ccd-limits.test.ts does, so nothing here can touch the real registry.
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { execFileSync, spawnSync } from 'node:child_process';
import { spawnSyncGroup } from './spawnGroup.js';
import path from 'node:path';
import fs from 'node:fs';
import { makeCcdHarness, ghContainedEnv, CCD, WS_ADD, SCAN_LOOKBACK_LINES, seedAccountsSh, plantPoolEpoch, type CcdHarness } from './ccdWsHelpers.js';
import { asManagerCalls, itLinux } from './platformFixtures.js'; import { POOLED_TEST_ROSTER, POOL_BY_ID } from './fixtures/poolRule.js';

let h: CcdHarness;
let home: string;

// Thin aliases so the assertions below read as they always did.
const sh = (s: string, env: NodeJS.ProcessEnv = {}): string => h.sh(s, env);
const reg = (id: string, field: string): string | null => h.reg(id, field);
// THROUGH THE NORMALIZER, so an assertion written in systemd's vocabulary
// reads the same intent on either platform — see `asManagerCalls` for which
// verbs are translatable and which are deliberately not.
const calls = (): string[] => asManagerCalls(h.calls());
const makeRepo = (name: string): string => h.makeRepo(name);

beforeEach(() => { h = makeCcdHarness('ccrc-ccd-ws-'); home = h.home; });
afterEach(() => { h.cleanup(); });

describe('test isolation', () => {
  // The harness overrides HOME and nothing else, so HOME is the ONLY isolation
  // boundary there is (plan: "Never write to the real ~/.cc-sessions from a
  // test... all registry paths derive from it"). An inherited PROJECTS_ROOT or
  // WORKTREES_ROOT would point cmd_ws_rm's `git worktree remove` and
  // `git branch -d` at REAL repositories from a unit test. REG and WRAPPER_DIR
  // already take no override; these two must not either.
  it('derives the project and worktree roots from HOME alone', () => {
    const out = sh('echo "$PROJECTS_ROOT"; echo "$WORKTREES_ROOT"',
      { PROJECTS_ROOT: '/data/projects', WORKTREES_ROOT: '/data/worktrees' });
    expect(out.split('\n')).toEqual([
      path.join(home, 'projects'),
      path.join(home, 'worktrees'),
    ]);
  });
});

describe('home is explicit at creation', () => {
  it('writes home when cmd_start registers a new session', () => {
    fs.mkdirSync(path.join(home, 'projects', 'demo'), { recursive: true });
    // _spawn needs tmux; register only, then assert the field.
    sh(`_reg_set claude-a-demo wrapper claude-a
        _reg_set claude-a-demo project demo
        _ws_seed_home claude-a-demo claude-a`);
    expect(reg('claude-a-demo', 'home')).toBe('claude-a');
  });

  it('does not overwrite a home that was already chosen', () => {
    sh(`_reg_set claude-a-demo home claude-b
        _ws_seed_home claude-a-demo claude-a`);
    expect(reg('claude-a-demo', 'home')).toBe('claude-b');
  });
});

describe('slug rules', () => {
  const ok = (s: string): boolean =>
    sh(`_ws_slug_valid '${s}' && echo yes || echo no`) === 'yes';

  it('accepts lowercase alphanumeric and hyphens', () => {
    expect(ok('quiet-mesa')).toBe(true);
    expect(ok('a1')).toBe(true);
  });

  it('rejects dots, because tmux -t reads session:window.pane', () => {
    expect(ok('quiet.mesa')).toBe(false);
  });

  it('rejects slashes, because systemd instance names escape them', () => {
    expect(ok('feat/thing')).toBe(false);
  });

  it('rejects a leading hyphen, uppercase, and over-length', () => {
    expect(ok('-mesa')).toBe(false);
    expect(ok('Quiet-Mesa')).toBe(false);
    expect(ok('a'.repeat(32))).toBe(false);
  });

  it('generates a slug that is itself valid', () => {
    makeRepo('demo'); const slug = sh(`_ws_slug_new demo`);   // a repo: it asks git too, and no repo is `unmeasurable`
    expect(sh(`_ws_slug_valid '${slug}' && echo yes || echo no`)).toBe('yes');
  });

  it('never collides with an existing registry entry', () => {
    // Pin the generator to one candidate, then occupy it.
    makeRepo('demo'); fs.writeFileSync(path.join(home, '.cc-sessions', 'demo-quiet-mesa.uuid'), 'x');   // free in git: the REGISTRY refuses
    const slug = sh(`CCD_WS_SLUG=quiet-mesa _ws_slug_new demo || echo EXHAUSTED`);
    expect(slug).toBe('EXHAUSTED');
  });

  it('honours CCD_WS_SLUG when the name is free', () => {
    makeRepo('demo'); expect(sh(`CCD_WS_SLUG=quiet-mesa _ws_slug_new demo`)).toBe('quiet-mesa');   // free in git too
  });

  it('rejects an invalid CCD_WS_SLUG rather than passing it through', () => {
    makeRepo('demo'); expect(sh(`CCD_WS_SLUG=quiet.mesa _ws_slug_new demo || echo REJECTED`)).toBe('REJECTED');   // VALIDITY refuses
    expect(sh(`CCD_WS_SLUG=feat/thing _ws_slug_new demo || echo REJECTED`)).toBe('REJECTED');
  });
});

// Round-3 verification P1. `_reg_purge` removes `.archived` and `.reaping` LAST
// (round-2 P4, so `reaping` can never outlive `archived`), which makes both of
// them outlive `.uuid` BY CONSTRUCTION. `_ws_slug_free` used to ask only about
// `.uuid`, so a SIGKILL or an OOM in that window freed the slug while leaving
// the state markers, and the next workspace to draw the slug inherited them:
// `ws-archive` answering `already archived` at exit 0, the reap archived gate
// passing on a workspace nobody archived, and — with `.reaping` — the reap
// resume fork, which does not check the token and does not re-run the merged-PR
// proof. The property is not "the two markers are noticed": it is that a
// PARTIALLY-PURGED ID IS NEVER REUSED AS A CLEAN ONE, wherever the interruption
// landed. So the residue is constructed directly, at every interruption point
// the purge has.
describe('a partially purged registry never frees the slug', () => {
  // Every field `_reg_set`/`_reg_get` names in ccd today. The purge's own
  // comment keeps this list; it is repeated here so the fixture is a full
  // registry entry rather than a plausible subset.
  const FIELDS = ['archived', 'archivedreason', 'archivemanifest', 'base', 'branch',
    'compactnote', 'compactskip', 'generation', 'home', 'hookstate.json', 'lastcompact', 'lastswap',
    'pool', 'prnumber', 'project', 'reaping', 'setup', 'started', 'turn.json', 'uuid', 'workdir', 'workspace', 'wrapper'];
  /** One DOT-LEADING private compaction family, so the fixture is a full
   *  POST-D-2605 row rather than the dot-free half of one. `_ws_slug_free` now
   *  refuses on these too, and `_reg_purge` takes them in a second loop the
   *  dot-free one cannot see — so leaving them out would make the terminal
   *  FREE prove less than it claims. */
  const PRIVATE = '.demo-quiet-mesa.compactset.999.compact-1-999-1-2.stage';

  const seedFullEntry = (): string => {
    const regdir = path.join(home, '.cc-sessions');
    for (const f of fs.readdirSync(regdir)) {
      fs.rmSync(path.join(regdir, f), { recursive: true, force: true });
    }
    for (const f of FIELDS) {
      // `generation` has a BYTE GRAMMAR the rest do not; a row seeded with `x`
      // there is a present-INVALID generation, which is a different subject.
      fs.writeFileSync(path.join(regdir, `demo-quiet-mesa.${f}`),
        f === 'generation' ? '0189abcd-1234-5678-9abc-0123456789ab' : 'x\n');
    }
    fs.writeFileSync(path.join(regdir, PRIVATE), '');
    return regdir;
  };

  /** THE BUDGET BOUND, MEASURED RATHER THAN COUNTED BY HAND (D-2605).
   *
   *  The shipped bound was the literal `FIELDS.length + 2`, which held exactly
   *  two budget steps of headroom past the purge's last unlink. Task 9 adds
   *  three more `rm` calls inside the function's own body — the stable lock's
   *  init source and its open alias, and the explicit generation unlink after
   *  the archived/reaping tail — plus the dot-leading private-family loop, so
   *  a hand-kept literal is now a number that drifts every time the protocol
   *  gains a step. Measured on the shipped tree at the time of writing: 21 rm
   *  calls before this task, 24 after, against a bound of 23 — i.e. the
   *  literal had already gone BELOW the real count, and the only reason the
   *  terminal FREE stayed reachable was that the old fixture seeded no
   *  `generation` for the 24th `rm` to take.
   *
   *  So the bound is re-derived HERE, by replaying one unbudgeted purge under
   *  a COUNTING shadow of the same shape. A guessed bound makes the assertion
   *  pass while proving nothing, which is the failure `:164-166`'s own comment
   *  exists to prevent. */
  const measureRmCalls = (): number => {
    seedFullEntry();
    const out = sh(
      `RMCALLS=0
       rm() { RMCALLS=$(( RMCALLS + 1 )); command rm "$@"; }
       _reg_purge demo-quiet-mesa
       unset -f rm
       echo "$RMCALLS"`);
    const n = Number(out.trim().split('\n').pop());
    expect(Number.isInteger(n) && n > 0, `the rm count did not measure: ${out}`).toBe(true);
    return n;
  };

  it('holds at EVERY interruption point of _reg_purge, not just the disclosed one', () => {
    // A SIGKILL is modelled where it actually bites: the unlink. `rm` is
    // shadowed by a function with a budget, so run k performs the first k
    // unlinks of the purge and no more — which is exactly the on-disk residue a
    // kill after k unlinks leaves. k runs past the purge's last unlink so the
    // terminal state (nothing left, slug genuinely free) is covered too, and
    // the assertion is keyed off the MEASURED residue rather than off a
    // hardcoded expectation of which field goes when.
    // TWO STEPS OF HEADROOM PAST THE MEASURED LAST UNLINK, which is what the
    // shipped `FIELDS.length + 2` bought and what makes the terminal FREE
    // reachable at all.
    const RM_CALLS = measureRmCalls();
    // THE COST RATCHET (r3 B-M5), and it has to be a LITERAL. The first form of
    // this control asserted `verdicts.length === LAST + 1`, which is
    // TAUTOLOGICAL — `LAST` is derived from this same measurement, so both
    // sides move together and a mutant adding one `rm` to `_reg_purge` stayed
    // GREEN (measured). The number that can actually change is the purge's own
    // unlink count, so that is the one pinned: 29 today, which makes this `it`
    // run 33 real `sh()` invocations, each taking the row's stable lock — one
    // for `measureRmCalls` plus the loop's `RM_CALLS + 3`, measured by counting
    // this file's own `sh` alias for one run of this `it`, not derived.
    // IT WAS 25 UNTIL `_reg_purge` GAINED `_usage_purge "$id"` (ccd/ccd), whose
    // two unconditional `rm -f` — the usage sidecar `$REG/usage/<id>.json` and
    // its `.<id>.*.tmp` partials — take the count 25 → 27; they run mid-purge,
    // between the `hookstate.json`/`turn.json` unlinks (the stall watch's `turn.json` made it 27 → 28, the delegation join record's tail unlink after `generation` 28 → 29, and Kit W2 PR B's live settings file `$REG/kit/run/<id>.settings.json`, beside `turn.json`, 29 → 30, and Kit W3's instructions copy `$REG/kit/run/<id>.instructions.md` beside it, 30 → 31, and Kit W4's launch credential value `$REG/kit/cred/<id>` beside that, 31 → 32) and the `reaping`/`archived` tail, so
    // this is a claim about the TOTAL and not about which unlink goes last. The
    // function's third `rm`, `-rf` of `$REG/usage/<id>.agents`, stands behind a
    // `[[ -d ]]` no fixture here satisfies, so it does not count today and WILL
    // when one seeds that directory. When this reds, the protocol gained or
    // lost an unlink: update the literal AND re-read this fixture's cost,
    // because it is the thing that pushed the test past vitest's 20 s default
    // and made it a load flake.
    expect(RM_CALLS, 'the purge`s unlink count moved — this `it`s cost moved with it').toBe(32);
    const LAST = RM_CALLS + 2;
    const verdicts: string[] = [];
    for (let k = 0; k <= LAST; k++) {
      seedFullEntry();
      const out = sh(
        `rm() { if (( RMBUDGET-- > 0 )); then command rm "$@"; fi; }
         RMBUDGET=${k}
         _reg_purge demo-quiet-mesa
         unset -f rm
         _ws_slug_free demo quiet-mesa && echo FREE || echo TAKEN
         _ws_slug_residue demo quiet-mesa`);
      const [verdict, residue] = [out.split('\n')[0], out.split('\n').slice(1).join('\n')];
      verdicts.push(`${k}:${verdict}`);
      if (residue === '') {
        expect(verdict, `k=${k}: the registry is empty, so the slug IS free`).toBe('FREE');
      } else {
        expect(verdict, `k=${k}: registry still holds {${residue}}`).toBe('TAKEN');
      }
    }
    // The enumeration only means something if it reached both ends: at least
    // one interruption that left residue, and the completed purge.
    expect(verdicts.filter((v) => v.endsWith('TAKEN')).length,
      'the budget never actually interrupted anything').toBeGreaterThan(0);
    // SPELLED AS THE SAME EXPRESSION as the loop bound, so the two cannot drift.
    expect(verdicts[verdicts.length - 1],
      'the purge never ran to completion, so FREE was never proved reachable')
      .toBe(`${LAST}:FREE`);
    // AND THE LOOP REALLY RAN ITS WHOLE BOUND. This one IS relative to `LAST`
    // on purpose and covers the other failure: a `break` or an early `return`
    // inside the loop, which the ratchet above cannot see.
    expect(verdicts.length, 'the loop ran its whole derived bound').toBe(LAST + 1);
  }, 60_000);

  it('refuses ws-add on the residue the purge is documented to leave', () => {
    // The one-field residue fix3-ccd.md disclosed and called harmless: an empty
    // `<id>.archived` and nothing else. Pre-fix ws-add built a workspace on it.
    makeRepo('demo');
    fs.writeFileSync(path.join(home, '.cc-sessions', 'demo-quiet-mesa.archived'), '');

    // The operator path: `ccd ws-add <project> <slug>`, i.e. the slug given
    // positionally, which is the arm that reports WHY it refused.
    const out = sh(`${WS_ADD} ( cmd_ws_add demo quiet-mesa ) 2>&1 || echo REFUSED`);

    expect(out, 'the refusal happened').toContain('REFUSED');
    expect(out, 'and it names the files holding the slug, which is the reclaim step')
      .toContain('slug in use: quiet-mesa');
    // RETARGETED (D-2605). The `$REG/<id>.{…}` brace template is gone: it
    // could not express the dot-LEADING private compaction families
    // `_ws_slug_free` now also refuses on, so every path it printed for one
    // would not exist. Both halves of what the line bought are kept — the root
    // is named once, and the basename is named in full.
    expect(out, 'the root is named once').toContain(path.join(home, '.cc-sessions'));
    expect(out, 'and the basename in full').toContain('demo-quiet-mesa.archived');
    // Nothing was created: no worktree, no branch, no registry entry.
    expect(fs.existsSync(path.join(home, 'worktrees', 'demo', 'quiet-mesa'))).toBe(false);
    expect(reg('demo-quiet-mesa', 'uuid'), 'no new session inherited the marker').toBeNull();
    expect(sh(`git -C "$HOME/projects/demo" branch --format='%(refname:short)'`))
      .not.toContain('ws/quiet-mesa');
  });

  it('keeps the generator off a residue slug as well as the explicit one', () => {
    makeRepo('demo'); fs.writeFileSync(path.join(home, '.cc-sessions', 'demo-quiet-mesa.reaping'), 'clips\n');   // the residue refuses
    expect(sh(`CCD_WS_SLUG=quiet-mesa _ws_slug_new demo || echo EXHAUSTED`)).toBe('EXHAUSTED');
  });

  it('does not let ANOTHER session id wedge this slug', () => {
    // `_reg_purge`'s hazard in the mirror: `demo-quiet-mesa.x-y.uuid` is the id
    // `demo-quiet-mesa.x-y` (project `demo-quiet-mesa.x`, slug `y`) — legal,
    // because project DIRECTORY names may hold dots. A prefix match would read
    // it as a field of `demo-quiet-mesa` and refuse slug `quiet-mesa` in
    // project `demo` for ever. The two-dot skip is what stops that.
    fs.writeFileSync(path.join(home, '.cc-sessions', 'demo-quiet-mesa.x-y.uuid'), 'x');
    fs.writeFileSync(path.join(home, '.cc-sessions', 'demo-quiet-mesa.x-y.archived'), '');
    expect(sh(`_ws_slug_free demo quiet-mesa && echo FREE || echo TAKEN`)).toBe('FREE');
    expect(sh(`_ws_slug_residue demo quiet-mesa`)).toBe('');
  });

  // ── D-2605: the dot-LEADING private compaction families ────────────────
  // `_ws_slug_free` globbed `"$REG/$id".*` — id, then a dot — and was
  // therefore structurally blind to every `.<id>.…` name the compaction
  // lifecycle creates. A slug handed back while one of those is present is a
  // slug re-handed with a stranger's claim on it.
  it('refuses a slug still holding a dot-leading private compaction family — for THAT id only', () => {
    const REG = path.join(home, '.cc-sessions');
    fs.writeFileSync(path.join(REG, '.demo-quiet-mesa.compactions.lock-open.1.2.3'), '');
    // A SECOND LIVE ID sharing the prefix. THE COMMENT THAT STOOD HERE claimed
    // this pair measured the nested-id hazard, and MEASURED it does not: with
    // `demo-quiet-mesa-b.uuid` present, `quiet-mesa-b` is TAKEN by the DOT-FREE
    // loop's own `.uuid` test, which returns before the dot-leading loop is
    // entered at all — the verdict is byte-identical with the `.<id>.` anchor
    // and without it. (Control, measured: delete that `.uuid` and the ORIGINAL
    // answers FREE.) It is kept because it is a real property of the pair —
    // a live neighbour holds its own slug — and the anchoring is measured
    // below, where only the dot-leading loop can answer.
    fs.writeFileSync(path.join(REG, 'demo-quiet-mesa-b.uuid'), 'x');
    expect(sh('_ws_slug_free demo quiet-mesa && echo FREE || echo TAKEN'),
      'the dot-leading family holds the slug').toBe('TAKEN');
    expect(sh('_ws_slug_free demo quiet-mesa-b && echo FREE || echo TAKEN'),
      'a live neighbour holds its own slug — by its .uuid, not by this family').toBe('TAKEN');
    expect(sh('_ws_slug_free demo quiet-lake && echo FREE || echo TAKEN'),
      'and an unrelated slug is free').toBe('FREE');
    // EVERY REASON `_ws_slug_free` CAN REFUSE IS A REASON `_ws_slug_residue`
    // CAN NAME. The two are pinned as a PAIR, so reverting either alone reds.
    expect(sh('_ws_slug_residue demo quiet-mesa'))
      .toBe('.demo-quiet-mesa.compactions.lock-open.1.2.3');
  });

  it('…and the anchoring is measured in the direction only the dot-leading loop can answer', () => {
    // THE LEG THE ANCHOR ACTUALLY NEEDS, and it is the mirror of the one above:
    // the residue is planted under the LONGER id and NEITHER id gets a dot-free
    // field, so the dot-free loop cannot answer for either and only the
    // `.<id>.` strip decides. On the shipped exact anchor `quiet-mesa` is FREE
    // with empty residue; with the anchor widened to an unanchored
    // `"$REG/.$id"*` glob it reads TAKEN and reports a PHANTOM residue that
    // belongs to another id — `_ws_slug_new` would then skip that slug for
    // ever and `cmd_ws_add` refuse it.
    const REG = path.join(home, '.cc-sessions');
    fs.writeFileSync(path.join(REG, '.demo-quiet-mesa-b.compactions.lock-open.1.2.3'), '');
    expect(sh('_ws_slug_free demo quiet-mesa && echo FREE || echo TAKEN'),
      'a NEIGHBOUR id\'s private family is not this slug\'s residue').toBe('FREE');
    expect(sh('_ws_slug_residue demo quiet-mesa'),
      'and nothing is named for it').toBe('');
    // NON-VACUITY: the file really is there, and it really does hold its OWN
    // slug — so the FREE above is the anchor and not a missing fixture.
    expect(fs.existsSync(path.join(REG, '.demo-quiet-mesa-b.compactions.lock-open.1.2.3'))).toBe(true);
    expect(sh('_ws_slug_free demo quiet-mesa-b && echo FREE || echo TAKEN'),
      'the id it does belong to is held').toBe('TAKEN');
    expect(sh('_ws_slug_residue demo quiet-mesa-b'))
      .toBe('.demo-quiet-mesa-b.compactions.lock-open.1.2.3');
  });

  it('a DOTTED nested id\'s private family does not hold this slug either', () => {
    // The other nested shape, and the one `_reg_purge`'s own header measures:
    // project DIRECTORY names may hold dots, so `demo-quiet-mesa.x-y` is a
    // legal id whose dot-leading families share this id's `.<id>.` prefix
    // exactly. Only the SUFFIX rule — a private family name has no further dot
    // before its own grammar — keeps it out.
    const REG = path.join(home, '.cc-sessions');
    fs.writeFileSync(path.join(REG, '.demo-quiet-mesa.x-y.compactions.lock-open.1.2.3'), '');
    expect(sh('_ws_slug_free demo quiet-mesa && echo FREE || echo TAKEN')).toBe('FREE');
    expect(sh('_ws_slug_residue demo quiet-mesa')).toBe('');
  });

  it('the PERMANENT lock is the sole exclusion: it never holds a slug, and never appears as residue', () => {
    const REG = path.join(home, '.cc-sessions');
    fs.writeFileSync(path.join(REG, '.demo-quiet-mesa.compactions.lock'), '');
    // It spans row generations and safe reuse by design, so its presence
    // proves HISTORY, not a live regime. Gating on it would wedge every
    // ever-purged id for ever — `_reg_purge` mints one even for an id that
    // never existed.
    expect(sh('_ws_slug_free demo quiet-mesa && echo FREE || echo TAKEN')).toBe('FREE');
    expect(sh('_ws_slug_residue demo quiet-mesa')).toBe('');
  });

  it('the ws-add refusal names what it found, and EVERY path it names EXISTS', () => {
    makeRepo('demo');
    const REG = path.join(home, '.cc-sessions');
    fs.writeFileSync(path.join(REG, '.demo-quiet-basin.compactions.lock-open.1.2.3'), '');
    fs.writeFileSync(path.join(REG, 'demo-quiet-basin.archived'), '');
    // A second LIVE id sharing the prefix, so the message cannot be right by
    // naming everything in $REG.
    fs.writeFileSync(path.join(REG, 'demo-quiet-basin-mesa.uuid'), 'x');
    // POSITIONAL, because `--slug` is not a flag `cmd_ws_add` has: its arg
    // loop's catch-all would bind `project` to the literal `--slug`, which
    // `_ws_project_valid` refuses (a leading dash), so the verb would die at its
    // check long before the slug gate and this test would pass for the wrong
    // reason.
    const out = sh(`${WS_ADD} ( cmd_ws_add demo quiet-basin ) 2>&1 || echo REFUSED`);
    expect(out, '(a) it refuses').toContain('REFUSED');
    expect(out).toContain('slug in use: quiet-basin');
    // (b) the exact basename — not an empty brace pair naming no file.
    expect(out).toContain('.demo-quiet-basin.compactions.lock-open.1.2.3');
    expect(out).toContain('demo-quiet-basin.archived');
    expect(out, 'the neighbour id is not named').not.toContain('demo-quiet-basin-mesa.uuid');
    // (c) THE MUTATION-EFFECTIVE PART: parse the message and stat every path
    // it names. This is what the `$REG/<id>.{…}` template could never satisfy
    // for a dot-leading family, and it is why the die had to change alongside
    // the function rather than after it.
    // ANCHORED ON THE EM DASH the message actually uses: a bare `/in (\S+): /`
    // matches "slug in use: " first and captures `use` as the root, which read
    // as a real failure of the assertion rather than of the parse.
    const m = /— in (\S+): (.*)$/m.exec(out);
    expect(m, 'the message roots the list once and then lists basenames').not.toBeNull();
    const root = m![1]!;
    const named = m![2]!.trim().split(', ').filter((x) => x !== '');
    expect(named.length, 'it named something').toBeGreaterThan(0);
    for (const base of named) {
      expect(fs.existsSync(path.join(root, base)), `the message names a path that exists: ${base}`).toBe(true);
    }
  });
});

describe('ws-add', () => {
  it('creates a worktree on a new branch off origin/HEAD', () => {
    makeRepo('demo');
    sh(`${WS_ADD} CCD_WS_SLUG=quiet-mesa cmd_ws_add demo`);
    const wt = path.join(home, 'worktrees', 'demo', 'quiet-mesa');
    expect(fs.existsSync(path.join(wt, 'README.md'))).toBe(true);
    const branch = execFileSync('git', ['-C', wt, 'rev-parse', '--abbrev-ref', 'HEAD'],
      { encoding: 'utf8' }).trim();
    expect(branch).toBe('ws/quiet-mesa');
  });

  it('registers the workspace with every field the wire needs', () => {
    makeRepo('demo');
    sh(`${WS_ADD} CCD_WS_SLUG=quiet-mesa cmd_ws_add demo`);
    expect(reg('demo-quiet-mesa', 'project')).toBe('demo');
    expect(reg('demo-quiet-mesa', 'workspace')).toBe('quiet-mesa');
    expect(reg('demo-quiet-mesa', 'base')).toBe('origin/main');
    expect(reg('demo-quiet-mesa', 'workdir'))
      .toBe(path.join(home, 'worktrees', 'demo', 'quiet-mesa'));
    expect(reg('demo-quiet-mesa', 'home')).not.toBeNull();
    // wrapper and uuid are what _spawn's own guard demands
    // (`[[ -n "$wrapper" && -n "$workdir" && -n "$uuid" ]] || die ...`, ccd:11452).
    // _spawn is stubbed to a no-op under every ws-add test, so that guard never
    // runs here — these two assertions are what would catch a dropped
    // `_reg_set` for either field instead of a silent, worktree-already-created
    // "incomplete registry" death in production. No .cc-limits fixtures exist
    // in this test's HOME, so _ws_least_loaded is deterministic: every wrapper
    // scores 0 and the first of VALID_WRAPPERS (claude) wins.
    expect(reg('demo-quiet-mesa', 'wrapper')).toBe('claude');
    expect(reg('demo-quiet-mesa', 'uuid')).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/);
  });

  const excludeOf = (repo: string): string => {
    const p = path.join(repo, '.git', 'info', 'exclude');
    return fs.existsSync(p) ? fs.readFileSync(p, 'utf8') : '';
  };

  it('excludes .ccrc/ so a draft file can never be committed', () => {
    const main = makeRepo('demo');
    sh(`${WS_ADD} CCD_WS_SLUG=quiet-mesa cmd_ws_add demo`);
    expect(excludeOf(main)).toContain('.ccrc/');
  });

  // D-996/D' (graphify Task 4): the same common-dir exclude also carries the
  // graph store and the sweep's ephemeral corpus filter, so `git worktree
  // remove` collects them WITH the tree instead of wedging ws-rm/ws-reap/ws-gc
  // on an un-ignored directory. Asked from the WORKTREE, not $main, because
  // common-dir sharing across worktrees is the property under test.
  it('ws-add excludes graphify-out/ and .graphifyignore beside .ccrc/', () => {
    const main = makeRepo('demo');
    sh(`${WS_ADD} CCD_WS_SLUG=quiet-mesa cmd_ws_add demo`);
    const excl = excludeOf(main);
    for (const line of ['.ccrc/', 'graphify-out/', '.graphifyignore']) expect(excl).toContain(line);
    const wt = path.join(home, 'worktrees', 'demo', 'quiet-mesa');
    // `graphify-out/` is a directory-only pattern: `check-ignore` (no trailing
    // slash on the query) lstats the path to decide whether the pattern can
    // even apply, so the directory has to exist — exactly the state graphify
    // itself leaves a workspace in the first time it runs there.
    fs.mkdirSync(path.join(wt, 'graphify-out'));
    // the gate the sweep uses, asked in the WORKTREE (common-dir sharing is the point):
    expect(() => h.git(wt, 'check-ignore', '-q', 'graphify-out')).not.toThrow();
  });

  // Graph revision 2 (D-7350, spec §6.1): a tree's graphify-out becomes a LINK to its repository's shared graph, and
  // the slash-only line above does not ignore a symlink (`git status` lists it, `git worktree remove` refuses the
  // tree). ws-add writes the no-slash line too, once.
  it('ws-add excludes graphify-out with no slash, so a graphify-out LINK is ignored', () => {
    const main = makeRepo('demo');
    sh(`${WS_ADD} CCD_WS_SLUG=quiet-mesa cmd_ws_add demo`);
    const lines = excludeOf(main).split('\n');
    expect(lines.filter((l) => l === 'graphify-out')).toHaveLength(1);
    const wt = path.join(home, 'worktrees', 'demo', 'quiet-mesa');
    fs.symlinkSync(path.join(home, 'graph-store-current'), path.join(wt, 'graphify-out'));
    expect(() => h.git(wt, 'check-ignore', '-q', 'graphify-out')).not.toThrow();
    expect(h.git(wt, 'status', '--porcelain')).toBe('');
  });

  // Measured live on the fleet: a workspace whose `node_modules` is a SYMLINK
  // to a shared cache (an operator's way to skip a fresh `npm install` per
  // workspace) left `ws-rm` permanently refusing with `dirty-tree`, because a
  // directory-only gitignore pattern (`node_modules/`, trailing slash) does
  // not match a symlink even when it points at a directory — git's own
  // documented rule for that pattern shape. `ws-add`'s lines for this pair
  // carry NO trailing slash for exactly that reason, so this is the case the
  // trailing-slash graphify-out/ test above cannot cover.
  it('ws-add excludes node_modules and cdk.out, including a node_modules SYMLINK', () => {
    const main = makeRepo('demo');
    sh(`${WS_ADD} CCD_WS_SLUG=quiet-mesa cmd_ws_add demo`);
    // EXACT LINES, not `toContain`: the whole mechanism of this fix is the
    // ABSENCE of a trailing slash, and `'node_modules/'.includes('node_modules')`
    // is true — a regression to the directory-only spelling would satisfy a
    // substring assertion while reintroducing the bug in full.
    const lines = excludeOf(main).split('\n');
    for (const line of ['node_modules', 'cdk.out']) expect(lines).toContain(line);
    for (const line of ['node_modules/', 'cdk.out/']) expect(lines).not.toContain(line);
    const wt = path.join(home, 'worktrees', 'demo', 'quiet-mesa');

    // BOTH names get the symlink shape, not just node_modules. A real
    // DIRECTORY is matched by the directory-only spelling too, so exercising
    // `cdk.out` as a plain mkdir pins nothing about the slash — the behaviour
    // would stay green on the regression the two assertions above now catch.
    const cache = path.join(home, 'shared-build-cache');
    fs.mkdirSync(cache);
    for (const name of ['node_modules', 'cdk.out']) {
      fs.symlinkSync(cache, path.join(wt, name), 'dir');
      expect(() => h.git(wt, 'check-ignore', '-q', name)).not.toThrow();
    }
    // The property that actually unblocks ws-rm: git considers the tree clean
    // with the symlinks present, not merely that check-ignore names them.
    expect(h.git(wt, 'status', '--porcelain')).toBe('');
  });

  // ...and the environment does not get to redirect that write. The test above
  // pins the normal path and can only ever pass, because it never runs under a
  // hostile environment: the line it is the control for could be reverted and it
  // would stay green. `$common` is resolved from `--git-common-dir`, which
  // answers with a bare `.git` here (this IS the repo's own checkout), and ccd
  // then WRITES through it — so the two ways a captured `cd` can prepend its own
  // print to that path are the two ways this line silently stops ignoring
  // `.ccrc/` in every worktree of the repo. Both shapes below are red if the
  // resolution goes back to `$(cd "$main" && cd -- "$(git rev-parse
  // --git-common-dir)" && pwd -P)`; the second is red for the `CDPATH=`-prefixed
  // version too, which is why the line asks git instead.
  it('writes the exclude to the project itself when the environment shadows cd', () => {
    // Shape 1: a real repository on CDPATH, so bash's own `cd .git` lands there
    // and prints it. Measured on the unhardened line: `$common` comes back TWO
    // lines, so `mkdir -p` creates a junk directory whose name ends in a newline
    // and `.ccrc/` is written inside that — neither repo's exclude gets the line.
    const decoy = path.join(home, 'cdp');
    execFileSync('git', ['init', '-b', 'main', decoy]);
    const main = makeRepo('demo');
    sh(`${WS_ADD} CCD_WS_SLUG=quiet-mesa cmd_ws_add demo`, { CDPATH: decoy });
    expect(excludeOf(main)).toContain('.ccrc/');
    expect(excludeOf(decoy)).not.toContain('.ccrc/');

    // Shape 2: `cd` itself replaced by an exported shell function that echoes.
    // No assignment on the `cd` line can stop this one — the function is not
    // bash's cd. Second project so the `grep -qxF` short-circuit above cannot
    // make this half pass for free.
    const two = makeRepo('two');
    sh(`${WS_ADD} CCD_WS_SLUG=quiet-mesa cmd_ws_add two`,
      { 'BASH_FUNC_cd%%': '() { builtin cd "$@" && echo "[cd hook] now in $PWD"; }' });
    expect(excludeOf(two)).toContain('.ccrc/');
  });

  it('runs .ccrc/workspace.sh with MAIN and WT set', () => {
    const main = makeRepo('demo');
    fs.mkdirSync(path.join(main, '.ccrc'));
    fs.writeFileSync(path.join(main, '.ccrc', 'workspace.sh'),
      '#!/bin/sh\nprintf "%s\\n%s\\n" "$MAIN" "$WT" > "$WT/setup-ran"\n', { mode: 0o755 });
    sh(`${WS_ADD} CCD_WS_SLUG=quiet-mesa cmd_ws_add demo`);
    const wt = path.join(home, 'worktrees', 'demo', 'quiet-mesa');
    expect(fs.readFileSync(path.join(wt, 'setup-ran'), 'utf8')).toBe(`${main}\n${wt}\n`);
  });

  it('records setup failure without destroying the workspace', () => {
    const main = makeRepo('demo');
    fs.mkdirSync(path.join(main, '.ccrc'));
    fs.writeFileSync(path.join(main, '.ccrc', 'workspace.sh'), '#!/bin/sh\nexit 3\n', { mode: 0o755 });
    sh(`${WS_ADD} CCD_WS_SLUG=quiet-mesa cmd_ws_add demo`);
    expect(reg('demo-quiet-mesa', 'setup')).toBe('failed');
    expect(fs.existsSync(path.join(home, 'worktrees', 'demo', 'quiet-mesa'))).toBe(true);
  });

  it('refuses a project that is not a git repo', () => {
    fs.mkdirSync(path.join(home, 'projects', 'bare'), { recursive: true });
    expect(() => sh(`${WS_ADD} cmd_ws_add bare`)).toThrow();
  });
});

// R-3, wave review: `_reg_purge` unlinks `"$REG/$id".*` for every dot-free
// suffix, and ids are `<project>-<slug>`. Project validation
// (`^[A-Za-z0-9._-]+$`) permits a LEADING DOT, so a project named
// `.prstate-demo` with slug `quiet-basin` mints the id
// `.prstate-demo-quiet-basin` — whose purge glob matches
// `$REG/.prstate-demo-quiet-basin.lock`, the pr-state lock of the UNRELATED
// session `demo-quiet-basin`. Unlinking a lock while another process holds it
// is exactly how two processes come to hold "the lock" on two different
// inodes — the double compare-and-set this branch's lock migration closed.
// A dot-leading project thereby aliases every `$REG/.<name>.<dot-free-suffix>`
// file ccd owns: `.prstate-<id>.lock` (new this wave), `.reap-<id>.lock`,
// `.ws-add-<project>.lock`, and `.tmux-server.lock` (the last three pre-date
// this wave); only the creation sites are fixed here.
describe('a leading-dot project cannot alias ccd\'s own hidden registry files', () => {
  const shFail = (snippet: string): { code: number; stdout: string; stderr: string } => {
    try { return { code: 0, stdout: sh(snippet), stderr: '' }; }
    catch (e) {
      const err = e as { status?: number; stdout?: Buffer; stderr?: Buffer };
      return { code: err.status ?? 1, stdout: String(err.stdout ?? ''), stderr: String(err.stderr ?? '') };
    }
  };

  it('cmd_ws_add refuses a project with a leading dot, and creates no registry row', () => {
    makeRepo('.prstate-demo');
    const r = shFail(`${WS_ADD} cmd_ws_add .prstate-demo quiet-basin`);
    expect(r.code).not.toBe(0);
    expect(r.stderr).toContain('invalid project');
    expect(r.stderr).toContain('.prstate-demo');
    // The aliasing consequence, prevented at the root: no row for the
    // dot-leading id exists to alias anything with.
    expect(reg('.prstate-demo-quiet-basin', 'uuid')).toBeNull();
    expect(fs.existsSync(path.join(home, '.cc-sessions', '.prstate-demo-quiet-basin.uuid'))).toBe(false);
    expect(fs.existsSync(path.join(home, 'worktrees', '.prstate-demo', 'quiet-basin'))).toBe(false);
  });

  it('cmd_start refuses the same project shape, and creates no registry row', () => {
    makeRepo('.prstate-demo');
    const r = shFail(`${WS_ADD} cmd_start claude .prstate-demo`);
    expect(r.code).not.toBe(0);
    expect(r.stderr).toContain('invalid project');
    expect(r.stderr).toContain('.prstate-demo');
    expect(reg('claude-.prstate-demo', 'uuid')).toBeNull();
  });

  it('pins the mechanism directly: _reg_purge on a dot-leading id WOULD unlink an unrelated session\'s pr-state lock', () => {
    // Demonstration, not a regression: this is the reason the guard above
    // exists, written down as an executable fact rather than left to the
    // comment alone. `demo-quiet-basin` is an ordinary, unrelated session;
    // its pr-state lock is `$REG/.prstate-demo-quiet-basin.lock`. A session
    // with id `.prstate-demo-quiet-basin` (project `.prstate-demo`, slug
    // `quiet-basin`) purges to the exact same glob.
    //
    // This test calls `_reg_purge` ALONE, bypassing `_ws_project_valid`
    // entirely, so it deliberately CANNOT go red when the dot line in
    // `_ws_project_valid` is deleted — it asserts the dangerous unlink still
    // happens for an id that passes the guard, which is exactly the fact the
    // guard exists to keep unreachable. Only a future hardening of
    // `_reg_purge` ITSELF would turn this test red, and that failure must be
    // read as that hardening working, not as a regression.
    const lockPath = path.join(home, '.cc-sessions', '.prstate-demo-quiet-basin.lock');
    fs.writeFileSync(lockPath, '');
    expect(fs.existsSync(lockPath), 'the fixture lock must exist before the purge').toBe(true);
    sh(`_reg_purge .prstate-demo-quiet-basin`);
    expect(fs.existsSync(lockPath),
      '_reg_purge on the aliasing id unlinked the UNRELATED session\'s pr-state lock')
      .toBe(false);
  });
});

describe('ws-add branch naming', () => {
  // The branch is namespaced; the directory and the session id are NOT. A change
  // that unified them would break the id -> registry lookup, so assert all three.
  it('creates the branch as ws/<slug> while the directory and id keep the bare slug', () => {
    makeRepo('demo');
    sh(`${WS_ADD} CCD_WS_SLUG=quiet-mesa cmd_ws_add demo`);
    const wt = path.join(home, 'worktrees', 'demo', 'quiet-mesa');
    expect(fs.existsSync(wt)).toBe(true);                       // directory: bare slug
    expect(reg('demo-quiet-mesa', 'uuid')).not.toBeNull();      // id: <project>-<slug>
    const branch = execFileSync('git', ['-C', wt, 'rev-parse', '--abbrev-ref', 'HEAD'],
      { encoding: 'utf8' }).trim();
    expect(branch).toBe('ws/quiet-mesa');                       // branch: namespaced
  });

  it('records the branch in the registry so the fleet need not wait for a pane capture', () => {
    makeRepo('demo');
    sh(`${WS_ADD} CCD_WS_SLUG=quiet-mesa cmd_ws_add demo`);
    expect(reg('demo-quiet-mesa', 'branch')).toBe('ws/quiet-mesa');
  });

  // THE live defect. Without --no-track, autoSetupMerge sets origin/main as the
  // upstream because the start point is a remote-tracking ref, and `git pull` in
  // the workspace then merges main into the workspace branch.
  it('leaves the branch with no upstream', () => {
    makeRepo('demo');
    sh(`${WS_ADD} CCD_WS_SLUG=quiet-mesa cmd_ws_add demo`);
    const wt = path.join(home, 'worktrees', 'demo', 'quiet-mesa');
    const upstream = sh(`git -C '${wt}' rev-parse --abbrev-ref '@{u}' 2>/dev/null || echo NONE`);
    expect(upstream).toBe('NONE');
    expect(sh(`git -C '${wt}' config --get branch.ws/quiet-mesa.merge || echo EMPTY`)).toBe('EMPTY');
  });

  it('still reports the branch it created in the success line', () => {
    makeRepo('demo');
    const out = sh(`${WS_ADD} CCD_WS_SLUG=quiet-mesa cmd_ws_add demo`);
    expect(out).toContain('branch ws/quiet-mesa');
  });
});

describe('_ws_least_loaded', () => {
  it('picks the account with the most headroom, not VALID_WRAPPERS[0]', () => {
    // Same fixture shape _limit_score reads, per ccd-limits.test.ts: {"five":N,"seven":N,"ts":epoch}.
    // claude (first in VALID_WRAPPERS) is made the WORST choice on purpose, so a selector
    // that just returned the first wrapper (ignoring load) would fail this assertion.
    const t = Math.floor(Date.now() / 1000);
    const writeLimits = (wrapper: string, five: number, seven: number): void =>
      fs.writeFileSync(path.join(home, '.cc-limits', `${wrapper}.json`),
        JSON.stringify({ five, seven, ts: t }));
    writeLimits('claude', 80, 40);       // score 80 — worst
    writeLimits('claude-a', 5, 3);        // score 5 — cheapest
    writeLimits('claude-b', 90, 95);  // score 95 — worst of all
    writeLimits('claude-d', 70, 70);  // score 70 — priced, so it cannot win by silence
    expect(sh('_ws_least_loaded')).toBe('claude-a');
  });
});

describe('disk floor', () => {
  it('reports whole GiB free for a directory that exists', () => {
    const gb = sh(`_ws_disk_free_gb "$HOME"`);
    expect(gb).toMatch(/^\d+$/);
    expect(Number(gb)).toBeGreaterThan(0);
  });

  it('walks up to the nearest existing parent — WORKTREES_ROOT may not exist yet', () => {
    // ~/worktrees is created lazily by ws-add, so the floor check runs before it
    // exists on a fresh box. df on a missing path fails; the helper must not.
    const gb = sh(`_ws_disk_free_gb "$HOME/worktrees/never/made"`);
    expect(gb).toMatch(/^\d+$/);
  });

  it('refuses ws-add below the floor and creates nothing at all', () => {
    makeRepo('demo');
    expect(() =>
      sh(`${WS_ADD} CCD_WS_SLUG=quiet-mesa cmd_ws_add demo`, { CCD_DISK_FLOOR_GB: '999999' })
    ).toThrow();
    expect(fs.existsSync(path.join(home, 'worktrees', 'demo', 'quiet-mesa'))).toBe(false);
    expect(reg('demo-quiet-mesa', 'uuid')).toBeNull();
    // The branch must not exist either: a floor check that ran after
    // `worktree add` would leave a branch behind on every refusal.
    const branches = execFileSync('git',
      ['-C', path.join(home, 'projects', 'demo'), 'branch', '--list', 'ws/quiet-mesa'],
      { encoding: 'utf8' });
    expect(branches.trim()).toBe('');
  });

  it('names the free space and the floor so the refusal is actionable', () => {
    makeRepo('demo');
    let stderr = '';
    try {
      execFileSync('bash', ['-c', `source "${CCD}"; ${WS_ADD} CCD_WS_SLUG=quiet-mesa cmd_ws_add demo`],
        { encoding: 'utf8',
          env: ghContainedEnv(home, { ...process.env, HOME: home, CCD_DISK_FLOOR_GB: '999999' },
            { systemd: true, tmux: true }) });
    } catch (e) {
      stderr = String((e as { stderr?: string }).stderr ?? '');
    }
    expect(stderr).toContain('999999');
    expect(stderr).toMatch(/\d+G free/);
    expect(stderr).toContain('ccd ws-gc');
  });

  it('proceeds normally at the default floor', () => {
    makeRepo('demo');
    sh(`${WS_ADD} CCD_WS_SLUG=quiet-mesa cmd_ws_add demo`);
    expect(reg('demo-quiet-mesa', 'uuid')).not.toBeNull();
  });
});

describe('ws-add propagates a failed spawn', () => {
  // The plan-level gap Task 4's reviewer found: cmd_ws_add discarded _spawn's
  // rc entirely, so a stubbed vanished-session spawn (rc 3) still printed the
  // success line — `workspace demo-quiet-mesa on claude — …` — over a session
  // that never came up. M6's silent success, surviving on the workspace path.
  const shFail = (snippet: string): { code: number; stdout: string; stderr: string } => {
    try { return { code: 0, stdout: sh(snippet), stderr: '' }; }
    catch (e) {
      const err = e as { status?: number; stdout?: Buffer; stderr?: Buffer };
      return { code: err.status ?? 1, stdout: String(err.stdout ?? ''), stderr: String(err.stderr ?? '') };
    }
  };
  const WS_ADD_SPAWN_FAIL = (rc: number): string =>
    `_spawn() { echo "spawn $1 $2" >> "$HOME/ccd-calls"; return ${rc}; };`
    + ` _spawn_start() { echo "spawn_start $1 $2" >> "$HOME/ccd-calls"; SPAWN_FROMSWAP=0; };`
    + ` _spawn_settle() { echo "spawn_settle $1" >> "$HOME/ccd-calls"; return ${rc}; };`
    + ` _ws_supervise() { :; }; tmux() { :; };`;

  it('refuses the success line and returns the rc on a vanished-session spawn (rc 3)', () => {
    makeRepo('demo');
    const r = shFail(`${WS_ADD_SPAWN_FAIL(3)} CCD_WS_SLUG=quiet-mesa cmd_ws_add demo`);
    expect(r.code).toBe(3);
    expect(r.stdout).not.toMatch(/^workspace /);
    // The worktree and registry row are KEPT — a failed spawn is a row worth
    // retrying (the unit is still enabled), not a reason to unwind what
    // ws-add already created.
    expect(reg('demo-quiet-mesa', 'uuid')).not.toBeNull();
  });

  it('does the same on rc 4 (startup window expired)', () => {
    makeRepo('demo');
    const r = shFail(`${WS_ADD_SPAWN_FAIL(4)} CCD_WS_SLUG=quiet-mesa cmd_ws_add demo`);
    expect(r.code).toBe(4);
    expect(r.stdout).not.toMatch(/^workspace /);
  });

  it('still prints the success line and returns 0 on a healthy spawn', () => {
    makeRepo('demo');
    const out = sh(`${WS_ADD} CCD_WS_SLUG=quiet-mesa cmd_ws_add demo`);
    expect(out).toMatch(/^workspace demo-quiet-mesa /);
  });
});

describe('cmd_stop', () => {
  // `ccd stop <wrapper> <project>` recomputes `<wrapper>-<project>`. A workspace
  // id is `<project>-<slug>` and does not reverse into a wrapper, so any caller
  // forced to guess one aims the stop at a DIFFERENT live session. The one-arg
  // form takes the id whole, exactly as `ccd ensure` already does.
  const STOP = `systemctl() { echo "systemctl $*" >> "$HOME/ccd-calls"; }; `
    + `launchctl() { echo "launchctl $*" >> "$HOME/ccd-calls"; }; `
    + `tmux() { echo "tmux $*" >> "$HOME/ccd-calls"; };`;

  it('takes a workspace id whole rather than reversing it into a wrapper', () => {
    expect(sh(`${STOP} cmd_stop project-j-quiet-mesa`)).toBe('stopped project-j-quiet-mesa');
    expect(calls()).toEqual([
      // cmd_stop's own `_lc_done` (task 18) is the first `_lc_emit` in this
      // process, so `_lc_obs`'s once-per-process `tmux list-panes` probe fires
      // before the disable/kill pair.
      'tmux list-panes -a -F #{session_name} #{pane_pid}',
      'systemctl --user disable --now claude-session@project-j-quiet-mesa',
      'tmux list-panes -t =cc-project-j-quiet-mesa: -F #{pane_pid}',   // D-7902: the pane's scope, read after the disable and before the kill
      'tmux kill-session -t =cc-project-j-quiet-mesa:',
    ]);
  });

  it('still recomputes <wrapper>-<project> for the legacy two-argument form', () => {
    expect(sh(`${STOP} cmd_stop claude-a demo`)).toBe('stopped claude-a-demo');
    expect(calls()).toEqual([
      'tmux list-panes -a -F #{session_name} #{pane_pid}',
      'systemctl --user disable --now claude-session@claude-a-demo',
      'tmux list-panes -t =cc-claude-a-demo: -F #{pane_pid}',   // D-7902: the pane's scope, read after the disable and before the kill
      'tmux kill-session -t =cc-claude-a-demo:',
    ]);
  });
});

describe('ws-rm', () => {
  const addOne = (): string => {
    makeRepo('demo');
    sh(`${WS_ADD} CCD_WS_SLUG=quiet-mesa cmd_ws_add demo`);
    return path.join(home, 'worktrees', 'demo', 'quiet-mesa');
  };
  // Both teardown calls are shadowed AND recorded. `tmux kill-session -t` is
  // the dangerous one: unstubbed it runs against the real host tmux server,
  // where nine live cc-* sessions are, and `-t` does PREFIX and FNMATCH
  // matching — so "no test id exactly equals a real session name" is not the
  // guarantee this needs. Recording (rather than swallowing) also lets the
  // dirty-tree test below prove neither call ran at all.
  const RM = `_ws_unsupervise() { echo "unsupervise $1" >> "$HOME/ccd-calls"; }; `
    + `tmux() { echo "tmux $*" >> "$HOME/ccd-calls"; };`;

  const main = (): string => path.join(home, 'projects', 'demo');
  const branches = (glob: string): string =>
    execFileSync('git', ['-C', main(), 'branch', '--list', glob], { encoding: 'utf8' }).trim();
  const gitEnv = (): NodeJS.ProcessEnv => ({ ...process.env, HOME: home,
    GIT_AUTHOR_NAME: 'T', GIT_AUTHOR_EMAIL: 't@x', GIT_COMMITTER_NAME: 'T', GIT_COMMITTER_EMAIL: 't@x' });

  it('removes the worktree, the branch and the registry entry', () => {
    const wt = addOne();
    sh(`${RM} cmd_ws_rm demo-quiet-mesa`);
    expect(fs.existsSync(wt)).toBe(false);
    expect(reg('demo-quiet-mesa', 'uuid')).toBeNull();
    const branches = execFileSync('git',
      ['-C', path.join(home, 'projects', 'demo'), 'branch', '--list', 'ws/quiet-mesa'],
      { encoding: 'utf8' });
    expect(branches.trim()).toBe('');
    // The kill went to the stub — i.e. it was intercepted, not merely aimed at
    // a name no live session happens to use.
    expect(calls()).toEqual([
      // D4 (task 20): `_lc_intent`'s call, immediately before
      // `_ws_unsupervise`, is now the FIRST `_lc_*` emit this verb makes —
      // earlier than D3's `_reg_purge` backstop below — so `_lc_obs`'s pane
      // probe (memoized once per process; still the ONLY extra call a whole
      // `ws-rm` run adds) fires HERE, before either teardown call, not after
      // them. Not a mock artifact: this is `_lc_obs` asking tmux which pane
      // this destruction ran in, the unforgeable half of the journal record
      // `ccd-lifecycle-purge.test.ts` and `ccd-lifecycle-pairs.test.ts` both
      // prove gets written.
      'tmux list-panes -a -F #{session_name} #{pane_pid}',
      'unsupervise demo-quiet-mesa',
      'tmux kill-session -t =cc-demo-quiet-mesa:',
    ]);
  });

  // FINDING 4: ws-rm reads the branch off HEAD live, at removal time — not off
  // the slug it was created with. A regression that hardcoded `ws/$slug` would
  // stay green against every other test in this file, since none of them ever
  // rename first.
  it('removes the RENAMED branch after ws-rename, leaving no ws/<slug> branch behind', () => {
    const wt = addOne();
    sh(`cmd_ws_rename --session demo-quiet-mesa --branch feat/renamed`);
    sh(`${RM} cmd_ws_rm demo-quiet-mesa`);
    expect(fs.existsSync(wt)).toBe(false);
    const main = path.join(home, 'projects', 'demo');
    const renamed = execFileSync('git',
      ['-C', main, 'branch', '--list', 'feat/renamed'], { encoding: 'utf8' });
    expect(renamed.trim()).toBe('');
    const slugBranch = execFileSync('git',
      ['-C', main, 'branch', '--list', 'ws/quiet-mesa'], { encoding: 'utf8' });
    expect(slugBranch.trim()).toBe('');
  });

  it('refuses to remove a session that is not a workspace', () => {
    sh(`_reg_set claude-a-demo wrapper claude-a
        _reg_set claude-a-demo project demo
        _reg_set claude-a-demo workdir ${path.join(home, 'projects', 'demo')}
        _reg_set claude-a-demo uuid abc`);
    expect(() => sh(`${RM} cmd_ws_rm claude-a-demo`)).toThrow();
    expect(reg('claude-a-demo', 'uuid')).toBe('abc');
  });

  it('refuses a dirty worktree BEFORE it tears anything down', () => {
    const wt = addOne();
    fs.writeFileSync(path.join(wt, 'scratch.txt'), 'unsaved\n');
    expect(() => sh(`${RM} cmd_ws_rm demo-quiet-mesa`)).toThrow();
    expect(fs.existsSync(wt)).toBe(true);
    expect(reg('demo-quiet-mesa', 'uuid')).not.toBeNull();
    const branches = execFileSync('git',
      ['-C', path.join(home, 'projects', 'demo'), 'branch', '--list', 'ws/quiet-mesa'],
      { encoding: 'utf8' });
    expect(branches.trim()).not.toBe('');
    // The refusal says "nothing was touched", so that has to be true. Killing
    // the tmux session and disabling the unit first leaves the uncommitted
    // files intact but the session dead and out of supervision — the worst of
    // both: the user loses the session AND still has to clean up by hand.
    //
    // Task 24: the dirty-tree rung now goes through `_lc_refuse`, which
    // records the refusal in the journal — and that emit's `_lc_obs` probes
    // tmux for the pane it ran in (the same probe the success-path test above
    // documents), so ONE read-only `tmux list-panes` call is expected here.
    // Nothing is torn down: neither `_ws_unsupervise` nor `tmux kill-session`
    // appears, which is what "nothing was touched" actually promises.
    expect(calls()).toEqual(['tmux list-panes -a -F #{session_name} #{pane_pid}']);
  });

  it('refuses an untracked-only worktree — porcelain counts untracked files', () => {
    // `git worktree remove` refuses these too, so the pre-check has to agree
    // with it; a `diff --quiet`-style check would sail past and tear the
    // session down before git said no.
    const wt = addOne();
    fs.writeFileSync(path.join(wt, 'notes.md'), 'draft\n');
    expect(() => sh(`${RM} cmd_ws_rm demo-quiet-mesa`)).toThrow();
    expect(fs.existsSync(path.join(wt, 'notes.md'))).toBe(true);
    // Same as the dirty-tree case above: `_lc_refuse`'s journal emit probes
    // tmux for pane context; nothing else runs.
    expect(calls()).toEqual(['tmux list-panes -a -F #{session_name} #{pane_pid}']);
  });

  // `status.showUntrackedFiles=no` hides untracked files from a plain
  // `status --porcelain` — and under it `git worktree remove` deletes them
  // with no --force (git 2.43). So the dirty read says `--untracked-files=all`,
  // and the config cannot make an untracked file read clean.
  for (const configured of [true, false]) {
    it(`refuses an untracked-only worktree ${configured ? 'UNDER status.showUntrackedFiles=no' : '— the control, without that config'}`, () => {
      const wt = addOne();
      if (configured) execFileSync('git', ['-C', main(), 'config', 'status.showUntrackedFiles', 'no']);
      fs.writeFileSync(path.join(wt, 'notes.md'), 'draft\n');
      expect(execFileSync('git', ['-C', wt, 'status', '--porcelain'], { encoding: 'utf8' }).trim(),
        'the CONTROL: what a plain status read says here').toBe(configured ? '' : '?? notes.md');
      expect(() => sh(`${RM} cmd_ws_rm demo-quiet-mesa`)).toThrow(/uncommitted changes/);
      expect(fs.readFileSync(path.join(wt, 'notes.md'), 'utf8')).toBe('draft\n');
      expect(reg('demo-quiet-mesa', 'uuid')).not.toBeNull();
      expect(branches('ws/quiet-mesa')).not.toBe('');
      expect(calls(), 'nothing is torn down').toEqual(['tmux list-panes -a -F #{session_name} #{pane_pid}']);
    });
  }

  it('refuses an unknown id', () => {
    expect(() => sh(`${RM} cmd_ws_rm nope-nothing`)).toThrow();
  });

  // The end-to-end case the "excludes node_modules and cdk.out" test above
  // (`ws-add`) stops just short of: not merely that git considers the tree
  // clean, but that `ws-rm` itself now actually tears the workspace down
  // instead of refusing `dirty-tree` — the exact live-fleet failure this fix
  // closes. Contrast with "refuses an untracked-only worktree" just above,
  // which still refuses: the excluded name is the only thing that changed.
  //
  // The symlink TARGET is asserted to survive, and that is not paranoia.
  // Measured on this fleet, the live symlinks do not point at a scratch cache
  // at all — they point into ANOTHER WORKSPACE's tree — so a teardown that
  // followed one would delete a second, still-live workspace's node_modules.
  it('removes a workspace whose node_modules is a symlink, and leaves the symlink target standing', () => {
    const wt = addOne();
    const cache = path.join(home, 'shared-build-cache');
    fs.mkdirSync(cache);
    fs.writeFileSync(path.join(cache, 'keep.txt'), 'someone else needs this\n');
    fs.symlinkSync(cache, path.join(wt, 'node_modules'), 'dir');
    sh(`${RM} cmd_ws_rm demo-quiet-mesa`);
    expect(fs.existsSync(wt)).toBe(false);
    expect(reg('demo-quiet-mesa', 'uuid')).toBeNull();
    expect(fs.readFileSync(path.join(cache, 'keep.txt'), 'utf8')).toBe('someone else needs this\n');
  });

  it('keeps an unmerged branch and its commit after removing a clean, ahead-of-base workspace', () => {
    const wt = addOne();
    const gitEnv = { ...process.env, HOME: home, GIT_AUTHOR_NAME: 'T', GIT_AUTHOR_EMAIL: 't@x',
                      GIT_COMMITTER_NAME: 'T', GIT_COMMITTER_EMAIL: 't@x' };
    // A real commit on the branch, ahead of base, with a CLEAN working tree —
    // this must exercise `git branch -d`'s refusal-on-unmerged-work, not the
    // separate dirty-worktree protection above.
    fs.writeFileSync(path.join(wt, 'unmerged.txt'), 'ahead\n');
    execFileSync('git', ['-C', wt, 'add', 'unmerged.txt'], { encoding: 'utf8', env: gitEnv });
    execFileSync('git', ['-C', wt, 'commit', '-m', 'ahead of base'], { encoding: 'utf8', env: gitEnv });
    const sha = execFileSync('git', ['-C', wt, 'rev-parse', 'HEAD'], { encoding: 'utf8' }).trim();

    sh(`${RM} cmd_ws_rm demo-quiet-mesa`);
    expect(fs.existsSync(wt)).toBe(false);
    expect(reg('demo-quiet-mesa', 'uuid')).toBeNull();

    const main = path.join(home, 'projects', 'demo');
    const branches = execFileSync('git', ['-C', main, 'branch', '--list', 'ws/quiet-mesa'], { encoding: 'utf8' });
    expect(branches.trim()).not.toBe('');
    const containing = execFileSync('git', ['-C', main, 'branch', '--contains', sha], { encoding: 'utf8' });
    expect(containing).toContain('quiet-mesa');
  });

  // THE BUG. A hand-deleted directory left the branch with no worktree, no
  // registry entry and no ws-gc row — invisible forever. git still holds the
  // record (marked `prunable`), which is both where the name comes from and
  // what blocks `branch -d` until `worktree remove` clears it.
  it('deletes the branch when the worktree directory was removed by hand', () => {
    const wt = addOne();
    fs.rmSync(wt, { recursive: true, force: true });
    sh(`${RM} cmd_ws_rm demo-quiet-mesa`);
    expect(reg('demo-quiet-mesa', 'uuid')).toBeNull();
    expect(branches('ws/quiet-mesa')).toBe('');
    expect(execFileSync('git', ['-C', main(), 'worktree', 'list', '--porcelain'],
      { encoding: 'utf8' })).not.toContain('quiet-mesa');
  });

  // Not "delete more": an unmerged branch still survives on that path — and now
  // says so, instead of being kept in silence by `2>/dev/null || true`.
  it('keeps an unmerged branch when the directory is gone, and says it kept it', () => {
    const wt = addOne();
    fs.writeFileSync(path.join(wt, 'x.txt'), 'ahead\n');
    execFileSync('git', ['-C', wt, 'add', 'x.txt'], { env: gitEnv() });
    execFileSync('git', ['-C', wt, 'commit', '-m', 'ahead of base'], { env: gitEnv() });
    const sha = execFileSync('git', ['-C', wt, 'rev-parse', 'HEAD'], { encoding: 'utf8' }).trim();
    fs.rmSync(wt, { recursive: true, force: true });

    const out = sh(`${RM} cmd_ws_rm demo-quiet-mesa 2>&1`);
    expect(out).toContain('kept branch ws/quiet-mesa');
    expect(branches('ws/quiet-mesa')).not.toBe('');
    expect(execFileSync('git', ['-C', main(), 'branch', '--contains', sha],
      { encoding: 'utf8' })).toContain('quiet-mesa');
    expect(reg('demo-quiet-mesa', 'uuid')).toBeNull();
  });

  // The wrong-branch test. A hand `git branch -m` bypasses ws-rename, so the
  // registry keeps the OLD name — and a decoy under that old name is merged,
  // i.e. `branch -d` would happily take it. Git's record wins; the decoy lives.
  // This is what fails loudly if anyone "simplifies" the fix to "use the
  // registry field".
  it('trusts git over the registry when they disagree, and touches nothing else', () => {
    const wt = addOne();
    execFileSync('git', ['-C', wt, 'branch', '-m', 'feat/handmade'], { env: gitEnv() });
    execFileSync('git', ['-C', main(), 'branch', 'ws/quiet-mesa', 'main'], { env: gitEnv() });
    fs.rmSync(wt, { recursive: true, force: true });

    const out = sh(`${RM} cmd_ws_rm demo-quiet-mesa 2>&1`);
    expect(branches('feat/handmade')).toBe('');
    expect(branches('ws/quiet-mesa')).not.toBe('');
    expect(out).toContain("registry recorded 'ws/quiet-mesa'");
  });

  // Rung 3: no worktree record at all. Deleting the wrong branch costs more
  // than leaving the right one, so ws-rm finishes the teardown and hands over
  // the command instead of guessing from an uncorroborated registry field.
  it('will not delete an uncorroborated branch, and names the command instead', () => {
    const wt = addOne();
    fs.rmSync(wt, { recursive: true, force: true });
    execFileSync('git', ['-C', main(), 'worktree', 'prune']);
    const out = sh(`${RM} cmd_ws_rm demo-quiet-mesa 2>&1`);
    expect(reg('demo-quiet-mesa', 'uuid')).toBeNull();
    expect(branches('ws/quiet-mesa')).not.toBe('');
    expect(out).toContain('branch -d ws/quiet-mesa');
  });

  // REFUSE FIRST. Previously this killed the session and the unit, then died on
  // `worktree remove` — the worst of both.
  it('refuses a directory that is not a worktree of the project, before any teardown', () => {
    const wt = addOne();
    fs.rmSync(wt, { recursive: true, force: true });
    execFileSync('git', ['-C', main(), 'worktree', 'prune']);
    fs.mkdirSync(wt, { recursive: true });
    expect(() => sh(`${RM} cmd_ws_rm demo-quiet-mesa`)).toThrow();
    expect(reg('demo-quiet-mesa', 'uuid')).not.toBeNull();
    expect(fs.existsSync(wt)).toBe(true);
    // Task 26: this rung now goes through `_lc_refuse`, which records the
    // refusal in the journal — and that emit's `_lc_obs` probes tmux for the
    // pane it ran in (same probe the dirty-tree case above documents), so ONE
    // read-only `tmux list-panes` call is expected here.
    expect(calls()).toEqual(['tmux list-panes -a -F #{session_name} #{pane_pid}']);
  });

  // The `|| die` on the dirty read is load-bearing and nothing was failing when
  // it was removed. It is reachable: truncate the workspace's PRIVATE index —
  // what a crash or a full disk leaves behind — and `git status --porcelain`
  // exits 128 while `rev-parse --git-common-dir` still answers, so the identity
  // guard above passes and this line is the only thing between a session that is
  // still running and the kill-then-die. "A status we could not read is not a
  // clean one", same rule as `_ws_gc_dirty`.
  it('refuses a worktree whose status cannot be read, before any teardown', () => {
    const wt = addOne();
    fs.writeFileSync(path.join(main(), '.git', 'worktrees', 'quiet-mesa', 'index'), 'GARBAGE');
    expect(() => sh(`${RM} cmd_ws_rm demo-quiet-mesa`)).toThrow(/could not read/);
    // Task 26: this rung now goes through `_lc_refuse`, which records the
    // refusal in the journal — and that emit's `_lc_obs` probes tmux for the
    // pane it ran in (same probe the dirty-tree case above documents), so ONE
    // read-only `tmux list-panes` call is expected here.
    expect(calls()).toEqual(['tmux list-panes -a -F #{session_name} #{pane_pid}']);
    expect(reg('demo-quiet-mesa', 'uuid')).not.toBeNull();
    expect(fs.existsSync(wt)).toBe(true);
    expect(branches('ws/quiet-mesa')).not.toBe('');
  });

  // THE OTHER HALF OF "could not read" — final-round verification P2, and the
  // same shape already closed at `_ws_reap_eval` and `_ws_archive_manifest`
  // while this destructive verb kept the rc-only form three lines under the
  // comment describing the fix. A `chmod 000` on a TRACKED directory holding a
  // MODIFIED file is not an error to git: measured on git 2.43, `git status
  // --porcelain` exits 0 with EMPTY stdout and writes `warning: could not open
  // directory 'tracked/'` to stderr. So the guard above read CLEAN, the run
  // went on to `_ws_unsupervise` and `tmux kill-session`, and only `git
  // worktree remove` refused — leaving the session dead, out of supervision,
  // and a refusal message about unlocking a tree that says nothing about the
  // uncommitted work still in it.
  it('refuses a worktree it could only PARTIALLY read, before any teardown', () => {
    const wt = addOne();
    const tracked = path.join(wt, 'tracked');
    fs.mkdirSync(path.join(tracked, 'deep'), { recursive: true });
    fs.writeFileSync(path.join(tracked, 'deep', 'code.txt'), 'committed\n');
    execFileSync('git', ['-C', wt, 'add', '-A'], { env: gitEnv() });
    execFileSync('git', ['-C', wt, 'commit', '-m', 'the work'], { env: gitEnv() });
    fs.writeFileSync(path.join(tracked, 'deep', 'code.txt'), 'UNCOMMITTED\n');
    fs.chmodSync(tracked, 0o000);
    try {
      // The premise, measured rather than assumed: rc 0, empty stdout, a
      // diagnostic on stderr. Without this the test could be passing on the
      // exit-code rung that was already there.
      const probe = sh(`git -C "${wt}" status --porcelain 2>"$HOME/probe-err"; echo "rc=$?"; `
        + `echo "out=[$(git -C "${wt}" status --porcelain 2>/dev/null)]"; `
        + `echo "err=[$(cat "$HOME/probe-err")]"`);
      expect(probe, probe).toContain('rc=0');
      expect(probe, probe).toContain('out=[]');
      expect(probe, probe).toContain('Permission denied');

      expect(() => sh(`${RM} cmd_ws_rm demo-quiet-mesa`)).toThrow(/could not read/);
      // Task 26: this rung now goes through `_lc_refuse`, which records the
      // refusal in the journal — and that emit's `_lc_obs` probes tmux for the
      // pane it ran in (same probe the dirty-tree case above documents), so ONE
      // read-only `tmux list-panes` call is expected here.
      expect(calls(), 'REFUSE FIRST: neither the unit nor the pane may be touched').toEqual(['tmux list-panes -a -F #{session_name} #{pane_pid}']);
      expect(reg('demo-quiet-mesa', 'uuid')).not.toBeNull();
      expect(fs.existsSync(wt)).toBe(true);
      expect(branches('ws/quiet-mesa')).not.toBe('');
    } finally {
      // rmSync cannot recurse into a 0o000 directory: without this the
      // harness's own cleanup throws and leaks the fixture HOME.
      fs.chmodSync(tracked, 0o755);
    }
  });

  // The test above hand-picks the one variant of "not our worktree" that the
  // record cannot lie about: it prunes first, so `registered` is 1. Without the
  // prune the record is STALE — git still claims this path, so `registered` is
  // 0 and a guard that only reads the record waves the teardown through and
  // dies on `worktree remove` afterwards. The directory has to be asked which
  // repository it belongs to.
  const recreateWithStaleRecord = (): string => {
    const wt = addOne();
    fs.rmSync(wt, { recursive: true, force: true });   // NO `worktree prune`
    return wt;
  };
  const staleRecordStands = (wt: string): void => {
    expect(execFileSync('git', ['-C', main(), 'worktree', 'list', '--porcelain'],
      { encoding: 'utf8' })).toContain(wt);
  };

  it('refuses a stale record whose directory came back as its own repository', () => {
    const wt = recreateWithStaleRecord();
    staleRecordStands(wt);
    execFileSync('git', ['init', '-b', 'main', wt], { env: gitEnv() });
    // COMMITTED, so `git status --porcelain` in there is clean: the dirty guard
    // must not be what saves this: it is not the reason ccd should refuse, and
    // it does not fire for the empty repo two tests below.
    fs.writeFileSync(path.join(wt, 'PRECIOUS'), 'not ccd’s to remove\n');
    execFileSync('git', ['-C', wt, 'add', 'PRECIOUS'], { env: gitEnv() });
    execFileSync('git', ['-C', wt, 'commit', '-m', 'someone else lives here'], { env: gitEnv() });

    expect(() => sh(`${RM} cmd_ws_rm demo-quiet-mesa`)).toThrow();
    // Task 26: this rung now goes through `_lc_refuse`, which records the
    // refusal in the journal — and that emit's `_lc_obs` probes tmux for the
    // pane it ran in (same probe the dirty-tree case above documents), so ONE
    // read-only `tmux list-panes` call is expected here.
    expect(calls()).toEqual(['tmux list-panes -a -F #{session_name} #{pane_pid}']);
    expect(reg('demo-quiet-mesa', 'uuid')).not.toBeNull();
    expect(fs.existsSync(path.join(wt, 'PRECIOUS'))).toBe(true);
    expect(branches('ws/quiet-mesa')).not.toBe('');
  });

  it('refuses a stale record whose directory came back as ANOTHER repo’s worktree', () => {
    const wt = recreateWithStaleRecord();
    makeRepo('other');
    execFileSync('git', ['-C', path.join(home, 'projects', 'other'),
      'worktree', 'add', '-b', 'ws/borrowed', wt], { env: gitEnv() });

    expect(() => sh(`${RM} cmd_ws_rm demo-quiet-mesa`)).toThrow();
    // Task 26: this rung now goes through `_lc_refuse`, which records the
    // refusal in the journal — and that emit's `_lc_obs` probes tmux for the
    // pane it ran in (same probe the dirty-tree case above documents), so ONE
    // read-only `tmux list-panes` call is expected here.
    expect(calls()).toEqual(['tmux list-panes -a -F #{session_name} #{pane_pid}']);
    expect(reg('demo-quiet-mesa', 'uuid')).not.toBeNull();
    expect(fs.existsSync(wt)).toBe(true);
    expect(execFileSync('git', ['-C', path.join(home, 'projects', 'other'),
      'branch', '--list', 'ws/borrowed'], { encoding: 'utf8' }).trim()).not.toBe('');
  });

  // A refusal that kills first is not merely wrong once: every re-run kills
  // again. This is what "nothing was touched" has to mean on attempt two.
  it('kills nothing on a re-run of a refused removal', () => {
    const wt = recreateWithStaleRecord();
    execFileSync('git', ['init', '-b', 'main', wt], { env: gitEnv() });
    expect(() => sh(`${RM} cmd_ws_rm demo-quiet-mesa`)).toThrow();
    expect(() => sh(`${RM} cmd_ws_rm demo-quiet-mesa`)).toThrow();
    // Task 26: two refusals, two processes — `_lc_obs` memoizes only WITHIN a
    // process, so each `cmd_ws_rm` invocation probes tmux independently.
    expect(calls()).toEqual([
      'tmux list-panes -a -F #{session_name} #{pane_pid}',
      'tmux list-panes -a -F #{session_name} #{pane_pid}',
    ]);
    expect(reg('demo-quiet-mesa', 'uuid')).not.toBeNull();
  });

  // CDPATH — `export CDPATH=.` is an ordinary .bashrc line, and the guard above
  // is resolved with `cd`. `rev-parse --git-common-dir` prints a RELATIVE `.git`
  // from a repo's own checkout — i.e. always for $main — and bash's `cd` searches
  // a relative operand through CDPATH and PRINTS the directory it landed on. So
  // the resolution has to opt out of CDPATH, not merely redirect stderr.
  // Both tests are ONE fixture each away from the two already above; what is new
  // is only the environment ccd is run in.
  it('removes a healthy workspace with CDPATH exported', () => {
    const wt = addOne();
    // `CDPATH=.` finds `./.git` and echoes it, so $main's side comes back as the
    // right path TWICE while the worktree's (absolute `--git-common-dir`) side
    // comes back once: the guard's own comparison fails and ws-rm refuses a
    // perfectly healthy workspace, offering only "delete the directory by hand".
    sh(`${RM} cmd_ws_rm demo-quiet-mesa`, { CDPATH: '.' });
    expect(fs.existsSync(wt)).toBe(false);
    expect(reg('demo-quiet-mesa', 'uuid')).toBeNull();
    expect(branches('ws/quiet-mesa')).toBe('');
    expect(calls()).toEqual([
      // D4 (task 20): `_lc_intent`'s call, immediately before
      // `_ws_unsupervise`, is now the FIRST `_lc_*` emit this verb makes —
      // earlier than D3's `_reg_purge` backstop below — so `_lc_obs`'s pane
      // probe (memoized once per process; still the ONLY extra call a whole
      // `ws-rm` run adds) fires HERE, before either teardown call, not after
      // them. Not a mock artifact: this is `_lc_obs` asking tmux which pane
      // this destruction ran in, the unforgeable half of the journal record
      // `ccd-lifecycle-purge.test.ts` and `ccd-lifecycle-pairs.test.ts` both
      // prove gets written.
      'tmux list-panes -a -F #{session_name} #{pane_pid}',
      'unsupervise demo-quiet-mesa',
      'tmux kill-session -t =cc-demo-quiet-mesa:',
    ]);
  });

  it('refuses the squatter even when CDPATH holds a decoy .git', () => {
    const wt = recreateWithStaleRecord();
    execFileSync('git', ['init', '-b', 'main', wt], { env: gitEnv() });
    fs.writeFileSync(path.join(wt, 'PRECIOUS'), 'not ccd’s to remove\n');
    execFileSync('git', ['-C', wt, 'add', 'PRECIOUS'], { env: gitEnv() });
    execFileSync('git', ['-C', wt, 'commit', '-m', 'someone else lives here'], { env: gitEnv() });
    // The dangerous direction. Both the squatter and $main answer with a relative
    // `.git`, so under this CDPATH BOTH resolutions land on the decoy: two wrong
    // answers that compare EQUAL, the guard passes, and the session is killed and
    // the unit disabled before `worktree remove` dies — verbatim the kill-then-die
    // the guard exists to close. Requiring a non-empty $main side does not help;
    // only never consulting CDPATH does.
    const decoy = path.join(home, 'cdp');
    fs.mkdirSync(path.join(decoy, '.git'), { recursive: true });

    expect(() => sh(`${RM} cmd_ws_rm demo-quiet-mesa`, { CDPATH: decoy })).toThrow();
    // Task 26: this rung now goes through `_lc_refuse`, which records the
    // refusal in the journal — and that emit's `_lc_obs` probes tmux for the
    // pane it ran in (same probe the dirty-tree case above documents), so ONE
    // read-only `tmux list-panes` call is expected here.
    expect(calls()).toEqual(['tmux list-panes -a -F #{session_name} #{pane_pid}']);
    expect(reg('demo-quiet-mesa', 'uuid')).not.toBeNull();
    expect(fs.existsSync(path.join(wt, 'PRECIOUS'))).toBe(true);
    expect(branches('ws/quiet-mesa')).not.toBe('');
  });

  // The OTHER stdout channel into the same guard, and the reason the fix is a
  // replacement rather than another prefix: a `CDPATH=` assignment stops bash's
  // OWN cd from printing, and stops nothing else. A `cd` defined as a shell
  // function and exported with `export -f` is imported by every bash child
  // through the environment (as BASH_FUNC_cd%%), so it reaches `bash ccd` no
  // matter what the script puts on the `cd` line; the classic wrapper — the
  // shape zoxide, direnv and a hundred .bashrc snippets have — echoes on every
  // call, straight onto the captured stdout. There is nothing ccd can add to a
  // `cd` it captures that makes that safe. Not capturing a `cd` at all is what
  // is safe, so both resolutions now ask git and `_ws_realpath` discards cd's
  // stdout instead of merely its stderr.
  const CHATTY_CD = { 'BASH_FUNC_cd%%': '() { builtin cd "$@" && echo "[cd hook] now in $PWD"; }' };

  it('removes a healthy workspace when cd itself is shadowed and chatty', () => {
    const wt = addOne();
    sh(`${RM} cmd_ws_rm demo-quiet-mesa`, CHATTY_CD);
    expect(fs.existsSync(wt)).toBe(false);
    expect(reg('demo-quiet-mesa', 'uuid')).toBeNull();
    expect(branches('ws/quiet-mesa')).toBe('');
    expect(calls()).toEqual([
      // D4 (task 20): `_lc_intent`'s call, immediately before
      // `_ws_unsupervise`, is now the FIRST `_lc_*` emit this verb makes —
      // earlier than D3's `_reg_purge` backstop below — so `_lc_obs`'s pane
      // probe (memoized once per process; still the ONLY extra call a whole
      // `ws-rm` run adds) fires HERE, before either teardown call, not after
      // them. Not a mock artifact: this is `_lc_obs` asking tmux which pane
      // this destruction ran in, the unforgeable half of the journal record
      // `ccd-lifecycle-purge.test.ts` and `ccd-lifecycle-pairs.test.ts` both
      // prove gets written.
      'tmux list-panes -a -F #{session_name} #{pane_pid}',
      'unsupervise demo-quiet-mesa',
      'tmux kill-session -t =cc-demo-quiet-mesa:',
    ]);
  });

  // Same shadow, on the layout the fleet actually runs: $HOME/worktrees is a
  // symlink (-> /data/worktrees -> /mnt/...). That is what makes _ws_realpath
  // load-bearing — git records the resolved path while the registry holds the
  // one ccd wrote, so `$cur == $path` cannot match and only the resolved `$real`
  // can. Fixing just the two --git-common-dir call sites leaves THIS red:
  // measured, a chatty cd still refused a healthy workspace here (rc=1,
  // directory and registry intact) until _ws_realpath stopped capturing cd too.
  it('removes a healthy workspace under a symlinked worktree root with cd chatty', () => {
    fs.mkdirSync(path.join(home, 'real-worktrees'));
    fs.symlinkSync(path.join(home, 'real-worktrees'), path.join(home, 'worktrees'));
    const wt = addOne();
    expect(fs.existsSync(path.join(home, 'real-worktrees', 'demo', 'quiet-mesa'))).toBe(true);
    sh(`${RM} cmd_ws_rm demo-quiet-mesa`, CHATTY_CD);
    expect(fs.existsSync(wt)).toBe(false);
    expect(reg('demo-quiet-mesa', 'uuid')).toBeNull();
    expect(branches('ws/quiet-mesa')).toBe('');
    expect(calls()).toEqual([
      // D4 (task 20): `_lc_intent`'s call, immediately before
      // `_ws_unsupervise`, is now the FIRST `_lc_*` emit this verb makes —
      // earlier than D3's `_reg_purge` backstop below — so `_lc_obs`'s pane
      // probe (memoized once per process; still the ONLY extra call a whole
      // `ws-rm` run adds) fires HERE, before either teardown call, not after
      // them. Not a mock artifact: this is `_lc_obs` asking tmux which pane
      // this destruction ran in, the unforgeable half of the journal record
      // `ccd-lifecycle-purge.test.ts` and `ccd-lifecycle-pairs.test.ts` both
      // prove gets written.
      'tmux list-panes -a -F #{session_name} #{pane_pid}',
      'unsupervise demo-quiet-mesa',
      'tmux kill-session -t =cc-demo-quiet-mesa:',
    ]);
  });

  it('refuses the squatter when cd itself is shadowed and chatty', () => {
    const wt = recreateWithStaleRecord();
    execFileSync('git', ['init', '-b', 'main', wt], { env: gitEnv() });
    fs.writeFileSync(path.join(wt, 'PRECIOUS'), 'not ccd’s to remove\n');
    execFileSync('git', ['-C', wt, 'add', 'PRECIOUS'], { env: gitEnv() });
    execFileSync('git', ['-C', wt, 'commit', '-m', 'someone else lives here'], { env: gitEnv() });

    expect(() => sh(`${RM} cmd_ws_rm demo-quiet-mesa`, CHATTY_CD)).toThrow();
    // Task 26: this rung now goes through `_lc_refuse`, which records the
    // refusal in the journal — and that emit's `_lc_obs` probes tmux for the
    // pane it ran in (same probe the dirty-tree case above documents), so ONE
    // read-only `tmux list-panes` call is expected here.
    expect(calls()).toEqual(['tmux list-panes -a -F #{session_name} #{pane_pid}']);
    expect(reg('demo-quiet-mesa', 'uuid')).not.toBeNull();
    expect(fs.existsSync(path.join(wt, 'PRECIOUS'))).toBe(true);
    expect(branches('ws/quiet-mesa')).not.toBe('');
  });

  it('deletes no branch for a detached HEAD, and still clears the record', () => {
    const wt = addOne();
    execFileSync('git', ['-C', wt, 'checkout', '--detach'], { env: gitEnv() });
    fs.rmSync(wt, { recursive: true, force: true });
    sh(`${RM} cmd_ws_rm demo-quiet-mesa`);
    expect(reg('demo-quiet-mesa', 'uuid')).toBeNull();
    expect(branches('ws/quiet-mesa')).not.toBe('');
    expect(execFileSync('git', ['-C', main(), 'worktree', 'list', '--porcelain'],
      { encoding: 'utf8' })).not.toContain('quiet-mesa');
  });

  // ...and saying "no branch to delete" is not the whole truth: the registry
  // named one, it still exists, and after this teardown it has no worktree, no
  // registration and no registry entry — invisible, which is the state this
  // whole change exists to prevent. Same rung-3 rule as the uncorroborated
  // case: name it, hand over the command, delete nothing.
  it('names the registry branch a detached HEAD would otherwise orphan', () => {
    const wt = addOne();
    execFileSync('git', ['-C', wt, 'checkout', '--detach'], { env: gitEnv() });
    fs.rmSync(wt, { recursive: true, force: true });
    const out = sh(`${RM} cmd_ws_rm demo-quiet-mesa 2>&1`);
    expect(out).toContain('detached HEAD');
    expect(out).toContain('ws/quiet-mesa');
    expect(out).toContain(`branch -d ws/quiet-mesa`);
    expect(branches('ws/quiet-mesa')).not.toBe('');
  });
});

describe('makeGhRepo — the fixture the PR verbs need', () => {
  it('reads as github.com/o/r and fetches from the local bare repo', () => {
    const main = h.makeGhRepo('demo');
    const origin = path.join(h.home, 'origins', 'demo.git');
    // What _gh_repo_slug will read: the raw config value, NOT the rewritten one.
    expect(h.git(main, 'config', '--get', 'remote.origin.url')).toBe('https://github.com/o/r');
    // What git will actually contact. Both directions must be the bare repo, or
    // this suite talks to the real GitHub: fetch via insteadOf, push via
    // pushurl. If either of these ever comes back as an https url, stop —
    // every fetch in ws-add and every reap Phase C is then a network call.
    expect(h.git(main, 'remote', 'get-url', 'origin')).toBe(origin);
    expect(h.git(main, 'remote', 'get-url', '--push', 'origin')).toBe(origin);
    // Rewritten, so this touches no network. It is also fast: a fetch that
    // starts taking seconds means insteadOf stopped applying.
    expect(h.git(main, 'fetch', 'origin', '--quiet')).toBe('');
    // ...and a push really lands in $HOME/origins/demo.git.
    h.git(main, 'push', 'origin', 'main');
    expect(h.git(origin, 'rev-parse', '--verify', 'refs/heads/main')).toMatch(/^[0-9a-f]{40}$/);
  });

  it('makes _gh_repo_slug resolve, which makeRepo does NOT', () => {
    // The reason this builder exists. `makeRepo`'s origin is a local bare
    // path, so the slug regex rejects it and every PR verb answers no-remote.
    h.makeGhRepo('demo');
    h.makeRepo('plain');
    expect(h.sh('_gh_repo_slug "$HOME/projects/demo"')).toBe('o/r');
    expect(() => h.sh('_gh_repo_slug "$HOME/projects/plain"')).toThrow();
  });
});

describe('gh containment is the harness\'s, not the caller\'s', () => {
  // Task 3 put `makeGhRepo` — the fixture that makes every PR verb functional —
  // into the BASE harness while leaving the poisoned `gh` in `makePrHarness`
  // only, so containment became a rule to remember (use the PR harness) rather
  // than a property of the harness. /usr/bin/gh is installed on this box and
  // ~/.config/gh/hosts.yml holds a real `gho_` token with repo WRITE scope: one
  // test in ANY of the six ccd files that grows a gh call is otherwise a live
  // call to the real github.com, or a write to it. HOME is isolated by
  // construction here and so is this.
  it('answers every gh from the base harness with the poison, never the host', () => {
    h.makeGhRepo('demo');
    const out = h.sh('_gh_pr_list o/r || true');
    expect(JSON.parse(out)).toEqual({ phase: 'unknown', reason: 'error' });
    expect(h.ghPoison()).toHaveLength(1);
    expect(h.ghPoison()[0]).toContain('pr list --repo o/r');
  });

  it('routes EVERY bash call site in every ccd test file through ALL THREE poisons', () => {
    // A behavioural test can only pin the call sites that exist today, and the
    // failure mode this whole boundary exists for is the one written tomorrow:
    // four sites already built their own env (`ccd-limits` and `ccd-clip`
    // predate `makeCcdHarness` entirely, and `ccd-archive`'s `runCcd` supplies a
    // PATH of its own, which would have DISPLACED the poison). So the invariant
    // is checked in the source: a bash spawn in a ccd test file goes through
    // `ghContainedEnv`, which prepends and therefore cannot be displaced.
    //
    // THE SECOND CLAUSE IS THE SYSTEMD ONE, and it is here because that poison
    // became OPT-IN: a ccd runner now has to ask for it, and "every test that
    // can reach `_supervised_start` is contained" would otherwise be a claim
    // about the fifteen call sites that happened to be edited on the day. This
    // is where a sixteenth one is caught. The behavioural half lives in
    // `ccd-harness-containment.test.ts`; this half is the coverage.
    //
    // THE THIRD CLAUSE IS THE TMUX ONE (Task 11b), added the same way and for
    // the same reason once `ContainOpts.tmux` became a second opt-in poison:
    // see the clause itself, below the systemd one, for the detail.
    const dir = __dirname;
    const files = fs.readdirSync(dir).filter((f) => /^ccd.*\.ts$/.test(f));
    expect(files.length).toBeGreaterThanOrEqual(7);
    let asked = 0;
    let grouped = 0;
    for (const f of files) {
      const src = fs.readFileSync(path.join(dir, f), 'utf8').split('\n');
      src.forEach((ln, i) => {
        // All spawn idioms this suite uses, not just the one this scan was
        // born matching. `spawnSync` is how a file that EXPECTS a nonzero exit
        // spawns (`ccd-start-id`, `ccd-roster-preamble`), and a pre-resolved
        // `BASH` is how a file whose child PATH holds no system directory has to
        // spawn at all — both were invisible here, so two real ccd runners sat
        // outside a guard whose whole claim is "every bash call site".
        // ASYNC `spawn` joined them when `ccd-account-auth.test.ts` needed to
        // watch a status file WHILE the helper was still running: a run that
        // must be observed mid-flight cannot be a synchronous call, and the
        // scan's claim is about every bash call site, not every convenient
        // one. Matched by the same alternation so a reader sees one rule.
        // `spawnSyncGroup` joined them when `spawn-group-pin.test.ts` began
        // sending every timed shell spawn there (#896): it is `spawnSync` in a
        // process group of its own, and a bash spawned that way reaches the same
        // gh, systemctl and tmux.
        if (!/(?:execFileSync|spawnSync(?:Group)?|spawn)\((?:'bash'|BASH)[,)]/.test(ln)) return;
        // Either side of the call: `ccd-archive`'s `runCcd` builds its `opts`
        // object several lines above the spawn.
        const window = src.slice(Math.max(0, i - SCAN_LOOKBACK_LINES), i + 8).join('\n');
        expect.soft(window, `${f}:${i + 1} spawns bash without ghContainedEnv`).toContain('ghContainedEnv(');
        // ONE deliberate exception, and it has to say so in the source it is
        // read from: the negative control that proves the opt-in is real must
        // spawn bash with the systemd poison ABSENT. `gh` is asserted above for
        // it like everything else — opting out of one boundary is not a way out
        // of the other.
        if (window.includes('SYSTEMD-OPT-OUT IS THE ASSERTION')) return;
        // Substring, not the exact `{ systemd: true }` literal: `ccdWsHelpers.ts`'s
        // own two call sites now ask `{ systemd: true, tmux: true }` (wave 2's
        // tmux poison), and the invariant this scan checks is "did this call
        // site ask for systemd containment", not "does it ask for ONLY that".
        expect.soft(window, `${f}:${i + 1} runs ccd without asking for systemd containment`)
          .toContain('systemd: true');
        // THE THIRD CLAUSE IS THE TMUX ONE, symmetric to the systemd clause
        // above and for the identical reason: `ContainOpts.tmux` is opt-in
        // too (Task 11b), and once `_lc_obs` lands and shells
        // `tmux list-panes -a` on every ccd lifecycle emit, "every call site
        // is contained" would otherwise be a claim about only the systemd
        // half of the option. The SYSTEMD-OPT-OUT return above already
        // covers this clause as well — the one call site exempted from
        // asking for systemd runs no ccd at all, so it never needed to ask
        // for tmux either.
        expect.soft(window, `${f}:${i + 1} runs ccd without asking for tmux containment`)
          .toContain('tmux: true');
        asked++;
        if (ln.includes('spawnSyncGroup(')) grouped++;
      });
    }
    // The scan is only worth anything if it is scanning something: a refactor
    // that renamed the spawn helper would otherwise pass by matching nothing.
    expect(asked, 'the scan matched no ccd bash spawn at all').toBeGreaterThanOrEqual(12);
    // The same for the grouped spelling: the sweep only ever moves sites to it, so the count only ever rises.
    expect(grouped, 'the scan stopped seeing ccd bash spawns through spawnSyncGroup').toBeGreaterThanOrEqual(29);
  });

  it('puts the harness bin FIRST on PATH, whatever the caller passes', () => {
    // A caller-supplied PATH must not be able to displace it — the ordering is
    // what makes this structural rather than advisory.
    expect(h.sh('command -v gh')).toBe(path.join(h.home, '.local', 'bin', 'gh'));
    expect(h.sh('command -v gh', { PATH: '/usr/bin:/bin' })).toBe(path.join(h.home, '.local', 'bin', 'gh'));
  });
});

// ── D-2605: THE WIDENED SELF-CHECKING SCAN (plan Task 9) ─────────────────
// The plan widens this enumeration from `_ws_slug_residue` invocations and
// assertions ALONE to their UNION with every assertion on `cmd_ws_add`'s die
// message — any `server/test/**` line naming the `.{` brace template, or
// asserting on the `slug in use:` string. Every member of the union must be
// named in a disposition list, and an UNLISTED one reds.
//
// Each member WAS disposed correctly by Task 9, so the property holds today.
// What was missing is the mechanism: a NEW `_ws_slug_residue` assertion, or a
// new `slug in use:` one, added later and not thought about, reds nothing.
describe('every _ws_slug_residue and ws-add-refusal assertion is on the disposition list (plan Task 9)', () => {
  const TESTS = path.resolve(__dirname);
  /** THE UNION, three grammars. `\.{` is the brace template Task 9 deleted from
   *  the die: it could not express the dot-LEADING private compaction families
   *  `_ws_slug_free` now also refuses on, so every path it printed for one
   *  would not exist. A surviving assertion on it is a test pinning a message
   *  the code no longer produces. */
  const GRAMMARS: Array<[string, RegExp]> = [
    ['residue', /_ws_slug_residue/],
    ['slug-in-use', /slug in use:/],
    ['brace-template', /\$REG\/<id>\.\{|\$\{?REG\}?\/\$\{?id\}?\.\{/],
  ];

  /** THE DISPOSITION LIST, as DATA. Each entry names a file, the grammar it
   *  belongs to, how many lines carry it, and what Task 9 did with them —
   *  which is what makes an unlisted member visible as a count mismatch rather
   *  than as prose nobody re-reads. */
  const DISPOSITION: Array<{ file: string; grammar: string; count: number; what: string }> = [
    { file: 'ccd-workspaces.test.ts', grammar: 'residue', count: 8,
      what: 'three assertions on the ROOTED list form (the `_ws_slug_free`/`_ws_slug_residue` pair-pin, the permanent-lock exclusion, the empty case), the fixture that plants residue, the comment that states the pair rule, and — fix round 2, B-I3 — THREE more on the two NESTED-ID legs that measure the `.<id>.` anchoring in the direction only the dot-leading loop can answer: a hyphen-neighbour id holding its own family (this slug FREE, its residue empty; the neighbour TAKEN and named), and a DOTTED nested id (`demo-quiet-mesa.x-y`) whose family shares this id\'s exact `.<id>.` prefix' },
    { file: 'ccd-workspaces.test.ts', grammar: 'slug-in-use', count: 3,
      what: 'the two die assertions, retargeted to root-plus-basename, and the em-dash parse comment' },
    { file: 'ccd-ws-slug-git.test.ts', grammar: 'slug-in-use', count: 3,
      what: 'the named-slug refusal\'s GIT/DISK arm (ws-slug-collision) — three assertions that a branch, a path and a registered worktree each refuse under the same `slug in use:` prefix, the prefix kept so one grep finds every refusal; the registry arm\'s message is untouched' },
    { file: 'workspaces-named-route.test.ts', grammar: 'slug-in-use', count: 2,
      what: 'named workspaces S5: a stubbed ccd stderr carrying the die sentence — one in the 409 `slug-taken` case (with the registry residue after the em-dash, which the route must not forward) and one in the transport-failure case that must NOT read as a refusal; the server classifies the sentence, it never emits it' },
    { file: 'workspace-create-plan.test.ts', grammar: 'slug-in-use', count: 1,
      what: 'named workspaces S5: `classifyAddFailure`\'s own unit case, a refusal sentence beside a wrapper refusal proving the wrapper arm is read first; a stubbed stderr, not an assertion on ccd\'s message' },
    { file: 'overlord-body.test.ts', grammar: 'slug-in-use', count: 1,
      what: 'the Overlord body adapter (designation, X5): a stubbed ccd answer carrying the die sentence, proving a `ws-add` that ccd refused for a slug collision made nothing (`created: no`); a stubbed stderr, not an assertion on ccd\'s message' },
    { file: 'ccd-reg-set-atomic.test.ts', grammar: 'residue', count: 3,
      what: 'retargeted to `<id>.`-prefixed basenames — one assertion and two comments naming the glob family it shares' },
    { file: 'ccd-authdead.test.ts', grammar: 'residue', count: 1,
      what: 'a comment naming the three globs that share the dot-leading second pass' },
    { file: 'session-hook.test.ts', grammar: 'residue', count: 2,
      what: 'the documentation-consistency pin that the hook comment names BOTH halves of the pair (a comment '
        + 'stating the pair rule, and the assertion itself). The two prose mentions the deferred citation census '
        + 'once added (re-measure evidence quoting `_ws_slug_residue`\'s moved line spans) left with that '
        + 'narrative when the frozen compaction-card documents moved to being measured at their freeze commit' },
    { file: 'session-hook-precompact.test.ts', grammar: 'residue', count: 2,
      what: 'the Overlord\'s precompact line (W1a context readings): a case title and one assertion that `_ws_slug_residue` '
        + 'names a lone dot-free `$REG/<id>.compactevents` or `.compacteventsprev`, the proof that the slug walkers see it' },
    { file: 'ccd-child-tmproot-witness.test.ts', grammar: 'residue', count: 2,
      what: 'the temp-root witness\'s walker census (child-reclamation wave 6): a case title and one assertion that `_ws_slug_residue` names nothing for a slug whose only trace is its dotless `$REG/tmproots/<id>` witness, the proof that the witness is invisible to the slug walkers' },
    { file: 'ccd-collect-record.test.ts', grammar: 'residue', count: 2,
      what: 'the collector\'s quarantine record census (child-reclamation wave 7): a case title and one assertion that `_ws_slug_residue` names nothing for a slug whose only trace is its dotless `$REG/tmpquarantine/<id>.<ns>.<pid>` record, the proof that the record is invisible to the slug walkers' },
    { file: 'session-hook-start-report.test.ts', grammar: 'residue', count: 3,
      what: 'the start report\'s spool census (Overlord W1a, plan review 1890 I2): the header comment, a case title and one assertion that `_ws_slug_residue` names the dot-free `<id>.startpending` field while it stands, the proof that the slug walkers see it' },
    { file: 'ccd-workspaces.test.ts', grammar: 'brace-template', count: 2,
      what: 'RETRACTED HISTORY ONLY — two comments naming the template Task 9 deleted, beside the assertions that replaced it; pinned to comments by the clause below' },
  ];

  const scan = (): Array<{ file: string; grammar: string; line: number }> => {
    const out: Array<{ file: string; grammar: string; line: number }> = [];
    for (const f of fs.readdirSync(TESTS).filter((n) => n.endsWith('.ts')).sort()) {
      const lines = fs.readFileSync(path.join(TESTS, f), 'utf8').split('\n');
      for (let i = 0; i < lines.length; i++) {
        for (const [grammar, re] of GRAMMARS) {
          if (re.test(lines[i]!)) out.push({ file: f, grammar, line: i + 1 });
        }
      }
    }
    // THIS FILE'S OWN describe carries all three grammars as literals — a
    // self-reading scan must exclude its own, or it can never be green.
    return out.filter((h) => !(h.file === 'ccd-workspaces.test.ts' && h.line >= SELF[0] && h.line <= SELF[1]));
  };

  /** This describe's own line range, bounded BY NAME so the exclusion cannot
   *  silently widen. */
  const SELF: [number, number] = (() => {
    const lines = fs.readFileSync(path.join(TESTS, 'ccd-workspaces.test.ts'), 'utf8').split('\n');
    const a = lines.findIndex((l) => l.startsWith('// ── D-2605: THE WIDENED SELF-CHECKING SCAN (plan Task 9)'));
    let b = a;
    while (b < lines.length && lines[b] !== '});') b++;
    return [a + 1, b + 1];
  })();

  it('the found union EQUALS the disposition list, file by file and grammar by grammar', () => {
    const hits = scan();
    expect(hits.length, 'the scan found members at all').toBeGreaterThan(0);
    const counted = new Map<string, number>();
    for (const h of hits) counted.set(`${h.file}|${h.grammar}`, (counted.get(`${h.file}|${h.grammar}`) ?? 0) + 1);
    const listed = new Set(DISPOSITION.map((d) => `${d.file}|${d.grammar}`));
    // AN UNLISTED MEMBER, which is the whole point: a new assertion in a file
    // nobody thought about.
    expect([...counted.keys()].filter((k) => !listed.has(k)).sort(),
      'an assertion on no disposition entry').toEqual([]);
    // AND EVERY ENTRY ITS EXACT COUNT, so adding a second copy inside a listed
    // file reds too.
    expect(DISPOSITION.map((d) => `${d.file}|${d.grammar}=${counted.get(`${d.file}|${d.grammar}`) ?? 0}`))
      .toEqual(DISPOSITION.map((d) => `${d.file}|${d.grammar}=${d.count}`));
    // THE BRACE TEMPLATE SURVIVES ONLY AS PROSE. Its entry above has a count,
    // because the two lines that carry it are RETRACTING comments beside the
    // assertions that replaced them — quoted history, which this project keeps
    // rather than deletes. What must not exist is a CODE line pinning it: the
    // die no longer prints that message, so an assertion on it would be a test
    // pinning a shape the tree cannot produce.
    const code = (f: string, line: number): string => fs.readFileSync(path.join(TESTS, f), 'utf8').split('\n')[line - 1] ?? '';
    expect(hits.filter((h) => h.grammar === 'brace-template' && !/^\s*(\/\/|\*|\/\*)/.test(code(h.file, h.line)))
      .map((h) => `${h.file}:${h.line}`),
      'no CODE line still pins the `$REG/<id>.{…}` message the die no longer prints').toEqual([]);
  });

  it('CONTROL: an unlisted assertion in another file reds, and a second copy in a listed file reds', () => {
    // Measured against the real found set rather than by writing a file: the
    // property is of the LIST, so the mutation is to the list.
    const hits = scan();
    const counted = new Map<string, number>();
    for (const h of hits) counted.set(`${h.file}|${h.grammar}`, (counted.get(`${h.file}|${h.grammar}`) ?? 0) + 1);
    // (a) drop an entry ⇒ its members become unlisted.
    const without = new Set(DISPOSITION.filter((d) => d.file !== 'ccd-authdead.test.ts').map((d) => `${d.file}|${d.grammar}`));
    expect([...counted.keys()].filter((k) => !without.has(k)),
      'dropping an entry orphans its members').toEqual(['ccd-authdead.test.ts|residue']);
    // (b) a count that no longer matches ⇒ red, with the file named.
    const bumped = DISPOSITION.map((d) => (d.file === 'ccd-reg-set-atomic.test.ts' ? { ...d, count: d.count + 1 } : d));
    expect(bumped.map((d) => `${d.file}|${d.grammar}=${counted.get(`${d.file}|${d.grammar}`) ?? 0}`))
      .not.toEqual(bumped.map((d) => `${d.file}|${d.grammar}=${d.count}`));
  });
});

// ── NAMED WORKSPACES, S1: `ws-add --title`, `ws-add --wrapper`, `named`, caps ──
// (docs/superpowers/specs/2026-10-20-named-workspaces-and-linear-tickets-design.md §4.1.)
//
// Everything below runs under the harness's fixture HOME; `WS_ADD` stubs the
// spawn and the systemd calls, so what is asserted is what `cmd_ws_add` writes
// and refuses, never a live session.
describe('ws-add: --title, --wrapper and the named marker', () => {
  /** Status and BOTH streams, separately: the refusal sentences are stderr and
   *  a success line is stdout. The snippet and the free-text values ride the
   *  ENVIRONMENT (`h.sh`'s own rule), so a control character or a 513-byte
   *  title needs no shell quoting at all. */
  const run = (snippet: string, extra: NodeJS.ProcessEnv = {}): { status: number | null; stdout: string; stderr: string } => {
    const r = spawnSync('bash', ['-c', 'source "$NWS_SRC"; eval "$NWS_SNIP"'],
      { encoding: 'utf8', cwd: h.home, env: { ...ghContainedEnv(h.home, { ...process.env, HOME: h.home, ...extra }, { systemd: true, tmux: true }), NWS_SRC: CCD, NWS_SNIP: snippet } });
    return { status: r.status, stdout: r.stdout, stderr: r.stderr };
  };
  const wsAdd = (args: string, extra: NodeJS.ProcessEnv = {}): ReturnType<typeof run> =>
    run(`${WS_ADD} cmd_ws_add ${args}`, extra);

  const now = (): number => Math.floor(Date.now() / 1000);
  const install = (w: string): void =>
    fs.writeFileSync(path.join(home, '.local', 'bin', w), '#!/bin/sh\n', { mode: 0o755 });
  const writeLimits = (w: string, five: number, seven: number): void =>
    fs.writeFileSync(path.join(home, '.cc-limits', `${w}.json`),
      JSON.stringify({ five, seven, ts: now(), fiveResetAt: now() + 10_000, sevenResetAt: now() + 400_000 }));
  const tagPool = (project: string, pool: string): void => {
    fs.mkdirSync(path.join(home, '.cc-sessions', 'pools'), { recursive: true });
    fs.writeFileSync(path.join(home, '.cc-sessions', 'pools', project), `${pool}\n`);
  };
  /** The sweep report `_share_pct` reads, planted as `ccd-place-class.test.ts` plants it. */
  const plantSweep = (estimates: Record<string, number>): void => {
    const sw = path.join(home, '.cc-sessions', 'usage', 'sweep');
    fs.mkdirSync(sw, { recursive: true });
    const finishedAt = new Date(now() * 1000).toISOString().replace(/\.\d{3}Z$/, 'Z');
    fs.writeFileSync(path.join(sw, 'latest.json'), JSON.stringify({ finishedAt, perAccount: Object.fromEntries(
      Object.entries(estimates).map(([k, v]) => [k, { fableShare: { estimate: v } }])) }));
  };
  const markAuthDead = (w: string): void =>
    fs.writeFileSync(path.join(home, '.cc-sessions', `${w}-authdead`), '1757203200 auth-401');
  const disable = (w: string): void => fs.writeFileSync(path.join(home, '.cc-sessions', `${w}-disabled`), '');

  /** FOUR home-able lanes, `claude-b` the CHEAPEST by a wide margin — so a test that names any OTHER lane
   *  cannot pass by coincidence of the least-loaded pick. */
  const claudeBCheapest = (): void => {
    for (const w of ['claude', 'claude-a', 'claude-d']) writeLimits(w, 60, 60);
    writeLimits('claude-b', 5, 5);
  };

  /** "Nothing exists": no worktree, no branch, no registry row — the refusal landed above the first write. */
  const nothingCreated = (slug: string, project = 'demo'): void => {
    const id = `${project}-${slug}`;
    expect(fs.existsSync(path.join(home, 'worktrees', project, slug)), 'worktree').toBe(false);
    expect(h.git(path.join(home, 'projects', project), 'branch', '--list', `ws/${slug}`), 'branch').toBe('');
    const rows = fs.readdirSync(path.join(home, '.cc-sessions')).filter((f) => f.startsWith(`${id}.`) || f.startsWith(`.${id}.`));
    expect(rows, 'registry rows').toEqual([]);
  };

  // ── the reason chain: characterised on the code as it stands, BEFORE it is extracted ─────────────────────
  describe('the no-placement refusal keeps its exact words (characterisation, green before the extraction)', () => {
    /** The full die sentence, minus nothing. `REG` is `<home>/.cc-sessions` — the harness plants it there. */
    const refusal = (args: string): string => {
      const r = wsAdd(args);
      expect(r.status, r.stderr).toBe(1);
      return r.stderr.trim();
    };

    it('an untagged project: every lane named with its own first failing predicate', () => {
      h.makeRepo('demo');
      disable('claude'); disable('claude-a'); disable('claude-b');
      fs.rmSync(path.join(home, '.local', 'bin', 'claude-d'));
      expect(refusal('demo eng-1234')).toBe(
        'ccd: no account available for placement — claude:disabled claude-a:disabled claude-b:disabled claude-d:missing;'
        + ` enable one (rm ${home}/.cc-sessions/<w>-disabled) and retry — nothing was touched`);
      nothingCreated('eng-1234');
    });

    it('a tagged project: pool= and class= reasons, and the pool remedy sentence', () => {
      h.makeRepo('demo');
      seedAccountsSh(home, POOLED_TEST_ROSTER);
      plantPoolEpoch(home, POOL_BY_ID);
      tagPool('demo', 'pool-b');
      // claude is pool-a (mismatch); claude-a is switched off; claude-b is pool-b but has no wrapper; claude-d is
      // untagged, so it passes the pool rule and is stopped by the class it cannot serve.
      disable('claude-a');
      fs.rmSync(path.join(home, '.local', 'bin', 'claude-b'));
      writeLimits('claude-d', 5, 98); plantSweep({ 'claude-d': 0.55 });
      expect(refusal('--route class=fable demo eng-1234')).toBe(
        'ccd: no account available for placement in pool pool-b — claude:pool=pool-a claude-a:disabled claude-b:missing'
        + ' claude-d:class=fable-unservable;'
        + ` enable one (rm ${home}/.cc-sessions/<w>-disabled), tag an account into pool pool-b in ~/.ccrc/accounts.json`
        + ` and redeploy the agent lane, then let the projection (${home}/.cc-sessions/pool-epoch) carry the same edge`
        + ' — that is what decides — or untag the project (ccd project-pool --project demo --clear) and retry — nothing was touched');
    });

    itLinux('a stale projection is named projection=<word>, the document and not the lane', () => {
      h.makeRepo('demo');
      seedAccountsSh(home, POOLED_TEST_ROSTER);
      plantPoolEpoch(home, POOL_BY_ID, { lease: 1 });   // 1970: expired
      tagPool('demo', 'pool-b');
      const why = refusal('demo eng-1234');
      expect(why).toContain(' claude:projection=stale claude-a:projection=stale claude-b:projection=stale claude-d:projection=stale;');
    });

    it('an undecidable project tag is named by tag:, never by a lane', () => {
      h.makeRepo('demo');
      tagPool('demo', 'Pool a');
      expect(refusal('demo eng-1234')).toBe(
        `ccd: no account available for placement — tag:malformed ${home}/.cc-sessions/pools/demo;`
        + ` enable one (rm ${home}/.cc-sessions/<w>-disabled) and retry — nothing was touched`);
    });
  });

  // ── --title: the display title, and the marker that keeps a hand-given name out of the ai-title sweep ─────────
  describe('--title writes `title` and `named`, and only --title does', () => {
    const ID = 'demo-eng-1234';
    const rawTitle = (): string => fs.readFileSync(path.join(home, '.cc-sessions', `${ID}.title`), 'utf8');

    it('writes the title verbatim and the named marker', () => {
      h.makeRepo('demo');
      const r = wsAdd('--title "$T" demo eng-1234', { T: 'ENG-1234 - Fix the login flow' });
      expect(r.status, r.stderr).toBe(0);
      expect(rawTitle(), 'the bytes, no newline a string-exact reader would trip on').toBe('ENG-1234 - Fix the login flow');
      expect(h.reg(ID, 'named')).toBe('1');
    });

    it('the equals form and a position AFTER the positionals bind the same row (the strip loop is positionless)', () => {
      h.makeRepo('demo');
      expect(wsAdd('--title="ENG-1234 - Fix" demo eng-1234').status).toBe(0);
      expect(rawTitle()).toBe('ENG-1234 - Fix');
      fs.rmSync(path.join(home, 'worktrees'), { recursive: true, force: true });
      h.git(path.join(home, 'projects', 'demo'), 'worktree', 'prune');
      h.git(path.join(home, 'projects', 'demo'), 'branch', '-D', 'ws/eng-1234');
      for (const f of fs.readdirSync(path.join(home, '.cc-sessions'))) {
        if (f.startsWith(`${ID}.`)) fs.rmSync(path.join(home, '.cc-sessions', f), { force: true });
      }
      expect(wsAdd('demo eng-1234 --title "$T"', { T: 'Later position' }).status).toBe(0);
      expect(rawTitle()).toBe('Later position');
      expect(h.reg(ID, 'named')).toBe('1');
    });

    it('a slug WITHOUT a title writes neither — that is the coordinator dispatch shape (M9)', () => {
      h.makeRepo('demo');
      const r = wsAdd('--no-rc --surface agent --actor "run:7 dispatch" demo eng-1234');
      expect(r.status, r.stderr).toBe(0);
      expect(h.reg(ID, 'title')).toBeNull();
      expect(h.reg(ID, 'named')).toBeNull();
      expect(h.reg(ID, 'workspace')).toBe('eng-1234');
    });

    it('a bare project (a drawn slug) writes neither', () => {
      h.makeRepo('demo');
      expect(wsAdd('demo', { CCD_WS_SLUG: 'quiet-mesa' }).status).toBe(0);
      expect(h.reg('demo-quiet-mesa', 'title')).toBeNull();
      expect(h.reg('demo-quiet-mesa', 'named')).toBeNull();
    });

    it('--title with NO slug still marks the workspace named — the title is the signal, not the slug', () => {
      h.makeRepo('demo');
      expect(wsAdd('--title "$T" demo', { T: 'Hand named', CCD_WS_SLUG: 'quiet-mesa' }).status).toBe(0);
      expect(h.reg('demo-quiet-mesa', 'named')).toBe('1');
      expect(h.reg('demo-quiet-mesa', 'title')).toBe('Hand named');
    });

    it('accepts exactly 512 bytes', () => {
      h.makeRepo('demo');
      expect(wsAdd('--title "$T" demo eng-1234', { T: 'a'.repeat(512) }).status).toBe(0);
      expect(rawTitle()).toHaveLength(512);
    });

    it.each([
      ['a blank title', '   ', '--title must be non-blank'],
      ['an empty title', '', '--title must be non-blank'],
      ['a tab', 'ENG-1234\t- Fix', '--title must not contain control characters'],
      ['a newline', 'ENG-1234\n- Fix', '--title must not contain control characters'],
      ['an escape', 'ENG-1234 \u001b[31m', '--title must not contain control characters'],
      ['513 bytes', 'a'.repeat(513), '--title is longer than 512 bytes'],
      // BYTES, NOT CHARACTERS: 200 characters, 600 bytes.
      ['200 three-byte characters', '€'.repeat(200), '--title is longer than 512 bytes'],
    ])('refuses %s, before any worktree, branch or row exists', (_n, title, sentence) => {
      h.makeRepo('demo');
      const r = wsAdd('--title "$T" demo eng-1234', { T: title });
      expect(r.status, r.stderr).toBe(1);
      expect(r.stderr).toContain(`ccd: ${sentence}`);
      nothingCreated('eng-1234');
    });

    it('refuses a second --title, in either spelling', () => {
      h.makeRepo('demo');
      for (const args of ['--title one --title two demo eng-1234', '--title one --title=two demo eng-1234', '--title=one --title two demo eng-1234']) {
        const r = wsAdd(args);
        expect(r.status, args).toBe(1);
        expect(r.stderr, args).toContain('usage: ccd ws-add');
        nothingCreated('eng-1234');
      }
    });

    it('as the FINAL token it refuses with the usage line rather than hanging', () => {
      h.makeRepo('demo');
      const r = spawnSyncGroup('bash', ['-c', 'source "$NWS_SRC"; eval "$NWS_SNIP"'], { encoding: 'utf8', cwd: h.home, timeout: 30_000,
        env: { ...ghContainedEnv(h.home, { ...process.env, HOME: h.home }, { systemd: true, tmux: true }), NWS_SRC: CCD, NWS_SNIP: `${WS_ADD} cmd_ws_add demo eng-1234 --title` } });
      expect(r.status, 'a valueless --title ran past the wall clock').toBe(1);
      expect(r.stderr).toContain('usage: ccd ws-add');
      nothingCreated('eng-1234');
    });

    /** Re-defines `_reg_set` so ONE field's write fails and every other runs the real one. */
    const failing = (field: string): string =>
      `eval "$(declare -f _reg_set | sed '1s/^_reg_set/_reg_set_real/')"; `
      + `_reg_set() { [[ "$2" == ${field} ]] && return 1; _reg_set_real "$@"; }; `;

    it.each(['named', 'title'])('a failed %s write WARNS and the workspace still lands — silence would leave a human name open to the sweep', (field) => {
      h.makeRepo('demo');
      const r = run(`${WS_ADD} ${failing(field)} cmd_ws_add --title "$T" demo eng-1234`, { T: 'ENG-1234 - Fix' });
      expect(r.status, r.stderr).toBe(0);
      expect(r.stderr).toContain(`ccd: warn: could not write ${home}/.cc-sessions/${ID}.${field}`);
      expect(h.reg(ID, field)).toBeNull();
      expect(h.reg(ID, 'uuid')).not.toBeNull();
    });
  });

  // ── --wrapper: the operator's account, honoured through placement AND the post-worktree re-take ───────────────
  describe('--wrapper places on the named account and refuses, never falls back', () => {
    const ID = 'demo-eng-1234';

    it('lands on the named lane although another is strictly the least loaded, and the registry still says so after the post-worktree step', () => {
      h.makeRepo('demo');
      claudeBCheapest();
      // THE CONTROL: the same fixture, no --wrapper, picks claude-b — so what follows cannot pass by coincidence.
      expect(wsAdd('demo ctrl-one').status).toBe(0);
      expect(h.reg('demo-ctrl-one', 'wrapper')).toBe('claude-b');
      const r = wsAdd('--wrapper claude-d demo eng-1234');
      expect(r.status, r.stderr).toBe(0);
      // `wrapper` is written AFTER the re-pick (B2): re-picking there would overwrite the choice with claude-b.
      expect(h.reg(ID, 'wrapper')).toBe('claude-d');
      expect(h.reg(ID, 'home')).toBe('claude-d');
    });

    it('the equals form and a position after the positionals bind the same lane', () => {
      h.makeRepo('demo');
      claudeBCheapest();
      expect(wsAdd('--wrapper=claude-a demo one-one').status).toBe(0);
      expect(h.reg('demo-one-one', 'wrapper')).toBe('claude-a');
      expect(wsAdd('demo two-two --wrapper claude-d').status).toBe(0);
      expect(h.reg('demo-two-two', 'wrapper')).toBe('claude-d');
    });

    it('composes with --title: both are written', () => {
      h.makeRepo('demo');
      claudeBCheapest();
      expect(wsAdd('--title "$T" --wrapper claude-d demo eng-1234', { T: 'ENG-1234 - Fix' }).status).toBe(0);
      expect(h.reg(ID, 'wrapper')).toBe('claude-d');
      expect(h.reg(ID, 'title')).toBe('ENG-1234 - Fix');
    });

    it('--wrapper alone does not mark the workspace named', () => {
      h.makeRepo('demo');
      expect(wsAdd('--wrapper claude-d demo eng-1234').status).toBe(0);
      expect(h.reg(ID, 'named')).toBeNull();
      expect(h.reg(ID, 'title')).toBeNull();
    });

    it('the post-worktree step RE-VALIDATES the named lane: one that stops qualifying while the worktree is made dies with the EXISTS sentence', () => {
      h.makeRepo('demo');
      claudeBCheapest();
      // The lane is switched off in the window between the pre-flight and the re-take — the same window the
      // placement re-pick exists for. `git worktree add` is the act in that window.
      const switchOff = `git() { case "$*" in *"worktree add"*) : > "$HOME/.cc-sessions/claude-d-disabled" ;; esac; command git "$@"; }; `;
      const r = run(`${WS_ADD} ${switchOff} cmd_ws_add --wrapper claude-d demo eng-1234`);
      expect(r.status, r.stderr).toBe(1);
      expect(r.stderr).toContain('--wrapper refused');
      expect(r.stderr).toContain('claude-d:disabled');
      expect(r.stderr).toContain(`The worktree ${home}/worktrees/demo/eng-1234 and the branch ws/eng-1234 EXIST and no registry row names them`);
      // It did NOT fall back to claude-b, and no row was written.
      expect(h.reg(ID, 'uuid')).toBeNull();
      expect(h.reg(ID, 'wrapper')).toBeNull();
      expect(fs.existsSync(path.join(home, 'worktrees', 'demo', 'eng-1234'))).toBe(true);
    });

    describe('a lane that cannot take it is refused with the lane\'s reason, and nothing exists afterwards', () => {
      const refuses = (args: string, reason: string): void => {
        const r = wsAdd(args);
        expect(r.status, r.stderr).toBe(1);
        expect(r.stderr).toContain('ccd: --wrapper refused');
        expect(r.stderr).toContain(reason);
        expect(r.stderr).toContain('nothing was touched');
        nothingCreated('eng-1234');
      };

      it('an overflow (non-home-able) lane, even with its wrapper installed and enabled', () => {
        h.makeRepo('demo');
        install('gpt');
        refuses('--wrapper gpt demo eng-1234', 'gpt:not-home-able');
      });

      it('a lane the roster does not know', () => {
        h.makeRepo('demo');
        refuses('--wrapper nosuch demo eng-1234', 'nosuch:not-home-able');
      });

      it('an auth-dead (condemned) lane — the operator named it, so it is not placed on silently', () => {
        h.makeRepo('demo');
        markAuthDead('claude-d');
        refuses('--wrapper claude-d demo eng-1234', 'claude-d:auth-dead');
      });

      it('a disabled lane', () => {
        h.makeRepo('demo');
        disable('claude-d');
        refuses('--wrapper claude-d demo eng-1234', 'claude-d:disabled');
      });

      it('a lane with no wrapper installed', () => {
        h.makeRepo('demo');
        fs.rmSync(path.join(home, '.local', 'bin', 'claude-d'));
        refuses('--wrapper claude-d demo eng-1234', 'claude-d:missing');
      });

      it('a lane outside the project\'s pool', () => {
        h.makeRepo('demo');
        seedAccountsSh(home, POOLED_TEST_ROSTER);
        plantPoolEpoch(home, POOL_BY_ID);
        tagPool('demo', 'pool-b');
        refuses('--wrapper claude demo eng-1234', 'claude:pool=pool-a');
        // …and the pool's own lane is still welcome: the refusal is the pool rule, not the flag.
        expect(wsAdd('--wrapper claude-b demo eng-1234').status).toBe(0);
        expect(h.reg(ID, 'wrapper')).toBe('claude-b');
      });

      it('a project whose pool tag nobody can read — named by tag:, as the placement refusal names it', () => {
        h.makeRepo('demo');
        tagPool('demo', 'Pool a');
        refuses('--wrapper claude-d demo eng-1234', `tag:malformed ${home}/.cc-sessions/pools/demo`);
      });
    });

    describe('the class gate applies ONLY to an explicit --route class=, and never degrades a rung', () => {
      /** claude-d is past the seven-day ceiling, which makes `opus` unservable there — and `opus` is the coordinator
       *  row's default class, the one nobody typed. A precondition, asserted: without it the cases below would
       *  prove nothing about the gate. */
      const claudeDPastCeiling = (): void => {
        writeLimits('claude-d', 5, 98);
        for (const w of ['claude', 'claude-a', 'claude-b']) writeLimits(w, 5, 5);
        expect(run('_class_gate claude-d opus; echo "rc=$?"').stdout.trim()).toBe('rc=1');
        expect(run('_class_gate claude-b opus; echo "rc=$?"').stdout.trim()).toBe('rc=0');
      };

      it('an explicit class the lane cannot serve is refused — not placed one rung down, not placed elsewhere', () => {
        h.makeRepo('demo');
        claudeDPastCeiling();
        const r = wsAdd('--route class=opus --wrapper claude-d demo eng-1234');
        expect(r.status, r.stderr).toBe(1);
        expect(r.stderr).toContain('ccd: --wrapper refused');
        expect(r.stderr).toContain('claude-d:class=opus-unservable');
        nothingCreated('eng-1234');
      });

      it('the coordinator row\'s default class (nobody typed it) does NOT refuse the operator\'s pick', () => {
        h.makeRepo('demo');
        claudeDPastCeiling();
        const r = wsAdd('--wrapper claude-d demo eng-1234');
        expect(r.status, r.stderr).toBe(0);
        expect(h.reg(ID, 'wrapper')).toBe('claude-d');
      });

      it('an explicit class the lane serves is placed on it', () => {
        h.makeRepo('demo');
        claudeDPastCeiling();
        const r = wsAdd('--route class=opus --wrapper claude-b demo eng-1234');
        expect(r.status, r.stderr).toBe(0);
        expect(h.reg(ID, 'wrapper')).toBe('claude-b');
        expect(h.reg(ID, 'class')).toBe('opus');
      });
    });

    describe('the flag itself is validated like --actor, above everything that creates', () => {
      it.each([
        ['a blank lane', '   ', '--wrapper must be non-blank'],
        ['an empty lane', '', '--wrapper must be non-blank'],
        ['a lane with a control character', 'claude\td', '--wrapper must not contain control characters'],
        ['a 513-byte lane', 'a'.repeat(513), '--wrapper is longer than 512 bytes'],
      ])('refuses %s', (_n, lane, sentence) => {
        h.makeRepo('demo');
        const r = wsAdd('--wrapper "$W" demo eng-1234', { W: lane });
        expect(r.status, r.stderr).toBe(1);
        expect(r.stderr).toContain(sentence);
        nothingCreated('eng-1234');
      });

      it('refuses a second --wrapper', () => {
        h.makeRepo('demo');
        for (const args of ['--wrapper claude --wrapper claude-d demo eng-1234', '--wrapper=claude --wrapper claude-d demo eng-1234']) {
          const r = wsAdd(args);
          expect(r.status, args).toBe(1);
          expect(r.stderr, args).toContain('usage: ccd ws-add');
          nothingCreated('eng-1234');
        }
      });

      it('as the FINAL token it refuses with the usage line rather than hanging', () => {
        h.makeRepo('demo');
        const r = spawnSyncGroup('bash', ['-c', 'source "$NWS_SRC"; eval "$NWS_SNIP"'], { encoding: 'utf8', cwd: h.home, timeout: 30_000,
          env: { ...ghContainedEnv(h.home, { ...process.env, HOME: h.home }, { systemd: true, tmux: true }), NWS_SRC: CCD, NWS_SNIP: `${WS_ADD} cmd_ws_add demo eng-1234 --wrapper` } });
        expect(r.status, 'a valueless --wrapper ran past the wall clock').toBe(1);
        expect(r.stderr).toContain('usage: ccd ws-add');
        nothingCreated('eng-1234');
      });
    });
  });

  // ── caps: the server sends neither flag to a box that does not advertise it ───────────────────────────────
  describe('ccd caps advertises both flags', () => {
    it('lists ws-title-v1 and ws-wrapper-v1', () => {
      const caps = h.sh('cmd_caps').split('\n');
      expect(caps).toContain('ws-title-v1');
      expect(caps).toContain('ws-wrapper-v1');
    });
  });
});
