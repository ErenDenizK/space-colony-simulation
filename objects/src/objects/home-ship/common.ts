import { Vector3 } from 'three';
import type { Solid } from '../../kit/hall/trim';
import { blend, PALETTE, shade } from '../../kit/palette';
import { gridSurface, type PartBin, softBox, turned } from '../../kit/shapes';
import { addLining, addSliceWalls, type Slice } from './cabin';
import { addCloak, addRing, type CloakWear, outward, Shape } from './cloak';
import { type CommonName, COMMONS, WALL_METERS, WELL_METERS } from './plan';
import { addPort, type Port, portAt, type PortPlan } from './port';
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
  const { wear, random, room, veil, solids = [] } = plan;
  const { from, to, lobes, decks } = COMMONS[plan.cloak];
  const shape = new Shape(from, to, lobes);
  const ports = plan.ports.map((port) => portAt(shape, port));
  const inCloth = [...ports.map(({ solid }) => solid), ...solids];
  addCloak(parts, {
    shape,
    belts: [],
    solids: inCloth,
    ports,
    wear,
    random,
  });
  ports.forEach((port, i) => {
    const { lid } = plan.ports[i]!;
    addPort(parts, veils, port, {
      room,
      veil,
      detail: i === 0 ? 1.6 : 1,
      ...(lid !== undefined && { lid }),
    });
  });
  addMullions(parts, ports[0]!);
  addRing(parts, shape, 0.02, { height: 0.42, out: 0.2, clamps: lobes });
  addRing(parts, shape, shape.height - 0.03, { height: 0.12, out: 0.05 });
  const [{ floor, height }] = decks;
  const slice: Slice = { shape, from: 0, to: 1, floor, height, room, veil };
  return { shape, ports, ...furnish(parts, veils, slice, plan, inCloth) };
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
  plan: Pick<CommonPlan, 'tables' | 'random'> & { ports: readonly { angle?: number }[] },
  solids: readonly Solid[],
): { lamps: Vector3[]; spots: Spot[] } {
  const { random } = plan;
  const wall = blend(PALETTE.lining, PALETTE.accent, 0.12);
  addSliceWalls(parts, slice, { wall });
  addLining(parts, slice, solids, shade(wall, 0.96));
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
      rod(lamp.clone().setY(lamp.y + 0.12), lamp.clone().setY(floor + height), 0.012, 4),
      PALETTE.fitting,
    );
  }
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
  // Plants on the sill of the large window, the first thing that anybody wanted to have there.
  const sill = plan.ports[0]!.angle ?? 0;
  for (let i = 0; i < 7; i += 1) {
    const at = put(sill + (i - 3) * 0.075, shape.radius(floor + 1) - 0.1, 0.9);
    parts.add(
      slice.room,
      turned(
        [
          [0.05, -0.08],
          [0.09, 0.06],
          [0.02, 0.07],
        ],
        at.toArray() as [number, number, number],
        7,
      ),
      PALETTE.clay,
    );
    const leaves = Array.from({ length: 5 }, (_, k) => {
      const a = k * 1.26 + i;
      const tip = at
        .clone()
        .add(new Vector3(Math.sin(a) * 0.13, 0.18 + 0.1 * random(), Math.cos(a) * 0.13));
      const side = new Vector3(Math.cos(a), 0, -Math.sin(a)).multiplyScalar(0.05);
      const waist = at.clone().lerp(tip, 0.55);
      return [
        [at.clone(), at.clone()],
        [waist.clone().add(side), waist.clone().sub(side)],
        [tip.clone(), tip],
      ];
    });
    for (const leaf of leaves)
      parts.add(slice.room, gridSurface(leaf), i % 2 ? PALETTE.leaf : PALETTE.leafDark);
  }
  const lamp = (angle: number): Vector3 => put(angle, reach * 0.9, height - 0.8);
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
  return { lamps: [lamp(sill + 0.3), lamp(sill + 2.3)], spots };
}
