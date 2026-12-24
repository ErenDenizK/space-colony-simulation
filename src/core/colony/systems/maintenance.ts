/** Wear, breakdowns, repairs, and overhauls. */

import { clamp } from '../../math.ts';
import { chanceWithin } from '../../random.ts';
import {
  currentHome,
  living,
  luck,
  move,
  record,
  setStatus,
  shortageCause,
  structureName,
  structuresOf,
  typeOf,
} from '../colony.ts';
import { HOUSE_CAPACITY } from '../content.ts';
import { breakStructure, ruinStructure } from '../trouble.ts';
import {
  DAYS_PER_YEAR,
  STEP_DAYS,
  type ColonyContext,
  type ColonySystem,
  type EventCause,
  type Structure,
} from '../types.ts';

/** How much faster things wear out here than on a mild world. */
export function wearFactor(context: ColonyContext): { factor: number; reason: string } {
  const { facts, experiment, state } = context;
  const site = facts.site;
  const parameters = experiment.planet.parameters;
  if (site.kind === 'floating') {
    return { factor: 1.5, reason: 'Acid in the cloud eats at every seal.' };
  }
  const dust =
    facts.water === 'sea' || site.pressureBar < 0.0005
      ? 0
      : 0.35 * clamp(parameters.hazeOpticalDepth * state.environment.dustFactor, 0, 2);
  const cold = site.temperatureKelvin < 120 ? 0.3 : site.temperatureKelvin < 180 ? 0.12 : 0;
  const heat = site.temperatureKelvin > 330 ? 0.4 : 0;
  const swing = 0.15 * clamp(site.temperatureSwingKelvin / 100, 0, 1);
  const largest = Math.max(dust, cold, heat, swing);
  const reason =
    largest < 0.08
      ? 'It had simply been in use for years.'
      : largest === dust
        ? 'Fine dust gets into every bearing.'
        : largest === cold
          ? 'In this cold, metal turns brittle.'
          : largest === heat
            ? 'The heat ages everything.'
            : 'Hot days and freezing nights work every joint loose.';
  return { factor: 1 + dust + cold + heat + swing, reason };
}

/** Structures that still serve someone. Empty houses are left to themselves. */
function isNeeded(context: ColonyContext, structure: Structure, occupied: Set<number>): boolean {
  if (structure.kind !== 'house') return true;
  if (occupied.has(structure.id)) return true;
  const houses = context.state.structures.filter(
    (other) => other.kind === 'house' && other.status !== 'ruined',
  ).length;
  return houses * HOUSE_CAPACITY < living(context.state).length * 1.5 + 10;
}

export const maintenanceSystem: ColonySystem = {
  id: 'maintenance',
  purpose: 'Wears structures down, breaks them, and repairs them as far as hands and parts allow.',
  reads: ['clock', 'people', 'labor', 'environment', 'society'],
  writes: ['structures', 'stocks', 'flows', 'people', 'society', 'log'],
  step(context) {
    const { state } = context;
    if (living(state).length === 0) return;
    const { factor, reason } = wearFactor(context);
    const occupied = new Set<number>();
    for (const person of living(state)) {
      const home = currentHome(person);
      if (home !== null) occupied.add(home);
    }
    const hands = state.labor.coverage.engineer;
    const order = [...state.structures]
      .filter((structure) => structure.status !== 'ruined')
      .sort((a, b) => typeOf(a).priority - typeOf(b).priority || a.id - b.id);

    for (const structure of order) {
      const type = typeOf(structure);
      const needed = isNeeded(context, structure, occupied);
      const share = STEP_DAYS / DAYS_PER_YEAR;
      let care = 0;
      if (needed) {
        const parts = type.parts * 0.022 * share;
        const electronics = type.electronics * 0.025 * share;
        const supplied = Math.min(
          1,
          state.stocks.parts / Math.max(parts, 1e-9),
          0.4 + 0.6 * Math.min(1, state.stocks.electronics / Math.max(electronics, 1e-9)),
        );
        move(state, 'upkeep', {
          parts: -Math.min(state.stocks.parts, parts * supplied),
          electronics: -Math.min(state.stocks.electronics, electronics * supplied),
        });
        care = supplied * hands;
      }
      const wear = (share / type.lifetimeYears) * factor * (2.4 - 1.4 * care);
      structure.condition = clamp(structure.condition - wear, 0, 1);

      if (structure.status === 'broken') {
        repair(context, structure, hands, needed);
        continue;
      }
      if (structure.condition < 0.4 && needed && structure.kind !== 'reactor') {
        overhaul(context, structure, hands);
      }
      if (structure.condition <= 0.02) {
        retire(context, structure, needed);
        continue;
      }
      const worn = 1 - structure.condition;
      const rate = type.failuresPerYear * factor * (0.5 + 4.5 * worn * worn) * (1.8 - 0.8 * care);
      if (luck(context, 'failure', structure.id).chance(chanceWithin(rate, STEP_DAYS))) {
        const causes: EventCause[] = [];
        if (care < 0.6) {
          causes.push(...shortageCause(state, 'parts'), ...shortageCause(state, 'electronics'));
          if (hands < 0.6) causes.push({ fact: 'Too few engineers are left to look after it.' });
        }
        if (worn > 0.45) {
          const years = Math.round((state.clock.day - structure.builtDay) / DAYS_PER_YEAR);
          causes.push({ fact: `It is ${years} years old and badly worn.` });
        }
        causes.push({ fact: reason });
        const spares = structuresOf(state, structure.kind).length - 1;
        const vital = type.priority <= 3;
        breakStructure(
          context,
          structure,
          causes,
          `${structureName(structure)} breaks down.`,
          vital && spares === 0 ? 1 : 0,
        );
      }
    }
  },
};

function repair(
  context: ColonyContext,
  structure: Structure,
  hands: number,
  needed: boolean,
): void {
  const { state } = context;
  const type = typeOf(structure);
  const downDays = state.clock.day - (structure.timeline.at(-1)?.day ?? state.clock.day);
  const parts = type.parts * 0.07;
  const electronics = type.electronics * 0.12;
  if (needed && structure.repair === 0) {
    if (state.stocks.parts >= parts && state.stocks.electronics >= electronics) {
      move(state, 'repairs', { parts: -parts, electronics: -electronics });
      structure.repair = 0.01;
    }
  }
  if (structure.repair > 0) {
    // A small job takes a step or two when there are hands, a big one a season.
    const speed = 170 / type.labor;
    structure.repair += clamp(speed, 0.12, 0.9) * (0.1 + 0.9 * hands);
    if (structure.repair >= 1) {
      const event = structure.brokenBy;
      setStatus(state, structure, 'working');
      structure.repair = 0;
      structure.condition = Math.max(structure.condition, 0.5);
      record(state, {
        kind: 'repaired',
        weight: 0,
        text: `${structureName(structure)} works again.`,
        causes: event === null ? [{ fact: 'Repair finished.' }] : [{ event }],
        structures: [structure.id],
      });
      structure.brokenBy = null;
      return;
    }
  }
  if (downDays > 900 || structure.condition <= 0.02) {
    const causes: EventCause[] = [
      ...(structure.brokenBy === null ? [] : [{ event: structure.brokenBy }]),
      ...shortageCause(state, 'electronics'),
      ...shortageCause(state, 'parts'),
    ];
    ruinStructure(
      context,
      structure,
      causes.length > 0 ? causes : [{ fact: 'Nobody needed it any more.' }],
      `${structureName(structure)} is given up.`,
      'abandoned',
    );
  }
}

/** Takes a worn structure apart and rebuilds it, which costs about a third of a new one. */
function overhaul(context: ColonyContext, structure: Structure, hands: number): void {
  const { state } = context;
  const type = typeOf(structure);
  const parts = type.parts * 0.3;
  const electronics = type.electronics * 0.35;
  if (
    hands < 0.7 ||
    state.stocks.parts < parts * 1.6 ||
    state.stocks.electronics < electronics * 1.3
  )
    return;
  if (!luck(context, 'overhaul', structure.id).chance(0.12)) return;
  move(state, 'overhauls', { parts: -parts, electronics: -electronics });
  structure.condition = 0.94;
  record(state, {
    kind: 'repaired',
    weight: 0,
    text: `${structureName(structure)} is overhauled.`,
    causes: [{ fact: 'It was worn, and there were parts and hands to rebuild it.' }],
    structures: [structure.id],
  });
}

function retire(context: ColonyContext, structure: Structure, needed: boolean): void {
  const { state } = context;
  const name = structureName(structure);
  if (structure.kind === 'reactor') {
    ruinStructure(
      context,
      structure,
      [{ fact: 'Its fuel lasts about fourteen years, and no fuel can be made here.' }],
      `${name} has burned the last of its fuel.`,
    );
    return;
  }
  const causes: EventCause[] = needed
    ? [...shortageCause(state, 'parts'), ...shortageCause(state, 'electronics')]
    : [{ fact: 'Nobody has lived or worked there for years.' }];
  ruinStructure(
    context,
    structure,
    causes.length > 0 ? causes : [{ fact: 'It wore out before anyone could rebuild it.' }],
    needed ? `${name} is worn out.` : `${name} falls into ruin, empty.`,
    'worn-out',
    needed ? 1 : 0,
  );
}
