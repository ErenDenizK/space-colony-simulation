/** Weather, flares, quakes, impacts, and the slow changes of the climate. */

import { chanceWithin } from '../../random.ts';
import { clamp, exp, log, smoothstep } from '../../math.ts';
import type { PlanetParameters } from '../../planet/parameters.ts';
import { lightOnPanels, type PlanetFacts } from '../../planet/physics.ts';
import {
  HOURS_OUTSIDE,
  HOURS_OUTSIDE_OTHERS,
  caughtShare,
  coverAt,
  flareDose,
  shelterGrams,
} from '../../planet/rays.ts';
import { seasonOn } from '../../planet/seasons.ts';
import {
  countOf,
  currentHome,
  isSpared,
  living,
  luck,
  ordered,
  record,
  recordDeaths,
  spokenDays,
  structureName,
  typeOf,
  eventsOf,
} from '../colony.ts';
import { stormWind, waveMeters } from '../afloat.ts';
import { townsCount } from '../counted.ts';
import { YOURS, isYours } from '../events.ts';
import { longNight, watchLongNight } from '../polar-night.ts';
import { breakStructure, ruinStructure } from '../trouble.ts';
import { hurtShare, wayCause } from '../ways.ts';
import {
  DAYS_PER_YEAR,
  STEP_DAYS,
  type ColonyContext,
  type ColonyState,
  type ColonySystem,
  type EventCause,
  type Person,
} from '../types.ts';
import { worksOutside } from './labor.ts';

const DUST_MEMORY_YEARS = 9;
const TEMPERATURE_MEMORY_YEARS = 35;

function driftClimate(context: ColonyContext): void {
  const { state, facts } = context;
  const random = luck(context, 'climate');
  const years = STEP_DAYS / DAYS_PER_YEAR;

  const before = state.environment.dustFactor;
  const dustPull = years / DUST_MEMORY_YEARS;
  const logDust = log(before) * (1 - dustPull) + 0.38 * Math.sqrt(2 * dustPull) * random.normal();
  const after = clamp(exp(logDust), 0.35, 3.2);
  state.environment.dustFactor = after;

  const heatPull = years / TEMPERATURE_MEMORY_YEARS;
  state.environment.temperatureDrift =
    state.environment.temperatureDrift * (1 - heatPull) +
    0.012 * facts.site.temperatureKelvin * Math.sqrt(2 * heatPull) * random.normal();

  const dusty = context.experiment.planet.parameters.hazeOpticalDepth > 0.3 && facts.star !== null;
  if (dusty && after >= 1.7 && state.environment.dusty === null) {
    const first = !state.log.some((event) => event.kind === 'climate');
    state.environment.dusty = record(state, {
      kind: 'climate',
      weight: first ? 1 : 0,
      text: first
        ? 'The air has grown dusty. Every clear day brings less light than it used to.'
        : 'Dusty years begin again.',
      causes: [{ fact: whyDust(context) }],
    });
  } else if (after < 1.25 && state.environment.dusty !== null) {
    record(state, {
      kind: 'climate',
      weight: 0,
      text: 'The dust settles, and the days are bright again.',
      causes: [{ event: state.environment.dusty }],
    });
    state.environment.dusty = null;
  }
}

/** What is known of the dust: when it was last like this, and at first nothing. */
function whyDust({ state }: ColonyContext): string {
  const last = eventsOf(state, 'climate').findLast(({ causes }) => 'event' in causes[0]!);
  return last
    ? `The air had been clear for ${spokenDays(state.clock.day - last.day)}.`
    : 'The wind carries up more dust than comes down. Nobody here knows how long that lasts.';
}

/** Follows the year. Returns the starlight relative to its yearly mean. */
function turnSeasons(context: ColonyContext): number {
  const { state, facts } = context;
  const { seasons } = facts.site;
  const { light, kelvin } = seasonOn(seasons, facts.yearDays, state.clock.day);
  state.environment.seasonKelvin = kelvin;
  if (longNight(context) > 0) {
    watchLongNight(context);
    return light;
  }
  if (seasons.winterLight > 0.8 || (facts.yearDays ?? 0) < 200) return light;
  // Winter begins and ends six tenths of the way down to its darkest day.
  const edge = 1 - 0.6 * (1 - seasons.winterLight);
  if (light < edge && state.environment.winter === null) {
    const first = !state.log.some((event) => event.kind === 'season');
    state.environment.winter = record(state, {
      kind: 'season',
      weight: first ? 1 : 0,
      text: first
        ? `The first winter. At its darkest, the panels get ${Math.round(100 * seasons.winterLight)}% of their usual light.`
        : 'Winter comes again.',
      causes: [
        {
          fact:
            seasons.reason === 'orbit'
              ? 'The orbit is stretched, and the planet is swinging away from its star.'
              : 'The axis leans, and this side now turns away from the star.',
        },
      ],
    });
  } else if (light > edge + 0.05 && state.environment.winter !== null) {
    state.environment.winter = null;
  }
  return light;
}

/**
 * How hard gusts in an ordinary storm push, relative to a hurricane on Earth.
 *
 * Pressure of moving air is half its density times its speed squared. Gusts blow
 * at 2.5 times the mean wind (invented); 1,000 Pa is Earth's air at 40 m/s.
 */
function gustForce(facts: PlanetFacts): number {
  const speed = 2.5 * facts.site.windMetersPerSecond;
  return clamp((0.5 * facts.site.airDensity * speed * speed) / 1_000, 0, 2);
}

/**
 * What a visitor sends, where 1 is an ordinary storm, flare, or quake. Chance brings one so strong
 * in 50, 34, and 73 of its kind. Invented: strong enough for something to come of it.
 */
const YOUR_STORM = 2.4;
const YOUR_FLARE = 8;
const YOUR_QUAKE = 4;

const isLit = ({ star, site }: PlanetFacts): boolean => star !== null && site.panelLight > 2;

/** Without light to lose and without wind to fear, a storm is only weather. */
export function stormsMatter(facts: PlanetFacts, strength = YOUR_STORM): boolean {
  if (facts.site.kind === 'floating' || isLit(facts)) return true;
  return strength * gustForce(facts) > 0.1;
}

function runStorms(context: ColonyContext): void {
  const { state, facts } = context;
  const { environment } = state;
  if (environment.storm && state.clock.day >= environment.storm.endDay) {
    record(state, {
      kind: 'storm-ended',
      weight: 0,
      text: `The storm is over after ${spokenDays(state.clock.day - environment.storm.startDay)}.`,
      causes: [{ event: environment.storm.event }],
    });
    environment.storm = null;
  }
  if (environment.storm) return;

  const isPossible = facts.stormsPerYear > 0 && stormsMatter(facts);
  const yours = isPossible && ordered(context, 'start-storm') !== undefined;
  const random = luck(context, 'storm');
  const rate = facts.stormsPerYear * environment.dustFactor;
  const comes = random.chance(chanceWithin(rate, STEP_DAYS)) && !isSpared(context);
  if (!yours && !comes) return;

  // Most storms are small. A rare one hides the sky for a season.
  const drawn = clamp(exp(random.normal(-0.15, 0.5)), 0.4, 2.8);
  const strength = yours ? YOUR_STORM : drawn;
  const floating = facts.site.kind === 'floating';
  const atSea = facts.site.kind === 'sea';
  // Dust stays in the air for a season. Wind over a sea blows itself out.
  const longest = floating ? 40 : atSea ? 30 : 160;
  const days = yours ? longest : random.logBetween(10, longest);
  const depth = facts.stormOpticalDepth * strength;
  const force = floating ? 0 : strength * gustForce(facts);
  const lit = isLit(facts);
  const matters = stormsMatter(facts, strength);
  // How long it will last is written in the record, and nobody there knows it. So nothing that the
  // log says today may follow from it.
  const heavy = matters && strength > GREAT_STORM;
  const waves = atSea ? describeWaves(context, strength) : null;
  const ordinary = matters && strength > STRONG_STORM ? 1 : 0;
  const weight = yours ? 2 : waves ? waves.weight : heavy ? 2 : ordinary;
  const event = record(state, {
    kind: 'storm',
    weight,
    text: floating
      ? 'The platform is carried into a belt of violent updrafts.'
      : waves
        ? waves.text
        : heavy
          ? lit
            ? isDusty(context)
              ? 'A great dust storm rises and hides the sky.'
              : 'A great storm rises and hides the sky.'
            : 'A great storm rises. Nobody can see the next house.'
          : force > 0.5
            ? 'A storm rises, and nobody goes outside without a rope.'
            : 'A storm rises.',
    causes: yours
      ? [{ fact: YOURS }]
      : [
          ...sayWhy(state, 'storm', weight, whyStorms(context), {
            name: floating ? 'belt of updrafts' : 'storm',
            great: heavy && !floating && !atSea ? 'great' : '',
          }),
          // A fact and not the event, or every trail back from a storm would end in some dust.
          ...(isDusty(context) && environment.dusty !== null
            ? [
                {
                  fact: `The air has been dusty for ${spokenDays(state.clock.day - state.log[environment.dusty]!.day)}.`,
                },
              ]
            : []),
        ],
  });
  environment.storm = {
    event,
    startDay: state.clock.day,
    endDay: state.clock.day + days,
    opticalDepth: depth,
    force,
    strength,
  };
  environment.storms.push({ ...environment.storm });
  hitTheOpen(context, event, strength, force);

  if (floating) {
    for (const envelope of state.structures) {
      if (envelope.kind !== 'lifting-envelope' || envelope.status !== 'working') continue;
      if (luck(context, 'updraft', envelope.id).chance(0.05 * strength)) {
        breakStructure(
          context,
          envelope,
          [{ event }],
          `${structureName(envelope)} tears in the updraft.`,
        );
      }
    }
  }
}

/** Share of the buildings in the open that an ordinary hurricane, or its sea, breaks (invented). */
const OPEN_BREAKS = 0.045;

/** Who builds near the water and the light is in the way of the next great storm. */
function hitTheOpen(context: ColonyContext, event: number, strength: number, force: number): void {
  const { state, facts } = context;
  if (strength < GREAT_STORM || facts.site.kind !== 'ground') return;
  const isFlood = facts.water === 'sea';
  const chance = OPEN_BREAKS * strength * (isFlood ? 1.5 : Math.min(1, force));
  let first = true;
  for (const structure of state.structures) {
    if (structure.manner?.depth !== 'open' || structure.status !== 'working') continue;
    if (!luck(context, 'open', structure.id).chance(chance)) continue;
    const name = structureName(structure);
    const text = isFlood
      ? `The sea comes over the wall and stands in ${name}.`
      : `The storm tears the roof of ${name}.`;
    const causes = [{ event }, ...wayCause(state, 'open')];
    breakStructure(context, structure, causes, text, first ? 1 : 0);
    first = false;
  }
}

/** From here on, waves are worth a line of their own, in meters (invented). */
const HIGH_WAVES = 4;
const FLOOR_METERS = 2.8;
const FLOORS = ['two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten'];

/** What a storm does to the sea. The first high waves are news, and later ones are weather. */
function describeWaves(
  { facts, state }: ColonyContext,
  strength: number,
): { text: string; weight: 0 | 1 } {
  const wind = stormWind(facts.site.windMetersPerSecond, strength);
  const meters = waveMeters(facts, wind);
  if (meters < HIGH_WAVES) return { text: 'A storm rises, and the town heaves.', weight: 0 };
  const floors = FLOORS[Math.round(meters / FLOOR_METERS) - 2];
  const text = floors
    ? `A storm raises waves as high as a house of ${floors} floors.`
    : 'A storm raises waves higher than any house.';
  const first = !eventsOf(state, 'storm').some(({ weight }) => weight > 0);
  return { text: `${text} The outer rafts take them.`, weight: first ? 1 : 0 };
}

/** What makes the wind here, as far as anybody can see. */
function whyStorms(context: ColonyContext): string {
  const { site, star } = context.facts;
  if (site.kind === 'floating')
    return 'Warm air wells up from the depth and carries the platform with it.';
  if (site.kind === 'sea') return 'Nothing on an open sea stands in the way of the wind.';
  if (!star) return 'No sun warms the air here. Heat from below stirs it.';
  return isDusty(context)
    ? 'The sun warms the dry ground, and the rising air takes the dust with it.'
    : 'The sun warms one place more than another, and the air flows between them.';
}

/** Strength from which a storm is a great one, a quake violent, and a storm worth a line. */
const GREAT_STORM = 1.4;
const VIOLENT_QUAKE = 2;
const STRONG_STORM = 0.8;

/**
 * Why a blow comes. Its cause in nature is told with the first one, and once more with the first
 * that does harm and the first that is `great`, for those who only read the heavier lines. After
 * that, people say what they have counted, and they count the great ones apart from the others.
 */
function sayWhy(
  state: ColonyState,
  kind: 'storm' | 'flare' | 'quake',
  weight: number,
  nature: string,
  { name = kind, great = '' }: { name?: string; great?: string } = {},
): EventCause[] {
  const before = eventsOf(state, kind);
  const like = before.filter(({ text }) => text.includes(great));
  // Behind what a visitor has sent, there is no cause in nature.
  const isTold = like.some((event) => !isYours(event) && (weight === 0 || event.weight > 0));
  const days = like.map(({ day }) => day);
  return [
    ...(isTold ? [] : [{ fact: nature }]),
    ...(before.length === 0
      ? []
      : [townsCount(great ? `${great} ${name}` : name, days, state.clock.day)]),
  ];
}

/** What a flare does here: the dose inside and outside in millisieverts, and to cables. */
function flareHere(
  facts: PlanetFacts,
  { orbitAu, magneticField }: PlanetParameters,
  strength: number,
): { indoors: number; outside: number; surge: number } {
  const column = (facts.site.pressureBar * 100_000) / facts.gravity / 10;
  const magnetic = clamp(magneticField, 0, 1);
  const reach = strength * (facts.star?.flareReach ?? 0);
  const { cutoffGigavolts, kind } = facts.site;
  return {
    indoors: flareDose(reach, column + shelterGrams(coverAt(kind)), cutoffGigavolts),
    // Whoever is outside sees the warning, and runs. How far they get is a matter of distance.
    outside: flareDose(reach, column, cutoffGigavolts) * caughtShare(orbitAu),
    // Air stops the particles, but the shaken magnetic field still drives currents through cables.
    surge: reach * (0.2 + 0.8 * exp(-column / 200)) * (1 - 0.5 * magnetic),
  };
}

/** Whether anybody would notice a great flare of this star. */
export function flaresMatter(
  facts: PlanetFacts,
  parameters: PlanetParameters,
  strength = YOUR_FLARE,
): boolean {
  if (!facts.star) return false;
  const { outside, surge } = flareHere(facts, parameters, strength);
  return outside >= 8 || surge >= 1.5;
}

function runFlares(context: ColonyContext): void {
  const { state, facts } = context;
  if (!facts.star) return;
  const { parameters } = context.experiment.planet;
  const yours = ordered(context, 'start-flare') !== undefined;
  const random = luck(context, 'flare');
  const comes =
    random.chance(chanceWithin(facts.star.strongFlaresPerYear, STEP_DAYS)) && !isSpared(context);
  if (!yours && !comes) return;
  const drawn = exp(random.normal(0, 1.1));
  const strength = yours ? YOUR_FLARE : drawn;
  if (!flaresMatter(facts, parameters, strength)) return;
  const { indoors, outside, surge } = flareHere(facts, parameters, strength);
  const burnedOut = state.structures.filter(
    (structure) =>
      structure.status === 'working' &&
      typeOf(structure).longCables &&
      luck(context, 'surge', structure.id).chance(clamp(0.02 * surge, 0, 0.35)),
  );
  const irradiated: Person[] = [];
  let hurt = 0;
  for (const person of living(state)) {
    const hours = worksOutside(state, person)
      ? HOURS_OUTSIDE * facts.site.outsideShare
      : HOURS_OUTSIDE_OTHERS;
    const random = luck(context, 'flare-dose', person.id);
    const received = (random.chance(hours) ? outside : indoors) * random.between(0.4, 1.6);
    person.doseMilliSievert += received;
    if (received > 700) {
      person.health = Math.max(0.05, person.health - received / 4000);
      hurt += 1;
    }
    // About half of those who get four sieverts at once die of it.
    if (luck(context, 'flare-death', person.id).chance(smoothstep(1500, 6500, received)))
      irradiated.push(person);
  }
  const harm = outside > 8 || burnedOut.length > 0 ? 1 : 0;
  const weight = yours || outside > 500 || burnedOut.length > 3 ? 2 : harm;
  const event = record(state, {
    kind: 'flare',
    weight,
    text:
      irradiated.length > 0
        ? GREAT_FLARE
        : hurt > 0
          ? FLARE_ILL
          : outside > 120
            ? FLARE_IN_TIME
            : burnedOut.length > 1
              ? `The star flares, and currents in the cables burn out ${burnedOut.length} machines.`
              : outside > 8
                ? FLARE_OUTSIDE
                : 'The star flares. Lights dim, and machines behave strangely.',
    causes: yours
      ? [{ fact: YOURS }]
      : sayWhy(
          state,
          'flare',
          weight,
          'The magnetic field of the star tears, and throws hot gas and rays into space.',
        ),
  });
  state.environment.flares.push({ event, day: state.clock.day, strength });
  if (irradiated.length > 0) {
    recordDeaths(context, irradiated, 'radiation', [{ event }], 'of radiation sickness');
  }
  for (const structure of burnedOut) {
    breakStructure(
      context,
      structure,
      [{ event }],
      `The flare burns out the controls of ${structureName(structure)}.`,
      burnedOut.length > 1 ? 0 : 1,
    );
  }
}

/** What the log says when the rays of a flare reach the ground, so that nobody goes outside. */
export const GREAT_FLARE =
  'A great flare. Everyone hurries below, but not everyone is fast enough.';
const FLARE_ILL = 'A great flare. Those who were outside come back ill.';
const FLARE_IN_TIME = 'A great flare. Everyone hurries below in time.';
export const FLARE_OUTSIDE = 'The star flares. People stay under cover.';
/** The same line up to rules 19, which are still in the log of old colonies. */
const FLARE_OUTSIDE_BEFORE = 'The star flares. People stay under cover for days.';
/** Every line about a flare that keeps people indoors. */
export const FLARES_THAT_KEEP_IN: readonly string[] = [
  GREAT_FLARE,
  FLARE_ILL,
  FLARE_IN_TIME,
  FLARE_OUTSIDE,
  FLARE_OUTSIDE_BEFORE,
];

/** What shakes the ground: the body that kneads it where most heat comes from tides, or the heat. */
function whyQuakes({ giant, tidalHeat, heatFromBelow }: PlanetFacts): string {
  if (tidalHeat <= 0.5 * heatFromBelow)
    return 'Heat from below pushes at the crust until it breaks and slips.';
  return giant
    ? 'The giant pulls at this moon as it circles, and kneads it. That warms the ground, and it shakes the ground.'
    : 'The star pulls at this planet on its oval way, and kneads it. That warms the ground, and it shakes the ground.';
}

function runQuakes(context: ColonyContext): void {
  const { state, facts } = context;
  // In the air and on a deep sea, nobody feels the ground shake.
  if (facts.site.kind !== 'ground') return;
  const yours = ordered(context, 'shake-ground') !== undefined;
  const random = luck(context, 'quake');
  const comes = random.chance(chanceWithin(facts.quakesPerYear, STEP_DAYS)) && !isSpared(context);
  if (!yours && !comes) return;
  const drawn = exp(random.normal(-0.6, 0.9));
  const strength = yours ? YOUR_QUAKE : drawn;
  if (strength < 0.7) return;
  const cracked = state.structures.filter((structure) => {
    if (structure.status !== 'working') return false;
    const weakness =
      (0.5 + (1 - structure.condition)) *
      typeOf(structure).quakeWeakness *
      hurtShare(structure.manner, 'quake');
    const chance = clamp(0.03 * strength * weakness, 0, 0.5);
    return luck(context, 'quake-damage', structure.id).chance(chance);
  });
  const isViolent = strength > VIOLENT_QUAKE;
  const harm = cracked.length > 0 ? 1 : 0;
  const weight = yours || (isViolent && cracked.length > 2) ? 2 : harm;
  const event = record(state, {
    kind: 'quake',
    weight,
    text: `${isViolent ? 'A violent quake shakes the settlement' : 'The ground shakes'}${
      cracked.length > 0 ? `, and ${countOf(cracked.length, 'building')} crack` : ''
    }${cracked.length === 1 ? 's' : ''}.`,
    causes: yours
      ? [{ fact: YOURS }]
      : sayWhy(state, 'quake', weight, whyQuakes(facts), { great: isViolent ? 'violent' : '' }),
  });
  state.environment.quakes.push({ event, day: state.clock.day, strength });
  for (const structure of cracked) {
    const text = `The quake cracks ${structureName(structure)}.`;
    breakStructure(context, structure, [{ event }], text, 0);
  }
}

/** Whether small stones from the sky reach the ground at all, once in 100,000 years at least. */
export const stonesFall = ({ impactsPerYear }: PlanetFacts): boolean => impactsPerYear > 1e-5;

function runImpacts(context: ColonyContext): void {
  const { state, facts } = context;
  const yours = ordered(context, 'strike');
  const random = luck(context, 'impact');
  const comes = random.chance(chanceWithin(facts.impactsPerYear, STEP_DAYS)) && !isSpared(context);
  if (!yours && !comes) return;
  const targets = state.structures.filter((structure) => structure.status === 'working');
  if (targets.length === 0) return;
  const target = yours ? state.structures[yours.structure] : random.pick(targets);
  if (!target || target.status === 'ruined' || !stonesFall(facts)) return;
  // Most of what falls stops in the rock above a house.
  if (!yours && !luck(context, 'cover', target.id).chance(hurtShare(target.manner, 'stone')))
    return;
  const event = ruinStructure(
    context,
    target,
    'struck',
    [
      ...(yours ? [{ fact: YOURS }] : []),
      { fact: 'The air is too thin to burn up small meteoroids.' },
    ],
    `A meteorite destroys ${structureName(target)}.`,
    'impact',
    2,
  );
  const caught = living(state).filter(
    (person) => currentHome(person) === target.id && luck(context, 'struck', person.id).chance(0.5),
  );
  if (caught.length > 0) {
    recordDeaths(context, caught, 'impact', [{ event }], 'in the impact');
  }
}

/** True where storms carry dust. */
export function isDusty(context: ColonyContext): boolean {
  const { waterCoverage } = context.experiment.planet.parameters;
  return context.facts.site.kind === 'ground' && waterCoverage < 0.3;
}

export const environmentSystem: ColonySystem = {
  id: 'environment',
  purpose: 'Decides what the planet and its star do to the colony.',
  reads: ['clock', 'people', 'structures', 'rules', 'air', 'ways'],
  writes: ['environment', 'structures', 'stocks', 'flows', 'people', 'society', 'log'],
  step(context) {
    driftClimate(context);
    const season = turnSeasons(context);
    runStorms(context);
    runFlares(context);
    runQuakes(context);
    runImpacts(context);

    const { environment } = context.state;
    const { hazeAbove, smogAbove, cloudAbove, starSine } = context.facts.site;
    const { tidallyLocked } = context.experiment.planet.parameters;
    const storm = environment.storm?.opticalDepth ?? 0;
    // Dry ground gives dust, which swallows light. Over seas and in clouds, a storm is only cloud.
    const dusty = isDusty(context);
    const haze = (hazeAbove - smogAbove) * environment.dustFactor + smogAbove + (dusty ? storm : 0);
    const cloud = cloudAbove + (dusty ? 0 : storm * 3);
    environment.lightFactor =
      season *
      clamp(
        lightOnPanels(tidallyLocked, haze, cloud, starSine) /
          lightOnPanels(tidallyLocked, hazeAbove, cloudAbove, starSine),
        0,
        1.3,
      );
  },
};
