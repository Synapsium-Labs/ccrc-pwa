// Collaboration section 3, fix round 1 (review 5129, F4 and F10): the work state as `buildServer` composes it. The unit suites
// inject their own row flag and masker; these cases go through the production wiring in `server.ts`: the card registry's
// `workStateLive` (the Shadow lanes row `work-state` decides whether the card draws the section) and the masker the door is
// handed (`deps.masker`). A real CoordStore and a fixture HOME's registry row; no live HOME is read.
import { afterEach, describe, expect, it } from 'vitest';
import path from 'node:path';
import { mkdirSync } from 'node:fs';
import type { FastifyInstance } from 'fastify';
import { openCoordDb } from '../src/coord/db.js';
import { CoordStore } from '../src/coord/store.js';
import { buildServer } from '../src/server.js';
import { SHAPE_ONLY_MASKER, SecretMasker } from '../src/accounts/mask.js';
import { WORK_STATE_LANE } from '../../shared/lane-arm.js';
import { testDeps } from './helpers.js';
import { ID_GATE_TOKEN, recorder, seedRow } from './idGateFixture.js';
import { mkTmp, removeTmpFixtures } from './tmpHelpers.js';

const ME = 'lane-a-project-a';
const UUID = '11111111-2222-3333-4444-555555555555';
const INC = '0b1c2d3e-4f50-4617-8899-aabbccddeeff';
const TOKEN = ID_GATE_TOKEN;
const HEADERS = { 'x-ccrc-mail-token': TOKEN };
/** The heading the card draws the section under (`card.ts`, `workStateSections`). */
const SECTION = 'Work state, written by you';

let app: FastifyInstance | undefined;
afterEach(async () => {
  if (app) await app.close();
  app = undefined;
  removeTmpFixtures();
});

async function server(masker?: (coord: CoordStore) => SecretMasker): Promise<{ app: FastifyInstance; coord: CoordStore }> {
  const home = mkTmp('ccrc-work-state-wiring-');
  mkdirSync(path.join(home, '.ccrc'), { recursive: true });
  seedRow(home, ME, { uuid: UUID, project: 'project-a', generation: INC });
  const coord = new CoordStore(openCoordDb(path.join(home, '.ccrc', 'coord.db')));
  const base = testDeps(home, recorder().run);
  const a = await buildServer({ ...base, mailToken: TOKEN, coord, ...(masker === undefined ? {} : { masker: masker(coord) }) });
  await a.ready();
  app = a;
  return { app: a, coord };
}

const write = (a: FastifyInstance, body: Record<string, unknown>) =>
  a.inject({ method: 'POST', url: `/api/sessions/${ME}/work-state`, headers: HEADERS, payload: { byId: ME, byUuid: UUID, ...body } });
const cardText = async (a: FastifyInstance): Promise<string> => {
  const res = await a.inject({ method: 'GET', url: `/api/sessions/${ME}/card?byId=${ME}&byUuid=${UUID}&page=1`, headers: HEADERS });
  expect(res.statusCode, res.body).toBe(200);
  return (res.json() as { text: string }).text;
};

describe('the card draws the work state only while the row is Live, through buildServer (F4)', () => {
  it('shadow (the seeded row): a stored state draws no section; Live: the section appears; shadow again: gone', async () => {
    const { app: a, coord } = await server();
    expect(coord.laneArmSetting(WORK_STATE_LANE)).toMatchObject({ kind: 'row', choice: 'shadow' });
    const w = await write(a, { goal: 'ship the wiring case', phase: 'building', reason: 'red first' });
    expect(w.statusCode, w.body).toBe(202);
    const shadow = await cardText(a);
    expect(shadow).not.toContain(SECTION);
    expect(shadow).not.toContain('ship the wiring case');
    coord.setLaneArm(WORK_STATE_LANE, 'live', 1);
    const live = await cardText(a);
    expect(live).toContain(SECTION);
    expect(live).toContain('ship the wiring case');
    coord.setLaneArm(WORK_STATE_LANE, 'shadow', 2);
    expect(await cardText(a)).not.toContain(SECTION);
  });
});

describe('the door masks with the masker buildServer is given (F10)', () => {
  it('a secret only the server\'s masker knows is stored masked in a goal and an artifact label; the shape-only masker would keep it', async () => {
    /** A value the masker learned (`ingestSecret`), in no token shape: 36 bytes, within an artifact label's 60. */
    const SECRET = 'Zq7'.repeat(12);
    expect(SHAPE_ONLY_MASKER.maskText(`use ${SECRET}`), 'only the wired masker knows it').toContain(SECRET);
    const { app: a, coord } = await server((c) => {
      const m = new SecretMasker({ db: c.db, token: () => TOKEN, log: () => {} });
      expect(m.ingestSecret('lane-a', SECRET)).toBe('masked');
      return m;
    });
    const w = await write(a, { goal: `use ${SECRET} for the call`, artifacts: [{ label: SECRET, ref: 'the plan' }] });
    expect(w.statusCode, w.body).toBe(202);
    const stored = JSON.stringify(coord.db.prepare('SELECT goal, artifacts FROM work_state_entries').all());
    expect(stored).toContain('for the call');
    expect(stored).not.toContain(SECRET);
  });
});
