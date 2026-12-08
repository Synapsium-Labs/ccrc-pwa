// The browser leg's file order and its shards. Not a test file (no `*.browser.test.*` in its name);
// `vitest.browser.config.ts` names `SlowFirstSequencer`.
//
// ORDER (desktop polish Task C12, item 11): the files that set the leg's wall time start first. vitest starts the files
// it has no timings for largest first, and CI keeps no timings for this leg (the server shards' `testtimes.json` covers
// the server suite alone), so the three small wheel-chain files started last, at 462 to 589 s, and set the tail.
// Started first, they overlap the rest: simulated on run 40612653530's durations over three workers, 814 s against
// 862 s. Every other file keeps vitest's own order after them.
//
// SHARDS (D-7746): in the merge queue the leg ran as one job whose median was 17.6 min against its 20-minute timeout,
// and 46 of 203 queue jobs were cancelled at that timeout (2026-10-30 to 11-02), each ejecting its entry. CI runs it as
// `--shard=i/n` now, and `shard` below replaces vitest's hash split with a balanced one: longest file first onto the
// least-loaded shard, by the whole-file times `FILE_MS` measured in CI. CI runs five shards since Overlord wave 349
// (four since D-9026, three since D-8167, when two shards had grown to 14 to 19 minutes each; at three the second
// shard reached 20 minutes); nothing here fixes the count: `shard` reads it from vitest's `--shard=i/n`. A file the
// table does not name costs the table's median, so a new file is placed, never dropped; but a heavy file it does not
// name is placed as a light one, and the deal moves every file when any file comes or goes, so a table that falls
// behind the tree stacks its unnamed heavy files at random (wave 349: 48 of 165 files unnamed, three of them, 1,743 s,
// on one shard). One file is the floor of its shard however many shards there are, because vitest runs a file's cases
// serially in one worker: so a file that would fill a shard is split in two (the Docs drawer's, at 1,074 s, in wave 349).
// `test/browser-leg.test.ts` pins that each name in both lists is a browser file, so a renamed one reds rather than
// silently dropping out.
import path from 'node:path';
import { BaseSequencer, type TestSpecification } from 'vitest/node';

/** Slowest first, as CI's browser leg measured them (run 40612653530): wheel-chain 400 s, ask-inline 383 s,
 *  wheel-chain-chip 255 s, wheel-chain-well 221 s. */
export const SLOW_FIRST: readonly string[] = [
  'wheel-chain.browser.test.ts',
  'ask-inline.browser.test.ts',
  'wheel-chain-chip.browser.test.ts',
  'wheel-chain-well.browser.test.ts',
];

/** Each file's time in ms, by basename (D-7746): the slower of what vitest reported per file in two merge-queue runs of
 *  2026-12-06, read from their job logs once each: the green run 47703837972 (jobs 146253705618, 146253705634,
 *  146253705659 and 146253705720: 163 files, 11,674 s of file time; its fourth shard took 25.2 minutes of tests in a
 *  26-minute job) and run 47712128725 (jobs 146280025223, 146280025243, 146280025249 and 146280025342: the 163 files
 *  that finished, 12,125 s; its fourth shard was cancelled at the 30-minute limit with every finished file green, the
 *  Docs drawer still running). The one file neither run had, docs-mockup-worst-case, costs the median. The Docs drawer's
 *  two halves (`docs-drawer` and `docs-drawer-ways-in`) are the sums of their own cases' times in the full run
 *  47793731294 (job 146542152125), where the file, still whole, took 1,074 s: 531 s and 536 s. 165 files, 13,269 s.
 *  The refresh of Overlord wave 349: the table named 117 of the tree's 165 files, and the Docs drawer (867 s),
 *  reader-appearance (552 s), landing-line (390 s) and chat-history (324 s) were among the 48 costed at the median.
 *  Before it: the refresh of landing-order wave 1e (D-9026), from queue run 45527962041 (2026-11-25: 118 files, 7,887 s),
 *  which named 36 files the table did not; and before that, desktop-polish Task C19's (D-8167), from queue run
 *  42805910829 (2026-11-10: 82 files, 5,788 s). Refresh it from a newer such log when the leg's shards drift apart. */
export const FILE_MS: Readonly<Record<string, number>> = {
  'ask-inline.browser.test.ts': 634123,
  'reader-appearance.browser.test.ts': 552235,
  'docs-drawer-ways-in.browser.test.ts': 536209,
  'docs-drawer.browser.test.ts': 530938,
  'landing-line.browser.test.ts': 389909,
  'wheel-chain.browser.test.ts': 374600,
  'chat-history.browser.test.ts': 323719,
  'docs-compact-head.browser.test.ts': 301513,
  'chat-foot.browser.test.ts': 290681,
  'frame-cost.browser.test.ts': 267455,
  'tool-activity.browser.test.ts': 262210,
  'session-polish.browser.test.ts': 259872,
  'waiting.browser.test.ts': 249283,
  'delegation-rows.browser.test.ts': 240606,
  // Settings › Integrations (#3230) made it 22 cases, and wave 1e (D-9026) divided it in two files by its tests' own
  // times when it reached 870 s in queue run 45527962041; this is the 12, and its -wide sibling the other 10.
  'project-linking-card.browser.test.ts': 233961,
  'wheel-chain-chip.browser.test.ts': 226187,
  'runs-widths.browser.test.ts': 205995,
  'wheel-chain-well.browser.test.ts': 201011,
  'console-spacing.browser.test.ts': 200677,
  'testbox-manage.browser.test.ts': 188783,
  'overlord-place.browser.test.ts': 175982,
  'project-linking-card-wide.browser.test.ts': 175127,
  'reader-frame.browser.test.ts': 164129,
  'settings-overlord.browser.test.ts': 153681,
  'session-header.browser.test.ts': 143534,
  'connect-sheet.browser.test.ts': 138347,
  'phone-bar.browser.test.ts': 138306,
  'long-paste-attach.browser.test.ts': 129265,
  'reader-layouts.browser.test.ts': 124142,
  'linear-items.browser.test.ts': 121329,
  'chatgpt-sheet.browser.test.ts': 119119,
  'docs-memory-port.browser.test.ts': 118312,
  'delegation-adopt-card.browser.test.ts': 115169,
  'row-fit.browser.test.ts': 114655,
  'mail-rows.browser.test.ts': 109856,
  'lanes-row.browser.test.ts': 103636,
  'refusal-copy.browser.test.ts': 102700,
  'auth-resume.browser.test.ts': 102173,
  'overlord-chat.browser.test.ts': 100523,
  'waiting-controls.browser.test.ts': 100441,
  'overview-card.browser.test.ts': 98486,
  'drawer-prompt-glyph.browser.test.ts': 97934,
  'instrument-bar.browser.test.ts': 96326,
  'reauth-sheet.browser.test.ts': 90381,
  'docs-print.browser.test.ts': 88759,
  'item-nav.browser.test.ts': 86185,
  'sign-in-sheet.browser.test.ts': 85657,
  'reader-mode.browser.test.ts': 84738,
  'refined-phone.browser.test.ts': 84355,
  'testbox-connect.browser.test.ts': 83148,
  'single-readers.browser.test.ts': 82231,
  'docs-fragment-mark.browser.test.ts': 82130,
  'archive-claims-sheet.browser.test.ts': 80541,
  'limit-wait-row.browser.test.ts': 80157,
  'programme-box.browser.test.ts': 76940,
  'paste-chips.browser.test.ts': 75063,
  'accounts-open.browser.test.ts': 71259,
  'docs-mockup.browser.test.ts': 68048,
  'archive-unowned.browser.test.ts': 62563,
  'vaul-motion.browser.test.tsx': 62423,
  'backup-banner.browser.test.ts': 58951,
  'docs-mockup-export.browser.test.ts': 58333,
  'linear-workspaces.browser.test.ts': 58183,
  'remove-sheet.browser.test.ts': 56194,
  'overview-phone.browser.test.ts': 55314,
  'name-field.browser.test.tsx': 53756,
  'item-reading.browser.test.ts': 53711,
  'programme-work-page.browser.test.ts': 53206,
  'mockup-parse.browser.test.ts': 50111,
  'accounts-cards.browser.test.ts': 48658,
  'session-panel-words.browser.test.ts': 47333,
  'reader-places.browser.test.ts': 47120,
  'docs-review.browser.test.ts': 46705,
  'run-tally.browser.test.ts': 43503,
  'update-indicator.browser.test.ts': 43359,
  'sheet-footer.browser.test.tsx': 42829,
  'tool-group-fit.browser.test.ts': 41000,
  'sheet-desktop-arm.browser.test.tsx': 39538,
  'docs-host-characterization.browser.test.ts': 39519,
  'move-sessions.browser.test.ts': 38951,
  'reader-lab.browser.test.ts': 38753,
  'instrument-desk.browser.test.ts': 38190,
  'role-fact.browser.test.ts': 37520,
  'model-sheet-labels.browser.test.ts': 36596,
  'epic-page.browser.test.ts': 35675,
  'confirm-focus.browser.test.ts': 35654,
  'one-waiting-page.browser.test.ts': 35620,
  'history-timeline.browser.test.ts': 34473,
  'reader-history.browser.test.ts': 33381,
  'docs-own-tab.browser.test.ts': 32957,
  'waiting-doors.browser.test.ts': 32896,
  'pdf-frame.browser.test.ts': 32312,
  'sidebar-polish.browser.test.ts': 31941,
  'account-knob.browser.test.ts': 31587,
  'abandon-sheet.browser.test.ts': 31543,
  'lazy-screens.browser.test.tsx': 29718,
  'docs-comments.browser.test.ts': 29388,
  'docs-export.browser.test.ts': 28455,
  'chat-links.browser.test.ts': 27895,
  'accounts-openrouter-card.browser.test.ts': 27858,
  'sheet-stack-hide.browser.test.ts': 27046,
  'tool-well-colour.browser.test.ts': 27012,
  'refined-bar.browser.test.ts': 26850,
  'sheet-focus-ring.browser.test.tsx': 26418,
  'transcript-work-card.browser.test.ts': 26205,
  'ask-surface.browser.test.ts': 25560,
  'pdf-labs.browser.test.ts': 25242,
  'chat-colour.browser.test.ts': 24310,
  'models-sheet.browser.test.ts': 24125,
  'fleet-toggle-row.browser.test.ts': 23793,
  'settings-integrations.browser.test.ts': 23684,
  'overrides-in-force.browser.test.ts': 23635,
  'programme-docs-panel.browser.test.ts': 23619,
  'docs-mockup-libraries.browser.test.ts': 23537,
  'shadow-lanes-card.browser.test.ts': 23284,
  'item-wrap.browser.test.ts': 23119,
  'digest-widths.browser.test.ts': 22956,
  'calls-made.browser.test.ts': 22527,
  'disk-banner.browser.test.ts': 21810,
  'flows-screen.browser.test.ts': 21701,
  'programme-page.browser.test.ts': 21523,
  'compaction-fold.browser.test.ts': 21279,
  'waiting-close-run.browser.test.ts': 20265,
  'account-pool-unavailable.browser.test.ts': 20218,
  'chat-width.browser.test.ts': 20091,
  'docs-programme-list.browser.test.ts': 19723,
  'kit-screen.browser.test.ts': 18617,
  'content-focus-ring.browser.test.tsx': 18547,
  'scope-sweep-card.browser.test.ts': 18032,
  'add-project-sheet.browser.test.ts': 17810,
  'session-timers.browser.test.ts': 17337,
  'programme-runs-tab.browser.test.ts': 17266,
  'flows-move.browser.test.ts': 16747,
  'page-head-focus.browser.test.ts': 16637,
  'home-root.browser.test.ts': 13989,
  'fleet-reconnecting.browser.test.ts': 13098,
  'palette-search.browser.test.ts': 12348,
  'testbox-card.browser.test.ts': 11773,
  'build-behind.browser.test.ts': 11736,
  'pane-scope-stop-card.browser.test.ts': 10953,
  'instrument-group-seen.browser.test.ts': 10803,
  'helpers-rail.browser.test.ts': 10252,
  'browser-tools-card.browser.test.ts': 10068,
  'fleet-empty-projects.browser.test.ts': 10044,
  'docs-headers.browser.test.ts': 9755,
  'review-cap-coord.browser.test.ts': 9723,
  'stall-watch-held.browser.test.ts': 9337,
  'skin-default.browser.test.ts': 8727,
  'docs-explicit-place.browser.test.ts': 6834,
  'settings-diagnostics.browser.test.ts': 6814,
  'session-work-state.browser.test.ts': 6138,
  'models-sheet-anthropic.browser.test.ts': 6004,
  'update-sweep-line.browser.test.ts': 5922,
  'reader-mode-lab.browser.test.ts': 5508,
  'caps-dial.browser.test.ts': 5040,
  'instrument-fab.browser.test.ts': 4119,
  'label-cards.browser.test.ts': 3860,
  'testbox-builds.browser.test.ts': 3672,
  'roll-idle-card.browser.test.ts': 3647,
  'artifact-isolation.browser.test.ts': 3574,
  'programme-work-tree.browser.test.ts': 2512,
  'reader-mode-head.browser.test.ts': 2182,
  'mockup-loader.browser.test.ts': 2089,
  'docs-branch-fallback.browser.test.ts': 1799,
  'docs-print-figures.browser.test.ts': 4,
};

/** `files` (paths) with the `SLOW_FIRST` ones first, in that list's order, and the rest in the order given. */
export function slowFirst<T>(files: readonly T[], pathOf: (f: T) => string): T[] {
  const rank = (f: T): number => {
    const at = SLOW_FIRST.indexOf(path.basename(pathOf(f)));
    return at < 0 ? SLOW_FIRST.length : at;
  };
  return files.map((f, i) => ({ f, i })).sort((a, b) => rank(a.f) - rank(b.f) || a.i - b.i).map(({ f }) => f);
}

/** The median of `times`' values; 1 when it has none, so every file still costs something. */
function median(times: Readonly<Record<string, number>>): number {
  const v = Object.values(times).sort((a, b) => a - b);
  if (v.length === 0) return 1;
  const mid = v.length >> 1;
  const hi = v[mid] ?? 1;
  return v.length % 2 === 1 ? hi : ((v[mid - 1] ?? hi) + hi) / 2;
}

/**
 * Shard `index` of `count` (1-based) of `files`: longest first (ties by basename, then path), each onto the
 * least-loaded shard (ties to the lowest), by `times` (basename -> ms; a file it does not name costs its median).
 * The shards partition `files`: every file lands in exactly one, whatever `times` holds. Returned in the order given.
 */
export function balancedShard<T>(files: readonly T[], index: number, count: number, pathOf: (f: T) => string,
  times: Readonly<Record<string, number>> = FILE_MS): T[] {
  const fallback = median(times);
  const cost = (f: T): number => times[path.basename(pathOf(f))] ?? fallback;
  const order = files.map((f, i) => ({ f, i, c: cost(f), b: path.basename(pathOf(f)), p: pathOf(f) }))
    .sort((a, b) => b.c - a.c || (a.b < b.b ? -1 : a.b > b.b ? 1 : 0) || (a.p < b.p ? -1 : a.p > b.p ? 1 : 0));
  const loads = new Array<number>(count).fill(0);
  const mine = new Set<number>();
  for (const x of order) {
    let at = 0;
    for (let s = 1; s < count; s++) if ((loads[s] ?? 0) < (loads[at] ?? 0)) at = s;
    loads[at] = (loads[at] ?? 0) + x.c;
    if (at === index - 1) mine.add(x.i);
  }
  return files.filter((_, i) => mine.has(i));
}

/** `files` longest first by `times` (a file it does not name costs its median), stable for equal costs. */
export function longestFirst<T>(files: readonly T[], pathOf: (f: T) => string,
  times: Readonly<Record<string, number>> = FILE_MS): T[] {
  const fallback = median(times);
  const cost = (f: T): number => times[path.basename(pathOf(f))] ?? fallback;
  return files.map((f, i) => ({ f, i, c: cost(f) })).sort((a, b) => b.c - a.c || a.i - b.i).map(({ f }) => f);
}

/** vitest's own order (its cache and sizes), then longest first by `FILE_MS` (so a shard's long files start first and
 *  do not set its tail), then `slowFirst`; and `--shard=i/n` split by `balancedShard`. */
export class SlowFirstSequencer extends BaseSequencer {
  override async sort(files: TestSpecification[]): Promise<TestSpecification[]> {
    const pathOf = (f: TestSpecification): string => f.moduleId;
    return slowFirst(longestFirst(await super.sort(files), pathOf), pathOf);
  }

  override async shard(files: TestSpecification[]): Promise<TestSpecification[]> {
    const shard = this.ctx.config.shard;
    if (!shard) return files;
    return balancedShard(files, shard.index, shard.count, (f) => f.moduleId);
  }
}
