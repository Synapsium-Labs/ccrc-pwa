// Programme limits (docs/superpowers/specs/2026-12-07-programme-limits-design.md §2.6): Advanced's mode row, beside "What ccrc
// closes on its own". One switch, off, shadow or on, over review rounds, follow-up placement and parallel epics (the idle runs
// are their own run-close group above). It reads `GET /api/coord/programme-limits` every minute and after a write; the write's
// reply is installed as the mode. The server refuses the write to anyone but the signed-in operator.
import { useCallback, useState } from 'react';
import type { ReactNode } from 'react';
import { Button, EmptyState, toast } from '@overlord/ui';
import { LIMITS_MODES, type LimitsMode } from '../../../shared/programme-limits';
import { api } from '../lib/api';
import { usePoll } from '../lib/usePoll';
import { LIMITS_MODE_NOTE, LIMITS_MODE_WORD, LIMITS_WORDS, asLimitsMode } from '../ledgers/programmeLimitsWords';
import './run-close.css';

type Reader = () => Promise<unknown>;
type Writer = (choice: LimitsMode) => Promise<unknown>;
const readDefault: Reader = () => api.limitsMode();
const writeDefault: Writer = (choice) => api.setLimitsMode(choice);

export const LIMITS_MODE_POLL_MS = 60_000;

export function ProgrammeLimitsModeSection({ read = readDefault, write = writeDefault, pollMs = LIMITS_MODE_POLL_MS }: {
  read?: Reader;
  write?: Writer;
  /** `<= 0` is the injected mode: one read on mount, none by a timer. */
  pollMs?: number;
}): ReactNode {
  const [mode, setMode] = useState<LimitsMode | null>(null);
  const [failed, setFailed] = useState(false);
  const [busy, setBusy] = useState(false);
  const { reload, supersede } = usePoll({
    pollMs: pollMs > 0 ? pollMs : null,
    request: () => read(),
    onOutcome: (o) => {
      const next = o.ok ? asLimitsMode(o.raw) : null;
      if (next === null) { setFailed(true); return; }
      setFailed(false);
      setMode(next);
    },
  });

  const choose = useCallback((choice: LimitsMode): void => {
    setBusy(true);
    void write(choice).then((raw) => {
      supersede();
      const next = asLimitsMode(raw);
      if (next === null) { toast(LIMITS_WORDS.modeWriteFailed, 'info'); reload(); return; }
      setMode(next);
      setFailed(false);
    }, () => { toast(LIMITS_WORDS.modeWriteFailed, 'info'); reload(); }).finally(() => setBusy(false));
  }, [write, supersede, reload]);

  let body: ReactNode;
  if (mode === null) {
    body = failed ? (
      <EmptyState data-state="error">
        {LIMITS_WORDS.modeFailed}{' '}
        <Button variant="ghost" size="fit" onClick={() => { reload(); }}>{LIMITS_WORDS.modeTryAgain}</Button>
      </EmptyState>
    ) : <EmptyState data-state="loading">{LIMITS_WORDS.loading}</EmptyState>;
  } else {
    // Drawn as a run-close row (`run-close.css`): the same surface, the chips and the note in its inks.
    body = (
      <div className="rc-row">
        <div className="ra-chips" role="group" aria-label={LIMITS_WORDS.modeTitle}>
          {LIMITS_MODES.map((m) => (
            <Button key={m} variant="ghost" size="fit" className="ra-chip" aria-pressed={m === mode} disabled={busy}
              onClick={() => { if (m !== mode) choose(m); }}>
              {LIMITS_MODE_WORD[m]}
            </Button>
          ))}
        </div>
        <p className="rc-note rc-wide">{LIMITS_MODE_NOTE[mode]}</p>
      </div>
    );
  }
  return (
    <section className="ra-section" aria-label={LIMITS_WORDS.modeTitle} data-testid="programme-limits-mode">
      <h2 className="ra-head">{LIMITS_WORDS.modeTitle}</h2>
      {body}
    </section>
  );
}
