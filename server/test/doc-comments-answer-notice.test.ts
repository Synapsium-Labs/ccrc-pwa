// The answer's one notice (spec 2026-11-30-docs-section-comments-design.md §7, Figure 2's push; plan SC3.3): after the answer's
// transaction writes the FIRST answer, the door raises one operator notice through the notice funnel, in mode `push`, holding
// the comment's id and its programme and no word of the comment, the label, the path or the answer. A replayed answer writes
// nothing and raises nothing, and a refused one raises nothing; no dedupe key is set, because the transaction is what stops a
// second notice. Over the bare rig (`docCommentsCoordRig.ts`). Fixtures: `project-a`, `programme-a`, `lane-a` only.
import { afterEach, describe, expect, it } from 'vitest';
import { LABEL, TEXT, caller, closeCoordRigs, coordRig, seedComment, specOf, tokenHeaders, type CoordRig } from './docCommentsCoordRig.js';

afterEach(closeCoordRigs);

const answer = (r: CoordRig, id: number, text: string) =>
  r.app.inject({ method: 'POST', url: `/api/doc-comments/${id}/answer`, headers: tokenHeaders, payload: { ...caller(), text } });

describe('the answer notice: one push for a first answer, none for a replay or a refusal', () => {
  it('a first answer raises one push notice holding the id and the programme, and no words', async () => {
    const r = await coordRig();
    const id = seedComment(r.coord, 'programme-a', 1);
    const words = 'The binding means the session that leads.';
    expect((await answer(r, id, words)).statusCode).toBe(200);
    expect(r.notices).toEqual([{ mode: 'push', event: {
      kind: 'coord', sessionId: '', runId: null, title: `Comment ${id} answered`, body: `A coordinator answered comment ${id} (programme-a)`,
    } }]);
    const raised = JSON.stringify(r.notices);
    for (const w of [TEXT, LABEL, words, specOf('programme-a')]) expect(raised).not.toContain(w);
  });

  it('the same answer again (a replay) writes nothing and raises nothing', async () => {
    const r = await coordRig();
    const id = seedComment(r.coord, 'programme-a', 1);
    await answer(r, id, 'Yes.');
    const replay = await answer(r, id, 'Yes.');
    expect(replay.json()).toMatchObject({ ok: true, replay: true });
    expect(r.notices).toHaveLength(1);
  });

  it('another answer (already-answered), a refused caller and a too-long answer raise nothing', async () => {
    const r = await coordRig();
    const id = seedComment(r.coord, 'programme-a', 1);
    await answer(r, id, 'Yes.');
    expect((await answer(r, id, 'No.')).json()).toMatchObject({ ok: false, error: 'already-answered' });
    expect((await answer(r, id, 'x'.repeat(2001))).json()).toMatchObject({ ok: false, error: 'too-long' });
    r.world.attribution = { ok: false, error: 'unknown-sender', detail: 'no registry row' };
    expect((await answer(r, seedComment(r.coord, 'programme-a', 2), 'Yes.')).json()).toMatchObject({ ok: false, error: 'unknown-sender' });
    expect(r.notices).toHaveLength(1);
  });
});
