// L3, context C3: what the store says about a note's key, read for one caller, kept as read (`KeyReading`): a row's fields,
// `absent`, or `unmeasured` for a read that failed or threw. It decides nothing: `noteKeyFact` (L1, `notes.ts`) does. The
// note door and the card's gatherer both read through it, so a key is measured one way wherever it is shown.
import type { CoordStore } from '../coord/store.js';
import { designationFactFrom, designationFactOf, type RoleFacts } from '../roleOf.js';
import type { OperatorModelStore } from '../operatorModel/store.js';
import type { NoteKey } from '../../../shared/continuity.js';
import type { KeyReading } from './notes.js';
import type { Incarnation } from '../coord/runBinding.js';
import { incarnationOfMark } from '../coord/runWire.js';
import { CARD_REGISTRY_UNREAD } from './card.js';
import type { ChildMark } from '../../../shared/api.js';

/** The store reads a key needs, declared by this consumer. */
export type NoteKeysCoord = Pick<CoordStore, 'claimsProgramme' | 'itemById' | 'run' | 'bindingsOf' | 'designationRead'>;

/** The caller's binding incarnation, from the registry's child mark exactly as `heldFor` reads it (`incarnationOfMark`): the
 *  fourth argument of `noteKeyReader`, which a worker's `thread` note on its run is read against. `unmeasured` when the
 *  registry could not say (the mark's read failed or threw), never an id-string guess: a reused session id must not own an
 *  earlier occupant's run. */
export async function callerIncarnation(
  coord: Pick<CoordStore, 'run'>, id: string, childMark: (id: string) => Promise<ChildMark | typeof CARD_REGISTRY_UNREAD>,
): Promise<Incarnation | 'unmeasured'> {
  try {
    const mark = await childMark(id);
    return mark === CARD_REGISTRY_UNREAD ? 'unmeasured' : incarnationOfMark(coord, id, mark);
  } catch { return 'unmeasured'; }
}
/** The private store's one read a `message` key needs: the row's session, never its text (C3). Declared as the store's own
 *  `messageSessionOf`, so no reader that returns a text can be handed in (`continuity-notes-message.test.ts`'s type test). */
export type NoteKeysMessages = Pick<OperatorModelStore, 'messageSessionOf'>;

/** A reader for one caller. `claimsProgramme` is asked once per slug, and the caller's open claimed runs once, through the
 *  binding's own reader (`bindingsOf(caller).claimant()`, ARCH-62), each remembered for the reader's life (one request), so
 *  a card of 200 notes reads the caller's runs once. `messages` is absent on a server without the private store: a `message`
 *  key then reads `unmeasured`, never `absent`. */
/** The caller's incarnation (programme lifecycle W1 review, S3): `claimsProgramme` compares the uuid with the programme's
 *  binding, so a reused session id owns nothing. A bare id is an unattributed reader (a test), compared by the id alone. */
export type NoteKeysCaller = string | { readonly id: string; readonly uuid: string | null };
export function noteKeyReader(
  coord: NoteKeysCoord, who: NoteKeysCaller, messages?: NoteKeysMessages, incarnation?: Incarnation | 'unmeasured',
): (key: NoteKey) => KeyReading {
  const caller = typeof who === 'string' ? who : who.id;
  const callerUuid = typeof who === 'string' ? null : who.uuid;
  const claims = new Map<string, boolean | 'unmeasured'>();
  const claimsOf = (slug: string): boolean | 'unmeasured' => {
    let v = claims.get(slug);
    if (v === undefined) {
      try { v = coord.claimsProgramme(caller, slug, callerUuid); } catch { v = 'unmeasured'; }
      claims.set(slug, v);
    }
    return v;
  };
  let claimed: ReadonlySet<number> | 'unmeasured' | undefined;
  const claimedRuns = (): ReadonlySet<number> | 'unmeasured' => {
    if (claimed === undefined) {
      try {
        const r = coord.bindingsOf(caller).claimant();
        claimed = r.ok ? new Set(r.siblings.map((s) => s.id)) : 'unmeasured';
      } catch { claimed = 'unmeasured'; }
    }
    return claimed;
  };
  // The runs the caller works, by its incarnation, read once and only when a fact asks (a `thread` note on a run it does not
  // claim). A reader given no incarnation (a bare-id test caller) has no worker arm; `unmeasured` stays unmeasured.
  let worked: ReadonlySet<number> | 'unmeasured' | undefined;
  const workedRuns = (): ReadonlySet<number> | 'unmeasured' => {
    if (worked === undefined) {
      if (incarnation === undefined) worked = new Set();
      else if (incarnation === 'unmeasured') worked = 'unmeasured';
      else {
        try {
          const r = coord.bindingsOf(caller).worker({ incarnation });
          worked = r.ok ? new Set(r.siblings.map((s) => s.id)) : 'unmeasured';
        } catch { worked = 'unmeasured'; }
      }
    }
    return worked;
  };
  let designation: RoleFacts['designation'] | 'unmeasured' | undefined;
  const callerDesignation = (): RoleFacts['designation'] | 'unmeasured' => {
    if (designation === undefined) {
      try {
        const d = designationFactFrom(coord.designationRead());
        designation = d === 'unmeasured' ? 'unmeasured' : designationFactOf(caller, d);
      } catch { designation = 'unmeasured'; }
    }
    return designation;
  };
  const messageRow = (id: number): { readonly sessionId: string } | 'absent' | 'unmeasured' => {
    if (messages === undefined) return 'unmeasured';
    try {
      const r = messages.messageSessionOf(id);
      return r.kind === 'measured' ? r.value : 'unmeasured';
    } catch { return 'unmeasured'; }
  };
  return (key) => {
    switch (key.kind) {
      case 'programme':
        return { kind: 'programme', claims: claimsOf(key.slug) };
      case 'item': {
        let row: ReturnType<NoteKeysCoord['itemById']>;
        try { row = coord.itemById(key.id); } catch { return { kind: 'item', item: 'unmeasured' }; }
        if (row === null) return { kind: 'item', item: 'absent' };
        const item = { state: row.state, raisedBy: row.raisedBy, program: row.program, claimsProgramme: claimsOf(row.program) };
        return { kind: 'item', item };
      }
      case 'run': {
        let r: ReturnType<NoteKeysCoord['run']>;
        try { r = coord.run(key.id); } catch { return { kind: 'run', run: 'unmeasured' }; }
        if (!r.ok) return { kind: 'run', run: 'unmeasured' };
        if (r.run === null) return { kind: 'run', run: 'absent' };
        const mine = claimedRuns();
        return { kind: 'run', run: {
          state: r.run.state, claimedByCaller: mine === 'unmeasured' ? 'unmeasured' : mine.has(key.id),
          workedByCaller: () => { const w = workedRuns(); return w === 'unmeasured' ? 'unmeasured' : w.has(key.id); },
        } };
      }
      case 'message':
        return { kind: 'message', message: messageRow(key.id), callerDesignation: callerDesignation() };
    }
  };
}
