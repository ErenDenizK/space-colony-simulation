/** Founds a colony, runs its systems in a fixed order, and stops when its story ends. */

import { clamp, exp } from '../math.ts';
import { describeBelow } from '../planet/below.ts';
import { derivePlanet, isDug } from '../planet/physics.ts';
import { noteArrival } from './arrival.ts';
import { nitrogenFor, nitrogenNeeded, nitrogenSource } from './air.ts';
import { berthsFor, isAfloat, moor, waveMeters, windNow } from './afloat.ts';
import { landHull, noteFarRock, onWornParts } from './metal.ts';
import {
  addStructure,
  electronicsFor,
  emptyStocks,
  fate,
  living,
  materialFor,
  move,
  record,
  spokenDays,
  structuresOf,
  whileStepping,
} from './colony.ts';
import { FOOD_USE, OXYGEN_USE, STRUCTURE_TYPES } from './content.ts';
import { candidatesOf } from './candidates.ts';
import { describeLanding, packAgain, whoLands } from './founding.ts';
import { landFamilies, partyOf } from './settlers.ts';
import {
  BASE_FOOD_DAYS,
  ROOM_TO_CHOOSE,
  beginLoad,
  carryAboard,
  isBase,
  landChosen,
  tellLoad,
  waterLuckOf,
} from './loading.ts';
import { BERTH_KILOGRAMS } from './cargo.ts';
import { trueFacts } from './survey.ts';
import { afloatSystem } from './systems/afloat.ts';
import { chronicleSystem, takeSample } from './systems/chronicle.ts';
import { constructionSystem } from './systems/construction.ts';
import { councilSystem } from './systems/council.ts';
import { environmentSystem } from './systems/environment.ts';
import { farmSystem } from './systems/farm.ts';
import { healthSystem } from './systems/health.ts';
import { assignHomes } from './systems/homes.ts';
import { industrySystem, yearlyUpkeep } from './systems/industry.ts';
import { fireSystem } from './systems/fire.ts';
import { giantSystem } from './systems/giant.ts';
import { interventionSystem } from './systems/interventions.ts';
import { laborSystem } from './systems/labor.ts';
import { lifeSupportSystem } from './systems/life-support.ts';
import { buoyancy, liftSystem } from './systems/lift.ts';
import { maintenanceSystem } from './systems/maintenance.ts';
import { assessNeeds, bestGenerator, isPoorInPower, plannerSystem } from './systems/planner.ts';
import { addPerson, populationSystem } from './systems/population.ts';
import { nitrogenSystem } from './systems/nitrogen.ts';
import { powerSystem, sharePower } from './systems/power.ts';
import { noteShipDay, shipSystem } from './systems/ship.ts';
import { societySystem } from './systems/society.ts';
import { craftsSystem } from './systems/crafts.ts';
import { retreatSystem } from './systems/retreat.ts';
import { rulesSystem } from './systems/rules.ts';
import { tiesSystem } from './systems/ties.ts';
import { landedShare, supplySystem } from './systems/supply.ts';
import {
  DAYS_PER_YEAR,
  OCCUPATIONS,
  STEP_DAYS,
  type ColonyContext,
  type ColonyState,
  type ColonySystem,
  type Experiment,
  type Occupation,
  type StructureKind,
} from './types.ts';

/** The rules of this version. Raise it when old experiments no longer replay. */
export const RULES_VERSION = 20;

/** Every system, in the order in which it runs. A new system is one more line. */
export const SYSTEMS: readonly ColonySystem[] = [
  interventionSystem,
  environmentSystem,
  giantSystem,
  supplySystem,
  laborSystem,
  powerSystem,
  farmSystem,
  lifeSupportSystem,
  liftSystem,
  industrySystem,
  maintenanceSystem,
  nitrogenSystem,
  fireSystem,
  constructionSystem,
  afloatSystem,
  plannerSystem,
  healthSystem,
  populationSystem,
  shipSystem,
  tiesSystem,
  craftsSystem,
  societySystem,
  councilSystem,
  rulesSystem,
  retreatSystem,
  chronicleSystem,
];

function blankState(experiment: Experiment): ColonyState {
  const { colony, planet } = experiment;
  const even = (value: number): Record<Occupation, number> => ({
    engineer: value,
    grower: value,
    medic: value,
    builder: value,
    miner: value,
    teacher: value,
  });
  const facts = derivePlanet(planet.parameters);
  // Only what lies hidden in the ground can surprise anyone.
  const waterLuck = isDug(facts.water)
    ? colony.load
      ? waterLuckOf(experiment)
      : clamp(exp(fate(experiment, 'ground').normal(0, 0.22)), 0.65, 1.6)
    : 1;
  return {
    clock: { step: 0, day: 0 },
    environment: {
      storm: null,
      storms: [],
      quakes: [],
      flares: [],
      dustFactor: 1,
      dusty: null,
      temperatureDrift: 0,
      seasonKelvin: 0,
      lightFactor: 1,
      winter: null,
    },
    site: {
      waterTaken: 0,
      waterEffort: waterLuck,
      waterLuck,
      depositsOpened: 0,
      fields: [],
      sealed: false,
    },
    air: {
      origin: null,
      filling: 1,
      wonPerDay: 0,
      strict: null,
      noNewRooms: null,
      asked: null,
      fire: null,
    },
    farm: { blight: null, lastGreat: null, lastBlight: null, spores: null, past: [] },
    people: [],
    structures: [],
    stocks: emptyStocks(),
    flows: {},
    works: {
      staffed: 1,
      shortDays: 0,
      empty: null,
      thinning: null,
      missed: { hands: 0, power: 0 },
    },
    metal: null,
    afloat: null,
    power: { generation: 0, demand: 0, lifeSupport: 1, farming: 1, industry: 1 },
    labor: {
      capacity: even(0),
      demand: even(0),
      coverage: even(1),
      industry: 1,
      workshops: 1,
      spare: 0,
      free: even(0),
      idle: 0,
    },
    ship: null,
    projects: [],
    society: {
      morale: 0.65,
      council: {
        leader: null,
        caution: colony.caution,
        ambition: colony.ambition,
        nextVoteDay: 5 * DAYS_PER_YEAR,
      },
      caution: colony.caution,
      technology: 0.12 + 0.2 * colony.training,
      crafts: 0,
      rationing: 0,
      strike: null,
      outbreak: null,
      leaving: null,
      recentLoss: 0,
    },
    rules: [],
    ties: { friendships: [], quarrels: [], common: 0 },
    supply: {
      nextShipDay: facts.supply?.intervalDays ?? null,
      window: 1,
      unsent: [],
      last: null,
      trouble: null,
      shipsArrived: 0,
      support: 0.75,
      reactorKits: 0,
    },
    shortages: {},
    log: [],
    history: [],
    tally: { steps: 0, lifeSupport: 0, farming: 0, industry: 0 },
    counters: { person: 0, structure: 0, project: 0, plot: 0 },
    outcome: null,
  };
}

/** Kilograms of wall panels that robots have cast beyond what the town needed (invented). */
const PANELS_LEFT = 40_000;

/** A reactor in the first cargo, before it is set up. */
const FIRST_KIT_KILOGRAMS = 8_000;

/** Share of the first cargo that is spare nitrogen, where the air outside has none (invented). */
const RESERVE_ALONE = 0.07;
const RESERVE_WITH_SHIPS = 0.025;

const FIRST_TRADES: readonly Occupation[] = [
  'engineer',
  'grower',
  'builder',
  'engineer',
  'miner',
  'medic',
  'builder',
  'engineer',
  'grower',
  'teacher',
];

/** Grown-ups without ties, who came to work. */
function landCrew(context: ColonyContext): void {
  const { experiment } = context;
  const { crew, training } = experiment.colony;
  for (let i = 0; i < crew; i += 1) {
    const random = fate(experiment, 'crew', i);
    addPerson(context, {
      ageYears: random.between(23, 41),
      bornHere: false,
      occupation: FIRST_TRADES[i % FIRST_TRADES.length] ?? OCCUPATIONS[0] ?? 'engineer',
      skill: clamp(0.45 + 0.5 * training + random.normal(0, 0.12), 0.2, 1),
    });
  }
}

/** Lands the people whom the program sends when nobody else chooses. */
function landUnasked(context: ColonyContext): void {
  if (partyOf(context.experiment.colony) === 'families') landFamilies(context);
  else landCrew(context);
}

/** A year of spare parts for what stands there, and then whatever somebody has chosen. */
function openHold(context: ColonyContext, cargo: number): ReturnType<typeof carryAboard> {
  const { state } = context;
  const missing = Math.max(0, yearlyUpkeep(context).parts - state.stocks.parts);
  const parts = Math.min(cargo, missing);
  move(state, 'first cargo', { parts });
  state.load = beginLoad(state);
  return carryAboard(context, state.load, cargo - parts);
}

const holds = new WeakMap<Experiment, number>();

/**
 * What the ship can carry: what nobody lands without, for as many people as it was planned for,
 * and some room to choose. Never more than what the planet lets anybody land.
 */
export function holdKilograms(experiment: Experiment): number {
  const known = holds.get(experiment);
  if (known !== undefined) return known;
  const { colony, planet } = experiment;
  const facts = derivePlanet(planet.parameters);
  const landed = colony.cargoTonnes * 1000 * landedShare(facts);
  const people = candidatesOf(experiment)
    .slice(0, colony.crew)
    .map(({ id }) => id);
  // One that is so large that everything fits, with nothing chosen, so the rest is what is left.
  const trial: Experiment = {
    ...experiment,
    colony: { ...colony, load: { name: 'on paper', people, crates: [] } },
  };
  holds.set(trial, landed);
  const { state } = foundColony(trial);
  const rest = state.flows[LEFT_OVER]?.parts ?? 0;
  const base = landed - rest / LEFT_OVER_PARTS;
  const room = ROOM_TO_CHOOSE.kilograms + ROOM_TO_CHOOSE.perPerson * colony.crew;
  const hold = Math.min(landed, base + room);
  holds.set(experiment, hold);
  return hold;
}

/** Room that nobody asked for is filled with spare parts, and booked apart. */
const LEFT_OVER = 'the last corners of the hold';
const LEFT_OVER_PARTS = 0.92;

/** Lands the first ship: people, a base that robots have prepared, and the rest of the cargo. */
export function foundColony(experiment: Experiment): ColonyContext {
  const facts = derivePlanet(experiment.planet.parameters);
  const state = blankState(experiment);
  const context: ColonyContext = { experiment, facts, state };
  const { colony } = experiment;
  const isChosen = colony.load !== undefined;

  const partings = isChosen ? landChosen(context) : [];
  if (!isChosen) landUnasked(context);
  const crew = state.people.length;

  let cargo = isChosen
    ? holdKilograms(experiment) - crew * BERTH_KILOGRAMS
    : colony.cargoTonnes * 1000 * landedShare(facts);
  landHull(context, cargo);
  // Stores first: food, water, and air for the first years, then spares. Too many people
  // on too small a ship land with less of everything.
  const stores = {
    food: crew * FOOD_USE * (isChosen ? BASE_FOOD_DAYS : 640),
    water: crew * 130,
    oxygen: facts.breathable ? 0 : crew * OXYGEN_USE * 70,
    parts: 3_000 + crew * 110,
    electronics: 420 + crew * 26,
  };
  const heavy = Object.values(stores).reduce((sum, value) => sum + value, 0);
  const packed = Math.min(1, (cargo * 0.6) / heavy);
  for (const key of ['food', 'water', 'oxygen', 'parts', 'electronics'] as const) {
    move(state, 'first cargo', { [key]: stores[key] * packed });
    cargo -= stores[key] * packed;
  }

  // Where the world outside has no nitrogen, all of it lies in tanks on the ship.
  const source = nitrogenSource(facts);
  const alone = facts.supply === null;
  const reserve = source === 'air' ? 0 : cargo * (alone ? RESERVE_ALONE : RESERVE_WITH_SHIPS);
  cargo -= reserve;

  // Robots dug most of the material on site, so only machines count as cargo.
  const massOf = (kind: StructureKind): number => {
    const type = STRUCTURE_TYPES[kind];
    // Robots have cast the rafts out of the sea, and only their joints come by ship.
    const hull = kind === 'raft' ? 0 : materialFor(context, kind) * 0.08;
    const machines = type.parts + electronicsFor(state, kind) + hull;
    return machines + (source === 'none' ? nitrogenFor(kind) : 0);
  };
  // Whoever lands needs a door to open, however small the ship.
  const first: readonly StructureKind[] = isAfloat(context) ? ['raft', 'house'] : ['house'];
  for (const kind of first) {
    addStructure(context, kind);
    cargo = Math.max(0, cargo - massOf(kind));
  }
  if (isAfloat(context)) {
    state.afloat = { waveMeters: waveMeters(facts, windNow(context)), stormSeen: null };
    moor(state);
  }

  // A world without a good source of power gets reactors from the first cargo.
  const darkestLight = facts.site.panelLight * facts.site.seasons.winterLight;
  if (darkestLight < 60 || isPoorInPower(context)) {
    // Where nothing else will ever make power, the reactors have to carry the whole colony.
    const kilowatts = bestGenerator(context) === null ? 17 : 11;
    const wanted = clamp(Math.round((crew * kilowatts) / 150), 1, 12);
    const kits = Math.min(wanted, Math.floor((cargo * 0.7) / FIRST_KIT_KILOGRAMS));
    state.supply.reactorKits = kits;
    cargo -= kits * FIRST_KIT_KILOGRAMS;
  }
  for (let guard = 0; guard < 400; guard += 1) {
    // Two years of spare parts matter more than one more building.
    const years = isChosen ? 1 : 2;
    const spares = Math.max(0, yearlyUpkeep(context).parts * years - state.stocks.parts);
    const room = cargo - spares / 0.55;
    const need = assessNeeds(context).find(
      ({ kind, have }) =>
        massOf(kind) <= room && berthsFor(context, kind) > 0 && (!isChosen || isBase(kind, have)),
    );
    if (!need) break;
    if (need.kind === 'reactor') state.supply.reactorKits -= 1;
    cargo -= massOf(need.kind);
    addStructure(context, need.kind);
    moor(state);
  }
  const pier = isChosen ? openHold(context, cargo) : null;
  if (pier) cargo = pier.room;
  // Now that it is known what there is, homes go to the middle, and what needs wind to the rim.
  for (const structure of state.structures) structure.raft = null;
  moor(state);
  const filled = nitrogenNeeded(state);
  if (source === 'none') move(state, 'first cargo', { nitrogen: filled });
  else move(state, 'nitrogen won', { nitrogen: filled * 1.25 });
  if (reserve > 0) move(state, 'first cargo', { nitrogen: reserve });
  if (cargo > 0 && isChosen)
    move(state, LEFT_OVER, {
      parts: cargo * LEFT_OVER_PARTS,
      electronics: cargo * (1 - LEFT_OVER_PARTS),
    });
  else if (cargo > 0) {
    move(state, 'first cargo', {
      parts: cargo * 0.55,
      electronics: cargo * 0.05,
      material: cargo * 0.4,
    });
  }
  const isGradual = experiment.founding === 'gradual';
  // On the ground and at sea, robots have worked ahead. In the air, they have drawn carbon out of
  // the clouds for the walls, but nothing is left over.
  if (facts.site.kind === 'floating') hangBalloons(context);
  else if (!isGradual) move(state, 'material won', { material: PANELS_LEFT });
  if (isGradual) packAgain(context, facts.site.kind === 'floating' ? 0 : PANELS_LEFT);

  assignHomes(context);
  const below = describeBelow(facts);
  const landing = isGradual
    ? describeLanding(context)
    : {
        text: isAfloat(context)
          ? `${whoLands(context, `step onto the first raft of ${colony.name}`)}.`
          : `${whoLands(context, `land and open the doors of ${colony.name}`)}.`,
        causes: [
          {
            fact: isAfloat(context)
              ? 'Robots had been casting rafts out of the sea for ten years.'
              : 'Robots had prepared the place for two years.',
          },
        ],
      };
  record(state, {
    kind: 'landing',
    weight: 3,
    text: landing.text,
    causes: [
      ...landing.causes,
      ...(below ? [{ fact: `${below} A short well finds plenty of heat for power.` }] : []),
      ...(packed < 0.95
        ? [
            {
              fact: `The ship was small for so many people. Its stores last ${spokenDays(640 * packed)}.`,
            },
          ]
        : []),
    ],
    structures: state.structures.map((structure) => structure.id),
    people: state.people.map((person) => person.id),
  });
  // Whoever stands there finds out what a survey from above could not see.
  if (isChosen) context.facts = trueFacts(experiment, facts);
  if (pier) tellLoad(context, facts, partings, pier.stayed);
  noteArrival(context);
  noteFarRock(context);
  if (isGradual) beginFirstDay(context);
  return context;
}

/** The first evening of a gradual founding: people share out the work and decide what to build. */
function beginFirstDay(context: ColonyContext): void {
  const { state } = context;
  laborSystem.step(context);
  state.power = sharePower(context);
  noteShipDay(state);
  takeSample(context);
  plannerSystem.step(context);
}

/** Hangs enough balloons for everything on board, down to the last crate. */
function hangBalloons(context: ColonyContext): void {
  const { state } = context;
  const type = STRUCTURE_TYPES['lifting-envelope'];
  const balloons = (): number => structuresOf(state, 'lifting-envelope').length;
  while (
    // Even with one balloon torn, the platform must hold.
    (buoyancy(context) * (balloons() - 1)) / Math.max(1, balloons()) < 1.02 &&
    state.stocks.parts > type.parts &&
    state.stocks.electronics > electronicsFor(state, 'lifting-envelope')
  ) {
    move(state, 'building', {
      parts: -type.parts,
      electronics: -electronicsFor(state, 'lifting-envelope'),
    });
    addStructure(context, 'lifting-envelope');
  }
}

/** Advances the colony by one step. Does nothing once its story is over. */
export function stepColony(context: ColonyContext): void {
  const { state, experiment } = context;
  if (state.outcome) return;
  state.clock.step += 1;
  state.clock.day += STEP_DAYS;
  whileStepping(state, () => {
    for (const system of SYSTEMS) {
      system.step(context);
      if (state.outcome) return;
    }
  });
  if (state.outcome) return;
  if (state.clock.day >= experiment.years * DAYS_PER_YEAR) finishAlive(context);
}

function finishAlive(context: ColonyContext): void {
  const { state, experiment } = context;
  const people = living(state).length;
  const worn = onWornParts(state);
  const metal = worn.length > 0 ? ' The only metal they still get comes out of worn parts.' : '';
  const event = record(state, {
    kind: 'end',
    weight: 3,
    text: `After ${experiment.years} years, ${people} people live in ${experiment.colony.name}.${metal}`,
    causes: [{ fact: 'The experiment ends here. The colony goes on.' }, ...worn],
  });
  state.outcome = { kind: 'alive', day: state.clock.day, event };
}

/** Runs an experiment from the landing to its end. */
export function runColony(experiment: Experiment): ColonyContext {
  return runColonyUntil(experiment, Infinity);
}

/** Runs an experiment from the landing to the last step that does not go past a day. */
export function runColonyUntil(experiment: Experiment, day: number): ColonyContext {
  return livingUntil(foundColony(experiment), day);
}

/**
 * Lets a colony live on to the last step that does not go past a day, or to its end. A day that
 * lies behind it changes nothing. The context itself moves on, and nothing is copied.
 */
export function livingUntil(context: ColonyContext, day: number): ColonyContext {
  while (!context.state.outcome && context.state.clock.day + STEP_DAYS <= day) stepColony(context);
  return context;
}

/**
 * Lives on from a copy of a moment to the end. The new experiment has to share the past of the
 * old one, so it may differ only in interventions after that moment.
 */
export function continueColony(from: ColonyContext, experiment: Experiment): ColonyContext {
  const context = { experiment, facts: from.facts, state: structuredClone(from.state) };
  while (!context.state.outcome) stepColony(context);
  return context;
}
