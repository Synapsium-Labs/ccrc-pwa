// Settings › Integrations › Pages that remember (docs interactive pages, plan M2b.5; design §6.5, amended 2026-12-07): the card
// after the two Docs cards. It lists every page that keeps something, one row a page, with Clear on a row and Clear all, and it
// draws no key and no value: the list carries none (design §6.2), and what a page keeps is the page's own text, which the
// console does not draw. Its sentences are `memoryWords.ts`'s; this file draws them and acts on the two doors.
//
// A READ IS THE LIST OR A FAILED READ. Both doors answer `{status, body}` and never reject (`api.ts#pageMemory`); the list's shape
// and each row's address are decided in `memoryPlace.ts` (`pageMemoryListOf`, `cardRowHref`), and a failed read shows Retry, never
// an empty list. Every sentence is `memoryWords.ts`'s. Ring L4: this file draws and calls, and decides nothing.
import { useCallback, useEffect, useState } from 'react';
import type { ReactNode } from 'react';
import { Button, QC_ACTIONS, Section, Sheet, TextLink } from '@overlord/ui';
import type { PageMemoryClear, PageMemoryList, PageMemoryListRow } from '../../../../shared/pageMemory';
import { cardRowHref, pageMemoryClearedOf, pageMemoryListOf } from '../../docs/mockup/memoryPlace';
import {
  CARD_CLEAR_ALL, CARD_CLEAR_FAILED, CARD_DARK, CARD_EMPTY, CARD_FOLDERS_UNCHECKED, CARD_INTRO, CARD_READ_FAILED, CARD_READING,
  CARD_RETRY, CARD_TITLE, cardDarkFolders, cardFooter, cardRowFacts, cardRowName, clearAllSheet, clearSheet, type SheetWords,
} from '../../docs/mockup/memoryWords';
import { formatAge } from '../../fleet/formatReset';
import { SETTINGS_SCOPE, ResultLine, useResultLine } from '../../fleet/settingsText';
import { api } from '../../lib/api';
import { onAuthRegained } from '../../lib/auth';
import { useTabLink } from '../../lib/useTabLink';

/** The two doors the card calls, which a test replaces. */
export interface PagesThatRememberApi {
  listPageMemory(): Promise<{ readonly status: number | null; readonly body: unknown }>;
  clearPageMemory(form: PageMemoryClear): Promise<{ readonly status: number | null; readonly body: unknown }>;
}

type Slot = { readonly s: 'loading' } | { readonly s: 'ok'; readonly list: PageMemoryList } | { readonly s: 'failed' };
type Asking = { readonly row: PageMemoryListRow | null };

export function PagesThatRememberSection({ memoryApi = api }: { memoryApi?: PagesThatRememberApi }): ReactNode {
  const [slot, setSlot] = useState<Slot>({ s: 'loading' });
  const [nonce, setNonce] = useState(0);
  const [asking, setAsking] = useState<Asking | null>(null);
  const [busy, setBusy] = useState(false);
  const result = useResultLine();
  const link = useTabLink();

  useEffect(() => {
    let live = true;
    void memoryApi.listPageMemory().then((call) => {
      if (!live) return;
      const list = pageMemoryListOf(call.status, call.body);
      setSlot(list === null ? { s: 'failed' } : { s: 'ok', list });
    });
    return () => { live = false; };
  }, [memoryApi, nonce]);
  const reread = useCallback(() => setNonce((n) => n + 1), []);
  // A sign-in again reads the list again: it was refused (or never read) while this device had no session.
  useEffect(() => onAuthRegained(reread), [reread]);

  const retry = (): void => { setSlot({ s: 'loading' }); reread(); };

  const confirm = (): void => {
    if (asking === null || busy) return;
    const form: PageMemoryClear = asking.row === null ? { all: true } : { handles: [asking.row.handle] };
    setBusy(true);
    result.clear();
    void memoryApi.clearPageMemory(form).then((call) => {
      if (pageMemoryClearedOf(call.status, call.body)) reread(); else result.say(CARD_CLEAR_FAILED, 'refusal');
    }).finally(() => { setBusy(false); setAsking(null); });
  };

  const now = Date.now();
  let body: ReactNode;
  if (slot.s === 'loading') body = <p className="settings-note" data-page-memory="loading">{CARD_READING}</p>;
  else if (slot.s === 'failed') {
    body = (
      <>
        <p className="settings-note" data-page-memory="failed">{CARD_READ_FAILED}</p>
        <Button variant="ghost" size="fit" onClick={retry}>{CARD_RETRY}</Button>
      </>
    );
  } else {
    const { rows, folderPages, foldersUnchecked } = slot.list;
    const dark = folderPages !== undefined;
    const sheet: SheetWords | null = asking === null ? null : asking.row === null ? clearAllSheet : clearSheet(asking.row.keys);
    body = (
      <>
        {dark && <p className="settings-note" data-page-memory="dark">{CARD_DARK}</p>}
        {dark && folderPages > 0 && <p className="settings-note" data-page-memory="dark-folders">{cardDarkFolders(folderPages)}</p>}
        {rows.length === 0
          ? <p className="settings-note" data-page-memory="empty">{CARD_EMPTY}</p>
          : (
            <>
              <Button variant="ghost" size="fit" disabled={busy} onClick={() => setAsking({ row: null })}>{CARD_CLEAR_ALL}</Button>
              <ul className="linear-list" data-page-memory="list">
                {rows.map((r) => {
                  const href = cardRowHref(r);
                  const name = cardRowName(r);
                  return (
                    <li key={r.handle} data-handle={r.handle}>
                      {href === null ? <strong>{name}</strong> : <TextLink {...link(href)}>{name}</TextLink>}{' '}
                      <Button variant="ghost" size="fit" disabled={busy} onClick={() => setAsking({ row: r })}>{clearSheet(r.keys).confirm}</Button>
                      <p className="settings-note">{cardRowFacts(r, formatAge(r.savedAt === null ? null : Math.floor((now - r.savedAt) / 1000)))}</p>
                    </li>
                  );
                })}
              </ul>
            </>
          )}
        {foldersUnchecked === true && rows.some((r) => r.project === undefined) && (
          <p className="settings-note" data-page-memory="folders-unchecked">{CARD_FOLDERS_UNCHECKED}</p>
        )}
        <p className="settings-note" data-page-memory="footer">{cardFooter(rows.reduce((sum, r) => sum + r.bytes, 0))}</p>
        {sheet !== null && (
          <Sheet
            open
            onClose={busy ? () => {} : () => setAsking(null)}
            title={sheet.text}
            footer={(
              <div className={QC_ACTIONS}>
                <Button variant="danger" disabled={busy} onClick={confirm}>{sheet.confirm}</Button>
                <Button variant="ghost" disabled={busy} onClick={() => setAsking(null)}>{sheet.keep}</Button>
              </div>
            )}
          >
            {/* The question is the sheet's title, as the design writes it; there is no body under it. */}
            {null}
          </Sheet>
        )}
      </>
    );
  }

  return (
    <Section level={3} scope={SETTINGS_SCOPE.box} title={CARD_TITLE} purpose={CARD_INTRO} data-page-memory="section">
      {body}
      <ResultLine line={result.line} />
    </Section>
  );
}
