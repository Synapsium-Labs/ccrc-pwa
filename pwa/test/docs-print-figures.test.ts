// Print stage 2, drawn figures (X2 P5.5; spec 2026-11-18 4.6 "Stage 2, drawn figures" and "The threat: frame-made bytes entering the
// console"; plan Task P5.5 Step 1). A figure is bytes the sandboxed frame made, so nothing of it is used before its checks:
//   - the run (`figureRun.ts`, L1): its place (`0 <= i < n`, one `n` a run), at most `PRINT_FIGURES_MAX` figures, the PNG signature,
//     its size from the base64 text's length and padding, at most `PRINT_FIGURE_PNG_MAX_BYTES`, and the run's total at most
//     `PRINT_FIGURES_TOTAL_MAX_BYTES` (the latest copy of an index counted), all before any decode;
//   - the figure (`printFigures.ts#checkFigurePng`, L3), in the plan's order: signature; size; the header's width and height through
//     P1.4's `imageHeaderDims`, each at most `PRINT_FIGURE_SIDE_MAX_PX`; only then `createImageBitmap`; the decoded size against the
//     header's; then a re-encode on a console canvas, whose bytes are the only ones that reach the print view.
// The decoder is a spy in every refusal case, and so is `atob` past the header's first bytes. Mutation rows M11.42, M11.43, M11.52,
// M11.67 to M11.70 name cases here.
import { Buffer } from 'node:buffer';
import { BRIDGE_LIMITS } from '@synapsium-labs/pinax-lib/frame';
import { act, renderHook } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { usePrintFigures } from '../src/docs/print/usePrintFigures';
import {
  acceptFigure, EMPTY_FIGURE_RUN, PNG_B64_SIGNATURE, pngSizeOfBase64, type FigureRun,
} from '../src/docs/print/figureRun';
import { checkFigurePng } from '../src/docs/print/printFigures';
import {
  PRINT_FIGURE_PNG_MAX_BYTES, PRINT_FIGURE_SIDE_MAX_PX, PRINT_FIGURES_MAX, PRINT_FIGURES_TOTAL_MAX_BYTES,
} from '../src/lib/readerLimits';
import { PRINT_WAIT_MS } from '../src/docs/print/printTree';
import { figurePicturesOf, figuresSettled } from '../src/docs/print/printPlan';
import type { PrintSource } from '../src/docs/print/printSource';
import type { PrintPart } from '../src/docs/print/preparePrint';
import type { PrintFiguresState } from '../src/docs/print/usePrintFigures';
import type { PrintNode } from '../src/lib/printAllow';

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

/** The bytes of a PNG-shaped file of exactly `size` bytes whose IHDR declares `w` by `h`: the signature, the IHDR chunk, then zeros. */
function pngOf(size: number, w = 10, h = 10): Buffer {
  const head = Buffer.alloc(33);
  Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]).copy(head, 0);
  head.writeUInt32BE(13, 8);
  head.write('IHDR', 12, 'ascii');
  head.writeUInt32BE(w, 16);
  head.writeUInt32BE(h, 20);
  head[24] = 8;
  head[25] = 6;
  if (size < 33) throw new Error('a PNG fixture is at least 33 bytes');
  return Buffer.concat([head, Buffer.alloc(size - 33)]);
}
const b64 = (b: Buffer): string => b.toString('base64');

/** A decoder spy that answers a bitmap of `w` by `h`, and a canvas whose `toBlob` answers `encoded` (jsdom draws nothing). */
function stubDecodeEncode(w = 10, h = 10, encoded: Blob = new Blob([Uint8Array.from([1, 2, 3])], { type: 'image/png' })) {
  const close = vi.fn();
  const decode = vi.fn(async (_src: Blob) => ({ width: w, height: h, close }));
  vi.stubGlobal('createImageBitmap', decode);
  const drawImage = vi.fn();
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation((() => ({ drawImage })) as never);
  vi.spyOn(HTMLCanvasElement.prototype, 'toBlob').mockImplementation(function (this: HTMLCanvasElement, cb: BlobCallback, type?: string) {
    expect(type).toBe('image/png');
    cb(encoded);
  });
  const atob = vi.spyOn(globalThis, 'atob');
  return { decode, close, drawImage, encoded, atob };
}

/** The longest text `atob` was asked to decode: the header's 44 characters at most, unless the whole figure was decoded. */
const longestAtob = (spy: { mock: { calls: unknown[][] } }): number => Math.max(0, ...spy.mock.calls.map((c) => String(c[0]).length));

describe('print figures: the four caps, one constant each (X2 P5.5, plan Global Constraints)', () => {
  it('the caps are the plan\'s numbers and the library\'s wire caps', () => {
    expect(PRINT_FIGURE_PNG_MAX_BYTES).toBe(1048576);
    expect(PRINT_FIGURE_SIDE_MAX_PX).toBe(2048);
    expect(PRINT_FIGURES_MAX).toBe(64);
    expect(PRINT_FIGURES_TOTAL_MAX_BYTES).toBe(16777216);
    expect(BRIDGE_LIMITS.printFigurePngMaxBytes).toBe(PRINT_FIGURE_PNG_MAX_BYTES);
    expect(BRIDGE_LIMITS.printFigureSideMaxPx).toBe(PRINT_FIGURE_SIDE_MAX_PX);
    expect(BRIDGE_LIMITS.printFiguresMax).toBe(PRINT_FIGURES_MAX);
    expect(BRIDGE_LIMITS.printFiguresTotalMaxBytes).toBe(PRINT_FIGURES_TOTAL_MAX_BYTES);
  });

  it('a PNG\'s size is read from its base64 text\'s length and padding, and non-base64 has none', () => {
    expect(PNG_B64_SIGNATURE).toBe(b64(pngOf(40)).slice(0, PNG_B64_SIGNATURE.length));
    for (const n of [33, 34, 35, 36, 1000, 1048576]) expect(pngSizeOfBase64(b64(pngOf(n)))).toBe(n);
    expect(pngSizeOfBase64('iVBORw0KGgo')).toBeNull();
    expect(pngSizeOfBase64('iVBO RW0=')).toBeNull();
    expect(pngSizeOfBase64('iVBORw0K-go=')).toBeNull();
    expect(pngSizeOfBase64('iVBORw0KGg===')).toBeNull();
    expect(pngSizeOfBase64('')).toBe(0);
  });
});

describe('print figures: checkFigurePng, in the plan\'s order', () => {
  it('print figures: non-PNG refused', async () => {
    const s = stubDecodeEncode();
    // A JPEG whose frame header declares a real 10 by 10 (the header reader reads JPEG too), so only the PNG signature refuses it.
    const jpeg = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xc0, 0x00, 0x11, 0x08, 0x00, 0x0a, 0x00, 0x0a, 0x03]), Buffer.alloc(36)]);
    expect(await checkFigurePng(b64(jpeg))).toEqual({ ok: false, why: 'not-png' });
    const gif = Buffer.concat([Buffer.from('GIF89a', 'ascii'), Buffer.from([10, 0, 10, 0]), Buffer.alloc(36)]);
    expect(await checkFigurePng(b64(gif))).toEqual({ ok: false, why: 'not-png' });
    // A PNG signature with no IHDR first is no PNG either; neither is text that is not base64.
    const noIhdr = pngOf(40);
    noIhdr.write('JUNK', 12, 'ascii');
    expect(await checkFigurePng(b64(noIhdr))).toEqual({ ok: false, why: 'not-png' });
    expect(await checkFigurePng(`${b64(pngOf(40)).slice(0, 20)}*${b64(pngOf(40)).slice(21)}`)).toEqual({ ok: false, why: 'not-png' });
    expect(await checkFigurePng('')).toEqual({ ok: false, why: 'not-png' });
    expect(s.decode).not.toHaveBeenCalled();
    expect(longestAtob(s.atob)).toBeLessThanOrEqual(44);
  });

  it('print figures: 1048575 and 1048576 bytes pass the size check, 1048577 refused before decode', async () => {
    const s = stubDecodeEncode();
    for (const n of [1048575, 1048576]) {
      const r = await checkFigurePng(b64(pngOf(n)));
      expect(r.ok, `${n} bytes`).toBe(true);
    }
    expect(s.decode).toHaveBeenCalledTimes(2);
    s.decode.mockClear();
    s.atob.mockClear();
    expect(await checkFigurePng(b64(pngOf(1048577)))).toEqual({ ok: false, why: 'too-large' });
    // Refused from the text's length: no decode, and no base64 decode of the figure (not even its header).
    expect(s.decode).not.toHaveBeenCalled();
    expect(s.atob).not.toHaveBeenCalled();
  });

  it('print figures: 2047 and 2048 px a side pass, 2049 refused before createImageBitmap', async () => {
    for (const [w, h] of [[2047, 10], [10, 2047], [2048, 2048]] as const) {
      const s = stubDecodeEncode(w, h);
      expect((await checkFigurePng(b64(pngOf(100, w, h)))).ok, `${w} by ${h}`).toBe(true);
      expect(s.decode).toHaveBeenCalledTimes(1);
      vi.restoreAllMocks();
      vi.unstubAllGlobals();
    }
    for (const [w, h] of [[2049, 10], [10, 2049], [2049, 2049]] as const) {
      const s = stubDecodeEncode(w, h);
      expect(await checkFigurePng(b64(pngOf(100, w, h))), `${w} by ${h}`).toEqual({ ok: false, why: 'too-wide' });
      expect(s.decode).not.toHaveBeenCalled();
      expect(longestAtob(s.atob)).toBeLessThanOrEqual(44);
      vi.restoreAllMocks();
      vi.unstubAllGlobals();
    }
  });

  it('print figures: a PNG declaring 4096 px is refused before createImageBitmap', async () => {
    // A PNG under 1 MiB whose IHDR declares 4096 by 4096: the decoder is never called, and the figure is never decoded from base64.
    const s = stubDecodeEncode(4096, 4096);
    const small = pngOf(2000, 4096, 4096);
    expect(small.length).toBeLessThan(PRINT_FIGURE_PNG_MAX_BYTES);
    expect(await checkFigurePng(b64(small))).toEqual({ ok: false, why: 'too-wide' });
    expect(s.decode).not.toHaveBeenCalled();
    expect(longestAtob(s.atob)).toBeLessThanOrEqual(44);
  });

  it('print figures: a decoded size that differs from the header refuses', async () => {
    const s = stubDecodeEncode(11, 10);
    expect(await checkFigurePng(b64(pngOf(100, 10, 10)))).toEqual({ ok: false, why: 'decode' });
    expect(s.decode).toHaveBeenCalledTimes(1);
    expect(s.close).toHaveBeenCalledTimes(1);
    expect(s.drawImage).not.toHaveBeenCalled();
    // A decoder that throws (a broken PNG) refuses the same way.
    vi.stubGlobal('createImageBitmap', vi.fn(async () => { throw new DOMException('broken', 'InvalidStateError'); }));
    expect(await checkFigurePng(b64(pngOf(100)))).toEqual({ ok: false, why: 'decode' });
  });

  it('print figures: the re-encoded bytes are the answer, never the frame\'s', async () => {
    const encoded = new Blob([Uint8Array.from([9, 9, 9])], { type: 'image/png' });
    const s = stubDecodeEncode(10, 10, encoded);
    const sent = pngOf(500);
    const r = await checkFigurePng(b64(sent));
    if (!r.ok) throw new Error(r.why);
    expect(r.blob).toBe(encoded);
    expect(r.blob.size).not.toBe(sent.length);
    expect(r).toMatchObject({ w: 10, h: 10 });
    // The bitmap is drawn on a console canvas of its own size and released.
    expect(s.drawImage).toHaveBeenCalledTimes(1);
    expect(s.close).toHaveBeenCalledTimes(1);
    // The decoder was handed the frame's bytes as a PNG blob, exactly once.
    const given = s.decode.mock.calls[0]?.[0] as Blob;
    expect(given.type).toBe('image/png');
    expect(new Uint8Array(await given.arrayBuffer())).toEqual(new Uint8Array(sent));
    // A canvas that gives no blob refuses.
    vi.spyOn(HTMLCanvasElement.prototype, 'toBlob').mockImplementation((cb: BlobCallback) => { cb(null); });
    expect(await checkFigurePng(b64(sent))).toEqual({ ok: false, why: 'decode' });
  });
});

describe('print figures: the run\'s caps, before any decode', () => {
  const fig = (i: number, n: number, png: string): { i: number; n: number; png: string } => ({ i, n, png });
  const SMALL = b64(pngOf(64));

  it('print figures: the 63rd and 64th accepted, the 65th refused', () => {
    let run: FigureRun = EMPTY_FIGURE_RUN;
    for (let i = 0; i < 64; i += 1) {
      const v = acceptFigure(run, fig(i, 64, SMALL));
      if (!v.ok) throw new Error(`figure ${i + 1}: ${v.why}`);
      run = v.run;
    }
    expect(run.n).toBe(64);
    expect(run.sizes.size).toBe(64);
    // A 65th: an index past the run's count, or a run that says it has 65.
    expect(acceptFigure(run, fig(64, 64, SMALL))).toEqual({ ok: false, why: 'place' });
    expect(acceptFigure(EMPTY_FIGURE_RUN, fig(64, 65, SMALL))).toEqual({ ok: false, why: 'count' });
    expect(acceptFigure(EMPTY_FIGURE_RUN, fig(0, 65, SMALL))).toEqual({ ok: false, why: 'count' });
    // One count a run: a figure that names another is refused.
    expect(acceptFigure(run, fig(3, 63, SMALL))).toEqual({ ok: false, why: 'place' });
    // Not a place at all.
    for (const [i, n] of [[-1, 4], [4, 4], [1.5, 4], [0, 0], [Number.NaN, 4]] as const) {
      expect(acceptFigure(EMPTY_FIGURE_RUN, fig(i, n, SMALL)), `${i} of ${n}`).toEqual({ ok: false, why: 'place' });
    }
  });

  it('print figures: 16777215 and 16777216 bytes in all accepted, one byte more refused before decode', () => {
    const full = b64(pngOf(1048576));
    const shortByOne = b64(pngOf(1048575));
    const one = (n: number, last: string): FigureRun => {
      let run: FigureRun = EMPTY_FIGURE_RUN;
      for (let i = 0; i < n; i += 1) {
        const v = acceptFigure(run, fig(i, 17, i === n - 1 ? last : full));
        if (!v.ok) throw new Error(`figure ${i + 1}: ${v.why}`);
        run = v.run;
      }
      return run;
    };
    // Below: sixteen figures, the last one byte shorter; at: sixteen of 1048576.
    expect(one(16, shortByOne).total).toBe(16777215);
    const at = one(16, full);
    expect(at.total).toBe(16777216);
    // Above: those sixteen and a seventeenth PNG of its own small size is refused by the total, while it is within its own cap.
    const tiny = b64(pngOf(33));
    expect(acceptFigure(at, fig(16, 17, tiny))).toEqual({ ok: false, why: 'over-total' });
    // The exact edge (review 4301 A3): sixteen figures 32 bytes short of the total cap, then a seventeenth that ends exactly at the cap
    // (32 bytes: the signature and zeros, which the run's checks take before any decode) is accepted, and one a byte longer (33) is
    // refused. So a comparison off by any number of bytes reds here.
    const short32 = one(16, b64(pngOf(1048576 - 32)));
    expect(short32.total).toBe(16777216 - 32);
    const sigAnd = (n: number): string => b64(Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), Buffer.alloc(n - 8)]));
    const atCap = acceptFigure(short32, fig(16, 17, sigAnd(32)));
    expect(atCap.ok && atCap.run.total).toBe(16777216);
    expect(acceptFigure(short32, fig(16, 17, sigAnd(33)))).toEqual({ ok: false, why: 'over-total' });
    // The latest copy of an index replaces the earlier in the total, so a reprint of one index does not count twice.
    const again = acceptFigure(at, fig(3, 17, shortByOne));
    expect(again.ok && again.run.total).toBe(16777215);
  });

  it('print figures: each figure\'s own cap, and the signature, before decode', () => {
    expect(acceptFigure(EMPTY_FIGURE_RUN, fig(0, 1, b64(pngOf(1048577))))).toEqual({ ok: false, why: 'too-large' });
    expect(acceptFigure(EMPTY_FIGURE_RUN, fig(0, 1, b64(Buffer.concat([Buffer.from('GIF89a'), Buffer.alloc(30)]))))).toEqual({ ok: false, why: 'not-png' });
    expect(acceptFigure(EMPTY_FIGURE_RUN, fig(0, 1, `${SMALL.slice(0, 20)}!${SMALL.slice(21)}`))).toEqual({ ok: false, why: 'not-png' });
    const v = acceptFigure(EMPTY_FIGURE_RUN, fig(0, 1, SMALL));
    expect(v).toMatchObject({ ok: true, bytes: 64 });
  });
});

describe('print figures: what Print waits for, and which figures print as pictures (printPlan.ts, L1)', () => {
  const figuresOf = (o: Partial<PrintFiguresState>): PrintSource => ({
    kind: 'markdown', text: 'x', ready: true,
    figures: { ask: () => null, pictures: new Map(), n: null, run: 0, settled: true, ...o },
  });

  it('print figures: Print waits for the run its press asked, never a settled left from an earlier run', () => {
    const ask = (): number | null => null;
    expect(figuresSettled(figuresOf({ ask, run: 1, settled: true }), null)).toBe(true);
    expect(figuresSettled(figuresOf({ ask, run: 1, settled: true }), { ask, run: 2 })).toBe(false);
    expect(figuresSettled(figuresOf({ ask, run: 2, settled: false }), { ask, run: 2 })).toBe(false);
    expect(figuresSettled(figuresOf({ ask, run: 2, settled: true }), { ask, run: 2 })).toBe(true);
    // A source with no frame's figures has nothing to wait for.
    expect(figuresSettled({ kind: 'markdown', text: 'x', ready: true }, { ask, run: 3 })).toBe(true);
    expect(figuresSettled({ kind: 'text', parts: ['x'], name: 'a.txt', at: 0 }, { ask, run: 3 })).toBe(true);
    expect(figuresSettled(null, { ask, run: 3 })).toBe(true);
  });

  it('print figures: figures under another ask are not the ones the press asked of, whatever their run number (review 4335 F2)', () => {
    const ask = (): number | null => null;
    const another = (): number | null => null;
    // A new text, or another body: its own figures, at the very run number asked and not settled, or settled; neither is waited for.
    expect(figuresSettled(figuresOf({ ask: another, run: 2, settled: false }), { ask, run: 2 })).toBe(true);
    expect(figuresSettled(figuresOf({ ask: another, run: 0, settled: true }), { ask, run: 2 })).toBe(true);
    // The same figures behind the ask (the body has not published it yet) are still the ones asked of: wait.
    expect(figuresSettled(figuresOf({ ask, run: 1, settled: true }), { ask, run: 2 })).toBe(false);
  });

  it('print figures: a picture prints only in its own figure\'s place: one part, the run\'s count the tree\'s, a blob: address', () => {
    const fig = (k: number): PrintNode => ({ t: 'el', n: 'figure', a: { className: ['mermaid-figure'] }, c: [{ t: 'text', v: `f${k}` }] });
    const nodes: PrintNode[] = [{ t: 'el', n: 'div', a: { className: ['docreader-print'] }, c: [fig(0), { t: 'el', n: 'p', a: {}, c: [] }, fig(1)] }];
    const part: PrintPart = { kind: 'tree', tree: { nodes } };
    const figs = (nodes[0] as Extract<PrintNode, { t: 'el' }>).c.filter((c) => c.t === 'el' && c.n === 'figure');
    const pictures = new Map([[0, 'blob:a'], [1, 'blob:b']]);
    const got = figurePicturesOf([part], figuresOf({ pictures, n: 2 }));
    expect([...got.entries()]).toEqual([[figs[0], 'blob:a'], [figs[1], 'blob:b']]);
    // Another count, two parts, a plain part, an address that is not blob:, or no frame figures: none.
    expect(figurePicturesOf([part], figuresOf({ pictures, n: 3 })).size).toBe(0);
    expect(figurePicturesOf([part, part], figuresOf({ pictures, n: 2 })).size).toBe(0);
    expect(figurePicturesOf([{ kind: 'plain', text: 'x', why: 'w' }], figuresOf({ pictures, n: 2 })).size).toBe(0);
    expect([...figurePicturesOf([part], figuresOf({ pictures: new Map([[0, 'data:image/png;base64,AA'], [1, 'blob:b']]), n: 2 })).values()]).toEqual(['blob:b']);
    expect(figurePicturesOf([part], { kind: 'markdown', text: 'x', ready: true }).size).toBe(0);
  });
});

describe('print figures: the reader body\'s figures hook (usePrintFigures, L4)', () => {
  const urlsMade = (): string[] => vi.mocked(URL.createObjectURL).mock.results.map((x) => x.value as string);
  const revoked = (): string[] => vi.mocked(URL.revokeObjectURL).mock.calls.map((c) => c[0] as string);
  const settle = async (): Promise<void> => { await act(async () => { await new Promise((r) => setTimeout(r, 0)); }); };
  const png = (k: number): string => b64(pngOf(64 + k));
  afterEach(() => {
    vi.mocked(URL.createObjectURL).mockClear();
    vi.mocked(URL.revokeObjectURL).mockClear();
  });

  it('print figures: the newest copy of an index wins by arrival, and the URL it replaced is revoked at the next ask, never at once', async () => {
    stubDecodeEncode();
    const h = renderHook(({ text }) => usePrintFigures(() => true, text), { initialProps: { text: 'a' } });
    let asked: number | null = null;
    act(() => { asked = h.result.current.state.ask(); });
    expect(asked).toBe(1);
    act(() => { h.result.current.onPrintFigure({ i: 0, n: 1, png: png(1) }); });
    await settle();
    const first = h.result.current.state.pictures.get(0);
    expect(first).toBe(urlsMade()[0]);
    expect(h.result.current.state).toMatchObject({ run: 1, n: 1, settled: true });
    // A second copy of the index: it replaces the first, whose URL stays alive (a print view may be loading it) until the next ask.
    act(() => { h.result.current.onPrintFigure({ i: 0, n: 1, png: png(2) }); });
    await settle();
    expect(h.result.current.state.pictures.get(0)).toBe(urlsMade()[1]);
    expect(revoked()).toEqual([]);
    act(() => { h.result.current.state.ask(); });
    expect(revoked()).toEqual([first]);
    // Two copies arriving together: the newer one's check is the one kept, though both were taken.
    act(() => {
      h.result.current.onPrintFigure({ i: 0, n: 1, png: png(3) });
      h.result.current.onPrintFigure({ i: 0, n: 1, png: png(4) });
    });
    await settle();
    await settle();
    expect(urlsMade()).toHaveLength(3);
    expect(h.result.current.state.pictures.get(0)).toBe(urlsMade()[2]);
  });

  it('print figures: a check of an earlier ask\'s run is dropped, and checks run one at a time', async () => {
    const s = stubDecodeEncode();
    let release: () => void = () => {};
    s.decode.mockImplementationOnce(() => new Promise((r) => { release = () => r({ width: 10, height: 10, close: vi.fn() }); }));
    const h = renderHook(() => usePrintFigures(() => true, 'a'));
    act(() => { h.result.current.state.ask(); });
    act(() => {
      h.result.current.onPrintFigure({ i: 0, n: 2, png: png(1) });
      h.result.current.onPrintFigure({ i: 1, n: 2, png: png(2) });
    });
    await settle();
    // The first figure's decode is held: the second has not been started (one at a time).
    expect(s.decode).toHaveBeenCalledTimes(1);
    // A new ask while the first figure is in its check: when that check ends, its answer belongs to an earlier run and is dropped.
    act(() => { h.result.current.state.ask(); });
    release();
    await settle();
    await settle();
    expect(URL.createObjectURL).not.toHaveBeenCalled();
    expect(h.result.current.state.pictures.size).toBe(0);
    expect(h.result.current.state).toMatchObject({ run: 2, settled: false });
  });

  it('print figures: a new text drops and revokes every picture, and so does the body going', async () => {
    stubDecodeEncode();
    const h = renderHook(({ text }) => usePrintFigures(() => true, text), { initialProps: { text: 'a' } });
    const askAtFirst = h.result.current.state.ask;
    act(() => { h.result.current.state.ask(); });
    act(() => { h.result.current.onPrintFigure({ i: 0, n: 2, png: png(1) }); h.result.current.onPrintFigure({ i: 1, n: 2, png: png(2) }); });
    await settle();
    await settle();
    expect(h.result.current.state.pictures.size).toBe(2);
    const shown = urlsMade();
    // One `ask` for the text's whole life: an ask and its figures keep it; a new text answers another, so Print can tell its press's
    // run belonged to the old one (review 4335 F2).
    const askOfA = h.result.current.state.ask;
    expect(askOfA).toBe(askAtFirst);
    h.rerender({ text: 'b' });
    expect(h.result.current.state.ask).not.toBe(askOfA);
    expect(h.result.current.state.pictures.size).toBe(0);
    expect(h.result.current.state.n).toBeNull();
    expect(revoked().sort()).toEqual([...shown].sort());
    act(() => { h.result.current.state.ask(); });
    act(() => { h.result.current.onPrintFigure({ i: 0, n: 1, png: png(3) }); });
    await settle();
    const last = h.result.current.state.pictures.get(0);
    expect(last).toBeDefined();
    h.unmount();
    expect(revoked()).toContain(last);
  });

  it('print figures: when no figure can come the run is settled at once, and a figure the run refuses is never checked', async () => {
    const s = stubDecodeEncode();
    const h = renderHook(() => usePrintFigures(() => false, 'a'));
    let asked: number | null = 0;
    act(() => { asked = h.result.current.state.ask(); });
    expect(asked).toBeNull();
    expect(h.result.current.state).toMatchObject({ run: 1, settled: true });
    act(() => { h.result.current.onPrintFigure({ i: 0, n: 65, png: png(1) }); });
    await settle();
    expect(s.decode).not.toHaveBeenCalled();
  });

  it('print figures: a check that throws, or a picture whose address cannot be made, is a refusal, and the figures after it still settle', async () => {
    // Faults injected here (review 4335 F3), none of them a frame's: a bitmap that cannot be let go makes the check itself throw, and
    // an address the browser will not make throws where the picture is kept. Neither may escape or stop the checks after it.
    const escaped: unknown[] = [];
    const onEscape = (e: unknown): void => { escaped.push(e); };
    process.on('unhandledRejection', onEscape);
    try {
      const s = stubDecodeEncode();
      const ok = async () => ({ width: 10, height: 10, close: vi.fn() });
      const stuck = vi.fn();
      stuck.mockImplementation(() => { throw new Error('release failed'); });
      const made = (): string[] => vi.mocked(URL.createObjectURL).mock.results.filter((x) => x.type === 'return').map((x) => x.value as string);
      const h = renderHook(() => usePrintFigures(() => true, 'a'));
      // Run 1: figure 0's check throws, figure 1's address cannot be made, figure 2 passes.
      s.decode.mockImplementationOnce(async () => ({ width: 10, height: 10, close: stuck }));
      vi.mocked(URL.createObjectURL).mockImplementationOnce(() => { throw new Error('no address'); });
      act(() => { h.result.current.state.ask(); });
      act(() => { for (let i = 0; i < 3; i += 1) h.result.current.onPrintFigure({ i, n: 3, png: png(i) }); });
      for (let k = 0; k < 4; k += 1) await settle();
      expect(s.decode).toHaveBeenCalledTimes(3);
      expect(stuck).toHaveBeenCalledTimes(1);
      expect(h.result.current.state).toMatchObject({ run: 1, n: 3, settled: true });
      expect([...h.result.current.state.pictures.keys()]).toEqual([2]);
      const kept = h.result.current.state.pictures.get(2);
      // Run 2: figure 2's next copy throws in its check. Like a refused copy, it leaves the picture its earlier copy made; the others pass.
      s.decode.mockImplementationOnce(ok).mockImplementationOnce(ok).mockImplementationOnce(async () => ({ width: 10, height: 10, close: stuck }));
      act(() => { h.result.current.state.ask(); });
      act(() => { for (let i = 0; i < 3; i += 1) h.result.current.onPrintFigure({ i, n: 3, png: png(10 + i) }); });
      for (let k = 0; k < 4; k += 1) await settle();
      expect(s.decode).toHaveBeenCalledTimes(6);
      expect(h.result.current.state).toMatchObject({ run: 2, n: 3, settled: true });
      expect(h.result.current.state.pictures.get(2)).toBe(kept);
      expect(h.result.current.state.pictures.size).toBe(3);
      // Every address made is let go when the body goes, and nothing escaped.
      h.unmount();
      expect(revoked().sort()).toEqual(made().sort());
      expect(escaped).toEqual([]);
    } finally {
      process.off('unhandledRejection', onEscape);
    }
  });
});

describe('print figures: the arrival pacing and the wait', () => {
  /** The frame's sends through the parent's token bucket (`BRIDGE_LIMITS`: a bucket of `bucketCapacity` refilled at
   *  `bucketRefillPerSecond`), at the times given (ms): how many it refuses, and when the last arrives. */
  function throughBucket(times: readonly number[]): { refused: number; lastMs: number } {
    let tokens: number = BRIDGE_LIMITS.bucketCapacity;
    let at = 0;
    let refused = 0;
    for (const t of times) {
      tokens = Math.min(BRIDGE_LIMITS.bucketCapacity, tokens + ((t - at) / 1000) * BRIDGE_LIMITS.bucketRefillPerSecond);
      at = t;
      if (tokens >= 1) tokens -= 1;
      else refused += 1;
    }
    return { refused, lastMs: times[times.length - 1] ?? 0 };
  }

  it('print figures: 64 figures sent at 16 a second all arrive within PRINT_WAIT_MS under BRIDGE_LIMITS', () => {
    // The spec's pace: 16 a second, one every 62.5 ms. About 4 s, none refused by the bucket.
    const spec = throughBucket(Array.from({ length: PRINT_FIGURES_MAX }, (_, k) => k * (1000 / 16)));
    expect(spec.refused).toBe(0);
    expect(spec.lastMs).toBeGreaterThan(3900);
    expect(spec.lastMs).toBeLessThan(PRINT_WAIT_MS);
    // The pace the library's frame keeps, measured in lab PRINT-L1: 12 figures a window of 1 100 ms (16 messages less the 4 kept
    // for copy, `frameWindowMs` plus 100), one every 44 ms within a window. About 5.9 s, none refused, inside the wait too.
    const measured: number[] = [];
    for (let k = 0; k < PRINT_FIGURES_MAX; k += 1) measured.push(Math.floor(k / 12) * 1100 + (k % 12) * 44);
    const lib = throughBucket(measured);
    expect(lib.refused).toBe(0);
    expect(lib.lastMs).toBeGreaterThan(5000);
    expect(lib.lastMs).toBeLessThan(PRINT_WAIT_MS);
  });
});
