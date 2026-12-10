// Overlord wave 355 (the operator's request: "add Generation to the side panel for the session where generation is a property -
// we can add it next to the renew button perhaps", and how close it is to its renewal). The PWA half: the field's one reader,
// the words, and the overview card's Overview section. Red first: on main a row carries no generation and nothing draws one.
import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, render, within } from '@testing-library/react';
import type { FleetSession } from '../../shared/api';
import { sessionGenerationOf, type SessionGeneration } from '../../shared/sessionGeneration';
import { fleetSession } from './fleetFixture';
import { OverviewDoorsSection } from '../src/inspector/OverviewDoorsSection';
import { GENERATION_UNREAD_TEXT, generationLine, generationLineOf } from '../src/session/generationWords';
import { sessionHeaderView } from '../src/session/sessionHeaderView';

afterEach(cleanup);

const NOW = 1_800_000_000_000;
const row = (role: 'coordinator' | 'child', generation?: unknown): FleetSession => fleetSession({
  id: 'lane-a-project-a-ws-a', wrapper: 'lane-a', home: 'lane-a', project: 'project-a', workspace: 'ws-a', name: 'ws-a', role,
  status: 'idle', bucket: 'idle', ...(generation === undefined ? {} : { generation: generation as SessionGeneration }),
});
const live = (o: Record<string, unknown> = {}): SessionGeneration => ({ kind: 'live', term: 1, n: 70, due: { kind: 'none' }, ...o } as SessionGeneration);

const panel = (session: FleetSession): HTMLElement => {
  const view = sessionHeaderView({ session, status: 'idle', statusUpdatedAt: null, facts: null, now: NOW, finePointer: true });
  return render(<OverviewDoorsSection view={view} />).container;
};
const word = (c: HTMLElement): HTMLElement | null => c.querySelector<HTMLElement>('[data-generation]');
const renewButton = (c: HTMLElement): HTMLElement | null => c.querySelector<HTMLElement>('button[data-command="session-renew"]');

describe('sessionGenerationOf: the field\'s one reader', () => {
  it('an absent key, none, unmeasured, live and renewing each map to their own view', () => {
    expect(sessionGenerationOf({})).toEqual({ kind: 'unknown' });
    expect(sessionGenerationOf({ generation: { kind: 'none' } })).toEqual({ kind: 'none' });
    expect(sessionGenerationOf({ generation: { kind: 'unmeasured', what: 'the generations' } }))
      .toEqual({ kind: 'unmeasured', what: 'the generations' });
    expect(sessionGenerationOf({ generation: { kind: 'live', term: 1, n: 70 } }))
      .toEqual({ kind: 'live', term: 1, n: 70, phase: null, due: null, headroom: null });
    expect(sessionGenerationOf({ generation: { kind: 'live', term: 2, n: 4, phase: 'renewing' } }))
      .toEqual({ kind: 'live', term: 2, n: 4, phase: 'renewing', due: null, headroom: null });
  });

  it('unmeasured is never folded into none, and a value this build cannot read is unknown, never a guess', () => {
    expect(sessionGenerationOf({ generation: { kind: 'unmeasured', what: 'x' } }).kind).toBe('unmeasured');
    for (const bad of [{ kind: 'live', term: -1, n: 1 }, { kind: 'live', term: 1, n: 0 }, { kind: 'live', term: 1, n: 1, phase: 'later' },
      { kind: 'unmeasured' }, 'live', null]) {
      expect(sessionGenerationOf({ generation: bad }), JSON.stringify(bad)).toEqual({ kind: 'unknown' });
    }
  });

  it('term 0 (a first designation not yet live) is a live generation, read as such; the words show no term (review 5490 F5)', () => {
    expect(sessionGenerationOf({ generation: { kind: 'live', term: 0, n: 1 } }))
      .toEqual({ kind: 'live', term: 0, n: 1, phase: null, due: null, headroom: null });
    expect(generationLine(sessionGenerationOf({ generation: live({ term: 0, n: 1 }) }))?.text).toBe('Generation 1');
  });
});

describe('generationLine: the words', () => {
  it('the number, the term only above 1, and a renewing or stopped walk said', () => {
    expect(generationLineOf(row('coordinator', live()))).toEqual({ text: 'Generation 70', title: null, spoken: 'Generation 70.' });
    expect(generationLineOf(row('coordinator', live({ term: 2, n: 4 })))?.text).toBe('Term 2 · generation 4');
    expect(generationLineOf(row('coordinator', live({ phase: 'renewing' })))?.text).toBe('Generation 70 · renewing');
    expect(generationLineOf(row('coordinator', live({ phase: 'degraded' })))?.text).toBe('Generation 70 · renewal stopped');
  });

  it('none and an older server say nothing; unmeasured is a dash with its reason in the title', () => {
    expect(generationLineOf(row('coordinator', { kind: 'none' }))).toBeNull();
    expect(generationLineOf(row('coordinator'))).toBeNull();
    expect(generationLineOf(null)).toBeNull();
    expect(generationLineOf(row('coordinator', { kind: 'unmeasured', what: 'the designation' })))
      .toMatchObject({ text: GENERATION_UNREAD_TEXT, title: 'The generation could not be read: the designation.' });
  });

  it('the gauge: the nearest row to renewal, named in its trigger\'s own words; renewal due with the trigger\'s words', () => {
    const gauge = generationLine(sessionGenerationOf({ generation: live({ headroom: { kind: 'measured', fraction: 0.629, row: 'hard-cap' } }) }));
    expect(gauge).toEqual({ text: 'Generation 70 · 62% to renewal', title: '62% to renewal (context at the hard cap).',
      // Spoken once: the percent is not said twice (wave 357, fix E, F3).
      spoken: 'Generation 70 · 62% to renewal (context at the hard cap).' });
    expect(generationLine(sessionGenerationOf({ generation: live({ headroom: { kind: 'measured', fraction: 0.5, row: 'turns' } }) }))?.title)
      .toBe('50% to renewal (more than 40 operator messages and answered holds).');
    const due = generationLine(sessionGenerationOf({ generation: live({ due: { kind: 'due', why: 'two-compactions', cls: 'soft' },
      headroom: { kind: 'measured', fraction: 1, row: 'two-compactions' } }) }));
    expect(due).toMatchObject({ text: 'Generation 70 · renewal due', title: 'Renewal due: two compactions in one generation.' });
    for (const headroom of [{ kind: 'none' }, { kind: 'unmeasured', why: 'context: usage stale' }]) {
      expect(generationLine(sessionGenerationOf({ generation: live({ headroom }) }))?.text).toBe('Generation 70');
    }
    // A due that cannot be read shows no gauge either: the missing due could be the answer.
    expect(generationLine(sessionGenerationOf({ generation: live({ due: { kind: 'unmeasured' },
      headroom: { kind: 'measured', fraction: 0.5, row: 'hard-cap' } }) }))?.text).toBe('Generation 70');
  });

  it('the percent: 0.58 reads 58% despite float error (F6), and a fraction past 1 with no due reads 100%, never more (F10)', () => {
    const pct = (fraction: number) => generationLine(sessionGenerationOf({ generation: live({ headroom: { kind: 'measured', fraction, row: 'hard-cap' } }) }))?.text;
    expect(pct(145_000 / 250_000)).toBe('Generation 70 · 58% to renewal');
    expect(pct(0.58)).toBe('Generation 70 · 58% to renewal');
    expect(pct(1.02)).toBe('Generation 70 · 100% to renewal');
  });

  it('a due whose trigger this build does not know says renewal due with no title (F10)', () => {
    expect(generationLine(sessionGenerationOf({ generation: live({ due: { kind: 'due', why: 'later-trigger', cls: 'hard' } }) })))
      .toEqual({ text: 'Generation 70 · renewal due', title: null, spoken: 'Generation 70 · renewal due.' });
  });

  it('a phase speaks before a due, with the phase\'s own title (F9)', () => {
    expect(generationLine(sessionGenerationOf({ generation: live({ phase: 'renewing', due: { kind: 'due', why: 'hard-cap', cls: 'hard' },
      headroom: { kind: 'measured', fraction: 1, row: 'hard-cap' } }) })))
      .toMatchObject({ text: 'Generation 70 · renewing', title: 'A renewal is in flight: the session is handing over to a fresh conversation.' });
    expect(generationLine(sessionGenerationOf({ generation: live({ phase: 'degraded', due: { kind: 'due', why: 'hard-cap', cls: 'hard' } }) })))
      .toMatchObject({ text: 'Generation 70 · renewal stopped', title: 'The renewal stopped and waits on you: an item says why.' });
  });
});

describe('the Overview section draws the generation (wave 355)', () => {
  it('on the Renew now row, after its label, in the switch\'s muted word style', () => {
    const c = panel(row('coordinator', live()));
    const button = renewButton(c)!;
    expect(button).not.toBeNull();
    const w = word(c)!;
    expect(button.contains(w)).toBe(true);
    expect(w.className).toBe('insp-switch-word');
    expect(w.textContent).toBe('Generation 70');
    expect(button.querySelector('.insp-row-label')!.nextElementSibling).toBe(w);
  });

  it('term 2 shows the term; renewing says so', () => {
    expect(word(panel(row('coordinator', live({ term: 2, n: 4 }))))!.textContent).toBe('Term 2 · generation 4');
    cleanup();
    expect(word(panel(row('coordinator', live({ phase: 'renewing' }))))!.textContent).toBe('Generation 70 · renewing');
  });

  it('a session with a generation and no Renew now row: a read-only line in its place, no button', () => {
    const c = panel(row('child', live({ n: 5 })));
    expect(renewButton(c)).toBeNull();
    const w = word(c)!;
    expect(w.textContent).toBe('Generation 5');
    expect(w.closest('button, a, [role="switch"]')).toBeNull();
    const li = w.closest('li')!;
    expect(li.previousElementSibling?.querySelector('[data-command="session-swap"]')).not.toBeNull();
    // Wave 357, fix E (F4): the line's spoken words, which nothing points at by id, so it carries none.
    const spoken = li.querySelector<HTMLElement>('[data-generation-spoken]')!;
    expect(spoken.textContent).toBe('Generation 5.');
    expect(spoken.className).toBe('sr-only');
    expect(spoken.hasAttribute('id')).toBe(false);
  });

  it('under a substrate fault Renew now is disabled, and its reason reaches a screen reader beside the generation (wave 357, F3)', () => {
    const faulted = { ...row('coordinator', live({ headroom: { kind: 'measured', fraction: 0.62, row: 'hard-cap' } })),
      substrate: { at: NOW - 60_000, text: 'tmux socket gone' } } as FleetSession;
    const c = panel(faulted);
    const button = renewButton(c)! as HTMLButtonElement;
    expect(button.disabled).toBe(true);
    const reason = button.title;
    expect(reason).toContain('tmux socket gone');
    const ids = (button.getAttribute('aria-describedby') ?? '').split(' ').filter((s) => s !== '');
    expect(ids).toHaveLength(2);
    const texts = ids.map((id) => c.querySelector<HTMLElement>(`#${CSS.escape(id)}`)!.textContent);
    expect(texts).toEqual(['Generation 70 · 62% to renewal (context at the hard cap).', reason]);
    expect(within(c).getByRole('button', { name: 'Renew now', description: texts.join(' ') })).toBe(button);
    cleanup();
    // A faulted row with no generation: the reason alone describes it.
    const bare = panel({ ...row('coordinator', { kind: 'none' }), substrate: { at: NOW - 60_000, text: 'tmux socket gone' } } as FleetSession);
    const b = renewButton(bare)!;
    expect(within(bare).getByRole('button', { name: 'Renew now', description: b.title })).toBe(b);
  });

  it('none, and an older server, draw nothing', () => {
    expect(word(panel(row('coordinator', { kind: 'none' })))).toBeNull();
    cleanup();
    expect(word(panel(row('child')))).toBeNull();
  });

  it('unmeasured is a dash with its reason in the title', () => {
    const w = word(panel(row('coordinator', { kind: 'unmeasured', what: 'the generations' })))!;
    expect(w.textContent).toBe(GENERATION_UNREAD_TEXT);
    expect(w.title).toBe('The generation could not be read: the generations.');
  });

  it('the gauge and a due renewal ride the same word', () => {
    expect(word(panel(row('coordinator', live({ headroom: { kind: 'measured', fraction: 0.62, row: 'hard-cap' } }))))!.textContent)
      .toBe('Generation 70 · 62% to renewal');
    cleanup();
    expect(word(panel(row('coordinator', live({ due: { kind: 'due', why: 'hard-cap', cls: 'hard' } }))))!.title)
      .toBe('Renewal due: context at the hard cap.');
  });

  it('Renew now keeps its accessible name; the generation, the gauge and the title\'s reason describe it, visually hidden', () => {
    const c = panel(row('coordinator', live({ headroom: { kind: 'measured', fraction: 0.62, row: 'hard-cap' } })));
    const button = renewButton(c)!;
    expect(word(c)!.getAttribute('aria-hidden')).toBe('true');
    const described = c.querySelector<HTMLElement>(`#${CSS.escape(button.getAttribute('aria-describedby') ?? '')}`)!;
    expect(described.className).toBe('sr-only');
    expect(described.textContent).toBe('Generation 70 · 62% to renewal (context at the hard cap).');
    expect(within(c).getByRole('button', { name: 'Renew now' })).toBe(button);
    expect(within(c).getByRole('button', { name: 'Renew now', description: described.textContent! })).toBe(button);
    cleanup();
    // No generation: no description, and nothing hidden is drawn.
    const none = panel(row('coordinator', { kind: 'none' }));
    expect(renewButton(none)!.hasAttribute('aria-describedby')).toBe(false);
    expect(none.querySelector('[data-generation-spoken]')).toBeNull();
  });
});
