/** Everything about a world and its first ship that can be changed, in the groups of its panel. */

import { partyOf } from '../../core/colony/settlers.ts';
import type { ColonyParameters, Party } from '../../core/colony/types.ts';
import { defaultColony } from '../../core/experiment.ts';
import { whyIdle } from '../../core/planet/idle.ts';
import { settle } from '../../core/planet/neighbors.ts';
import {
  PARAMETER_DEFINITIONS,
  type AirMix,
  type Basis,
  type NumericParameterKey,
  type Planet,
  type PlanetParameters,
} from '../../core/planet/parameters.ts';
import { GAS_NAMES } from '../../core/planet/physics.ts';
import { CREW_ROWS, FAMILIES_ROW, GASES, LUCK_ROW } from '../controls.ts';
import { make } from '../dom.ts';
import type { Visit } from '../visit.ts';
import type { Answer } from './choice.ts';
import { Dial, type Value } from './dial.ts';

export interface Group {
  readonly name: string;
  readonly keys: readonly NumericParameterKey[];
  /** What follows from these values, by the names of `factRows`. */
  readonly facts: readonly string[];
  readonly holds?: 'gases' | 'crew';
}

export const GROUPS: readonly Group[] = [
  {
    name: 'Star',
    keys: [
      'starMassSolar',
      'systemAgeGigayears',
      'orbitAu',
      'eccentricity',
      'axialTiltDegrees',
      'rotationHours',
    ],
    facts: ['Temperature', 'Starlight', 'Year'],
  },
  {
    name: 'Giant',
    keys: [
      'giantMassJupiter',
      'giantDistanceKm',
      'moonEccentricity',
      'siteTurnDegrees',
      'ringShare',
    ],
    facts: ['Giant in the sky', 'Longest eclipse', 'Day'],
  },
  {
    name: 'Planet',
    keys: ['massEarth', 'ironShare', 'waterShare', 'internalHeat', 'magneticField'],
    facts: ['Gravity', 'Temperature', 'Molten rock'],
  },
  {
    name: 'Air',
    keys: ['pressureBar', 'hazeOpticalDepth', 'cloudOpticalDepth', 'windMetersPerSecond'],
    facts: ['Air pressure', 'Temperature'],
    holds: 'gases',
  },
  {
    name: 'Ground',
    keys: [
      'waterCoverage',
      'groundIceShare',
      'reliefKilometers',
      'siteAltitudeKilometers',
      'siteAngleDegrees',
    ],
    facts: ['Temperature', 'Air pressure', 'Day'],
  },
  {
    name: 'People',
    keys: ['homeOrbitAu', 'supplyCargoTonnes'],
    facts: ['Ships', 'Flight from home'],
    holds: 'crew',
  },
];

/** How much dust or cloud a number of its optical depth is, each up to a number. */
const THICKNESS: readonly (readonly [upTo: number, words: string])[] = [
  [0.1, 'hardly any'],
  [0.7, 'thin'],
  [2, 'thick'],
  [Infinity, 'very thick'],
];
const thicknessOf = (depth: number): string => THICKNESS.find(([upTo]) => depth < upTo)![1];

/** What is said in plain words here, where the definition of a value has the word of a science. */
const PLAIN: Partial<Record<NumericParameterKey, Partial<Value>>> = {
  hazeOpticalDepth: {
    unit: '',
    inWords: thicknessOf,
    effect: 'Dust and mist, as optical depth. Smog from methane comes by itself.',
  },
  cloudOpticalDepth: {
    unit: '',
    inWords: thicknessOf,
    effect: 'They cool the planet and hide the star. The number is their optical depth.',
  },
};

const BASIS: Readonly<Record<Basis, string>> = {
  measured: 'Measured',
  derived: 'Calculated',
  theoretical: 'From theory, not measured',
  invented: 'Imagined',
};

/** Where a value comes from. The word itself leads to the source. */
function tellSource(place: HTMLElement, basis: Basis, source = ''): void {
  const words = BASIS[basis];
  const link =
    /^https?:/.test(source) &&
    make('a', {
      text: words,
      attributes: {
        href: source,
        target: '_blank',
        rel: 'noreferrer',
        'data-tip': new URL(source).hostname.replace(/^www\./, ''),
      },
    });
  place.replaceChildren(link || words, '.');
}

/** Digits of a share of the air that are kept, so that an address stays short. */
const DIGITS = 4;

/** The air with another share of one gas. The others make room for it, each as much as it can. */
export function withShare(air: AirMix, gas: keyof AirMix, share: number): AirMix {
  const others = GAS_NAMES.filter((name) => name !== gas);
  const rest = others.reduce((sum, name) => sum + air[name], 0);
  const mix = { ...air, [gas]: share };
  for (const name of others) mix[name] = rest > 0 ? (air[name] / rest) * (1 - share) : 0;
  // Something has to fill the room that a gas leaves where it was all there is.
  if (rest === 0) mix[gas === 'n2' ? 'co2' : 'n2'] = 1 - share;
  for (const name of GAS_NAMES) mix[name] = Number(mix[name].toPrecision(DIGITS));
  return mix;
}

const shareOf = (air: AirMix, gas: keyof AirMix): number =>
  (air[gas] / (GAS_NAMES.reduce((sum, name) => sum + air[name], 0) || 1)) * 100;

/** The dials of a group. They read the visit whenever they are written. */
export function dialsOf({ keys, holds }: Group, visit: Visit): Dial[] {
  const change = (changes: Partial<PlanetParameters>, isResting: boolean): void =>
    visit.changeParameters(settle({ ...visit.planet.parameters, ...changes }), isResting);
  const own = keys.map((key): Value => {
    const definition = PARAMETER_DEFINITIONS.find((one) => one.key === key)!;
    return {
      ...definition,
      ...PLAIN[key],
      now: () => visit.planet.parameters[key],
      first: () => visit.base.parameters[key],
      without: () => ({ ...visit.planet.parameters, [key]: visit.base.parameters[key] }),
      idle: () => whyIdle(key, visit.planet.parameters, visit.facts),
      source: (place) => {
        const { basis, source } = visit.base.provenance[key] ?? { basis: 'invented' };
        tellSource(place, basis, source);
      },
      change: (value, isResting) => change({ [key]: value }, isResting),
    };
  });
  const more = holds === 'gases' ? gases(visit, change) : holds === 'crew' ? crew(visit) : [];
  return [...own, ...more].map((value) => new Dial(value, () => visit.shared !== null));
}

function gases(
  visit: Visit,
  change: (changes: Partial<PlanetParameters>, isResting: boolean) => void,
): Value[] {
  // What the air was when a hand took hold of it. Gases that were squeezed out come back that way.
  let before: AirMix | null = null;
  return GAS_NAMES.map((gas) => ({
    label: GASES[gas],
    unit: '%',
    effect: 'A share of the air. The other gases make room for it.',
    minimum: 0,
    maximum: 100,
    now: () => shareOf(visit.planet.parameters.air, gas),
    first: () => shareOf(visit.base.parameters.air, gas),
    isAbsent: () => visit.planet.parameters.air[gas] === 0 && visit.base.parameters.air[gas] === 0,
    without: () => {
      const { parameters } = visit.planet;
      const share = shareOf(visit.base.parameters.air, gas) / 100;
      return { ...parameters, air: withShare(parameters.air, gas, share) };
    },
    idle: () => (visit.planet.parameters.pressureBar > 0 ? null : 'There is no air here.'),
    source: (place) => {
      const { basis, source } = visit.base.provenance.air ?? { basis: 'invented' };
      tellSource(place, basis, source);
    },
    change: (value, isResting) => {
      before ??= visit.planet.parameters.air;
      const isFirst = value === shareOf(visit.base.parameters.air, gas);
      change(
        {
          air: isFirst
            ? visit.base.parameters.air
            : value === shareOf(before, gas)
              ? before
              : withShare(before, gas, value / 100),
        },
        isResting,
      );
      if (isResting) before = null;
    },
  }));
}

/**
 * The first ship and its luck. Whoever changes them begins the century anew, so the visit hears of
 * it only when the hand rests.
 */
function crew(visit: Visit): Value[] {
  let pulled: { label: string; value: number } | null = null;
  const value = (
    look: Pick<Value, 'label' | 'unit' | 'effect' | 'minimum' | 'maximum'>,
    now: () => number,
    first: () => number,
    keep: (value: number) => void,
  ): Value => ({
    ...look,
    now: () => (pulled?.label === look.label ? pulled.value : now()),
    first,
    idle: () => null,
    source: (place) => tellSource(place, 'invented'),
    change: (next, isResting) => {
      pulled = isResting ? null : { label: look.label, value: next };
      // A hand that comes back to where it was has changed nothing, and the town stays.
      if (isResting && next !== now()) keep(next);
    },
  });
  const firstCrew = (): ColonyParameters => defaultColony(visit.base, visit.seed);
  // Where a seed comes from means nothing to anybody, and none is the first one.
  const luck = value(
    LUCK_ROW,
    () => visit.seed,
    () => visit.seed,
    (seed) => visit.changeColony(visit.colony, seed),
  );
  return [
    ...CREW_ROWS.map(({ key, isShare, ...look }) => {
      const whole = isShare ? 100 : 1;
      return value(
        look,
        () => visit.colony[key] * whole,
        () => firstCrew()[key] * whole,
        (next) => visit.changeColony({ ...visit.colony, [key]: next / whole }, visit.seed),
      );
    }),
    {
      ...luck,
      source: () => undefined,
      // Nobody can have the luck of a living colony a second time, so its number says nothing.
      isAbsent: () => visit.shared !== null,
    },
  ];
}

/** Whether families land, as a line of the same group. What is said to hold is what will land. */
export function familiesOf(
  visit: Pick<Visit, 'colony' | 'seed' | 'base' | 'planet' | 'changeColony'>,
): Answer {
  const usualOn = (planet: Planet): Party => defaultColony(planet, visit.seed).party ?? 'crew';
  const first = (): Party => usualOn(visit.base);
  return {
    label: FAMILIES_ROW.label,
    effect: FAMILIES_ROW.effect,
    now: () => partyOf(visit.colony) === 'families',
    first: () => partyOf({ ...visit.colony, party: first() }) === 'families',
    idle: () => FAMILIES_ROW.idle(visit.colony),
    source: (place) => {
      // Not for a few people, who come without them, nor for a world that somebody has moved to
      // where ships can fly, or away from there.
      if (FAMILIES_ROW.idle(visit.colony) || usualOn(visit.planet) !== first()) return;
      place.textContent = FAMILIES_ROW.why[first()];
    },
    change: (isWith) =>
      visit.changeColony({ ...visit.colony, party: isWith ? 'families' : 'crew' }, visit.seed),
  };
}
