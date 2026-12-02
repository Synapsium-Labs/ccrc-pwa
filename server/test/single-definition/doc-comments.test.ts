// Comments on a document section (spec 2026-11-30-docs-section-comments-design.md §6; plan SC2.1; D-9225): `doc_comments` has ONE
// writer, `server/src/coord/docCommentsStore.ts`, and the migration's own SQL in `schema.ts` is the one named exemption. No other
// shipped file names the table at all, read or write: every door and the erase lane reach it through the store's methods, and
// a rolled-back server (whose files predate the table) neither reads nor erases a comment. MAY ONLY SHRINK.
import { describe, it, expect } from 'vitest';
import { readFileSync, mkdtempSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { ALL, rel } from './helpers.js';

const WRITER = 'server/src/coord/docCommentsStore.ts';
const EXEMPT = 'server/src/coord/schema.ts';
const WRITE = /(INSERT(?:\s+OR\s+\w+)?\s+INTO|UPDATE|DELETE\s+FROM)\s+doc_comments\b/;
const NAMES = /\bdoc_comments\b/;

/** The files (repo-relative) whose code writes `doc_comments`, and those that name it at all. A comment line is not code. The
 *  WRITE arm reads the file's code lines joined, so a statement whose verb and table sit on different lines is still a write
 *  (SC2's last review, F8); `\s+` in it spans the line breaks. */
export function commentWriters(files: readonly string[]): { writes: string[]; names: string[] } {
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

describe('doc_comments has one writer (D-9225)', () => {
  it('CONTROL: a planted writer is named, and a planted read is named as naming the table', () => {
    const d = mkdtempSync(path.join(tmpdir(), 'doc-comments-census-'));
    try {
      const f = path.join(d, 'planted.ts');
      writeFileSync(f, "db.prepare('UPDATE doc_comments SET text = NULL WHERE id = ?').run(1);\n");
      expect(commentWriters([f]).writes).toHaveLength(1);
      writeFileSync(f, "db.prepare('INSERT INTO doc_comments (requestId) VALUES (?)').run('x');\n");
      expect(commentWriters([f]).writes).toHaveLength(1);
      writeFileSync(f, "db.prepare('DELETE FROM doc_comments WHERE id = ?').run(1);\n");
      expect(commentWriters([f]).writes).toHaveLength(1);
      writeFileSync(f, "db.prepare('SELECT text FROM doc_comments').all();\n");
      expect(commentWriters([f])).toEqual({ writes: [], names: [rel(f)] });
      writeFileSync(f, '// doc_comments is named in a comment only\n');
      expect(commentWriters([f])).toEqual({ writes: [], names: [] });
      // SC2's last review (F8): a write whose verb and table sit on different lines, as a multi-line statement spells it.
      writeFileSync(f, "db.prepare(`UPDATE\n  doc_comments SET text = NULL WHERE id = ?`).run(1);\n");
      expect(commentWriters([f]).writes).toHaveLength(1);
      writeFileSync(f, "db.prepare(`INSERT INTO\n    doc_comments (requestId) VALUES (?)`).run('x');\n");
      expect(commentWriters([f]).writes).toHaveLength(1);
      writeFileSync(f, "db.prepare(`DELETE\nFROM doc_comments WHERE id = ?`).run(1);\n");
      expect(commentWriters([f]).writes).toHaveLength(1);
      // CONTROL: a read across lines is a read, and a verb in a comment line above the table names nothing.
      writeFileSync(f, "db.prepare(`SELECT text\n  FROM doc_comments`).all();\n");
      expect(commentWriters([f])).toEqual({ writes: [], names: [rel(f)] });
      writeFileSync(f, '// UPDATE the row\nconst t = 1;\n');
      expect(commentWriters([f])).toEqual({ writes: [], names: [] });
      // Review 4591 F11e: a commented write that names the table writes nothing; without the comment filter on the WRITE arm
      // this control goes red.
      writeFileSync(f, '// UPDATE doc_comments SET text = NULL WHERE id = ?\nconst t = 1;\n');
      expect(commentWriters([f])).toEqual({ writes: [], names: [] });
    } finally { rmSync(d, { recursive: true, force: true }); }
  });

  it('only the store writes the table (and the migration creates it)', () => {
    expect(commentWriters(SOURCES).writes).toEqual([WRITER]);
  });

  it('no other shipped file names the table', () => {
    expect(commentWriters(SOURCES).names).toEqual([WRITER, EXEMPT]);
  });
});
