/**
 * How an ear finds what people do in the noise of a world.
 *
 * Noise hides only what lies in the same narrow band (Fletcher 1940). Two ears find a sound that
 * comes from another side up to 15 decibels below that (Hirsh 1948, for deep tones), and a mind that
 * has settled on a place follows a voice through a crowd (Cherry 1953). One loudspeaker takes all of
 * that away. So this law gives it back: what a real ear would still find there is played so that it
 * can be found here as well. It adds nothing that the air did not carry. What lies deeper in the
 * noise, or below the threshold of hearing, stays lost.
 */

import { clamp, lerp, smoothstep } from '../core/math.ts';
import { BANDS, LASTING, hitIn, voiceIn, type Lasting } from './recipes.ts';
import type { HitName } from './samples.ts';

/** What the filters of a sound are set to, and how loud it is played. */
interface State {
  gain: number;
  hertz: number;
  rate: number;
}

/** Decibels below the noise of its band at which an ear still finds something (see above). */
const FINDS = { passing: 6, settled: 18 };
/** Decibels above the noise of its band at which a loudspeaker shows it plainly (estimate). */
const PLAIN = 19;
/** What is just found is played this far above the noise, so near and far stay apart (invented). */
const FAINT = 12;
/** Decibels by which a sound sinks for each one that it lies deeper than an ear finds (invented). */
const SINKS = 3;
/** Sounds of a few hundredths of a second need more, because an ear adds up over a fifth (Plomp). */
const SHORT = 4;
/**
 * Steps and voices belong to a place. They are found, but never stand in front of everything else,
 * and a voice goes on, so an ear finds it with less.
 */
const ASIDE: Partial<Record<HitName | Lasting, number>> = {
  string: 0,
  step: -7,
  talk: -9,
  street: -5,
};
/**
 * Decibels that something may be louder than everything else together, when it was lifted out of it.
 * A blow in a hall is found next to a storm, but never louder than in a quiet night (invented).
 */
const MOST = { struck: 10, work: 3, lasting: 0 };
/** From the sum of the bands, each a third of an octave, to all that is heard, in decibels. */
const WHOLE = 4.8;
/**
 * Decibels that something may be louder than it would be in a silence. Noise hides a sound, and an
 * ear that looks for it undoes that, but no noise makes it louder than it is (invented).
 */
const OVER_ALONE = 2;
/** Meters from which each doubling takes 6 dB from how far a sound is brought out of the noise. */
const CLOSE_METERS = 7;
/** Seconds over which the noise counts, so that no voice swells and sinks with each gust. */
const NOISE_SECONDS = 4;
/** Seconds in which a voice that lasts is brought out of the noise, or let go. */
const LIFTS_SECONDS = 1.5;
/** Seconds in which an ear settles on a place, and in which it loses it on the way. */
const SETTLES_SECONDS = 3;
const LEAVES_SECONDS = 0.8;
/** Meters per second at which an ear is on its way and no longer at a place. */
const ON_ITS_WAY = [2, 6] as const;
/** Meters up to which a mind settles on what somebody does, and from which it does not. */
const REACH = [25, 55] as const;

const decibelsOf = (gain: number): number => 20 * Math.log10(Math.max(gain, 1e-9));

/** The noise that is played in each band. */
export type Noise = readonly number[];

/** Adds up what the lasting voices play in each band, but for those that are left out. */
export function noiseOf(
  voices: Readonly<Record<Lasting, State>>,
  without: readonly Lasting[] = [],
): Noise {
  return BANDS.map((band) => {
    let sum = 1e-12;
    for (const name of LASTING) {
      const voice = voices[name];
      if (voice.gain <= 0 || without.includes(name)) continue;
      sum += 10 ** ((decibelsOf(voice.gain) + voiceIn(name, voice, band)) / 10);
    }
    return 10 * Math.log10(sum);
  });
}

/** How far a share of a sound stands above the noise in the band where it does so most. */
const above = (noise: Noise, gain: number, share: (band: number) => number): number =>
  Math.max(...BANDS.map((band, i) => decibelsOf(gain) + share(band) - noise[i]!));

/** Decibels by which something can be lifted until it is louder than all the rest. */
const roomFor = (noise: Noise, gain: number, most: number): number =>
  Math.max(
    0,
    10 * Math.log10(noise.reduce((sum, level) => sum + 10 ** (level / 10), 0)) +
      WHOLE +
      most -
      decibelsOf(gain),
  );

/** An ear that settles on a place, and finds there what people do. */
export class Attention {
  private settled = 0;
  private noise: Noise | null = null;
  /** Seconds since the last moment. */
  private passed = 0;
  /** Decibels by which each lasting voice is brought out of the noise just now. */
  private readonly lifts = new Map<Lasting, number>();
  private last: { x: number; y: number; z: number } | null = null;

  /** Takes in where the ear is, some seconds after the last time. */
  at({ x, y, z }: { x: number; y: number; z: number }, seconds: number): void {
    const { last } = this;
    this.last = { x, y, z };
    if (!last || seconds <= 0) return;
    const speed = Math.hypot(x - last.x, y - last.y, z - last.z) / seconds;
    const target = smoothstep(ON_ITS_WAY[1], ON_ITS_WAY[0], speed);
    const slow = target > this.settled ? SETTLES_SECONDS : LEAVES_SECONDS;
    this.settled += (target - this.settled) * (1 - Math.exp(-seconds / slow));
  }

  /** Takes in the noise of some seconds. */
  take(noise: Noise, seconds: number): void {
    const share = this.noise ? 1 - Math.exp(-seconds / NOISE_SECONDS) : 1;
    this.noise = noise.map((level, i) => {
      const before = 10 ** ((this.noise?.[i] ?? level) / 10);
      return 10 * Math.log10(before + (10 ** (level / 10) - before) * share);
    });
    this.passed = seconds;
  }

  /**
   * How loud a single sound that somebody makes is played. `alone` is how loud it would be played
   * without any noise.
   */
  hit(name: HitName, state: State, meters: number, alone: number): number {
    const share = (band: number): number => hitIn(name, state, band);
    const most = name === 'blow' || name === 'grind' ? MOST.work : MOST.struck;
    return (
      state.gain *
      10 ** (this.lift(state.gain, share, meters, ASIDE[name] ?? SHORT, most, alone) / 20)
    );
  }

  /** The same for a voice that lasts, which has to be left out of the noise. */
  voice(name: Lasting, state: State, meters: number, alone: number): number {
    const share = (band: number): number => voiceIn(name, state, band);
    const target = this.lift(state.gain, share, meters, ASIDE[name] ?? 0, MOST.lasting, alone);
    const before = this.lifts.get(name) ?? target;
    const now = before + (target - before) * (1 - Math.exp(-this.passed / LIFTS_SECONDS));
    this.lifts.set(name, now);
    return state.gain * 10 ** (now / 20);
  }

  /** Decibels that bring what stands so far above the noise to where a loudspeaker shows it. */
  private lift(
    gain: number,
    share: (band: number) => number,
    meters: number,
    short: number,
    most: number,
    alone: number,
  ): number {
    const noise = this.noise ?? BANDS.map(() => -120);
    const stands = above(noise, gain, share);
    const plain = PLAIN + short;
    if (stands >= plain) return 0;
    const near = smoothstep(REACH[1], REACH[0], meters);
    const finds = lerp(FINDS.passing, FINDS.settled, this.settled * near);
    const found = (stands + finds) / (plain + finds);
    // Below what an ear finds, a sound sinks fast, but nothing is ever switched off by a small step.
    const wanted =
      (found > 0 ? lerp(FAINT + short, plain, found) : FAINT + short + SINKS * (stands + finds)) -
      20 * Math.log10(Math.max(1, meters / CLOSE_METERS));
    const room = Math.min(
      roomFor(noise, gain, most),
      decibelsOf(alone) + OVER_ALONE - decibelsOf(gain),
    );
    return clamp(wanted - stands, 0, Math.max(0, room));
  }
}
