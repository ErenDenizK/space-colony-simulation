/**
 * What a visitor can send into a running colony, by the thing that they point at.
 *
 * Only what happens to a colony, or reaches it from outside, is in here. What its people decide is
 * theirs. Each command is a dated entry in the experiment, goes through the same rules as chance,
 * and is the first cause of its own entry in the log. `questions.ts` turns it into the end of
 * "What if", because the same day without it is the other half of the answer.
 */

import { derivePlanet, type PlanetFacts } from '../planet/physics.ts';
import { isShared } from '../experiment.ts';
import {
  ask,
  peopleOn,
  shipsCome,
  SHIP_SHARE,
  SPARES_TONNES,
  stepOf,
  type Question,
} from './questions.ts';
import { SMALLEST_OUTBREAK } from './systems/health.ts';
import { flaresMatter, stonesFall, stormsMatter } from './systems/environment.ts';
import { canTear, isMachine } from './systems/interventions.ts';
import {
  STEP_DAYS,
  type ColonyState,
  type Experiment,
  type Intervention,
  type Structure,
} from './types.ts';

/** What somebody can point at. A number is a structure of the colony. */
export type Thing = 'sky' | 'star' | 'ground' | 'pad' | 'people' | number;

/** A question of "What if" that can also be given as an order. */
export interface Command extends Question {
  /** What the button says, such as "Send a great storm". */
  readonly order: string;
}

/** Everything that decides whether a command makes sense on a day. */
interface Scene {
  state: ColonyState;
  experiment: Experiment;
  facts: PlanetFacts;
  day: number;
}

interface Offer {
  order: string;
  intervention: Intervention;
}

/** Two of them light a town of a hundred for fourteen years (see `fuel.ts`). */
const REACTORS = 2;

/** Whether something that began before a day goes on after it. */
function goesOn({ state, day }: Scene, begins: 'storm' | 'outbreak'): boolean {
  if (begins === 'storm')
    return state.environment.storms.some(({ startDay, endDay }) => startDay <= day && day < endDay);
  const last = state.log.findLast((event) => event.day <= day && event.kind.startsWith('outbreak'));
  return last?.kind === 'outbreak';
}

function statusOn({ builtDay, timeline }: Structure, day: number): Structure['status'] | null {
  if (builtDay > day) return null;
  return timeline.findLast((change) => change.day <= day)?.status ?? 'working';
}

/** What can be done to the sky, the star, the ground, the pad, or the people. */
function offersOf(scene: Scene, thing: Exclude<Thing, number>): (Offer | false)[] {
  const { state, experiment, facts, day } = scene;
  const next = day + STEP_DAYS;
  const people = peopleOn(state, day);
  switch (thing) {
    case 'sky':
      return [
        facts.stormsPerYear > 0 &&
          stormsMatter(facts) &&
          !goesOn(scene, 'storm') && {
            order: 'Send a great storm',
            intervention: { day: next, kind: 'start-storm' },
          },
      ];
    case 'star':
      return [
        flaresMatter(facts, experiment.planet.parameters) && {
          order: 'Let it flare',
          intervention: { day: next, kind: 'start-flare' },
        },
      ];
    case 'ground':
      return [
        facts.site.kind === 'ground' && {
          order: 'Shake the ground',
          intervention: { day: next, kind: 'shake-ground' },
        },
      ];
    case 'people':
      return [
        people >= SMALLEST_OUTBREAK &&
          !goesOn(scene, 'outbreak') && {
            order: 'Send an illness that no medicine stops',
            intervention: { day: next, kind: 'start-outbreak' },
          },
      ];
    case 'pad': {
      const crew = Math.max(6, Math.round(people * SHIP_SHARE));
      const ships = shipsCome(state, experiment, day);
      return [
        {
          order: `Send a ship with ${crew} people`,
          intervention: { day: next, kind: 'send-ship', people: crew },
        },
        {
          order: `Send a ship with ${SPARES_TONNES} tonnes of spare parts`,
          intervention: { day: next, kind: 'send-ship', tonnes: SPARES_TONNES },
        },
        {
          order: `Send a ship with ${REACTORS} reactors`,
          intervention: { day: next, kind: 'send-ship', reactors: REACTORS },
        },
        ships && {
          order: 'Take the next ship away',
          intervention: { day: next, kind: 'lose-ship' },
        },
        ships && {
          order: 'Let no ship come again',
          intervention: { day: next, kind: 'end-ships' },
        },
      ];
    }
  }
}

function offersAt({ state, facts, day }: Scene, id: number): (Offer | false)[] {
  const structure = state.structures[id];
  const status = structure && statusOn(structure, day);
  if (!structure || !status || status === 'ruined') return [];
  const next = day + STEP_DAYS;
  const works = status === 'working';
  return [
    works &&
      isMachine(structure) && {
        order: 'Break it',
        intervention: { day: next, kind: 'break-machine', structure: id },
      },
    works &&
      canTear(facts, structure) && {
        order: 'Tear a wall open',
        intervention: { day: next, kind: 'tear-wall', structure: id },
      },
    stonesFall(facts) && {
      order: 'Let a stone from the sky hit it',
      intervention: { day: next, kind: 'strike', structure: id },
    },
    isMachine(structure) && {
      order: 'Replace it with a new one',
      intervention: { day: next, kind: 'renew', structure: id },
    },
  ];
}

/**
 * The commands for one thing on a day. Empty where nothing can be done to it, once nobody is left,
 * and always for the shared colony: that one belongs to everybody, so nobody can change it.
 */
export function commandsAt(
  state: ColonyState,
  experiment: Experiment,
  shownDay: number,
  thing: Thing,
): Command[] {
  const day = stepOf(shownDay);
  if (isShared(experiment)) return [];
  if (peopleOn(state, day) === 0 || day >= (state.outcome?.day ?? Infinity) - STEP_DAYS) return [];
  const scene = { state, experiment, facts: derivePlanet(experiment.planet.parameters), day };
  const offers = typeof thing === 'number' ? offersAt(scene, thing) : offersOf(scene, thing);
  return offers.flatMap((offer) => {
    const question = offer && ask(state, day, offer.intervention);
    return question ? [{ ...question, order: offer.order }] : [];
  });
}
