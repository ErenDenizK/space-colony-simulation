/** Makes power and shares it out: life first, then food, then industry. */

import { clamp } from '../../math.ts';
import type { PlanetFacts } from '../../planet/physics.ts';
import { nitrogenFromAir, nitrogenKilowattHours } from '../air.ts';
import { living, outsideKelvin, shortageCause, structuresOf } from '../colony.ts';
import {
  BATTERY_KILOWATT_HOURS,
  CROP_LIGHT,
  GENERATORS,
  LIVING_KILOWATTS,
  REACTOR_KILOWATTS,
  SOLAR_AREA,
  SOLAR_EFFICIENCY,
  STRUCTURE_TYPES,
  WELL_DEPTH_KILOMETERS,
  WELL_HOTTEST_KELVIN,
  WIND_ROTOR_AREA,
  kindsWhere,
} from '../content.ts';
import { mainLoss, raysAbove } from '../burden.ts';
import { watchFuel } from '../fuel.ts';
import { heatingLeft, reactorsToHeat } from '../heat.ts';
import { shipPower } from '../home-ship.ts';
import { kitePower } from '../kites.ts';
import { pumpWork } from '../pumps.ts';
import { outageCauses, updateShortage } from '../trouble.ts';
import {
  DAYS_PER_YEAR,
  type ColonyContext,
  type ColonyState,
  type ColonySystem,
  type EventCause,
  type PowerGroup,
  type PowerState,
  type StructureKind,
} from '../types.ts';
import { isDusty } from './environment.ts';
import { INDUSTRY_KINDS, industryLoad } from './industry.ts';

/** The beginning of the line that warns how much reactor fuel is left. */
export const FUEL_LEFT = 'The reactors have about';

/**
 * Why there is too little power now. A shortage can last for years, and what turns it into
 * frost or hunger is often a later blow: the day when many generators go out at once.
 */
export function powerCauses(state: ColonyState): EventCause[] {
  const shortage = state.shortages.power;
  if (!shortage) return [];
  const running = GENERATORS.reduce((sum, kind) => sum + structuresOf(state, kind).length, 0);
  // Twelve reactors that run out of fuel in the same month are one blow, not twelve small ones.
  const gone: { id: number; day: number; kind: StructureKind }[] = [];
  for (const { kind, status, brokenBy } of state.structures) {
    const event = brokenBy === null ? undefined : state.log[brokenBy];
    if (!event || status === 'working' || !GENERATORS.includes(kind)) continue;
    if (event.day <= shortage.startedDay || state.clock.day - event.day > 300) continue;
    gone.push({ id: event.id, day: event.day, kind });
  }
  gone.sort((a, b) => a.day - b.day || a.id - b.id);
  let blow: { id: number; count: number } | null = null;
  for (let i = 0; i < gone.length; i += 1) {
    let count = 1;
    while (i + count < gone.length && gone[i + count]!.day - gone[i + count - 1]!.day <= 45) {
      count += 1;
    }
    if (!blow || count > blow.count) blow = { id: gone[i]!.id, count };
    i += count - 1;
  }
  const since = { event: shortage.event };
  return blow && blow.count >= 0.25 * (running + blow.count)
    ? [...fuelLost(state, [{ event: blow.id }]), since]
    : [...fuelLost(state), since];
}

/** Years in which a town still misses the power of a reactor that has burned its fuel (invented). */
const MISSED_YEARS = 15;
/** Days after the last one went dark in which its fuel still comes first (invented). */
const FUEL_TOLD_DAYS = 300;
/** Days before the first one went dark in which others were built in its place (invented). */
const REPLACED_BEFORE_DAYS = 550;
/** Share of the power that is needed from which on the lost fuel is the reason (invented). */
const MISSED_SHARE = 0.25;

/**
 * The last reactor that went dark for want of fuel, where those that nobody could replace gave
 * much of what is needed now. One empty reactor beside twelve solar fields is no reason.
 */
function fuelLost(state: ColonyState, later: EventCause[] = []): EventCause[] {
  const fuel = lastSpent(state);
  const [blow] = later;
  if (!fuel || !blow || !('event' in blow)) return [...(fuel ? [fuel.cause] : []), ...later];
  // A town that had power enough after its reactors went out was hit by what came next.
  const isOver = state.log[blow.event]!.day > fuel.day + FUEL_TOLD_DAYS;
  return isOver ? [...later, fuel.cause] : [fuel.cause, ...later];
}

function lastSpent(state: ColonyState): { day: number; cause: EventCause } | null {
  // Full reactors that stand in their crates are waiting for something else.
  if (state.supply.reactorKits >= 1) {
    const [cause] = shortageCause(state, 'parts');
    return cause ? { day: state.clock.day, cause } : null;
  }
  const since = state.clock.day - MISSED_YEARS * DAYS_PER_YEAR;
  // Nothing but its fuel wears a reactor out. Whatever else ends one is given another name.
  const spent = state.structures.flatMap(({ kind, status, brokenBy }) => {
    const event = kind === 'reactor' && status === 'ruined' ? state.log[brokenBy ?? -1] : undefined;
    return event?.kind === 'worn-out' && event.day >= since ? [event] : [];
  });
  if (spent.length === 0) return null;
  const last = spent.reduce((a, b) => (b.day >= a.day ? b : a));
  const first = Math.min(...spent.map(({ day }) => day));
  const replaced = structuresOf(state, 'reactor').filter(
    ({ builtDay }) => builtDay >= first - REPLACED_BEFORE_DAYS,
  );
  const missing = (spent.length - replaced.length) * REACTOR_KILOWATTS;
  return missing > MISSED_SHARE * state.power.demand
    ? { day: last.day, cause: { event: last.id } }
    : null;
}

/** Mean output of one new generator on this world, in kilowatts. */
export function generatorOutput(facts: PlanetFacts, kind: StructureKind): number {
  const site = facts.site;
  switch (kind) {
    case 'solar-field':
      return (site.panelLight * SOLAR_AREA * SOLAR_EFFICIENCY) / 1000;
    case 'reactor':
      return REACTOR_KILOWATTS;
    case 'wind-turbine': {
      // Gusts carry about 1.9 times the power of a steady wind of the same mean speed.
      const speed = Math.min(site.windMetersPerSecond, 14);
      const flow = 0.5 * site.airDensity * speed * speed * speed * 1.9;
      return Math.min((flow * WIND_ROTOR_AREA * 0.33) / 1000, 260);
    }
    case 'high-kite':
      return kitePower(facts);
    case 'heat-well': {
      if (site.kind !== 'ground') return 0;
      const warmer = clamp(
        facts.geothermalGradient * WELL_DEPTH_KILOMETERS,
        0,
        Math.max(0, WELL_HOTTEST_KELVIN - site.temperatureKelvin),
      );
      const hot = site.temperatureKelvin + warmer;
      // Half of the Carnot limit, with heat drawn in proportion to the difference.
      const efficiency = 0.5 * (1 - site.temperatureKelvin / hot);
      return Math.min(220 * (warmer / 100) * efficiency, 260);
    }
    default:
      return 0;
  }
}

/** Heating or cooling for one house in kilowatts, at a temperature outside. */
export function climateKilowatts(outside: number, airDensity: number): number {
  const difference = Math.abs(292 - outside);
  const windChill = 0.6 + 0.4 * clamp(airDensity, 0, 2);
  return 0.045 * difference * windChill;
}

/** Heating or cooling for one house now, in kilowatts. */
export function houseClimatePower(context: ColonyContext): number {
  return climateKilowatts(outsideKelvin(context), context.facts.site.airDensity);
}

/** Share of a greenhouse's light that the star supplies for free. */
export function naturalCropLight(context: ColonyContext): number {
  const { facts, state } = context;
  if (!facts.star) return 0;
  const light = facts.site.panelLight * state.environment.lightFactor;
  return clamp(((light * facts.star.plantLightQuality) / CROP_LIGHT) * 0.65, 0, 0.75);
}

/**
 * A foundry at sea draws magnesium out of the water, which takes 35 kWh for each kilogram (a
 * modeled plant of the PNNL, read in an excerpt). So it draws more power, and gives less.
 */
const FOUNDRY_AT_SEA = 3.6;

export type PowerDemand = Record<PowerGroup, number>;

/** Kinds that draw what their entry says for as long as they work. */
const STEADY = kindsWhere(({ draws, power }) => draws === 'steady' && power > 0);

export function measurePowerDemand(context: ColonyContext): PowerDemand {
  const { state, facts } = context;
  const people = living(state).length;
  const houses = structuresOf(state, 'house').length;
  const nitrogenPower =
    nitrogenFromAir(facts) > 0 ? (state.air.wonPerDay * nitrogenKilowattHours(facts)) / 24 : 0;
  const climate = houses * houseClimatePower(context);
  // Spare heat warms houses. It cannot cool them.
  const heating =
    outsideKelvin(context) < 292
      ? heatingLeft(climate, structuresOf(state, 'reactor').length)
      : climate;
  const steady: PowerDemand = { lifeSupport: 0, farming: 0, industry: 0 };
  for (const kind of STEADY) {
    const { power, powerGroup } = STRUCTURE_TYPES[kind];
    steady[powerGroup] += structuresOf(state, kind).length * power;
  }
  let { industry } = steady;
  for (const kind of INDUSTRY_KINDS) {
    const load = 0.15 + 0.85 * industryLoad(context, kind) * state.labor.industry;
    const effort = kind === 'foundry' && facts.site.kind === 'sea' ? FOUNDRY_AT_SEA : 1;
    industry += structuresOf(state, kind).length * STRUCTURE_TYPES[kind].power * load * effort;
  }
  const lamps = STRUCTURE_TYPES.greenhouse.power * (1 - 0.3 * state.society.technology);
  return {
    lifeSupport:
      people * LIVING_KILOWATTS +
      heating +
      pumpWork(context).kilowatts +
      nitrogenPower +
      steady.lifeSupport,
    farming:
      steady.farming +
      structuresOf(state, 'greenhouse').length * (6 + lamps * (1 - naturalCropLight(context))),
    industry,
  };
}

export interface PowerSupply {
  solar: number;
  steady: number;
  /** The part of the steady power that comes from reactors. */
  reactors: number;
  /** Energy that the batteries can carry into the night, in kilowatt-hours. */
  storage: number;
}

export function measurePowerSupply(context: ColonyContext): PowerSupply {
  const { state, facts } = context;
  const hands = state.labor.coverage.engineer;
  const care = 0.75 + 0.25 * hands;
  // Dust settles on panels that nobody wipes.
  const wiped = isDusty(context) && facts.site.pressureBar > 0.001 ? 0.55 + 0.45 * hands : care;
  let solar = 0;
  let steady = 0;
  let reactors = 0;
  for (const kind of GENERATORS) {
    const output = generatorOutput(facts, kind) * (1 + 0.15 * state.society.technology);
    for (const generator of structuresOf(state, kind)) {
      const { condition } = generator;
      if (kind === 'solar-field') {
        solar += output * (0.65 + 0.35 * condition) * wiped * state.environment.lightFactor;
      } else if (kind === 'heat-well') {
        // The rock around a well cools as it gives up its heat, until someone drills deeper.
        steady += output * (0.3 + 0.7 * condition) * care;
      } else {
        const made = output * (0.65 + 0.35 * condition) * care;
        steady += made;
        if (kind === 'reactor') reactors += made;
      }
    }
  }
  steady += shipPower(state);
  let storage = 0;
  for (const bank of structuresOf(state, 'battery-bank')) {
    storage += BATTERY_KILOWATT_HOURS * (0.5 + 0.5 * bank.condition);
  }
  return { solar, steady, reactors, storage };
}

/**
 * What the town needs after dark. Works that run on the sun run while it shines: nobody builds a
 * hall of batteries so that a foundry can work at night.
 */
export function nightly({ lifeSupport, farming }: PowerDemand): number {
  return lifeSupport + farming;
}

/**
 * Power that is really usable once the night has been bridged. `demand` is what has to go on in
 * the dark.
 */
export function usablePower(context: ColonyContext, supply: PowerSupply, demand: number): number {
  const { dayHours, nightHours } = context.facts.site;
  if (nightHours <= 0 || supply.solar <= 0) return supply.solar + supply.steady;
  const nightShare = nightHours / dayHours;
  const missingAtNight = Math.max(0, demand - supply.steady);
  const needed = missingAtNight * nightHours;
  const bridged = needed > 0 ? clamp(supply.storage / needed, 0, 1) : 1;
  return supply.steady + supply.solar * (1 - nightShare + nightShare * bridged);
}

/**
 * How many reactors at full power would carry what nothing else here does, in power or in heat.
 */
export function reactorsNeeded(context: ColonyContext): number {
  const { state } = context;
  const running = structuresOf(state, 'reactor').length;
  if (running === 0) return 0;
  const supply = measurePowerSupply(context);
  const others = { ...supply, steady: supply.steady - supply.reactors };
  const demand = measurePowerDemand(context);
  const missing =
    demand.lifeSupport +
    demand.farming +
    demand.industry -
    usablePower(context, others, nightly(demand));
  const heated = outsideKelvin(context) < 292 ? structuresOf(state, 'house').length : 0;
  const climate = heated * houseClimatePower(context);
  return clamp(
    Math.max((missing * running) / Math.max(1, supply.reactors), reactorsToHeat(climate)),
    0,
    running,
  );
}

/** Says what is special about power on this world, when that is the reason. */
function describeWeakPower(context: ColonyContext, demand: number, generation: number): string {
  const { state, facts } = context;
  const counts = GENERATORS.map((kind) => ({ kind, count: structuresOf(state, kind).length }));
  const main = counts.reduce((best, item) => (item.count > best.count ? item : best));
  const output = generatorOutput(facts, main.kind);
  if (main.count > 0 && output < 45) {
    const label = STRUCTURE_TYPES[main.kind].label.toLowerCase();
    return `Each ${label} gives only ${Math.round(output)} kW here, and the colony needs ${Math.round(demand)} kW.`;
  }
  const balance = `The colony needs ${Math.round(demand)} kW and can make only ${Math.round(generation)} kW.`;
  const alone =
    main.kind === 'reactor' && counts.every((item) => item === main || item.count === 0);
  if (alone && state.supply.nextShipDay === null && main.count > 1) {
    return `${balance} It lives on the ${main.count} reactors from the ship, and no more will come.`;
  }
  return balance;
}

function explainPowerShortage(context: ColonyContext): EventCause[] {
  const { state, facts } = context;
  const causes = fuelLost(state, outageCauses(state, [...GENERATORS, 'battery-bank']));
  if (state.environment.storm && facts.site.panelLight > 0) {
    if (structuresOf(state, 'solar-field').length > 0) {
      causes.unshift({ event: state.environment.storm.event });
    }
  }
  // Under a faint sun, on ground that hardly cools, nobody notices the winter in the cables.
  const felt = facts.site.panelLight > 25 || state.environment.seasonKelvin < -8;
  if (state.environment.winter !== null && felt) causes.push({ event: state.environment.winter });
  if (state.labor.coverage.engineer < 0.75) {
    causes.push(...mainLoss(state, 6 * DAYS_PER_YEAR, 0.15), ...raysAbove(context), {
      fact: 'There are too few engineers to keep the generators at full output.',
    });
  }
  return causes;
}

/** Makes what can be made and shares it out in a fixed order. */
export function sharePower(
  context: ColonyContext,
  demand = measurePowerDemand(context),
): PowerState {
  const supply = measurePowerSupply(context);
  const all = demand.lifeSupport + demand.farming + demand.industry;
  let generation = usablePower(context, supply, nightly(demand));
  // With water in the tanks, nobody lets the crops go dark to win more of it.
  const dark = demand.lifeSupport + demand.farming - generation;
  let rested = 0;
  let digging = 1;
  if (dark > 0) {
    const work = pumpWork(context);
    rested = Math.min(work.canWait, dark);
    if (rested > 0) digging = 1 - rested / work.digging;
  }
  const lifeSupport = demand.lifeSupport - rested;
  if (rested > 0) generation = usablePower(context, supply, nightly({ ...demand, lifeSupport }));
  let available = generation;
  const serve = (need: number): number => {
    const served = Math.min(need, Math.max(0, available));
    available -= served;
    return need > 0 ? served / need : 1;
  };
  return {
    generation,
    demand: all - rested,
    lifeSupport: serve(lifeSupport),
    farming: serve(demand.farming),
    industry: serve(demand.industry),
    digging,
  };
}

export const powerSystem: ColonySystem = {
  id: 'power',
  purpose: 'Compares power made with power needed, and sheds load in a fixed order.',
  reads: [
    'environment',
    'people',
    'structures',
    'labor',
    'society',
    'site',
    'air',
    'stocks',
    'clock',
    'supply',
    'projects',
    'farm',
    'ship',
  ],
  writes: ['power', 'shortages', 'log'],
  step(context) {
    const demand = measurePowerDemand(context);
    const others = GENERATORS.filter((kind) => kind !== 'reactor').reduce(
      (sum, kind) =>
        sum + structuresOf(context.state, kind).length * generatorOutput(context.facts, kind),
      0,
    );
    watchFuel(context, demand.lifeSupport + demand.farming, others);

    const power = sharePower(context, demand);
    const { generation, demand: total } = power;
    context.state.power = power;
    updateShortage(context, {
      kind: 'power',
      depth: total > 0 ? clamp(1 - generation / total, 0, 1) : 0,
      threshold: 0.12,
      begins: 'There is not enough power. The colony switches off what it can do without.',
      ends: 'The power is back.',
      worse: 'There is far less power than before. Only life support still gets all it needs.',
      causes: () => explainPowerShortage(context),
      otherwise: describeWeakPower(context, total, generation),
    });
  },
};
