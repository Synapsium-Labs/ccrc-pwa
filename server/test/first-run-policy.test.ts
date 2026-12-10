// Effortless install wave 10, task 1: the first-run decider `firstRunOf` (L1, pure) over its facts, and the purity scan
// that keeps it pure (the scan has a mutation control: a planted `node:fs` import is seen).
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { firstRunOf, type FirstRunFacts } from '../src/setup/firstRun.js';
import { FIRST_RUN_CLAUDE_COMMAND } from '../../shared/firstRun.js';

const base: FirstRunFacts = {
  setup: { kind: 'absent' }, projects: 0, fleetSessions: 0, anyStart: false, signInArmed: false,
};
const of = (over: Partial<FirstRunFacts>) => firstRunOf({ ...base, ...over });
const read = (claude: string | null): FirstRunFacts['setup'] => ({ kind: 'read', claude });

describe('firstRunOf', () => {
  it('a fresh box: every step open, nothing ever ran', () => {
    expect(of({})).toMatchObject({ everRan: false, claude: 'open', project: 'open', session: 'open' });
  });

  it('already + one project + no sessions: claude and project done, session open', () => {
    expect(of({ setup: read('already'), projects: 1 })).toMatchObject({ claude: 'done', project: 'done', session: 'open' });
  });

  it.each([
    ['signed-in', 'done'], ['already', 'done'], ['skipped', 'open'], ['failed', 'open'], [null, 'open'], ['a-newer-word', 'unmeasured'], ['constructor', 'unmeasured'],
  ] as const)('claude record %s reads %s', (word, step) => {
    expect(of({ setup: read(word) }).claude).toBe(step);
  });

  it('an unreadable record is unmeasured, never open', () => {
    expect(of({ setup: { kind: 'unreadable' } }).claude).toBe('unmeasured');
  });

  it('a non-empty fleet means it ran: session done', () => {
    expect(of({ fleetSessions: 2 })).toMatchObject({ everRan: true, session: 'done' });
  });

  it('start rows with an empty fleet still mean it ran', () => {
    expect(of({ anyStart: true, fleetSessions: 0 })).toMatchObject({ everRan: true, session: 'done' });
  });

  it('unmeasured projects read unmeasured, not open', () => {
    expect(of({ projects: 'unmeasured' }).project).toBe('unmeasured');
  });

  it('an unmeasured fleet with no start: session unmeasured, everRan false', () => {
    expect(of({ fleetSessions: 'unmeasured' })).toMatchObject({ everRan: false, session: 'unmeasured' });
    expect(of({ anyStart: 'unmeasured' })).toMatchObject({ everRan: false, session: 'unmeasured' });
  });

  it('an unmeasured fleet with a start is still done', () => {
    expect(of({ fleetSessions: 'unmeasured', anyStart: true })).toMatchObject({ everRan: true, session: 'done' });
  });

  it('signInArmed passes through and the command is the one constant', () => {
    expect(of({ signInArmed: true }).signInArmed).toBe(true);
    expect(of({ signInArmed: false }).signInArmed).toBe(false);
    expect(of({}).claudeCommand).toBe(FIRST_RUN_CLAUDE_COMMAND);
    expect(FIRST_RUN_CLAUDE_COMMAND).toBe('overlord setup --claude');
  });
});

// Whole import and re-export statements, from the keyword to the module string, so a clause split over lines is seen.
const IMPORT_STATEMENT = /^[ \t]*(?:(?:import|export)\b[^'"]*?\bfrom\s*|import\s*)(['"])([^'"]+)\1/gm;
// A dynamic `import('x')` anywhere in the text, at the start of a line or after `await`, `=` or `(` (wave 6, m1: the
// statement form above needs the module string right after the keyword, and `(` stands between them).
const DYNAMIC_IMPORT = /\bimport\s*\(\s*(['"`])([^'"`]*)\1/g;
const importSpecifiers = (text: string): string[] =>
  [...[...text.matchAll(IMPORT_STATEMENT)].map((m) => m[2]!), ...[...text.matchAll(DYNAMIC_IMPORT)].map((m) => m[2]!)];
const CLOCK_OR_PROCESS = /\bnew\s+Date\b|\bDate\.now\b|\bperformance\.now\b|\bprocess\./;
const impure = (text: string): string[] => {
  const bad = importSpecifiers(text).filter((s) => !/^(\.\.\/){3}shared\/[^']+$/.test(s));
  if (CLOCK_OR_PROCESS.test(text)) bad.push('clock/process');
  return bad;
};

const NO_IMPORT = /^\s*import\b|\bimport\s*\(/m;

describe('the purity scan', () => {
  const root = path.resolve(__dirname, '..', '..');
  it('server/src/setup/firstRun.ts imports only shared modules and names no clock or process', () => {
    expect(impure(readFileSync(path.join(root, 'server/src/setup/firstRun.ts'), 'utf8'))).toEqual([]);
  });
  it('shared/firstRun.ts has no import at all', () => {
    expect(readFileSync(path.join(root, 'shared/firstRun.ts'), 'utf8')).not.toMatch(NO_IMPORT);
  });
  it('control: the no-import scan sees a planted import', () => {
    expect("import type { X } from './api.js';\nexport const y = 1;").toMatch(NO_IMPORT);
  });
  it('control: a planted node:fs import is seen', () => {
    expect(impure("import { readFileSync } from 'node:fs';\nexport const x = 1;")).toHaveLength(1);
    expect(impure('export const t = Date.now();')).toHaveLength(1);
  });
  it('control: a planted dynamic import is seen, at the start of a line and after await (wave 6, m1)', () => {
    expect(impure("import('node:fs');\nexport const x = 1;")).toEqual(['node:fs']);
    expect(impure("export const x = 1;\n  import(\"node:fs\").then(() => 1);")).toEqual(['node:fs']);
    expect(impure("export async function f() { return await import('node:fs'); }")).toEqual(['node:fs']);
    expect("export const x = 1;\nimport('./a.js');").toMatch(NO_IMPORT);
    expect("export async function f() { return await import('./a.js'); }").toMatch(NO_IMPORT);
  });
  it('control: a planted multi-line node:fs import is seen', () => {
    expect(impure("import {\n  readFileSync,\n} from 'node:fs';\nexport const x = 1;")).toEqual(['node:fs']);
  });
  it('control: a planted new Date() and performance.now() are seen', () => {
    expect(impure('export const t = new Date();')).toHaveLength(1);
    expect(impure('export const t = performance.now();')).toHaveLength(1);
  });
  it('control: a shared import split over lines is accepted', () => {
    expect(impure("import type {\n  A,\n} from '../../../shared/firstRun.js';\nexport const x = 1;")).toEqual([]);
  });
});
