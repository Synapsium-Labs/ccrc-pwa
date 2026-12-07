// Every control the app draws by hand, and how it reaches a thumb.
//
//
// THE FOUR CENSUSES, and what each one is blind to — written here so the next
// reader does not rediscover a hole by hitting it:
//
//   * `shape-census`: stylesheet RULES in both packages,
//     clustered by what they declare. Blind to anything not in a stylesheet.
//   * `markup-census`: JSX trees of three elements or more, `className=`
//     literals of two words or more, and LEAVES with two attributes beyond
//     the class. Blind to a class string that lives in a constant.
//   * `control-census` (this file): every hand-drawn interactive element,
//     and how each one reaches a thumb.
//   * `literal-census`: every string of 25+ characters written in two files —
//     a sentence in a `Record`, a `title=`, a `console.warn`. Blind to
//     nothing structural, because it reads no structure at all.
//
// Each exists because the one before it was measured blind to a real copy.
// WHAT THIS COVERS THAT NOTHING ELSE DOES. `focus-ring.test.ts` is a census
// of keyboard focus — over `ui/src` only. `tap-targets.test.tsx` scrapes the
// floor for a named handful of rules and, since this wave, refuses a literal
// `44px` in any size declaration. Neither answers the question the design
// system exists to answer about the APP: of the `<button>` shapes pwa draws
// itself, which reach the 44px floor the spec calls an acceptance criterion,
// and how?
//
// SEVEN ANSWERS, AND EVERY ONE IS CHECKED, not merely stated:
//
//   TOKEN     the control's own rule declares `min-*: var(--tap-min)`.
//             Verified against both packages' stylesheets.
//   SELECTOR  a rule the entry NAMES declares it — an element selector like
//             `.pending-actions button`, which covers three buttons including
//             one with no class at all. The named selector is looked up and
//             must really carry the token, so an entry cannot cite a rule
//             that does not exist or has stopped declaring the floor.
//   OVERLAY   an invisible `::before` reaches the floor while the visible box
//             stays small. The named pseudo-rule must mention `--tap-min`.
//   DENSE     the floor in its own rule, and a rule the entry NAMES sets it
//             to `--docs-line-h` on the desk Docs head's dense line: 28px
//             under a fine pointer, the floor under a coarse one. The rule,
//             the token's two values and the own floor are each checked.
//   VARIANT   an anchor takes the floor from `buttonVariants()`'s class
//             string, or from `LIST_ROW`'s for an anchor wearing the list row,
//             which is read: a floor removed inside `@ccrc/ui` reds.
//   INLINE    a link inside a sentence, which WCAG 2.2 SC 2.5.8 exempts.
//             Checked in the NEGATIVE: an entry whose class gains a floor is
//             no longer inline prose, and reds.
//   UNDER     measured below the floor, deliberately unchanged. The entry
//             carries the measurement. Checked in the NEGATIVE: the moment
//             such a control gains the token this reds and asks for it to be
//             re-classified — a preserved defect that quietly gets fixed
//             should not keep its excuse.
//
// WHY `UNDER` EXISTS AT ALL. Four control shapes are under the floor, and this
// census found them rather than a reader: the fleet header's bell (~25px), the
// chat header's model and effort chips (~19px), the compaction head (~29px)
// and the code block's copy button (32px, `--sp-8`). None is touched here.
// Growing them changes the design, and the design is the user's call — so they
// are recorded with their numbers, the way the markdown bullet defect was,
// rather than silently adjusted.
//
// THE KEY IS `file.tsx <className>`, so renaming a class or moving the control
// reds this file and asks the question again. `(none)` and `(computed)` are
// real keys: a `<button>` with no class, and one whose class is chosen at
// render time.
//
// MEASURED, eight mutations against the whole file (baseline 7 passed):
//
//   | mutation                                            | result |
//   |-----------------------------------------------------|--------|
//   | a new `<button>` with its own class appears          | 1 red  |
//   | a registered control's class renamed                 | 2 red  |
//   | one TOKEN entry deleted from the registry            | 1 red  |
//   | an entry for a control that does not exist           | 2 red  |
//   | a TOKEN class's rule loses `--tap-min`               | 1 red  |
//   | a SELECTOR citation pointing at no rule              | 1 red  |
//   | an UNDER control quietly gaining `--tap-min`         | 1 red  |
//   | the control walk returns nothing                     | 2 red  |
//   | a new `<a href>` with its own class appears          | 1 red  |
//   | a `<select>`'s rule loses `--tap-min`                | 1 red  |
//   | a VARIANT anchor loses `GHOST_ANCHOR` (review 4952)  | 1 red  |
//   | an INLINE prose link GAINS `--tap-min`               | 1 red  |
//   | `buttonVariants` loses `min-h-tap`                   | 1 red  |
//   | the header bell gains a floor, entry still UNDER     | 1 red  |
//   | an UNDER entry for a computed class drops its cite   | 1 red  |
//   | `.metachip` gains the floor, entry still UNDER        | 2 red  |
//   | the desk line's rule sets `--tap-min` (DENSE, C16)  | 1 red  |
//   | `--docs-line-h`'s fine-pointer value moves          | 1 red  |
//
// The fifth and sixth are what make the registry evidence rather than claims:
// an entry cannot say TOKEN about a rule that has stopped declaring the floor,
// and cannot cite a selector that is not there. The seventh is the direction
// that is easy to forget — a preserved defect quietly fixed keeps an excuse
// the next reader believes.
//
// One mutation came back GREEN first and was the census being right: adding an
// attribute to an EXISTING button changes no key, because the key is the file,
// the tag and the class.
//
// The last four are the arms the first spelling of this file did not have. The
// fourth is the one worth pointing at: three anchors take their floor from
// `buttonVariants()` rather than from any stylesheet rule, so the VARIANT arm
// reads that class string — and a floor removed INSIDE `@ccrc/ui` reds a
// census in `pwa`. Re-run with a button carrying a new class, it reds.
import { describe, expect, it } from 'vitest';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import path from 'node:path';
import { ts } from '../../server/test/scan/parse';
import { LIST_ROW, buttonVariants } from '@ccrc/ui';

const PKG = path.join(import.meta.dirname, '..', '..');
const APP_SRC = path.join(PKG, 'pwa', 'src');

/** Both packages' stylesheets, joined. `.code-block-copy` lives in
 *  `ui/src/components/prose.css`, so a census reading only the app's four
 *  sheets reported it as having no size rule at all — measured, and the reason
 *  this reads the package too. */
function stylesheets(): string {
  const out: string[] = [];
  const walk = (dir: string): void => {
    for (const e of readdirSync(dir, { withFileTypes: true })) {
      const p = path.join(dir, e.name);
      if (e.isDirectory()) walk(p);
      else if (e.name.endsWith('.css')) out.push(readFileSync(p, 'utf8'));
    }
  };
  walk(APP_SRC);
  walk(path.join(PKG, 'ui', 'src'));
  return out.join('\n').replace(/\/\*[\s\S]*?\*\//g, '');
}

interface Rule { sel: string; body: string }

const RULES: Rule[] = [...stylesheets().matchAll(/([^{}@]+)\{([^{}]*)\}/g)]
  .map((m) => ({ sel: (m[1] ?? '').trim().replace(/\s+/g, ' '), body: m[2] ?? '' }))
  .filter((r) => r.sel !== '' && !r.sel.startsWith('@'));

/** Does any rule selecting this class declare the floor token? */
const classHasFloor = (cls: string): boolean =>
  RULES.some((r) => new RegExp(`\\.${cls}(?![\\w-])`).test(r.sel) && /--tap-min/.test(r.body));

/** The same, leaving out the rules whose floor belongs to someone else (see
 *  TWIN_FLOORS). */
const ownClassHasFloor = (cls: string): boolean =>
  RULES.some((r) => new RegExp(`\\.${cls}(?![\\w-])`).test(r.sel) && /--tap-min/.test(r.body)
    && TWIN_FLOORS[r.sel] === undefined);

/** Rules that floor a computed-class control's TWIN in another context — not
 *  the control a census key names. The cite check would otherwise read the
 *  twin's floor as the control's own and refuse an honest UNDER. */
const TWIN_FLOORS: Record<string, string> = {
  '.settings-bell-row .bell':
    'NotificationBell in SETTINGS, which has both floors. The fleet header copy '
    + 'is the one the `.bell` entry is about, and it is UNDER on main.',
  '.ref-bar-doors > .bell':
    "NotificationBell in REFINED'S DESK BAR, which has both floors (W2 Task S4b, D-5471). The fleet header copy, "
    + 'still drawn on the phone and in Instrument, is the one the `.bell` entry is about.',
  '.ins-bar-doors > .bell':
    "NotificationBell in INSTRUMENT'S DESK BAR, which has both floors (desk-nav Task A, D-8100). The fleet header copy, "
    + 'still drawn on the phone, is the one the `.bell` entry is about.',
};

/** Does the rule with exactly this selector declare the floor token? */
const selectorHasFloor = (sel: string): boolean =>
  RULES.some((r) => r.sel === sel && /--tap-min/.test(r.body));

/** Every hand-drawn CONTROL, keyed by file and class.
 *
 *  NOT JUST `<button>`, which is what this census covered for one commit and
 *  is the blind spot that commit left: the app draws SEVENTEEN interactive
 *  elements that are not buttons — a `role="link"` strip, two `<select>`s,
 *  two `<textarea>`s, two radios, a `<div onClick>` and eight `<a>`s — and a
 *  census that says "every hand-drawn control" while reading one tag name is
 *  making a claim it does not check.
 *
 *  WHAT COUNTS AS ONE. A `<button>`; an `<a>` with an `href` or an `onClick`;
 *  `<select>` and `<textarea>`; a checkbox or radio `<input>`; anything
 *  carrying `role="button"`, `"link"` or `"switch"`; and a lowercase element
 *  with an `onClick` of its own. What does NOT count is `tabIndex={-1}`
 *  without a handler: `.bucket-head-label` is a programmatic focus target,
 *  not a control, and treating it as one would ask a `<span>` to be 44px for
 *  nobody's benefit. */
function controls(): Map<string, number[]> {
  const found = new Map<string, number[]>();
  const walk = (dir: string): string[] => {
    const out: string[] = [];
    for (const e of readdirSync(dir).sort()) {
      const p = path.join(dir, e);
      if (statSync(p).isDirectory()) out.push(...walk(p));
      else if (p.endsWith('.tsx') && !p.endsWith('.stories.tsx')) out.push(p);
    }
    return out;
  };
  for (const file of walk(APP_SRC)) {
    const src = ts.createSourceFile(
      file, readFileSync(file, 'utf8'), ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
    const visit = (n: ts.Node): void => {
      if (ts.isJsxElement(n) || ts.isJsxSelfClosingElement(n)) {
        const open = ts.isJsxElement(n) ? n.openingElement : n;
        const tag = open.tagName.getText();
        let cls = '(none)';
        let role: string | null = null;
        let type: string | null = null;
        let onClick = false;
        let href = false;
        for (const a of open.attributes.properties) {
          if (!ts.isJsxAttribute(a)) continue;
          const name = a.name.getText();
          const init = a.initializer;
          const lit = init !== undefined && ts.isStringLiteral(init) ? init.text : null;
          if (name === 'className') cls = lit ?? staticHead(init) ?? (init === undefined ? '(none)' : '(computed)');
          if (name === 'role') role = lit;
          if (name === 'type') type = lit;
          if (name === 'onClick') onClick = true;
          if (name === 'href') href = true;
        }
        const lower = tag[0] === tag[0]?.toLowerCase();
        const interactive =
          tag === 'button'
          || (tag === 'a' && (href || onClick))
          || tag === 'select' || tag === 'textarea'
          || (tag === 'input' && (type === 'checkbox' || type === 'radio'))
          || role === 'button' || role === 'link' || role === 'switch'
          || (onClick && lower && tag !== 'button' && tag !== 'a');
        if (interactive) {
          const line = src.getLineAndCharacterOfPosition(n.getStart()).line + 1;
          const key = `${path.relative(APP_SRC, file)} <${tag}> ${cls}`;
          const prev = found.get(key);
          if (prev === undefined) found.set(key, [line]); else prev.push(line);
        }
      }
      n.forEachChild(visit);
    };
    visit(src);
  }
  return found;
}

/** Every hand-drawn control, with the way it reaches a thumb. */
const CONTROLS: Record<string, string> = {
  // ── TOKEN: the control's own rule declares the floor ─────────────────────
  'fleet/AccountKnob.tsx <button> acct-switch':
    'TOKEN. The Accounts card\'s switch (`LaneSwitch`): the kill switch (D-7732) and "Start new sessions here" (D-8195), a 36px track inside a tap-floor box.',
  'fleet/NewSessionSheet.tsx <button> acct-change': 'TOKEN. The change-account line above the project list.',
  'session/PastedTextChip.tsx <a> msg-paste':
    'TOKEN. A pasted text the session received as a file, drawn in its place in the user bubble (desktop-polish wave '
    + '194): a block of its own line that opens the saved file, its rule `.msg-user .msg-paste` holding the floor.',
  'fleet/chips.tsx <button> acct-disclosure':
    'TOKEN. "show other pools (N)" — ONE entry where there were two, because '
    + 'the two sheets that drew it were drawing the same button down to the '
    + 'parenthesised count (`OtherPoolsDisclosure`). The rule it leans on is '
    + 'unchanged; what is gone is the second copy of the markup.',
  'fleet/AbandonSheet.tsx <a> (computed)':
    'VARIANT buttonVariants. The abandon sheet\'s two stand-alone links (the runs rebuild, D-8073): "See this run" and, under '
    + '"This run already closed.", "Open record": `GHOST_ANCHOR`, the ghost button on an anchor, whose `min-h-tap` this census checks.',
  'fleet/SessionActionsSheet.tsx <a> (computed)':
    'VARIANT buttonVariants. The session actions sheet\'s Docs row (docs design 4.8; a link since desktop polish wave 174, so the '
    + 'browser\'s middle click and copy link work on it): `GHOST_ANCHOR`, the ghost button on an anchor, whose `min-h-tap` this census checks.',
  'fleet/GroupAbandonSheet.tsx <a> (computed)':
    'VARIANT buttonVariants. The group sheet\'s "Open record" links (the runs rebuild, D-8074): `GHOST_ANCHOR`, the ghost button on an anchor, '
    + 'whose `min-h-tap` this census checks.',
  'screens/RunCloseSection.tsx <a> (computed)':
    'VARIANT buttonVariants. The Turn on sheet\'s run links (the runs rebuild, Task 26, D-8077): `GHOST_ANCHOR`, the ghost button on an anchor, '
    + 'whose `min-h-tap` this census checks.',
  'fleet/GroupAbandonSheet.tsx <button> group-abandon-row':
    'TOKEN. A ticked run in the group sheet (D-8074): the whole line is one `role="checkbox"` button, and `.group-abandon-sheet .group-abandon-row` '
    + 'declares the floor.',
  'accounts/RunFrame.tsx <a> (computed)':
    'VARIANT buttonVariants. The sign-in URL card\'s Open ↗ (accounts plan Task A22, D-7849): the primary at ≥900 (52px, '
    + '`acct-open-primary`) and the ghost below 900 (`GHOST_ANCHOR`). An anchor, not a button, because it opens the '
    + 'sign-in page in a new tab; the styling is the button\'s, whose base carries `min-h-tap`.',
  'fleet/CollectLaneSection.tsx <a> (computed)':
    'VARIANT buttonVariants. The paused Cleanup pause card\'s one resume door, '
    + 'a link to Runs that stands alone in the card foot, so it wears the ghost '
    + 'button (`min-h-tap` in its base) rather than TextLink\'s inline shape.',
  'fleet/PasskeyNotice.tsx <button> passkey-notice': 'TOKEN. A standing fact about the box, tappable to act on it.',
  'fleet/PoolList.tsx <button> pool-row': 'TOKEN. Both rows of the pool picker.',
  'fleet/ProjectCardHead.tsx <button> proj-card-add': 'TOKEN, and OVERLAY below: the rule carries the token and the ::before carries the hit area.',
  'fleet/ProjectCardHead.tsx <button> proj-card-pool': "TOKEN. The card's pool tag.",
  'fleet/ProjectCardHead.tsx <button> proj-card-toggle': 'TOKEN. The card head — one of the six floors this wave converted from a literal.',
  'fleet/SessionLine.tsx <button> sess-actions': 'TOKEN, and OVERLAY below.',
  'screens/AccountsScreen.tsx <button> accounts-session': 'TOKEN. A session row on the accounts screen.',
  'screens/AccountsScreen.tsx <button> proj-card-pool acct-pool-chip': "TOKEN. The card's pool tag, reused as a chip.",
  'screens/FleetScreen.tsx <button> fab': 'TOKEN by VALUE, not by name — see FLOOR_BY_VALUE.',
  'skins/instrument/PhoneFab.tsx <button> fab': "TOKEN by VALUE, not by name — see FLOOR_BY_VALUE. Instrument's round + below 900 (T2b, D-6328).",
  'screens/FleetScreen.tsx <button> notice-x': 'TOKEN. The notice dismiss.',
  'screens/settings/SettingsIndex.tsx <a> settings-index-row text-ink-primary no-underline':
    'TOKEN. A Settings index row (settings Task R2b1, D-5504): the whole row is the link, at least 64px and never '
    + 'under the token (`max(64px, var(--tap-min))`).',
  'skins/frame.tsx <a> skip-link':
    'TOKEN. The frame\'s "Skip to content" link (W2 Task S2b): visually hidden until focused, '
    + 'then `.skip-link:focus` declares the floor. Its first focusable element, so a keyboard reaches it first.',
  'skins/refined/TranscriptRow.tsx <button> ref-tool-group-row':
    "TOKEN. Refined's grouped tool row (W2 Task S13b, D-5475): the whole line is the disclosure that opens the run.",
  'session/HistoryTab.tsx <button> htl-head':
    'TOKEN. A row of the History sheet\'s timeline (desktop polish wave 230): the whole line, dot, sentence and time, is the '
    + 'disclosure that opens the event; `.htl .htl-head` declares the floor, and only a desk with a fine pointer reads it denser.',
  'session/ToolActivityRow.tsx <button> tool-activity-row':
    'TOKEN. The tool-activity row (desktop polish wave 168): the whole line is the disclosure that opens the stretch; '
    + '`.tool-activity-row` declares the floor.',
  'session/ToolActivityRow.tsx <button> tool-activity-answer':
    'TOKEN. The wait line\'s control on the current turn\'s tool-activity row (desktop polish wave 168): `.tool-activity-answer` '
    + 'declares the floor.',
  'session/SessionWorktrees.tsx <button> sess-worktree-name':
    'TOKEN. A worktree row\'s short name in the overview card\'s Worktrees section (desktop polish wave 231, review fix round '
    + '1, F1): a tap, a click, Enter or Space opens the row\'s details, which a touch screen cannot hover for. On a coarse '
    + 'pointer `.overview .sess-worktree .sess-worktree-name` declares the floor, beside the row\'s controls, so the row, '
    + 'that tall already wherever it has controls, does not grow.',
  'inspector/HistorySection.tsx <button> insp-link':
    "TOKEN. The inspector's door to the session's history (W2 Task S8, D-5474): `.insp-link` declares the floor.",
  'inspector/InspectorSection.tsx <button> insp-fold':
    "TOKEN. An overview card section heading's one button, which folds and opens the section (desktop polish wave 221, "
    + 'spec section 2.7): `.overview .insp-fold` declares the floor.',
  'inspector/InspectorSection.tsx <button> insp-link insp-more':
    "TOKEN. The overview card's See all and Show fewer under a list's rows (session overview card A1; wave 221): "
    + '`.insp-link` declares the floor.',
  'inspector/GoalRows.tsx <a> insp-goal insp-goal-link':
    'TOKEN. A Programme goal linked to its spec: the whole row clears both tap floors on a coarse pointer.',
  'inspector/GoalRows.tsx <a> insp-link insp-goals-all':
    'TOKEN. See all goals opens the Work map; the shared `.insp-link` rule declares the floor.',
  'inspector/OverviewDoorsSection.tsx <button> (computed)':
    "SELECTOR .insp-link. The overview card's History row and the Overview section's closing rows, Move to another account, "
    + 'Renew now and Archive or Restore (session overview card A3; desktop polish wave 232, which removed the ⋯ menu): the '
    + 'class is `insp-link`, with `insp-link--danger` added on Archive for the danger tone only, so `.insp-link` declares the floor.',
  'inspector/OverviewDoorsSection.tsx <a> insp-link':
    "TOKEN. The overview card's Docs row (desktop polish wave 232): a link, as the ⋯ menu's Docs item was, so the browser's "
    + 'middle click and copy link work on it; `.insp-link` declares the floor.',
  'inspector/OverviewCard.tsx <button> overview-unfold':
    "TOKEN. A folded column's unfold door, the one control on the overview card's rail (session overview card B3): "
    + '`.overview-unfold` declares the floor.',
  'inspector/OverviewHandle.tsx <button> overview-handle':
    "TOKEN. The overview card's handle on a phone, above the composer and as the open sheet's first row (session overview "
    + 'card C1): a full-width row, `.overview-handle` declares the floor.',
  'screens/MailScreen.tsx <button> mail-chip': 'TOKEN. Both filter chips.',
  'screens/RunFind.tsx <a> rf-link': 'TOKEN. A search result (the runs rebuild, D-8072): the whole result row is the link, `--tap-min` tall in run-find.css.',
  'screens/StuckBand.tsx <button> run-abandon': 'TOKEN. The abandon door, on a stuck row alone (the runs rebuild, D-8074).',
  'screens/StuckBand.tsx <button> run-open': 'TOKEN. A stuck row\'s open door: `.run-row .run-open` declares the floor.',
  'screens/StuckBand.tsx <button> stuck-head-toggle': 'TOKEN. A Stuck head\'s fold toggle (D-8074): `.stuck-head .stuck-head-toggle` declares the floor.',
  'screens/StuckBand.tsx <a> run-waiting-line': 'TOKEN. The "Waits behind a stuck run." link on a Waiting row (D-8074): `.run-row .run-waiting-line` declares the floor.',
  'screens/StuckBand.tsx <a> run-coordinator': 'TOKEN. A Waiting row\'s Open the coordinator link (D-8074): `.run-row .run-coordinator` declares the floor.',
  'screens/StuckBand.tsx <button> stuck-head-group': 'TOKEN. A Stuck head\'s group control (D-8074): `.stuck-head .stuck-head-group` declares the floor.',
  'screens/ProgrammeCard.tsx <a> programme-card-marker': 'TOKEN. A card\'s "needs you · N" link (D-8075): `.programme-card .programme-card-marker` declares the floor.',
  'screens/ProgrammeCard.tsx <a> programme-card-name': 'TOKEN. A programme\'s name, the door to its page, on a card and a Finished row (D-8075): `.programme-card .programme-card-name` and `.programme-finished-row .programme-card-name` declare the floor.',
  'screens/ProgrammeCard.tsx <a> programme-finished-all': 'TOKEN. Finished\'s "All runs, newest close first" link (D-8075): `.programme-fold .programme-finished-all` declares the floor.',
  'screens/ProgrammeCard.tsx <button> programme-fold-toggle': 'TOKEN. The Quiet programmes and Finished fold toggles (D-8075): `.programme-fold .programme-fold-toggle` declares the floor.',
  'screens/RunRow.tsx <button> run-open': 'TOKEN. The open door.',
  'ledgers/ProgrammeRuns.tsx <a> pv-marker': 'TOKEN. The head\'s needs-you link (D-8075): `.pv-head .pv-marker` declares the floor.',
  'ledgers/ProgrammeRuns.tsx <a> pv-coordinator-link': 'TOKEN. The head\'s link to the programme\'s coordinator (D-8075): `.pv-head .pv-coordinator-link` declares the floor.',
  'screens/RunDetailScreen.tsx <a> rd-wait-link': 'TOKEN. The link a planned run behind a stuck run draws in the header (the runs rebuild, D-8072): `.rd-wait-link` declares the floor.',
  'screens/RunRow.tsx <a> run-wait': 'TOKEN. The link a planned run behind a stuck run draws (the runs rebuild, D-8072): `.run-row a.run-wait` declares the floor.',
  'screens/RunsScreen.tsx <a> closed-today-link': 'TOKEN. Closed today\'s three counts (§8.2 item 5, check 9): `.closed-today .closed-today-link` declares the floor.',
  'screens/RunsScreen.tsx <a> runs-info-link': 'TOKEN. The board\'s information line, when it names one run (D-8072): `.runs-info .runs-info-link` declares the floor.',
  'session/ChatList.tsx <button> jump-latest': 'TOKEN. The jump-to-latest affordance.',
  'session/Composer.tsx <button> draft-cancel': 'TOKEN. The draft cancel.',
  'session/Composer.tsx <button> send-btn': 'TOKEN. Send.',
  'session/Composer.tsx <button> slash-item': 'TOKEN. A slash-command row — one of the six floors this wave converted from a literal.',
  'session/AskParts.tsx <button> ask-tab': 'TOKEN. A tab-strip chip (AskTabs, decision ask-tab-strip), one per question and Submit, which both ask sheets render.',
  'session/AskParts.tsx <button> dlg-reply-send': 'TOKEN. Send, beside the own-words field (OwnWords, D-5090), which both ask sheets render.',
  'session/EnvelopeSheet.tsx <button> dlg-later': 'TOKEN. Every "Not now" row, rendered by TerminalCta — which lives beside the envelope sheet and is imported back by the controller.',
  'session/AskParts.tsx <button> opt-preview-toggle': 'TOKEN. The option preview disclosure (OptionPreview, moved here from DialogSheet by D-6325).',
  'session/TerminalDrawer.tsx <button> term-view':
    'TOKEN, and OVERLAY below. The terminal drawer\'s header chips — the view\'s '
    + 'flip and the offer of the grid (D-5005) — one class, two buttons. The pill '
    + 'is @ccrc/ui\'s Chip at about 20px; growing it to 44 would take that much '
    + 'glass from a phone whose keyboard is up, so the ::before carries the floor.',
  'session/WrappedView.tsx <div> term-wrap':
    'TOKEN. The terminal drawer\'s wrapped view (D-5006): a `<div onClick>` because '
    + 'the whole glass is the tap that focuses the terminal and types (operator '
    + 'ruling R-LIVE). It is `inset: 0` over the glass, and declares the floor so '
    + 'a glass a keyboard squeezes never leaves it under a tap.',

  // ── not buttons: the seventeen the first spelling of this census missed ──
  'fleet/AccountsStrip.tsx <div> accounts-strip':
    'TOKEN. The PLACEHOLDER strip only (T2c, D-6329): with no lane to show it is a `role="link"` div with '
    + '`tabIndex={0}` and a keydown handler, the door D-161 calls the only door to /accounts. With lanes to show the '
    + 'same div is a plain `role="group"` and no control. `.accounts-strip[role="link"]` declares the floor.',
  'fleet/AccountsStrip.tsx <div> account-gauge':
    'TOKEN. A lane\'s card: a `role="link"` div, one roving tab stop across the cards, the door to its lane '
    + '(`actionDoor(\'open-lane\', …)`). `.account-gauge` declares the floor at every width, since a weekly-only or '
    + 'no-reading card is otherwise 20 to 36px tall.',
  // THE TWO DROPDOWNS LEFT THIS CENSUS, and the right way round: they are
  // `<Select>` (@ccrc/ui) now, so the app draws no dropdown by hand and there
  // is nothing here to classify — the same reason no `<Button>` call site
  // appears above. Their floor moved with them, from `.route-select`'s
  // `min-height: var(--tap-min)` to the component's own `min-h-tap`, which
  // `tap-targets.test.tsx` reads off the class string exactly as it reads
  // `TEXT_INPUT`'s. A floor deleted inside the package reds a test in the app.
  'fleet/SessionLine.tsx <div> sess-body':
    'TOKEN. Not a control so much as the row\'s convenience forwarder for the '
    + 'dead space between cells — its own comment argues at length why it is a '
    + 'div and not a button. It declares the floor anyway, because it IS what '
    + 'a thumb lands on, and one of the six literals this branch converted was '
    + 'this rule.',
  // THE RADIOS LEFT THIS CENSUS with the dropdowns above, and for the same
  // reason: they are `<Radio>` / `<RadioFieldset>` (@ccrc/ui) now, so the app
  // draws no radio by hand. The verdict this entry carried — SELECTOR
  // `.settings-option`, "a radio IS small, and the hit area is the LABEL that
  // wraps it" — is unchanged as an argument; what changed is where it is
  // enforced. `RADIO_OPTION` carries `min-h-tap` and `tap-targets.test.tsx`
  // reads it off the component, exactly as it reads `TEXT_INPUT`'s.
  'screens/DigestScreen.tsx <textarea> digest-correct-input':
    'TOKEN. The digest\'s correction box (D-5300): `.digest-correct-input` is '
    + '`min-height: calc(var(--tap-min) * 2)`, two floors tall, because it '
    + 'opens at three rows for a sentence and grows by its own resize handle.',
  'ledgers/OverturnSheet.tsx <textarea> wl-overturn-note':
    'TOKEN. The Overturn sheet\'s note box (D-8126): `.wl-overturn-note` is '
    + '`min-height: calc(var(--tap-min) * 2)`, two floors tall, because the '
    + 'operator writes a sentence into it and it grows by its own resize handle.',
  'flows/FlowsScreen.tsx <textarea> flow-prompt':
    'TOKEN. A Flows step\'s prompt (flows design 2026-11-19 §9): `.flow-prompt` is `min-height: calc(var(--tap-min) * 3)`, '
    + 'three floors tall, because a prompt is a paragraph and grows by its own resize handle.',
  'session/Composer.tsx <textarea> composer-input':
    'TOKEN by VALUE — see FLOOR_BY_VALUE. `padding: 10px 0` around '
    + '`--fs-input` (16px) at `--lh-normal` (1.5) is 10 + 24 + 10 = 44 exactly, '
    + 'and the rule\'s own comment reads "1 → 6 lines, then inner scroll". The '
    + 'single-line state IS the floor; `var(--tap-min)` here would fight the '
    + 'line-box arithmetic rather than express it.',
  'session/PrSheet.tsx <a> (computed)':
    'VARIANT buttonVariants. Three "Open on GitHub" anchors wearing the design '
    + 'system\'s own ghost button — `buttonVariants()` carries `min-h-tap` in '
    + 'its base, which this census checks rather than trusts. An anchor, not a '
    + 'button, because it navigates to GitHub; the styling is the button\'s.',
  'ledgers/ItemActs.tsx <a> (computed)':
    'VARIANT buttonVariants. The three link doors of a refused-close item (the runs rebuild, Task 27, D-8077): "Open the PR", "Open the '
    + 'worker" and "Open the coordinator": `GHOST_ANCHOR`, the ghost button on an anchor, whose `min-h-tap` this census checks. Anchors, '
    + 'not buttons, because they navigate; each stands alone on the row, so none is an in-sentence TextLink.',
  'ledgers/ProgrammeScreen.tsx <a> (computed)':
    'VARIANT buttonVariants. The Goals page\'s "N waiting on you" link to the one Waiting on you list, filtered to the '
    + 'programme (desktop-polish PL11, D-7986): `GHOST_ANCHOR`, the ghost button on an anchor, whose `min-h-tap` this '
    + 'census checks. An anchor, not a button, because it navigates; it stands alone, so it is no in-sentence TextLink.',
  'ledgers/ProgrammeHeader.tsx <a> (computed)':
    'VARIANT buttonVariants. The programme header\'s picker rows (desktop polish wave 234): each row links to that programme\'s '
    + 'page: `GHOST_ANCHOR`, the ghost button on an anchor, whose `min-h-tap` this census checks. An anchor, not a button, '
    + 'because it navigates; it stands alone in its row, so it is no in-sentence TextLink.',
  'ledgers/WorkMapTab.tsx <a> (computed)':
    'VARIANT buttonVariants. The Work map\'s run pills (desktop polish wave 234, review 4952 F5): one per run a ticket names, each '
    + 'opening that run: `GHOST_ANCHOR`, the ghost button on an anchor, whose `min-h-tap` this census checks. An anchor, not a button, '
    + 'because it navigates; it stands alone beside the row\'s facts, so it is no in-sentence TextLink.',
  'ledgers/RunsPanel.tsx <a> (computed)':
    'VARIANT buttonVariants. The Runs & claims tab\'s run rows (desktop polish wave 235): the row\'s run, the run a review reviews, '
    + 'its tickets\' epics and the run it waits on: `GHOST_ANCHOR`, the ghost button on an anchor, whose `min-h-tap` this census '
    + 'checks. Anchors, not buttons, because they navigate; each stands alone in its cell, so none is an in-sentence TextLink.',
  'ledgers/ClaimsPanel.tsx <a> (computed)':
    'VARIANT buttonVariants. The Runs & claims tab\'s claim rows (desktop polish wave 235): the claim\'s run and its holder\'s '
    + 'session: `GHOST_ANCHOR`, the ghost button on an anchor, whose `min-h-tap` this census checks. Anchors, not buttons, because '
    + 'they navigate; each stands alone in its row, so neither is an in-sentence TextLink.',
  'ledgers/ProgrammeDocsPanel.tsx <a> (computed)':
    'VARIANT buttonVariants. The Work map\'s documents panel (desktop polish wave 239): each key document\'s title and See all '
    + 'open the Docs reader: `GHOST_ANCHOR`, the ghost button on an anchor, whose `min-h-tap` this census checks. Anchors, not '
    + 'buttons, because they navigate; each stands alone in its row, so none is an in-sentence TextLink.',
  'screens/RunDetailScreen.tsx <a> (computed)':
    'VARIANT buttonVariants. The run page\'s stand-alone links (the runs rebuild, D-8072): "Back to Runs" under "There is '
    + 'no run N.", and the controls "Open the session" and "Open the coordinator": `GHOST_ANCHOR`, the ghost button on an '
    + 'anchor, whose `min-h-tap` this census checks. Anchors, not buttons, because they navigate; each stands alone, so '
    + 'none is an in-sentence TextLink.',
  'screens/RunsScreen.tsx <a> (computed)':
    'VARIANT buttonVariants. The board\'s foot link to Advanced (the runs rebuild, D-8073): `GHOST_ANCHOR`, the ghost button on an '
    + 'anchor, whose `min-h-tap` this census checks. An anchor, not a button, because it navigates; it stands alone, so it is no '
    + 'in-sentence TextLink.',
  'lib/markdown.tsx <a> (none)':
    'INLINE. Links inside a sentence: react-markdown\'s `a` mapping, which moved '
    + 'here with the rest of chat\'s component map (native Docs reader W4), '
    + 'the plain link a refused image source renders as instead, and `ChatLink`, '
    + 'chat\'s one anchor, which the bare-URL splitter in a user turn draws too '
    + '(chat reading Task L, D-8062). WCAG 2.2 SC 2.5.8 exempts a target that is '
    + '"in a sentence or block of text", and it has to: giving a link in prose a '
    + '44px box would reflow the prose around every link.',
  'session/MessageBubble.tsx <a> msg-img-link':
    'INLINE, with a different reason: the anchor wraps an IMAGE and '
    + '`.msg-img-link` is `height: auto`, so the target is whatever the image '
    + 'measures. An attachment thumbnail is already far above the floor; a '
    + 'min-height here would letterbox a wide one.',
  'lib/markdown.tsx <a> msg-img-link':
    'INLINE, the same reason: the image a Markdown link or image draws, in '
    + 'chat\'s component map since W4. The target is the image.',
  'session/MessageBubble.tsx <a> msg-attach-doc':
    'UNDER, 34.5px in its one-line state: `--sp-2` (8px) above and below '
    + '`--fs-2xs` (11px) at `--lh-normal`, plus its 1px border. A sent '
    + 'DOCUMENT\'s name chip (#152), drawn in the shape of `.msg-attach-gone` '
    + 'beside it on purpose. Above SC 2.5.8\'s 24 and as wide as its grid '
    + 'column, so it is short only vertically; growing it is a visual change '
    + 'to a shape main shipped, and that is a ruling, not a reconcile.',
  'session/PrSheet.tsx <textarea> pr-body-preview':
    'UNDER, 40px in its one-line state: `--sp-2` (8px) around '
    + '`--fs-input` at `--lh-normal`. It is a BODY PREVIEW — `max-height: '
    + '40vh` with its own scroll — so one line is not a state it is ever in '
    + 'with content; the measurement is recorded rather than the claim that it '
    + 'cannot happen.',

  // ── the rest, argued one at a time ───────────────────────────────────────
  'fleet/NotificationBell.tsx <button> (computed)':
    'UNDER .bell, about 25px: 4px of padding around `--fs-lg` at line-height 1 '
    + 'in the FLEET HEADER, while `.settings-bell-row .bell`, the SAME component '
    + 'in Settings, declares both floors. Two copies of one component, drifted; '
    + 'this census found it. Grown to 44px once on this branch and reverted to '
    + 'main\'s size (the operator\'s no-visual-change ruling, 2026-10-15): it '
    + 'moves the fleet header, so it is its own change.',
  'fleet/SessionMeta.tsx <button> sess-held':
    "SELECTOR .sess-line. Inline text in the row's meta line, not a box of its "
    + 'own: what gets tapped is the ROW, and the row declares the floor. Its own '
    + 'rule sets type and truncation and no geometry at all.',
  'fleet/SessionLine.tsx <button> sess-open':
    'SELECTOR .sess-body. Documented and separately tested: the floor lives on '
    + "`.sess-body`, the block the row's click forwarder is on, and "
    + '`fleet-css.test.ts` asserts `.sess-open` must NOT regain a `min-height`. '
    + 'It is the label LINE inside the tap surface, not the surface.',
  'fleet/BucketBar.tsx <button> bucket-head-seen':
    'UNDER, 24px by `--sp-6`, and ARGUED in the stylesheet at length: WCAG 2.2 '
    + "SC 2.5.8's floor, chosen because the `::before` overlay the two OVERLAY "
    + 'entries use would overhang neighbours that are INERT, turning a near-miss '
    + 'that does nothing today into an irreversible activation. The only safe '
    + 'direction here is growing the visible box, which is a design change — '
    + 'made once on this branch (V2) and ruled back out to main\'s size by the '
    + 'operator (2026-10-15).',
  'session/PendingBubble.tsx <button> (none)':
    'SELECTOR .pending-actions button. The `Discard` button, with no class at '
    + 'all — and covered anyway, because the floor is on an ELEMENT selector. '
    + 'This is the entry that argues for the SELECTOR arm: a census keyed on '
    + 'classes alone would have had nothing to say about it.',
  'session/PendingBubble.tsx <button> pending-retry':
    'SELECTOR .pending-actions button. The same rule.',
  'session/PendingBubble.tsx <button> pending-send-it':
    'SELECTOR .pending-actions button. The same rule, and chat.css says so in '
    + 'its own words: it inherits min-height from `.pending-actions button`, so '
    + 'the tap target is the shared token.',
  'lib/markdown.tsx <button> code-block-copy':
    'UNDER `--tap-min` and ABOVE the WCAG floor: 32px by `--sp-8`, declared '
    + 'in `ui/src/components/prose.css`, against SC 2.5.8\'s 24. A deliberate '
    + 'token rather than an oversight. Left as it is this wave for the reason '
    + 'the operator chose that floor: the copy button sits on the code well\'s '
    + 'bar beside the language label, and a 44px bar is a different code block.',
  'session/MessageBubble.tsx <button> compaction-head':
    'UNDER `--tap-min` and ABOVE the WCAG floor: about 29px — `--sp-2` (8px) '
    + 'above and below `--fs-sm` (13px) at line-height 1 — against SC '
    + '2.5.8\'s 24. A full-width disclosure, so it is easy to hit horizontally '
    + 'and short only vertically, and 44 would add about 15px to EVERY '
    + 'compaction marker in a transcript. Grown to 44 once on this branch (V2) '
    + 'and ruled back to main\'s size by the operator (2026-10-15).',
  'session/SessionHeader.tsx <button> (computed)':
    'UNDER .metachip, about 19px: `padding: 3px 9px` around `--fs-2xs` (11px) '
    + 'at line-height 1, plus a hairline. BOTH meta chips, since their classes '
    + 'went through `metaChipTone()` — the model chip\'s used to be a literal and '
    + 'had a key of its own here; what the typed map cost this census is the '
    + 'ability to tell two computed controls in one file apart, and what it '
    + 'bought is that `className="metachip--modl"` stopped compiling. The model '
    + 'and effort chips are TAPPABLE (they open their choosers), which is what '
    + 'makes this a floor question rather than a label — the smallest controls '
    + 'in the app, and this census found them. Grown on this branch (24px, then '
    + '`--tap-min` as V1) and ruled back to main\'s size by the operator '
    + '(2026-10-15): at phone width the meta row wraps, so the growth cost the '
    + 'session header up to 53px. An overlay stays barred: it would overhang the '
    + 'OTHER chip, and both are live choosers. The citation is REQUIRED because '
    + 'the class is computed: see CITES_A_RULE.',
  'session/SessionHeader.tsx <button> chat-title-text':
    'UNDER `--tap-min`: drawn about 19px, the session title\'s one line, `--fs-base` (15px) at `--lh-tight` (1.25), and '
    + 'the whole width the title takes. Its tap shows a cut title whole on a touch screen, which has no hover (desktop '
    + 'polish wave 229, review fix round 1). On a coarse pointer its hit area grows, not the drawn header (desktop polish '
    + 'wave 231, carry G4): equal padding and negative margin on the button, past the heading, which clips the title only '
    + 'sideways there, take it 4px up, the row gap to the doors row, and 12px down: into Instrument\'s 12px bottom padding, and '
    + 'in Refined, whose header\'s bottom padding is 8px, 4px past it onto the header\'s lower edge, where nothing else takes a '
    + 'tap; a status wrapped under the title is painted above the button there, so it takes its own taps in both skins (desktop '
    + 'polish wave 232, review 4935 F1; before it, Instrument\'s title took them). The heading\'s own box stays the drawn line (review fix round 2). About 35px '
    + 'in all, and the closed header keeps its height. 44 would make the closed header taller, and the ruling lets the header grow '
    + 'only while the title is open.',
  // ── native Docs reader W5 part 1 (docs/ and the fleet header's door), which landed after this census ────────
  // Every Docs control carries `min-height: var(--tap-min)` in its own docs.css rule (docs.css's TAP FLOOR header;
  // tap-targets.test.tsx pins each rule and its rendered class); the exemption is a link in running text.
  'docs/DocsHead.tsx <button> docs-back': 'TOKEN. The Docs header\'s up-one-level chevron.',
  'docs/DocsHead.tsx <button> docs-crumbs-more': "TOKEN. The phone's leading … in the crumbs, which opens the full path.",
  // The desk head's truth line (desk-nav Part B, D-8101) draws these two at `--docs-line-h`: 28 px under a fine pointer,
  // the tap floor under a coarse one. Their own rules carry `--tap-min` everywhere else (review 1697 F9(d); D-8139).
  'docs/DocsHead.tsx <button> docs-fresh':
    "DENSE .docs-full > .docs-truth .docs-fresh. The freshness chip at the truth line's end, which fetches from origin.",
  'docs/DocsHead.tsx <button> docs-copy': 'DENSE .docs-full > .docs-truth .docs-copy. Copy commit, on the truth line.',
  'docs/DocsHead.tsx <button> docs-more':
    "TOKEN. Page details, the compact row's last button (the phone-header plan of 2026-11-03), which opens the panel "
    + 'holding the crumbs, the truth line and the link actions.',
  'docs/DocsHead.tsx <button> docs-title':
    "TOKEN. The one bar's title (the library 1.1 take-up plan), which opens the details panel holding the crumbs, the "
    + 'truth line and the actions.',
  'docs/DocsHead.tsx <button> docs-tool':
    "TOKEN. One of the reader's tools on the one bar (quick jump, contents, a plan's Outline), which runs the frame's command.",
  'docs/DocsHead.tsx <button> docs-action docs-share':
    "TOKEN. Share (spec 4.16), after View on GitHub: a <button> wearing the header's link-action class, `.docs-action`, "
    + 'whose rule carries the floor.',
  'docs/DocsHead.tsx <button> docs-action docs-export':
    "TOKEN. Export (spec 4.17), after Share on a leaf: a <button> wearing the header's link-action class, `.docs-action`, "
    + 'whose rule carries the floor.',
  'docs/DocsHead.tsx <button> docs-action docs-print':
    "TOKEN. Print (the parity spec 4.6), after Export on a leaf: a <button> wearing the header's link-action class, `.docs-action`, "
    + 'whose rule carries the floor.',
  'docs/DocsHead.tsx <button> docs-action docs-reader-mode':
    "TOKEN. Reader mode (the reader-mode spec 3.1), the first action of the row: a <button> wearing the header's link-action "
    + 'class, `.docs-action`, whose rule carries the floor.',
  'docs/DocsHead.tsx <select> docs-layout-select':
    "TOKEN. The Layout row's native select in Page details (X2 P5.1, spec 2026-11-18 4.2), beside Print: its own rule carries the floor.",
  'docs/DocsHead.tsx <a> docs-action': 'TOKEN. View on GitHub and Open committed version, standalone links in the header.',
  'docs/DocsHead.tsx <a> docs-action docs-open-in-browser':
    "TOKEN. Open in browser (native Docs reader wave 73), the header's last action: an <a> wearing the header's link-action class, "
    + '`.docs-action`, whose rule carries the floor.',
  'docs/DocsIndexView.tsx <button> docs-row': 'TOKEN. A project row of the Docs index, one button per row (spec 4.4).',
  'docs/comments/DocComments.tsx <button> docs-action docs-comment':
    "TOKEN. Comment (section comments SC4.3, D-9237), in Page details only, as Print is: a <button> wearing the header's link-action "
    + 'class, `.docs-action`, whose rule carries the floor.',
  'docs/comments/CommentSheet.tsx <textarea> docs-comment-text':
    'TOKEN. The section comment\'s text box (SC4.2): `.docs-comment-text` is `min-height: calc(var(--tap-min) * 3)`, three '
    + 'floors tall, because a comment is a paragraph and grows by its own resize handle. It wears that one class alone, whose rule '
    + 'in `docs/docs.css` draws the box (edge, radius, ground, ink, the input text size) from the design tokens.',
  'docs/DocsTreeView.tsx <button> docs-row': 'TOKEN. A section or entry row of a Docs directory, the same rule.',
  'docs/DocsTreeView.tsx <a> (computed)':
    'SELECTOR .docs-action, .docs-hint-link, .docs-owner-link. `DocsPageLink`, the in-app <a> every Docs view navigates through, takes its class from '
    + 'the call site: each standalone use passes one whose rule carries the floor (`.docs-crumb`, `.docs-action`, '
    + '`.docs-owner-link`, `.docs-hint-link`), and the one use with none is the failure view\'s "Did you mean …?" '
    + 'link inside its sentence (`.docs-fail-suggest a`), the inline exception docs.css states.',
  'docs/DocsLeaf.tsx <button> docs-leaf-action': "TOKEN. A leaf's Source and Download.",
  'docs/MockupView.tsx <button> docs-leaf-action':
    "TOKEN. The mockup viewer's one hand-drawn button (`Action`): Run and Stop scripts, Load external, Full screen, New tab, Source, "
    + "Close, Reload mockup and Render mockup, each the leaf's bordered `.docs-leaf-action`, whose own rule carries the floor.",
  'docs/MockupView.tsx <a> docs-hint-link':
    "TOKEN. An external link in the mockup's links list (native Docs reader C2 Task 8), opened with `openExternal` on tap: a standalone "
    + "line of the list wearing `.docs-hint-link`, whose own rule carries the floor.",
  'docs/artifact/ArtifactOffer.tsx <button> docs-leaf-action':
    "TOKEN. Open as artifact (X5 A5.1), beside every HTML page's walls view, the too-large view and the stand-in: the leaf's "
    + "bordered `.docs-leaf-action`, whose own rule carries the floor.",
  'docs/artifact/LaunchSheet.tsx <input> (none)':
    'SELECTOR .docs-artifact-check. One choice of the artifact launch sheet (X5 A5.2), an outside host or windows: a checkbox '
    + 'inside its label, whose rule carries the floor, so the whole label line toggles it.',
  'docs/artifact/LaunchSheet.tsx <a> (computed)':
    'VARIANT buttonVariants. The launch sheet\'s Open (X5 A5.2): the one real link to the artifact tab, with rel noopener noreferrer, '
    + 'drawn with the button variant classes.',
  'docs/DocMarkdown.tsx <button> doc-gate-btn': "TOKEN. The large-document gate's two choices.",
  'docs/DocMarkdown.tsx <button> doc-plain-action': "TOKEN. Plain text's Format anyway or Retry.",
  'docs/DocImage.tsx <button> doc-img-load': 'TOKEN. Load image, for an image the page budget held back.',
  'docs/DocImage.tsx <button> doc-img-action': "TOKEN. A refused image's Open externally or Open in the viewer.",
  'docs/DocImage.tsx <button> doc-img-link': "TOKEN. A loaded image's own button, which opens its leaf.",
  'docs/ReaderModeOverlay.tsx <button> docs-reading-exit': "TOKEN. Reader mode's Exit, at the left end of the overlay's bottom strip.",
  'docs/ReaderModeOverlay.tsx <button> docs-reading-aa': "TOKEN. Reader mode's Aa, which opens the reader's settings (D-8803).",
  'docs/ReaderModeOverlay.tsx <button> docs-reading-turn':
    "TOKEN. Reader mode's turn setting: the Pages and Scroll buttons between Exit and Aa in the overlay's bottom strip.",
  'docs/ReaderModeOverlay.tsx <div> docs-reading-top':
    "TOKEN. Reader mode's top strip: the document's title, and a tap anywhere on it hides the overlay; it holds no control, "
    + 'and its rule declares the floor.',
  'docs/ReaderModeOverlay.tsx <div> docs-reading-layer':
    "TOKEN. Reader mode's clear layer between the strips (`aria-hidden`, not focusable): a tap hides the overlay and does "
    + "nothing else, as the terminal drawer's wrapped view does with its glass. It is `inset: 0` over the reading area, and "
    + 'its rule declares the floor.',
  'docs/DocLink.tsx <a> (none)':
    'INLINE. The links inside a rendered document, react-markdown\'s `a` for Docs (in-app, fragment and external). '
    + 'WCAG 2.2 SC 2.5.8 exempts a target in a sentence or block of text, as for chat\'s `lib/markdown.tsx <a> (none)`.',
  // Overlord W1, answer marks: each box sits inside its own label, the hit area.
  'ledgers/AnswerMarkBox.tsx <input> (none)':
    'SELECTOR .wl-mark-hit. One of the operator\'s two answer marks on a Waiting on you question: a checkbox inside its '
    + 'label, whose rule carries the floor, so the whole label line toggles it.',
  // Overlord W1 home B and C: the Overlord's account set (Start's and Settings › Overlord's one fieldset), each box inside its
  // own label, the hit area.
  'overlord/AccountSetFieldset.tsx <input> (none)':
    'SELECTOR .ov-account-hit. One account pool, or untagged accounts, in the set the Overlord is started on or saved with: a '
    + 'checkbox inside its label, whose rule carries the floor, so the whole label line toggles it.',
  // Auto-start PR 4: the consent's one "Set these live too" box, in the confirm and in Start now's form.
  'overlord/ConsentConfirm.tsx <input> (none)':
    'SELECTOR .ov-account-hit. The one box that sets the listed consent lanes live with the consent: a checkbox inside its label, '
    + 'whose rule (the account set\'s) carries the floor, so the whole label line toggles it.',
  // Overlord W2 Settings: the secret field's multiline form, the private-name list's box in Settings › Overlord.
  'accounts/SecretField.tsx <textarea> acct-secret-text font-mono':
    'TOKEN. The secret field\'s multiline form (the private-name list): `.acct-secret-text` is '
    + '`min-height: calc(var(--tap-min) * 2)`, two floors tall, because the operator types one name a line into it and it '
    + 'grows by its own resize handle.',
  'docs/export/exportMarkdown.tsx <a> (none)':
    'INLINE. The links inside an exported document, `EXPORT_COMPONENTS.a` (docs W5 Export): drawn into the saved file, '
    + 'never into the app, and in a sentence or block of text, as for `docs/DocLink.tsx <a> (none)`.',
  'docs/export/buildExport.tsx <a> (none)':
    'INLINE. The "Links in this page" list of a saved mockup export (native Docs reader C2, Task 9; base 5.6.9 step 5): drawn '
    + 'into the saved file, never into the app, each link a line of text in the list, as for `docs/export/exportMarkdown.tsx <a> (none)`.',
  'screens/ReaderLab.tsx <a> (none)':
    'INLINE. The reader lab\'s one anchor, "Draft review frame (M-X3.16)" (native Docs draft review, X3 R2.3): it opens `/review#lab`, '
    + 'the measurement page, in a new tab, from inside the sentence that names it. An anchor and not `window.open`, which '
    + '`reader-lab-scans.test.ts` rule 1 forbids there. WCAG 2.2 SC 2.5.8 exempts a target in a sentence, as for `docs/DocLink.tsx <a> (none)`; '
    + 'its `href`, `target` and `rel` and its sentence are read below.',
};

/** OVERLAY entries name the pseudo-rule that reaches the floor. */
const OVERLAYS: Record<string, string> = {
  'fleet/ProjectCardHead.tsx <button> proj-card-add': '.proj-card-add::before',
  'fleet/SessionLine.tsx <button> sess-actions': '.sess-actions::before',
  'session/TerminalDrawer.tsx <button> term-view': '.term-view::before',
};

/** The TOKEN entries that reach the floor by VALUE rather than by name.
 *
 *  `.fab` is `height: 56px`, twelve pixels ABOVE it, because a floating action
 *  button is the one control sized for the thumb that is already moving;
 *  `var(--tap-min)` there would SHRINK it. `.composer-input` is `padding: 10px
 *  0` around `--fs-input` at `--lh-normal` — 10 + 24 + 10 = 44 exactly — and
 *  the token there would fight the line-box arithmetic instead of expressing
 *  it. Both say so in their own entries. */
const FLOOR_BY_VALUE = ['fab', 'composer-input'];

/** A template literal's STATIC HEAD — the hook class a call site spells
 *  before it interpolates a shared constant: `` `dlg-details-toggle
 *  ${EYEBROW}` `` keys as `dlg-details-toggle`.
 *
 *  WHY IT IS NOT `(computed)`. The chrome that moved into `EYEBROW` left the
 *  hook class exactly where it was, and the rule this census asks about is
 *  still keyed on that class in the stylesheet. Read as computed, five
 *  controls would have had to cite a rule that is right there in the
 *  key — and the entries that really are computed (a `cn()` call, a ternary)
 *  would have been joined by five that are not, which is how a "cite the
 *  rule" requirement stops meaning anything. A leading literal is as static
 *  as a whole literal; what follows it is not this census's question. */
function staticHead(init: ts.JsxAttributeValue | undefined): string | null {
  if (init === undefined || !ts.isJsxExpression(init)) return null;
  const e = init.expression;
  if (e === undefined || !ts.isTemplateExpression(e)) return null;
  const head = e.head.text.trim();
  return head === '' ? null : head;
}

/** The class expressions of a `(computed)` key's controls: the file's elements of that tag whose `className` is an expression
 *  the walk reads as computed (no literal, no template head), and that the walk counts as controls. */
function computedClassesOf(key: string): string[] {
  const file = path.join(APP_SRC, key.slice(0, key.indexOf(' <')));
  const tag = key.slice(key.indexOf(' <') + 2, key.indexOf('> '));
  const src = ts.createSourceFile(file, readFileSync(file, 'utf8'), ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
  const out: string[] = [];
  const visit = (n: ts.Node): void => {
    if (ts.isJsxElement(n) || ts.isJsxSelfClosingElement(n)) {
      const open = ts.isJsxElement(n) ? n.openingElement : n;
      const attrs = open.attributes.properties.filter(ts.isJsxAttribute);
      const init = attrs.find((a) => a.name.getText() === 'className')?.initializer;
      const named = (name: string): boolean => attrs.some((a) => a.name.getText() === name);
      if (open.tagName.getText() === tag && init !== undefined && ts.isJsxExpression(init) && init.expression !== undefined
        && staticHead(init) === null && (tag !== 'a' || named('href') || named('onClick'))) out.push(init.expression.getText());
    }
    n.forEachChild(visit);
  };
  visit(src);
  return out;
}

/** The class half of a key — past the file and past the `<tag>`. */
const classOfKey = (key: string): string => key.slice(key.indexOf('> ') + 2);

describe('hand-drawn controls', () => {
  it('registers every one', () => {
    const missing = [...controls().keys()].filter((k) => CONTROLS[k] === undefined).sort();
    expect(missing, 'a hand-drawn <button> with no entry — say how it reaches a thumb').toEqual([]);
  });

  it('keeps no stale entry', () => {
    const live = new Set(controls().keys());
    const stale = Object.keys(CONTROLS).filter((k) => !live.has(k)).sort();
    expect(stale, 'this control is gone or renamed — drop or re-key the entry').toEqual([]);
  });

  it('verifies every TOKEN claim against the stylesheets', () => {
    const wrong = Object.entries(CONTROLS)
      .filter(([, v]) => v.startsWith('TOKEN'))
      .filter(([k]) => {
        const cls = classOfKey(k);
        if (cls.startsWith('(')) return true;
        if (FLOOR_BY_VALUE.includes(cls)) return false;
        return !cls.split(/\s+/).some(classHasFloor);
      })
      .map(([k]) => k).sort();
    expect(wrong, 'claims TOKEN but no rule selecting it declares --tap-min').toEqual([]);
  });

  it('verifies every SELECTOR claim names a rule that carries the floor', () => {
    const cited = Object.entries(CONTROLS)
      .filter(([, v]) => v.startsWith('SELECTOR'))
      .map(([k, v]) => [k, /^SELECTOR (.+?)\.(?:\s|$)/.exec(v)?.[1] ?? ''] as const);
    expect(cited.length, 'the SELECTOR arm has entries').toBeGreaterThan(3);
    const broken = cited
      .filter(([, sel]) => sel === '' || !selectorHasFloor(sel))
      .map(([k]) => k).sort();
    expect(broken, 'cites a selector that does not exist or no longer declares --tap-min').toEqual([]);
  });

  it('verifies every OVERLAY pseudo-rule still mentions the floor', () => {
    const broken = Object.entries(OVERLAYS)
      .filter(([, sel]) => !RULES.some((r) => r.sel === sel && /--tap-min/.test(r.body)))
      .map(([k]) => k).sort();
    expect(broken, 'the overlay that was reaching the floor has stopped').toEqual([]);
    for (const k of Object.keys(OVERLAYS)) expect(CONTROLS[k], k).toBeDefined();
  });

  it('keeps every UNDER control honestly under', () => {
    // The negative direction. A control recorded as under the floor that
    // QUIETLY GAINS the token keeps an excuse it no longer needs — and the
    // next reader believes the excuse.
    const grown = Object.entries(CONTROLS)
      .filter(([, v]) => v.startsWith('UNDER'))
      .filter(([k]) => {
        const cls = classOfKey(k);
        // `bucket-head-seen` is UNDER by a DIFFERENT standard it states in the
        // stylesheet (WCAG 2.2 SC 2.5.8's 24px); it will never carry --tap-min
        // and must not be asked to.
        if (cls.startsWith('(') || cls === 'bucket-head-seen') return false;
        return cls.split(/\s+/).some(classHasFloor);
      })
      .map(([k]) => k).sort();
    expect(grown, 'this now declares --tap-min — re-register it as TOKEN').toEqual([]);
    // SEVEN: the four the operator ruled stay at main's size (2026-10-15) — the
    // session header's meta chips (one computed key), the seen chip and the
    // compaction disclosure, each grown to 44px once on this branch (V1/V2)
    // and reverted — the fleet header's bell, grown and reverted under the
    // same no-visual-change ruling, plus `.code-block-copy` at 32px, because a 44px bar is a
    // different code block, the PR sheet's `.pr-body-preview` at 40px in its
    // one-line state, and, since main's #152 arrived in the reconcile, the sent
    // document's name chip `.msg-attach-doc` at 34.5px. EIGHT since desktop polish wave 229's review fix round 1: the
    // session title's button, its one line's height, because 44 would make the closed header taller.
    expect(
      Object.values(CONTROLS).filter((v) => v.startsWith('UNDER')).length,
      'the UNDER arm still records every control below the floor',
    ).toBe(8);
  });


  it('verifies every DENSE claim: the cited rule sets `--docs-line-h`, which is the floor but under a fine pointer', () => {
    // Review 1697 F9(d) (Task C16, D-8139). The desk Docs head's truth line sets its chip and copy commit to
    // `--docs-line-h`: the tap floor under a coarse pointer, 28 px under a fine one (WCAG 2.5.8's 24 px and up). Their
    // own rules carry `--tap-min`, which they keep everywhere else, so TOKEN told half of it. DENSE names the desk
    // line's rule; this checks that the rule sets the token, that the token is the floor but inside
    // `@media (pointer: fine)`, and that the class's own rule still carries the floor.
    const cited = Object.entries(CONTROLS)
      .filter(([, v]) => v.startsWith('DENSE'))
      .map(([k, v]) => [k, /^DENSE (.+?)\.(?:\s|$)/.exec(v)?.[1] ?? ''] as const);
    expect(cited.map(([k]) => k).sort(), 'the DENSE arm').toEqual(['docs/DocsHead.tsx <button> docs-copy', 'docs/DocsHead.tsx <button> docs-fresh']);
    const lineRule = (sel: string): boolean => RULES.some((r) => r.sel.split(',').map((x) => x.trim()).includes(sel)
      && /min-height:\s*var\(--docs-line-h\)/.test(r.body));
    const broken = cited.filter(([k, sel]) => sel === '' || !lineRule(sel) || !classHasFloor(classOfKey(k))).map(([k]) => k);
    expect(broken, 'a DENSE entry whose rule does not set --docs-line-h, or whose class lost its own floor').toEqual([]);
    const tokens = readFileSync(path.join(PKG, 'ui', 'src', 'styles', 'tokens.css'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
    const defs = [...tokens.matchAll(/--docs-line-h\s*:\s*([^;]+);/g)].map((m) => m[1]!.trim());
    expect(defs, 'the line height: the floor, and 28px under a fine pointer').toEqual(['var(--tap-min)', '28px']);
    // The `:root` block inside `@media (pointer: fine)`, read whole, so a token declared beside it, before or after, does
    // not move the check (review 1722 N2).
    const fine = /@media \(pointer: fine\)\s*\{\s*:root\s*\{([^}]*)\}/.exec(tokens)?.[1] ?? '';
    expect(fine, 'the 28px is inside @media (pointer: fine)').toMatch(/(?:^|;|\s)--docs-line-h:\s*28px;/);
  });

  it('verifies every VARIANT claim against the design system itself', () => {
    // The anchors wearing `buttonVariants()` get their floor from @ccrc/ui's
    // own class string, not from a stylesheet rule — so this reads the string.
    const cited = Object.entries(CONTROLS).filter(([, v]) => v.startsWith('VARIANT'));
    expect(cited.length, 'the VARIANT arm has entries').toBeGreaterThan(0);
    for (const [k, v] of cited) {
      // An anchor wearing the list row (the session menu's Docs item, desktop polish wave 174) reads `LIST_ROW`'s string.
      if (v.startsWith('VARIANT LIST_ROW')) {
        expect(LIST_ROW, k).toMatch(/(?:^|\s)min-h-(?:tap|row)(?:\s|$)/);
        continue;
      }
      expect(v, k).toContain('buttonVariants');
      expect(buttonVariants({ variant: 'ghost' }), k).toContain('min-h-tap');
    }
  });

  it('reads each VARIANT anchor\'s own class off the shape its entry cites', () => {
    // The case above reads the design system's string; this one reads the anchor. A key covers every control of its file and
    // tag whose class is computed, so each one's class expression must name the shape its entry cites: `GHOST_ANCHOR` or a
    // `buttonVariants(` call for a buttonVariants entry, `LIST_ROW` for a list-row one. Before it, an anchor that lost its
    // variant kept its key and its entry and this census stayed green (review 4952 C8, measured on the programme picker).
    const stray: string[] = [];
    for (const [k, v] of Object.entries(CONTROLS).filter(([, e]) => e.startsWith('VARIANT'))) {
      const classes = computedClassesOf(k);
      expect(classes.length, `${k}: the key names a control with a computed class`).toBeGreaterThan(0);
      const shape = v.startsWith('VARIANT LIST_ROW') ? /\bLIST_ROW\b/ : /\bGHOST_ANCHOR\b|\bbuttonVariants\(/;
      for (const c of classes) if (!shape.test(c)) stray.push(`${k}: ${c}`);
    }
    expect(stray, 'this control no longer wears the shape its entry cites').toEqual([]);
  });

  it('keeps every INLINE control genuinely inline', () => {
    // WCAG 2.2 SC 2.5.8 exempts a target in a sentence or block of text. The
    // check that keeps this arm honest is the negative: an INLINE entry whose
    // class GAINS a floor is no longer inline prose, and the entry is wrong.
    const grown = Object.entries(CONTROLS)
      .filter(([, v]) => v.startsWith('INLINE'))
      .filter(([k]) => {
        const cls = classOfKey(k);
        return !cls.startsWith('(') && cls.split(/\s+/).some(classHasFloor);
      })
      .map(([k]) => k).sort();
    expect(grown, 'this now declares --tap-min — it is not an inline target').toEqual([]);
  });


  it('reads the reader lab\'s one anchor: "Draft review frame (M-X3.16)" to /review#lab, in a new tab, inside a sentence of its own (X3 R2.3)', () => {
    // The census's keys carry no attribute, so the anchor's `href`, `target` and `rel` and its sentence are read here. The
    // entry above says INLINE: a link inside a sentence, so the sentence is checked, not assumed.
    const file = path.join(APP_SRC, 'screens', 'ReaderLab.tsx');
    const src = ts.createSourceFile(file, readFileSync(file, 'utf8'), ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
    const anchors: ts.JsxElement[] = [];
    const visit = (n: ts.Node): void => {
      if (ts.isJsxElement(n) && n.openingElement.tagName.getText() === 'a') anchors.push(n);
      n.forEachChild(visit);
    };
    visit(src);
    expect(anchors, 'the reader lab draws exactly one anchor').toHaveLength(1);
    const a = anchors[0]!;
    const attr = (name: string): string | null => {
      const p = a.openingElement.attributes.properties.find((x): x is ts.JsxAttribute => ts.isJsxAttribute(x) && x.name.getText() === name);
      return p?.initializer !== undefined && ts.isStringLiteral(p.initializer) ? p.initializer.text : null;
    };
    expect(attr('href')).toBe('/review#lab');
    expect(attr('target')).toBe('_blank');
    expect(attr('rel')).toBe('noopener noreferrer');
    expect(a.children.map((c) => (ts.isJsxText(c) ? c.text : '')).join('').trim()).toBe('Draft review frame (M-X3.16)');
    // A sentence of its own: the anchor's parent is a paragraph with words on either side.
    const parent = a.parent;
    expect(ts.isJsxElement(parent) && parent.openingElement.tagName.getText()).toBe('p');
    const words = (parent as ts.JsxElement).children.filter(ts.isJsxText).map((c) => c.text).join('').trim();
    expect(words).toMatch(/^Draft review: open the\s+in a new tab\.$/);
    expect(CONTROLS['screens/ReaderLab.tsx <a> (none)']).toMatch(/^INLINE\./);
    expect([...controls().keys()]).toContain('screens/ReaderLab.tsx <a> (none)');
  });

  it('makes a control with a computed or absent class cite the rule that answers for it', () => {
    // THE HOLE THIS CLOSES, measured. `.bell` gained both floors and this
    // census stayed green: its key's class is `(computed)`, the TOKEN check
    // skips such a key as unverifiable and the UNDER negative skipped it too
    // — so an entry saying "UNDER, about 25px" survived the control no longer
    // being under anything. A verdict nothing can check is a comment.
    //
    // So a key with no literal class must name a selector after its verdict,
    // and the arms above verify that selector: TOKEN and SELECTOR require it
    // to declare the floor, UNDER requires it NOT to. INLINE and VARIANT have
    // their own evidence and need none.
    const needsCite = Object.entries(CONTROLS)
      .filter(([k]) => classOfKey(k).startsWith('('))
      .filter(([, v]) => !v.startsWith('INLINE') && !v.startsWith('VARIANT'));
    expect(needsCite.length, 'there are computed-class controls to check').toBeGreaterThan(2);
    const bare = needsCite
      .filter(([, v]) => /^[A-Z]+[.,]/.test(v) || !/^[A-Z]+ \S/.test(v))
      .map(([k]) => k).sort();
    expect(bare, 'this class is computed or absent — name the rule that answers for it').toEqual([]);
    const wrong = needsCite.filter(([, v]) => {
      const sel = /^[A-Z]+ (.+?)[.,](?:\s|$)/.exec(v)?.[1] ?? '';
      if (sel === '') return true;
      const floored = selectorHasFloor(sel) || sel.split(/\s+/).every((p) => !p.startsWith('.'))
        ? selectorHasFloor(sel)
        : ownClassHasFloor(sel.replace(/^\./, ''));
      return v.startsWith('UNDER') ? floored : !floored;
    }).map(([k]) => k).sort();
    expect(wrong, 'the cited rule does not say what the verdict claims').toEqual([]);
  });

  it('every twin exemption is a real rule that still floors its twin', () => {
    const stale = Object.keys(TWIN_FLOORS).filter((sel) => !selectorHasFloor(sel));
    expect(stale, 'a TWIN_FLOORS entry no longer names a floored rule').toEqual([]);
  });

  it('reads the app and the stylesheets at all', () => {
    expect(controls().size).toBeGreaterThan(30);
    expect(RULES.length).toBeGreaterThan(500);
    expect(RULES.filter((r) => /--tap-min/.test(r.body)).length).toBeGreaterThan(20);
  });
});
