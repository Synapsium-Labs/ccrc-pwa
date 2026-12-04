// The start lane's words and its verdict (Overlord spec §3.2.1, Table 3.2a, C83 to C87; plan
// `docs/superpowers/plans/2026-12-04-overlord-auto-start-pr2.md` Tasks 3 and 6).
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import {
  AUTOSTART_BACKOFF_FIRST_MS, AUTOSTART_BACKOFF_SECOND_MS, AUTOSTART_CAUSES, AUTOSTART_FAILED_STARTS_MAX, AUTOSTART_GATES,
  AUTOSTART_LIVE_CLEARS_MS, AUTOSTART_PROBE_EVERY_MS, AUTOSTART_RECOVERIES_MAX, AUTOSTART_SIGN_IN_MAP, AUTOSTART_STOPS,
  AUTOSTART_VERDICTS, AUTOSTART_WINDOW_MS, isAutoStartCause, isAutoStartGate, isAutoStartStop,
} from '../../shared/overlord-autostart.js';

describe('the lane\'s words', () => {
  it('the verdicts are the thirteen words, in order', () => {
    expect(AUTOSTART_VERDICTS).toEqual(['consent-off', 'unconfirmed', 'unmeasured', 'waiting', 'pending', 'live', 'failed', 'backing-off',
      'probe-due', 'arm', 'start', 'restart', 'rebind']);
  });
  it('the stops, the causes, the gates and the sign-in words are the listed ones', () => {
    expect(AUTOSTART_STOPS).toEqual(['third', 'ceiling', 'recoveries']);
    expect(AUTOSTART_CAUSES).toEqual(['consent-off', 'unconfirmed', 'waiting', 'probe-due', 'recovering', 'backing-off', 'failed',
      'unmeasured', 'live', 'pending']);
    expect(AUTOSTART_GATES).toEqual(['auth-off', 'insecure-origin', 'authority-rolled-back', 'journal-unreadable', 'capability-missing',
      'launch-profile-unmet', 'overlord-lanes-unarmed', 'baseline-missing', 'bad-request', 'overlord-single-account']);
    expect(Object.keys(AUTOSTART_SIGN_IN_MAP)).toEqual(['armed', 'off', 'insecure-origin']);
  });
  it('the guards accept their own words and nothing else', () => {
    expect(isAutoStartStop('third')).toBe(true);
    expect(isAutoStartStop('fourth')).toBe(false);
    expect(isAutoStartCause('recovering')).toBe(true);
    expect(isAutoStartCause('restart')).toBe(false);
    expect(isAutoStartGate('baseline-missing')).toBe(true);
    expect(isAutoStartGate(3)).toBe(false);
  });
  it('the constants are the spec\'s', () => {
    expect([AUTOSTART_BACKOFF_FIRST_MS, AUTOSTART_BACKOFF_SECOND_MS, AUTOSTART_LIVE_CLEARS_MS, AUTOSTART_WINDOW_MS]).toEqual([300_000, 1_800_000, 7_200_000, 86_400_000]);
    expect([AUTOSTART_FAILED_STARTS_MAX, AUTOSTART_RECOVERIES_MAX, AUTOSTART_PROBE_EVERY_MS]).toEqual([3, 6, 60_000]);
  });
  it('the module imports only shared files', () => {
    const text = readFileSync(new URL('../../shared/overlord-autostart.ts', import.meta.url), 'utf8');
    const imports = text.split('\n').filter((l) => /^\s*import\b|\bfrom\s+'/.test(l));
    for (const l of imports) expect(l).toMatch(/from '\.\/[a-z0-9-]+\.js'/);
  });
});
