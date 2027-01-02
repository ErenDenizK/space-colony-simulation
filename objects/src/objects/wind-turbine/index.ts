import { Color, Group, Vector3 } from 'three';
import type { Lamp, ObjectDefinition } from '../../contract';
import { PALETTE } from '../../kit/palette';
import { PartBin, softBox } from '../../kit/shapes';
import { contactMesh } from '../../kit/soft-parts';
import { withMotions } from '../../../../buildings/motion';
import { finishes } from '../../../../buildings/power-kit/materials';
import { buildRotor } from '../../../../buildings/wind-rotor/rotor';
import { addFooting } from './footing';
import { HUB } from './form';
import { addCrate, addGuys, POLE_END } from './ground';
import { addHead, addWarningLamp, SEAT_BLOCK } from './head';
import { addFootLamp, addGinPole, addHeel, addMast, addRiser, addSeat } from './mast';

const WARM = new Color(1, 0.74, 0.46);
const RED = new Color(1, 0.2, 0.08);
const RADIAN = Math.PI / 180;

/**
 * A wind turbine that came lying in a crate and was raised by a winch: a mast on a pin, guys, and
 * three soft wings that a line can fold.
 */
export const definition: ObjectDefinition = {
  id: 'wind-turbine',
  title: 'Wind turbine',
  radiusMeters: 17,
  heightMeters: 40,
  parameters: {
    angle: { label: 'Angle of the rotor, degrees', min: 0, max: 119, step: 1, initial: 19 },
    wear: { label: 'Wear', min: 0, max: 1, step: 0.05, initial: 0.4 },
    dust: { label: 'Dust', min: 0, max: 1, step: 0.05, initial: 0.4 },
    lit: { label: 'Lamps', min: 0, max: 1, step: 0.05, initial: 1 },
  },
  shots: {
    close: { position: [5.2, 1.9, 7.4], target: [2.6, 1.5, 0], fovDegrees: 46 },
    head: { position: [7.5, 27.5, 9], target: [0.4, 26, 0], fovDegrees: 42 },
    crate: { position: [8.2, 1.9, 8.6], target: [11, 0.9, 1.6], fovDegrees: 44 },
    tail: { position: [9, 24.5, -13], target: [0, 26.2, -3], fovDegrees: 40 },
    foot: { position: [-6.5, 2.6, -8.5], target: [1.4, 1.1, 0], fovDegrees: 46 },
    stay: { position: [4.6, 1.9, -15.6], target: [0, 0.7, -11.2], fovDegrees: 40 },
    winch: { position: [16.8, 3.4, -7.2], target: [10.8, 0.9, 0], fovDegrees: 46 },
    sixty: { position: [26, 1.7, 54], target: [0, 17.5, 0], fovDegrees: 48 },
  },
  build: ({ surfaces, nightness, footing, random }, values) => {
    const { angle = 19, wear = 0.4, dust = 0.4, lit = 1 } = values;
    const parts = new PartBin();
    addMast(parts);
    addHeel(parts, footing);
    addGinPole(parts, POLE_END);
    addRiser(parts);
    const foot = addFootLamp(parts);
    addHead(parts);
    addSeat(parts, SEAT_BLOCK);
    addGuys(parts, footing);
    addFooting(parts, footing, random);
    const { status, hood } = addCrate(parts, footing);
    parts.add('pilot', softBox([0.1, 0.05, 0.03], status.toArray(), 0.01), PALETTE.linen);
    const warning = addWarningLamp(parts);
    const { canvas, hard, fittings } = finishes(surfaces, { wear, dust });
    const root = new Group();
    root.add(
      parts.mesh('canvas', canvas),
      parts.mesh('hard', hard),
      parts.mesh('fittings', fittings),
      parts.mesh('bay', hard),
      parts.mesh('glow', surfaces.createGlow(WARM, (1 + nightness * 2.6) * lit), false),
      parts.mesh('pilot', surfaces.createGlow(WARM, (1 + nightness * 2) * lit), false),
      parts.mesh('beacon', surfaces.createGlow(RED, (0.6 + nightness * 3) * lit), false),
      contactMesh(parts),
    );
    const lamps: Lamp[] = [
      {
        position: hood.clone().add(new Vector3(0, -0.12, -0.25)),
        target: hood.clone().add(new Vector3(0, -1.2, -0.3)),
        halfAngle: 1.15,
        color: WARM,
        intensity: 0.3 * lit * nightness,
        sizeMeters: 0.4,
      },
      {
        position: warning,
        target: warning.clone().add(new Vector3(0, -1, 0)),
        halfAngle: 1.1,
        color: RED,
        intensity: 0.06 * lit * nightness,
        sizeMeters: 0.1,
      },
    ];
    const { meshes, lamps: own } = buildRotor(surfaces, { wear, lit, nightness });
    const turning = new Group();
    turning.position.copy(HUB);
    turning.rotation.z = -angle * RADIAN;
    turning.add(...meshes);
    root.add(turning);
    for (const lamp of own) {
      for (const point of [lamp.position, lamp.target]) point.add(HUB);
      lamps.push(lamp);
    }
    lamps.push({
      position: foot,
      target: foot.clone().setY(0),
      halfAngle: 1.1,
      color: WARM,
      intensity: 0.6 * lit * nightness,
      sizeMeters: 0.3,
    });
    return withMotions(
      { root, lamps },
      {
        // One turn. How fast it goes is up to the wind, and seen from there it goes clockwise.
        turn: {
          seconds: 1,
          loops: true,
          pose: (seconds) => {
            turning.rotation.z = -angle * RADIAN - seconds * Math.PI * 2;
          },
        },
      },
    );
  },
};
