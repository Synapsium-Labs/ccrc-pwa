// The overview card's words and row rule (session overview card, plan wave A; spec 2026-11-29 §2.3). L1: pure, no React,
// no DOM, no store.
//
// Each list section of the card (Tasks, Helpers) shows a count beside its name, its first `OVERVIEW_ROWS` rows, then
// "See all", which opens the rest, and "Show fewer", which folds them back (wave H, spec §2.7). `shownRows` is the one
// reader of that limit: a section slices by its answer and never by a literal. Only the card folds; the suites'
// `InspectorSections()` draws the same sections without a count or a fold.
//
// THE TASKS WINDOW (wave 231, spec §2.8): folded, the Tasks section follows the work, `taskWindow` its one rule.
//
// THE SECTION FOLD (wave H, spec §2.7, D8 to D10): every section but Overview folds from its heading. Which ones start
// folded is `SECTION_FOLDED_BY_DEFAULT` (Worktrees, Work state, Mail and Helpers: long or rarely needed), and what this browser
// remembers of the operator's folds is read by `parseSectionFolds`, which keeps only a known section's `open` or
// `folded` word, so a stored value that does not parse falls back to these defaults. The store of the fold, its one
// storage owner, is `sectionFold.ts` (L4).
//
// The card's Overview section holds the session's acts as rows: the doors Docs and History (`OVERVIEW_DOOR_IDS`), the
// Browser tools switch (`OVERVIEW_SWITCH_ID`), then the acts the ⋯ menu held alone, Move to another account, Renew now and
// Archive or Restore (`OVERVIEW_ACT_IDS`; desktop polish wave 232, spec §2.8, which removed the menu). Terminal stays in
// the header (spec §2.3, row 1). `overviewDoors` and `overviewActs` read them off the acts the header's view already built
// (`sessionMenu`), so a row's gate, its words and whether it is offered at all stay that one reader's: Docs only when it
// offers it. `SESSION_ACT_HOMES` says where every act lives now.
//
// The Session and Programme sections draw the header's own view (`SessionHeaderView`), never a fact recomputed from the
// row; `sessionSectionShows` and `programmeSectionShows` say whether either has anything to draw, from the header's own
// readings (`detailsHaveFacts`, `hasCoordinationClause`), so a section with nothing in it is not drawn.
import type { IconName } from '@ccrc/ui';
import type { SessionMenuEntry } from '../session/sessionMenu';
import {
  detailsHaveFacts, hasCoordinationClause, headerChip, type HeaderChipKind, type SessionHeaderView,
} from '../session/sessionHeaderView';

/** How many rows a list section of the overview card shows before "See all". */
export const OVERVIEW_ROWS = 4;

/** What a list section draws: `shown` rows, and `more` rows that fold away while it is closed (0: no fold to offer). */
export interface ShownRows {
  readonly shown: number;
  readonly more: number;
}

/** The rows a section of `total` draws, open (`expanded`) or folded, past `limit` (`OVERVIEW_ROWS` unless given). */
export function shownRows(total: number, expanded: boolean, limit: number = OVERVIEW_ROWS): ShownRows {
  const all = Number.isFinite(total) && total > 0 ? Math.floor(total) : 0;
  const cap = Number.isFinite(limit) && limit > 0 ? Math.floor(limit) : 0;
  const more = Math.max(0, all - cap);
  return { shown: expanded || more === 0 ? all : cap, more };
}

/** A worktree row's short name (wave 231, spec §2.8): the last part of its path, a trailing slash ignored. The row draws it cut
 *  with an ellipsis and says the full path on hover and in its accessible name. A path of slashes alone is said as it is. */
export function worktreeShortName(path: string): string {
  const trimmed = path.replace(/\/+$/, '');
  if (trimmed === '') return path;
  return trimmed.slice(trimmed.lastIndexOf('/') + 1);
}

/** TASKS FOLLOW THE WORK (wave 231, spec §2.8): how many tasks the Tasks section's window shows before the one it follows,
 *  and after it. With that one, six rows. */
export const TASK_WINDOW_BEFORE = 3;
export const TASK_WINDOW_AFTER = 2;

/** A row of the Tasks section's window: a task, by its place in the number order (0-based), or a gap row standing for
 *  `count` tasks left out there. */
export type TaskWindowRow = { readonly kind: 'task'; readonly at: number } | { readonly kind: 'gap'; readonly count: number };

export interface TaskWindow {
  readonly rows: readonly TaskWindowRow[];
  /** How many tasks the folded window leaves out (0: no See all to offer), open or folded, as `shownRows`' `more`. */
  readonly more: number;
  /** The heading's pill: the running task's place over the total ("25 / 50"), or with none running the done count over it. */
  readonly pill: string;
}

/** The list in its number order: the order Claude Code wrote it, which the window reads before and after the work in. */
export function tasksByNumber<T extends { readonly id: string }>(tasks: readonly T[]): T[] {
  return [...tasks].sort((a, b) => parseInt(a.id, 10) - parseInt(b.id, 10));
}

/** The Tasks section's rows for `statuses`, a list in its number order (`tasksByNumber`). Folded, the window: the task it
 *  follows, `TASK_WINDOW_BEFORE` before it and `TASK_WINDOW_AFTER` after it, moved whole inside the list at either end so it
 *  keeps six rows while the list has six, with a gap row where tasks are left out. The task followed is the running one
 *  (only when `running`: a stale list's `in_progress` task is open, not running), else the first unfinished one, else the
 *  last, so a finished list shows its last six. Open (`expanded`), every task and no gap. */
export function taskWindow(
  statuses: readonly ('in_progress' | 'pending' | 'completed')[], expanded: boolean, running: boolean,
): TaskWindow {
  const n = statuses.length;
  const done = statuses.filter((s) => s === 'completed').length;
  const at = running ? statuses.indexOf('in_progress') : -1;
  const pill = at >= 0 ? `${at + 1} / ${n}` : `${done} / ${n}`;
  const size = Math.min(n, TASK_WINDOW_BEFORE + 1 + TASK_WINDOW_AFTER);
  const more = n - size;
  const all = (): TaskWindowRow[] => statuses.map((_, i) => ({ kind: 'task', at: i }));
  if (expanded || more === 0) return { rows: all(), more, pill };
  const unfinished = statuses.findIndex((s) => s !== 'completed');
  const anchor = at >= 0 ? at : unfinished >= 0 ? unfinished : n - 1;
  const start = Math.min(Math.max(0, anchor - TASK_WINDOW_BEFORE), n - size);
  const end = start + size;
  const rows: TaskWindowRow[] = [];
  if (start > 0) rows.push({ kind: 'gap', count: start });
  for (let i = start; i < end; i += 1) rows.push({ kind: 'task', at: i });
  if (end < n) rows.push({ kind: 'gap', count: n - end });
  return { rows, more, pill };
}

/** The gap row's words for a screen reader and its hover: how many tasks it stands for. */
export function taskGapWords(count: number): string {
  return `${count} more ${count === 1 ? 'task' : 'tasks'}`;
}

/** The rows' door while the rows past `OVERVIEW_ROWS` are folded away. */
export const SEE_ALL_LABEL = 'See all';

/** The rows' door while every row is open. */
export const FEWER_LABEL = 'Show fewer';

/** Whether each section of the card that folds from its heading starts folded (spec §2.7, D10; §2.8; §2.9): Worktrees, Work
 *  state, Mail and Helpers, which are long or rarely needed; the rest open. Work state folds because its body is long (its
 *  phase stays in the heading's pill); Timers opens because a pending timer is short and has a Cancel. The Overview section
 *  has no fold, so it is not a key. The keys are the one list of foldable sections (`FoldableSection`, `FOLDABLE_SECTIONS`),
 *  in the card's order. Routing and Lane left the card in wave 231 and Pull requests in wave 232 (spec §2.8): a fold this
 *  browser stored for any of them is not a key, so `parseSectionFolds` drops it. */
export const SECTION_FOLDED_BY_DEFAULT = {
  // The Landing section's id is its section's own, `landing-line`: an identifier or string `landing` in pwa/src reads as a
  // second reader of the row's landing fact (`rings/pwa-one-owner.test.ts`).
  session: false, worktrees: true, programme: false, 'work-state': true, 'landing-line': false, tasks: false,
  timers: false, mail: true, helpers: true,
} as const satisfies Readonly<Record<string, boolean>>;

/** A section of the card that folds from its heading. */
export type FoldableSection = keyof typeof SECTION_FOLDED_BY_DEFAULT;

/** Every foldable section, in the card's order. */
export const FOLDABLE_SECTIONS = Object.keys(SECTION_FOLDED_BY_DEFAULT) as readonly FoldableSection[];

/** A section's remembered state, as stored. */
export type FoldWord = 'open' | 'folded';

/** The folds a browser remembers: a word per section the operator has folded or opened. */
export type SectionFolds = Readonly<Partial<Record<FoldableSection, FoldWord>>>;

/** What the stored text says: the known sections whose word is `open` or `folded`. Text that is not JSON, JSON that is not a
 *  plain object, an unknown section and any other word are dropped, so each such section reads its default. */
export function parseSectionFolds(text: string | null): SectionFolds {
  if (text === null) return {};
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    return {};
  }
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) return {};
  const out: Partial<Record<FoldableSection, FoldWord>> = {};
  for (const id of FOLDABLE_SECTIONS) {
    const word = (raw as Record<string, unknown>)[id];
    if (word === 'open' || word === 'folded') out[id] = word;
  }
  return out;
}

/** Whether `id` is folded: its remembered word, else its default. */
export function sectionFolded(folds: SectionFolds, id: FoldableSection): boolean {
  const word = folds[id];
  return word === undefined ? SECTION_FOLDED_BY_DEFAULT[id] : word === 'folded';
}

/** The session's acts the Overview section shows as doors, in its order: Docs and History. Browser tools is the switch after
 *  them (`OVERVIEW_SWITCH_ID`, desktop polish wave 232, spec §2.8), and the acts the ⋯ menu held alone close the section
 *  (`OVERVIEW_ACT_IDS`). */
export const OVERVIEW_DOOR_IDS = ['session-docs', 'open-history'] as const satisfies readonly SessionMenuEntry['id'][];

/** The act the Overview section draws as a switch, after the doors: Browser tools (spec §2.8: "just a switch"). */
export const OVERVIEW_SWITCH_ID = 'session-browser' satisfies SessionMenuEntry['id'];

/** The acts the ⋯ menu held that no door or row repeated, rows at the end of the Overview section since the menu went
 *  (desktop polish wave 232, spec §2.8), in the menu's order: Move to another account, Renew now (a coordinator's), and
 *  Archive or Restore, never both (`sessionMenu` offers one). */
export const OVERVIEW_ACT_IDS = [
  'session-swap', 'session-renew', 'session-archive', 'session-restore',
] as const satisfies readonly SessionMenuEntry['id'][];

/** Each Overview row's icon, drawn before its label (wave H, spec §2.7). A `Record` over the row ids, so a row the lists gain
 *  is a compile error here until it has one. Archive and Restore share the box: one act, either way. */
export const OVERVIEW_DOOR_ICONS: Readonly<Record<
  (typeof OVERVIEW_DOOR_IDS)[number] | typeof OVERVIEW_SWITCH_ID | (typeof OVERVIEW_ACT_IDS)[number], IconName
>> = {
  'session-docs': 'file-text', 'open-history': 'history', 'session-browser': 'app-window',
  'session-swap': 'key-round', 'session-renew': 'refresh-cw', 'session-archive': 'archive', 'session-restore': 'archive',
};

/** The Overview section's doors: the acts whose ids `OVERVIEW_DOOR_IDS` names, in that order. An id `sessionMenu` does not
 *  offer (Docs for a project the docs links refuse) is not drawn. */
export function overviewDoors(menu: readonly SessionMenuEntry[]): readonly SessionMenuEntry[] {
  return OVERVIEW_DOOR_IDS.flatMap((id) => menu.filter((e) => e.id === id));
}

/** The Overview section's closing rows: the acts whose ids `OVERVIEW_ACT_IDS` names that `sessionMenu` offers, in that order,
 *  each with its gate, its refusal words (`title`) and its tone (`danger`) as the menu had them. */
export function overviewActs(menu: readonly SessionMenuEntry[]): readonly SessionMenuEntry[] {
  return OVERVIEW_ACT_IDS.flatMap((id) => menu.filter((e) => e.id === id));
}

/** WHERE EACH OF THE SESSION'S ACTS LIVES since the ⋯ menu went (desktop polish wave 232, spec §2.8), by its command id: the
 *  Session section's chips (model and effort, since wave 231), a door row or the switch of the Overview section, one of its
 *  closing rows, or the header's door (Terminal). A `Record` over every id `sessionMenu` can answer, so an act it gains is a
 *  compile error here until it has a home; the census suite finds each one there. The PR sheet's command, `session-pr`, is no
 *  act of the menu since wave 229 and has no card door since wave 232: the command palette's "Open the pull request" is its
 *  one door, which the census holds too. */
export type SessionActHome = 'session-chips' | 'overview-door' | 'overview-switch' | 'overview-act' | 'header-door';
export const SESSION_ACT_HOMES: Readonly<Record<SessionMenuEntry['id'], SessionActHome>> = {
  'session-model': 'session-chips', 'session-effort': 'session-chips',
  'session-docs': 'overview-door', 'open-history': 'overview-door',
  'session-browser': 'overview-switch',
  'session-swap': 'overview-act', 'session-renew': 'overview-act', 'session-archive': 'overview-act',
  'session-restore': 'overview-act',
  'open-terminal': 'header-door',
};

/** The header's chip kinds the card draws somewhere other than the Session section's chips: the status (the header keeps
 *  it), the coordination line (the Programme section), and the details, which the Session section draws itself after the
 *  chips (`SessionDetails`). The header has no PR chip since desktop polish wave 229, and the card no PR section since wave
 *  232: the Landing section shows where the session's PR stands. */
const ELSEWHERE_CHIP_KINDS = ['status', 'coordination', 'details'] as const satisfies readonly HeaderChipKind[];

/** A header chip kind the Session section draws as a chip: every kind the header has, less those drawn elsewhere. */
export type SessionChipKind = Exclude<HeaderChipKind, (typeof ELSEWHERE_CHIP_KINDS)[number]>;

/** Every Session chip kind, in `SessionFactChips`' order. A `Record` over `SessionChipKind`, so a kind the header gains
 *  is a compile error here until it is placed in this table or in `ELSEWHERE_CHIP_KINDS` (review 4450 F3): the list below
 *  is derived from it and can never forget one. */
const SESSION_CHIP_ORDER: Readonly<Record<SessionChipKind, number>> = {
  lane: 0, restart: 1, repo: 2, archived: 3, model: 4, effort: 5, branch: 6,
};

/** The header's chips the card's Session section draws before the details (`SessionFactChips`): every fact chip after the
 *  status, derived from `SESSION_CHIP_ORDER`. */
export const SESSION_CHIP_KINDS: readonly SessionChipKind[] = (Object.keys(SESSION_CHIP_ORDER) as SessionChipKind[])
  .sort((a, b) => SESSION_CHIP_ORDER[a] - SESSION_CHIP_ORDER[b]);

/** Whether the Session section has anything to draw: one of its chips, or a details row with a fact in it
 *  (`detailsHaveFacts`, the header's own reading). */
export function sessionSectionShows(view: SessionHeaderView): boolean {
  if (view.chips.some((c) => (SESSION_CHIP_KINDS as readonly HeaderChipKind[]).includes(c.kind))) return true;
  const details = headerChip(view, 'details');
  return details !== undefined && detailsHaveFacts(details.facts, details.coordination);
}

/** The header's coordination chip only when it supplies a real clause to draw. */
export function programmeCoordinationOf(view: SessionHeaderView) {
  const coord = headerChip(view, 'coordination');
  return coord !== undefined && hasCoordinationClause(coord.facts, coord.coordination) ? coord : undefined;
}

/** A clause of coordination or an openable programme warrants the section. The programme's open body can show goal rows
 *  or one line about the plan read when it would otherwise be empty. A folded section doesn't read the plan. */
export function programmeSectionShows(view: SessionHeaderView): boolean {
  return view.programme !== null || programmeCoordinationOf(view) !== undefined;
}

/** The word of the card's door: the name of the open sheet's handle, and the start of the closed handle's. */
export const OVERVIEW_WORD = 'Overview';

/** What stands between the word and the count in a closed door's name and text (wave 241, spec §2.9): a spaced middle dot. */
export const OVERVIEW_COUNT_SEPARATOR = ' · ';

/** The count a closed door names (wave 241, spec §2.9): empty for none, or a count nobody measured (`null`: the read in flight,
 *  or failed), else `1 timer` or `2 timers`, so a door never names a count the answer did not give. The header's button draws
 *  it in a span of its own, apart from the word, which a narrow desk hides. */
export function overviewTimersPhrase(pendingTimers: number | null): string {
  if (pendingTimers === null || pendingTimers <= 0) return '';
  return `${pendingTimers} ${pendingTimers === 1 ? 'timer' : 'timers'}`;
}

/** The part of the closed handle's name after the word (wave 241, spec §2.9): empty for none or an unmeasured count, else
 *  ` · 1 timer` or ` · 2 timers`. The handle draws it in a span of its own. */
export function overviewHandleCount(pendingTimers: number | null): string {
  const phrase = overviewTimersPhrase(pendingTimers);
  return phrase === '' ? '' : `${OVERVIEW_COUNT_SEPARATOR}${phrase}`;
}

/** The phone handle's name: the word, and while timers are pending how many, so a reader sees them without opening the
 *  sheet. */
export function overviewHandleName(pendingTimers: number | null): string {
  return `${OVERVIEW_WORD}${overviewHandleCount(pendingTimers)}`;
}
