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

/** What people live from, one machine for it, and the same in a cell of the table. */
const MACHINES: Partial<
  Record<StructureKind, readonly [source: string, one: string, short: string]>
> = {
  'solar-field': ['the star', 'a field of panels', 'panels'],
  'wind-turbine': ['the wind', 'a turbine', 'turbines'],
  'high-kite': ['the wind high above', 'a kite', 'kites'],
  'heat-well': ['hot rock below', 'a heat well', 'heat wells'],
  reactor: ['the reactors that they bring, while the fuel lasts', 'a reactor', 'reactors'],
};
/** From so many storms in a year on, whoever lives from panels has to expect them (invented). */
const STORMY = 0.25;
/** So much between the warmest and the coldest place is no small thing any more, in kelvin (invented). */
const WARMTH_APART = 60;

function celsius(kelvin: number): string {
  const value = Math.round(kelvin - 273.15);
  return `${value < 0 ? '−' : ''}${Math.abs(value)} °C`;
}

const hours = (value: number): string =>
  value > 72 ? `${Math.round(value / 24)} days` : `${Math.round(value)} hours`;

function darkWords({ darkDays, darkestShare, lightWatts }: Prospect): string {
  if (lightWatts < 1) return 'hardly any light at all';
  if (darkDays >= 1) return `no star for ${Math.round(darkDays)} days`;
  if (darkestShare > 0.9) return 'no darker than usual';
  return `${Math.round(100 * darkestShare)}% of the usual light`;
}

function powerWords({ source, sourceKilowatts }: Prospect): string {
  return source ? `${MACHINES[source]![2]}, ${Math.round(sourceKilowatts)} kW` : 'nothing enough';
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
      'Light, beside the brightest',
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
      'Warmth, in the mean',
      places.map(({ kelvin }) => celsius(kelvin)),
    ),
    row(
      'To heat or cool a house',
      places.map(({ houseKilowatts }) => `${houseKilowatts.toFixed(1)} kW`),
    ),
    row('Power from', places.map(powerWords)),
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

/** What people would live from at a place, as a sentence that follows its number. */
function livesFrom(one: Prospect): string {
  const { source, sourceKilowatts, darkestShare, darkDays } = one;
  const { supply } = derivePlanet(one.planet.parameters);
  const [from, machine] = (source && MACHINES[source]) ?? ['', ''];
  if (!source) {
    const lacks =
      darkDays >= 1
        ? `no machine that they can build carries them through the ${Math.round(darkDays)} days without a star`
        : 'no machine that they can build gives enough all year';
    return supply ? `${lacks}, so they hang on reactors that ships bring` : lacks;
  }
  const gives = `${machine} gives ${Math.round(sourceKilowatts)} kW`;
  if (source !== 'solar-field') return `they live from ${from}: ${gives}`;
  const dark =
    darkestShare > 0.9 ? '' : `, but ${Math.round(surePower(one))} kW in the darkest weeks`;
  return `they live from ${from}: ${gives}${dark}`;
}

/** What decides between the places, in a few sentences. */
export function verdictWords(places: readonly Prospect[]): string {
  const verdict = verdictOn(places);
  const { stormsPerYear, supply } = derivePlanet(places[0]!.planet.parameters);
  if (verdict === 'none')
    return `No machine that people can build gives enough power at any of these places. They live from ${supply ? 'reactors that ships bring' : 'what they bring'}, and where they land changes little.`;
  if (verdict === 'alike') {
    const { source } = places.find((one) => one.source)!;
    const [from, machine] = MACHINES[source!]!;
    const kelvins = places.map(({ kelvin }) => kelvin);
    const apart = Math.max(...kelvins) - Math.min(...kelvins);
    return `Power comes from ${from} here, and ${machine} gives about as much at each place. ${apart < WARMTH_APART ? 'Where people land hardly changes how they live. Choose the ground that you want to stand on.' : `But it is ${Math.round(apart)} °C warmer at one of them than at another, and that can decide as well.`}`;
  }
  const each = places.map((one, i) => `At ${i + 1}, ${livesFrom(one)}.`).join(' ');
  const risks = [
    ...(stormsPerYear > STORMY ? ['in storms'] : []),
    ...(places.some(({ nightHours }) => nightHours > 0) ? ['in long nights'] : []),
  ];
  const risk =
    risks.length > 0
      ? ` Panels go dark ${risks.join(' and ')}, and then even a strong field gives little.`
      : '';
  return `The place can decide here, because power does not come as surely to each. ${each}${risk} Whoever is short of power has dark crops and cold houses.`;
}

/** What nobody should expect of the ground. */
export const GROUND_WORDS = 'Walls, craters, and the view are for the eye alone so far.';
