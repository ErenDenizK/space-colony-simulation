import { describe, expect, it } from 'vitest';
import { chooseBeats } from '../../src/app/beats.ts';
import { foundingFacts, foundingLine } from '../../src/app/founding.ts';
import { foundColony, runColony } from '../../src/core/colony/engine.ts';
import { createExperiment } from '../../src/core/experiment.ts';
import { generatePlanet } from '../../src/core/planet/generate.ts';
import type { Planet, PlanetParameters } from '../../src/core/planet/parameters.ts';
import { derivePlanet } from '../../src/core/planet/physics.ts';
import { PRESETS, findPreset } from '../../src/core/planet/presets.ts';
import { thrown } from '../../tools/strange/draw.ts';

const worlds = [...PRESETS, ...Array.from({ length: 80 }, (_, i) => generatePlanet(i + 1))];

function lineOf(planet: Planet, changes: Partial<PlanetParameters> = {}): string {
  const parameters = { ...planet.parameters, ...changes };
  return foundingFacts(parameters, derivePlanet(parameters))[0]!.text;
}

describe('the world that a landing names', () => {
  it('is named everywhere, in two short sentences at most', () => {
    const said = worlds.map((planet) => lineOf(planet));
    for (const text of said) {
      expect(text).toMatch(/\.$/);
      expect(text.split(/[.?!] /).length).toBeLessThanOrEqual(2);
      expect(text.split(' ').length).toBeLessThanOrEqual(22);
      expect(text).not.toMatch(/NaN|Infinity|undefined/);
    }
    // Numbers aside, no sentence may stand for most of the worlds.
    const kinds = new Map<string, number>();
    for (const text of said) {
      const kind = text.replace(/\d+/g, '');
      kinds.set(kind, (kinds.get(kind) ?? 0) + 1);
    }
    expect(kinds.size).toBeGreaterThan(8);
    expect(Math.max(...kinds.values())).toBeLessThan(worlds.length * 0.3);
  });

  it('follows from the values and not from the name of a planet', () => {
    const maren = findPreset('maren');
    expect(lineOf(maren)).toContain('giant');
    expect(lineOf(maren, { giantMassJupiter: 0 })).not.toContain('giant');
    expect(lineOf(maren, { starMassSolar: 0 })).toContain('No star shines here');
    expect(lineOf(findPreset('venus'))).toContain('no ground');
    expect(lineOf(findPreset('titan'))).toContain('no rock here, only ice');
    expect(lineOf(findPreset('trappist-1e'))).toContain('Nobody will ever send help');
    expect(lineOf(findPreset('trappist-1e'), { homeOrbitAu: 0.05 })).toContain('star');
  });

  it('tells of the winter where it is among the worst', () => {
    const mars = findPreset('mars');
    const all = (changes: Partial<PlanetParameters>): string => {
      const parameters = { ...mars.parameters, ...changes };
      return foundingFacts(parameters, derivePlanet(parameters))
        .map(({ text }) => text)
        .join(' ');
    };
    expect(all({})).not.toMatch(/winter|oval/);
    expect(lineOf(mars, { siteAngleDegrees: 88 })).toMatch(/does not rise for 1\d months/);
    expect(lineOf(mars, { eccentricity: 0.6 })).toContain('a long oval');
    expect(all({ siteAngleDegrees: 60 })).toContain('In the middle of winter');
    // Without a star, or on a side that never turns away from it, no winter comes.
    expect(all({ siteAngleDegrees: 88, starMassSolar: 0 })).not.toMatch(/winter/);
    expect(all({ siteAngleDegrees: 88, tidallyLocked: true })).not.toMatch(/winter/);
  });

  it('sends nobody out without a suit into deadly heat or cold', () => {
    const undine = findPreset('undine').parameters;
    const earth = { co2: 0.0004, n2: 0.78, o2: 0.21, h2: 0, ch4: 0 };
    const hot = ['co2', 'o2'].map((gas) => ({
      ...undine,
      air: gas === 'o2' ? earth : { co2: 0.3, n2: 0.7, o2: 0, h2: 0, ch4: 0 },
    }));
    const strange = Array.from({ length: 120 }, (_, i) => thrown(i + 1).planet.parameters);
    const warmer = hot.flatMap((parameters) =>
      [0.95, 0.9, 0.85].map((share) => ({
        ...parameters,
        pressureBar: 1,
        orbitAu: parameters.orbitAu * share,
      })),
    );
    let isTold = 0;
    for (const parameters of [...worlds.map((world) => world.parameters), ...strange, ...warmer]) {
      const facts = derivePlanet(parameters);
      const kelvin = facts.site.temperatureKelvin;
      for (const { text } of foundingFacts(parameters, facts)) {
        if (text.includes('presses like the air at home')) {
          expect(facts.site.pressureBar).toBeGreaterThan(0.7);
          expect(facts.site.pressureBar).toBeLessThan(1.5);
        }
        if (!/only a mask|only a broken wall/.test(text)) continue;
        isTold += 1;
        expect(kelvin).toBeGreaterThan(240);
        expect(kelvin).toBeLessThan(facts.water === 'sea' ? 313 : 320);
      }
    }
    expect(isTold).toBeGreaterThan(5);
    const [, , , ...breathed] = warmer;
    const told = breathed.map((parameters) =>
      foundingFacts(parameters, derivePlanet(parameters)).map(({ text }) => text),
    );
    expect(told.flat().some((text) => text.startsWith('The air here has enough oxygen'))).toBe(
      true,
    );
  });

  it('comes after what the visitor has decided, and only after that', () => {
    const line = (id: string, crew?: { crew: number; cargoTonnes: number }): string => {
      const planet = findPreset(id);
      const { state } = foundColony(createExperiment(planet, 1, crew));
      return foundingLine(state, planet.parameters, derivePlanet(planet.parameters));
    };
    const crowded = { crew: 90, cargoTonnes: 60 };
    for (const id of ['mars', 'maren'])
      expect(line(id, crowded)).toContain('The ship was small for so many people');
    // The log of a landing also names what lies below. That has to compete with the rest.
    for (const { id, parameters } of PRESETS)
      expect(line(id)).toBe(foundingFacts(parameters, derivePlanet(parameters))[0]!.text);
  });
});

describe('the first blow of a kind', () => {
  it('names the giant when it is a quake on its moon, whatever else came of it', () => {
    const planet = findPreset('maren');
    let quakes = 0;
    for (const seed of [1, 5]) {
      const beats = chooseBeats(runColony(createExperiment(planet, seed)).state, 'A founding.');
      expect(beats[0]!.after).toBe('A founding.');
      const told = beats.filter(({ text }) => /quake|ground shakes/.test(text));
      if (told.length === 0) continue;
      quakes += 1;
      expect(told[0]!.after).toContain('The giant pulls at this moon');
      for (const { after } of told.slice(1)) expect(after).not.toContain('giant');
    }
    expect(quakes).toBeGreaterThan(0);
  });
});
