// The installed ccd body's provenance stamp (install-time stamping, ARCH root-cause rank 3).
//
// CHARACTERIZATION (green on the old code, unchanged by the move): the installed pair is the proof the
// stamp serves. `ccd/ccd-entry-install.py` publishes the body at `~/.local/libexec/ccrc/ccd` and a launcher
// rendered with the body's sha256; an installed body reads `ccrc-unmodified`, a hand-edited one reads
// `ccrc-edited`, and a launcher refuses a body whose digest is not the one it was rendered for.
//
// The committed `ccd/ccd` used to carry the marker on its line 2, which changed in every PR that touched
// the file and conflicted in 85 of 98 conflicted absorptions. The marker is now written INTO THE INSTALLED
// COPY by the installer, so the cases below read the installer's output, never the committed file.
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { mkTmp } from './tmpHelpers.js';
import { CCD, CCD_LIB, CCD_LIB_PIN_PLACEHOLDER, CCD_TRAIN_LIB, CCD_TRAIN_LIB_PIN_PLACEHOLDER, CCD_LEASE_LIB, CCD_LEASE_LIB_PIN_PLACEHOLDER, CCD_POOLSET_LIB, CCD_POOLSET_LIB_PIN_PLACEHOLDER, CCD_LONGLIVED_LIB, CCD_LONGLIVED_LIB_PIN_PLACEHOLDER, CCD_DOOR_LIB, CCD_DOOR_LIB_PIN_PLACEHOLDER, CCD_ALIASES_LIB, CCD_ALIASES_LIB_PIN_PLACEHOLDER, CCD_PRIVATENODE_LIB, CCD_PRIVATENODE_LIB_PIN_PLACEHOLDER, CCD_REDACT, CCD_REDACT_CLI, CCD_DOOR_PROG, canonicalPython3, installedCcdBody, seedAccountsSh } from './ccdWsHelpers.js';
import { verifyMarker, markGenerated } from '../../shared/mark.mjs';

const REPO = path.resolve(__dirname, '..', '..');
const PYTHON = canonicalPython3();

let home: string;
beforeEach(() => { home = mkTmp('ccrc-install-stamp-'); });
afterEach(() => { fs.rmSync(home, { recursive: true, force: true }); });

const tree = (): string => path.join(home, 'ccrc');
const entry = (): string => path.join(home, '.local', 'bin', 'ccd');
const body = (): string => path.join(home, '.local', 'libexec', 'ccrc', 'ccd');
const sha = (text: string): string => createHash('sha256').update(text).digest('hex');

const lib = (): string => path.join(home, '.local', 'libexec', 'ccrc', 'lib', 'disk-retention.sh');
/** A fixture body: the pin placeholders the installer renders (the two libraries', D-6913 and D-7463, and the docs
 *  redactor's two, D-7077) and one line of its own. */
const FIXTURE = `#!/usr/bin/env bash\n${CCD_LIB_PIN_PLACEHOLDER}\n${CCD_TRAIN_LIB_PIN_PLACEHOLDER}\n${CCD_LEASE_LIB_PIN_PLACEHOLDER}\n${CCD_POOLSET_LIB_PIN_PLACEHOLDER}\n${CCD_LONGLIVED_LIB_PIN_PLACEHOLDER}\n${CCD_DOOR_LIB_PIN_PLACEHOLDER}\n${CCD_ALIASES_LIB_PIN_PLACEHOLDER}\n${CCD_PRIVATENODE_LIB_PIN_PLACEHOLDER}\n__CCD_REDACT_SHA256=stamp-at-install\n__CCD_REDACT_CLI_SHA256=stamp-at-install\n__CCD_DOOR_SHA256=stamp-at-install\necho fixture\n`;

/** A shipped-tree copy at `<home>/ccrc` holding THIS checkout's real ccd body, library, template and installer. */
function plantTree(ccdText: string = fs.readFileSync(CCD, 'utf8')): void {
  const dir = path.join(tree(), 'ccd');
  fs.mkdirSync(path.join(dir, 'lib'), { recursive: true });
  fs.writeFileSync(path.join(dir, 'ccd'), ccdText, { mode: 0o755 });
  fs.copyFileSync(CCD_LIB, path.join(dir, 'lib', 'disk-retention.sh'));
  fs.copyFileSync(CCD_TRAIN_LIB, path.join(dir, 'lib', 'train-proof.sh'));   // the second library (D-7463)
  fs.copyFileSync(CCD_LEASE_LIB, path.join(dir, 'lib', 'delegation-lease.sh'));   // the third library (wave 5)
  fs.copyFileSync(CCD_POOLSET_LIB, path.join(dir, 'lib', 'pool-set.sh'));   // the fourth library (the Overlord W1)
  fs.copyFileSync(CCD_LONGLIVED_LIB, path.join(dir, 'lib', 'long-lived.sh'));   // the fifth library (the Overlord W1 ccd arms)
  fs.copyFileSync(CCD_DOOR_LIB, path.join(dir, 'lib', 'door.sh'));   // the sixth library (the Overlord's door process)
  fs.copyFileSync(CCD_ALIASES_LIB, path.join(dir, 'lib', 'model-aliases.sh'));   // the seventh library (the model-class Anthropic arm)
  fs.copyFileSync(CCD_PRIVATENODE_LIB, path.join(dir, 'lib', 'private-node.sh'));   // the eighth library (the private Node)
  // The docs redactor's two files (D-7077), which the installer publishes beside the library and pins in the body.
  fs.mkdirSync(path.join(tree(), 'shared'), { recursive: true });
  fs.copyFileSync(CCD_REDACT, path.join(tree(), 'shared', 'redact.mjs'));
  fs.copyFileSync(CCD_REDACT_CLI, path.join(tree(), 'shared', 'redact-cli.mjs'));
  fs.copyFileSync(CCD_DOOR_PROG, path.join(dir, 'door-process.mjs'));   // the door program (pinned as the redactor is)
  for (const f of ['ccd-entry.py', 'ccd-entry-install.py']) fs.copyFileSync(path.join(REPO, 'ccd', f), path.join(dir, f));
}
function install(): { code: number; stdout: string; stderr: string } {
  const r = spawnSync(PYTHON, ['-IS', path.join(tree(), 'ccd', 'ccd-entry-install.py'), 'install', tree(), home],
    { encoding: 'utf8', cwd: home, env: { HOME: home, PATH: process.env['PATH'] ?? '/usr/bin:/bin' } });
  return { code: r.status ?? -1, stdout: String(r.stdout ?? ''), stderr: String(r.stderr ?? '') };
}

describe('the installed ccd body (characterization: unchanged by the move)', () => {
  it('verifies as ccrc-unmodified', () => {
    plantTree();
    const r = install();
    expect(r.code, r.stderr).toBe(0);
    expect(verifyMarker(fs.readFileSync(body(), 'utf8'))).toBe('ccrc-unmodified');
  });

  it('a hand-edited installed copy reads as ccrc-edited', () => {
    plantTree();
    expect(install().code).toBe(0);
    fs.appendFileSync(body(), 'echo hand-edited\n');
    expect(verifyMarker(fs.readFileSync(body(), 'utf8'))).toBe('ccrc-edited');
  });

  it('the launcher refuses a body whose digest is not the one it was rendered for', () => {
    plantTree();
    expect(install().code).toBe(0);
    fs.appendFileSync(body(), 'echo hand-edited\n');
    const r = spawnSync(entry(), ['--version'], { encoding: 'utf8', cwd: home, env: { HOME: home, PATH: '/usr/bin:/bin' } });
    expect(r.status).toBe(125);
    expect(r.stderr).toContain('refused (entry-body-digest)');
  });

  it('the launcher is rendered with the sha256 of the installed bytes, not of the source file', () => {
    plantTree();
    expect(install().code).toBe(0);
    expect(fs.readFileSync(entry(), 'utf8')).toContain(`BODY_SHA256 = '${sha(fs.readFileSync(body(), 'utf8'))}'`);
  });
});

describe('the committed ccd/ccd carries no generated stamp (install-time stamping)', () => {
  const committed = fs.readFileSync(CCD, 'utf8');

  it('has no line claiming provenance and no literal digest on line 2', () => {
    expect(committed.split('\n').filter((l) => l.startsWith('# ccrc:generated'))).toEqual([]);
    expect(verifyMarker(committed)).toBe('foreign');
    expect(committed.split('\n')[0]).toBe('#!/usr/bin/env bash');
  });

  it('keeps line 2 as one fixed placeholder, so the installed copy has the committed copy\'s line numbers', () => {
    expect(committed.split('\n')[1]).toBe('# ccrc:stamp-at-install — written into the installed copy by ccd/ccd-entry-install.py; never committed');
  });

  it('install output carries a FRESH marker: the digest of the installed body minus its own marker line', () => {
    plantTree();
    expect(install().code).toBe(0);
    const text = fs.readFileSync(body(), 'utf8');
    const lines = text.split('\n');
    expect(lines[0]).toBe('#!/usr/bin/env bash');
    expect(lines[1]).toMatch(/^# ccrc:generated 1 sha256=[0-9a-f]{64}$/);
    expect(lines.length, 'the marker replaced the placeholder in place').toBe(committed.split('\n').length);
    expect(text).toBe(installedCcdBody(committed, fs.readFileSync(CCD_LIB)));
    expect(verifyMarker(text)).toBe('ccrc-unmodified');
  });

  it('a body edit changes the installed marker with no committed digest to restamp', () => {
    plantTree();
    expect(install().code).toBe(0);
    const before = fs.readFileSync(body(), 'utf8').split('\n')[1];
    plantTree(`${fs.readFileSync(CCD, 'utf8')}# one more line\n`);
    expect(install().code).toBe(0);
    const after = fs.readFileSync(body(), 'utf8');
    expect(after.split('\n')[1]).not.toBe(before);
    expect(verifyMarker(after)).toBe('ccrc-unmodified');
  });

  it('stamps a body with no placeholder by inserting after the shebang, exactly as markGenerated does', () => {
    plantTree(FIXTURE);
    expect(install().code).toBe(0);
    expect(fs.readFileSync(body(), 'utf8')).toBe(installedCcdBody(FIXTURE, fs.readFileSync(CCD_LIB)));
  });

  it('re-stamps a body that still carries a legacy marker, hashing the body without it', () => {
    const legacy = markGenerated(FIXTURE).replace(/sha256=[0-9a-f]{64}/, `sha256=${'0'.repeat(64)}`);
    plantTree(legacy);
    expect(install().code).toBe(0);
    expect(fs.readFileSync(body(), 'utf8')).toBe(installedCcdBody(FIXTURE, fs.readFileSync(CCD_LIB)));
  });
});

describe('the library pin is rendered at install time, under the stamp (D-6913)', () => {
  it('the installed body pins the installed library, and its stamp verifies over that pin', () => {
    plantTree();
    expect(install().code).toBe(0);
    const text = fs.readFileSync(body(), 'utf8');
    expect(text.match(/^__CCD_LIB_SHA256=.*$/gm)).toEqual([`__CCD_LIB_SHA256=${sha(fs.readFileSync(lib(), 'utf8'))}`]);
    expect(verifyMarker(text)).toBe('ccrc-unmodified');
  });

  // Every pin placeholder an install renders, the door PROGRAM's (`__CCD_DOOR_SHA256`, installed with it since PR A2) included.
  const LEFT_PLACEHOLDER = /^__CCD_[A-Z_]*SHA256=stamp-at-install$/gm;
  it('the installed body pins the installed delegation-lease library, and no pin placeholder is left (wave 5)', () => {
    plantTree();
    expect(install().code).toBe(0);
    const text = fs.readFileSync(body(), 'utf8');
    const leaseLib = path.join(home, '.local', 'libexec', 'ccrc', 'lib', 'delegation-lease.sh');
    expect(text.match(/^__CCD_LIB_LEASE_SHA256=.*$/gm)).toEqual([`__CCD_LIB_LEASE_SHA256=${sha(fs.readFileSync(leaseLib, 'utf8'))}`]);
    expect(text.match(LEFT_PLACEHOLDER), 'no pin placeholder is left').toBeNull();
    expect(verifyMarker(text)).toBe('ccrc-unmodified');
  });

  it('the installed body pins the installed pool-set library, and no pin placeholder is left (the Overlord W1)', () => {
    plantTree();
    expect(install().code).toBe(0);
    const text = fs.readFileSync(body(), 'utf8');
    const poolsetLib = path.join(home, '.local', 'libexec', 'ccrc', 'lib', 'pool-set.sh');
    expect(text.match(/^__CCD_LIB_POOLSET_SHA256=.*$/gm)).toEqual([`__CCD_LIB_POOLSET_SHA256=${sha(fs.readFileSync(poolsetLib, 'utf8'))}`]);
    expect(text.match(LEFT_PLACEHOLDER), 'no pin placeholder is left').toBeNull();
    expect(verifyMarker(text)).toBe('ccrc-unmodified');
  });

  it('the installed body pins the installed long-lived library, and no pin placeholder is left (the Overlord W1 ccd arms)', () => {
    plantTree();
    expect(install().code).toBe(0);
    const text = fs.readFileSync(body(), 'utf8');
    const longlivedLib = path.join(home, '.local', 'libexec', 'ccrc', 'lib', 'long-lived.sh');
    expect(text.match(/^__CCD_LIB_LONGLIVED_SHA256=.*$/gm)).toEqual([`__CCD_LIB_LONGLIVED_SHA256=${sha(fs.readFileSync(longlivedLib, 'utf8'))}`]);
    expect(text.match(LEFT_PLACEHOLDER), 'no pin placeholder is left').toBeNull();
    expect(verifyMarker(text)).toBe('ccrc-unmodified');
  });

  it('the installed body pins the installed door library (the Overlord door process)', () => {
    plantTree();
    expect(install().code).toBe(0);
    const text = fs.readFileSync(body(), 'utf8');
    const doorLib = path.join(home, '.local', 'libexec', 'ccrc', 'lib', 'door.sh');
    expect(text.match(/^__CCD_LIB_DOOR_SHA256=.*$/gm)).toEqual([`__CCD_LIB_DOOR_SHA256=${sha(fs.readFileSync(doorLib, 'utf8'))}`]);
    expect(verifyMarker(text)).toBe('ccrc-unmodified');
  });

  it('the installed body pins the installed model-aliases library (the model-class Anthropic arm)', () => {
    plantTree();
    expect(install().code).toBe(0);
    const text = fs.readFileSync(body(), 'utf8');
    const aliasesLib = path.join(home, '.local', 'libexec', 'ccrc', 'lib', 'model-aliases.sh');
    expect(text.match(/^__CCD_LIB_ALIASES_SHA256=.*$/gm)).toEqual([`__CCD_LIB_ALIASES_SHA256=${sha(fs.readFileSync(aliasesLib, 'utf8'))}`]);
    expect(verifyMarker(text)).toBe('ccrc-unmodified');
  });

  it('the installed body pins the installed private-node library (the private Node)', () => {
    plantTree();
    expect(install().code).toBe(0);
    const text = fs.readFileSync(body(), 'utf8');
    const privatenodeLib = path.join(home, '.local', 'libexec', 'ccrc', 'lib', 'private-node.sh');
    expect(text.match(/^__CCD_LIB_PRIVATENODE_SHA256=.*$/gm)).toEqual([`__CCD_LIB_PRIVATENODE_SHA256=${sha(fs.readFileSync(privatenodeLib, 'utf8'))}`]);
    expect(verifyMarker(text)).toBe('ccrc-unmodified');
  });

  it('the installed body pins the installed door program, and no pin placeholder is left (the Overlord door process A2)', () => {
    plantTree();
    expect(install().code).toBe(0);
    const text = fs.readFileSync(body(), 'utf8');
    const prog = path.join(home, '.local', 'libexec', 'ccrc', 'door-process.mjs');
    expect(text.match(/^__CCD_DOOR_SHA256=.*$/gm)).toEqual([`__CCD_DOOR_SHA256=${sha(fs.readFileSync(prog, 'utf8'))}`]);
    expect(text.match(LEFT_PLACEHOLDER), 'no pin placeholder is left').toBeNull();
    expect(verifyMarker(text)).toBe('ccrc-unmodified');
  });

  it('the installed pair starts; a library tampered with after install refuses every start with lib-digest', () => {
    plantTree();
    expect(install().code).toBe(0);
    seedAccountsSh(home);   // ccd dies without a roster before it reaches its foot, where the library loads
    const env = { HOME: home, PATH: process.env['PATH'] ?? '/usr/bin:/bin' };   // a Bash >= 4.4 on it: the launcher proves one
    const ok = spawnSync(entry(), ['version'], { encoding: 'utf8', cwd: home, env });
    expect(ok.stderr).not.toContain('ccd: refused');
    expect(ok.status, ok.stderr).not.toBe(125);
    fs.appendFileSync(lib(), 'echo ran > "$HOME/lib-ran"\n');
    const r = spawnSync(entry(), ['version'], { encoding: 'utf8', cwd: home, env });
    expect(r.status).toBe(125);
    expect(r.stderr).toContain('ccd: refused (lib-digest)');
    expect(fs.existsSync(path.join(home, 'lib-ran'))).toBe(false);
  });
});
