import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { BACK_BUTTON, BackButton, Button, CHIP, CHIP_DOT, Chip, DOOR, Door, LimitBar, QuickConfirm, Sheet, Skeleton, StatusDot, ToastHost, buttonVariants, toast } from '@overlord/ui';

// vitest runs without globals, so RTL's auto-cleanup never registers itself.
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.restoreAllMocks();
});

// — StatusDot —

describe('StatusDot', () => {
  // Keyed by SessionBucket now (Task 6), not by SessionStatus | 'dialog' —
  // 'busy' became 'working' and 'dialog' became 'attention', the same
  // seven-member vocabulary sortFleet/groupFleet/SessionLine all read.
  it('maps each bucket to its dot class, label and glyph', () => {
    const { rerender } = render(<StatusDot status="working" />);
    const working = screen.getByRole('img', { name: 'working' });
    expect(working).toHaveClass('dot--busy');
    expect(working).toHaveTextContent('◐');

    rerender(<StatusDot status="idle" />);
    const idle = screen.getByRole('img', { name: 'idle' });
    expect(idle).toHaveClass('dot--idle');
    expect(idle).toHaveTextContent('○');

    rerender(<StatusDot status="dead" />);
    const dead = screen.getByRole('img', { name: 'not running' });
    expect(dead).toHaveClass('dot--dead');
    expect(dead).toHaveTextContent('✕');
  });

  it('renders a pending dialog as the pulsing attention dot', () => {
    render(<StatusDot status="attention" />);
    const dot = screen.getByRole('img', { name: 'waiting on you' });
    expect(dot).toHaveClass('dot--attention');
    expect(dot).not.toHaveClass('dot--busy');
    expect(dot).toHaveTextContent('●');
  });

  // The two-glyph rule's own reason to exist: `done` and `idle` used to be
  // visually identical (both "not amber, not busy"). Now a check tells them
  // apart even with colour removed from the picture.
  it('renders a check for done, distinct from idle', () => {
    render(<StatusDot status="done" />);
    const dot = screen.getByRole('img', { name: 'finished' });
    expect(dot).toHaveClass('dot--done');
    expect(dot).not.toHaveClass('dot--idle');
    expect(dot).toHaveTextContent('✓');
  });

  it('renders the cleanup bucket distinctly from both idle and dead', () => {
    render(<StatusDot status="cleanup" />);
    const dot = screen.getByRole('img', { name: 'merged, ready to clean up' });
    expect(dot).toHaveClass('dot--cleanup');
    expect(dot).toHaveTextContent('♻');
  });

  it('pins the cleanup glyph to its TEXT presentation, so the lamp keeps its own colour', () => {
    // U+267B has an emoji presentation and no coverage in the --family-mono
    // stack on Apple platforms, so the bare glyph falls back to Apple Color
    // Emoji — painting itself the emoji's green, ignoring --status-cleanup
    // and every ratio design/contrast-check.mjs measured for it, and reading
    // as `working`, whose dot is green by design. U+FE0E is what asks for the
    // text presentation the colour rule is about.
    render(<StatusDot status="cleanup" />);
    expect(screen.getByRole('img', { name: 'merged, ready to clean up' }).textContent)
      .toBe('♻︎');
  });

  it('renders archived with the idle class but its own label', () => {
    // Reuses --status-idle's already-verified contrast (both are matte,
    // non-living), but the aria-label still says WHICH one — colour alone
    // never carries a distinction this screen makes elsewhere by word.
    render(<StatusDot status="archived" />);
    const dot = screen.getByRole('img', { name: 'archived' });
    expect(dot).toHaveClass('dot--idle');
    expect(dot).toHaveTextContent('○');
  });
});

// — LimitBar —

describe('LimitBar', () => {
  it('renders the critical class at 85 and ok below 50', () => {
    const { container } = render(<LimitBar five={85} seven={30} />);
    const fills = container.querySelectorAll('.limit-fill');
    expect(fills).toHaveLength(2);
    expect(fills[0]).toHaveClass('limit-fill--crit');
    expect(fills[0]).toHaveStyle({ width: '85%' });
    expect(fills[1]).toHaveClass('limit-fill--ok');
    expect(fills[1]).toHaveStyle({ width: '30%' });
  });

  it('bands 50–75 as warn (routing policy: prefer handoff)', () => {
    const { container } = render(<LimitBar five={64} seven={75} />);
    const fills = container.querySelectorAll('.limit-fill');
    expect(fills[0]).toHaveClass('limit-fill--warn');
    expect(fills[1]).toHaveClass('limit-fill--warn');
  });

  it('renders an em-dash readout and no fill for unknown values', () => {
    const { container } = render(<LimitBar five={null} seven={null} />);
    expect(container.querySelectorAll('.limit-fill')).toHaveLength(0);
    expect(screen.getAllByText('—')).toHaveLength(2);
  });
});

// — Skeleton —

describe('Skeleton', () => {
  it('renders the requested number of shimmer lines (default 3)', () => {
    const { container, rerender } = render(<Skeleton />);
    expect(container.querySelectorAll('.skel-line')).toHaveLength(3);

    rerender(<Skeleton lines={5} className="extra" />);
    expect(container.querySelectorAll('.skel-line')).toHaveLength(5);
    expect(container.querySelector('.skel')).toHaveClass('extra');
  });
});

// — Sheet —

describe('Sheet', () => {
  it('renders children and title when open, nothing when closed', () => {
    const { rerender } = render(
      <Sheet open={false} onClose={() => {}} title="Pick an option">
        <p>sheet body</p>
      </Sheet>,
    );
    expect(screen.queryByText('sheet body')).not.toBeInTheDocument();

    rerender(
      <Sheet open onClose={() => {}} title="Pick an option">
        <p>sheet body</p>
      </Sheet>,
    );
    expect(screen.getByText('sheet body')).toBeInTheDocument();
    expect(screen.getByText('Pick an option')).toBeInTheDocument();
  });

  it('calls onClose when the scrim is tapped', () => {
    const onClose = vi.fn();
    render(
      <Sheet open onClose={onClose}>
        <p>sheet body</p>
      </Sheet>,
    );
    fireEvent.click(screen.getByTestId('sheet-overlay'));
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  // The eyebrow's *type* (ReactNode, not string) is pinned by the type-level
  // suite in sheet.test-d.tsx — types are erased, so nothing here can see a
  // narrowing. What these two guard is the runtime: where a rich eyebrow lands,
  // and when the kicker line exists at all.
  it('hangs an element eyebrow inside the kicker line', () => {
    render(
      <Sheet
        open
        onClose={() => {}}
        title="t"
        eyebrow={
          <>
            claude is asking <span className="dlg-header-chip">Colour</span>
          </>
        }
      >
        body
      </Sheet>,
    );
    const chip = screen.getByText('Colour');
    expect(chip).toHaveClass('dlg-header-chip');
    // Inside the kicker <p>, not loose in the panel — the chip inherits the
    // eyebrow's mono/uppercase line and sits above the title.
    expect(chip.closest('p.sheet-eyebrow')).not.toBeNull();
  });

  it('renders the kicker line only for a truthy eyebrow', () => {
    const { rerender } = render(
      <Sheet open onClose={() => {}} title="t">
        body
      </Sheet>,
    );
    expect(document.querySelector('.sheet-eyebrow')).toBeNull();

    // Falsy eyebrows render nothing at all: an empty kicker is invisible but
    // still spends its margin, shoving the title down for no reason.
    rerender(
      <Sheet open onClose={() => {}} title="t" eyebrow="">
        body
      </Sheet>,
    );
    expect(document.querySelector('.sheet-eyebrow')).toBeNull();

    rerender(
      <Sheet open onClose={() => {}} title="t" eyebrow={0}>
        body
      </Sheet>,
    );
    expect(document.querySelector('.sheet-eyebrow')).toBeNull();

    rerender(
      <Sheet open onClose={() => {}} title="t" eyebrow="session">
        body
      </Sheet>,
    );
    expect(document.querySelector('.sheet-eyebrow')).toHaveTextContent('session');
  });

  // jsdom does no layout, so what follows can only be asserted against the
  // source — as the attach-tray CSS guards already do. The real geometry is
  // checked in Chromium; these keep the declarations from being dropped again.
  // Since the Sheet moved to utility classes, "the source" is the class list
  // rather than a rule in a stylesheet — see the note inside.
  //
  // Both surfaces render caller text: DialogSheet puts the real
  // AskUserQuestion in the title and its header chip in the eyebrow, and those
  // routinely carry a path, URL, hash or snake_case identifier. .sheet-panel
  // is position:fixed with no overflow of its own, so an unbroken >40ch token
  // is clipped at the viewport edge, out of reach. Every other dynamic-text
  // surface in this codebase (.opt-label, .opt-desc, .well, .dlg-body) sets
  // `overflow-wrap: anywhere`.
  describe('sheet header guards', () => {
    // WHAT CHANGED, AND WHAT IT COST. These two used to read primitives.css and
    // assert the DECLARATIONS — `overflow-wrap: anywhere`, `max-height: 38vh`,
    // `overflow-y: auto` — straight out of the stylesheet. The Sheet is styled
    // with utility classes now, so there is no rule in any .css file to read:
    // the class IS the declaration, and it only becomes CSS when Tailwind
    // generates it at build time.
    //
    // So the guard asserts the classes are on the element. That is genuinely
    // WEAKER than what it replaced, in one specific way worth naming: reading
    // the rule also caught a LATER override of the same property inside it,
    // and a class list cannot. It still fails if a class is dropped or
    // renamed, which is the defect these were written for — a long
    // AskUserQuestion running off a position:fixed panel with nothing to clip
    // against, and a 600-char question pushing the option rows below the fold.
    const open = (title: string, eyebrow?: string) =>
      render(
        <Sheet open title={title} eyebrow={eyebrow} onClose={() => {}}>
          <p>body</p>
        </Sheet>,
      );

    it('lets a long unbroken token in the title and the eyebrow wrap', () => {
      open('a/very/long/unbroken/path/that/cannot/break', 'claude is asking');
      expect(document.querySelector('.sheet-title')).toHaveClass('[overflow-wrap:anywhere]');
      expect(document.querySelector('.sheet-eyebrow')).toHaveClass('[overflow-wrap:anywhere]');
    });

    // The markup this replaced rendered the question in .dlg-body, capped at
    // 38vh with its own scroller "so the options stay reachable". The title
    // rides inside .sheet-body now, but uncapped it still pushes the option
    // rows below the fold on a phone — a 600-char question is ~430px of
    // heading. Short titles never reach the cap, so it stays invisible.
    it('caps the title with its own scroller, as .dlg-body was', () => {
      open('a question');
      const title = document.querySelector('.sheet-title');
      expect(title).toHaveClass('max-h-[38vh]');
      expect(title).toHaveClass('overflow-y-auto');
    });

    // D-6325: an ask sheet has exactly ONE vertical scroller, the body. `titleScroll={false}` is the opt-in that drops
    // the title's own cap and scroller so a long question grows inside the body; default `true` is every other sheet,
    // unchanged, and the wrapping guard above holds either way.
    it('titleScroll={false} drops the title\'s own cap and scroller; the default keeps both', () => {
      const { unmount } = render(
        <Sheet open title="a question" onClose={() => {}}><p>body</p></Sheet>,
      );
      expect(document.querySelector('.sheet-title')).toHaveClass('max-h-[38vh]', 'overflow-y-auto');
      unmount();
      render(<Sheet open title="a question" titleScroll={false} onClose={() => {}}><p>body</p></Sheet>);
      const title = document.querySelector('.sheet-title');
      expect(title).not.toHaveClass('max-h-[38vh]');
      expect(title).not.toHaveClass('overflow-y-auto');
      expect(title).toHaveClass('[overflow-wrap:anywhere]');
      expect(title).toHaveClass('flex-none');
    });
  });
});

// — QuickConfirm —

describe('QuickConfirm', () => {
  const props = {
    title: 'Stop this session?',
    consequence: 'The session goes offline until you start it again. Its conversation is kept.',
    confirmLabel: 'Stop session',
  };

  it('fires onConfirm only via its confirm button', () => {
    const onConfirm = vi.fn();
    const onClose = vi.fn();
    render(<QuickConfirm {...props} open onConfirm={onConfirm} onClose={onClose} />);

    // Tapping the copy or cancelling never confirms.
    fireEvent.click(screen.getByText(/goes offline/));
    expect(onConfirm).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(onConfirm).not.toHaveBeenCalled();
    expect(onClose).toHaveBeenCalledTimes(1);

    fireEvent.click(screen.getByRole('button', { name: 'Stop session' }));
    expect(onConfirm).toHaveBeenCalledTimes(1);
  });

  it('shows title, consequence sentence, and closes after confirming', () => {
    const onConfirm = vi.fn();
    const onClose = vi.fn();
    render(<QuickConfirm {...props} open onConfirm={onConfirm} onClose={onClose} />);

    expect(screen.getByText('Stop this session?')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Stop session' }));
    expect(onConfirm).toHaveBeenCalledTimes(1);
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  // Stall watch settings W2 (spec 2026-10-05 §13, P8; `confirm-on-stage-diff`
  // (D-4034)): the sheet built from the server's write effect says one thing
  // per line, so `consequence` takes a list and renders a paragraph per line,
  // in order. A string is still one paragraph; an empty list renders none and
  // leaves the actions.
  it('renders one consequence paragraph per line of a list, and one for a string', () => {
    const lines = () => [...document.querySelectorAll('p.qc-consequence')].map((p) => p.textContent);
    const { rerender } = render(
      <QuickConfirm {...props} consequence={['Checks turn on.', 'Busy delivery stops.']} open onConfirm={vi.fn()} onClose={vi.fn()} />,
    );
    expect(lines()).toEqual(['Checks turn on.', 'Busy delivery stops.']);

    rerender(<QuickConfirm {...props} open onConfirm={vi.fn()} onClose={vi.fn()} />);
    expect(lines()).toEqual([props.consequence]);

    rerender(<QuickConfirm {...props} consequence={[]} open onConfirm={vi.fn()} onClose={vi.fn()} />);
    expect(lines()).toEqual([]);
    expect(screen.getByRole('button', { name: 'Stop session' })).toBeInTheDocument();
  });
});

// — Toast —

describe('toast + ToastHost', () => {
  it('renders fired toasts and auto-dismisses them', () => {
    vi.useFakeTimers();
    render(<ToastHost />);

    act(() => {
      toast('Image attached to the prompt');
    });
    expect(screen.getByText('Image attached to the prompt')).toBeInTheDocument();
    expect(screen.getByText('Image attached to the prompt')).toHaveAttribute('role', 'status');

    act(() => {
      vi.advanceTimersByTime(10_000);
    });
    expect(screen.queryByText('Image attached to the prompt')).not.toBeInTheDocument();
  });

  it('marks error toasts with the error class and alert role', () => {
    vi.useFakeTimers();
    render(<ToastHost />);

    act(() => {
      toast('Upload failed', 'error');
    });
    const el = screen.getByText('Upload failed');
    expect(el).toHaveClass('toast--error');
    expect(el).toHaveAttribute('role', 'alert');
  });

  it('dismisses a toast on tap', () => {
    vi.useFakeTimers();
    render(<ToastHost />);

    act(() => {
      toast('Tap me away');
    });
    fireEvent.click(screen.getByText('Tap me away'));
    expect(screen.queryByText('Tap me away')).not.toBeInTheDocument();
  });
});

// — BackButton —

describe('BackButton', () => {
  // The five rules this replaced had drifted twice, and both drifts were
  // invisible from any one of them. The measured mutation table said neither
  // claim below was guarded: dropping `motion-reduce:transition-none` and
  // swapping the ink both left 192 tests green and the gate at ALL 3432 PASS.
  // THE EXPORTED CONSTANT, not the file. Reading the source made the first
  // version of these assertions VACUOUS and the mutation table caught it:
  // deleting `motion-reduce:transition-none` from the class string left the
  // phrase in the comment ABOVE it that explains the fix, so `toContain` was
  // satisfied by prose while the utility was gone. 217 tests stayed green.
  // `BACK_BUTTON` is the value the component actually renders.
  const source = BACK_BUTTON;

  it('honours prefers-reduced-motion, which four of the five rules did not', () => {
    // THE ONE BEHAVIOUR CHANGE in the extraction, so it gets a guard rather
    // than a comment. chat.css's reduced-motion block named `.chat-back`;
    // fleet.css's named `.fab`, `.card`, `.notice-x`, `.acct-change`,
    // `.acct-list .acct-row` and `.proj-row` — no back button. So four of the
    // five animated for a reader who had asked nothing to animate, and the
    // component is where that stops being per-stylesheet luck.
    expect(source).toContain('motion-reduce:transition-none');
  });

  it('keeps the two transitions on their own durations', () => {
    // `transform` at --dur-press and `color` at --dur-fast. A single
    // `duration-*` utility cannot say that, so collapsing them would be a
    // silent change to how the press feels — which is why this is an
    // arbitrary property and why the shape is asserted.
    expect(source).toContain('transform_var(--dur-press)_var(--curve-swift)');
    expect(source).toContain('color_var(--dur-fast)_var(--curve-swift)');
  });

  it('paints --ink-secondary at rest and --ink-primary pressed', () => {
    // Pinned BY NAME, not by ratio. Both inks clear 4.5 on --bg-page in all
    // twelve palettes, so a swap passes every contrast check silently — the
    // same gap TextInput's ink had. Which ink a control rests at is a design
    // decision: the chevron is quiet until touched, and the lift to
    // --ink-primary is one of the two cues the press gives.
    expect(source).toContain('text-ink-secondary');
    expect(source).toContain('active:text-ink-primary');
    expect(source).toContain('active:scale-[0.88]');
  });

  it('renders a real button carrying the call site’s hook class', () => {
    const onClick = vi.fn();
    render(<BackButton className="chat-back" aria-label="Back to fleet" onClick={onClick}>‹</BackButton>);
    const el = screen.getByRole('button', { name: 'Back to fleet' });
    // The hook class is what shell.css's desktop-hiding rules still key on,
    // and it is the half of the old assertions that did not need rewriting.
    expect(el).toHaveClass('chat-back');
    expect(el).toHaveAttribute('type', 'button');
    fireEvent.click(el);
    expect(onClick).toHaveBeenCalledTimes(1);
  });
});

// — Chip —

describe('Chip', () => {
  // Same rule as BackButton and Door: the EXPORTED constant, never the source
  // file. The pill is pure appearance and vitest runs with `css: false`, so
  // nothing in this repo can compute it — these assertions ARE the mechanism.
  // Measured: deleting `rounded-full` from CHIP reddened nothing before this
  // block existed, across the three suites that render chips.
  it('is a pill, with the two literals the rules carried', () => {
    // --r-full. A chip that loses this reads as a badge, which is a different
    // control: a badge counts, a chip labels.
    expect(CHIP).toContain('rounded-full');
    // 6px sits between --sp-1 (4px) and --sp-2 (8px); 9px between --sp-2 and
    // --sp-3 (12px). Pinned so a later tidy-up cannot round either to a token
    // and call it a no-op — both would be visual changes.
    expect(CHIP).toContain('gap-[6px]');
    expect(CHIP).toContain('px-[9px]');
    expect(CHIP).toContain('py-1');
  });

  it('is a mono micro-label that sets no colour of its own', () => {
    expect(CHIP).toContain('font-mono');
    // The meta role (D-5093): Refined 12px, the `text-xs` it replaced, and
    // Instrument's 11 (D-5460: this pin follows the role).
    expect(CHIP).toContain('text-meta');
    expect(CHIP).toContain('font-medium');
    expect(CHIP).toContain('leading-none');
    // THE POINT OF THE EXTRACTION. An account hue is ccrc routing vocabulary,
    // so it arrives from outside — inline style, or chat.css's three
    // colour-only modifiers. A `text-`/`bg-` here would be a second place
    // that decides what a chip means.
    expect(CHIP).not.toMatch(/(^|\s)(text|bg)-(?!meta(\s|$))[a-z]/);
  });

  it('restores what the `font` shorthand reset, so an ancestor cannot leak in', () => {
    // The rule used the shorthand, which zeroes font-style and
    // font-variant-numeric. Utilities do not. The app sets
    // `font-variant-numeric: tabular-nums` in twenty-odd places.
    expect(CHIP).toContain('not-italic');
    expect(CHIP).toContain('normal-nums');
  });

  it('gives the dot currentColor and nothing else to drift from', () => {
    expect(CHIP_DOT).toContain('bg-current');
    expect(CHIP_DOT).toContain('size-[5px]');
    expect(CHIP_DOT).toContain('rounded-full');
  });

  it('never lets a long label squeeze the dot (D-5578)', () => {
    // `.chip i` allowed the dot to shrink, and a label of about 18 characters
    // that wraps inside its pill at 360 or 390 drew it 2 to 3px wide. The
    // coordinator's ruling: a chip's dot never squeezes. `shrink-0` keeps the
    // flex basis (`size-[5px]`) and nothing else, so it is the whole fix;
    // `flex-none` would also zero the grow factor, which the dot never had.
    expect(CHIP_DOT.split(/\s+/)).toContain('shrink-0');
    expect(CHIP_DOT).not.toMatch(/(^|\s)(shrink|flex-shrink)(-[1-9]\d*)?(\s|$)/);
    // Nor by another route: a `flex-*`, `basis-*` or `grow*` utility would
    // move the dot's size from `size-[5px]` to the flex basis or grow share
    // (`flex-1` sets the basis to 0%), so the class carries none.
    expect(CHIP_DOT).not.toMatch(/(^|\s)(flex|basis|grow)(-\S+)?(\s|$)/);
  });

  it('renders the dot only when asked, and always aria-hidden', () => {
    const { container, rerender } = render(<Chip>ccrc-pwa</Chip>);
    expect(container.querySelector('i')).toBeNull();
    rerender(<Chip dot>team·alt</Chip>);
    const dot = container.querySelector('i');
    expect(dot).not.toBeNull();
    expect(dot).toHaveAttribute('aria-hidden', 'true');
  });

  it('keeps the `chip` hook class, which chat.css’s three modifiers sit beside', () => {
    const { container } = render(<Chip className="chip--archived">archived</Chip>);
    const el = container.querySelector('span');
    expect(el).toHaveClass('chip');
    expect(el).toHaveClass('chip--archived');
  });
});

// — Door —

describe('Door', () => {
  // Asserted against the EXPORTED constant for the reason BackButton's block
  // gives: reading the source file let the comment explaining a fix satisfy
  // the assertion about the fix.
  it('honours prefers-reduced-motion, which neither door rule did', () => {
    // fleet.css's reduced-motion block named `.fab`, `.card`, `.notice-x`,
    // `.acct-change`, `.acct-list .acct-row` and `.proj-row`. Neither door.
    expect(DOOR).toContain('motion-reduce:transition-none');
  });

  it('keeps the 5px gap a literal, because the rules did', () => {
    // 5px sits between --sp-1 (4px) and --sp-2 (8px) and neither reads right
    // against a mono micro-label. Pinned so a later tidy-up cannot round it
    // to a token and call that a no-op — it would be a visual change.
    expect(DOOR).toContain('gap-[5px]');
  });

  it('paints --ink-secondary at rest and --ink-primary pressed, on the tap floor', () => {
    expect(DOOR).toContain('text-ink-secondary');
    expect(DOOR).toContain('active:text-ink-primary');
    expect(DOOR).toContain('active:scale-[0.88]');
    expect(DOOR).toContain('min-h-tap');
  });

  it('renders the glyph aria-hidden beside an accessible name', () => {
    render(<Door className="settings-door" glyph="⚙" aria-label="Settings — updates and notifications">Settings</Door>);
    const el = screen.getByRole('button', { name: 'Settings — updates and notifications' });
    expect(el).toHaveClass('settings-door');
    // The glyph carries no meaning — the label does — so it must not reach the
    // accessibility tree. `getByRole` above already proves the name comes from
    // aria-label rather than the glyph; this pins the attribute itself.
    expect(el.querySelector('[aria-hidden="true"]')).toHaveTextContent('⚙');
    // And the visible word is still there for a voice user reading the screen.
    expect(el).toHaveTextContent('Settings');
  });

  // Desk-nav Task A review 1646 A4 (desktop-polish Task C14, D-8110): an empty glyph span still took the 5px gap, so
  // Instrument's wordmark sat 9px right of the lanes row's edge (measured in Chromium at 1280 and 1920, both palettes).
  it('a null glyph renders no glyph span, so the word starts at the door\'s own padding', () => {
    render(<Door glyph={null} aria-label="ccrc, Fleet, the way home">ccrc</Door>);
    const el = screen.getByRole('button', { name: 'ccrc, Fleet, the way home' });
    expect(el.querySelector('[aria-hidden="true"]')).toBeNull();
    expect(el.firstChild?.nodeType).toBe(Node.TEXT_NODE);
    expect(el).toHaveTextContent('ccrc');
  });

  // Review 1689 A11 (desktop-polish Task C16, D-8139): a glyph that draws nothing gets no span either. Zero is a ReactNode
  // that renders "0", so it keeps its span.
  it.each([['undefined', undefined], ['false', false], ['an empty string', '']])('a glyph of %s renders no glyph span', (_name, glyph) => {
    render(<Door glyph={glyph} aria-label="ccrc, Fleet, the way home">ccrc</Door>);
    const el = screen.getByRole('button', { name: 'ccrc, Fleet, the way home' });
    expect(el.querySelector('[aria-hidden="true"]')).toBeNull();
    expect(el.firstChild?.nodeType).toBe(Node.TEXT_NODE);
  });

  it('a glyph of 0 still draws its span, because 0 renders', () => {
    render(<Door glyph={0} aria-label="Count, zero">Count</Door>);
    expect(screen.getByRole('button', { name: 'Count, zero' }).querySelector('[aria-hidden="true"]')).toHaveTextContent('0');
  });
});

// — Button —

describe('Button', () => {
  it('a full-width Button carries side padding', () => {
    // `full` is the sheet shape and the default, so it is the button a long
    // label wraps inside: "Archive and keep the branch" on a 360px sheet. It
    // used to set the width and nothing else, so a wrapped label ran from
    // border to border. `fit` already carried its own `px-3`.
    //
    // By UTILITY, not by substring: `px-4` must be a class of its own, and the
    // rendered element is asserted as well as the variant, because what
    // reaches the DOM is base + variant + size through `cn`, and a merge that
    // dropped the padding would leave the cva string looking right.
    expect(buttonVariants({ size: 'full' }).split(/\s+/)).toContain('px-4');
    render(<Button>Archive and keep the branch</Button>);
    const el = screen.getByRole('button', { name: 'Archive and keep the branch' });
    expect(el).toHaveClass('w-full');
    expect(el).toHaveClass('px-4');
    // The fit size keeps its own, narrower padding — the two never stack.
    expect(buttonVariants({ size: 'fit' }).split(/\s+/)).toContain('px-3');
    expect(buttonVariants({ size: 'fit' }).split(/\s+/)).not.toContain('px-4');
  });
});
