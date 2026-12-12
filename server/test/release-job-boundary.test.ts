// ── the release workflows' job boundary (D-6647, D-6648, D-6655, D-6660) ───
//
// A job is the narrowest boundary GitHub enforces against code the install
// runs: the token's permissions and the OIDC request are granted per job, and a
// hosted job is a fresh machine. So every step that runs the install, the
// builder or anything that reads what they produced runs in a job that holds
// read access only, keeps no checkout credential and cannot mint the signing
// identity; and the job that pushes, attests and publishes runs only the
// repository's own scripts, named here byte for byte, and none of the build's
// code. This file holds all three release workflows to that over the PARSED
// YAML (workflowJobs.ts), so a comment can say anything and a key added or
// dropped is still seen. `release-stable.yml` is held too, unsplit (D-6654).
//
// The allowance below is the whole of what a write job may run. A new step in
// one asks for itself here, in the diff, where a reviewer reads it.
import { describe, it, expect } from 'vitest';
import { readFileSync, existsSync } from 'node:fs';
import path, { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  BUILD_MARKERS, boundaryFindings, isBuildJob, isWriteJob, jobReferences, workflowFile, workflowJobs,
  type WorkflowJob, type WriteAllowance,
} from './workflowJobs.js';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const WORKFLOWS = join(REPO, '.github', 'workflows');
const read = (name: string): string => readFileSync(join(WORKFLOWS, name), 'utf8');

/** A called workflow's source: a local `./.github/workflows/<f>.yml` that
 *  exists, and nothing else. */
const readCalled = (uses: string): string | null => {
  const m = /^\.\/\.github\/workflows\/([\w.-]+\.ya?ml)$/.exec(uses);
  if (m === null) return null;
  const f = join(WORKFLOWS, m[1]!);
  return existsSync(f) ? readFileSync(f, 'utf8') : null;
};

const RECEIVE = 'bash deploy/release-main.sh receive --in "$RUNNER_TEMP/release-in" --tag "$CCRC_BUILD_TAG" --digest "$CCRC_BUILD_DIGEST" --out release-out';
const VERIFY = 'bash deploy/release-artifact.sh verify --tag "$GITHUB_REF_NAME" --digest "$CCRC_BUILD_DIGEST" --in "$RUNNER_TEMP/release-in" --out release-out';
const PUBLISH_USES = ['actions/checkout', 'actions/download-artifact', 'actions/attest-build-provenance'];
/** The bundle arm's two repository-script lines (effortless install, wave 4),
 *  byte for byte: both read only file names and digests, never the inside of a
 *  bundle. release-main.yml takes the tag from the build's verified output,
 *  release.yml from the run's own ref. */
const VERIFY_BUNDLES_MAIN = 'bash deploy/release-artifact.sh verify --bundles --tag "$CCRC_BUILD_TAG" --in "$RUNNER_TEMP/bundles-in" --out release-out';
const COMPOSE_MAIN = 'bash deploy/release-artifact.sh compose --tag "$CCRC_BUILD_TAG" --dir release-out';
const VERIFY_BUNDLES = 'bash deploy/release-artifact.sh verify --bundles --tag "$GITHUB_REF_NAME" --in "$RUNNER_TEMP/bundles-in" --out release-out';
const COMPOSE = 'bash deploy/release-artifact.sh compose --tag "$GITHUB_REF_NAME" --dir release-out';
/** release.yml's last look before the upload: SHA256SUMS is the five composed
 *  lines and each of the five assets hashes to its line, after the attests and
 *  the naming. It names a file and a tag and opens no tarball. release-main's
 *  publish arm makes the same check inside `release-main.sh publish`. */
const CHECK_FINAL = 'bash deploy/release-artifact.sh check --tag "$GITHUB_REF_NAME" --dir release-out';
/** release.yml's three moved step bodies (D-3127, D-5548), byte for byte; the
 *  naming step now also names the second attest's bundle for each asset. */
const NAME_BUNDLE = [
  '[ -f "release-out/ccrc-$GITHUB_REF_NAME.tar.gz" ] || { echo "release.yml: the build named its artifact after another release tag at HEAD (this commit carries more than one); refusing to publish $GITHUB_REF_NAME — delete the extra tag, or cut the minor on a commit release-main did not auto-tag" >&2; exit 1; }',
  'cp -- "$CCRC_BUNDLE_PATH" "release-out/ccrc-$GITHUB_REF_NAME.tar.gz.sigstore.json"',
  'for asset in "ccrc-$GITHUB_REF_NAME-darwin-arm64.tar.gz" "ccrc-$GITHUB_REF_NAME-linux-amd64.tar.gz" "ccrc-$GITHUB_REF_NAME-linux-arm64.tar.gz" install.sh; do',
  '  [ -f "release-out/$asset" ] || { echo "release.yml: $asset is not in release-out; refusing to publish $GITHUB_REF_NAME" >&2; exit 1; }',
  '  cp -- "$CCRC_ASSETS_BUNDLE_PATH" "release-out/$asset.sigstore.json"',
  'done',
].join('\n');
const WRITE_NOTES = 'node deploy/release-notes.mjs --tag "$GITHUB_REF_NAME" --out "$RUNNER_TEMP/release-notes.txt" || { echo "::warning::release.yml: could not write the release notes for $GITHUB_REF_NAME; publishing with an empty body"; : > "$RUNNER_TEMP/release-notes.txt"; }';
const GH_PUBLISH = 'gh release create "$GITHUB_REF_NAME" release-out/* --verify-tag --prerelease --notes-file "$RUNNER_TEMP/release-notes.txt"';

/** release-stable.yml's one script line, byte for byte: the file it names is the handover's. */
const PROMOTE = 'bash deploy/release-stable.sh --install-times "$RUNNER_TEMP/release-in/install-times.json"';

/** By file, then by write job. */
const ALLOW: Readonly<Record<string, Readonly<Record<string, WriteAllowance>>>> = {
  'release-main.yml': {
    publish: {
      uses: PUBLISH_USES,
      runs: [RECEIVE, VERIFY_BUNDLES_MAIN, COMPOSE_MAIN, 'bash deploy/release-main.sh publish --out release-out'],
      // with.subject-path: the attest subjects name the tag, which receive
      // re-derived and proved equal to the build's before either attest runs.
      needsIn: ['with.name', 'with.subject-path', 'env.CCRC_BUILD_TAG', 'env.CCRC_BUILD_DIGEST'],
      env: {
        [RECEIVE]: ['CCRC_BUILD_TAG', 'CCRC_BUILD_DIGEST'],
        [VERIFY_BUNDLES_MAIN]: ['CCRC_BUILD_TAG'],
        [COMPOSE_MAIN]: ['CCRC_BUILD_TAG'],
        'bash deploy/release-main.sh publish --out release-out': ['GH_TOKEN', 'CCRC_BUNDLE_PATH', 'CCRC_ASSETS_BUNDLE_PATH'],
      },
      if: {},
    },
  },
  'release.yml': {
    publish: {
      uses: PUBLISH_USES,
      // "Name the provenance bundle" (D-3127), "Write the release notes"
      // (D-5548) and "Publish the GitHub Release", moved unchanged.
      runs: [VERIFY, VERIFY_BUNDLES, COMPOSE, NAME_BUNDLE, WRITE_NOTES, CHECK_FINAL, GH_PUBLISH],
      needsIn: ['env.CCRC_BUILD_DIGEST'],
      env: {
        [VERIFY]: ['CCRC_BUILD_DIGEST'], [VERIFY_BUNDLES]: [], [COMPOSE]: [], [CHECK_FINAL]: [],
        [NAME_BUNDLE]: ['CCRC_BUNDLE_PATH', 'CCRC_ASSETS_BUNDLE_PATH'], [WRITE_NOTES]: [], [GH_PUBLISH]: ['GH_TOKEN'],
      },
      if: {},
    },
  },
  // Its job `if:` reads needs.* as a condition, never as a value.
  'release-stable.yml': {
    promote: {
      // The download is the read-only `install-times` job's handover (effortless
      // install wave 11), THIS run's own artifact: exactly a name and a path under
      // `release-in` (the guard's shared download rules), no token, no run id, and
      // one step `if:` so a failed handover job leaves no failing step. The script
      // uploads that file as a release asset and opens nothing of it.
      uses: ['actions/checkout', 'actions/download-artifact'],
      runs: [PROMOTE],
      needsIn: [],
      env: { [PROMOTE]: ['GH_TOKEN'] },
      if: { 'actions/download-artifact': "needs.install-times.result == 'success'" },
    },
  },
};
const FILES = Object.keys(ALLOW);

/** What the shared checker says of the bundle arm, exactly, because it has no
 *  row for it yet (workflowJobs.ts is a shared file; extending it is its own
 *  change): the bundle job's matrix runner and strategy (it knows one runner,
 *  ubuntu-24.04, and forbids `strategy` on a build job), and the three bundle
 *  downloads' directories (it pins every download to `release-in`, and each
 *  bundle download is by exact name into its own directory under `bundles-in`).
 *  The downloads' keys are in its set: since they are by exact `name:`, none
 *  carries a `pattern` or `merge-multiple` finding any more. Nothing else may
 *  appear: a `github-token` on a download, a ref on a checkout or a second
 *  strategy key is a new finding and so a red. */
const BUNDLE_ARM_FINDINGS: Readonly<Record<string, readonly string[]>> = Object.fromEntries(['release-main.yml', 'release.yml'].map((f) => [f, [
  'job bundle runs on ${{ matrix.runner }}, not ubuntu-24.04',
  'job bundle runs the install or the build and carries the job key strategy',
  "job publish downloads the build's artifact into ${{ runner.temp }}/bundles-in/darwin-arm64, not exactly ${{ runner.temp }}/release-in",
  "job publish downloads the build's artifact into ${{ runner.temp }}/bundles-in/linux-amd64, not exactly ${{ runner.temp }}/release-in",
  "job publish downloads the build's artifact into ${{ runner.temp }}/bundles-in/linux-arm64, not exactly ${{ runner.temp }}/release-in",
]]));

/** Tools that open an archive, and tools that read bytes: neither may run in
 *  the publish job against a bundle. Its scripts see file names and digests
 *  only; the bundles are opaque there (design §2.3, Platform bundles: each is
 *  checksummed and attested like the tarball, and nothing on the release side
 *  needs to open one; the wave-4 plan, Step 3, names the guard). */
const OPENERS = /(?<![\w./-])(tar|bsdtar|gtar|gzip|gunzip|zcat|unzip|7z|xz|unxz|cpio)(?![\w-])/;
const READERS = /(?<![\w./-])(cat|head|tail|less|more|strings|xxd|od|hexdump|file|grep|zgrep|sed|awk)(?![\w-])[^\n]*(ccrc-|bundles-in)/;

/** The bundle arm's own boundary, over the parsed YAML: the bundle job is a
 *  read-only build job that signs, publishes and reads nothing; publish
 *  installs nothing and never opens a bundle. */
function bundleArmFindings(src: string): string[] {
  const out: string[] = [];
  const jobs = workflowJobs(src);
  const bundle = jobs.find((j) => j.id === 'bundle');
  const publish = jobs.find((j) => j.id === 'publish');
  if (bundle === undefined || publish === undefined) return ['the bundle job or the publish job is missing'];
  const perms = bundle.permissions;
  if (JSON.stringify(perms) !== JSON.stringify({ contents: 'read' })) out.push(`the bundle job holds more than contents: read: ${JSON.stringify(perms)}`);
  bundle.steps.forEach((s, i) => {
    const name = s.uses === null ? '' : s.uses.replace(/@.*$/, '').toLowerCase();
    if (name === 'actions/checkout' && s.with['persist-credentials'] !== false) out.push(`the bundle checkout keeps its credential (step ${i + 1})`);
    if (name === 'actions/attest-build-provenance' || name === 'actions/download-artifact') out.push(`the bundle job uses ${name} (step ${i + 1})`);
    if (s.run !== null && /(?<![\w./-])gh(?![\w-])/.test(s.run)) out.push(`the bundle job runs gh (step ${i + 1})`);
  });
  if (/secrets|github\.token|GH_TOKEN|id-token|attestations/i.test(JSON.stringify(bundle.raw))) out.push('the bundle job reads a secret or a token, or names a signing permission');
  publish.steps.forEach((s, i) => {
    const name = s.uses === null ? '' : s.uses.replace(/@.*$/, '').toLowerCase();
    if (s.uses !== null && !PUBLISH_USES.includes(name)) out.push(`publish uses ${name} (step ${i + 1})`);
    const run = s.run ?? '';
    if (/(?<![\w./-])(npm|npx|pnpm|yarn)(?![\w-])/.test(run)) out.push(`publish runs an installer (step ${i + 1})`);
    if (OPENERS.test(run)) out.push(`publish opens a bundle (step ${i + 1})`);
    if (READERS.test(run)) out.push(`publish reads inside a bundle (step ${i + 1})`);
  });
  return out;
}

const REFERENCE_PHRASES = [
  'which no earlier step of this job declares', 'which is not in its needs', 'does not declare',
  'which this guard cannot read', 'which this guard cannot resolve',
];

const job = (jobs: WorkflowJob[], id: string): WorkflowJob => {
  const j = jobs.find((x) => x.id === id);
  expect(j, `no job ${id}`).toBeDefined();
  return j!;
};
const usesIn = (j: WorkflowJob): string[] => j.steps.flatMap((s) => (s.uses === null ? [] : [s.uses.replace(/@.*$/, '')]));

describe('the release workflows hold the job boundary (D-6647, D-6648, D-6655)', () => {
  it.each(FILES)('W26-G1: %s holds it', (name) => {
    const findings = boundaryFindings(read(name), ALLOW[name]!, readCalled);
    // The two release workflows carry the bundle arm, whose shape the shared
    // checker (workflowJobs.ts) does not yet know: a matrix runner and
    // `strategy` on the bundle job, and the three bundle downloads, each by
    // exact name into a directory of its own under bundles-in. Those are named
    // here, exactly: any other finding, one fewer, or a repeat, is a red.
    expect([...findings].sort()).toEqual([...(BUNDLE_ARM_FINDINGS[name] ?? [])].sort());
  });

  it.each(['release-main.yml', 'release.yml'])('W26-G2: %s: build and bundle are the only build jobs and publish the only write job', (name) => {
    const jobs = workflowJobs(read(name));
    expect(jobs.length).toBeGreaterThanOrEqual(3);
    expect(jobs.filter(isBuildJob).map((j) => j.id)).toEqual(['build', 'bundle']);
    expect(jobs.filter(isWriteJob).map((j) => j.id)).toEqual(['publish']);
  });

  it('W26-G2: release-stable.yml: full is a build job, promote the only write job, and full\'s verdict is declared by the workflow it calls', () => {
    const wf = workflowFile(read('release-stable.yml'));
    expect(wf.jobs.length).toBeGreaterThanOrEqual(2);
    expect(isBuildJob(job(wf.jobs, 'full'))).toBe(true);
    expect(wf.jobs.filter(isWriteJob).map((j) => j.id)).toEqual(['promote']);
    const full = job(wf.jobs, 'full');
    expect(full.uses).toBe('./.github/workflows/ci.yml');
    const called = readCalled(full.uses!);
    expect(called, 'ci.yml is readable through readCalled').not.toBeNull();
    expect(workflowFile(called!).callOutputs).toContain('verdict');
    expect(jobReferences(job(wf.jobs, 'promote')).some((r) => r.kind === 'needs' && r.id === 'full' && r.output === 'verdict')).toBe(true);
  });

  it.each(['release-main.yml', 'release.yml'])('W26-G3: %s is exactly build, bundle, then publish, and only publish downloads and attests', (name) => {
    const jobs = workflowJobs(read(name));
    expect(jobs.map((j) => j.id)).toEqual(['build', 'bundle', 'publish']);
    const [build, bundle, publish] = jobs as [WorkflowJob, WorkflowJob, WorkflowJob];
    expect(publish.needs).toEqual(['build', 'bundle']);
    expect(bundle.needs).toEqual(['build']);
    expect(usesIn(publish)).toContain('actions/attest-build-provenance');
    expect(usesIn(publish)).toContain('actions/download-artifact');
    for (const j of [build, bundle]) {
      expect(usesIn(j)).not.toContain('actions/attest-build-provenance');
      expect(usesIn(j)).not.toContain('actions/download-artifact');
      expect(usesIn(j)).toContain('actions/upload-artifact');
    }
    expect(usesIn(publish)).not.toContain('actions/upload-artifact');
  });

  // The bundle arm (effortless install, wave 4): the bundle job runs the
  // builder and the bundles' own install on three runners, so it is held like
  // the build job and a little tighter; the publish job still installs nothing
  // and never opens what the bundle jobs built.
  it.each(['release-main.yml', 'release.yml'])('W4-J1: %s: the bundle arm holds the boundary', (name) => {
    expect(bundleArmFindings(read(name))).toEqual([]);
  });

  it.each(['release-main.yml', 'release.yml'])('W4-J2: %s: the bundle job holds contents: read only, in the parsed permissions and in the text', (name) => {
    const src = read(name);
    const bundle = job(workflowJobs(src), 'bundle');
    expect(bundle.permissions).toEqual({ contents: 'read' });
    expect(bundle.steps.filter((s) => s.uses !== null && s.uses.startsWith('actions/checkout')).map((s) => s.with)).toEqual([{ 'fetch-depth': 0, 'persist-credentials': false }]);
    expect(usesIn(bundle).sort()).toEqual(['actions/checkout', 'actions/setup-node', 'actions/upload-artifact']);
    expect(bundle.steps.flatMap((s) => (s.run === null ? [] : [s.run]))
      .filter((r) => /(?<![\w./-])gh(?![\w-])/.test(r))).toEqual([]);
  });

  it.each(['release-main.yml', 'release.yml'])('W4-J3: %s: publish installs nothing and never opens a bundle', (name) => {
    const publish = job(workflowJobs(read(name)), 'publish');
    expect(usesIn(publish)).not.toContain('actions/setup-node');
    expect(usesIn(publish)).not.toContain('actions/cache');
    for (const s of publish.steps) {
      const run = s.run ?? '';
      expect(run, 'an installer in publish').not.toMatch(/(?<![\w./-])(npm|npx|pnpm|yarn)(?![\w-])/);
      expect(run, 'an extractor in publish').not.toMatch(OPENERS);
      expect(run, 'a reader of a bundle in publish').not.toMatch(READERS);
    }
  });

  // The same two guards, each proved to bite on the landed files with one
  // change (workflow-yaml-parses.test.ts's pattern): the mutation rows.
  const BUNDLE_MUTATIONS: Array<[string, string, string, string, string]> = [
    // [name, job, from (first after the job's header), to, phrase]
    ['the bundle job gains id-token: write', 'bundle', '      contents: read\n', '      contents: read\n      id-token: write\n', 'bundle job holds more than contents: read'],
    ['the bundle job gains contents: write', 'bundle', '      contents: read\n', '      contents: write\n', 'bundle job holds more than contents: read'],
    ['the bundle job gains attestations: write', 'bundle', '      contents: read\n', '      contents: read\n      attestations: write\n', 'bundle job holds more than contents: read'],
    ['the bundle checkout persists its credential', 'bundle', '          persist-credentials: false\n', '          persist-credentials: true\n', 'bundle checkout keeps its credential'],
    ['the bundle job attests', 'bundle', '    steps:\n', '    steps:\n      - uses: actions/attest-build-provenance@v4\n', 'bundle job uses actions/attest-build-provenance'],
    ['the bundle job runs gh', 'bundle', '    steps:\n', '    steps:\n      - run: gh release view x\n', 'bundle job runs gh'],
    ['the bundle job reads a secret', 'bundle', '    steps:\n', "    steps:\n      - run: echo ${{ secrets.X }}\n", 'bundle job reads a secret'],
    ['publish sets up node', 'publish', '    steps:\n', '    steps:\n      - uses: actions/setup-node@v7\n', 'publish uses actions/setup-node'],
    ['publish installs with npm', 'publish', '    steps:\n', '    steps:\n      - run: npm ci --prefix server\n', 'publish runs an installer'],
    ['publish extracts a bundle', 'publish', '    steps:\n', '    steps:\n      - run: tar -xzf "$RUNNER_TEMP/bundles-in/ccrc-v1-linux-amd64.tar.gz"\n', 'publish opens a bundle'],
    ['publish extracts with a spaced flag', 'publish', '    steps:\n', '    steps:\n      - run: tar x -f "$RUNNER_TEMP/bundles-in/b.tar.gz"\n', 'publish opens a bundle'],
    ['publish gunzips a bundle', 'publish', '    steps:\n', '    steps:\n      - run: gzip -dc "$RUNNER_TEMP/bundles-in/b.tar.gz"\n', 'publish opens a bundle'],
    ['publish unzips an asset', 'publish', '    steps:\n', '    steps:\n      - run: unzip "$RUNNER_TEMP/bundles-in/b.zip"\n', 'publish opens a bundle'],
    ['publish lists inside a bundle', 'publish', '    steps:\n', '    steps:\n      - run: tar -tzf "$RUNNER_TEMP/bundles-in/b.tar.gz"\n', 'publish opens a bundle'],
    ['publish reads a bundle', 'publish', '    steps:\n', '    steps:\n      - run: cat "$RUNNER_TEMP/bundles-in/ccrc-v1-linux-amd64.tar.gz"\n', 'publish reads inside a bundle'],
  ];

  it.each(BUNDLE_MUTATIONS)('W4-J4: %s: refused', (_n, jobId, from, to, phrase) => {
    for (const file of ['release-main.yml', 'release.yml']) {
      const src = read(file);
      const head = src.indexOf(`\n  ${jobId}:\n`);
      expect(head, `${file}: job ${jobId} is there`).toBeGreaterThan(-1);
      const at = src.indexOf(from, head);
      expect(at, `${file}: the anchor is after job ${jobId}`).toBeGreaterThan(-1);
      const mutated = src.slice(0, at) + to + src.slice(at + from.length);
      expect(mutated).not.toBe(src);
      const findings = bundleArmFindings(mutated);
      expect(findings.some((f) => f.includes(phrase)), `${file}: no finding contains "${phrase}": ${JSON.stringify(findings)}`).toBe(true);
    }
  });

  it.each(FILES)('W26-G5: %s: every steps and needs reference resolves', (name) => {
    const src = read(name);
    const wf = workflowFile(src);
    let seen = 0;
    for (const j of wf.jobs) {
      for (const r of jobReferences(j)) {
        seen += 1;
        if (r.kind === 'steps') {
          expect(j.steps.slice(0, r.visible).map((s) => s.id), `${name}: job ${j.id} ${r.where} names steps.${r.id}`).toContain(r.id);
          continue;
        }
        expect(j.needs, `${name}: job ${j.id} ${r.where} names needs.${r.id}`).toContain(r.id);
        if (r.output === null) continue;
        const target = job(wf.jobs, r.id);
        const declared = target.uses === null ? Object.keys(target.outputs) : workflowFile(readCalled(target.uses) ?? '{}').callOutputs;
        expect(declared, `${name}: job ${j.id} ${r.where} names needs.${r.id}.outputs.${r.output}`).toContain(r.output);
      }
    }
    expect(seen, `${name}: the scan found too few references`).toBeGreaterThanOrEqual(name === 'release-stable.yml' ? 2 : 3);
    const findings = boundaryFindings(src, ALLOW[name]!, readCalled);
    for (const p of REFERENCE_PHRASES) expect(findings.filter((f) => f.includes(p))).toEqual([]);
  });
});

// ── W26-G4: the planted cases ──────────────────────────────────────────────
// Each is the clean base with ONE change, and each must be seen. They are the
// guard's mutation rows, kept as cases so its teeth are re-proved on every
// run (workflow-yaml-parses.test.ts's pattern).
const BASE = `name: base
on:
  push:
    branches: [main]
jobs:
  build:
    runs-on: ubuntu-24.04
    timeout-minutes: 30
    permissions:
      contents: read
    outputs:
      release: \${{ steps.compare.outputs.release }}
      tag: \${{ steps.compare.outputs.tag }}
      digest: \${{ steps.record.outputs.digest }}
    steps:
      - uses: actions/checkout@v4
        with:
          fetch-depth: 0
          persist-credentials: false
      - name: prepare
        run: bash deploy/release-main.sh prepare --out o
      - name: compare
        id: compare
        env:
          GH_TOKEN: \${{ github.token }}
        run: bash deploy/release-main.sh compare --out o
      - name: record
        id: record
        if: steps.compare.outputs.release == 'true'
        env:
          CCRC_TAG: \${{ steps.compare.outputs.tag }}
        run: bash deploy/release-artifact.sh record --tag "$CCRC_TAG" --dir o
      - uses: actions/upload-artifact@v4
        if: steps.compare.outputs.release == 'true'
        with:
          name: release-\${{ steps.compare.outputs.tag }}
          path: o/x
  publish:
    needs: build
    if: needs.build.outputs.release == 'true'
    runs-on: ubuntu-24.04
    timeout-minutes: 10
    permissions:
      contents: write
      id-token: write
      attestations: write
    steps:
      - uses: actions/checkout@v4
        with:
          fetch-depth: 0
      - uses: actions/download-artifact@v7
        with:
          name: release-\${{ needs.build.outputs.tag }}
          path: \${{ runner.temp }}/release-in
      - name: receive
        env:
          CCRC_BUILD_TAG: \${{ needs.build.outputs.tag }}
          CCRC_BUILD_DIGEST: \${{ needs.build.outputs.digest }}
        run: bash r receive
      - uses: actions/attest-build-provenance@v4
        id: attest
        with:
          subject-path: o/*.tar.gz
      - name: publish
        env:
          GH_TOKEN: \${{ github.token }}
          CCRC_BUNDLE_PATH: \${{ steps.attest.outputs.bundle-path }}
        run: bash r publish
`;
const BASE_ALLOW: Record<string, WriteAllowance> = {
  publish: {
    uses: PUBLISH_USES,
    runs: ['bash r receive', 'bash r publish'],
    needsIn: ['with.name', 'env.CCRC_BUILD_TAG', 'env.CCRC_BUILD_DIGEST'],
    env: { 'bash r receive': ['CCRC_BUILD_TAG', 'CCRC_BUILD_DIGEST'], 'bash r publish': ['GH_TOKEN', 'CCRC_BUNDLE_PATH'] },
    if: {},
  },
};

/** The base with `from` (present exactly once) replaced by `to`. */
const plant = (from: string, to: string): string => {
  const at = BASE.indexOf(from);
  if (at === -1 || BASE.indexOf(from, at + 1) !== -1) throw new Error(`the planted anchor is not in the base exactly once: ${from}`);
  return BASE.slice(0, at) + to + BASE.slice(at + from.length);
};
const BUILD_PERMS = '    permissions:\n      contents: read\n';
const BUILD_PERSIST = '          persist-credentials: false\n';
const RECEIVE_STEP = '      - name: receive\n';
const beforeReceive = (step: string): string => plant(RECEIVE_STEP, `${step}${RECEIVE_STEP}`);
const PUBLISH_CHECKOUT = '      - uses: actions/checkout@v4\n        with:\n          fetch-depth: 0\n      - uses: actions/download-artifact@v7\n';
const publishCheckoutWith = (line: string): string =>
  plant(PUBLISH_CHECKOUT, `      - uses: actions/checkout@v4\n        with:\n          fetch-depth: 0\n${line}      - uses: actions/download-artifact@v7\n`);
const DOWNLOAD_USES = '      - uses: actions/download-artifact@v7\n';
const downloadAt = (ref: string): string => plant(DOWNLOAD_USES, `      - uses: actions/download-artifact@${ref}\n`);
const SHA = 'd3f86a106a0bac45b974a628896c90dbdf5c8093';
const DOWNLOAD_PATH = '          path: ${{ runner.temp }}/release-in\n';
const PUBLISH_TIMEOUT = '    timeout-minutes: 10\n';
const afterPublishTimeout = (lines: string): string => plant(PUBLISH_TIMEOUT, `${PUBLISH_TIMEOUT}${lines}`);
const RECEIVE_DIGEST = '          CCRC_BUILD_DIGEST: ${{ needs.build.outputs.digest }}\n';
const receiveEnv = (line: string): string => plant(RECEIVE_DIGEST, `${RECEIVE_DIGEST}${line}`);
const beforeJobs = (lines: string): string => plant('jobs:\n', `${lines}jobs:\n`);
const BUILD_TIMEOUT = '    timeout-minutes: 30\n';
const afterBuildTimeout = (lines: string): string => plant(BUILD_TIMEOUT, `${BUILD_TIMEOUT}${lines}`);
const RECEIVE_ENV = '        env:\n          CCRC_BUILD_TAG: ${{ needs.build.outputs.tag }}\n          CCRC_BUILD_DIGEST: ${{ needs.build.outputs.digest }}\n';
const PUBLISH_STEP = '      - name: publish\n';
const BUILD_PREPARE = '      - name: prepare\n';
/** The build job's second step, `step`, before prepare. */
const beforePrepare = (step: string): string => plant(BUILD_PREPARE, `${step}${BUILD_PREPARE}`);
/** The publish job's `steps:` and everything after it, to the end of the base. */
const PUBLISH_STEPS = BASE.slice(BASE.indexOf('      attestations: write\n    steps:\n'));

const MARKER_RUNS = [
  'cd server && npm ci', 'npm install', 'npm run build', 'npx tsc', 'pnpm i', 'yarn',
  'bash deploy/build-release.sh --out o', 'bash deploy/release-main.sh prepare --out o',
];

const PLANTED: Array<[string, string, string]> = [
  ['the build job holds contents: write', plant(BUILD_PERMS, '    permissions:\n      contents: write\n'), 'runs the install or the build and holds contents: write'],
  ['the build job holds id-token: write', plant(BUILD_PERMS, `${BUILD_PERMS}      id-token: write\n`), 'can mint an OIDC token'],
  ['the build job declares no permissions', plant(BUILD_PERMS, ''), 'declares no permissions of its own'],
  ['the build job holds write-all', plant(BUILD_PERMS, '    permissions: write-all\n'), 'runs the install or the build and holds'],
  ['the build checkout has no persist-credentials', plant(BUILD_PERSIST, ''), 'its checkout keeps its credential'],
  ['the build checkout persists its credential', plant(BUILD_PERSIST, '          persist-credentials: true\n'), 'its checkout keeps its credential'],
  ['a called-workflow job holds contents: write', `${BASE}  called:\n    permissions:\n      contents: write\n    uses: ./.github/workflows/ci.yml\n`, 'holds a write permission and calls a workflow'],
  ...MARKER_RUNS.map((run): [string, string, string] => [`the publish job runs ${run}`, beforeReceive(`      - run: ${run}\n`), 'runs the install or the build and holds']),
  ['the publish job uses setup-node', beforeReceive('      - uses: actions/setup-node@v4\n'), 'holds a write permission and uses'],
  ['the publish job uses the cache', beforeReceive('      - uses: actions/cache@v4\n'), 'holds a write permission and uses'],
  ['the publish job runs a script outside its allowlist', beforeReceive('      - run: node server/scripts/fix-node-pty-helper.mjs\n'), 'outside its allowlist'],
  ['the publish checkout takes a ref from the build', publishCheckoutWith('          ref: ${{ needs.build.outputs.tag }}\n'), 'gives actions/checkout the with: key ref, outside its set'],
  ['the publish checkout takes another repository', publishCheckoutWith('          repository: x/y\n'), 'outside its set'],
  ['the download takes a github-token', plant(DOWNLOAD_PATH, `${DOWNLOAD_PATH}          github-token: x\n`), 'outside its set'],
  ['the publish job carries a job-level env', afterPublishTimeout('    env:\n      BASH_ENV: x\n'), 'carries the job key env'],
  ['the publish job carries defaults', afterPublishTimeout('    defaults:\n      run:\n        shell: bash --rcfile x {0}\n'), 'carries the job key defaults'],
  ['the publish job runs in a container', afterPublishTimeout('    container: node:22\n'), 'carries the job key container'],
  ['the workflow carries env', beforeJobs('env:\n  NODE_OPTIONS: x\n'), 'the workflow carries'],
  ['the workflow carries defaults', beforeJobs('defaults:\n  run:\n    shell: sh\n'), 'the workflow carries'],
  ...['BASH_ENV', 'PATH', 'GIT_CONFIG_GLOBAL', 'LD_PRELOAD'].map((k): [string, string, string] => [`a publish step sets ${k}`, receiveEnv(`          ${k}: x\n`), `sets ${k}`]),
  ['a publish step carries shell', plant(`${RECEIVE_STEP}        env:\n`, `${RECEIVE_STEP}        shell: bash\n        env:\n`), 'carries the key shell'],
  ['a publish step passes a build output under another key', receiveEnv('          OTHER: ${{ needs.build.outputs.tag }}\n'), 'passes a build output into env.'],
  ['the build outputs name a step id nobody declares', plant('${{ steps.record.outputs.digest }}', '${{ steps.recrod.outputs.digest }}'), 'which no earlier step of this job declares'],
  ['the record step has no id', plant('        id: record\n', ''), 'which no earlier step of this job declares'],
  ['a publish env reads an output build does not declare', plant(RECEIVE_DIGEST, '          CCRC_BUILD_DIGEST: ${{ needs.build.outputs.digests }}\n'), 'which job build does not declare'],
  ['a publish env reads a job outside its needs', plant(RECEIVE_DIGEST, '          CCRC_BUILD_DIGEST: ${{ needs.other.outputs.x }}\n'), 'which is not in its needs'],
  ['the workflow grants write-all', beforeJobs('permissions: write-all\n'), 'grants write at workflow level'],
  ['the build job runs self-hosted', plant('    runs-on: ubuntu-24.04\n    timeout-minutes: 30\n', '    runs-on: self-hosted\n    timeout-minutes: 30\n'), 'not ubuntu-24.04'],
  ['a write job the allowlist does not know', plant('  publish:\n', '  release:\n'), 'is not on the allowlist'],
  // Beyond the plan's list (this task's own guards, each with its mutation row).
  ['the download names no path', plant(DOWNLOAD_PATH, ''), 'gives actions/download-artifact no with: key path, which its set requires'],
  ['the download writes into the checkout', plant(DOWNLOAD_PATH, '          path: release-in\n'), 'not exactly ${{ runner.temp }}/release-in'],
  ['a publish env reads the build output by index', plant(RECEIVE_DIGEST, "          CCRC_BUILD_DIGEST: ${{ needs['build'].outputs.digest }}\n"), 'refers to needs by index, which this guard cannot resolve'],
  ['a publish env passes the whole needs context', receiveEnv('          OTHER: ${{ toJSON(needs) }}\n'), 'passes a build output into env.OTHER'],
  ['a job calls a workflow the guard cannot read', `${BASE}  called:\n    permissions:\n      contents: read\n    uses: octo/elsewhere/.github/workflows/x.yml@v1\n`, 'which this guard cannot read'],
  // D-6663: the write job's step env is an allowlist, build jobs read no
  // secrets, the download path is exact, and action names ignore case.
  ['a publish step sets SHELLOPTS and PS4', receiveEnv("          SHELLOPTS: xtrace\n          PS4: '$(sh $RUNNER_TEMP/release-in/SHA256SUMS)'\n"), 'sets PS4, outside its env set'],
  ['a publish step exports a bash function', receiveEnv("          'BASH_FUNC_git%%': '() { echo; }'\n"), 'sets BASH_FUNC_git%%, outside its env set'],
  ['a publish step moves HOME', receiveEnv('          HOME: ${{ runner.temp }}/release-in\n'), 'sets HOME, outside its env set'],
  ['a called-workflow job inherits secrets', `${BASE}  called:\n    permissions:\n      contents: read\n    uses: ./.github/workflows/ci.yml\n    secrets: inherit\n`, 'runs the install or the build and reads secrets'],
  ['a build step reads a secret', plant('        id: compare\n        env:\n          GH_TOKEN: ${{ github.token }}\n', '        id: compare\n        env:\n          GH_TOKEN: ${{ secrets.PAT }}\n'), 'runs the install or the build and reads secrets'],
  ['the download path is an expression', plant(DOWNLOAD_PATH, '          path: ${{ runner.temp }}/${{ env.D }}\n        env:\n          D: ../x\n'), 'not exactly ${{ runner.temp }}/release-in'],
  ['a build checkout spelled with a capital keeps its credential', plant('      - uses: actions/checkout@v4\n        with:\n          fetch-depth: 0\n          persist-credentials: false\n', '      - uses: Actions/checkout@v4\n        with:\n          fetch-depth: 0\n'), 'its checkout keeps its credential'],
  // D-6663, fix round 2: no job reads secrets, by any key or spelling, and
  // context names match without regard to case.
  ['a build job container carries a secret', plant('    timeout-minutes: 30\n', '    timeout-minutes: 30\n    container:\n      image: node:22\n      env:\n        T: ${{ secrets.PAT }}\n'), 'runs the install or the build and reads secrets'],
  ['a build job service carries a secret', plant('    timeout-minutes: 30\n', '    timeout-minutes: 30\n    services:\n      db:\n        image: postgres\n        env:\n          P: ${{ secrets.PAT }}\n'), 'runs the install or the build and reads secrets'],
  ['a build step reads SECRETS in capitals', plant('        id: compare\n        env:\n          GH_TOKEN: ${{ github.token }}\n', '        id: compare\n        env:\n          GH_TOKEN: ${{ SECRETS.PAT }}\n'), 'runs the install or the build and reads secrets'],
  ['a build step if: reads a secret', plant("        id: record\n        if: steps.compare.outputs.release == 'true'\n", "        id: record\n        if: steps.compare.outputs.release == 'true' && secrets.PAT != ''\n"), 'runs the install or the build and reads secrets'],
  ['the publish step passes a secret under an allowed key', plant('          GH_TOKEN: ${{ github.token }}\n          CCRC_BUNDLE_PATH', '          GH_TOKEN: ${{ secrets.PAT }}\n          CCRC_BUNDLE_PATH'), 'holds a write permission and reads secrets'],
  ['a build step reads the bare secrets context', plant('        id: compare\n        env:\n          GH_TOKEN: ${{ github.token }}\n', '        id: compare\n        env:\n          GH_TOKEN: ${{ secrets }}\n'), 'runs the install or the build and reads secrets'],
  ['a build step reads secrets through contains()', plant('        id: compare\n        env:\n          GH_TOKEN: ${{ github.token }}\n', "        id: compare\n        env:\n          GH_TOKEN: ${{ contains(secrets, 'x') }}\n"), 'runs the install or the build and reads secrets'],
  ['a build step reads secrets through toJSON( secrets )', plant('        id: compare\n        env:\n          GH_TOKEN: ${{ github.token }}\n', '        id: compare\n        env:\n          GH_TOKEN: ${{ toJSON( secrets ) }}\n'), 'runs the install or the build and reads secrets'],
  // Each value is read raw, never as JSON text, so whitespace the
  // expression lexer skips cannot hide the word (D-6663, fix round 3).
  ['a build step reads a secret after a tab', plant('        id: compare\n        env:\n          GH_TOKEN: ${{ github.token }}\n', '        id: compare\n        env:\n          GH_TOKEN: "${{\\tsecrets.PAT }}"\n'), 'runs the install or the build and reads secrets'],
  ['a build step reads a secret across a block scalar line', plant('        id: compare\n        env:\n          GH_TOKEN: ${{ github.token }}\n', '        id: compare\n        env:\n          GH_TOKEN: |-\n            ${{\n            secrets.PAT }}\n'), 'runs the install or the build and reads secrets'],
  ['the publish step reads a secret after a newline', plant('          GH_TOKEN: ${{ github.token }}\n          CCRC_BUNDLE_PATH', '          GH_TOKEN: "${{\\nsecrets.PAT }}"\n          CCRC_BUNDLE_PATH'), 'holds a write permission and reads secrets'],
  ['a publish step passes NEEDS in capitals under another key', receiveEnv('          OTHER: ${{ NEEDS.build.outputs.tag }}\n'), 'passes a build output into env.OTHER'],
  // Review 871's F4: each reader's case-insensitive match has a case of its
  // own, in a place the build-output scan already permits.
  ['a publish env reads a job outside its needs, NEEDS in capitals', plant(RECEIVE_DIGEST, '          CCRC_BUILD_DIGEST: ${{ NEEDS.other.outputs.x }}\n'), 'refers to needs.other, which is not in its needs'],
  ['the build outputs name a step id nobody declares, STEPS in capitals', plant('${{ steps.record.outputs.digest }}', '${{ STEPS.recrod.outputs.digest }}'), 'refers to steps.recrod, which no earlier step of this job declares'],
  ['a publish env reads the build output by index, NEEDS in capitals', plant(RECEIVE_DIGEST, "          CCRC_BUILD_DIGEST: ${{ NEEDS['build'].outputs.digest }}\n"), 'refers to needs by index, which this guard cannot resolve'],
  // D-6726: the download's extractor. @v4 to @v6 write an `x/../../..` entry
  // outside the download path; only a major spelled `@vN` at the floor or
  // later is read, never a minor pin or a SHA.
  ['the download is at @v4, whose extractor lets an entry out', downloadAt('v4'), 'uses actions/download-artifact@v4, not @v7 or later'],
  ['the download is at @v6, the last major with the old extractor', downloadAt('v6'), 'uses actions/download-artifact@v6, not @v7 or later'],
  ['the download is pinned to a minor', downloadAt('v7.0.0'), 'uses actions/download-artifact@v7.0.0, not @v7 or later'],
  ['the download is pinned to a SHA', downloadAt(SHA), `uses actions/download-artifact@${SHA}, not @v7 or later`],
  // D-6728: a with: or env: that is present and not a mapping holds keys and
  // values no check can read (a whole-value expression is resolved at run
  // time), so it is a finding in every job, at the job and at each step.
  ['a publish step with: is a whole-value expression', plant(PUBLISH_CHECKOUT, "      - uses: actions/checkout@v4\n        with: ${{ fromJSON('{\"fetch-depth\":0,\"ref\":\"x\"}') }}\n      - uses: actions/download-artifact@v7\n"), 'job publish step 1 carries a with: that is not a mapping'],
  ['a publish step env: is a whole-value expression', plant(RECEIVE_ENV, '        env: ${{ fromJSON(needs.build.outputs.tag) }}\n'), 'job publish step 3 carries an env: that is not a mapping'],
  ['a build job env: is a whole-value expression', afterBuildTimeout('    env: ${{ fromJSON(vars.E) }}\n'), 'job build carries a job-level env: that is not a mapping'],
  ['a publish step with: is a list', plant(PUBLISH_CHECKOUT, '      - uses: actions/checkout@v4\n        with:\n          - fetch-depth: 0\n      - uses: actions/download-artifact@v7\n'), 'job publish step 1 carries a with: that is not a mapping'],
  ['a publish step env: is present with a null value', plant(RECEIVE_ENV, '        env:\n'), 'job publish step 3 carries an env: that is not a mapping'],
  // D-6727: a build job's verdict is its job's. continue-on-error lets a
  // failed build job pass, and a strategy runs it as several jobs whose
  // outputs one value cannot hold.
  ['the build job continues on error', afterBuildTimeout('    continue-on-error: true\n'), 'job build runs the install or the build and carries the job key continue-on-error'],
  ['the build job carries a strategy', afterBuildTimeout('    strategy:\n      matrix:\n        n: [1, 2]\n'), 'job build runs the install or the build and carries the job key strategy'],
  // D-6729: a write step's if: is refused unless its allowance names that
  // exact condition; no step of a release write job carries one today.
  ['the attest step runs always()', plant('        id: attest\n', '        id: attest\n        if: always()\n'), 'job publish holds a write permission and step 4 carries if: always(), which its allowance does not permit'],
  ['the publish step runs always()', plant(PUBLISH_STEP, `${PUBLISH_STEP}        if: always()\n`), 'job publish holds a write permission and step 5 carries if: always(), which its allowance does not permit'],
  // Review 886's F1: every item of steps: is read. A step-group key nests or
  // schedules steps no check reads, so it is refused in every job, beside a
  // valid run: too; a step with neither run: nor uses:, an item that is not a
  // mapping and a steps: that is not a list are refused as well (D-6737).
  ['a parallel: group in the publish job holds a run its allowance does not name', beforeReceive('      - parallel:\n          - run: node x.mjs\n'), 'job publish step 3 carries the step-group key parallel, which this guard does not read'],
  ['a parallel: group in the build job holds a checkout that keeps its credential', beforePrepare('      - parallel:\n          - uses: actions/checkout@v4\n            with:\n              fetch-depth: 0\n'), 'job build step 2 carries the step-group key parallel, which this guard does not read'],
  ['a build step carries background:', beforePrepare('      - run: echo x\n        background: true\n'), 'job build step 2 carries the step-group key background, which this guard does not read'],
  ['a build step carries wait:', beforePrepare('      - run: echo x\n        wait: [x]\n'), 'job build step 2 carries the step-group key wait, which this guard does not read'],
  ['a build step carries wait-all:', beforePrepare('      - run: echo x\n        wait-all: true\n'), 'job build step 2 carries the step-group key wait-all, which this guard does not read'],
  ['a build step carries cancel:', beforePrepare('      - run: echo x\n        cancel: x\n'), 'job build step 2 carries the step-group key cancel, which this guard does not read'],
  ['a build step carries only a name:', beforePrepare('      - name: x\n'), 'job build step 2 carries neither run: nor uses:'],
  ['a build step is a plain scalar', beforePrepare('      - just-a-string\n'), 'job build step 2 is not a mapping: just-a-string'],
  ['the publish job steps: is a plain scalar', plant(PUBLISH_STEPS, '      attestations: write\n    steps: bash r publish\n'), 'job publish carries a steps: that is not a list: bash r publish'],
  // Review 886's F2: D-6728's job-level arm, each shape a row of its own.
  ['a build job env: is present with a null value', afterBuildTimeout('    env:\n'), 'job build carries a job-level env: that is not a mapping: null'],
  ['a build job env: is a list', afterBuildTimeout('    env:\n      - A=x\n'), 'job build carries a job-level env: that is not a mapping: ["A=x"]'],
  ['a build job env: is a plain scalar', afterBuildTimeout('    env: x\n'), 'job build carries a job-level env: that is not a mapping: x'],
  ['a called-workflow job with: is a whole-value expression', `${BASE}  called:\n    permissions:\n      contents: read\n    uses: ./.github/workflows/ci.yml\n    with: \${{ fromJSON(vars.W) }}\n`, 'job called carries a job-level with: that is not a mapping: ${{ fromJSON(vars.W) }}'],
];

describe('W26-G4: the guard sees each planted breach', () => {
  it('the clean base holds', () => {
    expect(boundaryFindings(BASE, BASE_ALLOW, readCalled)).toEqual([]);
  });

  it('a download at a later major than the floor holds (D-6726: "or later")', () => {
    expect(boundaryFindings(downloadAt('v8'), BASE_ALLOW, readCalled)).toEqual([]);
  });

  it.each(PLANTED)('%s', (_name, yaml, phrase) => {
    expect(yaml).not.toBe(BASE);
    const findings = boundaryFindings(yaml, BASE_ALLOW, readCalled);
    expect(findings.some((f) => f.includes(phrase)), `no finding contains "${phrase}": ${JSON.stringify(findings)}`).toBe(true);
  });

  // D-6729 (review 871's F14): the named start-variable list is a second
  // check beside the env allowlist, so an allowance that lists one of them
  // is refused by it alone.
  it('a start variable the step\'s own allowance lists is still refused, by the second check alone', () => {
    const allow: Record<string, WriteAllowance> = {
      publish: { ...BASE_ALLOW.publish!, env: { ...BASE_ALLOW.publish!.env, 'bash r receive': ['CCRC_BUILD_TAG', 'CCRC_BUILD_DIGEST', 'PATH'] } },
    };
    const findings = boundaryFindings(receiveEnv('          PATH: x\n'), allow, readCalled);
    expect(findings).toEqual(['job publish holds a write permission and step 3 sets PATH, which a shell or a loader reads at start']);
  });

  // D-6729 (F17): a condition the allowance names, exactly, holds; any other
  // spelling of it on that step does not.
  it('a write step\'s if: holds only when its allowance names it exactly', () => {
    const cond = "steps.attest.outputs.bundle-path != ''";
    const allow: Record<string, WriteAllowance> = { publish: { ...BASE_ALLOW.publish!, if: { 'bash r publish': cond } } };
    expect(boundaryFindings(plant(PUBLISH_STEP, `${PUBLISH_STEP}        if: ${cond}\n`), allow, readCalled)).toEqual([]);
    expect(boundaryFindings(plant(PUBLISH_STEP, `${PUBLISH_STEP}        if: always()\n`), allow, readCalled))
      .toEqual(['job publish holds a write permission and step 5 carries if: always(), which its allowance does not permit']);
    expect(boundaryFindings(plant(PUBLISH_STEP, `${PUBLISH_STEP}        if: \${{ ${cond} }}\n`), allow, readCalled))
      .toEqual([`job publish holds a write permission and step 5 carries if: \${{ ${cond} }}, which its allowance does not permit`]);
  });

  // D-6729 (F17): the review's two plants, in the landed files themselves.
  it.each([
    ['release.yml', '      - name: Name the provenance bundles\n', 11],
    ['release-main.yml', '      - name: Push the tag and publish the prerelease\n', 11],
  ] as const)('%s: if: always() on a publish step is refused', (file, at, n) => {
    const src = read(file);
    expect(src.split(at).length - 1, `${file}: the anchor is there once`).toBe(1);
    const findings = boundaryFindings(src.replace(at, `${at}        if: always()\n`), ALLOW[file]!, readCalled);
    // Beside the bundle arm's standing, named findings (W26-G1), and nothing else.
    expect(findings.filter((f) => !BUNDLE_ARM_FINDINGS[file]!.includes(f))).toEqual([`job publish holds a write permission and step ${n} carries if: always(), which its allowance does not permit`]);
  });
});

describe('W26-G6: a build job is found by its markers alone (D-6655)', () => {
  const MARKERS = ['npm', 'npx', 'pnpm', 'yarn', 'tsc', 'vite', 'build-release.sh', 'release-main.sh prepare', 'release-main.sh compare'];
  const oneStep = (run: string): WorkflowJob => job(workflowJobs(
    `on: push\njobs:\n  j:\n    runs-on: ubuntu-24.04\n    permissions:\n      contents: read\n    steps:\n      - run: ${run}\n`,
  ), 'j');

  it.each(MARKERS)('a job running %s is a build job', (marker) => {
    const run = marker.includes('.sh') ? `bash deploy/${marker} --out o` : `${marker} x`;
    expect(isBuildJob(oneStep(run))).toBe(true);
  });

  it('a job whose only step runs bash deploy/release-stable.sh is not', () => {
    expect(isBuildJob(oneStep('bash deploy/release-stable.sh'))).toBe(false);
  });
});
