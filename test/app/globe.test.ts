import { afterEach, describe, expect, it, vi } from 'vitest';
import { eyeOver, likelySide, seenFrom, starOver } from '../../src/app/frost/globe-eye.ts';
import { GlobeAir } from '../../src/app/frost/globe-air.ts';
import { Globe } from '../../src/app/frost/globe.ts';
import { groundUnder } from '../../src/app/frost/globe-ground.ts';
import { GlobePicture } from '../../src/app/frost/globe-picture.ts';
import { generatePlanet } from '../../src/core/planet/generate.ts';
import { PARAMETER_DEFINITIONS, type Planet } from '../../src/core/planet/parameters.ts';
import { derivePlanet } from '../../src/core/planet/physics.ts';
import { PRESETS, findPreset } from '../../src/core/planet/presets.ts';
import { createLook } from '../../src/view/look.ts';
import type { Vector } from '../../src/view/terrain.ts';
import { Work } from '../../src/view/work.ts';

/** A globe of 44 pixels on a screen with two pixels for each. */
const PIXELS = 88;
const EVENING = 0.72;
/** Sines and roots that a processor finds in about 6 milliseconds. */
const STEADY_WORK = 400_000;
/** Lava, a sea, craters, ice, darkness, smog: planets of the generator that have little in common. */
const IMAGINED = [1, 9, 25, 27, 29, 32, 45, 49];

function starAt(planet: Planet, clock: number, site: Vector): Vector | null {
  const facts = derivePlanet(planet.parameters);
  return facts.star ? starOver(site, planet.parameters, facts, clock) : null;
}

function draw(
  planet: Planet,
  clock = EVENING,
  { pixels = PIXELS, side = likelySide(planet.parameters) } = {},
): Uint8ClampedArray {
  const look = createLook(planet, derivePlanet(planet.parameters));
  const picture = new GlobePicture(look, planet.parameters, side, pixels);
  picture.light(starAt(planet, clock, side.site));
  return picture.data;
}

/** Mean of red, green, and blue at a place, from -1 to 1 to the right and upward. */
function brightness(data: Uint8ClampedArray, x: number, y: number, around = 3): number {
  const pixels = Math.sqrt(data.length / 4);
  let sum = 0;
  let count = 0;
  for (let dy = -around; dy <= around; dy += 1)
    for (let dx = -around; dx <= around; dx += 1) {
      const column = Math.round((x * 0.5 + 0.5) * pixels) + dx;
      const row = Math.round((0.5 - y * 0.5) * pixels) + dy;
      const at = (row * pixels + column) * 4;
      sum += data[at]! + data[at + 1]! + data[at + 2]!;
      count += 3;
    }
  return sum / count;
}

/** Mean difference between two pictures of the same size, from 0 to 255. */
function difference(a: Uint8ClampedArray, b: Uint8ClampedArray): number {
  let sum = 0;
  for (let i = 0; i < a.length; i += 1) sum += Math.abs(a[i]! - b[i]!);
  return sum / a.length;
}

const planets = [...PRESETS, ...IMAGINED.map(generatePlanet)];

describe('the planet instead of an icon', () => {
  it('is the same every time', () => {
    for (const planet of [findPreset('maren'), generatePlanet(27)])
      expect(draw(planet)).toEqual(draw(planet));
  });

  it('forgets the hour that it showed before', () => {
    const planet = findPreset('maren');
    const side = likelySide(planet.parameters);
    const look = createLook(planet, derivePlanet(planet.parameters));
    const picture = new GlobePicture(look, planet.parameters, side, PIXELS);
    for (const clock of [0, 0.3, EVENING]) picture.light(starAt(planet, clock, side.site));
    expect(picture.data).toEqual(draw(planet));
  });

  it('fills a disc, and hides nothing outside of it', () => {
    for (const planet of planets)
      for (const pixels of [40, PIXELS]) {
        const data = draw(planet, EVENING, { pixels });
        const alphaAt = (row: number, column: number): number =>
          data[(row * pixels + column) * 4 + 3]!;
        expect(alphaAt(pixels / 2, pixels / 2), planet.id).toBe(255);
        for (let i = 0; i < pixels; i += 1)
          for (const edge of [alphaAt(0, i), alphaAt(i, 0), alphaAt(pixels - 1, i)])
            expect(edge, planet.id).toBeLessThan(130);
        expect(alphaAt(2, 2)).toBe(0);
      }
  });

  it('goes over into its background without steps', () => {
    // Without air, only the edge of the disc is there to be smooth.
    const data = draw(generatePlanet(27));
    const partly = [];
    for (let at = 3; at < data.length; at += 4)
      if (data[at]! > 0 && data[at]! < 255) partly.push(data[at]!);
    expect(partly.length).toBeGreaterThan(PIXELS * 1.5);
    expect(new Set(partly).size).toBeGreaterThan(20);
  });

  it('never works with numbers that are none, even at the ends of all sliders', () => {
    const isSound = (values: Iterable<number>): boolean => {
      for (const value of values) if (!Number.isFinite(value) || value < -1e-3) return false;
      return true;
    };
    const check = (planet: Planet, name: string): void => {
      const { parameters } = planet;
      const look = createLook(planet, derivePlanet(parameters));
      const air = new GlobeAir(look);
      expect(isSound(air.direct) && isSound(air.sky), name).toBe(true);
      for (const ways of [air.overGround, air.overClouds, air.beside])
        expect(isSound(air.glowOf(ways, 0.4, [1, 1, 1])) && isSound(ways.kept), name).toBe(true);
      const eye = eyeOver(likelySide(parameters).site, parameters);
      const ground = groundUnder(look, parameters, 0, eye, 40, 18);
      expect(isSound(ground.colors) && isSound(ground.heat) && isSound(ground.water), name).toBe(
        true,
      );
      expect(ground.normals.every(Number.isFinite), name).toBe(true);
      if (ground.clouds) expect(ground.clouds.normals.every(Number.isFinite), name).toBe(true);
    };
    for (const planet of planets) check(planet, planet.id);
    for (const base of [findPreset('mars'), findPreset('maren')])
      for (const { key, minimum, maximum } of PARAMETER_DEFINITIONS) {
        if (typeof base.parameters[key] !== 'number') continue;
        for (const value of [minimum, maximum])
          check(
            { ...base, parameters: { ...base.parameters, [key]: value } },
            `${base.id}, ${key} ${value}`,
          );
      }
  });

  it('shows worlds that differ from each other', () => {
    const pictures = planets.map((planet) => draw(planet));
    // Two dry worlds of the same rust. The eye opens for what the ground sends back, so a nearer star
    // no longer makes one of them brighter, and little is left that tells them apart.
    const alike = new Set(['mars, random-9']);
    for (const [i, one] of pictures.entries())
      for (const [j, other] of pictures.entries())
        if (i < j) {
          const pair = `${planets[i]!.id}, ${planets[j]!.id}`;
          expect(difference(one, other), pair).toBeGreaterThan(alike.has(pair) ? 3 : 4);
        }
  });

  it('is darker on the night side, at every hour', () => {
    for (const planet of planets) {
      const { site } = likelySide(planet.parameters);
      const eye = eyeOver(site, planet.parameters);
      for (const clock of [0.25, 0.4, EVENING, 0.85]) {
        const star = starAt(planet, clock, site);
        if (!star) continue;
        const [x, y] = seenFrom(eye, star);
        const away = Math.hypot(x, y);
        // Near noon the star stands behind the eye, and no night is in view.
        if (away < 0.6) continue;
        const [dx, dy] = [(0.72 * x) / away, (0.72 * y) / away];
        const data = draw(planet, clock);
        expect(brightness(data, dx, dy), `${planet.id} at ${clock.toFixed(2)}`).toBeGreaterThan(
          2.5 * brightness(data, -dx, -dy),
        );
      }
    }
  });

  it('leaves a crescent at midnight', () => {
    for (const id of ['mars', 'titan', 'maren', 'undine']) {
      const data = draw(findPreset(id), 0);
      let brightest = 0;
      for (let at = 0; at < data.length; at += 4)
        brightest = Math.max(brightest, (data[at]! + data[at + 1]!) / 2);
      expect(brightest, id).toBeGreaterThan(110);
      expect(brightness(data, 0, 0), id).toBeLessThan(40);
    }
  });

  it('can be seen without any star, though it is nearly dark', () => {
    const data = draw(findPreset('starless'));
    expect(brightness(data, -0.45, 0.35)).toBeGreaterThan(35);
    expect(brightness(data, -0.45, 0.35)).toBeLessThan(110);
    expect(brightness(data, 0.5, -0.5)).toBeLessThan(25);
    expect(draw(findPreset('starless'), 0.1)).toEqual(data);
  });

  it('has the colors of its world', () => {
    const colorOf = (id: string, x: number, y: number): number[] => {
      const data = draw(findPreset(id), 0.5);
      const at =
        (Math.round((0.5 - y / 2) * PIXELS) * PIXELS + Math.round((0.5 + x / 2) * PIXELS)) * 4;
      return [...data.slice(at, at + 3)];
    };
    const [marsRed, , marsBlue] = colorOf('mars', 0, 0);
    expect(marsRed).toBeGreaterThan(1.4 * marsBlue!);
    const [titanRed, titanGreen, titanBlue] = colorOf('titan', 0, 0);
    expect(titanRed).toBeGreaterThan(titanGreen!);
    expect(titanGreen).toBeGreaterThan(1.3 * titanBlue!);
    // The rim of air over a sea is blue on the lit side.
    const [red, , blue] = colorOf('undine', 0, -0.965);
    expect(blue).toBeGreaterThan(red! + 20);
  });

  it('turns to the settlement once somebody knows where it lies', () => {
    const planet = findPreset('maren');
    const latitude = (planet.parameters.siteAngleDegrees * Math.PI) / 180;
    const site: Vector = [-Math.cos(latitude), Math.sin(latitude), 0];
    const eye = eyeOver(site, planet.parameters);
    expect(seenFrom(eye, site)[2]).toBeGreaterThan(0.85);
    const known = draw(planet, EVENING, { side: { site, cloudTurn: 0 } });
    expect(difference(known, draw(planet))).toBeGreaterThan(4);
    // The same coasts under other weather.
    const later = draw(planet, EVENING, { side: { site, cloudTurn: 2 } });
    expect(difference(known, later)).toBeGreaterThan(2);
  });

  it('takes little time', () => {
    const planet = findPreset('maren');
    const { parameters } = planet;
    const facts = derivePlanet(parameters);
    const side = likelySide(parameters);
    /** The fastest of many runs, in milliseconds. */
    const fastest = (runs: number, work: (run: number) => void): number => {
      let best = Infinity;
      for (let run = 0; run < runs; run += 1) {
        const start = performance.now();
        work(run);
        best = Math.min(best, performance.now() - start);
      }
      return best;
    };
    let picture = new GlobePicture(createLook(planet, facts), parameters, side, PIXELS);
    // A machine that also does other things is slower at everything. So the measure is not a clock
    // but some work that is always the same: it takes about 6 milliseconds where nothing else runs.
    let sum = 0;
    const measure = fastest(25, () => {
      for (let i = 0; i < STEADY_WORK; i += 1) sum += Math.sin(i) * Math.sqrt(i);
    });
    expect(sum).not.toBe(0);
    const first = fastest(25, () => {
      picture = new GlobePicture(createLook(planet, facts), parameters, side, PIXELS);
      picture.light(starAt(planet, EVENING, side.site));
    });
    const hour = fastest(60, (run) => picture.light(starAt(planet, run / 60, side.site)));
    expect(first / measure).toBeLessThan(5);
    expect(hour / measure).toBeLessThan(0.4);
  });
});

describe('a small planet on the page', () => {
  afterEach(() => vi.unstubAllGlobals());

  /** A canvas that counts how often it takes on a size, and keeps what was drawn last. */
  function globeOnPage(): {
    globe: Globe;
    work: Work;
    paper: { sizes: number; drawn: Uint8ClampedArray | null };
    settle: () => Promise<void>;
  } {
    const paper = { sizes: 0, drawn: null as Uint8ClampedArray | null };
    let width = 300;
    const canvas = {
      style: {},
      setAttribute: () => {},
      get width() {
        return width;
      },
      set width(wanted: number) {
        width = wanted;
        paper.sizes += 1;
      },
      getContext: () => ({
        putImageData: ({ data }: { data: Uint8ClampedArray }) => (paper.drawn = data.slice()),
      }),
    };
    vi.stubGlobal('document', { createElement: () => canvas });
    vi.stubGlobal('devicePixelRatio', 2);
    vi.stubGlobal(
      'ImageData',
      class {
        readonly data: Uint8ClampedArray;
        constructor(data: Uint8ClampedArray) {
          this.data = data;
        }
      },
    );
    const work = new Work();
    const settle = async (): Promise<void> => {
      while (work.has()) {
        work.finish();
        await Promise.resolve();
        await Promise.resolve();
      }
    };
    return { globe: new Globe(PIXELS / 2, work), work, paper, settle };
  }
  const show = (globe: Globe, id: string, now = false): void => {
    const planet = findPreset(id);
    globe.show(planet, derivePlanet(planet.parameters), EVENING, undefined, now);
  };

  it('comes between two pictures, and gives its canvas a size only once', async () => {
    const { globe, paper, settle } = globeOnPage();
    show(globe, 'mars');
    expect(paper.drawn).toBeNull();
    await settle();
    expect(paper.drawn).toEqual(draw(findPreset('mars')));
    show(globe, 'maren');
    await settle();
    expect(paper.drawn).toEqual(draw(findPreset('maren')));
    show(globe, 'titan', true);
    expect(paper.drawn).toEqual(draw(findPreset('titan')));
    expect(paper.sizes).toBe(1);
  });

  it('follows a hand that never rests, and ends with what was asked for last', async () => {
    const { globe, work, paper, settle } = globeOnPage();
    show(globe, 'mars');
    show(globe, 'maren');
    show(globe, 'undine');
    work.finish();
    await Promise.resolve();
    expect(paper.drawn).toEqual(draw(findPreset('mars')));
    await settle();
    expect(paper.drawn).toEqual(draw(findPreset('undine')));
  });

  it('is worked out in pieces that no picture waits for', () => {
    for (const planet of planets) {
      const { parameters } = planet;
      const look = createLook(planet, derivePlanet(parameters));
      const making = GlobePicture.making(look, parameters, likelySide(parameters), PIXELS);
      let pieces = 1;
      while (!making.next().done) pieces += 1;
      // All of it takes about ten milliseconds.
      expect(pieces, planet.id).toBeGreaterThan(6);
    }
  });
});
