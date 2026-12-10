// Delegation broker wave 4, PR2 Task 2.7 (W4-U27, spec §5.13), as fix round 1 of review 1029 (F1) rebuilt it: an older
// server sends no `delegation` frame, and the screen then claims nothing about delegated work. What it draws is what
// PR2's base drew for the same world, rendered by the base's own code (`fixtures/older-server/render-3ce530dad.json`,
// whose `capture` says how) and compared byte for byte. The one declared difference is each fleet list's
// `data-delegation="unavailable"`, the backup banner's empty slot (D-7860), which the base predates, and the fleet
// header's Docs, Account and Mail doors, which the base drew and today's head does not: they open places the phone's bottom
// bar holds (desktop-polish PL10, D-7952; the Account door's name had changed to lead with its word, D-7897, before it went),
// the programme box's title, which is now a door into its programme view, wrapped round the base's same title span (PL10, D26
// amended), and the New project door on each fleet screen's runs line (add-project spec 2026-11-04 §2, as redrawn), which
// the base predates, and the console's face straight after the fleet head's wordmark (the Overlord face plan, Task 8:
// `FaceMark`, an `svg.chr.face-mark`, grouped with the wordmark in a `span.fleet-id` so it centres on the wordmark's
// row), which the base predates too, and the project card section's `tabindex="-1"` (landing order wave 5k, Task 7,
// D-9130: the landing block's focus falls back to the card); nothing else is removed or rewritten. The file renders the world ONCE: React's
// `useId` counter is per module graph, so a second render, or a case before this one, numbers Instrument's tab ids
// differently from the capture's single render.
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { WORLD_VIEWS, renderOlderServerWorld, type WorldView } from './olderServerWorld';

const PR2_BASE = '3ce530dad93e0276358e7807804f0839b1e17e78';
const baseline = JSON.parse(readFileSync(join(import.meta.dirname, 'fixtures', 'older-server', 'render-3ce530dad.json'), 'utf8')) as {
  source: string; world: string; worldSha256: string; views: Record<WorldView, string>;
};
const LIST = 'class="fleet-list"';
const MARKED = `${LIST} data-delegation="unavailable"`;
const count = (html: string, token: string): number => html.split(token).length - 1;
/** The backup banner's slot (D-7860), which the banner stack keeps mounted and empty while the banner does not show. The
 *  base predates it, so it is the second declared difference: present once wherever the base drew the disk banner's
 *  slot, and empty. */
const BACKUP_SLOT = '<div class="banner-slot" data-banner="backup"></div>';
const DISK_SLOT = '<div class="banner-slot" data-banner="disk"></div>';
/** The fleet header's three doors to places the bottom bar holds (PL10): Docs, Account and Mail, each one button. */
const HEAD_DOORS = /<button[^>]*(?:class="docs-door"|accounts-door|class="mail-badge")[^>]*>.*?<\/button>/g;
/** The strip's no-lane placeholder, a door to the Accounts place, which a phone no longer draws: the bottom bar's Accounts door is
 *  that door (PL10 fix round 1, review 1466 F3, the coordinator's ruling on 15104). jsdom renders a phone. */
const STRIP_PLACEHOLDER = /<div class="accounts-strip" role="link"[^>]*><span class="accounts-strip-empty">[^<]*<\/span><\/div>/g;
/** The card's role cell (D-8142, D-8817): a coordinator row, whose frame carries `role: 'coordinator'` as a current server's does,
 *  now draws the role badge first on its context line, an image named "coordinator" over the design system's icon. A head-only
 *  addition, declared like the doors: the base drew no such cell. Where the cell was the line's only content the base drew no
 *  context line, so the empty line goes with it. A row with no `role` field (an older server) draws neither, which the count
 *  below pins. */
const ROLE_CELL = /<span role="img" aria-label="coordinator"[^>]*class="[^"]*\bsess-role\b[^"]*"[^>]*><svg[\s\S]*?<\/svg><\/span>/g;
const ROLE_ONLY_LINE = new RegExp(`<span class="sess-meta sess-meta--context">${ROLE_CELL.source}<\\/span>`, 'g');
/** The programme box's kicker (D-8817): the base drew the icon bare with the class `pg-ico`, then the word "Programme" and a
 *  middot; the head draws the icon inside an image named "Programme" and neither the word nor the middot. Both sides are
 *  brought to one shape: the head's wrapper is unwrapped, the base's word, middot and icon class are removed. */
const PROGRAMME_ICON = /<span role="img" aria-label="Programme" title="Programme" class="[^"]*\bpg-ico\b[^"]*">(<svg[\s\S]*?<\/svg>)<\/span>/g;
const BASE_PROGRAMME_WORD = '<span class="pg-word">Programme</span><span class="pg-sep" aria-hidden="true">·</span>';
const BASE_KICKER_ICON = 'class="block flex-none pg-ico"';
/** The programme box's title door (PL10, D26 amended), round the title span the base drew. */
/** The console's face after the fleet head's wordmark (the Overlord face plan, Task 8), once per fleet head. The base
 *  predates it. */
const FACE_MARK = /<svg class="chr face-mark"[^>]*>[\s\S]*?<\/svg>/g;
/** The group the face shares with the wordmark on the fleet head, the lockup (the rebrand to Overlord, design §2.2): with
 *  the face removed it holds the one `> Overlord_` arm alone, where the base drew `❯ ccrc` as a styled span. The rename
 *  is the declared difference, so the head's mark is brought back to the base's exact span. */
const FACE_GROUP = /<span data-lockup="bar" class="lockup fleet-id"><span data-wordmark=""[^>]*><span aria-hidden="true" class="text-phosphor">&gt;<\/span><span class="inline-flex items-baseline"><span>Overlord<\/span><span aria-hidden="true" class="text-phosphor">_<\/span><\/span><\/span><\/span>/g;
const BASE_WORDMARK = '<span class="wordmark">ccrc</span>';
const TITLE_DOOR = /<a [^>]*pg-title-door[^>]*>(<span class="pg-title">[^<]*<\/span>)<\/a>/g;
/** The project card's section is focusable from script (landing order wave 5k, Task 7, D-9130: the landing block's focus
 *  falls back to the card when the block has gone, R6), so it carries `tabindex="-1"`, which the base predates. Counted per
 *  card below, then exactly that string is stripped. */
const CARD_TABINDEX = '<section tabindex="-1" class="proj-card';
const BASE_CARD = '<section class="proj-card';
/** React's `useId` values, renumbered by first appearance. The ids' NUMBERS are the counter's position, not markup: a
 *  closed sheet mounted at screen level (the Add project sheet, whose vaul root takes three ids though it draws nothing)
 *  moves every later id along, and the base's capture cannot know that. What an id names, and which elements share
 *  one, is still compared byte for byte. */
const renumberIds = (html: string): string => {
  const seen = new Map<string, number>();
  return html.replace(/_r_[a-z0-9]+_/g, (id) => {
    if (!seen.has(id)) seen.set(id, seen.size);
    return `_r_${seen.get(id)}_`;
  });
};
/** The New project door (add-project spec 2026-11-04 §2, as redrawn), once on each fleet screen's runs line. Its class
 *  list is `Button`'s. Since desktop polish wave 227 it carries its name and title, and its words are a span of their own
 *  (the narrowest phone hides them). */
const PROJECTS_HEAD = /<button type="button" class="[^"]*\bfleet-new-project\b[^"]*" aria-label="New project" title="New project"><svg[^>]*>[\s\S]*?<\/svg><span class="fleet-new-project-words">New project<\/span><\/button>/g;

/** The list's head row hook (desktop polish wave 182), on the table's toggle line; the base drew the line without it. */
const HEAD_ROW_CLASS = 'class="ins-head-row ';

/** The class chooser (desktop polish wave 227, spec 2026-12-01 §3.1 R2-A): the design system's own control, a popover's
 *  trigger named "Class: <the choice>", where the base drew the browser's `<select>` named "Class". Each is counted once per
 *  runs line below, then stripped from its side. */
const CHOOSER = /<button type="button"[^>]*aria-label="Class: [^"]*"[^>]*>[\s\S]*?<\/button>/g;
const BASE_CHOOSER = /<select [^>]*aria-label="Class"[^>]*>[\s\S]*?<\/select>/g;
/** The status line's whole text (desktop polish wave 227): its `title`, and the row button's `aria-description`. */
const STATUS_TITLE = /(<span class="sess-meta") title="[^"]*"/g;
const STATUS_DESCRIPTION = / aria-description="[^"]*"/g;

describe('an older server: no delegation frame, the base\'s fleet (delegation broker wave 4)', () => {
  it('W4-U27: origin/main\'s frame sequence renders unavailable, the base\'s markup, and no delegation word', () => {
    expect(baseline.source).toBe(PR2_BASE);
    const world = readFileSync(join(import.meta.dirname, 'olderServerWorld.tsx'));
    expect(createHash('sha256').update(world).digest('hex'), `${baseline.world} is the world the baseline was captured from`)
      .toBe(baseline.worldSha256);
    expect(Object.keys(baseline.views)).toEqual([...WORLD_VIEWS]);
    // The cards' views hold one fleet list each, so the mark below is never vacuous; Instrument's table holds none.
    expect(WORLD_VIEWS.map((v) => count(baseline.views[v], LIST))).toEqual([1, 1, 1, 0]);
    const today = renderOlderServerWorld();
    for (const view of WORLD_VIEWS) {
      const html = today[view];
      expect(count(html, MARKED), `${view}: each fleet list reads unavailable`).toBe(count(baseline.views[view], LIST));
      expect(count(html, BACKUP_SLOT), `${view}: the backup slot, empty, once per disk slot`).toBe(count(baseline.views[view], DISK_SLOT));
      // The base drew the three head doors wherever it drew a fleet head; today's head draws none of them.
      const headDoors = baseline.views[view].match(HEAD_DOORS)?.length ?? 0;
      expect(headDoors, `${view}: the base's head doors`).toBe(view === WORLD_VIEWS[3] ? 0 : 3);
      expect(html.match(HEAD_DOORS), `${view}: today's head draws no door to a bar place`).toBeNull();
      // Each box's title is a door today, round the very span the base drew.
      expect(html.match(TITLE_DOOR)?.length ?? 0, `${view}: one title door per box`).toBe(baseline.views[view].split('class="pg-title"').length - 1);
      // The Instrument view renders the skin's table alone, outside `FleetScreen`, so it draws no head. Its toggle line's
      // hook class (`ins-head-row`, desktop polish wave 182) is a declared addition.
      expect((html.match(PROJECTS_HEAD) ?? []).length, `${view}: one projects head per fleet screen`).toBe(view === 'instrument' ? 0 : 1);
      expect((html.match(FACE_MARK) ?? []).length, `${view}: one face per fleet head`).toBe(count(html, 'class="fleet-head"'));
      expect(count(html, 'class="lockup fleet-id"'), `${view}: one wordmark-and-face group per fleet head`).toBe(count(html, 'class="fleet-head"'));
      // Every card's section is focusable today, each once, where the base drew the same card.
      expect(count(html, CARD_TABINDEX), `${view}: one focusable section per card`).toBe(count(baseline.views[view], BASE_CARD));
      // One chooser per runs line, each side its own control (wave 227).
      const runsLines = count(html, 'class="fleet-runs-line"');
      expect((html.match(CHOOSER) ?? []).length, `${view}: one chooser per runs line`).toBe(runsLines);
      expect((baseline.views[view].match(BASE_CHOOSER) ?? []).length, `${view}: the base's select per runs line`).toBe(runsLines);
      // Every row's status line carries its whole text, once as the line's title and once as its button's description.
      const rows = count(html, '<div class="sess-line');
      expect((html.match(STATUS_TITLE) ?? []).length, `${view}: one titled status line per row`).toBe(rows);
      expect((html.match(STATUS_DESCRIPTION) ?? []).length, `${view}: one described row button per row`).toBe(rows);
      const old = html.split(MARKED).join(LIST).split(BACKUP_SLOT).join('').split(HEAD_ROW_CLASS).join('class="').replace(TITLE_DOOR, '$1').replace(PROJECTS_HEAD, '')
        .replace(FACE_MARK, '').replace(FACE_GROUP, BASE_WORDMARK).split(CARD_TABINDEX).join(BASE_CARD)
        .replace(CHOOSER, '').replace(STATUS_TITLE, '$1').replace(STATUS_DESCRIPTION, '');
      expect(baseline.views[view].match(ROLE_CELL), `${view}: the base drew no role cell`).toBeNull();
      // The badge is stripped below as a declared head-only addition, so it is counted FIRST: the world has two coordinators
      // (`coord`, `coord-e`) and each view draws exactly two badges, each on one of their rows, so a badge drawn on a worker's
      // row, or on a row with no `role`, turns this red instead of being stripped with the rest.
      expect((html.match(ROLE_CELL) ?? []).length, `${view}: one role badge per coordinator row, none elsewhere`).toBe(2);
      const badged = html.split('<div class="sess-line"').filter((row) => new RegExp(ROLE_CELL.source).test(row))
        .map((row) => /aria-label="([^"]*)"><span aria-hidden="true">/.exec(row.slice(row.indexOf('sess-label')))?.[1]);
      expect(badged.sort(), `${view}: the badged rows are the coordinators`).toEqual(['coord', 'coord-e']);
      expect(old, `${view}: no other delegation attribute`).not.toContain('data-delegation');
      for (const word of ['inferred', 'Unowned work', 'Offline coordinator', 'delegated']) {
        expect(html, `${view}: no "${word}"`).not.toContain(word);
      }
      expect(renumberIds(old.replace(ROLE_ONLY_LINE, '').replace(ROLE_CELL, '').replace(PROGRAMME_ICON, '$1')), `${view}: the base's markup, byte for byte, less its three head doors, the phone's strip placeholder, the coordinator role badge and the programme kicker's word`)
        .toBe(renumberIds(baseline.views[view].replace(HEAD_DOORS, '').replace(STRIP_PLACEHOLDER, '').replace(BASE_CHOOSER, '')
          .split(BASE_PROGRAMME_WORD).join('').split(BASE_KICKER_ICON).join('class="block flex-none"')));
    }
  });
});
