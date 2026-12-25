import { Mesh, Vector3 } from 'three';
import type { ColonyObject } from '../../contract';
import type { HomeDescription, Point } from '../../homes/description';
import { blend, PALETTE } from '../../kit/palette';
import { type PartBin, turned } from '../../kit/shapes';
import { addCave, caveOf } from './cave';
import { addCourt } from './court';
import type { Colors, Form } from './form';
import { addDune } from './land';
import { addDen, addPorchDoor, addRoundWindow } from './reveals';

/** Where the stage and the picture hang the lamps. */
export interface Lights {
  lantern: Vector3;
  denLamp: Vector3;
  porchLamp: Vector3;
}

const LARGE = { behind: 0.5, flare: 0.3 };
const SMALL = { behind: 0.3, flare: 0.1 };

const smallGlass = (form: Form): number => (form.about.isFrigid ? 0.55 : 0.32);

function porchLampOf({ wall, door }: Form): Vector3 {
  const { out } = wall.station(door.s);
  return wall
    .atHeight(door.s, door.y + door.b)
    .addScaledVector(out, -0.42)
    .setY(door.y + door.b - 0.16);
}

export function addBornHouse(
  parts: PartBin,
  form: Form,
  colors: Colors,
  random: () => number,
): Lights {
  const { window, small } = form;
  const dune = addDune(parts, form);
  // Every family mixes its own glaze.
  const glazes = [
    PALETTE.ink,
    blend(PALETTE.leafDark, PALETTE.ink, 0.35),
    blend(PALETTE.ink, PALETTE.linen, 0.22),
  ];
  const glaze = glazes[Math.floor(random() * glazes.length)]!;
  const count = Math.round((window.a + window.b) * 11);
  addRoundWindow(parts, form, colors, window, {
    wedgeCount: count,
    width: 0.2,
    glass: form.glassDepth,
    ...LARGE,
    room: 'room',
  });
  addCave(parts, form, colors, random, LARGE.behind, LARGE.flare);
  const dens = small.map((hole, i) => {
    const glass = smallGlass(form);
    addRoundWindow(parts, form, colors, hole, {
      wedgeCount: Math.round((hole.a + hole.b) * 17),
      width: 0.1,
      glass,
      ...SMALL,
      room: 'den',
      dune,
    });
    return addDen(parts, form, colors, hole, glass + 0.012 + SMALL.behind, SMALL.flare, i, dune);
  });
  addPorchDoor(parts, form, colors, glaze);
  const porchLamp = porchLampOf(form);
  parts.add(
    'doorLamp',
    turned(
      [
        [0.03, 0.05],
        [0.09, 0.03],
        [0.1, 0],
        [0.07, -0.035],
        [0.02, -0.05],
      ],
      porchLamp.toArray(),
      20,
    ),
    PALETTE.linen,
  );
  addCourt(parts, form, colors, dune);
  return { lantern: lanternOf(form), denLamp: dens[0]!, porchLamp };
}

const lanternOf = (form: Form): Vector3 =>
  caveOf(form)
    .lantern.clone()
    .add(new Vector3(form.glass.x, form.floor, form.glass.z));

export function describeBorn(built: ColonyObject, form: Form): HomeDescription {
  const { glass, floor, window, small, wall, about } = form;
  const cave = caveOf(form);
  const at = (x: number, y: number, z: number): Point => [glass.x + x, floor + y, glass.z + z];
  const lantern = lanternOf(form);
  const isHeavy = about.weight === 'heavy';
  const names = new Set<string>();
  built.root.traverse((child) => {
    if (child instanceof Mesh) names.add(child.name);
  });
  const [tx, tz] = cave.table;
  const porch = porchLampOf(form);
  const { at: foot, out } = wall.station(form.door.s);
  const path = foot.addScaledVector(out, 2.6);
  return {
    lamps: [
      { at: lantern.toArray(), room: 0 },
      {
        at: at(cave.bed.s - cave.bed.a + 0.2, cave.bed.base! + cave.bed.b * 0.8, cave.back - 0.7),
        room: 0,
      },
      { at: at(0.3, cave.high - 0.35, cave.back + 0.6), room: 0 },
      { at: at(-2.2, Math.min(1.9, cave.high - 0.5), -1.6), room: 0 },
      { at: at(0.9, Math.min(1.8, cave.high - 0.5), -1.1), room: 0 },
      { at: porch.toArray(), room: 2 },
    ],
    windows: [
      {
        center: glass.toArray(),
        heading: 0,
        width: window.a * 2 - 0.1,
        height: window.b * 2 - 0.1,
        room: 0,
      },
      ...small.map((hole) => ({
        center: wall
          .atHeight(hole.s, hole.y)
          .addScaledVector(wall.station(hole.s).out, -smallGlass(form))
          .toArray(),
        heading: -wall.shape.heading(hole.s),
        width: hole.a * 2 - 0.1,
        height: hole.b * 2 - 0.1,
        room: 1,
      })),
    ],
    stands: [
      { at: at(-1.12, 0, -1.02), heading: 0.35, seated: false, task: 'plant' },
      { at: at(tx - 0.35, 0, tz - 0.86), heading: 0.1, seated: false, task: 'table' },
      { at: at(-1.42, 0, -1.95), heading: 0.9, seated: true },
      { at: at(0.4, 0, -1.5), heading: -0.5, seated: true },
      { at: at(0.3, 0, -0.98), heading: -0.15, seated: false, low: true },
      { at: at(tx + 0.45, 0, tz - 0.86), heading: 0.05, seated: false },
      { at: at(-0.32, 0, -1.02), heading: 0.25, seated: false, low: true },
      ...(isHeavy ? [{ at: at(-0.1, 0, cave.back + 0.42), heading: 0, seated: true }] : []),
    ],
    rooms: { room: 0, den: 1, porch: 2 },
    shining: { lantern: 0, port: 2, doorLamp: 2, ...(names.has('ice') && { ice: 0 }) },
    door: [path.x, 0, path.z],
  };
}
