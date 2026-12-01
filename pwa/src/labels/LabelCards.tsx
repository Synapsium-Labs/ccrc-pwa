// "Help the Overlord learn (n)": the operator's label cards on Waiting on you (Overlord W2, the label queue, the console piece;
// plan docs/superpowers/plans/2026-11-16-overlord-w2/w2-label-queue.md, Task 6 and section 5). Ring L4, context C6: it reads the
// two doors through `lib/api.ts`, asks `labelWords.ts` what each answer means, and draws. It decides nothing itself.
//
// AFTER THE OPERATOR'S OWN ITEMS. Waiting on you mounts it below its list, never above, and draws it collapsed while any of the
// operator's own items is open. It is the operator's own section, never a row of the Overlord's inbox: no push, no badge and no
// count in the Fleet header. It keeps no timer: it reads when the screen reads (mounted, the page shown again, the window
// focused) and after an answer, which also brings in the cards held back past the ten drawn.
//
// ONE TAP ANSWERS. While a card's answer is in flight its buttons are held, and a second tap sends nothing (the guard is a ref,
// so two taps inside one frame still send once). What the answer does to the card is `sendOutcome`'s.
//
// THE MODEL'S ANSWER IS NEVER DRAWN (LQ10). A card shows the row's question, its fields in the order the door gives them
// (quoted text set apart as quoted, a list of ids as a list) and its answers; the reader has already dropped anything else.
import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { Button } from '@overlord/ui';
import type { CardField, CardView, LabelAnswer } from '../../../shared/labelQueue';
import { api } from '../lib/api';
import { onPageVisible } from '../lib/pageClock';
import {
  NO_MARKS, answerButtons, answerKey, answerWord, foldRead, goDark, marksAfterRead, marksAfterSend, marksOnTap, sectionView, sendOutcome,
  type LabelMarks, type LabelRead, type LabelSend, type LabelShown,
} from './labelWords';
import './labels.css';

/** The two doors, as the section calls them. */
export interface LabelDoors {
  readonly read: () => Promise<LabelRead>;
  readonly send: (id: number, answer: LabelAnswer) => Promise<LabelSend>;
}

const API_DOORS: LabelDoors = { read: () => api.fetchLabelCards(), send: (id, answer) => api.sendLabelAnswer(id, answer) };

export interface LabelCardsProps {
  /** True while any of the operator's own items is open: the section is drawn collapsed, below them. */
  readonly collapsed: boolean;
  /** The doors; absent, the console's own client. */
  readonly doors?: LabelDoors;
}

function FieldText({ field }: { field: CardField }): ReactNode {
  const body = typeof field.text === 'string'
    ? <span className="lq-text">{field.text}</span>
    : <ul className="lq-list">{field.text.map((t, i) => <li key={i}>{t}</li>)}</ul>;
  return field.quoted ? <blockquote className="lq-quote">{body}</blockquote> : body;
}

function Card({ card, held, note, onAnswer }: {
  card: CardView; held: boolean; note: string | undefined; onAnswer: ((card: CardView, answer: LabelAnswer) => void) | null;
}): ReactNode {
  return (
    <li className="lq-card" data-card={card.id}>
      <p className="lq-q">{card.question}</p>
      {card.fields.length > 0 && (
        <dl className="lq-fields">
          {card.fields.map((f, i) => (
            <div key={i} className="lq-field" data-quoted={f.quoted ? 'true' : undefined}>
              <dt className="lq-fname">{f.name}</dt>
              <dd className="lq-fval"><FieldText field={f} /></dd>
            </div>
          ))}
        </dl>
      )}
      {onAnswer !== null && (
        <div className="lq-answers" role="group" aria-label={card.question}>
          {answerButtons(card.answers).map((a) => (
            <Button key={answerKey(a)} variant="ghost" size="fit" className="lq-answer" data-answer={answerKey(a)} disabled={held}
                    onClick={() => onAnswer(card, a)}>
              {answerWord(a)}
            </Button>
          ))}
        </div>
      )}
      {note !== undefined && <p className="lq-note" role="alert">{note}</p>}
    </li>
  );
}

export function LabelCards({ collapsed, doors = API_DOORS }: LabelCardsProps): ReactNode {
  const [shown, setShown] = useState<LabelShown>({ kind: 'nothing' });
  // The cards removed here, each card's note and the sentences about cards that left: `labelWords.ts` decides what each keeps.
  const [marks, setMarks] = useState<LabelMarks>(NO_MARKS);
  const [held, setHeld] = useState<ReadonlySet<number>>(() => new Set());
  const inFlight = useRef(new Set<number>());
  const started = useRef(0);
  const applied = useRef(0);
  const live = useRef(true);
  const doorsRef = useRef(doors);
  doorsRef.current = doors;

  const read = useCallback((): void => {
    const seq = ++started.current;
    void doorsRef.current.read().then((r) => {
      // An older read never overwrites a newer one.
      if (!live.current || seq < applied.current) return;
      applied.current = seq;
      setShown((prev) => foldRead(prev, r));
      if (r.kind === 'cards') setMarks((was) => marksAfterRead(was, r.answer, seq));
    });
  }, []);

  useEffect(() => {
    live.current = true;
    read();
    window.addEventListener('focus', read);
    const stop = onPageVisible(read);
    return () => { live.current = false; window.removeEventListener('focus', read); stop(); };
  }, [read]);

  const onAnswer = (card: CardView, answer: LabelAnswer): void => {
    const id = card.id;
    if (inFlight.current.has(id)) return;
    inFlight.current.add(id);
    setHeld((was) => new Set(was).add(id));
    setMarks((was) => marksOnTap(was, id));
    void doorsRef.current.send(id, answer).then((s) => {
      inFlight.current.delete(id);
      if (!live.current) return;
      setHeld((was) => { const next = new Set(was); next.delete(id); return next; });
      const out = sendOutcome(s);
      // Read now, not inside the updater: React runs that later, after `read()` below has started the next read.
      const newestRead = started.current;
      setMarks((was) => marksAfterSend(was, id, out, newestRead));
      if (out.act === 'dark') setShown(goDark);
      if (out.act === 'remove') read();
    });
  };

  const view = sectionView(shown, marks);
  if (view === null) return null;
  return (
    // Keyed by the collapse, so the section folds again when the operator's own items come back.
    <details key={collapsed ? 'behind' : 'free'} className="lq" data-label-cards={shown.kind} open={!collapsed}>
      <summary className="lq-sum">{view.title}</summary>
      {view.lines.length > 0 && (
        <ul className="lq-gone-list" role="status">{view.lines.map((l, i) => <li key={`${l.id}:${i}`} className="lq-gone">{l.text}</li>)}</ul>
      )}
      {view.cards.length > 0 && (
        <ul className="lq-cards">
          {view.cards.map((c) => (
            <Card key={c.id} card={c} held={held.has(c.id)} note={view.notes.get(c.id)} onAnswer={view.buttons ? onAnswer : null} />
          ))}
        </ul>
      )}
      {view.more.map((t) => <p key={t} className="lq-more">{t}</p>)}
    </details>
  );
}
