import { describe, expect, it } from 'vitest';
import { derivePlanet } from '../../src/core/planet/physics.ts';
import { findPreset } from '../../src/core/planet/presets.ts';
import { Visit } from '../../src/app/visit.ts';

const nothing = (): undefined => undefined;

/** A visit that looks at a town, as far as its light needs one. */
function lookingAt(world: string, changes: object = {}, seen: object = {}) {
  const planet = findPreset(world);
  const view = {
    ...{ position: 0.7, calm: false, skyLength: 0, skyDays: 0, openingClock: () => 0.76 },
    ...{ setLight: nothing, setMoment: nothing },
    ...seen,
  };
  const visit = Object.assign(Object.create(Visit.prototype) as object, {
    ...{ base: planet, planet, facts: derivePlanet(planet.parameters), view },
    face: { showHour: nothing, say: nothing },
    ...{
      run: {},
      shared: null,
      recap: null,
      weatherAhead: { from: 0, days: 0 },
      evening: null,
      goingOn: null,
      answer: null,
    },
    ...{ clock: 0.76, holdsHour: false, litAt: 0, day: 0, playing: false, redraw: nothing },
    ...{ heading: null, awaited: false, opening: { isOn: false } },
    say: nothing,
    ...changes,
  }) as unknown as Pick<Visit, 'clock' | 'chooseHour' | 'passTo'> & {
    passLight(now: number, seconds: number): boolean;
    passEvening(seconds: number): boolean;
    startEvening(): void;
  };
  const wait = (seconds: number): void => {
    for (let i = 0; i < seconds * 10; i += 1) visit.passLight(i * 100, 0.1);
  };
  return { visit, view, wait };
}

describe('light while nobody touches the page', () => {
  it('goes on, slowly at first', () => {
    const { visit, wait } = lookingAt('mars');
    wait(30);
    expect(visit.clock).toBeGreaterThan(0.761);
    expect(visit.clock).toBeLessThan(0.768);
  });

  it('stays at an hour that somebody has chosen', () => {
    const { visit, wait } = lookingAt('mars');
    visit.chooseHour(0.4);
    wait(30);
    expect(visit.clock).toBe(0.4);
  });

  it('is left to the real clock, to a film, and to whoever wants less movement', () => {
    const still: [object, object][] = [
      [{ shared: {} }, {}],
      [{ recap: {} }, {}],
      [{}, { calm: true }],
      [{}, { position: -0.5 }],
      [{}, { position: 0 }],
      [{ heading: 'rest' }, {}],
      [{ awaited: true }, {}],
      [{ opening: { isOn: true } }, {}],
      [{ run: null }, {}],
    ];
    for (const [changes, seen] of still) {
      const { visit, wait } = lookingAt('mars', changes, seen);
      wait(5);
      expect(visit.clock).toBe(0.76);
    }
  });

  it('wanders over the sky where the star never moves', () => {
    const { visit, view, wait } = lookingAt('trappist-1e', {}, { skyLength: 20 });
    wait(60);
    expect(view.skyDays).toBeGreaterThan(0.5);
    expect(visit.clock).toBe(0.76);
  });

  it('lets the weather go on there, and waits for the years with it', () => {
    const ahead = (visit: unknown): number =>
      (visit as { weatherAhead: { days: number } }).weatherAhead.days;
    const { visit, wait } = lookingAt('trappist-1e', {}, { hasWeather: true });
    wait(3600);
    expect(ahead(visit)).toBeCloseTo(7, 1);
    const busy = lookingAt('trappist-1e', { playing: true }, { hasWeather: true });
    busy.wait(60);
    expect(ahead(busy.visit)).toBe(0);
  });

  it('stays where a part of the page has sent it', () => {
    const { visit, wait } = lookingAt('mars', { clock: 0.68 });
    visit.passTo(0.76);
    while (visit.passEvening(0.1));
    wait(60);
    expect(visit.clock).toBeCloseTo(0.76, 6);
  });

  it('goes on after a reload that brought it back to its hour', () => {
    for (const light of [0.3, 0.8, 0.95]) {
      const { visit, wait } = lookingAt('mars', { holdsHour: true, clock: 0.68 });
      visit.passTo(light, true);
      while (visit.passEvening(0.1));
      wait(60);
      // It may have passed midnight meanwhile.
      expect((visit.clock - light + 1) % 1).toBeGreaterThan(0.001);
      expect((visit.clock - light + 1) % 1).toBeLessThan(0.5);
    }
  });

  it('comes to the hour of its world forward, whatever hour it was', () => {
    for (const clock of [0.68, 0.3, 0.95]) {
      const { visit } = lookingAt('mars', { clock });
      visit.startEvening();
      let last = clock;
      while (visit.passEvening(0.1)) {
        if (visit.clock === last) break;
        expect((visit.clock - last + 1) % 1).toBeLessThan(0.1);
        last = visit.clock;
      }
      expect(visit.clock).toBeCloseTo(0.76, 6);
    }
  });
});
