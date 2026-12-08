// Overlord wave 355 (the operator's request: "add Generation to the side panel for the session where generation is a property -
// we can add it next to the renew button perhaps", and how close it is to its renewal). The PWA half: the field's one reader,
// the words, and the overview card's Overview section. Red first: on main a row carries no generation and nothing draws one.
import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, render } from '@testing-library/react';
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
    for (const bad of [{ kind: 'live', term: 0, n: 1 }, { kind: 'live', term: 1, n: 1, phase: 'later' }, { kind: 'unmeasured' }, 'live', null]) {
      expect(sessionGenerationOf({ generation: bad }), JSON.stringify(bad)).toEqual({ kind: 'unknown' });
    }
  });
});

describe('generationLine: the words', () => {
  it('the number, the term only above 1, and a renewing or stopped walk said', () => {
    expect(generationLineOf(row('coordinator', live()))).toEqual({ text: 'Generation 70', title: null });
    expect(generationLineOf(row('coordinator', live({ term: 2, n: 4 })))?.text).toBe('Term 2 · generation 4');
    expect(generationLineOf(row('coordinator', live({ phase: 'renewing' })))?.text).toBe('Generation 70 · renewing');
    expect(generationLineOf(row('coordinator', live({ phase: 'degraded' })))?.text).toBe('Generation 70 · renewal stopped');
  });

  it('none and an older server say nothing; unmeasured is a dash with its reason in the title', () => {
    expect(generationLineOf(row('coordinator', { kind: 'none' }))).toBeNull();
    expect(generationLineOf(row('coordinator'))).toBeNull();
    expect(generationLineOf(null)).toBeNull();
    expect(generationLineOf(row('coordinator', { kind: 'unmeasured', what: 'the designation' })))
      .toEqual({ text: GENERATION_UNREAD_TEXT, title: 'The generation could not be read: the designation.' });
  });

  it('the gauge: the larger fraction to renewal; renewal due with the trigger\'s own words; nothing for none or unmeasured', () => {
    const gauge = generationLine(sessionGenerationOf({ generation: live({ headroom: { kind: 'measured', fraction: 0.629, row: 'context' } }) }));
    expect(gauge?.text).toBe('Generation 70 · 62% to renewal');
    expect(gauge?.title).toContain('the context in tokens against the hard cap for its window');
    const due = generationLine(sessionGenerationOf({ generation: live({ due: { kind: 'due', why: 'two-compactions', cls: 'soft' },
      headroom: { kind: 'measured', fraction: 1, row: 'compactions' } }) }));
    expect(due).toEqual({ text: 'Generation 70 · renewal due', title: 'Renewal due: two compactions in one generation.' });
    for (const headroom of [{ kind: 'none' }, { kind: 'unmeasured', why: 'context: usage stale' }]) {
      expect(generationLine(sessionGenerationOf({ generation: live({ headroom }) }))?.text).toBe('Generation 70');
    }
    // A due that cannot be read shows no gauge either: the missing due could be the answer.
    expect(generationLine(sessionGenerationOf({ generation: live({ due: { kind: 'unmeasured' },
      headroom: { kind: 'measured', fraction: 0.5, row: 'context' } }) }))?.text).toBe('Generation 70');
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
    expect(word(panel(row('coordinator', live({ headroom: { kind: 'measured', fraction: 0.62, row: 'context' } }))))!.textContent)
      .toBe('Generation 70 · 62% to renewal');
    cleanup();
    expect(word(panel(row('coordinator', live({ due: { kind: 'due', why: 'hard-cap', cls: 'hard' } }))))!.title)
      .toBe('Renewal due: context at the hard cap.');
  });
});
