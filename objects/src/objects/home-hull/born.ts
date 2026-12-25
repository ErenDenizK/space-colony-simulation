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
  freeRadius,
  lampOutline,
  lampOverTable,
  lockLamp,
  nestLamp,
  skinPaint,
  STOOLS,
  tableAt,
} from './born-room';
import type { Husk } from './husk';
import { createLitSkin } from './lit-skin';
import { v3 } from './furnish';

const WARM = new Color(1, 0.66, 0.36);
const ROOM_LIGHT = new Color(1, 0.75, 0.5);

export const bornForm = ({ weight = 1, size = 1, windows = 1 }: ParameterValues): BornForm =>
  new BornForm(Math.round(weight) as WeightClass, size, Math.round(windows));

export function buildBorn(context: BuildContext, values: ParameterValues): ColonyObject {
  const { surfaces, nightness, random } = context;
  const { lit = 1 } = values;
  const form = bornForm(values);
  const parts = new PartBin();
  addBornOutside(parts, form);
  addBornRoom(parts, form);

  const base = { vertexColors: true, color: 0xffffff, side: DoubleSide } as const;
  const root = new Group();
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
  add('cane', surfaces.createSurface({ ...base, roughness: 0.55, dust: 0.14, variation: 0.2 }));
  add('cloth', surfaces.createSurface({ ...base, roughness: 0.8, dust: 0.14, variation: 0.22 }));
  add('fittings', surfaces.createSurface({ ...base, roughness: 0.4, metalness: 0.5, dust: 0.1 }));
  const lamp = lampOverTable(form);
  add('room', inside(lamp, ROOM_LIGHT, 1.55 - 0.35 * nightness));
  add('nest', inside(nestLamp(form), ROOM_LIGHT, 0.95));
  add('lock', inside(lockLamp(form), new Color(1, 0.8, 0.56), 0.9));
  add('glow', surfaces.createGlow(new Color(1, 0.8, 0.56), (1.5 + nightness * 3) * lit), false);
  add('glass', surfaces.createGlass({ dust: 0.08 }), false);

  // The skins themselves are lamps by night, brightest where nothing hangs before them.
  const seed = random();
  const { floor, build, main, nest, lock } = form;
  const strength = lit * (0.1 + 0.85 * nightness);
  const skins: [string, Husk, number, number][] = [
    ['skin', main, 1, 0.02],
    ['nestSkin', nest, 0.8, nest.shareAt(floor - 0.03)],
    ['lockSkin', lock, 0.62, 0.02],
  ];
  for (const [name, husk, share, from] of skins)
    root.add(
      createLitSkin(surfaces, husk.skin(from, 0.985), {
        name,
        strength: strength * share,
        paint: skinPaint(floor, seed),
        glowAt: (across, y) => {
          const up = y - floor;
          // Below the floor there is no lamp, and light fades slowly into the reed behind the skin.
          const wall = 0.08 + 0.3 * smoothstep(-0.12, 0.3, up) + 0.62 * smoothstep(0.35, 1.7, up);
          const near = Math.exp(-(((up - 1.7) / (build.leaves * 0.75)) ** 2));
          const thin = 0.72 + 0.28 * (4 * across * (1 - across)) ** 0.6;
          const light = wall * near * thin;
          return new Color(1, 0.5, 0.2).lerp(new Color(1, 0.78, 0.5), light).multiplyScalar(light);
        },
      }),
    );
  // The belly of the small husk is clear, so that children can lie over the clouds.
  for (const { geometry } of nest.skin(0.02, nest.shareAt(floor - 0.03)))
    parts.add('film belly', geometry, PALETTE.linen);
  add('film belly', surfaces.createGlass({ opacity: 0.16, dust: 0.1 }), false);

  const { rows } = lampOutline(form);
  root.add(
    createLitCloth(surfaces, rows, {
      name: 'shade',
      color: PALETTE.linen,
      strength: 1.7 * lit,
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
  return { root, lamps };
}

const pointOf = ({ x, y, z }: Vector3): Point => [x, y, z];

export function describeBorn(values: ParameterValues): HomeDescription {
  const form = bornForm(values);
  const { floor, weight, main, nest } = form;
  const at = (x: number, z: number): Point => [x, floor, z];
  const table = tableAt();
  const child = childAt(form);
  const lamp = lampOverTable(form);
  const pane = (husk: Husk, opening: BornForm['window'], room: number) => ({
    center: pointOf(husk.beside(opening, 0, 0)),
    heading: opening.turn,
    // The largest rectangle that a pane without corners still fills well.
    width: opening.halfWidth * 1.8,
    height: opening.halfHeight * 1.76,
    room,
  });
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
      pane(main, form.window, 0),
      ...form.smalls.map((small) => pane(main, small, 0)),
      pane(nest, form.look, 1),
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
      ...STOOLS.map(([x, z]) => ({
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
