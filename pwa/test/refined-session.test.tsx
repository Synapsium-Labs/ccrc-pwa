// Refined's session (W2 Task S7c, D-5471; spec §5.3, Session, phone and laptop rows): the short header, one line since the
// session overview card's wave D (the chip rail went: its facts are the card's), the reading column, and the keys under
// the composer (spoken only since desktop polish wave 205).
//
// RED FIRST, and what each case catches:
//   Refined's set without a chrome, or a chrome drawing the esc cap ....... "one line from the view … no rail and no esc"
//   the header drawing the chips, the rail or the details again (wave D) ... "one line from the view … no rail and no esc"
//   the rail's or the meta row's rules left behind as dead CSS (wave D) ... "no stylesheet selects the chip rail…"
//   the key-hint strip drawn again, or the sentence without its query ..... "no key-hint strip at any width or pointer…"
//   the sentence gated by a desk width again (wave 210, review 4385 A1) .... "no key-hint strip at any width or pointer…"
//   `escapeInterrupt` passed at the Overlord chat (wave 210, F5) ........... "the Overlord chat's spoken sentence has no Escape clause"
//   the session screen's prop kept with its hook gone (wave 210, F5) ....... "a page passes escapeInterrupt to its Composer only where…"
//   the column a fixed `width: var(--measure-chat)` ....................... "…reads min(var(--measure-chat), 100%)"
//   the chat prose rule moved out of the column's ≥900 block (D-8059) ..... "the prose rule sits inside the same ≥900 block family…"
//   a sheet or an Escape binding moved into the chrome ..................... "the chrome holds no sheet and no Escape effect"
//   the crumb typed in whenever it changes, renames or not (C12 item 2) ..... "Refined's crumb, corrected by the row…"
import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, render, screen } from '@testing-library/react';
import type { ReactNode } from 'react';
import { CommandLayer } from '../src/command/CommandLayer';
import { OverlordChat } from '../src/overlord/OverlordChat';
import type { OverlordChatPort } from '../src/overlord/useOverlordChat';
import { Composer } from '../src/session/Composer';
import { SessionFlows } from '../src/session/SessionFlows';
import { SessionChromeInputs, type SessionHeaderProps } from '../src/session/SessionHeader';
import { REFINED_SET } from '../src/skins/refined/parts';
import { fleetSession } from './fleetFixture';
import { sessionFacts } from '../src/fleet/sessionFacts';

const SRC = path.join(import.meta.dirname, '..', 'src');

/** `(min-width: 900px)` answers `wide`, `(pointer: fine)` answers `fine`; a query naming both needs both. Reduced
 *  motion answers true unless `motion` is set, so only a case that asks sees a label type in. */
function stubMedia({ wide, fine, motion = false }: { wide: boolean; fine: boolean; motion?: boolean }): void {
  vi.stubGlobal('matchMedia', (q: string) => ({
    matches: (q.includes('min-width: 900px') ? wide : true) && (q.includes('pointer: fine') ? fine : true)
      && !q.includes('max-width') && !q.includes('pointer: coarse') && !(motion && q.includes('prefers-reduced-motion')),
    media: q, onchange: null,
    addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {}, dispatchEvent: () => false,
  }));
}

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const SESSION = fleetSession({
  id: 'lane-a-project-a-quiet-basin', project: 'project-a', workspace: 'quiet-basin', status: 'busy', bucket: 'working',
  model: 'model-x', effort: 'high', branch: 'feat/a-branch',
});

/** Renders Refined's chrome; the returned function redraws it with other inputs, as a frame landing does. */
function renderChrome(over: Partial<SessionHeaderProps> = {}): (next: Partial<SessionHeaderProps>) => void {
  const base: SessionHeaderProps = {
    session: SESSION, status: 'busy', statusUpdatedAt: Date.now(), onInterrupt: vi.fn(), onBack: vi.fn(),
  };
  const r = render(chromeTree({ ...base, ...over }));
  return (next) => r.rerender(chromeTree({ ...base, ...next }));
}

function chromeTree(inputs: SessionHeaderProps): ReactNode {
  const Chrome = REFINED_SET.SessionChrome;
  if (Chrome === null) throw new Error("Refined's set places no SessionChrome");
  return (
    <>
      <CommandLayer openNewSession={() => {}} />
      <SessionFlows
        session={inputs.session}
        actions={{
          changeModel: vi.fn(), changeEffort: vi.fn(), openHistory: vi.fn(), moveAccount: vi.fn(), archive: vi.fn(),
          restore: vi.fn(), openTerminal: vi.fn(), reapWorkspace: vi.fn(),
        }}
      >
        <SessionChromeInputs value={inputs}>
          <Chrome />
        </SessionChromeInputs>
      </SessionFlows>
    </>
  );
}

describe("Refined's session chrome", () => {
  // Refined draws the crumb above the title through the shared `HeaderCrumbText` (C12 item 2): a fallback whose
  // crumb guessed the project wrong is corrected by the first frame, drawn, never typed in, and so is the row leaving.
  it("Refined's crumb, corrected by the row or left by it, is drawn plainly", () => {
    // With motion on, so a crumb that typed in would show its caret.
    stubMedia({ wide: true, fine: true, motion: true });
    vi.useFakeTimers();
    try {
      const fallback = { title: 'ws/quiet-basin', crumb: 'project', wrapper: 'lane-a' };
      const crumb = (): Element | null => document.querySelector('.ref-session-title .chat-crumb');
      const redraw = renderChrome({ session: null, fallback });
      expect(crumb()?.textContent).toBe('project');
      redraw({ session: SESSION, fallback });
      expect(document.querySelector('.ref-session-title .typed-caret'), 'no crumb typed in').toBeNull();
      expect(crumb()?.textContent).toBe('project-a');
      redraw({ session: null, fallback });
      expect(document.querySelector('.ref-session-title .typed-caret'), 'no crumb typed in as the row leaves').toBeNull();
      expect(crumb()?.textContent).toBe('project');
    } finally { vi.useRealTimers(); }
  });

  // ONE LINE (session overview card, plan wave D): the crumb above the title, the status and the row's fault beside the
  // title, then the doors. The chip rail is gone: the model, the effort and every other fact are the overview card's.
  it("Refined's chrome renders one line from the view: the title with its status and fault, the doors, no rail and no esc keycap", () => {
    // A touch screen with a busy turn: exactly where the shared header draws `esc`. Refined's Stop is the send slot's.
    stubMedia({ wide: false, fine: false });
    const limited = { ...SESSION, limits: { five: 97, seven: 12 } };
    renderChrome({ session: limited, facts: sessionFacts({ session: limited, now: Date.now() }) });
    expect(document.querySelector('.ref-chip-rail'), 'no chip rail').toBeNull();
    for (const gone of ['.chat-meta', '.chat-facts', '.chat-coord', '.metachip', '.keycap--goals']) {
      expect(document.querySelector(`.chat-head ${gone}`), `${gone} in the header`).toBeNull();
    }
    expect(screen.queryByText('model-x'), 'the model is the card\'s').toBeNull();
    // The title row names the session (its row's label, here the branch it was born with), and the project is a small
    // crumb above it; then the title line: the title, then the status and the fault (the row's marker, here the limit).
    const titleRow = document.querySelector('.ref-session-title')!;
    expect(titleRow.querySelector('.chat-crumb')?.textContent).toBe('project-a');
    expect([...titleRow.children].map((n) => n.className)).toEqual(['chat-crumb ref-session-crumb', 'chat-title-wrap']);
    const line = titleRow.querySelector('.chat-title-wrap')!;
    expect(line.querySelector('.chat-title')?.textContent).toBe('feat/a-branch');
    expect(line.querySelector('.chat-status .status-line')?.textContent).toMatch(/^working/);
    expect(line.querySelector('.chat-status [data-marker="limit"]')?.textContent).toContain('limit 97%');
    expect(document.querySelector('.keycap--esc')).toBeNull();
    expect(screen.queryByRole('button', { name: 'Esc (Stop)' })).toBeNull();
    // The terminal stays, and Back on a phone; the ⋯ More door is gone (desktop polish wave 232).
    expect(screen.queryByRole('button', { name: 'More' })).toBeNull();
    expect(document.querySelector('.keycap--more')).toBeNull();
    expect(screen.getByRole('button', { name: 'Terminal' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Back to fleet' })).toBeInTheDocument();
  });
});

describe('the keys under the composer, spoken only (desktop polish wave 205)', () => {
  const composer = (): void => { render(<Composer onSend={vi.fn()} pending={[]} id="lane-a-project-a" escapeInterrupt />); };
  const SPOKEN = /^Keys: Enter sends, Shift Enter adds a newline, Escape outside the message box stops the turn, Command K or Control K opens commands\.$/;
  const spoken = (): string => [...document.querySelectorAll('.composer .sr-only')].map((p) => p.textContent ?? '').join(' | ');

  // The operator, 2026-11-29: the visible key-hint strip under the message box was wasted space, so it went. What the
  // strip's case guarded before (one quiet line at ≥900 under a fine pointer, keys and never controls, glyphs hidden from
  // a screen reader) is now: no visible line at any width or pointer, no key cap drawn in the composer, and the one
  // spoken sentence where a keyboard exists, and nowhere else. Since desktop polish wave 210 (review 4385 A1) "where a
  // keyboard exists" is the shortcut sheet's rule, a fine pointer at any width, which is also where Enter sends and the
  // Escape interrupt is bound: the sentence takes no room, so it needs no width.
  it('no key-hint strip at any width or pointer; the spoken sentence under a fine pointer at any width only', () => {
    for (const [wide, fine, spoken] of [[true, true, true], [true, false, false], [false, true, true], [false, false, false]] as const) {
      stubMedia({ wide, fine });
      composer();
      const at = `wide ${wide}, fine ${fine}`;
      expect(document.querySelector('.composer-hints'), `${at}: no strip`).toBeNull();
      expect(document.querySelectorAll('.composer kbd'), `${at}: no key cap drawn in the composer`).toHaveLength(0);
      const sentences = [...document.querySelectorAll('.composer .sr-only')].filter((p) => SPOKEN.test(p.textContent ?? ''));
      expect(sentences, `${at}: the spoken sentence`).toHaveLength(spoken ? 1 : 0);
      // Spoken, never drawn: the sentence is the screen reader's, so it carries no aria-hidden and takes no space.
      for (const p of sentences) expect(p).not.toHaveAttribute('aria-hidden');
      cleanup();
      vi.unstubAllGlobals();
    }
  });

  // Fix round 1 (review F1 and A2): the Escape interrupt stands down in a text field, so the sentence says Escape acts
  // outside the message box; and a composer whose page binds no Escape interrupt (the Overlord chat's) says nothing of
  // Escape at all. The composer learns which from its caller, `escapeInterrupt`, which only the session screen passes.
  // Desktop polish wave 210 (review 4385 F6): the palette's chord takes Command or Control (`useShortcuts`), so the
  // sentence names both.
  it('the spoken sentence names Escape only where the page binds it, and says it acts outside the message box', () => {
    stubMedia({ wide: true, fine: true });
    render(<Composer onSend={vi.fn()} pending={[]} id="lane-a-project-a" escapeInterrupt />);
    expect(spoken()).toBe('Keys: Enter sends, Shift Enter adds a newline, Escape outside the message box stops the turn, Command K or Control K opens commands.');
    cleanup();
    render(<Composer onSend={vi.fn()} pending={[]} placeholder="Message the Overlord" />);
    expect(spoken(), 'no Escape interrupt bound: no Escape clause')
      .toBe('Keys: Enter sends, Shift Enter adds a newline, Command K or Control K opens commands.');
  });

  // Desktop polish wave 210 (review 4385 F5): the Overlord chat binds no Escape interrupt, so its composer's sentence has
  // no Escape clause, at a desk width and under it. Rendered as its route renders it, so `escapeInterrupt` passed at the
  // chat's own call site goes red here (the review measured that mutant green in four suites).
  it("the Overlord chat's spoken sentence has no Escape clause", async () => {
    const port: OverlordChatPort = {
      thread: async () => ({ kind: 'no-answer' }),
      send: async () => ({ kind: 'no-answer' }),
      earlier: async () => 'no-answer',
    };
    for (const wide of [true, false]) {
      stubMedia({ wide, fine: true });
      render(<OverlordChat port={port} live={[]} />);
      await act(async () => { await Promise.resolve(); });
      expect(spoken(), `wide ${wide}: the sentence, without Escape`)
        .toBe('Keys: Enter sends, Shift Enter adds a newline, Command K or Control K opens commands.');
      cleanup();
      vi.unstubAllGlobals();
    }
  });

  // Desktop polish wave 210 (review 4385 F5): `escapeInterrupt` says the page binds the Escape interrupt; the hook binds
  // it. No render here reaches the session screen's hook beside its composer, so a source census holds the two together:
  // every file that renders a `Composer` passes the prop if and only if it calls `useEscapeInterrupt` itself. It goes red
  // when the session screen keeps the prop but drops the hook, and when a page that binds no interrupt passes the prop.
  it('a page passes escapeInterrupt to its Composer only where it calls useEscapeInterrupt', () => {
    const files = (readdirSync(SRC, { recursive: true }) as string[])
      .filter((f) => /\.tsx?$/.test(f))
      .map((f) => ({ file: f, src: readFileSync(path.join(SRC, f), 'utf8').replace(/\/\/.*$/gm, '').replace(/\/\*[\s\S]*?\*\//g, '') }))
      .filter(({ src }) => /<Composer\b/.test(src));
    expect(files.map((f) => f.file).sort(), 'the pages that render a Composer').toEqual(
      [path.join('overlord', 'OverlordChat.tsx'), path.join('screens', 'SessionScreen.tsx')],
    );
    // Each `<Composer … />` element, cut at its self-closing end: a prop's arrow (`=>`) holds a `>`, never a `/>`.
    const elements = (src: string): string[] => src.split(/<Composer\b/).slice(1).map((rest) => rest.slice(0, rest.indexOf('/>')));
    const verdict = new Map<string, { passes: boolean; binds: boolean }>();
    for (const { file, src } of files) {
      const passes = elements(src).some((el) => /\bescapeInterrupt\b/.test(el));
      const binds = /\buseEscapeInterrupt\(/.test(src);
      verdict.set(file, { passes, binds });
      expect(passes, `${file}: passes escapeInterrupt exactly where it binds the Escape interrupt`).toBe(binds);
    }
    expect(verdict.get(path.join('screens', 'SessionScreen.tsx')), 'the session screen binds it and says so')
      .toEqual({ passes: true, binds: true });
  });
});

describe('the reading column', () => {
  /** Every `@media (min-width: 900px)` block of chat.css, as its list of rules (selector list, body). The block may hold
   *  more than the column's rule (D-8059 adds the user bubble beside it; the chat prose measure, which it also held, holds
   *  at every width since desktop polish wave 228). */
  const deskBlocks = (): { selectors: string[]; body: string }[][] => {
    const css = readFileSync(path.join(SRC, 'session', 'chat.css'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
    const opener = '@media (min-width: 900px) {';
    const bodies: string[] = [];
    // A brace walk, not a regex over the block: a nested quantifier there backtracks exponentially (CodeQL js/redos).
    for (let at = css.indexOf(opener); at >= 0; at = css.indexOf(opener, at + 1)) {
      let depth = 1;
      let i = at + opener.length;
      for (; i < css.length && depth > 0; i += 1) {
        if (css[i] === '{') depth += 1;
        else if (css[i] === '}') depth -= 1;
      }
      if (depth === 0) bodies.push(css.slice(at + opener.length, i - 1));
    }
    return bodies.map((body) => [...body.matchAll(/([^{}]+)\{([^}]*)\}/g)]
      .map((r) => ({ selectors: (r[1] ?? '').split(/,(?![^(]*\))/).map((s) => s.trim().replace(/\s+/g, ' ')), body: r[2] ?? '' })));
  };
  const columnBlock = () => deskBlocks().find((rules) => rules.some((r) => r.selectors.includes('.chat-item')));

  it('the transcript\'s column reads min(var(--measure-chat), 100%)', () => {
    const found = columnBlock()?.find((r) => r.selectors.includes('.chat-item'));
    expect(found, 'a ≥900 rule for .chat-item').toBeDefined();
    const list = found?.selectors ?? [];
    const body = found?.body ?? '';
    expect(list).toEqual(expect.arrayContaining(['.chat-item', '.composer']));
    expect(body).toMatch(/max-width:\s*min\(var\(--measure-chat\),\s*100%\)/);
    expect(body).toMatch(/margin-inline:\s*auto/);
    // A max-width, never a fixed width: at 1600 with the inspector rail the column has to yield.
    expect(body).not.toMatch(/(^|[;\s])width:\s*var\(--measure-chat\)/);
  });

  it('the prose rule holds at every width, outside every ≥900 block; from 900 only its source is the skin\'s measure (desktop polish waves 228 and 237)', () => {
    // Wave 228 (spec 2026-12-01 §3.1, R2-B): the transcript's prose rule holds at every width, and its children read the
    // registered length `.msg-assist` resolves from `--chat-reading-edge` (fix round 1, F3). Wave 237 (D-9445) put
    // D-8059's skin measure back from 900 for that source alone: the one ≥900 rule on `.chat-item .msg-assist` sets the
    // cap from `--measure-chat-prose`, and no ≥900 block holds the prose children's rule.
    const inDesk = deskBlocks().flat().filter((r) => r.selectors.some((s) => s.startsWith('.chat-item .msg-assist')));
    expect(inDesk.map((r) => r.selectors.join(', ')), 'the chat prose rules inside a ≥900 block').toEqual(['.chat-item .msg-assist']);
    expect(inDesk[0]!.body).toMatch(/^\s*--chat-prose-cap:\s*var\(--measure-chat-prose\);?\s*$/);
    const css = readFileSync(path.join(SRC, 'session', 'chat.css'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
    expect(css).toMatch(/\.chat-item \.msg-assist > :is\([^)]*\)\s*\{\s*max-width:\s*var\(--chat-prose-cap\);?\s*\}/);
    expect(css).toMatch(/\.chat-item \.msg-assist\s*\{\s*--chat-prose-cap:\s*var\(--chat-reading-edge\);?\s*\}/);
  });
});

describe('the chrome holds no flow of its own', () => {
  it('the chrome holds no sheet and no Escape effect', () => {
    const src = readFileSync(path.join(SRC, 'skins', 'refined', 'SessionChrome.tsx'), 'utf8')
      .replace(/\/\/.*$/gm, '').replace(/\/\*[\s\S]*?\*\//g, '');
    expect(src).not.toMatch(/\bSheet\b|Dialog|PickSheet|SwapSheet|ArchiveSheet|ReapSheet|TerminalDrawer/);
    expect(src).not.toMatch(/useEscapeInterrupt|keydown|addEventListener|['"]Escape['"]/);
    // Its doors are the shared `HeaderDoors`; since wave 232 it opens no flow itself (the ⋯ menu was its last one).
    expect(src).toMatch(/<HeaderDoors \/>/);
    expect(src).not.toMatch(/useSessionFlows\(\)|openMenu/);
  });
});

// The chip rail scrolled sideways on a phone only (its rules sat inside `@media (max-width: 899px)`); wave D removed the rail
// with its rules, so the case that held that placement now holds that none of them is left behind: dead CSS goes.
describe('the chip rail is gone with its rules (wave D)', () => {
  it('no stylesheet selects the chip rail or the header\'s meta row any more', () => {
    const sheets = ['skins/refined/refined.css', 'session/chat.css'].map((p) => readFileSync(path.join(SRC, p), 'utf8')
      .replace(/\/\*[\s\S]*?\*\//g, ''));
    for (const css of sheets) expect(css).not.toMatch(/\.ref-chip-rail|\.chat-meta\b|\.chat-details-toggle|\.chat-glance|\.keycap--goals/);
    const src = readFileSync(path.join(SRC, 'skins', 'refined', 'SessionChrome.tsx'), 'utf8');
    expect(src).not.toMatch(/ref-chip-rail|chat-meta|HeaderChips|HeaderCoordination|GoalsDoor/);
  });
});
