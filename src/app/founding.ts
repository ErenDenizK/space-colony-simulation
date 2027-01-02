/**
 * The one thing about a world that a story has to begin with.
 *
 * A planet has forty numbers, and a landing has room for two sentences. Each fact below says what
 * holds there and what it demands, and weighs itself by how much it decides on that world. The
 * heaviest one is told. No planet has a sentence of its own.
 */

import { spokenDays } from '../core/colony/colony.ts';
import type { ColonyState } from '../core/colony/types.ts';
import { clamp, smoothstep } from '../core/math.ts';
import { describeBelow } from '../core/planet/below.ts';
import { LIFE_BELOW } from '../core/planet/neighbors.ts';
import type { PlanetParameters } from '../core/planet/parameters.ts';
import type { PlanetFacts } from '../core/planet/physics.ts';
import { suitFor } from '../core/planet/suit.ts';

interface Founding {
  /** What holds on this world, and what it asks of people. */
  text: string;
  /**
   * How much it decides, on one scale for all facts (our judgment). At 5, no colony there could
   * be built like one elsewhere. At 2, every day is a little different. Two measured things set
   * the order: the years by which the end moves when a world is given ships or air, and how few
   * of 400 imagined worlds share the fact, because what holds everywhere says little.
   */
  weight: number;
}

/** Outside this range, in kelvin, nobody stays outdoors for long in plain clothes (rounded). */
const MASK_FROST_KELVIN = 245;
const DRY_HEAT_KELVIN = 318;
const DAMP_HEAT_KELVIN = 311;

const heatWeighs = (kelvin: number): number => 3 + (kelvin - 325) / 25;

function celsius(kelvin: number): string {
  const value = Math.round(kelvin - 273.15);
  return `${value < 0 ? '−' : ''}${Math.abs(value)} °C`;
}

/** Ships are waited for month by month, so "2 years" would say too little. */
function inMonths(days: number): string {
  return days < 1100 ? `${Math.round(days / 30.44)} months` : spokenDays(days);
}

const inWholeMonths = (days: number): string =>
  days < 61 ? `${Math.round(days)} days` : inMonths(days);

const percent = (share: number): string => `${Math.max(1, Math.round(share * 100))}%`;

/** Everything about a world that a story could begin with, the heaviest first. */
export function foundingFacts(parameters: PlanetParameters, facts: PlanetFacts): Founding[] {
  const { site, star, giant, supply } = facts;
  const all: Founding[] = [];
  const add = (holds: boolean, weight: number, text: string): void => {
    if (holds) all.push({ weight, text });
  };
  const isOnGround = site.kind === 'ground';
  const kelvin = site.temperatureKelvin;
  const weighs = facts.gravity / 9.81;
  const pressure = site.pressureBar;

  // Beside a sea the air is damp, and sweat no longer cools.
  const isTooHot = kelvin > (facts.water === 'sea' ? DAMP_HEAT_KELVIN : DRY_HEAT_KELVIN);
  const isTooCold = kelvin < MASK_FROST_KELVIN;
  add(
    facts.breathable && !isTooHot && !isTooCold,
    6,
    'People can breathe the air here, so a broken wall is only a broken wall.',
  );
  add(
    facts.breathable && isTooCold,
    5,
    `People can breathe the air here, but it is ${celsius(kelvin)}. A broken wall lets in the cold.`,
  );
  add(
    facts.breathable && isTooHot,
    Math.max(3.5, heatWeighs(kelvin)),
    `The air here has enough oxygen, but it is ${celsius(kelvin)} outside. The houses have to keep the heat out.`,
  );
  add(!star, 5.5, 'No star shines here. Light and warmth last only as long as the machines run.');
  add(
    site.kind === 'sea',
    5,
    'There is no land here, only sea. The town floats on rafts, and all its iron came with the ship.',
  );
  add(
    site.kind === 'floating',
    5,
    'There is no ground here. The town hangs from balloons, and they have to carry all that is ever built.',
  );
  // The same limit as in `systems/environment.ts`, where quakes name their cause.
  add(
    isOnGround && facts.tidalHeat > 0.5 * facts.heatFromBelow,
    1.5 + 2.5 * clamp(facts.quakesPerYear, 0, 1.4),
    `The ${giant ? 'giant pulls at this moon' : 'star pulls at this planet'} and kneads its ground. The town will have to live with quakes.`,
  );
  add(
    site.outsideShare < LIFE_BELOW,
    5 * (1 - site.outsideShare),
    'The giant fills this sky with rays. People have to live below, and machines work outside.',
  );
  const below = describeBelow(facts);
  add(below !== null, 3.6, `${below} A short well finds plenty of heat for power.`);
  add(
    weighs > 1.3,
    2 + 5 * (weighs - 1.2),
    `Everything weighs ${weighs.toFixed(1)} times as much as at home. People will tire sooner and get less done.`,
  );
  // The same limit as in `systems/population.ts`, where the silence of the nurseries is noticed.
  add(
    weighs < 0.35,
    2 + 2.5 * (1 - smoothstep(0.08, 0.5, weighs)),
    `Everything weighs only ${Math.round(weighs * 100)}% of what it does at home. Work is light, but few children will be born here.`,
  );
  const freezing = clamp(3 + (170 - kelvin) / 50, 3, 4.5);
  add(
    star !== null && facts.iceBedrock && kelvin < 170,
    freezing + 0.1,
    'There is no rock here, only ice as hard as stone. When the power fails, the houses freeze.',
  );
  add(
    star !== null && kelvin < 170 && !facts.iceBedrock,
    freezing,
    `It is ${celsius(kelvin)} outside. When the power fails, the houses freeze.`,
  );
  add(
    kelvin > 325 && !facts.breathable,
    heatWeighs(kelvin),
    `It is ${celsius(kelvin)} outside. The houses have to keep the heat out.`,
  );
  add(
    pressure > 4,
    3.4,
    `The air outside presses ${Math.round(pressure)} times as hard as at home. Every wall has to hold it out.`,
  );
  // Where the day is dark as well, a long night takes nothing away.
  add(
    star !== null && site.nightHours > 72 && site.panelLight >= 15,
    2 + site.nightHours / 100,
    `A night lasts ${spokenDays(site.nightHours / 24)} here. Its light and its warmth have to be stored before it begins.`,
  );
  // So does a winter.
  const { winterLight, swingKelvin, reason, polarNight } = site.seasons;
  const sunlessDays = polarNight ? (polarNight.to - polarNight.from) * (facts.yearDays ?? 0) : 0;
  add(
    sunlessDays >= 2 && site.panelLight >= 15,
    2 + Math.min(2.5, sunlessDays / 150),
    `In winter, the star does not rise for ${inWholeMonths(sunlessDays)}. The town has to store or make its light and warmth.`,
  );
  add(
    !polarNight && winterLight < 0.5 && site.panelLight >= 15,
    2 + Math.max(1.5 * (0.6 - winterLight), Math.min(1.5, swingKelvin / 60)),
    reason === 'orbit'
      ? `The way around the star is a long oval. At its far end, only ${percent(winterLight)} of the usual light is left.`
      : `In the middle of winter, only ${percent(winterLight)} of the usual light is left. Power has to come from elsewhere then.`,
  );
  add(
    star !== null && site.panelLight < 15,
    3.2,
    'This star gives hardly any light here. The town has to make its own.',
  );
  add(
    isOnGround && facts.water === 'scarce',
    2.9,
    'There is no ice here and no sea. Every cup of water has to be baked out of dry ground.',
  );
  add(
    supply === null,
    3,
    'Nobody will ever send help. What breaks has to be mended with what is here.',
  );
  add(
    star !== null && parameters.tidallyLocked,
    2.8,
    parameters.siteAngleDegrees > 70
      ? 'The star stands at the horizon and never moves. People have to make their own nights.'
      : 'The star never sets here. People have to make their own nights.',
  );
  add(
    isOnGround &&
      suitFor(pressure, facts.breathable) === 'mask' &&
      !isTooHot &&
      kelvin > MASK_FROST_KELVIN,
    2.6,
    `Nobody needs a suit here, only a mask${kelvin < 285 ? ' and a coat' : ''}. The air outside ${pressure > 0.7 && pressure < 1.5 ? 'presses like the air at home' : 'neither swells nor crushes anybody'}.`,
  );
  add(
    pressure < 0.06,
    2.4,
    'There is almost no air outside. A wall that breaks can kill everyone behind it.',
  );
  if (supply)
    add(
      true,
      1.8 + supply.intervalDays / 900,
      `A ship can come only once in ${inMonths(supply.intervalDays)}. What breaks before then has to be mended here.`,
    );
  return all.sort((a, b) => b.weight - a.weight);
}

/** Said of every landing, on land or at sea, so it says nothing about this one. */
const EVERYWHERE: readonly string[] = [
  'Robots had prepared the place for two years.',
  'Robots had been casting rafts out of the sea for ten years.',
];

/**
 * The second line of the landing. What the visitor has decided comes first: a ship too small for
 * its people is a harder fact than any planet.
 */
export function foundingLine(
  state: ColonyState,
  parameters: PlanetParameters,
  facts: PlanetFacts,
): string {
  const landing = state.log.find(({ kind }) => kind === 'landing');
  const below = describeBelow(facts);
  for (const cause of landing?.causes ?? []) {
    if (!('fact' in cause) || EVERYWHERE.includes(cause.fact)) continue;
    // The world itself is weighed below, together with everything else about it.
    if (below === null || !cause.fact.startsWith(below)) return cause.fact;
  }
  return foundingFacts(parameters, facts)[0]?.text ?? '';
}
