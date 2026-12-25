/** Finds what makes life here harder than elsewhere, so that a slow decline has a reason. */

import { countOf, eventsOf, living } from './colony.ts';
import { STRUCTURE_TYPES } from './content.ts';
import {
  DAYS_PER_YEAR,
  type ColonyContext,
  type ColonyState,
  type DeathCause,
  type EventCause,
  type StructureKind,
} from './types.ts';

interface Burden {
  /** Extra work relative to an easy world. */
  weight: number;
  causes: EventCause[];
}

const POWER_KINDS: readonly StructureKind[] = [
  'solar-field',
  'reactor',
  'heat-well',
  'wind-turbine',
  'high-kite',
  'battery-bank',
];

/** The generators and stores that so little power per machine makes necessary. */
function powerBurden(
  context: ColonyContext,
  outputOf: (kind: StructureKind) => number,
): Burden | null {
  const { state } = context;
  let all = 0;
  let power = 0;
  const counts = new Map<StructureKind, number>();
  for (const { kind, status } of state.structures) {
    if (status === 'ruined') continue;
    const { parts } = STRUCTURE_TYPES[kind];
    all += parts;
    if (!POWER_KINDS.includes(kind)) continue;
    power += parts;
    counts.set(kind, (counts.get(kind) ?? 0) + 1);
  }
  const share = power / Math.max(1, all);
  const [main, count] = [...counts].sort((a, b) => b[1] - a[1])[0] ?? [];
  if (!main || !count || count < 6) return null;
  // Many strong machines are a sign of a large colony, not of a poor world.
  if (main !== 'battery-bank' && outputOf(main) > 110) return null;
  const { label } = STRUCTURE_TYPES[main];
  const names = `${label.toLowerCase()}s`;
  const fact =
    main === 'battery-bank'
      ? `The night here lasts ${Math.round(context.facts.site.nightHours)} hours. It takes ${count} ${names} to bridge it, and all of them wear out.`
      : `One ${label.toLowerCase()} gives only ${Math.round(outputOf(main))} kW here. The colony needs ${count} of them, and all of them wear out.`;
  return { weight: share / Math.max(0.05, 1 - share) - 0.3, causes: [{ fact, always: true }] };
}

/** Buildings that went up faster than people could learn to look after them. */
function growthBurden(state: ColonyState): Burden | null {
  const now = state.history.at(-1);
  const before = state.history.findLast((s) => s.day < state.clock.day - 9 * DAYS_PER_YEAR);
  if (!now || !before || before.structures < 10) return null;
  const growth = now.structures / before.structures;
  const election = state.log.findLast((event) => event.kind === 'election');
  const bold = state.society.council.ambition > 0.6 && election !== undefined;
  return {
    weight: (growth - 1.25) * 1.6,
    causes: [
      ...(bold ? [{ event: election.id }] : []),
      {
        fact: `Nine years ago ${before.structures} buildings stood here, and now it is ${now.structures}. Each of them needs care.`,
      },
    ],
  };
}

/**
 * Names the largest burden, or nothing when no single one stands out.
 *
 * It only explains. The rules that make things hard live in their own systems.
 */
export function heaviestBurden(
  context: ColonyContext,
  wear: { factor: number; reason: string },
  outputOf: (kind: StructureKind) => number,
): EventCause[] {
  const { facts, state } = context;
  const people = living(state).length;
  const machines = state.structures.filter((s) => s.status !== 'ruined').length;
  const crowd = { fact: `${people} people have to keep ${machines} buildings and machines alive.` };
  // Where every fourth person is gone, nobody asks how much a machine weighs.
  const blow = mainLoss(state, 8 * DAYS_PER_YEAR, 0.25);
  if (blow.length > 0) return [...blow, crowd];
  const burdens: Burden[] = [];
  const weight = facts.gravity / 9.81;
  if (weight > 1.2) {
    burdens.push({
      weight: (facts.gravity - 10) / 25,
      causes: [
        {
          fact: `Everything weighs ${weight.toFixed(1)} times as much as on Earth. People tire sooner and get less done.`,
          always: true,
        },
      ],
    });
  }
  if (wear.factor > 1.15) {
    const share = Math.round((100 / wear.factor / 5) * 1) * 5;
    burdens.push({
      weight: wear.factor - 1,
      causes: [
        {
          fact: `${wear.reason} Machines last about ${share}% as long as on a mild world.`,
          always: true,
        },
      ],
    });
  }
  const rays = raysAbove(context);
  if (rays.length > 0) {
    const done = Math.round(20 * facts.site.outsideShare) * 5;
    burdens.push({
      // Three quarters of the hands missing weigh as much as machines that last half as long.
      weight: 1.3 * (1 - facts.site.outsideShare),
      causes: [...rays, { fact: `Only ${done}% of the usual work outside gets done.` }],
    });
  }
  const power = powerBurden(context, outputOf);
  if (power) burdens.push(power);
  const growth = growthBurden(state);
  if (growth) burdens.push(growth);
  burdens.push({
    weight: 0.12 + (machines / Math.max(1, people) - 0.7) * 0.8,
    causes: [...mainLoss(state, 12 * DAYS_PER_YEAR, 0.15), crowd],
  });
  const heaviest = burdens.reduce((best, item) => (item.weight > best.weight ? item : best));
  return heaviest.weight > 0.1 ? heaviest.causes : [];
}

/** Whoever has lived this long without ships has learned to. Something else is wrong then. */
const WEANED = 12 * DAYS_PER_YEAR;

/** The last bad news from home, if no ship has left home since and it is still news. */
export function shipTrouble(state: ColonyState): EventCause[] {
  const { trouble } = state.supply;
  return trouble !== null && state.clock.day - state.log[trouble]!.day < WEANED
    ? [{ event: trouble }]
    : [];
}

/** The rays that keep people inside, where they take hands from the work that is short of them. */
export function raysAbove({ state, facts }: ColonyContext): EventCause[] {
  if (facts.site.outsideShare >= 0.95) return [];
  const told = eventsOf(state, 'giant').find((event) => event.weight > 0);
  return told ? [{ event: told.id }] : [];
}

/** The event that stands for most deaths of the last years, if they cost a real share of people. */
export function mainLoss(state: ColonyState, withinDays: number, smallestShare = 0): EventCause[] {
  const since = state.clock.day - withinDays;
  const byCause = new Map<DeathCause, { count: number; event: number; share: number }>();
  let all = 0;
  for (const person of state.people) {
    const { end } = person;
    if (!end || end.day < since || end.cause === null) continue;
    all += 1;
    const entry = byCause.get(end.cause) ?? { count: 0, event: end.event, share: 0 };
    entry.count += 1;
    // The event that took the most people tells the story best.
    const size = state.log[end.event]?.people.length ?? 0;
    if (size >= entry.share) {
      entry.share = size;
      entry.event = end.event;
    }
    byCause.set(end.cause, entry);
  }
  if (all === 0 || all / (all + living(state).length) < smallestShare) return [];
  const [cause, worst] = [...byCause].reduce((best, item) =>
    item[1].count > best[1].count ? item : best,
  );
  if (cause !== 'old age') return [{ event: worst.event }];
  const born = state.people.filter((person) => person.bornHere && person.bornDay >= since).length;
  const years = Math.round(withinDays / DAYS_PER_YEAR);
  return [
    {
      fact: `In ${years} years, ${worst.count} people died of old age, and only ${countOf(born, 'child', 'children')} ${born === 1 ? 'was' : 'were'} born.`,
    },
  ];
}
