// server/test/kit-pin-compose-parity.test.ts
//
// One answer per pin, the same on both sides (Kit W2 fix round 1, review 4464 F2; D-9198). The drift row's `launch`
// (`kitPinComposeOf`, `server/src/kit/kitRoute.ts`) says whether a session's pin composes a launch; ccd's own read-only check
// (`_kit_launch_ok`, over `_kit_pin_read`) is the other side, and it decides every move. This table writes each pin and route
// into a fixture HOME's registry, asks ccd, and holds the server's answer to it: a live pin `composes` iff ccd answers rc 0,
// `refused` iff rc 1 and then with ccd's own word (`KIT_WHY`); a shadow pin, or a torn pin under a valid shadow route, is `shadow`
// and ccd passes it. A route the server could not READ is a server-only state (ccd reads the file itself): kit-route.test.ts.
// Fixture HOMEs only; nothing here touches the live registry.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { makeCcdHarness, type CcdHarness } from './ccdWsHelpers.js';
import { kitDigestOf } from '../src/kit/decideKit.js';
import { encodeKitRoute, kitPinComposeOf, kitPinViewOf, parseKitPinLine } from '../src/kit/kitRoute.js';
import type { KitEntry } from '../../shared/kit.js';

const ID = 'project-a-calm-mesa';
const UUID = 'deadbeef-0000-4000-8000-000000000000';
const CCRC_V = 'abcdef012345';
const CCRC: KitEntry = { name: 'ccrc', version: 'builtin', builtin: true };
const PKG_A: KitEntry = { name: 'pkg-a', version: '1.0.0', builtin: false };
const LIST = 'ccrc=builtin,pkg-a=1.0.0';
const routeOf = (mode: 'live' | 'shadow', entries: KitEntry[]): string => encodeKitRoute({ mode, role: 'reviewer', digest: kitDigestOf(entries), entries })!;
const pinLine = (mode: 'live' | 'shadow', over: { entries?: string; record?: string } = {}): string =>
  `v=1 mode=${mode} role=reviewer digest=${kitDigestOf([CCRC, PKG_A])} entries=${over.entries ?? LIST} ccrc=${CCRC_V} at=1796000000 record=${over.record ?? 'ok'}\n`;

type Expected = { state: 'composes' | 'shadow' } | { state: 'refused'; word: string };
interface Case { name: string; pin: string; route: string | null; expect: Expected }

const CASES: Case[] = [
  { name: 'live ok, its route matching', pin: pinLine('live'), route: routeOf('live', [CCRC, PKG_A]), expect: { state: 'composes' } },
  { name: 'live ok, no route (an absent route is no mismatch: the pin decides)', pin: pinLine('live'), route: null, expect: { state: 'composes' } },
  { name: 'live, its first launch recorded package-absent:pkg-b', pin: pinLine('live', { record: 'package-absent:pkg-b' }), route: routeOf('live', [CCRC, PKG_A]),
    expect: { state: 'refused', word: 'package-absent:pkg-b' } },
  { name: 'live, an entry edited after the mint (the digest differs)', pin: pinLine('live', { entries: 'ccrc=builtin,pkg-a=1.0.1' }), route: null,
    expect: { state: 'refused', word: 'kit-pin-mismatch' } },
  { name: 'live, a route that differs', pin: pinLine('live'), route: routeOf('live', [CCRC]), expect: { state: 'refused', word: 'kit-pin-mismatch' } },
  { name: 'live, a route that is not of the grammar', pin: pinLine('live'), route: 'v1:junk', expect: { state: 'refused', word: 'kit-pin-mismatch' } },
  { name: 'live, a mismatch beside a recorded word: the mismatch is first', pin: pinLine('live', { entries: 'ccrc=builtin,pkg-a=1.0.1', record: 'lane-env-unreadable' }),
    route: null, expect: { state: 'refused', word: 'kit-pin-mismatch' } },
  { name: 'live, a torn pin and no route', pin: 'v=1 torn', route: null, expect: { state: 'refused', word: 'kit-pin-unreadable' } },
  { name: 'live, a torn pin under a live route', pin: 'v=1 torn', route: routeOf('live', [CCRC, PKG_A]), expect: { state: 'refused', word: 'kit-pin-unreadable' } },
  { name: 'shadow ok, its route matching', pin: pinLine('shadow'), route: routeOf('shadow', [CCRC, PKG_A]), expect: { state: 'shadow' } },
  { name: 'shadow, a recorded word and a route that differs: still shadow (it launches as today)', pin: pinLine('shadow', { record: 'package-absent:pkg-b' }),
    route: routeOf('shadow', [CCRC]), expect: { state: 'shadow' } },
  { name: 'a torn pin under a valid shadow route', pin: 'v=1 torn', route: routeOf('shadow', [CCRC, PKG_A]), expect: { state: 'shadow' } },
];

let h: CcdHarness;
const reg = (f: string): string => path.join(h.home, '.cc-sessions', f);

/** The fixture a live check can pass on: the row on a lane with settings, the ccrc package staged, the store package present. */
const stage = (): void => {
  h.sh(`_reg_set ${ID} wrapper claude-a
        _reg_set ${ID} workdir '${h.home}'
        _reg_set ${ID} uuid ${UUID}`);
  fs.mkdirSync(path.join(h.home, '.claude-a'), { recursive: true });
  fs.writeFileSync(path.join(h.home, '.claude-a', 'settings.json'), JSON.stringify({ env: { LANE: 'lane-a' } }));
  const dir = reg('kit/ccrc');
  fs.mkdirSync(path.join(dir, CCRC_V), { recursive: true });
  fs.writeFileSync(path.join(dir, 'current'), `${CCRC_V}\n`);
  fs.writeFileSync(path.join(dir, CCRC_V, 'ccrc-launch-settings.json'), JSON.stringify({ hooks: {} }));
  fs.mkdirSync(path.join(h.home, '.ccrc', 'kit', 'pkg-a', '1.0.0'), { recursive: true });
  fs.writeFileSync(reg('account-deny.settings.json'), JSON.stringify({ permissions: { deny: ['Bash(account-sentinel:*)'] } }));
  fs.writeFileSync(reg('child-deny.settings.json'), JSON.stringify({ permissions: { deny: ['Bash(child-sentinel:*)'] } }));
};

beforeAll(() => { h = makeCcdHarness('ccrc-kit-pin-parity-'); stage(); });
afterAll(() => { h.cleanup(); });

/** The server's answer to the pin and route as the registry would hand them over, through the same readers the drift route uses. */
const serverAnswer = (c: Case): ReturnType<typeof kitPinComposeOf> =>
  kitPinComposeOf(kitPinViewOf(parseKitPinLine(c.pin) ?? 'malformed', c.route ?? undefined, false));

describe('the server\'s answer to "does this pin compose a launch" equals ccd\'s', () => {
  it.each(CASES)('$name', (c) => {
    fs.writeFileSync(reg(`${ID}.kitpin`), c.pin);
    fs.rmSync(reg(`${ID}.kit`), { force: true });
    if (c.route !== null) h.sh(`_reg_set ${ID} kit '${c.route}'`);

    const ccd = h.sh(`_kit_launch_ok ${ID} claude-a; echo "rc=$? why=$KIT_WHY"`);
    const server = serverAnswer(c);

    expect(server).toEqual(c.expect);
    if (c.expect.state === 'refused') {
      expect(ccd).toBe(`rc=1 why=${c.expect.word}`);
      expect(server).toEqual({ state: 'refused', word: c.expect.word });
    } else {
      // composes (a live pin ccd can launch) and shadow (ccd passes it) are both rc 0 with no word.
      expect(ccd).toBe('rc=0 why=');
    }
  });

  it('the table holds every answer the rule gives for a pin ccd can read or not (composes, refused, shadow)', () => {
    expect(new Set(CASES.map((c) => c.expect.state))).toEqual(new Set(['composes', 'refused', 'shadow']));
  });
});
