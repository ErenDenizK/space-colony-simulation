import type { BufferAttribute, BufferGeometry, Mesh } from 'three';
import { Color, MeshStandardMaterial, Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { solve } from '../../buildings/resident/body';
import { definition } from '../../buildings/resident/index';
import {
  BONE_COUNT,
  BONE_NUMBERS,
  BONES,
  boneIndex,
  restPose,
  rigOf,
  type Side,
  SIDES,
  writeBones,
} from '../src/body/life/figure.ts';
import { Household } from '../src/body/life/life.ts';
import { type Frame, into, length, outOf, sub, type V3 } from '../src/body/life/math.ts';
import { turnAt } from '../src/body/life/room.ts';
import { hopAt, hopOf, hopSeconds, temperOf } from '../src/body/life/temper.ts';
import type { BodySelf } from '../src/body/traits.ts';
import { createRandom } from '../src/kit/random';
import { SurfaceKit } from '../src/kit/surfaces';
import { FIGURE_COUNT, sitterOf } from '../src/objects/living/figures';
import { PAGE_CORNERS, sculptLiving } from '../src/objects/living/sculpt';
import { selfOf, worldOf } from '../src/objects/living/set';

const SLOW_MILLISECONDS = 240_000;
const ALL = Array.from({ length: FIGURE_COUNT }, (_, i) => i);

const ageOf = (version: number): number => {
  const { build } = sitterOf(version).life;
  return build === 'small child' ? 5 : build === 'child' ? 10 : build.startsWith('old') ? 76 : 35;
};

/** Everybody in a home of their own, so that nobody waits for a word. */
function alone(
  version: number,
  gravity = 9.81,
  self: Partial<BodySelf> = {},
  celsius = 20,
): Household {
  return new Household({ seed: version + 1, world: worldOf(gravity), celsius, eye: [0, 1.5, 4] }, [
    {
      figure: sitterOf(version).life,
      self: selfOf({ key: version, ageYears: ageOf(version), ...self }),
      at: [0, 0, 0],
      heading: 0,
      scale: 1,
    },
  ]);
}

/** Three who talk with each other: a man, a woman with a mug, and a child. */
function family(gravity = 9.81, self: Partial<BodySelf> = {}): Household {
  const at = (version: number, x: number, z: number, heading: number, key: number) => ({
    figure: sitterOf(version).life,
    self: selfOf({ key, ageYears: ageOf(version), ...self }),
    at: [x, 0, z] as const,
    heading,
    scale: 1,
  });
  return new Household({ seed: 5, world: worldOf(gravity), celsius: 21, eye: [0, 1.5, 4] }, [
    at(10, -0.8, 0, 0.5, 11),
    at(2, 0.7, 0.2, -0.5, 12),
    at(17, 0, -0.4, 0.1, 13),
  ]);
}

const STATES: [string, number, Partial<BodySelf>, number][] = [
  ['well on Earth', 9.81, {}, 21],
  ['on Mars', 3.7, { yearsHere: 1 }, 21],
  ['heavy', 14.3, {}, 21],
  ['heaviest and tired', 18.2, { tired: 0.8 }, 18],
  ['freezing', 9.81, { tired: 0.5, morale: 0.2 }, 4],
  ['starving', 8, { tired: 1, morale: 0 }, 14],
];

describe('weight', () => {
  const temper = (gravity: number, bornHere = false) =>
    temperOf(selfOf({ ageYears: 10, bornHere }), worldOf(gravity), 21);

  it('throws a hop along a parabola of the planet', () => {
    for (const gravity of [1.62, 3.7, 9.81, 14.3]) {
      const hop = hopOf(0.64, temper(gravity));
      const step = hop.airSeconds / 12;
      const start = 0.32 + hop.pushSeconds;
      const heights = [1, 5, 6, 7, 11].map((i) => hopAt(hop, start + i * step, gravity).lift);
      const bend = (heights[1]! - 2 * heights[2]! + heights[3]!) / step ** 2;
      expect(bend).toBeCloseTo(-gravity, 5);
      expect(heights[2]).toBeCloseTo(hop.height, 6);
      expect(heights[0]).toBeCloseTo(heights[4]!, 6);
    }
  });

  it('lifts higher and longer as 1/g on light worlds, and hardly at all on heavy ones', () => {
    const [mars, earth, dark, giant] = [3.7, 9.81, 14.3, 18.2].map((g) => hopOf(0.64, temper(g)));
    expect(mars!.height / earth!.height).toBeCloseTo(9.81 / 3.7, 2);
    expect(mars!.airSeconds / earth!.airSeconds).toBeCloseTo(9.81 / 3.7, 2);
    expect(dark!.height).toBeLessThan(0.42 * earth!.height);
    expect(giant!.height).toBeLessThan(0.02);
    expect(hopOf(0.64, temper(14.3, true)).height).toBeGreaterThan(dark!.height);
  });

  it('begins and ends a hop on the floor', () => {
    const hop = hopOf(0.64, temper(3.7));
    expect(hopAt(hop, 0, 3.7).lift).toBe(0);
    expect(hopAt(hop, hopSeconds(hop), 3.7).lift).toBeCloseTo(0, 9);
  });
});

describe('bones', () => {
  it('stand still in the sculpted pose', () => {
    for (const version of ALL) {
      const rig = rigOf(sitterOf(version).life);
      const out = new Float32Array(BONE_COUNT * BONE_NUMBERS);
      writeBones(rig, restPose(rig.figure), out);
      for (let i = 0; i < out.length; i += 1)
        expect(Math.abs(out[i]! - ((i % BONE_NUMBERS) % 5 === 0 ? 1 : 0))).toBeLessThan(1e-6);
    }
  });

  // An arm that is stretched to its end bends a hair differently once its hand is where it ends.
  it('lie within a millimeter of where the sculptor put the joints', () => {
    for (const version of ALL) {
      const { body, life, scene } = sitterOf(version);
      const { rest } = rigOf(life);
      const sculpted = solve(body, { ...scene.trunk, arms: scene.arms, legs: scene.legs });
      const near = (at: Vector3 | undefined, bone: (typeof BONES)[number]): void =>
        expect(at!.distanceTo(new Vector3(...rest[bone].p)), `${version} ${bone}`).toBeLessThan(
          0.001,
        );
      for (const side of SIDES) {
        ([`arm${side}`, `fore${side}`, `hand${side}`] as const).forEach((bone, i) =>
          near(sculpted.arm[side][i], bone),
        );
        ([`thigh${side}`, `shin${side}`, `foot${side}`] as const).forEach((bone, i) =>
          near(sculpted.leg[side][i], bone),
        );
      }
    }
  });
});

/** Everything that is watched for a while. */
function watch(
  household: Household,
  who: number,
  seconds: number,
  rate: number,
  see: (bones: Record<(typeof BONES)[number], Frame>, time: number) => void,
): void {
  const out = new Float32Array(BONE_COUNT * BONE_NUMBERS);
  for (let i = 0; i < seconds * rate; i += 1) see(household.bones(who, i / rate, out), i / rate);
}

const turnedBy = (rest: Frame, frame: Frame, place: V3): V3 => outOf(frame, into(rest, place));

describe('people at home', () => {
  it.each(STATES)('keep feet, seats, and things in place: %s', (_name, gravity, self, celsius) => {
    const worst = { feet: 0, seat: 0, grip: 0 };
    for (const version of ALL) {
      const { life } = sitterOf(version);
      const { rest } = rigOf(life);
      const household = alone(version, gravity, self, celsius);
      const holders: Side[] = SIDES.filter(() => ['cup', 'book'].includes(life.doing));
      if (life.things[0]?.name === 'can') holders.push('R');
      if (life.things[0]?.name === 'seedling' || life.things[0]?.name === 'glider')
        holders.push('L');
      if (life.things[0]?.name === 'rabbit') holders.push('L', 'R');
      const hips: V3[] = [];
      watch(household, 0, 60, 15, (bones, time) => {
        for (const side of SIDES) {
          const foot = `foot${side}` as const;
          const pose = household.pose(0, time);
          if (pose.ankles[side][1] - rest[foot].p[1] < 1e-6)
            worst.feet = Math.max(worst.feet, length(sub(bones[foot].p, rest[foot].p)));
        }
        if (life.seated) hips.push(bones.pelvis.p);
        for (const side of holders) {
          const hand = `hand${side}` as const;
          // The hand that turns a page has let go of the book.
          if (life.doing === 'book' && side === 'R') continue;
          const grip = life.things[0]!.at;
          const byHand = turnedBy(rest[hand], bones[hand], grip);
          const byThing = turnedBy(rest.thing, bones.thing, grip);
          worst.grip = Math.max(worst.grip, length(sub(byHand, byThing)));
        }
      });
      for (const p of hips) worst.seat = Math.max(worst.seat, length(sub(p, hips[0]!)));
      if (hips[0]) expect(length(sub(hips[0], rest.pelvis.p))).toBeLessThan(0.025);
    }
    console.log(
      _name,
      Object.entries(worst)
        .map(([k, v]) => `${k} ${(v * 1000).toFixed(2)} mm`)
        .join(', '),
    );
    expect(worst.feet).toBeLessThan(0.0015);
    expect(worst.seat).toBeLessThan(0.002);
    expect(worst.grip).toBeLessThan(0.005);
  });

  it.each(STATES)(
    'never jump: %s',
    (_name, gravity, self, celsius) => {
      // A corner far out on each bone, in meters from its joint.
      const REACH = 0.12;
      const RATE = 240;
      let worst = { speed: 0, what: '' };
      let hardest = { change: 0, what: '' };
      const check = (household: Household, who: number, label: string): void => {
        const last = new Map<string, [V3, V3]>();
        watch(household, who, 40, RATE, (bones, time) => {
          for (const bone of BONES) {
            // A page that lies on others is folded away and comes back on the other side, unseen.
            if (bone === 'part' || bone.startsWith('eye') || bone === 'lids') continue;
            // Feet do stop at once when they hit the floor, and knees are straight before.
            if (/^(foot|shin|thigh)/.test(bone)) continue;
            if (time === 0) last.delete(bone);
            const p = outOf(bones[bone], [0, -REACH, 0]);
            const before = last.get(bone);
            const step = before ? sub(p, before[0]) : null;
            if (step) {
              const speed = length(step) * RATE;
              if (speed > worst.speed)
                worst = { speed, what: `${label} ${bone} at ${time.toFixed(2)}` };
              const change = length(sub(step, before![1])) * RATE;
              if (time > 2 / RATE && change > hardest.change)
                hardest = { change, what: `${label} ${bone} at ${time.toFixed(2)}` };
            }
            last.set(bone, [p, step ?? [0, 0, 0]]);
          }
        });
      };
      for (const version of ALL)
        check(alone(version, gravity, self, celsius), 0, `figure ${version}`);
      const home = family(gravity, self);
      for (const who of [0, 1, 2]) check(home, who, `family ${who}`);
      console.log(_name, 'fastest', worst, 'hardest', hardest);
      expect(worst.speed, worst.what).toBeLessThan(5);
      expect(hardest.change, hardest.what).toBeLessThan(0.9);
    },
    60_000,
  );

  it('never repeat within three minutes', () => {
    for (const version of ALL) {
      const household = alone(version);
      const out = new Float32Array(BONE_COUNT * BONE_NUMBERS);
      const RATE = 5;
      const line: number[][] = [];
      for (let i = 0; i < 180 * RATE; i += 1) {
        household.bones(0, i / RATE, out);
        line.push(
          (['head', 'chest', 'handL', 'handR'] as const).flatMap((bone) => {
            const at = boneIndex(bone) * BONE_NUMBERS;
            return [
              out[at + 3]!,
              out[at + 7]!,
              out[at + 11]!,
              out[at + 2]! * 0.2,
              out[at + 6]! * 0.2,
            ];
          }),
        );
      }
      // For every shift from two seconds on, how much a stretch of ten seconds differs from itself.
      const spread = apart(line.slice(0, 50), line.slice(425, 475));
      let least = Infinity;
      for (let shift = 2 * RATE; shift < 170 * RATE; shift += 1)
        least = Math.min(
          least,
          apart(line.slice(0, 10 * RATE), line.slice(shift, shift + 10 * RATE)),
        );
      expect(least, `figure ${version}, spread ${spread}`).toBeGreaterThan(0.0025);
    }
  });

  it('take turns, and look at whoever speaks', () => {
    const household = family();
    const spoken = [0, 0, 0];
    let met = 0;
    let seen = 0;
    for (let time = 0; time < 180; time += 0.1) {
      const turn = turnAt(household.company, time);
      if (turn.speaker < 0 || time < turn.from + 1.2 || time > turn.to) continue;
      spoken[turn.speaker]! += 0.1;
      const listener = turn.listener;
      const bones = household.bones(listener, time, new Float32Array(BONE_COUNT * BONE_NUMBERS));
      const { lodger } = household.company.present[listener]!;
      const face = household.company.present[turn.speaker]!.face;
      const own = household.company.present[listener]!.face;
      const wanted = Math.atan2(face[0] - own[0], face[2] - own[2]) - lodger.heading;
      const front = sub(outOf(bones.head, [0, 0, 1]), bones.head.p);
      const off = Math.atan2(Math.sin(wanted), Math.cos(wanted)) - Math.atan2(front[0], front[2]);
      seen += 1;
      if (Math.abs(off) < 0.75) met += 1;
    }
    console.log(
      'seconds of speech',
      spoken.map((s) => s.toFixed(0)),
      'heads turned to the speaker',
      met / seen,
    );
    for (const seconds of spoken) expect(seconds).toBeGreaterThan(5);
    expect(met / seen).toBeGreaterThan(0.5);
  });

  it('are the same at the same moment, whatever was asked before', () => {
    const [a, b] = [family(), family()];
    b.at(99);
    b.at(3);
    expect(b.at(47.3)).toEqual(a.at(47.3));
  });

  it('cost little', () => {
    const household = family();
    const out = new Float32Array(household.size * BONE_COUNT * BONE_NUMBERS);
    for (let i = 0; i < 3000; i += 1) household.at(i / 60, out);
    const from = performance.now();
    for (let i = 0; i < 6000; i += 1) household.at(i / 60, out);
    const micros = ((performance.now() - from) * 1000) / 6000 / household.size;
    console.log(`one pose: ${micros.toFixed(1)} microseconds`);
    expect(micros).toBeLessThan(400);
  });
});

function apart(a: readonly number[][], b: readonly number[][]): number {
  let sum = 0;
  a.forEach((line, i) => line.forEach((value, k) => (sum += (value - b[i]![k]!) ** 2)));
  return Math.sqrt(sum / (a.length * a[0]!.length));
}

/** One of each thing, and of each kind of cloth. */
const SCULPTED = [0, 3, 7, 11, 17, 18];
describe('the mesh', () => {
  it.each(SCULPTED)(
    'of figure %i is the sculpted one, on at most four bones',
    async (version) => {
      const surfaces = new SurfaceKit(
        { worldDust: { value: new Color(0.5, 0.3, 0.2) }, worldDustiness: { value: 1 } },
        new MeshStandardMaterial(),
      );
      const { root } = await definition.build(
        { surfaces, random: createRandom(1), nightness: 0, footing: 'soil' },
        { version },
      );
      const living = sculptLiving(version);
      expect([...living.keys()]).toEqual(root.children.map(({ name }) => name));
      for (const child of root.children) {
        const sculpted = (child as Mesh).geometry as BufferGeometry;
        const own = living.get(child.name)!;
        const hasPage = child.name === 'things' && sitterOf(version).life.doing === 'book';
        const count = sculpted.getAttribute('position').count;
        expect(own.getAttribute('position').count).toBe(count + (hasPage ? PAGE_CORNERS : 0));
        for (const name of ['position', 'normal', 'color'])
          expect(own.getAttribute(name).array.slice(0, count * 3)).toEqual(
            sculpted.getAttribute(name).array,
          );
        const weights = own.getAttribute('skinWeight') as BufferAttribute;
        const bones = own.getAttribute('skinIndex') as BufferAttribute;
        let off = 0;
        for (let i = 0; i < weights.count; i += 1) {
          const sum = weights.getX(i) + weights.getY(i) + weights.getZ(i) + weights.getW(i);
          off = Math.max(off, Math.abs(sum - 1));
          expect(Math.max(bones.getX(i), bones.getW(i))).toBeLessThan(BONE_COUNT);
        }
        expect(off).toBeLessThan(1e-5);
      }
    },
    SLOW_MILLISECONDS,
  );
});
