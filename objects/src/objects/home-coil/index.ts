import {
  type BufferGeometry,
  Color,
  DataTexture,
  DoubleSide,
  Float32BufferAttribute,
  Group,
  LinearFilter,
  type Material,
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
  Motion,
  ObjectDefinition,
  ParameterValues,
} from '../../contract';
import { HOME_PARAMETERS, type HomeModule, type Point } from '../../homes/description';
import { PALETTE } from '../../kit/palette';
import { PartBin, smoothstep, turned } from '../../kit/shapes';
import { addBornParts, HERE } from './born';
import { type Form, planForm, type PlanNumber } from './form';
import { addLandedParts, type Entrance, type Well } from './landed';
import { planMaking } from './making';
import { MeshWriter } from './mesh-writer';
import { floorSlab } from './places';
import { planRoom, type RoomReport } from './room';
import { addAlcoveRoom } from './room-alcove';
import { addPottery } from './room-born';
import { addEveningRoom } from './room-evening';
import { addWorkshop } from './room-landed';
import { addLoomRoom } from './room-loom';
import { addSeedRoom } from './room-seeds';
import { buildShellGeometry, planShell, type ShellPlan } from './shell';
import { seenFrom } from './sight';
import { writeBerm, writeCollar, writeDrift, writePaving } from './site';

const WARM = new Color(1, 0.72, 0.43);
const DOOR_SECONDS = 1.8;

interface Built {
  form: Form;
  plan: ShellPlan;
  parts: PartBin;
  room: RoomReport;
  entrance: Entrance & { wells: Well[] };
}

/** What was decided for each home that was built. `describeHome` gets the home, but not its seed. */
const decided = new WeakMap<ColonyObject, Built>();

/**
 * The three seeds of `versions.ts` have to give three plans, and the page, the stage, and the film
 * each start the numbers in another way. This is the first draw that parts them in all three.
 */
const PLAN_DRAW = 53;

function choosePlan({ shape = 0 }: ParameterValues, random: () => number): PlanNumber {
  const chances = Array.from({ length: PLAN_DRAW }, random);
  if (shape >= 1) return (Math.min(3, Math.round(shape)) - 1) as PlanNumber;
  return Math.floor(chances.at(-1)! * 3) as PlanNumber;
}

function assemble(values: ParameterValues, random: () => number): Built {
  const plan = planShell(planForm(values, choosePlan(values, random)));
  const { form } = plan;
  const parts = new PartBin();
  const entrance = form.isBorn ? addBornParts(parts, plan) : addLandedParts(parts, plan);
  if (form.lift > 0)
    for (const volume of plan.volumes)
      if (volume.body.from === undefined)
        parts.add('hard', floorSlab(plan, volume), form.isBorn ? HERE.bambooDark : PALETTE.shell);
  const space = planRoom(plan);
  // Every plan has a room of its own, with another craft in its middle.
  const furnish = form.isBorn
    ? ([addPottery, addLoomRoom, addAlcoveRoom] as const)
    : ([addWorkshop, addSeedRoom, addEveningRoom] as const);
  const room = furnish[form.plan](parts, space, random);
  if (room.paperLantern) addPaperLantern(parts, room.paperLantern);
  return { form, plan, parts, room, entrance };
}

/** The wall as it is, and the one without coils for an eye far away. */
const FAR_WALL = { without: 'wall', only: 'wall-far' } as const;

/** Turns a finished shape over, left for right. */
function mirrored(geometry: BufferGeometry): BufferGeometry {
  for (const name of ['position', 'normal']) {
    const attribute = geometry.getAttribute(name);
    for (let i = 0; i < attribute.count; i += 1) attribute.setX(i, -attribute.getX(i));
  }
  const index = Array.from(geometry.index!.array);
  for (let i = 0; i < index.length; i += 3)
    [index[i + 1], index[i + 2]] = [index[i + 2]!, index[i + 1]!];
  geometry.setIndex(index);
  return geometry;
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
    const light = new Color(0.08, 0.4, 0.62)
      .lerp(new Color(1, 0.58, 0.24), u ** 0.7)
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
  const whole = assemble(values, context.random);
  const { form, plan, parts, room, entrance } = whole;
  const home = new Group();
  home.position.z = form.shift;
  const turnedOver = (p: Vector3): Vector3 => p.clone().setX(form.isMirrored ? -p.x : p.x);
  /** Every mesh passes through here, so that a house can be turned over as a whole. */
  const add = (mesh: Mesh, to = home): void => {
    if (form.isMirrored) mirrored(mesh.geometry as BufferGeometry);
    to.add(mesh);
  };

  const paving = new MeshWriter(form.isIce);
  writePaving(paving, plan);
  writeCollar(paving, plan);
  const dust = surfaces.world.worldDust.value;
  // The wall is the ground of the place, wetted and bound, so it takes its color from there.
  const wallColor = form.isIce
    ? new Color(1, 1, 1)
    : dust.clone().lerp(new Color(0.74, 0.69, 0.6), form.isBorn ? 0.58 : 0.74);
  const surface = {
    color: wallColor,
    roughness: form.isIce ? 0.24 : 0.9,
    vertexColors: true,
    dust: form.isIce ? 0.05 : 0.4,
    dustBandMeters: 0.35,
    variation: form.isIce ? 0.45 : 0.2,
    variationMeters: 2.4,
    ...(form.isIce && {
      emissive: new Color(1, 1, 1),
      emissiveMap: createIceLight(),
      emissiveIntensity: lit * (0.3 + 1.5 * nightness),
    }),
  };
  const shell = [paving.build()];
  if (form.isIce) {
    // Deep in the gap around each frame the light of the room falls on the ice.
    const { geometry } = parts.mesh('ice', surfaces.ground);
    const count = geometry.getAttribute('position').count;
    const light = Array.from({ length: count }, () => [0.78, 0.5]).flat();
    geometry.setAttribute('uv', new Float32BufferAttribute(light, 2));
    shell.push(geometry);
  }
  const soil = surfaces.createSurface(surface);
  const wound = (name: string, geometry: BufferGeometry): Mesh => {
    const mesh = new Mesh(geometry, soil);
    mesh.name = name;
    mesh.castShadow = mesh.receiveShadow = true;
    add(mesh);
    return mesh;
  };
  wound('shell', mergeGeometries(shell));
  const near = wound(FAR_WALL.without, buildShellGeometry(plan));
  // The stage never shows it. The page may draw it in place of the other one.
  const far = wound(FAR_WALL.only, buildShellGeometry(plan, true));
  far.visible = false;

  if (footing !== 'deck') {
    const heaped = new MeshWriter();
    writeDrift(heaped, plan);
    writeBerm(heaped, plan);
    const ground = new Mesh(heaped.build(), surfaces.ground);
    ground.name = 'ground';
    ground.castShadow = ground.receiveShadow = true;
    add(ground);
  }

  const base = { vertexColors: true, color: 0xffffff, side: DoubleSide } as const;
  const hard = surfaces.createSurface({
    ...base,
    roughness: 0.72,
    dust: 0.3,
    dustBandMeters: 0.4,
    variation: 0.14,
  });
  const glass = surfaces.createGlass({ opacity: 0.08, dust: 0.1 });
  add(parts.mesh('hard', hard));
  add(
    parts.mesh(
      'fittings',
      surfaces.createSurface({ ...base, roughness: 0.4, metalness: 0.55, dust: 0.25 }),
    ),
  );
  add(parts.mesh('glass', glass, false));
  const inside = (group: string, at: Vector3, intensity: number): void =>
    add(
      parts.mesh(
        group,
        surfaces.createSurface({
          ...base,
          roughness: 0.85,
          dust: 0,
          variation: 0,
          room: { position: turnedOver(at), color: WARM, intensity: lit * intensity },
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

  const lights = entrance.wells.map(({ at, radius }) =>
    new SphereGeometry(1, 24, 5, 0, Math.PI * 2, 0, Math.PI / 2)
      .scale(radius[0], 0.1, radius[1])
      .translate(at.x, at.y, at.z),
  );
  const skylight = new Mesh(
    mergeGeometries(lights),
    surfaces.createGlow(0xffc48a, lit * (0.6 + nightness * 1.1)),
  );
  skylight.name = 'skylight';
  add(skylight);

  const { hinge, angle } = entrance.leaf;
  const leaf = new Group();
  leaf.name = 'door';
  leaf.position.copy(turnedOver(hinge));
  home.add(leaf);
  const hang = (group: string, material: Material, shadows: boolean): void => {
    const mesh = parts.mesh(group, material, shadows);
    mesh.geometry.translate(-hinge.x, -hinge.y, -hinge.z);
    add(mesh, leaf);
  };
  hang('leaf', hard, true);
  hang('leaf-glass', glass, false);
  const wide = form.isMirrored ? -angle : angle;
  const door: Motion = {
    seconds: DOOR_SECONDS,
    loops: false,
    pose: (t) => void (leaf.rotation.y = wide * smoothstep(0, DOOR_SECONDS, t)),
  };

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
  for (const lamp of lamps)
    for (const p of [lamp.position, lamp.target]) p.copy(turnedOver(p)).setZ(p.z + form.shift);
  const built: ColonyObject = {
    root,
    lamps,
    motions: { door },
    making: planMaking(plan, surfaces, [near, far]),
  };
  decided.set(built, whole);
  return built;
}

/**
 * One line of wet soil or slush, laid around an inflated room by a machine from the ship. It starts
 * on the ground, winds around the house, and ends on top.
 */
export const definition: ObjectDefinition = {
  id: 'home-coil',
  title: 'Wound home',
  radiusMeters: 7,
  // Most of them. On a light world the round house of the born ends 8.5 m up.
  heightMeters: 6.6,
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
    shape: {
      label: 'Plan: as the seed says, or one of three',
      min: 0,
      max: 3,
      step: 1,
      initial: 0,
    },
  },
  build,
};

export const describeHome: HomeModule['describeHome'] = (built) => {
  const whole = decided.get(built);
  if (!whole) throw new Error('This home was not built here');
  const { form, plan, room, entrance } = whole;
  const side = form.isMirrored ? -1 : 1;
  const moved = (p: Vector3 | Point): Point => {
    const [x, y, z] = p instanceof Vector3 ? p.toArray() : p;
    return [x * side, y, z + form.shift];
  };
  const { window } = form;
  const small = [...plan.ports, ...(plan.second ? [plan.second] : [])];
  const ports = small.map(({ opening, width, height, space }) => {
    const { nx, nz } = plan.main.ring.at(opening.center);
    return {
      center: moved(space(0, 0, 0)),
      heading: Math.atan2(nx * side, nz),
      width,
      height,
      room: 0,
    };
  });
  const inRoom = [...room.lamps, ...entrance.nooks].slice(0, 5);
  while (inRoom.length < 5) inRoom.push(room.lamps[0]!.clone().add(new Vector3(0.6, 0, -1)));
  const first = moved([window.x, window.y, plan.glassZ]);
  const stands = room.stands.map((stand) => ({
    ...stand,
    at: moved(stand.at),
    heading: stand.heading * side,
  }));
  const { at, ...wayIn } = entrance.way;
  const ahead = plan.doorSpace(0, 0, 1).sub(plan.doorSpace(0, 0, 0));
  return {
    lamps: [
      ...inRoom.map((at) => ({ at: moved(at), room: 0 })),
      { at: moved(entrance.hall), room: 1 },
      { at: moved(entrance.lamp), room: 2 },
    ],
    windows: [
      { center: first, heading: 0, width: window.width, height: window.height, room: 0 },
      ...ports,
    ],
    stands: seenFrom(built.root, first, stands),
    rooms: {
      room: 0,
      hall: 1,
      ...Object.fromEntries(entrance.nooks.map((_, i) => [`nook${i}`, 0])),
      ...(!form.isBorn && { porch: 2 }),
    },
    shining: {
      glow: 2,
      lantern: 0,
      skylight: 0,
      ...(form.isIce && { shell: 0, wall: 0, 'wall-far': 0 }),
    },
    skip: [FAR_WALL.only],
    far: { from: 0.05, only: [FAR_WALL.only], without: [FAR_WALL.without] },
    door: {
      ...wayIn,
      motion: 'door',
      at: moved(at),
      heading: Math.atan2(ahead.x * side, ahead.z),
    },
  };
};
