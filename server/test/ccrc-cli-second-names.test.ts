// The proved command names in `ccrc`'s own messages (the rebrand to Overlord, phase 3, the text, piece C2.4 PR A; spec
// 2026-11-29 §5). A message names `overlord` or `ovd` only where the second names' one decider proves that name ours on
// this box (`ccrc-second-names name`, verdict `ours`), and the old name on every other verdict, or when the decider does
// not answer.
//
// CHARACTERIZATION FIRST: the first describe pins the name helper's inputs and outputs as doctor's `_dr_proved_name`
// had them on `main`, before the helper moved into `ccd/ccrc` so that doctor and the CLI call one copy.
//
// Fixture HOMEs only, with a PATH of system directories and nothing from the real HOME.
import { describe, expect, it } from 'vitest';
import { mkdirSync, unlinkSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { spawnSyncGroup } from './spawnGroup.js';
import { mkTmp, removeTmpFixturesEachTest } from './tmpHelpers.js';
import { BASH, CCRC_SRC, CHECKS_SRC, REPO, shq } from './ccrc-doctorFixture.js';

removeTmpFixturesEachTest();

const DECIDER = join(REPO, 'ccd', 'ccrc-second-names');
const SYS_PATH = '/usr/local/bin:/usr/bin:/bin';

/** A fixture HOME whose `.local/bin` holds the named first names, each a small script. */
function box(prefix: string, olds: readonly string[] = ['ccrc', 'ccd', 'ccrc-api']): { home: string; bin: string } {
  const home = mkTmp(prefix);
  const bin = join(home, '.local', 'bin');
  mkdirSync(bin, { recursive: true });
  for (const o of olds) writeFileSync(join(bin, o), `#!/bin/sh\necho ${o}\n`, { mode: 0o755 });
  return { home, bin };
}
const env = (home: string): NodeJS.ProcessEnv => ({ HOME: home, PATH: SYS_PATH, LC_ALL: 'C' });
/** The decider's `place`, so every second name is our link. */
function place(b: { home: string; bin: string }): void {
  const r = spawnSyncGroup(BASH, [DECIDER, 'place', b.bin], { env: env(b.home), encoding: 'utf8', timeout: 30_000 });
  expect(r.status, `${r.stdout}${r.stderr}`).toBe(0);
}
/** A `$CCRC_HERE` holding a planted decider whose whole body is `body`. */
function planted(home: string, body: string): string {
  const here = join(home, 'planted');
  mkdirSync(here, { recursive: true });
  writeFileSync(join(here, 'ccrc-second-names'), `${body}\n`, { mode: 0o755 });
  return here;
}

/** The helper's answer for each old name, one per line, with `$CCRC_HERE` at `here` (the checkout's `ccd/` by default). */
function proved(home: string, here = join(REPO, 'ccd')): string {
  const r = spawnSyncGroup(BASH, ['-c', `set -uo pipefail\n. ${shq(CCRC_SRC)}\nCCRC_HERE=${shq(here)}\n. ${shq(CHECKS_SRC)}\n`
    + `for o in ccrc ccd ccrc-api; do _dr_proved_name "$o"; printf '\\n'; done`],
  { env: env(home), encoding: 'utf8', timeout: 30_000 });
  expect(r.status, `${r.stdout}${r.stderr}`).toBe(0);
  return r.stdout ?? '';
}

describe('the name helper (characterization, as doctor had it on main)', () => {
  it('ours: every second name placed as our link names the second name', () => {
    const b = box('ccrc-cli-sn-char-ours-');
    place(b);
    expect(proved(b.home)).toBe('overlord\novd\noverlord-api\n');
  });

  it('foreign: a file at overlord that ccrc did not place leaves ccrc, and the others keep their own verdicts', () => {
    const b = box('ccrc-cli-sn-char-foreign-');
    place(b);
    unlinkSync(join(b.bin, 'overlord'));
    writeFileSync(join(b.bin, 'overlord'), '#!/bin/sh\necho somebody else\n', { mode: 0o755 });
    expect(proved(b.home)).toBe('ccrc\novd\noverlord-api\n');
  });

  it('absent: no second name placed leaves every old name', () => {
    expect(proved(box('ccrc-cli-sn-char-absent-').home)).toBe('ccrc\nccd\nccrc-api\n');
  });

  it('a tree with no decider leaves every old name, though every name is ours', () => {
    const b = box('ccrc-cli-sn-char-nodecider-');
    place(b);
    expect(proved(b.home, join(b.home, 'nowhere'))).toBe('ccrc\nccd\nccrc-api\n');
  });

  it('a decider that prints a name and then fails, or prints what is not one plain name, leaves the old name', () => {
    const b = box('ccrc-cli-sn-char-planted-');
    place(b);
    expect(proved(b.home, planted(b.home, 'printf "overlord\\n"; exit 3')), 'fails').toBe('ccrc\nccd\nccrc-api\n');
    expect(proved(b.home, planted(b.home, 'printf "OVERLORD\\n"')), 'capitalised').toBe('ccrc\nccd\nccrc-api\n');
    expect(proved(b.home, planted(b.home, 'printf "overlord\\novd\\n"')), 'two lines').toBe('ccrc\nccd\nccrc-api\n');
  });
});
