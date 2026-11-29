// The reader's drawn figures for print, for one reader body (X2 P5.5; spec 2026-11-18 4.6 "Stage 2, drawn figures"). Ring L4: a hook
// that DRIVES; every decision is `figureRun.ts`'s (L1: the run's caps, before any decode) and `printFigures.ts`'s (L3: the figure's own
// checks, the decode, the re-encode), and the `blob:` address is `objectUrls.ts`'s.
//
// `ask()` asks the frame for a print run (`askFrame`, the mount's `printFigures`), and answers the run's number, or `null` when no
// figure can come (no frame ready, or the Mermaid gate kept the diagram engine out of it, as for a document of more than 24 figures),
// which settles that run at once. `run` and `settled` are published together, so a reader of `settled` knows which run it speaks of
// (Print waits for the run its press asked for, never for a `settled` left from before it). A run starts empty and keeps the pictures
// an earlier run left until a new copy of an index replaces them (the library's rule: the latest copy of an index wins), so Ctrl+P
// prints the figures already fetched in this visit.
// `onPrintFigure(figure)` is the frame's figure, as the library's host parsed it: the run takes it or refuses it from its text alone
// (`acceptFigure`), and only a taken figure is checked, decoded and re-encoded, ONE AT A TIME (a queue: the decoder and the canvas
// never hold more than one figure), in the order they came. The newest copy of an index wins by arrival: a check whose copy was
// replaced before it finished is dropped, and the index counts as come back only for its newest copy. A picture that passes becomes a
// `blob:` URL of the re-encoded bytes, kept under its index; the URL it replaced is revoked at the next ask (or when the body goes),
// never at once, since a print view mounted now may still be loading it. A check already queued from an earlier ask's run is dropped
// at a new ask; a figure that ARRIVES after a new ask carries no run of its own (`{i, n, png}`), so it is taken into the new run: for
// one text, that is the same figure of the same index (review 4301 A4).
// A check that throws (a fault of the decoder, the canvas or the bitmap's release, past `checkFigurePng`'s own refusals) and an address
// the browser will not make (`figureObjectUrl`) count as a refusal of that copy, and nothing more: the copy comes back checked with no
// picture, an earlier copy's picture stays as a refused copy leaves it, and the queue goes on to the next figure (review 4335 F3).
// The run is `settled` once each of its `n` figures has come back checked (a picture or a refusal), or when no run was asked.
// `key` names what the figures are of (the body's text): when it changes, every picture is dropped and revoked, so a picture of
// another text never prints, and the state publishes a new `ask`: one `ask` names one text's figures for the body's life, so Print
// tells a run its press asked of an earlier text (or of another body) from a run still to come, by that identity rather than by a
// run's number (review 4335 F2, `printPlan.ts#figuresSettled`).
import { useEffect, useMemo, useRef, useState } from 'react';
import { figureObjectUrl } from '../objectUrls';
import { acceptFigure, EMPTY_FIGURE_RUN, type FigureRun, type PrintFigure } from './figureRun';
import { checkFigurePng, type FigureCheck } from './printFigures';

/** What a reader body publishes of its drawn figures, for Print (`printSource.ts`'s `markdown` arm). */
export interface PrintFiguresState {
  /** Asks the frame for a print run now, and answers the run's number; `null` when no figure can come (that run is settled). The same
   *  function for one text's figures, and a new one when the text changes or another body publishes: its identity names the figures
   *  a run's number counts within, so a run asked of one `ask` is never answered by another's `run` and `settled`. Pass it on as it
   *  is: a wrapper made per render would read as new figures on every render and end Print's wait at once. */
  readonly ask: () => number | null;
  /** The pictures that came, by figure index: `blob:` URLs of the bytes the console re-encoded. */
  readonly pictures: ReadonlyMap<number, string>;
  /** The latest run's figure count, from its first figure; `null` before one came. */
  readonly n: number | null;
  /** The run `settled` speaks of: the latest ask's number (0 before any ask). */
  readonly run: number;
  /** Whether run `run` has nothing more to bring: every one of its figures came back checked, or none can come. */
  readonly settled: boolean;
}

interface Seen {
  /** The text's `ask`: made when its figures start (the first text, then each new one), kept by every ask and figure until then. */
  readonly ask: () => number | null;
  readonly pictures: ReadonlyMap<number, string>;
  readonly n: number | null;
  readonly run: number;
  readonly settled: boolean;
}

export function usePrintFigures(askFrame: () => boolean, key: string): {
  readonly state: PrintFiguresState;
  readonly onPrintFigure: (f: PrintFigure) => void;
} {
  /** Nothing seen yet, for a text whose figures start now: its own `ask`, a new function each time (see `PrintFiguresState.ask`). */
  const startText = (): Seen => ({ ask: () => handlers.askNow(), pictures: new Map(), n: null, run: 0, settled: true });
  const [seen, setSeen] = useState<Seen>(startText);
  const ask = useRef(askFrame);
  ask.current = askFrame;
  /** The run in force, its ask's number, the newest copy's number by index, the indexes whose newest copy came back checked. */
  const run = useRef<FigureRun>(EMPTY_FIGURE_RUN);
  const gen = useRef(0);
  const copy = useRef(0);
  const newest = useRef(new Map<number, number>());
  const checked = useRef(new Set<number>());
  /** The URL shown for each index, and the URLs replaced since the last ask (revoked at the next ask or when the body goes). */
  const urls = useRef(new Map<number, string>());
  const retired = useRef<string[]>([]);
  /** The checks in flight run one after another. */
  const queue = useRef<Promise<void>>(Promise.resolve());
  const gone = useRef(false);

  const handlers = useMemo(() => {
    const revokeRetired = (): void => {
      for (const u of retired.current) URL.revokeObjectURL(u);
      retired.current = [];
    };
    const forget = (): void => {
      gen.current += 1;
      run.current = EMPTY_FIGURE_RUN;
      newest.current = new Map();
      checked.current = new Set();
      for (const u of urls.current.values()) retired.current.push(u);
      urls.current = new Map();
      revokeRetired();
    };
    const askNow = (): number | null => {
      gen.current += 1;
      const mine = gen.current;
      run.current = EMPTY_FIGURE_RUN;
      newest.current = new Map();
      checked.current = new Set();
      revokeRetired();
      let asked = false;
      try { asked = ask.current(); } catch { asked = false; }
      setSeen((s) => ({ ask: s.ask, pictures: s.pictures, n: s.n, run: mine, settled: !asked }));
      return asked ? mine : null;
    };
    const onPrintFigure = (f: PrintFigure): void => {
      if (gone.current) return;
      const v = acceptFigure(run.current, f);
      if (!v.ok) return;
      run.current = v.run;
      const mine = gen.current;
      copy.current += 1;
      const thisCopy = copy.current;
      newest.current.set(f.i, thisCopy);
      // A check is current while its copy is the newest of its index: an ask, and a new text, clear that map, so the check of an
      // earlier run's figure is dropped by the same test.
      const current = (): boolean => !gone.current && newest.current.get(f.i) === thisCopy;
      queue.current = queue.current.then(async () => {
        if (!current()) return;
        // The figure's own work, and only it, is guarded: a throw there is this copy's refusal (see the header), never the queue's.
        let r: FigureCheck;
        try { r = await checkFigurePng(f.png); } catch { r = { ok: false, why: 'decode' }; }
        if (!current()) return;
        checked.current.add(f.i);
        if (r.ok) {
          let made: string | null;
          try { made = figureObjectUrl(r.blob); } catch { made = null; }
          if (made !== null) {
            const was = urls.current.get(f.i);
            urls.current.set(f.i, made);
            if (was !== undefined) retired.current.push(was);
          }
        }
        const n = run.current.n;
        const pictures = new Map(urls.current);
        const settled = n !== null && checked.current.size >= n;
        setSeen((s) => ({ ask: s.ask, pictures, n, run: mine, settled }));
      });
    };
    return { askNow, onPrintFigure, forget };
  }, []);

  // A new text: nothing of the old one's figures may print, and its figures start again under an `ask` of their own.
  const firstKey = useRef(true);
  useEffect(() => {
    if (firstKey.current) { firstKey.current = false; return; }
    handlers.forget();
    setSeen(startText());
    // `startText` reads only `handlers`, which is stable.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, handlers]);

  useEffect(() => {
    gone.current = false;
    return () => {
      gone.current = true;
      handlers.forget();
    };
  }, [handlers]);

  const state = useMemo<PrintFiguresState>(
    () => ({ ask: seen.ask, pictures: seen.pictures, n: seen.n, run: seen.run, settled: seen.settled }),
    [seen],
  );
  return { state, onPrintFigure: handlers.onPrintFigure };
}
