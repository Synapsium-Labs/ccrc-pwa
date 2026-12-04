// Kit wave 15 PR B, task B5 (plan 2026-12-03-kit-flows-engine-live.md, Decision 2): the flows engine writes no run.
// The live arm adds two writes and no other: one `flow_outcomes` row and, for a send, one system mail with its delivery.
// So no file under `server/src/flows/` imports a run writer (dispatch, close, advance, runClose) or names
// `queueSystemMail`, and `insertSystemMailTx` has ONE caller in the context, the store (`flowsStore.ts`).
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
  for (const m of c.matchAll(/\bimport\s*\(\s*(['"])([^'"]+)\1/g)) out.push(m[2]!);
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
/** A CALL of the transactional system-mail writer: its name followed by an opening parenthesis. An import is no call. */
const callsInsertSystemMailTx = (src: string): boolean => /\binsertSystemMailTx\s*\(/.test(codeOnly(src));

function flowFiles(): string[] {
  return readdirSync(FLOWS).filter((f) => /\.(ts|mts)$/.test(f)).sort().map((f) => path.join(FLOWS, f));
}
const read = (f: string): string => readFileSync(f, 'utf8');
const base = (f: string): string => path.basename(f);

describe('the flows engine boundary (Kit wave 15, Decision 2)', () => {
  it('the scan reads the flows context, and the run writers it names exist (a rename never empties the guard)', () => {
    const names = flowFiles().map(base);
    for (const f of ['entry.ts', 'flowsStore.ts', 'outcomeRoute.ts', 'outcome.ts']) expect(names).toContain(f);
    for (const w of RUN_WRITERS) expect(existsSync(path.join(COORD, `${w}.ts`)), `server/src/coord/${w}.ts`).toBe(true);
  });

  it('no file under server/src/flows imports a run writer', () => {
    const offenders = flowFiles().flatMap((f) => runWriterImports(read(f), FLOWS).map((w) => `${base(f)} imports ${w}`));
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
    });
  });
});
