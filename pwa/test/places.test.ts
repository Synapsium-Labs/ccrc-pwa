// The console's places, derived (Overlord W1 home, Task 1): `placesFor` (the phone's order), `deskPlacesFor` (the desk bars)
// and `phoneDoorsFit` (the phone bar at its width, plan question 13).
import { describe, expect, it } from 'vitest';
import type { ConsentHome, DesignationState, HomeAnswer } from '../src/overlord/homePlace';
import {
  deskPlacesFor as deskPlacesOf, FLEET_PLACE, OVERLORD_PLACE, PHONE_DOOR_FIT_PX, PHONE_DOOR_MIN_PX, phoneDoorsFit,
  placesFor as placesOf, refinedDeskPlaces, type Place,
} from '../src/lib/places';
import { ROUTES } from '../src/lib/routes';

/** The first wave's cases say nothing of the consent: they read it as not served, which keeps today's lists. */
const placesFor = (shown: boolean, d: DesignationState, consent: ConsentHome = 'not-served') => placesOf(shown, d, consent);
const deskPlacesFor = (shown: boolean, d: DesignationState, home: HomeAnswer, consent: ConsentHome = 'not-served') =>
  deskPlacesOf(shown, d, home, consent);

const TODAY = ['fleet', 'waiting', 'inbox', 'runs', 'accounts', 'docs'];
/** The desk's places with no Overlord's door: today's less the fleet, with Flows, a desk place only (flows design 2026-11-19 §9). */
const DESK_TODAY = ['waiting', 'inbox', 'runs', 'flows', 'accounts', 'docs'];
const ids = (ps: readonly Place[]): string[] => ps.map((p) => p.id);

const STATES: Readonly<Record<DesignationState['kind'], DesignationState>> = {
  unmeasured: { kind: 'unmeasured', why: 'loading' },
  none: { kind: 'none' },
  'failed-start': { kind: 'failed-start', outcome: 'create-failed' },
  pending: { kind: 'pending', sessionId: 'lane-a-overlord' },
  bound: { kind: 'bound', sessionId: 'lane-a-overlord' },
};
const HOME_OVERLORD: HomeAnswer = { place: 'overlord', why: 'designated' };
const HOME_RUNG_OFF: HomeAnswer = { place: 'fleet', why: 'rung-off' };
const HOME_FAILED: HomeAnswer = { place: 'fleet', why: 'failed-start' };
const HOME_NONE: HomeAnswer = { place: 'fleet', why: 'none' };

describe('placesFor', () => {
  it("answers today's six places, in today's order, with no Overlord door without the word", () => {
    for (const d of Object.values(STATES)) expect(ids(placesFor(false, d))).toEqual(TODAY);
  });
  it('puts the Overlord first for bound, pending and a failed first start', () => {
    for (const k of ['bound', 'pending', 'failed-start'] as const) expect(ids(placesFor(true, STATES[k]))).toEqual(['overlord', ...TODAY]);
  });
  it('draws no Overlord door for none or unmeasured, even with the word', () => {
    expect(ids(placesFor(true, STATES.none))).toEqual(TODAY);
    expect(ids(placesFor(true, STATES.unmeasured))).toEqual(TODAY);
  });
  it('every place, the Overlord included, is a top row of ROUTES, so a bar never throws', () => {
    for (const p of [...placesFor(true, STATES.bound), OVERLORD_PLACE]) {
      expect(ROUTES.find((r) => r.id === p.id)?.top, p.id).toBe(true);
    }
  });
});

describe('deskPlacesFor (ruled F5, plan question 14)', () => {
  it('has no Fleet door while no Overlord door is drawn (D25)', () => {
    for (const d of Object.values(STATES)) expect(ids(deskPlacesFor(false, d, HOME_NONE))).toEqual(DESK_TODAY);
    expect(ids(deskPlacesFor(true, STATES.none, HOME_NONE))).toEqual(DESK_TODAY);
    expect(ids(deskPlacesFor(true, STATES.unmeasured, { place: 'fleet', why: 'designation-unmeasured' }))).toEqual(DESK_TODAY);
  });
  it('adds the Fleet door second, after the Overlord, while the home is the Overlord', () => {
    for (const k of ['bound', 'pending'] as const) {
      expect(ids(deskPlacesFor(true, STATES[k], HOME_OVERLORD))).toEqual(['overlord', FLEET_PLACE, ...DESK_TODAY]);
      expect(ids(deskPlacesFor(true, STATES[k], { place: 'overlord', why: 'rung-unmeasured' })))
        .toEqual(['overlord', FLEET_PLACE, ...DESK_TODAY]);
    }
  });
  it('has no Fleet door with no Overlord door, whatever the home answers', () => {
    expect(ids(deskPlacesFor(false, STATES.bound, HOME_OVERLORD))).toEqual(DESK_TODAY);
  });
  it('has no Fleet door while the rung is off or a first start failed: the home, and the wordmark, are the Fleet then', () => {
    expect(ids(deskPlacesFor(true, STATES.bound, HOME_RUNG_OFF))).toEqual(['overlord', ...DESK_TODAY]);
    expect(ids(deskPlacesFor(true, STATES['failed-start'], HOME_FAILED))).toEqual(['overlord', ...DESK_TODAY]);
  });
});

describe('the Overlord door with the start consent on (§4, "Its door")', () => {
  const START_HOME: HomeAnswer = { place: 'overlord', why: 'start-consent' };
  it('the phone draws the door with nothing bound, and a failed start; an unreadable designation draws none', () => {
    expect(ids(placesFor(true, STATES.none, 'on'))).toEqual(['overlord', ...TODAY]);
    expect(ids(placesFor(true, STATES['failed-start'], 'on'))).toEqual(['overlord', ...TODAY]);
    expect(ids(placesFor(true, STATES.unmeasured, 'on'))).toEqual(TODAY);
    expect(ids(placesFor(false, STATES.none, 'on'))).toEqual(TODAY);
  });
  it('with the consent off, unmeasured or not served the list is today\'s', () => {
    for (const c of ['off', 'unmeasured', 'not-served'] as const) {
      expect(ids(placesFor(true, STATES.none, c))).toEqual(TODAY);
      expect(ids(placesFor(true, STATES.bound, c))).toEqual(['overlord', ...TODAY]);
    }
  });
  it('the desk gains its Fleet door while the home is the Throne Room, so the wordmark leads there', () => {
    expect(ids(deskPlacesFor(true, STATES.none, START_HOME, 'on'))).toEqual(['overlord', FLEET_PLACE, ...DESK_TODAY]);
    expect(ids(deskPlacesFor(true, STATES['failed-start'], START_HOME, 'on'))).toEqual(['overlord', FLEET_PLACE, ...DESK_TODAY]);
  });
  it('the desk has no Fleet door when the rung is off, or the consent is not on', () => {
    expect(ids(deskPlacesFor(true, STATES.none, { place: 'fleet', why: 'rung-off' }, 'on'))).toEqual(['overlord', ...DESK_TODAY]);
    expect(ids(deskPlacesFor(true, STATES.none, HOME_NONE, 'off'))).toEqual(DESK_TODAY);
    expect(ids(deskPlacesFor(false, STATES.none, START_HOME, 'on'))).toEqual(DESK_TODAY);
  });
});

describe('refinedDeskPlaces (below 1200 px the bar leaves Flows off, with or without the Overlord, D-9209)', () => {
  const NO_FLOWS = DESK_TODAY.filter((id) => id !== 'flows');
  it("leaves Flows off a crowded bar while the Overlord's door leads", () => {
    expect(ids(refinedDeskPlaces(deskPlacesFor(true, STATES.bound, HOME_OVERLORD), false))).toEqual(['overlord', FLEET_PLACE, ...NO_FLOWS]);
    expect(ids(refinedDeskPlaces(deskPlacesFor(true, STATES.bound, HOME_RUNG_OFF), false))).toEqual(['overlord', ...NO_FLOWS]);
  });
  it('leaves Flows off a bar below 1200 with no Overlord door too, and keeps it on a roomy bar either way (D-9209)', () => {
    expect(ids(refinedDeskPlaces(deskPlacesFor(true, STATES.bound, HOME_OVERLORD), true))).toEqual(['overlord', FLEET_PLACE, ...DESK_TODAY]);
    expect(ids(refinedDeskPlaces(deskPlacesFor(false, STATES.bound, HOME_NONE), false))).toEqual(NO_FLOWS);
    expect(ids(refinedDeskPlaces(deskPlacesFor(false, STATES.bound, HOME_NONE), true))).toEqual(DESK_TODAY);
  });
});

describe('phoneDoorsFit (plan question 13)', () => {
  const eight = placesFor(true, STATES.bound);
  const seven = placesFor(false, STATES.none);
  it('with the Overlord: six doors at 320 px (Accounts and Docs drop), seven at 360 (Docs drops), all eight from 400', () => {
    expect(ids(phoneDoorsFit(320, eight))).toEqual(['overlord', ...TODAY.slice(0, -2)]);
    expect(ids(phoneDoorsFit(360, eight))).toEqual(['overlord', ...TODAY.slice(0, -1)]);
    expect(ids(phoneDoorsFit(390, eight))).toEqual(['overlord', ...TODAY.slice(0, -1)]);
    expect(ids(phoneDoorsFit(400, eight))).toEqual(ids(eight));
    expect(ids(phoneDoorsFit(412, eight))).toEqual(ids(eight));
  });
  it("without it: today's seven doors from 350 px, and Docs drops at 320, where Accounts' word was cut", () => {
    expect(ids(phoneDoorsFit(360, seven))).toEqual(TODAY);
    expect(ids(phoneDoorsFit(350, seven))).toEqual(TODAY);
    expect(ids(phoneDoorsFit(349, seven))).toEqual(TODAY.slice(0, -1));
    expect(ids(phoneDoorsFit(320, seven))).toEqual(TODAY.slice(0, -1));
  });
  it('every kept door, Search beside them, is at least the tap minimum wide', () => {
    for (const w of [240, 280, 300, 320, 352, 360, 390, 899]) {
      for (const list of [eight, seven]) {
        const kept = phoneDoorsFit(w, list);
        const doors = kept.length + 1;
        // The Overlord and the Fleet are kept even past the minimum; any other kept door means the minimum held.
        const droppable = kept.filter((p) => p.id !== 'overlord' && p.id !== FLEET_PLACE).length;
        if (droppable > 0) expect(w / doors, `${w}px, ${doors} doors`).toBeGreaterThanOrEqual(PHONE_DOOR_FIT_PX);
      }
    }
    expect(PHONE_DOOR_MIN_PX).toBe(44);
    expect(PHONE_DOOR_FIT_PX).toBeGreaterThanOrEqual(PHONE_DOOR_MIN_PX);
  });
  it('drops from the end, and never drops the Overlord or the Fleet', () => {
    expect(ids(phoneDoorsFit(132, eight))).toEqual(['overlord', 'fleet']);
    expect(ids(phoneDoorsFit(88, eight))).toEqual(['overlord', 'fleet']);
    expect(ids(phoneDoorsFit(200, eight))).toEqual(['overlord', 'fleet', 'waiting']);
    expect(ids(phoneDoorsFit(250, eight))).toEqual(['overlord', 'fleet', 'waiting', 'inbox']);
    expect(ids(phoneDoorsFit(88, seven))).toEqual(['fleet']);
  });
});

describe('the Throne Room on the phone bar (the rebrand to Overlord, design §3)', () => {
  it('its title names the place, and the phone bar says its short word, which fits a seventh of a phone', () => {
    expect(ROUTES.find((r) => r.id === OVERLORD_PLACE.id)?.title).toBe('Throne Room');
    expect(OVERLORD_PLACE.short).toBe('Throne');
  });
});
