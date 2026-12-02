// server/test/launch-record-parity.test.ts
//
// Kit W4 PR B (review 4657 m-f): the two sides of the launch record are held to one reading. ccd WRITES the line
// (`_kit_cred_mint`, bash) and the server READS it (`parseLaunchRecordLine`, `shared/gateway.ts`), so a drift between them would
// make the gateway refuse every call or, worse, read a record as something it is not. Here the lines ccd really writes, into a
// fixture HOME, are read by the server's reader: a fleet record (no entries) and a hand record (the kit's entries) each come out
// with the digest of the value file's bytes, the hand record's entries equal to the kit's. And ccd's hand launch id (the class its
// `kit-run` mints and tests, and the expression it mints with) is the class of `HAND_LAUNCH_ID_RE`, which the server's reads and
// verdict use. No value is ever printed: each is compared as a boolean.
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { HAND_LAUNCH_ID_RE, parseLaunchRecordLine } from '../../shared/gateway.js';
import { parseKitEntries } from '../../shared/kit.js';
import { CCD, makeCcdHarness, type CcdHarness } from './ccdWsHelpers.js';

const FLEET_ID = 'project-a-calm-mesa';
const HAND_ID = 'hand-0123456789ab';
const LIST = 'ccrc=builtin,ccrc-linear=builtin,pkg-a=1.0.0';

const sha = (b: Buffer): string => createHash('sha256').update(b).digest('hex');

let h: CcdHarness;
const reg = (f: string): string => path.join(h.home, '.cc-sessions', f);
beforeAll(() => { h = makeCcdHarness('ccrc-launch-record-parity-'); fs.mkdirSync(reg('kit/run'), { recursive: true }); });
afterAll(() => { h.cleanup(); });

describe("the line ccd's _kit_cred_mint writes is the line the server reads", () => {
  it('a fleet record: the digest is the sha256 of the value file, and it carries no entries', () => {
    expect(h.sh(`_kit_cred_mint ${FLEET_ID}; echo "rc=$?"`)).toBe('rc=0');
    const r = parseLaunchRecordLine(fs.readFileSync(reg(`${FLEET_ID}.launchcred`), 'utf8'));
    expect(r, 'the server reads the line ccd wrote').not.toBeNull();
    expect(r!.v).toBe(1);
    expect(r!.entries).toBeNull();
    expect(r!.digest === sha(fs.readFileSync(reg(`kit/cred/${FLEET_ID}`))), 'the digest is the value file\'s sha256').toBe(true);
    expect(Math.abs(r!.at - Date.now() / 1000) < 600).toBe(true);
  });

  it("a hand record: the digest is the sha256 of the value file, and its entries are the kit's", () => {
    expect(h.sh(`_kit_cred_mint ${HAND_ID} '${LIST}'; echo "rc=$?"`)).toBe('rc=0');
    const r = parseLaunchRecordLine(fs.readFileSync(reg(`kit/run/${HAND_ID}.launchcred`), 'utf8'));
    expect(r, 'the server reads the line ccd wrote').not.toBeNull();
    expect(r!.digest === sha(fs.readFileSync(reg(`kit/cred/${HAND_ID}`))), 'the digest is the value file\'s sha256').toBe(true);
    expect(r!.entries).toEqual(parseKitEntries(LIST));
    expect(r!.entries!.map((e) => e.name)).toEqual(['ccrc', 'ccrc-linear', 'pkg-a']);
  });
});

describe("ccd's hand launch id is HAND_LAUNCH_ID_RE's class", () => {
  const ccd = fs.readFileSync(CCD, 'utf8');
  const body = ((): string => {
    const start = ccd.indexOf('\ncmd_kit_run() {');
    expect(start, 'cmd_kit_run is in ccd').toBeGreaterThan(0);
    return ccd.slice(start, ccd.indexOf('\n}\n', start));
  })();
  const TS_CLASS = /^\^hand-(\[[^\]]+\]\{\d+\})\$$/.exec(HAND_LAUNCH_ID_RE.source)?.[1];

  it("every spelling of the class in kit-run is the TypeScript regex's, and there are at least the test and the sweep's", () => {
    expect(TS_CLASS, 'HAND_LAUNCH_ID_RE is `^hand-<class>{n}$`').toBeDefined();
    const spelled = [...body.matchAll(/hand-(\[[^\]]+\]\{\d+\})/g)].map((m) => m[1]);
    expect(spelled.length).toBeGreaterThanOrEqual(3);
    for (const s of spelled) expect(s).toBe(TS_CLASS);
  });

  it('the id kit-run mints, by its own expression, is read by HAND_LAUNCH_ID_RE', () => {
    const m = /hid="hand-\$\((.+)\)"/.exec(body);
    expect(m, 'kit-run mints `hid="hand-$(…)"`').not.toBeNull();
    for (let i = 0; i < 5; i += 1) expect(HAND_LAUNCH_ID_RE.test(`hand-${h.sh(`echo "$(${m![1]})"`)}`)).toBe(true);
  });
});
