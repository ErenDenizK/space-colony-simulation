import { Color, DoubleSide, Group, type Mesh, Vector3 } from 'three';
import { GROWN } from '../../objects/src/body/stature.ts';
import type { ObjectDefinition } from '../../objects/src/contract';
import { lerp, smoothstep } from '../../objects/src/kit/shapes';
import { createBody } from '../../objects/src/objects/person/body';
import { addBoots } from '../../objects/src/objects/person/boots';
import { addFace, asChild, createPerson } from '../../objects/src/objects/person/face';
import { fitTo } from '../../objects/src/objects/person/fit';
import { createContact, createLip } from '../../objects/src/objects/person/footing';
import { addHands } from '../../objects/src/objects/person/hands';
import { addHelmet, FACE_LAMP } from '../../objects/src/objects/person/helmet';
import { addPack } from '../../objects/src/objects/person/pack';
import { solvePose } from '../../objects/src/objects/person/rig';
import { SkinBin } from '../../objects/src/objects/person/skin-bin';
import { ACCENTS, addSuit } from '../../objects/src/objects/person/suit';
import { NO_BAND_METERS } from '../lookout-bench/materials';
import { sittingOf } from './poses';

const COLLAR_LIGHT = new Color(1, 0.86, 0.7);

/**
 * Darkens the cloth right above the seat. The bench is an object of its own, so nothing else can
 * tell the cloth that light does not get in there.
 */
function pressOnto(cloth: Mesh, seat: number): void {
  const { position, color, normal } = cloth.geometry.attributes;
  if (!position || !color || !normal) return;
  for (let i = 0; i < position.count; i += 1) {
    // Only what rests on the seat: neither the hands nor the legs in front of it.
    const [x, y, z] = [position.getX(i), position.getY(i), position.getZ(i)];
    if (y < seat - 0.08 || Math.abs(x) > 0.24 || z < -0.2 || z > 0.24) continue;
    const under = 0.5 - 0.5 * normal.getY(i);
    const dark = (1 - smoothstep(0, 0.09, y - seat)) * (0.35 + 0.45 * under);
    const kept = 1 - dark;
    color.setXYZ(i, color.getX(i) * kept, color.getY(i) * kept, color.getZ(i) * kept);
  }
}

/**
 * Somebody who sits on the bench at the lookout. The origin is on the ground, right below the
 * pelvis. Each pose is sculpted as it is, so no cloth is stretched over a bent knee.
 */
export const definition: ObjectDefinition = {
  id: 'sitter',
  title: 'Person on the bench',
  radiusMeters: 0.8,
  heightMeters: 1.3,
  parameters: {
    pose: { label: 'Lean back, rest, talk, child', min: 0, max: 3, step: 1, initial: 0 },
    seat: { label: 'Height of the seat', min: 0.35, max: 0.6, step: 0.001, initial: 0.462 },
    accent: { label: 'Sash color', min: 0, max: ACCENTS.length - 1, step: 1, initial: 0 },
    wear: { label: 'Wear', min: 0, max: 1, step: 0.1, initial: 0.5 },
    dust: { label: 'Dust', min: 0, max: 1, step: 0.1, initial: 0.5 },
    lit: { label: 'Collar light', min: 0, max: 1, step: 0.1, initial: 1 },
  },
  shots: {
    close: { position: [-1.3, 1.2, -1.7], target: [0, 0.75, 0.1], fovDegrees: 40 },
    behind: { position: [0.3, 1.7, -4.5], target: [0, 0.8, 0], fovDegrees: 24 },
    side: { position: [-2.4, 0.9, 0.2], target: [0, 0.7, 0.2], fovDegrees: 38 },
    front: { position: [1.1, 1.2, 2.3], target: [0, 0.7, 0.1], fovDegrees: 38 },
  },
  build: ({ surfaces, random, nightness, footing }, values) => {
    const { pose = 0, seat = 0.462, accent = 0, wear = 0.5, dust = 0.5, lit = 1 } = values;
    const grown = createPerson(random);
    const girth = lerp(0.97, 1.05, random());
    const sink = footing === 'soil' ? 0.014 : footing === 'ice' ? 0.004 : 0;
    const sitting = sittingOf(pose, seat, sink);
    const { stature } = sitting;
    const person = stature === GROWN ? grown : asChild(grown, stature.young);
    // Everything is sculpted on a grown person who sits like that. A child has bones of its own.
    const rest = solvePose(sitting.pose);
    const bones = solvePose(sitting.pose, stature);
    const fit = stature === GROWN ? undefined : fitTo(stature, rest, bones);
    const bin = new SkinBin(rest, wear, fit);
    const body = createBody(rest, { girth, shoulders: lerp(0.98, 1.05, person.jaw) });

    addSuit(bin, body, rest, {
      accent: ACCENTS[Math.round(accent)] ?? ACCENTS[0]!,
      held: false,
      girth,
    });
    addHelmet(bin, rest);
    addFace(bin, person);
    addPack(bin);
    addHands(bin, sitting.grips, rest);
    addBoots(bin, rest, footing);

    const open = { vertexColors: true, side: DoubleSide } as const;
    const settle = 0.08 + 0.36 * dust;
    const cloth = surfaces.createSurface({
      ...open,
      roughness: 0.88,
      dust: settle,
      dustBandMeters: NO_BAND_METERS,
      variation: 0.2,
      variationMeters: 0.5,
    });
    const hard = surfaces.createSurface({
      ...open,
      // Smooth enough that dust slides off. People wipe a helmet before they sit down to look.
      roughness: 0.4,
      metalness: 0.05,
      dust: settle * 0.8,
      dustBandMeters: NO_BAND_METERS,
      variation: 0.2,
      variationMeters: 0.4,
    });
    const fittings = surfaces.createSurface({
      ...open,
      roughness: 0.36,
      metalness: 0.5,
      dust: settle * 0.5,
      dustBandMeters: NO_BAND_METERS,
    });
    const face = surfaces.createSurface({
      ...open,
      roughness: 0.6,
      dust: 0,
      variation: 0,
      room: {
        position: FACE_LAMP.clone().multiplyScalar(stature.helmet).applyMatrix4(bones.head),
        color: COLLAR_LIGHT,
        intensity: lit * lerp(0.22, 1, nightness) * 0.62,
      },
    });
    const figure = new Group();
    figure.add(...bin.skeleton.bones);
    const clothMesh = bin.mesh('cloth', cloth);
    pressOnto(clothMesh, seat);
    const faceMesh = bin.mesh('face', face);
    faceMesh.receiveShadow = false;
    figure.add(
      clothMesh,
      bin.mesh('hard', hard),
      bin.mesh('fittings', fittings),
      faceMesh,
      bin.mesh('glow', surfaces.createGlow(COLLAR_LIGHT, lit * (0.8 + 1.7 * nightness)), false),
      bin.mesh('glass', surfaces.createGlass({ opacity: 0.06, dust: 0.05 + 0.1 * dust }), false),
    );
    const root = new Group();
    root.add(figure);
    if (sitting.stands) {
      if (footing === 'soil' && sitting.flat) root.add(createLip(surfaces.ground, rest, sink));
      const contact = createContact(surfaces);
      contact.follow(rest);
      root.add(contact.group);
    }
    const inHead = (x: number, y: number, z: number): Vector3 =>
      new Vector3(x, y, z).multiplyScalar(stature.helmet).applyMatrix4(bones.head);
    return {
      root,
      lamps:
        lit > 0
          ? [
              {
                position: inHead(0, 0.2, 0.13),
                target: inHead(0, -1.1, 0.95),
                halfAngle: 1.15,
                color: COLLAR_LIGHT,
                intensity: 0.12 * lit,
                sizeMeters: 0.3,
              },
            ]
          : [],
    };
  },
};
