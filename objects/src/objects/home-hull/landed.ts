import { Color, DoubleSide, Group, Vector3 } from 'three';
import type { BuildContext, ColonyObject, Lamp, ParameterValues } from '../../contract';
import type { HomeDescription, Point } from '../../homes/description';
import { PALETTE } from '../../kit/palette';
import { Site } from '../../kit/making-site';
import { PartBin, stage } from '../../kit/shapes';
import { contactMesh } from '../../kit/soft-parts';
import { createLitCloth } from '../house/glow';
import type { WeightClass } from './born-form';
import { hangDoor } from './door-leaf';
import { v3 } from './furnish';
import { addCatcher } from './landed-catcher';
import { envelope, envelopeGlow, envelopePaint, holesOf, hood } from './landed-envelope';
import { END, FLOOR, LandedForm, LOCK, MAIN_LAMP, TABLE, TANK, WINDOW } from './landed-form';
import { addHold, HOLD_LAMP, HOLD_STOOL, holdShade } from './landed-hold';
import { addLandedHull } from './landed-hull';
import { addLandedPorch, DOOR_PIN } from './landed-porch';
import { addLandedRoom, lampShade, STOOL } from './landed-room';
import { addPassing, addTools, hullMaking, passingOf } from './making';
import { createLitSkin } from './lit-skin';

const WARM = new Color(1, 0.66, 0.36);
const ROOM_LIGHT = new Color(1, 0.75, 0.5);
const PORCH_LIGHT = new Color(1, 0.76, 0.48);

const landedForm = (
  { weight = 1, size = 1, windows = 1 }: ParameterValues,
  isSecond: boolean,
): LandedForm =>
  new LandedForm(
    Math.round(weight) as WeightClass,
    size,
    Math.round(windows),
    isSecond ? 'end' : 'long',
  );

export function buildLanded(
  context: BuildContext,
  values: ParameterValues,
  isSecond: boolean,
): { built: ColonyObject; description: HomeDescription } {
  const { surfaces, nightness } = context;
  const { lit = 1 } = values;
  const form = landedForm(values, isSecond);
  const parts = new PartBin();
  addLandedHull(parts, form);
  addCatcher(parts, form);
  addLandedPorch(parts, form);
  stage('room', () => (form.isLong ? addLandedRoom(parts, form) : addHold(parts, form)));
  addPassing(parts, form);
  const mainLamp = form.up(form.isLong ? MAIN_LAMP : HOLD_LAMP);

  // The house is drawn around its main room, and the whole around the middle of its place.
  const root = new Group();
  root.position.copy(form.shift);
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
  const hard = surfaces.createSurface({ ...base, roughness: 0.5, metalness: 0.04, dust: 0.16 });
  const glass = surfaces.createGlass({ dust: 0.12 });
  add('hard', hard);
  add('cloth', surfaces.createSurface({ ...base, roughness: 0.62, dust: 0.12, variation: 0.16 }));
  add(
    'fittings',
    surfaces.createSurface({ ...base, roughness: 0.38, metalness: 0.55, dust: 0.12 }),
  );
  add('porch', inside(form.porch(form.lantern), PORCH_LIGHT, 0.5 * nightness, 0.62));
  add('room', inside(mainLamp, ROOM_LIGHT, 1.5 - 0.35 * nightness));
  add('snug', inside(form.up(form.bunkLamp), ROOM_LIGHT, 0.9));
  add('lock', inside(form.porch(v3(LOCK.x, 2.6, LOCK.z + 0.3)), new Color(1, 0.8, 0.56), 0.9));
  add('glow', surfaces.createGlow(new Color(1, 0.8, 0.56), (1.5 + nightness * 3) * lit), false);
  add('glass', glass, false);

  // By night the frames of the hull stand dark before the light of the rooms.
  const patches = [...envelope(form), ...(form.isLong ? [] : [hood().patch])];
  const [paint, glow] = [envelopePaint(form), envelopeGlow(form)];
  const matrix = form.tank();
  for (const { geometry, places } of patches) {
    geometry.applyMatrix4(matrix);
    for (const place of places) place[1] += form.build.lift;
  }
  root.add(
    createLitSkin(surfaces, patches, {
      name: 'skin',
      strength: lit * (0.1 + 1.05 * nightness),
      paint: (patch, across, y) => paint(patch, across, y),
      glowAt: (across, y) => {
        const light = glow(across, y);
        return new Color(1, 0.5, 0.2).lerp(new Color(1, 0.76, 0.48), light).multiplyScalar(light);
      },
    }),
    createLitCloth(surfaces, form.isLong ? lampShade(form) : holdShade(form), {
      name: 'shade',
      color: PALETTE.linen,
      strength: (form.isLong ? 1.7 : 1.1) * lit,
      flip: true,
      texels: [4, 32],
      glowAt: (_u, v) => new Color(1, 0.62, 0.32).multiplyScalar(0.4 + 0.6 * Math.min(1, v * 1.5)),
    }),
    contactMesh(parts),
  );
  const { node, motion } = hangDoor(
    parts,
    { leaf: hard, leafGlass: glass },
    {
      at: form.porch(DOOR_PIN),
      axis: v3(0, 1, 0),
      // The hinges are at the right of the porch as it is drawn, and at the left in its mirror.
      radians: form.isLong ? 1.75 : -1.75,
    },
  );
  root.add(node);

  const tools = new Site();
  addTools(tools, form);
  const { temporary, steps } = tools.finish(surfaces);
  const making = hullMaking(
    form,
    [...passingOf(form).map((name) => parts.mesh(name, hard)), ...temporary],
    steps,
  );
  const { lantern, porthole, shift } = form;
  const lamps: Lamp[] =
    lit > 0
      ? [
          {
            position: mainLamp.clone().add(v3(0, -0.25, 0.3)),
            target: form.isLong ? v3(WINDOW.x, 0.5, 3.6) : v3(0, 0.4, END.z + 1.8),
            halfAngle: 0.8,
            color: WARM,
            intensity: 3.2 * lit,
            sizeMeters: 0.1,
          },
          {
            position: form.porch(lantern),
            target: form.porch(v3(LOCK.x + 0.4, 0.6, LOCK.doorZ + 0.2)),
            halfAngle: 1.2,
            color: PORCH_LIGHT,
            intensity: 1.6 * lit,
            sizeMeters: 0.18,
          },
          ...(form.isLong
            ? [
                {
                  position: form.up(form.bunkLamp),
                  target: form.up(v3(porthole.x, 1, 3.4)),
                  halfAngle: 0.5,
                  color: WARM,
                  intensity: 1.4 * lit,
                  sizeMeters: 0.1,
                },
              ]
            : []),
        ]
      : [];
  for (const lamp of lamps) {
    lamp.position = lamp.position.clone().add(shift);
    lamp.target = lamp.target.clone().add(shift);
  }
  return {
    built: { root: new Group().add(root), lamps, motions: { door: motion }, making },
    description: form.isLong ? describeLong(form) : describeHold(form),
  };
}

const pointOf = ({ x, y, z }: Vector3): Point => [x, y, z];

function describeLong(form: LandedForm): HomeDescription {
  const moved = (p: Vector3): Point => pointOf(form.up(p).add(form.shift));
  const at = (x: number, z: number, y = FLOOR): Point => moved(v3(x, y, z));
  return {
    lamps: [
      { at: moved(MAIN_LAMP), room: 0 },
      { at: at(-2.4, -0.3, 2.3), room: 0 },
      { at: at(0.3, -0.6, 2.2), room: 0 },
      { at: at(-2.3, 0.8, 2.2), room: 0 },
      { at: at(0.1, 0.9, 2.1), room: 0 },
      { at: moved(form.bunkLamp), room: 1 },
      ...entranceLamps(form),
    ],
    windows: [
      {
        center: at(WINDOW.x, WINDOW.z, WINDOW.y),
        heading: 0,
        width: WINDOW.width,
        height: WINDOW.height,
        room: 0,
      },
      { center: moved(form.porthole), heading: 0, width: 0.56, height: 0.56, room: 1 },
      ...(form.smallWindows >= 2
        ? [
            {
              center: at(form.left - TANK.dome, 0, TANK.y),
              heading: -Math.PI / 2,
              width: 0.68,
              height: 0.68,
              room: 1,
            },
          ]
        : []),
    ],
    stands: [
      { at: at(-1.92, 0.66), heading: -0.5, seated: false, task: 'plant' },
      { at: at(TABLE.x + 0.02, TABLE.z - 0.66), heading: -0.05, seated: false, task: 'table' },
      { at: at(-1.12, 0.86), heading: -0.1, seated: false, low: true },
      { at: at(STOOL[0], STOOL[1]), heading: 0.9, seated: true },
      { at: at(-2.1, -0.7), heading: 0.35, seated: true },
      { at: at(-1.05, -0.7), heading: 0.1, seated: true },
    ],
    ...common(form),
  };
}

function describeHold(form: LandedForm): HomeDescription {
  const moved = (p: Vector3): Point => pointOf(form.up(p).add(form.shift));
  const at = (x: number, z: number, y = FLOOR): Point => moved(v3(x, y, z));
  return {
    lamps: [
      { at: moved(HOLD_LAMP), room: 0 },
      { at: at(-0.2, -1.1, 2.6), room: 0 },
      { at: at(0.75, 0.2, 2.5), room: 0 },
      { at: at(-0.8, 1.5, 2.4), room: 0 },
      { at: at(0.7, 1.7, 2.4), room: 0 },
      { at: moved(form.bunkLamp), room: 1 },
      ...entranceLamps(form),
    ],
    windows: [
      {
        center: at(0, END.z + 0.06, WINDOW.y),
        heading: 0,
        width: WINDOW.width,
        height: WINDOW.height,
        room: 0,
      },
      ...holesOf(form).map(({ x, angle }, i) => {
        const side = v3(x, TANK.y + TANK.radius * Math.sin(angle), TANK.radius * Math.cos(angle));
        return {
          center: pointOf(side.applyMatrix4(form.tank()).add(form.shift)),
          heading: Math.PI / 2,
          width: 0.56,
          height: 0.56,
          room: i === 0 ? 1 : 0,
        };
      }),
    ],
    stands: [
      { at: at(-0.2, -0.52), heading: 0.1, seated: false, task: 'table' },
      { at: at(0.76, 1.6), heading: 0.9, seated: false, task: 'plant' },
      { at: at(-0.62, 2.04, FLOOR + 0.2), heading: 0.15, seated: false, low: true },
      { at: at(-1.04, 1.0), heading: 0.9, seated: true },
      { at: at(HOLD_STOOL[0], HOLD_STOOL[1]), heading: -0.7, seated: true },
      { at: at(-1.04, 0.22), heading: 0.8, seated: true },
    ],
    ...common(form),
  };
}

const entranceLamps = (form: LandedForm): HomeDescription['lamps'] => [
  { at: pointOf(form.porch(v3(LOCK.x, 2.6, 0.9)).add(form.shift)), room: 2 },
  { at: pointOf(form.porch(form.lantern).add(form.shift)), room: 3 },
];

const common = (form: LandedForm): Pick<HomeDescription, 'rooms' | 'shining' | 'door'> => ({
  rooms: { room: 0, snug: 1, lock: 2, porch: 3 },
  shining: { shade: 0, skin: 0, glow: 3 },
  ...(form.doorway && { door: form.doorway }),
});
