// The programme screen's header (desktop polish wave 234; spec 2026-12-03 §2; plan section 3). Ring L4: it draws the name, the
// slug, a picker of every programme, four counter pills, Refresh, and Pause or Resume for the programme's lifecycle, and it
// decides nothing: the counters are `programmeCounters`', the picker's rows `programmePickerRows`', the lifecycle's word and
// which door it offers `programmeLifecycleWords.ts`' (the one reader in the console). Today's head facts (the lamp word, the
// needs-you marker, the wave counts, the coordinator and its Resume) are the screen's `children`, drawn under the counters.
//
// PAUSE AND RESUME go through the programme lifecycle's state door (`api.programmeState`), with the why it requires, asked on a
// small sheet. A pause works while sign-in is dark; a resume takes the account gate's step-up (`useStepUp`, as Ratify and Remove
// do), so a `step-up-required` refusal shows the step and the act is tapped again. Nothing is drawn for a row with no lifecycle
// (an older server). A refusal is said in the sheet in the state door's own sentences (`PROGRAMME_STATE_REFUSAL_TEXT`, review
// 4952 F3), never in the item doors' words and never as success.
//
// HAND OVER goes through the lifecycle's hand-over door (`api.programmeHandOver`), always behind the step-up, on a sheet that
// lists the live sessions and starts on the bound coordinator (`handOverChoices`); its refusals are `HAND_OVER_REFUSAL_TEXT`'s.
import { useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { Button, Popover, PopoverContent, PopoverTrigger, RoleBadge, Select, Sheet, TextInput, cn } from '@overlord/ui';
import type { FleetSession } from '../../../shared/api';
import type { ProgrammeLifecycle } from '../../../shared/programmeLifecycle';
import { ConfirmItsYou } from '../accounts/ConfirmItsYou';
import { useStepUp, type StepUpDeps } from '../accounts/useStepUp';
import { inAppClick } from '../fleet/settingsText';
import { ApiError, api } from '../lib/api';
import { GHOST_ANCHOR } from '../lib/ghostAnchor';
import { apiErrorText, refusalText } from '../lib/refusalWords';
import { programmePath } from '../lib/routes';
import {
  HAND_OVER_TEXT, PROGRAMME_STATE_REFUSAL_TEXT, handOverChoices, handOverOffered, handOverRefusalText, lifecycleOffer, lifecycleWord,
} from '../screens/programmeLifecycleWords';
import type { Counter, CounterTab, PickerRow } from './programmeHeadWords';

export const HEADER_TEXT = {
  picker: 'Switch programme',
  refresh: 'Refresh',
  pause: 'Pause',
  resume: 'Resume',
  pauseTitle: (title: string) => `Pause ${title}?`,
  resumeTitle: (title: string) => `Resume ${title}?`,
  pauseConsequence: 'No new wave is dispatched while it is paused. Runs already going keep going.',
  resumeConsequence: 'Its coordinator may dispatch new waves again.',
  why: 'Why',
  whyHint: 'One line, kept with the change.',
  cancel: 'Cancel',
  stepUpSubject: 'resuming a programme',
} as const;

/** A confirmation sheet's two buttons, Cancel then the act: the header's Pause and Resume and the Runs & claims tab's Break share
 *  them (wave 235), so the screen's confirmations look and order alike. */
export function SheetActions({ onCancel, act, variant, disabled }: {
  onCancel: () => void; act: string; variant: 'primary' | 'danger'; disabled: boolean;
}): ReactNode {
  return (
    <div className="ph-actions">
      <Button variant="ghost" size="fit" onClick={onCancel}>{HEADER_TEXT.cancel}</Button>
      <Button type="submit" size="fit" variant={variant} disabled={disabled}>{act}</Button>
    </div>
  );
}

/** A programme's state edge through the lifecycle door; a test passes its own. */
export type ProgrammeStateCall = (slug: string, body: { edge: 'pause' | 'resume'; why: string }) => Promise<unknown>;
const callState: ProgrammeStateCall = (slug, body) => api.programmeState(slug, body);
const NO_STEP_UP_DEPS: StepUpDeps = {};
const NO_SESSIONS: readonly never[] = [];
const ASSUME_FRESH = Infinity;

/** The picker: the current programme's title as the trigger, a list of every programme (title, slug, state word) inside. */
function Picker({ rows }: { rows: readonly PickerRow[] }): ReactNode {
  const [open, setOpen] = useState(false);
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button variant="ghost" size="fit" className="ph-picker" aria-label={HEADER_TEXT.picker}>
          <span aria-hidden="true">▾</span>
        </Button>
      </PopoverTrigger>
      <PopoverContent className="ph-picker-list" aria-label={HEADER_TEXT.picker}>
        <ul className="ph-picker-rows">
          {rows.map((r) => {
            const href = programmePath(r.slug);
            return (
              <li key={r.slug} className="ph-picker-row" data-current={r.current ? 'true' : undefined}>
                {/* A link that stands alone is a control: `buttonVariants` on an anchor (`GHOST_ANCHOR`), never a bare TextLink. */}
                <a href={href} aria-current={r.current ? 'page' : undefined} className={cn(GHOST_ANCHOR, 'ph-picker-link')}
                  onClick={(ev) => { setOpen(false); inAppClick(href)(ev); }}>
                  <span className="ph-picker-title">{r.title}</span>
                  <span className="ph-picker-slug">{r.slug}</span>
                  {r.state !== null && <span className="ph-picker-state">{r.state}</span>}
                </a>
              </li>
            );
          })}
        </ul>
      </PopoverContent>
    </Popover>
  );
}

/** The header's button that opens one door's sheet: Pause, Resume or Hand over, named for the programme it acts on. */
function DoorButton({ edge, label, title, onOpen }: { edge: string; label: string; title: string; onOpen: () => void }): ReactNode {
  return (
    <Button variant="ghost" size="fit" className="ph-door" data-edge={edge} aria-label={`${label} programme ${title}`}
      onClick={onOpen}>{label}</Button>
  );
}

/** The lifecycle door: Pause or Resume as the row offers, the why sheet, and Resume's step-up. */
function LifecycleDoor({ slug, title, lifecycle, onChanged, call, stepUpDeps }: {
  slug: string; title: string; lifecycle: ProgrammeLifecycle | null; onChanged: () => void; call: ProgrammeStateCall; stepUpDeps: StepUpDeps;
}): ReactNode {
  const edge = lifecycleOffer(lifecycle);
  const [asking, setAsking] = useState(false);
  const [why, setWhy] = useState('');
  const [busy, setBusy] = useState(false);
  const [refusal, setRefusal] = useState<string | null>(null);
  const stepUp = useStepUp(ASSUME_FRESH, stepUpDeps);
  const mounted = useRef(true);
  const whyId = useId();
  useEffect(() => { mounted.current = true; return () => { mounted.current = false; }; }, []);
  if (edge === null) return null;
  const label = edge === 'pause' ? HEADER_TEXT.pause : HEADER_TEXT.resume;
  const submit = async (): Promise<void> => {
    const text = why.trim();
    if (text === '') return;
    setBusy(true);
    setRefusal(null);
    try {
      const act = async (): Promise<void> => { await call(slug, { edge, why: text }); };
      // A pause never asks for the step; a resume runs through it, so a `step-up-required` refusal shows the step. Every
      // other refusal throws (runAct rethrows it), so reaching the line below means the door took the change.
      if (edge === 'resume') {
        const outcome = await stepUp.runAct(act);
        if (outcome === 'step-up') return;
      } else {
        await act();
      }
      if (!mounted.current) return;
      setAsking(false);
      setWhy('');
      onChanged();
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) return;
      if (mounted.current) setRefusal(refusalText(err, PROGRAMME_STATE_REFUSAL_TEXT) ?? apiErrorText(err));
    } finally {
      if (mounted.current) setBusy(false);
    }
  };
  return (
    <>
      <DoorButton edge={edge} label={label} title={title} onOpen={() => { setRefusal(null); setAsking(true); }} />
      <Sheet open={asking} onClose={() => setAsking(false)} title={edge === 'pause' ? HEADER_TEXT.pauseTitle(title) : HEADER_TEXT.resumeTitle(title)}>
        <form className="ph-sheet" onSubmit={(ev) => { ev.preventDefault(); void submit(); }}>
          <p className="ph-consequence">{edge === 'pause' ? HEADER_TEXT.pauseConsequence : HEADER_TEXT.resumeConsequence}</p>
          <label htmlFor={whyId} className="ph-why-label">{HEADER_TEXT.why}</label>
          <TextInput id={whyId} value={why} onChange={(ev) => setWhy(ev.target.value)} placeholder={HEADER_TEXT.whyHint} required />
          {edge === 'resume' && <ConfirmItsYou stepUp={stepUp} subject={HEADER_TEXT.stepUpSubject} />}
          {refusal !== null && <p className="ph-refusal" role="alert">{refusal}</p>}
          <SheetActions onCancel={() => setAsking(false)} act={label} variant={edge === 'pause' ? 'danger' : 'primary'}
            disabled={busy || why.trim() === ''} />
        </form>
      </Sheet>
    </>
  );
}

/** A programme's hand-over through the lifecycle door; a test passes its own. */
export type ProgrammeHandOverCall = (slug: string, body: { session: string; why: string }) => Promise<unknown>;
const callHandOver: ProgrammeHandOverCall = (slug, body) => api.programmeHandOver(slug, body);
type HandOverSession = Pick<FleetSession, 'id' | 'bucket'> & Partial<Pick<FleetSession, 'presence' | 'project'>>;

/** The hand-over door (D-9495): a sheet listing the sessions `handOverChoices` gives, starting on
 *  the bound coordinator, with the why the door requires, always through the account gate's step-up. */
function HandOverDoor({ slug, title, lifecycle, coordinator, sessions, project, onChanged, call, stepUpDeps }: {
  slug: string; title: string; lifecycle: ProgrammeLifecycle | null; coordinator: string | null; sessions: readonly HandOverSession[];
  project: string | null;
  onChanged: () => void; call: ProgrammeHandOverCall; stepUpDeps: StepUpDeps;
}): ReactNode {
  const [asking, setAsking] = useState(false);
  const [heir, setHeir] = useState('');
  const [why, setWhy] = useState('');
  const [busy, setBusy] = useState(false);
  const [refusal, setRefusal] = useState<string | null>(null);
  const stepUp = useStepUp(ASSUME_FRESH, stepUpDeps);
  const mounted = useRef(true);
  const toId = useId();
  const whyId = useId();
  useEffect(() => { mounted.current = true; return () => { mounted.current = false; }; }, []);
  if (!handOverOffered(lifecycle)) return null;
  const choices = handOverChoices(sessions, coordinator, project);
  const open = (): void => { setRefusal(null); setHeir(choices.initial ?? ''); setAsking(true); };
  const submit = async (): Promise<void> => {
    const text = why.trim();
    if (text === '' || heir === '') return;
    setBusy(true);
    setRefusal(null);
    try {
      // The door always asks the step; a `step-up-required` refusal shows it, and every other refusal throws.
      const outcome = await stepUp.runAct(async () => { await call(slug, { session: heir, why: text }); });
      if (outcome === 'step-up') return;
      if (!mounted.current) return;
      setAsking(false);
      setWhy('');
      onChanged();
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) return;
      if (mounted.current) setRefusal((err instanceof ApiError ? handOverRefusalText(err.body) : null) ?? apiErrorText(err));
    } finally {
      if (mounted.current) setBusy(false);
    }
  };
  return (
    <>
      <DoorButton edge="hand-over" label={HAND_OVER_TEXT.button} title={title} onOpen={open} />
      <Sheet open={asking} onClose={() => setAsking(false)} title={HAND_OVER_TEXT.title(title)}>
        <form className="ph-sheet" onSubmit={(ev) => { ev.preventDefault(); void submit(); }}>
          <p className="ph-consequence">{HAND_OVER_TEXT.consequence}</p>
          <label htmlFor={toId} className="ph-why-label">{HAND_OVER_TEXT.to}</label>
          <Select id={toId} value={heir} onChange={(ev) => setHeir(ev.target.value)} required>
            <option value="" disabled>{HAND_OVER_TEXT.none}</option>
            {choices.ids.map((id) => <option key={id} value={id}>{id}</option>)}
          </Select>
          <label htmlFor={whyId} className="ph-why-label">{HEADER_TEXT.why}</label>
          <TextInput id={whyId} value={why} onChange={(ev) => setWhy(ev.target.value)} placeholder={HEADER_TEXT.whyHint} required />
          <ConfirmItsYou stepUp={stepUp} subject={HAND_OVER_TEXT.stepUpSubject} />
          {refusal !== null && <p className="ph-refusal" role="alert">{refusal}</p>}
          <SheetActions onCancel={() => setAsking(false)} act={HAND_OVER_TEXT.button} variant="primary"
            disabled={busy || heir === '' || why.trim() === ''} />
        </form>
      </Sheet>
    </>
  );
}

export function ProgrammeHeader({ slug, title, hue, counters, pickerRows, lifecycle, onOpenTab, onRefresh, onChanged, back, children,
  coordinator = null, sessions = NO_SESSIONS, project = null, call = callState, handOver = callHandOver, stepUpDeps = NO_STEP_UP_DEPS }: {
  slug: string; title: string; hue: string;
  counters: readonly Counter[];
  pickerRows: readonly PickerRow[];
  /** The programme row's lifecycle, or null when the row carries none (no door is drawn). */
  lifecycle: ProgrammeLifecycle | null;
  onOpenTab: (tab: CounterTab) => void;
  onRefresh: () => void;
  /** After a lifecycle change went through: the screen re-reads what it changed. */
  onChanged: () => void;
  /** The way back, drawn first. */
  back: ReactNode;
  /** Today's head facts, under the counters. */
  children?: ReactNode;
  /** The session the programme is bound to (`boundCoordinatorOf`), which the Hand over sheet starts on; null names none. */
  coordinator?: string | null;
  /** The fleet's sessions, which the Hand over sheet lists (`handOverChoices` keeps the ones not dead and not archived). */
  sessions?: readonly HandOverSession[];
  /** The programme's project, when its runs name one: the Hand over sheet lists only that project's sessions. */
  project?: string | null;
  call?: ProgrammeStateCall;
  handOver?: ProgrammeHandOverCall;
  stepUpDeps?: StepUpDeps;
}): ReactNode {
  return (
    <header className="pv-head ph-head" data-hue={hue}>
      {back}
      <div className="pv-name ph-name">
        <RoleBadge icon="workflow" label="Programme" title="Programme" className="pv-ico" />
        <h1 className="pv-title">{title}</h1>
        <Picker rows={pickerRows} />
        <span className="ph-slug">{slug}</span>
        {lifecycle !== null && <span className="ph-state" data-lifecycle={lifecycle}>{lifecycleWord(lifecycle)}</span>}
      </div>
      <div className="ph-bar">
        <ul className="ph-counters" aria-label="Counts">
          {counters.map((c) => (
            <li key={c.key}>
              <Button variant="ghost" size="fit" className="ph-counter" data-counter={c.key} data-tone={c.tone}
                title={c.title ?? undefined} onClick={() => onOpenTab(c.tab)}>
                <span className="ph-counter-label">{c.label}</span>
                <span className="ph-counter-value">{c.value}</span>
              </Button>
            </li>
          ))}
        </ul>
        <div className="ph-acts">
          <Button variant="ghost" size="fit" className="ph-refresh" onClick={onRefresh}>{HEADER_TEXT.refresh}</Button>
          <LifecycleDoor slug={slug} title={title} lifecycle={lifecycle} onChanged={onChanged} call={call} stepUpDeps={stepUpDeps} />
          <HandOverDoor slug={slug} title={title} lifecycle={lifecycle} coordinator={coordinator} sessions={sessions} project={project}
            onChanged={onChanged} call={handOver} stepUpDeps={stepUpDeps} />
        </div>
      </div>
      {children}
    </header>
  );
}
