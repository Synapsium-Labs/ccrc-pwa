// HistoryTab — one session's past tense (Build 9 spec §2 pwa): the
// provenance journal's rows for this session, oldest-first, in a sheet off
// the header's overflow menu, drawn as a vertical timeline (desktop polish
// wave 230; the session overview card design, section 2.8): one line down the
// left, a dot per event in its outcome's tone, a short relative time and ONE
// plain sentence, grouped under a day heading. A tap or Enter on an event
// opens it in place, and there `obs` and `dec` render SIDE BY SIDE and are
// never merged into a "who" (operator ruling R3 — nothing computes one);
// journalWords' one door relates them, and a `disagrees` wears its own
// colour (`data-corr`, history-timeline.css) — a fact the operator sees,
// never a silently picked winner. A disagreement is marked at rest as well,
// beside its dot and in words to a screen reader, so a closed row still says
// it. Gaps ride in the same answer and render as a dashed stretch of the line
// with their span, not as silence (D6).
//
// NO DECISIONS (the pwa wave is L4): every word comes from journalWords/L0,
// every fact from the wire, and this component's own logic is fetch-on-open,
// an interleave sort, the day grouping and which events are open. It
// re-fetches each time it opens — history grows while the sheet is closed,
// and a stale timeline defeats the point — and it opens scrolled to the
// newest event. The timeline scrolls on its own under the sheet's title, so
// the title stays in view.
import { useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import type { LifecycleGap, LifecycleQueryResult, MirroredLifecycleEvent } from '../../../shared/api';
import { lcRefusalWord } from '../../../shared/api'; // @anchor history-refusal-import
import { Sheet } from '@overlord/ui';
import { api, apiErrorText } from '../lib/api';
import { dayKey } from '../lib/clock';
import {
  CORROBORATION_WORD, HISTORY_WORDS as W, agoWord, dayWord, declaredWords, eventCorroboration, eventSentence,
  exactWhen, gapLine, gapReasonWord, observedWords, outcomeTone,
} from './journalWords';
import './history-timeline.css';

/** The short time a row shows at rest, with the exact one on hover and, in its place, to a screen reader. An opened
 *  row draws the exact one in plain view too (`Row`). */
function When({ at, now }: { at: number | null; now: number }): ReactNode {
  const exact = exactWhen(at);
  return (
    <time className="htl-ago" dateTime={at === null ? undefined : new Date(at).toISOString()} title={exact}>
      <span aria-hidden="true">{agoWord(at, now)}</span>
      <span className="sr-only">{exact}</span>
    </time>
  );
}

/** One row of the timeline: its control (dot, sentence, time) and, while open, the exact time in plain view and what
 *  the row holds. The same control folds it again; a button, so Enter and Space work as a tap does. A disagreeing row
 *  carries `data-corr` for its mark beside the dot, and says the word to a screen reader at rest. */
function Row({ kind, outcome, disagrees = false, sentence, at, now, children }: {
  kind: 'event' | 'gap'; outcome?: string; disagrees?: boolean; sentence: string; at: number | null; now: number;
  children: ReactNode;
}): ReactNode {
  const [open, setOpen] = useState(false);
  const detailId = useId();
  return (
    <li
      className={kind === 'event' ? 'htl-event' : 'htl-gap'} data-outcome={outcome}
      data-corr={disagrees ? 'disagrees' : undefined}
    >
      <button
        type="button" className="htl-head" aria-expanded={open} aria-controls={open ? detailId : undefined}
        onClick={() => setOpen((o) => !o)}
      >
        <span className="htl-dot" aria-hidden="true" />
        <span className="htl-sentence">{sentence}</span>
        {disagrees && <span className="sr-only htl-said-corr">{CORROBORATION_WORD.disagrees}</span>}
        <When at={at} now={now} />
      </button>
      {open && (
        <div className="htl-detail" id={detailId}>
          <p className="htl-when">{exactWhen(at)}</p>
          {children}
        </div>
      )}
    </li>
  );
}

function EventRow({ ev, now }: { ev: MirroredLifecycleEvent; now: number }): ReactNode {
  const corr = eventCorroboration(ev);
  return (
    <Row
      kind="event" outcome={outcomeTone(ev.outcome)} disagrees={corr === 'disagrees'}
      sentence={eventSentence(ev.act, ev.badact, ev.outcome)} at={ev.at} now={now}
    >
      {/* The two identity families, side by side, never merged (R3). */}
      <div className="htl-who">
        <p className="htl-obs"><span className="htl-label">{W.observed}</span>{observedWords(ev.obs)}</p>
        <p className="htl-dec"><span className="htl-label">{W.declared}</span>{declaredWords(ev.dec)}</p>
      </div>
      <p className="htl-facts">
        <span className="htl-corr" data-corr={corr}>{CORROBORATION_WORD[corr]}</span>
        {ev.verb !== null && <code className="htl-verb">{ev.verb}</code>}
      </p>
      {ev.refusal !== null && (
        // Journal-only tokens get their sentence from LC_REFUSAL_WORD (L0);
        // a token from wsaudit's family has no L0 word here and renders as
        // itself — a maintainer's grep target, still better than silence.
        // @anchor history-refusal-render
        <p className="htl-refusal">{lcRefusalWord(ev.refusal) ?? ev.refusal}</p>
      )}
    </Row>
  );
}

function GapRow({ gap, now }: { gap: LifecycleGap; now: number }): ReactNode {
  return (
    <Row kind="gap" sentence={gapLine(gap)} at={gap.at} now={now}>
      <p className="htl-gap-why">{gapReasonWord(gap.reason)}</p>
      <p className="htl-gap-detail">{gap.detail}</p>
    </Row>
  );
}

type Item = { at: number | null; node: (now: number) => ReactNode };

export function HistoryTab({ id, open, onClose }: {
  id: string; open: boolean; onClose: () => void;
}): ReactNode {
  const [result, setResult] = useState<LifecycleQueryResult | null>(null);
  const [error, setError] = useState<string | null>(null);
  const timeline = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!open) return undefined;
    let live = true;
    setError(null);
    api.lifecycle(id)
      .then((r) => {
        if (!live) return;
        // CAST, NOT REVIVED. `api.lifecycle` is a bare `getJson<…>`, so what
        // lands here is whatever the box sent: a build whose journal predates
        // `gaps`, or a proxy answering `{}` with a 200, reaches this body
        // without the arrays every branch below reads `.length` off — which
        // is a white screen inside the sheet, thrown out of a `.then` nothing
        // catches.
        //
        // And the answer is the ERROR arm, not an empty result: this
        // component's own rule is that an unmeasured absence is not an empty
        // history, and `{events: [], gaps: []}` would tell the reader this
        // session has no journal rows — a claim nothing measured.
        if (!Array.isArray(r?.events) || !Array.isArray(r?.gaps)) {
          setError(W.badShape);
          return;
        }
        setResult(r);
      })
      .catch((err: unknown) => { if (live) setError(apiErrorText(err)); });
    return () => { live = false; };
  }, [open, id]);

  // Oldest first stays the order, and the sheet opens on the newest: once the rows are drawn, the timeline's own
  // scroller is taken to its end. Only that scroller moves, never the sheet's body, so the sheet's title above it stays
  // in view (review fix round 1, F8), and when everything fits nothing scrolls at all. Setting a scroll position moves
  // no focus, so the sheet's own focus holds.
  useLayoutEffect(() => {
    const el = timeline.current;
    if (open && result !== null && el !== null) el.scrollTop = el.scrollHeight;
  }, [open, result]);

  let bodyNode: ReactNode;
  if (error !== null) {
    // An unmeasured absence is not an empty history — SessionScreen's own
    // searchComplete rule, applied to the journal.
    bodyNode = <p className="htl-status" role="status">{W.unread} — {error}</p>;
  } else if (result === null) {
    bodyNode = <p className="htl-status" role="status">{W.reading}</p>;
  } else if (result.events.length === 0 && result.gaps.length === 0) {
    bodyNode = <p className="htl-status">{W.empty}</p>;
  } else {
    const now = Date.now();
    // Events and gaps interleave on their own timestamps; a row with no
    // readable time sinks to the end rather than pretending to be first.
    const items: Item[] = [
      ...result.events.map((e, i): Item => ({
        at: e.at, node: (n) => <EventRow key={`e-${e.uid ?? i}`} ev={e} now={n} />,
      })),
      ...result.gaps.map((g, i): Item => ({
        at: g.at, node: (n) => <GapRow key={`g-${i}`} gap={g} now={n} />,
      })),
    ];
    items.sort((a, b) => (a.at ?? Number.MAX_SAFE_INTEGER) - (b.at ?? Number.MAX_SAFE_INTEGER));
    // Grouped by the viewer's local day, in the sorted order, so the days run oldest first too.
    const days: { key: string; at: number | null; items: Item[] }[] = [];
    for (const item of items) {
      const key = item.at === null ? 'none' : dayKey(item.at);
      const last = days[days.length - 1];
      if (last !== undefined && last.key === key) last.items.push(item);
      else days.push({ key, at: item.at, items: [item] });
    }
    bodyNode = (
      <div className="htl-scroll" ref={timeline}>
        <ol className="htl htl-days">
          {days.map((day) => (
            <li key={day.key}>
              <h3 className="htl-day">{dayWord(day.at, now)}</h3>
              <ol className="htl-list">{day.items.map((x) => x.node(now))}</ol>
            </li>
          ))}
        </ol>
      </div>
    );
  }

  return (
    <Sheet open={open} onClose={onClose} eyebrow={W.eyebrow} title={W.title}>
      {bodyNode}
    </Sheet>
  );
}
