import { Color, Matrix4, Mesh, MeshStandardMaterial, SkinnedMesh, Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { BODIES } from '../../buildings/resident/body';
import { RESIDENTS } from '../../src/view/objects/people';
import { BONE_NUMBERS, BONES, bonesFrom } from '../src/body/bones';
import { BONE_COUNT, dangles, heelOf, type Side } from '../src/body/life/figure';
import { Household } from '../src/body/life/life';
import { outOf } from '../src/body/life/math';
import { lot } from '../src/body/skeleton';
import { FIVE, GROWN, growthAt, outlineFor, outlineOf, STATURES, TEN } from '../src/body/stature';
import type { BodySelf, BodyWorld } from '../src/body/traits';
import { journeyOf, treadOf } from '../src/body/walk';
import { createRandom } from '../src/kit/random';
import { SurfaceKit } from '../src/kit/surfaces';
import { FIGURE_COUNT, sitterOf } from '../src/objects/living/figures';
import { sculptLiving } from '../src/objects/living/sculpt';
import { selfOf, worldOf } from '../src/objects/living/set';
import { definition, type Figure } from '../src/objects/person/index';

const SLOW_MILLISECONDS = 120_000;
const SIDES = ['L', 'R'] as const;

const surfaces = new SurfaceKit(
  { worldDust: { value: new Color(0.5, 0.3, 0.2) }, worldDustiness: { value: 1 } },
  new MeshStandardMaterial(),
);
// On a deck boots do not sink in, and this seed has hair, which a bald head would have saved.
const sculpt = (build: number, pose = 0): Figure =>
  definition.build(
    { surfaces, random: createRandom(6), nightness: 0, footing: 'deck' },
    { pose, build },
  );
const FIGURES = STATURES.map(({ version }) => sculpt(version));

function trianglesIn(figure: Figure): number {
  let corners = 0;
  figure.root.traverse((child) => {
    if (child instanceof Mesh) corners += child.geometry.index!.count;
  });
  return corners / 3;
}

const child = (key: number, ageYears = 5, change: Partial<BodySelf> = {}): BodySelf =>
  selfOf({ key, ageYears, bornHere: true, yearsHere: ageYears, suitKilograms: 9, ...change });
const outside = (gravity: number): BodyWorld => ({ ...worldOf(gravity), footing: 'soil' });

describe('the build of a child outside', () => {
  it('stands in the list where its version says, and grown people come first', () => {
    expect(STATURES.map(({ version }) => version)).toEqual([0, 1, 2]);
    expect(STATURES).toEqual([GROWN, FIVE, TEN]);
  });

  it('has a large head on short limbs, and not the shape of a small adult', () => {
    for (const { helmet, joints } of [FIVE, TEN]) expect(helmet / joints).toBeGreaterThan(1.2);
    expect(FIVE.helmet / FIVE.joints).toBeGreaterThan(1.5);
    expect(FIVE.hands / FIVE.joints).toBeGreaterThan(1.2);
  });

  it('grows without a jump, and by the sizes of the growth charts', () => {
    expect(1.75 * growthAt(5)).toBeGreaterThan(1.06);
    expect(1.75 * growthAt(5)).toBeLessThan(1.2);
    for (let height = 0.45; height < 1.1; height += 0.005) {
      const { stature, size } = outlineFor(height);
      expect(size * stature.meters).toBeCloseTo(height * 1.75, 6);
      // A copy that is far larger or smaller than its figure would have the head of another age.
      if (height > growthAt(3)) expect(Math.abs(size - 1)).toBeLessThan(0.25);
    }
  });

  it('becomes a little longer and thinner under little weight, and not under more than on Earth', () => {
    const at = (gravity: number, bornHere = true) => outlineOf(child(4, 6, { bornHere }), gravity);
    expect(at(3.7).size / at(9.81).size).toBeGreaterThan(1.01);
    expect(at(1.6).size / at(9.81).size).toBeLessThan(1.04);
    expect(at(1.6).girth).toBeLessThan(at(9.81).girth);
    expect(at(18).size).toBe(at(9.81).size);
    expect(at(3.7, false).size).toBe(at(9.81).size);
  });
});

describe('the figures outside', { timeout: SLOW_MILLISECONDS }, () => {
  it('keep the parts and the bones of the grown one, and weigh no more', () => {
    const partsOf = ({ root }: Figure): string[] => {
      const names: string[] = [];
      root.traverse((part) => {
        if (part instanceof Mesh) names.push(part.name);
      });
      return names;
    };
    const [grown] = FIGURES;
    console.log('triangles', FIGURES.map(trianglesIn));
    for (const figure of FIGURES) {
      expect(partsOf(figure)).toEqual(partsOf(grown!));
      // The fold of cloth at a cuff is cut anew, so a few triangles more or less mean nothing.
      expect(trianglesIn(figure)).toBeLessThan(1.002 * trianglesIn(grown!));
    }
  });

  it('are as tall as they say, with nothing below the ground', () => {
    FIGURES.forEach((figure, i) => {
      let [low, high] = [Infinity, -Infinity];
      const p = new Vector3();
      figure.root.updateMatrixWorld(true);
      figure.root.traverse((part) => {
        if (!(part instanceof SkinnedMesh)) return;
        part.skeleton.update();
        for (let k = 0; k < part.geometry.getAttribute('position').count; k += 1) {
          const { y } = part.getVertexPosition(k, p).applyMatrix4(part.matrixWorld);
          [low, high] = [Math.min(low, y), Math.max(high, y)];
        }
      });
      console.log(`figure ${i}: from ${low.toFixed(3)} to ${high.toFixed(3)} m`);
      expect(low).toBeGreaterThan(-0.02);
      expect(Math.abs(high - low - STATURES[i]!.meters)).toBeLessThan(0.07);
    });
  });

  it('get the same bones from three.js and from the function that a page calls', () => {
    for (const { version } of STATURES) {
      // In mid step. Somebody who stands was sculpted with a chest that breathes in a little.
      const figure = sculpt(version, 1);
      const write = bonesFrom(figure.sculptedIn, STATURES[version]!);
      const out = new Float32Array(BONE_COUNT * BONE_NUMBERS + BONES.length * BONE_NUMBERS);
      let skeleton: SkinnedMesh['skeleton'] | undefined;
      figure.root.traverse((part) => {
        if (part instanceof SkinnedMesh) skeleton = part.skeleton;
      });
      let worst = 0;
      for (let n = 0; n < 20; n += 1) {
        const journey = journeyOf(child(n, 5 + (n % 9)), outside(2 + n * 0.8), 9);
        const { pose } = journey.at(lot(n, 5) * journey.seconds);
        figure.show(pose);
        figure.root.updateMatrixWorld(true);
        skeleton!.update();
        write(pose, out, 0, 1);
        BONES.forEach((_, bone) => {
          const { elements } = new Matrix4().fromArray(skeleton!.boneMatrices!, bone * 16);
          for (let k = 0; k < 12; k += 1) {
            const theirs = elements[(k % 4) * 4 + Math.floor(k / 4)]!;
            worst = Math.max(worst, Math.abs(out[bone * 12 + k]! - theirs));
          }
        });
      }
      expect(worst, `figure ${version}`).toBeLessThan(2e-6);
    }
  });
});

describe('the walk of a child', () => {
  const meanOf = (ageYears: number, gravity: number) => {
    const count = 20;
    const sum = { cadence: 0, step: 0 };
    for (let key = 0; key < count; key += 1) {
      const tread = treadOf(child(key, ageYears, { morale: 0.7 }), outside(gravity));
      sum.cadence += 120 / tread.seconds / count;
      sum.step += tread.meters / 2 / count;
    }
    return sum;
  };

  it('has quicker and shorter steps than the walk of a grown person, on every world', () => {
    for (const gravity of [1.6, 3.7, 9.81, 18.2]) {
      const [five, ten, grown] = [5, 10, 34].map((age) => meanOf(age, gravity));
      console.log(gravity, five, ten, grown);
      expect(five!.cadence).toBeGreaterThan(1.2 * grown!.cadence);
      expect(five!.step).toBeLessThan(0.8 * grown!.step);
      expect(ten!.cadence).toBeGreaterThan(grown!.cadence);
      expect(ten!.cadence).toBeLessThan(five!.cadence);
    }
  });
});

/** Height of a build in soles without shoes, up to the crown, and that in heads. */
function headsOf(build: keyof typeof BODIES): { meters: number; heads: number } {
  const body = BODIES[build];
  // The head is sculpted from the chin at 0.06 m to the crown at 0.274 m, over a neck at 0.05 m.
  const head = (0.274 - 0.066) * body.head;
  const neck = body.ankle + body.shin + body.thigh + body.waistUp + body.neckUp;
  const meters = neck + (0.274 - 0.05) * body.head;
  return { meters, heads: meters / head };
}

describe('a small child at home', { timeout: SLOW_MILLISECONDS }, () => {
  const SEATED = RESIDENTS.findIndex(({ build, seated }) => build === 'small child' && seated);

  it('is as tall as a child of five, and fewer heads high than anybody else', () => {
    const { meters, heads } = headsOf('small child');
    console.log('small child', meters, heads, 'child', headsOf('child'), 'woman', headsOf('woman'));
    expect(meters).toBeGreaterThan(1.03);
    expect(meters).toBeLessThan(1.14);
    expect(heads).toBeLessThan(headsOf('child').heads - 0.4);
    expect(headsOf('child').heads).toBeLessThan(headsOf('woman').heads);
  });

  it('comes last in the list of figures, for the page counts on the order', () => {
    expect(SEATED).toBe(20);
    expect(FIGURE_COUNT).toBe(RESIDENTS.length);
  });

  it('weighs no more than a grown figure that does the same', () => {
    const count = (version: number): number =>
      [...sculptLiving(version).values()].reduce(
        (sum, one) => sum + (one.index?.count ?? one.getAttribute('position').count) / 3,
        0,
      );
    const grown = RESIDENTS.findIndex(({ build, pose }) => build === 'woman' && pose === 'book');
    const [small, large] = [count(SEATED), count(grown)];
    console.log('triangles at home', small, large);
    expect(small).toBeLessThanOrEqual(large);
  });

  it('sits with feet that swing over the floor, slower where they weigh less', () => {
    const { life } = sitterOf(SEATED);
    expect(dangles(life)).toBe(true);
    for (let i = 0; i < FIGURE_COUNT; i += 1)
      if (i !== SEATED) expect(dangles(sitterOf(i).life), `figure ${i}`).toBe(false);
    const out = new Float32Array(BONE_COUNT * BONE_NUMBERS);
    const turnsAt = (gravity: number): number => {
      const household = new Household(
        { seed: 3, world: worldOf(gravity), celsius: 21, eye: [0, 1.5, 4] },
        [{ figure: life, self: child(4), at: [0, 0, 0], heading: 0, scale: 1 }],
      );
      let [turns, before, last] = [0, 0, 0];
      for (let time = 0; time < 120; time += 1 / 30) {
        const bones = household.bones(0, time, out);
        for (const side of SIDES as readonly Side[]) {
          const foot = bones[`foot${side}`];
          expect(outOf(foot, heelOf(life.sizes))[1]).toBeGreaterThan(0.04);
        }
        const now = bones.footL.p[2];
        const change = Math.sign(now - last);
        if (change !== before) turns += 1;
        [before, last] = [change, now];
      }
      return turns;
    };
    const [moon, earth, heavy] = [1.6, 9.81, 18.2].map(turnsAt);
    console.log('turns of a foot in two minutes', moon, earth, heavy);
    expect(earth).toBeGreaterThan(1.8 * moon!);
    expect(heavy).toBeGreaterThan(1.15 * earth!);
  });
});
