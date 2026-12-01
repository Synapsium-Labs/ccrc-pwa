// Refined's parts (D-5469, W2 Task S2b). S2b placed today's shell in both sets; S4b to S8 replace them with Refined's
// own parts: from S4b the desk bar is the app bar, the banners span the frame under it, and the sidebar is the fleet
// column without the doors and banners the bar now holds. Composed from shared
// modules only; never from Instrument's directory (`skin-boundary.test.ts`, from S4a).
import type { ReactNode } from 'react';
import { REFINED } from '@ccrc/ui';
import { UpdateIndicator } from '../../fleet/UpdateIndicator';
import { FleetColumn } from '../../screens/FleetColumn';
import { FleetBanners } from '../../screens/FleetScreen';
import { PhoneBar } from '../PhoneBar';
import type { SkinSet } from '../types';
import { AppBar } from './AppBar';
import { NewFab } from './NewFab';
import { PhoneHeader } from './PhoneHeader';
import { SessionChrome } from './SessionChrome';
import { TranscriptRow } from './TranscriptRow';
import './refined.css';

/** The sidebar (W2 Task S4b): today's fleet column, whose doors and banners the bar holds at a desk. S6 redesigns it.
 *  Both flags are off here since the column's one `barHoldsChrome` split in two (W2 desk polish T2e, D-6335). */
function Sidebar(): ReactNode {
  return <FleetColumn headChrome={false} banners={false} />;
}

/** The banners under the bar at a desk (D-6327, ruled departure `refined-desk-indicator-in-a-row-under-the-bar`): the
 *  fleet's banner stack, then the quiet update line as one full-width row, in the same form as the phone row. The halt
 *  and every alert keep their place above it. The frame mounts this part at a desk only, so there is one instance per
 *  width with no media query here. */
function RefinedBanners(): ReactNode {
  return (
    <>
      <FleetBanners />
      <UpdateIndicator form="row" />
    </>
  );
}

export const REFINED_SET: SkinSet = {
  id: REFINED,
  frameClass: 'ref-frame',
  // W2 Task S4b (D-5471): the app bar, the banners under it, and the sidebar.
  Bar: AppBar,
  Banners: RefinedBanners,
  Nav: Sidebar,
  FleetList: null,
  // W2 Task S5 (D-5471): the phone's header, its readout and gauges, and the extended `+ New`.
  Head: PhoneHeader,
  Fab: NewFab,
  // W2 Task S7c (D-5471): the short header and its one chip rail.
  SessionChrome,
  // W2 Task S13b (D-5475): a run of tool entries reads as one plain-language row.
  TranscriptRow,
  // W2 Task S8 (D-5474) placed the shared sections in a 320 rail at >=1600 here. The session overview card (plan wave B)
  // holds them in the session pane at every desk width instead, in both skins, so Refined places no inspector; the rail's
  // file stands until wave F retires the slot.
  Inspector: null,
  StatusBar: null,
  // Desktop-polish PL10 (D-7952): the shared bottom bar of the console's places, below 900 and outside a session.
  PhoneNav: PhoneBar,
  transcriptGrouping: 'tool-runs',
  // Desktop polish wave 168: each stretch of a turn's tool activity reads as one collapsed row.
  toolActivity: 'stretches',
};
