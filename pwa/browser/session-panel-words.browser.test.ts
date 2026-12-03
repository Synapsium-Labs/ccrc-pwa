// Session helpers H3 (D-8875; spec 2026-11-19-session-helpers-design §4.4 and §4.5): the whole session panel in a real
// Chrome over the production build, at each width of the plan's acceptance matrix (360, 390, 1280, 1600 for the rail and
// 1920), in both skins, dark and light. The session runs two subagents, the broker holds three recorded entries and two
// worktrees for it (one whose presence on disk was not measured), and its Helpers section draws a row of every state with a
// stale roster. With every door of the panel open (the overview card, which holds the details row and its worktrees since
// wave D, by the door its width has; the Helpers head under the transcript; the finished fold):
//   - the panel says no condition word of the broker, none of their sentences and no bare `unmeasured`, in its text, its
//     titles or its accessible names, and draws no subagent or delegated toggle and no recorded entry;
//   - (wave D: the session header is one line, so the details door of the earlier cases is gone: the worktrees are read in the
//     overview card, a modal sheet below 900, a float at 1280, a column from 1440;)
//   - the Helpers section is drawn once (the strip under the transcript below the desk, or the overview card's section at a
//     desk, in both skins: session overview card wave B, where the inspector rail held it at 1600 and up in Refined),
//     and so is the worktrees section, whose rows each start their path on the screen;
//   - nothing scrolls the page sideways, no page error is thrown, and on a touch screen the Helpers
//     head takes the tap floor;
//   - session helpers HF2 (D-8877, review 3123 F3 and F6): below the desk a worktree's path takes its row's full width on a
//     line of its own, at a desk it shares its row's line (review 3184 F2), and at every width it breaks only after a `/`
//     unless a segment is wider than its line; and a raw worktree's `inferred` and `Bash call …` chips sit side by side; and
//     the composer lies inside the session's pane and the window (F5, F7), the Helpers strip giving way, never past its
//     head (the key-hint row it once measured beside the composer is gone since desktop polish wave 205, below).
//   - desktop polish wave 205: at a desk with a fine pointer, in each skin and theme, the composer draws no key-hint strip
//     and ends at its field (no row and no height left under it), and the keys' one spoken sentence is still there.
// With `CCRC_SHOTS=<dir>` it saves one picture per view, before its assertions, so the same file run over `origin/main`
// gives the matrix's "before" column.
//
// Run: `( cd pwa && CCRC_CHROME=<a Chrome or Chromium binary> ./node_modules/.bin/vitest run --config vitest.browser.config.ts
// --maxWorkers=2 browser/session-panel-words.browser.test.ts )`.
import { appendFileSync } from 'node:fs';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { chromium, type Browser } from 'playwright-core';
import { INSTRUMENT, PHOSPHOR, REFINED } from '@ccrc/ui';
import { resolveChrome } from './harness';
import { backlogFrame, longTranscript, openApp, serveDist, sharedDist, type AppFixture, type DistServer } from './app';
import { fleetSession } from '../test/fleetFixture';
import { activity, frame, lease } from '../test/delegationFixture';
import { PANEL_BANNED } from '../test/panelCensus';
import type { AgentHelperView, WorkflowView } from '../../shared/workflows';

const NOW = Date.now();
const ID = 'lane-a-project-a-amber-reach';
const SESSION = fleetSession({
  id: ID, wrapper: 'lane-a', home: 'lane-a', project: 'project-a', workdir: '/w/project-a/amber-reach',
  workspace: 'amber-reach', name: 'amber-reach', status: 'busy', bucket: 'working', model: 'model-x', effort: 'high',
  tasks: { done: 2, total: 5, running: 1, active: null },
  subagents: [{ name: 'code-reviewer', startedAt: NOW - 60_000 }, { name: 'explorer', startedAt: NOW - 30_000 }],
});
const EVENTS = longTranscript(30);
const LAST_TEXT = (EVENTS.at(-1) as { text: string }).text;
const agent = (id: string, o: Partial<AgentHelperView> = {}): AgentHelperView => ({
  id, description: `Measure the ${id} sources`, agentType: 'general-purpose', model: 'Sonnet', effort: 'high', state: 'running',
  startedAt: NOW - 725_000, endedAt: null, lastActivityAt: NOW - 20_000, tokens: 41_000, summary: null, hasReport: false, ...o,
});
const workflow: WorkflowView = {
  id: 'wf_00000000-aaa', name: 'review-panel', state: 'running', done: 7, failed: 0, total: 12, phase: 'Verify', phases: ['Build', 'Verify'],
  startedAt: NOW - 362_000, endedAt: null, tokens: 2_500_000, tokensUnmeasured: 0, agents: [], agentsOmitted: 0, lastActivityAt: NOW - 4_000,
};
const AGENTS: AgentHelperView[] = [
  agent('server'), agent('hook', { state: 'unlisted' }), agent('fleet', { state: 'unmeasured' }),
  agent('panel', { state: 'done', endedAt: NOW - 148_000, startedAt: NOW - 400_000, summary: 'header facts only', hasReport: true }),
  agent('mockup', { state: 'failed', endedAt: NOW - 137_000, startedAt: NOW - 200_000, summary: 'headless browser not found' }),
];
const LEASES = [
  lease({ leaseId: 'p-l1', parentId: ID, project: 'project-a', adminRecord: 'agent-p1', liveness: 'live',
    canonicalPath: '/w/project-a/.claude/worktrees/agent-p1', disposition: 'retained', expiresAt: null }),
  // A long path in one unbroken run: it must wrap inside the row, never size the header past the screen.
  lease({ leaseId: 'p-l2', parentId: ID, project: 'project-a', adminRecord: 'agent-p2', liveness: 'stale', workspace: 'unmeasured',
    sourceKind: 'raw', canonicalPath: '/w/project-a/.claude/worktrees/agent-a1b2c3d4e5f6-a-very-long-worktree-name',
    disposition: 'ephemeral', expiresAt: null }),
];
const FIXTURE: AppFixture = {
  api: {
    '/api/accounts': {
      accounts: [{
        wrapper: 'lane-a', five: 40, seven: 50, ts: Math.floor(NOW / 1000), fiveResetAt: null, sevenResetAt: null,
        fiveRolledOver: false, sevenRolledOver: false, disabled: false, authDead: false,
      }],
      projected: null,
      roster: [{ id: 'lane-a', label: 'lane-a', hue: 'cyan', pool: null, homeAble: true, hidden: false }],
    },
    '/api/projects': { roots: ['/w'], projects: [{ name: 'project-a', workdir: '/w/project-a' }] },
    '/api/runs': [], '/api/claims': [],
  },
  fleetFrames: [
    { type: 'fleet', sessions: [SESSION] },
    { type: 'delegation', delegation: frame({ activities: [
      activity({ activityId: 'e1', parentId: ID, displayName: 'reconcile every reader of the projection frame' }),
      activity({ activityId: 'e2', parentId: ID, displayName: 'read the plan', liveness: 'stale' }),
      activity({ activityId: 'e3', parentId: ID, displayName: null, liveness: 'unmeasured' }),
    ], leases: LEASES }) },
  ],
  socketFrames: {
    [`/ws/session/${ID}`]: [backlogFrame(EVENTS), {
      type: 'workflows', workflows: [workflow], agents: AGENTS, agentsUnmeasured: { why: 'stale', hookAgeMs: 41 * 60_000 },
    }],
  },
};

let dist: string | undefined;
let server: DistServer | undefined;
let browser: Browser | undefined;

beforeAll(async () => {
  const executablePath = resolveChrome(); // throws on a box with no Chrome: red, never skipped
  dist = sharedDist();
  server = await serveDist(dist);
  browser = await chromium.launch({ executablePath, headless: true });
}, 180_000);

afterAll(async () => {
  await browser?.close();
  await server?.close();
});

const SKINS = [REFINED, INSTRUMENT] as const;
const THEMES = [PHOSPHOR, 'light'] as const;
const WIDTHS = [360, 390, 1280, 1600, 1920] as const;

describe.each(SKINS)('the whole session panel in %s (H3)', (skin) => {
  for (const theme of THEMES) {
    for (const width of WIDTHS) {
      it(`${theme} at ${width}: no condition word or unmeasured, each section once, no sideways scroll`, async () => {
        const { ctx, page, errors } = await openApp(browser!, { skin, theme, width }, FIXTURE);
        try {
          await page.goto(`${server!.origin}/s/${ID}`);
          await page.waitForFunction((text) => document.body.textContent?.includes(text) === true, LAST_TEXT, { timeout: 20_000 });
          // Every door of the panel open includes the Overview button where the overview card floats, closed on arrival
          // (session overview card wave B: at a desk the card holds the Helpers section, and a 1280 window's pane floats it).
          await page.waitForFunction(() => document.querySelector('.session-pane[data-overview]') !== null, null, { timeout: 20_000 });
          if (await page.locator('.session-pane[data-overview="float"]').count() > 0) {
            await page.locator('.chat-head [data-command="toggle-overview"]').click();
          }
          // At a desk the card's Helpers section starts folded (desktop polish wave 221): it opens from its heading.
          if (width >= 900) {
            const cardFold = page.locator('#overview [data-section="helpers"] .insp-fold[aria-expanded="false"]');
            await cardFold.waitFor({ timeout: 20_000 });
            await cardFold.click();
          }
          await page.waitForFunction(() => document.querySelector('[data-helper-row]') !== null || document.querySelector('.helpers-strip') !== null, null, { timeout: 20_000 });
          // Wave D: the details row (the worktrees) lives in the card's Session section at every width, so there is no details
          // door to click. Below a desk the card is a modal sheet: the strips' doors are opened first, then the foot handle's tap.
          const head = page.locator('.chat-strips .helpers-strip button[aria-expanded="false"]').first();
          if (await head.count() > 0) await head.click();
          const fold = page.locator('.helpers-fold-toggle[aria-expanded="false"]').first();
          if (await fold.count() > 0) await fold.click();
          if (width < 900) {
            await page.locator('.chat .overview-handle').tap();
            await page.waitForSelector('[role="dialog"][data-state="open"]:has(#overview)', { timeout: 20_000 });
          }
          await page.waitForSelector('.sess-worktrees .proj-work >> nth=1', { state: 'attached', timeout: 20_000 });
          await page.evaluate(async () => { await document.fonts.ready; });
          await page.waitForTimeout(400);
          const shots = process.env['CCRC_SHOTS'];
          if (shots !== undefined && shots !== '') await page.screenshot({ path: `${shots}/panel-${skin}-${theme}-${width}.png` });

          const read = await page.evaluate(() => {
            const texts = [document.body.innerText];
            for (const el of document.querySelectorAll('*')) {
              for (const a of ['title', 'aria-label', 'aria-description']) { const v = el.getAttribute(a); if (v !== null && v !== '') texts.push(v); }
            }
            const box = (sel: string): number => {
              const el = document.querySelector<HTMLElement>(sel);
              return el === null ? 0 : el.getBoundingClientRect().height;
            };
            // The window a row must start in: the card's sheet below a desk, else the card's column or float (wave D).
            const clipOf = (el: Element): DOMRect => (el.closest('[role="dialog"]') ?? el.closest('#overview') ?? document.documentElement).getBoundingClientRect();
            return {
              texts,
              sideScroll: document.documentElement.scrollWidth - document.documentElement.clientWidth,
              toggles: document.querySelectorAll('.sess-subagents, .sess-entries, .sess-subagent-list').length,
              helpers: document.querySelectorAll('.chat-strips .helpers-strip').length + document.querySelectorAll('[data-section="helpers"]').length,
              worktrees: document.querySelectorAll('.sess-worktrees').length,
              paths: [...document.querySelectorAll<HTMLElement>('.sess-worktrees .proj-work-name-text')].map((p) => {
                const r = p.getBoundingClientRect();
                const c = clipOf(p);
                // On the screen where it starts, and drawn whole: no part of it cut away.
                return r.width > 0 && r.left >= c.left - 0.5 && r.left < c.right && p.scrollWidth <= p.clientWidth + 1;
              }),
              coarse: matchMedia('(pointer: coarse)').matches,
              helpersHead: box('.chat-strips .helpers-strip > * > button[aria-expanded]') || box('.chat-strips .helpers-strip button[aria-expanded]'),
              // A drawn line 2 only: the overview card's (desktop polish wave 221) is visually hidden (`sr-only`), read and not
              // drawn, its row one line with the whole text in its title.
              line2Overflow: [...document.querySelectorAll('.helper-line2:not(.sr-only)')].filter((l) => l.scrollWidth > l.clientWidth + 1).length,
              // HF2 (review 3123 F5 and F7): with every door open the composer still lies inside the session's pane and the
              // window: the strips give way before it does. The key-hint row this once measured beside the composer went in
              // desktop polish wave 205, so the composer's own box, whose foot is now its field's, is the whole subject.
              composerIn: (() => {
                const chat = document.querySelector('.chat')!.getBoundingClientRect();
                const bottom = document.querySelector('.composer')!.getBoundingClientRect().bottom;
                return { inPane: bottom <= chat.bottom + 0.5, inWindow: bottom <= window.innerHeight + 0.5, over: Math.round(bottom - Math.min(chat.bottom, window.innerHeight)) };
              })(),
              helpersHeadShown: (() => {
                const head = document.querySelector('.chat-strips .helpers-strip button[aria-expanded]');
                const strip = document.querySelector('.chat-strips .helpers-strip');
                if (head === null || strip === null) return true; // in the rail, not the strips
                return strip.getBoundingClientRect().bottom >= head.getBoundingClientRect().bottom - 0.5;
              })(),
              // HF2 (review 3123 F3): below the desk a path takes its row's full width, on a line of its own; and it breaks only
              // after a `/`, unless the segment it breaks in is wider than its line.
              pathLayout: [...document.querySelectorAll<HTMLElement>('.sess-worktrees .proj-work-name')].map((part) => {
                const text = part.querySelector<HTMLElement>('.proj-work-name-text')!;
                const parts = part.closest('.proj-work-parts')!.getBoundingClientRect();
                const r = part.getBoundingClientRect();
                const siblings = [...part.parentElement!.children].filter((c) => c !== part).map((c) => c.getBoundingClientRect());
                const ownLine = siblings.every((b) => b.bottom <= r.top + 1 || b.top >= r.bottom - 1);
                // After the row's short words: every other part of the row's words ends above it.
                const last = siblings.every((b) => b.bottom <= r.top + 1);
                const full = r.width >= parts.width - 1;
                // Each character's line, from its box; a line starts where a character's top moves down.
                const chars: Array<{ c: string; top: number; at: number }> = [];
                const str = text.textContent ?? '';
                let offset = 0;
                const walker = document.createTreeWalker(text, NodeFilter.SHOW_TEXT);
                for (let n = walker.nextNode(); n !== null; n = walker.nextNode()) {
                  const t = n.textContent ?? '';
                  for (let i = 0; i < t.length; i++) {
                    const range = document.createRange();
                    range.setStart(n, i); range.setEnd(n, i + 1);
                    const box = range.getClientRects()[0];
                    if (box !== undefined) chars.push({ c: t[i]!, top: box.top, at: offset + i });
                  }
                  offset += t.length;
                }
                const probe = document.createElement('span');
                probe.style.cssText = 'position:absolute;visibility:hidden;white-space:nowrap';
                text.appendChild(probe);
                const segWidth = (at: number): number => {
                  const start = str.lastIndexOf('/', at - 1) + 1;
                  const end = str.indexOf('/', at);
                  probe.textContent = str.slice(start, end === -1 ? str.length : end + 1);
                  return probe.getBoundingClientRect().width;
                };
                const badBreaks: string[] = [];
                for (let i = 1; i < chars.length; i++) {
                  if (chars[i]!.top - chars[i - 1]!.top < 2) continue;
                  const at = chars[i]!.at;
                  if (str[at - 1] !== '/' && segWidth(at) <= text.clientWidth + 1) badBreaks.push(`${str.slice(0, at)} | ${str.slice(at)}`);
                }
                probe.remove();
                // A positive control: every character of the path was read, so a check of its breaks cannot pass on nothing.
                return { ownLine, full, last, badBreaks, read: chars.length === str.length && str.length > 0 };
              }),
              // HF2 (review 3123 F6; D-6999): a raw worktree's two chips, `inferred` and its `Bash call …`, sit side by side.
              chipPairs: [...document.querySelectorAll('.sess-worktrees .proj-work')].flatMap((row) => {
                const chips = [...row.querySelectorAll<HTMLElement>('.proj-work-chip')];
                const inferred = chips.find((c) => c.textContent === 'inferred');
                const call = chips.find((c) => (c.textContent ?? '').startsWith('Bash call'));
                if (inferred === undefined || call === undefined) return [];
                const a = inferred.getBoundingClientRect();
                const b = call.getBoundingClientRect();
                return [Math.abs(a.top - b.top) < 2 && b.left >= a.right - 1];
              }),
            };
          });
          // HF2's record (review 3123 F5 and F7), measured and written down, never asserted here: where the composer and the
          // details end against the viewport and the status bar, with every door open (the key-hint row went in wave 205).
          const measureTo = process.env['CCRC_MEASURE'];
          if (measureTo !== undefined && measureTo !== '') {
            const m = await page.evaluate(() => {
              const rect = (sel: string): { top: number; bottom: number } | null => {
                const el = document.querySelector(sel);
                if (el === null) return null;
                const r = el.getBoundingClientRect();
                return { top: Math.round(r.top * 10) / 10, bottom: Math.round(r.bottom * 10) / 10 };
              };
              return {
                vh: window.innerHeight, scrollH: document.documentElement.scrollHeight, head: rect('.chat-head'),
                worktrees: rect('.sess-worktrees'), strips: rect('.chat-strips'), composer: rect('.composer'),
                statusBar: rect('.ins-status'), list: rect('.chat-list'),
                pane: rect('.shell-detail'), statusRow: rect('.shell-status'), chat: rect('.chat'), body: rect('.chat-body'),
              };
            });
            appendFileSync(measureTo, `${JSON.stringify({ skin, theme, width, ...m })}\n`);
          }
          expect(read.sideScroll, 'sideways scroll').toBe(0);
          const all = read.texts.join(' \n ').toLowerCase();
          expect(PANEL_BANNED.filter((w) => all.includes(w.toLowerCase())), 'no condition word, sentence or unmeasured').toEqual([]);
          expect(all, 'no subagent or entry count or name').not.toMatch(/\b\d+ subagents?\b|\d+ delegated|⑂|reconcile every reader|read the plan|code-reviewer/);
          expect(read.toggles, 'no toggle and no entry list').toBe(0);
          expect(read.helpers, 'the Helpers section, once').toBe(1);
          expect(read.worktrees, 'the worktrees section, once').toBe(1);
          expect(read.paths, 'each worktree path starts on the screen and is drawn whole').toEqual([true, true]);
          expect(read.line2Overflow, 'no Helpers line 2 runs past its row').toBe(0);
          expect(read.composerIn, 'the composer inside the pane and the window').toMatchObject({ inPane: true, inWindow: true });
          expect(read.helpersHeadShown, 'the Helpers strip never gives way past its head').toBe(true);
          expect(read.chipPairs.length, 'the raw worktree draws both chips').toBe(1);
          expect(read.chipPairs, 'inferred and its Bash call, side by side (D-6999)').toEqual([true]);
          for (const [i, p] of read.pathLayout.entries()) {
            if (width < 900) {
              expect(p.ownLine, `path ${i}: on a line of its own`).toBe(true);
              expect(p.full, `path ${i}: the row's full width`).toBe(true);
              expect(p.last, `path ${i}: after the row's short words`).toBe(true);
            } else {
              // HF2 fix round 1 (review 3184 F2): at a desk the path stays in its row's line, beside the short words.
              expect(p.ownLine, `path ${i}: shares its row's line at a desk`).toBe(false);
            }
            expect(p.read, `path ${i}: every character measured`).toBe(true);
            expect(p.badBreaks, `path ${i}: breaks only after a "/" where it can`).toEqual([]);
          }
          if (read.coarse) {
            if (read.helpersHead > 0) expect(read.helpersHead, 'the Helpers head takes the tap floor').toBeGreaterThanOrEqual(44);
          }
          expect(errors).toEqual([]);
        } finally {
          await ctx.close();
        }
      }, 60_000);
    }
  }
});

// Desktop polish wave 205 (the operator, 2026-11-29: the key-hint strip under the message box was wasted space): at a desk
// with a fine pointer, where the strip used to draw, the composer draws none, in each skin and theme. Its last in-flow
// child is the field's bar and the composer ends at that bar plus its own bottom padding, so no empty row and no reserved
// height is left under the field; and the keys' spoken sentence is still in the composer for a screen reader. With
// `CCRC_SHOTS=<dir>` it saves the composer's foot at 1600 per skin and theme, before its assertions, so the same file run
// over `origin/main` gives the "before" picture.
describe('the composer at a desk draws no key-hint strip (desktop polish wave 205)', () => {
  for (const skin of SKINS) {
    for (const theme of THEMES) {
      it(`${skin}, ${theme} at 1600 under a fine pointer: no strip, no row under the field, the spoken sentence kept`, async () => {
        const { ctx, page, errors } = await openApp(browser!, { skin, theme, width: 1600 }, FIXTURE);
        try {
          await page.goto(`${server!.origin}/s/${ID}`);
          await page.waitForFunction((text) => document.body.textContent?.includes(text) === true, LAST_TEXT, { timeout: 20_000 });
          await page.waitForSelector('.composer .inputbar', { timeout: 20_000 });
          await page.evaluate(async () => { await document.fonts.ready; });
          await page.waitForTimeout(400);
          const shots = process.env['CCRC_SHOTS'];
          if (shots !== undefined && shots !== '') {
            const foot = await page.locator('.composer').boundingBox();
            if (foot !== null) {
              const top = Math.max(0, foot.y - 120);
              await page.screenshot({ path: `${shots}/composer-${skin}-${theme}-1600.png`, clip: { x: 0, y: top, width: 1600, height: 900 - top } });
            }
          }
          const read = await page.evaluate(() => {
            const composer = document.querySelector<HTMLElement>('.composer')!;
            const style = getComputedStyle(composer);
            const inFlow = [...composer.children].filter((c) => {
              const s = getComputedStyle(c);
              return s.display !== 'none' && s.position !== 'absolute' && s.position !== 'fixed';
            });
            const last = inFlow.at(-1) ?? null;
            const box = composer.getBoundingClientRect();
            const foot = box.bottom - parseFloat(style.paddingBottom) - parseFloat(style.borderBottomWidth);
            return {
              fine: matchMedia('(pointer: fine)').matches,
              strip: document.querySelectorAll('.composer-hints').length,
              caps: composer.querySelectorAll('kbd').length,
              lastIsField: last?.classList.contains('inputbar') === true,
              gap: last === null ? null : Math.round((foot - last.getBoundingClientRect().bottom) * 10) / 10,
              // Fix round 1 (review A10): the gap above is measured inside the padding, so a strip's height kept as extra
              // bottom padding would pass it. The whole height under the field is pinned too: the composer's own bottom
              // padding (`--sp-3` plus `--safe-bottom`, which is 0 at a desk), and nothing else.
              padBottom: parseFloat(style.paddingBottom),
              sp3: parseFloat(style.getPropertyValue('--sp-3')),
              underField: last === null ? null : Math.round((box.bottom - last.getBoundingClientRect().bottom) * 10) / 10,
              spoken: [...composer.querySelectorAll('.sr-only')].map((p) => p.textContent ?? ''),
            };
          });
          expect(read.fine, 'a fine pointer, where the strip used to draw').toBe(true);
          expect(read.strip, 'no key-hint strip').toBe(0);
          expect(read.caps, 'no key cap drawn in the composer').toBe(0);
          expect(read.lastIsField, "the field's bar is the composer's last row").toBe(true);
          expect(read.gap, 'the field measured').not.toBeNull();
          expect(Math.abs(read.gap!), 'no height left under the field').toBeLessThanOrEqual(0.5);
          expect(read.sp3, 'the spacing token read').toBeGreaterThan(0);
          expect(Math.abs(read.padBottom - read.sp3), `the composer's bottom padding (${read.padBottom}px) is --sp-3 (${read.sp3}px), no more`)
            .toBeLessThanOrEqual(0.5);
          expect(read.underField! - read.sp3, `under the field: its padding and border only (${read.underField}px)`).toBeLessThanOrEqual(1.5);
          expect(read.spoken, 'the keys still spoken to a screen reader')
            .toContain('Keys: Enter sends, Shift Enter adds a newline, Escape outside the message box stops the turn, Command K or Control K opens commands.');
          expect(errors).toEqual([]);
        } finally {
          await ctx.close();
        }
      }, 60_000);
    }
  }
});

// HF2 (D-8877; review 3123 F5): the strips give way before the composer, and the Helpers strip never past its head. On a phone
// too short for the open header, the open Helpers section and the composer together, the strip keeps its head (its floor).
// Since the overview card's wave C the strips' last row is the card's handle: the composer stays wholly in the viewport and
// the handle keeps its 44 px, reached by scrolling the strip area (the coordinator's ruling on a short phone, wave 215).
describe('a short phone with every door open (HF2)', () => {
  for (const skin of SKINS) {
    it(`${skin} at 360 x 520: the Helpers strip keeps its head`, async () => {
      const { ctx, page, errors } = await openApp(browser!, { skin, theme: PHOSPHOR, width: 360 }, FIXTURE);
      try {
        await page.setViewportSize({ width: 360, height: 520 });
        await page.goto(`${server!.origin}/s/${ID}`);
        await page.waitForFunction((text) => document.body.textContent?.includes(text) === true, LAST_TEXT, { timeout: 20_000 });
        await page.waitForFunction(() => document.querySelector('.helpers-strip') !== null, null, { timeout: 20_000 });
        // Wave D: no details door; the worktrees live in the overview card, which this case leaves closed (its sheet is modal and
        // would cover the strips measured here), so what it needs is the Helpers head and the handle.
        const head = page.locator('.chat-strips .helpers-strip button[aria-expanded="false"]').first();
        if (await head.count() > 0) await head.click();
        await page.waitForSelector('.chat-strips .overview-handle', { timeout: 20_000 });
        await page.waitForTimeout(300);
        const m = await page.evaluate(() => {
          const strip = document.querySelector('.chat-strips .helpers-strip')!.getBoundingClientRect();
          const head = document.querySelector('.chat-strips .helpers-strip button[aria-expanded]')!.getBoundingClientRect();
          return { strip: strip.height, head: head.height, shown: strip.bottom >= head.bottom - 0.5 };
        });
        expect(m.head, 'the head takes the tap floor').toBeGreaterThanOrEqual(44);
        expect(m.shown, `the strip (${m.strip} px) keeps its head (${m.head} px)`).toBe(true);
        // The overview card's handle (session overview card, wave C; the coordinator's ruling on a short phone): the strips'
        // last row, so on this screen the composer stays wholly inside the viewport, and the handle keeps its 44 px and is
        // reached by scrolling the strip area.
        const composer = await page.evaluate(() => {
          const r = document.querySelector('.composer')!.getBoundingClientRect();
          return { top: r.top, bottom: r.bottom, vh: window.innerHeight };
        });
        expect(composer.top, 'the composer\'s top is in the viewport').toBeGreaterThanOrEqual(0);
        expect(composer.bottom, 'the composer\'s foot is in the viewport').toBeLessThanOrEqual(composer.vh + 0.5);
        const handle = page.locator('.chat-strips .overview-handle');
        await handle.scrollIntoViewIfNeeded();
        const reach = await handle.evaluate((el) => {
          const r = el.getBoundingClientRect();
          const hit = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
          return { height: r.height, hit: hit !== null && el.contains(hit) };
        });
        expect(reach.height, 'the handle keeps its 44 px').toBeGreaterThanOrEqual(44 - 0.5);
        expect(reach.hit, 'the handle is reachable once the strip area is scrolled').toBe(true);
        expect(errors).toEqual([]);
      } finally {
        await ctx.close();
      }
    }, 60_000);
  }
});
