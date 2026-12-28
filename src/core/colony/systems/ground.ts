/**
 * The land strikes: a slope comes down after rain or a quake, water takes the low ground, and dust
 * or snow fills the yards behind the wind.
 *
 * It takes the weather and the quakes that `environment.ts` has already brought and asks what they do
 * at this place. One blow hits whatever stands side by side, and cuts whatever hangs on one line.
 * That is what sets it apart from a pump that fails. All chances are invented. What decides between
 * two places, though, is the land and nothing else.
 */

import {
  CELL,
  HUB,
  metersBetween,
  pathDown,
  RUNS_OUT,
  SIDE,
  streamDepth,
  type Land,
} from '../../land/around.ts';
import { stormReach } from '../../land/storm-reach.ts';
import { clamp, exp, log as naturalLog, smoothstep } from '../../math.ts';
import { showerClimate, type ShowerClimate } from '../../planet/showers.ts';
import type { PlanetFacts } from '../../planet/physics.ts';
import {
  countOf,
  currentHome,
  eventsOf,
  isSpared,
  living,
  luck,
  record,
  recordDeaths,
  spokenDays,
  structureName,
} from '../colony.ts';
import { dangerAt, landOf, levelingShare, whereIs, witnesses } from '../ground.ts';
import { cutLine, ruinStructure } from '../trouble.ts';
import {
  DAYS_PER_YEAR,
  STEP_DAYS,
  type ColonyContext,
  type ColonyState,
  type ColonySystem,
  type EventCause,
  type LandBlow,
  type LandState,
  type Person,
  type Structure,
  type StructureKind,
} from '../types.ts';

/** Slides in one step on a whole map of slopes that are all as ready as can be, soaked to the brim. */
const SLIDES_WHEN_SOAKED = 0.0035;
/** The same for the violent shaking of a quake, and for walls that frost and sun pry apart. */
const SLIDES_WHEN_SHAKEN = 0.006;
const SLIDES_ALWAYS = 0.000012;
/** How much readier a slope is above a step that people have cut into it. */
const CUT = 1.4;
/** Share of the people in a buried house who are not dug out in time. */
const NOT_DUG_OUT = { earth: 0.3, blocks: 0.4 };
/** Share of the people in a house who drown for each meter of water. */
const DROWN_PER_METER = 0.03;

/** What no longer arrives when its pipe or cable is gone. */
const ON_A_LINE: ReadonlySet<StructureKind> = new Set([
  'wind-turbine',
  'solar-field',
  'heat-well',
  'reactor',
  'high-kite',
  'water-plant',
  'oxygen-plant',
  'foundry',
]);

const climates = new WeakMap<PlanetFacts, ShowerClimate | null>();
function showersOf(facts: PlanetFacts, land: Land): ShowerClimate | null {
  let climate = climates.get(facts);
  if (climate === undefined) {
    const { liquid } = land.footing;
    climate = liquid ? showerClimate(facts, liquid) : null;
    climates.set(facts, climate);
  }
  return climate;
}

/** The hardest of so many tries is this much harder than an ordinary one (Gumbel). */
function hardest(tries: number, chance: number): number {
  return (
    1 +
    0.35 * (naturalLog(Math.max(tries, 1)) - naturalLog(-naturalLog(clamp(chance, 1e-6, 1 - 1e-6))))
  );
}

const standsAt = (state: ColonyState): Map<number, Structure[]> => {
  const at = new Map<number, Structure[]>();
  for (const structure of state.structures) {
    if (structure.ground === null || structure.status === 'ruined') continue;
    const here = at.get(structure.ground);
    if (here) here.push(structure);
    else at.set(structure.ground, [structure]);
  }
  return at;
};

/** "House 3, House 4, and 2 other buildings". */
function nameAll(structures: readonly Structure[]): string {
  const names = structures.slice(0, structures.length > 3 ? 2 : 3).map((one) => structureName(one));
  const left = structures.length - names.length;
  if (left > 0) names.push(countOf(left, 'other building'));
  if (names.length < 2) return names.join('');
  if (names.length === 2) return names.join(' and ');
  return `${names.slice(0, -1).join(', ')}, and ${names.at(-1)!}`;
}

/** Why these buildings stood where the blow came: who decided it, and what was known then. */
function whyThere(state: ColonyState, hit: readonly Structure[], blow: LandBlow): EventCause[] {
  const causes: EventCause[] = [];
  const last = hit.findLast(({ decision }) => decision !== null);
  if (last && last.decision !== null) causes.push({ event: last.decision });
  const lesson = state.land!.lessons.findLast((one) => one.blow === blow);
  if (!lesson) return causes;
  if (lesson.forgotten !== null) causes.push({ event: lesson.forgotten });
  else causes.push({ event: lesson.line ?? lesson.event });
  return causes;
}

/** Those who were at home in a building that is hit. */
function atHome(state: ColonyState, hit: readonly Structure[]): Person[] {
  const homes = new Set(hit.filter(({ kind }) => kind === 'house').map(({ id }) => id));
  return homes.size === 0
    ? []
    : living(state).filter((person) => homes.has(currentHome(person) ?? -1));
}

/** What a blow teaches, and the line that the council draws after the first one that does harm. */
function learn(
  context: ColonyContext,
  blow: LandBlow,
  event: number,
  hit: number,
  dead: number,
): void {
  const { state } = context;
  const land = state.land!;
  const weight = clamp(0.25 + 0.2 * hit + 0.15 * dead, 0, 1);
  const last = land.lessons.findLast((one) => one.blow === blow);
  let line = last && last.forgotten === null ? last.line : null;
  if (weight >= 0.45 && line === null) {
    line = record(state, {
      kind: 'rule',
      weight: 1,
      text: {
        slide: 'The council draws a line on the map. Nobody builds under that slope any more.',
        flood: 'The council draws a line on the map. Nobody builds below it any more.',
        drift: 'The council draws a line on the map. Nobody builds in the lee any more.',
      }[blow],
      causes: [{ event }],
    });
  }
  // A small blow after a great one does not make people forget the great one.
  const kept =
    last && last.forgotten === null ? last.weight * (0.4 + 0.6 * witnesses(state, last.day)) : 0;
  land.lessons.push({
    blow,
    event,
    day: state.clock.day,
    weight: Math.max(weight, kept),
    line,
    forgotten: null,
  });
}

/** Says when hardly anybody is left who saw why a line was drawn. */
function forget({ state }: ColonyContext): void {
  for (const blow of ['slide', 'flood'] as const) {
    const lesson = state.land!.lessons.findLast((one) => one.blow === blow);
    if (!lesson || lesson.line === null || lesson.forgotten !== null) continue;
    if (state.clock.day - lesson.day < 15 * DAYS_PER_YEAR || witnesses(state, lesson.day) > 0.2)
      continue;
    const years = Math.round((state.clock.day - lesson.day) / DAYS_PER_YEAR);
    lesson.forgotten = record(state, {
      kind: 'rule',
      weight: 1,
      text:
        blow === 'slide'
          ? `Hardly anybody is left who saw the slope come down ${years} years ago. The line on the map is only a line now.`
          : `Hardly anybody is left who saw the water come ${years} years ago. The line on the map is only a line now.`,
      causes: [{ event: lesson.line }],
    });
  }
}

/** Strikes what stands on some cells, and says so in one line of the log. */
function bury(
  context: ColonyContext,
  land: Land,
  cells: ReadonlySet<number>,
  why: 'rain' | 'quake' | 'wear',
  source: number,
  causes: EventCause[],
): void {
  const { state } = context;
  const blocks = land.crumbles[source]! > Math.max(land.soaked[source]!, land.shaken[source]!);
  const hit: Structure[] = [];
  const at = standsAt(state);
  for (const [cell, here] of at) if (cells.has(cell)) hit.push(...here);
  const cut = state.structures.filter((structure) => {
    if (structure.status !== 'working' || structure.ground === null) return false;
    if (!ON_A_LINE.has(structure.kind) || cells.has(structure.ground)) return false;
    for (let cell = land.way[structure.ground]!; cell >= 0 && cell !== HUB; cell = land.way[cell]!)
      if (cells.has(cell)) return true;
    return false;
  });
  // Slopes come down all the time on a wet world. Nobody writes it down unless it is near.
  const near = [...at.keys()].some((cell) => metersBetween(cell, source) < 250);
  if (hit.length + cut.length === 0 && !near) return;
  const steps = state.structures.filter(
    ({ ground, status }) =>
      ground !== null && status !== 'ruined' && land.slope[ground]! > 0.2 && cells.has(ground),
  ).length;
  const people = atHome(state, hit);
  const caught = people.filter((person) =>
    luck(context, 'buried', person.id).chance(blocks ? NOT_DUG_OUT.blocks : NOT_DUG_OUT.earth),
  );
  const what = blocks ? 'Rock breaks out of the wall' : 'The slope comes down';
  const when = { rain: ' after the rain', quake: ' as the ground shakes', wear: '' }[why];
  const does = [
    ...(hit.length > 0 ? [`It buries ${nameAll(hit)}.`] : []),
    ...(cut.length > 0
      ? [`${hit.length > 0 ? 'It also tears' : 'It tears'} the line to ${nameAll(cut)}.`]
      : []),
  ].join(' ');
  const event = record(state, {
    kind: 'slide',
    weight: hit.length + cut.length === 0 ? 0 : hit.length > 1 || caught.length > 0 ? 2 : 1,
    text: `${what}${when}, ${whereIs(source)}. ${does || 'Nothing stood there.'}`,
    causes: [
      ...causes,
      ...(hit.length > 0 ? whyThere(state, hit, 'slide') : []),
      ...(steps > 1
        ? [
            {
              fact: `People had cut ${countOf(steps, 'step')} into that slope for their buildings.`,
            },
          ]
        : []),
      {
        fact: blocks
          ? 'Heat and frost open the cracks in a wall a little more every year.'
          : `The slope there rises ${Math.round(100 * land.slope[source]!)} meters in a hundred, with ${land.loose[source]!.toFixed(0)} meters of loose ground on the rock.`,
      },
    ],
    structures: [...hit, ...cut].map(({ id }) => id),
  });
  for (const structure of hit) {
    const strong = luck(context, 'under-earth', structure.id).chance(0.75);
    if (strong)
      ruinStructure(
        context,
        structure,
        'buried',
        [{ event }],
        `${structureName(structure)} lies under the ${blocks ? 'rock' : 'earth'}.`,
        'abandoned',
        0,
      );
    else if (structure.status === 'working')
      cutLine(context, structure, [{ event }], `${structureName(structure)} is half buried.`);
  }
  for (const structure of cut)
    cutLine(context, structure, [{ event }], `The line to ${structureName(structure)} is gone.`);
  if (caught.length > 0)
    recordDeaths(
      context,
      caught,
      'burial',
      [{ event }],
      blocks ? 'when the rock comes down' : 'when the slope comes down',
    );
  learn(context, 'slide', event, hit.length + 0.5 * cut.length, caught.length);
}

/** Whether a slope comes down in this step, where, and how much of it. */
function slide(
  context: ColonyContext,
  land: Land,
  why: 'rain' | 'quake' | 'wear',
  strength: number,
  causes: EventCause[],
): void {
  const { state } = context;
  const ready = { rain: land.soaked, quake: land.shaken, wear: land.crumbles }[why];
  const rate = { rain: SLIDES_WHEN_SOAKED, quake: SLIDES_WHEN_SHAKEN, wear: SLIDES_ALWAYS }[why];
  // A step cut into its foot takes a slope what it leans on.
  const cuts = new Float32Array(SIDE * SIDE);
  for (const { ground, status } of state.structures) {
    if (ground === null || status === 'ruined' || land.slope[ground]! < 0.15) continue;
    const near = Math.floor(ground / SIDE);
    for (let dz = -3; dz <= 3; dz += 1)
      for (let dx = -3; dx <= 3; dx += 1) {
        const other = ground + dz * SIDE + dx;
        if (Math.floor((ground + dx) / SIDE) !== near || other < 0 || other >= cuts.length)
          continue;
        if (land.height[other]! >= land.height[ground]!)
          cuts[other]! += levelingShare(land, ground);
      }
  }
  let sum = 0;
  const weightOf = (cell: number): number =>
    (ready[cell]! + (why === 'quake' ? 0.5 * land.crumbles[cell]! : 0)) *
    (1 + CUT * Math.min(cuts[cell]!, 3));
  for (let cell = 0; cell < cuts.length; cell += 1) sum += weightOf(cell);
  const random = luck(context, 'slide', why);
  if (!random.chance(1 - exp(-rate * strength * sum))) return;
  let at = random.uniform() * sum;
  let source = 0;
  for (; source < cuts.length - 1; source += 1) {
    at -= weightOf(source);
    if (at <= 0) break;
  }
  // Most slides are small. A rare one takes the whole side of a hill.
  const wide = random.logBetween(0.8, 4.2);
  const rest =
    land.crumbles[source]! > Math.max(land.soaked[source]!, land.shaken[source]!)
      ? RUNS_OUT.blocks
      : RUNS_OUT.earth;
  const cells = new Set<number>();
  const reach = Math.ceil(wide);
  for (let dz = -reach; dz <= reach; dz += 1)
    for (let dx = -reach; dx <= reach; dx += 1) {
      if (dx * dx + dz * dz > wide * wide) continue;
      const x = (source % SIDE) + dx;
      const z = Math.floor(source / SIDE) + dz;
      if (x < 0 || z < 0 || x >= SIDE || z >= SIDE) continue;
      const cell = z * SIDE + x;
      if (cell !== source && weightOf(cell) < 0.15) continue;
      for (const passed of pathDown(land, cell, rest)) cells.add(passed);
    }
  bury(context, land, cells, why, source, causes);
}

/** Water where people live, from the sky by way of a stream, or from the sea. */
function flood(
  context: ColonyContext,
  land: Land,
  from: 'stream' | 'sea',
  depthAt: (cell: number) => number,
  storm: number,
): void {
  const { state } = context;
  const wet = state.structures.filter(
    ({ ground, status }) => ground !== null && status !== 'ruined' && depthAt(ground) > 0.25,
  );
  if (wet.length === 0) return;
  const deepest = Math.max(...wet.map(({ ground }) => depthAt(ground!)));
  const known = state.land!.lessons.findLast((one) => one.blow === 'flood');
  const again = known !== undefined && state.clock.day - known.day < 120;
  // The same water a few weeks later is no news. What it reaches is broken already.
  if (again && wet.every(({ status }) => status === 'broken')) return;
  const caught = atHome(state, wet).filter((person) =>
    luck(context, 'flooded', person.id).chance(
      DROWN_PER_METER *
        depthAt(state.structures[currentHome(person)!]!.ground!) *
        (known ? 0.4 : 1),
    ),
  );
  const floods = eventsOf(state, 'flood');
  const event = record(state, {
    kind: 'flood',
    weight: caught.length > 0 || wet.length > 2 ? 2 : again ? 0 : 1,
    text: `${from === 'sea' ? 'The sea comes over the beach' : 'The stream comes over its banks'} and stands ${deepest < 1 ? 'knee-deep' : deepest < 2 ? 'chest-deep' : `${Math.round(deepest)} meters deep`} in ${nameAll(wet)}.`,
    causes: [
      { event: storm },
      ...whyThere(state, wet, 'flood'),
      {
        fact:
          from === 'sea'
            ? `They stand ${Math.max(0, Math.min(...wet.map(({ ground }) => land.aboveSea[ground!]!))).toFixed(1)} meters above high water.`
            : `Rain from ${Math.round(land.stream[wet[0]!.ground!]! / 1e4)} hectares runs past them.`,
      },
    ],
    structures: wet.map(({ id }) => id),
  });
  for (const structure of wet) {
    const { brokenBy } = structure;
    // Whoever has shoveled the mud out twice goes somewhere else.
    const before = floods.filter(
      ({ day, structures }) =>
        state.clock.day - day < 12 * DAYS_PER_YEAR && structures.includes(structure.id),
    ).length;
    const depth = depthAt(structure.ground!);
    const lost =
      before >= 2 ||
      luck(context, 'washed-away', structure.id).chance(0.35 * smoothstep(0.8, 2.6, depth));
    if (lost)
      ruinStructure(
        context,
        structure,
        'buried',
        [{ event }, ...(brokenBy !== null && before >= 2 ? [{ event: brokenBy }] : [])],
        before >= 2
          ? `${structureName(structure)} stays in the mud. Nobody builds it up there again.`
          : `The water carries ${structureName(structure)} away.`,
        'abandoned',
        0,
      );
    else if (structure.status === 'working')
      cutLine(context, structure, [{ event }], `${structureName(structure)} stands in the water.`);
  }
  if (caught.length > 0) recordDeaths(context, caught, 'drowning', [{ event }], 'in the flood');
  learn(context, 'flood', event, wet.length, caught.length);
}

/**
 * Depth of what an ordinary storm carries into a calm yard in ten days, in meters. Sand creeps along
 * the ground and fills a yard by a hand's width, and snow comes by the knee (estimates).
 */
const DRIFT_METERS = { sand: 0.15, snow: 0.4 };
/** Person-days that it takes to clear a yard of one meter of it. */
const CLEARING = 9;

function drift(context: ColonyContext, land: Land, state: LandState, storm: number): void {
  const { footing } = land;
  const { strength } = context.state.environment.storm!;
  const sand =
    DRIFT_METERS.sand *
    footing.loose *
    (1 - footing.wet) *
    (1 - footing.frozen) *
    (1 - footing.snow);
  const snow = DRIFT_METERS.snow * footing.snow * (1 - footing.crusted);
  const depth = clamp(footing.windReach, 0, 1.2) * (sand + snow) * clamp(strength ?? 1, 0.4, 2.8);
  if (depth < 0.01) return;
  const buried: Structure[] = [];
  let sum = 0;
  for (const structure of context.state.structures) {
    if (structure.ground === null || structure.status === 'ruined') continue;
    // Wind that slows down drops what it carries. On open ground, it takes it along.
    const here = depth * (0.12 + 1.6 * smoothstep(0.95, 0.4, land.windiness[structure.ground]!));
    sum += here * CLEARING;
    const lies = state.drifts / (CLEARING * Math.max(10, context.state.structures.length));
    const rate = 0.14 * smoothstep(0.35, 1.5, here + lies);
    if (
      structure.status === 'working' &&
      rate > 0 &&
      luck(context, 'snowed-in', structure.id).chance(rate)
    )
      buried.push(structure);
  }
  state.drifts += sum;
  if (buried.length === 0) return;
  const what = snow > sand ? 'snow' : 'dust';
  // The same storm goes on for weeks. One line about it is enough.
  const { startDay } = context.state.environment.storm!;
  const last = state.lessons.findLast((one) => one.blow === 'drift');
  const isNews = !last || last.day < startDay;
  const event = record(context.state, {
    kind: 'drift',
    weight: !isNews ? 0 : buried.length > 4 ? 2 : 1,
    text: `The storm fills the yards with ${what}. ${nameAll(buried)} cannot be reached until somebody digs.`,
    causes: [
      { event: storm },
      ...whyThere(context.state, buried, 'drift'),
      {
        fact: `Behind the land that shelters them, the wind slows down and drops its ${what}.`,
      },
    ],
    structures: buried.map(({ id }) => id),
  });
  for (const structure of buried) {
    cutLine(context, structure, [{ event }], `${structureName(structure)} lies under the ${what}.`);
    // Nothing is broken. It takes shovels and no spare parts.
    structure.repair = 0.01;
  }
  learn(context, 'drift', event, 0.4 * buried.length, 0);
}

/** Gusts that tear at what stands in the open, on the first day of a storm. */
function gusts(context: ColonyContext, land: Land): void {
  const { state } = context;
  const { force, event } = state.environment.storm!;
  const torn = state.structures.filter((structure) => {
    if (structure.status !== 'working' || structure.ground === null) return false;
    const windy = land.windiness[structure.ground]!;
    const push = force * windy * windy;
    return (
      push > 0.6 && luck(context, 'torn', structure.id).chance(clamp(0.05 * (push - 0.6), 0, 0.15))
    );
  });
  for (const structure of torn)
    cutLine(
      context,
      structure,
      [
        { event },
        ...(land.windiness[structure.ground!]! > 1.05
          ? [{ fact: 'It stands high and open, and nothing breaks the wind there.' }]
          : []),
      ],
      `The storm tears at ${structureName(structure)}.`,
      torn.length > 2 ? 1 : 0,
    );
}

export const groundSystem: ColonySystem = {
  id: 'ground',
  purpose: 'Lets the land around the town answer to rain, quakes, and wind.',
  reads: ['clock', 'environment', 'structures', 'people', 'rules', 'air'],
  writes: ['land', 'structures', 'stocks', 'flows', 'people', 'society', 'log'],
  step(context) {
    const { state, facts } = context;
    const land = landOf(context);
    if (!land || !state.land) return;
    const spared = isSpared(context);
    const { storm, quakes } = state.environment;
    const climate = showersOf(facts, land);
    const strength = storm?.strength ?? 1;
    state.land.soak *= 0.5;
    if (storm && !spared) {
      if (storm.startDay === state.clock.day) gusts(context, land);
      if (storm.startDay < state.clock.day || storm.endDay > state.clock.day) {
        drift(context, land, state.land, storm.event);
        if (climate) {
          const showers = (STEP_DAYS * 24) / climate.apart;
          const worst = hardest(showers, luck(context, 'cloudburst').uniform());
          const usual = climate.millimeters * hardest(showers, 0.5);
          state.land.soak += climate.millimeters * strength * worst;
          // What the usual rain can loosen has come down long ago.
          const soaked = smoothstep(1.2, 4, state.land.soak / usual);
          const days = Math.max(STEP_DAYS, state.clock.day - storm.startDay);
          if (soaked > 0)
            slide(context, land, 'rain', soaked, [
              { event: storm.event },
              { fact: `It had rained for ${spokenDays(days)}.` },
            ]);
          const { gravity } = land;
          const now = (climate.millimeters * strength * worst) / climate.hours;
          const often = (1.6 * climate.millimeters * hardest(showers, 0.5)) / climate.hours;
          flood(
            context,
            land,
            'stream',
            (cell) => {
              const area = land.stream[cell]!;
              if (area === 0) return 0;
              const rise =
                2.2 * (streamDepth(area, now, gravity) - streamDepth(area, often, gravity));
              return rise - land.aboveStream[cell]!;
            },
            storm.event,
          );
        }
        if (land.seaReach > 0.5) {
          const luckOfTide = hardest(1, luck(context, 'surge').uniform());
          const ice = land.seaReach;
          const reach =
            Math.min(
              stormReach(land.footing.liquid === 'methane' ? 'methane' : 'water', facts, strength),
              1.6 * ice,
            ) * clamp(0.45 + 0.3 * luckOfTide, 0.4, 1.7);
          flood(
            context,
            land,
            'sea',
            (cell) => {
              const inland = Math.max(0, land.toWater[cell]! - CELL) * 0.006;
              return land.aboveSea[cell]! > 1e3 ? 0 : reach - inland - land.aboveSea[cell]!;
            },
            storm.event,
          );
        }
      }
    }
    const quake = quakes.at(-1);
    if (quake && quake.day === state.clock.day && !spared)
      slide(context, land, 'quake', smoothstep(0.6, 4, quake.strength ?? 1) * 3, [
        { event: quake.event },
      ]);
    if (!spared) slide(context, land, 'wear', 1, []);
    if (state.clock.step % 36 === 0) forget(context);
  },
};

/** Whether a place is dangerous enough that a report should name it. */
export const isExposed = (land: Land, cell: number): boolean =>
  dangerAt(land, cell, 'slide') > 0.35 || dangerAt(land, cell, 'flood') > 0.35;
