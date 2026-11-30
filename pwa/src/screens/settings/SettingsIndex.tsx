// Settings' index (settings spec §3.2, D-5503): six rows, one per section, then three diagnostic-style doors (Reader lab,
// Measure highlighting, and the Kit place at `/kit`, which has no "Go to" command). Every row has its icon, its name and its purpose line (the phone index) and is a link to
// `/settings/<id>`; only a section has a measured status line (`sectionStatus.ts`), and a diagnostic has none.
//
// THE ONE INDEX. Refined's phone page and narrow pane render it now (R2b1); Refined's desktop nav (R2c) and
// Instrument's list column (R3a) render this same component, so a section's name, status and order are said once.
// It reads only the frame's view (`SettingsDataProvider`) and this device's own choices; it imports no read.
//
// Each row is the door of its "Go to Settings › …" command (`commandDoor`, D-5469), so the row and the palette can
// never disagree about where a section is. The link keeps a real `href` for a new tab and a screen reader.
// The purpose line is visible here, so it is not repeated as the link's `title` (a screen reader would say it twice);
// R2c's desktop nav, which hides the line, is where a `title` belongs.
import { useEffect } from 'react';
import type { MouseEvent, ReactNode } from 'react';
import { AUTO, Icon, SKINS, SYSTEM, THEMES, Skeleton, cn, useNow, type IconName } from '@ccrc/ui';
import { commandDoor } from '../../command/door';
import { SETTINGS_INDEX_TEXT } from '../../fleet/settingsText';
import { SETTINGS_SECTIONS, type SettingsSectionId } from '../../lib/routes';
import { OVERLORD_PLACE } from '../../lib/places';
import { navigate } from '../../lib/router';
import { useSkinChoice } from '../../lib/skin';
import { useThemeChoice } from '../../lib/theme';
import { useOverlordShown, useOverlordStore } from '../../stores/overlord';
import type { SettingsView } from './SettingsDataProvider';
import { sectionStatus, type SectionStatus, type StatusTone } from './sectionStatus';
import './settings.css';

export const SECTION_ICON: Readonly<Record<SettingsSectionId, IconName>> = {
  updates: 'refresh-cw',
  appearance: 'palette',
  notifications: 'bell',
  automation: 'bot',
  security: 'shield',
  integrations: 'network',
  // The Overlord place's own door icon, so the section and the place are drawn alike (one definition).
  overlord: OVERLORD_PLACE.icon,
};

/** A status line's ink, from the measured token pairs on the page's ground. */
const TONE_CLASS: Readonly<Record<StatusTone, string>> = {
  calm: 'text-ink-secondary',
  attention: 'text-phosphor',
  amber: 'text-status-attention-text',
  red: 'text-status-dead-text',
};

/** The row the page came back from, so Back returns focus to it (`SettingsFrame`). */
export function indexRowOf(id: SettingsSectionId): HTMLElement | null {
  return document.querySelector<HTMLElement>(`.settings-index-row[data-section="${id}"]`);
}

type SettingsIndexRowProps = {
  readonly title: string;
  readonly href: string;
  readonly icon: IconName;
  readonly purpose: string;
} & (
  | { readonly kind: 'section'; readonly id: SettingsSectionId;
      /** A section is always the door of its "Go to" command. */
      readonly commandId: string;
      readonly current: boolean; readonly status: SectionStatus }
  | { readonly kind: 'diagnostic';
      readonly id: keyof typeof SETTINGS_INDEX_TEXT.diagnosticPurpose;
      /** The "Go to" command this row is the door of. A diagnostic whose page has no "Go to" (the Kit place, `/kit`, which is no
       *  page under a top route) names none and navigates to its `href` itself. */
      readonly commandId?: string }
);

/** One row of the index: a section (with its measured status) or a diagnostic page under Settings (no status, no
 *  `data-section`, so the six ordinary sections stay exactly countable). */
function SettingsIndexRow(p: SettingsIndexRowProps): ReactNode {
  const door = p.commandId === undefined ? { 'data-command': undefined, onClick: () => navigate(p.href) } : commandDoor(p.commandId);
  return (
    <a
      href={p.href}
      data-section={p.kind === 'section' ? p.id : undefined}
      data-diagnostic={p.kind === 'diagnostic' ? p.id : undefined}
      data-command={door['data-command']}
      aria-current={p.kind === 'section' && p.current ? 'page' : undefined}
      className="settings-index-row text-ink-primary no-underline"
      onClick={(e: MouseEvent<HTMLAnchorElement>) => {
        if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;   // a new tab or window keeps the href
        e.preventDefault();
        door.onClick();
      }}
    >
      <Icon name={p.icon} size={20} className="settings-index-icon text-ink-secondary" />
      <span className="settings-index-text">
        <span className="settings-index-name font-medium">{p.title}</span>
        <span className="settings-index-purpose text-meta text-ink-secondary">{p.purpose}</span>
        {p.kind === 'section' && (p.status.kind === 'skeleton' ? (
          <Skeleton lines={1} />
        ) : (
          <span className={cn('settings-index-status text-meta', TONE_CLASS[p.status.tone])} data-tone={p.status.tone}>
            {p.status.text}
          </span>
        ))}
      </span>
      <Icon name="chevron-right" size={16} className="settings-index-chevron text-ink-tertiary" />
    </a>
  );
}

export function SettingsIndex({ view, current = null }: {
  view: SettingsView | null; current?: SettingsSectionId | null;
}): ReactNode {
  // The CHOICE, as the Layout picker shows it (`SkinFieldset`), never the resolved skin: `useSkin` is app.tsx's alone.
  const skinChoice = useSkinChoice();
  const skin = skinChoice === AUTO ? 'Matches this device' : (SKINS.find((s) => s.id === skinChoice)?.label ?? skinChoice);
  const choice = useThemeChoice();
  const theme = choice === SYSTEM ? null : (THEMES.find((t) => t.id === choice)?.label ?? choice);
  const now = useNow(30_000);
  // The Overlord's row only under `overlord-v1` (plan question 9), its status from the Overlord store's one designation read.
  const overlordShown = useOverlordShown();
  const overlord = useOverlordStore((s) => s.designation);
  // The push state again whenever the index mounts, so a toggle on the Notifications page shows here after Back.
  const reread = view?.rereadPush;
  useEffect(() => { reread?.(); }, [reread]);

  return (
    <nav aria-label={SETTINGS_INDEX_TEXT.navLabel} className="settings-index">
      {SETTINGS_SECTIONS.filter((s) => s.id !== 'overlord' || overlordShown).map((s) => {
        const status = view === null ? { kind: 'skeleton' as const }
          : sectionStatus(s.id, view, { skin, theme, hostname: location.hostname, now, overlord });
        return (
          <SettingsIndexRow
            key={s.id}
            kind="section"
            id={s.id}
            title={s.title}
            href={`/settings/${s.id}`}
            commandId={`go-settings-${s.id}`}
            icon={SECTION_ICON[s.id]}
            purpose={SETTINGS_INDEX_TEXT.purpose[s.id]}
            current={current === s.id}
            status={status}
          />
        );
      })}
      <SettingsIndexRow
        kind="diagnostic"
        id="reader-lab"
        title="Reader lab"
        href="/settings/reader-lab"
        commandId="go-reader-lab"
        icon={SECTION_ICON.automation}
        purpose={SETTINGS_INDEX_TEXT.diagnosticPurpose['reader-lab']}
      />
      <SettingsIndexRow
        kind="diagnostic"
        id="measure-highlighting"
        title="Measure highlighting"
        href="/settings/measure-highlighting"
        commandId="go-measure-highlighting"
        icon={SECTION_ICON.automation}
        purpose={SETTINGS_INDEX_TEXT.diagnosticPurpose['measure-highlighting']}
      />
      {/* The Kit place (Kit W1 B1): a door beside the diagnostics, not a seventh counted section; no "Go to" command of its own. */}
      <SettingsIndexRow
        kind="diagnostic"
        id="kit"
        title="Kit"
        href="/kit"
        icon={SECTION_ICON.integrations}
        purpose={SETTINGS_INDEX_TEXT.diagnosticPurpose['kit']}
      />
    </nav>
  );
}
