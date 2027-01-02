/**
 * The light of a film in which many days pass within seconds.
 *
 * Their own days and nights would only flicker. So one day of light passes over all of them, and it
 * ends with the light of now. Most of it is day, because in the dark nobody sees what has changed.
 * Dawn and dusk take their time, for they are what is worth looking at in the light itself.
 */

import { lerp, smoothstep } from '../core/math.ts';

/** How long a moment of the night stays, compared with one of the day. */
const NIGHT = 0.2;
/** Heights of the star, as sines, between which it becomes night. */
const DUSK = { dark: -0.2, light: 0.02 };
/** Heights between which dusk and dawn pass, and how much longer each moment of them stays. */
const TWILIGHT = { night: -0.32, dark: -0.16, light: 0, day: 0.16, longer: 1.6 };
const STEPS = 240;

/** How much of a living colony somebody sees again who comes back: real days, in seconds of film. */
export const RECALLED = { days: 2, seconds: 20 };

/** How long a moment of the film stays, by the height of the star as a sine. */
function staysInFilm(sine: number): number {
  const isDay = smoothstep(DUSK.dark, DUSK.light, sine);
  const { night, dark, light, day, longer } = TWILIGHT;
  const isTwilight = smoothstep(night, dark, sine) * smoothstep(day, light, sine);
  return lerp(NIGHT, 1, isDay) + longer * isTwilight;
}

/**
 * The hour of each moment of such a film, by the share of it that has passed.
 *
 * @param now The hour in which the film ends, from 0 at midnight to 1.
 * @param sineAt Height of the star at an hour, as a sine.
 * @param stays How long a moment stays under a star of such a height, at such an hour, against all others.
 */
export function lightOver(
  now: number,
  sineAt: (clock: number) => number,
  stays: (sine: number, clock: number) => number = staysInFilm,
): (share: number) => number {
  const hourAt = (step: number): number => (now + step / STEPS) % 1;
  // How much of the film has passed when each step of the day begins.
  const passed = [0];
  for (let i = 0; i < STEPS; i += 1) {
    const clock = hourAt(i + 0.5);
    passed.push(passed[i]! + stays(sineAt(clock), clock));
  }
  const whole = passed[STEPS]!;
  return (share) => {
    const at = Math.min(1, Math.max(0, share)) * whole;
    const after = Math.min(
      STEPS,
      Math.max(
        1,
        passed.findIndex((one) => one >= at),
      ),
    );
    const [from, to] = [passed[after - 1]!, passed[after]!];
    return hourAt(after - 1 + (at - from) / (to - from));
  };
}
