import { Color, DoubleSide, Group, type Mesh, Vector3 } from 'three';
import type { ColonyObject, Lamp, ObjectDefinition, ParameterValues } from '../../contract';
import { HOME_PARAMETERS, type HomeDescription, type HomeModule } from '../../homes/description';
import { PartBin } from '../../kit/shapes';
import { addCabin } from './cabin';
import { type Form, type House, planHouse, readWishes } from './form';
import { addGable } from './gable';
import { addBank } from './ground';
import { LitParts } from './lit';
import { addBornRoom, addLandedRoom, planRoom, type RoomPlan } from './rooms';
import { addSweep } from './thatch';
import { addWalls } from './walls';

const WARM = new Color(1, 0.66, 0.36);
const ROOM_LIGHT = new Color(1, 0.75, 0.5);
const EMPTY_ROOM = new Color(0.085, 0.12, 0.16);

/** Lamps that burn for whoever comes by: over the door, and in the lock behind it. */
function lampsOutside(form: Form): { hall: Vector3; lock: Vector3 } {
  const { door, floor, wishes, wallZ } = form;
  if (!wishes.isBorn)
    return {
      hall: new Vector3(door.x, floor + 2.02, door.z - 0.13),
      lock: new Vector3(door.x, floor + 2.0, door.z - 0.95),
    };
  return {
    hall: new Vector3(
      door.x + door.width / 2 + door.jamb + 0.1,
      floor + door.height - 0.06,
      door.z + 0.1,
    ),
    lock: new Vector3(door.x, floor + door.height - 0.1, wallZ + 0.6),
  };
}

function build(
  { surfaces, random, nightness, footing }: Parameters<ObjectDefinition['build']>[0],
  values: ParameterValues,
): ColonyObject {
  const wishes = readWishes(values);
  const form = planHouse(wishes);
  const parts = new PartBin();
  const house: House = { parts, form, footing, random };
  const plan = planRoom(form);
  const lit = { screens: new LitParts(), ice: new LitParts() };
  if (wishes.isBorn) {
    addSweep(house);
    addWalls(house, lit);
    addBornRoom(house, plan);
  } else {
    addGable(house);
    addCabin(house, lit.ice);
    addLandedRoom(house, plan);
  }
  if (footing !== 'deck') addBank(house);

  const root = new Group();
  const base = { vertexColors: true, color: 0xffffff, side: DoubleSide } as const;
  const home = wishes.isLit ? 1 : 0;
  const outside = lampsOutside(form);
  const inside = (position: Vector3, intensity: number) =>
    surfaces.createSurface({
      ...base,
      color: home ? 0xffffff : EMPTY_ROOM,
      roughness: 0.8,
      dust: 0,
      room: { position, color: ROOM_LIGHT, intensity },
    });
  const daylight = 0.12 * (1 - nightness);
  const glow = surfaces.createGlow(
    new Color(1, 0.8, 0.56),
    (1.5 + nightness * 3) * (home ? 1 : 0.3),
  );
  const materials = {
    hard: surfaces.createSurface({
      ...base,
      roughness: 0.8,
      dust: 0.3,
      dustBandMeters: 0.4,
      variation: 0.2,
    }),
    fittings: surfaces.createSurface({ ...base, roughness: 0.4, metalness: 0.5, dust: 0.2 }),
    room: inside(plan.lamp, home ? 1.45 - 0.4 * nightness : daylight + 0.012),
    lock: inside(outside.lock, home ? 0.9 : daylight + 0.1 * nightness),
    glow,
    lantern: surfaces.createGlow(new Color(1, 0.84, 0.62), home ? 2.2 + nightness * 2 : 0.05),
    ground: surfaces.ground,
    glass: surfaces.createGlass({ dust: 0.12, ...(!home && { tint: 0x2c3c47, opacity: 0.12 }) }),
  };
  const groups = Object.keys(parts.count());
  for (const [name, material] of Object.entries(materials)) {
    if (!groups.includes(name)) continue;
    const isShining = name === 'glass' || name === 'glow' || name === 'lantern';
    root.add(parts.mesh(name, material, !isShining));
  }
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
  return { root, lamps: lampsFor(form, plan, outside.hall, home) };
}

function lampsFor(form: Form, plan: RoomPlan, hall: Vector3, home: number): Lamp[] {
  const { window, floor, wallZ, door, others } = form;
  const lamps: Lamp[] = [
    {
      position: hall.clone().add(new Vector3(0, -0.02, 0.12)),
      target: new Vector3(door.x + 0.3, 0, door.z + 1.2),
      halfAngle: 1.15,
      color: new Color(1, 0.76, 0.48),
      intensity: home ? 1.4 : 0.5,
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

export const describeHome: HomeModule['describeHome'] = (built, values): HomeDescription => {
  const form = planHouse(readWishes(values));
  const plan = planRoom(form);
  const { hall, lock } = lampsOutside(form);
  const names = new Set<string>();
  built.root.traverse((child) => names.add((child as Mesh).name));
  const only = (all: Record<string, number>): Record<string, number> =>
    Object.fromEntries(Object.entries(all).filter(([name]) => names.has(name)));
  const point = ({ x, y, z }: Vector3) => [x, y, z] as const;
  const { door, hallZ, wallZ } = form;
  const [other] = form.others;
  return {
    lamps: [
      ...plan.lamps.map((lamp) => ({ at: point(lamp), room: 0 })),
      { at: point(lock), room: 1 },
      { at: point(hall), room: 2 },
    ],
    windows: [form.window, ...(other ? form.others : [])].map(({ x, y, width, height }) => ({
      center: [x, y, wallZ],
      heading: 0,
      width,
      height,
      room: 0,
    })),
    stands: plan.stands,
    rooms: only({ room: 0, lock: 1 }),
    shining: only({ lantern: 0, screens: 0, ice: 0, glow: 2 }),
    door: [door.x, 0, Math.min(5.3, hallZ + 1)],
  };
};

/**
 * A house for air that pushes as hard as the air in the rooms. Walls may be thin and panes large, so
 * what shapes it is weather: it is mostly a roof. Whoever came by ship puts the roof they remember
 * over a cabin of the ship. Whoever was born here lets one sweep of reed be roof, back, and hall.
 */
export const definition: ObjectDefinition = {
  id: 'home-eaves',
  title: 'Home under the eaves',
  radiusMeters: 7,
  heightMeters: 6,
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
    length: { label: 'Length: short, usual, long', min: 0, max: 2, step: 1, initial: 1 },
    panes: { label: 'Windows beside the large one', min: 0, max: 2, step: 1, initial: 1 },
  },
  build,
};
