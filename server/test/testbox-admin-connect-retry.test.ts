// D-8166 (plan docs/superpowers/plans/2026-11-10-test-box-connect.md, Task TC7). Try again is idempotent after a failure
// at or after the install phase: the settings phase leaves the box file alone when its content is unchanged, so the
// real installer's "nothing to do" retry keeps the file the service user's group read (0640) and the service can read
// its settings. The settings phase's remote script is taken from ccd/ccrc-testbox-admin as written and run here as the
// test user (chown is a no-op shim, the installer runs under the TB_SYS fixture).
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { spawnSync } from 'node:child_process';
import { chmodSync, mkdirSync, readdirSync, readFileSync, realpathSync, rmSync, statSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { makeBox, makeWorld, install, REPO, type Box, type World } from './testboxBoxFixture.js';
import { mkTmp, removeTmpFixturesEachTest } from './tmpHelpers.js';
import { itLinuxOnly } from './platformFixtures.js';

removeTmpFixturesEachTest();

const ADMIN = readFileSync(path.join(REPO, 'ccd', 'ccrc-testbox-admin'), 'utf8');
const SNIPPET = /^\s*_tba_cx_out sh -c '(umask 077; p=\$1; d=\$\(dirname "\$p"\);[^']*)' sh "\$TBA_BOX_ENV_PATH"/m.exec(ADMIN)?.[1];

// The token step's two programs, in their own file since testbox-admin-hardening (written as the service user, through the drop).
const USER_WRITE = path.join(REPO, 'ccd', 'testbox-user-write');
// The command text is constant: the file and the string's name ride the environment.
const helperText = (name: string): string =>
  spawnSync('bash', ['-c', '. "$TB_FILE"; printf %s "${!TB_NAME}"'], { encoding: 'utf8', env: { ...process.env, TB_FILE: USER_WRITE, TB_NAME: name } }).stdout;
// The installer and its steps (deploy/testbox/box-steps since D-8903, which the box updater calls too).
const INSTALLER = ['install.sh', 'box-steps'].map((f) => readFileSync(path.join(REPO, 'deploy', 'testbox', f), 'utf8')).join('\n');

let W: World;
beforeAll(async () => { W = await makeWorld(); }, 180_000);
afterAll(async () => { await W?.close(); });

/** The settings phase's box-file write, with `content` on stdin. The script is run from a file (its `$1` is the box
 *  file, as under `sh -c … sh <path>`), so no shell command line is built from the text read. */
function writeBoxFile(b: Box, content: string, shim: string): { rc: number; err: string } {
  const script = path.join(shim, 'box-file-write.sh');
  writeFileSync(script, `${SNIPPET!}\n`);
  const r = spawnSync('sh', [script, b.boxFile], { input: content, encoding: 'utf8', env: { ...process.env, PATH: `${shim}:${process.env.PATH ?? ''}` } });
  return { rc: r.status ?? -1, err: r.stderr };
}
/** chown does nothing, and install drops -o and -g, so the script runs as the test user. */
function shimOwners(dir: string): void {
  writeFileSync(path.join(dir, 'chown'), '#!/bin/sh\nexit 0\n');
  writeFileSync(path.join(dir, 'install'), '#!/bin/sh\na=\nwhile [ $# -gt 0 ]; do case $1 in -o|-g) shift 2;; *) a="$a \'$1\'"; shift;; esac; done\neval exec /usr/bin/install $a\n');
  // GNU chmod/chown --reference is not on every test host: chmod copies the mode by stat, chown (above) does nothing.
  // GNU's `stat -c` first: GNU `stat -f` succeeds too, printing the FILESYSTEM's status, and BSD `stat -c` fails.
  writeFileSync(path.join(dir, 'chmod'), '#!/bin/sh\ncase $1 in --reference=*) r=${1#--reference=}; m=$(stat -c %a "$r" 2>/dev/null || stat -f %Lp "$r"); shift; exec /bin/chmod "$m" "$@";; esac\nexec /bin/chmod "$@"\n');
  chmodSync(path.join(dir, 'chmod'), 0o755);
  chmodSync(path.join(dir, 'chown'), 0o755);
  chmodSync(path.join(dir, 'install'), 0o755);
}
const mode = (p: string): string => (statSync(p).mode & 0o777).toString(8);

describe('connect: try again against the real installer (D-8166, TC7)', () => {
  it('a retry with unchanged settings keeps the installed box file group-readable and the installer has nothing to do', async () => {
    expect(SNIPPET, 'the settings phase script is found').toBeDefined();
    const shim = mkTmp('ccrc-tb-chown-shim-');
    shimOwners(shim);
    const b = makeBox(W);
    const first = await install(b, { staging: W.staging });
    expect(first.code, first.stderr).toBe(0);
    expect(mode(b.boxFile)).toBe('640');
    const before = readFileSync(b.boxFile, 'utf8');

    const w = writeBoxFile(b, before, shim);
    expect(w.rc, w.err).toBe(0);
    expect(readFileSync(b.boxFile, 'utf8')).toBe(before);
    expect(mode(b.boxFile), 'the unchanged file keeps the installer\'s mode').toBe('640');

    const again = await install(b, { staging: W.staging });
    expect(again.code, again.stderr).toBe(0);
    expect(again.stderr + again.stdout).toContain('nothing to do');
    expect(mode(b.boxFile)).toBe('640');
  }, 240_000);

  it('changed settings replace the file but keep its mode and group, so the service can still read it if the installer refuses', () => {
    const shim = mkTmp('ccrc-tb-chown-shim-');
    shimOwners(shim);
    const b = makeBox(W);
    chmodSync(b.boxFile, 0o640);
    const w = writeBoxFile(b, `${readFileSync(b.boxFile, 'utf8')}CCRC_TESTBOX_EXTRA=1\n`, shim);
    expect(w.rc, w.err).toBe(0);
    expect(mode(b.boxFile)).toBe('640');
    expect(readFileSync(b.boxFile, 'utf8')).toContain('CCRC_TESTBOX_EXTRA=1');
  });

  it('a first write, with no file there yet, is root\'s at 0600 until the installer gives it the service user\'s group', () => {
    const shim = mkTmp('ccrc-tb-chown-shim-');
    shimOwners(shim);
    const b = makeBox(W);
    rmSync(b.boxFile);
    const w = writeBoxFile(b, 'CCRC_TESTBOX_EXTRA=1\n', shim);
    expect(w.rc, w.err).toBe(0);
    expect(mode(b.boxFile)).toBe('600');
  });

  itLinuxOnly('test-box')('the service token is written again over the one a first pairing left, at 0600 (a second pairing of the same box)', () => {
    const shim = mkTmp('ccrc-tb-token-shim-');
    shimOwners(shim);
    // The service user is this test's own user, and the drop starts what follows `--` as this user (no root here).
    const uid = process.getuid?.() ?? 0;
    const gid = process.getgid?.() ?? 0;
    writeFileSync(path.join(shim, 'id'), `#!/bin/sh\ncase "$1" in -u) echo ${uid} ;; -g) echo ${gid} ;; *) exit 1 ;; esac\n`, { mode: 0o755 });
    writeFileSync(path.join(shim, 'setpriv'), '#!/bin/sh\nwhile [ "$#" -gt 0 ] && [ "$1" != -- ]; do shift; done; shift\nexec "$@"\n', { mode: 0o755 });
    const homes = realpathSync(mkTmp('ccrc-tb-token-'));
    mkdirSync(path.join(homes, 'svc-user'));
    const file = path.join(homes, 'svc-user', '.ccrc', 'testbox-service.token');
    const put = helperText('TBA_TOKEN_PUT_SH');
    // The program runs from a script file (only its `$0` differs from `sh -c`, and it never reads `$0`).
    const putScript = path.join(shim, 'token-put.sh');
    writeFileSync(putScript, `${put}\n`);
    const write = (tok: string): number =>
      spawnSync('sh', [putScript, '~/.ccrc/testbox-service.token', 'svc-user', helperText('TBA_TOKEN_WRITE_SH'), homes],
        { input: tok, encoding: 'utf8', env: { ...process.env, PATH: `${shim}:${process.env.PATH ?? ''}` } }).status ?? -1;
    expect(write('a'.repeat(64))).toBe(0);
    expect(readFileSync(file, 'utf8')).toBe('a'.repeat(64));
    expect(write('b'.repeat(64))).toBe(0);
    expect(readFileSync(file, 'utf8')).toBe('b'.repeat(64));
    expect(mode(file)).toBe('600');
    expect(readdirSync(path.dirname(file))).toEqual(['testbox-service.token']);
    expect(put + helperText('TBA_TOKEN_WRITE_SH')).not.toContain('/dev/stdin');
    expect(ADMIN).toContain('_tba_cx_out sh -c "$TBA_TOKEN_PUT_SH" sh "$svc_tok" "${CX_VAL[SVC]}" "$TBA_TOKEN_WRITE_SH"');
  });

  it('the installer sets a mirror\'s config by its file, so a second run does not open a repository the service user owns', () => {
    expect(INSTALLER).toContain('_tbi_git config --file "$m/config" "${kv%%=*}" "${kv#*=}"');
    expect(INSTALLER).not.toMatch(/_tbi_git -C "\$m" config/);
  });
});
