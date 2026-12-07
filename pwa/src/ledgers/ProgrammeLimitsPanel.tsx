// Programme limits (docs/superpowers/specs/2026-12-07-programme-limits-design.md §2.1): the programme's Limits panel, a fold on
// the Work map under the goals, beside the key documents. Folded by default, and it reads nothing until it is opened.
//
// It shows the five numbers ("default" while the programme has no record of its own), the mode, and last week's would-refuse
// counts by word. Edit opens a sheet with the five fields; Save posts exactly those five keys once. A refusal is said in the
// sheet, which stays open: a 400's detail verbatim (the server names the field and its range), a 403 as the operator line.
import { useCallback, useId, useState } from 'react';
import type { ReactNode } from 'react';
import { Button, EmptyState, QC_ACTIONS, Sheet } from '@overlord/ui';
import { LIMIT_KEYS, LIMIT_REFUSAL_WORDS, type ProgrammeLimits, type ProgrammeLimitsView } from '../../../shared/programme-limits';
import { api } from '../lib/api';
import { FoldHead } from './WorkMapTab';
import {
  LIMIT_LABEL, LIMIT_REFUSAL_WORD, LIMITS_MODE_NOTE, LIMITS_MODE_WORD, LIMITS_WORDS, asLimitsView, limitsOfForm, limitsSaveWords,
  timesWord, type LimitKey,
} from './programmeLimitsWords';

type Reader = (slug: string) => Promise<unknown>;
type Writer = (slug: string, limits: ProgrammeLimits) => Promise<{ status: number; body: unknown }>;
const readDefault: Reader = (slug) => api.programmeLimits(slug);
const writeDefault: Writer = (slug, limits) => api.setProgrammeLimits(slug, limits);

type Read = { kind: 'idle' } | { kind: 'loading' } | { kind: 'failed' } | { kind: 'read'; view: ProgrammeLimitsView };

export function ProgrammeLimitsPanel({ slug, read = readDefault, write = writeDefault }: {
  slug: string; read?: Reader; write?: Writer;
}): ReactNode {
  const regionId = useId();
  const [open, setOpen] = useState(false);
  const [state, setState] = useState<Read>({ kind: 'idle' });
  const [editing, setEditing] = useState(false);

  const load = useCallback((): void => {
    setState({ kind: 'loading' });
    read(slug).then((raw) => {
      const view = asLimitsView(raw);
      setState(view === null ? { kind: 'failed' } : { kind: 'read', view });
    }, () => setState({ kind: 'failed' }));
  }, [read, slug]);

  const toggle = (): void => {
    const next = !open;
    setOpen(next);
    if (next && state.kind !== 'read') load();
  };

  let body: ReactNode = null;
  if (state.kind === 'loading' || state.kind === 'idle') body = <EmptyState data-state="loading">{LIMITS_WORDS.loading}</EmptyState>;
  else if (state.kind === 'failed') {
    body = (
      <EmptyState data-state="error">
        {LIMITS_WORDS.failed}{' '}
        <Button variant="ghost" size="fit" onClick={load}>{LIMITS_WORDS.tryAgain}</Button>
      </EmptyState>
    );
  } else body = <LimitsBody view={state.view} onEdit={() => setEditing(true)} />;

  return (
    <section className="pw-limits" aria-label={LIMITS_WORDS.title}>
      <FoldHead rowKey="programme-limits" open={open} onToggle={toggle} regionId={regionId}>
        <span className="pw-fold-title">{LIMITS_WORDS.title}</span>
      </FoldHead>
      {open && <div id={regionId}>{body}</div>}
      {editing && state.kind === 'read' && (
        <EditSheet slug={slug} view={state.view} write={write} onClose={() => setEditing(false)}
          onSaved={(view) => { setState({ kind: 'read', view }); setEditing(false); }} />
      )}
    </section>
  );
}

function LimitsBody({ view, onEdit }: { view: ProgrammeLimitsView; onEdit: () => void }): ReactNode {
  const counted = LIMIT_REFUSAL_WORDS.flatMap((w) => {
    const t = timesWord(view.wouldLast7d[w]);
    return t === null ? [] : [[w, t] as const];
  });
  return (
    <div className="pw-limits-body">
      <dl className="pw-limits-list">
        {LIMIT_KEYS.map((k) => (
          <div key={k} className="pw-limits-row">
            <dt>{LIMIT_LABEL[k]}</dt>
            <dd>{view.limits[k]}</dd>
          </div>
        ))}
      </dl>
      {view.isDefault && <p className="pw-limits-note"><span className="pw-limits-tag">{LIMITS_WORDS.default}</span></p>}
      <p className="pw-limits-note">{`${LIMITS_WORDS.mode}: ${LIMITS_MODE_WORD[view.mode]}. ${LIMITS_MODE_NOTE[view.mode]}`}</p>
      <h3 className="pw-limits-head">{LIMITS_WORDS.would}</h3>
      {counted.length === 0 ? <p className="pw-limits-note">{LIMITS_WORDS.wouldNone}</p> : (
        <ul className="pw-limits-would">
          {counted.map(([w, t]) => <li key={w}>{`${LIMIT_REFUSAL_WORD[w]}: ${t}`}</li>)}
        </ul>
      )}
      <Button variant="ghost" size="fit" onClick={onEdit}>{LIMITS_WORDS.edit}</Button>
    </div>
  );
}

function EditSheet({ slug, view, write, onClose, onSaved }: {
  slug: string; view: ProgrammeLimitsView; write: Writer; onClose: () => void; onSaved: (view: ProgrammeLimitsView) => void;
}): ReactNode {
  const ids = useId();
  const [form, setForm] = useState<Record<LimitKey, string>>(
    () => Object.fromEntries(LIMIT_KEYS.map((k) => [k, String(view.limits[k])])) as Record<LimitKey, string>);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const save = (): void => {
    if (busy) return;
    const limits = limitsOfForm(form);
    if (limits === null) { setError(LIMITS_WORDS.notWhole); return; }
    setBusy(true);
    setError(null);
    write(slug, limits).then(({ status, body }) => {
      setBusy(false);
      const why = limitsSaveWords(status, body);
      if (why !== null) { setError(why); return; }
      const next = asLimitsView(body);
      if (next === null) { setError(LIMITS_WORDS.saveFailed); return; }
      onSaved(next);
    }, () => { setBusy(false); setError(LIMITS_WORDS.saveFailed); });
  };

  return (
    <Sheet open onClose={onClose} title={LIMITS_WORDS.editTitle} footer={
      <div className={QC_ACTIONS}>
        <Button variant="primary" disabled={busy} onClick={save}>{busy ? LIMITS_WORDS.saving : LIMITS_WORDS.save}</Button>
        <Button variant="ghost" disabled={busy} onClick={onClose}>{LIMITS_WORDS.cancel}</Button>
      </div>
    }>
      <div className="pw-limits-form">
        {LIMIT_KEYS.map((k) => (
          <span key={k} className="caps-field">
            <label className="caps-label" htmlFor={`${ids}-${k}`}>{LIMIT_LABEL[k]}</label>
            <input id={`${ids}-${k}`} className="caps-input" type="number" inputMode="numeric" value={form[k]} disabled={busy}
              onChange={(e) => { const v = e.target.value; setForm((f) => ({ ...f, [k]: v })); }} />
          </span>
        ))}
        {error !== null && <p className="pw-limits-error" role="alert">{error}</p>}
      </div>
    </Sheet>
  );
}
