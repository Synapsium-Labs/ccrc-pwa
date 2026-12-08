// Page memory (Docs interactive pages design 2026-12-04 §6.1; plan M1.2): `docs_page_memory_pages` and `docs_page_memory` have
// ONE writer, `server/src/coord/pageMemoryStore.ts`, and the migration's own SQL in `schema.ts` is the one named exemption. No
// other shipped file names either table at all, read or write: every door reaches them through the store's functions, and a
// rolled-back server (whose files predate the tables) neither reads nor writes them. MAY ONLY SHRINK.
import { describe, it, expect } from 'vitest';
import { readFileSync, mkdtempSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { ALL, rel } from './helpers.js';
import { serverRing } from '../rings/ring.js';
import { assignContexts, readContextTable } from '../rings/ringContextMap.js';

const WRITER = 'server/src/coord/pageMemoryStore.ts';
const EXEMPT = 'server/src/coord/schema.ts';
/** Each table is matched whole: `\b` after the first name does not match inside `docs_page_memory_pages` (an underscore is a word
 *  character), so a write of one table never reads as a write of the other, and neither matches a longer name. */
const TABLE = String.raw`docs_page_memory(?:_pages)?\b`;
const WRITE = new RegExp(String.raw`(INSERT(?:\s+OR\s+\w+)?\s+INTO|UPDATE|DELETE\s+FROM)\s+${TABLE}`);
const NAMES = new RegExp(String.raw`\b${TABLE}`);

/** The files (repo-relative) whose code writes either table, and those that name either at all. A comment line is not code.
 *  The WRITE arm reads the file's code lines joined, so a statement whose verb and table sit on different lines is still a
 *  write; `\s+` in it spans the line breaks. */
export function pageMemoryWriters(files: readonly string[]): { writes: string[]; names: string[] } {
  const writes = new Set<string>();
  const names = new Set<string>();
  for (const f of files) {
    const r = rel(f);
    const code = readFileSync(f, 'utf8').split('\n').filter((line) => !/^\s*(\/\/|\*|\/\*)/.test(line));
    if (WRITE.test(code.join('\n'))) writes.add(r);
    if (code.some((line) => NAMES.test(line))) names.add(r);
  }
  return { writes: [...writes].sort(), names: [...names].sort() };
}

const SOURCES = ALL.filter((f) => rel(f).startsWith('server/src/') || rel(f).startsWith('shared/') || rel(f).startsWith('agent/src/'));

describe('docs_page_memory and docs_page_memory_pages have one writer (design §6.1)', () => {
  it('CONTROL: a planted writer of either table is named, a planted read is named as naming it, and a longer name is neither', () => {
    const d = mkdtempSync(path.join(tmpdir(), 'page-memory-census-'));
    try {
      const f = path.join(d, 'planted.ts');
      for (const t of ['docs_page_memory', 'docs_page_memory_pages']) {
        writeFileSync(f, `db.prepare('UPDATE ${t} SET bytes = 0').run();\n`);
        expect(pageMemoryWriters([f]).writes, `UPDATE ${t}`).toHaveLength(1);
        writeFileSync(f, `db.prepare('INSERT INTO ${t} (scope) VALUES (?)').run('x');\n`);
        expect(pageMemoryWriters([f]).writes, `INSERT INTO ${t}`).toHaveLength(1);
        writeFileSync(f, `db.prepare('INSERT OR REPLACE INTO ${t} (scope) VALUES (?)').run('x');\n`);
        expect(pageMemoryWriters([f]).writes, `INSERT OR REPLACE INTO ${t}`).toHaveLength(1);
        writeFileSync(f, `db.prepare('DELETE FROM ${t}').run();\n`);
        expect(pageMemoryWriters([f]).writes, `DELETE FROM ${t}`).toHaveLength(1);
        // A write whose verb and table sit on different lines, as a multi-line statement spells it.
        writeFileSync(f, `db.prepare(\`UPDATE\n  ${t} SET bytes = 0\`).run();\n`);
        expect(pageMemoryWriters([f]).writes, `multi-line UPDATE ${t}`).toHaveLength(1);
        writeFileSync(f, `db.prepare(\`DELETE\nFROM ${t}\`).run();\n`);
        expect(pageMemoryWriters([f]).writes, `multi-line DELETE ${t}`).toHaveLength(1);
        // A read is a read.
        writeFileSync(f, `db.prepare('SELECT key FROM ${t}').all();\n`);
        expect(pageMemoryWriters([f]), `SELECT ${t}`).toEqual({ writes: [], names: [rel(f)] });
      }
      // A longer name is not either table.
      writeFileSync(f, "db.prepare('UPDATE docs_page_memory_pages_scope SET x = 1').run();\n");
      expect(pageMemoryWriters([f])).toEqual({ writes: [], names: [] });
      writeFileSync(f, "db.prepare('DELETE FROM docs_page_memory_other').run();\n");
      expect(pageMemoryWriters([f])).toEqual({ writes: [], names: [] });
      // A comment that names a table, or a write verb above a read, writes nothing.
      writeFileSync(f, '// UPDATE docs_page_memory SET bytes = 0\nconst t = 1;\n');
      expect(pageMemoryWriters([f])).toEqual({ writes: [], names: [] });
      writeFileSync(f, '// UPDATE the row\nconst t = db.prepare(`SELECT key\n  FROM docs_page_memory`);\n');
      expect(pageMemoryWriters([f])).toEqual({ writes: [], names: [rel(f)] });
    } finally { rmSync(d, { recursive: true, force: true }); }
  });

  it('only the store writes the tables (and the migration creates them)', () => {
    expect(pageMemoryWriters(SOURCES).writes).toEqual([WRITER]);
  });

  it('no other shipped file names either table', () => {
    expect(pageMemoryWriters(SOURCES).names).toEqual([WRITER, EXEMPT]);
  });
});

/** Does this text, comment lines dropped, spell the two-notice check? Both notices are tested by the one `includes` pair, so the
 *  second of them is the mark of a copy. */
function spellsNoticeCheck(text: string): boolean {
  const code = text.split('\n').filter((line) => !/^\s*(\/\/|\*|\/\*)/.test(line));
  return code.some((line) => line.includes('.includes(SECRET_MASK_TOO_LARGE)'));
}

const NOTICE_OWNER = 'shared/docsTracker.ts';

describe('the two-notice check has one owner', () => {
  it('CONTROL: planted text that spells the check is named, a comment and an import are not', () => {
    expect(spellsNoticeCheck('const has = (a: string) => a.includes(SECRET_MASK) || a.includes(SECRET_MASK_TOO_LARGE);\n')).toBe(true);
    expect(spellsNoticeCheck('return text.includes(SECRET_MASK_TOO_LARGE);\n')).toBe(true);
    expect(spellsNoticeCheck('// a.includes(SECRET_MASK_TOO_LARGE) is the owner\n * a.includes(SECRET_MASK_TOO_LARGE)\n')).toBe(false);
    expect(spellsNoticeCheck("import { SECRET_MASK, SECRET_MASK_TOO_LARGE } from '../../../shared/api.js';\n")).toBe(false);
  });

  it('only shared/docsTracker.ts spells it; every other caller asks hasSecretMaskNotice', () => {
    // `ALL` is the four source roots: `shared/`, `server/src/`, `pwa/src/` and `agent/src/`.
    const holders = ALL.filter((f) => spellsNoticeCheck(readFileSync(f, 'utf8'))).map(rel).sort();
    expect(holders).toEqual([NOTICE_OWNER]);
  });
});

// The ring pins (plan M1.5): each file's ring is measured from its own imports by `serverRing`, never declared, and the
// context is the row the architecture spec's table gives it (`coord/**`, Coordination). A policy that gained an `fs` or
// fastify import, or a store that gained a reply, would measure another ring here first.
describe('page memory: the ring and the context of each file (plan M1.5)', () => {
  const FILES = [
    ['server/src/coord/pageMemoryPolicy.ts', 'L1'],
    ['server/src/coord/pageMemoryStore.ts', 'L3'],
    ['server/src/coord/pageMemoryRoutes.ts', 'L4'],
  ] as const;

  it('the policy measures L1, the store L3 and the doors L4', () => {
    for (const [f, ring] of FILES) expect(serverRing(f).ring, `${f} measures another ring`).toBe(ring);
  });

  it('each file takes one context, Coordination', () => {
    const a = assignContexts('server', FILES.map(([f]) => f.slice('server/src/'.length)), readContextTable());
    expect(a.unmapped).toEqual([]);
    expect(a.ambiguous).toEqual([]);
    expect(FILES.map(([f]) => a.context.get(f.slice('server/src/'.length)))).toEqual(['C5', 'C5', 'C5']);
  });
});
