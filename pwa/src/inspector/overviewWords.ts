// The overview card's words and row rule (session overview card, plan wave A; spec 2026-11-29 §2.3). L1: pure, no React,
// no DOM, no store.
//
// Each list section of the card (Tasks, Mail, Helpers) shows a count beside its name, its first `OVERVIEW_ROWS` rows, then
// "show N more", which opens the rest and folds them back. `shownRows` is the one reader of that limit: a section slices
// by its answer and never by a literal. The fold is the card's alone (the coordinator's ruling on A1, 2026-11-30): the
// Inspector rail draws the same sections without a count or a fold until wave F retires it.
//
// The card's Overview section holds three doors of the ⋯ menu, Docs, History and Browser tools, in that order
// (`OVERVIEW_DOOR_IDS`); Terminal stays in the header (spec §2.3, row 1). `overviewDoors` reads them off the menu the
// header's view already built (`sessionMenu`), so a door's gate, its words and whether it is offered at all stay the
// menu's: Docs only when the menu offers it.
//
// The Session and Programme sections draw the header's own view (`SessionHeaderView`), never a fact recomputed from the
// row; `sessionSectionShows` and `programmeSectionShows` say whether either has anything to draw, from the header's own
// readings (`detailsHaveFacts`, `hasCoordinationClause`), so a section with nothing in it is not drawn.
import type { SessionMenuEntry } from '../session/sessionMenu';
import {
  detailsHaveFacts, hasCoordinationClause, headerChip, type HeaderChipKind, type SessionHeaderView,
} from '../session/sessionHeaderView';

/** How many rows a list section of the overview card shows before "show N more". */
export const OVERVIEW_ROWS = 5;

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

/** The fold's door while the rows are folded: "show 3 more". */
export function moreLabel(more: number): string {
  return `show ${more} more`;
}

/** The fold's door while the rows are open. */
export const FEWER_LABEL = 'show fewer';

/** The ⋯ menu's doors the Overview section shows, in its order. */
export const OVERVIEW_DOOR_IDS = ['session-docs', 'open-history', 'session-browser'] as const satisfies readonly SessionMenuEntry['id'][];

/** The Overview section's doors: the menu's entries whose ids `OVERVIEW_DOOR_IDS` names, in that order. An id the menu does
 *  not offer (Docs for a project the docs links refuse, before the first frame) is not drawn. */
export function overviewDoors(menu: readonly SessionMenuEntry[]): readonly SessionMenuEntry[] {
  return OVERVIEW_DOOR_IDS.flatMap((id) => menu.filter((e) => e.id === id));
}

/** The header's chip kinds the card draws somewhere other than the Session section's chips: the status (the header keeps
 *  it), the coordination line (the Programme section), the PR cap (the PR section), and the details, which the Session
 *  section draws itself after the chips (`SessionDetails placement="card"`). */
const ELSEWHERE_CHIP_KINDS = ['status', 'coordination', 'pr', 'details'] as const satisfies readonly HeaderChipKind[];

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

/** Whether the Session section has anything to draw: one of its chips, or, when it draws the details (`withDetails`), a
 *  details row with a fact in it (`detailsHaveFacts`, the header's own reading). */
export function sessionSectionShows(view: SessionHeaderView, withDetails = true): boolean {
  if (view.chips.some((c) => (SESSION_CHIP_KINDS as readonly HeaderChipKind[]).includes(c.kind))) return true;
  if (!withDetails) return false;
  const details = headerChip(view, 'details');
  return details !== undefined && detailsHaveFacts(details.facts, details.coordination);
}

/** Whether the Programme section has anything to draw: a clause of the coordination line (`hasCoordinationClause`, the
 *  header's own reading), or the Goals door. A session in no programme that works for nobody draws nothing. */
export function programmeSectionShows(view: SessionHeaderView): boolean {
  const coord = headerChip(view, 'coordination');
  return view.goals !== null || (coord !== undefined && hasCoordinationClause(coord.facts, coord.coordination));
}
