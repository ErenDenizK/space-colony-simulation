import { describe, expect, it } from 'vitest';
import { defaultColony } from '../../../src/core/experiment.ts';
import { readChanges, writeChanges } from '../../../src/core/changes.ts';
import {
  directionOf,
  editedPlanet,
  enterable,
  homeOf,
  landedAt,
  pointOf,
  readPoint,
  writePoint,
} from '../../../src/core/land/point.ts';
import { landShape } from '../../../src/core/land/shape.ts';
import { frameAt, Terrain } from '../../../src/core/land/terrain.ts';
import { generatePlanet } from '../../../src/core/planet/generate.ts';
import { derivePlanet } from '../../../src/core/planet/physics.ts';
import { findPreset, PRESETS } from '../../../src/core/planet/presets.ts';

const SOUTH = { latitude: -12.4, longitude: 133.1 };

describe('A place on a planet', () => {
  it('has a direction from which it can be read again', () => {
    for (const latitude of [-88, -12.4, 0, 45, 88])
      for (const longitude of [-179, -60, 0, 133.1]) {
        const again = pointOf(directionOf({ latitude, longitude }));
        expect(again.latitude).toBeCloseTo(latitude, 6);
        expect(again.longitude).toBeCloseTo(longitude, 6);
      }
  });

  it('lies farther east where its longitude is larger', () => {
    const { east } = frameAt(directionOf(SOUTH), 1);
    const there = directionOf({ ...SOUTH, longitude: SOUTH.longitude + 1 });
    expect(there[0] * east[0] + there[1] * east[1] + there[2] * east[2]).toBeGreaterThan(0.01);
  });

  it('survives an address, and nonsense does not', () => {
    expect(readPoint(writePoint(SOUTH))).toEqual(SOUTH);
    for (const text of ['', 'x_1', '91_0', '0_181', '1', '1_2_3'])
      expect(readPoint(text)).toBeNull();
  });

  it('is never at a pole, nor on the dark side of a locked planet', () => {
    const { parameters } = findPreset('mars');
    expect(enterable({ latitude: 90, longitude: 190 }, parameters)).toEqual({
      latitude: 88,
      longitude: -170,
    });
    const locked = { ...parameters, tidallyLocked: true };
    expect(enterable({ latitude: -40, longitude: 0 }, locked).latitude).toBe(2);
  });

  it('sets the angle of the star, and gives it back', () => {
    const mars = findPreset('mars');
    const landed = landedAt(mars, SOUTH);
    expect(landed.parameters.siteAngleDegrees).toBe(-12.4);
    expect(homeOf(landed)).toEqual(mars);
    // Whoever moves on forgets the place before.
    expect(homeOf(landedAt(landed, { latitude: 50, longitude: 3 }))).toEqual(mars);
    const e = findPreset('trappist-1e');
    expect(landedAt(e, { latitude: 5, longitude: 0 }).parameters.siteAngleDegrees).toBe(85);
  });

  it('has the same year south of the equator as north of it', () => {
    const mars = findPreset('mars');
    const [south, north] = [-50, 50].map(
      (latitude) => derivePlanet(landedAt(mars, { latitude, longitude: 0 }).parameters).site,
    );
    expect(south!.seasons).toEqual(north!.seasons);
    expect(south!.panelLight).toBeCloseTo(north!.panelLight, 8);
  });

  it('shows the giant of a moon where it has to stand', () => {
    const maren = findPreset('maren');
    const heightAt = (longitude: number): number =>
      derivePlanet(landedAt(maren, { latitude: 0, longitude }).parameters).giant!.heightDegrees;
    expect(heightAt(0)).toBeCloseTo(90, 3);
    expect(heightAt(60)).toBeCloseTo(30, 3);
    expect(heightAt(-120)).toBeCloseTo(-30, 3);
  });

  it('leaves the ground of the planet as it is, wherever somebody lands', () => {
    for (const planet of [...PRESETS, ...[1, 4, 12].map(generatePlanet)]) {
      const home = landShape(planet, derivePlanet(planet.parameters));
      const landed = landedAt(planet, { latitude: 61, longitude: -20 });
      expect(landShape(landed, derivePlanet(landed.parameters)), planet.id).toEqual(home);
    }
  });

  it('stands in a link beside other changes', () => {
    const mars = findPreset('mars');
    const before = { parameters: mars.parameters, colony: defaultColony(mars, 1) };
    const colony = { ...before.colony, crew: 40 };
    const text = writeChanges(before, { ...before, colony, at: SOUTH });
    expect(text).toBe('crew_40*at_-12.4_133.1');
    expect(readChanges(text, before)).toEqual({ ...before, colony, at: SOUTH });
    expect(readChanges('at_95_3', before).at).toBeUndefined();
  });

  it('stays when somebody changes the planet, and goes when they ask for another angle', () => {
    const landed = landedAt(findPreset('mars'), SOUTH);
    const heavier = editedPlanet(landed, { ...landed.parameters, massEarth: 0.2 });
    expect(heavier.landing?.point).toEqual(SOUTH);
    expect(homeOf(heavier).parameters).toEqual({
      ...findPreset('mars').parameters,
      massEarth: 0.2,
    });
    const moved = editedPlanet(landed, { ...landed.parameters, siteAngleDegrees: 30 });
    expect(moved.landing).toBeUndefined();
    expect(moved.parameters.siteAngleDegrees).toBe(30);
  });
});

describe('Ground that nobody has touched', () => {
  const mars = findPreset('mars');
  const shape = landShape(mars, derivePlanet(mars.parameters));
  const at = directionOf({ latitude: 30, longitude: 12 });

  it('is the same from every place', () => {
    const free = new Terrain(shape).leaveWild();
    const stood = new Terrain(shape).leaveWild(at);
    for (let i = 0; i < 40; i += 1) {
      const d = directionOf({ latitude: 30 + i / 200, longitude: 12 - i / 300 });
      const [a, b] = [free.sample(d, 4).height, stood.sample(d, 4).height];
      // Small craters are part of the mesh only near the eye, and elsewhere the shader draws them.
      expect(Math.abs(a - b)).toBeLessThan(6);
    }
  });

  it('is not leveled as for a town', () => {
    const wild = new Terrain(shape).leaveWild(at);
    const town = new Terrain(shape);
    town.prepare(at, 190, 430);
    const spread = (terrain: Terrain): number => {
      const heights = Array.from(
        { length: 60 },
        (_, i) =>
          terrain.sample(directionOf({ latitude: 30 + (i - 30) / 200, longitude: 12 }), 4).height,
      );
      return Math.max(...heights) - Math.min(...heights);
    };
    expect(spread(wild)).toBeGreaterThan(spread(town));
  });
});

describe('a value that is changed while a place is chosen', () => {
  const mars = findPreset('mars');
  const there = landedAt(mars, { latitude: -59.4, longitude: 20 });

  it('lets go of the place on a globe that begins to face its star', () => {
    const locked = editedPlanet(there, { ...there.parameters, tidallyLocked: true });
    expect(locked.landing).toBeUndefined();
    expect(locked.parameters.siteAngleDegrees).toBe(mars.parameters.siteAngleDegrees);
  });

  it('lets a giant be moved', () => {
    const titan = landedAt(findPreset('titan'), { latitude: 20, longitude: 33 });
    const moved = editedPlanet(titan, { ...titan.parameters, siteTurnDegrees: 60 });
    expect(moved.landing).toBeUndefined();
    expect(moved.parameters.siteTurnDegrees).toBe(60);
    expect(moved.parameters.siteAngleDegrees).toBe(findPreset('titan').parameters.siteAngleDegrees);
  });
});
