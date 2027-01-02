import { describe, expect, it } from 'vitest';
import { surveyLand } from '../../../src/core/land/around.ts';
import { directionOf } from '../../../src/core/land/point.ts';
import { rowsOf, verdictWords } from '../../../src/core/land/prospect-words.ts';
import {
  choosePlaces,
  placesFor,
  SHOWN,
  surePower,
  verdictOn,
  type Prospect,
} from '../../../src/core/land/prospects.ts';
import { proposePlaces } from '../../../src/core/land/proposals.ts';
import { landShape } from '../../../src/core/land/shape.ts';
import { siteAt } from '../../../src/core/land/site.ts';
import { Terrain } from '../../../src/core/land/terrain.ts';
import { generatePlanet } from '../../../src/core/planet/generate.ts';
import type { Planet } from '../../../src/core/planet/parameters.ts';
import { derivePlanet } from '../../../src/core/planet/physics.ts';
import { findPreset, PRESETS } from '../../../src/core/planet/presets.ts';

const WORLDS: Planet[] = [...PRESETS, ...[1, 2, 3, 14].map((seed) => generatePlanet(seed))];
const found = new Map(WORLDS.map((planet) => [planet.id, placesFor(planet)]));

describe('places to choose from', () => {
  it('are three at most, proposed ones, and the same each time', () => {
    for (const planet of WORLDS) {
      const places = found.get(planet.id)!;
      const proposed = proposePlaces(planet).map(({ point }) => JSON.stringify(point));
      expect(places).toHaveLength(Math.min(SHOWN, proposed.length));
      for (const { proposal } of places) expect(proposed).toContain(JSON.stringify(proposal.point));
      expect(new Set(places.map(({ proposal }) => JSON.stringify(proposal.point))).size).toBe(
        places.length,
      );
    }
    expect(placesFor(findPreset('mars'))).toEqual(found.get('mars'));
  });

  it('tell the light and the warmth with which the rules will work there', () => {
    for (const { planet, lightWatts, kelvin, nightHours } of [...found.values()].flat()) {
      const { site } = derivePlanet(planet.parameters);
      expect([lightWatts, kelvin, nightHours]).toEqual([
        site.panelLight,
        site.temperatureKelvin,
        site.nightHours,
      ]);
    }
  });

  it('say that the star decides only where it gives the power', () => {
    expect(verdictOn(found.get('mars')!)).toBe('star');
    expect(verdictOn(found.get('maren')!)).toBe('alike');
    const [one] = found.get('mars') as [Prospect];
    const dark = { ...one, source: null, sourceKilowatts: 0 };
    expect(verdictOn([one, dark])).toBe('star');
    expect(verdictOn([dark, dark])).toBe('none');
    expect(verdictOn([one, one])).toBe('alike');
    expect(surePower(dark)).toBe(0);
  });

  it('keep the first one, and then take what differs most', () => {
    const [one] = found.get('mars') as [Prospect];
    const near = { ...one, kelvin: one.kelvin + 1 };
    const far = { ...one, kelvin: one.kelvin + 90 };
    const between = { ...one, kelvin: one.kelvin + 45 };
    expect(choosePlaces([one, near, between, far])).toEqual([one, far, between]);
    expect(choosePlaces([])).toEqual([]);
  });

  it('come with words for each of them and no hole in any sentence', () => {
    for (const places of found.values()) {
      if (places.length === 0) continue;
      const rows = rowsOf(places);
      for (const { name, each } of rows) expect([name, each.length]).toEqual([name, places.length]);
      const all = [verdictWords(places), ...rows.flatMap(({ each }) => each)].join(' ');
      expect(all).not.toMatch(/NaN|undefined|Infinity|null/);
    }
  });
});

it('finds the ways over steep ground in an instant', () => {
  // A way was stored rounded, seemed shorter than itself, and was taken again until the memory was full.
  const planet = generatePlanet(3);
  const terrain = new Terrain(landShape(planet, derivePlanet(planet.parameters)));
  for (const { proposal, planet: there } of found.get(planet.id)!) {
    const site = siteAt(terrain, directionOf(proposal.point), there.parameters, null);
    const land = surveyLand(terrain, there, derivePlanet(there.parameters), site);
    expect(land.wayMeters.every((meters) => Number.isFinite(meters))).toBe(true);
  }
});
