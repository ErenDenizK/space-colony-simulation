/// <reference path="../../../src/objects.d.ts" />

/** The page of `people.ts`: figures in a row, on bare ground, in plain light. */

import {
  Color,
  DirectionalLight,
  DoubleSide,
  Group,
  HemisphereLight,
  Mesh,
  MeshPhysicalMaterial,
  MeshStandardMaterial,
  PCFSoftShadowMap,
  PerspectiveCamera,
  PlaneGeometry,
  Scene,
  Vector3,
  WebGLRenderer,
  type Material,
} from 'three';
import type { Pose } from '../../../objects/src/body/skeleton.ts';
import { lot } from '../../../objects/src/body/skeleton.ts';
import { treadOf, waitOf } from '../../../objects/src/body/walk.ts';
import type { BuildContext, ObjectDefinition } from '../../../objects/src/contract';
import { withBearing, type Manner } from '../../../src/view/bearing.ts';
import { freeHands, withHands } from '../../../src/view/holding.ts';
import { DYES } from '../../../src/view/objects/people.ts';
import type { Wish } from '../wish.ts';

interface Shown {
  show: (pose: Pose) => void;
  root: Group;
  stature: { meters: number; joints: number };
}
interface Somebody {
  age: 0 | 1 | 2 | 3;
  years: number;
  manner: Manner;
  x: number;
  heading: number;
  key: number;
  /** x of a hand that they hold. */
  hand?: number;
}

const ROW: readonly Somebody[] = [
  { age: 0, years: 30, manner: 'listens', x: -3.3, heading: 0.5, key: 3 },
  { age: 0, years: 30, manner: 'walks', x: -2.35, heading: 1.3, key: 8 },
  { age: 0, years: 30, manner: 'talks', x: -1.4, heading: Math.PI - 0.5, key: 12 },
  { age: 0, years: 34, manner: 'waits', x: -0.42, heading: 0, key: 21, hand: 0 },
  { age: 0, years: 36, manner: 'waits', x: 0.42, heading: 0, key: 22, hand: 0 },
  { age: 3, years: 78, manner: 'waits', x: 1.45, heading: -0.35, key: 31 },
  { age: 2, years: 10, manner: 'waits', x: 2.35, heading: 0.2, key: 40 },
  { age: 1, years: 5, manner: 'walks', x: 3.2, heading: -0.4, key: 41 },
];

const dye = (part: number, choice: number): Color => {
  const list = DYES[part]!;
  return new Color().setRGB(...list[choice % list.length]!);
};
const HOUSEHOLD = new Color(0.075, 0.15, 0.46);

/** Gives each group of parts a plain material in the color that the picture would give it. */
function dress(root: Group, key: number, night: boolean): void {
  const tints: Record<string, Color> = {
    ...{ skin: dye(0, key % 8), hair: key === 31 ? dye(1, 7) : dye(1, key % 3), own: dye(2, key).multiplyScalar(1.4) },
    ...{ cloth: HOUSEHOLD, face: new Color(1, 1, 1) },
  };
  root.traverse((one) => {
    if (!(one instanceof Mesh)) return;
    const old = one.material as Material;
    if (one.name === 'contact') one.visible = false;
    one.castShadow = one.receiveShadow = true;
    if (one.name === 'glass' || one.name === 'gleam') {
      one.castShadow = false;
      one.material = new MeshPhysicalMaterial({
        ...{ transparent: true, opacity: 0.16, roughness: 0.05, depthWrite: false },
      });
    } else if (one.name === 'glow') {
      const shine = new Color(1, 0.86, 0.7);
      one.material = new MeshStandardMaterial({
        emissive: shine,
        emissiveIntensity: night ? 2 : 0.4,
      });
    } else {
      const isInside = ['skin', 'hair', 'inside'].includes(one.name);
      const color = tints[one.name] ?? new Color(1, 1, 1);
      one.material = new MeshStandardMaterial({
        ...{ vertexColors: true, side: DoubleSide, roughness: 0.85, color },
        ...(night && isInside && { emissive: color, emissiveIntensity: 0.5 }),
      });
    }
    old.dispose();
  });
}

const plain = (): MeshStandardMaterial => {
  const material = new MeshStandardMaterial();
  material.userData.surface = { roomLamp: { value: new Vector3() } };
  return material;
};
const surfaces = {
  createSurface: plain,
  createGlass: plain,
  createGlow: plain,
  ground: plain(),
} as unknown as BuildContext['surfaces'];

/** Puts the row there. Returns how to draw it. */
export async function open(
  load: () => Promise<{ definition: ObjectDefinition }>,
): Promise<(wish: Wish) => void> {
  const { definition } = await load();
  const renderer = new WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
  renderer.setSize(innerWidth, innerHeight);
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = PCFSoftShadowMap;
  document.body.append(renderer.domElement);
  const scene = new Scene();
  const ground = new Mesh(new PlaneGeometry(60, 60), new MeshStandardMaterial({ color: 0xb08a66 }));
  ground.rotation.x = -Math.PI / 2;
  ground.receiveShadow = true;
  scene.add(ground);
  const sky = new HemisphereLight(0xbfd4ff, 0x9a7755, 1.1);
  const sun = new DirectionalLight(0xfff0dd, 3.2);
  sun.position.set(-4, 5, 6);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  Object.assign(sun.shadow.camera, { left: -5, right: 5, top: 4, bottom: -4 });
  scene.add(sky, sun);
  const everybody: Group[] = [];
  for (const { age, years, manner, x, heading, key, hand } of ROW) {
    let seed = 1;
    const random = (): number => lot(key, (seed += 1));
    const context: BuildContext = { surfaces, random, nightness: 0, footing: 'soil' };
    const built = (await definition.build(context, {
      ...{ age, pose: 1, build: age === 3 ? 0 : age },
    })) as unknown as Shown;
    const self = {
      ...{ key, female: key % 2 === 0, ageYears: years, bornHere: false, yearsHere: 5 },
      ...{ health: 1, morale: 0.7, tired: 0.1, suitKilograms: age === 0 || age === 3 ? 40 : 10 },
    };
    const world = {
      ...{ gravity: 3.7, airDensity: 0, windSpeed: 0, windHeading: 0, storm: 0 },
      footing: 'soil' as const,
    };
    const walks = manner === 'walks';
    const pose = (walks ? treadOf(self, world) : waitOf(self, world)).at(0.3);
    const bent = years > 60 ? 0.9 : 0;
    const shown = withBearing(pose, {
      ...{ manner, still: walks ? 0 : 1, bent, lot: lot(key, 91), seconds: 4 },
      looks: hand === undefined ? [0, 0] : [Math.sign(hand - x) * 0.5, 0],
    });
    const standing = { x, y: 0, z: 0, heading, scale: built.stature.joints };
    const grips = { L: null, R: null, [(hand ?? 0) > x ? 'L' : 'R']: [hand ?? 0, 0.82, 0] };
    built.show(
      hand === undefined
        ? shown
        : withHands(freeHands(-Infinity), { grips, stoop: 0, isBeside: true }, shown, standing, 4),
    );
    built.root.position.x = x;
    built.root.rotation.y = heading;
    dress(built.root, key, false);
    scene.add(built.root);
    everybody.push(built.root);
  }
  return ({ distance, night, x, y, fov }) => {
    scene.background = new Color(night ? 0x0b0d14 : 0xc9a98c);
    sky.intensity = night ? 0.12 : 1.1;
    sun.intensity = night ? 0.5 : 3.2;
    everybody.forEach((root) => {
      root.traverse((one) => {
        if (!(one instanceof Mesh)) return;
        const material = one.material as MeshStandardMaterial;
        if (one.name === 'glow') material.emissiveIntensity = night ? 2 : 0.4;
        if (['skin', 'hair', 'inside'].includes(one.name)) {
          material.emissive.copy(material.color);
          material.emissiveIntensity = night ? 0.5 : 0;
        }
      });
    });
    const camera = new PerspectiveCamera(fov, innerWidth / innerHeight, 0.1, 200);
    camera.position.set(x, 1.5, distance);
    camera.lookAt(x, y, 0);
    renderer.render(scene, camera);
  };
}
