// Task M2b.2 (plan 2026-12-05-docs-interactive-pages.md; design 2026-12-04-docs-interactive-pages-design.md §4.2, §5.3, §5.4,
// §6.5, §7.2): the words of pages that remember, `memoryWords.ts`. Every sentence is held here as a literal copied from the
// design (plan's call: a design edit and a words edit must move together), and one case reads the design file and checks
// the exported sentences against it, so a design edit that leaves the words behind reds.
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { DEFAULT_VIEW, FOLDER_VIEW, PAGE_MEMORY_WHY, type PageMemoryListRow } from '../../shared/pageMemory';
import { formatAge } from '../src/fleet/formatReset';
import type { NoMemoryWhy } from '../src/docs/mockup/memoryPlace';
import type { RetryReason } from '../src/docs/mockup/memoryWire';
import {
  CARD_CLEAR_ALL, CARD_CLEAR_FAILED, CARD_DARK, CARD_READ_FAILED, CARD_READING, CARD_RETRY,CHANGED_ELSEWHERE_LINE, CARD_EMPTY, CARD_FOLDERS_UNCHECKED, CARD_INTRO, CARD_TITLE, DROPPED_MESSAGES,
  EARLIER_VERSION_LINE, MEMORY_BAR_LINE2, NO_MEMORY_ACTION, REFUSAL_ACTION, UNSAVED_ON_LEAVE, cardDarkFolders,
  cardFooter, cardRowFacts, cardRowName, clearAllSheet, clearSheet, memoryBarLine1, memorySize, noMemorySentence,
  refusedSentence, thingsCount, waitingSentence,
} from '../src/docs/mockup/memoryWords';

const DESIGN = readFileSync(
  path.join(import.meta.dirname, '..', '..', 'docs', 'superpowers', 'specs', '2026-12-04-docs-interactive-pages-design.md'), 'utf8',
);
/** The design wraps its prose across lines: every run of whitespace, newlines included, reads as one space on both sides. */
const flat = (s: string): string => s.replace(/\s+/g, ' ').trim();
const DESIGN_FLAT = flat(DESIGN);

const REFUSED = {
  'value-too-large': 'This page tried to keep a value larger than 64 KB. It was not kept.',
  'page-full': 'This page has used all of its room (256 KB). Clear it to keep more.',
  'project-full': 'Pages in this project have used all of their room (4 MB). Clear some under Settings › Integrations › Pages that remember.',
  'box-full': 'Pages on this console have used all of their room. Clear some under Settings › Integrations › Pages that remember.',
  'too-fast': 'This page sent changes faster than the console takes them. Its last changes were not kept.',
  'looks-secret': 'This page tried to keep something that looks like a password or key. It was not kept.',
  'changed-elsewhere': 'This page changed in another tab or on another device. Reload to see it; this change was not kept.',
  'cleared-elsewhere': 'What this page remembered was cleared. Reload to start again; this change was not kept.',
  'not-kept-here': 'Changes are not kept on an earlier version of a page.',
  'not-accepted': "The console could not accept this page's last changes. They were not kept.",
} as const;

const WAITING: readonly (readonly [RetryReason, string])[] = [
  ['no-answer', "This page's last change is not saved yet: the server did not answer. It is tried again while the page is open."],
  ['expired', "This page's last change is not saved yet: your sign-in has expired; sign in again. It is tried again while the page is open."],
  ['folder-dark', "This page's last change is not saved yet: sign-in is off, and pages in outside folders keep nothing while it is off. It is tried again while the page is open."],
  ['folder-unchecked', "This page's last change is not saved yet: the outside folder could not be checked. It is tried again while the page is open."],
  ['server-error', "This page's last change is not saved yet: the server had an error. It is tried again while the page is open."],
];

const NO_MEMORY: readonly (readonly [NoMemoryWhy, string])[] = [
  ['outside-host', 'This page loaded an outside host, so it does not use what it remembers on this opening.'],
  ['earlier-off-view', 'This version of the page is not on refs/heads/ws/board, so it does not use what the page remembers.'],
  ['earlier-branch', 'This page kept things on an earlier branch of this name. They are not used here.'],
  ['draft', 'This page is not committed on this branch yet, so it does not keep what it remembers.'],
  ['local-default', "This project's default branch is not on origin, so pages in this view do not keep what they remember."],
  ['default-changed', "This project's default branch changed since this page kept things. They are not used here."],
  ['unmeasured', 'Whether this page may use what it remembers could not be checked. Reload to try again.'],
  ['folder-gone', 'This folder is no longer in Settings, so this page does not use what it remembers.'],
];

function row(over: Partial<PageMemoryListRow>): PageMemoryListRow {
  return {
    handle: 'h1', project: 'project-a', view: DEFAULT_VIEW, section: 'specs', path: '2026-12-01-launch-board.html',
    keys: 12, bytes: 3072, savedAt: 1_000, ...over,
  };
}

describe('the counts and sizes', () => {
  it('thingsCount writes "1 thing" for one and "{n} things" otherwise, zero included', () => {
    expect(thingsCount(0)).toBe('0 things');
    expect(thingsCount(1)).toBe('1 thing');
    expect(thingsCount(2)).toBe('2 things');
    expect(thingsCount(12)).toBe('12 things');
  });

  it('memorySize writes the design\'s binary units, rounded up', () => {
    expect(memorySize(0)).toBe('0 KB');
    expect(memorySize(1)).toBe('1 KB');
    expect(memorySize(1024)).toBe('1 KB');
    expect(memorySize(1025)).toBe('2 KB');
    expect(memorySize(3000)).toBe('3 KB');
    expect(memorySize(65_536)).toBe('64 KB');
    expect(memorySize(1_047_552)).toBe('1023 KB');
    expect(memorySize(1_047_553)).toBe('1 MB');
    expect(memorySize(1_048_575)).toBe('1 MB');
    expect(memorySize(1_048_576)).toBe('1 MB');
    expect(memorySize(67_108_864)).toBe('64 MB');
  });
});

describe('the sentences under the page (design §4.2)', () => {
  it('refusedSentence holds the design\'s sentence for every why but no-memory-here', () => {
    const whys = PAGE_MEMORY_WHY.filter((w) => w !== 'no-memory-here');
    expect([...whys].sort()).toEqual(Object.keys(REFUSED).sort());
    for (const why of whys) expect(refusedSentence(why), why).toBe(REFUSED[why]);
  });

  it('the limits in value-too-large, page-full and project-full come from the shared constants', () => {
    expect(refusedSentence('value-too-large')).toContain('64 KB');
    expect(refusedSentence('page-full')).toContain('(256 KB)');
    expect(refusedSentence('project-full')).toContain('(4 MB)');
  });

  it('REFUSAL_ACTION carries Reload for changed-elsewhere and cleared-elsewhere only', () => {
    expect({ ...REFUSAL_ACTION }).toEqual({ 'changed-elsewhere': 'reload', 'cleared-elsewhere': 'reload' });
  });

  it('waitingSentence has the design\'s sentence for each of the five reasons', () => {
    for (const [reason, sentence] of WAITING) expect(waitingSentence(reason), reason).toBe(sentence);
  });

  it('the leaving sentence and the drop sentence', () => {
    expect(UNSAVED_ON_LEAVE).toBe('Changes on this page were not saved.');
    expect(DROPPED_MESSAGES).toBe('This page sent messages the console could not read. It no longer saves.');
  });
});

describe('why an opening has no memory (design §5.3, §5.4)', () => {
  it('noMemorySentence answers the eight in the table\'s order', () => {
    for (const [why, sentence] of NO_MEMORY) expect(noMemorySentence(why, { view: 'refs/heads/ws/board' }), why).toBe(sentence);
    expect(NO_MEMORY.map(([why]) => why)).toEqual([
      'outside-host', 'earlier-off-view', 'earlier-branch', 'draft', 'local-default', 'default-changed', 'unmeasured', 'folder-gone',
    ]);
  });

  it('the earlier-off-view sentence fills {view} and nothing else', () => {
    expect(noMemorySentence('earlier-off-view', { view: 'the default view' }))
      .toBe('This version of the page is not on the default view, so it does not use what the page remembers.');
    expect(noMemorySentence('earlier-off-view', { view: '$&' })).toContain('not on $&, so');
  });

  it('NO_MEMORY_ACTION offers Clear on earlier-branch and default-changed and Reload on unmeasured', () => {
    expect({ ...NO_MEMORY_ACTION }).toEqual({ 'earlier-branch': 'clear', 'default-changed': 'clear', unmeasured: 'reload' });
  });
});

describe('the bar under the page (design §6.5)', () => {
  it('line 1 writes the count and the size', () => {
    expect(memoryBarLine1(12, 3072)).toBe('This page remembers 12 things (3 KB), kept by the console for every device.');
    expect(memoryBarLine1(1, 1)).toBe('This page remembers 1 thing (1 KB), kept by the console for every device.');
  });

  it('line 2 and the earlier-version line', () => {
    expect(MEMORY_BAR_LINE2).toBe('Its scripts can send what this page shows and remembers to a host they name.');
    expect(EARLIER_VERSION_LINE).toBe('This is an earlier version. It shows what the page remembers but keeps no changes.');
  });

  it('the Clear sheet says how many things the page forgets', () => {
    expect(clearSheet(12)).toEqual({
      text: 'Clear what this page remembers? It forgets 12 things on every device. This cannot be undone.',
      confirm: 'Clear', keep: 'Keep',
    });
    expect(clearSheet(1).text).toContain('It forgets 1 thing on every device.');
    expect(clearSheet(1).text).not.toContain('1 things');
  });
});

describe('the Settings card (design §6.5)', () => {
  it('the card\'s fixed words', () => {
    expect(CARD_TITLE).toBe('Pages that remember');
    expect(CARD_INTRO).toBe('Pages keep ticks, settings and notes here, for every device you use.');
    expect(CARD_EMPTY).toBe('No page remembers anything yet.');
    expect(CARD_CLEAR_ALL).toBe('Clear all');
    expect(CARD_DARK).toBe('Sign-in is off, so anything that reaches this console can read and change what pages remember.');
    expect(CARD_FOLDERS_UNCHECKED).toBe(
      'The outside folders could not be checked, so a page from a folder whose label now names another folder is not marked as earlier.',
    );
  });

  it('the card\'s words for a read under way, a failed read and a refused clear (design §6.5, amended 2026-12-07)', () => {
    expect(CARD_READING).toBe('Reading what pages remember…');
    expect(CARD_READ_FAILED).toBe('What pages remember could not be read.');
    expect(CARD_RETRY).toBe('Retry');
    expect(CARD_CLEAR_FAILED).toBe('That could not be cleared. Try again.');
  });

  it('the Clear all sheet', () => {
    expect(clearAllSheet).toEqual({
      text: 'Clear what every page remembers? Every page forgets everything, on every device. This cannot be undone.',
      confirm: 'Clear', keep: 'Keep',
    });
  });

  it('the footer writes the used bytes against the box\'s limit', () => {
    expect(cardFooter(3 * 1_048_576)).toBe('3 MB of 64 MB used. A backup restored later brings cleared pages back.');
    expect(cardFooter(0)).toBe('0 KB of 64 MB used. A backup restored later brings cleared pages back.');
  });

  it('the dark card counts the pages in outside folders: three and one', () => {
    expect(cardDarkFolders(3)).toBe('3 pages in outside folders are listed once you sign in.');
    expect(cardDarkFolders(2)).toBe('2 pages in outside folders are listed once you sign in.');
    expect(cardDarkFolders(1)).toBe('1 page in an outside folder is listed once you sign in.');
  });

  it('a project row on the default view, and on a branch', () => {
    expect(cardRowName(row({}))).toBe('project-a · specs/2026-12-01-launch-board.html');
    expect(cardRowName(row({ view: 'refs/heads/ws/board-v2' }))).toBe('project-a · on branch ws/board-v2 · specs/2026-12-01-launch-board.html');
  });

  it('an outside folder row shows its label and section, never a folder path, and an earlier folder says so', () => {
    const folder = row({ project: undefined, label: 'notes-a', view: FOLDER_VIEW, section: 'vision', path: 'x/y.html' });
    expect(cardRowName(folder)).toBe('notes-a · vision/x/y.html');
    expect(cardRowName({ ...folder, earlierFolder: true })).toBe('notes-a (an earlier folder of this name) · vision/x/y.html');
  });

  it('the facts line: count, size and when it was last saved, or no "last saved" with no time', () => {
    expect(cardRowFacts(row({}), '4 minutes ago')).toBe('12 things · 3 KB · last saved 4 minutes ago');
    expect(cardRowFacts(row({ keys: 1, bytes: 10 }), 'yesterday')).toBe('1 thing · 1 KB · last saved yesterday');
    expect(cardRowFacts(row({ savedAt: null }), 'ignored')).toBe('12 things · 3 KB');
  });
});

describe('the words against the design file', () => {
  const inDesign = (sentence: string): void => {
    // A boolean, so a miss names the sentence and does not print the whole design.
    expect(DESIGN_FLAT.includes(flat(sentence)), `the design lacks: ${sentence}`).toBe(true);
  };

  it('every refusal sentence the design writes is the design\'s, byte for byte', () => {
    for (const why of PAGE_MEMORY_WHY) if (why !== 'no-memory-here') inDesign(refusedSentence(why));
  });

  it('the waiting sentence, its four design reasons, and the leaving sentence', () => {
    // The fifth reason (the outside folder could not be checked) is the plan's, not the design's.
    const shape = waitingSentence('no-answer').replace('the server did not answer', '{reason}');
    inDesign(shape);
    for (const [reason, sentence] of WAITING) {
      if (reason === 'folder-unchecked') continue;
      const reasonText = sentence.slice("This page's last change is not saved yet: ".length, sentence.length - '. It is tried again while the page is open.'.length);
      expect(waitingSentence(reason)).toBe(sentence);
      inDesign(`"${reasonText}"`);
    }
    inDesign(UNSAVED_ON_LEAVE);
    inDesign(DROPPED_MESSAGES);
  });

  it('the eight no-memory sentences, with the design\'s own {view}', () => {
    for (const why of NO_MEMORY.map(([w]) => w)) inDesign(noMemorySentence(why, { view: '{view}' }));
  });

  it('the bar, the sheets and the earlier-version line, filled with the design\'s own example', () => {
    inDesign(memoryBarLine1(12, 3072));
    inDesign(MEMORY_BAR_LINE2);
    inDesign(EARLIER_VERSION_LINE);
    inDesign(clearSheet(12).text);
    inDesign(clearAllSheet.text);
  });

  it('the focus check\'s sentence (design §5.5, M2b.4), and it is not the refusal\'s whole sentence', () => {
    expect(CHANGED_ELSEWHERE_LINE).toBe('This page changed in another tab or on another device.');
    inDesign(`"${CHANGED_ELSEWHERE_LINE}" with Reload`);
    expect(refusedSentence('changed-elsewhere').startsWith(CHANGED_ELSEWHERE_LINE)).toBe(true);
    expect(refusedSentence('changed-elsewhere')).not.toBe(CHANGED_ELSEWHERE_LINE);
  });

  it('the card: title, intro, empty line, the footer, the dark sentences and the unchecked sentence', () => {
    inDesign(CARD_TITLE);
    inDesign(CARD_INTRO);
    inDesign(CARD_EMPTY);
    inDesign(CARD_CLEAR_ALL);
    inDesign(cardFooter(3 * 1_048_576));
    inDesign(CARD_DARK);
    inDesign(cardDarkFolders(3));
    inDesign(CARD_FOLDERS_UNCHECKED);
  });

  it('the card\'s own words, ruled into the design (review 5332, F5): the states, the dark singular, the sizes and the age form', () => {
    inDesign(`"${CARD_READING}"`);
    inDesign(`"${CARD_READ_FAILED}" with **${CARD_RETRY}**`);
    inDesign(`"${CARD_CLEAR_FAILED}"`);
    inDesign(`The bar's Clear under a page is a second place for that sentence`);
    inDesign(`"${cardDarkFolders(1)}"`);
    inDesign(`"${memorySize(3 * 1_024)}" while under 1 024 KB`);
    inDesign(`"${cardRowFacts(row({}), formatAge(4 * 60))}"`.replace('12 things · 3 KB · ', ''));
    inDesign(`"${cardRowFacts(row({ keys: 2, bytes: 1024 }), formatAge(24 * 3600))}"`.replace('2 things · 1 KB · ', ''));
  });

  it('the card rows, filled with the design\'s own example rows', () => {
    inDesign(cardRowName(row({})));
    inDesign(cardRowFacts(row({}), '4 minutes ago'));
    inDesign(cardRowFacts(row({ keys: 2, bytes: 1024 }), 'yesterday'));
  });
});
