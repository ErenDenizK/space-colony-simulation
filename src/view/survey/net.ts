/** The net of streets, and the shortest way over it from one place to another. */

import { apart, lengthOf, nearestOn, placeAlong, spotsIn, type Spot } from './plane.ts';
import type { Street } from './survey.ts';

/** The end of a street that comes this close to another one leads into it, in meters. */
const JOINS_WITHIN = 9;
/** People cut a corner by so many meters before and after it. */
const CUT = 3.2;
/** Turns smaller than this are no corners, in radians. */
const STRAIGHT = 0.2;

interface Node {
  at: Spot;
  next: { to: number; long: number }[];
}

export class Net {
  private readonly nodes: Node[] = [];
  /** For each street, its line and the numbers of its nodes by how far along they lie. */
  private readonly streets: {
    name: string;
    line: Spot[];
    stops: { along: number; node: number }[];
  }[];

  constructor(streets: readonly Street[]) {
    const lines = streets.map(({ name, line }) => ({ name, line: spotsIn(line) }));
    const stops = lines.map(({ line }) => {
      let along = 0;
      return line.map((at, i) => {
        along += i === 0 ? 0 : apart(line[i - 1]!, at);
        return { along, at };
      });
    });
    /** Where two streets meet, as places on both of them. */
    const joints: { one: number; alongOne: number; other: number; alongOther: number }[] = [];
    lines.forEach(({ line }, one) =>
      lines.forEach(({ line: against }, other) => {
        if (one === other) return;
        if (one < other)
          for (const [alongOne, alongOther] of crossingsOf(line, against))
            joints.push({ one, alongOne, other, alongOther });
        for (const [end, alongOne] of [
          [line[0]!, 0],
          [line.at(-1)!, lengthOf(line)],
        ] as const) {
          const { along: alongOther, away } = nearestOn(against, end);
          const isKnown = joints.some(
            (joint) =>
              (joint.one === one &&
                joint.other === other &&
                Math.abs(joint.alongOne - alongOne) < JOINS_WITHIN) ||
              (joint.one === other &&
                joint.other === one &&
                Math.abs(joint.alongOther - alongOne) < JOINS_WITHIN),
          );
          if (away < JOINS_WITHIN && !isKnown) joints.push({ one, alongOne, other, alongOther });
        }
      }),
    );
    this.streets = lines.map(({ name, line }, i) => {
      const all = [
        ...stops[i]!,
        ...joints.flatMap(({ one, alongOne, other, alongOther }) =>
          [[one, alongOne] as const, [other, alongOther] as const].flatMap(([street, along]) =>
            street === i ? [{ along, at: placeAlong(line, along).at }] : [],
          ),
        ),
      ].sort((a, b) => a.along - b.along);
      const known = all.filter(({ along }, k) => k === 0 || along - all[k - 1]!.along > 1e-6);
      return {
        name,
        line,
        stops: known.map(({ along, at }) => ({
          along,
          node: this.nodes.push({ at, next: [] }) - 1,
        })),
      };
    });
    for (const { stops: own } of this.streets)
      own.forEach(({ node }, i) => i > 0 && this.link(own[i - 1]!.node, node));
    for (const { one, alongOne, other, alongOther } of joints)
      this.link(this.stopAt(one, alongOne), this.stopAt(other, alongOther));
  }

  private link(a: number, b: number): void {
    if (a === b) return;
    const long = apart(this.nodes[a]!.at, this.nodes[b]!.at);
    this.nodes[a]!.next.push({ to: b, long });
    this.nodes[b]!.next.push({ to: a, long });
  }

  private stopAt(street: number, along: number): number {
    const { stops } = this.streets[street]!;
    return stops.reduce((best, stop) =>
      Math.abs(stop.along - along) < Math.abs(best.along - along) ? stop : best,
    ).node;
  }

  /** The nearest place on one of these streets, or on any street. */
  nearest(place: Spot, names?: ReadonlySet<string>): { street: string; at: Spot; away: number } {
    const all = this.streets
      .filter(({ name }) => !names || names.has(name))
      .map(({ name, line }) => ({ street: name, ...nearestOn(line, place) }));
    if (all.length === 0) throw new Error('There is no such street.');
    return all.reduce((best, one) => (one.away < best.away ? one : best));
  }

  /**
   * The shortest way from one place to another: straight to the nearest street, or to the one with a
   * name, over the net, and straight to the goal. What lies `before` it comes first, such as a gate
   * that people leave straight ahead.
   */
  between(
    [from, fromStreet]: readonly [Spot, (string | undefined)?],
    [to, toStreet]: readonly [Spot, (string | undefined)?],
    before: readonly Spot[] = [],
  ): Spot[] {
    const [enter, leave] = [this.onto(from, fromStreet), this.onto(to, toStreet)];
    const total = new Map<number, number>();
    const cameFrom = new Map<number, number>();
    const open = new Map<number, number>();
    for (const { node, long } of enter.ends) {
      total.set(node, long);
      open.set(node, long);
    }
    const isSameStreet = enter.street === leave.street;
    let best = isSameStreet ? Math.abs(enter.along - leave.along) : Infinity;
    let last: number | null = null;
    while (open.size > 0) {
      let [at, least] = [-1, Infinity];
      for (const [node, long] of open) if (long < least) [at, least] = [node, long];
      open.delete(at);
      if (least >= best) break;
      const goal = leave.ends.find(({ node }) => node === at);
      if (goal && least + goal.long < best) [best, last] = [least + goal.long, at];
      for (const { to: next, long } of this.nodes[at]!.next) {
        const sum = least + long;
        if (sum >= (total.get(next) ?? Infinity)) continue;
        total.set(next, sum);
        cameFrom.set(next, at);
        open.set(next, sum);
      }
    }
    if (best === Infinity) throw new Error('No street leads there.');
    const middle: Spot[] = [];
    if (last === null) {
      const { stops } = this.streets.find(({ name }) => name === enter.street)!;
      const [low, high] = [Math.min(enter.along, leave.along), Math.max(enter.along, leave.along)];
      const passed = stops.filter(({ along }) => along > low && along < high);
      if (enter.along > leave.along) passed.reverse();
      middle.push(...passed.map(({ node }) => this.nodes[node]!.at));
    } else
      for (let at: number | undefined = last; at !== undefined; at = cameFrom.get(at))
        middle.unshift(this.nodes[at]!.at);
    return rounded(tidied([...before, from, enter.at, ...middle, leave.at, to]));
  }

  /** Where somebody comes onto a street, and the nodes to both sides of it there. */
  private onto(
    place: Spot,
    name?: string,
  ): { street: string; along: number; at: Spot; ends: { node: number; long: number }[] } {
    const street = name ?? this.nearest(place).street;
    const { line, stops } = this.streets.find((one) => one.name === street)!;
    const { at, along } = nearestOn(line, place);
    const after = stops.findIndex((stop) => stop.along >= along - 1e-9);
    const ends = [stops[after - 1], stops[after]].flatMap((stop) =>
      stop ? [{ node: stop.node, long: Math.abs(stop.along - along) }] : [],
    );
    return { street, along, at, ends };
  }
}

/** Where two lines cross, in meters along each of them. */
function crossingsOf(a: readonly Spot[], b: readonly Spot[]): [number, number][] {
  const found: [number, number][] = [];
  let alongA = 0;
  for (let i = 1; i < a.length; i += 1) {
    const [p, q] = [a[i - 1]!, a[i]!];
    const longA = apart(p, q);
    let alongB = 0;
    for (let k = 1; k < b.length; k += 1) {
      const [r, s] = [b[k - 1]!, b[k]!];
      const longB = apart(r, s);
      const [ax, az, bx, bz] = [q[0] - p[0], q[1] - p[1], s[0] - r[0], s[1] - r[1]];
      const cross = ax * bz - az * bx;
      if (Math.abs(cross) > 1e-9) {
        const t = ((r[0] - p[0]) * bz - (r[1] - p[1]) * bx) / cross;
        const u = ((r[0] - p[0]) * az - (r[1] - p[1]) * ax) / cross;
        if (t >= 0 && t < 1 && u >= 0 && u < 1)
          found.push([alongA + t * longA, alongB + u * longB]);
      }
      alongB += longB;
    }
    alongA += longA;
  }
  return found;
}

/** The same line without corners on the same spot, and without steps back. */
function tidied(line: readonly Spot[]): Spot[] {
  const out: Spot[] = [];
  for (const spot of line) if (!out.length || apart(out.at(-1)!, spot) > 0.05) out.push(spot);
  return out;
}

/** The same way with round corners, because nobody turns on the spot. */
function rounded(line: readonly Spot[]): Spot[] {
  return line.flatMap((at, i): Spot[] => {
    const [before, after] = [line[i - 1], line[i + 1]];
    if (!before || !after) return [at];
    const turn =
      Math.atan2(after[0] - at[0], after[1] - at[1]) -
      Math.atan2(at[0] - before[0], at[1] - before[1]);
    if (Math.abs(Math.atan2(Math.sin(turn), Math.cos(turn))) < STRAIGHT) return [at];
    const toward = (to: Spot): Spot => {
      const share = Math.min(CUT / Math.max(1e-9, apart(at, to)), 0.45);
      return [at[0] + (to[0] - at[0]) * share, at[1] + (to[1] - at[1]) * share];
    };
    const [a, b] = [toward(before), toward(after)];
    const middle: Spot = [(a[0] + 2 * at[0] + b[0]) / 4, (a[1] + 2 * at[1] + b[1]) / 4];
    return [a, middle, b];
  });
}
