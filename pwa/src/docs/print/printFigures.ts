// One drawn figure, checked and re-encoded for print (X2 P5.5; spec 2026-11-18 4.6 "In the console" and "The threat: frame-made bytes
// entering the console"; plan Task P5.5's interface). Ring L3: an adapter over the browser's image decoder and a console canvas; it
// decides nothing the pure checks do not (`figureRun.ts`, `range/rangePolicy.ts#imageHeaderDims`).
//
// `checkFigurePng(b64)` takes the base64 text of a PNG the sandboxed frame drew and, IN THIS ORDER, each step before any work the
// next one does:
//   1. the PNG signature, from the text's first characters: else `not-png`;
//   2. its size, from the text's length and padding (no decode), at most `PRINT_FIGURE_PNG_MAX_BYTES`: else `too-large` (a length
//      no base64 text has, or an alphabet that is not base64, is `not-png`);
//   3. its width and height from the IHDR header, read through P1.4's `imageHeaderDims` from the first 33 bytes alone (44 characters
//      of base64 decoded), each at most `PRINT_FIGURE_SIDE_MAX_PX`: else `too-wide` (no IHDR first: `not-png`);
//   4. only then, the whole text decoded and handed to the browser's image decoder (`createImageBitmap`); a decoder that refuses is
//      `decode`;
//   5. the decoded width and height against the header's: a difference is `decode`;
//   6. the bitmap drawn on a console canvas of its size and re-encoded as PNG (`toBlob`): no blob is `decode`.
// It answers the RE-ENCODED blob, so no chunk of the frame's file reaches the print view, only pixels; `objectUrls.ts` makes its
// `blob:` address. The bitmap is released on every path past step 4.
import { PRINT_FIGURE_PNG_MAX_BYTES, PRINT_FIGURE_SIDE_MAX_PX } from '../../lib/readerLimits';
import { pngBlob } from '../objectUrls';
import { b64Bytes, imageHeaderDims } from '../range/rangePolicy';
import { isBase64, PNG_B64_SIGNATURE, sizeOfBase64Length } from './figureRun';

export type FigureCheck =
  | { readonly ok: true; readonly blob: Blob; readonly w: number; readonly h: number }
  | { readonly ok: false; readonly why: 'not-png' | 'too-large' | 'too-wide' | 'decode' };

/** The base64 characters that hold a PNG's first 33 bytes: its signature and its whole IHDR chunk. */
const HEADER_CHARS = 44;

/** The decoded image, as much of it as the check reads. */
interface Bitmap { readonly width: number; readonly height: number; close(): void }

/** The bitmap drawn on a canvas of its own size and re-encoded as PNG; `null` when the canvas gives no blob. */
async function reencode(bmp: Bitmap): Promise<Blob | null> {
  const canvas = document.createElement('canvas');
  canvas.width = bmp.width;
  canvas.height = bmp.height;
  const ctx = canvas.getContext('2d');
  if (ctx === null) return null;
  ctx.drawImage(bmp as unknown as CanvasImageSource, 0, 0);
  const blob = await new Promise<Blob | null>((resolve) => { canvas.toBlob((b) => resolve(b), 'image/png'); });
  // Its pixels are in the blob now: the canvas lets them go at once rather than at its collection.
  canvas.width = 0;
  canvas.height = 0;
  return blob;
}

/** One figure, checked and re-encoded (see the header). Never throws. */
export async function checkFigurePng(b64: string): Promise<FigureCheck> {
  if (typeof b64 !== 'string' || !b64.startsWith(PNG_B64_SIGNATURE)) return { ok: false, why: 'not-png' };
  const size = sizeOfBase64Length(b64);
  if (size === null) return { ok: false, why: 'not-png' };
  if (size > PRINT_FIGURE_PNG_MAX_BYTES) return { ok: false, why: 'too-large' };
  if (!isBase64(b64)) return { ok: false, why: 'not-png' };
  const head = b64Bytes(b64.slice(0, HEADER_CHARS));
  const dims = head === null ? null : imageHeaderDims(head);
  if (dims === null) return { ok: false, why: 'not-png' };
  if (dims.w > PRINT_FIGURE_SIDE_MAX_PX || dims.h > PRINT_FIGURE_SIDE_MAX_PX) return { ok: false, why: 'too-wide' };
  const bytes = b64Bytes(b64);
  if (bytes === null || bytes.length !== size) return { ok: false, why: 'not-png' };
  let bmp: Bitmap;
  try {
    bmp = await createImageBitmap(pngBlob(bytes));
  } catch {
    return { ok: false, why: 'decode' };
  }
  try {
    if (bmp.width !== dims.w || bmp.height !== dims.h) return { ok: false, why: 'decode' };
    const blob = await reencode(bmp);
    return blob === null ? { ok: false, why: 'decode' } : { ok: true, blob, w: dims.w, h: dims.h };
  } catch {
    return { ok: false, why: 'decode' };
  } finally {
    bmp.close();
  }
}
