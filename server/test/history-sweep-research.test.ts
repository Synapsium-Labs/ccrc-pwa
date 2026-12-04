// The history store never takes in a research body's transcript (Overlord W2r PR 2, Task 13; spec 2026-11-09 C89 and C93;
// plan `docs/superpowers/plans/2026-12-04-overlord-w2r-guards.md`). A change to the history sweep made under the overlord
// programme's call 3234, which ruled the place and the keys: the skip and its one pure decider live in ccd/history/sweep.mjs,
// keyed on the registry's `.project` reading the research project (at the drain, and at the registry and spool-hint sources
// ingest wants a uuid from) and on the transcript directory's slug naming the research project's directory under ccd's
// projects or worktrees root (at the walk, which every discovery goes through). Either key alone skips: a purged row
// leaves the slug, and a body whose working directory is elsewhere still reads its project.
//
// Runs the real sweep over a fixture HOME (`makeHistoryBox`), never the live one. Linux only, as every sweep suite.
import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { RESEARCH_PROJECT } from '../../shared/research.js';
import { historyPaths } from '../../ccd/history/lib.mjs';
import { closeWriter, createStore, openWriter } from '../../ccd/history/store.mjs';
import * as SW from '../../ccd/history/sweep.mjs';
import { makeHistoryBox, openStoreRO, plantSession, runSweep, skipOnDarwin, spoolLine } from './historyHelpers.js';
import { mkTmp } from './tmpHelpers.js';

skipOnDarwin();

type Presence = { state: 'value'; value: string } | { state: 'absent' } | { state: 'unreadable' };
const S = SW as unknown as {
  RESEARCH_PROJECT: string;
  researchSkipOf: (f: { project?: Presence | null; slug?: string | null; roots?: readonly string[] }) => boolean;
  candidateFiles: (db: unknown, ctx: unknown, scan: boolean) => { uuids: Set<string> };
  makeIngestCtx: (home: string, homes: string[], nowMs: number, ids: unknown) => unknown;
};
const u = (n: number): string => `${n.toString(16).padStart(8, '0')}-0000-4000-8000-${n.toString(16).padStart(12, '0')}`;
const U1 = u(0x31); const U2 = u(0x32); const U3 = u(0x33); const U4 = u(0x34); const U5 = u(0x35);
const GEN = '0189abcd-1234-5678-9abc-0123456789ab';
/** Claude Code's transcript directory name for a working directory. */
const slugOf = (p: string): string => p.replace(/[^A-Za-z0-9]/g, '-');
const row = (uuid: string): string => `${JSON.stringify({ type: 'user', uuid, message: { role: 'user', content: `text of ${uuid}` } })}\n`;
const transcriptAt = (home: string, slug: string, name: string, text: string): string => {
  const dir = path.join(home, 'projects', slug);
  fs.mkdirSync(dir, { recursive: true });
  const p = path.join(dir, `${name}.jsonl`);
  fs.writeFileSync(p, text);
  return p;
};
const value = (v: string): Presence => ({ state: 'value', value: v });

describe('the research project\'s name, spelled twice', () => {
  it('the sweep\'s own spelling equals shared/research.ts\'s (the .mjs cannot import the .ts)', () => {
    expect(S.RESEARCH_PROJECT).toBe(RESEARCH_PROJECT);
  });
});

describe('researchSkipOf: the one decider', () => {
  const ROOT = slugOf('/home/u/projects');
  const WT = slugOf('/home/u/worktrees');
  const roots = [ROOT, WT];
  it('the registry key: a project reading the research project skips; any other, absent or unreadable does not', () => {
    expect(S.researchSkipOf({ project: value(RESEARCH_PROJECT) })).toBe(true);
    expect(S.researchSkipOf({ project: value('project-a') })).toBe(false);
    expect(S.researchSkipOf({ project: value(`${RESEARCH_PROJECT}-b`) })).toBe(false);
    expect(S.researchSkipOf({ project: { state: 'absent' } })).toBe(false);
    expect(S.researchSkipOf({ project: { state: 'unreadable' } })).toBe(false);
    expect(S.researchSkipOf({})).toBe(false);
  });
  it('the slug key: the project\'s directory under a root, a path inside it, and a worktree of it skip', () => {
    expect(S.researchSkipOf({ slug: `${ROOT}-${RESEARCH_PROJECT}`, roots })).toBe(true);
    expect(S.researchSkipOf({ slug: `${ROOT}-${RESEARCH_PROJECT}-sub`, roots })).toBe(true);
    expect(S.researchSkipOf({ slug: `${WT}-${RESEARCH_PROJECT}-slot-a`, roots })).toBe(true);
  });
  it('the slug key never skips another project, a name that only begins alike, or a worktree of another project so named', () => {
    expect(S.researchSkipOf({ slug: `${ROOT}-project-a`, roots })).toBe(false);
    expect(S.researchSkipOf({ slug: `${ROOT}-${RESEARCH_PROJECT}x`, roots })).toBe(false);
    expect(S.researchSkipOf({ slug: `${WT}-project-a-${RESEARCH_PROJECT}-lane`, roots })).toBe(false);
    expect(S.researchSkipOf({ slug: `${ROOT}-${RESEARCH_PROJECT}`, roots: [] }), 'no roots, no slug key').toBe(false);
  });
});

describe('a sweep takes in no research transcript, by either key', () => {
  it('neither the body whose registry reads the research project nor the bodies under its directories; the controls are taken', () => {
    const box = makeHistoryBox('ccrc-hist-research-', { role: 'fleet' });
    // The registry key: the row reads the research project, its transcript sits under an ordinary directory, and its
    // SessionStart line is in the spool for the drain.
    plantSession(box, 'lane-a-research', { uuid: U1, project: RESEARCH_PROJECT, generation: GEN });
    spoolLine(box, 'lane-a-research', { v: 1, ev: 'SessionStart', id: 'lane-a-research', sid: U1, src: 'startup', reg: U1, gen: GEN });
    transcriptAt(box.homes[0]!, 'demo-a', U1, row('research-one'));
    // The slug key: rows with no project (a purged field), their transcripts under the research project's directory and
    // under a worktree of it.
    plantSession(box, 'lane-a-slot', { uuid: U3 });
    transcriptAt(box.homes[0]!, slugOf(path.join(box.home, 'projects', RESEARCH_PROJECT)), U3, row('research-three'));
    plantSession(box, 'lane-b-slot', { uuid: U4 });
    transcriptAt(box.homes[1]!, slugOf(path.join(box.home, 'worktrees', RESEARCH_PROJECT, 'slot-b')), U4, row('research-four'));
    // The controls: an ordinary session, and a worktree of another project whose name begins with the research project's.
    plantSession(box, 'lane-a-demo', { uuid: U2, project: 'demo' });
    transcriptAt(box.homes[0]!, 'demo', U2, row('control-two'));
    plantSession(box, 'lane-a-pwa', { uuid: U5, project: 'project-a' });
    transcriptAt(box.homes[0]!, slugOf(path.join(box.home, 'worktrees', 'project-a', `${RESEARCH_PROJECT}-lane`)), U5, row('control-five'));

    // Two scheduled passes: the first makes the store and renames the spool, the second drains it.
    for (let i = 0; i < 2; i += 1) { const r = runSweep(box); expect(r.code, r.stderr).toBe(0); }
    const db = openStoreRO(box);
    try {
      expect((db.prepare('SELECT cc_session_uuid AS u FROM transcripts ORDER BY u').all() as { u: string }[]).map((x) => x.u))
        .toEqual([U2, U5].sort());
      expect((db.prepare('SELECT uuid FROM entries ORDER BY uuid').all() as { uuid: string }[]).map((x) => x.uuid),
        'no node of a research body is searchable').toEqual(['control-five', 'control-two']);
      expect(db.prepare('SELECT count(*) AS n FROM spool_receipts').get(), 'the drain ran: the research line has its receipt, and no effect').toEqual({ n: 1 });
      expect(db.prepare("SELECT ccrc_id FROM sessions WHERE ccrc_id IN ('lane-a-research')").all(), 'no family for it').toEqual([]);
    } finally { db.close(); }
  });

  it('a spool hint for a research body wants none of its uuids', () => {
    const home = mkTmp('ccrc-hist-research-hint-');
    createStore(home);
    const P = historyPaths(home);
    fs.mkdirSync(P.reg, { recursive: true });
    fs.writeFileSync(path.join(P.reg, 'lane-a-research.uuid'), U1);
    fs.writeFileSync(path.join(P.reg, 'lane-a-research.project'), RESEARCH_PROJECT);
    fs.writeFileSync(path.join(P.reg, 'lane-a-demo.uuid'), U2);
    fs.mkdirSync(P.draining, { recursive: true, mode: 0o700 });
    fs.writeFileSync(path.join(P.draining, SW.drainingName('lane-a-research', 1000, 1)), '');
    fs.writeFileSync(path.join(P.draining, SW.drainingName('lane-a-demo', 1000, 1)), '');
    const db = openWriter(P.dbFile);
    try {
      const ctx = S.makeIngestCtx(home, [], Date.now(), null);
      const got = S.candidateFiles(db, ctx, false);
      expect(got.uuids.has(U2), 'the control is hinted').toBe(true);
      expect(got.uuids.has(U1), 'the research body is not').toBe(false);
    } finally { closeWriter(db); }
  });
});
