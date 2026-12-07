// The `select` job's entry point (spec §3-§4, §6, contract Task 9). This is
// the ONE place that turns a GitHub Actions trigger into what the rest of the
// pipeline runs: it decides the mode from the event (`decideMode`), and for
// any mode that needs a real per-file answer (`selected`, or a `refresh`
// trace list) it calls Task 5's `selectTests` against Task 4's `TestMap` and
// Task 6's `planShards`/`toMatrix` — no selection rule is duplicated here.
// It is deliberately the only module in `.github/ci/` that touches
// `$GITHUB_OUTPUT`/`$GITHUB_STEP_SUMMARY`, so every other module stays a pure
// library callable from a test without an Actions runner.
//
// Two conditions are refused outright — the process exits non-zero with no
// output written, so the `select` job fails and `test (server)` goes red —
// because each would otherwise produce a GREEN run that tested nothing, or the
// wrong thing: a live-test list that cannot be read or is empty (`full` with
// zero files skips every shard, and a skip with count 0 is a pass), and a
// live test path no list can carry (`UNSAFE_TEST_PATH`: whitespace — every
// matrix joins its files with spaces, so such a path would split into two
// filters that match nothing — a control character, a double quote or a
// backslash; final review FR-2). Non-ASCII names pass and run.
import { execFileSync } from 'node:child_process';
import { readFileSync, appendFileSync, mkdirSync, writeFileSync, existsSync } from 'node:fs';
import { randomBytes } from 'node:crypto';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { readMap, FAILED_UNDER_TRACE } from './testmap.mjs';
import { readChanges, liveTestFiles, unsafeTestPaths, gitExistsAt, selectTests, gitStaleChanges, selectIgnoringUncertainty, uncertainTests, vitestFollows, RULE_NAMES } from './select-tests.mjs';
import { planMacosShards, planShards, planTraceBatch, toMatrix, PROFILES, serverProfile } from './shards.mjs';
import { queueScope } from './reach.mjs';

/** @typedef {import('./testmap.mjs').TestMap} TestMap */
/** @typedef {import('./select-tests.mjs').Selection} Selection */

/**
 * @typedef {{ tests: 'selected'|'full'|'none', trace: 'none'|'refresh'|'rebuild', skip: boolean }} ModeDecision
 */

/**
 * Maps a trigger to a mode (spec §3's table, restated exactly by
 * CONTRACT.md Task 9). Pure and total — every unrecognised combination
 * falls through to the same `full/none` the manual escape hatch uses, so a
 * misconfigured caller gets the SAFE answer, never a silent no-op.
 *
 * Order is significant, and matches the contract's own listing:
 *   1. `merge_group`                             -> full / none: the queue is where the whole suite runs (operator
 *                                                 ruling 2026-10-25, which replaced 2026-09-28's "a queue run runs
 *                                                 what a pull request runs"). ONE exception, `queueDocsOnly` (D-7868,
 *                                                 the operator's direction of 2026-11-03): a docs-only group
 *                                                 (reach.mjs `queueScope('server', …)` answers `selected`) answers
 *                                                 selected / none, the selection a pull request runs for it.
 *   1b. `pull_request`                           -> selected / none — or full / none with `inputMode === 'full'`,
 *                                                 which ci.yml passes when the change touches `.github/` (a
 *                                                 plain-bash check, so a PR cannot talk its own selector out of a
 *                                                 full run) or the PR carries the `full-ci` label.
 *   2. `inputMode === 'refresh'`                 -> none / refresh (ci.yml passes it on the refresh schedule, and a
 *                                                 manual dispatch can; D-6769)
 *   3. `schedule`                                -> fullGreen ? none/none/skip : full/rebuild
 *   4. `inputMode === 'full'`                    -> full / none
 *   5. `inputMode === 'rebuild'`                  -> none / rebuild
 *   6. anything else                              -> full / none
 *
 * @param {{ event: string, inputMode?: string, fullGreen: boolean, queueDocsOnly?: boolean }} args
 * @returns {ModeDecision}
 */
export function decideMode({ event, inputMode, fullGreen, queueDocsOnly = false }) {
  if (event === 'merge_group') return { tests: queueDocsOnly ? 'selected' : 'full', trace: 'none', skip: false };
  if (event === 'pull_request') {
    return inputMode === 'full'
      ? { tests: 'full', trace: 'none', skip: false }
      : { tests: 'selected', trace: 'none', skip: false };
  }
  if (inputMode === 'refresh' || (event === 'push' && !inputMode)) {
    return { tests: 'none', trace: 'refresh', skip: false };
  }
  if (event === 'schedule') {
    return fullGreen
      ? { tests: 'none', trace: 'none', skip: true }
      : { tests: 'full', trace: 'rebuild', skip: false };
  }
  if (inputMode === 'full') {
    return { tests: 'full', trace: 'none', skip: false };
  }
  if (inputMode === 'rebuild') {
    return { tests: 'none', trace: 'rebuild', skip: false };
  }
  return { tests: 'full', trace: 'none', skip: false };
}

/**
 * What a trigger can never answer (ruling T2), checked on decideMode's answer before anything runs: a pull
 * request, and a merge-queue run (landing-order wave 2), always runs server tests (never `none`), a
 * merge-queue run never a SELECTION (operator ruling 2026-10-25: the queue runs everything) unless its group is
 * docs-only (`queueDocsOnly`, D-7868), and a
 * schedule, a refresh push or a rebuild never runs a
 * per-file SELECTION (they run everything or nothing). A violation is a bug in this module; the CLI refuses it.
 * @param {string} event @param {string | undefined} inputMode @param {'selected'|'full'|'none'} tests
 * @param {boolean} [queueDocsOnly]
 * @returns {string | null}
 */
export function modeInvariantViolation(event, inputMode, tests, queueDocsOnly = false) {
  if ((event === 'pull_request' || event === 'merge_group') && tests === 'none') return `a ${event} answered tests: none`;
  if (event === 'merge_group' && tests === 'selected' && !queueDocsOnly) return 'a merge_group answered tests: selected';
  if (tests === 'selected' && (event === 'schedule' || (event === 'push' && !inputMode) || inputMode === 'refresh' || inputMode === 'rebuild')) {
    return `a ${inputMode === 'rebuild' || inputMode === 'refresh' ? inputMode : event} answered tests: selected`;
  }
  return null;
}

/** Every live server test file, or a thrown `Error` saying why there is no
 *  usable list — see the file header for why these refuse rather than fall
 *  back: every mode's matrices are built from this list, so there is no
 *  `full` to fall back TO without it.
 *  @param {string} repoDir @returns {string[]} */
function liveTestsOrRefuse(repoDir) {
  let live;
  try {
    live = liveTestFiles(repoDir);
  } catch (e) {
    const msg = e && e.message ? String(e.message) : String(e);
    throw new Error(`select.mjs: cannot list the live server tests in ${repoDir}: ${msg}`);
  }
  if (live.length === 0) {
    throw new Error(`select.mjs: no live server test files under server/test in ${repoDir}`);
  }
  const unsafe = unsafeTestPaths(live);
  if (unsafe.length > 0) {
    throw new Error('select.mjs: a live test path contains whitespace, a control character, a double quote or a backslash, '
      + `which the space-joined shard lists and the one-per-line list files cannot carry: ${unsafe.map((f) => JSON.stringify(f)).join(', ')}`);
  }
  return live;
}

/**
 * The real, per-file answer (spec §6): read the map, diff it against `HEAD`,
 * and run `selectTests`. Every failure along the way — an unreadable/
 * malformed map, a `map.sha` no longer reachable from this checkout, a git
 * command that fails for any other reason — is caught HERE and turned into
 * `{ mode: 'full', reason }` (spec §6.3's "the selector itself hits any
 * internal error ... emits mode full with the reason — it never answers
 * nothing"), so nothing above this function needs its own try/catch.
 *
 * @param {string} repoDir
 * @param {string | undefined} mapFile
 * @param {string[]} liveTests every live server test file (already computed
 *   by the caller, so this never re-reads it)
 * @param {string | undefined} baseRef a pull request's base (`origin/main`):
 *   the change is then what the PR itself changed since its merge base, not
 *   everything since the map's commit, so a day-old map no longer selects the
 *   whole suite. What main changed between the map's commit and the merge base
 *   (the drift) is passed to `selectTests` too: a record it touched is
 *   uncertain, selected when the PR's own change hits it and otherwise listed in
 *   `queued`. The merge queue (no baseRef) still diffs from `map.sha`, and its
 *   full run is what tests everything left to it.
 * @returns {{ selection: Selection, map: TestMap | null, retrace?: { selection: Selection, uncertain: ReturnType<typeof uncertainTests> } }}
 *   `retrace` is what a REFRESH traces from: the selection without its uncertain-means-full answer, and the uncertain
 *   records themselves.
 */
/** A record the trace wrote unknown because the test FAILED under it (vitest exited non-zero, or the per-file deadline
 *  killed it): its read set is what the run reached, not nothing. @param {import('./testmap.mjs').TestRecord} rec */
const failedUnderTrace = (rec) => FAILED_UNDER_TRACE.test(rec.why ?? '');

/** The map's selection for the changed paths vitest cannot relate (`vitestFollows` false): the test files, sorted, or
 *  `'full'` when the map cannot bound them (one of them is a full trigger: the baseline reads it). No such path: `[]`.
 *  A test that FAILED under the trace (its trace exited non-zero or timed out) is judged by what its trace recorded,
 *  not selected always (D-7780, `unknownByRecord`): a change to a path it recorded reading, or under a directory it
 *  linked, still selects it; one it never recorded (a doc, a PWA file, another test's fixture) leaves it to the merge
 *  queue's full run, as an all-TypeScript change already does. A test that reads `.git` (the installer, updater and
 *  doctor suites copy the tree) and the floor's unknowns are still selected always. Measured 2026-11-02 over the 309
 *  fast runs of 2026-10-30 to 11-02: 268 changed such a path, and each ran the ten failed-under-trace suites (the five
 *  tick-diet equivalence suites, about 1,730 s of the 1,900 s, two of them ten-minute shards of their own).
 *  @param {{ map: TestMap, changes: import('./select-tests.mjs').Change[], liveTests: string[], existsAt: (ref: string, p: string) => boolean }} args
 *  @returns {string[] | 'full'} */
export function untracedSelection({ map, changes, liveTests, existsAt }) {
  const unfollowed = changes.filter((c) => !vitestFollows(c.path));
  if (unfollowed.length === 0) return [];
  const sel = selectIgnoringUncertainty({ map, changes: unfollowed, liveTests, existsAt, unknownByRecord: failedUnderTrace });
  if (sel.mode === 'full') return 'full';
  return [...new Set(sel.tests.map((t) => t.file))].sort();
}

/** What the `untraced` output says for a pull request: the list as JSON, or `full` when nothing bounds it — the map
 *  is unusable and some changed path is one vitest cannot follow (fast-plan.mjs then falls back to select's own
 *  selection). Not a pull request: empty.
 *  @param {{ isPr: boolean, untraced: string[] | 'full' | undefined, changedPaths: string[] | null }} args @returns {string} */
export function untracedOutput({ isPr, untraced, changedPaths }) {
  if (!isPr) return '';
  if (untraced === 'full') return 'full';
  if (Array.isArray(untraced)) return JSON.stringify(untraced);
  if (changedPaths && changedPaths.every(vitestFollows)) return '[]';
  return 'full';
}

function computeRealSelection(repoDir, mapFile, liveTests, baseRef) {
  try {
    // No map is the ordinary first-run state (no trusted main artifact yet),
    // not a read error: say so, and say where it looked.
    if (!mapFile) {
      return { selection: { mode: 'full', reason: 'map: no map restored (select.mjs was given no --map)' }, map: null };
    }
    if (!existsSync(mapFile)) {
      return { selection: { mode: 'full', reason: `map: no map restored at ${mapFile}` }, map: null };
    }
    const mapResult = readMap(mapFile);
    if (!mapResult.ok) {
      return { selection: { mode: 'full', reason: `map: ${mapResult.reason}` }, map: null };
    }
    const map = mapResult.map;
    // Only a map from this tree's own history: its commit must be an ancestor of HEAD (exit 1 = it is not;
    // anything else — an unknown commit — throws and falls back below). A pull request diffs from its merge
    // base, so the map's age is not a question there: it only has to be a map.
    let from = map.sha;
    /** @type {import('./select-tests.mjs').Change[] | null | undefined} */
    let drift;
    if (baseRef) {
      from = execFileSync('git', ['merge-base', baseRef, 'HEAD'], { cwd: repoDir, encoding: 'utf8' }).trim();
      // main's own changes from the map to the merge base; null when the map is not in the merge base's history,
      // so nothing says what main changed (selectTests then counts every mapped record as uncertain).
      try {
        execFileSync('git', ['merge-base', '--is-ancestor', map.sha, from], { cwd: repoDir, stdio: 'pipe' });
        drift = readChanges(repoDir, map.sha, from);
      } catch (e) {
        if (e && /** @type {{ status?: number }} */ (e).status === 1) drift = null;
        else throw e;
      }
    } else {
      try {
        execFileSync('git', ['merge-base', '--is-ancestor', map.sha, 'HEAD'], { cwd: repoDir, stdio: 'pipe' });
      } catch (e) {
        if (e && /** @type {{ status?: number }} */ (e).status === 1) {
          return { selection: { mode: 'full', reason: `map: ${map.sha} is not an ancestor of HEAD` }, map: null };
        }
        throw e;
      }
    }
    const changes = readChanges(repoDir, from, 'HEAD');
    const existsAt = gitExistsAt(repoDir);
    const staleChanges = gitStaleChanges(repoDir, map);
    const selection = selectTests({ map, changes, liveTests, existsAt, staleChanges, queueRunsUnmapped: !!baseRef, drift });
    const retrace = {
      selection: selectIgnoringUncertainty({ map, changes, liveTests, existsAt }),
      uncertain: uncertainTests({ map, liveTests, staleChanges, existsAt }),
    };
    // The fast run's other half (operator ruling 2026-10-28): what the map selects for the changed paths vitest's
    // import graph cannot follow (select-tests.mjs vitestFollows). fast-plan.mjs adds it to vitest's related tests.
    const untraced = baseRef ? untracedSelection({ map, changes, liveTests, existsAt }) : undefined;
    return { selection, map, retrace, untraced };
  } catch (e) {
    const msg = e && e.message ? String(e.message) : String(e);
    return { selection: { mode: 'full', reason: `selector error: ${msg || 'unknown error'}` }, map: null };
  }
}

/** The checked-out commit's sha, '' when git cannot say. @param {string} repoDir @returns {string} */
function headSha(repoDir) {
  try {
    return execFileSync('git', ['rev-parse', 'HEAD'], { cwd: repoDir, stdio: 'pipe' }).toString().trim();
  } catch {
    return '';
  }
}

/** The commit time of `sha` in ms, 0 when git does not know it (so an unknown stamp sorts as the oldest).
 *  @param {string} repoDir @param {string} sha */
function commitTimeMs(repoDir, sha) {
  try {
    return Number(execFileSync('git', ['show', '-s', '--format=%ct', sha], { cwd: repoDir, stdio: 'pipe' }).toString().trim()) * 1000 || 0;
  } catch {
    return 0;
  }
}

/** A refresh's trace candidates in the order to trace them: first the tests that are new, changed or never traced
 *  (a record for them is the most missing), then everything else oldest-stamp first, so each refresh moves the
 *  stalest records. Selected tests and uncertain ones, once each.
 *  @param {string} repoDir @param {TestMap} map @param {string[]} liveTests
 *  @param {Selection} selection @param {Array<{ file: string, tracedAt: string | null }>} uncertain @returns {string[]} */
export function refreshPriority(repoDir, map, liveTests, selection, uncertain) {
  /** @type {Set<string>} */
  const first = new Set();
  /** @type {Set<string>} */
  const all = new Set();
  if (selection.mode === 'full') {
    for (const f of liveTests) all.add(f);
  } else {
    for (const t of selection.tests) { all.add(t.file); if (t.rule === 1) first.add(t.file); }
  }
  for (const u of uncertain) { all.add(u.file); if (u.tracedAt === null) first.add(u.file); }
  const times = new Map();
  const stampTime = (f) => {
    const at = map.tests[f]?.tracedAt ?? map.sha;
    if (!times.has(at)) times.set(at, commitTimeMs(repoDir, at));
    return times.get(at);
  };
  const rank = (f) => (first.has(f) ? 0 : 1);
  return [...all].sort((a, b) => rank(a) - rank(b) || (rank(a) === 1 ? stampTime(a) - stampTime(b) : 0) || (a < b ? -1 : a > b ? 1 : 0));
}

/** The map's age warning: the map is older than `thresholdMs` (5 h: the refresh runs every three hours and takes up
 *  to about an hour, so a map this far behind means refreshes are not finishing; D-7747). Aged by the time it was
 *  built, else by its commit's time. Null when it is not old, and null when main has not moved past it (`unseen` 0):
 *  a refresh that finds main where the map is skips, so an old map of an unchanged main is current, not stale.
 *  @param {TestMap} map @param {number} nowMs @param {number} commitMs the map commit's time, 0 when unknown
 *  @param {number} [thresholdMs] @param {number | null} [unseen] the commits on main after the map's sha, null when
 *  unknown @returns {string | null} */
export function staleMapWarning(map, nowMs, commitMs, thresholdMs = 5 * 3_600_000, unseen = null) {
  if (unseen === 0) return null;
  const builtMs = map.builtAt ? Date.parse(map.builtAt) : commitMs;
  if (!builtMs) return null;
  const age = nowMs - builtMs;
  if (age <= thresholdMs) return null;
  return `the map is ${Math.floor(age / 3_600_000)} h old (older than ${thresholdMs / 3_600_000} h): the refresh is not finishing, so selection leans on a stale map`;
}

/** How many commits `mainRef` has after `sha`; null when git cannot say (either is unknown here).
 *  @param {string} repoDir @param {string} sha @param {string | undefined} mainRef @returns {number | null} */
export function commitsAfter(repoDir, sha, mainRef) {
  if (!sha || !mainRef) return null;
  try {
    const n = Number(execFileSync('git', ['rev-list', '--count', `${sha}..${mainRef}`], { cwd: repoDir, stdio: 'pipe' }).toString().trim());
    return Number.isInteger(n) ? n : null;
  } catch {
    return null;
  }
}

/** Markdown for `$GITHUB_STEP_SUMMARY` (spec §6.4's reason table, plus the
 *  mode/trace/fallback context a human needs to diagnose a later miss from
 *  this table alone). In shadow mode `selection` is still the REAL,
 *  would-be selection — only the matrices differ (contract: "the table is
 *  the would-be selection and the matrices carry ALL live tests").
 *  @param {{ event: string, inputMode: string|undefined, decide: ModeDecision, testsOut: string, shadowFlag: boolean, fallback: string, selection: Selection|null, mapSha: string, fileCount: number, notes?: string[] }} args
 *  @returns {string} */
function renderSummary({ event, inputMode, decide, testsOut, shadowFlag, fallback, selection, mapSha, fileCount, notes = [] }) {
  const lines = ['## CI test selection', ''];
  lines.push(`- event: \`${event}\`${inputMode ? ` (input mode: \`${inputMode}\`)` : ''}`);
  lines.push(`- tests: \`${testsOut}\`${shadowFlag ? ' — shadow: matrices below carry ALL live tests' : ''}`);
  lines.push(`- trace: \`${decide.trace}\``);
  if (mapSha) lines.push(`- map: \`${mapSha}\``);
  if (fallback) lines.push(`- fallback reason: ${fallback}`);
  for (const n of notes) lines.push(`- ${n}`);
  lines.push('');
  if (selection && selection.mode === 'selected') {
    if (selection.tests.length === 0) {
      lines.push('_no server test file is affected by this change_');
    } else {
      lines.push('| rule | test | changed path |', '|---|---|---|');
      for (const t of selection.tests) {
        lines.push(`| ${t.rule} ${RULE_NAMES[t.rule]} | \`${t.file}\` | \`${t.path}\` |`);
      }
    }
  } else if (testsOut === 'none') {
    lines.push('_nothing to run — mode \`none\`_');
  } else if (testsOut === 'full') {
    lines.push(`_full run — ${fileCount} server test file(s)_`);
  }
  return lines.join('\n') + '\n';
}

/** Appends every `[name, value]` pair to `$GITHUB_OUTPUT` in the delimited
 *  form GitHub Actions requires for a value that may contain a newline (every
 *  matrix here is JSON on one line, but the reason strings are free text) —
 *  or, when unset (a local/test invocation), prints the same to stdout so
 *  the CLI is still inspectable without a runner.
 *  @param {Record<string, string>} outputs */
function writeOutputs(outputs) {
  const lines = [];
  for (const [name, value] of Object.entries(outputs)) {
    const delim = `ghadelim_${randomBytes(8).toString('hex')}`;
    lines.push(`${name}<<${delim}`, String(value), delim);
  }
  const text = lines.join('\n') + '\n';
  const file = process.env.GITHUB_OUTPUT;
  if (file) {
    appendFileSync(file, text);
  } else {
    process.stdout.write(text);
  }
}

/** @param {string} md */
function writeSummary(md) {
  const file = process.env.GITHUB_STEP_SUMMARY;
  if (file) appendFileSync(file, md);
}

function parseArgs(argv) {
  const out = {};
  for (let i = 0; i < argv.length; i += 2) {
    const key = argv[i];
    if (!key || !key.startsWith('--')) continue;
    out[key.slice(2)] = argv[i + 1];
  }
  return out;
}

/** True when the selection holds a test the node floor runs. `floorListFile` lists them server-relative
 *  (`test/x.test.ts`), one per line; selection files carry the `server/` prefix. An unreadable list, or no
 *  selection to read, answers true.
 *  @param {string} floorListFile @param {Selection | null} selection */
function floorListHit(floorListFile, selection) {
  if (!selection) return true;
  let listed;
  try {
    listed = readFileSync(floorListFile, 'utf8').split('\n').map((l) => l.trim()).filter(Boolean);
  } catch {
    return true;
  }
  if (listed.length === 0) return true;
  const chosen = new Set(selection.tests.map((t) => t.file));
  return listed.some((f) => chosen.has(`server/${f}`) || chosen.has(f));
}

/** Whether a merge-queue group is docs-only (D-7868): reach.mjs `queueScope('server', …)` over the group's change,
 *  `base` (the queue's base sha) to HEAD. Undiffable, or no base: false, the full run.
 *  @param {string} repoDir @param {string | undefined} base @returns {boolean} */
function queueGroupDocsOnly(repoDir, base) {
  if (!base) return false;
  try {
    const from = execFileSync('git', ['merge-base', base, 'HEAD'], { cwd: repoDir, encoding: 'utf8' }).trim();
    const changed = execFileSync('git', ['diff', '--name-only', '--no-renames', from, 'HEAD'], { cwd: repoDir, encoding: 'utf8' }).split('\n');
    return queueScope('server', changed) === 'selected';
  } catch {
    return false;
  }
}

/** A pull request's changed paths from its merge base, for `untracedOutput` when the map gave no answer; null when
 *  they cannot be read (the safe answer then is `full`). @param {string} repoDir @param {string | undefined} base */
function prChangedPaths(repoDir, base) {
  if (!base) return null;
  try {
    const from = execFileSync('git', ['merge-base', base, 'HEAD'], { cwd: repoDir, encoding: 'utf8' }).trim();
    return readChanges(repoDir, from, 'HEAD').map((c) => c.path);
  } catch {
    return null;
  }
}

function main() {
  const opt = parseArgs(process.argv.slice(2));
  const repoDir = opt.repo ?? process.cwd();
  const event = opt.event ?? '';
  const inputMode = opt['input-mode'];
  const selectionMode = opt.selection ?? 'enforce';
  const fullGreen = opt['full-green'] === 'true';
  const mapFile = opt.map;
  const timesFile = opt.times;
  const traceListFile = opt['trace-list'];
  const floorListFile = opt['floor-list'];
  const floorStatic = opt['floor-static'] ?? 'true';

  let durations = null;
  if (timesFile) {
    try {
      durations = JSON.parse(readFileSync(timesFile, 'utf8'));
    } catch {
      durations = null;
    }
  }
  // The times the macOS shards recorded (`testtimes-macos`, D-9360). Absent or unreadable, the macOS plan is today's:
  // the Linux times scaled by its profile.
  let macosTimes = null;
  if (opt['macos-times']) {
    try {
      const parsed = JSON.parse(readFileSync(opt['macos-times'], 'utf8'));
      macosTimes = parsed !== null && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : null;
    } catch {
      macosTimes = null;
    }
  }

  // A docs-only merge-queue group selects as a pull request does, from the queue's base (D-7868).
  const queueDocsOnly = event === 'merge_group' && queueGroupDocsOnly(repoDir, opt.base);
  const decide = decideMode({ event, inputMode, fullGreen, queueDocsOnly });
  const violation = modeInvariantViolation(event, inputMode, decide.tests, queueDocsOnly);
  if (violation) throw new Error(`select.mjs: ${violation} — refusing (ruling T2)`);
  const liveTestsAll = liveTestsOrRefuse(repoDir);

  const needsRealSelection = decide.tests === 'selected' || decide.trace === 'refresh';
  // The change a selection diffs from its base: a pull request's, or a docs-only queue group's (D-7868).
  const byChange = event === 'pull_request' || queueDocsOnly;
  const realSel = needsRealSelection ? computeRealSelection(repoDir, mapFile, liveTestsAll, byChange ? opt.base : undefined) : null;

  let testsOut = decide.tests;
  let fallback = '';
  let mapSha = '';
  /** @type {Selection | null} */
  let selectionResult = null;

  if (decide.tests === 'selected') {
    if (realSel.selection.mode === 'full') {
      testsOut = 'full';
      fallback = realSel.selection.reason;
    } else {
      mapSha = realSel.map.sha;
      selectionResult = realSel.selection;
    }
  } else if (decide.trace === 'refresh') {
    // A usable map is always REFRESHED, even when the change forces everything (a pipeline edit, a lockfile): the
    // refresh is bounded, so the tests it cannot reach in one go are carried with their old stamp, and the build
    // that replaced the whole map would be the unbounded trace this fix removes.
    if (realSel.map) mapSha = realSel.map.sha;
    if (realSel.retrace && realSel.retrace.selection.mode === 'selected') selectionResult = realSel.retrace.selection;
    if (realSel.selection.mode === 'full') fallback = realSel.selection.reason;
  }

  const shadowFlag = testsOut === 'selected' && selectionMode === 'shadow';

  /** @type {string[]} */
  let testFileList;
  if (testsOut === 'none') {
    testFileList = [];
  } else if (testsOut === 'selected') {
    testFileList = shadowFlag ? [...liveTestsAll] : selectionResult.tests.map((t) => t.file);
  } else {
    testFileList = [...liveTestsAll];
  }

  // D-7747: a SCHEDULED refresh (`--skip-unmoved true`, which ci.yml passes on the refresh cron alone) traces nothing
  // when main's head is the newest map's own commit: nothing merged since that map, so a refresh would only re-trace
  // what it left unknown or deferred, and those stay selected (an unknown test always runs; a deferred one carries
  // its stamp, and a change to what it read makes it uncertain). A dispatched refresh never passes the flag: it forces.
  const mainSha = opt['skip-unmoved'] === 'true' && decide.trace === 'refresh' && realSel?.map ? headSha(repoDir) : '';
  const unmoved = mainSha !== '' && mainSha === realSel.map.sha;

  /** @type {string[]} */
  let traceList;
  /** @type {import('./shards.mjs').ShardPlan | null} */
  let tracePlan = null;
  /** @type {string[]} */
  let deferred = [];
  if (decide.trace === 'none') {
    traceList = [];
  } else if (decide.trace === 'refresh' && unmoved) {
    // D-7747: the scheduled refresh found main where the newest map is: no merge since, so nothing is traced.
    traceList = [];
  } else if (decide.trace === 'refresh') {
    // The candidates in priority order, as many as the trace shards' budget holds (planTraceBatch); the rest wait
    // for the next refresh, carried in the map with the stamp they have.
    const candidates = realSel.retrace
      ? refreshPriority(repoDir, realSel.map, liveTestsAll, realSel.retrace.selection, realSel.retrace.uncertain)
      : [...liveTestsAll];
    ({ plan: tracePlan, batch: traceList, deferred } = planTraceBatch(candidates, durations ?? {}, {
      shards: PROFILES.trace.max, budgetMs: PROFILES.trace.budgetMs, workers: PROFILES.trace.workers,
      scale: PROFILES.trace.scale, defaultMs: PROFILES.trace.defaultMs,
    }));
  } else {
    // rebuild: trace every live test (spec §5.3 / contract Task 9).
    traceList = [...liveTestsAll];
  }

  // The macOS budget follows the EVENT: a pull request keeps to 2 shards even when it fell back to full (the
  // organisation's 5 macOS slots are shared with every other PR); up to 20 only for the daily, dispatched or called
  // full run (D-8265, D-9360, overlord waves 343 and 349).
  const macosProfile = event !== 'pull_request' && testsOut === 'full' ? PROFILES.macosFull : PROFILES.macosSelected;

  // A dispatch's `workers` input (2 or 4) plans the server shards at that many vitest workers; every other event
  // keeps PROFILES.linux (serverProfile). Resolved before anything is written, so a refused count writes no matrix.
  const linuxProfile = serverProfile(event, opt.workers);
  const serverPlan = planShards(testFileList, durations, linuxProfile);
  const macosPlan = planMacosShards(testFileList, durations, macosTimes, macosProfile);
  // `durations ?? {}`, never null: trace-run.mjs takes an exact list and has
  // no --shard, so the trace plan must always be a real partition (LPT at
  // defaultMs when no duration is known), never the fallback that hands every
  // shard every file plus a vitest `i/n`.
  // A refresh's plan came from planTraceBatch above, bounded; a rebuild's is the whole suite over its own, wider
  // profile (D-7748).
  tracePlan ??= planShards(traceList, durations ?? {}, PROFILES.traceRebuild);

  // What this run MEANT to trace, for map-build: a refresh writes every one of
  // these that left no record as unknown instead of carrying its old entry.
  if (traceListFile) {
    mkdirSync(path.dirname(traceListFile), { recursive: true });
    writeFileSync(traceListFile, traceList.map((f) => `${f}\n`).join(''));
  }

  // D-6771: does the `node floor` leg need to run? Yes when the static inputs moved (ci.yml's pathspec, passed in),
  // when everything runs, or when the REAL selection (never the shadow list, which is every file) holds a file the
  // floor runs — the map records every file each test reads, so a change to a module a floor test imports selects
  // that test. No list given: the safe answer.
  const floor = floorStatic !== 'false' || !floorListFile || testsOut === 'full'
    || floorListHit(floorListFile, selectionResult);

  // A pull request leaves what the map cannot vouch for to the merge queue's full run (selectTests'
  // queueRunsUnmapped): say how many, so a light run that skipped them says so.
  const queued = selectionResult && selectionResult.mode === 'selected' ? selectionResult.queued : undefined;
  writeOutputs({
    floor: String(floor),
    tests: testsOut,
    trace: decide.trace,
    shadow: String(shadowFlag),
    count: String(testFileList.length),
    macos_count: String(testFileList.length),
    server_matrix: JSON.stringify(toMatrix(serverPlan)),
    macos_matrix: JSON.stringify(toMatrix(macosPlan)),
    trace_matrix: JSON.stringify(toMatrix(tracePlan)),
    trace_count: String(traceList.length),
    map_sha: mapSha,
    fallback,
    queued_count: String(queued ? queued.unmapped.length + queued.uncertain.length : 0),
    untraced: untracedOutput({ isPr: byChange, untraced: realSel?.untraced, changedPaths: byChange ? prChangedPaths(repoDir, opt.base) : null }),
  });

  /** @type {string[]} */
  const notes = [];
  if (unmoved) {
    notes.push(`refresh skipped: main has not moved since the newest map (\`${mainSha}\`), so nothing is traced; a dispatch with mode \`refresh\` forces one`);
  } else if (decide.trace === 'refresh') {
    notes.push(`refresh: ${traceList.length} test(s) traced this run, bounded to ${PROFILES.trace.budgetMs / 60_000} min per trace shard`);
    if (deferred.length > 0) notes.push(`deferred to a later refresh: ${deferred.length} test(s), carried with the stamp they have`);
    if (traceList.length === 0 && deferred.length > 0) {
      process.stdout.write(`::warning::no test fits one trace shard's ${PROFILES.trace.budgetMs / 60_000} min budget; ${deferred.length} deferred, nothing traced\n`);
    }
  }
  if (queued) {
    notes.push(`left to the merge queue: ${queued.unmapped.length} unmapped test(s) (no map entry, not touched by this change) and ${queued.uncertain.length} uncertain test(s) (a change to what its record read — after it was traced, or on main since the map — not hit by this change)`);
    // Named one by one, up to a cap, so a reviewer can see what the light run did not test.
    const QUEUED_LISTED = 100;
    const listed = [
      ...queued.uncertain.map((f) => `queued: \`${f}\` (${queued.why[f]})`),
      ...queued.unmapped.map((f) => `queued: \`${f}\` (no map entry)`),
    ];
    notes.push(...listed.slice(0, QUEUED_LISTED));
    if (listed.length > QUEUED_LISTED) notes.push(`queued: ${listed.length - QUEUED_LISTED} more not listed`);
    const total = queued.unmapped.length + queued.uncertain.length;
    if (total > 0) process.stdout.write(`::notice::this light run left ${total} server test(s) to the merge queue's full run (${queued.unmapped.length} unmapped, ${queued.uncertain.length} uncertain); the step summary lists them\n`);
  }
  if (linuxProfile !== PROFILES.linux) {
    notes.push(`server shards planned at ${linuxProfile.workers} vitest workers each (this dispatch's workers input; the profile's is ${PROFILES.linux.workers})`);
  }
  const nowMs = opt.now ? Date.parse(opt.now) : Date.now();
  // Main's head, where this run can name it: a pull request's base, or the checked-out main of a refresh.
  const mainRef = event === 'pull_request' ? opt.base : decide.trace === 'refresh' ? 'HEAD' : undefined;
  const mapAge = realSel?.map
    ? staleMapWarning(realSel.map, nowMs, commitTimeMs(repoDir, realSel.map.sha), undefined, commitsAfter(repoDir, realSel.map.sha, mainRef))
    : null;
  if (mapAge) {
    notes.push(`**warning: ${mapAge}**`);
    process.stdout.write(`::warning::${mapAge}\n`);
  }

  writeSummary(renderSummary({
    event, inputMode, decide, testsOut, shadowFlag, fallback,
    selection: selectionResult, mapSha, fileCount: testFileList.length, notes,
  }));
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    main();
  } catch (e) {
    console.error(e);
    process.exitCode = 1;
  }
}
