// The console's Kit place (Kit W1 Task B1; spec "Kit", §10): `/kit`, one screen of four parts in order, each drawn from one of three
// reads. Ring L4, context C12: it decides nothing; every word is `kitWords.ts`' (L1).
//
//   Drift                 `GET /api/kit/drift`   each live session against the kit it would get, and "N of M sessions differ, K unmeasured"
//   Layers                `GET /api/kit`         a row per role, then the stored project layers; Remove and an add picker, each a layer door call
//   Packages and sources  `GET /api/kit`         each package's version, source, parts and hook warning; each source's trust toggle
//   Seed                  `GET /api/kit/seed`    only while unseeded: the preview, and Apply, which carries the preview's expectation unchanged
//
// Kit W5 adds a Services block inside Packages and sources, under the gateway line (`GET /api/kit/services`, read with the others): the
// operator's sign-in to a remote OAuth service. It is not a fifth part, so the four parts stay as listed.
//
// READ ONCE, READ AGAIN ON REQUEST, NEVER POLLED. Each drift and preview read runs a census on the fleet box, so the screen asks for
// each once on open and again on "Read again", and after a write that could have moved it (a save re-reads the store and the drift,
// the seed all three; a refusal re-reads only what it was about). Each read is kept as its `KitRead` (`useKitRead`): a refusal is an answer, read by word, so a part says which read failed and why.
//
// EVERY WRITE IS SENT, NEVER JUDGED. A write goes through the card door (`useCardDoor`) and its one step-up, as the Overlord's cards do:
// the door asks the step-up for a widening, the screen shows the section's one `ConfirmItsYou` in the part whose act was refused, and the
// operator presses the act again. A refusal reads through `kitRefusalText`, never as its wire word.
import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { Button, PageScaffold, Section, Select } from '@ccrc/ui';
import type { DriftRow, KitPackage, KitServicesAnswer, KitSource, SeedPlan, SeedExpectation, SignInService } from '../../../shared/kit';
import { KIT_GATEWAY_OAUTH_LANE } from '../../../shared/lane-arm';
import { ConfirmItsYou } from '../accounts/ConfirmItsYou';
import { useStepUp, type StepUpDeps } from '../accounts/useStepUp';
import { api } from '../lib/api';
import { navigate } from '../lib/router';
import { DoorLines, useCardDoor, type SectionCtx } from '../screens/settings/overlordCards';
import {
  SOURCE_KIND_LABEL, KIT_WORDS as W, addChoicesOf, ccrcPackageLineOf, driftLabelOf, driftRoleWords, driftSummary, heldRolesOf, homeOnlyLinesOf, hookWarningOf, kitReadWords, launchLineOf, pinLineOf,
  sourceNameWords,
  kitRefusalText, layerNoticesOf, layerRowsOf, layerSavedWords, partsLine, roleRowWords, seedAppliedWords, seedCountsLine, seedEmptyMajorityWords,
  seedLeftOutLines, seedPartOf, seedRoleLayersHeldLine, sortDriftRows, sourceSavedWords, trustNoticeOf, unmeasuredWords, type KitRead, type LayerRow,
  KIT_PART_NAMES, gatewayLineOf, gatewayOAuthLineOf, gatewayCatalogFailedLines,
  SERVICE_WORDS as SW, authorizeUrlOf, checkWords, pasteFinishWords, serviceHomesLine, serviceStateLine, signInNoticeOf, signInRefusalOf, signOutWords, takeSignInParam,
} from './kitWords';
import { SECRET_INPUT } from '../lib/secretInput';
import './kit.css';

const NO_STEP_UP_DEPS: StepUpDeps = {};
/** The screen acts first and shows the step on `step-up-required` (`useStepUp`'s rule): the server's gate is the authority. */
const ASSUME_FRESH = Infinity;
const refuse = (err: unknown): string => kitRefusalText(err);

/** One of the three reads, kept as its `KitRead` (every answer read, a refusal and a 404 included, so the part can say which read
 *  failed and why). `null` is the read in flight. It is `useCardRead`'s idiom without its `T | null` parse: that reader would need a
 *  cast to hand back a typed view, and the card read is shared with other cards, so it is left as it is. The newest read wins. */
function useKitRead<T>(call: () => Promise<KitRead<T>>): { readonly read: KitRead<T> | null; readonly reading: boolean; readonly reread: () => Promise<void> } {
  const [read, setRead] = useState<KitRead<T> | null>(null);
  const [reading, setReading] = useState(false);
  const seq = useRef(0);
  const pending = useRef(0);
  const mounted = useRef(true);
  const reread = async (): Promise<void> => {
    const mine = ++seq.current;
    pending.current += 1;
    setReading(true);
    try {
      const r = await call();
      if (mine === seq.current && mounted.current) setRead(r);
    } finally {
      pending.current -= 1;
      if (pending.current === 0 && mounted.current) setReading(false);
    }
  };
  useEffect(() => { mounted.current = true; void reread(); return () => { mounted.current = false; }; }, []);
  return { read, reading, reread };
}

/** F3: a write's row stays held from the press until the re-read after it has landed (the shared card hook frees `busy` before its
 *  `after` runs, and the Overlord cards keep that), so no second act is sent from the list as it stood before the write. */
function useSettling(): { readonly settling: boolean; readonly hold: () => void; readonly settle: (read: () => Promise<unknown>) => Promise<void> } {
  const [settling, setSettling] = useState(false);
  const mounted = useRef(true);
  useEffect(() => { mounted.current = true; return () => { mounted.current = false; }; }, []);
  const settle = async (read: () => Promise<unknown>): Promise<void> => {
    try { await read(); } finally { if (mounted.current) setSettling(false); }
  };
  return { settling, hold: () => setSettling(true), settle };
}

/** What a part says when its read has no view: loading, or which read failed and why, in words. */
function ReadNote({ part, read }: { readonly part: keyof typeof KIT_PART_NAMES; readonly read: KitRead<unknown> | null }): ReactNode {
  if (read === null) return <p className="kit-note" role="status">{W.loading}</p>;
  const text = kitReadWords(part, read);
  return text === null ? null : <p className="kit-note" role="status" data-kit-unread={part}>{text}</p>;
}

function Names({ names, data }: { readonly names: readonly string[]; readonly data?: string }): ReactNode {
  return (
    <ul className="kit-chips" data-kit-names={data}>
      {names.map((n) => <li key={n} className="kit-chip">{n}</li>)}
    </ul>
  );
}

// ── Drift ──

function DriftItem({ row }: { readonly row: DriftRow }): ReactNode {
  const own = homeOnlyLinesOf(row);
  const pin = pinLineOf(row.pin);
  const launch = launchLineOf(row.launch);
  const ccrcPackage = ccrcPackageLineOf(row.ccrcPackage);
  return (
    <li className="kit-item" data-kit-drift-row={row.sessionId} data-kit-state={row.state}>
      <div className="kit-item-head">
        <span className="kit-name" data-kit-account>{row.account ?? W.accountUnknown}</span>
        <span className="kit-note">{row.project} · {driftRoleWords(row.role)}</span>
        <span className={`kit-state kit-state--${row.state}`} data-kit-state-label>{driftLabelOf(row)}</span>
      </div>
      {pin !== null && <p className={pin.tone === 'warn' ? 'kit-warning' : 'kit-note'} data-kit-pin={pin.tone}>{pin.text}</p>}
      {launch !== null && <p className="kit-warning" data-kit-launch={row.launch?.state}>{launch.text}</p>}
      {ccrcPackage !== null && <p className="kit-warning" data-kit-ccrc-package>{ccrcPackage}</p>}
      {/* A row unmeasured only because its pin's launch is refused or unreadable (no reason of its own) says so in its launch line. */}
      {row.state === 'unmeasured' && (row.why !== null || launch === null) && <p className="kit-note" data-kit-why>{unmeasuredWords(row.why)}</p>}
      {own.length > 0 && (
        <>
          <p className="kit-note">{W.homeOnly}</p>
          {own.map((line) => <p key={line} className="kit-note" data-kit-home-only>{line}</p>)}
        </>
      )}
      {row.state === 'differs' && (
        <>
          <p className="kit-note">{W.missing}</p>
          {row.missing.length === 0 ? <p className="kit-note">{W.noneMissing}</p> : <Names names={row.missing} data="missing" />}
          <p className="kit-note">{W.extra}</p>
          {row.extra.length === 0 ? <p className="kit-note">{W.noneExtra}</p> : <Names names={row.extra} data="extra" />}
        </>
      )}
    </li>
  );
}

// ── Layers ──

/** The door refuses a role write before the seed (`seed-first`); the screen shows that row read-only and says why. A separate
 *  component from the editable row so the editable row's hooks never come and go with `seeded`. */
function LayerItem({ ctx, row, store, sources, seeded, held, reading, reread }: {
  readonly ctx: SectionCtx; readonly row: LayerRow; readonly store: readonly KitPackage[]; readonly sources: readonly KitSource[]; readonly seeded: boolean;
  readonly held: readonly string[]; readonly reading: boolean; readonly reread: (done: boolean) => Promise<void>;
}): ReactNode {
  if (row.scope === 'role' && !seeded) {
    return (
      <li className="kit-item" data-kit-layer={`${row.scope}:${row.key}`}>
        <p className="kit-name">{`Role: ${row.key}`}</p>
        {row.packages.length === 0 ? <p className="kit-note">{W.emptyLayer}</p> : <Names names={row.packages} />}
        <TrustNotices names={row.packages} store={store} sources={sources} />
        <p className="kit-note" data-kit-roles-from-seed>{roleRowWords(row.key, held)}</p>
      </li>
    );
  }
  return <EditableLayerItem ctx={ctx} row={row} store={store} sources={sources} reading={reading} reread={reread} />;
}

/** F4: one warning per package of the layer whose source is not trusted, from `layerNoticesOf` (L1). */
function TrustNotices({ names, store, sources }: { readonly names: readonly string[]; readonly store: readonly KitPackage[]; readonly sources: readonly KitSource[] }): ReactNode {
  return layerNoticesOf(names, store, sources).map((n) => (
    <p key={n.name} className="kit-warning" data-kit-untrusted={n.name}>{`${n.name}: ${n.text}`}</p>
  ));
}

function EditableLayerItem({ ctx, row, store, sources, reading, reread }: {
  readonly ctx: SectionCtx; readonly row: LayerRow; readonly store: readonly KitPackage[]; readonly sources: readonly KitSource[];
  readonly reading: boolean; readonly reread: (done: boolean) => Promise<void>;
}): ReactNode {
  const card = `layer:${row.scope}:${row.key}`;
  const door = useCardDoor(ctx, card, refuse);
  const hold = useSettling();
  const [pick, setPick] = useState('');
  const choices = addChoicesOf(store, row.packages, sources);
  const off = door.busy || hold.settling || reading || ctx.held(card);
  const save = (next: readonly string[], then?: () => void): void => {
    hold.hold();
    void door.run(() => api.setKitLayer(row.scope, row.key, next), layerSavedWords, async (o) => { if (o === 'done') then?.(); await hold.settle(() => reread(o === 'done')); });
  };
  return (
    <li className="kit-item" data-kit-layer={`${row.scope}:${row.key}`}>
      <p className="kit-name">{row.scope === 'role' ? `Role: ${row.key}` : `Project: ${row.key}`}</p>
      {row.packages.length === 0 ? <p className="kit-note">{W.emptyLayer}</p> : (
        <ul className="kit-chips">
          {row.packages.map((n) => (
            <li key={n} className="kit-chip" data-kit-layer-package={n}>
              <span>{n}</span>
              <Button
                variant="ghost" size="fit" disabled={off} aria-label={`${W.remove} ${n} from ${row.key}`}
                onClick={() => save(row.packages.filter((x) => x !== n))}
              >
                {W.remove}
              </Button>
            </li>
          ))}
        </ul>
      )}
      <TrustNotices names={row.packages} store={store} sources={sources} />
      <div className="kit-actions">
        <Select aria-label={`Add a package to ${row.key}`} value={pick} disabled={off || choices.length === 0} onChange={(e) => setPick(e.currentTarget.value)}>
          <option value="">{W.addChoose}</option>
          {choices.map((c) => <option key={c.name} value={c.name}>{c.label}</option>)}
        </Select>
        <Button
          variant="primary" size="fit" disabled={off || pick === ''} aria-label={`${W.add} to ${row.key}`}
          onClick={() => save([...row.packages, pick], () => setPick(''))}
        >
          {W.add}
        </Button>
      </div>
      {ctx.confirmFor(card)}
      <DoorLines said={door.said} refusal={door.refusal} card={card} />
    </li>
  );
}

// ── Packages and sources ──

function PackageItem({ pkg, sources }: { readonly pkg: KitPackage; readonly sources: readonly KitSource[] }): ReactNode {
  const warning = hookWarningOf(pkg);
  const notice = trustNoticeOf(pkg, sources);
  return (
    <li className="kit-item" data-kit-package={pkg.name}>
      <div className="kit-item-head">
        <span className="kit-name">{pkg.name}</span>
        <span className="kit-note">{pkg.version} · {sourceNameWords(pkg.source)}</span>
      </div>
      <p className="kit-note">{partsLine(pkg)}</p>
      {notice !== null && <p className="kit-warning" data-kit-untrusted={pkg.name}>{notice}</p>}
      {warning !== null && <p className="kit-warning" data-kit-hook-warning>{warning}</p>}
    </li>
  );
}

function SourceItem({ ctx, source, reading, reread }: {
  readonly ctx: SectionCtx; readonly source: KitSource; readonly reading: boolean; readonly reread: (done: boolean) => Promise<void>;
}): ReactNode {
  const card = `source:${source.name}`;
  const door = useCardDoor(ctx, card, refuse);
  const hold = useSettling();
  const off = door.busy || hold.settling || reading || ctx.held(card);
  return (
    <li className="kit-item" data-kit-source={source.name}>
      <div className="kit-item-head">
        <span className="kit-name">{sourceNameWords(source.name)}</span>
        <span className="kit-note">{source.location === '' ? SOURCE_KIND_LABEL[source.kind] : `${SOURCE_KIND_LABEL[source.kind]} · ${source.location}`}</span>
        <span className="kit-note" data-kit-trust>{source.trusted ? W.trusted : W.notTrusted}</span>
      </div>
      {source.name !== '' && (
        <div className="kit-actions">
          <Button
            variant="ghost" size="fit" disabled={off} aria-label={`${source.trusted ? W.stopTrusting : W.trust} ${source.name}`}
            onClick={() => {
              hold.hold();
              void door.run(() => api.setKitSourceTrust(source.name, !source.trusted), sourceSavedWords, async (o) => { await hold.settle(() => reread(o === 'done')); });
            }}
          >
            {source.trusted ? W.stopTrusting : W.trust}
          </Button>
        </div>
      )}
      {ctx.confirmFor(card)}
      <DoorLines said={door.said} refusal={door.refusal} card={card} />
    </li>
  );
}

// ── Seed ──

function SeedPart({ ctx, plan, expect, held, reading, reread }: {
  readonly ctx: SectionCtx; readonly plan: SeedPlan; readonly expect: SeedExpectation; readonly held: readonly string[];
  readonly reading: boolean; readonly reread: (done: boolean) => Promise<void>;
}): ReactNode {
  const card = 'seed';
  const door = useCardDoor(ctx, card, refuse);
  const hold = useSettling();
  const heldLine = seedRoleLayersHeldLine(held);
  const left = seedLeftOutLines(plan.leftOut, plan.packages);
  return (
    <>
      <p className="kit-summary" data-kit-seed-counts>{seedCountsLine(plan)}</p>
      {plan.majority.length === 0 ? <p className="kit-note">{seedEmptyMajorityWords(plan)}</p> : (
        <>
          <p className="kit-note">{W.seedMajority}</p>
          <Names names={plan.majority} data="majority" />
        </>
      )}
      {left.length > 0 && (
        <div data-kit-left-out>
          <p className="kit-note">{W.seedLeftOutTitle}</p>
          <ul className="kit-list">{left.map((l) => <li key={l} className="kit-note">{l}</li>)}</ul>
        </div>
      )}
      {heldLine !== null && <p className="kit-warning" data-kit-roles-held>{heldLine}</p>}
      <div className="kit-actions">
        <Button
          variant="primary" size="fit" disabled={door.busy || hold.settling || reading || heldLine !== null || ctx.held(card)}
          onClick={() => {
            hold.hold();
            void door.run(() => api.applyKitSeed(expect), seedAppliedWords, async (o) => { await hold.settle(() => reread(o === 'done')); });
          }}
        >
          {door.busy || hold.settling ? W.applying : W.apply}
        </Button>
      </div>
      {ctx.confirmFor(card)}
      <DoorLines said={door.said} refusal={door.refusal} card={card} />
    </>
  );
}

// ── Services (Kit W5): the console's sign-in to a remote OAuth service ──

/** Where the OAuth services' gateway lane stands, read once on open: its row's Live or Shadow, `absent` when the answer holds no row
 *  for it, `unread` when the read failed, `pending` until it answers. Only `live` hides the fallback line, so nothing is hidden on a guess. */
type OauthLane = 'pending' | 'live' | 'shadow' | 'absent' | 'unread';
function useOauthLane(): OauthLane {
  const [lane, setLane] = useState<OauthLane>('pending');
  useEffect(() => {
    let mounted = true;
    api.laneArm().then((v) => {
      if (!mounted) return;
      const row = v.lanes.find((l) => l.lane === KIT_GATEWAY_OAUTH_LANE);
      setLane(row === undefined ? 'absent' : row.live ? 'live' : 'shadow');
    }, () => { if (mounted) setLane('unread'); });
    return () => { mounted = false; };
  }, []);
  return lane;
}

/** One service: its state in words, Sign in (and Use a pasted address), the paste field while a paste sign-in is open, Check again,
 *  Sign out, and the fallback line. Every act goes through the card door; only Sign in asks the step-up, as the server decides. */
function ServiceItem({ ctx, svc, lane, reading, reread }: {
  readonly ctx: SectionCtx; readonly svc: SignInService; readonly lane: OauthLane; readonly reading: boolean; readonly reread: () => Promise<void>;
}): ReactNode {
  const card = `service:${svc.service}`;
  const door = useCardDoor(ctx, card, signInRefusalOf);
  const hold = useSettling();
  // The authorization address of a sign-in started in paste mode: the button the operator taps opens it (on the tap, so no pop-up is
  // blocked). It is no secret. The pasted ADDRESS is another matter: it carries the code, so it lives in the input alone, never in state.
  const [pasteUrl, setPasteUrl] = useState<string | null>(null);
  const [emptyPaste, setEmptyPaste] = useState(false);
  const field = useRef<HTMLInputElement>(null);
  const off = door.busy || hold.settling || reading || ctx.held(card);
  const signedUp = svc.state !== 'signed-out';
  const homes = svc.adapter === null || lane !== 'live' ? serviceHomesLine(svc.homes) : null;
  const settle = async (): Promise<void> => { await hold.settle(reread); };

  const start = (mode: 'callback' | 'paste'): void => {
    hold.hold();
    setEmptyPaste(false);
    setPasteUrl(null);
    const got: { url: string | null } = { url: null };
    void door.run(
      async () => { got.url = authorizeUrlOf(await api.kitSignIn(svc.service, mode)); },
      () => (got.url === null ? [SW.signInNoAddress] : mode === 'paste' ? [SW.signInOpened] : [SW.signInGoing]),
      async (o) => {
        if (o === 'done' && got.url !== null) {
          if (mode === 'paste') setPasteUrl(got.url);
          else window.location.assign(got.url);
        }
        await settle();
      },
    );
  };
  const finish = (): void => {
    const el = field.current;
    const text = el === null ? '' : el.value.trim();
    // Cleared before the post is sent, whatever the answer: the address is used once.
    if (el !== null) el.value = '';
    if (text === '') { setEmptyPaste(true); return; }
    setEmptyPaste(false);
    setPasteUrl(null);
    hold.hold();
    void door.run(() => api.kitSignInCode(svc.service, text), pasteFinishWords, settle);
  };
  const act = (call: () => Promise<unknown>, words: (answer: unknown) => readonly string[]): void => {
    hold.hold();
    setPasteUrl(null);
    setEmptyPaste(false);
    void door.run(call, words, settle);
  };

  return (
    <li className="kit-item" data-kit-service={svc.service} data-kit-service-state-word={svc.state}>
      <p className="kit-name">{svc.service.charAt(0).toUpperCase() + svc.service.slice(1)} <span className="kit-note">{svc.host}</span></p>
      <p className="kit-summary" data-kit-service-state>{serviceStateLine(svc)}</p>
      {svc.state === 'signed-in' && svc.dropped > 0 && <p className="kit-note">{SW.droppedLine(svc.dropped)}</p>}
      {svc.adapter === null ? <p className="kit-note">{SW.noAdapter}</p> : (
        <div className="kit-actions">
          <Button variant="primary" size="fit" disabled={off} onClick={() => start('callback')}>{SW.signIn}</Button>
          <Button variant="ghost" size="fit" disabled={off} onClick={() => start('paste')}>{SW.signInPasted}</Button>
          {signedUp && <Button variant="ghost" size="fit" disabled={off} onClick={() => act(() => api.kitServiceCheck(svc.service), checkWords)}>{SW.checkAgain}</Button>}
          {signedUp && <Button variant="ghost" size="fit" disabled={off} onClick={() => act(() => api.kitServiceSignOut(svc.service), signOutWords)}>{SW.signOut}</Button>}
        </div>
      )}
      {pasteUrl !== null && (
        <div className="kit-paste" data-kit-paste>
          <div className="kit-actions">
            {/* Opened on the tap itself (a pop-up opened after an await may be blocked), with no opener. */}
            <Button variant="ghost" size="fit" onClick={() => { window.open(pasteUrl, '_blank', 'noopener,noreferrer'); }}>{SW.openSignIn}</Button>
          </div>
          <p className="kit-note">{SW.pasteHelp}</p>
          <label className="kit-note" htmlFor={`kit-paste-${svc.service}`}>{SW.pasteLabel}</label>
          <input
            id={`kit-paste-${svc.service}`} ref={field} className="kit-paste-field" type="password" {...SECRET_INPUT}
            disabled={off}
          />
          {emptyPaste && <p className="kit-warning" role="status">{SW.pasteEmpty}</p>}
          <div className="kit-actions"><Button variant="primary" size="fit" disabled={off} onClick={finish}>{SW.finishPaste}</Button></div>
        </div>
      )}
      {homes !== null && <p className="kit-note" data-kit-service-homes>{homes}</p>}
      {ctx.confirmFor(card)}
      <DoorLines said={door.said} refusal={door.refusal} card={card} />
    </li>
  );
}

/** The sign-in's return notice, drawn at the top of the page whatever state the store read is in (it is consumed from the address once). */
function SignInNotice({ notice }: { readonly notice: { readonly tone: 'ok' | 'warn'; readonly text: string } | null }): ReactNode {
  return notice === null ? null : <p className={notice.tone === 'ok' ? 'kit-note' : 'kit-warning'} role="status" data-kit-signin-notice={notice.tone}>{notice.text}</p>;
}

/** The part under the gateway line: one row per remote service from `GET /api/kit/services`. */
function ServicesPart({ ctx, read, reading, reread }: {
  readonly ctx: SectionCtx; readonly read: KitRead<KitServicesAnswer> | null; readonly reading: boolean; readonly reread: () => Promise<void>;
}): ReactNode {
  const lane = useOauthLane();
  const rows = read?.kind === 'view' ? read.view.services : null;
  return (
    <div className="kit-part" data-kit-services>
      <h3 className="kit-subtitle">{SW.title}</h3>
      <ReadNote part="services" read={read} />
      {rows !== null && (
        <ul className="kit-list">
          {rows.map((s) => <ServiceItem key={s.service} ctx={ctx} svc={s} lane={lane} reading={reading} reread={reread} />)}
        </ul>
      )}
    </div>
  );
}

export function KitScreen({ stepUpDeps = NO_STEP_UP_DEPS }: { readonly stepUpDeps?: StepUpDeps }): ReactNode {
  const store = useKitRead(() => api.kitStore());
  const drift = useKitRead(() => api.kitDrift());
  const seed = useKitRead(() => api.kitSeedPreview());
  const services = useKitRead(() => api.kitServices());
  // The callback's return (`?signin=<word>`) is read once and taken out of the address, so a reload does not show it again. The raw
  // value is never drawn: `signInNoticeOf` maps it through the words table. An effect, so a double mount still finds it set.
  const [notice, setNotice] = useState<{ readonly tone: 'ok' | 'warn'; readonly text: string } | null>(null);
  useEffect(() => {
    const got = takeSignInParam(window.location.search);
    if (got === null) return;
    setNotice(signInNoticeOf(got.word));
    window.history.replaceState(window.history.state, '', `${window.location.pathname}${got.rest}${window.location.hash}`);
  }, []);
  const stepUp = useStepUp(ASSUME_FRESH, stepUpDeps);
  const [asking, setAsking] = useState<string | null>(null);
  const ask = useCallback((card: string | null): void => { setAsking(card); }, []);
  const confirmFor = useCallback((card: string): ReactNode => (asking === card ? <ConfirmItsYou stepUp={stepUp} subject="the kit" /> : null), [asking, stepUp]);
  // This screen's doors read refusals through `kitRefusalText`, never the Overlord designation's gate; the section context's `gate` is
  // therefore never consulted here.
  const ctx: SectionCtx = { stepUp, gate: { kind: 'absent' }, confirmFor, ask, held: (card) => asking === card && stepUp.needed };

  const readAll = async (): Promise<void> => { await Promise.all([store.reread(), drift.reread(), seed.reread(), services.reread()]); };
  /** After a layer or a source act: a save moved the store and what drifts from it; a refusal only the store. A step-up moved nothing.
   *  A row settles on the store read; the drift census runs unawaited (A2), so a slow fleet box never keeps a row greyed. */
  const afterWrite = async (done: boolean): Promise<void> => { if (done) void drift.reread(); await store.reread(); };
  /** After the seed: it moved all three; a refusal (the homes changed, already seeded) re-reads the preview and the store. Apply
   *  settles on the store and the preview; the drift census runs unawaited. */
  const afterSeed = async (done: boolean): Promise<void> => { if (done) void drift.reread(); await Promise.all([store.reread(), seed.reread()]); };

  const kit = store.read?.kind === 'view' ? store.read.view : null;
  const gatewayLine = kit === null ? null : gatewayLineOf(kit.gateway);
  // Kit W5 (final review I1): the OAuth services' own record, the shadow record the `kit-gateway-oauth` row's Live confirm names.
  const gatewayOAuthLine = kit === null ? null : gatewayOAuthLineOf(kit.gatewayOAuth);
  // Review 4749 F9b: a failed live tool-list fetch's word, for a service the Services part reads as signed in.
  const catalogFailedLines = kit === null ? [] : gatewayCatalogFailedLines(kit.gatewayOAuth, services.read?.kind === 'view' ? services.read.view.services : null);
  const driftV = drift.read?.kind === 'view' ? drift.read.view : null;
  const seedV = seed.read?.kind === 'view' ? seed.read.view : null;
  const back = { label: 'Back to Settings', onClick: () => navigate('/settings') };
  // M9: a read is a census on the fleet box, so Read again is held while any read is in flight.
  const reading = store.reading || drift.reading || seed.reading || services.reading;
  const actions = <Button variant="ghost" size="fit" disabled={reading} onClick={() => { void readAll(); }}>{W.readAgain}</Button>;

  if (store.read?.kind === 'absent') {
    return (
      <PageScaffold title={W.title} back={back}>
        <SignInNotice notice={notice} />
        <p className="kit-note" role="status" data-kit-absent>{W.absent}</p>
      </PageScaffold>
    );
  }
  const preview = seedV !== null && !seedV.seeded ? seedV : null;
  const seedPart = seedPartOf(store.read, seed.read);
  return (
    <PageScaffold title={W.title} back={back} actions={actions}>
      <SignInNotice notice={notice} />
      <div className="kit-place" data-kit-place>
        <Section level={2} title={W.driftTitle} purpose={W.driftPurpose} data-kit-part="drift">
          <div className="kit-part">
            <ReadNote part="drift" read={drift.read} />
            {driftV !== null && (
              <>
                <p className="kit-summary" data-kit-drift-summary>{driftSummary(driftV.rows)}</p>
                {driftV.rows.length === 0 ? <p className="kit-note">{W.noSessions}</p> : (
                  <ul className="kit-list">{sortDriftRows(driftV.rows).map((r) => <DriftItem key={r.sessionId} row={r} />)}</ul>
                )}
              </>
            )}
          </div>
        </Section>
        <Section level={2} title={W.layersTitle} purpose={W.layersPurpose} data-kit-part="layers">
          <div className="kit-part">
            <ReadNote part="store" read={store.read} />
            {seedPart === 'seeded' && <p className="kit-note" data-kit-seeded>{W.seeded}</p>}
            {kit !== null && (
              <ul className="kit-list">
                {layerRowsOf(kit.layers).map((r) => (
                  <LayerItem
                    key={`${r.scope}:${r.key}`} ctx={ctx} row={r} store={kit.packages} sources={kit.sources} seeded={kit.seeded}
                    held={heldRolesOf(preview === null ? null : preview.roleLayersHeld, kit.layers, kit.seeded)} reading={store.reading} reread={afterWrite}
                  />
                ))}
              </ul>
            )}
          </div>
        </Section>
        <Section level={2} title={W.packagesTitle} purpose={W.packagesPurpose} data-kit-part="packages">
          <div className="kit-part">
            <ReadNote part="store" read={store.read} />
            {kit !== null && (
              <>
                {gatewayLine !== null && <p className="kit-note" data-kit-gateway>{gatewayLine}</p>}
                {gatewayOAuthLine !== null && <p className="kit-note" data-kit-gateway-oauth>{gatewayOAuthLine}</p>}
                {catalogFailedLines.map((l) => <p key={l} className="kit-note" data-kit-gateway-oauth-failed>{l}</p>)}                <ServicesPart ctx={ctx} read={services.read} reading={services.reading} reread={services.reread} />
                {kit.packages.length === 0 ? <p className="kit-note">{W.noPackages}</p> : (
                  <ul className="kit-list">{kit.packages.map((p) => <PackageItem key={p.name} pkg={p} sources={kit.sources} />)}</ul>
                )}
                {kit.sources.length === 0 ? <p className="kit-note">{W.noSources}</p> : (
                  <ul className="kit-list">{kit.sources.map((s) => <SourceItem key={s.name} ctx={ctx} source={s} reading={store.reading} reread={afterWrite} />)}</ul>
                )}
              </>
            )}
          </div>
        </Section>
        {seedPart === 'show' && (
          <Section level={2} title={W.seedTitle} purpose={W.seedPurpose} data-kit-part="seed">
            <div className="kit-part">
              <ReadNote part="seed" read={seed.read} />
              {preview !== null && <SeedPart ctx={ctx} plan={preview.plan} expect={preview.expect} held={preview.roleLayersHeld} reading={store.reading} reread={afterSeed} />}
            </div>
          </Section>
        )}
      </div>
    </PageScaffold>
  );
}
