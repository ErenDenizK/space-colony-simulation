import { Color, DoubleSide, Group, type Material, type Mesh, type Object3D, Vector3 } from 'three';
import type { ColonyObject, Lamp, ObjectDefinition, ParameterValues } from '../../contract';
import { HOME_PARAMETERS, type HomeDescription, type HomeModule } from '../../homes/description';
import { clearOfLeaf, type HomeDoorway, intoLock } from '../../homes/doorway';
import { PartBin } from '../../kit/shapes';
import { addCabin, doorLampOf } from './cabin';
import { doorMotion, type Hinged } from './door';
import { type Form, type House, planHouse, readWishes } from './form';
import { addGable } from './gable';
import { addBank } from './ground';
import { LitParts } from './lit';
import { mirrorDescription, mirrorObject, mirrorPoint } from './mirror';
import { addRoom, planRoom, type RoomPlan } from './rooms';
import { addSweep } from './thatch';
import { addWalls, wayUpOf } from './walls';

/** From the middle of the bulb over a door of the ship to where its light leaves the shade. */
const UNDER_SHADE = new Vector3(0, -0.06, 0);
const WARM = new Color(1, 0.66, 0.36);
const ROOM_LIGHT = new Color(1, 0.75, 0.5);
const EMPTY_ROOM = new Color(0.085, 0.12, 0.16);

/** Lamps that burn for whoever comes by: over the door, and in the lock behind it. */
function lampsOutside(form: Form): { hall: Vector3; lock: Vector3 } {
  const { door, floor, wishes } = form;
  if (!wishes.isBorn)
    return {
      hall: doorLampOf(form),
      lock: new Vector3(door.x, floor + 1.96, door.z - 1.2),
    };
  return {
    hall: new Vector3(
      door.x + door.width / 2 + door.jamb + 0.1,
      floor + door.height - 0.06,
      door.z + 0.1,
    ),
    lock: new Vector3(door.x, floor + door.height - 0.12, door.z - 1.2),
  };
}

/** What was decided for each house that was built, for whoever describes it later. */
const plans = new WeakMap<Object3D, { form: Form; plan: RoomPlan }>();

function build(
  { surfaces, random, nightness, footing }: Parameters<ObjectDefinition['build']>[0],
  values: ParameterValues,
): ColonyObject {
  const wishes = readWishes(values, random);
  const form = planHouse(wishes);
  const parts = new PartBin();
  const hinged: Hinged[] = [];
  const house: House = { parts, hinged, form, footing, random };
  const plan = planRoom(form);
  const lit = { screens: new LitParts(), ice: new LitParts() };
  if (wishes.isBorn) {
    addSweep(house, lit.screens);
    addWalls(house, lit);
  } else {
    addGable(house, lit.screens);
    addCabin(house, lit);
  }
  addRoom(house, plan);
  if (footing !== 'deck') addBank(house);

  const root = new Group();
  const base = { vertexColors: true, color: 0xffffff, side: DoubleSide } as const;
  const home = wishes.isLit ? 1 : 0;
  const outside = lampsOutside(form);
  // A lamp's light in the shader stands where the house stands after it changed sides.
  const placed = (position: Vector3): Vector3 =>
    wishes.isMirrored ? mirrorPoint(position.clone()) : position;
  const inside = (position: Vector3, intensity: number) =>
    surfaces.createSurface({
      ...base,
      color: home ? 0xffffff : EMPTY_ROOM,
      roughness: 0.8,
      dust: 0,
      room: { position: placed(position), color: ROOM_LIGHT, intensity },
    });
  const daylight = 0.12 * (1 - nightness);
  const hard = surfaces.createSurface({
    ...base,
    roughness: 0.8,
    dust: 0.3,
    dustBandMeters: 0.4,
    variation: 0.2,
  });
  const glass = surfaces.createGlass({
    dust: 0.12,
    ...(!home && { tint: 0x2c3c47, opacity: 0.12 }),
  });
  const bright = home ? 1.45 - 0.4 * nightness : daylight + 0.012;
  const materials: Record<string, Material> = {
    hard,
    fittings: surfaces.createSurface({ ...base, roughness: 0.4, metalness: 0.5, dust: 0.2 }),
    room: inside(plan.lamp, bright),
    lock: inside(outside.lock, home ? 0.9 : daylight + 0.1 * nightness),
    ...(plan.bunk && { bunk: inside(plan.bunk, bright * 0.7) }),
    glow: surfaces.createGlow(new Color(1, 0.8, 0.56), (1.5 + nightness * 3) * (home ? 1 : 0.3)),
    lantern: surfaces.createGlow(new Color(1, 0.84, 0.62), home ? 2.2 + nightness * 2 : 0.05),
    ground: surfaces.ground,
    glass,
  };
  const isShining = (name: string): boolean => ['glass', 'glow', 'lantern'].includes(name);
  const groups = Object.keys(parts.count());
  for (const [name, material] of Object.entries(materials))
    if (groups.includes(name)) root.add(parts.mesh(name, material, !isShining(name)));
  const leaves = hinged.map(({ name, parts: leaf, pin, ...hinge }) => {
    const node = new Group();
    node.name = `hinge-${name}`;
    node.position.copy(pin);
    for (const group of Object.keys(leaf.count())) {
      const isGlass = group.endsWith('glass');
      const mesh = leaf.mesh(group, isGlass ? glass : hard, !isGlass);
      mesh.geometry.translate(-pin.x, -pin.y, -pin.z);
      node.add(mesh);
    }
    root.add(node);
    return { ...hinge, turn: hinge.turn * (wishes.isMirrored ? -1 : 1), node };
  });
  const shine = home * (0.4 + 0.6 * nightness);
  if (!lit.screens.isEmpty)
    root.add(
      lit.screens.mesh(surfaces, {
        name: 'screens',
        strength: Math.max(0.03, shine),
        roughness: 0.85,
        ramp: (light) =>
          new Color(0.95, 0.4, 0.12).lerp(new Color(1, 0.76, 0.46), light).multiplyScalar(light),
      }),
    );
  if (!lit.ice.isEmpty)
    root.add(
      lit.ice.mesh(surfaces, {
        name: 'ice',
        strength: Math.max(0.03, home * (0.28 + 0.6 * nightness)),
        roughness: 0.32,
        // Ice takes the red out of the light on its way, except right in front of a lamp.
        ramp: (light) =>
          new Color(0.25, 0.47, 0.57)
            .lerp(new Color(1, 0.72, 0.44), Math.min(1, Math.max(0, light * 1.7 - 0.5)))
            .multiplyScalar(light),
      }),
    );
  if (wishes.isMirrored) mirrorObject(root);
  plans.set(root, { form, plan });
  const lamps = lampsFor(form, plan, outside.hall, home).map((lamp) => ({
    ...lamp,
    position: placed(lamp.position),
    target: placed(lamp.target),
  }));
  return { root, lamps, motions: { door: doorMotion(leaves) } };
}

function lampsFor(form: Form, plan: RoomPlan, hall: Vector3, home: number): Lamp[] {
  const { window, floor, wallZ, door, others, wishes } = form;
  const lamps: Lamp[] = [
    {
      position: hall.clone().add(wishes.isBorn ? new Vector3(0, -0.02, 0.12) : UNDER_SHADE),
      target: new Vector3(door.x + 0.3, 0, door.z + (wishes.isBorn ? 1.2 : 0.5)),
      halfAngle: 1.15,
      color: new Color(1, 0.76, 0.48),
      intensity: (home ? 1.4 : 0.5) * (wishes.isBorn ? 1 : 3.8),
      sizeMeters: 0.2,
    },
  ];
  if (!home) return lamps;
  lamps.unshift({
    position: plan.lamp.clone().add(new Vector3(0.1, -0.2, 0.45)),
    target: new Vector3(window.x, floor - 0.2, wallZ + 2.4),
    halfAngle: 0.84,
    color: WARM,
    intensity: 3.2,
    sizeMeters: 0.1,
  });
  const [other] = others;
  if (other)
    lamps.push({
      position: new Vector3(other.x - 0.2, floor + 1.9, wallZ - 1.4),
      target: new Vector3(other.x, floor - 0.2, wallZ + 2),
      halfAngle: 0.5,
      color: WARM,
      intensity: 1.8,
      sizeMeters: 0.1,
    });
  return lamps;
}

/** Up the steps, across the veranda, and through the porch in which the leaf hangs. */
function doorwayOf(form: Form): HomeDoorway | undefined {
  const { door, floor, hallZ } = form;
  if (!form.wishes.isBorn) {
    // The leaf of the ship hangs behind the rim of its crate.
    const leafZ = door.z - 0.3;
    const stairs = (Math.ceil(floor / 0.2) - 1) * 0.3;
    return {
      motion: 'door',
      at: [door.x, floor, leafZ],
      heading: 0,
      floorMeters: hallZ - leafZ,
      outMeters: hallZ - leafZ + stairs + 0.3,
      inMeters: intoLock(1.6),
      // A crate has a thicker floor than a veranda.
      sillMeters: 0.09,
    };
  }
  const { front, isAside, long } = wayUpOf(form);
  // People walk straight up to a door. Nobody would find the end of a ramp that runs aside.
  if (isAside) return undefined;
  // A woven leaf hangs in the ring of its porch.
  const leafZ = door.z - 0.13;
  return {
    motion: 'door',
    at: [door.x, floor, leafZ],
    heading: 0,
    floorMeters: front - leafZ,
    outMeters: front - leafZ + long + 0.3,
    inMeters: intoLock(1.87, clearOfLeaf(door.width)),
  };
}

export const describeHome: HomeModule['describeHome'] = (built): HomeDescription => {
  const made = plans.get(built.root);
  if (!made) throw new Error('This home was not built by home-eaves');
  const { form, plan } = made;
  const { hall, lock } = lampsOutside(form);
  const names = new Set<string>();
  built.root.traverse((child) => names.add((child as Mesh).name));
  const only = (all: Record<string, number>): Record<string, number> =>
    Object.fromEntries(Object.entries(all).filter(([name]) => names.has(name)));
  const point = ({ x, y, z }: Vector3) => [x, y, z] as const;
  const { wallZ, wishes, second } = form;
  const about: HomeDescription = {
    lamps: [
      ...plan.lamps.map((lamp) => ({ at: point(lamp), room: 0 })),
      { at: point(lock), room: 1 },
      { at: point(hall), room: 2 },
      ...(plan.bunk ? [{ at: point(plan.bunk), room: 3 }] : []),
    ],
    windows: [form.window, ...form.others].map(({ x, y, width, height }) => ({
      center: [x, y, wallZ] as const,
      heading: 0,
      width,
      height,
      room: second && x > second.from ? 3 : 0,
    })),
    stands: plan.stands,
    rooms: only({ room: 0, lock: 1, bunk: 3 }),
    shining: only({ lantern: 0, screens: 0, ice: 0, glow: 2 }),
    door: doorwayOf(form),
  };
  return wishes.isMirrored ? mirrorDescription(about) : about;
};

/**
 * A house for air that pushes as hard as the air in the rooms. Walls may be thin and panes large, so
 * what shapes it is weather: it is mostly a roof. Whoever came by ship puts the roof they remember
 * over the cabins of the ship. Whoever was born here lets one sweep of reed be roof, back, and hall.
 */
export const definition: ObjectDefinition = {
  id: 'home-eaves',
  title: 'Home under the eaves',
  radiusMeters: 7,
  heightMeters: 7,
  shots: {
    // Low enough to look in below a heavy roof, wide enough for a window over a raised floor.
    close: { position: [1.05, 1.78, 5.1], target: [0.2, 2.08, 1.3], fovDegrees: 46 },
    door: { position: [-1.6, 2.1, 7.2], target: [-3.4, 1.6, 2.2], fovDegrees: 42 },
    back: { position: [-7.5, 3.4, -9.5], target: [0, 1.9, -1.5], fovDegrees: 46 },
    end: { position: [11.5, 2.4, 5.5], target: [2.4, 1.9, 0.6], fovDegrees: 40 },
    hall: { position: [5.6, 1.9, 6.6], target: [1.2, 1.7, 1.4], fovDegrees: 48 },
  },
  parameters: {
    ...HOME_PARAMETERS,
    shape: { label: 'Plan: by seed, first, second', min: 0, max: 2, step: 1, initial: 0 },
  },
  build,
};
