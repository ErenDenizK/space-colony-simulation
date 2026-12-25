import { Color, Vector3 } from 'three';
import type { ColonyObject } from '../../contract';
import type { HomeDescription, Point } from '../../homes/description';
import { blend, PALETTE } from '../../kit/palette';
import { type PartBin, turned } from '../../kit/shapes';
import { addCave, caveColors, caveOf } from './cave';
import { addCourt } from './court';
import type { BornForm, Colors, Form } from './form';
import { createDune } from './land';
import { addSmallWindow, smallGlass } from './niches';
import { addPorchDoor, type HungDoor } from './porch';
import { addRoundWindow } from './reveals';
import { addRoof } from './roof';

/** Where the stage and the picture hang the lamps, and the door that swings. */
export interface House {
  lantern: Vector3;
  denLamp: Vector3;
  porchLamp: Vector3;
  lockLamp: Vector3;
  door: HungDoor;
}

const LARGE = { behind: 0.5, flare: 0.3 };

function porchLampOf({ wall, door }: Form): Vector3 {
  const { out } = wall.station(door.s);
  return wall
    .atHeight(door.s, door.y + door.b)
    .addScaledVector(out, -0.42)
    .setY(door.y + door.b - 0.16);
}

export function addBornHouse(
  parts: PartBin,
  form: BornForm,
  colors: Colors,
  random: () => number,
): House {
  const { window, small, about } = form;
  const dune = createDune(form);
  parts.add('ground', dune.geometry, new Color(1, 1, 1));
  // Every family mixes its own glaze.
  const glaze =
    about.plan === 0 ? PALETTE.ink : blend(PALETTE.accent, colors.clay, about.isIce ? 0.1 : 0.3);
  addRoundWindow(parts, form, colors, window, {
    wedgeCount: Math.round((window.a + window.b) * 11),
    width: 0.2,
    glass: form.glassDepth,
    ...LARGE,
    isSmall: false,
    paint: caveColors(form, colors).above,
  });
  addCave(parts, form, colors, random, LARGE.behind, LARGE.flare);
  const dens = small.map((hole, i) => addSmallWindow(parts, form, colors, hole, i));
  const { door, lockLamp } = addPorchDoor(parts, form, colors, glaze);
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
  addCourt(parts, form, colors);
  addRoof(parts, form, colors, dune);
  return { lantern: lanternOf(form), denLamp: dens[0]!, porchLamp, lockLamp, door };
}

const lanternOf = (form: Form): Vector3 =>
  caveOf(form)
    .lantern.clone()
    .add(new Vector3(form.glass.x, form.floor, form.glass.z));

export function describeBorn(
  built: ColonyObject,
  form: BornForm,
  { denLamp, lockLamp }: { denLamp: Vector3; lockLamp: Vector3 },
): HomeDescription {
  const { glass, floor, window, small, wall } = form;
  const cave = caveOf(form);
  const at = (x: number, y: number, z: number): Point => [glass.x + x, floor + y, glass.z + z];
  const names = new Set<string>();
  built.root.traverse((child) => names.add(child.name));
  const { at: foot, out } = wall.station(form.door.s);
  const path = foot.addScaledVector(out, 2.6);
  return {
    lamps: [
      { at: lanternOf(form).toArray(), room: 0 },
      ...cave.lamps.map((lamp) => ({ at: at(...lamp), room: 0 })),
      { at: porchLampOf(form).toArray(), room: 2 },
      { at: denLamp.toArray(), room: 1 },
      { at: lockLamp.toArray(), room: 3 },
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
    stands: cave.stands.map(({ at: [x, z], ...rest }) => ({ at: at(x, 0, z), ...rest })),
    rooms: { room: 0, den: 1, porch: 2, lock: 3 },
    shining: { lantern: 0, port: 3, doorLamp: 2, ...(names.has('ice') && { ice: 0 }) },
    door: [path.x, 0, path.z],
  };
}
