// The automatic-ticket setting's decider and the decider of which pull request gets a ticket (D-9205, D-9206, D-9208).
import { describe, it, expect } from 'vitest';
import { autoTicketFor, autoTicketResolved } from '../src/coord/fleetTicketPolicy.js';
import type { AutoTicketChoice, AutoTicketOverride } from '../../shared/plan.js';

describe('autoTicketFor (D-9205)', () => {
  const table: [string | null, AutoTicketOverride, AutoTicketChoice, boolean][] = [
    [null, 'on', 'on', false],
    [null, 'default', 'on', false],
    ['AAA', 'default', 'on', true],
    ['AAA', 'default', 'off', false],
    ['AAA', 'off', 'on', false],
    ['AAA', 'on', 'off', true],
  ];
  for (const [key, override, global, want] of table) {
    it(`team ${String(key)}, override ${override}, global ${global} -> ${String(want)}`, () => {
      expect(autoTicketFor({ teamKey: key, autoTickets: override }, global)).toBe(want);
    });
  }

  it('autoTicketResolved shows what Default follows', () => {
    expect(autoTicketResolved('default', 'off')).toBe('off');
    expect(autoTicketResolved('default', 'on')).toBe('on');
    expect(autoTicketResolved('on', 'off')).toBe('on');
    expect(autoTicketResolved('off', 'on')).toBe('off');
  });
});
