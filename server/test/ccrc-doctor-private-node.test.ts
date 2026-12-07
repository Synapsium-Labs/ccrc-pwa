// `ccrc doctor`'s node check and the Node-gated checks with the private Node (effortless install wave 5, plan step 3).
// Red-first: on main `_check_node` reads `command -v node` and nothing else, so a box whose only Node is the private one
// FAILs "not on PATH", and every check behind it says the same.
//
// The fixture is `ccrc-doctorFixture.ts`'s `healthy()` (imported, not edited) with its `node` stub removed where the case
// is a box with no Node on PATH, and `privateNodeFixture.ts`'s wrapper as the private Node the tree's `.node` names. The
// pin the check compares majors against is the shipped one, copied into the fixture tree.
import { describe, it, expect } from 'vitest';
import { copyFileSync, mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { removeTmpFixturesEachTest } from './tmpHelpers.js';
import {
  installDoctorHooks, HEALTHY_SHA, REPO, healthy, runDoctor, unstub, writePkg, lineFor, linkReal,
} from './ccrc-doctorFixture.js';
import { PN_OLD_VERSION, PN_OTHER_MAJOR, PN_PIN_VERSION, plantPrivateNode, writeDotNode } from './privateNodeFixture.js';

removeTmpFixturesEachTest();
installDoctorHooks();

/** `healthy()`, with the shipped pin in the tree (the check reads the pin's major from the tree it measures). */
function box(prefix: string): string {
  const home = healthy(prefix);
  mkdirSync(join(home, 'ccrc', 'deploy'), { recursive: true });
  copyFileSync(join(REPO, 'deploy', 'node-pin.conf'), join(home, 'ccrc', 'deploy', 'node-pin.conf'));
  // The private-Node library reads the pin through `grep` and `sed` (`_pn_pin`); the doctor fixture's PATH is a stub
  // directory that carries neither, and a real box always has both. Its version reads (`_pn_semver`, `_pn_vercmp`) are
  // shell only, so they need no tool.
  for (const t of ['sed', 'grep']) linkReal(home, t);
  return home;
}

const tree = (home: string): string => join(home, 'ccrc');
const mentionsNodeAbsent = (out: string): string[] => out.split('\n').filter((l) => /node.*not on PATH|not on PATH.*node/i.test(l));

describe('ccrc doctor: node, with the private Node', () => {
  it('a box with no Node on PATH and a tree .node naming the private Node on disk: the node check PASSes as private, and no line says Node is not on PATH', () => {
    // RED on main: `FAIL node: not on PATH`, and every Node-gated check (wrappers, accounts, auth, history, …) repeats it.
    const home = box('ccrc-doctor-pn-nopath-');
    unstub(home, 'node');
    plantPrivateNode(home, PN_PIN_VERSION);
    writeDotNode(tree(home), PN_PIN_VERSION);
    const r = runDoctor(home);
    expect(lineFor(r.stdout, 'node'), r.stdout).toMatch(new RegExp(`^PASS node: private ${PN_PIN_VERSION.replaceAll('.', '\\.')}\\b`));
    expect(mentionsNodeAbsent(r.stdout), 'a Node-gated check still reads Node as absent').toEqual([]);
    expect(mentionsNodeAbsent(r.stderr)).toEqual([]);
  });

  it('a tree with no .node runs the system Node, and says so', () => {
    // RED on main: the line reads `PASS node: v22.20.0 satisfies …`, with no word for which Node it is.
    const home = box('ccrc-doctor-pn-system-');
    const r = runDoctor(home);
    expect(lineFor(r.stdout, 'node'), r.stdout).toMatch(/^PASS node: system v?22\.20\.0\b/);
  });

  it('FAILs a .node that names a Node not on disk, and the remedy fetches it', () => {
    // RED on main: the record is never read, so the check PASSes on the system Node.
    const home = box('ccrc-doctor-pn-missing-');
    writeDotNode(tree(home), PN_PIN_VERSION);
    const r = runDoctor(home);
    const line = lineFor(r.stdout, 'node');
    expect(line, r.stdout).toMatch(/^FAIL node: .*not on disk/);
    // The fixture's build stamp names no release version, so the remedy is the bare form (review 5297 F1's no-tag arm).
    expect(r.stdout).toContain('ccrc update --private-node --force');
    expect(r.code).toBe(1);
  });

  it('on a box whose build stamp names its release version, the remedy names it: --to that version, with --downgrade (review 5297 F1)', () => {
    // RED on a440307cde: the remedy was `ccrc update --private-node --force` on every box, which a managed box that is
    // converged refuses ("name one with --to"); the update case runs the printed form end to end.
    const home = box('ccrc-doctor-pn-missing-tagged-');
    writeFileSync(join(home, '.ccrc', 'build.json'),
      JSON.stringify({ sha: HEALTHY_SHA, ref: 'main', builtAt: '2026-08-21T00:00:00Z', dirty: false, version: 'v3.1.4' }));
    writeDotNode(tree(home), PN_PIN_VERSION);
    const r = runDoctor(home);
    expect(lineFor(r.stdout, 'node'), r.stdout).toMatch(/^FAIL node: .*not on disk/);
    expect(r.stdout).toMatch(/^ {2}remedy: place the tree's Node again: ccrc update --to v3\.1\.4 --downgrade --private-node --force$/m);
    expect(r.code).toBe(1);
  });

  it('with no Node on PATH at all, a .node naming a Node not on disk FAILs by that name and its remedy, never "not on PATH" (review 5250 F2)', () => {
    // RED on febcf8f089: `_check_node` probes PATH first, so this box (the one the private Node exists for) reads
    // `FAIL node: not on PATH … install Node`, and the .node verdict and its remedy never print.
    const home = box('ccrc-doctor-pn-gone-nopath-');
    unstub(home, 'node');
    writeDotNode(tree(home), PN_PIN_VERSION);
    const r = runDoctor(home);
    expect(lineFor(r.stdout, 'node'), r.stdout).toMatch(/^FAIL node: .*not on disk/);
    expect(r.stdout).not.toMatch(/node: not on PATH/);
    expect(r.stdout).toContain('ccrc update --private-node --force');
    expect(r.code).toBe(1);
  });

  it('FAILs a private Node of another major than the tree\'s pin', () => {
    // RED on main: as above.
    const home = box('ccrc-doctor-pn-major-');
    plantPrivateNode(home, PN_OTHER_MAJOR);
    writeDotNode(tree(home), PN_OTHER_MAJOR);
    const r = runDoctor(home);
    expect(lineFor(r.stdout, 'node'), r.stdout).toMatch(/^FAIL node: .*another major/);
    expect(r.code).toBe(1);
  });

  it('FAILs a private Node below the floor the tree declares', () => {
    // RED on main: as above.
    const home = box('ccrc-doctor-pn-floor-');
    plantPrivateNode(home, PN_OLD_VERSION);
    writeDotNode(tree(home), PN_OLD_VERSION);
    writePkg(home, '>=22.22.0');
    const r = runDoctor(home);
    expect(lineFor(r.stdout, 'node'), r.stdout).toMatch(/^FAIL node: .*private Node 22\.20\.1.*below/);
    expect(r.code).toBe(1);
  });

  it('PASSes a private Node of the pin\'s major at or above the floor (the control for the two cases above)', () => {
    const home = box('ccrc-doctor-pn-ok-');
    plantPrivateNode(home, PN_OLD_VERSION);
    writeDotNode(tree(home), PN_OLD_VERSION);
    writePkg(home, '>=22.16.0');
    const r = runDoctor(home);
    expect(lineFor(r.stdout, 'node'), r.stdout).toMatch(/^PASS node: private 22\.20\.1\b/);
  });
});
