import { describe, expect, it } from 'vitest';
import { SIZE, type Side } from '../../objects/src/body/skeleton.ts';
import type { BodySelf, BodyWorld } from '../../objects/src/body/traits.ts';
import { treadOf } from '../../objects/src/body/walk.ts';
import { strideOf, Walker, type Footing } from '../../src/view/steps.ts';

const self = (change: Partial<BodySelf> = {}): BodySelf => ({
  ...{ key: 5, female: true, ageYears: 34, bornHere: false, yearsHere: 3 },
  ...{ health: 1, morale: 0.7, tired: 0.1, suitKilograms: 40, ...change },
});
const world = (gravity: number): BodyWorld => ({
  ...{ gravity, airDensity: 0, windSpeed: 0, windHeading: 0, storm: 0, footing: 'soil' },
});

const PEOPLE: [string, BodySelf, number][] = [
  ['somebody on Mars', self(), 3.7],
  ['somebody born under little weight', self({ bornHere: true, ageYears: 20 }), 1.35],
  ['an old and tired person', self({ ageYears: 78, tired: 0.7 }), 9.1],
  ['a child on a heavy world', self({ ageYears: 9 }), 14],
];

/** Starts, walks around a bend, stops, turns around on the spot, and walks off again. */
function way(speed: number, scale: number): Footing[] {
  const list: Footing[] = [];
  let [x, z, heading, pace] = [0, 0, 0.3, 0];
  const step = 1 / 60;
  for (let seconds = 0; seconds < 26; seconds += step) {
    const wanted = (seconds > 1 && seconds < 12) || (seconds > 18 && seconds < 24) ? 1 : 0;
    pace += Math.max(-step / 0.7, Math.min(step / 0.7, wanted - pace));
    if (seconds > 5 && seconds < 7) heading += 0.7 * step;
    if (seconds > 14 && seconds < 15.6) heading += (Math.PI / 1.6) * step;
    x += Math.sin(heading) * pace * speed * step;
    z += Math.cos(heading) * pace * speed * step;
    const height = (u: number, v: number): number =>
      0.06 * Math.sin(u * 0.5) + 0.04 * Math.cos(v * 0.4);
    list.push({ seconds, x, y: height(x, z), z, heading, scale, height, wind: null, pace: 0 });
  }
  return list;
}

/** Where the heel and the ball of a foot are in the world. */
function soles(footing: Footing, leg: ReturnType<Walker['at']>['legs'][Side]) {
  const { x, y, z, heading, scale } = footing;
  const [sin, cos] = [Math.sin(heading), Math.cos(heading)];
  return [SIZE.heel, SIZE.ball].map((part) => {
    const [s, c] = [Math.sin(leg.pitch), Math.cos(leg.pitch)];
    const on = SIZE.ankle * s + part * c;
    const lx = leg.ankle[0] + Math.sin(leg.yaw) * on;
    const lz = leg.ankle[2] + Math.cos(leg.yaw) * on;
    return [
      x + scale * (cos * lx + sin * lz),
      y + scale * (leg.ankle[1] - SIZE.ankle * c + part * s),
      z + scale * (cos * lz - sin * lx),
    ] as const;
  });
}

describe.each(PEOPLE)('%s', (_, body, gravity) => {
  const stride = strideOf(treadOf(body, world(gravity)));
  const walker = new Walker(stride);
  const moments = way(stride.tread.speed, stride.tread.scale).map((footing) => {
    const pose = walker.at(footing);
    const { L, R } = pose.legs;
    return {
      footing,
      pose,
      down: { L: walker.isDown('L'), R: walker.isDown('R') },
      feet: { L: soles(footing, L), R: soles(footing, R) },
    };
  });

  it('does not slide', () => {
    const list: number[] = [];
    for (const side of ['L', 'R'] as const) {
      let sum = 0;
      moments.slice(1).forEach((now, i) => {
        const before = moments[i]!;
        if (now.down[side] && before.down[side]) {
          const slip = [0, 1].map((k) => {
            const [a, b] = [before.feet[side][k]!, now.feet[side][k]!];
            return Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
          });
          sum += Math.min(...slip);
        } else {
          list.push(sum);
          sum = 0;
        }
      });
    }
    // A foot may turn on its ball where somebody turns around on the spot.
    expect(Math.max(...list)).toBeLessThan(0.04);
    list.sort((a, b) => a - b);
    expect(list[list.length >> 1]).toBeLessThan(0.001);
  });

  it('never jumps', () => {
    let worst = 0;
    moments.slice(1).forEach((now, i) => {
      for (const side of ['L', 'R'] as const) {
        const [a, b] = [moments[i]!.feet[side], now.feet[side]];
        const far = Math.max(
          ...a.map((p, k) => Math.hypot(...p.map((v, axis) => v - b[k]![axis]!))),
        );
        worst = Math.max(worst, far);
      }
    });
    // A foot in the air is a few times as fast as the body, and no faster.
    expect(worst * 60).toBeLessThan(5);
  });

  it('takes the steps of its own walk on a long straight way', () => {
    // Far enough from the start and from the bend.
    const steady = moments.filter(({ footing }) => footing.seconds > 8 && footing.seconds < 11.8);
    const landings = steady.filter((now, i) => i > 0 && now.down.L && !steady[i - 1]!.down.L);
    const [first, last] = [landings[0]!.footing, landings.at(-1)!.footing];
    const whole = Math.hypot(last.x - first.x, last.z - first.z) / (landings.length - 1);
    expect(whole / stride.tread.meters).toBeGreaterThan(0.95);
    expect(whole / stride.tread.meters).toBeLessThan(1.05);
  });

  it('stands on both feet once it has stopped', () => {
    for (const seconds of [13.9, 17.9, 25.9]) {
      const { pose } = moments[Math.round(seconds * 60)]!;
      const { L, R } = pose.legs;
      expect(L.ankle[1] + R.ankle[1]).toBeLessThan(0.24);
      expect(Math.abs(L.ankle[2] - R.ankle[2])).toBeLessThan(0.2);
      expect(L.ankle[0] - R.ankle[0]).toBeGreaterThan(0.12);
    }
  });
});
