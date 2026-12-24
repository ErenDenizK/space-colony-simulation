/** Weather, flares, quakes, impacts, and the slow changes of the climate. */

import { chanceWithin } from '../../random.ts';
import { clamp, exp, log } from '../../math.ts';
import { lightThrough } from '../../planet/physics.ts';
import { currentHome, living, luck, record, recordDeaths, structureName } from '../colony.ts';
import { breakStructure, ruinStructure } from '../trouble.ts';
import { DAYS_PER_YEAR, STEP_DAYS, type ColonyContext, type ColonySystem } from '../types.ts';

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
    0.012 * facts.surfaceKelvin * Math.sqrt(2 * heatPull) * random.normal();

  const dusty = context.experiment.planet.parameters.hazeOpticalDepth > 0.3 && facts.star !== null;
  if (dusty && before < 1.7 && after >= 1.7) {
    record(state, {
      kind: 'climate',
      weight: 1,
      text: 'The air has grown dusty. Every clear day brings less light than it used to.',
      causes: [{ fact: 'Dust on this world comes and goes over a decade or so.' }],
    });
  }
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
  if (!ordered && !random.chance(chanceWithin(rate, STEP_DAYS))) return;

  const strength = random.between(0.45, 1.5);
  const floating = facts.site.kind === 'floating';
  const days = floating ? random.logBetween(10, 40) : random.logBetween(10, 160);
  const depth = facts.stormOpticalDepth * strength;
  const heavy = strength > 1.1 || days > 90;
  const event = record(state, {
    kind: ordered ? 'intervention' : 'storm',
    weight: heavy ? 2 : days > 30 ? 1 : 0,
    text: floating
      ? 'The platform is carried into a belt of violent updrafts.'
      : heavy
        ? 'A great storm rises and hides the sky.'
        : 'A storm rises.',
    causes: [
      {
        fact: ordered
          ? 'You started this storm.'
          : `Storms come about ${describeRate(facts.stormsPerYear)} here.`,
      },
    ],
  });
  environment.storm = { event, endDay: state.clock.day + days, opticalDepth: depth };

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

export function isDue(context: ColonyContext, day: number): boolean {
  const now = context.state.clock.day;
  return day > now - STEP_DAYS && day <= now;
}

function runFlares(context: ColonyContext): void {
  const { state, facts } = context;
  if (!facts.star) return;
  const random = luck(context, 'flare');
  if (!random.chance(chanceWithin(facts.star.strongFlaresPerYear, STEP_DAYS))) return;
  const strength = exp(random.normal(0, 1.1));
  const column = (facts.site.pressureBar * 100_000) / facts.gravity / 10;
  const magnetic = clamp(context.experiment.planet.parameters.magneticField, 0, 1);
  // Walls keep out most of it, and the crew has hours of warning.
  const dose = 45 * strength * exp(-column / 30) * (1 - 0.8 * magnetic);
  const surge = strength * exp(-column / 200) * (1 - 0.5 * magnetic);
  if (dose < 8 && surge < 1.5) return;
  const event = record(state, {
    kind: 'flare',
    weight: dose > 120 || surge > 4 ? 2 : 1,
    text:
      dose > 120
        ? 'A great flare. Everyone hurries below, but not everyone is fast enough.'
        : 'The star flares. People stay under cover for days.',
    causes: [
      {
        fact: `This star throws off a strong flare ${describeRate(facts.star.strongFlaresPerYear)}.`,
      },
    ],
  });
  for (const person of living(state)) {
    const exposed = luck(context, 'flare-dose', person.id).between(0.4, 1.6);
    person.doseMilliSievert += dose * exposed;
    if (dose * exposed > 700) person.health -= (dose * exposed) / 4000;
  }
  for (const structure of state.structures) {
    if (structure.status !== 'working') continue;
    if (
      !['solar-field', 'oxygen-plant', 'electronics-works', 'battery-bank'].includes(structure.kind)
    )
      continue;
    if (luck(context, 'surge', structure.id).chance(clamp(0.02 * surge, 0, 0.35))) {
      breakStructure(
        context,
        structure,
        [{ event }],
        `The flare burns out the controls of ${structureName(structure)}.`,
      );
    }
  }
}

function runQuakes(context: ColonyContext): void {
  const { state, facts } = context;
  if (facts.site.kind === 'floating') return;
  const random = luck(context, 'quake');
  if (!random.chance(chanceWithin(facts.quakesPerYear, STEP_DAYS))) return;
  const strength = exp(random.normal(-0.6, 0.9));
  if (strength < 0.7) return;
  const event = record(state, {
    kind: 'quake',
    weight: strength > 2 ? 2 : 1,
    text: strength > 2 ? 'A violent quake shakes the settlement.' : 'The ground shakes.',
    causes: [
      {
        fact: `The ground is restless: a strong quake comes ${describeRate(facts.quakesPerYear * 0.45)}.`,
      },
    ],
  });
  for (const structure of state.structures) {
    if (structure.status !== 'working') continue;
    const weakness = (0.5 + (1 - structure.condition)) * (structure.kind === 'heat-well' ? 2 : 1);
    if (
      luck(context, 'quake-damage', structure.id).chance(clamp(0.03 * strength * weakness, 0, 0.5))
    )
      breakStructure(
        context,
        structure,
        [{ event }],
        `The quake cracks ${structureName(structure)}.`,
      );
  }
}

function runImpacts(context: ColonyContext): void {
  const { state, facts } = context;
  const random = luck(context, 'impact');
  if (!random.chance(chanceWithin(facts.impactsPerYear, STEP_DAYS))) return;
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

export const environmentSystem: ColonySystem = {
  id: 'environment',
  purpose: 'Decides what the planet and its star do to the colony.',
  reads: ['clock', 'people', 'structures'],
  writes: ['environment', 'structures', 'people', 'society', 'log'],
  step(context) {
    driftClimate(context);
    runStorms(context);
    runFlares(context);
    runQuakes(context);
    runImpacts(context);

    const { environment } = context.state;
    const calm = context.facts.site.opticalDepthAbove;
    const haze = context.experiment.planet.parameters.hazeOpticalDepth;
    const now = calm + haze * (environment.dustFactor - 1) + (environment.storm?.opticalDepth ?? 0);
    environment.lightFactor = clamp(lightThrough(Math.max(0, now)) / lightThrough(calm), 0, 1.3);
  },
};
