import type { BufferAttribute, BufferGeometry, Mesh, SkinnedMesh } from 'three';
import { Color, MeshStandardMaterial, Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { solve } from '../../buildings/resident/body';
import { definition } from '../../buildings/resident/index';
import {
  ballOf,
  BONE_COUNT,
  BONE_NUMBERS,
  BONES,
  boneIndex,
  heelOf,
  type LifeFigure,
  restPose,
  rigOf,
  type Side,
  SIDES,
  writeBones,
} from '../src/body/life/figure.ts';
import { restingHand } from '../src/body/life/hands.ts';
import { Household } from '../src/body/life/life.ts';
import { loopedPose } from '../src/body/life/loop.ts';
import { type Frame, into, length, outOf, sub, type V3 } from '../src/body/life/math.ts';
import { inRoom, turnAt } from '../src/body/life/room.ts';
import { hopAt, hopOf, hopSeconds, temperOf } from '../src/body/life/temper.ts';
import type { BodySelf, BodyWorld } from '../src/body/traits.ts';
import { createRandom } from '../src/kit/random';
import { SurfaceKit } from '../src/kit/surfaces';
import { FIGURE_COUNT, sitterOf } from '../src/objects/living/figures';
import { LivingPerson } from '../src/objects/living/person';
import { LOOSE_CORNERS, sculptLiving } from '../src/objects/living/sculpt';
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
  tableMeters?: number,
  wind: Partial<BodyWorld> = {},
): Household {
  const world = { ...worldOf(gravity), ...wind };
  const room = { seed: version + 1, world, celsius, eye: [0, 1.5, 4] as const };
  return new Household(tableMeters === undefined ? room : { ...room, tableMeters }, [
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
      const start = hop.sinkSeconds + hop.pushSeconds;
      const heights = [1, 5, 6, 7, 11].map((i) => hopAt(hop, start + i * step, gravity).lift);
      const bend = (heights[1]! - 2 * heights[2]! + heights[3]!) / step ** 2;
      expect(bend).toBeCloseTo(-gravity, 5);
      // The body leaves the floor stretched on its toes, and rises from there.
      const leaves = hopAt(hop, start, gravity).lift;
      expect(heights[2]! - leaves).toBeCloseTo(hop.height, 6);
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

  // Legs cannot pull a body down, so nothing on the floor sinks faster than it would fall.
  it('never lets the hips drop faster than a stone, on any world', () => {
    for (const gravity of [1.62, 3.7, 9.81, 14.3, 18.2]) {
      const hop = hopOf(0.64, temper(gravity));
      const step = 1 / 500;
      let hardest = 0;
      for (let t = step; t < hopSeconds(hop); t += step) {
        const [a, b, c] = [t - step, t, t + step].map((at) => hopAt(hop, at, gravity).lift);
        hardest = Math.min(hardest, (a! - 2 * b! + c!) / step ** 2);
      }
      expect(hardest).toBeGreaterThan(-1.001 * gravity);
    }
  });

  it('begins and ends a hop on the floor', () => {
    const hop = hopOf(0.64, temper(3.7));
    expect(hopAt(hop, 0, 3.7).lift).toBe(0);
    expect(hopAt(hop, hopSeconds(hop), 3.7).lift).toBeCloseTo(0, 9);
  });
});

describe('bones', () => {
  // Arms that were sculpted stretched to their very end are held a little looser once they live.
  it('are where they were sculpted in the sculpted pose', () => {
    for (const version of ALL) {
      const rig = rigOf(sitterOf(version).life);
      const out = new Float32Array(BONE_COUNT * BONE_NUMBERS);
      const now = writeBones(rig, restPose(rig.figure), out);
      for (const bone of BONES) {
        const off = length(sub(now[bone].p, rig.rest[bone].p));
        expect(off, `${version} ${bone}`).toBeLessThan(
          /^(elbow|fore)/.test(bone)
            ? 0.016
            : /^(hand|fingers|thing|part)/.test(bone)
              ? 0.004
              : 1e-6,
        );
      }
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
    const worst = { feet: 0, under: 0, seat: 0, grip: 0 };
    for (const version of ALL) {
      const { life } = sitterOf(version);
      const { rest } = rigOf(life);
      const household = alone(version, gravity, self, celsius);
      const holders: Side[] = life.doing === 'cup' ? ['R'] : life.doing === 'book' ? ['L'] : [];
      if (life.things[0]?.name === 'can') holders.push('R');
      if (life.things[0]?.name === 'seedling' || life.things[0]?.name === 'glider')
        holders.push('L');
      if (life.things[0]?.name === 'rabbit') holders.push('L', 'R');
      const hips: V3[] = [];
      const [ball, heel] = [ballOf(life.sizes), heelOf(life.sizes)];
      const down = new Map<string, V3>();
      watch(household, 0, 60, 30, (bones, time) => {
        for (const side of SIDES)
          for (const [name, place] of [
            ['ball', ball],
            ['heel', heel],
          ] as const) {
            // A foot may rock over its ball or its heel, but what is on the floor stays there.
            const p = outOf(bones[`foot${side}`], place);
            const key = side + name;
            const floor = name === 'ball' ? 0.012 : 0;
            worst.under = Math.max(worst.under, floor - p[1]);
            if (p[1] > floor + 0.0015) down.delete(key);
            else {
              const first = down.get(key) ?? p;
              down.set(key, first);
              worst.feet = Math.max(worst.feet, Math.hypot(p[0] - first[0], p[2] - first[2]));
            }
          }
        if (life.seated && household.upright(0, time) === 0) hips.push(bones.pelvis.p);
        // What was thrown up is in nobody's hand until it is caught.
        if (household.pose(0, time).thing && life.things[0]?.name === 'rabbit') return;
        for (const side of holders) {
          const hand = `hand${side}` as const;
          const grip = life.things[0]!.at;
          const byHand = turnedBy(rest[hand], bones[hand], grip);
          const byThing = turnedBy(rest.thing, bones.thing, grip);
          worst.grip = Math.max(worst.grip, length(sub(byHand, byThing)));
        }
      });
      for (const p of hips) worst.seat = Math.max(worst.seat, length(sub(p, rest.pelvis.p)));
    }
    console.log(
      _name,
      Object.entries(worst)
        .map(([k, v]) => `${k} ${(v * 1000).toFixed(2)} mm`)
        .join(', '),
    );
    expect(worst.feet).toBeLessThan(0.004);
    expect(worst.under).toBeLessThan(0.004);
    // People shift on their seats, and lift themselves a little, but nobody slides off.
    expect(worst.seat).toBeLessThan(0.045);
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
            if (bone === 'part' || /^(eye|lid)/.test(bone)) continue;
            // Feet do stop at once when they hit the floor, and knees are straight before.
            if (/^(foot|shin|thigh|toes)/.test(bone)) continue;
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

  it.each(STATES)(
    'rest on a table and not in it: %s',
    (_name, gravity, self, celsius) => {
      const [table, edge, rate] = [0.74, 0.35, 120];
      let [deepest, hardest] = [0, 0];
      let what = '';
      for (const version of ALL) {
        const { life } = sitterOf(version);
        if (life.doing !== 'cup' && life.doing !== 'book') continue;
        const household = alone(version, gravity, self, celsius, table);
        const last = new Map<string, [V3, V3]>();
        watch(household, 0, 40, rate, (bones, time) => {
          for (const bone of ['foreL', 'foreR', 'handL', 'handR', 'thing', 'head'] as const) {
            const { p } = bones[bone];
            const inside = p[2] > edge ? table - p[1] : 0;
            if (inside > deepest) {
              deepest = inside;
              what = `figure ${version} ${bone} at ${time.toFixed(2)}`;
            }
            const before = last.get(bone);
            const step = before ? sub(p, before[0]) : ([0, 0, 0] as const);
            if (before && time > 2 / rate)
              hardest = Math.max(hardest, length(sub(step, before[1])) * rate);
            last.set(bone, [p, step]);
          }
        });
      }
      console.log(_name, 'below the table', deepest, what, 'hardest', hardest);
      expect(deepest, what).toBeLessThan(0.02);
      expect(hardest).toBeLessThan(0.9);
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

  it('meet their own beginning at the end of a loop, without a jump', () => {
    const span = { from: 6, seconds: 24 };
    const RATE = 120;
    let [gap, hardest] = [0, 0];
    for (const version of ALL) {
      const rig = rigOf(sitterOf(version).life);
      const household = alone(version, 3.7);
      const out = new Float32Array(BONE_COUNT * BONE_NUMBERS);
      const last = new Map<string, V3>();
      for (let i = 22 * RATE; i <= 24 * RATE + 1; i += 1) {
        const time = i / RATE;
        const bones = writeBones(rig, loopedPose(household, 0, span, time), out);
        for (const bone of BONES) {
          if (bone === 'part') continue;
          const before = last.get(bone);
          const step = before ? length(sub(bones[bone].p, before)) : 0;
          if (Math.abs(time - 24) < 0.5 / RATE) gap = Math.max(gap, step);
          hardest = Math.max(hardest, step);
          last.set(bone, bones[bone].p);
        }
      }
    }
    console.log('gap of a loop in meters', gap, 'longest step', hardest);
    expect(gap).toBeLessThan(0.006);
    expect(hardest).toBeLessThan(0.03);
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
    // Nor does a pose change once another one is asked for.
    for (const version of ALL) {
      const household = alone(version);
      const pose = household.pose(0, 12);
      const before = structuredClone(pose);
      household.pose(0, 40);
      expect(pose).toEqual(before);
    }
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

const surfaces = (): SurfaceKit =>
  new SurfaceKit(
    { worldDust: { value: new Color(0.5, 0.3, 0.2) }, worldDustiness: { value: 1 } },
    new MeshStandardMaterial(),
  );

/** Every corner of a figure where its bones carry it, by our own numbers and not by three.js. */
function carried(geometry: BufferGeometry, bones: Float32Array): Float32Array {
  const [position, index, weight] = ['position', 'skinIndex', 'skinWeight'].map((name) =>
    geometry.getAttribute(name),
  ) as [BufferAttribute, BufferAttribute, BufferAttribute];
  const out = new Float32Array(position.count * 3);
  for (let i = 0; i < position.count; i += 1)
    for (let slot = 0; slot < 2; slot += 1) {
      const share = weight.getComponent(i, slot);
      const at = index.getComponent(i, slot) * BONE_NUMBERS;
      for (let row = 0; row < 3; row += 1)
        out[i * 3 + row]! +=
          share *
          (bones[at + row * 4]! * position.getX(i) +
            bones[at + row * 4 + 1]! * position.getY(i) +
            bones[at + row * 4 + 2]! * position.getZ(i) +
            bones[at + row * 4 + 3]!);
    }
  return out;
}

/** One of each thing, and of each kind of cloth. */
const SCULPTED = [0, 3, 7, 11, 17, 18];
describe('the mesh', () => {
  it.each(SCULPTED)(
    'of figure %i is the sculpted one, on at most two bones',
    async (version) => {
      const { root } = await definition.build(
        { surfaces: surfaces(), random: createRandom(1), nightness: 0, footing: 'soil' },
        { version },
      );
      const living = sculptLiving(version);
      expect([...living.keys()]).toEqual(root.children.map(({ name }) => name));
      const rig = rigOf(sitterOf(version).life);
      const still = new Float32Array(BONE_COUNT * BONE_NUMBERS);
      writeBones(rig, restPose(rig.figure), still);
      const far: string[] = [];
      for (const child of root.children) {
        const sculpted = (child as Mesh).geometry as BufferGeometry;
        const own = living.get(child.name)!;
        const thing = child.name === 'things' ? rig.figure.things[0]?.name : undefined;
        const goal = sculpted.getAttribute('position');
        const posed = carried(own, still);
        // Sleeves and hands are shaped anew, for the arms of the mesh are held away from the ribs.
        if (child.name === 'hair' || thing) {
          const loose = LOOSE_CORNERS[thing ?? ''] ?? 0;
          expect(own.getAttribute('position').count).toBe(goal.count + loose);
          let worst = 0;
          // Shoes of legs that sit are cast anew with them, which leaves their corners in no order.
          const cast = new Set<number>();
          const bone = own.getAttribute('skinIndex');
          if (rig.figure.seated)
            for (let i = 0; i < goal.count; i += 1)
              if (/^(shin|foot|toes)/.test(BONES[bone.getX(i)]!)) cast.add(i);
          for (let i = 0; i < goal.count; i += 1) {
            if (cast.has(i)) continue;
            for (let k = i * 3; k < i * 3 + 3; k += 1)
              worst = Math.max(worst, Math.abs(posed[k]! - goal.array[k]!));
          }
          for (const i of cast) {
            let least = Infinity;
            for (const j of cast)
              least = Math.min(
                least,
                Math.hypot(...[0, 1, 2].map((k) => posed[j * 3 + k]! - goal.array[i * 3 + k]!)),
              );
            expect(least, `shoe of figure ${version}`).toBeLessThan(0.025);
          }
          far.push(`${child.name} ${(worst * 1000).toFixed(2)}`);
          expect(worst, child.name).toBeLessThan(0.003);
        } else {
          const gaps: number[] = [];
          for (let i = 0; i < goal.count; i += 7) {
            let least = Infinity;
            for (let k = 0; k < posed.length; k += 3)
              least = Math.min(
                least,
                (posed[k]! - goal.getX(i)) ** 2 +
                  (posed[k + 1]! - goal.getY(i)) ** 2 +
                  (posed[k + 2]! - goal.getZ(i)) ** 2,
              );
            gaps.push(Math.sqrt(least));
          }
          gaps.sort((a, b) => a - b);
          const [half, most] = [0.5, 0.98].map((q) => gaps[Math.floor(q * gaps.length)]!);
          far.push(`${child.name} ${(half! * 1000).toFixed(1)}/${(most! * 1000).toFixed(1)}`);
          expect(half, child.name).toBeLessThan(0.011);
          expect(most, child.name).toBeLessThan(0.04);
        }
        const weights = own.getAttribute('skinWeight') as BufferAttribute;
        const bones = own.getAttribute('skinIndex') as BufferAttribute;
        let [off, more] = [0, 0];
        for (let i = 0; i < weights.count; i += 1) {
          off = Math.max(off, Math.abs(weights.getX(i) + weights.getY(i) - 1));
          more = Math.max(more, weights.getZ(i), weights.getW(i));
          expect(Math.max(bones.getX(i), bones.getY(i))).toBeLessThan(BONE_COUNT);
        }
        expect(more).toBe(0);
        expect(off).toBeLessThan(1e-5);
      }
      console.log(`figure ${version}, millimeters from the sculpted one:`, far.join(', '));
    },
    SLOW_MILLISECONDS,
  );

  it(
    'is carried by three.js to the same place as by the bare numbers',
    () => {
      const person = new LivingPerson(surfaces(), 2);
      const household = alone(2, 3.7);
      const bones = new Float32Array(BONE_COUNT * BONE_NUMBERS);
      const p = new Vector3();
      for (const time of [0, 7.3, 31]) {
        household.bones(0, time, bones);
        person.follow(bones);
        person.root.updateMatrixWorld(true);
        for (const child of person.root.children) {
          const mesh = child as SkinnedMesh;
          if (!mesh.isSkinnedMesh) continue;
          mesh.skeleton.update();
          const own = carried(mesh.geometry, bones);
          for (let i = 0; i * 3 < own.length; i += 97) {
            mesh.getVertexPosition(i, p);
            const off = Math.hypot(p.x - own[i * 3]!, p.y - own[i * 3 + 1]!, p.z - own[i * 3 + 2]!);
            expect(off).toBeLessThan(1e-5);
          }
        }
      }
    },
    SLOW_MILLISECONDS,
  );

  /** Edges of cloth that are drawn out, at any time in a minute of drinking. */
  it(
    'has no webs between arm and trunk while somebody drinks',
    () => {
      for (const version of [2, 13]) {
        const top = sculptLiving(version).get('top')!;
        const household = alone(version);
        const bones = new Float32Array(BONE_COUNT * BONE_NUMBERS);
        const index = top.index!.array;
        const edge = (at: ArrayLike<number>, a: number, b: number): number =>
          Math.hypot(
            at[a * 3]! - at[b * 3]!,
            at[a * 3 + 1]! - at[b * 3 + 1]!,
            at[a * 3 + 2]! - at[b * 3 + 2]!,
          );
        const rest = top.getAttribute('position').array;
        const drawn = new Set<number>();
        for (let time = 0; time < 60; time += 2) {
          household.bones(0, time, bones);
          const now = carried(top, bones);
          for (let i = 0; i + 1 < index.length; i += 1)
            if (i % 3 !== 2) {
              const [a, b] = [index[i]!, index[i + 1]!];
              if (edge(now, a, b) - edge(rest, a, b) > 0.02) drawn.add(i);
            }
        }
        const share = drawn.size / ((index.length * 2) / 3);
        console.log(`figure ${version}: ${(share * 100).toFixed(2)} % of edges grow by over 20 mm`);
        // Some at the shoulder have to. Before the arms were freed, whole curtains did.
        expect(share).toBeLessThan(0.03);
      }
    },
    SLOW_MILLISECONDS,
  );

  it('never grows along one axis only', () => {
    const household = alone(2, 3.7, { tired: 0.6 });
    const out = new Float32Array(BONE_COUNT * BONE_NUMBERS);
    for (let time = 0; time < 60; time += 0.5) {
      household.bones(0, time, out);
      for (let bone = 0; bone < BONE_COUNT; bone += 1) {
        const at = bone * BONE_NUMBERS;
        const sizes = [0, 1, 2].map((c) =>
          Math.hypot(out[at + c]!, out[at + 4 + c]!, out[at + 8 + c]!),
        );
        expect(Math.max(...sizes) / Math.min(...sizes)).toBeLessThan(1.0001);
      }
    }
  });
});

/** Mean of something over two minutes of the woman with the mug. */
function mean(
  see: (bones: Record<(typeof BONES)[number], Frame>, figure: LifeFigure) => number,
  gravity: number,
  self: Partial<BodySelf>,
  version = 2,
): number {
  let [sum, count] = [0, 0];
  watch(alone(version, gravity, self), 0, 120, 4, (bones) => {
    sum += see(bones, sitterOf(version).life);
    count += 1;
  });
  return sum / count;
}
const degrees = (radians: number): number => (radians * 180) / Math.PI;

/** How far the head has come down and forward from its place over the hips. */
const slump = (bones: Record<(typeof BONES)[number], Frame>): number =>
  bones.head.p[2] - bones.pelvis.p[2] - (bones.head.p[1] - bones.pelvis.p[1]);

describe('the outline', () => {
  it('sinks evenly with weariness and years', () => {
    const heads = (list: [number, Partial<BodySelf>][]): number[] =>
      list.map(([g, self]) => mean(slump, g, self));
    const tired = heads([0, 0.35, 0.7, 1].map((t) => [9.81, { tired: t }]));
    const old = heads([35, 60, 80].map((ageYears) => [9.81, { ageYears }]));
    console.log('slump in meters', { tired, old });
    for (const line of [tired, old])
      for (let i = 1; i < line.length; i += 1)
        expect(line[i]! - line[i - 1]!, JSON.stringify(line)).toBeGreaterThan(0.004);
    expect(tired.at(-1)! - tired[0]!).toBeGreaterThan(0.12);
  });

  // Weight, weariness, and age must not end in one and the same hunch.
  it('tells weight, weariness, and age apart in somebody who stands', () => {
    /** From the hips to the nape, for a round back carries its own middle backward. */
    const lean = ({ pelvis, head }: Record<(typeof BONES)[number], Frame>): number =>
      degrees(Math.atan2(head.p[2] - pelvis.p[2], head.p[1] - pelvis.p[1]));
    /** How far down the face looks. */
    const nod = ({ head }: Record<(typeof BONES)[number], Frame>): number =>
      degrees(Math.asin(-sub(outOf(head, [0, 0, 1]), head.p)[1]));
    const of = (gravity: number, self: Partial<BodySelf>) => ({
      lean: mean(lean, gravity, self, 10),
      nod: mean(nod, gravity, self, 10),
    });
    const [well, heavy] = [of(9.81, {}), of(18.2, {})];
    const [tired, old] = [of(9.81, { tired: 1, morale: 0.2 }), of(9.81, { ageYears: 82 })];
    console.log('lean and nod in degrees', { well, heavy, tired, old });
    expect(Math.abs(heavy.lean - well.lean)).toBeLessThan(8);
    expect(tired.lean).toBeGreaterThan(heavy.lean + 12);
    expect(old.lean).toBeGreaterThan(heavy.lean + 8);
    // The old look where they go, and the weary at the floor.
    expect(tired.nod).toBeGreaterThan(old.nod + 10);
  });

  it('shows on a light world that somebody has only just arrived', () => {
    // How far a hand overshoots is seen in the hardest change of its speed.
    const rough = (yearsHere: number): number => {
      let [last, step, sum]: [V3 | null, V3 | null, number] = [null, null, 0];
      watch(alone(10, 3.7, { yearsHere }), 0, 60, 60, ({ handR }) => {
        const now = last ? sub(handR.p, last) : null;
        if (now && step) sum += length(sub(now, step)) ** 2;
        [last, step] = [handR.p, now];
      });
      return Math.sqrt(sum / 3600) * 3600;
    };
    const [fresh, settled] = [rough(0), rough(12)];
    console.log('hand, meters per second squared', { fresh, settled });
    expect(fresh).toBeGreaterThan(1.1 * settled);
  });
});

describe('people who are close', () => {
  const pair = (self: Partial<BodySelf>): Household => {
    const at = (version: number, x: number, z: number, heading: number, key: number) => ({
      figure: sitterOf(version).life,
      self: selfOf({ key, ageYears: ageOf(version), ...self }),
      at: [x, 0, z] as const,
      heading,
      scale: 1,
    });
    return new Household({ seed: 23, world: worldOf(9.81), celsius: 21, eye: [0, 1.5, 4] }, [
      at(2, -0.62, 0.3, 0.55, 3),
      at(17, -0.16, 0.06, 0.3, 5),
    ]);
  };

  it('touch, and do so more in hard times', () => {
    const touching = (self: Partial<BodySelf>): number => {
      const household = pair(self);
      let seconds = 0;
      for (let time = 0; time < 300; time += 0.5)
        if ((household.touching(time)?.share ?? 0) > 0.95) seconds += 0.5;
      return seconds / 300;
    };
    const [good, hard] = [touching({ morale: 0.9 }), touching({ morale: 0.1, tired: 0.7 })];
    console.log('share of the time in touch', { good, hard });
    expect(good).toBeGreaterThan(0.08);
    expect(hard).toBeGreaterThan(1.3 * good);
  });

  it('lay the hand on the shoulder, not into it', () => {
    const household = pair({});
    const { present } = household.company;
    let [near, far] = [Infinity, 0];
    for (let time = 0; time < 300; time += 0.25) {
      const touch = household.touching(time);
      if (!touch?.bond.side || touch.share < 1) continue;
      const { giver, receiver, side, on } = touch.bond;
      // Nobody hops away from under a hand.
      for (const one of [giver, receiver])
        expect(household.pose(one, time).pelvis[1]).toBeLessThan(
          present[one]!.lodger.figure.pelvis[1] + 0.05,
        );
      const out = new Float32Array(BONE_COUNT * BONE_NUMBERS);
      const hand = { ...household.bones(giver, time, out)[`hand${side}`] };
      const { sizes } = present[giver]!.lodger.figure;
      const palm = inRoom(present[giver]!.lodger, outOf(hand, [0, -0.06 * sizes.hand, 0]));
      const shoulder = household.bones(receiver, time, out)[`arm${on}`].p;
      const away = length(sub(palm, inRoom(present[receiver]!.lodger, shoulder)));
      [near, far] = [Math.min(near, away), Math.max(far, away)];
    }
    console.log('palm from the joint of the shoulder', near, far);
    expect(near).toBeGreaterThan(0.03);
    expect(far).toBeLessThan(0.11);
  });
});

/** Strongest pull on the elbows in meters per second squared, as it is seen at 60 frames a second. */
function pulled(household: Household, seconds: number): number {
  const RATE = 60;
  let hardest = 0;
  for (const bone of ['foreL', 'foreR'] as const) {
    let [last, step]: [V3 | null, V3 | null] = [null, null];
    watch(household, 0, seconds, RATE, (bones) => {
      const now = bones[bone].p;
      const next = last ? sub(now, last) : null;
      if (next && step) hardest = Math.max(hardest, length(sub(next, step)) * RATE * RATE);
      [last, step] = [now, next];
    });
  }
  return hardest;
}

describe('arms', () => {
  // They swing after a push, so single moments may be farther off than an arm at rest.
  it('hang along the plumb line however far the trunk is bent', () => {
    const selves = [{}, { tired: 1, morale: 0.2 }, { ageYears: 80 }, { ageYears: 80, tired: 1 }];
    for (const gravity of [8, 9.81, 14.3, 18.2])
      for (const self of selves)
        for (const version of [4, 10]) {
          const household = alone(version, gravity, self);
          const off: number[] = [];
          for (let time = 0; time < 60; time += 0.5) {
            const { moment, trunk, pose } = household.compose(0, time);
            for (const side of SIDES) {
              const { hand } = restingHand(moment, trunk, side, pose, true);
              const [x, y, z] = sub(hand.p, trunk.shoulders[side]);
              off.push(degrees(Math.atan2(Math.hypot(x, z), -y)));
            }
          }
          off.sort((a, b) => a - b);
          const label = `figure ${version} at ${gravity}, ${JSON.stringify(self)}`;
          expect(off[Math.floor(off.length / 2)], label).toBeLessThan(15);
          expect(off.at(-1), label).toBeLessThan(30);
        }
  });

  it.each([
    ['old and worn out', 9.81, { ageYears: 80, tired: 1, morale: 0.2, health: 0.4 }, 21],
    ['the same at 18.2', 18.2, { ageYears: 80, tired: 1, morale: 0.2, health: 0.4 }, 21],
    ['new on Mars', 3.7, { yearsHere: 0 }, 21],
    ['heavy', 14.3, {}, 21],
    ['freezing', 9.81, { tired: 0.3 }, 3],
  ] as const)(
    'never fling an elbow: %s',
    (_name, gravity, self, celsius) => {
      let worst = { pull: 0, version: 0 };
      for (const version of ALL) {
        // A child stays a child.
        const isChild = sitterOf(version).life.build.includes('child');
        const who = isChild ? { ...self, ageYears: ageOf(version) } : self;
        const pull = pulled(alone(version, gravity, who, celsius), 60);
        if (pull > worst.pull) worst = { pull, version };
      }
      console.log(_name, 'hardest pull on an elbow', worst);
      expect(worst.pull, `figure ${worst.version}`).toBeLessThan(60);
    },
    60_000,
  );
});

describe('a seat', () => {
  /** Times of leaving the seat, and of coming back to it, in the first four minutes. */
  const crossings = (household: Household): { ups: number[]; downs: number[] } => {
    const [ups, downs]: [number[], number[]] = [[], []];
    let last = 0;
    for (let time = 0; time < 240; time += 1 / 60) {
      const now = household.upright(0, time);
      if (last < 0.03 && now >= 0.03) ups.push(time);
      if (last >= 0.03 && now < 0.03) downs.push(time);
      last = now;
    }
    return { ups, downs };
  };

  it('is left and taken again, with both feet where they were put', () => {
    for (const version of [2, 3, 8, 9, 13, 14, 16]) {
      const household = alone(version);
      const { ups } = crossings(household);
      expect(ups.length, `figure ${version}`).toBeGreaterThan(1);
      const { rest } = rigOf(sitterOf(version).life);
      const out = new Float32Array(BONE_COUNT * BONE_NUMBERS);
      const stands = household.bones(0, ups[0]! + 3.5, out);
      expect(stands.pelvis.p[1] - rest.pelvis.p[1]).toBeGreaterThan(0.1);
    }
  });

  it('stays taken by those at a table, by the freezing, and for a while by the weary', () => {
    expect(crossings(alone(2, 9.81, {}, 21, 0.74)).ups).toHaveLength(0);
    expect(crossings(alone(15, 9.81, {}, 3)).ups).toHaveLength(0);
    const often = (self: Partial<BodySelf>): number =>
      [2, 3, 8, 9].reduce((sum, v) => sum + crossings(alone(v, 9.81, self)).ups.length, 0);
    expect(often({ tired: 1, morale: 0.1 })).toBeLessThan(often({}));
  });
});

/** Mean way between the same bones of two households, in millimeters. */
function between(a: Household, b: Household, seconds = 120): number {
  let [sum, count] = [0, 0];
  const out = new Float32Array(BONE_COUNT * BONE_NUMBERS);
  watch(a, 0, seconds, 5, (bones, time) => {
    const other = b.bones(0, time, out);
    for (const bone of ['head', 'chest', 'pelvis', 'handL', 'handR', 'footL', 'footR'] as const) {
      sum += length(sub(bones[bone].p, other[bone].p));
      count += 1;
    }
  });
  return (sum / count) * 1000;
}

describe('years and weather', () => {
  it('show how long somebody has lived on a light world', () => {
    for (const version of [4, 10]) {
      const at = (self: Partial<BodySelf>): Household => alone(version, 3.7, self);
      const [ten, forty] = [at({ yearsHere: 10 }), at({ yearsHere: 40 })];
      const born = at({ yearsHere: 40, bornHere: true });
      const ways = [between(at({ yearsHere: 0 }), ten), between(ten, forty), between(forty, born)];
      console.log(`figure ${version}: arrived, 10, 40 years, born here, in millimeters`, ways);
      for (const way of ways) expect(way).toBeGreaterThan(4);
    }
  });

  it('let a storm be heard inside, but not the thin wind of Mars', () => {
    for (const version of [2, 4, 7, 17]) {
      const at = (windSpeed: number, airDensity: number): Household =>
        alone(version, 9.81, {}, 21, undefined, { windSpeed, airDensity });
      expect(between(at(0, 0.016), at(7, 0.016))).toBe(0);
      const [gale, storm] = [between(at(0, 1.2), at(24, 1.2)), between(at(0, 1.2), at(38, 1.2))];
      console.log(`figure ${version}: 24 and 38 m/s, in millimeters`, gale, storm);
      expect(gale).toBeGreaterThan(0.5);
      expect(storm).toBeGreaterThan(gale);
    }
  });
});
