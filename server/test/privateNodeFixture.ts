// privateNodeFixture.ts — the private-Node fixture shared by `ccrc-install-private-node.test.ts`,
// `ccrc-update-private-node.test.ts` and `ccrc-doctor-private-node.test.ts` (effortless install wave 5). It registers no
// tests and imports nothing from vitest, so the three suites can share it (a `.test.ts` import would register its
// suite a second time).
//
// THE FIXTURE PRIVATE NODE (review carry M12). The host runs Node 24 and the pin names 22.x, so a fixture "22.23.5" is a
// small `#!/bin/sh` wrapper at `~/.ccrc/node/<ver>/bin/node`: `--version` answers `v<ver>`, every other call is logged
// (`<ver> <first argument>` into `$HOME/private-node-ran`) and handed on. It hands on to the box's own `~/.local/bin/node`
// when the fixture planted one (the update fixture's shim answers `verify-provenance.mjs`), and to this process's Node
// otherwise. `bin/npm` is a recorder with an `env node` shebang: it can only run when the private `bin` is first on PATH
// (a box with no Node on PATH has nothing else to find), and it logs the Node it ran on (`CCRC_FIXTURE_NODE`, set by the
// wrapper), its directory and its arguments into `$HOME/private-npm-log`.
//
// FIXTURE HOMEs only: every path below is under the `home` argument.
import { chmodSync, copyFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path, { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
export const PN_REPO = path.resolve(here, '..', '..');

/** The version the shipped pin names, read from the pin file itself so the fixture never types it a second time. */
export const PN_PIN_VERSION = ((): string => {
  const m = /^CCRC_NODE_VERSION=(\d+\.\d+\.\d+)$/m.exec(readFileSync(join(PN_REPO, 'deploy', 'node-pin.conf'), 'utf8'));
  if (m === null) throw new Error('deploy/node-pin.conf has no CCRC_NODE_VERSION line in the shape this fixture reads');
  return m[1]!;
})();

/** A same-major Node older than the pin and at or above the shipped floor (22.16.0): the Node a tree keeps when the
 *  floor and the major allow it. */
export const PN_OLD_VERSION = '22.20.1';

/** A Node of another major than the pin. */
export const PN_OTHER_MAJOR = '20.18.0';

/** A distribution URL nothing answers: a run that tries a download with it fails by name, so "nothing was fetched" is
 *  measured by the run succeeding. */
export const NO_DIST = { CCRC_NODE_DIST_URL: 'file:///nonexistent-private-node-dist' } as const;

/** The store directory of one private Node: `<home>/.ccrc/node/<ver>`. */
export const nodeDir = (home: string, ver: string): string => join(home, '.ccrc', 'node', ver);

/** Plants `<home>/.ccrc/node/<ver>/bin/{node,npm}`: the wrapper and the recorder described above. `outside` plants the same
 *  pair at `<home>/<outside>/<ver>/bin` instead: a Node a caller's environment names that is not in the store, so no
 *  prune of the store removes it. */
export function plantPrivateNode(home: string, ver: string, outside?: string): string {
  const bin = join(outside === undefined ? nodeDir(home, ver) : join(home, outside, ver), 'bin');
  mkdirSync(bin, { recursive: true });
  writeFileSync(join(bin, 'node'), [
    '#!/bin/sh',
    `if [ "\${1:-}" = --version ]; then echo "v${ver}"; exit 0; fi`,
    `printf '%s %s\\n' '${ver}' "\${1:-}" >> "$HOME/private-node-ran"`,
    `CCRC_FIXTURE_NODE='${ver}'; export CCRC_FIXTURE_NODE`,
    'if [ -x "$HOME/.local/bin/node" ]; then exec "$HOME/.local/bin/node" "$@"; fi',
    `exec '${process.execPath}' "$@"`,
  ].join('\n') + '\n', { mode: 0o755 });
  writeFileSync(join(bin, 'npm'), [
    '#!/usr/bin/env node',
    "const fs = require('fs');",
    "fs.appendFileSync(process.env.HOME + '/private-npm-log',",
    "  [process.env.CCRC_FIXTURE_NODE || 'unmarked', process.cwd(), process.argv.slice(2).join(' ')].join('\\t') + '\\n');",
    "fs.mkdirSync('node_modules', { recursive: true });",
  ].join('\n') + '\n', { mode: 0o755 });
  chmodSync(join(bin, 'node'), 0o755);
  chmodSync(join(bin, 'npm'), 0o755);
  return bin;
}

/** What the wrappers logged: one `<ver> <first argument>` line per Node call that was not `--version`. */
export function nodeRan(home: string): string[] {
  const f = join(home, 'private-node-ran');
  return existsSync(f) ? readFileSync(f, 'utf8').split('\n').filter((l) => l !== '') : [];
}

/** What the npm recorders logged: `{ node, cwd, args }` per call, `node` being the version of the wrapper that ran it. */
export function npmRan(home: string): Array<{ node: string; cwd: string; args: string }> {
  const f = join(home, 'private-npm-log');
  if (!existsSync(f)) return [];
  return readFileSync(f, 'utf8').split('\n').filter((l) => l !== '').map((l) => {
    const [node, cwd, args] = l.split('\t');
    return { node: node ?? '', cwd: cwd ?? '', args: args ?? '' };
  });
}

/** The three files of the private-Node wave that a fixture tree built from a held file list may not carry yet: the
 *  library the spine sources, the shim the installer places and the pin. Copied from the repository when absent, never
 *  overwritten. */
export function ensurePnFiles(root: string): void {
  for (const rel of ['ccd/lib/private-node.sh', 'ccd/ccrc-node', 'deploy/node-pin.conf']) {
    const dest = join(root, rel);
    if (existsSync(dest)) continue;
    mkdirSync(dirname(dest), { recursive: true });
    copyFileSync(join(PN_REPO, rel), dest);
    chmodSync(dest, rel === 'ccd/ccrc-node' ? 0o755 : 0o644);
  }
}

/** A `.node` record, one line, written the way the library writes it. */
export function writeDotNode(tree: string, ver: string): void {
  writeFileSync(join(tree, '.node'), `${ver}\n`);
}

/** The version a tree's `.node` names, or null when it has none. */
export function readDotNode(tree: string): string | null {
  const f = join(tree, '.node');
  return existsSync(f) ? readFileSync(f, 'utf8').trim() : null;
}
