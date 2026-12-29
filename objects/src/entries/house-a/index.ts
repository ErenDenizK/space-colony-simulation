import { Color, Group, type MeshStandardMaterial, Vector3 } from 'three';
import type { ObjectDefinition } from '../../contract';
import { addCassette, addPost, addSillPlate, type CassetteShape } from './cassette';
import { addCourt } from './court';
import { degrees, wallPlacement } from './crescent';
import { addDen, DEN_LAMP } from './den';
import { addEntrance, NICHE_WIDTH } from './entrance';
import { PartBin } from './geometry';
import { addMasonry, BEAM_BOTTOM } from './masonry';
import { addMound } from './mound';
import { createPalette } from './palette';
import { addRoofscape } from './roofscape';
import { addRoom, ALCOVE_LAMP, PENDANT } from './room';
import { addStrataWall, type Opening } from './strata';

const WINDOW_ANGLE = degrees(-12);
const DOOR_ANGLE = degrees(-41);
const DEN_ANGLE = degrees(9);
const PORT_ANGLES = [degrees(5.2), degrees(13)] as const;
const BENCH_JOINTS = [-30.5, 2, 18.5, 35, 51] as const;

const MAIN_WINDOW: CassetteShape = {
  width: 2.3,
  height: 1.3,
  cornerRadius: 0.09,
  centerY: 1.62,
  lip: 0.15,
  front: 0.25,
  glass: -0.13,
  back: -0.7,
};
const PORT: CassetteShape = {
  width: 0.52,
  height: 0.52,
  cornerRadius: 0.07,
  centerY: 1.67,
  lip: 0.09,
  front: 0.1,
  glass: -0.2,
  back: -0.8,
};

const inWall = (angle: number, point: Vector3): Vector3 =>
  point.clone().applyMatrix4(wallPlacement(angle));

const WARM = new Color(1, 0.62, 0.3);
/** The same lamps, seen by eyes that have adapted to them. */
const WARM_INDOORS = new Color(1, 0.7, 0.42);

export const definition: ObjectDefinition = {
  id: 'house-a',
  title: 'House in a cut dune',
  radiusMeters: 7.4,
  heightMeters: 4.7,
  shots: {
    close: { position: [0.7, 1.72, 3.75], target: [-1.55, 1.5, 0.2], fovDegrees: 44 },
    door: { position: [-1.4, 1.7, 5.2], target: [-4.35, 1.3, 1.9], fovDegrees: 46 },
    prow: { position: [-7.6, 2.4, 10.2], target: [-5.6, 2.6, 3.2], fovDegrees: 46 },
    ground: { position: [-7.6, 1.15, 6.6], target: [-5.7, 0.7, 3.4], fovDegrees: 44 },
    room: { position: [-0.95, 1.7, 1.35], target: [-1.75, 1.35, -1.6], fovDegrees: 58 },
  },
  build: ({ surfaces, nightness, random }) => {
    const palette = createPalette(surfaces.world.worldDust.value);
    const bin = new PartBin();
    const windowPlace = wallPlacement(WINDOW_ANGLE);
    const doorPlace = wallPlacement(DOOR_ANGLE);
    const openings: Opening[] = [
      { angle: WINDOW_ANGLE, widthMeters: 2.46, depthMeters: 0.62, bottom: 0.83, top: 2.41 },
      {
        angle: DOOR_ANGLE,
        widthMeters: NICHE_WIDTH,
        depthMeters: 1.35,
        bottom: -1,
        top: BEAM_BOTTOM,
      },
      ...PORT_ANGLES.map((angle) => ({
        angle,
        widthMeters: 0.62,
        depthMeters: 0.7,
        bottom: 1.36,
        top: 1.98,
      })),
    ];
    addStrataWall(bin, palette, openings);
    addMasonry(bin, palette);
    addMound(bin, palette, random);
    addCourt(bin, palette, random, doorPlace, BENCH_JOINTS);
    addRoofscape(bin, palette);
    addEntrance(bin, palette, doorPlace, BEAM_BOTTOM);

    addCassette(bin, palette, MAIN_WINDOW, windowPlace);
    addSillPlate(bin, palette, MAIN_WINDOW, windowPlace);
    addPost(bin, palette, MAIN_WINDOW, 0.6, windowPlace);
    addRoom(bin, windowPlace, random, MAIN_WINDOW);
    for (const angle of PORT_ANGLES) addCassette(bin, palette, PORT, wallPlacement(angle));
    addDen(bin, wallPlacement(DEN_ANGLE), PORT_ANGLES.map(wallPlacement), PORT);

    const strength = 0.85 - 0.05 * nightness;
    const room = {
      position: inWall(WINDOW_ANGLE, PENDANT),
      color: WARM_INDOORS,
      intensity: strength,
    };
    const alcove = {
      position: inWall(WINDOW_ANGLE, ALCOVE_LAMP),
      color: new Color(1, 0.5, 0.2),
      intensity: strength * 0.55,
    };
    const chamber = {
      position: inWall(DOOR_ANGLE, new Vector3(0, 2.1, -1.5)),
      color: WARM,
      intensity: strength * 0.8,
    };
    const den = {
      position: inWall(DEN_ANGLE, DEN_LAMP),
      color: WARM_INDOORS,
      intensity: strength * 1.1,
    };
    const indoor = { vertexColors: true, dust: 0, variation: 0.12 };
    const materials: Record<string, MeshStandardMaterial> = {
      earth: surfaces.createSurface({ vertexColors: true, roughness: 0.95, dust: 0.3 }),
      stone: surfaces.createSurface({ vertexColors: true, roughness: 0.75, dust: 0.5 }),
      enamel: surfaces.createSurface({ vertexColors: true, roughness: 0.55, dust: 0.25 }),
      dark: surfaces.createSurface({ vertexColors: true, roughness: 0.75, dust: 0.2 }),
      glass: surfaces.createGlass({ opacity: 0.06, dust: 0.1 }),
      glow: surfaces.createGlow(new Color(1, 0.72, 0.42), 3.2),
      paper: surfaces.createGlow(new Color(1, 0.7, 0.4), 1.9),
      den: surfaces.createSurface({ ...indoor, room: den }),
      room: surfaces.createSurface({ ...indoor, room }),
      alcove: surfaces.createSurface({ ...indoor, room: alcove }),
      chamber: surfaces.createSurface({ ...indoor, room: chamber }),
      ground: surfaces.ground,
    };
    const root = new Group();
    for (const name of bin.materials) {
      const material = materials[name];
      if (!material) throw new Error(`No material named ${name}`);
      const mesh = bin.mesh(name, material);
      if (!mesh) continue;
      mesh.castShadow = name !== 'glass' && name !== 'glow' && name !== 'paper';
      mesh.receiveShadow = true;
      root.add(mesh);
    }
    return {
      root,
      lamps: [
        {
          // Higher and nearer than the visible lantern, so that light reaches the court close by.
          position: inWall(WINDOW_ANGLE, new Vector3(0.1, 2.12, -1.95)),
          target: inWall(WINDOW_ANGLE, new Vector3(0, 0.5, 1.2)),
          halfAngle: 0.7,
          color: WARM,
          intensity: 7,
          sizeMeters: 0.14,
        },
        {
          position: inWall(DOOR_ANGLE, new Vector3(0, BEAM_BOTTOM - 0.07, 0.06)),
          target: inWall(DOOR_ANGLE, new Vector3(0, 0, 0.1)),
          halfAngle: 1.06,
          color: WARM,
          intensity: 0.72,
          sizeMeters: 0.12,
        },
        {
          position: inWall(DEN_ANGLE, new Vector3(0, 1.98, -1.75)),
          target: inWall(DEN_ANGLE, new Vector3(0, 0.8, 1.5)),
          halfAngle: 0.6,
          color: WARM,
          intensity: 4.5,
          sizeMeters: 0.14,
        },
      ],
    };
  },
};
