// Temp-root cleanup spec 2026-12-02 §7, the operator's ruling of 2026-12-10: the stop's
// BOX latch `$REG/leaf-newclass-stop` is cleared by the server on a confirmed Live, through `ccd ws-collect --expect <digest>
// --newclass-stop`. The digest is the SHA-256 of the latch's bytes as the server read them, re-proved here on the box: the
// form removes that one file and nothing else, only while it is a regular file of this uid whose bytes still hash to it.
// Absent is done. Every case runs the SOURCED verb in a FIXTURE HOME; nothing here touches a live HOME.
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { makePrHarness, type PrHarness } from './ccdPrHelpers.js';
import { regDir } from './collectFixture.js';

let h: PrHarness;
beforeEach(() => { h = makePrHarness('ccrc-collect-newclass-clear-'); });
afterEach(() => { h.cleanup(); });

const LATCH = 'leaf-newclass-stop';
const BODY = '1790000000 /fixture/.cc-tmp/demo-quiet-mesa/pkg/.git\n';
const digest = (s: string | Buffer): string => createHash('sha256').update(s).digest('hex');
const latch = (): string => path.join(regDir(h), LATCH);
const clear = (token: string, tail = '') => h.run(`cmd_ws_collect --expect ${token} --newclass-stop${tail}`);
/** Files beside the latch that the clear must never touch. */
const plantNeighbours = (): void => {
  fs.mkdirSync(regDir(h), { recursive: true });
  fs.writeFileSync(path.join(regDir(h), 'reclaim-paused'), '');
  fs.writeFileSync(path.join(regDir(h), `${LATCH}.keep`), 'x\n');
};
const neighboursStand = (): void => {
  expect(fs.existsSync(path.join(regDir(h), 'reclaim-paused'))).toBe(true);
  expect(fs.readFileSync(path.join(regDir(h), `${LATCH}.keep`), 'utf8')).toBe('x\n');
};

describe('ws-collect --expect <digest> --newclass-stop', () => {
  it('removes the latch whose bytes hash to the digest, and nothing else', () => {
    plantNeighbours();
    fs.writeFileSync(latch(), BODY);
    const r = clear(digest(BODY));
    expect(r.code, r.stderr).toBe(0);
    expect(JSON.parse(r.stdout)).toEqual({ newclassStop: 'cleared' });
    expect(fs.existsSync(latch())).toBe(false);
    neighboursStand();
  }, 60_000);

  it('an absent latch is done: rc 0, nothing touched', () => {
    plantNeighbours();
    const r = clear(digest(BODY));
    expect(r.code, r.stderr).toBe(0);
    expect(JSON.parse(r.stdout)).toEqual({ newclassStop: 'absent' });
    neighboursStand();
  }, 60_000);

  it('a latch written again since the server read it is refused and kept', () => {
    fs.mkdirSync(regDir(h), { recursive: true });
    fs.writeFileSync(latch(), '1790000999 /fixture/other/.git\n');
    const r = clear(digest(BODY));
    expect(r.code).toBe(1);
    expect(JSON.parse(r.stdout)).toMatchObject({ newclassStop: 'refused' });
    expect(fs.readFileSync(latch(), 'utf8')).toBe('1790000999 /fixture/other/.git\n');
  }, 60_000);

  it('a link at the latch is refused, never followed: the link and its target stand', () => {
    fs.mkdirSync(regDir(h), { recursive: true });
    const target = path.join(h.home, 'elsewhere');
    fs.writeFileSync(target, BODY);
    fs.symlinkSync(target, latch());
    const r = clear(digest(BODY));
    expect(r.code).toBe(1);
    expect(fs.lstatSync(latch()).isSymbolicLink()).toBe(true);
    expect(fs.readFileSync(target, 'utf8')).toBe(BODY);
  }, 60_000);

  it('a directory at the latch is refused and stands with what is in it', () => {
    fs.mkdirSync(path.join(latch(), 'inner'), { recursive: true });
    const r = clear(digest(BODY));
    expect(r.code).toBe(1);
    expect(fs.existsSync(path.join(latch(), 'inner'))).toBe(true);
  }, 60_000);

  it('refuses a token that is not 64 lowercase hex, and any other shape of the form, before it looks', () => {
    fs.mkdirSync(regDir(h), { recursive: true });
    fs.writeFileSync(latch(), BODY);
    for (const r of [clear('A'.repeat(64)), clear('abc'), clear(digest(BODY), ' extra')]) {
      expect(r.code).not.toBe(0);
      expect(fs.readFileSync(latch(), 'utf8')).toBe(BODY);
    }
  }, 60_000);

  it('ccd caps lists collect-newclass-stop-v1', () => {
    expect(h.sh('cmd_caps').split('\n')).toContain('collect-newclass-stop-v1');
  }, 60_000);
});
