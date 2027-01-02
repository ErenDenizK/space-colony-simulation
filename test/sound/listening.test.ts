import { describe, expect, it } from 'vitest';
import { derivePlanet } from '../../src/core/planet/physics.ts';
import { findPreset } from '../../src/core/planet/presets.ts';
import { NO_AIR, airSoundOf } from '../../src/sound/air.ts';
import { audible } from '../../src/sound/ear.ts';
import { LASTING, Listening, sideOf, type Score } from '../../src/sound/listening.ts';
import type { Machine, Moment, SoundWorld } from '../../src/sound/moment.ts';

const airOf = (id: string) => airSoundOf(derivePlanet(findPreset(id).parameters));

const WORLD: SoundWorld = {
  air: airOf('maren'),
  gravity: 9.8,
  windMetersPerSecond: 5,
  wind: 0,
  gusty: 1,
  windReach: 0,
  snow: 0,
  rain: null,
  seaDensity: null,
  highWind: null,
  suit: 'none',
  footing: 'ground',
};
const PUMP: Machine = { kind: 'oxygen-plant', x: 0, y: 0, z: 9, radius: 4, runs: 1 };

const momentOf = (change: Partial<Moment> = {}, world: Partial<SoundWorld> = {}): Moment => ({
  world: { ...WORLD, ...world },
  ear: { x: 0, y: 1.7, z: 0, facing: 0, height: 1.7, airShare: 1 },
  hour: 0.5,
  playing: false,
  storm: 0,
  walked: 0,
  atWork: false,
  machines: [PUMP],
  rooms: [],
  outside: [],
  breakers: [],
  swell: null,
  doors: [],
  bell: null,
  happened: [],
  ...change,
});

/** Listens for some seconds, and gives back every score. */
function listen(seconds: number, at: (second: number) => Moment, from = 0): Score[] {
  const listening = new Listening('test');
  return Array.from({ length: Math.round(seconds * 10) }, (_, i) =>
    listening.hear(at(i / 10), from + i / 10),
  );
}
const meanOf = (scores: Score[], name: (typeof LASTING)[number]): number =>
  scores.reduce((sum, { voices }) => sum + voices[name].gain, 0) / scores.length;
const strokesOf = (scores: Score[], sound: string) =>
  scores.flatMap(({ strokes }) => strokes).filter((stroke) => stroke.sound === sound);

describe('without air', () => {
  const none = { air: NO_AIR };

  it('nothing outside is heard but what comes through the boots, and the suit', () => {
    const machines = [PUMP, { ...PUMP, kind: 'wind-turbine' as const, speed: 0.4 }];
    const scores = listen(3, () => momentOf({ machines, storm: 1 }, none));
    const heard = LASTING.filter((name) => meanOf(scores, name) > 0);
    expect(heard).toEqual(['pumps', 'suit']);
  });

  it('a pump is not heard once the boots leave the ground', () => {
    const ear = { x: 0, y: 12, z: 0, facing: 0, height: 12, airShare: 1 };
    expect(
      meanOf(
        listen(2, () => momentOf({ ear }, none)),
        'pumps',
      ),
    ).toBe(0);
  });

  it('orbit is silent', () => {
    const ear = { x: 0, y: 40_000, z: 0, facing: 0, height: 40_000, airShare: 0 };
    for (const air of [NO_AIR, WORLD.air]) {
      const scores = listen(2, () => momentOf({ ear, storm: 1 }, { air }));
      expect(LASTING.filter((name) => meanOf(scores, name) > 0)).toEqual([]);
    }
  });
});

/** Ears hardly hear deep tones, so the wind counts with the tone that its filter is set to. */
const perceived = (scores: Score[]): number =>
  scores.reduce(
    (sum, { voices: { rush } }) => sum + rush.gain * 10 ** (audible(rush.hertz / 2) / 20),
    0,
  ) / scores.length;

describe('wind', () => {
  it('is louder in thick air, in a storm, and in the open', () => {
    const windOf = (change: Partial<Moment>, id = 'maren'): number =>
      perceived(listen(20, () => momentOf({ machines: [], ...change }, { air: airOf(id) })));
    expect(windOf({})).toBeGreaterThan(windOf({}, 'mars') * 1.5);
    expect(windOf({ storm: 1 })).toBeGreaterThan(windOf({}) * 1.3);
    const wall = [{ ...PUMP, kind: 'house' as const, z: -8, radius: 5, runs: 0 }];
    expect(windOf({ machines: wall })).toBeLessThan(windOf({}) * 0.95);
  });
});

describe('machines', () => {
  it('run down when their power fails, and lower while they do', () => {
    const scores = listen(20, (second) =>
      momentOf({ machines: [{ ...PUMP, runs: second < 5 ? 1 : 0 }] }),
    );
    const pumps = scores.map(({ voices }) => voices.pumps);
    expect(pumps[45]!.gain).toBeGreaterThan(0);
    expect(pumps[60]!.gain).toBeLessThan(pumps[45]!.gain);
    expect(pumps[60]!.rate).toBeLessThan(0.9);
    expect(pumps.at(-1)!.gain).toBe(0);
  });

  it('leave a silence in which the wind comes up', () => {
    const scores = listen(30, (second) =>
      momentOf(
        { machines: [{ ...PUMP, z: 6, runs: second < 10 ? 1 : 0 }] },
        { windMetersPerSecond: 1.5 },
      ),
    );
    expect(meanOf(scores.slice(200), 'rush')).toBeGreaterThan(
      meanOf(scores.slice(50, 100), 'rush'),
    );
  });
});

describe('what happens', () => {
  const quake = { id: 4, kind: 'quake' as const, force: 0.7, at: null };

  it('is heard once, and not when it was over before anybody listened', () => {
    const scores = listen(6, (second) => momentOf({ happened: second < 2 ? [] : [quake] }));
    expect(strokesOf(scores, 'quake')).toHaveLength(1);
    expect(
      strokesOf(
        listen(3, () => momentOf({ happened: [quake] })),
        'quake',
      ),
    ).toEqual([]);
  });

  it('reaches the ear later from far away', () => {
    const waveAt = (z: number) =>
      strokesOf(
        listen(1, () =>
          momentOf({
            machines: [],
            breakers: [{ x: 0, y: 0, z, wave: 3, inSeconds: 0, heightMeters: 1.5, period: 9 }],
          }),
        ),
        'wave',
      );
    const [near, far] = [waveAt(10), waveAt(350)];
    expect(near).toHaveLength(1);
    expect(far).toHaveLength(1);
    expect(far[0]!.inSeconds - near[0]!.inSeconds).toBeCloseTo(340 / WORLD.air.slow, 1);
    expect(far[0]!.gain).toBeLessThan(near[0]!.gain);
  });

  it('waits its turn while years pass', () => {
    const scores = listen(8, (second) =>
      momentOf({
        playing: true,
        happened: Array.from({ length: Math.floor(second * 2) }, (_, id) => ({ ...quake, id })),
      }),
    );
    expect(strokesOf(scores, 'quake').length).toBeLessThanOrEqual(2);
  });
});

describe('sides', () => {
  it('has what stands to the right on the right', () => {
    // Whoever looks along z, with y up, has -x at the right hand.
    const ear = { x: 0, y: 0, z: 0, facing: 0, height: 0, airShare: 1 };
    expect(sideOf(ear, { x: -10, y: 0, z: 0 })).toBeGreaterThan(0.7);
    expect(sideOf(ear, { x: 10, y: 0, z: 0 })).toBeLessThan(-0.7);
    expect(sideOf(ear, { x: 0, y: 0, z: 10 })).toBeCloseTo(0);
  });
});

describe('people', () => {
  const room = { key: 3, people: 2, x: 0, y: 1.7, z: 6 };
  const evening = { machines: [], hour: 0.82, rooms: [room] };
  const talkOf = (change: Partial<Moment>, world: Partial<SoundWorld> = {}): number =>
    meanOf(listen(12, () => momentOf({ ...evening, ...change }, world)).slice(60), 'talk');
  const overWind = (change: Partial<Moment>): number => {
    const scores = listen(12, () => momentOf({ ...evening, ...change })).slice(60);
    return meanOf(scores, 'talk') / meanOf(scores, 'rush');
  };

  it('are heard better through an open door', () => {
    const open = [{ key: 3, open: 1, x: 0, y: 1, z: 6 }];
    expect(overWind({ doors: open })).toBeGreaterThan(overWind({}) * 1.1);
  });

  it('are lost outside where no air carries them, and in thin air also in a wind', () => {
    expect(talkOf({}, { air: NO_AIR })).toBe(0);
    for (const windMetersPerSecond of [2, 6, 12])
      expect(talkOf({}, { air: airOf('mars'), windMetersPerSecond })).toBeLessThan(0.006);
  });

  it('do not swell and sink with each gust', () => {
    const outside = [1, 2].map((key) => ({ key, x: key, y: 1.5, z: 20, walks: false }));
    const wind = { windMetersPerSecond: 10, gusty: 2 };
    const levels = listen(90, () => momentOf({ machines: [], outside }, wind))
      .slice(100)
      .map(({ voices }) => 20 * Math.log10(voices.street.gain));
    for (let i = 10; i < levels.length; i += 1)
      expect(Math.abs(levels[i]! - levels[i - 10]!)).toBeLessThan(8);
  });

  it('grow quieter with their distance, and end without a step', () => {
    const at = (z: number): number => {
      const outside = [1, 2].map((key) => ({ key, x: key, y: 1.5, z, walks: false }));
      const scores = listen(12, () => momentOf({ machines: [], outside })).slice(60);
      return meanOf(scores, 'street') / meanOf(scores, 'rush');
    };
    const levels = [3, 10, 20, 40, 58].map(at);
    expect(levels).toEqual(levels.toSorted((a, b) => b - a));
    expect(at(58)).toBeLessThan(at(3) * 0.1);
  });

  it('talk in a street only in company and without a helmet', () => {
    const one = { key: 1, x: 2, y: 1.5, z: 5, walks: true };
    const streetOf = (outside: Moment['outside'], suit: SoundWorld['suit'] = 'none'): number =>
      meanOf(
        listen(3, () => momentOf({ outside }, { suit })),
        'street',
      );
    expect(streetOf([one, { ...one, key: 2, x: 3 }])).toBeGreaterThan(0);
    expect(streetOf([one])).toBe(0);
    expect(streetOf([one, { ...one, key: 2, x: 3 }], 'mask')).toBeGreaterThan(0);
    expect(streetOf([one, { ...one, key: 2, x: 3 }], 'pressure')).toBe(0);
  });

  it('slam a door harder in a storm', () => {
    const shutIn = (storm: number): number =>
      strokesOf(
        listen(9, (second) =>
          momentOf({
            machines: [],
            storm,
            doors: [{ key: 1, x: 3, y: 1, z: 4, open: second > 6 && second < 8 ? 1 : 0 }],
          }),
        ),
        'shut',
      )[0]!.gain;
    expect(shutIn(1)).toBeGreaterThan(shutIn(0));
  });
});

describe('a storm', () => {
  it('is heard from where it comes, before it is here', () => {
    // The wind blows along x, so the storm comes from -x, which is the right side of this ear.
    const world = { wind: Math.PI / 2 };
    const coming = listen(3, () => momentOf({ machines: [], storm: 0.3 }, world)).at(-1)!;
    const here = listen(3, () => momentOf({ machines: [], storm: 1 }, world)).at(-1)!;
    expect(coming.voices.front.gain).toBeGreaterThan(0);
    expect(coming.voices.front.pan).toBeGreaterThan(0.5);
    expect(here.voices.front.gain).toBe(0);
  });
});

it('never asks for more than a loudspeaker has', () => {
  const machines = Array.from({ length: 60 }, (_, i) => ({ ...PUMP, x: i % 8, z: 5 + i }));
  const scores = listen(20, () =>
    momentOf({ machines, storm: 1.25 }, { windMetersPerSecond: 30, windReach: 8 }),
  );
  for (const { voices } of scores) {
    const power = LASTING.reduce((sum, name) => sum + voices[name].gain ** 2, 0);
    expect(Math.sqrt(power)).toBeLessThan(0.35);
  }
});
