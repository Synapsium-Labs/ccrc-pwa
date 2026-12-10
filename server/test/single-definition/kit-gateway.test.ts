// Kit W4 fix round 1 (review 4650 A2, m8): the credential gateway's grammars have one owner each. The kit's entry list
// (`name=version,…`) is read by `shared/kit.ts#parseKitEntries`, which the pin's route reader and the hand run's launch record
// both call; the hand run's launch id and the gateway body's identity pair are `shared/gateway.ts`'s, imported by the verdict
// and the reads. A second copy is how the hand record and the pin would come to read one kit two ways.
//
// The identity shape is also spelled by older lanes (the Linear proxy, its journal and policy point, continuity, linking, coord):
// those predate the gateway and are outside this wave. What is held here is that the kit's own code does not add another, and
// that the gateway's copy stays equal to the Linear proxy's, whose bound it states it shares.
import { afterAll, describe, it, expect } from 'vitest';
import { readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { GATEWAY_IDENTITY_RE } from '../../../shared/gateway.js';
import { mkTmp, removeTmpFixtures } from '../tmpHelpers.js';
import { ALL, ccrcRoot, rel } from './helpers.js';

const HAND_ID_TEXT = 'hand-[0-9a-f]{12}';
/** The entry loop's own step, the strictly-ascending name check: a copy of the loop carries it. */
const ENTRY_LOOP_TEXT = 'prev.name < name';
const IDENTITY_TEXT = '[A-Za-z0-9_-]{1,128}';

const holdersOf = (needle: string, files: readonly string[] = ALL): string[] =>
  files.filter((f) => readFileSync(f, 'utf8').includes(needle)).map(rel);
const kitCode = (): string[] => ALL.filter((f) => rel(f).startsWith('server/src/kit/') || rel(f).startsWith('shared/'));

afterAll(removeTmpFixtures);

describe('Kit W4 — the gateway grammars, one owner each', () => {
  it('the hand run launch id grammar is written in exactly one source file, shared/gateway.ts', () => {
    expect(holdersOf(HAND_ID_TEXT)).toEqual(['shared/gateway.ts']);
  });

  it('the kit entry loop is written in exactly one source file, shared/kit.ts', () => {
    expect(holdersOf(ENTRY_LOOP_TEXT)).toEqual(['shared/kit.ts']);
  });

  it('no kit or shared source but shared/gateway.ts spells the identity shape', () => {
    expect(holdersOf(IDENTITY_TEXT, kitCode())).toEqual(['shared/gateway.ts']);
  });

  it("the gateway's identity shape is the Linear proxy's, character for character", () => {
    const proxy = readFileSync(path.join(ccrcRoot, 'server', 'src', 'linear', 'proxyRoutes.ts'), 'utf8');
    const m = /const IDENTITY_RE = \/(.+)\/;/.exec(proxy);
    expect(m, 'the Linear proxy names its identity grammar IDENTITY_RE').not.toBeNull();
    expect(GATEWAY_IDENTITY_RE.source).toBe(m![1]);
  });

  it('the hand run launch id class is written in exactly one source file in either spelling of its class (review 4657 m-f)', () => {
    const HAND_ID_SPELLINGS = /hand-\[(?:0-9a-f|a-f0-9)\]\{12\}/;
    expect(ALL.filter((f) => HAND_ID_SPELLINGS.test(readFileSync(f, 'utf8'))).map(rel)).toEqual(['shared/gateway.ts']);
  });

  it('CONTROL: the holder scan finds a copy planted in a real file, in each of the three grammars, and none in a clean one', () => {
    const dir = mkTmp('ccrc-kit-gateway-control-');
    const planted = path.join(dir, 'planted.ts');
    const clean = path.join(dir, 'clean.ts');
    writeFileSync(planted, `const X = /^${HAND_ID_TEXT}$/; if (prev !== undefined && !(${ENTRY_LOOP_TEXT})) {} /^${IDENTITY_TEXT}$/\n`);
    writeFileSync(clean, 'export const x = 1;\n');
    for (const needle of [HAND_ID_TEXT, ENTRY_LOOP_TEXT, IDENTITY_TEXT]) {
      expect(holdersOf(needle, [planted, clean]).length, needle).toBe(1);
      expect(holdersOf(needle, [clean])).toEqual([]);
    }
  });
});
