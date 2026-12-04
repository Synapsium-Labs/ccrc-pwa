// The operator's dial on the coordination cap (spec §8, D-1209). Before it
// there was no door at all: `CoordStore.setCaps` had no caller in `server/src`
// and the caps changed by hand-editing `coord.db`.
//
// ONE DIAL, `workers`. The `per day` row and its rolling-24 h usage line are
// gone with the daily dispatch brake they drove (D-7068,
// operator ruling 2026-10-26): the server no longer refuses on a daily count
// and no longer reports one.
//
// It sits beside `CoordBanner` on `/runs` and copies that component's shape —
// injectable props defaulting to the `api` singleton, and a render gate that
// shows NOTHING rather than a guess. The gate matters for the same reason it
// does there: "the caps could not be read" and "the caps are zero" are
// different facts, and rendering a number for the first would be a guess
// wearing a measurement's typeface.
//
// ONE DELIBERATE DEPARTURE from the pause toggle. That toggle refuses to be
// optimistic and settles only when a later `{type:'coord'}` frame reports the
// value it asked for. No frame carries caps — deliberately, because `emitCoord`
// touches no `node:sqlite` — so this
// control settles on the RESPONSE BODY, which is the stored value re-read by the
// route. It still never settles on what was TYPED: the server is the authority
// on what it stored, and a request for 9 answered with 4 renders 4.
//
// THE NUMBER IS DERIVED, AND THE BOX IS THE OVERRIDE (D-8920, the operator's ruling of 2026-11-22). The
// run cap is a fact about the machine the fleet runs on, so the server derives it from the fleet host's memory and
// cores and this control SHOWS it: "Automatic: 16 (from 64 GB and 16 cores)". Nobody has to set a number. The box and
// `save` remain as the operator's override (lower it in an incident, or raise it), and `use automatic` clears the
// override. All the words are `capsWords.ts`'s, over the server's `capNow`; an older server sends none, and then this
// control is exactly what it was: the stored number, the box, `save`.
//
// NO TIMERS OF ANY KIND. `runs-screen.test.tsx`'s cadence pin measures
// `useNow` as the only `setInterval` in this screen's whole tree and names each
// sibling that runs none — this component among them (D-1217: that sentence was
// written here BEFORE the list over there had been re-measured to include it,
// which is the shape of claim this wave keeps finding). A polling readout here
// would silently corrupt the dispatch-window cadence assertions, and note that
// the instrument would not catch one armed after the caps read resolves: it
// reads its spy straight after a synchronous mount, when this component still
// renders `null`.
import { useEffect, useState } from 'react';
import type { ReactNode } from 'react';
import { Button, ControlRow, CONTROL_ROW_NOTE } from '@overlord/ui';
import type { CoordCapsView } from '../../../shared/api';
import type { CoordCapsWrite } from '../../../shared/runCap';
import { ApiError, api, apiErrorText } from '../lib/api';
import { capAdaptiveWords, capInForce, capIsAutomatic, capIsOverride, capSetting, capSourceWords, capsUsageWords } from './capsWords';
import './fleet.css';

/** What the operator has typed but not yet saved, per field. `null` means
 *  untouched — distinct from `''` (cleared) and from a number, so a save sends
 *  a dial only when it was actually moved, never a value the operator did not
 *  choose. */
type Draft = { workers: string | null };

/** The three things the strip can be saying, kept apart on purpose. `saved` is
 *  not a state here — a successful write simply re-renders the new numbers,
 *  which is the confirmation. */
type Note =
  | { kind: 'none' }
  | { kind: 'refused'; text: string }
  /** The write may HAVE landed; the answer could not be read (D-1150). Saying
   *  "failed" here would be a lie the operator acts on by retrying. */
  | { kind: 'unconfirmed' };

/** What a click on `save` turns out to mean. Three OUTCOMES, not a partial plus
 *  a convention (D-1220/D-1221): "send this", "the operator moved nothing" and
 *  "one of the boxes does not hold a number" are three different things a caller
 *  handles three different ways, and an empty `Partial<CoordCaps>` collapsed the
 *  first two while `Number('')` silently turned the third into a request to
 *  store 0. That is the overloaded seam this tree bans by name, in a component. */
type SaveIntent =
  | { kind: 'send'; body: CoordCapsWrite }
  | { kind: 'nothing' }
  | { kind: 'unparsed'; text: string };

/** WHERE THE LINE FALLS between this control and the route, because the
 *  temptation is to move it. The control decides what the operator ASKED FOR;
 *  the route decides whether the ask is allowed. "Is this box a number at all"
 *  is the first question — a blank box is not an ask for zero, and reading it as
 *  one invents a value nobody typed. Bounds and integer-ness are the second, and
 *  they stay server-side: 99 and 1.5 are SENT, and the refusal that comes back
 *  names the field and the bounds in the route's own words rather than in a
 *  second copy of the policy kept here. */
const readDraft = (draft: Draft, cap: number, automatic: boolean): SaveIntent => {
  const body: CoordCapsWrite = {};
  // `cap` is the SETTING (`capSetting`): the number the box shows untouched, so "moved" means moved from what is on
  // screen. It is the cap in force unless a live adaptive cut sits beneath it; on an older server, the stored number.
  //
  // `automatic` (`capIsAutomatic`, D-8920): the number on screen is the server's, not the operator's.
  // Then a number saved from a box the operator typed in is ALWAYS an ask, the number on screen included: it turns the
  // cap they see into their own override, which nothing else in this control can do. An untouched box is still no ask,
  // so the operator who does nothing sets nothing.
  const fields: [label: string, typed: string | null, stored: number, key: 'maxConcurrentWorkers'][] = [
    ['workers', draft.workers, cap, 'maxConcurrentWorkers'],
  ];
  for (const [label, typed, stored, key] of fields) {
    if (typed === null) continue;                       // untouched — not an ask
    const n = Number(typed);
    if (typed.trim() === '' || !Number.isFinite(n)) {
      return { kind: 'unparsed', text: `${label} is not a number — nothing was sent` };
    }
    if (automatic || n !== stored) body[key] = n;
  }
  return Object.keys(body).length === 0 ? { kind: 'nothing' } : { kind: 'send', body };
};

/** The route's own `detail` is the message: it names the field and the bounds,
 *  and re-deriving that sentence here would be a second copy of the policy. */
function refusalText(err: unknown): string {
  if (err instanceof ApiError && err.status === 400) {
    const body = err.body as { detail?: unknown } | null;
    if (typeof body?.detail === 'string') return body.detail;
  }
  return apiErrorText(err);
}

export function CapsControl({
  coordCaps = api.coordCaps,
  setCoordCaps = api.setCoordCaps,
}: {
  /** Injectable so a test can drive the control without a server — the same
   *  shape `CoordBanner`'s own `coordPause` prop uses. */
  coordCaps?: () => Promise<CoordCapsView>;
  setCoordCaps?: (next: CoordCapsWrite) => Promise<CoordCapsView | 'unreadable'>;
} = {}): ReactNode {
  const [view, setView] = useState<CoordCapsView | null>(null);
  const [draft, setDraft] = useState<Draft>({ workers: null });
  const [note, setNote] = useState<Note>({ kind: 'none' });
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let live = true;
    // A FAILED read renders nothing — 501 on a box with no coordination
    // database, and anything else too. There is no honest number to show.
    coordCaps().then((v) => { if (live) setView(v); }, () => { /* stays null */ });
    return () => { live = false; };
  }, [coordCaps]);

  if (view === null) return null;

  const cap = capInForce(view);
  // The box holds the setting, never a live adaptive cut beneath it: saving the box must not make the lane's cut the
  // operator's own number. Usage is still read against the cap in force.
  const setting = capSetting(view);

  /** One write and its three endings, shared by `save` (an override) and `use automatic` (clearing it). */
  const send = (body: CoordCapsWrite): void => {
    setBusy(true);
    setNote({ kind: 'none' });
    setCoordCaps(body).then(
      (answer) => {
        setBusy(false);
        if (answer === 'unreadable') { setNote({ kind: 'unconfirmed' }); return; }
        setView(answer);
        setDraft({ workers: null });
      },
      (err: unknown) => { setBusy(false); setNote({ kind: 'refused', text: refusalText(err) }); },
    );
  };

  const onSave = (): void => {
    const intent = readDraft(draft, setting, capIsAutomatic(view));
    // A BOX THAT HOLDS NO NUMBER (D-1221). Said here rather than sent, because
    // the alternative is to send a value the operator never chose.
    if (intent.kind === 'unparsed') { setNote({ kind: 'refused', text: intent.text }); return; }
    // Nothing moved: the route would refuse an empty body, and spending a round
    // trip to be told so would be the control's bug, not the operator's.
    //
    // THE STALE REFUSAL IS CLEARED FIRST (D-1220). This return used to sit ABOVE
    // the clear, and the draft is deliberately not reset on a refusal — so an
    // operator correcting a rejected field back to its stored value got no
    // request (right) and kept the refusal on screen (wrong), told their input
    // was invalid at the moment it became valid again.
    //
    // ONLY the refusal, not every note (D-1235). `unconfirmed` is the one note a
    // no-op does not supersede: it says the write MAY have landed and the answer
    // could not be read, so the number on screen is not known to be the stored
    // one. Clearing it because the operator typed that same number back would
    // erase the only signal that the screen might be wrong — the same class of
    // lie as calling an unreadable answer a failure, which the `Note` type's own
    // D-1150 comment refuses.
    if (intent.kind === 'nothing') {
      setNote((n) => (n.kind === 'refused' ? { kind: 'none' } : n));
      return;
    }
    send(intent.body);
  };

  const source = capSourceWords(view);
  const adaptive = capAdaptiveWords(view);

  const field = (
    label: string, id: string, value: string, usage: string,
    onChange: (v: string) => void,
  ): ReactNode => (
    <span className="caps-field">
      <label className="caps-label" htmlFor={id}>{label}</label>
      <input
        id={id} className="caps-input" type="number" inputMode="numeric"
        value={value} disabled={busy} onChange={(e) => onChange(e.target.value)}
      />
      {/* Usage against the cap, as one reading — the number an operator acts
          on is the pair, never either half alone. With the server's waiting
          count (D-8792) it also says how many wait, in `capsUsageWords`. */}
      <span className="caps-usage">{usage}</span>
    </span>
  );

  return (
    <ControlRow className="caps-control" role="group" aria-label="coordination caps">
      {field('workers', 'caps-workers',
        draft.workers ?? String(setting),
        capsUsageWords(view.usage, cap),
        (v) => setDraft((d) => ({ ...d, workers: v })))}
      <Button
        variant="quiet"
        size="fit"
        /* `enabled:active:scale-[0.97]` is not decoration: `.caps-save` was the
           one of the four quiet controls that pressed to 0.97 rather than 0.96.
           Kept at the call site so the variant can carry the majority figure
           and nothing moves. */
        className="caps-save flex-none enabled:active:scale-[0.97]"
        disabled={busy}
        onClick={onSave}
      >
        {busy ? 'saving…' : 'save'}
      </Button>
      {/* Only while the operator's own number stands: there is nothing to clear otherwise, and an older server has no
          automatic cap to return to (`capIsOverride` is false for it, so it is never sent a `mode`). */}
      {capIsOverride(view) && (
        <Button
          variant="quiet"
          size="fit"
          className="caps-auto flex-none"
          disabled={busy}
          onClick={() => send({ mode: 'automatic' })}
        >
          use automatic
        </Button>
      )}
      {/* What the cap is and why, in `capSourceWords`'s one sentence. Not a live region: it restates the number the
          save just re-rendered, and the note below is the one place this control announces. */}
      {source !== null && <p className={`caps-source ${CONTROL_ROW_NOTE}`}>{source}</p>}
      {/* The adaptive cap's line, when it holds the cap below its ceiling (`capAdaptiveWords`): plain text beside the
          source sentence, and not a live region for the same reason. */}
      {adaptive !== null && <p className={`caps-adaptive ${CONTROL_ROW_NOTE}`} data-cap-adaptive="">{adaptive}</p>}
      {/* ONE note element, ALWAYS mounted, and it is the live region (D-1222).
          Always mounted because a `role="status"` inserted at the same moment its
          text appears is announced unreliably; the region has to exist first and
          have its contents change. `.caps-note:empty` takes it OUT OF FLOW so it
          costs no layout — absolutely positioned rather than merely zero-height,
          because a zero-height flex item still forms a line and still pays the
          container's row gap (D-1236) — and deliberately not `display: none`,
          which would take it back out of the accessibility tree and undo the
          point. This is the whole of the
          control's feedback — no toast, no banner, and a successful write just
          re-renders numbers — so outside a live region a screen-reader user
          learns nothing at the one moment they have just committed to a save. */}
      <p className={`caps-note ${CONTROL_ROW_NOTE}`} role="status">
        {note.kind === 'refused' ? note.text
          : note.kind === 'unconfirmed'
            ? 'unconfirmed — the answer could not be read; reload to see what was stored'
            : ''}
      </p>
    </ControlRow>
  );
}
