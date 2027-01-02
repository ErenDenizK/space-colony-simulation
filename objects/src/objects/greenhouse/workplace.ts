import { CatmullRomCurve3, Vector3 } from 'three';
import { blend, PALETTE, shade } from '../../kit/palette';
import { type PartBin, place, rod, turned } from '../../kit/shapes';
import { beam } from './beam';

const SLAB = { top: 0.14, deep: 0.92 } as const;
const BARREL = { radius: 0.29, height: 0.84 } as const;

/**
 * Where the harvest is washed, on the sunny side of the crate: a slab, a barrel that the hose fills,
 * boxes that wait for the cart, and the shovel that somebody leaned against the wall.
 */
export function addWorkplace(
  parts: PartBin,
  site: { middle: number; wall: number; reel: Vector3; buried: number },
): void {
  const { middle, wall, reel, buried } = site;
  const at = (x: number, y: number, out: number): Vector3 => new Vector3(middle + x, y, wall + out);
  const high = SLAB.top + buried;
  parts.add(
    'hard',
    beam([1.86, high, SLAB.deep], at(0, SLAB.top - high / 2, SLAB.deep / 2 - 0.02).toArray()),
    blend(PALETTE.ballast, PALETTE.canvas, 0.25),
  );
  const barrel = at(-0.52, SLAB.top, 0.46);
  addBarrel(parts, barrel);
  addHose(parts, reel, barrel);
  addBox(parts, at(0.53, SLAB.top, 0.58), 0.06, false);
  addBox(parts, at(0.5, SLAB.top + 0.29, 0.57), -0.11, true);
  addShovel(parts, at(-0.84, SLAB.top, 0.3), at(-0.72, 1.42, 0.03));
}

function addBarrel(parts: PartBin, { x, y, z }: Vector3): void {
  const { radius: r, height: h } = BARREL;
  parts.add(
    'hard',
    turned(
      [
        [r - 0.03, 0],
        [r, 0.28],
        [r, 0.56],
        [r - 0.02, h],
        [r - 0.05, h],
        [r - 0.06, h - 0.09],
        [0, h - 0.09],
      ],
      [x, y, z],
      14,
    ),
    (point) => {
      const isWater = Math.hypot(point.x - x, point.z - z) < r - 0.055 && point.y > y + 0.5;
      return isWater ? PALETTE.ink : shade(PALETTE.canvas, 0.92);
    },
  );
  for (const up of [0.26, 0.58])
    parts.add(
      'hard',
      turned(
        [
          [r - 0.01, up - 0.03],
          [r + 0.014, up - 0.018],
          [r + 0.014, up + 0.018],
          [r - 0.01, up + 0.03],
        ],
        [x, y, z],
        14,
      ),
      PALETTE.fitting,
    );
}

/** It leaves the drum, hangs in a slack bow, and hooks over the rim of the barrel. */
function addHose(parts: PartBin, reel: Vector3, barrel: Vector3): void {
  const rim = barrel.clone().add(new Vector3(0.2, BARREL.height, 0.16));
  const bow = new CatmullRomCurve3([
    reel.clone().add(new Vector3(0.23, 0.02, 0.1)),
    reel.clone().add(new Vector3(0.25, -0.35, 0.16)),
    reel.clone().add(new Vector3(0.17, -0.78, 0.27)),
    reel.clone().add(new Vector3(-0.02, -1.0, 0.4)),
    rim.clone().add(new Vector3(0.16, -0.05, 0.05)),
    rim.clone().add(new Vector3(0.03, 0.15, 0)),
    rim.clone().add(new Vector3(-0.12, 0.05, -0.05)),
  ]);
  const path = bow.getSpacedPoints(12);
  // In single pieces, because the coarse levels of a bake would pull one long tube out of its bow.
  path.slice(1).forEach((to, i) => {
    const from = path[i]!;
    const lap = to.clone().sub(from).setLength(0.008);
    parts.add('hard', rod(from.clone().sub(lap), to.clone().add(lap), 0.025, 5), PALETTE.wool);
  });
  const end = path.at(-1)!;
  const nozzle = end.clone().add(new Vector3(-0.05, -0.17, -0.03));
  parts.add('hard', rod(end, nozzle, 0.038, 6), PALETTE.accent);
}

/** A harvest box of slats. The upper one is full. */
function addBox(parts: PartBin, foot: Vector3, turn: number, isFull: boolean): void {
  const [long, high, deep] = [0.6, 0.28, 0.42];
  const add = (
    size: [number, number, number],
    at: [number, number, number],
    tone: number,
  ): void => {
    parts.add('hard', place(beam(size, at), foot, [0, turn, 0]), shade(PALETTE.wood, tone));
  };
  add([long - 0.05, 0.1, deep - 0.05], [0, 0.07, 0], 0.5);
  for (const side of [-1, 1])
    for (const [i, y] of [0.08, 0.205].entries()) {
      add([long, 0.1, 0.022], [0, y, (side * deep) / 2], 1.05 - i * 0.12);
      add([0.022, 0.1, deep], [(side * long) / 2, y, 0], 0.86 + i * 0.1);
    }
  if (!isFull) return;
  for (const [i, [x, z]] of (
    [
      [-0.19, -0.08],
      [0, -0.1],
      [0.18, -0.07],
      [-0.1, 0.09],
      [0.1, 0.09],
    ] as const
  ).entries()) {
    const head = turned(
      [
        [0.09, 0],
        [0.115, 0.06],
        [0.08, 0.13],
        [0, 0.15],
      ],
      [x, high - 0.11, z],
      7,
    );
    parts.add('hard', place(head, foot, [0, turn, 0]), (point) =>
      shade(PALETTE.leaf, (1 + 0.16 * Math.sin(i * 2.1)) * (point.y > foot.y + high ? 1.35 : 0.8)),
    );
  }
}

function addShovel(parts: PartBin, foot: Vector3, head: Vector3): void {
  const neck = foot.clone().lerp(head, 0.24);
  parts.add('hard', rod(neck, head, 0.019, 6), PALETTE.wood);
  const grip = new Vector3(0.07, 0, 0);
  parts.add('hard', rod(head.clone().sub(grip), head.clone().add(grip), 0.02, 6), PALETTE.accent);
  const middle = foot.clone().lerp(neck, 0.55);
  const lean = Math.atan2(head.z - foot.z, head.y - foot.y);
  parts.add(
    'fittings',
    place(beam([0.2, 0.3, 0.018], [0, 0, 0]), middle, [lean, 0, 0]),
    PALETTE.steel,
  );
}
