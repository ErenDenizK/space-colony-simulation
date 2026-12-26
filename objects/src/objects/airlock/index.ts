import { Color, DoubleSide, Group, type Mesh, Vector3 } from 'three';
import type { Lamp, ObjectDefinition } from '../../contract';
import { PartBin } from '../../kit/shapes';
import { contactMesh } from '../../kit/soft-parts';
import { addChamber, chamberLamp } from './chamber';
import { addDoor, recessShadows } from './door';
import { AirlockForm, CRATE, DOOR, JOINT } from './form';
import { addGround, bankOf } from './ground';
import { lightRecess } from './recess-light';
import { addFlaps, addShell, DOOR_LAMP_ALONG, lidOf } from './shell';
import { addBlanket } from './skin';
import { CHAMBER } from './suit';
import { addThroat } from './throat';
import type { Airlock } from './traits';

const NEUTRAL = new Color(1, 0.86, 0.66);

/**
 * The door of the colony: a crate set into the ground, its front opened to a canopy and a deck, and
 * behind it a throat that leads below. One spine draws the way in: up at the lip, then down.
 */
export const definition: ObjectDefinition = {
  id: 'airlock',
  title: 'Airlock door',
  radiusMeters: 2.7,
  heightMeters: 3,
  shots: {
    close: { position: [0.42, 1.5, 1.72], target: [0.0, 1.22, 0.48], fovDegrees: 64 },
    latch: { position: [0.36, 1.46, 1.02], target: [0.3, 1.42, 0.5], fovDegrees: 58 },
    port: { position: [0.0, 1.66, 0.97], target: [-0.22, 1.6, 0.4], fovDegrees: 56 },
    ground: { position: [1.3, 1.45, 4.5], target: [-0.35, 0.15, 2.3], fovDegrees: 44 },
    back: { position: [-6.4, 2.6, -12.2], target: [-0.7, 1.35, -4.6], fovDegrees: 34 },
  },
  parameters: {
    open: { label: 'Open', min: 0, max: 1, step: 0.05, initial: 0 },
    wear: { label: 'Wear', min: 0, max: 1, step: 0.05, initial: 0.4 },
    dust: { label: 'Dust', min: 0, max: 1, step: 0.05, initial: 0.5 },
    lit: { label: 'Lit', min: 0, max: 1, step: 1, initial: 1 },
  },
  build: ({ surfaces, random, nightness, footing }, values) => {
    const { open = 0, wear = 0.4, dust = 0.5, lit = 1 } = values;
    const form = new AirlockForm(footing);
    const parts = new PartBin();
    const airlock: Airlock = {
      parts,
      form,
      traits: {
        wear,
        dust,
        isLit: lit >= 0.5,
        open,
        seed: random() * 6,
        sway: random() * 2 - 1,
      },
    };
    const heightAt = bankOf(airlock);
    addShell(airlock);
    addFlaps(airlock);
    addBlanket(airlock, heightAt);
    addThroat(airlock, heightAt);
    addChamber(airlock);
    addDoor(airlock);
    addGround(airlock, heightAt);

    const root = new Group();
    const { isLit } = airlock.traits;
    const base = { vertexColors: true, color: 0xffffff, side: DoubleSide } as const;
    const dusty = (ordinary: number): number => ordinary * 2 * dust;
    const { edge, along, below } = lidOf(form.top);
    const lamp = edge
      .clone()
      .addScaledVector(along, DOOR_LAMP_ALONG)
      .addScaledVector(below, 0.16)
      .setX(DOOR.x);
    const recess = recessShadows(airlock);
    const materials = {
      canvas: surfaces.createSurface({
        ...base,
        roughness: 0.86,
        dust: dusty(0.34),
        dustBandMeters: 0.5,
        variation: 0.18,
      }),
      hard: surfaces.createSurface({
        ...base,
        roughness: 0.62,
        metalness: 0.05,
        dust: dusty(0.35),
        dustBandMeters: 0.4,
      }),
      door: lightRecess(
        surfaces.createSurface({
          ...base,
          roughness: 0.56,
          dust: dusty(0.3),
          dustBandMeters: 0.35,
        }),
        recess,
      ),
      doorMetal: lightRecess(
        surfaces.createSurface({ ...base, roughness: 0.36, metalness: 0.55, dust: dusty(0.12) }),
        recess,
      ),
      porch: lightRecess(
        surfaces.createSurface({
          ...base,
          roughness: 0.62,
          dust: dusty(0.3),
          dustBandMeters: 0.35,
          room: {
            position: lamp.clone().add(new Vector3(0, -0.1, -0.1)),
            color: NEUTRAL,
            intensity: 0.28 * nightness * (isLit ? 1 : 0.35),
          },
        }),
        recess,
      ),
      fittings: surfaces.createSurface({
        ...base,
        roughness: 0.38,
        metalness: 0.55,
        dust: dusty(0.25),
      }),
      glow: surfaces.createGlow(NEUTRAL, (1.4 + nightness * 3) * (isLit ? 1 : 0.3)),
      [CHAMBER]: surfaces.createSurface({
        ...base,
        roughness: 0.78,
        dust: 0,
        room: {
          position: chamberLamp(form),
          color: new Color(1, 0.72, 0.44),
          intensity: isLit ? 1.25 - 0.25 * nightness : 0.06 + 0.25 * (1 - nightness),
          halfLengthMeters: 0.25,
        },
      }),
      signal: surfaces.createGlow(
        open < 0.02 ? new Color(0.2, 0.85, 0.3) : new Color(1, 0.3, 0.16),
        0.95 + nightness * 0.3,
      ),
    };
    const present = parts.count();
    for (const [group, material] of Object.entries(materials))
      if (present[group])
        root.add(parts.mesh(group, material, group !== 'glow' && group !== 'signal'));
    const optional = (group: string, make: () => Mesh): void => {
      if (present[group]) root.add(make());
    };
    optional('ground', () => parts.mesh('ground', surfaces.ground));
    optional('glass', () => parts.mesh('glass', surfaces.createGlass({ dust: 0.3 * dust }), false));
    optional('contact', () => contactMesh(parts));

    const lamps: Lamp[] = [
      {
        position: lamp,
        target: new Vector3(DOOR.x, form.floor + 0.2, 0.9),
        halfAngle: 1.0,
        color: NEUTRAL,
        intensity: isLit ? 1.5 : 0.5,
        sizeMeters: 0.2,
      },
    ];
    if (isLit) {
      // Through the joint behind the crate a little of it falls on the bank.
      for (const side of [-1, 1])
        lamps.push({
          position: new Vector3(side * 1.36, form.top - 0.6, CRATE.back - JOINT / 2),
          target: new Vector3(side * 2, form.isBuried ? 0.7 : 0, CRATE.back - 0.15),
          halfAngle: 0.8,
          color: new Color(1, 0.66, 0.34),
          intensity: 0.4,
          sizeMeters: 0.3,
        });
      // The chamber shines through the round window, or out of the open door.
      const isOpen = open > 0.15;
      lamps.push({
        position: new Vector3(DOOR.x - 0.1, form.top - 0.55, -0.5),
        target: isOpen
          ? new Vector3(DOOR.x + 0.1, 0, 2.4)
          : new Vector3(DOOR.x + 0.05, form.eye - 0.55, 2),
        halfAngle: isOpen ? 0.8 : 0.5,
        color: new Color(1, 0.72, 0.42),
        intensity: isOpen ? 2.4 : 1.4,
        sizeMeters: 0.1,
      });
    }
    return { root, lamps };
  },
};
