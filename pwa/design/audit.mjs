// The contrast auditor. ONE implementation, shared by the gate
// (design/contrast-check.mjs, the command the plan and every review quote) and
// by the suite (test/contrast.test.ts). Both call `audit()`; neither owns a
// copy of anything.
//
// WHY THIS FILE EXISTS AT ALL
//
// The gate used to be a hand-typed table of token hexes measured against a
// hand-typed list of pairs. Every defect this round was opened for is a
// consequence of that shape:
//
//   * `.pr-body-preview` set --ink-secondary on --bg-well and measured 2.44 in
//     the light theme (floor 4.5) while the gate printed ALL 94 PASS, because
//     nobody had added that pair to the list. Two sibling rules had the same
//     defect (.dlg-reply-input 1.09 light, .msg-attach-gone 3.17 light).
//   * `.proj-archived-body .sess-line { opacity: 0.72 }` composited FIFTEEN
//     already-gated pairs below their floors. A token-pair checker cannot see
//     element opacity even in principle.
//   * The gate's D/Lt tables were a copy of tokens.css, and deviations 86/87
//     were both "the table and the stylesheet disagree".
//   * The first attempt to close all of the above put a *second* auditor in
//     test/contrast.test.ts with its own 15-entry DECLARED_PAIRS list — a
//     fresh unbound copy of the stylesheet. Ten of those fifteen were markdown
//     callouts written out as literals, so the exact blocker shape could be
//     reintroduced in a callout variant with the whole suite green.
//
// So: nothing here is typed twice. tokens.css is parsed. The stylesheets are
// DISCOVERED from disk (not listed — src/styles/base.css was missing from the
// list and was exempt from every audit). Pairs are read off the rules
// themselves. The only hand-written data left is the ground of a rule that
// does not name its own background, and each such entry carries its reason.
//
// WHAT IT MEASURES
//
// The organising question is ONE question, asked of every rule that sets a
// `color`: **can the ground be recovered from the stylesheets?** If yes, the
// pair is measured, whatever the rule looks like. If no, the rule is counted
// into the `uncovered` census that the gate PRINTS, so the blind spot is a
// number in the output rather than a paragraph in this comment. And if the
// ground can be found but not RESOLVED — a translucent tint with no GROUNDS
// entry, a gradient, an unknown token — that is a `problems` entry, i.e. a
// FAIL. An unparsed paint is a FAIL, never a skip; there is no fourth outcome.
//
// The ground is recoverable in four ways:
//
//   1. self-grounded rules — a rule that sets BOTH `color` and a ground of its
//      own (`background`, `background-color`, or a `background-image`, which is
//      recoverable-but-unresolvable and therefore a FAIL). The rule IS the pair.
//   2. variants — a rule whose SUBJECT restates a self-grounded rule's subject
//      (`variantSuffix`), across selector lists, ancestor chains and files. The
//      base rule is re-measured once per variant, with whatever the variant
//      changes: its `color`, its `background`, or a custom property the base
//      paints with.
//
//      Three rounds have each closed one SPELLING of "variant" here and left
//      the shape open. The check compared whole selector strings with
//      startsWith, so a grouped selector / an extra ancestor / an ancestor
//      qualifier each walked the 2.44:1 blocker past a green gate; then it
//      admitted only rules that REBOUND A CUSTOM PROPERTY, so a variant that
//      overrode `color` directly — `.code-block-copy:hover,
//      .code-block-copy[data-copied]`, shipping at 3.03:1 — was never measured
//      at all. What is claimed now is the shape: a variant is admitted iff it
//      changes one of the three inputs to the pair (ink, ground, or a property
//      the base resolves against), and variants that qualify the subject the
//      SAME way are merged, so splitting the ink across one rule and the ground
//      across another is not a hiding place either.
//   3. pseudo-element children — `X::before` / `X::placeholder` that set a
//      colour and no ground inherit X's, including each of X's variants.
//   4. named-ancestor descendants — a rule that sets a colour, has no ground of
//      its own, and NAMES a self-grounded ancestor in its own selector
//      (`.msg-assist .callout strong`). The closest named painter wins; the
//      pair is measured through every variant context of that painter. No DOM
//      knowledge is involved — the selector says where the element is.
//
// Plus two things a ratio cannot be read off directly:
//
//   5. element opacity — every static `opacity` strictly between 0 and 1, which
//      must be registered with the pairs it composites or a reason it
//      composites nothing.
//   6. keyframe troughs — every @keyframes opacity stop below 1, which must be
//      registered. Not gated on contrast (see KEYFRAME_TROUGHS); registered so
//      the list cannot drift, which it already had.
//
// INHERITED_GROUNDS is the escape valve for a load-bearing rule whose ground is
// genuinely only in the DOM: the ground is hand-written, the COLOUR is still
// read from the stylesheet.
//
// WHAT IT CANNOT MEASURE — enumerated, counted and printed, not described
//
//   * ~186 rules set a `color`, supply no ground, and name no painter in their
//     selector. Their ground comes from an ancestor the stylesheet never names,
//     which is DOM knowledge a parser cannot recover. `report.uncovered` is the
//     list, `counts.uncovered` the number, and `node design/contrast-check.mjs
//     --uncovered` prints it. This paragraph used to make the same claim about
//     ~230 rules and it was FALSE for 20 of them — the variants and the
//     named-ancestor descendants above, one of which was shipping below AA.
//   * a rule that restates a subject in a form that is not textually
//     base-subject-plus-qualifiers — `:is(.callout)[data-callout='x']`,
//     `[class~='callout'][data-x]` — is not seen as a variant. Closing that
//     needs a specificity-aware selector engine, not a parser. Spell variants
//     as the ones in chat.css do.
//   * CSS the audit does not model at all: `@media`/`@supports` preludes (the
//     inner rules ARE read, the condition is ignored), `!important` ordering
//     across rules, inline `style` attributes, and anything a script sets.
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

/** The pwa package root — design/audit.mjs is one directory below it. Under
 *  `node`, which is how the GATE runs, that is the only correct answer and it
 *  is what makes a copied tree audit ITSELF. Under vitest the module is served
 *  over http and there is no file path to derive, so the suite passes an
 *  explicit root (`audit(process.cwd())`) and this falls back to the same
 *  place rather than throwing at import time. */
export const PWA_ROOT = (() => {
  try {
    return fileURLToPath(new URL('..', import.meta.url));
  } catch {
    return process.cwd();
  }
})();

const stripComments = (s) => s.replace(/\/\*[\s\S]*?\*\//g, '');

// ── stylesheet discovery ────────────────────────────────────────────────────
// DISCOVERED, never listed. A hardcoded SHEETS array is how src/styles/base.css
// came to be exempt from every audit while looking covered.

function walkCss(dir, root, out) {
  for (const entry of readdirSync(dir, { withFileTypes: true }).sort((a, b) => (a.name < b.name ? -1 : 1))) {
    const p = path.join(dir, entry.name);
    if (entry.isDirectory()) walkCss(p, root, out);
    else if (entry.isFile() && entry.name.endsWith('.css')) {
      out.push(path.relative(root, p).split(path.sep).join('/'));
    }
  }
  return out;
}

/** The design system's own package. The tokens and the primitives' styling
 *  live there now, not here, and a gate that only walks this package would
 *  measure the app's stylesheets against a palette it cannot see — which is
 *  the "fresh unbound copy of the stylesheet" failure this file's own header
 *  is about, arrived at by a directory move instead of a paste. */
export const UI_ROOT = path.join(PWA_ROOT, '..', 'ui');

/** The body-text contrast floor. `audit()` uses it for its `?? 4.5` defaults (other literal 4.5s remain elsewhere and are
 *  not derived from it). Exported so the draft review page's own row (test/review-contrast.test.ts) reads the same number. */
export const TEXT_FLOOR = 4.5;
/** The floor the console gate uses for its non-text pairs (a control's border, a focus ring): the literal 3 in
 *  design/contrast-check.mjs. `audit()` never reads this constant; it is exported so the draft review page's own row
 *  (test/review-contrast.test.ts) reads the same number. */
export const UI_FLOOR = 3;

/** Sheets exempt from ONE measurement only: the colour pairs against the CONSOLE'S PALETTES (`audit()`'s `colourRules`).
 *  Keyed by EXACT package-relative path (as `stylesheets()` spells it), each with the reason. No pattern and no folder: an
 *  entry that names a path that is not a discovered sheet is a `problems` entry of `audit()`, so a stale or pattern-like
 *  key fails. Every structural, palette-independent check still reads these sheets: one selector one sheet, the opacity
 *  registry, keyframe troughs, the reduced-motion census. An opacity in a separate document still needs an
 *  OPACITY_REGISTRY entry, which is measured against the console palettes, so the review page carries no opacity (the
 *  ruling: remove it rather than list it). */
export const SEPARATE_DOCUMENTS = {
  'src/review/review.css':
    'Exempt from the measurement against the console palettes ONLY; every structural check still reads it. The draft review '
    + 'page is a separate document under its own header policy, shown to a reader with no console session and no skin '
    + 'setting. Its frame is a banner, a sentence and a button around bytes that carry their own look. It never takes the '
    + "console's palettes, so measuring it against them is meaningless; its own light and dark pairs are measured by "
    + 'test/review-contrast.test.ts.',
};

/** Every stylesheet the app actually ships, relative to the package root,
 *  sorted, SEPARATE_DOCUMENTS included. That is BOTH packages: this one, and @overlord/ui. ui's entries come
 *  back spelled `../ui/src/...`, so `path.join(root, rel)` still round-trips
 *  and every `where:` in a report stays a path a reader can open. */
export function stylesheets(root = PWA_ROOT) {
  const ui = path.join(root, '..', 'ui', 'src');
  const sheets = walkCss(path.join(root, 'src'), root, []);
  if (existsSync(ui)) walkCss(ui, root, sheets);
  return sheets.sort();
}

const readCss = (root, rel) => stripComments(readFileSync(path.join(root, rel), 'utf8'));

// ── tokens.css ──────────────────────────────────────────────────────────────

/** Escape a literal for use inside a RegExp. */
const rx = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** The brace-balanced body starting at the `{` at or after `from`. */
function balancedAt(src, from) {
  const start = src.indexOf('{', from);
  if (start < 0) return null;
  let depth = 0;
  for (let i = start; i < src.length; i++) {
    if (src[i] === '{') depth++;
    else if (src[i] === '}' && --depth === 0) return src.slice(start + 1, i);
  }
  return null;
}

/** The brace-balanced body of the first `open …{ }` block. Comments are
 *  stripped BEFORE this runs: `:root` and `[data-theme='light']` both appear
 *  in tokens.css's own prose, and a naive indexOf lands on the comment.
 *
 *  The search is case-INSENSITIVE, like every other match in this file: `:ROOT`
 *  and `[DATA-THEME='light']` are selectors a browser matches, so an auditor
 *  that only finds the lowercase spelling reads a palette the page does not
 *  paint with. (The custom-property NAMES inside the block stay
 *  case-sensitive — those genuinely are, per CSS Variables 1.) */
export function blockBody(src, open) {
  const at = src.search(new RegExp(rx(open), 'i'));
  if (at < 0) throw new Error(`no ${open} block`);
  const body = balancedAt(src, at);
  if (body === null) throw new Error(`unbalanced braces after ${open}`);
  return body;
}

// Custom property names ARE case-sensitive (CSS Variables 1 §2): `--Foo` and
// `--foo` are two different properties. This is the one place in the file that
// must NOT fold case, and the reason declOf takes the distinction as an
// argument rather than a flag.
export const customProps = (body) =>
  Object.fromEntries([...body.matchAll(/(--[\w-]+)\s*:\s*([^;]+);/g)].map((m) => [m[1], m[2].trim()]));

/** Every `[data-theme='…']` palette declared in tokens.css, DISCOVERED.
 *
 *  Not a list. A hand-kept roster of palettes-to-measure is the same drift
 *  class as a hand-kept roster of stylesheets or of colours, and it fails the
 *  same way: a palette nobody added to the list is a palette nothing measures,
 *  while the gate prints ALL PASS. That is precisely how src/styles/base.css
 *  went unaudited (verify2-css P3), and a palette is a worse thing to miss —
 *  a theme is an OVERRIDE block, so one that forgets a token silently inherits
 *  :root's value for it, which is how a dark-tuned translucent tint ends up
 *  composited over a light surface.
 *
 *  THE SELECTOR IS MATCHED WHOLE. A substring search for `[data-theme='light']`
 *  also matches `[data-theme='solarized-light']`, which would read one
 *  palette's body as another's.
 *
 *  EVERY matching block is collected, not just the first, and they merge in
 *  SOURCE ORDER — the cascade's own rule. With two themes nobody had written a
 *  second block for the same name; at eleven, a palette plus a later override
 *  of two of its tokens is an ordinary thing to write, and taking only the
 *  first block would silently drop the override. A COMPOUND selector
 *  (`[data-theme='x'][data-acct='y']`) deliberately does not match: it is not a
 *  palette, it is a rebinding, and `:root`'s own [data-acct] rules already
 *  carry those. */
const themeNames = (tokens) => {
  const found = [];
  for (const m of tokens.matchAll(/\[data-theme=['"]([a-z0-9-]+)['"]\]\s*\{/gi)) {
    const name = String(m[1]).toLowerCase();
    if (!found.includes(name)) found.push(name);
  }
  return found;
};

/** The merged body of every block whose selector is EXACTLY this theme. */
const themeBody = (tokens, name) => {
  const open = new RegExp(`\\[data-theme=['"]${rx(name)}['"]\\]\\s*\\{`, 'gi');
  let merged = {};
  for (const m of tokens.matchAll(open)) {
    const body = balancedAt(tokens, m.index);
    if (body === null) throw new Error(`unbalanced braces after [data-theme='${name}']`);
    merged = { ...merged, ...customProps(body) };
  }
  return merged;
};

/** The palettes, parsed. A theme is an OVERRIDE block, not a full palette:
 *  the wells, the syntax palette and every --syn-* value are declared once in
 *  :root and deliberately never re-declared. Spreading :root under each theme
 *  is what makes `[data-theme='…']` resolve the way a browser resolves it.
 *
 *  `DARK` and `LIGHT` stay named on the result because they are the two the
 *  token-pair contract and dozens of registry comments speak of by name;
 *  `all` is the full set every measurement actually loops over. */
export function loadThemes(root = PWA_ROOT) {
  // tokens.css lives in @overlord/ui — it is the design system's, not the app's.
  const tokens = readCss(root, '../ui/src/styles/tokens.css');
  const DARK = customProps(blockBody(tokens, ':root'));
  const names = themeNames(tokens);
  if (!names.includes('light')) throw new Error('tokens.css declares no light theme');
  const byName = Object.fromEntries(names.map((n) => [n, { ...DARK, ...themeBody(tokens, n) }]));
  const label = (n) => n.toUpperCase().padEnd(5).slice(0, Math.max(5, n.length));
  return {
    DARK,
    LIGHT: byName['light'],
    byName,
    /** `[label, palette]` for every palette the app can render, :root first. */
    all: [['DARK ', DARK], ...names.map((n) => [label(n), byName[n]])],
  };
}

// ── WCAG 2.1 maths ──────────────────────────────────────────────────────────

const hexToRgba = (s) => {
  const m = /^#([0-9a-fA-F]{6})$/.exec(s);
  if (!m) return null;
  const h = m[1];
  return [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16), 1];
};

/** Resolve a CSS colour expression to sRGB + alpha (NOT premultiplied).
 *  Handles #rrggbb, var() chains, rgb()/rgba(), color-mix(in srgb, A p%, B)
 *  and the `transparent` keyword. Anything else THROWS — an unparsed colour
 *  must fail the audit loudly, never pass by being skipped. */
export function resolveColor(expr, theme, depth = 0) {
  const e = String(expr).trim();
  if (depth > 12) throw new Error(`var() cycle resolving ${expr}`);
  if (/^transparent$/i.test(e)) return [0, 0, 0, 0];
  const hex = hexToRgba(e);
  if (hex) return hex;
  // Function names and keywords are ASCII case-insensitive (`VAR()`, `RGB()`,
  // `COLOR-MIX(IN SRGB, …)` all paint); the custom-property name inside is not.
  let m = /^var\(\s*(--[\w-]+)\s*\)$/i.exec(e);
  if (m) {
    const v = theme[m[1]];
    if (v === undefined) throw new Error(`unknown custom property ${m[1]}`);
    return resolveColor(v, theme, depth + 1);
  }
  m = /^rgba?\(([^)]*)\)$/i.exec(e);
  if (m) {
    const p = m[1].split(/[\s,/]+/).filter(Boolean).map(Number);
    if (p.length < 3 || p.some(Number.isNaN)) throw new Error(`bad rgb(): ${e}`);
    return [p[0], p[1], p[2], p[3] ?? 1];
  }
  m = /^color-mix\(\s*in srgb\s*,\s*(.+?)\s+([\d.]+)%\s*,\s*(.+?)\s*\)$/i.exec(e);
  if (m) {
    // CSS Color 5: mixing in a rectangular space is done in PREMULTIPLIED
    // alpha. Interpolating the raw channels instead (which the first auditor
    // did) makes `color-mix(in srgb, C 12%, transparent)` come out as 12% of
    // C's channels at 12% alpha — a colour 88% of the way to black — rather
    // than C at 12% alpha. It is the difference between a wash and a shadow,
    // and it is why --status-dead-tint could not be expressed as a mix.
    const a = resolveColor(m[1], theme, depth + 1);
    const b = resolveColor(m[3], theme, depth + 1);
    const p = Number(m[2]) / 100;
    const alpha = a[3] * p + b[3] * (1 - p);
    if (alpha === 0) return [0, 0, 0, 0];
    return [
      ...[0, 1, 2].map((i) => (a[i] * a[3] * p + b[i] * b[3] * (1 - p)) / alpha),
      alpha,
    ];
  }
  throw new Error(`unparsed colour expression: ${e}`);
}

/** Source-over composite of a (possibly translucent) fg onto an opaque bg. */
export const over = (fg, bg) =>
  [...[0, 1, 2].map((i) => fg[3] * fg[i] + (1 - fg[3]) * bg[i]), 1];

const channel = (c) => {
  const s = c / 255;
  return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
};
const luminance = (c) => 0.2126 * channel(c[0]) + 0.7152 * channel(c[1]) + 0.0722 * channel(c[2]);

export const contrast = (a, b) => {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
};

/** The ratio of `fg` (optionally faded by an inherited element `opacity`)
 *  against a background CHAIN, painted back to front: chain[0] is the opaque
 *  ground, each later entry is composited over the one before it. */
export function ratio(fgExpr, bgChain, theme, opacity = 1) {
  let bg = resolveColor(bgChain[0], theme);
  if (bg[3] !== 1) throw new Error(`background chain must start opaque, got ${bgChain[0]}`);
  for (const layer of bgChain.slice(1)) bg = over(resolveColor(layer, theme), bg);
  const raw = resolveColor(fgExpr, theme);
  return contrast(over([raw[0], raw[1], raw[2], raw[3] * opacity], bg), bg);
}

// ── rules ───────────────────────────────────────────────────────────────────

/** Every `selector { … }` in a stylesheet, including rules nested inside
 *  @media / @supports (the inner rule is what matches; the at-rule prelude is
 *  not a selector and never matches this pattern). */
export function rulesOf(root, rel) {
  const css = readCss(root, rel);
  const file = rel.split('/').pop();
  const found = [];
  for (const m of css.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
    const selector = m[1].trim().replace(/\s+/g, ' ');
    if (selector === '' || selector.startsWith('@')) continue;
    found.push({ file, selector, body: m[2] });
  }
  return found;
}

/** A rule's IDENTITY — for the registries, the gate's rows and every census
 *  that freezes a list of them.
 *
 *  IT IS THE SELECTOR, not `<basename> <selector>`. The file prefix made this
 *  key a claim about WHERE a rule lives, and that claim had consequences no
 *  one argued for: hoisting a rule out of the app and into `@overlord/ui` — the
 *  whole direction of travel for this package — rekeyed every registry entry,
 *  every grandfathered census row and every mutation anchor naming it. Five
 *  duplicate clusters between `mail-strip.css` and `task-strip.css` survived
 *  on exactly that cost: the SHAPE had already moved to `CollapsibleStrip`,
 *  and only the price of re-typing keys kept the two skins twinned. A test's
 *  key format was deciding where code may live.
 *
 *  THE SELECTOR IS UNIQUE BY MEASUREMENT, NOT BY HOPE. `audit()` reports a
 *  problem when two sheets declare the same non-keyframe selector, so the day
 *  that stops being true the gate says so instead of silently folding two
 *  rules onto one key. Measured when this landed: 19 sheets, 926 rules, 898
 *  distinct selectors, and the only cross-file repeats were `from` and `to`.
 *
 *  Keyframe stops KEEP their file, because `to` is not an identity. They are
 *  also the one shape the uniqueness check has to skip, which is the same
 *  exemption stated twice — here and there — rather than a special case. */
export const ruleKey = (r) => (isKeyframeStop(r) ? `${r.file} ${r.selector}` : r.selector);

/** The value a rule ends up with for `prop`, which is the value of its LAST
 *  declaration of it — the auditor used to take the FIRST, so any rule with a
 *  duplicated `color`, `background` or `opacity` was measured against a value
 *  the browser does not paint. `background: <fallback>; background: var(--x)`
 *  is the standard progressive-enhancement idiom, and both the reported 2.44:1
 *  blocker shape and an unregistered fade passed green through it.
 *
 *  Property names are matched case-INSENSITIVELY, because CSS matches them that
 *  way (Syntax 3 §3.1: ASCII case-insensitive). `COLOR:` / `BACKGROUND:` /
 *  `OPACITY:` are declarations a browser paints, and while this file was
 *  case-sensitive every one of them was invisible to it — the reported 2.44:1
 *  blocker shape forged the whole gate to ALL PASS just by being written in
 *  uppercase. CUSTOM properties are the documented exception (`--Foo` and
 *  `--foo` really are two properties), so the fold is switched off for them. */
export const declOf = (body, prop) => {
  const flags = prop.startsWith('--') ? 'g' : 'gi';
  let last = null;
  for (const m of body.matchAll(new RegExp(`(?:^|[;\\s])${rx(prop)}\\s*:\\s*([^;]+)`, flags))) last = m[1].trim();
  return last;
};

/** The background COLOUR a rule ends up with. `background` and
 *  `background-color` write the SAME cascaded value, so the answer is whichever
 *  is written last, not `background ?? background-color`:
 *  `background: none; background-color: var(--bg-well)` paints the well, and
 *  the auditor used to say it painted nothing. `background` here is the
 *  shorthand, so a value with more than a colour in it will not resolve — and
 *  must not: an unparsed paint is a FAIL, never a skip. Case-insensitive, for
 *  the reason declOf gives. */
export const bgOf = (body) => {
  let last = null;
  for (const m of body.matchAll(/(?:^|[;\s])background(?:-color)?\s*:\s*([^;]+)/gi)) last = m[1].trim();
  return last;
};

/** Every CSS value function that paints an IMAGE rather than a colour. */
const IMAGE_FN =
  /\b(?:repeating-)?(?:linear|radial|conic)-gradient\s*\(|\b(?:url|src|image|image-set|cross-fade|element|paint)\s*\(/i;

/** The background IMAGE a rule paints, or null.
 *
 *  `bgOf` reads only `background` / `background-color`, so a rule that painted
 *  its own opaque ground with `background-image: linear-gradient(…)` and put
 *  unreadable text on it was classified as "colour-only, ground unrecoverable"
 *  and SKIPPED — silently, and by a premise that was false for it. That
 *  directly contradicted this file's own claim that an unparsed paint is a FAIL
 *  and never a skip (final2-gates F3), and gradients are an idiom this design
 *  system already uses (`.attach-strip`'s scrim, `.md-table-wrap`'s fade,
 *  `.skel-line`'s shimmer).
 *
 *  An image cannot be reduced to one colour, so this exists to make the rule
 *  UNMEASURABLE-and-loud rather than unmeasured-and-quiet: the caller turns a
 *  non-null answer into a `problems` entry. Both spellings count — the
 *  `background-image` longhand and an image function inside the `background`
 *  shorthand — and the answer deliberately over-approximates: a longhand image
 *  that a later `background` shorthand would reset is still reported, because
 *  failing a rule that is fine costs a sentence in a registry while skipping a
 *  rule that is not is the entire defect class this file exists for. */
export const bgImageOf = (body) => {
  let longhand = null;
  for (const m of body.matchAll(/(?:^|[;\s])background-image\s*:\s*([^;]+)/gi)) longhand = m[1].trim();
  if (longhand !== null && isPaintValue(longhand)) return longhand;
  const short = bgOf(body);
  return short !== null && IMAGE_FN.test(short) ? short : null;
};

/** A `color` value that names an actual colour (rather than deferring to the
 *  cascade, which the auditor cannot follow). */
const isColourValue = (v) => v !== null && !/^(inherit|currentColor|unset|initial|revert)$/i.test(v);
/** A background value that paints something of its own. */
const isPaintValue = (v) => v !== null && !/^(none|inherit|unset|initial|revert)$/i.test(v);

/** What a rule paints its own element with: a colour, an image, or neither.
 *  `paints` is the question "does this rule supply a ground of its own" —
 *  answering it with `bgOf` alone is what made an image ground invisible. */
export const paintOf = (body) => {
  const colour = bgOf(body);
  const image = bgImageOf(body);
  return { colour, image, paints: isPaintValue(colour) || image !== null };
};

/** Custom properties a rule declares in its OWN body shadow the theme for that
 *  rule — `.msg-assist .callout` sets `--callout-tint` and then paints with
 *  it, so resolving against the bare theme would throw on an unknown token. */
const localVars = (body) =>
  Object.fromEntries([...body.matchAll(/(--[\w-]+)\s*:\s*([^;]+);/g)].map((m) => [m[1], m[2].trim()]));

// `FROM` / `TO` are the same keyframe selectors as `from` / `to`.
const KEYFRAME_STOP = /^(from|to|[\d.]+%)$/i;
const isKeyframeStop = (r) => r.selector.split(',').every((s) => KEYFRAME_STOP.test(s.trim()));

/** Split a selector on separators that are at bracket/paren depth zero, so a
 *  comma inside `:is(a, b)` or a `~=` inside `[data-x~='y']` is not a split
 *  point. Empty pieces (`.a > .b` splits on both the space and the `>`) are
 *  dropped. */
function topLevel(sel, isSep) {
  const parts = [];
  let depth = 0;
  let cur = '';
  for (const c of sel) {
    if (c === '(' || c === '[') depth++;
    else if (c === ')' || c === ']') depth--;
    else if (depth === 0 && isSep(c)) {
      parts.push(cur);
      cur = '';
      continue;
    }
    cur += c;
  }
  parts.push(cur);
  return parts.map((s) => s.trim()).filter((s) => s !== '');
}

/** The individual selectors of a selector LIST. `rulesOf` stores a grouped
 *  rule whole (`.dot--busy, .dot--attention`), and a grouped rule is how
 *  anyone writes two variants that share a tint. */
export const selectorList = (sel) => topLevel(sel, (c) => c === ',');

/** The SUBJECT of a complex selector — the rightmost compound, i.e. the
 *  element the rule actually paints. `.msg-assist .md-body .callout[data-x]`
 *  paints `.callout[data-x]`; the ancestors only say when. */
export const compoundChain = (sel) =>
  topLevel(sel, (c) => c === ' ' || c === '>' || c === '+' || c === '~');

export const subjectCompound = (sel) => {
  const parts = compoundChain(sel);
  return parts[parts.length - 1] ?? sel;
};

/** A run of compound qualifiers on one element — `[data-callout='warning']`,
 *  `.is-open`, `:not(.x)`. */
const COMPOUND_SUFFIX = /^(?:\[[^\]]*\]|[.:#][A-Za-z][\w-]*(?:\([^)]*\))?)+$/;

/**
 * Is `sel` a rule that can restate `base`'s subject element with at least
 * base's specificity — i.e. a VARIANT whose custom properties the base rule
 * would paint with? Returns the qualifier suffix it adds (possibly `''`), or
 * null.
 *
 * This deliberately compares SUBJECTS and ignores the ancestor chains, because
 * every earlier spelling of this check compared whole selector strings with
 * `startsWith` and three ordinary spellings walked straight through it — each
 * reintroducing the reported 2.44:1 blocker with the gate printing ALL PASS:
 *
 *   .msg-assist .callout[data-callout='w'], .msg-assist .callout[…='c'] { … }
 *   .msg-assist .md-body .callout[data-callout='warning']               { … }
 *   .msg-assist[data-md]  .callout[data-callout='warning']              { … }
 *
 * Ignoring ancestors OVER-approximates: a variant that can only match under
 * some other ancestor is still measured through the base rule. That is the
 * safe direction for a gate — a context that cannot occur costs a measured row
 * that passes, while a context that CAN occur and is skipped is the defect
 * class this whole file exists for. What it does NOT catch is a rule that
 * restates the subject in a form that is not textually base's subject plus
 * qualifiers (`:is(.callout)[data-x]`, `[class~='callout'][data-x]`) — see the
 * disclosure in the file header.
 */
export function variantSuffix(sel, base) {
  const bases = selectorList(base).map(subjectCompound);
  for (const s of selectorList(sel)) {
    const ss = subjectCompound(s);
    if (ss.includes('::')) continue;
    for (const bs of bases) {
      if (!ss.startsWith(bs)) continue;
      const rest = ss.slice(bs.length);
      // Same subject, different ancestors: still a restatement, and a longer
      // ancestor chain wins the cascade.
      if (rest === '') {
        if (sel !== base) return '';
        continue;
      }
      if (COMPOUND_SUFFIX.test(rest)) return rest;
    }
  }
  return null;
}

// ── hand-written ground, one entry per rule that cannot name its own ────────

/** Rules whose `background` is not a self-sufficient opaque colour — a
 *  translucent tint, a gradient — need the ground they are painted on.
 *  `floor` defaults to the 4.5 body-text floor. */
export const GROUNDS = {
  // The EXIT pill's tint is 12% alpha and rides a tool/message card.
  '.exit-badge': { under: ['var(--bg-surface)'], why: 'card ground; the same pair the gate calls "EXIT-badge pill". Measured on all five plausible grounds: it clears on surface (4.81) and sheet (4.81) but reads 4.44 on page and 4.14 on raised, so this choice IS load-bearing — .toolcard (tool-card.css) and .tool-ask both set background: var(--bg-surface)' },
  // Markdown tables and the terminal keycaps use an ink-tinted transparent
  // wash over whatever they sit on.
  '.msg-assist thead th': { under: ['var(--bg-page)'], why: 'assistant messages have no fill of their own' },
  '.term-keys .keycap': { under: ['var(--bg-well)'], why: 'the terminal screen is the well' },
  // `background: transparent` rules — the border and the ink are the whole
  // treatment.
  '.pending-actions button': { under: ['var(--bg-page)'], why: 'ghost button in the message column; chat.css:16 paints the screen --bg-page. Clears on every plausible ground' },
  '.code-block-copy': { under: ['var(--well-bar-bg)'], why: 'the copy affordance sits in the code block BAR (.code-block-bar, background --well-bar-bg — 5% ink over the well), not on the bare well: CodeBlock (lib/markdown.tsx) renders it inside that div. The entry used to say --bg-well, which flattered every ratio here by ~0.3; the bar is the pixels behind it. Load-bearing either way — it reads 1.10-1.29 on page / surface / raised / sheet' },
  '.compaction-head': { under: ['var(--bg-page)'], why: 'a full-width divider in the message column. Clears on every plausible ground' },
  '.task-card-toggle': { under: ['var(--bg-surface)'], why: 'the disclosure is rendered INSIDE .task-card (TaskCard.tsx), which paints background: var(--bg-surface) — the same ground .mail-card gives its own contents' },
};

/** Rules exempt from the contrast audit, each with the reason. WCAG 1.4.3
 *  exempts disabled controls; nothing else here is exempt for convenience.
 *
 *  Keyed by rule, and honoured EVERYWHERE that rule is reached — as a
 *  self-grounded rule in its own right, as a variant context of one, or as the
 *  host of a descendant. It used to be consulted only on the first of those,
 *  which was invisible while the other two routes did not exist. */
export const SELF_GROUNDED_EXEMPT = {
  '.chat-head .keycap:disabled': 'WCAG 1.4.3 exempts inactive controls; --ink-disabled is documented sub-AA in tokens.css',
  '.send-btn:disabled': 'WCAG 1.4.3 exempts inactive controls',
  // R89 S1: a failed bubble's Retry while the desk's inline ask card is held; --ink-disabled on the message column's page ground.
  '.pending-actions .pending-retry:disabled': 'WCAG 1.4.3 exempts inactive controls; --ink-disabled is documented sub-AA in tokens.css',
  // Measured, not assumed: --ink-disabled on the ghost button's sheet ground is
  // 2.85 dark / 2.63 light. It is the same --ink-disabled the three entries
  // above are exempt for; this one only became visible when variants that
  // override `color` DIRECTLY started being measured (final2-gates F1), and it
  // is exempt for the same clause, not a new judgement.
  // Desktop polish wave 180: the narrowed Add account door stands down in the ghost button's own disabled ink
  // (--ink-disabled, the `disabled:` stand-down), an inactive control that stays focusable and aria-disabled, its reason
  // beneath it in the secondary ink, which is measured. It was measured in the secondary ink until then.
  ".acct-door[data-narrowed='true'], .acct-door[data-narrowed='true'] .acct-door-meta, .acct-door-action[data-narrowed='true']": 'WCAG 1.4.3 exempts inactive controls; --ink-disabled is documented sub-AA in tokens.css',
  '.attach-strip': "the ground is the user's own image, so no ratio is computable; the rule IS the mitigation (a scrim gradient under --ink-on-well)",
};

/** Rules that set a colour and inherit their ground from the DOM. The GROUND
 *  is hand-written (a parser cannot recover it); the COLOUR is read from the
 *  stylesheet, so retinting the rule re-measures it. */
export const INHERITED_GROUNDS = {
  // ── the theme picker (SettingsScreen.tsx, Appearance) ───────────────────
  // `.settings-theme-name` is the palette's name in the picker row. It sets an
  // ink and paints no ground of its own, and it has TWO grounds rather than
  // one: an unselected row inherits the settings screen's page, and the
  // selected row paints `--accent-tint` (fleet.css `.settings-theme[data-active]`).
  // Both are registered because the row moves between them on every tap —
  // grounding it on the page alone would leave the one state a user is looking
  // at when they change themes unmeasured, which is the state that matters.
  // `--ink-primary` on `--accent-tint` is already a gated token pair in every
  // palette (contrast-check.mjs's contract), so this adds a use site, not a
  // new combination.
  '.settings-theme-name': {
    under: ['var(--bg-page)', 'var(--accent-tint)'],
    why: 'the theme row\'s label: unselected it inherits the settings page, selected its row paints --accent-tint',
  },
  // ── the fleet's update line (UpdateIndicator.tsx, D-6327) ───────────────
  // The quiet "↑ vX available" door and its stale words set an ink on no ground of their own, and every place the line
  // sits is the page (`--bg-page`), measured: Refined's row under the bar is in `.shell-banners`, which paints nothing
  // (refined.css), inside `.ref-frame`, which paints nothing (shell.css), so it shows `body`; Instrument's status bar
  // paints `--bg-page` (instrument.css `.ins-status`); both skins' phone rows (`.ref-phone-head`, and Instrument's
  // `.fleet` column) paint nothing and show `body` too. The line no longer sits on a bar that paints `--bg-surface`,
  // so that ground is not registered. `--accent` and `--ink-tertiary` on `--bg-page` are token pairs the gate holds.
  '.update-indicator-door': {
    under: ['var(--bg-page)'],
    why: "the fleet's update line: Refined's row under the bar, Instrument's status bar and the phone rows all sit on the page (--bg-page). Its selector names no painted ancestor",
  },
  '.update-indicator-stale': {
    under: ['var(--bg-page)'],
    why: "the stale words beside the update line's version, on the same ground as .update-indicator-door: the page (--bg-page). Its selector names no painted ancestor",
  },
  // ── the task card and the compaction card (PR #89) ──────────────────────
  // Seven rules that set a colour and paint no ground. Their hosts DO paint
  // one — `.task-card` and `.compaction` both set `background: var(--bg-surface)`
  // — but neither is named in these selectors, and the named-ancestor route
  // grounds a rule only against a host its own selector names. So all seven
  // were measured at nothing and sat in the uncovered census, which is where
  // the last unmeasured meta cell was shipping below AA. Registered rather
  // than grandfathered on purpose: the ground is recoverable by reading the
  // component, so calling them unmeasurable would be false, and a registration
  // keeps the COLOUR read from the stylesheet so a retint re-measures.
  // `.task-card-toggle` was already in GROUNDS with this same ground and the
  // same reasoning; these are its siblings, missed because it paints
  // `background: transparent` and they paint nothing at all.
  '.compaction-raw': {
    under: ['var(--bg-surface)'],
    why: 'the raw body of a compaction card. `.compaction` (chat.css:1207) paints background: var(--bg-surface) and `.compaction-body` adds only padding and a top border, so the card fill is what is behind this text. Its selector names no painted ancestor',
  },
  '.task-card-glyph': {
    under: ['var(--bg-surface)'],
    why: 'the task card\'s leading glyph, rendered inside .task-card (TaskCard.tsx), which paints background: var(--bg-surface). Same ground and same reason as the .task-card-toggle entry already in GROUNDS; its selector names no painted ancestor',
  },
  '.task-card-status': {
    under: ['var(--bg-surface)'],
    why: 'the status chip in .task-card-head. It draws a border and no fill, so the card\'s --bg-surface is behind it; its selector names no painted ancestor',
  },
  '.task-card-status--ok': {
    under: ['var(--bg-surface)'],
    why: 'the ok variant retints the chip to --status-busy-text over the same card ground. A grouped or variant selector still names no painted ancestor, so it needs its own registration',
  },
  '.task-card-status--bad': {
    under: ['var(--bg-surface)'],
    why: 'the bad variant retints the chip to --status-dead-text over the same card ground. Registered separately from the base chip for the same reason the .proj-card-pool attention states are',
  },
  '.task-card-field dt': {
    under: ['var(--bg-surface)'],
    why: 'the field label in .task-card-fields. `.task-card-field` sets display and gap only, so the ground is still the card\'s --bg-surface; naming .task-card-field in the selector does not help, because the descendant route requires a SELF-GROUNDED host and that rule paints nothing',
  },
  '.task-card-field dd': {
    under: ['var(--bg-surface)'],
    why: 'the field value, same host and same ground as its dt. It scrolls within a max-height but paints no fill of its own',
  },
  '.proj-card-pool': {
    under: ['var(--bg-surface)'],
    why: 'the project-pool chip sits in .proj-card-head on the project card. Its selector names no ancestor and sets no ground, so the auditor cannot recover the card background from CSS alone',
  },
  ".proj-card-pool[data-pool='untagged'], .proj-card-pool[data-pool='malformed'], .proj-card-pool[data-pool='unreadable'], .proj-card-pool[data-pool='unrecognised']": {
    under: ['var(--bg-surface)'],
    why: 'every attention-state project-pool chip uses the same project-card ground as the base chip. The grouped selector changes the ink but still names no painted ancestor, so it needs its own registration',
  },
  '.proj-children-part--needs-you': {
    under: ['var(--bg-surface)'],
    why: "D-6088: the `n needs you` count of a coordinator's folded-workers line, inside .proj-children-toggle on the project card's --bg-surface, the ground that rule's own entry names; its selector names no painted ancestor",
  },
  '.proj-card-last': {
    under: ['var(--bg-surface)'],
    why: "D-6088: a rolled-up project's `active <age>`, inside .proj-card-toggle beside .proj-card-stranded, on the project card's --bg-surface for the same reason: its selector names no painted ancestor",
  },
  '.proj-card-stranded': {
    under: ['var(--bg-surface)'],
    why: 'the stranded count sits inside .proj-card-toggle, whose transparent background leaves the project card\'s --bg-surface behind it. Its selector names no painted ancestor, so the auditor cannot recover that ground from CSS alone',
  },
  ".acct-pool-chip[data-pool='untagged']": {
    under: ['var(--bg-surface)'],
    why: "the account-pool chip's untagged-colour override (Task 9, account-pool-membership wave 1, review round 1 C1) sits in .accounts-row-head, inside .accounts-row, which paints background: var(--bg-surface) (fleet.css). Its selector names no painted ancestor, so the auditor cannot recover that ground from CSS alone — same ground .proj-card-pool itself already uses for the sibling project chip, and the same ink/ground pair that entry already proves passing.",
  },
  ".acct-pool-chip[data-pool='stale']": {
    under: ['var(--bg-surface)'],
    why: "the account-pool chip's stale-state attention colour (Task 9). Same ground as the untagged variant above — .accounts-row paints var(--bg-surface) and this selector names no painted ancestor either.",
  },
  '.acct-pool': {
    under: ['var(--bg-sheet)'],
    why: '.sheet-panel paints background: var(--bg-sheet) at primitives.css:141. This selector names no painted ancestor, so the auditor cannot recover that ground from CSS alone',
  },
  '.proj-row--selected .acct-pool': {
    under: ['var(--accent-tint)'],
    why: 'a selected crossing project paints --accent-tint behind its pool chip. The contrast test binds this registration to .proj-row--selected\'s declared background so the two cannot silently diverge',
  },
  '.acct-disclosure': {
    under: ['var(--bg-sheet)'],
    why: '.sheet-panel paints background: var(--bg-sheet) at primitives.css:141. This selector names no painted ancestor, so the auditor cannot recover that ground from CSS alone',
  },
  '.pool-note': {
    under: ['var(--bg-sheet)'],
    why: '.sheet-panel paints background: var(--bg-sheet) at primitives.css:141. This selector names no painted ancestor, so the auditor cannot recover that ground from CSS alone',
  },
  // The Move sessions sheet (accounts plan Task A3): its session rows and the progress line sit in .sheet-panel.
  '.move-project': {
    under: ['var(--bg-sheet)'],
    why: "the Move sessions sheet's project line under each session's name (MoveSessionsSheet.tsx), inside <Sheet>'s .sheet-panel, which paints background: var(--bg-sheet). .move-list, .move-row and .move-name paint no background, and the selector names no painted ancestor, so the auditor cannot recover that ground from CSS alone",
  },
  '.move-word': {
    under: ['var(--bg-sheet)'],
    why: "the Move sessions sheet's outcome word at the right of each session row (MoveSessionsSheet.tsx), on .sheet-panel's var(--bg-sheet), the same ground and reasoning as .move-project",
  },
  '.move-progress': {
    under: ['var(--bg-sheet)'],
    why: "the Move sessions sheet's live progress line (MoveSessionsSheet.tsx), a direct child of the sheet body on .sheet-panel's var(--bg-sheet), the same ground and reasoning as .move-project",
  },
  '.route-field-label': {
    under: ['var(--bg-sheet)'],
    why: 'the new-session sheet\'s routing row (routing spec, slice 4, Task 6) sits directly in .sheet-panel, same as .pool-note above. Its selector names no painted ancestor, so the auditor cannot recover that ground from CSS alone',
  },
  '.pool-new-label': {
    under: ['var(--bg-sheet)'],
    why: 'AccountPoolSheet\'s free-text field label (Task 9, account-pool-membership wave 1) sits directly in .sheet-panel, same as .pool-note/.route-field-label above. Its selector names no painted ancestor, so the auditor cannot recover that ground from CSS alone',
  },
  '.code-block-lang': {
    under: ['var(--well-bar-bg)'],
    why: "the language label is the copy affordance's sibling inside .code-block-bar (CodeBlock, lib/markdown.tsx) and takes --syn-comment on the same 5%-ink-over-well fill. It sets no background of its own and its selector names no ancestor, so no route could ground it — it was in the uncovered census next to a rule that was shipping at 3.03:1",
  },
  // ── the code palette on the well (T4a, D-6387) ──────────────────────────
  // Thirteen combined `.msg-assist .hljs-*, .well .hljs-*` rules and seven
  // `.well .ansi-*` rules. Every arm paints a --syn-* / --diff-* hue on
  // --bg-well, and the colour is read from the stylesheet, so retinting a rule
  // re-measures it. The ground is the DOM's: a fenced block's <pre> and the
  // .code-block wrapper both paint --bg-well (prose.css), and a tool box is a
  // <pre class="well"> (primitives/well.tsx). The same chat code block is
  // drawn by the Docs reader (its `.doc-body` carries the prose hook class, and
  // renders the same CodeBlock), so one registration covers both pages.
  '.msg-assist .hljs-comment, .msg-assist .hljs-quote, .well .hljs-comment, .well .hljs-quote': {
    under: ['var(--bg-well)'],
    why: "a highlighted token inside a code block or a tool box: its ground is the well (a fenced block's <pre> and .code-block, or a `.well` tool box), which no selector arm names, and the same in the chat transcript and the Docs reader",
  },
  '.msg-assist .hljs-keyword, .msg-assist .hljs-selector-tag, .msg-assist .hljs-section, .msg-assist .hljs-literal, .well .hljs-keyword, .well .hljs-selector-tag, .well .hljs-section, .well .hljs-literal': {
    under: ['var(--bg-well)'],
    why: "a highlighted token inside a code block or a tool box: its ground is the well (a fenced block's <pre> and .code-block, or a `.well` tool box), which no selector arm names, and the same in the chat transcript and the Docs reader",
  },
  '.msg-assist .hljs-string, .msg-assist .hljs-regexp, .well .hljs-string, .well .hljs-regexp': {
    under: ['var(--bg-well)'],
    why: "a highlighted token inside a code block or a tool box: its ground is the well (a fenced block's <pre> and .code-block, or a `.well` tool box), which no selector arm names, and the same in the chat transcript and the Docs reader",
  },
  '.msg-assist .hljs-number, .msg-assist .hljs-symbol, .msg-assist .hljs-bullet, .well .hljs-number, .well .hljs-symbol, .well .hljs-bullet': {
    under: ['var(--bg-well)'],
    why: "a highlighted token inside a code block or a tool box: its ground is the well (a fenced block's <pre> and .code-block, or a `.well` tool box), which no selector arm names, and the same in the chat transcript and the Docs reader",
  },
  '.msg-assist .hljs-title, .msg-assist .hljs-title.function_, .msg-assist .hljs-function .hljs-title, .well .hljs-title, .well .hljs-title.function_, .well .hljs-function .hljs-title': {
    under: ['var(--bg-well)'],
    why: "a highlighted token inside a code block or a tool box: its ground is the well (a fenced block's <pre> and .code-block, or a `.well` tool box), which no selector arm names, and the same in the chat transcript and the Docs reader",
  },
  '.msg-assist .hljs-type, .msg-assist .hljs-built_in, .msg-assist .hljs-title.class_, .msg-assist .hljs-class .hljs-title, .well .hljs-type, .well .hljs-built_in, .well .hljs-title.class_, .well .hljs-class .hljs-title': {
    under: ['var(--bg-well)'],
    why: "a highlighted token inside a code block or a tool box: its ground is the well (a fenced block's <pre> and .code-block, or a `.well` tool box), which no selector arm names, and the same in the chat transcript and the Docs reader",
  },
  '.msg-assist .hljs-attr, .msg-assist .hljs-attribute, .msg-assist .hljs-property, .msg-assist .hljs-variable, .msg-assist .hljs-template-variable, .msg-assist .hljs-selector-class, .msg-assist .hljs-selector-id, .well .hljs-attr, .well .hljs-attribute, .well .hljs-property, .well .hljs-variable, .well .hljs-template-variable, .well .hljs-selector-class, .well .hljs-selector-id': {
    under: ['var(--bg-well)'],
    why: "a highlighted token inside a code block or a tool box: its ground is the well (a fenced block's <pre> and .code-block, or a `.well` tool box), which no selector arm names, and the same in the chat transcript and the Docs reader",
  },
  '.msg-assist .hljs-tag, .well .hljs-tag': {
    under: ['var(--bg-well)'],
    why: "a highlighted token inside a code block or a tool box: its ground is the well (a fenced block's <pre> and .code-block, or a `.well` tool box), which no selector arm names, and the same in the chat transcript and the Docs reader",
  },
  '.msg-assist .hljs-tag .hljs-name, .msg-assist .hljs-name, .well .hljs-tag .hljs-name, .well .hljs-name': {
    under: ['var(--bg-well)'],
    why: "a highlighted token inside a code block or a tool box: its ground is the well (a fenced block's <pre> and .code-block, or a `.well` tool box), which no selector arm names, and the same in the chat transcript and the Docs reader",
  },
  '.msg-assist .hljs-meta, .well .hljs-meta': {
    under: ['var(--bg-well)'],
    why: "a highlighted token inside a code block or a tool box: its ground is the well (a fenced block's <pre> and .code-block, or a `.well` tool box), which no selector arm names, and the same in the chat transcript and the Docs reader",
  },
  '.msg-assist .hljs-deletion, .well .hljs-deletion': {
    under: ['var(--bg-well)'],
    why: "a highlighted token inside a code block or a tool box: its ground is the well (a fenced block's <pre> and .code-block, or a `.well` tool box), which no selector arm names, and the same in the chat transcript and the Docs reader",
  },
  '.msg-assist .hljs-addition, .well .hljs-addition': {
    under: ['var(--bg-well)'],
    why: "a highlighted token inside a code block or a tool box: its ground is the well (a fenced block's <pre> and .code-block, or a `.well` tool box), which no selector arm names, and the same in the chat transcript and the Docs reader",
  },
  '.msg-assist .hljs-link, .well .hljs-link': {
    under: ['var(--bg-well)'],
    why: "a highlighted token inside a code block or a tool box: its ground is the well (a fenced block's <pre> and .code-block, or a `.well` tool box), which no selector arm names, and the same in the chat transcript and the Docs reader",
  },
  '.well .ansi-red': {
    under: ['var(--bg-well)'],
    why: "an ANSI hue span inside a tool box's <pre class=\"well\">: the span paints a code-palette token on the well, the selector's `.well` arm names the ancestor but the well's own background is a utility class no stylesheet rule paints",
  },
  '.well .ansi-green': {
    under: ['var(--bg-well)'],
    why: "an ANSI hue span inside a tool box's <pre class=\"well\">: the span paints a code-palette token on the well, the selector's `.well` arm names the ancestor but the well's own background is a utility class no stylesheet rule paints",
  },
  '.well .ansi-yellow': {
    under: ['var(--bg-well)'],
    why: "an ANSI hue span inside a tool box's <pre class=\"well\">: the span paints a code-palette token on the well, the selector's `.well` arm names the ancestor but the well's own background is a utility class no stylesheet rule paints",
  },
  '.well .ansi-blue': {
    under: ['var(--bg-well)'],
    why: "an ANSI hue span inside a tool box's <pre class=\"well\">: the span paints a code-palette token on the well, the selector's `.well` arm names the ancestor but the well's own background is a utility class no stylesheet rule paints",
  },
  '.well .ansi-magenta': {
    under: ['var(--bg-well)'],
    why: "an ANSI hue span inside a tool box's <pre class=\"well\">: the span paints a code-palette token on the well, the selector's `.well` arm names the ancestor but the well's own background is a utility class no stylesheet rule paints",
  },
  '.well .ansi-cyan': {
    under: ['var(--bg-well)'],
    why: "an ANSI hue span inside a tool box's <pre class=\"well\">: the span paints a code-palette token on the well, the selector's `.well` arm names the ancestor but the well's own background is a utility class no stylesheet rule paints",
  },
  '.well .ansi-muted': {
    under: ['var(--bg-well)'],
    why: "an ANSI hue span inside a tool box's <pre class=\"well\">: the span paints a code-palette token on the well, the selector's `.well` arm names the ancestor but the well's own background is a utility class no stylesheet rule paints",
  },
  // The word `failed` on an errored tool call's row (T4a, D-6387). The row sits in .toolcard, which paints
  // --bg-surface, the same card ground .exit-badge is registered against; the selector names no painted ancestor.
  '.tool-fail': {
    under: ['var(--bg-surface)'],
    why: "the failed word on a tool card's header row takes --status-dead-text; the card (.toolcard, tool-card.css) paints background: var(--bg-surface) and .tool-fail's selector names no painted ancestor, so no route could ground it. The same ground and the same ink as the gate's `dead-text / surface` pair, and as .exit-badge's entry",
  },
  '.term-histbar-word': {
    under: ['color-mix(in srgb, var(--bg-well) 88%, var(--ink-on-well))'],
    why: "the history bar's legend — `reading history…`, and the sentence a failed read says — sits inside .term-histbar (TerminalDrawer.tsx), whose own background is the well lifted 12% toward the ink. It sets no background of its own and its selector names no ancestor, so no route could ground it; the same shape as .code-block-lang on .code-block-bar. Naming --bg-well instead would flatter the ratio by measuring pixels that are not behind it",
  },
  '.compaction-raw': {
    under: ['var(--bg-surface)'],
    why: "the raw body of a `system` compaction card is rendered as `<pre class=\"compaction-body compaction-raw\">` INSIDE the card (FoldedCard, MessageBubble.tsx), and .compaction-body paints nothing — the ground is .compaction's own `background: var(--bg-surface)` (chat.css:1223), the same ground .compaction-head is registered against in GROUNDS. Its selector names no painted ancestor, so the auditor cannot recover that ground from CSS alone",
  },
  '.task-card-glyph': {
    under: ['var(--bg-surface)'],
    why: "the clock glyph sits in .task-card-head inside <article class=\"task-card\"> (TaskCard.tsx:39-40), which paints `background: var(--bg-surface)` (task-card.css) — the same ground .task-card-toggle is registered against. Its selector names no painted ancestor, so the auditor cannot recover that ground from CSS alone",
  },
  '.task-card-status': {
    under: ['var(--bg-surface)'],
    why: "the status chip is the last cell of .task-card-head inside <article class=\"task-card\"> (TaskCard.tsx:46); its own `border` is the whole fill it has, so the pixels behind its ink are the card's `background: var(--bg-surface)` (task-card.css)",
  },
  '.task-card-status--ok': {
    under: ['var(--bg-surface)'],
    why: "the done tone of that same chip (TaskCard.tsx:29, applied beside .task-card-status), on the same task-card ground (chat.css:1286). It overrides `color` DIRECTLY, so it is measured in its own right rather than inheriting the base chip's measurement",
  },
  '.task-card-status--bad': {
    under: ['var(--bg-surface)'],
    why: "the failed tone of that same chip (TaskCard.tsx:30), on the same task-card ground (chat.css:1286). It overrides `color` DIRECTLY, so it is measured in its own right rather than inheriting the base chip's measurement",
  },
  '.task-card-field dt': {
    under: ['var(--bg-surface)'],
    why: "the field NAME of a task card's definition list: <dt> inside .task-card-field inside .task-card-fields inside <article class=\"task-card\"> (TaskCard.tsx:63-67). Neither list level paints anything, so the ground is the card's `background: var(--bg-surface)` (task-card.css)",
  },
  '.task-card-field dd': {
    under: ['var(--bg-surface)'],
    why: "the field VALUE beside that name (TaskCard.tsx:68), on the same task-card ground (chat.css:1286). It scrolls inside its own box but paints no background of its own, so the card is still what is behind the ink",
  },
  '.proj-archived-body .sess-line:not(.sess-line--active) .sess-label': {
    under: ['var(--bg-surface)'],
    why: 'the past-tense signal for an archived row is an ink STEP on the label, not element opacity (see the note above the rule). Its ground is the project card. :not(.sess-line--active) is load-bearing — the selected row inverts to background: var(--ink-primary), where --ink-secondary reads 1.81 dark / 2.24 light',
  },
  '.sess-repo': {
    under: ['var(--bg-surface)'],
    why: "the repo slug composed into .sess-open's accessible name (Task 6, board-placement wave 2), same ink-tertiary register as .sess-held next door — both sit directly on the project card's own ground. Its selector names no ancestor, so no route could ground it. The SELECTED row is answered by the achromatic group (--edge-strong), pinned separately in fleet-css.test.ts",
  },
  '.sess-role': {
    under: ['var(--bg-surface)'],
    why: "D-5301's coordinator badge, composed into .sess-open's accessible name after .sess-repo and in its register (ink-tertiary on the project card's own ground). Its selector names no ancestor, so no route could ground it; without this entry it would join the uncovered census, which new rules may not do. The SELECTED row is answered by the achromatic group (--edge-strong), pinned separately in fleet-css.test.ts",
  },
  '.sess-child': {
    under: ['var(--bg-surface)'],
    why: "child-reclamation wave 5's child-of-run label is a .sess-meta cell on an unselected .sess-line, whose ground is the project card, in the same ink-tertiary register as .sess-held next door. Its selector names no ancestor, so no route could ground it; without this entry it would join the uncovered census, which new rules may not do. The SELECTED row is answered by the achromatic group (--edge-strong), pinned separately in fleet-css.test.ts",
  },
  '.sess-body > .sess-meta:not(.sess-meta--context) > .sess-state:not(:last-child)::after': {
    under: ['var(--bg-surface)'],
    why: "desktop polish wave 227's state-word middot: on the session row's status line the separator is the state word's own ::after (so a state word that drops whole takes its middot with it), in the ink-tertiary register of the .sess-meta middot it replaces there. It is a .sess-meta cell's pseudo-element on an unselected .sess-line, whose ground is the project card; its selector names no painted ancestor, so no route could ground it, and without this entry it would join the uncovered census, which new rules may not do. The SELECTED row is answered by the achromatic group (--edge-strong), pinned separately in fleet-css.test.ts",
  },
  '.sess-restart': {
    under: ['var(--bg-surface)'],
    why: "D-5237's restart cell (\"restarted · out of memory · 3m ago\") is a .sess-meta cell on an unselected .sess-line, whose ground is the project card, in the same ink-tertiary register as .sess-held next door. Its selector names no ancestor, so no route could ground it; without this entry it would join the uncovered census, which new rules may not do. The SELECTED row is answered by the achromatic group (--edge-strong), pinned separately in fleet-css.test.ts",
  },
  '.sess-spawn': {
    under: ['var(--bg-surface)'],
    why: 'the spawn chip is a .sess-meta cell on an unselected .sess-line, whose ground is the project card. Its selector names no ancestor, so no route could ground it — without this entry it joins .sess-held/.sess-lifecycle in the uncovered census, which is exactly where the last unmeasured meta cell was shipping below AA. The SELECTED row is answered by the achromatic group (--edge-strong), pinned separately in fleet-css.test.ts',
  },
  '.sess-stranded': {
    under: ['var(--bg-surface)'],
    why: 'the stranded chip is a .sess-meta cell on an unselected .sess-line, whose ground is the project card. Its selector names no ancestor, so the auditor cannot recover that ground from CSS alone. The SELECTED row does not use this registered attention ink: .sess-line--active answers it through the achromatic group with --edge-strong, pinned separately in fleet-css.test.ts',
  },
  '.sess-state--coordinator': {
    under: ['var(--bg-surface)'],
    why: 'D-5296: the quiet "with coordinator" state word is the first .sess-meta cell on an unselected .sess-line, whose ground is the project card. Its selector names no ancestor, so the auditor cannot recover that ground from CSS alone. The SELECTED row is answered by the achromatic group (.sess-line--active .sess-state, --edge-strong), pinned separately in fleet-css.test.ts',
  },
  '.sess-state--asleep': {
    under: ['var(--bg-surface)'],
    why: 'D-5242: a hibernated row\'s state word (`hibernated · 6h`) is the first .sess-meta cell on an unselected .sess-line, whose ground is the project card, in exited\'s quiet secondary ink. Its selector names no ancestor, so the auditor cannot recover that ground from CSS alone. The SELECTED row is answered by the achromatic group (.sess-line--active .sess-state, --edge-strong), pinned separately in fleet-css.test.ts',
  },
  '.sess-offpool': {
    under: ['var(--bg-surface)'],
    why: 'the visible off-pool cue is a .sess-meta cell on an unselected .sess-line, whose ground is the project card. Its selector names no ancestor, so the auditor cannot recover that ground from CSS alone. The SELECTED row is answered by the achromatic group with --edge-strong, pinned separately in fleet-css.test.ts',
  },
  '.sheet-panel .proj-ready': {
    under: ['var(--bg-sheet)'],
    why: "the program-ready badge (F3) on a project row inside the start-a-program sheet. Its selector DOES name an ancestor — .sheet-panel — and naming a painter is still not enough: the descendant route grounds a rule only against a SELF-GROUNDED host, one setting a colour AND a ground, and .sheet-panel sets a background with no colour of its own. Same stylesheet or not is irrelevant (chat.css .chat has uncovered descendants in its own file). So all three rules were measured at nothing. Confirmed by running audit() before this entry existed, which is the only reason it is here rather than in the uncovered census looking scoped-and-safe",
  },
  ".sheet-panel .proj-ready[data-verdict='ready']": {
    under: ['var(--bg-sheet)'],
    why: 'the green arm of the same badge. Registered separately for the reason the .auth-block-sub entry states: grounding only the base rule would leave HALF the badge measured, and the report would then LOOK covered while the two rules that actually carry colour went unmeasured. The SELECTED row (.proj-row--selected, background: var(--accent-tint)) is a different ground and is not claimed here',
  },
  ".sheet-panel .proj-ready[data-verdict='blocked']": {
    under: ['var(--bg-sheet)'],
    why: 'the red arm of the same badge, same reasoning as the ready arm above. --status-dead-text is the ink the board already uses for a proven-bad state',
  },
  '.sheet-panel .proj-ready-why': {
    under: ['var(--bg-sheet)'],
    why: 'the badge\'s reason line, same ground and same reason as the three .proj-ready entries above. Added WITH the rule rather than after it: the first draft of the reason line shipped uncovered, which is precisely the defect those three entries exist to record',
  },
  '.auth-block-title': {
    under: ['var(--bg-surface)'],
    why: 'the heading of the .auth-block card two rules up in the same stylesheet, which sets background: var(--bg-surface). Its selector names no ancestor, so no route could ground it — and fleet.css claimed in a comment that "every child\'s ink pair is already vetted" against that ground while nothing measured it. Same shape as .sess-spawn below',
  },
  '.auth-block-sub': {
    under: ['var(--bg-surface)'],
    why: 'the "Passkeys" eyebrow inside the same .auth-block card, one ink step down (--ink-tertiary). Grounding only the title would leave HALF the card measured, which is worse than neither: the report then LOOKS like the block is covered (the trap spelled out on the .sess-spawn variant entry below)',
  },
  ".sess-spawn[data-spawn='expired'], .sess-spawn[data-spawn='unrecognised'], .sess-spawn[data-spawn='narrow-widened']": {
    under: ['var(--bg-surface)'],
    why: 'the two "we do not know" verdicts, and a narrow spawn whose pane is measured wide again (`was narrow`), drop to --ink-tertiary, and an attribute variant recovers no ground from its selector any more than the base rule does — so grounding only the base would leave HALF a new cell measured. Same project-card ground, same unselected row; the selected row is again the achromatic group, which carries the [data-spawn] member for exactly this rule',
  },
  '.proj-crossing, .proj-abroad-line': {
    under: ['var(--bg-surface)'],
    why: "the rule-3 orphan's programme note (F4, cross-repo wave 2) and the home card's sentence about a wave running in another repo, now ONE rule: the same six declarations on the same ground, in the same card's quietest register (.proj-nest-bracket and .proj-pending-program use it too). Neither sets a background of its own and neither selector names an ancestor, so no route could ground either. The crossing's indent is its own one-line rule and sets no colour",
  },
  '.proj-crossing-glyph': {
    under: ['var(--bg-surface)'],
    why: 'the same marker\'s glyph. Registered separately for the reason the .auth-block-sub entry states: grounding only the base rule would leave the glyph half of the marker unmeasured while the report looked complete',
  },
  '.proj-abroad-glyph': {
    under: ['var(--bg-surface)'],
    why: "the abroad line's glyph, same ground and same reason as .proj-crossing-glyph above",
  },
  '.proj-elsewhere-line': {
    under: ['var(--bg-surface)'],
    why: "the emptied card's own sentence about where its work went (spec §6, board-placement wave 2), same ground and register as .proj-abroad-line above — both sit directly on .proj-card-body's ground. Its selector names no ancestor, so no route could ground it",
  },
  // ── delegated work and its worktrees on a project card (delegation broker wave 4, PR2) ──────────────────────
  '.proj-pending, .proj-work': {
    under: ['var(--bg-surface)'],
    why: "the pending spawn's row and the delegation entry's line (the session header's entry list and its worktrees; the fleet list draws none since D-8782): one rule, the same inert line, on the card ground. Neither is ever a selected row, and the selector names no ancestor, so no route could ground it. Registered when the second selector joined the rule (`.proj-pending` alone had been a grandfathered blind spot)",
  },
  '.proj-work-parts > *:not(:first-child)::before': {
    under: ['var(--bg-surface)'],
    why: "the middot between the cells of a .proj-work line, the .proj-pending-meta separator's twin on the same card ground. Registered separately for the reason the .auth-block-sub entry states",
  },
  '.proj-work-chip': {
    under: ['var(--bg-surface)'],
    why: "the inferred chip and the creating Bash call's chip on a raw worktree's line (D-6999), words in a currentColor frame like .sess-workson, on the same card ground; it paints no background of its own",
  },
  '.proj-work-controls': {
    under: ['var(--bg-surface)'],
    why: "a worktree line's controls and the sentence a refused or unread act leaves (delegation broker wave 5, PR10), inside the same .proj-work line on the same card ground; it paints no background of its own, and its buttons are the design system's, which carry their own pairs. The selector names no ancestor, so no route could ground it",
  },
  '.proj-released-toggle, .proj-archived-toggle, .proj-children-toggle, .proj-group-toggle': {
    under: ['var(--bg-surface)'],
    why: "the card's fold toggles (workspace lifecycle spec §5.1), and since D-6088 the coordinator's folded-workers line, which sits in .proj-card-body on the same card ground; rekeyed when that selector joined the rule. Siblings of .proj-card-body inside the card, on the card's own ground. Rekeyed again when the delegation broker's two group headers (wave 4) joined it: the same disclosure, on the same ground. ONE rule since both became <BareRow>: they had declared the same seven declarations as each other as well as the six the component carries, and this key moved with them — a rule key is `<basename> <selector>`, so merging two selectors rekeys, which the gate said out loud rather than passing quietly. Neither sets a background of its own and the selector names no ancestor, so no route could ground it",
  },
  '.fleet-no-sessions-toggle': {
    under: ['var(--bg-page)'],
    why: "the toggle of the section of projects with no sessions (desktop polish wave 206), a row of .fleet-list after the last card. .fleet-list and .fleet-no-sessions paint no background of their own, and both skins place the list on the page: Refined's fleet column and Instrument's .ins-table paint nothing, so the ground is body's --bg-page. The selector names no ancestor, so no route could ground it",
  },
  '.proj-released-heading, .proj-released-note': {
    under: ['var(--bg-surface)'],
    why: "the Released fold's programme headings and its children note, inside .proj-released-body on the same card ground as the toggle above, same register. A grouped selector names no painted ancestor, so it needs its own registration",
  },
  // ── /archive on the page scaffold (D-5102) ───────────────────────────────
  // The rows are <BareRow>s inside the archive's <Section>, whose card paints
  // `bg-surface` (SECTION_CARD, @overlord/ui primitives/section.tsx). They were in
  // the uncovered census while the screen was an unpainted grid on the page;
  // the card gives them one ground, so they are measured now.
  '.archive-row': {
    under: ['var(--bg-surface)'],
    why: "an archived workspace's row, a <BareRow> inside ArchiveScreen's <Section>, whose card paints var(--bg-surface) (SECTION_CARD in @overlord/ui's section.tsx: utilities, so no CSS selector names it). Its selector names no painted ancestor, so no route could ground it (D-5102)",
  },
  '.archive-project': {
    under: ['var(--bg-surface)'],
    why: "the row's project cell, inside .archive-row on the same Section card ground (D-5102)",
  },
  // ── /archive's "Work no session owns" section (desktop polish H4, D-8828) ─
  // Its rows and subheads sit inside ArchiveUnownedWork's <Section> (the page's own card, --bg-surface by SECTION_CARD), so every
  // ink is measured on that ground. None of these selectors names a painted ancestor, so no route could ground them.
  '.archive-unowned-sub': {
    under: ['var(--bg-surface)'],
    why: "the section's subhead band (`No single owner`, `Neither session listed`), inside ArchiveUnownedWork's <Section>, whose card paints var(--bg-surface) (SECTION_CARD in @overlord/ui's section.tsx: utilities, so no CSS selector names it)",
  },
  '.archive-unowned-row': {
    under: ['var(--bg-surface)'],
    why: "an unowned tree's or a worktree's row, inside ArchiveUnownedWork's <Section> card on var(--bg-surface); it paints no ground of its own",
  },
  '.archive-unowned-meta': {
    under: ['var(--bg-surface)'],
    why: "a row's second line (the verdict and the age, or the disposition), inside .archive-unowned-row on the Section card's var(--bg-surface); the tertiary ink is .archive-size's, on the same ground",
  },
  '.archive-unowned-count': {
    under: ['var(--bg-page)', 'var(--bg-surface)'],
    why: "a count, or the presence sentence, beside the section's title or a subhead. The title sits in the Section's head, above its card on the page's var(--bg-page); a subhead sits inside the card on var(--bg-surface). The tertiary ink is the one the Section's own scope line (SECTION_SCOPE) draws on the page ground",
  },
  '.fleet-archived-row, .fleet-runs-row': {
    under: ['var(--bg-page)', 'var(--bg-surface)'],
    why: "the fleet's two quiet footers, each a <BareRow> in FleetScreen's own <main class=\"fleet\">: the runs door (inside .fleet-runs-line, which paints nothing) and the archived total (the Add project door that was a third moved to the list's head as a Button, add-project spec 2026-11-04 §2 as redrawn). .fleet paints no background, so the ground is .shell-nav's: --bg-surface in Refined's desktop sidebar (the build line's corrected ground, below), --bg-page in Instrument's frame (instrument.css .ins-frame .shell-nav) and on a phone, where .shell-nav paints nothing and body's --bg-page shows. Its selectors name no painted ancestor, so no route could ground it. Measured when a third door joined, rather than the grandfathered key growing a member",
  },
  '.archive-size': {
    under: ['var(--bg-surface)'],
    why: "the row's measured size, inside .archive-row on the same Section card ground; the tertiary ink is the one the fleet footer's .fleet-archived-row shows on the desktop sidebar's --bg-surface (D-5102)",
  },
  '.mail-chip': {
    under: ['var(--bg-page)'],
    why: "the OFF state of the programme filter chip (F4, cross-repo wave 2). it sits in PageScaffold's body (D-5102), which sets no background of its own, so its real ground is body's --bg-page (styles/base.css). Its selector names no ancestor, so no route could ground it",
  },
  ".mail-chip[data-on]": {
    under: ['var(--bg-page)'],
    why: 'the ON state of the same chip, same ground. Registered separately for the reason the .auth-block-sub entry states: grounding only the base rule would leave the pressed state — the one a reader taps to confirm — unmeasured',
  },
  '.rf-label': {
    under: ['var(--bg-page)'],
    why: "the run board's search (RunFind, D-8072) sits in PageScaffold's body, which sets no background of its own (the box itself paints --bg-page), so its real ground is body's --bg-page (styles/base.css), the .mail-chip reasoning; the selector names no painted ancestor, so no route could ground it",
  },
  '.rf-head': {
    under: ['var(--bg-page)'],
    why: "the run board's search (RunFind, D-8072) sits in PageScaffold's body, which sets no background of its own (the box itself paints --bg-page), so its real ground is body's --bg-page (styles/base.css), the .mail-chip reasoning; the selector names no painted ancestor, so no route could ground it",
  },
  '.rf-link': {
    under: ['var(--bg-page)'],
    why: "the run board's search (RunFind, D-8072) sits in PageScaffold's body, which sets no background of its own (the box itself paints --bg-page), so its real ground is body's --bg-page (styles/base.css), the .mail-chip reasoning; the selector names no painted ancestor, so no route could ground it",
  },
  '.rf-state, .rf-line': {
    under: ['var(--bg-page)'],
    why: "the run board's search (RunFind, D-8072) sits in PageScaffold's body, which sets no background of its own (the box itself paints --bg-page), so its real ground is body's --bg-page (styles/base.css), the .mail-chip reasoning; the selector names no painted ancestor, so no route could ground it",
  },
  '.rd-note': {
    under: ['var(--bg-page)'],
    why: "the run page's text (RunDetailScreen, D-8072) sits in PageScaffold's body, which sets no background of its own, so its real ground is body's --bg-page (styles/base.css), the .mail-chip reasoning; the selector names no painted ancestor, so no route could ground it",
  },
  '.rd-head': {
    under: ['var(--bg-page)'],
    why: "the run page's text (RunDetailScreen, D-8072) sits in PageScaffold's body, which sets no background of its own, so its real ground is body's --bg-page (styles/base.css), the .mail-chip reasoning; the selector names no painted ancestor, so no route could ground it",
  },
  '.rd-kind-word': {
    under: ['var(--bg-page)'],
    why: "the run page's text (RunDetailScreen, D-8072) sits in PageScaffold's body, which sets no background of its own, so its real ground is body's --bg-page (styles/base.css), the .mail-chip reasoning; the selector names no painted ancestor, so no route could ground it",
  },
  '.rd-line, .rd-chips, .rd-warn': {
    under: ['var(--bg-page)'],
    why: "the run page's text (RunDetailScreen, D-8072) sits in PageScaffold's body, which sets no background of its own, so its real ground is body's --bg-page (styles/base.css), the .mail-chip reasoning; the selector names no painted ancestor, so no route could ground it",
  },
  '.rd-dispatch, .rd-reclaim-line, .rd-close': {
    under: ['var(--bg-page)'],
    why: "the run page's text (RunDetailScreen, D-8072) sits in PageScaffold's body, which sets no background of its own, so its real ground is body's --bg-page (styles/base.css), the .mail-chip reasoning; the selector names no painted ancestor, so no route could ground it",
  },
  '.rd-fact dt': {
    under: ['var(--bg-page)'],
    why: "the run page's text (RunDetailScreen, D-8072) sits in PageScaffold's body, which sets no background of its own, so its real ground is body's --bg-page (styles/base.css), the .mail-chip reasoning; the selector names no painted ancestor, so no route could ground it",
  },
  '.rd-trail-time, .rd-trail-by, .rd-trail-older': {
    under: ['var(--bg-page)'],
    why: "the run page's trail (RunTrail, D-8072) sits in PageScaffold's body, which sets no background of its own, so its real ground is body's --bg-page (styles/base.css), the .mail-chip reasoning; the selector names no painted ancestor, so no route could ground it",
  },
  '.rd-fact dd': {
    under: ['var(--bg-page)'],
    why: "the run page's text (RunDetailScreen, D-8072) sits in PageScaffold's body, which sets no background of its own, so its real ground is body's --bg-page (styles/base.css), the .mail-chip reasoning; the selector names no painted ancestor, so no route could ground it",
  },
  '.mail-group-head': {
    under: ['var(--bg-page)'],
    why: "the programme header above each grouped list, same ground as the chip row above it — the mail screen's own body background",
  },
  '.sheet-copy-notice': {
    under: ['var(--bg-sheet)'],
    why: "item 3 (I1, wave-1 fix round A)'s \"nothing enforces this account pool tag yet\" disclosure, rendered inside AccountPoolSheet's <Sheet>, whose .sheet-panel paints background: var(--bg-sheet) at primitives.css:141. This selector names no painted ancestor, so the auditor cannot recover that ground from CSS alone — same shape as chat.css's .opt-inert on the identical .sheet-panel ground.",
  },
  '.pool-epoch-lag': {
    under: ['var(--bg-page)'],
    why: "the account-pool epoch/observed staleness indicator (Task 9, account-pool-membership wave 1) sits in .fleet-head-right on the fleet screen's header. .fleet, .fleet-head and .fleet-head-right all paint no background of their own, so the real ground is body's --bg-page (styles/base.css:111) — same reasoning and same ground as .mail-chip/.mail-group-head above, which sit on the sibling .mail-screen's unpainted body. Its selector names no ancestor, so no route could ground it. Review round 1, C2: this was first added to GRANDFATHERED_UNCOVERED on the mistaken claim that nothing at this header level paints a background — INHERITED_GROUNDS already grounds three OTHER rules in this exact file against --bg-page for exactly this reason, and --ink-tertiary over --bg-page measures 6.23 dark / 5.25 light, clearing the 4.5 floor in both themes.",
  },
  '.dlg-later:disabled': {
    under: ['var(--bg-sheet)', 'var(--bg-surface)'],
    why: "D-6325 (the-ask-holds-through-a-reconnect): Deny's disabled look while the reconnect gap holds the ask, tertiary ink as the own-words Send and the tab chips take. It sits in .dlg-actions inside the ask sheet's <Sheet>, whose panel paints background: var(--bg-sheet) (its bg-sheet utility, ui/src/primitives/sheet.tsx#Sheet); the rule paints no ground and its selector names no painted ancestor. Registered rather than grandfathered: the ground is recoverable by reading the component. D-6326: at the desk the same row sits in the inline ask card, `.ask-inline` (chat.css), which paints background: var(--bg-surface), so both grounds are measured.",
  },
  '.opt-inert': {
    under: ['var(--bg-sheet)'],
    why: "routing slice 6, Task 4: the model/effort picker's 'inert on this lane' marker, rendered inside <Sheet>'s .sheet-panel (Sheet.tsx:59), which paints background: var(--bg-sheet) (primitives.css:141) with no colour of its own. Its selector names no painted ancestor, so the auditor cannot recover that ground from CSS alone — same shape as fleet.css's .pool-note/.route-field-label on the same .sheet-panel ground. Registered rather than left in the uncovered census: the ground is recoverable by reading the component, so calling it unmeasurable would be false.",
  },
  '.opt-degraded': {
    under: ['var(--bg-sheet)'],
    why: "routing slice 6, whole-branch review M1: the model picker's 'serving <class> (share ceiling)' note, rendered in the same .opt row as .opt-inert above and therefore on the same .sheet-panel ground. Registered for the same reason and by the same argument: its selector names no painted ancestor, so the auditor cannot recover the ground from CSS alone, but a reader of PickSheet.tsx can — leaving it in the uncovered census would call a knowable ground unmeasurable.",
  },
  // ── prose list markers (@overlord/ui prose.css) ─────────────────────────────
  '.msg-assist li::marker': {
    under: ['var(--bg-page)'],
    why: "the bullet and the ordered list's NUMBER, which is text, in --ink-tertiary. It sat in the uncovered census while the preflight's `list-style: none` kept every prose marker from painting; prose.css now restores them, so the pair is real and is measured. .msg-assist paints nothing (the .msg-plain-note reasoning), so .chat's --bg-page is behind it — and in the Docs reader, .doc-body.msg-assist on .docs-screen, the same --bg-page. A list inside a callout sits on that callout's tint instead, and has a rule of its own for it — `.msg-assist .callout li::marker`, --ink-secondary — which needs no entry here: its selector names `.msg-assist .callout`, so the descendant route measures it on each of the five tints the stylesheet binds",
  },
  // ── chat colour (chat reading Task C, D-8061; @overlord/ui prose.css) ───────
  // The lead-ins and the action list's markers set an ink and paint no ground.
  // The four status labels need no entry: each paints a solid tint of its own,
  // so the self-grounded route measures it.
  ".msg-assist:not(.doc-body):not(.compaction-body) strong[data-lead='action']:not(.task-list-item:has(> input:checked, > p:first-child > input:checked) *)": {
    under: ['var(--bg-page)'],
    why: "an action lead-in (\"What to do:\") in --status-attention-text. .msg-assist has no fill of its own (as the .msg-assist thead th entry says), so .chat's --bg-page is behind it. remarkChatMarks marks a lead-in at the top level only, a root paragraph or the first paragraph of an item of a root list, never inside a callout or a quote, whose tinted or surface ground this entry would not describe. The scope keeps the Docs reader and an opened recap out, and the :not() a checked task item's lead-in, which keeps the prose's bold ink",
  },
  ".msg-assist:not(.doc-body):not(.compaction-body) strong[data-lead='info']:not(.task-list-item:has(> input:checked, > p:first-child > input:checked) *)": {
    under: ['var(--bg-page)'],
    why: "any other lead-in (\"Why I can't do it.\") in --acct-blue, the NOTE callout's hue. .msg-assist has no fill of its own (as the .msg-assist thead th entry says), so .chat's --bg-page is behind it. remarkChatMarks marks a lead-in at the top level only, never inside a callout or a quote. The scope keeps the Docs reader and an opened recap out, and the :not() a checked task item's lead-in, which keeps the prose's bold ink",
  },
  ".msg-assist:not(.doc-body):not(.compaction-body) :is(ul, ol)[data-after-lead='action'] > li::marker": {
    under: ['var(--bg-page)'],
    why: "the bullet or NUMBER, which is text, of a list straight after an action lead-in, in --status-attention-text. .msg-assist has no fill of its own (as the .msg-assist thead th entry says), so .chat's --bg-page is behind it: the .msg-assist li::marker entry's ground. remarkChatMarks flags a root-level list only, after a root-level paragraph, never one inside a callout or a quote",
  },
  // ── native Docs reader W4, Task 6: chat's plain-text note ─────────────
  '.msg-plain-note': {
    under: ['var(--bg-page)'],
    why: "the one-line note under a chat message shown as plain text (lib/markdown.tsx's MsgPlain, a <p> after the <pre className=\"msg-plain\">). It is a child of .msg-assist, which paints no background, inside .chat, which paints --bg-page (chat.css's .chat rule), so --bg-page is behind it: the .settings-back reasoning. Its selector names no painted ancestor, so no route could ground it. An opened compaction recap puts the same note on .compaction's --bg-surface, where --ink-secondary measures higher still (tokens.css: 8.67:1 dark, 7.41:1 light); the auditor takes one ground per rule",
  },
  // ── desktop polish wave 175: older messages at the chat's top ─────────
  '.older-edge-say': {
    under: ['var(--bg-page)'],
    why: "the chat's top while older messages are offered (desktop polish wave 175, @overlord/ui older-edge.tsx), drawn as the virtual list's header or above ChatListInner's rows: it sets an ink and paints no ground of its own, and neither do .older-edge or the list's scroller; it sits in .chat, which paints --bg-page (chat.css's .chat rule), so --bg-page is behind it: the .msg-plain-note reasoning. Its selector names no painted ancestor, so no route could ground it",
  },
  '.older-gap': {
    under: ['var(--bg-page)'],
    why: "the marker where an older page left records out (desktop polish wave 175, @overlord/ui older-edge.tsx, drawn by ChatList for a gap row): it sets an ink and a dashed border and paints no ground of its own, and neither does the list's .chat-item; it sits in .chat, which paints --bg-page (chat.css's .chat rule), so --bg-page is behind it: the .msg-plain-note reasoning. Its selector names no painted ancestor, so no route could ground it",
  },
  // ── desktop polish wave 168: the tool-activity row ────────────────────
  '.tool-activity-row': {
    under: ['var(--bg-page)'],
    why: "the row, a button with no background: its default ink. chat's tool-activity row (desktop polish wave 168, ToolActivityRow.tsx): it sets an ink and paints no ground of its own, and neither do .tool-activity or the list's .chat-item; it sits in .chat, which paints --bg-page (chat.css's .chat rule), so --bg-page is behind it: the .msg-plain-note reasoning. Its selector names no painted ancestor, so no route could ground it",
  },
  '.tool-activity-title': {
    under: ['var(--bg-page)'],
    why: "the title, 'Tool activity'. chat's tool-activity row (desktop polish wave 168, ToolActivityRow.tsx): it sets an ink and paints no ground of its own, and neither do .tool-activity or the list's .chat-item; it sits in .chat, which paints --bg-page (chat.css's .chat rule), so --bg-page is behind it: the .msg-plain-note reasoning. Its selector names no painted ancestor, so no route could ground it",
  },
  '.tool-activity-sep': {
    under: ['var(--bg-page)'],
    why: "the separator dot between the row's words. chat's tool-activity row (desktop polish wave 168, ToolActivityRow.tsx): it sets an ink and paints no ground of its own, and neither do .tool-activity or the list's .chat-item; it sits in .chat, which paints --bg-page (chat.css's .chat rule), so --bg-page is behind it: the .msg-plain-note reasoning. Its selector names no painted ancestor, so no route could ground it",
  },
  '.tool-activity-state': {
    under: ['var(--bg-page)'],
    why: "the running state, in the busy status ink. chat's tool-activity row (desktop polish wave 168, ToolActivityRow.tsx): it sets an ink and paints no ground of its own, and neither do .tool-activity or the list's .chat-item; it sits in .chat, which paints --bg-page (chat.css's .chat rule), so --bg-page is behind it: the .msg-plain-note reasoning. Its selector names no painted ancestor, so no route could ground it",
  },
  '.tool-activity-latest': {
    under: ['var(--bg-page)'],
    why: "the newest call's one-line summary. chat's tool-activity row (desktop polish wave 168, ToolActivityRow.tsx): it sets an ink and paints no ground of its own, and neither do .tool-activity or the list's .chat-item; it sits in .chat, which paints --bg-page (chat.css's .chat rule), so --bg-page is behind it: the .msg-plain-note reasoning. Its selector names no painted ancestor, so no route could ground it",
  },
  '.tool-activity-wait': {
    under: ['var(--bg-page)'],
    why: "the wait line of the current turn's newest row, in the attention status ink, beside its control. chat's tool-activity row (desktop polish wave 168, ToolActivityRow.tsx): it sets an ink and paints no ground of its own, and neither do .tool-activity or the list's .chat-item; it sits in .chat, which paints --bg-page (chat.css's .chat rule), so --bg-page is behind it: the .msg-plain-note reasoning. Its selector names no painted ancestor, so no route could ground it",
  },
  '.tool-activity-answer': {
    under: ['var(--bg-page)'],
    why: "the wait line's control, a bordered button with no background. chat's tool-activity row (desktop polish wave 168, ToolActivityRow.tsx): it sets an ink and paints no ground of its own, and neither do .tool-activity or the list's .chat-item; it sits in .chat, which paints --bg-page (chat.css's .chat rule), so --bg-page is behind it: the .msg-plain-note reasoning. Its selector names no painted ancestor, so no route could ground it",
  },
  '.build-line': {
    under: ['var(--bg-surface)'],
    why: "release/rollout Task 7, corrected fix round 1 (F15): the foot-of-screen build stamp is rendered as the last child of FleetScreen's own <main class=\"fleet\"> (FleetScreen.tsx), and .fleet (fleet.css:10) sets only sizing/padding — no background of its own. But FleetScreen is always mounted inside app.tsx's <aside className=\"shell-nav\">, and at the desktop breakpoint (min-width: 900px) .shell-nav DOES paint one, --bg-surface (styles/shell.css:131-155) — an ancestor the old claim ('no ancestor … paints a background') denied existed. Registered against that ground because it is the one an ancestor actually paints; at the mobile breakpoint .shell-nav sets no background of its own and falls through to the app shell's --bg-page instead, separately re-measured safe (6.23:1 dark / 5.25:1 light for --ink-tertiary on it — corrected fix round 2, review of d5aefc4a item 8: this entry previously misquoted --status-attention-text's 10.89/5.45 pair here instead of --ink-tertiary's own, both clearing the 4.5 floor) rather than registered, since the auditor takes one ground per rule.",
  },
  '.build-line-side--warn': {
    under: ['var(--bg-surface)'],
    why: "the amber variant of the same build-line span (unversioned/dirty/unknown side), on the same real ground as the base rule above — corrected the same way, fix round 1 (F15). Registered separately because it overrides `color` directly, the same reason .task-card-status--ok/--bad are registered beside their base chip rather than assumed to inherit its measurement.",
  },
  '.build-line-next': {
    under: ['var(--bg-surface)'],
    why: "centralised-update W3 Task 12, corrected fix round 1 (F15): BuildLine's ' → vX' affix, a span inside a .build-line-side span inside .build-line, the last child of FleetScreen's own <main class=\"fleet\">, itself always inside app.tsx's <aside className=\"shell-nav\">. The old claim — 'no ancestor between it and the app shell paints a background' — was false on desktop: .shell-nav paints --bg-surface there (styles/shell.css:131-155), the same corrected ground as the two build-line rules above. Re-measured 10.09:1 dark / 5.92:1 light for --status-attention-text on it, both clearing the 4.5 floor. Mobile's .shell-nav sets no background and falls through to --bg-page instead (also safe, 10.89:1 dark / 5.45:1 light), not registered for the same one-ground-per-rule reason the base rule's entry gives.",
  },
  // ── centralised update management W3, Task 6: the /settings shell and its door ──
  // `.settings-back` and `.settings-back:active` RETIRED from this registry
  // when the five back chevrons became @overlord/ui's `BackButton`. This entry had
  // been the only one of the five that was measured — its own `why:` named the
  // others as "grandfathered debt" the frozen census would admit no new
  // identity for. The replacement is better than the entry: the pair it
  // grounded, --ink-secondary on --bg-page, is now a TOKEN PAIR in
  // design/contrast-check.mjs, which measures it in all twelve palettes for
  // every one of the five rather than for one of them. Worst 6.55 in
  // solarized-light.
  // `.settings-title` RETIRED (settings Task R2b1, D-5504): the screen's <h1> is `PageScaffold`'s, a utility over
  // the measured --ink-primary on --bg-page token pair, so no rule is left to ground.
  // `.settings-door` and `.settings-door:active` RETIRED from this registry
  // with the two header doors, which are @overlord/ui's `Door` now.
  //
  // THE PROBLEM THEY DOCUMENTED IS GONE, not moved. Their own `why:` said the
  // door's ground is genuinely TWO — body's --bg-page on a phone, .shell-nav's
  // --bg-surface in the desktop sidebar — and that "one layer stack cannot
  // also say" the second, so the registration was never the whole claim and
  // contrast.test.ts had to measure the other ground separately.
  // design/contrast-check.mjs's token contract has no DOM chain to pick, so it
  // simply carries all four pairs: ink-secondary and ink-primary (the pressed
  // state), over --bg-page and --bg-surface, in all twelve palettes. That is
  // the "either of these" an INHERITED_GROUNDS entry structurally could not
  // express — and it covers `.accounts-door`, which the frozen census had been
  // carrying as pre-existing debt for exactly the same reason.
  // ── centralised update management W3, Task 7: the Updates section ───────
  '.settings-note': {
    under: ['var(--bg-page)'],
    why: "SettingsScreen's explanatory lines (the auto-install gate note, the Check now answer, the not-configured and stale-read sentences). .settings-section and .settings-screen paint no background, and neither does .shell-detail, so body's --bg-page (styles/base.css:111) is behind them — the .pool-epoch-lag reasoning. Its selector names no painted ancestor",
  },
  '.settings-catalogue': {
    under: ['var(--bg-page)'],
    why: "the catalogue line's calm rendering ('checked 4m ago') in the same unpainted Updates section on SettingsScreen. Same ground and same reason as .settings-note",
  },
  '.settings-catalogue--amber': {
    under: ['var(--bg-page)'],
    why: "the catalogue line's amber rendering (couldn't reach GitHub …), retinted to --status-attention-text on the same unpainted section. Registered separately because it overrides `color` directly — the .build-line-side--warn reason",
  },
  '.settings-catalogue--muted': {
    under: ['var(--bg-page)'],
    why: "the catalogue line's 'never checked' rendering in --ink-tertiary, on the same unpainted section as .settings-catalogue. Registered separately because it overrides `color` directly",
  },
  // ── centralised update management W3, Task 8: the release list ──────────
  '.settings-release-date': {
    under: ['var(--bg-page)'],
    why: "the release row's publish date on SettingsScreen. .settings-release draws a hairline and no fill, .settings-section/.settings-screen paint no background, and neither does .shell-detail, so body's --bg-page (styles/base.css:111) is behind it — the .pool-epoch-lag reasoning. Its selector names no painted ancestor",
  },
  '.settings-release-refused': {
    under: ['var(--bg-page)'],
    why: "the 'refused by N of M nodes' line in the same unfilled release row, retinted to --status-attention-text. Same ground and same reason as .settings-release-date; registered separately because it sets its own colour",
  },
  // ── wave 8 item F2 (D-3591): the running release row's words ───────────
  '.settings-release-running': {
    under: ['var(--bg-page)'],
    why: "the running row's words in place of the Install/Roll back button, inside .settings-release-actions in the same unfilled release row (SettingsScreen.tsx's ReleaseItem). Same ground and same reason as .settings-release-date; registered separately because it sets its own colour",
  },
  // ── centralised update management W3, Task 9: the node inventory ───────
  '.settings-node-current--amber': {
    under: ['var(--bg-page)'],
    why: "the amber current-version cell of a SettingsScreen inventory row (unversioned, unverified, incomplete, stamp not read, never measured). .settings-node draws a hairline and no fill, .settings-section/.settings-screen and .shell-detail paint no background, so body's --bg-page (styles/base.css:111) is behind it — the .settings-release-date reasoning. Its selector names no painted ancestor",
  },
  '.settings-node-detail': {
    under: ['var(--bg-page)'],
    why: "the muted role/os, desired-resolution, request, reachability and state lines of the same unfilled inventory row, in --ink-tertiary. Same ground and same reason as .settings-node-current--amber; registered separately because it sets its own colour",
  },
  // ── box settings view, D-6917: the Box settings card ────────────────────
  '.box-settings-danger': {
    under: ['var(--bg-page)'],
    why: "a refused or unmeasured setting's sentence, and the backups and disk lines when the box could not measure them, in --status-dead-text, in the Updates section's Box settings card. .box-settings-node draws a hairline and no fill, .settings-section/.settings-screen and .shell-detail paint no background, so body's --bg-page (styles/base.css:111) is behind it — the .settings-node-detail reasoning. Registered on its own because it sets its own colour",
  },
  // ── native Docs reader W5 part 1, Task 11: the Docs door and the Docs screen's chrome (docs/docs.css) ──
  // The Docs screen renders into .shell-detail, and neither it nor .docs-screen nor any view inside paints a
  // background, so body's --bg-page (styles/base.css) is behind every rule below: the .settings-title reasoning.
  // No selector here names a painted ancestor, so no route could ground one, and the frozen census admits no new
  // identity. The banners, the failure view, the badge, the filter, the image chip and a pressed row paint their own
  // ground and are measured on it with no entry.
  '.docs-door': {
    under: ['var(--bg-page)'],
    why: "the fleet header's door to /docs, in .fleet-head-right immediately before .accounts-door. .fleet, .fleet-head and .fleet-head-right paint nothing, so on a phone the ground is body's --bg-page. On the desktop sidebar it is .shell-nav's --bg-surface instead, which one layer stack cannot also say; contrast.test.ts measures this rule's own ink on that second ground in both themes, so this registration is not the whole claim (the two-ground argument the retired .settings-door entry made, above)",
  },
  '.docs-door:active': {
    under: ['var(--bg-page)'],
    why: 'the pressed state of the same door, with the same two grounds and the same second measurement in contrast.test.ts; registered separately because it overrides `color` directly (the .mail-chip[data-on] reason)',
  },
  '.docs-back': {
    under: ['var(--bg-page)'],
    why: "DocsHead's up-one-level chevron, in .docs-head-bar inside .docs-head inside .docs-screen inside .shell-detail; none of the four paints a background, so body's --bg-page is behind it, the .settings-title entry's ground and reason",
  },
  '.docs-back:active': {
    under: ['var(--bg-page)'],
    why: 'the pressed state of the same chevron, same ground; registered separately because it overrides `color` directly',
  },
  '.docs-door:hover, .docs-back:hover, .docs-crumb:hover, .docs-crumbs-more:hover': {
    under: ['var(--bg-page)'],
    why: "the hover ink of the door and the chevron (D-5501, the skins' D-5101 hover restated for the hand-drawn twins of Door and BackButton) and of the crumb links and the … button (D-5502), inside `@media (hover: hover)`, on the same unpainted grounds as the two rules above and .docs-crumb; the door's second ground, the desktop sidebar's --bg-surface, is measured off this rule's own ink in contrast.test.ts as it is for .docs-door and .docs-door:active",
  },
  '.docs-crumb, .docs-crumbs-more': {
    under: ['var(--bg-page)'],
    why: "the crumb links and the phone's leading … button, in .docs-crumbs on the same unpainted .docs-head-bar as .docs-back, so the same --bg-page",
  },
  // The compact head (the phone-header plan of 2026-11-03): a leaf page's one row under 600 CSS px. Its row, label and
  // panel paint nothing, so the full header's ground and reasoning hold.
  '.docs-compact-where': {
    under: ['var(--bg-page)'],
    why: "the compact row's first line (the parent crumb and a served ref that is not origin's default, in .docs-compact-where-text, then the draft badge beside it), a flex line in the unpainted .docs-compact-label inside the unpainted .docs-compact-bar and .docs-head on .docs-screen, so --bg-page, the .docs-crumb reasoning; the badge paints its own ground",
  },
  '.docs-more': {
    under: ['var(--bg-page)'],
    why: "the compact row's Page details button while closed: `background: none` in the unpainted .docs-compact-bar, so --bg-page, as .docs-back beside it. Open, `.docs-more[aria-expanded='true']` paints --bg-pressed with --ink-primary and is measured on that ground as a self-grounded rule of its own",
  },
  '.docs-title': {
    under: ['var(--bg-page)'],
    why: "the one bar's title while closed (the library 1.1 take-up plan): `background: none` in the unpainted .docs-compact-bar inside .docs-head on .docs-screen, so --bg-page, as .docs-back beside it. Open, `.docs-title[aria-expanded='true']` paints --bg-pressed with --ink-primary and is measured on that ground as a self-grounded rule of its own",
  },
  '.docs-tool': {
    under: ['var(--bg-page)'],
    why: "one of the reader's tools on the one bar (the library 1.1 take-up plan), an icon button with `background: none` in the unpainted .docs-compact-bar, so --bg-page, the .docs-more reasoning",
  },
  '.docs-truth': {
    under: ['var(--bg-page)'],
    why: "the truth line (served ref, commit, how the ref was chosen, a leaf's source and size), a <p> in the unpainted .docs-head, so --bg-page",
  },
  ".docs-truth-relation[data-tone='warn']": {
    under: ['var(--bg-page)'],
    why: "the truth line's diverged relation, retinted to --status-attention-text on the same unpainted line; registered separately because it overrides `color` directly (the .build-line-side--warn reason)",
  },
  '.docs-fresh': {
    under: ['var(--bg-page)'],
    why: "the freshness chip, the truth line's last item: a bordered button with `background: none`, so the unpainted line's --bg-page is behind its ink",
  },
  ".docs-fresh[data-state='failed']": {
    under: ['var(--bg-page)'],
    why: "the chip's failed states (a failed fetch, a stale lock, a failed re-list or refresh) in --status-dead-text on the same ground; registered separately because it overrides `color` directly",
  },
  ".docs-fresh[data-state='none'], .docs-fresh[data-state='fetching']": {
    under: ['var(--bg-page)'],
    why: "the chip's quiet states in --ink-tertiary on the same ground: no origin (a static span) and a fetch in flight (the button disabled). Measured rather than exempted: the chip's words still say what is happening while it is disabled",
  },
  '.docs-copy, .docs-leaf-action, .doc-img-load, .doc-img-action, .doc-plain-action, .doc-gate-btn': {
    under: ['var(--bg-page)'],
    why: "the bordered controls: copy commit on the truth line, a leaf's Source and Download, Load image and an image's own action in the document, the plain text's Format anyway or Retry, and the gate's two choices. Each has `background: none` inside an unpainted container on .docs-screen (.doc-gate draws a border and no fill; .doc-body.msg-assist paints nothing), so --bg-page is behind each",
  },
  '.docs-note, .docs-loading, .docs-index-head, .doc-formatting': {
    under: ['var(--bg-page)'],
    why: "the screen's quiet lines (notes, loading words, the index head, the Formatting… line), each a <p> in an unpainted view on .docs-screen, so --bg-page",
  },
  '.docs-action-note, .docs-action-off, .docs-copy-said, .docs-updated, .doc-link-gh': {
    under: ['var(--bg-page)'],
    why: "the meta words in --ink-tertiary: an action's may-differ note or refusal and the copied/copy-failed word on the unpainted header, the Updated to line under it, and the GitHub mark inside a document link (.doc-body.msg-assist paints nothing), so --bg-page behind each",
  },
  '.docs-row': {
    under: ['var(--bg-page)'],
    why: "a listing row, a <button> with `background: none` in .docs-rows on .docs-screen, all unpainted, so --bg-page. Its hover and pressed states (D-5501) paint --bg-hover and --bg-pressed and are measured on those as self-grounded rules of their own",
  },
  '.docs-row-off': {
    under: ['var(--bg-page)'],
    why: 'a row that is not a link (a section the tree did not list as present, an index row that is not ready): the .docs-row box on a <div>, retinted to --ink-secondary on the same ground; registered separately because it overrides `color` directly',
  },
  '.docs-row-path, .docs-row-count, .docs-row-note, .docs-row-age, .docs-row-size, .docs-row-ref, .docs-row-state, .docs-row-mark, .docs-row-drafts': {
    under: ['var(--bg-page)'],
    why: "a row's meta cells in --ink-tertiary, inside .docs-row on the same --bg-page. A hovered or pressed row puts them on --bg-hover or --bg-pressed (D-5501), where design/contrast-check.mjs holds --ink-tertiary in every palette (HOVER_INKS, PRESSED_INKS); the auditor takes one ground per rule",
  },
  '.doc-link-inert': {
    under: ['var(--bg-page)'],
    why: "a document link Docs does not follow, a <span> in the document body: .doc-body.msg-assist paints nothing and neither do the leaf or .docs-screen, so --bg-page, the chat.css .msg-plain-note reasoning. One inside a table or callout sits on that block's tint instead; the auditor takes one ground per rule",
  },
  '.doc-img-refused, .doc-img-loading': {
    under: ['var(--bg-page)'],
    why: 'a refused or loading image, a dashed-border <span> in the document body or the raster leaf, both unpainted, so --bg-page',
  },
  '.doc-img-failed': {
    under: ['var(--bg-page)'],
    why: "a failed image's chip: the same box in --status-dead-text on the same ground; registered separately because it sets its own colour",
  },
  '.doc-plain-note': {
    under: ['var(--bg-page)'],
    why: "the note above a document shown as plain text (DocPlain), a <p> in the unpainted leaf, so --bg-page, as chat's .msg-plain-note",
  },
  // ── native Docs reader W5, Export: the export's own chrome (docs/export/export.css) ──
  '.ccrc-export-provenance, .ccrc-export-note, .ccrc-export-missing, .ccrc-export-caption': {
    under: ['var(--bg-page)'],
    why: "an exported file's quiet ink: the provenance block, a plain body's note, an image placeholder and an image's draft caption, each in --ink-secondary inside the export's <body>, .ccrc-export, which paints --bg-page and is measured as a pair of its own. A placeholder inside a table or a callout sits on that block's tint instead; the auditor takes one ground per rule",
  },
  // ── settings Task R2b2 (D-5503): the cards' when-line ──────────────────
  '.settings-when': {
    under: ['var(--bg-surface)'],
    why: "a Settings card's when-line (\"when you would change it\"), the tertiary step under a control's notes. Every section page's cards are @overlord/ui's Section, whose card paints --bg-surface (SECTION_CARD's bg-surface), and the line sits directly inside it; its selector names no painted ancestor",
  },  // ── accounts plan Task A18 (D-7740): the Add account door and the connect sheet ──────────────────
  '.acct-door': {
    under: ['var(--bg-page)'],
    why: "the Add account door on a phone (ConnectSheet.tsx's AddAccountDoor), the lane list's last row: a ListRow with a transparent fill in .accounts-list, on the Accounts page's body, which paints nothing of its own over the page's var(--bg-page) (PageScaffold); the selector names no painted ancestor, so the auditor cannot recover that ground from CSS alone",
  },
  '.acct-door-meta': {
    under: ['var(--bg-page)'],
    why: "the door's meta line (Anthropic · OpenAI · OpenRouter), inside the same row, on the Accounts page's body, which paints nothing of its own over the page's var(--bg-page) (PageScaffold); the selector names no painted ancestor, so the auditor cannot recover that ground from CSS alone",
  },
  '.acct-field > label, .acct-secret > label': {
    under: ['var(--bg-sheet)'],
    why: "the connect sheet's field labels (NameFrame.tsx, SecretField.tsx), inside <Sheet>'s .sheet-panel, which paints background: var(--bg-sheet). The connect sheet's frames (.acct-connect, .acct-frame) paint no background, and the selector names no painted ancestor, so the auditor cannot recover that ground from CSS alone",
  },
  '.acct-field-note, .acct-narrowed, .acct-door-reason > p:not(.sr-only), .acct-door-reason .acct-fix-hold': {
    under: ['var(--bg-sheet)', 'var(--bg-page)'],
    why: "the connect sheet's field notes and a narrowed provider's or method's reason (NameFrame.tsx, ProviderFrame.tsx, MethodFrame.tsx) inside <Sheet>'s .sheet-panel, which paints var(--bg-sheet), and the Add account door's reason (DoorReason) on the Accounts page's var(--bg-page); none of the frames or the reason's box paints a background, and the selector names no painted ancestor, so the auditor cannot recover either ground from CSS alone",
  },
  '.acct-derived': {
    under: ['var(--bg-sheet)'],
    why: "the derived config folder and wrapper under the Name field (NameFrame.tsx), inside <Sheet>'s .sheet-panel, which paints background: var(--bg-sheet). The connect sheet's frames (.acct-connect, .acct-frame) paint no background, and the selector names no painted ancestor, so the auditor cannot recover that ground from CSS alone",
  },
  '.acct-method-name': {
    under: ['var(--bg-sheet)'],
    why: "a method's name in the method radio (MethodFrame.tsx), inside <Sheet>'s .sheet-panel, which paints background: var(--bg-sheet). The connect sheet's frames (.acct-connect, .acct-frame) paint no background, and the selector names no painted ancestor, so the auditor cannot recover that ground from CSS alone",
  },
  '.acct-method-line': {
    under: ['var(--bg-sheet)'],
    why: "a method's consequence line in the method radio (MethodFrame.tsx), inside <Sheet>'s .sheet-panel, which paints background: var(--bg-sheet). The connect sheet's frames (.acct-connect, .acct-frame) paint no background, and the selector names no painted ancestor, so the auditor cannot recover that ground from CSS alone",
  },
  '.acct-ledger': {
    under: ['var(--bg-sheet)'],
    why: "the Run frame's step ledger (RunFrame.tsx), inside <Sheet>'s .sheet-panel, which paints background: var(--bg-sheet). The connect sheet's frames (.acct-connect, .acct-frame) paint no background, and the selector names no painted ancestor, so the auditor cannot recover that ground from CSS alone",
  },
  '.acct-ledger-clock': {
    under: ['var(--bg-sheet)'],
    why: "each ledger line's clock (RunFrame.tsx), inside <Sheet>'s .sheet-panel, which paints background: var(--bg-sheet). The connect sheet's frames (.acct-connect, .acct-frame) paint no background, and the selector names no painted ancestor, so the auditor cannot recover that ground from CSS alone",
  },
  '.acct-result-word': {
    under: ['var(--bg-sheet)'],
    why: "the Result frame's state word (ResultFrame.tsx), inside <Sheet>'s .sheet-panel, which paints background: var(--bg-sheet). The connect sheet's frames (.acct-connect, .acct-frame) paint no background, and the selector names no painted ancestor, so the auditor cannot recover that ground from CSS alone",
  },
  '.acct-result-line': {
    under: ['var(--bg-sheet)'],
    why: "the Result frame's identity and latency lines (ResultFrame.tsx), inside <Sheet>'s .sheet-panel, which paints background: var(--bg-sheet). The connect sheet's frames (.acct-connect, .acct-frame) paint no background, and the selector names no painted ancestor, so the auditor cannot recover that ground from CSS alone",
  },
  // ── accounts plan Task A19 (D-7742): Remove, Discard, Replace token and the compromise disclosure ──────────────────
  '.acct-remove-name': {
    under: ['var(--bg-sheet)'],
    why: "a session's name in the remove sheet's live list and the replace sheet's restart list (RemoveSheet.tsx, ReplaceSheet.tsx), inside <Sheet>'s .sheet-panel, which paints background: var(--bg-sheet). The remove and replace sheets' frames (.acct-frame) paint no background, and the selector names no painted ancestor, so the auditor cannot recover that ground from CSS alone",
  },
  '.acct-session-word': {
    under: ['var(--bg-sheet)'],
    why: "a session's restart word in the replace sheet (ReplaceSheet.tsx), inside <Sheet>'s .sheet-panel, which paints background: var(--bg-sheet). The remove and replace sheets' frames (.acct-frame) paint no background, and the selector names no painted ancestor, so the auditor cannot recover that ground from CSS alone",
  },
  '.acct-removal-lines': {
    under: ['var(--bg-sheet)'],
    why: "a ledger section's mono lines, and the sleeping session ids (RemoveSheet.tsx), inside <Sheet>'s .sheet-panel, which paints background: var(--bg-sheet). The remove and replace sheets' frames (.acct-frame) paint no background, and the selector names no painted ancestor, so the auditor cannot recover that ground from CSS alone",
  },
  '.acct-compromise > summary, .acct-grants > summary': {
    under: ['var(--bg-sheet)'],
    why: "the compromise disclosure's summary, in a result frame (CompromiseSteps.tsx), and the sign-in URL card's \"What this grants\" (RunFrame.tsx's UrlCard, Task A22), inside <Sheet>'s .sheet-panel, which paints background: var(--bg-sheet). The remove and replace sheets' frames (.acct-frame) paint no background, and the selector names no painted ancestor, so the auditor cannot recover that ground from CSS alone",
  },
  '.acct-compromise-steps': {
    under: ['var(--bg-sheet)', 'var(--bg-page)'],
    why: "the compromise disclosure's steps, in a result frame (CompromiseSteps.tsx), inside <Sheet>'s .sheet-panel, which paints background: var(--bg-sheet), and the Add account door's \"How to…\" steps (ConnectSheet.tsx's DoorReason, desktop-polish wave 180), which reuse this rule on the Accounts page's var(--bg-page). The remove and replace sheets' frames (.acct-frame) and the door's reason box paint no background, and the selector names no painted ancestor, so the auditor cannot recover either ground from CSS alone",
  },
  // ── accounts plan Task A25 (D-8051): the ChatGPT device code ───────────
  '.acct-device-code': {
    under: ['var(--bg-sheet)'],
    why: "the ChatGPT device code (RunFrame.tsx's UserCodeWell), inside <Sheet>'s .sheet-panel, which paints background: var(--bg-sheet). The connect and re-auth sheets' frames (.acct-frame) and the well (.acct-device) paint no background, and the selector names no paint.",
  },
  // ── accounts plan Task A22 (D-7849): Mint and Sign in ──────────────────
  '.acct-url-host': {
    under: ['var(--bg-sheet)'],
    why: "the server's host in mono beside Open, and in the phone's private-tab line (RunFrame.tsx's UrlCard), inside <Sheet>'s .sheet-panel, which paints background: var(--bg-sheet). The connect sheet's frames (.acct-connect, .acct-frame) and the URL card (.acct-url-card) paint no background, and the selector names no painted ancestor, so the auditor cannot recover that ground from CSS alone",
  },
  '.acct-grant-list': {
    under: ['var(--bg-sheet)'],
    why: "the scopes in \"What this grants\" (RunFrame.tsx's UrlCard), inside <Sheet>'s .sheet-panel, which paints background: var(--bg-sheet). The connect sheet's frames (.acct-connect, .acct-frame) and the URL card (.acct-url-card) paint no background, and the selector names no painted ancestor, so the auditor cannot recover that ground from CSS alone",
  },
  '.acct-grant-mark': {
    under: ['var(--bg-sheet)'],
    why: "the Remote Control mark beside its scope (RunFrame.tsx's UrlCard), inside <Sheet>'s .sheet-panel, which paints background: var(--bg-sheet). The connect sheet's frames (.acct-connect, .acct-frame) and the URL card (.acct-url-card) paint no background, and the selector names no painted ancestor, so the auditor cannot recover that ground from CSS alone",
  },
  '.acct-countdown': {
    under: ['var(--bg-sheet)'],
    why: "the sign-in's countdown (RunFrame.tsx's Countdown), inside <Sheet>'s .sheet-panel, which paints background: var(--bg-sheet). The connect sheet's frames (.acct-connect, .acct-frame) and the URL card (.acct-url-card) paint no background, and the selector names no painted ancestor, so the auditor cannot recover that ground from CSS alone",
  },
  ".acct-countdown[data-wait='true']": {
    under: ['var(--bg-sheet)'],
    why: "the countdown in amber while the sign-in waits on the operator (RunFrame.tsx's Countdown), inside <Sheet>'s .sheet-panel, which paints background: var(--bg-sheet). The connect sheet's frames (.acct-connect, .acct-frame) and the URL card (.acct-url-card) paint no background, and the selector names no painted ancestor, so the auditor cannot recover that ground from CSS alone",
  },
};

// ── element opacity ─────────────────────────────────────────────────────────
// `opacity` composites over the ground and a token-pair gate cannot see it.
// Every static opacity strictly between 0 and 1 must appear here, either with
// the pairs it fades or with a reason it fades no coloured content.
//
// Keys are `<file> <selector> <value>` with the value NORMALISED to a number,
// so `opacity: 72%` and `opacity: 0.72 !important` are the same declaration as
// `opacity: 0.72` — all three used to slip past `Number(v)` as NaN and ship
// unregistered.

export const OPACITY_REGISTRY = {
  '.bell 0.55': {
    noText: 'an emoji glyph button with an aria-label; it carries its own bitmap palette, no token colour composites here, and the meaningful state (.bell--on) is opacity 1',
  },
  '.bell:disabled 0.35': { noText: 'WCAG 1.4.3 exempts inactive controls' },
  // The compact Docs head (the phone-header plan of 2026-11-03): Share's or Export's icon while it waits. The icon is
  // aria-hidden and the button's accessible name carries the words; the Page details panel shows them unfaded.
  '.docs-compact-bar .docs-action:disabled 0.35': {
    noText: 'WCAG 1.4.3 exempts inactive controls; a waiting Share or Export icon, whose words are its accessible name and an unfaded line in the Page details panel',
  },
  // The desk Docs head's row (desk-nav Part B, D-8101, fix round 1 F3): Share or Export while it waits for the leaf. Its
  // icon is aria-hidden and its words stay in its name; the compact bar's fade above is the same, for the same reason.
  '.docs-full .docs-action:disabled 0.35': {
    noText: 'WCAG 1.4.3 exempts inactive controls; a waiting Share or Export in the desk row, whose name carries its words (Share: Updating to …, Export: …)',
  },
  '.pending-actions .pending-send-it:disabled 0.6': {
    noText: 'WCAG 1.4.3 exempts inactive controls; the button is disabled while its own Enter is in flight, and while the desk\'s inline ask card holds sends (D-6326, R96)',
  },
  ".attach-chip[data-state='uploading'] .attach-thumb 0.55": {
    noText: 'an <img> upload preview; the uploading state is also carried by the ::before ring',
  },
  '.tool-dot--run 0.8': {
    pairs: [['running tool dot on a card', 'var(--status-busy)', ['var(--bg-surface)'], 3]],
  },
  '.task-mark--running 0.85': {
    pairs: [['the breathing task mark on a card', 'var(--status-busy-text)', ['var(--bg-surface)'], 4.5]],
  },
  '.term-overlay--connecting .term-overlay-word 0.8': {
    pairs: [[
      'the "attaching" word on the terminal scrim',
      'var(--ink-on-well)',
      ['var(--bg-well)', 'color-mix(in srgb, var(--bg-well) 78%, transparent)'],
      4.5,
    ]],
  },
  '.shell-placeholder-mark 0.6': {
    // Measured for the record: 2.93 dark / 2.42 light, under even the 3:1
    // large-text floor. Exempt because it is not content — app.tsx:64 marks it
    // aria-hidden="true" and the pane's actual message
    // (.shell-placeholder-copy, "Select a session") renders beside it at full
    // strength, --ink-secondary on the page.
    noText: 'purely decorative: aria-hidden="true" in app.tsx, and .shell-placeholder-copy carries the message unfaded',
  },
};

// ── @keyframes opacity troughs ──────────────────────────────────────────────
// A running animation dips below its steady state, and nothing measures the
// dip. This registry does NOT gate contrast at the trough — WCAG 2.1 states no
// per-frame requirement for an animating element, and every loop below reduces
// to a steady state under prefers-reduced-motion that IS measured above. What
// it gates is the LIST: the previous round disclosed "working-glyph .35,
// working-dot .25, tool-breathe .55, task-breathe .55" as the complete set of
// troughs, and it was already wrong — dot-breathe .55 (the fleet/chat status
// lamps, the most visible animation in the app) was missing from it. A
// hand-typed list of what the stylesheets contain is the drift class this
// whole file exists to close, so the list is discovered and this registry is
// checked against it.
//
// Open design question, deliberately NOT decided here (see fix3-ui-css.md):
// whether a breathing element should be floored at its trough. Doing so means
// retuning the "glow means life" motion language in DIRECTION.md, which is a
// design decision and not a defect fix.
export const KEYFRAME_TROUGHS = {
  'theme.css dot-breathe 0.55': 'status lamps (.dot--busy, .dot--attention). Reduced motion: animation none, opacity 0.85 — registered and measured above',
  'theme.css skel-shimmer 1': 'a background-position shimmer; the stops set no opacity below 1',
  'theme.css toast-in 0': 'a one-shot entrance from opacity 0; the resting state is opacity 1',
  'theme.css sheet-pop-in 0': 'the Sheet\'s desktop arm\'s one-shot entrance from opacity 0 (D-5933); the resting state is opacity 1, and reduced motion takes it to 1ms',
  'theme.css sheet-pop-out 0': 'the Sheet\'s desktop arm\'s one-shot exit to opacity 0 as the dialog unmounts (D-5933); reduced motion takes it to 1ms',
  'task-strip.css task-breathe 0.55': 'the running task mark (.task-mark--running). Reduced motion: animation none, opacity 0.85 — registered and measured above',
  'chat.css jump-in 0': 'a one-shot entrance for the jump-to-latest button; the resting state is opacity 1',
  'wordmark.css wordmark-type 1': 'a width animation (`Wordmark typed`); the stops set no opacity. Reduced motion: animation none, the whole word',
  'wordmark.css wordmark-cursor 0': 'the mark\'s underscore, a prompt caret blinking between 1 and 0, not content (chat.css caret-blink\'s reason). Reduced motion: animation none, steady',
  'chat.css caret-blink 0': 'the terminal caret, a step-end blink between 1 and 0. A caret is a cursor, not content',
  'chat.css working-glyph 0.35': 'the working indicator glyph (.msg-working-glyph). Reduced motion: animation none, opacity 1',
  'chat.css working-dot 0.25': 'the three working dots (.msg-working-dots i), 4px decorative pips beside a full-strength label; the same dots are the own-words Send\'s busy face (.dlg-reply-wait i), painted in Send\'s busy ink (.dlg-reply-send[aria-busy=\'true\'], measured above) on a button a screen reader hears as Sending…. Reduced motion: animation none, opacity inherits 1',
  'chat.css tool-breathe 0.55': 'the running tool dot (.tool-dot--run, @overlord/ui tool-card.css — the keyframe stayed here because its other consumer did) and the terminal "attaching" word. Reduced motion: animation none, opacity 0.8 for both — registered and measured above',
  'attach-spin.css attach-spin 1': 'a rotation; the stops set no opacity',
  'characters.css chr-blink 1': 'a character part (`Character`, `role="img"` with an `aria-label`), not text. Reduced motion: animation none, the resting pose',
  'characters.css chr-dart 1': 'a character part (`Character`, `role="img"` with an `aria-label`), not text. Reduced motion: animation none, the resting pose',
  'characters.css chr-dart1 1': 'a character part (`Character`, `role="img"` with an `aria-label`), not text. Reduced motion: animation none, the resting pose',
  'characters.css chr-dot 0.25': 'a character part (`Character`, `role="img"` with an `aria-label`), not text. Reduced motion: animation none, the resting pose',
  'characters.css chr-doze 0': 'a character part (`Character`, `role="img"` with an `aria-label`), not text. Reduced motion: animation none, the resting pose',
  'characters.css chr-flash 0.2': 'a character part (`Character`, `role="img"` with an `aria-label`), not text. Reduced motion: animation none, the resting pose',
  'characters.css chr-look 1': 'a character part (`Character`, `role="img"` with an `aria-label`), not text. Reduced motion: animation none, the resting pose',
  'characters.css chr-orbit 1': 'a character part (`Character`, `role="img"` with an `aria-label`), not text. Reduced motion: animation none, the resting pose',
  'characters.css chr-orbit1 1': 'a character part (`Character`, `role="img"` with an `aria-label`), not text. Reduced motion: animation none, the resting pose',
  'characters.css chr-peek 0': 'a character part (`Character`, `role="img"` with an `aria-label`), not text. Reduced motion: animation none, the resting pose',
  'characters.css chr-peeklook 1': 'a character part (`Character`, `role="img"` with an `aria-label`), not text. Reduced motion: animation none, the resting pose',
  'characters.css chr-pl 0': 'a character part (`Character`, `role="img"` with an `aria-label`), not text. Reduced motion: animation none, the resting pose',
  'characters.css chr-ponder 1': 'a character part (`Character`, `role="img"` with an `aria-label`), not text. Reduced motion: animation none, the resting pose',
  'characters.css chr-ponder1 1': 'a character part (`Character`, `role="img"` with an `aria-label`), not text. Reduced motion: animation none, the resting pose',
  'characters.css chr-pr 0': 'a character part (`Character`, `role="img"` with an `aria-label`), not text. Reduced motion: animation none, the resting pose',
  'characters.css chr-puzzle 1': 'a character part (`Character`, `role="img"` with an `aria-label`), not text. Reduced motion: animation none, the resting pose',
  'characters.css chr-sadblink 0': 'a character part (`Character`, `role="img"` with an `aria-label`), not text. Reduced motion: animation none, the resting pose',
  'characters.css chr-sq 1': 'a character part (`Character`, `role="img"` with an `aria-label`), not text. Reduced motion: animation none, the resting pose',
  'characters.css chr-sus 1': 'a character part (`Character`, `role="img"` with an `aria-label`), not text. Reduced motion: animation none, the resting pose',
  'characters.css chr-sus1 1': 'a character part (`Character`, `role="img"` with an `aria-label`), not text. Reduced motion: animation none, the resting pose',
  'characters.css chr-swapa 0': 'a character part (`Character`, `role="img"` with an `aria-label`), not text. Reduced motion: animation none, the resting pose',
  'characters.css chr-swapb 0': 'a character part (`Character`, `role="img"` with an `aria-label`), not text. Reduced motion: animation none, the resting pose',
  'characters.css chr-tear 0': 'a character part (`Character`, `role="img"` with an `aria-label`), not text. Reduced motion: animation none, the resting pose',
  'characters.css chr-tremble 1': 'a character part (`Character`, `role="img"` with an `aria-label`), not text. Reduced motion: animation none, the resting pose',
  'characters.css chr-up1 1': 'a character part (`Character`, `role="img"` with an `aria-label`), not text. Reduced motion: animation none, the resting pose',
  'characters.css chr-up2 1': 'a character part (`Character`, `role="img"` with an `aria-label`), not text. Reduced motion: animation none, the resting pose',
  'characters.css chr-z1 0': 'a character part (`Character`, `role="img"` with an `aria-label`), not text. Reduced motion: animation none, the resting pose',
  'characters.css chr-z2 0': 'a character part (`Character`, `role="img"` with an `aria-label`), not text. Reduced motion: animation none, the resting pose',
  'overlord.css name-die-tumble 1': 'the name field\'s die glyph (.name-field-die[data-tumbling] > span), a one-shot rotation inside a button named "Roll a name"; the stops set no opacity. Reduced motion: animation none, the resting glyph',
  'docs.css docs-arrival-mark 1': 'the Docs arrival mark (.doc-body [data-arrival-mark], native Docs reader wave 97), a one-shot fade of the accent-tint ground under the text over 1.9 s; the stops set no opacity, and the ink on the tint is measured above. Reduced motion: animation none, the tint stands until the mark is taken off',
};

/** Every @keyframes block, with the lowest opacity any of its stops sets. */
export function keyframeTroughs(root = PWA_ROOT) {
  const found = [];
  for (const rel of stylesheets(root)) {
    const css = readCss(root, rel);
    const file = rel.split('/').pop();
    // `@KEYFRAMES` is the same at-rule, and the body is taken from the MATCH
    // position rather than by re-finding the prelude by string — a re-find is
    // what made the case fold unsafe here.
    for (const m of css.matchAll(/@keyframes\s+([\w-]+)\s*\{/gi)) {
      const body = balancedAt(css, m.index + m[0].length - 1);
      if (body === null) throw new Error(`unbalanced braces after @keyframes ${m[1]}`);
      const stops = [...body.matchAll(/(?:^|[;{\s])opacity\s*:\s*([^;}]+)/gi)].map((s) => opacityNumber(s[1]));
      if (stops.some((v) => v === null)) {
        found.push({ file, name: m[1], min: null, key: `${file} ${m[1]} ?` });
        continue;
      }
      const min = stops.length === 0 ? 1 : Math.min(...stops);
      found.push({ file, name: m[1], min, key: `${file} ${m[1]} ${min}` });
    }
  }
  return found.sort((a, b) => (a.key < b.key ? -1 : 1));
}

/** A static opacity as a number, or null if the declaration is not a literal.
 *  `72%`, `.72` and `0.72 !important` are the same declaration as `0.72`;
 *  treating any of them as NaN and dropping it (which is what the first
 *  auditor did) is how a fade ships unregistered and unmeasured. A null result
 *  is a PROBLEM, never a skip. */
export function opacityNumber(raw) {
  const v = String(raw).replace(/\s*!important\s*$/i, '').trim();
  if (/^[+-]?(?:\d+\.?\d*|\.\d+)%$/.test(v)) return Number(v.slice(0, -1)) / 100;
  if (/^[+-]?(?:\d+\.?\d*|\.\d+)$/.test(v)) return Number(v);
  return null;
}

// ── the audit ───────────────────────────────────────────────────────────────

/**
 * Measure everything. Returns a report; it never throws for a stylesheet
 * defect — a defect is a `problems` entry or a FAIL row, both of which fail
 * the gate and the suite.
 */
export function audit(root = PWA_ROOT) {
  const { DARK, LIGHT, byName, all } = loadThemes(root);
  // EVERY palette, not the two that have names in prose. A theme that is not
  // in this loop is a theme nothing measures.
  const THEMES = all;
  const sheets = stylesheets(root);
  const rulesBySheet = sheets.map((rel) => ({ rel, found: rulesOf(root, rel) }));
  /** EVERY rule of every sheet: the structural checks (one selector, one sheet; opacity; keyframes; registry staleness)
   *  read this, SEPARATE_DOCUMENTS included. */
  const rules = rulesBySheet.flatMap((s) => s.found);
  /** The rules measured AGAINST THE CONSOLE'S PALETTES: every colour pair, ground, unknown-custom-property and uncovered-census
   *  check below reads this. A SEPARATE_DOCUMENTS sheet is left out here and only here (its reason argues the palettes
   *  and nothing else); its own pairs are measured by test/review-contrast.test.ts. */
  const colourRules = rulesBySheet.filter((s) => !Object.hasOwn(SEPARATE_DOCUMENTS, s.rel)).flatMap((s) => s.found);

  const measured = [];
  const problems = [];

  // THE KEY IS THE SELECTOR (see `ruleKey`), so one selector declared by two
  // sheets would be one key meaning two rules — silently, and in the hand-kept
  // registries first, where a `why:` would then be answering about a rule its
  // author never read. Nothing enforced this while the file was part of the
  // key, because the file made it true by construction. Now it is measured.
  const sheetsOfSelector = new Map();
  for (const r of rules) {
    if (isKeyframeStop(r)) continue;
    if (!sheetsOfSelector.has(r.selector)) sheetsOfSelector.set(r.selector, new Set());
    sheetsOfSelector.get(r.selector).add(r.file);
  }
  for (const [selector, files] of sheetsOfSelector) {
    if (files.size > 1) {
      problems.push(
        `${selector}: declared in ${[...files].sort().join(' and ')} — the gate keys a rule `
        + 'by its selector alone, so two sheets cannot share one',
      );
    }
  }
  const add = (label, theme, r, floor, detail) =>
    measured.push({ label: `${theme} ${label}`, ratio: r, floor, ok: r >= floor, detail });

  const isColour = isColourValue;
  const isPaint = isPaintValue;

  // A rule is self-grounded when it sets a colour AND supplies a ground of its
  // own — a background COLOUR or a background IMAGE. The image half is not
  // measurable, and that is exactly why it belongs in this set: outside it the
  // rule fell into the "colour-only, ground unrecoverable" bucket and was
  // skipped in silence.
  const selfGrounded = colourRules.filter(
    (r) => !isKeyframeStop(r) && isColour(declOf(r.body, 'color')) && paintOf(r.body).paints,
  );

  const selfGroundedKeys = new Set(selfGrounded.map(ruleKey));
  // By IDENTITY, not by key: two rules can share a `file selector` key (the
  // stylesheet declares the same selector twice) and only one of them be the
  // one that paints a ground. Keying this by ruleKey made the OTHER one — a
  // pure `color` override the browser cascades on top — invisible.
  const selfGroundedSet = new Set(selfGrounded);

  /** Every way the stylesheets can paint the element a self-grounded rule
   *  paints: the rule as written, plus once per VARIANT of it.
   *
   *  This used to admit exactly one kind of variant — one that rebinds a custom
   *  property the base paints WITH — and it did not even look for those unless
   *  the base declared custom properties of its own. A variant that simply
   *  overrode `color` was never measured, which is how
   *  `.code-block-copy:hover, .code-block-copy[data-copied]` shipped at 3.03:1
   *  with this gate printing ALL 234 PASS (final2-gates F1). Three rounds have
   *  now each closed one SPELLING of "variant"; the shape is what is closed
   *  here.
   *
   *  A variant is admitted when it changes any of the three inputs to the pair
   *  — the ink (`color`), the ground (`background`/`background-image`), or a
   *  custom property the base resolves against — and for no other reason, so
   *  `:active { transform: … }` still costs nothing.
   *
   *  Two exclusions, both because the rule is measured better elsewhere:
   *    * a variant that supplies BOTH ink and ground is itself self-grounded,
   *      so route 1 measures it with its own GROUNDS entry or exemption;
   *      re-measuring it through the base's ground is a second, wrong answer
   *      for the same pixels (`.term-keys .keycap` through `.chat-head
   *      .keycap`'s ground was exactly that, and threw);
   *    * a rule with a SELF_GROUNDED_EXEMPT reason is exempt wherever it is
   *      reached, not only when route 1 reaches it. */
  const contextsOf = (base) => {
    const vars = localVars(base.body);
    const out = [{ suffix: '', vars, rule: base }];
    // Each variant gets its own context, AND variants that qualify the base's
    // subject the same way additionally get a MERGED one. Both, not one or the
    // other: two rules with the same qualifier paint the same element in the
    // same state, so splitting the ink across one and the ground across the
    // other is one more way to have a pair nothing measures — but which of the
    // two wins a property they both set is decided by specificity, which this
    // parser does not compute. Measuring every rule alone and then all of them
    // together covers both outcomes, and over-approximating costs a measured
    // row that passes where under-approximating costs a shipped defect. (An
    // earlier draft merged INSTEAD of keeping the singles, and silently
    // re-opened the three variant spellings round 3 closed: a higher-specificity
    // forge written EARLIER in the file lost to a lower-specificity real rule
    // written later.)
    const groups = new Map();
    for (const v of colourRules) {
      if (v === base || isKeyframeStop(v)) continue;
      // `variantSuffix` answers null for a selector that is textually the base's
      // — it is written for "is this a NARROWER restatement". A SECOND rule with
      // the SAME selector is the widest restatement there is, and the browser
      // simply cascades the two together, so it is a context here.
      const suffix = v.selector === base.selector ? '' : variantSuffix(v.selector, base.selector);
      if (suffix === null) continue;
      if (selfGroundedSet.has(v)) continue;
      if (ruleKey(v) in SELF_GROUNDED_EXEMPT) continue;
      const vv = localVars(v.body);
      const colour = declOf(v.body, 'color');
      const paint = paintOf(v.body);
      const rebinds = Object.keys(vv).some((k) => k in vars);
      if (!rebinds && !isColour(colour) && !paint.paints) continue;
      // Cross-file variants are real (a component sheet retinting a primitive),
      // so the file is not a filter — but the label has to name it.
      // The key is the selector now, so a variant names itself the same way
      // wherever it lives — which is the point of the change.
      const as = ruleKey(v);
      const one = {
        suffix: ` [as ${as}]`,
        vars: { ...vars, ...vv },
        colour: isColour(colour) ? colour : undefined,
        // Both rules match the SAME element, so a variant's background replaces
        // the base's in the cascade — it does not layer over it.
        paint: paint.paints ? paint : undefined,
        rule: v,
      };
      out.push(one);
      const g = groups.get(suffix) ?? { names: [], vars: { ...vars }, colour: undefined, paint: undefined, rule: v };
      g.names.push(as);
      Object.assign(g.vars, vv);
      if (one.colour !== undefined) g.colour = one.colour;
      if (one.paint !== undefined) g.paint = one.paint;
      g.rule = v;
      groups.set(suffix, g);
    }
    for (const g of groups.values()) {
      if (g.names.length > 1) out.push({ ...g, suffix: ` [as ${g.names.join(' + ')}]` });
    }
    return out;
  };

  /** `contextsOf`, worked out once per base. It reads only this audit's fixed
   *  inputs (the rules, the self-grounded set, the registries), so a second call
   *  for the same rule returns the same contexts — and the passes below ask for
   *  153 distinct bases 471 times, each answer a scan of every rule. Callers
   *  only read the contexts; none of them mutates one. */
  const contextsMemo = new Map();
  const contextsFor = (base) => {
    if (!contextsMemo.has(base)) contextsMemo.set(base, contextsOf(base));
    return contextsMemo.get(base);
  };

  /** Measure one ink against one ground, in both themes. The single place a
   *  `measured` row or an unmeasurable-paint problem is produced. */
  const measureOn = (label, fgExpr, paint, ground, tokenLayers) => {
    if (paint.image !== null) {
      // The header's standing claim is that an unparsed paint is a FAIL and
      // never a skip. `background-image` used not to be read at all, so a rule
      // that painted its own opaque ground with a gradient and put unreadable
      // text on it was skipped in silence (final2-gates F3). An image cannot be
      // reduced to one colour, so the only honest outcomes are a reason or a
      // different design.
      problems.push(
        `${label}: background-image ${paint.image} is a paint that cannot be reduced to a colour`
        + ' — an unparsed paint is a FAIL, never a skip: give the rule a reason in SELF_GROUNDED_EXEMPT'
        + ' (as .attach-strip has, for the scrim over a user image) or do not put text on it',
      );
      return;
    }
    const bgExpr = paint.colour;
    for (const [theme, palette] of THEMES) {
      const tokens = Object.assign({}, palette, ...tokenLayers);
      try {
        if (!isPaint(bgExpr)) throw new Error(`no ground to measure on (background ${bgExpr})`);
        const bg = resolveColor(bgExpr, tokens);
        if (bg[3] !== 1 && ground === undefined) {
          problems.push(`${theme} ${label}: background ${bgExpr} is translucent and has no GROUNDS entry`);
          continue;
        }
        const chain = bg[3] === 1 && ground === undefined ? [bgExpr] : [...(ground?.under ?? []), bgExpr];
        add(label, theme, ratio(fgExpr, chain, tokens), ground?.floor ?? TEXT_FLOOR, `${fgExpr} on ${bgExpr}`);
      } catch (e) {
        problems.push(`${theme} ${label}: ${e.message} — add a GROUNDS entry or an exemption with a reason`);
      }
    }
  };

  /** Measure `fg` on `host`'s ground, once per context of the host. `own` are
   *  custom properties declared by the rule being measured, which win over the
   *  host's (a pseudo-element or a descendant may retint locally). */
  const measureThrough = (host, fg, labelBase, own = {}, labelCtx = (s) => s) => {
    const ground = GROUNDS[ruleKey(host)];
    const hostPaint = paintOf(host.body);
    for (const ctx of contextsFor(host)) {
      measureOn(
        `${labelBase}${labelCtx(ctx.suffix)}`,
        fg,
        ctx.paint ?? hostPaint,
        ground,
        [ctx.vars, own],
      );
    }
  };

  // 1 + 2: self-grounded rules and their variants.
  for (const rule of selfGrounded) {
    const k = ruleKey(rule);
    if (k in SELF_GROUNDED_EXEMPT) continue;
    const ground = GROUNDS[k];
    const baseColour = declOf(rule.body, 'color');
    const basePaint = paintOf(rule.body);
    for (const ctx of contextsFor(rule)) {
      measureOn(`${k}${ctx.suffix}`, ctx.colour ?? baseColour, ctx.paint ?? basePaint, ground, [ctx.vars]);
    }
  }

  // 3: pseudo-element children of a self-grounded rule inherit its background,
  // in every one of its variant contexts.
  const byKey = new Map(selfGrounded.map((r) => [ruleKey(r), r]));
  let pseudoCount = 0;
  const pseudoKeys = new Set();
  for (const rule of colourRules) {
    if (isKeyframeStop(rule)) continue;
    const at = rule.selector.lastIndexOf('::');
    if (at <= 0) continue;
    const fg = declOf(rule.body, 'color');
    if (!isColour(fg) || paintOf(rule.body).paints) continue;
    // The host is the rule that paints the element this pseudo hangs off. An
    // exact key match only finds it when the pseudo spells its host EXACTLY as
    // the self-grounded rule does — the same string comparison that let three
    // variant spellings through contextsFor, one function up. So fall back to
    // the subject-compound match: `.msg-assist .md-body .callout::before` and
    // `.callout[data-callout='x']::before` both hang off `.msg-assist
    // .callout`, which paints them.
    const hostSel = rule.selector.slice(0, at);
    const host =
      byKey.get(hostSel) ??
      selfGrounded.find((h) => h.selector === hostSel) ??
      selfGrounded.find((h) => variantSuffix(hostSel, h.selector) !== null);
    if (host === undefined) continue;
    if (ruleKey(rule) in SELF_GROUNDED_EXEMPT) continue;
    if (ruleKey(host) in SELF_GROUNDED_EXEMPT) continue;
    pseudoCount++;
    pseudoKeys.add(ruleKey(rule));
    measureThrough(host, fg, ruleKey(rule), localVars(rule.body));
  }

  // 2b: DESCENDANTS. A rule that sets a colour, supplies no ground of its own,
  // and whose selector NAMES a self-grounded ancestor is painted on that
  // ancestor's ground — and the selector says so, so this needs no DOM
  // knowledge and no registration. `.msg-assist .callout strong` is painted on
  // the callout's tint, in every one of the callout's five variant contexts,
  // and nothing measured it.
  //
  // Only the CLOSEST named ancestor that paints is used per selector in the
  // list: a nearer ground occludes a farther one, and walking every ancestor
  // would measure grounds the element cannot see.
  const paintersBySubject = new Map();
  for (const h of selfGrounded) {
    for (const s of selectorList(h.selector)) {
      const sub = subjectCompound(s);
      if (!paintersBySubject.has(sub)) paintersBySubject.set(sub, []);
      paintersBySubject.get(sub).push(h);
    }
  }
  let descendantCount = 0;
  const descendantKeys = new Set();
  for (const rule of colourRules) {
    if (isKeyframeStop(rule)) continue;
    const fg = declOf(rule.body, 'color');
    if (!isColour(fg) || paintOf(rule.body).paints) continue;
    if (ruleKey(rule) in SELF_GROUNDED_EXEMPT) continue;
    const hosts = new Map();
    for (const s of selectorList(rule.selector)) {
      const chain = compoundChain(s);
      for (let i = chain.length - 2; i >= 0; i--) {
        const painters = (paintersBySubject.get(chain[i]) ?? []).filter(
          (h) => !(ruleKey(h) in SELF_GROUNDED_EXEMPT) && h !== rule,
        );
        if (painters.length === 0) continue;
        for (const h of painters) if (!hosts.has(ruleKey(h))) hosts.set(ruleKey(h), h);
        break;
      }
    }
    if (hosts.size === 0) continue;
    descendantCount++;
    descendantKeys.add(ruleKey(rule));
    const own = localVars(rule.body);
    for (const host of hosts.values()) {
      measureThrough(host, fg, `${ruleKey(rule)} [in ${ruleKey(host)}]`, own);
    }
  }

  // 4: hand-written ground, stylesheet colour.
  for (const [k, entry] of Object.entries(INHERITED_GROUNDS)) {
    const rule = colourRules.find((r) => ruleKey(r) === k);
    if (rule === undefined) {
      problems.push(`stale INHERITED_GROUNDS entry: no rule ${k}`);
      continue;
    }
    const fg = declOf(rule.body, 'color');
    if (!isColour(fg)) {
      problems.push(`INHERITED_GROUNDS ${k} sets no colour of its own`);
      continue;
    }
    for (const [theme, palette] of THEMES) {
      try {
        add(k, theme, ratio(fg, entry.under, { ...palette, ...localVars(rule.body) }), entry.floor ?? TEXT_FLOOR, `${fg} on ${entry.under.join(' / ')}`);
      } catch (e) {
        problems.push(`${theme} ${k}: ${e.message}`);
      }
    }
  }

  // 5: element opacity.
  const faded = [];
  for (const rule of rules) {
    if (isKeyframeStop(rule)) continue;
    const raw = declOf(rule.body, 'opacity');
    if (raw === null) continue;
    const n = opacityNumber(raw);
    if (n === null) {
      problems.push(`${ruleKey(rule)}: opacity "${raw}" is not a static value — it cannot be measured, so it cannot ship`);
      continue;
    }
    if (n <= 0 || n >= 1) continue;
    faded.push({ rule, value: n, k: `${ruleKey(rule)} ${n}` });
  }
  for (const f of faded) {
    const entry = OPACITY_REGISTRY[f.k];
    if (entry === undefined) {
      problems.push(`unregistered fade ${f.k} — add it to OPACITY_REGISTRY with the pairs it composites or a reason it composites no coloured content`);
      continue;
    }
    // An entry is EXACTLY one of the two legal shapes: the pairs it composites,
    // or a reason it composites no coloured content. This used to be
    // `if (!('pairs' in entry)) continue;`, so an entry carrying neither — a
    // `knownBelowFloor` again, say, the escape hatch this round deleted — was
    // silently skipped by the GATE while only the suite objected. Gate and
    // suite disagreeing about whether the hatch exists is worse than the hatch.
    const shape = Object.keys(entry).sort().join('+');
    if (shape !== 'pairs' && shape !== 'noText') {
      problems.push(`OPACITY_REGISTRY ${f.k} is {${shape}} — an entry must carry EXACTLY one of \`pairs\` (what it composites) or \`noText\` (why it composites no coloured content), and nothing else`);
      continue;
    }
    if (shape === 'noText') continue;
    for (const [label, fg, chain, floor] of entry.pairs) {
      for (const [theme, palette] of THEMES) {
        try {
          add(`${f.k} — ${label}`, theme, ratio(fg, chain, palette, f.value), floor, `${fg} at ${f.value}`);
        } catch (e) {
          problems.push(`${theme} ${f.k} — ${label}: ${e.message}`);
        }
      }
    }
  }

  // 6: keyframe troughs — the LIST is gated, not the ratio.
  const troughs = keyframeTroughs(root);
  for (const t of troughs) {
    if (t.min === null) {
      problems.push(`@keyframes ${t.file} ${t.name} has an opacity stop that is not a static value`);
      continue;
    }
    if (!(t.key in KEYFRAME_TROUGHS)) {
      problems.push(`unregistered keyframe trough ${t.key} — add it to KEYFRAME_TROUGHS with the elements it animates and their reduced-motion steady state`);
    }
  }

  // stale registry entries — a registry that outlives its rule is a comment
  // pretending to be a gate.
  // The registries of the colour stage (GROUNDS, SELF_GROUNDED_EXEMPT, INHERITED_GROUNDS) are live only against
  // `colourRules`: an entry keyed to a SEPARATE_DOCUMENTS rule is measured by nothing and must read as stale. Opacity and
  // keyframe staleness stay on every rule (`rules`), because those checks read the separate documents too.
  const liveRules = new Set(colourRules.map(ruleKey));
  const liveSelfGrounded = new Set(selfGrounded.map(ruleKey));
  const liveFades = new Set(faded.map((f) => f.k));
  const liveTroughs = new Set(troughs.map((t) => t.key));
  const stale = {
    grounds: Object.keys(GROUNDS).filter((k) => !liveSelfGrounded.has(k)),
    exempt: Object.keys(SELF_GROUNDED_EXEMPT).filter((k) => !liveRules.has(k)),
    inherited: Object.keys(INHERITED_GROUNDS).filter((k) => !liveRules.has(k)),
    opacity: Object.keys(OPACITY_REGISTRY).filter((k) => !liveFades.has(k)),
    keyframes: Object.keys(KEYFRAME_TROUGHS).filter((k) => !liveTroughs.has(k)),
  };
  for (const [kind, keys] of Object.entries(stale)) {
    for (const k of keys) problems.push(`stale ${kind} registry entry: ${k} matches no rule in the stylesheets`);
  }
  const discovered = new Set(sheets);
  for (const k of Object.keys(SEPARATE_DOCUMENTS)) {
    if (!discovered.has(k)) problems.push(`stale SEPARATE_DOCUMENTS entry: no sheet ${k}`);
  }

  // ── the census of what this auditor CANNOT measure ────────────────────────
  // Every round of this gate has been forged by the same move: it measures the
  // shapes someone thought of, and CSS has more shapes than that. So the audit
  // now also computes its own blind spot instead of describing it in prose —
  // every rule that sets a `color` and that NO route grounded. The gate prints
  // the count; the suite pins that the list is exactly the rules whose ground
  // is not recoverable from the selector, which is the only honest claim this
  // file can make about them.
  //
  // The header used to assert of this set that "their ground is inherited from
  // an arbitrary ancestor, which is DOM knowledge a stylesheet parser cannot
  // recover". That was false for the slice that named its ancestor in its own
  // selector, and false for every variant of a rule that DOES name its ground —
  // 20 rules between them, one of which was shipping at 3.03:1. Both are
  // measured now, so the sentence is finally true of what is left.
  const groundedKeys = new Set([
    ...selfGroundedKeys,
    ...pseudoKeys,
    ...descendantKeys,
    ...Object.keys(INHERITED_GROUNDS),
    ...Object.keys(SELF_GROUNDED_EXEMPT),
  ]);
  for (const base of selfGrounded) for (const ctx of contextsFor(base)) groundedKeys.add(ruleKey(ctx.rule));
  const uncovered = colourRules
    .filter((r) => !isKeyframeStop(r) && isColour(declOf(r.body, 'color')) && !groundedKeys.has(ruleKey(r)))
    .map(ruleKey);

  return {
    sheets,
    themes: { DARK, LIGHT, byName },
    measured,
    problems,
    stale,
    uncovered,
    counts: {
      rules: rules.length,
      selfGrounded: selfGrounded.length,
      selfGroundedContexts: measured.length,
      pseudo: pseudoCount,
      descendant: descendantCount,
      inherited: Object.keys(INHERITED_GROUNDS).length,
      faded: faded.length,
      keyframes: troughs.length,
      uncovered: uncovered.length,
    },
    fades: faded.map((f) => ({ key: f.k, value: f.value })),
    troughs,
  };
}
