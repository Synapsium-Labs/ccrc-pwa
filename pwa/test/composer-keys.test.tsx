// The composer's keys in the shortcut sheet (desktop polish wave 210, review 4419 A4 and A2): the slot the mounted
// composer publishes them in (`session/composerKeys.ts`), and the real session screen's value of the prop that says its
// page binds the Escape interrupt. Each case reads the sheet a person opens with `?`, so it holds what the slot is for.
//
// RED FIRST, and what each case catches:
//   an unmount that empties the slot whoever published last .......... "a composer's unmount leaves the keys another composer published"
//   the layer reading the slot without subscribing to it ............. "the open sheet follows a composer mounting and unmounting"
//   a publish that keeps the first value of `escapeInterrupt`, or ..... "a composer re-rendered with another escapeInterrupt …"
//     an unmount that clears the first value, not the latest
//   `escapeInterrupt` dropped or false at the session screen's call .. "the session screen's composer lists Stop the turn …"
//
// The session screen's harness is `session-screen-refusals.test.tsx`'s, down to the Virtuoso stand-in jsdom needs.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import type { ReactNode } from 'react';
import type { FleetSession } from '../../shared/api';
import { CommandLayer } from '../src/command/CommandLayer';
import { SessionScreen } from '../src/screens/SessionScreen';
import { Composer } from '../src/session/Composer';
import { createSessionStore } from '../src/stores/session';
import { createFleetStore } from '../src/stores/fleet';
import { fleetSession as baseSession } from './fleetFixture';
import { TEST_ROSTER } from './rosterFixture';

vi.mock('react-virtuoso', async () => {
  const React = await import('react');
  return {
    Virtuoso: (props: { totalCount: number; itemContent: (i: number) => ReactNode }) =>
      React.createElement('div', { 'data-testid': 'virtuoso' },
        Array.from({ length: props.totalCount }, (_, i) =>
          React.createElement('div', { key: i }, props.itemContent(i)))),
  };
});

const { ensure, route, restore, prompt } = vi.hoisted(() => ({
  ensure: vi.fn().mockResolvedValue(undefined),
  route: vi.fn().mockResolvedValue(undefined),
  restore: vi.fn().mockResolvedValue(undefined),
  prompt: vi.fn().mockResolvedValue(undefined),
}));

vi.mock('../src/lib/api', async () => {
  const actual = await vi.importActual<typeof import('../src/lib/api')>('../src/lib/api');
  return { ...actual, api: { ...actual.api, ensure, route, restore, prompt } };
});

/** A fine pointer, where the sheet lists the composer's keys; every other query answers false. */
const stubFinePointer = (): void => {
  vi.stubGlobal('matchMedia', (q: string) => ({
    matches: q.includes('pointer: fine'),
    media: q, addEventListener: () => {}, removeEventListener: () => {},
    addListener: () => {}, removeListener: () => {}, onchange: null, dispatchEvent: () => false,
  }));
};

beforeEach(() => {
  stubFinePointer();
  vi.stubGlobal('fetch', vi.fn(async () => new Response('{}', { status: 200 })));
});
afterEach(() => { cleanup(); vi.unstubAllGlobals(); vi.restoreAllMocks(); });

const SEND = 'Send: Enter';
const NEWLINE = 'New line: Shift+Enter';
const STOP = 'Stop the turn, outside the message box: Esc';

const sheet = (): HTMLElement | null => screen.queryByRole('dialog', { name: 'Keyboard shortcuts' });
const openSheet = (): void => {
  fireEvent.keyDown(document.body, { key: '?', shiftKey: true });
  expect(sheet(), 'the sheet opens').not.toBeNull();
};
/** The open sheet's own key rows (the composer's), each as "title: key+key". */
const ownRows = (): string[] => within(sheet()!).getAllByRole('listitem')
  .map((li) => `${li.firstElementChild?.textContent ?? ''}: ${[...li.querySelectorAll('kbd')].map((k) => k.textContent).join('+')}`)
  .filter((r) => [SEND, NEWLINE, STOP].includes(r));

describe('the slot the composer publishes its keys in (review 4419 A4)', () => {
  // Two composers are never mounted together today (the detail ladder renders one route), but the slot's contract is that
  // an unmount clears only its own value, so a composer that mounted in its place keeps its keys.
  it("a composer's unmount leaves the keys another composer published", () => {
    const tree = (both: boolean): ReactNode => (
      <>
        <CommandLayer openNewSession={() => {}} />
        {both && <Composer key="first" onSend={vi.fn()} pending={[]} escapeInterrupt />}
        <Composer key="second" onSend={vi.fn()} pending={[]} />
      </>
    );
    const r = render(tree(true));
    openSheet();
    expect(ownRows(), 'both mounted: the later one published').toEqual([SEND, NEWLINE]);
    r.rerender(tree(false));
    expect(ownRows(), 'the earlier one unmounted: the later one\'s keys stand').toEqual([SEND, NEWLINE]);
  });

  it('the open sheet follows a composer mounting and unmounting', () => {
    const tree = (mounted: boolean): ReactNode => (
      <>
        <CommandLayer openNewSession={() => {}} />
        {mounted && <Composer onSend={vi.fn()} pending={[]} escapeInterrupt />}
      </>
    );
    const r = render(tree(false));
    openSheet();
    expect(ownRows(), 'no composer: none of its rows').toEqual([]);
    r.rerender(tree(true));
    expect(ownRows(), 'a composer mounts under the open sheet: its rows appear').toEqual([SEND, NEWLINE, STOP]);
    r.rerender(tree(false));
    expect(ownRows(), 'it unmounts: its rows go').toEqual([]);
  });

  it('a composer re-rendered with another escapeInterrupt replaces its keys, and its unmount clears the latest', () => {
    const tree = (mounted: boolean, escape: boolean): ReactNode => (
      <>
        <CommandLayer openNewSession={() => {}} />
        {mounted && <Composer onSend={vi.fn()} pending={[]} escapeInterrupt={escape} />}
      </>
    );
    const r = render(tree(true, true));
    openSheet();
    expect(ownRows(), 'bound').toEqual([SEND, NEWLINE, STOP]);
    r.rerender(tree(true, false));
    expect(ownRows(), 'no longer bound: no Stop the turn').toEqual([SEND, NEWLINE]);
    r.rerender(tree(true, true));
    expect(ownRows(), 'bound again').toEqual([SEND, NEWLINE, STOP]);
    r.rerender(tree(false, true));
    expect(ownRows(), 'unmounted after the changes: the slot is empty').toEqual([]);
  });
});

// Review 4419 A2, the coordinator's ruling: the real session screen's value of `escapeInterrupt` was held only by a
// browser file the merge queue runs. Here the screen is rendered as the app renders it, under the command layer, so the
// prop dropped or set false at its call site goes red in jsdom.
describe("the session screen's composer (review 4419 A2)", () => {
  const ID = 'claude:project-a';
  const fakeSocket = (): WebSocket =>
    ({ onopen: null, onmessage: null, onclose: null, onerror: null, close(): void {} }) as unknown as WebSocket;
  const session = (patch: Partial<FleetSession> = {}): FleetSession =>
    baseSession({ id: ID, project: 'project-a', workdir: '/w/project-a', model: 'Sonnet 5', effort: 'medium', ...patch });

  it('the session screen\'s composer lists Stop the turn in the sheet and names Escape in its sentence', () => {
    const store = createSessionStore(ID, { makeSocket: fakeSocket, api: { prompt } });
    const fleet = createFleetStore();
    act(() => { fleet.setState({ roster: TEST_ROSTER, conn: 'open', sessions: [session()] }); });
    render(<><CommandLayer openNewSession={() => {}} /><SessionScreen id={ID} store={store} fleet={fleet} /></>);
    act(() => { store.setState({ uuid: 'u1', status: 'idle' }); });
    openSheet();
    expect(ownRows(), 'the screen binds the Escape interrupt, so its composer says so').toEqual([SEND, NEWLINE, STOP]);
    const spoken = [...document.querySelectorAll('.composer .sr-only')].map((p) => p.textContent ?? '');
    expect(spoken.some((s) => s.includes('Escape outside the message box stops the turn')), 'the sentence names Escape').toBe(true);
  });
});
