/**
 * THE CARD'S GATHERER (Overlord design spec §3.3.3 C38, §3.3.9 C49 to C52; plan `w1a-card.md` Task 3). L3, context C3: it
 * reads one session's facts from `CoordStore` and the registry, once per request, and decides nothing; the role is
 * `cardRoleOf`'s (L1) and the text the renderers' (`card.ts`).
 *
 * EVERY DISTINCTION IS KEPT. A read that failed, or threw, is a fact of its own (`unmeasured`, naming what could not be
 * read), and the card renders it as a line. It is never an empty list, which would read as "nothing there".
 *
 * ABSOLUTE STAMPS ONLY (plan review A4). Every time a fact carries is a row's own stamp (a mail's send time, an item's
 * raise time, a decision's time), never an age computed at the request, so unchanged rows give one snapshot and one hash.
 *
 * THE READS (measured in Task 3 Step 1, named in the departures note): the runs, through the binding's own readers
 * (ARCH-62 and ARCH-42: no run/session equality is decided here): `bindingsOf`'s open runs it claims (`claimant`) and
 * works (`worker`), each hydrated by `run(id)` for its state and kind, and the newest run in its binding series
 * (`bindingRunsOf`) for a session that claims no open run; the open claimants (`openCoordinatorIds`) for the
 * role; a child's run kind (`run`), the claims (`activeClaims`, by holder), declared intent (the delegation checkpoint's
 * `coordinatorIntentByParent` on the registry incarnation, `unmeasured` while the checkpoint is not ready: the coordinator's
 * ruling F4 on review 2023), the items (`itemsFor`, all programmes, once, the hold disregarded: the session's raised items,
 * each programme's open items, and the held items of the runs it claims), each programme's goals and modifications
 * (`goalsFor`), and the outstanding mail (`outstandingMailFor`). The notes piece adds the identity's live notes
 * (`liveNotes`, each key measured now through `noteKeyReader`, the note door's own reader) and the checkpoint: what the generation
 * the identity's live one replaced stored at its renewal (`liveGenerations`, then `checkpointBefore`, which finds that
 * generation by its place in the line, reads no state column and answers its outcome; read only at `renewed`). The timers piece adds the session's own pending timers
 * (`pendingTimersOf`, oldest due first), each carried with `timerPreview`'s cut of its note and never the note itself.
 * `overlord-v1` adds, for the Overlord's renderer only, the private store's unsettled messages (`unsettledFacts`, facts and
 * never text), through the port this gatherer declares (`CardMessagesPort`).
 */
import { OUTSTANDING_DELIVERY_STATES, type ChildMark, type ChildReclaimGeneration, type RunKind } from '../../../shared/api.js';
import {
  CARD_MAIL_MAX, type CardCharacterName, type CardCheckpoint, type CardClaim, type CardFacts, type CardGoal, type CardHistory, type CardItem, type CardMail,
  type CardMessage, type CardNote, type CardProgramme, type CardRenderer, type CardRun, type CardTimer, type CardWorkState, type Fact,
} from '../../../shared/continuity-card.js';
import { noteKeyText } from '../../../shared/continuity.js';
import { ratificationOf, type Ratification } from '../../../shared/ledgers.js';
import { itemPlainText } from '../../../shared/itemText.js';
import type { CoordStore } from '../coord/store.js';
import type { Incarnation } from '../coord/runBinding.js';
import type { WorkState } from '../../../shared/work-state.js';
import { workStatePrintable, type WorkStateRun } from './workState.js';
import { operatorWasShown, type ItemRow } from '../coord/ledgersStore.js';
import type { OperatorModelStore } from '../operatorModel/store.js';
import { designationFactFrom, identityOf, roleFactsOf, type DesignationFact } from '../roleOf.js';
import { CARD_REGISTRY_UNREAD, cardRoleOf, oneLine, type CardRole } from './card.js';
import { callerIncarnation, noteKeyReader, type NoteKeysCaller } from './noteKeys.js';
import { noteKeyFact } from './notes.js';
import { timerPreview } from './timers.js';

/** The store reads the gatherer makes, declared by this consumer. */
export type CardFactsCoord = Pick<CoordStore, 'bindingsOf' | 'bindingRunsOf' | 'openCoordinatorIds' | 'run' | 'activeClaims'
  | 'outstandingMailFor' | 'itemsFor' | 'goalsFor' | 'liveNotes' | 'claimsProgramme' | 'itemById' | 'liveGenerations'
  | 'checkpointBefore' | 'pendingTimersOf' | 'designationRead' | 'faceSettings' | 'faceNames'>;

export interface CardFactsDeps {
  readonly coord: CardFactsCoord;
  /** The session's registry record's child mark, or `CARD_REGISTRY_UNREAD` when the registry could not say (the row is
   *  unmeasurable, the registry unlistable): then no role is ruled out, never "not a child" and never "a child". */
  childMark(id: string): Promise<ChildMark | typeof CARD_REGISTRY_UNREAD>;
  /** The registry row's incarnation (`childReclaimGenerationRead`): the key declared intent is stored under. */
  incarnation(id: string): Promise<ChildReclaimGeneration>;
  /** Declared coordinator intent on one incarnation, from the delegation checkpoint (`intentOfCheckpoint`, the one reader,
   *  `declaredIntent.ts`), or `not-ready` while the delegation lane has no ready checkpoint. */
  declaredIntent(id: string, incarnation: string): boolean | 'not-ready';
  /** The private store's text-free reads (a `miss` note's key, and the Overlord's unsettled list), resolved when the card is
   *  gathered; absent or null on a server without the store, where a `message` key reads `unmeasured` and so does the list. */
  readonly messages?: () => CardMessagesPort | null | undefined;
  /** The session's folded work state under one key (session, registry incarnation, run or null), or that it could not be read.
   *  Absent on a server without the store: the card then carries no work state field. */
  readonly workState?: (sessionId: string, incarnation: string, runId: number | null) => { readonly ok: true; readonly state: WorkState } | { readonly ok: false };
  /** Whether the work-state Shadow lanes row is Live; an unreadable or absent row is `false` (F15). */
  readonly workStateLive?: () => boolean;
}

/** The private store's reads the card makes, declared by this consumer: a `message` note key's owner (`messageSessionOf`, the
 *  notes' narrow port `NoteKeysMessages`, unchanged), and the Overlord's unsettled list (`unsettledFacts`: facts, never text). */
export type CardMessagesPort = Pick<OperatorModelStore, 'messageSessionOf' | 'unsettledFacts'>;
/** The two noun phrases an unmeasured messages fact may carry, and no other (call 1374): the store could not be read; this
 *  server has no private store. The store's reason is logged at the gather, never carried, because `snapshotFactsJson`
 *  stores a fact whole and the snapshot id is its sha256 (review 3889 F1). */
export const CARD_MESSAGES_UNREAD_WHAT = 'the private store';
export const CARD_MESSAGES_NO_STORE_WHAT = 'the private store, which this server does not have';

/** The Overlord's unsettled messages, facts only, field for field (I8: never trimmed here or on the card). A failed read is
 *  one of the two fixed phrases, and its reason one server log line (the card door gathers once per request, never on a poll,
 *  so the line repeats only as the operator's reads do). */
function overlordMessagesOf(store: CardMessagesPort | null): Fact<readonly CardMessage[]> {
  if (store === null) return unmeasured(CARD_MESSAGES_NO_STORE_WHAT);
  let why: string;
  try {
    const r = store.unsettledFacts();
    if (r.kind === 'measured') return read(r.value.map((m) => ({ id: m.id, at: m.at, term: m.term, state: m.state, cut: m.cut })));
    why = r.why;
  } catch (err) {
    why = err instanceof Error ? err.message : String(err);
  }
  console.warn(`ccrc-server: the card could not read the private store's unsettled messages: ${oneLine(why)}`);
  return unmeasured(CARD_MESSAGES_UNREAD_WHAT);
}

const WORK_STATE_WHAT = 'your work state';

/**
 * The work state's card field (collaboration section 3, Task 6; Q1, F3, F4). ABSENT (`undefined`) unless the row is Live and
 * there is a state worth printing, so a shadow row, an empty or `done` state and a closed run's state leave the facts, the
 * snapshot id and the text as main's. A read that fails is an `unmeasured` fact, never an absent field: the registry
 * incarnation unreadable, the binding unreadable, the entries unreadable. An `absent` incarnation (a stampless writer) holds no
 * key, so no section. The run is the card's own binding read (`bindingsOf(id).card`), keyed as the door keys it: the open run,
 * or the newest bound run when it is terminal (its state is then not printable), else null.
 */
function workStateFactOf(
  deps: CardFactsDeps, id: string, stamp: ChildReclaimGeneration, binding: Incarnation | 'unmeasured',
): Fact<CardWorkState> | undefined {
  if (deps.workState === undefined || deps.workStateLive === undefined) return undefined;
  try { if (!deps.workStateLive()) return undefined; } catch { return undefined; }
  if (stamp.kind === 'absent') return undefined;
  if (stamp.kind === 'unreadable') return unmeasured(`${WORK_STATE_WHAT} (the registry incarnation)`);
  if (binding === 'unmeasured') return unmeasured(`${WORK_STATE_WHAT} (the session's runs)`);
  let run: WorkStateRun;
  let runId: number | null;
  try {
    const r = deps.coord.bindingsOf(id).card(binding);
    if (!r.ok) return unmeasured(`${WORK_STATE_WHAT} (the session's runs)`);
    run = r.openRun !== null ? { kind: 'open', id: r.openRun.id } : r.run !== null ? { kind: 'closed' } : { kind: 'none' };
    runId = r.openRun !== null ? r.openRun.id : r.run !== null ? r.run.id : null;
  } catch { return unmeasured(`${WORK_STATE_WHAT} (the session's runs)`); }
  let state: WorkState;
  try {
    const s = deps.workState(id, stamp.v, runId);
    if (!s.ok) return unmeasured(WORK_STATE_WHAT);
    state = s.state;
  } catch { return unmeasured(WORK_STATE_WHAT); }
  if (!workStatePrintable(state, run)) return undefined;
  return read({
    goal: state.goal, phase: state.phase, reason: state.reason,
    tried: state.tried.map((t) => ({ what: t.what, why: t.why })), artifacts: state.artifacts.map((a) => ({ label: a.label, ref: a.ref })),
    unreadable: state.unreadable,
  });
}

/** The history line's verb (C52). No read names a session's newest node yet (slug history-line-without-a-node). */
export const CARD_HISTORY: CardHistory = { verb: 'ccrc history describe', node: null };
/** The `now` that reads every open item whatever its hold (`itemsFor` leaves out an item held past its `now`): the gatherer
 *  then splits them by `operatorWasShown`, the hold's one rule, at the time of rendering. */
const HOLD_DISREGARDED = Number.MAX_SAFE_INTEGER;
const OUTSTANDING: ReadonlySet<string> = new Set(OUTSTANDING_DELIVERY_STATES);

const read = <T>(value: T): Fact<T> => ({ kind: 'read', value });
const unmeasured = (what: string): Fact<never> => ({ kind: 'unmeasured', what });
/** One read: its value, or `unmeasured` naming `what` when it answered a failure or threw. */
function attempt<T>(what: string, f: () => T | null): Fact<T> {
  try {
    const v = f();
    return v === null ? unmeasured(what) : read(v);
  } catch {
    return unmeasured(what);
  }
}

const cardItemOf = (i: ItemRow, held: boolean): CardItem => ({
  id: i.id, programme: i.program, kind: i.kind, state: i.state, neededBy: i.neededBy, at: i.raisedAt, text: itemPlainText(i.title),
  everTicked: i.tickedAt !== null, held,
});

/** The role read's ports: the store's two reads it makes, and the registry reads the card takes (`CardFactsDeps`). */
export type RoleReadDeps = Omit<CardFactsDeps, 'coord'> & { readonly coord: Pick<CoordStore, 'run' | 'openCoordinatorIds' | 'designationRead'> };
/** One session's role, its reason, the renderer it is drawn by, and the declared-intent fact, which is both a role input
 *  and a card field. */
export interface SessionRoleRead extends CardRole {
  readonly intent: Fact<boolean>;
  /** The designation this read made, for the identity of the generation lookups after it; `unmeasured` fails them closed. */
  readonly designation: DesignationFact | 'unmeasured';
  /** The registry incarnation this read made, so the card's later reads (the work state, Task 6) key by the same read. */
  readonly incarnation: ChildReclaimGeneration;
  /** The child mark this read made, so the card's note keys bind by the same read: the card reads the registry once. */
  readonly child: ChildMark | typeof CARD_REGISTRY_UNREAD;
}

/**
 * ONE ROLE READ (plan `w1a-timers.md` Task 4, slug one-role-read): the card and the timer set door (its cap by role) both
 * call it, so the role is assembled in one place. It reads the child mark, the registry incarnation and declared intent on
 * it, the child's run kind and the open claimants, then `cardRoleOf(roleFactsOf(…))` (L1) decides. A read that fails or
 * throws is kept apart (`CARD_REGISTRY_UNREAD`, an unreadable incarnation, `unmeasured` facts), never folded into "none".
 */
export async function sessionRoleRead(deps: RoleReadDeps, id: string): Promise<SessionRoleRead> {
  const { coord } = deps;
  let child: ChildMark | typeof CARD_REGISTRY_UNREAD;
  try { child = await deps.childMark(id); } catch { child = CARD_REGISTRY_UNREAD; }
  let incarnation: ChildReclaimGeneration;
  try { incarnation = await deps.incarnation(id); } catch { incarnation = { kind: 'unreadable' }; }

  const intent: Fact<boolean> = incarnation.kind === 'absent' ? read(false)
    : incarnation.kind === 'unreadable' ? unmeasured('declared coordinator intent (the registry incarnation)')
    : ((): Fact<boolean> => {
      let r: boolean | 'not-ready';
      try { r = deps.declaredIntent(id, incarnation.v); } catch { return unmeasured('declared coordinator intent'); }
      return r === 'not-ready' ? unmeasured('declared coordinator intent (the delegation checkpoint is not ready)') : read(r);
    })();

  const childRunKind = ((): RunKind | 'unmeasured' => {
    if (child === CARD_REGISTRY_UNREAD || child.kind !== 'child') return 'unmeasured';
    try {
      const r = coord.run(child.runId);
      return r.ok && r.run !== null ? r.run.kind : 'unmeasured';
    } catch { return 'unmeasured'; }
  })();
  let openCoordinators: ReadonlySet<string> | 'unmeasured';
  try { openCoordinators = new Set(coord.openCoordinatorIds()); } catch { openCoordinators = 'unmeasured'; }
  // The designation: an unmeasured read leaves the role unread, as an unlistable registry does (the card's unread arm).
  let designation: DesignationFact | 'unmeasured';
  try { designation = designationFactFrom(coord.designationRead()); } catch { designation = 'unmeasured'; }
  const role = cardRoleOf(child === CARD_REGISTRY_UNREAD || designation === 'unmeasured' ? CARD_REGISTRY_UNREAD : roleFactsOf(id, {
    child, childRunKind, openCoordinators, intentDeclared: intent.kind === 'read' ? intent.value : 'unmeasured', designation,
  }));
  return { ...role, intent, designation, incarnation, child };
}

/** One session's card facts, and the renderer its role is drawn by. `now` is the server's time of rendering: it is
 *  `CardFacts.at`, and the hold filter of `itemsFor` (an item still held is not yet shown to anyone). The role and the
 *  intent fact are `sessionRoleRead`'s. */
export async function gatherCardFacts(deps: CardFactsDeps, who: NoteKeysCaller, now: number):
  Promise<{ readonly facts: CardFacts; readonly renderer: CardRenderer }> {
  // The incarnation reads its own notes' programme keys (programme lifecycle W1 review, S3); a bare id compares the id alone.
  const id = typeof who === 'string' ? who : who.id;
  const { coord } = deps;
  const role = await sessionRoleRead(deps, id);
  const { intent, designation } = role;

  // The runs: the open runs it claims and the open runs it works, each read whole by its id for its state and kind.
  const bindings = coord.bindingsOf(id);
  const claimedOpen = attempt('the runs', () => { const r = bindings.claimant(); return r.ok ? r.siblings : null; });
  const workedOpen = attempt('the runs', () => { const r = bindings.worker(); return r.ok ? r.siblings : null; });
  const runs = attempt<readonly CardRun[]>('the runs', () => {
    if (claimedOpen.kind === 'unmeasured' || workedOpen.kind === 'unmeasured') return null;
    const ids = [...new Set([...claimedOpen.value, ...workedOpen.value].map((r) => r.id))].sort((a, b) => a - b);
    const out: CardRun[] = [];
    for (const runId of ids) {
      const r = coord.run(runId);
      if (!r.ok || r.run === null) return null;
      out.push({ id: runId, programme: r.run.program, wave: r.run.wave, waveOf: r.run.waveOf, state: r.run.state, planPath: null, kind: r.run.kind });
    }
    return out;
  });
  const claims = attempt<readonly CardClaim[]>('the claims', () => coord.activeClaims()
    .filter((c) => c.heldBy === id).map((c) => ({ id: c.id, paths: c.paths, runId: c.runId })));

  // Every open item, the hold disregarded, split by the hold's one rule: an item the operator is shown, and a held one,
  // which only the coordinator whose hold it is (the claimant of the item's run) sees, marked held (ruling F14).
  const allOpen = attempt('the open items', () => coord.itemsFor(null, HOLD_DISREGARDED).open);
  const claimedIds = new Set(claimedOpen.kind === 'read' ? claimedOpen.value.map((r) => r.id) : []);
  const shown = (i: ItemRow): boolean => operatorWasShown(i, now);
  const openItems: Fact<readonly CardItem[]> = allOpen.kind === 'unmeasured' ? allOpen : read(allOpen.value.flatMap((i) =>
    shown(i) ? [cardItemOf(i, false)] : i.runId !== null && claimedIds.has(i.runId) ? [cardItemOf(i, true)] : []));
  const itemsRaised: Fact<readonly CardItem[]> = allOpen.kind === 'unmeasured' ? unmeasured('the items you raised')
    : read(allOpen.value.filter((i) => i.raisedBy === id && shown(i)).map((i) => cardItemOf(i, false)));

  // The programmes: those of the session's open runs and of the items it raised, and, for a session that claims no open
  // run, the programme of the newest run in its series (C51: a coordinator between runs gets its programme's card).
  const ledger = ((): Fact<readonly CardProgramme[]> => {
    if (runs.kind === 'unmeasured' || claimedOpen.kind === 'unmeasured') return unmeasured('the programme ledger (its programmes are read from the runs)');
    if (openItems.kind === 'unmeasured') return unmeasured('the programme ledger (its open items)');
    const slugs = new Set(runs.value.map((r) => r.programme));
    if (itemsRaised.kind === 'read') for (const i of itemsRaised.value) slugs.add(i.programme);
    try {
      if (claimedOpen.value.length === 0) {
        // The newest run in the session's binding series (claimed or worked) gives the programme it is between runs of.
        const series = coord.bindingRunsOf(id);
        if (!series.ok) return unmeasured('the programme ledger (the runs it claimed)');
        const newest = [...series.runs].sort((a, b) => b.id - a.id)[0];
        if (newest !== undefined) {
          const r = coord.run(newest.id);
          if (!r.ok || r.run === null) return unmeasured('the programme ledger (the runs it claimed)');
          slugs.add(r.run.program);
        }
      }
      return read([...slugs].sort().map((slug): CardProgramme => {
        const g = coord.goalsFor(slug);
        // Each goal's `ratified` is its version's verdict (Overlord W1, portfolio B): the In short goal's is the pin's, each
        // definition-of-done line's the version that wrote the list (`doneWhenBy`), read through `ratificationOf`, with who
        // ratified it (review 2240 F8).
        const goalOf = (text: string, r: Ratification): CardGoal => (r.ratified ? { text, ratified: true, ratifiedBy: r.source.kind } : { text, ratified: false });
        const pinR = ratificationOf(g.pinRatification), doneR = ratificationOf(g.doneWhenRatification);
        const goals = [...(g.inShort === null ? [] : [goalOf(g.inShort, pinR)]), ...(g.doneWhen ?? []).map((text) => goalOf(text, doneR))];
        const decisions = g.modifications.map((m) => ({ at: m.at, text: m.ruling === null ? m.text : `${m.text} (ruling: ${m.ruling})` }));
        return { slug, goals, decisions, openItems: openItems.value.filter((i) => i.programme === slug) };
      }));
    } catch {
      return unmeasured('the programme ledger');
    }
  })();

  // One more than the card lists is read, so the card can say that more exist.
  const mailRead = attempt('the outstanding mail', () => coord.outstandingMailFor(id, CARD_MAIL_MAX + 1));
  const mailOutstanding: Fact<readonly CardMail[]> = mailRead.kind === 'unmeasured' ? mailRead : read(mailRead.value
    .slice(0, CARD_MAIL_MAX).map((m) => ({ deliveryId: m.deliveryId, fromId: m.fromId, at: m.at, subject: m.subject, parked: !OUTSTANDING.has(m.state) })));
  const mailMore = mailRead.kind === 'read' && mailRead.value.length > CARD_MAIL_MAX;

  // The notes: the identity's live ones (the identity is the session id: notes stay keyed by it, slug notes-keyed-by-session-id), each with what its key's row is now.
  // By the role read's own child mark, never a second registry read (`continuity-role-read.test.ts`: one read a card).
  const binding = await callerIncarnation(coord, id, async () => role.child);
  const keyOf = noteKeyReader(coord, who, deps.messages?.() ?? undefined, binding);
  const notes = attempt<readonly CardNote[]>('the notes', () => {
    const r = coord.liveNotes(id);
    return !r.ok ? null : r.notes.map((n) => ({
      id: n.id, at: n.at, kind: n.kind, key: noteKeyText(n.key), keyFact: noteKeyFact(keyOf(n.key), id, n.kind), waitsOn: n.waitsOn, next: n.next,
    }));
  });
  // The checkpoint: what the generation the live one replaced stored when the lane renewed it (the renewal act), read only
  // when that generation ended by a renewal (its outcome is `renewed`); a crash, a swap or a wake carries none. A read that
  // failed is `unmeasured`; no live generation, no stored checkpoint or another outcome is a read null.
  const checkpoint = ((): Fact<CardCheckpoint | null> => {
    const what = 'the checkpoint';
    try {
      if (designation === 'unmeasured') return unmeasured(what);
      const identity = identityOf(id, designation);
      const gens = coord.liveGenerations();
      if (!gens.ok) return unmeasured(what);
      const live = gens.rows.find((g) => g.identity === identity);
      if (live === undefined) return read(null);
      const c = coord.checkpointBefore(identity, live.id);
      if (!c.ok) return unmeasured(what);
      if (c.checkpoint === null || c.checkpoint.outcome !== 'renewed') return read(null);
      const { at, handover, notes: held, rulings } = c.checkpoint;
      return read({
        at,
        handover: handover === null ? null : {
          generation: handover.n, dropped: handover.dropped, cautions: handover.note.cautions, tone: handover.note.tone,
          threads: handover.note.threads.map((t) => ({ ref: noteKeyText(t.ref), waitsOn: t.waitsOn, next: t.next })),
        },
        notes: held.map((n) => ({ id: n.id, at: n.at, kind: n.kind, key: noteKeyText(n.key), waitsOn: n.waitsOn, next: n.next })),
        rulings: rulings.map((r) => ({ at: r.at, source: r.source, subject: r.subject, text: r.text })),
      });
    } catch {
      return unmeasured(what);
    }
  })();

  // The pending timers: the identity's, oldest due first, each note cut to its preview (the one cut, `timerPreview`). The
  // bound session's identity is the role, so its card lists the role's timers (Overlord W1); a rebind's pending body keeps its
  // own id. An unmeasured designation leaves the identity unknown, so the fact is unmeasured, as the checkpoint's is.
  const timers = attempt<readonly CardTimer[]>('your pending timers', () => {
    if (designation === 'unmeasured') return null;
    const r = coord.pendingTimersOf(identityOf(id, designation));
    return !r.ok ? null : r.rows.map((t) => ({ id: t.id, dueAt: t.dueAt, preview: timerPreview(t.note), runId: t.runId, programme: t.programme }));
  });

  // The unsettled operator messages (overlord-v1): asked of the store only when the Overlord's renderer draws the card, and
  // carried only on its facts, so every other card's facts, snapshot JSON and snapshot id are as they were (slug
  // card-messages-field-is-optional).
  const messages = role.renderer === 'overlord' ? overlordMessagesOf(deps.messages?.() ?? null) : undefined;

  // The character's name (delegated rulings PR 1): the name the operator saved for the character in force, read from the face
  // door's rows, and `null` when none is saved. Nothing defaults one, so a name reaches the card only once the operator saved
  // it. On the Overlord's card only, as `messages` is (slug card-messages-field-is-optional).
  const characterName = role.renderer === 'overlord'
    ? attempt<CardCharacterName>('your character name', () => ({ name: coord.faceNames().names[coord.faceSettings().character] ?? null }))
    : undefined;

  // The work state (collaboration section 3): present only while its row is Live and the state is worth printing, so every
  // other card's facts, snapshot JSON and snapshot id are main's (slug card-work-state-field-is-optional). The null card reads none.
  const workState = role.renderer === 'none' ? undefined : workStateFactOf(deps, id, role.incarnation, binding);

  return {
    renderer: role.renderer,
    facts: {
      sessionId: id, role: role.role, roleWhy: role.roleWhy, at: now, runs, ledger, claims, intent, itemsRaised, mailOutstanding, mailMore,
      notes, checkpoint, timers, history: read(CARD_HISTORY), ...(messages === undefined ? {} : { messages }),
      ...(characterName === undefined ? {} : { characterName }),
      ...(workState === undefined ? {} : { workState }),
    },
  };
}
