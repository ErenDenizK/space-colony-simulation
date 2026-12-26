import { Color, DoubleSide, Group, Mesh, type MeshStandardMaterial, Vector3 } from 'three';
import type { ColonyObject, Lamp, Motion, ObjectDefinition, ParameterValues } from '../../contract';
import { GROWN, type Stature, STATURES } from '../../body/stature.ts';
import type { BodySelf, BodyWorld } from '../../body/traits.ts';
import { type Tread, treadOf, waitOf } from '../../body/walk.ts';
import { lerp } from '../../kit/shapes';
import { createBody } from './body';
import { addBoots } from './boots';
import { addFace, asChild, createPerson } from './face';
import { fitTo } from './fit';
import { createContact, createLip } from './footing';
import { addHands } from './hands';
import { addHelmet, FACE_LAMP, visorGleam } from './helmet';
import { addPack, addSeat } from './pack';
import { createStance, POSES, ROUND_SECONDS, SEAT_METERS, sunk } from './poses';
import { type Pose, solvePose } from './rig';
import { SkinBin } from './skin-bin';
import { ACCENTS, addSuit } from './suit';
import { addDriver, addTether } from './tool';

const COLLAR_LIGHT = new Color(1, 0.86, 0.7);
const HELMET_SCALE = new Vector3();

/** A person who can be put into any pose, such as the moments of a `Journey`. */
export interface Figure extends ColonyObject {
  show: (pose: Pose) => void;
  /** The pose whose bones do not bend the figure at all, for `bonesFrom`. */
  sculptedIn: Pose;
  stature: Stature;
}

/** What the walk follows from: the world, and who walks. */
function bodyFrom(values: ParameterValues): [BodySelf, BodyWorld] {
  const { gravity = 3.7, air = 0.015, wind = 7, windFrom = 90, storm = 0 } = values;
  const { key = 3, age = 34, years = 8, born = 0, tired = 0.1, suit = 40 } = values;
  return [
    {
      key: Math.round(key),
      female: Math.round(key) % 2 === 0,
      ageYears: age,
      bornHere: born > 0.5,
      yearsHere: years,
      health: 1,
      morale: 0.7,
      tired,
      suitKilograms: suit,
    },
    {
      gravity,
      airDensity: air,
      windSpeed: wind,
      windHeading: ((windFrom + 180) * Math.PI) / 180,
      storm,
      footing: 'soil',
    },
  ];
}

/**
 * A person dressed the way the house is built: soft cloth between straps, hard rings where parts
 * join, and one colored sash that carries the crate from the shoulder to the opposite hip.
 */
export const definition = {
  id: 'person',
  title: 'Person',
  radiusMeters: 0.75,
  heightMeters: 1.75,
  parameters: {
    pose: { label: 'Pose: stand, walk, work, sit', min: 0, max: 3, step: 1, initial: 0 },
    accent: { label: 'Sash color', min: 0, max: ACCENTS.length - 1, step: 1, initial: 0 },
    wear: { label: 'Wear', min: 0, max: 1, step: 0.1, initial: 0.5 },
    dust: { label: 'Dust', min: 0, max: 1, step: 0.1, initial: 0.5 },
    seat: { label: 'Bring a crate to sit on', min: 0, max: 1, step: 1, initial: 1 },
    lit: { label: 'Collar light', min: 0, max: 1, step: 0.1, initial: 1 },
    gravity: { label: 'Walk: gravity, m/s²', min: 1, max: 20, step: 0.1, initial: 3.7 },
    air: { label: 'Walk: air, kg/m³', min: 0, max: 5, step: 0.005, initial: 0.015 },
    wind: { label: 'Walk: wind, m/s', min: 0, max: 30, step: 0.5, initial: 7 },
    windFrom: { label: 'Walk: wind from, degrees', min: 0, max: 360, step: 15, initial: 90 },
    storm: { label: 'Walk: force of a storm', min: 0, max: 1, step: 0.05, initial: 0 },
    age: { label: 'Walk: age in years', min: 4, max: 95, step: 1, initial: 34 },
    years: { label: 'Walk: years here', min: 0, max: 40, step: 0.1, initial: 8 },
    born: { label: 'Walk: born here', min: 0, max: 1, step: 1, initial: 0 },
    tired: { label: 'Walk: tiredness', min: 0, max: 1, step: 0.05, initial: 0.1 },
    suit: { label: 'Walk: suit and pack, kg', min: 0, max: 90, step: 1, initial: 40 },
    key: { label: 'Walk: who', min: 0, max: 99, step: 1, initial: 3 },
    build: {
      label: 'Build: grown, about five, about ten',
      min: 0,
      max: STATURES.length - 1,
      step: 1,
      initial: 0,
    },
  },
  shots: {
    whole: { position: [1.35, 1.35, 2.75], target: [0.02, 0.87, 0], fovDegrees: 40 },
    close: { position: [0.55, 1.5, 1.45], target: [0.0, 1.36, 0], fovDegrees: 32 },
    face: { position: [0.24, 1.58, 0.82], target: [-0.01, 1.565, 0.03], fovDegrees: 28 },
    boots: { position: [0.6, 0.5, 1.05], target: [0.02, 0.13, 0.05], fovDegrees: 32 },
    hands: { position: [0.42, 1.36, 0.95], target: [0.08, 1.23, 0.1], fovDegrees: 26 },
    tool: { position: [0.28, 1.42, 1.15], target: [-0.1, 1.17, 0.3], fovDegrees: 28 },
    profile: { position: [-1.5, 1.5, 0.25], target: [0, 1.45, 0], fovDegrees: 30 },
    rest: { position: [-0.75, 0.95, 0.7], target: [-0.28, 0.79, 0.04], fovDegrees: 28 },
    pack: { position: [0.7, 1.55, -1.35], target: [0, 1.22, -0.1], fovDegrees: 34 },
  },
  build: ({ surfaces, random, nightness, footing }, values): Figure => {
    const { pose = 0, accent = 0, wear = 0.5, dust = 0.5, seat = 1, lit = 1 } = values;
    const name = POSES[Math.round(pose)] ?? 'stand';
    const stature = STATURES[Math.round(values.build ?? 0)] ?? GROWN;
    const { young } = stature;
    const grown = createPerson(random);
    const person = young > 0 ? asChild(grown, young) : grown;
    const girth = lerp(0.95, 1.06, random());
    const sink = footing === 'soil' ? 0.014 : footing === 'ice' ? 0.004 : 0;
    const [self, world] = bodyFrom(values);
    const walk = treadOf(self, world);
    const stance = createStance(name, sink, random, walk.at);
    const rest = solvePose(stance.sculptAt);
    const bones = solvePose(stance.sculptAt, stature);
    const bin = new SkinBin(
      rest,
      wear,
      stature === GROWN ? undefined : fitTo(stature, rest, bones),
    );
    const body = createBody(rest, { girth, shoulders: lerp(0.98, 1.05, person.jaw) });

    addSuit(bin, body, rest, {
      accent: ACCENTS[Math.round(accent)] ?? ACCENTS[0]!,
      held: stance.grips.L === 'strap',
      girth,
    });
    addHelmet(bin, rest);
    addFace(bin, person);
    addPack(bin, ACCENTS[Math.round(accent)] ?? ACCENTS[0]!);
    addHands(bin, stance.grips, rest);
    addBoots(bin, rest, footing);
    if (footing === 'deck') addTether(bin, body.suit, rest);
    if (name === 'work') addDriver(bin);
    if (name === 'sit' && seat > 0.5) addSeat(bin, SEAT_METERS);

    const open = { vertexColors: true, side: DoubleSide } as const;
    const settle = 0.08 + 0.36 * dust;
    const cloth = surfaces.createSurface({
      ...open,
      roughness: 0.88,
      dust: settle,
      dustBandMeters: 0.2 + 0.25 * dust,
      variation: 0.2,
      variationMeters: 0.5,
    });
    const hard = surfaces.createSurface({
      ...open,
      roughness: 0.55,
      metalness: 0.05,
      dust: settle * 0.8,
      dustBandMeters: 0.12,
      variation: 0.2,
      variationMeters: 0.4,
    });
    const fittings = surfaces.createSurface({
      ...open,
      roughness: 0.36,
      metalness: 0.5,
      dust: settle * 0.5,
      dustBandMeters: 0.12,
    });
    const inHelmet = (p: Vector3): Vector3 => p.clone().multiplyScalar(stature.helmet);
    const light = lit * lerp(0.22, 1, nightness);
    const face = surfaces.createSurface({
      ...open,
      roughness: 0.6,
      dust: 0,
      variation: 0,
      room: {
        position: inHelmet(FACE_LAMP).applyMatrix4(bones.head),
        color: COLLAR_LIGHT,
        intensity: light * 0.62,
      },
    });
    const glow = surfaces.createGlow(COLLAR_LIGHT, lit * (0.8 + 1.7 * nightness));

    const root = new Group();
    root.add(...bin.skeleton.bones);
    const visor = bin.mesh(
      'glass',
      surfaces.createGlass({ opacity: 0.06, dust: 0.05 + 0.1 * dust }),
      false,
    );
    const faceMesh = bin.mesh('face', face);
    // The hood is thinner than the shadow map can tell apart, so its shade would come in patches.
    faceMesh.receiveShadow = false;
    root.add(
      bin.mesh('cloth', cloth),
      bin.mesh('hard', hard),
      bin.mesh('fittings', fittings),
      faceMesh,
      bin.mesh('glow', glow, false),
      visor,
    );
    const shine = surfaces.createGlow(new Color(1, 0.97, 0.92), lerp(1.1, 0.35, nightness));
    shine.vertexColors = true;
    shine.side = DoubleSide;
    shine.transparent = true;
    shine.depthWrite = false;
    shine.opacity = 0.34;
    const gleam = new Mesh(visorGleam(), shine);
    gleam.name = 'gleam';
    gleam.renderOrder = 2;
    gleam.matrixAutoUpdate = false;
    gleam.frustumCulled = false;
    root.add(gleam);
    if (footing === 'soil' && name !== 'walk')
      root.add(createLip(surfaces.ground, bones, sink, stature));
    const contact = createContact(surfaces, stature);
    root.add(contact.group);

    const lamp: Lamp = {
      position: new Vector3(),
      target: new Vector3(),
      halfAngle: 1.15,
      color: COLLAR_LIGHT,
      intensity: 0.12 * lit,
      sizeMeters: 0.3,
    };
    const roomLamp = (face as MeshStandardMaterial).userData.surface.roomLamp as { value: Vector3 };
    const put = (pose: Pose): void => {
      const frames = solvePose(pose, stature);
      bin.pose(frames);
      contact.follow(frames);
      gleam.matrix.copy(frames.head).scale(HELMET_SCALE.setScalar(stature.helmet));
      gleam.matrixWorldNeedsUpdate = true;
      // The light is worn, so it moves with the head.
      roomLamp.value.copy(inHelmet(FACE_LAMP)).applyMatrix4(frames.head);
      // High behind the pane: lower down it would only graze the chest and burn out the hands.
      lamp.position.set(0, 0.2, 0.13).multiplyScalar(stature.helmet).applyMatrix4(frames.head);
      lamp.target.set(0, -1.1, 0.95).applyMatrix4(frames.head);
    };
    const update = (time: number): void => put(stance.at(time));
    update(0);

    const looping = ({ seconds, meters, at, scale }: Tread): Motion => ({
      seconds,
      loops: true,
      // The figure keeps the size that it was sculpted in. Whoever plays it scales it, and the way too.
      ...(meters > 0 && { meters: (meters / scale) * stature.joints }),
      pose: (time) => put(sunk(at(time), sink)),
    });
    // Hands are sculpted around what they hold, so a figure has the movements that suit its hands.
    const motions: Record<string, Motion> =
      name === 'walk'
        ? {
            walk: looping(walk),
            stand: looping(waitOf(self, world)),
            rest: looping(waitOf(self, world, true)),
          }
        : { [name]: { seconds: ROUND_SECONDS, loops: true, pose: update } };
    return {
      root,
      lamps: lit > 0 ? [lamp] : [],
      update,
      show: (pose) => put(sunk(pose, sink)),
      sculptedIn: stance.sculptAt,
      stature,
      motions,
    };
  },
} satisfies ObjectDefinition;
