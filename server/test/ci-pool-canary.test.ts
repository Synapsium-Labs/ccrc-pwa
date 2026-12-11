// The CI pool's canary workflow and runner image (spec 2026-12-10 fast merge, §15.5; plan P1.5 and P1.9).
//
// The canary has one trigger, workflow_dispatch, so nothing but a person on main starts it. The image is built from
// pins only: the base by digest, every download checked against a sha256 in pins.env, the hook from main's tree, and
// the Node floor the same as the node-floor job's. And until the routing lands (plan P3), no other workflow names the
// pool's label.
import { describe, expect, it } from 'vitest';
import { readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import YAML from 'yaml';

const here = path.dirname(fileURLToPath(import.meta.url));
const REPO = path.resolve(here, '..', '..');
const RUNNER = path.join(REPO, '.github', 'ci', 'runner');
const read = (rel: string): string => readFileSync(path.join(REPO, rel), 'utf8');
const CANARY = '.github/workflows/ci-pool-canary.yml';

describe('the canary workflow (P1.9)', () => {
  const text = read(CANARY);
  const wf = YAML.parse(text) as Record<string, any>;
  it('has no trigger but workflow_dispatch, and no inputs', () => {
    expect(Object.keys(wf.on)).toEqual(['workflow_dispatch']);
    expect(wf.on.workflow_dispatch).toBeNull();
  });
  it('red-first: the trigger check reds on any second trigger', () => {
    for (const extra of ['push', 'pull_request', 'schedule', 'workflow_run', 'merge_group']) {
      const mutant = YAML.parse(text.replace('on:\n  workflow_dispatch:\n', `on:\n  workflow_dispatch:\n  ${extra}:\n`)) as Record<string, any>;
      expect(Object.keys(mutant.on), extra).not.toEqual(['workflow_dispatch']);
    }
  });
  it('runs on the pool, reads only contents, holds no secret, and has a deadline', () => {
    expect(wf.permissions).toEqual({ contents: 'read' });
    expect(Object.keys(wf.jobs)).toEqual(['isolation']);
    expect(wf.jobs.isolation['runs-on']).toBe('ccrc-ci');
    expect(wf.jobs.isolation['timeout-minutes']).toBeLessThanOrEqual(30);
    expect(text).not.toMatch(/secrets\./);
  });
  it('asserts each isolation fact from inside the container, then runs the smoke test', () => {
    const names = (wf.jobs.isolation.steps as Array<{ name?: string }>).map((s) => s.name ?? '');
    for (const n of ['not root', 'no capabilities, no new privileges', 'PID 1 is the container\'s init',
      '/home holds only the image\'s own user', 'nothing is writable but the work directory and /tmp',
      'the box, private ranges, link-local and the overlay range are unreachable', 'GitHub is reachable',
      'smoke test (the node floor, at its own version)']) {
      expect(names.some((x) => x.startsWith(n)), n).toBe(true);
    }
    for (const target of ['10.0.0.1', '172.16.0.1', '192.168.0.1', '169.254.169.254', '"$gw"']) expect(text).toContain(target);
  });
});

describe('nothing routes to the pool yet (that is plan P3)', () => {
  it('no workflow but the canary names the pool\'s label', () => {
    const dir = path.join(REPO, '.github', 'workflows');
    for (const f of readdirSync(dir).filter((x) => /\.ya?ml$/.test(x) && x !== 'ci-pool-canary.yml')) {
      expect(readFileSync(path.join(dir, f), 'utf8'), f).not.toMatch(/\bccrc-ci\b/);
    }
  });
});

/** pins.env as a map (the same strict shape lib.sh#pool_pin reads). */
function pins(): Record<string, string> {
  const out: Record<string, string> = {};
  for (const line of readFileSync(path.join(RUNNER, 'pins.env'), 'utf8').split('\n')) {
    if (line === '' || line.startsWith('#')) continue;
    const m = /^([A-Z][A-Z0-9_]*)=([A-Za-z0-9._:/@-]+)$/.exec(line);
    expect(m, line).not.toBeNull();
    expect(out[m![1]], `${m![1]} twice`).toBeUndefined();
    out[m![1]] = m![2];
  }
  return out;
}

describe('the runner image (P1.5)', () => {
  const cf = readFileSync(path.join(RUNNER, 'Containerfile'), 'utf8');
  const p = pins();
  it('the base is Ubuntu 24.04 by digest', () => {
    expect(p.UBUNTU_IMAGE).toMatch(/^docker\.io\/library\/ubuntu:24\.04@sha256:[0-9a-f]{64}$/);
    expect(cf).toMatch(/^ARG UBUNTU_IMAGE\nFROM \$\{UBUNTU_IMAGE\}$/m);
    expect(read('.github/ci/runner/build-image.sh')).toContain('[[ "$image" =~ @sha256:[0-9a-f]{64}$ ]]');
  });
  it('every pinned version has a sha256, and every download is checked against it', () => {
    for (const k of ['NODE_LTS', 'NODE_FLOOR', 'RUNNER', 'GH']) {
      expect(p[`${k}_VERSION`], k).toMatch(/^[0-9]+\.[0-9]+\.[0-9]+$/);
      expect(p[`${k}_SHA256`], k).toMatch(/^[0-9a-f]{64}$/);
      expect(cf).toMatch(new RegExp(`^ARG ${k}_SHA256$`, 'm'));
    }
    const downloads = cf.match(/curl -fsSLo \/tmp\/[a-z.]+/g) ?? [];
    expect(downloads).toHaveLength(3);
    expect(cf.match(/\| sha256sum -c -/g)).toHaveLength(3);
    // No pin has a default in the Containerfile: a missing build argument fails the build.
    expect(cf).not.toMatch(/^ARG [A-Z_]+=/m);
    const build = read('.github/ci/runner/build-image.sh');
    for (const k of Object.keys(p).filter((x) => x !== 'UBUNTU_IMAGE')) expect(build, k).toContain(k);
  });
  it('the Node floor is the node-floor job\'s, and the hosted Node major is 22', () => {
    const ci = read('.github/workflows/ci.yml');
    expect(ci).toContain(`node-version: '${p.NODE_FLOOR_VERSION}'`);
    expect(ci).toContain(`name: node floor (${p.NODE_FLOOR_VERSION})`);
    expect(p.NODE_LTS_VERSION.split('.')[0]).toBe('22');
  });
  it('the hook and its rule come from main\'s tree, and the runner runs as the unprivileged `runner`', () => {
    expect(cf).toMatch(/^COPY pool-policy\.mjs job-started\.sh entry\.sh \/opt\/ccrc-ci\/$/m);
    expect(cf).toMatch(/ACTIONS_RUNNER_HOOK_JOB_STARTED=\/opt\/ccrc-ci\/job-started\.sh$/m);
    expect(cf).toMatch(/useradd --uid 1000 --user-group --create-home --shell \/bin\/bash runner/);
    expect(cf).toMatch(/^USER runner$/m);
    expect(cf).toMatch(/^ENTRYPOINT \["\/opt\/ccrc-ci\/entry\.sh"\]$/m);
    expect(cf).toMatch(/chmod 0444 \/opt\/ccrc-ci\/pool-policy\.mjs/);
    // No sudo in the image: a step that needs root fails visibly (comment lines aside).
    expect(cf.split('\n').filter((l) => !l.startsWith('#')).join('\n')).not.toMatch(/\bsudo\b/);
  });
});
