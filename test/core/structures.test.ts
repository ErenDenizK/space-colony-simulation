import { readdirSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import {
  GENERATORS,
  STRUCTURE_KINDS,
  STRUCTURE_TYPES,
  kindsWhere,
} from '../../src/core/colony/content.ts';
import { foundColony } from '../../src/core/colony/engine.ts';
import { assessNeeds } from '../../src/core/colony/systems/planner.ts';
import { generatorOutput, measurePowerDemand } from '../../src/core/colony/systems/power.ts';
import {
  DAYS_PER_YEAR,
  type ColonyContext,
  type StructureKind,
} from '../../src/core/colony/types.ts';
import { createExperiment } from '../../src/core/experiment.ts';
import { generatePlanet } from '../../src/core/planet/generate.ts';
import { PRESETS } from '../../src/core/planet/presets.ts';

// The compiler asks for every field of an entry. These tests ask whether anything comes of it.

const PLANETS = [...PRESETS, ...Array.from({ length: 20 }, (_, i) => generatePlanet(i + 1))];

/** Large enough to want everything, and with a child. */
function landed(planet = PLANETS[0]!): ColonyContext {
  const crew = Math.max(
    120,
    ...STRUCTURE_KINDS.map((kind) => {
      const { wanted } = STRUCTURE_TYPES[kind];
      return wanted === 'planner.ts' ? 0 : wanted.from;
    }),
  );
  const context = foundColony(createExperiment(planet, 1, { crew }, 10));
  context.state.people[0]!.bornDay = -6 * DAYS_PER_YEAR;
  return context;
}

describe('every kind of structure', () => {
  it('is wanted by some council on some world', () => {
    const wanted = new Set<StructureKind>();
    for (const context of PLANETS.map(landed)) {
      for (const { kind } of assessNeeds(context)) wanted.add(kind);
      context.state.structures.length = 0;
      for (const { kind } of assessNeeds(context)) wanted.add(kind);
    }
    for (const kind of STRUCTURE_KINDS)
      expect(
        wanted.has(kind),
        `Nobody ever builds a ${kind}. Give its entry a share, or planner.ts a rule for it.`,
      ).toBe(true);
  });

  it('draws the power that its entry gives', () => {
    for (const kind of kindsWhere(({ power }) => power > 0)) {
      const context = landed();
      const { structures } = context.state;
      const before = measurePowerDemand(context);
      structures.push({ ...structures[0]!, id: structures.length, kind });
      const after = measurePowerDemand(context);
      const { powerGroup } = STRUCTURE_TYPES[kind];
      expect(
        after[powerGroup],
        `One more ${kind} draws nothing. Make it steady, or reckon its load in power.ts.`,
      ).toBeGreaterThan(before[powerGroup]);
    }
  });

  it('does something', () => {
    const folder = 'src/core/colony';
    const rules = readdirSync(folder, { recursive: true, encoding: 'utf8' })
      .filter((file) => file.endsWith('.ts'))
      // These say what a thing is and where the first ones stand, not what it does.
      .filter((file) => !['content.ts', 'types.ts', 'engine.ts'].includes(file))
      .map((file) => readFileSync(`${folder}/${file}`, 'utf8'));
    for (const kind of STRUCTURE_KINDS)
      expect(
        rules.some((text) => text.includes(`'${kind}'`)),
        `No rule knows a ${kind}, so it only costs. Let a system ask structuresOf(state, '${kind}').`,
      ).toBe(true);
  });

  it('that makes power makes some on one of the worlds', () => {
    for (const kind of GENERATORS) {
      const best = Math.max(
        ...PLANETS.map((planet) => generatorOutput(landed(planet).facts, kind)),
      );
      expect(best, `generatorOutput in power.ts gives nothing for a ${kind}.`).toBeGreaterThan(25);
    }
  });

  it('has its own turn when a platform sinks, unless everyone needs it every day', () => {
    const order = STRUCTURE_KINDS.map((kind) => STRUCTURE_TYPES[kind].overboard);
    const turns = order.filter((turn) => turn !== null);
    expect(new Set(turns).size).toBe(turns.length);
    for (const kind of STRUCTURE_KINDS) {
      const { overboard, priority } = STRUCTURE_TYPES[kind];
      expect(overboard === null, `${kind}: air, water, power, and lift stay on board.`).toBe(
        priority <= 1,
      );
    }
  });

  it('has people inside only where it has air', () => {
    for (const kind of kindsWhere(({ peopleInside }) => peopleInside > 0))
      expect(STRUCTURE_TYPES[kind].roomCubicMeters).toBeGreaterThan(0);
  });
});
