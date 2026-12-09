// The Settings screen's Stall watch section (stall watch settings, design 2026-10-05 §13; programme
// stall-watch-settings W2 Task 3). What the watch does now, the next step up its ladder, the level and quiet-time
// controls, and the notice counts, over the Settings frame's one read of GET /api/coord/stall-watch (`useStallWatchView`, made in
// `settings/SettingsDataProvider.tsx` and handed in as `poll` since settings Task R2b1, D-5504, so the index's status
// line and this section never read it twice).
//
// Four rules this file keeps, each pinned in settings-screen.test.tsx:
//   * NOT AVAILABLE WINS. A 501 not-configured, or the 404 not-found an older server answers, replaces the whole
//     body, even over a view that landed before (older-server-404-reads-not-configured (D-4035)): after a rollback
//     to a build without the route, an old choice with its radio checked must not stay on screen.
//   * THE SERVER'S ANSWER IS WHAT IS SHOWN. The checked radio and the selected quiet time come from the reply,
//     never from the tap. A write settles its reply; a refused or unreadable write re-reads.
//   * THE SERVER DECIDES THE CONFIRM (server-decides-the-confirm (D-4033)). A write goes out with only the field
//     moved and no key. A 409 confirm-required opens the sheet from the effect the server measured, and Set sends
//     the same body again with the server's key, so a key the server no longer matches opens a fresh sheet. The
//     sheet says, stage by stage, what the write turns on and what stops (confirm-on-stage-diff (D-4034)).
//   * NO LADDER HERE. The section spells no level id and keeps no ladder column: the Now and Next blocks, the files'
//     reading and every write's effect come from the wire, and every word is an L0 STALL_* constant (apart from
//     the shared `UNCONFIRMED_TEXT` (§13 step 3)), filled by `fillStallText`; a marker's name is the switchboard's
//     constant (D-8339). There is no viewport, pointer or user-agent branch.
//
// The controls are `@overlord/ui`'s. The skin this section first wrote by hand (`.settings-fieldset`, `.settings-legend`,
// `.settings-option` and its sentence, `.route-select`) left fleet.css with the design system, and every declaration
// of it was layout: the level rows are `Radio`, both sets wear `RADIO_FIELDSET` and `RADIO_LEGEND` (the one fieldset
// and legend shape the radio sets and this quiet-time set always shared — the theme picker's arrangement, rows and
// all), the chooser is `Select`, and the confirm is `QuickConfirm`, whose `consequence` takes the list of lines the
// sheet says. The counts heading wears the legend register too, as it did.
import { useId, useState } from 'react';
import type { ReactNode } from 'react';
import {
  STALL_BUSY_GATE_OFF_TEXT, STALL_BUSY_GATE_TEXT, STALL_CONFIRM_TEXT, STALL_FALLBACK_TEXT, STALL_FILES_EXCEED_TEXT,
  STALL_FOLLOW_LABEL, STALL_HAZARD_TEXT, STALL_HELD_DOES, STALL_HELD_REASON, STALL_HELD_REMEDY, STALL_HELD_TEXT,
  STALL_LEVELS, STALL_LEVEL_TEXT,
  STALL_NEXT_TEXT, STALL_NOTICE_TEXT, STALL_NOT_AVAILABLE_TEXT, STALL_RUNLESS_FOOTNOTE,
  STALL_SECTION_TEXT, STALL_SOURCE_TEXT, STALL_STAGES, STALL_STAGE_TEXT, STALL_STORED_TEXT,
  type StallConfirmRequired, type StallHeld, type StallLevel, type StallLevelChoice, type StallNoticeCount,
  type StallStage, type StallWatchEffective, type StallWatchRequest, type StallWatchView, type StallWriteEffect,
} from '../../../shared/api';
import { stallDurationText } from '../../../shared/stall-watch';
import { MAIL_GATE_STRICT_MARKER, STALL_WATCH_DISABLED_MARKER } from '../../../shared/switches';
import {
  QuickConfirm, RADIO_FIELDSET, RADIO_LEGEND, Radio, Section, Select, Skeleton,
} from '@overlord/ui';
import { stallWriteRefusal, type StallWatchPoll } from '../fleet/useStallWatchView';
import { asStallWatchView } from '../fleet/stallWatchRead';
import { api } from '../lib/api';
import {
  ResultLine, SETTINGS_AMBER_NOTE, SETTINGS_CARDS, SETTINGS_NOW_CLASS, STALL_LEVEL_NOTE, STALL_WORDS, UNCONFIRMED_TEXT,
  focusLeaves, optionNote, setLead, stallQuietBoundsText, useResultLine,
} from '../fleet/settingsText';

/** Fill each `{name}` slot of an L0 text from `slots`. A slot it was not given stays as written; a value is
 *  inserted literally (a replacer function, so a `$` in a server's detail is never a replacement pattern). */
export function fillStallText(text: string, slots: Readonly<Record<string, string>>): string {
  return text.replace(/\{(\w+)\}/g, (whole, key: string) => (Object.hasOwn(slots, key) ? (slots[key] ?? whole) : whole));
}

/** A span in hours and minutes, "30 min", "2 h", "1 h 30 min": every duration the section shows comes off the
 *  wire (the quiet bounds, step and built-in, the counts window) and is written by L0's one formatter,
 *  `stallDurationText` (`shared/stall-watch.ts`), which the server's feed body uses too. The name stays for the
 *  section's callers and its tests. */
export const quietText: (ms: number) => string = stallDurationText;

/** One option of the quiet-time select: `default` (the built-in) or a value in milliseconds. */
export interface StallQuietChoice { value: number | 'default'; label: string }

/** "Built-in (<builtInMs>)", then every `stepMs` step from `minMs` to `maxMs` except the one equal to `builtInMs`,
 *  so the built-in value appears once in this list. Every number is the reply's own (`useStallWatchView`'s guard
 *  bounds the list's length). The list omits the built-in step on purpose; the section shows a pinned built-in
 *  number back as its own option at that step's place (`pinned-built-in-value-is-its-own-option` (D-4044)). */
export function quietChoices(view: StallWatchView): StallQuietChoice[] {
  const { builtInMs, minMs, maxMs, stepMs } = view.quiet;
  const choices: StallQuietChoice[] = [
    { value: 'default', label: fillStallText(STALL_SECTION_TEXT.builtInOption, { value: quietText(builtInMs) }) },
  ];
  for (let ms = minMs; ms <= maxMs; ms += stepMs) {
    if (ms !== builtInMs) choices.push({ value: ms, label: quietText(ms) });
  }
  return choices;
}

/** How a Now line is drawn: the level heading, an ordinary note, or an amber one (a hold, a hazard, a stored or
 *  applied choice that is not what it seems). */
export type StallNowTone = 'head' | 'note' | 'warn';
export interface StallNowLine { text: string; tone: StallNowTone }

const HELD_FLAGS = Object.keys(STALL_HELD_TEXT) as Array<keyof StallHeld>;

/** D-8339: the held flags an override marker sets, and that marker's switchboard name. The wire says which flag holds
 *  the watch; the flag says which marker, one to one (`stallBoxHeld`: `watchOff` is the kill switch, `gateStrict` the
 *  strict gate), so the wire carries no file name. Mail off and the wave-2 hold name none: mail off has its own card
 *  sentence, and the wave-2 hold is the strict gate's, whose line already names it. */
export const STALL_HELD_MARKER: Readonly<Partial<Record<keyof StallHeld, string>>> = {
  watchOff: STALL_WATCH_DISABLED_MARKER,
  gateStrict: MAIL_GATE_STRICT_MARKER,
};

/** A held flag's line, its marker named where it has one. */
export function stallHeldLine(flag: keyof StallHeld): string {
  const marker = STALL_HELD_MARKER[flag];
  return marker === undefined ? STALL_HELD_TEXT[flag] : fillStallText(STALL_HELD_TEXT[flag], { marker });
}

/** A held flag's lines (D-8339): the held line (amber); then, for a marker's hold, what the override does where the
 *  card says it, and how to lift it at a terminal. Words only: both markers are emergency overrides with no control. */
function heldLines(flag: keyof StallHeld): StallNowLine[] {
  const lines: StallNowLine[] = [{ text: stallHeldLine(flag), tone: 'warn' }];
  const marker = STALL_HELD_MARKER[flag];
  if (marker === undefined) return lines;
  const does = (STALL_HELD_DOES as Readonly<Partial<Record<keyof StallHeld, string>>>)[flag];
  if (does !== undefined) lines.push({ text: does, tone: 'note' });
  lines.push({ text: fillStallText(STALL_HELD_REMEDY, { marker }), tone: 'note' });
  return lines;
}

const levelLabel = (level: StallLevel | 'custom'): string =>
  level === 'custom' ? STALL_SECTION_TEXT.custom : STALL_LEVEL_TEXT[level].label;

/** The source line. A held source names the CHOSEN level and why the fleet box holds it; a held reading over a
 *  choice that is not a level is not a reply the server builds, and draws no source line rather than a guess. */
function sourceLine(effective: Extract<StallWatchEffective, { measured: true }>,
  chosen: StallWatchView['chosen']['level']): string | null {
  if (effective.source !== 'held') return STALL_SOURCE_TEXT[effective.source];
  if (chosen === 'follow' || chosen === 'unreadable') return null;
  const reason = effective.held.watchOff ? STALL_HELD_REASON.watchOff : STALL_HELD_REASON.gateStrict;
  return fillStallText(STALL_SOURCE_TEXT.held, { label: STALL_LEVEL_TEXT[chosen].label, reason });
}

/** Exactly one line whenever the stored row does not apply whole, and none when it does. */
function storedLine(chosen: StallWatchView['chosen']): string | null {
  if (chosen.stored === 'absent') return STALL_STORED_TEXT.absent;
  if (chosen.stored === 'unreadable') return STALL_STORED_TEXT.unreadable;
  const level = chosen.level === 'unreadable';
  const quiet = chosen.quietMs === 'unreadable';
  if (level && quiet) return STALL_STORED_TEXT.both;
  if (level) return STALL_STORED_TEXT.level;
  return quiet ? STALL_STORED_TEXT.quiet : null;
}

/**
 * The Now block, top to bottom (§13): the effective level and its `does` text (or Custom and the stages that are
 * on, or Unknown, never Off); the busy gate; the source; one line per held flag, a marker's followed by its remedy
 * (D-8339); the hazard line; the files-exceed
 * line; the stored-choice line; the fallback line. Every condition reads a wire fact, so no level id is spelled.
 *
 * The busy-gate-off note names one cause only: a level read from the fleet box's files that runs without the gate.
 * Under a chosen level the ladder sets the gate, and while mail is off the gate reads off for that reason, which the
 * mail-off held line gives instead.
 */
export function stallNowLines(view: StallWatchView): StallNowLine[] {
  const { effective, chosen } = view;
  const lines: StallNowLine[] = [];
  const push = (text: string, tone: StallNowTone): void => { lines.push({ text, tone }); };
  if (!effective.measured) {
    push(STALL_SECTION_TEXT.unknown, 'head');
  } else {
    const { stages, held, level } = effective;
    push(levelLabel(level), 'head');
    if (level === 'custom') {
      const on = STALL_STAGES.filter((s) => stages[s]).map((s) => STALL_STAGE_TEXT[s].name);
      if (on.length > 0) push(on.join(', '), 'note');
    } else {
      push(STALL_LEVEL_TEXT[level].does, 'note');
    }
    if (stages.busyGate) {
      push(stages.busyDelivery ? STALL_BUSY_GATE_TEXT.holds : `${STALL_BUSY_GATE_TEXT.holds} ${STALL_BUSY_GATE_TEXT.logs}`, 'note');
    } else if (effective.source === 'files' && stages.runs && level !== 'custom' && !held.mailOff) {
      push(STALL_BUSY_GATE_OFF_TEXT, 'note');
    }
    const source = sourceLine(effective, chosen.level);
    if (source !== null) push(source, 'note');
    for (const flag of HELD_FLAGS) if (held[flag]) lines.push(...heldLines(flag));
    if (stages.alerts && stages.wave2 && !stages.busyDelivery && !held.mailOff) push(STALL_HAZARD_TEXT, 'warn');
    if (effective.filesExceed === true) push(STALL_FILES_EXCEED_TEXT, 'warn');
  }
  const stored = storedLine(chosen);
  if (stored !== null) push(stored, 'warn');
  if (view.fallback !== null) push(fillStallText(STALL_FALLBACK_TEXT, { reason: view.fallback.reason }), 'warn');
  return lines;
}

/** The Next step block, or null when there is none to show: an unmeasured reading, a `next` not stated, and
 *  `none` all draw nothing. `waitsOn` is the gate of each listed stage; the busy gate has none, and the server
 *  never lists it. */
export function stallNextLines(effective: StallWatchEffective): { lead: string; waitsOn: string[] } | null {
  if (!effective.measured || effective.next === undefined || effective.next.kind === 'none') return null;
  if (effective.next.kind === 'top') return { lead: STALL_NEXT_TEXT.top, waitsOn: [] };
  const waitsOn = effective.next.waitsOn
    .map((s) => STALL_STAGE_TEXT[s].gate)
    .filter((gate): gate is NonNullable<typeof gate> => gate !== null);
  return { lead: `${STALL_NEXT_TEXT.lead} ${STALL_LEVEL_TEXT[effective.next.level].label}.`, waitsOn };
}

/** One counts row: "<label> — <sent> sent · <shadow> shadow". */
export function stallCountLine(count: StallNoticeCount): string {
  const sent = fillStallText(STALL_SECTION_TEXT.sent, { count: String(count.sent) });
  const shadow = fillStallText(STALL_SECTION_TEXT.shadow, { count: String(count.shadow) });
  return `${STALL_NOTICE_TEXT[count.row]} — ${sent} · ${shadow}`;
}

/** The sheet's title, from the request the section sent: a level, Follow, or a quiet time (the built-in by its
 *  value and the word built-in). */
export function stallConfirmTitle(request: StallWatchRequest, builtInMs: number): string {
  const { level, quietMs } = request;
  if (level === 'follow') return fillStallText(STALL_CONFIRM_TEXT.followTitle, { label: STALL_FOLLOW_LABEL });
  if (level !== undefined) return fillStallText(STALL_CONFIRM_TEXT.title, { label: STALL_LEVEL_TEXT[level].label });
  const value = typeof quietMs === 'number'
    ? quietText(quietMs)
    : fillStallText(STALL_SECTION_TEXT.builtIn, { value: quietText(builtInMs) });
  return fillStallText(STALL_CONFIRM_TEXT.quietTitle, { value });
}

/** The stages that make a recorded notice due when they turn on: checks, reports and pushes, the further checks.
 *  Busy delivery makes only held mail due, and the busy gate nothing. */
const NOTICE_STAGES: readonly StallStage[] = ['checks', 'alerts', 'wave2'];

/**
 * The sheet's lines, from the effect the server measured at the write (§13), in this order: the target level's
 * `does` (none for Follow); a line per stage turning on; a `stops` line per stage turning off, and the further
 * checks' when the write leaves them from either reading; the held line; what falls due; the quiet-time lines; the
 * files-exceed line. No rank is involved: every choice reads a stage's own before and after.
 *
 * A stage turning on only in the unheld reading (held by the kill switch or the strict gate) takes its turn-on
 * line, never `backOn`, and makes nothing due until the hold lifts; the held line covers it. Under `mailOff` every
 * due and quiet line takes its mail-off variant, except `quietRecorded`, `quietOff` and the dialog line, which say
 * the same either way.
 */
export function stallConfirmLines(effect: StallWriteEffect, request: StallWatchRequest, builtInMs: number): string[] {
  if (!effect.measured) return [STALL_CONFIRM_TEXT.unknown];
  const { before, after, mailOff } = effect;
  const lines: string[] = [];
  if (request.level !== undefined && request.level !== 'follow') lines.push(STALL_LEVEL_TEXT[request.level].does);
  const turnsOnNow = (s: StallStage): boolean => !before[s] && after[s];
  for (const s of effect.turnsOn) {
    const { name, gate } = STALL_STAGE_TEXT[s];
    if (turnsOnNow(s) && !after.runs) lines.push(fillStallText(STALL_CONFIRM_TEXT.backOn, { name }));
    else if (gate === null) lines.push(fillStallText(STALL_CONFIRM_TEXT.turnsOnFree, { name }));
    else lines.push(fillStallText(STALL_CONFIRM_TEXT.turnsOn, { name, gate }));
  }
  for (const s of effect.turnsOff) lines.push(STALL_STAGE_TEXT[s].stops);
  if (effect.leavesWave2 && !effect.turnsOff.includes('wave2')) lines.push(STALL_STAGE_TEXT.wave2.stops);
  if (effect.heldByBox) lines.push(STALL_CONFIRM_TEXT.heldByBox);

  const on = effect.turnsOn.filter(turnsOnNow);
  const noticeDue = (before.runs && on.some((s) => NOTICE_STAGES.includes(s)))
    || (!before.runs && on.includes('checks'));
  if (noticeDue) {
    if (!mailOff) lines.push(before.runs ? STALL_CONFIRM_TEXT.due : STALL_CONFIRM_TEXT.dueFromOff);
    else lines.push(after.alerts ? STALL_CONFIRM_TEXT.dueMailOff : STALL_CONFIRM_TEXT.dueMailOffHeld);
  }
  if (on.includes('busyDelivery')) lines.push(mailOff ? STALL_CONFIRM_TEXT.dueMailBack : STALL_CONFIRM_TEXT.dueMail);

  if (effect.quietLowered) {
    const slots = { value: quietText(effect.quietMs.after) };
    const repeat = fillStallText(mailOff ? STALL_CONFIRM_TEXT.quietRepeatMailOff : STALL_CONFIRM_TEXT.quietRepeat, slots);
    // Always true for an effect the server built (`quiet-raise-asks-nothing` (D-4037): `quietLowered` means
    // strictly lower); kept for an off-wire shape.
    if (effect.quietMs.after < effect.quietMs.before) {
      if (!after.runs) lines.push(STALL_CONFIRM_TEXT.quietOff);
      else if (!after.checks) lines.push(fillStallText(STALL_CONFIRM_TEXT.quietRecorded, slots));
      else if (after.wave2) {
        lines.push(fillStallText(mailOff ? STALL_CONFIRM_TEXT.quietDueAllMailOff : STALL_CONFIRM_TEXT.quietDueAll, slots));
      } else {
        lines.push(fillStallText(mailOff ? STALL_CONFIRM_TEXT.quietDueMailOff : STALL_CONFIRM_TEXT.quietDue, slots));
      }
    }
    if (after.checks && !after.wave2 && effect.quietMs.after < builtInMs) lines.push(repeat);
    if (after.alerts) lines.push(fillStallText(STALL_CONFIRM_TEXT.quietDialogs, slots));
  }
  if (effect.filesExceed) lines.push(STALL_FILES_EXCEED_TEXT);
  return lines;
}

/** The card (a `Section` with its scope and purpose line, settings Task R2b2): its head, then one of four bodies. Not-configured comes FIRST, before any landed view (§13's one
 *  deliberate difference from the Updates section); "don't know yet" never borrows "nothing there". */
export function StallWatchSection({ poll }: { poll: StallWatchPoll }): ReactNode {
  const { view, failure } = poll;
  const card = SETTINGS_CARDS.automation.stall;
  return (
    <Section level={3} scope={card.scope} title={card.title} purpose={card.purpose}>
      {failure === 'not-configured' ? (
        <p className="settings-note">{STALL_NOT_AVAILABLE_TEXT}</p>
      ) : view !== null ? (
        <StallWatchBody view={view} stale={failure === 'failed'} poll={poll} />
      ) : failure === 'failed' ? (
        <p className="settings-note">{STALL_SECTION_TEXT.unread}</p>
      ) : (
        <Skeleton lines={3} />
      )}
    </Section>
  );
}

/** A write the server answered with 409 confirm-required: the request as the section sent it (no key), and the
 *  server's effect and key. */
interface PendingConfirm { request: StallWatchRequest; confirm: StallConfirmRequired }

const NOW_CLASS: Readonly<Record<StallNowTone, string>> = SETTINGS_NOW_CLASS;
/** The select's value for the built-in, and for a stored value the list does not hold (an unreadable one): an
 *  empty option, drawn blank, so the select never shows a value the server did not answer. A stored NUMBER equal to
 *  the view's built-in is not the built-in: the server reports it as a pinned choice (`chosen`), a `default` write
 *  over it is a real change, and only a NULL follows the built-in. The list omits that step, so the select carries
 *  it as its own option, labelled plain like every step (`quietText`; the quiet line above alone says where the
 *  effective value comes from), at that step's numeric place, and selects that one; "Built-in" stays an unselected
 *  option, so picking it is one change that writes `default`
 *  (`pinned-built-in-value-is-its-own-option` (D-4044); candidate `quiet-select-shows-no-unanswered-value`). */
const QUIET_BUILT_IN = 'default';
const QUIET_NONE = '';

/** The level options, each with its note (D-5503, settings spec §5.4): the new part only, from the PWA's total
 *  `STALL_LEVEL_NOTE`; the default keeps its live "(they say: …)" clause. */
const levelOptions = (view: StallWatchView): Array<{ value: StallLevelChoice; label: string; note: string }> => {
  const { effective } = view;
  const theySay = effective.measured
    ? fillStallText(STALL_SECTION_TEXT.theySay, { level: levelLabel(effective.files) })
    : STALL_SECTION_TEXT.theySayUnknown;
  return [
    { value: 'follow', label: `${STALL_FOLLOW_LABEL} (${theySay})`, note: STALL_WORDS.followNote },
    ...STALL_LEVELS.map((level) => ({ value: level, label: STALL_LEVEL_TEXT[level].label, note: STALL_LEVEL_NOTE[level] })),
  ];
};

/** The one full sentence under the level group (U9's one live explanation): the focused option's while the keyboard
 *  is on the set, else the checked one's; none for the default, whose note already says what it does. */
export function stallFullSentence(checked: StallLevelChoice | 'unreadable', focused: StallLevelChoice | null): string | null {
  const shown = focused ?? checked;
  return shown === 'follow' || shown === 'unreadable' ? null : STALL_LEVEL_TEXT[shown].does;
}

function StallWatchBody({ view, stale, poll }: { view: StallWatchView; stale: boolean; poll: StallWatchPoll }): ReactNode {
  const { reload, settle } = poll;
  const [busy, setBusy] = useState(false);
  const [pending, setPending] = useState<PendingConfirm | null>(null);
  const locked = busy || pending !== null;
  // D-5507 (spec §6.4): a write's answer is a line under the control that asked, the level or the quiet time.
  const levelLine = useResultLine();
  const quietLine = useResultLine();
  const [focused, setFocused] = useState<StallLevelChoice | null>(null);
  const fullId = useId();
  const noteBase = useId();

  // Only the field moved, and `confirm` only as the key the server sent. Every answer is the server's: a reply
  // that reads is settled, a 2xx the guard cannot read was answered and may have landed (UNCONFIRMED_TEXT, the
  // shared "Saved — the answer could not be read" line, then a re-read), a 409 the guard reads opens the sheet, and
  // a refusal carrying one of the route's own codes is said, amber, under the control that asked, with the server's
  // detail, before a re-read (D-5507: a line, a toast only once the section has gone). Any other
  // answer (a gateway's 502, a 500 after the store committed) confirms nothing: STALL_CONFIRM_TEXT.unconfirmed, with
  // its detail (`an-answer-without-a-refusal-code-reads-unconfirmed` (D-4045)). No answer at all (a network failure)
  // is STALL_CONFIRM_TEXT.unanswered (D-4043). Neither says "Saved" or "Nothing was changed"; both re-read.
  const write = (request: StallWatchRequest, confirm?: string): void => {
    setBusy(true);
    // A write disables the fieldset, and a browser then drops the focus without a blur, so the focused option would
    // keep the full sentence after a cancelled confirm or a refusal. The write ends the keyboard's preview: the
    // sentence is the checked level's again.
    setFocused(null);
    const line = request.level !== undefined ? levelLine : quietLine;
    line.clear();
    void api.setStallWatch(confirm === undefined ? request : { ...request, confirm })
      .then(
        (answer) => {
          const reply = answer === 'unreadable' ? null : asStallWatchView(answer);
          if (reply !== null) {
            settle(reply);
            return;
          }
          line.say(UNCONFIRMED_TEXT);
          reload();
        },
        (err: unknown) => {
          const refusal = stallWriteRefusal(err);
          if (refusal.kind === 'confirm') {
            setPending({ request, confirm: refusal.confirm });
            return;
          }
          if (refusal.kind === 'refused') {
            line.say(fillStallText(STALL_CONFIRM_TEXT.refused, { detail: refusal.detail }), 'refusal');
          } else if (refusal.detail === null) line.say(STALL_CONFIRM_TEXT.unanswered);
          else line.say(fillStallText(STALL_CONFIRM_TEXT.unconfirmed, { detail: refusal.detail }));
          reload();
        },
      )
      .finally(() => { setBusy(false); });
  };
  const choose = (request: StallWatchRequest): void => {
    if (!locked) write(request);   // the disabled fieldset stops a finger; this stops a second call
  };

  const now = stallNowLines(view);
  const next = stallNextLines(view.effective);
  const choices = quietChoices(view);
  const stored = view.chosen.quietMs;
  const pinnedBuiltIn = typeof stored === 'number' && stored === view.quiet.builtInMs ? stored : null;
  // The pinned step, shown back (`pinned-built-in-value-is-its-own-option` (D-4044)): between the step below and the
  // step above it, so the options stay in numeric order; the list never holds it, so it is never doubled.
  const shown: StallQuietChoice[] = (() => {
    if (pinnedBuiltIn === null) return choices;
    const above = choices.findIndex((c) => typeof c.value === 'number' && c.value > pinnedBuiltIn);
    const at = above === -1 ? choices.length : above;
    return [...choices.slice(0, at), { value: pinnedBuiltIn, label: quietText(pinnedBuiltIn) }, ...choices.slice(at)];
  })();
  const quietValue = stored === 'default'
    ? QUIET_BUILT_IN
    : pinnedBuiltIn !== null || choices.some((c) => c.value === stored) ? String(stored) : QUIET_NONE;
  const quietNow = fillStallText(
    view.quiet.source === 'chosen' ? STALL_SECTION_TEXT.chosenHere : STALL_SECTION_TEXT.builtIn,
    { value: quietText(view.quiet.effectiveMs) });
  // "Built-in: 2 h · Range: 30 min to 12 h", every value the reply's (spec §5.4).
  const bounds = stallQuietBoundsText(quietText(view.quiet.builtInMs), quietText(view.quiet.minMs), quietText(view.quiet.maxMs));
  const full = stallFullSentence(view.chosen.level, focused);

  return (
    <>
      {stale && <p className={SETTINGS_AMBER_NOTE}>{STALL_SECTION_TEXT.stale}</p>}
      {now.map((line, i) => <p key={i} className={NOW_CLASS[line.tone]}>{line.text}</p>)}
      {next !== null && <p className="settings-catalogue">{next.lead}</p>}
      {next !== null && next.waitsOn.length > 0 && (
        <>
          <p className="settings-note">{STALL_NEXT_TEXT.waitsOn}</p>
          <ul className="settings-note">{next.waitsOn.map((gate) => <li key={gate}>{gate}</li>)}</ul>
        </>
      )}
      {/* A stepped choice with one live explanation (spec §5.4, U9): the lead, each option's note, and the one full
          `does` sentence under the group for the checked option, or the focused one while the keyboard moves. */}
      <fieldset
        className={RADIO_FIELDSET}
        disabled={locked}
        aria-describedby={full !== null ? fullId : undefined}
        onBlur={(e) => { if (focusLeaves(e)) setFocused(null); }}
      >
        <legend className={RADIO_LEGEND}>{STALL_SECTION_TEXT.level}</legend>
        {setLead(STALL_WORDS.levelLead)}
        {levelOptions(view).map(({ value, label, note }) => [
          <Radio
            key={value}
            name="settings-stall-level"
            value={value}
            checked={view.chosen.level === value}
            aria-describedby={`${noteBase}-${value}`}
            onChange={() => choose({ level: value })}
            onFocus={() => setFocused(value)}
          >
            {label}
          </Radio>,
          optionNote(`${noteBase}-${value}`, note),
        ])}
      </fieldset>
      <ResultLine line={levelLine.line} />
      {full !== null && <p id={fullId} className="settings-note" data-stall-full="">{full}</p>}
      <fieldset className={RADIO_FIELDSET} disabled={locked}>
        <legend className={RADIO_LEGEND}>{STALL_SECTION_TEXT.quiet}</legend>
        <p className="settings-note">{STALL_WORDS.quietLine}</p>
        <p className="settings-catalogue">{quietNow}</p>
        <p className="settings-note">{bounds}</p>
        {/* Capped at 320 px by an inline width that carries no colour, so no stylesheet rule is added (plan R1c). */}
        <Select
          aria-label={STALL_SECTION_TEXT.quiet}
          value={quietValue}
          style={{ maxWidth: 320 }}
          onChange={(e) => choose({ quietMs: e.target.value === QUIET_BUILT_IN ? 'default' : Number(e.target.value) })}
        >
          {quietValue === QUIET_NONE && <option value={QUIET_NONE} disabled hidden />}
          {shown.map((c) => <option key={String(c.value)} value={String(c.value)}>{c.label}</option>)}
        </Select>
        <ResultLine line={quietLine.line} />
      </fieldset>
      {view.notices.ok ? (
        <>
          <h4 className={RADIO_LEGEND}>
            {fillStallText(STALL_SECTION_TEXT.counts, { window: quietText(view.notices.windowMs) })}
          </h4>
          <ul className="settings-note">
            {view.notices.counts.map((c) => <li key={c.row}>{stallCountLine(c)}</li>)}
          </ul>
        </>
      ) : (
        <p className="settings-note">{STALL_SECTION_TEXT.countsFailed}</p>
      )}
      <p className="settings-note">{STALL_RUNLESS_FOOTNOTE}</p>
      <QuickConfirm
        open={pending !== null}
        title={pending === null ? '' : stallConfirmTitle(pending.request, view.quiet.builtInMs)}
        consequence={pending === null ? [] : stallConfirmLines(pending.confirm.effect, pending.request, view.quiet.builtInMs)}
        confirmLabel={STALL_CONFIRM_TEXT.confirm}
        onConfirm={() => { if (pending !== null) write(pending.request, pending.confirm.effectKey); }}
        onClose={() => setPending(null)}
      />
    </>
  );
}
