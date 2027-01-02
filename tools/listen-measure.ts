/**
 * Measures what `tools/listen.ts` wrote down, so that no claim about the sound rests on a wish.
 *
 *   node tools/listen-measure.ts worlds <folder>                     files named <world>-<number>.wav
 *   node tools/listen-measure.ts pair <with.wav> <without.wav> [second]
 *   node tools/listen-measure.ts tone <file.wav> [from to]           both in seconds
 *
 * `worlds` asks whether recordings of one world resemble each other more than those of others.
 * `pair` asks when and where an event stands above its background. Both recordings must have been
 * made with the same noise, so what differs between them is the event, and also whatever it does to
 * the rest, such as an ear that settles. With a second, it looks only within 3 seconds of it.
 * `tone` asks whether an instrument can be told from the wind.
 *
 * Each ends with JSON instead of text after `--json`. Levels are in decibels of full scale: a sine
 * that just fits has -3. No ear has judged any of it, these are spectra and levels.
 */

import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { RandomStream } from '../src/core/random.ts';

/** Two ears' worth of samples from -1 to 1. One channel stands in both places. */
export interface Recording {
  rate: number;
  left: Float64Array;
  right: Float64Array;
}

/** Power at each frequency. All of it together is the mean square of the samples. */
export interface Spectrum {
  power: Float64Array;
  binHertz: number;
}

export interface Tone {
  decibels: number;
  hertz: number;
}

/**
 * Nobody hears less than this. If full scale is played about as loud as a shout, at 90 dB, this is
 * the threshold of hearing (estimate). It also lies well above the rounding of 16 bits, at -101.
 */
export const QUIETEST_DECIBELS = -90;
const QUIETEST_POWER = 10 ** (QUIETEST_DECIBELS / 10);
/** Power of the error of rounding to 16 bits, which fills all frequencies evenly. */
const ROUNDING_POWER = (1 / 32_768) ** 2 / 12;

const decibelsOf = (power: number): number => 10 * Math.log10(power);

const mean = (values: ArrayLike<number>): number => {
  let sum = 0;
  for (let i = 0; i < values.length; i += 1) sum += values[i] ?? 0;
  return values.length ? sum / values.length : 0;
};

const median = (values: ArrayLike<number>): number => {
  const sorted = Float64Array.from(values).sort();
  const middle = sorted.length >> 1;
  const upper = sorted[middle] ?? 0;
  return sorted.length % 2 ? upper : ((sorted[middle - 1] ?? 0) + upper) / 2;
};

/** Reads a wav file of 16-bit samples. Of more than two channels, the first two count. */
export function readWav(file: Buffer): Recording {
  if (file.toString('latin1', 0, 4) !== 'RIFF' || file.toString('latin1', 8, 12) !== 'WAVE')
    throw new Error('This is not a wav file.');
  let channels = 0;
  let rate = 0;
  for (let at = 12; at + 8 <= file.length;) {
    const name = file.toString('latin1', at, at + 4);
    const bytes = file.readUInt32LE(at + 4);
    const start = at + 8;
    if (name === 'fmt ') {
      channels = file.readUInt16LE(start + 2);
      rate = file.readUInt32LE(start + 4);
      const bits = file.readUInt16LE(start + 14);
      const format = file.readUInt16LE(start);
      // 0xfffe says that the real format stands farther on. With 16 bits, it is the usual one.
      if (bits !== 16 || (format !== 1 && format !== 0xfffe))
        throw new Error('Only wav files of 16-bit samples can be read.');
    }
    if (name === 'data') {
      if (!channels || !rate) throw new Error('The samples come before their format.');
      const frames = Math.floor(Math.min(bytes, file.length - start) / (2 * channels));
      const channel = (index: number): Float64Array =>
        Float64Array.from(
          { length: frames },
          (_, i) => file.readInt16LE(start + 2 * (i * channels + index)) / 32_768,
        );
      const left = channel(0);
      return { rate, left, right: channels > 1 ? channel(1) : left };
    }
    // Chunks begin at even places.
    at = start + bytes + (bytes % 2);
  }
  throw new Error('This wav file holds no samples.');
}

const turns = new Map<number, { cosine: Float64Array; sine: Float64Array }>();

/** Turns samples into frequencies, in place (radix 2). The length must be a power of two. */
export function transform(real: Float64Array, imaginary: Float64Array): void {
  const size = real.length;
  if (size < 2 || size & (size - 1)) throw new Error(`${size} is not a power of two.`);
  let turn = turns.get(size);
  if (!turn) {
    const angle = (_: unknown, i: number): number => (-2 * Math.PI * i) / size;
    const angles = Float64Array.from({ length: size / 2 }, angle);
    turn = { cosine: angles.map(Math.cos), sine: angles.map(Math.sin) };
    turns.set(size, turn);
  }
  for (let i = 1, j = 0; i < size; i += 1) {
    let bit = size >> 1;
    for (; j & bit; bit >>= 1) j ^= bit;
    j ^= bit;
    if (i >= j) continue;
    [real[i], real[j]] = [real[j] ?? 0, real[i] ?? 0];
    [imaginary[i], imaginary[j]] = [imaginary[j] ?? 0, imaginary[i] ?? 0];
  }
  const { cosine, sine } = turn;
  for (let half = 1; half < size; half *= 2) {
    const stride = size / (2 * half);
    for (let start = 0; start < size; start += 2 * half) {
      for (let k = 0; k < half; k += 1) {
        const c = cosine[k * stride] ?? 0;
        const s = sine[k * stride] ?? 0;
        const upper = start + k;
        const lower = upper + half;
        const x = real[lower] ?? 0;
        const y = imaginary[lower] ?? 0;
        const a = x * c - y * s;
        const b = x * s + y * c;
        const u = real[upper] ?? 0;
        const v = imaginary[upper] ?? 0;
        real[lower] = u - a;
        imaginary[lower] = v - b;
        real[upper] = u + a;
        imaginary[upper] = v + b;
      }
    }
  }
}

/**
 * Multiplies each frequency by a gain and keeps its phase. Silence is added at the end, so that the
 * end does not run into the beginning.
 */
function filtered(recording: Recording, gainAt: (hertz: number) => number): Recording {
  const { rate, left, right } = recording;
  const size = 2 ** Math.ceil(Math.log2(Math.max(2, left.length + rate / 4)));
  const real = new Float64Array(size);
  const imaginary = new Float64Array(size);
  // One transform serves both channels: one is the real part, and the other the imaginary part.
  real.set(left);
  imaginary.set(right);
  transform(real, imaginary);
  for (let k = 0; k < size; k += 1) {
    const gain = gainAt((Math.min(k, size - k) * rate) / size) / size;
    real[k] = (real[k] ?? 0) * gain;
    imaginary[k] = (imaginary[k] ?? 0) * gain;
  }
  // The way back is the way there with the two parts exchanged.
  transform(imaginary, real);
  return { rate, left: real.slice(0, left.length), right: imaginary.slice(0, left.length) };
}

/** How much an ear makes of a pressure at this frequency: 1 at 1000 Hz (A-weighting, IEC 61672). */
export function weightOf(hertz: number): number {
  const f = hertz * hertz;
  const [a, b, c, d] = [20.6 ** 2, 107.7 ** 2, 737.9 ** 2, 12_194 ** 2];
  const response = (d * f * f) / ((f + a) * Math.sqrt((f + b) * (f + c)) * (f + d));
  return response * 10 ** (2 / 20);
}

/** Mean square of both channels from one sample up to another. */
function powerIn({ left, right }: Recording, from = 0, to = left.length): number {
  let sum = 0;
  for (let i = from; i < to; i += 1) sum += (left[i] ?? 0) ** 2 + (right[i] ?? 0) ** 2;
  return to > from ? sum / (2 * (to - from)) : 0;
}

const windows = new Map<number, Float64Array>();

/** The mean spectrum of both channels in one Hann window. What lies outside is silence. */
export function spectrumAt(recording: Recording, start: number, size: number): Spectrum {
  const { rate, left, right } = recording;
  let hann = windows.get(size);
  if (!hann) {
    const rise = (_: unknown, i: number): number => 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / size);
    hann = Float64Array.from({ length: size }, rise);
    windows.set(size, hann);
  }
  const real = hann.map((weight, i) => weight * (left[start + i] ?? 0));
  const imaginary = hann.map((weight, i) => weight * (right[start + i] ?? 0));
  transform(real, imaginary);
  const power = new Float64Array(size / 2 + 1);
  // The squares of this window have a mean of 3/8, and each frequency stands twice in a transform.
  const scale = 1 / (2 * size * size * (3 / 8));
  for (let k = 0; k < power.length; k += 1) {
    const mirrored = (size - k) % size;
    const here = (real[k] ?? 0) ** 2 + (imaginary[k] ?? 0) ** 2;
    const there = (real[mirrored] ?? 0) ** 2 + (imaginary[mirrored] ?? 0) ** 2;
    power[k] = (here + there) * scale;
  }
  return { power, binHertz: rate / size };
}

/** The mean of many windows that overlap by half (Welch), which calms the noise. */
function meanSpectrum(recording: Recording, size: number, from: number, to: number): Spectrum {
  const first = spectrumAt(recording, from, size);
  let count = 1;
  for (let start = from + size / 2; start + size <= to; start += size / 2) {
    const next = spectrumAt(recording, start, size).power;
    for (let k = 0; k < next.length; k += 1)
      first.power[k] = (first.power[k] ?? 0) + (next[k] ?? 0);
    count += 1;
  }
  return { power: first.power.map((power) => power / count), binHertz: first.binHertz };
}

const powerOfTwoNear = (samples: number): number => 2 ** Math.round(Math.log2(samples));

/** A tone fills this many bins on each side of its own, which are no surroundings (Hann window). */
const TONE_REACH_BINS = 2;
/** At least this many bins on each side are its surroundings, or a median of them means nothing. */
const SURROUNDING_BINS = 6;

/**
 * The tone that stands highest above the median of the third of an octave around it. Where a third
 * of an octave holds only a few bins, which is below about 100 bins, the surroundings are wider.
 */
export function strongestTone(spectrum: Spectrum, fromHertz: number, toHertz: number): Tone {
  const { power, binHertz } = spectrum;
  const rounding = ROUNDING_POWER / (power.length - 1);
  const best = { decibels: 0, hertz: 0 };
  const last = Math.min(power.length - 2, Math.floor(toHertz / binHertz));
  for (let k = Math.ceil(fromHertz / binHertz); k <= last; k += 1) {
    const here = power[k] ?? 0;
    if (here < (power[k - 1] ?? 0) || here < (power[k + 1] ?? 0)) continue;
    const least = TONE_REACH_BINS + SURROUNDING_BINS;
    // The lowest bin holds what does not swing at all.
    const low = Math.max(1, Math.min(k - least, Math.round(k * 2 ** (-1 / 6))));
    const high = Math.max(k + least, Math.round(k * 2 ** (1 / 6)));
    const around = [
      ...power.subarray(low, Math.max(low, k - TONE_REACH_BINS)),
      ...power.subarray(k + TONE_REACH_BINS + 1, high + 1),
    ];
    const decibels = decibelsOf((here + rounding) / (median(around) + rounding));
    if (decibels > best.decibels) Object.assign(best, { decibels, hertz: k * binHertz });
  }
  return best;
}

/**
 * Pink noise, which has the same power in each octave, like much of what wind and water do. The
 * same seed gives the same noise.
 */
export function pinkNoise(
  seconds: number,
  rate: number,
  seed: number,
  rootMeanSquare = 0.1,
): Recording {
  const luck = new RandomStream(seed, 'pink noise');
  const white = Float64Array.from({ length: Math.round(seconds * rate) }, () => luck.normal());
  const { left } = filtered({ rate, left: white, right: white }, (hertz) =>
    hertz < 20 ? 0 : 1 / Math.sqrt(hertz),
  );
  const scale = rootMeanSquare / Math.sqrt(powerIn({ rate, left, right: left }));
  const pink = left.map((sample) => sample * scale);
  return { rate, left: pink, right: pink };
}

/** What the lasting impression of a place is made of. */
export interface Measures {
  levelDecibels: number;
  /** Octaves above 1000 Hz. */
  middleOctaves: number;
  widthOctaves: number;
  swingDecibels: number;
  hitsPerSecond: number;
  toneDecibels: number;
}

/**
 * The smallest difference that somebody notices between two places heard one after the other. They
 * are set before any recording is measured, and must not be fitted to one.
 */
export const JUST_NOTICEABLE: Readonly<Measures> = {
  // Two noises have to differ by about this much (Zwicker and Fastl, Psychoacoustics).
  levelDecibels: 1,
  // Half of a third of an octave, which is about the width within which an ear adds up all sound.
  middleOctaves: 1 / 6,
  // The same axis, so the same step (estimate).
  widthOctaves: 1 / 6,
  // Gusts that swing by one step of the level more (estimate).
  swingDecibels: 1,
  // Five more in ten seconds. Fewer are luck: of two in a second, 40 seconds hold 80 +/- 9.
  hitsPerSecond: 0.5,
  // Steps of a tone that noise half covers are heard about this coarsely (estimate).
  toneDecibels: 3,
};
const MEASURES = Object.keys(JUST_NOTICEABLE) as (keyof Measures)[];

const SWING_SECONDS = 0.25;
/** With a Hann window, a resolution of 4 Hz takes 1.5 bins, so a bin has 2.7 Hz. */
const LONG_WINDOW_SECONDS = 1.5 / 4;

/** Measures a whole recording. Of silence, only the level says something, and the rest is 0. */
export function measuresOf(recording: Recording): Measures {
  const { rate, left } = recording;
  const weighted = filtered(recording, weightOf);
  const levelDecibels = Math.max(QUIETEST_DECIBELS, decibelsOf(powerIn(weighted)));
  const silent = { middleOctaves: 0, widthOctaves: 0, swingDecibels: 0, hitsPerSecond: 0 };
  if (levelDecibels === QUIETEST_DECIBELS) return { levelDecibels, ...silent, toneDecibels: 0 };

  const spectrum = meanSpectrum(
    recording,
    powerOfTwoNear(LONG_WINDOW_SECONDS * rate),
    0,
    left.length,
  );
  let [all, first, second] = [0, 0, 0];
  for (let k = 1; k < spectrum.power.length; k += 1) {
    const hertz = k * spectrum.binHertz;
    if (hertz < 20 || hertz > 20_000) continue;
    const power = (spectrum.power[k] ?? 0) * weightOf(hertz) ** 2;
    const octaves = Math.log2(hertz / 1000);
    all += power;
    first += power * octaves;
    second += power * octaves ** 2;
  }
  const middleOctaves = all ? first / all : 0;

  const length = Math.round(SWING_SECONDS * rate);
  const levels: number[] = [];
  for (let from = 0; from + length <= left.length; from += length)
    levels.push(decibelsOf(Math.max(QUIETEST_POWER, powerIn(weighted, from, from + length))));
  const usual = mean(levels);

  return {
    levelDecibels,
    middleOctaves,
    widthOctaves: all ? Math.sqrt(Math.max(0, second / all - middleOctaves ** 2)) : 0,
    swingDecibels: Math.sqrt(mean(levels.map((level) => (level - usual) ** 2))),
    hitsPerSecond: hitSecondsOf(recording).length / (left.length / rate),
    toneDecibels: strongestTone(spectrum, 80, 6000).decibels,
  };
}

const HIT_STEP_SECONDS = 0.01;
const HIT_WINDOW_SECONDS = 0.046;
/** A hit rises within this many steps. */
const HIT_RISE_STEPS = 2;
/** What counts as usual around a hit, on each side of it. */
const HIT_AROUND_SECONDS = 0.75;
/** Two hits closer than this are heard as one. */
const HIT_PAUSE_SECONDS = 0.08;
/** So many usual deviations above the usual rise. Noise alone reaches it less than once in 10 s. */
const HIT_DEVIATIONS = 6;
/** And at least this much, as a mean of all bands, so that a lasting tone has no hits at all. */
const HIT_LEAST_DECIBELS = 1;

/** The seconds at which something begins suddenly: many bands grow louder at once. */
export function hitSecondsOf(recording: Recording): number[] {
  const { rate, left } = recording;
  const size = powerOfTwoNear(HIT_WINDOW_SECONDS * rate);
  const step = Math.round(HIT_STEP_SECONDS * rate);
  // Thirds of an octave from 100 Hz, but at least four bins, or the noise in one band is too wild.
  const edges = [Math.round((100 * size) / rate)];
  for (let edge = edges[0] ?? 0; (edge * rate) / size < Math.min(12_000, rate / 2.6);) {
    edge = Math.max(edge + 4, Math.round(edge * 2 ** (1 / 3)));
    edges.push(edge);
  }
  const bandCount = edges.length - 1;
  const levels: Float64Array[] = [];
  for (let start = 0; start + size <= left.length; start += step) {
    const { power } = spectrumAt(recording, start, size);
    const bands = new Float64Array(bandCount);
    for (let band = 0; band < bandCount; band += 1) {
      let sum = QUIETEST_POWER;
      for (let k = edges[band] ?? 0; k < (edges[band + 1] ?? 0); k += 1) sum += power[k] ?? 0;
      bands[band] = decibelsOf(sum);
    }
    levels.push(bands);
  }
  const rises = levels.map((bands, i) => {
    const before = levels[i - HIT_RISE_STEPS];
    return before ? mean(bands.map((level, b) => Math.max(0, level - (before[b] ?? 0)))) : 0;
  });
  const around = Math.round(HIT_AROUND_SECONDS / HIT_STEP_SECONDS);
  const pause = Math.round(HIT_PAUSE_SECONDS / HIT_STEP_SECONDS);
  const hits: number[] = [];
  let lastHit = -Infinity;
  rises.forEach((rise, i) => {
    if (rise < HIT_LEAST_DECIBELS || i - lastHit < pause) return;
    if (rises.slice(Math.max(0, i - 3), i + 4).some((other) => other > rise)) return;
    const near = rises.slice(Math.max(0, i - around), i + around + 1);
    const usual = median(near);
    // 1.48 times the median distance is a standard deviation, and single hits do not move it.
    const deviation = 1.48 * median(near.map((other) => Math.abs(other - usual)));
    if (rise < usual + HIT_DEVIATIONS * deviation) return;
    lastHit = i;
    hits.push((i * step + size / 2) / rate);
  });
  return hits;
}

/** How many just noticeable steps lie between two recordings. */
export function distanceOf(one: Measures, other: Measures): number {
  return Math.sqrt(
    MEASURES.reduce((sum, key) => sum + ((one[key] - other[key]) / JUST_NOTICEABLE[key]) ** 2, 0),
  );
}

export interface Measured extends Measures {
  world: string;
  name: string;
}

export interface Neighbor {
  name: string;
  nearest: string;
  distance: number;
  sameWorld: boolean;
}

/** Finds the nearest other recording of each. If two are equally near, the wrong world counts. */
export function neighborsOf(recordings: readonly Measured[]): Neighbor[] {
  return recordings.flatMap((one) => {
    const [nearest] = recordings
      .filter((other) => other !== one)
      .map((other) => ({
        name: one.name,
        nearest: other.name,
        distance: distanceOf(one, other),
        sameWorld: other.world === one.world,
      }))
      .sort((a, b) => a.distance - b.distance || Number(a.sameWorld) - Number(b.sameWorld));
    return nearest ? [nearest] : [];
  });
}

/** How many would have a neighbor of their own world if neighbors were drawn by lot. */
export function rightByChance(recordings: readonly Measured[]): number {
  return recordings.reduce((sum, one) => {
    const same = recordings.filter((other) => other.world === one.world).length - 1;
    return recordings.length > 1 ? sum + same / (recordings.length - 1) : sum;
  }, 0);
}

/** Takes `trappist-1e-2.wav` apart into the world `trappist-1e` and its second recording. */
export function worldOf(file: string): { world: string; name: string } | null {
  const found = /^(.+)-\d+\.wav$/i.exec(file);
  return found?.[1] ? { world: found[1], name: file.slice(0, -4) } : null;
}

const PAIR_STEP_SECONDS = 0.1;
/** How far an event has to stand above its background to count as heard. */
const PAIR_HEARD_DECIBELS = 6;
/** As far from its second, whatever grows or fades still counts as found (decision 0106). */
const PAIR_NEAR_SECONDS = 3;
/** Nominal thirds of an octave from 50 Hz to 16 kHz, counted from 1000 Hz. */
const THIRDS = Array.from({ length: 26 }, (_, i) => i - 13);

export interface Peak {
  decibels: number;
  hertz: number;
  second: number;
}

export interface Standing {
  /** Where and when the event stands highest above the background. */
  best: Peak;
  /** The same for each third of an octave. */
  bands: Peak[];
  /** Seconds in which it stands at least 6 dB above the background in some band. */
  heardSeconds: number;
}

/** Power in each third of an octave, every 0.1 seconds. */
function thirdsOf(recording: Recording): Float64Array[] {
  const { rate, left } = recording;
  // A Hann window of 0.2 seconds weighs about 0.1 seconds in its middle, so no time is left out.
  const size = powerOfTwoNear(2 * PAIR_STEP_SECONDS * rate);
  const edges = [...THIRDS, THIRDS.length - 13].map((third) =>
    Math.round((1000 * 2 ** ((third - 0.5) / 3) * size) / rate),
  );
  const step = PAIR_STEP_SECONDS * rate;
  return Array.from({ length: Math.floor(left.length / step) }, (_, i) => {
    const { power } = spectrumAt(recording, Math.round((i + 0.5) * step - size / 2), size);
    return Float64Array.from(THIRDS, (_third, band) => {
      let sum = 0;
      for (let k = edges[band] ?? 0; k < (edges[band + 1] ?? 0); k += 1) sum += power[k] ?? 0;
      return sum;
    });
  });
}

/** What one recording has and the other has not, sample by sample. */
function differenceOf(one: Recording, other: Recording): Recording {
  if (one.rate !== other.rate) throw new Error('The two recordings have different rates.');
  const length = Math.min(one.left.length, other.left.length);
  const minus = (a: Float64Array, b: Float64Array): Float64Array =>
    a.slice(0, length).map((sample, i) => sample - (b[i] ?? 0));
  return {
    rate: one.rate,
    left: minus(one.left, other.left),
    right: minus(one.right, other.right),
  };
}

/** How far the difference of two recordings stands above `background`, which is one of them. */
export function standingOf(one: Recording, background: Recording, nearSecond?: number): Standing {
  const event = thirdsOf(differenceOf(one, background));
  const behind = thirdsOf(background);
  const bands = THIRDS.map((third) => ({
    decibels: -Infinity,
    hertz: 1000 * 2 ** (third / 3),
    second: 0,
  }));
  let heardSteps = 0;
  event.forEach((powers, i) => {
    const second = (i + 0.5) * PAIR_STEP_SECONDS;
    if (nearSecond !== undefined && Math.abs(second - nearSecond) > PAIR_NEAR_SECONDS) return;
    const around = behind.slice(Math.max(0, i - 2), i + 3);
    let heard = false;
    bands.forEach((band, b) => {
      // Noise has holes of a tenth of a second. What shows only through one is no event, so the
      // background is at least what it is during the half second around it.
      const usual = Math.max(behind[i]?.[b] ?? 0, mean(around.map((each) => each[b] ?? 0)));
      // Never below what an ear hears at all, or the rounding of the samples becomes an event.
      const decibels = decibelsOf(((powers[b] ?? 0) + 1e-20) / (usual + QUIETEST_POWER));
      heard ||= decibels >= PAIR_HEARD_DECIBELS;
      if (decibels > band.decibels) Object.assign(band, { decibels, second });
    });
    if (heard) heardSteps += 1;
  });
  const [best] = [...bands].sort((a, b) => b.decibels - a.decibels);
  if (!best || best.decibels === -Infinity) throw new Error('There is nothing at that second.');
  return { best, bands, heardSeconds: heardSteps * PAIR_STEP_SECONDS };
}

const TONE_WINDOW_SECONDS = 0.4;
/** Within a window, seven short ones are averaged, or noise alone has tones of 10 dB. */
const TONE_PART_SECONDS = 0.093;
/** The goal of decision 0106. */
const TONE_GOAL_DECIBELS = 15;

export interface TonesFound {
  best: Tone & { second: number };
  /** Of the strongest tone in each window. */
  medianDecibels: number;
  percentAboveGoal: number;
  /** How wide one step of the spectrum is. The same tone stands higher with finer ones. */
  binHertz: number;
}

/** The strongest narrow tone from 100 Hz to 3 kHz, in windows of 0.4 seconds that overlap by half. */
export function tonesOf(recording: Recording, fromSecond = 0, toSecond = Infinity): TonesFound {
  const { rate, left } = recording;
  const length = Math.round(TONE_WINDOW_SECONDS * rate);
  const size = powerOfTwoNear(TONE_PART_SECONDS * rate);
  const end = Math.min(left.length, Math.round(toSecond * rate));
  const found: (Tone & { second: number })[] = [];
  for (let from = Math.round(fromSecond * rate); from + length <= end; from += length >> 1) {
    const tone = strongestTone(meanSpectrum(recording, size, from, from + length), 100, 3000);
    found.push({ ...tone, second: (from + length / 2) / rate });
  }
  const [best] = [...found].sort((a, b) => b.decibels - a.decibels);
  if (!best) throw new Error(`There are no ${TONE_WINDOW_SECONDS} seconds to listen to.`);
  const above = found.filter(({ decibels }) => decibels > TONE_GOAL_DECIBELS).length;
  return {
    best,
    medianDecibels: median(found.map(({ decibels }) => decibels)),
    percentAboveGoal: (100 * above) / found.length,
    binHertz: rate / size,
  };
}

const readRecording = (file: string): Recording => readWav(readFileSync(file));
const inHertz = (hertz: number): string => `${hertz.toFixed(0)} Hz`.padStart(8);
const inDecibels = (decibels: number): string => `${decibels.toFixed(1)} dB`.padStart(9);
const atSecond = (second: number): string => `at ${second.toFixed(1)} s`;

function worlds(folder: string): { result: object; text: string[] } {
  const files = readdirSync(folder).sort();
  const recordings = files.flatMap((file): Measured[] => {
    const named = worldOf(file);
    return named ? [{ ...named, ...measuresOf(readRecording(path.join(folder, file))) }] : [];
  });
  if (!recordings.length) throw new Error(`No <world>-<number>.wav in ${folder}.`);
  const leftOut = files.filter((file) => /\.wav$/i.test(file) && !worldOf(file));
  const neighbors = neighborsOf(recordings);
  const right = neighbors.filter(({ sameWorld }) => sameWorld).length;
  const byChance = rightByChance(recordings);
  const wide = Math.max(9, ...recordings.map(({ name }) => name.length)) + 2;
  const row = (cells: string[]): string => cells.map((cell) => cell.padStart(9)).join('');
  const heads = ['level dB', 'middle Hz', 'width oct', 'swing dB', 'hits/s', 'tone dB'];
  const confused = neighbors.filter(({ sameWorld }) => !sameWorld);
  return {
    result: {
      recordings,
      neighbors,
      right,
      of: neighbors.length,
      byChance,
      justNoticeable: JUST_NOTICEABLE,
      leftOut,
    },
    text: [
      'recording'.padEnd(wide) + row(heads.map((head) => ` ${head}`)),
      ...recordings.map(
        (one) =>
          one.name.padEnd(wide) +
          row([
            one.levelDecibels.toFixed(1),
            (1000 * 2 ** one.middleOctaves).toFixed(0),
            one.widthOctaves.toFixed(2),
            one.swingDecibels.toFixed(1),
            one.hitsPerSecond.toFixed(2),
            one.toneDecibels.toFixed(1),
          ]),
      ),
      '',
      `${right} of ${neighbors.length} are nearest to their own world, by chance ${byChance.toFixed(1)}.`,
      ...confused.map(
        ({ name, nearest, distance }) =>
          `  ${name.padEnd(wide)}is nearest to ${nearest}, ${distance.toFixed(1)} steps away`,
      ),
      ...(leftOut.length ? [`Left out, without a number: ${leftOut.join(', ')}`] : []),
    ],
  };
}

function pair(files: string[], nearSecond?: number): { result: object; text: string[] } {
  const [withEvent, without] = files.map(readRecording);
  if (!withEvent || !without) throw new Error('A pair needs two files.');
  const added = standingOf(withEvent, without, nearSecond);
  // A power failure adds nothing. What goes missing is measured against what remains.
  const missing = standingOf(without, withEvent, nearSecond);
  const length = Math.min(withEvent.left.length, without.left.length);
  const lengthsDiffer = withEvent.left.length !== without.left.length;
  const say = (what: string, { best, bands, heardSeconds }: Standing): string[] => [
    `${what}: ${inDecibels(best.decibels).trim()} at ${inHertz(best.hertz).trim()}, ` +
      `${atSecond(best.second)}, and ${heardSeconds.toFixed(1)} s with at least ` +
      `${PAIR_HEARD_DECIBELS} dB in some band`,
    ...[...bands]
      .sort((a, b) => b.decibels - a.decibels)
      .slice(0, 5)
      .map(
        (band) => `${inHertz(band.hertz)}${inDecibels(band.decibels)}  ${atSecond(band.second)}`,
      ),
  ];
  // Two recordings with different noise differ by the power of both, and everything is an "event".
  const apart = decibelsOf(
    (powerIn(differenceOf(withEvent, without)) + 1e-20) / (powerIn(without, 0, length) + 1e-20),
  );
  const text = [...say('What is added', added), ...say('What goes missing', missing)];
  if (apart > 0)
    text.push('The difference is louder than the background. Was the noise the same in both?');
  if (lengthsDiffer) text.push('One is longer. Its end was left out.');
  return { result: { added, missing, differenceDecibels: apart, lengthsDiffer }, text };
}

function tone(file: string, from?: number, to?: number): { result: object; text: string[] } {
  const recording = readRecording(file);
  const found = tonesOf(recording, from, to);
  const last = Math.min(to ?? Infinity, recording.left.length / recording.rate);
  // As long as what was heard, because the best of many windows is higher than that of a few.
  const noise = tonesOf(pinkNoise(last - (from ?? 0), recording.rate, 1));
  const say = (what: string, each: TonesFound): string =>
    `${what.padEnd(18)}best${inDecibels(each.best.decibels)} at${inHertz(each.best.hertz)} ` +
    `${atSecond(each.best.second).padEnd(10)} median${inDecibels(each.medianDecibels)}   ` +
    `${each.percentAboveGoal.toFixed(0)} % of windows above ${TONE_GOAL_DECIBELS} dB`;
  return {
    result: { ...found, pinkNoiseAlone: noise },
    text: [
      say('This recording', found),
      say('Pink noise alone', noise),
      `Decibels above the median of the surroundings, in steps of ${found.binHertz.toFixed(1)} Hz.`,
    ],
  };
}

const USAGE = `Usage: node tools/listen-measure.ts worlds <folder>
       node tools/listen-measure.ts pair <with.wav> <without.wav> [second]
       node tools/listen-measure.ts tone <file.wav> [from to]
       and --json for JSON`;

function run(words: string[]): { result: object; text: string[] } {
  const [use, ...rest] = words;
  const seconds = (words: string[]): number[] =>
    words.map((word) => {
      const second = Number(word);
      if (!word || !Number.isFinite(second) || second < 0) throw new Error(USAGE);
      return second;
    });
  const [first, other] = rest;
  if (use === 'worlds' && first && rest.length === 1) return worlds(first);
  if (use === 'pair' && first && other && rest.length <= 3)
    return pair([first, other], ...seconds(rest.slice(2)));
  if (use === 'tone' && first && (rest.length === 1 || rest.length === 3))
    return tone(first, ...seconds(rest.slice(1)));
  throw new Error(USAGE);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const words = process.argv.slice(2);
  try {
    const { result, text } = run(words.filter((word) => word !== '--json'));
    console.log(words.includes('--json') ? JSON.stringify(result, null, 2) : text.join('\n'));
  } catch (error) {
    console.error(error instanceof Error ? error.message : error);
    process.exitCode = 1;
  }
}
