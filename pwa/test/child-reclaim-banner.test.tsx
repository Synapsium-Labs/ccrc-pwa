// The reclaim row on /runs (child-reclamation spec §5.8, §5.9): the switch on
// automatic child reclamation and the fleet-level attention list, in the pause
// banner's shape — rendered only once a coord frame has arrived, never
// optimistic, refusals inline. `coord-banner.test.tsx` is the template, case
// for case, because the row must behave exactly as its neighbour does.
import { describe, it, expect, afterEach, vi } from 'vitest';
import { act, cleanup, render, screen, fireEvent } from '@testing-library/react';
import type { AttentionRow, ChildReclaimAttention, CoordCapsView, CoordStatus } from '../../shared/api';
import { ChildReclaimBanner } from '../src/fleet/ChildReclaimBanner';
import {
  CHILD_RECLAIM_MARKER_GLYPH, CHILD_RECLAIM_MARKER_WORD, childReclaimAttentionOf, childReclaimMarker,
} from '../src/fleet/childReclaimWords';
import { EXPIRY_KIND_WORD, expiryAttentionOf } from '../src/fleet/expiryWords';
import { DEAD_COORDINATOR_KIND_WORD, deadCoordinatorAttentionOf } from '../src/fleet/deadCoordinatorWords';
import { COORD_CONFIRM_MS } from '../src/fleet/coordWords';
import { ApiError, COORD_UNSUPPORTED_TEXT } from '../src/lib/api';
import { ToastHost } from '@overlord/ui';
import { FleetScreen } from '../src/screens/FleetScreen';
import { renderFleet } from './fleetHost';
import { RunsScreen } from './runs-board';
import { RunsAdvancedScreen } from '../src/screens/RunsAdvancedScreen';
import { createFleetStore, type FleetStore } from '../src/stores/fleet';

afterEach(() => { cleanup(); vi.restoreAllMocks(); });

const makeStore = (): FleetStore => createFleetStore({
  makeSocket: () => ({ onopen: null, onmessage: null, onclose: null, onerror: null,
    close(): void {} }) as unknown as WebSocket,
});

const coord = (over: Partial<CoordStatus> = {}): CoordStatus =>
  ({ pause: 'clear', mail: 'clear', reclaim: 'clear', childReclaimAttention: [], ...over });

const item = (over: Partial<Extract<ChildReclaimAttention, { kind: 'terminal' }>> = {}):
  Extract<ChildReclaimAttention, { kind: 'terminal' }> => ({
  kind: 'terminal', sessionId: 'ccrc-pwa-quiet-basin', runId: 41, token: 'tree-unreadable',
  sentence: 'ccrc could not read this worktree, so it cannot prove nothing here would be lost. Nothing was removed.',
  at: Date.now() - 60_000, ...over,
});

/** The `AttentionRow` the child lane's reader makes of a single child, and of a collapsed kept line. */
const childRow = (a: { sessionId: string; runId: number | null; sentence: string }): AttentionRow => ({
  lane: 'child-reclaim', key: a.sessionId, kind: null, who: [[{ sessionId: a.sessionId, runId: a.runId }]],
  sentence: a.sentence, sentenceFirst: false,
});
const keptManyRow = (a: { word: string; sentence: string; members: readonly { sessionId: string; runId: number }[] }):
  AttentionRow => ({
  lane: 'child-reclaim', key: `kept-many ${a.word}`, kind: null,
  who: a.members.map((m) => [{ sessionId: m.sessionId, runId: m.runId }]), sentence: a.sentence, sentenceFirst: true,
});

const NO_CAPS = (): Promise<CoordCapsView> => new Promise<CoordCapsView>(() => {});

const seen = (store: FleetStore, c: CoordStatus | unknown): void => {
  act(() => { store.setState({ coord: c as CoordStatus, coordFrameSeen: true }); });
};

describe('the reclaim row', () => {
  it('renders NOTHING before any coord frame — absence is not "running"', () => {
    const { container } = render(<ChildReclaimBanner store={makeStore()} />);
    expect(container).toBeEmptyDOMElement();
  });

  it('renders nothing when the payload is there but coordFrameSeen is not — the flag gates, not the payload', () => {
    const store = makeStore();
    act(() => { store.setState({ coord: coord({ reclaim: 'set' }), coordFrameSeen: false }); });
    const { container } = render(<ChildReclaimBanner store={store} />);
    expect(container).toBeEmptyDOMElement();
  });

  it('renders nothing for a frame from a server that predates the field — not "unmeasurable"', () => {
    // An older server sends `{pause, mail}` alone. That is not a registry that
    // failed to list; it is a server that has no switch to show.
    const store = makeStore();
    seen(store, { pause: 'clear', mail: 'clear' });
    const { container } = render(<ChildReclaimBanner store={store} />);
    expect(container).toBeEmptyDOMElement();
  });

  it('renders two cues, word and glyph, from parallel tables — never colour alone', () => {
    const store = makeStore();
    seen(store, coord({ reclaim: 'set' }));
    render(<ChildReclaimBanner store={store} />);
    expect(screen.getByText(CHILD_RECLAIM_MARKER_WORD.set)).toBeInTheDocument();
    const glyph = document.querySelector('.child-reclaim-glyph');
    expect(glyph?.textContent).toBe(CHILD_RECLAIM_MARKER_GLYPH.set);
    expect(glyph).toHaveAttribute('aria-hidden', 'true');
    expect(screen.getByRole('button', { name: 'Resume cleanup' })).toHaveClass('child-reclaim-toggle');
  });

  it('degrades a MarkerState from a newer build to unmeasurable, never a blank cell', () => {
    const store = makeStore();
    seen(store, { ...coord(), reclaim: 'quarantined' });
    render(<ChildReclaimBanner store={store} />);
    expect(screen.getByText(CHILD_RECLAIM_MARKER_WORD.unmeasurable)).toBeInTheDocument();
  });

  // The same word serves a value the registry DID list but this build cannot
  // read (above) and a registry that did not list at all, so it names
  // neither cause.
  it("the 'unmeasurable' word blames no cause — it also covers a value the registry did list", () => {
    expect(CHILD_RECLAIM_MARKER_WORD.unmeasurable).toBe('cleanup switch unreadable');
    expect(CHILD_RECLAIM_MARKER_WORD.unmeasurable).not.toMatch(/registry/i);
  });

  // The server sends `reclaim` unconditionally, even from a fleet box that
  // lacks the reclaim capabilities — where the sweep
  // does nothing and the route answers 501. `clear` must claim only the
  // SWITCH's own state, never that reclamation is actually running, so a
  // capability-less box's honesty comes from the tap's own inline 501, not
  // from this word overclaiming what the frame cannot back.
  it("the 'clear' word claims only the switch's state — never that reclamation is running", () => {
    expect(CHILD_RECLAIM_MARKER_WORD.clear).toBe('cleanup not paused');
    expect(CHILD_RECLAIM_MARKER_WORD.clear).not.toMatch(/reclaimed when|runs close|is running/i);
  });

  it("taps call childReclaimPause('on') and show pausing… — the word does NOT flip", async () => {
    const store = makeStore();
    seen(store, coord({ reclaim: 'clear' }));
    const childReclaimPause = vi.fn(() => new Promise<void>(() => {}));
    render(<ChildReclaimBanner store={store} childReclaimPause={childReclaimPause} />);
    fireEvent.click(screen.getByRole('button', { name: 'Pause cleanup' }));
    expect(childReclaimPause).toHaveBeenCalledWith('on');
    expect(await screen.findByText('pausing…')).toBeInTheDocument();
    expect(screen.getByText(CHILD_RECLAIM_MARKER_WORD.clear)).toBeInTheDocument();
  });

  it("a set switch taps childReclaimPause('off')", () => {
    const store = makeStore();
    seen(store, coord({ reclaim: 'set' }));
    const childReclaimPause = vi.fn(() => new Promise<void>(() => {}));
    render(<ChildReclaimBanner store={store} childReclaimPause={childReclaimPause} />);
    fireEvent.click(screen.getByRole('button', { name: 'Resume cleanup' }));
    expect(childReclaimPause).toHaveBeenCalledWith('off');
  });

  // The 'off' direction's own busy label —
  // only the 'on' direction's 'pausing…' had a case.
  it("a resume tap shows resuming… — the word does NOT flip either", async () => {
    const store = makeStore();
    seen(store, coord({ reclaim: 'set' }));
    const childReclaimPause = vi.fn(() => new Promise<void>(() => {}));
    render(<ChildReclaimBanner store={store} childReclaimPause={childReclaimPause} />);
    fireEvent.click(screen.getByRole('button', { name: 'Resume cleanup' }));
    expect(childReclaimPause).toHaveBeenCalledWith('off');
    expect(await screen.findByText('resuming…')).toBeInTheDocument();
    expect(screen.getByText(CHILD_RECLAIM_MARKER_WORD.set)).toBeInTheDocument();
  });

  // `marker !== 'set'` reads `'unmeasurable'`
  // as "not set" too, so a tap on it asks `'on'` — the fail direction of the
  // one control is STOP deletion, never resume it, even from doubt.
  it("a tap on 'unmeasurable' asks childReclaimPause('on') — doubt fails toward stopping deletion", () => {
    const store = makeStore();
    seen(store, { ...coord(), reclaim: 'quarantined' });
    const childReclaimPause = vi.fn(() => new Promise<void>(() => {}));
    render(<ChildReclaimBanner store={store} childReclaimPause={childReclaimPause} />);
    fireEvent.click(screen.getByRole('button'));
    expect(childReclaimPause).toHaveBeenCalledWith('on');
  });

  it('settles only when a LATER frame reports the value the tap asked for', async () => {
    const store = makeStore();
    seen(store, coord({ reclaim: 'clear' }));
    render(<ChildReclaimBanner store={store} childReclaimPause={vi.fn().mockResolvedValue(undefined)} />);
    fireEvent.click(screen.getByRole('button'));
    expect(await screen.findByText('pausing…')).toBeInTheDocument();
    seen(store, coord({ reclaim: 'clear', childReclaimAttention: [item()] }));   // a frame, still disagreeing
    expect(screen.getByText('pausing…')).toBeInTheDocument();
    // The settle effect keys on `marker` alone, so
    // a frame whose `reclaim` value CHANGES but still is not the value the tap
    // asked for ('set') must not settle either — the guard is `marker ===
    // wantedRef.current`, never merely "marker changed".
    seen(store, { ...coord(), reclaim: 'quarantined' });
    expect(screen.getByText('pausing…')).toBeInTheDocument();
    seen(store, coord({ reclaim: 'set' }));
    expect(await screen.findByText('Resume cleanup')).toBeInTheDocument();
    expect(screen.getByText(CHILD_RECLAIM_MARKER_WORD.set)).toBeInTheDocument();
  });

  it('renders "unconfirmed — check /runs" when no frame confirms inside COORD_CONFIRM_MS', async () => {
    vi.useFakeTimers();
    try {
      const store = makeStore();
      seen(store, coord({ reclaim: 'clear' }));
      render(<ChildReclaimBanner store={store} childReclaimPause={vi.fn().mockResolvedValue(undefined)} />);
      fireEvent.click(screen.getByRole('button'));
      await act(async () => { await vi.advanceTimersByTimeAsync(0); });
      await act(async () => { await vi.advanceTimersByTimeAsync(COORD_CONFIRM_MS); });
      expect(screen.getByText('unconfirmed — check /runs')).toBeInTheDocument();
    } finally {
      vi.useRealTimers();
    }
  });

  it('renders the 501 inline with the one shared sentence, and drops back to idle', async () => {
    const store = makeStore();
    seen(store, coord());
    const childReclaimPause = vi.fn().mockRejectedValue(new ApiError(501, { ok: false, error: 'unsupported' }));
    render(<ChildReclaimBanner store={store} childReclaimPause={childReclaimPause} />);
    fireEvent.click(screen.getByRole('button'));
    expect(await screen.findByText(COORD_UNSUPPORTED_TEXT)).toBeInTheDocument();
    expect(document.querySelector('.child-reclaim-error')).not.toBeNull();
    expect(screen.queryByText('pausing…')).toBeNull();
  });

  it("renders the 502's stderr inline, not as a toast", async () => {
    const store = makeStore();
    seen(store, coord());
    const childReclaimPause = vi.fn().mockRejectedValue(
      new ApiError(502, { ok: false, stderr: 'ccd: reclaim-pause: permission denied' }));
    render(<><ChildReclaimBanner store={store} childReclaimPause={childReclaimPause} /><ToastHost /></>);
    fireEvent.click(screen.getByRole('button'));
    expect(await screen.findByText('ccd: reclaim-pause: permission denied')).toBeInTheDocument();
    expect(document.querySelector('.toast')).toBeNull();
  });

  // `inlinePauseError` has no `bad-request`
  // arm — a 400 must fall through to the ordinary toast like CoordBanner's own.
  it('a 400 (bad-request) falls through to the ordinary toast, not the inline banner', async () => {
    const store = makeStore();
    seen(store, coord());
    const childReclaimPause = vi.fn().mockRejectedValue(new ApiError(400, { ok: false, error: 'bad-request' }));
    render(<><ChildReclaimBanner store={store} childReclaimPause={childReclaimPause} /><ToastHost /></>);
    fireEvent.click(screen.getByRole('button'));
    expect(await screen.findByText(/bad-request/i)).toBeInTheDocument();
    expect(document.querySelector('.toast')).not.toBeNull();
    expect(document.querySelector('.child-reclaim-error')).toBeNull();
  });

  it('lists each child a terminal refusal left standing, with the SERVER\'s sentence and its run', () => {
    const store = makeStore();
    const a = item();
    const b = item({ sessionId: 'ccrc-pwa-dry-fern', runId: null, token: 'containment-unproven', sentence: 'a nested checkout of another repository holds work' });
    seen(store, coord({ childReclaimAttention: [a, b] }));
    render(<ChildReclaimBanner store={store} />);
    const rows = [...document.querySelectorAll('.child-reclaim-item')];
    expect(rows).toHaveLength(2);
    expect(rows[0]!.textContent).toContain('run #41');
    expect(rows[0]!.textContent).toContain(a.sessionId);
    expect(rows[0]!.textContent).toContain(a.sentence);
    expect(rows[1]!.textContent).toContain(b.sessionId);
    expect(rows[1]!.textContent).not.toContain('run #');
    // The PWA maps no token: the token itself is never the rendered text.
    expect(rows[0]!.textContent).not.toContain('tree-unreadable');
    // A report, not a tap: the only INTERACTIVE element on the row is the
    // switch — buttons AND links, so a future remedy link on a row would fail
    // this too (the assertion counts both, not buttons only).
    expect([...screen.queryAllByRole('button'), ...screen.queryAllByRole('link')]).toHaveLength(1);
  });

  it('renders no list when nothing is standing', () => {
    const store = makeStore();
    seen(store, coord());
    render(<ChildReclaimBanner store={store} />);
    expect(document.querySelector('.child-reclaim-attention')).toBeNull();
  });

  // `role="status"` wraps the switch readout ALONE —
  // a changing attention list must not spam a live region with every
  // standing child's sentence on each sweep tick.
  it('role="status" covers the switch readout only, not the attention list', () => {
    const store = makeStore();
    seen(store, coord({ childReclaimAttention: [item()] }));
    render(<ChildReclaimBanner store={store} />);
    const status = screen.getByRole('status');
    expect(status.querySelector('.child-reclaim-attention')).toBeNull();
    expect(status.textContent).toContain(CHILD_RECLAIM_MARKER_WORD.clear);
    expect(document.querySelector('.child-reclaim-attention')).not.toBeNull();
  });

  // The twin of `coord-banner.test.tsx`'s own case: a NEW reading of this
  // row's switch retires an inline refusal about the old one, so a 501 never
  // sits under a word that has since moved on.
  it('clears an inline refusal when a later frame moves the reclaim switch — no stale 501 under a row that has moved on', async () => {
    const store = makeStore();
    seen(store, coord({ reclaim: 'clear' }));
    const childReclaimPause = vi.fn().mockRejectedValue(new ApiError(501, { ok: false, error: 'unsupported' }));
    render(<ChildReclaimBanner store={store} childReclaimPause={childReclaimPause} />);
    fireEvent.click(screen.getByRole('button'));
    expect(await screen.findByText(COORD_UNSUPPORTED_TEXT)).toBeInTheDocument();

    // The switch is raised another way (by hand on the box, or from a second
    // phone): the refusal above belonged to before.
    seen(store, coord({ reclaim: 'set' }));
    expect(screen.queryByText(COORD_UNSUPPORTED_TEXT)).toBeNull();
    expect(document.querySelector('.child-reclaim-error')).toBeNull();
    expect(screen.getByText(CHILD_RECLAIM_MARKER_WORD.set)).toBeInTheDocument();
  });

  // This row's own direction: the
  // frame now carries both rows' facts. A frame that changes only the PAUSE
  // row's fields (`pause`/`mail`) must not clear THIS row's inline refusal —
  // `reclaim` itself never moved, so nothing this row measured changed.
  it('an inline refusal survives a frame that changes only the pause row\'s fields — reclaim did not move', async () => {
    const store = makeStore();
    seen(store, coord());
    const childReclaimPause = vi.fn().mockRejectedValue(new ApiError(501, { ok: false, error: 'unsupported' }));
    render(<ChildReclaimBanner store={store} childReclaimPause={childReclaimPause} />);
    fireEvent.click(screen.getByRole('button'));
    expect(await screen.findByText(COORD_UNSUPPORTED_TEXT)).toBeInTheDocument();

    // A frame lands that differs ONLY in `pause` — this row's own field,
    // `reclaim`, is unchanged.
    seen(store, coord({ pause: 'set' }));
    expect(screen.getByText(COORD_UNSUPPORTED_TEXT)).toBeInTheDocument();
    expect(document.querySelector('.child-reclaim-error')).not.toBeNull();
  });

  it('mounts on Advanced, after the pause switch, and nowhere else: not on the board, not on the fleet', () => {
    const store = makeStore();
    seen(store, coord());
    const board = render(<RunsScreen store={store} loadRuns={async () => ({ runs: [] })} loadCaps={NO_CAPS} />);
    expect(board.container.querySelector('.child-reclaim-banner')).toBeNull();
    cleanup();
    const { container } = render(<RunsAdvancedScreen store={store} read={async () => ({ ok: true, exact: null, runs: [], reviewsOf: [], next: null })} loadCaps={NO_CAPS} />);
    const order = [...container.querySelectorAll('.coord-banner, .child-reclaim-banner')];
    expect(order).toEqual([container.querySelector('.coord-banner'), container.querySelector('.child-reclaim-banner')]);
    cleanup();
    const fleet = makeStore();
    act(() => { fleet.setState({ conn: 'open', sessions: [], coord: coord(), coordFrameSeen: true }); });
    renderFleet(<FleetScreen store={fleet} />);
    expect(document.querySelector('.child-reclaim-banner')).toBeNull();
  });
});

describe('the two tolerant readers', () => {
  it('childReclaimMarker: absent → null, unknown → unmeasurable, known → itself', () => {
    expect(childReclaimMarker(null)).toBeNull();
    expect(childReclaimMarker({ pause: 'clear', mail: 'clear' })).toBeNull();
    expect(childReclaimMarker({ reclaim: 'weird' })).toBe('unmeasurable');
    expect(childReclaimMarker({ reclaim: 'set' })).toBe('set');
  });

  it('childReclaimAttentionOf: absent or malformed → [], and a malformed member is dropped alone', () => {
    expect(childReclaimAttentionOf({ pause: 'clear' })).toEqual([]);
    expect(childReclaimAttentionOf({ childReclaimAttention: 'nope' })).toEqual([]);
    const good = item();
    expect(childReclaimAttentionOf({ childReclaimAttention: [good, { sessionId: 7 }, null, { ...good, runId: '41' }] }))
      .toEqual([childRow(good)]);
  });

  // The case above never isolates any ONE of
  // `isAttention`'s three checks — `{sessionId: 7}` fails BOTH the sessionId
  // and (lacking `sentence`) the sentence check at once, so deleting either
  // alone would still pass it. Each bad member below is wrong in exactly one
  // field, valid in the rest, so each pins its own check.
  it("childReclaimAttentionOf drops a member wrong in exactly ONE field — sessionId, sentence, or runId — each on its own", () => {
    const good = item();
    const badSessionId = { ...good, sessionId: 7 };
    const badSentence = { sessionId: good.sessionId, runId: good.runId };   // no `sentence` at all
    const badRunId = { ...good, runId: '41' };
    expect(childReclaimAttentionOf({ childReclaimAttention: [good, badSessionId] })).toEqual([childRow(good)]);
    expect(childReclaimAttentionOf({ childReclaimAttention: [good, badSentence] })).toEqual([childRow(good)]);
    expect(childReclaimAttentionOf({ childReclaimAttention: [good, badRunId] })).toEqual([childRow(good)]);
  });

  // Only the fields the renderer reads are required —
  // a member with no `token` (or `at`) still reports, rather than an under-
  // count the moment a future server dropped a field this row never shows.
  it('childReclaimAttentionOf accepts a member with no token or at — the renderer never reads either', () => {
    const bare = { sessionId: 'ccrc-pwa-bare-item', runId: null, sentence: 'a sentence with no token or at' };
    expect(childReclaimAttentionOf({ childReclaimAttention: [bare] })).toEqual([childRow(bare)]);
  });

  // `kind` is ADDITIVE on the wire (spec §5.9): a server older than the arms
  // sends items with none, and the one reader reads such an item as it always
  // did. Deleting `kind` from a built item is the older server's frame.
  it('an item from a server older than the arms (no `kind`) still renders its sentence', () => {
    const { kind: _kind, ...older } = item();
    expect(_kind).toBe('terminal');
    expect(childReclaimAttentionOf({ childReclaimAttention: [older] })).toEqual([childRow(older)]);
    const store = makeStore();
    seen(store, coord({ childReclaimAttention: [older as unknown as ChildReclaimAttention] }));
    render(<ChildReclaimBanner store={store} />);
    const rows = [...document.querySelectorAll('.child-reclaim-item')];
    expect(rows).toHaveLength(1);
    expect(rows[0]!.textContent).toContain(older.sentence);
    expect(rows[0]!.textContent).toContain(older.sessionId);
  });
});

// The collapsed kept line (spec §5.9): more than five children kept for one
// reason arrive as ONE `kept-many` item, which has no `sessionId` and carries
// the server's sentence — already stating the count — and the children behind
// it. The PWA counts nothing and maps no word: it renders what it is given.
describe('the collapsed kept line', () => {
  const keptMany = (n: number, over: Partial<Extract<ChildReclaimAttention, { kind: 'kept-many' }>> = {}):
    Extract<ChildReclaimAttention, { kind: 'kept-many' }> => ({
    kind: 'kept-many', word: 'minting-run-absent',
    members: Array.from({ length: n }, (_, i) => ({ sessionId: `ccrc-pwa-kept-${i + 1}`, runId: 200 + i })),
    sentence: `${n} child workspaces are kept for the same reason. For each one: ccrc cannot see the run that minted it, so it keeps the workspace.`,
    ...over,
  });
  const kept = (over: Partial<Extract<ChildReclaimAttention, { kind: 'kept' }>> = {}):
    Extract<ChildReclaimAttention, { kind: 'kept' }> => ({
    kind: 'kept', sessionId: 'ccrc-pwa-kept-single', runId: 171, word: 'coordinating',
    sentence: 'This child coordinates a programme of its own, so ccrc keeps it.', ...over,
  });
  const rowsOf = (): HTMLElement[] => [...document.querySelectorAll<HTMLElement>('.child-reclaim-item')];
  const whoOf = (li: HTMLElement): string[] =>
    [...li.querySelectorAll('.child-reclaim-who')].map((n) => n.textContent ?? '');

  // (i)
  it('a kept-many item with six members renders ONE row: the sentence, then six "run #N · id" lines', () => {
    const store = makeStore();
    const many = keptMany(6);
    seen(store, coord({ childReclaimAttention: [many] }));
    render(<ChildReclaimBanner store={store} />);
    const rows = rowsOf();
    expect(rows).toHaveLength(1);
    expect(rows[0]!.querySelector('.child-reclaim-sentence')?.textContent).toBe(many.sentence);
    expect(whoOf(rows[0]!)).toEqual(many.members.map((m) => `run #${m.runId} · ${m.sessionId}`));
    expect(whoOf(rows[0]!)).toHaveLength(6);
    // The sentence, THEN the member lines: the order of the li's own children.
    expect([...rows[0]!.children].map((c) => c.className))
      .toEqual(['child-reclaim-sentence', ...Array.from({ length: 6 }, () => 'child-reclaim-who')]);
    // The PWA maps no word: the word is a React key and is never the rendered text.
    expect(rows[0]!.textContent).not.toContain(many.word);
    // A report, not a tap: the collapsed line adds no control.
    expect([...screen.queryAllByRole('button'), ...screen.queryAllByRole('link')]).toHaveLength(1);
  });

  // D-5527 / operator ruling 2026-10-18: a reclaim target leads with its programme and wave when the board holds its
  // run (Advanced hands the banner the live frame and All runs' hits), keeping `run #N` as the secondary key.
  it('a target whose run the board holds leads with the programme and wave, then "run #N · id"', () => {
    const store = makeStore();
    const one = kept();
    seen(store, coord({ childReclaimAttention: [one, keptMany(2)] }));
    const r = { id: 171, program: 'port-api', programTitle: 'Port the API', wave: 5, waveOf: 7, kind: 'work' as const };
    const m0 = { id: 200, program: 'tidy-docs', programTitle: 'Tidy the docs', wave: 2, waveOf: null, kind: 'review' as const };
    render(<ChildReclaimBanner store={store} runs={[r, m0]} />);
    const rows = rowsOf();
    expect(whoOf(rows[0]!)).toEqual([`port-api · wave 5 of 7 · run #171 · ${one.sessionId}`]);
    const many = keptMany(2);
    expect(whoOf(rows[1]!)).toEqual(many.members.map((m) =>
      m.runId === 200 ? `tidy-docs · review of wave 2 · run #200 · ${m.sessionId}` : `run #${m.runId} · ${m.sessionId}`));
  });

  // (ii) The existing reader's path: a `kept` item has a `sessionId` and no
  // `at`, and renders like any other item.
  it('a kept item renders "run #171 · id" and its sentence, like any item', () => {
    const store = makeStore();
    const one = kept();
    seen(store, coord({ childReclaimAttention: [one] }));
    render(<ChildReclaimBanner store={store} />);
    const rows = rowsOf();
    expect(rows).toHaveLength(1);
    expect(whoOf(rows[0]!)).toEqual([`run #171 · ${one.sessionId}`]);
    expect(rows[0]!.querySelector('.child-reclaim-sentence')?.textContent).toBe(one.sentence);
    expect(rows[0]!.textContent).not.toContain(one.word);
    expect(childReclaimAttentionOf({ childReclaimAttention: [one] })).toEqual([childRow(one)]);
  });

  // (iii)
  it('a member that is not { sessionId: string, runId: number } is dropped on its own — the other five render', () => {
    const store = makeStore();
    const many = keptMany(6);
    const members = [...many.members];
    members[2] = { sessionId: 'ccrc-pwa-kept-bad', runId: 'x' as unknown as number };
    seen(store, coord({ childReclaimAttention: [{ ...many, members }] }));
    render(<ChildReclaimBanner store={store} />);
    const rows = rowsOf();
    expect(rows).toHaveLength(1);
    expect(whoOf(rows[0]!)).toEqual(many.members.filter((_, i) => i !== 2).map((m) => `run #${m.runId} · ${m.sessionId}`));
    expect(rows[0]!.textContent).not.toContain('run #x');
    expect(rows[0]!.textContent).not.toContain('ccrc-pwa-kept-bad');
  });

  // (iv)
  it('mixed kept and kept-many items keep the SERVER\'s order', () => {
    const store = makeStore();
    const first = kept({ sessionId: 'ccrc-pwa-kept-first', runId: 11 });
    const many = keptMany(6);
    const last = kept({ sessionId: 'ccrc-pwa-kept-last', runId: 12 });
    seen(store, coord({ childReclaimAttention: [first, many, last] }));
    render(<ChildReclaimBanner store={store} />);
    const rows = rowsOf();
    expect(rows).toHaveLength(3);
    expect(rows[0]!.textContent).toContain(first.sessionId);
    expect(rows[1]!.textContent).toContain(many.sentence);
    expect(rows[2]!.textContent).toContain(last.sessionId);
    expect(childReclaimAttentionOf({ childReclaimAttention: [first, many, last] }).map((a) => a.sentence))
      .toEqual([first.sentence, many.sentence, last.sentence]);
    // A group first and a single after it is no different: the reader sorts nothing.
    expect(childReclaimAttentionOf({ childReclaimAttention: [many, last, first] }).map((a) => a.sentence))
      .toEqual([many.sentence, last.sentence, first.sentence]);
  });

  // The two shapes are told apart by `sessionId` — the field the reader
  // checks — never by `members`, which it does not check on a single item. A
  // single child whose wire object carries a stray `members` (null, empty, or
  // anything else) is still one ordinary row with its own run and id, and a
  // collapsed line that also carries a `sessionId` and a `runId` is read as the
  // single child the reader's own check takes it for, its members never rendered.
  it('a single child carrying a stray `members` renders as one ordinary row, never as a collapsed line', () => {
    const base = kept({ sessionId: 'ccrc-pwa-kept-stray', runId: 1 });
    for (const stray of [null, [], 'x']) {
      cleanup();
      const store = makeStore();
      seen(store, coord({ childReclaimAttention: [{ ...base, members: stray } as unknown as ChildReclaimAttention] }));
      render(<ChildReclaimBanner store={store} />);
      const rows = rowsOf();
      expect(rows).toHaveLength(1);
      expect(whoOf(rows[0]!)).toEqual(['run #1 · ccrc-pwa-kept-stray']);
      expect(rows[0]!.querySelector('.child-reclaim-sentence')?.textContent).toBe(base.sentence);
    }
  });

  it('a kept-many item that also carries a sessionId and runId reads as a single child — its members are never rendered unchecked', () => {
    const many = keptMany(3);
    const members = [{ sessionId: 'ccrc-pwa-kept-bad', runId: 'x' as unknown as number }, ...many.members];
    const store = makeStore();
    seen(store, coord({ childReclaimAttention: [
      { ...many, sessionId: 'ccrc-pwa-stray', runId: 7, members } as unknown as ChildReclaimAttention] }));
    render(<ChildReclaimBanner store={store} />);
    const rows = rowsOf();
    expect(rows).toHaveLength(1);
    expect(whoOf(rows[0]!)).toEqual(['run #7 · ccrc-pwa-stray']);
    expect(rows[0]!.textContent).not.toContain('run #x');
  });

  // The reader drops a collapsed line that names nobody, and one wrong in
  // exactly one field — kind, word, sentence, members — each on its own, so each
  // check pins itself.
  it('childReclaimAttentionOf drops a kept-many item left with no member, and one wrong in a single field', () => {
    const good = keptMany(6);
    const noMembers = { ...good, members: [] };
    const allBad = { ...good, members: [{ sessionId: 7, runId: 1 }, { sessionId: 'ccrc-pwa-x', runId: '1' }, null, 'y'] };
    const noWord = { kind: good.kind, sentence: good.sentence, members: good.members };
    const noSentence = { kind: good.kind, word: good.word, members: good.members };
    const membersNotArray = { ...good, members: 'ccrc-pwa-kept-1' };
    // Wrong in `kind` alone: another arm's kind, and none at all.
    const keptKind = { ...good, kind: 'kept' };
    const noKind = { word: good.word, sentence: good.sentence, members: good.members };
    for (const bad of [noMembers, allBad, noWord, noSentence, membersNotArray, keptKind, noKind]) {
      expect(childReclaimAttentionOf({ childReclaimAttention: [good, bad] })).toEqual([keptManyRow(good)]);
    }
    // A member wrong in only its sessionId is dropped alone.
    const oneBadId = { ...good, members: [{ sessionId: 7, runId: 1 }, ...good.members] };
    expect(childReclaimAttentionOf({ childReclaimAttention: [oneBadId] })).toEqual([keptManyRow(good)]);
  });
});

// WORKSPACE LIFECYCLE WAVE 3b (spec 2026-09-24 §5.3, §6 item 1): `reclaim-paused` is the fleet's ONE cleanup switch —
// it stops child reclamation AND the expiry of archived workspaces — so the row's words name the cleanup, not the
// children alone, and the expiry lane's own list renders in the same row, under the children's, from its own field.
describe('the one cleanup switch (wave 3b)', () => {
  it('its words name the cleanup — set, clear and unreadable alike', () => {
    expect(CHILD_RECLAIM_MARKER_WORD).toEqual({
      clear: 'cleanup not paused', set: 'cleanup paused', unmeasurable: 'cleanup switch unreadable' });
    const store = makeStore();
    seen(store, coord({ reclaim: 'clear' }));
    render(<ChildReclaimBanner store={store} />);
    expect(screen.getByRole('button', { name: 'Pause cleanup' })).toBeInTheDocument();
  });

  it('lists the archived workspaces the expiry lane reports, under the children, each with the server’s sentence', () => {
    const store = makeStore();
    seen(store, { ...coord({ childReclaimAttention: [item()] }), expiryAttention: [
      { sessionId: 'ccrc-pwa-brisk-mesa', kind: 'in-use', archivedAt: 1, expiresAt: 2, at: 3,
        sentence: 'kept: process 3453108 (“tmux: server”) in /w/brisk-mesa has its working directory in this archived workspace' },
      { sessionId: 'ccrc-pwa-old-dune', kind: 'would-expire', archivedAt: 1, expiresAt: 2, at: 4,
        sentence: 'would be cleaned up now: the cleanup is not armed (shadow), so nothing was deleted.' },
    ] });
    render(<ChildReclaimBanner store={store} />);
    const list = screen.getByRole('list', { name: 'archived workspaces the cleanup is reporting' });
    expect(list.textContent).toContain(`${EXPIRY_KIND_WORD['in-use']} · ccrc-pwa-brisk-mesa`);
    expect(list.textContent).toContain('process 3453108 (“tmux: server”)');
    expect(list.textContent).toContain(`${EXPIRY_KIND_WORD['would-expire']} · ccrc-pwa-old-dune`);
    expect(list.querySelectorAll('button, a'), 'a report, never a tap').toHaveLength(0);
    // The children's list is its own, and holds no expiry.
    const children = screen.getByRole('list', { name: 'children reclamation could not clean up' });
    expect(children.textContent).not.toContain('brisk-mesa');
  });

  it('the one reader: an absent field reads as no items, a malformed member is dropped alone, an unknown kind is "reported"', () => {
    expect(expiryAttentionOf(coord())).toEqual([]);
    expect(expiryAttentionOf({ expiryAttention: [{ sessionId: 'a', kind: 'held', sentence: 's' }, { sessionId: 7 }] }))
      .toEqual([{ lane: 'expiry', key: 'a', kind: 'held', who: [[{ sessionId: 'a', runId: null }]], sentence: 's',
        sentenceFirst: false }]);
    const store = makeStore();
    seen(store, { ...coord(), expiryAttention: [{ sessionId: 'x', kind: 'newer-kind', sentence: 's' }] });
    render(<ChildReclaimBanner store={store} />);
    expect(screen.getByRole('list', { name: 'archived workspaces the cleanup is reporting' }).textContent).toContain('reported · x');
  });

  it('renders no expiry list when there is nothing to report', () => {
    const store = makeStore();
    seen(store, { ...coord(), expiryAttention: [] });
    render(<ChildReclaimBanner store={store} />);
    expect(screen.queryByRole('list', { name: 'archived workspaces the cleanup is reporting' })).toBeNull();
  });
});

describe('the dead-coordinator lane’s list (workspace lifecycle wave 4)', () => {
  it('lists what the lane reports, under the expiry lane’s list — the breaker naming every claimant it holds — and is never a tap', () => {
    const store = makeStore();
    seen(store, { ...coord(), deadCoordinatorAttention: [
      { kind: 'breaker', claimants: ['demo-coord-a', 'demo-coord-b'], at: 5,
        sentence: '2 coordinators read crashed within 10 minutes of each other (demo-coord-a, demo-coord-b) — a box fault is likelier than 2 crashes, so the lane ends nothing.' },
      { kind: 'would-end', claimants: ['demo-coord-c'], at: 4,
        sentence: 'coordinator demo-coord-c crashed (its pane is gone and nothing is bringing it back) and has stayed dead since 2026-10-07 10:00 UTC.' },
    ] });
    render(<ChildReclaimBanner store={store} />);
    const list = screen.getByRole('list', { name: 'coordinators the cleanup is reporting' });
    expect(list.textContent).toContain(`${DEAD_COORDINATOR_KIND_WORD.breaker} · demo-coord-a, demo-coord-b`);
    expect(list.textContent).toContain(`${DEAD_COORDINATOR_KIND_WORD['would-end']} · demo-coord-c`);
    expect(list.textContent).toContain('so the lane ends nothing');
    expect(list.querySelectorAll('button, a'), 'a report, never a tap').toHaveLength(0);
    expect(screen.queryByRole('list', { name: 'archived workspaces the cleanup is reporting' }), 'never the expiry lane’s list').toBeNull();
  });

  it('the one reader: an absent field reads as no items, a malformed member is dropped alone, an unknown kind is "reported"', () => {
    expect(deadCoordinatorAttentionOf(coord())).toEqual([]);
    expect(deadCoordinatorAttentionOf({ deadCoordinatorAttention: [
      { kind: 'stuck', claimants: ['a'], sentence: 's' }, { kind: 'stuck', claimants: [7], sentence: 's' }, { kind: 'stuck' }] }))
      .toEqual([{ lane: 'dead-coordinator', key: 'stuck:a', kind: 'stuck', who: [[{ sessionId: 'a', runId: null }]],
        sentence: 's', sentenceFirst: false }]);
    const store = makeStore();
    seen(store, { ...coord(), deadCoordinatorAttention: [{ kind: 'newer-kind', claimants: ['x'], sentence: 's' }] });
    render(<ChildReclaimBanner store={store} />);
    expect(screen.getByRole('list', { name: 'coordinators the cleanup is reporting' }).textContent).toContain('reported · x');
  });

  it('renders no list when there is nothing to report', () => {
    const store = makeStore();
    seen(store, { ...coord(), deadCoordinatorAttention: [] });
    render(<ChildReclaimBanner store={store} />);
    expect(screen.queryByRole('list', { name: 'coordinators the cleanup is reporting' })).toBeNull();
  });
});

describe('the held-rows list in the banner', () => {
  it('the held list renders above the expiry list', () => {
    const store = makeStore();
    seen(store, {
      ...coord(),
      cleanupHeldBy: [{ rowId: 'row-a', word: 'not-plain', sentence: 's', holds: { reclaim: 1, expire: 0, collect: 0 }, act: 'recheck' }],
      expiryAttention: [{ sessionId: 'project-a-child-1', kind: 'held', sentence: 'e' }],
    });
    render(<ChildReclaimBanner store={store} />);
    const heldList = screen.getByLabelText('rows holding the cleanup');
    const expiryList = screen.getByLabelText('archived workspaces the cleanup is reporting');
    expect(heldList.compareDocumentPosition(expiryList) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });
});
