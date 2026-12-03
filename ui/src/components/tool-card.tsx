// Tool card — the machine's work, filed neatly. Collapsed: one 44px row with
// a result dot (green ok / red error / breathing while running), the word
// `failed` beside the dot of an errored call, mono tool name, truncated input
// summary and a duration readout (a live elapsed clock while running). Tap expands (animated height, reduced-motion aware) to
// input/result wells capped at --well-max with inner scroll.
//
// AskUserQuestion is the one exception: a question Claude put to the reader is
// not machine work, and the generic row filed it as a line of raw JSON. It
// renders instead as every question the ask put, each with its own answer once
// they land — or, when no answer came back, a tappable outcome row wearing the
// failure tokens rather than a chip that says a choice was made.
import { useState } from 'react';
import type { ReactNode } from 'react';
import { FOCUS_RING } from '../lib/focus';
import { EYEBROW } from '../lib/text';
import { AnimatePresence, motion } from 'framer-motion';
import type { ChatEvent } from '../../../shared/api';
// NOT framer-motion's `useReducedMotion`, although it is right there in the
// same import a line up. A consumer's test cannot mock a module INSIDE this
// package — @overlord/ui is an inlined external dep in pwa's vitest config, so a
// `vi.mock('framer-motion')` reaches the test file and nothing else (measured).
// This hook reads `matchMedia`, a GLOBAL, which a consumer's test steers with
// `vi.stubGlobal`. See use-reduced-motion.ts's own header for the full
// argument. `motion` and `AnimatePresence` stay where they are: neither is a
// behaviour a test needs to flip.
import { usePrefersReducedMotion } from '../lib/use-reduced-motion';
import { useNow } from '../lib/use-now';
import { Well } from '../primitives/well';
import './tool-card.css';

/** How a tool card draws a well's text: the app hands one in (`renderWell`) to read the text as code, a diff or ANSI
 *  colour. The design system cannot import the app's renderer, so a card with none shows the text as it arrived. */
export type RenderWell = (part: 'input' | 'result', text: string) => ReactNode;

export type ToolUseEvent = Extract<ChatEvent, { kind: 'tool_use' }>;
export type ToolResultEvent = Extract<ChatEvent, { kind: 'tool_result' }>;

/** '0.4s' | '12s' | '1m 4s' between two ISO timestamps; null if unparsable. */
function durationLabel(from: string, to: string): string | null {
  const ms = new Date(to).getTime() - new Date(from).getTime();
  if (!Number.isFinite(ms) || ms < 0) return null;
  const s = ms / 1000;
  if (s < 10) return `${s.toFixed(1)}s`;
  if (s < 60) return `${Math.round(s)}s`;
  return `${Math.floor(s / 60)}m ${Math.round(s % 60)}s`;
}

/** 'm:ss' elapsed clock for the running state. */
function elapsedLabel(from: string, now: number): string | null {
  const ms = now - new Date(from).getTime();
  if (!Number.isFinite(ms) || ms < 0) return null;
  const s = Math.floor(ms / 1000);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

/** Every question in the ask, or null if the input is unusable — it is capped at
 *  TOOL_INPUT_MAX upstream, so a big ask arrives truncated and unparseable.
 *  A blank question counts as unusable: nothing validates it beyond being a
 *  string, and an empty one would leave a card with no question on it. One bad
 *  question spoils the card, because the answers are matched to the questions
 *  by position and a hole in the list would slide them onto the wrong ones. */
export function askQuestions(input: string): string[] | null {
  try {
    const qs = (JSON.parse(input) as { questions?: { question?: unknown }[] }).questions;
    if (!Array.isArray(qs) || qs.length === 0) return null;
    const out = qs.map((q) => (typeof q?.question === 'string' ? q.question.trim() : ''));
    return out.some((q) => q === '') ? null : out;
  } catch {
    return null;
  }
}

/** What the harness appends after the last answer, in either of its two moods.
 *  Anchored at the end, so an answer that happens to contain the words keeps
 *  them. */
const ANSWER_TAIL = /\.\s*(?:You can now continue\b[\s\S]*|Read the answers carefully\b[\s\S]*)$/;

const NOTES = '(no option selected) notes: ';
const PREVIEW = '" selected preview:';

/** One answer, lifted out of the span between its question's `"…"=` join and the
 *  next question's. Either a quoted label — optionally trailed by the option's
 *  ` selected preview:` block, which only restates what the sheet already showed
 *  — or the reader's own typed reply. */
function answerFromSpan(span: string): string {
  const s = span.replace(/,\s*$/, '').trim();
  if (s.startsWith(NOTES)) return s.slice(NOTES.length).trim();
  if (s.startsWith('"')) {
    // The label's own quotes are not escaped, so the end is found by the preview
    // marker or by the *last* quote in the span — never by the next one along,
    // which cuts `Only "not an organiser"` down to `Only`.
    const p = s.indexOf(PREVIEW);
    if (p > 0) return s.slice(1, p).trim();
    const close = s.lastIndexOf('"');
    return close > 0 ? s.slice(1, close).trim() : s;
  }
  return s;
}

/** One answer per question, or null when the result is not an answered ask at
 *  all — a decline, a timeout, an interrupt.
 *
 *  The harness renders an answered ask as a comma-joined list, under either of
 *  two preambles:
 *
 *    Your questions have been answered: "<q1>"="<label>", "<q2>"=(no option
 *    selected) notes: <typed reply>. You can now continue with these answers…
 *    The user answered: "<q1>"="<label>". Read the answers carefully — …
 *
 *  Nothing here counts quotes and nothing scans for the join: questions and
 *  labels both quote things freely, and a lazy match for the join runs straight
 *  past question 1 into question 2's text. Instead each answer is bounded by the
 *  *next question's* marker, built from the question text the tool input already
 *  gave us. That resolves exactly on all 205 ask results in the author's
 *  transcripts, 41 of them multi-question. */
function askAnswers(text: string, questions: string[]): string[] | null {
  const body = text.replace(ANSWER_TAIL, '');
  const marks: { start: number; end: number }[] = [];
  for (const q of questions) {
    const mark = `"${q}"=`;
    // Searching on from the previous answer keeps the markers in question order
    // and survives a question whose text repeats.
    const start = body.indexOf(mark, marks[marks.length - 1]?.end ?? 0);
    if (start < 0) return null;
    marks.push({ start, end: start + mark.length });
  }
  return marks.map((m, i) => answerFromSpan(body.slice(m.end, marks[i + 1]?.start ?? body.length)));
}

/**
 * The truncation cue — ONE HOME for the sentence (Build 4 Task 16).
 *
 * Three states, and only one of them renders (spec §2.4): absent = *this
 * server did not report* → nothing; `0` = not truncated → nothing; `>0` →
 * this many bytes were cut. Absence must never render a completeness claim —
 * an old server can only ever produce absence, and a fragment announced as
 * whole is the exact lie this feature exists to remove.
 *
 * Still, deliberately: a truncation note is a RECORD, so `.tool-cut` carries
 * no glow, no animation and no box-shadow (the no-glow governance `/runs`
 * established, extended to the transcript).
 */
function TruncationCue({ bytes }: { bytes?: number }): ReactNode {
  if (bytes === undefined || bytes <= 0) return null;
  return <p className="tool-cut">+{bytes} bytes cut</p>;
}

/** The outcome row's word for an ask that came back without answers — also
 *  what `askCardLines` counts that row as. */
const NO_ANSWER = 'no answer';

/** An ask that produced no answer: declined, interrupted, or left to time out.
 *  The result text is the harness briefing the model — the decline preamble
 *  alone runs past 1 kB of it — so it goes behind a tap in the same capped,
 *  scrolling well the generic card used, and it never wears --accent-tint,
 *  which is the token for "this is what was chosen". */
function AskOutcome({ result, inPlace = false }: { result: ToolResultEvent; inPlace?: boolean }): ReactNode {
  // In place (the card is its stretch's one call, opened by the stretch's own row): the outcome is drawn open with no
  // row of its own, so there is no second disclosure; it starts open, so it stays open once a second call joins.
  const [expanded, setExpanded] = useState(inPlace);
  const reduced = usePrefersReducedMotion();
  return (
    <div className="tool-ask-out">
      {inPlace ? (
        <p className="tool-ask-outrow tool-ask-outrow--in-place">
          <span className={`tool-ask-outlabel ${EYEBROW}`}>{NO_ANSWER}</span>
          {result.isError && <span className="exit-badge">ERROR</span>}
        </p>
      ) : (
        <button
          type="button"
          className={`tool-ask-outrow ${FOCUS_RING}`}
          aria-expanded={expanded}
          onClick={() => setExpanded((e) => !e)}
        >
          <span className={`tool-ask-outlabel ${EYEBROW}`}>{NO_ANSWER}</span>
          {result.isError && <span className="exit-badge">ERROR</span>}
          <span className="tool-chev" aria-hidden="true">
            ▸
          </span>
        </button>
      )}
      <AnimatePresence initial={false}>
        {(expanded || inPlace) && (
          <motion.div
            className="tool-body-wrap"
            initial={{ height: 0 }}
            animate={{ height: 'auto' }}
            exit={{ height: 0 }}
            transition={reduced ? { duration: 0 } : { duration: 0.24, ease: [0.2, 0, 0, 1] }}
          >
            <Well className="tool-ask-well">
              {result.text === '' ? '(no output)' : result.text}
            </Well>
            <TruncationCue bytes={result.truncatedBytes} />
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

/**
 * The ask card's three-state axis (Build 4 Task 18, spec §2.3's table),
 * derived from TWO sources at once — this card's own `result`, and whether the
 * session is holding a live envelope at all.
 *
 * `unanswered` is the member that earns its keep: before it, a question the
 * session moved past — or died holding — rendered the same as one the agent is
 * blocked on right now. A dead session must not beg forever, so the word for
 * "no answer ever came" is not the word for "waiting for you".
 */
export type AskState = 'awaiting' | 'unanswered' | 'answered';

/** Total `Record`s over `AskState`, never a raw index — `runWords.ts`'s stated
 *  rule, one directory over. Totality is not decorative here: `askState`
 *  returns an `AskState` and the row below looks the word and glyph up BY THAT
 *  VALUE, so a member missing from either table is a compile error rather than
 *  an `undefined` painted onto the card. The `answered` entries are the arm
 *  that renders TODAY'S card (the answers themselves are the cue), so their
 *  copy is never shown — they exist because the lookup is typed. */
export const ASK_WORD: Record<AskState, string> = {
  awaiting: 'waiting for you',
  unanswered: 'unanswered',
  answered: 'answered',
};
/** The `awaiting` word when the question is on screen right below the transcript (the desk's inline ask surface, D-6326):
 *  the card says where to look, and `ASK_GO_TO_QUESTION` beside it raises what is already up (there is no `Answer`). The
 *  same casing as `ASK_WORD`'s members, which the state row draws as they are. */
export const ASK_WORD_BELOW = 'waiting for you, below';
/** The control beside `ASK_WORD_BELOW` (R64 F5): it raises the inline card that is already up, scrolling it into view and
 *  focusing its first option, through the same `onAnswer` that `Answer` calls on a phone. Its word is fixed, whatever the
 *  card is waiting on, because it takes the reader to the question and does not say what the question will ask for. */
export const ASK_GO_TO_QUESTION = 'Go to question';
/** The word on a failed call's row, at rest: the dot's hue alone is not a cue (the failure rides a word as well as a
 *  colour). ONE home for the word, beside `ASK_WORD`. */
export const TOOL_FAILED_WORD = 'failed';
export const ASK_GLYPH: Record<AskState, string> = {
  awaiting: '❯',
  unanswered: '·',
  answered: '✓',
};

/** The class that carries each state's cue. `.ask-live` is the ONE rule in
 *  this stylesheet permitted a live cue, and it is named by name in the
 *  no-glow scan's exclusion (`ask-live.test.tsx`). */
const ASK_STATE_CLASS: Record<AskState, string> = {
  awaiting: 'ask-live',
  unanswered: 'ask-unanswered',
  answered: 'ask-answered',
};

/** THE RESULT WINS. `askPending` is a SESSION-wide fact — the store holds an
 *  ask or a dialog — and says nothing about which question it belongs to. A
 *  card whose own `tool_result` has landed is answered whatever else the
 *  session is now asking, or a later ask would reopen an older card. */
export function askState(result: ToolResultEvent | undefined, askPending: boolean): AskState {
  if (result !== undefined) return 'answered';
  return askPending ? 'awaiting' : 'unanswered';
}

/** An asked question, read as one: every question the ask put, each with its own
 *  answer once they land. No expander over the questions — unlike a tool call
 *  there is no hidden payload worth a tap; the questions and their answers are
 *  the whole event.
 *
 *  An errored result is never mined for an answer: whatever it holds, the ask
 *  did not come back cleanly, and painting it as a choice would say the reader
 *  picked something they never saw. */
function AskCard({
  questions,
  result,
  askPending = false,
  askBelow = false,
  answerLabel = 'Answer',
  onAnswer,
  inPlace = false,
}: {
  questions: string[];
  result?: ToolResultEvent;
  /** The card is its stretch's one call, drawn in place: an outcome is drawn open, with no row of its own. */
  inPlace?: boolean;
  /** The session is holding a live `ask` OR `dialog` — spec §2.3's second
   *  derivation source. Both shapes are hosted by the same sheet, so both
   *  make this card answerable. */
  askPending?: boolean;
  /** D-6326: the answer surface is mounted INLINE, right below the transcript (the desk). The awaiting card then says so
   *  (`ASK_WORD_BELOW`) and offers `ASK_GO_TO_QUESTION` instead of Answer (R64 F5): there is no sheet to raise, and the
   *  question stays where it is, so the control takes the reader to it. A phone, or a desk with no inline card
   *  mounted, leaves it false and keeps Answer. */
  askBelow?: boolean;
  /** The control's word: `Answer`, or what the sheet it raises is waiting on (`Submit answers` while the pane is on an
   *  ask's review screen). It still only raises the sheet. */
  answerLabel?: string;
  /** Raise the answer sheet, or, with `askBelow`, the inline card. NOT an answer — see the state row below. */
  onAnswer?: () => void;
}): ReactNode {
  const answers =
    result !== undefined && !result.isError ? askAnswers(result.text, questions) : null;
  const state = askState(result, askPending);
  const below = state === 'awaiting' && askBelow;
  return (
    <div className="tool-ask">
      {questions.map((question, i) => (
        <div className="tool-ask-qa" key={i}>
          <span className="tool-ask-glyph" aria-hidden="true">
            ❓
          </span>
          <span className="tool-ask-q">{question}</span>
          {(answers?.[i] ?? '') !== '' && <span className="tool-ask-a">{answers?.[i]}</span>}
        </div>
      ))}
      {/* `answered` renders exactly as it did before this build — the answers
          above, or the outcome row below, ARE its cue. Only the two states
          with no result get a word of their own. */}
      {state !== 'answered' && (
        <p className={`ask-state ${ASK_STATE_CLASS[state]}`}>
          <span className="ask-glyph" aria-hidden="true">{ASK_GLYPH[state]}</span>
          <span className="ask-word">{below ? ASK_WORD_BELOW : ASK_WORD[state]}</span>
          {/* ONE CONTROL, ONE MEANING: `Answer` does not answer. It raises
              `EnvelopeSheet` — the one hardened answer path (`inject/ask.ts`'s
              `askKey` correspondence, `send.ts`'s settle-before-submit) — and
              sends nothing itself. Build 7 D-2's rule applied where it would
              be easiest to break, with a second mechanical reason: `ChatList`
              is virtualized, so a row owning an in-flight answer could be
              unmounted mid-send by an ordinary scroll.

              Rendered only when there is something to raise. A button whose
              handler is absent would do nothing at all, which is worse than
              no button. With the question mounted inline (`below`) the same
              button, on the same handler, reads `ASK_GO_TO_QUESTION`: the
              raise then scrolls that card into view and focuses its first
              option (`AskSurface`'s `InlineCard`), and still sends nothing. */}
          {state === 'awaiting' && onAnswer !== undefined && (
            <button
              type="button"
              className={`ask-answer ${FOCUS_RING}`}
              title={below ? 'Go to the question below' : 'Open the answer sheet'}
              onClick={onAnswer}
            >
              {below ? ASK_GO_TO_QUESTION : answerLabel}
            </button>
          )}
        </p>
      )}
      {result !== undefined && answers === null && <AskOutcome result={result} inPlace={inPlace} />}
    </div>
  );
}

/** The questions this call renders as an ask card, or null when it renders as
 *  the generic one-row card. The one decision both readers below take. */
function askOf(use: ToolUseEvent): string[] | null {
  return use.name === 'AskUserQuestion' ? askQuestions(use.input) : null;
}

/** What an ask card SHOWS, one entry per row: each question, its answer on the
 *  row beneath once one landed, and — when no answers are shown — the one row
 *  under them (the state word, or the "no answer" outcome). Null when the call
 *  renders as the generic card, which is ONE row whatever its input holds.
 *
 *  The chat list prices the card by this (`ChatList.tsx`'s `shapeOf`), not by
 *  the call's JSON input: the card draws the questions, never the options. */
export function askCardLines(use: ToolUseEvent, result?: ToolResultEvent): string[] | null {
  const questions = askOf(use);
  if (questions === null) return null;
  const answers = result !== undefined && !result.isError ? askAnswers(result.text, questions) : null;
  const rows = questions.flatMap((q, i) => {
    const a = answers?.[i] ?? '';
    return a === '' ? [q] : [q, a];
  });
  if (answers !== null) return rows;
  return [...rows, result === undefined ? ASK_WORD.unanswered : NO_ANSWER];
}

/** What a call with no result says once its turn is over: nothing was recorded for it, and nothing runs. */
export const NO_RESULT_WORD = 'no result recorded';

export function ToolCard({
  use,
  result,
  settled = false,
  askPending,
  askBelow,
  answerLabel,
  onAnswer,
  renderWell,
  inPlace = false,
}: {
  use: ToolUseEvent;
  result?: ToolResultEvent;
  /** The call's turn is over (the reader has prompted since): a missing result is a result never recorded, drawn with no
   *  breathing dot, no clock and no running word, never as a call still running. A call with its result ignores it. */
  settled?: boolean;
  /** How the input and result wells draw their text (see `RenderWell`); absent: the text as it arrived. The ask card
   *  has no such wells and ignores it. */
  renderWell?: RenderWell;
  askPending?: boolean;
  askBelow?: boolean;
  answerLabel?: string;
  onAnswer?: () => void;
  /** The card is drawn IN PLACE: its host's own disclosure already opened it (a transcript's stretch of one call), so
   *  it draws no row of its own and its body is open, with no second disclosure. It starts open, so once the host
   *  draws it as an ordinary card again (`inPlace` false) the reader's output stays open, on the same nodes. */
  inPlace?: boolean;
}): ReactNode {
  const questions = askOf(use);
  if (questions !== null) {
    return (
      <AskCard
        questions={questions} result={result} askPending={askPending} askBelow={askBelow} answerLabel={answerLabel}
        onAnswer={onAnswer} inPlace={inPlace}
      />
    );
  }
  return <GenericToolCard use={use} result={result} settled={settled} renderWell={renderWell} inPlace={inPlace} />;
}

/** What the result well shows: the text, or a word for none. */
const resultText = (result: ToolResultEvent): string => (result.text === '' ? '(no output)' : result.text);

/** One call's clock: whether it is still running (no result, and its turn not over), and its duration, or its live
 *  elapsed time while it runs. The card's row and its body read the same one. */
function useCallClock(use: ToolUseEvent, result: ToolResultEvent | undefined, settled: boolean): { running: boolean; dur: string | null } {
  const running = result === undefined && !settled;
  const now = useNow(1_000, running);
  const dur = result === undefined ? (running ? elapsedLabel(use.ts, now) : null) : durationLabel(use.ts, result.ts);
  return { running, dur };
}

/** A call's input and result, drawn open: the wells, each with its own truncation cue, and the meta line under them. The
 *  card draws it under its row once opened, or with no row at all when it is drawn in place (`ToolCard`'s `inPlace`). */
function ToolCallBody({
  use,
  result,
  settled = false,
  renderWell,
}: {
  use: ToolUseEvent;
  result?: ToolResultEvent;
  settled?: boolean;
  renderWell?: RenderWell;
}): ReactNode {
  const { running, dur } = useCallClock(use, result, settled);
  return (
    <div className="tool-body">
      <p className={`tool-eyebrow ${EYEBROW}`}>input</p>
      <Well>{renderWell ? renderWell('input', use.input) : use.input}</Well>
      {/* One cue PER WELL — the input and the result are cut against
          two different caps (TOOL_INPUT_MAX / TOOL_RESULT_MAX) and a
          single shared cue would report one number for two cuts. */}
      <TruncationCue bytes={use.truncatedBytes} />
      {result !== undefined && (
        <>
          <p className={`tool-eyebrow ${EYEBROW}`}>result</p>
          <Well>{renderWell ? renderWell('result', resultText(result)) : resultText(result)}</Well>
          <TruncationCue bytes={result.truncatedBytes} />
        </>
      )}
      <p className="tool-meta">
        {result === undefined ? (
          <span>{running ? 'running…' : NO_RESULT_WORD}</span>
        ) : (
          <>
            {result.isError && <span className="exit-badge">ERROR</span>}
            {dur !== null && <span>{dur}</span>}
            {!result.isError && <span>done</span>}
          </>
        )}
      </p>
    </div>
  );
}

function GenericToolCard({
  use,
  result,
  settled,
  renderWell,
  inPlace,
}: {
  use: ToolUseEvent;
  result?: ToolResultEvent;
  settled: boolean;
  renderWell?: RenderWell;
  inPlace: boolean;
}): ReactNode {
  // In place it starts open, so it stays open (on the same nodes) once its host draws its row again.
  const [expanded, setExpanded] = useState(inPlace);
  const reduced = usePrefersReducedMotion();
  const { running, dur } = useCallClock(use, result, settled);

  // A settled call with no result: no dot hue (the dot's slot stays, empty), no clock.
  const dot = result === undefined ? (running ? 'tool-dot--run' : '') : result.isError ? 'tool-dot--err' : 'tool-dot--ok';
  const summary = use.input.split('\n', 1)[0] ?? '';

  return (
    <div className={inPlace ? 'toolcard toolcard--in-place' : 'toolcard'}>
      {!inPlace && (
        <button
          type="button"
          className={`tool-row ${FOCUS_RING}`}
          aria-expanded={expanded}
          onClick={() => setExpanded((e) => !e)}
        >
          <span className={`tool-dot ${dot}`} aria-hidden="true" />
          {result?.isError && <span className="tool-fail">{TOOL_FAILED_WORD}</span>}
          <span className="tool-name">{use.name}</span>
          <span className="tool-sum">{summary}</span>
          {dur !== null && <span className="tool-dur">{dur}</span>}
          <span className="tool-chev" aria-hidden="true">
            ▸
          </span>
        </button>
      )}
      <AnimatePresence initial={false}>
        {(expanded || inPlace) && (
          <motion.div
            className="tool-body-wrap"
            initial={{ height: 0 }}
            animate={{ height: 'auto' }}
            exit={{ height: 0 }}
            // 0.24s / [0.2,0,0,1] mirror --dur-base / --curve-swift (tokens.css)
            transition={reduced ? { duration: 0 } : { duration: 0.24, ease: [0.2, 0, 0, 1] }}
          >
            <ToolCallBody use={use} result={result} settled={settled} renderWell={renderWell} />
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
