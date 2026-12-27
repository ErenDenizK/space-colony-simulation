import { readFile } from 'node:fs/promises';
import { describe, expect, it } from 'vitest';
import { grownOn } from '../../objects/src/homes/grown.ts';
import { runColony } from '../../src/core/colony/engine.ts';
import { DAYS_PER_YEAR } from '../../src/core/colony/types.ts';
import { createExperiment } from '../../src/core/experiment.ts';
import { derivePlanet } from '../../src/core/planet/physics.ts';
import { findPreset } from '../../src/core/planet/presets.ts';
import { AgeRecord } from '../../src/view/ages.ts';
import { BESIDE_VARIANTS, rackVariant, STAY, WORK } from '../../src/view/objects/beside.ts';
import { objectModel } from '../../src/view/objects/catalog.ts';
import { HOUSES } from '../../src/view/objects/homes.ts';
import { allArrived, setReader } from '../../src/view/objects/library.ts';
import { atOnce, Reading, type Grounds } from '../../src/view/reading.ts';
import { doorstepOf } from '../../src/view/doors.ts';
import { thingsBeside } from '../../src/view/beside.ts';
import type { Placement } from '../../src/view/settlement.ts';
import { buildWorld, terrainOf } from '../../src/view/world.ts';
import { makeObjects } from '../../tools/objects/make.ts';

const planet = findPreset('mars');
const { state } = runColony(createExperiment(planet, 3, {}, 60));
const world = buildWorld(planet, 120);
const place = {
  ...{ planet, facts: derivePlanet(planet.parameters), world, terrain: terrainOf(world) },
};
const flat: Grounds = { lift: () => 0, floor: () => 0 };
const { plan, names } = atOnce(Reading.of(place, state, false, flat));
const { placements, paths } = plan;
const things = placements.filter(({ kind }) => kind === 'beside');
const homes = placements.filter(
  ({ kind, variant }) => kind === 'house' && HOUSES[variant]!.includes('home-coil'),
);

describe('what stands beside a home', () => {
  it('fits on the ground that is kept for it', () => {
    for (let variant = 0; variant < BESIDE_VARIANTS; variant += 1) {
      const { width, depth, levels } = objectModel('beside', variant);
      const most = variant < rackVariant(0, false) ? STAY : WORK;
      expect(width, `${variant}`).toBeLessThanOrEqual(most.width);
      expect(depth, `${variant}`).toBeLessThanOrEqual(most.depth);
      const at = levels[0]!.mesh!.geometry.getAttribute('position');
      for (let i = 0; i < at.count; i += 1) {
        expect(Math.abs(at.getX(i)), `${variant}`).toBeLessThan(most.width / 2 + 0.15);
        expect(Math.abs(at.getZ(i)), `${variant}`).toBeLessThan(most.depth / 2 + 0.15);
      }
    }
  });

  it('comes to most homes, once people have lived there for years', () => {
    const kept = new Set(
      things.filter(({ variant }) => variant < rackVariant(0, false)).map(({ on }) => on),
    );
    const earned = homes.filter(
      ({ structure }) => grownOn(structure!, state.people, state.clock.day)[0] !== null,
    );
    expect(earned.length).toBeGreaterThan(50);
    expect(kept.size / earned.length).toBeGreaterThan(0.85);
    for (const { on, from, until = Infinity } of things) {
      expect(placements[on!]!.kind).toBe('house');
      expect(from).toBeGreaterThanOrEqual(state.structures[placements[on!]!.structure!]!.builtDay);
      expect(until).toBeGreaterThan(from!);
    }
  });

  it('shows the crate only while something is broken', () => {
    const isOpen = (variant: number): boolean =>
      variant >= rackVariant(0, false) && (variant - rackVariant(0, false)) % 2 === 1;
    for (const day of [10, 25, 40].map((year) => year * DAYS_PER_YEAR))
      for (const { on, variant, from, until = Infinity } of things) {
        if (from! > day || until <= day || variant < rackVariant(0, false)) continue;
        const { timeline } = state.structures[placements[on!]!.structure!]!;
        const now = timeline.findLast((change) => change.day <= day)!;
        expect(isOpen(variant), `${on} on day ${day}`).toBe(now.status === 'broken');
      }
  });

  it('stands in nobody’s way', () => {
    for (const thing of things) {
      const { door } = { door: doorstepOf(placements[thing.on!]!)! };
      const [dx, dz] = [thing.x - door.x, thing.z - door.z];
      const ahead = dx * Math.sin(door.heading) + dz * Math.cos(door.heading);
      const aside = Math.abs(dx * Math.cos(door.heading) - dz * Math.sin(door.heading));
      const { width } = objectModel('beside', thing.variant);
      // Nothing in the five meters straight out of the door.
      if (ahead > -1 && ahead < 5) expect(aside, `${thing.on}`).toBeGreaterThan(width / 2 + 0.6);
      let least = Infinity;
      for (const { points } of paths)
        for (let i = 0; i < points.length; i += 2)
          least = Math.min(least, Math.hypot(points[i]! - thing.x, points[i + 1]! - thing.z));
      expect(least, `${thing.on}`).toBeGreaterThan(1.2);
    }
  });

  it('is clear of the walls of every coil', async () => {
    const { files } = await makeObjects();
    setReader(async (file) => Uint8Array.from(await readFile(files.get(file)!)).buffer);
    const { structure } = homes.find(({ structure: id }) =>
      things.some(({ on, spot }) => placements[on!]!.structure === id && spot === 'work'),
    )!;
    const coils = HOUSES.flatMap((name, variant) => (name.includes('home-coil') ? [variant] : []));
    for (const variant of coils) objectModel('house', variant).levels[0]!.request();
    await allArrived();
    for (const variant of coils) {
      const house: Placement = {
        ...{ kind: 'house', variant, structure, x: 0, y: 0, z: 0, heading: 0, scale: 1 },
      };
      const beside = thingsBeside({ placements: [house], paths: [] }, state, () => 0);
      expect(new Set(beside.map(({ spot }) => spot)), HOUSES[variant]).toContain('work');
      const at = objectModel('house', variant).levels[0]!.mesh!.geometry.getAttribute('position');
      for (const { x, z, spot } of beside) {
        const { width, depth } = spot === 'stay' ? STAY : WORK;
        let least = Infinity;
        for (let i = 0; i < at.count; i += 1) {
          // Neither the foot in the ground nor a roof high above anybody.
          if (at.getY(i) < 0.3 || at.getY(i) > 2.2) continue;
          const right = Math.max(0, Math.abs(at.getX(i) - x) - width / 2);
          const ahead = Math.max(0, Math.abs(at.getZ(i) - z) - depth / 2);
          least = Math.min(least, Math.hypot(right, ahead));
        }
        expect(least, `${HOUSES[variant]} ${spot}`).toBeGreaterThan(0.2);
      }
    }
  }, 240_000);

  it('keeps its place and its name while a town grows', () => {
    let earlier: Reading | undefined;
    const known = new Map<string, string>();
    let kept = 0;
    for (let year = 16; year <= 30; year += 2) {
      const { state: then } = runColony(createExperiment(planet, 3, {}, year));
      const reading: Reading = atOnce(
        Reading.of(place, then, true, flat, earlier && { reading: earlier, isThere: () => true }),
      );
      const now = new Map<string, string>();
      reading.plan.placements.forEach(({ kind, spot, variant, from, x, z, until }, row) => {
        if (kind === 'beside' && until !== 0)
          now.set(reading.names[row]!, `${spot} ${variant} ${from} ${x} ${z}`);
      });
      for (const [name, thing] of known) {
        if (!now.has(name)) continue;
        expect(now.get(name), `${name} in year ${year}`).toBe(thing);
        kept += 1;
      }
      for (const [name, thing] of now) known.set(name, thing);
      earlier = reading;
    }
    expect(kept).toBeGreaterThan(50);
  }, 240_000);

  it('has one name each', () => {
    expect(new Set(names).size).toBe(names.length);
  });
});

describe('the walls of a home', () => {
  const ages = new AgeRecord(state);

  it('grow darker with the years, and light again when people overhaul it', () => {
    const { id, builtDay } = state.structures.find(({ kind }) => kind === 'house')!;
    expect(ages.toneAt(id, builtDay)).toBeGreaterThan(1);
    const overhaul = state.log.find(
      ({ text, structures = [] }) =>
        text.endsWith('is overhauled.') &&
        structures.some((one) => state.structures[one]!.kind === 'house'),
    )!;
    expect(overhaul).toBeDefined();
    const [home] = overhaul.structures!;
    expect(ages.toneAt(home!, overhaul.day)).toBeGreaterThan(
      ages.toneAt(home!, overhaul.day - 1) + 0.05,
    );
  });

  it('never leave the room that the shader has for a tone', () => {
    for (const { id } of state.structures)
      for (let year = 0; year <= 60; year += 5) {
        const tone = ages.toneAt(id, year * DAYS_PER_YEAR);
        expect(tone).toBeGreaterThan(0.6);
        expect(tone * 1.06).toBeLessThan(1.4);
      }
  });
});
