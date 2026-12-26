import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { Tone } from '../../src/app/frost/globe-tone.ts';
import type { LabShot } from '../../src/app/lab.ts';
import { PRESETS } from '../../src/core/planet/presets.ts';
import { derivePlanet, lightThrough } from '../../src/core/planet/physics.ts';
import { buildAirTables } from '../../src/view/air.ts';
import { cloudCore, cloudDepthAt } from '../../src/view/clouds.ts';
import { develop, encode, fromOrbit, weigh } from '../../src/view/develop.ts';
import { brightestOf, exposureInSpace, starlightInSpace } from '../../src/view/exposure.ts';
import { createLook, type Look, type Rgb } from '../../src/view/look.ts';
import { CLOUDS } from '../../src/view/shaders/air.ts';
import { DEVELOP_FRAGMENT } from '../../src/view/shaders/passes.ts';
import {
  complaintsAbout,
  linearOf,
  planetNamed,
  seenFromOrbit,
} from '../../tools/look/from-orbit.ts';
import { count, rimOf, sineIn, type Picture } from '../../tools/look/picture.ts';

/** About noon, where the numbers for a photograph from space were chosen. */
const HIGH_STAR = 0.88;
const WORLDS = [
  ...PRESETS.map(({ id }) => id),
  ...Array.from({ length: 30 }, (_, i) => `r${i + 1}`),
];

const lookOf = (name: string): Look => {
  const planet = planetNamed(name);
  return createLook(planet, derivePlanet(planet.parameters));
};

describe('light from space', () => {
  it('leaves sea darker than land and land darker than thick clouds', () => {
    const wrong: Record<string, string[]> = {};
    for (const name of WORLDS) {
      const complaints = complaintsAbout(seenFromOrbit(planetNamed(name), HIGH_STAR));
      if (complaints.length > 0) wrong[name] = complaints;
    }
    expect(wrong).toEqual({});
  });

  it('has a surface or a deck of clouds to look at on every world', () => {
    for (const { id } of PRESETS) {
      const { sea, land } = seenFromOrbit(planetNamed(id), HIGH_STAR);
      expect(sea ?? land, id).not.toBeNull();
    }
  });
});

describe('the depth of the clouds', () => {
  const sentBack = (depth: number): number => 1 - lightThrough(0, depth, 0.6);

  it('grows from their edge to their core', () => {
    const depths = Array.from({ length: 21 }, (_, i) => cloudDepthAt(i / 20, 17));
    expect(depths[0]).toBe(0);
    for (let i = 1; i < depths.length; i += 1) expect(depths[i]).toBeGreaterThan(depths[i - 1]!);
  });

  it('sends back what the simulation counts for the whole sky', () => {
    for (const name of WORLDS) {
      const { coverage, opticalDepth } = lookOf(name).cloud;
      if (coverage <= 0.012) continue;
      const core = cloudCore({ coverage, opticalDepth });
      let sum = 0;
      for (let i = 0; i < 400; i += 1) sum += sentBack(cloudDepthAt((i + 0.5) / 400, core)) / 400;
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
});

describe('the eye in orbit', () => {
  it('opens for the brightest thing, and a little further for a dark world', () => {
    const whites = WORLDS.map(lookOf)
      .filter(({ star }) => star)
      .map((look) => {
        const brightest = brightestOf(look, false);
        const light = weigh(...starlightInSpace(look)) * exposureInSpace(look, false);
        return { brightest, white: light / Math.PI };
      })
      .sort((a, b) => a.brightest - b.brightest);
    whites.forEach(({ brightest, white }, i) => {
      expect(white).toBeGreaterThan(1);
      expect(white).toBeLessThan(2.2);
      // Darker worlds are shown brighter than they are, but they stay darker than bright ones.
      if (i === 0) return;
      expect(white).toBeLessThanOrEqual(whites[i - 1]!.white + 1e-9);
      expect(white * brightest).toBeGreaterThanOrEqual(
        whites[i - 1]!.white * whites[i - 1]!.brightest - 1e-9,
      );
    });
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
    const planet = planetNamed('maren');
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
