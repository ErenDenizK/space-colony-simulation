import { Color, MeshStandardMaterial, type SkinnedMesh, Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { type AbedAct, COT, type HomeAct } from '../src/body/life/acts.ts';
import { looksUp } from '../src/body/life/apart.ts';
import { COVER_BONES, COVER_REST, COVER_ROWS } from '../src/body/life/cover.ts';
import {
  BONE_COUNT,
  BONE_NUMBERS,
  BONES,
  rigOf,
  type Side,
  SIDES,
  skeletonOf,
} from '../src/body/life/figure.ts';
import { Household, seedOf } from '../src/body/life/life.ts';
import { sunkBy } from '../src/body/life/lying.ts';
import { dot, length, outOf, rotate, sub, unit, type V3 } from '../src/body/life/math.ts';
import { inRoom, type Lodger, seenBy, turnAt } from '../src/body/life/room.ts';
import { vigilAt, wardOf } from '../src/body/life/vigil.ts';
import { SurfaceKit } from '../src/kit/surfaces';
import { LivingCover } from '../src/objects/cover/index';
import { sitterOf } from '../src/objects/living/figures';
import { LivingPerson } from '../src/objects/living/person';
import { selfOf, worldOf } from '../src/objects/living/set';

const surfaces = new SurfaceKit(
  { gravity: { value: 9.81 } } as never,
  new MeshStandardMaterial({ color: new Color(0.2, 0.2, 0.2) }),
);
const ABED: AbedAct = { kind: 'asleep', bed: COT };

const SLOW_MILLISECONDS = 300_000;
const LOW = selfOf({ key: 6, morale: 0.15 });

const lodger = (version: number, act: HomeAct | undefined, more: Partial<Lodger> = {}): Lodger => ({
  figure: sitterOf(version).life,
  self: selfOf({ key: version + 1 }),
  at: [0, 0, 0],
  heading: 0,
  scale: 1,
  ...(act && { act }),
  ...more,
});

const home = (lodgers: readonly Lodger[], gravity = 9.81, celsius = 21): Household =>
  new Household({ seed: 7, world: worldOf(gravity), celsius, eye: [0, 1.5, 4] }, lodgers);

const MAN = rigOf(sitterOf(8).life);
const BESIDE = lodger(8, { kind: 'beside', whom: 0 }, { at: [-0.86, 0, -0.3], heading: 1.32 });
const sickbed = (): Household =>
  home([lodger(2, { kind: 'ill', bed: COT, sickness: 0.8 }), BESIDE]);

const PAIR = [
  lodger(2, { kind: 'apart', from: 1 }, { at: [-0.73, 0, 0], heading: 1.25 }),
  lodger(8, { kind: 'apart', from: 0 }, { at: [0.73, 0, 0], heading: -1.25 }),
];
const silentPair = (): Household =>
  new Household(
    { seed: 7, world: worldOf(9.81), celsius: 21, eye: [0, 1.5, 4], tableMeters: 0.74 },
    PAIR,
  );
const nest = (): Household =>
  home([
    lodger(2, undefined, { at: [-0.14, 0, 0], heading: 0.1 }),
    lodger(20, { kind: 'nestled', against: 0 }, { at: [0.24, 0, 0.03], heading: 0.05 }),
  ]);

/** Whether the eyes of one of the pair are on the face of the other one. */
function eyesOn(house: Household, who: 0 | 1, time: number): boolean {
  const { lodger: own } = house.company.present[who]!;
  const rig = rigOf(own.figure);
  const pose = house.pose(who, time);
  const { head } = skeletonOf(rig, pose);
  const { size, eye } = { size: rig.figure.sizes.head, eye: rig.figure.eye };
  const from = outOf(head, [0, eye[1] * size, eye[2] * size]);
  const to = unit(sub(seenBy(own, house.company.present[1 - who]!.face), from));
  const [side, up] = rig.figure.gaze;
  const [yaw, pitch] = pose.eyes.L;
  const way = rotate(
    head.q,
    unit([
      Math.tan(yaw + Math.atan2(side, 1)),
      Math.tan(pitch + Math.atan2(up, Math.hypot(side, 1))),
      1,
    ]),
  );
  return pose.lids < 0.6 && dot(way, to) > Math.cos(0.16);
}

const heightOf = (house: Household, time: number): number => house.pose(0, time).pelvis[2];

/** Corners of a skinned mesh, moved by its bones, with the two bones of each. */
function cornersOf(root: LivingPerson | LivingCover, name: string): [Vector3, number, number][] {
  root.root.updateMatrixWorld(true);
  const mesh = root.root.getObjectByName(name) as SkinnedMesh;
  const { skinIndex, skinWeight, position } = mesh.geometry.attributes;
  return Array.from({ length: position!.count }, (_, i) => [
    mesh.getVertexPosition(i, new Vector3()),
    skinIndex!.getX(i),
    skinWeight!.getY(i) > 0.02 ? skinIndex!.getY(i) : skinIndex!.getX(i),
  ]);
}

/** Height of the blanket over a place on the bed, or nothing beside it. */
function heightsOf(cover: LivingCover): (x: number, z: number) => number | undefined {
  const corners = cornersOf(cover, 'wool').map(([p]) => p);
  const { index } = (cover.root.getObjectByName('wool') as SkinnedMesh).geometry;
  const cells = new Map<string, [Vector3, Vector3, Vector3][]>();
  const cell = (v: number): number => Math.floor(v / 0.05);
  for (let i = 0; i < index!.count; i += 3) {
    const t = [0, 1, 2].map((k) => corners[index!.getX(i + k)]!) as [Vector3, Vector3, Vector3];
    const [xs, zs] = [t.map((p) => cell(p.x)), t.map((p) => cell(p.z))];
    for (let x = Math.min(...xs); x <= Math.max(...xs); x += 1)
      for (let z = Math.min(...zs); z <= Math.max(...zs); z += 1) {
        const key = `${x},${z}`;
        cells.set(key, [...(cells.get(key) ?? []), t]);
      }
  }
  return (x, z) => {
    let highest: number | undefined;
    for (const [a, b, c] of cells.get(`${cell(x)},${cell(z)}`) ?? []) {
      const area = (b.x - a.x) * (c.z - a.z) - (c.x - a.x) * (b.z - a.z);
      if (Math.abs(area) < 1e-9) continue;
      const u = ((x - a.x) * (c.z - a.z) - (c.x - a.x) * (z - a.z)) / area;
      const v = ((b.x - a.x) * (z - a.z) - (x - a.x) * (b.z - a.z)) / area;
      if (u < 0 || v < 0 || u + v > 1) continue;
      const height = a.y + u * (b.y - a.y) + v * (c.y - a.y);
      highest = Math.max(highest ?? height, height);
    }
    return highest;
  };
}

const UNDER = new Set(['pelvis', 'chest', 'thighL', 'thighR', 'shinL', 'shinR', 'footL', 'footR']);

/** How far a body stands out of its blanket in the worst place, and what is there. */
function standsOut(version: number, gravity: number, moments: readonly number[], celsius = 21) {
  const [person, cover] = [new LivingPerson(surfaces, version), new LivingCover(surfaces)];
  const house = home([lodger(version, ABED)], gravity, celsius);
  const [numbers, folds] = [
    new Float32Array(BONE_COUNT * BONE_NUMBERS),
    new Float32Array(COVER_BONES * BONE_NUMBERS),
  ];
  let worst = { part: '', out: -1, time: 0, bone: '', x: 0, z: 0 };
  for (const time of moments) {
    house.at(time, numbers);
    house.cover(0, time, folds);
    person.follow(numbers);
    cover.follow(folds);
    const heightAt = heightsOf(cover);
    for (const { name } of person.root.children.filter((c) => (c as SkinnedMesh).isSkinnedMesh))
      for (const [p, bone, other] of cornersOf(person, name)) {
        // Sleeves lie on the blanket, and so do the shoulders that they hang on.
        if (!UNDER.has(BONES[bone]!) || !UNDER.has(BONES[other]!)) continue;
        const height = heightAt(p.x, p.z);
        if (height === undefined) continue;
        if (p.y - height > worst.out)
          worst = { part: name, out: p.y - height, time, bone: BONES[bone]!, x: p.x, z: p.z };
      }
  }
  return worst;
}

describe('a blanket', { timeout: SLOW_MILLISECONDS }, () => {
  it.each([
    [2, 9.81, 21],
    [8, 3.7, 21],
    [13, 1.6, 21],
    [9, 18, 21],
    [16, 9.81, 21],
    [3, 9.81, 6],
  ])('hides all that lies below it: figure %i, %f m/s², %i °C', (version, gravity, celsius) => {
    const moments = Array.from({ length: 24 }, (_, i) => 5 + i * 37.3);
    const worst = standsOut(version, gravity, moments, celsius);
    expect(worst.out, JSON.stringify(worst)).toBeLessThan(0.003);
  });

  it('is there for those who lie in bed, and for nobody else', () => {
    const house = home([lodger(2, ABED), lodger(8, undefined, { at: [2, 0, 0] })]);
    const out = new Float32Array(COVER_BONES * BONE_NUMBERS);
    expect(house.cover(0, 3, out)).toBe(true);
    expect(house.cover(1, 3, out)).toBe(false);
  });
});

/** The numbers of everybody at a moment, followed by those of one blanket. */
function numbersAt(house: Household, people: number, time: number): Float32Array {
  const size = people * BONE_COUNT * BONE_NUMBERS;
  const out = new Float32Array(size + COVER_BONES * BONE_NUMBERS);
  house.at(time, out);
  house.cover(0, time, out, size);
  return out;
}

/** Where all joints of a home, and all bones of its first blanket, are at a moment. */
function placesOf(house: Household, people: number): (time: number) => V3[] {
  const rests = house.company.present.slice(0, people).flatMap(({ lodger: { figure } }) => {
    const { bind } = rigOf(figure);
    return BONES.map((name) => bind[name].p);
  });
  const { from, to, aside } = COVER_REST;
  rests.push([0, 0, 0]);
  for (let row = 0; row < COVER_ROWS; row += 1)
    for (const side of [-1, 0, 1])
      rests.push([side * aside, 0, from + ((to - from) * row) / (COVER_ROWS - 1)]);
  return (time) => {
    const n = numbersAt(house, people, time);
    return rests.map(([x, y, z], i): V3 => {
      const row = (r: number): number => {
        const at = i * BONE_NUMBERS + 4 * r;
        return n[at]! * x + n[at + 1]! * y + n[at + 2]! * z + n[at + 3]!;
      };
      return [row(0), row(1), row(2)];
    });
  };
}

const HOMES: [string, () => Household, number][] = [
  ['a sleeper', () => home([lodger(2, ABED)]), 1],
  ['a restless sleeper on a light world', () => home([lodger(9, ABED, { self: LOW })], 1.62), 1],
  ['a sickbed', sickbed, 2],
  ['two who do not speak', silentPair, 2],
  ['a child asleep', nest, 2],
  ['a child on the floor', () => home([lodger(18, { kind: 'playing' })]), 1],
];

describe('everything at home', { timeout: SLOW_MILLISECONDS }, () => {
  it.each(HOMES)('never jumps: %s', (_name, make, people) => {
    const house = make();
    const places = placesOf(house, people);
    const step = 1 / 30;
    let [last, worst, when] = [places(0), 0, ''];
    for (let time = step; time < 170; time += step) {
      const now = places(time);
      now.forEach((place, i) => {
        const speed = length(sub(place, last[i]!)) / step;
        if (!(speed <= worst)) [worst, when] = [speed, `${i} at ${time}`];
      });
      last = now;
    }
    // In meters a second. A hand that goes to a cup comes to about 1.5.
    expect(worst, when).toBeLessThan(2.4);
  });

  it.each(HOMES)('is the same at the same moment: %s', (_name, make, people) => {
    const [one, other] = [make(), make()];
    numbersAt(other, people, 400);
    expect(numbersAt(other, people, 61.7)).toEqual(numbersAt(one, people, 61.7));
  });
});

describe('somebody in bed', () => {
  it('sinks deeper where they weigh more', () => {
    const depths = [1.62, 3.71, 9.81, 18.2].map(sunkBy);
    expect(depths).toEqual([...depths].sort((a, b) => a - b));
    expect(depths[2]).toBeCloseTo(0.031, 3);
    const pelvis = (gravity: number): number =>
      Math.min(
        ...Array.from({ length: 40 }, (_, i) => heightOf(home([lodger(2, ABED)], gravity), i * 11)),
      );
    expect(pelvis(1.62)).toBeGreaterThan(pelvis(18.2) + 0.03);
  });

  it('breathes slowly in sleep, and twice as fast with a fever', () => {
    const breaths = (act: AbedAct): number => {
      const house = home([lodger(2, act)]);
      const air = Array.from({ length: 1200 }, (_, i) => house.pose(0, i / 20).breath);
      return air.filter((a, i) => a > (air[i - 1] ?? a) && a >= (air[i + 1] ?? a + 1)).length;
    };
    const [asleep, ill] = [breaths(ABED), breaths({ kind: 'ill', bed: COT, sickness: 0.9 })];
    expect(asleep).toBeGreaterThanOrEqual(11);
    expect(asleep).toBeLessThanOrEqual(15);
    expect(ill).toBeGreaterThan(1.9 * asleep);
  });

  it('turns over now and then, and lies still in between', () => {
    const house = home([lodger(2, ABED)]);
    const turned = Array.from({ length: 900 }, (_, i) => house.pose(0, i).pelvisTurn[1]);
    const ways = turned.map((yaw) => (Math.abs(yaw) < 0.4 ? 0 : Math.sign(yaw)));
    const turns = ways.filter((way, i) => i > 0 && way !== ways[i - 1]).length;
    expect(turns).toBeGreaterThanOrEqual(3);
    expect(turns).toBeLessThanOrEqual(16);
  });
});

describe('somebody beside a bed', { timeout: SLOW_MILLISECONDS }, () => {
  it('lays the hand on the arm and on the forehead, and not beside them', () => {
    const house = sickbed();
    const touches = { arm: 0, brow: 0 };
    for (let time = 0; time < 400; time += 1) {
      const [ill, one] = [house.pose(0, time), house.pose(1, time)];
      const [bed, body] = [skeletonOf(rigOf(sitterOf(2).life), ill), skeletonOf(MAN, one)];
      const palm = (side: Side): V3 => inRoom(BESIDE, outOf(body[`hand${side}`], [0, -0.08, 0]));
      const near = (place: V3): number =>
        Math.min(...SIDES.map((side) => length(sub(palm(side), place))));
      const vigil = vigilAt(house.company.present[1]!.temper, seedOf(9, 7), time);
      const ward = wardOf(sitterOf(2).life, bed, 'R');
      if (vigil.arm > 0.99) {
        touches.arm += 1;
        expect(near(ward.arm)).toBeLessThan(0.075);
      }
      if (vigil.brow > 0.99) {
        touches.brow += 1;
        expect(near(ward.brow)).toBeLessThan(0.085);
      }
    }
    expect(touches.arm).toBeGreaterThan(10);
    expect(touches.brow).toBeGreaterThan(5);
  });
});

describe('two who do not speak to each other', () => {
  it('say nothing, though they talk with a third one', () => {
    const house = silentPair();
    for (let time = 0; time < 300; time += 1.5)
      expect(turnAt(house.company, time).speaker).toBe(-1);
    const third = home([...PAIR, lodger(4, undefined, { at: [0, 0, -1] })]);
    const said = Array.from({ length: 400 }, (_, i) => turnAt(third.company, i * 1.5));
    expect(said.some(({ speaker }) => speaker >= 0)).toBe(true);
    for (const { speaker, listener } of said)
      expect(speaker < 0 || speaker === 2 || listener === 2).toBe(true);
  });

  it('look at each other by turns, and only brush each other in passing', () => {
    const sees = Array.from({ length: 3000 }, (_, i) => looksUp(5, i, i % 2 ? 1 : 0));
    for (const who of [-1, 0, 1] as const) expect(sees).toContain(who);
    const house = silentPair();
    const looks = [0, 0, 0];
    for (let time = 0; time < 300; time += 0.25) {
      const one = eyesOn(house, 0, time);
      const other = eyesOn(house, 1, time);
      looks[0]! += one ? 1 : 0;
      looks[1]! += other ? 1 : 0;
      looks[2]! += one && other ? 1 : 0;
    }
    expect(looks[0]).toBeGreaterThan(40);
    expect(looks[1]).toBeGreaterThan(40);
    // Eight tenths of a second in five minutes, out of a quarter of the time each.
    expect(looks[2]).toBeLessThan(0.1 * looks[0]!);
  });
});

describe('a child on the floor', () => {
  it('sits on it with everything it has, and not below it', () => {
    const house = home([lodger(18, { kind: 'playing' })]);
    const person = new LivingPerson(surfaces, 18);
    const numbers = new Float32Array(BONE_COUNT * BONE_NUMBERS);
    let [lowest, what] = [1, ''];
    for (let time = 0; time < 40; time += 2.3) {
      house.at(time, numbers);
      person.follow(numbers);
      for (const { name } of person.root.children.filter((c) => (c as SkinnedMesh).isSkinnedMesh))
        for (const [p, bone] of cornersOf(person, name))
          if (p.y < lowest) [lowest, what] = [p.y, `${name} ${BONES[bone]!} at ${time}`];
    }
    expect(lowest, what).toBeGreaterThan(-0.02);
    expect(lowest).toBeLessThan(0.02);
  });
});
