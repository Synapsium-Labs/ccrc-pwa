// The ONE routing line: it says what runs, and asks only what it can measure (desktop polish T3d, D-6334). The inspector's
// Routing section drew it until desktop polish wave 231 (spec 2026-11-29 §2.8) removed that section; the session screen
// still reads it for `chipMarks`, the words the session's model and effort chips' pending marks say: each field's ask, else
// the lane setting it, else its read failing, in this line's own words. The line: "Runs <model> on <lane> · effort <x>",
// then "· asked <class>" or "· asked effort <x>" only for a field the
// routing record asks for and the pane has not read back yet. A field not read yet says the session view's word for it
// (`UNREAD_EFFORT`, "set effort"; `UNREAD_MODEL`, "not read yet", after the plain words "a model "), taken from the view
// so it is written once: the card's Session section draws the model and effort chips whenever the session has a fleet
// row, a dead one's and one whose pane has read nothing included (wave 231 review fix round 1, F3), with those words.
// Each door shows a word its accessible name speaks.
//
// PURE. The provider does not come in here: it reaches the line through `routeView`, which already holds the
// measurability rule, so the card's model and effort chips and this line share one decision about what is pending and
// cannot disagree. The word "queued" is the chips' local-write badge's, for a field the lane can read back; this line never
// says it. The chips show ONE badge when both fields are pending (the effort first, `wireQueuedField`), while this
// line names every pending field, and so does each chip's mark (`chipMarks`), so a class can be asked with no badge on the
// model chip: the marks may say more than the badge, never something else. With no routing record at all (`route` absent)
// the line asks nothing, whatever the chips' local-write badge says for its 60 seconds (`routeView` states that residual).
//
// The line takes the whole `RouteView` rather than reading the record itself (departure
// `routing-line-takes-the-view`), so the one decision about what is pending stays in `routeView`.
//
// The line's words live ONCE, in `WORDS`, and the line is handed out as ordered `parts`: the sentence is their join,
// and the chip marks take their words from those same parts, so the sentence and the marks cannot drift and the
// plain-words census reads every word. (The inspector's Routing section mapped the parts into markup until wave 231.)
import type { FleetSession } from '../../../shared/api';
import { CLASSES, type LaneModelsRead, type ModelClass } from '../../../shared/models';
import { classWord, laneClassLabel } from '../lib/models';
import type { MetaChipTone } from './chipTones';
import type { RouteView } from './routeView';
import { UNREAD_EFFORT, UNREAD_MODEL, type ChipMarks } from './sessionHeaderView';

/** Every word the line says, apart from the live values it is made around. */
const WORDS: Readonly<Record<'runs' | 'on' | 'effort' | 'sep' | 'asked' | 'askedEffort' | 'unreadable'
  | 'inertModel' | 'inertEffort' | 'unreadEffort' | 'aModel' | 'unreadModel' | 'ultracode', string>> = {
  runs: 'Runs ',
  on: ' on ',
  effort: 'effort ',
  // Its own part before the effort and before each asked part and note: every "·" is this part, so the markup can
  // keep it with what follows, and the asked pill holds only the asked words.
  sep: ' · ',
  asked: 'asked ',
  // The asked effort is the departure `routing-line-says-pending-effort`: the effort chip badges it, so the line and the
  // chip's mark name it.
  askedEffort: 'asked effort ',
  unreadable: 'routing could not be read',
  inertModel: 'model set by the lane',
  inertEffort: 'set by the lane',
  // The effort chip's word for an effort not read yet; the door says it alone, with no "effort " before it.
  unreadEffort: UNREAD_EFFORT,
  aModel: 'a model ',
  unreadModel: UNREAD_MODEL,
  ultracode: 'ultracode',
};

/** One piece of the line, in reading order: plain text, the model door, the effort door, a pending ask (in the
 *  chips' pending style) or a note on the read. */
export interface RoutingPart {
  readonly kind: 'text' | 'sep' | 'model' | 'effort' | 'asked' | 'note';
  readonly text: string;
  /** A door's chip tone, decided here and not by the markup: 'model' for the model door, and for the effort door
   *  'ultra' only on a live ultracode pane whose effort is not set by the lane, else 'plain'. Absent on the rest. */
  readonly tone?: MetaChipTone;
}

export interface RoutingLine {
  /** The live model, or null before the pane has one. */
  readonly model: string | null;
  /** The lane's human label (the caller passes `accountLabel(roster, wrapper)`). */
  readonly lane: string;
  /** What the effort door says: the live level, 'ultracode', 'set by the lane' (ccd stamped effort inert), or
   *  'set effort' before the pane reports one. */
  readonly effort: string;
  /** The asked class's label, named from the lane's model files (`laneClassLabel`, D-8406) or the class word where they
   *  give none, only when `view.classPending`; else null. It does not depend on which option list the lane gets. */
  readonly askedClass: string | null;
  /** The asked effort word, only when `view.effortPending`; else null. */
  readonly askedEffort: string | null;
  /** Either field's read failed this pass (`view.classUnreadable || view.effortUnreadable`). */
  readonly unreadable: boolean;
  /** What the session's model and effort chips' pending marks say (wave 231, spec §2.8: the Routing section that drew this
   *  line left the overview card), by field, in this line's words: the field's ask ("asked <class>", "asked effort <x>"),
   *  else the lane setting it ("model set by the lane", "set by the lane"), else its read failing ("routing could not be
   *  read"); null for a field with none. So every word the line said beyond the chips' values has a chip to say it. */
  readonly chipMarks: ChipMarks;
  /** The line in reading order; `sentence` is the join of their text. */
  readonly parts: readonly RoutingPart[];
  /** The whole line as one sentence, for a reader and for tests. */
  readonly sentence: string;
}

export function routingLine(
  row: FleetSession, view: RouteView, lane: string, laneModels: LaneModelsRead | null,
): RoutingLine {
  const model = row.model;
  const effortUnread = !view.effortInert && !row.ultracode && row.effort === null;
  const effort = view.effortInert ? WORDS.inertEffort : row.ultracode ? WORDS.ultracode : (row.effort ?? WORDS.unreadEffort);
  // A row's label is the lane's own label for the class, or the class word: the same on every list, so no roster row is
  // needed here. A word that is not a class (a newer build's) shows raw rather than nothing.
  const askedClass = view.classPending && view.classIntended !== null
    ? (CLASSES as readonly string[]).includes(view.classIntended)
      ? (laneClassLabel(laneModels, view.classIntended as ModelClass) ?? classWord(view.classIntended as ModelClass))
      : view.classIntended
    : null;
  const askedEffort = view.effortPending ? view.effortIntended : null;
  const unreadable = view.classUnreadable || view.effortUnreadable;
  const sep: RoutingPart = { kind: 'sep', text: WORDS.sep };
  const parts: RoutingPart[] = [
    { kind: 'text', text: WORDS.runs },
    ...(model === null ? [{ kind: 'text', text: WORDS.aModel } as const] : []),
    { kind: 'model', text: model ?? WORDS.unreadModel, tone: 'model' },
    { kind: 'text', text: WORDS.on },
    { kind: 'text', text: lane },
    sep,
    ...(effortUnread ? [] : [{ kind: 'text', text: WORDS.effort } as const]),
    { kind: 'effort', text: effort, tone: !view.effortInert && row.ultracode ? 'ultra' : 'plain' },
  ];
  const askedModel = askedClass === null ? null : `${WORDS.asked}${askedClass}`;
  const askedEffortWords = askedEffort === null ? null : `${WORDS.askedEffort}${askedEffort}`;
  if (askedModel !== null) parts.push(sep, { kind: 'asked', text: askedModel });
  if (askedEffortWords !== null) parts.push(sep, { kind: 'asked', text: askedEffortWords });
  if (view.classInert) parts.push(sep, { kind: 'note', text: WORDS.inertModel });
  if (unreadable) parts.push(sep, { kind: 'note', text: WORDS.unreadable });
  // An effort the pane has not read, on a lane that sets it: the chip's word is the lane's, as this line's effort part says
  // it, and the mark that would repeat it beside the chip is left off (wave 232, carry F5, the coordinator's ruling).
  const laneWordForUnread = view.effortInert && !row.ultracode && row.effort === null;
  const chipMarks: ChipMarks = {
    model: askedModel ?? (view.classInert ? WORDS.inertModel : view.classUnreadable ? WORDS.unreadable : null),
    effort: askedEffortWords
      ?? (laneWordForUnread ? null : view.effortInert ? WORDS.inertEffort : view.effortUnreadable ? WORDS.unreadable : null),
    effortWord: laneWordForUnread ? WORDS.inertEffort : null,
  };
  return {
    model, lane, effort, askedClass, askedEffort, unreadable, chipMarks, parts, sentence: parts.map((p) => p.text).join(''),
  };
}
