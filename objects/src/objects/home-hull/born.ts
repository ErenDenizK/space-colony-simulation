import { Color, DoubleSide, Group, type Mesh, type Vector3 } from 'three';
import type { BuildContext, ColonyObject, Lamp, ParameterValues } from '../../contract';
import type { HomeDescription, Point } from '../../homes/description';
import { PALETTE } from '../../kit/palette';
import { PartBin, smoothstep } from '../../kit/shapes';
import { contactMesh } from '../../kit/soft-parts';
import { createLitCloth } from '../house/glow';
import { BornForm, type WeightClass } from './born-form';
import { addBornOutside, lampOverDoor } from './born-outside';
import {
  addBornRoom,
  childAt,
  clearFrom,
  freeRadius,
  lampOutline,
  lampOverTable,
  lockLamp,
  nestLamp,
  skinPaint,
  stoolsAt,
  tableAt,
} from './born-room';
import { doorHinge } from './born-outside';
import { hangDoor } from './door-leaf';
import type { Husk, SkinPatch } from './husk';
import { createLitSkin } from './lit-skin';
import { bornMaking } from './born-making';
import { v3 } from './furnish';

const WARM = new Color(1, 0.66, 0.36);
const ROOM_LIGHT = new Color(1, 0.75, 0.5);

const bornForm = (
  { weight = 1, size = 1, windows = 1 }: ParameterValues,
  isTwin: boolean,
): BornForm => new BornForm(Math.round(weight) as WeightClass, size, Math.round(windows), isTwin);

export function buildBorn(
  context: BuildContext,
  values: ParameterValues,
  isSecond: boolean,
): { built: ColonyObject; description: HomeDescription } {
  const { surfaces, nightness, random } = context;
  const { lit = 1 } = values;
  const form = bornForm(values, isSecond);
  const parts = new PartBin();
  addBornOutside(parts, form);
  addBornRoom(parts, form);

  const base = { vertexColors: true, color: 0xffffff, side: DoubleSide } as const;
  // The house is drawn around its main room, and the whole around the middle of its place.
  const root = new Group();
  root.position.copy(v3(form.shift, 0, 0));
  const add = (group: string, ...rest: [Parameters<PartBin['mesh']>[1], boolean?]): Mesh => {
    const mesh = parts.mesh(group, ...rest);
    root.add(mesh);
    return mesh;
  };
  const inside = (position: Vector3, color: Color, intensity: number) =>
    surfaces.createSurface({
      ...base,
      roughness: 0.78,
      dust: 0,
      room: { position, color, intensity: intensity * lit + 0.02 },
    });
  const cane = surfaces.createSurface({
    ...base,
    roughness: 0.55,
    dust: 0.14,
    variation: 0.2,
  });
  add('cane', cane);
  add('cloth', surfaces.createSurface({ ...base, roughness: 0.8, dust: 0.14, variation: 0.22 }));
  add('fittings', surfaces.createSurface({ ...base, roughness: 0.4, metalness: 0.5, dust: 0.1 }));
  const lamp = lampOverTable(form);
  add('room', inside(lamp, ROOM_LIGHT, 1.55 - 0.35 * nightness));
  add('nest', inside(nestLamp(form), ROOM_LIGHT, form.isTwin ? 1.9 : 1.1));
  add('lock', inside(lockLamp(form), new Color(1, 0.8, 0.56), 0.9));
  add('glow', surfaces.createGlow(new Color(1, 0.8, 0.56), (1.5 + nightness * 3) * lit), false);
  const glass = surfaces.createGlass({ dust: 0.08 });
  add('glass', glass, false);

  // The skins themselves are lamps by night, brightest where nothing hangs before them.
  const seed = random();
  const { floor, build, main, nest, lock } = form;
  const strength = lit * (0.08 + 0.6 * nightness);
  const film = (patches: readonly SkinPatch[]): void => {
    for (const { geometry } of patches) parts.add('film', geometry, PALETTE.linen);
  };
  // Above the gutter every second field of the large husk is clear, and so is all of the garden
  // above the beds. The belly of the children's husk is clear too, so that they lie over the clouds.
  const [mainShare, nestShare] = [main, nest].map((husk) => husk.shareAt(clearFrom(form, husk)));
  const upper = main.skin(mainShare!, 0.985);
  film(upper.filter((_, i) => i % 2 === 1));
  const under = nest.shareAt(floor - 0.03);
  film(form.isTwin ? nest.skin(nestShare!, 0.985) : nest.skin(0.02, under));
  const skins: [string, SkinPatch[], number][] = [
    ['skin', [...main.skin(0.02, mainShare!), ...upper.filter((_, i) => i % 2 === 0)], 1],
    ['nestSkin', form.isTwin ? nest.skin(0.02, nestShare!) : nest.skin(under, 0.985), 0.85],
    ['lockSkin', lock.skin(0.02, 0.985), 0.6],
  ];
  for (const [name, patches, share] of skins)
    root.add(
      createLitSkin(surfaces, patches, {
        name,
        strength: strength * share,
        paint: skinPaint(floor, seed),
        glowAt: (across, y) => {
          const up = y - floor;
          // Below the floor there is no lamp. The reed on the wall and the seats before it keep the
          // light of the first meter dim, and it fades again toward the tip.
          const wall = 0.05 + 0.2 * smoothstep(-0.12, 0.3, up) + 0.75 * smoothstep(0.5, 1.75, up);
          const near = Math.exp(-(((up - 1.8) / (build.leaves * 0.5)) ** 2));
          const thin = 0.45 + 0.55 * (4 * across * (1 - across)) ** 0.8;
          const light = wall * near * thin;
          return new Color(1, 0.36, 0.1)
            .lerp(new Color(1, 0.68, 0.34), light)
            .multiplyScalar(light);
        },
      }),
    );
  add('film', surfaces.createGlass({ opacity: 0.16, dust: 0.1 }), false);

  const { rows } = lampOutline(form);
  root.add(
    createLitCloth(surfaces, rows, {
      name: 'shade',
      color: PALETTE.linen,
      strength: (form.isTwin ? 0.75 : 1.5) * lit,
      flip: true,
      texels: [4, 128],
      glowAt: (_u, v) => {
        const heart = Math.exp(-(((v - 0.42) / 0.34) ** 2));
        const light = 0.42 + 0.58 * heart;
        return new Color(0.9, 0.36, 0.1).lerp(new Color(1, 0.8, 0.5), light).multiplyScalar(light);
      },
    }),
    contactMesh(parts),
  );

  const { node, motion } = hangDoor(parts, { leaf: cane, leafGlass: glass }, doorHinge(form));
  root.add(node);

  const door = lampOverDoor(form);
  const window = form.windowCenter;
  const lamps: Lamp[] =
    lit > 0
      ? [
          {
            position: lamp.clone().add(v3(0.05, -0.3, 0.4)),
            target: v3(window.x, form.floor - 0.6, window.z + 1.6),
            halfAngle: 0.84,
            color: WARM,
            intensity: 3 * lit,
            sizeMeters: 0.1,
          },
          {
            position: door,
            target: v3(door.x, 0, door.z + 0.5),
            halfAngle: 1.2,
            color: new Color(1, 0.76, 0.48),
            intensity: 1.4 * lit,
            sizeMeters: 0.18,
          },
        ]
      : [];
  for (const { position, target } of lamps) for (const p of [position, target]) p.x += form.shift;
  return {
    built: {
      root: new Group().add(root),
      lamps,
      motions: { door: motion },
      making: bornMaking(form, surfaces),
    },
    description: describeBorn(form),
  };
}

const pointOf = ({ x, y, z }: Vector3): Point => [x, y, z];

function describeBorn(form: BornForm): HomeDescription {
  const seen = form.isTwin ? describeTwin(form) : describeBud(form);
  const moved = ([x, y, z]: Point): Point => [x + form.shift, y, z];
  return {
    ...seen,
    lamps: seen.lamps.map((lamp) => ({ ...lamp, at: moved(lamp.at) })),
    windows: seen.windows.map((window) => ({ ...window, center: moved(window.center) })),
    stands: seen.stands.map((stand) => ({ ...stand, at: moved(stand.at) })),
    door: moved(seen.door),
  };
}

const paneOf = (
  husk: Husk,
  opening: BornForm['window'],
  room: number,
): HomeDescription['windows'][number] => ({
  center: pointOf(husk.beside(opening, 0, 0)),
  heading: opening.turn,
  // The largest rectangle that a pane without corners still fills well.
  width: opening.halfWidth * 1.8,
  height: opening.halfHeight * 1.76,
  room,
});

/** The second plan: the loom at the back, supper at the right, and the garden behind the wall. */
function describeTwin(form: BornForm): HomeDescription & { door: Point } {
  const { floor, main, nest } = form;
  const at = (x: number, z: number): Point => [x, floor, z];
  const table = tableAt(form);
  const { x: gx, z: gz } = nest.form.center;
  return {
    lamps: [
      { at: pointOf(lampOverTable(form)), room: 0 },
      { at: [-1.1, floor + 1.7, -0.5], room: 0 },
      { at: [0.4, floor + 1.6, -1.2], room: 0 },
      { at: [-0.7, floor + 1.4, 0.9], room: 0 },
      { at: pointOf(nestLamp(form)), room: 1 },
      { at: [gx + 0.6, floor + 1.4, gz + 0.5], room: 1 },
      { at: pointOf(lockLamp(form)), room: 2 },
      { at: pointOf(lampOverDoor(form)), room: 3 },
    ],
    windows: [
      paneOf(main, form.window, 0),
      ...form.smalls.map((small) => paneOf(main, small, 0)),
      paneOf(nest, form.look, 1),
    ],
    stands: [
      { at: at(-1.12, -0.3), heading: 0.35, seated: false },
      { at: at(table.x - 0.42, table.z - 0.82), heading: 0.05, seated: false, task: 'table' },
      { at: pointOf(childAt(form)), heading: 0.15, seated: false, low: true },
      ...stoolsAt(form).map(([x, z]) => ({
        at: at(x, z),
        heading: x > 0.5 ? -0.8 : 0.9,
        seated: true,
      })),
    ],
    rooms: { room: 0, nest: 1, lock: 2 },
    shining: { shade: 0, skin: 0, nestSkin: 1, lockSkin: 2, glow: 3 },
    door: [form.landing.x, 0, form.landing.end + 0.2],
  };
}

function describeBud(form: BornForm): HomeDescription & { door: Point } {
  const { floor, weight, main, nest } = form;
  const at = (x: number, z: number): Point => [x, floor, z];
  const table = tableAt(form);
  const child = childAt(form);
  const lamp = lampOverTable(form);
  const seat = freeRadius(form, 0.45) - 0.27;
  const onBench = (turn: number): { at: Point; heading: number; seated: boolean } => ({
    at: at(Math.sin(turn) * seat, Math.cos(turn) * seat * 0.93),
    heading: turn - Math.PI,
    seated: true,
  });
  return {
    lamps: [
      { at: pointOf(lamp), room: 0 },
      { at: [-1.2, floor + 1.5, -1.3], room: 0 },
      { at: [1.3, floor + 1.4, -0.9], room: 0 },
      { at: [-1.1, floor + 1.3, 0.9], room: 0 },
      { at: [1.1, floor + 1.3, 1.0], room: 0 },
      { at: pointOf(nestLamp(form)), room: 1 },
      { at: pointOf(lockLamp(form)), room: 2 },
      { at: pointOf(lampOverDoor(form)), room: 3 },
    ],
    windows: [
      paneOf(main, form.window, 0),
      ...form.smalls.map((small) => paneOf(main, small, 0)),
      paneOf(nest, form.look, 1),
    ],
    stands: [
      {
        at: at(-0.8, main.at(0, main.shareAt(floor + 0.3)).z - 0.95),
        heading: -0.1,
        seated: false,
        task: 'plant',
      },
      { at: at(table.x - 0.3, table.z - 0.72), heading: 0.05, seated: false, task: 'table' },
      { at: pointOf(child), heading: -0.15, seated: false, low: true },
      ...stoolsAt(form).map(([x, z]) => ({
        at: at(x, z),
        heading: Math.atan2(table.x - x, table.z - z + 0.75),
        seated: true,
      })),
      { at: at(table.x + 0.35, table.z - 0.8), heading: -0.1, seated: false },
      ...(weight === 2 ? [] : [onBench(-2.42), onBench(-2.75)]),
    ],
    rooms: { room: 0, nest: 1, lock: 2 },
    shining: { shade: 0, skin: 0, nestSkin: 1, lockSkin: 2, glow: 3 },
    door: [form.landing.x, 0, form.landing.end + 0.2],
  };
}
