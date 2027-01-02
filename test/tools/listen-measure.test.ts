import { describe, expect, it } from 'vitest';
import {
  QUIETEST_DECIBELS,
  hitSecondsOf,
  measuresOf,
  neighborsOf,
  pinkNoise,
  readWav,
  rightByChance,
  spectrumAt,
  standingOf,
  tonesOf,
  weightOf,
  worldOf,
  type Measured,
  type Recording,
} from '../../tools/listen-measure.ts';

const RATE = 44_100;

/** One channel from a function of the second. */
function sound(seconds: number, at: (second: number) => number): Recording {
  const left = Float64Array.from({ length: seconds * RATE }, (_, i) => at(i / RATE));
  return { rate: RATE, left, right: left };
}

const sine = (hertz: number, height: number) => (second: number) =>
  height * Math.sin(2 * Math.PI * hertz * second);

function mixed(...parts: Recording[]): Recording {
  return sound((parts[0]?.left.length ?? 0) / RATE, (second) =>
    parts.reduce((sum, { left }) => sum + (left[Math.round(second * RATE)] ?? 0), 0),
  );
}

/** Stereo with 16 bits, and a chunk of odd length that a reader has to step over. */
function wavOf({ left, right }: Recording): Buffer {
  const samples = Buffer.alloc(left.length * 4);
  left.forEach((sample, i) => {
    samples.writeInt16LE(Math.round(sample * 32_768), i * 4);
    samples.writeInt16LE(Math.round((right[i] ?? 0) * 32_768), i * 4 + 2);
  });
  const chunk = (name: string, body: Buffer): Buffer => {
    const head = Buffer.alloc(8);
    head.write(name);
    head.writeUInt32LE(body.length, 4);
    return Buffer.concat([head, body, Buffer.alloc(body.length % 2)]);
  };
  const format = Buffer.alloc(16);
  format.writeUInt16LE(1, 0);
  format.writeUInt16LE(2, 2);
  format.writeUInt32LE(RATE, 4);
  format.writeUInt32LE(RATE * 4, 8);
  format.writeUInt16LE(4, 12);
  format.writeUInt16LE(16, 14);
  const body = [Buffer.from('WAVE'), chunk('fmt ', format), chunk('LIST', Buffer.from('odd'))];
  return chunk('RIFF', Buffer.concat([...body, chunk('data', samples)]));
}

describe('a recording', () => {
  it('comes back from a wav file, each channel in its place', () => {
    const left = sound(0.1, sine(440, 0.5)).left;
    const right = sound(0.1, sine(1000, 0.25)).left;
    const read = readWav(wavOf({ rate: RATE, left, right }));
    expect(read.rate).toBe(RATE);
    expect(read.left.length).toBe(left.length);
    expect(Math.max(...read.left.map((s, i) => Math.abs(s - (left[i] ?? 9))))).toBeLessThan(2e-5);
    expect(Math.max(...read.right.map((s, i) => Math.abs(s - (right[i] ?? 9))))).toBeLessThan(2e-5);
  });

  it('is refused if it is something else', () => {
    expect(() => readWav(Buffer.from('not a sound at all'))).toThrow('not a wav');
  });

  it('keeps its power in the spectrum', () => {
    const { power } = spectrumAt(sound(1, sine(1000, 0.5)), 0, 16_384);
    expect(power.reduce((sum, each) => sum + each, 0)).toBeCloseTo(0.125, 4);
  });
});

describe('the measures of a place', () => {
  it('weighs frequencies as the standard does', () => {
    const decibels = (hertz: number): number => 20 * Math.log10(weightOf(hertz));
    expect(decibels(1000)).toBeCloseTo(0, 1);
    expect(decibels(100)).toBeCloseTo(-19.1, 1);
    expect(decibels(10_000)).toBeCloseTo(-2.5, 1);
  });

  it('know the level and the place of a sine', () => {
    const high = measuresOf(sound(4, sine(1000, 0.1)));
    // A tenth of full scale is -20 dB, and the mean square of a sine is 3 dB less.
    expect(high.levelDecibels).toBeCloseTo(-23.01, 1);
    expect(high.middleOctaves).toBeCloseTo(0, 2);
    expect(high.widthOctaves).toBeLessThan(0.05);
    expect(high.swingDecibels).toBeLessThan(0.1);
    expect(high.hitsPerSecond).toBe(0);
    const low = measuresOf(sound(4, sine(100, 0.1)));
    expect(low.levelDecibels).toBeCloseTo(-42.2, 1);
    expect(low.middleOctaves).toBeCloseTo(Math.log2(0.1), 1);
  });

  it('know how far the level swings', () => {
    // Half the time 20 dB quieter: 10 dB to each side of the middle.
    const swinging = sound(8, (t) => (t % 2 < 1 ? 1 : 0.1) * sine(1000, 0.1)(t));
    expect(measuresOf(swinging).swingDecibels).toBeCloseTo(10, 0);
  });

  it('find a tone in noise and none in noise alone', () => {
    const noise = pinkNoise(10, RATE, 5);
    expect(measuresOf(noise).toneDecibels).toBeLessThan(3);
    // The sine has -33.5 dB, of which its strongest bin holds -1.8 to -3.2. The noise has -20 dB in
    // the 10.1 octaves above 20 Hz, so a bin of 2.7 Hz at 440 Hz has -50.6.
    const { toneDecibels } = measuresOf(mixed(noise, sound(10, sine(440, 0.03))));
    expect(toneDecibels).toBeGreaterThan(13.4);
    expect(toneDecibels).toBeLessThan(16.3);
  });

  it.each([1, 2, 4])('count %i clicks in a second', (perSecond) => {
    const click = (t: number): number => Math.exp(-t * 150) * Math.sin(2 * Math.PI * 1800 * t);
    const clicks = sound(20, (t) => 0.5 * click((t + 0.3) % (1 / perSecond)));
    const hits = hitSecondsOf(mixed(pinkNoise(20, RATE, 7, 0.02), clicks));
    expect(Math.abs(hits.length / 20 - perSecond)).toBeLessThanOrEqual(0.15);
  });

  it('hear few hits in noise that only goes on', () => {
    for (const seed of [1, 2, 3])
      expect(hitSecondsOf(pinkNoise(20, RATE, seed)).length).toBeLessThanOrEqual(2);
  });

  it('are numbers for silence and for next to nothing', () => {
    for (const recording of [sound(2, () => 0), sound(0, () => 0), sound(0.01, sine(900, 0.1))])
      for (const value of Object.values(measuresOf(recording)))
        expect(Number.isFinite(value)).toBe(true);
    expect(measuresOf(sound(2, () => 0)).levelDecibels).toBe(QUIETEST_DECIBELS);
  });
});

describe('the nearest recording', () => {
  const measured = (name: string, levelDecibels: number): Measured => ({
    ...{ name, world: name.slice(0, -2), levelDecibels, middleOctaves: 0, widthOctaves: 1 },
    ...{ swingDecibels: 1, hitsPerSecond: 0, toneDecibels: 2 },
  });

  it('reads the world from a name with dashes', () => {
    expect(worldOf('trappist-1e-2.wav')).toEqual({ world: 'trappist-1e', name: 'trappist-1e-2' });
    expect(worldOf('mars.wav')).toBeNull();
  });

  it('belongs to the same world or is confused, and a tie counts as confused', () => {
    const all = [measured('mars-1', -30), measured('mars-2', -31), measured('titan-1', -32)];
    const [one, two, three] = neighborsOf(all);
    expect(one).toMatchObject({ nearest: 'mars-2', distance: 1, sameWorld: true });
    expect(two).toMatchObject({ nearest: 'titan-1', sameWorld: false });
    expect(three).toMatchObject({ nearest: 'mars-2', sameWorld: false });
    expect(rightByChance(all)).toBeCloseTo(1);
  });
});

describe('an event against its background', () => {
  const background = pinkNoise(10, RATE, 11);
  const bell = sound(10, (t) => (t >= 6 && t < 6.5 ? sine(2000, 0.1)(t) : 0));
  const both = mixed(background, bell);

  it('is found at its second and in its band', () => {
    const { best, heardSeconds } = standingOf(both, background);
    expect(best.hertz).toBeCloseTo(2000, 0);
    expect(best.second).toBeGreaterThan(5.9);
    expect(best.second).toBeLessThan(6.6);
    // The sine has -23 dB, and one of the 30 thirds from 20 Hz to 22 kHz has -20 - 14.8 dB.
    expect(best.decibels).toBeGreaterThan(9);
    expect(best.decibels).toBeLessThan(15);
    expect(heardSeconds).toBeGreaterThanOrEqual(0.4);
    expect(heardSeconds).toBeLessThanOrEqual(0.8);
  });

  it('does not stand above a background that holds it already', () => {
    expect(standingOf(background, both).heardSeconds).toBe(0);
    expect(standingOf(both, both).heardSeconds).toBe(0);
  });

  it('is looked for only near the second that is named', () => {
    expect(standingOf(both, background, 1).heardSeconds).toBe(0);
    expect(standingOf(both, background, 5).heardSeconds).toBeGreaterThan(0);
    expect(() => standingOf(both, background, 90)).toThrow('nothing at that second');
  });

  it('is not made of rounding in a silent place', () => {
    const silence = sound(3, () => 0);
    const rounding = sound(3, (t) => (Math.round(t * RATE) % 7 ? 0 : 1 / 32_768));
    expect(standingOf(rounding, silence).heardSeconds).toBe(0);
  });
});

describe('the strongest tone', () => {
  it('stays well below 15 dB in noise alone', () => {
    for (const seed of [1, 2, 3]) {
      const { best, percentAboveGoal } = tonesOf(pinkNoise(20, RATE, seed));
      expect(best.decibels).toBeLessThan(12);
      expect(percentAboveGoal).toBe(0);
    }
  });

  it('has the height and the second of a string that is plucked', () => {
    const string = sound(10, (t) => (t < 4 ? 0 : Math.exp(-(t - 4)) * sine(440, 0.1)(t)));
    const { best, percentAboveGoal } = tonesOf(mixed(pinkNoise(10, RATE, 3), string));
    expect(best.decibels).toBeGreaterThan(15);
    expect(Math.abs(best.hertz - 440)).toBeLessThan(11);
    expect(Math.abs(best.second - 4.3)).toBeLessThan(0.4);
    expect(percentAboveGoal).toBeGreaterThan(5);
    expect(percentAboveGoal).toBeLessThan(50);
  });

  it('is heard only between the seconds that are named, and never in silence', () => {
    const late = sound(4, (t) => (t < 2 ? 0 : sine(440, 0.1)(t)));
    expect(tonesOf(late, 0, 1.8).best.decibels).toBe(0);
    expect(tonesOf(late, 2, 4).best.decibels).toBeGreaterThan(40);
    expect(() => tonesOf(late, 3.9)).toThrow('no 0.4 seconds');
  });
});
