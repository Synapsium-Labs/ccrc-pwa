// Overlord W2r PR 4, Task 5 (plan docs/superpowers/plans/2026-12-06-overlord-w2r-fetcher.md; spec §3.9 C93): the `PageFetcher`
// port's answer is exactly what a `research_pages` row keeps (the private store's migration 5), so PR 5's fetch door writes it as
// it comes. Each answer kind's fields, less `kind`, are columns of that table; the table's other columns are the row's own
// (its id, its question and its time). Read from the schema's text, so a column renamed or dropped reds here.
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import type { PageFetchAnswer } from '../src/coord/researchPorts.js';

const SCHEMA = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../src/operatorModel/schema.ts');

const columnsOf = (table: string): string[] => {
  const m = new RegExp(`CREATE TABLE ${table} \\(([^;]*?)\\n\\s*\\);`, 'u').exec(readFileSync(SCHEMA, 'utf8'));
  if (m === null) throw new Error(`no ${table} in the schema`);
  return m[1]!.split(',').map((c) => c.trim().split(/\s+/u)[0]!).filter((c) => c !== '');
};

// Every field of every kind, spelled out: a field added to the port and not here fails to compile.
const PAGE = { kind: 'page', url: 'https://docs.example.org/', host: 'docs.example.org', status: 200, text: 'Text', sha256: 'f'.repeat(64), cut: false } satisfies Required<Extract<PageFetchAnswer, { kind: 'page' }>>;
const REFUSED = { kind: 'refused', reason: 'sign-in-dark' } satisfies Required<Extract<PageFetchAnswer, { kind: 'refused' }>>;
const FAILED = { kind: 'failed', reason: 'timeout' } satisfies Required<Extract<PageFetchAnswer, { kind: 'failed' }>>;

describe('the page answer is a research_pages row (W2r PR 4, Task 5)', () => {
  const columns = columnsOf('research_pages');

  it('CONTROL: the table is read whole from the schema', () => {
    expect(columns).toEqual(['id', 'questionId', 'at', 'url', 'host', 'status', 'reason', 'sha256', 'text', 'cut']);
  });

  it.each([['page', PAGE], ['refused', REFUSED], ['failed', FAILED]] as const)('a %s answer\'s fields are columns of the table', (_k, answer) => {
    const fields = Object.keys(answer).filter((k) => k !== 'kind');
    expect(fields.filter((f) => !columns.includes(f))).toEqual([]);
  });

  it('every column but the row\'s own is some answer\'s field', () => {
    const fields = new Set([PAGE, REFUSED, FAILED].flatMap((a) => Object.keys(a)));
    expect(columns.filter((c) => !fields.has(c))).toEqual(['id', 'questionId', 'at']);
  });
});
