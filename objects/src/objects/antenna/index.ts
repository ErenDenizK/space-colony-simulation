import { Color, DoubleSide, Group, Mesh, Vector3 } from 'three';
import type { Lamp, ObjectDefinition } from '../../contract';
import { PartBin } from '../../kit/shapes';
import { contactMesh } from '../../kit/soft-parts';
import { createBowlMaterial } from './bowl-material';
import { createCellMaterial } from './cell-material';
import { CordBin, createCordMaterial } from './cords';
import { addCrate, riserEnd, spareCells, windowAt } from './crate';
import { addDish, FEED } from './dish';
import { AntennaForm, TURN } from './form';
import { addCable, addContacts, addRigging } from './ground';
import { addGuyCollar, addHeel, addHoist, addMast, addRiser } from './mast';
import { addBearing, addCradle, addDrive, addFork, addHeadCable, AXIS_HEIGHT } from './mount';
import { addSails, cellGeometry } from './sails';

const RADIAN = Math.PI / 180;
const WARM = new Color(1, 0.66, 0.36);
/** What reaches the ground outside is paler: on red soil the full color would glow like a coal. */
const SPILL = new Color(1, 0.79, 0.6);

export const definition: ObjectDefinition = {
  id: 'antenna',
  title: 'Antenna with solar sails',
  radiusMeters: 5,
  heightMeters: 9,
  shots: {
    panel: { position: [-0.95, 2.35, 4.0], target: [-0.35, 1.75, 1.45], fovDegrees: 40 },
    ground: { position: [0.7, 1.85, 6.85], target: [-0.2, 0.66, 2.35], fovDegrees: 44 },
    close: { position: [2.7, 6.9, 4.0], target: [1.05, 7.62, -1.9], fovDegrees: 41 },
  },
  parameters: {
    panels: { label: 'Sails', min: 1, max: 4, step: 1, initial: 4 },
    tilt: { label: 'Tilt of the sails, degrees', min: 46, max: 58, step: 1, initial: 52 },
    wear: { label: 'Wear', min: 0, max: 1, step: 0.05, initial: 0.4 },
    dust: { label: 'Dust', min: 0, max: 1, step: 0.05, initial: 0.4 },
    lit: { label: 'Lamps', min: 0, max: 1, step: 0.05, initial: 1 },
  },
  build: ({ surfaces, random, nightness, footing }, values) => {
    const { panels = 4, tilt = 52, wear = 0.4, dust = 0.4, lit = 1 } = values;
    const form = new AntennaForm(footing, { panels, tiltDegrees: tilt });
    const site = new PartBin();
    const fork = new PartBin();
    const dish = new PartBin();
    const top = form.mast(1).point;
    addMast(site, form);
    addBearing(site, top);
    const cords = new CordBin();
    addSails(site, cords, form, wear);
    addHeel(site, form);
    addHoist(site, form);
    addRigging(site, form, addGuyCollar(site, form));
    addRiser(site, form, riserEnd(form));
    addCrate(site, form, 0.62 + random() * 0.3);
    addCable(site, form, random);
    addContacts(site, form);
    addFork(fork);
    addDrive(fork);
    addHeadCable(fork);
    addCradle(dish);
    addDish(dish, wear, random());

    const base = { vertexColors: true, color: 0xffffff, side: DoubleSide } as const;
    const dusty = (ordinary: number): number => ordinary * 2 * dust;
    const canvas = surfaces.createSurface({
      ...base,
      roughness: 0.86,
      dust: dusty(0.3),
      variation: 0.18,
    });
    const bowl = createBowlMaterial(surfaces, {
      dust: dusty(0.12),
      glow: WARM.clone().multiplyScalar(1.05 * nightness * lit),
    });
    const hard = surfaces.createSurface({
      ...base,
      roughness: 0.62,
      metalness: 0.05,
      dust: dusty(0.35),
      dustBandMeters: 0.4,
      variation: 0.12 + wear * 0.35,
    });
    // Boots and brushes keep the foot of the mast free, so that its bolts can be checked.
    const foot = surfaces.createSurface({
      ...base,
      roughness: 0.6,
      metalness: 0.05,
      dust: dusty(0.16),
      dustBandMeters: 0.25,
      variation: 0.12 + wear * 0.3,
    });
    // The struts and the hub stand in the same light as the cloth.
    const bones = surfaces.createSurface({
      ...base,
      roughness: 0.62,
      dust: dusty(0.12),
      room: { position: FEED, color: WARM, intensity: 0.5 * nightness * lit },
    });
    const fittings = surfaces.createSurface({
      ...base,
      roughness: 0.38,
      metalness: 0.55,
      dust: dusty(0.25),
    });

    const line = new Group();
    line.rotation.y = TURN;
    line.add(
      site.mesh('hard', hard),
      site.mesh('foot', foot),
      site.mesh('fittings', fittings),
      contactMesh(site),
    );
    const window = windowAt(form);
    const glow = surfaces.createGlow(new Color(1, 0.6, 0.24), (1.6 + nightness * 2.6) * lit);
    const bay = surfaces.createSurface({
      ...base,
      roughness: 0.6,
      dust: 0,
      room: {
        position: window.clone().add(new Vector3(-0.12, 0.02, 0)),
        color: WARM,
        intensity: (0.25 + 0.35 * nightness) * lit,
      },
    });
    const cells = new Mesh(
      cellGeometry(form, spareCells(form)),
      createCellMaterial(surfaces, dusty(0.006), nightness),
    );
    cells.receiveShadow = true;
    line.add(
      site.mesh('canvas', canvas),
      cords.mesh(createCordMaterial(surfaces, { ...base, roughness: 0.9, dust: dusty(0.2) })),
      site.mesh('bay', bay),
      site.mesh('glow', glow, false),
      cells,
      site.mesh('glass', surfaces.createGlass({ dust: 0.3 * dust }), false),
    );
    if (footing !== 'deck') line.add(site.mesh('ground', surfaces.ground));
    const turning = new Group();
    turning.position.copy(top);
    turning.add(fork.mesh('hard', hard), fork.mesh('fittings', fittings));
    const tilting = new Group();
    tilting.position.y = AXIS_HEIGHT;
    tilting.add(
      dish.mesh('canvas', bowl),
      dish.mesh('hard', bones),
      dish.mesh('cradle', hard),
      dish.mesh('fittings', fittings),
      dish.mesh('glow', glow, false),
    );
    turning.add(tilting);
    line.add(turning);
    const root = new Group();
    root.add(line);

    const update = (seconds: number): void => {
      turning.rotation.y = 17 * RADIAN + 0.12 * Math.sin(seconds * 0.05);
      tilting.rotation.x = -(38 * RADIAN + 0.06 * Math.sin(seconds * 0.037));
    };
    update(0);
    const up = new Vector3(0, 1, 0);
    const lamps: Lamp[] = [
      {
        // High, clear of the wall, and turned away from it, so that its light spreads without an edge.
        position: window
          .clone()
          .add(new Vector3(0.55, 0.74, 0))
          .applyAxisAngle(up, TURN),
        target: window
          .clone()
          .add(new Vector3(0.9, -0.6, 0))
          .applyAxisAngle(up, TURN),
        halfAngle: 1.19,
        color: SPILL,
        intensity: 0.125 * lit * nightness,
        sizeMeters: 0.12,
      },
      {
        // The lit cloth also shines down past its lower rim, on the fork and the highest sail.
        position: top
          .clone()
          .add(new Vector3(0.1, -0.02, 0.85))
          .applyAxisAngle(up, TURN),
        target: top
          .clone()
          .add(new Vector3(0, -0.75, 0.1))
          .applyAxisAngle(up, TURN),
        halfAngle: 0.8,
        color: WARM,
        intensity: 0.3 * lit * nightness,
        sizeMeters: 0.5,
      },
    ];
    return { root, lamps, update };
  },
};
