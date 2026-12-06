// The design system's contrast gate, run as a test.
//
// There is ONE auditor — design/audit.mjs — and both the gate command
// (`node design/contrast-check.mjs`, the one the plan and all three reviews
// quote) and this file call it. That is the whole point of this round's css
// work, so read the header of design/audit.mjs first: it explains why a
// hand-typed token table and a hand-typed pair list are the shape that let a
// 2.44:1 blocker and a fifteen-pair opacity failure ship under a green gate,
// and why the previous fix — a SECOND auditor in this file with its own
// 15-entry DECLARED_PAIRS copy of the stylesheet — reproduced the same class
// one directory away.
//
// What is left in this file is only what a test can do and a gate cannot:
//   * arithmetic controls — seven ratios the team computed by hand over three
//     years of tokens.css comments, so a drift in the maths moves here first;
//   * structural assertions about the audit itself (it measured a non-trivial
//     number of things; nothing is registered that no longer exists);
//   * MUTATION proofs — a copy of the stylesheets is mutated on disk and the
//     REAL gate command is run against it, once per escape route that has
//     actually been used to smuggle a failure past this gate.
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { afterEach, describe, expect, it } from 'vitest';
import {
  GROUNDS,
  INHERITED_GROUNDS,
  KEYFRAME_TROUGHS,
  OPACITY_REGISTRY,
  SELF_GROUNDED_EXEMPT,
  audit,
  bgImageOf,
  bgOf,
  blockBody,
  compoundChain,
  contrast,
  customProps,
  paintOf,
  declOf,
  keyframeTroughs,
  loadThemes,
  opacityNumber,
  over,
  ratio,
  resolveColor,
  ruleKey,
  rulesOf,
  SEPARATE_DOCUMENTS,
  selectorList,
  stylesheets,
  subjectCompound,
  variantSuffix,
} from '../design/audit.mjs';

const ROOT = process.cwd();

// ── tmp fixtures ────────────────────────────────────────────────────────────
// This file called mkdtempSync bare and never removed the directory: 688
// /tmp/contrast-* dirs had accumulated by the time it was found, the oldest
// dated the day this branch's work started, and a mutation sweep runs the
// suite 50-120 times.
//
// afterEACH, not afterAll: an afterAll cannot be observed from inside the file
// it runs for, so the previous fix needed a second, per-test `finally` to have
// anything to pin — and then the hook itself was dead weight (removing it left
// the suite green and leaked nothing). One mechanism, and the test below
// observes it by reading the path the PREVIOUS test recorded.
const madeTmp: string[] = [];
const removed: string[] = [];
function mkTmp(prefix: string): string {
  const dir = mkdtempSync(path.join(tmpdir(), prefix));
  madeTmp.push(dir);
  return dir;
}
function removeTmpFixtures(): void {
  for (const dir of madeTmp.splice(0)) {
    rmSync(dir, { recursive: true, force: true });
    removed.push(dir);
  }
}
afterEach(removeTmpFixtures);

/** A throwaway copy of everything the gate reads: design/*.mjs and every
 *  stylesheet, at the same relative paths (audit.mjs resolves the package root
 *  from import.meta.url, so the copy audits ITSELF, not the real tree). */
function gateTree(): string {
  // TWO packages now: the tokens and the primitives' styling live in @ccrc/ui,
  // and stylesheets() spells those '../ui/src/...'. Joined onto a flat temp dir
  // that climbs OUT of the fixture, so the copy has to reproduce the real
  // sibling layout — <tmp>/pwa beside <tmp>/ui — and the gate runs in <tmp>/pwa
  // exactly as it runs in the real tree.
  const parent = mkTmp('contrast-');
  const dir = path.join(parent, 'pwa');
  mkdirSync(path.join(dir, 'design'), { recursive: true });
  for (const f of ['audit.mjs', 'contrast-check.mjs']) {
    cpSync(path.join(ROOT, 'design', f), path.join(dir, 'design', f));
  }
  for (const rel of stylesheets(ROOT)) {
    const dest = path.join(dir, rel);
    mkdirSync(path.dirname(dest), { recursive: true });
    cpSync(path.join(ROOT, rel), dest);
  }
  return dir;
}

const edit = (dir: string, rel: string, fn: (s: string) => string): void => {
  const p = path.join(dir, rel);
  const before = readFileSync(p, 'utf8');
  const after = fn(before);
  if (after === before) throw new Error(`mutation for ${rel} changed nothing — the anchor moved`);
  writeFileSync(p, after);
};

/** Run the REAL gate command against a mutated copy of the tree. */
function runGate(dir: string = ROOT): { status: number | null; stdout: string } {
  // `maxBuffer`: the gate prints a row per measured pair per palette, and its stdout crossed `spawnSync`'s 1 MiB default
  // when the Waiting on you sheet joined the audit (desktop-polish PL5a); a killed child answers `status: null`.
  const r = spawnSync(process.execPath, [path.join(dir, 'design/contrast-check.mjs')], {
    encoding: 'utf8', maxBuffer: 16 * 1024 * 1024,
  });
  return { status: r.status, stdout: r.stdout };
}

// ── the live tree ───────────────────────────────────────────────────────────
// D-2689 freezes identities from this green audit run. A blind spot may disappear,
// but an added identity must be measured or explicitly registered before it ships.
const GRANDFATHERED_UNCOVERED = new Set([
  // `.wordmark` and `.wordmark::before` (the fleet head's `❯ ccrc`) left with that arm: the rebrand to Overlord draws the
  // one `Wordmark` primitive there, whose colours are utilities, not an app rule.
  '.fleet-count',
  // `.pool-epoch-lag` (Task 9) is REGISTERED in INHERITED_GROUNDS
  // (design/audit.mjs), not grandfathered here — review round 1, C2: an
  // earlier version of this file admitted it here on the mistaken claim that
  // nothing at the fleet-head level paints a background. `.mail-chip`/
  // `.mail-group-head` already ground three rules in this same stylesheet
  // against --bg-page (body's own background, styles/base.css:111) for
  // exactly this shape, and --ink-tertiary over --bg-page measures 6.23
  // dark / 5.25 light — a real, passing measurement was available, so this
  // entry does not belong in a set whose own header says "an added identity
  // must be measured or explicitly registered before it ships." `.fleet-count`
  // itself stays grandfathered as pre-existing debt, not a licence to add a
  // second one beside it.
  '.notice-x',
  '.notice-x:active',
  '.status-line--busy',
  '.status-line--idle',
  '.status-line--attention',
  '.status-line--dead',
  '.first-run-mark',
  '.first-run-title',
  '.first-run-copy',
  '.sheet-copy',
  '.acct-gauge',
  '.acct-unknown',
  '.acct-condemned',
  '.acct-none, .proj-none, .proj-error',
  '.acct-chev',
  '.acct-change',
  '.acct-change:active',
  '.proj-glyph',
  '.proj-name',
  '.proj-dir',
  '.proj-error',
  '.accounts-strip-empty',
  '.acct-win',
  '.acct-pct',
  '.acct-reset',
  '.sess-meta',
  '.sess-meta > *:not(:first-child)::before',
  '.sess-state--waiting',
  '.sess-state--working',
  '.sess-state--exited',
  '.sess-ctxpressure',
  '.sess-ctxpressure[data-wedge]',
  '.sess-warn',
  '.sess-unmeasured',
  '.sess-substrate',
  '.sess-held, .sess-lifecycle, .sess-swapblocked, .sess-ask-state',
  '.sess-acct-away',
  '.sess-ask',
  '.sess-sheet-note',
  '.sess-hold-error',
  '.proj-card-chevron',
  '.proj-card-count',
  '.proj-card-attn',
  '.proj-card-busy',
  '.proj-card-pin[data-mixed]',
  '.proj-nest-bracket',
  '.proj-pending-glyph',
  '.proj-pending-meta > *:not(:first-child)::before',
  '.proj-pending-program',
  '.proj-pending-elapsed',
  '.accounts-projection',
  '.accounts-disabled-note',
  '.accounts-fresh',
  '.accounts-session',
  '.mail-badge',
  '.mail-badge:active',
  '.mail-badge[data-unread=\'true\']',
  '.mail-dropped',
  '.runs-wave',
  '.hotfiles-chevron',
  '.hotfiles-holder',
  '.hotfiles-expiry',
  '.hotfiles-intent',
  '.chat-title',
  '.chat-crumb-sep',
  '.chat-crumb',
  '.chat .status-line--busy',
  '.chat .status-line--idle',
  '.chat .status-line--attention',
  '.chat .status-line--dead',
  '.metachip--model',
  '.metachip--branch',
  '.keycap--pr[data-phase=\'unchecked\'] .pr-dot',
  '.keycap--pr[data-phase=\'none\'] .pr-dot',
  '.keycap--pr[data-phase=\'merged\'] .pr-dot',
  '.keycap--pr[data-phase=\'closed\']',
  '.keycap--pr[data-phase=\'unknown\'] .pr-dot',
  '.keycap--pr[data-checks=\'pass\'] .pr-dot',
  '.keycap--pr[data-checks=\'fail\'] .pr-dot',
  '.keycap--pr[data-checks=\'pending\'] .pr-dot',
  '.pr-lede',
  '.pr-facts',
  '.pr-warn',
  '.pr-check-names',
  '.pr-label',
  '.pr-title',
  '.pr-checkline',
  '.pr-note',
  '.reap-rows dt',
  '.reap-rows dd',
  '.reap-note',
  '.reap-refusal',
  '.reap-sensitive',
  '.reap-children-list',
  '.menu-item',
  '.menu-hint',
  '.menu-item--danger .menu-label',
  '.task-head',
  '.task-mark',
  '.task-mark--running',
  '.task-chevron',
  '.task-summary',
  '.task-line',
  '.task-glyph',
  '.task-row--in_progress .task-glyph',
  '.task-row--in_progress.task-row--stale .task-glyph',
  '.task-row--completed .task-subject',
  '.task-row--completed .task-glyph',
  '.task-detail',
  '.task-fold',
  '.task-fold:active',
  '.ts-divider',
  '.sys-divider--restart',
  '.sys-divider--stalled',
  '.sys-divider--limit',
  '.sys-divider--idle',
  '.msg-receipt',
  '.msg-receipt--ok b',
  '.msg-receipt--failed',
  '.pending-error',
  '.pending-actions .pending-retry',
  '.msg-assist',
  '.msg-assist h1, .msg-assist h2, .msg-assist h3, .msg-assist h4',
  '.msg-assist h4',
  '.msg-assist strong',
  '.msg-assist ul, .msg-assist ol',
  // `.msg-assist li::marker` is REGISTERED in INHERITED_GROUNDS now: prose.css
  // restored the markers, so the hue paints a real bullet and a real number.
  '.msg-assist .task-list-item input[type=\'checkbox\']:checked::after',
  // The done item's dim. The SAME identity as main's `:has(input:checked)`,
  // narrowed to the item's own box (review 2026-10-20, S1: a checked
  // grandchild struck its unchecked parent through) — rekeyed, not added, the
  // way the move rekeyed every prose entry. Still a blind spot, honestly: its
  // ground is the page, a quote's surface or a callout's tint by context.
  '.msg-assist .task-list-item:has(> input:checked, > p:first-child > input:checked)',
  '.msg-assist a',
  '.msg-assist .kbd-plus',
  '.compaction-glyph',
  '.compaction-hint',
  '.compaction-head:hover .compaction-hint',
  '.msg-working',
  '.msg-working-glyph',
  '.tool-name',
  '.tool-sum',
  '.tool-dur',
  '.tool-chev',
  '.tool-eyebrow',
  '.tool-meta',
  '.tool-cut',
  '.tool-ask-q',
  '.tool-ask-outlabel',
  '.ask-state.ask-live',
  '.ask-state.ask-unanswered',
  '.prompt-glyph',
  '.composer-input',
  // The vendored preflight's own placeholder default (@ccrc/ui's reset.css),
  // caught by THIS guard the first time both halves met: main introduced the
  // grandfathered-census check, wave 1 introduced the stylesheet. It is
  // unmeasurable by construction rather than by neglect — the selector is BARE
  // `::placeholder`, so there is no host to recover a ground from, and the
  // colour is `color-mix(in oklab, currentcolor 50%, transparent)`, i.e. a
  // derivative of whatever ink its host already carries. The app's only real
  // placeholder, `.composer-input::placeholder`, is listed on its own right
  // below and measured where it actually renders.
  '::placeholder',
  '.composer-input::placeholder',
  '.attach-btn',
  '.attach-btn:disabled',
  '.attach-btn[aria-busy=\'true\']',
  '.composer[data-disabled=\'true\'] .prompt-glyph',
  '.composer[data-disabled=\'true\'] .composer-input::placeholder',
  '.draft-copy, .dlg-copy',
  '.draft-cancel, .dlg-later',
  '.draft-cancel:active, .dlg-later:active',
  '.opt',
  '.opt:disabled:not([aria-busy=\'true\']), .opt[aria-disabled=\'true\']',
  '.opt:disabled:not([aria-busy=\'true\']) .opt-glyph, .opt:disabled:not([aria-busy=\'true\']) .opt-idx, .opt:disabled:not([aria-busy=\'true\']) .opt-enter, .opt[aria-disabled=\'true\'] .opt-glyph, .opt[aria-disabled=\'true\'] .opt-idx, .opt[aria-disabled=\'true\'] .opt-enter',
  '.opt-glyph',
  '.opt-idx',
  '.opt-desc',
  '.opt-preview-toggle',
  '.opt-enter',
  '.opt-wait',
  '.sheet-foot',
  '.ask-envelope-more-heading',
  '.chat-empty-mark',
  '.chat-empty-title',
  '.chat-empty-copy',
  '.term-overlay-word',
  '.term-overlay-word--lost',
  '.term-retry',
  '.slash-name',
  '.slash-badge',
  '.slash-desc',
  '.shell-accounts .acct-win',
  '.shell-accounts .acct-pct',
  '.shell-accounts .acct-reset',
  '.shell-placeholder-mark',
  '.shell-placeholder-copy',
]);
const report = audit(ROOT);

/** How many palettes the auditor measured.
 *
 *  DERIVED, never typed. Sixteen assertions in this file said `toHaveLength(2)`
 *  meaning "measured in every theme", which was the same sentence as "measured
 *  in dark and light" right up until the moment it wasn't. Adding ten palettes
 *  turned all sixteen red while the thing they check — that a rule is grounded
 *  in EVERY palette rather than slipping into the uncovered census — had not
 *  changed at all. A count that tracks the palettes says what was meant. */
// NO FALLBACK. A `byName === undefined ? 2 : …` default here would silently
// drop sixteen assertions from "every palette" back to "two" the moment the
// auditor's shape changed — which is the exact failure this constant was
// introduced to fix, re-armed as a convenience. Reading through throws if the
// shape goes, and throwing is the correct outcome.
const THEME_COUNT = Object.keys(report.themes.byName).length + 1; // + :root, which has no block

/** The rows measured for ONE rule, one per palette.
 *
 *  A row's label is `<PALETTE> <key><context suffix>`, and the key is the
 *  SELECTOR alone now (`ruleKey`, design/audit.mjs). `endsWith(key)` used to
 *  be an identity because the file prefix made it one; it is not any more —
 *  `.acct-pool` is a suffix of `.sheet-panel .acct-pool` too, and the first
 *  assertion to meet the shorter key counted 24 rows where it wanted 12. No
 *  palette name contains a space, so the leading one is dropped and the
 *  remainder compared WHOLE.
 *
 *  `\s+`, not one space: `DARK ` and `LIGHT` are PADDED to a common width for
 *  the gate's printed column, so two of the twelve rows carry a second space
 *  and an `indexOf(' ')` split left them starting with it — 10 rows where the
 *  assertion wanted 12, which is how this was measured. */
const rowsFor = (key: string): typeof report.measured =>
  report.measured.filter((m) => m.label.replace(/^\S+\s+/, '') === key);
const { DARK, LIGHT } = loadThemes(ROOT);
const THEMES: readonly (readonly [string, Record<string, string>])[] = [
  ['DARK ', DARK],
  ['LIGHT', LIGHT],
];
const live = runGate();
const out = live.stdout;

/** "PASS 4.58 (min 4.5) LIGHT ask header chip / accent-tint #0E7B3F on #DFF2E5" */
const measured = (label: string): { ratio: number; min: number } => {
  const line = out.split('\n').find((l) => l.includes(label));
  if (line === undefined) throw new Error(`contrast gate measures no pair matching "${label}"`);
  const [, r, min] = /^\w+\s+([\d.]+)\s+\(min ([\d.]+)\)/.exec(line.trim()) ?? [];
  return { ratio: Number(r), min: Number(min) };
};

describe('the gate command', () => {
  it('passes every pair it measures', () => {
    expect(out).not.toMatch(/^FAIL/m);
    expect(out).toMatch(/\nALL \d+ PASS/);
  });

  // Docs run the gate standalone (`… && node design/contrast-check.mjs`), so
  // the exit status — not just the printed summary — has to carry the verdict.
  // A gate that prints "2 FAILURES" and exits 0 is a gate no chain can trip on.
  it('exits 0 when every pair passes', () => {
    expect(live.status).toBe(0);
  });

  it('measures far more than the 94 token pairs it used to', () => {
    const n = Number(/\nALL (\d+) PASS/.exec(out)?.[1]);
    expect(n).toBeGreaterThan(200);
  });

  it('names every stylesheet it read, so a missing one is visible in the output', () => {
    for (const rel of report.sheets) expect(out).toContain(rel);
  });
});

// ── mutation proofs ─────────────────────────────────────────────────────────
// Each case is a route that HAS been used to get a live WCAG failure past this
// gate, or that a reviewer measured as still open. They run the real gate
// binary against a mutated copy of the real tree, so nothing here can pass by
// the test and the gate disagreeing about what the auditor does.
// Each case copies the tree and runs the whole gate, which took 4.2 to 4.9 s a case on a CI shard against vitest's 5 s
// default (measured on PR #2146, where one of them timed out at 5.4 s once the Waiting on you sheet joined the audit), so
// the budget is stated here, not left to the default.
describe('the gate fails a mutated tree', { timeout: 30_000 }, () => {
  let lastTree: string | undefined;

  const expectFail = (rel: string, mutate: (s: string) => string): string => {
    const dir = gateTree();
    lastTree = dir;
    edit(dir, rel, mutate);
    const r = runGate(dir);
    expect(r.stdout).toMatch(/^FAIL/m);
    expect(r.status).not.toBe(0);
    return r.stdout;
  };

  it('a token in tokens.css is retuned below the floor', () => {
    // Proves the gate PARSES tokens.css rather than carrying a copy of it:
    // there is no hex in design/ left to mutate.
    expectFail('../ui/src/styles/tokens.css', (s) => s.replace('--ink-primary:   #ECF0EC', '--ink-primary:   #151815'));
  });

  it('a rule takes the finding-1 shape (paper ink on the dark well)', () => {
    // gates #1, the BLOCKER: --ink-secondary on --bg-well is 2.44 in light.
    const o = expectFail('src/session/chat.css', (s) =>
      s.replace('.pr-check-names { color: var(--status-dead-text);', '.pr-check-names { color: var(--ink-secondary); background: var(--bg-well);'));
    expect(o).toMatch(/FAIL.*LIGHT \.pr-check-names/);
  });

  it('the finding-1 shape is hidden in src/styles/base.css', () => {
    // verify2-css P3: base.css was absent from the auditor's SHEETS list, so a
    // rule with this exact shape passed green. Stylesheets are DISCOVERED now.
    const o = expectFail('src/styles/base.css', (s) =>
      s.replace('::selection {', '.base-mutant { color: var(--ink-secondary); background: var(--bg-well); }\n::selection {'));
    expect(o).toMatch(/FAIL.*LIGHT \.base-mutant/);
  });

  it('a markdown CALLOUT VARIANT rebinds its tint to the well', () => {
    // verify2-css P1, the exact escape the previous auditor could not see: the
    // five variants set no `color`, so a hand-written DECLARED_PAIRS list was
    // the only thing measuring them and it was a literal copy. Now the base
    // rule is re-measured once per variant.
    const o = expectFail('../ui/src/components/prose.css', (s) =>
      s.replace(
        "[data-callout='warning']   { --callout-hue: var(--status-attention-text); --callout-tint: var(--status-attention-tint); }",
        "[data-callout='warning']   { --callout-hue: var(--status-attention-text); --callout-tint: var(--bg-well); }",
      ));
    expect(o).toMatch(/FAIL.*LIGHT \.msg-assist \.callout \[as .*warning/);
  });

  it("a callout variant's label hue is made invisible against its own tint", () => {
    // The second half of P1: `--callout-hue: var(--status-attention-tint)`
    // paints the ::before label the same colour as the panel behind it (1.00).
    const o = expectFail('../ui/src/components/prose.css', (s) =>
      s.replace(
        "[data-callout='warning']   { --callout-hue: var(--status-attention-text);",
        "[data-callout='warning']   { --callout-hue: var(--status-attention-tint);",
      ));
    expect(o).toMatch(/FAIL.*\.msg-assist \.callout::before \[as .*warning/);
  });

  // ── the three spellings that forged the "unforgeable" claim ───────────────
  // verify3-css P1. The variant check used to compare whole selector STRINGS
  // with startsWith, so each of these reintroduced the reported 2.44:1 blocker
  // — --ink-secondary body ink on the light-theme well — with the gate printing
  // ALL 234 PASS and exiting 0. Every one is an ordinary way to write CSS; the
  // grouped one is how anybody writes two variants that share a tint, and the
  // tree already groups selectors for exactly that (`.dot--busy, .dot--attention`).
  const CALLOUT_BEFORE = '.msg-assist .callout::before {';
  const forge = (rule: string): ((s: string) => string) =>
    (s) => s.replace(CALLOUT_BEFORE, `${rule}\n${CALLOUT_BEFORE}`);

  it.each([
    [
      'GROUPED with a second variant',
      ".msg-assist .callout[data-callout='warning'], .msg-assist .callout[data-callout='caution'] { --callout-tint: var(--bg-well); }",
    ],
    [
      'given an extra ancestor',
      ".msg-assist .md-body .callout[data-callout='warning'] { --callout-tint: var(--bg-well); }",
    ],
    [
      "qualified on the variant's ancestor",
      ".msg-assist[data-md] .callout[data-callout='warning'] { --callout-tint: var(--bg-well); }",
    ],
    [
      'written without the ancestor at all',
      ".callout[data-callout='rogue'] { --callout-tint: var(--bg-well); }",
    ],
  ])('a callout variant %s still cannot hide the well', (_n, rule) => {
    const o = expectFail('../ui/src/components/prose.css', forge(rule));
    expect(o).toMatch(/FAIL\s+2\.44 .*LIGHT \.msg-assist \.callout \[as /);
    expect(o).toMatch(/FAIL\s+2\.44 .*LIGHT \.msg-assist \.callout::before \[as /);
  });

  it('a callout variant hides the well from ANOTHER stylesheet', () => {
    // The same-file filter was a filter, not a fact: a component sheet
    // retinting a primitive is ordinary, and the browser does not care which
    // file a custom property was rebound in.
    const o = expectFail('src/fleet/fleet.css', (s) =>
      `${s}\n.msg-assist .callout[data-callout='crossfile'] { --callout-tint: var(--bg-well); }\n`);
    expect(o).toMatch(/FAIL\s+2\.44 .*LIGHT \.msg-assist \.callout \[as \.msg-assist \.callout\[data-callout='crossfile'\]\]/);
  });

  it("a pseudo-element spells its host differently from the rule that paints it", () => {
    // The same string comparison, one function down: the ::before host was
    // looked up by exact `file selector` key, so a pseudo hanging off a
    // differently-spelled host was silently unmeasured.
    const o = expectFail('../ui/src/components/prose.css', (s) =>
      `${s}\n.msg-assist .md-body .callout::before { color: var(--callout-tint); }\n`);
    expect(o).toMatch(/FAIL\s+1\.00 .*\.msg-assist \.md-body \.callout::before/);
  });

  // ── the value the browser paints, not the first one written ───────────────
  // verify3-css P2. `declOf` took the FIRST matching declaration; CSS applies
  // the LAST. `background: <fallback>; background: var(--x)` is the standard
  // progressive-enhancement idiom, so this was one ordinary rule away from
  // auditing every duplicated property against a value nothing paints.
  it.each([
    [
      'a duplicated `background` — the second one is what paints',
      '.e7-mutant { color: var(--ink-secondary); background: var(--bg-surface); background: var(--bg-well); }',
      /FAIL\s+2\.44 .*LIGHT \.e7-mutant/,
    ],
    [
      'a duplicated `color` — the second one is what paints',
      '.e7b-mutant { background: var(--bg-well); color: var(--ink-on-well); color: var(--ink-secondary); }',
      /FAIL\s+2\.44 .*LIGHT \.e7b-mutant/,
    ],
    [
      'a duplicated `opacity` — the second one is what fades',
      '.e10-mutant { opacity: 1; opacity: 0.72; }',
      /unregistered fade \.e10-mutant 0\.72/,
    ],
    [
      '`background: none` reset, then a `background-color` longhand',
      '.e1-mutant { color: var(--ink-secondary); background: none; background-color: var(--bg-well); }',
      /FAIL\s+2\.44 .*LIGHT \.e1-mutant/,
    ],
  ])('the gate measures %s', (_n, rule, want) => {
    expect(expectFail('src/session/chat.css', (s) => `${s}\n${rule}\n`)).toMatch(want);
  });

  // ── the VARIANT SHAPE, not the four spellings of it ───────────────────────
  // final2-gates F1, the MAJOR: `contextsFor` returned only the base unless the
  // base declared custom properties, and then admitted only variants that
  // REBOUND one of them. A variant that overrode `color` directly was never
  // measured — which is how `.code-block-copy:hover,
  // .code-block-copy[data-copied]` shipped 11px uppercase mono text at 3.03:1
  // in the light theme with this gate printing ALL 234 PASS.
  //
  // Three rounds have each closed one spelling of "variant". These are the
  // other ways the SHAPE occurs, enumerated with the auditor's own exports
  // rather than from memory, and each one is a route that was green before this
  // commit. Every mutant reintroduces the same reported blocker (--ink-secondary
  // on the light-theme well, 2.44) so nothing here can pass by measuring
  // something else.
  it.each([
    [
      'overrides `color` on a :hover of a self-grounded rule',
      'src/session/chat.css',
      '.pr-body-preview:hover { color: var(--ink-secondary); }',
      /FAIL\s+2\.44 .*LIGHT \.pr-body-preview \[as \.pr-body-preview:hover\]/,
    ],
    [
      'overrides `color` from ANOTHER stylesheet',
      'src/fleet/fleet.css',
      ".pr-body-preview[data-x] { color: var(--ink-secondary); }",
      /FAIL\s+2\.44 .*LIGHT \.pr-body-preview \[as \.pr-body-preview\[data-x\]\]/,
    ],
    [
      'swaps only the GROUND under an inherited ink',
      'src/session/chat.css',
      '.metachip.is-rogue { background: var(--bg-well); }',
      /FAIL\s+2\.44 .*LIGHT \.metachip \[as \.metachip\.is-rogue\]/,
    ],
    [
      'restates the WHOLE selector a second time, colour only',
      'src/session/chat.css',
      '.pr-body-preview { color: var(--ink-secondary); }',
      /FAIL\s+2\.44 .*LIGHT \.pr-body-preview \[as \.pr-body-preview\]/,
    ],
    [
      'restates the whole selector a second time, ground only',
      'src/session/chat.css',
      '.metachip { background: var(--bg-well); }',
      /FAIL\s+2\.44 .*LIGHT \.metachip \[as \.metachip\]/,
    ],
    [
      'splits the ink and the ground across two rules with the SAME qualifier',
      'src/session/chat.css',
      '.metachip:hover { color: var(--ink-secondary); }\n.metachip:hover { background: var(--bg-well); }',
      /FAIL\s+2\.44 .*LIGHT \.metachip \[as \.metachip:hover \+ \.metachip:hover\]/,
    ],
    [
      'is a DESCENDANT of a self-grounded rule its own selector names',
      '../ui/src/components/prose.css',
      '.msg-assist pre .rogue { color: var(--ink-secondary); }',
      /FAIL\s+2\.44 .*LIGHT \.msg-assist pre \.rogue \[in \.msg-assist pre\]/,
    ],
  ])('a rule that %s cannot hide the well', (_n, rel, rule, want) => {
    expect(expectFail(rel as string, (s) => `${s}\n${rule}\n`)).toMatch(want);
  });

  it('the live rule the MAJOR was found in is measured, in both themes', () => {
    // Not a mutation — a pin on the live tree, because the defect was that
    // NOTHING measured this rule. Both rows must exist and both must clear 4.5:
    // the label is --fs-2xs (11px) uppercase mono, so it is body text.
    const rows = report.measured.filter((m) =>
      m.label.includes('.code-block-copy [as .code-block-copy:hover, .code-block-copy[data-copied]]'));
    expect(rows).toHaveLength(THEME_COUNT);
    for (const r of rows) {
      expect(r.floor).toBe(4.5);
      expect(r.detail).toContain('var(--accent-on-well)');
      expect(r.ratio, r.label).toBeGreaterThanOrEqual(4.5);
    }
  });

  it('retuning --accent-on-well back to the theme accent fails the gate', () => {
    // The bind between the fix and the gate: --accent flips with the theme and
    // the light one is tuned for paper, so on the well bar it is 3.03. If
    // anybody "simplifies" this token away, the gate says so.
    const o = expectFail('../ui/src/components/prose.css', (s) =>
      s.replace('color: var(--accent-on-well);\n    border-color: color-mix(in srgb, var(--accent-on-well) 40%, transparent);',
        'color: var(--accent);\n    border-color: color-mix(in srgb, var(--accent) 40%, transparent);'));
    expect(o).toMatch(/FAIL\s+3\.0\d .*LIGHT \.code-block-copy \[as \.code-block-copy:hover/);
  });

  // ── background-image: read, or fail loudly. Never skipped ─────────────────
  // final2-gates F3. `bgOf` matched only `background` / `background-color`, so
  // a rule that painted its own opaque ground with a gradient and put
  // unreadable text on it was skipped SILENTLY — contradicting this file's own
  // claim that an unparsed paint is a FAIL and never a skip. There is no live
  // instance today; this is the hole the next gradient walks through, and the
  // design system already uses gradients (.attach-strip, .md-table-wrap,
  // .skel-line).
  it.each([
    ['the `background-image` longhand', '.forge-bgimg { color: var(--ink-secondary); background-image: linear-gradient(var(--bg-well), var(--bg-well)); }'],
    ['a url() image', '.forge-bgurl { color: var(--ink-secondary); background-image: url(x.png); }'],
    ['an image inside the `background` shorthand', '.forge-bgshort { color: var(--ink-secondary); background: linear-gradient(#fff, #fff); }'],
    ['an image ground introduced by a VARIANT', '.metachip.is-grad { background-image: linear-gradient(#fff, #fff); }'],
  ])('%s is an unmeasurable paint and therefore a FAILURE', (_n, rule) => {
    const o = expectFail('src/session/chat.css', (s) => `${s}\n${rule}\n`);
    expect(o).toMatch(/background-image .* is a paint that cannot be reduced to a colour/);
  });

  // ── CASE. CSS property names are ASCII case-insensitive; this file was not ──
  // final2-gates F2. `COLOR:` / `BACKGROUND:` / `OPACITY:` are declarations a
  // browser paints, and every one of them was invisible to declOf, bgOf and the
  // fade sweep — so the reported 2.44:1 blocker shape forged the whole gate to
  // ALL 234 PASS just by being written in uppercase. Nobody hand-writes
  // `COLOR:`, but "the gate reads a different stylesheet than the browser" is
  // the class, not the spelling.
  it.each([
    [
      'the blocker shape in UPPERCASE',
      '.forge-upper { COLOR: var(--ink-secondary); BACKGROUND: var(--bg-well); }',
      /FAIL\s+2\.44 .*LIGHT \.forge-upper/,
    ],
    [
      'the blocker shape in MiXeD case, longhand background',
      '.forge-mixed { CoLoR: var(--ink-secondary); Background-Color: var(--bg-well); }',
      /FAIL\s+2\.44 .*LIGHT \.forge-mixed/,
    ],
    [
      'an element fade spelled OPACITY',
      '.forge-op { OPACITY: 0.4; }',
      /unregistered fade \.forge-op 0\.4/,
    ],
    [
      'a whole animation spelled @KEYFRAMES with an UPPERCASE stop',
      '@KEYFRAMES forge-kf { FROM { OPACITY: 0.2; } to { opacity: 1; } }',
      /unregistered keyframe trough chat\.css forge-kf 0\.2/,
    ],
  ])('the gate reads %s exactly as a browser does', (_n, rule, want) => {
    expect(expectFail('src/session/chat.css', (s) => `${s}\n${rule}\n`)).toMatch(want);
  });

  it('an UPPERCASE stop cannot deepen an already-registered trough unseen', () => {
    // The subtlest half of F2: the registry key is `file name min`, so an
    // uppercase stop inside an animation that is ALREADY registered lowered the
    // real trough without changing the key — the registry stayed green over a
    // deeper dip. Both directions fire now: the new minimum is unregistered and
    // the old one is stale.
    const o = expectFail('src/session/chat.css', (s) =>
      s.replace('@keyframes working-dot {', '@keyframes working-dot { 10% { OPACITY: 0.05; }'));
    expect(o).toMatch(/unregistered keyframe trough chat\.css working-dot 0\.05/);
    expect(o).toMatch(/stale keyframes registry entry: chat\.css working-dot 0\.25/);
  });

  it('a new element fade is added with no contrast decision', () => {
    const o = expectFail('src/session/chat.css', (s) =>
      s.replace('.pr-check-names {', '.sess-meta-mutant { opacity: 0.72; }\n.pr-check-names {'));
    expect(o).toMatch(/unregistered fade \.sess-meta-mutant 0\.72/);
  });

  it('the same fade is spelled `opacity: 72%`', () => {
    // verify2-css P2: `Number('72%')` is NaN and the previous auditor FILTERED
    // NaN out of the fade set, so this shipped unregistered and unmeasured.
    const o = expectFail('src/session/chat.css', (s) =>
      s.replace('.pr-check-names {', '.sess-meta-mutant { opacity: 72%; }\n.pr-check-names {'));
    expect(o).toMatch(/unregistered fade \.sess-meta-mutant 0\.72/);
  });

  it('the same fade is spelled `opacity: 0.72 !important`', () => {
    // Same NaN hole; `!important` is already used in this audited file set.
    const o = expectFail('src/session/chat.css', (s) =>
      s.replace('.pr-check-names {', '.sess-meta-mutant { opacity: 0.72 !important; }\n.pr-check-names {'));
    expect(o).toMatch(/unregistered fade \.sess-meta-mutant 0\.72/);
  });

  it('a registered fade is deepened past the floor of a pair it composites', () => {
    // Retargeted in wave 2: this mutated legacy.css's 0.85 dot fade, and that
    // file retired when its rules became utilities. The mechanism is unchanged
    // — deepen a REGISTERED fade and the registry no longer vouches for the
    // measured value, so it reads as unregistered — so the case moves to the
    // one registered fade left in the audited set rather than being dropped.
    const o = expectFail('src/session/chat.css', (s) =>
      s.replace('  opacity: 0.6;\n  cursor: default;', '  opacity: 0.4;\n  cursor: default;'));
    expect(o).toMatch(/unregistered fade \.pending-actions \.pending-send-it:disabled 0\.4/);
  });

  it('an unregistered @keyframes opacity trough is introduced', () => {
    // The list of troughs was hand-typed and already wrong (dot-breathe 0.55
    // was missing from it), so the list is discovered and checked.
    const o = expectFail('../ui/src/styles/theme.css', (s) =>
      s.replace('@keyframes skel-shimmer {', '@keyframes mutant-fade { from { opacity: 0.2; } to { opacity: 1; } }\n@keyframes skel-shimmer {'));
    expect(o).toMatch(/unregistered keyframe trough theme\.css mutant-fade 0\.2/);
  });

  // ── the branches that say "the auditor could not measure this" ────────────
  // verify3-css P3. Every one of these was correct code with DECORATIVE
  // coverage: each could be replaced with a bare `continue` and all 145 tests
  // stayed green, and two of them are exactly the claims the round-3 report
  // makes in prose ("a gate FAILURE rather than a skip", "unregistered, stale
  // and non-literal stops are all gate failures"). A gate whose failure
  // branches are untested is not a gate — an unmeasurable thing must FAIL, and
  // that is the direction nothing was checking.
  it('an `opacity` the auditor cannot read as a number is a FAILURE, not a skip', () => {
    const o = expectFail('src/session/chat.css', (s) => `${s}\n.e11-mutant { opacity: var(--x-fade); }\n`);
    expect(o).toMatch(/\.e11-mutant: opacity "var\(--x-fade\)" is not a static value/);
  });

  it('a @keyframes stop the auditor cannot read as a number is a FAILURE, not a skip', () => {
    const o = expectFail('../ui/src/styles/theme.css', (s) =>
      s.replace('@keyframes skel-shimmer {', '@keyframes mutant-var { from { opacity: var(--x); } to { opacity: 1; } }\n@keyframes skel-shimmer {'));
    expect(o).toMatch(/@keyframes theme\.css mutant-var has an opacity stop that is not a static value/);
  });

  it('a translucent background with no GROUNDS entry is a FAILURE, not a skip', () => {
    // A rule whose fill is a wash cannot be measured without knowing what it
    // is washed OVER, and that is the one thing this file still hand-writes.
    // Skipping such a rule is how a translucent tint ships unmeasured.
    const o = expectFail('src/session/chat.css', (s) =>
      `${s}\n.e12-mutant { color: var(--ink-primary); background: color-mix(in srgb, var(--bg-well) 50%, transparent); }\n`);
    expect(o).toMatch(/\.e12-mutant: background .* is translucent and has no GROUNDS entry/);
  });

  it('a KEYFRAME_TROUGHS entry left behind by a renamed animation is a FAILURE', () => {
    // The stale direction for OPACITY_REGISTRY was pinned; the stale direction
    // for KEYFRAME_TROUGHS was not, so `keyframes: []` passed the whole suite.
    const o = expectFail('src/session/chat.css', (s) => s.replace('@keyframes tool-breathe {', '@keyframes tool-breathe-2 {'));
    expect(o).toMatch(/stale keyframes registry entry: chat\.css tool-breathe 0\.55/);
  });

  // The same sweep, run over EVERY failure branch in audit.mjs rather than the
  // four the review named: each `problems.push` was neutered in turn and each
  // `stale` direction set to []. Five more branches and three more stale
  // directions were green under that, so they are pinned here too.
  it('a PSEUDO-ELEMENT painting with a colour the auditor cannot resolve is a FAILURE', () => {
    // The colour of the ::before label, replaced — not prepended: declOf reads
    // the LAST declaration now, so a prepended one would be overwritten.
    const o = expectFail('../ui/src/components/prose.css', (s) =>
      s.replace('    color: var(--callout-hue);\n', '    color: var(--no-such-token);\n'));
    expect(o).toMatch(/\.msg-assist \.callout::before.*unknown custom property --no-such-token/);
  });

  it('an INHERITED_GROUNDS entry whose rule was renamed away is a FAILURE', () => {
    const o = expectFail('src/fleet/fleet.css', (s) =>
      s.replace('.proj-archived-body .sess-line:not(.sess-line--active) .sess-label {',
        '.proj-archived-body .sess-line:not(.sess-line--active) .sess-label-renamed {'));
    // Two branches, one mutation: the hand-written ground names a rule that is
    // gone, and the registry key is stale.
    expect(o).toMatch(/stale INHERITED_GROUNDS entry: no rule \.proj-archived-body/);
    expect(o).toMatch(/stale inherited registry entry: \.proj-archived-body/);
  });

  it('an INHERITED_GROUNDS rule that stops setting a colour of its own is a FAILURE', () => {
    // The whole point of the entry is that the GROUND is hand-written and the
    // COLOUR is read from the stylesheet. A rule that inherits its colour has
    // nothing left for the auditor to read, so the entry measures nothing.
    const o = expectFail('src/fleet/fleet.css', (s) =>
      s.replace('.proj-archived-body .sess-line:not(.sess-line--active) .sess-label {\n  color: var(--ink-secondary);',
        '.proj-archived-body .sess-line:not(.sess-line--active) .sess-label {\n  color: inherit;'));
    expect(o).toMatch(/INHERITED_GROUNDS \.proj-archived-body.* sets no colour of its own/);
  });

  it('an INHERITED_GROUNDS rule painting with an unresolvable colour is a FAILURE', () => {
    const o = expectFail('src/fleet/fleet.css', (s) =>
      s.replace('.proj-archived-body .sess-line:not(.sess-line--active) .sess-label {\n  color: var(--ink-secondary);',
        '.proj-archived-body .sess-line:not(.sess-line--active) .sess-label {\n  color: var(--no-such-token);'));
    expect(o).toMatch(/\.proj-archived-body.*unknown custom property --no-such-token/);
  });

  it('an OPACITY_REGISTRY pair the auditor cannot resolve is a FAILURE', () => {
    // The pairs are hand-written in audit.mjs, so the mutant goes there — the
    // gate tree carries its own copy of the auditor, which is the point.
    const o = expectFail('design/audit.mjs', (s) =>
      s.replace("[['running tool dot on a card', 'var(--status-busy)'", "[['running tool dot on a card', 'var(--no-such-token)'"));
    expect(o).toMatch(/\.tool-dot--run 0\.8 — running tool dot on a card: unknown custom property/);
  });

  it('a GROUNDS entry whose rule stopped being self-grounded is a FAILURE', () => {
    const o = expectFail('../ui/src/components/prose.css', (s) => s.replace('.code-block-copy {\n', '.code-block-copy-renamed {\n'));
    expect(o).toMatch(/stale grounds registry entry: \.code-block-copy /);
  });

  it('a SELF_GROUNDED_EXEMPT entry left behind by a renamed rule is a FAILURE', () => {
    const o = expectFail('src/session/chat.css', (s) => s.replace('.send-btn:disabled {\n', '.send-btn-renamed:disabled {\n'));
    expect(o).toMatch(/stale exempt registry entry: \.send-btn:disabled /);
  });

  it('a rule paints with a colour the auditor cannot resolve', () => {
    // The failure direction that matters most: an unparsed colour must be a
    // FAIL, never a silent skip.
    const o = expectFail('src/styles/base.css', (s) =>
      s.replace('  background: var(--bg-page);\n  color: var(--ink-primary);', '  background: CanvasText;\n  color: var(--ink-primary);'));
    expect(o).toMatch(/unparsed colour expression/);
  });

  it('the tint token and the solid it derives from are retuned apart', () => {
    // verify2-css P5: the 12% wash used to be written out in three stylesheets
    // and five test rows. Now tokens.css owns it and this pin binds the two
    // spellings of it together.
    const o = expectFail('../ui/src/styles/tokens.css', (s) =>
      s.replace('--status-dead-tint-solid: color-mix(in srgb, var(--status-dead) 12%, var(--bg-surface))',
        '--status-dead-tint-solid: color-mix(in srgb, var(--status-dead) 20%, var(--bg-surface))'));
    expect(o).toMatch(/dead-tint-solid/);
  });

  it('a registry entry is left behind pointing at a rule that is gone', () => {
    const o = expectFail('src/fleet/fleet.css', (s) => s.replace('.bell:disabled {\n  opacity: 0.35;', '.bell:disabled {\n  opacity: 1;'));
    expect(o).toMatch(/stale opacity registry entry: \.bell:disabled 0\.35/);
  });

  // The pin for the /tmp leak: the removal has to be observable from the NEXT
  // test, because a hook cannot be observed from inside the test it runs for.
  it('leaves no /tmp fixture behind', () => {
    expect(lastTree).toBeDefined();
    expect(existsSync(lastTree as string)).toBe(false);
    expect(madeTmp).toEqual([]);
    expect(removed.length).toBeGreaterThan(0);
  });
});

// ── labelled token pairs the design system promises ─────────────────────────
describe('token pairs the gate must keep measuring', () => {
  // 11px text (--fs-2xs) is body text, not a UI glyph: 4.5, not 3:1.
  it.each([
    'DARK  ask header chip / accent-tint',
    'LIGHT ask header chip / accent-tint',
    'DARK  preview toggle / sheet',
    'LIGHT preview toggle / sheet',
  ])('measures %s at the 4.5 body threshold', (label) => {
    const { ratio: r, min } = measured(label);
    expect(min).toBe(4.5);
    expect(r).toBeGreaterThanOrEqual(4.5);
  });

  // Originally the project-group header, which had no ground of its own, so
  // both of the things it put the attention hue behind sat on the bare page.
  // The dot (now .proj-card-attn, on a card surface) is a glyph at 3:1; the
  // projected-account line was 11px text at 4.5, which is why it took
  // --status-attention-TEXT — LIGHT's dot hue reads 3.58 on the page and would
  // fail the body threshold. Both pairs stay as defensive floors.
  it.each([
    ['DARK  attention dot / page', 3],
    ['LIGHT attention dot / page', 3],
    ['DARK  attention-text / page', 4.5],
    ['LIGHT attention-text / page', 4.5],
  ])('measures %s at the %s threshold', (label, floor) => {
    const { ratio: r, min } = measured(label);
    expect(min).toBe(floor);
    expect(r).toBeGreaterThanOrEqual(floor);
  });

  // The PR keycap's merged dot (Task 15) is a non-text graphical object, so
  // 3:1 — not the 4.5 body-text floor. Both themes clear 4.5 too (8.06 dark,
  // 5.93 light), so without pinning the min itself here, a mutant that
  // loosened the pair's threshold to 4.5 would still print PASS and survive.
  it.each([
    'DARK  pr-merged / raised',
    'LIGHT pr-merged / raised',
  ])('measures %s at the 3:1 UI threshold, not 4.5 body', (label) => {
    const { ratio: r, min } = measured(label);
    expect(min).toBe(3);
    expect(r).toBeGreaterThanOrEqual(3);
  });

  // THE EMPTY METER STAYS VISIBLE (T2c, D-6329). `Meter`'s track carries a 1px
  // inset ring in --ink-tertiary, because no edge token clears 3:1 on a card
  // in every palette (--edge-strong, the strongest, measures 1.43 to 2.15
  // over the twelve palettes and both grounds; the fill-on-track pairs say
  // nothing about a 0% bar). A non-text
  // mark, so 3:1, on the desk card's ground (--bg-raised) and the phone
  // card's (--bg-surface). Distinct from the 4.5 `ink-tertiary / raised`
  // text pairs, which `measured` would otherwise find first.
  it.each([
    'DARK  meter track outline / raised',
    'LIGHT meter track outline / raised',
    'DARK  meter track outline / surface',
    'LIGHT meter track outline / surface',
  ])('measures %s at the 3:1 UI threshold', (label) => {
    const { ratio: r, min } = measured(label);
    expect(min).toBe(3);
    expect(r).toBeGreaterThanOrEqual(3);
  });

  // Build 2, attention UX: the two-glyph rule's new `done` and `cleanup`
  // buckets (StatusDot's ✓ and ♻). Both dots are non-text graphical objects
  // on the same two grounds every other status dot is measured on — a
  // project card (--bg-surface) and the terminal lamp floor (--bg-well,
  // .sess-lamp) — so 3:1, not the 4.5 body floor.
  it.each([
    ['DARK  done dot / surface', 3],
    ['LIGHT done dot / surface', 3],
    ['DARK  done dot / lamp well', 3],
    ['LIGHT done dot / lamp well', 3],
    ['DARK  cleanup dot / surface', 3],
    ['LIGHT cleanup dot / surface', 3],
    ['DARK  cleanup dot / lamp well', 3],
    ['LIGHT cleanup dot / lamp well', 3],
  ])('measures %s at the %s UI threshold', (label, floor) => {
    const { ratio: r, min } = measured(label);
    expect(min).toBe(floor);
    expect(r).toBeGreaterThanOrEqual(floor);
  });

  // The `-text` half of each — a defensive floor at the 4.5 body threshold,
  // the same shape `attention-text` and `dead-text` already keep above, for
  // the day something paints a word rather than a dot with either token.
  it.each([
    ['DARK  done-text / surface', 4.5],
    ['LIGHT done-text / surface', 4.5],
    ['DARK  cleanup-text / surface', 4.5],
    ['LIGHT cleanup-text / surface', 4.5],
  ])('measures %s at the %s body threshold', (label, floor) => {
    const { ratio: r, min } = measured(label);
    expect(min).toBe(floor);
    expect(r).toBeGreaterThanOrEqual(floor);
  });
});

// ── the arithmetic ──────────────────────────────────────────────────────────
describe('the auditor itself', () => {
  // Ratios the team computed by hand, over three years of tokens.css comments.
  // If the parser or the maths drifts, these move first.
  it.each([
    ['ink-tertiary on the light well', 'var(--ink-tertiary)', ['var(--bg-well)'], LIGHT, 3.167],
    ['dark violet on the LIGHT raised', '#C7A7F4', ['var(--bg-raised)'], LIGHT, 1.746],
    ['pr-merged on raised, dark', 'var(--pr-merged)', ['var(--bg-raised)'], DARK, 8.057],
    ['pr-merged on raised, light', 'var(--pr-merged)', ['var(--bg-raised)'], LIGHT, 5.932],
    ['ink-tertiary on raised, dark', 'var(--ink-tertiary)', ['var(--bg-raised)'], DARK, 5.27],
    ['ink-tertiary on raised, light', 'var(--ink-tertiary)', ['var(--bg-raised)'], LIGHT, 4.864],
    // alpha compositing: the EXIT pill is 12% --status-dead over a card
    ['dead-text on the EXIT pill', 'var(--status-dead-text)', ['var(--bg-surface)', 'var(--status-dead-tint)'], DARK, 5.884],
  ])('reproduces the hand-computed %s', (_n, fg, bg, theme, want) => {
    expect(ratio(fg as string, bg as string[], theme as Record<string, string>)).toBeCloseTo(want as number, 2);
  });

  it('resolves var() chains rather than only literals', () => {
    // --pr-merged -> --acct-violet -> a hex, per theme.
    expect(resolveColor('var(--pr-merged)', DARK)).toEqual(resolveColor('#C7A7F4', DARK));
    expect(resolveColor('var(--pr-merged)', LIGHT)).toEqual(resolveColor('#6D3FB4', LIGHT));
  });

  it.each(THEMES)('%s mixes colour in PREMULTIPLIED alpha, per CSS Color 5', (_n, theme) => {
    // color-mix(in srgb, C p%, transparent) is C at p% alpha — NOT p% of C's
    // channels at p% alpha, which is a colour 1-p of the way to black. The
    // first auditor interpolated raw channels and got the second answer, which
    // is why --status-dead-tint could not be expressed as a mix at all.
    const dead = resolveColor('var(--status-dead)', theme);
    const wash = resolveColor('color-mix(in srgb, var(--status-dead) 12%, transparent)', theme);
    for (const i of [0, 1, 2]) expect(wash[i]).toBeCloseTo(dead[i] as number, 6);
    expect(wash[3]).toBeCloseTo(0.12, 6);
  });

  it.each(THEMES)('%s binds --status-dead-tint-solid to the translucent tint it derives from', (_n, theme) => {
    // verify2-css P5. Nothing used to hold the 12% and the base hue together:
    // the three surfaces that needed the pre-composited value wrote the mix
    // out in full, so retuning tokens.css silently diverged from all three.
    const composited = over(resolveColor('var(--status-dead-tint)', theme), resolveColor('var(--bg-surface)', theme));
    expect(resolveColor('var(--status-dead-tint-solid)', theme)).toEqual(composited);
  });

  it('refuses to silently pass a colour it cannot parse', () => {
    expect(() => resolveColor('CanvasText', DARK)).toThrow(/unparsed colour/);
    expect(() => resolveColor('var(--no-such-token)', DARK)).toThrow(/unknown custom property/);
  });

  it('reads BOTH theme blocks out of tokens.css, not a copy of them', () => {
    expect(DARK['--bg-surface']).toBe('#141715');
    expect(LIGHT['--bg-surface']).toBe('#FFFFFF');
    // The light block is an override: values it does not re-declare fall
    // through from :root. --bg-well IS re-declared (deliberately still dark);
    // the syntax palette is not.
    expect(LIGHT['--bg-well']).toBe('#141715');
    expect(LIGHT['--syn-comment']).toBe(DARK['--syn-comment']);
  });

  it.each([
    ['0.72', 0.72],
    ['.72', 0.72],
    ['72%', 0.72],
    ['0.72 !important', 0.72],
    ['72% !important', 0.72],
    ['1', 1],
    ['0', 0],
    ['var(--x)', null],
    ['calc(1 - 0.28)', null],
  ])('reads `opacity: %s` as %s', (raw, want) => {
    expect(opacityNumber(raw as string)).toBe(want);
  });

  it.each([
    // body, prop, the value the BROWSER ends up with
    ['color: var(--a)', 'color', 'var(--a)'],
    ['color: var(--a); color: var(--b)', 'color', 'var(--b)'],
    ['color: var(--a); color: var(--b); color: var(--c)', 'color', 'var(--c)'],
    ['opacity: 1; opacity: 0.72', 'opacity', '0.72'],
    // A longer property name is not a declaration of the shorter one.
    ['background-image: url(x)', 'background', null],
    ['-webkit-background: red', 'background', null],
    ['border-color: red', 'color', null],
    // Property names are ASCII case-insensitive (CSS Syntax 3 §3.1) …
    ['COLOR: var(--a)', 'color', 'var(--a)'],
    ['CoLoR: var(--a); color: var(--b)', 'color', 'var(--b)'],
    ['color: var(--a); COLOR: var(--b)', 'color', 'var(--b)'],
    ['OPACITY: 0.4', 'opacity', '0.4'],
    // … but CUSTOM property names are NOT (CSS Variables 1 §2), so the fold
    // must stop at `--`. Reading `--Callout-Tint` as `--callout-tint` would
    // make the auditor measure a token the browser never resolves.
    ['--Callout-Tint: var(--a)', '--callout-tint', null],
    ['--callout-tint: var(--a)', '--callout-tint', 'var(--a)'],
  ])('declOf(%s, %s) is the LAST declaration: %s', (body, prop, want) => {
    expect(declOf(body as string, prop as string)).toBe(want);
  });

  it.each([
    // `background` and `background-color` write ONE cascaded value, so the
    // answer is source order — neither is the other's fallback.
    ['background: none; background-color: var(--bg-well)', 'var(--bg-well)'],
    ['background-color: var(--bg-well); background: none', 'none'],
    ['background: var(--bg-surface); background: var(--bg-well)', 'var(--bg-well)'],
    ['background-color: var(--a); background-color: var(--b)', 'var(--b)'],
    ['color: red', null],
    ['background-image: url(x); background-position: 0 0', null],
    ['BACKGROUND: var(--bg-well)', 'var(--bg-well)'],
    ['Background-Color: var(--bg-well)', 'var(--bg-well)'],
  ])('bgOf(%s) is %s', (body, want) => {
    expect(bgOf(body as string)).toBe(want);
  });

  it('resolves colour functions however they are cased', () => {
    // `VAR()`, `RGB()`, `COLOR-MIX(IN SRGB, …)` are all functions a browser
    // evaluates; the token name inside stays case-sensitive.
    expect(resolveColor('VAR(--bg-well)', DARK)).toEqual(resolveColor('var(--bg-well)', DARK));
    expect(resolveColor('RGBA(255, 0, 0, 0.5)', DARK)).toEqual([255, 0, 0, 0.5]);
    expect(resolveColor('COLOR-MIX(IN SRGB, #FFFFFF 50%, #000000)', DARK))
      .toEqual(resolveColor('color-mix(in srgb, #FFFFFF 50%, #000000)', DARK));
    expect(() => resolveColor('var(--BG-WELL)', DARK)).toThrow(/unknown custom property/);
  });

  it('finds both theme blocks however the selectors are cased', () => {
    // blockBody used indexOf, so `:ROOT` — a selector browsers match — read as
    // "no :root block" and threw at gate time.
    const tokens = readFileSync(path.join(ROOT, '../ui/src/styles/tokens.css'), 'utf8')
      .replace(/\/\*[\s\S]*?\*\//g, '');
    expect(blockBody(tokens.replace(':root {', ':ROOT {'), ':root')).toBe(blockBody(tokens, ':root'));
  });

  it('exposes exactly the report shape the types promise', () => {
    // The .d.mts beside audit.mjs is hand-written, i.e. a drift risk of the
    // same class as everything else here. This is the runtime check on it.
    expect(Object.keys(report).sort()).toEqual(
      ['counts', 'fades', 'measured', 'problems', 'sheets', 'stale', 'themes', 'troughs', 'uncovered'],
    );
    expect(Object.keys(report.stale).sort()).toEqual(
      ['exempt', 'grounds', 'inherited', 'keyframes', 'opacity'],
    );
    expect(Object.keys(report.counts).sort()).toEqual(
      ['descendant', 'faded', 'inherited', 'keyframes', 'pseudo', 'rules', 'selfGrounded',
        'selfGroundedContexts', 'uncovered'],
    );
  });
});

// ── stylesheet discovery ────────────────────────────────────────────────────
describe('every stylesheet under src/ is audited', () => {
  it('discovers them from disk rather than from a list', () => {
    // verify2-css P3: src/styles/base.css was missing from a hardcoded SHEETS
    // array, which exempted it from BOTH audits while the array looked
    // complete. A list of files is the same drift class as a list of colours.
    // Both packages: the app's own stylesheets AND @ccrc/ui's. A gate that
    // walked only this package would measure the app against a palette it
    // could not see — the same "fresh unbound copy" failure, reached by moving
    // a directory instead of pasting a table.
    //
    // THE TWO HALVES ARE PINNED DIFFERENTLY, ON PURPOSE.
    //
    // The APP's stylesheets are a CLOSED set — every file of APP_SHEETS below
    // (docs.css among them, the native Docs reader's), and one more is an
    // architectural event worth a test edit. They stay an exact literal.
    //
    // @ccrc/ui's are OPEN: the design system gains a stylesheet every time it
    // gains a component, because each component's CSS is colocated with it.
    // Appending a filename here per component would convert a discovered set
    // back into a hand-kept list — the exact drift class the comment above
    // describes, arrived at one well-meant edit at a time. So this half is
    // RE-DERIVED from an independent walk of ui/src: a walk that disagrees
    // with the auditor's own discovery still reds, and a stylesheet the
    // auditor somehow skipped is still caught, but a NEW component costs no
    // edit here.
    const uiCss = (dir: string): string[] =>
      readdirSync(dir, { withFileTypes: true }).flatMap((e) =>
        e.isDirectory()
          ? uiCss(path.join(dir, e.name))
          : e.name.endsWith('.css')
            ? [path.relative(ROOT, path.join(dir, e.name)).split(path.sep).join('/')]
            : [],
      );
    const APP_SHEETS = [
      'src/docs/artifact/artifact.css', // the artifact launch sheet (X5 A5.2): layout and the tap floor only, no colour of its own
      'src/docs/docs.css',
      'src/docs/docsDrawer.css', // the session drawer's sizing chain (session drawer wave 2): layout only, no colour of its own
      'src/docs/export/export.css', // Export's own chrome (W5 Export): never imported by the app; read into every export's <style>
      'src/face/splash.css', // the splash (Overlord face Task 9): a still layer on --bg-page, tokens only
      'src/fleet/archiveUnownedWork.css', // the Archive's Work no session owns section (desktop polish H4, D-8828): layout and ink only, every ink on the Section card's --bg-surface (or the head's --bg-page)
      'src/fleet/firstRun.css', // the first-run panel and the /setup page (effortless install wave 10): every ink beside its ground, the page's --bg-page or a step's --bg-surface
      'src/fleet/fleet.css',
      'src/flows/flows.css', // the Flows screen (flows design 2026-11-19 §9): the outline row's rail and the prompt field, self-grounded on --bg-raised
      'src/fleet/programmeBox.css', // a programme as a box in its project card (Task G2): the frame, the kicker, the hues
      'src/ledgers/ledgers.css',  // the Waiting on you list and the item view (desktop-polish PL5a, D-7712): pills and the programme band
      'src/ledgers/migration.css',  // the migration map and report bodies' structure lists (D-8186): spacing and wrapping only, no colour
      'src/ledgers/programmeRuns.css', // the programme screen's Runs & claims tab (desktop polish wave 235): the tab on --bg-page, each panel on --bg-surface, every ink under the panel that names its ground
      'src/ledgers/programmeWork.css', // the programme screen's header, tabs, goals panel and Work map (desktop polish wave 234): every ink under a root that names its ground
      'src/kit/kit.css', // the Kit place (Kit W1 B1): every ink beside its ground, the page's --bg-page or a card's --bg-surface
      'src/labels/labels.css', // the label cards on Waiting on you (Overlord W2, the label queue): the section on --bg-page and each card on --bg-raised, self-grounded
      'src/inspector/inspector.css', // the inspector's shared sections (W2 Task S8, D-5474); layout only
      'src/inspector/overview.css', // the session overview card (overview card waves B and C): layout, the chat's own --bg-page and edge; one ink, the phone's handle, beside its own ground
      'src/overlord/overlord.css', // the Overlord's place (Overlord W1 home B): every ink beside its ground, the page's or a card's --bg-surface
      'src/overlord/overlordChat.css', // the Overlord's chat (Overlord W1 chat): `.oc-chat` sets its own --bg-page and ink, and every rule names it
      'src/readerLab/readerLab.css', // the reader lab page (reader lab plan, Task 10): layout only, no colour of its own
      'src/screens/run-find.css', // the run board's search (D-8072): layout and ink only, grounded on --bg-page
      'src/screens/run-detail.css', // one run's page (D-8072): layout and ink only, grounded on --bg-page
      'src/accounts/models-sheet.css', // the Models sheet (model-class-advance R4): the body on --bg-sheet and each card on --bg-raised, self-grounded
      'src/fleet/group-abandon.css', // the group abandon sheet (D-8074): layout and ink only, on .abandon-sheet's own ground (fleet.css); the refusal ink is .abandon-sheet .abandon-error's
      'src/fleet/landing-line.css', // one project's landing line on its card and the withdraw sheet (landing order wave 5k, D-9129): every ink on --bg-surface, set beside it
      'src/screens/programme-card.css', // the programme cards, quiet fold and Finished (D-8075): layout and ink only, every ink on its own --bg-surface
      'src/screens/run-close.css', // Advanced's lane rows (D-8077): grounded on --bg-surface by the row and the sheet's own rule, ink only
      'src/screens/stuck-band.css', // the Stuck band (D-8074): layout and ink only; the band is grounded on --bg-page, its heads and rows on --bg-surface
      'src/screens/digest.css',   // the daily digest screen (D-5300)
      'src/screens/settings/settings.css', // Settings' frame (R2b1, D-5504); one ink since R2b2: `.settings-when`
      'src/review/review.css', // the draft review page, a separate document (SEPARATE_DOCUMENTS): walked and read by every structural check, left out of the console-palette measurement only
      'src/session/chat.css',
      'src/session/history-timeline.css', // the History sheet's timeline (desktop polish wave 230): self-grounded on --bg-sheet, its opened panel on --bg-raised
      'src/session/pasteChips.css', // the composer's paste-chip row (desktop-polish wave 169): grounded on --bg-raised; its controls' ink is measured in the browser leg
      'src/skins/instrument/instrument.css', // Instrument's shell (W2 Task S9, D-5472): the top bar door's tooltip is self-grounded
      'src/skins/refined/refined.css',       // W2 Task S2b: header-only until S4b
      'src/styles/base.css',
      'src/styles/shell.css',
    ];
    const expected = [...uiCss(path.join(ROOT, '..', 'ui', 'src')), ...APP_SHEETS].sort();
    expect(expected.length).toBeGreaterThan(APP_SHEETS.length); // the walk found ui at all
    expect(report.sheets).toEqual(expected);
  });

  // The skins' own sheets exist before they hold a rule (W2 Task S2b creates
  // each with only its header, so the element guard has a sheet to find in
  // each skin; S4b and S9 fill them). Exact, both ways: a listed sheet that
  // gains a rule leaves this list, and is then held to the vacuity check.
  // refined.css left this list with its first rules (W2 Task S7c, the session chrome; layout only), and
  // instrument.css with its (W2 Task S9, the shell). The case stays for the next skin's sheet.
  const HEADER_ONLY: string[] = [];

  it.each(stylesheets(ROOT).filter((rel) => !HEADER_ONLY.includes(rel)))('parses rules out of %s', (rel) => {
    expect(rulesOf(ROOT, rel).length).toBeGreaterThan(0);
  });

  it.each(HEADER_ONLY)('%s is walked, holds its header comment and no rule yet', (rel) => {
    expect(stylesheets(ROOT)).toContain(rel);
    expect(rulesOf(ROOT, rel)).toEqual([]);
    expect(readFileSync(path.join(ROOT, rel), 'utf8')).toMatch(/^\/\*[\s\S]*\*\/\s*$/);
  });

  it('finds a non-trivial number of rules and self-grounded pairs', () => {
    // A parser that silently matched nothing would make every case here
    // vacuously green — the exact shape of a fake gate.
    expect(report.counts.rules).toBeGreaterThanOrEqual(400);
    expect(report.counts.selfGrounded).toBeGreaterThanOrEqual(50);
    // ROUTE 3 IS SHRINKING, and that is a migration outcome rather than a
    // parser fault. This floor was 3 while `.sess-hold-input::placeholder` and
    // `.proj-search::placeholder` existed; both left when those fields became
    // @ccrc/ui's `TextInput`, whose placeholder ink is now the utility
    // `placeholder:text-ink-tertiary` — measured, but by
    // `utility-pairs.test.ts`, not by this parser. Lowered to the honest 2
    // rather than padded, for the reason the wave-2 plan gives about the gate's
    // own total: a drop is the correct outcome, not a regression to paper over.
    //
    // The anti-vacuity job this line does is nearly spent, though: the three
    // ::placeholder rules left are chat.css's, and when the composer migrates
    // this count reaches 1. The assertions above and below are what will still
    // catch a parser that matches nothing.
    expect(report.counts.pseudo).toBeGreaterThanOrEqual(2);
    expect(report.measured.length).toBeGreaterThanOrEqual(120);
  });

  it('reports no structural problem', () => {
    expect(report.problems).toEqual([]);
  });

  // ── the census of what the auditor cannot measure ─────────────────────────
  // The through-line of every forge this gate has survived is the same: it
  // measures the shapes someone thought of, and CSS has more shapes than that.
  // So the audit computes its own blind spot instead of describing it, and this
  // is the bind on the description: `uncovered` must be EXACTLY the rules whose
  // ground cannot be recovered from the stylesheets. Re-derived here from the
  // primitives, independently of how audit() partitions them — if a rule that
  // names a painter, or restates a painter's subject, ever lands in the census
  // again (which is what the MAJOR was), this fails.
  describe('the uncovered census', () => {
    // The census is of the rules measured against the console's palettes, so a SEPARATE_DOCUMENTS sheet is not in it.
    const rules = stylesheets(ROOT)
      .filter((rel) => !Object.hasOwn(SEPARATE_DOCUMENTS, rel))
      .flatMap((rel) => rulesOf(ROOT, rel));
    const paints = (r: { body: string }): boolean => paintOf(r.body).paints;
    const painters = rules.filter((r) => declOf(r.body, 'color') !== null && paints(r));

    it('is non-empty and smaller than the set it is drawn from', () => {
      // Vacuity guards in both directions: an empty census would make the
      // assertion below trivially true, and a census equal to every colour rule
      // would mean nothing is measured at all.
      const colourRules = rules.filter((r) => declOf(r.body, 'color') !== null);
      expect(report.uncovered.length).toBeGreaterThan(0);
      expect(report.uncovered.length).toBeLessThan(colourRules.length - 40);
      expect(report.counts.uncovered).toBe(report.uncovered.length);
    });

    it('contains no identities beyond the grandfathered blind spots', () => {
      // Existing blind spots may disappear, but new colour-bearing rules must be
      // measured or registered instead of entering the census unnoticed.
      const additions = report.uncovered.filter((key) => !GRANDFATHERED_UNCOVERED.has(key));
      expect(additions).toEqual([]);
      expect(report.uncovered.length).toBeLessThanOrEqual(GRANDFATHERED_UNCOVERED.size);
    });

    it('grandfathers nothing that is no longer uncovered', () => {
      // THE REGISTRY HAD NO STALE CHECK, AND IT DRIFTED.
      //
      // The two assertions above are subset-only and budget-only: a key that
      // stops matching any rule is caught by NEITHER, it just sits there
      // raising the allowance. Measured when the composite migration started:
      // THIRTEEN entries named `primitives.css`, a stylesheet retired two
      // waves earlier and absent from the tree — so the budget was thirteen
      // wider than the census it was meant to bound, and thirteen genuinely
      // new blind spots could have entered under it without a word.
      //
      // Every other registry in this gate already reds on a stale entry
      // (audit.mjs:1075 is the archetype). This one was the exception, which
      // is exactly why it was the one that rotted. Moving a rule between
      // stylesheets rewrites its key, so a migration mints these in bulk —
      // which is what makes this the guard that had to ship WITH that work.
      const stale = [...GRANDFATHERED_UNCOVERED].filter((key) => !report.uncovered.includes(key));
      expect(stale).toEqual([]);
    });

    it('contains no rule whose ground the selector itself gives away', () => {
      const recoverable = report.uncovered.filter((k) => {
        const rule = rules.find((r) => ruleKey(r) === k);
        if (rule === undefined) return true;
        return painters.some(
          (h) =>
            ruleKey(h) !== k
            && (variantSuffix(rule.selector, h.selector) !== null
              || selectorList(rule.selector).some((s) =>
                compoundChain(s).slice(0, -1).some((anc) =>
                  selectorList(h.selector).some((hs) => subjectCompound(hs) === anc)))),
        );
      });
      expect(recoverable).toEqual([]);
    });

    it('every entry really does set a colour and supply no ground', () => {
      for (const k of report.uncovered) {
        const rule = rules.find((r) => ruleKey(r) === k);
        expect(rule, k).toBeDefined();
        expect(declOf((rule as { body: string }).body, 'color'), k).not.toBeNull();
        expect(paints(rule as { body: string }), k).toBe(false);
      }
    });

    it('the gate prints the count, so the blind spot is in the output', () => {
      expect(out).toMatch(
        new RegExp(`# ${report.counts.uncovered} rules set a colour with no ground this auditor can recover`),
      );
    });
  });

  it('grounds the two rules on the code block bar that nothing measured', () => {
    // The MAJOR's neighbourhood, enumerated rather than fixed one at a time:
    // .code-block-copy and .code-block-lang are the two texts on
    // .code-block-bar, and the bar (--well-bar-bg, 5% ink over the well) is what
    // is behind them — not --bg-well, which the GROUNDS entry used to claim and
    // which flattered every ratio here.
    for (const sel of ['.code-block-copy', '.code-block-lang']) {
      const rows = rowsFor(sel);
      expect(rows.map((m) => m.label), sel).toHaveLength(THEME_COUNT);
      for (const r of rows) expect(r.ratio, r.label).toBeGreaterThanOrEqual(4.5);
    }
    expect(GROUNDS['.code-block-copy']?.under).toEqual(['var(--well-bar-bg)']);
    expect(INHERITED_GROUNDS['.code-block-lang']?.under).toEqual(['var(--well-bar-bg)']);
  });

  it('clears its floor on every pair, in both themes', () => {
    expect(report.measured.filter((m) => !m.ok).map((m) => `${m.label} ${m.ratio.toFixed(2)}`)).toEqual([]);
  });

  const REGISTRIES: readonly (readonly [keyof typeof report.stale, number])[] = [
    ['grounds', Object.keys(GROUNDS).length],
    ['exempt', Object.keys(SELF_GROUNDED_EXEMPT).length],
    ['inherited', Object.keys(INHERITED_GROUNDS).length],
    ['opacity', Object.keys(OPACITY_REGISTRY).length],
    ['keyframes', Object.keys(KEYFRAME_TROUGHS).length],
  ];
  it.each(REGISTRIES)('has no stale %s registry entry, and it is not empty (%i)', (kind, live) => {
    expect(report.stale[kind]).toEqual([]);
    // A registry that has emptied itself would make "no stale entries"
    // vacuously true, which is the fake-gate shape.
    expect(live).toBeGreaterThan(0);
  });

  it('gives a reason for every rule it exempts or hand-grounds', () => {
    // An exemption without a reason is a hole with a comment over it.
    for (const [k, why] of Object.entries(SELF_GROUNDED_EXEMPT)) expect(why.length, k).toBeGreaterThan(20);
    for (const [k, g] of Object.entries({ ...GROUNDS, ...INHERITED_GROUNDS })) {
      expect(g.why.length, k).toBeGreaterThan(20);
      expect(g.under.length, k).toBeGreaterThan(0);
    }
  });
});

// ── nothing outside tokens.css re-types a colour without a bind ─────────────
// final2-gates F6 / verify3-ui-css P7. index.html hand-types --bg-page four
// times and vite.config.ts twice, and nothing held any of them to tokens.css:
// retuning --bg-page left the pre-paint flash, the browser chrome and the
// install splash on the old colour, silently. None of the six can be a var()
// (a <meta> takes no custom property; the pre-paint <style> runs before any
// stylesheet exists; the manifest is JSON), so the answer is a BIND, not a
// deduplication — the same answer this whole file gives everywhere else.
//
// The sweep below is the part that matters: it walks the package and finds
// EVERY hex that equals a tokens.css colour, so a seventh copy in a seventh
// file is a failure rather than a discovery three rounds later. That is the
// same reason design/audit.mjs discovers stylesheets instead of listing them.
describe('every hand-typed copy of a tokens.css colour is bound to it', () => {
  const hexes = (s: string): string[] => (s.match(/#[0-9a-fA-F]{6}\b/g) ?? []).map((h) => h.toUpperCase());
  const tokenHexes = new Set(
    [...Object.values(DARK), ...Object.values(LIGHT)]
      .filter((v) => /^#[0-9a-fA-F]{6}$/.test(v))
      .map((v) => v.toUpperCase()),
  );

  /** Files allowed to contain a hex that equals a token, each with WHY it is
   *  allowed and where the bind that holds it lives. A file not named here is
   *  a failure — that is the point of the sweep. */
  const BOUND: Record<string, string> = {
    'index.html': 'the four pre-paint / theme-color literals — bound by the case below',
    'vite.config.ts': 'the PWA manifest background_color + theme_color — bound by the case below',
    'design/mockup.html': 'a self-contained static mockup that says it carries a verbatim copy of the token block — bound property-by-property by the case below',
    'design/DIRECTION.md': 'the palette table the design doc calls "the map" — bound row-by-row by the case below',
    'design/contrast-check.mjs': 'one hex inside a prose comment explaining why a pair takes attention-TEXT and not the dot hue; no colour is typed into the gate itself (palette() looks every one up by token)',
    'test/contrast.test.ts': 'the hand-computed arithmetic controls this file exists to carry, each already asserted against resolveColor',
    'test/fleet-css.test.ts': 'one hex inside a prose comment about --accent and --status-busy sharing a value',
    'src/review/review.css': "the draft review page's own palette (--review-*): deliberately unbound copies. The page is a separate document that never reads the console's tokens (SEPARATE_DOCUMENTS in design/audit.mjs), so a bind to them is not wanted (--review-bg dark is the console's dark --bg-page on purpose); its light and dark pairs are measured by test/review-contrast.test.ts",
    'generated/reviewLabFixture.ts': "generated Export output (lab mode's two copies), whose bytes carry the console's token CSS because Export embeds it; bound by the byte-equality row in test/review-lab-fixture.test.tsx, which regenerates it from Export and the tokens and fails on any drift",
    'src/session/drawerModel.ts': 'the xterm 16-colour ANSI palette, GLASS_ANSI, moved out of terminalFactory.ts glass() so the terminal theme and the wrapped view read one table (D-5006). The four that matter (background, foreground, cursor, cursorAccent) already come from tokenValue() in glass(); the ANSI 16 are a separate table that reuses seven brand hues and adds eight bright variants that are not tokens. Reported, not bound — the file is outside the css lane',
  };

  const walk = (dir: string, out: string[] = []): string[] => {
    for (const e of readdirSync(dir, { withFileTypes: true })) {
      if (['node_modules', 'dist', '.git', 'public', 'coverage'].includes(e.name)) continue;
      const p = path.join(dir, e.name);
      if (e.isDirectory()) walk(p, out);
      else if (e.isFile() && /\.(ts|tsx|html|css|mjs|md|json)$/.test(e.name)) out.push(p);
    }
    return out;
  };

  it('finds no copy in a file that is not bound here', () => {
    const found = new Set<string>();
    for (const abs of walk(ROOT)) {
      const rel = path.relative(ROOT, abs).split(path.sep).join('/');
      if (rel === 'src/styles/tokens.css') continue;
      // CSS comments cite measured hexes as prose all over this tree; strip
      // them the way the auditor does, so only DECLARATIONS count.
      const src = readFileSync(abs, 'utf8');
      const body = rel.endsWith('.css') ? src.replace(/\/\*[\s\S]*?\*\//g, '') : src;
      if (hexes(body).some((h) => tokenHexes.has(h))) found.add(rel);
    }
    // Vacuity guard: a sweep that matched nothing would pass this trivially.
    expect(found.size).toBeGreaterThan(4);
    expect([...found].sort().filter((f) => !(f in BOUND))).toEqual([]);
    // …and the other direction: a BOUND entry for a file that no longer
    // re-types anything is a comment pretending to be a gate.
    expect(Object.keys(BOUND).sort().filter((f) => !found.has(f))).toEqual([]);
  });

  it('gives a reason for every file it allows', () => {
    for (const [f, why] of Object.entries(BOUND)) expect(why.length, f).toBeGreaterThan(20);
  });

  it("index.html's four literals are --bg-page in the theme the markup names", () => {
    const html = readFileSync(path.join(ROOT, 'index.html'), 'utf8');
    const dark = (DARK['--bg-page'] as string).toUpperCase();
    const light = (LIGHT['--bg-page'] as string).toUpperCase();
    const meta = [...html.matchAll(/<meta name="theme-color"([^>]*)>/g)].map((m) => m[1]);
    // TWO <meta> tags, not two themes — this count is the markup's, and it
    // does not move when a palette is added. index.html carries only the two
    // Phosphor backgrounds on purpose (see the pre-paint comment there): a
    // pinned third-party palette shows one frame of Phosphor's ground rather
    // than eleven more bound literals in a file that paints before any
    // stylesheet has loaded.
    expect(meta).toHaveLength(2);
    expect(hexes(meta[0] as string)).toEqual([dark]);
    expect((meta[1] as string).includes('prefers-color-scheme: light')).toBe(true);
    expect(hexes(meta[1] as string)).toEqual([light]);
    const style = /<style>([\s\S]*?)<\/style>/.exec(html)?.[1] ?? '';
    expect(hexes(blockBody(style, 'html {'))).toEqual([dark]);
    expect(hexes(blockBody(style, "html[data-theme='light']"))).toEqual([light]);
    // Nothing else in the file may carry a token colour.
    expect(hexes(html).filter((h) => tokenHexes.has(h))).toEqual([dark, light, dark, light]);
  });

  it("vite.config.ts's manifest colours are the dark --bg-page", () => {
    // The manifest is deliberately dark-only (the app is dark-first; light is an
    // in-app [data-theme] override), so both entries take the DARK value.
    const cfg = readFileSync(path.join(ROOT, 'vite.config.ts'), 'utf8');
    const dark = (DARK['--bg-page'] as string).toUpperCase();
    for (const key of ['background_color', 'theme_color']) {
      const m = new RegExp(`${key}:\\s*'(#[0-9a-fA-F]{6})'`).exec(cfg);
      expect(m?.[1], key).toBeDefined();
      expect((m?.[1] ?? '').toUpperCase(), key).toBe(dark);
    }
  });

  it("design/mockup.html's copied token block still equals tokens.css", () => {
    // The file's own comment says "verbatim copy of src/styles/tokens.css". A
    // verbatim copy that nothing compares is the drift class audit.mjs was
    // written to end; this compares it with the auditor's own primitives.
    const src = readFileSync(path.join(ROOT, 'design/mockup.html'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
    let checked = 0;
    for (const [open, theme] of [[':root', DARK], ["[data-theme='light']", LIGHT]] as const) {
      for (const [k, v] of Object.entries(customProps(blockBody(src, open)))) {
        if (theme[k] === undefined) continue;
        expect(v.replace(/\s+/g, ''), `mockup.html ${open} ${k}`)
          .toBe((theme[k] ?? '').replace(/\s+/g, ''));
        checked++;
      }
    }
    expect(checked).toBeGreaterThan(50);
  });

  it("design/DIRECTION.md's palette table still equals tokens.css", () => {
    const md = readFileSync(path.join(ROOT, 'design/DIRECTION.md'), 'utf8');
    let checked = 0;
    for (const line of md.split('\n')) {
      const cells = line.split('|').map((c) => c.trim());
      if (cells.length < 6) continue;
      const names = (cells[2]?.match(/`([^`]+)`/g) ?? []).map((s) => s.slice(1, -1));
      const head = names[0];
      if (head === undefined || !head.startsWith('--')) continue;
      // `--status-busy` / `-text` names --status-busy and --status-busy-text.
      const full = names.map((n) => (n.startsWith('--') ? n : `${head}${n}`));
      for (const [cell, theme] of [[cells[3], DARK], [cells[4], LIGHT]] as const) {
        const vals = ((cell ?? '').match(/`([^`]+)`/g) ?? []).map((s) => s.slice(1, -1));
        vals.forEach((v, i) => {
          const name = full[i];
          if (name === undefined || !/^#[0-9a-fA-F]{6}$/.test(v) || theme[name] === undefined) return;
          expect(v.toUpperCase(), `DIRECTION.md ${name}`).toBe((theme[name] ?? '').toUpperCase());
          checked++;
        });
      }
    }
    expect(checked).toBeGreaterThan(40);
  });
});

// ── markdown callouts, the P1 case ──────────────────────────────────────────
describe('every markdown callout variant is measured from the stylesheet', () => {
  const VARIANTS = ['note', 'tip', 'important', 'warning', 'caution'] as const;

  it.each(VARIANTS)("measures the %s callout's body ink on its own tint", (v) => {
    const rows = report.measured.filter(
      (m) => m.label.includes('.msg-assist .callout [as') && m.label.includes(`'${v}'`),
    );
    expect(rows.map((m) => m.label)).toHaveLength(THEME_COUNT);
    for (const row of rows) expect(row.ok, `${row.label} ${row.ratio.toFixed(2)}`).toBe(true);
  });

  it.each(VARIANTS)("measures the %s callout's ::before label on its own tint", (v) => {
    const rows = report.measured.filter(
      (m) => m.label.includes('.msg-assist .callout::before [as') && m.label.includes(`'${v}'`),
    );
    expect(rows.map((m) => m.label)).toHaveLength(THEME_COUNT);
    for (const row of rows) expect(row.ok, `${row.label} ${row.ratio.toFixed(2)}`).toBe(true);
  });

  // The list number inside a callout (prose.css's `.msg-assist .callout
  // li::marker`, --ink-secondary) is text on the callout's tint, and the
  // markers' restoration made it real. It needs NO INHERITED_GROUNDS entry
  // and must not get one: its selector names `.msg-assist .callout`, so the
  // descendant route measures it through that painter in all five variant
  // contexts, off the tints the stylesheet binds — where a registration is
  // one fixed layer stack, and `var(--callout-tint)` is no palette token.
  // Measured 2026-10-20: worst 4.67, the warning tint in catppuccin-mocha.
  it.each(VARIANTS)("measures the list number inside the %s callout on its own tint", (v) => {
    const rows = report.measured.filter(
      (m) => m.label.includes('.msg-assist .callout li::marker [in .msg-assist .callout] [as')
        && m.label.includes(`'${v}'`),
    );
    expect(rows.map((m) => m.label)).toHaveLength(THEME_COUNT);
    for (const row of rows) {
      expect(row.detail, row.label).toContain('var(--ink-secondary) on var(--callout-tint)');
      expect(row.ok, `${row.label} ${row.ratio.toFixed(2)}`).toBe(true);
    }
  });

  it('measures the callout list number through the painter, not by registration', () => {
    const key = '.msg-assist .callout li::marker';
    expect(INHERITED_GROUNDS[key]).toBeUndefined();
    expect(report.uncovered).not.toContain(key);
    // base context + one per variant, in every palette
    const rows = report.measured.filter((m) =>
      m.label.replace(/^\S+\s+/, '').startsWith(`${key} [in .msg-assist .callout]`));
    expect(rows).toHaveLength(THEME_COUNT * (1 + VARIANTS.length));
  });

  it('takes the tints from the stylesheet, not from a list in this file', () => {
    // The bind: every variant's --callout-tint is read off the rule. If a
    // variant is added, the base rule is re-measured through it with no
    // registration anywhere.
    const rules = rulesOf(ROOT, '../ui/src/components/prose.css');
    const variants = rules.filter((r) => /^\.msg-assist \.callout\[data-callout='\w+'\]$/.test(r.selector));
    expect(variants.map((r) => r.selector)).toHaveLength(VARIANTS.length);
    for (const r of variants) {
      expect(declOf(r.body, '--callout-tint'), r.selector).not.toBeNull();
      expect(declOf(r.body, '--callout-hue'), r.selector).not.toBeNull();
    }
  });

  it('measures EVERY rule that rebinds --callout-tint, however it is spelled', () => {
    // verify3-css P1: the assertion above counts only the five single-compound
    // spellings, so a sixth variant written as a grouped selector, with an
    // extra ancestor, or in another stylesheet left it green while walking the
    // blocker straight past the gate. This is the spelling-agnostic bind —
    // every rule anywhere under src/ that rebinds the property the callout
    // paints with must appear as a measured context of the base rule.
    const rebinders = stylesheets(ROOT)
      .flatMap((rel) => rulesOf(ROOT, rel))
      .filter((r) => r.selector !== '.msg-assist .callout' && declOf(r.body, '--callout-tint') !== null);
    expect(rebinders.map(ruleKey)).toHaveLength(VARIANTS.length);
    for (const r of rebinders) {
      // A variant names itself by its selector wherever it lives — the gate's
      // key stopped carrying a file, so the callout's own sheet is no longer
      // a special case here.
      const as = ruleKey(r);
      expect(
        report.measured.some((m) => m.label.endsWith(`.msg-assist .callout [as ${as}]`)),
        `no measured context for ${ruleKey(r)}`,
      ).toBe(true);
    }
  });

  it.each([
    // sel, base, the qualifier it adds (null = not a variant)
    [".msg-assist .callout[data-callout='warning']", ".msg-assist .callout", "[data-callout='warning']"],
    [".msg-assist .callout[data-callout='w'], .msg-assist .callout[data-callout='c']", '.msg-assist .callout', "[data-callout='w']"],
    [".msg-assist .md-body .callout[data-callout='w']", '.msg-assist .callout', "[data-callout='w']"],
    [".msg-assist[data-md] .callout[data-callout='w']", '.msg-assist .callout', "[data-callout='w']"],
    ["main > .callout[data-callout='w']", '.msg-assist .callout', "[data-callout='w']"],
    ['.msg-assist .md-body .callout', '.msg-assist .callout', ''],
    // A variant of a GROUPED base — rulesOf stores `.dot--busy, .dot--attention` whole.
    ['.dot--attention.is-loud', '.dot--busy, .dot--attention', '.is-loud'],
    // Not variants: a different element, a descendant, a pseudo, a prefix that
    // is not a compound boundary.
    ['.msg-assist .callout strong', '.msg-assist .callout', null],
    [".msg-assist .callout[data-callout='w']::before", '.msg-assist .callout', null],
    ['.calloutish', '.callout', null],
    ['.callout-wrap', '.callout', null],
    ['.msg-assist .callout', '.msg-assist .callout', null],
  ])('variantSuffix(%s, %s) is %s', (sel, base, want) => {
    expect(variantSuffix(sel as string, base as string)).toBe(want);
  });

  it('splits selector lists and finds subjects without tripping over nesting', () => {
    expect(selectorList(":is(.a, .b) .c, .d[x~='y, z']")).toEqual([':is(.a, .b) .c', ".d[x~='y, z']"]);
    expect(subjectCompound('.a > .b + .c ~ .d')).toBe('.d');
    expect(subjectCompound(":not(.a, .b) .c[data-x='p q']")).toBe(".c[data-x='p q']");
    // The descendant route walks this chain looking for a named painter.
    expect(compoundChain('.a > .b + .c ~ .d')).toEqual(['.a', '.b', '.c', '.d']);
    expect(compoundChain(":is(.a, .b) .c[data-x='p q']")).toEqual([':is(.a, .b)', ".c[data-x='p q']"]);
  });

  it.each([
    // body, the image paint the auditor must refuse to reduce to a colour
    ['background-image: linear-gradient(#fff, #000)', 'linear-gradient(#fff, #000)'],
    ['background-image: url(a.png)', 'url(a.png)'],
    ['background: repeating-linear-gradient(#fff, #000)', 'repeating-linear-gradient(#fff, #000)'],
    ['BACKGROUND-IMAGE: URL(a.png)', 'URL(a.png)'],
    // …and the shapes that are NOT images
    ['background-image: none', null],
    ['background: var(--bg-well)', null],
    ['color: red', null],
  ])('bgImageOf(%s) is %s', (body, want) => {
    expect(bgImageOf(body as string)).toBe(want as string | null);
  });

  it.each([
    ['background: var(--bg-well)', true],
    ['background-image: url(a.png)', true],
    ['background: none', false],
    ['background-image: none', false],
    ['color: red', false],
  ])('paintOf(%s).paints is %s', (body, want) => {
    // `paints` is the question "does this rule supply a ground of its own".
    // Answering it with bgOf alone is what made an image ground invisible.
    expect(paintOf(body as string).paints).toBe(want);
  });
});

// ── element opacity ─────────────────────────────────────────────────────────
describe('every static opacity is registered and composited', () => {
  it('finds the fades at all', () => {
    expect(report.counts.faded).toBeGreaterThanOrEqual(6);
  });

  it.each(report.fades.map((f) => f.key))('%s is registered with a contrast decision', (k) => {
    expect(Object.keys(OPACITY_REGISTRY)).toContain(k);
  });

  it('records a reason, or pairs, for each — never a bare exemption', () => {
    for (const [k, entry] of Object.entries(OPACITY_REGISTRY)) {
      if ('noText' in entry) expect(entry.noText.length, k).toBeGreaterThan(20);
      else expect(entry.pairs.length, k).toBeGreaterThan(0);
    }
  });

  it('leaves no fade recorded as below its floor', () => {
    // There used to be one: the down-fleet list fade, kept with a
    // "characterisation pin" that named the WRONG worst pair (the .sess-meta
    // middot at 3.34, while the attention lamp dot sat at 2.67 against a 3:1
    // floor) and, by being a knownBelowFloor entry, made the floor test SKIP
    // every other pair of that fade. The fade is gone (fleet.css), so the
    // escape hatch it needed is gone with it: a fade now either composites no
    // coloured content or clears every floor it touches.
    //
    // verify3-css P4: the assertion that used to sit here read
    // `expect(Object.keys(entry).sort()).toEqual(expect.arrayContaining([]))`,
    // which matches literally any key set — including
    // ['knownBelowFloor','whatever'] — while reading like a second guard over
    // the real one below it. Replaced with the shape check it was pretending
    // to be: an entry is EXACTLY one of the two legal shapes, so there is no
    // third key for a hatch to be reintroduced under.
    for (const [k, entry] of Object.entries(OPACITY_REGISTRY)) {
      expect(['pairs', 'noText'], k).toContain(Object.keys(entry).sort().join('+'));
      expect('knownBelowFloor' in entry, k).toBe(false);
    }
  });

  // This case copies the tree and runs the whole gate, as every case of 'the gate fails a mutated tree' does, so it takes
  // that block's budget rather than vitest's 5 s default (it timed out at 5 s on CI shards).
  it('the GATE, not just this file, rejects an entry with neither pairs nor noText', { timeout: 30_000 }, () => {
    // The escape hatch survived in the gate binary: `if (!('pairs' in entry))
    // continue;` meant `node design/contrast-check.mjs` — the single auditor
    // this round elevated — printed ALL 232 PASS and exited 0 for a
    // knownBelowFloor entry, and only the suite objected. A gate and a suite
    // that disagree about whether the hatch exists is the hatch.
    const dir = gateTree();
    edit(dir, 'design/audit.mjs', (s) =>
      s.replace(
        "    pairs: [['running tool dot on a card', 'var(--status-busy)', ['var(--bg-surface)'], 3]],",
        "    knownBelowFloor: 'the escape hatch this round claims to have deleted',",
      ));
    const r = runGate(dir);
    expect(r.stdout).toMatch(/OPACITY_REGISTRY \.tool-dot--run 0\.8 is \{knownBelowFloor\}/);
    expect(r.stdout).toMatch(/^FAIL/m);
    expect(r.status).not.toBe(0);
  });

  it('archived rows carry no element opacity', () => {
    const rules = rulesOf(ROOT, 'src/fleet/fleet.css').filter((r) => r.selector.includes('.proj-archived-body'));
    expect(rules.length).toBeGreaterThan(0);
    expect(rules.filter((r) => declOf(r.body, 'opacity') !== null).map(ruleKey)).toEqual([]);
  });

  it('the fleet list carries no element opacity when the socket is down', () => {
    // The escalation this round settled: .fleet[data-conn='down'] .fleet-list
    // { opacity: 0.75 } faded live body text to 3.34 and the lamp dots to 2.67
    // in the light theme. FleetScreen's .offline-banner announces the same
    // state in words, at full strength, in exactly the cases the rule fired.
    //
    // verify3-css P5: the round-3 report said of that banner "Nothing tests
    // it" and routed a render assertion to the ui-tsx lane. The claim was
    // false and the referral is WITHDRAWN — both states are already pinned by
    // test/fleet-screen.test.tsx ("shows a persistent offline banner when conn
    // is 'down'…") and test/offline.test.ts ("shows hydrated cards behind a
    // last-known banner while connecting"), and each fails if the banner is
    // removed or re-gated. Measured, not assumed: four mutants on
    // FleetScreen.tsx (either banner deleted; either banner's condition
    // narrowed) each failed exactly one of those two tests.
    const faded = rulesOf(ROOT, 'src/fleet/fleet.css')
      .filter((r) => r.selector.includes("data-conn") && declOf(r.body, 'opacity') !== null);
    expect(faded.map(ruleKey)).toEqual([]);
  });
});

// ── animation troughs ───────────────────────────────────────────────────────
describe('every @keyframes opacity trough is registered', () => {
  it.each(keyframeTroughs(ROOT).map((t) => t.key))('%s appears in KEYFRAME_TROUGHS', (k) => {
    expect(Object.keys(KEYFRAME_TROUGHS)).toContain(k);
  });

  it('includes dot-breathe, which the previous disclosure of this set omitted', () => {
    // The previous round listed the troughs by hand as "working-glyph .35,
    // working-dot .25, tool-breathe .55, task-breathe .55" and shipped that as
    // the complete set. dot-breathe 0.55 — the status lamps, the most visible
    // animation in the app — was missing from it. The set is discovered now.
    expect(report.troughs.map((t) => t.key)).toContain('theme.css dot-breathe 0.55');
  });

  it('states the reduced-motion steady state for each looping trough', () => {
    for (const [k, why] of Object.entries(KEYFRAME_TROUGHS)) expect(why.length, k).toBeGreaterThan(20);
  });
});

// ── a spot check the maths cannot fake ──────────────────────────────────────
describe('the three well-trap rules the blocker was found in', () => {
  it.each([
    '.pr-body-preview',
    '.dlg-reply-input',
    '.msg-attach-gone',
  ])('%s is measured against the well it paints itself on', (selector) => {
    const rows = rowsFor(selector);
    expect(rows).toHaveLength(THEME_COUNT);
    for (const row of rows) {
      expect(row.detail).toContain('var(--bg-well)');
      expect(row.ratio).toBeGreaterThanOrEqual(4.5);
    }
  });

  it('the light-theme well really is the trap the comments describe', () => {
    // --ink-secondary is tuned for paper and dies on the glass. This is the
    // reported blocker's number, and it is why those three rules take
    // --ink-on-well / --syn-comment instead.
    expect(ratio('var(--ink-secondary)', ['var(--bg-well)'], LIGHT)).toBeCloseTo(2.438, 2);
    expect(contrast(resolveColor('var(--ink-on-well)', LIGHT), resolveColor('var(--bg-well)', LIGHT)))
      .toBeCloseTo(13.978, 2);
  });
});

// ── account-pool project-card cells ─────────────────────────────────────────
describe('the pool chip and stranded count are measured, not left in the blind spot', () => {
  it.each([
    ['.proj-card-pool', 'var(--ink-tertiary)'],
    [".proj-card-pool[data-pool='untagged'], .proj-card-pool[data-pool='malformed'], .proj-card-pool[data-pool='unreadable'], .proj-card-pool[data-pool='unrecognised']", 'var(--status-attention-text)'],
    ['.proj-card-stranded', 'var(--status-attention-text)'],
  ])('%s is grounded on the project card', (key, ink) => {
    expect(INHERITED_GROUNDS[key]?.under).toEqual(['var(--bg-surface)']);
    const rows = rowsFor(key);
    expect(rows, key).toHaveLength(THEME_COUNT);
    for (const row of rows) {
      expect(row.detail, row.label).toContain(ink);
      expect(row.ratio, row.label).toBeGreaterThanOrEqual(4.5);
    }
  });
});

// ── account-pool picker cells ────────────────────────────────────────────────
describe('the account-pool picker colours are measured, not left in the blind spot', () => {
  it.each([
    ['.acct-pool', 'var(--ink-tertiary)'],
    ['.acct-disclosure', 'var(--ink-secondary)'],
    ['.pool-note', 'var(--ink-tertiary)'],
  ])('%s is grounded on the sheet it sits in', (key, ink) => {
    const rows = rowsFor(key);
    expect(rows, key).toHaveLength(THEME_COUNT);
    expect(report.uncovered, key).not.toContain(key);
    expect(INHERITED_GROUNDS[key]?.under).toEqual(['var(--bg-sheet)']);
    for (const row of rows) {
      expect(row.detail, row.label).toContain(ink);
      expect(row.ratio, row.label).toBeGreaterThanOrEqual(4.5);
    }
  });

  it('keeps the selected project-pool registration on its selector\'s declared ground', () => {
    // A selected project row replaces the sheet ground. Compare the registry
    // with THIS selector's declaration, not a generic CSS parse, so either side
    // changing independently fails rather than pricing an obsolete surface.
    const key = '.proj-row--selected .acct-pool';
    const selectedRow = rulesOf(ROOT, 'src/fleet/fleet.css')
      .find((rule) => rule.selector === '.proj-row--selected');
    expect(selectedRow).toBeDefined();
    expect(INHERITED_GROUNDS[key]?.under).toEqual([bgOf(selectedRow?.body ?? '')]);
    const rows = rowsFor(key);
    expect(rows, key).toHaveLength(THEME_COUNT);
    expect(report.uncovered, key).not.toContain(key);
    for (const row of rows) {
      expect(row.detail, row.label).toContain('var(--ink-tertiary)');
      expect(row.ratio, row.label).toBeGreaterThanOrEqual(4.5);
    }
  });
});

// Review round 1, C2. `.pool-new-label` was registered correctly the first
// time (INHERITED_GROUNDS, --bg-sheet — same ground as .pool-note/
// .acct-disclosure above); `.pool-epoch-lag` was NOT — it first shipped in
// GRANDFATHERED_UNCOVERED, which only ADMITS an identity, never measures it,
// even though --bg-page (body's own background) was a real, computable, and
// passing ground the same way .mail-chip already proves for this file. Both
// now go through the same "measured, not left in the blind spot" shape as
// every other pool cell above, so a future regression on either — dropping
// the registration, or re-grandfathering — reds here rather than silently
// leaving a rule unmeasured.
describe('the Task 9 fleet-head, sheet, and account-chip colours are measured, not left in the blind spot', () => {
  it.each([
    ['.pool-new-label', 'var(--ink-tertiary)', 'var(--bg-sheet)'],
    ['.pool-epoch-lag', 'var(--ink-tertiary)', 'var(--bg-page)'],
    [".acct-pool-chip[data-pool='untagged']", 'var(--ink-tertiary)', 'var(--bg-surface)'],
    [".acct-pool-chip[data-pool='stale']", 'var(--status-attention-text)', 'var(--bg-surface)'],
  ])('%s is grounded, not grandfathered', (key, ink, ground) => {
    const rows = rowsFor(key);
    expect(rows, key).toHaveLength(THEME_COUNT);
    expect(report.uncovered, key).not.toContain(key);
    expect(GRANDFATHERED_UNCOVERED, key).not.toContain(key);
    expect(INHERITED_GROUNDS[key]?.under).toEqual([ground]);
    for (const row of rows) {
      expect(row.detail, row.label).toContain(ink);
      expect(row.ratio, row.label).toBeGreaterThanOrEqual(4.5);
    }
  });
});

// ── account-pool session-row cells ──────────────────────────────────────────
describe('the pool session cells are measured, not left in the blind spot', () => {
  it.each(['.sess-stranded', '.sess-offpool'])('%s clears both themes on the ordinary row', (selector) => {
    const key = selector;
    expect(INHERITED_GROUNDS[key]?.under).toEqual(['var(--bg-surface)']);
    const rows = rowsFor(key);
    expect(rows, key).toHaveLength(THEME_COUNT);
    expect(report.uncovered, key).not.toContain(key);
    for (const row of rows) {
      expect(row.detail, row.label).toContain('var(--status-attention-text)');
      expect(row.ratio, row.label).toBeGreaterThanOrEqual(4.5);
    }
  });

  it('pins the selected off-pool cue to the active row achromatic pair', () => {
    for (const theme of [DARK, LIGHT]) {
      expect(ratio('var(--edge-strong)', ['var(--ink-primary)'], theme))
        .toBeGreaterThanOrEqual(4.5);
    }
  });
});

// ── §1.6b's new coloured meta cell ──────────────────────────────────────────
describe('the spawn chip is measured, not left in the blind spot', () => {
  it('measures the spawn chip rather than leaving it in the uncovered census', () => {
    // `.sess-held`/`.sess-lifecycle`/`.sess-swapblocked` all sit in the auditor's
    // UNCOVERED census — their ground is DOM knowledge a parser cannot recover —
    // so a new coloured cell beside them would silently join them there. The
    // INHERITED_GROUNDS entry is what makes it MEASURED.
    expect(INHERITED_GROUNDS['.sess-spawn']?.under).toEqual(['var(--bg-surface)']);
    const rows = rowsFor('.sess-spawn');
    expect(rows).toHaveLength(THEME_COUNT);
    for (const row of rows) expect(row.ratio, row.label).toBeGreaterThanOrEqual(4.5);
  });

  it('measures the ink-tertiary VARIANTS too — half a grounded cell is a blind spot', () => {
    // The chip has two inks, not one: `unconfirmed`/`unknown` — and a narrow
    // spawn whose pane is measured wide again, `was narrow` — drop to
    // --ink-tertiary. An attribute variant recovers no ground from its selector
    // either, so without its own entry that half stays in the census while the
    // base half is measured — the worst of both, because the report then LOOKS
    // like the cell is covered.
    const key = ".sess-spawn[data-spawn='expired'], .sess-spawn[data-spawn='unrecognised'], .sess-spawn[data-spawn='narrow-widened']";
    expect(INHERITED_GROUNDS[key]?.under).toEqual(['var(--bg-surface)']);
    const rows = rowsFor(key);
    expect(rows).toHaveLength(THEME_COUNT);
    for (const row of rows) expect(row.ratio, row.label).toBeGreaterThanOrEqual(4.5);
  });
});

// ── F3's program-ready badge (program-leverage wave 3) ─────────────────────
describe("the program-ready badge is measured, not left in the blind spot", () => {
  it.each([
    ['.sheet-panel .proj-ready', 'var(--ink-tertiary)'],
    [".sheet-panel .proj-ready[data-verdict='ready']", 'var(--status-busy-text)'],
    [".sheet-panel .proj-ready[data-verdict='blocked']", 'var(--status-dead-text)'],
    ['.sheet-panel .proj-ready-why', 'var(--ink-tertiary)'],
  ])('%s is grounded on the sheet it sits in', (key, ink) => {
    // The badge sits inside `.sheet-panel`, which paints
    // `background: var(--bg-sheet)`. Its selector NAMES that ancestor — which
    // is what made this one look safe and is why it needs saying: naming a
    // painter is not enough. The descendant route grounds a rule only against
    // a SELF-GROUNDED host, i.e. one setting a colour AND a ground
    // (`audit.mjs`'s `selfGrounded`), and `.sheet-panel` sets a background
    // with no colour of its own. So all three rules sat in the uncovered
    // census, scoped and unmeasured, until these entries existed.
    //
    // All three are pinned, not just the base: the two coloured arms are the
    // ones that actually carry a hue, and grounding only the base would leave
    // the report LOOKING covered — the trap the spawn-chip variant entry above
    // spells out.
    expect(INHERITED_GROUNDS[key]?.under).toEqual(['var(--bg-sheet)']);
    const rows = rowsFor(key);
    expect(rows, key).toHaveLength(THEME_COUNT);
    for (const row of rows) {
      expect(row.detail, row.label).toContain(ink);
      expect(row.ratio, row.label).toBeGreaterThanOrEqual(4.5);
    }
  });
});

// ── D-161's two new coloured children on the sign-in card ───────────────────
describe("the sign-in block's ink is measured, not asserted in a comment", () => {
  it.each([
    ['.auth-block-title', 'var(--ink-primary)'],
    ['.auth-block-sub', 'var(--ink-tertiary)'],
  ])('%s is grounded on the card it sits in', (key, ink) => {
    // Both are children of `.auth-block`, which sets
    // `background: var(--bg-surface)` two rules up in the SAME stylesheet — and
    // neither selector names it, so the auditor cannot recover the ground and
    // both landed in the uncovered census. fleet.css meanwhile claimed the pairs
    // were "already vetted" against that ground: an unmeasured claim, which is
    // the thing this file exists to make impossible. Same shape, and the same
    // fix, as the spawn chip above.
    expect(INHERITED_GROUNDS[key]?.under).toEqual(['var(--bg-surface)']);
    const rows = rowsFor(key);
    expect(rows, key).toHaveLength(THEME_COUNT);
    for (const row of rows) {
      expect(row.detail, row.label).toContain(ink);
      expect(row.ratio, row.label).toBeGreaterThanOrEqual(4.5);
    }
  });

  it('covers the header door on BOTH its grounds, which is why it left the census', () => {
    // THIS USED TO ASSERT THE OPPOSITE, and the reason it flipped is the point.
    // `.fleet-head` paints nothing, so a door sat on --bg-page on a phone and
    // on `.shell-nav`'s --bg-surface in the desktop sidebar. An
    // INHERITED_GROUNDS entry is a layer STACK and cannot say "either of
    // these", so `.settings-door` was registered on one ground and
    // `.accounts-door` was left in the frozen census as debt — the census line
    // WAS the whole cost, as the old comment here said.
    //
    // Both doors are @ccrc/ui's `Door` now, and the token contract has no DOM
    // chain to choose: design/contrast-check.mjs carries all four pairs
    // outright. So the rules are gone from both the registry and the census,
    // and the coverage went UP — `.accounts-door`'s ground was never measured
    // by this gate before.
    expect(INHERITED_GROUNDS['.accounts-door']).toBeUndefined();
    expect(INHERITED_GROUNDS['.settings-door']).toBeUndefined();
    expect(report.uncovered).not.toContain('.accounts-door');
    for (const ground of ['var(--bg-page)', 'var(--bg-surface)']) {
      for (const theme of [DARK, LIGHT]) {
        expect(ratio('var(--ink-secondary)', [ground], theme)).toBeGreaterThanOrEqual(4.5);
        expect(ratio('var(--ink-primary)', [ground], theme)).toBeGreaterThanOrEqual(4.5);
      }
    }
  });
});

// ── the resume door's ink (program-leverage wave 5, D-1129) ─────────────────
describe('the resume door is measured, not left in the blind spot', () => {
  it('rides .run-abandon’s grouped rule, so both themes and both states are measured', () => {
    // No GROUNDS/INHERITED_GROUNDS entry, and that is the point: the class was
    // added to a rule whose ancestor `.run-row` is already self-grounded, so
    // the descendant route recovers the ground on its own. A rule of its own
    // would have needed a registry entry — or, forgotten, would have joined
    // the uncovered census with the report still LOOKING complete.
    // A BOUNDARY, not `includes`: `.run-row .run-resumed` (the resumed-wave
    // note, two rules up in fleet.css) is a strict prefix-extension of this
    // class, so a substring filter silently harvests its two rows as well —
    // measured, this assertion read `got 2` before the class existed at all
    // and would have read 6 after. The negative lookahead keeps `:active` (the
    // row this pin exists to catch) and drops the neighbour.
    const rows = report.measured.filter((m) => /\.run-row \.run-resume(?![\w-])/.test(m.label));
    // base + :active, in EVERY palette — two rules, not two themes, is the
    // part of this count that is this rule's own.
    expect(rows).toHaveLength(2 * THEME_COUNT);
    for (const row of rows) {
      expect(row.detail, row.label).toContain('on var(--bg-surface)');
      expect(row.ratio, row.label).toBeGreaterThanOrEqual(4.5);
    }
  });
});

// ── centralised update management W3, Task 6: the /settings shell and its door ──
// D-2689 froze the uncovered census, so every colour rule this task adds is
// REGISTERED (design/audit.mjs) rather than left to join it. The shell's three
// sit on .shell-detail, which paints nothing: one ground, --bg-page. The door
// has two — the page on a phone, .shell-nav's --bg-surface in the desktop
// sidebar — and a registration is one layer stack, so it is registered on the
// page (the .pool-epoch-lag entry's ground, same header) and the SECOND ground
// is measured here off the rule's own declared ink, so a retint re-measures
// both. `.accounts-door` beside it stays in the census as pre-existing debt,
// pinned above; this is not a licence to move it and not a copy of its choice.
describe('the /settings shell and its door are measured, not left in the blind spot', () => {
  const fleetRules = rulesOf(ROOT, 'src/fleet/fleet.css');
  const inkOf = (key: string): string => {
    const rule = fleetRules.find((r) => ruleKey(r) === key);
    expect(rule, key).toBeDefined();
    const ink = declOf((rule as { body: string }).body, 'color');
    expect(ink, key).not.toBeNull();
    return ink as string;
  };

  // Settings Task R2b1 (D-5504): the screen's <h1> is `PageScaffold`'s, so `.settings-title` and the shell's
  // `.settings-screen`/`.settings-head` retired with their rules; a registration left behind would ground nothing.
  it('the retired shell rules are gone, and so is their registration', () => {
    for (const key of ['.settings-title', '.settings-screen', '.settings-head']) {
      expect(fleetRules.some((r) => ruleKey(r) === key), key).toBe(false);
      expect(INHERITED_GROUNDS[key], key).toBeUndefined();
      expect(GRANDFATHERED_UNCOVERED.has(key), key).toBe(false);
    }
  });

  it.each([
  ])('%s is registered on the page and measured in both themes', (key) => {
    expect(INHERITED_GROUNDS[key]?.under).toEqual(['var(--bg-page)']);
    expect(report.uncovered).not.toContain(key);
    const rows = rowsFor(key);
    expect(rows, key).toHaveLength(THEME_COUNT);
    for (const row of rows) {
      expect(row.detail, row.label).toContain(`${inkOf(key)} on var(--bg-page)`);
      expect(row.ratio, row.label).toBeGreaterThanOrEqual(4.5);
    }
  });

  it.each([
  ])('%s also clears AA on the desktop sidebar it sits on', (key) => {
    // Measured at d759c914 with this task's rules: --ink-secondary 8.67 dark /
    // 7.41 light, --ink-primary 15.68 / 16.58 on --bg-surface.
    for (const theme of [DARK, LIGHT]) {
      expect(ratio(inkOf(key), ['var(--bg-surface)'], theme), key).toBeGreaterThanOrEqual(4.5);
    }
  });
});

// ── fix round 1 (F15) / fix round 2 (review of d5aefc4a, item 8) ────────────
// `.build-line`/`.build-line-side--warn`/`.build-line-next` are registered
// against --bg-surface — the ground .shell-nav (styles/shell.css:131-155)
// actually paints on desktop, corrected from the false "--bg-page, no
// ancestor paints a background" claim (F15). Mirrors D-3304's
// `.settings-door` precedent above, the OTHER direction: at the mobile
// breakpoint .shell-nav sets no background of its own and falls through to
// the app shell's --bg-page instead, so this checks THAT ground clears AA
// too, off the rule's own declared ink (a retint re-measures both).
describe('.build-line/.build-line-side--warn/.build-line-next also clear AA on the mobile ground they fall through to', () => {
  // The rules moved to @ccrc/ui with their component; the GROUNDS keys moved
  // with them, and so must this scrape — a rule key is `<sheet> <selector>`,
  // so a component migration rewrites it. `rulesOf` walks into the
  // `@layer components` wrapper, so the three rules parse out unchanged.
  const buildLineRules = rulesOf(ROOT, '../ui/src/components/build-line.css');
  const inkOf = (key: string): string => {
    const rule = buildLineRules.find((r) => ruleKey(r) === key);
    expect(rule, key).toBeDefined();
    const ink = declOf((rule as { body: string }).body, 'color');
    expect(ink, key).not.toBeNull();
    return ink as string;
  };

  it.each([
    ['.build-line'],
    ['.build-line-side--warn'],
    ['.build-line-next'],
  ])('%s also clears AA on the mobile ground (--bg-page)', (key) => {
    // Measured: --ink-tertiary 6.23 dark / 5.25 light (.build-line);
    // --status-attention-text 10.89 dark / 5.45 light (the other two).
    for (const theme of [DARK, LIGHT]) {
      expect(ratio(inkOf(key), ['var(--bg-page)'], theme), key).toBeGreaterThanOrEqual(4.5);
    }
  });
});

// ── child-reclamation wave 5's child-of-run label ───────────────────────────
describe('the child-of-run label is measured, not left in the blind spot (wave 5)', () => {
  it('grounds .sess-child on the project card and clears both themes', () => {
    // Same shape as .sess-spawn/.sess-repo: a .sess-meta cell whose selector
    // names no painted ancestor, so without its INHERITED_GROUNDS entry it
    // would join the uncovered census, which new rules may not do.
    const key = '.sess-child';
    expect(INHERITED_GROUNDS[key]?.under).toEqual(['var(--bg-surface)']);
    expect(report.uncovered).not.toContain(key);
    const rows = rowsFor(key);
    // THEME_COUNT, not 2: this branch's audit measures every palette in the
    // catalogue, not only DARK and LIGHT — the same count its siblings
    // .sess-spawn and .sess-repo are held to a few describes above.
    expect(rows, key).toHaveLength(THEME_COUNT);
    for (const row of rows) expect(row.ratio, row.label).toBeGreaterThanOrEqual(4.5);
  });
});

// ── native Docs reader W5 part 1, Task 11: the Docs door and the Docs screen's chrome (M4.S1, its docs-chrome form) ──
// Every rule in docs/docs.css that sets a colour is measured in both themes, on the ground it paints itself, through
// a painted ancestor its selector names, or on a ground registered in INHERITED_GROUNDS with its reason; none joins
// the frozen census and none is grandfathered. Every palette is measured (THEME_COUNT rows a rule, as its siblings
// above), and a rule's key is its selector alone (`ruleKey`). The door has two grounds, as the retired `.settings-door`
// entry did: registered on the page, and measured here on `.shell-nav`'s --bg-surface off the rule's own ink, so a
// retint re-measures both (the `.build-line` precedent above, in the other direction).
describe('the Docs chrome is measured, not left in the blind spot (M4.S1)', () => {
  const docsRules = rulesOf(ROOT, 'src/docs/docs.css');
  const NOT_A_COLOUR = /^(inherit|currentColor|unset|initial|revert)$/i;
  const colourRules = docsRules.filter((r) => {
    const ink = declOf(r.body, 'color');
    return ink !== null && !NOT_A_COLOUR.test(ink);
  });
  /** The measured rows of one rule: the rule as a pair of its own (painted, or registered), or as a descendant
   *  measured through the painter its selector names. */
  const rowsOf = (key: string): typeof report.measured => report.measured.filter((m) => {
    const label = m.label.replace(/^\S+\s+/, '');
    return label === key || label.startsWith(`${key} [in `);
  });
  const inkOf = (key: string): string => {
    const rule = docsRules.find((r) => ruleKey(r) === key);
    expect(rule, key).toBeDefined();
    const ink = declOf((rule as { body: string }).body, 'color');
    expect(ink, key).not.toBeNull();
    return ink as string;
  };

  it('finds the sheet and its colour rules (not a vacuous pass)', () => {
    expect(report.sheets).toContain('src/docs/docs.css');
    expect(colourRules.length).toBeGreaterThanOrEqual(28);
  });

  it('measures every docs rule that sets a colour in both themes, at or above its floor', () => {
    for (const r of colourRules) {
      const key = ruleKey(r);
      expect(report.uncovered, key).not.toContain(key);
      const rows = rowsOf(key);
      expect(rows.map((m) => m.label.split(/\s+/)[0]), key).toContain('DARK');
      expect(rows.map((m) => m.label.split(/\s+/)[0]), key).toContain('LIGHT');
      expect(rows, key).toHaveLength(THEME_COUNT);
      for (const row of rows) expect(row.ratio, row.label).toBeGreaterThanOrEqual(row.floor);
    }
  });

  it('grandfathers nothing from docs.css, and every docs registration is on the page with a reason', () => {
    const docsKeys = new Set(docsRules.map(ruleKey));
    expect([...GRANDFATHERED_UNCOVERED].filter((k) => docsKeys.has(k))).toEqual([]);
    const registered = Object.entries(INHERITED_GROUNDS).filter(([k]) => docsKeys.has(k));
    expect(registered.length).toBeGreaterThanOrEqual(20);
    for (const [key, entry] of registered) {
      expect(entry.under, key).toEqual(['var(--bg-page)']);
      expect(entry.why.length, key).toBeGreaterThan(40);
      expect(docsRules.some((r) => ruleKey(r) === key), key).toBe(true);
    }
  });

  it.each([
    ['.docs-door'],
    ['.docs-door:active'],
    ['.docs-door:hover, .docs-back:hover, .docs-crumb:hover, .docs-crumbs-more:hover'],
  ])('%s is registered on the page and also clears AA on the desktop sidebar it sits on', (key) => {
    expect(INHERITED_GROUNDS[key]?.under).toEqual(['var(--bg-page)']);
    for (const row of rowsOf(key)) expect(row.detail, row.label).toContain(`${inkOf(key)} on var(--bg-page)`);
    for (const theme of [DARK, LIGHT]) {
      expect(ratio(inkOf(key), ['var(--bg-surface)'], theme), key).toBeGreaterThanOrEqual(4.5);
    }
  });

  // A text scan, NOT EXHAUSTIVE: it finds a hex colour, a colour function (`rgb(`, `rgba(`, `hsl(`, `hsla(`, `hwb(`,
  // `lab(`, `lch(`, `oklab(`, `oklch(`, `color(`) and the named colours listed below, outside comments. It does not
  // find a named colour missing from that list, a system colour (`Canvas`, `CanvasText`), or a colour that arrives
  // through an image or an `@property` initial value; `currentColor` and `transparent` are allowed on purpose.
  it('spells no literal colour (tokens only, section 4.14)', () => {
    const text = docsRules.map((r) => r.body).join(';');
    const NAMED = /:\s*[^;]*\b(black|white|red|green|blue|yellow|orange|purple|gray|grey|silver|maroon|navy|teal|olive|lime|aqua|fuchsia|pink|brown)\b/i;
    expect(text).not.toMatch(/#[0-9a-f]{3,8}\b/i);
    expect(text).not.toMatch(/(?<![\w-])(rgba?|hsla?|hwb|lab|lch|oklab|oklch|color)\(/i);
    expect(text).not.toMatch(NAMED);
  });
});

// ── settings Task R2b2 (D-5503): the cards' when-line ───────────────────────
describe("the Settings cards' when-line is measured on the card, not left in the blind spot", () => {
  it('.settings-when is grounded on --bg-surface and clears 4.5:1 in every palette', () => {
    const key = '.settings-when';
    expect(report.uncovered, key).not.toContain(key);
    expect(INHERITED_GROUNDS[key]?.under).toEqual(['var(--bg-surface)']);
    const rows = rowsFor(key);
    expect(rows, key).toHaveLength(THEME_COUNT);
    for (const row of rows) {
      expect(row.detail, row.label).toContain('var(--ink-tertiary)');
      expect(row.ratio, row.label).toBeGreaterThanOrEqual(4.5);
    }
  });
});

// ── the well hues (T4a, D-6387) ─────────────────────────────────────────────
// Colour lives in the dark wells (spec §3.1): a code block, a tool box and its ANSI spans paint a code-palette hue on
// --bg-well, the same in the chat transcript and the Docs reader (its body carries the prose hook class and renders the
// same CodeBlock). Two halves. The token half is the gate's contract (a pair per hue per palette, in
// design/contrast-check.mjs); the stylesheet half is the rules that use the hues, which left the grandfathered blind
// spot for a registration on --bg-well in INHERITED_GROUNDS.
describe('the well hues are gated', () => {
  const HUES = ['comment', 'keyword', 'string', 'number', 'function', 'type', 'tag', 'attr', 'punct'] as const;
  /** "PASS 5.24 (min 4.5) CATPPUCCIN-LATTE syn-comment / well #8b948c on #1e1e2e", keyed palette|hue. A palette's
   *  label is its name upper-cased (DARK and LIGHT are padded in the printed column, so `\s+`). */
  const synRows = new Map<string, { verdict: string; ratio: number; min: number }[]>();
  for (const line of out.split('\n')) {
    const m = /^(PASS|FAIL)\s+([\d.]+)\s+\(min ([\d.]+)\)\s+(\S+)\s+syn-(\w+) \/ well\s/.exec(line);
    if (m === null) continue;
    const key = `${m[4]}|${m[5]}`;
    synRows.set(key, [...(synRows.get(key) ?? []), { verdict: m[1] as string, ratio: Number(m[2]), min: Number(m[3]) }]);
  }

  it('every --syn-* is a gated pair on the well in every palette', () => {
    // DARK is :root; every other palette is a [data-theme] block, labelled by its upper-cased name.
    const palettes = ['DARK', ...Object.keys(report.themes.byName).map((n) => n.toUpperCase())];
    expect(palettes).toHaveLength(THEME_COUNT);
    for (const palette of palettes) {
      for (const hue of HUES) {
        const rows = synRows.get(`${palette}|${hue}`);
        expect(rows, `${palette} syn-${hue} / well`).toHaveLength(1);
        const [row] = rows as { verdict: string; ratio: number; min: number }[];
        expect(row?.min, `${palette} syn-${hue} / well`).toBe(4.5);
        expect(row?.verdict, `${palette} syn-${hue} / well`).toBe('PASS');
        expect(row?.ratio, `${palette} syn-${hue} / well`).toBeGreaterThanOrEqual(4.5);
      }
    }
    // Nothing beyond the nine hues on the well rides this label (the two diff aliases are the --diff-* pairs).
    expect(synRows.size).toBe(THEME_COUNT * HUES.length);
  });

  it("the transcript's well hues are measured, not left in the blind spot", () => {
    const sheets = stylesheets(ROOT).filter((rel) => /(^|\/)(prose|tool-card)\.css$/.test(rel));
    expect(sheets, 'the two sheets that carry the well hues').toHaveLength(2);
    const keys = sheets
      .flatMap((rel) => rulesOf(ROOT, rel))
      .filter((r) => declOf(r.body, 'color') !== null && /\.(hljs|ansi)-/.test(r.selector))
      .map(ruleKey);
    // Not a vacuous pass: the thirteen combined hljs rules and the seven ANSI hues.
    expect(keys.filter((k) => k.includes('.hljs-')).length).toBeGreaterThanOrEqual(13);
    expect(keys.filter((k) => k.includes('.ansi-')).length).toBeGreaterThanOrEqual(7);
    for (const key of keys) {
      expect(report.uncovered, key).not.toContain(key);
      expect(GRANDFATHERED_UNCOVERED.has(key), key).toBe(false);
      expect(INHERITED_GROUNDS[key]?.under, key).toEqual(['var(--bg-well)']);
      const rows = rowsFor(key);
      expect(rows, key).toHaveLength(THEME_COUNT);
      for (const row of rows) {
        expect(row.detail, row.label).toMatch(/ on var\(--bg-well\)$/);
        expect(row.ratio, row.label).toBeGreaterThanOrEqual(4.5);
      }
    }
  });

  it('measures the failed word on the card and the inline-code chip on the well, in every palette', () => {
    // Docs and compaction keep the raised pair; assistant messages use the scoped well pair.
    for (const [key, pair] of [
      ['.tool-fail', 'var(--status-dead-text) on var(--bg-surface)'],
      ['.msg-assist .md-code', 'var(--ink-primary) on var(--bg-raised)'],
      ['.msg-assist:not(.doc-body):not(.compaction-body) .md-code', 'var(--ink-on-well) on var(--bg-well)'],
    ] as const) {
      expect(report.uncovered, key).not.toContain(key);
      expect(GRANDFATHERED_UNCOVERED.has(key), key).toBe(false);
      const rows = rowsFor(key);
      expect(rows, key).toHaveLength(THEME_COUNT);
      for (const row of rows) {
        expect(row.detail, row.label).toBe(pair);
        expect(row.ratio, row.label).toBeGreaterThanOrEqual(4.5);
      }
    }
  });
});

// Task G2: a programme box borrows the four cool lane hues as the `--prog-*` aliases (tokens.css). Hue text sits on
// the hue's own tint only in the kicker, and on the card's surface everywhere else; the coordinator band is not
// tinted, because the session row's own inks fail on the tints in several palettes (a red pair is fixed by its
// ground, never by the hue). These rows pin every pair in every palette, so a rule that stops naming its ground —
// and so falls into the uncovered census — or a tint spread to another band goes red here.
describe('the programme box\'s hues (Task G2)', () => {
  const PROG_HUES = ['cyan', 'violet', 'magenta', 'blue'] as const;
  const palettes = loadThemes(ROOT).all;

  it('aliases each --prog-* token to its lane hue and tint, in every palette', () => {
    expect(palettes).toHaveLength(THEME_COUNT);
    for (const [name, theme] of palettes) {
      for (const h of PROG_HUES) {
        expect(resolveColor(`var(--prog-${h})`, theme), `${name} ${h}`).toEqual(resolveColor(`var(--acct-${h})`, theme));
        expect(resolveColor(`var(--prog-${h}-tint)`, theme), `${name} ${h}-tint`).toEqual(resolveColor(`var(--acct-${h}-tint)`, theme));
      }
    }
  });

  it('clears 4.5:1 for each hue on its own tint and on the card surface, in every palette', () => {
    for (const [name, theme] of palettes) {
      for (const h of PROG_HUES) {
        expect(ratio(`var(--prog-${h})`, [`var(--prog-${h}-tint)`], theme), `${name} ${h} on its tint`).toBeGreaterThanOrEqual(4.5);
        expect(ratio(`var(--prog-${h})`, ['var(--bg-surface)'], theme), `${name} ${h} on surface`).toBeGreaterThanOrEqual(4.5);
      }
    }
  });

  it('measures the kicker on the tint, the workers\' slugs and the coordinator\'s badge on the surface, through the stylesheet, in every palette', () => {
    for (const h of PROG_HUES) {
      for (const [key, pair] of [
        [`.pg-kicker [as .pg-kicker[data-hue='${h}']]`, 'var(--pg) on var(--pg-tint)'],
        [`.pg-tray [data-hue='${h}'] .sess-pw-prog [in .pg-tray]`, `var(--prog-${h}) on var(--bg-surface)`],
        [`.pg-elsewhere [data-hue='${h}'] .sess-pw-prog [in .pg-elsewhere]`, `var(--prog-${h}) on var(--bg-surface)`],
        // D-8817: the coordinator's badge in its programme's hue, on the coordinator band's ground, the card's surface.
        [`.pg-box[data-hue='${h}'] .pg-coord .sess-role [in .pg-coord]`, `var(--prog-${h}) on var(--bg-surface)`],
      ] as const) {
        const rows = rowsFor(key);
        expect(rows, key).toHaveLength(THEME_COUNT);
        for (const row of rows) {
          expect(row.detail, row.label).toBe(pair);
          expect(row.ratio, row.label).toBeGreaterThanOrEqual(4.5);
        }
      }
    }
    const programmeRules = rulesOf(ROOT, 'src/fleet/programmeBox.css').map(ruleKey);
    expect(programmeRules.length).toBeGreaterThan(10);
    for (const key of programmeRules) expect(report.uncovered, key).not.toContain(key);
  });

  // Desktop-polish PL5b: the waiting chip states its own ground and ink, so it is one pair in every palette whatever the hue.
  it('measures the waiting chip, ink on the surface, in every palette (the door and the plain count share the rule)', () => {
    const key = '.pg-waiting, .pg-waiting-plain';
    const rows = rowsFor(key);
    expect(rows, key).toHaveLength(THEME_COUNT);
    for (const row of rows) {
      expect(row.detail, row.label).toBe('var(--ink-primary) on var(--bg-surface)');
      expect(row.ratio, row.label).toBeGreaterThanOrEqual(4.5);
    }
    expect(report.uncovered, key).not.toContain(key);
  });

  it('tints only the kicker: every other band of the box sits on the card surface', () => {
    const tinted = rulesOf(ROOT, 'src/fleet/programmeBox.css')
      .filter((r) => /-tint\b/.test(bgOf(r.body) ?? ''))
      .map(ruleKey);
    expect(tinted).toEqual(['.pg-kicker']);
    for (const band of ['.pg-coord', '.pg-tray', '.pg-foot', '.pg-elsewhere']) {
      const rule = rulesOf(ROOT, 'src/fleet/programmeBox.css').find((r) => ruleKey(r) === band);
      expect(bgOf(rule?.body ?? ''), band).toBe('var(--bg-surface)');
    }
  });
});

// Desktop-polish PL5a (D-7712): the Waiting on you list's pills and the item view's programme band. A pill says its meaning
// in words (Blocking, Checking…, Came back, ticked; coordinator not responding), and each pill rule states its own ground
// beside its ink, so the audit measures every pair in every palette through the stylesheet and none falls into the
// uncovered census. The programme's name sits on its hue's own tint (the pair `.pg-kicker` is gated on) through
// `--pg-ink`, which is ink on the surface when the programme has no hue.
// The Models sheet's two kinds of note (model-class-advance R4, F11): a definite refusal in the error ink and a note that the
// act MAY have run in the attention ink, each on its card's own ground (--bg-raised), in every palette.
describe('the Models sheet\'s notes are measured in every palette', () => {
  it.each([
    ['.acct-models-class .acct-models-refusal--refused', 'var(--status-dead-text)', 'var(--bg-raised)'],
    ['.acct-models-class .acct-models-refusal--unknown', 'var(--status-attention-text)', 'var(--bg-raised)'],
    ['.acct-models .acct-models-failed', 'var(--status-dead-text)', 'var(--bg-sheet)'],
    ['.acct-models .acct-models-names li', 'var(--ink-primary)', 'var(--bg-sheet)'],
  ])('%s reads %s on %s at 4.5:1 or better', (key, ink, ground) => {
    const rows = rowsFor(key + ' [in ' + (ground === 'var(--bg-raised)' ? '.acct-models-class' : '.acct-models') + ']');
    expect(rows, key).toHaveLength(THEME_COUNT);
    for (const row of rows) {
      expect(row.detail, row.label).toContain(ink);
      expect(row.detail, row.label).toContain(ground);
      expect(row.ratio, row.label).toBeGreaterThanOrEqual(4.5);
    }
  });
  it('the two kinds are not painted the same ink', () => {
    const css = readFileSync(path.join(ROOT, 'src/accounts/models-sheet.css'), 'utf8');
    const inkOf = (kind: string): string => new RegExp(`--${kind}\\s*\\{\\s*color:\\s*([^;]+);`).exec(css)?.[1] ?? '';
    expect(inkOf('refused')).not.toBe('');
    expect(inkOf('unknown')).not.toBe('');
    expect(inkOf('refused')).not.toBe(inkOf('unknown'));
  });
});

describe('the Waiting on you pills and the item band (desktop-polish PL5a)', () => {
  const HUES = ['cyan', 'violet', 'magenta', 'blue'] as const;
  const SHEET = 'src/ledgers/ledgers.css';

  it('measures every pill and panel pair in every palette, through the stylesheet', () => {
    const attention = 'var(--status-attention-text) on var(--status-attention-tint)';
    const dead = 'var(--status-dead-text) on var(--status-dead-tint-solid)';
    const muted = 'var(--ink-secondary) on var(--bg-raised)';
    for (const [key, pair] of [
      ['.wl-pill', muted],
      [".wl-pill[data-tone='blocking']", attention],
      [".wl-pill[data-tone='ask']", attention],
      [".wl-pill[data-tone='checking']", 'var(--status-busy-text) on var(--accent-tint)'],
      [".wl-pill[data-tone='stale'], .wl-pill[data-tone='bounced']", dead],
      [".wl-pill[data-tone='soon'], .wl-pill[data-tone='later']", muted],
      ['.wi-act .wi-refusal', dead],
      [".wi-act .wi-status[data-stale='true']", dead],
      ['.wi-act .wi-status', 'var(--status-busy-text) on var(--accent-tint)'],
      // Desktop-polish PL9: the "Recommended" mark on a decide item's option, its reasons, and the item strip's position.
      ['.wi-act .wi-rec', 'var(--ink-primary) on var(--accent-tint)'],
      ['.wi-act .wi-why-rec', 'var(--ink-primary) on var(--bg-surface)'],
      ['.wi-nav .wi-pos', 'var(--ink-secondary) on var(--bg-page)'],
    ] as const) {
      const rows = rowsFor(key);
      expect(rows, key).toHaveLength(THEME_COUNT);
      for (const row of rows) {
        expect(row.detail, row.label).toBe(pair);
        expect(row.ratio, row.label).toBeGreaterThanOrEqual(4.5);
      }
    }
  });

  it('measures the programme name on its hue\'s tint, for each hue, in every palette', () => {
    for (const h of HUES) {
      const key = `.wi-band .wi-prog [in .wi-band] [as .wi-band[data-hue='${h}']]`;
      const rows = rowsFor(key);
      expect(rows, key).toHaveLength(THEME_COUNT);
      for (const row of rows) {
        expect(row.detail, row.label).toBe('var(--pg-ink) on var(--pg-tint)');
        expect(row.ratio, row.label).toBeGreaterThanOrEqual(4.5);
      }
    }
  });

  // Desktop-polish PL5b (D-7713): the programme view's head and cards, Goals, and the chip on the programme box. Every pair is
  // measured through the stylesheet in every palette: the name on the surface in each hue, the Goals text on the card and on
  // the "In short" box, a pending change on the attention tint.
  it('measures the programme view\'s pairs, and Goals\', in every palette, through the stylesheet', () => {
    const ink = 'var(--ink-primary) on var(--bg-surface)';
    const muted = 'var(--ink-secondary) on var(--bg-surface)';
    const attention = 'var(--status-attention-text) on var(--status-attention-tint)';
    for (const [key, pair] of [
      ['.pv-head .pv-title [in .pv-head]', ink],
      ['.pv-head .pv-sub [in .pv-head]', muted],
      ['.pv-card .pv-h [in .pv-card]', muted],
      ['.pv-card .pv-none [in .pv-card]', ink],
      ['.pg-goals .pg-goals-title, .pg-goals .pg-goals-label [in .pg-goals]', muted],
      ['.pg-goals .pg-goals-short', 'var(--ink-primary) on var(--bg-raised)'],
      ['.pg-goals .pg-goals-mod > .pg-goals-pending', attention],
    ] as const) {
      const rows = rowsFor(key);
      expect(rows, key).toHaveLength(THEME_COUNT);
      for (const row of rows) {
        expect(row.detail, row.label).toBe(pair);
        expect(row.ratio, row.label).toBeGreaterThanOrEqual(4.5);
      }
    }
  });

  // WM4's fix round 1 amendment (D-8823 `head-icon-not-word`): the head's word is gone and its programme icon stands in the programme's hue on the
  // same surface, so the row is the icon's, one per hue, as the box's badge is pinned.
  it('measures the programme\'s icon on the surface in each hue, in every palette', () => {
    for (const h of HUES) {
      const key = `.pv-head .pv-ico [in .pv-head] [as .pv-head[data-hue='${h}']]`;
      const rows = rowsFor(key);
      expect(rows, key).toHaveLength(THEME_COUNT);
      for (const row of rows) {
        expect(row.detail, row.label).toBe('var(--pg-ink) on var(--bg-surface)');
        expect(row.ratio, row.label).toBeGreaterThanOrEqual(4.5);
      }
    }
  });

  it('leaves no rule of the sheet in the uncovered census', () => {
    const keys = rulesOf(ROOT, SHEET).map(ruleKey);
    expect(keys.length).toBeGreaterThan(20);
    for (const key of keys) expect(report.uncovered, key).not.toContain(key);
  });
});

// ── native Docs reader W5, Export: the export's own chrome (docs/export/export.css; M4.S1's Export clause, M4.EX10) ──
// The app never imports this sheet: docs/export/stylesheet.ts reads it as text into every export's one <style>. Its
// <body> rule (.ccrc-export) paints the export's ground and ink and is measured on it; the one other colour rule sets
// --ink-secondary inside it and is registered in INHERITED_GROUNDS with its reason. None joins the frozen census, none
// is grandfathered, and every palette is measured, as the export may carry any of them (refinement (e)).
describe('the export chrome is measured, not left in the blind spot (M4.S1 Export clause, M4.EX10)', () => {
  const exportRules = rulesOf(ROOT, 'src/docs/export/export.css');
  const NOT_A_COLOUR = /^(inherit|currentColor|unset|initial|revert)$/i;
  const colourRules = exportRules.filter((r) => {
    const ink = declOf(r.body, 'color');
    return ink !== null && !NOT_A_COLOUR.test(ink);
  });
  const QUIET = '.ccrc-export-provenance, .ccrc-export-note, .ccrc-export-missing, .ccrc-export-caption';
  const rowsOf = (key: string): typeof report.measured => report.measured.filter((m) => {
    const label = m.label.replace(/^\S+\s+/, '');
    return label === key || label.startsWith(`${key} [in `);
  });

  it('finds the sheet and its two colour rules (not a vacuous pass)', () => {
    expect(report.sheets).toContain('src/docs/export/export.css');
    expect(colourRules.map(ruleKey).sort()).toEqual(['.ccrc-export', QUIET]);
  });

  it('measures both colour rules in every palette, at or above the floor', () => {
    for (const r of colourRules) {
      const key = ruleKey(r);
      expect(report.uncovered, key).not.toContain(key);
      const rows = rowsOf(key);
      expect(rows, key).toHaveLength(THEME_COUNT);
      for (const row of rows) expect(row.ratio, row.label).toBeGreaterThanOrEqual(row.floor);
    }
  });

  it('grandfathers nothing, and registers exactly the quiet ink, on the page, with a reason', () => {
    const keys = new Set(exportRules.map(ruleKey));
    expect([...GRANDFATHERED_UNCOVERED].filter((k) => keys.has(k))).toEqual([]);
    const registered = Object.entries(INHERITED_GROUNDS).filter(([k]) => keys.has(k));
    expect(registered.map(([k]) => k)).toEqual([QUIET]);
    expect(registered[0]?.[1].under).toEqual(['var(--bg-page)']);
    expect(registered[0]?.[1].why.length).toBeGreaterThan(40);
  });

  it('spells no literal colour (tokens only, section 4.14)', () => {
    const text = exportRules.map((r) => r.body).join(';');
    expect(text).not.toMatch(/#[0-9a-f]{3,8}\b/i);
    expect(text).not.toMatch(/(?<![\w-])(rgba?|hsla?|hwb|lab|lch|oklab|oklch|color)\(/i);
  });
});
