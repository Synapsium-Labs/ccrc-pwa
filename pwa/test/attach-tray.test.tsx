// Task 10 — the attachment tray: chips above the input bar. Presentational
// only — states, labels, alt text, the remove/retry callbacks. The staging
// logic itself is Task 9's useStagedImages, tested elsewhere.
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { AttachTray, type StagedImage } from '@overlord/ui';
// Shared rule reader (test/cssRule.ts), not two more hand-rolled copies — fix
// round 4, controller item 1. Both scrapes below read the tray's own
// stylesheet, which travelled with the component into @overlord/ui,
// which the ui-css lane owns and is editing in parallel: they must break on a
// changed declaration and never on a changed indent, a regrouped selector or
// prettier flipping `[data-state='failed']` to double quotes.
import { declValue, ruleIn } from './cssRule';

afterEach(() => {
  cleanup();
});

const img = (over: Partial<StagedImage> = {}): StagedImage => ({
  key: 'k1', file: new File(['x'], 'shot.png', { type: 'image/png' }),
  previewUrl: 'blob:mock/1', state: 'staged', width: 2788, height: 442, ...over,
});

/** A staged DOCUMENT: no previewUrl (the hook mints none) and no dimensions.
 *  The absent URL is the whole signal — there is nothing to draw. */
const docChip = (over: Partial<StagedImage> = {}): StagedImage => ({
  key: 'k2', file: new File(['# hi'], 'design-notes.md', { type: '' }),
  state: 'staged', ...over,
});

describe('AttachTray', () => {
  it('renders nothing when there is nothing attached', () => {
    const { container } = render(<AttachTray images={[]} onRemove={vi.fn()} onRetry={vi.fn()} />);
    expect(container).toBeEmptyDOMElement();
  });

  it('shows the thumbnail, its dimensions and a labelled remove control', () => {
    render(<AttachTray images={[img()]} onRemove={vi.fn()} onRetry={vi.fn()} />);
    expect(screen.getByAltText('shot.png')).toHaveAttribute('src', 'blob:mock/1');
    expect(screen.getByText('2788×442')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Remove shot.png' })).toBeInTheDocument();
  });

  it('says it is uploading, and offers retry once it has failed', () => {
    const onRetry = vi.fn();
    const { rerender } = render(
      <AttachTray images={[img({ state: 'uploading', width: undefined, height: undefined })]}
                  onRemove={vi.fn()} onRetry={onRetry} />);
    expect(screen.getByText('uploading…')).toBeInTheDocument();

    rerender(<AttachTray images={[img({ state: 'failed' })]} onRemove={vi.fn()} onRetry={onRetry} />);
    fireEvent.click(screen.getByText('retry'));
    expect(onRetry).toHaveBeenCalledWith('k1');
  });

  // Regression guard for a real-browser finding: .attach-chip used to carry
  // `overflow: hidden`, which clipped .attach-remove's 44px hit-area overlay
  // to ~3px. The fix moves the clip onto an inner .attach-chip-media wrapper
  // so .attach-remove — a direct sibling, not a descendant — is never inside
  // a clipped box. This asserts the structural shape that guarantees that,
  // so it can't be silently undone later (jsdom doesn't do hit-testing, so
  // the geometry itself is verified separately, in a real browser).
  it('keeps the remove control outside the clipped media wrapper', () => {
    const { container } = render(
      <AttachTray images={[img({ state: 'failed' })]} onRemove={vi.fn()} onRetry={vi.fn()} />,
    );
    const chip = container.querySelector('.attach-chip');
    const media = container.querySelector('.attach-chip-media');
    const remove = container.querySelector('.attach-remove');
    expect(media).not.toBeNull();
    expect(remove).not.toBeNull();
    expect(remove?.parentElement).toBe(chip);
    expect(media?.contains(remove)).toBe(false);
  });

  // Regression guard for the other real-browser finding: `.attach-chip-retry
  // { all: unset; ... }` reset `outline` to `initial`, which won at equal
  // specificity over the global `:focus-visible` rule because it appeared
  // later in the bundle — silently killing the keyboard focus ring on the
  // retry button. Guard the source directly: whatever the rule contains, it
  // must not reset `all`.
  it('does not reset `all` on the retry button (that silently strips outline/:focus-visible)', () => {
    const cssPath = path.resolve(process.cwd(), '../ui/src/components/attach-tray.css');
    const css = readFileSync(cssPath, 'utf8');
    // Stricter than the regex this replaces, deliberately: `all: revert` and
    // `all: initial` strip the outline just as `unset` did, so the assertion
    // is that the rule sets no `all` at ALL, not that it avoids one spelling.
    expect(declValue(ruleIn(css, '.attach-chip-retry'), 'all')).toBeNull();
  });

  // Regression guard for a Critical real-browser finding: retry used to wrap
  // the WHOLE 72px media area, so its hit region — biased toward the chip
  // centre by the remove-button fix above — silently stole taps meant for
  // retry across roughly a third of the chip, including the visual centre.
  // The fix confines retry to the strip below the (now inert) thumbnail, so
  // it can never be an ancestor of the media wrapper. jsdom can't hit-test
  // the actual geometry (no layout engine) — that's verified separately, as
  // a real-Chromium grid of dispatched clicks over the whole chip at 2px
  // spacing (see the task-10 report addendum) — but the DOM shape that
  // makes the overlap possible in the first place is asserted here so it
  // can't silently come back.
  it('never lets retry wrap the media it used to overlap remove through', () => {
    const { container } = render(
      <AttachTray images={[img({ state: 'failed' })]} onRemove={vi.fn()} onRetry={vi.fn()} />,
    );
    const chip = container.querySelector('.attach-chip');
    const media = container.querySelector('.attach-chip-media');
    const retry = container.querySelector('.attach-chip-retry');
    expect(media).not.toBeNull();
    expect(retry).not.toBeNull();
    expect(retry?.parentElement).toBe(chip);
    expect(media?.contains(retry)).toBe(false);
    expect(retry?.contains(media)).toBe(false);
  });

  // Confirms nothing regressed for the case with no retry button at all
  // (staged/uploading chips) — the media area there was never a button and
  // still isn't.
  it('renders no retry control on a chip that has not failed', () => {
    render(<AttachTray images={[img({ state: 'staged' })]} onRemove={vi.fn()} onRetry={vi.fn()} />);
    expect(screen.queryByText('retry')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /retry/i })).not.toBeInTheDocument();
  });

  // A failed chip used to be a dead end: the only affordance was a retry that,
  // for a 413, can never succeed, and the reason lived nowhere in the DOM.
  it('carries the failure reason on the chip', () => {
    const { container } = render(
      <AttachTray images={[img({ state: 'failed', error: 'That image is too large — 12 MB max.' })]}
                  onRemove={vi.fn()} onRetry={vi.fn()} />,
    );
    expect(container.querySelector('.attach-chip'))
      .toHaveAttribute('title', 'That image is too large — 12 MB max.');
  });

  // Regression guard for an Important real-browser finding: the shrunk
  // .attach-remove hit-box (needed only on a failed chip, to leave room for
  // .attach-chip-retry) was applied with a bare `.attach-remove::after`
  // selector, so staged/uploading chips — which have no retry button
  // competing for anything — silently lost the same height for no reason.
  // Guard the source directly, same style as the `all: unset` guard above:
  // the scoped selector must exist, so a later "simplify this CSS" pass
  // can't quietly flatten it back to one unscoped rule.
  it('scopes the shrunk remove hit-area to failed chips only', () => {
    const cssPath = path.resolve(process.cwd(), '../ui/src/components/attach-tray.css');
    const css = readFileSync(cssPath, 'utf8');
    // `ruleIn` throws when the scoped rule is gone — a flattened-back
    // stylesheet fails here rather than passing on a missing match — and the
    // hit-area it exists to set must still be set.
    const scoped = ruleIn(css, `.attach-chip[data-state='failed'] .attach-remove::after`);
    expect(declValue(scoped, 'inset')).not.toBeNull();
  });

  // — Documents. An <img> pointed at a .md would render as a broken-image box
  //   and, worse, hit the same onError fallback the bubble uses for a clip
  //   DELETED off disk — so a perfectly good file would read as "gone". —

  it('draws a document as its extension and its name, never as an image', () => {
    const { container } = render(<AttachTray images={[docChip()]} onRemove={vi.fn()} onRetry={vi.fn()} />);
    expect(container.querySelector('img')).toBeNull();
    expect(screen.getByText('MD')).toBeInTheDocument();
    // The name, because for a document it is the only thing that says which of
    // four staged files this one is.
    expect(screen.getByText('design-notes.md')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Remove design-notes.md' })).toBeInTheDocument();
  });

  it('says a document is uploading in the same place an image does', () => {
    render(<AttachTray images={[docChip({ state: 'uploading' })]} onRemove={vi.fn()} onRetry={vi.fn()} />);
    expect(screen.getByText('uploading…')).toBeInTheDocument();
    expect(screen.queryByText('design-notes.md')).not.toBeInTheDocument();
  });

  // The strip can only show the name truncated (72px of chip), so the full one
  // has to survive somewhere a long name is still recoverable.
  it('carries a document\'s full name on the chip, without displacing a failure reason', () => {
    const { container, rerender } = render(
      <AttachTray images={[docChip()]} onRemove={vi.fn()} onRetry={vi.fn()} />);
    expect(container.querySelector('.attach-chip')).toHaveAttribute('title', 'design-notes.md');

    rerender(<AttachTray images={[docChip({ state: 'failed', error: 'That file is too large — 12 MB is the limit.' })]}
                         onRemove={vi.fn()} onRetry={vi.fn()} />);
    expect(container.querySelector('.attach-chip'))
      .toHaveAttribute('title', 'That file is too large — 12 MB is the limit.');
  });

  it('still keeps an image chip an image', () => {
    render(<AttachTray images={[img()]} onRemove={vi.fn()} onRetry={vi.fn()} />);
    expect(screen.getByAltText('shot.png')).toBeInTheDocument();
    expect(screen.queryByText('PNG')).not.toBeInTheDocument();
  });
});