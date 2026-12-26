import {
  Color,
  Matrix4,
  MeshStandardMaterial,
  Object3D,
  Skeleton,
  SkinnedMesh,
  Vector3,
} from 'three';
import { beforeAll, describe, expect, it } from 'vitest';
import { BONE_NUMBERS, BONES, bonesFrom, solveBones } from '../src/body/bones';
import { gaitAt, habitsOf, LEG } from '../src/body/gait';
import { canStand, leanAgainst, windOn } from '../src/body/gusts';
import { kneeOf, lot, type Pose, SIZE, type Triple } from '../src/body/skeleton';
import { type BodySelf, type BodyWorld, tiredness } from '../src/body/traits';
import { type Journey, journeyOf, type Tread, treadOf, waitOf } from '../src/body/walk';
import type { Motion } from '../src/contract';
import { createRandom } from '../src/kit/random';
import { SurfaceKit } from '../src/kit/surfaces';
import { definition, type Figure } from '../src/objects/person/index';

const place = (gravity: number, airDensity = 0, windSpeed = 0, storm = 0): BodyWorld => ({
  gravity,
  airDensity,
  windSpeed,
  windHeading: 2,
  storm,
  footing: 'soil',
});
const WORLDS: Record<string, BodyWorld> = {
  moon: place(1.6),
  thick: place(2.6, 3, 4),
  mars: place(3.7, 0.015, 7),
  windy: place(5.1, 1.3, 11, 0.15),
  trappist: place(8, 1.2, 9, 0.3),
  earth: place(9.81, 1.2, 3),
  dark: place(14.3, 0.033, 2),
  giant: place(18.2, 1.6, 7),
};
const person = (change: Partial<BodySelf> = {}): BodySelf => ({
  key: 3,
  female: false,
  ageYears: 34,
  bornHere: false,
  yearsHere: 8,
  health: 1,
  morale: 0.7,
  tired: 0.1,
  suitKilograms: 40,
  ...change,
});

/** Anybody on any world, drawn from a number. */
function anybody(n: number): [BodySelf, BodyWorld] {
  const draw = (place: number, low: number, high: number): number =>
    low + (high - low) * lot(n, place);
  const bornHere = draw(1, 0, 1) > 0.6;
  return [
    {
      key: n * 7,
      female: draw(2, 0, 1) > 0.5,
      ageYears: draw(3, bornHere ? 5 : 18, 92),
      bornHere,
      yearsHere: draw(4, 0, 1) ** 2 * 30,
      health: draw(5, 0.4, 1),
      morale: draw(6, 0, 1),
      tired: draw(7, 0, 1),
      suitKilograms: draw(8, 20, 70),
    },
    {
      gravity: draw(9, 1.2, 19),
      airDensity: draw(10, 0, 1) ** 3 * 4,
      windSpeed: draw(11, 0, 13),
      windHeading: draw(12, 0, 6.28),
      storm: draw(13, 0, 1) > 0.75 ? draw(14, 0, 0.25) : 0,
      footing: draw(15, 0, 1) > 0.8 ? 'ice' : 'soil',
    },
  ];
}
const CROWD = 300;

/** Every joint of a pose on the ground plane of the way, in meters of the figure. */
function joints(journey: Journey, seconds: number): Triple[] {
  const { x, y, z, heading, pose } = journey.at(seconds);
  const { scale } = journey;
  const [s, c] = [Math.sin(heading), Math.cos(heading)];
  const out = ([a, b, d]: Triple): Triple => [
    x / scale + a * c + d * s,
    y / scale + b,
    z / scale - a * s + d * c,
  ];
  return [
    pose.pelvis,
    pose.arms.L.wrist,
    pose.arms.R.wrist,
    ankle(pose, 'L'),
    ankle(pose, 'R'),
  ].map(out);
}
const ankle = (pose: Pose, side: 'L' | 'R'): Triple => pose.legs[side].ankle;

function hipOf(pose: Pose, side: 'L' | 'R'): Triple {
  const sign = side === 'L' ? 1 : -1;
  const [x, y, z] = pose.pelvisTurn;
  const [a, b, c, d, e, f] = [
    Math.cos(x),
    Math.sin(x),
    Math.cos(y),
    Math.sin(y),
    Math.cos(z),
    Math.sin(z),
  ];
  const h = sign * SIZE.hipHalf;
  return [
    pose.pelvis[0] + (c * e + d * b * f) * h,
    pose.pelvis[1] + a * f * h,
    pose.pelvis[2] + (c * b * f - d * e) * h,
  ];
}
const span = (a: Triple, b: Triple): number => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);

/** The lowest points of a boot: edge of the heel, ball, and tip of the toes, over the ground. */
function sole(pose: Pose, side: 'L' | 'R'): [heel: number, ball: number, tip: number] {
  const { ankle: at, pitch, toe = 0 } = pose.legs[side];
  const [s, c] = [Math.sin(pitch), Math.cos(pitch)];
  const ball = at[1] - SIZE.ankle * c + SIZE.ball * s;
  return [
    at[1] - SIZE.ankle * c + SIZE.heel * s,
    ball,
    ball + (SIZE.toe - SIZE.ball) * Math.sin(pitch + toe),
  ];
}

describe('the center of mass', () => {
  it.each(Object.entries(WORLDS))('obeys the gravity of %s', (_, world) => {
    for (const self of [person(), person({ bornHere: true, ageYears: 22 })]) {
      const tread = treadOf(self, world);
      const count = 4000;
      const step = tread.seconds / count;
      const height = (i: number): number => tread.at(i * step).pelvis[1] * tread.scale;
      let sum = 0;
      let flying = 0;
      for (let i = 0; i < count; i += 1) {
        const pull = (height(i + 1) - 2 * height(i) + height(i - 1)) / step ** 2;
        sum += pull;
        expect(pull).toBeGreaterThan(-world.gravity - 0.02);
        const pose = tread.at(i * step);
        const down = Math.min(...sole(pose, 'L'), ...sole(pose, 'R'));
        // With both feet in the air the path is a parabola with the gravity of the place.
        if (down > 0.004) {
          flying += 1;
          expect(Math.abs(pull + world.gravity)).toBeLessThan(0.02);
        }
      }
      // A mean of zero is a push that carries the weight, no more and no less.
      expect(Math.abs(sum / count)).toBeLessThan(world.gravity * 0.001);
      if (world.gravity < 2) expect(flying / count).toBeGreaterThan(0.2);
      // Both feet leave the ground near a Froude number of 0.5 (Kram et al. 1997), not far below.
      const { gravity, speed } = habitsOf(self, world);
      const froude = speed ** 2 / (gravity * LEG);
      if (froude < 0.4) expect(flying).toBe(0);
      if (froude > 0.6) expect(flying).toBeGreaterThan(0);
    }
  });
});

describe('anybody anywhere', { timeout: 60_000 }, () => {
  it('has feet that stand still, and never sinks in', () => {
    let worst = 0;
    for (let n = 0; n < CROWD; n += 1) {
      const journey = journeyOf(...anybody(n), 9);
      const stands: Record<string, Triple | null> = { L: null, R: null };
      for (let t = 0; t < Math.min(60, journey.seconds); t += 1 / 30) {
        const { x, z, heading, pose } = journey.at(t);
        const [s, c] = [Math.sin(heading), Math.cos(heading)];
        for (const side of ['L', 'R'] as const) {
          const low = sole(pose, side);
          expect(Math.min(...low), `${n} ${t} ${side}`).toBeGreaterThan(-0.004);
          const { ankle: at, pitch, yaw, toe = 0 } = pose.legs[side];
          const flat = Math.abs(pitch) < 1e-9 && toe < 1e-9 && Math.abs(at[1] - SIZE.ankle) < 1e-3;
          if (!flat) {
            stands[side] = null;
            continue;
          }
          const spot: Triple = [
            x / journey.scale + at[0] * c + at[2] * s,
            yaw + heading,
            z / journey.scale - at[0] * s + at[2] * c,
          ];
          const before = stands[side];
          if (before) worst = Math.max(worst, span(before, spot));
          else stands[side] = spot;
        }
      }
    }
    expect(worst).toBeLessThan(0.005);
  });

  it('moves without a jump in place or speed at 240 pictures per second', () => {
    const frame = 1 / 240;
    let fastest = 0;
    let hardest = 0;
    let hardestAt = '';
    for (let n = 0; n < CROWD; n += 1) {
      const journey = journeyOf(...anybody(n + 1000), 7);
      const length = 5;
      const begin = lot(n, 77) * Math.max(0, journey.seconds - length);
      let a = joints(journey, begin);
      let b = joints(journey, begin + frame);
      for (let t = begin + 2 * frame; t < begin + length; t += frame) {
        const c = joints(journey, t);
        c.forEach((now, j) => {
          const [p, q] = [a[j]!, b[j]!];
          fastest = Math.max(fastest, span(now, q) / frame);
          const change = span(
            [now[0] - q[0], now[1] - q[1], now[2] - q[2]],
            [q[0] - p[0], q[1] - p[1], q[2] - p[2]],
          );
          if (change / frame > hardest) {
            hardest = change / frame;
            hardestAt = `person ${n + 1000}, joint ${j}, second ${t.toFixed(3)}`;
          }
        });
        a = b;
        b = c;
      }
    }
    console.log(`fastest joint ${fastest.toFixed(2)} m/s, largest change of speed in 1/240 s`);
    console.log(`${hardest.toFixed(3)} m/s, ${hardestAt}`);
    expect(fastest).toBeLessThan(9);
    expect(hardest).toBeLessThan(0.75);
  });

  it('bends no joint farther than a person can', () => {
    let longest = 0;
    let sharpest = 180;
    for (let n = 0; n < CROWD; n += 1) {
      const journey = journeyOf(...anybody(n + 2000), 6);
      for (let t = 0; t < Math.min(25, journey.seconds); t += 0.05) {
        const { pose } = journey.at(t);
        for (const side of ['L', 'R'] as const) {
          const hip = hipOf(pose, side);
          const { ankle: foot, pole, pitch } = pose.legs[side];
          const reach = span(hip, foot);
          longest = Math.max(longest, reach);
          const knee = kneeOf(hip, foot, pole);
          const cos =
            (SIZE.thigh ** 2 + SIZE.shin ** 2 - reach ** 2) / (2 * SIZE.thigh * SIZE.shin);
          const angle = (Math.acos(Math.max(-1, Math.min(1, cos))) * 180) / Math.PI;
          sharpest = Math.min(sharpest, angle);
          // The shin against the sole.
          const shin = Math.atan2(knee[2] - foot[2], knee[1] - foot[1]);
          const ankleDegrees = ((shin + pitch) * 180) / Math.PI;
          expect(ankleDegrees, `ankle of ${n + 2000} at ${t}`).toBeLessThan(48);
          expect(ankleDegrees, `ankle of ${n + 2000} at ${t}`).toBeGreaterThan(-62);
        }
        expect(Math.abs(pose.chestTurn[0])).toBeLessThan(1.45);
        expect(Math.abs(pose.chestTurn[2])).toBeLessThan(0.6);
      }
    }
    console.log(
      `longest leg ${longest.toFixed(4)} of 0.815 m, sharpest knee ${sharpest.toFixed(0)}°`,
    );
    expect(longest).toBeLessThan((SIZE.thigh + SIZE.shin) * 0.9995);
    expect(sharpest).toBeGreaterThan(38);
  });

  it('comes back to where it began, looking the same way', () => {
    for (let n = 0; n < 40; n += 1) {
      const journey = journeyOf(...anybody(n), [0, 0, 6, 1, 9, 8], { aside: 0.4 });
      const [a, b] = [journey.at(0), journey.at(journey.seconds - 1e-5)];
      expect(Math.hypot(a.x - b.x, a.z - b.z)).toBeLessThan(0.02);
      expect(Math.abs(Math.sin((a.heading - b.heading) / 2))).toBeLessThan(0.02);
    }
  });

  it('begins the next round without a jump', () => {
    let worst = 0;
    for (let n = 0; n < 60; n += 1) {
      const journey = journeyOf(...anybody(n), 7);
      const before = joints(journey, journey.seconds - 1e-4);
      joints(journey, journey.seconds + 1e-4).forEach((now, j) => {
        worst = Math.max(worst, span(now, before[j]!));
      });
    }
    expect(worst).toBeLessThan(0.005);
  });
});

/** How far a knee is bent, in degrees. 0 is a straight leg. */
function flexOf(pose: Pose, side: 'L' | 'R'): number {
  const reach = span(hipOf(pose, side), ankle(pose, side));
  const cos = (SIZE.thigh ** 2 + SIZE.shin ** 2 - reach ** 2) / (2 * SIZE.thigh * SIZE.shin);
  return 180 - (Math.acos(Math.max(-1, Math.min(1, cos))) * 180) / Math.PI;
}
const moments = (tread: Tread, count = 240): Pose[] =>
  Array.from({ length: count }, (_, i) => tread.at((tread.seconds * i) / count));
const mean = (values: readonly number[]): number =>
  values.reduce((sum, value) => sum + value, 0) / values.length;

describe('a leg', () => {
  /** Bend of the knee while the hips pass over the foot. */
  const overFoot = (self: BodySelf, world: BodyWorld): number => {
    let [best, bend] = [Infinity, 0];
    for (const pose of moments(treadOf(self, world))) {
      const { ankle: at, pitch } = pose.legs.L;
      const off = Math.abs(at[2] - pose.pelvis[2]);
      if (Math.abs(pitch) < 0.02 && at[1] < SIZE.ankle + 0.002 && off < best)
        [best, bend] = [off, flexOf(pose, 'L')];
    }
    return bend;
  };

  it('stands nearly straight under a rested person who walks', () => {
    for (const name of ['trappist', 'earth'])
      expect(overFoot(person(), WORLDS[name]!)).toBeLessThan(18);
    // Heavy weight and old age bend it, but nobody sneaks.
    expect(overFoot(person(), WORLDS.giant!)).toBeLessThan(30);
    expect(overFoot(person({ ageYears: 82 }), WORLDS.trappist!)).toBeLessThan(33);
  });

  it('does not snap at the touchdown', () => {
    let fastest = 0;
    for (const world of Object.values(WORLDS))
      for (const self of [person(), person({ bornHere: true, ageYears: 22 })]) {
        const tread = treadOf(self, world);
        const step = 1 / 240;
        for (let t = 0; t < tread.seconds; t += step) {
          const change = flexOf(tread.at(t + step), 'L') - flexOf(tread.at(t), 'L');
          fastest = Math.max(fastest, Math.abs(change) / step);
        }
      }
    console.log(`fastest knee ${fastest.toFixed(0)} degrees per second`);
    // Knees of people who walk reach about 400, and of runners 700 to 1000 degrees per second.
    expect(fastest).toBeLessThan(800);
  });

  it('gives way after a touchdown, and never pops while walking', () => {
    for (const name of ['trappist', 'earth', 'dark', 'giant']) {
      const tread = treadOf(person(), { ...WORLDS[name]!, windSpeed: 0, storm: 0 });
      const bend = (time: number): number => flexOf(tread.at(time), 'L');
      let fastest = 0;
      for (let t = 0; t < tread.seconds; t += 1 / 240)
        fastest = Math.max(fastest, Math.abs(bend(t + 1 / 240) - bend(t)) * 240);
      // People who walk reach about 400 (Perry 1992), and a little more with quick feet.
      expect(fastest, name).toBeLessThan(470);
      // The left foot meets the ground at the beginning of the round.
      expect(bend(0), name).toBeGreaterThan(7);
      expect(bend(0), name).toBeLessThan(19);
      expect(bend(0.1) - bend(0), name).toBeGreaterThan(4);
    }
  });

  it('gives way the more, the more there is to carry', () => {
    const sinks = (world: BodyWorld): number => {
      const tread = treadOf(person(), { ...world, windSpeed: 0, storm: 0 });
      return flexOf(tread.at(0.14), 'L') - flexOf(tread.at(0), 'L');
    };
    expect(sinks(WORLDS.giant!)).toBeGreaterThan(sinks(WORLDS.trappist!) + 5);
  });

  it('opens wide in flight, and never lets the boot hang like a flipper', () => {
    for (const self of [person(), person({ bornHere: true, ageYears: 26 })]) {
      const journey = journeyOf(self, WORLDS.moon!, 25, { back: false });
      let widest = 0;
      for (let t = 0; t < journey.seconds; t += 1 / 60) {
        const { pose } = journey.at(t);
        const [left, right] = [ankle(pose, 'L'), ankle(pose, 'R')];
        if (Math.min(...sole(pose, 'L'), ...sole(pose, 'R')) > 0.004)
          widest = Math.max(widest, Math.abs(left[2] - right[2]));
        for (const side of ['L', 'R'] as const) {
          const { ankle: at, pole, pitch } = pose.legs[side];
          const knee = kneeOf(hipOf(pose, side), at, pole);
          const bent = Math.atan2(knee[2] - at[2], knee[1] - at[1]) + pitch;
          expect((bent * 180) / Math.PI).toBeGreaterThan(-40);
        }
      }
      expect(widest).toBeGreaterThan(0.35);
    }
  });

  it('does not let somebody squat who has just landed on a light world', () => {
    // Standing hips are at 0.9. The lowest here belong to somebody who brakes on the Moon.
    for (const world of [WORLDS.moon!, WORLDS.mars!])
      for (let key = 0; key < 8; key += 1) {
        const journey = journeyOf(person({ key, yearsHere: 0.02 }), world, 12);
        for (let t = 0; t < journey.seconds; t += 0.05)
          expect(journey.at(t).pose.pelvis[1]).toBeGreaterThan(0.74);
      }
  });

  it('climbs a hill with the hips as high over the ground as on the plain', () => {
    const world = { ...WORLDS.mars!, windSpeed: 0 };
    const height = (_x: number, z: number): number => 0.12 * z;
    const journey = journeyOf(person(), world, 14, { height });
    for (let t = 0; t < journey.seconds; t += 0.05) {
      const { y, z, pose } = journey.at(t);
      expect(Math.abs(y - height(0, z))).toBeLessThan(0.08);
      expect(pose.pelvis[1]).toBeGreaterThan(0.72);
      expect(pose.pelvis[1]).toBeLessThan(1.05);
      for (const side of ['L', 'R'] as const) {
        const [, up, ahead] = ankle(pose, side);
        const back = Math.cos(journey.at(t).heading);
        const ground = height(0, z + ahead * back * journey.scale) - y;
        expect(up * journey.scale - ground).toBeGreaterThan(0.03);
      }
    }
  });
});

describe('what the walk tells', () => {
  it('gives weight, age, and tiredness a signature each', () => {
    const [world, giant] = [WORLDS.trappist!, WORLDS.giant!];
    const cast = {
      fit: treadOf(person(), world),
      heavy: treadOf(person(), giant),
      old: treadOf(person({ ageYears: 82, yearsHere: 30 }), world),
      tired: treadOf(person({ tired: 0.95 }), world),
    };
    const facts = Object.fromEntries(
      Object.entries(cast).map(([name, tread]) => {
        const poses = moments(tread);
        const turns = poses.map((pose) => pose.chestTurn);
        const range = (values: number[]): number => Math.max(...values) - Math.min(...values);
        const fact = {
          stepSeconds: tread.seconds / 2,
          stepMeters: tread.meters / 2,
          twist: range(turns.map((turn) => turn[1])),
          nod: range(turns.map((turn) => turn[0])),
          lurch: range(turns.map((turn) => turn[2])),
          headDown: mean(poses.map((pose) => pose.headTurn[0])),
          arms: range(poses.map((pose) => pose.arms.L.wrist[2])),
        };
        return [name, fact];
      }),
    ) as unknown as Record<keyof typeof cast, Record<string, number>>;
    console.table(facts);
    const { fit, heavy, old, tired } = facts;
    // Weight: quick short steps, a waddle, and arms that hang like weights.
    expect(heavy.stepSeconds!).toBeLessThan(fit.stepSeconds! * 0.97);
    expect(heavy.stepMeters!).toBeLessThan(fit.stepMeters! * 0.7);
    expect(heavy.lurch!).toBeGreaterThan(fit.lurch! * 1.3);
    // Age: small steps, a trunk that hardly turns, little nodding, eyes toward the ground.
    expect(old.stepMeters!).toBeLessThan(fit.stepMeters! * 0.75);
    expect(old.twist!).toBeLessThan(fit.twist! * 0.6);
    expect(old.headDown!).toBeGreaterThan(fit.headDown! + 0.1);
    // Tiredness: slow steps, and a trunk that drops onto each of them.
    expect(tired.stepSeconds!).toBeGreaterThan(fit.stepSeconds! * 1.1);
    expect(tired.nod!).toBeGreaterThan(fit.nod! * 1.8);
    expect(tired.nod!).toBeGreaterThan(old.nod! * 1.8);
  });

  it('lets years under great weight show, and spares those born to it', () => {
    const lurch = (change: Partial<BodySelf>): number => {
      const turns = moments(treadOf(person({ ageYears: 40, ...change }), WORLDS.giant!)).map(
        (pose) => pose.chestTurn[2],
      );
      return Math.abs(Math.max(...turns) + Math.min(...turns));
    };
    // The trunk falls farther to the side of the sore knee.
    expect(lurch({ yearsHere: 30 })).toBeGreaterThan(lurch({ yearsHere: 2 }) + 0.03);
    expect(lurch({ bornHere: true, ageYears: 25 })).toBeLessThan(lurch({ yearsHere: 30 }));
  });

  const speed = (self: BodySelf, world: BodyWorld): number => treadOf(self, world).speed;

  it('keeps real speeds, and steps that follow the Froude number', () => {
    for (const world of Object.values(WORLDS)) {
      const habits = habitsOf(person(), world);
      const { flight, speed: pace } = gaitAt(habits, habits.speed);
      const froude = pace ** 2 / (habits.gravity * LEG);
      expect(speed(person(), world)).toBeGreaterThan(0.45);
      expect(speed(person(), world)).toBeLessThan(1.6);
      // Kram et al. 1997: the change comes near 0.5, and a little later where weight is very small.
      if (froude < 0.45) expect(flight).toBe(0);
      if (froude > 0.95) expect(flight).toBe(1);
    }
  });

  it('lets a lope begin at the length of a walk, and grow with the years', () => {
    const steps = [2, 5, 8, 12, 20, 30].map((yearsHere) => {
      const { seconds, meters } = treadOf(person({ yearsHere }), WORLDS.mars!);
      return { perMinute: 120 / seconds, meters: meters / 2 };
    });
    steps
      .slice(1)
      .forEach(({ meters }, i) => expect(meters).toBeGreaterThan(steps[i]!.meters - 0.01));
    for (const { perMinute } of steps) expect(perMinute).toBeLessThan(112);
  });

  it('sends every landing up the body: spine, then pack', () => {
    const latest = (pick: (pose: Pose) => number): number => {
      const tread = treadOf(person(), WORLDS.giant!);
      // Only the first landing of the round, before the other foot comes down.
      const times = Array.from({ length: 100 }, (_, i) => (i / 100) * 0.4 * tread.seconds);
      return times.reduce((a, b) => (pick(tread.at(b)) > pick(tread.at(a)) ? b : a));
    };
    const spine = latest(({ sag }) => sag!);
    const pack = latest(({ packSag }) => packSag!);
    expect(pack).toBeGreaterThan(spine + 0.02);
    expect(pack).toBeLessThan(spine + 0.09);
  });

  it('slows uphill', () => {
    const goes = (slope: number): number =>
      journeyOf(person(), place(8), 30, { back: false, height: (_x, z) => slope * z }).seconds;
    expect(goes(0.15)).toBeGreaterThan(goes(0) * 1.15);
  });

  it('slows with age, tiredness, and weight', () => {
    for (const world of Object.values(WORLDS)) {
      expect(speed(person({ ageYears: 82 }), world)).toBeLessThan(speed(person(), world) * 0.8);
      expect(speed(person({ tired: 0.9 }), world)).toBeLessThan(speed(person(), world) * 0.85);
    }
    expect(speed(person(), WORLDS.giant!)).toBeLessThan(speed(person(), WORLDS.earth!));
  });

  it('gives nobody the same walk as another', () => {
    const steps = Array.from({ length: 20 }, (_, key) => treadOf(person({ key }), WORLDS.mars!));
    expect(new Set(steps.map(({ meters }) => meters.toFixed(4))).size).toBe(20);
  });

  it('is the same every time it is asked', () => {
    const [a, b] = [0, 1].map(() => journeyOf(person(), WORLDS.windy!, 30));
    b!.at(40);
    expect(a!.at(7.3)).toEqual(b!.at(7.3));
    expect(a!.at(a!.seconds + 7.3).x).toBeCloseTo(a!.at(7.3).x, 6);
  });

  it('knows who is worn out', () => {
    expect(tiredness(1, 90, 1, 0)).toBe(0);
    expect(tiredness(0.4, 0, 0.5, 1)).toBeGreaterThan(0.8);
  });
});

describe('weight and years', () => {
  const old = person({ ageYears: 80, yearsHere: 40 });
  const spent = person({ tired: 0.95 });
  const range = (values: readonly number[]): number => Math.max(...values) - Math.min(...values);
  /** Share of a round in which neither boot touches the ground. */
  const aloft = (tread: Tread): number =>
    mean(
      moments(tread, 400).map((pose) =>
        Math.min(...sole(pose, 'L'), ...sole(pose, 'R')) > 0.004 ? 1 : 0,
      ),
    );

  it('let the arms of the old swing slowly on Mars, and those of the strong fast at 18 m/s2', () => {
    // Both feet, and both arms, take one round. The ratio of two pendulums would be 2.2.
    const strong = treadOf(person(), WORLDS.giant!).seconds;
    expect(treadOf(old, WORLDS.mars!).seconds).toBeGreaterThan(1.35 * strong);
    expect(treadOf(spent, WORLDS.mars!).seconds).toBeGreaterThan(1.25 * strong);
    expect(treadOf(person(), WORLDS.mars!).seconds).toBeGreaterThan(1.35 * strong);
  });

  it('take nothing from the time in the air on Mars', () => {
    // Whoever goes down that far into the knees is thrown up again, or it would be a comic squat.
    for (const self of [person(), old, spent]) {
      const air = aloft(treadOf(self, WORLDS.mars!));
      console.log(`in the air on Mars for ${(air * 100).toFixed(0)} % of the time`);
      expect(air).toBeGreaterThan(0.12);
    }
    expect(aloft(treadOf(person(), WORLDS.mars!))).toBeGreaterThan(0.3);
    for (const self of [person(), old]) expect(aloft(treadOf(self, WORLDS.giant!))).toBe(0);
  });

  it('are told apart by the trunk and the knees', () => {
    const giant = WORLDS.giant!;
    const [strong, bowed] = [moments(treadOf(person(), giant)), moments(treadOf(old, giant))];
    const stoop = (poses: Pose[]): number => mean(poses.map((pose) => pose.chestTurn[0]));
    const bob = (poses: Pose[]): number => range(poses.map((pose) => pose.pelvis[1]));
    // A strong body braces its trunk under the load, and its knees give at every landing and push
    // back. An old one stoops, and lets nothing fall on its legs.
    expect(stoop(bowed)).toBeGreaterThan(stoop(strong) + 0.12);
    expect(bob(strong)).toBeGreaterThan(2 * bob(bowed));
  });

  it('leave the forearms hanging, and the hands off the chest', () => {
    // Without a storm, in which a hand has the visor to shield.
    for (const world of [{ ...WORLDS.trappist!, storm: 0 }, WORLDS.giant!])
      for (const self of [person(), old]) {
        const usual = treadOf(self, world).speed;
        const journey = journeyOf(self, world, 30, { back: false });
        for (let t = 5; t < journey.seconds - 5; t += 0.05) {
          const { pose, speed } = journey.at(t);
          if (speed < 0.6 * usual) continue;
          for (const { wrist } of [pose.arms.L, pose.arms.R])
            expect(wrist[1] - pose.pelvis[1]).toBeLessThan(0.08);
        }
      }
  });

  it('make a strong person rest more under great weight', () => {
    /** Share of the time between both ends in which somebody stands. */
    const rests = (world: BodyWorld): number => {
      const stands: number[] = [];
      for (let key = 0; key < 8; key += 1) {
        const calm = { ...world, windSpeed: 0, storm: 0 };
        const journey = journeyOf(person({ key }), calm, 200, { back: false });
        for (let t = 5; t < journey.seconds - 5; t += 0.2)
          stands.push(journey.at(t).speed < 0.03 ? 1 : 0);
      }
      return mean(stands);
    };
    expect(rests(WORLDS.giant!)).toBeGreaterThan(2 * rests(WORLDS.trappist!));
  });

  it('throw nobody higher than legs can', () => {
    for (let n = 0; n < 150; n += 1) {
      const journey = journeyOf(...anybody(n + 1000), 7);
      for (let t = 0; t < Math.min(40, journey.seconds); t += 0.1)
        expect(journey.at(t).pose.pelvis[1], `${n + 1000} at ${t}`).toBeLessThan(1.1);
    }
  });

  it('let no step of a journey be a copy of the last', () => {
    const journey = journeyOf(person(), WORLDS.mars!, 40, { back: false });
    const heights: number[] = [];
    let [before, last] = [0, 0];
    for (let t = 5; t < journey.seconds - 6; t += 1 / 60) {
      const now = journey.at(t).pose.pelvis[1];
      if (last > before && last >= now) heights.push(last);
      [before, last] = [last, now];
    }
    expect(heights.length).toBeGreaterThan(8);
    expect(range(heights)).toBeGreaterThan(0.006);
  });

  it('keep the legs moving through a long flight', () => {
    // Trailing, gathering, reaching: no quarter of a second in the air is a still picture.
    const tread = treadOf(person({ bornHere: true, ageYears: 26 }), WORLDS.moon!);
    /** The tilts of both thighs and both shins. */
    const tilts = (pose: Pose): number[] =>
      (['L', 'R'] as const).flatMap((side) => {
        const { ankle: at, pole } = pose.legs[side];
        const hip = hipOf(pose, side);
        const knee = kneeOf(hip, at, pole);
        return [
          Math.atan2(knee[2] - hip[2], hip[1] - knee[1]),
          Math.atan2(at[2] - knee[2], knee[1] - at[1]),
        ];
      });
    let least = Infinity;
    for (let t = 0; t < tread.seconds; t += 1 / 60) {
      const [from, to] = [tread.at(t), tread.at(t + 0.25)];
      const flies = [from, tread.at(t + 0.125), to].every(
        (pose) => Math.min(...sole(pose, 'L'), ...sole(pose, 'R')) > 0.004,
      );
      if (!flies) continue;
      const [before, after] = [tilts(from), tilts(to)];
      const moved = after.map((tilt, i) => Math.abs(tilt - before[i]!));
      least = Math.min(least, Math.max(...moved));
    }
    console.log(`legs in flight move by ${((least * 180) / Math.PI).toFixed(0)} degrees or more`);
    expect(least).toBeLessThan(Infinity);
    expect((least * 180) / Math.PI).toBeGreaterThan(8);
  });

  it('draw the legs together in the middle of a long flight, and open them again', () => {
    const tread = treadOf(person({ bornHere: true, ageYears: 26 }), WORLDS.moon!);
    const gaps: number[] = [];
    for (let t = 0; t < tread.seconds / 2; t += 1 / 120) {
      const pose = tread.at(t);
      if (Math.min(...sole(pose, 'L'), ...sole(pose, 'R')) > 0.004)
        gaps.push(Math.abs(ankle(pose, 'L')[2] - ankle(pose, 'R')[2]));
    }
    const closest = Math.min(...gaps);
    expect(Math.max(...gaps.slice(0, gaps.length / 2))).toBeGreaterThan(2 * closest);
    // The front leg reaches for the ground before it comes down.
    expect(Math.max(...gaps.slice(gaps.indexOf(closest)))).toBeGreaterThan(1.3 * closest);
  });

  it('tell an old person on Mars from one who is worn out', () => {
    const facts = [old, spent].map((self) => {
      const journey = journeyOf(self, WORLDS.mars!, 60, { back: false });
      const usual = treadOf(self, WORLDS.mars!).speed;
      const poses: Pose[] = [];
      for (let t = 5; t < journey.seconds - 6; t += 1 / 30) {
        const { pose, speed } = journey.at(t);
        if (speed > 0.6 * usual) poses.push(pose);
      }
      const trunk = poses.map((pose) => pose.chestTurn[0]);
      return {
        trunk: mean(trunk),
        nods: range(trunk),
        sinks: range(poses.map((pose) => pose.pelvis[1])),
        head: mean(poses.map((pose) => pose.headTurn[0])),
        step: treadOf(self, WORLDS.mars!).seconds / 2,
      };
    });
    console.table(facts);
    const [stiff, limp] = facts as [(typeof facts)[0], (typeof facts)[0]];
    // Stiff joints keep the body level and the trunk still. Spent muscles let it sink and fall
    // forward at each landing, and take longer to bring it up again.
    expect(limp.nods).toBeGreaterThan(2 * stiff.nods);
    expect(limp.sinks).toBeGreaterThan(1.4 * stiff.sinks);
    expect(limp.trunk).toBeGreaterThan(stiff.trunk + 0.07);
    expect(limp.head).toBeGreaterThan(stiff.head + 0.1);
    expect(limp.step).toBeGreaterThan(stiff.step * 1.04);
  });

  it('let nobody new to the Moon carry the arms level before them', () => {
    const journey = journeyOf(person({ yearsHere: 0.02 }), WORLDS.moon!, 40, { back: false });
    const bones = new Float64Array(BONE_NUMBERS);
    let [level, longest] = [0, 0];
    const [ahead, aside]: number[][] = [[], []];
    for (let t = 5; t < journey.seconds - 5; t += 0.05) {
      const { pose } = journey.at(t);
      solveBones(pose, bones);
      const points = (['L', 'R'] as const).map((side) => {
        const { wrist } = pose.arms[side];
        ahead!.push(wrist[2] - pose.pelvis[2]);
        aside!.push(Math.abs(wrist[0] - pose.pelvis[0]));
        // The last number of the third row of a bone is how far ahead it is.
        const elbow = bones[BONES.indexOf(`fore${side}`) * 12 + 11]!;
        return (wrist[2] - elbow) / SIZE.foreArm;
      });
      level = Math.max(...points) > 0.85 ? level + 0.05 : 0;
      longest = Math.max(longest, level);
    }
    expect(longest).toBeLessThan(0.5);
    // They are held out to the sides instead, where they help.
    expect(mean(aside!)).toBeGreaterThan(3 * mean(ahead!));
  });
});

describe('wind', () => {
  it('is balanced by a lean', () => {
    for (const speed of [5, 9, 14, 18]) {
      const world = place(8, 1.2, speed);
      const kilograms = 110;
      const { steady } = windOn(world, 1, kilograms, 1);
      const lean = leanAgainst(steady);
      // Moments around the feet: push times height against weight times how far it hangs out.
      const height = 1;
      const push = steady * kilograms * world.gravity * height * Math.cos(lean);
      const weight = kilograms * world.gravity * height * Math.sin(lean);
      expect(Math.abs(push - weight) / push).toBeLessThan(0.05);
    }
  });

  it('tilts the whole body by that much, feet and all', () => {
    // Wind from the left pushes the body to the right, so it hangs out to the left of its feet.
    const mean = (world: BodyWorld): [feet: number, trunk: number] => {
      const tread = treadOf(person(), { ...world, windHeading: -Math.PI / 2 });
      let [feet, trunk] = [0, 0];
      for (let i = 0; i < 200; i += 1) {
        const pose = tread.at((tread.seconds * i) / 200);
        feet += (ankle(pose, 'L')[0] + ankle(pose, 'R')[0]) / 400;
        trunk += pose.chestTurn[2] / 200;
      }
      return [feet, trunk];
    };
    const windy = place(8, 1.2, 14);
    const { steady } = windOn(windy, 1, 110, 1);
    const [feet, trunk] = mean(windy);
    const [still, straight] = mean(place(8, 1.2, 0));
    console.log(`feet ${feet.toFixed(3)} m, trunk ${trunk.toFixed(3)}, push ${steady.toFixed(3)}`);
    // The center of mass is about a meter high, so meters and tangents are nearly the same.
    expect(Math.abs(Math.abs(feet - still) - steady)).toBeLessThan(0.25 * steady);
    expect(Math.abs(Math.abs(trunk - straight) - steady)).toBeLessThan(0.25 * steady);
  });

  it('moves nobody where the air is thin', () => {
    const storm = windOn(place(3.7, 0.015, 30), 1, 110, 1);
    expect((leanAgainst(storm.steady) * 180) / Math.PI).toBeLessThan(1);
    const calm = treadOf(person(), place(3.7, 0.015, 0)).at(0.2);
    const blown = treadOf(person(), place(3.7, 0.015, 30)).at(0.2);
    expect(Math.abs(calm.chestTurn[0] - blown.chestTurn[0])).toBeLessThan(0.02);
  });
});

describe('a storm', () => {
  it('is waited out low and wide, on whole soles, and crossed in its lulls', () => {
    const world = { ...place(8, 1.2, 9, 0.6), windHeading: Math.PI };
    const journey = journeyOf(person(), world, 20, { back: false });
    let braced = 0;
    for (let t = 6; t < Math.min(60, journey.seconds); t += 0.1) {
      const { speed, pose, distance } = journey.at(t);
      expect(pose.pelvis[1]).toBeGreaterThan(0.6);
      const { L, R } = pose.legs;
      const wide = Math.abs(L.ankle[2] - R.ankle[2]);
      // Somebody who holds out sways between the feet, and does not stand like a statue.
      if (speed > 0.12 || distance > 19 || wide < 0.25) continue;
      braced += 1;
      expect(wide).toBeLessThan(0.75);
      expect(pose.pelvis[1]).toBeLessThan(0.86);
    }
    expect(braced).toBeGreaterThan(20);
    expect(journey.at(journey.seconds).distance).toBeGreaterThan(19.5);
    expect(journey.seconds).toBeLessThan(240);
  });
});

describe('somebody in a storm', () => {
  it('holds out on a leg that pushes from behind, and leaves no foot in place for long', () => {
    const world = { ...place(8, 1.2, 9, 0.7), windHeading: Math.PI };
    for (let key = 0; key < 6; key += 1) {
      const journey = journeyOf(person({ key }), world, 20, { back: false });
      const [behind, before]: number[][] = [[], []];
      let [since, longest] = [6, 0];
      let feet: number[] = [];
      for (let t = 6; t < Math.min(60, journey.seconds - 6); t += 0.05) {
        const { z, pose, speed } = journey.at(t);
        const [left, right] = [ankle(pose, 'L')[2], ankle(pose, 'R')[2]];
        const now = [left, right].map((at) => z + at * journey.scale);
        if (!feet.length || now.some((at, i) => Math.abs(at - feet[i]!) > 0.08))
          [feet, since] = [now, t];
        longest = Math.max(longest, t - since);
        if (speed > 0.12 || Math.abs(left - right) < 0.25) continue;
        const [rear, front] = left < right ? (['L', 'R'] as const) : (['R', 'L'] as const);
        behind!.push(-ankle(pose, rear)[2]);
        before!.push(-ankle(pose, front)[2]);
      }
      expect(longest, `${key}`).toBeLessThan(1.5);
      // One foot far back, against which the body leans, and the other one nearly under it.
      expect(mean(behind!), `${key}`).toBeGreaterThan(0.35);
      expect(mean(before!), `${key}`).toBeLessThan(0.2);
    }
  });

  it('never freezes: a foot moves every few seconds, and the body all the time', () => {
    const world = { ...place(8, 1.2, 9, 0.6), windHeading: Math.PI };
    for (let key = 0; key < 6; key += 1) {
      const journey = journeyOf(person({ key }), world, 20, { back: false });
      let [moved, longest] = [6, 0];
      let feet: number[] = [];
      let [low, high] = [Infinity, -Infinity];
      for (let t = 6; t < journey.seconds - 6; t += 0.1) {
        const { z, pose } = journey.at(t);
        const now = [ankle(pose, 'L')[2], ankle(pose, 'R')[2]].map((at) => z + at * journey.scale);
        low = Math.min(low, pose.pelvis[1]);
        high = Math.max(high, pose.pelvis[1]);
        if (!feet.length || now.some((at, i) => Math.abs(at - feet[i]!) > 0.08)) {
          feet = now;
          moved = t;
        }
        longest = Math.max(longest, t - moved);
      }
      expect(longest).toBeLessThan(4);
      expect(high - low).toBeGreaterThan(0.08);
    }
  });
});

describe('wind that cannot be leaned against', () => {
  it('is no weather to go out in, unless the air is thin', () => {
    expect(canStand(person(), place(3.7, 1.6, 30))).toBe(false);
    expect(canStand(person(), place(1.6, 1.6, 30))).toBe(false);
    expect(canStand(person(), place(3.7, 0.015, 30))).toBe(true);
    for (const world of Object.values(WORLDS)) expect(canStand(person(), world)).toBe(true);
  });

  it('is still fought through to the end by whoever is sent out', () => {
    for (const windHeading of [0, Math.PI]) {
      const world = { ...place(3.7, 1.6, 30), windHeading };
      const journey = journeyOf(person(), world, 20, { back: false });
      expect(journey.seconds).toBeLessThan(400);
      expect(journey.at(journey.seconds).distance).toBeGreaterThan(19);
      for (let t = 0; t < journey.seconds; t += 0.1)
        expect(journey.at(t).pose.pelvis[1]).toBeGreaterThan(0.4);
    }
  });
});

describe('the hands', () => {
  it('open for balance and close in a storm', () => {
    const newcomer = treadOf(person({ yearsHere: 0.02 }), WORLDS.moon!).at(0);
    const rested = treadOf(person(), WORLDS.earth!).at(0);
    expect(Math.min(newcomer.curl!.L, newcomer.curl!.R)).toBeLessThan(-0.05);
    expect(Math.min(rested.curl!.L, rested.curl!.R)).toBeGreaterThan(0);
    const world = { ...place(8, 1.2, 9, 0.6), windHeading: Math.PI };
    const { curl } = journeyOf(person(), world, 20).at(20).pose;
    expect(Math.max(curl!.L, curl!.R)).toBeGreaterThan(0.6);
  });
});

describe('the ribbon on the pack', () => {
  const heldOut = (world: BodyWorld): number =>
    mean(
      moments(treadOf(person(), { ...world, windHeading: Math.PI }), 60).map((pose) => {
        const [x, , z] = pose.ribbon!.at(-1)!;
        return Math.hypot(x, z);
      }),
    );

  it('hangs without air, stands out in a dense wind, and streams in a storm on Mars', () => {
    expect(heldOut(WORLDS.moon!)).toBeLessThan(0.45);
    expect(heldOut(WORLDS.trappist!)).toBeGreaterThan(0.9);
    expect(heldOut(place(3.7, 0.015, 30))).toBeGreaterThan(heldOut(WORLDS.mars!) + 0.2);
  });
});

describe('the wind of a moment', () => {
  /** Degrees by which the strap hangs below a level line, from its root to its tip. */
  const droop = (pose: Pose): number => {
    const sum = pose.ribbon!.reduce<Triple>(
      (all, [x, y, z]) => [all[0] + x, all[1] + y, all[2] + z],
      [0, 0, 0],
    );
    return (Math.atan2(-sum[1], Math.hypot(sum[0], sum[2])) * 180) / Math.PI;
  };
  const related = (a: readonly number[], b: readonly number[]): number => {
    const [x, y] = [mean(a), mean(b)];
    const sum = (one: readonly number[], two: readonly number[], p: number, q: number): number =>
      one.reduce((all, value, i) => all + (value - p) * (two[i]! - q), 0);
    return sum(a, b, x, y) / Math.sqrt(sum(a, a, x, x) * sum(b, b, y, y));
  };

  it('is told by the strap, the lean, and the raised arm', () => {
    const world = { ...place(8, 1.2, 9, 0.7), windHeading: Math.PI };
    const self = person();
    const journey = journeyOf(self, world, 30, { back: false });
    const { scale, kilograms } = habitsOf(self, world);
    const wind = windOn(world, scale, kilograms, self.key);
    const facts = { pressure: [], straps: [], leans: [], hands: [] } as Record<string, number[]>;
    for (let t = 6; t < Math.min(60, journey.seconds - 6); t += 0.05) {
      const { pose } = journey.at(t);
      // The strap answers within a fifth of a second, and a body within half a second.
      facts.pressure!.push(wind.blow(t - 0.15) ** 2);
      facts.straps!.push(droop(pose));
      facts.leans!.push(pose.chestTurn[0]);
      facts.hands!.push(Math.max(pose.arms.L.wrist[1], pose.arms.R.wrist[1]));
    }
    const spread = (values: number[]): number => Math.max(...values) - Math.min(...values);
    const { pressure, straps, leans, hands } = facts as Record<string, number[]>;
    console.log(
      `strap ${related(pressure!, straps!).toFixed(2)}, lean ${related(pressure!, leans!).toFixed(2)}`,
    );
    expect(related(pressure!, straps!)).toBeLessThan(-0.4);
    expect(spread(straps!)).toBeGreaterThan(8);
    expect(related(pressure!, leans!)).toBeGreaterThan(0.4);
    // The arm that shields the visor goes down in a lull.
    expect(spread(hands!)).toBeGreaterThan(0.3);
  });

  it('tips the trunk of whoever walks against it, also when no storm blows', () => {
    const trunk = (world: BodyWorld): number =>
      mean(moments(treadOf(person(), world), 60).map((pose) => pose.chestTurn[0]));
    const against = (gravity: number, density: number, speed: number): number =>
      trunk({ ...place(gravity, density, speed), windHeading: Math.PI }) - trunk(place(gravity));
    const degrees = (against(8, 1.2, 9) * 180) / Math.PI;
    console.log(`a fresh wind tips the trunk by ${degrees.toFixed(1)} degrees`);
    expect(degrees).toBeGreaterThan(4);
    expect(degrees).toBeLessThan(12);
    // The same wind in the air of Mars weighs nothing.
    expect(Math.abs(against(3.7, 0.015, 9))).toBeLessThan(0.01);
  });

  it('holds a strap up less where the strap weighs more', () => {
    const wind = { airDensity: 1.2, windSpeed: 9, windHeading: Math.PI };
    const hangs = (gravity: number): number =>
      mean(moments(treadOf(person(), { ...place(gravity), ...wind }), 60).map(droop));
    expect(hangs(18.2)).toBeGreaterThan(hangs(8) + 8);
  });
});

describe('the figure', { timeout: 60_000 }, () => {
  let figure: Figure;
  const context = {
    surfaces: new SurfaceKit(
      { worldDust: { value: new Color(0.5, 0.3, 0.2) }, worldDustiness: { value: 1 } },
      new MeshStandardMaterial(),
    ),
    random: createRandom(5),
    nightness: 0,
    footing: 'deck' as const,
  };
  const build = (pose: number): Figure => definition.build(context, { pose });
  beforeAll(() => {
    figure = build(1);
  });
  const skins = (one: Figure): SkinnedMesh[] => {
    const found: SkinnedMesh[] = [];
    one.root.traverse((child) => {
      if (child instanceof SkinnedMesh) found.push(child);
    });
    return found;
  };

  it('hangs on one skeleton, with two bones for each corner', () => {
    const all = skins(figure);
    expect(new Set(all.map((mesh) => mesh.skeleton)).size).toBe(1);
    expect(all[0]!.skeleton.bones.map((bone) => bone.name)).toEqual([...BONES]);
    expect(BONES.length).toBeLessThanOrEqual(64);
    for (const mesh of all) {
      const shares = mesh.geometry.getAttribute('skinWeight');
      for (let i = 0; i < shares.count; i += 1) {
        expect(shares.getZ(i) + shares.getW(i)).toBe(0);
        expect(shares.getX(i) + shares.getY(i)).toBeCloseTo(1, 5);
      }
    }
  });

  it('gets the same bones from three.js and from the function that a page calls', () => {
    const write = bonesFrom(figure.sculptedIn);
    const out = new Float32Array(BONE_NUMBERS + 7);
    const { skeleton } = skins(figure)[0]!;
    let worst = 0;
    for (let n = 0; n < 40; n += 1) {
      const journey = journeyOf(...anybody(n), 9);
      const { pose } = journey.at(lot(n, 5) * journey.seconds);
      figure.show(pose);
      figure.root.updateMatrixWorld(true);
      skeleton.update();
      write(pose, out, 7, journey.scale);
      BONES.forEach((_, bone) => {
        const matrix = new Matrix4().fromArray(skeleton.boneMatrices!, bone * 16);
        for (let row = 0; row < 3; row += 1)
          for (let column = 0; column < 4; column += 1) {
            const ours = out[7 + bone * 12 + row * 4 + column]!;
            const theirs = matrix.elements[column * 4 + row]! * journey.scale;
            worst = Math.max(worst, Math.abs(ours - theirs));
          }
      });
    }
    console.log(`largest difference from three.js ${worst.toExponential(1)}`);
    expect(worst).toBeLessThan(2e-6);
  });

  it('stretches no joint by more than a twentieth', () => {
    const { skeleton } = skins(figure)[0]!;
    for (const { seconds, pose } of Object.values(figure.motions!))
      for (let t = 0; t < seconds; t += seconds / 50) {
        pose(t);
        for (const bone of skeleton.bones) {
          const scale = new Vector3().setFromMatrixScale(bone.matrix);
          for (const one of scale.toArray()) expect(Math.abs(one - 1)).toBeLessThan(0.05);
        }
      }
  });

  /** Where every bone is, on the ground of the world while a gait is moved along its way. */
  const placesAt = (skeleton: Skeleton, { seconds, meters = 0, pose }: Motion, time: number) => {
    pose(time);
    return skeleton.bones.map((bone) => {
      const at = new Vector3().setFromMatrixPosition(bone.matrix);
      return at.setZ(at.z + (meters * time) / seconds);
    });
  };

  it('has movements that close, and feet that stay where they stand', () => {
    const names: string[] = [];
    for (const pose of [0, 1, 2, 3]) {
      const one = build(pose);
      const { skeleton } = skins(one)[0]!;
      for (const [name, motion] of Object.entries(one.motions!)) {
        names.push(name);
        expect(one.root.position.length()).toBe(0);
        expect(motion.loops).toBe(true);
        const [first, last] = [0, motion.seconds].map((t) => placesAt(skeleton, motion, t));
        const back = new Object3D().position.set(0, 0, motion.meters ?? 0);
        last!.forEach((at, i) => {
          expect(at.sub(back).distanceTo(first![i]!), `${name} ${BONES[i]}`).toBeLessThan(0.006);
        });
        if (!motion.meters) continue;
        // The ball of a boot is a bone of its own. While it is down it must not move.
        for (const toe of [BONES.indexOf('toeL'), BONES.indexOf('toeR')]) {
          let slipped = 0;
          let before: Vector3 | null = null;
          for (let i = 0; i <= 400; i += 1) {
            const at = placesAt(skeleton, motion, (motion.seconds * i) / 400)[toe]!;
            const down: boolean = at.y < 0.001;
            if (down && before) slipped += Math.hypot(at.x - before.x, at.z - before.z);
            before = down ? at : null;
          }
          expect(slipped / motion.meters).toBeLessThan(0.02);
        }
      }
    }
    expect(names).toEqual(['stand', 'walk', 'stand', 'rest', 'work', 'sit']);
  });

  it('waits without a jump, on feet that stand', () => {
    for (const rests of [false, true]) {
      const wait = waitOf(person({ tired: 0.8 }), WORLDS.mars!, rests);
      let before = wait.at(0);
      // A heel may come up, but the ball of the boot stays.
      const ballOf = ({ legs: { L } }: Pose): Triple => {
        const [s, c] = [Math.sin(L.pitch), Math.cos(L.pitch)];
        const ahead = SIZE.ball * c + SIZE.ankle * s;
        return [
          L.ankle[0] + Math.sin(L.yaw) * ahead,
          L.ankle[1] - SIZE.ankle * c + SIZE.ball * s,
          L.ankle[2] + Math.cos(L.yaw) * ahead,
        ];
      };
      const left = ballOf(before);
      for (let t = 1 / 60; t < wait.seconds + 0.2; t += 1 / 60) {
        const pose = wait.at(t);
        expect(span(pose.pelvis, before.pelvis)).toBeLessThan(0.012);
        expect(span(pose.arms.L.wrist, before.arms.L.wrist)).toBeLessThan(0.03);
        expect(span(ballOf(pose), left)).toBeLessThan(0.006);
        before = pose;
      }
    }
  });
});

it('is cheap', { timeout: 30_000 }, () => {
  const journeys = Array.from({ length: 50 }, (_, n) => journeyOf(...anybody(n), 80));
  let sum = 0;
  const rounds = 200;
  for (let warm = 0; warm < 40; warm += 1) for (const one of journeys) one.at(warm / 30);
  const began = performance.now();
  for (let i = 0; i < rounds; i += 1)
    for (const journey of journeys) sum += journey.at(20 + i / 30).x;
  const micro = ((performance.now() - began) * 1000) / (rounds * journeys.length);
  const planned = performance.now();
  for (let n = 0; n < 50; n += 1) sum += journeyOf(...anybody(n), 80).seconds;
  const plan = (performance.now() - planned) / 50;
  const pose = journeys[0]!.at(20).pose;
  const write = bonesFrom(pose);
  const out = new Float32Array(BONE_NUMBERS);
  const wrote = performance.now();
  for (let i = 0; i < 10_000; i += 1) write(pose, out);
  const bones = (performance.now() - wrote) / 10;
  console.log(`${micro.toFixed(1)} microseconds a pose, ${bones.toFixed(1)} its bones`);
  console.log(`${plan.toFixed(2)} ms to plan 160 m`);
  expect(Number.isFinite(sum)).toBe(true);
  // Generous, because the machine that tests is busy.
  expect(micro).toBeLessThan(120);
  expect(bones).toBeLessThan(120);
});
