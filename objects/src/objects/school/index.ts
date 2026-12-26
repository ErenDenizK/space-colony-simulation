import { Color, Vector3 } from 'three';
import type { Lamp, ObjectDefinition } from '../../contract';
import { PartBin } from '../../kit/shapes';
import { dress } from '../../kit/hall/dress';
import { entrance } from '../../kit/hall/entrance';
import { withMotions } from '../../../../buildings/motion';
import { addBack } from './back';
import { addClassroom, ROOM_LAMP } from './classroom';
import { DOOR, SHOW } from './form';
import { addGround } from './ground';
import { addBoom, addLantern, createGlobe, GLOBE } from './lantern';
import { addShow, EDGE_LAMP } from './show';
import { Tent } from './tent';
import { addYard } from './yard';

const WARM = new Color(1, 0.75, 0.5);
const PORCH = new Color(1, 0.76, 0.48);

/**
 * The first crate of the settlement, hoisted on a boom until a whole tent hung from it. It is the
 * lantern of the town now. Below it is the classroom, and from the boom hangs a swing.
 */
export const definition: ObjectDefinition = {
  id: 'school',
  title: 'School',
  radiusMeters: 13.5,
  heightMeters: 9,
  shots: {
    sixty: { position: [24, 5, 55], target: [-0.5, 4, 0], fovDegrees: 32 },
    front: { position: [0, 2.5, 34], target: [-0.5, 3.6, 0], fovDegrees: 42 },
    close: { position: [4.4, 1.7, 11.2], target: [2.8, 1.95, 3], fovDegrees: 48 },
    room: { position: [2.2, 1.6, 7.6], target: [2.8, 1.7, 0], fovDegrees: 60 },
    yard: { position: [-7.5, 1.7, 11.5], target: [-10.4, 2.6, 0], fovDegrees: 48 },
    door: { position: [11.6, 1.75, 11.2], target: [10.0, 1.7, 4], fovDegrees: 42 },
    lantern: { position: [-3.4, 4.8, 9.6], target: [0.6, 6.9, -0.7], fovDegrees: 38 },
    rear: { position: [16, 5, -19], target: [2, 3, 0], fovDegrees: 40 },
    left: { position: [-19, 4, 14], target: [-3, 3.2, 0], fovDegrees: 42 },
    behind: { position: [3.2, 1.8, -20], target: [3.6, 2.4, -6], fovDegrees: 48 },
  },
  parameters: {
    straps: { label: 'Straps', min: 22, max: 32, step: 1, initial: 27 },
    wear: { label: 'Wear', min: 0, max: 1, step: 0.05, initial: 0.4 },
    dust: { label: 'Dust', min: 0, max: 1, step: 0.05, initial: 0.4 },
    lit: { label: 'Lamps', min: 0, max: 1, step: 0.05, initial: 1 },
  },
  build: (context, values) => {
    const { footing, nightness, random, surfaces } = context;
    const { straps = 27, wear = 0.4, dust = 0.4, lit = 1 } = values;
    const parts = new PartBin();
    const tent = new Tent(Math.round(straps));
    tent.addTo(parts, wear);
    addShow(parts, footing);
    addClassroom(parts, tent.count, random);
    addLantern(parts);
    addBoom(
      parts,
      [2, tent.count - 2].map((i) => tent.straps[i]!),
    );
    addYard(parts, footing);
    addBack(parts, footing);
    addGround(parts, footing, tent.straps, random);
    const door = entrance(parts, {
      at: [DOOR.x, DOOR.front],
      depth: DOOR.depth,
      footing,
      way: 'steps',
      free: ['right'],
      tool: 'pump',
    });

    const glow = lit * (1.5 + 3 * nightness);
    const root = dress(parts, context, {
      leaf: door.leaf,
      dust,
      wear,
      rooms: {
        room: {
          lamp: ROOM_LAMP,
          color: WARM,
          intensity: lit * (1.6 - 0.3 * nightness),
          reach: 1.6,
        },
        // The strip along the edge of the crate lights what faces the town.
        pictures: {
          lamp: EDGE_LAMP,
          color: WARM,
          intensity: lit * (0.55 + 0.35 * nightness),
          reach: 1.4,
        },
        lookout: { lamp: GLOBE, color: WARM, intensity: lit * (0.5 + 0.7 * nightness) },
        porch: { lamp: door.lamp, color: PORCH, intensity: 0.28 * nightness * lit },
      },
      glows: { glow: [new Color(1, 0.8, 0.56), glow], shine: [new Color(1, 0.86, 0.66), glow] },
    });
    const light = lit * (0.35 + 0.65 * nightness);
    root.add(tent.createSkylight(surfaces, light), createGlobe(surfaces, light));

    const lamps: Lamp[] = [
      {
        position: new Vector3(SHOW.x - 0.6, 2.7, 2.6),
        target: new Vector3(SHOW.x, 0, 10.5),
        halfAngle: 0.95,
        color: WARM,
        intensity: 9 * lit,
        sizeMeters: 0.25,
      },
      {
        position: door.lamp,
        target: door.target,
        halfAngle: 1.2,
        color: PORCH,
        intensity: 1.4 * lit,
        sizeMeters: 0.2,
      },
      {
        position: GLOBE.clone(),
        target: new Vector3(GLOBE.x - 3, 0, 12),
        halfAngle: 1.1,
        color: WARM,
        intensity: 5 * lit,
        sizeMeters: 0.6,
      },
    ];
    return withMotions({ root, lamps }, { door: door.leaf.motion });
  },
};
