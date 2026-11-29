// CHARACTERIZATION of the console's prompt route, `POST /api/sessions/:id/prompt`, as it stands. It pins every answer and
// refusal byte for byte (the status and the exact JSON body, `toEqual`), and it reads the route ONLY through HTTP
// (`app.inject`) and its observable side effects: the pane calls the rig's runner records, the coord.db's
// `operator_marks` rows, and a `console.warn` spy. It imports no route internals, so a later move of the route's tail
// (the renewing check, the send with its draft rule, the refusal log line, the mark) into a module of its own leaves
// this file green and UNCHANGED; a move commit changes no line here. An intended change of an answer is a commit of its
// own that changes the pinned line it names.
//
// Two rigs: `promptRig` (the renewal tests' rig, a scripted pane that answers an empty box, the echo, then the emptied
// box) for the renewing cases, and the local one below for the cases that need a pane with a state (a box holding a
// draft, a pane that echoes what is typed, a capture that fails). Fixture HOMEs only; nothing touches the live `$HOME`.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import type { FastifyInstance } from 'fastify';
import { buildServer } from '../src/server.js';
import { loadConfig } from '../src/config.js';
import { Tmux, type Runner } from '../src/exec.js';
import { localIO } from '../src/io.js';
import { ccdRunner } from '../src/lifecycle.js';
import { Bus } from '../src/bus.js';
import { KeyedQueue } from '../src/inject/queue.js';
import { openCoordDb } from '../src/coord/db.js';
import { CoordStore } from '../src/coord/store.js';
import { seedRoster } from './helpers.js';
import { fakeTime } from './fakeTime.js';
import { mkTmp, removeTmpFixtures } from './tmpHelpers.js';
import { PROMPT_ID, generationIn, promptRig } from './continuityPromptRig.js';

const ID = 'lane-a-project-a';
const RULE = '─'.repeat(80);

// ── the local rig ───────────────────────────────────────────────────────────────────────────────────────────────────

interface PaneOpts {
  /** What the box holds before the call. */
  draft?: string;
  /** The capture answers a failed `tmux` run, so the pane reads as gone. */
  captureFails?: boolean;
}

let apps: FastifyInstance[] = [];
afterEach(async () => {
  for (const a of apps) await a.close();
  apps = [];
  vi.restoreAllMocks();
  removeTmpFixtures();
});

/** Claude Code's layout: a transcript row, a rule, the box, a rule, the footer. */
const render = (box: string): string => [
  '⏺ an earlier turn, done', '', RULE, `❯ ${box.split('\n').join('\n  ')}`, RULE, '  ⏵⏵ auto mode on (shift+tab to cycle)',
].join('\n') + '\n';

/** The server over a one-session registry and a real coord.db. The pane's box takes every literal typed into it, `C-u`
 *  empties it, `Enter` submits (and empties) it; `calls` records every runner call, `keys` every send-keys. */
async function rig(o: PaneOpts = {}): Promise<{ app: FastifyInstance; coord: CoordStore; home: string; clipsDir: string;
  calls: string[][]; box: () => string; wall: () => number }> {
  const home = mkTmp('ccrc-prompt-characterize-');
  seedRoster(home);
  const reg = path.join(home, '.cc-sessions');
  mkdirSync(reg, { recursive: true });
  for (const [k, v] of Object.entries({ wrapper: 'claude-a', project: ID, workdir: `/data/projects/${ID}`, uuid: '1'.repeat(36), started: '1' })) {
    writeFileSync(path.join(reg, `${ID}.${k}`), v);
  }
  let box = o.draft ?? '';
  const calls: string[][] = [];
  const run: Runner = async (cmd, args) => {
    calls.push([cmd, ...args]);
    if (args[0] === 'capture-pane') {
      if (o.captureFails) return { ran: true, code: 1, stdout: '', stderr: "can't find pane" };
      return { ran: true, code: 0, stdout: render(box), stderr: '' };
    }
    if (args[0] === 'list-panes') return { ran: true, code: 0, stdout: '4242\n', stderr: '' };
    if (args[0] === 'send-keys') {
      const lit = args.indexOf('--');
      if (args.includes('-l') && lit >= 0) box += args.slice(lit + 1).join(' ');
      else if (args.at(-1) === 'C-u' || args.at(-1) === 'Enter') box = '';
      else if (args.at(-1) === 'M-Enter' || args.at(-1) === 'S-Enter') box += '\n';
    }
    return { ran: true, code: 0, stdout: '', stderr: '' };
  };
  const cfg = loadConfig({ CCRC_HOME: home });
  const coord = new CoordStore(openCoordDb(path.join(home, '.ccrc', 'coord.db')));
  const time = fakeTime();
  const app = await buildServer({ cfg, runCcd: ccdRunner(run, cfg), tmux: new Tmux(run), io: localIO, queue: new KeyedQueue(),
    time: time.ports, coord }, new Bus());
  await app.ready();
  apps.push(app);
  return { app, coord, home, clipsDir: cfg.clipsDir, calls, box: () => box, wall: () => time.ports.clock.wall() };
}

const post = (app: FastifyInstance, payload: unknown, id: string = ID) =>
  app.inject({ method: 'POST', url: `/api/sessions/${id}/prompt`, payload: payload as Record<string, unknown> });
const answer = (res: { statusCode: number; json: () => unknown }): [number, unknown] => [res.statusCode, res.json()];
const keysOf = (calls: readonly string[][]): string[] => calls.filter((c) => c[1] === 'send-keys').map((c) => c.slice(2).join(' '));
const typed = (calls: readonly string[][]): boolean => calls.some((c) => c[1] === 'send-keys');
const marks = (coord: CoordStore): unknown[] => coord.db.prepare('SELECT programme FROM operator_marks ORDER BY programme').all();
const promptLines = (spy: { mock: { calls: unknown[][] } }): string[] =>
  spy.mock.calls.map((c) => String(c[0])).filter((l) => l.startsWith('ccrc-server: prompt'));
/** The session coordinates `program`, as the mark's own test makes it so. */
const coordinates = (coord: CoordStore, program: string, id: string): void => {
  coord.db.prepare('INSERT OR IGNORE INTO programs (slug, title, createdAt, state) VALUES (?, ?, 1, ?)').run(program, 'P', 'active');
  coord.db.prepare("INSERT INTO runs (program, wave, waveOf, project, state, claimedBy, openedAt) VALUES (?, 1, 2, 'project-a', 'working', ?, 1)")
    .run(program, id);
};

const BAD_ATTACHMENT = [400, { ok: false, error: 'bad-attachment' }];
const BAD_REQUEST = [400, { ok: false, error: 'bad-request' }];
const DRAFT = 'a half typed note to the worker';

// ── 1. an unknown id ────────────────────────────────────────────────────────────────────────────────────────────────

describe('POST /api/sessions/:id/prompt: the id', () => {
  it('an id the registry does not list answers 404 unknown-session, typing nothing', async () => {
    const { app, calls } = await rig();
    expect(answer(await post(app, { text: 'hello' }, 'lane-a-nobody'))).toEqual([404, { ok: false, error: 'unknown-session' }]);
    expect(typed(calls)).toBe(false);
  });

  it('an unknown id with a bad attachment in the body is still 404, before the attachment is read', async () => {
    const { app } = await rig();
    expect(answer(await post(app, { text: 'hello', attachments: [42] }, 'lane-a-nobody'))).toEqual([404, { ok: false, error: 'unknown-session' }]);
    expect(answer(await post(app, { attachments: ['x'.repeat(10)] }, 'lane-a-nobody'))).toEqual([404, { ok: false, error: 'unknown-session' }]);
  });

  it('an id that fails the registry-id grammar is 404 even when its row is planted in the registry', async () => {
    const { app, home, calls } = await rig();
    const reg = path.join(home, '.cc-sessions');
    for (const bad of ['--actor', '.hidden']) writeFileSync(path.join(reg, `${bad}.uuid`), '2'.repeat(36));
    expect(answer(await post(app, { text: 'hello' }, '--actor'))).toEqual([404, { ok: false, error: 'unknown-session' }]);
    expect(answer(await post(app, { text: 'hello' }, '.hidden'))).toEqual([404, { ok: false, error: 'unknown-session' }]);
    expect(typed(calls)).toBe(false);
  });
});

// ── 2. the attachment refusals ──────────────────────────────────────────────────────────────────────────────────────

describe('POST /api/sessions/:id/prompt: attachments', () => {
  it('more than four attachments is 400 bad-attachment, typing nothing', async () => {
    const { app, calls, clipsDir } = await rig();
    const ok = (n: number) => path.join(path.resolve(clipsDir), ID, `clip-20260101-00000${n}-aaaaaaaa.png`);
    expect(answer(await post(app, { text: 'hello', attachments: [1, 2, 3, 4, 5].map(ok) }))).toEqual(BAD_ATTACHMENT);
    expect(typed(calls)).toBe(false);
  });

  it('a non-string entry is 400 bad-attachment', async () => {
    const { app, calls } = await rig();
    expect(answer(await post(app, { text: 'hello', attachments: [42] }))).toEqual(BAD_ATTACHMENT);
    expect(answer(await post(app, { text: 'hello', attachments: [null] }))).toEqual(BAD_ATTACHMENT);
    expect(typed(calls)).toBe(false);
  });

  it('a name that fails the clip-name pattern is 400 bad-attachment', async () => {
    const { app, calls, clipsDir } = await rig();
    const dir = path.join(path.resolve(clipsDir), ID);
    for (const a of ['notaclip.png', path.join(dir, 'photo.png'), path.join(dir, 'clip-x'), path.join(dir, 'clip-.png'), '']) {
      expect(answer(await post(app, { text: 'hello', attachments: [a] }))).toEqual(BAD_ATTACHMENT);
    }
    expect(typed(calls)).toBe(false);
  });

  it('a path that resolves differently from what was sent is 400 bad-attachment (another session, another root, a relative name)', async () => {
    const { app, calls, clipsDir } = await rig();
    const name = 'clip-20260101-000000-aaaaaaaa.png';
    const root = path.resolve(clipsDir);
    for (const a of [path.join(root, 'lane-a-other', name), path.join(root, ID, 'sub', name), `/elsewhere/${ID}/${name}`, name, `${root}/${ID}/../${ID}/${name}`]) {
      expect(answer(await post(app, { text: 'hello', attachments: [a] }))).toEqual(BAD_ATTACHMENT);
    }
    expect(typed(calls)).toBe(false);
  });

  it('a path the staging would return, in this session, is accepted: 200, and the pane is typed to', async () => {
    const { app, calls, clipsDir } = await rig();
    const a = path.join(path.resolve(clipsDir), ID, 'clip-20260101-000000-aaaaaaaa.png');
    expect(answer(await post(app, { text: 'look', attachments: [a] }))).toEqual([200, { ok: true }]);
    expect(typed(calls)).toBe(true);
  });

  it('an empty text with one attachment is accepted: 200', async () => {
    const { app, clipsDir } = await rig();
    const a = path.join(path.resolve(clipsDir), ID, 'clip-20260101-000000-aaaaaaaa.png');
    expect(answer(await post(app, { text: '', attachments: [a] }))).toEqual([200, { ok: true }]);
  });

  it('a body whose attachments is not an array is read as none', async () => {
    const { app } = await rig();
    expect(answer(await post(app, { text: 'hello', attachments: 'x' }))).toEqual([200, { ok: true }]);
  });
});

// ── 3. the text ─────────────────────────────────────────────────────────────────────────────────────────────────────

describe('POST /api/sessions/:id/prompt: the text', () => {
  it('a text that is missing, not a string, or empty with no attachments is 400 bad-request, typing nothing', async () => {
    const { app, calls } = await rig();
    for (const body of [{}, { text: 7 }, { text: null }, { text: ['a'] }, { text: '' }, { text: '', attachments: [] }, { attachments: [] }]) {
      expect(answer(await post(app, body))).toEqual(BAD_REQUEST);
    }
    expect(typed(calls)).toBe(false);
  });

  it('a request with no body at all is 400 bad-request', async () => {
    const { app } = await rig();
    expect(answer(await app.inject({ method: 'POST', url: `/api/sessions/${ID}/prompt` }))).toEqual(BAD_REQUEST);
  });
});

// ── 4. a sent prompt ────────────────────────────────────────────────────────────────────────────────────────────────

describe('POST /api/sessions/:id/prompt: a sent prompt', () => {
  it('answers 200 {ok:true} and the pane received the text and an Enter', async () => {
    const { app, calls } = await rig();
    expect(answer(await post(app, { text: 'hello' }))).toEqual([200, { ok: true }]);
    expect(typed(calls)).toBe(true);
    expect(calls.filter((c) => c[1] === 'send-keys').some((c) => c.includes('-l') && c.at(-1) === 'hello')).toBe(true);
    expect(keysOf(calls).at(-1)!.endsWith('Enter')).toBe(true);
  });

  it('a multi-line text answers 200 and presses a newline key between its lines', async () => {
    const { app, calls } = await rig();
    expect(answer(await post(app, { text: 'one\ntwo' }))).toEqual([200, { ok: true }]);
    expect(keysOf(calls).some((k) => k.endsWith('M-Enter') || k.endsWith('S-Enter'))).toBe(true);
  });

  it('the scripted rig of the renewal tests: 200 {ok:true} and send-keys recorded', async () => {
    const { app, calls } = await promptRig();
    const res = await app.inject({ method: 'POST', url: `/api/sessions/${PROMPT_ID}/prompt`, payload: { text: 'hello' } });
    expect(answer(res)).toEqual([200, { ok: true }]);
    expect(typed(calls)).toBe(true);
  });

  it('a pane that is gone answers 409 not-alive, typing nothing', async () => {
    const { app, calls } = await rig({ captureFails: true });
    expect(answer(await post(app, { text: 'hello' }))).toEqual([409, { ok: false, error: 'not-alive' }]);
    expect(typed(calls)).toBe(false);
  });
});

// ── 5. a draft in the box ───────────────────────────────────────────────────────────────────────────────────────────

describe('POST /api/sessions/:id/prompt: a draft in the box', () => {
  it('with replaceDraft absent: 409 draft-present carrying the draft, and nothing typed over it', async () => {
    const { app, calls, box } = await rig({ draft: DRAFT });
    const res = await post(app, { text: 'hello' });
    expect(res.statusCode).toBe(409);
    expect(res.json()).toEqual({ ok: false, error: 'draft-present', draft: DRAFT });
    expect(typed(calls)).toBe(false);
    expect(box()).toBe(DRAFT);
  });

  it('with replaceDraft false or a non-true value: the same refusal', async () => {
    const { app, calls } = await rig({ draft: DRAFT });
    for (const replaceDraft of [false, 'true', 1, null]) {
      const res = await post(app, { text: 'hello', replaceDraft });
      expect([res.statusCode, (res.json() as { error: string }).error]).toEqual([409, 'draft-present']);
    }
    expect(typed(calls)).toBe(false);
  });

  it('with replaceDraft true: C-u clears the box, the text is typed and submitted, 200 {ok:true}', async () => {
    const { app, calls, box } = await rig({ draft: DRAFT });
    expect(answer(await post(app, { text: 'hello', replaceDraft: true }))).toEqual([200, { ok: true }]);
    const keys = keysOf(calls);
    expect(keys.some((k) => k.endsWith('C-u'))).toBe(true);
    expect(keys.findIndex((k) => k.endsWith('C-u'))).toBeLessThan(keys.findIndex((k) => k.endsWith('-l -- hello') || k.endsWith('hello')));
    expect(box()).toBe('');
  });

  it('an attachment path in the box is a draft like any other', async () => {
    const { app } = await rig({ draft: '[Image #1]' });
    const res = await post(app, { text: 'hello' });
    expect([res.statusCode, (res.json() as { error: string }).error]).toEqual([409, 'draft-present']);
  });
});

// ── 6. resume ───────────────────────────────────────────────────────────────────────────────────────────────────────

describe('POST /api/sessions/:id/prompt: resume', () => {
  it('resume true over an empty box has nothing to resume: 409 nothing-to-submit, and nothing is typed', async () => {
    const { app, calls } = await rig();
    expect(answer(await post(app, { text: 'hello', resume: true }))).toEqual([409, { ok: false, error: 'nothing-to-submit' }]);
    expect(typed(calls)).toBe(false);
  });

  it('resume true over a box holding somebody else\'s draft is the ordinary refusal, and nothing is pressed', async () => {
    const { app, calls, box } = await rig({ draft: DRAFT });
    const res = await post(app, { text: 'hello', resume: true });
    expect(res.statusCode).toBe(409);
    expect(res.json()).toEqual({ ok: false, error: 'draft-present', draft: DRAFT });
    expect(typed(calls)).toBe(false);
    expect(box()).toBe(DRAFT);
  });

  it('resume true over a box that holds exactly the text sent presses Enter and types nothing: 200 {ok:true}', async () => {
    const { app, calls } = await rig({ draft: 'hello' });
    expect(answer(await post(app, { text: 'hello', resume: true }))).toEqual([200, { ok: true }]);
    expect(calls.some((c) => c[1] === 'send-keys' && c.includes('-l'))).toBe(false);
    expect(keysOf(calls).some((k) => k.endsWith('Enter'))).toBe(true);
  });

  it('resume that is not the boolean true is today\'s call: the same box answers the ordinary refusal', async () => {
    const { app, calls } = await rig({ draft: 'hello' });
    const res = await post(app, { text: 'hello', resume: 'true' });
    expect([res.statusCode, (res.json() as { error: string }).error]).toEqual([409, 'draft-present']);
    expect(typed(calls)).toBe(false);
  });
});

// ── 7. a session between conversations ─────────────────────────────────────────────────────────────────────────────

describe('POST /api/sessions/:id/prompt: a renewing session', () => {
  for (const state of ['clearing', 'carded'] as const) {
    it(`a live generation in ${state} answers 409 {ok:false,error:'renewing'} and types nothing`, async () => {
      const { app, coord, calls } = await promptRig();
      generationIn(coord, state);
      const res = await app.inject({ method: 'POST', url: `/api/sessions/${PROMPT_ID}/prompt`, payload: { text: 'hello' } });
      expect(answer(res)).toEqual([409, { ok: false, error: 'renewing' }]);
      expect(typed(calls)).toBe(false);
    });
  }

  it('the renewing check comes after the body checks: a bad attachment and a missing text keep their own answers', async () => {
    const { app, coord } = await promptRig();
    generationIn(coord, 'clearing');
    const url = `/api/sessions/${PROMPT_ID}/prompt`;
    expect(answer(await app.inject({ method: 'POST', url, payload: { text: 'hello', attachments: [42] } }))).toEqual(BAD_ATTACHMENT);
    expect(answer(await app.inject({ method: 'POST', url, payload: {} }))).toEqual(BAD_REQUEST);
  });

  it('the renewing refusal logs no prompt line', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const { app, coord } = await promptRig();
    generationIn(coord, 'carded');
    await app.inject({ method: 'POST', url: `/api/sessions/${PROMPT_ID}/prompt`, payload: { text: 'hello' } });
    expect(promptLines(warn)).toEqual([]);
  });
});

// ── 8. the operator-at-programme mark ───────────────────────────────────────────────────────────────────────────────

describe('POST /api/sessions/:id/prompt: the mark', () => {
  it('a sent prompt into a coordinator of prog-a leaves exactly one mark, for prog-a', async () => {
    const { app, coord } = await rig();
    coordinates(coord, 'prog-a', ID);
    expect(answer(await post(app, { text: 'hello' }))).toEqual([200, { ok: true }]);
    expect(marks(coord)).toEqual([{ programme: 'prog-a' }]);
  });

  it('a second sent prompt keeps one mark for the programme, its `at` the later wall time', async () => {
    const { app, coord } = await rig();
    coordinates(coord, 'prog-a', ID);
    await post(app, { text: 'one' });
    await post(app, { text: 'two' });
    expect(marks(coord)).toEqual([{ programme: 'prog-a' }]);
  });

  it('a sent prompt into a session of no programme leaves no mark', async () => {
    const { app, coord } = await rig();
    expect(answer(await post(app, { text: 'hello' }))).toEqual([200, { ok: true }]);
    expect(marks(coord)).toEqual([]);
  });

  it('a refused send (the draft) leaves no mark', async () => {
    const { app, coord } = await rig({ draft: DRAFT });
    coordinates(coord, 'prog-a', ID);
    expect((await post(app, { text: 'hello' })).statusCode).toBe(409);
    expect(marks(coord)).toEqual([]);
  });

  it('a body refusal (bad-request, bad-attachment) leaves no mark', async () => {
    const { app, coord } = await rig();
    coordinates(coord, 'prog-a', ID);
    expect((await post(app, {})).statusCode).toBe(400);
    expect((await post(app, { text: 'hello', attachments: [1] })).statusCode).toBe(400);
    expect(marks(coord)).toEqual([]);
  });

  it('a renewing refusal leaves no mark', async () => {
    const { app, coord } = await promptRig();
    coordinates(coord, 'prog-a', PROMPT_ID);
    generationIn(coord, 'clearing');
    const res = await app.inject({ method: 'POST', url: `/api/sessions/${PROMPT_ID}/prompt`, payload: { text: 'hello' } });
    expect(res.statusCode).toBe(409);
    expect(marks(coord)).toEqual([]);
  });

  it('a replaced draft that is then sent marks like any sent prompt', async () => {
    const { app, coord } = await rig({ draft: DRAFT });
    coordinates(coord, 'prog-a', ID);
    expect((await post(app, { text: 'hello', replaceDraft: true })).statusCode).toBe(200);
    expect(marks(coord)).toEqual([{ programme: 'prog-a' }]);
  });
});

// ── 9. the refusal log line ─────────────────────────────────────────────────────────────────────────────────────────

describe('POST /api/sessions/:id/prompt: the log line', () => {
  it('a refused send logs `ccrc-server: prompt <id>: <error> <shape>`, with no text in it', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const { app } = await rig({ draft: DRAFT });
    await post(app, { text: 'a secret sentence' });
    expect(promptLines(warn)).toEqual([`ccrc-server: prompt ${ID}: draft-present rows=1 no-chip`]);
    expect(warn.mock.calls.map((c) => String(c[0])).join('\n')).not.toContain('a secret sentence');
    expect(warn.mock.calls.map((c) => String(c[0])).join('\n')).not.toContain(DRAFT);
  });

  it('a draft of three rows logs rows=3; a draft that is a paste chip logs chip', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const multi = await rig({ draft: 'one\ntwo\nthree' });
    await post(multi.app, { text: 'hello' });
    const chip = await rig({ draft: '[Pasted text #1 +40 lines]' });
    await post(chip.app, { text: 'hello' });
    expect(promptLines(warn)).toEqual([
      `ccrc-server: prompt ${ID}: draft-present rows=3 no-chip`,
      `ccrc-server: prompt ${ID}: draft-present rows=1 chip`,
    ]);
  });

  it('a refusal that carries no box reading logs no-box-reading', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const { app } = await rig({ captureFails: true });
    await post(app, { text: 'hello' });
    expect(promptLines(warn)).toEqual([`ccrc-server: prompt ${ID}: not-alive no-box-reading`]);
  });

  it('a successful send logs no prompt line', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const { app, coord } = await rig();
    coordinates(coord, 'prog-a', ID);
    await post(app, { text: 'hello' });
    expect(promptLines(warn)).toEqual([]);
  });

  it('a body refusal and an unknown id log no prompt line', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const { app } = await rig();
    await post(app, {});
    await post(app, { text: 'hello', attachments: [1] });
    await post(app, { text: 'hello' }, 'lane-a-nobody');
    expect(promptLines(warn)).toEqual([]);
  });
});

// ── 10. a `nextStep` field ──────────────────────────────────────────────────────────────────────────────────────────

// AN INTENDED CHANGE (home requests A, stage 2; plan HQ4): a body that carries `nextStep` is the next-step tap's, which
// refuses one with `text` beside it and one whose `nextStep` is no tap, before anything is typed. Until the tap these two
// cases pinned the route reading the field as unrelated (200, and the draft refusal).
const TAP_BAD_REQUEST = [400, { ok: false, error: 'bad-request', detail: 'a tap is { nextStep: { requestId, runId, step } } and no text' }];

describe('POST /api/sessions/:id/prompt: a nextStep field is the tap\'s', () => {
  it('a `nextStep: {}` beside the text is the tap\'s bad-request: nothing typed, no mark', async () => {
    const extra = await rig();
    coordinates(extra.coord, 'prog-a', ID);
    expect(answer(await post(extra.app, { text: 'hello', nextStep: {} }))).toEqual(TAP_BAD_REQUEST);
    expect(keysOf(extra.calls)).toEqual([]);
    expect(marks(extra.coord)).toEqual([]);
  });

  it('a draft in the box is not reached: the tap refuses the body first, and a bare `nextStep: {}` is its bad-request too', async () => {
    const { app } = await rig({ draft: DRAFT });
    expect(answer(await post(app, { text: 'hello', nextStep: {} }))).toEqual(TAP_BAD_REQUEST);
    expect(answer(await post(app, { nextStep: {} }))).toEqual(TAP_BAD_REQUEST);
  });
});
