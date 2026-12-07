// The start consent's one-time confirm (Overlord spec §3.2.1, C84 and C85; auto-start PR 4, Task 9): L4, context C5. It shows the
// class and set a start will use (`startsWith`), the class picker and the account set only where they decide it (L1:
// `consentPickersShown`; a hidden picker posts `startsWith`'s own values), each consent lane that is not live with its full
// effect and one "Set these live too" box (ticked by default), and the baseline wait where there is no baseline yet. Confirm posts
// `on` with the class, set and lanes through the HOST's step-up handle; "Not by itself" posts `off`, which asks none.
//
// IT MOUNTS NO `useStepUp` (F3, the hook's one-instance rule): the screen's host owns the one handle and passes it down (the
// Throne Room's `OverlordPlace`, Settings › The Overlord's section, Settings › Security's sign-in wrapper). A `step-up-required`
// refusal shows `ConfirmItsYou` from that same handle and waits for the operator's tap; nothing is retried here. A host that
// draws the step itself (`hostDrawsStep`, Settings › The Overlord's card) leaves the draw to it. `auth-off` says sign-in is off
// and links Settings › Security. After either answer it calls `onDone`, so the host reads the designation again.
//
// It decides nothing: the rules are `consentWords.ts`'s.
//
// `useLaneArmRead` is the Shadow lanes card's read for the places that need it (the Throne Room's line and prompt, Settings'
// Its session card): the key says when to read (null: not needed), it reads again when the key changes and when the page comes
// back to the front, and a read that fails is `unread`, never folded into a wait.
import { useEffect, useId, useMemo, useRef, useState, type ReactNode } from 'react';
import { Button, RadioFieldset, Section, TextLink } from '@overlord/ui';
import type { AuthStatus } from '../../../shared/api';
import type { ConsentAnswer, ConsentLane } from '../../../shared/overlord-consent';
import type { OverlordModelClass } from '../../../shared/overlord-designation';
import { ConfirmItsYou } from '../accounts/ConfirmItsYou';
import type { StepUp } from '../accounts/useStepUp';
import { asLaneArmView } from '../fleet/laneArmWords';
import { inAppClick } from '../fleet/settingsText';
import { ApiError, api } from '../lib/api';
import { armedMode, readAuthStatus } from '../lib/auth';
import { onPageVisible } from '../lib/pageClock';
import { poolOptions } from '../lib/pools';
import { useFleetStore } from '../stores/fleet';
import { AccountSetFieldset } from './AccountSetFieldset';
import {
  CONSENT_CONFIRM_WORDS as W, CONSENT_LANE_EFFECT, CONSENT_START_NOW_WORDS, baselineWaitOf, baselineWaitText, consentConfirmStartOf,
  consentLanesNotLive, consentLanesToPost, consentPickersShown, consentRefusalOf, consentStartsWithText, type LaneArmRead, type SignInRead,
} from './consentWords';
import { editedSetOf, setBoxesOf } from './overlordSettingsWords';
import { BODY_WORDS, DEFAULT_MODEL_CLASS, MODEL_CLASS_OPTIONS, refusalWordOf } from './placeWords';
import { GATE_PLACE_PATH } from './startLine';

const UNREAD: LaneArmRead = { kind: 'unread' };
const LOADING: LaneArmRead = { kind: 'loading' };
const SIGN_IN_UNREAD: SignInRead = { kind: 'unread' };
const SECURITY_PATH = GATE_PLACE_PATH.security!;

/** The console's sign-in, read once on mount and again when the page comes back to the front (as the item view reads it): `unread`
 *  until it answers, and after a read that fails or names no mode this build knows (the door stays the authority, so an unknown
 *  never hides what it will decide). */
export function useSignInRead(): SignInRead {
  const [read, setRead] = useState<SignInRead>(SIGN_IN_UNREAD);
  useEffect(() => {
    let live = true;
    let issued = 0;
    const load = (): void => {
      issued += 1;
      const mine = issued;
      void readAuthStatus().then(
        (s) => {
          if (!live || mine !== issued) return;
          setRead(s.mode === 'off' || armedMode(s.mode) ? { kind: 'read', mode: s.mode as AuthStatus['mode'] } : SIGN_IN_UNREAD);
        },
        () => { if (live && mine === issued) setRead(SIGN_IN_UNREAD); },
      );
    };
    load();
    const stop = onPageVisible(load);
    return () => { live = false; stop(); };
  }, []);
  return read;
}

/** The Shadow lanes card's read while `key` is not null, again when `key` changes and when the page comes back to the front.
 *  `loading` until the first answer of a key (a read already held stays while it is read again), `unread` for a read that fails. */
export function useLaneArmRead(key: string | null): LaneArmRead {
  const [read, setRead] = useState<LaneArmRead>(key === null ? UNREAD : LOADING);
  useEffect(() => {
    if (key === null) { setRead((prev) => (prev.kind === 'unread' ? prev : UNREAD)); return undefined; }
    setRead((prev) => (prev.kind === 'read' ? prev : LOADING));
    let live = true;
    let issued = 0;
    const load = (): void => {
      issued += 1;
      const mine = issued;
      void api.laneArm().then(
        (raw) => {
          if (!live || mine !== issued) return;
          const view = asLaneArmView(raw);
          setRead(view === null ? UNREAD : { kind: 'read', view });
        },
        () => { if (live && mine === issued) setRead(UNREAD); },
      );
    };
    load();
    const stop = onPageVisible(load);
    return () => { live = false; stop(); };
  }, [key]);
  return read;
}

/** The lanes box and the list of what each lane does: shared by the confirm and Start now's form. */
export function ConsentLanesList({ lanes }: { readonly lanes: readonly ConsentLane[] }): ReactNode {
  return (
    <ul className="overlord-body-note" data-consent-lanes>
      {lanes.map((lane) => (
        <li key={lane} data-consent-lane={lane}>
          <strong>{lane}</strong>
          {CONSENT_LANE_EFFECT[lane].map((sentence) => <span key={sentence}>{` ${sentence}`}</span>)}
        </li>
      ))}
    </ul>
  );
}

/** The lanes not yet live, each with its effect, and the one "Set these live too" box (ticked by the host's state): the confirm's
 *  and Start now's form's alike. Nothing is drawn for an empty list. */
export function ConsentLanesBox({ lanes, ticked, onTick, disabled }: {
  readonly lanes: readonly ConsentLane[]; readonly ticked: boolean; readonly onTick: (on: boolean) => void; readonly disabled: boolean;
}): ReactNode {
  if (lanes.length === 0) return null;
  return (
    <div className="overlord-body-form" data-consent-lanes-block>
      <p className="overlord-body-note">{W.lanesHead}</p>
      <ConsentLanesList lanes={lanes} />
      <label className="ov-account-hit" data-consent-set-live>
        <input type="checkbox" checked={ticked} disabled={disabled} onChange={(e) => onTick(e.currentTarget.checked)} />
        {W.setLiveToo}
      </label>
      <p className="overlord-body-note">{W.setLiveNote}</p>
    </div>
  );
}

export function ConsentConfirm({ consent, laneArm, now, stepUp, onDone, hostDrawsStep = false, level = 3 }: {
  readonly consent: ConsentAnswer;
  readonly laneArm: LaneArmRead;
  /** The caller's clock, for the baseline wait's next slot. */
  readonly now: number;
  /** The host's one step-up handle. */
  readonly stepUp: StepUp;
  /** Called after an answer that landed (`on` or `off`), so the host reads the designation again. */
  readonly onDone: () => void | Promise<void>;
  /** The host draws the step itself, from the same handle. */
  readonly hostDrawsStep?: boolean;
  /** The title's heading level: 3 under a page that names itself in an h2, 4 inside a host's own h3 card. */
  readonly level?: 3 | 4;
}): ReactNode {
  const startsWith = consentConfirmStartOf(consent);
  const roster = useFleetStore((s) => s.roster);
  const options = useMemo(() => poolOptions(roster), [roster]);
  const [modelPick, setModelPick] = useState<OverlordModelClass | null>(null);
  const [picks, setPicks] = useState<ReadonlyMap<string, boolean>>(new Map());
  const [ticked, setTicked] = useState(true);
  const [busy, setBusy] = useState<'on' | 'off' | null>(null);
  const [refusal, setRefusal] = useState<{ readonly text: string; readonly link: boolean } | null>(null);
  const mounted = useRef(true);
  useEffect(() => { mounted.current = true; return () => { mounted.current = false; }; }, []);
  const radioName = `consent-model-${useId()}`;
  const titleId = `consent-title-${useId()}`;

  const notLive = consentLanesNotLive(laneArm);
  const wait = baselineWaitOf(laneArm, now);
  const pickers = startsWith !== null && consentPickersShown(startsWith);
  // A picker that is not drawn decides nothing: a class picked while it showed is not posted once a live row decides the start.
  const model = (pickers ? modelPick : null) ?? startsWith?.model ?? DEFAULT_MODEL_CLASS;
  const loading = laneArm.kind === 'loading';
  // "Not by itself" posts `off`: it is not offered on a consent that already reads off.
  const offersNot = consent.read.word !== 'off';
  const set = startsWith === null ? null : pickers ? editedSetOf(startsWith.accountPools, options, picks) : startsWith.accountPools;
  const boxes = startsWith === null ? [] : setBoxesOf(startsWith.accountPools, options);

  const answer = async (which: 'on' | 'off'): Promise<void> => {
    if (busy !== null) return;
    if (which === 'on' && set === null) return;
    setBusy(which);
    setRefusal(null);
    try {
      const outcome = which === 'on'
        ? await stepUp.runAct(() => api.overlordAutoStart({ state: 'on', model, accountPools: set!, lanes: consentLanesToPost(notLive, ticked) }))
        : (await api.overlordAutoStart({ state: 'off' }), 'done' as const);
      if (outcome === 'done') await onDone();
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) return;
      if (mounted.current) setRefusal(consentRefusalOf(err instanceof ApiError ? refusalWordOf(err.body) : null, 'record'));
    } finally {
      if (mounted.current) setBusy(null);
    }
  };

  const body = (
    <>
      {startsWith === null ? (
        <p className="overlord-body-note" role="status" data-consent-no-accounts>{CONSENT_START_NOW_WORDS.noAccounts}</p>
      ) : (
        <p className="overlord-body-note" data-consent-starts-with={startsWith.from}>
          {consentStartsWithText(startsWith)}
        </p>
      )}
      {pickers && (
        <div className="overlord-body-form" data-consent-pickers>
          <RadioFieldset
            legend={W.classLabel} name={radioName} options={MODEL_CLASS_OPTIONS.map((o) => ({ value: o.value, label: o.label }))}
            value={model} onPick={setModelPick} disabled={busy !== null}
          />
          <AccountSetFieldset
            legend={W.setLabel} disabled={busy !== null} marker="data-overlord-account-set"
            boxes={boxes.map((box) => ({
              key: box.key, label: box.pool ?? BODY_WORDS.untagged,
              on: picks.get(box.key) ?? (box.pool === null ? startsWith!.accountPools.untagged : startsWith!.accountPools.pools.includes(box.pool)),
              set: (v: boolean) => setPicks((cur) => new Map(cur).set(box.key, v)),
            }))}
          />
        </div>
      )}
      <ConsentLanesBox lanes={notLive} ticked={ticked} onTick={setTicked} disabled={busy !== null} />
      {loading && <p className="overlord-body-note" role="status" data-consent-lanes-loading>{W.readingLanes}</p>}
      {wait !== null && !loading && <p className="overlord-body-note" role="status" data-consent-baseline-wait={wait.kind}>{baselineWaitText(wait)}</p>}
      <div className="overlord-body-actions">
        <Button variant="primary" size="fit" data-consent-control="confirm" disabled={busy !== null || set === null || loading} onClick={() => { void answer('on'); }}>
          {W.confirm}
        </Button>
        {offersNot && (
          <Button variant="ghost" size="fit" data-consent-control="not-by-itself" disabled={busy !== null} onClick={() => { void answer('off'); }}>
            {W.notByItself}
          </Button>
        )}
      </div>
      {!hostDrawsStep && <ConfirmItsYou stepUp={stepUp} subject="the start consent" />}
      {refusal !== null && (
        <p className="overlord-body-refusal" role="alert" data-consent-refusal>
          {`${refusal.text} `}
          {refusal.link && <TextLink href={SECURITY_PATH} onClick={inAppClick(SECURITY_PATH)}>{CONSENT_START_NOW_WORDS.signInLink}</TextLink>}
        </p>
      )}
    </>
  );
  // `Section` stops at an h3; inside a host's own h3 card the title is an h4 of a plain section.
  if (level === 4) {
    return (
      <section aria-labelledby={titleId} className="overlord-body" data-consent-confirm="">
        <h4 id={titleId} className="settings-passkeys-title">{W.title}</h4>
        <p className="overlord-body-note">{W.lead}</p>
        {body}
      </section>
    );
  }
  return <Section level={3} title={W.title} purpose={W.lead} data-consent-confirm="">{body}</Section>;
}
