import { DoubleSide, Group, MeshStandardMaterial } from 'three';
import type { ColonyObject, Footing, ObjectDefinition, ParameterValues } from '../../contract';
import type { HomeDescription } from '../../homes/description';
import { Site as Tools } from '../../kit/making-site';
import { PartBin } from '../../kit/shapes';
import { contactMesh } from '../../kit/soft-parts';
import type { SurfaceKit } from '../../kit/surfaces';
import { HouseForm } from '../house/form';
import { buildAfloat } from './afloat';
import { buildBuried } from './buried';
import { buildRoofed } from './roofed';
import { addTools, grownMaking } from './making';
import { DOORWAY, createSite, shiftOf, WORLD } from './site';

/** Every group of parts, and how its surface takes the light. */
function materialsOf(surfaces: SurfaceKit) {
  const base = { vertexColors: true, color: 0xffffff, side: DoubleSide } as const;
  const solid = (roughness: number, more: object = {}): MeshStandardMaterial =>
    surfaces.createSurface({ ...base, roughness, dust: 0.3, dustBandMeters: 0.4, ...more });
  return {
    earth: solid(0.95, { dust: 0.18, variation: 0.35, variationMeters: 0.7 }),
    ice: solid(0.34, { dust: 0.12, variation: 0.3, variationMeters: 0.8 }),
    cloth: solid(0.88, { variation: 0.18 }),
    hard: solid(0.68),
    fittings: solid(0.38, { metalness: 0.55, dust: 0.25 }),
    film: surfaces.createGlass({ tint: 0xf1efe6, opacity: 0.5, roughness: 0.35, dust: 0.3 }),
  };
}

/**
 * What people have added over the years to the house that came in the hold. It stands at the same
 * origin as the house, and `bays`, `windows`, and the footing have to be those of the house.
 */
export const definition: ObjectDefinition = {
  id: 'grown-crate',
  title: 'What was added to the first house',
  radiusMeters: 7.4,
  heightMeters: 6,
  shots: {
    close: { position: [-0.2, 1.85, 6.4], target: [-1.4, 1.75, 1.6], fovDegrees: 52 },
    // Where the journey from space ends, for the first house.
    eye: { position: [-0.52, 1.86, 5.87], target: [-1.4, 1.71, 2.17], fovDegrees: 42 },
    left: { position: [-10.5, 2.4, 6.5], target: [-3.2, 2, 0], fovDegrees: 44 },
    porch: { position: [2.0, 1.9, 8.6], target: [3.6, 1.4, 2], fovDegrees: 44 },
    roof: { position: [-2, 8.5, 10], target: [-1, 2.2, 0], fovDegrees: 46 },
    end: { position: [-13, 2.6, 0.8], target: [-5, 2.2, -0.6], fovDegrees: 44 },
  },
  parameters: {
    bays: { label: 'Bays of the house', min: 4, max: 7, step: 1, initial: 6 },
    windows: { label: 'Front windows of the house', min: 1, max: 2, step: 1, initial: 1 },
    stage: { label: 'After: 8 years, 35 years', min: 1, max: 2, step: 1, initial: 2 },
    world: {
      label: 'World: thin on soil, thin on ice, windy, floating',
      min: 0,
      max: 3,
      step: 1,
      initial: 0,
    },
  },
  build: ({ surfaces, random, footing }, values): ColonyObject => {
    const { bays = 6, windows = 1, stage = 2, world = 0 } = values;
    const parts = new PartBin();
    const site = createSite(parts, { bays, windows, footing, stage }, random);
    if (world === WORLD.thinSoil) buildBuried(site, 'rammed');
    else if (world === WORLD.thinIce) buildBuried(site, 'ice');
    else if (world === WORLD.windy) buildRoofed(site);
    else buildAfloat(site);

    const root = new Group();
    root.position.x = shiftOf(site.form, footing);
    const filled = Object.keys(parts.count());
    for (const [name, material] of Object.entries(materialsOf(surfaces)))
      if (filled.includes(name)) root.add(parts.mesh(name, material, name !== 'film'));
    if (filled.includes('ground')) root.add(parts.mesh('ground', surfaces.ground));
    if (filled.includes('contact')) root.add(contactMesh(parts));
    const tools = new Tools();
    addTools(tools, site, world);
    const { temporary, steps } = tools.finish(surfaces);
    return { root, making: grownMaking(site, world, temporary, steps) };
  },
};

/**
 * What the picture has to know. An addition brings no lamps and no rooms: those of the house below
 * it stay as they are, and so does its large window, which nothing here covers.
 */
export function describeGrown(
  _built: ColonyObject,
  { bays = 6, windows = 1 }: ParameterValues,
  footing: Footing,
): HomeDescription {
  const form = new HouseForm({ bays, windows, footing });
  const shift = shiftOf(form, footing);
  return {
    lamps: [],
    windows: [],
    stands: [],
    rooms: {},
    shining: {},
    door: [(DOORWAY.left + DOORWAY.right) / 2 + shift, 0, DOORWAY.far],
  };
}
