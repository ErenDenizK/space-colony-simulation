import { describe, expect, it } from 'vitest';
import { climateKilowatts } from '../../src/core/colony/systems/power.ts';
import { runColony } from '../../src/core/colony/engine.ts';
import { createExperiment } from '../../src/core/experiment.ts';
import { generatePlanet } from '../../src/core/planet/generate.ts';
import { derivePlanet, type PlanetFacts } from '../../src/core/planet/physics.ts';
import { PRESETS, findPreset } from '../../src/core/planet/presets.ts';
import { NeglectRecord } from '../../src/view/neglect.ts';
import { planSettlement } from '../../src/view/settlement.ts';
import { SignRecord } from '../../src/view/signs.ts';
import { WarmthRecord, bareRadius, radiatedWatts, wallKelvin } from '../../src/view/warmth.ts';

const planet = findPreset('starless');
const facts = derivePlanet(planet.parameters);
const reach = (kind: 'house' | 'reactor', of: PlanetFacts): number =>
  bareRadius(radiatedWatts(kind, of), of.site);

describe('bare ground around what is warm', () => {
  it('is wide around machines, and only without air around homes', () => {
    // The wind takes nearly all heat of a house before it can shine on the ground.
    expect(reach('house', facts)).toBeLessThan(2.5);
    expect(reach('reactor', facts)).toBeGreaterThan(25);
    expect(reach('reactor', facts)).toBeLessThan(35);
    // Planet 4 has almost no air.
    const airless = derivePlanet(generatePlanet(4).parameters);
    expect(airless.site.pressureBar).toBeLessThan(1e-6);
    expect(reach('house', airless)).toBeGreaterThan(15);
    expect(bareRadius(500, facts.site) / bareRadius(1000, facts.site)).toBeCloseTo(0.794, 3);
  });

  it('leaves the wall of a heated house too warm for frozen air', () => {
    const { site } = facts;
    const watts = 1000 * climateKilowatts(site.temperatureKelvin, site.airDensity);
    const warmer = wallKelvin(watts / 164, site) - site.temperatureKelvin;
    expect(warmer).toBeGreaterThan(5);
    expect(warmer).toBeLessThan(15);
  });

  it('shows on one of the four presets, because air freezes on no other', () => {
    const frozen = PRESETS.filter(({ parameters }) => derivePlanet(parameters).frostBar > 0);
    expect(frozen.map(({ id }) => id)).toEqual(['starless']);
  });
});

describe('a town on the starless planet', () => {
  // A work crew, whose town is dead before the sixty years are over.
  const { state } = runColony(createExperiment(planet, 1, { party: 'crew' }, 60));
  const level = (): { y: number; steep: boolean } => ({ y: 0, steep: false });
  const { placements } = planSettlement(state.structures, level, 'yards', 0, 'starless');
  const neglect = new NeglectRecord(state);
  const signs = new SignRecord(state, placements);
  const warmth = new WarmthRecord(state, facts, placements, neglect, signs);
  const end = state.outcome!.day;

  it('has white walls only where nobody lives', () => {
    let checked = 0;
    placements.forEach(({ kind, structure }, row) => {
      if (kind !== 'house') return;
      const { timeline } = state.structures[structure!]!;
      const spans = neglect.livedIn(structure!);
      spans.forEach(({ from, to }, i) => {
        const next = spans[i + 1]?.from ?? Infinity;
        const broke = timeline.some(
          ({ day, status }) => status !== 'working' && day > to - 900 && day < to,
        );
        if (broke || to - from < 1000 || next < to + 200) return;
        expect(warmth.hoar(to - 1).get(row)).toBeUndefined();
        expect(warmth.hoar(to + 200).get(row)).toBe(1);
        checked += 1;
      });
    });
    expect(checked).toBeGreaterThan(0);
  });

  it('has rings that never jump, and none a year after the end', () => {
    const around = (day: number): Map<string, number> =>
      new Map(warmth.rings(day).map(({ x, z, radius }) => [`${x} ${z}`, radius]));
    let last = around(100);
    let widest = 0;
    for (let day = 110; day < end + 400; day += 10) {
      const now = around(day);
      for (const place of new Set([...now.keys(), ...last.keys()])) {
        const [before, after] = [last.get(place) ?? 0, now.get(place) ?? 0];
        expect(Math.abs(after - before)).toBeLessThan(6);
        widest = Math.max(widest, after);
      }
      last = now;
    }
    expect(widest).toBeGreaterThan(15);
    expect(last.size).toBe(0);
  });
});
