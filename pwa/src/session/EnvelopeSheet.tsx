// The CONTENT of the structured ask surface: an approval, or Claude's own question with its options, its tab strip, its
// `Other` row, its pick-several boxes and its terminal door. The pure helpers that decide whether it may answer live in
// `askLive.ts` (D-5089).
//
// D-6325: this is the ONE renderer of Claude's own question. `askSource` hands it the questions from the hook's envelope
// (`from: 'hook'`) or, once that has aged out, the transcript's copy (`from: 'transcript'`), which carries an option's
// `preview` too; a question the app cannot read says so and offers the terminal (`DialogSheet`'s `ask-unreadable`), and
// the scraped sheet that used to take over is gone. It draws no drawer of its own: `DialogSheet` renders `AskSurface`
// (`AskSurface.tsx`: the Sheet below 900, an inline card at the desk, D-6326) once for every kind of surface, with the
// header and the title worked out there (the wire's `pairing`, D-7184), and this is what goes inside it. The review screen is rendered by `DialogSheet` for every source of copy, so it is not here.
//
// `TerminalCta` is written once, here, and `DialogSheet` imports it for its `ask-unreadable` and `terminal-only` surfaces:
// copy written twice drifts in a way no type catches.
//
// The classes stay `dlg-*`: chat.css grounds them and these are their only consumers. The shape moves, the ground stays.
import { Fragment, useContext } from 'react';
import type { ReactNode } from 'react';
import type { Dialog, DialogTabTarget } from '../../../shared/api';
import { parseAskTabs } from '../../../shared/ask-menu';
import { Button, OptionRow } from '@overlord/ui';
import { AskContainer } from './AskSurface';
// C1's correspondence check (D-5089) is the SERVER's since D-7184 (`server/src/pane/askPairing.ts`): it applies it to
// EVERY question of the envelope, the title only breaking a tie, and this content reads the answer (`view`).
import { chatRow, freeTextSlot, headerTab, optionCopy, tabChips, type AskQuestions, type ShownQuestion } from './askLive';
import {
  AskTabs, ChatRow, FOOT_PLAIN, FOOT_WITH_OTHER, MultiPick, OptionPreview, OtherQuestions, OwnWords,
  SEVERAL_ANSWERS, keyed, lit, ownWordsRow, recommendedTag,
  type Picks, type Words,
} from './AskParts';
import { keyTabs, multiKeys, questionKeys, rowKey, type KeyScreen } from './askKeys';
import { subagentAsksLine } from './askWords';
import { answeringOption, busy as busyOf, inFlight, isDenying, type AnswerState } from './answerLifecycle';
import { useAskKeys, type AskEngagement } from './useAskKeys';
import './chat.css';

/** The way out of a question this app cannot answer: open the terminal, or "Not now". "Not now" is the SHEET's only: the inline card
 *  drops it through `AskContainer` (it covers nothing, so it has nothing to put off), and "Open terminal to answer" stays.
 *
 *  THREE CALL SITES, and none is a near-copy: this content's own dead end (a question that does not match the pane yet,
 *  an approval it cannot send), and `DialogSheet`'s `ask-unreadable` and `terminal-only` surfaces. "Open terminal to
 *  answer" and "Not now" are copy, and copy written three times drifts in a way no type catches. The handlers stay the
 *  callers': this content gates the whole of its handler on a send in flight (see `openTerminal` below), while the
 *  controller's two surfaces hide the sheet and go, and those are different things on purpose. */
export function TerminalCta({ onOpen, onLater }: { onOpen: () => void; onLater: () => void }): ReactNode {
  // D-6326: the inline card covers nothing, so it has nothing to put off: "Not now" is the sheet's dismissal alone.
  const inline = useContext(AskContainer) === 'inline';
  return (
    <div className="dlg-actions">
      <Button variant="primary" onClick={onOpen}>
        Open terminal to answer
      </Button>
      {!inline && (
        <button type="button" className="dlg-later" onClick={onLater}>
          Not now
        </button>
      )}
    </div>
  );
}

/**
 * The structured ask's own content, in the container `DialogSheet` draws.
 *
 * Dismissal: `open` and `onClose` are the controller's own, the same slot and the same machinery as every other surface
 * (`DialogSheet`'s `dismissedKey`): a scrim tap, Esc, or swipe only hides the container, refused while a send is in
 * flight, and never touches the store: the header badge and fleet card keep signalling regardless.
 *
 * Fail-visible: `onSelectOption` IS the controller's `answer()`, passed down verbatim, so a tap here walks the live pane
 * exactly as every other surface's option tap does, and that walk needs `dialog` (it re-parses the PANE, which the
 * envelope has none of its own). `dialog` can be non-null and still describe a DIFFERENT question than this one, so
 * `canAnswer` below is a real correspondence check (the server's `questionCorresponds`, read as the pairing's `live`
 * since D-7184, for questions, a Yes-first check for an approval), not a bare null check. Numbered options and Allow (the same call at index 1) are tappable only when `dialog`
 * is non-null, parsed, AND describes the same thing; otherwise they render visibly disabled behind the "Open terminal to
 * answer"/"Not now" CTA. Deny has no such dependency: Escape has no option index to walk to, so the controller sends
 * `api.interrupt` for it (the same call SessionScreen's stop button makes), and it stays enabled regardless of `dialog`.
 */
export function EnvelopeSheet({
  ask,
  view,
  from = 'hook',
  dialog,
  life,
  gap,
  words,
  picks,
  open,
  onClose,
  onSelectOption,
  onDeny,
  onOpenTerminal,
  picksHeld = false,
  onTab,
  engagement,
}: {
  /** What `askSource` says to show: a permission request, or Claude's own questions (D-6325). */
  ask: { approval: { tool: string; summary: string; thread?: 'subagent' } } | AskQuestions;
  /** Which of the questions is showing: the wire's pairing as the controller read it (D-7184, `askLive.ts#pairingFor`),
   *  or its constant unplaced view with no dialog (D-7213), worked out by the controller because the container's header
   *  reads it too; null for an approval. The controller never hands an unpaired question here: that is the terminal
   *  door. */
  view: ShownQuestion | null;
  /** Where the questions came from: the hook's envelope, or the transcript's copy once that has aged out. Only the
   *  wrapper's `data-source` says which; the surface is the same. */
  from?: 'hook' | 'transcript';
  /** The pane's menu, which `answer()` needs to have anything to send against.
   *  null means the question showed up with no matching live pane menu yet
   *  (or it moved on) — read-only until one appears. */
  dialog: Dialog | null;
  /** The controller's answer lifecycle (`answerLifecycle.ts`, D-7183), the one record of what is in flight: an option's
   *  answer (shared so every numbered-option tap disables the same rows), Deny's interrupt, an own-words send, a
   *  multiSelect commit and a tab move. This content keeps no in-flight flag of its own. */
  life: AnswerState;
  /** The connection is not live (`DialogSheet`'s gap, D-6325): every control that sends is disabled. A flag of its own, not
   *  part of `busy`, which also refuses the dismissal and the way to the terminal; the Other field stays as it is. */
  gap: boolean;
  /** D-5090: the own-words text and its call. Held by the PARENT, never here, so an `ask_cleared` mid-call hands the
   *  same text and call to whichever surface the source now chooses (the transcript's copy, or the unreadable one). */
  words: Words;
  /** D-5091: a multiSelect question's set and its commit, held by the PARENT for the same reason as `words`. */
  picks: Picks;
  open: boolean;
  /** Hide the container: the controller's `close`, which refuses while any send is in flight. */
  onClose: () => void;
  onSelectOption: (optionIndex: number) => void;
  /** Decline an approval: the controller's `deny` (`api.interrupt`'s literal Escape). */
  onDeny: () => void;
  onOpenTerminal?: () => void;
  /** The boxes were changed here and not committed, so a tab move waits (`picksUncommitted`). */
  picksHeld?: boolean;
  /** Move the pane to another tab: `prev`/`next`, `submit`, or question tab k with `from` the tab showing (1-based). */
  onTab?: (to: DialogTabTarget, from?: number) => void;
  /** The ask's one keyboard engagement (R64), held by the controller and shared with its own keys (the review's, a menu's),
   *  so the keys stay engaged from this question to the review and back. Absent, the inline focus rule never moves focus. */
  engagement?: AskEngagement;
}): ReactNode {
  // Every send disables the same buttons and gates the dismissal: an option's answer, Deny (held by the controller, which
  // sends it), an own-words send and a multiSelect commit, and a tab move. The open sheet is the only honest record that
  // a tap is still landing.
  // Each partial lock below names the sends it leaves out (a row's own send does not lock that row's own controls).
  const busy = busyOf(life);
  const answering = answeringOption(life);
  const denying = isDenying(life);
  // D-5089: WHICH question, before anything about it. The hook writes every question of an ask at once and keeps the
  // envelope until the tool call ends, while the pane paints one question at a time and then the review screen. So
  // the sheet answers the question the PANE is painting (the pairing's `live`, D-7184, the server's rule: labels first,
  // a unique correspondence winning
  // on its own, the title breaking only a tie), not `questions[0]`. The review is told first (`askSource`, D-6325:
  // `DialogSheet` renders it and this sheet never sees it), because a question whose labels happen to read like its
  // two rows must never be taken for it. `shown` is what the sheet displays: the live question, else the one the pane's
  // title names (a multiSelect question, which labels cannot reach), else question 1 — displayed read-only, never
  // answered.
  const questions = 'approval' in ask ? null : ask;
  const { live, named, shown, placed } = view ?? { live: null, named: null, shown: 0, placed: null };
  // A question the envelope carries NO OPTIONS for: `options: []`. Hoisted out
  // of `canAnswer` because two things read it and they must not drift — the
  // gate below, and the copy that explains an ungated sheet. It is a property
  // of the ENVELOPE and fixed for that envelope's whole life: no pane update,
  // no reparse, nothing the user can wait for will ever add options to it.
  //
  // What it is NOT is proof that the TUI is asking for prose. This used to be
  // named and commented as "free text — the TUI's own 'chat about this' shape
  // at the envelope level", and the pane disproves that: `Chat about this`
  // arrives as an OPTION LABEL in a populated list (`shared/ask-menu.ts`'s
  // `CHAT_ABOUT_ROW_RE`). `options: []` says only that this envelope lists nothing
  // to tap; the user-facing copy below therefore states that, and stops short
  // of telling the operator what the terminal wants from them. D-5089: of the
  // question SHOWN, which is the one the copy is about.
  const noOptions = questions !== null && questions.questions[shown]!.options.length === 0;
  // A multi-select question, by the envelope's own JSON, that the pane's title names. No single tap answers one:
  // `answerDialog` walks the cursor and presses Enter, and on Claude Code 2.1.280 and later Enter on a multi-select
  // row TICKS that box and submits nothing (measured on real captures). D-5091: where the pane carries `Dialog.multi`,
  // `liveQuestion` takes it as a candidate through its boxes, and the sheet answers it with boxes (`MultiPick`). A
  // pane without it (the 2.1.222 shape) is never a candidate, so the question can only be NAMED, and the copy then
  // says what it is rather than that it cannot be matched.
  // `=== true` because a hook payload that omitted the field must not read as multi-select either way.
  const severalAnswers = questions !== null && named !== null && live === null
    && questions.questions[named]!.multiSelect === true;
  // C1: a real correspondence check, not a null check — see fix round 3 in
  // the file header and `questionCorresponds` (the server's, `pane/askPairing.ts`, read as the pairing since D-7184).
  // Approval and questions
  // use different rules because they answer differently: Allow always types
  // index 1, so the one thing that has to be true is that index 1 on the
  // pane reads like "Yes" (the file's longstanding assumption, now asserted
  // rather than trusted); a question can have any number of options, so
  // every one of them has to line up by position — which `liveQuestion` checks
  // for every question of the envelope (D-5089).
  // Task 7: a question the envelope gives no options for (`options: []`) has
  // nothing to correspond BY — `questionCorresponds`'s `every` over an empty
  // array is vacuously true, which would read as "answerable" the moment ANY
  // parsed dialog happened to be live. `liveQuestion` never offers one as a
  // candidate, so it is never live, and the only honest state is the same
  // fail-visible terminal CTA an unmatched dialog renders below.
  const canAnswer =
    'approval' in ask
      ? dialog !== null && dialog.parsed && /^yes/i.test(dialog.options[0]?.label ?? '')
      : live !== null;

  // The fail-visible CTA (I-critical #2): the same markup as the controller's `ask-unreadable` and `terminal-only`
  // surfaces (`TerminalCta`), so a question this content cannot answer reads as "the same kind of dead end", not a new
  // one. Both buttons route through `onClose`, which refuses while a send is in flight: Deny CAN be in flight with
  // `dialog` still null, and hopping to the terminal mid-Deny would be a second action landing on top of an unresolved
  // first one.
  //
  // Fix round 2: `onClose()` alone only refuses to HIDE while busy — it does not, and must not, stop `onOpenTerminal?.()`
  // from firing right after it, since a handler that calls both runs the second statement UNCONDITIONALLY regardless of
  // what the first decided. That let a busy Deny navigate to the terminal anyway. `openTerminal` below gates the WHOLE
  // handler on `busy` itself, once, so both the hide and the navigation are refused together.
  const openTerminal = (): void => {
    if (busy) return;
    onClose();
    onOpenTerminal?.();
  };
  const terminalCta = !canAnswer && (
    <TerminalCta onOpen={openTerminal} onLater={onClose} />
  );

  // D-5090/D-5091: the live question's free-text row, Chat row and boxes, read only while it IS the live menu.
  const pane = questions !== null && live !== null && dialog !== null ? dialog : null;
  const shownOptions = questions === null ? 0 : questions.questions[shown]!.options.length;
  const slot = pane !== null ? freeTextSlot(pane, shownOptions) : { kind: 'none' as const };
  const chat = pane !== null ? chatRow(pane) : undefined;
  const boxes = pane?.multi;
  // Decisions `ask-sheet-keyboard-model` and `ask-tab-strip`: the pane's tab row, where the sheet is on it (the
  // question it is showing by the pane), and the keys over the screen showing. Worked out before any branch returns,
  // since the hook runs on every render. Nothing is keyed while the sheet cannot answer what it shows.
  const tabRow = questions !== null && dialog !== null ? parseAskTabs(dialog.raw) : null;
  // Where the sheet is on that row. The hook's questions are the ask's own, so the question's place among them IS its tab.
  // The transcript's copy is one question, whose place in the copy is always 0: its tab is found by its header on the row
  // (`headerTab`, a position fact), or is unknown (null) and the server decides, so ← is never dead on tab 2 or later.
  const keyPlace = questions === null || from === 'hook' ? placed : headerTab(tabRow?.tabs ?? [], questions.questions[shown]!.header);
  const tabs = keyTabs(tabRow?.tabs.length ?? null, keyPlace, false, picksHeld);
  const keyScreen: KeyScreen | null = pane === null ? null
    : boxes !== undefined ? multiKeys(boxes.options.map((o) => o.index), tabs)
      : questionKeys(
        Array.from({ length: shownOptions }, (_, k) => k + 1),
        ownWordsRow(slot, words.text, words.call),
        chat?.index ?? null,
        tabs,
      );
  const cursor = dialog === null ? null : dialog.multi !== undefined ? dialog.multi.cursor : dialog.selectedIndex;
  const keys = useAskKeys({
    screenId: dialog === null ? null : `${dialog.id}:${shown}`,
    screen: keyScreen,
    start: typeof cursor === 'number' ? rowKey(cursor) : cursor === 'commit' ? 'commit' : null,
    open,
    onAnswer: onSelectOption,
    onToggle: picks.onToggle,
    onTab: (to) => onTab?.(to),
    // The free-text row's digit chooses `Other` (D-6325, R5): the field opens under it.
    onWords: () => words.onOpen(questions === null ? '' : questions.questions[shown]!.question),
    engagement,
  });
  // D-6325, R3: the chips carry Claude's own headers, the pane's tab row only the count and the marks; no strip unless
  // the pane paints one tab per question (a transcript copy of one question therefore draws one only on a one-tab row).
  const chips = questions === null ? null : tabChips(questions.questions, tabRow?.tabs ?? null);
  const strip = chips !== null && onTab !== undefined && (
    <AskTabs
      tabs={chips}
      active={placed}
      onReview={false}
      held={picksHeld}
      busy={busy || gap}
      onGo={(to) => onTab(to, placed === null ? undefined : placed + 1)}
    />
  );

  if ('approval' in ask) {
    const { summary, tool, thread } = ask.approval;
    const allowing = answering === 1;
    return (
      <div data-source="hook" className="ask-envelope">
        {thread === 'subagent' && <p className="dlg-copy" data-asker="subagent">{subagentAsksLine(tool)}</p>}
        <p className="dlg-copy">{summary}</p>
        {!canAnswer && (
          <p className="dlg-copy">
            This can't be matched to what's on the terminal yet — Allow can't be sent until it does.
          </p>
        )}
        <div className="dlg-actions">
          <Button
            variant="primary"
            // A flex box drops the marker's leading space (`Allowanswering…`); the gap keeps the two apart.
            className="gap-2"
            disabled={!canAnswer || busy || gap}
            aria-busy={allowing || undefined}
            onClick={() => onSelectOption(1)}
          >
            Allow
            {allowing && <span className="opt-wait"> answering…</span>}
          </Button>
          <button
            type="button"
            className="dlg-later"
            disabled={busy || gap}
            aria-busy={denying || undefined}
            onClick={onDeny}
          >
            Deny
            {denying && <span className="opt-wait"> answering…</span>}
          </button>
        </div>
        {terminalCta}
      </div>
    );
  }

  // The question the pane is painting is the tappable one (I3, as D-5089 left it). The digit space `answerDialog`
  // walks is one live menu's worth of options at a time, so a question is wired only while it IS the live menu:
  // envelope option k is pane row k + 1, head-anchored, because `questionCorresponds` matched them by position. The
  // others are listed read-only (`OtherQuestions`), shown, never silently dropped, and never wired to a send this
  // sheet has no way to route safely; each becomes tappable when the pane paints it.
  const q = ask.questions[shown]!; // `askSource` proves question 1 exists (a usable envelope, or an aligned copy)
  // D-5090: the live question's free-text row, at n + 1 under its n options, and the pane's `Chat about this` row (`slot`
  // and `chat`, above), read only while the question IS the live menu: an unmatched one is answered in the terminal
  // (the CTA above says so). D-5091: its boxes (`boxes`) take the option rows' place when it is a multiSelect question
  // the pane carries as `Dialog.multi`; such a question has no own-words region here (its free text is the terminal's
  // in v1) and no Chat row (`Dialog.multi` carries none).

  return (
    <div data-source={from} className="ask-envelope" ref={keys.root}>
      {strip}
      {/* Three different dead ends, and the copy must not confuse them. An
          unmatched question is TRANSIENT — the pane can catch up, and then
          the rows below become tappable — so "wait" is honest advice. An
          option-less envelope is not: `options: []` is fixed for the life
          of the envelope, there are no rows to become tappable, and nothing
          the user waits for can change that. Telling them to wait would be
          a claim the state cannot support (and an unbounded wait). A
          multiSelect question the pane's title names is neither: the sheet
          knows exactly which question is up, and that one tap cannot answer
          it (D-5089, until D-5091's boxes).

          What the option-less sentence must NOT do is guess what the
          terminal wants instead. It used to say "this one wants an answer
          in your own words" — an inference from `options: []` that the pane
          itself disproves (the TUI's free-text escape hatch arrives as an
          option LABEL, in a populated list), and one that would send the
          operator to type prose at a menu. It now says only what is known:
          this envelope lists nothing to tap, and the pane is where the
          answer goes. */}
      {!canAnswer && (
        <p className="dlg-copy">
          {noOptions
            ? 'This question has no options to choose from. Answer it in the terminal.'
            : severalAnswers
              ? SEVERAL_ANSWERS
              : "This can't be matched to what's on the terminal yet — answer it there, or wait for it to catch up."}
        </p>
      )}
      {/* A multiSelect question is never answered by one tap: answerDialog
          walks to ONE option index and presses Enter, and Enter on a
          multi-select row ticks it. D-5091 answers it with boxes where the
          pane carries `Dialog.multi`: the WHOLE set at once, through the
          digits `/dialog/multi` sends (`MultiPick`). Otherwise it renders the
          same plain rows as a single-select one, never tappable, and two
          gates keep it that way, either alone enough: `questionCorresponds`
          takes a multiSelect question only through `Dialog.multi` (the
          envelope's own flag against the pane's), and `parseDialog` answers
          { parsed: false } for a multi-select, by its footer on older builds
          and by the checkboxes on its rows on 2.1.280, and an unparsed
          dialog without `multi` never corresponds. */}
      {pane !== null && boxes !== undefined ? (
        <MultiPick
          multi={boxes}
          dialogId={pane.id}
          copy={q.options}
          picks={picks}
          locked={busyOf(life, ['multi', 'deny'])}
          gap={gap}
          keys={keys}
        />
      ) : (
        <>
          <div className="opts">
            {q.options.map((o, oi) => {
              const idx = oi + 1;
              const waiting = answering === idx;
              // The keyboard's highlight wears the cursor, as on the pane (decision `ask-sheet-keyboard-model`); a
              // question the sheet cannot answer shows none.
              const selected = keyScreen !== null && lit(keys, idx);
              // `(Recommended)` leaves the label for a tag after it (D-6325); the answer still goes by the printed index.
              const { label, recommended } = optionCopy(o.label);
              return (
                // The preview is keyed by its question's text, so a new question opens its own previews instead of
                // inheriting the last one's folded state.
                <Fragment key={`${shown}:${oi}`}>
                  <OptionRow
                    {...(keyScreen === null ? {} : keyed(keys, idx))}
                    selected={selected}
                    glyph={keyScreen === null ? undefined : selected ? '❯' : ''}
                    enter={!waiting && selected ? '↵' : undefined}
                    index={idx}
                    label={label}
                    tag={recommendedTag(recommended)}
                    sublabel={o.description}
                    disabled={!canAnswer || gap || busyOf(life, ['deny'])}
                    busy={waiting}
                    onClick={() => onSelectOption(idx)}
                    marker={waiting ? <span className="opt-wait">answering…</span> : undefined}
                  />
                  {/* A transcript option's worked example, folded under its row and open on the highlighted one. */}
                  {o.preview && <OptionPreview key={q.question} text={o.preview} defaultOpen={selected} />}
                </Fragment>
              );
            })}
            {/* `Other`, through the pane's free-text row (D-5090, D-6325): the last row of the list, the field and Send
                under it once chosen. A send under way stays on screen even if the pane stops matching mid-call. */}
            {(pane !== null || inFlight(life).has('text')) && (
              <OwnWords
                slot={slot}
                chat={chat !== undefined}
                words={words}
                question={q.question}
                locked={busyOf(life, ['text', 'deny'])}
                gap={gap}
                keys={keyScreen === null ? undefined : keys}
              />
            )}
          </div>
          {chat && (
            <ChatRow
              row={chat}
              answering={answering}
              disabled={busy || gap}
              onAnswer={onSelectOption}
              keys={keyScreen === null ? undefined : keys}
            />
          )}
        </>
      )}
      {terminalCta}
      <OtherQuestions questions={ask.questions} shown={shown} />
      {/* The foot line says what a tap does, and names Other only where the row is offered (a pick-several question
          says in its own line how to add an answer). Nothing is said under a question the sheet cannot answer. */}
      {canAnswer && (
        <p className="sheet-foot">
          {boxes === undefined && ownWordsRow(slot, words.text, words.call) !== null ? FOOT_WITH_OTHER : FOOT_PLAIN}
        </p>
      )}
    </div>
  );
}
