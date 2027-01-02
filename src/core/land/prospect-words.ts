/** Says in plain words what living at each of some places would be like, and what is decided by it. */

import type { StructureKind } from '../colony/types.ts';
import { derivePlanet, type WaterState } from '../planet/physics.ts';
import { surePower, verdictOn, type Prospect } from './prospects.ts';

/** One line of the comparison. `same` stands where all places share one answer. */
export interface Row {
  readonly name: string;
  readonly each: readonly string[];
  readonly same?: string;
}

const WATER: Readonly<Record<WaterState, string>> = {
  sea: 'from the sea',
  ice: 'from open ice',
  'ground-ice': 'from ice in the ground',
  'cloud-droplets': 'from the clouds',
  scarce: 'hard to find',
};

const MACHINES: Partial<Record<StructureKind, readonly [one: string, source: string]>> = {
  'solar-field': ['a field of panels', 'the star'],
  'wind-turbine': ['a wind turbine', 'the wind'],
  'high-kite': ['a kite', 'the wind high above'],
  'heat-well': ['a heat well', 'hot rock below'],
  reactor: ['a reactor', 'reactors'],
};

const PLACES = ['the first place', 'the second', 'the third'] as const;

function celsius(kelvin: number): string {
  const value = Math.round(kelvin - 273.15);
  return `${value < 0 ? '−' : ''}${Math.abs(value)} °C`;
}

const hours = (value: number): string =>
  value > 72 ? `${Math.round(value / 24)} days` : `${Math.round(value)} hours`;

function darkWords({ darkDays, darkestShare, lightWatts }: Prospect): string {
  if (lightWatts < 1) return 'hardly any light at all';
  if (darkDays >= 1) return `no star for ${Math.round(darkDays)} days`;
  if (darkestShare > 0.9) return 'as light as ever';
  return `${Math.round(100 * darkestShare)}% of the usual light`;
}

function row(name: string, each: readonly string[]): Row {
  const [first] = each;
  return each.every((one) => one === first) ? { name, each, same: first! } : { name, each };
}

/** What differs between the places, and what does not. */
export function rowsOf(places: readonly Prospect[]): Row[] {
  const [first] = places;
  if (!first) return [];
  const { water, site, star } = derivePlanet(first.planet.parameters);
  const isLocked = first.planet.parameters.tidallyLocked;
  const brightest = Math.max(...places.map(({ lightWatts }) => lightWatts), 1e-6);
  return [
    row(
      'Light',
      places.map(({ lightWatts }) =>
        star ? `${Math.round((100 * lightWatts) / brightest)}%` : 'none',
      ),
    ),
    row('Darkest weeks', places.map(darkWords)),
    row(
      'Longest night',
      places.map(({ nightHours }) =>
        !star ? 'always' : isLocked || nightHours <= 0 ? 'none' : hours(nightHours),
      ),
    ),
    row(
      'Warmth',
      places.map(({ kelvin }) => celsius(kelvin)),
    ),
    row(
      'To heat or cool a house',
      places.map(({ houseKilowatts }) => `${houseKilowatts.toFixed(1)} kW`),
    ),
    row(
      'Wind',
      [...places].fill(first).map(() => `${site.windMetersPerSecond.toFixed(0)} m/s`),
    ),
    row(
      'Water',
      [...places].fill(first).map(() => WATER[water]),
    ),
  ];
}

const kilowatts = (value: number): string =>
  value < 1 ? 'nothing' : `${Math.round(value)} kilowatts`;

/** What decides between the places, in two or three sentences. */
export function verdictWords(places: readonly Prospect[]): string {
  const verdict = verdictOn(places);
  if (verdict === 'none')
    return 'No machine that people can build gives enough power at any of these places. They live from what they bring. Where they land changes little.';
  if (verdict === 'alike') {
    const source = places.find((one) => one.source)!.source!;
    const [one, from] = MACHINES[source] ?? ['a machine', 'machines'];
    return `Power here comes from ${from}, and ${one} gives about as much at each place. Where people land hardly changes how they live. Choose the ground that you want to stand on.`;
  }
  const each = places.map((one, i) => {
    const power = one.source === null ? 0 : surePower(one);
    return `${kilowatts(power)} at ${PLACES[i] ?? 'another'}`;
  });
  const list = `${each.slice(0, -1).join(', ')}, and ${each.at(-1)}`;
  return `Power here comes from the star. In the darkest weeks, people can count on ${list} from each field of panels. Whoever has too little of it grows less food and sits in the cold.`;
}

/** What nobody should expect of the ground. */
export const GROUND_WORDS = 'The ground itself changes what they see, and not yet how they live.';
