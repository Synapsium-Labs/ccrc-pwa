// Instrument's parts (D-5469; W2 Task S9, D-5472). At desk widths: the top bar across the frame's first row, with the desk's
// doors in it (desk-nav Task A, D-8100), the list column beside the detail, and the status bar along the foot. On a phone the frame mounts only the list
// column, today's fleet screen, until S11's phone parts. S10 to S12 fill the rest. Composed from shared modules
// only; never from Refined's directory (`skin-boundary.test.ts`, from S4a).
import { INSTRUMENT } from '@overlord/ui';
import { PhoneBar } from '../PhoneBar';
import type { SkinSet } from '../types';
import { FleetTable } from './FleetTable';
import { ListColumn } from './ListColumn';
import { PhoneFab } from './PhoneFab';
import { StatusBar } from './StatusBar';
import { TopBar } from './TopBar';
import './instrument.css';

export const INSTRUMENT_SET: SkinSet = {
  id: INSTRUMENT,
  frameClass: 'ins-frame',
  Bar: TopBar,
  Banners: null,
  Nav: ListColumn,
  FleetList: FleetTable,
  // Today's head on a phone until S11's phone parts; the round `+` is `PhoneFab`, below 900 only (T2b).
  Head: null,
  Fab: PhoneFab,
  SessionChrome: null,
  // No row part and no run fold until S14's log rows (D-5475): an item renders as today, and a tool-activity row is the
  // shared `ToolActivityRow`, which opens into the plain entries.
  TranscriptRow: null,
  Inspector: null,
  StatusBar,
  // Desktop-polish PL10 (D-7952): the shared bottom bar of the console's places, below 900 and outside a session.
  PhoneNav: PhoneBar,
  transcriptGrouping: 'none',
  // Desktop polish wave 168: each stretch of a turn's tool activity reads as one collapsed row.
  toolActivity: 'stretches',
};
