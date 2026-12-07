// The inspector's routing line says what runs, and asks only what it can measure (desktop polish T3d, D-6334).
// A class is "asked" only where its readback word could appear in the lane's live model string; the provider
// reaches `routeView` from the roster through the one reader, `accountProvider`.
import { describe, expect, it } from 'vitest';
import type { FleetSession, RosterWire } from '../../shared/api';
import { accountProvider } from '../src/lib/accounts';
import type { LaneModelsRead } from '../../shared/models';
import { classReadbackMeasurable } from '../src/lib/models';
import { routeView } from '../src/session/routeView';
import { routingLine } from '../src/session/routingLine';
import { fleetSession } from './fleetFixture';

type Route = NonNullable<FleetSession['route']>;
const route = (over: Partial<Route> & { fields?: Route['fields'] } = {}): Route => ({
  fields: {}, degraded: null, inert: [], unreadable: [], ...over,
});

const line = (
  row: FleetSession, provider: Parameters<typeof routeView>[3], lane = 'Lane A', models: LaneModelsRead | null = null,
) => routingLine(row, routeView(row, row.wrapper, undefined, provider, models), lane, models);

/** D-8406: a dedicated lane's model files, as `GET /api/models/:lane` answers them. */
const GPT_LANE: LaneModelsRead = {
  kind: 'read',
  classes: {
    fable: { model: 'gpt-6-astra', label: 'GPT-6-Astra', efforts: null },
    opus: { model: 'gpt-6.1-sol', label: 'GPT-6.1-Sol', efforts: null },
    sonnet: { model: 'gpt-6.1-terra', label: 'GPT-6.1 Terra', efforts: null },
    haiku: { model: 'gpt-6-luna', label: 'GPT-6 Luna', efforts: null },
  },
};

const entry = (over: Partial<RosterWire> = {}): RosterWire => ({
  id: 'lane-a', label: 'Lane A', hue: 'cyan', homeAble: true, hidden: false, pool: null, ...over,
});

describe('the routing line says what runs and asks only what it can measure', () => {
  it("an Anthropic lane running what was asked reads 'Runs <model> on <lane> · effort <x>'", () => {
    const row = fleetSession({
      wrapper: 'lane-a', model: 'Opus 5.5 (1M context)', effort: 'high',
      route: route({ fields: { class: 'opus', effort: 'high' } }),
    });
    const out = line(row, 'anthropic');
    expect(out.sentence).toBe('Runs Opus 5.5 (1M context) on Lane A · effort high');
    expect(out.askedClass).toBeNull();
    expect(out.askedEffort).toBeNull();
    expect(out.unreadable).toBe(false);
  });

  it("an Anthropic lane with a pending class reads '· asked <class>'", () => {
    const row = fleetSession({
      wrapper: 'lane-a', model: 'Sonnet 5', effort: 'high',
      route: route({ fields: { class: 'opus' } }),
    });
    const out = line(row, 'anthropic');
    expect(out.askedClass).toBe('Opus class');
    expect(out.sentence).toBe('Runs Sonnet 5 on Lane A · effort high · asked Opus class');
  });

  it('a lane whose provider is absent never reads asked or queued for the class', () => {
    const row = fleetSession({
      wrapper: 'lane-a', model: 'Sonnet 5', effort: 'high',
      route: route({ fields: { class: 'opus' } }),
    });
    for (const provider of [null, accountProvider([entry()], 'lane-a')]) {
      const view = routeView(row, 'lane-a', undefined, provider, null);
      expect(view.classPending).toBe(false);
      expect(view.wireQueuedField).not.toBe('class');
      const out = routingLine(row, view, 'Lane A', null);
      expect(out.askedClass).toBeNull();
      expect(out.sentence).not.toMatch(/asked|queued/);
    }
  });

  it('a lane whose model ids carry no readback word never reads asked or queued', () => {
    const row = fleetSession({
      wrapper: 'lane-a', model: 'deepseek-v4', effort: 'high',
      route: route({ fields: { class: 'opus' } }),
    });
    // An OpenRouter lane, and a second OpenAI lane that is not the dedicated one (it gets the Anthropic list).
    for (const provider of ['openrouter', 'openai'] as const) {
      const view = routeView(row, 'lane-a', undefined, provider, null);
      expect(view.classPending).toBe(false);
      expect(view.wireQueuedField).not.toBe('class');
      expect(routingLine(row, view, 'Lane A', null).sentence).not.toMatch(/asked|queued/);
    }
    // Control: the dedicated lane, on its own provider and with its model files read, can read its class back, and
    // names the asked class by the model its registry maps it to (D-8406).
    const gpt = fleetSession({
      wrapper: 'gpt', model: 'gpt-6.1-terra', effort: 'high',
      route: route({ fields: { class: 'opus' } }),
    });
    const view = routeView(gpt, 'gpt', undefined, 'openai', GPT_LANE);
    expect(view.classPending).toBe(true);
    expect(view.wireQueuedField).toBe('class');
    expect(routingLine(gpt, view, 'gpt', GPT_LANE).sentence).toContain('· asked GPT-6.1-Sol');
    // The pane reading the asked model back clears it, a context suffix and all.
    const landed = { ...gpt, model: 'gpt-6.1-sol[1m]' };
    expect(routeView(landed, 'gpt', undefined, 'openai', GPT_LANE).classPending).toBe(false);
  });

  it('a pending class on a managed Codex lane the wrapper fallback does not name reads asked, from its roster row (D-8686)', () => {
    // `lane-b` is a neutral second Codex lane: only its roster row puts it on the dedicated list, where its provider's
    // readback is measurable. With no row the fallback puts it on the Anthropic list and nothing is asked.
    const lane: LaneModelsRead = {
      kind: 'read',
      classes: {
        fable: { model: 'model-6-delta', label: 'Delta 6', efforts: null },
        opus: { model: 'model-6.1-gamma', label: 'Gamma 6.1', efforts: null },
        sonnet: { model: 'model-6.1-alpha', label: 'Alpha 6.1', efforts: null },
        haiku: { model: 'model-6-beta', label: 'Beta 6', efforts: null },
      },
    };
    const codex = { kind: 'codex', managed: true, telemetry: 'codex' } as const;
    const row = fleetSession({
      wrapper: 'lane-b', model: 'model-6-beta', effort: 'high', route: route({ fields: { class: 'opus' } }),
    });
    const withRow = routeView(row, 'lane-b', codex, 'openai', lane);
    expect(withRow.classPending).toBe(true);
    expect(routingLine(row, withRow, 'Lane B', lane).sentence).toContain('· asked Gamma 6.1');
    const noRow = routeView(row, 'lane-b', undefined, 'openai', lane);
    expect(noRow.classPending).toBe(false);
    expect(routingLine(row, noRow, 'Lane B', lane).sentence).not.toMatch(/asked/);
  });

  it('a dedicated lane whose model files are not read yet, absent or unreadable never reads asked (D-8406)', () => {
    const gpt = fleetSession({
      wrapper: 'gpt', model: 'gpt-6.1-terra', effort: 'high',
      route: route({ fields: { class: 'opus' } }),
    });
    for (const models of [null, { kind: 'absent' }, { kind: 'unreadable' }] as const) {
      const view = routeView(gpt, 'gpt', undefined, 'openai', models);
      expect(view.classPending).toBe(false);
      expect(routingLine(gpt, view, 'gpt', models).sentence).not.toMatch(/asked/);
    }
  });

  it("an inert effort reads 'effort set by the lane'", () => {
    const row = fleetSession({
      wrapper: 'lane-a', model: 'Sonnet 5', effort: 'medium',
      route: route({ fields: { effort: 'high' }, inert: ['effort'] }),
    });
    const out = line(row, 'anthropic');
    expect(out.effort).toBe('set by the lane');
    expect(out.askedEffort).toBeNull();
    expect(out.sentence).toBe('Runs Sonnet 5 on Lane A · effort set by the lane');
  });

  it("a pending effort reads '· asked effort <x>'", () => {
    const row = fleetSession({
      wrapper: 'lane-a', model: 'Sonnet 5', effort: 'medium',
      route: route({ fields: { effort: 'high' } }),
    });
    const out = line(row, 'anthropic');
    expect(out.askedEffort).toBe('high');
    expect(out.sentence).toBe('Runs Sonnet 5 on Lane A · effort medium · asked effort high');
  });

  it('both a pending effort and a pending class read in the line\'s order', () => {
    const row = fleetSession({
      wrapper: 'lane-a', model: 'Sonnet 5', effort: 'low',
      route: route({ fields: { class: 'opus', effort: 'high' } }),
    });
    const view = routeView(row, 'lane-a', undefined, 'anthropic', null);
    // Today's precedence: the effort is the field the wire reports as queued.
    expect(view.wireQueuedField).toBe('effort');
    expect(view.classPending).toBe(true);
    expect(view.effortPending).toBe(true);
    expect(routingLine(row, view, 'Lane A', null).sentence)
      .toBe('Runs Sonnet 5 on Lane A · effort low · asked Opus class · asked effort high');
  });

  it('with no routing record nothing is pending', () => {
    const row = fleetSession({ wrapper: 'lane-a', model: 'Sonnet 5', effort: 'low', route: null });
    const view = routeView(row, 'lane-a', undefined, 'anthropic', null);
    expect(view.classPending).toBe(false);
    expect(view.effortPending).toBe(false);
    expect(view.wireQueuedField).toBeNull();
    expect(routingLine(row, view, 'Lane A', null).sentence).toBe('Runs Sonnet 5 on Lane A · effort low');
  });

  it('an unreadable effort says routing could not be read and asks nothing of the effort', () => {
    const row = fleetSession({
      wrapper: 'lane-a', model: 'Sonnet 5', effort: 'medium',
      route: route({ unreadable: ['effort'] }),
    });
    const view = routeView(row, 'lane-a', undefined, 'anthropic', null);
    expect(view.effortUnreadable).toBe(true);
    expect(view.effortPending).toBe(false);
    expect(routingLine(row, view, 'Lane A', null).sentence)
      .toBe('Runs Sonnet 5 on Lane A · effort medium · routing could not be read');
  });

  it('the parts join to the sentence', () => {
    const rows: [FleetSession, Parameters<typeof routeView>[3]][] = [
      [fleetSession({ wrapper: 'lane-a', model: 'Sonnet 5', effort: 'low', route: route({ fields: { class: 'opus', effort: 'high' } }) }), 'anthropic'],
      [fleetSession({ wrapper: 'lane-a', model: 'Sonnet 5', effort: 'low', route: route({ unreadable: ['class'] }) }), 'anthropic'],
      [fleetSession({ wrapper: 'lane-a', route: route({ fields: { effort: 'high' }, inert: ['effort'] }) }), null],
      [fleetSession({ wrapper: 'lane-a', model: 'Opus 5', effort: 'xhigh', ultracode: true }), 'anthropic'],
    ];
    for (const [row, provider] of rows) {
      const out = line(row, provider);
      expect(out.parts.map((p) => p.text).join('')).toBe(out.sentence);
      // The two doors are the live model and the live effort, once each, in that order.
      expect(out.parts.filter((p) => p.kind === 'model' || p.kind === 'effort').map((p) => p.kind))
        .toEqual(['model', 'effort']);
    }
    expect(line(rows[0]![0], 'anthropic').parts.filter((p) => p.kind === 'asked').map((p) => p.text))
      .toEqual(['asked Opus class', 'asked effort high']);
  });

  it("every '·' is a sep part, and each sep leads, past plain words only, to a door, an ask or a note", () => {
    const rows: [FleetSession, Parameters<typeof routeView>[3]][] = [
      [fleetSession({ wrapper: 'lane-a', model: 'Sonnet 5', effort: 'low', route: route({ fields: { class: 'opus', effort: 'high' } }) }), 'anthropic'],
      [fleetSession({ wrapper: 'lane-a', model: 'Sonnet 5', effort: 'low', route: route({ unreadable: ['class'] }) }), 'anthropic'],
      [fleetSession({ wrapper: 'lane-a', route: route({ fields: { class: 'opus' }, inert: ['class', 'effort'] }) }), 'anthropic'],
      [fleetSession({ wrapper: 'lane-a' }), 'anthropic'],
    ];
    for (const [row, provider] of rows) {
      const out = line(row, provider);
      expect(out.parts.filter((p) => p.kind !== 'sep' && p.text.includes('·')), out.sentence).toEqual([]);
      out.parts.forEach((p, i) => {
        if (p.kind !== 'sep') return;
        const next = out.parts.slice(i + 1).find((q) => q.kind !== 'text');
        expect(next && next.kind !== 'sep', `${out.sentence} @${i}`).toBe(true);
      });
      // The effort door is always reached through a separator.
      const effortAt = out.parts.findIndex((p) => p.kind === 'effort');
      expect(out.parts.slice(0, effortAt).some((p) => p.kind === 'sep'), out.sentence).toBe(true);
    }
  });

  it('the separator is its own sep part, so an asked part and the note hold only their words', () => {
    const both = line(fleetSession({
      wrapper: 'lane-a', model: 'Sonnet 5', effort: 'low',
      route: route({ fields: { class: 'opus', effort: 'high' }, unreadable: [] }),
    }), 'anthropic');
    const kinds = both.parts.map((p) => `${p.kind}:${p.text}`);
    expect(kinds.slice(-5)).toEqual([
      'effort:low', 'sep: · ', 'asked:asked Opus class', 'sep: · ', 'asked:asked effort high',
    ]);
    const note = line(fleetSession({
      wrapper: 'lane-a', model: 'Sonnet 5', effort: 'medium', route: route({ unreadable: ['effort'] }),
    }), 'anthropic');
    expect(note.parts.slice(-2).map((p) => `${p.kind}:${p.text}`))
      .toEqual(['sep: · ', 'note:routing could not be read']);
  });

  it("an inert effort on an ultracode pane is a plain door", () => {
    const inert = line(fleetSession({
      wrapper: 'lane-a', model: 'Opus 5', effort: 'xhigh', ultracode: true,
      route: route({ fields: { effort: 'max' }, inert: ['effort'] }),
    }), 'anthropic');
    expect(inert.parts.find((p) => p.kind === 'effort')).toMatchObject({ text: 'set by the lane', tone: 'plain' });
    const live = line(fleetSession({ wrapper: 'lane-a', model: 'Opus 5', effort: 'xhigh', ultracode: true }), 'anthropic');
    expect(live.parts.find((p) => p.kind === 'effort')).toMatchObject({ text: 'ultracode', tone: 'ultra' });
    const plain = line(fleetSession({ wrapper: 'lane-a', model: 'Opus 5', effort: 'high' }), 'anthropic');
    expect(plain.parts.find((p) => p.kind === 'effort')).toMatchObject({ tone: 'plain' });
    expect(plain.parts.find((p) => p.kind === 'model')).toMatchObject({ tone: 'model' });
  });

  it("an inert class reads 'model set by the lane' and asks nothing of the class", () => {
    const row = fleetSession({
      wrapper: 'lane-a', model: 'Sonnet 5', effort: 'medium',
      route: route({ fields: { class: 'opus' }, inert: ['class'] }),
    });
    const view = routeView(row, 'lane-a', undefined, 'anthropic', null);
    expect(view.classInert).toBe(true);
    expect(view.classPending).toBe(false);
    const out = routingLine(row, view, 'Lane A', null);
    expect(out.askedClass).toBeNull();
    expect(out.sentence).toBe('Runs Sonnet 5 on Lane A · effort medium · model set by the lane');
    expect(out.parts.slice(-2).map((p) => `${p.kind}:${p.text}`)).toEqual(['sep: · ', 'note:model set by the lane']);
  });

  it('a failed read says routing could not be read', () => {
    const row = fleetSession({
      wrapper: 'lane-a', model: 'Sonnet 5', effort: 'medium',
      route: route({ unreadable: ['class'] }),
    });
    const out = line(row, 'anthropic');
    expect(out.unreadable).toBe(true);
    expect(out.sentence).toBe('Runs Sonnet 5 on Lane A · effort medium · routing could not be read');
  });

  it('a row with no model or effort yet says so, and ultracode is its own word', () => {
    const unread = line(fleetSession({ wrapper: 'lane-a' }), 'anthropic');
    expect(unread.sentence).toBe('Runs a model not read yet on Lane A · set effort');
    // Each door says the word its accessible name speaks, the header chip's own words for an unread field.
    expect(unread.parts.filter((p) => p.kind === 'model' || p.kind === 'effort').map((p) => `${p.kind}:${p.text}`))
      .toEqual(['model:not read yet', 'effort:set effort']);
    expect(line(fleetSession({ wrapper: 'lane-a', model: 'Opus 5', effort: 'xhigh', ultracode: true }), null).effort)
      .toBe('ultracode');
  });

  // Wave 231 (spec §2.8): the Routing section is gone, and the chips' pending marks say what it said beyond their values.
  // RED FIRST: a field's ask, its lane-set note or its failed read missing from its chip's mark, or put on the other chip.
  it("chipMarks: each field's ask, else the lane setting it, else its failed read, in the line's own words", () => {
    // An effort is read in every row here, so the chip keeps its own value and no word comes from the line (wave 232, F5).
    const marks = (r: Route) => {
      const { effortWord, ...m } = line(fleetSession({ wrapper: 'lane-a', model: 'Sonnet 5', effort: 'low', route: r }), 'anthropic').chipMarks;
      expect(effortWord).toBeNull();
      return m;
    };
    expect(marks(route({ fields: { class: 'opus', effort: 'high' } }))).toEqual({ model: 'asked Opus class', effort: 'asked effort high' });
    expect(marks(route({ fields: { class: 'sonnet', effort: 'low' } }))).toEqual({ model: null, effort: null });
    expect(marks(route({ fields: { class: 'opus', effort: 'high' }, inert: ['class', 'effort'] })))
      .toEqual({ model: 'model set by the lane', effort: 'set by the lane' });
    expect(marks(route({ unreadable: ['class'] }))).toEqual({ model: 'routing could not be read', effort: null });
    expect(marks(route({ unreadable: ['effort'] }))).toEqual({ model: null, effort: 'routing could not be read' });
    // The ask wins over a failed read of the other field; each word is a part the line itself says.
    const both = line(fleetSession({ wrapper: 'lane-a', model: 'Sonnet 5', effort: 'low',
      route: route({ fields: { class: 'opus' }, unreadable: ['effort'] }) }), 'anthropic');
    expect(both.chipMarks).toEqual({ model: 'asked Opus class', effort: 'routing could not be read', effortWord: null });
    for (const w of [both.chipMarks.model, both.chipMarks.effort]) expect(both.parts.map((p) => p.text)).toContain(w);
    // No record at all: nothing to say.
    expect(line(fleetSession({ wrapper: 'lane-a', model: 'Sonnet 5', route: null }), 'anthropic').chipMarks)
      .toEqual({ model: null, effort: null, effortWord: null });
  });

  // Desktop polish wave 232, carry F5 of the card trim wave's review (the coordinator's ruling): with no effort read and the
  // lane setting effort, the effort chip says the lane's word, as the Routing section's effort door did ("set by the lane"),
  // not the unread word; and the mark, which would say the same words beside it, is left off, so it is said once. An effort
  // the pane did read keeps its value and the mark as before. RED FIRST: `effortWord` absent; the chip said "set effort".
  it('an unread effort the lane sets: the chip says the lane\'s word, once (wave 232, F5)', () => {
    const marks = (over: Partial<FleetSession>, r: Route) =>
      line(fleetSession({ wrapper: 'lane-a', model: 'Sonnet 5', ...over, route: r }), 'anthropic').chipMarks;
    const inert = route({ fields: { effort: 'high' }, inert: ['effort'] });
    expect(marks({ effort: null }, inert)).toEqual({ model: null, effort: null, effortWord: 'set by the lane' });
    // The line's own effort part says the same word: the chip's word is the line's.
    expect(line(fleetSession({ wrapper: 'lane-a', model: 'Sonnet 5', effort: null, route: inert }), 'anthropic')
      .parts.find((p) => p.kind === 'effort')?.text).toBe('set by the lane');
    // CONTROL: an effort read keeps its own value on the chip and the mark beside it.
    expect(marks({ effort: 'low' }, inert)).toEqual({ model: null, effort: 'set by the lane', effortWord: null });
    // CONTROL: unread, the lane not setting it: the view's unread word stays (no word from here).
    expect(marks({ effort: null }, route({ fields: {} }))).toEqual({ model: null, effort: null, effortWord: null });
    // Ultracode is a read: never the lane's word.
    expect(marks({ effort: null, ultracode: true }, inert).effortWord).toBeNull();
  });

  it('the line never says queued', () => {
    const rows: FleetSession[] = [
      fleetSession({ wrapper: 'lane-a', model: 'Sonnet 5', effort: 'low', route: route({ fields: { class: 'opus', effort: 'high' } }) }),
      fleetSession({ wrapper: 'lane-a', model: 'deepseek-v4', route: route({ fields: { class: 'opus' }, unreadable: ['effort'] }) }),
      fleetSession({ wrapper: 'gpt', model: 'gpt-6-luna', route: route({ fields: { class: 'opus' }, degraded: 'haiku' }) }),
      fleetSession({ wrapper: 'lane-a' }),
    ];
    for (const row of rows) {
      for (const provider of [null, 'anthropic', 'openrouter', 'openai'] as const) {
        expect(line(row, provider).sentence).not.toMatch(/queued/i);
      }
    }
  });
});

describe('classReadbackMeasurable', () => {
  it('is true only where the provider is known and is the provider of the list modelOptions picks', () => {
    expect(classReadbackMeasurable('lane-a', undefined, 'anthropic')).toBe(true);
    expect(classReadbackMeasurable('lane-a', undefined, 'openai')).toBe(false);
    expect(classReadbackMeasurable('lane-a', undefined, 'openrouter')).toBe(false);
    expect(classReadbackMeasurable('lane-a', undefined, null)).toBe(false);
    expect(classReadbackMeasurable('gpt', undefined, 'openai')).toBe(true);
    expect(classReadbackMeasurable('gpt', undefined, 'anthropic')).toBe(false);
    expect(classReadbackMeasurable('gpt', undefined, null)).toBe(false);
  });
});

describe('accountProvider', () => {
  it('answers the roster entry\'s provider when it is one this build knows', () => {
    expect(accountProvider([entry({ provider: 'openrouter' })], 'lane-a')).toBe('openrouter');
    expect(accountProvider([entry({ provider: 'anthropic' })], 'lane-a')).toBe('anthropic');
  });
  it('answers null for an entry that carries no provider', () => {
    expect(accountProvider([entry()], 'lane-a')).toBeNull();
  });
  it('answers null for a provider this build does not know', () => {
    const newer = entry({ provider: 'a-newer-provider' as unknown as RosterWire['provider'] });
    expect(accountProvider([newer], 'lane-a')).toBeNull();
  });
  it('answers null for a wrapper the roster does not have', () => {
    expect(accountProvider([entry({ provider: 'anthropic' })], 'lane-z')).toBeNull();
  });
  it('answers null for an empty roster', () => {
    expect(accountProvider([], 'lane-a')).toBeNull();
  });
});
