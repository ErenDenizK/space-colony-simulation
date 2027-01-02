import { describe, expect, it } from 'vitest';
import { generatePlanet } from '../../src/core/planet/generate.ts';
import { derivePlanet } from '../../src/core/planet/physics.ts';
import { findPreset, PRESETS } from '../../src/core/planet/presets.ts';
import type { Planet } from '../../src/core/planet/parameters.ts';
import {
  buildAirTables,
  lightAtSite,
  sidesOf,
  skyAbove,
  type AirTables,
} from '../../src/view/air.ts';
import { develop, shadeBeside } from '../../src/view/develop.ts';
import {
  blueHeart,
  closedForHeart,
  dustyEvening,
  HEART_SHOWN,
  luminance,
} from '../../src/view/exposure.ts';
import {
  bentAround,
  eveningPhase,
  grainMicrometers,
  hazePhase,
  heartAt,
  heldBack,
  lobe,
} from '../../src/view/grains.ts';
import { createLook, type Look, type Medium, type Rgb } from '../../src/view/look.ts';
import { hazeIn } from '../../src/view/weather.ts';

const lookOf = (planet: Planet | string, blueEvenings = true): Look => {
  const one = typeof planet === 'string' ? findPreset(planet) : planet;
  return createLook(one, derivePlanet(one.parameters), { blueEvenings });
};
const WORLDS: [string, Planet][] = [
  ...PRESETS.map((planet): [string, Planet] => [planet.id, planet]),
  ...Array.from({ length: 320 }, (_, i): [string, Planet] => [`r${i + 1}`, generatePlanet(i + 1)]),
];
/** Every preset, and some of the others, for what takes long. Half of those have dusty evenings. */
const DUSTY = WORLDS.filter(([, planet]) => dustyEvening(lookOf(planet), 0.1) > 0.5);
const SOME = [
  ...WORLDS.slice(0, PRESETS.length),
  ...WORLDS.slice(PRESETS.length).filter((_, i) => i % 23 === 0),
  ...DUSTY.filter((_, i) => i % 6 === 0),
];
const kept = new Map<string, AirTables>();
/** The air of a world in a storm of some depth, worked out once. */
function airOf(look: Look, haze: Medium): AirTables {
  const key = JSON.stringify([look.radius, look.gas, { ...haze, bent: null }]);
  const found = kept.get(key) ?? buildAirTables({ ...look, haze });
  kept.set(key, found);
  return found;
}
/** The same haze, if its dust bent no light. */
const unbent = (haze: Medium): Medium => ({ ...haze, bent: undefined });
const LOW = 0.1;
const SINES = [-0.5, -0.1, -0.01, 0, 0.02, 0.1, 0.25, 0.37, 0.5, 1];
const channels = [0, 1, 2] as const;
const radians = (degrees: number): number => (degrees * Math.PI) / 180;

/** Light of the sky at so many radians above the star, as the picture shows it where `limit` is given. */
function shownAt(look: Look, sine: number, angle: number, depth = 0, limit = Infinity): Rgb {
  const haze = depth > 0 ? hazeIn(look, depth) : look.haze;
  const here = { ...look, haze };
  const tables = airOf(look, haze);
  const { opens } = blueHeart(look, [{ tables, haze }], sine, look.star!.color);
  const seen = skyAbove(here, tables, sine, angle, opens);
  return opens > 0 ? heldBack(seen, opens * heartAt(Math.cos(angle)), limit) : seen;
}

describe('light that bends around fine dust', () => {
  it('gives thin air finer grains than thick air', () => {
    const [mars, maren] = ['mars', 'maren'].map((id) =>
      grainMicrometers(derivePlanet(findPreset(id).parameters)),
    );
    expect(mars).toBeGreaterThan(0.5);
    expect(mars).toBeLessThan(2);
    expect(maren).toBeGreaterThan(mars!);
  });

  it('throws blue closer to the star than red, and loses nothing of either', () => {
    const { forward } = bentAround(1, 1);
    expect(forward[2]).toBeGreaterThan(forward[1]);
    expect(forward[1]).toBeGreaterThan(forward[0]);
    for (const g of forward) {
      let sum = 0;
      const steps = 20_000;
      for (let i = 0; i < steps; i += 1)
        sum += lobe(g, -1 + (2 * (i + 0.5)) / steps) * 2 * Math.PI * (2 / steps);
      expect(sum).toBeCloseTo(1, 2);
    }
  });

  it('opens a far bluer heart around a low star over dust than there was', () => {
    const [on, off] = [lookOf('mars'), lookOf('mars', false)];
    const blue = (look: Look, angle: number): number => {
      const [r, , b] = shownAt(look, LOW, angle);
      return b / r;
    };
    for (const angle of [0.03, 0.06, 0.1])
      expect(blue(on, angle)).toBeGreaterThan(1.2 * blue(off, angle));
  });
});

describe('a blue evening leaves the rest of the picture alone', () => {
  it('has air of its own nowhere: each table is that of today, on every world', () => {
    for (const [name, planet] of WORLDS) {
      const [on, off] = [lookOf(planet), lookOf(planet, false)];
      expect({ ...on, haze: unbent(on.haze) }, name).toEqual(off);
      for (const c of channels)
        for (const cosine of [-1, 0, 0.5, 0.9, 1])
          expect(eveningPhase(on.haze, c, cosine, 0)).toBe(hazePhase(off.haze.forward[c], cosine));
    }
    const [on, off] = [lookOf('mars'), lookOf('mars', false)].map(buildAirTables);
    expect(on).toEqual(off);
  });

  it('never lets the light around a star explode while it crosses the horizon', () => {
    for (const [name, planet] of SOME) {
      const look = lookOf(planet);
      if (!look.star || look.gas.extinction[1] + look.haze.extinction[1] <= 0) continue;
      const tables = airOf(look, look.haze);
      const at = (sine: number): number[] => Object.values(sidesOf(tables, sine)).flat();
      let before = at(-0.05);
      let jump = 0;
      for (let step = 1; step <= 300; step += 1) {
        const now = at(-0.05 + step * 0.0005);
        // Not a number would stay one here.
        jump = now.reduce((most, value, i) => Math.max(most, Math.abs(value - before[i]!)), jump);
        before = now;
      }
      expect(jump, name).toBeLessThan(0.25);
    }
  });

  it('is over where the star stands high, and by night', () => {
    for (const [name, planet] of WORLDS) {
      const look = lookOf(planet);
      for (const sine of [-1, -0.2, -0.15, 0.38, 0.5, 1])
        expect(dustyEvening(look, sine), `${name} ${sine}`).toBe(0);
      let before = 0;
      for (let sine = -0.2; sine <= 0.4; sine += 0.005) {
        const now = dustyEvening(look, sine);
        expect(Math.abs(now - before), `${name} ${sine}`).toBeLessThan(0.1);
        before = now;
      }
    }
  });

  it('ends 50 degrees from the star, in the sky and for an eye that turns away', () => {
    const looks = WORLDS.map(([, planet]) => lookOf(planet)).filter(({ haze }) => haze.bent);
    expect(looks.length).toBeGreaterThan(50);
    for (let degrees = 50; degrees <= 180; degrees += 5) {
      const cosine = Math.cos(radians(degrees + 1e-6));
      expect(closedForHeart(1, cosine)).toBe(1);
      expect(heldBack([9, 9, 9], heartAt(cosine), 0.1)).toEqual([9, 9, 9]);
      for (const { haze } of looks)
        for (const c of channels)
          expect(eveningPhase(haze, c, cosine, 1)).toBe(hazePhase(haze.forward[c], cosine));
    }
    // Nobody may see the eye pump: a turn by one degree changes it by less than 3 percent, and only one way.
    for (let degrees = 0; degrees < 60; degrees += 1) {
      const [now, next] = [degrees, degrees + 1].map((d) =>
        closedForHeart(1, Math.cos(radians(d))),
      ) as [number, number];
      expect(next).toBeGreaterThanOrEqual(now);
      expect(next / now).toBeLessThan(1.03);
    }
  });

  it('leaves the golden land of a loved evening as light as it is, toward the star as well', () => {
    const look = lookOf(generatePlanet(123));
    const airs = [{ tables: airOf(look, look.haze), haze: look.haze }];
    const hearts = [0.06, 0.087, LOW].map((sine) => blueHeart(look, airs, sine, look.star!.color));
    expect(Math.max(...hearts.map(({ closes }) => closes))).toBeLessThan(0.02);
    // And still there is a heart, or this says nothing.
    expect(hearts[1]!.opens).toBeGreaterThan(0.3);
  });

  it('changes nothing where gas lies deeper than dust, or where there is hardly any dust', () => {
    let clean = 0;
    let dusty = 0;
    for (const [name, planet] of WORLDS) {
      const look = lookOf(planet);
      const { haze, gas } = look;
      const dust = (haze.bent?.dust ?? 0) * haze.extinction[1] * haze.scaleHeight;
      if (dust < 0.02 || gas.extinction[1] * gas.scaleHeight >= dust) {
        clean += 1;
        for (const sine of SINES) expect(dustyEvening(look, sine), `${name} ${sine}`).toBe(0);
      } else if (dustyEvening(look, LOW) > 0.5) dusty += 1;
    }
    // Both kinds of worlds have to be there, or this says nothing.
    expect(clean).toBeGreaterThan(50);
    expect(dusty).toBeGreaterThan(20);
  });
});

describe('a storm of dust', () => {
  it('swallows the star at every depth from 1 on, as it does without the switch', () => {
    for (const [name, planet] of WORLDS) {
      const [on, off] = [lookOf(planet), lookOf(planet, false)];
      for (const depth of [1, 2, 4]) {
        const haze = hazeIn(on, depth);
        expect(haze.bent?.dust ?? 0, `${name} ${depth}`).toBe(0);
        expect(unbent(haze), name).toEqual(unbent(hazeIn(off, depth)));
      }
    }
    for (const angle of [0.02, 0.1, 0.5])
      for (const depth of [1, 2, 4])
        expect(shownAt(lookOf('mars'), LOW, angle, depth, 0.1)).toEqual(
          shownAt(lookOf('mars', false), LOW, angle, depth),
        );
  });

  it('takes the heart away little by little while it rises', () => {
    const look = lookOf('mars');
    let before = dustyEvening(look, LOW);
    for (let depth = 0.05; depth <= 1.2; depth += 0.05) {
      const now = dustyEvening({ ...look, haze: hazeIn(look, depth) }, LOW);
      expect(now).toBeLessThanOrEqual(before);
      expect(before - now).toBeLessThan(0.12);
      before = now;
    }
    expect(before).toBe(0);
  });
});

describe('the glow around the star', () => {
  it('grows toward the star without a ring, and stays bluest there, on every dusty world', () => {
    const angles = [0.02, 0.05, 0.1, 0.16, 0.25, 0.35, 0.5, 0.65, 0.8];
    let seen = 0;
    for (const [name, planet] of SOME) {
      const look = lookOf(planet);
      if (!look.star || dustyEvening(look, LOW) < 0.5) continue;
      seen += 1;
      const off = lookOf(planet, false);
      const now = angles.map((angle) => shownAt(look, LOW, angle, 0, 0.1));
      const before = angles.map((angle) => shownAt(off, LOW, angle));
      const bright = (light: Rgb): number => Math.max(...light);
      for (let i = 1; i < angles.length; i += 1) {
        // Nothing gets darker toward the star that was not darker there already.
        const falls = bright(now[i]!) / bright(now[i - 1]!);
        const fell = bright(before[i]!) / bright(before[i - 1]!);
        expect(falls, `${name} ${angles[i]}`).toBeLessThan(Math.max(fell, 1) + 0.02);
      }
    }
    expect(seen).toBeGreaterThan(8);
  });

  it('never outshines the disc of the star where a heart opens', () => {
    let seen = 0;
    // The last three have red stars, whose discs already look dull in today's glow.
    const worlds = [...SOME, ...WORLDS.filter(([name]) => ['r123', 'r143', 'r305'].includes(name))];
    for (const [name, planet] of worlds)
      for (const sine of [0.02, 0.05, LOW, 0.2]) {
        const look = lookOf(planet);
        if (!look.star) continue;
        const tables = airOf(look, look.haze);
        const { opens, closes } = blueHeart(look, [{ tables, ...look }], sine, look.star.color);
        if (opens <= 0) continue;
        seen += 1;
        const { direct, sky } = lightAtSite(look, tables, look.floatHeight, sine);
        // About what the eye does there: land in the light of a low star is a twentieth of white.
        const land = luminance(direct) * 0.14 + luminance(sky);
        const exposure = ((0.05 * Math.PI) / (0.3 * land)) * closedForHeart(closes, 1);
        const shines = (share: number, limit: number): number => {
          const glow = skyAbove(look, tables, sine, 0.03, share).map(
            (c, i) => c * look.star!.color[i]! * exposure,
          ) as unknown as Rgb;
          const held = share > 0 ? heldBack(glow, share, limit) : glow;
          // See `company.ts` for how bright the disc is.
          const disc = held.map(
            (c, i) => c + (90 / Math.PI) * direct[i]! * look.star!.color[i]! * exposure,
          ) as unknown as Rgb;
          const development = {
            contrast: 1.3,
            colorfulness: 1.2,
            pivot: 0.1,
            shade: shadeBeside(look.star!.color),
          };
          return luminance(develop(disc, development)) - luminance(develop(held, development));
        };
        // There it may not get worse by more than 2 steps of 255, which nobody can see.
        expect(shines(opens, HEART_SHOWN), `${name} ${sine}`).toBeGreaterThan(
          Math.min(0, shines(0, 1)) - 2,
        );
      }
    expect(seen).toBeGreaterThan(30);
  });
});

it('is off without its switch', () => {
  const look = lookOf('mars', false);
  expect(look.haze.bent).toBeUndefined();
  expect(dustyEvening(look, LOW)).toBe(0);
});
