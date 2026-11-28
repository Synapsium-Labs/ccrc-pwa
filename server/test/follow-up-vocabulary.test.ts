// The follow-up's vocabulary (Overlord W2 follow-up plan, Task 1; plan docs/superpowers/plans/2026-11-16-overlord-w2/
// w2-follow-up.md FU3 to FU9). The reasons are derived from their key map and held here against an independently spelled list in
// Table 3's order, so a reason added, dropped or moved is red; each constant is held against its spelled value.
import { describe, expect, it } from 'vitest';
import {
  FOLLOW_UP_BOOT_GRACE_MS, FOLLOW_UP_BOOT_STEP_MS, FOLLOW_UP_REASONS, FOLLOW_UP_RUNG_HOLD_PASSES, FOLLOW_UP_SILENT_LIMIT,
  REQUEST_MOVE_REASONS, REQUEST_NEWS_EVERY_MS, REQUEST_NEXT_MOVE_MS, isFollowUpReason, reasonsOfMove,
} from '../../shared/overlordRequests.js';

// Table 3's rows 7 to 13, in order: the ownerless request's reason, then §5.4's six (FU3, FU4).
const EXPECTED_REASONS = ['not-routed', 'coordinator-dead', 'stall-repeated', 'no-ack', 'run-quiet', 'no-linked-work', 'no-news'];

describe('the follow-up reasons (FU3, FU4)', () => {
  it('are seven, in Table 3\'s order, ending at no-news', () => {
    expect([...FOLLOW_UP_REASONS]).toEqual(EXPECTED_REASONS);
  });

  it('the guard takes each reason and nothing else', () => {
    for (const r of EXPECTED_REASONS) expect(isFollowUpReason(r), r).toBe(true);
    for (const w of ['', 'two-silent-nudges', 'needs-you', 'follow-up', 'constructor', '__proto__', 'toString', 'No-ack']) {
      expect(isFollowUpReason(w), w).toBe(false);
    }
  });

  it('share no word with the move reasons: a follow-up reason never names a move', () => {
    for (const r of EXPECTED_REASONS) expect(REQUEST_MOVE_REASONS as readonly string[]).not.toContain(r);
  });
});

describe('the arm\'s two move reasons (FU7, FU8)', () => {
  it('two-silent-nudges and due-unarmed are move reasons, each carried by the needs-you move only', () => {
    for (const r of ['two-silent-nudges', 'due-unarmed']) expect(REQUEST_MOVE_REASONS as readonly string[]).toContain(r);
    expect(reasonsOfMove('needs-you')).toEqual(expect.arrayContaining(['two-silent-nudges', 'due-unarmed']));
    for (const m of ['escalate', 'take', 'drop', 'decline'] as const) {
      expect(reasonsOfMove(m), m).not.toContain('two-silent-nudges');
      expect(reasonsOfMove(m), m).not.toContain('due-unarmed');
    }
  });
});

describe('the follow-up constants (FU5, FU7, FU8, FU9)', () => {
  it('each equals its spelled value', () => {
    expect(REQUEST_NEWS_EVERY_MS).toBe(86_400_000);   // one day (FU5)
    expect(FOLLOW_UP_BOOT_GRACE_MS).toBe(600_000);    // ten minutes (FU9)
    expect(FOLLOW_UP_BOOT_STEP_MS).toBe(30_000);      // thirty seconds (FU9)
    expect(FOLLOW_UP_SILENT_LIMIT).toBe(2);           // §5.4's two nudges (FU8)
    expect(FOLLOW_UP_RUNG_HOLD_PASSES).toBe(30);      // FU7, ruled F13
  });

  it('the in-progress interval is a day, longer than the next move\'s hour', () => {
    expect(REQUEST_NEXT_MOVE_MS).toBe(3_600_000);
    expect(REQUEST_NEWS_EVERY_MS).toBe(24 * REQUEST_NEXT_MOVE_MS);
  });
});
