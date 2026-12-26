/**
 * The light of a film in which many days pass within seconds.
 *
 * Their own days and nights would only flicker. So one day of light passes over all of them, and it
 * ends with the light of now. Most of it is day, because in the dark nobody sees what has changed.
 */

import { lerp, smoothstep } from '../core/math.ts';

/** How long a moment of the night stays, compared with one of the day. */
const NIGHT = 0.2;
/** Heights of the star, as sines, between which it becomes night. */
const DUSK = { dark: -0.2, light: 0.02 };
const STEPS = 240;

/**
 * The hour of each moment of such a film, by the share of it that has passed.
 *
 * @param now The hour in which the film ends, from 0 at midnight to 1.
 * @param sineAt Height of the star at an hour, as a sine.
 */
export function lightOver(
  now: number,
  sineAt: (clock: number) => number,
): (share: number) => number {
  const hourAt = (step: number): number => (now + step / STEPS) % 1;
  // How much of the film has passed when each step of the day begins.
  const passed = [0];
  for (let i = 0; i < STEPS; i += 1) {
    const isDay = smoothstep(DUSK.dark, DUSK.light, sineAt(hourAt(i + 0.5)));
    passed.push(passed[i]! + lerp(NIGHT, 1, isDay));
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
