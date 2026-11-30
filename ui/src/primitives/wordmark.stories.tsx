import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect } from 'storybook/test';
import { THEMES, applyTheme } from '../styles/themes';
import { SKINS, applySkin, resolveSkin } from '../styles/skins';
import { Wordmark } from './wordmark';

const meta = {
  title: 'Primitives/Wordmark',
  component: Wordmark,
  parameters: { layout: 'padded' },
} satisfies Meta<typeof Wordmark>;

export default meta;
type Story = StoryObj<typeof meta>;

/** CHECK `> Overlord_` as every bar draws it, still: the prompt and the cursor in the phosphor, the word in the primary
 *  ink, Geist Mono at weight 800, 20 px, line height 1, and 0.4em between the prompt and the word. Switch the Skin
 *  toolbar: nothing moves, because the mark is the identity core and a skin varies density, structure and chrome only.
 *  Switch the Theme toolbar: the prompt and the cursor are the palette's accent in every one. At 320 wide the mark
 *  stays on one line. */
export const Default: Story = {
  render: (args) => (
    <div style={{ display: 'grid', gap: 'var(--sp-4)', justifyItems: 'start' }}>
      <Wordmark {...args} />
      <span data-testid="accent" style={{ color: 'var(--accent)' }} aria-hidden="true" />
      <span data-testid="ink" style={{ color: 'var(--ink-primary)' }} aria-hidden="true" />
    </div>
  ),
  play: async ({ canvasElement }) => {
    const mark = canvasElement.querySelector<HTMLElement>('[data-wordmark]');
    const accentProbe = canvasElement.querySelector<HTMLElement>('[data-testid="accent"]');
    const inkProbe = canvasElement.querySelector<HTMLElement>('[data-testid="ink"]');
    if (mark === null || accentProbe === null || inkProbe === null) throw new Error('story did not render');
    const prompt = mark.firstElementChild as HTMLElement;
    const group = mark.lastElementChild as HTMLElement;
    const word = group.firstElementChild as HTMLElement;
    const cursor = group.lastElementChild as HTMLElement;
    const root = document.documentElement;
    const startTheme = root.getAttribute('data-theme');
    const startSkin = resolveSkin(root.getAttribute('data-skin') ?? undefined);
    try {
      for (const skin of SKINS) {
        applySkin(skin.id, root);
        for (const theme of THEMES) {
          applyTheme(theme.id, root, false);
          const accent = getComputedStyle(accentProbe).color;
          await expect(getComputedStyle(prompt).color, `${skin.id} ${theme.id} prompt`).toBe(accent);
          await expect(getComputedStyle(cursor).color, `${skin.id} ${theme.id} cursor`).toBe(accent);
          await expect(getComputedStyle(word).color, `${skin.id} ${theme.id} word`).toBe(getComputedStyle(inkProbe).color);
        }
        const m = getComputedStyle(mark);
        await expect(m.fontFamily, `${skin.id} family`).toMatch(/^"?Geist Mono"?/);
        await expect(m.fontWeight, `${skin.id} weight`).toBe('800');
        await expect(m.fontSize, `${skin.id} size`).toBe('20px');
        await expect(m.lineHeight, `${skin.id} line-height`).toBe('20px');
        // The prompt's gap is 0.4em, in pixels; the cursor sits against the word.
        await expect(m.columnGap, `${skin.id} gap`).toBe('8px');
        await expect(Math.round(cursor.getBoundingClientRect().left - word.getBoundingClientRect().right)).toBe(0);
        // One line: the prompt and the word share a top edge.
        await expect(Math.abs(prompt.getBoundingClientRect().top - word.getBoundingClientRect().top)).toBeLessThan(2);
      }
    } finally {
      if (startTheme === null) applyTheme(THEMES[0]?.id ?? '', root, false);
      else applyTheme(startTheme, root, false);
      applySkin(startSkin, root);
    }
  },
};

/** CHECK the sign-in and splash screens' mark: the prompt shows from the first frame, the word types in over 1.2 s in
 *  eight steps, and the cursor, in the accent, starts to blink once a second when it ends. Turn on reduced motion: the
 *  whole word shows at once and the cursor holds. */
export const Typed: Story = {
  args: { typed: true },
};
