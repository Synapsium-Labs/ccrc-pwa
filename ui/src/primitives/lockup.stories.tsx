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
 *  in the word, the cap height of a flat capital (H, not the overshooting O) from the word's own font. A canvas answers
 *  glyph bounds in whole pixels at a small size, so the cap is measured at 1000 px and scaled to the word's size. */
function capOffset(lockup: HTMLElement): { offset: number; top: number; ratio: number; size: number } {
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
  const size = parseFloat(css.fontSize);
  ctx.font = `${css.fontWeight} 1000px ${css.fontFamily}`;
  const cap = (ctx.measureText('H').actualBoundingBoxAscent / 1000) * size;
  const box = face.getBoundingClientRect();
  return { offset: box.top + box.height / 2 - (baseline - cap / 2), top: box.top, ratio: box.height / size, size };
}

/** The design's rule at every size (§2.2, review 4400 F5): the type size the lockup sets at this width, the character
 *  1.6 times it on a whole pixel, and its centre on the whole pixel nearest the capitals' midline, so never more than
 *  half a pixel from it. The runner's page is wider than 720 px, so Title draws 40 px type and Hero 80 px. */
async function measure(canvasElement: HTMLElement, size: number): Promise<void> {
  await document.fonts.ready;
  const lockup = canvasElement.querySelector<HTMLElement>('[data-lockup]');
  if (lockup === null) throw new Error('story did not render');
  const m = capOffset(lockup);
  await expect(m.size).toBe(size);
  await expect(m.ratio).toBe(1.6);
  await expect(Math.abs(m.offset)).toBeLessThanOrEqual(0.5);
  await expect(m.top).toBe(Math.round(m.top));
}

/** CHECK the bar's lockup: a 32 px character left of 20 px type, its centre on the capitals' midline. */
export const Bar: Story = {
  play: async ({ canvasElement }) => { await measure(canvasElement, 20); },
};

/** CHECK the sign-in screen's lockup: 40 px type from 384 px wide, typed once, the cursor blinking after. Narrow the
 *  canvas below 384: it steps down to 20 px and stays on one line. */
export const Title: Story = {
  args: { size: 'title', typed: true },
  play: async ({ canvasElement }) => { await measure(canvasElement, 40); },
};

/** CHECK the splash's lockup: 80 px type from 720 px wide, the character lifted 1 px onto the midline's whole pixel. */
export const Hero: Story = {
  args: { size: 'hero', typed: true },
  play: async ({ canvasElement }) => { await measure(canvasElement, 80); },
};
