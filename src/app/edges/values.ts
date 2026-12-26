/** Everything about a world and its first ship that can be changed, in the groups of its panel. */

import type { ColonyParameters } from '../../core/colony/types.ts';
import { defaultColony } from '../../core/experiment.ts';
import { whyIdle } from '../../core/planet/idle.ts';
import { settle } from '../../core/planet/neighbors.ts';
import {
  PARAMETER_DEFINITIONS,
  type AirMix,
  type NumericParameterKey,
  type PlanetParameters,
} from '../../core/planet/parameters.ts';
import { GAS_NAMES } from '../../core/planet/physics.ts';
import { CREW_ROWS, GASES, LUCK_ROW, showOrigin } from '../controls.ts';
import type { Visit } from '../visit.ts';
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
      now: () => visit.planet.parameters[key],
      first: () => visit.base.parameters[key],
      without: () => ({ ...visit.planet.parameters, [key]: visit.base.parameters[key] }),
      idle: () => whyIdle(key, visit.planet.parameters, visit.facts),
      source: (place) => {
        const { basis, source } = visit.base.provenance[key] ?? { basis: 'invented' };
        showOrigin(place, basis, source);
      },
      change: (value, isResting) => change({ [key]: value }, isResting),
    };
  });
  const more = holds === 'gases' ? gases(visit, change) : holds === 'crew' ? crew(visit) : [];
  return [...own, ...more].map((value) => new Dial(value));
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
    without: () => {
      const { parameters } = visit.planet;
      const share = shareOf(visit.base.parameters.air, gas) / 100;
      return { ...parameters, air: withShare(parameters.air, gas, share) };
    },
    idle: () => (visit.planet.parameters.pressureBar > 0 ? null : 'There is no air here.'),
    source: (place) => {
      const { basis, source } = visit.base.provenance.air ?? { basis: 'invented' };
      showOrigin(place, basis, source);
    },
    change: (value, isResting) => {
      before ??= visit.planet.parameters.air;
      const isFirst = value === shareOf(visit.base.parameters.air, gas);
      change(
        { air: isFirst ? visit.base.parameters.air : withShare(before, gas, value / 100) },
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
    source: (place) => showOrigin(place, 'invented'),
    change: (next, isResting) => {
      pulled = isResting ? null : { label: look.label, value: next };
      if (isResting) keep(next);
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
    { ...luck, source: () => undefined },
  ];
}
