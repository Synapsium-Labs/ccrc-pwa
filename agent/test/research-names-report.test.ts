// The fleet box's names on the agent's ready frame (Overlord W2r PR 4, plan docs/superpowers/plans/2026-12-06-overlord-w2r-fetcher.md,
// Task 8, ruling 6): the host name and interface addresses the research fetcher refuses. Each case injects the answer through
// the `boxNames` seam, so no case reads or prints the live host's names; the one case over the default reader checks only its
// shape. Addresses are built from their parts, never written out.
import { afterEach, describe, expect, it } from 'vitest';
import { boxNamesOrUnmeasured, readBoxNames, type RunningAgent } from '../src/server.js';
import { readReadyBoxNames, type AgentReady } from '../../shared/agent-protocol.js';
import { boot, makeFixture, TestClient } from './helpers.js';

const v4 = [192, 0, 2, 7].join('.');
const v6 = ['2001', 'db8', '', '7'].join(':');

describe('the ready frame carries the box names', () => {
  let agent: RunningAgent | undefined;
  const clients: TestClient[] = [];
  const connect = (port: number): TestClient => { const c = new TestClient(port); clients.push(c); return c; };
  afterEach(async () => {
    for (const c of clients.splice(0)) c.ws.close();
    if (agent) await agent.close();
    agent = undefined;
  });

  it('sends the seam\'s names, which the server\'s one reader accepts whole', async () => {
    const names = { host: 'box-west', addresses: [v4, v6] };
    agent = await boot(makeFixture(), { boxNames: () => names });
    const ready = await connect(agent.port).hello() as AgentReady;
    expect(ready.boxNames).toEqual(names);
    expect(readReadyBoxNames(ready.boxNames)).toEqual({ kind: 'names', names });
  });

  it('a seam that throws sends unmeasured, never an empty list or no field', async () => {
    agent = await boot(makeFixture(), { boxNames: () => { throw new Error('no interface list'); } });
    const ready = await connect(agent.port).hello() as AgentReady;
    expect(ready.boxNames).toBe('unmeasured');
    expect(readReadyBoxNames(ready.boxNames)).toEqual({ kind: 'unmeasured' });
  });

  it('the names are read at every ready, not once at boot', async () => {
    let host = 'box-west';
    agent = await boot(makeFixture(), { boxNames: () => ({ host, addresses: [] }) });
    expect((await connect(agent.port).hello() as AgentReady).boxNames).toEqual({ host: 'box-west', addresses: [] });
    host = 'box-east';
    expect((await connect(agent.port).hello() as AgentReady).boxNames).toEqual({ host: 'box-east', addresses: [] });
  });

  it('the default reader answers a host name and addresses its reader accepts, and the guard maps a throw', () => {
    const read = boxNamesOrUnmeasured(readBoxNames);
    expect(read).not.toBe('unmeasured');
    expect(readReadyBoxNames(read).kind).toBe('names');
    expect(boxNamesOrUnmeasured(() => { throw new Error('x'); })).toBe('unmeasured');
  });
});
