import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { Tone } from '../../src/app/frost/globe-tone.ts';
import type { LabShot } from '../../src/app/lab.ts';
import type { Planet } from '../../src/core/planet/parameters.ts';
import { PRESETS } from '../../src/core/planet/presets.ts';
import { derivePlanet, lightThrough } from '../../src/core/planet/physics.ts';
import { buildAirTables } from '../../src/view/air.ts';
import {
  BEAM,
  cloudDepthAt,
  cloudGrowth,
  HALFWAY,
  LEAST_GROWTH,
  litShare,
  ROUGHNESS,
  TATTERED,
  THICKEST,
} from '../../src/view/clouds.ts';
import { develop, encode, fromOrbit, weigh } from '../../src/view/develop.ts';
import {
  brightestOf,
  exposureInSpace,
  meanOf,
  openedFor,
  starlightInSpace,
} from '../../src/view/exposure.ts';
import { createLook, type Look, type Rgb } from '../../src/view/look.ts';
import { AIR, CLOUDS } from '../../src/view/shaders/air.ts';
import { DEVELOP_FRAGMENT } from '../../src/view/shaders/passes.ts';
import {
  complaintsAbout,
  linearOf,
  luminance,
  planetNamed,
  seenFromOrbit,
  type Seen,
} from '../../tools/look/from-orbit.ts';
import { count, rimOf, sineIn, type Picture } from '../../tools/look/picture.ts';

const WORLDS = [
  ...PRESETS.map(({ id }) => id),
  ...Array.from({ length: 30 }, (_, i) => `r${i + 1}`),
];
/** Kept, because the air of each takes a while to work out. */
const worlds = new Map(WORLDS.map((name) => [name, planetNamed(name)]));
const worldNamed = (name: string): Planet => worlds.get(name) ?? planetNamed(name);

/** About noon, where the numbers for a photograph from space were chosen. */
const HIGH_STAR = 0.88;

/** Brightest that the largest surface of a world may look, from 0 to 255. */
const MOST_EVEN = 212;

const lookOf = (name: string): Look => {
  const planet = worldNamed(name);
  return createLook(planet, derivePlanet(planet.parameters));
};

/** Mean share of the land that lies under snow, over the lit side. */
const snowShare = (name: string): number => {
  const { snow } = lookOf(name).climate;
  const lit = Array.from(snow).slice(
    worldNamed(name).parameters.tidallyLocked ? snow.length >> 1 : 0,
  );
  return lit.reduce((sum, one) => sum + one, 0) / lit.length;
};

describe('light from space', () => {
  it('leaves sea darker than land and land darker than thick clouds', () => {
    const wrong: Record<string, string[]> = {};
    for (const name of WORLDS) {
      const complaints = complaintsAbout(seenFromOrbit(worldNamed(name), HIGH_STAR));
      if (complaints.length > 0) wrong[name] = complaints;
    }
    expect(wrong).toEqual({});
  });

  it('keeps that order under a star of any height', () => {
    const wrong: string[] = [];
    for (const sine of [0.2, 0.4, 0.6, 1])
      for (const name of WORLDS)
        for (const complaint of complaintsAbout(seenFromOrbit(worldNamed(name), sine)))
          wrong.push(`${name} at ${sine}: ${complaint}`);
    // Dry ground sends more light straight back to a star right above it than at any other height,
    // and the ice below these thin clouds is as pale as they are.
    expect(wrong).toEqual(['r22 at 1: no cloud is brighter than the land']);
  });

  it('leaves room above the largest surface of a world', () => {
    for (const name of WORLDS) {
      const { sea, ice, land, snow, clouds, shares } = seenFromOrbit(worldNamed(name), HIGH_STAR);
      const share = snow ? snowShare(name) : 0;
      const kinds: [Seen | null | undefined, number][] = [
        [sea, shares.sea],
        [ice, shares.ice],
        [land, shares.land * (1 - share)],
        [snow, shares.land * share],
        [clouds?.[1], shares.clouds],
      ];
      const [largest] = kinds
        .filter(([seen]) => seen)
        .sort(([, a], [, b]) => b - a)
        .map(([seen]) => seen!);
      // On nearly white ground, craters and clouds could no longer be told from it.
      if (largest) expect(luminance(largest.codes), name).toBeLessThan(MOST_EVEN);
    }
  });

  it('has a surface or a deck of clouds to look at on every world', () => {
    for (const { id } of PRESETS) {
      const { sea, land } = seenFromOrbit(worldNamed(id), HIGH_STAR);
      expect(sea ?? land, id).not.toBeNull();
    }
  });
});

describe('the depth of the clouds', () => {
  const sentBack = (depth: number): number => 1 - lightThrough(0, depth, 2 / 3);

  it('grows from their edge to their core', () => {
    const depths = Array.from({ length: 21 }, (_, i) => cloudDepthAt(i / 20, 1.5));
    expect(depths[0]).toBe(0);
    for (let i = 1; i < depths.length; i += 1) expect(depths[i]).toBeGreaterThan(depths[i - 1]!);
  });

  it('sends back what the simulation counts for the whole sky', () => {
    for (const name of WORLDS) {
      const { coverage, opticalDepth } = lookOf(name).cloud;
      if (coverage <= 0.012) continue;
      const growth = cloudGrowth({ coverage, opticalDepth });
      // The thickest cloud cannot send back all the light that such a sky does.
      if (growth === LEAST_GROWTH) continue;
      let sum = 0;
      for (let i = 0; i < 400; i += 1) sum += sentBack(cloudDepthAt((i + 0.5) / 400, growth)) / 400;
      expect(coverage * sum, name).toBeCloseTo(sentBack(coverage * opticalDepth), 2);
    }
  });

  it('is the same on the card', () => {
    // Without haze, `lightThrough` is what `cloudThrough` in the shader works out.
    const onCard = (depth: number, sine: number): number => {
      const d = 0.15 * depth;
      const s = 2 / 3;
      return (s + sine + (s - sine) * Math.exp(-Math.min(d / sine, 60))) / (4 / 3 + d);
    };
    expect(CLOUDS).toContain(
      '(2.0 / 3.0 + s + (2.0 / 3.0 - s) * exp(-min(d / s, 60.0))) / (4.0 / 3.0 + d)',
    );
    for (const depth of [0.3, 3, 17, 120])
      for (const sine of [0.1, 0.6, 1])
        expect(onCard(depth, sine)).toBeCloseTo(lightThrough(0, depth, sine), 6);
  });

  it('grows on the card as it does here', () => {
    expect(AIR).toContain(`float back = ${THICKEST} * pow(clamp(place, 0.0, 1.0), uCloudGrowth);`);
    expect(AIR).toContain(`${HALFWAY.toFixed(4)} * back / (1.0 - back);`);
    const onCard = (place: number, growth: number): number => {
      const back = THICKEST * Math.pow(place, growth);
      return (HALFWAY * back) / (1 - back);
    };
    for (const growth of [0.15, 0.57, 1.5])
      for (const place of [0, 0.3, 0.7, 1])
        expect(cloudDepthAt(place, growth)).toBeCloseTo(onCard(place, growth), 6);
    expect(AIR).toContain(`const float BEAM = ${BEAM};`);
    expect(AIR).toContain(`const float TATTERED = ${TATTERED};`);
  });

  it('lights a side that faces a low star more than a level top', () => {
    expect(AIR).toContain(
      '(sine + facing * sqrt(max(1.0 - sine * sine, 0.0))) / sqrt(1.0 + facing * facing)',
    );
    expect(AIR).toContain(`0.5 * (falls + sqrt(falls * falls + ${ROUGHNESS}))`);
    expect(litShare(0.2, 0.8)).toBeGreaterThan(2 * litShare(0.2, 0));
    expect(litShare(0.2, -0.8)).toBeLessThan(0.5 * litShare(0.2, 0));
    // Under a star straight above, level tops get the most.
    expect(litShare(1, 0.8)).toBeLessThan(litShare(1, 0));
  });
});

describe('the eye in orbit', () => {
  const whites = WORLDS.filter((name) => lookOf(name).star).map((name) => {
    const look = lookOf(name);
    const locked = worldNamed(name).parameters.tidallyLocked;
    const light = weigh(...starlightInSpace(look)) * exposureInSpace(look, locked);
    return {
      name,
      white: light / Math.PI,
      brightest: brightestOf(look, locked),
      mean: meanOf(look, locked),
    };
  });
  /** Worlds that are so bright all over that the eye closes further for them. */
  const even = whites.filter(({ white, mean }) => Math.abs(white * mean - 0.42) < 1e-6);

  it('opens for the brightest thing, and a little further for a dark world', () => {
    const others = whites
      .filter((one) => !even.includes(one))
      .sort((a, b) => a.brightest - b.brightest);
    expect(others.length).toBeGreaterThan(5);
    others.forEach(({ name, brightest, white }, i) => {
      expect(white, name).toBeGreaterThan(1);
      expect(white, name).toBeLessThan(2.2);
      if (i === 0) return;
      const darker = others[i - 1]!;
      // Darker worlds are shown brighter than they are, but they stay darker than bright ones.
      if (brightest > darker.brightest + 1e-6) expect(white, name).toBeLessThan(darker.white);
      expect(white * brightest).toBeGreaterThanOrEqual(darker.white * darker.brightest - 1e-9);
    });
  });

  it('closes further for a world that is bright all over', () => {
    for (const { name, white, mean } of whites)
      expect(white * mean, name).toBeLessThan(0.42 + 1e-6);
    // Snow without a cloud, which is what this is for.
    expect(even.map(({ name }) => name)).toEqual(expect.arrayContaining(['r5', 'r7']));
    expect(even.map(({ name }) => name)).not.toContain('maren');
  });

  it('opens for a low star, by less than the light that is missing', () => {
    expect(openedFor(1)).toBe(1);
    let before = 1;
    for (let sine = 0.95; sine > 0.05; sine -= 0.05) {
      const opened = openedFor(sine);
      expect(opened).toBeGreaterThanOrEqual(before);
      expect(opened * sine).toBeLessThan(openedFor(sine + 0.05) * (sine + 0.05));
      before = opened;
    }
    expect(openedFor(-1)).toBeCloseTo(Math.SQRT2, 9);
  });

  it('stays as it is where no star shines', () => {
    expect(exposureInSpace(lookOf('starless'), false)).toBe(1);
  });
});

describe('the air over a dark sea', () => {
  it('gets less light than over land', () => {
    const { scatter, scatterOverDark } = buildAirTables(lookOf('maren'));
    let [land, dark] = [0, 0];
    scatter.data.forEach((light, i) => {
      if (i % 4 === 3) return;
      land += light;
      dark += scatterOverDark.data[i]!;
      expect(scatterOverDark.data[i]!).toBeLessThanOrEqual(light + 1e-6);
    });
    expect(dark).toBeLessThan(0.8 * land);
  });
});

describe('the curve of the picture', () => {
  it('has the numbers of the shader', () => {
    for (const line of [
      'dot(color, vec3(0.25, 0.6, 0.15))',
      'max(mix(vec3(light), color, uColorfulness), color * 0.55)',
      'pow(max(light, 1e-5) / uPivot, uContrast - 1.0)',
      'smoothstep(-1.2, 1.4, log2(max(light, 1e-5) / uPivot))',
      'peak < 0.5 ? peak : 0.5 + 0.5 * (peak - 0.5) / (peak + 0.05)',
      'mix(c, 1.0 - exp(-c * 1.15), smoothstep(0.35, 0.9, c))',
      'smoothstep(0.55, 6.0, peak)',
      'mix(kept, vec3(mapped), over * 0.42) * 0.75 + min(each, vec3(1.0)) * 0.25',
    ])
      expect(DEVELOP_FRAGMENT).toContain(line);
  });

  it('gives the planet in the interface the same colors', () => {
    const planet = worldNamed('maren');
    const look = createLook(planet, derivePlanet(planet.parameters));
    const tone = new Tone(look);
    for (const light of [
      [0.04, 0.07, 0.12],
      [0.3, 0.25, 0.18],
      [0.9, 0.85, 0.8],
      [2.5, 2.2, 1.8],
    ] as Rgb[]) {
      tone.develop(...light);
      const codes = develop(light, fromOrbit(look.star!.color));
      [tone.red, tone.green, tone.blue].forEach((code, c) => {
        expect(Math.abs(code - codes[c]!)).toBeLessThan(1);
      });
    }
  });

  it('can be read backward from light to codes', () => {
    for (const value of [0, 0.002, 0.1, 0.5, 1]) {
      const code = encode(value);
      expect(linearOf([code, code, code])[1]).toBeCloseTo(value, 3);
    }
  });
});

describe('the numbers of a drawn picture', () => {
  /** A picture with a color for each pixel. */
  const paint = (width: number, height: number, color: (x: number, y: number) => Rgb): Picture => ({
    width,
    height,
    codes: Uint8Array.from({ length: width * height * 3 }, (_, i) => {
      const at = Math.floor(i / 3);
      return color(at % width, Math.floor(at / width))[(i % 3) as 0 | 1 | 2];
    }),
  });

  it('tell sea, land, and cloud apart', () => {
    const kinds: Rgb[] = [
      [100, 130, 165],
      [225, 205, 170],
      [228, 222, 214],
      [2, 3, 6],
    ];
    const picture = paint(80, 20, (x) => kinds[Math.floor(x / 20)]!);
    expect(count(picture, 'sea')).toMatchObject({ pixels: 400, median: kinds[0], change: 0 });
    expect(count(picture, 'land')).toMatchObject({ pixels: 400, median: kinds[1] });
    expect(count(picture, 'cloud')).toMatchObject({ pixels: 400, median: kinds[2] });
    expect(count(picture, 'sea', [20, 0, 60, 20])).toBeNull();
    const striped = paint(40, 20, (x) => (x % 2 ? [200, 200, 200] : [210, 210, 210]));
    // Half of the neighbors lie side by side, the others above each other.
    expect(count(striped, null)!.change).toBeCloseTo((10 * 39 * 20) / (39 * 20 + 40 * 19), 3);
  });

  it('find the ground in the middle and the width of the air', () => {
    // Straight above the town, the star stands as high as there.
    const above: NonNullable<LabShot['space']> = {
      radii: 3,
      height: 89.9,
      fromStar: 0,
      toMiddle: 1,
      fov: 60,
      shift: [0, 0],
    };
    const size = 300;
    const picture = paint(size, size, (x, y) => {
      const lens = Math.tan(Math.PI / 6) / (size / 2);
      const off = Math.atan(Math.hypot(x + 0.5 - size / 2, y + 0.5 - size / 2) * lens);
      return 4 * Math.sin(off) < 1.1 ? [40, 60, 90] : [0, 0, 0];
    });
    expect(sineIn(picture, above, 0.6)).toBeCloseTo(0.6, 2);
    expect(rimOf(picture, above)).toBeGreaterThan(0.085);
    expect(rimOf(picture, above)).toBeLessThan(0.11);
  });
});

describe('the views from space', () => {
  interface View {
    name: string;
    space?: { radii: number };
    rest?: boolean;
  }
  const jobs = JSON.parse(
    readFileSync(new URL('../../tools/look/space.json', import.meta.url), 'utf8'),
  ) as { load: { planet: string }; shots: View[] }[];
  const views = jobs.flatMap(({ load, shots }) => shots.map((shot) => ({ load, ...shot })));

  it('have names of their own and keep the ground in view as well', () => {
    expect(new Set(views.map(({ name }) => name)).size).toBe(views.length);
    for (const world of new Set(views.map(({ load }) => load.planet)))
      expect(
        views.some(({ load, rest }) => load.planet === world && rest),
        world,
      ).toBe(true);
  });

  it('have areas by hand that name a drawn view', () => {
    const areas = JSON.parse(
      readFileSync(new URL('../../tools/look/space-areas.json', import.meta.url), 'utf8'),
    ) as object;
    const names = views.map(({ name }) => name);
    for (const name of Object.keys(areas)) expect(names).toContain(name);
  });
});
