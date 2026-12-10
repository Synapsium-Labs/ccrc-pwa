// The entrustment vocabulary, L0 `shared/entrust.ts` (delegated rulings spec 2026-12-02 section 2.2 to 2.7; plan
// `docs/superpowers/plans/2026-12-06-dr-vocabulary-cell.md` Task 2). The cases live in `sim/entrustSets.ts`, which
// `mutation-floors.test.ts` also runs against each textual mutant (ENT-V-1 to ENT-V-14).
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import * as m from '../../shared/entrust.js';
import {
  entrustMovesCases, entrustReadersCases, entrustReasonCases, entrustRungCases, entrustableCases,
} from './sim/entrustSets.js';

const SOURCE = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../shared/entrust.ts');

describe('the states, their moves and their deadlines (Figure 1, Table 2g)', () => {
  for (const [name, fn] of Object.entries(entrustMovesCases(m))) it(name, fn);
});
describe('the return reasons (Table 2h) and the cell\'s own', () => {
  for (const [name, fn] of Object.entries(entrustReasonCases(m))) it(name, fn);
});
describe('the rung reason', () => {
  for (const [name, fn] of Object.entries(entrustRungCases(m))) it(name, fn);
});
describe('the readers and the exemption', () => {
  for (const [name, fn] of Object.entries(entrustReadersCases(m))) it(name, fn);
});
describe('the entrustable predicate (Tables 2b and 2f)', () => {
  for (const [name, fn] of Object.entries(entrustableCases(m))) it(name, fn);
});

describe('the ring', () => {
  it('shared/entrust.ts imports no node: module, and only sibling shared files', () => {
    const imports = readFileSync(SOURCE, 'utf8').split('\n').filter((l) => !/^\s*(\/\/|\*)/.test(l) && /\bfrom\s+['"]/.test(l));
    expect(imports.length).toBeGreaterThan(0);
    for (const line of imports) {
      expect(line, line).not.toMatch(/['"]node:/);
      expect(line, line).toMatch(/from\s+'\.\/[a-z0-9-]+\.js'/);
    }
    expect(readFileSync(SOURCE, 'utf8')).not.toMatch(/\brequire\s*\(|\bimport\s*\(/);
  });
});
