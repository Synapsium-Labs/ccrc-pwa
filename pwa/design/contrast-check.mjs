// WCAG 2.1 contrast gate for the ccrc "phosphor & ink" design system.
// Run: node design/contrast-check.mjs — every ratio quoted in tokens.css comes
// from here, and this is the command the plan, the reviews and the release
// chain all name.
//
// It used to be a hand-typed copy of tokens.css (a `D` and an `Lt` table of
// hexes) measured against a hand-typed list of token pairs. That shape is
// exactly why a 2.44:1 blocker and a fifteen-pair opacity failure both shipped
// with this gate printing ALL 94 PASS: a pair nobody typed is a pair nothing
// measures, and a table nobody re-typed is a table that drifts (deviations 86
// and 87 were both "the table and the stylesheet disagree").
//
// Now: the palettes are PARSED from src/styles/tokens.css, and the pairs come
// in two halves.
//
//   * TOKEN PAIRS (below) — combinations the design system promises to hold
//     wherever they are used, including as defensive floors for combinations
//     with no live use site today. These are a deliberate hand-written
//     contract, not a copy: only the labels and the pairing are typed here,
//     never a colour.
//   * THE STYLESHEETS — design/audit.mjs reads every .css file under src/ and
//     measures what the rules actually say. Nobody registers anything.
//
// A failure in either half is a FAIL row and a non-zero exit.
import { audit, contrast, resolveColor } from './audit.mjs';

const report = audit();
const { DARK, LIGHT, byName } = report.themes;

/** EVERY palette, for the token-pair half too.
 *
 *  This half used to run for DARK and LIGHT alone while the stylesheet half
 *  already looped every palette — so the gate's own headline count grew with
 *  each new theme and looked like coverage. It was not. The token pairs are
 *  the DEFENSIVE floors: combinations the design system promises to hold
 *  wherever they are used, including where no rule uses them yet. Skipping
 *  them for ten palettes meant skipping exactly the checks that have no
 *  stylesheet to catch them.
 *
 *  Measured when this was fixed: three light palettes had shipped
 *  `--status-busy`, `--status-attention` and `--status-dead` as #000000 —
 *  pure black status dots, hue gone, the two-cue rule broken — and the gate
 *  printed ALL PASS, because no rule pairs a raw dot token against the well,
 *  only this contract does. */
const ALL_PALETTES = [['DARK ', DARK], ...Object.entries(byName)
  .map(([n, t]) => [n.toUpperCase(), t])];

/** The nine distinct `--syn-*` hues of the code palette, one pair each on the well. */
const SYN_HUES = ['comment', 'keyword', 'string', 'number', 'function', 'type', 'tag', 'attr', 'punct'];

/** A token pair is named by its tokens.css custom property; the hex is looked
 *  up per theme, so there is no second copy of the palette to keep in sync. */
const palette = (theme) => {
  const of = (name) => {
    const c = resolveColor(`var(${name})`, theme);
    if (c[3] !== 1) throw new Error(`${name} is translucent; token pairs must be opaque`);
    return c;
  };
  return {
    page: of('--bg-page'), surface: of('--bg-surface'), raised: of('--bg-raised'),
    well: of('--bg-well'), sheet: of('--bg-sheet'), edgeStrong: of('--edge-strong'),
    inkP: of('--ink-primary'), inkS: of('--ink-secondary'), inkT: of('--ink-tertiary'),
    inkWell: of('--ink-on-well'),
    accent: of('--accent'), accentInk: of('--ink-on-accent'), accentTint: of('--accent-tint'),
    busy: of('--status-busy'), busyText: of('--status-busy-text'), idle: of('--status-idle'),
    att: of('--status-attention'), attText: of('--status-attention-text'), attTint: of('--status-attention-tint'),
    dead: of('--status-dead'), deadText: of('--status-dead-text'), deadTintSolid: of('--status-dead-tint-solid'),
    dangerInk: of('--ink-on-danger'),
    done: of('--status-done'), doneText: of('--status-done-text'),
    cleanup: of('--status-cleanup'), cleanupText: of('--status-cleanup-text'),
    cyan: of('--acct-cyan'), cyanT: of('--acct-cyan-tint'),
    violet: of('--acct-violet'), violetT: of('--acct-violet-tint'),
    blue: of('--acct-blue'), blueT: of('--acct-blue-tint'),
    magenta: of('--acct-magenta'), magentaT: of('--acct-magenta-tint'),
    amber: of('--acct-amber'), amberT: of('--acct-amber-tint'),
    green: of('--acct-green'), greenT: of('--acct-green-tint'),
    track: of('--limit-track'), lOk: of('--limit-ok'), lWarn: of('--limit-warn'), lCrit: of('--limit-critical'),
    diffAdd: of('--diff-add'), diffDel: of('--diff-del'),
    accentOnWell: of('--accent-on-well'),
    // The code palette's nine distinct hues (T4a, D-6387): `--syn-deleted` and
    // `--syn-inserted` alias --diff-del / --diff-add, which are paired above.
    // Declared once in :root and spread under every [data-theme] block by
    // loadThemes, except --syn-comment, which a palette may retune; `of`
    // resolves each per palette, so no hex is typed here.
    syn: Object.fromEntries(SYN_HUES.map((h) => [h, of(`--syn-${h}`)])),
    // --pr-merged (tokens.css) aliases --acct-violet, so it resolves to that
    // same hex per theme rather than being a second colour to keep in sync.
    prMerged: of('--pr-merged'),
    // The scrollbar thumb (D-5159), derived in :root and re-resolved here per
    // palette like every other token.
    thumb: of('--scrollbar-thumb'),
    // The interactive grounds (D-5101), opaque derivations of the ink over
    // the card. `of` refuses a translucent one, which is the point.
    hover: of('--bg-hover'), pressed: of('--bg-pressed'),
    // The same two on the dead banner (D-5574), painted by the danger-ghost
    // with `ground="dead"` (D-5688): the banner's tint mixed toward
    // --ink-on-danger, 35/70 in :root and 60/95 in a light palette, so they
    // are opaque here too.
    hoverOnDead: of('--bg-hover-on-dead'), pressedOnDead: of('--bg-pressed-on-dead'),
    // Any token by name, for the ground lists below.
    of,
  };
};

// ── the row grounds (D-5101) ────────────────────────────────────────────────
// EACH NEW GROUND GETS EXACTLY THE INKS DRAWN ON IT, as Task 9's Step 0
// measured them on its base, read off the primitives' class strings and the
// fleet row's meta rules. Named lists, so pwa/test/hover-states.test.ts and
// fleet-css.test.ts can hold the gate to them.
//
// The selected fleet row is `--accent-tint` with a rail. Its meta keeps its
// hues there, so it carries the three neutral tiers, every status text and
// every lane hue, at the 4.5 body floor, and every lamp dot at 3:1.
const SELECTED_ROW_INKS = [
  '--ink-primary', '--ink-secondary', '--ink-tertiary',
  '--status-busy-text', '--status-attention-text', '--status-dead-text',
  '--status-done-text', '--status-cleanup-text',
  '--acct-cyan', '--acct-violet', '--acct-blue', '--acct-magenta', '--acct-amber', '--acct-green',
];
const SELECTED_ROW_DOTS = [
  '--status-busy', '--status-idle', '--status-attention', '--status-dead', '--status-done', '--status-cleanup',
];
// A hovered row, menu item, door or ghost button lifts to `--bg-hover`. The
// fleet row keeps its meta while hovered, so this is the same set of inks.
const HOVER_INKS = [
  '--ink-primary', '--ink-secondary', '--ink-tertiary',
  '--status-busy-text', '--status-attention-text', '--status-dead-text',
  '--status-done-text', '--status-cleanup-text',
  '--acct-cyan', '--acct-violet', '--acct-blue', '--acct-magenta', '--acct-amber', '--acct-green',
];
// A pressed primitive sinks to `--bg-pressed`. Only `ListRow`, `BareRow` and
// the ghost, danger-ghost (D-5495) and quiet buttons press to a ground, and
// what they draw is the neutral tiers plus one coloured ink: the session
// menu's danger row (`.menu-item--danger .menu-label`, until desktop polish
// wave 232 removed that menu) and the danger-ghost's label, both
// --status-dead-text. The fleet row never
// presses to a ground, and a chip inside a pressed row paints its own. That
// danger ink is the one beyond the plan's neutral list (D-5454).
const PRESSED_INKS = ['--ink-primary', '--ink-secondary', '--ink-tertiary', '--status-dead-text'];

const rowPairs = (T, name) => [
  ...SELECTED_ROW_INKS.map((k) => [`${name} ${k.slice(2)} / accent-tint (selected row)`, T.of(k), T.accentTint, 4.5]),
  ...SELECTED_ROW_DOTS.map((k) => [`${name} ${k.slice(2)} dot / accent-tint (selected row, UI 3:1)`, T.of(k), T.accentTint, 3]),
  ...HOVER_INKS.map((k) => [`${name} ${k.slice(2)} / hover`, T.of(k), T.hover, 4.5]),
  ...PRESSED_INKS.map((k) => [`${name} ${k.slice(2)} / pressed`, T.of(k), T.pressed, 4.5]),
];

const hex = (c) => '#' + [0, 1, 2].map((i) => Math.round(c[i]).toString(16).padStart(2, '0')).join('');

const pairs = (T, name) => [
  [`${name} ink-primary / surface`, T.inkP, T.surface, 4.5],
  [`${name} ink-primary / raised`, T.inkP, T.raised, 4.5],
  [`${name} ink-primary / page`, T.inkP, T.page, 4.5],
  [`${name} ink-primary / sheet`, T.inkP, T.sheet, 4.5],
  [`${name} ink-primary / accent-tint`, T.inkP, T.accentTint, 4.5],
  [`${name} ink-secondary / surface`, T.inkS, T.surface, 4.5],
  // Also the exact pair the fleet-polish task's two new icon buttons use
  // (.proj-card-add, .sess-actions: ink-secondary glyph on a bg-raised
  // fill) — a new USE SITE of an already-gated combination, not a new one.
  // Their bg-raised/edge-subtle affordance itself (fill vs the surface
  // behind it, and the 1px border vs either) is deliberately NOT gated
  // here: both measure ~1.1-1.3:1 in both themes (raised is barely a shade
  // off surface by design), nowhere near the 3:1 non-text floor, and no
  // token substitution fixes that without inventing a new one — every
  // other raised+edge-subtle affordance in this file (.proj-search,
  // .account-gauge, .notice, the account picker's .acct-pick row) is exempt for the same
  // reason tokens.css gives hairlines: "decorative — no contrast claim".
  // The back chevron on every detail screen. @overlord/ui's `BackButton` paints
  // --ink-secondary and grounds on body's --bg-page, through a .shell-detail /
  // .*-head / .*-screen chain that paints nothing. FIVE stylesheet rules said
  // this before; only `.settings-back` was ever measured (an INHERITED_GROUNDS
  // entry whose own `why:` called the other four "grandfathered debt"), so
  // stating it once here measures four rules that nothing measured before.
  // Also `.settings-title`'s <h1> and the `···` glyph, same ink, same ground.
  [`${name} ink-secondary / page`, T.inkS, T.page, 4.5],
  [`${name} ink-secondary / raised`, T.inkS, T.raised, 4.5],
  [`${name} ink-secondary / sheet`, T.inkS, T.sheet, 4.5],
  [`${name} ink-tertiary / surface`, T.inkT, T.surface, 4.5],
  [`${name} ink-tertiary / raised`, T.inkT, T.raised, 4.5],
  [`${name} ink-tertiary / page`, T.inkT, T.page, 4.5],
  [`${name} ink-on-well / well`, T.inkWell, T.well, 4.5],
  [`${name} ink-on-accent / accent`, T.accentInk, T.accent, 4.5],
  // Every mono "working" readout on a card ground: the chat header's
  // .status-line--busy and (this branch) the fleet row's
  // .sess-state--working — both sit on .chat-head / .proj-card, i.e. surface.
  [`${name} busy-text / surface`, T.busyText, T.surface, 4.5],
  [`${name} busy dot / surface (UI 3:1)`, T.busy, T.surface, 3],
  [`${name} busy dot / page (UI 3:1)`, T.busy, T.page, 3],
  [`${name} busy dot / lamp well (UI 3:1)`, T.busy, T.well, 3],
  [`${name} idle dot / surface (UI 3:1)`, T.idle, T.surface, 3],
  [`${name} idle dot / lamp well (UI 3:1)`, T.idle, T.well, 3],
  // `done` and `cleanup` (Build 2) — the two-glyph rule's new buckets. Both
  // dots sit on --bg-surface (a project card) and --bg-well (.sess-lamp),
  // exactly like busy/attention/idle/dead above; the state word (a row's
  // `.sess-state--*`, currently unstyled and inheriting ink-secondary) has no
  // pair of its own for the same reason `.sess-state--exited` doesn't — it
  // never overrides colour. `-text` is measured anyway, as a defensive floor
  // for the day something DOES paint with it directly (the class every other
  // status token in this list already keeps).
  [`${name} done dot / surface (UI 3:1)`, T.done, T.surface, 3],
  [`${name} done dot / lamp well (UI 3:1)`, T.done, T.well, 3],
  [`${name} done-text / surface`, T.doneText, T.surface, 4.5],
  [`${name} cleanup dot / surface (UI 3:1)`, T.cleanup, T.surface, 3],
  [`${name} cleanup dot / lamp well (UI 3:1)`, T.cleanup, T.well, 3],
  [`${name} cleanup-text / surface`, T.cleanupText, T.surface, 4.5],
  [`${name} attention-text / att-tint`, T.attText, T.attTint, 4.5],
  // Three readouts share this ground now: the chat header's
  // .status-line--attention, the fleet row's .sess-state--waiting, and the
  // project card header's .proj-card-attn dot — all sit on .chat-head /
  // .proj-card, i.e. surface.
  [`${name} attention-text / surface`, T.attText, T.surface, 4.5],
  [`${name} attention dot / surface (UI 3:1)`, T.att, T.surface, 3],
  [`${name} attention dot / lamp well (UI 3:1)`, T.att, T.well, 3],
  // .proj-card-attn (".proj-group-attn"'s replacement — the project header's
  // "waiting on you" glyph) sits on the card surface now, not the bare page:
  // every project always has a card ground since this branch's reshape, so
  // the literal dot/page scenario this pair was written for no longer has a
  // live counterpart. Kept anyway as a defensive floor on the raw dot hue
  // (rather than dropped as "nothing renders this"): test/contrast.test.ts
  // pins this exact pair, and a future header that DOES land directly on the
  // page — no card ground, same glyph-at-3:1 shape — should find the gate
  // already watching rather than silently uncovered.
  [`${name} attention dot / page (UI 3:1)`, T.att, T.page, 3],
  // Originally the `+` affordance's projected-account line when the landing
  // account was near its ceiling (.proj-add-acct[data-low], 11px body text at
  // 4.5 — which is why it took attention-TEXT and not the dot hue: LIGHT's
  // dot (#B27400) reads 3.58 here and would fail this threshold). That element
  // is gone (ccrc/fleet-polish Task 4 dropped the visible headroom flag
  // entirely), but this pair is kept for the same reason as the dot/page pair
  // above: a defensive floor on the raw attention-text/page combination that
  // test/contrast.test.ts still pins, so any future text that lands directly
  // on the page at this size/hue finds the gate already watching.
  [`${name} attention-text / page`, T.attText, T.page, 4.5],
  // The chat header's .status-line--dead and (this branch) the fleet row's
  // .sess-warn critical-limit glyph both take dead-text on a surface ground.
  [`${name} dead-text / surface`, T.deadText, T.surface, 4.5],
  [`${name} dead dot / surface (UI 3:1)`, T.dead, T.surface, 3],
  // The Overlord's alarm tone (`characters.css` `.chr-t-alarm`, `--status-dead`) is drawn straight on the page.
  [`${name} dead dot / page (UI 3:1)`, T.dead, T.page, 3],
  [`${name} dead dot / lamp well (UI 3:1)`, T.dead, T.well, 3],
  // --status-dead-tint-solid IS the 12% wash pre-composited on a card, so this
  // no longer mixes anything here; tokens.css owns the 12% and audit.mjs pins
  // the solid token against the translucent one it derives from.
  [`${name} dead-text / EXIT-badge pill (12% dead over surface)`, T.deadText, T.deadTintSolid, 4.5],
  [`${name} acct cyan / tint`, T.cyan, T.cyanT, 4.5],
  [`${name} acct violet / tint`, T.violet, T.violetT, 4.5],
  [`${name} acct blue / tint`, T.blue, T.blueT, 4.5],
  [`${name} acct magenta / tint`, T.magenta, T.magentaT, 4.5],
  // amber/green (Stage 2a Task 7): the roster is runtime data now, so an
  // account can be assigned any of the six hues in shared/roster.ts's
  // `HUES`, not only the original four "cool half of the wheel" ones —
  // these two are measured on exactly the same footing as the first four,
  // never guessed.
  [`${name} acct amber / tint`, T.amber, T.amberT, 4.5],
  [`${name} acct green / tint`, T.green, T.greenT, 4.5],
  // The fleet row's .sess-acct label takes the account hue directly (no
  // tint pill, unlike the pickers above) straight on the project card's
  // surface ground — a genuinely new combination this branch introduces.
  [`${name} acct cyan / surface (sess-acct)`, T.cyan, T.surface, 4.5],
  [`${name} acct violet / surface (sess-acct)`, T.violet, T.surface, 4.5],
  [`${name} acct blue / surface (sess-acct)`, T.blue, T.surface, 4.5],
  [`${name} acct magenta / surface (sess-acct)`, T.magenta, T.surface, 4.5],
  [`${name} acct amber / surface (sess-acct)`, T.amber, T.surface, 4.5],
  [`${name} acct green / surface (sess-acct)`, T.green, T.surface, 4.5],
  // THE PAGE GROUND (D-5478). Instrument's panels sit on --bg-page where
  // Refined's cards sit on --bg-surface (spec §8.2), so its status words and
  // lane labels are drawn on the page. The status texts were already fitted
  // there (make-themes.mjs's `text()` names the page); these pairs are the
  // gate that was missing. attention-text / page and dead-text / page are
  // the two kinds already gated above and below; these are the other three.
  [`${name} status busy text / page`, T.busyText, T.page, 4.5],
  [`${name} status done text / page`, T.doneText, T.page, 4.5],
  [`${name} status cleanup text / page`, T.cleanupText, T.page, 4.5],
  // The lane hues were fitted on their tint, the surface and the row grounds,
  // never the page, so the page joins the --acct-* fit in the same change
  // (D-5478).
  [`${name} acct-cyan / page`, T.cyan, T.page, 4.5],
  [`${name} acct-violet / page`, T.violet, T.page, 4.5],
  [`${name} acct-blue / page`, T.blue, T.page, 4.5],
  [`${name} acct-magenta / page`, T.magenta, T.page, 4.5],
  [`${name} acct-amber / page`, T.amber, T.page, 4.5],
  [`${name} acct-green / page`, T.green, T.page, 4.5],
  // The PR keycap's merged dot (--pr-merged, tokens.css) on the keycap's own
  // background (--bg-raised). A non-text graphical object, so 3:1, not 4.5.
  [`${name} pr-merged / raised (UI 3:1)`, T.prMerged, T.raised, 3],
  [`${name} limit ok / track (UI 3:1)`, T.lOk, T.track, 3],
  [`${name} limit warn / track (UI 3:1)`, T.lWarn, T.track, 3],
  [`${name} limit crit / track (UI 3:1)`, T.lCrit, T.track, 3],
  // THE FOURTH BAND IS ABSENT FROM THIS CONTRACT, BY DESIGN. `off` paints
  // `bg-ink-tertiary` (meter.tsx, D-5494), which measures 3.99-5.04 on the
  // track and is gated as text on the card grounds above; it is not a
  // fill-on-track pair here, and `pwa/test/limit-off-band.test.ts` pins the
  // numbers in both directions.
  // THE EMPTY METER'S OUTLINE (T2c, D-6329). `Meter`'s track carries a 1px
  // inset ring in --ink-tertiary: over the twelve palettes and both card
  // grounds the track itself (--limit-track) measures 1.07-1.56, --edge-subtle
  // 1.12-1.71 and --edge-strong 1.43-2.15, so no edge token clears 3:1
  // everywhere and a 0% meter could be a blank. The ring is a non-text mark
  // (3:1) on the desk card's ground (--bg-raised) and the phone card's
  // (--bg-surface).
  [`${name} meter track outline / raised (UI 3:1)`, T.inkT, T.raised, 3],
  [`${name} meter track outline / surface (UI 3:1)`, T.inkT, T.surface, 3],
  // The ask sheet's two accent-on-quiet-ground texts. Both are 11px
  // (--fs-2xs), so both are body text at 4.5 — not the 3:1 UI threshold.
  [`${name} ask header chip / accent-tint`, T.accent, T.accentTint, 4.5],
  [`${name} preview toggle / sheet`, T.accent, T.sheet, 4.5],
  [`${name} diff-add / well`, T.diffAdd, T.well, 4.5],
  [`${name} diff-del / well`, T.diffDel, T.well, 4.5],
  // THE CODE PALETTE ON THE WELL (T4a, D-6387). Colour lives in the dark
  // wells (spec §3.1): a code block, a tool box, an ANSI span and the terminal
  // all paint a --syn-* hue on --bg-well, and the well is dark in EVERY
  // palette. The rules that paint these hues were in the uncovered census with
  // nothing measuring them, so a retuned hue, or a palette that overrode one,
  // shipped unmeasured: a well hue nothing measures is a blind spot. Each hue is gated here at the
  // 4.5 body floor (the code is 13px mono text), per palette, whichever rules
  // use it.
  ...SYN_HUES.map((h) => [`${name} syn-${h} / well`, T.syn[h], T.well, 4.5]),
  // The code block's COPY / COPIED label. --accent flips with the theme and the
  // light one is tuned for paper, so on a well — which is dark in BOTH themes —
  // it read 3.03:1 and shipped that way. --accent-on-well is the well spelling
  // of the accent; both floors are the 4.5 body floor because the label is 11px
  // (--fs-2xs), not a glyph. Two grounds, because the affordance is on the
  // BAR and the bar is on the well.
  [`${name} accent-on-well / well`, T.accentOnWell, T.well, 4.5],
  [`${name} accent focus ring / page (UI 3:1)`, T.accent, T.page, 3],
  // The selected fleet row's pairs are `rowPairs` above (D-5101). The slab it
  // replaced, and its one pair (--edge-strong on --ink-primary), are retired.
  ...rowPairs(T, name),

  // A GHOST BUTTON'S LABEL ON A TINTED BANNER. Button's ghost variant paints
  // its own --ink-primary and its background is transparent, so it is neither
  // self-grounded (utility-pairs.test.ts derives bg+text on ONE element) nor
  // visible to the stylesheet scan (it writes no rule). Both halves of the gate
  // look straight past it.
  //
  // These two pairs WERE measured, by accident: chat.css carried
  // `.chat-banner--dead .btn-ghost { color: var(--ink-primary) }` and a twin
  // one banner over, each registered as an "undo" of the banner's own colour.
  // They were undoing nothing — an element that declares its own colour never
  // inherits one — so deleting them cost no pixels and 24 gate checks. Stated
  // here instead, where the claim is the contract rather than a redundant rule
  // nobody meant to rely on.
  [`${name} ink-primary / dead banner tint`, T.inkP, T.deadTintSolid, 4.5],
  [`${name} ink-primary / attention tint`, T.inkP, T.attTint, 4.5],

  // THE SCROLLBAR THUMB (D-5159). base.css paints `scrollbar-color:
  // var(--scrollbar-thumb) transparent` on `html`, and the stylesheet half
  // never reads it (`scrollbar-color` is not `color`). Its track is
  // transparent, so its ground is whatever the scroll container paints —
  // these five, the well included: dark in every palette, so a light
  // palette's thumb must clear white AND near-black. A non-text mark, 3:1.
  [`${name} scrollbar thumb / page (UI 3:1)`, T.thumb, T.page, 3],
  [`${name} scrollbar thumb / surface (UI 3:1)`, T.thumb, T.surface, 3],
  [`${name} scrollbar thumb / raised (UI 3:1)`, T.thumb, T.raised, 3],
  [`${name} scrollbar thumb / sheet (UI 3:1)`, T.thumb, T.sheet, 3],
  [`${name} scrollbar thumb / well (UI 3:1)`, T.thumb, T.well, 3],

  // THE DANGER VARIANTS (D-5099). `danger` is a fill of --status-dead with
  // --ink-on-danger on it: self-grounded, so utility-pairs.test.ts finds the
  // pair in button.tsx, and this is its per-palette floor. `danger-ghost` is
  // a --status-dead hairline around a --status-dead-text label on whatever
  // the call site sits on: a sheet, a card or the page, and the fleet host's
  // banner, whose ground is the 12% dead wash. Its label on that wash is the
  // `dead-text / EXIT-badge pill` pair above; the hairline is a non-text
  // boundary, 3:1 (WCAG 2.1 SC 1.4.11).
  [`${name} ink-on-danger / status-dead`, T.dangerInk, T.dead, 4.5],
  [`${name} dead-text / sheet`, T.deadText, T.sheet, 4.5],
  [`${name} dead-text / page`, T.deadText, T.page, 4.5],
  [`${name} danger hairline / sheet (UI 3:1)`, T.dead, T.sheet, 3],
  [`${name} danger hairline / dead banner tint (UI 3:1)`, T.dead, T.deadTintSolid, 3],
  // The danger-ghost lifts and sinks as `ghost` does (D-5495) on its default
  // ground, a card (the Updates rows; the halt banner draws it too). Its label
  // is in HOVER_INKS and PRESSED_INKS; its hairline is gated here. Nord's
  // pressed pair is the thinnest, at 3.00.
  [`${name} danger hairline / hover (UI 3:1)`, T.dead, T.hover, 3],
  [`${name} danger hairline / pressed (UI 3:1)`, T.dead, T.pressed, 3],
  // On the dead banner the two grounds are its own (D-5574): the danger-ghost
  // paints them with `ground="dead"` (D-5688). Its label and hairline are
  // gated on them, and so are the steps themselves, which are not text pairs:
  // the lift must read as a ground against the tint, the press as a deeper
  // one, and the press against the lift (the card's grounds measured 1.00 and
  // 1.03 here). The light palettes mix further (60/95, D-5688), so the
  // thinnest are now Phosphor & Ink's lift (1.08) and press (1.16), and
  // Phosphor Daylight's press against the lift (1.06).
  [`${name} dead-text / dead banner hover`, T.deadText, T.hoverOnDead, 4.5],
  [`${name} dead-text / dead banner pressed`, T.deadText, T.pressedOnDead, 4.5],
  [`${name} danger hairline / dead banner hover (UI 3:1)`, T.dead, T.hoverOnDead, 3],
  [`${name} danger hairline / dead banner pressed (UI 3:1)`, T.dead, T.pressedOnDead, 3],
  [`${name} dead banner hover / tint (a ground step)`, T.hoverOnDead, T.deadTintSolid, 1.05],
  [`${name} dead banner pressed / tint (a ground step)`, T.pressedOnDead, T.deadTintSolid, 1.1],
  [`${name} dead banner pressed / hover (a ground step)`, T.pressedOnDead, T.hoverOnDead, 1.05],
];

let fail = 0, n = 0;

console.log(`# token pairs — the design system's standing contract`);
for (const [label, fg, bg, min] of ALL_PALETTES.flatMap(([n, t]) => pairs(palette(t), n))) {
  const r = contrast(fg, bg);
  const ok = r >= min;
  if (!ok) fail++;
  n++;
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${r.toFixed(2).padStart(6)}  (min ${min})  ${label}  ${hex(fg)} on ${hex(bg)}`);
}

// ── ink tiers (D-5097) ──────────────────────────────────────────────────────
// THREE TOKENS ARE NOT THREE INKS UNLESS SOMETHING MEASURES THE DISTANCE.
// Every pair above holds a FLOOR, and a floor is satisfied just as well by
// one ink wearing three names: the generator once fitted primary, secondary
// and tertiary from the same seed against the same floor, and wherever the
// seed already cleared it all three came out equal — ten of twelve palettes,
// measured ΔL(primary, tertiary) 0.000 to 0.085, with this gate printing ALL
// PASS. So the tiers are measured as a SEPARATION, in OKLab lightness (the
// axis a reader perceives as "quieter"), signed toward the ground: tertiary
// must sit at least 0.12 nearer the card than primary, and secondary strictly
// between, at least 0.04 from each. The generator's quiet tiers aim at 0.14
// (ui/design/make-themes.mjs), the generator-and-gate split of every floor
// above — but primary is held to the palette's own ink (D-5155), so where the
// aim is out of reach the band sits nearer this floor, and below it this file
// is what says so, for every palette but the two named exceptions below. The
// maths is the generator's, restated here because this file is the authority
// and must not import what it rules on.
const TIER_FLOOR = 0.12;
const TIER_STEP = 0.04;
/** THE ΔL FLOOR'S NAMED EXCEPTIONS (D-5155): exactly two palettes, each with
 *  its reason. Primary is held within ΔEOK 0.02 of each palette's own ink, and
 *  on these two light palettes that cap binds before the band reaches 0.12.
 *  Their dark ink sits low on the lightness axis, where the same contrast span
 *  is a shorter OKLab distance, and tertiary is already at the 4.5 text floor
 *  on its binding ground. Both palettes are low-contrast by design and keep
 *  their character, so the gate holds each to its measured band rounded DOWN
 *  to 0.10 (0.100 and 0.105 when this was ruled). That is still a floor: a
 *  drift below it reds.
 *
 *  Only the ΔL row is excepted. Both step rows keep 0.04, and every other
 *  palette keeps 0.12. Two-way, like the audit's registries: an entry whose
 *  palette clears 0.12 again is stale, and an entry that names no palette is
 *  a typo or a leftover. An entry with a blank reason is a ruling nobody can
 *  read. All three are FAIL rows. `pwa/test/ink-tiers.test.ts` pins the list
 *  to exactly these two, at exactly these floors, so a third entry reds there
 *  even for a palette that measures under 0.12, and so does a floor nudged
 *  inside its rounding (0.105, 0.119): widening the exception is a ruling,
 *  not an edit. */
const TIER_FLOOR_EXCEPTIONS = {
  'SOLARIZED-LIGHT': {
    floor: 0.10,
    why: 'light palette, low-contrast by design: primary held within ΔEOK 0.02 of its own ink, tertiary at the 4.5 floor on the accent tint',
  },
  'CATPPUCCIN-LATTE': {
    floor: 0.10,
    why: 'light palette, low-contrast by design: primary held within ΔEOK 0.02 of its own ink, tertiary at the 4.5 floor on raised',
  },
};
const linear = (c) => {
  const s = c / 255;
  return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
};
/** OKLab L of an sRGB triple (0–255). */
const oklabL = (c) => {
  const [r, g, b] = [c[0], c[1], c[2]].map(linear);
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  return 0.2104542553 * l + 0.7936177850 * m - 0.0040720468 * s;
};

console.log(`\n# ink tiers — OKLab lightness, signed from primary toward the ground`);
const tierBand = new Map();
for (const [name, theme] of ALL_PALETTES) {
  const T = palette(theme);
  const [p, s, t] = [T.inkP, T.inkS, T.inkT].map(oklabL);
  // Toward the ground: down on a dark palette, up on a light one. An unsigned
  // distance would pass a tertiary LOUDER than primary.
  const toward = Math.sign(oklabL(T.surface) - p) || 1;
  const excepted = Object.hasOwn(TIER_FLOOR_EXCEPTIONS, name.trim()) ? TIER_FLOOR_EXCEPTIONS[name.trim()] : undefined;
  tierBand.set(name.trim(), (t - p) * toward);
  for (const [label, d, min, a, b, note] of [
    ['ΔL primary → tertiary', (t - p) * toward, excepted?.floor ?? TIER_FLOOR, T.inkP, T.inkT,
      excepted ? `  — exception (D-5155): ${excepted.why}` : ''],
    ['step primary → secondary', (s - p) * toward, TIER_STEP, T.inkP, T.inkS, ''],
    ['step secondary → tertiary', (t - s) * toward, TIER_STEP, T.inkS, T.inkT, ''],
  ]) {
    const ok = d >= min;
    if (!ok) fail++;
    n++;
    // The floor is printed EXACTLY, as the pair rows above print theirs: a
    // floor rounded for display hides a wrong one (0.119 and 0.1201 both
    // printed 0.12, and 0.098 and 0.104 both printed 0.10), and the tests read
    // these rows.
    console.log(`${ok ? 'PASS' : 'FAIL'}  ${d.toFixed(3).padStart(6)}  (min ${min})  TIER ${name.trim()}  ${label}  ${hex(a)} → ${hex(b)}${note}`);
  }
}
// The exceptions' own two-way check, and their reasons. A FAIL row each,
// never a PASS row: a registry that is in order adds nothing to the count.
for (const [name, { floor, why }] of Object.entries(TIER_FLOOR_EXCEPTIONS)) {
  const d = tierBand.get(name);
  let problem = null;
  if (d === undefined) problem = `names no palette: remove it`;
  else if (d >= TIER_FLOOR) problem = `is stale: ${name} measures ${d.toFixed(3)}, which clears ${TIER_FLOOR} without it — remove it`;
  else if (typeof why !== 'string' || !/\S/.test(why)) problem = `gives no reason: an exception is a ruling, and its row says why`;
  if (problem === null) continue;
  fail++;
  n++;
  console.log(`FAIL  ------  (tier)  TIER_FLOOR_EXCEPTIONS entry ${name} (floor ${floor}) ${problem}`);
}

console.log(`\n# stylesheets — ${report.sheets.join(', ')}`);
console.log(
  `# ${report.counts.rules} rules, ${report.counts.selfGrounded} self-grounded, `
  + `${report.counts.pseudo} pseudo-element children, ${report.counts.descendant} named-ancestor descendants, `
  + `${report.counts.inherited} inherited-ground, `
  + `${report.counts.faded} element fades, ${report.counts.keyframes} keyframe blocks`,
);
// The blind spot, PRINTED rather than described. Every round of this gate has
// been forged the same way — it measures the shapes someone thought of — so the
// count of rules it could not ground belongs in the output next to the count of
// rules it could. These are not failures: they are colour rules whose ground is
// genuinely inherited from an ancestor the selector does not name, which is DOM
// knowledge a stylesheet parser cannot recover. `--uncovered` lists them.
console.log(
  `# ${report.counts.uncovered} rules set a colour with no ground this auditor can recover`
  + ' — run with --uncovered to list them',
);
if (process.argv.includes('--uncovered')) for (const k of report.uncovered) console.log(`#   ${k}`);
for (const m of report.measured) {
  if (!m.ok) fail++;
  n++;
  console.log(`${m.ok ? 'PASS' : 'FAIL'}  ${m.ratio.toFixed(2).padStart(6)}  (min ${m.floor})  ${m.label}  ${m.detail}`);
}

// A structural problem — an unregistered fade, an unparsed colour, a registry
// entry pointing at a rule that no longer exists — is a gate failure in its
// own right. It means the audit could not measure something, which is the
// state every defect this gate has ever missed was in.
for (const p of report.problems) {
  fail++;
  n++;
  console.log(`FAIL  ------  (audit)  ${p}`);
}

console.log(fail ? `\n${fail} FAILURES of ${n}` : `\nALL ${n} PASS`);
// The gate is the last link of `npx vitest run && npm run build && node
// design/contrast-check.mjs`, so a failing pair has to be a non-zero exit —
// printing "N FAILURES" and exiting 0 makes every chain green over a live
// violation.
process.exitCode = fail ? 1 : 0;
