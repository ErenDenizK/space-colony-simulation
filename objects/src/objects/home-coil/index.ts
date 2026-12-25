import {
  Color,
  DataTexture,
  DoubleSide,
  Float32BufferAttribute,
  Group,
  LinearFilter,
  Mesh,
  RGBAFormat,
  SRGBColorSpace,
  SphereGeometry,
  Vector3,
} from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import type {
  BuildContext,
  ColonyObject,
  Lamp,
  ObjectDefinition,
  ParameterValues,
} from '../../contract';
import { HOME_PARAMETERS, type HomeModule, type Point } from '../../homes/description';
import { createRandom } from '../../kit/random';
import { PALETTE } from '../../kit/palette';
import { PartBin, turned } from '../../kit/shapes';
import { addBornParts, HERE } from './born';
import { type Form, planForm } from './form';
import { addLandedParts, type Entrance } from './landed';
import { MeshWriter } from './mesh-writer';
import { floorSlab } from './places';
import { planRoom, type RoomReport } from './room';
import { addBornRoom } from './room-born';
import { addLandedRoom } from './room-landed';
import { buildShellGeometry, planShell, type ShellPlan, writeFill } from './shell';
import { writeDrift, writePaving } from './site';

const WARM = new Color(1, 0.72, 0.43);

interface Built {
  form: Form;
  plan: ShellPlan;
  parts: PartBin;
  room: RoomReport;
  entrance: Entrance & { well: Vector3 };
}

/** Everything that follows from the parameters alone. */
function assemble(values: ParameterValues): Built {
  const form = planForm(values);
  const plan = planShell(form);
  const parts = new PartBin();
  const entrance = form.isBorn ? addBornParts(parts, plan) : addLandedParts(parts, plan);
  if (form.lift > 0)
    parts.add('hard', floorSlab(plan), form.isBorn ? HERE.bambooDark : PALETTE.shell);
  const space = planRoom(plan);
  const random = createRandom(Math.round((values.size ?? 1) * 100) + (values.windows ?? 1));
  const room = form.isBorn ? addBornRoom(parts, space) : addLandedRoom(parts, space, random);
  if (!form.isBorn) addPaperLantern(parts, room.lantern);
  return { form, plan, parts, room, entrance };
}

/** Folded paper on hoops: it came flat, in somebody's own bag. */
function addPaperLantern(parts: PartBin, at: Vector3): void {
  const folds = 8;
  parts.add(
    'lantern',
    turned(
      Array.from({ length: folds * 2 + 1 }, (_, i) => {
        const v = i / (folds * 2);
        const radius = 0.09 + 0.1 * Math.sin(Math.PI * v) ** 0.7 + (i % 2 ? 0.01 : 0);
        return [radius, 0.34 * (v - 0.5)] as const;
      }),
      at.toArray(),
      24,
    ),
    PALETTE.linen,
  );
}

/** From dark ice to ice with a lamp close behind it. */
function createIceLight(): DataTexture {
  const width = 32;
  const data = new Uint8Array(width * 4);
  for (let x = 0; x < width; x += 1) {
    const u = x / (width - 1);
    // Ice swallows red first, so what comes from deep inside is less warm than the lamp.
    const light = new Color(0.2, 0.5, 0.72)
      .lerp(new Color(1, 0.66, 0.34), u ** 0.8)
      .multiplyScalar(u ** 1.4);
    light.convertLinearToSRGB();
    data.set(
      [light.r, light.g, light.b, 1].map((v) => Math.round(v * 255)),
      x * 4,
    );
  }
  const map = new DataTexture(data, width, 1, RGBAFormat);
  map.colorSpace = SRGBColorSpace;
  map.minFilter = map.magFilter = LinearFilter;
  map.needsUpdate = true;
  return map;
}

function build(context: BuildContext, values: ParameterValues): ColonyObject {
  const { surfaces, nightness, footing } = context;
  const lit = values.lit ?? 1;
  const { form, plan, parts, room, entrance } = assemble(values);
  const home = new Group();
  home.position.z = form.shift;
  const add = (mesh: Mesh): void => void home.add(mesh);

  const paving = new MeshWriter(form.isIce);
  writePaving(paving, plan);
  const dust = surfaces.world.worldDust.value;
  // The wall is the ground of the place, wetted and bound, so it takes its color from there.
  const wallColor = form.isIce
    ? new Color(0.47, 0.67, 0.78)
    : dust.clone().lerp(new Color(0.74, 0.69, 0.6), form.isBorn ? 0.58 : 0.74);
  const surface = {
    color: wallColor,
    roughness: form.isIce ? 0.42 : 0.9,
    vertexColors: true,
    dust: form.isIce ? 0.12 : 0.4,
    dustBandMeters: 0.35,
    variation: 0.2,
    variationMeters: 2.4,
    ...(form.isIce && {
      emissive: new Color(1, 1, 1),
      emissiveMap: createIceLight(),
      emissiveIntensity: lit * (0.12 + 0.5 * nightness),
    }),
  };
  const shell = [buildShellGeometry(plan)];
  if (form.isIce && form.isBorn) {
    // Around window and door the wall is one clear sheet, and the room shines through it.
    const { geometry } = parts.mesh('ice', surfaces.ground);
    const count = geometry.getAttribute('position').count;
    const light = Array.from({ length: count }, () => [0.62, 0.5]).flat();
    geometry.setAttribute('uv', new Float32BufferAttribute(light, 2));
    shell.push(geometry);
  }
  const coils = new Mesh(mergeGeometries(shell), surfaces.createSurface(surface));
  coils.name = 'shell';
  coils.castShadow = coils.receiveShadow = true;
  add(coils);
  const path = new Mesh(paving.build(), coils.material);
  path.name = 'shell';
  path.receiveShadow = true;
  add(path);

  if (footing !== 'deck') {
    const soil = new MeshWriter();
    writeFill(soil, plan);
    writeDrift(soil, plan);
    const ground = new Mesh(soil.build(), surfaces.ground);
    ground.name = 'ground';
    ground.castShadow = ground.receiveShadow = true;
    add(ground);
  }

  const base = { vertexColors: true, color: 0xffffff, side: DoubleSide } as const;
  add(
    parts.mesh(
      'hard',
      surfaces.createSurface({
        ...base,
        roughness: 0.72,
        dust: 0.3,
        dustBandMeters: 0.4,
        variation: 0.14,
      }),
    ),
  );
  add(
    parts.mesh(
      'fittings',
      surfaces.createSurface({ ...base, roughness: 0.4, metalness: 0.55, dust: 0.25 }),
    ),
  );
  add(parts.mesh('glass', surfaces.createGlass({ opacity: 0.08, dust: 0.1 }), false));
  const inside = (group: string, position: Vector3, intensity: number): void =>
    add(
      parts.mesh(
        group,
        surfaces.createSurface({
          ...base,
          roughness: 0.85,
          dust: 0,
          variation: 0,
          room: { position, color: WARM, intensity: lit * intensity },
        }),
      ),
    );
  inside('room', room.lamps[0]!, 1.45 - 0.3 * nightness);
  inside('hall', entrance.hall, 0.9);
  entrance.nooks.forEach((at, i) => inside(`nook${i}`, at, 0.6 + 0.5 * nightness));
  if (!form.isBorn) inside('porch', entrance.lamp, 0.3 * nightness);
  const glow = (group: string, color: number, strength: number): void =>
    add(parts.mesh(group, surfaces.createGlow(color, lit * strength), false));
  glow('glow', 0xffd2a0, 0.8 + nightness * 4);
  glow('lantern', 0xffb978, 1.5);

  const { well } = entrance;
  const wide = form.isDome ? 0.75 : form.isBorn ? 0.66 : 0.44;
  const skylight = new Mesh(
    new SphereGeometry(wide, 24, 5, 0, Math.PI * 2, 0, Math.PI / 2)
      .scale(1, 0.16, form.isDome ? 0.7 : 1)
      .translate(well.x, well.y - 0.05, well.z),
    surfaces.createGlow(0xffc48a, lit * (0.6 + nightness * 1.1)),
  );
  skylight.name = 'skylight';
  add(skylight);

  const root = new Group();
  root.add(home);
  const { window } = form;
  const lamps: Lamp[] = [
    {
      position: room.lamps[0]!.clone().add(new Vector3(0.05, 0.1, 0.4)),
      target: new Vector3(window.x + 0.1, 0.3, plan.glassZ + 2.6),
      halfAngle: 0.95,
      color: WARM,
      intensity: lit * 4,
      sizeMeters: 0.08,
    },
    {
      position: entrance.lamp.clone(),
      target: entrance.target.clone(),
      halfAngle: 1.2,
      color: new Color(1, 0.76, 0.48),
      intensity: lit * 1.1,
      sizeMeters: 0.2,
    },
  ];
  for (const lamp of lamps) {
    lamp.position.z += form.shift;
    lamp.target.z += form.shift;
  }
  return { root, lamps };
}

/**
 * One line of wet soil or slush, laid around an inflated room by a machine from the ship. It starts
 * on the ground, winds around the house, and ends on top.
 */
export const definition: ObjectDefinition = {
  id: 'home-coil',
  title: 'Wound home',
  radiusMeters: 6.4,
  heightMeters: 5,
  shots: {
    close: { position: [-0.62, 1.78, 5.9], target: [-1.5, 1.6, 1.8], fovDegrees: 42 },
    window: { position: [-1.0, 1.72, 3.4], target: [-1.8, 1.45, 0], fovDegrees: 58 },
    door: { position: [2.4, 1.75, 6.6], target: [2.9, 1.4, 1.6], fovDegrees: 46 },
    back: { position: [7.5, 3.2, -9.5], target: [0.3, 1.8, -1], fovDegrees: 44 },
    side: { position: [-10.5, 2.4, 3.2], target: [-3, 1.7, -0.6], fovDegrees: 42 },
    neighbors: { position: [-9.2, 2.3, -7.2], target: [-2.6, 1.7, -1.4], fovDegrees: 42 },
    ground: { position: [6.6, 1.5, 6.9], target: [4.4, 0.4, 3], fovDegrees: 38 },
    roof: { position: [3.5, 8.5, 9], target: [-0.4, 3.2, -0.8], fovDegrees: 44 },
  },
  parameters: {
    ...HOME_PARAMETERS,
    windows: { label: 'Small windows', min: 0, max: 2, step: 1, initial: 1 },
    size: { label: 'Length', min: 0.94, max: 1.06, step: 0.02, initial: 1 },
  },
  build,
};

export const describeHome: HomeModule['describeHome'] = (_built, values) => {
  const { form, plan, room, entrance } = assemble(values);
  const moved = (p: Vector3 | Point): Point => {
    const [x, y, z] = p instanceof Vector3 ? p.toArray() : p;
    return [x, y, z + form.shift];
  };
  const { window } = form;
  const ports = plan.ports.map(({ opening, width }) => {
    const line = plan.ring.at(opening.center);
    const at = plan.wall.place?.(opening.center, form.floor + 1.36) ?? line;
    return {
      center: moved([at.x - line.nx * 0.4, form.floor + 1.36, at.z - line.nz * 0.4]),
      heading: Math.atan2(line.nx, line.nz),
      width,
      height: Math.min(width, 0.5),
      room: 0,
    };
  });
  const inRoom = [...room.lamps, ...entrance.nooks].slice(0, 5);
  while (inRoom.length < 5) inRoom.push(room.lamps[0]!.clone().add(new Vector3(0.6, 0, -1)));
  return {
    lamps: [
      ...inRoom.map((at) => ({ at: moved(at), room: 0 })),
      { at: moved(entrance.hall), room: 1 },
      { at: moved(entrance.lamp), room: 2 },
    ],
    windows: [
      {
        center: moved([window.x, window.y, plan.glassZ]),
        heading: 0,
        width: window.width,
        height: window.height,
        room: 0,
      },
      ...ports,
    ],
    stands: room.stands.map((stand) => ({ ...stand, at: moved(stand.at) })),
    rooms: {
      room: 0,
      hall: 1,
      ...Object.fromEntries(entrance.nooks.map((_, i) => [`nook${i}`, 0])),
      ...(!form.isBorn && { porch: 2 }),
    },
    shining: { glow: 2, lantern: 0, skylight: 0, ...(form.isIce && { shell: 0 }) },
    door: moved(entrance.step),
  };
};
