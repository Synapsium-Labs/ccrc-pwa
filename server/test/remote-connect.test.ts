import { describe, it, expect, vi, afterEach } from 'vitest';
import { chmodSync, mkdirSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import net from 'node:net';
import path from 'node:path';
import v8 from 'node:v8';
import vm from 'node:vm';
import { WebSocketServer, type WebSocket } from 'ws';
import type { RunningAgent } from '../../agent/src/server.js';
import { connectFleet, FleetClient, readReadyOps, type ConnectedFleet } from '../src/remote/client.js';
import { LinkNotSentError } from '../src/remote/errors.js';
import { MAX_CAP_WORDS } from '../../shared/api.js';
import { AGENT_BOOT_ID, AGENT_BOX_NAMES, AGENT_MACHINE_ID, TEST_PEER_SEAMS, TOKEN, bootAgent, connectToAgent, makeFixture, type RemoteFixture } from './remoteHelpers.js';
import { hostDigest } from '../../shared/host-identity.mjs';

describe('connectFleet — connection lifecycle', () => {
  let agent: RunningAgent | undefined;
  let fixture: RemoteFixture | undefined;
  let fleet: ConnectedFleet | undefined;

  afterEach(async () => {
    await fleet?.close();
    fleet = undefined;
    if (agent) await agent.close();
    agent = undefined;
    if (fixture) {
      rmSync(fixture.home, { recursive: true, force: true });
      rmSync(fixture.projectsRoot, { recursive: true, force: true });
    }
    fixture = undefined;
  });

  it('reaches connected:true with downSince:null after a good handshake', async () => {
    fixture = makeFixture();
    agent = await bootAgent(fixture);
    fleet = connectToAgent(agent.port);

    // `rosterFp: null` and `build: null` against a REAL agent, not a fake: the
    // fixture home has neither `~/.ccrc/accounts.sh` nor `~/.ccrc/build.json`,
    // so the agent omits both fields and the client records no evidence for
    // either. Absence-permits, proven across the actual wire. WHOLE-OBJECT
    // equality on purpose — a field added to `FleetState` and never populated
    // by `onReady` fails here, which is the only check that does not depend on
    // someone remembering to assert the new field.
    //
    // `observedEpoch: null`, not omitted and not `undefined`: unlike
    // `rosterFp`/`build`, a real agent NEVER omits this field — the fixture
    // home has no `~/.cc-sessions/pool-epoch`, so `readObservedEpoch` answers
    // "never synced" (`null`), sent on the wire explicitly, not "no evidence".
    // `agentOps: ['update', 'token-sync', 'account', 'disk', 'pressure', 'testbox', 'testbox-tools-sync', 'testbox-admin', 'backup', 'readdir-mtimes', 'models', 'testbox-capture', 'overlord-history']`: the REAL agent advertises the ops it
    // answers beyond the closed set (design 2026-09-20 §10, programme wave 5
    // Task 2; `token-sync` from box-token lifecycle wave 1, spec 4.4; `account`
    // from the accounts plan's A8, spec §13.2; `disk` from D-6614; `pressure`
    // the host-pressure read of #1170; `testbox` and `testbox-tools-sync` from the test box plan's TB9, D-7411; the
    // eleventh word is the models op, D-8688), read
    // through `readReadyOps`. This literal read `[]` while the agent sent
    // no `ops`; a ready frame that stops sending the word reds HERE — §18 "an
    // agent without the op is never sent it", on the agent's side.
    await vi.waitFor(
      () => expect(fleet!.state).toEqual({
        connected: true, downSince: null, ccdVerbs: [], rosterFp: null, build: null, observedEpoch: null,
        authorityWitness: { kind: 'nothing' },
        // Overlord W2r PR 4: the fixture's box names, through their one reader.
        boxNames: { kind: 'names', names: AGENT_BOX_NAMES },
        agentOps: ['update', 'token-sync', 'account', 'disk', 'pressure', 'testbox', 'testbox-tools-sync', 'testbox-admin', 'backup', 'readdir-mtimes', 'models', 'testbox-capture', 'witness', 'overlord-history'],
        // Overlord W1, the isolation word: the report of the booted agent's synthetic ids under the bearer, and the peer
        // measured over the test seams (loopback is local; the tables are unreadable there, so the uid is unmeasured).
        hostReport: { uid: process.getuid?.() ?? 'unmeasured', machine: hostDigest(TOKEN, 'machine', AGENT_MACHINE_ID), boot: hostDigest(TOKEN, 'boot', AGENT_BOOT_ID) },
        peer: { locality: 'local', uid: 'unmeasured' },
        readySerial: 1,
      }),
      { timeout: 3000 });
  });

  it('notifies onStateChange listeners as connectivity flips', async () => {
    fixture = makeFixture();
    agent = await bootAgent(fixture);
    fleet = connectToAgent(agent.port);

    const seen: Array<{ connected: boolean; downSince: number | null }> = [];
    const unsub = fleet.onStateChange((s) => seen.push({ ...s }));
    await vi.waitFor(() => expect(fleet!.state.connected).toBe(true), { timeout: 3000 });
    unsub();

    expect(seen.some((s) => s.connected === true)).toBe(true);
  });

  it('a bad token surfaces as a fatal (never-connects, permanently down) state', async () => {
    fixture = makeFixture();
    agent = await bootAgent(fixture);
    fleet = connectToAgent(agent.port, { token: 'totally-wrong-token' });

    await vi.waitFor(
      () => expect(fleet!.state.connected).toBe(false),
      { timeout: 3000 },
    );
    // Give it a couple of retry cycles — it must keep failing, never flip true.
    await new Promise((r) => setTimeout(r, 250));
    expect(fleet.state.connected).toBe(false);
    expect(fleet.state.downSince).not.toBeNull();
  });

  it('close() stops reconnect attempts and settles cleanly', async () => {
    fixture = makeFixture();
    agent = await bootAgent(fixture);
    fleet = connectToAgent(agent.port);
    await vi.waitFor(() => expect(fleet!.state.connected).toBe(true), { timeout: 3000 });

    await fleet.close();
    // A request issued after close() must reject rather than hang or resurrect the socket.
    await expect(fleet.runner('tmux', ['has-session', '-t', 'cc-nope'])).resolves.toMatchObject({ code: 1 });
    fleet = undefined; // already closed — afterEach shouldn't double-close
  });

  it('records the agent-advertised ccd verbs on the fleet state', async () => {
    fixture = makeFixture();
    const bin = path.join(fixture.home, '.local', 'bin');
    mkdirSync(bin, { recursive: true });
    writeFileSync(path.join(bin, 'ccd'), '#!/bin/sh\n[ "$1" = caps ] && printf "start\\nws-audit\\n"\n');
    chmodSync(path.join(bin, 'ccd'), 0o755);
    agent = await bootAgent(fixture);
    fleet = connectToAgent(agent.port);
    await vi.waitFor(() => expect(fleet!.state.connected).toBe(true), { timeout: 3000 });
    expect(fleet.state.ccdVerbs).toEqual(['start', 'ws-audit']);
  });

  // `ccdVerbs` is `string[] | null`, and null means "we have no evidence" —
  // NEVER "the agent said there are no verbs". A real ccrc-agent always sends
  // a (possibly empty) array, so the "no evidence" branch only fires before
  // the first handshake, or against an agent old/broken enough to send
  // something else. Both are exercised below without a real agent.
  it('starts with ccdVerbs:null before any handshake — the class default, never []', () => {
    // Constructed but never `.start()`-ed: no socket, no network activity,
    // nothing to close. Isolates the initializer from connection lifecycle.
    const client = new FleetClient({ url: 'ws://127.0.0.1:1', token: 'unused' });
    expect(client.state.ccdVerbs).toBeNull();
  });

  it('starts with observedEpoch:undefined before any handshake — never null', () => {
    // The pre-handshake state is "no evidence at all", which is the ABSENT
    // condition (`undefined`), not "this node has synced never" (`null`) — a
    // fact only a real `ready` frame can assert. Getting this default wrong
    // in either direction is exactly the fold the whole field exists to
    // prevent: `null` here would read as a measured fact before any peer was
    // ever asked.
    const client = new FleetClient({ url: 'ws://127.0.0.1:1', token: 'unused' });
    expect(client.state.observedEpoch).toBeUndefined();
  });

  it('starts with agentOps:undefined before any handshake — "no evidence", not "no ops"', () => {
    // `[]` would claim a ready frame arrived and named nothing; before any
    // handshake nothing arrived at all (design 2026-09-20 §8, decision 11).
    const client = new FleetClient({ url: 'ws://127.0.0.1:1', token: 'unused' });
    expect(client.state.agentOps).toBeUndefined();
  });
});

/** A hand-rolled minimal agent that only speaks the hello/ready handshake, so
 *  a `ready` frame with a missing or malformed `ccdVerbs` — something the
 *  real ccrc-agent, which always sends a validated `string[]`, can never
 *  produce — can still be driven through `FleetClient.onReady`.
 *
 *  A FUNCTION may be passed instead of a literal, evaluated per handshake, so a
 *  test can make the SECOND connection answer differently from the first. That
 *  is the only way to reach a transition — a peer whose stamp becomes malformed
 *  between two `ready` frames — and a fresh-connection fixture cannot: it starts
 *  from a null state, so a reader that fails to reset has nothing stale to keep. */
function fakeReadyAgent(
  readyExtra: Record<string, unknown> | (() => Record<string, unknown>),
): Promise<{ port: number; close(): Promise<void> }> {
  return new Promise((resolve) => {
    const wss = new WebSocketServer({ host: '127.0.0.1', port: 0 }, () => {
      const address = wss.address();
      const port = typeof address === 'object' && address !== null ? address.port : 0;
      resolve({
        port,
        close: () =>
          new Promise<void>((res) => {
            for (const client of wss.clients) client.terminate();
            wss.close(() => res());
          }),
      });
    });
    wss.on('connection', (ws) => {
      ws.on('message', (raw) => {
        const msg: unknown = JSON.parse(raw.toString());
        if (typeof msg === 'object' && msg !== null && (msg as { t?: unknown }).t === 'hello') {
          const extra = typeof readyExtra === 'function' ? readyExtra() : readyExtra;
          ws.send(JSON.stringify({ t: 'ready', v: 1, ...extra }));
        }
      });
    });
  });
}

describe('FleetClient.request — every settlement releases its pending resources', () => {
  let wss: WebSocketServer | undefined;
  let fleet: ConnectedFleet | undefined;

  afterEach(async () => {
    vi.useRealTimers();
    vi.restoreAllMocks();
    await fleet?.close();
    fleet = undefined;
    if (wss) {
      for (const client of wss.clients) client.terminate();
      await new Promise<void>((resolve) => wss!.close(() => resolve()));
    }
    wss = undefined;
  });

  it('aborts the request, clears its timer, and ignores a late response', async () => {
    let replyLate!: () => void;
    const server = new WebSocketServer({ host: '127.0.0.1', port: 0 });
    wss = server;
    let requestSeen = false;
    server.on('connection', (ws) => {
      ws.on('message', (raw) => {
        const msg = JSON.parse(raw.toString()) as { t?: unknown; id?: unknown };
        if (msg.t === 'hello') {
          ws.send(JSON.stringify({ t: 'ready', v: 1 }));
        } else if (msg.t === 'req' && typeof msg.id === 'number') {
          replyLate = () => ws.send(JSON.stringify({ t: 'res', id: msg.id, ok: true, entries: [] }));
          requestSeen = true;
        }
      });
    });
    await new Promise<void>((resolve) => server.once('listening', () => resolve()));
    const address = server.address();
    const port = typeof address === 'object' && address !== null ? address.port : 0;
    fleet = connectFleet({ peerSeams: TEST_PEER_SEAMS, url: `ws://127.0.0.1:${port}`, token: TOKEN, heartbeatMs: 60_000 });
    await vi.waitFor(() => expect(fleet!.state.connected).toBe(true), { timeout: 3000 });

    const controller = new AbortController();
    const add = vi.spyOn(controller.signal, 'addEventListener');
    vi.useFakeTimers();
    const request = fleet.client.request(
      { t: 'req', op: 'readdir', path: '/fleet/.cc-sessions/pools' },
      60_000,
      controller.signal,
    );
    void request.catch(() => {});
    const reachable = fleet.client as unknown as { pending: Map<number, unknown> };
    expect(reachable.pending.size).toBe(1);
    expect(vi.getTimerCount()).toBe(1);
    expect(add, 'abort settlement relies on one-shot listener removal')
      .toHaveBeenCalledWith('abort', expect.any(Function), { once: true });

    controller.abort();
    await expect(request).rejects.toThrow('aborted');
    expect(reachable.pending.size).toBe(0);
    expect(vi.getTimerCount(), 'the aborted request must not retain its timeout').toBe(0);

    vi.useRealTimers();
    await vi.waitFor(() => expect(requestSeen).toBe(true), { timeout: 3000 });
    replyLate();
    await new Promise((resolve) => setImmediate(resolve));
    expect(reachable.pending.size).toBe(0);
  });

  it("drops the frame once sent: a pending account op keeps nothing of its frame alive (spec §13.2, D-5513)", async () => {
    const server = new WebSocketServer({ host: '127.0.0.1', port: 0 });
    wss = server;
    const frames: string[] = [];
    let reply!: () => void;
    server.on('connection', (ws) => {
      ws.on('message', (raw) => {
        const text = raw.toString();
        const msg = JSON.parse(text) as { t?: unknown; id?: unknown };
        if (msg.t === 'hello') ws.send(JSON.stringify({ t: 'ready', v: 1, ops: ['account'] }));
        else if (msg.t === 'req' && typeof msg.id === 'number') {
          frames.push(text);
          reply = () => ws.send(JSON.stringify({ t: 'res', id: msg.id, ok: true, kind: 'not-started', fleetIdentity: null }));
        }
      });
    });
    await new Promise<void>((resolve) => server.once('listening', () => resolve()));
    const address = server.address();
    const port = typeof address === 'object' && address !== null ? address.port : 0;
    fleet = connectFleet({ peerSeams: TEST_PEER_SEAMS, url: `ws://127.0.0.1:${port}`, token: TOKEN, heartbeatMs: 60_000 });
    await vi.waitFor(() => expect(fleet!.state.connected).toBe(true), { timeout: 3000 });

    const canary = ['CANARY', 'client', String(process.pid)].join('-');
    const stdinB64 = Buffer.from(canary).toString('base64');
    // The payload is built in a frame of its own and only a WeakRef to it survives here, so the one thing that can
    // keep it alive while the request is pending is the client (its pending entry, a listener, a timer closure, a
    // closure context the executor shares with them). A real collector run decides, not the entry's key shape:
    // `--expose-gc` is switched on in-process and `gc` taken from a fresh context.
    v8.setFlagsFromString('--expose-gc');
    const gc = vm.runInNewContext('gc') as () => void;
    const send = (): { request: Promise<unknown>; ref: WeakRef<object> } => {
      const payload = { t: 'req' as const, op: 'account' as const, sub: 'credential' as const, laneId: 'lane-a',
        fields: {}, stdinB64: Buffer.from(canary).toString('base64') };
      return { request: fleet!.client.request(payload, 60_000), ref: new WeakRef(payload) };
    };
    const { request, ref } = send();
    const reachable = fleet.client as unknown as { pending: Map<number, unknown> };
    expect(reachable.pending.size).toBe(1);
    for (let i = 0; i < 5 && ref.deref() !== undefined; i++) {
      await new Promise((r) => setImmediate(r));
      gc();
    }
    expect(reachable.pending.size, 'still pending while the collector ran').toBe(1);
    expect(ref.deref(), 'a pending request keeps nothing of its frame alive').toBeUndefined();
    await vi.waitFor(() => expect(frames).toHaveLength(1), { timeout: 3000 });
    expect(frames[0], 'the frame did reach the wire (the control)').toContain(stdinB64);
    reply();
    await expect(request).resolves.toMatchObject({ ok: true, kind: 'not-started' });
    expect(reachable.pending.size).toBe(0);
  });

  it('detaches the abort listener when the request times out', async () => {
    const server = new WebSocketServer({ host: '127.0.0.1', port: 0 });
    wss = server;
    let noteRequestSeen!: () => void;
    const requestSeen = new Promise<void>((resolve) => { noteRequestSeen = resolve; });
    server.on('connection', (ws) => {
      ws.on('message', (raw) => {
        const msg = JSON.parse(raw.toString()) as { t?: unknown };
        if (msg.t === 'hello') ws.send(JSON.stringify({ t: 'ready', v: 1 }));
        else if (msg.t === 'req') noteRequestSeen();
      });
    });
    await new Promise<void>((resolve) => server.once('listening', () => resolve()));
    const address = server.address();
    const port = typeof address === 'object' && address !== null ? address.port : 0;
    fleet = connectFleet({ peerSeams: TEST_PEER_SEAMS, url: `ws://127.0.0.1:${port}`, token: TOKEN, heartbeatMs: 60_000 });
    await vi.waitFor(() => expect(fleet!.state.connected).toBe(true), { timeout: 3000 });

    const controller = new AbortController();
    const remove = vi.spyOn(controller.signal, 'removeEventListener');
    const request = fleet.client.request(
      { t: 'req', op: 'readdir', path: '/fleet/.cc-sessions/pools' },
      25,
      controller.signal,
    );
    await requestSeen;

    await expect(request).rejects.toThrow('timeout');
    expect(remove, 'timeout settlement must detach the caller-held abort listener')
      .toHaveBeenCalledTimes(1);
  });

  it('detaches the abort listener when a response settles the request', async () => {
    const server = new WebSocketServer({ host: '127.0.0.1', port: 0 });
    wss = server;
    server.on('connection', (ws) => {
      ws.on('message', (raw) => {
        const msg = JSON.parse(raw.toString()) as { t?: unknown; id?: unknown };
        if (msg.t === 'hello') {
          ws.send(JSON.stringify({ t: 'ready', v: 1 }));
        } else if (msg.t === 'req' && typeof msg.id === 'number') {
          ws.send(JSON.stringify({ t: 'res', id: msg.id, ok: true, entries: [] }));
        }
      });
    });
    await new Promise<void>((resolve) => server.once('listening', () => resolve()));
    const address = server.address();
    const port = typeof address === 'object' && address !== null ? address.port : 0;
    fleet = connectFleet({ peerSeams: TEST_PEER_SEAMS, url: `ws://127.0.0.1:${port}`, token: TOKEN, heartbeatMs: 60_000 });
    await vi.waitFor(() => expect(fleet!.state.connected).toBe(true), { timeout: 3000 });

    const controller = new AbortController();
    const remove = vi.spyOn(controller.signal, 'removeEventListener');
    await expect(fleet.client.request(
      { t: 'req', op: 'readdir', path: '/fleet/.cc-sessions/pools' },
      60_000,
      controller.signal,
    )).resolves.toMatchObject({ ok: true, entries: [] });
    expect(remove, 'response settlement must detach the caller-held abort listener')
      .toHaveBeenCalled();
  });

  it('detaches the abort listener when the socket disconnects', async () => {
    const server = new WebSocketServer({ host: '127.0.0.1', port: 0 });
    wss = server;
    let requestSocket: WebSocket | undefined;
    let noteRequestSeen!: () => void;
    const requestSeen = new Promise<void>((resolve) => { noteRequestSeen = resolve; });
    server.on('connection', (ws) => {
      ws.on('message', (raw) => {
        const msg = JSON.parse(raw.toString()) as { t?: unknown };
        if (msg.t === 'hello') {
          ws.send(JSON.stringify({ t: 'ready', v: 1 }));
        } else if (msg.t === 'req') {
          requestSocket = ws;
          noteRequestSeen();
        }
      });
    });
    await new Promise<void>((resolve) => server.once('listening', () => resolve()));
    const address = server.address();
    const port = typeof address === 'object' && address !== null ? address.port : 0;
    fleet = connectFleet({
      peerSeams: TEST_PEER_SEAMS,
      url: `ws://127.0.0.1:${port}`,
      token: TOKEN,
      heartbeatMs: 60_000,
      reconnectMinMs: 60_000,
    });
    await vi.waitFor(() => expect(fleet!.state.connected).toBe(true), { timeout: 3000 });

    const controller = new AbortController();
    const remove = vi.spyOn(controller.signal, 'removeEventListener');
    const request = fleet.client.request(
      { t: 'req', op: 'readdir', path: '/fleet/.cc-sessions/pools' },
      60_000,
      controller.signal,
    );
    await requestSeen;
    requestSocket!.terminate();

    await expect(request).rejects.toThrow('disconnected');
    expect(remove, 'disconnect settlement must detach the caller-held abort listener')
      .toHaveBeenCalledTimes(1);
  });

  it('rejects a pre-aborted signal before registering a request, timer, or listener', async () => {
    const server = new WebSocketServer({ host: '127.0.0.1', port: 0 });
    wss = server;
    const requestFrames: unknown[] = [];
    server.on('connection', (ws) => {
      ws.on('message', (raw) => {
        const msg = JSON.parse(raw.toString()) as { t?: unknown };
        if (msg.t === 'hello') ws.send(JSON.stringify({ t: 'ready', v: 1 }));
        else if (msg.t === 'req') requestFrames.push(msg);
      });
    });
    await new Promise<void>((resolve) => server.once('listening', () => resolve()));
    const address = server.address();
    const port = typeof address === 'object' && address !== null ? address.port : 0;
    fleet = connectFleet({ peerSeams: TEST_PEER_SEAMS, url: `ws://127.0.0.1:${port}`, token: TOKEN, heartbeatMs: 60_000 });
    await vi.waitFor(() => expect(fleet!.state.connected).toBe(true), { timeout: 3000 });

    const controller = new AbortController();
    controller.abort();
    const add = vi.spyOn(controller.signal, 'addEventListener');
    const remove = vi.spyOn(controller.signal, 'removeEventListener');
    vi.useFakeTimers();
    const timersBefore = vi.getTimerCount();
    const reachable = fleet.client as unknown as { pending: Map<number, unknown> };

    const request = fleet.client.request(
      { t: 'req', op: 'readdir', path: '/fleet/.cc-sessions/pools' },
      60_000,
      controller.signal,
    );
    void request.catch(() => {});

    expect(reachable.pending.size).toBe(0);
    expect(requestFrames).toEqual([]);
    expect(vi.getTimerCount()).toBe(timersBefore);
    expect(add).not.toHaveBeenCalled();
    expect(remove).not.toHaveBeenCalled();
    await expect(request).rejects.toThrow('aborted');
    vi.useRealTimers();
  });
});

describe('FleetClient.onReady — ccdVerbs validation distinguishes null from empty/malformed', () => {
  let server: { port: number; close(): Promise<void> } | undefined;
  let fleet: ConnectedFleet | undefined;

  afterEach(async () => {
    await fleet?.close();
    fleet = undefined;
    if (server) await server.close();
    server = undefined;
  });

  it('an absent ccdVerbs field (older agent) is recorded as null, never []', async () => {
    server = await fakeReadyAgent({});
    fleet = connectFleet({ peerSeams: TEST_PEER_SEAMS, url: `ws://127.0.0.1:${server.port}`, token: TOKEN, heartbeatMs: 60_000 });
    await vi.waitFor(() => expect(fleet!.state.connected).toBe(true), { timeout: 3000 });
    expect(fleet.state.ccdVerbs).toBeNull();
  });

  it('a malformed ccdVerbs (non-string elements) is discarded as null, never trusted partially', async () => {
    server = await fakeReadyAgent({ ccdVerbs: [1, 2, 3] });
    fleet = connectFleet({ peerSeams: TEST_PEER_SEAMS, url: `ws://127.0.0.1:${server.port}`, token: TOKEN, heartbeatMs: 60_000 });
    await vi.waitFor(() => expect(fleet!.state.connected).toBe(true), { timeout: 3000 });
    expect(fleet.state.ccdVerbs).toBeNull();
  });

  // D-7079 characterization: the ready frame RESETS, `null` included. A reconnect to an older agent (no `ccdVerbs`
  // in its ready frame) must not keep the list the previous agent advertised.
  it('a ready frame with no ccdVerbs resets: null after a list stood', async () => {
    let readies = 0;
    server = await fakeReadyAgent(() => (++readies === 1 ? { ccdVerbs: ['start', 'ws-audit'] } : {}));
    fleet = connectFleet({ peerSeams: TEST_PEER_SEAMS, url: `ws://127.0.0.1:${server.port}`, token: TOKEN, heartbeatMs: 60_000 });
    await vi.waitFor(() => expect(fleet!.state.ccdVerbs).toEqual(['start', 'ws-audit']), { timeout: 3000 });
    fleet.client.ws?.close();
    await vi.waitFor(() => expect(readies).toBe(2), { timeout: 5000 });
    await vi.waitFor(() => expect(fleet!.state.connected).toBe(true), { timeout: 3000 });
    expect(fleet.state.ccdVerbs).toBeNull();
  });

  it('a real empty array is recorded as [], distinct from the null "no evidence" case', async () => {
    server = await fakeReadyAgent({ ccdVerbs: [] });
    fleet = connectFleet({ peerSeams: TEST_PEER_SEAMS, url: `ws://127.0.0.1:${server.port}`, token: TOKEN, heartbeatMs: 60_000 });
    await vi.waitFor(() => expect(fleet!.state.connected).toBe(true), { timeout: 3000 });
    expect(fleet.state.ccdVerbs).toEqual([]);
  });
});

describe('FleetClient.onReady — rosterFp keeps "no evidence" apart from a real digest', () => {
  let server: { port: number; close(): Promise<void> } | undefined;
  let fleet: ConnectedFleet | undefined;

  afterEach(async () => {
    await fleet?.close();
    fleet = undefined;
    if (server) await server.close();
    server = undefined;
  });

  const connect = async (extra: Record<string, unknown>): Promise<ConnectedFleet> => {
    server = await fakeReadyAgent(extra);
    const f = connectFleet({ peerSeams: TEST_PEER_SEAMS, url: `ws://127.0.0.1:${server.port}`, token: TOKEN, heartbeatMs: 60_000 });
    await vi.waitFor(() => expect(f.state.connected).toBe(true), { timeout: 3000 });
    return f;
  };

  it('records a reported digest verbatim', async () => {
    fleet = await connect({ rosterFp: 'a'.repeat(64) });
    expect(fleet.state.rosterFp).toBe('a'.repeat(64));
  });

  it('an absent rosterFp (older agent) is null — which the route reads as unknown, not divergent', async () => {
    fleet = await connect({});
    expect(fleet.state.rosterFp).toBeNull();
  });

  it.each([
    ['a non-string', { rosterFp: 42 }],
    ['an empty string', { rosterFp: '' }],
  ])('%s is discarded as null rather than compared', async (_label, extra) => {
    // An empty string would compare unequal to every real digest, so trusting
    // it would report DIVERGENT — the one answer an operator acts on — from a
    // frame that carried no information at all.
    fleet = await connect(extra);
    expect(fleet.state.rosterFp).toBeNull();
  });
});

describe('FleetClient.onReady — build is re-validated at the wire, never trusted', () => {
  // The peer is an agent on another box, deployed on its own lane and possibly
  // older, newer, or broken — so a stamp arriving on a frame is a claim, not a
  // fact. `onReady` re-validates it through `parseBuildInfo`, the SAME
  // definition of a well-formed stamp both boxes' disk readers use, rather than
  // casting the frame field. A real `ccrc-agent` sends only stamps that already
  // passed that check (`agent/test/build-fp.test.ts`), so a fake agent is the
  // only way to reach these branches at all — and without them, replacing the
  // parse with `frame.build as BuildInfo` would leave every suite green while
  // putting a half-stamp into the skew comparison.
  let server: { port: number; close(): Promise<void> } | undefined;
  let fleet: ConnectedFleet | undefined;

  afterEach(async () => {
    await fleet?.close();
    fleet = undefined;
    if (server) await server.close();
    server = undefined;
  });

  const connect = async (extra: Record<string, unknown>): Promise<ConnectedFleet> => {
    server = await fakeReadyAgent(extra);
    const f = connectFleet({ peerSeams: TEST_PEER_SEAMS, url: `ws://127.0.0.1:${server.port}`, token: TOKEN, heartbeatMs: 60_000 });
    await vi.waitFor(() => expect(f.state.connected).toBe(true), { timeout: 3000 });
    return f;
  };

  const STAMP = { sha: 'abc1234', ref: 'main', builtAt: '2026-08-15T00:00:00Z', dirty: false };

  it('records a well-formed stamp verbatim, dirty flag and all', async () => {
    fleet = await connect({ build: { ...STAMP, dirty: true } });
    expect(fleet.state.build).toEqual({ ...STAMP, dirty: true });
  });

  it('an absent build (older agent) is null — which the route reads as unknown, not skewed', async () => {
    fleet = await connect({});
    expect(fleet.state.build).toBeNull();
  });

  it.each([
    ['a half-stamp missing sha', { build: { ref: 'main', builtAt: 'x', dirty: false } }],
    ['a stamp with a numeric sha', { build: { ...STAMP, sha: 42 } }],
    ['a stamp with an EMPTY sha', { build: { ...STAMP, sha: '' } }],
    ['a non-object', { build: 42 }],
    ['an explicit null', { build: null }],
  ])('%s is discarded as null rather than compared', async (_label, extra) => {
    // The empty sha is the one that fails safe-looking: two boxes both
    // reporting `sha: ''` compare EQUAL, so a trusted one would report
    // "the builds agree" from two files neither box could read — silence
    // exactly where this field exists to end silence.
    fleet = await connect(extra);
    expect(fleet.state.build).toBeNull();
  });

  it('a peer that starts sending a MALFORMED stamp on RECONNECT drops the one it had', async () => {
    // The reset-on-every-ready guard, on the transition the fresh-connection
    // cases above structurally cannot reach. Each of them starts from a client
    // whose `state.build` is already null, so a reader that kept its previous
    // value on a failed parse — `parseBuildInfo(…) ?? this.state.build`, one
    // character of defensiveness away from what is written — behaves
    // identically to the correct one and every test stays green.
    //
    // Nor can the end-to-end suite reach it (`fleet-build-skew.test.ts`): a real
    // agent OMITS the key when its own stamp will not parse, so the malformed
    // value never crosses the wire from a real peer at all. Only a fake agent
    // that answers the second handshake differently from the first gets there,
    // and the condition is real — an agent redeployed onto a box whose
    // `build.json` write was torn, or rolled forward to a build that writes the
    // file differently. A client that kept the old stamp would keep answering
    // with the sha of a build nobody is running, indistinguishable from a live
    // measurement, which is exactly what this guard exists to prevent.
    //
    // `state.build` can only become null again through a fresh `onReady` —
    // `onClose` does not touch it — so waiting on null is waiting on the
    // handshake, never on the disconnect.
    let extra: Record<string, unknown> = { build: { ...STAMP } };
    server = await fakeReadyAgent(() => extra);
    fleet = connectFleet({
      peerSeams: TEST_PEER_SEAMS,
      url: `ws://127.0.0.1:${server.port}`, token: TOKEN, heartbeatMs: 60_000,
      reconnectMinMs: 30, reconnectMaxMs: 100,
    });
    await vi.waitFor(() => expect(fleet!.state.build).toEqual(STAMP), { timeout: 3000 });

    extra = { build: { ...STAMP, sha: '' } };
    fleet.client.ws?.close();
    await vi.waitFor(() => expect(fleet!.state.build).toBeNull(), { timeout: 3000 });
  });
});

describe('FleetClient.onReady — observedEpoch keeps THREE answers apart, never two', () => {
  // A real `ccrc-agent` never omits this field (`agent/test/observed-epoch.test.ts`
  // pins that) — it always answers a number or `null`. Only a fake agent old
  // enough to skip the field at all reaches the "absent" branch, exactly the
  // way `rosterFp`/`build`'s fake-agent describe blocks above reach theirs.
  let server: { port: number; close(): Promise<void> } | undefined;
  let fleet: ConnectedFleet | undefined;

  afterEach(async () => {
    await fleet?.close();
    fleet = undefined;
    if (server) await server.close();
    server = undefined;
  });

  const connect = async (extra: Record<string, unknown>): Promise<ConnectedFleet> => {
    server = await fakeReadyAgent(extra);
    const f = connectFleet({ peerSeams: TEST_PEER_SEAMS, url: `ws://127.0.0.1:${server.port}`, token: TOKEN, heartbeatMs: 60_000 });
    await vi.waitFor(() => expect(f.state.connected).toBe(true), { timeout: 3000 });
    return f;
  };

  it('records a reported number verbatim', async () => {
    fleet = await connect({ observedEpoch: 43 });
    expect(fleet.state.observedEpoch).toBe(43);
  });

  it('records epoch 0 as 0 — a real, measured epoch, not "no evidence"', async () => {
    fleet = await connect({ observedEpoch: 0 });
    expect(fleet.state.observedEpoch).toBe(0);
  });

  it('records an explicit null as null — "this node has synced never", a fact, not an absence', async () => {
    fleet = await connect({ observedEpoch: null });
    expect(fleet.state.observedEpoch).toBeNull();
  });

  // THE MUTATION THIS TASK NAMES: an absent field (an older agent) and an
  // explicit `null` (a real "never synced" report) MUST read as two different
  // values on `fleetState`. A reader using `== null` to test absence would
  // pass every other test in this file (both branches assign a nullish-ish
  // value) and fail only here, where the two conditions are asserted apart in
  // the SAME test.
  it('an absent field and an explicit null are NOT the same value', async () => {
    const absent = await connect({});
    expect(absent.state.observedEpoch).toBeUndefined();
    await absent.close();

    const neverSynced = await connect({ observedEpoch: null });
    expect(neverSynced.state.observedEpoch).toBeNull();

    expect(absent.state.observedEpoch).not.toBe(neverSynced.state.observedEpoch);
  });

  it.each([
    ['a string', { observedEpoch: '43' }],
    ['a boolean', { observedEpoch: true }],
    ['an array', { observedEpoch: [43] }],
    ['an object', { observedEpoch: { epoch: 43 } }],
    // Review T8-R1, F4: a JSON *number* is not automatically a well-formed
    // one — `build`'s own comment three lines below states the doctrine this
    // reader must also follow: "the peer may be older, newer, or broken."
    // `ccd-pool-sync`'s own writer rejects both of these before ever
    // rendering a document (`ccd-pool-sync:163`, `:186`).
    ['a negative number', { observedEpoch: -1 }],
    ['a non-integer number', { observedEpoch: 4.5 }],
  ])('%s off the wire contract is discarded as undefined, not fabricated into a number', async (_label, extra) => {
    fleet = await connect(extra);
    expect(fleet.state.observedEpoch).toBeUndefined();
  });

  it('a peer that stops reporting on RECONNECT drops the epoch it had, not keeps it', async () => {
    // Same reset-on-every-ready guard as `build`'s reconnect test above,
    // proven on the branch a fresh connection cannot reach: a client whose
    // `state.observedEpoch` already holds a real number, reconnecting to a
    // peer that now omits the field entirely (a downgrade). A reader that
    // kept the stale number would report a fleet host as caught up to an
    // epoch it can no longer even claim.
    let extra: Record<string, unknown> = { observedEpoch: 43 };
    server = await fakeReadyAgent(() => extra);
    fleet = connectFleet({
      peerSeams: TEST_PEER_SEAMS,
      url: `ws://127.0.0.1:${server.port}`, token: TOKEN, heartbeatMs: 60_000,
      reconnectMinMs: 30, reconnectMaxMs: 100,
    });
    await vi.waitFor(() => expect(fleet!.state.observedEpoch).toBe(43), { timeout: 3000 });

    extra = {};
    fleet.client.ws?.close();
    await vi.waitFor(() => expect(fleet!.state.observedEpoch).toBeUndefined(), { timeout: 3000 });
  });
});

describe('FleetClient.onReady — authorityWitness has ONE reader and keeps its answers apart (Overlord W1 Task 6)', () => {
  let server: { port: number; close(): Promise<void> } | undefined;
  let fleet: ConnectedFleet | undefined;
  afterEach(async () => {
    await fleet?.close();
    fleet = undefined;
    if (server) await server.close();
    server = undefined;
  });
  const TUPLE = {
    v: 1, epoch: 2, base: 0, terms: { authority: 2, privacy: 'absent', act: 'absent' }, boot: 'boot-a',
    authority: { sequence: 2, digest: 'a'.repeat(64) }, privacy: 'absent', act: 'absent', highestIds: { restoreGeneration: 0 },
    told: { operatorRung: null, latches: [] },
  };
  const readOf = async (extra: Record<string, unknown>): Promise<unknown> => {
    server = await fakeReadyAgent(extra);
    fleet = connectFleet({ url: `ws://127.0.0.1:${server.port}`, token: TOKEN, heartbeatMs: 60_000 });
    await vi.waitFor(() => expect(fleet!.state.connected).toBe(true), { timeout: 3000 });
    const got = fleet.state.authorityWitness;
    await fleet.close(); fleet = undefined;
    await server.close(); server = undefined;
    return got;
  };
  it('a tuple is stored as a tuple', async () => { expect(await readOf({ authorityWitness: TUPLE })).toEqual({ kind: 'tuple', tuple: TUPLE }); });
  it('an absent field is absent (an older agent), never nothing', async () => { expect(await readOf({})).toEqual({ kind: 'absent' }); });
  it('null is nothing, and the string unmeasured is unmeasured', async () => {
    expect(await readOf({ authorityWitness: null })).toEqual({ kind: 'nothing' });
    expect(await readOf({ authorityWitness: 'unmeasured' })).toEqual({ kind: 'unmeasured' });
  });
  it('garbage and a tuple with an unknown key are malformed', async () => {
    expect(await readOf({ authorityWitness: 'garbage' })).toEqual({ kind: 'malformed' });
    expect(await readOf({ authorityWitness: { ...TUPLE, extra: 1 } })).toEqual({ kind: 'malformed' });
  });
  it('the next ready without the field resets it to absent', async () => {
    let extra: Record<string, unknown> = { authorityWitness: TUPLE };
    server = await fakeReadyAgent(() => extra);
    fleet = connectFleet({
      url: `ws://127.0.0.1:${server.port}`, token: TOKEN, heartbeatMs: 60_000, reconnectMinMs: 30, reconnectMaxMs: 100,
    });
    await vi.waitFor(() => expect(fleet!.state.authorityWitness).toEqual({ kind: 'tuple', tuple: TUPLE }), { timeout: 3000 });
    extra = {};
    fleet.client.ws?.close();
    await vi.waitFor(() => expect(fleet!.state.authorityWitness).toEqual({ kind: 'absent' }), { timeout: 3000 });
  });
});

describe('FleetClient.onReady — boxNames has ONE reader and keeps its answers apart (Overlord W2r PR 4)', () => {
  let server: { port: number; close(): Promise<void> } | undefined;
  let fleet: ConnectedFleet | undefined;
  afterEach(async () => {
    await fleet?.close();
    fleet = undefined;
    if (server) await server.close();
    server = undefined;
  });
  const NAMES = { host: 'box-west', addresses: [[192, 0, 2, 9].join('.'), ['2001', 'db8', '', '9'].join(':')] };
  const readOf = async (extra: Record<string, unknown>): Promise<unknown> => {
    server = await fakeReadyAgent(extra);
    fleet = connectFleet({ url: `ws://127.0.0.1:${server.port}`, token: TOKEN, heartbeatMs: 60_000 });
    await vi.waitFor(() => expect(fleet!.state.connected).toBe(true), { timeout: 3000 });
    const got = fleet.state.boxNames;
    await fleet.close(); fleet = undefined;
    await server.close(); server = undefined;
    return got;
  };
  it('names are stored as names', async () => { expect(await readOf({ boxNames: NAMES })).toEqual({ kind: 'names', names: NAMES }); });
  it('an absent field is absent (an older agent), never an empty list', async () => { expect(await readOf({})).toEqual({ kind: 'absent' }); });
  it('the string unmeasured is unmeasured', async () => { expect(await readOf({ boxNames: 'unmeasured' })).toEqual({ kind: 'unmeasured' }); });
  it('off the grammar is malformed, never a partial list', async () => {
    for (const boxNames of [null, 'garbage', [], { host: '', addresses: [] }, { host: 'box-west' }, { host: 'box-west', addresses: ['not an address'] },
      { host: 'box-west', addresses: [1] }, { ...NAMES, extra: 1 }, { host: 'x'.repeat(254), addresses: [] },
      { host: 'box-west', addresses: Array.from({ length: 257 }, () => NAMES.addresses[0]) }]) {
      expect(await readOf({ boxNames }), JSON.stringify(boxNames).slice(0, 60)).toEqual({ kind: 'malformed' });
    }
  });
  it('the next ready without the field resets it to absent', async () => {
    let extra: Record<string, unknown> = { boxNames: NAMES };
    server = await fakeReadyAgent(() => extra);
    fleet = connectFleet({
      url: `ws://127.0.0.1:${server.port}`, token: TOKEN, heartbeatMs: 60_000, reconnectMinMs: 30, reconnectMaxMs: 100,
    });
    await vi.waitFor(() => expect(fleet!.state.boxNames).toEqual({ kind: 'names', names: NAMES }), { timeout: 3000 });
    extra = {};
    fleet.client.ws?.close();
    await vi.waitFor(() => expect(fleet!.state.boxNames).toEqual({ kind: 'absent' }), { timeout: 3000 });
  });
});

describe('readReadyOps — the ONE validator of AgentReady.ops (design 2026-09-20 §8)', () => {
  // §8: "`caps` and `agentOps` words must match `CAP_WORD` with at most 32
  // words, and one bad word drops the whole file to ''". The inventory stores
  // `[]` as `''`; the server row's NULL is the sweep's, never this reader's.
  it.each<[string, unknown, string[]]>([
    ['absent (every agent before W4)', undefined, []],
    ['null', null, []],
    ['a bare string', 'update', []],
    ['an object', { update: true }, []],
    ['an empty list', [], []],
    ['one valid word', ['update'], ['update']],
    ['two valid words', ['update', 'rollback'], ['update', 'rollback']],
    ['one word off CAP_WORD drops the whole list', ['update', 'Update'], []],
    ['a word with a space', ['update now'], []],
    ['a non-string element', ['update', 1], []],
    ['a 33-character word', ['a'.repeat(33)], []],
  ])('%s', (_label, raw, want) => {
    expect(readReadyOps(raw)).toEqual(want);
  });

  it('exactly MAX_CAP_WORDS words pass; one more drops them all', () => {
    const words = (n: number): string[] => Array.from({ length: n }, (_, i) => `op-${i}`);
    expect(readReadyOps(words(MAX_CAP_WORDS))).toEqual(words(MAX_CAP_WORDS));
    expect(readReadyOps(words(MAX_CAP_WORDS + 1))).toEqual([]);
  });
});

describe('FleetClient.onReady — ops is read through readReadyOps, on every ready', () => {
  let server: { port: number; close(): Promise<void> } | undefined;
  let fleet: ConnectedFleet | undefined;

  afterEach(async () => {
    await fleet?.close();
    fleet = undefined;
    if (server) await server.close();
    server = undefined;
  });

  const connect = async (extra: Record<string, unknown>): Promise<ConnectedFleet> => {
    server = await fakeReadyAgent(extra);
    const f = connectFleet({ peerSeams: TEST_PEER_SEAMS, url: `ws://127.0.0.1:${server.port}`, token: TOKEN, heartbeatMs: 60_000 });
    await vi.waitFor(() => expect(f.state.connected).toBe(true), { timeout: 3000 });
    return f;
  };

  it('an absent ops (every agent before W4) is [] — connected, no op named', async () => {
    fleet = await connect({});
    expect(fleet.state.agentOps).toEqual([]);
  });

  it('a valid list is recorded verbatim', async () => {
    fleet = await connect({ ops: ['update'] });
    expect(fleet.state.agentOps).toEqual(['update']);
  });

  it('one bad word off the wire drops the whole list — never a partial', async () => {
    fleet = await connect({ ops: ['update', 'RM -RF'] });
    expect(fleet.state.agentOps).toEqual([]);
  });

  it('a peer that stops sending ops on RECONNECT drops what it had, not keeps it', async () => {
    // The reset-on-every-ready guard, on the branch a fresh connection cannot
    // reach: a W4 agent downgraded to a W2 one must not keep being sent an op
    // it no longer answers.
    let extra: Record<string, unknown> = { ops: ['update'] };
    server = await fakeReadyAgent(() => extra);
    fleet = connectFleet({
      peerSeams: TEST_PEER_SEAMS,
      url: `ws://127.0.0.1:${server.port}`, token: TOKEN, heartbeatMs: 60_000,
      reconnectMinMs: 30, reconnectMaxMs: 100,
    });
    await vi.waitFor(() => expect(fleet!.state.agentOps).toEqual(['update']), { timeout: 3000 });
    extra = {};
    fleet.client.ws?.close();
    await vi.waitFor(() => expect(fleet!.state.agentOps).toEqual([]), { timeout: 3000 });
  });
});

describe('the ~/.ccrc node files over a REAL agent — what the inventory sweep reads (design 2026-09-20 §8)', () => {
  // The server's remote FleetIO against the real agent's checkPath, over a real
  // loopback WS: the path Task 11's sweep takes for the fleet node. Fixture
  // HOMEs only.
  let agent: RunningAgent | undefined;
  let fixture: RemoteFixture | undefined;
  let fleet: ConnectedFleet | undefined;

  afterEach(async () => {
    await fleet?.close();
    fleet = undefined;
    if (agent) await agent.close();
    agent = undefined;
    if (fixture) {
      rmSync(fixture.home, { recursive: true, force: true });
      rmSync(fixture.projectsRoot, { recursive: true, force: true });
    }
    fixture = undefined;
  });

  const open = async (): Promise<string> => {
    fixture = makeFixture();
    const ccrc = path.join(fixture.home, '.ccrc');
    mkdirSync(ccrc, { recursive: true });
    agent = await bootAgent(fixture);
    fleet = connectToAgent(agent.port, { heartbeatMs: 60_000 });
    await vi.waitFor(() => expect(fleet!.state.connected).toBe(true), { timeout: 3000 });
    return ccrc;
  };

  it('a node file reads, stats and lstats; an unwritten one is ABSENT; the secret beside them is refused', async () => {
    const ccrc = await open();
    writeFileSync(path.join(ccrc, 'build.json'), '{"sha":"abc"}\n');
    writeFileSync(path.join(ccrc, 'agent.env'), 'CCRC_AGENT_TOKEN=not-for-the-wire\n');
    const stamp = path.join(ccrc, 'build.json');
    expect(await fleet!.io.readFileMeasured(stamp)).toEqual({ ok: true, content: '{"sha":"abc"}\n' });
    expect(await fleet!.io.statMeasured(stamp)).toMatchObject({ ok: true, size: 14 });
    expect(await fleet!.io.lstatMeasured(stamp)).toEqual({ ok: true, kind: 'regular' });
    expect(await fleet!.io.readFileMeasured(path.join(ccrc, 'node-id'))).toEqual({ ok: false, reason: 'absent' });
    expect(await fleet!.io.readFileMeasured(path.join(ccrc, 'agent.env'))).toEqual({ ok: false, reason: 'unreadable' });
    expect(await fleet!.io.readdir(ccrc)).toBeNull();
  });

  it('a live symlink carrying a node-file name is never followed — refused over read and lstat alike', async () => {
    const ccrc = await open();
    writeFileSync(path.join(ccrc, 'agent.env'), 'CCRC_AGENT_TOKEN=not-for-the-wire\n');
    writeFileSync(path.join(ccrc, 'installed'), 'abc\n');
    symlinkSync(path.join(ccrc, 'agent.env'), path.join(ccrc, 'build.json'));
    symlinkSync(path.join(ccrc, 'installed'), path.join(ccrc, 'floor'));
    for (const name of ['build.json', 'floor']) {
      const p = path.join(ccrc, name);
      expect(await fleet!.io.readFileMeasured(p), name).toEqual({ ok: false, reason: 'unreadable' });
      // `unmeasured`, never `regular`: the agent refuses the lstat outright
      // (`forbidden`) and the remote io reports a refused lstat as `unmeasured`
      // (`remote/io.ts`'s `lstatMeasured`), which the sweep folds to
      // `unreadable` (D-3178). `regular` for `floor` is the
      // regression the literal-basename rule exists to stop.
      expect(await fleet!.io.lstatMeasured(p), name).toEqual({ ok: false, reason: 'unmeasured' });
    }
  });

  it('a DANGLING symlink carrying a node-file name lstats as `symlink` — the kind the sweep refuses', async () => {
    const ccrc = await open();
    symlinkSync(path.join(ccrc, 'no-such-target'), path.join(ccrc, 'update.json'));
    expect(await fleet!.io.lstatMeasured(path.join(ccrc, 'update.json'))).toEqual({ ok: true, kind: 'symlink' });
  });
});

/** A minimal hello->ready server, same shape as the scaffold in the
 *  `every settlement releases its pending resources` describe above, plus a
 *  record of every `req` frame it sees and the socket that sent the last one
 *  — so a case can terminate exactly the connection that carries a pending
 *  request. */
async function listen(): Promise<{
  server: WebSocketServer;
  port: number;
  requestFrames: Array<Record<string, unknown>>;
  reqSocket(): WebSocket | undefined;
}> {
  const server = new WebSocketServer({ host: '127.0.0.1', port: 0 });
  const requestFrames: Array<Record<string, unknown>> = [];
  let lastReqSocket: WebSocket | undefined;
  server.on('connection', (ws) => {
    ws.on('message', (raw) => {
      const msg = JSON.parse(raw.toString()) as Record<string, unknown>;
      if (msg.t === 'hello') ws.send(JSON.stringify({ t: 'ready', v: 1 }));
      else if (msg.t === 'req') {
        requestFrames.push(msg);
        lastReqSocket = ws;
      }
    });
  });
  await new Promise<void>((resolve) => server.once('listening', () => resolve()));
  const address = server.address();
  const port = typeof address === 'object' && address !== null ? address.port : 0;
  return { server, port, requestFrames, reqSocket: () => lastReqSocket };
}

describe('FleetClient.request — what never reached the link is a LinkNotSentError, and nothing after the send is (D-3555, residue R1)', () => {
  let wss: WebSocketServer | undefined;
  let fleet: ConnectedFleet | undefined;

  afterEach(async () => {
    vi.useRealTimers();
    vi.restoreAllMocks();
    await fleet?.close();
    fleet = undefined;
    if (wss) {
      for (const client of wss.clients) client.terminate();
      await new Promise<void>((resolve) => wss!.close(() => resolve()));
    }
    wss = undefined;
  });

  it('no ready link at the call: LinkNotSentError(disconnected), nothing left pending', async () => {
    fleet = connectFleet({
      peerSeams: TEST_PEER_SEAMS,
      url: 'ws://127.0.0.1:1', token: TOKEN, heartbeatMs: 60_000, reconnectMinMs: 60_000,
    });
    const reachable = fleet.client as unknown as { pending: Map<number, unknown> };
    const request = fleet.client.request({ t: 'req', op: 'caps' });
    await expect(request).rejects.toBeInstanceOf(LinkNotSentError);
    await expect(request).rejects.toMatchObject({ message: 'disconnected' });
    expect(reachable.pending.size).toBe(0);
  });

  it('a signal already aborted: LinkNotSentError(aborted), no frame ever reaches the server', async () => {
    const l = await listen();
    wss = l.server;
    fleet = connectFleet({ peerSeams: TEST_PEER_SEAMS, url: `ws://127.0.0.1:${l.port}`, token: TOKEN, heartbeatMs: 60_000 });
    await vi.waitFor(() => expect(fleet!.state.connected).toBe(true), { timeout: 3000 });

    const controller = new AbortController();
    controller.abort();
    const request = fleet.client.request({ t: 'req', op: 'caps' }, 60_000, controller.signal);
    await expect(request).rejects.toBeInstanceOf(LinkNotSentError);
    await expect(request).rejects.toMatchObject({ message: 'aborted' });
    expect(l.requestFrames).toEqual([]);
  });

  it('a synchronous send throw: LinkNotSentError(the thrown message), and the registration above is undone', async () => {
    const l = await listen();
    wss = l.server;
    fleet = connectFleet({ peerSeams: TEST_PEER_SEAMS, url: `ws://127.0.0.1:${l.port}`, token: TOKEN, heartbeatMs: 60_000 });
    await vi.waitFor(() => expect(fleet!.state.connected).toBe(true), { timeout: 3000 });

    const socket = (fleet.client as unknown as { socket: WebSocket }).socket;
    vi.spyOn(socket, 'send').mockImplementation(() => { throw new Error('send refused'); });

    vi.useFakeTimers();
    const timersBefore = vi.getTimerCount();
    const controller = new AbortController();
    const remove = vi.spyOn(controller.signal, 'removeEventListener');
    const reachable = fleet.client as unknown as { pending: Map<number, unknown> };

    const request = fleet.client.request({ t: 'req', op: 'caps' }, 60_000, controller.signal);

    await expect(request).rejects.toBeInstanceOf(LinkNotSentError);
    await expect(request).rejects.toMatchObject({ message: 'send refused' });
    expect(reachable.pending.size).toBe(0);
    expect(vi.getTimerCount()).toBe(timersBefore);
    expect(remove).toHaveBeenCalledTimes(1);
    expect(remove).toHaveBeenCalledWith('abort', expect.any(Function));
    expect(l.requestFrames).toEqual([]);
  });

  type PostSendCase = {
    label: string;
    message: string;
    // Boxed in `{ p }`, never returned bare: an `async` function auto-awaits
    // (flattens) a returned promise before its own caller's `await` sees
    // anything, which would let the rejection this case is arranging escape
    // BEFORE the test attaches its `.rejects` assertion — an unhandled
    // rejection, not a failed expectation.
    arrange(ctx: {
      fleet: ConnectedFleet;
      l: Awaited<ReturnType<typeof listen>>;
      controller: AbortController;
    }): Promise<{ p: Promise<unknown> }>;
  };

  const postSendCases: PostSendCase[] = [
    {
      label: 'a timeout',
      message: 'timeout',
      arrange: async ({ fleet: f, l }) => {
        const p = f.client.request({ t: 'req', op: 'caps' }, 25);
        // Node flags `p` unhandled the instant its timer fires if that lands
        // before the caller's `.rejects` chain attaches — which can beat the
        // `vi.waitFor` poll below on a loaded box. A no-op catch here (same
        // pattern as the two `void request.catch(() => {});` calls above in
        // this file) is silent by construction and never swallows the
        // rejection itself: the returned `p` is what the caller still awaits.
        void p.catch(() => {});
        await vi.waitFor(() => expect(l.requestFrames.length).toBe(1), { timeout: 3000 });
        return { p };
      },
    },
    {
      label: 'a socket close',
      message: 'disconnected',
      arrange: async ({ fleet: f, l }) => {
        const p = f.client.request({ t: 'req', op: 'caps' }, 60_000);
        void p.catch(() => {});
        await vi.waitFor(() => expect(l.requestFrames.length).toBe(1), { timeout: 3000 });
        l.reqSocket()!.terminate();
        return { p };
      },
    },
    {
      label: 'close()',
      message: 'disconnected',
      arrange: async ({ fleet: f, l }) => {
        const p = f.client.request({ t: 'req', op: 'caps' }, 60_000);
        void p.catch(() => {});
        await vi.waitFor(() => expect(l.requestFrames.length).toBe(1), { timeout: 3000 });
        void f.close();
        return { p };
      },
    },
    {
      label: 'an abort',
      message: 'aborted',
      arrange: async ({ fleet: f, l, controller }) => {
        const p = f.client.request({ t: 'req', op: 'caps' }, 60_000, controller.signal);
        void p.catch(() => {});
        await vi.waitFor(() => expect(l.requestFrames.length).toBe(1), { timeout: 3000 });
        controller.abort();
        return { p };
      },
    },
  ];

  it.each(postSendCases.map((c) => [c.label, c] as const))(
    '%s after the send stays a plain Error, never the marker',
    async (_label, c) => {
      const l = await listen();
      wss = l.server;
      fleet = connectFleet({
        peerSeams: TEST_PEER_SEAMS,
        url: `ws://127.0.0.1:${l.port}`, token: TOKEN, heartbeatMs: 60_000, reconnectMinMs: 60_000,
      });
      await vi.waitFor(() => expect(fleet!.state.connected).toBe(true), { timeout: 3000 });

      const controller = new AbortController();
      const { p: request } = await c.arrange({ fleet, l, controller });
      await expect(request).rejects.toThrow(c.message);
      await expect(request).rejects.not.toBeInstanceOf(LinkNotSentError);
    },
  );
});

describe('FleetClient — the connect deadline bounds socket creation → ready', () => {
  let fleet: ConnectedFleet | undefined;
  let closeServer: (() => Promise<void>) | undefined;

  afterEach(async () => {
    await fleet?.close();
    fleet = undefined;
    await closeServer?.();
    closeServer = undefined;
  });

  /** Accepts TCP and swallows every byte: the kernel's listen backlog behind an agent that is mid-shutdown or
   *  mid-reboot. The upgrade request goes out and no reply or RST ever comes. */
  async function silentTcp(): Promise<{ port: number; accepted: () => number }> {
    const sockets: net.Socket[] = [];
    const server = net.createServer((s) => { sockets.push(s); s.on('data', () => {}); s.on('error', () => {}); });
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', () => resolve()));
    closeServer = () => new Promise<void>((resolve) => {
      for (const s of sockets) s.destroy();
      server.close(() => resolve());
    });
    return { port: (server.address() as net.AddressInfo).port, accepted: () => sockets.length };
  }

  /** Completes the upgrade, reads `hello`, and answers `ready` only when `answer` is set. */
  async function wsAgent(answer: boolean): Promise<{ port: number; accepted: () => number }> {
    let accepted = 0;
    const wss = new WebSocketServer({ host: '127.0.0.1', port: 0 });
    await new Promise<void>((resolve) => wss.on('listening', () => resolve()));
    wss.on('connection', (ws) => {
      accepted++;
      ws.on('message', () => { if (answer) ws.send(JSON.stringify({ t: 'ready', v: 1 })); });
    });
    closeServer = () => new Promise<void>((resolve) => {
      for (const c of wss.clients) c.terminate();
      wss.close(() => resolve());
    });
    return { port: (wss.address() as net.AddressInfo).port, accepted: () => accepted };
  }

  const fast = { heartbeatMs: 60_000, reconnectMinMs: 20, reconnectMaxMs: 40, connectTimeoutMs: 150 };

  it('abandons an upgrade the peer never answers and dials again', async () => {
    const peer = await silentTcp();
    fleet = connectFleet({ peerSeams: TEST_PEER_SEAMS, url: `ws://127.0.0.1:${peer.port}`, token: TOKEN, ...fast });
    await vi.waitFor(() => expect(peer.accepted()).toBeGreaterThanOrEqual(2), { timeout: 3000 });
    expect(fleet.state.connected).toBe(false);
    expect(fleet.state.downSince).not.toBeNull();
  });

  it('abandons an open socket whose hello never gets a ready and dials again', async () => {
    const peer = await wsAgent(false);
    fleet = connectFleet({ peerSeams: TEST_PEER_SEAMS, url: `ws://127.0.0.1:${peer.port}`, token: TOKEN, ...fast });
    await vi.waitFor(() => expect(peer.accepted()).toBeGreaterThanOrEqual(2), { timeout: 3000 });
    expect(fleet.state.connected).toBe(false);
  });

  it('never fires once ready arrived in time: no terminate, no second connection', async () => {
    const peer = await wsAgent(true);
    fleet = connectFleet({ peerSeams: TEST_PEER_SEAMS, url: `ws://127.0.0.1:${peer.port}`, token: TOKEN, ...fast });
    await vi.waitFor(() => expect(fleet!.state.connected).toBe(true), { timeout: 3000 });
    await new Promise((r) => setTimeout(r, fast.connectTimeoutMs * 3));
    expect(fleet.state.connected).toBe(true);
    expect(peer.accepted()).toBe(1);
  });

  it('close() during a pending connect leaves no timer to dial again', async () => {
    const peer = await silentTcp();
    fleet = connectFleet({ peerSeams: TEST_PEER_SEAMS, url: `ws://127.0.0.1:${peer.port}`, token: TOKEN, ...fast });
    await vi.waitFor(() => expect(peer.accepted()).toBe(1), { timeout: 3000 });
    await fleet.close();
    await new Promise((r) => setTimeout(r, fast.connectTimeoutMs * 3));
    expect(peer.accepted()).toBe(1);
  });
});

describe('FleetClient.onReady — the host report and the peer (Overlord W1, the isolation word)', () => {
  // The one reader of `frame.host` and the one measurement of the link's peer, both on every ready (plan Task 2). A fake
  // agent stands in for an older or broken one; the peer is measured over synthetic tables built from the fake's own view
  // of the connection, never the live host's.
  let wss: WebSocketServer | undefined;
  let fleet: ConnectedFleet | undefined;
  const lines: string[] = [];
  const DIGEST = 'c'.repeat(64);

  afterEach(async () => {
    await fleet?.close();
    fleet = undefined;
    if (wss) await new Promise<void>((res) => { for (const c of wss!.clients) c.terminate(); wss!.close(() => res()); });
    wss = undefined;
    vi.restoreAllMocks();
    for (const line of lines.splice(0)) {
      expect(line).not.toMatch(/[0-9a-f]{64}/);
      expect(line).not.toContain(AGENT_MACHINE_ID);
      expect(line).not.toContain('127.0.0.1');
    }
  });

  const spyConsole = (): void => {
    for (const m of ['log', 'info', 'warn', 'error', 'debug'] as const) {
      vi.spyOn(console, m).mockImplementation((...args: unknown[]) => { lines.push(args.map(String).join(' ')); });
    }
  };

  /** A fake agent answering every hello with `ready` plus `extra()`; `sendReady()` re-sends one on the live socket. */
  const fake = async (extra: () => Record<string, unknown>): Promise<{ port: number; sendReady(): void; clientPort(): number }> => {
    let live: WebSocket | null = null;
    let clientPort = 0;
    const ready = (): void => { live?.send(JSON.stringify({ t: 'ready', v: 1, ...extra() })); };
    wss = await new Promise<WebSocketServer>((resolve) => { const s: WebSocketServer = new WebSocketServer({ host: '127.0.0.1', port: 0 }, () => { resolve(s); }); });
    wss.on('connection', (ws, req) => {
      live = ws;
      clientPort = req.socket.remotePort ?? 0;
      ws.on('message', (raw) => { if ((JSON.parse(raw.toString()) as { t?: unknown }).t === 'hello') ready(); });
    });
    const address = wss.address();
    return { port: typeof address === 'object' && address !== null ? address.port : 0, sendReady: ready, clientPort: () => clientPort };
  };
  const connect = (port: number, peerSeams = TEST_PEER_SEAMS): ConnectedFleet => connectFleet({
    url: `ws://127.0.0.1:${port}`, token: TOKEN, heartbeatMs: 60_000, reconnectMinMs: 30, reconnectMaxMs: 100, peerSeams,
  });

  it("stores a ready without host as 'absent', and the peer measured on its socket", async () => {
    spyConsole();
    const f = await fake(() => ({}));
    fleet = connect(f.port);
    await vi.waitFor(() => expect(fleet!.state.connected).toBe(true), { timeout: 3000 });
    expect(fleet.state.hostReport).toBe('absent');
    expect(fleet.state.peer).toEqual({ locality: 'local', uid: 'unmeasured' });
    expect(fleet.state.readySerial).toBe(1);
  });

  it('a client given no peer seams measures no peer: it reads unmeasured and never reads the live host', async () => {
    spyConsole();
    const f = await fake(() => ({}));
    // Over loopback, any measurement would read `local`: `unmeasured` here means nothing was measured (review F7).
    fleet = connectFleet({ url: `ws://127.0.0.1:${f.port}`, token: TOKEN, heartbeatMs: 60_000, reconnectMinMs: 30, reconnectMaxMs: 100 });
    await vi.waitFor(() => expect(fleet!.state.connected).toBe(true), { timeout: 3000 });
    expect(fleet.state.peer).toEqual({ locality: 'unmeasured', uid: 'unmeasured' });
  });

  it("stores a malformed host as 'malformed' and logs one line with no digest in it, once per change", async () => {
    spyConsole();
    let host: unknown = { uid: 1, machine: DIGEST.slice(1), boot: DIGEST };
    const f = await fake(() => ({ host }));
    fleet = connect(f.port);
    await vi.waitFor(() => expect(fleet!.state.hostReport).toBe('malformed'), { timeout: 3000 });
    const malformedLines = (): string[] => lines.filter((l) => l.includes('host report is malformed'));
    expect(malformedLines()).toEqual(["ccrc-server: agent link: the agent's host report is malformed"]);
    f.sendReady();
    await vi.waitFor(() => expect(fleet!.state.readySerial).toBe(2), { timeout: 3000 });
    expect(malformedLines()).toHaveLength(1);
    host = { uid: 1, machine: DIGEST, boot: DIGEST };
    f.sendReady();
    await vi.waitFor(() => expect(fleet!.state.hostReport).toEqual({ uid: 1, machine: DIGEST, boot: DIGEST }), { timeout: 3000 });
    host = 'garbage';
    f.sendReady();
    await vi.waitFor(() => expect(fleet!.state.hostReport).toBe('malformed'), { timeout: 3000 });
    expect(malformedLines()).toHaveLength(2);
  });

  it("a reconnect to an agent that omits the field resets it to 'absent'", async () => {
    spyConsole();
    let extra: Record<string, unknown> = { host: { uid: 1, machine: DIGEST, boot: 'unmeasured' } };
    const f = await fake(() => extra);
    fleet = connect(f.port);
    await vi.waitFor(() => expect(fleet!.state.hostReport).toEqual({ uid: 1, machine: DIGEST, boot: 'unmeasured' }), { timeout: 3000 });
    extra = {};
    fleet.client.ws?.close();
    await vi.waitFor(() => expect(fleet!.state.hostReport).toBe('absent'), { timeout: 3000 });
  });

  it('a second ready on one socket re-measures the peer, on that socket', async () => {
    spyConsole();
    let uid = 2000;
    let f: Awaited<ReturnType<typeof fake>> | undefined;
    const hex = (n: number): string => n.toString(16).toUpperCase().padStart(4, '0');
    const seams = {
      interfaceAddresses: () => [],
      // The agent's row: its local port is the fake agent's, its remote port the client's own, as the fake saw it.
      tables: () => [`  sl  local_address rem_address   st\n   0: 0100007F:${hex(f!.port)} 0100007F:${hex(f!.clientPort())} 01 00000000:00000000 00:00000000 00000000  ${uid}        0 1 1\n`],
    };
    f = await fake(() => ({}));
    fleet = connect(f.port, seams);
    await vi.waitFor(() => expect(fleet!.state.peer).toEqual({ locality: 'local', uid: 2000 }), { timeout: 3000 });
    uid = 3000;
    f.sendReady();
    await vi.waitFor(() => expect(fleet!.state.peer).toEqual({ locality: 'local', uid: 3000 }), { timeout: 3000 });
    expect(fleet.state.readySerial).toBe(2);
    // A reconnect is a new socket with a new client port: the peer is measured on it, never on the first one.
    const before = f.clientPort();
    uid = 4000;
    fleet.client.ws?.close();
    await vi.waitFor(() => expect(fleet!.state.readySerial).toBe(3), { timeout: 3000 });
    expect(f.clientPort()).not.toBe(before);
    expect(fleet.state.peer).toEqual({ locality: 'local', uid: 4000 });
  });
});
