// The start lane's boot step over one real coord db and one real authority journal (auto-start PR 1, Task 9; spec §3.2.1, C84):
// the three starts of `index.ts`'s boot step (the lane build, a build without the lane, the lane build again), and a static
// pin of the boot step's place in `index.ts`. The verdict's unit cases are in `overlord-autostart-boot.test.ts`.
import { describe, it, expect, afterAll } from 'vitest';
import path from 'node:path';
import { mkdirSync } from 'node:fs';
import { parsedFile } from './scan/symbols.js';
import { openCoordDb } from '../src/coord/db.js';
import { OverlordAuthorityJournal, overlordAuthorityFileAt } from '../src/coord/overlordAuthorityJournal.js';
import { OverlordAuthorityGuard } from '../src/coord/overlordAuthorityGuard.js';
import { consentRead, setConsent } from '../src/coord/overlordConsentStore.js';
import { recordLaneBoot } from '../src/coord/overlordAutoStartStore.js';
import { recordResponseBoot } from '../src/coord/responsesStore.js';
import type { ConsentValues, ConsentWrite } from '../src/coord/overlordConsent.js';
import { attributionIdentity } from '../src/auth/attributionIdentity.js';
import { gateActorOf } from '../src/accounts/audit.js';
import { fakeTime } from './fakeTime.js';
import { mkTmp, removeTmpFixtures } from './tmpHelpers.js';

afterAll(() => removeTmpFixtures());

const NOW = 1_800_000_000_000;
const VALUES: ConsentValues = { opKey: 'op-consent-1', model: 'opus', accountPools: { pools: ['pool-a'], untagged: false }, lanes: ['anchor-slot'] };
const ON: ConsentWrite = { act: 'write', state: 'on', values: VALUES };
const ON_AGAIN: ConsentWrite = { act: 'write', state: 'on', values: { ...VALUES, opKey: 'op-consent-2' } };
const OPERATOR = attributionIdentity({
  attribute: async () => ({ ok: true }), incarnation: async () => ({ kind: 'unmeasured', reason: 'absent' }),
  consent: () => ({ read: { word: 'on', values: VALUES, tryAgainAt: null }, authority: { kind: 'coherent' } }),
}).operator(gateActorOf('operator-a', '0123456789abcdef'));

function fixture() {
  const dir = path.join(mkTmp('ccrc-autostart-boot-'), '.ccrc');
  mkdirSync(dir, { recursive: true });
  const db = openCoordDb(path.join(dir, 'coord.db'));
  let journal!: OverlordAuthorityJournal;
  const guard = new OverlordAuthorityGuard({ healTornTail: () => journal.healTornTail(db), measure: () => journal.measure(db) });
  journal = new OverlordAuthorityJournal(overlordAuthorityFileAt(dir), { clock: fakeTime({ wallMs: NOW }).ports.clock }, guard);
  guard.bootVerdict(journal.measure(db));
  let at = NOW;
  /** A boot of a build with the lane: the response boot, then the lane's boot step, as `index.ts` runs them. */
  const laneBoot = (): string[] => {
    const rb = recordResponseBoot(db, 'sha-lane', ++at);
    expect(rb.ok).toBe(true);
    return recordLaneBoot(db, rb.ok ? rb.epoch : 'unwritten', ++at);
  };
  /** A boot of a build without the lane: only the response boot. */
  const foreignBoot = (): void => { expect(recordResponseBoot(db, 'sha-old', ++at).ok).toBe(true); };
  return { db, journal, laneBoot, foreignBoot };
}

describe('the start lane\'s boot step over a real db and journal', () => {
  it('a boot of a build without the lane between two lane boots holds the consent; a new confirm reads on', () => {
    const { db, journal, laneBoot, foreignBoot } = fixture();
    expect(setConsent(db, journal, { write: ON, actor: OPERATOR, at: NOW })).toMatchObject({ ok: true, journalled: true });
    expect(consentRead(db)).toMatchObject({ word: 'on' });

    expect(laneBoot()).toEqual([]);
    expect(consentRead(db)).toMatchObject({ word: 'on' });

    foreignBoot();
    expect(laneBoot()).toEqual(expect.any(Array));
    expect(consentRead(db)).toMatchObject({ word: 'unconfirmed', why: 'held' });

    expect(setConsent(db, journal, { write: ON_AGAIN, actor: OPERATOR, at: NOW + 100 })).toMatchObject({ ok: true });
    expect(consentRead(db)).toMatchObject({ word: 'on', values: { opKey: 'op-consent-2' } });
    expect(journal.measure(db)).toEqual({ kind: 'coherent' });
  });

  it('two consecutive lane boots hold nothing', () => {
    const { db, journal, laneBoot } = fixture();
    setConsent(db, journal, { write: ON, actor: OPERATOR, at: NOW });
    laneBoot();
    laneBoot();
    laneBoot();
    expect(consentRead(db)).toMatchObject({ word: 'on' });
    expect(db.prepare('SELECT heldOpKey FROM overlord_autostart').get()).toEqual({ heldOpKey: null });
  });
});

// Over the parsed calls and bindings (`scan/symbols.ts`), never a text pin (the ARCH-06 ratchet). The watcher is found by its
// binding's name and class, since this file builds none (the watcher-quiet census reads builders by their constructor call).
describe('index.ts places the lane\'s boot step (a parse census)', () => {
  const p = parsedFile('server/src/index.ts');
  it('calls recordLaneBoot once, after recordResponseBoot and before the watcher (which builds the responses lane)', () => {
    const calls = (name: string): number[] => p.calls.filter((c) => c.name === name).map((c) => c.start);
    const response = calls('recordResponseBoot');
    const lane = calls('recordLaneBoot');
    const watcher = p.bindings.filter((b) => b.name === 'watcher' && /\bFleetWatcher\b/.test(b.init)).map((b) => b.start);
    expect([response.length, lane.length, watcher.length]).toEqual([1, 1, 1]);
    expect(lane[0]!).toBeGreaterThan(response[0]!);
    expect(watcher[0]!).toBeGreaterThan(lane[0]!);
  });
});
