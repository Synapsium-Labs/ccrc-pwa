// THE FLEET ROLLUP (D-6088): one pure decider for what a fleet list folds away. Both skins' lists read its answer
// (today both place `FleetColumn` → `FleetScreen` → `ProjectCard`; the W2 list restyles read the same answer), so
// no skin decides on its own which project is rolled up or which worker hides under its coordinator.
//
// INPUTS: the fleet tree (`fleetTree`, D-5527: each card's live rows and how they nest), the clock, the open session
// and the per-device preferences (`foldState.ts`'s `useRollupPrefs`). OUTPUT: per card, whether it is rolled up, its
// activity class, when it was last active, and the rows its body draws with the coordinator folds applied. Nothing
// here renders, reads storage or reads the clock itself.
//
// THE ONE PREDICATE THAT MAY NEVER BE HIDDEN: `operatorAsk`, the server's `attention` bucket. `sessionBucket`
// (shared/api.ts) files a live pane's open question or permission prompt there ONLY when no coordinator holds it:
// while the coordinator may still answer (`withCoordinator`, the newest `asks` row held before `notifyAt`) the row
// reads `working`; once the coordinator answers, the dialog is closed and the row leaves the rung; a dead pane is
// `dead` first. So `attention` is exactly "reached the operator and unanswered", the late hand-over included, and
// `session.ask` is not the predicate (it explains a hold or a ruling; a held chip can sit on a row already past its
// `notifyAt`). A cached snapshot revives `withCoordinator` as null, which reads `attention`: the safe direction.
import { substrateFault, type FleetSession } from '../../../shared/api';
import type { FleetRow } from './nestFleet';
import type { FleetTreeGroup } from './fleetTree';
import { rowStateWord } from './sessionFacts';

/** A project whose last change is younger than this is active (rule 2). */
export const ROLLUP_RECENT_MS = 30 * 60_000;
/** A coordinator folds its workers from this many children (D-6089): one row folded into one line saves nothing. */
export const CHILD_FOLD_MIN = 2;

export type ActivityClass = 'active' | 'inactive';

/** The per-device preferences: a project's own ▾, stored with the class it was made in, and the coordinators
 *  whose worker line is open. */
export interface RollupPrefs {
  readonly projects: Readonly<Record<string, { readonly collapsed: boolean; readonly cls: ActivityClass }>>;
  readonly openChildren: readonly string[];
}
export const NO_ROLLUP_PREFS: RollupPrefs = { projects: {}, openChildren: [] };

/** A card body's row: `nestFleet`'s, or the line a coordinator's folded workers become. */
export type RolledRow =
  | FleetRow
  | {
    kind: 'summary'; depth: 1; parentId: string; expanded: boolean; total: number;
    /** The line's counts in drawing order; each `n word` is drawn unbreakable, so a wrap falls only between them. */
    parts: readonly SummaryPart[];
    text: string;
  };

/** One count of a coordinator's worker line: `5 workers`, `1 needs you`. */
export interface CountedPart { readonly n: number; readonly word: string }
/** One part of a fold line: a count of workers. (A bare word for rows the line does not count, `delegated` or `worktrees`,
 *  went with those rows: the fleet list draws no delegation row, D-8782.) */
export type SummaryPart = CountedPart;

/** A part as the line draws it: the one spelling, shared by the fold line, the programme box's footer and the row's text. */
export const partWords = (p: SummaryPart): string => `${p.n} ${p.word}`;

export interface CardRollup {
  readonly cls: ActivityClass;
  /** The body is not drawn; the header stands for the card. */
  readonly collapsed: boolean;
  /** What `collapsed` is with no stored ▾: rolled up when inactive, unless the card holds the open session. */
  readonly byDefault: boolean;
  /** An operator-facing question is on this card: it is never rolled up and its ▾ does nothing (rule 5). */
  readonly pinnedOpen: boolean;
  /** The latest change of a live member, epoch ms, or `null` when none is known. */
  readonly lastActive: number | null;
  readonly rows: readonly RolledRow[];
}

/** Rule 1: a question or permission prompt that reached the operator and is unanswered. */
export const operatorAsk = (s: FleetSession): boolean => s.bucket === 'attention';

/** Needs the operator: an operator-facing ask, or a fault the card already wears (substrate, strand). */
const needsOperator = (s: FleetSession): boolean =>
  operatorAsk(s) || substrateFault(s) !== null || (s.stranded ?? null) !== null;

/** The latest state change the row carries evidence for: entering its bucket, or its status file's last write. */
const lastChange = (s: FleetSession): number | null => {
  const at = [s.bucketSince, s.statusUpdatedAt].filter((t): t is number => typeof t === 'number' && Number.isFinite(t));
  return at.length === 0 ? null : Math.max(...at);
};

/** The next instant a row's last change leaves the 30-minute window, or `null` when none is inside it: the one moment
 *  a quiet fleet's rollup can change with no frame, so the screen sets ONE timer for it and none in a quiet fleet. */
export function nextRollupBoundary(sessions: readonly FleetSession[], now: number): number | null {
  let next: number | null = null;
  for (const s of sessions) {
    const t = s.bucket === 'archived' ? null : lastChange(s);
    if (t === null || t + ROLLUP_RECENT_MS < now) continue;
    next = next === null ? t + ROLLUP_RECENT_MS : Math.min(next, t + ROLLUP_RECENT_MS);
  }
  return next;
}

/** A coordinator's children are its workers: a session or a spawn. No delegation row is one (D-8782). */
export type WorkerRow = Extract<FleetRow, { kind: 'session' | 'pending' }>;

/** A child's word in the summary line: the row's own state word (`rowStateWord`), `needs you` for an
 *  operator-facing ask. Asked of W only. */
const childWord = (row: WorkerRow): string => {
  if (row.kind === 'pending') return 'spawning';
  const s = row.session;
  return operatorAsk(s) ? 'needs you' : rowStateWord(s);
};

/** The summary line's order: `needs you` straight after the total, so the count the operator most needs is never the
 *  one a narrow column pushes to a second line; the rest in the bucket order. */
const WORD_ORDER = ['needs you', 'working', 'waiting', 'done', 'idle', 'merged', 'asleep', 'exited', 'archived', 'spawning'];

/** A coordinator's worker line, as counts in drawing order: the total, then each state word. A programme box's
 *  footer counts its hidden workers with it (Task G2), so the two never word a worker differently. */
export function summaryParts(children: readonly WorkerRow[]): CountedPart[] {
  const counts = new Map<string, number>();
  for (const c of children) counts.set(childWord(c), (counts.get(childWord(c)) ?? 0) + 1);
  const parts = [...counts].sort(([a], [b]) => WORD_ORDER.indexOf(a) - WORD_ORDER.indexOf(b)).map(([word, n]) => ({ n, word }));
  return [{ n: children.length, word: children.length === 1 ? 'worker' : 'workers' }, ...parts];
}

/** Rules 6 and 7 over one card's rows: each coordinator with `CHILD_FOLD_MIN` children or more gets one summary line;
 *  folded, only its operator-facing children and the open session stay under it.
 *
 *  The line is the worker counts (`summaryParts`). A delegation row is no child of a head (D-8782), so none folds. */
function foldChildren(rows: readonly FleetRow[], open: ReadonlySet<string>, selectedId: string | null): RolledRow[] {
  const out: RolledRow[] = [];
  let i = 0;
  while (i < rows.length) {
    const head = rows[i]!;
    out.push(head);
    i += 1;
    const kids: FleetRow[] = [];
    while (i < rows.length && rows[i]!.depth === 1) kids.push(rows[i++]!);
    const w = kids;
    if (head.kind !== 'session' || w.length < CHILD_FOLD_MIN) {
      out.push(...kids);
      continue;
    }
    const expanded = open.has(head.session.id);
    const parts = summaryParts(w);
    const text = parts.map(partWords).join(' · ');
    out.push({ kind: 'summary', depth: 1, parentId: head.session.id, expanded, total: kids.length, parts, text });
    const kept = w.filter((k) => k.kind === 'session' && (operatorAsk(k.session) || k.session.id === selectedId));
    out.push(...(expanded ? kids : kept));
  }
  return out;
}

/** One card's rollup (rules 2 to 7). */
export function rollupCard(g: FleetTreeGroup, prefs: RollupPrefs, now: number, selectedId: string | null): CardRollup {
  const live = [...g.sessions, ...g.released];
  const times = live.map(lastChange).filter((t): t is number => t !== null);
  const lastActive = times.length === 0 ? null : Math.max(...times);
  const active = live.some((s) => s.bucket === 'working' || needsOperator(s))
    || (lastActive !== null && lastActive >= now - ROLLUP_RECENT_MS)
    || g.rows.some((r) => r.kind === 'pending');
  const cls: ActivityClass = active ? 'active' : 'inactive';
  const pinnedOpen = g.sessions.some(operatorAsk);
  const own = prefs.projects[g.project];
  // A card holding the open session is open by default (a deep link or a jump lands on a visible row); the operator
  // may still roll it up, and toggleProject stores that because it departs from this default.
  const byDefault = cls === 'inactive' && !(selectedId !== null && live.some((s) => s.id === selectedId));
  const collapsed = pinnedOpen ? false : own !== undefined && own.cls === cls ? own.collapsed : byDefault;
  return { cls, collapsed, byDefault, pinnedOpen, lastActive, rows: foldChildren(g.rows, new Set(prefs.openChildren), selectedId) };
}

/** The whole fleet's rollup, by project. */
export function rollupFleet(
  groups: readonly FleetTreeGroup[], prefs: RollupPrefs, now: number, selectedId: string | null,
): { readonly cards: ReadonlyMap<string, CardRollup> } {
  return { cards: new Map(groups.map((g) => [g.project, rollupCard(g, prefs, now, selectedId)] as const)) };
}

// THE PROJECTS WITH NO SESSIONS (desktop polish wave 206): one section at the foot of the list, collapsed by default,
// holds every project whose card has nothing live to draw. Decided here, once, for both skins' lists (`FleetCards`).
//
// A card draws live work from these sources, and any one keeps the project in the list above the section:
//   • a session row or a spawn being dispatched (the tree's rows; a programme box sits around a session row, so a card
//     with a box has rows);
//   • a row in its Released fold (a released row is live, `groupFleet`);
//   • an abroad line (a run homed here working on another card) or an elsewhere line (this project's workspaces drawn
//     under another project);
//   • an open landing entry or an operator pause (the card's landing marker, desktop polish wave 216's ruling 4) or its
//     own `+` in flight (the operator's spawn).
// Archived rows do not: they are folded out of the live list, and a project whose only rows are archived draws the
// same rolled-up head as one that never had a session. Its card in the section keeps its Archived fold.
//
// A project leaves the section the moment one source appears, and comes back when the last one goes.
//
// THE HOLDS: a card moving between the list and the section is remounted, so three facts keep a card where the last
// draw put it, in this order, and it moves on the first draw after the last of them lets go (a card the hand leaves while
// it still holds the open session stays until the selection leaves too, review 4384 A1):
//   1. the operator's hand is on it: focus or a finished tap is inside it, or a sheet opened from it is open (review
//      4380 F2, F3; the sheet and its focus return outlive the move it would have made), or a press is down on it
//      (review 4387 F2). The hand changes only once a press has ended, so no card moves under the pointer (review 4384
//      P1), and the card pressed is held beside it until then;
//   2. it holds the open session and held that same session on the last draw (D-6090: the row read never moves). A card
//      that holds the open session but did not on the last draw (a first draw, a deep link, a selection that arrived
//      before its row) is drawn in the list, so the open row is in view (review 4380 F1);
//   3. otherwise the sources decide.

/** What a card draws besides what the fleet tree carries: its landing marker and its own add in flight. */
export interface CardExtras {
  /** The card's landing marker is drawn (`landingMarkerOf`): the project's line has an open entry or an operator pause. */
  readonly landingLine: boolean;
  /** The card's `+` is in flight: the chrome's add, from its request until the new row lands or the add fails. */
  readonly adding: boolean;
}

/** Whether a card has nothing live to draw (the sources above). Archived rows are not a source. */
function quietCard(g: FleetTreeGroup, extras: CardExtras): boolean {
  if (g.sessions.length > 0 || g.rows.length > 0 || g.released.length > 0) return false;
  if (g.abroad.length > 0 || g.elsewhere.length > 0) return false;
  return !(extras.landingLine || extras.adding);
}

/** What the last committed draw placed: the open session then, the card that held it, and the section's cards. */
export interface LastDraw {
  readonly selectedId: string | null;
  readonly holder: string | null;
  readonly section: ReadonlySet<string>;
}
export const FIRST_DRAW: LastDraw = { selectedId: null, holder: null, section: new Set() };

/** The card holding the open session (in its rows, its Released fold or its Archived fold), or null. */
export function selectionHolder(groups: readonly FleetTreeGroup[], selectedId: string | null): string | null {
  if (selectedId === null) return null;
  const open = (s: FleetSession): boolean => s.id === selectedId;
  return groups.find((g) => g.sessions.some(open) || g.released.some(open) || g.archived.some(open))?.project ?? null;
}

/** No card under the operator's hand. */
export const NO_HAND: ReadonlySet<string> = new Set();

/** Whether a card is drawn in the section: the holds, then the sources. `hand` is the cards the operator's hand is on:
 *  the one their focus, last finished tap or open sheet is on, and the one a press is down on (review 4387 F2). */
export function noSessionsCard(
  g: FleetTreeGroup, extras: CardExtras, selectedId: string | null, last: LastDraw = FIRST_DRAW,
  hand: ReadonlySet<string> = NO_HAND, holder: string | null = selectionHolder([g], selectedId),
): boolean {
  const wasIn = last.section.has(g.project);
  if (hand.has(g.project)) return wasIn;
  if (holder === g.project) return selectedId === last.selectedId && last.holder === g.project && wasIn;
  return quietCard(g, extras);
}

/** The tree split for drawing: the cards the list draws as before, in the tree's order, and the cards of the section;
 *  `quiet`, how many of the section's cards hold nothing live (a hold can keep a card with a live row there, review 4380
 *  A3); and the card holding the open session, which the next draw's `LastDraw` records. */
export function splitNoSessions<G extends FleetTreeGroup>(
  groups: readonly G[], extrasOf: (project: string) => CardExtras, selectedId: string | null,
  last: LastDraw = FIRST_DRAW, hand: ReadonlySet<string> = NO_HAND,
): { readonly listed: readonly G[]; readonly noSessions: readonly G[]; readonly quiet: number; readonly holder: string | null } {
  const holder = selectionHolder(groups, selectedId);
  const listed: G[] = [];
  const noSessions: G[] = [];
  let quiet = 0;
  for (const g of groups) {
    const extras = extrasOf(g.project);
    if (!noSessionsCard(g, extras, selectedId, last, hand, holder)) { listed.push(g); continue; }
    noSessions.push(g);
    if (quietCard(g, extras)) quiet += 1;
  }
  return { listed, noSessions, quiet, holder };
}

/** The answered adds whose card now draws a live row: their bridge (`CardExtras.adding`) ends. */
export function landedAdds(groups: readonly FleetTreeGroup[], awaitingRow: ReadonlySet<string>): string[] {
  return groups.filter((g) => awaitingRow.has(g.project) && (g.sessions.length > 0 || g.released.length > 0)).map((g) => g.project);
}

/** The section's title: what it holds and how many, never a false number (review 4384 T1). `quiet` counts its cards that
 *  hold nothing live; `held`, the cards a hold keeps there although something live is on them. */
export function noSessionsTitle(quiet: number, held = 0): string {
  const n = (k: number): string => `${k} ${k === 1 ? 'project' : 'projects'}`;
  if (held === 0) return `${n(quiet)} with no sessions`;
  if (quiet === 0) return `${n(held)} in use`;
  return `${n(quiet)} with no sessions, ${held} in use`;
}

/** The operator's ▾ on a project (rule 4): stored with the current class; a toggle back to the default removes the
 *  entry. A card held open by a question is left alone (rule 5). */
export function toggleProject(prefs: RollupPrefs, card: CardRollup, project: string): RollupPrefs {
  if (card.pinnedOpen) return prefs;
  const collapsed = !card.collapsed;
  const { [project]: _old, ...rest } = prefs.projects;
  void _old;
  const projects = collapsed === card.byDefault ? rest : { ...rest, [project]: { collapsed, cls: card.cls } };
  return { ...prefs, projects };
}

/** Open or close a coordinator's worker line. */
export function toggleChildren(prefs: RollupPrefs, parentId: string): RollupPrefs {
  const open = prefs.openChildren.includes(parentId);
  return { ...prefs, openChildren: open ? prefs.openChildren.filter((id) => id !== parentId) : [...prefs.openChildren, parentId] };
}

/** Rule 4's reset, from a FRESH frame only: drop a project's ▾ made in the other class or for a project the frame no
 *  longer carries, and an open worker line whose coordinator the fleet no longer carries. `null` when nothing changes, so the caller writes nothing. */
export function prunePrefs(
  prefs: RollupPrefs, roll: { readonly cards: ReadonlyMap<string, CardRollup> }, sessionIds: ReadonlySet<string>,
): RollupPrefs | null {
  const projects = Object.fromEntries(Object.entries(prefs.projects).filter(([p, o]) => {
    const c = roll.cards.get(p);
    return c !== undefined && c.cls === o.cls;
  }));
  const openChildren = prefs.openChildren.filter((id) => sessionIds.has(id));
  const same = Object.keys(projects).length === Object.keys(prefs.projects).length
    && openChildren.length === prefs.openChildren.length;
  return same ? null : { projects, openChildren };
}
