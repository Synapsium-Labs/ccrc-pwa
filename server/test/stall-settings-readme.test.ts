/**
 * STALL WATCH SETTINGS, the README's Settings paragraph (design 2026-10-05, §18 W2). The paragraph that tours
 * `/settings` names the Stall watch card in Settings' Automation section, and these rows pin what those sentences state
 * to the values the build ships: the card's title, its route, the Follow choice and the six level labels in the
 * ladder's order, the quiet time's built-in value, bounds and step, and the counts' window. A renamed level, a moved
 * bound or a new window reds here instead of leaving the README telling an old story. The labels come from L0 and the
 * numbers from L1. The only text this file copies is its anchor words: the Notifications lead (`SECOND`) and the Stall
 * watch lead (`STALL_LEAD`) are quoted from the README's own sentences, and neither carries an ordinal, because an
 * ordinal is a count no build value backs and the paragraph's sections change with the screen.
 *
 * Two rows are worth a word. The label row reads the Stall watch sentences only, and names the card's two
 * controls and the confirm button by their shipped labels (Level, Quiet time before a worker check, Set). The device
 * row alone scans the WHOLE Settings paragraph, so the Notifications sentence's "push bell" cannot go back to naming a
 * device.
 */
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { MANUAL_PATH } from './manualText.js';
import { STALL_CONFIRM_TEXT, STALL_FOLLOW_LABEL, STALL_LEVELS, STALL_LEVEL_TEXT, STALL_SECTION_TEXT } from '../../shared/api.js';
import { STALL_NOTICE_WINDOW_MS, STALL_QUIET_MAX_MS, STALL_QUIET_MIN_MS, STALL_QUIET_STEP_MS } from '../src/coord/stallsettings.js';
import { STALL_QUIET_MS } from '../src/coord/stall.js';
import { stallDurationText } from '../../shared/stall-watch.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const README = readFileSync(path.resolve(here, '..', '..', MANUAL_PATH), 'utf8');

/** The Settings paragraph, its wrapped lines joined with single spaces, from its bold lead to the blank line. */
function settingsParagraph(): string {
  const start = README.indexOf('**Settings, the update line and release pushes');
  expect(start, 'the README has no Settings paragraph').toBeGreaterThan(-1);
  const end = README.indexOf('\n\n', start);
  return README.slice(start, end === -1 ? undefined : end).replace(/\s+/g, ' ');
}

const SECOND = 'Settings then has a further section, **Notifications**';
const STALL_LEAD = `Settings' **Automation** section carries a **${STALL_SECTION_TEXT.title}** card`;

/** The Stall watch card's sentences: from its lead to the paragraph's next topic, the fleet screen's `BuildLine`. */
function stallSentences(): string {
  const p = settingsParagraph();
  const start = p.indexOf(STALL_LEAD);
  expect(start, 'the Settings paragraph names no Stall watch card').toBeGreaterThan(-1);
  const end = p.indexOf('In remote mode', start);
  expect(end, 'the Stall watch card runs to the end of the paragraph').toBeGreaterThan(start);
  return p.slice(start, end);
}

/** The device words the PWA's own P6 scan refuses, read from that scan's one `DEVICE_WORD` literal in `pwa/test/settings-screen.test.tsx`: a server test cannot import a PWA test file, so the list is derived, never spelled twice. */
const PWA_DEVICE_WORD = [...readFileSync(path.resolve(here, '..', '..', 'pwa', 'test', 'settings-screen.test.tsx'), 'utf8').matchAll(/^\s*const DEVICE_WORD = \/(.+)\/([a-z]*);$/gm)];
const deviceWord = (): RegExp => { expect(PWA_DEVICE_WORD, 'the PWA scan spells DEVICE_WORD once').toHaveLength(1); return new RegExp(PWA_DEVICE_WORD[0]![1]!, PWA_DEVICE_WORD[0]![2]); };

/** A duration the way the section writes one: L0's one formatter (`shared/stall-watch.ts`). */
const duration = stallDurationText;

describe("README's Settings paragraph names the Stall watch card (design 2026-10-05, §18 W2)", () => {
  it('names the Stall watch card, once, after the Notifications section', () => {
    const p = settingsParagraph();
    expect(p.indexOf(SECOND)).toBeGreaterThan(-1);
    expect(p.indexOf(STALL_LEAD)).toBeGreaterThan(p.indexOf(SECOND));
    expect(README.replace(/\s+/g, ' ').split(STALL_LEAD).length - 1).toBe(1);
  });

  it('names the route the card reads and writes', () => {
    expect(stallSentences()).toContain('`/api/coord/stall-watch`');
  });

  it("names the Follow choice and the six levels by their shipped labels, in the ladder's order", () => {
    const s = stallSentences();
    expect(s).toContain(`\`${STALL_FOLLOW_LABEL}\``);
    expect(STALL_LEVELS).toHaveLength(6);
    expect(s).toContain(STALL_LEVELS.map((l) => `\`${STALL_LEVEL_TEXT[l].label}\``).join(', '));
  });

  it("states the quiet time's built-in value, bounds and step, and the counts' window, as the build ships them", () => {
    const s = stallSentences();
    expect(s).toContain(`built-in ${duration(STALL_QUIET_MS)}`);
    expect(s).toContain(`${duration(STALL_QUIET_MIN_MS)} to ${duration(STALL_QUIET_MAX_MS)} in ${duration(STALL_QUIET_STEP_MS)} steps`);
    expect(s).toContain(`last ${duration(STALL_NOTICE_WINDOW_MS)}`);
  });

  it("names the card's two controls and the confirm button by their shipped labels", () => {
    const s = stallSentences();
    expect(s, 'the level control label').toContain(`**${STALL_SECTION_TEXT.level}**`);
    expect(s, 'the quiet time control label').toContain(`**${STALL_SECTION_TEXT.quiet}**`);
    expect(s, 'the confirm sheet button label').toContain(`**${STALL_CONFIRM_TEXT.confirm}**`);
  });

  it('the Settings paragraph names no device, as the card itself names none (§2, 2026-10-05)', () => {
    expect(deviceWord().test('shown on a phone'), 'CONTROL: the derived list sees a device').toBe(true);
    expect(settingsParagraph()).not.toMatch(deviceWord());
  });
});
