/**
 * The center of mass between two touchdowns, solved instead of drawn.
 *
 * In the air nothing but gravity acts, so its path is a parabola. On the ground the legs push, and
 * they can only push, never pull. The pushes have the first term of the series that Alexander and Jayes
 * (1980, "Fourier analysis of forces exerted in walking and running") fitted to people. They are
 * integrated twice by hand, so that any moment can be asked for.
 */

/**
 * The push of one foot in a lope: how long, and how much speed it gives in all. With `early` the
 * push is hardest before the middle, as in runners. The body then leaves the ground higher than it
 * came down, on a longer leg. 0 is even, and more than 0.5 would pull.
 */
export interface Thrust {
  contact: number;
  impulse: number;
  early: number;
}

/** Acceleration, speed, and way that a push has given some seconds after touchdown. */
export type Motion = [acceleration: number, speed: number, way: number];

function thrustAt({ contact, impulse, early }: Thrust, time: number, out: Motion): Motion {
  const share = Math.max(0, Math.min(1, time / contact)) * Math.PI;
  const [sin, cos] = [Math.sin(share), Math.cos(share)];
  const inside = time > 0 && time < contact;
  out[0] = inside ? ((impulse * Math.PI) / (2 * contact)) * sin * (1 + 2 * early * cos) : 0;
  out[1] = (impulse / 2) * (1 - cos + early * sin * sin);
  out[2] =
    ((impulse * contact) / (2 * Math.PI)) * (share - sin + (early / 2) * (share - sin * cos)) +
    Math.max(0, time - contact) * impulse;
  return out;
}

/**
 * Two more pushes that begin and end softly, inside the ground contact: one that changes the speed,
 * and one that only changes the place. With them the center of mass meets any place and any speed at
 * the next touchdown.
 */
export function steerAt(
  window: number,
  change: number,
  shift: number,
  time: number,
  out: Motion,
): Motion {
  const share = Math.max(0, Math.min(1, time / window));
  const angle = share * Math.PI * 2;
  const [s1, c1] = [Math.sin(angle), Math.cos(angle)];
  const [s2, c2] = [2 * s1 * c1, 2 * c1 * c1 - 1];
  const turn = Math.PI * 2;
  const inside = time > 0 && time < window;
  out[0] = inside ? (change * (1 - c1)) / window + shift * (s1 - 0.5 * s2) : 0;
  out[1] = change * (share - s1 / turn) + (shift * window * (1 - c1 - 0.25 * (1 - c2))) / turn;
  out[2] =
    change * window * ((share * share) / 2 + (c1 - 1) / (turn * turn)) +
    (shift * window * window * (0.75 * share - s1 / turn + s2 / (8 * turn))) / turn +
    Math.max(0, time - window) * change;
  return out;
}

/** The two pushes that lead from one place and speed to another. */
export function steer(
  window: number,
  seconds: number,
  speedChange: number,
  way: number,
): [change: number, shift: number] {
  const left = way - speedChange * (seconds - window / 2);
  return [speedChange, (left * Math.PI * 8) / (3 * window * window)];
}

/**
 * One step in the vertical. A walking body rides over the standing leg, which gives way under the
 * landing and straightens again: `ridden` in beats.ts finds that path. A loping body is thrown by one
 * foot at a time.
 */
export interface Bounce {
  seconds: number;
  /** 1 is walking, 0 a lope. Between them, near the change, a body does some of both. */
  arch: number;
  /** Path of a walking body: how much of one, two, and three swings in a step it has. */
  waves: Waves;
  own: Thrust;
  /** The foot before, and how long it had been on the ground at this touchdown. */
  last: Thrust;
  lastAge: number;
}

/** Share of the cosine and of the sine of each swing, in meters. */
export type Waves = readonly (readonly [cos: number, sin: number])[];

const scratch: Motion = [0, 0, 0];

/** What weight and both feet do to the center of mass after a touchdown, without its first speed. */
export function bounceAt(bounce: Bounce, gravity: number, time: number, out: Motion): Motion {
  const { own, last, lastAge, arch, waves, seconds } = bounce;
  out[0] = out[1] = out[2] = 0;
  if (arch < 1) {
    thrustAt(own, time, out);
    thrustAt(last, lastAge, scratch);
    const [, speed, way] = scratch;
    thrustAt(last, lastAge + time, scratch);
    const share = 1 - arch;
    out[0] = share * (out[0] + scratch[0] - gravity);
    out[1] = share * (out[1] + scratch[1] - speed - gravity * time);
    out[2] = share * (out[2] + scratch[2] - way - speed * time - (gravity * time * time) / 2);
  }
  if (arch > 0) {
    const rate = (Math.PI * 2) / seconds;
    // The first swing gives all others. This runs often, so it makes no arrays.
    const c1 = Math.cos(rate * time);
    const s1 = Math.sin(rate * time);
    let c = 1;
    let s = 0;
    let pull = 0;
    let climb = 0;
    let up = 0;
    for (let i = 0; i < waves.length; i += 1) {
      const wave = waves[i]!;
      const cos = wave[0];
      const sin = wave[1];
      const turned = c * c1 - s * s1;
      s = s * c1 + c * s1;
      c = turned;
      const pace = rate * (i + 1);
      pull -= pace * pace * (cos * c + sin * s);
      climb += pace * (sin * (c - 1) - cos * s);
      up += cos * (c - 1) + sin * (s - pace * time);
    }
    out[0] += arch * pull;
    out[1] += arch * climb;
    out[2] += arch * up;
  }
  return out;
}

/** Vertical speed at the touchdowns of a step that goes on forever and comes down where it began. */
export const settle = (step: Bounce, gravity: number): number =>
  -bounceAt(step, gravity, step.seconds, [0, 0, 0])[2] / step.seconds;
