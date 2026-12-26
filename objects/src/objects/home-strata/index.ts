import {
  type BufferGeometry,
  Color,
  DataTexture,
  DoubleSide,
  FrontSide,
  Group,
  LinearFilter,
  type Material,
  Mesh,
  RGBAFormat,
  SRGBColorSpace,
  Vector3,
} from 'three';
import type { Lamp, ObjectDefinition } from '../../contract';
import { HOME_PARAMETERS, type HomeModule, type Point } from '../../homes/description';
import { mirrorDoorway } from '../../homes/doorway';
import { PartBin, smoothstep } from '../../kit/shapes';
import type { SurfaceKit } from '../../kit/surfaces';
import { addBornHouse, describeBorn } from './born';
import { backCourses, coreOf, coursesOf } from './courses';
import {
  type BornForm,
  type Case,
  caseOf,
  colorsOf,
  createForm,
  type LandedForm,
  planFrom,
} from './form';
import { addLandedHouse, describeLanded } from './landed';
import { planMaking } from './making';
import type { Hole } from './openings';
import { joinGlowing, layCourses } from './wall';

const WARM = new Color(1, 0.66, 0.36);
/** Inside, the walls add their own warmth, so the light itself is paler. */
const ROOM_LIGHT = new Color(1, 0.76, 0.52);
const EMPTY_ROOM = new Color(0.085, 0.12, 0.16);

const DOOR_SECONDS = 2.6;
const UNSHADED = new Set(['glass', 'leaf-glass', 'lantern', 'port', 'doorLamp']);

/** What a built house remembers of its seed, for whoever describes it later. */
interface Remembered {
  plan: Case['plan'];
  lamps: { denLamp: Vector3; lockLamp: Vector3 };
}

const isBorn = (form: BornForm | LandedForm): form is BornForm => form.about.isBorn;

/** The house around a court is drawn with its tail to the right, and stands with it to the left. */
const isTurnedOver = ({ isBorn, plan }: Case): boolean => isBorn && plan === 1;

/** The mirror image of a geometry across the plane x = 0, with its faces still turned outward. */
function turnedOver(geometry: BufferGeometry): BufferGeometry {
  for (const name of ['position', 'normal']) {
    const values = geometry.getAttribute(name);
    for (let i = 0; i < values.count; i += 1) values.setX(i, -values.getX(i));
  }
  const index = geometry.getIndex()!;
  for (let i = 0; i < index.count; i += 3) {
    const second = index.getX(i + 1);
    index.setX(i + 1, index.getX(i + 2));
    index.setX(i + 2, second);
  }
  return geometry;
}

export const definition: ObjectDefinition = {
  id: 'home-strata',
  title: 'House in the ground',
  radiusMeters: 7.4,
  heightMeters: 4.6,
  parameters: HOME_PARAMETERS,
  shots: {
    close: { position: [1.75, 2.1, 5.5], target: [0.6, 1.98, 0], fovDegrees: 42 },
    window: { position: [1.6, 1.75, 2.5], target: [0.35, 1.55, -1], fovDegrees: 46 },
    back: { position: [-9.5, 6.4, -14], target: [0, 1.1, -1.5], fovDegrees: 40 },
    court: { position: [2.2, 5.6, 11.5], target: [0.2, 1.3, 0.6], fovDegrees: 42 },
    end: { position: [-17.5, 4.2, 3.5], target: [-6.5, 1.6, -1.4], fovDegrees: 34 },
  },
  build: ({ surfaces, random, nightness }, values) => {
    const plan = planFrom(random);
    const about = caseOf(values, plan);
    const form = createForm(about);
    const isMirrored = isTurnedOver(about);
    const colors = colorsOf(surfaces.world.worldDust.value, about.isIce);
    const parts = new PartBin();
    const wider = (hole: Hole, lip: number): Hole => ({
      ...hole,
      a: hole.a + lip,
      b: hole.b + lip,
    });
    // The rings and frames around the openings cover the cut edge of the wall.
    const holesOf = (lip: number): Hole[] => [
      ...form.mouths.map((hole) => wider(hole, lip)),
      wider(form.door, about.isBorn ? lip : 0),
      ...form.vents,
    ];
    const bond = about.isIce
      ? { joint: 0.016, bevel: 0.034, pitch: 0.14, tone: 1.14 }
      : { joint: 0.009, bevel: 0.022, pitch: 0.12, tone: 0.8 };
    const face = layCourses(form.wall, coursesOf(form, colors), holesOf(0.045), bond);
    const core = layCourses(form.wall, coreOf(form, colors), holesOf(0.015), bond);
    const walls = [face, core];
    if (isBorn(form)) {
      const { back, niche } = form;
      walls.push(layCourses(back, backCourses(form, colors), [wider(niche, 0.045)], bond));
    }
    const built = isBorn(form)
      ? addBornHouse(parts, form, colors, random)
      : addLandedHouse(parts, form, colors, random);

    const root = new Group();
    const add = (
      geometry: BufferGeometry,
      name: string,
      material: Material,
      shadows = true,
      parent = root,
    ): void => {
      const mesh = new Mesh(isMirrored ? turnedOver(geometry) : geometry, material);
      mesh.name = name;
      mesh.castShadow = mesh.receiveShadow = shadows;
      parent.add(mesh);
    };
    // Parts from the kit are sheets in places, so they show both of their sides.
    const base = {
      vertexColors: true,
      color: 0xffffff,
      side: about.isBorn ? FrontSide : DoubleSide,
    } as const;
    const seen = ({ x, y, z }: Vector3): Vector3 => new Vector3(isMirrored ? -x : x, y, z);
    const home = about.isHome ? 1 : 0;
    const inside = (position: Vector3, intensity: number) =>
      surfaces.createSurface({
        ...base,
        color: home ? 0xffffff : EMPTY_ROOM,
        roughness: 0.86,
        dust: 0,
        variation: 0.12,
        room: { position: seen(position), color: ROOM_LIGHT, intensity: home ? intensity : 0.06 },
      });
    if (about.isIce)
      add(
        joinGlowing([...walls, ...form.glowing]),
        'ice',
        iceOf(surfaces, home * (0.15 + 0.5 * nightness)),
      );
    else
      add(
        joinGlowing(walls),
        'strata',
        surfaces.createSurface({
          ...base,
          roughness: 0.96,
          dust: 0.22,
          dustBandMeters: 0.35,
          variation: 0.3,
        }),
      );
    const materials: Record<string, () => Material> = {
      clay: () =>
        surfaces.createSurface({
          ...base,
          roughness: 0.78,
          dust: about.isIce ? 0.05 : 0.22,
          dustBandMeters: 0.3,
        }),
      made: () =>
        surfaces.createSurface({
          ...base,
          roughness: 0.5,
          metalness: 0.08,
          dust: 0.12,
          dustBandMeters: 0.3,
        }),
      hard: () =>
        surfaces.createSurface({
          ...base,
          roughness: 0.62,
          metalness: 0.05,
          dust: 0.35,
          dustBandMeters: 0.4,
        }),
      fittings: () =>
        surfaces.createSurface({ ...base, roughness: 0.38, metalness: 0.55, dust: 0.2 }),
      porch: () =>
        surfaces.createSurface({
          ...base,
          roughness: 0.9,
          dust: 0.12,
          room: {
            position: seen(built.porchLamp),
            color: WARM,
            intensity: (0.05 + 0.42 * nightness) * (home ? 1 : 0.35),
          },
        }),
      room: () => inside(built.lantern, 1.45 - 0.35 * nightness),
      den: () => inside(built.denLamp, 1.35),
      lock: () => inside(built.lockLamp, 1),
      leaf: () =>
        surfaces.createSurface({
          ...base,
          side: DoubleSide,
          roughness: 0.55,
          metalness: 0.05,
          dust: 0.2,
        }),
      lantern: () => surfaces.createGlow(new Color(1, 0.76, 0.48), home ? 1.7 : 0.03),
      port: () => surfaces.createGlow(new Color(1, 0.74, 0.45), home ? 0.75 + nightness : 0.02),
      doorLamp: () =>
        surfaces.createGlow(new Color(1, 0.8, 0.56), (1.2 + nightness * 2.4) * (home ? 1 : 0.4)),
      ground: () => surfaces.ground,
      glass: () =>
        surfaces.createGlass({
          dust: home ? 0.1 : 0.06,
          ...(!home && { tint: 0x2c3c47, opacity: 0.12 }),
        }),
    };
    materials['leaf-glass'] = materials.glass!;
    const made = new Map<string, Material>();
    const materialOf = (name: string): Material => {
      const material = made.get(name) ?? materials[name]?.();
      if (!material) throw new Error(`No material for "${name}"`);
      made.set(name, material);
      return material;
    };
    const addAll = (bin: PartBin, parent: Group, shift?: Vector3): void => {
      for (const name of Object.keys(bin.count())) {
        const material = materialOf(name);
        const { geometry } = bin.mesh(name, material);
        if (shift) geometry.translate(-shift.x, -shift.y, -shift.z);
        add(geometry, name, material, !UNSHADED.has(name), parent);
      }
    };
    addAll(parts, root);
    const { door } = built;
    const leaf = new Group();
    leaf.name = 'door';
    leaf.position.copy(door.hinge);
    if (isMirrored) leaf.position.x *= -1;
    addAll(door.leaf, leaf, door.hinge);
    root.add(leaf);
    const wide = isMirrored ? -door.angle : door.angle;

    const { glass } = form;
    const { out } = form.wall.station(form.door.s);
    const lamps: Lamp[] = [
      {
        position: built.porchLamp.clone(),
        target: built.porchLamp.clone().addScaledVector(out, 0.7).setY(0),
        halfAngle: 1.1,
        color: new Color(1, 0.76, 0.48),
        intensity: home ? 1.1 : 0.4,
        sizeMeters: 0.16,
      },
    ];
    if (home)
      lamps.unshift({
        position: new Vector3(glass.x - 0.1, glass.y + 0.42, glass.z - 1.5),
        target: new Vector3(glass.x, 0.3, glass.z + 3.4),
        halfAngle: 0.8,
        color: WARM,
        intensity: 3.6,
        sizeMeters: 0.12,
      });
    if (isMirrored)
      for (const { position, target } of lamps) {
        position.x *= -1;
        target.x *= -1;
      }
    root.userData = {
      plan,
      lamps: { denLamp: built.denLamp, lockLamp: built.lockLamp },
    } satisfies Remembered;
    return {
      root,
      lamps,
      making: planMaking(form, colors, isMirrored, surfaces),
      motions: {
        door: {
          seconds: DOOR_SECONDS,
          loops: false,
          pose: (t) => {
            leaf.rotation.y = wide * smoothstep(0, DOOR_SECONDS, t);
          },
        },
      },
    };
  },
};

/** Ice lets the lamps behind it through: each corner says in `uv` how much. */
function iceOf(surfaces: SurfaceKit, strength: number): Material {
  const width = 32;
  const data = new Uint8Array(width * 4);
  for (let x = 0; x < width; x += 1) {
    const share = x / (width - 1);
    // Ice swallows red first, so what comes through a long way is blue, and warm only near a lamp.
    const light = new Color(0.12, 0.42, 0.55)
      .lerp(new Color(1, 0.68, 0.4), share ** 0.8)
      .multiplyScalar(share ** 1.2)
      .convertLinearToSRGB();
    data.set([light.r * 255, light.g * 255, light.b * 255, 255].map(Math.round), x * 4);
  }
  const map = new DataTexture(data, width, 1, RGBAFormat);
  map.colorSpace = SRGBColorSpace;
  map.minFilter = map.magFilter = LinearFilter;
  map.needsUpdate = true;
  return surfaces.createSurface({
    vertexColors: true,
    roughness: 0.34,
    dust: 0.08,
    variation: 0.3,
    emissive: new Color(1, 1, 1),
    emissiveMap: map,
    emissiveIntensity: strength,
  });
}

export const describeHome: HomeModule['describeHome'] = (built, values) => {
  const { plan, lamps } = built.root.userData as Remembered;
  const form = createForm(caseOf(values, plan));
  const told = isBorn(form) ? describeBorn(built, form, lamps) : describeLanded(form, lamps);
  if (!isTurnedOver(form.about)) return told;
  const over = ([x, y, z]: Point): Point => [-x, y, z];
  return {
    ...told,
    lamps: told.lamps.map((lamp) => ({ ...lamp, at: over(lamp.at) })),
    windows: told.windows.map((window) => ({
      ...window,
      center: over(window.center),
      heading: -window.heading,
    })),
    stands: told.stands.map((stand) => ({
      ...stand,
      at: over(stand.at),
      heading: -stand.heading,
    })),
    ...(told.door && { door: mirrorDoorway(told.door) }),
  };
};
