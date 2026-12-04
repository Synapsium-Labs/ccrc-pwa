// The character's name field and its die (delegated rulings design 2026-12-02 sections 4.1, 4.2; plan `2026-12-03-dr-naming.md`
// Tasks 6 and 7). L4, context C5: it decides nothing. The roll is `rollName`'s (L0, pure), the check `parseCharacterName`'s (L0),
// the words `characterWords.ts`'s (L1), and every save `lib/character.ts`'s.
//
// Two parts:
//  - `NameField`, the field itself, controlled by its host: a plain text field, the die beside it, and the sentence under it
//    saying where the name in it came from. The Start form holds its value and saves it once Start succeeds (choice C6).
//  - `NameSave`, the field with its own Save: Settings › Appearance › Character and the one-time card use it. It saves through
//    `saveCharacterName`, so the name is applied only once the server stored it.
//
// THE DIE. Pool first (delegated rulings PR 13): it takes one of the character's unused pool names while the pool holds one,
// and rolls from the character's list only when it is empty. A pool name it shows is marked used as it shows it
// (`markPoolNameUsed`), and the die never waits on that answer. It never answers the name already in the field. It tumbles
// for a moment (`data-tumbling`), and the stylesheet turns the tumble off under `prefers-reduced-motion`.
import { useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { Button, TextInput } from '@overlord/ui';
import { parseCharacterName, type Character } from '../../../shared/face';
import { rollName, type Roll } from '../../../shared/faceNames';
import { NAME_FIELD_WORDS, capNameInput, dieCurrent, rolledNote } from '../fleet/characterWords';
import { markPoolNameUsed, saveCharacterName, useCharacterNames, type NameSaveOutcome } from '../lib/character';
import './overlord.css';

/** How long the die tumbles, in milliseconds. */
const TUMBLE_MS = 400;

export interface NameFieldProps {
  readonly character: Character;
  readonly value: string;
  readonly onValue: (value: string) => void;
  readonly disabled?: boolean;
  /** Drawn after the sentence (a Save button, a link). */
  readonly children?: ReactNode;
}

export function NameField({ character, value, onValue, disabled = false, children }: NameFieldProps): ReactNode {
  const id = useId();
  // The roll the die last answered (review 4858 F2): the rolled sentence is derived from it, shown only while the field still
  // holds that name, so a value set from outside (a re-seed, a switch of character) clears it with no flag to reset.
  const [rolledName, setRolledName] = useState<Roll | null>(null);
  const [tumbling, setTumbling] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => { if (timer.current !== null) clearTimeout(timer.current); }, []);
  const pool = useCharacterNames().pool[character] ?? [];

  const refused = parseCharacterName(value).kind === 'refused' && value.trim() !== '';
  const rolled = rolledName !== null && rolledName.name === value ? rolledName : null;
  const roll = (): void => {
    const r = rollName(character, pool.map((n) => n.name), dieCurrent(value), Math.random);
    onValue(r.name);
    setRolledName(r);
    const shown = r.from === 'pool' ? pool.find((n) => n.name === r.name) : undefined;
    if (shown !== undefined) void markPoolNameUsed(character, shown.id);
    setTumbling(true);
    if (timer.current !== null) clearTimeout(timer.current);
    timer.current = setTimeout(() => { timer.current = null; setTumbling(false); }, TUMBLE_MS);
  };

  return (
    <div className="name-field" data-name-field={character}>
      <label htmlFor={id} className="name-field-label">{NAME_FIELD_WORDS.label}</label>
      <div className="name-field-row">
        <TextInput
          id={id} value={value} disabled={disabled} autoComplete="off" spellCheck={false} aria-invalid={refused || undefined}
          onChange={(ev) => { onValue(capNameInput(ev.target.value)); setRolledName(null); }}
        />
        <Button
          variant="ghost" size="fit" className="name-field-die" aria-label={NAME_FIELD_WORDS.die} title={NAME_FIELD_WORDS.die}
          data-tumbling={tumbling ? '' : undefined} disabled={disabled} onClick={roll}
        >
          <span aria-hidden="true">{'⚄'}</span>
        </Button>
      </div>
      {/* A live region (F8): after a roll the focus stays on the die, so the sentence is announced politely. It is never
          unmounted, only its text changes. */}
      <p className="name-field-note" data-name-source={rolled?.from ?? 'typed'} aria-live="polite">
        {rolled !== null ? rolledNote(character, rolled.from) : NAME_FIELD_WORDS.typeOrRoll}
      </p>
      {/* The parser's refusal, where every name is typed (K1): the Start form and the field with its own Save draw the same
          sentence. It never holds Start. */}
      {refused && <NameRefused />}
      {children}
    </div>
  );
}

/** The one refusal sentence of a name, the parser's and the door's alike (the markup census holds one writer of a leaf). */
function NameRefused(): ReactNode {
  return <p className="name-field-note" role="alert" data-name-refused>{NAME_FIELD_WORDS.refused}</p>;
}

/** The field with its own Save, for a name that is saved as it stands (Settings, the one-time card). `endCard` ends the card
 *  with the save; `onSaved` runs once the server stored it. */
export function NameSave({ character, saved, endCard = false, onSaved, children }: {
  readonly character: Character;
  readonly saved: string;
  readonly endCard?: boolean;
  readonly onSaved?: () => void;
  readonly children?: ReactNode;
}): ReactNode {
  const [value, setValue] = useState(saved);
  const [busy, setBusy] = useState(false);
  const [outcome, setOutcome] = useState<NameSaveOutcome | null>(null);
  // A saved name that changes under the field (another device, a switch of character) replaces the draft.
  useEffect(() => { setValue(saved); setOutcome(null); }, [saved, character]);

  const parsed = parseCharacterName(value);
  const unchanged = parsed.kind === 'name' ? parsed.value === saved : parsed.kind === 'clear' && saved === '';
  const save = async (): Promise<void> => {
    setBusy(true);
    const o = await saveCharacterName(character, value, endCard);
    setBusy(false);
    setOutcome(o);
    if (o === 'saved') onSaved?.();
  };

  return (
    <NameField character={character} value={value} onValue={(v) => { setValue(v); setOutcome(null); }} disabled={busy}>
      <div className="name-field-actions">
        <Button
          variant="primary" size="fit" data-name-save disabled={busy || parsed.kind === 'refused' || (unchanged && !endCard)}
          onClick={() => { void save(); }}
        >
          {busy ? NAME_FIELD_WORDS.saving : NAME_FIELD_WORDS.save}
        </Button>
        {children}
      </div>
      {outcome === 'saved' && <p className="name-field-note" role="status">{NAME_FIELD_WORDS.saved}</p>}
      {/* The door's own refusal; the parser's is the field's (above), and Save is off while it stands. */}
      {outcome === 'refused' && parsed.kind !== 'refused' && <NameRefused />}
      {outcome === 'failed' && <p className="name-field-note" role="alert">{NAME_FIELD_WORDS.failed}</p>}
    </NameField>
  );
}
