// Kit wave 15 PR B, task B5 (plan 2026-12-03-kit-flows-engine-live.md, Decision 2): the flows engine writes no run.
// The live arm adds two writes and no other: one `flow_outcomes` row and, for a send, one system mail with its delivery.
// So no file under `server/src/flows/`, at any depth, imports a run writer (dispatch, close, advance, runClose), names
// `queueSystemMail` or carries SQL that writes `runs` or `run_events`, and `insertSystemMailTx` has ONE caller in the
// context, the store (`flowsStore.ts`). The members handed in are narrowed by the compiler (review 4899 F3): the outcome
// door takes `FlowOutcomeStore`, a `Pick<>` of `CoordStore`, and the entry's write takes `FlowEntryMailPort`, the three mail
// members, so neither reaches a run writer of the store or of the watcher's port.
//
// A text scan like the sibling ring scans: comments are blanked first (a docstring may name what the file does not do),
// and the scanner is proved by a CONTROL: it is applied to a planted import string and must report it, so a scanner that
// finds nothing is never mistaken for a pass.
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const FLOWS = path.join(ROOT, 'server', 'src', 'flows');
const COORD = path.join(ROOT, 'server', 'src', 'coord');

/** The run writers the plan names (Decision 2): dispatching, closing, advancing and the close lane's act. */
const RUN_WRITERS = ['dispatch', 'close', 'advance', 'runClose'] as const;

/** Comments blanked: a docstring may name the very import it says the file does not take. */
const codeOnly = (s: string): string => s
  .replace(/\/\*[\s\S]*?\*\//g, (m) => m.replace(/[^\n]/g, ' '))
  .replace(/(^|[^:'"`\\])\/\/[^\n]*/g, (m, p: string) => p + ' '.repeat(m.length - p.length));

/** The specifier of every import, re-export, bare import and dynamic import in one source text (type-only ones too: a
 *  type import of a writer module is still a reach toward it, and none is needed here). */
function specifiers(src: string): string[] {
  const c = codeOnly(src);
  const out: string[] = [];
  for (const m of c.matchAll(/^\s*(?:import|export)\s+(?:type\s+)?[^'";]*?\bfrom\s*(['"])([^'"]+)\1/gm)) out.push(m[2]!);
  for (const m of c.matchAll(/^\s*import\s*(['"])([^'"]+)\1/gm)) out.push(m[2]!);
  for (const m of c.matchAll(/\bimport\s*\(\s*(['"`])([^'"`]+)\1/g)) out.push(m[2]!);
  return out;
}

/** The run-writer modules a source text imports, named as the file they resolve to from `dir`. */
function runWriterImports(src: string, dir: string): string[] {
  const hits: string[] = [];
  for (const spec of specifiers(src)) {
    if (!spec.startsWith('.')) continue;
    const resolved = path.resolve(dir, spec).replace(/\.(js|ts)$/, '');
    for (const w of RUN_WRITERS) if (resolved === path.join(COORD, w)) hits.push(`coord/${w}`);
  }
  return hits;
}

const namesQueueSystemMail = (src: string): boolean => /\bqueueSystemMail\b/.test(codeOnly(src));
/** A CALL of the transactional system-mail writer: its name followed by an opening parenthesis, or the name imported under
 *  another (`insertSystemMailTx as x`, which would hide every call after it). A plain import is no call. */
const callsInsertSystemMailTx = (src: string): boolean => /\binsertSystemMailTx\s*(?:\(|as\b)/.test(codeOnly(src));

/** SQL that writes a run or a run's event: an INSERT (with any conflict clause), a REPLACE, an UPDATE or a DELETE naming
 *  `runs` or `run_events`, quoted or not, in any case. A read (`FROM runs`) is no write. Comments are blanked first. */
const RUN_WRITE_SQL = /\b(?:INSERT(?:\s+OR\s+\w+)?\s+INTO|REPLACE\s+INTO|UPDATE(?:\s+OR\s+\w+)?|DELETE\s+FROM)\s+["`[]?(runs|run_events)\b/gi;
const runWriteSql = (src: string): string[] => [...codeOnly(src).matchAll(RUN_WRITE_SQL)].map((m) => m[1]!.toLowerCase());

/** Every TypeScript file under `server/src/flows/`, at any depth (a subfolder is the same context). */
function flowFiles(): string[] {
  return (readdirSync(FLOWS, { recursive: true }) as string[]).filter((f) => /\.(ts|mts)$/.test(f)).sort()
    .map((f) => path.join(FLOWS, f));
}
const read = (f: string): string => readFileSync(f, 'utf8');
const base = (f: string): string => path.relative(FLOWS, f);

describe('the flows engine boundary (Kit wave 15, Decision 2)', () => {
  it('the scan reads the flows context, and the run writers it names exist (a rename never empties the guard)', () => {
    const names = flowFiles().map(base);
    for (const f of ['entry.ts', 'flowsStore.ts', 'outcomeRoute.ts', 'outcome.ts']) expect(names).toContain(f);
    for (const w of RUN_WRITERS) expect(existsSync(path.join(COORD, `${w}.ts`)), `server/src/coord/${w}.ts`).toBe(true);
  });

  it('no file under server/src/flows imports a run writer', () => {
    const offenders = flowFiles().flatMap((f) => runWriterImports(read(f), path.dirname(f)).map((w) => `${base(f)} imports ${w}`));
    expect(offenders).toEqual([]);
  });

  it('no file under server/src/flows carries SQL that writes runs or run_events (review 4899 F3)', () => {
    const offenders = flowFiles().flatMap((f) => runWriteSql(read(f)).map((t) => `${base(f)} writes ${t}`));
    expect(offenders).toEqual([]);
  });

  it('no file under server/src/flows names queueSystemMail', () => {
    expect(flowFiles().filter((f) => namesQueueSystemMail(read(f))).map(base)).toEqual([]);
  });

  it('insertSystemMailTx is called by exactly one file in the flows context: flowsStore.ts', () => {
    // RED until the store's entry method (B2, `recordFlowEntry`) lands: that call is the one allowed caller.
    expect(flowFiles().filter((f) => callsInsertSystemMailTx(read(f))).map(base)).toEqual(['flowsStore.ts']);
  });

  describe('CONTROL: the scanners see what they are for', () => {
    it('a planted import of each run writer is reported, in every import spelling', () => {
      for (const w of RUN_WRITERS) {
        for (const line of [
          `import { x } from '../coord/${w}.js';`,
          `import type { X } from '../coord/${w}.js';`,
          `export { x } from '../coord/${w}.js';`,
          `import '../coord/${w}.js';`,
          `const m = await import('../coord/${w}.js');`,
          `import {\n  a,\n  b,\n} from "../coord/${w}.js";`,
          `const m = await import(\`../coord/${w}.js\`);`,
        ]) {
          expect(runWriterImports(line, FLOWS), line).toEqual([`coord/${w}`]);
        }
      }
    });
    it('a planted import written in a comment is not a finding, and a neighbouring module is not a run writer', () => {
      expect(runWriterImports(`// import { x } from '../coord/dispatch.js';\n/* import y from '../coord/close.js' */`, FLOWS)).toEqual([]);
      expect(runWriterImports(`import { x } from '../coord/dispatchDecide.js';`, FLOWS)).toEqual([]);
      expect(runWriterImports(`import { x } from './position.js';`, FLOWS)).toEqual([]);
    });
    it('a planted queueSystemMail is seen, one in a comment is not', () => {
      expect(namesQueueSystemMail('coord.queueSystemMail({ a: 1 });')).toBe(true);
      expect(namesQueueSystemMail("import { queueSystemMail } from '../coord/x.js';")).toBe(true);
      expect(namesQueueSystemMail('// never queueSystemMail here')).toBe(false);
    });
    it('a planted insertSystemMailTx call is seen, an import or a comment is not', () => {
      expect(callsInsertSystemMailTx('const r = insertSystemMailTx(db, coord, mail);')).toBe(true);
      expect(callsInsertSystemMailTx("import { insertSystemMailTx } from '../coord/rundefsTx.js';")).toBe(false);
      expect(callsInsertSystemMailTx('// insertSystemMailTx(db) is the one writer')).toBe(false);
      expect(callsInsertSystemMailTx("import { insertSystemMailTx as send } from '../coord/rundefsTx.js';")).toBe(true);
    });
    it('a planted run write in SQL is seen in every spelling; a read, a comment and another table are not', () => {
      for (const [sql, table] of [
        ["db.prepare('UPDATE runs SET state = ? WHERE id = ?')", 'runs'],
        ['db.prepare("INSERT INTO runs (program) VALUES (?)")', 'runs'],
        ["db.exec(`insert or ignore into run_events (runId) values (1)`)", 'run_events'],
        ["db.prepare('REPLACE INTO \"runs\" (id) VALUES (?)')", 'runs'],
        ["db.prepare('DELETE FROM run_events WHERE runId = ?')", 'run_events'],
        ["db.prepare('UPDATE OR IGNORE runs SET wave = 2')", 'runs'],
      ] as const) {
        expect(runWriteSql(sql), sql).toEqual([table]);
      }
      expect(runWriteSql("db.prepare('SELECT id FROM runs WHERE program = ?')")).toEqual([]);
      expect(runWriteSql("// db.prepare('UPDATE runs SET state = 1')")).toEqual([]);
      expect(runWriteSql("db.prepare('UPDATE runs_seen SET n = 1')")).toEqual([]);
      expect(runWriteSql("db.prepare('INSERT INTO flow_outcomes (program) VALUES (?)')")).toEqual([]);
    });
  });
});
