// L0 (imports only `shared/`): the plain-note text rule, one owner (spec
// `docs/superpowers/specs/2026-11-30-docs-section-comments-design.md` §6; plan SC1.2). A comment on a document section
// and a coordinator's answer pass it; R4's `admitComment` (the draft-review plan) calls it when R4 is built. It is
// `stripMultiline`, then a trim, then a bound counted in code points. It keeps no character set of its own: the set and
// its strips live in `unprintable.ts` alone.
import { stripMultiline } from './unprintable.js';

/** Why a note is refused: nothing is left after the strip and the trim, or more than `maxChars` code points are. */
export const NOTE_TEXT_REFUSALS = ['too-long', 'empty'] as const;
export type NoteTextRefusal = (typeof NOTE_TEXT_REFUSALS)[number];

/** The admitted text, or why not. */
export function admitNoteText(text: string, maxChars: number): { ok: true; text: string } | { ok: false; why: NoteTextRefusal } {
  const t = stripMultiline(text).trim();
  if (t === '') return { ok: false, why: 'empty' };
  if ([...t].length > maxChars) return { ok: false, why: 'too-long' };
  return { ok: true, text: t };
}
