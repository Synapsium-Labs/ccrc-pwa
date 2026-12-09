// The 44px tap floor, for the six controls this branch added.
//
// Final-round gates review, finding 5: `vitest` runs with `css: false` (no
// `css` key in `vite.config.ts`), so NO stylesheet is ever evaluated by any
// test and no test anywhere can assert a computed 44px. The branch mitigates
// that with text-scraping CSS tests — the right call — but only two of the six
// new `--tap-min` rules were scraped (`.keycap--pr` in pr-keycap-css.test.ts,
// `.proj-archived-toggle` in fleet-css.test.ts). `.fleet-archived-row`,
// `.archive-row`, `.pr-title-input` and `.reap-go` had no coverage of any
// kind: deleting the declaration, or renaming the class on the element, was a
// silent 20px-high control on a phone.
//
// Both halves are needed and neither is sufficient:
//   - the SCRAPE proves the rule exists and is written against the shared
//     token rather than a literal `44px` that would not follow the token;
//   - the RENDER proves a real element still carries the class, which is what
//     a rule with no matching element would silently stop doing.
import { describe, it, expect, afterEach, vi, beforeEach, onTestFinished } from 'vitest';
import type { CoordCapsView } from '../../shared/api';
import { fleetSession } from './fleetFixture';
import { act, cleanup, render, screen, fireEvent, waitFor } from '@testing-library/react';
import { readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';
import type { CoordStatus, FleetSession, MailSummary, NotifyEvent, PrState, RunSummary, WsAudit } from '../../shared/api';
import { atBlock, declValue, norm, rootBody, ruleIn, stripComments } from './cssRule';
import { api } from '../src/lib/api';
import { createFleetStore, useFleetStore, type FleetStore } from '../src/stores/fleet';
import { ArchiveScreen } from '../src/screens/ArchiveScreen';
import { FleetScreen } from '../src/screens/FleetScreen';
import { renderFleet } from './fleetHost';
import { MailScreen } from '../src/screens/MailScreen';
import { RunsScreen, RowsBoard, STUCK_NOW, stuckOpen } from './runs-board';
import { CoordBanner } from '../src/fleet/CoordBanner';
import { StartProgramSheet } from '../src/fleet/StartProgramSheet';
import {
  BARE_ROW, CONTROL_ROW, CollapsibleStrip, MailStrip, SELECT, Select, TEXT_INPUT, buttonVariants,
} from '@ccrc/ui';
import { PrKeycap } from '../src/session/PrKeycap';
import { PrSheet } from '../src/session/PrSheet';
import { ReapSheet } from '../src/session/ReapSheet';
import { RootFallback, ScreenFallback } from '../src/components/RenderBoundary';
import { DOCS_MAX_IMAGES_PER_PAGE, DOCS_RASTER_TYPES, type DocPin, type DocsProjectsResponse } from '../../shared/docs';
import { DOCS_RENDER_GATE_BYTES } from '../src/lib/markdownLimits';
import { DocsScreen } from '../src/screens/DocsScreen';
import { DOCS_COMPACT_QUERY } from '../src/docs/DocsHead';
import { DocsFailureView } from '../src/docs/DocsFailureView';
import { DOC_MARKDOWN_ACTION } from '../src/docs/DocMarkdown';
import { DOC_IMAGE_TEXT, DOCS_BANNER_TEXT, DOCS_HEAD_TEXT, DOCS_RANGE_TEXT, DOCS_TOOL_TEXT, DOCS_VIEW_TEXT, SHARE_SHEET_TEXT } from '../src/docs/docsText';
import { PartBar } from '../src/docs/range/MarkdownParts';
import { RangeLeaf } from '../src/docs/range/RangeLeaf';
import type { RangeLoader, RangeTarget } from '../src/docs/range/readRange';
import { READER_MODE_TEXT } from '../src/docs/reader/readerModeWords';
import { ReaderModeOverlay } from '../src/docs/ReaderModeOverlay';
import { createReaderProgress } from '../src/docs/readerBar';
import type { ReaderDeps } from '../src/docs/ReaderFrame';
import type { ReaderMount, ReaderMountInput } from '../src/docs/reader/bridge';
import { SessionActionsSheet } from '../src/fleet/SessionActionsSheet';
import { SessionHeaderHost } from './sessionHost';
import { parseMarkdown } from '../src/lib/markdownParse';
import type { MarkdownParser } from '../src/lib/markdownRunner';
import { navigate } from '../src/lib/router';
import { renderSettings } from './settingsHost';
import { COMMIT_A, SERVED, draftOf, entry, failedAnswer, fakeLoaders, fileResponse, holder, okTree, pageAt, treeOk, type FakeLoaders } from './docsFixtures';
import { ExportSheet } from '../src/docs/ExportSheet';
import { EXPORT_TEXT } from '../src/docs/docsText';
import { PRINT_ROW_TEXT } from '../src/docs/print/printWords';
import type { ExportRequest } from '../src/docs/export/exportInput';
import { SecretField } from '../src/accounts/SecretField';

const read = (...seg: string[]): string =>
  readFileSync(path.join(import.meta.dirname, '..', 'src', ...seg), 'utf8');
/** The design system's own stylesheets — tokens.css lives in @ccrc/ui now. */
const readUi = (...seg: string[]): string =>
  readFileSync(path.join(import.meta.dirname, '..', '..', 'ui', 'src', ...seg), 'utf8');
const fleetCss = read('fleet', 'fleet.css');
const stuckCss = read('screens', 'stuck-band.css');
const cardCss = read('screens', 'programme-card.css');
const chatCss = read('session', 'chat.css');
const tokensCss = readUi('styles', 'tokens.css');
/** The mail strip is the design system's now, and its stylesheet travelled
 *  with it — the tap floor is asserted where the rule actually lives. */
const mailStripCss = readUi('components', 'mail-strip.css');
const docsCss = read('docs', 'docs.css');
const overviewCss = read('inspector', 'overview.css');

// Fix round 3, verifier P5. These three stylesheets belong to the ui-css lane
// and are being edited in parallel with this file, so the scrape must survive
// any reasonable reformatting of them — grouped selector lists, moved braces,
// re-indentation, comments — and fail only on the thing it asserts. It reads
// the rules through the shared, formatting-insensitive helper rather than a
// fourth hand-rolled regex; `test/cssRule.ts` carries the reasoning, including
// why a text scrape is the right tool here at all (jsdom evaluates no
// stylesheet, so no test can assert a computed 44px).

afterEach(() => { cleanup(); vi.unstubAllGlobals(); vi.restoreAllMocks(); });

// — fixtures —

const sess = (over: Partial<FleetSession> = {}): FleetSession => (fleetSession({ project: 'project-d', workspace: 'quiet-basin', branch: 'ws/quiet-basin', ...over }));

const prState = (over: Partial<PrState> = {}): PrState => ({
  phase: 'none', number: null, url: null, title: null, checks: null, checkNames: null,
  ahead: 3, reason: null, checkedAt: Date.now() - 60_000, mergedAt: null, retryAt: null, ...over,
});

const wsAudit: WsAudit = {
  id: 'demo-quiet-basin', branch: 'ws/quiet-basin', registryBranch: 'ws/quiet-basin', drift: '',
  base: 'origin/main', workdir: '/w/quiet-basin',
  project: 'project-d', repo: 'o/r', exists: true, headMatchesRegistry: true, reaping: null,
  alive: true, started: true, unit: 'enabled',
  dirty: [], ignored: [], ignoredCount: 0, ignoredBytes: 0, sensitive: [], sensitiveFiltered: 0,
  clips: [], stashes: 0, worktreeBytes: 500_000_000, commitsAheadOfBase: 1,
  pr: { number: 7, url: 'u', mergeCommit: 'x', headRefOid: 'y' },
  merge: { proof: 'ancestor', fetchedAt: Math.floor(Date.now() / 1000) },
  transcript: '/t.jsonl', children: [], verdict: 'reapable', detail: '', token: 'q'.repeat(64), sentence: '',
};

/** Store whose ReconnectingSocket gets an inert fake — connect() is harmless. `fetchFeed` is the store's feed reader,
 *  which `MailScreen` reads through `refreshFeed()` (C7n, D-7209). */
const makeStore = (fetchFeed?: () => Promise<{ events: NotifyEvent[] }>): FleetStore => createFleetStore({
  makeSocket: () => ({ onopen: null, onmessage: null, onclose: null, onerror: null,
    close(): void {} }) as unknown as WebSocket,
  ...(fetchFeed === undefined ? {} : { fetchFeed }),
});

// Build 7 Task 5 — RunSummary as PR I actually shipped it (see
// runs-screen.test.tsx's own fixture comment for the field-shape reconciliation).
const run = (over: Partial<RunSummary> = {}): RunSummary => ({
  id: 3, program: 'build4-transcript-surface', programTitle: 'Build 4: transcript surface',
  wave: 3, waveOf: 4, project: 'ccrc-pwa', homeProject: null,
  sessionId: 'ccrc-pwa-clear-cove', workspace: 'clear-cove', branch: 'ws/clear-cove',
  state: 'working', kind: 'work', reviews: null,
  claimedBy: 'ccrc-pwa-coordinator', resumed: false, clearedAt: null,
  openedAt: Date.now() - 1_000_000, dispatchStartedAt: null,
  dispatchedAt: Date.now() - 900_000, closedAt: null,
  handoffCommit: null, items: { done: 3, total: 7 }, unreadMail: 0,
  // F7's per-run health facts. All-clear, deliberately: every case in this file
  // predates the warn row and must keep rendering exactly as it did.
  health: { mailOutstanding: 0, mailParked: 0, mailReplayMax: 0, doneRejects: 0,
            lastRejectCode: null, briefQueued: true, clearError: null,
            coordKickoffPendingSince: null }, childReclaim: null, reviewCap: null, hadChild: false, ...over,
});

const coordStatus = (over: Partial<CoordStatus> = {}): CoordStatus =>
  ({ pause: 'clear', mail: 'clear', reclaim: 'clear', childReclaimAttention: [], ...over });

const mailItem = (over: Partial<MailSummary> = {}): MailSummary => ({
  id: 1, deliveryId: 1, at: Date.now() - 30_000, fromId: 'coordinator', toId: 'ccrc-pwa-clear-cove',
  runId: 3, kind: 'question', subject: 'rebase before you start?',
  artifacts: [], state: 'delivered',
  attempts: 0, lastError: null,
  // D-792: no gate is holding this fixture — the shape of a delivery nothing
  // has refused. A test that wants a wedged one overrides these four.
  lastGate: null, gateCount: 0, gateSince: null, gateAt: null,
  ...over,
});

// — the token itself —

/** The caps dial's reader, held for every board render in this file. `RunsScreen`
 *  injects it (see that prop's own docstring): a loader left to the global
 *  `fetch` puts a request into every test that renders the board, and the
 *  assertions here are about which routes the board calls. `never` keeps the
 *  control unrendered, which is what these tests want it to be. */
const NO_CAPS = (): Promise<CoordCapsView> => new Promise<CoordCapsView>(() => {});

describe('the tap-target token', () => {
  it('is the 44px acceptance criterion, so every rule below inherits it from one place', () => {
    // The DECLARATION, not the three spaces tokens.css currently aligns it
    // with: a formatter closing that gap is not a regression in the tap floor.
    expect(declValue(rootBody(tokensCss), '--tap-min')).toBe('44px');
  });
});

// — the four rules the gates review found uncovered —

// AND SO DID FIVE BARE ROWS. `.fleet-archived-row`, `.fleet-runs-row`,
// `.proj-released-toggle`, `.proj-archived-toggle` and `.archive-row`
// declared the same six declarations — a full-width left-aligned tap target
// with no chrome at all — and are `<BareRow>` now. Each render half below is
// untouched.
function expectBareRowIsATarget(): void {
  expect(BARE_ROW).toContain('min-h-tap');
  expect(BARE_ROW).not.toContain('44px');
}

describe('.fleet-archived-row — the fleet footer route into the archive', () => {
  it('is at least one tap tall, off the shared token', () => {
    expectBareRowIsATarget();
  });

  it('is the class the rendered footer row actually carries', () => {
    const store = makeStore();
    renderFleet(<FleetScreen store={store} />);
    act(() => {
      store.setState({
        conn: 'open',
        sessions: [sess({ id: 'a', project: 'alpha', workspace: 'quiet-mesa',
          archivedAt: 100, archivedBytes: 1_200_000_000 })],
      });
    });
    const row = screen.getByRole('button', { name: /archived on disk · 1 · 1\.2 gb/i });
    expect(row).toHaveClass('fleet-archived-row');
  });
});

describe('.archive-row — every row on the archive screen', () => {
  it('is at least one tap tall, off the shared token', () => {
    expectBareRowIsATarget();
  });

  it('is the class every rendered archive row actually carries', () => {
    render(<ArchiveScreen
      sessions={[
        sess({ id: 'a', project: 'alpha', workspace: 'quiet-mesa', archivedAt: 100, archivedBytes: 1 }),
        sess({ id: 'b', project: 'beta', workspace: 'still-cove', archivedAt: 200, archivedBytes: null }),
      ]}
      onOpen={() => {}} />);
    const rows = screen.getAllByRole('button', { name: /^workspace / });
    expect(rows).toHaveLength(2);
    for (const row of rows) expect(row).toHaveClass('archive-row');
  });
});

describe('.pr-title-input — the one editable field in the PR composer', () => {
  it('is at least one tap tall, off the shared token', () => {
    // A text input below the floor is worse than a short button: the target
    // has to be hit to place a caret, not merely pressed.
    //
    // THE FLOOR MOVED FROM A RULE TO A COMPONENT. This field and
    // `.pool-new-input` declared the same nine declarations; both are
    // `<TextInput>` wearing `TEXT_INPUT_INLINE` now, and the floor is the
    // component's — shared with the three fields that were already its.
    expect(TEXT_INPUT).toContain('min-h-tap');
    expect(TEXT_INPUT).not.toContain('44px');
  });

  it('and so is every dropdown, off the same token in the same package', () => {
    // The app's two `<select>`s wore `.route-select`, whose `min-height:
    // var(--tap-min)` `control-census.test.ts` used to verify as a TOKEN claim
    // against the stylesheet. There is no rule to read any more — the chooser
    // is `<Select>` — so the floor is read where it now lives. A `<select>`
    // under the floor is the same defect as a short field: it has to be hit to
    // open a list, and on a phone that list is a sheet.
    expect(SELECT).toContain('min-h-tap');
    expect(SELECT).not.toContain('44px');
  });

  it('keeps that floor on the chooser that drops the component\'s width', () => {
    // The fleet head's class chooser passes `w-auto flex-none max-w-full`, and
    // tailwind-merge REMOVES the component's `w-full` rather than letting it
    // lose a specificity tie (`fleet-css.test.ts` pins that mechanism). What
    // is checked here is that the merge takes the width and nothing else: the
    // floor has to survive the one call site that overrides anything.
    const { container } = render(
      <Select aria-label="Class" className="w-auto flex-none max-w-full" defaultValue="">
        <option value="">Coordinator row</option>
      </Select>,
    );
    const el = container.querySelector('select');
    expect(el).toHaveClass('w-auto');
    expect(el).not.toHaveClass('w-full');
    expect(el, 'the tap floor did not survive the width override').toHaveClass('min-h-tap');
  });

  it('is the class the rendered title field actually carries', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify({
      pr: prState(),
      draft: { title: 'the work', body: '## Commits\n' },
      facts: { branch: 'ws/quiet-basin', baseShort: 'main', repo: 'o/r', commits: 3, dirty: 0 },
    }), { status: 200, headers: { 'content-type': 'application/json' } })));
    render(<PrSheet session={sess({ pr: prState() })} open onClose={() => {}} onReap={() => {}} />);
    expect(await screen.findByLabelText(/^title$/i)).toHaveClass('pr-title-input');
  });
});

describe('.reap-go — the destructive confirm', () => {
  it('is at least one tap tall, off the shared token', () => {
    // The one button on this branch that deletes a worktree. A mis-tap here
    // is not recoverable by tapping again somewhere else.
    expect(declValue(ruleIn(chatCss, '.reap-go'), 'min-height')).toBe('var(--tap-min)');
  });

  it('is the class the rendered Remove button actually carries', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify(wsAudit),
      { status: 200, headers: { 'content-type': 'application/json' } })));
    render(<ReapSheet session={sess({ archivedAt: 1 })} open onClose={() => {}} onReaped={() => {}} />);
    expect(await screen.findByRole('button', { name: 'Remove quiet-basin · 500 MB' }))
      .toHaveClass('reap-go');
  });
});

// — the two the branch already scraped, checked for the ELEMENT half only —
//
// pr-keycap-css.test.ts and fleet-css.test.ts already scrape these rules. What
// neither does is prove the class is still on a rendered control, which is the
// other way a 44px floor stops applying.

describe('the two rules that were already scraped still reach a real element', () => {
  beforeEach(() => { window.localStorage.clear(); });

  it('.keycap--pr is on the rendered PR keycap', () => {
    render(<PrKeycap pr={prState({ phase: 'open', number: 42 })} onOpen={() => {}} />);
    expect(screen.getByRole('button')).toHaveClass('keycap--pr');
  });

  it('.proj-archived-toggle is on the rendered Archived (n) sub-fold', () => {
    const store = makeStore();
    renderFleet(<FleetScreen store={store} />);
    act(() => {
      store.setState({
        conn: 'open',
        sessions: [
          sess({ id: 'a', project: 'alpha', workspace: 'quiet-mesa', archivedAt: 100, bucket: 'archived' }),
          // A change just now keeps the project open (D-6088 rolls up a quiet one).
          sess({ id: 'b', project: 'alpha', workspace: 'live-one', archivedAt: null, statusUpdatedAt: Date.now() }),
        ],
      });
    });
    expect(screen.getByRole('button', { name: /archived \(1\)/i })).toHaveClass('proj-archived-toggle');
  });

  it('.proj-released-toggle and .proj-released-archive are on the rendered Released (n) sub-fold', () => {
    const store = makeStore();
    renderFleet(<FleetScreen store={store} />);
    const releasedFrom = { runId: 1, program: 'lifecycle', programTitle: null, claimedBy: 'coord', closedAt: 1, child: false };
    act(() => {
      store.setState({ conn: 'open', sessions: [sess({ id: 'r', project: 'alpha', workspace: 'done-one', releasedFrom, statusUpdatedAt: Date.now() })] });
    });
    const toggle = screen.getByRole('button', { name: /released \(1\)/i });
    expect(toggle).toHaveClass('proj-released-toggle');
    fireEvent.click(toggle);
    expect(screen.getByRole('button', { name: 'Archive all 1 released workspace in alpha' })).toHaveClass('proj-released-archive');
  });

  it('keeps every floored rule on the token, never a bare 44px literal', () => {
    // The title no longer states a COUNT. It said "eighteen" while the list
    // below held twenty-one — a hand-kept number beside a list that grows,
    // which is the exact defect the box-token census (D-1156/D-1162) exists to
    // stop, found in this file by wave 6's own self-review. The list IS the
    // claim; a number restating its length is a second thing to keep in step
    // with it and buys nothing, so it is gone rather than corrected.
    // A literal would not follow `--tap-min` if the acceptance criterion ever
    // moves, and would not be found by the scrapes above either. Build 7 Task
    // 4 (`.mail-badge`), Task 5 (`.fleet-runs-row`, `.run-row`, `.run-open`),
    // Task 6 (`.mail-strip-head`),  — `.mail-back` and `.runs-back` left this
    // loop with the other three back chevrons when they became `BackButton`;
    // their floor is asserted against the component below,
    // Build 4 Task 12 (`.run-abandon`) and Task 13
    // join the same loop rather than getting their own — one place where
    // "every floored rule stays on the token" is checked, not a second copy
    // of the assertion per branch.
    for (const rule of [
       ruleIn(chatCss, '.reap-go'), ruleIn(chatCss, '.keycap--pr'),
      ruleIn(fleetCss, '.mail-badge'),
      ruleIn(fleetCss, '.run-row'), ruleIn(fleetCss, '.run-row .run-open'),
      ruleIn(fleetCss, '.run-row .run-abandon'),
      ruleIn(fleetCss, '.caps-input'), ruleIn(fleetCss, '.mail-chip'),
      ruleIn(fleetCss, '.proj-released-archive'),
      ruleIn(docsCss, '.docs-door'), ruleIn(docsCss, '.docs-back'), ruleIn(docsCss, '.docs-crumb'),
      ruleIn(docsCss, '.docs-row'), ruleIn(docsCss, '.docs-fresh'), ruleIn(docsCss, '.docs-copy'),
      ruleIn(docsCss, '.docs-action'), ruleIn(docsCss, '.docs-filter'), ruleIn(docsCss, '.docs-nodocs > summary'),
      ruleIn(docsCss, '.docs-mockup-fold > summary'),
      ruleIn(docsCss, '.btn-ghost.docs-banner-action'), ruleIn(docsCss, '.doc-img-link'),
      ruleIn(docsCss, '.docs-more'),
      ruleIn(docsCss, '.docs-title'), ruleIn(docsCss, '.docs-tool'),
      ruleIn(docsCss, '.btn-ghost.docs-part-prev'), ruleIn(docsCss, '.btn-ghost.docs-part-next'),
      ruleIn(docsCss, '.btn-ghost.docs-range-cancel'), ruleIn(docsCss, '.btn-ghost.docs-range-download'),
    ]) {
      // Comments off: a rule may legitimately MENTION 44px in prose
      // explaining the token, and that is not a hardcoded literal.
      expect(norm(stripComments(rule))).not.toContain('44px');
      expect(norm(stripComments(rule))).toContain('var(--tap-min)');
    }
  });
});

// — Build 7, Task 4: the mail door and its screen's own back control —

describe('.settings-index-row — the Settings index, one row per section (settings Task R2b1, D-5504)', () => {
  it('is at least 64px tall on a phone, the index row floor (spec §4.2), above the tap token', () => {
    const rule = ruleIn(read('screens', 'settings', 'settings.css'), '.settings-index-row');
    expect(declValue(rule, 'min-height')).toBe('max(64px,var(--tap-min))');
    expect(stripComments(read('screens', 'settings', 'settings.css'))).not.toMatch(/@media[^{]*pointer[^{]*\{[^}]*\.settings-index-row/);
  });

  it('is the class every rendered index row carries', () => {
    vi.stubGlobal('fetch', vi.fn(() => new Promise(() => {})));
    vi.spyOn(api, 'updates').mockReturnValue(new Promise(() => {}));
    vi.spyOn(api, 'stallWatch').mockReturnValue(new Promise(() => {}));
    vi.spyOn(api, 'collectLane').mockReturnValue(new Promise(() => {}));
    renderSettings(null);
    const rows = screen.getAllByRole('link').filter((a) => a.hasAttribute('data-section'));
    // Seven: the six drawn without overlord-v1, and Debug (polish wave 214), drawn always.
    expect(rows).toHaveLength(7);
    for (const row of rows) expect(row).toHaveClass('settings-index-row');
    navigate('/');
  });
});

// THE BACK CHEVRON'S FLOOR MOVED FROM A RULE TO A COMPONENT. All five
// `.*-back` rules became @ccrc/ui's `BackButton`, so there is no stylesheet
// rule left to scrape. The claim is unchanged and the chain is one link
// longer: `min-w-tap`/`min-h-tap` resolve through theme.css's
// `--spacing-tap: var(--tap-min)`, which `test/theme-bridge.test.ts` pins —
// so a utility that silently stopped resolving to the token would red there.
// The render half of each pair below is untouched: the hook class is still on
// the element, which is the half that proves the floor reaches real markup.
const backButton = readUi('primitives', 'back-button.tsx');

// AND SO DID FOUR QUIET CONTROLS. `.coord-toggle`, `.child-reclaim-toggle`,
// `.caps-save` and `.program-start-door` declared the same eleven
// declarations — three of them byte-identical — and are one cva variant now.
// Their floor is asserted against the composed class string rather than four
// rules, and the render half of each pair below is untouched: the hook class
// is still on the element, which is the half that proves the floor reaches
// real markup.
const QUIET = buttonVariants({ variant: 'quiet', size: 'fit' });
function expectQuietIsATarget(): void {
  expect(QUIET).toContain('min-h-tap');
  expect(QUIET).not.toContain('44px');
}

// AND SO DID THREE CONTROL ROWS. `.coord-banner`, `.child-reclaim-banner` and
// `.caps-control` declared the same twelve; what is left of each in fleet.css
// is the two-declaration ground its descendants are measured against, so the
// floor is read off `<ControlRow>` instead.
describe('the control row — one shape where three rules were', () => {
  it('is at least one tap tall, off the shared token', () => {
    expect(CONTROL_ROW).toContain('min-h-tap');
    expect(CONTROL_ROW).not.toContain('44px');
  });
  it('supplies no ground of its own — the consumer keeps that, for the audit', () => {
    // The split this component exists to hold. A `bg-*` creeping in here is
    // the change that would un-measure nine descendant rules in fleet.css,
    // silently, with every gate still green.
    expect(CONTROL_ROW).not.toMatch(/\bbg-/);
    expect(CONTROL_ROW).not.toMatch(/\btext-ink-/);
  });
});

describe('.mail-back — the feed’s back control', () => {
  it('is at least one tap square, off the shared token', () => {
    expect(backButton).toContain('min-w-tap');
    expect(backButton).toContain('min-h-tap');
    // No bare literal, the same bind the scrape loop above applies to rules.
    expect(backButton).not.toContain('44px');
  });
  it('is the class the rendered control actually carries', () => {
    render(<MailScreen store={makeStore(async () => ({ events: [] }))} />);
    expect(screen.getByLabelText(/back to fleet/i)).toHaveClass('mail-back');
  });
});

// — Cross-repo wave 2, Task 8: the feed's programme filter chips —

describe('.mail-chip — the feed’s programme filter', () => {
  it('is at least one tap square, off the shared token', () => {
    expect(declValue(ruleIn(fleetCss, '.mail-chip'), 'min-height')).toBe('var(--tap-min)');
  });
  it('is the class the rendered chip actually carries — the All chip and a programme one alike', async () => {
    // `groups.size > 1` is what makes the filter row render at all — two
    // records naming two different runs, each resolved to its own programme.
    const events: NotifyEvent[] = [
      { seq: 1, at: Date.now() - 2000, kind: 'mail', sessionId: 'a', title: 'x', body: '', runId: 5 },
      { seq: 2, at: Date.now() - 1000, kind: 'mail', sessionId: 'b', title: 'y', body: '', runId: 6 },
    ];
    const runs = [
      { id: 5, program: 'build9b', programTitle: 'Build 9b' },
      { id: 6, program: 'crossrepo', programTitle: 'Cross-repo' },
    ] as unknown as RunSummary[];
    render(<MailScreen store={makeStore(async () => ({ events }))}
                        loadRuns={async () => ({ runs })} />);
    expect(await screen.findByRole('button', { name: 'Build 9b' })).toHaveClass('mail-chip');
    expect(screen.getByRole('button', { name: 'All' })).toHaveClass('mail-chip');
  });
});

// — Build 7, Task 5: the run board's footer door, back control and rows —

describe('.fleet-runs-row — the only door to /runs', () => {
  it('is at least one tap tall, off the shared token', () => {
    expectBareRowIsATarget();
  });
  it('is the class the rendered footer row actually carries, once a runs frame has landed', () => {
    const store = makeStore();
    renderFleet(<FleetScreen store={store} />);
    act(() => { store.setState({ conn: 'open', sessions: [sess()], runs: [], runsFrameSeen: true }); });
    expect(screen.getByRole('button', { name: /runs · none active/i })).toHaveClass('fleet-runs-row');
  });
  // Review finding 11/23: before any `{type:'runs'}` frame has landed, the
  // row must not assert "none active" as fact — `runsFrameSeen` distinguishes
  // "genuinely none" from "hasn't said yet", the same way `RunsScreen` itself
  // already reads the flag.
  it('reads unknown, not "none active", before runsFrameSeen', () => {
    const store = makeStore();
    renderFleet(<FleetScreen store={store} />);
    act(() => { store.setState({ conn: 'open', sessions: [sess()] }); });
    expect(screen.queryByRole('button', { name: /runs · none active/i })).toBeNull();
    expect(screen.getByRole('button', { name: /runs · —/i })).toHaveClass('fleet-runs-row');
  });
  // Review finding 20: this is the only door to /runs, so it must render in
  // EVERY arm of the `sessions.length` ternary, not only the populated one —
  // including spec §8's "fleet host unreachable" case, which renders the
  // first-run panel (an honest `sessions: []`, `conn: 'open'`).
  it('renders in the first-run (zero-session) arm, not only the populated one', async () => {
    const store = makeStore();
    renderFleet(<FleetScreen store={store} />);
    act(() => { store.setState({ conn: 'open', sessions: [] }); });
    // The empty block is drawn once the first-run read settles, never before (effortless install wave 10, fix round 2).
    expect(await screen.findByText('No sessions yet')).toBeTruthy();
    expect(screen.getByRole('button', { name: /runs ·/i })).toHaveClass('fleet-runs-row');
  });
});

describe('.runs-back — the run board’s own back control', () => {
  it('is at least one tap square, off the shared token', () => {
    expect(backButton).toContain('min-h-tap');   // the same component .mail-back is
  });
  it('is the class the rendered control actually carries', () => {
    render(<RunsScreen store={makeStore()} loadRuns={async () => ({ runs: [] })} loadCaps={NO_CAPS} />);
    expect(screen.getByLabelText(/back to fleet/i)).toHaveClass('runs-back');
  });
});

describe('.run-row and .run-open — every row on the run board', () => {
  it('.run-row is at least one tap tall, off the shared token', () => {
    expect(declValue(ruleIn(fleetCss, '.run-row'), 'min-height')).toBe('var(--tap-min)');
  });
  it('.run-open is at least one tap tall, off the shared token', () => {
    expect(declValue(ruleIn(fleetCss, '.run-row .run-open'), 'min-height')).toBe('var(--tap-min)');
  });
  it('.run-open is the class the rendered row’s own button actually carries', () => {
    const store = makeStore();
    // `runsFrameSeen: true` alongside `runs` — the real store only ever sets
    // these together (`onMessage`'s `{type:'runs'}` arm, stores/fleet.ts), so
    // this is what makes the row trustworthy enough to render immediately
    // rather than the "no answer yet" loading state (review finding 19).
    act(() => { store.setState({ runs: [run()], runsFrameSeen: true }); });
    render(<RowsBoard store={store} loadRuns={async () => ({ runs: [] })} loadCaps={NO_CAPS} />);
    expect(screen.getByRole('button', { name: /Build 4: transcript surface · wave 3 of 4/i })).toHaveClass('run-open');
  });
});

// — Build 4, Task 11: the pause banner's own toggle —

describe('.coord-toggle — the pause banner’s own toggle', () => {
  it('is at least one tap tall, off the shared token', () => {
    expectQuietIsATarget();
  });
  it('is the class the rendered toggle actually carries, once a coord frame has landed', () => {
    const store = makeStore();
    act(() => { store.setState({ coord: coordStatus({ pause: 'set' }), coordFrameSeen: true }); });
    render(<CoordBanner store={store} />);
    expect(screen.getByRole('button')).toHaveClass('coord-toggle');
  });
  // The banner's own "frame not yet seen" gate (`CoordBanner.tsx`) — before
  // any `coord` frame has landed, there is no toggle to find at all.
  it('renders no toggle before any coord frame has landed', () => {
    render(<CoordBanner store={makeStore()} />);
    expect(screen.queryByRole('button')).toBeNull();
  });
});

// — Build 7, Task 6: the session mail strip's own collapsed head —

describe('.mail-strip-head — the session mail strip’s door to its rows', () => {
  it('is at least one tap tall, off the shared token', () => {
    expectBareRowIsATarget();
  });
  it('is the class the rendered head control actually carries', () => {
    render(<MailStrip mail={[mailItem()]} />);
    expect(screen.getByRole('button', { expanded: false })).toHaveClass('mail-strip-head');
  });
});

// — Build 4, Task 12: the run row's own abandon control (spec §4.3, D-287 (was D-B4-14)) —

describe('.run-abandon — the stuck row\'s release, a sibling of .run-open', () => {
  beforeEach(stuckOpen);
  it('is at least one tap tall AND wide, off the shared token', () => {
    expect(declValue(ruleIn(fleetCss, '.run-row .run-abandon'), 'min-height')).toBe('var(--tap-min)');
    expect(declValue(ruleIn(fleetCss, '.run-row .run-abandon'), 'min-width')).toBe('var(--tap-min)');
  });
  it('is the class the rendered row control actually carries', () => {
    const store = makeStore();
    act(() => { store.setState({ runs: [run({ stuck: STUCK_NOW })], runsFrameSeen: true }); });
    render(<RunsScreen store={store} loadRuns={async () => ({ runs: [] })} loadCaps={NO_CAPS} />);
    expect(screen.getByRole('button', { name: /abandon run 3/i })).toHaveClass('run-abandon');
  });
  // D-287's own reason for existing: a stuck row with no session (so nothing to open but the run's page) still gets the
  // control, and an ordinary row gets none (D-8074, Task 13).
  it('is present on a stuck row with no session, and absent from an ordinary one', () => {
    const store = makeStore();
    act(() => { store.setState({ runs: [run({ sessionId: null, state: 'planned', stuck: STUCK_NOW })], runsFrameSeen: true }); });
    render(<RunsScreen store={store} loadRuns={async () => ({ runs: [] })} loadCaps={NO_CAPS} />);
    expect(screen.getByRole('button', { name: /abandon run 3/i })).toHaveClass('run-abandon');
    cleanup();
    act(() => { store.setState({ runs: [run({ sessionId: null, state: 'planned' })], runsFrameSeen: true }); });
    render(<RunsScreen store={store} loadRuns={async () => ({ runs: [] })} loadCaps={NO_CAPS} />);
    expect(screen.queryByRole('button', { name: /abandon run 3/i })).toBeNull();
  });
});

// — The Stuck band's heads (the runs rebuild, D-8074, Task 13): the fold toggle and the group control keep the floor —

describe('the Stuck band\'s heads', () => {
  it('the fold toggle and the group control are at least one tap tall, off the shared token', () => {
    expect(declValue(ruleIn(stuckCss, '.stuck-head .stuck-head-toggle'), 'min-height')).toBe('var(--tap-min)');
    expect(declValue(ruleIn(stuckCss, '.stuck-head .stuck-head-group'), 'min-height')).toBe('var(--tap-min)');
  });
});

// — The programme cards (the runs rebuild, D-8075, Task 18): every link and fold toggle keeps the floor —

describe('the programme cards', () => {
  it('the name, the needs-you link, the fold toggles and All runs are at least one tap tall, off the shared token', () => {
    for (const sel of ['.programme-card .programme-card-name', '.programme-finished-row .programme-card-name',
      '.programme-card .programme-card-marker', '.programme-fold .programme-fold-toggle', '.programme-fold .programme-finished-all']) {
      expect(declValue(ruleIn(cardCss, sel), 'min-height'), sel).toBe('var(--tap-min)');
    }
  });
});

// — Build 4, Task 13: the run board's own door onto a new program, and the
// start-a-program sheet's own confirm control (spec §4.4) —

describe('.program-start-door — the only door onto a new program', () => {
  it('is at least one tap tall, off the shared token', () => {
    expectQuietIsATarget();
  });
  it('is the class the rendered footer control actually carries', () => {
    const store = makeStore();
    render(<RunsScreen store={store} loadRuns={async () => ({ runs: [] })} loadCaps={NO_CAPS} />);
    expect(screen.getByRole('button', { name: /start a programme/i })).toHaveClass('program-start-door');
  });
});

describe('.program-start-go — the sheet’s own confirm control', () => {
  it('is at least one tap tall, off the shared token', () => {
    expectQuietIsATarget();
  });
  it('is the class the rendered confirm button actually carries', async () => {
    // The sheet reads the app-wide fleet store's projection, which that store's one /api/accounts poll writes
    // (C8, D-6440); reset when the case ends.
    act(() => { useFleetStore.setState({ projected: { wrapper: 'claude', score: 5 } }); });
    onTestFinished(() => { useFleetStore.setState({ projected: undefined }); });
    const store = makeStore();
    render(<StartProgramSheet open onClose={() => {}} fleet={store}
      openRunProjects={new Set<string>()}
      loadProjects={async () => ({ roots: [], projects: [{ name: 'ccrc-pwa', workdir: '/w' }] })} />);
    fireEvent.click(await screen.findByRole('button', { name: /ccrc-pwa/i }));
    expect(await screen.findByRole('button', { name: /^start/i })).toHaveClass('program-start-go');
  });
});

// THE STRIP CHROME'S HEAD, ALL THREE AT ONCE — and a census rather than a
// third named control, because naming them one at a time is how their heights
// came to differ without anyone saying so.
//
// `CollapsibleStrip` gives MailStrip, TaskStrip and HotFilesStrip one shape,
// and each keeps its own skin. Their heads were three heights on main:
// `.mail-strip-head` floored at `--tap-min`, `.task-head` at `--sp-8` (32px,
// under the spec criterion, on the control that opens the plan) and
// `.hotfiles-head` at nothing at all, sizing to its content. The extracted
// chrome levelled all three to 44 — a visual change (+12px on the session
// screen's task strip), which the operator ruled out of this change
// (2026-10-15). So the difference is said out loud, as `headFloor`, and pinned
// here per strip rather than levelled.
//
// Derived from one list, so a fourth strip is a one-line addition here and a
// red suite until it is made — not a silent fourth spelling.
describe('every strip head keeps the height it had on main — the whole chrome, not one control', () => {
  const HEADS: [string, string, string][] = [
    ['mail-strip.css', '.mail-strip .mail-strip-head', mailStripCss],
    ['task-strip.css', '.task-head', readUi('components', 'task-strip.css')],
    ['fleet.css', '.hotfiles-head', fleetCss],
    ['workflow-strip.css', '.helpers-strip .helpers-head', readUi('components', 'workflow-strip.css')],
  ];

  // THE FLOOR IS CHOSEN IN ONE COMPONENT, PER STRIP. All three heads declared
  // the same ten declarations and `CollapsibleStrip` builds its head from
  // `BARE_ROW`, which carries `min-h-tap`; `headFloor` replaces that for the
  // two heads that were shorter on main, and `cn` knows `min-h-tap` is a
  // min-height, so exactly one survives. Each sheet keeps only its ink, so
  // there is no `min-height` left in a sheet to scrape.
  it('composes BARE_ROW, and each head wears exactly one min-height', () => {
    expect(BARE_ROW).toContain('min-h-tap');
    expect(BARE_ROW).not.toContain('44px');
    // AND THE COMPONENT ACTUALLY WEARS IT. Asserting the constant alone left
    // a measured hole: a mutation that stopped `CollapsibleStrip` composing
    // `BARE_ROW` kept every head's flex and padding, lost the floor, the
    // left-align and the ring, and nothing went red.
    const strip = readFileSync(
      path.join(import.meta.dirname, '..', '..', 'ui', 'src', 'primitives', 'collapsible-strip.tsx'),
      'utf8');
    expect(strip).toMatch(/cn\(\s*BARE_ROW/);
    const heights = { tap: 'min-h-tap', compact: 'min-h-8', content: 'min-h-0' } as const;
    for (const [floor, cls] of Object.entries(heights)) {
      render(
        <CollapsibleStrip root="s" part="s" label={floor} mark="*" headline="h"
          headFloor={floor as keyof typeof heights}>
          {null}
        </CollapsibleStrip>,
      );
      const head = screen.getByRole('region', { name: floor }).querySelector('.s-head');
      expect([...(head?.classList ?? [])].filter((c) => c.startsWith('min-h-')), floor).toEqual([cls]);
      cleanup();
    }
  });

  it("each strip asks for main's height: mail 44, task 32, hot files none", () => {
    const ui = (f: string): string => readUi('components', f);
    expect(ui('mail-strip.tsx'), 'the mail head floors at --tap-min, the default').not.toMatch(/headFloor=/);
    expect(ui('task-strip.tsx')).toMatch(/headFloor="compact"/);
    expect(readFileSync(path.join(import.meta.dirname, '..', 'src', 'fleet', 'HotFilesStrip.tsx'), 'utf8'))
      .toMatch(/headFloor="content"/);
  });

  for (const [sheet, selector, css] of HEADS) {
    it(`${sheet} ${selector} is still a rule, carrying this strip's own voice`, () => {
      const rule = ruleIn(css, selector);
      expect(rule, `${selector} has no rule in ${sheet}`).not.toBeNull();
      // Its ink, or its refusal to set one — `.hotfiles-head` says `inherit`
      // twice where the other two name `--ink-primary`.
      expect(rule!).toMatch(/color:/);
    });
  }

  it('is every strip CollapsibleStrip builds, found by walking both packages', () => {
    // WALKS the tree rather than reading three named files. The first spelling
    // of this test read exactly the three consumers it already knew about, so
    // a fourth strip anywhere else left it green — measured, by planting a
    // `<CollapsibleStrip` in a fourth file and watching all 43 pass. A census
    // that cannot see a newcomer is not a census.
    const walk = (dir: string): string[] => {
      const out: string[] = [];
      for (const e of readdirSync(dir, { withFileTypes: true })) {
        const full = path.join(dir, e.name);
        if (e.isDirectory()) out.push(...walk(full));
        else if (e.name.endsWith('.tsx') && !e.name.endsWith('.stories.tsx')) out.push(full);
      }
      return out;
    };
    const roots = [
      path.join(import.meta.dirname, '..', 'src'),
      path.join(import.meta.dirname, '..', '..', 'ui', 'src'),
    ];
    const consumers = roots
      .flatMap(walk)
      .filter((f) => /<CollapsibleStrip\b/.test(readFileSync(f, 'utf8')))
      .map((f) => path.basename(f))
      .sort();
    expect(consumers).toEqual(['HotFilesStrip.tsx', 'mail-strip.tsx', 'task-strip.tsx', 'workflow-strip.tsx']);
    expect(consumers).toHaveLength(HEADS.length);
  });
});

// ── the floor is a token, and nothing may re-type it ───────────────────────
//
// This file's own header says the scrape must prove a rule is "written
// against the shared token rather than a literal `44px` that would not follow
// the token". SIX DECLARATIONS WERE LITERALS — `.sess-line`'s row floor and
// its actions column, `.sess-body`, `.sess-sheet .btn-ghost`,
// `.proj-card-toggle` and `.slash-item` — in rules this file does not scrape,
// so the drift it was built to stop had already happened five rules away from
// where it was looking.
//
// A LIST OF SCRAPES CANNOT CATCH THIS; a census can. `--tap-min` is 44px
// today, so every one of those rules rendered correctly and nothing looked
// wrong — which is exactly why it needed a mechanism rather than a reader:
// the day the token moves, a literal stays behind and the control silently
// stops meeting the floor it was written for.
//
// SIZE PROPERTIES ONLY. `tokens.css` defines the token itself, and its glow
// shadows carry a 44px BLUR that has nothing to do with a thumb; scoping to
// the properties where a tap floor is actually spelled keeps those out
// without an exemption list that would need maintaining.
//
// MEASURED, five mutations against the whole file (baseline 49 passed):
//
//   | mutation                                          | result |
//   |---------------------------------------------------|--------|
//   | one `var(--tap-min)` typed back as `44px`         | 1 red  |
//   | a `244px` column width                            | green  |
//   | `min-height: 44px` inside a COMMENT               | green  |
//   | the stylesheet walk returns nothing                | 1 red  |
//   | `grid-template-columns` dropped from SIZE_PROPS    | 1 red  |
//
// Rows two and three are the false positives this must NOT have. Rows four
// and five are holes that were open when this was first written: with
// `literals()` walking the sheets itself, emptying that walk left all 49
// green, and the property list could be narrowed past the very declaration
// the wave fixed. Both are closed by `reads the stylesheets at all`.
const SIZE_PROPS = [
  'height', 'min-height', 'max-height',
  'width', 'min-width', 'max-width',
  'block-size', 'min-block-size', 'inline-size', 'min-inline-size',
  'flex-basis', 'grid-template-columns', 'grid-template-rows',
  'grid-auto-rows', 'grid-auto-columns', 'inset',
];

describe('the tap floor is spelled as the token', () => {
  const UI_STYLES = path.join(import.meta.dirname, '..', '..', 'ui', 'src');
  const SHEETS: [string, string][] = [
    ['pwa/src/fleet/fleet.css', read('fleet', 'fleet.css')],
    ['pwa/src/session/chat.css', read('session', 'chat.css')],
    ['pwa/src/styles/shell.css', read('styles', 'shell.css')],
    ['pwa/src/styles/base.css', read('styles', 'base.css')],
    ...readdirSync(UI_STYLES, { recursive: true })
      .filter((f): f is string => typeof f === 'string' && f.endsWith('.css'))
      .map((f): [string, string] => [
        `ui/src/${f}`, readFileSync(path.join(UI_STYLES, f), 'utf8'),
      ]),
  ];

  /** EVERY size declaration in every stylesheet, as `file:line prop: value`.
   *  One walk, so the census and the proof that it walked read the same list —
   *  measured: with `literals()` doing its own walk, emptying that walk left
   *  all 49 green. A guard whose evidence comes from a different loop than its
   *  verdict is a guard that can be switched off without going red. */
  const sizeDecls = (): string[] => {
    const out: string[] = [];
    for (const [name, src] of SHEETS) {
      stripComments(src).split('\n').forEach((line, i) => {
        const m = /^\s*([a-z-]+)\s*:\s*([^;]*)/.exec(line);
        if (m === null) return;
        const [, prop = '', value = ''] = m;
        if (!SIZE_PROPS.includes(prop)) return;
        out.push(`${name}:${i + 1} ${prop}: ${value.trim()}`);
      });
    }
    return out.sort();
  };

  /** The ones that type the floor out instead of naming it.
   *  `(?<![\d.])` so `244px` and `144px` are not 44px. */
  const literals = (): string[] =>
    sizeDecls().filter((d) => /(?<![\d.])44px/.test(d.slice(d.indexOf(': ') + 2)));

  it('finds no literal 44px in any size declaration', () => {
    expect(literals(), 'write var(--tap-min); a literal does not follow the token').toEqual([]);
  });

  it('reads the stylesheets at all', () => {
    // Without this the test above is green on an empty list for the wrong
    // reason — a renamed file, a changed path, a comment stripper that ate
    // everything, or a walk that stopped walking.
    expect(SHEETS.length).toBeGreaterThan(8);
    expect(sizeDecls().length).toBeGreaterThan(200);
    // And it reaches the rules this wave fixed, by PROPERTY as well as by
    // count — measured: dropping `grid-template-columns` from SIZE_PROPS left
    // all 49 green, and that property is where `.sess-line`'s actions column
    // spelled the floor.
    const named = sizeDecls().filter((d) => d.includes('var(--tap-min)'));
    expect(named.length).toBeGreaterThan(10);
    expect(named.filter((d) => d.includes('grid-template-columns:'))).not.toEqual([]);
    expect(named.filter((d) => d.includes('min-height:')).length).toBeGreaterThan(8);
    // The token it is asking for still exists, with the value the six
    // replaced literals were spelling.
    const tokens = SHEETS.find(([n]) => n.endsWith('tokens.css'))?.[1] ?? '';
    expect(tokens).toMatch(/--tap-min:\s*44px/);
  });
});

// — native Docs reader, W4 Task 8: the two RenderBoundary fallbacks' buttons (Reload, Back to the fleet) —
//
// Both are @ccrc/ui's `<Button variant="primary">`, whose own utilities carry the floor (`min-h-tap`, resolved
// through theme.css's `--spacing-tap: var(--tap-min)`, which `theme-bridge.test.ts` pins); there is no
// `primitives.css` rule left to scrape. `.render-fallback .btn-primary` (styles/shell.css) gives the width back
// through the hook class and must not lower the height. The render half is unchanged: the hook class and the floor
// are on both real buttons, inside `.render-fallback`.

describe('.render-fallback .btn-primary — the boundary fallbacks’ Reload and Back to the fleet', () => {
  const PRIMARY = buttonVariants({ variant: 'primary' });
  const shellCss = read('styles', 'shell.css');

  it('is at least one tap tall, off the shared token, and the fallback rule does not lower it', () => {
    expect(PRIMARY).toContain('min-h-tap');
    expect(PRIMARY).not.toContain('44px');
    const local = ruleIn(shellCss, '.render-fallback .btn-primary');
    expect(declValue(local, 'min-height')).toBeNull();
    expect(declValue(local, 'height')).toBeNull();
    expect(declValue(local, 'max-height')).toBeNull();
  });

  it('is the class both rendered fallback buttons actually carry, inside .render-fallback', () => {
    render(<RootFallback reload={() => {}} />);
    const reload = screen.getByRole('button', { name: 'Reload' });
    expect(reload).toHaveClass('btn-primary');
    expect(reload, 'the tap floor did not reach the rendered button').toHaveClass('min-h-tap');
    expect(reload.closest('.render-fallback')).not.toBeNull();
    cleanup();
    render(<ScreenFallback />);
    const back = screen.getByRole('button', { name: 'Back to the fleet' });
    expect(back).toHaveClass('btn-primary');
    expect(back, 'the tap floor did not reach the rendered button').toHaveClass('min-h-tap');
    expect(back.closest('.render-fallback')).not.toBeNull();
  });
});

// — native Docs reader W5 part 1, Task 11: the Docs door, the session links and the Docs screen's controls (spec
// 2026-10-01 4.8 and 4.14) —
//
// Both halves for each: the rule in docs/docs.css (or, for a control that rides a shared class, that class's own
// rule) holds `min-height: var(--tap-min)`, and a rendered element carries the class. The Docs screen renders with
// injected loaders and a parser that parses in this thread; nothing reaches a server. Placeholders only: project
// `demo`, branch `main`, `example-org/example-repo`, `https://a.example`.

const docsParser: MarkdownParser = async (src) => parseMarkdown(src, 'docs');

/** The Docs screen at `url`, as the app's docs arm mounts it. */
function openDocs(url: string, f: FakeLoaders, parser: MarkdownParser = docsParser): void {
  navigate(url);
  render(<DocsScreen path={location.pathname} search={location.search} loaders={f.loaders} parser={parser} />);
}

/** A markdown leaf `specs/a.md` whose text is `text`. */
function markdownLeaf(text: string, entries = [entry('specs', 'a.md')]): FakeLoaders {
  const r = fileResponse(text);
  return fakeLoaders({
    tree: okTree(treeOk({ entries })),
    file: { s: 'ok', value: { ...r, show: { ...r.show, size: text.length } } },
  });
}

const DOCS_INDEX: DocsProjectsResponse = {
  ok: true, cacheAgeMs: 0,
  index: {
    v: 1, verb: 'docs-index', ok: true, elapsedMs: 5, unlisted: 0, duplicates: [],
    projects: [
      { project: 'demo', state: 'ready', github: { state: 'none' },
        default: { name: 'main', via: 'default:origin-head', commit: 'a'.repeat(40) },
        sections: { specs: 1, plans: 1, 'product-design': 0, conventions: 0 } },
      { project: 'a', state: 'linked-worktree', github: { state: 'none' }, owner: 'demo', branch: 'main' },
      { project: 'b', state: 'ready', github: { state: 'none' },
        default: { name: 'main', via: 'default:origin-head', commit: 'b'.repeat(40) },
        sections: { specs: 0, plans: 0, 'product-design': 0, conventions: 0 } },
    ],
  },
};

const floorIn = (css: string, sel: string): string | null => declValue(ruleIn(css, sel), 'min-height');

describe('the Docs controls (docs W5 part 1, spec 4.14)', () => {
  afterEach(() => { history.replaceState(null, '', '/'); });

  describe('.docs-door — the fleet header’s door to /docs', () => {
    it('is at least one tap tall, off the shared token', () => {
      expect(floorIn(docsCss, '.docs-door')).toBe('var(--tap-min)');
    });
    it('reaches the main stylesheet: DocsScreen imports docs.css, and app.tsx imports DocsScreen statically', () => {
      // A text scan, NOT EXHAUSTIVE: a re-export, or a lazy import spelled another way, is not seen. The plan's build
      // check reads the BUILT index css for `.docs-door`, which is the proof; this pins the two imports it rests on.
      expect(read('screens', 'DocsScreen.tsx')).toMatch(/^import '\.\.\/docs\/docs\.css';$/m);
      expect(read('app.tsx')).toMatch(/^import \{ DocsScreen \} from '\.\/screens\/DocsScreen';$/m);
    });
  });

  describe('.docs-back, .docs-crumb and .docs-crumbs-more — the header’s way up', () => {
    it('are at least one tap tall, off the shared token', () => {
      expect(floorIn(docsCss, '.docs-back')).toBe('var(--tap-min)');
      expect(declValue(ruleIn(docsCss, '.docs-back'), 'min-width')).toBe('var(--tap-min)');
      expect(floorIn(docsCss, '.docs-crumb')).toBe('var(--tap-min)');
      expect(floorIn(docsCss, '.docs-crumbs-more')).toBe('var(--tap-min)');
      // D-5502: one tap wide too. The … button drew 16 px wide at 360 and 390, and a short crumb about 39 px.
      expect(declValue(ruleIn(docsCss, '.docs-crumbs-more'), 'min-width')).toBe('var(--tap-min)');
      expect(declValue(ruleIn(docsCss, '.docs-crumbs-more'), 'justify-content')).toBe('center');
      expect(declValue(ruleIn(docsCss, '.docs-crumb'), 'min-width')).toBe('var(--tap-min)');
    });
    it('are the classes the rendered back button, crumb and … button carry (a phone folds the crumbs)', async () => {
      openDocs('/docs/demo/specs', fakeLoaders());
      expect(await screen.findByRole('button', { name: DOCS_HEAD_TEXT.back })).toHaveClass('docs-back');
      expect(screen.getByRole('button', { name: DOCS_HEAD_TEXT.crumbsMore })).toHaveClass('docs-crumbs-more');
      expect(screen.getByRole('link', { name: 'demo' })).toHaveClass('docs-crumb');
    });
  });

  describe('.docs-row and .docs-filter — every listing row, and the filter above it', () => {
    it('are at least one tap tall, off the shared token', () => {
      expect(floorIn(docsCss, '.docs-row')).toBe('var(--tap-min)');
      expect(floorIn(docsCss, '.docs-filter')).toBe('var(--tap-min)');
    });
    it('are the classes a section’s rendered rows and filter carry', async () => {
      openDocs('/docs/demo/specs', fakeLoaders());
      // X2 P4.1: a section's rows are named by the doc's readable title (`docTitle`: `a.md` reads `a`); the raw name is the
      // row's `title`.
      const rows = await screen.findAllByRole('button', { name: /^a\b|^b\b/ });
      expect(rows).toHaveLength(2);
      for (const row of rows) expect(row).toHaveClass('docs-row');
      expect(screen.getByRole('searchbox', { name: DOCS_VIEW_TEXT.filterEntries })).toHaveClass('docs-filter');
    });
  });

  describe('the index: .docs-row, .docs-owner-link and the no-docs fold’s summary', () => {
    it('are at least one tap tall, off the shared token', () => {
      expect(floorIn(docsCss, '.docs-owner-link')).toBe('var(--tap-min)');
      expect(floorIn(docsCss, '.docs-nodocs > summary')).toBe('var(--tap-min)');
    });
    it('are the classes the rendered index carries', async () => {
      const f = fakeLoaders();
      f.projects.mockResolvedValue({ s: 'ok', value: DOCS_INDEX });
      openDocs('/docs', f);
      expect(await screen.findByRole('button', { name: /^demo/ })).toHaveClass('docs-row');
      expect(screen.getByRole('link', { name: 'part of demo' })).toHaveClass('docs-owner-link');
      expect(document.querySelector('.docs-nodocs > summary')?.textContent).toBe('Projects with no docs (1)');
    });
  });

  describe('.docs-fresh, .docs-copy and .docs-action — the truth line’s chip, copy commit and View on GitHub', () => {
    it('are at least one tap tall, off the shared token', () => {
      expect(floorIn(docsCss, '.docs-fresh')).toBe('var(--tap-min)');
      expect(floorIn(docsCss, '.docs-copy')).toBe('var(--tap-min)');
      expect(floorIn(docsCss, '.docs-action')).toBe('var(--tap-min)');
    });
    it('are the classes the rendered chip, copy button and GitHub link carry', async () => {
      openDocs('/docs/demo/specs', fakeLoaders());
      expect(await screen.findByRole('button', { name: /never fetched/ })).toHaveClass('docs-fresh');
      expect(screen.getByRole('button', { name: DOCS_HEAD_TEXT.copyCommit })).toHaveClass('docs-copy');
      expect(screen.getByRole('link', { name: DOCS_HEAD_TEXT.github })).toHaveClass('docs-action');
    });
  });

  // desk-nav Part B (D-8101): the desk head's dense truth line, its chip and copy commit size to `--docs-line-h`, the
  // tap floor in :root and a dense value only under a fine pointer, so a coarse pointer keeps the floor.
  describe('--docs-line-h — the desk truth line\'s height role', () => {
    it('is --tap-min in :root and below it only inside @media (pointer: fine)', () => {
      expect(declValue(rootBody(tokensCss), '--docs-line-h')).toBe('var(--tap-min)');
      const media = [...stripComments(tokensCss).matchAll(/@media([^{]*)\{\s*:root\s*\{([^}]*)\}\s*\}/g)];
      const where = media.filter((m) => /--docs-line-h\s*:/.test(m[2] ?? '')).map((m) => norm(m[1] ?? ''));
      expect(where).toEqual(['(pointer: fine)']);
      const dense = media.find((m) => norm(m[1] ?? '') === '(pointer: fine)' && /--docs-line-h\s*:/.test(m[2] ?? ''));
      const px = Number(/--docs-line-h\s*:\s*(\d+)px/.exec(dense?.[2] ?? '')?.[1] ?? Number.NaN);
      expect(px).toBe(28);
      expect(px).toBeLessThan(Number.parseFloat(declValue(rootBody(tokensCss), '--tap-min') ?? 'NaN'));
    });

    it('is defined only in tokens.css, those two times: no skin, sheet or inline style under ui/src or pwa/src redefines it (fix round 1, F6; fix round 2, F9(a))', () => {
      const roots = [path.join(import.meta.dirname, '..', '..', 'ui', 'src'), path.join(import.meta.dirname, '..', 'src')];
      // A declaration in a sheet (`--docs-line-h: …`), and in TSX an inline style's key, quoted and perhaps cast and
      // bracketed (`{ '--docs-line-h': … }`, `{ ['--docs-line-h' as string]: … }`), or a `setProperty('--docs-line-h', …)`.
      const DEF = /--docs-line-h(?:['"`](?:\s+as\s+[\w.]+)?\s*\]?)?\s*:|setProperty\(\s*['"`]--docs-line-h['"`]/g;
      const defs: string[] = [];
      const walk = (dir: string): void => {
        for (const e of readdirSync(dir, { withFileTypes: true })) {
          const at = path.join(dir, e.name);
          if (e.isDirectory()) walk(at);
          else if (/\.(css|tsx?)$/.test(e.name)) {
            const n = (stripComments(readFileSync(at, 'utf8')).match(DEF) ?? []).length;
            for (let i = 0; i < n; i++) defs.push(path.relative(path.join(import.meta.dirname, '..', '..'), at).split(path.sep).join('/'));
          }
        }
      };
      for (const r of roots) walk(r);
      expect(defs).toEqual(['ui/src/styles/tokens.css', 'ui/src/styles/tokens.css']);
    });
  });

  describe('every banner action: .docs-banner-action (a btn-ghost) and .docs-hint-link', () => {
    it('are at least one tap tall, off the shared token, and the banner rule gives back only the width', () => {
      expect(buttonVariants({ variant: 'ghost' })).toContain('min-h-tap'); // @ccrc/ui's ghost Button carries the floor
      expect(floorIn(docsCss, '.btn-ghost.docs-banner-action')).toBe('var(--tap-min)');
      expect(floorIn(docsCss, '.docs-hint-link')).toBe('var(--tap-min)');
    });
    it('are the classes the rendered Retry and hint link carry', async () => {
      openDocs('/docs/demo/specs', fakeLoaders({
        tree: okTree(treeOk({ drafts: { state: 'unsettled', branch: 'main', worktree: '/repo/wt/a' } })),
      }));
      const retry = await screen.findByRole('button', { name: DOCS_BANNER_TEXT.retry });
      expect(retry).toHaveClass('btn-ghost', 'docs-banner-action');
      cleanup();
      openDocs('/docs/demo/specs', fakeLoaders({
        tree: okTree(treeOk({ drafts: holder(), entries: [entry('specs', 'a.md', { draft: draftOf('modified') })] })),
      }));
      expect(await screen.findByRole('link', { name: DOCS_VIEW_TEXT.openDraftView })).toHaveClass('docs-hint-link');
    });
  });

  describe('the failure view’s Retry and Fetch from origin (.docs-fail-action, a btn-ghost)', () => {
    it('are at least one tap tall, off the shared token', () => {
      expect(buttonVariants({ variant: 'ghost' })).toContain('min-h-tap'); // @ccrc/ui's ghost Button carries the floor
      expect(floorIn(docsCss, '.btn-ghost.docs-fail-action')).toBe('var(--tap-min)');
    });
    it('are the classes both rendered buttons carry', () => {
      render(<DocsFailureView answer={failedAnswer('unresolved-ref')} onFetchFromOrigin={() => {}} />);
      expect(screen.getByRole('button', { name: 'Fetch from origin' })).toHaveClass('btn-ghost', 'docs-fail-action');
      cleanup();
      render(<DocsFailureView answer={{ s: 'unreachable' }} onRetry={() => {}} />);
      expect(screen.getByRole('button', { name: 'Retry' })).toHaveClass('btn-ghost', 'docs-fail-action');
    });
  });

  describe('.docs-leaf-action — a leaf’s Source and Download', () => {
    it('is at least one tap tall, off the shared token', () => {
      expect(floorIn(docsCss, '.docs-leaf-action')).toBe('var(--tap-min)');
    });
    it('is the class both rendered buttons of the html leaf carry', async () => {
      const r = fileResponse('<p>a</p>');
      openDocs('/docs/demo/specs/x.html', fakeLoaders({
        tree: okTree(treeOk({ entries: [entry('specs', 'x.html')] })),
        file: { s: 'ok', value: { ...r, contentClass: 'html', show: { ...r.show, path: 'x.html' } } },
      }));
      expect(await screen.findByRole('button', { name: DOCS_VIEW_TEXT.source })).toHaveClass('docs-leaf-action');
      expect(screen.getByRole('button', { name: DOCS_VIEW_TEXT.download })).toHaveClass('docs-leaf-action');
    });
  });

  // X2 P6.1 Step 0c: the part bar of a document read in parts, and the progress line of a range read (P1 drew them with no rule).
  describe('the part bar: .docs-part-prev and .docs-part-next (btn-ghost)', () => {
    it('are at least one tap tall, off the shared token', () => {
      expect(floorIn(docsCss, '.btn-ghost.docs-part-prev')).toBe('var(--tap-min)');
      expect(floorIn(docsCss, '.btn-ghost.docs-part-next')).toBe('var(--tap-min)');
    });
    it('are the classes both rendered buttons carry, in a nav.docs-parts', () => {
      render(<PartBar index={1} count={3} onGo={() => {}} />);
      expect(screen.getByRole('button', { name: DOCS_RANGE_TEXT.partPrevious })).toHaveClass('btn-ghost', 'docs-part-prev');
      expect(screen.getByRole('button', { name: DOCS_RANGE_TEXT.partNext })).toHaveClass('btn-ghost', 'docs-part-next');
      expect(document.querySelector('nav.docs-parts .docs-part-at')?.textContent).toBe('Part 2 of 3');
      const at = ruleIn(docsCss, '.docs-part-at');
      expect(declValue(at, 'font-variant-numeric'), 'figures that do not jump between parts').toBe('tabular-nums');
    });
  });

  describe('.docs-in-parts — a part\'s frame fills the leaf as a whole document\'s does (X2 P6.1 Step 0c)', () => {
    it('is a column that fills the leaf and may shrink, and the bar and notes beside the frame keep their height', () => {
      const column = ruleIn(docsCss, '.docs-screen:has(.docs-reader) > .docs-reading > .docs-leaf > .docs-in-parts');
      expect(declValue(column, 'flex')).toBe('1 1 auto');
      expect(declValue(column, 'min-block-size')).toBe('0');
      expect(declValue(ruleIn(docsCss, '.docs-in-parts'), 'flex-direction')).toBe('column');
      expect(declValue(ruleIn(docsCss, '.docs-in-parts > :not(.docs-reader)'), 'flex')).toBe('none');
    });
  });

  describe('the progress line: .docs-range-cancel and .docs-range-download (btn-ghost)', () => {
    it('are at least one tap tall, off the shared token', () => {
      expect(floorIn(docsCss, '.btn-ghost.docs-range-cancel')).toBe('var(--tap-min)');
      expect(floorIn(docsCss, '.btn-ghost.docs-range-download')).toBe('var(--tap-min)');
    });
    it('are the classes the rendered Cancel and Download carry', () => {
      const never: RangeLoader = { prepare: () => new Promise(() => undefined), frame: () => new Promise(() => undefined) };
      const pin: DocPin = { kind: 'committed', commit: COMMIT_A, servedRef: SERVED, section: 'specs', path: 'big.md' };
      const target: RangeTarget = { project: 'demo', pin, range: { kind: 'blob', sha: 'b'.repeat(40) }, size: 3 * 1048576 };
      const visit = { rangeFailed: () => 'other' as const, rangeRead: () => {}, rangeRetry: () => {}, rangeRelists: 0, rangeWaiting: false };
      render(<RangeLeaf target={target} cls="markdown" name="big.md" loader={never} visit={visit}>{() => <p>shown</p>}</RangeLeaf>);
      const progress = document.querySelector('.docs-range-reading');
      expect(progress?.querySelector('progress'), 'the progress line holds a progress').not.toBeNull();
      expect(screen.getByRole('button', { name: DOCS_RANGE_TEXT.cancel })).toHaveClass('btn-ghost', 'docs-range-cancel');
      cleanup();
      render(<RangeLeaf target={target} cls="other" name="big.bin" loader={never} visit={visit} />);
      expect(screen.getByRole('button', { name: DOCS_VIEW_TEXT.download })).toHaveClass('btn-ghost', 'docs-range-download');
    });
  });

  describe('.docs-reading-turn — reader mode’s Pages and Scroll switch (X6 XR2.2)', () => {
    it('is at least one tap tall and one tap wide, off the shared token', () => {
      expect(floorIn(docsCss, '.docs-reading-turn')).toBe('var(--tap-min)');
      expect(declValue(ruleIn(docsCss, '.docs-reading-turn'), 'min-width')).toBe('var(--tap-min)');
    });
    it('is the class both rendered buttons of the overlay’s switch carry, in the bottom strip', () => {
      render(
        <ReaderModeOverlay
          title="a.md" progress={createReaderProgress()} turn="screens" onTurn={() => {}}
          onExit={() => {}} onAa={() => {}} onDismiss={() => {}} onEsc={() => {}} onActivity={() => {}}
        />,
      );
      const bar = screen.getByRole('toolbar', { name: READER_MODE_TEXT.toolbar });
      for (const name of [READER_MODE_TEXT.turnScreens, READER_MODE_TEXT.turnScroll]) {
        const b = screen.getByRole('radio', { name });
        expect(b).toHaveClass('docs-reading-turn');
        expect(bar.contains(b)).toBe(true);
      }
    });
  });

  describe('.docs-mockup-fold > summary — the mockup viewer’s census and links list', () => {
    it('is at least one tap tall, off the shared token', () => {
      expect(floorIn(docsCss, '.docs-mockup-fold > summary')).toBe('var(--tap-min)');
    });
    it('is the element each rendered fold opens with, and the in-app and external link lines carry .docs-hint-link', async () => {
      const html = '<img src="a.png"><a href="x.md">x</a><a href="https://ext.example/p">e</a>';
      const r = fileResponse(html);
      openDocs('/docs/demo/specs/x.html', fakeLoaders({
        tree: okTree(treeOk({ entries: [entry('specs', 'x.html'), entry('specs', 'a.png')] })),
        file: { s: 'ok', value: { ...r, contentClass: 'html', show: { ...r.show, path: 'x.html', size: html.length } } },
      }));
      await waitFor(() => expect(document.querySelectorAll('details.docs-mockup-fold > summary')).toHaveLength(2));
      const links = document.querySelector<HTMLDetailsElement>('details.docs-mockup-links')!;
      act(() => { links.open = true; links.dispatchEvent(new Event('toggle')); });
      expect(document.querySelectorAll('.docs-mockup-links li a.docs-hint-link')).toHaveLength(2);
    });
  });

  describe('.doc-gate-btn — the gate’s Format anyway and Show as text', () => {
    it('is at least one tap tall, off the shared token', () => {
      expect(floorIn(docsCss, '.doc-gate-btn')).toBe('var(--tap-min)');
    });
    it('is the class both rendered choices carry', async () => {
      openDocs('/docs/demo/specs/a.md', markdownLeaf('a\n'.repeat(DOCS_RENDER_GATE_BYTES / 2 + 1)));
      expect(await screen.findByRole('button', { name: DOC_MARKDOWN_ACTION.formatAnyway })).toHaveClass('doc-gate-btn');
      expect(screen.getByRole('button', { name: DOC_MARKDOWN_ACTION.showAsText })).toHaveClass('doc-gate-btn');
    });
  });

  describe('.doc-plain-action — the plain text’s Retry or Format anyway', () => {
    it('is at least one tap tall, off the shared token', () => {
      expect(floorIn(docsCss, '.doc-plain-action')).toBe('var(--tap-min)');
    });
    it('is the class the rendered Retry carries when the worker failed', async () => {
      const failed: MarkdownParser = async () => ({ kind: 'worker-failed', error: 'Error' });
      openDocs('/docs/demo/specs/a.md', markdownLeaf('# A\n'), failed);
      expect(await screen.findByRole('button', { name: DOC_MARKDOWN_ACTION.retry })).toHaveClass('doc-plain-action');
    });
  });

  describe('.doc-img-load, .doc-img-action and .doc-img-link — Load image, Open image externally, and an image', () => {
    it('are at least one tap tall, off the shared token', () => {
      expect(floorIn(docsCss, '.doc-img-load')).toBe('var(--tap-min)');
      expect(floorIn(docsCss, '.doc-img-action')).toBe('var(--tap-min)');
      expect(floorIn(docsCss, '.doc-img-link')).toBe('var(--tap-min)');
    });
    it('are the classes the rendered controls carry', async () => {
      const png = new Uint8Array([...DOCS_RASTER_TYPES.png.magic[0][0].bytes, 0, 255]);
      const images = Array.from({ length: DOCS_MAX_IMAGES_PER_PAGE + 1 }, (_, i) => `![i${i}](i.png)`).join('\n\n');
      const f = markdownLeaf(`${images}\n\n![e](https://a.example/x.png)\n`, [entry('specs', 'a.md'), entry('specs', 'i.png')]);
      f.raster.mockResolvedValue({ s: 'ok', value: { bytes: png, mime: 'image/png' } });
      openDocs('/docs/demo/specs/a.md', f);
      expect(await screen.findByRole('button', { name: DOC_IMAGE_TEXT.load })).toHaveClass('doc-img-load');
      expect(screen.getByRole('button', { name: DOC_IMAGE_TEXT.openExternal })).toHaveClass('doc-img-action');
      expect((await screen.findAllByRole('button', { name: 'i0' }))[0]).toHaveClass('doc-img-link');
    });
  });

  // The session menu's Docs item (a `menu-item`) went with the ⋯ menu in desktop polish wave 232: the session's Docs is the
  // overview card's Docs row, an `.insp-link` held to the tap floor with the card's other rows. The actions sheet's row stays.
  describe('the session link: the actions sheet’s row (a btn-ghost)', () => {
    const session = sess({ project: 'demo', workspace: 'ws-old', branch: 'main' });
    it('rides the shared rule’s floor: .btn-ghost on the token', () => {
      expect(buttonVariants({ variant: 'ghost' })).toContain('min-h-tap'); // @ccrc/ui's ghost Button carries the floor
      // docs.css may carry an OVERFLOW rule for it (a long branch must not push the word off the row), but no rule whose
      // selector list names it may declare a min-height: the floor stays the shared class's.
      const naming = stripComments(docsCss).split('}')
        .map((chunk) => chunk.split('{'))
        .filter(([sel]) => /\.docs-session-row/.test(sel ?? ''));
      expect(naming.length).toBeGreaterThan(0);
      for (const [sel, body] of naming) expect(body ?? '', sel).not.toMatch(/min-height/);
    });
    it('keeps a long branch name on its own line: the row label breaks (jsdom lays nothing out, so the declarations are pinned)', () => {
      // The row's label is a bare text node in a `display: flex` btn-ghost, which cannot break a branch with no space in
      // it unless the row says it may.
      const row = ruleIn(docsCss, '.docs-session-row');
      expect(declValue(row, 'overflow-wrap')).toBe('anywhere');
      expect(declValue(row, 'min-width')).toBe('0');
    });
    it('is the class the rendered row carries', () => {
      vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify({ accounts: [], projected: null, roster: [] }),
        { status: 200, headers: { 'content-type': 'application/json' } })));
      render(<SessionActionsSheet session={session} open onClose={() => {}} onReap={() => {}} />);
      // A link since desktop polish wave 174: the row an anchor wearing the ghost button.
      expect(screen.getByRole('link', { name: 'Docs on main' })).toHaveClass('btn-ghost', 'docs-session-row');
    });
  });
});

// The Overview section's Browser tools switch and closing rows (desktop polish wave 232, spec §2.8): the switch is the
// account card's `LaneSwitch` (`.acct-switch`), 44 px by hit area both ways at every width, on a row one tap tall; the
// closing rows are `.insp-link`, the door rows' class, one tap tall. RED FIRST: no switch row on main.
describe('the Overview section\'s switch and closing rows (wave 232)', () => {
  it('the switch clears the tap floor both ways, and its row and the rows are one tap tall', () => {
    const sw = ruleIn(fleetCss, '.acct-switch');
    expect(declValue(sw, 'min-width')).toBe('var(--tap-min)');
    expect(declValue(sw, 'min-height')).toBe('var(--tap-min)');
    expect(floorIn(overviewCss, '.overview .insp-switch-line')).toBe('var(--tap-min)');
    expect(floorIn(read('inspector', 'inspector.css'), '.insp-link')).toBe('var(--tap-min)');
  });

  it('are the classes the rendered controls carry', () => {
    render(<SessionHeaderHost session={sess({ project: 'demo', workspace: 'ws-old' })} status="idle" statusUpdatedAt={null}
      onInterrupt={() => {}} onOpenTerminal={() => {}} onBack={() => {}} onChangeModel={() => {}} onChangeEffort={() => {}}
      onMoveAccount={() => {}} onArchive={() => {}} onRestore={() => {}} onOpenHistory={() => {}} onReapWorkspace={() => {}}
      card />);
    const section = document.querySelector<HTMLElement>('[data-section="overview"]')!;
    const sw = section.querySelector('[role="switch"]')!;
    expect(sw).toHaveClass('acct-switch');
    expect(sw.closest('.insp-switch-line')).not.toBeNull();
    for (const id of ['session-swap', 'session-archive']) {
      expect(section.querySelector(`[data-command="${id}"]`), id).toHaveClass('insp-link');
    }
  });
});

// A linked Programme goal is a single touch target across the full row. Browser coverage measures the drawn box.
it('keeps both touch dimensions of a goal link at the tap floor', () => {
  const row = ruleIn(atBlock(overviewCss, '@media (pointer: coarse)'), '.overview .insp-goal-link');
  expect(declValue(row, 'min-width')).toBe('var(--tap-min)');
  expect(declValue(row, 'min-height')).toBe('var(--tap-min)');
});

// — native Docs reader W5, Share: the header's Share, the share sheet's two buttons, and the field a refused copy
// leaves (spec 2026-10-01 4.14, 4.16). Both halves for each, as for the Docs controls above. —
describe('Share: .docs-share on .docs-action, the share sheet’s Share… and Copy link, and .docs-share-field (docs W5 Share)', () => {
  afterEach(() => {
    history.replaceState(null, '', '/');
    Reflect.deleteProperty(navigator, 'share');
    Reflect.deleteProperty(navigator, 'clipboard');
  });

  it('are at least one tap tall: .docs-action and .docs-share-field on the token, the sheet’s buttons off @ccrc/ui’s Button', () => {
    expect(floorIn(docsCss, '.docs-action')).toBe('var(--tap-min)');
    expect(floorIn(docsCss, '.docs-share-field')).toBe('var(--tap-min)');
    expect(buttonVariants({ variant: 'primary' })).toContain('min-h-tap');
    expect(buttonVariants({ variant: 'ghost' })).toContain('min-h-tap');
  });

  it('are the classes the rendered controls carry', async () => {
    Object.defineProperty(navigator, 'share', { configurable: true, writable: true, value: () => Promise.resolve() });
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true, value: { writeText: () => Promise.reject(new Error('denied')) },
    });
    openDocs('/docs/demo/specs/a.md', markdownLeaf('# A\n'));
    const share = await screen.findByRole('button', { name: DOCS_HEAD_TEXT.share });
    expect(share).toHaveClass('docs-action', 'docs-share');
    fireEvent.click(share);
    expect(await screen.findByRole('button', { name: SHARE_SHEET_TEXT.share })).toHaveClass('min-h-tap');
    const copy = screen.getByRole('button', { name: SHARE_SHEET_TEXT.copy });
    expect(copy).toHaveClass('min-h-tap');
    fireEvent.click(copy);
    expect(await screen.findByRole('textbox', { name: SHARE_SHEET_TEXT.field })).toHaveClass('docs-share-field');
  });
});

// — native Docs reader W5, Export: the header's Export and the export sheet's Save and Retry (spec 2026-10-01 4.14,
// 4.17). Both halves for each, as for the Docs controls above. —
describe('Export: .docs-export on .docs-action, and the export sheet’s Save and Retry off @ccrc/ui’s Button (docs W5 Export)', () => {
  afterEach(() => {
    history.replaceState(null, '', '/');
  });

  it('are at least one tap tall: .docs-action on the token, the sheet’s buttons off @ccrc/ui’s Button', () => {
    expect(floorIn(docsCss, '.docs-action')).toBe('var(--tap-min)');
    expect(buttonVariants({ variant: 'primary' })).toContain('min-h-tap');
    expect(buttonVariants({ variant: 'ghost' })).toContain('min-h-tap');
  });

  it('are the classes the rendered controls carry', async () => {
    openDocs('/docs/demo/specs/a.md', markdownLeaf('# A\n'));
    const exportButton = await screen.findByRole('button', { name: DOCS_HEAD_TEXT.export });
    expect(exportButton).toHaveClass('docs-action', 'docs-export');
    fireEvent.click(exportButton);
    expect(await screen.findByRole('button', { name: /^Save / })).toHaveClass('min-h-tap');
  });

  it('draws Retry, in the sheet’s no-start arm, with the same floor class', async () => {
    const page = pageAt('/docs/demo/specs/a.md');
    if (page.kind !== 'path') throw new Error('fixture: not a leaf');
    const request: ExportRequest = {
      page, tree: treeOk(), assets: null, readAt: 0,
      source: {
        kind: 'plain', show: fileResponse('# A').show, body: { kind: 'plain', text: '# A', note: 'a note' },
        pin: { kind: 'committed', commit: COMMIT_A, servedRef: SERVED, section: 'specs', path: 'a.md' },
      },
    };
    render(<ExportSheet request={request} onClose={() => {}} load={() => Promise.reject(new TypeError('chunk'))} />);
    expect(await screen.findByRole('button', { name: EXPORT_TEXT.retry })).toHaveClass('min-h-tap');
  });
});

// — native Docs reader X2 P6.1, Print: the header's Print row, a <button> wearing `.docs-action` as Export's does; its floor is that
// rule's (the compact row's width floor is `.docs-compact-bar .docs-action`'s, below). Both halves. —
describe('Print: .docs-print on .docs-action (docs X2 P6.1)', () => {
  afterEach(() => {
    history.replaceState(null, '', '/');
    vi.unstubAllGlobals();
  });

  it('is at least one tap tall: .docs-action on the token, and no rule of its own that gives the floor back', () => {
    expect(floorIn(docsCss, '.docs-action')).toBe('var(--tap-min)');
    expect(declValue(ruleIn(docsCss, '.docs-compact-bar .docs-action'), 'min-width')).toBe('var(--tap-min)');
    expect(docsCss).not.toMatch(/^\.docs-action\.docs-print\s*\{[^}]*(min-height|height)\s*:/m);
  });

  it('is the class the rendered control carries, in Page details; the desk row and the compact row\'s icons have none', async () => {
    openDocs('/docs/demo/specs/a.md', markdownLeaf('# A\n'));
    await screen.findByRole('button', { name: DOCS_HEAD_TEXT.export });
    // SC5.2: the desk's Page details panel has it once open (a closed panel mounts none, fix round 2); its row has none.
    expect(screen.queryByRole('button', { name: PRINT_ROW_TEXT.print, hidden: true }), 'a closed desk panel holds Print').toBeNull();
    fireEvent.click(document.querySelector<HTMLButtonElement>('.docs-head-bar .docs-more')!);
    const onDesk = await screen.findByRole('button', { name: PRINT_ROW_TEXT.print, hidden: true });
    expect(onDesk).toHaveClass('docs-action', 'docs-print');
    expect(onDesk.closest('.docs-more-panel')).not.toBeNull();
    expect(onDesk.closest('.docs-head-bar')).toBeNull();
    cleanup();
    vi.stubGlobal('matchMedia', (q: string) => ({
      matches: q === DOCS_COMPACT_QUERY, media: q, onchange: null,
      addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {}, dispatchEvent: () => false,
    }));
    openDocs('/docs/demo/specs/a.md', markdownLeaf('# A\n'));
    const inPanel = await screen.findByRole('button', { name: PRINT_ROW_TEXT.print, hidden: true });
    expect(inPanel).toHaveClass('docs-action', 'docs-print');
    expect(inPanel.closest('.docs-more-panel')).not.toBeNull();
    expect(inPanel.closest('.docs-compact-bar')).toBeNull();
  });
});

// — the desk row's Page details (SC5.2): the compact row's `.docs-more` on the row, sized as the row's other icon actions are: its
// tap-tall floor is `.docs-more`'s own (min-height); its width is the icon's under a mouse (`.docs-full .docs-more`: no min-width,
// the row's 4 px padding) and a whole tap under a coarse pointer, as `.docs-full .docs-action` is. —
describe('the desk row: Page details (.docs-more) is as tall as a tap, and as wide under a coarse pointer (SC5.2)', () => {
  afterEach(() => {
    history.replaceState(null, '', '/');
    vi.unstubAllGlobals();
  });

  it('the floor is the compact button\'s own, and the desk rule trades its width floor for the icon under a mouse and the tap under a coarse pointer', () => {
    expect(floorIn(docsCss, '.docs-more')).toBe('var(--tap-min)');
    expect(declValue(ruleIn(docsCss, '.docs-full .docs-more'), 'min-width')).toBe('0');
    expect(declValue(ruleIn(docsCss, '.docs-full .docs-more'), 'min-height')).toBeNull();
    expect(docsCss).toMatch(/@media \(pointer: coarse\) \{\s*\.docs-full \.docs-more \{ min-width: var\(--tap-min\); \}\s*\}/);
  });

  it('the rendered control is the one .docs-more, the last child of the row\'s actions', async () => {
    openDocs('/docs/demo/specs/a.md', markdownLeaf('# A\n'));
    const more = await screen.findByRole('button', { name: DOCS_HEAD_TEXT.more });
    expect(more).toHaveClass('docs-more');
    expect(more.closest('.docs-head-bar')).not.toBeNull();
    expect(more.parentElement?.lastElementChild).toBe(more);
    expect(document.querySelectorAll('.docs-more')).toHaveLength(1);
  });
});

// — the Docs reader's compact head (the phone-header plan of 2026-11-03): Page details, and Share and Export as the
// row's icons. The floor half; the render half is the describe after it, which lands with the head itself. —
describe('the compact head: .docs-more and the row’s .docs-action icons are a whole tap (docs phone header)', () => {
  it('are at least one tap tall and one tap wide, off the shared token', () => {
    expect(floorIn(docsCss, '.docs-more')).toBe('var(--tap-min)');
    expect(declValue(ruleIn(docsCss, '.docs-more'), 'min-width')).toBe('var(--tap-min)');
    expect(floorIn(docsCss, '.docs-action')).toBe('var(--tap-min)');
    expect(declValue(ruleIn(docsCss, '.docs-compact-bar .docs-action'), 'min-width')).toBe('var(--tap-min)');
  });
});

// — the Docs reader's compact head (the phone-header plan of 2026-11-03): the render half of the describe above. —
describe('the compact head: the rendered row carries .docs-back, .docs-action and .docs-more (docs phone header)', () => {
  afterEach(() => {
    history.replaceState(null, '', '/');
  });

  it('are the classes the rendered row carries', async () => {
    vi.stubGlobal('matchMedia', (q: string) => ({
      matches: q === DOCS_COMPACT_QUERY, media: q, onchange: null,
      addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {}, dispatchEvent: () => false,
    }));
    openDocs('/docs/demo/specs/a.md', markdownLeaf('# A\n'));
    // Share is named "Share" only once the leaf's read settles; Page details and back are drawn from the tree alone.
    expect(await screen.findByRole('button', { name: DOCS_HEAD_TEXT.share })).toHaveClass('docs-action', 'docs-share');
    expect(await screen.findByRole('button', { name: DOCS_HEAD_TEXT.export })).toHaveClass('docs-action', 'docs-export');
    expect(screen.getByRole('button', { name: DOCS_HEAD_TEXT.moreNever })).toHaveClass('docs-more');
    expect(screen.getByRole('button', { name: DOCS_HEAD_TEXT.back })).toHaveClass('docs-back');
  });
});

// — the one bar (the library 1.1 take-up plan, refinements (j), (k)): the title and the reader's tools. The floor half. —
describe('the one bar: .docs-title and .docs-tool are a whole tap (docs library 1.1 take-up)', () => {
  it('are at least one tap tall, the tools one tap wide, off the shared token', () => {
    expect(floorIn(docsCss, '.docs-title')).toBe('var(--tap-min)');
    expect(floorIn(docsCss, '.docs-tool')).toBe('var(--tap-min)');
    expect(declValue(ruleIn(docsCss, '.docs-tool'), 'min-width')).toBe('var(--tap-min)');
  });
});

// — the render half of the describe above: a ready one bar carries the classes. —
describe('the one bar: the rendered bar carries .docs-title and .docs-tool (docs library 1.1 take-up)', () => {
  afterEach(() => {
    history.replaceState(null, '', '/');
  });

  it('are the classes the rendered one bar carries', async () => {
    vi.stubGlobal('matchMedia', (q: string) => ({
      matches: q === DOCS_COMPACT_QUERY, media: q, onchange: null,
      addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {}, dispatchEvent: () => false,
    }));
    const inputs: ReaderMountInput[] = [];
    const reader = {
      render: vi.fn(async () => ({
        kind: 'rendered',
        result: { outcome: 'rendered', html: '<p>x</p>', meta: { title: 'Doc title', frontList: null, headings: [], figures: 0, mermaidKinds: [] } },
        mermaid: { fences: 0, largestBytes: 0, totalBytes: 0, largestChars: 0, totalChars: 0 },
        images: [], imagesTruncated: false,
      })),
      mount: vi.fn(async (_el: HTMLElement, input: ReaderMountInput) => {
        inputs.push(input);
        return {
          destroy: vi.fn(), setPrefs: vi.fn(), command: vi.fn(),
          seed: { hosted: false }, follow: vi.fn(),
        } as unknown as ReaderMount;
      }),
      images: vi.fn(async () => ({ urls: {}, drafts: 0, auth: 0 })),
    } as unknown as ReaderDeps;
    const f = markdownLeaf('# A\n');
    navigate('/docs/demo/specs/a.md');
    render(<DocsScreen path={location.pathname} search={location.search} loaders={f.loaders} parser={docsParser} reader={reader} />);
    await waitFor(() => expect(inputs.length).toBe(1));
    act(() => inputs[0]!.onReady());
    expect(document.querySelector('.docs-one-bar .docs-title')).not.toBeNull();
    expect(screen.getByRole('button', { name: DOCS_TOOL_TEXT.jump })).toHaveClass('docs-tool');
  });
});

// — Section comments SC4.3 (D-9237): Comment, in Page details only, a <button> wearing `.docs-action` as Print does, so its floor is
//   that rule's; its composer's text box wears `.docs-comment-text` alone, three floors tall, and its section select is the system's `<Select>`. Both
//   halves: the rules carry the token, and a rendered panel draws the control wearing the class, in the row's form and the bar's. —
describe('Comment: .docs-comment on .docs-action, in Page details (section comments SC4.3)', () => {
  afterEach(() => {
    history.replaceState(null, '', '/');
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('is at least one tap tall: .docs-action on the token, and no rule of its own that gives the floor back', () => {
    expect(floorIn(docsCss, '.docs-action')).toBe('var(--tap-min)');
    expect(docsCss).not.toMatch(/\.docs-comment\s*\{[^}]*(min-height|height)\s*:/m);
    expect(floorIn(docsCss, '.docs-comment-text')).toBe('calc(var(--tap-min)* 3)');
    expect(SELECT).toContain('min-h-tap');
  });

  it('is the class the rendered control carries, in Page details, in the row\'s form and the one bar\'s; never in the row itself', async () => {
    vi.spyOn(api, 'docCommentDestination').mockResolvedValue({ ok: true, value: { programme: 'programme-a', coordinator: 'lane-a' } });
    vi.spyOn(api, 'docComments').mockResolvedValue({ ok: true, value: { ok: true, comments: [], more: false } });
    vi.stubGlobal('matchMedia', (q: string) => ({
      matches: q === DOCS_COMPACT_QUERY, media: q, onchange: null,
      addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {}, dispatchEvent: () => false,
    }));
    const inputs: ReaderMountInput[] = [];
    const reader = {
      render: vi.fn(async () => ({
        kind: 'rendered',
        result: { outcome: 'rendered', html: '<h1 id="a">A</h1>', meta: { title: 'A', frontList: null, headings: [], figures: 0, mermaidKinds: [] } },
        mermaid: { fences: 0, largestBytes: 0, totalBytes: 0, largestChars: 0, totalChars: 0 },
        images: [], imagesTruncated: false,
      })),
      mount: vi.fn(async (_el: HTMLElement, input: ReaderMountInput) => {
        inputs.push(input);
        return { destroy: vi.fn(), setPrefs: vi.fn(), command: vi.fn(), seed: { hosted: false }, follow: vi.fn() } as unknown as ReaderMount;
      }),
      images: vi.fn(async () => ({ urls: {}, drafts: 0, auth: 0 })),
    } as unknown as ReaderDeps;
    const f = markdownLeaf('# A\n');
    navigate('/docs/demo/specs/a.md');
    render(<DocsScreen path={location.pathname} search={location.search} loaders={f.loaders} parser={docsParser} reader={reader} />);
    await waitFor(() => expect(inputs.length).toBe(1));
    const inRow = await screen.findByRole('button', { name: /^Comment/, hidden: true });
    expect(inRow).toHaveClass('docs-action', 'docs-comment');
    expect(inRow.closest('.docs-more-panel')).not.toBeNull();
    expect(inRow.closest('.docs-compact-bar')).toBeNull();
    act(() => inputs[0]!.onReady());
    const inBar = await screen.findByRole('button', { name: /^Comment/, hidden: true });
    expect(inBar).toHaveClass('docs-action', 'docs-comment');
    expect(inBar.closest('.docs-more-panel')).not.toBeNull();
    expect(inBar.closest('.docs-compact-bar')).toBeNull();
  });
});

// — Reader mode's entry (reader-mode plan Task XR1.5, spec 2026-11-20 sections 3.1 and 4.6): the one bar's last control is a
//   `.docs-tool` and the desk row's first action a `.docs-action`, so each takes the floor from its class's rule. Both
//   halves: the rules carry the token, and a rendered ready frame draws a control wearing the class. —
describe('Reader mode: the entry is a whole tap on the one bar and in the desk row (X6 XR1.5)', () => {
  afterEach(() => {
    history.replaceState(null, '', '/');
  });

  /** A ready reader frame on `/docs/demo/specs/a.md`, at the compact width or not. */
  async function readyFrame(compact: boolean): Promise<void> {
    vi.stubGlobal('matchMedia', (q: string) => ({
      matches: compact && q === DOCS_COMPACT_QUERY, media: q, onchange: null,
      addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {}, dispatchEvent: () => false,
    }));
    const inputs: ReaderMountInput[] = [];
    const reader = {
      render: vi.fn(async () => ({
        kind: 'rendered',
        result: { outcome: 'rendered', html: '<p>x</p>', meta: { title: 'Doc title', frontList: null, headings: [], figures: 0, mermaidKinds: [] } },
        mermaid: { fences: 0, largestBytes: 0, totalBytes: 0, largestChars: 0, totalChars: 0 },
        images: [], imagesTruncated: false,
      })),
      mount: vi.fn(async (_el: HTMLElement, input: ReaderMountInput) => {
        inputs.push(input);
        return {
          destroy: vi.fn(), setPrefs: vi.fn(), command: vi.fn(),
          seed: { hosted: false }, follow: vi.fn(),
        } as unknown as ReaderMount;
      }),
      images: vi.fn(async () => ({ urls: {}, drafts: 0, auth: 0 })),
    } as unknown as ReaderDeps;
    const f = markdownLeaf('# A\n');
    navigate('/docs/demo/specs/a.md');
    render(<DocsScreen path={location.pathname} search={location.search} loaders={f.loaders} parser={docsParser} reader={reader} />);
    await waitFor(() => expect(inputs.length).toBe(1));
    act(() => inputs[0]!.onReady());
  }

  it('tap targets: the reader mode control floors on --tap-min', async () => {
    // The scrape: the one bar's tool and the desk row's action rules carry the shared token, never a literal.
    for (const sel of ['.docs-tool', '.docs-action']) {
      expect(floorIn(docsCss, sel), sel).toBe('var(--tap-min)');
      expect(norm(stripComments(ruleIn(docsCss, sel))), sel).not.toContain('44px');
    }
    expect(declValue(ruleIn(docsCss, '.docs-tool'), 'min-width')).toBe('var(--tap-min)');
    // The render, on the one bar: the last control wears `.docs-tool`.
    await readyFrame(true);
    const onBar = screen.getByRole('button', { name: READER_MODE_TEXT.enter });
    expect(onBar).toHaveClass('docs-tool');
    expect(onBar.closest('.docs-one-bar'), 'it is on the one bar').not.toBeNull();
    cleanup();
    // The render, in the desk row: the first action wears `.docs-action`.
    await readyFrame(false);
    const inRow = await screen.findByRole('button', { name: READER_MODE_TEXT.enter });
    expect(inRow).toHaveClass('docs-action');
    expect(inRow.closest('.docs-actions'), 'it is in the actions row').not.toBeNull();
    expect(inRow.closest('.docs-one-bar')).toBeNull();
  });
});

describe('TextLink stays inside a line of text — a link alone is a control', () => {
  // TextLink has no tap floor by contract (ui/src/primitives/text-link.tsx: WCAG 2.5.8's in-a-sentence exemption).
  // The census grants that exemption to every TextLink, so a TextLink that is the ONLY thing in its element — the
  // paused Cleanup pause card's resume door was one, 14–16px tall on a phone — would pass every row above. A link
  // that stands alone is `buttonVariants` on an anchor (PrSheet's "Open on GitHub").
  const files = (dir: string): string[] => readdirSync(dir, { withFileTypes: true }).flatMap((e) =>
    e.isDirectory() ? files(path.join(dir, e.name)) : /\.tsx$/.test(e.name) ? [path.join(dir, e.name)] : []);

  it('no element in the app holds a TextLink and nothing else', () => {
    const alone = /<[a-zA-Z][^<>]*>\s*<TextLink\b[^]*?<\/TextLink>\s*<\//g;
    const hits = files(path.join(import.meta.dirname, '..', 'src')).flatMap((f) =>
      [...readFileSync(f, 'utf8').matchAll(alone)].map(() => path.relative(path.join(import.meta.dirname, '..'), f)));
    expect(hits).toEqual([]);
  });
});

// Overlord W2 Settings: the secret field's multiline form, the private-name list's box in Settings › Overlord. The section's other
// new controls are `@ccrc/ui`'s (`Button`, `RadioFieldset`, `TextInput`, `Select`), whose floors this file reads off the components;
// the browser file measures all of them at 44 px at every phone width.
describe('.acct-secret-text — the secret field\'s multiline form (Overlord W2 Settings)', () => {
  it('is two floors tall, off the shared token, never a bare 44px literal', () => {
    const rule = norm(stripComments(ruleIn(fleetCss, '.acct-secret-text')));
    expect(rule).toContain(norm('min-height: calc(var(--tap-min) * 2)'));
    expect(rule).not.toContain('44px');
  });

  it('is the class the rendered box actually carries', () => {
    render(<SecretField label="Names" handle={{ current: null }} onPresence={() => {}} multiline />);
    const box = screen.getByLabelText('Names');
    expect(box.tagName).toBe('TEXTAREA');
    expect(box).toHaveClass('acct-secret-text');
  });
});
