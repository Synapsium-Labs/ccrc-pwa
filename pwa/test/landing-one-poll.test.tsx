// Desktop polish wave 216, fix round 1 (review 4533 F3, the coordinator's Q2 ruling): the landing line is polled ONCE per
// project, by the one `useLandingLines` call the fleet chrome holds, however many places are mounted that draw it. This
// renders the real chrome provider and the real `FleetCards` (a desk's left panel with a session open), over the real
// hook and the real poll primitive, with `api.landingLine` as the injected reader, and counts the reads: one per project
// the cards name, per mount and per poll tick, and none for a project they do not name. A second call of the hook (in
// `FleetCards`, or later in the overview card's Landing section) reads every project again and reds it.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup } from '@testing-library/react';
import type { UpdatesView } from '../../shared/api';
import { FleetCards } from '../src/fleet/FleetCards';
import { resetLandingLineOpen } from '../src/fleet/foldState';
import { LANDING_LINE_POLL_MS } from '../src/fleet/useLandingLines';
import { api } from '../src/lib/api';
import { resetAcks } from '../src/lib/seen';
import { createFleetStore } from '../src/stores/fleet';
import { renderFleet } from './fleetHost';
import { sess } from './rollupFixture';

const reads: string[] = [];
beforeEach(() => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval'] });
  resetLandingLineOpen();
  window.localStorage.clear();
  resetAcks();
  reads.length = 0;
  vi.spyOn(api, 'updates').mockReturnValue(new Promise<UpdatesView>(() => {}));
  vi.spyOn(api, 'landingLine').mockImplementation((project: string) => {
    reads.push(project);
    return Promise.resolve({ ok: true, project, operatorPaused: false, mainRedHold: false, entries: [], order: { paused: false, order: [], head: null } });
  });
  vi.stubGlobal('fetch', vi.fn(() => new Promise<Response>(() => {})));
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

const flush = async (): Promise<void> => { await act(async () => { for (let i = 0; i < 10; i++) await Promise.resolve(); }); };
const count = (p: string): number => reads.filter((r) => r === p).length;
const fleetStore = (): ReturnType<typeof createFleetStore> => {
  const store = createFleetStore({
    makeSocket: () => ({ onopen: null, onmessage: null, onclose: null, onerror: null, close(): void {} }) as unknown as WebSocket,
  });
  store.setState({ conn: 'open', fleetFrameSeen: true, runsFrameSeen: true, runs: [], sessions: [sess('lane-a-one', 'project-a'), sess('lane-b-one', 'project-b')] });
  return store;
};

describe('one landing poll per project (wave 216, review 4533 F3)', () => {
  it('a desk with the left panel and a session open reads each project the cards name once on mount and once per tick, and no other project', async () => {
    renderFleet(<FleetCards selectedId="lane-a-one" onOpen={() => {}} />, fleetStore());
    await flush();
    expect([...new Set(reads)].sort(), 'only the projects the cards name').toEqual(['project-a', 'project-b']);
    expect({ a: count('project-a'), b: count('project-b') }, 'one read each on mount').toEqual({ a: 1, b: 1 });
    await act(async () => { vi.advanceTimersByTime(LANDING_LINE_POLL_MS); });
    await flush();
    expect({ a: count('project-a'), b: count('project-b') }, 'one more read each per poll tick').toEqual({ a: 2, b: 2 });
    await act(async () => { vi.advanceTimersByTime(LANDING_LINE_POLL_MS); });
    await flush();
    expect({ a: count('project-a'), b: count('project-b') }, 'and one more on the next').toEqual({ a: 3, b: 3 });
    expect([...new Set(reads)].sort(), 'still only the projects the cards name').toEqual(['project-a', 'project-b']);
  });
});
