// Settings › Debug (polish wave 214; the Debug section's design note, §2): what the operator does not need to run
// the fleet, but ccrc's own development does. Five cards, moved here whole, in the note's order: Shadow lanes (with its replay
// quiz block), Test box and Work in transcript folders (from Automation), Box settings (from Updates) and Permission prompts
// (M38, from Security); then two doors, Reader lab and Measure highlighting, which keep their own routes and their
// "Go to Settings › …" commands. Each card keeps its component, its words and its reads: only the page that mounts it changed,
// and it is mounted here alone (one instance, never two).
//
// Reads: Test box and Box settings take the frame's one view (`SettingsDataProvider`), as they did on their old pages, so the
// index and this page never read twice; Shadow lanes, Work in transcript folders and Permission prompts read what they read
// before (their own door, the shell's health poll, their own route). The page's `<h2>` is the frame's; each card's title is
// an `<h3>`. The cards keep their heads under the section keys they were written under in `SETTINGS_CARDS`, because the
// components read them there and a moved key would be a rename with no change for anyone.
import type { ReactNode } from 'react';
import { Section } from '@ccrc/ui';
import { ApprovalCensusSection } from '../../fleet/ApprovalCensusSection';
import { BoxSettingsCard } from '../../fleet/BoxSettingsCard';
import { SETTINGS_CARDS, SETTINGS_INDEX_TEXT } from '../../fleet/settingsText';
import { ShadowLanesSection } from '../../fleet/ShadowLanesSection';
import { TestBoxSection } from '../../fleet/TestBoxSection';
import { fleetRowsOf } from '../../fleet/testboxAdminWords';
import { TranscriptWorkSection } from '../../fleet/TranscriptWorkSection';
import type { SettingsView } from './SettingsDataProvider';
import { SECTION_ICON, SettingsIndexRow } from './SettingsIndex';

/** The two measurement pages Debug opens, in the note's order: each a door to its own route, by its own "Go to" command. */
export const DEBUG_DOORS = [
  { id: 'reader-lab', title: 'Reader lab', href: '/settings/reader-lab', commandId: 'go-reader-lab' },
  { id: 'measure-highlighting', title: 'Measure highlighting', href: '/settings/measure-highlighting', commandId: 'go-measure-highlighting' },
] as const satisfies readonly { id: keyof typeof SETTINGS_INDEX_TEXT.diagnosticPurpose; title: string; href: string; commandId: string }[];

export function DebugSection({ view }: { view: SettingsView }): ReactNode {
  const nodes = view.updates.view?.nodes ?? null;
  const box = SETTINGS_CARDS.updates.boxSettings;
  return (
    <>
      <ShadowLanesSection />
      <TestBoxSection poll={view.testbox} fleetRows={fleetRowsOf(view.updates.view?.nodes)} onFleetChanged={view.updates.reload} />
      <TranscriptWorkSection />
      {/* D-6917: the nodes of the frame's one /api/updates poll, as on Updates; a fleet with no node (or no view yet) has no card. */}
      {nodes !== null && nodes.length > 0 && (
        <Section level={3} scope={box.scope} title={box.title} purpose={box.purpose} data-card="boxSettings">
          <BoxSettingsCard nodes={nodes} />
        </Section>
      )}
      <ApprovalCensusSection />
      <div className="settings-index settings-debug-doors" data-debug-doors="">
        {DEBUG_DOORS.map((d) => (
          <SettingsIndexRow
            key={d.id}
            kind="diagnostic"
            id={d.id}
            title={d.title}
            href={d.href}
            commandId={d.commandId}
            icon={SECTION_ICON.debug}
            purpose={SETTINGS_INDEX_TEXT.diagnosticPurpose[d.id]}
          />
        ))}
      </div>
    </>
  );
}
