import { type BufferGeometry, Color, Vector3 } from 'three';
import { shade } from '../../kit/palette';
import { clamp01, lerp, type Paint, PartBin, smoothstep, softBox } from '../../kit/shapes';
import { ballastBag, boxLoop, soilLip } from '../../kit/soft-parts';
import { CRATE } from './form';
import type { Airlock } from './traits';

/** One bag, filled at the place: as long as an arm, and as heavy as two can lift. */
const BAG = { length: 0.665, depth: 0.42, height: 0.25 } as const;
/** The weight of a bag presses it into the one below. */
const COURSE = 0.192;
/** A sawn block of snow, which keeps its shape. */
const BLOCK = { length: 0.63, depth: 0.36, height: 0.185 } as const;
const SNOW = new Color(0xdfe9ee);

interface Place {
  /** Middle of the bag along the deck, and the course it lies in. */
  z: number;
  course: number;
  /** Lies across the row, with its short end toward the deck. */
  isHeader?: boolean;
  /** Where the joint of the course below is, from the middle of the bag; it sags into it. */
  joint?: number;
  /** Where along the deck the weight of the next course presses on it. */
  load?: number;
}

/** The bank ends in a wall of bags on both sides of the deck: high on the left, low on the right. */
const FIRST = CRATE.front + 0.05 + BLOCK.length / 2;
const LEFT: readonly Place[] = [
  { z: FIRST, course: 0, load: FIRST + 0.05 },
  { z: FIRST + 0.61, course: 0, load: FIRST + 0.4 },
  { z: FIRST - 0.145, course: 1, isHeader: true, load: FIRST },
  { z: FIRST + 0.345, course: 1, joint: -0.04, load: FIRST + 0.13 },
  { z: FIRST + 0.03, course: 2, joint: 0.0 },
];
const RIGHT: readonly Place[] = [
  { z: FIRST, course: 0, load: FIRST + 0.08 },
  { z: FIRST + 0.61, course: 0, load: FIRST + 0.3 },
  { z: FIRST + 0.13, course: 1, joint: 0.175 },
];
export const ROW = { x: 1.405, length: 1.265 } as const;

/** Passes parts on to another bin, with every point moved: cloth that gives way under weight. */
class Yielding extends PartBin {
  constructor(
    private readonly target: PartBin,
    private readonly move: (point: Vector3) => Vector3,
  ) {
    super();
  }

  override add(group: string, geometry: BufferGeometry, paint: Paint): this {
    const position = geometry.getAttribute('position');
    const point = new Vector3();
    for (let i = 0; i < position.count; i += 1) {
      this.move(point.fromBufferAttribute(position, i));
      position.setXYZ(i, point.x, point.y, point.z);
    }
    geometry.computeVertexNormals();
    this.target.add(group, geometry, paint);
    return this;
  }
}

/** A bag of the kit that sags into the joint below it and gives way under the bag above it. */
function addBag(
  parts: PartBin,
  middle: Vector3,
  options: { place: Place; side: number; turn: number; seed: number },
): void {
  const { place, side, turn, seed } = options;
  const { joint, load, isHeader = false } = place;
  const half = (isHeader ? 0.56 : BAG.length) / 2;
  const heading = turn + (isHeader ? Math.PI / 2 : 0);
  const along = new Vector3(Math.sin(heading), 0, Math.cos(heading));
  const yielding = new Yielding(parts, (point) => {
    const up = clamp01((point.y - middle.y) / BAG.height);
    const from = point.clone().sub(middle).dot(along);
    if (load !== undefined) {
      const weight = Math.exp(-(((point.z - load) / 0.3) ** 4));
      point.y -= 0.04 * weight * up * up;
      // What is pressed down goes out at the sides.
      point.x = middle.x + (point.x - middle.x) * (1 + 0.1 * weight * Math.sin(up * Math.PI));
    }
    if (joint !== undefined)
      point.y -= 0.04 * Math.exp(-(((from - joint) / 0.13) ** 2)) * (1 - 0.35 * up);
    // Past the bag that carries it, the end hangs.
    if (place.course) point.y -= 0.045 * Math.min(1, Math.abs(from) / half) ** 3;
    return point;
  });
  ballastBag(yielding, 'soil', {
    from: middle.clone().addScaledVector(along, -half),
    to: middle.clone().addScaledVector(along, half),
    outward: isHeader ? new Vector3(0, 0, 1) : new Vector3(-side, 0, 0),
    depthMeters: isHeader ? 0.36 : BAG.depth,
    heightMeters: BAG.height,
    collar: false,
    // The joints between the bags stay dark.
    groundAt: () => middle.y - 0.03,
    detail: 0.6,
    tone: 0.94 + 0.05 * Math.sin(seed * 4.7),
    seed,
  });
}

/** On ice nobody fills bags: snow is packed, sawn into blocks, and laid the same way. */
function addBlock(
  parts: PartBin,
  middle: Vector3,
  options: { place: Place; turn: number; seed: number },
): void {
  const { place, turn, seed } = options;
  const { isHeader = false } = place;
  const long = (isHeader ? 0.5 : BLOCK.length) - 0.012 + 0.012 * Math.sin(seed * 5);
  const lift = place.course * 0.012;
  const size: [number, number, number] = [
    (isHeader ? 0.33 : BLOCK.depth) - 0.01,
    BLOCK.height - 0.003,
    long,
  ];
  const tone = shade(SNOW, 0.95 + 0.05 * Math.sin(seed * 9));
  parts.add(
    'canvas',
    softBox(
      size,
      [middle.x, middle.y + BLOCK.height / 2 + lift, middle.z],
      0.013,
      [0.006 * Math.sin(seed * 3), turn + (isHeader ? Math.PI / 2 : 0), 0.008 * Math.sin(seed * 7)],
      2,
    ),
    (position, normal) => {
      const up = (position.y - middle.y - lift) / BLOCK.height;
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
        place.course * (form.footing === 'ice' ? BLOCK.height - 0.014 : COURSE) - 0.022,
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
        BLOCK.depth - 0.02,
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
