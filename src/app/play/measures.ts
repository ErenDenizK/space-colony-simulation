/**
 * Everything that can be measured about a world and its colony on a day: the value with its unit,
 * when it holds, how it came there, and why. A page shows a few of them at a glance, one of them
 * with its past, or all of them, and never a number that the simulation does not have.
 */

import { spokenDays } from '../../core/colony/colony.ts';
import {
  DAYS_PER_YEAR,
  type ColonyState,
  type EventCause,
  type Sample,
  type ShortageKind,
} from '../../core/colony/types.ts';
import { clamp } from '../../core/math.ts';
import type { PlanetFacts } from '../../core/planet/physics.ts';
import { spoken } from '../dom.ts';
import { nextShip } from '../far.ts';
import { populationOn } from '../timeline.ts';

export type MeasureName =
  | 'people'
  | 'mood'
  | 'food'
  | 'water'
  | 'oxygen'
  | 'power'
  | 'parts'
  | 'electronics'
  | 'storm'
  | 'temperature'
  | 'wind'
  | 'pressure'
  | 'ship';

/** What a measure is about. */
export type Field = 'sky' | 'town' | 'stores' | 'works';

export interface Measure {
  readonly name: MeasureName;
  readonly field: Field;
  readonly label: string;
  /** The number alone, as short as it can be: "41", "98", "−62". */
  readonly value: string;
  /** What it counts: "days", "%", "°C". Empty where the value says it. */
  readonly unit: string;
  /** When it holds: "now", "mean of the last 100 days", "mean of the year". */
  readonly when: string;
  /** How full or how good it is, from 0 to 1, or null where that means nothing. */
  readonly level: number | null;
  /** How much it asks for attention, from 0 for nothing to 1 for a matter of life and death. */
  readonly alarm: number;
  /** Why it is as it is, in the words of the record. Empty where there is nothing to tell. */
  readonly why: string;
  /** Its past up to the shown day, for a small line. Empty where none is kept. */
  readonly past: readonly { readonly day: number; readonly value: number }[];
}

/** Days of stores from which on nobody worries any more. */
const SAFE_DAYS = 400;
/** Spare parts that a town should have, for each building, in kilograms. As in `signs.ts`. */
const PARTS_EACH = 600;
const ELECTRONICS_EACH = 40;
const SAMPLED = 'mean of the last 100 days';

const celsius = (kelvin: number): string => {
  const value = Math.round(kelvin - 273.15);
  return `${value < 0 ? '−' : ''}${Math.abs(value)}`;
};

/** The first reason of the shortage that holds on a day, in the words of the record. */
function whyShort(state: ColonyState, kind: ShortageKind, day: number): string {
  const begun = state.log.findLast((event) => event.day <= day && event.shortage === kind);
  if (!begun || begun.kind !== 'shortage') return '';
  const text = (cause: EventCause | undefined): string => {
    if (!cause) return '';
    return 'fact' in cause ? cause.fact : (state.log[cause.event]?.text ?? '');
  };
  return [begun.text, text(begun.causes[0])].filter(Boolean).join(' ');
}

/** Days as a short number with its unit. */
function lasting(days: number): [string, string] {
  if (days >= 2 * DAYS_PER_YEAR) return [spoken(Math.round(days / DAYS_PER_YEAR)), 'years'];
  return [String(Math.round(days)), Math.round(days) === 1 ? 'day' : 'days'];
}

/** Reads everything there is on a day. */
export function measuresOn(state: ColonyState, facts: PlanetFacts, day: number): Measure[] {
  const samples = state.history.filter((sample) => sample.day <= day);
  const now: Sample | undefined = samples.at(-1) ?? state.history[0];
  const people = populationOn(state, day);
  if (!now) return [];
  const pastOf = (read: (sample: Sample) => number): Measure['past'] =>
    samples.map((sample) => ({ day: sample.day, value: read(sample) }));
  const measures: Measure[] = [];
  const add = (measure: Partial<Measure> & Pick<Measure, 'name' | 'field' | 'label' | 'value'>) =>
    measures.push({ unit: '', when: 'now', level: null, alarm: 0, why: '', past: [], ...measure });

  const before = samples.findLast((sample) => sample.day <= day - DAYS_PER_YEAR);
  const lost = before && before.population > 0 ? 1 - people / before.population : 0;
  add({
    name: 'people',
    field: 'town',
    label: 'People',
    value: people.toLocaleString('en-US'),
    alarm: people === 0 ? 1 : clamp(lost * 2.5, 0, 1),
    past: pastOf(({ population }) => population),
  });
  if (people > 0) {
    add({
      name: 'mood',
      field: 'town',
      label: 'Mood',
      value: String(Math.round(now.morale * 100)),
      unit: '%',
      when: SAMPLED,
      level: now.morale,
      alarm: clamp((0.42 - now.morale) * 3, 0, 1),
      past: pastOf(({ morale }) => morale),
    });
    const stores = [
      ['food', 'Food', now.foodDays, ({ foodDays }: Sample) => foodDays],
      ['water', 'Water', now.waterDays, ({ waterDays }: Sample) => waterDays],
      ['oxygen', 'Oxygen', now.oxygenDays, ({ oxygenDays }: Sample) => oxygenDays],
    ] as const;
    for (const [name, label, days, read] of stores) {
      const [value, unit] = lasting(days);
      const why = whyShort(state, name, day);
      add({
        name,
        field: 'stores',
        label,
        value,
        unit,
        when: 'if nothing more came in',
        level: clamp(days / SAFE_DAYS, 0, 1),
        alarm: Math.max(clamp((60 - days) / 60, 0, 1), why ? 0.5 : 0),
        why,
        past: pastOf(read),
      });
    }
    const share = now.powerGeneration / Math.max(now.powerDemand, 1e-6);
    const powerWhy = whyShort(state, 'power', day);
    add({
      name: 'power',
      field: 'works',
      label: 'Power',
      value: String(Math.round(Math.min(share, 9.99) * 100)),
      unit: '% of the need',
      when: 'at the last reading',
      level: clamp(share, 0, 1),
      alarm: clamp((1 - now.lifeSupport) * 4 + (1 - now.farming) + (1 - now.industry) * 0.5, 0, 1),
      why: powerWhy,
      past: pastOf((one) => Math.min(3, one.powerGeneration / Math.max(one.powerDemand, 1e-6))),
    });
    for (const [name, label, kilograms, each, read] of [
      ['parts', 'Spare parts', now.partsKilograms, PARTS_EACH, (s: Sample) => s.partsKilograms],
      [
        'electronics',
        'Electronics',
        now.electronicsKilograms,
        ELECTRONICS_EACH,
        (s: Sample) => s.electronicsKilograms,
      ],
    ] as const) {
      const level = clamp(kilograms / Math.max(1, each * now.structures), 0, 1);
      const why = whyShort(state, name, day);
      add({
        name,
        field: 'stores',
        label,
        value: spoken(kilograms / 1000),
        unit: 'tonnes',
        level,
        alarm: Math.max(clamp((0.35 - level) * 2.4, 0, 0.9), why ? 0.5 : 0),
        why,
        past: pastOf(read),
      });
    }
  }

  const storm = state.environment.storms.findLast((one) => one.startDay <= day);
  if (storm && storm.endDay > day)
    add({
      name: 'storm',
      field: 'sky',
      label: 'Storm',
      value: String(Math.max(1, Math.round(day - storm.startDay))),
      unit: 'days',
      when: 'so far',
      alarm: clamp(storm.opticalDepth / 6, 0.3, 1),
      why: state.log[storm.event]?.text ?? '',
    });
  const { site } = facts;
  add({
    name: 'temperature',
    field: 'sky',
    label: 'Outside',
    value: celsius(site.temperatureKelvin),
    unit: '°C',
    when: 'mean of the year',
  });
  if (site.pressureBar > 0.0005) {
    add({
      name: 'wind',
      field: 'sky',
      label: 'Wind',
      value: spoken(site.windMetersPerSecond),
      unit: 'm/s',
      when: 'mean of the year',
    });
    add({
      name: 'pressure',
      field: 'sky',
      label: 'Air pressure',
      value: spoken(site.pressureBar < 0.01 ? site.pressureBar * 1000 : site.pressureBar),
      unit: site.pressureBar < 0.01 ? 'mbar' : 'bar',
      when: 'mean of the year',
    });
  }
  const ship = nextShip(state, facts, day);
  if (ship.kind !== 'none' && people > 0)
    add({
      name: 'ship',
      field: 'sky',
      label: ship.kind === 'flying' ? 'Ship lands in' : 'Next ship leaves in',
      value: spokenDays(ship.kind === 'flying' ? Math.max(1, ship.landsIn) : ship.leavesIn),
    });
  return measures;
}

/** What a page shows at a glance when nothing is wrong, the most telling first. */
const USUAL: readonly MeasureName[] = ['people', 'power', 'food', 'mood'];

/**
 * The few measures that deserve a place at this moment. People come first and always. Whatever
 * asks for attention takes the place of what is as usual, and keeps the order of the list, so that
 * nothing changes places while somebody reads.
 */
export function atAGlance(measures: readonly Measure[], count = 4): Measure[] {
  const worth = ({ name, alarm }: Measure): number =>
    (name === 'people' ? 10 : 0) +
    alarm * 5 +
    (USUAL.includes(name) ? 1 - USUAL.indexOf(name) * 0.1 : 0);
  const chosen = new Set([...measures].sort((a, b) => worth(b) - worth(a)).slice(0, count));
  return measures.filter((measure) => chosen.has(measure));
}
