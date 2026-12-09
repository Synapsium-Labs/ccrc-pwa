// Section comments SC4.2: the composer's words and deciders (`docs/comments/commentWords.ts`, L1) and the readers of the four
// answers (`commentWire.ts`, L1). Fixture words only.
import { describe, expect, it } from 'vitest';
import { DOC_COMMENT_REQUEST_ID_RE, DOC_COMMENT_TEXT_MAX, type DocCommentListRow } from '../../shared/docComments';
import type { DocPin } from '../../shared/docs';
import { DOC_COMMENT_REFUSALS } from '../../shared/refusal';
import { createApi } from '../src/lib/api';
import { DOCS_RENDER_GATE_BYTES } from '../src/lib/markdownLimits';
import type { RenderedHeading } from '../src/lib/renderTree';
import {
  COMMENT_TEXT, commentOffer, counterLine, destinationView, draftAcrossVersions, draftKey, draftNoteFor, draftVersion, headingPath, sectionDigest,
  sectionSource,
  textDigest, withoutSpentId, type Draft, explicitHeading, headingChoices, listLabels, mintRequestId,
  maybeSecondComment, notifyOffered, outcomeUnknown, parseSectionKey, readDraft, recordAfterAnswer, sectionKey, refusalSentence, sendRefusalSentence, sentLine, withUnknown,
} from '../src/docs/comments/commentWords';
import {
  UNREACHABLE, destinationQuery, listQuery, readDestination, readList, readNotify, readReceipt,
} from '../src/docs/comments/commentWire';

const COMMIT = 'a1b2c3d4e5f60718293a4b5c6d7e8f9012345678';
const PIN: DocPin = { kind: 'committed', commit: COMMIT, servedRef: 'refs/heads/main', section: 'specs', path: 'a.md' };
const H = (line: number, label: string, id: string | null = null, lineEnd = line): RenderedHeading => ({ id, level: 2, line, lineEnd, label });

const ROW: DocCommentListRow = {
  id: 1, project: 'project-a', pin: PIN as DocCommentListRow['pin'], line: 3, lineEnd: 3, level: 2, label: 'Intro', programme: 'programme-a',
  state: 'queued', at: 1, readAt: null, answeredAt: null, erasedAt: null, text: 't', answer: null, sentTo: 'lane-a', coordinator: 'lane-a',
  programmeEnded: false,
};

describe('commentOffer (spec section 3 table)', () => {
  const base = {
    place: 'project' as const, path: 'docs/a.md', bytes: 10, body: 'reader' as const, fileOk: true, sectionTakesComments: true,
  };
  it('offers nothing on a docs-folder page: an outside folder has no git version', () => {
    expect(commentOffer({ ...base, place: 'folder' })).toEqual({ offered: false });
  });
  it('offers nothing in a section that takes no comments, a programme ledger or task note (spec 2026-12-03 N16)', () => {
    expect(commentOffer({ ...base, sectionTakesComments: false })).toEqual({ offered: false });
    expect(commentOffer({ ...base, sectionTakesComments: true })).toEqual({ offered: true });
  });
  it('offers a Markdown reader render, up to the render gate and not one byte over', () => {
    expect(commentOffer(base)).toEqual({ offered: true });
    expect(commentOffer({ ...base, bytes: DOCS_RENDER_GATE_BYTES })).toEqual({ offered: true });
    expect(commentOffer({ ...base, bytes: DOCS_RENDER_GATE_BYTES + 1 })).toEqual({ offered: false });
  });
  it('offers nothing for another body, another type or a file that did not open', () => {
    expect(commentOffer({ ...base, body: 'other' })).toEqual({ offered: false });
    expect(commentOffer({ ...base, body: null })).toEqual({ offered: false });
    for (const path of ['a.html', 'a.pdf', 'a.png', 'a.md.txt']) expect(commentOffer({ ...base, path })).toEqual({ offered: false });
    expect(commentOffer({ ...base, fileOk: false })).toEqual({ offered: false });
  });
});

describe('destinationView', () => {
  it('is ready with a programme and a coordinator', () => {
    expect(destinationView({ ok: true, value: { programme: 'programme-a', coordinator: 'lane-a' } }))
      .toEqual({ s: 'ready', programme: 'programme-a', coordinator: 'lane-a' });
  });
  it('says "Comments need sign-in" while sign-in is dark or absent', () => {
    for (const word of ['auth-off', 'unauthenticated']) {
      expect(destinationView({ ok: false, word })).toEqual({ s: 'off', why: COMMENT_TEXT.needSignIn });
    }
    expect(COMMENT_TEXT.needSignIn).toBe('Comments need sign-in');
  });
  it('gives every other word its sentence, the ambiguous owner its programmes', () => {
    expect(destinationView({ ok: false, word: 'document-unowned' })).toEqual({ s: 'off', why: 'No programme owns this document.' });
    const v = destinationView({ ok: false, word: 'owner-ambiguous', programmes: ['programme-a', 'programme-b'] });
    expect(v.s === 'off' && v.why).toContain('programme-a, programme-b');
  });
});

describe('refusal sentences', () => {
  it('has a sentence for every refusal word of the doors', () => {
    for (const word of Object.keys(DOC_COMMENT_REFUSALS)) {
      const s = refusalSentence(word);
      expect(s, word).not.toMatch(/^The server refused this/);
      expect(s.length).toBeGreaterThan(10);
    }
    for (const word of ['no-coordinator', 'programme-ended', 'programme-unknown', 'programme-provisional', 'key-conflict', 'too-large', 'too-many',
      'auth-off', 'unauthenticated', 'bad-request', 'not-found', 'unavailable', 'unreachable', 'unreadable']) {
      expect(refusalSentence(word), word).not.toMatch(/^The server refused this/);
    }
  });
  it('names an unknown word plainly', () => {
    expect(refusalSentence('brand-new')).toBe('The server refused this (brand-new).');
  });
  it('writes the spec sentences', () => {
    expect(refusalSentence('version-moved')).toBe('The document changed since you opened it. Open it again to comment.');
    expect(refusalSentence('not-queued')).toBe('This comment has been read already, or its words were erased.');
    expect(refusalSentence('too-many')).toBe('Too many comments are waiting right now. Try again later.');
  });
  it('too-large is about the document, never the comment, and does not suggest shortening (A1)', () => {
    const s = refusalSentence('too-large');
    expect(s).toBe('This document is larger than the comment door reads, so no comment can be sent on it.');
    expect(s).toContain('document');
    expect(s).not.toMatch(/shorten|shorter|fewer/i);
    expect(s).not.toMatch(/^The comment is too large/);
  });
  it('a send refusal adds that nothing was sent and the text is kept', () => {
    expect(sendRefusalSentence('empty')).toMatch(/ Nothing was sent; your text is kept\.$/);
  });
  it('a word the server answered keeps "Nothing was sent", whatever it is', () => {
    for (const word of ['version-moved', 'unavailable', 'too-many', 'key-conflict', 'owner-changed', 'brand-new']) {
      expect(outcomeUnknown(word), word).toBe(false);
      expect(sendRefusalSentence(word), word).toContain('Nothing was sent; your text is kept.');
    }
  });
  it('the two words the client makes itself leave the outcome unknown, and are never told as "nothing was sent"', () => {
    for (const word of ['unreachable', 'unreadable']) {
      expect(outcomeUnknown(word), word).toBe(true);
      const s = sendRefusalSentence(word);
      expect(s, word).toContain('It is not known whether the comment was sent.');
      expect(s, word).toContain('Your text is kept, and sending it unchanged cannot make a second comment.');
      expect(s, word).not.toContain('Nothing was sent');
    }
  });
  it('says an edit after an unknown outcome may be a second comment, only while the edit stands', () => {
    const sent = [{ text: 'a', key: 'k' }];
    expect(COMMENT_TEXT.maybeSecond).toBe('The earlier send may have arrived, so this may be a second comment.');
    expect(COMMENT_TEXT.checkAgain).toBe('Check again');
    expect(maybeSecondComment([], { text: 'b', key: 'k' })).toBe(false);
    expect(maybeSecondComment(sent, { text: 'a', key: 'k' })).toBe(false);
    expect(maybeSecondComment(sent, { text: 'b', key: 'k' })).toBe(true);
    expect(maybeSecondComment(sent, { text: 'a', key: 'k2' })).toBe(true);
    expect(maybeSecondComment(sent, null)).toBe(true);
    // Two unknown sends: the current content equals one and differs from the other, so a send may still be a second comment.
    const two = withUnknown(withUnknown(sent, { text: 'b', key: 'k' }), { text: 'b', key: 'k' });
    expect(two).toHaveLength(2);
    expect(maybeSecondComment(two, { text: 'b', key: 'k' })).toBe(true);
  });
  it('keeps one entry for identical text and section, carrying the newest request id', () => {
    const first = withUnknown([], { text: 'a', key: 'k', requestId: 'id-one' });
    expect(first).toEqual([{ text: 'a', key: 'k', requestId: 'id-one' }]);
    const again = withUnknown(first, { text: 'a', key: 'k', requestId: 'id-two' });
    expect(again).toEqual([{ text: 'a', key: 'k', requestId: 'id-two' }]);
    // Another section or other words is another entry.
    expect(withUnknown(again, { text: 'a', key: 'k2', requestId: 'id-three' })).toHaveLength(2);
    // The same send again changes nothing.
    expect(withUnknown(again, { text: 'a', key: 'k', requestId: 'id-two' })).toBe(again);
  });
  describe('the record a send\'s answer leaves (recordAfterAnswer)', () => {
    const before = [{ text: 'a', key: 'k', requestId: 'id-a' }];
    const withSend = withUnknown(before, { text: 'b', key: 'k', requestId: 'id-b' });
    it('an accepted send clears the record, open or closed', () => {
      expect(recordAfterAnswer({ ok: true }, before, withSend, 'id-b', true)).toBeNull();
      expect(recordAfterAnswer({ ok: true }, before, withSend, 'id-b', false)).toBeNull();
    });
    it('an unknown outcome keeps the send\'s entry, open or closed', () => {
      expect(recordAfterAnswer({ ok: false, word: 'unreachable' }, before, withSend, 'id-b', true)).toBe(withSend);
      expect(recordAfterAnswer({ ok: false, word: 'unreadable' }, before, withSend, 'id-b', false)).toBe(withSend);
    });
    it('a refusal the server answered drops the send\'s entry for an open composer', () => {
      expect(recordAfterAnswer({ ok: false, word: 'version-moved' }, before, withSend, 'id-b', true)).toBe(before);
    });
    it('a closed composer\'s refusal never removes an entry: another opening may have sent the same id (review 4679 F1)', () => {
      expect(recordAfterAnswer({ ok: false, word: 'unavailable' }, before, withSend, 'id-b', false)).toBe(withSend);
      // Re-sent unchanged by a later opening, the entry was already there before this send: it stays.
      expect(recordAfterAnswer({ ok: false, word: 'too-many' }, withSend, withSend, 'id-b', false)).toBe(withSend);
    });
    it('key-conflict spends the id, open or closed, and keeps the entry without it', () => {
      const unknownB = recordAfterAnswer({ ok: false, word: 'unreachable' }, before, withSend, 'id-b', true)!;
      expect(recordAfterAnswer({ ok: false, word: 'key-conflict' }, unknownB, unknownB, 'id-b', true)).toEqual([before[0], { text: 'b', key: 'k' }]);
      expect(recordAfterAnswer({ ok: false, word: 'key-conflict' }, before, withSend, 'id-b', false)).toEqual([before[0], { text: 'b', key: 'k' }]);
    });
  });
});

describe('headingChoices and explicitHeading', () => {
  it('shows "line N" for a repeated title and a name for an empty one', () => {
    const c = headingChoices([H(1, 'Intro'), H(5, 'Intro'), H(9, 'Plan'), H(12, '')]);
    expect(c.map((x) => x.text)).toEqual(['Intro (line 1)', 'Intro (line 5)', 'Plan', '(untitled, line 12)']);
    expect(c.map((x) => x.key)).toEqual(['1-1', '5-5', '9-9', '12-12']);
  });
  it('keys a Setext heading by both lines', () => {
    expect(headingChoices([H(4, 'Title', null, 5)])[0]!.key).toBe('4-5');
  });
  it('matches the raw and the percent-encoded id and nothing else', () => {
    const hs = [H(1, 'A', 'intro'), H(3, 'B', 'a b'), H(5, 'C', null)];
    expect(explicitHeading('intro', hs)).toBe(hs[0]);
    expect(explicitHeading('a%20b', hs)).toBe(hs[1]);
    expect(explicitHeading('a b', hs)).toBe(hs[1]);
    expect(explicitHeading('nope', hs)).toBeNull();
    expect(explicitHeading('%E0%A4%A', hs)).toBeNull();
    expect(explicitHeading(null, hs)).toBeNull();
    expect(explicitHeading('', hs)).toBeNull();
    expect(explicitHeading('c', hs)).toBeNull();
  });
});

describe('request ids, draft keys and drafts', () => {
  it('mints 22 base64url characters that pass the request id grammar', () => {
    const id = mintRequestId((n) => new Uint8Array(n).fill(255));
    expect(id).toHaveLength(22);
    expect(id).toMatch(DOC_COMMENT_REQUEST_ID_RE);
    expect(mintRequestId((n) => crypto.getRandomValues(new Uint8Array(n)))).toMatch(/^[A-Za-z0-9_-]{22}$/);
  });
  it('keys a draft by the project and the document\'s place, its pin less the version: no commit, no lines, no words (D-9281)', () => {
    const k = draftKey('project-a', PIN);
    expect(k.startsWith('docs-comment-draft:')).toBe(true);
    expect(k).not.toContain(COMMIT);
    expect(k).not.toMatch(/:\d+-\d+$/);
    expect(draftKey('project-a', { ...PIN, commit: 'b'.repeat(40) } as DocPin), 'a new commit: the same key').toBe(k);
    expect(draftKey('project-a', { ...PIN, servedRef: 'refs/heads/other' } as DocPin), 'another ref').not.toBe(k);
    expect(draftKey('project-a', { ...PIN, path: 'b.md' } as DocPin), 'another path').not.toBe(k);
    const draft = (head: string, fp: string): DocPin => ({ kind: 'draft', branch: 'topic', head, section: 'specs', path: 'a.md', fp });
    expect(draftKey('project-a', draft('c'.repeat(40), 'd'.repeat(64))), "a draft page's new head and bytes: the same key")
      .toBe(draftKey('project-a', draft('e'.repeat(40), 'f'.repeat(64))));
    expect(draftKey('project-a', draft('c'.repeat(40), 'd'.repeat(64))), 'a draft page and a committed one').not.toBe(k);
    // The version is the value's: the pin's whole key, its commit included.
    expect(draftVersion(PIN)).toContain(COMMIT);
    expect(draftVersion({ ...PIN, commit: 'b'.repeat(40) } as DocPin)).not.toBe(draftVersion(PIN));
  });
  it('keys two checkouts of one repository apart: equal pins in two projects are two drafts (review 4679 M4)', () => {
    expect(draftKey('project-b', PIN)).not.toBe(draftKey('project-a', PIN));
    // A project name that ends like another's never meets it: the project and the pin are joined by a character neither holds.
    expect(draftKey('project-a', PIN)).toContain('project-a\u0000');
  });
  it('names a section by its lines alone, and reads the name back', () => {
    expect(sectionKey(3, 4)).toBe('3-4');
    expect(sectionKey(3, 3)).not.toBe(sectionKey(3, 4));
    expect(parseSectionKey('3-4')).toEqual({ line: 3, lineEnd: 4 });
    expect(parseSectionKey('')).toBeNull();
    expect(parseSectionKey('x-4')).toBeNull();
  });
  it('says plainly that a restored section is the one chosen before', () => {
    expect(COMMENT_TEXT.draftSection).toBe('Kept from before: this comment goes to the section chosen then. You can change it.');
  });
  it('says, when more than one section reads the same, that the person should check the section, never that it is the one chosen then', () => {
    // True whether two sections still read the same or a later commit left one (review 5530 F1: the mark is kept until a pick).
    expect(COMMENT_TEXT.draftTwin).toBe(
      'Kept from before: this section was a guess, because more than one section read the same as the one chosen then. '
      + 'Check that this is the section you mean.');
    expect(COMMENT_TEXT.draftTwin).not.toContain('goes to the section chosen then');
  });
  it('reads a saved draft only when it is well formed, field by field', () => {
    const id = mintRequestId((n) => new Uint8Array(n).fill(7));
    const lines = { line: 5, lineEnd: 6 };
    const u = [{ text: 'a', key: '5-6' }];
    const full = {
      text: 'hello', lines, attempt: { requestId: id, text: 'hello', lines }, unknown: u, version: 'v-1', digest: '5:0000abcd', path: ['Intro'],
      twin: true,
    };
    expect(readDraft(JSON.stringify(full))).toEqual(full);
    expect(readDraft(JSON.stringify({ text: 'hello', path: null, twin: false })))
      .toEqual({ text: 'hello', lines: null, attempt: null, unknown: [], version: null, digest: null, path: null, twin: false });
    // The heading path is part of the shape (review 4775 F2): a value without one, or with a malformed one, is an older or a broken
    // shape, and is not read at all.
    expect(readDraft(JSON.stringify({ text: 'hello', twin: false })), 'an older shape, with no heading path').toBeNull();
    // So is the several-match mark (review 4798 F2): a value without it, or with one that is not a boolean, is not read.
    expect(readDraft(JSON.stringify({ text: 'hello', path: null })), 'an older shape, with no mark').toBeNull();
    expect(readDraft(JSON.stringify({ ...full, twin: 'yes' }))).toBeNull();
    expect(readDraft(JSON.stringify({ ...full, path: 'Intro' }))).toBeNull();
    expect(readDraft(JSON.stringify({ ...full, path: ['Intro', 3] }))).toBeNull();
    expect(readDraft(JSON.stringify({ ...full, version: 3, digest: {} }))).toMatchObject({ version: null, digest: null });
    expect(readDraft(JSON.stringify({ ...full, unknown: [{ text: 'a', key: '5-6', earlier: true }, { text: 'b', key: '5-6', earlier: 'yes' }] }))?.unknown)
      .toEqual([{ text: 'a', key: '5-6', earlier: true }, { text: 'b', key: '5-6' }]);
    expect(readDraft(JSON.stringify({ ...full, lines: 'x' }))?.lines).toBeNull();
    expect(readDraft(JSON.stringify({ ...full, lines: { line: 'a', lineEnd: 1 } }))?.lines).toBeNull();
    expect(readDraft(JSON.stringify({ ...full, attempt: { requestId: 'x', text: 'hello', lines } }))?.attempt).toBeNull();
    expect(readDraft(JSON.stringify({ ...full, attempt: { requestId: id, text: 3, lines } }))?.attempt).toBeNull();
    expect(readDraft(JSON.stringify({ ...full, attempt: { requestId: id, text: 'hello', lines: null } }))?.attempt).toBeNull();
    expect(readDraft(JSON.stringify({ ...full, unknown: 'x' }))?.unknown).toEqual([]);
    expect(readDraft(JSON.stringify({ ...full, unknown: [null, 3, { text: 1, key: 'k' }, { text: 'a', key: '5-6' }] }))?.unknown).toEqual(u);
    expect(readDraft(null)).toBeNull();
    expect(readDraft('not json')).toBeNull();
    expect(readDraft('3')).toBeNull();
    expect(readDraft(JSON.stringify({ text: 3 }))).toBeNull();
  });
  it('reads an unknown send\'s own request id when it passes the grammar, and an entry without one or with a bad one as before', () => {
    const id = mintRequestId((n) => new Uint8Array(n).fill(9));
    const unknown = [
      { text: 'a', key: '5-6', requestId: id },
      { text: 'b', key: '5-6' },
      { text: 'c', key: '5-6', requestId: 'not an id' },
      { text: 'd', key: '5-6', requestId: 3 },
    ];
    expect(readDraft(JSON.stringify({ text: 'hello', unknown, path: null, twin: false }))?.unknown).toEqual([
      { text: 'a', key: '5-6', requestId: id },
      { text: 'b', key: '5-6' },
      { text: 'c', key: '5-6' },
      { text: 'd', key: '5-6' },
    ]);
  });
  it('counts the characters left by the text rule, in code points', () => {
    expect(counterLine('')).toBe(`${DOC_COMMENT_TEXT_MAX} left`);
    expect(counterLine('  ab  ')).toBe(`${DOC_COMMENT_TEXT_MAX - 2} left`);
    expect(counterLine('😀😀')).toBe(`${DOC_COMMENT_TEXT_MAX - 2} left`);
  });
  it('says "0 left" at the limit, and how many are over past it with what to do (A2)', () => {
    expect(counterLine('x'.repeat(DOC_COMMENT_TEXT_MAX))).toBe('0 left');
    expect(counterLine('x'.repeat(DOC_COMMENT_TEXT_MAX + 5)))
      .toBe(`5 over the limit of ${DOC_COMMENT_TEXT_MAX} characters: shorten the comment to send it.`);
    expect(counterLine('😀'.repeat(DOC_COMMENT_TEXT_MAX + 1))).toContain('1 over the limit');
    expect(counterLine(`  ${'x'.repeat(DOC_COMMENT_TEXT_MAX)}  `)).toBe('0 left');
  });
});

describe('a draft across versions of the document (D-9281)', () => {
  // Lines: 1 "# Intro", 3 "intro words", 5 "## Plan", 7 "plan words", 9 "## Later", 11 "later words".
  const SRC = '# Intro\n\nintro words\n\n## Plan\n\nplan words\n\n## Later\n\nlater words\n';
  const HL = (line: number, level: number, label: string): RenderedHeading => ({ id: null, level, line, lineEnd: line, label });
  const HS = [HL(1, 1, 'Intro'), HL(5, 2, 'Plan'), HL(9, 2, 'Later')];
  const PLAN = { line: 5, lineEnd: 5 };
  const saved = (over: Partial<Draft> = {}): Draft => ({
    text: 'my words', lines: PLAN, attempt: { requestId: 'A'.repeat(22), text: 'my words', lines: PLAN },
    unknown: [{ text: 'my words', key: '5-5', requestId: 'B'.repeat(22) }], version: 'v-old', digest: sectionDigest(SRC, HS, 5),
    path: headingPath(HS, 5), twin: false, ...over,
  });

  it("a section's own source runs from its heading to the next heading of its level or higher, its subsections inside it", () => {
    expect(sectionSource(SRC, HS, 5)).toBe('## Plan\n\nplan words\n');
    expect(sectionSource(SRC, HS, 9)).toBe('## Later\n\nlater words\n');
    expect(sectionSource(SRC, HS, 1), 'a level-1 heading holds the level-2 ones after it').toBe(SRC);
    expect(sectionSource(SRC, HS, 3), 'no heading starts there').toBeNull();
    expect(sectionDigest(SRC, HS, 3)).toBeNull();
  });
  it('the digest tells equal text from changed text, and is the same for the same text', () => {
    expect(textDigest('plan words')).toBe(textDigest('plan words'));
    expect(textDigest('plan words')).not.toBe(textDigest('plan word!'));
    expect(textDigest('')).toMatch(/^0:[0-9a-f]{8}$/);
  });
  it('the same bytes: a change elsewhere in the file keeps the text and the section', () => {
    const src = SRC.replace('later words', 'later words, edited');
    expect(draftAcrossVersions(saved(), src, HS)).toMatchObject({ text: 'my words', lines: PLAN });
  });
  it('other bytes: a change inside the section opens empty', () => {
    const src = SRC.replace('plan words', 'plan words, edited');
    expect(draftAcrossVersions(saved(), src, HS)).toMatchObject({ text: '', lines: null });
  });
  it("shifted lines: the section with the same own bytes is chosen at its new lines", () => {
    const src = SRC.replace('intro words', 'intro words\nand one line more');
    const hs = [HL(1, 1, 'Intro'), HL(6, 2, 'Plan'), HL(10, 2, 'Later')];
    expect(draftAcrossVersions(saved(), src, hs)).toMatchObject({ text: 'my words', lines: { line: 6, lineEnd: 6 } });
  });
  it("a section's heading path is the labels of the headings above it, the outermost first", () => {
    expect(headingPath(HS, 5)).toEqual(['Intro']);
    expect(headingPath(HS, 1)).toEqual([]);
    const deep = [HL(1, 1, 'Doc'), HL(3, 2, 'Part A'), HL(5, 3, 'Risks'), HL(9, 2, 'Part B'), HL(11, 3, 'Risks')];
    expect(headingPath(deep, 11), 'a sibling of the same level is not above it').toEqual(['Doc', 'Part B']);
    expect(headingPath(deep, 4), 'no heading starts there').toBeNull();
  });
  // Review 4798 F3 (b): the old lines win, and since another section reads the same, the person is still asked to check: the mark
  // is set whenever more than one section matches.
  it('a section with the same bytes at the old lines wins, and the person is asked to check while another reads the same', () => {
    const twin = '## Plan\n\nplan words\n\n## Plan\n\nplan words\n';
    const hs = [HL(1, 2, 'Plan'), HL(5, 2, 'Plan')];
    const d = saved({ digest: sectionDigest(twin, hs, 5), path: headingPath(hs, 5) });
    expect(sectionDigest(twin, hs, 1)).toBe(d.digest);
    expect(draftAcrossVersions(d, twin, hs)).toMatchObject({ lines: PLAN, twin: true });
  });
  // Review 4798 F11: the path is compared whole, so two sections with equal bytes whose paths differ only in an outer heading are
  // other sections.
  it('the same bytes under paths that differ only in an outer heading are other sections', () => {
    const old = '# v1\n\n## Risks\n\n### Mitigations\n\nNone.\n\n# v2\n\n## Risks\n\n### Mitigations\n\nNone.\n';
    const hs = [HL(1, 1, 'v1'), HL(3, 2, 'Risks'), HL(5, 3, 'Mitigations'), HL(9, 1, 'v2'), HL(11, 2, 'Risks'), HL(13, 3, 'Mitigations')];
    expect(headingPath(hs, 5)).toEqual(['v1', 'Risks']);
    expect(headingPath(hs, 13)).toEqual(['v2', 'Risks']);
    const d = saved({ lines: { line: 5, lineEnd: 5 }, digest: sectionDigest(old, hs, 5), path: headingPath(hs, 5) });
    const now = old.replace('None.', 'Some, now.');
    expect(sectionDigest(now, hs, 13), "v2's block reads as v1's did").toBe(d.digest);
    expect(draftAcrossVersions(d, now, hs)).toMatchObject({ text: '', lines: null });
  });
  // Review 4798 F7 (1): a section moved unchanged under another parent is another section, so the text does not come back.
  it('a section moved unchanged under another parent opens empty', () => {
    const old = '## Part A\n\n### Risks\n\nNone.\n\n## Part B\n\nother words\n';
    const hsOld = [HL(1, 2, 'Part A'), HL(3, 3, 'Risks'), HL(7, 2, 'Part B')];
    const d = saved({ lines: { line: 3, lineEnd: 3 }, digest: sectionDigest(old, hsOld, 3), path: headingPath(hsOld, 3) });
    const now = '## Part A\n\nfirst words\n\n## Part B\n\nother words\n\n### Risks\n\nNone.\n';
    const hs = [HL(1, 2, 'Part A'), HL(5, 2, 'Part B'), HL(9, 3, 'Risks')];
    expect(sectionDigest(now, hs, 9), 'the moved section reads as it did').toBe(d.digest);
    expect(draftAcrossVersions(d, now, hs)).toMatchObject({ text: '', lines: null });
  });
  // Review 4798 F2 with F10: which note stands over a kept section is one pure choice.
  it('the note over a kept section: check when several read the same and no pick since; chosen then when not the page own; else none', () => {
    const base = { savedKey: '5-5', key: '5-5', ready: true, twin: false, explicitKey: null, sent: false };
    expect(draftNoteFor(base)).toBe('chosen-then');
    expect(draftNoteFor({ ...base, twin: true })).toBe('twin');
    expect(draftNoteFor({ ...base, twin: true, explicitKey: '5-5' }), 'the check note even on the page own section').toBe('twin');
    expect(draftNoteFor({ ...base, explicitKey: '5-5' }), "the page's own section needs no note").toBeNull();
    expect(draftNoteFor({ ...base, key: '9-9', twin: true }), 'another section picked').toBeNull();
    expect(draftNoteFor({ ...base, ready: false, twin: true }), 'headings not ready').toBeNull();
    expect(draftNoteFor({ ...base, savedKey: null, key: '' })).toBeNull();
  });
  // Review 4822 F5: once a send was accepted the select is disabled and neither note says anything about a section.
  it('the note over a kept section: none once a send was accepted', () => {
    const base = { savedKey: '5-5', key: '5-5', ready: true, twin: false, explicitKey: null, sent: false };
    expect(draftNoteFor(base)).toBe('chosen-then');
    expect(draftNoteFor({ ...base, twin: true })).toBe('twin');
    expect(draftNoteFor({ ...base, sent: true }), 'chosen then, after a send').toBeNull();
    expect(draftNoteFor({ ...base, twin: true, sent: true }), 'the check note, after a send').toBeNull();
  });
  // Review 4822 F6: the mark stays across a second commit while the text is still on a guessed section.
  it('the check mark stays across a second commit until a section is picked, even when one match is left', () => {
    const v1 = '# Intro\n\n## Plan\n\n### Risks\n\nNone.\n\n### Risks\n\nNone.\n';
    const hs1 = [HL(1, 1, 'Intro'), HL(3, 2, 'Plan'), HL(5, 3, 'Risks'), HL(9, 3, 'Risks')];
    const d1 = saved({ lines: { line: 9, lineEnd: 9 }, digest: sectionDigest(v1, hs1, 9), path: headingPath(hs1, 9) });
    // v2: a line added above, so neither lands on the old lines; the nearest is taken and marked.
    const v2 = `one line more\n${v1}`;
    const hs2 = [HL(2, 1, 'Intro'), HL(4, 2, 'Plan'), HL(6, 3, 'Risks'), HL(10, 3, 'Risks')];
    const a = draftAcrossVersions(d1, v2, hs2);
    expect(a).toMatchObject({ text: 'my words', lines: { line: 10, lineEnd: 10 }, twin: true });
    // The composer stores what it kept on v2: the section's lines, digest and path there, and the mark.
    const d2 = saved({ lines: a.lines, digest: sectionDigest(v2, hs2, 10), path: headingPath(hs2, 10), twin: a.twin });
    // v3: the other twin's own words are edited, so one match is left. The text stays and the mark is kept.
    const v3 = v2.replace('None.', 'Some, now.');
    expect(draftAcrossVersions(d2, v3, hs2)).toMatchObject({ text: 'my words', lines: { line: 10, lineEnd: 10 }, twin: true });
    // A draft that was never marked stays unmarked with one match left.
    expect(draftAcrossVersions({ ...d2, twin: false }, v3, hs2)).toMatchObject({ text: 'my words', twin: false });
  });
  // Review 4822 F13: the path's length is part of the comparison: a stored path longer than the new one, the new a prefix of it.
  it('a stored path longer than the new one, the new a prefix of it, is another section', () => {
    const old = '# v1\n\n## Risks\n\n### Mitigations\n\nNone.\n';
    const hsOld = [HL(1, 1, 'v1'), HL(3, 2, 'Risks'), HL(5, 3, 'Mitigations')];
    const now = '# v1\n\n### Mitigations\n\nNone.\n';
    const hs = [HL(1, 1, 'v1'), HL(3, 3, 'Mitigations')];
    const d = saved({ lines: { line: 5, lineEnd: 5 }, digest: sectionDigest(old, hsOld, 5), path: headingPath(hsOld, 5) });
    expect(headingPath(hsOld, 5)).toEqual(['v1', 'Risks']);
    expect(headingPath(hs, 3)).toEqual(['v1']);
    expect(sectionDigest(now, hs, 3), 'the same own bytes').toBe(d.digest);
    expect(draftAcrossVersions(d, now, hs)).toMatchObject({ text: '', lines: null });
  });
  it('shifted lines with exactly one match elsewhere: the text comes back there, with no check asked', () => {
    const src = SRC.replace('intro words', 'intro words\nand one line more');
    const hs = [HL(1, 1, 'Intro'), HL(6, 2, 'Plan'), HL(10, 2, 'Later')];
    expect(draftAcrossVersions(saved(), src, hs)).toMatchObject({ text: 'my words', twin: false });
  });
  // Review 4775 F2, sequence A: a template block under two parts. The words were typed on Part A's; a commit edits Part A's block,
  // and Part B's, with the same own bytes, is another section: its heading path differs, so the text does not come back on it.
  it("sequence A: the same bytes under another heading are another section, so a changed original opens empty", () => {
    const old = '# Doc\n\n## Part A\n\n### Risks\n\nNone.\n\n## Part B\n\n### Risks\n\nNone.\n';
    const hs = [HL(1, 1, 'Doc'), HL(3, 2, 'Part A'), HL(5, 3, 'Risks'), HL(9, 2, 'Part B'), HL(11, 3, 'Risks')];
    const d = saved({ lines: { line: 5, lineEnd: 5 }, digest: sectionDigest(old, hs, 5), path: headingPath(hs, 5) });
    const now = old.replace('None.', 'Some, now.');
    expect(sectionDigest(now, hs, 11), "Part B's block reads as the old Part A's did").toBe(d.digest);
    expect(draftAcrossVersions(d, now, hs)).toMatchObject({ text: '', lines: null });
  });
  // Sequence B: the original is unchanged but moves farther than its twin under the other part. The heading path picks it.
  it('sequence B: an unchanged original found farther away than a twin under another heading is still the one chosen', () => {
    const old = '## Part A\n\n### Risks\n\nNone.\n\n## Part B\n\n### Risks\n\nNone.\n';
    const hsOld = [HL(1, 2, 'Part A'), HL(3, 3, 'Risks'), HL(7, 2, 'Part B'), HL(9, 3, 'Risks')];
    const d = saved({ lines: { line: 9, lineEnd: 9 }, digest: sectionDigest(old, hsOld, 9), path: headingPath(hsOld, 9) });
    const more = Array.from({ length: 10 }, (_, i) => `note ${i}\n`).join('');
    const now = old.replace('## Part B', `### Notes\n\n${more}\n## Part B`);
    const hs = [HL(1, 2, 'Part A'), HL(3, 3, 'Risks'), HL(7, 3, 'Notes'), HL(20, 2, 'Part B'), HL(22, 3, 'Risks')];
    expect(sectionDigest(now, hs, 3), "Part A's block reads as the old Part B's did, and is nearer the old line").toBe(d.digest);
    expect(draftAcrossVersions(d, now, hs)).toMatchObject({ text: 'my words', lines: { line: 22, lineEnd: 22 }, twin: false });
  });
  it('more than one section with the same bytes and heading path, none at the old lines: the nearest, and the person is asked to check', () => {
    const old = '## Plan\n\n### Risks\n\nNone.\n\n### Risks\n\nNone.\n';
    const hsOld = [HL(1, 2, 'Plan'), HL(3, 3, 'Risks'), HL(7, 3, 'Risks')];
    const d = saved({ lines: { line: 7, lineEnd: 7 }, digest: sectionDigest(old, hsOld, 7), path: headingPath(hsOld, 7) });
    const now = `one line more\n${old}`;
    const hs = [HL(2, 2, 'Plan'), HL(4, 3, 'Risks'), HL(8, 3, 'Risks')];
    expect(draftAcrossVersions(d, now, hs)).toMatchObject({ text: 'my words', lines: { line: 8, lineEnd: 8 }, twin: true });
  });
  // Review 4775 F4: lines are counted by the one owner the headings job uses (`sourceLines`), so a file that ends its lines with a
  // lone carriage return or with CRLF has the sections the headings name.
  it('a file whose lines end in a lone carriage return has its sections apart', () => {
    const cr = SRC.replace(/\n/g, '\r');
    expect(sectionSource(cr, HS, 5)).toBe('## Plan\n\nplan words\n');
    expect(sectionDigest(cr, HS, 9)).not.toBe(sectionDigest(cr, HS, 5));
    expect(draftAcrossVersions(saved(), cr.replace('plan words', 'plan words, edited'), HS)).toMatchObject({ text: '', lines: null });
    expect(draftAcrossVersions(saved(), cr.replace('later words', 'later words, edited'), HS)).toMatchObject({ text: 'my words', lines: PLAN });
  });
  it('a file whose lines end in CRLF has the same sections as one with LF', () => {
    const crlf = SRC.replace(/\n/g, '\r\n');
    expect(sectionSource(crlf, HS, 5)).toBe('## Plan\n\nplan words\n');
    expect(draftAcrossVersions(saved(), crlf.replace('plan words', 'plan words, edited'), HS)).toMatchObject({ text: '', lines: null });
    expect(draftAcrossVersions(saved(), crlf, HS)).toMatchObject({ text: 'my words', lines: PLAN });
  });
  it('no section, no digest, or no heading path: the text does not come back', () => {
    expect(draftAcrossVersions(saved({ lines: null }), SRC, HS).text).toBe('');
    expect(draftAcrossVersions(saved({ digest: null }), SRC, HS).text).toBe('');
    expect(draftAcrossVersions(saved({ path: null }), SRC, HS).text).toBe('');
  });
  it('every unknown send comes back as an earlier one without its id, whatever happens to the text', () => {
    for (const d of [draftAcrossVersions(saved(), SRC, HS), draftAcrossVersions(saved(), SRC.replace('plan words', 'x'), HS)]) {
      expect(d.unknown).toEqual([{ text: 'my words', key: '5-5', earlier: true }]);
    }
    expect('attempt' in draftAcrossVersions(saved(), SRC, HS), 'the attempt never comes back').toBe(false);
  });
  it('an earlier send always warns, even for its own words and section; a send of this version only while the words differ', () => {
    const earlier = [{ text: 'my words', key: '5-5', earlier: true as const }];
    expect(maybeSecondComment(earlier, { text: 'my words', key: '5-5' })).toBe(true);
    expect(maybeSecondComment([{ text: 'my words', key: '5-5' }], { text: 'my words', key: '5-5' })).toBe(false);
  });
  it('an earlier entry stays earlier when this version sends its words, and when the server spends that id', () => {
    const earlier = [{ text: 'my words', key: '5-5', earlier: true as const }];
    const sent = withUnknown(earlier, { text: 'my words', key: '5-5', requestId: 'C'.repeat(22) });
    expect(sent).toEqual([{ text: 'my words', key: '5-5', requestId: 'C'.repeat(22), earlier: true }]);
    expect(withoutSpentId(sent, 'C'.repeat(22))).toEqual(earlier);
  });
});

describe('the list rows', () => {
  it('says where a comment was sent', () => {
    expect(sentLine(ROW)).toBe('sent to lane-a');
    expect(sentLine({ ...ROW, coordinator: 'lane-b' })).toBe('sent to lane-a, now led by lane-b');
    expect(sentLine({ ...ROW, coordinator: null })).toBe('sent to lane-a');
    expect(sentLine({ ...ROW, coordinator: 'lane-b', programmeEnded: true })).toBe('sent to lane-a; the programme has ended');
  });
  it('offers Notify only on a Queued, unerased comment of a programme that has not ended', () => {
    expect(notifyOffered(ROW)).toBe(true);
    expect(notifyOffered({ ...ROW, programmeEnded: true })).toBe(false);
    expect(notifyOffered({ ...ROW, state: 'read' })).toBe(false);
    expect(notifyOffered({ ...ROW, state: 'answered' })).toBe(false);
    expect(notifyOffered({ ...ROW, erasedAt: 5 })).toBe(false);
  });
  it('adds "line N" to a label two rows share', () => {
    expect(listLabels([ROW, { ...ROW, id: 2, line: 8, lineEnd: 8 }, { ...ROW, id: 3, label: 'Other' }]))
      .toEqual(['§ Intro (line 3)', '§ Intro (line 8)', '§ Other']);
  });
});

describe('the wire readers', () => {
  it('reads a destination, and a 200 with a missing field as unreadable', () => {
    expect(readDestination(200, { ok: true, programme: 'programme-a', coordinator: 'lane-a' }))
      .toEqual({ ok: true, value: { programme: 'programme-a', coordinator: 'lane-a' } });
    expect(readDestination(200, { ok: true, programme: 'programme-a' })).toEqual({ ok: false, word: 'unreadable' });
    expect(readDestination(200, { programme: 'programme-a', coordinator: 'lane-a' })).toEqual({ ok: false, word: 'unreadable' });
    expect(readDestination(200, null)).toEqual({ ok: false, word: 'unreadable' });
  });
  it('carries the word of a refusal, and the programmes of an ambiguous owner', () => {
    expect(readDestination(409, { ok: false, error: 'owner-ambiguous', programmes: ['programme-a', 'programme-b'] }))
      .toEqual({ ok: false, word: 'owner-ambiguous', programmes: ['programme-a', 'programme-b'] });
    expect(readDestination(501, { ok: false, error: 'auth-off' })).toEqual({ ok: false, word: 'auth-off' });
    expect(readDestination(409, { ok: false, error: 'x', programmes: [1] })).toEqual({ ok: false, word: 'x' });
  });
  it('reads a non-JSON or shapeless failure as unreadable', () => {
    expect(readDestination(502, null)).toEqual({ ok: false, word: 'unreadable' });
    expect(readDestination(500, 'oops')).toEqual({ ok: false, word: 'unreadable' });
    expect(readDestination(500, { error: 3 })).toEqual({ ok: false, word: 'unreadable' });
  });
  it('reads a receipt', () => {
    const body = { ok: true, id: 4, programme: 'programme-a', sentTo: 'lane-a', at: 9, replay: false };
    expect(readReceipt(200, body)).toEqual({ ok: true, value: body });
    expect(readReceipt(200, { ...body, id: '4' })).toEqual({ ok: false, word: 'unreadable' });
    expect(readReceipt(200, { ...body, replay: undefined })).toEqual({ ok: false, word: 'unreadable' });
  });
  it('reads a list and checks every row it reads', () => {
    expect(readList(200, { ok: true, comments: [ROW], more: false })).toEqual({ ok: true, value: { ok: true, comments: [ROW], more: false } });
    expect(readList(200, { ok: true, comments: [{ ...ROW, state: 'weird' }], more: false })).toEqual({ ok: false, word: 'unreadable' });
    expect(readList(200, { ok: true, comments: [{ ...ROW, label: 3 }], more: false })).toEqual({ ok: false, word: 'unreadable' });
    expect(readList(200, { ok: true, comments: [], more: 'no' })).toEqual({ ok: false, word: 'unreadable' });
    expect(readList(200, { ok: true, more: false })).toEqual({ ok: false, word: 'unreadable' });
  });
  it('reads a notify receipt', () => {
    expect(readNotify(200, { ok: true, id: 1, sentTo: 'lane-b', notifiedAt: 3, replay: true }).ok).toBe(true);
    expect(readNotify(200, { ok: true, id: 1, replay: true })).toEqual({ ok: false, word: 'unreadable' });
    expect(readNotify(409, { ok: false, error: 'not-queued' })).toEqual({ ok: false, word: 'not-queued' });
  });
  it('has one constant for no answer', () => {
    expect(UNREACHABLE).toEqual({ ok: false, word: 'unreachable' });
  });
});

describe('the query builders', () => {
  it('asks the destination by project, section, path and the pin\'s branch', () => {
    expect(destinationQuery('project-a', PIN)).toBe('project=project-a&section=specs&path=a.md&branch=main');
    expect(destinationQuery('project-a', { ...PIN, kind: 'committed', servedRef: 'refs/tags/v1' } as DocPin))
      .toBe('project=project-a&section=specs&path=a.md');
    expect(destinationQuery('project-a', { kind: 'draft', branch: 'ws/x', head: COMMIT, section: 'plans', path: 'b c.md', fp: 'f' }))
      .toBe('project=project-a&section=plans&path=b+c.md&branch=ws%2Fx');
  });
  it('lists by project, section and path', () => {
    expect(listQuery('project-a', 'specs', 'a.md')).toBe('project=project-a&section=specs&path=a.md');
  });
});

describe('the four calls on the wire (review of SC4.2, I2)', () => {
  /** A fetch that records each request and answers `body` with `status`. */
  function wire(status: number, body: unknown): { calls: { url: string; method: string; body: unknown }[]; impl: typeof fetch } {
    const calls: { url: string; method: string; body: unknown }[] = [];
    const impl = (async (url: string, init?: RequestInit) => {
      calls.push({ url, method: init?.method ?? 'GET', body: typeof init?.body === 'string' ? JSON.parse(init.body) : undefined });
      return new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
    }) as unknown as typeof fetch;
    return { calls, impl };
  }
  const ASK = {
    requestId: 'a'.repeat(22), project: 'project-a', pin: PIN, section: { line: 3, lineEnd: 3, level: 2 },
    expect: { programme: 'programme-a', coordinator: 'lane-a' }, text: 'words',
  };

  it('the destination: GET with the query, and its 200 read', async () => {
    const w = wire(200, { ok: true, programme: 'programme-a', coordinator: 'lane-a' });
    const a = await createApi(w.impl).docCommentDestination('project-a', PIN);
    expect(w.calls).toEqual([{ url: '/api/doc-comments/destination?project=project-a&section=specs&path=a.md&branch=main', method: 'GET', body: undefined }]);
    expect(a).toEqual({ ok: true, value: { programme: 'programme-a', coordinator: 'lane-a' } });
  });
  it('the send: POST of exactly the six keys the door reads, and a refusal with its programmes', async () => {
    const w = wire(409, { ok: false, error: 'owner-ambiguous', programmes: ['programme-a', 'programme-b'] });
    const a = await createApi(w.impl).sendDocComment(ASK);
    expect(w.calls).toHaveLength(1);
    expect(w.calls[0]!.url).toBe('/api/doc-comments');
    expect(w.calls[0]!.method).toBe('POST');
    expect(Object.keys(w.calls[0]!.body as object).sort()).toEqual(['expect', 'pin', 'project', 'requestId', 'section', 'text']);
    expect(w.calls[0]!.body).toEqual(ASK);
    expect(a).toEqual({ ok: false, word: 'owner-ambiguous', programmes: ['programme-a', 'programme-b'] });
  });
  it('the list: GET with the query', async () => {
    const w = wire(200, { ok: true, comments: [], more: false });
    const a = await createApi(w.impl).docComments('project-a', 'specs', 'a.md');
    expect(w.calls.map((c) => [c.url, c.method])).toEqual([['/api/doc-comments?project=project-a&section=specs&path=a.md', 'GET']]);
    expect(a).toEqual({ ok: true, value: { ok: true, comments: [], more: false } });
  });
  it('Notify: POST to the comment\'s renotify door, and sign-in dark read as its word', async () => {
    const w = wire(501, { ok: false, error: 'auth-off' });
    const a = await createApi(w.impl).renotifyDocComment(12);
    expect(w.calls.map((c) => [c.url, c.method])).toEqual([['/api/doc-comments/12/renotify', 'POST']]);
    expect(a).toEqual({ ok: false, word: 'auth-off' });
  });
});
