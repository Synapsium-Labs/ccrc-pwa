// The Overlord gate order's deciders (Overlord W1, gates B, plan w1-gates.md Task 4): `callerStandingOf`, `fenceVerdict`,
// `counterVerdict` and `overlordGate`. The cases live once in `sim/gateSets.ts`, as the identity vocabulary's do, so the
// every-run mutation floor (`sim/mutation-floors.test.ts`) runs the same cases against each mutant of the module.
import { describe, it, expect } from 'vitest';
import * as gate from '../src/coord/overlordGate.js';
import { OVERLORD_DOORS, doorRow } from '../src/coord/overlordDoors.js';
import {
  callerStandingCases, fenceVerdictCases, counterVerdictCases, overlordGateCases, GATE_DOOR_KEYS, passFacts, isStart,
} from './sim/gateSets.js';

describe('callerStandingOf and incarnationNeeded (step 1)', () => {
  for (const [name, fn] of Object.entries(callerStandingCases(gate))) it(name, fn);
});
describe('fenceVerdict (steps 5 and 7)', () => {
  for (const [name, fn] of Object.entries(fenceVerdictCases(gate))) it(name, fn);
});
describe('counterVerdict', () => {
  for (const [name, fn] of Object.entries(counterVerdictCases(gate))) it(name, fn);
});
describe('overlordGate (the order)', () => {
  for (const [name, fn] of Object.entries(overlordGateCases(gate))) it(name, fn);
});
describe('the door table the gate reads', () => {
  // The W1 inbox piece's three doors are of class `other` too (every step runs), and its two reads are fenced, as the card's
  // recording page is (the inbox plan's question 15).
  // The history door (W1 PR B1) is a fenced read of class `other` too.
  // Board B2 (slug history-and-board-reads-attributed-not-proven): the history door is no longer fenced, and the board joins as an unfenced read of class `other`. The title
  // names every row the `notStart` set holds (review 3978 F5: it had left out the sequence and the three timer doors).
  it('every Overlord row but the team link (D-8809), the inbox piece\'s three, the history door, the sequence and board reads, the five reader doors, the name pool\'s two, the research ask door and the three timer doors is a start door today, and the fenced reads are the card recording page, the inbox\'s two and the name pool read', () => {
    expect(GATE_DOOR_KEYS.length).toBeGreaterThan(0);
    // The Overlord's timers (W1): the three timer doors are of class `other` too, and name no act kind. So are the five reader
    // doors (W2r PR 1, C94), unfenced views as the board, the name pool's two (delegated rulings PR 13), fenced as the
    // inbox's reads, and the research ask door (W2r PR 3, C95), fenced, which reads its operation key itself.
    const notStart = new Set(['link-team', 'inbox', 'messages', 'acknowledge', 'history', 'sequence', 'board', 'docs', 'item', 'programme-story',
      'landing', 'feed', 'name-pool-read', 'name-pool', 'research', 'timer-set', 'timer-list', 'timer-cancel']);
    for (const k of GATE_DOOR_KEYS) expect(isStart(OVERLORD_DOORS[k] as never), k).toBe(!notStart.has(k));
    const reads = GATE_DOOR_KEYS.filter((k) => { const r = doorRow(k) as { write: boolean; act: string }; return r.write && r.act === 'read'; });
    expect(reads).toEqual(['card-record', 'inbox', 'messages', 'name-pool-read']);
  });
  // Board B2 (slug history-and-board-reads-attributed-not-proven, the coordinator's point 6): a reader's call never passes a fenced row directly. It carries no act key (the read tool
  // runs unfenced), and its hook report is a reader-scope witness; each alone refuses at every fenced read row.
  it('a call with no act key, or with only a reader-scope witness, refuses at every fenced read row', () => {
    const fenced = GATE_DOOR_KEYS.filter((k) => { const r = doorRow(k) as { group: string; write: boolean; act: string }; return r.group === 'overlord' && r.write && r.act === 'read'; });
    expect(fenced.length).toBeGreaterThan(0);
    for (const k of fenced) {
      const door = doorRow(k) as never;
      const pass = passFacts(door) as unknown as { fence: { facts: unknown } };
      const noKey = gate.overlordGate(passFacts(door, { fence: { presented: { generation: null, counter: null, key: false }, facts: pass.fence.facts } }));
      expect(noKey, `${k}: no act key`).toMatchObject({ kind: 'refuse', word: 'stale-generation' });
      const readerWitness = gate.overlordGate(passFacts(door, { witness: { kind: 'unwitnessed', why: 'reader-scope' } }));
      expect(readerWitness, `${k}: a reader's witness`).toMatchObject({ kind: 'refuse', word: 'unwitnessed' });
    }
  });
  // Overlord W2 act journal A (question 12, review 4247 S4): step 3's refusal detail names the journal that fenced the guard,
  // the authority journal by absence.
  it('step 3\'s refusal detail names the journal: the act journal, or the authority journal when none is named', () => {
    const door = doorRow('inbox') as never;
    const detail = (authority: unknown): unknown => {
      const v = gate.overlordGate(passFacts(door, { authority }));
      return [v.kind, (v as { word?: string }).word, (v as { step?: string }).step, (v as { detail?: string }).detail];
    };
    expect(detail({ kind: 'rolled-back', cause: 'behind', journal: 'acts' })).toEqual(['refuse', 'authority-rolled-back', '3', 'the act journal rolled back: behind']);
    expect(detail({ kind: 'rolled-back', cause: 'behind' })).toEqual(['refuse', 'authority-rolled-back', '3', 'the authority journal rolled back: behind']);
    expect(detail({ kind: 'unmeasured', why: 'journal', journal: 'acts' })).toEqual(['refuse', 'authority-rolled-back', '3', 'the act journal reads unmeasured: journal']);
    expect(detail({ kind: 'unmeasured', why: 'rows' })).toEqual(['refuse', 'authority-rolled-back', '3', 'the authority journal reads unmeasured: rows']);
  });
  it('a passing fact set passes at every row', () => {
    for (const k of GATE_DOOR_KEYS) expect(gate.overlordGate(passFacts(doorRow(k) as never)), k).toEqual({ kind: 'pass' });
  });
  it('D-8809: the team link runs every step, and below full it is refused rung-below at step 10', () => {
    const door = doorRow('link-team') as never;
    for (const rung of ['chat', 'advise']) {
      const v = gate.overlordGate(passFacts(door, { ladder: { kind: 'read', rung: { rung, operatorRung: 'full', binding: [], readBy: [] } } }));
      expect([v.kind, (v as { word?: string }).word, (v as { step?: string }).step], rung).toEqual(['refuse', 'rung-below', '10']);
    }
    expect(gate.overlordGate(passFacts(door, { card: 'none' }))).toMatchObject({ kind: 'refuse', word: 'card-unread', step: '8' });
    expect(gate.overlordGate(passFacts(door, { standing: { kind: 'other' } }))).toMatchObject({ kind: 'refuse', word: 'not-the-overlord', step: '1' });
  });
});
