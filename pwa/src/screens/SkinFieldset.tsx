// Settings → Appearance → Layout: the skin picker (D-5096), and under it the
// line that names the fonts and their licence (D-5095).
//
// THREE CHOICES (spec §7): Match this device, then the catalogue in its own
// order, a preview (none today) marked as one — the same three the palette's
// "Switch layout" offers (command/commands.ts). The catalogue is @overlord/ui's;
// this file never names a skin.
//
// IT SHOWS THE CHOICE, NOT THE SKIN. AUTO is a stored choice that resolves to
// a skin; the picker shows the choice (`useSkinChoice()`), so a desk on AUTO
// sees "Match this device" checked rather than whatever AUTO gave it. That is
// why this reads `useSkinChoice()` and not `useSkin()`, which answers with the
// resolution: `skin-identity.test.ts`'s useSkin registry stays empty.
//
// IT FOLLOWS A CHOICE MADE ELSEWHERE (D-5096). The palette's "Switch layout"
// calls `setSkin` from any screen; the radios read lib/skin.ts's store rather
// than a copy taken at mount, so the checked row is never stale and "Match
// this device" can be picked straight back.
//
// APPLY, THEN REMEMBER. `setSkin` stamps before it writes, so storage that
// throws (a private window, a preview) still leaves the pick on screen for
// the session; the radio follows the store, not a storage read, so it stays
// on the pick too. Switching re-renders in place: before W2 a skin is tokens
// only, so nothing remounts (spec §5.4), and the theme is a different axis.
//
// THE LICENCE LINE IS NOT YET A LINK (D-5459). The plan links it to
// `/licenses/Geist-OFL.txt` in a new tab. An `<a href>` is a hand-drawn
// control to `control-census.test.ts`, which must register it, and @overlord/ui
// has no link primitive; that census is frozen while #402 is in flight
// (#402 edits it), so the anchor and its entry land after #402 merges. Until
// then the line names the faces and the licence, and the build still ships the
// notice beside the app (Task 7, `fonts.test.ts`).
import type { ReactNode } from 'react';
import { AUTO, INSTRUMENT, SKINS } from '@overlord/ui';
import { setSkin, useSkinChoice } from '../lib/skin';
import { AppearanceFieldset, AppearanceRow } from './AppearanceRow';

/** "Match this device", in words true to THIS build: Instrument at a desk with
 *  a mouse, Refined on a phone or a tablet (D-5096). Were Instrument a preview
 *  again, the device rule would give Refined everywhere, and the note says so
 *  rather than promising a desk layout nobody gets. */
function matchDeviceNote(): string {
  const instrument = SKINS.find((s) => s.id === INSTRUMENT);
  return instrument !== undefined && !instrument.preview
    ? 'Instrument at a desk with a mouse; Refined on a phone or a tablet.'
    : 'Refined on every device while Instrument is a preview; Instrument at a desk once it lands.';
}

export function SkinFieldset(): ReactNode {
  const current = useSkinChoice();
  const choices = [
    { id: AUTO, label: 'Match this device', note: matchDeviceNote() },
    ...SKINS.map((s) => ({ id: s.id, label: s.preview ? `${s.label} (preview)` : s.label, note: s.note })),
  ];

  return (
    <>
      <AppearanceFieldset legend="Layout" command="switch-layout">
        {choices.map((c) => (
          <AppearanceRow key={c.id} choice={c} current={current} onPick={setSkin} group="settings-skin" />
        ))}
      </AppearanceFieldset>
      {/* Unlinked until #402 frees the control census (D-5459). */}
      <p className="settings-note mb-3">Fonts: Geist and Geist Mono, SIL Open Font License 1.1.</p>
    </>
  );
}
