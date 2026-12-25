import { Color, Vector3 } from 'three';
import { blend, PALETTE, shade } from '../../kit/palette';
import {
  gridSurface,
  lerp,
  orientOutward,
  type PartBin,
  rope,
  smoothstep,
  softBox,
} from '../../kit/shapes';
import { boxLoop, soilLip } from '../../kit/soft-parts';
import { CRATE } from './form';
import type { Airlock } from './traits';

/** One bag, filled at the place: as long as a forearm and a hand, and as heavy as one can lift. */
const BAG = { length: 0.63, depth: 0.36, height: 0.185 } as const;
const COURSE = BAG.height - 0.014;
const SNOW = new Color(0xdfe9ee);

interface Place {
  /** Middle of the bag along the deck, and the course it lies in. */
  z: number;
  course: number;
  /** Lies across the row, with its short end toward the deck. */
  isHeader?: boolean;
  /** Where the joint of the course below is, from the middle of the bag; it sags into it. */
  joint?: number;
  /** Bags lie on it, so its top is pressed flat. */
  isLoaded?: boolean;
}

/** The bank ends in a wall of bags on both sides of the deck: high on the left, low on the right. */
const FIRST = CRATE.front + 0.05 + BAG.length / 2;
const LEFT: readonly Place[] = [
  { z: FIRST, course: 0, isLoaded: true },
  { z: FIRST + 0.635, course: 0, isLoaded: true },
  { z: FIRST - 0.145, course: 1, isHeader: true, isLoaded: true },
  { z: FIRST + 0.355, course: 1, joint: -0.04, isLoaded: true },
  { z: FIRST + 0.02, course: 2, joint: 0.02 },
];
const RIGHT: readonly Place[] = [
  { z: FIRST, course: 0, isLoaded: true },
  { z: FIRST + 0.635, course: 0 },
  { z: FIRST + 0.06, course: 1, joint: 0.255 },
];
export const ROW = { x: 1.405, length: BAG.length * 2 + 0.005 } as const;

const full = (value: number, power: number): number => Math.sign(value) * Math.abs(value) ** power;

/** Places around or along a line so that each step turns about the same: no corner shows. */
function evenTurns(at: (t: number) => Vector3, count: number, bend: number): number[] {
  const fine = 160;
  const points = Array.from({ length: fine + 1 }, (_, i) => at(i / fine));
  const total = points.reduce((sum, p, i) => (i ? sum + p.distanceTo(points[i - 1]!) : 0), 0);
  const walked = [0];
  for (let i = 1; i <= fine; i += 1) {
    const step = points[i]!.clone().sub(points[i - 1]!);
    const next = points[Math.min(fine, i + 1)]!.clone().sub(points[Math.min(fine - 1, i)]!);
    const turn = step.lengthSq() > 1e-12 && next.lengthSq() > 1e-12 ? step.angleTo(next) : 0;
    walked.push(walked[i - 1]! + step.length() / total + turn * bend);
  }
  let from = 1;
  return Array.from({ length: count + 1 }, (_, i) => {
    const wanted = (i / count) * walked[fine]!;
    while (from < fine && walked[from]! < wanted) from += 1;
    const share = (wanted - walked[from - 1]!) / Math.max(1e-9, walked[from]! - walked[from - 1]!);
    return (from - 1 + Math.min(1, share)) / fine;
  });
}

/** Where the piping runs: low on the side that shows. */
const SEAM = 0.3;

function addBag(
  parts: PartBin,
  middle: Vector3,
  options: { place: Place; side: number; turn: number; seed: number },
): void {
  const { place, side, turn, seed } = options;
  const { joint, isLoaded = false, isHeader = false } = place;
  const long = isHeader ? 0.52 : BAG.length;
  const wide = isHeader ? 0.32 : BAG.depth;
  const heading = turn + (isHeader ? Math.PI / 2 : 0);
  const [cos, sin] = [Math.cos(heading), Math.sin(heading)];
  /** `u` runs along the bag from -1 to 1; the angle turns from the deck side over the top. */
  const at = (u: number, angle: number): Vector3 => {
    const end = Math.min(1, Math.abs(u));
    const [c, s] = [Math.cos(angle), Math.sin(angle)];
    const plan = Math.max(0, 1 - end ** 4.2) ** 0.46;
    const thick = Math.max(0, 1 - end ** 3.4) ** 0.5;
    const along = (u * long) / 2;
    // Heavy fill settles: the belly hangs low, and below it the cloth lies flat.
    let across = full(c, 0.8) * (wide / 2) * plan * (1 - 0.1 * s);
    let up = full(s, s < 0 ? 0.6 : isLoaded ? 0.74 : 0.88) * (BAG.height / 2) * thick;
    up -= (BAG.height / 2) * (1 - thick) * 0.5;
    up += (isLoaded ? 0.006 : 0.016) * Math.max(0, s) * thick;
    if (joint !== undefined) {
      const dip = 0.026 * Math.exp(-(((along - joint) / 0.1) ** 2));
      up -= dip * (s < 0 ? 1 : 0.6);
    }
    up += 0.006 * Math.sin(along * 12 + seed * 3) * Math.max(0, s) * plan;
    across += 0.006 * Math.sin(along * 10 + seed + s * 2) * c * plan;
    // The cloth gathers toward the sewn ends.
    const gather =
      0.0048 *
      Math.exp(-(1 - end) / 0.15) *
      Math.sin(angle * 7 + seed + Math.sin(angle * 2)) *
      plan;
    across += gather * c;
    up += gather * Math.max(0, s);
    // The seam draws the cloth in.
    across -= 0.006 * Math.exp(-(((angle - SEAM) / 0.2) ** 2)) * plan;
    return new Vector3(
      middle.x + across * cos * -side + along * sin,
      middle.y + BAG.height / 2 + up,
      middle.z - across * sin * -side + along * cos,
    );
  };
  const stations = evenTurns((t) => at(t * 2 - 1, 0), 24, 0.45).map((t) => t * 2 - 1);
  const angles = evenTurns((t) => at(0, t * Math.PI * 2), 22, 0.3)
    .slice(0, -1)
    .map((t) => t * Math.PI * 2);
  const cloth = shade(PALETTE.ballast, 0.96 + 0.05 * Math.sin(seed * 4.7));
  parts.add(
    'canvas',
    orientOutward(
      gridSurface(
        stations.map((u) => angles.map((angle) => at(u, angle))),
        { closed: true },
      ),
    ),
    (position, normal) => {
      const up = (position.y - middle.y) / BAG.height;
      // Dust stays on top; the joints between the bags stay dark.
      const dusty = blend(cloth, PALETTE.canvasSoil, 0.28 * Math.max(0, normal.y));
      const pressed = isLoaded ? lerp(1, 0.7, smoothstep(0.72, 1, up)) : 1;
      return dusty.multiplyScalar(lerp(0.55, 1, smoothstep(-0.05, 0.42, up)) * pressed);
    },
  );
  const seam = (u: number): Vector3 => at(u * 0.985, isHeader ? Math.PI * 0.5 : SEAM);
  parts.add(
    'canvas',
    rope(
      evenTurns((t) => seam(t * 2 - 1), 30, 0.5).map((t) => seam(t * 2 - 1)),
      0.0072,
      5,
    ),
    shade(PALETTE.webbing, 1.1),
  );
}

/** On ice nobody fills bags: snow is packed, sawn into blocks, and laid the same way. */
function addBlock(
  parts: PartBin,
  middle: Vector3,
  options: { place: Place; turn: number; seed: number },
): void {
  const { place, turn, seed } = options;
  const { isHeader = false } = place;
  const long = (isHeader ? 0.5 : BAG.length) - 0.012 + 0.012 * Math.sin(seed * 5);
  const lift = place.course * 0.012;
  const size: [number, number, number] = [
    (isHeader ? 0.33 : BAG.depth) - 0.01,
    BAG.height - 0.003,
    long,
  ];
  const tone = shade(SNOW, 0.95 + 0.05 * Math.sin(seed * 9));
  parts.add(
    'canvas',
    softBox(
      size,
      [middle.x, middle.y + BAG.height / 2 + lift, middle.z],
      0.013,
      [0.006 * Math.sin(seed * 3), turn + (isHeader ? Math.PI / 2 : 0), 0.008 * Math.sin(seed * 7)],
      2,
    ),
    (position, normal) => {
      const up = (position.y - middle.y - lift) / BAG.height;
      const cut = Math.abs(normal.y) < 0.5 ? 0.94 : 1.03;
      return shade(tone, cut * lerp(0.8, 1, smoothstep(0, 0.3, up)));
    },
  );
}

export function addRetainingWalls({ parts, form, traits }: Airlock): void {
  const { seed } = traits;
  for (const [side, places] of [
    [-1, LEFT],
    [1, RIGHT],
  ] as const) {
    places.forEach((place, i) => {
      const own = seed * 1.3 + i * 2.1 + side;
      const inward = place.isHeader ? 0.07 : 0;
      const middle = new Vector3(
        side * (ROW.x + inward + 0.014 * place.course) + 0.008 * Math.sin(own * 3),
        // The lowest course is pressed a little into the ground.
        place.course * COURSE - 0.022,
        place.z + 0.006 * Math.sin(own * 5),
      );
      const turn = 0.03 * Math.sin(own * 2);
      if (form.footing === 'ice') addBlock(parts, middle, { place, turn, seed: own });
      else addBag(parts, middle, { place, side, turn, seed: own });
    });
    soilLip(
      parts,
      form.footing,
      boxLoop(
        new Vector3(side * ROW.x, 0, FIRST + 0.3175),
        BAG.depth - 0.02,
        ROW.length - 0.04,
        0.06,
      ),
      {
        heightMeters: 0.034,
        reachMeters: 0.17,
        overlapMeters: 0.016,
        innerMeters: 0.024,
        shade: 0.6,
        detail: 0.45,
        seed: seed + side,
      },
    );
  }
}
