// THE BOUNDARY BETWEEN @overlord/ui AND THIS APP, AS A MECHANISM.
//
// This guard exists because the boundary was crossed silently once already.
// Wave 2 retired `styles/legacy.css`, whose `.btn-primary`/`.btn-ghost` rules
// were the last copy of the button's styling outside the design system. While
// that work sat on a branch, `main` grew four new files that hand-wrote those
// same class names on raw `<button>` elements. Both sides were green: the app's
// suite never rendered those buttons against the retired stylesheet, and the
// contrast gate reads stylesheets, so a class with no rule behind it is
// invisible to it. The defect only appeared on the rebase, as ten buttons with
// no styling at all.
//
// The rule is therefore not "prefer the primitive". It is that the VOCABULARY
// belongs to the primitive: `btn-primary` and `btn-ghost` are emitted by
// `buttonVariants` in @overlord/ui and by nothing else. A call site that needs a
// button imports `Button`; one that needs to style a link as a button imports
// `buttonVariants`. Either way the class arrives from the one definition, so it
// cannot outlive it.
//
// The classes themselves STAY on the rendered element on purpose — several
// scoped descendant rules (`.block-screen .btn-primary`, `.btn-ghost.settings-move`) select on them from this
// package's own stylesheets, and those sheets are imported unlayered so they still beat
// the utilities. Structural hooks, not styling.
import { describe, it, expect } from 'vitest';
import { readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { CHARACTER_CLASSES } from '../../ui/src/characters/art';
import { isUiPackage, UI_PACKAGE, UI_PACKAGE_NAMES } from '../ui-package';

const SRC = path.join(import.meta.dirname, '..', 'src');
const UI_SRC = path.join(import.meta.dirname, '..', '..', 'ui', 'src');

/** Class names whose only legitimate source is a cva in @overlord/ui.
 *
 *  Every entry is emitted by the primitive named beside it and by nothing else,
 *  so a call site that writes one by hand has forked the design system without
 *  saying so. The list is the WHOLE owned vocabulary, not just the button's:
 *  buttons were what drifted, but nothing made the other five safer.
 *
 *  What is deliberately NOT here, and why the distinction matters:
 *    - `skel--user`, `proj-skel`, `limit-row` on an app layout: MODIFIERS a
 *      call site passes through `className`. `<Skeleton className="proj-skel">`
 *      is the sanctioned shape, and the matcher is word-bounded so `skel--user`
 *      never reads as `skel`.
 *    - `qc-consequence` / `qc-actions`: hook classes the SHEETS carry, not the
 *      primitive — `QuickConfirm` is one way to build a confirm, and the three
 *      sheets that roll their own still want the same hooks for tests and for
 *      scoped rules.
 *    - `pr-dot` and `chat-skel`: chat.css's own vocabulary, which only looks
 *      like the primitive's. Word-bounded matching keeps them out.
 *      `tool-dot--run` was on this line too and did not belong: ToolCard
 *      emits it and tool-card.css styles it. Corrected when the completeness
 *      check at the end of this file found it.
 *    - `opts`, `opt-wait`, `opt-inert`, `opt-degraded`, `opt-preview*`: the
 *      app's, and the distinction is the sharpest one on this list because
 *      they share a prefix with eight entries that ARE owned. `OptionRow`
 *      renders the ROW; what a row MEANS on this fleet — a routing field
 *      inert on the session's lane, a class serving one rung down a share
 *      ceiling, a keystroke in flight — is ccrc's, and arrives through the
 *      row's `marker`/`children` slots wearing these names. `opt-wait` is
 *      not even always on a row: the approval sheet's Allow/Deny buttons
 *      wear it too. Word-bounded matching is what keeps `opts` from reading
 *      as `opt`.
 *    - `substrate-banner`, `offline-banner`, `chat-banner*`, `coord-banner`:
 *      the app's. `banner` IS owned (Banner's base), and the
 *      boundary between it and these is the same whitespace one that keeps
 *      `opts` out: `substrate-banner` has a hyphen where the matcher needs a
 *      space, so it reads as a hook class the call site passes through
 *      `className` — which is exactly what it is, carrying no styling and
 *      existing so a screen rendering two banners can say which is which. */
/** HAND-KEPT, and the test below is what stops it going stale.
 *
 *  It had already gone stale once: `Keycap` shipped emitting `.keycap`, two
 *  app rules redressed it, and `ui-package-boundary.test.ts` — which reads
 *  this list to decide what counts as a reach-in — could not see either of
 *  them. A list beside a package that grows is the drift this repo keeps
 *  rediscovering.
 *
 *  It stays a list rather than a derivation because it answers a question no
 *  derivation can: which tokens are VOCABULARY rather than utilities.
 *  `dot--busy` belongs here and is selected by no stylesheet at all; `grid`
 *  and `flex` are emitted on every second line and belong nowhere near it.
 *  What CAN be derived is the half that went stale — a class this package
 *  emits that some stylesheet also selects is a hook class by definition, and
 *  `completes every hook class @overlord/ui emits` below reds until it is here. */
export const OWNED = [
  'btn-primary', 'btn-ghost',                                    // Button / buttonVariants
  'btn-danger', 'btn-danger-ghost',                              // Button's danger variants (D-5099)
  'dot', 'dot--busy', 'dot--attention', 'dot--idle',             // StatusDot / dotVariants
  'dot--done', 'dot--cleanup', 'dot--dead',
  'limits', 'limit-track', 'limit-fill',                         // LimitBar / fillVariants / LIMIT_TRACK
  'meter', 'meter-fill',                                         // Meter (D-5098)
  'limit-fill--ok', 'limit-fill--warn', 'limit-fill--crit', 'limit-fill--off',
  'skel',                                                        // Skeleton
  'sheet-panel', 'sheet-panel--full', 'sheet-scrim', 'sheet-grabber', 'sheet-body', // Sheet; docsDrawer.css sets scroll clearance below the pinned first row (native Docs reader wave 93).
  'toast', 'toast--error', 'toast-action',                       // ToastHost / toast()
  'opt', 'opt--selected', 'opt-glyph', 'opt-idx',                // OptionRow
  'opt-body', 'opt-label', 'opt-desc', 'opt-enter',
  'banner', 'banner-msg',                                        // Banner / bannerVariants
  'well',                                                        // Well / WELL
  'chip',                                                        // Chip / CHIP (the dot is an <i>, not a class)
  'keycap',                                                      // Keycap / KEYCAP
  // BackButton / BACK_BUTTON. The one app rule that selects it is
  // `shell.css`'s desktop hide of every chevron inside `.shell-detail` —
  // which is the whole reason the class exists: the rule used to name two of
  // the five per-screen hook classes and three chevrons rendered against its
  // own argument.
  'back-btn',
  'msg-assist',                                                  // Prose / PROSE
  // THE ELEVEN THE LIST HAD MISSED, found by the derivation below rather than
  // by a reader. Every one is emitted by the composite named beside it and
  // selected by that composite's own stylesheet, which is the definition of a
  // hook class — they were simply never typed here, and so neither guard
  // could see an app sheet or an app component reaching for one.
  'ask-live', 'ask-unanswered',                                  // ToolCard
  'tool-dot--run', 'tool-dot--ok', 'tool-dot--err',              // ToolCard
  // ToolCard's in-place form (desktop polish wave 228): the card's own class and its modifier are written in one
  // conditional, so they read as emitted literals; its sheet selects both.
  'toolcard', 'toolcard--in-place',
  'attach-btn',                                                  // AttachButton
  'build-line-side--warn',                                       // BuildLine
  'task-card-status--ok', 'task-card-status--bad',               // TaskCard
  'mail-card--open', 'mail-prompt--open', 'mail-card-glyph',     // MailCard's closable form and GLYPH, MailPromptLine (wave 176)
  'task-mark--running', 'task-row--stale',                       // TaskStrip (D-5372)
  // QuickConfirm's QC_CONSEQUENCE / QC_ACTIONS. Their LOOK is utilities, not a
  // stylesheet rule, so an app call site that wrote the hook bare rendered
  // unstyled: ArchiveSheet and UpdateMoveSheet did, after the branch deleted
  // main's `.qc-consequence`/`.qc-actions` rules (the takeover's visual check
  // caught it; no test had).
  'qc-consequence', 'qc-actions',
  // The workbench shell. Each is a focusable control's hook, written in
  // `cn('<hook>', FOCUS_RING)` and selected by the component's own sheet; a
  // static hook is a double-quoted JSX attribute and needs no entry here.
  'wb-side-mode', 'wb-side-head', 'wb-side-new', 'wb-side-row', 'wb-side-ctag', 'wb-side-agent',   // WorkbenchSidebar
  'wb-tabs-tab', 'wb-tabs-close', 'wb-tabs-all', 'wb-tabs-switch',                                // WorkbenchTabs
  'wb-term-view', 'wb-term-pane', 'wb-term-latch', 'wb-term-short', 'wb-term-input', 'wb-term-send', // WorkbenchTerminal
  'wb-acct-head', 'wb-acct-row', 'wb-acct-eyebrow',                                               // WorkbenchAccountRow
  'wb-status-item',                                                                                // WorkbenchStatusBar
  // The characters' art and its stylesheet, generated together (`ui/design/make-characters.mjs`): every `chr-*` class
  // `art.ts` emits and `characters.css` selects, derived by the generator so this list cannot drift from it.
  ...CHARACTER_CLASSES,
  // The wordmark's typed entrance (`wordmark.css`): the word's width animation and the cursor's blink.
  'wordmark-type', 'wordmark-cursor',
  // The lockup L1 (`lockup.css`, the rebrand to Overlord): the character left of the wordmark, as one unit.
  'lockup',
  // The Helpers section's line 2 (WorkflowStrip's STATE_GROUP): a fact, and the state with its times, as one
  // group that breaks only between its words, selected by `workflow-strip.css`.
  'helper-fact',
  // The Helpers row's line 2 itself: written as a literal since desktop polish wave 221, where the overview card's rows add
  // the pwa's visually hidden class to it (`HelperRow`'s `oneLine`); selected by `workflow-strip.css`.
  'helper-line2',
];

/** Tokens the derivation finds that are NOT vocabulary, each with the reason.
 *  Registered rather than filtered by a cleverer pattern: the pattern is a
 *  heuristic over string literals, so what it cannot tell apart has to be
 *  said out loud. */
export const NOT_VOCABULARY: Record<string, string> = {
  class: 'the English word, in a sentence inside a comment or an aria string',
  fleet: 'the English word — BuildLine labels a box "fleet"; the app also has a `.fleet` screen class, which is how it reaches the intersection',
  'sr-only': "Tailwind's own utility, which a stylesheet in this tree also defines; emitted by Sheet and owned by the framework",
  // D-5158: a merge-config name, registered here rather than OWNED, which
  // would refuse the app's own `card` class.
  card: "a spacing-theme NAME in cn.ts (the --pad-card role, D-5093), which tailwind-merge needs bare to place `p-card`; never emitted as a class — the app's own `.card` rule in fleet.css is how it reaches the intersection",
  chat: "the WorkbenchTerminal view id (`'terminal' | 'chat' | 'split'`), a word, not a class it emits; the app's `.chat` screen rule is how it reaches the intersection",
};

/** Every `className="..."` / `className={'...'}` string literal in a file. */
export function ownedClassLiterals(source: string): string[] {
  const hits: string[] = [];
  for (const m of source.matchAll(/className=(?:"([^"]*)"|\{`([^`]*)`\}|\{'([^']*)'\})/g)) {
    const value = m[1] ?? m[2] ?? m[3] ?? '';
    for (const owned of OWNED) {
      if (new RegExp(`(^|\\s)${owned}(\\s|$)`).test(value)) hits.push(owned);
    }
  }
  return hits;
}

function tsxFiles(dir: string): string[] {
  const out: string[] = [];
  for (const e of readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) out.push(...tsxFiles(p));
    else if (e.name.endsWith('.tsx')) out.push(p);
  }
  return out;
}

describe('the design-system boundary', () => {
  it('no component hand-writes a class the Button primitive owns', () => {
    const offenders: string[] = [];
    for (const f of tsxFiles(SRC)) {
      const hits = ownedClassLiterals(readFileSync(f, 'utf8'));
      if (hits.length > 0) {
        offenders.push(`${path.relative(SRC, f)}: ${[...new Set(hits)].join(', ')}`);
      }
    }
    expect(
      offenders,
      'import Button (or buttonVariants for a link) from @overlord/ui instead of writing its classes',
    ).toEqual([]);
  });

  // Guards the guard: the scan above passes vacuously the moment its matcher
  // stops matching, and a matcher that silently matches nothing is exactly how
  // the original drift survived.
  it('reds on a raw button wearing the primitive vocabulary', () => {
    expect(ownedClassLiterals('<button className="btn-primary" />')).toEqual(['btn-primary']);
    expect(ownedClassLiterals('<a className="btn-ghost x" />')).toEqual(['btn-ghost']);
    expect(ownedClassLiterals('<div className={`btn-primary ${x}`} />')).toEqual(['btn-primary']);
  });

  it('does not fire on a substring or an unrelated class', () => {
    expect(ownedClassLiterals('<div className="btn-primary-ish" />')).toEqual([]);
    expect(ownedClassLiterals('<div className="settings-move" />')).toEqual([]);
  });

  it('fires on every owned vocabulary, not just the button that drifted', () => {
    expect(ownedClassLiterals('<span className="dot dot--busy" />'))
      .toEqual(['dot', 'dot--busy']);
    expect(ownedClassLiterals('<span className="limit-fill limit-fill--crit" />'))
      .toEqual(['limit-fill', 'limit-fill--crit']);
    expect(ownedClassLiterals('<div className="sheet-panel" />')).toEqual(['sheet-panel']);
    expect(ownedClassLiterals('<button className="opt opt--selected" />'))
      .toEqual(['opt', 'opt--selected']);
    expect(ownedClassLiterals('<span className="opt-glyph" />')).toEqual(['opt-glyph']);
    expect(ownedClassLiterals('<span className="opt-idx" />')).toEqual(['opt-idx']);
    expect(ownedClassLiterals('<span className="opt-body" />')).toEqual(['opt-body']);
    expect(ownedClassLiterals('<span className="opt-label" />')).toEqual(['opt-label']);
    expect(ownedClassLiterals('<span className="opt-desc" />')).toEqual(['opt-desc']);
    expect(ownedClassLiterals('<span className="opt-enter" />')).toEqual(['opt-enter']);
  });

  it('flags a hand-written QuickConfirm hook, bare or with its utilities copied', () => {
    expect(ownedClassLiterals('<p className="qc-consequence">x</p>')).toEqual(['qc-consequence']);
    expect(ownedClassLiterals('<div className="qc-actions grid gap-2" />')).toEqual(['qc-actions']);
    expect(ownedClassLiterals('<p className={QC_CONSEQUENCE}>x</p>')).toEqual([]);
  });

  it('leaves the sanctioned shapes alone', () => {
    // a modifier passed to the primitive, the sheets' own hook classes, and
    // chat.css's look-alike vocabulary
    expect(ownedClassLiterals('<Skeleton className="proj-skel" />')).toEqual([]);
    expect(ownedClassLiterals('<Skeleton lines={1} className="skel--user" />')).toEqual([]);
    // (Not `qc-actions`: since QC_ACTIONS is @overlord/ui's, a hand-copied
    // `"qc-actions grid gap-2"` is the duplicated composition it names; see the
    // OWNED entry.)
    expect(ownedClassLiterals('<span className="pr-dot" />')).toEqual([]);
    expect(ownedClassLiterals('<div className="chat-skel" />')).toEqual([]);
    // the option row's container and the three ccrc markers it carries
    expect(ownedClassLiterals('<div className="opts" />')).toEqual([]);
    expect(ownedClassLiterals('<span className="opt-wait">answering</span>')).toEqual([]);
    expect(ownedClassLiterals('<span className="opt-inert" />')).toEqual([]);
    expect(ownedClassLiterals('<span className="opt-degraded" />')).toEqual([]);
    // `opt-preview` alone. This example used to read `"well opt-preview"` and
    // was correct until `well` became owned — the app writes `<Well
    // className="opt-preview">` now, so the owned half arrives through the
    // component and only the marker is a literal. Kept as a POSITIVE case
    // below, because the pair is exactly what the guard must still refuse.
    expect(ownedClassLiterals('<pre className="opt-preview" />')).toEqual([]);
    // `tool-dot--run` USED TO BE on this list, as "chat.css's look-alike
    // vocabulary". It is not a look-alike: `tool-card.tsx` emits it and
    // `tool-card.css` styles it, and chat.css's own comment says so —
    // "The dot itself is @overlord/ui's `.tool-dot--run` now". The prose outlived
    // the migration by a wave; the completeness check below is what found it.
    expect(ownedClassLiterals('<span className="tool-dot--run" />')).toEqual(['tool-dot--run']);
  });

  it('fires on the shape that the Well migration retired', () => {
    // `well` is owned as of the Well primitive. The old spelling must now be
    // refused, or the guard would let the app re-hand-write the surface the
    // component exists to own — which is the drift it was built for.
    expect(ownedClassLiterals('<pre className="well opt-preview" />')).toEqual(['well']);
    expect(ownedClassLiterals('<pre className="well" />')).toEqual(['well']);
    // and a look-alike is still not the class
    expect(ownedClassLiterals('<div className="draft-well" />')).toEqual([]);
    expect(ownedClassLiterals('<div className="well-bar" />')).toEqual([]);
  });

  it('does not fire on the variant call, which is the sanctioned route', () => {
    expect(ownedClassLiterals("<a className={buttonVariants({ variant: 'ghost' })} />")).toEqual([]);
  });
});

// ── THE LIST CANNOT FALL BEHIND THE PACKAGE ──────────────────────────────
//
// `OWNED` is read by two guards: this file's (no app component hand-writes an
// owned class) and `ui-package-boundary.test.ts`'s (no app sheet redresses
// one). Both are only as complete as the list, and the list is typed by hand.
//
// Measured: `Keycap` shipped emitting `.keycap`; `.chat-head .keycap` and
// `.term-keys .keycap` set `color`, `background` and `border-color` on it; and
// the appearance census stayed empty, because `keycap` was not in the list and
// so neither rule counted as a reach-in. Nothing in the tree could have said
// so.
//
// THE DERIVABLE HALF. A token this package EMITS in a class string and that
// some stylesheet SELECTS is a hook class by definition — that is the exact
// wording the primitives' own headers use ("stable selectors other stylesheets
// and the test suite key on"). A Tailwind utility is emitted and never
// selected; an app class is selected and never emitted. The intersection is
// the half that can be computed, and it reds until the list has it.
describe('the owned vocabulary keeps up with the package', () => {
  const walk = (dir: string, ext: RegExp): string[] => {
    const acc: string[] = [];
    for (const e of readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, e.name);
      if (e.isDirectory()) acc.push(...walk(full, ext));
      else if (ext.test(e.name) && !e.name.endsWith('.stories.tsx')) acc.push(full);
    }
    return acc;
  };

  /** Bare lowercase tokens in every class-string literal @overlord/ui ships.
   *  Template holes (`${part}-head`) are skipped by construction: what they
   *  emit is the consumer's word, not this package's. */
  function uiEmits(): Set<string> {
    const out = new Set<string>();
    for (const file of walk(UI_SRC, /\.tsx?$/)) {
      for (const m of readFileSync(file, 'utf8').matchAll(/'([^'\n]*)'/g)) {
        const value = m[1] ?? '';
        for (const token of value.split(/\s+/)) {
          if (/^[a-z][a-z0-9-]*$/.test(token)) out.add(token);
        }
      }
    }
    return out;
  }

  /** Every class any stylesheet in either package selects, as a SUBJECT or an
   *  ancestor — the distinction does not matter here, only that a rule names
   *  it at all. */
  function selectedAnywhere(): Set<string> {
    const out = new Set<string>();
    for (const file of [...walk(UI_SRC, /\.css$/), ...walk(SRC, /\.css$/)]) {
      const css = readFileSync(file, 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
      for (const m of css.matchAll(/\.([a-z][a-z0-9-]*)/g)) out.add(m[1] ?? '');
    }
    return out;
  }

  it('completes every hook class @overlord/ui emits', () => {
    const emits = uiEmits();
    const selected = selectedAnywhere();
    const hooks = [...emits].filter((c) => selected.has(c)).sort();
    const missing = hooks.filter((c) => !OWNED.includes(c) && NOT_VOCABULARY[c] === undefined);
    expect(missing, 'a class @overlord/ui emits and a stylesheet selects is a hook class — add it to OWNED')
      .toEqual([]);
  });

  it('registers no exception that the derivation no longer finds', () => {
    const emits = uiEmits();
    const selected = selectedAnywhere();
    const hooks = new Set([...emits].filter((c) => selected.has(c)));
    expect(Object.keys(NOT_VOCABULARY).filter((c) => !hooks.has(c))).toEqual([]);
  });

  it('found hooks to compare — the derivation is not vacuously empty', () => {
    const emits = uiEmits();
    const selected = selectedAnywhere();
    const hooks = [...emits].filter((c) => selected.has(c));
    expect(hooks.length).toBeGreaterThanOrEqual(10);
    // The two halves really are halves: this package emits far more than it
    // owns, and the stylesheets select far more than it emits.
    expect(emits.size).toBeGreaterThan(hooks.length);
    expect(selected.size).toBeGreaterThan(hooks.length);
  });
});

// ---------------------------------------------------------------------------
// THE SECOND API SURFACE, one level up from the class names above.
//
// `OWNED` guards what a call site WRITES. It cannot see what a call site
// IMPORTS: `@overlord/ui` also exports ~20 class-string constants, and a file that
// imports `TEXT_INPUT` or `CHIP` and spreads it onto a raw element has forked
// the component exactly as surely as typing `btn-primary` by hand — the drift
// this file was written after, re-arriving through a named import that every
// matcher above reads as an identifier rather than a class.
//
// THE OWNERSHIP IS DERIVED, NOT TYPED. `ui/src/index.ts` exports each
// primitive's constants in the SAME statement as the primitive, so the owner
// is the first non-type PascalCase name beside them. A new primitive and its
// new constant are covered on the day they land, with nothing to keep in step
// by hand — which is the half of `OWNED` that went stale once already.
//
// `lib/text`, `lib/press`, `lib/focus` and `styles/themes` export no component
// at all, so their constants fall out of this automatically. That is correct
// and is `lib/text.ts`'s own stated reason for existing: those shapes are
// meant to be worn by whatever element a call site already renders.
// ---------------------------------------------------------------------------

/** Constants that travel WITHOUT their primitive, each with the measurement.
 *  Registered rather than pattern-matched, for `NOT_VOCABULARY`'s reason: the
 *  derivation is structural, so what it cannot tell apart is said out loud. */
export const NOT_A_SKIN: Record<string, string> = {
  LIMIT_TRACK:
    "the track `Meter` draws, exported beside `fillVariants` as one unit and re-exported "
    + "through limit-bar.tsx. No app file assembles a meter from it any more — AccountRow's "
    + "gauge is a `<Meter>` (D-5098), and meter.test.tsx's one-implementation scan reds on a "
    + "file that reaches for either part.",
  DOOR_GLYPH: 'a glyph, not a class.',
  ASK_GLYPH: 'a glyph, not a class.',
  ASK_WORD: 'a word table, not a class.',
  TYPE_MS: 'a duration in milliseconds.',
  SHEET_REST_SHARE:
    "a number, not a class: the share of the window's height a stops sheet rests at, exported beside "
    + '`Sheet` so the Docs drawer decides whether rest is too short by the one definition.',
  CONTROL_ROW_NOTE:
    "the NOTE beside a control row, worn by the `<p>` the call site already renders — three "
    + 'banners do exactly that. It is not the row.',
  QC_CONSEQUENCE:
    'a hook class the SHEETS carry, not the primitive — `QuickConfirm` is one way to build a '
    + 'confirm, and the three sheets that roll their own still want the same hooks for tests '
    + 'and for scoped rules (this file\'s own header says so).',
  QC_ACTIONS: 'the same hook, same reason as QC_CONSEQUENCE.',
  PROSE:
    "the prose hook class worn by the Docs reader's body, `<article className={cn('doc-body', PROSE)}>` "
    + "(docs/DocMarkdown.tsx): the native Docs reader spec (2026-10-01, sections 4.4 and 4.12) makes a "
    + "document body an <article>, a landmark `Prose`'s <div> cannot render, so the body wears prose's "
    + "look through the hook class `Prose` itself exports it for; chat's MessageBubble uses <Prose>.",
  COMMAND_KEY:
    "a key glyph, not a class: `KeyHint`'s spelling of the command key, which draws it as the `command` "
    + "icon. A key hint outside the palette passes it to `<KeyHint>` (Instrument's command field, W2 Task S9).",
};

/** `{CONSTANT: owning component}` for every class-string constant `@overlord/ui`
 *  exports beside a primitive, read off the export statements. */
export function skinConstants(indexSource: string): Record<string, string> {
  const out: Record<string, string> = {};
  for (const m of indexSource.matchAll(/export\s*\{([^}]*)\}\s*from\s*'([^']*)'/g)) {
    const names = (m[1] ?? '').split(',').map((n) => n.trim()).filter(Boolean);
    // `type X` is erased at runtime and owns nothing; `X as Y` is exported as Y.
    const values = names.filter((n) => !n.startsWith('type ')).map((n) => n.split(/\s+as\s+/).pop()!);
    const owner = values.find((n) => /^[A-Z][a-z]/.test(n));
    if (owner === undefined) continue;
    for (const n of values) if (/^[A-Z][A-Z0-9_]+$/.test(n) && !(n in NOT_A_SKIN)) out[n] = owner;
  }
  return out;
}

/** The names a file pulls out of the design system, under any name pwa links it by (`ui-package.ts`). */
export function uiImports(source: string): Set<string> {
  const out = new Set<string>();
  for (const m of source.matchAll(/import\s*\{([^}]*)\}\s*from\s*'([^']*)'/g)) {
    if (!isUiPackage(m[2] ?? '')) continue;
    for (const n of (m[1] ?? '').split(',')) {
      const t = n.trim().replace(/^type\s+/, '');
      if (t !== '') out.add(t);
    }
  }
  return out;
}

describe("the design system's class-string constants", () => {
  const SKINS = skinConstants(readFileSync(path.join(UI_SRC, 'index.ts'), 'utf8'));

  it('never reaches a file without the primitive it is the skin of', () => {
    const offenders: string[] = [];
    for (const f of tsxFiles(SRC)) {
      const names = uiImports(readFileSync(f, 'utf8'));
      for (const [constant, owner] of Object.entries(SKINS)) {
        if (names.has(constant) && !names.has(owner)) {
          offenders.push(`${path.relative(SRC, f)}: ${constant} without <${owner}>`);
        }
      }
    }
    expect(
      offenders,
      'import the primitive and pass the constant through its className, or register the '
      + 'decomposition in NOT_A_SKIN with the measurement',
    ).toEqual([]);
  });

  // Guards the guard, twice: a derivation that finds nothing passes vacuously,
  // and a matcher that matches nothing is how the first drift survived.
  it('derives a real ownership map off the real index', () => {
    expect(SKINS.TEXT_INPUT_STACKED).toBe('TextInput');
    expect(SKINS.CHIP).toBe('Chip');
    expect(SKINS.KEYCAP).toBe('Keycap');
    expect(Object.keys(SKINS).length).toBeGreaterThanOrEqual(12);
    // the exemptions really are exempt, and `lib/*` really does own nothing
    expect(SKINS.LIMIT_TRACK).toBeUndefined();
    expect(SKINS.EYEBROW).toBeUndefined();
    expect(SKINS.FOCUS_RING).toBeUndefined();
    // a number exported beside `Sheet` is no class of it: a file may import it alone
    expect(SKINS.SHEET_REST_SHARE).toBeUndefined();
  });

  it('reds on the shape it exists to refuse, and not on the sanctioned one', () => {
    const bare = `import { CHIP } from '${UI_PACKAGE}';`;
    const whole = `import { Chip, CHIP } from '${UI_PACKAGE}';`;
    expect(uiImports(bare).has('Chip')).toBe(false);
    expect(uiImports(whole).has('Chip')).toBe(true);
    expect(uiImports(`import { TextInput, TEXT_INPUT_INLINE } from '${UI_PACKAGE}';`))
      .toEqual(new Set(['TextInput', 'TEXT_INPUT_INLINE']));
  });

  // Read, not spelled: a matcher keyed on a name nothing imports matches nothing (rebrand phase 2, ui-package-two-names).
  it.each([...UI_PACKAGE_NAMES])('reads the names a file pulls out of the design system under %s, and of no other package', (name) => {
    expect(uiImports(`import { Chip, CHIP } from '${name}';`)).toEqual(new Set(['Chip', 'CHIP']));
    expect(uiImports("import { Chip } from './chip';")).toEqual(new Set());
  });

  it('every registered exemption carries a reason', () => {
    for (const [name, why] of Object.entries(NOT_A_SKIN)) {
      expect(why.length, `${name} is registered with no measurement`).toBeGreaterThan(20);
    }
  });
});
