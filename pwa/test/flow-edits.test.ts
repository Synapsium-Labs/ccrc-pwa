// The Flows editor's edits (flows design 2026-11-19 §9): each keeps a publishable flow publishable, or says why not.
import { describe, expect, it } from 'vitest';
import { skeletonFlowDoc, validateFlow, type FlowDoc } from '../../shared/flows';
import {
  GRID, addOutcome, addStepAfter, flowFileName, freshId, moveBlock, outlineOrder, removeOutcome, removeStep, roleOptionsFor,
  setBlock, setTarget, targetOf,
} from '../src/flows/flowEdits';

const sk = (): FlowDoc => skeletonFlowDoc('x');

describe('flow edits', () => {
  it('outlineOrder walks from the start, following outcomes, and keeps an unreachable block last', () => {
    const d = sk();
    d.blocks.push({ id: 'lost', kind: 'instruction', title: 'Lost', role: 'worker', outcomes: ['done'], at: { x: 0, y: 0 } });
    expect(outlineOrder(d).map((b) => b.id)).toEqual(['open-wave', 'dispatch', 'verify', 'review', 'close-wave', 'end', 'lost']);
  });

  it('a step added after dispatch takes its arrow and leads on, and the flow stays publishable', () => {
    const r = addStepAfter(sk(), 'dispatch')!;
    expect(targetOf(r.doc, 'dispatch', 'dispatched')).toBe(r.id);
    expect(targetOf(r.doc, r.id, 'done')).toBe('verify');
    expect(validateFlow(r.doc)).toEqual([]);
  });

  it('nothing is added after the end', () => {
    expect(addStepAfter(sk(), 'end')).toBeNull();
  });

  it('removing that step reconnects the arrow into it', () => {
    const r = addStepAfter(sk(), 'dispatch')!;
    const back = removeStep(r.doc, r.id);
    expect(targetOf(back, 'dispatch', 'dispatched')).toBe('verify');
    expect(validateFlow(back)).toEqual([]);
  });

  it('a protocol block is never edited, removed or given outcomes', () => {
    const d = sk();
    expect(setBlock(d, 'dispatch', { title: 'Skip it', prompt: 'x' })).toEqual(d);
    expect(removeStep(d, 'dispatch')).toEqual(d);
    expect(addOutcome(d, 'dispatch', 'skip')).toEqual(d);
    expect(removeOutcome(d, 'review', 'findings')).toEqual(d);
  });

  it('an approval gate is the operator\'s, and leaving the gate kind drops its check', () => {
    const r = addStepAfter(sk(), 'dispatch')!;
    const gate = setBlock(r.doc, r.id, { kind: 'gate' });
    expect(gate.blocks.find((b) => b.id === r.id)).toMatchObject({ kind: 'gate', gate: { kind: 'approval' }, role: 'operator' });
    const back = setBlock(gate, r.id, { kind: 'instruction' });
    expect(back.blocks.find((b) => b.id === r.id)?.gate).toBeUndefined();
  });

  it('a block that stops being an approval gate stops being the operator\'s (review 4445 F9), and still publishes', () => {
    const r = addStepAfter(sk(), 'dispatch')!;
    const gate = setBlock(r.doc, r.id, { kind: 'gate' });
    for (const next of [setBlock(gate, r.id, { kind: 'instruction' }), setBlock(gate, r.id, { gate: { kind: 'attested' } })]) {
      expect(next.blocks.find((b) => b.id === r.id)?.role).toBe('coordinator');
      expect(validateFlow(next)).toEqual([]);
    }
  });

  it('the Role select offers the operator only on an approval gate, and every role it offers stays as chosen (wave 7 review)', () => {
    const r = addStepAfter(sk(), 'dispatch')!;
    const gate = setBlock(r.doc, r.id, { kind: 'gate' });
    const shapes = [r.doc, gate, setBlock(gate, r.id, { gate: { kind: 'attested' } }), setBlock(r.doc, r.id, { kind: 'skill' })];
    expect(shapes.map((d) => roleOptionsFor(d.blocks.find((b) => b.id === r.id)!))).toEqual([
      ['coordinator', 'worker', 'reviewer'], ['operator'], ['coordinator', 'worker', 'reviewer'], ['coordinator', 'worker', 'reviewer'],
    ]);
    // No option is a silent change: setting any offered role keeps it.
    for (const d of shapes) {
      const b = d.blocks.find((x) => x.id === r.id)!;
      for (const role of roleOptionsFor(b)) expect(setBlock(d, r.id, { role }).blocks.find((x) => x.id === r.id)?.role).toBe(role);
    }
  });

  it('a block that becomes a gate drops its prompt (F12), so nothing hidden is published', () => {
    const r = addStepAfter(sk(), 'dispatch')!;
    const said = setBlock(r.doc, r.id, { prompt: 'do the thing' });
    expect(said.blocks.find((b) => b.id === r.id)?.prompt).toBe('do the thing');
    const gate = setBlock(said, r.id, { kind: 'gate' });
    expect(gate.blocks.find((b) => b.id === r.id)?.prompt).toBeUndefined();
    expect(validateFlow(gate)).toEqual([]);
  });

  it('an outcome added leads nowhere until pointed, and the validator says so', () => {
    const r = addStepAfter(sk(), 'dispatch')!;
    const more = addOutcome(r.doc, r.id, 'blocked');
    expect(validateFlow(more).some((p) => p.rule === 2)).toBe(true);
    expect(validateFlow(setTarget(more, r.id, 'blocked', 'verify'))).toEqual([]);
  });

  it('fresh ids never collide', () => {
    const r = addStepAfter(sk(), 'dispatch')!;
    expect(freshId(r.doc, 'New step')).toBe('new-step-2');
    expect(freshId(sk(), '!!!')).toBe('step');
  });

  it('a shared file is named from its title and version', () => {
    expect(flowFileName('My Flow: v2!', 3)).toBe('my-flow-v2-v3.flow.json');
    expect(flowFileName('!!!', 1)).toBe('flow-v1.flow.json');
  });
});

describe('moving a step on the canvas (wave 5a)', () => {
  it('snaps to the grid, never goes off the top or left, and leaves the original alone', () => {
    const doc = skeletonFlowDoc('x');
    const id = doc.blocks[0]!.id;
    const before = { ...doc.blocks[0]!.at };
    const moved = moveBlock(doc, id, { x: 21, y: -30 });
    expect(moved.blocks[0]!.at).toEqual({ x: 24, y: 0 });
    expect(moveBlock(doc, id, { x: -50, y: 13 }).blocks[0]!.at).toEqual({ x: 0, y: 16 });
    expect(doc.blocks[0]!.at, 'the edit returns a new doc and never writes the old one').toEqual(before);
    expect(GRID).toBe(8);
  });
  it('a move to an unknown id changes nothing', () => {
    const doc = skeletonFlowDoc('x');
    expect(moveBlock(doc, 'nope', { x: 8, y: 8 })).toBe(doc);
  });
  it('a locked step is placed, never edited: only its place changes, and the flow still keeps every rule', () => {
    const doc = skeletonFlowDoc('x');
    const locked = doc.blocks.find((b) => b.kind === 'protocol')!;
    const moved = moveBlock(doc, locked.id, { x: 400, y: 320 });
    const after = moved.blocks.find((b) => b.id === locked.id)!;
    expect(after).toEqual({ ...locked, at: { x: 400, y: 320 } });
    expect(moved.edges).toBe(doc.edges);
    expect(validateFlow(moved)).toEqual([]);
  });
});
