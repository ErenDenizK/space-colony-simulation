import { type Color, Line3, Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { createRandom } from '../src/kit/random';
import { PartBin } from '../src/kit/shapes';
import { type Blade, Foliage } from '../src/objects/greenhouse/foliage';
import { growHedge } from '../src/objects/greenhouse/hedge';

const BED = 0.4;
/** Nobody sees a gap of half a millimeter. */
const NEAR_METERS = 0.0005;
/** Stems and pods are thicker than this, and the stalks of leaves are thinner. */
const THICK_METERS = 0.0055;

interface Tube {
  path: readonly Vector3[];
  radius: number;
}

/** Remembers what hangs where. */
class Recorder extends Foliage {
  readonly tubes: Tube[] = [];
  readonly stalks: Tube[] = [];
  readonly blades: Vector3[] = [];
  readonly sprays: Vector3[] = [];

  override stalk(path: readonly Vector3[], radius: number, paint: (share: number) => Color): void {
    (radius < THICK_METERS ? this.stalks : this.tubes).push({ path, radius });
    super.stalk(path, radius, paint);
  }

  override cane(
    path: readonly Vector3[],
    radius: number,
    paint: (share: number) => Color,
    tip?: number,
  ): void {
    this.tubes.push({ path, radius });
    super.cane(path, radius, paint, tip);
  }

  override blade(blade: Blade): void {
    this.blades.push(blade.root);
    super.blade(blade);
  }

  override spray(leaflets: readonly [Blade, Blade, Blade], from: Vector3 | null): void {
    // The thicket comes before all stems. Its leaves hang on the thicket itself.
    if (this.tubes.length > 0) this.sprays.push(leaflets[0].root);
    super.spray(leaflets, from);
  }
}

function distanceTo({ path }: Tube, point: Vector3): number {
  const nearest = new Vector3();
  return Math.min(
    ...path.slice(1).map((end, i) => {
      new Line3(path[i], end).closestPointToPoint(point, true, nearest);
      return nearest.distanceTo(point);
    }),
  );
}
const isOn = (tubes: readonly Tube[], point: Vector3): boolean =>
  tubes.some((tube) => distanceTo(tube, point) < NEAR_METERS);

function grown(growth: number, seed: number): Recorder {
  const foliage = new Recorder();
  growHedge(
    new PartBin(),
    { foliage, random: createRandom(seed), growth },
    {
      from: 5,
      to: -5,
      bed: BED,
      wires: [
        { z: -0.75, y: 2.2, foot: -0.9 },
        { z: -1.45, y: 2, foot: -1.4 },
      ],
      bays: 9,
    },
    () => 2.4,
  );
  return foliage;
}

describe.each([
  [1, 1],
  [1, 2],
  [0.4, 3],
])('climbers at growth %d, seed %d', (growth, seed) => {
  const { tubes, stalks, blades, sprays } = grown(growth, seed);
  const stems = tubes.filter(
    ({ path, radius }) => radius > THICK_METERS && Math.abs(path[0]!.y - BED) < NEAR_METERS,
  );
  const leaves = [...blades, ...sprays];

  it('have stems, stalks, and leaves', () => {
    expect(stems.length).toBeGreaterThan(20);
    expect(stalks.length).toBeGreaterThan(100);
    expect(leaves.length).toBeGreaterThan(stalks.length);
  });

  it('start every stalk on a stem', () => {
    expect(stalks.filter(({ path }) => !isOn(stems, path[0]!))).toEqual([]);
  });

  it('end every stalk at a leaf', () => {
    const isLeaf = (end: Vector3): boolean =>
      leaves.some((root) => root.distanceTo(end) < NEAR_METERS);
    expect(stalks.filter(({ path }) => !isLeaf(path[path.length - 1]!))).toEqual([]);
  });

  it('hang every leaf on a stalk', () => {
    expect(leaves.filter((root) => !isOn(stalks, root))).toEqual([]);
  });

  it('hang all pods and trusses on a stem', () => {
    // What starts neither in the bed nor at a wire, and is no part of the maize.
    const fruit = tubes.filter(({ radius }) => radius === 0.0085 || radius === 0.005);
    if (growth === 1) expect(fruit.length).toBeGreaterThan(10);
    expect(fruit.filter(({ path }) => !isOn(stems, path[0]!))).toEqual([]);
  });
});
