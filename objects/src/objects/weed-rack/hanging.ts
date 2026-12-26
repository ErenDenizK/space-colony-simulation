/**
 * Weed on the rack. Fresh straps hang one by one, folded over the cane like towels, because what lies
 * two deep rots before it dries. A split cane on top keeps the wind from taking them. Only what is
 * finished is tied into sheaves, and waits for the sack.
 */
import { Vector3 } from 'three';
import { SEA, tube } from '../../kit/sea';
import { gridSurface, lerp, loftLoops, type PartBin } from '../../kit/shapes';
import { CANES, knot, POLE, v3 } from './frame';
import { blade, bladder, weedTone } from './kelp';

/** The way the wind goes. The rack stands in a corner that lies in the lee, with +z away from it. */
const LEEWARD = v3(0.3, 0, 0.95).normalize();

/** From one place along a cane to another, in meters, and how many straps hang there. */
export type Stretch = readonly [from: number, to: number, count: number];

export interface Load {
  /** Index of the cane in `CANES`. */
  cane: number;
  /** 0 just out of the water, 1 ready for the sack. Wet weed is heavy, and dry weed flies. */
  dry: number;
  /** How far the longest straps hang down. */
  long: number;
  straps?: readonly Stretch[];
  /** Where sheaves of finished weed hang. */
  sheaves?: readonly number[];
  /** Where somebody has taken a sheaf. Only its cord is left. */
  cords?: readonly number[];
  /** Where one strap has slipped until nearly all of it hangs on one side. */
  slipped?: number;
}

/** How the wind moves all that hangs from one cane. Neighbors swing together, so none cuts another. */
interface Swing {
  lean: number;
  phase: number;
}

interface Strap {
  x: number;
  /** Length on one side of the cane, and which side: 1 is to leeward. */
  long: number;
  side: 1 | -1;
  /** Straps that overlap lie in layers. */
  layer: number;
  width: number;
  dry: number;
}

/** Meters from one point of a hanging strap to the next. */
const STEP = 0.19;

/** From the top of the cane over its side and down. Whatever hangs lower leans farther. */
function pathOf({ x, long, side, layer }: Strap, cane: number, swing: Swing): Vector3[] {
  const { y, z } = CANES[cane]!;
  const out = POLE + 0.007 + 0.011 * layer;
  const path = [
    v3(x, y + out, z),
    v3(x, y + out * 0.6, z + side * out * 0.8),
    v3(x, y - 0.03, z + side * (out + 0.004)),
  ];
  const steps = Math.max(2, Math.round(long / STEP));
  for (let i = 1; i <= steps; i += 1) {
    const down = (i / steps) * long;
    const angle =
      swing.lean * (0.25 + 0.95 * down) + 0.07 * Math.sin(swing.phase + 1.9 * x + 4.4 * down);
    const step = LEEWARD.clone()
      .multiplyScalar(Math.sin(angle))
      .add(v3(0, -Math.cos(angle), 0))
      .multiplyScalar(long / steps);
    path.push(path.at(-1)!.clone().add(step));
  }
  return path;
}

function addStrap(
  weed: PartBin,
  strap: Strap,
  cane: number,
  swing: Swing,
  random: () => number,
): void {
  const { side, width, dry } = strap;
  const path = pathOf(strap, cane, swing);
  const twist = lerp(-0.5, 0.5, random());
  blade(
    weed,
    { path, facing: v3(0, 0.7, side), width, dry, ruffle: 0.017 + 0.008 * dry, twist, neck: 0.85 },
    random,
  );
  if (side < 0 || random() > 0.13) return;
  // A bladder grows at the edge, where the strap once began.
  const [from, to] = [path[3]!, path[4] ?? path[3]!];
  const at = from
    .clone()
    .lerp(to, 0.4)
    .add(v3(width * 0.55, 0, 0.004));
  const tone = weedTone(Math.min(1, dry + 0.2), 0.8);
  bladder(weed, at, v3(0, -1, 0.1), lerp(0.013, 0.019, random()), tone);
}

/** A split cane that lies on top of the folds, tied down at its ends and in between. */
function addBatten(parts: PartBin, cane: number, from: number, to: number): void {
  const { y, z } = CANES[cane]!;
  const high = y + POLE + 0.031;
  const line = [v3(from - 0.07, high, z), v3(to + 0.07, high, z)];
  parts.add('wood', tube(line, 0.0115, 5), SEA.oldBamboo);
  const ties = Math.max(1, Math.round((to - from) / 0.95));
  for (let i = 0; i <= ties; i += 1) {
    const x = lerp(from - 0.045, to + 0.045, i / ties);
    knot(parts, v3(x, y + 0.012, z), v3(1, 0, 0), POLE + 0.021, 0.024, SEA.rope);
  }
}

function addStretch(
  parts: PartBin,
  weed: PartBin,
  { cane, dry, long }: Load,
  [from, to, count]: Stretch,
  swing: Swing,
  random: () => number,
): void {
  addBatten(parts, cane, from, to);
  const step = (to - from) / Math.max(1, count - 1);
  for (let i = 0; i < count; i += 1) {
    const x = from + i * step + lerp(-0.3, 0.3, random()) * step;
    // Weed shrinks as it dries.
    const width = lerp(0.046, 0.07, random()) * lerp(1.05, 0.8, dry);
    const own = Math.min(1, Math.max(0, dry + lerp(-0.16, 0.16, random())));
    // Whoever folds a strap does not measure it, but no end may touch the deck.
    const share = lerp(-0.13, 0.13, random());
    const whole = long * lerp(0.74, 0.88, random());
    for (const side of [1, -1] as const)
      addStrap(
        weed,
        { x, long: whole * (1 + side * share), side, layer: i % 3, width, dry: own },
        cane,
        swing,
        random,
      );
  }
}

/** A cord around what is folded over the cane. Each gets the same knot, so that a hand opens it unseen. */
function addTie(parts: PartBin, x: number, y: number, z: number, wide: number): void {
  const ring = (grown: number, high: number): Vector3[] =>
    Array.from({ length: 8 }, (_, k) => {
      const angle = ((k + 0.5) / 8) * Math.PI * 2;
      const [c, s] = [Math.cos(angle), Math.sin(angle)];
      return v3(
        x + Math.sign(c) * Math.abs(c) ** 0.7 * (wide * 0.5 + grown),
        y + high,
        z + Math.sign(s) * Math.abs(s) ** 0.7 * (POLE + 0.036 + grown),
      );
    });
  parts.add(
    'rope',
    loftLoops([ring(0.003, 0.018), ring(0.011, 0), ring(0.003, -0.018)], {
      capStart: true,
      capEnd: true,
    }),
    SEA.rope,
  );
}

/** Finished weed: a handful of straps, folded once, tied below the cane, and as light as paper. */
function addSheaf(
  parts: PartBin,
  weed: PartBin,
  x: number,
  { cane, long }: Load,
  swing: Swing,
  random: () => number,
): void {
  const { y, z } = CANES[cane]!;
  const wide = 0.128;
  for (let i = 0; i < 3; i += 1)
    for (const side of [1, -1] as const)
      addStrap(
        weed,
        {
          x: x + (i - 1) * 0.03,
          long: Math.min(long, 0.5) * lerp(0.82, 1, random()),
          side,
          layer: (i + 1) % 2,
          width: 0.062,
          dry: lerp(0.88, 1, random()),
        },
        cane,
        swing,
        random,
      );
  addTie(parts, x, y - 0.075, z, wide);
}

function addCord(parts: PartBin, x: number, cane: number, random: () => number): void {
  const { y, z } = CANES[cane]!;
  knot(parts, v3(x, y, z), v3(1, 0, 0), POLE + 0.009, 0.03, SEA.rope);
  const end = v3(x + 0.03, y - POLE - lerp(0.1, 0.2, random()), z + 0.05);
  const tail = [v3(x, y - POLE - 0.004, z), v3(x + 0.004, y - POLE - 0.06, z + 0.012), end].map(
    (p) =>
      [
        [-0.006, 0],
        [0, 0.007],
        [0.006, 0],
        [0, -0.007],
      ].map(([dx, dz]) => p.clone().add(v3(dx!, 0, dz!))),
  );
  parts.add('rope', gridSurface(tail, { closed: true }), SEA.rope);
}

export function hang(parts: PartBin, weed: PartBin, load: Load, random: () => number): void {
  const { cane, dry, straps = [], sheaves = [], cords = [], slipped } = load;
  const swing = { lean: lerp(0.07, 0.34, dry), phase: random() * 6 };
  for (const stretch of straps) addStretch(parts, weed, load, stretch, swing, random);
  for (const x of sheaves) addSheaf(parts, weed, x, load, swing, random);
  for (const x of cords) addCord(parts, x, cane, random);
  if (slipped === undefined) return;
  const one = { x: slipped, layer: 0, width: 0.066, dry };
  addStrap(weed, { ...one, long: 1.17, side: 1 }, cane, swing, random);
  addStrap(weed, { ...one, long: 0.16, side: -1 }, cane, swing, random);
}
