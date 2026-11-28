// The library's print stylesheet (X2 P5.5; spec 4.6 row PR11), as the bundle carries it. Ring L3: one asset of the shared renderer
// library, read as an inert text (`?raw`), never run and never fetched at run time. Every rule of it is scoped under
// `.docreader-print`, the one root the library's print mode writes, so it styles nothing else on a page; `PrintView` draws it beside
// the print view in the print root only.
//
// It is the one home of this one library asset (`pwa/test/docs-scans.test.ts`, M8.10's homes): the reader's frame assets live in
// `reader/assets.ts`, which only `ReaderFrame.tsx` loads, lazily; the print view mounts synchronously at `beforeprint`, so its sheet
// cannot wait for that loader and is carried with the print view itself (about 4 KB).
import sheet from '@synapsium-labs/pinax-lib/assets/print.css?raw';

/** The text of the library's `assets/print.css`. */
export const PRINT_SHEET: string = sheet;
