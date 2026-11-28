// The reader layouts the console OFFERS (X2 P5.1, D-9177; review 4233, A2). Ring L1 policy: one constant, no import but the shared type.
//
// Two lists, two jobs, apart on purpose:
// - `READER_LAYOUTS` (`shared/docs.ts`) is the layouts that are KNOWN: the `ReaderLayout` type, the `?variant=` map, the page grammar
//   and a stored pref's reading all read it, and so do the `Record<ReaderLayout, …>` tables of bundles and stylesheets
//   (`reader/assets.ts`). A layout leaves it only when the build stops knowing the layout at all.
// - `READER_LAYOUTS_OFFERED` (this list) is the layouts a reader can CHOOSE: the Layout row's options and its lookup, the palette's Layout
//   commands and the mount decision (`policy.ts#readerMountLayout`, which passes over a layout that is not offered) read it.
//
// THIS IS THE ONE EDIT that holds a layout back: take its name out of this list and the row, the palette and every mount stop offering it,
// while no type, table or `?variant=` name changes. Today all five are offered, in the order the Layout row shows them (the order of
// `READER_LAYOUTS`). What holds the real list is the type, not `reader-layouts-offered.test.tsx` (that file mocks this module):
// `READER_LAYOUTS_OFFERED` is typed `readonly ReaderLayout[]`, so a name outside the known layouts does not compile, and
// `docs-layout-row.test.tsx`'s case "page details: the Layout row lists five layouts and a choice remounts the frame in it" reads the
// real list through the Layout row.
import type { ReaderLayout } from '../../../../shared/docs';

/** The layouts a reader can choose, in the order the Layout row and the palette show them. A subset of `READER_LAYOUTS`. */
export const READER_LAYOUTS_OFFERED: readonly ReaderLayout[] = ['default', 'classic', 'editorial', 'review', 'guided'];
