/**
 * Signs by which a visitor sees how a colony fares, before the log says it.
 *
 * Like `neglect.ts`, everything here depends only on the finished run and the day, so the picture is
 * the same whether a visitor plays forward, plays back, or jumps. A hundred years can pass in a
 * minute. So nothing follows a single day: values are means over many days, and what goes out goes
 * out one thing after the other.
 */

import { clamp, smoothstep } from '../core/math.ts';
import { RandomStream } from '../core/random.ts';
import { STRUCTURE_TYPES } from '../core/colony/content.ts';
import { FLARES_THAT_KEEP_IN } from '../core/colony/systems/environment.ts';
import { LIFE_BELOW } from '../core/planet/neighbors.ts';
import type {
  ColonyState,
  PastBlight,
  Sample,
  Structure,
  StructureKind,
} from '../core/colony/types.ts';
import type { Beds } from './neglect.ts';
import { isSite, type Placement } from './settlement.ts';
import { stormDepthOn } from './weather.ts';

/**
 * Power is the mean over so many days before and after the shown one. The run is finished, so the
 * days after are known, and a lamp is half gone on the true day.
 */
const SMOOTH_DAYS = 200;
/** Half of the span in which one lamp of a row fades, as a share of the whole row. */
const SOFT = 0.06;
/** Days in which a new or a fallen structure joins or leaves its row. */
const JOIN_DAYS = 200;

/** Days in which a crop disease spreads from the first tunnel to the last one that it reaches. */
const SPREAD_DAYS = 40;
/** Days before the new beds are planted in which people cut the sick ones bare. */
const CUTTING_DAYS = 60;
/** Days until the new plants stand as high as the old ones, as for most crops under lamps. */
const REGROWTH_DAYS = 120;

/**
 * Kilograms of spare parts for each building with which the shelves are full. In an ordinary year, a
 * town has 500 to 800 of them.
 */
const FULL_SHELVES = 600;

/** Share of the needed power that reaches each group. The simulation serves them in this order. */
export interface PowerShares {
  lifeSupport: number;
  farming: number;
  industry: number;
  /** Share of all demand that is met. */
  whole: number;
}

/** What goes dark together: first the works, then the greenhouses. */
type Row = 'farming' | 'industry';

const rowOf = (kind: StructureKind): Row | null => {
  const { powerGroup } = STRUCTURE_TYPES[kind];
  return powerGroup === 'lifeSupport' ? null : powerGroup;
};

/** How much of a thing is on when it has this rank in its row, from 0 to 1, and so much is left. */
export function levelOf(rank: number, left: number): number {
  const u = SOFT + (1 - 2 * SOFT) * rank;
  return smoothstep(u - SOFT, u + SOFT, left);
}

/** Means of a value that holds from one sample back to the one before. */
class Mean {
  private readonly days: number[] = [0];
  private readonly sums: number[] = [0];

  constructor(history: readonly Sample[], read: (sample: Sample) => number) {
    for (const sample of history) {
      const passed = sample.day - this.days.at(-1)!;
      if (passed <= 0) continue;
      this.days.push(sample.day);
      this.sums.push(this.sums.at(-1)! + passed * read(sample));
    }
  }

  private sumTo(day: number): number {
    const { days, sums } = this;
    let low = 0;
    let high = days.length - 1;
    while (high - low > 1) {
      const middle = (low + high) >> 1;
      if (days[middle]! <= day) low = middle;
      else high = middle;
    }
    const share = (day - days[low]!) / (days[high]! - days[low]!);
    return sums[low]! + (sums[high]! - sums[low]!) * share;
  }

  /** The mean over the days around a day, as far as the record goes. */
  around(day: number, days = SMOOTH_DAYS): number {
    const last = this.days.at(-1)!;
    if (last <= 0) return 1;
    const to = Math.min(last, Math.max(day + days, 1));
    const from = Math.max(0, Math.min(day - days, last - 1));
    return (this.sumTo(to) - this.sumTo(from)) / (to - from);
  }
}

/** One member of a row, and when it stands. */
interface Member {
  placement: number;
  from: number;
  to: number;
  /** When it stood there broken, for longer than people need for a quick repair. */
  broken: readonly { from: number; to: number }[];
}

/** Whoever repairs something sooner than this keeps the lamps on while they work, in days (invented). */
const QUICK_REPAIR_DAYS = 60;
/** Days in which the lamps of a broken building go out, or come back (invented). */
const BREAK_FADE_DAYS = 45;

/** The times in which a structure was out of order long enough to be seen. */
function brokenSpans({ timeline }: Pick<Structure, 'timeline'>): Member['broken'] {
  return timeline.flatMap(({ day, status }, i) => {
    const to = timeline[i + 1]?.day ?? Infinity;
    return status === 'broken' && to - day > QUICK_REPAIR_DAYS ? [{ from: day, to }] : [];
  });
}

/** How far a member is in order on a day, from 0 to 1. */
function inOrder({ broken }: Member, day: number): number {
  let whole = 1;
  for (const { from, to } of broken)
    if (day > from)
      whole = Math.min(
        whole,
        1 -
          smoothstep(0, BREAK_FADE_DAYS, day - from) *
            (1 - smoothstep(0, BREAK_FADE_DAYS, day - to)),
      );
  return whole;
}

/** How far a member belongs to its row on a day, from 0 to 1. */
function share({ from, to }: Member, day: number): number {
  const come = from <= 0 ? 1 : smoothstep(0, JOIN_DAYS, day - from);
  return come * (1 - smoothstep(0, JOIN_DAYS, day - to));
}

/** One crop disease, and how early it reaches each greenhouse: 0 at its source, and 1 at the last. */
interface Outbreak {
  blight: PastBlight;
  reached: { placement: number; rank: number }[];
}

/**
 * The beds of a tunnel in the course of a disease. The leaves turn to straw from its source outward.
 * Then people cut them in the same order, and green comes back.
 */
export function bedsAfter(
  { share, startDay, endDay }: PastBlight,
  rank: number,
  day: number,
): Beds {
  const sick = levelOf(rank, share * smoothstep(0, SPREAD_DAYS, day - startDay));
  if (sick <= 0) return { straw: 0, bare: 0 };
  if (day <= endDay) {
    const cut = clamp((day - endDay + CUTTING_DAYS) / CUTTING_DAYS, 0, 1);
    return { straw: sick, bare: Math.min(sick, levelOf(rank, share * cut)) };
  }
  const since = (day - endDay) / REGROWTH_DAYS;
  // What was left of the old plants is gone before the new ones show.
  return {
    straw: sick * (1 - smoothstep(0, 0.2, since)),
    bare: sick * (1 - smoothstep(0.1, 1, since)),
  };
}

/** Answers for one run what its town shows on any day. */
export class SignRecord {
  private readonly means: Record<keyof PowerShares, Mean>;
  private readonly hearts: Mean;
  private readonly shelves: Mean;
  /** The members of each row, those next to the homes first. */
  private readonly rows: Record<Row, Member[]> = { farming: [], industry: [] };
  /** The greenhouse that people see from the heap, and what else stands where it stood. */
  private readonly inFront: ReadonlySet<number>;
  private readonly outbreaks: Outbreak[];

  constructor(state: ColonyState, placements: readonly Placement[]) {
    const mean = (read: (sample: Sample) => number): Mean => new Mean(state.history, read);
    this.means = {
      lifeSupport: mean((sample) => sample.lifeSupport),
      farming: mean((sample) => sample.farming),
      industry: mean((sample) => sample.industry),
      whole: mean(({ powerGeneration, powerDemand }) =>
        Math.min(1, powerGeneration / Math.max(powerDemand, 1e-6)),
      ),
    };
    this.hearts = mean((sample) => sample.morale);
    this.shelves = mean(({ partsKilograms, structures }) =>
      Math.min(1, partsKilograms / Math.max(1, structures) / FULL_SHELVES),
    );
    const houses = placements.filter((p) => p.kind === 'house' && !isSite(p));
    const homes =
      houses.length > 0 ? houses : placements.filter(({ kind }) => kind === 'home-ship');
    const middle = { x: 0, z: 0 };
    for (const { x, z } of homes) {
      middle.x += x / homes.length;
      middle.z += z / homes.length;
    }
    const away = ({ placement }: Member): number => {
      const { x, z } = placements[placement]!;
      return Math.hypot(x - middle.x, z - middle.z);
    };
    placements.forEach(({ structure }, placement) => {
      if (structure === null) return;
      const { kind, builtDay, timeline } = state.structures[structure]!;
      const row = rowOf(kind);
      if (!row) return;
      const ruin = timeline.find(({ status }) => status === 'ruined');
      this.rows[row].push({
        placement,
        from: builtDay,
        to: ruin?.day ?? Infinity,
        broken: brokenSpans({ timeline }),
      });
    });
    for (const row of Object.values(this.rows)) row.sort((a, b) => away(a) - away(b));
    const first = placements.find(({ kind }) => kind === 'greenhouse')?.structure;
    const front = placements.filter(({ structure }) => structure === first && first !== undefined);
    this.inFront = new Set(
      this.rows.farming
        .map(({ placement }) => placement)
        .filter((placement) => {
          const { x, z } = placements[placement]!;
          return front.some((one) => Math.hypot(one.x - x, one.z - z) < 1);
        }),
    );
    this.outbreaks = state.farm.past.map((blight) => {
      const standing = this.rows.farming
        .filter(({ from, to }) => from <= blight.startDay && blight.startDay < to)
        .map(({ placement }) => placement);
      const first = new RandomStream('blight', blight.source).integer(0, standing.length - 1);
      const source = placements[standing[first] ?? -1];
      const far = (placement: number): number => {
        const { x, z } = placements[placement]!;
        return source ? Math.hypot(x - source.x, z - source.z) : 0;
      };
      standing.sort((a, b) => far(a) - far(b));
      return {
        blight,
        reached: standing.map((placement, i) => ({ placement, rank: (i + 0.5) / standing.length })),
      };
    });
  }

  /** How people feel in the months around a day. */
  morale(day: number): number {
    return this.hearts.around(day);
  }

  /** How full the shelves for spare parts are, from 0 to 1, on average over some days around one. */
  stores(day: number, days = SMOOTH_DAYS): number {
    return this.shelves.around(day, Math.max(days, SMOOTH_DAYS));
  }

  power(day: number): PowerShares {
    const { lifeSupport, farming, industry, whole } = this.means;
    return {
      lifeSupport: lifeSupport.around(day),
      farming: farming.around(day),
      industry: industry.around(day),
      whole: whole.around(day),
    };
  }

  /**
   * How far each greenhouse, workshop, clinic, and school still has light, by its place in the plan.
   * What lies farthest from the homes goes dark first, so the share that is lit is the share of the
   * power. A new building moves the others within the row, but slowly. What is broken is dark until
   * somebody repairs it.
   *
   * The greenhouse beside the homes is the only one that people see from the heap, and it would be
   * the last to go dark. So its tunnels go dark one by one, as a small copy of the whole row.
   */
  lit(day: number): Map<number, number> {
    const power = this.power(day);
    const levels = new Map<number, number>();
    const inFront = (member: Member): boolean => this.inFront.has(member.placement);
    const groups: [Row, Member[]][] = [
      ['farming', this.rows.farming.filter(inFront)],
      ['farming', this.rows.farming.filter((member) => !inFront(member))],
      ['industry', this.rows.industry],
    ];
    for (const [row, members] of groups) {
      const shares = members.map((member) => share(member, day));
      const all = shares.reduce((sum, one) => sum + one, 0);
      let before = 0;
      members.forEach((member, i) => {
        const rank = all > 0 ? (before + shares[i]! / 2) / all : 0;
        levels.set(member.placement, levelOf(rank, power[row]) * inOrder(member, day));
        before += shares[i]!;
      });
    }
    return levels;
  }

  /** The beds of every greenhouse that a crop disease has changed, by its place in the plan. */
  beds(day: number): Map<number, Beds> {
    const found = new Map<number, Beds>();
    for (const { blight, reached } of this.outbreaks) {
      if (day <= blight.startDay || day >= blight.endDay + REGROWTH_DAYS) continue;
      for (const { placement, rank } of reached) {
        const { straw, bare } = bedsAfter(blight, rank, day);
        if (straw <= 0 && bare <= 0) continue;
        const other = found.get(placement);
        found.set(placement, {
          straw: Math.max(straw, other?.straw ?? 0),
          bare: Math.max(bare, other?.bare ?? 0),
        });
      }
    }
    return found;
  }
}

/** Days for which people stay below after a flare. */
const FLARE_DAYS = 5;
/** Depths of a storm at which people begin to stay in, and at which nobody goes out (invented). */
const STORM_KEEPS_IN = [1, 4] as const;
/** Share of the usual walks in a serious outbreak (invented). */
const OUTBREAK_WALKS = 0.4;

/**
 * Share of those who would be outside on an ordinary day and go out on this one. `outsideShare` of
 * the site says how much of the usual time outside the rays of a giant leave.
 */
export function outdoorsOn(state: ColonyState, day: number, outsideShare = 1): number {
  if (outsideShare < LIFE_BELOW) return 0;
  let share = outsideShare * (1 - smoothstep(...STORM_KEEPS_IN, stormDepthOn(state, day)));
  let outbreak = false;
  for (const event of state.log) {
    if (event.day > day) break;
    // Below thick air, a flare harms only machines.
    if (day < event.day + FLARE_DAYS && FLARES_THAT_KEEP_IN.includes(event.text)) return 0;
    if (event.kind === 'outbreak') outbreak = event.weight >= 2;
    if (event.kind === 'outbreak-ended') outbreak = false;
  }
  if (outbreak) share *= OUTBREAK_WALKS;
  return share;
}
