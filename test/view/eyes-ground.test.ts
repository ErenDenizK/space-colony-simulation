import { describe, expect, it } from 'vitest';
import { generatePlanet } from '../../src/core/planet/generate.ts';
import type { Planet } from '../../src/core/planet/parameters.ts';
import { derivePlanet, groundKelvinAt } from '../../src/core/planet/physics.ts';
import { findPreset, PRESETS } from '../../src/core/planet/presets.ts';
import {
  frostAt,
  groundMakeup,
  iceLasts,
  STEPS,
  waterShown,
  type GroundMakeup,
} from '../../src/view/eyes/ground.ts';
import { GROUND_OVER_FRAGMENT, groundFragment, PALETTE } from '../../src/view/eyes/ground-shaders.ts';
import { createLook } from '../../src/view/look.ts';

function madeOf(planet: Planet): GroundMakeup {
  const facts = derivePlanet(planet.parameters);
  return groundMakeup(planet.parameters, facts, createLook(planet, facts));
}

const changed = (planet: Planet, changes: Partial<Planet['parameters']>): Planet => ({
  ...planet,
  parameters: { ...planet.parameters, ...changes },
});

const drawn = Array.from({ length: 160 }, (_, i) => generatePlanet(i + 1));

describe('water in the ground', () => {
  it('shows by what it costs, and most of the step lies between none and a little', () => {
    expect(waterShown(16)).toBe(0);
    expect(waterShown(0.7)).toBe(1);
    expect(waterShown(0.1)).toBe(1);
    let last = 1;
    for (const cost of [0.8, 1.2, 2.5, 5, 9, 15]) {
      expect(waterShown(cost)).toBeLessThan(last);
      last = waterShown(cost);
    }
    // A share of 0.16 in cold ground costs about 2.5, eight times less than none.
    expect(waterShown(2.5)).toBeGreaterThan(0.5);
  });

  it('is there around every town that digs ice, and nowhere else', () => {
    let diggers = 0;
    for (const planet of drawn) {
      const { water } = derivePlanet(planet.parameters);
      const { iceAtTown, ice } = madeOf(planet);
      if (water === 'ground-ice' || water === 'ice') {
        diggers += 1;
        expect(iceAtTown).toBeGreaterThan(0.1);
      } else {
        expect(iceAtTown).toBe(0);
        expect(Math.max(...ice)).toBe(0);
      }
    }
    expect(diggers).toBeGreaterThan(20);
  });

  it('does not follow the town over the planet', () => {
    const mars = findPreset('mars');
    const at = (siteAngleDegrees: number): GroundMakeup =>
      madeOf(changed(mars, { siteAngleDegrees }));
    expect(at(10).ice).toEqual(at(75).ice);
    expect(at(10).iceAtTown).toBe(at(75).iceAtTown);
  });

  it('ends at one temperature, the same on every world', () => {
    expect(iceLasts(268)).toBe(1);
    expect(iceLasts(278)).toBe(0);
    for (const planet of drawn) {
      const { parameters } = planet;
      const facts = derivePlanet(parameters);
      const { ice, iceAtTown } = madeOf(planet);
      for (let i = 0; i < STEPS; i += 9) {
        const along = (i / (STEPS - 1)) * 2 - 1;
        const height = parameters.tidallyLocked ? along : Math.sqrt(1 - along * along);
        const kelvin = groundKelvinAt(parameters, facts, height);
        if (kelvin > 278) expect(ice[i]).toBe(0);
        if (kelvin < 268) expect(ice[i]).toBeCloseTo(iceAtTown, 6);
      }
    }
  });

  it('tells two worlds apart that look like twins', () => {
    const wet = generatePlanet(2);
    const dry = changed(wet, { groundIceShare: 0 });
    const plains = [wet, dry].map(
      (planet) => createLook(planet, derivePlanet(planet.parameters)).ground.plain,
    );
    expect(plains[0]).toEqual(plains[1]);
    expect(madeOf(wet).iceAtTown).toBeGreaterThan(0.9);
    expect(madeOf(dry).iceAtTown).toBe(0);
  });
});

describe('rock', () => {
  it('is in reach exactly where the colony can win metal', () => {
    for (const planet of [...PRESETS, ...drawn]) {
      const { farRock, iceBedrock } = derivePlanet(planet.parameters);
      const made = madeOf(planet);
      expect(made.hasRock).toBe(farRock === null);
      expect(made.basinRock).toBeGreaterThanOrEqual(0);
      expect(made.basinRock).toBeLessThanOrEqual(1);
      if (farRock && !iceBedrock) expect(made.basinRock).toBe(0);
    }
    expect(madeOf(findPreset('titan'))).toMatchObject({ hasRock: false, isIceBelow: true });
    expect(madeOf(findPreset('starless')).hasRock).toBe(true);
  });
});

describe('frost', () => {
  it('lies where the ordinary picture has it', () => {
    for (const planet of [...PRESETS, ...drawn.slice(0, 60)]) {
      const { parameters } = planet;
      const facts = derivePlanet(parameters);
      const { snow } = createLook(planet, facts).climate;
      for (let i = 0; i < STEPS; i += 1) {
        const along = (i / (STEPS - 1)) * 2 - 1;
        const height = parameters.tidallyLocked ? along : Math.sqrt(1 - along * along);
        const { water, air } = frostAt(
          parameters,
          facts,
          groundKelvinAt(parameters, facts, height),
        );
        expect(Math.min(1, Math.max(water, air))).toBeCloseTo(snow[i]!, 6);
      }
    }
  });

  it('is air on the starless world and water on Mars', () => {
    const middle = STEPS / 2;
    expect(madeOf(findPreset('starless')).frozenAir[middle]).toBeGreaterThan(0.9);
    expect(madeOf(findPreset('mars')).frozenAir[middle]).toBeLessThan(0.1);
  });
});

describe('a deck of clouds', () => {
  it('shows water only where droplets are the supply', () => {
    expect(madeOf(findPreset('venus')).droplets).toBeGreaterThan(0.2);
    expect(madeOf(findPreset('mars')).droplets).toBe(0);
  });
});

type Rgb = readonly number[];

/** Linear light in OKLab, where equal steps look about equal (Ottosson 2020). */
function okLab([r, g, b]: Rgb): Rgb {
  const l = Math.cbrt(0.4122 * r! + 0.5363 * g! + 0.0514 * b!);
  const m = Math.cbrt(0.2119 * r! + 0.6807 * g! + 0.1074 * b!);
  const s = Math.cbrt(0.0883 * r! + 0.2817 * g! + 0.63 * b!);
  return [
    0.2105 * l + 0.7936 * m - 0.0041 * s,
    1.978 * l - 2.4286 * m + 0.4506 * s,
    0.0259 * l + 0.7828 * m - 0.8087 * s,
  ];
}

/** What somebody without green cones sees (Machado et al. 2009, full strength). */
const withoutGreen = ([r, g, b]: Rgb): Rgb =>
  [
    0.367 * r! + 0.861 * g! - 0.228 * b!,
    0.28 * r! + 0.673 * g! + 0.047 * b!,
    -0.012 * r! + 0.043 * g! + 0.969 * b!,
  ].map((one) => Math.max(one, 0));

describe('the few colors', () => {
  const { ICE, AIR_ICE, WINE, LOOSE, LOOSE_ON_ROCK } = PALETTE;
  const apart = (a: Rgb, b: Rgb): number =>
    Math.hypot(...okLab(a).map((one, i) => one - okLab(b)[i]!));

  it('stand well apart from each other', () => {
    const kinds = [ICE, AIR_ICE, WINE, LOOSE_ON_ROCK];
    kinds.forEach((a, i) =>
      kinds.slice(i + 1).forEach((b) => expect(apart(a, b)).toBeGreaterThan(0.13)),
    );
    // A share of ice that is worth digging has to be seen beside dry ground, dust and all.
    const little = 0.55 * waterShown(2.5);
    const mixed = LOOSE_ON_ROCK.map((one, i) => one + (ICE[i]! - one) * little);
    expect(apart(mixed, LOOSE_ON_ROCK)).toBeGreaterThan(0.07);
  });

  it('differ in lightness for whoever cannot tell red from green', () => {
    const light = (color: Rgb): number => okLab(withoutGreen(color))[0]!;
    for (const loose of [LOOSE, LOOSE_ON_ROCK]) {
      expect(light(loose) - light(WINE)).toBeGreaterThan(0.1);
      expect(light(ICE) - light(loose)).toBeGreaterThan(0.15);
    }
  });

  it('keep the hue of lamps for people', () => {
    for (const [r, , b] of Object.values(PALETTE)) expect(r - b).toBeLessThan(0.3);
  });
});

describe('shaders of the eye for the ground', () => {
  it('stay within the textures that every graphics card offers', () => {
    for (const shader of [groundFragment(), GROUND_OVER_FRAGMENT]) {
      const textures = shader.match(/uniform\s+(?:highp\s+)?sampler\w+/g) ?? [];
      expect(textures.length).toBeLessThanOrEqual(16);
      expect(shader.match(/void main\(\)/g)).toHaveLength(1);
      expect(shader.split('{').length).toBe(shader.split('}').length);
    }
  });
});
