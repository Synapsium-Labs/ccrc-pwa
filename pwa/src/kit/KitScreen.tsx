// The console's Kit place (Kit W1 Task B1; spec "Kit", §10): `/kit`, one screen of four parts in order, each drawn from one of three
// reads. Ring L4, context C12: it decides nothing; every word is `kitWords.ts`' (L1).
//
//   Drift                 `GET /api/kit/drift`   each live session against the kit it would get, and "N of M sessions differ, K unmeasured"
//   Layers                `GET /api/kit`         a row per role, then the stored project layers; Remove and an add picker, each a layer door call
//   Packages and sources  `GET /api/kit`         each package's version, source, parts and hook warning; each source's trust toggle
//   Seed                  `GET /api/kit/seed`    only while unseeded: the preview, and Apply, which carries the preview's expectation unchanged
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
import type { DriftRow, KitPackage, KitSource, SeedPlan, SeedExpectation } from '../../../shared/kit';
import { ConfirmItsYou } from '../accounts/ConfirmItsYou';
import { useStepUp, type StepUpDeps } from '../accounts/useStepUp';
import { api } from '../lib/api';
import { navigate } from '../lib/router';
import { DoorLines, useCardDoor, type SectionCtx } from '../screens/settings/overlordCards';
import {
  DRIFT_STATE_LABEL, KIT_WORDS as W, addChoicesOf, driftSummary, hookWarningOf, kitReadWords, kitRefusalText, layerRowsOf,
  layerSavedWords, partsLine, seedAppliedWords, seedEmptyMajorityWords, seedCountsLine, seedLeftOutLines, seedRoleLayersHeldLine, sortDriftRows,
  sourceSavedWords, unmeasuredWords, type KitRead, type LayerRow, KIT_PART_NAMES,
} from './kitWords';
import './kit.css';

const NO_STEP_UP_DEPS: StepUpDeps = {};
/** The screen acts first and shows the step on `step-up-required` (`useStepUp`'s rule): the server's gate is the authority. */
const ASSUME_FRESH = Infinity;
const refuse = (err: unknown): string => kitRefusalText(err);

/** One of the three reads, kept as its `KitRead` (every answer read, a refusal and a 404 included, so the part can say which read
 *  failed and why). `null` is the read in flight. It is `useCardRead`'s idiom without its `T | null` parse: that reader would need a
 *  cast to hand back a typed view, and the card read is shared with other cards, so it is left as it is. The newest read wins. */
function useKitRead<T>(call: () => Promise<KitRead<T>>): { readonly read: KitRead<T> | null; readonly reread: () => Promise<void> } {
  const [read, setRead] = useState<KitRead<T> | null>(null);
  const seq = useRef(0);
  const mounted = useRef(true);
  const reread = async (): Promise<void> => {
    const mine = ++seq.current;
    const r = await call();
    if (mine === seq.current && mounted.current) setRead(r);
  };
  useEffect(() => { mounted.current = true; void reread(); return () => { mounted.current = false; }; }, []);
  return { read, reread };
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
  return (
    <li className="kit-item" data-kit-drift-row={row.sessionId} data-kit-state={row.state}>
      <div className="kit-item-head">
        <span className="kit-name" data-kit-account>{row.account ?? W.accountUnknown}</span>
        <span className="kit-note">{row.project} · {row.role}</span>
        <span className={`kit-state kit-state--${row.state}`} data-kit-state-label>{DRIFT_STATE_LABEL[row.state]}</span>
      </div>
      {row.state === 'unmeasured' && <p className="kit-note" data-kit-why>{unmeasuredWords(row.why)}</p>}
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
function LayerItem({ ctx, row, store, seeded, reread }: {
  readonly ctx: SectionCtx; readonly row: LayerRow; readonly store: readonly KitPackage[]; readonly seeded: boolean;
  readonly reread: (done: boolean) => Promise<void>;
}): ReactNode {
  if (row.scope === 'role' && !seeded) {
    return (
      <li className="kit-item" data-kit-layer={`${row.scope}:${row.key}`}>
        <p className="kit-name">{`Role: ${row.key}`}</p>
        {row.packages.length === 0 ? <p className="kit-note">{W.emptyLayer}</p> : <Names names={row.packages} />}
        <p className="kit-note" data-kit-roles-from-seed>{W.rolesFromSeed}</p>
      </li>
    );
  }
  return <EditableLayerItem ctx={ctx} row={row} store={store} reread={reread} />;
}

function EditableLayerItem({ ctx, row, store, reread }: {
  readonly ctx: SectionCtx; readonly row: LayerRow; readonly store: readonly KitPackage[]; readonly reread: (done: boolean) => Promise<void>;
}): ReactNode {
  const card = `layer:${row.scope}:${row.key}`;
  const door = useCardDoor(ctx, card, refuse);
  const [pick, setPick] = useState('');
  const choices = addChoicesOf(store, row.packages);
  const off = door.busy || ctx.held(card);
  const save = (next: readonly string[], then?: () => void): void => {
    void door.run(() => api.setKitLayer(row.scope, row.key, next), layerSavedWords, async (o) => { if (o === 'done') then?.(); await reread(o === 'done'); });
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
      <div className="kit-actions">
        <Select aria-label={`Add a package to ${row.key}`} value={pick} disabled={off || choices.length === 0} onChange={(e) => setPick(e.currentTarget.value)}>
          <option value="">{W.addChoose}</option>
          {choices.map((n) => <option key={n} value={n}>{n}</option>)}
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

function PackageItem({ pkg }: { readonly pkg: KitPackage }): ReactNode {
  const warning = hookWarningOf(pkg);
  return (
    <li className="kit-item" data-kit-package={pkg.name}>
      <div className="kit-item-head">
        <span className="kit-name">{pkg.name}</span>
        <span className="kit-note">{pkg.version} · {pkg.source}</span>
      </div>
      <p className="kit-note">{partsLine(pkg)}</p>
      {warning !== null && <p className="kit-warning" data-kit-hook-warning>{warning}</p>}
    </li>
  );
}

function SourceItem({ ctx, source, reread }: {
  readonly ctx: SectionCtx; readonly source: KitSource; readonly reread: (done: boolean) => Promise<void>;
}): ReactNode {
  const card = `source:${source.name}`;
  const door = useCardDoor(ctx, card, refuse);
  const off = door.busy || ctx.held(card);
  return (
    <li className="kit-item" data-kit-source={source.name}>
      <div className="kit-item-head">
        <span className="kit-name">{source.name === '' ? W.unnamedSource : source.name}</span>
        <span className="kit-note">{source.location === '' ? source.kind : `${source.kind} · ${source.location}`}</span>
        <span className="kit-note" data-kit-trust>{source.trusted ? W.trusted : W.notTrusted}</span>
      </div>
      {source.name !== '' && (
        <div className="kit-actions">
          <Button
            variant="ghost" size="fit" disabled={off} aria-label={`${source.trusted ? W.stopTrusting : W.trust} ${source.name}`}
            onClick={() => { void door.run(() => api.setKitSourceTrust(source.name, !source.trusted), sourceSavedWords, async (o) => { await reread(o === 'done'); }); }}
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

function SeedPart({ ctx, plan, expect, held, reread }: {
  readonly ctx: SectionCtx; readonly plan: SeedPlan; readonly expect: SeedExpectation; readonly held: readonly string[];
  readonly reread: (done: boolean) => Promise<void>;
}): ReactNode {
  const card = 'seed';
  const door = useCardDoor(ctx, card, refuse);
  const heldLine = seedRoleLayersHeldLine(held);
  const left = seedLeftOutLines(plan.leftOut);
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
          variant="primary" size="fit" disabled={door.busy || heldLine !== null || ctx.held(card)}
          onClick={() => { void door.run(() => api.applyKitSeed(expect), seedAppliedWords, async (o) => { await reread(o === 'done'); }); }}
        >
          {door.busy ? W.applying : W.apply}
        </Button>
      </div>
      {ctx.confirmFor(card)}
      <DoorLines said={door.said} refusal={door.refusal} card={card} />
    </>
  );
}

export function KitScreen({ stepUpDeps = NO_STEP_UP_DEPS }: { readonly stepUpDeps?: StepUpDeps }): ReactNode {
  const store = useKitRead(() => api.kitStore());
  const drift = useKitRead(() => api.kitDrift());
  const seed = useKitRead(() => api.kitSeedPreview());
  const stepUp = useStepUp(ASSUME_FRESH, stepUpDeps);
  const [asking, setAsking] = useState<string | null>(null);
  const ask = useCallback((card: string | null): void => { setAsking(card); }, []);
  const confirmFor = useCallback((card: string): ReactNode => (asking === card ? <ConfirmItsYou stepUp={stepUp} subject="the kit" /> : null), [asking, stepUp]);
  // This screen's doors read refusals through `kitRefusalText`, never the Overlord designation's gate; the section context's `gate` is
  // therefore never consulted here.
  const ctx: SectionCtx = { stepUp, gate: { kind: 'absent' }, confirmFor, ask, held: (card) => asking === card && stepUp.needed };

  const readAll = async (): Promise<void> => { await Promise.all([store.reread(), drift.reread(), seed.reread()]); };
  /** After a layer or a source act: a save moved the store and what drifts from it; a refusal only the store. A step-up moved nothing. */
  const afterWrite = async (done: boolean): Promise<void> => { await (done ? Promise.all([store.reread(), drift.reread()]) : store.reread()); };
  /** After the seed: it moved all three; a refusal (the homes changed, already seeded) re-reads the preview and the store. */
  const afterSeed = async (done: boolean): Promise<void> => { await (done ? readAll() : Promise.all([store.reread(), seed.reread()])); };

  const kit = store.read?.kind === 'view' ? store.read.view : null;
  const driftV = drift.read?.kind === 'view' ? drift.read.view : null;
  const seedV = seed.read?.kind === 'view' ? seed.read.view : null;
  const back = { label: 'Back to Settings', onClick: () => navigate('/settings') };
  const actions = <Button variant="ghost" size="fit" onClick={() => { void readAll(); }}>{W.readAgain}</Button>;

  if (store.read?.kind === 'absent') {
    return (
      <PageScaffold title={W.title} back={back}>
        <p className="kit-note" role="status" data-kit-absent>{W.absent}</p>
      </PageScaffold>
    );
  }
  const preview = seedV !== null && !seedV.seeded ? seedV : null;
  const showSeed = preview !== null || (seedV === null && kit !== null && !kit.seeded);
  return (
    <PageScaffold title={W.title} back={back} actions={actions}>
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
            {kit !== null && (
              <ul className="kit-list">
                {layerRowsOf(kit.layers).map((r) => <LayerItem key={`${r.scope}:${r.key}`} ctx={ctx} row={r} store={kit.packages} seeded={kit.seeded} reread={afterWrite} />)}
              </ul>
            )}
          </div>
        </Section>
        <Section level={2} title={W.packagesTitle} purpose={W.packagesPurpose} data-kit-part="packages">
          <div className="kit-part">
            {kit !== null && (
              <>
                {kit.packages.length === 0 ? <p className="kit-note">{W.noPackages}</p> : (
                  <ul className="kit-list">{kit.packages.map((p) => <PackageItem key={p.name} pkg={p} />)}</ul>
                )}
                {kit.sources.length === 0 ? <p className="kit-note">{W.noSources}</p> : (
                  <ul className="kit-list">{kit.sources.map((s) => <SourceItem key={s.name} ctx={ctx} source={s} reread={afterWrite} />)}</ul>
                )}
              </>
            )}
          </div>
        </Section>
        {showSeed && (
          <Section level={2} title={W.seedTitle} purpose={W.seedPurpose} data-kit-part="seed">
            <div className="kit-part">
              <ReadNote part="seed" read={seed.read} />
              {preview !== null && <SeedPart ctx={ctx} plan={preview.plan} expect={preview.expect} held={preview.roleLayersHeld} reread={afterSeed} />}
            </div>
          </Section>
        )}
      </div>
    </PageScaffold>
  );
}
