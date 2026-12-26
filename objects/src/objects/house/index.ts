import { Color, DoubleSide, Group, type Mesh, Vector3 } from 'three';
import type { Lamp, ObjectDefinition } from '../../contract';
import { contactMesh } from '../../kit/soft-parts';
import { Site } from '../../kit/making-site';
import { inStage, PartBin, stage } from '../../kit/shapes';
import { addCanvas, createSkylight } from './canvas';
import { createContactShade } from './contact';
import { addCrate, BAY_LAMP, DOOR_LAMP } from './crate';
import { hangDoors, LOCK_LAMP } from './door';
import { HouseForm } from './form';
import { addCrateClamp, addFrame, hoodLampAt } from './frame';
import { createGround } from './ground';
import { householdOf } from './household';
import { addPassing, addTools, houseMaking, PASSING } from './making';
import { addPorch } from './porch';
import { addRoom, createLantern, planRoom } from './room';
import { addSnow } from './snow';
import { drawTraits, type House } from './traits';
import { addWindows } from './window';

const WARM = new Color(1, 0.66, 0.36);
/** Inside, the walls add their own warmth, so the light itself is paler. */
const ROOM_LIGHT = new Color(1, 0.75, 0.5);

/** With nobody home no lamp burns, and behind glass by day an empty room is dark and cool. */
const EMPTY_ROOM = new Color(0.085, 0.12, 0.16);

/**
 * Arrived folded: a hard crate landed, its front opened, and a canvas house was drawn out of it
 * along a jointed spine until the end frame pulled it tight.
 */
export const definition: ObjectDefinition = {
  id: 'house',
  title: 'House',
  radiusMeters: 6.4,
  heightMeters: 5,
  shots: {
    close: { position: [-0.1, 1.72, 5.0], target: [-1.3, 1.5, 1.4], fovDegrees: 42 },
    door: { position: [3.0, 1.75, 6.4], target: [4.35, 1.45, 2.2], fovDegrees: 42 },
    ground: { position: [-2.9, 0.75, 5.1], target: [-4.6, 0.55, 2.3], fovDegrees: 40 },
    room: { position: [-1.38, 1.7, 2.72], target: [-1.96, 1.4, -0.6], fovDegrees: 58 },
    end: { position: [-13.6, 2.4, 1.3], target: [-4.8, 2.3, 0], fovDegrees: 38 },
    foot: { position: [-8.2, 2.7, -4.6], target: [-4.8, 1.3, -1.6], fovDegrees: 40 },
    rear: { position: [-1.4, 2.2, -8.6], target: [-2.0, 2.0, -1.6], fovDegrees: 42 },
    side2: { position: [9.4, 1.75, 3.2], target: [5.4, 1.4, -0.1], fovDegrees: 40 },
    ridge: { position: [-0.6, 3.7, 4.4], target: [-2.3, 3.5, 0.4], fovDegrees: 44 },
    neck: { position: [2.0, 2.3, 5.2], target: [3.0, 2.2, 1.6], fovDegrees: 40 },
    hood: { position: [-10.2, 1.9, 3.4], target: [-5.1, 2.1, 0], fovDegrees: 42 },
    fork: { position: [-1.9, 1.6, 5.2], target: [-1.4, 2.3, 1.9], fovDegrees: 40 },
    loft: { position: [-9.0, 1.9, 1.5], target: [-4.8, 3.0, 0], fovDegrees: 30 },
    cover: { position: [-3.2, 1.7, 6.4], target: [-4.3, 3.1, 1.2], fovDegrees: 42 },
    supply: { position: [9.2, 1.7, -3.6], target: [5.8, 1.2, -0.9], fovDegrees: 40 },
    lacing: { position: [-3.4, 2.6, 5.2], target: [-4.7, 2.6, 1.6], fovDegrees: 36 },
  },
  parameters: {
    bays: { label: 'Bays', min: 4, max: 7, step: 1, initial: 6 },
    windows: { label: 'Front windows', min: 0, max: 2, step: 1, initial: 1 },
    wear: { label: 'Wear', min: 0, max: 1, step: 0.05, initial: 0.4 },
    dust: { label: 'Dust', min: 0, max: 1, step: 0.05, initial: 0.5 },
    lit: { label: 'Somebody is home', min: 0, max: 1, step: 1, initial: 1 },
  },
  build: ({ surfaces, random, nightness, footing }, values) => {
    const { bays = 6, windows = 1, wear = 0.4, dust = 0.5, lit = 1 } = values;
    const form = new HouseForm({ bays, windows, footing });
    const traits = drawTraits(
      random,
      { wear, dust, isHome: lit >= 0.5 },
      householdOf(bays, windows),
    );
    const parts = new PartBin();
    const house: House = {
      parts,
      form,
      footing,
      traits,
      ground: createGround(form, footing, dust),
    };
    const plan = planRoom(form);
    // The house grows away from the crate. Its middle stays where the middle of six bays is, and a
    // platform wants the crate a little farther in.
    const originX = (7.9 - form.lengthMeters) / 2 + (footing === 'deck' ? 0.33 : 0);
    addCanvas(house);
    addFrame(house, originX);
    stage('crate', () => addCrateClamp(house));
    addCrate(house);
    stage('dressing', () => addPorch(house));
    stage('windows', () => addWindows(house));
    stage('snow', () => addSnow(house));
    stage('room', () => addRoom(house, plan));
    house.ground.addTo(parts);
    addPassing(parts, form);
    const tools = new Site();
    addTools(tools, form, footing !== 'deck');
    const { temporary, steps } = tools.finish(surfaces);

    const root = new Group();
    root.position.x = -originX;
    const base = { vertexColors: true, color: 0xffffff } as const;
    const home = traits.isHome ? 1 : 0;
    // Twice the usual dust after a storm, none after a sweep.
    const dusty = (ordinary: number): number => ordinary * 2 * dust;
    const canvas = surfaces.createSurface({
      ...base,
      roughness: 0.86,
      side: DoubleSide,
      dust: dusty(0.34),
      dustBandMeters: 0.55,
      variation: 0.18,
      // The lit ridge spills a little light on the upper canvas and shines through the rest.
      ...(nightness * home > 0 && {
        room: {
          position: new Vector3(plan.living - 2.7, 5.1, 0),
          color: WARM,
          intensity: 0.1 * nightness,
        },
      }),
    });
    // The cloth of the roof is coated, so that dust slides off it. It has a faint sheen.
    const roof = surfaces.createSurface({
      ...base,
      roughness: 0.62,
      side: DoubleSide,
      dust: dusty(0.15),
      dustBandMeters: 0.4,
      variation: 0.18,
    });
    const hard = surfaces.createSurface({
      ...base,
      roughness: 0.62,
      metalness: 0.05,
      side: DoubleSide,
      dust: dusty(0.35),
      dustBandMeters: 0.4,
      variation: 0.25,
    });
    // The pale lining of the porch takes the light of its lamp evenly, up to the hood itself. The
    // lamp marks the entrance, so it stays on for whoever comes back, only lower.
    const porchLight = nightness * (home ? 1 : 0.35);
    const porch = surfaces.createSurface({
      ...base,
      roughness: 0.62,
      side: DoubleSide,
      dust: dusty(0.35),
      dustBandMeters: 0.4,
      variation: 0.25,
      room: {
        position: DOOR_LAMP.clone().add(new Vector3(0, -0.22, -0.1)),
        color: new Color(1, 0.76, 0.48),
        intensity: 0.28 * porchLight,
      },
    });
    const fittings = surfaces.createSurface({
      ...base,
      roughness: 0.38,
      metalness: 0.55,
      side: DoubleSide,
      dust: dusty(0.25),
    });
    const inside = (position: Vector3, color: Color, intensity: number, roughness = 0.8) =>
      surfaces.createSurface({
        ...base,
        color: home ? 0xffffff : EMPTY_ROOM,
        roughness,
        side: DoubleSide,
        dust: 0,
        room: { position, color, intensity, halfLengthMeters: 0 },
      });
    const daylight = 0.12 * (1 - nightness);
    const room = inside(plan.lantern, ROOM_LIGHT, home ? 1.45 - 0.4 * nightness : daylight + 0.012);
    const lock = inside(
      LOCK_LAMP,
      new Color(1, 0.8, 0.56),
      home ? 0.62 : daylight + 0.1 * nightness,
      0.7,
    );
    const bay = inside(BAY_LAMP, new Color(1, 0.68, 0.38), 0.08 + 0.27 * nightness * home, 0.5);
    const glow = surfaces.createGlow(
      new Color(1, 0.8, 0.56),
      (1.5 + nightness * 3) * (home ? 1 : 0.3),
    );

    const add = (group: string, ...rest: [Parameters<PartBin['mesh']>[1], boolean?]): Mesh => {
      const mesh = parts.mesh(group, ...rest);
      root.add(mesh);
      return mesh;
    };
    add('canvas', canvas);
    add('shadowless', canvas).castShadow = false;
    add('roof', roof);
    add('hard', hard);
    add('porch', porch);
    add('fittings', fittings);
    add('glow', glow, false);
    add('room', room);
    add('lock', lock);
    add('bay', bay);
    if (footing !== 'deck') add('ground', surfaces.ground);
    const glass = surfaces.createGlass({
      dust: (home ? 0.3 : 0.12) * dust,
      // In front of a dark room, pale glass would look like fog.
      ...(!home && { tint: 0x2c3c47, opacity: 0.12 }),
    });
    add('glass', glass, false);
    const motions = inStage('crate', () => hangDoors(root, parts, { hard, glass, lock }));
    root.add(
      createSkylight(house, surfaces, nightness),
      createLantern(house, plan, surfaces),
      createContactShade(form, plan, surfaces),
      contactMesh(parts),
    );

    const lamps: Lamp[] = [
      {
        position: DOOR_LAMP.clone(),
        // Tilted to the door, so that the edge of its cone does not cross the wall.
        target: new Vector3(DOOR_LAMP.x, 0.3, 1.25),
        halfAngle: 1.25,
        color: new Color(1, 0.76, 0.48),
        intensity: home ? 1.5 : 0.5,
        sizeMeters: 0.2,
      },
    ];
    if (home) {
      if (form.window)
        lamps.unshift({
          // A little in front of the lantern, so that the table does not stand in the light.
          position: plan.lantern.clone().add(new Vector3(0.05, -0.38, 0.42)),
          target: new Vector3(form.window.center.x, 0.55, 3.4),
          halfAngle: 0.84,
          color: WARM,
          intensity: 3.4,
          sizeMeters: 0.08,
        });
      lamps.push(
        {
          position: hoodLampAt(form),
          target: new Vector3(form.shiftAlong(1, 0), 1.0, 0),
          halfAngle: 1.1,
          color: WARM,
          intensity: 1.1,
          sizeMeters: 0.14,
        },
        {
          position: new Vector3(form.porthole.center.x - 0.18, 2.05, -0.35),
          target: new Vector3(form.porthole.center.x, 0.6, -3.6),
          halfAngle: 0.5,
          color: WARM,
          intensity: 1.5,
          sizeMeters: 0.1,
        },
      );
      if (form.smallWindow)
        lamps.push({
          position: new Vector3(form.smallWindow.center.x - 0.25, 2.0, 0.55),
          target: new Vector3(form.smallWindow.center.x, 0.5, 3.4),
          halfAngle: 0.5,
          color: WARM,
          intensity: 2,
          sizeMeters: 0.1,
        });
    }
    for (const lamp of lamps) {
      lamp.position.x -= originX;
      lamp.target.x -= originX;
    }
    return {
      root,
      lamps,
      motions,
      making: houseMaking(
        form,
        [...PASSING.map((name) => parts.mesh(name, hard)), ...temporary],
        steps,
      ),
    };
  },
};
