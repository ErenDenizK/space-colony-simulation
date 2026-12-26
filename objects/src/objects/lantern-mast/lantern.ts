/**
 * The lantern of both masts: a lens in a cage under a hood. Nothing burns in this air, so what shines
 * is a lamp from the ship. The hood reaches lower on the side that the spray comes from.
 */
import { Color, Vector3 } from 'three';
import { blend, PALETTE, shade } from '../../kit/palette';
import { oldSteel, SEA, seaworn, type SeaPlace, tube } from '../../kit/sea';
import { button, loftLoops, type PartBin, rod, smoothstep, turned } from '../../kit/shapes';

export const LIGHT = new Color(1, 0.7, 0.36);

export interface LanternAt {
  /** Middle of the light. */
  center: Vector3;
  /** 1 for the lamp of a way, more for one that must be seen far out. */
  size: number;
  /** Number of bars in the cage. */
  bars: number;
}

type Ring = readonly [radius: number, height: number];

/** Radius of the lens, half its height, and radius of the ring in which the bars of the cage stand. */
const LENS = { radius: 0.08, half: 0.105, cage: 0.112 };
/** The hood from its top to its rim, and back inside. */
const HOOD: readonly Ring[] = [
  [0.026, 0.268],
  [0.05, 0.25],
  [0.098, 0.208],
  [0.168, 0.138],
  [0.202, 0.096],
  [0.202, 0.086],
  [0.19, 0.086],
  [0.155, 0.13],
  [0.088, 0.142],
];
const INSIDE_FROM = 6;

/** Highest point of the hood above the middle of the light, for a lantern of size 1. */
export const HOOD_TOP = 0.268;
/** Lowest point of the lantern below the middle of the light. */
export const LANTERN_FOOT = 0.17;

function addHood(parts: PartBin, { center, size }: LanternAt, place: SeaPlace): void {
  const sides = 18;
  const loops = HOOD.map(([radius, height], row) =>
    Array.from({ length: sides }, (_, i) => {
      const angle = (i / sides) * Math.PI * 2;
      const way = new Vector3(Math.cos(angle), 0, Math.sin(angle));
      // The rim hangs lower toward the wind.
      const lower = row > 2 && row < 8 ? 0.055 * smoothstep(0, 1, way.dot(place.windward)) : 0;
      return center
        .clone()
        .addScaledVector(way, radius * size)
        .add(new Vector3(0, (height - lower) * size, 0));
    }),
  );
  const metal = seaworn(SEA.magnesium, place);
  const inside = blend(PALETTE.linen, SEA.magnesium, 0.4);
  parts.add(
    'cast',
    loftLoops(loops, { capStart: true, capEnd: true }),
    (position, normal, index) => {
      // Each step between two rings has corners of its own.
      const isInside = Math.floor(index / (2 * sides)) >= INSIDE_FROM - 1;
      if (isInside) return inside;
      return typeof metal === 'function' ? metal(position, normal, index) : metal;
    },
  );
}

/** The lens is three belts of glass, each thickest in its middle, with a thin ring between them. */
function addLens(parts: PartBin, { center, size }: LanternAt): void {
  const at = center.toArray();
  const belt = (2 * LENS.half) / 3;
  const outline: Ring[] = [[0.01, -LENS.half]];
  for (let i = 0; i < 3; i += 1) {
    const low = -LENS.half + i * belt;
    outline.push(
      [LENS.radius * 0.86, low + 0.004],
      [LENS.radius, low + belt * 0.36],
      [LENS.radius, low + belt * 0.64],
      [LENS.radius * 0.86, low + belt - 0.004],
    );
  }
  outline.push([0.01, LENS.half]);
  const scaled = outline.map(([r, y]) => [r * size, y * size] as const);
  parts.add('flame', turned(scaled, at, 14), LIGHT);
  for (const share of [1, 2]) {
    const y = (-LENS.half + share * belt) * size;
    const ring: Ring[] = [
      [LENS.radius * 0.8 * size, y - 0.008 * size],
      [LENS.radius * 1.03 * size, y - 0.006 * size],
      [LENS.radius * 1.03 * size, y + 0.006 * size],
      [LENS.radius * 0.8 * size, y + 0.008 * size],
    ];
    parts.add('steel', turned(ring, at, 14), SEA.steel);
  }
}

function addCage(parts: PartBin, { center, size, bars }: LanternAt): void {
  const at = center.toArray();
  const metal = shade(SEA.magnesium, 0.82);
  const cup: Ring[] = [
    [0.03, -LANTERN_FOOT],
    [0.06, -0.162],
    [0.125, -0.128],
    [0.13, -0.116],
    [0.126, -0.104],
    [0.07, -0.1],
  ];
  parts.add(
    'cast',
    turned(
      cup.map(([r, y]) => [r * size, y * size]),
      at,
      16,
    ),
    metal,
  );
  for (let i = 0; i < bars; i += 1) {
    const angle = ((i + 0.5) / bars) * Math.PI * 2;
    const way = new Vector3(Math.cos(angle), 0, Math.sin(angle));
    const spot = (radius: number, y: number): Vector3 =>
      center
        .clone()
        .addScaledVector(way, radius * size)
        .add(new Vector3(0, y * size, 0));
    const bar = [spot(0.114, -0.112), spot(LENS.cage + 0.004, 0), spot(0.108, 0.16)];
    parts.add('cast', tube(bar, 0.0075 * size, 5), metal);
  }
}

/** Adds the lantern, with a steel eye on top of its hood. */
export function addLantern(parts: PartBin, lantern: LanternAt, place: SeaPlace): void {
  addHood(parts, lantern, place);
  addLens(parts, lantern);
  addCage(parts, lantern);
  const { center, size } = lantern;
  const top = center.clone().add(new Vector3(0, HOOD_TOP * size, 0));
  const eye = Array.from({ length: 9 }, (_, i) => {
    const angle = (i / 8) * Math.PI * 2 - Math.PI / 2;
    return top
      .clone()
      .add(new Vector3(0.024 * Math.cos(angle), 0.018 + 0.024 * Math.sin(angle), 0));
  });
  parts.add('steel', tube(eye, 0.007, 5), oldSteel);
}

/** A line with a toggle of wood that many hands have pulled. */
export function addPull(parts: PartBin, from: Vector3, length: number): void {
  const down = (y: number): Vector3 => from.clone().add(new Vector3(0, -y, 0));
  parts.add('rope', tube([down(0), down(length)], 0.0055, 5), SEA.oldRope);
  const grip = button(down(length + 0.06), new Vector3(0, 1, 0), 0.019, 0.075, 8);
  parts.add('wood', grip, PALETTE.accent);
}

/** A pole of bamboo. Its joints are rings of their own, because the page draws thin poles as plain tubes. */
export function addBamboo(
  parts: PartBin,
  from: Vector3,
  to: Vector3,
  { radius, joint, color }: { radius: number; joint: number; color: Color },
): void {
  parts.add('wood', rod(from, to, radius, 9), color);
  const way = to.clone().sub(from).normalize();
  const length = from.distanceTo(to);
  // The parts between two joints get longer toward the top.
  for (
    let along = joint * 0.7, i = 0;
    along < length - 0.1;
    along += joint * (1 + 0.05 * i), i += 1
  ) {
    const ring = button(from.clone().addScaledVector(way, along), way, radius * 1.13, 0.018, 9);
    parts.add('wood', ring, shade(color, 0.72));
  }
}
