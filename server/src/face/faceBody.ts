// The face door's body, decided (delegated rulings design 2026-12-02 section 4.4; plan `2026-12-03-dr-naming.md` Task 3). L1,
// context C6: pure, no store, no reply. `POST /api/face` carries any of three fields, `character`, `name: {character, value}`
// and `nameCard: 'ended'`, and at least one. Each is narrowed once here, by the L0 vocabulary (`isCharacter`,
// `parseCharacterName`), and the route acts on the answer, writing every field it carries in one transaction (choice C7).
// A body that carries none of the three is refused `character`, as the door refused one before the name existed.
import { isCharacter, parseCharacterName, type Character, type ParsedCharacterName } from '../../../shared/face.js';

/** What one `POST /api/face` changes: each field only when the body carried it. */
export interface FaceChange {
  readonly character?: Character;
  readonly name?: { readonly character: Character; readonly parsed: ParsedCharacterName & { kind: 'name' | 'clear' } };
  readonly nameCard?: 'ended';
}

/** The decision: a change, or the one field the refusal names (`bad-request` with that detail). */
export type FacePostDecision =
  | { readonly kind: 'change'; readonly change: FaceChange }
  | { readonly kind: 'refused'; readonly detail: 'character' | 'name' | 'nameCard' };

const refused = (detail: 'character' | 'name' | 'nameCard'): FacePostDecision => ({ kind: 'refused', detail });

export function decideFacePost(body: unknown): FacePostDecision {
  if (typeof body !== 'object' || body === null) return refused('character');
  const b = body as { character?: unknown; name?: unknown; nameCard?: unknown };
  let change: { character?: Character; name?: FaceChange['name']; nameCard?: 'ended' } = {};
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
  if (change.character === undefined && change.name === undefined && change.nameCard === undefined) return refused('character');
  return { kind: 'change', change };
}
