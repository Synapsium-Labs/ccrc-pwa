import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect } from 'storybook/test';
import { Character } from '../characters/character';
import { Lockup } from './lockup';

const meta = {
  title: 'Primitives/Lockup',
  component: Lockup,
  parameters: { layout: 'padded' },
  args: { face: <Character character="dark-lord" mood="neutral" play={false} />, size: 'bar' },
} satisfies Meta<typeof Lockup>;

export default meta;
type Story = StoryObj<typeof meta>;

/** The character's centre against the capitals' midline of the word, in pixels: the baseline from a zero-height probe
 *  in the word, the cap height from the word's own font. */
function capOffset(lockup: HTMLElement): { offset: number; top: number; ratio: number } {
  const face = lockup.querySelector<SVGElement>('.chr');
  const word = lockup.querySelector<HTMLElement>('[data-wordmark] > span:last-child > span:first-child');
  if (face === null || word === null) throw new Error('lockup did not render');
  const probe = document.createElement('span');
  probe.style.cssText = 'display:inline-block;width:0;height:0;vertical-align:baseline';
  word.append(probe);
  const baseline = probe.getBoundingClientRect().top;
  probe.remove();
  const css = getComputedStyle(word);
  const ctx = document.createElement('canvas').getContext('2d');
  if (ctx === null) throw new Error('no canvas');
  ctx.font = `${css.fontWeight} ${css.fontSize} ${css.fontFamily}`;
  const cap = ctx.measureText('O').actualBoundingBoxAscent;
  const box = face.getBoundingClientRect();
  return { offset: box.top + box.height / 2 - (baseline - cap / 2), top: box.top, ratio: box.height / parseFloat(css.fontSize) };
}

/** CHECK the bar's lockup: a 32 px character left of 20 px type, its centre on the capitals' midline. */
export const Bar: Story = {
  play: async ({ canvasElement }) => {
    await document.fonts.ready;
    const lockup = canvasElement.querySelector<HTMLElement>('[data-lockup]');
    if (lockup === null) throw new Error('story did not render');
    const { offset, top, ratio } = capOffset(lockup);
    await expect(ratio).toBe(1.6);
    await expect(Math.abs(offset)).toBeLessThan(1);
    await expect(top).toBe(Math.round(top));
  },
};

/** CHECK the sign-in screen's lockup: 40 px type from 384 px wide, typed once, the cursor blinking after. Narrow the
 *  canvas below 384: it steps down to 20 px and stays on one line. */
export const Title: Story = {
  args: { size: 'title', typed: true },
};

/** CHECK the splash's lockup: 80 px type from 720 px wide. */
export const Hero: Story = {
  args: { size: 'hero', typed: true },
};
