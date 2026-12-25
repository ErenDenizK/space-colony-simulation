import { Color, DoubleSide, Group, type Mesh, type Vector3 } from 'three';
import type { BuildContext, ColonyObject, Lamp, ParameterValues } from '../../contract';
import type { HomeDescription, Point } from '../../homes/description';
import { PALETTE } from '../../kit/palette';
import { PartBin } from '../../kit/shapes';
import { contactMesh } from '../../kit/soft-parts';
import { createLitCloth } from '../house/glow';
import type { WeightClass } from './born-form';
import { v3 } from './furnish';
import {
  FLOOR,
  LandedForm,
  LOCK,
  MAIN_LAMP,
  NOSE,
  PORCH,
  TABLE,
  TANK,
  WINDOW,
} from './landed-form';
import { addLandedHull } from './landed-hull';
import { addLandedPorch } from './landed-porch';
import { addLandedRoom, lampShade, STOOL } from './landed-room';

const WARM = new Color(1, 0.66, 0.36);
const ROOM_LIGHT = new Color(1, 0.75, 0.5);
const PORCH_LIGHT = new Color(1, 0.76, 0.48);

const landedForm = ({ weight = 1, size = 1, windows = 1 }: ParameterValues): LandedForm =>
  new LandedForm(Math.round(weight) as WeightClass, size, Math.round(windows));

export function buildLanded(context: BuildContext, values: ParameterValues): ColonyObject {
  const { surfaces, nightness, random } = context;
  const { lit = 1 } = values;
  const form = landedForm(values);
  const parts = new PartBin();
  addLandedHull(parts, form, random);
  addLandedPorch(parts, form);
  addLandedRoom(parts, form);

  const root = new Group();
  root.position.x = form.shift;
  const base = { vertexColors: true, color: 0xffffff, side: DoubleSide } as const;
  const add = (group: string, ...rest: [Parameters<PartBin['mesh']>[1], boolean?]): void => {
    root.add(parts.mesh(group, ...rest));
  };
  const inside = (position: Vector3, color: Color, intensity: number, roughness = 0.8) =>
    surfaces.createSurface({
      ...base,
      roughness,
      dust: 0,
      room: { position, color, intensity: intensity * lit + 0.02 },
    });
  add('hard', surfaces.createSurface({ ...base, roughness: 0.5, metalness: 0.04, dust: 0.16 }));
  add('cloth', surfaces.createSurface({ ...base, roughness: 0.62, dust: 0.12, variation: 0.16 }));
  add(
    'fittings',
    surfaces.createSurface({ ...base, roughness: 0.38, metalness: 0.55, dust: 0.12 }),
  );
  add('porch', inside(form.lantern, PORCH_LIGHT, 0.5 * nightness, 0.62));
  add('room', inside(MAIN_LAMP, ROOM_LIGHT, 1.5 - 0.35 * nightness));
  add('snug', inside(form.bunkLamp, ROOM_LIGHT, 0.9));
  add('lock', inside(v3(LOCK.x, 2.6, 1.4), new Color(1, 0.8, 0.56), 0.9));
  add('glow', surfaces.createGlow(new Color(1, 0.8, 0.56), (1.5 + nightness * 3) * lit), false);
  add('glass', surfaces.createGlass({ dust: 0.12 }), false);
  const shade: Mesh = createLitCloth(surfaces, lampShade(), {
    name: 'shade',
    color: PALETTE.linen,
    strength: 1.7 * lit,
    flip: true,
    texels: [4, 32],
    glowAt: (_u, v) => new Color(1, 0.62, 0.32).multiplyScalar(0.4 + 0.6 * Math.min(1, v * 1.5)),
  });
  root.add(shade, contactMesh(parts));

  const { lantern, porthole, shift } = form;
  const lamps: Lamp[] =
    lit > 0
      ? [
          {
            position: MAIN_LAMP.clone().add(v3(0, -0.2, 0.3)),
            target: v3(WINDOW.x, 0.5, 3.6),
            halfAngle: 0.8,
            color: WARM,
            intensity: 3.2 * lit,
            sizeMeters: 0.1,
          },
          {
            position: lantern.clone(),
            target: v3(NOSE.x - 0.2, 0.6, NOSE.z + 1.2),
            halfAngle: 1.2,
            color: PORCH_LIGHT,
            intensity: 1.6 * lit,
            sizeMeters: 0.18,
          },
          {
            position: form.bunkLamp,
            target: v3(porthole.x, 1, 3.4),
            halfAngle: 0.5,
            color: WARM,
            intensity: 1.4 * lit,
            sizeMeters: 0.1,
          },
        ]
      : [];
  for (const lamp of lamps) {
    lamp.position = lamp.position.clone().add(v3(shift, 0, 0));
    lamp.target.x += shift;
  }
  return { root, lamps };
}

export function describeLanded(values: ParameterValues): HomeDescription {
  const form = landedForm(values);
  const { shift } = form;
  const moved = ({ x, y, z }: Vector3): Point => [x + shift, y, z];
  const at = (x: number, z: number): Point => [x + shift, FLOOR, z];
  return {
    lamps: [
      { at: moved(MAIN_LAMP), room: 0 },
      { at: at(-2.4, -0.3).map((v, i) => (i === 1 ? 2.3 : v)) as unknown as Point, room: 0 },
      { at: [0.3 + shift, 2.2, -0.6], room: 0 },
      { at: [-2.3 + shift, 2.2, 0.8], room: 0 },
      { at: [0.1 + shift, 2.1, 0.9], room: 0 },
      { at: moved(form.bunkLamp), room: 1 },
      { at: [LOCK.x + shift, 2.6, 1.0], room: 2 },
      { at: moved(form.lantern), room: 3 },
    ],
    windows: [
      {
        center: [WINDOW.x + shift, WINDOW.y, WINDOW.z],
        heading: 0,
        width: WINDOW.width,
        height: WINDOW.height,
        room: 0,
      },
      { center: moved(form.porthole), heading: 0, width: 0.56, height: 0.56, room: 1 },
      ...(form.smallWindows >= 2
        ? [
            {
              center: [form.left - TANK.dome + shift, TANK.y, 0] as Point,
              heading: -Math.PI / 2,
              width: 0.68,
              height: 0.68,
              room: 1,
            },
          ]
        : []),
    ],
    stands: [
      { at: at(-2.22, 0.72), heading: 0.45, seated: false, task: 'plant' },
      { at: at(TABLE.x - 0.12, TABLE.z - 0.66), heading: -0.05, seated: false, task: 'table' },
      { at: at(-0.95, 0.86), heading: -0.1, seated: false, low: true },
      { at: at(STOOL[0], STOOL[1]), heading: 0.9, seated: true },
      { at: at(-1.62, -0.7), heading: 0.2, seated: true },
      { at: at(-2.15, -0.7), heading: 0.35, seated: true },
    ],
    rooms: { room: 0, snug: 1, lock: 2, porch: 3 },
    shining: { shade: 0, glow: 3 },
    door: [LOCK.x + shift, 0, PORCH.front + 1.1],
  };
}
