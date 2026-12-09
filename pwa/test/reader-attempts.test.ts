// The worst case's attempt rule (wave 123, D-9511): `readerAttemptVerdict` in `browser/reader-attempts.ts`. A repeat is
// earned only by a watchdog timeout whose frame's start had not finished; every other way an attempt ends is red at once,
// and the third such timeout is red too.
import { describe, expect, it } from 'vitest';
import {
  READER_ATTEMPTS_MAX, READER_BEAT_MS, READER_FONT_WAIT_MS, READER_PORT_WAIT_MS, readerAttemptVerdict, type ReaderAttempt,
  type ReaderAttemptClock,
} from '../browser/reader-attempts';

/** A frame the watchdog removed at 10 s before its load, one task of its reported (the loaded box's shape, measured). */
const RENDERING: ReaderAttemptClock = {
  watchdogMs: 10_000, removedAt: 10_000, frameStartAt: 700, frameLoadAt: null, beats: [], pageLoadAt: null, helloAt: null,
  fontsAskedAt: null, bootFontsAskedAt: null, bootFontsSettledAt: null, readyPostedAt: null, hostReadyAt: null, taskEnds: [9_408],
  frameErrors: [],
};
const timedOut = (clock: Partial<ReaderAttemptClock> = {}): ReaderAttempt => ({ outcome: 'fallback', reasons: ['timeout'], clock: { ...RENDERING, ...clock } });
/** The clock's font words when no face was asked. */
const NO_FONTS = "fonts first asked not seen, the bootstrap's faces asked not seen and settled not seen";
const RENDERING_TEXT = 'attempt 1: fallback on ["timeout"], frame start 700 ms, load not seen, beats none, page load event not seen, '
  + `port not seen, ${NO_FONTS}, ready posted not seen, ready received not seen, long tasks ending [9408], `
  + 'removed 10000 ms (bound 10000 ms)';
/** A beat every `READER_BEAT_MS` from `a` to `b`, both included. */
const beats = (a: number, b: number): number[] => Array.from({ length: Math.floor((b - a) / READER_BEAT_MS) + 1 }, (_, i) => a + i * READER_BEAT_MS);
/** Loaded at 8.5 s, the page's hand-over at once, then free and beating up to the removal. */
const IDLE = { frameLoadAt: 8_500, beats: beats(8_550, 9_950), pageLoadAt: 8_501, taskEnds: [8_400] } as const;
const why = (v: ReturnType<typeof readerAttemptVerdict>): string => (v.verdict === 'pass' ? '' : v.why);
const repeatsFor = (a: ReaderAttempt, evidence: string): void => {
  expect(readerAttemptVerdict([a]), evidence).toMatchObject({
    verdict: 'repeat', why: expect.stringContaining(`with the frame's start unfinished (${evidence}); attempt 1: `),
  });
};
/** Red, and its `why` opens with `head` word for word, then the first attempt's line. A plain prefix compare: no pattern is built
 *  from the head, so no character of it is read as anything but itself. */
const redFor = (a: ReaderAttempt, head: string): void => {
  const v = readerAttemptVerdict([a]);
  expect(v.verdict, head).toBe('red');
  expect(why(v).slice(0, head.length + '; attempt 1: '.length), head).toBe(`${head}; attempt 1: `);
};

describe('the worst case may mount again only when the watchdog removed a frame whose start had not finished (D-9511)', () => {
  it('a ready attempt passes', () => {
    expect(readerAttemptVerdict([{ outcome: 'ready', reasons: [], clock: null }])).toEqual({ verdict: 'pass' });
    expect(readerAttemptVerdict([timedOut(), { outcome: 'ready', reasons: [], clock: null }])).toEqual({ verdict: 'pass' });
  });

  it('there is no verdict without an attempt', () => {
    expect(() => readerAttemptVerdict([])).toThrow('no attempt to judge');
  });

  it('a timeout with the frame\'s start unfinished repeats, and says what showed it', () => {
    expect(readerAttemptVerdict([timedOut()])).toEqual({
      verdict: 'repeat', why: `the watchdog fired at 10000 ms with the frame's start unfinished (no load seen); ${RENDERING_TEXT}`,
    });
    repeatsFor(timedOut({ frameLoadAt: 10_097, taskEnds: [10_009] }), 'its load at 10097 ms, a task of its ending at 10009 ms');
    repeatsFor(timedOut({ frameLoadAt: 10_000 }), 'its load at 10000 ms');
    // Measured alone on 2026-12-09: loaded at 9776 ms, the page's load event at once, no beat and no port by the watchdog.
    repeatsFor(timedOut({ frameLoadAt: 9_776, pageLoadAt: 9_776, taskEnds: [5_676], removedAt: 10_001 }),
      "its main thread busy from 9776 ms to the watchdog, the page's hand-over at 9776 ms, its last beat not seen");
    // Measured alone on 2026-12-09: loaded 7 ms before the watchdog.
    repeatsFor(timedOut({ frameLoadAt: 9_993, taskEnds: [5_000] }), "the page's hand-over not seen (the iframe's load event)");
    // Free for just under a second after the hand-over.
    repeatsFor(timedOut({ ...IDLE, frameLoadAt: 9_001, beats: beats(9_051, 9_951), pageLoadAt: 9_001 }), "the page's hand-over at 9001 ms, its last beat 9951 ms");
    repeatsFor(timedOut({ frameLoadAt: 9_500, taskEnds: [], readyPostedAt: 10_050 }),
      "its main thread busy from 9500 ms to the watchdog, the page's hand-over not seen (the iframe's load event), its ready posted at 10050 ms");
    // The watchdog read 2 ms early: the two roundings.
    repeatsFor(timedOut({ removedAt: 9_998 }), 'no load seen');
  });

  it('a frame holding its port repeats only while its start is unfinished: busy, a task running past the watchdog, its font wait, or a short idle tail', () => {
    expect(READER_FONT_WAIT_MS).toBe(1_500);
    // The shape measured alone on 2026-12-09 (loaded at 8424 ms, its port at 8585 ms, no ready by 10001 ms), with the bootstrap's
    // faces asked at 8600 ms: the library's font wait runs to 10100 ms, idle on the main thread, and the frame still owes its ready.
    repeatsFor(timedOut({ frameLoadAt: 8_424, beats: beats(8_474, 9_974), helloAt: 8_585, bootFontsAskedAt: 8_600, taskEnds: [5_381, 8_415], removedAt: 10_001 }),
      'its port at 8585 ms, its font wait running since 8600 ms');
    repeatsFor(timedOut({ ...IDLE, helloAt: 8_600, beats: beats(8_550, 9_500) }), 'its main thread busy from 9500 ms to the watchdog');
    repeatsFor(timedOut({ ...IDLE, helloAt: 8_600, taskEnds: [10_200] }), 'a task of its ending at 10200 ms');
    // The bootstrap's faces asked at 8000 ms and never settled: the wait ended at its bound, 9500 ms, half a second before the watchdog.
    repeatsFor(timedOut({ ...IDLE, helloAt: 8_600, bootFontsAskedAt: 8_000 }), 'its port at 8600 ms, idle 500 ms before the watchdog');
    repeatsFor(timedOut({ ...IDLE, helloAt: 9_001 }), 'its port at 9001 ms, idle 999 ms before the watchdog');
    // A ready posted, or received, at the removal itself, not before it.
    repeatsFor(timedOut({ frameLoadAt: 9_900, beats: [9_950], helloAt: 9_901, readyPostedAt: 10_000, hostReadyAt: 10_000 }),
      'its port at 9901 ms, idle 99 ms before the watchdog, its ready posted at 10000 ms');
  });

  it('the font wait starts at the bootstrap\'s own ask, not the frame\'s first: a frame inside it repeats (review 5626, F1)', () => {
    // The enhance step asks for two faces early in the long task that builds the page (6000 ms here); the bootstrap asks for its
    // four, and starts its 1.5 s wait, only after enhance returns, at the task's end (8640 ms). Loaded at 8700 ms, its port at
    // 8800 ms, free to the watchdog at 10000 ms with no face settled: the bootstrap's wait runs to 10140 ms, so the frame still
    // owes its ready. Counted from the first ask, the wait would be over at 7500 ms and the frame read as idle 1200 ms.
    const LONG_TASK = { frameLoadAt: 8_700, pageLoadAt: 8_701, beats: beats(8_750, 9_950), taskEnds: [8_650], helloAt: 8_800 } as const;
    repeatsFor(timedOut({ ...LONG_TASK, fontsAskedAt: 6_000, bootFontsAskedAt: 8_640 }), 'its port at 8800 ms, its font wait running since 8640 ms');
    // The same frame with the bootstrap's wait truly over (its faces settled at 8750 ms) is red, as before, and the figure is the
    // bootstrap's wait, not the first ask's.
    redFor(timedOut({ ...LONG_TASK, fontsAskedAt: 6_000, bootFontsAskedAt: 8_640, bootFontsSettledAt: 8_750 }),
      'the frame held its port from 8800 ms and sat idle from 8800 ms to the watchdog at 10000 ms (its font wait over at 8750 ms), and posted no ready: the ready was lost');
    // The first ask alone starts no wait: in pinax-lib 1.2.0 enhance runs into the bootstrap's ask in one task (the Docs reader
    // draws Mermaid on request, so nothing between them waits), and a frame free with its port and no bootstrap ask gets no allowance.
    redFor(timedOut({ ...LONG_TASK, fontsAskedAt: 8_640 }),
      'the frame held its port from 8800 ms and sat idle from 8800 ms to the watchdog at 10000 ms (its font wait never begun), and posted no ready: the ready was lost');
  });

  it('a frame holding its port, idle a second before the watchdog with nothing left to wait on, is red at once: the ready was lost', () => {
    expect(READER_PORT_WAIT_MS).toBe(1_000);
    expect(readerAttemptVerdict([timedOut({ ...IDLE, helloAt: 8_600 })])).toEqual({
      verdict: 'red', why: 'the frame held its port from 8600 ms and sat idle from 8600 ms to the watchdog at 10000 ms (its font wait never begun), and '
        + 'posted no ready: the ready was lost; attempt 1: fallback on ["timeout"], frame start 700 ms, load 8500 ms, beats 29, 8550 ms to 9950 ms, '
        + `page load event 8501 ms, port 8600 ms, ${NO_FONTS}, ready posted not seen, ready received not seen, `
        + 'long tasks ending [8400], removed 10000 ms (bound 10000 ms)',
    });
    redFor(timedOut({ ...IDLE, helloAt: 8_600, bootFontsAskedAt: 8_650, bootFontsSettledAt: 8_700 }),
      'the frame held its port from 8600 ms and sat idle from 8700 ms to the watchdog at 10000 ms (its font wait over at 8700 ms), and posted no ready: the ready was lost');
    // The bootstrap's faces asked at 7000 ms and never settled, the first ask before them.
    expect(why(readerAttemptVerdict([timedOut({ ...IDLE, helloAt: 8_600, fontsAskedAt: 6_000, bootFontsAskedAt: 7_000 })]))).toBe(
      'the frame held its port from 8600 ms and sat idle from 8600 ms to the watchdog at 10000 ms (its font wait over at 8500 ms), and posted no '
        + 'ready: the ready was lost; attempt 1: fallback on ["timeout"], frame start 700 ms, load 8500 ms, beats 29, 8550 ms to 9950 ms, page load '
        + "event 8501 ms, port 8600 ms, fonts first asked 6000 ms, the bootstrap's faces asked 7000 ms and settled not seen, ready posted not "
        + 'seen, ready received not seen, long tasks ending [8400], removed 10000 ms (bound 10000 ms)',
    );
    // A second to the millisecond.
    redFor(timedOut({ ...IDLE, helloAt: 9_000 }),
      'the frame held its port from 9000 ms and sat idle from 9000 ms to the watchdog at 10000 ms (its font wait never begun), and posted no ready: the ready was lost');
    // Busy in the middle, then idle for over a second.
    redFor(timedOut({ ...IDLE, helloAt: 8_600, beats: [...beats(8_550, 8_700), ...beats(8_900, 9_950)] }),
      'the frame held its port from 8600 ms and sat idle from 8900 ms to the watchdog at 10000 ms (its font wait never begun), and posted no ready: the ready was lost');
  });

  it('a frame free a second after the page handed it its port, still without it, is red at once: the hand-over was lost', () => {
    expect(readerAttemptVerdict([timedOut(IDLE)])).toEqual({
      verdict: 'red', why: 'the page handed the frame its port at 8501 ms (the iframe\'s load), and the frame, free at 9950 ms (a beat), had not '
        + 'received it by the watchdog at 10000 ms: the hand-over was lost; attempt 1: fallback on ["timeout"], frame start 700 ms, load 8500 ms, '
        + `beats 29, 8550 ms to 9950 ms, page load event 8501 ms, port not seen, ${NO_FONTS}, ready posted not seen, `
        + 'ready received not seen, long tasks ending [8400], removed 10000 ms (bound 10000 ms)',
    });
    // A second to the millisecond.
    expect(readerAttemptVerdict([timedOut({ ...IDLE, frameLoadAt: 8_950, beats: beats(9_000, 9_950), pageLoadAt: 8_950 })])).toMatchObject({ verdict: 'red' });
    // A stall just before the watchdog does not hide it: the frame was free at 9700 ms.
    expect(why(readerAttemptVerdict([timedOut({ ...IDLE, beats: beats(8_550, 9_700) })]))).toMatch(/^the page handed the frame its port at 8501 ms .* free at 9700 ms /);
    // Nor does a stall in the middle.
    expect(readerAttemptVerdict([timedOut({ ...IDLE, beats: [...beats(8_550, 8_950), ...beats(9_200, 9_950)] })])).toMatchObject({ verdict: 'red' });
    // A hello that reached it only after the watchdog had removed it.
    expect(readerAttemptVerdict([timedOut({ ...IDLE, helloAt: 10_020 })])).toMatchObject({ verdict: 'red' });
  });

  it('a script error in the frame is red at once, however the frame looked', () => {
    expect(why(readerAttemptVerdict([timedOut({ frameErrors: ['TypeError: x is not a function'] })])))
      .toMatch(/^the frame raised a script error \(\["TypeError: x is not a function"\]\); attempt 1: .*, script errors \["TypeError: x is not a function"\]$/);
    expect(why(readerAttemptVerdict([timedOut({ frameErrors: ['SyntaxError'], readyPostedAt: 9_000 })]))).toMatch(/^the frame raised a script error /);
  });

  it('a ready the frame posted, or the page received, before the watchdog fired is red at once: a lost ready is never repeated', () => {
    expect(readerAttemptVerdict([timedOut({ frameLoadAt: 9_000, helloAt: 9_100, readyPostedAt: 9_200, taskEnds: [10_300] })])).toMatchObject({
      verdict: 'red', why: expect.stringMatching(/^the frame posted ready at 9200 ms, before the watchdog removed it at 10000 ms; attempt 1: /),
    });
    // The frame's own line lost or late: the page's end of the port, on the page's clock, still shows it.
    expect(readerAttemptVerdict([timedOut({ frameLoadAt: 9_000, helloAt: 9_100, hostReadyAt: 9_990 })])).toMatchObject({
      verdict: 'red', why: expect.stringMatching(/^the page received the frame's ready at 9990 ms, before the watchdog removed it at 10000 ms; attempt 1: .*, ready received 9990 ms,/),
    });
  });

  it('another fallback reason, or more than the watchdog\'s, is red at once', () => {
    for (const reasons of [['error'], ['render'], ['timeout', 'error'], []]) {
      expect(why(readerAttemptVerdict([{ outcome: 'fallback', reasons, clock: RENDERING }])), JSON.stringify(reasons))
        .toMatch(/^the fallback was not the watchdog's alone /);
    }
  });

  it('unreadable timings are red at once', () => {
    const unread = [
      { outcome: 'fallback', reasons: ['timeout'], clock: null },
      timedOut({ removedAt: null }),
      timedOut({ frameStartAt: null }),
      timedOut({ removedAt: Number.NaN }),
      timedOut({ watchdogMs: Number.NaN }),
      timedOut({ taskEnds: [Number.NaN] }),
      timedOut({ helloAt: Number.NaN }),
      timedOut({ beats: [Number.NaN] }),
      timedOut({ pageLoadAt: Number.NaN }),
      timedOut({ frameLoadAt: Number.NaN }),
      timedOut({ fontsAskedAt: Number.NaN }),
      timedOut({ bootFontsAskedAt: Number.NaN }),
      timedOut({ bootFontsSettledAt: Number.NaN }),
      timedOut({ readyPostedAt: Number.NaN }),
      timedOut({ hostReadyAt: Number.NaN }),
    ] as const satisfies readonly ReaderAttempt[];
    for (const a of unread) {
      const v = readerAttemptVerdict([a]);
      expect(v.verdict, JSON.stringify(a)).toBe('red');
      expect(why(v)).toMatch(/^the attempt's timings are unreadable /);
    }
  });

  it('a watchdog that fired before its bound from the insertion is red at once', () => {
    expect(why(readerAttemptVerdict([timedOut({ removedAt: 9_000 })]))).toMatch(/^the watchdog fired 9000 ms after the insertion, before its bound of 10000 ms; /);
    expect(why(readerAttemptVerdict([timedOut({ removedAt: 9_997 })]))).toMatch(/^the watchdog fired 9997 ms after the insertion, before its bound /);
  });

  it('a wait that saw neither ready nor the fallback is red at once', () => {
    expect(readerAttemptVerdict([{ outcome: 'timeout', reasons: [], clock: RENDERING }])).toMatchObject({
      verdict: 'red', why: expect.stringMatching(/^neither ready nor the fallback within the wait; /),
    });
  });

  it('the third timeout with the frame\'s start unfinished is red, and prints every attempt', () => {
    expect(READER_ATTEMPTS_MAX).toBe(3);
    const third = readerAttemptVerdict([timedOut(), timedOut({ frameLoadAt: 10_100 }), timedOut({ taskEnds: [10_400] })]);
    expect(third.verdict).toBe('red');
    expect(why(third)).toMatch(/^3 attempts, each removed by the watchdog with the frame's start unfinished; /);
    expect(why(third)).toContain(RENDERING_TEXT);
    expect(why(third)).toContain('attempt 2: fallback on ["timeout"], frame start 700 ms, load 10100 ms,');
    expect(why(third)).toContain('attempt 3: fallback on ["timeout"], frame start 700 ms, load not seen, beats none, page load event not seen, '
      + `port not seen, ${NO_FONTS}, ready posted not seen, ready received not seen, long tasks ending [10400],`);
    expect(readerAttemptVerdict([timedOut(), timedOut()])).toMatchObject({ verdict: 'repeat' });
  });
});
