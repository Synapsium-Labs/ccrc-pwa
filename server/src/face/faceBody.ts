// The face door's body, decided (delegated rulings design 2026-12-02 section 4.4; plan `2026-12-03-dr-naming.md` Task 3). L1,
// context C6: pure, no store, no reply. `POST /api/face` carries any of three fields, `character`, `name: {character, value}`
// and `nameCard: 'ended'`, and at least one. Each is narrowed once here, by the L0 vocabulary (`isCharacter`,
// `parseCharacterName`), and the route acts on the answer, writing every field it carries in one transaction (choice C7).
// A body that carries none of the three is refused `character`, as the door refused one before the name existed.
// The name pool (delegated rulings PR 13) adds a fourth, `poolUsed: <id>`: the pool row the console's die has just shown,
// marked used in the same transaction as the rest of the body. It is a change alone, since the die posts it as it shows the
// name and never waits on the answer.
import { isCharacter, parseCharacterName, type Character, type ParsedCharacterName } from '../../../shared/face.js';

/** What one `POST /api/face` changes: each field only when the body carried it. */
export interface FaceChange {
  readonly character?: Character;
  readonly name?: { readonly character: Character; readonly parsed: ParsedCharacterName & { kind: 'name' | 'clear' } };
  readonly nameCard?: 'ended';
  /** The pool row the die showed, by its id. */
  readonly poolUsed?: number;
}

type FaceField = 'character' | 'name' | 'nameCard' | 'poolUsed';

/** The decision: a change, or the one field the refusal names (`bad-request` with that detail). */
export type FacePostDecision =
  | { readonly kind: 'change'; readonly change: FaceChange }
  | { readonly kind: 'refused'; readonly detail: FaceField };

const refused = (detail: FaceField): FacePostDecision => ({ kind: 'refused', detail });

export function decideFacePost(body: unknown): FacePostDecision {
  if (typeof body !== 'object' || body === null) return refused('character');
  const b = body as { character?: unknown; name?: unknown; nameCard?: unknown; poolUsed?: unknown };
  let change: { character?: Character; name?: FaceChange['name']; nameCard?: 'ended'; poolUsed?: number } = {};
  if (b.character !== undefined) {
    if (!isCharacter(b.character)) return refused('character');
    change = { ...change, character: b.character };
  }
  if (b.name !== undefined) {
    if (typeof b.name !== 'object' || b.name === null) return refused('name');
    const n = b.name as { character?: unknown; value?: unknown };
    if (!isCharacter(n.character)) return refused('name');
    const parsed = parseCharacterName(n.value);
    if (parsed.kind === 'refused') return refused('name');
    change = { ...change, name: { character: n.character, parsed } };
  }
  if (b.nameCard !== undefined) {
    if (b.nameCard !== 'ended') return refused('nameCard');
    change = { ...change, nameCard: 'ended' };
  }
  if (b.poolUsed !== undefined) {
    if (typeof b.poolUsed !== 'number' || !Number.isSafeInteger(b.poolUsed) || b.poolUsed < 1) return refused('poolUsed');
    change = { ...change, poolUsed: b.poolUsed };
  }
  if (change.character === undefined && change.name === undefined && change.nameCard === undefined && change.poolUsed === undefined) {
    return refused('character');
  }
  return { kind: 'change', change };
}
