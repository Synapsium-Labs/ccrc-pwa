// ── ci.yml's SHAPE — the part of the pipeline no run of it can check ─────────
//
// Design 2026-09-23 §4.2: GitHub reports a job skipped by a conditional as
// SUCCESS, a job whose `needs:` failed is skipped, a workflow skipped by a
// `paths:` filter leaves its required checks PENDING forever, and a matrix
// skipped by a job-level `if:` never expands, so its `test (agent)` name
// never appears. Every one of those turns a broken pipeline into a green or
// a stuck required check, and none of them is visible from inside a run —
// the run that would notice is the run that did not happen. So the shape is
// pinned here, as text, the way build-release.test.ts pins the release
// workflows: line-anchored, per job block, never a bare substring a comment
// could satisfy.
//
// The reader is deliberately small (no YAML dependency — the select job
// runs before any `npm ci`, and this file should read the workflow the same
// way oss-metadata.test.ts's `jobBlocks` does). It goes red if it parses no
// jobs at all, so a layout change cannot make every assertion vacuous.

import { describe, it, expect } from 'vitest';
import { execFileSync, spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { chmodSync, existsSync, mkdirSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import path, { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { mkTmp } from './tmpHelpers.js';
import { RECORDS_FORMAT, readRecordsDir } from '../../.github/ci/testmap.mjs';
import { FOREIGN, queueScope } from '../../.github/ci/reach.mjs';
import { serverVerdict, fullVerdict } from '../../.github/ci/verdict.mjs';
import { isGreenFullSuiteJob } from '../../.github/ci/main-artifact.mjs';
import { RETRY_EVENTS, mayRetry } from '../../.github/ci/retry.mjs';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const read = (rel: string): string => readFileSync(join(REPO, rel), 'utf8');
const CI = '.github/workflows/ci.yml';
const DEPS = '.github/actions/server-deps/action.yml';
const MACOS = '.github/workflows/macos.yml';
const E2E = '.github/workflows/install-e2e.yml';

/** A top-level section — `key:` at column 0 through the line before the next
 *  column-0 key. Comments at column 0 end nothing. */
function section(yml: string, key: string): string {
  const lines = yml.split('\n');
  const start = lines.findIndex((l) => l === `${key}:` || l.startsWith(`${key}: `));
  expect(start, `${key}: not found at column 0`).toBeGreaterThan(-1);
  const out = [lines[start]];
  for (const l of lines.slice(start + 1)) {
    if (/^[A-Za-z]/.test(l)) break;
    out.push(l);
  }
  return out.join('\n');
}

/** job id → the raw text of its block (every line after its header up to the
 *  next two-space key). */
function jobs(yml: string): Map<string, string> {
  const body = section(yml, 'jobs').split('\n').slice(1);
  const acc = new Map<string, string[]>();
  let cur: string[] | null = null;
  for (const l of body) {
    const head = /^ {2}([A-Za-z][\w-]*):\s*$/.exec(l);
    if (head) {
      expect(acc.has(head[1]), `job id ${head[1]} appears twice`).toBe(false);
      cur = [];
      acc.set(head[1], cur);
      continue;
    }
    cur?.push(l);
  }
  const out = new Map([...acc].map(([id, block]) => [id, block.join('\n')]));
  expect(out.size, 'parsed no jobs at all').toBeGreaterThan(0);
  return out;
}

/** A job-level scalar key (four-space indent), or null when absent. */
function jobKey(block: string, key: string): string | null {
  const m = new RegExp(`^ {4}${key}: (.*)$`, 'm').exec(block);
  return m ? m[1] : null;
}

/** The ids a job `needs:`, from either the flow-list or the bare-scalar form. */
function needs(block: string): string[] {
  const v = jobKey(block, 'needs');
  if (v === null) return [];
  return v.replace(/^\[|\]$/g, '').split(',').map((s) => s.trim()).filter(Boolean).sort();
}

/** The merge queue's liveness step (D-9015), first in each long job. `queue-live.test.ts` pins it whole (its name,
 *  condition, token and script), so the pins here read a job without it. */
const QUEUE_LIVE_STEP = '      - name: queue group still live\n';
const withoutQueueLive = (block: string): string =>
  block.split(/^(?= {6}- )/m).filter((p) => !p.startsWith(QUEUE_LIVE_STEP)).join('');

/** Each step of a job, as the text from its `      - ` line to the next, the queue's liveness step set aside. */
function steps(block: string): string[] {
  const parts = withoutQueueLive(block).split(/^(?= {6}- )/m);
  return parts.filter((p) => /^ {6}- /.test(p));
}

function job(id: string): string {
  const b = jobs(read(CI)).get(id);
  expect(b, `ci.yml has no job \`${id}\``).toBeDefined();
  return b!;
}

/** A job of macos.yml, where the macOS legs live (operator ruling 2026-10-28). */
function macJob(id: string): string {
  const b = jobs(read(MACOS)).get(id);
  expect(b, `macos.yml has no job \`${id}\``).toBeDefined();
  return b!;
}

/** A job of install-e2e.yml, the install proof on clean machines (effortless install wave 11). */
function e2eJob(id: string): string {
  const b = jobs(read(E2E)).get(id);
  expect(b, `install-e2e.yml has no job \`${id}\``).toBeDefined();
  return b!;
}

/** The one step of `block` whose `name:` is `name`. */
function step(block: string, name: string): string {
  const found = steps(block).filter((st) => st.includes(`name: ${name}\n`));
  expect(found, `no step named "${name}"`).toHaveLength(1);
  return found[0];
}

/** A step's `run: |` script, dedented — the bytes the runner hands to bash. */
function runScript(st: string): string {
  const lines = st.split('\n');
  const at = lines.findIndex((l) => /^ {8}run: \|$/.test(l));
  expect(at, 'the step has no `run: |` block').toBeGreaterThan(-1);
  const body: string[] = [];
  for (const l of lines.slice(at + 1)) {
    if (l !== '' && !l.startsWith(' '.repeat(10))) break;
    body.push(l.slice(10));
  }
  return body.join('\n').trimEnd() + '\n';
}

/** The names of a job's steps that carry `continue-on-error` (comments aside); a job-level key reads as `(job)`. */
function softSteps(block: string): string[] {
  const code = (t: string): string => t.split('\n').filter((l) => !/^\s*#/.test(l)).join('\n');
  const out = steps(block).filter((st) => /continue-on-error/.test(code(st))).map((st) => /^ {6}- (?:name|uses): (.*)$/m.exec(st)![1]!);
  const head = block.split(/^(?= {4}steps:$)/m)[0] ?? '';
  return /continue-on-error/.test(code(head)) ? ['(job)', ...out] : out;
}

describe('ci.yml: the required checks cannot go missing (design 2026-09-23 §4.2)', () => {
  it('produces all four required names — test (server), test (agent), test (pwa), build-pwa', () => {
    const all = jobs(read(CI));
    // `test (server)` is a NAMED summary job now; the matrix keeps the other two.
    expect(jobKey(job('server'), 'name')).toBe('test (server)');
    expect(job('test'), 'the matrix must stay exactly [agent] — a new axis renames the check')
      .toMatch(/^ {8}package: \[agent\]$/m);
    expect(jobKey(job('test'), 'name'), 'a name: on the matrix renames `test (agent)`').toBeNull();
    // `test (pwa)` is the aggregate over the pwa shards (D-6768), named, not a matrix leg.
    expect(jobKey(job('pwa'), 'name')).toBe('test (pwa)');
    expect(all.has('build-pwa')).toBe(true);
    expect(jobKey(job('build-pwa'), 'name'), 'a name: on build-pwa renames the required check').toBeNull();
    // No second producer of a required name — two jobs reporting
    // `test (server)` would let the green one answer for the red one.
    const named = [...all.values()].map((b) => jobKey(b, 'name')).filter((n) => n !== null);
    for (const req of ['test (server)', 'test (agent)', 'test (pwa)', 'build-pwa']) {
      expect(named.filter((n) => n === req).length, `${req} is produced by more than one job`)
        .toBeLessThanOrEqual(1);
    }
  });

  it('the required matrix, build-pwa and the browser leg carry no job-level if: and no needs:', () => {
    // A job-level `if:` that skips the matrix means it never expands: no
    // `test (agent)` check exists, and the PR waits on it forever. A failed
    // `needs:` skips the job the same way. The browser leg is not a required
    // check, but full-suite reads a skipped need as red, so it obeys the same rule.
    for (const id of ['test', 'build-pwa', 'browser-pwa']) {
      expect(jobKey(job(id), 'if'), `${id} has a job-level if:`).toBeNull();
      expect(needs(job(id)), `${id} needs another job — its failure would skip a required check`).toEqual([]);
    }
    // The pwa shards and static checks report under the aggregate `test (pwa)`,
    // and they need the run's one install (D-6770) — but only behind
    // `!cancelled()`, so a failed `deps` costs them their own install and never
    // skips them (a skip would read as red in the aggregate). `select` lends
    // only its `docs_followup` answer (D-8396), behind the same `!cancelled()`:
    // a failed select answers nothing, and the job runs as before.
    for (const id of ['pwa-shard', 'pwa-static']) {
      expect(jobKey(job(id), 'if'), `${id}: a failed deps would skip it`).toBe('${{ !cancelled() }}');
      expect(needs(job(id)), `${id} needs something beyond the run's one install and select's follow-up answer`).toEqual(['deps', 'select']);
    }
  });

  it('the required legs and the browser leg skip by STEP, only on a refresh or a rebuild', () => {
    const leg = "${{ (github.event.schedule == '23 */3 * * *' || inputs.mode == 'refresh' || inputs.mode == 'rebuild') && 'skip' || 'run' }}";
    for (const id of ['test', 'pwa-shard', 'pwa-static', 'build-pwa', 'browser-pwa']) {
      expect(job(id), `${id}: the job-level leg switch`).toContain(`\n    env:\n      CCRC_LEG: ${leg}\n`);
      const s = steps(job(id));
      expect(s.length, `${id} parsed no steps`).toBeGreaterThan(0);
      for (const st of s) {
        // `if:` either on the step's own dash line or as its first-level key.
        //
        // A FURTHER `&&` IS ALLOWED, and nothing else is. A conjunct can only
        // narrow — `env.CCRC_LEG == 'run' && matrix.package == 'pwa'` still
        // skips on a refresh, which is the whole claim — so refusing it was
        // the regex being stricter than the rule it enforces. The three
        // @ccrc/ui steps on the pwa leg are exactly that shape, and this test
        // was red from the moment they landed. An `||` is NOT allowed: it
        // widens, and a step gated `|| true` would run on a refresh.
        expect(st, `${id}: a step runs even on a refresh:\n${st}`)
          .toMatch(/^(?: {6}- | {8})if: env\.CCRC_LEG == 'run'(?: && [^|\n]+)?$/m);
      }
    }
  });

  // storybook-a11y is advisory, so it skips WHOLE (a job-level `if:`) where
  // the required legs skip step by step — but on the very predicate their
  // `CCRC_LEG` switch reads, so an hourly refresh runs no test leg of any kind.
  // Derived from the `test` leg's own switch: change one predicate without the
  // other and this goes red.
  it('storybook-a11y skips on the required legs\' own refresh/rebuild predicate, and never on a merge-queue run', () => {
    const m = /\n {6}CCRC_LEG: \$\{\{ \((.+)\) && 'skip' \|\| 'run' \}\}\n/.exec(job('test'));
    expect(m, 'the test leg no longer spells its CCRC_LEG switch').not.toBeNull();
    // …and not on a docs-only follow-up push (D-8396), select's answer.
    expect(jobKey(job('storybook-a11y'), 'if'))
      .toBe(`github.event_name != 'merge_group' && !(${m![1]}) && needs.select.outputs.docs_followup != 'true'`);
    expect(needs(job('storybook-a11y'))).toEqual(['select']);
  });

  it('storybook-a11y runs only locked binaries — no npx, which fetches whatever is newest', () => {
    const s = steps(job('storybook-a11y'));
    expect(s.length, 'storybook-a11y parsed no steps').toBeGreaterThan(0);
    // Comment lines are not calls: the job's own comments name `npx` to say why it is absent.
    const code = (st: string): string => st.split('\n').filter((l) => !/^\s*#/.test(l)).join('\n');
    for (const st of s) expect(code(st), `storybook-a11y: an npx call:\n${st}`).not.toMatch(/\bnpx\b/);
    // A version pin is a deliberate edit, so a future bump reds it again
    // (D-6739: the pins name the majors #364 moved to).
    expect(job('storybook-a11y'), 'the checkout leaves its token behind')
      .toMatch(/^ {6}- uses: actions\/checkout@v7\n {8}with:\n {10}persist-credentials: false$/m);
  });

  // ONE AXE RUN PER SKIN (D-5093, its verification clause). The ids are read
  // from the catalogue itself, so a third skin added to SKINS reds here until
  // the job builds and tests it too. Each run is traced back through its port
  // to the build that port serves, and that build's STORYBOOK_SKIN must be the
  // run's id — Refined's is the unset default (`resolveSkin` of undefined).
  // "Unset" is checked, not assumed: STORYBOOK_SKIN may appear in ci.yml only
  // as an inline prefix on a build line, and the job never writes GITHUB_ENV,
  // so no job- or step-level `env:` (nor an env-file write) can turn the
  // default build into another skin. Each build names at most one output dir
  // and comes before the step that serves it; each run must also come after
  // the step that serves its port, and may be neither switched off nor told to ignore
  // its result (`if:` other than `!cancelled()`, `continue-on-error`, `||`).
  it('storybook-a11y builds and tests once per skin in the catalogue', () => {
    const src = read('ui/src/styles/skins.ts');
    const consts = new Map([...src.matchAll(/^export const (\w+) = '([a-z][\w-]*)' as const;$/gm)]
      .map((m) => [m[1], m[2]] as const));
    const cat = /^export const SKINS\b[^=]*= \[([\s\S]*?)^\];/m.exec(src);
    expect(cat, 'skins.ts no longer spells `export const SKINS … = [ … ];`').not.toBeNull();
    // Every `id:` in the body counts, whatever follows it: a quoted literal
    // (`id: 'nord'`) or any other spelling that is not an exported constant
    // fails here rather than being skipped (D-5093).
    const ids = [...cat![1].matchAll(/\bid:\s*([^,\s}]+)/g)].map((m) => {
      const id = /^\w+$/.test(m[1]) ? consts.get(m[1]) : undefined;
      expect(id, `SKINS names ${m[1]}, which is no string constant in skins.ts`).toBeDefined();
      return id!;
    });
    expect(ids.length, 'the catalogue parsed fewer than two skins').toBeGreaterThanOrEqual(2);
    const unset = consts.get('REFINED');
    expect(unset, 'skins.ts no longer declares REFINED, the unset default').toBeDefined();

    const code = (st: string): string => st.split('\n').filter((l) => !/^\s*#/.test(l)).join('\n');
    const s = steps(job('storybook-a11y')).map(code);
    const builds = new Map<string, string>(); // outDir -> skin id
    const builtAt = new Map<string, number>(); // outDir -> index of the step building it
    const served = new Map<string, string>(); // port -> outDir
    const waited = new Set<string>();
    const runs: string[] = []; // the port each test-storybook run reads
    const servedAt = new Map<string, number>(); // port -> index of the step serving it
    const runAt = new Map<string, number>(); // port -> index of the step testing it
    for (const [i, st] of s.entries()) {
      if (/\btest-storybook\b/.test(st)) {
        const cond = /^\s*-?\s*if: (.*)$/m.exec(st)?.[1].trim();
        if (cond !== undefined) {
          // !cancelled(), and since D-7868 the docs-only pull request's skip (`steps.reach`): nothing else.
          expect(['${{ !cancelled() }}', "steps.reach.outputs.skip != 'true'", "${{ !cancelled() && steps.reach.outputs.skip != 'true' }}"],
            `a test-storybook step is conditional on something other than !cancelled() and the docs-only skip:\n${st}`).toContain(cond);
        }
        expect(st, `a test-storybook step ignores its own result:\n${st}`).not.toMatch(/\bcontinue-on-error\b|\|\|/);
        // Exact-command anchor: a token blocklist misses `| tee`, `; exit 0`,
        // `set +e`, and coverage cuts like `--shard` or `--excludeTags`. Every
        // line of the step must be one of these three, whole, with nothing
        // after the URL.
        const odd = st.split('\n').filter((l) => l.trim() !== '' && !(
          /^\s*-?\s*if: \$\{\{ !cancelled\(\)(?: && steps\.reach\.outputs\.skip != 'true')? \}\}$/.test(l)
          || /^\s*-?\s*if: steps\.reach\.outputs\.skip != 'true'$/.test(l)
          || /^\s*-?\s*working-directory: ui$/.test(l)
          || /^\s*-?\s*run: npm run test-storybook -- --maxWorkers=2 --url http:\/\/127\.0\.0\.1:\d+$/.test(l)));
        expect(odd, `a test-storybook step holds more than the exact run:\n${st}`).toEqual([]);
      }
      for (const line of st.split('\n')) {
        if (/\bbuild-storybook\b/.test(line)) {
          const skin = /\bSTORYBOOK_SKIN=([\w-]+)/.exec(line)?.[1] ?? unset!;
          // One output flag per build: with two, the parser would read the
          // first while Storybook writes the last (F3b review, round 2).
          const outs = [...line.matchAll(/\s(?:-o|--output-dir)(?=[ =])/g)];
          expect(outs.length, `a build-storybook line names more than one output dir:\n${line}`).toBeLessThanOrEqual(1);
          const out = /\s(?:-o|--output-dir)[ =](\S+)/.exec(line)?.[1] ?? 'storybook-static';
          expect(builds.has(out), `two builds write ${out}`).toBe(false);
          builds.set(out, skin);
          builtAt.set(out, i);
        }
        // Each port is served once and locked: a second preview on the same
        // port, or one without --strictPort, lets one build answer for both
        // skins while the other server fails unseen in the background (F3b
        // follow-up, D-5093).
        if (/\bvite preview\b/.test(line)) {
          const pvOut = /\s--outDir[ =](\S+)/.exec(line)?.[1];
          const pvPort = /\s--port[ =](\d+)/.exec(line)?.[1];
          expect(pvOut !== undefined && pvPort !== undefined, `a vite preview line names no --outDir or no --port:\n${line}`)
            .toBe(true);
          expect(line, `a vite preview line does not pass --strictPort:\n${line}`).toMatch(/\s--strictPort\b/);
          expect(served.has(pvPort!), `port ${pvPort} is served twice`).toBe(false);
          served.set(pvPort!, pvOut!); servedAt.set(pvPort!, i);
        }
        if (/\bwait-on\b/.test(line)) for (const w of line.matchAll(/\btcp:127\.0\.0\.1:(\d+)/g)) waited.add(w[1]);
        const t = /\btest-storybook\b.*--url http:\/\/127\.0\.0\.1:(\d+)/.exec(line);
        if (t) { runs.push(t[1]); runAt.set(t[1], i); }
      }
    }
    const stray = code(read(CI)).split('\n')
      .filter((l) => /\bSTORYBOOK_SKIN\b/.test(l) && !/^\s*run: STORYBOOK_SKIN=[\w-]+ npm run build-storybook\b/.test(l));
    expect(stray, 'STORYBOOK_SKIN is set somewhere other than inline on a build line').toEqual([]);
    expect(code(job('storybook-a11y')), 'storybook-a11y writes GITHUB_ENV').not.toMatch(/\bGITHUB_ENV\b/);
    expect(runs.length, 'storybook-a11y does not run test-storybook once per skin').toBe(ids.length);
    const tested = runs.map((port) => {
      expect(waited.has(port), `no wait-on for port ${port}`).toBe(true);
      expect(runAt.get(port)! > (servedAt.get(port) ?? Infinity), `the run on port ${port} comes before the step serving it`)
        .toBe(true);
      const out = served.get(port);
      expect(out, `test-storybook reads port ${port}, which no vite preview serves`).toBeDefined();
      const skin = builds.get(out!);
      expect(skin, `port ${port} serves ${out}, which no build-storybook step writes`).toBeDefined();
      expect(builtAt.get(out!)! < servedAt.get(port)!, `${out} is built after the step that serves it on port ${port}`)
        .toBe(true);
      return skin!;
    });
    expect([...tested].sort(), 'the axe runs are not each pointed at a build made with that id')
      .toEqual([...ids].sort());
  });

  // WHEREVER pwa IS INSTALLED, ui MUST BE TOO (PR #346's red run).
  //
  // pwa consumes @ccrc/ui as SOURCE — `exports['.']` points at
  // `src/index.ts` — so anything that typechecks or bundles pwa reads
  // `../ui/src/**`. A bare specifier there is resolved from the IMPORTING
  // file's directory: Node and vite walk up from `ui/src/primitives/`, reach
  // `ui/`, and never look inside `pwa/node_modules`. No `ui/node_modules`,
  // no `react`, no `class-variance-authority` — reported as a type error or
  // an unresolvable import, never as the missing install it is.
  //
  // THREE PLACES needed it and only one had it, which is the shape of bug a
  // census catches and a comment does not. A developer box hides it
  // completely: `ui/node_modules` is already there.
  //
  // DERIVED, not listed: every workflow and every composite action is read,
  // so a fourth workflow that installs pwa is in the census the day it lands
  // (the release workflows install nothing themselves — build-release.sh
  // does, and the script census below holds it).
  it('every CI install of pwa is accompanied by an install of ui', () => {
    const installsPwa = (b: string): boolean =>
      /^ {6,8}working-directory: pwa$/m.test(b) && /npm ci/.test(b);
    const installsUi = (b: string): boolean =>
      /^ {6,8}working-directory: ui$/m.test(b) && /npm ci/.test(b);

    const workflows = readdirSync(join(REPO, '.github', 'workflows'))
      .filter((f) => /\.ya?ml$/.test(f)).sort();
    expect(workflows, 'the workflow scan went vacuous').toContain('ci.yml');
    const actions = readdirSync(join(REPO, '.github', 'actions'))
      .map((d) => `.github/actions/${d}/action.yml`)
      .filter((f) => existsSync(join(REPO, f)));
    expect(actions, 'the composite-action scan went vacuous').toContain(DEPS);

    const missing: string[] = [];
    let pwaInstalls = 0;
    for (const wf of workflows) {
      for (const [id, body] of jobs(read(`.github/workflows/${wf}`))) {
        if (!installsPwa(body)) continue;
        pwaInstalls += 1;
        if (!installsUi(body)) missing.push(`${wf} ${id}`);
      }
    }
    for (const action of actions) {
      const body = read(action);
      if (!installsPwa(body)) continue;
      pwaInstalls += 1;
      if (!installsUi(body)) missing.push(action);
    }

    // ci.yml's build-pwa and server-deps, at least (the matrix `test` job
    // installs `${{ matrix.package }}`, which this matcher cannot see — the
    // ordering test below holds that one): a census that finds no pwa install
    // at all is measuring nothing.
    expect(pwaInstalls, 'found no CI install of pwa — the matcher drifted from the YAML').toBeGreaterThanOrEqual(2);
    expect(missing, 'pwa reads ui SOURCE — install ui in the same job, before anything typechecks or bundles pwa')
      .toEqual([]);
  });

  // THE SAME RULE FOR EVERY SCRIPT THAT BUILDS pwa OUTSIDE CI — the omission
  // PR #346 actually shipped. The census above read the YAML and nothing
  // else, so it was green while `deploy/build-release.sh` (the release
  // builder both release workflows call), `deploy/deploy.sh`'s server lane
  // and `install.sh`'s checkout mode all ran `npm ci` in pwa with no ui
  // beside it: a clean release machine failed pwa's `tsc --noEmit && vite
  // build` on ui's first bare import, and every merge's prerelease stalled.
  //
  // Derived: every TRACKED shell script (a `.sh`, or a `#!` naming sh/bash) is
  // read, so a fifth script that installs pwa is in the census on arrival.
  // For each line that installs pwa (`cd <…>pwa && npm ci|install`), the ui
  // install (`cd <…>ui && npm ci`) must come EARLIER IN THE SAME LANE: the
  // backward walk stops, red, at a function header or at an `else`/`elif`/
  // `fi` LESS indented than the pwa line — the boundary of the branch that
  // holds it, so a ui install sitting in deploy.sh's agent lane cannot answer
  // for the server lane's pwa build. A nested if/fi between the two, at the
  // pwa line's own depth or deeper, is not a boundary.
  it('every SCRIPT that installs pwa installs ui first, in the same lane — the release builder, deploy.sh, install.sh', () => {
    const PWA = /\bcd\s+["']?(?:\$\{?ROOT\}?\/|\.\.\/|~\/[\w.-]+\/)?pwa["']?\s*&&\s*npm\s+(?:ci|install|i)\b/;
    const UI = /\bcd\s+["']?(?:\$\{?ROOT\}?\/|\.\.\/|~\/[\w.-]+\/)?ui["']?\s*&&\s*npm\s+ci\b/;
    const indent = (l: string): number => /^\s*/.exec(l)![0].length;
    const isComment = (l: string): boolean => /^\s*#/.test(l);

    const tracked = execFileSync('git', ['ls-files', '-z'], { cwd: REPO, encoding: 'utf8' })
      .split('\0').filter(Boolean);
    const scripts = tracked.filter((f) => {
      if (f.endsWith('.sh')) return true;
      if (/\.(?:[cm]?[jt]sx?|json|md|ya?ml|css|html|svg|png|py)$/.test(f)) return false;
      const abs = join(REPO, f);
      if (!existsSync(abs) || !statSync(abs).isFile()) return false;
      const head = readFileSync(abs, 'utf8').slice(0, 64);
      return /^#!.*\b(?:ba)?sh\b/.test(head);
    });

    const withPwa: string[] = [];
    const missing: string[] = [];
    for (const f of scripts) {
      const lines = read(f).split('\n');
      lines.forEach((l, i) => {
        if (isComment(l) || !PWA.test(l)) return;
        if (!withPwa.includes(f)) withPwa.push(f);
        const depth = indent(l);
        for (let j = i - 1; j >= 0; j -= 1) {
          const p = lines[j]!;
          if (p.trim() === '' || isComment(p)) continue;
          if (UI.test(p)) return;
          if (/^\s*(?:function\s+)?[\w-]+\s*\(\)\s*\{?\s*$/.test(p)) break;
          if (/^\s*(?:else|elif\b|fi\b)/.test(p) && indent(p) < depth) break;
        }
        missing.push(`${f}:${i + 1}`);
      });
    }

    expect(withPwa, 'the script scan went vacuous — the three known pwa builders were not found')
      .toEqual(expect.arrayContaining(['deploy/build-release.sh', 'deploy/deploy.sh', 'install.sh']));
    expect(missing, 'pwa reads ui SOURCE — `cd ui && npm ci` must precede this pwa install, in the same lane')
      .toEqual([]);
  });

  // The other half: in the `test` job the ORDER matters, not just the
  // presence. Installing ui after the suite has already run is what PR #346
  // actually did, and it fails exactly as if the step were absent.
  it('installs ui BEFORE the pwa suite runs, not after it', () => {
    const b = jobs(read(CI)).get('pwa-shard') ?? '';
    // ui's tree comes with the run's one install (server-deps, D-6770).
    const ui = b.indexOf('- uses: ./.github/actions/server-deps');
    const test = b.indexOf('./node_modules/.bin/vitest run');
    expect(ui, 'the pwa-shard job installs ui').toBeGreaterThan(-1);
    expect(test, 'the pwa-shard job runs vitest').toBeGreaterThan(-1);
    expect(ui, 'ui is installed after the suite — every pwa file fails at import')
      .toBeLessThan(test);
  });

  it('test (server) is a summary that fails closed: always() over select, the shards and the typecheck', () => {
    const b = job('server');
    expect(jobKey(b, 'if')).toBe('always()');
    // node-floor: the merge queue's gate on the floor (operator ruling 2026-10-28), a refusal step of its own.
    expect(needs(b)).toEqual(['fast-plan', 'node-floor', 'select', 'server-shard', 'server-typecheck']);
    expect(b).toContain("      - name: Refuse a node floor that did not succeed in the merge queue\n        if: github.event_name == 'merge_group' && needs.node-floor.result != 'success'\n        run: exit 1\n");
    expect(b).toMatch(/^ {8}run: node \.github\/ci\/verdict\.mjs server$/m);
    // The verdict reads these six and nothing else; a swapped pair (the
    // typecheck's result passed as the shards') would be green on a red shard.
    // EVENT comes from the workflow's own context: a pull request never
    // answers tests none (ruling T2).
    for (const line of [
      'SELECT_RESULT: ${{ needs.select.result }}',
      'TYPECHECK_RESULT: ${{ needs.server-typecheck.result }}',
      'SHARDS_RESULT: ${{ needs.server-shard.result }}',
      // A fast pull request is judged over fast-plan's count (operator ruling 2026-10-28); every other run over select's.
      "TESTS: ${{ needs.select.outputs.fast == 'true' && 'selected' || needs.select.outputs.tests }}",
      "COUNT: ${{ needs.select.outputs.fast == 'true' && needs.fast-plan.outputs.count || needs.select.outputs.count }}",
      'EVENT: ${{ github.event_name }}',
    ]) {
      expect(b, `test (server) no longer passes ${line}`).toMatch(new RegExp(`^ {10}${line.replace(/[$.{}()|]/g, '\\$&')}$`, 'm'));
    }
  });

  it('both verdicts are fronted by a script-free step that can only ADD red (ruling T1)', () => {
    // A no-op verdict.mjs (a slip in its entry guard) must not be able to turn
    // a red leg green: these steps read the job results directly and fail.
    const s = steps(job('server'))[0];
    expect(s).toBe(
      "      - name: Refuse a prerequisite that did not succeed (no script involved)\n"
      + "        if: needs.select.result != 'success' || contains(fromJSON('[\"failure\",\"cancelled\"]'), needs.server-shard.result) || contains(fromJSON('[\"failure\",\"cancelled\"]'), needs.server-typecheck.result) || (needs.select.outputs.fast == 'true' && needs.select.outputs.docs_followup != 'true' && needs.fast-plan.result != 'success')\n"
      + "        run: exit 1\n");
    const f = steps(job('full-suite'))[0];
    expect(f).toBe(
      "      - name: Refuse any leg that did not succeed (no script involved)\n"
      + "        if: contains(needs.*.result, 'failure') || contains(needs.*.result, 'cancelled') || (contains(needs.*.result, 'skipped') && needs.select.outputs.macos_off != 'true')\n"
      + "        run: exit 1\n");
  });

  it('no workflow-level paths: or paths-ignore: filter', () => {
    const on = section(read(CI), 'on');
    expect(on, 'a paths filter leaves the required checks Pending forever').not.toMatch(/^\s+paths(-ignore)?:/m);
  });

  it('no matrix built from select can be empty when its job runs', () => {
    // An empty `include` is a hard error ("Matrix vector does not contain any
    // values"), which would turn a docs-only PR's `count: 0` into a red shard.
    expect(jobKey(job('server-shard'), 'if')).toContain("needs.select.outputs.count != '0'");
    expect(jobKey(job('server-shard'), 'if')).toContain("needs.fast-plan.outputs.count != '0'");
    expect(jobKey(job('macos'), 'if')).toContain("needs.select.outputs.macos_count != '0'");
    expect(jobKey(job('trace-shard'), 'if')).toContain("needs.select.outputs.trace_count != '0'");
    expect(jobKey(job('map-build'), 'if')).toContain("needs.select.outputs.trace_count != '0'");
  });
});

describe('ci.yml: modes, concurrency and the selection switch (design 2026-09-23 §3, §4.3)', () => {
  it('triggers: pull_request, a daily and a three-hourly schedule, dispatch and call — both with a mode, and no push (D-6769, D-7747)', () => {
    const on = section(read(CI), 'on');
    expect(on, 'a push to main starts no run: the refresh is scheduled').not.toMatch(/^ {2}push:/m);
    expect(on).toMatch(/^ {2}pull_request:$/m);
    expect(on).toMatch(/^ {2}schedule:\n {4}- cron: '17 3 \* \* \*'\n {4}- cron: '23 \*\/3 \* \* \*'$/m);
    expect(on).toMatch(/^ {2}workflow_dispatch:\n {4}inputs:\n {6}mode:\n(?: {8}.*\n)*? {8}type: choice\n {8}options: \[full, rebuild, refresh\]\n {8}default: full$/m);
    expect(on).toMatch(/^ {2}workflow_call:\n {4}inputs:\n {6}mode:\n(?: {8}.*\n)*? {8}type: string$/m);
    expect(on, 'the stable gate reads this output').toMatch(/^ {8}value: \$\{\{ jobs\.full-suite\.outputs\.verdict \}\}$/m);
  });

  it('cancels superseded runs for pull requests only, in groups that carry the mode', () => {
    const c = section(read(CI), 'concurrency');
    expect(c).toMatch(/^ {2}cancel-in-progress: \$\{\{ github\.event_name == 'pull_request' \}\}$/m);
    const g = /^ {2}group: (.*)$/m.exec(c)?.[1] ?? '';
    // `ci-` first: when release-stable calls this file, the group is evaluated
    // in the CALLER's context, and a bare `${{ github.workflow }}` would be
    // `release-stable` — the caller's own group, a deadlock.
    expect(g).toMatch(/^ci-\$\{\{ github\.workflow \}\}-/);
    for (const part of ["format('pr-{0}', github.event.pull_request.number)", "'refresh'", 'inputs.mode']) {
      expect(g, `the group no longer carries ${part}`).toContain(part);
    }
  });

  it("a dispatch can ask for 2 or 4 vitest workers per server shard; select passes it on a dispatch alone, and the shards read the matrix's workers", () => {
    const src = read(CI);
    const on = section(src, 'on');
    const dispatch = /^ {2}workflow_dispatch:\n((?: {4}.*\n)*)/m.exec(on)?.[1] ?? '';
    expect(dispatch).toMatch(/^ {6}workers:\n(?: {8}.*\n)*? {8}type: choice\n {8}options: \['2', '4'\]\n {8}default: '2'$/m);
    // A called run (release-stable) declares no workers input, so it always plans at the profile's.
    const call = /^ {2}workflow_call:\n((?: {4}.*\n)*)/m.exec(on)?.[1] ?? '';
    expect(call).not.toMatch(/^ {6}workers:/m);
    const sel = step(job('select'), 'Select');
    expect(sel).toContain("INPUT_WORKERS: ${{ github.event_name == 'workflow_dispatch' && inputs.workers || '' }}");
    expect(sel).toContain('if [ -n "$INPUT_WORKERS" ]; then args+=(--workers "$INPUT_WORKERS"); fi');
    expect(step(job('server-shard'), 'Test')).toContain('WORKERS: ${{ matrix.workers }}');
    // A 2-worker and a 4-worker dispatch on the same ref run side by side: GitHub keeps one pending run per group.
    const g = /^ {2}group: (.*)$/m.exec(section(src, 'concurrency'))?.[1] ?? '';
    expect(g).toContain("inputs.workers && format('-w{0}', inputs.workers) || ''");
    // A 4-worker run's file times are measured four to a runner: they never become the durations every other run
    // packs its 2-worker shards by.
    const timesIf = jobKey(job('times-build'), 'if');
    expect(timesIf).toContain("inputs.workers != '4'");
    expect(timesIf).toContain("needs.select.outputs.tests == 'full' && github.ref == 'refs/heads/main'");
  });

  it('CCRC_SELECTION is defined exactly once, at the top level, and select reads it', () => {
    const src = read(CI);
    const defs = src.match(/^\s*CCRC_SELECTION:.*$/gm) ?? [];
    expect(defs, 'one line flips shadow to enforce — a second definition would shadow it').toHaveLength(1);
    expect(section(src, 'env')).toMatch(/^ {2}CCRC_SELECTION: (shadow|enforce)$/m);
    expect(job('select')).toContain('--selection "$CCRC_SELECTION"');
  });

  it('select asks for contents: read and actions: read, and nothing else', () => {
    // actions: read — to list and download the trusted main artifacts the map and durations come from, and to
    // list the workflow runs and jobs that say whether main's head already carries a green full-suite (FR-1).
    expect(job('select')).toMatch(/^ {4}permissions:\n {6}contents: read\n {6}actions: read\n(?! {6}[a-z-]+:)/m);
    // Nothing reads check runs any more: the evidence is a trusted RUN, not a check's name.
    expect(read(CI)).not.toMatch(/checks:|check-runs|--jq/);
  });

  it('the least-privilege comment names every job that asks for more than contents: read (FR-6)', () => {
    // Derived, not listed: every job with a `permissions:` block of its own, against the top comment's census.
    const own = [...jobs(read(CI))].filter(([, b]) => /^ {4}permissions:$/m.test(b)).map(([id]) => id).sort();
    expect(own).toEqual(['build-pwa', 'fast-plan', 'macos', 'macos-probe', 'map-build', 'select']);
    const comment = /^# Least privilege, stated rather than inherited[\s\S]*?(?=^permissions:)/m.exec(read(CI))?.[0] ?? '';
    expect(comment, 'the least-privilege comment is gone').not.toBe('');
    for (const id of own) {
      expect(comment, `the comment does not name ${id}`).toContain(`\`${id}\``);
      // build-pwa asks for attestations: read instead (M8.16); the grant covers this repository's attestations, not the library's (see the census at the top of ci.yml).
      const block = id === 'build-pwa'
        ? /^ {4}permissions:\n {6}contents: read\n {6}attestations: read\n(?! {6}[a-z-]+:)/m
        : /^ {4}permissions:\n {6}contents: read\n {6}actions: read\n(?! {6}[a-z-]+:)/m;
      expect(job(id), `${id} asks for more than its stated permissions`).toMatch(block);
    }
    expect(comment).toContain('Six jobs ask for more than this');
  });

  it("release-stable's call to ci.yml grants every permission a called job asks for (a job asking for more fails the run before it starts)", () => {
    // GitHub checks every called job's permissions when the run starts, a skipped one's too, so a single job that
    // asks for more than the caller grants makes the whole promotion a startup_failure, the gate included.
    // Derived, not listed: every job of ci.yml and of the macos.yml and install-e2e.yml it calls in turn.
    const grantOf = (block: string): Map<string, string> => {
      const m = /^ {4}permissions:\n((?: {6}[a-z-]+: (?:read|write|none)\n?)+)/m.exec(block);
      return new Map([...(m?.[1] ?? '').matchAll(/^ {6}([a-z-]+): (read|write|none)$/gm)].map((x) => [x[1], x[2]]));
    };
    const asked = new Map<string, string>();
    for (const yml of [read(CI), read(MACOS), read(E2E)]) {
      for (const [, b] of jobs(yml)) {
        for (const [k, v] of grantOf(b)) if (v !== 'none' && asked.get(k) !== 'write') asked.set(k, v);
      }
    }
    expect(asked.get('contents'), 'the derivation found no job permissions (the guard would be vacuous)').toBe('read');
    const full = jobs(read('.github/workflows/release-stable.yml')).get('full') ?? '';
    expect(full, "release-stable's full job is gone").toContain('uses: ./.github/workflows/ci.yml');
    const granted = grantOf(full);
    for (const [k, v] of asked) {
      const g = granted.get(k);
      expect(g === 'write' || g === v, `release-stable's full call does not grant ${k}: ${v}`).toBe(true);
    }
  });

  it('probe-macos runs on a dispatch of macos.yml and the daily schedule only — never on a pull request or a push, and never gating a called or dispatched full run', () => {
    // macos.yml (operator rulings 2026-10-28 and 2026-11-02): a direct run (a dispatch), or a call that asks with `probe: true`.
    expect(jobKey(macJob('probe-macos'), 'if')).toBe("github.workflow == 'macos' || inputs.probe");
    expect(jobKey(job('macos-probe'), 'if')).toBe("github.event_name != 'merge_group' && github.event_name == 'schedule' && github.event.schedule != '23 */3 * * *'");
    expect(job('macos-probe')).toMatch(/^ {6}probe: true$/m);
    // The call full-suite needs never asks for the probe; the probe's call is needed by nothing.
    expect(job('macos')).not.toMatch(/probe:/);
    for (const [id, b] of jobs(read(CI))) expect(needs(b), `${id} must not wait on the probe`).not.toContain('macos-probe');
  });

  it('the macOS legs are off the merge path and off the push: macos.yml runs when called (the daily run is their nightly) or dispatched, never on a push, a schedule of its own, a pull request or a queue run', () => {
    // Re-pointed 2026-11-02 from "runs on a push to main": 56 of the 65 per-push runs were red and held the
    // organisation's macOS slots the daily run and release-stable's gate need. ci.yml's daily run already calls both
    // legs, so a schedule here would run the same suite twice a night.
    const on = section(read(MACOS), 'on');
    expect(on).not.toMatch(/^ {2}(push|schedule):/m);
    expect(on).toMatch(/^ {2}workflow_dispatch:$/m);
    expect(on).toMatch(/^ {2}workflow_call:$/m);
    expect(on).not.toMatch(/pull_request|merge_group/);
    expect(read(CI)).not.toMatch(/runs-on: macos/);
    expect(jobKey(job('macos'), 'if')).toContain("github.event_name != 'merge_group' && github.event_name != 'pull_request'");
    // Dispatches on one ref coalesce, never cancelled (the group itself is pinned in the next case).
    expect(section(read(MACOS), 'concurrency')).toContain('cancel-in-progress: false');
  });

  it("macos.yml's group is keyed on the ref for a dispatch, so two branches' dispatches never replace each other, and a called run keeps a group of its own", () => {
    // Found by run 4962: one group for every dispatch, with cancel-in-progress false, keeps one running and one
    // pending run, and a newer dispatch replaces the pending one, so parallel branches' dispatches cancelled each
    // other. The group is evaluated here for each kind of run, the way GitHub renders `format` and `&& ||`.
    const g = /^ {2}group: (.*)$/m.exec(section(read(MACOS), 'concurrency'))?.[1] ?? '';
    const m = /^ci-macos-\$\{\{ github\.workflow == 'macos' && (.+?) \|\| (format\(.+\)) \}\}$/.exec(g);
    expect(m, `the group reads 'ci-macos-' + (direct ? A : B): ${g}`).not.toBeNull();
    type Ctx = Record<string, string>;
    const render = (expr: string, ctx: Ctx): string => {
      const f = /^format\('([^']*)'((?:, [\w.]+)*)\)$/.exec(expr);
      if (f) {
        const args = f[2].split(', ').slice(1).map((a) => {
          expect(a in ctx, `the context names ${a}`).toBe(true);
          return ctx[a];
        });
        return f[1].replace(/\{(\d+)\}/g, (_, i: string) => args[Number(i)]);
      }
      const lit = /^'([^']*)'$/.exec(expr);
      if (lit) return lit[1];
      expect(expr in ctx, `the context names ${expr}`).toBe(true);
      return ctx[expr];
    };
    const [, direct, called] = m!;
    const dispatch = (ref: string): string =>
      `ci-macos-${render(direct, { 'github.ref': ref, 'github.run_id': String(Math.random()) })}`;
    const call = (runId: string): string =>
      `ci-macos-${render(called, { 'github.ref': 'refs/heads/main', 'github.run_id': runId, 'inputs.tests': 'true', 'inputs.probe': 'true' })}`;
    // Two branches' dispatches: two groups, so neither replaces the other's pending run.
    expect(dispatch('refs/heads/ws/a')).not.toBe(dispatch('refs/heads/ws/b'));
    // Two dispatches of one branch: one group, so they coalesce (and the run id does not split them).
    expect(dispatch('refs/heads/ws/a')).toBe(dispatch('refs/heads/ws/a'));
    // A dispatch on main and the daily run's call on main never share a group.
    expect(dispatch('refs/heads/main')).not.toBe(call('4242'));
    expect(call('4242')).not.toBe(call('4243'));
    expect(section(read(MACOS), 'concurrency')).toContain('cancel-in-progress: false');
  });

  it('every job declares a deadline between 1 and 60 minutes (a call of a reusable workflow carries none: its jobs do)', () => {
    for (const [id, b] of [...jobs(read(CI)), ...jobs(read(MACOS)), ...jobs(read(E2E))]) {
      if (/^ {4}uses: \.\/\.github\/workflows\/[\w-]+\.yml$/m.test(b)) continue;
      const m = /^ {4}timeout-minutes: (\d+)$/m.exec(b);
      expect(m, `job ${id} has no timeout-minutes`).not.toBeNull();
      expect(Number(m![1]), `job ${id}`).toBeGreaterThan(0);
      expect(Number(m![1]), `job ${id}`).toBeLessThanOrEqual(60);
    }
  });

  it('install-e2e.yml names its jobs and every one declares a deadline between 1 and 60 minutes', () => {
    const all = jobs(read(E2E));
    expect([...all.keys()].sort()).toEqual(['linux', 'macos', 'release', 'times']);
    for (const [id, b] of all) {
      const m = /^ {4}timeout-minutes: (\d+)$/m.exec(b);
      expect(m, `install-e2e job ${id} has no timeout-minutes`).not.toBeNull();
      expect(Number(m![1]), `install-e2e job ${id}`).toBeGreaterThan(0);
      expect(Number(m![1]), `install-e2e job ${id}`).toBeLessThanOrEqual(60);
    }
  });
});

describe('ci.yml: every select output a job reads is one select declares (design 2026-09-23 §4.1)', () => {
  it('each needs.select.outputs.X is declared in select\'s outputs, as steps.select.outputs.X', () => {
    const src = read(CI);
    const used = [...new Set([...src.matchAll(/needs\.select\.outputs\.([a-z_]+)/g)].map((m) => m[1]))].sort();
    const outputs = /^ {4}outputs:\n((?: {6}.*\n)+)/m.exec(job('select'));
    expect(outputs, 'select declares no outputs').not.toBeNull();
    const declared = new Map([...outputs![1].matchAll(/^ {6}([a-z_]+): \$\{\{ steps\.select\.outputs\.([a-z_]+) \}\}$/gm)].map((m) => [m[1], m[2]]));
    for (const [name, from] of declared) expect(from, `select output ${name} reads another step output`).toBe(name);
    for (const name of used) expect(declared.has(name), `needs.select.outputs.${name} is read but select does not declare it`).toBe(true);
    expect(used).toContain('trace_count');
  });
});

describe('ci.yml: the map\'s inputs and outputs (design 2026-09-23 §5.3-§5.5)', () => {
  it('map-build refreshes against the map select diffed from (its select-inputs artifact), never a fresh fetch', () => {
    // A refresh racing the daily rebuild's publish would otherwise diff one
    // map and carry entries from another.
    const b = job('map-build');
    expect(b, 'map-build must not fetch a map of its own').not.toContain('main-artifact.mjs --repo "$REPO" --repo-id "$REPO_ID" --name testmap\n            run_id');
    expect(step(b, 'Fetch what select handed over')).not.toMatch(/^ {8}if:/m);
    expect(step(b, 'Fetch what select handed over')).toMatch(/^ {10}name: select-inputs\n {10}path: \$\{\{ runner\.temp \}\}\/select-inputs$/m);
    const build = runScript(step(b, 'Build the map'));
    expect(build).toContain('--old "$RUNNER_TEMP/select-inputs/testmap.json"');
    // The refresh is told what select MEANT to trace, not what arrived: a test
    // whose trace went missing is written unknown, never carried stale.
    expect(build).toContain('--traced "$RUNNER_TEMP/select-inputs/traced.txt"');
    // --map always names the fetch path, so select.mjs can say "no map restored at <path>" when none was fetched.
    // Outside the checkout (final review FR-4): a pull request can commit `.ci-cache/testmap.json` into the tree.
    expect(runScript(step(job('select'), 'Select'))).toContain('args=(--repo "$GITHUB_WORKSPACE" --event "$EVENT" --base "$BASE" --selection "$CCRC_SELECTION" --full-green "$FULL_GREEN" --map "$RUNNER_TEMP/ci-cache/testmap.json" --trace-list "$RUNNER_TEMP/ci-cache/traced.txt")\n');
    expect(runScript(step(job('select'), 'Select'))).toContain('if [ -f "$RUNNER_TEMP/ci-cache/testtimes.json" ]; then args+=(--times "$RUNNER_TEMP/ci-cache/testtimes.json"); fi\n'
      + 'if [ -f "$RUNNER_TEMP/ci-cache/testtimes-macos.json" ]; then args+=(--macos-times "$RUNNER_TEMP/ci-cache/testtimes-macos.json"); fi\n');
    expect(step(job('select'), 'Hand the map to map-build')).toMatch(/^ {10}path: \|\n {12}\$\{\{ runner\.temp \}\}\/ci-cache\/testmap\.json\n {12}\$\{\{ runner\.temp \}\}\/ci-cache\/traced\.txt\n {12}\$\{\{ runner\.temp \}\}\/ci-cache\/testmap\.artifact$/m);
    // Handed over whenever anything is traced: a build needs the fetched map too, to tell news from old failures.
    expect(step(job('select'), 'Hand the map to map-build')).toMatch(/^ {8}if: steps\.select\.outputs\.trace != 'none'$/m);
  });

  it('map-build runs after a FAILED trace shard too, and the shard keeps whatever records it wrote', () => {
    expect(jobKey(job('map-build'), 'if')).toContain("(needs.trace-shard.result == 'success' || needs.trace-shard.result == 'failure')");
    expect(jobKey(job('map-build'), 'if')).toMatch(/^always\(\) && /);
    // A failed Trace step (a crashed trace-run, a runner problem) must still upload what it wrote, or map-build
    // counts a missing shard and writes no map at all.
    expect(step(job('trace-shard'), 'Keep the records')).toMatch(/^ {8}if: always\(\)$/m);
  });

  it('a trace shard hands trace-run exactly its matrix row\'s files and worker count — no split of its own', () => {
    const st = step(job('trace-shard'), 'Trace');
    expect(st).toMatch(/^ {10}WORKERS: \$\{\{ matrix\.workers \}\}$/m);
    expect(runScript(st)).toBe('echo "$FILES" | tr \' \' \'\\n\' > "$RUNNER_TEMP/trace.txt"\n'
      + 'node .github/ci/trace-run.mjs --repo "$GITHUB_WORKSPACE" --files "$RUNNER_TEMP/trace.txt" --out "$RUNNER_TEMP/records.json" --jobs "$WORKERS" --timeout 1560\n');
  });

  it('map-build keeps the map it built as an artifact, so a replay can fetch it (gh run download -n testmap)', () => {
    expect(step(job('map-build'), 'Keep the map as an artifact')).toMatch(/^ {10}name: testmap\n {10}path: \$\{\{ runner\.temp \}\}\/ci-cache\/testmap\.json\n/m);
  });

  it('times-build merges the durations from the workspace root — the times CLI makes keys relative to its cwd', () => {
    const st = step(job('times-build'), 'Merge the durations');
    expect(st, 'a working-directory would make every key server-relative').not.toMatch(/working-directory:/);
    expect(runScript(st)).toContain('node .github/ci/shards.mjs times --out "$RUNNER_TEMP/ci-cache/testtimes.json" "${reports[@]}"');
  });
});

// D-6740: download-artifact v5 and later extract a `pattern:` download that
// matches ONE artifact straight into its path, with no `<name>/` directory;
// several still land one directory each. Both readers are run here, as the
// runner runs them, against both layouts.
describe('ci.yml: times-build reads a single-artifact pattern download too (D-6740)', () => {
  function merge(layout: Record<string, string>): { status: number | null, stdout: string, argv: string, rt: string } {
    const ws = mkTmp('ccrc-ci-times-');
    const rt = join(ws, 'rt');
    for (const [rel, body] of Object.entries(layout)) {
      mkdirSync(path.dirname(join(rt, 'times', rel)), { recursive: true });
      writeFileSync(join(rt, 'times', rel), body);
    }
    mkdirSync(join(rt, 'times'), { recursive: true });
    const bin = fakeBin({ node: 'printf "%s\\n" "$@" > "$NODE_LOG"' });
    const log = join(ws, 'node.log');
    const r = runStep(step(job('times-build'), 'Merge the durations'), ws, { PATH: `${bin}:${process.env.PATH}`, RUNNER_TEMP: rt, NODE_LOG: log });
    return { status: r.status, stdout: r.stdout, argv: existsSync(log) ? readFileSync(log, 'utf8') : '', rt };
  }
  const head = (rt: string): string => `.github/ci/shards.mjs\ntimes\n--out\n${rt}/ci-cache/testtimes.json\n`;

  it('one artifact, extracted straight into the path: shards.mjs is handed times/times.json', () => {
    const r = merge({ 'times.json': '{}' });
    expect(r.status, r.stdout).toBe(0);
    const rt = r.rt;
    expect(r.argv).toBe(`${head(rt)}${rt}/times/times.json\n`);
  });

  it('two artifacts, one directory each: shards.mjs is handed both, and nothing else', () => {
    const r = merge({ 'times-1/times.json': '{}', 'times-2/times.json': '{}' });
    expect(r.status, r.stdout).toBe(0);
    const rt = r.rt;
    expect(r.argv).toBe(`${head(rt)}${rt}/times/times-1/times.json\n${rt}/times/times-2/times.json\n`);
  });

  it('a times.json in the path beside per-artifact directories is not handed a second time', () => {
    const r = merge({ 'times.json': '{}', 'times-1/times.json': '{}', 'times-2/times.json': '{}' });
    expect(r.status, r.stdout).toBe(0);
    expect(r.argv).toBe(`${head(r.rt)}${r.rt}/times/times-1/times.json\n${r.rt}/times/times-2/times.json\n`);
  });

  it('no times.json in either layout fails the step, and shards.mjs is never handed an unmatched glob', () => {
    const r = merge({ 'times-1/other.json': '{}' });
    expect(r.status).toBe(1);
    expect(r.stdout).toContain('::error::no shard left a times.json');
    expect(r.argv, 'shards.mjs never ran').toBe('');
  });
});

// D-9360, D-9361: the macOS shards record their own file times, macos.yml's times-macos-build merges them into
// `testtimes-macos`, and both planners hand them to select.mjs.
describe('macos.yml: the macOS shards record their times, and the plan reads them (D-9360)', () => {
  const minutes = (block: string, indent: number): number => {
    const m = new RegExp(`^ {${indent}}timeout-minutes: (\\d+)$`, 'm').exec(block);
    expect(m, 'no timeout-minutes').not.toBeNull();
    return Number(m![1]);
  };
  /** An upload-artifact `pattern:` as the anchored glob it is: `*` any run of characters, the rest literal. */
  const globOf = (pattern: string): RegExp =>
    new RegExp(`^${pattern.split('*').map((s) => s.replace(/[.+?^${}()|[\]\\]/g, '\\$&')).join('.*')}$`);

  it('the Test step\'s deadline is below the job\'s, so a long shard fails the step and is not cancelled', () => {
    const jb = macJob('test-macos');
    const stepMin = minutes(step(jb, 'Test'), 8);
    expect(stepMin).toBeGreaterThan(0);
    expect(stepMin, 'the setup and the upload must fit after a cut step').toBeLessThanOrEqual(minutes(jb, 4) - 10);
  });

  it('every shard keeps its times, whatever the Test step did, as macos-times-<shard>', () => {
    const keep = step(macJob('test-macos'), 'Keep the durations');
    expect(keep).toMatch(/^ {8}if: always\(\)$/m);
    expect(keep).toMatch(/^ {8}uses: actions\/upload-artifact@v7$/m);
    expect(keep).toMatch(/^ {10}name: macos-times-\$\{\{ matrix\.shard \}\}\n {10}path: \$\{\{ runner\.temp \}\}\/times\.json\n/m);
  });

  it('ci.yml\'s times-build pattern matches a Linux shard\'s upload and never a macOS one (D-9361)', () => {
    // A called run uploads onto its caller's run, so the daily run carries both; a match would fold the Mac's times
    // into the Linux durations.
    const pattern = /^ {10}pattern: (\S+)\n {10}path: \$\{\{ runner\.temp \}\}\/times$/m.exec(job('times-build'))?.[1];
    expect(pattern).toBe('times-*');
    const linux = globOf(pattern!);
    expect(linux.test('times-3')).toBe(true);
    expect(linux.test('macos-times-3')).toBe(false);
    const mac = /^ {10}pattern: (\S+)\n {10}path: \$\{\{ runner\.temp \}\}\/macos-times$/m.exec(macJob('times-macos-build'))?.[1];
    expect(mac).toBe('macos-times-*');
    expect(globOf(mac!).test('macos-times-3')).toBe(true);
    expect(globOf(mac!).test('times-3')).toBe(false);
  });

  it('times-macos-build merges on a Mac, from the workspace root, whenever the tests ran, and publishes testtimes-macos', () => {
    const b = macJob('times-macos-build');
    expect(needs(b)).toEqual(['test-macos']);
    expect(jobKey(b, 'if')).toBe("always() && (needs.test-macos.result == 'success' || needs.test-macos.result == 'failure')");
    // The reports name files by their absolute path on the Mac; only a Mac's checkout makes them relative.
    expect(jobKey(b, 'runs-on')).toMatch(/^macos-/);
    expect(b, 'on any ref: the picker, not the job, is the trust gate').not.toMatch(/refs\/heads\/main/);
    const merge = step(b, 'Merge the durations');
    expect(merge, 'a working-directory would make every key server-relative').not.toMatch(/working-directory:/);
    expect(runScript(merge)).toContain('if ! node .github/ci/shards.mjs times --out "$RUNNER_TEMP/ci-cache/testtimes-macos.json" "${reports[@]}"; then\n');
    expect(step(b, 'Keep the durations as an artifact'))
      .toMatch(/^ {10}name: testtimes-macos\n {10}path: \$\{\{ runner\.temp \}\}\/ci-cache\/testtimes-macos\.json\n {10}if-no-files-found: warn\n {10}retention-days: 14$/m);
  });

  it('the durations stay outside the gate: nothing in times-macos-build can red the call full-suite needs', () => {
    // The coordinator's ruling (2026-12-04): a timing artifact never blocks full-suite or a stable promotion.
    const b = macJob('times-macos-build');
    expect(jobKey(b, 'continue-on-error'), 'a failed step would red the macos call').toBe('true');
    expect(runScript(step(b, 'Merge the durations')), 'the merge warns, it never fails').not.toMatch(/exit [1-9]|::error::/);
    expect(step(b, 'Keep the durations as an artifact')).not.toMatch(/if-no-files-found: error/);
  });

  it('the merge reads both download layouts, as times-build does (D-6740), and warns rather than fails', () => {
    const run = (layout: Record<string, string>, node = 'printf "%s\\n" "$@" > "$NODE_LOG"') => {
      const ws = mkTmp('ccrc-ci-mtimes-');
      const rt = join(ws, 'rt');
      mkdirSync(join(rt, 'macos-times'), { recursive: true });
      for (const [rel, body] of Object.entries(layout)) {
        mkdirSync(path.dirname(join(rt, 'macos-times', rel)), { recursive: true });
        writeFileSync(join(rt, 'macos-times', rel), body);
      }
      const bin = fakeBin({ node });
      const log = join(ws, 'node.log');
      const r = runStep(step(macJob('times-macos-build'), 'Merge the durations'), ws, { PATH: `${bin}:${process.env.PATH}`, RUNNER_TEMP: rt, NODE_LOG: log });
      return { status: r.status, stdout: r.stdout, argv: existsSync(log) ? readFileSync(log, 'utf8') : '', rt };
    };
    const head = (rt: string): string => `.github/ci/shards.mjs\ntimes\n--out\n${rt}/ci-cache/testtimes-macos.json\n`;
    const one = run({ 'times.json': '{}' });
    expect(one.status, one.stdout).toBe(0);
    expect(one.argv).toBe(`${head(one.rt)}${one.rt}/macos-times/times.json\n`);
    const two = run({ 'times.json': '{}', 'macos-times-1/times.json': '{}', 'macos-times-2/times.json': '{}' });
    expect(two.status, two.stdout).toBe(0);
    expect(two.argv).toBe(`${head(two.rt)}${two.rt}/macos-times/macos-times-1/times.json\n${two.rt}/macos-times/macos-times-2/times.json\n`);
    const none = run({ 'macos-times-1/other.json': '{}' });
    expect(none.status, 'no report is a warning, never a red call').toBe(0);
    expect(none.stdout).toContain('::warning::no macOS shard left a times.json');
    expect(none.argv, 'shards.mjs never ran').toBe('');
    // shards.mjs refusing a report (one it cannot make relative) is a warning too.
    const refused = run({ 'macos-times-1/times.json': '{}' }, 'printf "%s\\n" "$@" > "$NODE_LOG"; exit 1');
    expect(refused.status, refused.stdout).toBe(0);
    expect(refused.stdout).toContain('::warning::the macOS durations could not be merged');
    expect(refused.argv).toBe(`${head(refused.rt)}${refused.rt}/macos-times/macos-times-1/times.json\n`);
  });

  it('a direct run\'s plan fetches testtimes-macos beside testtimes and hands it to select', () => {
    const b = macJob('plan');
    const fetch = runScript(step(b, 'Fetch the newest trusted durations'));
    expect(fetch).toContain('for name in testtimes testtimes-macos; do\n');
    expect(fetch).toContain('node .github/ci/main-artifact.mjs --repo "$REPO" --repo-id "$REPO_ID" --name "$name")\n');
    expect(fetch).toContain('gh run download "$run_id" --repo "$REPO" -n "$name" -D "$RUNNER_TEMP/ci-cache" ||');
    expect(runScript(step(b, 'Select'))).toBe(
      'args=(--repo "$GITHUB_WORKSPACE" --event workflow_dispatch --input-mode full --selection enforce --full-green false)\n'
      + 'if [ -f "$RUNNER_TEMP/ci-cache/testtimes.json" ]; then args+=(--times "$RUNNER_TEMP/ci-cache/testtimes.json"); fi\n'
      + 'if [ -f "$RUNNER_TEMP/ci-cache/testtimes-macos.json" ]; then args+=(--macos-times "$RUNNER_TEMP/ci-cache/testtimes-macos.json"); fi\n'
      + 'node .github/ci/select.mjs "${args[@]}"\n');
  });
});

// D-7455: a full run records the tree scanners (server/test/tree-scans.setup.mjs) beside the durations, times-build
// publishes them as `tree-scanners`, and fast-plan fetches and reads them the way it does `testtimes`.
describe('ci.yml: the tree scanners travel as the durations do (D-7455)', () => {
  it('a full run\'s shard loads the capture and keeps its lines; no other run does', () => {
    const st = step(job('server-shard'), 'Test');
    expect(st).toMatch(/^ {10}CCRC_TREE_SCANS_OUT: \$\{\{ needs\.select\.outputs\.tests == 'full' && format\('\{0\}\/scans\.jsonl', runner\.temp\) \|\| '' \}\}$/m);
    const keep = step(job('server-shard'), 'Keep the tree scans');
    expect(keep).toMatch(/^ {8}if: always\(\) && needs\.select\.outputs\.tests == 'full'$/m);
    expect(keep).toMatch(/^ {10}name: scans-\$\{\{ matrix\.shard \}\}\n {10}path: \$\{\{ runner\.temp \}\}\/scans\.jsonl\n/m);
    // The setup file is added by the select config only when the variable names a file.
    const cfg = read('server/vitest.select.config.ts');
    expect(cfg).toContain("if (process.env.CCRC_TREE_SCANS_OUT) {");
    expect(cfg).toContain("'test/tree-scans.setup.mjs']");
  });

  it('times-build publishes tree-scanners beside testtimes; fast-plan fetches both with one lookup and hands --scanners', () => {
    expect(step(job('times-build'), 'Fetch the tree scans')).toMatch(/^ {10}pattern: scans-\*\n {10}path: \$\{\{ runner\.temp \}\}\/scans$/m);
    const keep = step(job('times-build'), 'Keep the tree scanners as an artifact');
    expect(keep).toMatch(/^ {8}if: steps\.scans\.outputs\.publish == 'true'$/m);
    expect(keep).toMatch(/^ {10}name: tree-scanners\n {10}path: \$\{\{ runner\.temp \}\}\/ci-cache\/tree-scanners\.json\n/m);
    const fetch = runScript(step(job('fast-plan'), 'Fetch the newest trusted durations'));
    expect(fetch).toContain('for name in testtimes tree-scanners; do\n');
    expect(fetch).toContain('main-artifact.mjs --repo "$REPO" --repo-id "$REPO_ID" --name "$name")');
    expect(fetch).toContain('gh run download "$run_id" --repo "$REPO" -n "$name" -D "$RUNNER_TEMP/ci-cache"');
    expect(runScript(step(job('fast-plan'), 'Plan'))).toContain('if [ -f "$RUNNER_TEMP/ci-cache/tree-scanners.json" ]; then args+=(--scanners "$RUNNER_TEMP/ci-cache/tree-scanners.json"); fi\n');
  });

  function merge(layout: Record<string, string>): { status: number | null, output: string, argv: string, rt: string } {
    const ws = mkTmp('ccrc-ci-scans-');
    const rt = join(ws, 'rt');
    mkdirSync(join(rt, 'scans'), { recursive: true });
    for (const [rel, body] of Object.entries(layout)) {
      mkdirSync(path.dirname(join(rt, 'scans', rel)), { recursive: true });
      writeFileSync(join(rt, 'scans', rel), body);
    }
    const bin = fakeBin({ node: 'printf "%s\\n" "$@" > "$NODE_LOG"' });
    const log = join(ws, 'node.log');
    const r = runStep(step(job('times-build'), 'Merge the tree scans'), ws, { PATH: `${bin}:${process.env.PATH}`, RUNNER_TEMP: rt, NODE_LOG: log });
    return { status: r.status, output: r.output, argv: existsSync(log) ? readFileSync(log, 'utf8') : '', rt };
  }
  const head = (rt: string): string => `.github/ci/tree-scanners.mjs\nmerge\n--out\n${rt}/ci-cache/tree-scanners.json\n`;

  it('Merge the tree scans reads both download layouts (D-6740), and publishes nothing, without failing, when no shard wrote one', () => {
    const one = merge({ 'scans.jsonl': '' });
    expect(one.status).toBe(0);
    expect(one.argv).toBe(`${head(one.rt)}${one.rt}/scans/scans.jsonl\n`);
    expect(one.output).toBe('publish=true\n');
    const two = merge({ 'scans.jsonl': '', 'scans-1/scans.jsonl': '', 'scans-2/scans.jsonl': '' });
    expect(two.argv).toBe(`${head(two.rt)}${two.rt}/scans/scans-1/scans.jsonl\n${two.rt}/scans/scans-2/scans.jsonl\n`);
    const none = merge({ 'scans-1/other.json': '' });
    expect(none.status).toBe(0);
    expect(none.output).toBe('publish=false\n');
    expect(none.argv, 'tree-scanners.mjs never ran').toBe('');
  });
});

/** A scratch dir holding fake binaries, put first on PATH for a step's script. */
function fakeBin(bins: Record<string, string>): string {
  const dir = mkTmp('ccrc-ci-fakebin-');
  for (const [name, body] of Object.entries(bins)) {
    writeFileSync(join(dir, name), `#!/bin/sh\n${body}\n`);
    chmodSync(join(dir, name), 0o755);
  }
  return dir;
}

/** Runs a step's own script under the runner's default shell, in `cwd`, with `env`. */
function runStep(st: string, cwd: string, env: Record<string, string>): { status: number | null, output: string, stdout: string } {
  const dir = mkTmp('ccrc-ci-step-');
  const script = join(dir, 'step.sh');
  writeFileSync(script, runScript(st));
  const out = join(dir, 'out');
  writeFileSync(out, '');
  const r = spawnSync('bash', ['--noprofile', '--norc', '-eo', 'pipefail', script], {
    cwd, env: { PATH: process.env.PATH ?? '', ...env, GITHUB_OUTPUT: out }, encoding: 'utf8',
  });
  return { status: r.status, output: readFileSync(out, 'utf8'), stdout: r.stdout };
}

describe('ci.yml: maps and durations come ONLY from trusted main artifacts (ruling T4)', () => {
  it('no Actions cache anywhere — a pull request can write its own cache scope', () => {
    expect(read(CI)).not.toMatch(/actions\/cache/);
  });

  it('no cache path inside the checkout — a pull request can commit `.ci-cache/testmap.json` (final review FR-4)', () => {
    // gh's download extracts with O_EXCL: over a committed file it fails, the step goes on "without it", and select
    // would read the PLANTED map — one that, at enforce, selects nothing. Every cache path lives under the runner's
    // own temp directory, which no checkout writes.
    expect(read(CI)).not.toContain('.ci-cache');
    const fetch = runScript(step(job('select'), 'Fetch the newest trusted map and durations'));
    expect(fetch).toContain('mkdir -p "$RUNNER_TEMP/ci-cache"\n');
    expect(fetch).toContain('gh run download "$run_id" --repo "$REPO" -n "$name" -D "$RUNNER_TEMP/ci-cache"; then\n');
    expect(fetch).toContain('echo "$artifact_id" > "$RUNNER_TEMP/ci-cache/$name.artifact"\n');
  });

  it('select fetches the newest trusted testmap, testtimes and testtimes-macos (main-artifact.mjs) and downloads them', () => {
    const st = step(job('select'), 'Fetch the newest trusted map and durations');
    const s = runScript(st);
    expect(s).toContain('for name in testmap testtimes testtimes-macos; do');
    expect(s).toContain('node .github/ci/main-artifact.mjs --repo "$REPO" --repo-id "$REPO_ID" --name "$name"');
    expect(s).toContain('gh run download "$run_id" --repo "$REPO" -n "$name" -D "$RUNNER_TEMP/ci-cache"');
    // Run it with fakes: node answers run 77 / artifact 5 for testmap and nothing for testtimes; gh "downloads".
    // The workspace carries a PLANTED `.ci-cache/testmap.json`, as a pull request could commit: nothing reads it.
    const ws = mkTmp('ccrc-ci-fetch-');
    const rt = mkTmp('ccrc-ci-fetch-rt-');
    mkdirSync(join(ws, '.ci-cache'));
    writeFileSync(join(ws, '.ci-cache', 'testmap.json'), '{"planted":true}');
    const bin = fakeBin({
      node: 'case "$*" in *"--name testmap"*) printf "testmap: artifact 5\\nartifact_id=5\\nrun_id=77\\nhead_sha=%s\\n" "$(printf a%.0s $(seq 40))";; *) printf "testtimes: none\\nartifact_id=\\nrun_id=\\nhead_sha=\\n";; esac',
      gh: 'echo "gh $*" >> "$GH_LOG"; for d; do :; done; echo "{}" > "$d/testmap.json"',
    });
    const r = runStep(st, ws, { PATH: `${bin}:${process.env.PATH}`, RUNNER_TEMP: rt, REPO: 'o/r', REPO_ID: '1', GH_LOG: join(ws, 'gh.log') });
    expect(r.status).toBe(0);
    expect(readFileSync(join(rt, 'ci-cache', 'testmap.artifact'), 'utf8')).toBe('5\n');
    expect(readFileSync(join(rt, 'ci-cache', 'testmap.json'), 'utf8')).toBe('{}\n');
    expect(existsSync(join(rt, 'ci-cache', 'testtimes.artifact'))).toBe(false);
    expect(readFileSync(join(ws, 'gh.log'), 'utf8')).toBe(`gh run download 77 --repo o/r -n testmap -D ${join(rt, 'ci-cache')}\n`);
    expect(readFileSync(join(ws, '.ci-cache', 'testmap.json'), 'utf8'), 'the planted file is untouched and unread').toBe('{"planted":true}');
    // A failed download is no map (a full run), never a failed select — and records no artifact id.
    const ws2 = mkTmp('ccrc-ci-fetch-');
    const rt2 = mkTmp('ccrc-ci-fetch-rt-');
    const failing = fakeBin({
      node: 'printf "artifact_id=5\\nrun_id=77\\nhead_sha=x\\n"',
      gh: 'echo "HTTP 410: artifact expired" >&2; exit 1',
    });
    const r2 = runStep(st, ws2, { PATH: `${failing}:${process.env.PATH}`, RUNNER_TEMP: rt2, REPO: 'o/r', REPO_ID: '1' });
    expect(r2.status).toBe(0);
    expect(r2.stdout).toContain('::warning::could not download testmap from run 77');
    expect(existsSync(join(rt2, 'ci-cache', 'testmap.artifact'))).toBe(false);
    expect(existsSync(join(rt2, 'ci-cache', 'testmap.json'))).toBe(false);
  });

  function casStep(): string { return step(job('map-build'), 'Is the map this refresh was built on still the newest?'); }

  it('a refresh publishes only if, checked just before the upload, its base map is still the newest trusted one', () => {
    const ws = mkTmp('ccrc-ci-cas-');
    mkdirSync(join(ws, 'rt', 'select-inputs'), { recursive: true });
    writeFileSync(join(ws, 'rt', 'select-inputs', 'testmap.artifact'), '5\n');
    const answer = (id: string) => fakeBin({ node: `printf "testmap\\nartifact_id=${id}\\nrun_id=9\\nhead_sha=x\\n"` });
    const same = runStep(casStep(), ws, { PATH: `${answer('5')}:${process.env.PATH}`, RUNNER_TEMP: join(ws, 'rt'), REPO: 'o/r', REPO_ID: '1' });
    expect(same.output).toBe('publish=true\n');
    const moved = runStep(casStep(), ws, { PATH: `${answer('6')}:${process.env.PATH}`, RUNNER_TEMP: join(ws, 'rt'), REPO: 'o/r', REPO_ID: '1' });
    expect(moved.output).toBe('publish=false\n');
    expect(moved.stdout).toContain('::notice::');
    const none = runStep(casStep(), ws, { PATH: `${answer('')}:${process.env.PATH}`, RUNNER_TEMP: join(ws, 'rt'), REPO: 'o/r', REPO_ID: '1' });
    expect(none.output).toBe('publish=false\n');
    // No recorded base and no newest map are not "the same map": an empty id never matches.
    writeFileSync(join(ws, 'rt', 'select-inputs', 'testmap.artifact'), '\n');
    const blank = runStep(casStep(), ws, { PATH: `${answer('')}:${process.env.PATH}`, RUNNER_TEMP: join(ws, 'rt'), REPO: 'o/r', REPO_ID: '1' });
    expect(blank.output).toBe('publish=false\n');
  });

  it('map-build publishes testmap unless that check said no; times-build publishes testtimes', () => {
    const b = job('map-build');
    expect(b).toMatch(/^ {4}permissions:\n {6}contents: read\n {6}actions: read\n(?! {6}[a-z-]+:)/m);
    expect(jobKey(b, 'if')).not.toBeNull();
    expect(casStep()).toMatch(/^ {8}if: needs\.select\.outputs\.trace == 'refresh' && needs\.select\.outputs\.map_sha != ''$/m);
    expect(step(b, 'Keep the map as an artifact')).toMatch(/^ {8}if: steps\.cas\.outputs\.publish != 'false'$/m);
    expect(step(job('times-build'), 'Keep the durations as an artifact')).toMatch(/^ {10}name: testtimes\n {10}path: \$\{\{ runner\.temp \}\}\/ci-cache\/testtimes\.json\n/m);
  });
});

describe('ci.yml: map-build publishes the map it wrote, then goes red on news (spec §5.4, rulings R5-R6)', () => {
  // testmap.mjs exits 3 (a traced test newly fails under trace) or 4 (a floor test written unknown) only AFTER it
  // has written the map. The Build step records the code and carries on, so the map is published; the job's last
  // step turns it red. Any other exit (a crash: no map) stops the step there.
  /** The records download as the runner leaves it: `records-<n>/records.json` per artifact, or, for ONE artifact
   *  under download-artifact v5 and later, `records.json` straight in the path (D-6740). Each file is a real
   *  records file holding one test of its own, so what testmap.mjs reads from the flat directory can be checked. */
  const emptyDep = { read: [], probed: [], listed: [], subtree: [], git: false };
  const recordsFile = (test: string): string => JSON.stringify({ format: RECORDS_FORMAT,
    baseline: { root: emptyDep, rest: emptyDep }, tests: { [test]: { root: emptyDep, rest: emptyDep, unknown: false } } });
  function buildRepo(records: string[] = ['records-1/records.json']): { ws: string, rt: string } {
    const ws = mkTmp('ccrc-ci-mapbuild-');
    const g = (...a: string[]) => execFileSync('git', a, { cwd: ws, env: { ...process.env,
      GIT_AUTHOR_NAME: 'ccrc fixture', GIT_AUTHOR_EMAIL: 'fixture@example.invalid',
      GIT_COMMITTER_NAME: 'ccrc fixture', GIT_COMMITTER_EMAIL: 'fixture@example.invalid' } });
    g('init', '-q');
    mkdirSync(join(ws, 'server', 'test'), { recursive: true });
    writeFileSync(join(ws, 'server', 'test', 'a.test.ts'), '1\n');
    // A name git would C-quote without -z (final review FR-2): the live list must carry it.
    writeFileSync(join(ws, 'server', 'test', 'café.test.ts'), '1\n');
    // The real listing module, where the step looks for it: the live list runs it for real.
    mkdirSync(join(ws, '.github', 'ci'), { recursive: true });
    writeFileSync(join(ws, '.github', 'ci', 'select-tests.mjs'), read('.github/ci/select-tests.mjs'));
    g('add', '-A'); g('commit', '-qm', 'fixture');
    const rt = join(ws, 'rt');
    for (const rel of records) {
      mkdirSync(path.dirname(join(rt, 'records', rel)), { recursive: true });
      writeFileSync(join(rt, 'records', rel), recordsFile(`server/test/${rel}`));
    }
    mkdirSync(join(rt, 'records'), { recursive: true });
    return { ws, rt };
  }
  // node: `-e` answers the matrix length (1); the live list runs the REAL node on the copied select-tests.mjs; the
  // testmap call logs its arguments and exits $FAKE_RC.
  const fakeNode = () => fakeBin({ node: 'if [ "$1" = "-e" ]; then echo "$WANT"; exit 0; fi\n'
    + 'if [ "$1" = .github/ci/select-tests.mjs ] && [ "$2" = live-tests ]; then exec "$REAL_NODE" "$@"; fi\n'
    + 'echo "$*" >> "$NODE_LOG"\nexit "$FAKE_RC"' });
  function build(rc: number, opts: { trace?: string, mapSha?: string, handedMap?: boolean, records?: string[], want?: number } = {}) {
    const { ws, rt } = buildRepo(opts.records);
    if (opts.handedMap) {
      mkdirSync(join(rt, 'select-inputs'), { recursive: true });
      writeFileSync(join(rt, 'select-inputs', 'testmap.json'), '{}');
    }
    const r = runStep(step(job('map-build'), 'Build the map'), ws, {
      PATH: `${fakeNode()}:${process.env.PATH}`, RUNNER_TEMP: rt, TRACE: opts.trace ?? 'rebuild', MAP_SHA: opts.mapSha ?? '',
      TRACE_MATRIX: '{"include":[{}]}', GITHUB_SHA: 'f'.repeat(40), FAKE_RC: String(rc), NODE_LOG: join(ws, 'node.log'),
      GITHUB_WORKSPACE: ws, REAL_NODE: process.execPath, WANT: String(opts.want ?? 1),
    });
    const flatDir = join(rt, 'flat');
    return {
      ...r,
      flat: existsSync(flatDir) ? readdirSync(flatDir).sort() : [],
      read: () => Object.keys(readRecordsDir(flatDir).tests).sort(),
      log: existsSync(join(ws, 'node.log')) ? readFileSync(join(ws, 'node.log'), 'utf8') : '',
      live: existsSync(join(rt, 'live.txt')) ? readFileSync(join(rt, 'live.txt'), 'utf8') : null,
    };
  }

  it('the live list a refresh is handed is THE one listing (select-tests.mjs live-tests), non-ASCII names included', () => {
    const script = runScript(step(job('map-build'), 'Build the map'));
    expect(script, 'no second listing of the live tests').not.toMatch(/ls-tree|ls-files/);
    expect(script).toContain('node .github/ci/select-tests.mjs live-tests --repo "$GITHUB_WORKSPACE" > "$RUNNER_TEMP/live.txt"\n');
    const r = build(0, { trace: 'refresh', mapSha: 'a'.repeat(40), handedMap: true });
    expect(r.status).toBe(0);
    expect(r.live).toBe('server/test/a.test.ts\nserver/test/café.test.ts\n');
    expect(r.log).toMatch(/ --live \S+\/live\.txt /);
  });

  // D-6740: both layouts, counted exactly against the matrix, never twice.
  it('one artifact, extracted straight into the path: its records.json is collected and counts as the one shard', () => {
    const r = build(0, { records: ['records.json'], want: 1 });
    expect(r).toMatchObject({ status: 0, output: 'rc=0\n' });
    expect(r.flat).toEqual(['records.json']);
    expect(r.read(), 'testmap.mjs reads the collected file').toEqual(['server/test/records.json']);
  });

  it('two artifacts, one directory each: both are collected under their shard names and count as two', () => {
    const r = build(0, { records: ['records-1/records.json', 'records-2/records.json'], want: 2 });
    expect(r).toMatchObject({ status: 0, output: 'rc=0\n' });
    expect(r.flat).toEqual(['records-1.json', 'records-2.json']);
    expect(r.read()).toEqual(['server/test/records-1/records.json', 'server/test/records-2/records.json']);
  });

  it('a records.json in the path beside per-artifact directories is not counted a second time', () => {
    const r = build(0, { records: ['records.json', 'records-1/records.json', 'records-2/records.json'], want: 2 });
    expect(r).toMatchObject({ status: 0, output: 'rc=0\n' });
    expect(r.flat).toEqual(['records-1.json', 'records-2.json']);
  });

  it('the count is still exact in either layout: fewer records than the matrix fails the step, and writes no map', () => {
    const one = build(0, { records: ['records.json'], want: 2 });
    expect(one.status).toBe(1);
    expect(one.stdout).toContain('::error::1 of 2 trace shards left records');
    expect(one.log, 'testmap.mjs never ran').toBe('');
    const none = build(0, { records: [], want: 1 });
    expect(none.status).toBe(1);
    expect(none.stdout).toContain('::error::0 of 1 trace shards left records');
  });

  it('exit 0, 3 or 4 from testmap.mjs: the step succeeds and says which; any other exit fails it', () => {
    expect(build(0)).toMatchObject({ status: 0, output: 'rc=0\n' });
    expect(build(3)).toMatchObject({ status: 0, output: 'rc=3\n' });
    expect(build(4)).toMatchObject({ status: 0, output: 'rc=4\n' });
    expect(build(1).status).toBe(1);
  });

  it('a build is handed the map select fetched as --old, when there was one; a refresh always is', () => {
    expect(build(0).log).toMatch(/^\.github\/ci\/testmap\.mjs build --sha f{40} --records \S+ --out \S+\/rt\/ci-cache\/testmap\.json$/m);
    expect(build(0, { handedMap: true }).log).toMatch(/^\.github\/ci\/testmap\.mjs build --sha f{40} --old \S+\/select-inputs\/testmap\.json --records /m);
    expect(build(0, { trace: 'refresh', mapSha: 'a'.repeat(40), handedMap: true }).log).toMatch(/^\.github\/ci\/testmap\.mjs refresh --sha f{40} --old \S+\/select-inputs\/testmap\.json /m);
  });

  it('the map is uploaded whatever the build said, and a last step REPORTS a 3 or a 4 without failing the job (D-6769)', () => {
    const b = job('map-build');
    const names = steps(b).map((st) => /^ {6}- (?:name: (.*)|uses: .*)$/m.exec(st)?.[1] ?? '');
    const upload = names.indexOf('Keep the map as an artifact');
    const report = names.indexOf('Report what the map build found');
    expect(upload).toBeGreaterThan(-1);
    expect(report).toBe(names.length - 1);
    expect(report).toBeGreaterThan(upload);
    expect(step(b, 'Build the map')).toMatch(/^ {8}id: build$/m);
    const last = step(b, 'Report what the map build found');
    expect(last).toMatch(/^ {8}if: steps\.build\.outputs\.rc != '0'$/m);
    const script = runScript(last);
    expect(script, 'the news is an annotation').toContain('::warning::');
    expect(script, 'and a job summary').toContain('>> "$GITHUB_STEP_SUMMARY"');
    expect(script, 'and it never fails the job').not.toMatch(/^\s*exit\b|::error::/m);
    // The upload is gated by the pre-upload check only — never by the build's code.
    expect(step(b, 'Keep the map as an artifact')).not.toContain('steps.build');
  });

  it('the refresh is three-hourly and coalesced: its own group, never cancelled, and every refresh predicate names the refresh cron (D-6769, D-7747)', () => {
    const src = read(CI);
    const g = /^ {2}group: (.*)$/m.exec(section(src, 'concurrency'))?.[1] ?? '';
    expect(g).toContain("(github.event.schedule == '23 */3 * * *' || inputs.mode == 'refresh') && 'refresh'");
    expect(section(src, 'concurrency')).toMatch(/cancel-in-progress: \$\{\{ github\.event_name == 'pull_request' \}\}/);
    expect(step(job('select'), 'Select')).toContain("INPUT_MODE: ${{ inputs.mode || (github.event.schedule == '23 */3 * * *' && 'refresh') || '' }}");
    expect(src).not.toMatch(/github\.event_name == 'push'/);
  });
});

describe('ci.yml: a pull request that changes the pipeline runs everything, decided in plain bash (ruling T3)', () => {
  function pipelineStep(): string { return step(job('select'), 'Does this pull request change the pipeline?'); }
  const gitEnv = {
    GIT_AUTHOR_NAME: 'ccrc fixture', GIT_AUTHOR_EMAIL: 'fixture@example.invalid',
    GIT_COMMITTER_NAME: 'ccrc fixture', GIT_COMMITTER_EMAIL: 'fixture@example.invalid',
  };
  /** A repo whose origin/main is its first commit, and whose HEAD changes `changed`. */
  function prRepo(changed: string): string {
    const dir = mkTmp('ccrc-ci-pipeline-change-');
    const g = (...a: string[]) => execFileSync('git', a, { cwd: dir, env: { ...process.env, ...gitEnv } });
    g('init', '-q'); g('checkout', '-q', '-b', 'main');
    mkdirSync(join(dir, 'server'), { recursive: true });
    writeFileSync(join(dir, 'server', 'x.ts'), '1\n');
    g('add', '-A'); g('commit', '-qm', 'base');
    g('update-ref', 'refs/remotes/origin/main', 'HEAD');
    mkdirSync(path.dirname(join(dir, changed)), { recursive: true });
    writeFileSync(join(dir, changed), '2\n');
    g('add', '-A'); g('commit', '-qm', 'the pull request');
    return dir;
  }

  it('runs on pull_request and on merge_group, and hands select --input-mode full when it answers changed=true', () => {
    // A merge-queue run asks the same question (operator ruling 2026-09-28:
    // it runs what a pull request runs), or a pull request that edits the
    // selector would choose the tests of the queue run that gates its merge.
    expect(pipelineStep()).toMatch(/^ {8}if: github\.event_name == 'pull_request' \|\| github\.event_name == 'merge_group'$/m);
    // A queue run has no base_ref; its base is the sha the queue built on.
    expect(pipelineStep()).toMatch(/^ {10}BASE: \$\{\{ github\.event_name == 'merge_group' && github\.event\.merge_group\.base_sha \|\| format\('origin\/\{0\}', github\.base_ref\) \}\}$/m);
    const sel = step(job('select'), 'Select');
    expect(sel).toMatch(/^ {10}PIPELINE_CHANGED: \$\{\{ steps\.pipeline\.outputs\.changed \}\}$/m);
    expect(runScript(sel)).toContain('elif [ "$PIPELINE_CHANGED" = true ] || [ "$FULL_LABEL" = true ]; then args+=(--input-mode full); fi');
  });

  it('a change under .github/ -> changed=true; anything else -> false; a base it cannot diff against -> true', () => {
    expect(runStep(pipelineStep(), prRepo('.github/ci/select-tests.mjs'), { BASE: 'origin/main' })).toMatchObject({ status: 0, output: 'changed=true\n' });
    expect(runStep(pipelineStep(), prRepo('server/y.ts'), { BASE: 'origin/main' })).toMatchObject({ status: 0, output: 'changed=false\n' });
    expect(runStep(pipelineStep(), prRepo('server/y.ts'), { BASE: 'origin/nope' })).toMatchObject({ status: 0, output: 'changed=true\n' });
  });

  it('diffs from the merge base, so a pipeline change main made since the branch point is not this pull request\'s', () => {
    const dir = prRepo('server/y.ts');
    const g = (...a: string[]) => execFileSync('git', a, { cwd: dir, env: { ...process.env, ...gitEnv } });
    // main moves on with a .github/ change of its own, after the pull request branched.
    g('checkout', '-q', '-b', 'later-main', 'origin/main');
    mkdirSync(join(dir, '.github'), { recursive: true });
    writeFileSync(join(dir, '.github', 'x.yml'), '1\n');
    g('add', '-A'); g('commit', '-qm', 'main moves on');
    g('update-ref', 'refs/remotes/origin/main', 'HEAD');
    g('checkout', '-q', 'main');
    expect(runStep(pipelineStep(), dir, { BASE: 'origin/main' })).toMatchObject({ status: 0, output: 'changed=false\n' });
  });

  it('a merge-queue run asks it too, against the base sha the queue built its group on', () => {
    // `prRepo`'s origin/main is the base the entry sits on; a queue run names
    // it by sha (`merge_group.base_sha`), never by a branch name it lacks.
    const head = (dir: string): string => execFileSync('git', ['rev-parse', 'origin/main'], { cwd: dir, encoding: 'utf8' }).trim();
    const pipe = prRepo('.github/ci/select-tests.mjs');
    expect(runStep(pipelineStep(), pipe, { BASE: head(pipe) })).toMatchObject({ status: 0, output: 'changed=true\n' });
    const other = prRepo('server/y.ts');
    expect(runStep(pipelineStep(), other, { BASE: head(other) })).toMatchObject({ status: 0, output: 'changed=false\n' });
  });
});

describe('ci.yml: the daily run\'s "already green?" question fails SAFE (design 2026-09-23 §3, final review FR-1)', () => {
  // The same question the stable gate asks — main-artifact.mjs green-full-suite, which counts only a run spec §8
  // names (unit-tested in ci-main-artifact.test.ts). Run the step's own script, with a fake `node` on PATH, under
  // the runner's default shell (`bash --noprofile --norc -e`). Only `found=true` skips the day; `found=false` and
  // ANY failure of the CLI — rate limit, network, a malformed answer — must answer `full_green=false`, which runs
  // the full suite: anything else would turn an API hiccup into a skipped daily run.
  function ask(node: string): { status: number | null, output: string, log: string } {
    const dir = mkTmp('ccrc-ci-green-');
    mkdirSync(join(dir, 'bin'));
    writeFileSync(join(dir, 'bin', 'node'), `#!/bin/sh\necho "$*" >> "${join(dir, 'node.log')}"\n${node}\n`);
    chmodSync(join(dir, 'bin', 'node'), 0o755);
    // A poison, so a regression back to `gh` can never reach the host's own (token-carrying) gh.
    writeFileSync(join(dir, 'bin', 'gh'), '#!/bin/sh\necho "gh must not run here" >&2\nexit 97\n');
    chmodSync(join(dir, 'bin', 'gh'), 0o755);
    writeFileSync(join(dir, 'node.log'), '');
    const script = join(dir, 'step.sh');
    writeFileSync(script, runScript(step(job('select'), 'Does this commit already carry a green full-suite?')));
    const out = join(dir, 'out');
    writeFileSync(out, '');
    const r = spawnSync('bash', ['--noprofile', '--norc', '-e', script], {
      env: { PATH: `${join(dir, 'bin')}:${process.env.PATH}`, GITHUB_OUTPUT: out, GITHUB_TOKEN: 'x', REPO: 'o/r', REPO_ID: '1001', SHA: 'f'.repeat(40) },
      encoding: 'utf8',
    });
    return { status: r.status, output: readFileSync(out, 'utf8'), log: readFileSync(join(dir, 'node.log'), 'utf8') };
  }

  it('asks main-artifact.mjs green-full-suite, on the schedule only, with the token the module reads', () => {
    const st = step(job('select'), 'Does this commit already carry a green full-suite?');
    expect(st).toMatch(/^ {8}if: github\.event_name == 'schedule' && github\.event\.schedule != '23 \*\/3 \* \* \*'$/m);
    expect(st).toMatch(/^ {8}env:\n {10}GITHUB_TOKEN: \$\{\{ github\.token \}\}\n {10}REPO: \$\{\{ github\.repository \}\}\n {10}REPO_ID: \$\{\{ github\.repository_id \}\}\n {10}SHA: \$\{\{ github\.sha \}\}\n {8}run: \|$/m);
    expect(ask('echo found=true').log).toBe(`.github/ci/main-artifact.mjs green-full-suite --repo o/r --repo-id 1001 --sha ${'f'.repeat(40)}\n`);
  });

  it('found=true -> full_green=true; found=false -> false', () => {
    expect(ask('echo found=true')).toMatchObject({ status: 0, output: 'full_green=true\n' });
    expect(ask('echo found=false')).toMatchObject({ status: 0, output: 'full_green=false\n' });
  });

  it('the CLI fails -> full_green=false, and the step itself succeeds; so does an answer that is not found=true', () => {
    expect(ask('echo "HTTP 403: API rate limit exceeded" >&2; exit 1')).toMatchObject({ status: 0, output: 'full_green=false\n' });
    expect(ask('echo found=true; exit 1')).toMatchObject({ status: 0, output: 'full_green=false\n' });
    expect(ask('exit 0')).toMatchObject({ status: 0, output: 'full_green=false\n' });
    expect(ask('echo found=truest')).toMatchObject({ status: 0, output: 'full_green=false\n' });
  });
});

describe('ci.yml: test (pwa) is a summary over the pwa shards (D-6768)', () => {
  it('the aggregate is always(), needs the shards and the static checks, and refuses any result but success', () => {
    const b = job('pwa');
    expect(jobKey(b, 'name')).toBe('test (pwa)');
    expect(jobKey(b, 'if')).toBe('always()');
    // browser-pwa: the merge queue's gate on the browser suite (operator ruling 2026-10-28), a refusal step of its own;
    // elsewhere the browser suite stays advisory, so the first refusal does not read it.
    expect(needs(b)).toEqual(['browser-pwa', 'pwa-shard', 'pwa-static']);
    // Script-free refusal: success is the only result that passes, so failure, cancelled and skipped all fail it.
    expect(b).toContain("if: needs.pwa-shard.result != 'success' || needs.pwa-static.result != 'success'\n");
    expect(b).toContain("      - name: Refuse a browser suite that did not succeed in the merge queue\n        if: github.event_name == 'merge_group' && needs.browser-pwa.result != 'success'\n        run: exit 1\n");
  });

  it('runs the pwa suite as N shards that together cover vitest --shard=1/N..N/N, and typechecks pwa exactly once', () => {
    const shard = job('pwa-shard');
    const total = /^ {8}total: \[(\d+)\]$/m.exec(shard)?.[1];
    const list = /^ {8}shard: \[([\d, ]+)\]$/m.exec(shard)?.[1];
    expect(total, 'the shard matrix names no total').toBeDefined();
    expect(list!.split(',').map((x) => Number(x.trim())), 'the shards are not exactly 1..total')
      .toEqual(Array.from({ length: Number(total) }, (_, i) => i + 1));
    // the full run (the else branch) is the exact shard command, less the quarantined files and with the per-file
    // states the retry reads (fast-merge plan PR 1); a `changed` scope adds --changed to it
    expect(shard).toMatch(/^ {12}CCRC_FILE_TIMES_OUT="\$RUNNER_TEMP\/times\.json" \.\/node_modules\/\.bin\/vitest run --shard=\$\{\{ matrix\.shard \}\}\/\$\{\{ matrix\.total \}\} \$EXCLUDE --reporter=default --reporter=\.\.\/\.github\/ci\/file-times-reporter\.mjs \|\| rc=\$\?$/m);
    const tsc = [...jobs(read(CI))].filter(([, bl]) => /working-directory: pwa\n\s+run: \.\/node_modules\/\.bin\/tsc --noEmit/.test(bl)).map(([id]) => id);
    expect(tsc, 'the pwa typecheck must run in exactly one job').toEqual(['pwa-static']);
  });
});

describe('ci.yml: the full-suite verdict and the legs it runs (design 2026-09-23 §7, §8)', () => {
  it('full-suite needs every leg — Linux shards, typecheck, agent, pwa, build, macOS, the Node floor, the browser — and asks verdict.mjs full', () => {
    const b = job('full-suite');
    expect(needs(b)).toEqual(['browser-pwa', 'build-pwa', 'install-e2e', 'macos', 'node-floor', 'pwa', 'select', 'server', 'server-shard', 'server-typecheck', 'test']);
    // Never on a merge-queue run (landing-order stage 2): a queue run skips
    // test-macos, and a queue run that fell back to `full` would read that skip
    // as a red leg here (ci-merge-queue.test.ts derives the rule).
    expect(jobKey(b, 'if')).toBe("always() && github.event_name != 'merge_group' && github.event_name != 'pull_request' && needs.select.outputs.tests == 'full'");
    // RESULTS carries exactly one `name=result` pair per need — never toJSON(needs), which carries every select
    // matrix and outgrows an environment string's 128 KB as the suite grows.
    expect(b).not.toContain('toJSON(needs)');
    const results = /^ {10}RESULTS: (.*)$/m.exec(b)?.[1] ?? '';
    // A pair's expression holds spaces of its own; a pair starts where a space is followed by `name=`.
    expect(results.split(/ (?=[\w-]+=)/).sort()).toEqual(needs(b).map((n) => `${n}=\${{ needs.${n}.result }}`).sort());
    expect(b).toMatch(/^ {6}verdict: \$\{\{ steps\.verdict\.outputs\.verdict \}\}$/m);
    // The output is written BY the step whose id the job output reads, and
    // only after verdict.mjs exits 0: a step's GITHUB_OUTPUT is its own, so a
    // later step writing `verdict=green` would leave `steps.verdict.outputs`
    // empty — and release-stable would never promote on a called run.
    const v = steps(b).filter((st) => /^ {8}id: verdict$/m.test(st));
    expect(v, 'exactly one step has id: verdict').toHaveLength(1);
    expect(runScript(v[0])).toBe('node .github/ci/verdict.mjs full\necho "verdict=green" >> "$GITHUB_OUTPUT"\n');
    expect(b.match(/verdict=green/g), 'verdict=green is written in one place').toHaveLength(1);
  });

  it('a shard runs exactly its list, through vitest.select.config.ts — the whole script, nothing appended or commented out', () => {
    // Exact, as the trace shard's Trace step is (final review FR-3): a `toContain` over the job block stayed green
    // with `|| true` appended, with the run replaced by a no-op and the old line kept as a comment, and with
    // `continue-on-error: true` on the step (all three measured).
    const list = 'echo "$FILES" | tr \' \' \'\\n\' > "$RUNNER_TEMP/tests.txt"\n';
    const run = 'CCRC_TEST_LIST="$RUNNER_TEMP/tests.txt" ./node_modules/.bin/vitest run --config vitest.select.config.ts ${VITEST_SHARD:+--shard=$VITEST_SHARD} --maxWorkers="$WORKERS"';
    // The shard also records each file's whole wall time (hooks and collection included) for the next plan; a macOS
    // shard records its own for the macOS plan (D-9360).
    const timed = `${list}CCRC_FILE_TIMES_OUT="$RUNNER_TEMP/times.json" ${run} --reporter=default --reporter=../.github/ci/file-times-reporter.mjs\n`;
    expect(runScript(step(macJob('test-macos'), 'Test'))).toBe(timed);
    // A Linux shard (fast-merge plan PR 1): the quarantine list writes the list less this shard's quarantined files,
    // and the Test step records vitest's exit for `Plan the retry`, which alone turns it into the shard's verdict
    // (pinned in the flakes block below). Exact still: nothing else appended, nothing commented out.
    expect(step(job('server-shard'), 'Quarantine list'))
      .toContain('        run: node ../.github/ci/retry.mjs quarantine --package server --files "$FILES" --run-out "$RUNNER_TEMP/tests.txt"\n');
    expect(runScript(step(job('server-shard'), 'Test'))).toBe('rc=0\nif [ -s "$RUNNER_TEMP/tests.txt" ]; then\n'
      + `  CCRC_FILE_TIMES_OUT="$RUNNER_TEMP/times.json" ${run} --reporter=default --reporter=../.github/ci/file-times-reporter.mjs || rc=$?\n`
      + 'fi\necho "exit=$rc" >> "$GITHUB_OUTPUT"\n');
    for (const id of ['server-shard', 'test-macos']) {
      const jb = id === 'test-macos' ? macJob : job;
      const st = step(jb(id), 'Test');
      expect(st, `${id}: matrix workers reach the Test command`).toMatch(/^ {10}WORKERS: \$\{\{ matrix\.workers \}\}$/m);
      expect(st, `${id}: the Test step runs in server/`).toMatch(/^ {8}working-directory: server$/m);
      // A failed shard must fail its job: no continue-on-error (on the step or the job) but on the Linux shard's
      // quarantined files (fast-merge plan PR 1, pinned below), and the runner's own `bash -e` — no shell override
      // on the step, and no `defaults:` on the job or the workflow.
      expect(softSteps(jb(id)), `${id}: continue-on-error`).toEqual(id === 'test-macos' ? [] : ['Quarantined files']);
      expect(st, `${id}: a shell override on the Test step`).not.toMatch(/^ {8}shell:/m);
      expect(jb(id), `${id}: job-level defaults`).not.toMatch(/^ {4}defaults:/m);
    }
    expect(read(CI), 'workflow-level defaults').not.toMatch(/^defaults:/m);
    expect(read(MACOS), 'workflow-level defaults').not.toMatch(/^defaults:/m);
  });

  it('every server-running job installs through server-deps, and the Linux arm installs strace', () => {
    for (const [id, platform] of [['server-shard', 'linux'], ['trace-shard', 'linux'], ['fast-plan', 'linux'], ['test-macos', 'macos']] as const) {
      expect((id === 'test-macos' ? macJob : job)(id), `${id} must install what any server file needs`)
        .toMatch(new RegExp(`^ {6}- uses: \\./\\.github/actions/server-deps\\n {8}with:\\n {10}platform: ${platform}$`, 'm'));
    }
    const a = read(DEPS);
    // The miss arm of the apt install (D-6770): the hit arm dpkg-installs the cached packages first, and the miss
    // arm runs under a deadline with one retry (D-7686).
    expect(a).toMatch(/^ {4}- name: Install system dependencies \(linux\)\n(?: {6}.*\n)*? {8}\.github\/ci\/apt-bounded\.sh 180 sh -c 'apt-get update && apt-get install -y tmux jq strace python3'$/m);
    expect(a).toMatch(/^ {4}- name: Install system dependencies \(macos\)\n {6}if: inputs\.platform == 'macos'\n {6}shell: bash\n {6}run: \.github\/ci\/bounded\.sh 300 brew install bash tmux flock jq coreutils$/m);
    for (const pkg of ['server', 'agent', 'pwa']) {
      expect(a, `server-deps no longer installs ${pkg}/`).toMatch(new RegExp(`^ {6}working-directory: ${pkg}\\n {6}run: \\.\\./\\.github/ci/bounded\\.sh 180 npm ci$`, 'm'));
    }
    // ui too: pwa reads it as source (the census above), and the cache entry holds all four trees.
    expect(a).toMatch(/^ {6}working-directory: ui\n {6}run: \.\.\/\.github\/ci\/bounded\.sh 180 npm ci$/m);
  });
});

// ── D-7686: no apt-get can hold a job to its limit ──────────────────────────
describe('apt runs only when needed, and never without a deadline (D-7686)', () => {
  /** The Linux apt step's `run: |` body from server-deps (a composite step: 6-space keys, 8-space script). */
  const aptStep = (): string => {
    const all = read(DEPS).split(/^(?= {4}- )/m);
    const st = all.find((p) => p.startsWith('    - name: Install system dependencies (linux)\n'));
    expect(st, 'no Linux apt step').toBeDefined();
    const lines = st!.split('\n');
    const at = lines.findIndex((l) => /^ {6}run: \|$/.test(l));
    expect(at, 'the apt step has no `run: |`').toBeGreaterThan(-1);
    const body: string[] = [];
    for (const l of lines.slice(at + 1)) {
      if (l !== '' && !l.startsWith(' '.repeat(8))) break;
      body.push(l.slice(8));
    }
    return body.join('\n').replace(/\n+$/, '\n');
  };

  /**
   * A PATH holding ONLY fakes plus the few real tools the step and apt-bounded.sh use, so "is tmux in the image"
   * is decided by `present`, not by the box running the test. sudo and timeout pass straight through (timeout drops
   * its `-k N LIMIT`), so the argv that reaches apt-get is the one the runner would run as root.
   */
  const sandbox = (present: string[], aptFailures: number) => {
    const real = (bin: string): string => execFileSync('sh', ['-c', `command -v ${bin}`], { encoding: 'utf8' }).trim();
    const log = join(mkTmp('ccrc-apt-log-'), 'log');
    writeFileSync(log, '');
    const count = `${log}.n`;
    writeFileSync(count, '0');
    const fakes: Record<string, string> = {
      sudo: `echo "sudo $*" >> '${log}'\nexec "$@"`,
      timeout: `echo "timeout $1 $2 $3" >> '${log}'\nshift 3\nexec "$@"`,
      pkill: `echo "pkill $*" >> '${log}'`,
      'apt-get': `echo "apt-get $*" >> '${log}'\nn=$(cat '${count}'); echo $((n + 1)) > '${count}'\n[ "$n" -ge ${aptFailures} ]`,
    };
    for (const bin of present) fakes[bin] = 'exit 0';
    const dir = fakeBin(fakes);
    for (const bin of ['bash', 'sh', 'env', 'cat', 'mkdir', 'cp']) execFileSync('ln', ['-s', real(bin), join(dir, bin)]);
    const script = join(mkTmp('ccrc-apt-step-'), 'step.sh');
    writeFileSync(script, aptStep());
    const r = spawnSync(real('bash'), ['--noprofile', '--norc', '-eo', 'pipefail', script], {
      cwd: REPO, encoding: 'utf8',
      env: { PATH: dir, HIT: '', RUNNER_TEMP: mkTmp('ccrc-apt-rt-'), GITHUB_OUTPUT: join(mkTmp('ccrc-apt-out-'), 'out') },
    });
    return { status: r.status, stdout: r.stdout, log: readFileSync(log, 'utf8') };
  };

  it('all four in the image: the step installs nothing and calls no sudo', () => {
    const r = sandbox(['tmux', 'jq', 'strace', 'python3'], 0);
    expect(r.status).toBe(0);
    expect(r.stdout).toContain('no apt');
    expect(r.log, 'apt ran although every package is in the image').toBe('');
  });

  it('one missing: apt runs as root under the deadline, once when it succeeds', () => {
    const r = sandbox(['tmux', 'jq', 'python3'], 0);
    expect(r.status).toBe(0);
    expect(r.stdout).toContain('not in the image: strace');
    expect(r.log).toMatch(/^sudo env PATH=\S+ timeout -k 10 180 sh -c apt-get update && apt-get install -y tmux jq strace python3$/m);
    expect(r.log.match(/^timeout -k 10 180$/gm), 'one attempt').toHaveLength(1);
    expect(r.log).toContain('apt-get update\napt-get install -y tmux jq strace python3\n');
  });

  it('a failed (or timed-out) attempt is retried once, after killing what it left behind', () => {
    const r = sandbox(['tmux', 'jq', 'python3'], 1);
    expect(r.status).toBe(0);
    expect(r.log.match(/^timeout -k 10 180$/gm), 'two attempts').toHaveLength(2);
    expect(r.log).toContain('sudo pkill -KILL -x apt-get');
    expect(r.stdout).toContain('::warning::apt-bounded: attempt 1 of 2');
  });

  it('two failures fail the step — never a third attempt', () => {
    const r = sandbox(['tmux', 'jq', 'python3'], 99);
    expect(r.status).not.toBe(0);
    expect(r.log.match(/^timeout -k 10 180$/gm), 'exactly two attempts').toHaveLength(2);
  });

  it('every apt-get in the workflows goes through apt-bounded.sh, and storybook-a11y\'s apt half is bounded too', () => {
    const files = ['.github/workflows/ci.yml', '.github/workflows/macos.yml', DEPS];
    for (const f of files) {
      const code = read(f).split('\n').filter((l) => !/^\s*#/.test(l)).join('\n');
      expect(code, `${f}: a bare sudo apt-get`).not.toMatch(/\bsudo apt-get\b/);
      expect(code, `${f}: --with-deps runs apt with no deadline`).not.toMatch(/--with-deps/);
    }
    const sb = steps(job('storybook-a11y')).find((st) => /playwright install-deps/.test(st));
    expect(sb, 'storybook-a11y no longer installs the browser libraries').toBeDefined();
    expect(sb).toMatch(/^ {8}timeout-minutes: \d+$/m);
    expect(sb).toMatch(/^ {10}\.\.\/\.github\/ci\/apt-bounded\.sh \d+ \.\/node_modules\/\.bin\/playwright install-deps chromium$/m);
    expect(sb).toMatch(/^ {10}\.\.\/\.github\/ci\/bounded\.sh \d+ \.\/node_modules\/\.bin\/playwright install chromium$/m);
  });
});

// ── D-7689: every install command has a deadline and one retry ───────────────
describe('every install command runs under a deadline, at most twice (D-7689)', () => {
  const BOUNDED = join(REPO, '.github', 'ci', 'bounded.sh');
  const real = (bin: string): string => execFileSync('sh', ['-c', `command -v ${bin}`], { encoding: 'utf8' }).trim();

  /**
   * Runs bounded.sh with a PATH of fakes only: `deadline` is the fake deadline tool's name (timeout, gtimeout, or
   * none — then the script must fall back to perl), and `install` fails its first `failures` calls.
   */
  const sandbox = (deadline: 'timeout' | 'gtimeout' | 'none', failures: number, args?: string[]) => {
    const log = join(mkTmp('ccrc-bounded-log-'), 'log');
    writeFileSync(log, '');
    const count = `${log}.n`;
    writeFileSync(count, '0');
    const fakes: Record<string, string> = {
      install: `echo "install $*" >> '${log}'\nn=$(cat '${count}'); echo $((n + 1)) > '${count}'\n[ "$n" -ge ${failures} ]`,
    };
    if (deadline !== 'none') fakes[deadline] = `echo "${deadline} $1 $2 $3" >> '${log}'\nshift 3\nexec "$@"`;
    const dir = fakeBin(fakes);
    for (const bin of ['bash', 'sh', 'env', 'cat', 'perl']) execFileSync('ln', ['-s', real(bin), join(dir, bin)]);
    const r = spawnSync(real('bash'), [BOUNDED, ...(args ?? ['90', 'install', 'ci'])], {
      encoding: 'utf8', env: { PATH: dir }, timeout: 30_000,
    });
    return { status: r.status, stdout: r.stdout, stderr: r.stderr, log: readFileSync(log, 'utf8') };
  };

  it('a command that succeeds runs once, under `timeout -k 10 <seconds>`', () => {
    const r = sandbox('timeout', 0);
    expect(r.status).toBe(0);
    expect(r.log).toBe('timeout -k 10 90\ninstall ci\n');
  });

  it('a failed (or timed-out) attempt is retried once, with a warning; two failures fail — never a third attempt', () => {
    const once = sandbox('timeout', 1);
    expect(once.status).toBe(0);
    expect(once.log.match(/^install ci$/gm), 'two attempts').toHaveLength(2);
    expect(once.stdout).toContain('::warning::bounded: attempt 1 of 2 failed or passed 90s: install ci');
    const never = sandbox('timeout', 99);
    expect(never.status).not.toBe(0);
    expect(never.log.match(/^install ci$/gm), 'exactly two attempts').toHaveLength(2);
  });

  it('macOS: gtimeout (coreutils) when there is no timeout, and perl\'s alarm when there is neither — never no deadline', () => {
    const g = sandbox('gtimeout', 0);
    expect(g.status).toBe(0);
    expect(g.log).toBe('gtimeout -k 10 90\ninstall ci\n');
    // The perl arm, for real: a command that would sleep 30 s is cut at 1 s, twice, and the script fails.
    const dir = fakeBin({ hang: 'exec perl -e "sleep 30"' });
    for (const bin of ['bash', 'perl']) execFileSync('ln', ['-s', real(bin), join(dir, bin)]);
    const t0 = Date.now();
    const r = spawnSync(real('bash'), [BOUNDED, '1', 'hang'], { encoding: 'utf8', env: { PATH: dir }, timeout: 25_000 });
    expect(r.status).not.toBe(0);
    expect(r.stdout.match(/::warning::bounded: attempt [12] of 2/g)).toHaveLength(2);
    expect(Date.now() - t0, 'the perl deadline did not cut the command').toBeLessThan(15_000);
  });

  it('refuses a missing or non-numeric deadline', () => {
    for (const args of [['install'], ['soon', 'install'], ['0', 'install']]) {
      const r = sandbox('timeout', 0, args);
      expect(r.status, args.join(' ')).toBe(2);
      expect(r.log, 'ran anyway').toBe('');
    }
  });

  /** Code lines only (comments dropped) of every workflow and composite action. */
  const sources = (): Array<[string, string]> => {
    const workflows = readdirSync(join(REPO, '.github', 'workflows')).filter((f) => /\.ya?ml$/.test(f))
      .map((f) => `.github/workflows/${f}`);
    const actions = readdirSync(join(REPO, '.github', 'actions')).map((d) => `.github/actions/${d}/action.yml`)
      .filter((f) => existsSync(join(REPO, f)));
    expect(workflows, 'the workflow scan went vacuous').toContain(CI);
    expect(actions, 'the composite-action scan went vacuous').toContain(DEPS);
    return [...workflows, ...actions].map((f) => [f, read(f).split('\n').filter((l) => !/^\s*#/.test(l)).join('\n')]);
  };

  it('every npm ci, brew install and playwright browser download goes through bounded.sh, with a deadline of at most 5 minutes', () => {
    let seen = 0;
    for (const [f, code] of sources()) {
      for (const m of code.matchAll(/^.*\b(?:npm ci|brew install|playwright install(?!-deps))\b.*$/gm)) {
        if (/^\s*(?:- )?(?:name|description):/.test(m[0])) continue; // prose, not a command
        seen++;
        // `../ci/bounded.sh` is the spelling of a step whose working directory is `.github/e2e` (install-e2e.yml).
        const bound = /(?:^|\s)(?:(?:\.\.\/)?\.github\/ci|\.\.\/ci)\/bounded\.sh (\d+) (?:npm ci|brew install|\.\/node_modules\/\.bin\/playwright install)\b/.exec(m[0]);
        expect(bound, `${f}: an install with no deadline: ${m[0].trim()}`).not.toBeNull();
        expect(Number(bound![1]), `${f}: ${m[0].trim()}`).toBeLessThanOrEqual(300);
      }
    }
    expect(seen, 'the install census went vacuous').toBeGreaterThanOrEqual(14);
  });

  it('every cache restore (actions/cache/restore and setup-node\'s npm cache) gives up on a stalled download after 3 minutes', () => {
    // @actions/cache reads SEGMENT_DOWNLOAD_TIMEOUT_MINS (default 10) and treats a download past it as a MISS, so a
    // stalled restore falls to the bounded npm ci instead of holding the job. Workflow-level, so the composite's
    // restore steps and every setup-node inherit it.
    for (const f of [CI, MACOS]) {
      expect(read(f), f).toMatch(/^env:\n(?: {2}.*\n| *\n)*? {2}SEGMENT_DOWNLOAD_TIMEOUT_MINS: '3'$/m);
    }
  });
});

// ── D-6770: dependencies are installed once per run ─────────────────────────
describe('ci.yml: dependencies are installed once per run, and handed to the jobs (D-6770)', () => {
  const NPM_CI_STEPS = ['Install server', 'Install agent dependencies', 'Install pwa dependencies', 'Install ui dependencies'];

  it('the npm ci steps of server-deps run only on a cache miss, and macOS (no restore step) still installs', () => {
    const a = read(DEPS);
    const all = a.split(/^(?= {4}- )/m).filter((p) => /^ {4}- /.test(p));
    for (const name of NPM_CI_STEPS) {
      const st = all.find((p) => p.startsWith(`    - name: ${name}`));
      expect(st, `no step "${name}"`).toBeDefined();
      expect(st, `${name} runs on a hit`).toMatch(/^ {6}if: steps\.trees\.outputs\.cache-hit != 'true'$/m);
    }
    // The restore is Linux-only; on macOS the output is empty, so `!= 'true'` holds and the install runs.
    expect(a).toMatch(/^ {4}- name: Restore the installed trees \(linux\)\n {6}id: trees\n {6}if: inputs\.platform == 'linux'\n {6}uses: actions\/cache\/restore@v4$/m);
  });

  it('the cache key is the lockfile hashes, the runner image (OS name for the trees, exact version for the packages) and the node version — no branch, ref, run or actor', () => {
    const a = read(DEPS);
    const keyStep = /- name: Name the cache entries \(linux\)\n(?: {6}.*\n| *\n)*/.exec(a)?.[0] ?? '';
    expect(keyStep, 'the key step is gone').not.toBe('');
    for (const lock of ['server', 'agent', 'pwa', 'ui']) expect(keyStep).toContain(`${lock}/package-lock.json`);
    expect(keyStep).toContain('ImageOS');
    expect(keyStep, 'the packages are keyed on the exact image').toContain('ImageVersion');
    expect(keyStep).toContain('node --version');
    expect(keyStep, 'a key that varies with the branch defeats the once-per-run install')
      .not.toMatch(/GITHUB_(?:REF|HEAD_REF|BASE_REF|RUN_ID|RUN_NUMBER|RUN_ATTEMPT|SHA|ACTOR)|github\./);
    for (const entry of ['trees', 'apt']) expect(keyStep).toMatch(new RegExp(`echo "${entry}=`));
  });

  it('only the deps job saves the cache; every other caller restores it read-only', () => {
    const a = read(DEPS);
    expect(a).toMatch(/^ {2}save:\n(?: {4}.*\n)*? {4}default: 'false'$/m);
    const saves = a.split(/^(?= {4}- )/m).filter((p) => /uses: actions\/cache\/save@/.test(p));
    expect(saves, 'one save per cache entry: the trees and the packages').toHaveLength(2);
    for (const st of saves) expect(st, 'a save that runs without save: true').toMatch(/if: .*inputs\.save == 'true'/);
    expect(a, 'actions/cache itself would save on every caller').not.toMatch(/uses: actions\/cache@/);
    const callers = [...jobs(read(CI))].filter(([, b]) => /^ {6}- uses: \.\/\.github\/actions\/server-deps$/m.test(b));
    expect(callers.map(([id]) => id).sort()).toEqual(['deps', 'fast-plan', 'mask-perf', 'node-floor', 'pwa-shard', 'pwa-static', 'server-perf', 'server-shard', 'trace-shard']);
    const macCallers = [...jobs(read(MACOS))].filter(([, b]) => /^ {6}- uses: \.\/\.github\/actions\/server-deps$/m.test(b));
    expect(macCallers.map(([id]) => id)).toEqual(['test-macos']);
    for (const [id, b] of macCallers) expect(/save: 'true'/.test(b), `${id}: only deps may save`).toBe(false);
    for (const [id, b] of callers) {
      const saves = /save: 'true'/.test(b);
      expect(saves, `${id}: only deps may save`).toBe(id === 'deps');
    }
  });

  it('the deps job installs both node versions the consumers run, and the floor one is engines.node', () => {
    const b = job('deps');
    expect(jobKey(b, 'timeout-minutes')).toBe('30');
    const m = /^ {8}node: \[([^\]]+)\]$/m.exec(b);
    expect(m, 'the node axis').not.toBeNull();
    const versions = m![1].split(',').map((v) => v.trim().replace(/['"]/g, ''));
    const range = (JSON.parse(read('server/package.json')) as { engines: { node: string } }).engines.node;
    expect(versions).toEqual(['22', range.replace(/^>=/, '')]);
    expect(b).toMatch(/^ {10}node-version: \$\{\{ matrix\.node \}\}$/m);
  });

  it('server shards, trace shards and the Node floor need deps but still run when it fails (a fallback install)', () => {
    // server-shard needs fast-plan too: a fast pull request runs its matrix (operator ruling 2026-10-28).
    for (const [id, want] of [['server-shard', ['deps', 'fast-plan', 'select']], ['trace-shard', ['deps', 'select']], ['fast-plan', ['deps', 'select']]] as const) {
      expect(needs(job(id)), id).toEqual(want);
      expect(jobKey(job(id), 'if'), id).toMatch(/^\$\{\{ !cancelled\(\) && /);
    }
    expect(needs(job('node-floor'))).toEqual(['deps', 'select']); // select lends only its floor output (D-6771)
    expect(jobKey(job('node-floor'), 'if')).toBe('${{ !cancelled() }}');
    // The required legs stay needs-free (pinned above): they install themselves.
    for (const id of ['test', 'build-pwa', 'browser-pwa']) expect(needs(job(id)), id).toEqual([]);
  });

  it('pwa is typechecked once per run: test (pwa) runs tsc, build-pwa runs vite build alone', () => {
    const build = job('build-pwa').split('\n').filter((l) => !/^\s*#/.test(l)).join('\n');
    expect(build, 'build-pwa runs tsc a second time through `npm run build`').not.toMatch(/npm run build/);
    expect(build).toMatch(/^ {8}run: \.\/node_modules\/\.bin\/vite build$/m);
    expect(build).not.toMatch(/\btsc\b[^\n]*--noEmit/);
    expect(step(job('test'), 'Typecheck')).toMatch(/^ {8}run: \.\/node_modules\/\.bin\/tsc --noEmit$/m);
    // package.json's build is still `tsc && vite build` for a developer's `npm run build`; the CI step is its second half.
    expect(JSON.parse(read('pwa/package.json')).scripts.build).toBe('tsc --noEmit && vite build');
  });
});

// ── the node-floor leg (ccrc history spec 2026-10-05 §9.9, pin O18) ─────────
// Every other leg's node-version is '22', which setup-node resolves to the
// newest 22.x, so no other leg can tell a floor that holds from one that only
// holds on a newer interpreter. The setup-node comment on `server-shard` used
// to say nothing pinned a node-version string against `engines.node`; this
// describe is that pin, for the one job whose string has to equal it.
describe('ci.yml: the node-floor leg runs on exactly the declared floor (spec 2026-10-05 §9.9, O18)', () => {
  /** `engines.node` without its `>=` — node-floor.test.ts's one-range-form
   *  rule, re-derived here rather than imported (importing a .test.ts file
   *  registers its whole suite a second time). */
  const floor = (): string => {
    const range = (JSON.parse(read('server/package.json')) as { engines?: { node?: string } }).engines?.node ?? '';
    const m = /^>=(\d+\.\d+\.\d+)$/.exec(range.trim());
    expect(m, `server/package.json engines.node is not one '>=x.y.z' range: ${JSON.stringify(range)}`).not.toBeNull();
    return m![1];
  };

  it('sets node-version to the engines floor, exactly and once (O18)', () => {
    const b = job('node-floor');
    // D-4261: count the setup-node STEPS and every node-version key in any
    // quoting, so a second step (or a re-quoted line) cannot move the leg off
    // the floor while this pin reads only the one line it knew.
    expect(b.match(/uses:\s*actions\/setup-node@/g) ?? [], 'the node-floor leg must have exactly one setup-node step').toHaveLength(1);
    const versions = [...b.matchAll(/^\s+node-version:\s*['"]?([^'"\s]+)['"]?\s*$/gm)].map((m) => m[1]);
    expect(versions, 'the node-floor leg must set node-version exactly once').toHaveLength(1);
    expect(versions[0], 'the leg must run the floor itself — any newer 22.x proves nothing about it').toBe(floor());
    // A version FILE would hand setup-node the range `>=x.y.z`, which resolves
    // to the newest match: the very thing this leg exists not to do.
    expect(b).not.toMatch(/node-version-file/);
  });

  it('is named for the version it runs, needs only select and the dependency install, and never skips itself', () => {
    const b = job('node-floor');
    expect(jobKey(b, 'name'), 'the check name must not claim a version the leg does not run').toBe(`node floor (${floor()})`);
    // A job-level `if:` that skips it reads as red in full-suite and as nothing
    // on a pull request; a failed `needs:` skips it the same way. So its
    // needs are ones it survives losing: `deps` (D-6770: the installed trees)
    // is an optimisation — `!cancelled()` runs it after a failed or skipped
    // `deps`, and server-deps then installs for itself — and `select` only
    // lends its `floor` output (D-6771).
    expect(jobKey(b, 'if')).toBe('${{ !cancelled() }}');
    expect(needs(b)).toEqual(['deps', 'select']);
  });

  it('skips by STEP, on a refresh, a rebuild, a fast pull request or a pull request that left its inputs alone (D-6771)', () => {
    // D-7868: and a docs-only merge-queue group, which select answers `fast` for (reach.mjs `queueScope`).
    const leg = "${{ (github.event.schedule == '23 */3 * * *' || inputs.mode == 'refresh' || inputs.mode == 'rebuild' || (github.event_name == 'pull_request' && (needs.select.outputs.fast == 'true' || needs.select.outputs.floor != 'true' || needs.select.outputs.docs_followup == 'true')) || (github.event_name == 'merge_group' && needs.select.outputs.fast == 'true')) && 'skip' || 'run' }}";
    const b = job('node-floor');
    expect(b, 'the job-level leg switch').toContain(`\n    env:\n      CCRC_LEG: ${leg}\n`);
    const s = steps(b);
    expect(s.length, 'node-floor parsed no steps').toBeGreaterThan(0);
    for (const st of s) expect(st, `a step runs even on a refresh:\n${st}`).toMatch(/^(?: {6}- | {8})if: env\.CCRC_LEG == 'run'$/m);
  });

  it('installs through server-deps and runs exactly its list through vitest.select.config.ts', () => {
    const b = job('node-floor');
    expect(b, 'node-floor must install what any server file needs')
      .toMatch(/^ {6}- uses: \.\/\.github\/actions\/server-deps\n {8}if: env\.CCRC_LEG == 'run'\n {8}with:\n {10}platform: linux$/m);
    const st = step(b, 'Test');
    expect(st).toMatch(/^ {8}working-directory: server$/m);
    expect(b, 'a failed run must fail the job').not.toMatch(/continue-on-error/);
    expect(st, 'no shell override: the runner\'s own bash -e').not.toMatch(/^ {8}shell:/m);
    const lines = runScript(st).split('\n');
    expect(lines[0]).toBe('cat > "$RUNNER_TEMP/tests.txt" <<\'EOF\'');
    const end = lines.indexOf('EOF');
    expect(end, 'the list has no closing EOF line').toBeGreaterThan(1);
    const listed = lines.slice(1, end);
    expect(listed, 'the leg exists for this file first').toContain('test/node-floor.test.ts');
    expect(new Set(listed).size, 'a file is listed twice').toBe(listed.length);
    for (const f of listed) {
      expect(f, `not a server test path: ${f}`).toMatch(/^test\/[\w.-]+\.test\.ts$/);
      expect(existsSync(join(REPO, 'server', f)), `${f} is listed but does not exist`).toBe(true);
    }
    // Exact after the list: nothing appended, nothing commented out.
    expect(lines.slice(end + 1)).toEqual([
      'CCRC_TEST_LIST="$RUNNER_TEMP/tests.txt" ./node_modules/.bin/vitest run --config vitest.select.config.ts', '']);
  });
});

describe('the node-floor leg is skipped on a pull request only when nothing it loads moved (D-6771)', () => {
  const pathspecs = (): string[] => {
    const script = runScript(step(job('select'), 'Does this pull request touch the node floor\'s inputs?'));
    const body = script.slice(script.indexOf('git diff --name-only'), script.indexOf('); then'));
    return [...body.matchAll(/'([^']+)'|(\S+\.(?:ts|mjs))/g)].map((m) => m[1] ?? m[2]!).filter((x) => !x.startsWith('--'));
  };
  const covers = (spec: string, file: string): boolean => {
    const g = spec.replace(/^:\(glob\)/, '');
    if (g === file) return true;
    const re = new RegExp('^' + g.split(/(\*\*\/|\*\*|\*)/).map((t) => (t === '**/' ? '(?:.*/)?' : t === '**' ? '.*' : t === '*' ? '[^/]*' : t.replace(/[.+^${}()|[\]\\]/g, '\\$&'))).join('') + '$');
    return re.test(file);
  };

  it('the static pathspec covers every file vitest.config.ts loads for every run, and the manifests', () => {
    const cfg = read('server/vitest.config.ts');
    const loaded = [...new Set([...cfg.matchAll(/(?:globalSetup|setupFiles):\s*\[([^\]]*)\]/g)]
      .flatMap((m) => [...m[1]!.matchAll(/'([^']+)'/g)].map((x) => `server/${x[1]}`)))];
    expect(loaded.length, 'vitest.config.ts names no setup file — the derivation saw nothing').toBeGreaterThan(1);
    const specs = pathspecs();
    for (const f of [...loaded, 'server/package.json', 'agent/package-lock.json', 'ccd/history/x.mjs', '.github/workflows/ci.yml', 'server/vitest.config.ts', 'server/vitest.select.config.ts', 'server/.nvmrc']) {
      expect(specs.some((sp) => covers(sp, f)), `${f} moves the floor's result but no pathspec covers it`).toBe(true);
    }
  });

  it('the Select step hands select.mjs the floor job\'s own test list and the static answer', () => {
    const script = runScript(step(job('select'), 'Select'));
    expect(script).toContain('/^  node-floor:$/,/^  [a-z-]*:$/p');
    expect(script).toContain('--floor-list "$RUNNER_TEMP/floor-list.txt" --floor-static "${FLOOR:-true}"');
    expect(script, 'floor is select.mjs\'s output now, not re-emitted here').not.toContain('echo "floor=');
  });
});

describe('the node-floor leg runs every history test file on the floor interpreter (spec 2026-10-05 §9.9)', () => {
  // The 22.16.0 leg exists because history needs FTS5 and a GC-safe `.iterate()` that 22.15 lacks; a history
  // test that never runs on the floor proves nothing about it. So the leg's list is DERIVED from the directory:
  // a new `history-*.test.ts` without its line here reds, and so does a line naming a file that is gone.
  it('its Test step lists node-floor.test.ts, every history-*.test.ts and measure-history.test.ts, and nothing else', () => {
    const script = runScript(step(job('node-floor'), 'Test'));
    const listed = [...script.matchAll(/\btest\/([\w.-]+\.test\.ts)\b/g)].map((m) => m[1]!).sort();
    const history = readdirSync(join(REPO, 'server', 'test')).filter((f) => /^history-[\w.-]+\.test\.ts$/.test(f));
    expect(history.length, 'no history-*.test.ts file exists — the derivation saw nothing').toBeGreaterThan(2);
    expect(listed, 'the 22.16.0 leg does not run exactly the history test files — add the new one to its list')
      .toEqual(['measure-history.test.ts', 'node-floor.test.ts', ...history].sort());
  });
});

// ── the real-browser leg (native Docs reader spec 2026-10-01 §5.7) ──────────
//
// pwa's second vitest config, driving a real Chrome. Not a branch-protection
// check (operator ruling 2026-10-13): what makes it count is full-suite's
// `needs:` and RESULTS (pinned above), and the step-skip and no-if/no-needs
// rules it shares with the required legs (pinned above). Here: its one name,
// its runner and deadline, and exactly what it runs.
describe('ci.yml: the browser leg (native Docs reader spec 2026-10-01 §5.7)', () => {
  it('is one job, `browser-pwa`, named `browser (pwa) i/n` over a shard matrix, on ubuntu-24.04 with a 30-minute deadline (D-7746, D-9055)', () => {
    const b = job('browser-pwa');
    expect(jobKey(b, 'name')).toBe('browser (pwa) ${{ matrix.shard }}/${{ matrix.total }}');
    const named = [...jobs(read(CI)).values()].map((x) => jobKey(x, 'name'));
    expect(named.filter((n) => n?.startsWith('browser (pwa)')), 'two jobs report `browser (pwa)`').toHaveLength(1);
    expect(jobKey(b, 'runs-on')).toBe('ubuntu-24.04');
    // 30 minutes (D-9055): a shard expects about eleven, and a slow runner ran a green shard past 20 at about 1.7
    // times a fast runner's time. The limit is for a wedged job, with room for a runner at about twice the usual time.
    expect(jobKey(b, 'timeout-minutes')).toBe('30');
    // The shards are exactly 1..total, so `--shard=i/n` covers the whole browser config.
    const total = /^ {8}total: \[(\d+)\]$/m.exec(b)?.[1];
    const list = /^ {8}shard: \[([\d, ]+)\]$/m.exec(b)?.[1];
    expect(total, 'the shard matrix names no total').toBeDefined();
    expect(list!.split(',').map((x) => Number(x.trim()))).toEqual(Array.from({ length: Number(total) }, (_, i) => i + 1));
    // FOUR shards (D-9026): at three (D-8167, after two shards took 14 to 19 minutes), the second shard took 916 s to
    // 1,211 s in the ten merge-queue runs created from 00:17Z to 01:58Z on 2026-11-25 and was cancelled twice at the
    // 20-minute limit while its tests still passed, with the file-time table 36 files behind and one file grown from
    // 360 s to 870 s. The count is a measured choice, and so is the limit (D-9055): a change to either is a deliberate
    // edit with new times in the job's comment. FIVE (Overlord wave 349): at four, a green queue run's fourth shard took
    // 25.2 minutes of tests and the next run's was cancelled at 30 with every finished file green, the table 48 of 165
    // files behind; refreshed and split in five, a shard simulates at about 875 s, the Docs drawer's own floor.
    expect(Number(total), 'the browser leg runs as five shards (Overlord wave 349)').toBe(5);
    expect(b).toMatch(/^ {6}fail-fast: false$/m);
  });

  it('checks out, sets up Node 22, installs pwa with npm ci, and runs the browser config with the local vitest', () => {
    const s = steps(job('browser-pwa'));
    // Seven, and the six flake steps of fast-merge plan PR 1 (the quarantine list, the plan, the retry, its judge, the
    // quarantined files and their record), pinned in the flakes block.
    expect(s, 'the browser leg has exactly thirteen steps (the two asks are the second and third)').toHaveLength(13);
    // A version pin is a deliberate edit, so a future bump reds it again
    // (D-6739: the pins name the majors #364 moved to).
    expect(s[0]).toMatch(/^ {6}- uses: actions\/checkout@v7\n/);
    expect(s[1]).toMatch(/^ {6}- name: Can this change reach the browser tests\?\n/);
    expect(s[2]).toMatch(/^ {6}- name: Can this merge-queue group reach the browser tests\?\n/);
    expect(s[3]).toMatch(/^ {6}- uses: actions\/setup-node@v7\n/);
    expect(s[3]).toMatch(/^ {10}node-version: '22'$/m);
    expect(s[3]).toMatch(/^ {10}cache-dependency-path: \|\n {12}pwa\/package-lock\.json\n {12}ui\/package-lock\.json$/m);
    expect(step(job('browser-pwa'), 'Install')).toMatch(/^ {8}working-directory: pwa\n {8}run: \.\.\/\.github\/ci\/bounded\.sh 180 npm ci\n/m);
    // pwa reads @ccrc/ui as SOURCE and the leg's imports reach it, so ui is installed too, before the Test step.
    expect(step(job('browser-pwa'), 'Install @ccrc/ui')).toMatch(/^ {8}working-directory: ui\n {8}run: \.\.\/\.github\/ci\/bounded\.sh 180 npm ci\n/m);
    expect(s.findIndex((st) => /- name: Install @ccrc\/ui$/m.test(st)), 'ui is installed before the Test step')
      .toBeLessThan(s.findIndex((st) => /- name: Test$/m.test(st)));
    expect(runScript(step(job('browser-pwa'), 'Test'))).toBe('rc=0\n# shellcheck disable=SC2086\n'
      + 'CCRC_FILE_TIMES_OUT="$RUNNER_TEMP/times.json" ./node_modules/.bin/vitest run --config vitest.browser.config.ts --shard=${{ matrix.shard }}/${{ matrix.total }} $EXCLUDE --reporter=default --reporter=../.github/ci/file-times-reporter.mjs || rc=$?\n'
      + 'echo "exit=$rc" >> "$GITHUB_OUTPUT"\n');
    expect(step(job('browser-pwa'), 'Test')).toMatch(/^ {8}working-directory: pwa$/m);
  });

  it('reads no secret and asks for no permission of its own', () => {
    const b = job('browser-pwa');
    expect(b).not.toContain('secrets.');
    expect(b).not.toMatch(/^ {4}permissions:/m);
  });
});

// ── the queue's browser skip (the owner's ruling of 2026-11-02) ─────────────
//
// In a merge-queue run the browser shards skip their TESTS when no file in the group can reach them (reach.mjs
// `queueScope`; a docs-only group above all). The skip is by STEP, as every leg's is: the job still runs, every step
// after the asks is skipped, and the shard reports success. So `test (pwa)`'s queue refusal, which passes only a
// browser result of `success`, passes a deliberate skip and still refuses a shard that failed or was cancelled, and a
// job skipped by `if:` too (browser-pwa carries no job-level `if:`, pinned above). Both halves are EVALUATED here,
// on the workflow's own expressions, by a reader of the small grammar they use.

/** GitHub's value of `expr` in `ctx`: the `==`, `!=`, `&&`, `||`, `!` and parentheses over string literals and
 *  context paths that the workflow's `if:`s use. A path `ctx` does not hold reads as '' (a skipped step's output
 *  does). Anything else throws, so an expression this reader cannot follow is red, never guessed. */
function evalIf(expr: string, ctx: Readonly<Record<string, string>>): boolean {
  const toks = expr.match(/'[^']*'|==|!=|&&|\|\||!|\(|\)|[A-Za-z_][\w.-]*|\S/g) ?? [];
  let i = 0;
  const peek = (): string | undefined => toks[i];
  const take = (t?: string): string => {
    const got = toks[i++];
    if (got === undefined || (t !== undefined && got !== t)) throw new Error(`cannot read \`${expr}\` at token ${i}`);
    return got;
  };
  const truthy = (v: string | boolean): boolean => (typeof v === 'boolean' ? v : v !== '');
  const operand = (): string | boolean => {
    const t = take();
    if (t === '(') { const v = or(); take(')'); return v; }
    if (t.startsWith("'")) return t.slice(1, -1);
    if (/^[A-Za-z_][\w.-]*$/.test(t) && peek() !== '(') return ctx[t] ?? '';
    throw new Error(`cannot read \`${expr}\`: unexpected \`${t}\``);
  };
  const compare = (): string | boolean => {
    if (peek() === '!') { take(); return !truthy(compare()); }
    const a = operand();
    if (peek() === '==' || peek() === '!=') {
      const op = take();
      const b = operand();
      return op === '==' ? String(a) === String(b) : String(a) !== String(b);
    }
    return a;
  };
  const and = (): string | boolean => { let v = compare(); while (peek() === '&&') { take(); const r = compare(); v = truthy(v) && truthy(r); } return v; };
  const or = (): string | boolean => { let v = and(); while (peek() === '||') { take(); const r = and(); v = truthy(v) || truthy(r); } return v; };
  const v = or();
  if (i !== toks.length) throw new Error(`cannot read \`${expr}\`: trailing \`${toks.slice(i).join(' ')}\``);
  return truthy(v);
}

/** A step's `if:`, from its dash line or its first-level key; null when it has none. */
function stepIf(st: string): string | null {
  return /^(?: {6}- | {8})if: (.*)$/m.exec(st)?.[1] ?? null;
}

/** The names (or `uses:`) of the browser leg's steps that RUN in `ctx`, in order. */
function browserStepsRun(ctx: Readonly<Record<string, string>>): string[] {
  return steps(job('browser-pwa')).filter((st) => { const c = stepIf(st); return c === null || evalExpr(c, ctx); })
    .map((st) => /^ {6}- (?:name|uses): (.*)$/m.exec(st)![1]!);
}

describe('the queue\'s browser skip (owner ruling 2026-11-02): a deliberate skip is a success, a red or cancelled shard is not', () => {
  const REFUSAL = 'Refuse a browser suite that did not succeed in the merge queue';

  it('the reader agrees with GitHub on the forms the browser leg and test (pwa) use', () => {
    expect(evalIf("a == 'x' && b != 'y'", { a: 'x', b: 'z' })).toBe(true);
    expect(evalIf("a == 'x' && b != 'y'", { a: 'x', b: 'y' })).toBe(false);
    expect(evalIf("(a == 'x' || a == 'y') && !c", { a: 'y' })).toBe(true);
    expect(evalIf("steps.reach.outputs.skip != 'true'", {})).toBe(true); // a skipped step's output reads ''
    expect(() => evalIf("contains(a, 'x')", {})).toThrow(/cannot read/);
  });

  it("test (pwa)'s queue refusal passes a browser result of success, and refuses failure, cancelled and skipped", () => {
    const cond = stepIf(step(job('pwa'), REFUSAL));
    expect(cond).not.toBeNull();
    expect(step(job('pwa'), REFUSAL)).toMatch(/^ {8}run: exit 1\n/m);
    const refuses = (event: string, result: string): boolean => evalIf(cond!, { 'github.event_name': event, 'needs.browser-pwa.result': result });
    expect(refuses('merge_group', 'success'), 'a deliberate skip (every shard success) is refused').toBe(false);
    for (const result of ['failure', 'cancelled', 'skipped', '']) expect(refuses('merge_group', result), result).toBe(true);
    // Off the queue the browser suite stays advisory: the refusal never runs.
    for (const event of ['pull_request', 'schedule', 'workflow_dispatch']) expect(refuses(event, 'failure'), event).toBe(false);
  });

  it('a group that cannot reach the browser tests runs only the checkout and the ask, so the shard reports success', () => {
    const b = job('browser-pwa');
    // Nothing turns a skip into anything but success, or a red into a skip: no job-level if (pinned above), no
    // continue-on-error but the quarantined files' (fast-merge plan PR 1), and the asks themselves are never skipped
    // by a failure of another step.
    expect(jobKey(b, 'if')).toBeNull();
    expect(softSteps(b)).toEqual(['Quarantined files']);
    const queueRun = (skip: string) => browserStepsRun({ 'env.CCRC_LEG': 'run', 'github.event_name': 'merge_group', 'steps.queue-reach.outputs.skip': skip });
    const ask = step(b, 'Can this merge-queue group reach the browser tests?');
    expect(ask).toContain('        id: queue-reach\n');
    expect(ask).toContain("        if: env.CCRC_LEG == 'run' && github.event_name == 'merge_group'\n");
    expect(ask).toContain('          QUEUE_BASE: ${{ github.event.merge_group.base_sha }}\n');
    expect(ask).toContain('        run: node .github/ci/reach.mjs --pkg browser --event merge_group --base "$QUEUE_BASE"\n');
    // Every step after the two asks is gated on BOTH answers, and on nothing wider: a further `&&` only narrows (the
    // flake steps of fast-merge plan PR 1 read earlier steps' answers), and no `||` routes around the gate.
    const gate = "env.CCRC_LEG == 'run' && steps.reach.outputs.skip != 'true' && steps.queue-reach.outputs.skip != 'true'";
    for (const st of steps(b).slice(3)) {
      const c = stepIf(st)!;
      expect(c === gate || c.startsWith(`${gate} && `), st).toBe(true);
      expect(c, st).not.toContain('||');
    }
    expect(queueRun('true'), 'a deliberate skip').toEqual(['actions/checkout@v7', 'Can this merge-queue group reach the browser tests?']);
    expect(queueRun('false'), 'a group that reaches the browser tests runs them')
      .toEqual(['actions/checkout@v7', 'Can this merge-queue group reach the browser tests?', 'actions/setup-node@v7', 'Install', 'Install @ccrc/ui', 'Quarantine list', 'Test', 'Keep the flakes']);
    // The queue's ask runs only in the queue, and a pull request's only on a pull request.
    const prRun = browserStepsRun({ 'env.CCRC_LEG': 'run', 'github.event_name': 'pull_request', 'steps.reach.outputs.skip': 'false' });
    expect(prRun).not.toContain('Can this merge-queue group reach the browser tests?');
    expect(prRun).toContain('Test');
    const daily = browserStepsRun({ 'env.CCRC_LEG': 'run', 'github.event_name': 'schedule' });
    expect(daily, 'the daily run asks nothing and runs the tests').toEqual(['actions/checkout@v7', 'actions/setup-node@v7', 'Install', 'Install @ccrc/ui', 'Quarantine list', 'Test', 'Keep the flakes']);
    // A refresh still skips every step.
    expect(browserStepsRun({ 'env.CCRC_LEG': 'skip', 'github.event_name': 'merge_group' })).toEqual([]);
  });

  it('the checkout keeps the history the queue\'s ask diffs against (the group\'s base sha)', () => {
    expect(steps(job('browser-pwa'))[0]).toMatch(/^ {10}fetch-depth: 0$/m);
  });
});

// ── a docs-only change (D-7868, the operator's direction of 2026-11-03) ────
//
// A docs-only merge-queue group (reach.mjs `docsOnly`: every file under docs/, none of them infrastructure) runs the
// server tests a pull request runs for its change (select answers `fast`, so fast-plan plans them from the queue's
// base), skips the node floor's tests (its leg switch) and the agent's (its queue ask), and runs the pwa suite whole.
// Every required summary still passes, because every skip is by STEP. A mixed group runs exactly as before. All of it
// is EVALUATED here, on the workflow's own expressions, with each leg's answer taken from reach.mjs itself.

/** `evalIf` over a job- or step-level `${{ … }}` condition: the wrapper stripped, `!cancelled()` and `always()` read as
 *  true (no run here is cancelled), and `contains(fromJSON('[…]'), X)` read as the disjunction it is. */
function evalExpr(expr: string, ctx: Readonly<Record<string, string>>): boolean {
  let e = expr.trim().replace(/^\$\{\{\s*([\s\S]*?)\s*\}\}$/, '$1');
  e = e.replace(/!cancelled\(\)/g, "'t'").replace(/always\(\)/g, "'t'");
  e = e.replace(/contains\(fromJSON\('\[([^\]]*)\]'\), ([\w.-]+)\)/g, (_m, list: string, x: string) =>
    `(${list.split(',').map((v) => `${x} == '${v.trim().replace(/^"|"$/g, '')}'`).join(' || ')})`);
  return evalIf(e, ctx);
}

/** The leg switch of a job: true when `CCRC_LEG` evaluates to `skip`. */
function legSkips(block: string, ctx: Readonly<Record<string, string>>): boolean {
  const leg = /^ {6}CCRC_LEG: \$\{\{ \(([\s\S]*)\) && 'skip' \|\| 'run' \}\}$/m.exec(block)?.[1];
  expect(leg, 'a job with no leg switch of the usual shape').toBeDefined();
  return evalIf(leg!, ctx);
}

/** The names (or `uses:`) of a job's steps that run in `ctx`. */
function stepsRun(id: string, ctx: Readonly<Record<string, string>>): string[] {
  return steps(job(id)).filter((st) => { const c = stepIf(st); return c === null || evalExpr(c, ctx); })
    .map((st) => /^ {6}- (?:name|uses|if): (.*)$/m.exec(st)![1]!);
}

describe('a docs-only change (D-7868): the queue runs the pull request\'s server selection and skips what cannot see docs/', () => {
  /** The context a merge-queue run sees for `changed`, every leg's answer taken from reach.mjs. */
  const queueCtx = (changed: string[]): Record<string, string> => {
    const fast = queueScope('server', changed) === 'selected' ? 'true' : 'false';
    return {
      'github.event_name': 'merge_group', 'github.event.schedule': '', 'inputs.mode': '',
      'needs.select.result': 'success', 'needs.select.outputs.fast': fast,
      'needs.select.outputs.tests': fast === 'true' ? 'selected' : 'full', 'needs.select.outputs.count': '40',
      'needs.select.outputs.floor': 'true',
      'needs.fast-plan.result': fast === 'true' ? 'success' : 'skipped', 'needs.fast-plan.outputs.count': fast === 'true' ? '25' : '',
      'steps.queue-reach.outputs.skip': String(queueScope('agent', changed) === 'skip'),
    };
  };
  const DOCS = ['docs/superpowers/plans/2026-11-03-x.md', 'docs/superpowers/specs/2026-11-03-y.md'];
  const MIXED = ['docs/superpowers/plans/2026-11-03-x.md', 'pwa/src/a.ts'];

  it('a docs-only group: the fast plan runs, from the queue\'s base, and the server shards run its matrix', () => {
    const ctx = queueCtx(DOCS);
    expect(ctx['needs.select.outputs.fast']).toBe('true');
    expect(evalExpr(jobKey(job('fast-plan'), 'if')!, ctx), 'fast-plan runs').toBe(true);
    expect(evalExpr(jobKey(job('server-shard'), 'if')!, ctx), 'the server shards run').toBe(true);
    expect(job('server-shard')).toContain("matrix: ${{ fromJSON(needs.select.outputs.fast == 'true' && needs.fast-plan.outputs.server_matrix || needs.select.outputs.server_matrix) }}");
    // Both diff from the queue's base sha in a merge-queue run, and from origin/<base> on a pull request.
    const base = "          BASE: ${{ github.event_name == 'merge_group' && github.event.merge_group.base_sha || format('origin/{0}', github.base_ref) }}\n";
    expect(step(job('select'), 'Select')).toContain(base);
    expect(step(job('select'), 'Select')).toContain('node .github/ci/reach.mjs --ask fast --event "$EVENT" --base "$BASE"');
    expect(step(job('fast-plan'), 'Plan')).toContain(base);
    expect(runScript(step(job('fast-plan'), 'Plan'))).toContain('mb=$(git merge-base "$BASE" HEAD)\n');
    expect(step(job('fast-plan'), 'Plan'), 'a base only a pull request has').not.toContain('BASE_REF');
  });

  it('a docs-only group: the node floor and the agent tests skip by step; the pwa suite runs whole', () => {
    const ctx = queueCtx(DOCS);
    expect(legSkips(job('node-floor'), ctx), 'the node floor skips').toBe(true);
    expect(stepsRun('node-floor', { ...ctx, 'env.CCRC_LEG': 'skip' }), 'a node-floor step runs on a skip').toEqual([]);
    for (const st of steps(job('node-floor'))) expect(stepIf(st), st).toMatch(/^env\.CCRC_LEG == 'run'/);
    const agent = stepsRun('test', { ...ctx, 'env.CCRC_LEG': 'run' });
    expect(agent).toContain('Can this merge-queue group reach the agent tests?');
    expect(agent, 'the agent tests skip').not.toContain('Test');
    expect(agent, 'the agent typecheck still runs').toContain('Typecheck');
    const pwa = stepsRun('pwa-shard', { ...ctx, 'env.CCRC_LEG': 'run' });
    expect(pwa, 'the pwa suite runs').toContain('Test');
    expect(step(job('pwa-shard'), 'Test'), 'no queue ask gates the pwa suite').not.toContain('queue-reach');
    // The pwa build checks run in the queue whatever changed: their ask is a pull request's only.
    for (const id of ['pwa-static', 'build-pwa']) expect(stepsRun(id, { ...ctx, 'env.CCRC_LEG': 'run' }).length, id).toBe(steps(job(id)).length - 1);
  });

  it('a docs-only group: every required summary passes, and each still refuses a real red', () => {
    const ctx = { ...queueCtx(DOCS), 'needs.server-shard.result': 'success', 'needs.server-typecheck.result': 'success',
      'needs.node-floor.result': 'success', 'needs.pwa-shard.result': 'success', 'needs.pwa-static.result': 'success', 'needs.browser-pwa.result': 'success' };
    const refusals = (id: string, c: Record<string, string>): string[] => steps(job(id))
      .filter((st) => /^ {8}run: exit 1$/m.test(st) && evalExpr(stepIf(st)!, c)).map((st) => /^ {6}- name: (.*)$/m.exec(st)![1]!);
    expect(refusals('server', ctx), 'test (server) refuses a docs-only group').toEqual([]);
    expect(refusals('pwa', ctx), 'test (pwa) refuses a docs-only group').toEqual([]);
    // …and the verdict reads the fast plan's count over the selection, which a merge-queue run may now answer.
    const v = step(job('server'), 'Verdict');
    expect(v).toContain("TESTS: ${{ needs.select.outputs.fast == 'true' && 'selected' || needs.select.outputs.tests }}");
    expect(serverVerdict({ select: 'success', typecheck: 'success', shards: 'success', tests: 'selected', count: '25', event: 'merge_group' }).ok).toBe(true);
    // A red that is not a skip still refuses.
    for (const [k, red] of [['needs.server-shard.result', 'failure'], ['needs.fast-plan.result', 'failure'], ['needs.node-floor.result', 'failure'],
      ['needs.node-floor.result', 'skipped'], ['needs.select.result', 'failure']] as const) {
      expect(refusals('server', { ...ctx, [k]: red }).length, `${k}=${red}`).toBeGreaterThan(0);
    }
    for (const [k, red] of [['needs.pwa-shard.result', 'failure'], ['needs.pwa-static.result', 'cancelled']] as const) {
      expect(refusals('pwa', { ...ctx, [k]: red }).length, `${k}=${red}`).toBeGreaterThan(0);
    }
    // No leg of the docs-only skip is skipped by a job-level if: (a skipped required job reads as passing).
    expect(jobKey(job('test'), 'if')).toBeNull();
    expect(jobKey(job('node-floor'), 'if')).toBe('${{ !cancelled() }}');
    for (const id of ['test', 'node-floor', 'pwa-static', 'build-pwa']) {
      expect(job(id).split('\n').filter((l) => !/^\s*#/.test(l)).join('\n'), id).not.toMatch(/continue-on-error/);
    }
    // The pwa shard's one soft step is its quarantined files (fast-merge plan PR 1).
    expect(softSteps(job('pwa-shard'))).toEqual(['Quarantined files']);
  });

  it('a mixed group, a root file and an empty group run exactly as before: the full matrix, the floor and the agent tests', () => {
    for (const changed of [MIXED, ['README.md'], ['docs/a.md', 'CLAUDE.md'], []]) {
      const ctx = queueCtx(changed);
      expect(ctx['needs.select.outputs.fast'], JSON.stringify(changed)).toBe('false');
      expect(evalExpr(jobKey(job('fast-plan'), 'if')!, ctx), 'fast-plan runs').toBe(false);
      expect(evalExpr(jobKey(job('server-shard'), 'if')!, ctx), 'the server shards run select\'s full matrix').toBe(true);
      expect(legSkips(job('node-floor'), ctx), 'the node floor skips').toBe(false);
      expect(stepsRun('test', { ...ctx, 'env.CCRC_LEG': 'run' }), 'the agent tests run').toContain('Test');
    }
    // select failing in the queue: the floor runs (no answer is no skip).
    expect(legSkips(job('node-floor'), { ...queueCtx(DOCS), 'needs.select.outputs.fast': '' })).toBe(false);
  });

  it('a docs-only pull request skips the agent tests and the pwa build checks by step, and still runs every typecheck it must', () => {
    const pr = { 'github.event_name': 'pull_request', 'env.CCRC_LEG': 'run', 'steps.reach.outputs.skip': 'true' };
    for (const id of ['pwa-static', 'build-pwa', 'storybook-a11y']) {
      expect(stepsRun(id, pr), id).toEqual(['actions/checkout@v7', 'Can this change reach the pwa build?']);
      expect(stepsRun(id, { ...pr, 'steps.reach.outputs.skip': 'false' }).length, `${id} on a change that reaches it`).toBe(steps(job(id)).length);
    }
    const agent = stepsRun('test', pr);
    expect(agent).not.toContain('Test');
    expect(agent).toContain('Typecheck');
    // The server typecheck never consults a reach answer, and its job runs for every selected or full run.
    expect(job('server-typecheck')).not.toContain('steps.reach');
  });
});

describe('Review 439 F26: the browser leg cannot be softened by continue-on-error, a shell override or defaults', () => {
  // The full-suite legs are pinned the same three ways above. A browser leg that
  // failed and still reported green would read as a pass in full-suite's RESULTS.
  it('has no continue-on-error (job or step) but the quarantined files\' step, no shell override on any step, and no job or workflow defaults', () => {
    const b = job('browser-pwa');
    expect(softSteps(b), 'continue-on-error on the job or a step other than the quarantined files (fast-merge plan PR 1)').toEqual(['Quarantined files']);
    for (const st of steps(b)) {
      expect(st, `a shell override on a step:\n${st}`).not.toMatch(/^(?: {6}- | {8})shell:/m);
    }
    expect(step(b, 'Test'), 'a shell override on the Test step').not.toMatch(/^ {8}shell:/m);
    expect(b, 'job-level defaults').not.toMatch(/^ {4}defaults:/m);
    expect(read(CI), 'workflow-level defaults').not.toMatch(/^defaults:/m);
  });
});

// The light pull-request run (operator ruling 2026-10-25): .github/ci/reach.mjs decides, per package, whether a
// pull request's change can reach the agent, pwa and browser TESTS. Pinned here: who asks, what the answer gates,
// and what it must never gate (a typecheck, the build, a required check's existence).
describe('ci.yml: the light pull-request rule for the agent, pwa and browser tests (ruling 2026-10-25)', () => {
  const GATE = "if: env.CCRC_LEG == 'run' && steps.reach.outputs.skip != 'true'";

  // A label starts NO run: a labeled run would cancel the run in progress (this PR's concurrency group) and its check
  // runs would supersede the earlier ones, so ending it early, or skipping its required jobs, would report green over
  // a red run. The full-ci label is read when the next push (or a reopen) starts a run.
  it('a label starts no run (default activity types), and the full-ci label forces the full suite of the next run', () => {
    expect(read(CI)).toMatch(/^ {2}pull_request:\n {2}# THE MERGE QUEUE/m);
    expect(read(CI)).not.toMatch(/^ {4}types: .*labeled/m);
    // A head branch under train/ asks for the full suite too (operator ruling 2026-10-28), in every place the label is read.
    const full = "FULL_LABEL: ${{ contains(github.event.pull_request.labels.*.name, 'full-ci') || startsWith(github.head_ref, 'train/') }}";
    // Select, the three test legs' asks, the docs-only asks of pwa-static, build-pwa and storybook-a11y (D-7868), and
    // the docs-only follow-up ask (D-8396).
    expect(read(CI).split(full).length - 1).toBe(8);
    expect(read(CI)).not.toMatch(/FULL_LABEL: \$\{\{ contains\([^|]*\}\}/);
  });

  it('a `changed` pwa run also runs, sharded, every test reach.mjs says reads the tree from disk', () => {
    const t = step(job('pwa-shard'), 'Test');
    expect(t).toContain('ALWAYS: ${{ steps.reach.outputs.always }}');
    expect(t).toContain('./node_modules/.bin/vitest run --shard=${{ matrix.shard }}/${{ matrix.total }} --passWithNoTests $EXCLUDE $ALWAYS || rc=$?');
    expect(t, 'no hand-kept glob of the always-run suites').not.toContain('-census.test.ts');
  });

  it('each of the three legs asks reach.mjs on a pull request only, and gates only its install and test steps on the answer', () => {
    for (const [id, pkg] of [['test', 'agent'], ['pwa-shard', 'pwa'], ['browser-pwa', 'browser']] as const) {
      const b = job(id);
      const ask = step(b, `Can this change reach the ${pkg} tests?`);
      expect(ask, id).toContain("if: env.CCRC_LEG == 'run' && github.event_name == 'pull_request'");
      expect(ask, id).toContain(`node .github/ci/reach.mjs --pkg ${pkg} --event pull_request --base "origin/$BASE_REF" --full-label "$FULL_LABEL"`);
      expect(step(b, 'Test'), `${id}: the tests skip on the answer`).toContain(GATE);
    }
    // The agent's typecheck is NOT gated: a light run still typechecks every package.
    expect(step(job('test'), 'Typecheck')).not.toContain('reach');
    expect(step(job('test'), 'Typecheck')).toContain("if: env.CCRC_LEG == 'run'");
  });

  // The pwa typecheck, the static checks and the build consult ONE answer, since D-7868 (the operator's direction of
  // 2026-11-03): the pull request's `pwa-build` ask, whose FOREIGN list is docs/ alone, so they skip for a docs-only
  // pull request and for nothing else. The server typecheck never consults one.
  it('the pwa typecheck, the static checks and the build consult only the docs-only pull request\'s pwa-build answer', () => {
    expect(job('server-typecheck')).not.toContain('steps.reach');
    for (const id of ['pwa-static', 'build-pwa', 'storybook-a11y']) {
      const b = job(id);
      const ask = step(b, 'Can this change reach the pwa build?');
      expect(ask, id).toContain('        id: reach\n');
      expect(ask, id).toContain("github.event_name == 'pull_request'\n");
      expect(ask, id).toContain('        run: node .github/ci/reach.mjs --pkg pwa-build --event pull_request --base "origin/$BASE_REF" --full-label "$FULL_LABEL"\n');
      expect(b, `${id}: a merge-queue ask`).not.toContain('merge_group --base');
      // The checkout comes first and is never gated on the answer; every step after the ask is.
      const s = steps(b);
      expect(s[0], id).toMatch(/^ {6}- uses: actions\/checkout@v7\n/);
      expect(s[0], id).toMatch(/^ {10}fetch-depth: 0$/m);
      expect(s[0], id).not.toContain('steps.reach');
      const at = s.findIndex((st) => st.includes('- name: Can this change reach the pwa build?'));
      expect(at, id).toBe(1);
      for (const st of s.slice(2)) expect(stepIf(st), `${id}: a step the docs-only skip does not gate:\n${st}`).toContain("steps.reach.outputs.skip != 'true'");
    }
    // FOREIGN for pwa-build is docs/ alone: nothing wider is claimed for these checks.
    expect(FOREIGN['pwa-build']).toEqual(['docs/']);
  });
});

// ── D-6929: the hook's wall-clock budgets run in a perf job of their own ────
describe('ci.yml: the session-hook budgets run in `perf (server)`, which is not required yet (D-6929)', () => {
  const HOOK_TEST = 'server/test/session-hook.test.ts';

  it('is one job, named `perf (server)`, gated like the server shards, with a deadline and no part in the required summaries', () => {
    const b = job('server-perf');
    expect(jobKey(b, 'name')).toBe('perf (server)');
    expect(needs(b)).toEqual(['deps', 'select']);
    // Select's half of the server shards' gate, and never on a fast pull request (operator ruling 2026-10-28).
    // And never on a docs-only follow-up push (D-8396).
    expect(jobKey(b, 'if')).toBe("${{ !cancelled() && needs.select.outputs.docs_followup != 'true' && needs.select.outputs.fast != 'true' && needs.select.outputs.count != '0' && (needs.select.outputs.tests == 'selected' || needs.select.outputs.tests == 'full') }}");
    expect(jobKey(job('server-shard'), 'if')).toContain("needs.select.outputs.fast != 'true' && needs.select.outputs.count != '0' && (needs.select.outputs.tests == 'selected' || needs.select.outputs.tests == 'full')");
    expect(jobKey(b, 'timeout-minutes')).toBe('20');
    // NOT REQUIRED for two weeks (operator ruling 2026-10-25): no required summary or aggregate reads it.
    for (const id of ['server', 'full-suite']) expect(needs(job(id)), `${id} must not wait on the perf job`).not.toContain('server-perf');
    expect(b, 'continue-on-error would hide a red from the day it becomes required').not.toMatch(/continue-on-error/);
  });

  it('runs only the hook test file, one worker, no file parallelism, with CCRC_PERF=1, and selects the budget rows by title', () => {
    const t = step(job('server-perf'), 'Budgets');
    expect(t).toMatch(/^ {10}CCRC_PERF: '1'$/m);
    expect(runScript(t)).toBe(
      "./node_modules/.bin/vitest run test/session-hook.test.ts --maxWorkers=1 --no-file-parallelism -t 'p95 of 40|costs no more than 4\\.2x|costs no more than 4x the cheap|spool.s increment'\n");
  });

  it('every title the job selects is a row that exists, gated on CCRC_PERF, the compaction serve\'s 4x ratio among them, and no ungated row reads a clock around the hook', () => {
    const src = read(HOOK_TEST);
    const gate = "process.env['CCRC_PERF'] === '1'";
    // The budget rows: the file's wall-clock assertions, each under the gate, with the thresholds the rows always had.
    for (const title of ["it.runIf(%G)('p95 of 40 runs stays under the budget", "it.runIf(%G)('SessionStart costs no more than 4.2x", "it.runIf(%G)('the spool\\'s increment: 40 realistic",
      "it.runIf(%G)('costs no more than 4x the cheap PostToolUse arm with a card present",
      "describe.runIf(%G)('the hot-path budget through the shell prefix", "describe.runIf(%G)('the PostToolUse budget holds for agent payloads"]) {
      expect(src, title).toContain(title.replace('%G', gate));
    }
    expect((src.match(/toBeLessThan\(150\)/g) ?? []).length, 'three absolute 150 ms pins, thresholds unchanged').toBe(3);
    expect(src).toContain('toBeLessThan(4.2)');
    expect(src).toContain('.toBeLessThan(1.5)');
    expect(src, 'the compaction serve keeps its own bound, 4 on Linux').toContain('const bound = IS_DARWIN ? 8 : 4;');
    // NO WALL CLOCK IN A REQUIRED CHECK (operator principle 2026-10-25): every `process.hrtime` read sits in a row that is
    // gated itself or sits in a gated describe. The nearest `it(`/`describe(` header above each read decides.
    const header = /^ *(?:describe|it|itLinux)(?:\.(?:runIf|skipIf)\([^\n]*?\))?\('/gm;
    const heads = [...src.matchAll(header)].map((m) => ({ at: m.index!, text: m[0], indent: m[0].search(/\S/) }));
    for (const clock of src.matchAll(/process\.hrtime/g)) {
      const above = heads.filter((h) => h.at < clock.index!);
      const row = above.at(-1)!;
      const outer = [...above].reverse().find((h) => h.indent < row.indent && h.text.trimStart().startsWith('describe'));
      const gated = (h: { text: string } | undefined): boolean => h !== undefined && h.text.includes(`runIf(${gate})`);
      const line = src.slice(0, clock.index!).split('\n').length;
      expect(gated(row) || gated(outer), `session-hook.test.ts:${line} reads a clock in an ungated row: ${row.text.trim()}`).toBe(true);
    }
    // Every `Date.now() - t0` timing in the three p95 rows is under the gate: no ungated row reads times[37].
    expect((src.match(/expect\(times\[37\]\)\.toBeLessThan\(150\)/g) ?? []).length).toBe(3);
  });
});

// ── c1-secret-mask-wall-clock-to-perf-job: secret-mask's 2 MB slicing wall clock runs in a non-required job of its own ──
describe('ci.yml: the secret-mask slicing row runs in `perf (secret-mask)`, a job of its own that is not required and has no promotion clock (c1-secret-mask-wall-clock-to-perf-job)', () => {
  const MASK_TEST = 'server/test/secret-mask.test.ts';

  it('is one job, named `perf (secret-mask)`, gated like the server shards, with a deadline and no part in any required summary', () => {
    const b = job('mask-perf');
    expect(jobKey(b, 'name')).toBe('perf (secret-mask)');
    expect(needs(b)).toEqual(['deps', 'select']);
    // Select's half of the server shards' gate, and never on a fast pull request (operator ruling 2026-10-28).
    // And never on a docs-only follow-up push (D-8396).
    expect(jobKey(b, 'if')).toBe("${{ !cancelled() && needs.select.outputs.docs_followup != 'true' && needs.select.outputs.fast != 'true' && needs.select.outputs.count != '0' && (needs.select.outputs.tests == 'selected' || needs.select.outputs.tests == 'full') }}");
    expect(jobKey(job('server-shard'), 'if')).toContain("needs.select.outputs.fast != 'true' && needs.select.outputs.count != '0' && (needs.select.outputs.tests == 'selected' || needs.select.outputs.tests == 'full')");
    expect(jobKey(b, 'timeout-minutes')).toBe('20');
    expect(b, 'continue-on-error would hide a red').not.toMatch(/continue-on-error/);
  });

  it('is NOT REQUIRED: the required summaries and every other job leave it out of `needs`', () => {
    for (const id of ['server', 'full-suite']) expect(needs(job(id)), `${id} must not wait on the mask perf job`).not.toContain('mask-perf');
    for (const [id, b] of jobs(read(CI))) {
      expect(needs(b), `${id} must not wait on the mask perf job`).not.toContain('mask-perf');
    }
  });

  it('runs one step, `Mask slices`: the secret-mask file only, one worker, no file parallelism, CCRC_PERF=1, the row selected by title', () => {
    const t = step(job('mask-perf'), 'Mask slices');
    expect(t).toMatch(/^ {10}CCRC_PERF: '1'$/m);
    expect(t).toMatch(/^ {8}working-directory: server$/m);
    expect(runScript(t)).toBe(
      "./node_modules/.bin/vitest run test/secret-mask.test.ts --maxWorkers=1 --no-file-parallelism -t 'a 2 MB TUI pane history: after a warm-up pass'\n");
  });

  it('`perf (server)` carries no part of it: no `Mask slices` step and no mention of secret-mask, so its promotion clock is the hook rows\' alone', () => {
    const b = job('server-perf');
    expect(steps(b).filter((st) => st.includes('name: Mask slices\n')), 'the mask step belongs to mask-perf').toHaveLength(0);
    // Comment lines are left out: the job text runs on to the next job's header, so it carries mask-perf's own leading
    // comment, which names this row by its slug.
    const yamlLines = b.split('\n').filter((line) => !/^\s*#/.test(line)).join('\n');
    expect(yamlLines, 'no step or script of perf (server) names secret-mask').not.toMatch(/secret-mask/);
  });

  it('the gated row keeps the bound, the required row pins the slices and reads no clock', () => {
    const src = read(MASK_TEST);
    const gatedHead = "it.runIf(process.env['CCRC_PERF'] === '1')('a 2 MB TUI pane history: after a warm-up pass";
    const requiredHead = "it('a 2 MB TUI pane history is masked in slices of at most 64 Ki units with a pause between every two, with the same answer as one string, a key a slice cut splits included'";
    // A row runs from its header to the next `it(` / `it.runIf(` header.
    const rowAt = (head: string): string => {
      const at = src.indexOf(head);
      expect(at, `secret-mask.test.ts has no row headed ${head}`).toBeGreaterThan(-1);
      const rest = src.slice(at + head.length);
      const next = rest.search(/^ *it(?:\.runIf\([^\n]*?\))?\('/m);
      return next === -1 ? rest : rest.slice(0, next);
    };
    expect(rowAt(gatedHead), 'the gated row keeps its threshold, unchanged').toContain('toBeLessThan(BOUND / 5)');
    const required = rowAt(requiredHead);
    for (const clock of ['performance.now', 'Date.now', 'process.hrtime']) {
      expect(required, `the required slicing row must not read ${clock}: no wall-clock assertion in a required check`).not.toContain(clock);
    }
  });
});

// ── M8.16: the shared Markdown library is verified before it is installed ──
describe('M8.16: build-pwa verifies the shared Markdown library before it builds', () => {
  const SCRIPT = '.github/ci/library-provenance.sh';
  const PROVENANCE_RUN = 'bash .github/ci/library-provenance.sh';
  /** A step without its comment lines (a trailing comment block is read into the step before it). */
  const code = (st: string): string => st.split('\n').filter((l) => !/^\s*#/.test(l)).join('\n');
  const runOf = (st: string): string | null => /^ {8}run: (.*)$/m.exec(code(st))?.[1] ?? null;
  const buildSteps = (): string[] => steps(job('build-pwa')).map(code);
  /** An install in any spelling: a bare or bounded `npm ci`, `npm install`/`npm i`, yarn, pnpm. */
  const installs = (st: string): boolean =>
    /\bnpm (?:ci|install|i|add)\b|\byarn (?:install|add)\b|\bpnpm (?:install|i|add)\b/.test(st);

  it('build-pwa runs the provenance script before npm ci, then npm audit signatures, then vite build', () => {
    const all = buildSteps();
    const at = all.findIndex((st) => runOf(st) === PROVENANCE_RUN);
    expect(at, 'the provenance step is missing').toBeGreaterThan(-1);
    const setup = all.findIndex((st) => /^ {6}- uses: actions\/setup-node@/m.test(st));
    expect(setup, 'setup-node is missing').toBeGreaterThan(-1);
    expect(at, 'the provenance step is the first step after setup-node').toBe(setup + 1);
    for (const st of all.slice(0, at)) expect(installs(st), `an install runs before the provenance check:\n${st}`).toBe(false);
    const wanted = all.filter((st) => /^ {8}working-directory: pwa$/m.test(st) || runOf(st) === PROVENANCE_RUN);
    expect(wanted.map(runOf)).toEqual([
      PROVENANCE_RUN,
      '../.github/ci/bounded.sh 180 npm ci',
      '../.github/ci/bounded.sh 180 npm audit signatures',
      './node_modules/.bin/vite build',
    ]);
    for (const st of wanted) {
      // The leg switch, and the docs-only pull request's skip (D-7868).
      expect(st, `a step without the leg switch:\n${st}`).toMatch(/^ {6}- if: env\.CCRC_LEG == 'run' && steps\.reach\.outputs\.skip != 'true'$/m);
      expect(st, 'a step that may fail soft').not.toMatch(/continue-on-error/);
    }
    // The pwa steps run in pwa/; the check reads the lock from the repo root.
    expect(all[at]).not.toMatch(/working-directory/);
  });

  it('build-pwa grants attestations: read and gives GH_TOKEN to the provenance step only', () => {
    const block = job('build-pwa');
    expect(block).toMatch(/^ {4}permissions:\n {6}contents: read\n {6}attestations: read\n(?! {6}[a-z-]+:)/m);
    const all = buildSteps();
    for (const st of all) {
      if (runOf(st) === PROVENANCE_RUN) {
        expect(st).toMatch(/^ {8}env:\n {10}GH_TOKEN: \$\{\{ github\.token \}\}$/m);
      } else {
        expect(st, `GH_TOKEN reaches a step other than the provenance check:\n${st}`).not.toMatch(/GH_TOKEN/);
      }
    }
    expect(block.split('\n').filter((l) => !/^\s*#/.test(l)).filter((l) => /^ {4}env:/.test(l)).length).toBe(1);
    // The queue's liveness step carries the job's own token too, pinned by queue-live.test.ts.
    expect(code(withoutQueueLive(block)).match(/GH_TOKEN/g) ?? []).toHaveLength(1);
  });

  it('the provenance script pins the library repo, its release workflow, the tag ref and hosted runners by exact text', () => {
    const text = read(SCRIPT);
    const lines = text.split('\n');
    const times = (l: string): number => lines.filter((x) => x === l).length;
    expect(times('REPO=Synapsium-Labs/pinax-lib')).toBe(1);
    expect(times('SIGNER=Synapsium-Labs/pinax-lib/.github/workflows/release.yml')).toBe(1);
    const verify = '"$bounded" 90 gh attestation verify "$tgz" --repo "$REPO" --signer-workflow "$SIGNER" --source-ref "refs/tags/v$version" --deny-self-hosted-runners';
    expect(lines.filter((l) => l.trim() === verify), 'exactly one verify line').toHaveLength(1);
    expect(text.match(/gh attestation verify/g) ?? [], 'no other mention of the verify call').toHaveLength(1);
    expect(lines[0]).toBe('#!/usr/bin/env bash');
    expect(lines).toContain('set -euo pipefail');
    expect(statSync(join(REPO, SCRIPT)).mode & 0o100, 'the owner can execute it').toBe(0o100);
  });

  it('the provenance script compares the packed tarball sha512 with the lock integrity before it verifies the attestation', () => {
    const text = read(SCRIPT);
    expect(text).toContain('packages["node_modules/@synapsium-labs/pinax-lib"]');
    expect(text).toContain('package-lock.json');
    const cmp = text.indexOf('if [ "$actual" = "$integrity" ]; then');
    const verify = text.indexOf('gh attestation verify');
    expect(cmp, 'the integrity comparison is missing').toBeGreaterThan(-1);
    expect(verify).toBeGreaterThan(-1);
    expect(cmp, 'the comparison comes first').toBeLessThan(verify);
    const tail = text.slice(cmp, verify);
    expect(tail, 'the else-branch exits non-zero').toMatch(/\n\s*else\n(?:.*\n)*?\s*exit 1\n\s*fi\n/);
    expect(text, 'the script never reads node_modules from disk').not.toMatch(/\.\/node_modules|cat node_modules|require\('\.\/node_modules/);
  });

  it('the provenance script computes the integrity from the packed tarball, never from the lock (exact npm pack, tgz and actual lines)', () => {
    const lines = read(SCRIPT).split('\n');
    const times = (l: string): number => lines.filter((x) => x === l).length;
    expect(times('"$bounded" 90 npm pack "@synapsium-labs/pinax-lib@$version" --pack-destination "$dest" --silent || { echo "library-provenance: npm pack failed or passed its deadline twice" >&2; exit 1; }'), 'the pack line').toBe(1);
    expect(times('tgz="$dest/synapsium-labs-pinax-lib-$version.tgz"'), 'the tgz line').toBe(1);
    expect(times('actual="sha512-$(openssl dgst -sha512 -binary "$tgz" | base64 -w0)"'), 'the actual line').toBe(1);
    // `actual` has one writer, and it never reads the lock's value.
    expect(lines.filter((l) => /^\s*actual=/.test(l)), 'one assignment of actual').toHaveLength(1);
    expect(lines.filter((l) => /^\s*tgz=/.test(l)), 'one assignment of tgz').toHaveLength(1);
    expect(lines.filter((l) => /^\s*integrity=/.test(l)), 'integrity is only read from the lock').toHaveLength(0);
  });

  // Linux only: the script runs only on ubuntu-24.04 in CI and uses GNU `base64 -w0`, which BSD base64 (the macOS legs'
  // userland, where no gnubin joins PATH) rejects; the real-script cases would go red there for a reason that is not a defect.
  describe.skipIf(process.platform !== 'linux')('the provenance script, run for real against fake npm, gh and timeout', () => {
    const real = (bin: string): string => execFileSync('sh', ['-c', `command -v ${bin}`], { encoding: 'utf8' }).trim();
    const VERSION = '1.2.3';
    const TARBALL = 'the packed bytes';
    const integrityOf = (bytes: string): string => `sha512-${createHash('sha512').update(bytes).digest('base64')}`;
    const run = (lockIntegrity: string, deadline: 'pass' | 'expire' | 'expire-gh' = 'pass') => {
      const root = mkTmp('ccrc-prov-root-');
      mkdirSync(join(root, 'pwa'));
      writeFileSync(join(root, 'pwa', 'package-lock.json'), JSON.stringify({
        packages: { 'node_modules/@synapsium-labs/pinax-lib': { version: VERSION, integrity: lockIntegrity } },
      }));
      const log = join(mkTmp('ccrc-prov-log-'), 'log');
      writeFileSync(log, '');
      const dir = fakeBin({
        // npm pack writes the tarball where --pack-destination says, as the real one does.
        npm: `echo "npm $*" >> '${log}'\nwhile [ "$#" -gt 0 ]; do [ "$1" = --pack-destination ] && dest=$2; shift; done\nprintf '%s' '${TARBALL}' > "$dest/synapsium-labs-pinax-lib-${VERSION}.tgz"`,
        gh: `echo "gh $*" >> '${log}'`,
        // bounded.sh's deadline tool: it logs its argv; `expire` is a deadline that fires (124) without running the command, `expire-gh` one that fires on gh alone.
        timeout: `echo "timeout $1 $2 $3" >> '${log}'\n${deadline === 'expire' ? 'exit 124' : deadline === 'expire-gh' ? '[ "$4" = gh ] && exit 124\nshift 3\nexec "$@"' : 'shift 3\nexec "$@"'}`,
      });
      for (const bin of ['bash', 'sh', 'env', 'cat', 'dirname', 'perl', 'node', 'openssl', 'base64', 'mktemp'])
        execFileSync('ln', ['-s', real(bin), join(dir, bin)]);
      const r = spawnSync(real('bash'), [join(REPO, SCRIPT)], {
        cwd: root, encoding: 'utf8', timeout: 60_000,
        env: { PATH: dir, RUNNER_TEMP: mkTmp('ccrc-prov-rt-') },
      });
      return { status: r.status, stdout: r.stdout, stderr: r.stderr, log: readFileSync(log, 'utf8') };
    };

    it('a lock integrity that matches the packed bytes passes, and the attestation is then verified once, pinned', () => {
      const r = run(integrityOf(TARBALL));
      expect(r.status, r.stderr).toBe(0);
      expect(r.log.match(/^gh attestation verify /gm), 'one verify call').toHaveLength(1);
      expect(r.log).toContain(`--repo Synapsium-Labs/pinax-lib --signer-workflow Synapsium-Labs/pinax-lib/.github/workflows/release.yml --source-ref refs/tags/v${VERSION} --deny-self-hosted-runners`);
    });

    it('npm pack and the attestation lookup each run under a 90 second deadline', () => {
      const r = run(integrityOf(TARBALL));
      expect(r.status, r.stderr).toBe(0);
      expect(r.log).toMatch(/^timeout -k 10 90\nnpm pack @synapsium-labs\/pinax-lib@1\.2\.3 /m);
      expect(r.log).toMatch(/^timeout -k 10 90\ngh attestation verify /m);
      expect(r.log.match(/^timeout -k 10 90$/gm), 'one deadline per call').toHaveLength(2);
    });

    it('a deadline that fires on npm pack fails the script closed: nothing is compared or verified, and the pack is tried twice', () => {
      const r = run(integrityOf(TARBALL), 'expire');
      expect(r.status).not.toBe(0);
      expect(r.log.match(/^timeout -k 10 90$/gm), 'one retry, no third attempt').toHaveLength(2);
      expect(r.log, 'gh ran after the pack timed out').not.toContain('gh attestation verify');
      // The helper's warnings stay visible (the pack's stdout is not discarded), and the script says what failed.
      expect(r.stdout).toContain('::warning::bounded: attempt 1 of 2 failed or passed 90s: npm pack ');
      expect(r.stderr).toContain('library-provenance: npm pack failed or passed its deadline twice');
      expect(r.stdout, 'the match message was printed after a timed-out pack').not.toContain('matches the lock');
    });

    it('a deadline that fires on the attestation lookup fails the script closed: the lookup is tried twice and the script never reports success', () => {
      const r = run(integrityOf(TARBALL), 'expire-gh');
      expect(r.status).not.toBe(0);
      expect(r.log, 'the lookup itself never ran: its deadline fired first').not.toContain('gh attestation verify');
      expect(r.log.match(/^timeout -k 10 90$/gm), 'pack once, the lookup twice').toHaveLength(3);
      expect(r.stdout, 'success was reported after a timed-out lookup').not.toContain('was built by');
    });

    it('a lock integrity that does not match the packed bytes fails, and the attestation is never asked', () => {
      const r = run(integrityOf('some other bytes'));
      expect(r.status).not.toBe(0);
      expect(r.stderr).toContain('is not the one the lock records');
      expect(r.log, 'gh ran although the packed bytes are not the lock\'s').not.toContain('gh attestation verify');
    });
  });

  it('no other file under .github names the release signer workflow', () => {
    const listed = execFileSync('git', ['ls-files', '-z', '--cached', '--others', '--exclude-standard', '--', '.github'],
      { cwd: REPO, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
    const names = [...new Set(listed.split('\0').filter((n) => n !== ''))].filter((n) => existsSync(join(REPO, n)) && statSync(join(REPO, n)).isFile());
    expect(names.length, 'the .github scan went vacuous').toBeGreaterThan(10);
    const holders = names.filter((n) => read(n).includes('pinax-lib/.github/workflows/release.yml')).sort();
    expect(holders).toEqual([SCRIPT]);
  });
});

// ── D-8396 (the operator's approval of 2026-11-12): two CI savings ──────────
//
// (1) A dispatched full run skips the macOS legs unless dispatched with `macos=true`, and full-suite reads that skip as
// deliberate, not red, under a name main-artifact.mjs takes for no evidence. (2) A pull-request push whose every file
// changed since the PR's newest passing head is documentation (docs-followup.mjs, whose own suite has the rule) skips
// the heavy jobs while every required check name still reports success. Both are EVALUATED on the workflow's own
// expressions, with the reader above.

/** `contains(needs.*.result, 'X')` spelled out over `block`'s own needs, so evalExpr can read a full-suite guard. */
function expandNeedsContains(expr: string, block: string): string {
  return expr.replace(/contains\(needs\.\*\.result, '([a-z]+)'\)/g, (_m, v: string) =>
    `(${needs(block).map((n) => `needs.${n}.result == '${v}'`).join(' || ')})`);
}

describe('D-8396 (1): a dispatched full run skips the macOS legs unless it asks for them', () => {
  const dispatch = (macosOff: string): Record<string, string> => ({
    'github.event_name': 'workflow_dispatch', 'needs.select.result': 'success', 'needs.select.outputs.tests': 'full',
    'needs.select.outputs.macos_count': '4', 'needs.select.outputs.macos_off': macosOff,
  });

  it('the dispatch declares a boolean `macos` input, off by default; the call declares none, so a call runs them', () => {
    const on = section(read(CI), 'on');
    expect(on).toMatch(/^ {6}macos:\n {8}description: [^\n]+\n {8}type: boolean\n {8}default: false$/m);
    const call = on.slice(on.indexOf('  workflow_call:'));
    expect(call, 'workflow_call grew a macos input: a call (the stable gate) must always run the macOS legs').not.toMatch(/^ {6}macos:/m);
  });

  it('select answers macos_off from the dispatch input alone, and true only for exactly `false` on a dispatch of ci.yml itself', () => {
    const st = step(job('select'), 'Select');
    expect(st).toContain("          INPUT_MACOS: ${{ github.event_name == 'workflow_dispatch' && github.workflow == 'ci' && toJSON(inputs.macos) || '' }}\n");
    const sh = runScript(st);
    expect(sh).toContain('if [ "$EVENT" = workflow_dispatch ] && [ "$INPUT_MACOS" = false ]; then\n  echo "macos_off=true" >> "$GITHUB_OUTPUT"\n');
    expect(sh).toContain('else\n  echo "macos_off=false" >> "$GITHUB_OUTPUT"\nfi\n');
    expect(read(CI)).toMatch(/^name: ci$/m);
  });

  it('the macos call skips when select says off, and runs on the daily run, a call and a dispatch with macos=true', () => {
    const cond = jobKey(job('macos'), 'if')!;
    expect(evalExpr(cond, dispatch('true')), 'a default dispatch').toBe(false);
    expect(evalExpr(cond, dispatch('false')), 'a dispatch with macos=true').toBe(true);
    expect(evalExpr(cond, { ...dispatch('false'), 'github.event_name': 'schedule' }), 'the daily run').toBe(true);
    expect(evalExpr(cond, { ...dispatch(''), 'github.event_name': 'push' }), 'a call from release-stable on a push to stable').toBe(true);
  });

  it('full-suite reads the deliberate skip as not red, and still refuses every other skip, failure and cancellation', () => {
    const b = job('full-suite');
    const legs = needs(b);
    const refusals = (ctx: Record<string, string>): number => steps(b)
      .filter((st) => /^ {8}run: exit 1$/m.test(st) && evalExpr(expandNeedsContains(stepIf(st)!, b), ctx)).length;
    const results = (over: Record<string, string>): Record<string, string> =>
      Object.fromEntries(legs.map((n) => [`needs.${n}.result`, over[n] ?? 'success']));
    expect(refusals({ ...dispatch('true'), ...results({ macos: 'skipped' }) }), 'the deliberate skip').toBe(0);
    expect(refusals({ ...dispatch('false'), ...results({ macos: 'skipped' }) }), 'an undeclared macOS skip').toBeGreaterThan(0);
    for (const leg of legs) {
      for (const red of ['failure', 'cancelled']) {
        expect(refusals({ ...dispatch('true'), ...results({ macos: 'skipped', [leg]: red }) }), `${leg}=${red}`).toBeGreaterThan(0);
      }
      if (leg !== 'macos') expect(refusals({ ...dispatch('true'), ...results({ macos: 'skipped', [leg]: 'skipped' }) }), `${leg} skipped`).toBeGreaterThan(0);
    }
    // The second guard names every need but the macOS call: a need added later is refused when skipped.
    const second = steps(b).find((st) => st.includes('name: Refuse a skipped leg other than the macOS call'));
    expect(second, 'the macOS-off skip guard is gone').toBeDefined();
    for (const leg of legs.filter((n) => n !== 'macos')) expect(stepIf(second!)!, leg).toContain(`needs.${leg}.result == 'skipped'`);
    expect(stepIf(second!)!).not.toContain('needs.macos.result');
    // verdict.mjs is told the same, and excuses the macos skip alone.
    expect(step(b, 'Verdict')).toContain("          SKIPPED_ON_PURPOSE: ${{ needs.select.outputs.macos_off == 'true' && 'macos' || '' }}\n");
    expect(fullVerdict({ select: { result: 'success' }, macos: { result: 'skipped' } }, ['macos']).ok).toBe(true);
  });

  it('a macOS-skipped full-suite carries a name main-artifact.mjs takes for no evidence; every other run keeps `full-suite`', () => {
    const m = /^\$\{\{ (.+) && '([^']+)' \|\| '([^']+)' \}\}$/.exec(jobKey(job('full-suite'), 'name') ?? '');
    expect(m, 'full-suite\'s name is no longer `${{ <off> && <skipped name> || full-suite }}`').not.toBeNull();
    const [, cond, offName, onName] = m!;
    expect(evalIf(cond, dispatch('true'))).toBe(true);
    for (const off of ['false', '']) expect(evalIf(cond, dispatch(off)), off).toBe(false);
    expect(onName).toBe('full-suite');
    expect(isGreenFullSuiteJob({ name: onName, conclusion: 'success' })).toBe(true);
    expect(isGreenFullSuiteJob({ name: offName, conclusion: 'success' }), 'a macOS-skipped run would count as evidence').toBe(false);
    expect(isGreenFullSuiteJob({ name: `full / ${offName}`, conclusion: 'success' })).toBe(false);
  });
});

describe('D-8396 (2): a docs-only follow-up push skips the heavy pull-request jobs, and every required check still reports', () => {
  const pr = (followup: string): Record<string, string> => ({
    'github.event_name': 'pull_request', 'github.event.schedule': '', 'inputs.mode': '',
    'needs.select.result': 'success', 'needs.select.outputs.fast': 'true', 'needs.select.outputs.tests': 'selected',
    'needs.select.outputs.count': '40', 'needs.select.outputs.floor': 'true', 'needs.select.outputs.docs_followup': followup,
    'needs.fast-plan.result': followup === 'true' ? 'skipped' : 'success', 'needs.fast-plan.outputs.count': followup === 'true' ? '' : '25',
  });

  it('is asked once, in select, on a pull request whose pipeline is unchanged, with the job\'s own token, and fails safe', () => {
    const st = step(job('select'), 'Is this push a docs-only follow-up?');
    expect(st).toContain('        id: followup\n');
    expect(st).toContain("        if: github.event_name == 'pull_request' && steps.pipeline.outputs.changed == 'false'\n");
    expect(st).toContain('          GITHUB_TOKEN: ${{ github.token }}\n');
    expect(st).toContain("          FULL_LABEL: ${{ contains(github.event.pull_request.labels.*.name, 'full-ci') || startsWith(github.head_ref, 'train/') }}\n");
    expect(st).toContain('          HEAD_SHA: ${{ github.event.pull_request.head.sha }}\n');
    const sh = runScript(st);
    expect(sh).toContain('node .github/ci/docs-followup.mjs ');
    expect(sh).toContain('--event pull_request');
    expect(sh, 'a failure of the step itself must answer nothing, never fail select').toContain('|| echo "::warning::');
    // The pipeline step it reads is the plain-bash one, before it.
    const all = steps(job('select'));
    expect(all.findIndex((x) => x.includes('id: pipeline\n'))).toBeLessThan(all.indexOf(st));
    // Select republishes the answer, true only for exactly `true`.
    const sel = step(job('select'), 'Select');
    expect(sel).toContain('          DOCS_FOLLOWUP: ${{ steps.followup.outputs.docs_followup }}\n');
    expect(runScript(sel)).toContain('if [ "$DOCS_FOLLOWUP" = true ]; then echo "docs_followup=true"; else echo "docs_followup=false"; fi >> "$GITHUB_OUTPUT"\n');
    // Only the select job ever asks the API: one call a run.
    const code = read(CI).split('\n').filter((l) => !/^\s*#/.test(l)).join('\n');
    expect(code.match(/docs-followup\.mjs/g)).toHaveLength(1);
  });

  it('the server jobs, the perf legs and Storybook skip whole; the node floor and the pwa shards and static checks skip by step', () => {
    for (const id of ['fast-plan', 'server-shard', 'server-typecheck', 'server-perf', 'mask-perf', 'storybook-a11y']) {
      expect(evalExpr(jobKey(job(id), 'if')!, pr('true')), `${id} runs on a docs-only follow-up`).toBe(false);
    }
    expect(legSkips(job('node-floor'), { ...pr('true'), 'needs.select.outputs.floor': 'true', 'needs.select.outputs.fast': 'false' })).toBe(true);
    for (const id of ['pwa-shard', 'pwa-static']) {
      const ran = stepsRun(id, { ...pr('true'), 'env.CCRC_LEG': 'run', 'steps.reach.outputs.skip': 'false' });
      expect(ran, `${id}: only the checkout and the ask run`).toEqual(steps(job(id)).slice(0, 2).map((st) => /^ {6}- (?:name|uses|if): (.*)$/m.exec(st)![1]!));
    }
  });

  it('any other answer runs them as before: false, empty (select failed or did not ask)', () => {
    for (const followup of ['false', '']) {
      expect(evalExpr(jobKey(job('fast-plan'), 'if')!, pr(followup)), `fast-plan, followup=${JSON.stringify(followup)}`).toBe(true);
      expect(evalExpr(jobKey(job('server-shard'), 'if')!, pr(followup)), 'server-shard').toBe(true);
      expect(evalExpr(jobKey(job('server-typecheck'), 'if')!, pr(followup)), 'server-typecheck').toBe(true);
      expect(evalExpr(jobKey(job('storybook-a11y'), 'if')!, pr(followup)), 'storybook-a11y').toBe(true);
      expect(stepsRun('pwa-static', { ...pr(followup), 'env.CCRC_LEG': 'run', 'steps.reach.outputs.skip': 'false' }), 'pwa-static')
        .toHaveLength(steps(job('pwa-static')).length);
      // Every pwa shard step runs, the flake steps given the answers they read (fast-merge plan PR 1), but the retry,
      // which a pull request never runs.
      const flake = { 'steps.test.outcome': 'success', 'steps.retry-plan.outputs.verdict': 'retry', 'steps.quarantine.outputs.files': 'test/a.test.ts' };
      expect(stepsRun('pwa-shard', { ...pr(followup), 'env.CCRC_LEG': 'run', 'steps.reach.outputs.skip': 'false', ...flake }), 'pwa-shard')
        .toEqual(steps(job('pwa-shard')).map((st) => /^ {6}- (?:name|uses|if): (.*)$/m.exec(st)![1]!).filter((n) => n !== 'Retry failed files once'));
    }
  });

  it('test (server) and test (pwa) pass the skip and still refuse a red; test (agent) and build-pwa are untouched (no needs)', () => {
    const ctx = { ...pr('true'), 'needs.server-shard.result': 'skipped', 'needs.server-typecheck.result': 'skipped',
      'needs.node-floor.result': 'success', 'needs.pwa-shard.result': 'success', 'needs.pwa-static.result': 'success', 'needs.browser-pwa.result': 'success' };
    const refusals = (id: string, c: Record<string, string>): number => steps(job(id))
      .filter((st) => /^ {8}run: exit 1$/m.test(st) && evalExpr(stepIf(st)!, c)).length;
    expect(refusals('server', ctx)).toBe(0);
    expect(refusals('pwa', ctx)).toBe(0);
    expect(step(job('server'), 'Verdict')).toContain('          FOLLOWUP: ${{ needs.select.outputs.docs_followup }}\n');
    expect(serverVerdict({ select: 'success', typecheck: 'skipped', shards: 'skipped', tests: 'selected', count: '', event: 'pull_request', followup: 'true' }).ok).toBe(true);
    for (const [k, red] of [['needs.select.result', 'failure'], ['needs.server-shard.result', 'failure'], ['needs.server-typecheck.result', 'cancelled']] as const) {
      expect(refusals('server', { ...ctx, [k]: red }), `${k}=${red}`).toBeGreaterThan(0);
    }
    expect(refusals('pwa', { ...ctx, 'needs.pwa-shard.result': 'failure' })).toBeGreaterThan(0);
    // Without the answer, a fast pull request whose fast plan did not succeed is refused as before.
    expect(refusals('server', { ...pr(''), 'needs.fast-plan.result': 'skipped' })).toBeGreaterThan(0);
    for (const id of ['test', 'build-pwa', 'browser-pwa']) expect(job(id), id).not.toContain('docs_followup');
  });

  it('the merge queue never takes it: the ask runs on a pull request only, and the verdict refuses it anywhere else', () => {
    expect(serverVerdict({ select: 'success', typecheck: 'skipped', shards: 'skipped', tests: 'selected', count: '', event: 'merge_group', followup: 'true' }).ok).toBe(false);
    expect(stepIf(step(job('select'), 'Is this push a docs-only follow-up?'))).toMatch(/^github\.event_name == 'pull_request' && /);
  });
});

// ── flakes: one retry, and a quarantine list (fast-merge plan PR 1, spec 2026-12-10 §5) ──────────────────────────
//
// Each test shard records vitest's exit and each file's state, and its Test step fails nothing itself; `retry.mjs plan`
// is what turns that into the shard's result. So these pins hold the shape that keeps a red from going green: the plan
// runs whenever Test ran, a failed file is retried only on the events `retry.mjs` names (`RETRY_EVENTS`, spelled once,
// in the step's own guard), the judge runs whenever the plan asked for a retry (a retry step that did not run is red),
// and the quarantined files' step is the only step of a shard that may fail softly.
describe('ci.yml: flakes are retried once off a pull request, and quarantined files never block (fast-merge PR 1)', () => {
  const SHARDS = [
    { id: 'server-shard', pkg: 'server', gate: '', artifact: 'flakes-server-shard-${{ matrix.shard }}', job: 'server ${{ matrix.shard }}/${{ matrix.total }}' },
    { id: 'pwa-shard', pkg: 'pwa', gate: "env.CCRC_LEG == 'run' && steps.reach.outputs.skip != 'true' && needs.select.outputs.docs_followup != 'true'", artifact: 'flakes-pwa-shard-${{ matrix.shard }}', job: 'pwa ${{ matrix.shard }}/${{ matrix.total }}' },
    { id: 'browser-pwa', pkg: 'browser', gate: "env.CCRC_LEG == 'run' && steps.reach.outputs.skip != 'true' && steps.queue-reach.outputs.skip != 'true'", artifact: 'flakes-browser-pwa-${{ matrix.shard }}', job: 'browser (pwa) ${{ matrix.shard }}/${{ matrix.total }}' },
  ] as const;
  const GATE_CTX = { 'env.CCRC_LEG': 'run', 'steps.reach.outputs.skip': 'false', 'steps.queue-reach.outputs.skip': 'false', 'needs.select.outputs.docs_followup': 'false' };
  const GUARD = `contains(fromJSON('${JSON.stringify(RETRY_EVENTS)}'), github.event_name)`;
  const gated = (gate: string, rest: string): string => (gate ? `${gate} && ${rest}` : rest);
  const names = (block: string): string[] => steps(block).map((st) => /^ {6}- (?:name|uses): (.*)$/m.exec(st)![1]!);

  it('each shard carries the steps in order: quarantine list, Test, plan, retry, judge, quarantined files, their record', () => {
    for (const { id } of SHARDS) {
      const n = names(job(id));
      const order = ['Quarantine list', 'Test', 'Plan the retry', 'Retry failed files once', 'Judge the retry', 'Quarantined files', 'Keep the flakes'];
      expect(order.map((x) => n.indexOf(x)), id).toEqual([...order.map((x) => n.indexOf(x))].sort((a, b) => a - b));
      for (const x of order) expect(n, `${id}: ${x}`).toContain(x);
    }
  });

  it('the retry step is guarded on retry.mjs\'s own event list, and runs exactly when mayRetry says so', () => {
    for (const { id, gate } of SHARDS) {
      const st = step(job(id), 'Retry failed files once');
      expect(stepIf(st), id).toBe(gated(gate, `steps.retry-plan.outputs.verdict == 'retry' && ${GUARD}`));
      for (const event of [...RETRY_EVENTS, 'pull_request', 'pull_request_target', 'workflow_call', 'workflow_run', '']) {
        const ctx = { ...GATE_CTX, 'github.event_name': event, 'steps.retry-plan.outputs.verdict': 'retry' };
        expect(evalExpr(stepIf(st)!, ctx), `${id} on ${JSON.stringify(event)}`).toBe(mayRetry(event));
      }
      expect(evalExpr(stepIf(st)!, { ...GATE_CTX, 'github.event_name': 'merge_group', 'steps.retry-plan.outputs.verdict': 'green' }), `${id}: a green plan`).toBe(false);
      // Alone, and once: one worker, no file parallelism, and its own reporter file.
      expect(runScript(st), id).toContain('--maxWorkers=1 --no-file-parallelism --reporter=default --reporter=../.github/ci/file-times-reporter.mjs');
      expect(runScript(st), id).toContain('CCRC_FILE_TIMES_OUT="$RUNNER_TEMP/retry.json"');
    }
  });

  it('the plan runs whenever Test ran, on Test\'s exit and the event, and Test records the exit and the reporter\'s file', () => {
    for (const { id, gate, pkg } of SHARDS) {
      const t = step(job(id), 'Test');
      expect(t, id).toMatch(/^ {8}id: test$/m);
      expect(runScript(t), id).toMatch(/^rc=0\n/);
      expect(runScript(t), id).toMatch(/\necho "exit=\$rc" >> "\$GITHUB_OUTPUT"\n$/);
      expect(runScript(t), id).toContain('CCRC_FILE_TIMES_OUT="$RUNNER_TEMP/times.json"');
      const plan = step(job(id), 'Plan the retry');
      expect(plan, id).toMatch(/^ {8}id: retry-plan$/m);
      expect(stepIf(plan), id).toBe(gated(gate, "steps.test.outcome == 'success'"));
      expect(plan, id).toContain('          EVENT: ${{ github.event_name }}\n');
      expect(plan, id).toContain('          EXIT: ${{ steps.test.outputs.exit }}\n');
      expect(plan, id).toContain(`        run: node ../.github/ci/retry.mjs plan --package ${pkg} --event "$EVENT" --exit "$EXIT" --results "$RUNNER_TEMP/times.json"\n`);
      // No step may soften the plan: the plan step carries no continue-on-error and no `||` in its condition.
      expect(plan, id).not.toMatch(/continue-on-error|\|\|/);
    }
  });

  it('the judge runs whenever the plan asked for a retry, whatever the retry step did, so a skipped retry is red', () => {
    for (const { id, gate, pkg, job: name } of SHARDS) {
      const st = step(job(id), 'Judge the retry');
      expect(stepIf(st), id).toBe(gated(gate, "steps.retry-plan.outputs.verdict == 'retry' && !cancelled()"));
      for (const outcome of ['success', 'failure', 'skipped', '']) {
        expect(evalExpr(stepIf(st)!, { ...GATE_CTX, 'steps.retry-plan.outputs.verdict': 'retry', 'steps.retry.outcome': outcome }), `${id}: retry ${outcome}`).toBe(true);
      }
      expect(st, id).toContain(`          JOB: ${name}\n`);
      expect(st, id).toContain(`        run: node ../.github/ci/retry.mjs verdict --package ${pkg} --files "$RETRY" --results "$RUNNER_TEMP/retry.json" --job "$JOB" --out "$RUNNER_TEMP/flakes"\n`);
    }
  });

  it('the quarantined files\' step is the only continue-on-error of a shard, and Test runs without them', () => {
    for (const { id, gate, pkg } of SHARDS) {
      expect(softSteps(job(id)), id).toEqual(['Quarantined files']);
      const q = step(job(id), 'Quarantined files');
      expect(q, id).toMatch(/^ {8}continue-on-error: true$/m);
      expect(stepIf(q), id).toBe(gated(gate, "steps.quarantine.outputs.files != '' && !cancelled()"));
      expect(runScript(q), id).toContain(`node ../.github/ci/retry.mjs quarantine-report --package ${pkg} --results "$RUNNER_TEMP/quarantined.json"`);
      expect(runScript(q), id).toMatch(/\nexit "\$rc"\n$/);
      const list = step(job(id), 'Quarantine list');
      expect(list, id).toMatch(/^ {8}id: quarantine$/m);
      expect(list, id).toContain(pkg === 'server'
        ? 'retry.mjs quarantine --package server --files "$FILES" --run-out "$RUNNER_TEMP/tests.txt"'
        : `        run: node .github/ci/retry.mjs quarantine --package ${pkg}\n`);
      if (pkg !== 'server') {
        expect(step(job(id), 'Test'), id).toContain('          EXCLUDE: ${{ steps.quarantine.outputs.exclude }}\n');
        expect(runScript(step(job(id), 'Test')).match(/\$EXCLUDE/g)?.length, `${id}: every vitest run of Test excludes the quarantined files`)
          .toBe(runScript(step(job(id), 'Test')).match(/\.\/node_modules\/\.bin\/vitest run /g)?.length);
      }
    }
  });

  it('every shard keeps its flake record as flakes-<job>-<shard>, for flake-ledger.mjs --artifacts', () => {
    for (const { id, gate, artifact } of SHARDS) {
      const k = step(job(id), 'Keep the flakes');
      expect(k, id).toContain('        uses: actions/upload-artifact@v7\n');
      expect(k, id).toContain(`          name: ${artifact}\n`);
      expect(k, id).toContain('          path: ${{ runner.temp }}/flakes\n');
      expect(k, id).toContain('          if-no-files-found: ignore\n');
      expect(stepIf(k), id).toBe(gate ? `${gate} && !cancelled()` : '${{ !cancelled() }}');
    }
  });
});

// ── Effortless install wave 11: the install proof on clean machines (install-e2e.yml) ──────────────────────────────
//
// ci.yml's `install-e2e` job calls install-e2e.yml on the daily run, a dispatched full run and the called full run, never
// on a pull request or a merge-queue run. The job always runs there: only the workflow's own macOS legs follow the
// `macos` input (call 5008), and full-suite refuses a skip of the job itself. Read with the line-anchored reader above.

describe('install-e2e: ci.yml calls the install proof off the pull-request and queue paths, and full-suite needs it (wave 11, call 5008)', () => {
  it("the call's condition, needs, input and grant are exactly as stated", () => {
    const b = job('install-e2e');
    expect(jobKey(b, 'uses')).toBe('./.github/workflows/install-e2e.yml');
    expect(jobKey(b, 'if')).toBe("github.event_name != 'merge_group' && github.event_name != 'pull_request' && needs.select.outputs.tests == 'full'");
    expect(needs(b)).toEqual(['select']);
    expect(b).toMatch(/^ {4}with:\n {6}macos: \$\{\{ needs\.select\.outputs\.macos_off != 'true' \}\}$/m);
    // No grant of its own: the census of six jobs that ask for more stays six.
    expect(b).not.toMatch(/^ {4}permissions:/m);
  });

  it('full-suite carries its result pair and refuses its skip in the second script-free step', () => {
    const b = job('full-suite');
    expect(needs(b)).toContain('install-e2e');
    expect(/^ {10}RESULTS: (.*)$/m.exec(b)?.[1] ?? '').toContain('install-e2e=${{ needs.install-e2e.result }}');
    const second = steps(b).find((st) => st.includes('name: Refuse a skipped leg other than the macOS call'));
    expect(second, 'the macOS-off skip guard is gone').toBeDefined();
    expect(stepIf(second!)!).toContain("needs.install-e2e.result == 'skipped'");
  });

  it('the call never runs on a pull request or a queue run, and runs on the other events whenever the run is full', () => {
    const cond = jobKey(job('install-e2e'), 'if')!;
    const ctx = (event: string, tests: string): Record<string, string> => ({ 'github.event_name': event, 'needs.select.outputs.tests': tests });
    expect(evalExpr(cond, ctx('pull_request', 'full'))).toBe(false);
    expect(evalExpr(cond, ctx('merge_group', 'full'))).toBe(false);
    for (const event of ['schedule', 'workflow_dispatch', 'workflow_call', 'push']) {
      expect(evalExpr(cond, ctx(event, 'full')), event).toBe(true);
      expect(evalExpr(cond, ctx(event, 'selected')), `${event} selected`).toBe(false);
    }
  });
});

describe('install-e2e.yml: a called or dispatched workflow, read-only, with only the macOS legs behind the macos input', () => {
  it('listens to workflow_call and workflow_dispatch only, each with a boolean macos input', () => {
    const on = section(read(E2E), 'on');
    expect([...on.matchAll(/^ {2}([a-z_]+):\s*$/gm)].map((m) => m[1])).toEqual(['workflow_call', 'workflow_dispatch']);
    expect(on).not.toMatch(/^\s*(push|pull_request|pull_request_target|merge_group|schedule):/m);
    const [, call, dispatch] = on.split(/^ {2}(?=workflow_(?:call|dispatch):)/m);
    for (const [name, body] of [['workflow_call', call], ['workflow_dispatch', dispatch]] as const) {
      expect(body, `${name} lacks a boolean macos input`).toMatch(/^ {6}macos:\n {8}description: [^\n]+\n {8}type: boolean\n {8}default: true\n?/m);
    }
  });

  it('its top-level grant is exactly contents: read, and no job asks for more', () => {
    expect(section(read(E2E), 'permissions').trim()).toBe('permissions:\n  contents: read');
    for (const [id, b] of jobs(read(E2E))) expect(b, `install-e2e job ${id} has a permissions block`).not.toMatch(/^ {4}permissions:/m);
  });

  it('only the macos job follows inputs.macos; release, linux and times never do', () => {
    expect(jobKey(e2eJob('macos'), 'if')).toBe('inputs.macos');
    for (const id of ['release', 'linux', 'times']) {
      expect(e2eJob(id), `${id} is conditioned on the macos input`).not.toContain('inputs.macos');
    }
    // `times` runs whatever the legs did, and waits on both.
    expect(needs(e2eJob('times'))).toEqual(['linux', 'macos']);
    expect(jobKey(e2eJob('times'), 'if')).toBe('${{ !cancelled() }}');
  });

  // Task 3b fix round 1 (G1): a red leg's times are still a measurement. A step with no status function gets an implicit
  // `success() &&`, so the per-leg times upload must name `!cancelled()` itself, and a leg that died before measuring has
  // no file (`warn`, not `error`).
  it('each leg uploads its install-times file on a red run too (!cancelled()), warning rather than failing when there is none', () => {
    const upload = (id: string) => {
      const found = steps(e2eJob(id)).filter((st) => /^ {10}name: install-times-\$\{\{ matrix\.(distro|platform) \}\}$/m.test(st));
      expect(found, `${id} should have exactly one install-times upload step`).toHaveLength(1);
      return found[0]!;
    };
    expect(stepIf(upload('linux'))).toBe("${{ !cancelled() && matrix.case == 'one-command' }}");
    expect(stepIf(upload('macos'))).toBe('${{ !cancelled() }}');
    for (const id of ['linux', 'macos']) {
      expect(upload(id), `${id}'s times upload`).toMatch(/^ {10}if-no-files-found: warn$/m);
      expect(upload(id), `${id}'s times upload`).toContain('actions/upload-artifact@');
    }
  });

  // Final fix wave (m-A): a job that reaches its own time limit ends cancelled, and `!cancelled()` then skips the log and
  // times uploads, which is exactly when the transcript is wanted. A step timeout fails the STEP and leaves the job's
  // status function `failure()`, so the uploads still run. The step's limit leaves room for the uploads and the journal.
  it('the "Drive the install" step has its own timeout below the job\'s, so a slow leg still uploads its transcript and times', () => {
    const limits: Record<string, [number, number]> = { linux: [45, 35], macos: [60, 45] };
    for (const [id, [jobLimit, stepLimit]] of Object.entries(limits)) {
      expect(jobKey(e2eJob(id), 'timeout-minutes'), `${id}'s job limit`).toBe(String(jobLimit));
      const m = /^ {8}timeout-minutes: (\d+)$/m.exec(step(e2eJob(id), 'Drive the install'));
      expect(m, `${id}'s Drive the install step has no timeout-minutes`).not.toBeNull();
      expect(Number(m![1]), `${id}'s step limit`).toBe(stepLimit);
      expect(Number(m![1]), `${id}'s step limit leaves the uploads room`).toBeLessThan(jobLimit);
    }
  });
});
