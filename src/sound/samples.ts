/**
 * Every sound as numbers: noise, hums, and single blows, computed when they are first needed.
 *
 * Nothing here was ever recorded. Each function writes down what makes the sound: whirls of all
 * sizes, a plate that rings, a string that loses its brightness, drops that hit. All of them come
 * out equally loud, so that `Listening` alone decides how loud something is.
 */

import { clamp, smoothstep } from '../core/math.ts';

/** Samples per second of everything that has high tones, and of what is only felt. */
export const RATE = 44_100;
const LOW_RATE = 11_025;
/** Mean loudness of a loop, and of the loudest tenth of a second of a single sound. */
export const USUAL = 0.1;

export interface Sample {
  rate: number;
  channels: Float32Array<ArrayBuffer>[];
}

/** Evenly spread numbers from -1 to 1 that are the same on every visit (xorshift). */
function noiseSource(seed: number): () => number {
  let state = (seed * 2_654_435_761) >>> 0 || 1;
  return () => {
    state ^= state << 13;
    state ^= state >>> 17;
    state ^= state << 5;
    return (state >>> 0) / 2_147_483_648 - 1;
  };
}

const chanceOf = (noise: () => number) => (): number => 0.5 + 0.5 * noise();
const between = (chance: () => number, from: number, to: number): number =>
  from + (to - from) * chance();

/**
 * Noise whose power falls with a power of the frequency: 1 for pink noise, 5/3 for the pressure of
 * air that whirls (Kolmogorov 1941). In each octave, one filter bends the spectrum down by two
 * powers, and another one bends it back after a part of the octave, so the mean slope is right.
 */
function slopedNoise(count: number, power: number, seed: number, lowest = 20): Float32Array {
  const noise = noiseSource(seed);
  const out = new Float32Array(count);
  const octaves = Math.floor(Math.log2(20_000 / lowest));
  const keepAt = (hertz: number): number => Math.exp((-2 * Math.PI * hertz) / RATE);
  const down = Float64Array.from({ length: octaves }, (_, k) => keepAt(lowest * 2 ** k));
  const up = Float64Array.from({ length: octaves }, (_, k) =>
    keepAt(lowest * 2 ** (k + power / 2)),
  );
  const held = new Float64Array(octaves + 1);
  // The slow parts need some time until they swing as they will.
  for (let i = -RATE / 5; i < count; i += 1) {
    let value = noise();
    for (let k = 0; k < octaves; k += 1) {
      const before = held[k]!;
      held[k] = value;
      // What this filter held is what the next one took in.
      value = value - up[k]! * before + down[k]! * held[k + 1]!;
    }
    held[octaves] = value;
    if (i >= 0) out[i] = value;
  }
  return withoutRumble(out, 28, RATE);
}

/** Takes out what moves a loudspeaker and no ear. */
function withoutRumble(values: Float32Array, hertz: number, rate: number): Float32Array {
  const keep = Math.exp((-2 * Math.PI * hertz) / rate);
  let [mean, second] = [0, 0];
  for (let i = 0; i < values.length; i += 1) {
    mean = mean * keep + values[i]! * (1 - keep);
    const high = values[i]! - mean;
    second = second * keep + high * (1 - keep);
    values[i] = high - second;
  }
  return values;
}

/** Lets only what is lower through, in place. */
function lowpass(values: Float32Array, hertz: number, rate = RATE): Float32Array {
  const keep = Math.exp((-2 * Math.PI * hertz) / rate);
  let held = 0;
  for (let i = 0; i < values.length; i += 1) {
    held = held * keep + values[i]! * (1 - keep);
    values[i] = held;
  }
  return values;
}

/** Adds what rings at some frequency when the given signal strikes it. */
function ring(
  into: Float32Array,
  striking: Float32Array,
  hertz: number,
  seconds: number,
  share: number,
  rate = RATE,
): void {
  const decay = Math.exp(-1 / (seconds * rate));
  const turn = (2 * Math.PI * hertz) / rate;
  const [a, b] = [2 * decay * Math.cos(turn), -decay * decay];
  let [one, two] = [0, 0];
  const scale = share * Math.sin(turn);
  for (let i = 0; i < into.length; i += 1) {
    const now = striking[i]! + a * one + b * two;
    two = one;
    one = now;
    into[i] = into[i]! + scale * now;
  }
}

/** Makes the end of a loop run into its beginning. `values` is longer than the loop by the seam. */
function closed(values: Float32Array, count: number): Float32Array<ArrayBuffer> {
  const seam = values.length - count;
  const out = new Float32Array(count);
  out.set(values.subarray(0, count));
  for (let i = 0; i < seam; i += 1) {
    const share = i / seam;
    out[i] = values[i]! * Math.sqrt(share) + values[count + i]! * Math.sqrt(1 - share);
  }
  return out;
}

/** Brings a loop to the usual loudness. */
function evened(channels: Float32Array<ArrayBuffer>[], rate = RATE): Sample {
  let [sum, count] = [0, 0];
  for (const channel of channels) {
    count += channel.length;
    for (const value of channel) sum += value * value;
  }
  const scale = USUAL / Math.sqrt(sum / count || 1);
  for (const channel of channels) for (let i = 0; i < channel.length; i += 1) channel[i]! *= scale;
  return { rate, channels };
}

/** Brings a single sound to the usual loudness, and lets it end in silence. */
function struck(values: Float32Array, rate = RATE): Sample {
  const window = Math.round(rate / 10);
  let [sum, loudest] = [0, 1e-12];
  for (let i = 0; i < values.length; i += 1) {
    sum += values[i]! ** 2;
    if (i >= window) sum -= values[i - window]! ** 2;
    loudest = Math.max(loudest, sum);
  }
  const scale = USUAL / Math.sqrt(loudest / window);
  const out = new Float32Array(values.length);
  const [start, end] = [Math.round(rate * 0.001), Math.round(rate * 0.03)];
  for (let i = 0; i < out.length; i += 1)
    out[i] = values[i]! * scale * Math.min(1, i / start, (out.length - 1 - i) / end);
  return { rate, channels: [out] };
}

const noiseLoop = (seconds: number, power: number, seed: number): Sample => {
  const count = Math.round(seconds * RATE);
  const seam = Math.round(0.5 * RATE);
  return evened([
    closed(slopedNoise(count + seam, power, seed), count),
    closed(slopedNoise(count + seam, power, seed + 1), count),
  ]);
};

type Tones = readonly (readonly [hertz: number, share: number])[];

/** Tones that fit a loop a whole number of times. */
function tonesOf(count: number, tones: Tones): Float32Array<ArrayBuffer> {
  const out = new Float32Array(count);
  tones.forEach(([hertz, share], k) => {
    const turn = (2 * Math.PI * Math.round((hertz * count) / RATE)) / count;
    for (let i = 0; i < count; i += 1) out[i]! += share * Math.sin(turn * i + k * 1.9);
  });
  return out;
}

/** A machine: noise of some slope and depth, and the tones of what turns in it. */
function machine(
  seconds: number,
  seed: number,
  noise: { share: number; power: number; below: number },
  tones: Tones,
): Float32Array<ArrayBuffer> {
  const count = Math.round(seconds * RATE);
  const seam = Math.round(0.4 * RATE);
  const rush = lowpass(slopedNoise(count + seam, noise.power, seed), noise.below);
  const out = evened([closed(rush, count)]).channels[0]!;
  const hum = evened([tonesOf(count, tones)]).channels[0]!;
  const rest = Math.sqrt(1 - noise.share ** 2);
  for (let i = 0; i < count; i += 1) out[i] = out[i]! * noise.share + hum[i]! * rest;
  return out;
}

/** Writes one small hit from a place on. */
type Hit = (into: Float32Array, at: number, chance: () => number, noise: () => number) => void;

/** Many small hits, so many in a second. */
function scattered(
  seconds: number,
  each: number,
  seed: number,
  hit: Hit,
): Float32Array<ArrayBuffer> {
  const noise = noiseSource(seed);
  const chance = chanceOf(noise);
  const count = Math.round(seconds * RATE);
  const seam = Math.round(0.3 * RATE);
  const out = new Float32Array(count + seam);
  const all = Math.round((each * out.length) / RATE);
  for (let k = 0; k < all; k += 1) hit(out, Math.floor(chance() * out.length), chance, noise);
  return closed(out, count);
}

/** One damped tone from a place on. */
function ping(
  into: Float32Array,
  at: number,
  hertz: number,
  seconds: number,
  share: number,
  rises = 0,
): void {
  const last = Math.min(into.length, at + Math.round(seconds * RATE * 6));
  let turn = 0;
  for (let i = at; i < last; i += 1) {
    const past = (i - at) / RATE;
    turn += (2 * Math.PI * hertz * (1 + rises * past)) / RATE;
    into[i]! += share * Math.exp(-past / seconds) * Math.sin(turn);
  }
}

/** Somebody who talks: how high, and how long the throat and mouth are against those of a man. */
interface Speaker {
  hertz: number;
  /** How high the tones of the mouth lie against those of a tall person. */
  mouth: number;
}

/**
 * People who talk, without any word. Behind a wall, only the tone of their voices, its steps, and
 * the pauses are left. In a street, the open and closed mouth is heard too, and the breath of an S.
 */
function talk(
  seconds: number,
  seed: number,
  speakers: readonly Speaker[],
  highestHertz: number,
  pauses: readonly [least: number, most: number],
): Float32Array<ArrayBuffer> {
  const noise = noiseSource(seed);
  const chance = chanceOf(noise);
  const out = new Float32Array(Math.round(seconds * RATE));
  const isOpen = highestHertz > 1_000;
  let at = 0.4;
  let speaker = 0;
  while (at < seconds - 3.2) {
    const { hertz: pitch, mouth: size } = speakers[speaker]!;
    const syllables = Math.round(between(chance, 3, 13));
    const strong = between(chance, 0.6, 1);
    for (let k = 0; k < syllables; k += 1) {
      const lasts = between(chance, 0.12, 0.25);
      const accent = chance() < 0.3 ? between(chance, 1.1, 1.3) : between(chance, 0.94, 1.05);
      // A sentence sinks toward its end.
      const from = pitch * accent * (1.12 - (0.26 * k) / syllables);
      const mouth = between(chance, 280, 680) * size;
      // The tongue sets a second tone, higher where it lies in front.
      const tongue = isOpen ? between(chance, 900, 2_200) * size : 0;
      const first = Math.round(at * RATE);
      const count = Math.round(lasts * RATE);
      for (let h = 1; h * from < highestHertz; h += 1) {
        const near = Math.exp(-(((h * from - mouth) / 220) ** 2));
        const front = isOpen ? 1.6 * Math.exp(-(((h * from - tongue) / 260) ** 2)) : 0;
        const share = (strong * (0.25 + near + front)) / h ** (isOpen ? 0.7 : 1);
        let turn = h * 1.3;
        for (let i = 0; i < count && first + i < out.length; i += 1) {
          const past = i / count;
          turn += (2 * Math.PI * h * from * (1 - 0.06 * past)) / RATE;
          out[first + i]! += share * Math.sin(Math.PI * past) ** 1.3 * Math.sin(turn);
        }
      }
      if (isOpen && chance() < 0.35) {
        const long = Math.round(0.07 * RATE);
        let held = 0;
        for (let i = 0; i < long && first + i < out.length; i += 1) {
          const hiss = noise();
          out[first + i]! += 0.35 * strong * (hiss - held) * Math.sin((Math.PI * i) / long);
          held = hiss;
        }
      }
      at += lasts * between(chance, 0.85, 1.15);
    }
    at += between(chance, ...pauses);
    if (chance() < 0.7)
      speaker = (speaker + 1 + Math.floor(chance() * (speakers.length - 1))) % speakers.length;
  }
  return out;
}

export type LoopName =
  | 'wind'
  | 'pink'
  | 'grains'
  | 'rain'
  | 'roof'
  | 'fans'
  | 'pumps'
  | 'works'
  | 'talk'
  | 'street'
  | 'ship'
  | 'suit';

const LOOPS: Record<LoopName, () => Sample> = {
  wind: () => noiseLoop(11.3, 5 / 3, 11),
  pink: () => noiseLoop(13.7, 1, 23),
  grains: () =>
    evened([
      scattered(17.9, 110, 31, (out, at, chance, noise) => {
        // Most grains are small. A few are heard one by one.
        const share = 0.12 + chance() ** 5;
        const last = Math.min(out.length, at + Math.round(between(chance, 25, 90)));
        for (let i = at; i < last; i += 1) out[i]! += share * noise() * Math.exp((at - i) / 30);
        ping(out, at, between(chance, 1_300, 4_200), 0.0016, share * 0.7);
      }).map((value) => Math.tanh(value * 1.6)),
    ]),
  rain: () =>
    evened([
      scattered(8.7, 1_150, 43, (out, at, chance) => {
        const large = chance() ** 6;
        ping(out, at, between(chance, 2_400, 6_800), 0.0011, 0.12 + 0.5 * large);
        // Where a drop falls into water, the air that it traps rings.
        if (chance() < 0.05) ping(out, at, between(chance, 700, 1_900), 0.009, 0.3 * chance(), 9);
      }),
    ]),
  // A roof is a skin over a hollow: each drop makes it boom a little, and large ones knock.
  roof: () =>
    evened([
      scattered(7.3, 210, 47, (out, at, chance, noise) => {
        const large = 0.15 + chance() ** 4;
        ping(out, at, between(chance, 240, 620), 0.016, 0.5 * large);
        ping(out, at, between(chance, 900, 1_700), 0.005, 0.45 * large);
        const last = Math.min(out.length, at + 50);
        for (let i = at; i < last; i += 1) out[i]! += 0.3 * large * noise();
      }),
    ]),
  // The blades of several fans that are not quite equal, and the air that they push.
  fans: () =>
    evened([
      machine(8, 53, { share: 0.86, power: 1, below: 1_800 }, [
        [117.5, 1],
        [118.25, 0.8],
        [235, 0.4],
        [164.5, 0.5],
        [329, 0.3],
        [470, 0.28],
        [587.5, 0.2],
        [705, 0.16],
        [940, 0.07],
        [49.25, 0.3],
      ]),
    ]),
  pumps: () => {
    const loop = machine(8, 61, { share: 0.6, power: 1, below: 2_200 }, [
      [48.5, 0.5],
      [49, 0.4],
      [97, 1],
      [98, 0.6],
      [145.5, 0.5],
      [194, 0.4],
      [291, 0.36],
      [388, 0.3],
      [485, 0.26],
      [582, 0.2],
      [776, 0.12],
    ]);
    // A piston, twice in a second.
    const beats = 15;
    for (let k = 0; k < beats; k += 1)
      ping(loop, Math.floor(((k + 0.25) * loop.length) / beats), 74, 0.045, k % 2 ? 0.12 : 0.16);
    return evened([loop]);
  },
  works: () => {
    const loop = machine(9, 71, { share: 0.8, power: 1.7, below: 500 }, [
      [37, 0.4],
      [74, 0.9],
      [111, 0.6],
      [148, 0.4],
      [222, 0.25],
      [444, 0.12],
    ]);
    // Rollers turn unevenly.
    for (let i = 0; i < loop.length; i += 1)
      loop[i]! *= 1 + 0.25 * Math.sin((2 * Math.PI * 5 * i) / loop.length);
    return evened([loop]);
  },
  talk: () =>
    evened([
      talk(
        29,
        91,
        [
          { hertz: 112, mouth: 1 },
          { hertz: 188, mouth: 1 },
        ],
        900,
        [0.25, 1.6],
      ),
    ]),
  street: () => {
    const people = [
      { hertz: 118, mouth: 1 },
      { hertz: 205, mouth: 1.17 },
      { hertz: 96, mouth: 0.97 },
      { hertz: 262, mouth: 1.32 },
    ];
    const one = talk(23, 93, people, 3_600, [0.1, 0.7]);
    const other = talk(23, 95, people.slice(1), 3_600, [0.4, 1.9]);
    for (let i = 0; i < one.length; i += 1) one[i]! += 0.5 * other[i]!;
    return evened([one]);
  },
  // Shocks in a jet make it crackle: many short steps in one direction.
  ship: () => {
    const count = Math.round(6.1 * RATE);
    const seam = Math.round(0.4 * RATE);
    const roar = evened([closed(slopedNoise(count + seam, 1.5, 83), count)]).channels[0]!;
    const crackle = evened([
      scattered(6.1, 70, 89, (out, at, chance) => {
        const share = chance() ** 4;
        const last = Math.min(out.length, at + 260);
        for (let i = at; i < last; i += 1) out[i]! += share * (1 - (i - at) / 130);
      }),
    ]).channels[0]!;
    for (let i = 0; i < count; i += 1) roar[i]! += 0.4 * crackle[i % crackle.length]!;
    return evened([roar]);
  },
  // One fast small fan, and the oxygen that it blows past the ears.
  // Nothing else is heard without air, so its loop is long, or the ear would notice it.
  suit: () =>
    evened([
      machine(24, 97, { share: 0.965, power: 0.7, below: 2_600 }, [
        [322, 1],
        [644, 0.4],
        [321.78, 0.5],
        [61, 0.9],
      ]),
    ]),
};

export type HitName =
  | 'slap'
  | 'creak'
  | 'blow'
  | 'grind'
  | 'door'
  | 'shut'
  | 'step'
  | 'flap'
  | 'string'
  | 'bell'
  | 'quake'
  | 'thump';

const blank = (seconds: number, rate = RATE): Float32Array =>
  new Float32Array(Math.round(seconds * rate));

/** A heavy door: blows of the bolt and the leaf at some seconds, and the air at its seal. */
function leaf(
  blows: readonly (readonly [seconds: number, share: number])[],
  heavy: number,
  hiss: number,
): Sample {
  const noise = noiseSource(223);
  const out = blank(0.85);
  for (let i = 0; i < out.length; i += 1) {
    const past = i / RATE;
    out[i] = hiss * noise() * smoothstep(0, 0.05, past) * smoothstep(0.4, 0.1, past);
  }
  lowpass(out, 2_400);
  const hit = blank(0.85);
  for (const [at, share] of blows) {
    const from = Math.floor(at * RATE);
    ping(out, from, 84, 0.05, 0.3 * share * heavy);
    ping(out, from, 173, 0.03, 0.3 * share * heavy);
    for (let i = 0; i < 90; i += 1) hit[from + i]! += share * noise() * Math.exp(-i / 25);
  }
  // Metal on metal: this is what an ear finds in a wind, which is loud only below it.
  for (const [hertz, long, share] of [
    [640, 0.06, 0.5],
    [1_180, 0.045, 0.5],
    [2_050, 0.025, 0.4],
    [3_100, 0.012, 0.25],
  ] as const)
    ring(out, hit, hertz, long, share);
  return struck(out);
}

const HITS: Record<HitName, (version: number) => Sample> = {
  slap: (version) => {
    const chance = chanceOf(noiseSource(101 + version));
    const noise = noiseSource(131 + version);
    const out = blank(0.75);
    const long = between(chance, 0.05, 0.13);
    for (let i = 0; i < out.length; i += 1) {
      const past = i / RATE;
      out[i] = noise() * Math.min(1, past / 0.018) * Math.exp(-past / long);
    }
    lowpass(lowpass(out, between(chance, 700, 1_300)), 1_800);
    const loud = 0.09;
    ping(out, 200, between(chance, 120, 170), 0.09, loud * 1.6);
    const bubbles = 3 + Math.floor(chance() * 5);
    for (let k = 0; k < bubbles; k += 1)
      ping(
        out,
        Math.floor(between(chance, 0.02, 0.4) * RATE),
        between(chance, 260, 900),
        between(chance, 0.012, 0.035),
        loud * between(chance, 0.3, 1),
        between(chance, 1, 5),
      );
    return struck(out);
  },
  creak: (version) => {
    const chance = chanceOf(noiseSource(151 + version));
    const long = between(chance, 0.45, 1.1);
    const slips = blank(long + 0.15);
    // Two parts stick, bend, and slip, again and again, a little faster each time.
    let at = 0.01;
    let gap = between(chance, 0.02, 0.034);
    while (at < long) {
      slips[Math.floor(at * RATE)] =
        Math.sin((Math.PI * at) / long) ** 0.7 * between(chance, 0.55, 1);
      gap *= between(chance, 0.955, 1.012);
      at += Math.max(gap, 0.006) * between(chance, 0.9, 1.1);
    }
    const out = new Float32Array(slips.length);
    const body = between(chance, 0.85, 1.2);
    ring(out, slips, 310 * body, 0.012, 1);
    ring(out, slips, 720 * body, 0.009, 0.8);
    ring(out, slips, 1_240 * body, 0.006, 0.55);
    ring(out, slips, 2_150 * body, 0.004, 0.25);
    return struck(out);
  },
  blow: (version) => {
    const chance = chanceOf(noiseSource(181 + version));
    const noise = noiseSource(191 + version);
    const out = blank(0.9);
    const hit = blank(0.9);
    for (let i = 0; i < 160; i += 1) hit[i] = noise() * Math.exp(-i / 45);
    for (const [hertz, long, share] of [
      [196, 0.05, 1.2],
      [412, 0.16, 1],
      [873, 0.12, 0.7],
      [1_290, 0.09, 0.5],
      [2_140, 0.05, 0.35],
      [3_120, 0.03, 0.2],
    ] as const)
      ring(out, hit, hertz * between(chance, 0.97, 1.03), long, share);
    return struck(out);
  },
  grind: (version) => {
    const noise = noiseSource(211 + version);
    const out = blank(2.6);
    let bite = 0;
    for (let i = 0; i < out.length; i += 1) {
      const past = i / RATE;
      if (i % 700 === 0) bite = 0.75 + 0.25 * noise();
      const holds = smoothstep(0, 0.35, past) * smoothstep(2.6, 1.9, past);
      const buzz = 0.6 + 0.4 * Math.sin(2 * Math.PI * 112 * past);
      out[i] = noise() * holds * buzz * bite;
    }
    return struck(lowpass(withoutRumble(out, 500, RATE), 3_000));
  },
  // The seal lets go, and the bolt turns.
  door: () =>
    leaf(
      [
        [0.03, 0.5],
        [0.3, 1],
      ],
      0.9,
      0.12,
    ),
  // The leaf stops in its frame, and the bolt falls into place.
  shut: () =>
    leaf(
      [
        [0.02, 1],
        [0.13, 0.55],
      ],
      1.7,
      0.03,
    ),
  // A fold runs through the cloth and snaps over at its edge, and a smaller one follows.
  flap: (version) => {
    const noise = noiseSource(281 + version);
    const chance = chanceOf(noise);
    const out = blank(0.6);
    const second = between(chance, 0.11, 0.2);
    for (let i = 0; i < out.length; i += 1) {
      const past = i / RATE;
      const runs = past < 0.05 ? (past / 0.05) ** 2 : Math.exp((0.05 - past) / 0.025);
      const again = past < second ? 0 : 0.5 * Math.exp((second - past) / 0.03);
      out[i] = noise() * (runs + again);
    }
    lowpass(lowpass(out, 1_100), 1_500);
    ping(out, Math.round(0.045 * RATE), between(chance, 85, 120), 0.04, 0.12);
    return struck(withoutRumble(out, 50, RATE));
  },
  // A heel, and then the sole, on loose ground.
  step: (version) => {
    const noise = noiseSource(229 + version);
    const chance = chanceOf(noise);
    const out = blank(0.34);
    const sole = between(chance, 0.07, 0.11);
    for (let i = 0; i < out.length; i += 1) {
      const past = i / RATE;
      const heel = Math.exp(-past / 0.016);
      const roll = past < sole ? 0 : 0.6 * Math.exp(-(past - sole) / 0.045);
      // Single stones give way under the boot.
      const loose = chance() < 0.02 ? 1.5 : 0.7;
      out[i] = noise() * (heel + roll) * loose;
    }
    lowpass(out, 2_600);
    ping(out, 0, 92, 0.03, 0.05);
    return struck(withoutRumble(out, 60, RATE));
  },
  // What runs along a string loses its high tones at each end (Karplus and Strong 1983).
  string: () => {
    const noise = noiseSource(239);
    const out = blank(2.9);
    const period = RATE / 146.83;
    // The mean of two neighbors takes half a step, and the rest makes up for a part of one.
    const long = Math.floor(period - 0.5);
    const rest = period - 0.5 - long;
    const line = Float32Array.from({ length: long }, (_, i) => {
      // Plucked at a fifth of its length, with the soft side of the thumb.
      const share = i / long;
      return (share < 0.2 ? share / 0.2 : (1 - share) / 0.8) - 0.5 + 0.08 * noise();
    });
    const lean = (1 - rest) / (1 + rest);
    let [at, before, turnedIn, turnedOut] = [0, 0, 0, 0];
    for (let i = 0; i < out.length; i += 1) {
      const now = line[at]!;
      const mean = 0.9965 * 0.5 * (now + before);
      before = now;
      turnedOut = lean * mean + turnedIn - lean * turnedOut;
      turnedIn = mean;
      line[at] = turnedOut;
      out[i] = now;
      at = (at + 1) % long;
    }
    // What a body gives to the air goes with how fast it shakes, so high tones win (derived).
    const body = out.map((value, i) => 8 * (value - (out[i - 1] ?? 0)));
    ring(body, out, 108, 0.02, 0.05);
    ring(body, out, 212, 0.012, 0.04);
    return struck(withoutRumble(body, 60, RATE));
  },
  // The tones of a church bell (textbook ratios), and pairs of them that are not quite equal.
  bell: () => {
    const out = blank(5.2);
    const hit = blank(5.2);
    const noise = noiseSource(251);
    for (let i = 0; i < 60; i += 1) hit[i] = noise() * Math.exp(-i / 18);
    for (const [ratio, long, share] of [
      [0.5, 2.6, 0.5],
      [0.5015, 2.4, 0.3],
      [1, 1.7, 0.8],
      [1.003, 1.6, 0.4],
      [1.189, 1.5, 0.9],
      [1.5, 0.8, 0.35],
      [2, 1.1, 1],
      [2.005, 1, 0.4],
      [2.52, 0.5, 0.4],
      [2.67, 0.45, 0.35],
      [3.01, 0.4, 0.45],
      [4.17, 0.25, 0.3],
    ] as const)
      ring(out, hit, 349 * ratio, long, share);
    return struck(out);
  },
  quake: () => {
    const noise = noiseSource(263);
    const out = blank(13, LOW_RATE);
    let grit = 1;
    for (let i = 0; i < out.length; i += 1) {
      const past = i / LOW_RATE;
      if (i % 1_300 === 0) grit = 0.65 + 0.35 * noise();
      // First the quick waves, then the ones that shake sideways, then what is scattered.
      const first = 0.5 * smoothstep(0, 0.2, past) * Math.exp(-past / 3);
      const second = past < 2.6 ? 0 : smoothstep(2.6, 3.5, past) * Math.exp((2.6 - past) / 2.7);
      out[i] = noise() * (first + second) * grit;
    }
    lowpass(lowpass(lowpass(out, 75, LOW_RATE), 90, LOW_RATE), 130, LOW_RATE);
    withoutRumble(out, 22, LOW_RATE);
    // What is loose rattles along, an octave higher. Small loudspeakers show only that.
    let loudest = 0;
    for (const value of out) loudest = Math.max(loudest, Math.abs(value));
    for (let i = 0; i < out.length; i += 1) {
      const value = (out[i]! / loudest) * 2.2;
      out[i] = Math.tanh(value) + 0.5 * Math.max(0, value) ** 2 * Math.exp(-Math.abs(value));
    }
    return struck(withoutRumble(out, 22, LOW_RATE), LOW_RATE);
  },
  thump: () => {
    const noise = noiseSource(277);
    const out = blank(1.5, LOW_RATE);
    let turn = 0;
    for (let i = 0; i < out.length; i += 1) {
      const past = i / LOW_RATE;
      turn += (2 * Math.PI * (36 + 85 * Math.exp(-past / 0.06))) / LOW_RATE;
      out[i] = Math.sin(turn) * Math.exp(-past / 0.2) + 0.35 * noise() * Math.exp(-past / 0.09);
    }
    return struck(lowpass(out, 700, LOW_RATE), LOW_RATE);
  },
};

/** How many versions of a sound there are, so that none is heard twice in a row. */
export const VERSIONS: Record<HitName, number> = {
  slap: 5,
  creak: 5,
  blow: 3,
  grind: 2,
  door: 1,
  shut: 1,
  step: 4,
  flap: 4,
  string: 1,
  bell: 1,
  quake: 1,
  thump: 1,
};

export const loopOf = (name: LoopName): Sample => LOOPS[name]();
export const hitOf = (name: HitName, version = 0): Sample =>
  HITS[name](clamp(version, 0, VERSIONS[name] - 1));
