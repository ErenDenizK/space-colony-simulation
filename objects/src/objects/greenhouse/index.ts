import { Color, DoubleSide, Group, type Material, Vector3 } from 'three';
import type { Lamp, ObjectDefinition } from '../../contract';
import type { SurfaceOptions } from '../../kit/surfaces';
import { inStage, PartBin, stage } from '../../kit/shapes';
import { contactMesh } from '../../kit/soft-parts';
import { addBeds } from './beds';
import { Blanket } from './blanket';
import { addCrate, doorLamp } from './crate';
import { hangDoors } from './door';
import { addFlanks, createFilmMaterial, FilmBin, type FilmLook } from './film';
import { Hull } from './form';
import { addFrame } from './frame';
import { addGround } from './ground';
import { addPassing, addTools, CARRIER, greenhouseMaking } from './making';
import { Site } from '../../kit/making-site';
import { LAMP_LINE } from './lamp-line';
import { LitCloth } from './lit-cloth';
import { withoutLamps, withoutSpecks, withShadeBelow } from './shading';

/** White with a little warmth: light in which one can judge a leaf, not the purple of a laboratory. */
const GROW_LIGHT = new Color(1, 0.86, 0.62);
/** What film and mist scatter is a little warmer than the lamps themselves. */
const FILM_LIGHT = new Color(1, 0.78, 0.5);
const PORCH_LIGHT = new Color(1, 0.76, 0.48);

/**
 * The house's way of building with a clear skin: a long cushion of film between straps, hung from
 * one level spine, and a quilt that is rolled down over it from the far end, aslant.
 */
export const definition: ObjectDefinition = {
  id: 'greenhouse',
  title: 'Greenhouse',
  radiusMeters: 6.2,
  heightMeters: 3.6,
  parameters: {
    length: { label: 'Bays', min: 4, max: 10, step: 1, initial: 7 },
    blanket: { label: 'Night blanket', min: 0, max: 1, step: 0.05, initial: 0.5 },
    growth: { label: 'Growth', min: 0, max: 1, step: 0.05, initial: 0.9 },
    wear: { label: 'Wear', min: 0, max: 1, step: 0.05, initial: 0.35 },
    dust: { label: 'Dust', min: 0, max: 1, step: 0.05, initial: 0.35 },
    lit: { label: 'Grow lights', min: 0, max: 1, step: 0.05, initial: 1 },
  },
  shots: {
    close: { position: [1.6, 1.55, 4.5], target: [0.4, 1.25, 1.4], fovDegrees: 42 },
    door: { position: [10.0, 1.75, 2.5], target: [5.1, 1.4, 0.3], fovDegrees: 42 },
    bed: { position: [0.2, 1.7, 3.5], target: [-0.5, 1.2, -0.4], fovDegrees: 52 },
    ground: { position: [-1.4, 0.8, 5.0], target: [-2.7, 0.45, 2.4], fovDegrees: 40 },
    neck: { position: [3.6, 2.6, 5.2], target: [2.2, 2.0, 1.3], fovDegrees: 40 },
  },
  build: ({ surfaces, random, nightness, footing }, values) => {
    const seed = random() * 10;
    const hull = new Hull(Math.round(values.length ?? 7), seed);
    const lit = values.lit ?? 1;
    const dust = values.dust ?? 0.35;
    const parts = new PartBin();
    const film = new FilmBin();
    const cloth = new LitCloth();
    addFrame(parts, film, cloth, hull, footing);
    addFlanks(film, hull);
    stage('blanket', () =>
      new Blanket(hull, values.blanket ?? 0.5, values.wear ?? 0.35).add(parts, cloth),
    );
    addCrate(parts, hull, footing);
    addBeds(parts, hull, { random, growth: values.growth ?? 0.9 });
    stage('ground', () => addGround(parts, hull, footing, random));
    addPassing(parts, hull);
    const tools = new Site();
    addTools(tools, hull, footing !== 'deck');
    const { temporary, steps } = tools.finish(surfaces);

    const paint = (options: SurfaceOptions) => withoutSpecks(surfaces.createSurface(options));
    const base = { vertexColors: true, color: 0xffffff, side: DoubleSide } as const;
    const bodyMiddle = (hull.start + hull.end) / 2;
    const halfLengthMeters = (hull.start - hull.end) / 2 - 0.5;
    const row = {
      position: new Vector3(bodyMiddle, LAMP_LINE.y - 0.05, LAMP_LINE.z),
      color: GROW_LIGHT,
      halfLengthMeters,
    };
    const look: FilmLook = {
      dust: 0.06 + dust * 0.35,
      glow: FILM_LIGHT.clone().multiplyScalar(0.85 * nightness * lit),
      isNight: nightness > 0.3,
      lit,
      mist: 1,
      seed,
    };
    const canvas = paint({
      ...base,
      roughness: 0.86,
      dust: dust * 0.85,
      dustBandMeters: 0.45,
      variation: 0.18,
      // Quilt and bags let a little of the light through.
      room: { ...row, intensity: 0.26 * nightness * lit },
    });
    // Straps, ribs, and hub are seen against the glow, so they stay dark.
    const webbing = withoutLamps(
      paint({ ...base, roughness: 0.86, dust: dust * 0.85, dustBandMeters: 0.45 }),
    );
    const shadowless = parts.mesh('shadowless', canvas);
    shadowless.castShadow = false;
    const contact = contactMesh(parts);
    // The offset grows with the slope. A film seen edge-on would jump through doors and leaves and
    // leave black specks there, so only the constant part stays.
    (contact.material as Material).polygonOffsetFactor = 0;
    const hard = paint({
      ...base,
      roughness: 0.62,
      metalness: 0.05,
      dust,
      dustBandMeters: 0.4,
      variation: 0.25,
    });
    const root = new Group();
    root.add(
      parts.mesh('canvas', canvas),
      shadowless,
      parts.mesh('webbing', webbing),
      parts.mesh('hard', hard),
      parts.mesh(
        'porch',
        paint({
          ...base,
          roughness: 0.62,
          dust,
          dustBandMeters: 0.4,
          room: {
            position: doorLamp(hull).add(new Vector3(-0.1, -0.2, 0)),
            color: PORCH_LIGHT,
            intensity: 0.28 * nightness,
          },
        }),
      ),
      parts.mesh(
        'fittings',
        paint({ ...base, roughness: 0.38, metalness: 0.55, dust: dust * 0.7 }),
      ),
      parts.mesh(
        'room',
        withShadeBelow(
          withoutLamps(
            paint({
              ...base,
              roughness: 0.78,
              dust: 0,
              room: { ...row, intensity: lit * (0.3 + 0.75 * nightness) },
            }),
          ),
          [0.2, 1 - 0.45 * nightness],
          [2.2, 1 + 0.5 * nightness],
        ),
      ),
      parts.mesh(
        'plants',
        withShadeBelow(
          withoutLamps(
            paint({
              ...base,
              roughness: 0.55,
              dust: 0,
              variation: 0.1,
              room: { ...row, intensity: lit * (0.5 + 1.15 * nightness) },
            }),
          ),
          [0.4, 1 - 0.42 * nightness],
          [2.2, 1 + 0.6 * nightness],
        ),
      ),
      parts.mesh(
        'glow',
        surfaces.createGlow(new Color(1, 0.88, 0.68), lit * (1.4 + nightness * 3)),
        false,
      ),
      // It carries the name of the lamps, because it shines when they do.
      cloth.mesh('glow', surfaces, { dust: dust * 0.6, strength: lit * 2.8 * nightness }),
      contact,
      film.mesh('inner', createFilmMaterial(surfaces, 'inner', look)),
      film.mesh('outer', createFilmMaterial(surfaces, 'outer', look)),
    );
    if (footing !== 'deck') root.add(parts.mesh('ground', surfaces.ground));

    const motions = inStage('porch', () =>
      hangDoors(root, parts, hull, { surfaces, nightness, lit }),
    );
    return {
      root,
      lamps: createLamps(hull, lit),
      motions,
      making: greenhouseMaking(hull, [parts.mesh(CARRIER, hard), ...temporary], steps),
    };
  },
};

function createLamps(hull: Hull, lit: number): Lamp[] {
  const span = hull.start - hull.end;
  const light = (share: number, side: 1 | -1): Lamp => {
    const x = hull.start - span * share;
    // Each lamp stands over the walkway, low enough that the crops between it and the film draw
    // their single leaves on the ground outside.
    const position = side === 1 ? new Vector3(x, 1.52, 0.1) : new Vector3(x, 2.05, 0.3);
    return {
      position,
      target: new Vector3(x, 0, side === 1 ? 3.1 : -3.7),
      halfAngle: side === 1 ? 0.66 : 0.8,
      color: GROW_LIGHT,
      // The air before the film shines with them, so more would veil the beds.
      intensity: (side === 1 ? 4 : 3.4) * lit,
      sizeMeters: 0.018,
    };
  };
  return [
    light(0.14, 1),
    light(0.5, 1),
    light(0.86, 1),
    light(0.3, -1),
    light(0.75, -1),
    {
      position: doorLamp(hull),
      target: new Vector3(hull.crateFront - 0.3, 0.3, 0.25),
      halfAngle: 1.2,
      color: PORCH_LIGHT,
      intensity: 1.4,
      sizeMeters: 0.2,
    },
  ].filter(({ intensity }) => intensity > 0);
}
