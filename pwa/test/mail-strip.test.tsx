import { describe, it, expect, afterEach, vi } from 'vitest';
import { readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { act, cleanup, render, screen, fireEvent } from '@testing-library/react';
import type { MailGate, MailSummary } from '../../shared/api';
import {
  MAIL_GATES, MAIL_GATE_HELD_MS, MAIL_GATE_HELD_COUNT, MAIL_GATE_FRESH_MS,
} from '../../shared/api';
import { MailMarks, MailStrip, summarizeMail, heldGate } from '@overlord/ui';
import { ICONS } from '../../ui/src/icons/lucide';
import { SessionScreen } from '../src/screens/SessionScreen';
import { applySessionMsg, createSessionStore } from '../src/stores/session';
import type { SessionSnapshot } from '../src/stores/session';

afterEach(cleanup);

// Fixed epoch, not Date.now(): two m() calls in the same test can otherwise
// land on the same millisecond, and `.sort((a,b)=>b.at-a.at)` over a tie is
// order-dependent on the engine's stable-sort input order — flaky in exactly
// the "newest headline" test below that needs a deterministic winner.
const T0 = 1_754_000_000_000;

const m = (over: Partial<MailSummary> = {}): MailSummary => ({
  id: 1, deliveryId: 1, at: T0 - 30_000, fromId: 'coordinator', toId: 'ccrc-pwa-clear-cove',
  runId: 3, kind: 'question', subject: 'rebase before you start?',
  artifacts: [], state: 'delivered',
  attempts: 0, lastError: null,
  // D-792: no gate is holding this fixture — the shape of a delivery nothing
  // has refused. A test that wants a wedged one overrides these four.
  lastGate: null, gateCount: 0, gateSince: null, gateAt: null,
  ...over,
});

describe('the session mail strip', () => {
  it('renders NOTHING when there is no outstanding mail', () => {
    // TaskStrip's rule, and the reason: an ordinary conversation must not pay a
    // row for a feature it is not using.
    const { container } = render(<MailStrip mail={[]} />);
    expect(container).toBeEmptyDOMElement();
  });

  it('collapses to one headline plus a count', () => {
    render(<MailStrip mail={[m(), m({ id: 2, subject: 'findings from the review lens', at: T0 })]} />);
    expect(screen.getByText('findings from the review lens')).toBeInTheDocument();
    expect(screen.getByText('2')).toBeInTheDocument();
    // No body on the wire (MailSummary has none — item 1's reconciliation),
    // so there is nothing resembling one to find in the collapsed view.
    expect(screen.queryByText(/rebase/)).not.toBeInTheDocument();
  });

  it('marks the head with Icon mail, not the ✉ character (D-5100)', () => {
    const { container } = render(<MailStrip mail={[m()]} />);
    const mark = container.querySelector('.mail-strip-mark')!;
    expect(mark.textContent).toBe('');
    expect(mark.querySelector('svg rect')).not.toBeNull();
    expect(mark.querySelector('svg path')!.getAttribute('d')).toBe(ICONS.mail[0]![1].d);
  });

  it('expands to the rows, with sender, kind and artifact paths', () => {
    render(<MailStrip mail={[m({ artifacts: ['docs/superpowers/programs/build4.md'] })]} />);
    // TaskStrip's own idiom (tasks.test.tsx): the head button's accessible
    // name is its live content (headline + count), so the door is found by
    // its collapsed state, not by a name regex the button carries no label for.
    fireEvent.click(screen.getByRole('button', { expanded: false }));
    expect(screen.getByText('coordinator')).toBeInTheDocument();
    expect(screen.getByText('question')).toBeInTheDocument();
    expect(screen.getByText('docs/superpowers/programs/build4.md')).toBeInTheDocument();
  });

  it('offers no way to answer — composing mail from the PWA is a stated non-goal', () => {
    render(<MailStrip mail={[m()]} />);
    fireEvent.click(screen.getByRole('button', { expanded: false }));
    expect(screen.queryByRole('textbox')).toBeNull();
    for (const b of screen.getAllByRole('button')) {
      expect(b.getAttribute('aria-label') ?? b.textContent ?? '').not.toMatch(/reply|answer|send/i);
    }
  });

  it('flags a delivery the lane abandoned, distinct from an ordinary pending row (review finding 2)', () => {
    // `outstandingMailFor` now also carries a `state:'rejected'` delivery the
    // lane gave up retrying past its own replay ceiling — never acked, never
    // acted on, so it must not read as an ordinary in-flight message.
    render(<MailStrip mail={[m({ state: 'rejected' }), m({ id: 2, state: 'delivered' })]} />);
    fireEvent.click(screen.getByRole('button', { expanded: false }));
    expect(screen.getByText(/undeliverable/i)).toBeInTheDocument();
    // Only ONE of the two rows is flagged — the ordinary `delivered` one is
    // not.
    expect(screen.getAllByText(/undeliverable/i)).toHaveLength(1);
  });

  it('summarizes by kind, dropping the zero clauses', () => {
    // PLURAL walks MailKind's own declared order (shared/api.ts: finding,
    // question, answer, status, artifact, unknown) rather than inventing a
    // bespoke one, so findings lead here.
    expect(summarizeMail([m({ kind: 'question' }), m({ id: 2, kind: 'finding' }), m({ id: 3, kind: 'finding' })]))
      .toBe('2 findings · 1 question');
    expect(summarizeMail([])).toBe('');
  });
});

// TASK 412 — a delivery the lane is still retrying but cannot hand over.
//
// This is an EXTENSION of a shipped shape, not a new variant: the strip already
// renders exactly one distinct status line (`.mail-strip-abandoned`, keyed on
// `state === 'rejected'`), and this is a third `flex-basis: 100%` span of the
// same kind inside the SAME `<li>`.
//
// The copy is written for the reader actually looking at it. The spec's
// sender-side wording ("the recipient's input box") is wrong here: this strip
// renders mail addressed TO the session whose screen you are on, so the
// recipient IS this session. It names the box by WHOSE it is and points at
// nothing — the box with the unsent text in it is the session's own, not the
// PWA composer under this strip (see the tooltip test below).
describe('a blocked delivery is named before it is lost', () => {
  const blocked = (over: Partial<MailSummary> = {}) =>
    m({ state: 'queued', attempts: 3, lastError: 'draft-present', ...over });

  it('names the block, the attempt and the CEILING', () => {
    render(<MailStrip mail={[blocked()]} />);
    fireEvent.click(screen.getByRole('button', { expanded: false }));
    expect(screen.getByText(
      "blocked · attempt 3 of 6 — this session's input box has unsent text",
    )).toBeInTheDocument();
  });

  it('is a span inside the EXISTING row, not a second row', () => {
    const { container } = render(<MailStrip mail={[blocked()]} />);
    fireEvent.click(screen.getByRole('button', { expanded: false }));
    expect(container.querySelectorAll('li.mail-strip-row')).toHaveLength(1);
    expect(container.querySelector('li.mail-strip-row .mail-strip-blocked')).not.toBeNull();
  });

  // MEASURED, AND DISCLOSED: the exclusion has TWO defences and this test can
  // only red one of them. `isBlocked`'s `state === 'queued'` limb already makes
  // "rejected AND blocked" unconstructible, so restoring the two independent
  // guards the ternary replaced leaves the whole file green — verified by
  // mutation, not assumed. The ternary is therefore belt to that braces: it is
  // what keeps the exclusion true if anyone ever widens `isBlocked` past
  // `queued`, and this test is what catches it if the `queued` limb goes. Both
  // are worth having; only one of them is a mechanism, and this is which.
  // THE TOOLTIPS SAY WHAT THE LINE SAYS (review, W4c finding 3). Both hover
  // titles read "the input box below" while the copy they hover over was
  // deliberately written NOT to point anywhere: the box holding the unsent
  // text is the SESSION's own input box — the one `sendPrompt` types into and
  // reads back `draft-present` from — and the control below this strip is the
  // PWA's composer, which is a different box and is empty. An operator who
  // followed the tooltip would look at the wrong thing and find nothing wrong
  // with it.
  //
  // Asserted as "names the same box", not as byte-equality with the visible
  // line: a tooltip is allowed to be its own sentence, it is not allowed to
  // name a different box.
  it('names the same box in both tooltips as in the visible line', () => {
    const { container } = render(<MailStrip mail={[blocked()]} />);
    const mark = container.querySelector('.mail-strip-blocked-mark')!;
    fireEvent.click(screen.getByRole('button', { expanded: false }));
    const line = container.querySelector('.mail-strip-blocked')!;
    expect(line.textContent).toContain("this session's input box");
    for (const el of [mark, line]) {
      expect(el.getAttribute('title')).toContain("this session's input box");
      expect(el.getAttribute('title')).not.toMatch(/below/);
    }
  });

  it('never renders alongside the abandoned line — one status line per row', () => {
    const { container } = render(<MailStrip mail={[blocked({ state: 'rejected' })]} />);
    fireEvent.click(screen.getByRole('button', { expanded: false }));
    expect(container.querySelector('.mail-strip-abandoned')).not.toBeNull();
    expect(container.querySelector('.mail-strip-blocked')).toBeNull();
  });

  // THE MAINLINE PATH, and the reason `state === 'queued'` is a guard rather
  // than belt-and-braces: `markDelivered` writes `state='delivered'` and does
  // NOT clear `lastError` (server/src/coord/store.ts) — so a delivery that was
  // blocked once and landed on the next tick keeps the word 'draft-present' in
  // that column forever. Reading `lastError` alone would leave a permanent
  // "blocked" line on a message that demonstrably arrived.
  it('says nothing about a delivery that WAS blocked and then landed', () => {
    const { container } = render(
      <MailStrip mail={[blocked({ state: 'delivered' })]} />,
    );
    fireEvent.click(screen.getByRole('button', { expanded: false }));
    expect(container.querySelector('.mail-strip-blocked')).toBeNull();
    expect(container.querySelector('.mail-strip-blocked-mark')).toBeNull();
  });

  it('renders nothing for a queued delivery that is merely waiting', () => {
    const { container } = render(<MailStrip mail={[m({ state: 'queued', attempts: 0, lastError: null })]} />);
    fireEvent.click(screen.getByRole('button', { expanded: false }));
    expect(container.querySelector('.mail-strip-blocked')).toBeNull();
  });

  it('reads lastError as a RAW string — an unrecognised value renders nothing, never a crash', () => {
    const { container } = render(<MailStrip mail={[blocked({ lastError: 'some-future-server-word' })]} />);
    fireEvent.click(screen.getByRole('button', { expanded: false }));
    expect(container.querySelector('.mail-strip-blocked')).toBeNull();
  });

  // …and it is not shown to the operator either. The two halves of the wire
  // rule (never a Record key, never rendered raw) are scanned for structurally
  // further down this file; this is the same rule measured through the DOM, on
  // the one component that now reads the field.
  it('never puts the raw server word on screen', () => {
    render(<MailStrip mail={[blocked()]} />);
    fireEvent.click(screen.getByRole('button', { expanded: false }));
    expect(screen.queryByText(/draft-present/)).toBeNull();
  });

  // ONLY the blocked row is flagged. Without this the feature could be a
  // per-STRIP flag painted on every row, which would name the wrong message.
  it('flags the blocked delivery and not its neighbour', () => {
    const { container } = render(
      <MailStrip mail={[blocked(), m({ id: 2, state: 'delivered', attempts: 1, lastError: null })]} />,
    );
    fireEvent.click(screen.getByRole('button', { expanded: false }));
    expect(container.querySelectorAll('.mail-strip-blocked')).toHaveLength(1);
  });

  // THE STRIP OPENS CLOSED. Without this the whole feature is invisible in its
  // default state, which is the state it is in whenever the operator has not
  // already gone looking.
  it('the COLLAPSED head carries the flag', () => {
    const { container } = render(<MailStrip mail={[blocked()]} />);
    expect(container.querySelector('.mail-strip-head .mail-strip-blocked-mark')).not.toBeNull();
  });

  it('the head carries NO flag when nothing is blocked', () => {
    const { container } = render(<MailStrip mail={[m()]} />);
    expect(container.querySelector('.mail-strip-blocked-mark')).toBeNull();
  });
});

// D-5838 (#754): a PARKED delivery — outstanding, recipient alive, waiting
// for this session's input box to change. Never "attempt N of 6": it is past
// that budget and is not given up.
describe('a parked delivery says so, and what lands it (D-5838)', () => {
  const parked = (over: Partial<MailSummary> = {}) =>
    m({ state: 'queued', attempts: 7, lastError: 'draft-present', parkedAt: T0 - 60_000, ...over });

  it('names the park and the condition, in place of the attempt count', () => {
    const { container } = render(<MailStrip mail={[parked()]} />);
    fireEvent.click(screen.getByRole('button', { expanded: false }));
    const line = container.querySelector('.mail-strip-parked')!;
    expect(line.textContent).toContain('parked');
    expect(line.textContent).toContain('submitted or cleared');
    expect(container.textContent).not.toMatch(/attempt \d+ of/);
  });

  it('the COLLAPSED head carries a parked flag', () => {
    const { container } = render(<MailStrip mail={[parked()]} />);
    expect(container.querySelector('.mail-strip-head .mail-strip-parked-mark')).not.toBeNull();
  });

  it('a rejected row is abandoned even if it once parked, and an older server\'s row (no field) is not parked', () => {
    const { container } = render(<MailStrip mail={[parked({ state: 'rejected' }), m({ id: 2, state: 'queued' })]} />);
    fireEvent.click(screen.getByRole('button', { expanded: false }));
    expect(container.querySelector('.mail-strip-abandoned')).not.toBeNull();
    expect(container.querySelector('.mail-strip-parked')).toBeNull();
  });
});

describe('the session store takes the mail frame', () => {
  const snap = (): SessionSnapshot => ({
    events: [], offset: 0, uuid: null, status: null, statusUpdatedAt: null,
    dialog: null, ask: null, tasks: [], mail: [], missingFile: null,
    strandedAccount: null, searchComplete: true, fileMeasured: true, file: null,
  });

  it('replaces the list, and an old client still shrugs at an unknown frame', () => {
    // applySessionMsg is a pure reducer with `msg satisfies never` in its
    // default arm — compile-time exhaustiveness here, shrug-not-corrupt for a
    // build that predates the frame.
    expect(applySessionMsg(snap(), { type: 'mail', mail: [m()] }).mail).toHaveLength(1);
  });

  it('replaces wholesale — a second frame with fewer items drops the rest', () => {
    const s = applySessionMsg(snap(), { type: 'mail', mail: [m(), m({ id: 2 })] });
    expect(applySessionMsg(s, { type: 'mail', mail: [] }).mail).toEqual([]);
  });
});

// End-to-end through the screen, not just the component — the same proof
// tasks.test.tsx runs for TaskStrip: a `mail` frame off the session stream
// must actually paint the strip above the composer.
describe('SessionScreen shows outstanding mail', () => {
  it('mounts MailStrip above TaskStrip when the stream sends mail', () => {
    const store = createSessionStore('claude:demo', {
      makeSocket: () => ({ onopen: null, onmessage: null, onclose: null, onerror: null, close() {} }) as unknown as WebSocket,
      api: { prompt: async () => {} },
    });
    act(() => {
      store.getState().apply({ type: 'backlog', uuid: 'u1', events: [], offset: 0, file: '/t.jsonl', missing: false });
      store.getState().apply({ type: 'mail', mail: [m()] });
    });
    render(<SessionScreen id="claude:demo" store={store} />);
    expect(screen.getByText('rebase before you start?')).toBeInTheDocument();
  });
});

// TASK 408 — the rule that comes attached to `MailSummary.lastError`.
//
// The field is the delivery lane's last failure, RAW. Four writers put four
// different kinds of thing in that column: a typed `sendPrompt` error code,
// `'recipient not in registry'`, `'run closed'`, and a whole English sentence
// (`MAIL_REPLAY_CEILING_ERROR`). Putting it on the wire makes this client a
// consumer of free text, and free text has exactly two ways of going wrong in
// a UI — being keyed as if it were a vocabulary, and being shown to a human as
// if it were a sentence written for them. So:
//
//   BRANCH on the one literal token there is a surface for (`=== 'draft-present'`);
//   never key a `Record` off it — a value a newer server writes renders `undefined`;
//   never display it raw.
//
// A TRIPWIRE, ARMED EARLY, and honestly labelled as such: `pwa/src` has no
// `lastError` reader yet, so this scan passes today by finding nothing. It
// exists so the FIRST reader has to be written in the permitted shape rather
// than discovered in review — the paragraph above stops being a request the
// moment either forbidden shape is typed. Verified by mutation: pasting
// `MAP[m.lastError]` or `<p>{m.lastError}</p>` into `MailStrip.tsx` reds it.
//
// The Record-key half tolerates an intervening cast — `MAP[m.lastError as string]`
// reds exactly as `MAP[m.lastError]` does — and that is not a nicety: `lastError`
// is `string | null`, so it CANNOT index a `Record<string, …>` without a cast or
// a narrowing, which means the cast is the shape the type actively pushes a
// developer toward. A tripwire blind to the likeliest spelling of the mistake
// would be one of this build's "tests that cannot fail" (review finding, W4b).
//
// Its LIMIT, stated rather than left to be found: it matches on `X.lastError`,
// so a value destructured into a bare local first (`const { lastError } = m`)
// is invisible to it. That is a scan, not a type system; what it buys is that
// the obvious way to write the wrong thing is a red suite.
describe('lastError is consumed as free text, or not at all', () => {
  const srcFiles = (dir: string): string[] =>
    readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
      const p = path.join(dir, e.name);
      if (e.isDirectory()) return srcFiles(p);
      return /\.tsx?$/.test(e.name) ? [p] : [];
    });

  const noComments = (t: string): string =>
    t.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/[^\n]*/g, '');

  const scan = (re: RegExp): string[] =>
    srcFiles(path.join(import.meta.dirname, '..', 'src'))
      .filter((f) => re.test(noComments(readFileSync(f, 'utf8'))))
      .map((f) => path.relative(path.join(import.meta.dirname, '..'), f));

  it('is never used as a Record key — a new server value must not render undefined', () => {
    expect(scan(/\[\s*[\w$]+(?:\.[\w$]+)*\.lastError(?:\s+as\s+[^\]]+)?\s*\]/)).toEqual([]);
  });

  it('is never rendered raw — it is a maintainer’s grep target, not operator copy', () => {
    expect(scan(/\{\s*[\w$]+(?:\.[\w$]+)*\.lastError\s*\}/)).toEqual([]);
  });

  // The POSITIVE half, and the reason the type is `string | null` rather than a
  // union of the codes anyone has seen so far: an arbitrary sentence is a legal
  // value, and a client that assumed otherwise would be wrong about a column
  // nothing validates on the way in. Type-checked by `npm run build`.
  it('accepts an arbitrary sentence, because the column does', () => {
    const row = m({ lastError: 'the recipient acknowledged nothing for three hours', attempts: 4 });
    expect(row.lastError).toBe('the recipient acknowledged nothing for three hours');
    expect(row.attempts).toBe(4);
    // And absence is a distinct value: never attempted is not "failed with ''".
    expect(m().lastError).toBeNull();
  });
});

// D-792 §6 — THE SURFACE. The four columns landed on the wire and in the store
// one PR ago and nothing rendered them; a fact written down and never shown is
// the same silence in a new place.
//
// The threshold half is the part that needs guarding, not the rendering half.
// §2's R2 lie — "a busy worker is unreachable" — has exactly one way back into
// the product from here, which is a console that calls an ordinary gate a
// fault. So every test below that asserts a line appears has a sibling
// asserting it does NOT at ninety seconds, three refusals short, or against a
// sweep that has stopped.
describe('the strip names the gate holding a delivery (D-792)', () => {
  // A row one tick past every threshold, so a test can move ONE of them back
  // and watch the line go away. `now` is passed to the component rather than
  // read from the clock — three thresholds against `Date.now()` are otherwise
  // untestable at a fixed epoch.
  const NOW = T0;
  const heldRow = (over: Partial<MailSummary> = {}): MailSummary => m({
    state: 'delivered',
    lastGate: 'not-idle',
    gateCount: MAIL_GATE_HELD_COUNT,
    gateSince: NOW - MAIL_GATE_HELD_MS - 1_000,
    gateAt: NOW - 10_000,
    ...over,
  });

  // Returns the container so a test can ask for the ROW's held line
  // specifically: the head mark reads "held 2" and the row reads "held 3h 12m
  // · …", so a bare /held/ matcher hits both and a two-row fixture makes
  // `getByText` throw on the ambiguity rather than assert anything.
  const openRows = (mail: MailSummary[]): HTMLElement => {
    const { container } = render(<MailStrip mail={mail} now={NOW} />);
    fireEvent.click(screen.getByRole('button', { expanded: false }));
    return container;
  };

  const heldLines = (c: HTMLElement): string[] =>
    [...c.querySelectorAll('.mail-strip-held')].map((e) => e.textContent ?? '');

  it('says WHICH gate and FOR HOW LONG, in words', () => {
    const c = openRows([heldRow({ gateSince: NOW - 3 * 3_600_000 - 12 * 60_000 })]);
    expect(heldLines(c)).toEqual(['held 3h 12m · the session is busy']);
  });

  it('renders exactly as before below the duration threshold — ninety seconds of busy is not a fault', () => {
    // §6, verbatim: "a worker busy for ninety seconds is not a fault, and
    // rendering it as one would re-introduce the R2 lie from §2".
    expect(heldLines(openRows([heldRow({ gateSince: NOW - 90_000 })]))).toEqual([]);
    // …and the closed head stays silent too, which is the state the operator
    // is actually in.
    expect(screen.queryByText(/^held \d/)).not.toBeInTheDocument();
  });

  it('says nothing on a single observation, however old it looks', () => {
    // `gateSince` alone is not a pattern: a sweep that recorded one refusal
    // and then stopped leaves an ageing timestamp behind it.
    expect(heldLines(openRows([heldRow({ gateCount: MAIL_GATE_HELD_COUNT - 1 })]))).toEqual([]);
  });

  it('says nothing when the sweep itself has stopped — that is what gateAt is FOR', () => {
    // The one distinction §3 gives `gateAt` its own column for: a lane that
    // died leaves a `gateSince` identical to one still refusing. "held for 3h"
    // about a sweep that stopped two hours ago is a new lie for an old
    // silence.
    expect(heldLines(openRows([heldRow({ gateAt: NOW - MAIL_GATE_FRESH_MS - 1_000 })]))).toEqual([]);
  });

  it('is announced on the CLOSED head, where the operator actually is', () => {
    // The strip opens closed. Same argument the blocked mark already carries.
    render(<MailStrip mail={[heldRow(), m({ id: 2 })]} now={NOW} />);
    const mark = screen.getByText('held 1');
    expect(mark).toBeInTheDocument();
    expect(mark.getAttribute('title')).toMatch(/^One gate/);
  });

  it('counts on the head rather than promoting one row\'s reason', () => {
    render(<MailStrip mail={[heldRow(), heldRow({ id: 2, lastGate: 'no-pane' })]} now={NOW} />);
    const mark = screen.getByText('held 2');
    expect(mark).toBeInTheDocument();
    // The hover copy agrees with the number beside it — it used to say "One
    // gate ... a message" over any count.
    expect(mark.getAttribute('title')).toMatch(/^2 messages are each/);
    expect(screen.getByText('held 2')).toBeInTheDocument();
    // Neither reason is hoisted into the head — picking one would be the
    // console choosing which of two true things to say.
    expect(screen.queryByText(/the session is busy/)).not.toBeInTheDocument();
  });

  it('keeps ONE status line per row: a terminal fate outranks a gate', () => {
    // A `rejected` row carries a fate. If both arms rendered, one message
    // would state two different outcomes.
    const c = openRows([heldRow({ state: 'rejected' })]);
    expect(screen.getByText(/undeliverable/i)).toBeInTheDocument();
    expect(heldLines(c)).toEqual([]);
    // The HEAD must agree with the row — the first cut of this file counted
    // every gated row, including ones whose own line said something else, so
    // "held 1" opened onto a strip with no held line in it.
    expect(screen.queryByText(/^held \d/)).not.toBeInTheDocument();
  });

  // THE PRECEDENCE THAT CHANGED, and the review that changed it. `lastError`
  // has no clock and no writer ever clears it; `gateAt` has one and `heldGate`
  // has already required it to be fresh. Since the ladder runs BEFORE the send,
  // a fresh gate PROVES no send was attempted this sweep — which makes a
  // `draft-present` on the same row stale by at least one sweep.
  //
  // What the old order printed, measured from a real sweep: `attempts: 1,
  // lastError: 'draft-present'` from hours earlier plus a fresh `tmux-gone`
  // rendered "blocked · attempt 1 of 6 — this session's input box has unsent
  // text". There is no pane, so no input box; nothing is retrying, because the
  // ladder returns first; and `attempts` is frozen, so "of 6" is a countdown
  // that never moves.
  it('lets a FRESH gate outrank a stale draft-present — the block has no clock and the gate does', () => {
    const c = openRows([heldRow({ state: 'queued', attempts: 1, lastError: 'draft-present', lastGate: 'tmux-gone' })]);
    expect(heldLines(c)).toEqual(['held 15m · the tmux session is gone']);
    expect(screen.queryByText(/unsent text/)).not.toBeInTheDocument();
    expect(screen.getByText('held 1')).toBeInTheDocument();
  });

  it('still shows the block when NO gate is currently holding the row', () => {
    // The blocked arm is not removed, only outranked. With the gate short of
    // its thresholds there is no dated fact to prefer, so the block stands.
    const c = openRows([heldRow({ state: 'queued', lastError: 'draft-present', gateSince: NOW - 90_000 })]);
    expect(screen.getByText(/unsent text/)).toBeInTheDocument();
    expect(heldLines(c)).toEqual([]);
  });

  it('renders nothing for a row no gate has touched — the shape of every older server', () => {
    // Absence-permits: a server that predates these columns sends nulls, and
    // an older row is not a wedged one.
    expect(heldLines(openRows([m()]))).toEqual([]);
    expect(screen.queryByText(/^held \d/)).not.toBeInTheDocument();
  });

  // §5, and the opposite of the `lastError` rule two describes down: `lastGate`
  // IS a closed union, so a total `Record` is the right shape — but a NEWER
  // server naming a gate this build has never heard of must still render a
  // reason, not a blank. `undefined` in a console is the silence D-792 exists
  // to end.
  it('renders an unknown gate as its raw token rather than a blank', () => {
    const c = openRows([heldRow({ lastGate: 'quantum-flux' as MailGate })]);
    expect(heldLines(c)).toEqual(['held 15m · quantum-flux']);
  });

  // The total-record guard, from the OTHER side: every member of the shipped
  // vocabulary has words. A member added to `MailGate` with no phrase is
  // already a TS2739 at the table, but `npm run build` is not this suite — so
  // the same fact is measured here, where a red run names the missing member.
  it('has words for every gate the wire can carry', () => {
    for (const gate of MAIL_GATES) {
      cleanup();
      const lines = heldLines(openRows([heldRow({ lastGate: gate })]));
      expect(lines, `MailGate '${gate}' renders no held line at all`).toHaveLength(1);
      const words = lines[0]!.split(' · ')[1] ?? '';
      expect(words, `MailGate '${gate}' renders no phrase`).not.toBe('');
      expect(words, `MailGate '${gate}' falls through to its raw token`).not.toBe(gate);
    }
  });

  // `heldGate` directly, for the boundary conditions a rendering test states
  // clumsily. EXACTLY at each threshold, because "above a threshold" is where
  // an off-by-one lives and a test written only at ±1000ms never sees it.
  describe('heldGate, at the boundaries', () => {
    it('is silent at exactly the duration threshold and speaks one ms past it', () => {
      expect(heldGate(heldRow({ gateSince: NOW - MAIL_GATE_HELD_MS + 1 }), NOW)).toBeNull();
      expect(heldGate(heldRow({ gateSince: NOW - MAIL_GATE_HELD_MS }), NOW)).not.toBeNull();
    });

    it('speaks at exactly the count threshold and is silent one below', () => {
      expect(heldGate(heldRow({ gateCount: MAIL_GATE_HELD_COUNT - 1 }), NOW)).toBeNull();
      expect(heldGate(heldRow({ gateCount: MAIL_GATE_HELD_COUNT }), NOW)).not.toBeNull();
    });

    it('tolerates a gateAt in the FUTURE — the server\'s clock is not the viewer\'s', () => {
      // Skew makes this ordinary, and it must fail quiet toward rendering the
      // fact, not toward hiding it.
      expect(heldGate(heldRow({ gateAt: NOW + 60_000 }), NOW)).not.toBeNull();
    });

    // ABSENCE-PERMITS, and the reason this is a describe of its own rather than
    // one more boundary case: the failure it pins is not "renders nothing", it
    // is "renders a confident sentence about a fleet where nothing is wrong".
    //
    // A server that predates PR #29 sends a MailSummary with the four fields
    // ABSENT — `undefined`, not `null`. That is not hypothetical on this
    // project: `npm run dev` in pwa/ against a server box that has not been
    // deployed yet is an ordinary afternoon. Before the `== null` fix,
    // `undefined === null` was false, `undefined < 3` was false, and
    // `now - undefined` was NaN — false for both `<` and `>` — so EVERY guard
    // passed and every row on every session read `held moments · undefined`.
    //
    // The cast is the point: this is exactly the shape TypeScript says cannot
    // reach the function, arriving off a wire nothing validates.
    const preColumns = (): MailSummary => {
      const row = m({ state: 'delivered' }) as Partial<MailSummary>;
      delete row.lastGate; delete row.gateCount; delete row.gateSince; delete row.gateAt;
      return row as MailSummary;
    };

    it('says NOTHING for a row whose gate fields are ABSENT rather than null', () => {
      expect(heldGate(preColumns(), NOW)).toBeNull();
    });

    it('renders no held line at all for an older server\'s row', () => {
      const c = openRows([preColumns()]);
      expect(heldLines(c)).toEqual([]);
      expect(screen.queryByText(/undefined/)).not.toBeInTheDocument();
      expect(screen.queryByText(/moments/)).not.toBeInTheDocument();
      expect(screen.queryByText(/^held \d/)).not.toBeInTheDocument();
    });

    // Each field on its own, so a future edit that re-tightens ONE of the four
    // comparisons back to the unsafe direction is named by the test that
    // covers it rather than by whichever one happens to run first.
    it('says nothing when any ONE gate field is absent', () => {
      for (const field of ['lastGate', 'gateCount', 'gateSince', 'gateAt'] as const) {
        const row = m({
          state: 'delivered', lastGate: 'not-idle',
          gateCount: MAIL_GATE_HELD_COUNT,
          gateSince: NOW - MAIL_GATE_HELD_MS - 1_000,
          gateAt: NOW - 10_000,
        }) as Partial<MailSummary>;
        delete row[field];
        expect(heldGate(row as MailSummary, NOW), `absent '${field}' still claimed a hold`).toBeNull();
      }
    });

    it('keeps a gate on the `unknown` state — an exclusion of the terminal words, not an allow-list', () => {
      // A state this client does not recognise revives as `unknown`. Losing
      // the gate line there would be a newer server silencing an older client.
      expect(heldGate(heldRow({ state: 'unknown' }), NOW)).not.toBeNull();
      expect(heldGate(heldRow({ state: 'acked' }), NOW)).toBeNull();
      expect(heldGate(heldRow({ state: 'rejected' }), NOW)).toBeNull();
    });
  });
});

// Desktop polish wave 221 (the coordinator's ruling on the card's mail): the overview card draws the strip with `rowsOnly`,
// every row open under no head of its own, each titled with its one line. The chat's strip passes nothing and must stay
// exactly as it was. RED FIRST, both ways:
//   the chat strip opened by default, or its rows titled ................... "the chat's strip, without rowsOnly, is as it was"
//   the card's strip with a head, a fold of its own, a row left out ........ "rowsOnly draws every row open, no head, each titled"
//   the head's marks drifting from the one renderer ......................... "the head's marks are MailMarks"
//   marks computed over the first rows only ................................. "the marks read every delivery"
//   the marks starting a second clock beside the host's ..................... "MailMarks given a now starts no timer"
//   the chat strip's clock frozen when it is given no now (wave 223) ........ "MailStrip given no now keeps its own clock"
//   a card mail row with no leading icon, or a chat row given one .............. "rowsOnly rows lead with the mail icon"
//   the card's mail list a nested scroller, or the chat strip uncapped ......... "rowsOnly drops the strip height cap"
//   a card sender cut at its end, named twice, or the chat sender split (225) .. "rowsOnly draws a sender as its head…"
describe("the overview card's strip (rowsOnly) and the chat's strip", () => {
  const MAIL = [m({ id: 1, deliveryId: 1, subject: 'first' }), m({ id: 2, deliveryId: 2, at: T0 - 10_000, subject: 'second' })];

  it("the chat's strip, without rowsOnly, is as it was: a head closed by default, no row drawn, no row titled", () => {
    const { container } = render(<MailStrip mail={MAIL} now={T0} />);
    const head = container.querySelector('.mail-strip-head')!;
    expect(head).toHaveAttribute('aria-expanded', 'false');
    expect(container.querySelector('.mail-strip-row')).toBeNull();
    expect(container.querySelector('.mail-strip--rows')).toBeNull();
    fireEvent.click(head);
    const rows = [...container.querySelectorAll('.mail-strip-row')];
    expect(rows).toHaveLength(2);
    for (const r of rows) expect(r.hasAttribute('title')).toBe(false);
  });

  it('rowsOnly draws every row open, no head and no fold of its own, each titled with its one line', () => {
    const { container } = render(<MailStrip mail={MAIL} now={T0} rowsOnly />);
    expect(container.querySelector('.mail-strip-head')).toBeNull();
    expect(container.querySelector('[aria-expanded]')).toBeNull();
    expect(screen.getByRole('region', { name: 'Mail' })).toHaveClass('mail-strip--rows');
    const rows = [...container.querySelectorAll('.mail-strip-row')];
    expect(rows.map((r) => r.getAttribute('title'))).toEqual(['coordinator · question · first', 'coordinator · question · second']);
  });

  // Review 4681 F1: the card's folded Mail heading draws the marks, so there is ONE renderer of them, `MailMarks`, and the
  // chat strip's head draws it too. What this guards (review 4694 F8): the head's marks drifting from that one renderer.
  // A faithful second copy in the head would pass it; the guard against a second copy is the single export the card uses.
  it("the head's marks are MailMarks, the one renderer the card's Mail heading draws too", () => {
    const mixed = [
      m({ id: 1, deliveryId: 1, state: 'queued', attempts: 3, lastError: 'draft-present' }),
      m({
        id: 2, deliveryId: 2, state: 'delivered', lastGate: 'not-idle', gateCount: MAIL_GATE_HELD_COUNT,
        gateSince: T0 - MAIL_GATE_HELD_MS - 1_000, gateAt: T0 - 10_000,
      }),
    ];
    const marks = (c: Element): Element[] => [...c.querySelectorAll('.mail-strip-blocked-mark, .mail-strip-held-mark')];
    const headMarks = marks(render(<MailStrip mail={mixed} now={T0} />).container.querySelector('.mail-strip-head')!);
    expect(headMarks.map((e) => e.textContent)).toEqual(['blocked', 'held 1']);
    const head = headMarks.map((e) => e.outerHTML);
    cleanup();
    expect(marks(render(<MailMarks mail={mixed} now={T0} />).container).map((e) => e.outerHTML)).toEqual(head);
  });

  // Review 4694 F8: the marks read EVERY delivery, so a held and a blocked delivery past the fourth row are marked; a
  // computation over the first OVERVIEW_ROWS would miss both.
  it('the marks read every delivery: a held and a blocked one past the fourth row are marked', () => {
    const SIX = [
      ...Array.from({ length: 4 }, (_, i) => m({ id: 10 + i, deliveryId: 10 + i, subject: `plain ${i}` })),
      m({
        id: 14, deliveryId: 14, state: 'delivered', lastGate: 'not-idle', gateCount: MAIL_GATE_HELD_COUNT,
        gateSince: T0 - MAIL_GATE_HELD_MS - 1_000, gateAt: T0 - 10_000,
      }),
      m({ id: 15, deliveryId: 15, state: 'queued', attempts: 3, lastError: 'draft-present' }),
    ];
    const { container } = render(<MailMarks mail={SIX} now={T0} />);
    expect([...container.querySelectorAll('.mail-strip-blocked-mark, .mail-strip-held-mark')].map((e) => e.textContent))
      .toEqual(['blocked', 'held 1']);
  });

  // Review 4694 F4: a host that hands the marks its clock (the card's Mail section, the chat strip's head) gets no
  // second timer from them; without one they keep their own, as the strip does.
  it('MailMarks given a now starts no timer; without one it keeps its own', () => {
    const real = window.setInterval;
    let started = 0;
    window.setInterval = ((...args: Parameters<typeof window.setInterval>) => { started += 1; return real(...args); }) as typeof window.setInterval;
    try {
      const given = render(<MailMarks mail={MAIL} now={T0} />);
      expect(started, 'given a now').toBe(0);
      given.unmount();
      const own = render(<MailMarks mail={MAIL} />);
      expect(started, 'without one').toBe(1);
      own.unmount();
    } finally {
      window.setInterval = real;
    }
  });

  // Wave 223 (review 4699 T2): the other direction of the same rule. The chat's strip is handed no now, so it keeps its own
  // clock and its held mark moves: a delivery that crosses the held threshold between two ticks is marked at the next one.
  // A strip whose clock stood still when given no now (its marks frozen at mount) reds here.
  it('MailStrip given no now keeps its own clock: one timer, and a delivery crossing the held threshold is marked at the next tick', () => {
    vi.useFakeTimers({ toFake: ['Date', 'setInterval', 'clearInterval'] });
    const real = window.setInterval;
    let started = 0;
    window.setInterval = ((...args: Parameters<typeof window.setInterval>) => { started += 1; return real(...args); }) as typeof window.setInterval;
    try {
      vi.setSystemTime(T0);
      const crossing = m({
        state: 'delivered', lastGate: 'not-idle', gateCount: MAIL_GATE_HELD_COUNT,
        gateSince: T0 - MAIL_GATE_HELD_MS + 10_000, gateAt: T0,
      });
      const { container } = render(<MailStrip mail={[crossing]} />);
      expect(started, 'its own timer').toBe(1);
      const head = container.querySelector('.mail-strip-head')!;
      expect(head.querySelector('.mail-strip-held-mark'), 'not held yet').toBeNull();
      act(() => { vi.advanceTimersByTime(30_000); });
      expect(head.querySelector('.mail-strip-held-mark')?.textContent, 'held at the next tick').toBe('held 1');
    } finally {
      window.setInterval = real;
      vi.useRealTimers();
    }
  });

  // Review 4681 A3 (spec §2.7, list rows lead with an icon): in the card each mail row leads with the mail icon, hidden
  // from a screen reader (the section says Mail); the chat strip's rows are as they were.
  it('rowsOnly rows lead with the mail icon; the chat strip rows draw none', () => {
    const card = render(<MailStrip mail={MAIL} now={T0} rowsOnly />).container;
    const rows = [...card.querySelectorAll('.mail-strip-row')];
    for (const r of rows) {
      const lead = r.firstElementChild!;
      expect(lead).toHaveClass('mail-strip-icon');
      expect(lead).toHaveAttribute('aria-hidden', 'true');
      expect(lead.querySelector('svg path')!.getAttribute('d')).toBe(ICONS.mail[0]![1].d);
    }
    cleanup();
    const chat = render(<MailStrip mail={MAIL} now={T0} />).container;
    fireEvent.click(chat.querySelector('.mail-strip-head')!);
    expect(chat.querySelectorAll('.mail-strip-row')).toHaveLength(2);
    expect(chat.querySelector('.mail-strip-row .mail-strip-icon')).toBeNull();
  });

  // Wave 225 (review 4746 F5, the coordinator's ruling): the card cuts a sender from the middle. Its sender is drawn as a
  // head (which the card's sheet cuts) and an end (the last hyphen-separated segment, at most 12 characters, else the last
  // 12, kept whole), the id split once, so the sender's text content is the whole id, once, and the row's title still
  // names it whole. A short id with no such end is one part. The chat strip's sender is one text, as it was. What jsdom
  // can read is the text content only: that the sender's rendered text and a selection of it are the whole id too, with
  // no line break inside it (wave 226, review 4768 F1), is measured in the browser, `overview-card`'s `senderText`.
  it('rowsOnly draws a sender as its head and its end, its text content the id once; the chat strip draws one text', () => {
    const ids = [
      'lane-a-project-a-the-shared-session-prefix-coordinator', 'lane-a-project-a-the-shared-session-prefix-reviewer',
      'coordinator', 'lane-a-project-a-a-segment-far-longer-than-twelve', 'lane-a-project-a-asegmentfarlongerthantwelve',
    ];
    const mail = ids.map((fromId, i) => m({ id: i + 1, deliveryId: i + 1, at: T0 - i * 1_000, fromId, subject: `s${i}` }));
    const card = render(<MailStrip mail={mail} now={T0} rowsOnly />).container;
    const parts = [...card.querySelectorAll('.mail-strip-from')].map((f) => [...f.children].map((c) => `${c.className}:${c.textContent}`));
    expect(parts).toEqual([
      ['mail-strip-from-head:lane-a-project-a-the-shared-session-prefix', 'mail-strip-from-end:-coordinator'],
      ['mail-strip-from-head:lane-a-project-a-the-shared-session-prefix', 'mail-strip-from-end:-reviewer'],
      ['mail-strip-from-head:coordinator'],
      ['mail-strip-from-head:lane-a-project-a-a-segment-far-longer-than', 'mail-strip-from-end:-twelve'],
      ['mail-strip-from-head:lane-a-project-a-asegmentfarlong', 'mail-strip-from-end:erthantwelve'],
    ]);
    // The whole id, once: the sender's text, the row's title, and nothing hidden or labelled beside it.
    for (const [i, f] of [...card.querySelectorAll('.mail-strip-from')].entries()) {
      expect(f.textContent, ids[i]).toBe(ids[i]);
      expect(f.closest('.mail-strip-row')!.getAttribute('title'), ids[i]).toBe(`${ids[i]} · question · s${i}`);
      expect(f.querySelectorAll('[aria-hidden], [aria-label], .sr-only'), ids[i]).toHaveLength(0);
    }
    cleanup();
    const chat = render(<MailStrip mail={mail} now={T0} />).container;
    fireEvent.click(chat.querySelector('.mail-strip-head')!);
    const senders = [...chat.querySelectorAll('.mail-strip-from')];
    expect(senders.map((f) => f.textContent)).toEqual(ids);
    for (const f of senders) expect(f.children, 'the chat strip\'s sender is one text').toHaveLength(0);
  });

  // Wave 226 (review 4768 F6): the end's bound is inclusive, so a last segment of exactly 12 characters is kept whole with
  // its hyphen and one of 13 falls back to the id's last 12; an id longer than 12 with no hyphen is split by that fallback
  // too, and one of 12 or fewer with no hyphen is one part.
  it('rowsOnly keeps a 12-character last segment whole and cuts a 13-character one, or an id with no hyphen, at the last 12', () => {
    const ids = ['lane-a-abcdefghijkl', 'lane-a-abcdefghijklm', 'abcdefghijklmn', 'abcdefghijkl'];
    const mail = ids.map((fromId, i) => m({ id: i + 1, deliveryId: i + 1, at: T0 - i * 1_000, fromId, subject: `s${i}` }));
    const card = render(<MailStrip mail={mail} now={T0} rowsOnly />).container;
    const parts = [...card.querySelectorAll('.mail-strip-from')].map((f) => [...f.children].map((c) => `${c.className}:${c.textContent}`));
    expect(parts).toEqual([
      ['mail-strip-from-head:lane-a', 'mail-strip-from-end:-abcdefghijkl'],
      ['mail-strip-from-head:lane-a-a', 'mail-strip-from-end:bcdefghijklm'],
      ['mail-strip-from-head:ab', 'mail-strip-from-end:cdefghijklmn'],
      ['mail-strip-from-head:abcdefghijkl'],
    ]);
    expect([...card.querySelectorAll('.mail-strip-from')].map((f) => f.textContent)).toEqual(ids);
  });

  // Review 4681 A5: in the card the open mail list is not a nested scroller (a keyboard cannot scroll one with no
  // focusable child in every engine); under rowsOnly the strip drops its height cap and the rows their inner scroll, so
  // the card scrolls as a whole. The chat strip keeps both, pinned in the same stylesheet.
  it('rowsOnly drops the strip height cap and the rows inner scroll; the chat strip keeps both', () => {
    const css = readFileSync(path.join(import.meta.dirname, '../../ui/src/components/mail-strip.css'), 'utf8');
    const shared = readFileSync(path.join(import.meta.dirname, '../../ui/src/primitives/collapsible-strip.css'), 'utf8');
    const rule = (src: string, selector: string): string => {
      const at = src.indexOf(`${selector} {`);
      expect(at, selector).toBeGreaterThanOrEqual(0);
      return src.slice(at, src.indexOf('}', at));
    };
    expect(rule(css, '.mail-strip.mail-strip--rows')).toMatch(/max-height:\s*none;/);
    expect(rule(css, '.mail-strip.mail-strip--rows')).toMatch(/overflow:\s*visible;/);
    // No scroll container, so its least width would be its rows' uncut text: held to the card's width.
    expect(rule(css, '.mail-strip.mail-strip--rows')).toMatch(/min-width:\s*0;/);
    expect(rule(css, '.mail-strip--rows .mail-strip-rows')).toMatch(/overflow-y:\s*visible;/);
    expect(css).toMatch(/max-height:\s*min\(40vh, 320px\);/);
    expect(rule(shared, '.mail-strip-rows,\n  .task-rows')).toMatch(/overflow-y:\s*auto;/);
  });

  // Review 4694 F1: in the card the sender is cut with an ellipsis and an artifact path breaks anywhere, so neither runs
  // past the card (measured in the browser, `overview-card`'s long card). Those are the card's rules only: the chat strip
  // names neither in its own sheet, so its rows are as they were.
  it("the card cuts its sender and breaks its artifact paths; the chat strip's sheet does neither", () => {
    const card = readFileSync(path.join(import.meta.dirname, '../src/inspector/overview.css'), 'utf8');
    const ui = readFileSync(path.join(import.meta.dirname, '../../ui/src/components/mail-strip.css'), 'utf8');
    const rule = (src: string, selector: string): string => {
      const at = src.indexOf(`${selector} {`);
      expect(at, selector).toBeGreaterThanOrEqual(0);
      return src.slice(at, src.indexOf('}', at));
    };
    const from = rule(card, '.overview .mail-strip--rows .mail-strip-from');
    expect(from).toMatch(/min-width:\s*0;/);
    expect(from).toMatch(/overflow:\s*hidden;/);
    expect(from).not.toMatch(/flex:\s*none;/);
    // Cut from the middle since wave 225 (review 4746 F5): the head takes the ellipsis, the end is kept whole. Since wave
    // 226 (review 4768 F1) both are inline in a block, never flex items (blocks, which break the id's rendered text): the
    // head an inline block capped at the sender less the end's measured width, the end an inline block.
    expect(from).toMatch(/display:\s*block;/);
    expect(from).toMatch(/--mail-strip-from-end:\s*0px;/);
    const head = rule(card, '.overview .mail-strip--rows .mail-strip-from-head');
    expect(head).toMatch(/display:\s*inline-block;/);
    expect(head).toMatch(/max-width:\s*calc\(100% - var\(--mail-strip-from-end\)\);/);
    expect(head).toMatch(/text-overflow:\s*ellipsis;/);
    expect(rule(card, '.overview .mail-strip--rows .mail-strip-from-end')).toMatch(/display:\s*inline-block;/);
    expect(rule(card, '.overview .mail-strip--rows .mail-strip-artifacts')).toMatch(/overflow-wrap:\s*anywhere;/);
    // Every card rule naming the sender or the artifacts is the card strip's.
    const selectors = card.split('}').map((b) => {
      const end = b.lastIndexOf('*/', b.indexOf('{'));
      return b.slice(end < 0 ? 0 : end + 2, b.indexOf('{')).trim();
    })
      .flatMap((s) => s.split(/,(?![^(]*\))/).map((x) => x.trim())).filter((s) => /mail-strip-(from|artifacts)\b/.test(s));
    expect(selectors.length).toBeGreaterThan(1);
    for (const s of selectors) expect(s, s).toMatch(/^\.overview \.mail-strip--rows /);
    expect(ui).not.toMatch(/text-overflow/);
    expect(ui).not.toMatch(/overflow-wrap:\s*anywhere/);
  });

  // Wave 224 (review 4729 N2, N6): the card's sender is capped at half the row less the icon and the gap, so the kind and
  // the start of the subject keep line 1. The browser's long card measures the row (run for real only in the merge queue);
  // this pin holds the cap on a pull request. The chat strip's sender rules carry no cap: its rows are as they were.
  it("the card caps its sender at half the row less the icon and the gap; the chat strip's sender has no cap", () => {
    const card = readFileSync(path.join(import.meta.dirname, '../src/inspector/overview.css'), 'utf8');
    const ui = readFileSync(path.join(import.meta.dirname, '../../ui/src/components/mail-strip.css'), 'utf8');
    const at = card.indexOf('.overview .mail-strip--rows .mail-strip-from {');
    expect(at, 'the card\'s sender rule').toBeGreaterThanOrEqual(0);
    expect(card.slice(at, card.indexOf('}', at))).toMatch(/max-width:\s*calc\(\(100% - var\(--sp-4\) - var\(--sp-2\)\) \/ 2\);/);
    // Every rule of the chat strip's sheet with a selector that names the sender: none carries a cap on its width. Wave
    // 225 (review 4746 F6): selectors split on commas as the pin above does (a comment inside a comma list no longer
    // hides one), and a cap spelled `max-inline-size`, `width` or `flex-basis` is refused as `max-width` is. Wave 226
    // (review 4768 F2): the rules are the INNERMOST blocks of the comment-stripped sheet, each selector the text since the
    // brace before it, so a rule inside `@media`, `@supports`, `@container`, a nested block, or first inside the sheet's
    // `@layer` wrapper is read with its own selector, not the at-rule's; and `inline-size` and the `flex` shorthand (which
    // sets a basis) are refused too.
    const fromRules = [...ui.replace(/\/\*[\s\S]*?\*\//g, '').matchAll(/([^{}]*)\{([^{}]*)\}/g)].flatMap((r) => {
      const selectors = r[1]!.split(/,(?![^(]*\))/).map((x) => x.trim());
      return selectors.some((s) => /mail-strip-from\b/.test(s)) ? [{ selectors, body: r[2]! }] : [];
    });
    expect(fromRules.length, 'not vacuous: the chat strip styles its sender').toBeGreaterThan(0);
    for (const r of fromRules) {
      expect(r.body, r.selectors.join(', '))
        .not.toMatch(/(?<![\w-])(?:max-width|max-inline-size|width|inline-size|flex-basis|flex)\s*:/);
    }
  });
});
