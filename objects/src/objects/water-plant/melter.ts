import { Color, Euler, Matrix4, type Vector3 } from 'three';
import { grabRail, type Space } from '../../kit/hard-parts';
import { blend, PALETTE, shade } from '../../kit/palette';
import { gridSurface, loftLoops, type PartBin, profileRing, rod, softBox } from '../../kit/shapes';
import { boxLoop, contactShade } from '../../kit/soft-parts';
import { Nook } from '../../../../buildings/hall-parts/nook';
import { plainStrut } from '../../../../buildings/hall-parts/plain';
import { v } from '../../../../buildings/power-kit/plain';
import { roofCoat } from './coat';
import { MELTER, melterPlace } from './form';
import { doubled } from './tank';

/** Split ice: frost on what lies open, clear blue where it broke, and mud from below the ground. */
const FROST = new Color(0xe8f3f6);
const CLEAR = new Color(0xa6dcf0);
const DEEP = new Color(0x529fc6);
const MUD = new Color(0x8a6a50);
export const MELT_LAMP = melterPlace(0, -0.55, 0.3);

/** A warm crate that takes ice at one end and gives brown water at the other. */
export function addMelter(parts: PartBin, load: number, random: () => number): void {
  const { width, height, depth, heading, lift } = MELTER;
  const space: Space = melterPlace;
  addShell(parts);
  roofCoat(parts, {
    space,
    width,
    height,
    radius: 0.36,
    from: -1.35,
    to: 1.18,
    drop: 0.95,
    bays: 2,
    color: PALETTE.ballast,
    hem: doubled(PALETTE.ballast),
  });
  const inside = (at: Vector3): Vector3 => space(at.x, at.y, at.z);
  // Bars with warmth below them, and the ice that lies on top.
  parts.add(
    'melt',
    softBox([2.5, 0.05, 0.05], [0, 0, 0], 0).applyMatrix4(matrixOf(space, 0, -0.6, 1.2)),
    PALETTE.fitting,
  );
  for (let i = 0; i < 5; i += 1)
    parts.add(
      'melt',
      softBox([0.09, 0.08, 2.5], [0, 0, 0], 0).applyMatrix4(
        matrixOf(space, -1.0 + i * 0.5, -0.6, 0.05),
      ),
      PALETTE.fitting,
    );
  // Between the bars one sees the warm plates.
  for (let i = 0; i < 4; i += 1)
    parts.add(
      'warm',
      gridSurface(
        [1.12, -0.95].map((z) => [-0.13, 0.13].map((x) => space(-0.75 + i * 0.5 + x, -0.94, z))),
      ),
      PALETTE.linen,
    );
  for (let i = 0; i < 4; i += 1) {
    const at = inside(v(i % 2 ? 0.55 : -0.55, -0.2 + 0.1 * random(), i < 2 ? 0.55 : -0.5));
    addBlock(parts, 'melt', at, 0.7 + 0.2 * random(), 0.25, random);
  }
  // The lid is the ramp over which the blocks are pushed in.
  const ramp = new Nook(parts, 'hard', MELTER_FOOT.toArray(), [0, heading, 0]).nook(
    [0, 0, 0],
    [0.16, 0, 0],
  );
  ramp.box([2.3, 0.08, 1.8], [0, -0.02, 0.94], PALETTE.shell, 0);
  for (let i = 0; i < 5; i += 1)
    ramp.bar([-1.12, 0.07, 0.22 + i * 0.36], [1.12, 0.07, 0.22 + i * 0.36], 0.05, PALETTE.steel, 7);
  for (const side of [-1, 1]) {
    ramp.box([0.09, 0.2, 1.84], [side * 1.19, 0.08, 0.94], PALETTE.shellDark, 0);
    plainStrut(
      parts,
      space(side * 1.38, 0.35, depth / 2),
      ramp.place([side * 1.19, 0.16, 1.2]),
      0.022,
    );
    for (const z of [-0.7, 0.8]) addFoot(parts, space(side * (width / 2 + 0.1), 0, z).setY(0));
    parts.add(
      'hard',
      softBox([0.2, lift + 0.12, depth - 0.3], [0, 0, 0], 0).applyMatrix4(
        matrixOf(space, side * 0.95, -height / 2 - lift / 2, 0),
      ),
      PALETTE.fitting,
    );
  }
  grabRail(parts, {
    at: {
      position: space(width / 2 + 0.01, 0.1, 1.05),
      facing: space(1, 0, 0).sub(space(0, 0, 0)),
    },
    length: 0.6,
    detail: 0.5,
  });
  const loop = boxLoop(v(MELTER.x, 0, MELTER.z), width - 0.1, depth - 0.1, 0.3, heading);
  contactShade(parts, loop, { reachMeters: 0.5, strength: 0.75, detail: 0.3, steps: 3 });
  // What broke off on the way in.
  for (const [x, z, size] of [
    [0.7, 1.15, 0.26],
    [-0.35, 0.62, 0.17],
    [0.2, 1.7, 0.2],
  ] as const)
    addBlock(parts, 'fittings', ramp.place([x, 0.08 + size * 0.4, z]), size, 0.5, random);
  addHeap(parts, load, random);
}

/** A screw with a plate, which keeps the crate level when the soil below it thaws. */
function addFoot(parts: PartBin, at: Vector3): void {
  parts.add('hard', softBox([0.3, 0.06, 0.3], at.toArray(), 0), shade(PALETTE.fitting, 1.3));
  parts.add('hard', rod(at, at.clone().setY(0.5), 0.035, 5), PALETTE.steel);
}

/** The rounded crate of the family, open in front, with as few corners as its outline allows. */
function addShell(parts: PartBin): void {
  const { width, height, depth } = MELTER;
  const shape = { width, height, radius: 0.36, cornerSteps: 3 };
  const [front, back] = [depth / 2, -depth / 2];
  const ring = (
    group: string,
    paint: Color,
    profile: readonly (readonly [out: number, z: number])[],
    capEnd = false,
  ): void => {
    parts.add(group, profileRing(shape, profile, melterPlace, { orient: false, capEnd }), paint);
  };
  // The back is pressed inward, the walls are one sheet, and a dark lip takes the knocks.
  const behind = profileRing(
    shape,
    [
      [0, back + 0.04],
      [-0.1, back],
    ],
    melterPlace,
    { orient: false, capEnd: true },
  );
  behind.setIndex([...behind.index!.array].reverse());
  behind.computeVertexNormals();
  parts.add('hard', behind, PALETTE.shell);
  ring('hard', PALETTE.shell, [
    [0, back + 0.04],
    [0, front - 0.12],
  ]);
  ring('hard', PALETTE.shellDark, [
    [0, front - 0.12],
    [0.03, front - 0.09],
    [0.02, front],
    [-0.11, front],
    [-0.13, front - 0.03],
  ]);
  ring(
    'melt',
    PALETTE.shellInside,
    [
      [-0.13, front - 0.03],
      [-0.13, back + 0.2],
    ],
    true,
  );
}

const MELTER_FOOT = melterPlace(0, -MELTER.height / 2 + 0.08, MELTER.depth / 2 + 0.02);

/** Ice as it broke out of the ground: no block is like another, and hardly one stands upright. */
function addBlock(
  parts: PartBin,
  group: string,
  at: Vector3,
  size: number,
  tilt: number,
  random: () => number,
  /** Half sunk into the soil, so nobody sees it from below. */
  isSunk = false,
): void {
  const sides = size < 0.4 ? 4 : isSunk ? 6 : 5;
  const turn = new Euler(
    tilt * (random() - 0.5) * 2,
    random() * Math.PI * 2,
    tilt * (random() - 0.5) * 2,
  );
  const lean = 0.3 * (random() - 0.5);
  // Two layers of corners and a broken top, so that no side is a rectangle.
  const loops = [-0.42, isSunk ? -0.24 : 0.04, 0.36].slice(isSunk ? 1 : 0).map((up, k) => {
    const layer = isSunk ? k + 1 : k;
    return Array.from({ length: sides }, (_, i) => {
      const angle = ((i + 0.6 * (random() - 0.5)) / sides) * Math.PI * 2;
      const reach = size * [0.52, 0.62, 0.42][layer]! * (0.86 + 0.28 * random());
      return v(
        Math.cos(angle) * reach * 1.15 + lean * up * size,
        size * (up + (layer ? 0.2 * (random() - 0.5) : 0)),
        Math.sin(angle) * reach * 0.9,
      )
        .applyEuler(turn)
        .add(at);
    });
  });
  const flat = loftLoops(loops, { capEnd: true }).toNonIndexed();
  flat.computeVertexNormals();
  const muddy = random() < 0.25 ? 0.5 : 0.08;
  const first = random() * 9;
  parts.add(group, flat, (_p, normal, index) => {
    // The two triangles of a side belong to one split face.
    const face = Math.floor(index / 6);
    const share = Math.abs(Math.sin((face + first) * 12.9)) ** 1.5;
    if (normal.y > 0.55) return blend(FROST, CLEAR, 0.25 * share);
    return blend(blend(CLEAR, DEEP, share), MUD, normal.y < -0.1 ? muddy : 0);
  });
}

/** Ice as the rover tipped it out, in front of the ramp. The heap shrinks while the melter eats. */
function addHeap(parts: PartBin, load: number, random: () => number): void {
  const [x, z] = [-7.5, 4.2];
  const ring = (count: number, reach: number, y: number, size: number, from: number) =>
    Array.from({ length: count }, (_, i) => {
      const angle = from + (i / count) * Math.PI * 2;
      return [Math.cos(angle) * reach * 1.15, y, Math.sin(angle) * reach * 0.9, size] as const;
    });
  const places = [
    [0, 0.3, 0, 1.05] as const,
    ...ring(6, 0.98, 0.26, 0.8, 0.3),
    ...ring(3, 0.5, 0.74, 0.78, 1.1),
    [0.1, 1.18, 0, 0.62] as const,
  ];
  const full = Math.round(4 + 9 * load);
  for (const [dx, y, dz, size] of places.slice(0, full)) {
    const at = v(x + dx + 0.14 * (random() - 0.5), y, z + dz + 0.14 * (random() - 0.5));
    addBlock(parts, 'fittings', at, size * (0.84 + 0.36 * random()), 0.42, random, y < 0.5);
  }
  // Small pieces rolled away, and nobody has needed them yet.
  for (const [dx, dz, size] of [
    [1.62, 0.5, 0.34],
    [-1.55, 0.72, 0.42],
    [0.6, 1.4, 0.26],
    [1.3, -1.05, 0.26],
  ] as const)
    addBlock(parts, 'fittings', v(x + dx, size * 0.24, z + dz), size, 0.5, random);
  const loop = boxLoop(v(x, 0, z), 2.7, 2.1, 0.8);
  contactShade(parts, loop, { reachMeters: 0.4, strength: 0.7, detail: 0.25, steps: 3 });
}

/** Places a box that was made around the origin into a crate. */
function matrixOf(space: Space, x: number, y: number, z: number) {
  const origin = space(x, y, z);
  const [right, up, out] = [v(1, 0, 0), v(0, 1, 0), v(0, 0, 1)].map((way) =>
    space(x + way.x, y + way.y, z + way.z).sub(origin),
  );
  return new Matrix4().makeBasis(right!, up!, out!).setPosition(origin);
}
