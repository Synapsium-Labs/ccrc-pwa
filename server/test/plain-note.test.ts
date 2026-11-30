// The plain-note text rule (spec 2026-11-30-docs-section-comments-design.md §6 and §9; plan SC1.2): `admitNoteText` is
// `stripMultiline`, then a trim, then a bound of 1 to `maxChars` characters (code points). A comment and a coordinator's
// answer pass it; R4's `admitComment` calls it when R4 is built, so the rule has one owner. It composes the shared strip
// and keeps no set of its own: a bespoke strip here is a second definition of the unprintable set.
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { admitNoteText } from '../../shared/plainNote.js';
import { DOC_COMMENT_TEXT_MAX } from '../../shared/docComments.js';

const HOME = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../shared/plainNote.ts');

describe('admitNoteText', () => {
  it('removes NUL, an escape, C1, U+202E and U+200B, and keeps a tab and a newline', () => {
    expect(admitNoteText('a\u0000b\u001bc\u0085d‮e​f\tg\nh', 2000)).toEqual({ ok: true, text: 'abcdef\tg\nh' });
  });
  it('turns CRLF and a lone CR into a newline, as stripMultiline does', () => {
    expect(admitNoteText('one\r\ntwo\rthree', 2000)).toEqual({ ok: true, text: 'one\ntwo\nthree' });
  });
  it('trims the ends after the strip', () => {
    expect(admitNoteText('​  \n hello \t\n', 2000)).toEqual({ ok: true, text: 'hello' });
  });
  it('refuses a text that is only spaces, newlines or removed characters', () => {
    expect(admitNoteText('   ', 2000)).toEqual({ ok: false, why: 'empty' });
    expect(admitNoteText(' \n\t ​‮ ', 2000)).toEqual({ ok: false, why: 'empty' });
    expect(admitNoteText('', 2000)).toEqual({ ok: false, why: 'empty' });
  });
  it('bounds by code points after the strip: 2000 pass, 2001 refuse', () => {
    expect(DOC_COMMENT_TEXT_MAX).toBe(2000);
    expect(admitNoteText('x'.repeat(2000), DOC_COMMENT_TEXT_MAX)).toEqual({ ok: true, text: 'x'.repeat(2000) });
    expect(admitNoteText('x'.repeat(2001), DOC_COMMENT_TEXT_MAX)).toEqual({ ok: false, why: 'too-long' });
    expect(admitNoteText('😀'.repeat(2000), DOC_COMMENT_TEXT_MAX).ok).toBe(true);
    expect(admitNoteText(`${'x'.repeat(2000)}​​`, DOC_COMMENT_TEXT_MAX).ok).toBe(true);
  });
  it('composes the shared strip: it imports stripMultiline from unprintable.ts and spells no character set', () => {
    const src = readFileSync(HOME, 'utf8');
    expect(/import\s*\{[^}]*\bstripMultiline\b[^}]*\}\s*from\s*'\.\/unprintable\.js'/.test(src)).toBe(true);
    expect(/\bstripMultiline\(/.test(src)).toBe(true);
    expect(/\\u[0-9a-fA-F]{4}|\\p\{|\\x[0-9a-fA-F]{2}/.test(src), 'a character class or escape in plainNote.ts').toBe(false);
  });
});
