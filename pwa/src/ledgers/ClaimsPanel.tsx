// The Runs & claims tab's Claims panel (desktop polish wave 235; spec 2026-12-03 §4; plan 2026-12-05 §4). Ring L4: it draws what
// `claimsTable.ts` decided, with its words from `runsClaimsWords.ts`, and owns the Break confirmation.
//
// BREAK. An active claim's Break opens a confirmation that names the claim, its holder, its first path (and how many more) and its
// run. Break there calls the operator's break door once (`api.breakClaim`). On success the sheet closes, the panel's polite status
// says "Claim #N broken" and the panel re-reads; the project read carries live and recently lapsed claims only, so the broken row
// leaves the list. A 2xx the console cannot read says the break may have landed, and the panel re-reads the same way. A refusal
// stays in the sheet as one plain sentence (`breakRefusalOf`), never a bare code, and the panel re-reads after it too, so a claim
// that lapsed while the sheet was open reads lapsed and loses its Break.
//
// THE FOCUS (review 5045 F4). A settled break puts the focus on the panel's heading, and so does closing the sheet once its opener
// has left the list (a refusal that took the row away): never the page. The sheet's own give-back, and the dialog library's on the
// next task, go to the opener first, so the panel moves the focus after both.
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Button, MONO_PATH, Sheet, cn } from '@overlord/ui';
import type { ClaimSummary } from '../../../shared/api';
import { api } from '../lib/api';
import { GHOST_ANCHOR } from '../lib/ghostAnchor';
import { inAppClick } from '../fleet/settingsText';
import { runPath, sessionPath } from '../lib/routes';
import type { ProgrammeClaim } from './claimsTable';
import { SheetActions } from './ProgrammeHeader';
import { FailedLine } from './RunsPanel';
import {
  BREAK_WORD, CLAIMS_FAILED, CLAIMS_HEADING, CLAIM_COLUMNS, NO_CLAIMS, breakLabel, breakMaybeLandedWords, breakQuestion,
  breakRefusalOf, breakSentence, claimBrokenWords, openRunLabel,
} from './runsClaimsWords';
import { toneOf } from './stateTone';

/** Breaks one claim (`api.breakClaim`): its answer, `unreadable` for a 2xx with no readable body; a test passes its own. */
export type BreakClaim = (id: number) => Promise<unknown>;
const breakClaim: BreakClaim = (id) => api.breakClaim(id);

/** The claims read as the panel draws it: not answered yet, failed, or this programme's rows. */
export type ClaimsView = 'reading' | 'failed' | readonly ProgrammeClaim[];

/** How a break settled: the door answered, or its 2xx could not be read. */
type Settled = 'broken' | 'maybe';

function BreakSheet({ claim, onClose, onSettled, onRefused, call }: {
  claim: ClaimSummary | null; onClose: () => void; onSettled: (id: number, how: Settled) => void; onRefused: () => void; call: BreakClaim;
}): ReactNode {
  const [busy, setBusy] = useState(false);
  const [refusal, setRefusal] = useState<string | null>(null);
  const mounted = useRef(true);
  useEffect(() => { mounted.current = true; return () => { mounted.current = false; }; }, []);
  useEffect(() => { setRefusal(null); setBusy(false); }, [claim?.id]);
  if (claim === null) return null;
  const submit = async (): Promise<void> => {
    setBusy(true);
    setRefusal(null);
    try {
      const answer = await call(claim.id);
      if (!mounted.current) return;
      onSettled(claim.id, answer === 'unreadable' ? 'maybe' : 'broken');
    } catch (err) {
      if (!mounted.current) return;
      setRefusal(breakRefusalOf(err));
      onRefused();
    } finally {
      if (mounted.current) setBusy(false);
    }
  };
  return (
    <Sheet open onClose={onClose} title={breakQuestion(claim.id)}>
      {/* The header's sheet rules (`.ph-sheet`, programmeWork.css): one look for the screen's confirmations. */}
      <form className="ph-sheet" data-sheet="break" onSubmit={(ev) => { ev.preventDefault(); void submit(); }}>
        <p className="ph-consequence">{breakSentence(claim)}</p>
        {refusal !== null && <p className="ph-refusal" role="alert">{refusal}</p>}
        <SheetActions onCancel={onClose} act={BREAK_WORD} variant="danger" disabled={busy} />
      </form>
    </Sheet>
  );
}

export function ClaimsPanel({ claims, sessionIds, onReload, call = breakClaim }: {
  claims: ClaimsView;
  /** The fleet's session ids, so a holder in the fleet frame links its session. */
  sessionIds: ReadonlySet<string>;
  onReload: () => void;
  call?: BreakClaim;
}): ReactNode {
  const [target, setTarget] = useState<ClaimSummary | null>(null);
  const [said, setSaid] = useState('');
  const heading = useRef<HTMLHeadingElement>(null);
  /** Set when the sheet closes: `true` puts the focus on the heading whatever holds it, `false` only when the page holds it. */
  const refocus = useRef<boolean | null>(null);
  const close = (): void => { refocus.current ??= false; setTarget(null); };
  const settled = (id: number, how: Settled): void => {
    setSaid(how === 'broken' ? claimBrokenWords(id) : breakMaybeLandedWords(id));
    refocus.current = true;
    onReload();
    setTarget(null);
  };
  useEffect(() => {
    if (target !== null || refocus.current === null) return undefined;
    const always = refocus.current;
    refocus.current = null;
    // After the sheet's give-back and the dialog library's (a task later), so this placement is the last.
    const t = setTimeout(() => {
      const active = document.activeElement;
      const dropped = active === null || active === document.body || !active.isConnected;
      if (always || dropped) heading.current?.focus({ preventScroll: true });
    }, 0);
    return () => clearTimeout(t);
  }, [target]);
  return (
    <section className="pv-card prc-claims" aria-label={CLAIMS_HEADING} data-testid="programme-claims">
      <h2 className="pv-h" ref={heading} tabIndex={-1}>{CLAIMS_HEADING}</h2>
      <p className="prc-said" role="status">{said}</p>
      {claims === 'reading' ? null
        : claims === 'failed'
          ? <FailedLine text={CLAIMS_FAILED} onRetry={onReload} />
          : claims.length === 0
            ? <p className="pv-none">{NO_CLAIMS}</p>
            : (
              <ul className="prc-claim-list">
                {claims.map(({ claim, word, expiry, breakable }) => (
                  <li key={claim.id} className="prc-claim" data-claim={claim.id} data-word={word}>
                    <span className="prc-claim-head">
                      <span className="prc-claim-id">{`#${claim.id}`}</span>
                      <span className="pw-pill" data-tone={toneOf(word)}>{word}</span>
                      <span className="prc-expiry"><span className="sr-only">{`${CLAIM_COLUMNS.expiry}: `}</span>{expiry}</span>
                    </span>
                    <span className="prc-claim-paths">
                      <span className="sr-only">{`${CLAIM_COLUMNS.paths}: `}</span>
                      {claim.paths.map((p) => <span key={p} className={cn('prc-path', MONO_PATH)}>{p}</span>)}
                      <span className="prc-project">{claim.project}</span>
                    </span>
                    <span className="prc-claim-who">
                      {claim.runId !== null && (
                        <a className={cn(GHOST_ANCHOR, 'prc-link')} href={runPath(claim.runId)} onClick={inAppClick(runPath(claim.runId))}
                          aria-label={openRunLabel(claim.runId)}>{`#${claim.runId}`}</a>
                      )}
                      {sessionIds.has(claim.heldBy)
                        ? <a className={cn(GHOST_ANCHOR, 'prc-link prc-holder')} href={sessionPath(claim.heldBy)} onClick={inAppClick(sessionPath(claim.heldBy))}>{claim.heldBy}</a>
                        : <span className="prc-holder">{claim.heldBy}</span>}
                      {claim.intent !== '' && <span className="prc-intent">{claim.intent}</span>}
                    </span>
                    {breakable && (
                      <Button variant="danger-ghost" size="fit" className="prc-break" aria-label={breakLabel(claim.id)}
                        onClick={() => setTarget(claim)}>{BREAK_WORD}</Button>
                    )}
                  </li>
                ))}
              </ul>
            )}
      <BreakSheet claim={target} onClose={close} onSettled={settled} onRefused={onReload} call={call} />
    </section>
  );
}
