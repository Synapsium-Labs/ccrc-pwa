// The next-step tap (Overlord W2 home requests A, plan `docs/superpowers/plans/2026-11-16-overlord-w2/w2-home-requests.md` Task 3,
// HQ4 to HQ7): `server/src/coord/nextStepTap.ts` and its branch in the console's prompt route, `POST /api/sessions/:id/prompt`
// with `{ nextStep: { requestId, runId, step } }`.
//
// LAYER 1 runs the module alone: a one-route Fastify app calls `tapNextStep(ports, req.body, reply)` over plain stub ports that
// record every `send` and `stampNews` call. LAYER 2 goes through the real server (`buildServer`) over a real coord.db and a
// scripted tmux runner, so the branch in `server.ts`, `promptSession` (the known id, `renewing`, the draft rule, the mark) and
// the store's news writer are exercised together. Fixture HOMEs only; neutral names only (this repository is public).
//
// Each refusal's status is read from `REFUSAL_STATUS` (`shared/refusal.ts`), never spelled here.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { parsedFile } from './scan/symbols.js';
import { ts } from './scan/parse.js';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import fastify, { type FastifyInstance } from 'fastify';
import { buildServer } from '../src/server.js';
import { loadConfig } from '../src/config.js';
import { Tmux, type Runner } from '../src/exec.js';
import { localIO } from '../src/io.js';
import { ccdRunner } from '../src/lifecycle.js';
import { Bus } from '../src/bus.js';
import { KeyedQueue } from '../src/inject/queue.js';
import { openCoordDb } from '../src/coord/db.js';
import { CoordStore } from '../src/coord/store.js';
import type { PromptSessionAnswer } from '../src/inject/promptSession.js';
import { nextStepTapBodyOf, nextStepTapPorts, tapNextStep, type NextStepTapPorts } from '../src/coord/nextStepTap.js';
import type { RequestNewsStamp } from '../src/coord/overlordRequestStore.js';
import { NEXT_STEP_MAP, NEXT_STEPS, nextStepPrompt, type NextStep } from '../../shared/nextSteps.js';
import { REQUEST_STATES, isTerminalRequestState } from '../../shared/overlordRequests.js';
import { REFUSAL_STATUS } from '../../shared/refusal.js';
import { seedRoster } from './helpers.js';
import { fakeTime } from './fakeTime.js';
import { mkTmp, removeTmpFixtures } from './tmpHelpers.js';
import { PROMPT_ID, generationIn } from './continuityPromptRig.js';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const REPO = path.join(HERE, '..', '..');

/** The one status `REFUSAL_STATUS` gives a word. `no-owner` and `no-coordinator` are rows of the tap's own refusal set, which
 *  the shared table gains with the tap; until then this reads `undefined`, and the case fails by name. */
const statusOf = (word: string): number | undefined => (REFUSAL_STATUS as Record<string, number | undefined>)[word];

let apps: FastifyInstance[] = [];
afterEach(async () => {
  for (const a of apps) await a.close();
  apps = [];
  vi.restoreAllMocks();
  removeTmpFixtures();
});

// ═════════════════════════════════════════════════════════════════════════════════════════════════════════════════════
// LAYER 1: the module over stub ports
// ═════════════════════════════════════════════════════════════════════════════════════════════════════════════════════

const OWNER = 'prog-a';
const COORDINATOR = 'lane-b-coordinator';
const WORKER = 'lane-a-project-a';
const NOW = 1_786_000_123_456;

interface Rig {
  readonly ports: NextStepTapPorts;
  readonly sends: { sessionId: string; text: string }[];
  readonly stamps: { requestId: number; line: string; at: number }[];
  readonly warns: string[];
  /** Every read of the store, in order: a refusal that must read nothing leaves this empty. */
  readonly reads: string[];
}
type PortOverrides = Partial<{
  request: NextStepTapPorts['request']; runsForRequest: NextStepTapPorts['runsForRequest'];
  coordinatorOf: NextStepTapPorts['coordinatorOf']; prNumberOf: NextStepTapPorts['prNumberOf'];
  runProgramme: NextStepTapPorts['runProgramme'];
  send: (sessionId: string, text: string) => PromptSessionAnswer; stampNews: NextStepTapPorts['stampNews'];
}>;

/** Request 42 is owned by `prog-a`, in progress; its run 7 carries it with the worker session whose PR is #123; `prog-a`'s
 *  coordinator is `lane-b-coordinator`; a send succeeds and a stamp stamps. Each port may be replaced. */
function stub(o: PortOverrides = {}): Rig {
  const sends: Rig['sends'] = [];
  const stamps: Rig['stamps'] = [];
  const warns: string[] = [];
  const reads: string[] = [];
  const ports: NextStepTapPorts = {
    request: (id) => { reads.push(`request ${id}`); return o.request ? o.request(id) : id === 42 ? { state: 'in-progress', owner: OWNER } : 'absent'; },
    runsForRequest: (id, programme) => {
      reads.push(`runs ${id} ${programme}`);
      return o.runsForRequest ? o.runsForRequest(id, programme) : [{ id: 7, sessionId: WORKER }];
    },
    runProgramme: (id) => { reads.push(`run ${id}`); return o.runProgramme ? o.runProgramme(id) : id === 7 ? { programme: OWNER } : 'absent'; },
    coordinatorOf: (programme) => { reads.push(`coordinator ${programme}`); return o.coordinatorOf ? o.coordinatorOf(programme) : programme === OWNER ? COORDINATOR : null; },
    prNumberOf: (sid) => { reads.push(`pr ${sid}`); return o.prNumberOf ? o.prNumberOf(sid) : sid === WORKER ? 123 : null; },
    send: async (sessionId, text) => { sends.push({ sessionId, text }); return o.send ? o.send(sessionId, text) : { ok: true }; },
    stampNews: (requestId, line, at) => { stamps.push({ requestId, line, at }); return o.stampNews ? o.stampNews(requestId, line, at) : 'stamped'; },
    now: () => NOW,
    warn: (l) => { warns.push(l); },
  };
  return { ports, sends, stamps, warns, reads };
}

/** A one-route app whose handler is the module, as `server.ts`'s branch is. The path's `:id` is ignored by the handler. */
async function tapApp(ports: NextStepTapPorts): Promise<FastifyInstance> {
  const app = fastify({ logger: false });
  app.post('/api/sessions/:id/prompt', async (req, reply) => tapNextStep(ports, req.body, reply));
  await app.ready();
  apps.push(app);
  return app;
}
async function tap(rig: Rig, body: unknown, id = 'lane-z-unlisted'): Promise<{ status: number; body: Record<string, unknown> }> {
  const app = await tapApp(rig.ports);
  const res = await app.inject({ method: 'POST', url: `/api/sessions/${id}/prompt`, payload: body as Record<string, unknown> });
  return { status: res.statusCode, body: res.json() as Record<string, unknown> };
}
const tapBody = (step: NextStep = 'fix-checks', over: Record<string, unknown> = {}) => ({ nextStep: { requestId: 42, runId: 7, step, ...over } });
const nothingDone = (rig: Rig): void => { expect(rig.sends).toEqual([]); expect(rig.stamps).toEqual([]); };

describe('the next-step tap: a sent tap', () => {
  const TEXTS: Record<NextStep, string> = {
    'fix-checks': 'Fix the checks (request 42, run 7, PR #123).',
    'address-comments': 'Address the comments (request 42, run 7, PR #123).',
    'land-it': 'Land it (request 42, run 7, PR #123).',
  };
  for (const step of NEXT_STEPS) {
    it(`${step}: sends the one fixed text to the owner's coordinator, stamps the step's news at now(), answers 200`, async () => {
      const rig = stub();
      const out = await tap(rig, tapBody(step));
      expect(out).toEqual({ status: 200, body: { ok: true, sentTo: COORDINATOR, step, newsStamped: true } });
      expect(rig.sends).toEqual([{ sessionId: COORDINATOR, text: TEXTS[step] }]);
      expect(rig.sends[0]!.text).toBe(nextStepPrompt(step, { requestId: 42, runId: 7, pr: 123 }));
      expect(rig.stamps).toEqual([{ requestId: 42, line: NEXT_STEP_MAP[step].news, at: NOW }]);
      expect(rig.warns).toEqual([]);
    });
  }

  it("the 'Land it' text is literally `Land it (request 42, run 7, PR #123).`", async () => {
    const rig = stub();
    await tap(rig, tapBody('land-it'));
    expect(rig.sends.map((s) => s.text)).toEqual(['Land it (request 42, run 7, PR #123).']);
  });

  it("reads the owner's coordinator and the request's runs by the request's own owner", async () => {
    const rig = stub();
    await tap(rig, tapBody());
    expect(rig.reads).toEqual(['request 42', `coordinator ${OWNER}`, `runs 42 ${OWNER}`, `pr ${WORKER}`]);
  });

  it('a run whose session has no pull-request reading: the text says `PR not measured` in its place', async () => {
    const rig = stub({ prNumberOf: () => null });
    const out = await tap(rig, tapBody('fix-checks'));
    expect(out.status).toBe(200);
    expect(rig.sends.map((s) => s.text)).toEqual([nextStepPrompt('fix-checks', { requestId: 42, runId: 7, pr: null })]);
    expect(rig.sends[0]!.text).toBe('Fix the checks (request 42, run 7, PR not measured).');
  });

  it('a run with no session: `PR not measured`, and the watcher is not asked about any session', async () => {
    const rig = stub({ runsForRequest: () => [{ id: 7, sessionId: null }] });
    const out = await tap(rig, tapBody('land-it'));
    expect(out.status).toBe(200);
    expect(rig.sends.map((s) => s.text)).toEqual(['Land it (request 42, run 7, PR not measured).']);
    expect(rig.reads.some((r) => r.startsWith('pr '))).toBe(false);
  });

  it("the path's :id plays no part: the owner's coordinator is the target for any id, even the worker's or an unlisted one", async () => {
    for (const id of [WORKER, COORDINATOR, 'lane-z-unlisted', 'x']) {
      const rig = stub();
      const out = await tap(rig, tapBody(), id);
      expect(out.body).toMatchObject({ ok: true, sentTo: COORDINATOR });
      expect(rig.sends.map((s) => s.sessionId)).toEqual([COORDINATOR]);
    }
  });

  it('the tap names the run it was taken on, among several runs of the request', async () => {
    const rig = stub({ runsForRequest: () => [{ id: 7, sessionId: WORKER }, { id: 9, sessionId: 'lane-a-project-b' }],
      prNumberOf: (sid) => (sid === 'lane-a-project-b' ? 456 : 123) });
    await tap(rig, tapBody('fix-checks', { runId: 9 }));
    expect(rig.sends.map((s) => s.text)).toEqual(['Fix the checks (request 42, run 9, PR #456).']);
  });

  it('sends even when the request offers no step: no decider is asked (in progress, no pull-request fact of any kind)', async () => {
    // Every fact `nextStepFor` reads is absent: no PR, no queue word, no review. The tap still goes, because the operator chose it.
    const rig = stub({ prNumberOf: () => null, runsForRequest: () => [{ id: 7, sessionId: null }] });
    for (const step of NEXT_STEPS) {
      const out = await tap(rig, tapBody(step));
      expect(out.status).toBe(200);
    }
    expect(rig.sends.length).toBe(NEXT_STEPS.length);
  });

  it('answers the same for every non-terminal request state this build knows', async () => {
    for (const state of REQUEST_STATES.filter((s) => !isTerminalRequestState(s))) {
      const rig = stub({ request: () => ({ state, owner: OWNER }) });
      expect((await tap(rig, tapBody())).status, state).toBe(200);
      expect(rig.sends.length, state).toBe(1);
    }
  });
});

describe('the next-step tap: tapTargetOf refusals, each sending and stamping nothing', () => {
  const refused = async (rig: Rig, word: string, body: unknown = tapBody()): Promise<Record<string, unknown>> => {
    const out = await tap(rig, body);
    expect(statusOf(word), `REFUSAL_STATUS has a row for ${word}`).toEqual(expect.any(Number));
    expect(out.status).toBe(statusOf(word));
    expect(out.body).toMatchObject({ ok: false, error: word });
    nothingDone(rig);
    return out.body;
  };

  it('not-found: the request is absent', async () => {
    const rig = stub({ request: () => 'absent' });
    const body = await refused(rig, 'not-found');
    expect(body).toEqual({ ok: false, error: 'not-found' });
    expect(rig.reads).toEqual(['request 42']);
  });

  for (const state of REQUEST_STATES.filter(isTerminalRequestState)) {
    it(`no-owner: a request in the terminal state ${state}, even with an owner and a coordinator`, async () => {
      const rig = stub({ request: () => ({ state, owner: OWNER }) });
      const body = await refused(rig, 'no-owner');
      expect(typeof body.detail).toBe('string');
      expect(rig.reads.some((r) => r.startsWith('runs'))).toBe(false);
    });
  }

  it('no-owner: a request with owner null', async () => {
    const rig = stub({ request: () => ({ state: 'received', owner: null }) });
    const body = await refused(rig, 'no-owner');
    expect(typeof body.detail).toBe('string');
    expect(rig.reads).toEqual(['request 42']);
  });

  it('no-coordinator: the owner programme has no coordinator', async () => {
    const rig = stub({ coordinatorOf: () => null });
    const body = await refused(rig, 'no-coordinator');
    expect(typeof body.detail).toBe('string');
    expect(rig.reads).toEqual(['request 42', `coordinator ${OWNER}`]);
  });

  it('unmeasured: a request state this build does not know (and is not folded into no-owner)', async () => {
    for (const state of ['mystery', '', 'DONE', 'in_progress']) {
      const rig = stub({ request: () => ({ state, owner: OWNER }) });
      const out = await tap(rig, tapBody());
      expect(out.status, state).toBe(statusOf('unmeasured'));
      expect(out.body, state).toMatchObject({ ok: false, error: 'unmeasured' });
      nothingDone(rig);
    }
    expect(statusOf('unmeasured')).toBe(502);
  });

  it('the statuses of the tap\'s own words are the table\'s: not-found and the two new words are conflicts or absences, never a 5xx', () => {
    expect(statusOf('not-found')).toBe(404);
    expect(statusOf('no-owner')).toBe(409);
    expect(statusOf('no-coordinator')).toBe(409);
  });
});

describe('the next-step tap: bad-request, sending nothing', () => {
  const bad = async (body: unknown, rig: Rig = stub()): Promise<Record<string, unknown>> => {
    const out = await tap(rig, body);
    expect(out.status).toBe(statusOf('bad-request'));
    expect(out.status).toBe(400);
    expect(out.body).toMatchObject({ ok: false, error: 'bad-request' });
    nothingDone(rig);
    return out.body;
  };

  it('a body with both text and nextStep, whatever the text is', async () => {
    for (const text of ['hello', '', null, 7]) {
      const rig = stub();
      await bad({ text, ...tapBody() }, rig);
      expect(rig.reads, `text ${String(text)}`).toEqual([]);
    }
  });

  it('an unknown step, a step of another type, no step', async () => {
    for (const step of ['merge-it', 'Fix the checks', '', 'toString', 'constructor', '__proto__', 7, null, ['fix-checks'], {}]) {
      await bad(tapBody('fix-checks', { step }));
    }
    await bad({ nextStep: { requestId: 42, runId: 7 } });
  });

  it('a requestId or runId that is not a positive integer: zero, negative, fractional, a string, null, missing, unsafe', async () => {
    for (const bogus of [0, -1, -42, 1.5, '42', '7', null, true, [42], {}, 1e21]) {
      await bad(tapBody('fix-checks', { requestId: bogus }));
      await bad(tapBody('fix-checks', { runId: bogus }));
    }
    await bad({ nextStep: { runId: 7, step: 'fix-checks' } });
    await bad({ nextStep: { requestId: 42, step: 'fix-checks' } });
    // an integer JSON parses to an unsafe double
    const unsafe = await tapApp(stub().ports);
    const res = await unsafe.inject({ method: 'POST', url: '/api/sessions/x/prompt', headers: { 'content-type': 'application/json' },
      payload: '{"nextStep":{"requestId":9007199254740993,"runId":7,"step":"fix-checks"}}' });
    expect(res.statusCode).toBe(400);
  });

  it('a nextStep that is not an object: a string, a number, an array, null, true', async () => {
    for (const nextStep of ['fix-checks', 42, [], [{ requestId: 42, runId: 7, step: 'fix-checks' }], null, true]) {
      await bad({ nextStep });
    }
  });

  it('a body that is not an object at all', async () => {
    const rig = stub();
    const app = await tapApp(rig.ports);
    for (const payload of ['null', '[]', '7', '"x"']) {
      const res = await app.inject({ method: 'POST', url: '/api/sessions/x/prompt', headers: { 'content-type': 'application/json' }, payload });
      expect(res.statusCode, payload).toBe(400);
      expect((res.json() as { error: string }).error, payload).toBe('bad-request');
    }
    expect(rig.reads).toEqual([]);
    nothingDone(rig);
  });

  it('a runId that is not among the request\'s runs: the detail names both ids, and nothing is sent or stamped', async () => {
    const rig = stub();
    const body = await bad(tapBody('fix-checks', { runId: 99 }), rig);
    expect(String(body.detail)).toContain('99');
    expect(String(body.detail)).toContain('42');
    expect(rig.reads).toEqual(['request 42', `coordinator ${OWNER}`, `runs 42 ${OWNER}`, 'run 99']);
  });

  // Review 4322, F3: a run that carries the request for its earlier owner is a stale read, not a body the caller got wrong.
  it('a run that carries the request for the programme that owned it before: its own detail, to read the request again', async () => {
    const rig = stub({
      runProgramme: (id) => (id === 7 ? { programme: 'prog-b' } : 'absent'),
      runsForRequest: (id, programme) => (programme === 'prog-b' ? [{ id: 7, sessionId: WORKER }] : [{ id: 8, sessionId: WORKER }]),
    });
    const body = await bad(tapBody(), rig);
    expect(String(body.detail)).toBe('run 7 carries request 42 for the programme that owned it before; read the request again');
    expect(rig.reads).toEqual(['request 42', `coordinator ${OWNER}`, `runs 42 ${OWNER}`, 'run 7', 'runs 42 prog-b']);
  });

  it('a request that has no run at all is the same refusal', async () => {
    const rig = stub({ runsForRequest: () => [] });
    const body = await bad(tapBody(), rig);
    expect(String(body.detail)).toMatch(/run 7.*request 42/);
  });
});

describe('the next-step tap: a store read that throws', () => {
  const unreadable = async (o: PortOverrides, readsAfter: string[]): Promise<void> => {
    const rig = stub(o);
    const out = await tap(rig, tapBody());
    expect(out.status).toBe(statusOf('unmeasured'));
    expect(out.body).toMatchObject({ ok: false, error: 'unmeasured' });
    expect(typeof out.body.detail).toBe('string');
    nothingDone(rig);
    expect(rig.reads).toEqual(readsAfter);
  };
  const boom = (): never => { throw new Error('database is locked'); };

  it('request: unmeasured', () => unreadable({ request: boom }, ['request 42']));
  it('coordinatorOf: unmeasured', () => unreadable({ coordinatorOf: boom }, ['request 42', `coordinator ${OWNER}`]));
  it('runsForRequest: unmeasured', () => unreadable({ runsForRequest: boom }, ['request 42', `coordinator ${OWNER}`, `runs 42 ${OWNER}`]));
  // Review 4342, E: the earlier-owner read has its own failure scope. Its two mutants are killed by name.
  it('the earlier-owner read, runProgramme throwing: unmeasured, never a 500 (kills "the try and catch removed")', () =>
    unreadable({ runsForRequest: () => [], runProgramme: boom }, ['request 42', `coordinator ${OWNER}`, `runs 42 ${OWNER}`, 'run 7']));
  it('the earlier-owner read, its second runsForRequest throwing: unmeasured, never bad-request (kills "earlier forced false" and "the try and catch removed")', () =>
    unreadable({
      runProgramme: () => ({ programme: 'prog-b' }),
      runsForRequest: (_id, programme) => (programme === 'prog-b' ? boom() : []),
    }, ['request 42', `coordinator ${OWNER}`, `runs 42 ${OWNER}`, 'run 7', 'runs 42 prog-b']));
  it('the detail never carries the store\'s own message', async () => {
    const rig = stub({ request: boom });
    const out = await tap(rig, tapBody());
    expect(JSON.stringify(out.body)).not.toContain('database is locked');
  });
});

describe('the next-step tap: what the send answers', () => {
  const answering = (answer: PromptSessionAnswer): Rig => stub({ send: () => answer });

  it('unknown-session: 404 with the send\'s own body, nothing stamped', async () => {
    const rig = answering({ ok: false, error: 'unknown-session' });
    expect(await tap(rig, tapBody())).toEqual({ status: 404, body: { ok: false, error: 'unknown-session' } });
    expect(rig.sends.length).toBe(1);
    expect(rig.stamps).toEqual([]);
    expect(rig.warns).toEqual([]);
  });

  it('renewing: the `renewing` refusal at its table status, nothing stamped', async () => {
    const rig = answering({ ok: false, error: 'renewing' });
    const out = await tap(rig, tapBody());
    expect(out.status).toBe(statusOf('renewing'));
    expect(out.body).toMatchObject({ ok: false, error: 'renewing' });
    expect(rig.stamps).toEqual([]);
  });

  it('a draft in the coordinator\'s box: 409 with the send\'s body (draft included), nothing stamped', async () => {
    const answer = { ok: false as const, error: 'draft-present' as const, draft: 'a half typed note' };
    const rig = answering(answer);
    expect(await tap(rig, tapBody())).toEqual({ status: 409, body: answer });
    expect(rig.stamps).toEqual([]);
  });

  for (const error of ['not-alive', 'dialog-open', 'draft-clear-failed', 'verify-failed', 'enter-ignored'] as const) {
    it(`${error}: 409 with the send's body, nothing stamped`, async () => {
      const rig = answering({ ok: false, error });
      expect(await tap(rig, tapBody())).toEqual({ status: 409, body: { ok: false, error } });
      expect(rig.stamps).toEqual([]);
      expect(rig.sends.length).toBe(1);
    });
  }
});

describe('the next-step tap: the news stamp after a sent prompt', () => {
  const line = (word: string): string => `ccrc-server: next-step tap: request 42 run 7: news ${word}`;

  it('a stamp that throws: 200 newsStamped false, the prompt sent once, one warn line of ids and words, no text', async () => {
    const rig = stub({ stampNews: () => { throw new Error('disk I/O error: Fix the checks'); } });
    const out = await tap(rig, tapBody('fix-checks'));
    expect(out).toEqual({ status: 200, body: { ok: true, sentTo: COORDINATOR, step: 'fix-checks', newsStamped: false } });
    expect(rig.sends.length).toBe(1);
    expect(rig.stamps.length).toBe(1);
    expect(rig.warns).toEqual([line('failed')]);
    const warned = rig.warns.join('\n');
    expect(warned).not.toContain(NEXT_STEP_MAP['fix-checks'].news);
    expect(warned).not.toContain(rig.sends[0]!.text);
    expect(warned).not.toContain('Fix the checks');
    expect(warned).not.toContain('disk I/O');
  });

  for (const stamp of ['closed', 'absent', 'not-in-transaction'] as const satisfies readonly RequestNewsStamp[]) {
    it(`a stamp answering ${stamp}: 200 newsStamped false, sent once, one warn line naming the word`, async () => {
      const rig = stub({ stampNews: () => stamp });
      const out = await tap(rig, tapBody('land-it'));
      expect(out).toEqual({ status: 200, body: { ok: true, sentTo: COORDINATOR, step: 'land-it', newsStamped: false } });
      expect(rig.sends.length).toBe(1);
      expect(rig.warns).toEqual([line(stamp)]);
    });
  }

  it('a stamp that stamps logs nothing; the stamp happens after the send, never before', async () => {
    const order: string[] = [];
    const rig = stub({ send: () => { order.push('send'); return { ok: true }; }, stampNews: () => { order.push('stamp'); return 'stamped'; } });
    await tap(rig, tapBody());
    expect(order).toEqual(['send', 'stamp']);
    expect(rig.warns).toEqual([]);
  });
});

describe('nextStepTapBodyOf', () => {
  it('reads a tap', () => {
    expect(nextStepTapBodyOf({ nextStep: { requestId: 42, runId: 7, step: 'land-it' } })).toEqual({ requestId: 42, runId: 7, step: 'land-it' });
  });
  it('ignores fields it does not read, inside the nextStep and beside it (never an attachments or replaceDraft)', () => {
    expect(nextStepTapBodyOf({ nextStep: { requestId: 1, runId: 2, step: 'fix-checks', extra: 'x' }, replaceDraft: true, attachments: [] }))
      .toEqual({ requestId: 1, runId: 2, step: 'fix-checks' });
  });
  it('never carries words from the body into the tap', () => {
    const t = nextStepTapBodyOf({ nextStep: { requestId: 1, runId: 2, step: 'fix-checks', prompt: 'rm -rf', text: 'x' } });
    expect(Object.keys(t!).sort()).toEqual(['requestId', 'runId', 'step']);
  });
  it('is null for a text beside the nextStep, in any form (the own-property test, not the value)', () => {
    const tapBodyOnly = { nextStep: { requestId: 1, runId: 2, step: 'fix-checks' } };
    for (const text of ['hello', '', null, undefined, 0]) expect(nextStepTapBodyOf({ ...tapBodyOnly, text })).toBeNull();
  });
  it('is null for an unknown step, and for non-positive, fractional, string or unsafe ids', () => {
    const t = (over: Record<string, unknown>) => nextStepTapBodyOf({ nextStep: { requestId: 1, runId: 2, step: 'fix-checks', ...over } });
    expect(t({ step: 'nope' })).toBeNull();
    expect(t({ step: undefined })).toBeNull();
    for (const v of [0, -1, 0.5, '1', null, undefined, NaN, Infinity, Number.MAX_SAFE_INTEGER + 2]) {
      expect(t({ requestId: v }), `requestId ${String(v)}`).toBeNull();
      expect(t({ runId: v }), `runId ${String(v)}`).toBeNull();
    }
    expect(t({ requestId: Number.MAX_SAFE_INTEGER })).not.toBeNull();
  });
  it('is null for anything that is not an object with an object nextStep', () => {
    for (const b of [null, undefined, 7, 'x', true, [], [{ nextStep: {} }], {}, { nextStep: null }, { nextStep: [] }, { nextStep: 'fix-checks' }, { nextStep: 3 }]) {
      expect(nextStepTapBodyOf(b), JSON.stringify(b)).toBeNull();
    }
  });
});

describe('nextStepTapPorts', () => {
  const rest = (): Pick<NextStepTapPorts, 'prNumberOf' | 'send' | 'now' | 'warn'> => ({
    prNumberOf: () => 123, send: async () => ({ ok: true }), now: () => NOW, warn: () => {},
  });

  it('with no coordination store every store read throws, so a tap answers unmeasured and sends nothing', async () => {
    const sends: string[] = [];
    const ports = nextStepTapPorts(undefined, { ...rest(), send: async (s, t) => { sends.push(`${s}: ${t}`); return { ok: true }; } });
    expect(() => ports.request(42)).toThrow();
    expect(() => ports.runsForRequest(42, OWNER)).toThrow();
    expect(() => ports.coordinatorOf(OWNER)).toThrow();
    expect(() => ports.stampNews(42, 'x', 1)).toThrow();
    const out = await tap({ ports, sends: [], stamps: [], warns: [], reads: [] }, tapBody());
    expect(out.status).toBe(statusOf('unmeasured'));
    expect(out.body).toMatchObject({ ok: false, error: 'unmeasured' });
    expect(sends).toEqual([]);
  });

  it('the rest of the ports pass through as given', () => {
    const r = rest();
    const ports = nextStepTapPorts(undefined, r);
    expect(ports.prNumberOf).toBe(r.prNumberOf);
    expect(ports.send).toBe(r.send);
    expect(ports.now).toBe(r.now);
    expect(ports.warn).toBe(r.warn);
  });

  it('over a real store: the reads answer the rows, and the stamp writes the news in its own transaction without a revision', () => {
    const coord = new CoordStore(openCoordDb(path.join(mkTmp('ccrc-next-step-ports-'), 'coord.db')));
    seedProgramme(coord, OWNER, COORDINATOR, 42, WORKER);
    const ports = nextStepTapPorts(coord, rest());
    expect(ports.request(42)).toMatchObject({ state: 'in-progress', owner: OWNER });
    expect(ports.request(43)).toBe('absent');
    expect(ports.coordinatorOf(OWNER)).toBe(COORDINATOR);
    expect(ports.coordinatorOf('prog-b')).toBeNull();
    expect(ports.runsForRequest(42, OWNER).map((r) => r.sessionId)).toEqual([WORKER]);
    expect(ports.runsForRequest(42, 'prog-b')).toEqual([]);
    const runId = ports.runsForRequest(42, OWNER)[0]!.id;
    expect(ports.runProgramme(runId)).toEqual({ programme: OWNER });
    expect(ports.runProgramme(runId + 1000)).toBe('absent');
    // Review 4342, E: a run row the store cannot read throws from the adapter, which the tap answers as unmeasured.
    coord.db.prepare("UPDATE runs SET wave = 'not-a-number' WHERE id = ?").run(runId);
    expect(() => ports.runProgramme(runId)).toThrow();
    expect(ports.stampNews(42, 'a line', NOW)).toBe('stamped');
    expect(requestRow(coord, 42)).toMatchObject({ news: 'a line', lastNewsAt: NOW, revision: 0 });
    expect(ports.stampNews(43, 'a line', NOW)).toBe('absent');
    coord.db.prepare("UPDATE overlord_requests SET state = 'done' WHERE id = 42").run();
    expect(ports.stampNews(42, 'later', NOW + 1)).toBe('closed');
    expect(requestRow(coord, 42)).toMatchObject({ news: 'a line', lastNewsAt: NOW });
  });
});

describe('the next-step tap: censuses of its source', () => {
  // Keyed on the shared parse (`scan/symbols.ts#parsedFile`, `scan/parse.ts`), never on the module's raw text, so a comment
  // or a reformatted line can neither satisfy nor break a pin.
  const TAP = parsedFile('server/src/coord/nextStepTap.ts');
  /** Every string literal of the module, from its syntax tree (comments are not nodes). */
  const strings = ((): string[] => {
    const out: string[] = [];
    const walk = (n: ts.Node): void => { if (ts.isStringLiteralLike(n)) out.push(n.text); ts.forEachChild(n, walk); };
    walk(ts.createSourceFile(TAP.path, TAP.text, ts.ScriptTarget.Latest, true));
    return out;
  })();
  const sends = TAP.calls.filter((c) => c.name === 'send');

  it("never spells 'not-found', 'no-owner' or 'no-coordinator' as a string literal: the refusal set is tapTargetOf's alone", () => {
    expect(strings.filter((w) => w === 'not-found' || w === 'no-owner' || w === 'no-coordinator')).toEqual([]);
    expect(TAP.calls.some((c) => c.callee === 'tapTargetOf')).toBe(true);
  });

  it('its one text send is `ports.send(<session>, nextStepPrompt(...))`, and every other `.send(` is a reply\'s', () => {
    const portSends = sends.filter((c) => c.callee === 'ports.send');
    expect(portSends.length).toBe(1);
    expect(portSends[0]!.args[1]!.text).toMatch(/^nextStepPrompt\(/);
    for (const c of sends.filter((x) => x.callee !== 'ports.send')) expect(c.head, c.callee).toBe('reply');
  });

  it('writes the stamp from the step table, never from the body: `NEXT_STEP_MAP[tap.step].news`', () => {
    const stamps = TAP.calls.filter((c) => c.callee === 'ports.stampNews');
    expect(stamps.map((c) => c.args.map((a) => a.text))).toEqual([['tap.requestId', 'NEXT_STEP_MAP[tap.step].news', 'ports.now()']]);
  });
});

describe('the coordinator skill: the Land it sentence', () => {
  it("wave-lifecycle-5b-landing.md carries the operator's 'Land it' prompt line, exactly", () => {
    const text = readFileSync(path.join(REPO, 'ccd', 'coordinator-skill', 'references', 'wave-lifecycle-5b-landing.md'), 'utf8');
    const line = "An operator's 'Land it (request N, run R, PR #P)' prompt asks for the normal landing gate for that run: re-measure the wave-done, rule on the review report, and enqueue by the repository's route. It never bypasses review or the verdict.";
    expect(text.split('\n')).toContain(line);
    expect(text.split('\n').filter((l) => l === line).length).toBe(1);
  });
});

// ═════════════════════════════════════════════════════════════════════════════════════════════════════════════════════
// LAYER 2: through the real server
// ═════════════════════════════════════════════════════════════════════════════════════════════════════════════════════

const REQUEST_ID = 42;
const RULE = '─'.repeat(80);
const U1 = '1'.repeat(36);
/** The coordinator of `prog-a` is `PROMPT_ID`: the renewal rig's `generationIn` writes a generation for that id. */
const COORD_ID = PROMPT_ID;
const OTHER_ID = 'lane-a-project-a';

/** Claude Code's layout: a transcript row, a rule, the box, a rule, the footer. */
const render = (box: string): string => [
  '⏺ an earlier turn, done', '', RULE, `❯ ${box.split('\n').join('\n  ')}`, RULE, '  ⏵⏵ auto mode on (shift+tab to cycle)',
].join('\n') + '\n';

/** Insert programme `prog`, its coordinator run claimed by `coordinator` and one work run carrying request `requestId` with
 *  `worker` as its session; the request is owned by `prog` and in progress. Returns the work run's id. */
function seedProgramme(coord: CoordStore, prog: string, coordinator: string, requestId: number, worker: string): number {
  const db = coord.db;
  db.prepare("INSERT INTO overlord_requests (id, origin, summary, owner, state, openedAt) VALUES (?, 'overlord', 'a request', ?, 'in-progress', 1)")
    .run(requestId, prog);
  db.prepare('INSERT OR IGNORE INTO programs (slug, title, createdAt, state) VALUES (?, ?, 1, ?)').run(prog, 'P', 'active');
  db.prepare("INSERT INTO runs (program, wave, waveOf, project, state, claimedBy, openedAt) VALUES (?, 1, 2, 'project-a', 'working', ?, 1)")
    .run(prog, coordinator);
  const r = db.prepare("INSERT INTO runs (program, wave, waveOf, project, state, claimedBy, sessionId, requestId, openedAt) VALUES (?, 2, 2, 'project-a', 'working', ?, ?, ?, 2)")
    .run(prog, coordinator, worker, requestId);
  return Number(r.lastInsertRowid);
}
const requestRow = (coord: CoordStore, id: number): Record<string, unknown> =>
  coord.db.prepare('SELECT news, lastNewsAt, revision, state, owner FROM overlord_requests WHERE id = ?').get(id) as Record<string, unknown>;
const marks = (coord: CoordStore): unknown[] => coord.db.prepare('SELECT programme, at FROM operator_marks ORDER BY programme').all();
const count = (coord: CoordStore, table: string): number =>
  Number((coord.db.prepare(`SELECT COUNT(*) AS n FROM ${table}`).get() as { n: number }).n);
const hasTable = (coord: CoordStore, name: string): boolean =>
  coord.db.prepare("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = ?").get(name) !== undefined;

interface Rig2 {
  readonly app: FastifyInstance; readonly coord: CoordStore; readonly runId: number; readonly wall: () => number;
  /** Every runner call. */
  readonly calls: string[][];
  /** The literal text typed into a session's pane, joined in order; absent when nothing was typed there. */
  readonly typedInto: (id: string) => string | undefined;
  readonly sessionsTyped: () => string[];
  readonly boxOf: (id: string) => string;
}
interface Rig2Opts {
  /** The registry lists the coordinator (default true). */
  listCoordinator?: boolean;
  /** A draft in the coordinator's box before the call. */
  draft?: string;
}

/** The server over a registry of two sessions (the coordinator and one other) and a real coord.db seeded with `prog-a`. Each
 *  pane's box takes the literals typed into it, `C-u` empties it, `Enter` submits (and empties) it. */
async function rig2(o: Rig2Opts = {}): Promise<Rig2> {
  const home = mkTmp('ccrc-next-step-tap-');
  seedRoster(home);
  const reg = path.join(home, '.cc-sessions');
  mkdirSync(reg, { recursive: true });
  const listed = [OTHER_ID, ...(o.listCoordinator === false ? [] : [COORD_ID])];
  for (const id of listed) {
    for (const [k, v] of Object.entries({ wrapper: 'claude-a', project: id, workdir: `/data/projects/${id}`, uuid: U1, started: '1' })) {
      writeFileSync(path.join(reg, `${id}.${k}`), v);
    }
  }
  const boxes = new Map<string, string>();
  const literals = new Map<string, string[]>();
  const calls: string[][] = [];
  const targetOf = (args: readonly string[]): string => args[args.indexOf('-t') + 1] ?? '';
  const idOf = (target: string): string => target.replace(/^=cc-/, '').replace(/:$/, '');
  if (o.draft !== undefined) boxes.set(COORD_ID, o.draft);
  const run: Runner = async (cmd, args) => {
    calls.push([cmd, ...args]);
    const id = idOf(targetOf(args));
    if (args[0] === 'capture-pane') return { ran: true, code: 0, stdout: render(boxes.get(id) ?? ''), stderr: '' };
    if (args[0] === 'list-panes') return { ran: true, code: 0, stdout: '4242\n', stderr: '' };
    if (args[0] === 'send-keys') {
      const lit = args.indexOf('--');
      if (args.includes('-l') && lit >= 0) {
        const text = args.slice(lit + 1).join(' ');
        boxes.set(id, (boxes.get(id) ?? '') + text);
        literals.set(id, [...(literals.get(id) ?? []), text]);
      } else if (args.at(-1) === 'C-u' || args.at(-1) === 'Enter') boxes.set(id, '');
      else if (args.at(-1) === 'M-Enter' || args.at(-1) === 'S-Enter') boxes.set(id, (boxes.get(id) ?? '') + '\n');
    }
    return { ran: true, code: 0, stdout: '', stderr: '' };
  };
  const cfg = loadConfig({ CCRC_HOME: home });
  const coord = new CoordStore(openCoordDb(path.join(home, '.ccrc', 'coord.db')));
  const runId = seedProgramme(coord, OWNER, COORD_ID, REQUEST_ID, OTHER_ID);
  const time = fakeTime();
  const app = await buildServer({ cfg, runCcd: ccdRunner(run, cfg), tmux: new Tmux(run), io: localIO, queue: new KeyedQueue(),
    time: time.ports, coord }, new Bus());
  await app.ready();
  apps.push(app);
  return {
    app, coord, runId, wall: () => time.ports.clock.wall(), calls,
    typedInto: (id) => literals.get(id)?.join(''),
    sessionsTyped: () => [...literals.keys()],
    boxOf: (id) => boxes.get(id) ?? '',
  };
}

const post = (r: Rig2, payload: unknown, id: string = OTHER_ID) =>
  r.app.inject({ method: 'POST', url: `/api/sessions/${id}/prompt`, payload: payload as Record<string, unknown> });
const answer = (res: { statusCode: number; json: () => unknown }): [number, unknown] => [res.statusCode, res.json()];
/** A tap on request 42 and the run that carries it in this rig (the second run: the coordinator's own is the first). */
const tapFor = (r: Rig2, step: NextStep = 'fix-checks', over: Record<string, unknown> = {}) => tapBody(step, { runId: r.runId, ...over });
const keyPresses = (calls: readonly string[][]): number => calls.filter((c) => c[1] === 'send-keys').length;

describe('POST /api/sessions/:id/prompt with { nextStep }: the tap through the real server', () => {
  it('types the fixed text into the owner\'s coordinator, answers { ok, sentTo, step, newsStamped }, stamps the news and leaves the revision', async () => {
    const r = await rig2();
    const before = requestRow(r.coord, REQUEST_ID);
    expect(before).toMatchObject({ news: null, lastNewsAt: null, revision: 0 });
    const res = await post(r, tapFor(r, 'fix-checks'));
    expect(answer(res)).toEqual([200, { ok: true, sentTo: COORD_ID, step: 'fix-checks', newsStamped: true }]);
    // The watcher holds no reading in this rig, so the run's pull request is not measured.
    expect(r.typedInto(COORD_ID)).toBe(`Fix the checks (request ${REQUEST_ID}, run ${r.runId}, PR not measured).`);
    expect(r.typedInto(COORD_ID)).toBe(nextStepPrompt('fix-checks', { requestId: REQUEST_ID, runId: r.runId, pr: null }));
    expect(r.sessionsTyped()).toEqual([COORD_ID]);
    expect(requestRow(r.coord, REQUEST_ID)).toEqual({ ...before, news: NEXT_STEP_MAP['fix-checks'].news, lastNewsAt: r.wall() });
  });

  for (const step of NEXT_STEPS) {
    it(`${step}: its own text and its own news line`, async () => {
      const r = await rig2();
      expect(answer(await post(r, tapBody(step, { runId: r.runId })))[1]).toEqual({ ok: true, sentTo: COORD_ID, step, newsStamped: true });
      expect(r.typedInto(COORD_ID)).toBe(nextStepPrompt(step, { requestId: REQUEST_ID, runId: r.runId, pr: null }));
      expect(requestRow(r.coord, REQUEST_ID)).toMatchObject({ news: NEXT_STEP_MAP[step].news, lastNewsAt: r.wall(), revision: 0 });
    });
  }

  it('the run is the one the tap names: a run that does not carry the request is 400 bad-request, nothing typed or stamped', async () => {
    const r = await rig2();
    const res = await post(r, tapFor(r, 'fix-checks', { runId: 1 })); // run 1 is the coordinator's own run, carrying no request
    expect(res.statusCode).toBe(statusOf('bad-request'));
    expect(res.json()).toMatchObject({ ok: false, error: 'bad-request' });
    expect(keyPresses(r.calls)).toBe(0);
    expect(requestRow(r.coord, REQUEST_ID)).toMatchObject({ news: null, lastNewsAt: null });
  });

  it("with :id naming a different listed session than the owner's coordinator, the tap still goes to the coordinator", async () => {
    const r = await rig2();
    const res = await post(r, tapFor(r, 'land-it'), OTHER_ID);
    expect(answer(res)).toEqual([200, { ok: true, sentTo: COORD_ID, step: 'land-it', newsStamped: true }]);
    expect(r.sessionsTyped()).toEqual([COORD_ID]);
    expect(r.typedInto(OTHER_ID)).toBeUndefined();
  });

  // Review 4322, F5: one real server per case, so each stays inside the default case budget on a loaded box.
  for (const [label, id] of [['the coordinator itself', COORD_ID], ['an id the registry does not list', 'lane-z-unlisted']] as const) {
    it(`with :id naming ${label}, the tap goes to the coordinator all the same`, async () => {
      const r = await rig2();
      expect(answer(await post(r, tapFor(r, 'fix-checks'), id))[0]).toBe(200);
      expect(r.sessionsTyped()).toEqual([COORD_ID]);
    });
  }

  it('a coordinator whose registry row is gone: 404 unknown-session, nothing typed, nothing stamped', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const r = await rig2({ listCoordinator: false });
    expect(answer(await post(r, tapFor(r)))).toEqual([404, { ok: false, error: 'unknown-session' }]);
    expect(keyPresses(r.calls)).toBe(0);
    expect(requestRow(r.coord, REQUEST_ID)).toMatchObject({ news: null, lastNewsAt: null, revision: 0 });
    expect(marks(r.coord)).toEqual([]);
    expect(warn.mock.calls.map((c) => String(c[0])).filter((l) => l.includes('next-step'))).toEqual([]);
  });

  for (const state of ['clearing', 'carded'] as const) {
    it(`a coordinator in a ${state} renewal: the renewing refusal, nothing typed, nothing stamped, no mark`, async () => {
      const r = await rig2();
      generationIn(r.coord, state);
      const res = await post(r, tapFor(r));
      expect(res.statusCode).toBe(statusOf('renewing'));
      expect(res.json()).toEqual({ ok: false, error: 'renewing' });
      expect(keyPresses(r.calls)).toBe(0);
      expect(requestRow(r.coord, REQUEST_ID)).toMatchObject({ news: null, lastNewsAt: null, revision: 0 });
      expect(marks(r.coord)).toEqual([]);
    });
  }

  it('a draft in the coordinator\'s box: 409 draft-present, the draft left alone, nothing stamped, no mark, one countable log line without text', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const draft = 'a half typed note to the worker';
    const r = await rig2({ draft });
    const res = await post(r, tapFor(r, 'fix-checks'));
    expect(res.statusCode).toBe(409);
    expect(res.json()).toEqual({ ok: false, error: 'draft-present', draft });
    expect(keyPresses(r.calls)).toBe(0);
    expect(r.boxOf(COORD_ID)).toBe(draft);
    expect(requestRow(r.coord, REQUEST_ID)).toMatchObject({ news: null, lastNewsAt: null, revision: 0 });
    expect(marks(r.coord)).toEqual([]);
    const lines = warn.mock.calls.map((c) => String(c[0]));
    expect(lines.filter((l) => l.startsWith('ccrc-server: prompt'))).toEqual([`ccrc-server: prompt ${COORD_ID}: draft-present rows=1 no-chip`]);
    expect(lines.join('\n')).not.toContain('Fix the checks');
  });

  it('after a tap into prog-a\'s coordinator, operator_marks holds prog-a\'s mark, once', async () => {
    const r = await rig2();
    expect(marks(r.coord)).toEqual([]);
    expect((await post(r, tapFor(r, 'fix-checks'))).statusCode).toBe(200);
    expect(marks(r.coord)).toEqual([{ programme: OWNER, at: r.wall() }]);
  });

  it('a second tap keeps one mark for the programme, and the later news line replaces the earlier', async () => {
    const r = await rig2();
    expect((await post(r, tapFor(r, 'fix-checks'))).statusCode).toBe(200);
    expect((await post(r, tapFor(r, 'land-it'))).statusCode).toBe(200);
    expect(marks(r.coord)).toEqual([{ programme: OWNER, at: r.wall() }]);
    expect(requestRow(r.coord, REQUEST_ID)).toMatchObject({ news: NEXT_STEP_MAP['land-it'].news, revision: 0 });
    expect(r.typedInto(COORD_ID)).toBe(
      `Fix the checks (request ${REQUEST_ID}, run ${r.runId}, PR not measured).Land it (request ${REQUEST_ID}, run ${r.runId}, PR not measured).`);
  });

  it('writes no operator_messages row and no mail or inbox row', async () => {
    const r = await rig2();
    const mailBefore = [count(r.coord, 'mail'), count(r.coord, 'mail_deliveries')];
    const messagesBefore = hasTable(r.coord, 'operator_messages') ? count(r.coord, 'operator_messages') : 0;
    expect((await post(r, tapFor(r, 'address-comments'))).statusCode).toBe(200);
    expect([count(r.coord, 'mail'), count(r.coord, 'mail_deliveries')]).toEqual(mailBefore);
    expect(mailBefore).toEqual([0, 0]);
    expect(hasTable(r.coord, 'operator_messages') ? count(r.coord, 'operator_messages') : 0).toBe(messagesBefore);
  });

  it('refusals of the module answer through the route: an unknown request is 404, a terminal one is no-owner, nothing typed', async () => {
    const r = await rig2();
    const absent = await post(r, { nextStep: { requestId: 999, runId: r.runId, step: 'fix-checks' } });
    expect(absent.statusCode).toBe(statusOf('not-found'));
    expect(absent.json()).toEqual({ ok: false, error: 'not-found' });
    r.coord.db.prepare("UPDATE overlord_requests SET state = 'done' WHERE id = ?").run(REQUEST_ID);
    const ended = await post(r, tapFor(r, 'fix-checks', { runId: r.runId }));
    expect(ended.statusCode).toBe(statusOf('no-owner'));
    expect(ended.json()).toMatchObject({ ok: false, error: 'no-owner' });
    expect(keyPresses(r.calls)).toBe(0);
  });

  it('a body that carries a nextStep and no valid tap is 400 bad-request, whatever else it carries, and types nothing', async () => {
    const r = await rig2();
    for (const body of [{ nextStep: {} }, { nextStep: null }, { nextStep: 'fix-checks' }, { text: 'hello', nextStep: tapFor(r).nextStep },
      { text: 'hello', nextStep: {} }]) {
      expect(answer(await post(r, body))).toEqual([400, expect.objectContaining({ ok: false, error: 'bad-request' })]);
    }
    expect(keyPresses(r.calls)).toBe(0);
  });

  it('a body without nextStep takes today\'s path: the typed prompt answers {ok:true}, types the text, marks the programme, stamps no news', async () => {
    const r = await rig2();
    expect(answer(await post(r, { text: 'hello' }, COORD_ID))).toEqual([200, { ok: true }]);
    expect(r.typedInto(COORD_ID)).toBe('hello');
    expect(marks(r.coord)).toEqual([{ programme: OWNER, at: r.wall() }]);
    expect(requestRow(r.coord, REQUEST_ID)).toMatchObject({ news: null, lastNewsAt: null });
    // and an id the registry does not list is still 404 on the typed path
    expect(answer(await post(r, { text: 'hello' }, 'lane-z-unlisted'))).toEqual([404, { ok: false, error: 'unknown-session' }]);
  });
});
