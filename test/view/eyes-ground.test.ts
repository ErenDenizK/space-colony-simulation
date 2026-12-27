import { DataTexture, RawShaderMaterial, type Vector4 } from 'three';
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
import {
  DECK_TINT,
  GROUND_OVER_FRAGMENT,
  groundFragment,
  NIGHT_CHROMA,
  NIGHT_SHOULDER,
  PALETTE,
  thingFragment,
} from '../../src/view/eyes/ground-shaders.ts';
import { GroundSight } from '../../src/view/eyes/ground-sight.ts';
import type { Moment } from '../../src/view/eyes/sight.ts';
import { createLook } from '../../src/view/look.ts';
import { OBJECT_VERTEX } from '../../src/view/shaders/object.ts';
import { TERRAIN_VERTEX } from '../../src/view/shaders/terrain.ts';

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

  it('stay apart by night, when film holds back what is bright', () => {
    // The same steps as in the shader, for ground that is lit from above.
    const byNight = (color: Rgb): Rgb => {
      const gray = 0.2126 * color[0]! + 0.7152 * color[1]! + 0.0722 * color[2]!;
      const pure = 1 - Math.min(...color) / Math.max(...color);
      const richer = NIGHT_CHROMA[0] - NIGHT_CHROMA[1] * pure;
      const lit = color.map((one) => 0.8 * Math.max(gray + (one - gray) * richer, 0));
      const mean = (lit[0]! + lit[1]! + lit[2]!) / 3;
      return lit.map((one) => one / (1 + NIGHT_SHOULDER * mean));
    };
    const kinds = [ICE, AIR_ICE, WINE, LOOSE_ON_ROCK].map(byNight);
    kinds.forEach((a, i) =>
      kinds.slice(i + 1).forEach((b) => expect(apart(a, b)).toBeGreaterThan(0.13)),
    );
    // Frozen air is brighter than dust, and night is still no day.
    expect(okLab(byNight(AIR_ICE))[0]).toBeGreaterThan(okLab(byNight(LOOSE_ON_ROCK))[0]! + 0.1);
    expect(Math.max(...byNight(AIR_ICE))).toBeLessThan(0.5 * AIR_ICE[0]);
  });

  it('keep the hue of lamps for people', () => {
    for (const [r, , b] of Object.values(PALETTE)) expect(b / r).toBeGreaterThan(0.3);
  });
});

describe('shaders of the eye for the ground', () => {
  it('stay within the textures that every graphics card offers', () => {
    for (const shader of [groundFragment(), thingFragment(), GROUND_OVER_FRAGMENT]) {
      const textures = shader.match(/uniform\s+(?:highp\s+)?sampler\w+/g) ?? [];
      expect(textures.length).toBeLessThanOrEqual(16);
      expect(shader.match(/void main\(\)/g)).toHaveLength(1);
      expect(shader.split('{').length).toBe(shader.split('}').length);
    }
  });
});

describe('the numbers on their way to the shaders', () => {
  const momentOn = (planet: Planet): Moment => {
    const facts = derivePlanet(planet.parameters);
    const world = { look: createLook(planet, facts) };
    return { place: { planet, facts, world }, day: 0, clock: 0 } as unknown as Moment;
  };
  const strata = (): DataTexture => new DataTexture(new Uint8Array(8 * 4), 1, 8);
  const ground = (uStrata = strata()): RawShaderMaterial =>
    new RawShaderMaterial({
      vertexShader: TERRAIN_VERTEX,
      uniforms: { uStrata: { value: uStrata } },
    });

  it('change with the world, and leave nothing of the one before', () => {
    const sight = new GroundSight();
    const light = ground();
    const { uniforms } = sight.materialFor(light)!;
    expect(sight.hold()).toBe(false);
    const wet = generatePlanet(2);
    sight.look(momentOn(wet));
    expect(sight.hold()).toBe(true);
    const first = uniforms.uMakeup!.value as DataTexture;
    const firstStrata = uniforms.uStrata!.value as DataTexture;
    expect((uniforms.uTownMakeup!.value as Vector4).x).toBeGreaterThan(0.9);

    const gone: DataTexture[] = [];
    for (const one of [first, firstStrata])
      one.addEventListener('dispose', ({ target }) => gone.push(target as DataTexture));
    sight.look(momentOn(changed(wet, { groundIceShare: 0 })));
    light.uniforms.uStrata!.value = strata();
    expect(sight.hold()).toBe(true);
    expect(gone).toEqual([first, firstStrata]);
    expect(uniforms.uMakeup!.value).not.toBe(first);
    expect((uniforms.uTownMakeup!.value as Vector4).x).toBe(0);
    expect(Math.max(...((uniforms.uMakeup!.value as DataTexture).image.data as Float32Array))).toBe(
      0,
    );
  });

  it('are made once for each world', () => {
    const sight = new GroundSight();
    const { uniforms } = sight.materialFor(ground())!;
    const moment = momentOn(findPreset('mars'));
    sight.look(moment);
    const first: unknown = uniforms.uMakeup!.value;
    sight.look({ ...moment, day: 900 });
    expect(uniforms.uMakeup!.value).toBe(first);
    // An old world weighs tens of megabytes, so the eye must not keep it.
    expect(Object.values(sight)).not.toContain(moment.place.world);
  });

  it('color a deck of clouds in the pass that sees it, by what its droplets hold', () => {
    const sight = new GroundSight();
    const deck = sight.uniforms.uDeck.value;
    sight.look(momentOn(findPreset('mars')));
    expect(deck.toArray()).toEqual([0, 0]);
    // Both stand on clouds. Water costs 1.6 kWh/kg on the first, and is scarce on the second.
    const [wet, dry] = [97, 179].map((number) => {
      sight.look(momentOn(generatePlanet(number)));
      return deck.toArray();
    });
    expect(wet![0]).toBe(1);
    expect(wet![1]).toBeGreaterThan(0.7);
    expect(dry).toEqual([1, 0]);
    expect(GROUND_OVER_FRAGMENT).toContain('uDeck.y');
    // The pass that draws the ground draws none on such a world.
    expect(groundFragment()).not.toContain('uCloudWorld >');
    expect(DECK_TINT[2]).toBeGreaterThan(DECK_TINT[0] + 0.4);
  });

  it('all reach something that is drawn', () => {
    const shaders = groundFragment() + thingFragment();
    const { uniforms } = new GroundSight().materialFor(ground())!;
    for (const name of ['uMakeup', 'uTownMakeup', 'uLiquid', 'uLocked']) {
      expect(Object.keys(uniforms)).toContain(name);
      expect(shaders.split(name).length).toBeGreaterThan(2);
    }
  });

  it('leave a hole where a thing stands before the ground', () => {
    const sight = new GroundSight();
    const solid = new RawShaderMaterial({ vertexShader: OBJECT_VERTEX });
    const hole = sight.materialFor(solid)!;
    expect(hole.depthWrite).toBe(true);
    expect(hole.fragmentShader).toContain('outColor = vec4(0.0);');
    expect(sight.materialFor(new RawShaderMaterial({ vertexShader: 'void main() {}' }))).toBeNull();
  });
});
