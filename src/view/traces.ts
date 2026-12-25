/**
 * Marks that people and wind leave in the ground around one house: steps, trodden ways, wheel
 * tracks, and drifts behind the walls.
 *
 * Everything follows from what the ground feels like. How many steps can still be seen depends on
 * how fast wind and falling dust wipe them out, and how deep they are on how far a boot sinks.
 */

import { clamp, lerp, smoothstep } from '../core/math.ts';
import type { Footing } from '../core/planet/footing.ts';
import { RandomStream } from '../core/random.ts';

/** Direction in which the wind blows, as x and z. The shaders use the same. */
export const WIND = [0.36, 0.933] as const;

/** Kinds of marks, as `TRACE_FRAGMENT` knows them. */
export const MARK = { boot: 0, way: 1, wheels: 2, drift: 3, berm: 4 } as const;

/** Someone in a suit takes steps of this length, in meters. */
const STRIDE = 0.62;
/** Half the distance between the left and the right foot, in meters. */
const APART = 0.13;
/** How often a day somebody walks to a home, counted once per way. */
const VISITS_PER_DAY = 14;
/** More steps on one way than this only trample each other. */
const MOST_PASSES = 14;
/** Where nothing wipes them out, steps lie so close that hardly any ground between them is whole. */
const MOST_KEPT = 34;
/** Height of the soil that people push against the foot of a wall to keep it tight, in meters. */
const PUSHED = 0.13;
/** Shallowest mark that is drawn, in meters. A hard sole leaves at least a scuff. */
const LEAST_DEPTH = 0.0022;

/** Loose snow keeps a wall of this height, in meters. */
const HELD = 0.12;

export interface HouseFoot {
  x: number;
  z: number;
  heading: number;
  width: number;
  depth: number;
  /** Middle of its large window along the front, from the middle of the house. */
  window: number;
  /** Middle of its door along the front. */
  door: number;
}

export interface TracePlan {
  /** x, z, heading, half the width of the square that holds the mark. */
  spots: Float32Array<ArrayBuffer>;
  /** Half its length, kind, depth in meters, a number that tells marks of one kind apart. */
  forms: Float32Array<ArrayBuffer>;
  /** Half the width and half the length of the mark itself. */
  sizes: Float32Array<ArrayBuffer>;
}

type Point = readonly [number, number];

/** How deep a mark stays, in meters. Loose snow slides back into a hole deeper than a hand. */
export function stepDepth({ sinkMillimeters }: Footing): number {
  const sink = sinkMillimeters / 1_000;
  return Math.max(LEAST_DEPTH, Math.min(sink, HELD) + 0.35 * Math.max(0, sink - HELD));
}

/** The square of ground that marks are planned for. */
export interface TraceArea {
  x: number;
  z: number;
  /** Half its width, in meters. */
  half: number;
}

/** Plans all marks within an area. Every way is a line of x and z. */
export function planTraces(
  house: HouseFoot,
  others: readonly HouseFoot[],
  ways: readonly { points: Float32Array; width: number }[],
  footing: Footing,
  area: TraceArea,
  key: string,
): TracePlan {
  const random = new RandomStream(key, 'traces');
  const spots: number[] = [];
  const forms: number[] = [];
  const sizes: number[] = [];
  const deep = stepDepth(footing);
  const { half } = area;
  const inReach = (x: number, z: number, more = 0): boolean =>
    Math.max(Math.abs(x - area.x), Math.abs(z - area.z)) < half + more;
  const add = (
    kind: number,
    x: number,
    z: number,
    heading: number,
    size: Point,
    room: number,
    depth: number,
  ): void => {
    if (!inReach(x, z, size[1] + room)) return;
    spots.push(x, z, heading, size[0] + room);
    forms.push(size[1] + room, kind, depth, random.uniform());
    sizes.push(size[0], size[1]);
  };
  const s = Math.sin(house.heading);
  const c = Math.cos(house.heading);
  const world = (right: number, ahead: number): Point => [
    house.x + c * right + s * ahead,
    house.z - s * right + c * ahead,
  ];
  const sunk = smoothstep(0.03, 0.15, deep);
  const wiped = clamp(footing.windReach - 0.6, 0, 1);

  /** One person walks along a line once and sinks to `depth` meters. */
  const walk = (line: readonly Point[], depth: number, aside: number): void => {
    let left = random.chance(0.5);
    let rest = random.between(0, STRIDE);
    for (let i = 1; i < line.length; i += 1) {
      const [ax, az] = line[i - 1]!;
      const [bx, bz] = line[i]!;
      const length = Math.hypot(bx - ax, bz - az);
      if (length < 1e-3) continue;
      const heading = Math.atan2(bx - ax, bz - az);
      const right: Point = [Math.cos(heading), -Math.sin(heading)];
      // Whoever sinks to the shin drags a furrow from step to step.
      if (sunk > 0.1)
        add(
          MARK.way,
          (ax + bx) / 2 + right[0] * aside,
          (az + bz) / 2 + right[1] * aside,
          heading,
          [0.17, length / 2],
          0.5,
          depth * 0.6 * sunk,
        );
      for (let at = rest; at < length; at += STRIDE * random.between(0.92, 1.08)) {
        rest = at + STRIDE - length;
        const off = aside + (left ? -APART : APART) + random.normal(0, 0.025);
        left = !left;
        add(
          MARK.boot,
          ax + ((bx - ax) * at) / length + right[0] * off,
          az + ((bz - az) * at) / length + right[1] * off,
          heading + (off < aside ? -0.13 : 0.13) + random.normal(0, 0.05),
          [0.058 + 0.04 * sunk, 0.158 + 0.06 * sunk],
          0.05 + 0.1 * sunk,
          depth * random.between(0.72, 1),
        );
      }
      rest = Math.max(0, rest);
    }
  };

  /** Bends a line gently, as nobody walks straight. */
  const bent = (from: Point, to: Point, by: number): Point[] => {
    const points: Point[] = [];
    const [dx, dz] = [to[0] - from[0], to[1] - from[1]];
    for (let i = 0; i <= 12; i += 1) {
      const t = i / 12;
      const off = by * Math.sin(Math.PI * t) + 0.25 * by * Math.sin(3 * Math.PI * t + by);
      points.push([from[0] + dx * t - dz * off, from[1] + dz * t + dx * off]);
    }
    return points;
  };

  // Wind blows loose ground against walls and leaves it in their lee.
  const blown =
    Math.max(footing.snow * (1 - 0.5 * footing.crusted), footing.loose * wiped) *
    smoothstep(0, 0.3, footing.windReach);
  if (blown > 0.05)
    for (const one of [house, ...others])
      add(
        MARK.drift,
        one.x,
        one.z,
        one.heading,
        [one.width / 2, one.depth / 2],
        6,
        0.34 * blown + 0.06,
      );

  // Where many walk, single steps vanish into a trodden way.
  const days = footing.printDays;
  const most = lerp(
    MOST_PASSES,
    MOST_KEPT,
    smoothstep(1e3, 1e6, days) * footing.holdsEdges * (1 - sunk),
  );
  const passes = Math.round(clamp(VISITS_PER_DAY * days, 2, most) * (1 - 0.6 * sunk));
  const trodden = smoothstep(0.5, 40, days);
  const packed = Math.min(deep * 0.62, 0.17);
  for (const { points, width } of ways) {
    const line: Point[] = [];
    for (let i = 0; i + 1 < points.length; i += 2) line.push([points[i]!, points[i + 1]!]);
    if (!line.some(([x, z]) => inReach(x, z, 2))) continue;
    const wheels = width > 2;
    for (let i = 1; i < line.length; i += 1) {
      const [ax, az] = line[i - 1]!;
      const [bx, bz] = line[i]!;
      const length = Math.hypot(bx - ax, bz - az);
      const heading = Math.atan2(bx - ax, bz - az);
      const middle: Point = [(ax + bx) / 2, (az + bz) / 2];
      if (trodden > 0.02)
        add(
          MARK.way,
          ...middle,
          heading,
          [width * 0.34, length / 2],
          width * 0.9,
          trodden * packed,
        );
      if (wheels) add(MARK.wheels, ...middle, heading, [0.95, length / 2], 0.4, deep * 0.7);
    }
    for (let pass = 0; pass < passes; pass += 1) {
      const age = (pass + random.uniform()) / passes;
      walk(
        random.chance(0.5) ? line : [...line].reverse(),
        // On a way that others have packed, a boot goes only a little deeper.
        lerp(deep, Math.min(deep, 1.25 * packed), trodden) * (1 - age * (0.75 * wiped + 0.1)),
        random.normal(0, width * (0.12 + 0.1 * trodden)),
      );
    }
  }

  // Somebody came to the window, stood there, and went to the door.
  const front = house.depth / 2;
  const at = house.window;
  const stand = world(at + 0.35, front + 1.45);
  walk(bent(world(at + 3.4, front + half), world(at + 0.4, front + 1.75), 0.06), deep, 0);
  walk(bent(world(at - 4.6, front + half), world(at + 0.3, front + 1.8), -0.13), deep, 0);
  for (const side of [-1, 1])
    add(
      MARK.boot,
      stand[0] + c * side * 0.15,
      stand[1] - s * side * 0.15,
      house.heading + Math.PI + side * 0.12,
      [0.058 + 0.05 * sunk, 0.158 + 0.06 * sunk],
      0.05 + 0.1 * sunk,
      deep,
    );
  walk(bent(world(at + 0.7, front + 1.6), world(house.door, front + 1.8), -0.12), deep, 0);

  // Others crossed here some time. The slower the ground forgets, the more of them are left.
  // Through deep snow, people keep to the way that is there.
  const strays = Math.round(clamp(1.5 + 2.6 * Math.log10(1 + days * 4), 1, 16) * (1 - 0.94 * sunk));
  for (let i = 0; i < strays; i += 1) {
    const age = i / strays;
    const from = random.between(0, 2 * Math.PI);
    const to = from + Math.PI + random.normal(0, 0.8);
    const edge = half * 1.5;
    const past = random.between(2.5, half) * (random.chance(0.75) ? 1 : -1);
    const by = world(random.normal(0, 3), past);
    const ends = [from, to].map((angle): Point => [
      by[0] + Math.cos(angle) * edge,
      by[1] + Math.sin(angle) * edge,
    ]);
    walk(
      [
        ...bent(ends[0]!, by, random.normal(0, 0.12)),
        ...bent(by, ends[1]!, random.normal(0, 0.12)),
      ],
      deep * (1 - age * (0.8 * wiped + 0.15)),
      0,
    );
  }
  // Walls stand in the ground: people push soil against them, and it slumps.
  for (const one of [house, ...others])
    add(
      MARK.berm,
      one.x,
      one.z,
      one.heading,
      [one.width / 2, one.depth / 2],
      2.2,
      PUSHED * (1 - 0.6 * footing.frozen * footing.crusted),
    );

  return {
    spots: Float32Array.from(spots),
    forms: Float32Array.from(forms),
    sizes: Float32Array.from(sizes),
  };
}
