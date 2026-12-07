// Overlord W1 door process B1 (plan `w1-door-process.md` Task 7): `hookReportOf`, the report door's one narrowing, and
// `hookReportStore`'s reads. Each kind's good body is accepted; an unknown kind, a bad key, tool, agent id, an over-long
// string, a bad `how` or a non-integer id is refused naming its field. The reads answer an unmeasured arm, never `[]`.
import { describe, it, expect } from 'vitest';
import { DatabaseSync } from 'node:sqlite';
import * as hookReports from '../src/continuity/hookReports.js';
import { hookReportCases } from './sim/hookReportSets.js';
import { hookReportOf } from '../src/continuity/hookReports.js';
import { READER_EVENT_KINDS, insertHookReport, modelSwitchesSince, readerEventsSince, witnessesFor } from '../src/continuity/hookReportStore.js';
import { readersRunningReadingOf } from '../src/continuity/renewalReadings.js';
import { AGENT_TYPE_MAX, HOOK_REPORT_KINDS, REPORT_MODEL_MAX, type HookReport } from '../../shared/continuity-reports.js';

const KEY = 'ab'.repeat(32);
const good: Record<string, Record<string, unknown>> = {
  witness: { kind: 'witness', key: KEY, tool: 'mcp__door__card', agentId: 'agent-1', at: 5 },
  'reader-start': { kind: 'reader-start', agentId: 'agent-1', agentType: 'reader', at: 5 },
  'reader-stop': { kind: 'reader-stop', agentId: 'agent-1', at: 5 },
  'readers-clear': { kind: 'readers-clear', at: 5 },
  'model-switch': { kind: 'model-switch', how: 'switched', from: 'model-a', to: 'model-b', at: 5 },
  'picked-up': { kind: 'picked-up', messageId: 12, at: 5 },
  // Collaboration G (design 2026-12-01 §2.2, §6.2, §6.3).
  deny: { kind: 'deny', arm: 'mail-hold', tool: 'Bash', rule: null, at: 5 },
  loop: { kind: 'loop', fp: '0123456789abcdef', n: 3, source: 'deny', tool: 'Bash', firstAt: 1, lastAt: 4, at: 5 },
  'turn-end': { kind: 'turn-end', word: 'no-text', text: null, truncated: false, stopAt: 4, tools: 0, plumb: 0, toolsCut: false, sinceAt: null, at: 5 },
};
const REPLY = { kind: 'reply', entryUuid: '0f1e2d3c-4b5a-4968-8776-000000000001', turnAt: 4, text: 'x', truncated: false, droppedBefore: null,
  answers: [], answersCut: false, opener: 'other', carries: [], at: 5 };
const field = (b: Record<string, unknown>): string | null => {
  const v = hookReportOf(b);
  return v.ok ? null : v.field;
};

describe('hookReportOf: the shared oracle (the mutation floor runs the same cases)', () => {
  for (const [name, fn] of Object.entries(hookReportCases(hookReports))) it(name, fn);
});

describe('hookReportOf', () => {
  it('accepts each kind\'s good body, absent optional fields read as null', () => {
    for (const [k, b] of Object.entries(good)) expect(hookReportOf(b), k).toEqual({ ok: true, report: b });
    expect(hookReportOf({ kind: 'witness', key: KEY, tool: 'mcp__door__card', at: 0 })).toEqual({ ok: true, report: { kind: 'witness', key: KEY, tool: 'mcp__door__card', agentId: null, at: 0 } });
    expect(hookReportOf({ kind: 'reader-start', agentId: 'a', at: 0 })).toEqual({ ok: true, report: { kind: 'reader-start', agentId: 'a', agentType: null, at: 0 } });
    expect(hookReportOf({ kind: 'model-switch', how: 'typed-refused', at: 0 })).toEqual({ ok: true, report: { kind: 'model-switch', how: 'typed-refused', from: null, to: null, at: 0 } });
  });
  it('every kind is one the door narrows', () => {
    for (const k of HOOK_REPORT_KINDS) {
      const b = k === 'reply' ? REPLY : good[k];
      expect(b, `a good body for ${k}`).toBeDefined();
      expect(hookReportOf(b!).ok, k).toBe(true);
    }
  });
  it('the turn-end\'s optional fields read null or false, and a start not in the tail carries no counts', () => {
    expect(hookReportOf({ kind: 'turn-end', word: 'start-not-in-tail', stopAt: 4, at: 5 }))
      .toEqual({ ok: true, report: { kind: 'turn-end', word: 'start-not-in-tail', text: null, truncated: false, stopAt: 4, tools: null, plumb: null, toolsCut: false, sinceAt: null, at: 5 } });
    expect(field({ ...good['turn-end'], word: 'start-not-in-tail', tools: 0, plumb: null })).toBe('tools');
    expect(field({ ...good['turn-end'], word: 'start-not-in-tail', tools: null, plumb: 0 })).toBe('tools');
    expect(hookReportOf({ kind: 'deny', arm: 'approval-park', tool: 'Bash', at: 5 }))
      .toEqual({ ok: true, report: { kind: 'deny', arm: 'approval-park', tool: 'Bash', rule: null, at: 5 } });
  });
  it('the turn-end\'s sinceAt: a count up to stopAt is read, absent reads null, anything else is refused naming sinceAt', () => {
    const base = good['turn-end']!;
    expect(hookReportOf({ ...base, stopAt: 7, sinceAt: 5 })).toEqual({ ok: true, report: { ...base, stopAt: 7, sinceAt: 5 } });
    expect(hookReportOf({ ...base, stopAt: 7, sinceAt: 7 })).toEqual({ ok: true, report: { ...base, stopAt: 7, sinceAt: 7 } });
    const { sinceAt: _s, ...noSince } = base;
    expect(hookReportOf(noSince)).toEqual({ ok: true, report: { ...base, sinceAt: null } });
    expect(field({ ...base, stopAt: 7, sinceAt: 'x' })).toBe('sinceAt');
    expect(field({ ...base, stopAt: 7, sinceAt: 8 })).toBe('sinceAt');
    expect(field({ ...base, stopAt: 7, sinceAt: -1 })).toBe('sinceAt');
    expect(field({ ...base, stopAt: 7, sinceAt: 1.5 })).toBe('sinceAt');
  });
  it('an unknown or missing kind is refused naming kind', () => {
    for (const kind of ['nope', 7, null, undefined, '__proto__']) expect(field({ ...good['readers-clear'], kind }), String(kind)).toBe('kind');
  });
  it('a witness key that is not 64 lowercase hex, a bad tool and a bad agent id are refused', () => {
    for (const key of ['AB'.repeat(32), 'a'.repeat(63), 'a'.repeat(65), 5, null, `${KEY}\n`]) expect(field({ ...good['witness'], key }), String(key)).toBe('key');
    for (const tool of ['card', 'mcp__door__', 'mcp__door__Card', 'mcp__door__1a', `mcp__door__${'a'.repeat(65)}`, 'mcp__other__card', 7, 'mcp__door__a-b']) {
      expect(field({ ...good['witness'], tool }), String(tool)).toBe('tool');
    }
    for (const agentId of ['a b', '', 'a'.repeat(65), 'a/b', 7]) expect(field({ ...good['witness'], agentId }), String(agentId)).toBe('agentId');
    expect(field({ ...good['reader-start'], agentId: 'a.b' })).toBe('agentId');
    expect(field({ ...good['reader-stop'], agentId: undefined })).toBe('agentId');
  });
  it('an over-long agent type or model, and a bad how, are refused', () => {
    expect(field({ ...good['reader-start'], agentType: 'a'.repeat(AGENT_TYPE_MAX + 1) })).toBe('agentType');
    expect(field({ ...good['reader-start'], agentType: 'a'.repeat(AGENT_TYPE_MAX) })).toBeNull();
    expect(field({ ...good['model-switch'], from: 'a'.repeat(REPORT_MODEL_MAX + 1) })).toBe('from');
    expect(field({ ...good['model-switch'], to: 'a'.repeat(REPORT_MODEL_MAX + 1) })).toBe('to');
    expect(field({ ...good['model-switch'], to: 5 })).toBe('to');
    for (const how of ['other', 7, null, undefined]) expect(field({ ...good['model-switch'], how }), String(how)).toBe('how');
  });
  it('a non-integer, non-positive or unsafe messageId is refused', () => {
    for (const messageId of [1.5, 0, -1, '12', null, Number.MAX_SAFE_INTEGER + 2, NaN]) expect(field({ ...good['picked-up'], messageId }), String(messageId)).toBe('messageId');
  });
  it('an `at` that is not a non-negative safe integer is refused, for every kind', () => {
    for (const b of Object.values(good)) for (const at of [-1, 1.5, '5', null, undefined, Number.MAX_SAFE_INTEGER + 2]) expect(field({ ...b, at }), `${String(b['kind'])} ${String(at)}`).toBe('at');
  });
});

const mem = (): DatabaseSync => {
  const db = new DatabaseSync(':memory:');
  db.exec(`CREATE TABLE continuity_hook_reports (id INTEGER PRIMARY KEY AUTOINCREMENT, sessionId TEXT NOT NULL, kind TEXT NOT NULL, key TEXT, agentId TEXT, detail TEXT, at INTEGER NOT NULL, receivedAt INTEGER NOT NULL);`);
  return db;
};
const rep = (b: Record<string, unknown>): HookReport => {
  const v = hookReportOf(b);
  if (!v.ok) throw new Error(v.field);
  return v.report;
};

describe('hookReportStore reads', () => {
  it('a missing table answers unmeasured with a detail, on every read', () => {
    const db = new DatabaseSync(':memory:');
    for (const r of [witnessesFor(db, 's', KEY), readerEventsSince(db, 's', 0), modelSwitchesSince(db, 's', 0)]) {
      expect(r.ok).toBe(false);
      expect(r.ok ? '' : r.detail).toContain('continuity_hook_reports');
    }
    expect(insertHookReport(db, 's', rep(good['readers-clear']!), 1).ok).toBe(false);
  });
  it('a stored value that does not narrow answers unmeasured, never an empty list', () => {
    const db = mem();
    db.prepare("INSERT INTO continuity_hook_reports (sessionId, kind, key, detail, at, receivedAt) VALUES ('s','model-switch',NULL,'{not json',1,2)").run();
    const r = modelSwitchesSince(db, 's', 0);
    expect(r.ok).toBe(false);
    db.prepare("INSERT INTO continuity_hook_reports (sessionId, kind, key, at, receivedAt) VALUES ('s','reader-stop',NULL,1,2)").run();
    expect(readerEventsSince(db, 's', 0).ok).toBe(false);
  });
  // Collaboration G Task 1 (spec 2026-12-01 §8): the readers' lane reads an allow list, so a kind G (or any later piece) stores
  // never reaches `readersRunning`. Before G an unknown stored kind made the read unmeasured.
  it('a stored row of a kind outside the readers never reaches readersRunning', () => {
    const db = mem();
    const raw = (kind: string, key: string | null, receivedAt: number): void => {
      db.prepare('INSERT INTO continuity_hook_reports (sessionId, kind, key, agentId, detail, at, receivedAt) VALUES (?,?,?,?,?,?,?)').run('s', kind, key, null, null, 1, receivedAt);
    };
    raw('reader-start', 'agent-1', 10);
    raw('deny', 'mail-hold', 11);
    raw('loop', '0123456789abcdef', 12);
    raw('zz-unknown', null, 13);
    raw('reader-stop', 'agent-1', 14);
    const ev = readerEventsSince(db, 's', 0);
    expect(ev.ok && ev.value.map((e) => [e.kind, e.receivedAt])).toEqual([['reader-start', 10], ['reader-stop', 14]]);
    expect(READER_EVENT_KINDS).toEqual(['reader-start', 'reader-stop', 'readers-clear']);
    const reading = readersRunningReadingOf(ev.ok ? { ok: true, value: { since: 0, events: ev.value } } : ev, 20);
    expect(reading).toEqual({ kind: 'measured', value: 0 });
  });
  it('a readers row that does not narrow is still unmeasured', () => {
    const db = mem();
    db.prepare("INSERT INTO continuity_hook_reports (sessionId, kind, key, at, receivedAt) VALUES ('s','deny','mail-hold',1,1)").run();
    db.prepare("INSERT INTO continuity_hook_reports (sessionId, kind, key, at, receivedAt) VALUES ('s','reader-start',NULL,1,2)").run();
    const ev = readerEventsSince(db, 's', 0);
    expect(ev.ok).toBe(false);
    expect(ev.ok ? '' : ev.detail).toContain('(reader-start) does not narrow');
  });
  it('witnesses, reader events and model switches round-trip, newest first, scoped by session and key', () => {
    const db = mem();
    const w = (at: number, agentId: string | null): void => { insertHookReport(db, 's', rep({ ...good['witness'], agentId, at }), 1_000 + at); };
    w(1, null); w(2, 'agent-1');
    insertHookReport(db, 'other', rep(good['witness']!), 1_100);
    insertHookReport(db, 's', rep({ ...good['witness'], key: 'cd'.repeat(32) }), 1_100);
    const ws = witnessesFor(db, 's', KEY);
    expect(ws.ok && ws.value.map((x) => [x.agentId, x.at, x.receivedAt])).toEqual([['agent-1', 2, 1_002], [null, 1, 1_001]]);
    insertHookReport(db, 's', rep(good['reader-start']!), 2_000);
    insertHookReport(db, 's', rep(good['reader-stop']!), 2_001);
    insertHookReport(db, 's', rep(good['readers-clear']!), 2_002);
    insertHookReport(db, 's', rep(good['model-switch']!), 2_003);
    const ev = readerEventsSince(db, 's', 2_001);
    expect(ev.ok && ev.value.map((x) => x.kind)).toEqual(['reader-stop', 'readers-clear']);
    const ms = modelSwitchesSince(db, 's', 0);
    expect(ms.ok && ms.value.map((x) => [x.how, x.from, x.to])).toEqual([['switched', 'model-a', 'model-b']]);
  });
  it('a deny keys on its arm and a loop on its fingerprint; a turn-end is never a row (collaboration G)', () => {
    const db = mem();
    expect(insertHookReport(db, 's', rep({ ...good['deny'], rule: 'prune', arm: 'forbidden-call' }), 10).ok).toBe(true);
    expect(insertHookReport(db, 's', rep(good['loop']!), 11).ok).toBe(true);
    const t = insertHookReport(db, 's', rep(good['turn-end']!), 12);
    expect(t.ok ? '' : t.detail).toContain('turn-end');
    expect(db.prepare('SELECT kind, key, agentId, detail FROM continuity_hook_reports ORDER BY id').all().map((r) => ({ ...r }))).toEqual([
      { kind: 'deny', key: 'forbidden-call', agentId: null, detail: '{"tool":"Bash","rule":"prune"}' },
      { kind: 'loop', key: '0123456789abcdef', agentId: null, detail: '{"n":3,"source":"deny","tool":"Bash","firstAt":1,"lastAt":4}' },
    ]);
  });
});
