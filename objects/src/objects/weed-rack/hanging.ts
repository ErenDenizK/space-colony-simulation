/** Weed on the rack, bundle by bundle: each is folded over the cane, tied once, and given room to dry. */
import { type Color, Vector3 } from 'three';
import { shade } from '../../kit/palette';
import { SEA } from '../../kit/sea';
import { gridSurface, lerp, loftLoops, type PartBin } from '../../kit/shapes';
import { CANES, HALF, knot, POLE, v3 } from './frame';
import { blade, bladder, holdfast, WEED, weedTone } from './kelp';

/** The way the wind goes. The rack stands in a corner that lies in the lee, with +z away from it. */
const LEEWARD = v3(0.38, 0, 0.92).normalize();

export interface Load {
  /** Index of the cane in `CANES`. */
  cane: number;
  /** From one place along the cane to another, in meters, and how many bundles hang there. */
  from: number;
  to: number;
  count: number;
  /** 0 just out of the water, 1 ready for the sack. Wet weed is heavy, and dry weed flies. */
  dry: number;
  /** Length of the longest blades. */
  long: number;
  /** Places, counted from 0, from which somebody has taken a bundle. Only its cord is left. */
  taken?: readonly number[];
}

/** The line of a blade that hangs in the wind: it leans more, the farther it is from its cord. */
function hung(
  start: Vector3,
  long: number,
  lean: number,
  aside: number,
  steps: number,
  phase: number,
): Vector3[] {
  const path = [start.clone()];
  for (let i = 1; i <= steps; i += 1) {
    const share = i / steps;
    const angle = lean * (0.35 + 1.0 * share) + 0.1 * Math.sin(phase + share * 5);
    const step = LEEWARD.clone()
      .multiplyScalar(Math.sin(angle))
      .add(v3(aside * (1.25 - share), -Math.cos(angle), 0))
      .normalize()
      .multiplyScalar(long / steps);
    path.push(path.at(-1)!.clone().add(step));
  }
  return path;
}

/** The stems, side by side over the cane, down to the cord on one side and to the holdfast on the other. */
function addStems(
  parts: PartBin,
  x: number,
  y: number,
  z: number,
  wide: number,
  tone: Color,
): void {
  const r = POLE + 0.004;
  const line = [
    [-r - 0.004, -0.13],
    [-r - 0.004, -0.045],
    [-r * 0.85, r * 0.5],
    [0, r * 1.08],
    [r * 0.85, r * 0.5],
    [r + 0.006, -0.05],
    [r + 0.008, -0.12],
  ] as const;
  const columns = [-1, -0.55, 0, 0.55, 1];
  const rows = line.map(([dz, dy], i) => {
    const way = v3(0, dy + 0.05, dz).normalize();
    const pinched = i === 1 || i === 5 ? 0.72 : 1;
    return columns.map((u, k) =>
      v3(x + (u * wide * pinched) / 2, y + dy, z + dz).addScaledVector(
        way,
        k % 2 === 1 ? 0.014 : 0.002,
      ),
    );
  });
  parts.add(WEED, gridSurface(rows, { flip: true }), (_p, _n, index) =>
    shade(tone, (index % 5) % 2 === 1 ? 1.12 : 0.55),
  );
  const inside = [rows[0]!, rows[1]!, rows[2]!].map((row) =>
    [row[0]!, row[4]!].map((p) => p.clone().add(v3(0, 0, 0.003))),
  );
  parts.add(WEED, gridSurface(inside), shade(tone, 0.6));
}

/** The cord below the cane. Every bundle gets the same one, with the same knot, so that a hand opens it unseen. */
function addTie(parts: PartBin, x: number, y: number, z: number, wide: number): void {
  const ring = (grown: number, high: number): Vector3[] =>
    Array.from({ length: 8 }, (_, k) => {
      const angle = ((k + 0.5) / 8) * Math.PI * 2;
      const [c, s] = [Math.cos(angle), Math.sin(angle)];
      return v3(
        x + Math.sign(c) * Math.abs(c) ** 0.7 * (wide * 0.38 + 0.008 + grown),
        y + high,
        z + Math.sign(s) * Math.abs(s) ** 0.7 * (POLE + 0.02 + grown),
      );
    });
  const loops = [ring(0.005, 0.02), ring(0.013, 0), ring(0.005, -0.02)];
  parts.add('rope', loftLoops(loops), SEA.rope);
}

function addBundle(
  parts: PartBin,
  weed: PartBin,
  x: number,
  load: Load,
  random: () => number,
): void {
  const { y, z } = CANES[load.cane]!;
  const dry = Math.min(1, Math.max(0, load.dry + lerp(-0.12, 0.12, random())));
  const tone = weedTone(dry, 0.45);
  const wide = lerp(0.095, 0.12, random());
  addStems(weed, x, y, z, wide, tone);
  addTie(parts, x, y - 0.056, z, wide);
  holdfast(
    weed,
    v3(x + lerp(-0.01, 0.01, random()), y - 0.158, z - POLE - 0.014),
    v3(0.1, -1, -0.25),
    0.05,
    shade(tone, 0.85),
  );
  const count = 4;
  const lone = random() < 0.4 ? 2 : -1;
  const lean = lerp(0.1, 0.44, dry);
  // Blades of one bundle swing together, the short ones on the lee side, so that none cuts through another.
  const [tug, sway] = [lerp(-0.05, 0.06, random()), random() * 6];
  for (let i = 0; i < count; i += 1) {
    const u = (i / (count - 1)) * 2 - 1;
    const isShort = i % 2 === 1;
    const long = load.long * lerp(0.78, 1, random()) * (isShort ? 0.74 : 1);
    const start = v3(x + u * wide * 0.4, y - 0.1, z + POLE + (isShort ? 0.044 : 0.002));
    const steps = long > 0.55 ? 7 : 6;
    const path = hung(
      start,
      long,
      lean + tug + (isShort ? 0.045 : 0),
      u * 0.24 + lerp(-0.07, 0.07, random()),
      steps,
      sway + 0.4 * u,
    );
    blade(
      weed,
      {
        path,
        facing: v3(u * 0.35, 0.1, 1).normalize(),
        // Weed shrinks as it dries.
        width: lerp(0.086, 0.12, random()) * lerp(1.08, 0.74, dry),
        dry,
        ruffle: 0.013 + 0.007 * dry,
        twist: u * lerp(0.05, 0.75, random()),
      },
      random,
    );
    // Never two at one height: from afar, a pair of them looks like eyes.
    if (i === 1 || i === lone) {
      const place = i === 1 ? 0 : 2;
      const down = path[place + 1]!.clone().sub(path[place]!);
      const at = path[place]!.clone()
        .addScaledVector(down, 0.55)
        .add(v3(0, 0, 0.014));
      bladder(weed, at, down, lerp(0.014, 0.02, random()), weedTone(Math.min(1, dry + 0.25), 0.9));
    }
  }
}

export function hang(parts: PartBin, weed: PartBin, load: Load, random: () => number): void {
  const { y, z } = CANES[load.cane]!;
  for (let i = 0; i < load.count; i += 1) {
    const share = load.count > 1 ? i / (load.count - 1) : 0.5;
    const x = Math.max(
      -HALF + 0.17,
      Math.min(HALF - 0.17, lerp(load.from, load.to, share) + lerp(-0.015, 0.015, random())),
    );
    if (!load.taken?.includes(i)) {
      addBundle(parts, weed, x, load, random);
      continue;
    }
    knot(parts, v3(x, y, z), v3(1, 0, 0), POLE + 0.009, 0.03, SEA.rope);
    const end = v3(x + 0.03, y - POLE - lerp(0.1, 0.2, random()), z + 0.05);
    const tail = [v3(x, y - POLE - 0.004, z), v3(x + 0.004, y - POLE - 0.06, z + 0.012), end].map(
      (p) => [
        p.clone().add(v3(-0.006, 0, 0)),
        p.clone().add(v3(0, 0, 0.007)),
        p.clone().add(v3(0.006, 0, 0)),
        p.clone().add(v3(0, 0, -0.007)),
      ],
    );
    parts.add('rope', gridSurface(tail, { closed: true }), SEA.rope);
  }
}
