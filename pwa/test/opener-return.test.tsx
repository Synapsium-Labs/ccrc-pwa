// Where the focus goes when a sheet opened from the overview card closes and its opener has gone (desktop polish wave 232,
// generalising wave 231's carry G1 for the PR sheet): `openerReturn.ts`. The ⋯ menu's trigger, where a closing menu flow
// gave the focus back, is gone; the flows open from the card's rows now, and the Archive row turns into Restore once the
// session is put away, under its open sheet. RED FIRST: no `openerReturn.ts` on main (the PR sheet's two functions lived
// in `SessionFlows.tsx`, unexported).
//
// MUTANTS (scratch copy, this suite alone; the task note's table):
//   `:not(:disabled)` dropped from the door's selector ................ "a disabled row is passed over…"
//   the card fallback dropped ......................................... "with no row left, the card takes it…"
//   `focusUnplaced` answering true for any focus ....................... "a focus the reader placed is left where it is"
import { afterEach, describe, expect, it } from 'vitest';
import { OVERVIEW_ID } from '../src/inspector/overviewTarget';
import { openerNow, placeAfterClose, returnTarget } from '../src/session/openerReturn';

/** The card with its Overview section holding `rows`, one button per command. */
function card(rows: readonly { command: string; disabled?: boolean }[]): { section: HTMLElement; card: HTMLElement } {
  const c = document.createElement('section');
  c.id = OVERVIEW_ID;
  const section = document.createElement('section');
  section.setAttribute('data-section', 'overview');
  for (const r of rows) {
    const b = document.createElement('button');
    b.setAttribute('data-command', r.command);
    b.disabled = r.disabled === true;
    b.textContent = r.command;
    section.appendChild(b);
  }
  c.appendChild(section);
  document.body.appendChild(c);
  return { section, card: c };
}
const row = (command: string): HTMLElement => document.querySelector<HTMLElement>(`[data-command="${command}"]`)!;

afterEach(() => { document.body.replaceChildren(); });

describe('the opener of a sheet opening now', () => {
  it('is the focused element\'s card section and card; null with the focus on the body', () => {
    const { section, card: c } = card([{ command: 'session-archive' }]);
    row('session-archive').focus();
    expect(openerNow()).toEqual({ section, card: c });
    (document.activeElement as HTMLElement).blur();
    expect(openerNow()).toBeNull();
  });
});

describe('where the focus goes on a close that left it unplaced', () => {
  it('the Archive row became Restore under the sheet: Restore takes it', () => {
    card([{ command: 'session-swap' }, { command: 'session-archive' }]);
    row('session-archive').focus();
    const from = openerNow();
    // The session is put away: the row is replaced, and the focus falls to the body.
    const restore = document.createElement('button');
    restore.setAttribute('data-command', 'session-restore');
    row('session-archive').replaceWith(restore);
    expect(document.activeElement).toBe(document.body);
    placeAfterClose(from, ['session-archive', 'session-restore']);
    expect(document.activeElement).toBe(restore);
  });

  it('a disabled row is passed over: with no row left, the card takes it', () => {
    const { card: c } = card([{ command: 'session-swap', disabled: true }]);
    const from = { section: c.querySelector<HTMLElement>('[data-section]'), card: c };
    expect(returnTarget(from, ['session-swap'])).toBe(c);
    placeAfterClose(from, ['session-swap']);
    expect(document.activeElement).toBe(c);
    expect(c.getAttribute('tabindex')).toBe('-1');
  });

  it('a section gone, and a card gone: nowhere', () => {
    const { section, card: c } = card([{ command: 'session-swap' }]);
    section.remove();
    expect(returnTarget({ section, card: c }, ['session-swap'])).toBe(c);
    c.remove();
    expect(returnTarget({ section, card: c }, ['session-swap'])).toBeNull();
  });

  it('a focus the reader placed is left where it is', () => {
    card([{ command: 'session-swap' }]);
    const elsewhere = document.createElement('button');
    document.body.appendChild(elsewhere);
    const from = { section: document.querySelector<HTMLElement>('[data-section]'), card: document.getElementById(OVERVIEW_ID) };
    elsewhere.focus();
    placeAfterClose(from, ['session-swap']);
    expect(document.activeElement).toBe(elsewhere);
  });

  it('a focus kept by the closing sheet\'s own panel counts as unplaced', () => {
    card([{ command: 'session-swap' }]);
    const from = { section: document.querySelector<HTMLElement>('[data-section]'), card: document.getElementById(OVERVIEW_ID) };
    const panel = document.createElement('div');
    panel.setAttribute('role', 'dialog');
    panel.setAttribute('data-state', 'closed');
    panel.tabIndex = -1;
    document.body.appendChild(panel);
    panel.focus();
    placeAfterClose(from, ['session-swap']);
    expect(document.activeElement).toBe(row('session-swap'));
  });
});
