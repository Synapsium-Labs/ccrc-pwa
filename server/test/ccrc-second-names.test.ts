// `ccd/ccrc-second-names`, the one decider for the second command names (the rebrand to Overlord, phase 3 PR B; spec
// 2026-11-29 §5, rules 1 and 4), measured on its own: each verdict arm and each acting arm that the install, uninstall
// and doctor suites do not reach. Rule 4 is the point of most of them: a file the decider did not place is never
// replaced, and a name whose old name is not installed is owed nothing, so nothing there is refused or touched.
//
// Fixture HOMEs only. The decider runs under the absolute Bash with doctor's contained PATH (fixture directories only),
// into which each case links the real `ln`, `rm` and, unless it measures the unread arm, `readlink`.
import { describe, expect, it } from 'vitest';
import { chmodSync, existsSync, lstatSync, mkdirSync, readFileSync, readlinkSync, symlinkSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { spawnSyncGroup } from './spawnGroup.js';
import { mkTmp, removeTmpFixturesEachTest } from './tmpHelpers.js';
import { BASH, REPO, doctorEnv, linkReal } from './ccrc-doctorFixture.js';

removeTmpFixturesEachTest();

const DECIDER = join(REPO, 'ccd', 'ccrc-second-names');

interface Box { home: string; bin: string; env: NodeJS.ProcessEnv }
/** A fixture HOME whose `.local/bin` holds the named old names, each a small script. The environment is built here,
 *  once, because building it plants the contained `gh` in that directory, which one case then makes read-only. */
function box(prefix: string, olds: readonly string[], readlink = true): Box {
  const home = mkTmp(prefix);
  const bin = join(home, '.local', 'bin');
  mkdirSync(bin, { recursive: true });
  for (const o of olds) writeFileSync(join(bin, o), `#!/bin/sh\necho ${o}\n`, { mode: 0o755 });
  linkReal(home, 'ln');
  linkReal(home, 'rm');
  if (readlink) linkReal(home, 'readlink');
  return { home, bin, env: doctorEnv(home) };
}
interface Ran { code: number; out: string }
const run = (b: Box, verb: 'place' | 'remove' | 'check'): Ran => {
  const r = spawnSyncGroup(BASH, [DECIDER, verb, b.bin], { env: b.env, encoding: 'utf8', timeout: 30_000 });
  return { code: r.status ?? -1, out: `${r.stdout ?? ''}${r.stderr ?? ''}` };
};
const verdict = (b: Box, name: string): string => {
  const line = run(b, 'check').out.split('\n').find((l) => l.startsWith(`${name} `));
  return line?.split(' ')[1] ?? '(none)';
};
const linkText = (p: string): string => readlinkSync(p);

describe('ccrc-second-names: the decider\'s arms, one case each (rebrand phase 3 PR B)', () => {
  it('F2: a dangling link whose text is not the old name is foreign while the old name is installed, and place and remove leave it', () => {
    const b = box('ccrc-sn-dangling-owed-', ['ccrc-api']);
    symlinkSync('/opt/somewhere-else', join(b.bin, 'overlord-api'));
    expect(verdict(b, 'overlord-api')).toBe('foreign');
    const p = run(b, 'place');
    expect(p.code).toBe(3);
    expect(p.out).toMatch(/^second-names: REFUSED overlord-api — .*\/overlord-api is a link to \/opt\/somewhere-else, which ccrc did not place; left untouched/m);
    expect(linkText(join(b.bin, 'overlord-api'))).toBe('/opt/somewhere-else');
    const r = run(b, 'remove');
    expect(r.code).toBe(0);
    expect(r.out).toMatch(/^second-names: overlord-api left in place — it is a link to \/opt\/somewhere-else, not a link ccrc placed$/m);
    expect(linkText(join(b.bin, 'overlord-api'))).toBe('/opt/somewhere-else');
  });

  it('F2 and F7: the same dangling link at a name owed nothing (its old name not installed) is idle, never stale, and is never removed', () => {
    // The link-text condition is what keeps this link: without it, a dangling link of the operator's own at a name
    // whose old name is gone would read `stale` and be deleted by place and by remove.
    const b = box('ccrc-sn-dangling-unowed-', []);
    symlinkSync('/opt/somewhere-else', join(b.bin, 'overlord-api'));
    expect(verdict(b, 'overlord-api')).toBe('idle');
    const p = run(b, 'place');
    expect(p.code).toBe(0);
    expect(p.out).toMatch(/^second-names: overlord-api not placed — ccrc-api is not installed in .*, so nothing is owed at overlord-api; .* is a link to \/opt\/somewhere-else, left untouched$/m);
    expect(linkText(join(b.bin, 'overlord-api'))).toBe('/opt/somewhere-else');
    expect(run(b, 'remove').code).toBe(0);
    expect(linkText(join(b.bin, 'overlord-api'))).toBe('/opt/somewhere-else');
  });

  it('F7: a file at a name owed nothing is idle and untouched, and the run does not refuse; at an owed name it still refuses', () => {
    const body = '#!/bin/sh\necho the operator\'s own\n';
    const unowed = box('ccrc-sn-file-unowed-', ['ccrc', 'ccd']);
    writeFileSync(join(unowed.bin, 'overlord-api'), body, { mode: 0o755 });
    expect(verdict(unowed, 'overlord-api')).toBe('idle');
    const p = run(unowed, 'place');
    expect(p.code, p.out).toBe(0);
    expect(p.out).not.toContain('REFUSED');
    expect(readFileSync(join(unowed.bin, 'overlord-api'), 'utf8')).toBe(body);
    expect(run(unowed, 'remove').out).toMatch(/^second-names: overlord-api left in place — it is a file, not a link ccrc placed$/m);
    expect(readFileSync(join(unowed.bin, 'overlord-api'), 'utf8')).toBe(body);

    const owed = box('ccrc-sn-file-owed-', ['ccrc-api']);
    writeFileSync(join(owed.bin, 'overlord-api'), body, { mode: 0o755 });
    expect(verdict(owed, 'overlord-api')).toBe('foreign');
    const q = run(owed, 'place');
    expect(q.code).toBe(3);
    expect(q.out).toMatch(/^second-names: REFUSED overlord-api — .* is a file, which ccrc did not place; left untouched, and ccrc-api is not touched either\. To give overlord-api to ccrc, move it aside, then run: ccrc update --to <the version this box runs> --downgrade --force \(the second-names line of ccrc doctor prints it with the version\)$/m);
    expect(readFileSync(join(owed.bin, 'overlord-api'), 'utf8')).toBe(body);
  });

  it('F3a: place removes a stale link (its own, whose old name is gone)', () => {
    const b = box('ccrc-sn-place-stale-', []);
    symlinkSync('ccd', join(b.bin, 'ovd'));
    expect(verdict(b, 'ovd')).toBe('stale');
    const p = run(b, 'place');
    expect(p.code).toBe(0);
    expect(p.out).toMatch(/^second-names: ovd removed — it was the link to ccd, which is not installed in /m);
    expect(() => lstatSync(join(b.bin, 'ovd'))).toThrow();
  });

  it('F3b: remove removes a stale link too', () => {
    const b = box('ccrc-sn-remove-stale-', []);
    symlinkSync(join(b.bin, 'ccd'), join(b.bin, 'ovd'));   // the absolute spelling of its own text
    expect(verdict(b, 'ovd')).toBe('stale');
    const r = run(b, 'remove');
    expect(r.code).toBe(0);
    expect(r.out).toMatch(/^second-names: ovd removed \(it was the link to ccd\)$/m);
    expect(() => lstatSync(join(b.bin, 'ovd'))).toThrow();
  });

  it.skipIf(process.getuid?.() === 0)('F3c: a link that cannot be made is refused, exit 3, and nothing is placed', () => {
    const b = box('ccrc-sn-ln-fails-', ['ccd']);
    chmodSync(b.bin, 0o555);
    try {
      const p = run(b, 'place');
      expect(p.code).toBe(3);
      expect(p.out).toMatch(/^second-names: REFUSED ovd — it could not be placed as a link to ccd \(something appeared at .*\/ovd meanwhile, or .* cannot be written\); nothing was replaced$/m);
      expect(existsSync(join(b.bin, 'ovd'))).toBe(false);
    } finally {
      chmodSync(b.bin, 0o755);
    }
  });

  it.skipIf(process.getuid?.() === 0)('a link remove cannot delete (read-only bin) is reported, exit 3, for ours and for stale alike, and stays', () => {
    const b = box('ccrc-sn-remove-fails-', ['ccd']);
    symlinkSync('ccd', join(b.bin, 'ovd'));                  // ours
    symlinkSync('ccrc-api', join(b.bin, 'overlord-api'));    // stale: its old name is not installed
    expect(verdict(b, 'ovd')).toBe('ours');
    expect(verdict(b, 'overlord-api')).toBe('stale');
    chmodSync(b.bin, 0o555);
    try {
      const r = run(b, 'remove');
      expect(r.code).toBe(3);
      expect(r.out).toMatch(/^second-names: ovd could not be removed$/m);
      expect(r.out).toMatch(/^second-names: overlord-api could not be removed$/m);
    } finally {
      chmodSync(b.bin, 0o755);
    }
    expect(readlinkSync(join(b.bin, 'ovd'))).toBe('ccd');
    expect(readlinkSync(join(b.bin, 'overlord-api'))).toBe('ccrc-api');
  });

  it.skipIf(process.getuid?.() === 0)('a stale link place cannot delete (read-only bin) is reported, exit 3, and stays', () => {
    const b = box('ccrc-sn-place-stale-fails-', []);
    symlinkSync('ccd', join(b.bin, 'ovd'));
    expect(verdict(b, 'ovd')).toBe('stale');
    chmodSync(b.bin, 0o555);
    try {
      const p = run(b, 'place');
      expect(p.code).toBe(3);
      expect(p.out).toMatch(/^second-names: ovd is a link to ccd, which is not installed, and it could not be removed$/m);
    } finally {
      chmodSync(b.bin, 0o755);
    }
    expect(readlinkSync(join(b.bin, 'ovd'))).toBe('ccd');
  });

  it('F3d: a dangling link whose text cannot be read (no readlink) is unmeasured: place refuses it, exit 3, and leaves it', () => {
    const b = box('ccrc-sn-unmeasured-', ['ccd'], false);
    symlinkSync('gone', join(b.bin, 'ovd'));
    expect(verdict(b, 'ovd')).toBe('unmeasured');
    const p = run(b, 'place');
    expect(p.code).toBe(3);
    expect(p.out).toMatch(/^second-names: REFUSED ovd — .*\/ovd is a link that reaches nothing and whose target could not be read, so whether ccrc placed it is unmeasured; left untouched$/m);
    expect(lstatSync(join(b.bin, 'ovd')).isSymbolicLink()).toBe(true);
    expect(readlinkSync(join(b.bin, 'ovd'))).toBe('gone');
  });

  it('F4: its own link whose old name is itself a dangling link reads stale, not foreign (a dangling old name is not installed)', () => {
    const b = box('ccrc-sn-old-dangles-', []);
    symlinkSync('gone', join(b.bin, 'ccrc'));
    symlinkSync('ccrc', join(b.bin, 'overlord'));
    expect(verdict(b, 'overlord')).toBe('stale');
    const p = run(b, 'place');
    expect(p.code, p.out).toBe(0);
    expect(p.out).not.toContain('REFUSED');
    expect(() => lstatSync(join(b.bin, 'overlord'))).toThrow();
    expect(readlinkSync(join(b.bin, 'ccrc')), 'the old name is never touched').toBe('gone');
  });
});
