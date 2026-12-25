/** Weather, flares, quakes, impacts, and the slow changes of the climate. */

import { chanceWithin } from '../../random.ts';
import { clamp, exp, log, smoothstep } from '../../math.ts';
import { lightOnPanels, type PlanetFacts } from '../../planet/physics.ts';
import { seasonOn } from '../../planet/seasons.ts';
import {
  countOf,
  currentHome,
  isDue,
  isSpared,
  living,
  luck,
  move,
  outsideKelvin,
  record,
  recordDeaths,
  standing,
  structureName,
  structuresOf,
} from '../colony.ts';
import { breakStructure, ruinStructure, safetyFromKnowledge } from '../trouble.ts';
import { powerCauses } from './power.ts';
import {
  DAYS_PER_YEAR,
  STEP_DAYS,
  type ColonyContext,
  type ColonySystem,
  type EventCause,
  type Person,
  type StructureKind,
} from '../types.ts';

const DUST_MEMORY_YEARS = 9;
const TEMPERATURE_MEMORY_YEARS = 35;
/** Share of a flare's dose that still reaches people in the deepest rooms. */
const DEEP_SHELTER = 0.35;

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
      causes: [{ fact: 'Dust on this world comes and goes over a decade or so.' }],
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

/** Follows the year. Returns the starlight relative to its yearly mean. */
function turnSeasons(context: ColonyContext): number {
  const { state, facts } = context;
  const { seasons } = facts.site;
  const { light, kelvin } = seasonOn(seasons, facts.yearDays, state.clock.day);
  state.environment.seasonKelvin = kelvin;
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

function runStorms(context: ColonyContext): void {
  const { state, facts } = context;
  const { environment } = state;
  if (environment.storm && state.clock.day >= environment.storm.endDay) {
    record(state, {
      kind: 'storm-ended',
      weight: 0,
      text: 'The storm is over.',
      causes: [{ event: environment.storm.event }],
    });
    environment.storm = null;
  }
  if (environment.storm) return;

  const ordered = context.experiment.interventions.some(
    (item) => item.kind === 'start-storm' && isDue(context, item.day),
  );
  const random = luck(context, 'storm');
  const rate = facts.stormsPerYear * environment.dustFactor;
  const comes = random.chance(chanceWithin(rate, STEP_DAYS)) && !isSpared(context);
  if (!ordered && !comes) return;

  // Most storms are small. A rare one hides the sky for a season.
  const strength = clamp(exp(random.normal(-0.15, 0.5)), 0.4, 2.8);
  const floating = facts.site.kind === 'floating';
  const days = floating ? random.logBetween(10, 40) : random.logBetween(10, 160);
  const depth = facts.stormOpticalDepth * strength;
  const force = floating ? 0 : strength * gustForce(facts);
  // Without light to lose and without wind to fear, a storm is only weather.
  const matters = floating || facts.star !== null || force > 0.1;
  const heavy = matters && (strength > 1.4 || days > 110);
  const event = record(state, {
    kind: ordered ? 'intervention' : 'storm',
    weight: heavy ? 2 : matters && days > 30 ? 1 : 0,
    text: floating
      ? 'The platform is carried into a belt of violent updrafts.'
      : heavy
        ? facts.star
          ? isDusty(context)
            ? 'A great dust storm rises and hides the sky.'
            : 'A great storm rises and hides the sky.'
          : 'A great storm rises. Nobody can see the next house.'
        : force > 0.5
          ? 'A storm rises, and nobody goes outside without a rope.'
          : 'A storm rises.',
    causes: [
      {
        fact: ordered
          ? 'You started this storm.'
          : `Storms come about ${describeRate(facts.stormsPerYear)} here.`,
      },
    ],
  });
  environment.storm = {
    event,
    startDay: state.clock.day,
    endDay: state.clock.day + days,
    opticalDepth: depth,
    force,
  };
  environment.storms.push({ ...environment.storm });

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

export function describeRate(perYear: number): string {
  if (perYear >= 1.5) return `${Math.round(perYear)} times a year`;
  if (perYear >= 0.7) return 'once a year';
  return `once in ${Math.max(2, Math.round(1 / Math.max(perYear, 1e-3)))} years`;
}

function runFlares(context: ColonyContext): void {
  const { state, facts } = context;
  if (!facts.star) return;
  const random = luck(context, 'flare');
  if (isSpared(context) || !random.chance(chanceWithin(facts.star.strongFlaresPerYear, STEP_DAYS)))
    return;
  const strength = exp(random.normal(0, 1.1));
  const column = (facts.site.pressureBar * 100_000) / facts.gravity / 10;
  const magnetic = clamp(context.experiment.planet.parameters.magneticField, 0, 1);
  // Walls keep out most of it, and the crew has hours of warning.
  const reach = strength * facts.star.flareReach;
  // After the first great flare, everyone knows where the deepest room is.
  const learned = state.log.some((event) => event.kind === 'flare' && event.weight >= 2);
  const dose = 45 * reach * exp(-column / 30) * (1 - 0.8 * magnetic) * (learned ? DEEP_SHELTER : 1);
  // Air stops the particles, but the shaken magnetic field still drives currents through cables.
  const surge = reach * (0.2 + 0.8 * exp(-column / 200)) * (1 - 0.5 * magnetic);
  if (dose < 8 && surge < 1.5) return;
  const burnedOut = state.structures.filter(
    (structure) =>
      structure.status === 'working' &&
      FRAGILE.includes(structure.kind) &&
      luck(context, 'surge', structure.id).chance(clamp(0.02 * surge, 0, 0.35)),
  );
  const event = record(state, {
    kind: 'flare',
    weight: dose > 120 || burnedOut.length > 3 ? 2 : dose > 8 || burnedOut.length > 0 ? 1 : 0,
    text:
      dose > 120
        ? 'A great flare. Everyone hurries below, but not everyone is fast enough.'
        : burnedOut.length > 1
          ? `The star flares, and currents in the cables burn out ${burnedOut.length} machines.`
          : dose > 8
            ? 'The star flares. People stay under cover for days.'
            : 'The star flares. Lights dim, and machines behave strangely.',
    causes: [
      {
        fact: `This star throws off a strong flare ${describeRate(facts.star.strongFlaresPerYear)}.`,
      },
    ],
  });
  const irradiated: Person[] = [];
  for (const person of living(state)) {
    const received = dose * luck(context, 'flare-dose', person.id).between(0.4, 1.6);
    person.doseMilliSievert += received;
    if (received > 700) person.health = Math.max(0.05, person.health - received / 4000);
    // About half of those who get four sieverts at once die of it.
    if (luck(context, 'flare-death', person.id).chance(smoothstep(1500, 6500, received)))
      irradiated.push(person);
  }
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

/** Machines with long cables, in which a shaken magnetic field drives currents. */
const FRAGILE: readonly StructureKind[] = [
  'solar-field',
  'wind-turbine',
  'heat-well',
  'battery-bank',
  'oxygen-plant',
  'electronics-works',
];

function runQuakes(context: ColonyContext): void {
  const { state, facts } = context;
  if (facts.site.kind === 'floating') return;
  const random = luck(context, 'quake');
  if (isSpared(context) || !random.chance(chanceWithin(facts.quakesPerYear, STEP_DAYS))) return;
  const strength = exp(random.normal(-0.6, 0.9));
  if (strength < 0.7) return;
  const cracked = state.structures.filter((structure) => {
    if (structure.status !== 'working') return false;
    const weakness = (0.5 + (1 - structure.condition)) * (structure.kind === 'heat-well' ? 2 : 1);
    const chance = clamp(0.03 * strength * weakness, 0, 0.5);
    return luck(context, 'quake-damage', structure.id).chance(chance);
  });
  const event = record(state, {
    kind: 'quake',
    weight: strength > 2 && cracked.length > 2 ? 2 : cracked.length > 0 ? 1 : 0,
    text: `${strength > 2 ? 'A violent quake shakes the settlement' : 'The ground shakes'}${
      cracked.length > 0 ? `, and ${countOf(cracked.length, 'building')} crack` : ''
    }${cracked.length === 1 ? 's' : ''}.`,
    causes: [
      {
        fact: `The ground is restless: a strong quake comes ${describeRate(facts.quakesPerYear * 0.39)}.`,
      },
    ],
  });
  for (const structure of cracked) {
    const text = `The quake cracks ${structureName(structure)}.`;
    breakStructure(context, structure, [{ event }], text, 0);
  }
}

function runImpacts(context: ColonyContext): void {
  const { state, facts } = context;
  const random = luck(context, 'impact');
  if (isSpared(context) || !random.chance(chanceWithin(facts.impactsPerYear, STEP_DAYS))) return;
  const targets = state.structures.filter((structure) => structure.status === 'working');
  if (targets.length === 0) return;
  const target = random.pick(targets);
  const event = ruinStructure(
    context,
    target,
    [{ fact: 'The air is too thin to burn up small meteoroids.' }],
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

/**
 * A water main freezes and bursts.
 *
 * The pipe from the plant to the tanks runs outside, under a bank of soil, where the ground
 * is below freezing on most worlds. Moving water does not freeze: a pipe freezes when the pump
 * stops or when the trace heating goes cold with the rest of life support. Water swells by
 * about 9% as it turns to ice, and no pipe holds against that, so the burst comes with the thaw.
 * The rate and the losses are invented; the cause is not.
 */
function runFrozenMains(context: ColonyContext): void {
  const { state, facts } = context;
  // A floating settlement keeps its water inside, a few meters from the tanks.
  if (facts.site.kind === 'floating' || isSpared(context)) return;
  const outside = outsideKelvin(context);
  const cold = clamp((FREEZING_KELVIN - outside) / 40, 0, 1.5);
  if (cold <= 0) return;
  const plants = standing(state, 'water-plant');
  if (plants.length === 0 || state.stocks.water <= 0) return;
  const working = structuresOf(state, 'water-plant').length;
  const stopped = 1 - working / plants.length;
  // Power from the step before: the heating is the first thing a cut takes, and the pipe
  // takes days to freeze through.
  const unheated = clamp(1 - state.power.lifeSupport / 0.9, 0, 1);
  const idle = Math.max(unheated, 0.65 * stopped);
  if (idle < 0.05) return;
  const pipe = plants.find((plant) => plant.status === 'working') ?? plants[0]!;
  const worn = 0.6 + 0.8 * (1 - pipe.condition);
  const buried = state.log.some((event) => event.text === MAIN_BURIED);
  const rate =
    BURSTS_AT_FORTY * cold * idle * worn * safetyFromKnowledge(state) * (buried ? BURIED_SHARE : 1);
  const random = luck(context, 'frozen-main');
  if (!random.chance(chanceWithin(rate, STEP_DAYS))) return;

  const lost = Math.min(state.stocks.water, state.stocks.water * random.between(0.15, 0.5));
  if (lost > 0) move(state, 'water lost through a burst main', { water: -lost });
  const causes: EventCause[] = [];
  if (unheated > 0.05) causes.push(...powerCauses(state));
  if (stopped > 0 && pipe.brokenBy !== null) causes.push({ event: pipe.brokenBy });
  if (state.environment.winter !== null) causes.push({ event: state.environment.winter });
  const degrees = Math.round(FREEZING_KELVIN - outside);
  causes.push({
    fact:
      unheated > 0.65 * stopped
        ? `It is ${degrees} K below freezing outside, and there was not enough power to keep the pipe warm.`
        : `It is ${degrees} K below freezing outside, and no water moved through the pipe.`,
  });
  const event = breakStructure(
    context,
    pipe,
    causes,
    `The main from ${structureName(pipe)} freezes and bursts. ${Math.round(lost)} kg of water drains into the ground.`,
    2,
  );
  considerBurying(context, event);
}

/** The pipe is dug in below the frost after the second burst, if there are parts for it. */
function considerBurying(context: ColonyContext, event: number): void {
  const { state } = context;
  const bursts = state.log.filter((entry) => entry.text.includes('freezes and bursts')).length;
  if (bursts < 2 || state.log.some((entry) => entry.text === MAIN_BURIED)) return;
  if (state.stocks.parts < BURYING_PARTS * 3) return;
  move(state, 'burying the main', { parts: -BURYING_PARTS });
  record(state, {
    kind: 'decision',
    weight: 1,
    text: MAIN_BURIED,
    causes: [{ event }, { fact: `It has burst ${bursts} times.` }],
  });
}

const FREEZING_KELVIN = 273.15;
/** Bursts per year of a pipe that stands still, cold, and new, 40 K below freezing (invented). */
const BURSTS_AT_FORTY = 0.9;
/** Share of the chance that is left once the main lies below the frost (invented). */
const BURIED_SHARE = 0.3;
/** Parts for digging in the main, in kilograms (invented). */
const BURYING_PARTS = 600;
const MAIN_BURIED = 'The council has the main dug in below the frost, and laid in a heated sleeve.';

/** True where storms carry dust. */
export function isDusty(context: ColonyContext): boolean {
  const { waterCoverage } = context.experiment.planet.parameters;
  return context.facts.site.kind === 'ground' && waterCoverage < 0.3;
}

export const environmentSystem: ColonySystem = {
  id: 'environment',
  purpose: 'Decides what the planet and its star do to the colony.',
  reads: ['clock', 'people', 'structures', 'rules', 'air', 'power', 'site', 'stocks'],
  writes: ['environment', 'structures', 'stocks', 'flows', 'people', 'society', 'log'],
  step(context) {
    driftClimate(context);
    const season = turnSeasons(context);
    runStorms(context);
    runFlares(context);
    runQuakes(context);
    runImpacts(context);
    runFrozenMains(context);

    const { environment } = context.state;
    const { hazeAbove, cloudAbove, starSine } = context.facts.site;
    const { tidallyLocked } = context.experiment.planet.parameters;
    const storm = environment.storm?.opticalDepth ?? 0;
    // Dry ground gives dust, which swallows light. Over seas and in clouds, a storm is only cloud.
    const dusty = isDusty(context);
    const haze = hazeAbove * environment.dustFactor + (dusty ? storm : 0);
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
