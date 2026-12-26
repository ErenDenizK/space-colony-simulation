import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { Tone } from '../../src/app/frost/globe-tone.ts';
import type { LabShot } from '../../src/app/lab.ts';
import { PRESETS } from '../../src/core/planet/presets.ts';
import { derivePlanet } from '../../src/core/planet/physics.ts';
import { develop, encode, fromOrbit } from '../../src/view/develop.ts';
import { createLook, type Rgb } from '../../src/view/look.ts';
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

/**
 * The worlds that do not look like a photograph yet. This is a list of faults, not a goal: whoever
 * mends the light from space takes worlds out of it, and nothing may be added.
 */
const WRONG_TODAY: Record<string, string[]> = {
  maren: ['the sea is pale'],
  'trappist-1e': ['no cloud is brighter than the land'],
  r22: ['no cloud is brighter than the land'],
};

describe('light from space', () => {
  it('leaves sea darker than land and land darker than thick clouds, but for the known faults', () => {
    const wrong: Record<string, string[]> = {};
    for (const name of WORLDS) {
      const complaints = complaintsAbout(seenFromOrbit(planetNamed(name), HIGH_STAR));
      if (complaints.length > 0) wrong[name] = complaints;
    }
    expect(wrong).toEqual(WRONG_TODAY);
  });

  it('has a surface or a deck of clouds to look at on every world', () => {
    for (const { id } of PRESETS) {
      const { sea, land } = seenFromOrbit(planetNamed(id), HIGH_STAR);
      expect(sea ?? land, id).not.toBeNull();
    }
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
