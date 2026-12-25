/**
 * The center of mass between two touchdowns, solved instead of drawn.
 *
 * In the air nothing but gravity acts, so its path is a parabola. On the ground the legs push, and
 * they can only push, never pull. The pushes have the first term of the series that Alexander and Jayes
 * (1980, "Fourier analysis of forces exerted in walking and running") fitted to people. They are
 * integrated twice by hand, so that any moment can be asked for.
 */

/** The push of one foot in a lope: how long, and how much speed it gives in all. */
export interface Thrust {
  contact: number;
  impulse: number;
}

/** Acceleration, speed, and way that a push has given some seconds after touchdown. */
export type Motion = [acceleration: number, speed: number, way: number];

function thrustAt({ contact, impulse }: Thrust, time: number, out: Motion): Motion {
  const share = Math.max(0, Math.min(1, time / contact)) * Math.PI;
  out[0] = time > 0 && time < contact ? ((impulse * Math.PI) / (2 * contact)) * Math.sin(share) : 0;
  out[1] = (impulse / 2) * (1 - Math.cos(share));
  out[2] =
    ((impulse * contact) / (2 * Math.PI)) * (share - Math.sin(share)) +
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
 * One step in the vertical. A walking body rides over the standing leg like a pendulum on its head:
 * both feet together push hardest between two steps. A loping body is thrown by one foot at a time.
 */
export interface Bounce {
  seconds: number;
  /** 1 is walking, 0 a lope. Between them, near the change, a body does some of both. */
  arch: number;
  /** Rise of a walking body, and the moment when both feet push hardest. */
  rise: number;
  peak: number;
  own: Thrust;
  /** The foot before, and how long it had been on the ground at this touchdown. */
  last: Thrust;
  lastAge: number;
}

const scratch: Motion = [0, 0, 0];

/** What weight and both feet do to the center of mass after a touchdown, without its first speed. */
export function bounceAt(bounce: Bounce, gravity: number, time: number, out: Motion): Motion {
  const { own, last, lastAge, arch, rise, peak, seconds } = bounce;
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
    const size = Math.min(rise / 2, (0.9 * gravity) / (rate * rate)) * arch;
    const [now, then] = [rate * (time - peak), -rate * peak];
    out[0] += size * rate * rate * Math.cos(now);
    out[1] += size * rate * (Math.sin(now) - Math.sin(then));
    out[2] += size * (Math.cos(then) - Math.cos(now) - rate * Math.sin(then) * time);
  }
  return out;
}

/** Vertical speed and height at each touchdown of a gait that repeats, the first one at 0. */
export function settle(
  steps: readonly Bounce[],
  gravity: number,
): { speed: number; height: number }[] {
  const ends = steps.map((step) => bounceAt(step, gravity, step.seconds, [0, 0, 0]));
  let speed = 0;
  let height = 0;
  let total = 0;
  steps.forEach((step, i) => {
    height += speed * step.seconds + ends[i]![2];
    speed += ends[i]![1];
    total += step.seconds;
  });
  // The first speed that brings the body back to the same height.
  const first = -height / total;
  let at = { speed: first, height: 0 };
  return steps.map((step, i) => {
    const now = at;
    at = {
      speed: now.speed + ends[i]![1],
      height: now.height + now.speed * step.seconds + ends[i]![2],
    };
    return now;
  });
}
