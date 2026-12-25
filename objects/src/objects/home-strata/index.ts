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
import { HOME_PARAMETERS, type HomeModule } from '../../homes/description';
import { PartBin } from '../../kit/shapes';
import type { SurfaceKit } from '../../kit/surfaces';
import { addBornHouse, describeBorn } from './born';
import { caseOf, colorsOf, coreOf, coursesOf, createForm } from './form';
import { addLandedHouse, describeLanded } from './landed';
import type { Hole } from './openings';
import { joinGlowing, layCourses } from './wall';

const WARM = new Color(1, 0.66, 0.36);
/** Inside, the walls add their own warmth, so the light itself is paler. */
const ROOM_LIGHT = new Color(1, 0.76, 0.52);
const EMPTY_ROOM = new Color(0.085, 0.12, 0.16);

export const definition: ObjectDefinition = {
  id: 'home-strata',
  title: 'House in the ground',
  radiusMeters: 7.4,
  heightMeters: 4.6,
  parameters: {
    ...HOME_PARAMETERS,
    windows: { label: 'Small windows', min: 1, max: 3, step: 1, initial: 3 },
    length: { label: 'How far the wall runs out', min: 0, max: 1, step: 0.05, initial: 0.7 },
  },
  shots: {
    close: { position: [1.75, 2.1, 5.5], target: [0.6, 1.98, 0], fovDegrees: 42 },
    window: { position: [1.6, 1.75, 2.5], target: [0.35, 1.55, -1], fovDegrees: 46 },
    door: { position: [-0.7, 1.75, 5.4], target: [-2.9, 1.35, 1.1], fovDegrees: 42 },
    back: { position: [-13.5, 6.2, -14], target: [0.4, 1.2, -1.5], fovDegrees: 40 },
    court: { position: [2.2, 5.6, 11.5], target: [0.2, 1.3, 0.6], fovDegrees: 42 },
    seat: { position: [1.4, 1.5, 5.4], target: [4.3, 0.9, 1.4], fovDegrees: 42 },
  },
  build: ({ surfaces, random, nightness }, values) => {
    const about = caseOf(values);
    const form = createForm(about);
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
    const built = about.isBorn
      ? addBornHouse(parts, form, colors, random)
      : addLandedHouse(parts, form, colors, random);

    const root = new Group();
    const add = (
      geometry: BufferGeometry,
      name: string,
      material: Material,
      shadows = true,
    ): void => {
      const mesh = new Mesh(geometry, material);
      mesh.name = name;
      mesh.castShadow = mesh.receiveShadow = shadows;
      root.add(mesh);
    };
    // Parts from the kit are sheets in places, so they show both of their sides.
    const base = {
      vertexColors: true,
      color: 0xffffff,
      side: about.isBorn ? FrontSide : DoubleSide,
    } as const;
    const home = about.isHome ? 1 : 0;
    const inside = (position: Vector3, intensity: number) =>
      surfaces.createSurface({
        ...base,
        color: home ? 0xffffff : EMPTY_ROOM,
        roughness: 0.86,
        dust: 0,
        variation: 0.12,
        room: { position, color: ROOM_LIGHT, intensity: home ? intensity : 0.06 },
      });
    if (about.isIce)
      add(
        joinGlowing([face, core, ...form.glowing]),
        'ice',
        iceOf(surfaces, home * (0.15 + 0.5 * nightness)),
      );
    else
      add(
        joinGlowing([face, core]),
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
      canvas: () => surfaces.createSurface({ ...base, roughness: 0.9, dust: 0.35 }),
      porch: () =>
        surfaces.createSurface({
          ...base,
          roughness: 0.9,
          dust: 0.12,
          room: {
            position: built.porchLamp,
            color: WARM,
            intensity: (0.05 + 0.42 * nightness) * (home ? 1 : 0.35),
          },
        }),
      room: () => inside(built.lantern, 1.45 - 0.35 * nightness),
      den: () => inside(built.denLamp, 0.9),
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
    for (const name of Object.keys(parts.count())) {
      const material = materials[name];
      if (!material) throw new Error(`No material for "${name}"`);
      add(
        parts.mesh(name, material()).geometry,
        name,
        material(),
        !['glass', 'lantern', 'port', 'doorLamp'].includes(name),
      );
    }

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
    return { root, lamps };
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
  const form = createForm(caseOf(values));
  return form.about.isBorn ? describeBorn(built, form) : describeLanded(built, form);
};
