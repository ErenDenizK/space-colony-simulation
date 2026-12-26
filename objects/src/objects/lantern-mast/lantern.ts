/**
 * The lantern of both masts: a lens in a cage under a hood. Nothing burns in this air, so what shines
 * is a lamp from the ship. The hood reaches lower on the side that the spray comes from.
 */
import { Color, Vector3 } from 'three';
import { blend, PALETTE, shade } from '../../kit/palette';
import { oldSteel, SEA, type SeaPlace, tube } from '../../kit/sea';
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

const SIDES = 18;
/** Where somebody once ran a pole into the rim, as an angle from +x toward +z. */
const DENT = 0.3;
/** Where the sheet of the hood laps over itself. */
const SEAM = 2.2;

/** A place on the hood, on one of its rows. */
function onHood({ center, size }: LanternAt, place: SeaPlace, row: number, angle: number): Vector3 {
  const [radius, height] = HOOD[row]!;
  const way = new Vector3(Math.cos(angle), 0, Math.sin(angle));
  const isRim = row > 2 && row < 8;
  // The rim hangs lower toward the wind.
  const lower = isRim ? 0.055 * smoothstep(0, 1, way.dot(place.windward)) : 0;
  const off = Math.atan2(Math.sin(angle - DENT), Math.cos(angle - DENT));
  const dent = isRim ? 0.05 * Math.exp(-((off / 0.4) ** 2)) : 0;
  return center
    .clone()
    .addScaledVector(way, (radius - dent) * size)
    .add(new Vector3(0, (height - lower + 0.4 * dent) * size, 0));
}

function addHood(parts: PartBin, lantern: LanternAt, place: SeaPlace): void {
  const loops = HOOD.map((_, row) =>
    Array.from({ length: SIDES }, (_unused, i) =>
      onHood(lantern, place, row, (i / SIDES) * Math.PI * 2),
    ),
  );
  const inside = blend(PALETTE.linen, SEA.magnesium, 0.4);
  const bare = shade(SEA.magnesium, 0.7);
  parts.add('cast', loftLoops(loops, { capStart: true, capEnd: true }), (_at, _normal, index) => {
    // Each step between two rings has corners of its own.
    const row = Math.floor(index / (2 * SIDES));
    if (row >= INSIDE_FROM - 1) return inside;
    // Spray dries on the weather side and runs down from there in stripes.
    const angle = ((index % SIDES) / SIDES) * Math.PI * 2;
    const way = new Vector3(Math.cos(angle), 0, Math.sin(angle));
    const stripe = [1, 0.25, 0.8, 0.45][(index % SIDES) % 4]!;
    return blend(bare, SEA.salt, 0.85 * stripe * smoothstep(-0.1, 0.75, way.dot(place.windward)));
  });
  addSeam(parts, lantern, place);
}

/** The hood is a sheet that somebody rolled to a cone. Its edges lap over each other. */
function addSeam(parts: PartBin, lantern: LanternAt, place: SeaPlace): void {
  const { center, size } = lantern;
  const loops = [1, 2, 3, 4].map((row) => {
    const at = onHood(lantern, place, row, SEAM);
    const out = at.clone().sub(center).setY(0).normalize();
    const across = new Vector3(-out.z, 0, out.x);
    const spot = (aside: number, high: number): Vector3 =>
      at
        .clone()
        .addScaledVector(across, aside * size)
        .addScaledVector(out, high * size * 0.6)
        .add(new Vector3(0, high * size * 0.8, 0));
    return [spot(-0.013, -0.006), spot(-0.013, 0.006), spot(0.013, 0.006), spot(0.013, -0.006)];
  });
  parts.add('cast', loftLoops(loops, { capStart: true, capEnd: true }), shade(SEA.magnesium, 0.52));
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
      [LENS.radius, low + belt * 0.5],
      [LENS.radius * 0.86, low + belt - 0.004],
    );
  }
  outline.push([0.01, LENS.half]);
  const scaled = outline.map(([r, y]) => [r * size, y * size] as const);
  parts.add('flame', turned(scaled, at, 12), LIGHT);
  for (const share of [1, 2]) {
    const y = (-LENS.half + share * belt) * size;
    const ring: Ring[] = [
      [LENS.radius * 0.8 * size, y - 0.008 * size],
      [LENS.radius * 1.03 * size, y - 0.006 * size],
      [LENS.radius * 1.03 * size, y + 0.006 * size],
      [LENS.radius * 0.8 * size, y + 0.008 * size],
    ];
    parts.add('steel', turned(ring, at, 12), SEA.steel);
  }
}

/** Bars that keep a rope or an elbow off the lens. They meet below it, so that light still falls down. */
function addCage(parts: PartBin, { center, size, bars }: LanternAt): void {
  const metal = shade(SEA.magnesium, 0.82);
  const spot = (angle: number, radius: number, y: number): Vector3 =>
    center
      .clone()
      .add(new Vector3(Math.cos(angle) * radius, y, Math.sin(angle) * radius).multiplyScalar(size));
  const ring = [
    [0.106, -0.12],
    [0.13, -0.12],
    [0.13, -0.102],
    [0.106, -0.102],
    [0.106, -0.12],
  ].map(([radius = 0, y = 0]) =>
    Array.from({ length: 14 }, (_, i) => spot((i / 14) * Math.PI * 2, radius, y)),
  );
  parts.add('cast', loftLoops(ring), metal);
  for (let i = 0; i < bars; i += 1) {
    const angle = ((i + 0.5) / bars) * Math.PI * 2;
    const bar = [
      spot(angle, 0.108, 0.16),
      spot(angle, LENS.cage + 0.004, 0),
      spot(angle, 0.116, -0.112),
      spot(angle, 0.07, -0.15),
      spot(angle, 0, -0.162),
    ];
    parts.add('cast', tube(bar, 0.0078 * size, 5), metal);
  }
  parts.add(
    'cast',
    button(spot(0, 0, -LANTERN_FOOT), new Vector3(0, 1, 0), 0.024 * size, 0.02 * size, 8),
    metal,
  );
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
