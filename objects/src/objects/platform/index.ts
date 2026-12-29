import { BufferAttribute, Color, DoubleSide, Group, Vector3 } from 'three';
import type { ObjectDefinition } from '../../contract';
import { PartBin } from '../../kit/shapes';
import { contactMesh } from '../../kit/soft-parts';
import { addDeck } from './deck';
import { addBellyLamp, bellyLamp } from './belly-lamp';
import { addBowClamp, addEndWall, addNose, addPatch, addSkin, createRidgeLight } from './envelope';
import { createLightRamp } from './light-ramp';
import { planFor } from './form';
import { addHull, roomLamp, windowCenter } from './hull';
import { addWorkLamp, crateX, KEEL_Y, workLamp } from './keel';
import { addGate, gateLamp } from './gate';
import { addHatch } from './hatch';
import { addRailing } from './rail';
import { addRigging } from './rigging';
import { addBow, mastLamp, addLacing, addSpine } from './spine';

const WARM = new Color(1, 0.66, 0.36);
/** Light that leaks out of the room through a narrow gap. */
const EMBER = new Color(1, 0.52, 0.2);
const NEUTRAL = new Color(1, 0.8, 0.56);
/** Light that comes back from the ground or the clouds. */
const BOUNCE = new Color(1, 0.86, 0.72);

/**
 * Arrived folded, like the house: the deck is the crate, the skin was drawn out of it along a spine
 * and laced, and one tall bow pulls the far end up. Under that end hangs what is heavy.
 */
export const definition: ObjectDefinition = {
  id: 'platform',
  title: 'Balloon platform',
  radiusMeters: 16,
  heightMeters: 24.5,
  floatsAtMeters: 40,
  parameters: {
    length: { label: 'Length of the deck, m', min: 18, max: 34, step: 1, initial: 24 },
    wear: { label: 'Wear', min: 0, max: 1, step: 0.05, initial: 0.35 },
    dust: { label: 'Dust', min: 0, max: 1, step: 0.05, initial: 0.3 },
    lit: { label: 'Lamps', min: 0, max: 1, step: 0.05, initial: 1 },
  },
  shots: {
    close: { position: [1.0, 1.5, 0.35], target: [-0.9, 0.16, 4.4], fovDegrees: 46 },
    deck: { position: [10.6, 1.75, 2.6], target: [-8, 4.2, -0.6], fovDegrees: 62 },
    below: { position: [9, -13, 21], target: [-2.5, 2.5, 0], fovDegrees: 48 },
    lines: { position: [9.5, 7.2, 15.5], target: [4.4, 10.6, 6.6], fovDegrees: 42 },
    whole: { position: [22, 9, 56], target: [-0.5, 6.5, 0], fovDegrees: 38 },
    bow: { position: [-47, 5, 30], target: [-1, 9.2, 0], fovDegrees: 40 },
    gate: { position: [11.4, 1.9, 14.6], target: [7.0, 0.9, 7.2], fovDegrees: 42 },
    crate: { position: [-3.4, -1.2, 11.2], target: [-7.2, -2.1, 1.5], fovDegrees: 42 },
    sonde: { position: [-12.4, -18.6, 3.3], target: [-14.45, -19.45, 0], fovDegrees: 40 },
    hatch: { position: [-6.0, 1.7, 2.7], target: [-8.0, 0, 0.35], fovDegrees: 38 },
    joint: { position: [2.6, 11.6, 11.6], target: [1.2, 13.4, 6.8], fovDegrees: 36 },
    ridge: { position: [-3, 23.6, 13], target: [-7.4, 20.6, 0], fovDegrees: 42 },
  },
  build: ({ surfaces, random, nightness }, values) => {
    const plan = planFor(values.length ?? 24);
    const parts = new PartBin();
    // Both are in one mesh, in this order, and so is the light that comes through them.
    const through = [...addSkin(parts, plan), ...addEndWall(parts, plan)];
    addBowClamp(parts, plan);
    addNose(parts, plan);
    addPatch(parts, plan, random);
    addSpine(parts, plan);
    addLacing(parts, plan);
    addBow(parts, plan);
    addRigging(parts, plan);
    addDeck(parts, plan, random, values.wear);
    addHatch(parts, plan);
    addRailing(parts, plan);
    addGate(parts, plan);
    addHull(parts, plan);
    addWorkLamp(parts, plan);
    addBellyLamp(parts, plan);

    const wear = values.wear ?? 0.35;
    const dust = values.dust ?? 0.3;
    const lit = values.lit ?? 1;
    const base = {
      vertexColors: true,
      color: 0xffffff,
      side: DoubleSide,
      dustBandMeters: 0.05,
    } as const;
    const glow = surfaces.createGlow(NEUTRAL, (1.2 + nightness * 3) * lit);
    const warm = surfaces.createGlow(EMBER, (0.5 + nightness * 1.5) * lit);
    const dim = surfaces.createGlow(NEUTRAL, (0.6 + nightness * 0.1) * lit);
    const root = new Group();
    const cloth = {
      ...base,
      roughness: 0.86,
      dust: dust * 0.8,
      variation: 0.1 + wear * 0.3,
      variationMeters: 4,
      // What deck and clouds throw up at the belly by day, and the lamps on the deck by night.
      room: {
        position: new Vector3(-3, 5, 0),
        color: nightness > 0.5 ? WARM : BOUNCE,
        intensity: nightness > 0.5 ? 0.42 * lit : 0.5,
        halfLengthMeters: plan.half * 0.6,
      },
    } as const;
    const canvas = surfaces.createSurface(cloth);
    const paint = {
      ...base,
      roughness: 0.62,
      metalness: 0.05,
      dust,
      variation: 0.12 + wear * 0.4,
    };
    const envelope = parts.mesh(
      'envelope',
      surfaces.createSurface({
        ...cloth,
        emissive: new Color(1, 1, 1),
        emissiveMap: createLightRamp(),
        emissiveIntensity: 1.5 * nightness * lit,
      }),
    );
    envelope.geometry.setAttribute(
      'uv',
      new BufferAttribute(new Float32Array(through.flatMap((light) => [light, 0.5])), 2),
    );
    const skin = parts.mesh('skin', canvas);
    // The sun runs along the skin, where a shadow map can only draw stripes. Its own shading is
    // enough, because nothing large stands between it and the sky.
    envelope.receiveShadow = false;
    skin.receiveShadow = false;
    root.add(
      envelope,
      skin,
      parts.mesh('canvas', canvas),
      parts.mesh('hard', surfaces.createSurface(paint)),
      parts.mesh(
        'under',
        surfaces.createSurface({
          ...paint,
          // No sun reaches the underside, but it is what people below see of the platform.
          room: {
            position: new Vector3(0, -7, 5),
            color: nightness > 0.5 ? WARM : BOUNCE,
            intensity: nightness > 0.5 ? 0.45 * lit : 0.7,
            halfLengthMeters: plan.half * 0.7,
          },
        }),
      ),
      parts.mesh(
        'fittings',
        surfaces.createSurface({ ...base, roughness: 0.38, metalness: 0.55, dust: dust * 0.7 }),
      ),
      parts.mesh(
        'room',
        surfaces.createSurface({
          ...base,
          roughness: 0.8,
          dust: 0,
          room: { position: roomLamp(plan), color: WARM, intensity: (1.7 - 0.4 * nightness) * lit },
        }),
      ),
      createRidgeLight(surfaces, plan, nightness * lit),
      parts.mesh('lamp', warm, false),
      parts.mesh('glow', glow, false),
      parts.mesh('dim', dim, false),
      contactMesh(parts),
      parts.mesh('glass', surfaces.createGlass(), false),
    );

    const window = windowCenter(plan);
    const gate = gateLamp(plan);
    const work = workLamp(plan);
    return {
      root,
      lamps: [
        {
          position: gate,
          target: new Vector3(gate.x, 0, gate.z + 0.35),
          halfAngle: 1.05,
          color: NEUTRAL,
          intensity: 1.5 * lit,
          sizeMeters: 0.3,
        },
        ...[1, -1].map((side) => ({
          position: mastLamp(plan, side),
          target: new Vector3(plan.bowX * 0.56, 0, side * 3.4),
          halfAngle: 0.88,
          color: WARM,
          intensity: 4.4 * lit,
          sizeMeters: 0.4,
        })),
        {
          position: roomLamp(plan),
          target: new Vector3(window.x, -3.6, window.z + 3),
          halfAngle: 0.9,
          color: WARM,
          intensity: 1.6 * lit,
          sizeMeters: 0.12,
        },
        {
          position: bellyLamp(plan),
          target: bellyLamp(plan).setY(0),
          halfAngle: 0.95,
          color: WARM,
          intensity: 9 * lit,
          sizeMeters: 0.5,
        },
        {
          position: work,
          target: new Vector3(crateX(plan) + 1.4, KEEL_Y + 0.6, 0),
          halfAngle: 0.75,
          color: WARM,
          intensity: 5 * lit,
          sizeMeters: 0.3,
        },
      ],
    };
  },
};
