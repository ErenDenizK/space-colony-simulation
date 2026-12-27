import { Vector3 } from 'three';
import { type Solid, TrimmingBin } from '../../kit/hall/trim';
import { blend, PALETTE, shade } from '../../kit/palette';
import { gridSurface, type PartBin, softBox, turned } from '../../kit/shapes';
import { addLining, addSliceWalls, depthOf, type Slice } from './cabin';
import {
  addBuckles,
  addCloak,
  addRing,
  type CloakOptions,
  type CloakWear,
  outward,
  Shape,
} from './cloak';
import { type CommonName, COMMONS, WALL_METERS, WELL_METERS } from './plan';
import { addPort, cornerOf, type Port, portAt, type PortPlan } from './port';
import type { Spot } from './shapes';
import type { Veils } from './veils';
import { rod } from './shapes';

/** A window of the common room, in the middle of a cushion or at an angle around the cloak. */
export interface CommonPort extends PortPlan {
  /** How far its lid is raised, for one that has a lid. */
  lid?: number;
}

export interface CommonPlan extends CloakWear {
  cloak: CommonName;
  /** The first is the large window that one knows the ship by. */
  ports: readonly CommonPort[];
  /** Directions of the tables, in the order of windows and away from doors. */
  tables: readonly number[];
  /** Hard things that stand in the cloth, in the space of its foot. */
  solids?: readonly Solid[];
  print?: CloakOptions['print'];
  mends?: CloakOptions['mends'];
  /** Groups for what the lamps light and for what shines. */
  room: string;
  veil: string;
}

export interface CommonRoom {
  shape: Shape;
  ports: Port[];
  lamps: Vector3[];
  spots: Spot[];
}

/** The room in which everybody eats, in the space of its foot. */
export function addCommon(parts: PartBin, veils: Veils, plan: CommonPlan): CommonRoom {
  const { wear, random, room, veil, solids = [], print, mends = [] } = plan;
  const { from, to, lobes, decks } = COMMONS[plan.cloak];
  const shape = new Shape(from, to, lobes);
  const ports = plan.ports.map((port) => portAt(shape, port));
  const inCloth = [...ports.map(({ solid }) => solid), ...solids];
  const skin = addCloak(parts, {
    ...{ shape, belts: [], solids: inCloth, ports, wear, random, mends, isNear: true },
    ...(print && { print }),
  });
  ports.forEach((port, i) => {
    const { lid } = plan.ports[i]!;
    addPort(parts, veils, port, {
      room,
      veil,
      detail: i === 0 ? 1.6 : 1,
      isLined: true,
      ...(lid !== undefined && { lid }),
    });
  });
  addMullions(parts, ports[0]!);
  addBacking(parts, shape, solids);
  addRing(parts, shape, 0.02, { height: 0.42, out: 0.2, clamps: lobes });
  addBuckles(parts, skin, shape, 0.42);
  addRing(parts, shape, shape.height - 0.03, { height: 0.12, out: 0.05 });
  const [{ floor, height }] = decks;
  const slice: Slice = { shape, from: 0, to: 1, floor, height, room, veil };
  return { shape, ports, ...furnish(parts, veils, slice, { ...plan, ports }, solids) };
}

/**
 * Dark cloth behind the quilt, below the ring that carries the cabins. The strip over a door is so
 * narrow there that a mesh for whoever is far away leaves it out, and then the room would shine.
 */
function addBacking(parts: PartBin, shape: Shape, solids: readonly Solid[]): void {
  if (solids.length === 0) return;
  const around = shape.lobes * 2;
  const row = (y: number): Vector3[] =>
    Array.from({ length: around }, (_, i) => shape.at(i / around, y, -0.24));
  new TrimmingBin(parts, solids).add(
    'hard',
    gridSurface([row(shape.height - 0.52), row(shape.height - 0.04)], { closed: true }),
    PALETTE.shellDark,
  );
}

/** Two posts keep the pane of a large window from bending under the air of the room. */
export function addMullions(parts: PartBin, { space, width, height }: Port): void {
  for (const side of [-1, 1]) {
    const x = side * width * 0.17;
    const post = rod(space(x, -height / 2, -0.16), space(x, height / 2, -0.16), 0.035, 8);
    parts.add('hard', post, PALETTE.shellDark);
  }
}

/** Long tables under a row of lamps, the kitchen around the stairs, and shelves of jars. */
export function furnish(
  parts: PartBin,
  veils: Veils,
  slice: Slice,
  plan: Pick<CommonPlan, 'tables' | 'random'> & { ports: readonly Port[] },
  solids: readonly Solid[],
): { lamps: Vector3[]; spots: Spot[] } {
  const { random } = plan;
  const wall = blend(PALETTE.lining, PALETTE.accent, 0.12);
  addSliceWalls(parts, slice, { wall });
  addLining(parts, slice, { ports: plan.ports, solids, color: shade(wall, 0.96) });
  const { shape, floor, height } = slice;
  const middle = shape.middle(floor + 1);
  const put = (angle: number, reach: number, y: number): Vector3 =>
    middle
      .clone()
      .addScaledVector(outward(angle), reach)
      .setY(floor + y);
  const add = (
    size: [number, number, number],
    at: Vector3,
    turn: number,
    color: ReturnType<typeof shade>,
    radius = 0,
  ): void => {
    parts.add(slice.room, softBox(size, at.toArray(), radius, [0, turn, 0]), color);
  };
  const reach = (shape.radius(floor + 1) - WALL_METERS) * 0.67;
  // Tables follow the windows around the room, so that everybody who eats looks out.
  for (const angle of plan.tables) {
    add([1.9, 0.06, 0.8], put(angle, reach, 0.74), angle, PALETTE.wood);
    add([0.1, 0.7, 0.6], put(angle, reach, 0.36), angle, PALETTE.woodDark);
    for (const side of [-1, 1]) {
      add([1.8, 0.06, 0.3], put(angle, reach + side * 0.68, 0.45), angle, PALETTE.woodDark);
      add(
        [1.6, 0.42, 0.06],
        put(angle, reach + side * 0.68, 0.22),
        angle,
        shade(PALETTE.woodDark, 0.7),
      );
    }
    for (let i = 0; i < 4; i += 1) {
      const at = put(angle + (i - 1.5) * 0.11, reach + (i % 2 ? 0.2 : -0.18), 0.81);
      parts.add(
        slice.room,
        turned(
          [
            [0.05, -0.04],
            [0.06, 0.05],
            [0.045, 0.05],
          ],
          at.toArray() as [number, number, number],
          7,
        ),
        i % 3 ? PALETTE.linen : PALETTE.clay,
      );
    }
    const lamp = put(angle, reach, height - 0.86);
    veils.add(
      slice.veil,
      turned(
        [
          [0.03, 0.14],
          [0.1, 0.12],
          [0.24, -0.06],
          [0.235, -0.08],
          [0.01, -0.03],
        ],
        lamp.toArray() as [number, number, number],
        14,
      ),
      PALETTE.linen,
      0.97,
    );
    parts.add(
      slice.room,
      rod(lamp.clone().setY(lamp.y + 0.12), lamp.clone().setY(floor + height), 0.012),
      PALETTE.fitting,
    );
  }
  // From the ground, one looks up at the ceiling: beams from the stairs to the cloth, and between
  // them, near the large window, baskets with what grows downward.
  const [inner, outer] = [WELL_METERS + 0.1, shape.radius(floor + height) - WALL_METERS - 0.12];
  const beams = Math.round(shape.lobes / 2);
  for (let i = 0; i < beams; i += 1) {
    const angle = shape.angle(i / beams);
    add(
      [0.09, 0.13, outer - inner],
      put(angle, (inner + outer) / 2, height - 0.075),
      angle,
      PALETTE.woodDark,
    );
  }
  for (const [aside, out] of [
    [-0.34, 0.8],
    [-0.12, 0.62],
    [0.2, 0.84],
    [0.42, 0.66],
  ] as const)
    addBasket(
      parts,
      slice.room,
      put(plan.ports[0]!.angle + aside, outer * out, height - 0.1),
      random,
    );
  // Around the well: counters with a stove, shelves above them, and what grows under their lamps.
  const well = WELL_METERS + 0.32;
  for (let i = 0; i < 9; i += 1) {
    const angle = (i / 9) * Math.PI * 2 + 0.2;
    const isOpen = i === 4 || i === 8;
    if (isOpen) continue;
    add(
      [0.86, 0.9, 0.55],
      put(angle, well, 0.45),
      angle,
      i % 3 === 0 ? PALETTE.shell : PALETTE.shellInside,
    );
    add([0.94, 0.05, 0.62], put(angle, well, 0.92), angle, PALETTE.wood);
    for (const y of [1.5, 1.95]) {
      add([0.86, 0.04, 0.3], put(angle, well - 0.12, y), angle, PALETTE.woodDark);
      for (let k = 0; k < 4; k += 1) {
        const color = [PALETTE.clay, PALETTE.linen, PALETTE.leaf, PALETTE.accent][
          Math.floor(random() * 4)
        ]!;
        add(
          [0.13, 0.18 + 0.12 * random(), 0.16],
          put(angle + (k - 1.5) * 0.14, well - 0.1, y + 0.13),
          angle,
          color,
        );
      }
    }
  }
  const [large, ...others] = plan.ports as [Port, ...Port[]];
  addSill(parts, veils, slice, large, random);
  others.forEach(
    (port, i) => port.width > 0.8 && i % 2 === 0 && addSill(parts, veils, slice, port, random),
  );
  const sill = large.angle;
  const lamp = (angle: number, out = 0.9, down = 0.8): Vector3 =>
    put(angle, reach * out, height - down);
  // Two stand at the large window, and the others sit at the tables and look out.
  const near = shape.radius(floor + 1) - WALL_METERS - 0.75;
  const spots = [-0.6, 0.6].map((x) => ({
    at: put(sill + x / near, near, 0),
    heading: sill,
    seated: false,
  }));
  for (const angle of plan.tables.slice(0, 2))
    for (const x of [-0.45, 0.45]) {
      const inner = reach - 0.68;
      spots.push({ at: put(angle + x / inner, inner, 0), heading: angle, seated: true });
    }
  return { lamps: [lamp(sill, 1.16, 0.62), lamp(sill + 2.3)], spots };
}

/**
 * The sill of a window: a board as deep as the wall, from the pane into the room. Plants were the
 * first thing that anybody wanted to have there, and between them somebody always sits.
 */
function addSill(
  parts: PartBin,
  veils: Veils,
  slice: Slice,
  port: Port,
  random: () => number,
): void {
  const { width, height, space, angle } = port;
  const { room } = slice;
  const corner = cornerOf(width, height);
  // The corners of the opening are round, so the board ends where they begin to rise.
  const half = width / 2 - corner * 0.62;
  const [front, back] = [-0.225, -0.205 - depthOf(slice, port) - 0.14];
  const top = -height / 2 + 0.05;
  const lies = (x: number, y: number, z: number): [number, number, number] => {
    const p = space(x, top + y, z);
    return [p.x, p.y, p.z];
  };
  const turn: [number, number, number] = [0, angle, 0];
  parts.add(
    room,
    softBox([half * 2, 0.045, front - back], lies(0, -0.022, (front + back) / 2), 0, turn),
    PALETTE.wood,
  );
  parts.add(
    room,
    softBox([half * 2 + 0.12, 0.09, 0.05], lies(0, -0.03, back), 0, turn),
    PALETTE.woodDark,
  );
  const deep = front - back;
  const pots: readonly (readonly [x: number, z: number, size: number])[] =
    width > 1.6
      ? [
          [-0.9, 0.24, 1.15],
          [-0.77, 0.42, 0.8],
          [-0.66, 0.2, 0.95],
          [0.72, 0.26, 1.25],
          [0.9, 0.36, 0.85],
        ]
      : [[-0.45, 0.4, 0.9]];
  pots.forEach(([x, z, size], i) =>
    addPlant(parts, room, space(x * half, top, front - z * deep), size, i, random),
  );
  if (width <= 1.6) return;
  // So little sun is not enough for them. The lamp above them makes this the brightest window.
  const hangs = height - 0.13;
  parts.add(
    room,
    softBox([half * 1.86, 0.07, 0.2], lies(0, hangs + 0.05, front - 0.34), 0.02, turn),
    PALETTE.shell,
  );
  veils.add(
    slice.veil,
    softBox([half * 1.8, 0.03, 0.13], lies(0, hangs, front - 0.34), 0, turn),
    PALETTE.linen,
    1,
  );
  // Somebody's place: a cushion, a blanket that was left there, and a cup.
  parts.add(
    room,
    softBox(
      [half * 0.72, 0.08, deep * 0.62],
      lies(half * 0.08, 0.045, front - deep * 0.52),
      0.03,
      turn,
    ),
    PALETTE.wool,
  );
  parts.add(
    room,
    softBox(
      [half * 0.2, 0.09, deep * 0.5],
      lies(half * 0.34, 0.12, front - deep * 0.55),
      0.03,
      turn,
    ),
    PALETTE.ink,
  );
  parts.add(
    room,
    turned(
      [
        [0.035, 0],
        [0.045, 0.1],
        [0.035, 0.1],
      ],
      lies(half * 0.55, 0, front - deep * 0.3),
      7,
    ),
    PALETTE.linen,
  );
}

/** A basket that hangs from the ceiling, with leaves that fall over its rim. */
function addBasket(parts: PartBin, room: string, at: Vector3, random: () => number): void {
  const drop = 0.42 + 0.2 * random();
  const low = at.clone().setY(at.y - drop);
  parts.add(room, rod(at, low, 0.012), PALETTE.webbing);
  parts.add(
    room,
    turned(
      [
        [0.03, -0.16],
        [0.13, -0.1],
        [0.17, 0.02],
        [0.02, 0.03],
      ],
      low.toArray() as [number, number, number],
      9,
    ),
    PALETTE.webbing,
  );
  for (let i = 0; i < 7; i += 1) {
    const turn = i * 0.9 + random();
    const fall = 0.16 + 0.24 * random();
    parts.add(
      room,
      softBox(
        [0.09, fall, 0.02],
        [low.x + Math.sin(turn) * 0.18, low.y + 0.03 - fall / 2, low.z + Math.cos(turn) * 0.18],
        0,
        [0.25, turn, 0.2 * Math.sin(i * 5)],
      ),
      shade(PALETTE.leaf, 0.85 + 0.35 * random()),
    );
  }
}

/** A plant in a pot of the first clay that the colony burned, standing on `at`. */
function addPlant(
  parts: PartBin,
  room: string,
  at: Vector3,
  size: number,
  kind: number,
  random: () => number,
): void {
  parts.add(
    room,
    turned(
      [
        [0.055 * size, 0],
        [0.095 * size, 0.15 * size],
        [0.02 * size, 0.15 * size],
      ],
      at.toArray() as [number, number, number],
      8,
    ),
    kind % 3 === 1 ? PALETTE.shellInside : PALETTE.clay,
  );
  const root = at.clone().setY(at.y + 0.14 * size);
  const count = 5 + (kind % 3);
  for (let k = 0; k < count; k += 1) {
    const a = (k / count) * Math.PI * 2 + kind;
    const out = (kind % 2 ? 0.1 : 0.17) * size;
    const tip = root
      .clone()
      .add(new Vector3(Math.sin(a) * out, (0.16 + 0.16 * random()) * size, Math.cos(a) * out));
    const side = new Vector3(Math.cos(a), 0, -Math.sin(a)).multiplyScalar(0.05 * size);
    const waist = root.clone().lerp(tip, 0.55);
    waist.y += 0.05 * size;
    parts.add(
      room,
      gridSurface([
        [root.clone(), root.clone()],
        [waist.clone().add(side), waist.clone().sub(side)],
        [tip.clone(), tip],
      ]),
      (kind + k) % 2 ? PALETTE.leaf : PALETTE.leafDark,
    );
  }
}
