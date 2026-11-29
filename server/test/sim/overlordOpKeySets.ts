// The operation key's deciders, their oracles and mutant sets (Overlord W2, act rows A part two; plan
// `docs/superpowers/plans/2026-11-16-overlord-w2/w2-act-rows.md` Table 3, Task A4 Step 4). The cases are written ONCE here, as
// suite cases over a module: `overlord-op-key.test.ts` runs them against the real module, and `mutation-floors.test.ts` against
// each textual mutant of `server/src/coord/overlordOpKey.ts`.
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { expect } from 'vitest';
import type { MutantSet, SuiteCase } from './mutate.js';
import { OVERLORD_DOORS } from '../../src/coord/overlordDoors.js';
import type { ActAnswer } from '../../../shared/overlordActs.js';
import type { OpKeyRead } from '../../src/coord/overlordOpKey.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..');

export type OpKeyModule = typeof import('../../src/coord/overlordOpKey.js');

const ACT: ActAnswer = { id: 4, kind: 'acknowledge', state: 'done', outcome: null, naturalKey: 'k', targets: [], requestId: null };
const H = 'a'.repeat(64);
const fact = (read: OpKeyRead, door = 'acknowledge', callSha256 = H) => ({ read, door, callSha256 });

/** The act doors, as the derived rule must find them on today's door table: every write whose act kind is not a view. */
export const ACT_DOORS = ['notes-write', 'handover', 'probe-answer', 'link-team', 'acknowledge'] as const;

export function opKeyVerdictCases(m: OpKeyModule): Record<string, SuiteCase> {
  return {
    'row 1: a door that looks no key up goes on to 7a': () => { expect(m.opKeyVerdict('no-act')).toBeNull(); },
    'row 2: no header, or no row under it, goes on to 7a': () => { expect(m.opKeyVerdict(fact({ kind: 'none' }))).toBeNull(); },
    'a malformed key refuses bad-request, naming the shape and never the key': () => {
      expect(m.opKeyVerdict(fact({ kind: 'malformed' }))).toEqual({ kind: 'refuse', word: 'bad-request', detail: 'the operation key is not 32 lowercase hex characters' });
    },
    'row 3: an unread lookup refuses unmeasured with its why': () => {
      expect(m.opKeyVerdict(fact({ kind: 'unmeasured', why: 'table gone' }))).toEqual({ kind: 'refuse', word: 'unmeasured', detail: 'the operation key could not be looked up: table gone' });
    },
    'row 4: a hit with the same door and call hash is the replay of the stored act': () => {
      expect(m.opKeyVerdict(fact({ kind: 'hit', act: ACT, door: 'acknowledge', callSha256: H }))).toEqual({ kind: 'replay', act: ACT });
    },
    'row 5: a hit by another door, or with another call hash, refuses op-key-reused naming the act': () => {
      const reused = { kind: 'refuse', word: 'op-key-reused', detail: 'the operation key already names act 4, made by another door, on another target or with another body' };
      expect(m.opKeyVerdict(fact({ kind: 'hit', act: ACT, door: 'notes-write', callSha256: H }))).toEqual(reused);
      expect(m.opKeyVerdict(fact({ kind: 'hit', act: ACT, door: 'acknowledge', callSha256: 'b'.repeat(64) }))).toEqual(reused);
    },
  };
}

export function opKeyLookedCases(m: OpKeyModule): Record<string, SuiteCase> {
  return {
    'the derived rule finds exactly the act doors on the door table': () => {
      const looked = Object.entries(OVERLORD_DOORS).filter(([, r]) => r.group === 'overlord' && m.opKeyLooked(r as never)).map(([k]) => k).sort();
      expect(looked).toEqual([...ACT_DOORS].sort());
    },
    'a read, a door with no act kind and a write whose act is a view read no-act': () => {
      expect(m.opKeyLooked({ write: false, act: 'acknowledge' })).toBe(false);
      expect(m.opKeyLooked({ write: true, act: null })).toBe(false);
      expect(m.opKeyLooked({ write: true, act: 'read' })).toBe(false);
      expect(m.opKeyLooked({ write: true, act: 'relay' })).toBe(true);
    },
  };
}

export function heldKeyAnswerCases(m: OpKeyModule): Record<string, SuiteCase> {
  return {
    'op-key-taken is the replay of the holder; natural-key-taken refuses act-key-taken naming it': () => {
      expect(m.heldKeyAnswer({ error: 'op-key-taken', holder: ACT })).toEqual({ kind: 'replay', act: ACT });
      expect(m.heldKeyAnswer({ error: 'natural-key-taken', holder: ACT })).toEqual({ kind: 'refuse', word: 'act-key-taken', detail: 'act 4 already holds this act\'s natural key' });
    },
  };
}

export function opCallSha256Cases(m: OpKeyModule): Record<string, SuiteCase> {
  const body = { byId: 'lane-a-overlord', byUuid: 'u-1', note: 'x' };
  return {
    'the hash binds the door, the path parameters and the body, and not their key order': () => {
      const h = m.opCallSha256('acknowledge', { id: '7' }, body);
      expect(h).toMatch(/^[0-9a-f]{64}$/);
      expect(m.opCallSha256('acknowledge', { id: '7' }, { note: 'x', byUuid: 'u-1', byId: 'lane-a-overlord' })).toBe(h);
      expect(m.opCallSha256('notes-write', { id: '7' }, body)).not.toBe(h);
      expect(m.opCallSha256('acknowledge', { id: '8' }, body)).not.toBe(h);
      expect(m.opCallSha256('acknowledge', { id: '7' }, { ...body, note: 'y' })).not.toBe(h);
    },
    'no body and no parameters hash as null and an empty object, apart from an empty body': () => {
      expect(m.opCallSha256('acknowledge', undefined, undefined)).toBe(m.opCallSha256('acknowledge', {}, null));
      expect(m.opCallSha256('acknowledge', {}, null)).not.toBe(m.opCallSha256('acknowledge', {}, {}));
    },
    'a router\'s parameters object (not a plain object) hashes as its own entries': () => {
      class Params { id = '7'; }
      expect(m.opCallSha256('acknowledge', new Params(), body)).toBe(m.opCallSha256('acknowledge', { id: '7' }, body));
    },
    'a call outside the encoder\'s domain is null, never a hash': () => {
      expect(m.opCallSha256('acknowledge', { id: '7' }, { n: 2 ** 60 })).toBeNull();
    },
  };
}

const VERDICT_MUTANTS = [
  { id: 'K1 a hit always replays (no comparison)', old: '  if (r.door === f.door && r.callSha256 === f.callSha256) return', new: '  if (true) return' },
  { id: 'K2 the door not compared', old: 'r.door === f.door && r.callSha256 === f.callSha256', new: 'r.callSha256 === f.callSha256' },
  { id: 'K3 the call hash not compared', old: 'r.door === f.door && r.callSha256 === f.callSha256', new: 'r.door === f.door' },
  { id: 'K4 an unread lookup goes on (fails open)', old: "  if (r.kind === 'unmeasured') return { kind: 'refuse', word: 'unmeasured',", new: "  if (r.kind === 'unmeasured') return null; if (false) return { kind: 'refuse', word: 'unmeasured'," },
  { id: 'K5 a malformed key goes on', old: "  if (r.kind === 'malformed') return { kind: 'refuse', word: 'bad-request',", new: "  if (r.kind === 'malformed') return null; if (false) return { kind: 'refuse', word: 'bad-request'," },
  { id: 'K6 no row refuses', old: "  if (r.kind === 'none') return null;\n", new: "  if (r.kind === 'none') return { kind: 'refuse', word: 'unmeasured', detail: 'x' };\n" },
  { id: 'K7 a no-act door looks its key up', old: "  if (f === 'no-act') return null;\n", new: "  if (f === 'no-act') return { kind: 'refuse', word: 'unmeasured', detail: 'x' };\n" },
] as const;
const LOOKED_MUTANTS = [
  { id: 'D1 every write looks its key up', old: "door.write && door.act !== null && OVERLORD_ACT_KINDS[door.act].verbClass !== 'view'", new: 'door.write' },
  { id: 'D2 a read door looks its key up', old: "door.write && door.act !== null && OVERLORD_ACT_KINDS[door.act].verbClass !== 'view'", new: "door.act !== null && OVERLORD_ACT_KINDS[door.act].verbClass !== 'view'" },
  { id: 'D3 a view act looks its key up', old: "OVERLORD_ACT_KINDS[door.act].verbClass !== 'view'", new: 'true' },
] as const;
const HELD_MUTANTS = [
  { id: 'H1 natural-key-taken replays too', old: "  if (w.error === 'op-key-taken') return", new: '  if (true) return' },
  { id: 'H2 op-key-taken refuses', old: "  if (w.error === 'op-key-taken') return", new: '  if (false) return' },
] as const;
const HASH_MUTANTS = [
  { id: 'S1 the hash without the path parameters', old: 'door, params: plain, body:', new: 'door, params: {}, body:' },
  { id: 'S5 the router\'s parameters object hashed as it is (refused)', old: 'door, params: plain, body:', new: 'door, params: params ?? {}, body:' },
  { id: 'S2 the hash without the door', old: 'rfc8785Json({ door, params:', new: "rfc8785Json({ door: 'x', params:" },
  { id: 'S3 the hash without the body', old: "body: body === undefined ? null : body }", new: 'body: null }' },
  { id: 'S4 a call outside the domain hashes as something', old: '  } catch {\n    return null;\n  }', new: "  } catch {\n    return 'f'.repeat(64);\n  }" },
] as const;

const modulePath = path.join(ROOT, 'server/src/coord/overlordOpKey.ts');

/** This piece's sets, keyed as `mutation-floors.json` keys them (`<file>#<decider>`). */
export const OP_KEY_MUTANT_SETS: Record<string, MutantSet<never>> = {
  'server/src/coord/overlordOpKey.ts#opKeyVerdict': { modulePath, mutants: VERDICT_MUTANTS, suite: opKeyVerdictCases } as MutantSet<never>,
  'server/src/coord/overlordOpKey.ts#opKeyLooked': { modulePath, mutants: LOOKED_MUTANTS, suite: opKeyLookedCases } as MutantSet<never>,
  'server/src/coord/overlordOpKey.ts#heldKeyAnswer': { modulePath, mutants: HELD_MUTANTS, suite: heldKeyAnswerCases } as MutantSet<never>,
  'server/src/coord/overlordOpKey.ts#opCallSha256': { modulePath, mutants: HASH_MUTANTS, suite: opCallSha256Cases } as MutantSet<never>,
};
