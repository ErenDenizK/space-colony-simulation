import { Vector3 } from 'three';
import { blend, PALETTE, shade } from '../../kit/palette';
import { gridSurface, type PartBin, rod, softBox, turned } from '../../kit/shapes';
import { addSliceWalls, type Slice } from './cabin';
import { addCloak, addRing, type CloakWear, outward, Shape } from './cloak';
import { COMMON, WELL_METERS } from './plan';
import { addPort, type Port, portAt } from './port';
import type { Veils } from './veils';

/** The room in which 80 people eat, with a window that one knows the ship by. */
export interface CommonRoom {
  shape: Shape;
  ports: Port[];
  lamps: Vector3[];
}

/** Direction of the large window, a little toward the door that people use. */
const LOOKOUT_ANGLE = 0.16;

const PORTS = [
  { lobe: 0, angle: LOOKOUT_ANGLE, y: 1.66, width: 3.3, height: 1.36, stand: 0.42 },
  { lobe: 5, y: 1.5, width: 0.92, height: 0.92 },
  { lobe: 16, y: 1.5, width: 0.92, height: 0.92 },
  { lobe: 18, y: 1.5, width: 0.92, height: 0.92 },
  { lobe: 24, y: 1.62, width: 0.6, height: 0.6 },
] as const;

export function addCommon(parts: PartBin, veils: Veils, { wear, random }: CloakWear): CommonRoom {
  const { from, to, lobes, decks } = COMMON;
  const shape = new Shape(from, to, lobes);
  const ports = PORTS.map((plan) => portAt(shape, plan));
  addCloak(parts, {
    shape,
    belts: [],
    solids: ports.map(({ solid }) => solid),
    ports: new Set(ports.map(({ lobe }) => lobe)),
    wear,
    random,
  });
  ports.forEach((port, i) =>
    addPort(parts, veils, port, {
      room: 'common',
      veil: 'pendants',
      detail: i === 0 ? 1.6 : 1,
      ...(i === 0 ? { lid: 1.05 } : i === 2 ? { lid: 0.9 } : {}),
    }),
  );
  // Two posts keep the pane of the large window from bending under the air of the room.
  const { space } = ports[0]!;
  for (const x of [-0.56, 0.56])
    parts.add('hard', rod(space(x, -0.7, -0.16), space(x, 0.7, -0.16), 0.035, 8), PALETTE.shellDark);
  addRing(parts, shape, 0.02, { height: 0.42, out: 0.2, clamps: lobes });
  addRing(parts, shape, shape.height - 0.03, { height: 0.12, out: 0.05 });
  const slice: Slice = { shape, from: 0, to: 1, floor: decks[0].floor, height: decks[0].height, room: 'common', veil: 'pendants' };
  return { shape, ports, lamps: furnish(parts, veils, slice, random) };
}

/** Long tables under a row of lamps, the kitchen around the stairs, and shelves of jars. */
function furnish(parts: PartBin, veils: Veils, slice: Slice, random: () => number): Vector3[] {
  addSliceWalls(parts, slice, { wall: blend(PALETTE.lining, PALETTE.accent, 0.12) });
  const { shape, floor, height } = slice;
  const middle = shape.middle(floor + 1);
  const put = (angle: number, reach: number, y: number): Vector3 =>
    middle.clone().addScaledVector(outward(angle), reach).setY(floor + y);
  const add = (
    size: [number, number, number],
    at: Vector3,
    turn: number,
    color: ReturnType<typeof shade>,
    radius = 0,
  ): void => {
    parts.add('common', softBox(size, at.toArray(), radius, [0, turn, 0]), color);
  };
  // Tables follow the windows around the room, so that everybody who eats looks out.
  for (const angle of [-0.42, 0.16, 0.74, 1.62, 2.2, -1.1]) {
    const reach = 3.75;
    add([1.9, 0.06, 0.8], put(angle, reach, 0.74), angle, PALETTE.wood);
    add([0.1, 0.7, 0.6], put(angle, reach, 0.36), angle, PALETTE.woodDark);
    for (const side of [-1, 1]) {
      add([1.8, 0.06, 0.3], put(angle, reach + side * 0.68, 0.45), angle, PALETTE.woodDark);
      add([1.6, 0.42, 0.06], put(angle, reach + side * 0.68, 0.22), angle, shade(PALETTE.woodDark, 0.7));
    }
    for (let i = 0; i < 4; i += 1) {
      const at = put(angle + (i - 1.5) * 0.11, reach + (i % 2 ? 0.2 : -0.18), 0.81);
      parts.add('common', turned([[0.05, -0.04], [0.06, 0.05], [0.045, 0.05]], at.toArray() as [number, number, number], 7), i % 3 ? PALETTE.linen : PALETTE.clay);
    }
    const lamp = put(angle, reach, height - 0.92);
    veils.add(
      slice.veil,
      turned([[0.03, 0.14], [0.1, 0.12], [0.24, -0.06], [0.235, -0.08], [0.01, -0.03]], lamp.toArray() as [number, number, number], 14),
      PALETTE.linen,
      0.97,
    );
    parts.add('common', rod(lamp.clone().setY(lamp.y + 0.12), lamp.clone().setY(floor + height), 0.012, 4), PALETTE.fitting);
  }
  // Around the well: counters with a stove, shelves above them, and what grows under their lamps.
  const well = WELL_METERS + 0.32;
  for (let i = 0; i < 9; i += 1) {
    const angle = (i / 9) * Math.PI * 2 + 0.2;
    const isOpen = i === 4 || i === 8;
    if (isOpen) continue;
    add([0.86, 0.9, 0.55], put(angle, well, 0.45), angle, i % 3 === 0 ? PALETTE.shell : PALETTE.shellInside);
    add([0.94, 0.05, 0.62], put(angle, well, 0.92), angle, PALETTE.wood);
    for (const y of [1.5, 1.95]) {
      add([0.86, 0.04, 0.3], put(angle, well - 0.12, y), angle, PALETTE.woodDark);
      for (let k = 0; k < 4; k += 1) {
        const color = [PALETTE.clay, PALETTE.linen, PALETTE.leaf, PALETTE.accent][Math.floor(random() * 4)]!;
        add([0.13, 0.18 + 0.12 * random(), 0.16], put(angle + (k - 1.5) * 0.14, well - 0.1, y + 0.13), angle, color);
      }
    }
  }
  // Plants on the sill of the large window, the first thing that anybody wanted to have there.
  for (let i = 0; i < 7; i += 1) {
    const at = put(LOOKOUT_ANGLE + (i - 3) * 0.075, shape.radius(floor + 1) - 0.1, 0.9);
    parts.add('common', turned([[0.05, -0.08], [0.09, 0.06], [0.02, 0.07]], at.toArray() as [number, number, number], 7), PALETTE.clay);
    const leaves = Array.from({ length: 5 }, (_, k) => {
      const a = k * 1.26 + i;
      const tip = at.clone().add(new Vector3(Math.sin(a) * 0.13, 0.18 + 0.1 * random(), Math.cos(a) * 0.13));
      const side = new Vector3(Math.cos(a), 0, -Math.sin(a)).multiplyScalar(0.05);
      const waist = at.clone().lerp(tip, 0.55);
      return [[at.clone(), at.clone()], [waist.clone().add(side), waist.clone().sub(side)], [tip.clone(), tip]];
    });
    for (const leaf of leaves)
      parts.add('common', gridSurface(leaf), i % 2 ? PALETTE.leaf : PALETTE.leafDark);
  }
  return [put(0.45, 3.4, height - 0.8), put(2.4, 3.2, height - 0.8)];
}
