// server/test/kit-pin-compose-parity.test.ts
//
// One answer per pin, the same on both sides (Kit W2 fix round 1, review 4464 F2: one answer per pin; fix round 2, review 4491
// F2: one pin GRAMMAR, ccd's `_kit_pin_read` accepting a line only when `parseKitPinLine` does). The drift row's `launch`
// (`kitPinComposeOf`, `server/src/kit/kitRoute.ts`) says whether a session's pin composes a launch; ccd's own read-only check
// (`_kit_launch_ok`, over `_kit_pin_read`) is the other side, and it decides every move. This table writes each pin and route
// into a fixture HOME's registry, asks ccd, and holds the server's answer to it: a live pin `composes` iff ccd answers rc 0,
// `refused` iff rc 1 and then with ccd's own word (`KIT_WHY`); a shadow pin, or a torn pin under a valid shadow route, is `shadow`
// and ccd passes it. A route the server could not READ is a server-only state (ccd reads the file itself): kit-route.test.ts.
// ONE KNOWN DIFFERENCE (review 4511 F2; review 4529 F5): the launch profiles file (ccd's vocabulary, which the server cannot see)
// is unreadable, so ccd cannot check a role, and the two sides may answer differently for ANY pin whose role ccd cannot check: ccd
// from what it can read, the server from the line alone. Two shapes are rows of their own (`EXCEPTIONS`): (1) a torn pin under a
// valid shadow route: ccd cannot vouch for the route and refuses `kit-vocab-unavailable`; the server reads it as a shadow one.
// (2) A well-formed LIVE pin: ccd refuses `kit-vocab-unavailable`; the server says it composes. A third is read from the code, not
// a row: a SHADOW pin whose role has the right shape but is not a launch-profile row, which ccd launches as shadow and the server
// reads as torn (`kit-pin-unreadable`, its role failing `isFleetRole`). A well-formed SHADOW pin with a fleet role in that state is
// no difference: both sides say shadow, and ccd launches it as main does (`AGREEING_UNREADABLE`). Every other pin, torn in any
// field, is torn on both sides.
// Fixture HOMEs only; nothing here touches the live registry.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { makeCcdHarness, type CcdHarness } from './ccdWsHelpers.js';
import { kitDigestOf } from '../src/kit/decideKit.js';
import { encodeKitRoute, kitPinComposeOf, kitPinViewOf, parseKitPinLine } from '../src/kit/kitRoute.js';
import { GATEWAY_SERVICES, GATEWAY_SERVICE_PACKAGES } from '../../shared/gateway.js';
import { KIT_LANE_WORDS, KIT_LAUNCH_WORDS, parseKitEntries, type KitEntry } from '../../shared/kit.js';

const ID = 'project-a-calm-mesa';
const UUID = 'deadbeef-0000-4000-8000-000000000000';
const CCRC_V = 'abcdef012345';
const CCRC: KitEntry = { name: 'ccrc', version: 'builtin', builtin: true };
const PKG_A: KitEntry = { name: 'pkg-a', version: '1.0.0', builtin: false };
const LIST = 'ccrc=builtin,pkg-a=1.0.0';
const routeOf = (mode: 'live' | 'shadow', entries: KitEntry[]): string => encodeKitRoute({ mode, role: 'reviewer', digest: kitDigestOf(entries), entries })!;
const pinLine = (mode: 'live' | 'shadow', over: { entries?: string; record?: string; role?: string } = {}): string =>
  `v=1 mode=${mode} role=${over.role ?? 'reviewer'} digest=${kitDigestOf([CCRC, PKG_A])} entries=${over.entries ?? LIST} ccrc=${CCRC_V} at=1796000000 record=${over.record ?? 'ok'}\n`;

type Expected = { state: 'composes' | 'shadow' } | { state: 'refused'; word: string };
interface Case { name: string; pin: string; route: string | null; expect: Expected }
/** The one pin ccd and the server read differently, asserted as the difference it is: `server` is what the server answers, `ccd` what ccd does. */
interface Exception { name: string; pin: string; route: string; server: Expected; ccd: string }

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
  // Review 4491 F2: a line the server reads as torn is torn in ccd too, whichever field is outside the grammar.
  { name: 'a live pin whose record word is outside KIT_LAUNCH_WORDS, under a valid shadow route: torn, so shadow', pin: pinLine('live', { record: 'made-up-word' }),
    route: routeOf('shadow', [CCRC, PKG_A]), expect: { state: 'shadow' } },
  { name: 'the same pin with no route: torn, kit-pin-unreadable (not the record word)', pin: pinLine('live', { record: 'made-up-word' }), route: null,
    expect: { state: 'refused', word: 'kit-pin-unreadable' } },
  { name: 'a live pin whose role is shaped right but is no launch profile row: torn', pin: pinLine('live', { role: 'nosuchrole' }), route: null,
    expect: { state: 'refused', word: 'kit-pin-unreadable' } },
  { name: 'a shadow pin with unsorted entries and no route: torn, kit-pin-unreadable', pin: pinLine('shadow', { entries: 'pkg-a=1.0.0,ccrc=builtin' }), route: null,
    expect: { state: 'refused', word: 'kit-pin-unreadable' } },
  { name: 'a well-formed live pin with a :detail on a word that allows none: torn', pin: pinLine('live', { record: 'lane-env-unreadable:x' }), route: null,
    expect: { state: 'refused', word: 'kit-pin-unreadable' } },
  { name: 'package-absent with no :detail (it names its package): torn', pin: pinLine('live', { record: 'package-absent' }), route: null,
    expect: { state: 'refused', word: 'kit-pin-unreadable' } },
  { name: 'a :detail outside the name class: torn', pin: pinLine('live', { record: 'package-absent:Pkg_B' }), route: null,
    expect: { state: 'refused', word: 'kit-pin-unreadable' } },
  { name: 'ok with a :detail: torn', pin: pinLine('live', { record: 'ok:x' }), route: null, expect: { state: 'refused', word: 'kit-pin-unreadable' } },
  // Kit W3 (open choice 6): a lane word is a fact of the lane, not of the pin, so the pin composes (the spawn re-checks the current lane).
  // Review fix round 1 (F6): only the BARE record is a lane word; the detail form is the pin's own fact and refuses on both sides.
  { name: 'home-instructions-dropped:workdir-outside-home (its detail is allowed) is no lane word: both sides refuse with the whole word',
    pin: pinLine('live', { record: 'home-instructions-dropped:workdir-outside-home' }), route: null,
    expect: { state: 'refused', word: 'home-instructions-dropped:workdir-outside-home' } },
  { name: 'lane-env-unreadable: a lane word, so the pin composes', pin: pinLine('live', { record: 'lane-env-unreadable' }), route: null, expect: { state: 'composes' } },
  { name: 'home-instructions-dropped: a lane word, so the pin composes', pin: pinLine('live', { record: 'home-instructions-dropped' }), route: null, expect: { state: 'composes' } },
  { name: 'kit-settings-unmergeable: a lane word, so the pin composes', pin: pinLine('live', { record: 'kit-settings-unmergeable' }), route: null, expect: { state: 'composes' } },
  { name: 'a lane word beside a mismatch: the mismatch is a fact of the pin and refuses', pin: pinLine('live', { entries: 'ccrc=builtin,pkg-a=1.0.1', record: 'kit-settings-unmergeable' }),
    route: null, expect: { state: 'refused', word: 'kit-pin-mismatch' } },
  { name: 'ccrc-package-absent: a pin word, so it refuses', pin: pinLine('live', { record: 'ccrc-package-absent' }), route: null, expect: { state: 'refused', word: 'ccrc-package-absent' } },
  { name: 'kit-flags-conflict: a pin word, so it refuses', pin: pinLine('live', { record: 'kit-flags-conflict' }), route: null, expect: { state: 'refused', word: 'kit-flags-conflict' } },
  { name: 'a live pin with blanks around the line: the server trims it, so does ccd', pin: `  ${pinLine('live').trim()}  \n`, route: null, expect: { state: 'composes' } },
];

/** What ccd cannot say alone: the vocabulary file (the launch profiles) is unreadable. The two shapes of the one known difference (review 4511 F2). */
const EXCEPTIONS: Exception[] = [
  { name: 'EXCEPTION (shape 1 of the one known difference): a torn pin under a valid shadow route while the launch profiles file is unreadable (ccd cannot vouch for the route)', pin: 'v=1 torn',
    route: routeOf('shadow', [CCRC, PKG_A]), server: { state: 'shadow' }, ccd: 'rc=1 why=kit-vocab-unavailable' },
  { name: 'EXCEPTION (shape 2 of the one known difference): a well-formed live pin while the launch profiles file is unreadable (ccd cannot check its role; the server says composes)',
    pin: pinLine('live'), route: routeOf('live', [CCRC, PKG_A]), server: { state: 'composes' }, ccd: 'rc=1 why=kit-vocab-unavailable' },
];

/** The same unreadable file, no difference: a well-formed SHADOW pin stays shadow in ccd, as the server reads it, and a move is not refused (review 4511 F2). */
const AGREEING_UNREADABLE: Exception[] = [
  { name: 'a well-formed shadow pin while the launch profiles file is unreadable: both sides say shadow', pin: pinLine('shadow'), route: routeOf('shadow', [CCRC, PKG_A]),
    server: { state: 'shadow' }, ccd: 'rc=0 why=' },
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

  it.each([...EXCEPTIONS, ...AGREEING_UNREADABLE])('$name', (c) => {
    fs.writeFileSync(reg(`${ID}.kitpin`), c.pin);
    h.sh(`_reg_set ${ID} kit '${c.route}'`);
    expect(h.sh(`LAUNCH_PROFILES_JSON="$HOME/no-such-profiles.json"; _kit_launch_ok ${ID} claude-a; echo "rc=$? why=$KIT_WHY"`)).toBe(c.ccd);
    expect(kitPinComposeOf(kitPinViewOf(parseKitPinLine(c.pin) ?? 'malformed', c.route, false))).toEqual(c.server);
    // With the vocabulary readable the two sides agree again: the difference is the unreadable file alone.
    expect(h.sh(`_kit_launch_ok ${ID} claude-a; echo "rc=$? why=$KIT_WHY"`)).toBe('rc=0 why=');
  });

  it('the table holds every answer the rule gives for a pin ccd can read or not (composes, refused, shadow)', () => {
    expect(new Set(CASES.map((c) => c.expect.state))).toEqual(new Set(['composes', 'refused', 'shadow']));
  });

  it('ccd\'s list of record words is KIT_LAUNCH_WORDS, and each word (with its detail where the server wants one) is read alike by both sides', () => {
    expect(h.sh('echo "$KIT_RECORD_WORDS"')).toBe(KIT_LAUNCH_WORDS.join(' '));
    for (const w of KIT_LAUNCH_WORDS) {
      const record = w === 'package-absent' ? 'package-absent:pkg-b' : w;
      const pin = pinLine('live', { record });
      fs.writeFileSync(reg(`${ID}.kitpin`), pin);
      fs.rmSync(reg(`${ID}.kit`), { force: true });
      const server = serverAnswer({ name: w, pin, route: null, expect: { state: 'shadow' } });
      if ((KIT_LANE_WORDS as readonly string[]).includes(w)) {
        expect(server, w).toEqual({ state: 'composes' });
        expect(h.sh(`_kit_launch_ok ${ID} claude-a; echo "rc=$? why=$KIT_WHY"`), w).toBe('rc=0 why=');
      } else {
        expect(server, w).toEqual({ state: 'refused', word: record });
        expect(h.sh(`_kit_launch_ok ${ID} claude-a; echo "rc=$? why=$KIT_WHY"`), w).toBe(`rc=1 why=${record}`);
      }
    }
  });

  it('ccd\'s lane word list line is KIT_LANE_WORDS, and each lane word is a launch word', () => {
    expect(h.sh('echo "$KIT_LANE_WORDS"')).toBe(KIT_LANE_WORDS.join(' '));
    for (const w of KIT_LANE_WORDS) expect(KIT_LAUNCH_WORDS as readonly string[], w).toContain(w);
  });
});

// Kit W4 Task 10 (open choice 4): a gateway service's package is a built-in entry at version `builtin`. `builtin: true` stays `ccrc`'s
// alone on all three readers (`decideKit`, `parseKitEntries`, ccd's `_kit_entries_digest`), so a kit holding `ccrc-linear=builtin`
// hashes to one digest everywhere, and ccd composes no plugin directory for it.
describe('a gateway service package in the kit (ccrc-linear=builtin)', () => {
  const SVC: KitEntry = { name: GATEWAY_SERVICES.linear.package, version: 'builtin', builtin: false };
  const LIST_SVC = `ccrc=builtin,${SVC.name}=builtin,pkg-a=1.0.0`;
  const ENTRIES: KitEntry[] = [CCRC, SVC, PKG_A];

  it('ccd\'s list of service entries is GATEWAY_SERVICES, each at version builtin', () => {
    expect(h.sh('echo "$KIT_SERVICE_ENTRIES"').trim().split(' ').sort()).toEqual(GATEWAY_SERVICE_PACKAGES.map((n) => `${n}=builtin`).sort());
  });

  it('the server\'s reader gives it builtin:false, and ccd\'s digest equals kitDigestOf over the server\'s entries', () => {
    expect(parseKitEntries(LIST_SVC)).toEqual(ENTRIES);
    expect(h.sh(`_kit_entries_digest '${LIST_SVC}'`)).toBe(kitDigestOf(ENTRIES));
    // And a flag on it would change the digest: the parity is a fact of the three readers agreeing, not of the digest ignoring it.
    expect(kitDigestOf([CCRC, { ...SVC, builtin: true }, PKG_A])).not.toBe(kitDigestOf(ENTRIES));
  });

  it('a live pin naming it composes on both sides, and ccd passes no --plugin-dir for it and never reads it as package-absent', () => {
    const entries = LIST_SVC;
    const pin = `v=1 mode=live role=reviewer digest=${kitDigestOf(ENTRIES)} entries=${entries} ccrc=${CCRC_V} at=1796000000 record=ok\n`;
    fs.writeFileSync(reg(`${ID}.kitpin`), pin);
    h.sh(`_reg_set ${ID} kit '${routeOf('live', ENTRIES)}'`);
    expect(serverAnswer({ name: 'svc', pin, route: routeOf('live', ENTRIES), expect: { state: 'composes' } })).toEqual({ state: 'composes' });
    expect(h.sh(`_kit_launch_ok ${ID} claude-a; echo "rc=$? why=$KIT_WHY"`)).toBe('rc=0 why=');
    const flags = h.sh(`_kit_live_compose ${ID} claude-a '' ${CCRC_V} '${entries}'; echo "rc=$?"; echo "$KIT_SPAWN_FLAGS"`);
    expect(flags).toMatch(/^rc=0\n/);
    expect(flags.match(/--plugin-dir/g), 'the ccrc package and pkg-a only').toHaveLength(2);
    expect(flags).not.toContain(SVC.name);
  });

  it('only the exact built-in entry is skipped: the same name at another version is a store package, absent here', () => {
    const out = h.sh(`_kit_live_compose ${ID} claude-a '' ${CCRC_V} 'ccrc=builtin,${SVC.name}=1.0.0'; echo "rc=$? why=$KIT_WHY"`);
    expect(out).toBe(`rc=1 why=package-absent:${SVC.name}`);
  });
});
