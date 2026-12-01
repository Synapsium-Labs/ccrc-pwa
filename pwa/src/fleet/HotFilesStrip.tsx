// Hot files — the fleet's ACTIVE claims, each with its holder's stated
// intent (Build 9 D12 ruling 3: the naming sweep freezes a held workspace's
// ai-title, so `intent` is the REPLACEMENT signal — a branch name is written
// once; an intent can be written every ten minutes). MailStrip's shape:
// collapsed to one headline, expanding to rows, rendering NOTHING when no
// claim is live — a fleet not running a program must not pay a row for it.
// This strip owns its own GET /api/claims cadence (through `usePoll`) rather than coupling to a
// store no frame feeds — claims ship no WS frame (the wire is additive-only
// and a 30 s poll is plenty for a 45-minute lease).
//
// READ-ONLY BY DESIGN: no release, no break. Release is the holding
// SESSION's own door, and the break door is the operator's, deliberately
// unnamed everywhere — a strip that could break a claim from a phone tap
// would be an enforcement surface for a mechanism D12 rules advisory.
import { useState } from 'react';
import type { ReactNode } from 'react';
import type { ClaimSummary } from '../../../shared/api';
import { api } from '../lib/api';
import { usePoll } from '../lib/usePoll';
import { isRecord } from '../lib/wire';
import { CollapsibleStrip, Icon, MONO_PATH, useNow } from '@overlord/ui';
import './fleet.css';

export const CLAIMS_POLL_MS = 30_000;

/** 'expires in 12m' | 'expires in <1m' | 'expires in 2h' — local, like
 *  lifecycleWords' elapsed: there is still no shared time-formatting module
 *  to import from. */
function expiresIn(at: number, now: number): string {
  const m = Math.floor((at - now) / 60_000);
  if (m < 1) return 'expires in <1m';
  return m < 60 ? `expires in ${m}m` : `expires in ${Math.floor(m / 60)}h`;
}

export function HotFilesStrip(): ReactNode {
  const [claims, setClaims] = useState<readonly ClaimSummary[]>([]);
  const now = useNow(30_000);

  // The poll is usePoll's (W7 C7m, D-7191): its newest-issued guard drops a claims answer that lands after a newer
  // one, so an older list is never painted over a newer one. The strip never re-polled on a return to the page, so
  // `refetchOnVisible: false` keeps that schedule.
  usePoll({
    pollMs: CLAIMS_POLL_MS,
    request: () => api.claims(),
    onOutcome: (outcome) => {
      if (!outcome.ok) return;
      // `Array.isArray`, not bare trust — AccountsStrip's own rule for a
      // stub or an older server answering with a shape this build never
      // asked for; keep the last good list rather than clobbering it. A body
      // that is not an object at all is kept out the same way (the hand-written
      // poll's `.catch` swallowed the throw reading `.claims` off it).
      const r = outcome.raw;
      if (isRecord(r) && Array.isArray(r.claims)) setClaims(r.claims as readonly ClaimSummary[]);
    },
    refetchOnVisible: false,
  });

  // `=== 'live'` — never a guard-map over `state`: a token a newer server
  // mints is simply not live, which is the safe direction for a strip whose
  // one question is "what is contested RIGHT NOW".
  const liveClaims = claims.filter((c) => c.state === 'live');
  if (liveClaims.length === 0) return null;
  // Files, not claims: the headline is true when one claim holds several paths (T3a, D-6331).
  const files = new Set(liveClaims.flatMap((c) => c.paths.map((p) => `${c.project}/${p}`))).size;

  return (
    <CollapsibleStrip
      root="hotfiles"
      part="hotfiles"
      // No floor: `.hotfiles-head` sized to its padding and line on main
      // (`CollapsibleStrip`'s `headFloor`).
      headFloor="content"
      label="Claimed files"
      mark={<Icon name="hand" />}
      headline={files === 1 ? '1 file claimed' : `${files} files claimed`}
    >
      {liveClaims.map((c) => (
        <li key={c.id} className="hotfiles-row">
          <span className="hotfiles-holder">{c.heldBy}</span>
          <span className="hotfiles-expiry">{expiresIn(c.expiresAt, now)}</span>
          {/* Intent is free text off the wire — rendered VERBATIM,
              parsed nowhere: `.sess-held`'s rule for the hold reason. */}
          {c.intent !== null && c.intent !== '' && (
            <span className="hotfiles-intent">{c.intent}</span>
          )}
          {/* Paths render project-qualified — the claim's own key is
              (project, path), and a bare `shared/api.ts` on a mixed
              fleet names half a fact. */}
          <ul className="hotfiles-paths">
            {c.paths.map((p) => (
              <li key={p} className={`hotfiles-path ${MONO_PATH}`}>{c.project}/{p}</li>
            ))}
          </ul>
        </li>
      ))}
    </CollapsibleStrip>
  );
}
