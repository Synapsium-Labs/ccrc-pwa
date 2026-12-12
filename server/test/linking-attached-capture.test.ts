// Linear-hierarchy wave 8 (the one attached-issues capture, #3123): the capture, its scrub and its decisions. Linear is faked
// at `callLinear`'s FetchLike, as `linking-attached-issues.test.ts` fakes it; nothing reaches a network. Neutral data: teams
// `AAA`/`BBB`, workspaces `ws-a`/`ws-b`, `owner/repo`. Every real value below must leave the capture as a stand-in.
import { describe, expect, it } from 'vitest';
import path from 'node:path';
import { captureAttached } from '../src/linking/attachedCapture.js';
import {
  captureGrantVerdict, captureOnceVerdict, captureOwnerVerdict, captureReadyVerdict, parseAttachedCapture, scrubAttachedCapture,
  urlsStayFor, type RawCaptureInput,
} from '../src/linking/attachedCapturePolicy.js';
import type { CcrcCallDeps } from '../src/linear/ccrcCall.js';
import type { FetchLike } from '../src/linear/client.js';
import type { LinearRouteSlot } from '../src/linear/route.js';
import { readLinearStore } from '../src/linear/store.js';
import type { AttachedCapture } from '../../shared/linking.js';
import { linearServicesFake } from './linearServicesFake.js';
import { linearAnswer, RATELIMITED_ERRORS } from './linearFetchFake.js';
import { seedSlot, WS } from './linearProxyRig.js';
import { mkTmp } from './tmpHelpers.js';

const url = (n: number): string => `https://github.com/owner/repo/pull/${n}`;
const slotOf = (w: 'a' | 'b'): LinearRouteSlot =>
  ({ ref: { source: 'file', id: WS[w].id }, workspaceId: WS[w].id, urlKey: WS[w].urlKey, teamKeys: WS[w].teams.map((t) => t.key) });
const issueId = (n: number): string => `00000000-0006-4000-8000-${String(n).padStart(12, '0')}`;
const node = (n: number, team: string) => ({ issue: { id: issueId(n), identifier: `${team}-${n}`, team: { key: team } } });
const answerOf = (nodes: unknown[]) => ({ data: { attachmentsForURL: { nodes } } });
/** An `errors` body outside the closed table: its text names a real issue, its identifier and a workspace. */
const STRANGE = {
  errors: [{ message: `Internal: issue ${issueId(7)} (AAA-7) in ${WS.a.urlKey} / ${WS.a.id} failed`, extensions: { code: 'INTERNAL_ERROR' } }],
};

type Fake = { status: number; body: unknown } | 'throw';
interface Rig { deps: CcrcCallDeps; asked: { key: string; url: string }[] }
async function rig(answer: (key: string, url: string) => Fake): Promise<Rig> {
  const ccrcDir = path.join(mkTmp('ccrc-attached-capture-'), '.ccrc');
  await seedSlot(ccrcDir, 'a');
  await seedSlot(ccrcDir, 'b');
  const fx = linearServicesFake({ clock: () => 1_800_000_000_000 });
  const asked: Rig['asked'] = [];
  const fetch: FetchLike = (_u, init) => {
    const vars = (JSON.parse(init.body) as { variables: { url: string } }).variables;
    const key = init.headers['authorization'] ?? '';
    asked.push({ key, url: vars.url });
    const a = answer(key, vars.url);
    if (a === 'throw') return Promise.reject(new Error('network down'));
    return Promise.resolve(linearAnswer({ ok: a.status < 400, status: a.status, json: async () => a.body }));
  };
  return { deps: { ccrcDir, rate: fx.rate, journal: fx.journal, policy: fx.policy, fetch, now: () => 1_800_000_000_000 }, asked };
}
const ok200 = (body: unknown): Fake => ({ status: 200, body });
/** The slots as the door hands them over once their calls are granted: here each slot's taker is the one rate service itself. */
const held = (r: Rig, ...ws: Array<'a' | 'b'>) => ws.map((w) => ({ slot: slotOf(w), rate: r.deps.rate }));

/** Every real value the fixture can carry: none may survive the scrub, anywhere in the answer. */
const REAL = [
  WS.a.id, WS.b.id, WS.a.urlKey, WS.b.urlKey, WS.a.key, WS.b.key, 'AAA', 'BBB',
  ...[1, 2, 3, 5, 7, 9].map(issueId), 'AAA-1', 'AAA-2', 'AAA-3', 'AAA-7', 'BBB-5', 'BBB-9',
];
const leaks = (c: AttachedCapture): string[] => { const s = JSON.stringify(c); return REAL.filter((v) => s.includes(v)); };

const AT = 1_800_000_000_000;
/** A hand-built capture of one slot (workspace a) and one URL: the scrub is pure, so its unit cases need no Linear rig. */
const rawOf = (calls: RawCaptureInput['slots'][number]['calls'], teamKeys: readonly string[] = []): RawCaptureInput =>
  ({ urls: [url(1)], slots: [{ workspaceId: WS.a.id, urlKey: WS.a.urlKey, teamKeys, calls }] });

describe('captureAttached keeps every distinction (unlike the reader, which stops at a slot\'s first failure)', () => {
  it('asks every slot every URL and keeps, per call, the nodes or the failure word runCcrcOp answered', async () => {
    const r = await rig((key, u) => {
      if (key === WS.a.key) return u === url(1) ? ok200(answerOf([node(1, 'AAA')])) : ok200(STRANGE);
      return u === url(1) ? { status: 403, body: { errors: [] } } : ok200(RATELIMITED_ERRORS);
    });
    const raw = await captureAttached(r.deps, held(r, 'a', 'b'), [url(1), url(2)]);
    // Two slots, two URLs each, every one asked: a failure never stops the slot's next URL.
    expect(r.asked).toHaveLength(4);
    const words = raw.slots.map((s) => s.calls.map((c) => (c.outcome.ok ? 'nodes' : c.outcome.word)));
    expect(words).toEqual([['nodes', 'unreachable'], ['linear-forbidden', 'rate-limited']]);
    // Never folded to unmeasured: each failure keeps runCcrcOp's own fields, and the HTTP status of the answer it read.
    expect(raw.slots[0]!.calls[1]!.outcome).toMatchObject({ ok: false, word: 'unreachable', outsideTable: true, status: 200 });
    expect(raw.slots[1]!.calls[0]!.outcome).toMatchObject({ ok: false, word: 'linear-forbidden', status: 403 });
    expect(raw.slots[1]!.calls[1]!.outcome).toMatchObject({ ok: false, word: 'rate-limited', from: 'linear', status: 200 });
  });

  it('a slot Linear rate-limited is refused by the one rate service on its next URL, and that word is kept too', async () => {
    const r = await rig((key) => (key === WS.a.key ? ok200(RATELIMITED_ERRORS) : ok200(answerOf([]))));
    const raw = await captureAttached(r.deps, held(r, 'a', 'b'), [url(1), url(2)]);
    // Slot a's second URL never reached Linear: the share closed the slot for its wait, and the capture says so.
    expect(r.asked.filter((x) => x.key === WS.a.key)).toHaveLength(1);
    expect(raw.slots[0]!.calls.map((c) => c.outcome)).toMatchObject([
      { ok: false, word: 'rate-limited', from: 'linear' }, { ok: false, word: 'rate-limited', from: 'share' },
    ]);
    // The share answered before any call: no response, so no status.
    expect(raw.slots[0]!.calls[1]!.outcome).not.toHaveProperty('status');
    expect(raw.slots[1]!.calls.every((c) => c.outcome.ok)).toBe(true);
  });

  it('keeps the body Linear answered and its HTTP status beside the outcome, on a success and on a refused 200', async () => {
    const r = await rig((key) => (key === WS.a.key ? ok200(answerOf([node(1, 'AAA')])) : ok200(STRANGE)));
    const raw = await captureAttached(r.deps, held(r, 'a', 'b'), [url(1)]);
    expect(raw.slots[0]!.calls[0]!.outcome).toMatchObject({ ok: true, body: answerOf([node(1, 'AAA')]) });
    expect(raw.slots[1]!.calls[0]!.outcome).toMatchObject({ ok: false, body: STRANGE, status: 200 });
  });

  it('a thrown fetch keeps its word, and no body and no status', async () => {
    const r = await rig(() => 'throw');
    const raw = await captureAttached(r.deps, held(r, 'a'), [url(1)]);
    expect(raw.slots[0]!.calls[0]!.outcome).toEqual({ ok: false, word: 'unreachable', maybeSent: false });
  });
});

describe('scrubAttachedCapture', () => {
  it('leaves no real workspace id, issue id, identifier, team key or URL key, and keeps the shape', async () => {
    const r = await rig((key, u) => {
      if (key === WS.a.key) return ok200(answerOf(u === url(1) ? [node(1, 'AAA'), node(2, 'AAA')] : [node(1, 'AAA'), node(3, 'AAA')]));
      return u === url(1) ? ok200(answerOf([node(5, 'BBB'), node(9, 'AAA')])) : ok200(STRANGE);
    });
    const raw = await captureAttached(r.deps, held(r, 'a', 'b'), [url(1), url(2)]);
    const c = scrubAttachedCapture(raw, { at: AT, publicUrls: true });
    expect(leaks(c)).toEqual([]);
    expect(c.slots.map((s) => s.workspace)).toEqual(['workspace-1', 'workspace-2']);
    expect(c.slots.map((s) => s.teamKeys)).toEqual([['TEAM-A'], ['TEAM-B']]);
    const a1 = c.slots[0]!.calls[0]!;
    expect(a1).toMatchObject({ url: url(1), ok: true, nodes: [
      { issueId: 'issue-1', identifier: 'TEAM-A-1', teamKey: 'TEAM-A' },
      { issueId: 'issue-2', identifier: 'TEAM-A-2', teamKey: 'TEAM-A' },
    ] });
    // The body is the same body with the same stand-ins.
    expect((a1 as { body?: unknown }).body).toEqual(answerOf([
      { issue: { id: 'issue-1', identifier: 'TEAM-A-1', team: { key: 'TEAM-A' } } },
      { issue: { id: 'issue-2', identifier: 'TEAM-A-2', team: { key: 'TEAM-A' } } },
    ]));
    expect(c.slots[1]!.calls[1]!).toMatchObject({ ok: false, word: 'unreachable' });
    expect(c).toMatchObject({ at: AT, urls: [url(1), url(2)] });
  });

  it('the capture\'s project and taker are stand-ins: neither real value is in it', () => {
    const c = scrubAttachedCapture(rawOf([]), { at: AT, publicUrls: true });
    expect(c).toEqual({ project: 'project-1', at: AT, by: 'session-1', urls: [url(1)], slots: [{ workspace: 'workspace-1', teamKeys: [], calls: [] }] });
  });

  it('maps the same real value to the same stand-in everywhere in one answer', async () => {
    const r = await rig((key) => (key === WS.a.key
      ? ok200(answerOf([node(1, 'AAA')]))
      : ok200(answerOf([node(1, 'AAA'), node(5, 'BBB')]))));
    const raw = await captureAttached(r.deps, held(r, 'a', 'b'), [url(1), url(2)]);
    const c = scrubAttachedCapture(raw, { at: AT, publicUrls: true });
    const nodes = c.slots.flatMap((s) => s.calls.flatMap((k) => (k.ok ? k.nodes : [])));
    // Issue 1 is on both URLs in both workspaces: one stand-in each for its id, identifier and team.
    expect(new Set(nodes.filter((n) => n.teamKey === 'TEAM-A').map((n) => `${n.issueId} ${n.identifier}`))).toEqual(new Set(['issue-1 TEAM-A-1']));
    expect(nodes.filter((n) => n.teamKey === 'TEAM-B').map((n) => n.identifier)).toEqual(['TEAM-B-1', 'TEAM-B-1']);
    // Deterministic: the same input scrubs to the same answer.
    expect(scrubAttachedCapture(raw, { at: AT, publicUrls: true })).toEqual(c);
  });

  it('keeps a public repository\'s URLs as they are and replaces a private one\'s', async () => {
    const r = await rig(() => ok200(answerOf([])));
    const raw = await captureAttached(r.deps, held(r, 'a'), [url(1), 'https://github.com/Owner-X/secret.repo/pull/12']);
    expect(scrubAttachedCapture(raw, { at: AT, publicUrls: true }).urls).toEqual([url(1), 'https://github.com/Owner-X/secret.repo/pull/12']);
    const hidden = scrubAttachedCapture(raw, { at: AT, publicUrls: false });
    expect(hidden.urls).toEqual(['https://github.com/owner-1/repo-1/pull/1', 'https://github.com/owner-2/repo-2/pull/12']);
    expect(JSON.stringify(hidden)).not.toMatch(/owner\/repo|Owner-X|secret\.repo/);
  });

  it('scrubs every identifier the shaper\'s grammar accepts: a long key, an underscore key, lower case, and a key no node named', () => {
    // Review 5767's F2: the shaper accepts a lower-case team key (`eng`), so a body can carry one as its own string; it is the
    // same team as `ENG`, and takes the same stand-in. A team met first as an identifier's prefix in a string is a known word
    // for the rest of that same string too (`INFRASTRUCT-7 of INFRASTRUCT`).
    const body = { data: { attachmentsForURL: { nodes: [
      { issue: { id: issueId(1), identifier: 'PLATFORMOPS-42', team: { key: 'PLATFORMOPS' } } },
      { issue: { id: issueId(2), identifier: 'MY_TEAM-42', team: { key: 'MY_TEAM' } } },
      { issue: { id: issueId(3), identifier: 'eng-3', team: { key: 'eng' } } },
    ] }, note: 'see INFRASTRUCT-7 of INFRASTRUCT, abcdefghijklmnop-3, eng-12 and ENG-12 of team eng' } };
    const c = scrubAttachedCapture(rawOf([{ url: url(1), outcome: { ok: true, nodes: [
      { issueId: issueId(1), identifier: 'PLATFORMOPS-42', teamKey: 'PLATFORMOPS' },
      { issueId: issueId(2), identifier: 'MY_TEAM-42', teamKey: 'MY_TEAM' },
      { issueId: issueId(3), identifier: 'eng-3', teamKey: 'eng' },
    ], body } }]), { at: AT, publicUrls: true });
    const call = c.slots[0]!.calls[0]!;
    expect(call).toEqual({ url: url(1), ok: true, nodes: [
      { issueId: 'issue-1', identifier: 'TEAM-A-1', teamKey: 'TEAM-A' },
      { issueId: 'issue-2', identifier: 'TEAM-B-1', teamKey: 'TEAM-B' },
      { issueId: 'issue-3', identifier: 'TEAM-C-1', teamKey: 'TEAM-C' },
    ], body: { data: { attachmentsForURL: { nodes: [
      { issue: { id: 'issue-1', identifier: 'TEAM-A-1', team: { key: 'TEAM-A' } } },
      { issue: { id: 'issue-2', identifier: 'TEAM-B-1', team: { key: 'TEAM-B' } } },
      { issue: { id: 'issue-3', identifier: 'TEAM-C-1', team: { key: 'TEAM-C' } } },
      // A 16-character key and a team no node named each take a stand-in; ENG-12 and eng-12 are one issue, of team ENG (eng).
    ] }, note: 'see TEAM-D-1 of TEAM-D, TEAM-E-1, TEAM-C-2 and TEAM-C-2 of team TEAM-C' } } });
    expect(JSON.stringify(c)).not.toMatch(/PLATFORMOPS|MY_TEAM|INFRASTRUCT|abcdefghijklmnop|\beng\b|\bENG\b|eng-|ENG-|-42\b|-7\b/);
  });

  it('scrubs in one pass: a stand-in is never scrubbed again (a team key A never eats the A of TEAM-A)', () => {
    const body = { data: { attachmentsForURL: { nodes: [{ issue: { id: issueId(1), identifier: 'A-1', team: { key: 'A' } } }] }, note: 'A-1 in A' } };
    const c = scrubAttachedCapture(rawOf([{ url: url(1), outcome: { ok: true, nodes: [{ issueId: issueId(1), identifier: 'A-1', teamKey: 'A' }], body } }], ['A']),
      { at: AT, publicUrls: true });
    expect(c.slots[0]!.teamKeys).toEqual(['TEAM-A']);
    expect(c.slots[0]!.calls[0]).toEqual({ url: url(1), ok: true, nodes: [{ issueId: 'issue-1', identifier: 'TEAM-A-1', teamKey: 'TEAM-A' }],
      body: { data: { attachmentsForURL: { nodes: [{ issue: { id: 'issue-1', identifier: 'TEAM-A-1', team: { key: 'TEAM-A' } } }] }, note: 'TEAM-A-1 in TEAM-A' } } });
  });

  it('keeps a success body\'s data only: any other member Linear adds beside it is dropped', () => {
    const body = { ...answerOf([node(1, 'AAA')]), extensions: { note: 'free words from Linear' }, errors: [{ message: 'partial: free words' }] };
    const c = scrubAttachedCapture(rawOf([{ url: url(1), outcome: { ok: true, nodes: [{ issueId: issueId(1), identifier: 'AAA-1', teamKey: 'AAA' }], body } }]),
      { at: AT, publicUrls: true });
    expect((c.slots[0]!.calls[0] as { body?: unknown }).body).toEqual(answerOf([{ issue: { id: 'issue-1', identifier: 'TEAM-A-1', team: { key: 'TEAM-A' } } }]));
    expect(JSON.stringify(c)).not.toContain('free words');
  });

  it('keeps a failure\'s word, error codes and HTTP status only: Linear\'s free message and every other string of its body are dropped', async () => {
    const r = await rig((key) => (key === WS.a.key
      ? ok200(STRANGE)
      : { status: 400, body: { errors: [{ message: `Bad input: ${WS.b.urlKey} AAA-7`, extensions: { code: 'AAA', userPresentableMessage: 'free words' } }, { message: 'x', extensions: { code: 'not a code!' } }] } }));
    const c = scrubAttachedCapture(await captureAttached(r.deps, held(r, 'a', 'b'), [url(1)]), { at: AT, publicUrls: true });
    const strange = c.slots[0]!.calls[0]!;
    expect(strange).toEqual({ url: url(1), ok: false, word: 'unreachable', maybeSent: false, outsideTable: true, status: 200, codes: ['INTERNAL_ERROR'] });
    const bad = c.slots[1]!.calls[0]!;
    expect(bad).toMatchObject({ ok: false, status: 400 });
    // A code is kept only in its grammar, and the four kinds are scrubbed in it too: a code that is a team key is its stand-in.
    expect((bad as { codes?: string[] }).codes).toEqual(['TEAM-A']);
    for (const k of Object.keys(c.slots.flatMap((s) => s.calls).reduce((a, x) => ({ ...a, ...x }), {}))) expect(['url', 'ok', 'word', 'maybeSent', 'outsideTable', 'status', 'codes', 'retryAfterS', 'from', 'detail']).toContain(k);
    expect(JSON.stringify(c)).not.toMatch(/Internal|Bad input|free words|message|errors|"body"/);
    expect(leaks(c)).toEqual([]);
  });

  // Review 5770's F1: `_` is a word character, so a known word joined into a code by an underscore (`ENG_LIMIT`, team key `Eng`)
  // met no word border and was kept verbatim. A code with a known word as one of its underscore-separated runs is replaced whole
  // by that word's stand-in, as a code that is the word whole already was, so nothing partial of the key survives. This case
  // reds when the code takes the known-word pattern of a free string again.
  it('a code holding a known word joined by underscores, at its start, middle or end, is replaced whole by the word\'s stand-in', () => {
    const fail = (codes: string[]): RawCaptureInput['slots'][number]['calls'][number] => ({ url: url(1), outcome: {
      ok: false, word: 'linear-invalid', status: 400, body: { errors: codes.map((code) => ({ message: 'x', extensions: { code } })) },
    } });
    const raw: RawCaptureInput = { urls: [url(1)], slots: [{ workspaceId: WS.a.id, urlKey: 'wskey', teamKeys: ['Eng', 'MY_TEAM'], calls: [
      fail(['ENG_LIMIT', 'RATE_ENG_LIMIT', 'LIMIT_ENG', 'ENG', 'WSKEY_DOWN', 'MY_TEAM_LIMIT', 'ENGINE_LIMIT', 'INPUT_ERROR']),
    ] }] };
    const c = scrubAttachedCapture(raw, { at: AT, publicUrls: true });
    const codes = (c.slots[0]!.calls[0] as { codes?: string[] }).codes;
    // `ENGINE` is not the word `ENG`, and a code with no known word is kept as it is.
    expect(codes).toEqual(['TEAM-A', 'TEAM-A', 'TEAM-A', 'TEAM-A', 'workspace-1-key', 'TEAM-B', 'ENGINE_LIMIT', 'INPUT_ERROR']);
    expect(JSON.stringify(c)).not.toMatch(/ENG_|_ENG|WSKEY|wskey|MY_TEAM/i);
  });
});

describe('the capture\'s decisions', () => {
  it('urlsStayFor reads the measurement only: a repository measured public keeps its URLs, nothing else does', () => {
    expect(urlsStayFor({ state: 'measured', visibility: 'public', slug: 'owner/repo', template: 'absent', at: 1 })).toBe(true);
    expect(urlsStayFor({ state: 'measured', visibility: 'private', slug: 'owner/repo', template: 'absent', at: 1 })).toBe(false);
    expect(urlsStayFor({ state: 'unmeasured' })).toBe(false);
    expect(urlsStayFor({ state: 'failed', reason: 'gh', at: 1 })).toBe(false);
  });

  it('captureOwnerVerdict: the bound coordinator of a programme homed in the project; a read that threw says so in its detail', () => {
    const who = { byId: 'lane-a', programme: 'prog-a', project: 'project-a' };
    expect(captureOwnerVerdict(who, { coordinates: true, home: 'project-a' })).toEqual({ ok: true });
    const no = captureOwnerVerdict(who, { coordinates: false, home: 'project-a' });
    expect(no).toMatchObject({ ok: false, error: 'not-your-programme' });
    expect((no as { detail: string }).detail).toMatch(/does not coordinate/);
    const unread = captureOwnerVerdict(who, 'unmeasured');
    expect(unread).toMatchObject({ ok: false, error: 'run-unreadable' });
    expect((unread as { detail: string }).detail).not.toMatch(/does not coordinate/);
    expect((unread as { detail: string }).detail).toMatch(/could not be read/);
  });

  it('captureOnceVerdict: capture-taken with when and by whom, the stored capture only for the project it was taken for', () => {
    const KEY = 'a'.repeat(64);
    expect(captureOnceVerdict({ kind: 'absent' }, KEY)).toEqual({ ok: true });
    expect(captureOnceVerdict({ kind: 'taking', at: 5, projectKey: KEY }, KEY)).toEqual({ ok: false, error: 'capture-taken', extra: { at: 5, by: 'session-1' } });
    const capture = { project: 'project-1', at: 5, by: 'session-1', urls: [], slots: [] };
    expect(captureOnceVerdict({ kind: 'taken', at: 5, projectKey: KEY, capture }, KEY))
      .toEqual({ ok: false, error: 'capture-taken', extra: { at: 5, by: 'session-1', capture } });
    expect(captureOnceVerdict({ kind: 'taken', at: 5, projectKey: KEY, capture }, 'b'.repeat(64)))
      .toEqual({ ok: false, error: 'capture-taken', extra: { at: 5, by: 'session-1' } });
    expect(captureOnceVerdict({ kind: 'unreadable', detail: 'x' }, KEY)).toEqual({ ok: false, error: 'unavailable', extra: { detail: 'x' } });
  });

  it('captureOnceVerdict after the exclusive create (review 5767\'s A3): a race lost is capture-taken, carrying what the record shows', () => {
    const KEY = 'a'.repeat(64);
    const capture = { project: 'project-1', at: 5, by: 'session-1', urls: [], slots: [] };
    // Reserved: the record is this call's own, whatever a re-read shows.
    expect(captureOnceVerdict({ kind: 'taking', at: 9, projectKey: KEY }, KEY, 'reserved')).toEqual({ ok: true });
    // A race lost: the winner's record, with the stored capture for a caller of the same project only, as before the create.
    expect(captureOnceVerdict({ kind: 'taking', at: 5, projectKey: KEY }, KEY, 'taken')).toEqual({ ok: false, error: 'capture-taken', extra: { at: 5, by: 'session-1' } });
    expect(captureOnceVerdict({ kind: 'taken', at: 5, projectKey: KEY, capture }, KEY, 'taken'))
      .toEqual({ ok: false, error: 'capture-taken', extra: { at: 5, by: 'session-1', capture } });
    expect(captureOnceVerdict({ kind: 'taken', at: 5, projectKey: KEY, capture }, 'b'.repeat(64), 'taken'))
      .toEqual({ ok: false, error: 'capture-taken', extra: { at: 5, by: 'session-1' } });
    // The create found a record, so the capture is taken even when a re-read cannot show it (absent again, or half-written).
    expect(captureOnceVerdict({ kind: 'absent' }, KEY, 'taken')).toEqual({ ok: false, error: 'capture-taken', extra: {} });
    expect(captureOnceVerdict({ kind: 'unreadable', detail: 'x' }, KEY, 'taken')).toEqual({ ok: false, error: 'capture-taken', extra: {} });
    // A create that failed is write-failed, naming why.
    expect(captureOnceVerdict({ kind: 'absent' }, KEY, { failed: 'EACCES' }))
      .toEqual({ ok: false, error: 'write-failed', extra: { detail: 'the capture record could not be created (EACCES)' } });
  });

  it('captureGrantVerdict (review 5767\'s A5): every slot\'s calls granted, or rate-limited with the longest wait and nothing held', () => {
    const t = { ok: true as const, taker: 'taker-a' };
    expect(captureGrantVerdict([{ slot: 'a', hold: t }, { slot: 'b', hold: { ok: true, taker: 'taker-b' } }]))
      .toEqual({ ok: true, held: [{ slot: 'a', rate: 'taker-a' }, { slot: 'b', rate: 'taker-b' }] });
    const closed = captureGrantVerdict([{ slot: 'a', hold: t }, { slot: 'b', hold: { ok: false, detail: 'linear', retryAfterS: 60 } }]);
    expect(closed).toMatchObject({ ok: false, error: 'rate-limited', extra: { retryAfterS: 60 } });
    expect((closed as { extra: { detail: string } }).extra.detail).toMatch(/closed/);
    const short = captureGrantVerdict([{ slot: 'a', hold: { ok: false, detail: 'workspace', retryAfterS: 9 } }, { slot: 'b', hold: { ok: false, detail: 'linear', retryAfterS: 4 } }]);
    expect(short).toMatchObject({ ok: false, error: 'rate-limited', extra: { retryAfterS: 9 } });
    expect((short as { extra: { detail: string } }).extra.detail).toMatch(/short/);
  });

  it('parseAttachedCapture takes names in the linking doors\' identity grammar: no dot (review 5767\'s A4)', () => {
    const body = { byId: 'lane-a', byUuid: 'u-lane-a', project: 'project-a', programme: 'prog-a' };
    expect(parseAttachedCapture(body)).toEqual({ ok: true, value: body });
    for (const k of ['byId', 'byUuid', 'project', 'programme'] as const) {
      expect(parseAttachedCapture({ ...body, [k]: `${body[k]}.b` }), k).toEqual({ ok: false, field: k });
    }
  });

  it('captureReadyVerdict decides the three refusals the door used to decide inline, and the linking read that could throw', async () => {
    const ccrcDir = path.join(mkTmp('ccrc-attached-ready-'), '.ccrc');
    const empty = await readLinearStore(ccrcDir);
    await seedSlot(ccrcDir, 'a');
    const listed = await readLinearStore(ccrcDir);
    const pub = { state: 'measured', visibility: 'public', slug: 'owner/repo', template: 'absent', at: 1 } as const;
    const ready = (over: Partial<Parameters<typeof captureReadyVerdict<string>>[0]>) =>
      captureReadyVerdict<string>({ urls: [url(1)], store: listed, call: 'deps', measured: pub, ...over });
    expect(ready({ urls: null })).toMatchObject({ ok: false, error: 'no-urls' });
    expect(ready({ urls: [] })).toMatchObject({ ok: false, error: 'no-urls' });
    expect(ready({ store: null })).toMatchObject({ ok: false, error: 'unavailable' });
    expect(ready({ store: { kind: 'unreadable', code: 'EACCES' } })).toMatchObject({ ok: false, error: 'unavailable' });
    expect(ready({ store: empty })).toMatchObject({ ok: false, error: 'not-configured' });
    expect(ready({ call: null })).toMatchObject({ ok: false, error: 'unavailable' });
    expect(ready({ measured: 'unmeasured' })).toMatchObject({ ok: false, error: 'unavailable' });
    const yes = ready({});
    expect(yes).toMatchObject({ ok: true, urls: [url(1)], call: 'deps', publicUrls: true });
    expect((yes as { slots: LinearRouteSlot[] }).slots.map((s) => s.workspaceId)).toEqual([WS.a.id]);
    expect(ready({ measured: { state: 'unmeasured' } })).toMatchObject({ ok: true, publicUrls: false });
  });
});
