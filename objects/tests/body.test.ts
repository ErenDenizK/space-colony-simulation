import { describe, expect, it } from 'vitest';
import { gaitAt, habitsOf, LEG } from '../src/body/gait';
import { leanAgainst, windOn } from '../src/body/gusts';
import { kneeOf, lot, type Pose, SIZE, type Triple } from '../src/body/skeleton';
import { type BodySelf, type BodyWorld, tiredness } from '../src/body/traits';
import { type Journey, journeyOf, treadOf } from '../src/body/walk';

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
      if (world.gravity > 5) expect(flying).toBe(0);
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

describe('what the walk tells', () => {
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

it('is cheap', () => {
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
  console.log(`${micro.toFixed(1)} microseconds a pose, ${plan.toFixed(2)} ms to plan 160 m`);
  expect(Number.isFinite(sum)).toBe(true);
  // Generous, because the machine that tests is busy.
  expect(micro).toBeLessThan(120);
});
