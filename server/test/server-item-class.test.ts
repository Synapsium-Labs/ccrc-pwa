// The class of every item the server raises (the ask list, collaboration spec 2026-12-01 §4.3; plan
// `docs/superpowers/plans/2026-12-04-overlord-collab-ask-list.md` Task 5, D-9315). A server item with an action takes its
// verb's row of `SERVER_ITEM_CLASS`; one with no action names its class in its builder; a server raise with neither throws
// (`ledgersStore.ts#checkRaise`). The census at the end reads `server/src` for every raise call, so a new raise site is a red
// suite until this file lists it and says where its class comes from.
import { afterEach, describe, expect, it } from 'vitest';
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { openCoordDb } from '../src/coord/db.js';
import { CoordStore } from '../src/coord/store.js';
import { SERVER_ITEM_CLASS, serverItemClass } from '../src/coord/askClass.js';
import { classOfRaise, itemById, raiseItem, type RaiseItemInput } from '../src/coord/ledgersStore.js';
import { invariantItemOf } from '../src/coord/invariantFindingsStore.js';
import { raiseReadinessItem } from '../src/coord/overlordReadinessStore.js';
import { ownerItemInput, raisedItemInput, sharedKeyItemInput } from '../src/linear/inboundPolicy.js';
import { initiativesItemInput } from '../src/linear/planSyncPolicy.js';
import { mapItemInput, reportItemInput } from '../src/linear/migrationPolicy.js';
import { runQuizLane } from '../src/continuity/quizLane.js';
import { quizLanePortOf, writeQuizStatus } from '../src/continuity/quizStore.js';
import { QUIZ_ITEM_PROGRAMME } from '../src/continuity/quiz.js';
import { READINESS_ITEM_KINDS } from '../../shared/overlord-readiness.js';
import { mkTmp, removeTmpFixtures } from './tmpHelpers.js';

afterEach(() => removeTmpFixtures());

const HERE = path.dirname(fileURLToPath(import.meta.url));
const SERVER = path.resolve(HERE, '..');
const NOW = Date.UTC(2026, 11, 4, 12, 0, 0);
const MON = Date.UTC(2026, 10, 16, 0, 0, 0);
const DAY = 86_400_000;

const store = () => new CoordStore(openCoordDb(path.join(mkTmp('ccrc-server-item-class-'), '.ccrc', 'coord.db')));
const COUNTS = { created: 0, moved: 1, closed: 0, left: 0, skipped: 0 };
const INBOUND = { identifier: 'AAA-1', teamKey: 'AAA', title: 'A fixture issue', body: null };

describe('SERVER_ITEM_CLASS: one row per action verb (D-9315)', () => {
  it('pins each verb\'s class', () => {
    expect(SERVER_ITEM_CLASS).toEqual({
      'end-run': 'O1', 'close-refused': 'O1', 'release-review': 'O1', 'linear-map': 'O1', 'linear-report': 'O1',
      'linear-drift': 'O3', 'linear-initiatives': 'O4', 'linear-owner': 'O5', 'linear-team-workspace': 'O5',
      'untrusted-build': 'O4', 'disk-lane-stall': 'O5', 'temp-cleanup-stop': 'O1', 'end-programme': 'O3', 'lane-arm': 'raiser-states',
    });
  });
  it('no server row is O7 or O8: their proof is the coordinator\'s to write', () => {
    expect(Object.values(SERVER_ITEM_CLASS).filter((c) => c === 'O7' || c === 'O8')).toEqual([]);
  });
  it('serverItemClass answers the row, and null for a switch item, whose raiser states its class', () => {
    expect(serverItemClass({ verb: 'end-run', runId: 3, stuckReason: null })).toBe('O1');
    expect(serverItemClass({ verb: 'linear-drift' } as never)).toBe('O3');
    expect(serverItemClass({ verb: 'lane-arm' } as never)).toBeNull();
  });
});

describe('each exported builder\'s input carries a class to the raise', () => {
  const cases: [string, RaiseItemInput, string][] = [
    ['the invariant finding (no action)', invariantItemOf({ invariant: 'I17', subject: 'timer:1', seq: null, message: 'a fixture message' }), 'O5'],
    ['the inbound scope item (no action)', raisedItemInput(INBOUND, undefined), 'O3'],
    ['the owner item (linear-owner)', ownerItemInput('project-a', []), 'O5'],
    ['the shared key item (linear-team-workspace)', sharedKeyItemInput('AAA', ['project-a']), 'O5'],
    ['the initiatives item (linear-initiatives)', initiativesItemInput('workspace-a'), 'O4'],
    ['the map item (linear-map)', mapItemInput(4, 'AAA', 'lane-a-coord', COUNTS as never), 'O1'],
    ['the report item (linear-report)', reportItemInput(4, 'AAA', COUNTS as never), 'O1'],
  ];
  for (const [name, input, cls] of cases) {
    it(`${name} is ${cls}`, () => { expect(classOfRaise(input)).toBe(cls); });
  }
});

describe('a raise of each actionless builder stores its class', () => {
  it('the invariant finding: O5', () => {
    const s = store();
    const id = raiseItem(s.db, invariantItemOf({ invariant: 'I17', subject: 'timer:1', seq: null, message: 'm' }), NOW, 'ccrc');
    expect(itemById(s.db, id)?.operatorClass).toBe('O5');
  });
  it('the readiness item: O4', () => {
    const s = store();
    const r = raiseReadinessItem(s.db, { item: READINESS_ITEM_KINDS[0]!, key: 'k', text: { title: 'A fixture', why: 'w', how: ['h'] } }, NOW);
    if (!r.ok) throw new Error(r.error);
    expect(itemById(s.db, r.itemId)?.operatorClass).toBe('O4');
  });
  it('the inbound scope item: O3', () => {
    const s = store();
    const id = raiseItem(s.db, raisedItemInput(INBOUND, undefined), NOW, 'ccrc');
    expect(itemById(s.db, id)?.operatorClass).toBe('O3');
  });
  it('the quiz-blocked item: O5', () => {
    const s = store();
    const ok = writeQuizStatus(s.db, {
      week: '2026-W47', act: 'tick', outcome: 'waiting', word: 'no-room', detail: 'every account is at 95%', account: null, at: MON + 3 * DAY,
    }, 'test', MON + 3 * DAY, { mailedKey: null, waitingSince: null, goneMailedKey: null });
    expect(ok).toBe(true);
    expect(runQuizLane(quizLanePortOf(s, true), MON + 4 * DAY, () => {})).toMatchObject({ kind: 'raised' });
    expect(s.itemsFor(QUIZ_ITEM_PROGRAMME, MON + 4 * DAY).open.map((i) => i.operatorClass)).toEqual(['O5']);
  });
});

/** Every file of `server/src` with a raise call, how many calls (and definitions) its text holds, and where each call's class
 *  comes from. Counted with the regex below over the tracked text, comments included, so a moved call changes nothing and a
 *  new one is red until it is listed here. */
const RAISE_SITES: Record<string, { readonly n: number; readonly classFrom: string }> = {
  'src/buildCaptureLane.ts': { n: 1, classFrom: 'untrusted-build (untrustedBuildItemsToRaise)' },
  'src/collectNewClassStopLane.ts': { n: 1, classFrom: 'temp-cleanup-stop: Live lets the cleanup delete roots again (O1)' },
  'src/continuity/generationsLane.ts': { n: 1, classFrom: 'the item for a binding a renewal left behind (raiseStrandedItems) names O5' },
  'src/continuity/quizStore.ts': { n: 1, classFrom: 'the quiz lane port; quizLane.ts#runQuizLane names O5' },
  'src/continuity/renewalActs.ts': { n: 1, classFrom: 'the renewal-degraded item names O5' },
  'src/coord/endRequest.ts': { n: 1, classFrom: 'end-run' },
  'src/coord/invariantFindingsStore.ts': { n: 1, classFrom: 'invariantItemOf names O5' },
  'src/coord/ledgersRoutes.ts': { n: 2, classFrom: 'the item door: the stated class, or unclassed in shadow (askClass.ts#classToStore)' },
  'src/coord/ledgersStore.ts': { n: 2, classFrom: 'the definitions of raiseItem and raiseItemCheckedInTx' },
  'src/coord/overlordReadinessStore.ts': { n: 1, classFrom: 'raiseReadinessItem names O4' },
  'src/coord/overlordStartSteps.ts': { n: 1, classFrom: 'the foreign keep-awake marker names O6 (raiseForeignMarker, moved here by #4219)' },
  'src/coord/planRoutes.ts': { n: 1, classFrom: 'raisedItemInput names O3' },
  'src/coord/programmeLifecycleActs.ts': { n: 1, classFrom: 'end-programme' },
  'src/coord/reviewRelease.ts': { n: 1, classFrom: 'release-review' },
  'src/coord/runCloseRefusals.ts': { n: 1, classFrom: 'close-refused' },
  'src/coord/store.ts': { n: 6, classFrom: 'CoordStore\'s delegates, which pass the input through (the sixth is the start lane\'s raise port; overlordAutoStartStore.ts#autoStartFailedItemInput names O4)' },
  'src/diskLaneStallLane.ts': { n: 1, classFrom: 'disk-lane-stall (diskLaneStallItemOf)' },
  'src/linear/driftPass.ts': { n: 4, classFrom: 'linear-drift (its private raiseItem and its two calls)' },
  'src/linear/inboundLane.ts': { n: 2, classFrom: 'linear-team-workspace (sharedKeyItemInput) and linear-owner (ownerItemInput)' },
  'src/linear/migration.ts': {
    n: 5,
    classFrom: 'linear-map (O1); linear-owner (O5, ownerItemInput and rolloutOwnerItemInput); linear-report (O1, failedReportItemInput and reportItemInput)',
  },
  'src/linear/planSync.ts': { n: 1, classFrom: 'linear-initiatives (initiativesItemInput)' },
  'src/linear/rollout.ts': { n: 1, classFrom: 'rolloutSummaryInput names O8 with the operator reservation in classProof' },
};

describe('the census of raise calls in server/src', () => {
  it('every file that raises is listed, with its count', () => {
    const ls = spawnSync('git', ['ls-files', 'src'], { cwd: SERVER, encoding: 'utf8' });
    expect(ls.status).toBe(0);
    const found: Record<string, number> = {};
    for (const f of ls.stdout.split('\n').filter((x) => x.endsWith('.ts'))) {
      const n = (readFileSync(path.join(SERVER, f), 'utf8').match(/\b(raiseItem|raiseItemWithMail|raiseItemCheckedInTx|raiseItemReached)\(/g) ?? []).length;
      if (n > 0) found[f] = n;
    }
    expect(found).toEqual(Object.fromEntries(Object.entries(RAISE_SITES).map(([f, v]) => [f, v.n])));
  });
});
