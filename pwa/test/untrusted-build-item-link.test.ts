// The untrusted-build item's control (approvals PR 2, review 2752 F4). The item carries no door of its own: its first step
// names `UNTRUSTED_BUILD_SETTINGS_PATH`, and the console draws a routed path in an item's text as a link (`linkRuns`), so the
// step opens Settings' Debug section, whose Test box build list holds the build's row and its Capture again (Automation held
// the Test box until polish wave 214; `settings-debug.test.tsx` renders the path and finds the Test box card on it, so moving
// the card again reds that case). The server's step (`server/src/coord/untrustedBuildItem.ts`) is pinned by its own cases;
// this pins that the console links it.
import { describe, expect, it } from 'vitest';
import { UNTRUSTED_BUILD_SETTINGS_PATH } from '../../shared/ledgers';
import { linkRuns } from '../src/ledgers/ledgerLinks';
import { matchRoute } from '../src/lib/routes';

describe('the untrusted-build item\'s step links Settings', () => {
  it('the path is Settings\' Debug section, a routed page', () => {
    expect(UNTRUSTED_BUILD_SETTINGS_PATH).toBe('/settings/debug');
    expect(matchRoute(UNTRUSTED_BUILD_SETTINGS_PATH)?.route.id).toBe('settings-debug');
  });
  it('the item\'s step draws it as an in-console link', () => {
    const step = `Open ${UNTRUSTED_BUILD_SETTINGS_PATH} and find Claude Code 2.1.330 in the Test box's build list on the Debug page.`;
    expect(linkRuns(step, null)).toEqual([
      { kind: 'text', text: 'Open ' },
      { kind: 'link', text: '/settings/debug', href: '/settings/debug', external: false },
      { kind: 'text', text: ' and find Claude Code 2.1.330 in the Test box\'s build list on the Debug page.' },
    ]);
  });
});
