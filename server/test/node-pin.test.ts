// `deploy/node-pin.conf`: the Node a release builds its bundles with and the private Node an install fetches
// (effortless-install wave 4). It is plain KEY=value lines that shell readers grep, never source, so these cases pin
// its grammar. It is `.conf`, never `.env`, because `_inst_tree`'s rsync (and deploy.sh) exclude `*.env` to keep live
// tokens out of a placed tree: the placed-tree case runs the REAL `_inst_tree` and finds the pin in the version tree.
import { describe, it, expect } from 'vitest';
import { readFileSync, existsSync, copyFileSync, mkdirSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { removeTmpFixturesEachTest } from './tmpHelpers.js';
import { REPO, freshBox, runInstall, treeFile, versionDir } from './ccrc-installFixture.js';

removeTmpFixturesEachTest();

const PIN = join(REPO, 'deploy', 'node-pin.conf');
const KEYS = [
  'CCRC_NODE_VERSION',
  'CCRC_NODE_SHA256_linux_x64',
  'CCRC_NODE_SHA256_linux_arm64',
  'CCRC_NODE_SHA256_darwin_arm64',
  'CCRC_NODE_SHA256_darwin_x64',
];

const dataLines = (): string[] =>
  readFileSync(PIN, 'utf8').split('\n').filter((l) => l !== '' && !l.startsWith('#'));

describe('deploy/node-pin.conf grammar', () => {
  it('holds exactly the five keys, each exactly once', () => {
    const keys = dataLines().map((l) => l.split('=')[0]);
    expect([...keys].sort()).toEqual([...KEYS].sort());
  });

  it('every data line is KEY=value with no shell code (no quotes, $, backticks, spaces or other metacharacters)', () => {
    const lines = dataLines();
    expect(lines.length).toBeGreaterThan(0);
    for (const l of lines) expect(l, `not a plain KEY=value line: ${JSON.stringify(l)}`).toMatch(/^[A-Za-z0-9_]+=[A-Za-z0-9._-]+$/);
    expect(readFileSync(PIN, 'utf8').endsWith('\n'), 'no trailing newline').toBe(true);
  });

  it('each sha256 is 64 lowercase hex and the version is 22.<y>.<z>', () => {
    const val = (k: string): string => dataLines().find((l) => l.startsWith(`${k}=`))!.slice(k.length + 1);
    for (const k of KEYS.slice(1)) expect(val(k), k).toMatch(/^[0-9a-f]{64}$/);
    expect(val('CCRC_NODE_VERSION')).toMatch(/^22\.\d+\.\d+$/);
  });
});

describe('deploy/node-pin.conf reaches a placed tree', () => {
  // The fixture tree is built from a fixed file list, so the case plants the repo's real pin into it first.
  const plant = (home: string, name: string): void => {
    mkdirSync(dirname(treeFile(home, `deploy/${name}`)), { recursive: true });
    copyFileSync(PIN, treeFile(home, `deploy/${name}`));
  };

  it('the real _inst_tree places it byte-identical in the version tree', () => {
    const home = freshBox('ccrc-node-pin-placed-');
    plant(home, 'node-pin.conf');
    const r = runInstall(home);
    expect(r.code, r.stderr).toBe(0);
    const out = versionDir(home, 'deploy', 'node-pin.conf');
    expect(existsSync(out), 'node-pin.conf did not reach the placed version tree').toBe(true);
    expect(readFileSync(out)).toEqual(readFileSync(PIN));
  });

  it('control: the same file named node-pin.env is excluded by the install (why the pin is .conf)', () => {
    const home = freshBox('ccrc-node-pin-env-');
    plant(home, 'node-pin.env');
    const r = runInstall(home);
    expect(r.code, r.stderr).toBe(0);
    expect(existsSync(versionDir(home, 'deploy', 'node-pin.env'))).toBe(false);
  });
});
