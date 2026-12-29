import { Color, type Mesh, MeshStandardMaterial, Ray, Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import type { ObjectDefinition } from '../src/contract';
import { createRandom } from '../src/kit/random';
import { SurfaceKit } from '../src/kit/surfaces';
import { definition as batteryBank } from '../src/objects/battery-bank/index';
import { definition as homeShip } from '../src/objects/home-ship/index';
import { definition as waterPlant } from '../src/objects/water-plant/index';

/** Every so many triangles of cloth one is asked. A prime number, so that all rows get a turn. */
const STEP = 17;

type Corners = readonly [Vector3, Vector3, Vector3];

async function trianglesOf(definition: ObjectDefinition, groups: string[]): Promise<Corners[]> {
  const world = { worldDust: { value: new Color() }, worldDustiness: { value: 1 } };
  const values = Object.entries(definition.parameters ?? {}).map(
    ([name, { initial }]) => [name, initial] as const,
  );
  const { root } = await definition.build(
    {
      surfaces: new SurfaceKit(world, new MeshStandardMaterial()),
      random: createRandom(1),
      nightness: 1,
      footing: 'soil',
    },
    Object.fromEntries(values),
  );
  return groups.flatMap((group) => {
    const { geometry } = root.children.find(({ name }) => name === group) as Mesh;
    const { index, attributes } = geometry;
    const at = (i: number): Vector3 =>
      new Vector3().fromBufferAttribute(attributes.position!, index!.getX(i));
    return Array.from({ length: index!.count / 3 }, (_, i): Corners => [
      at(i * 3),
      at(i * 3 + 1),
      at(i * 3 + 2),
    ]);
  });
}

/**
 * The picture works out how much of the sky each corner sees, on the side its normal points to. A
 * sheet that is built inside out therefore turns black wherever the star does not reach it.
 */
describe.each([batteryBank, homeShip, waterPlant])('the cloth of $id', (definition) => {
  it('turns its right side to the sky', { timeout: 240_000 }, async () => {
    const cloth = await trianglesOf(definition, ['canvas']);
    const all = [...cloth, ...(await trianglesOf(definition, ['hard']))];
    const [met, middle, normal, aside] = [
      new Vector3(),
      new Vector3(),
      new Vector3(),
      new Vector3(),
    ];
    /** Share of the directions on one side of a triangle in which something is in the way. */
    const covered = (own: Corners, side: number): number => {
      aside.copy(own[1]).sub(own[0]).normalize();
      const hidden = Array.from({ length: 7 }, (_, i) => {
        const way = normal.clone().multiplyScalar(side);
        if (i > 0) way.addScaledVector(aside.clone().applyAxisAngle(normal, i), 0.8).normalize();
        // Close to the ground, the ground is in the way.
        if (way.y < 0 && middle.y <= 2) return true;
        const ray = new Ray(middle.clone().addScaledVector(way, 0.002), way);
        return all.some(
          (other) =>
            !own.every((corner, k) => corner.equals(other[k]!)) &&
            ray.intersectTriangle(...other, false, met),
        );
      });
      return hidden.filter(Boolean).length / hidden.length;
    };
    let [right, wrong] = [0, 0];
    for (let i = 0; i < cloth.length; i += STEP) {
      const own = cloth[i]!;
      const [a, b, c] = own;
      normal.copy(b).sub(a).cross(c.clone().sub(a));
      const area = normal.length() / 2;
      if (area < 1e-6) continue;
      normal.normalize();
      middle.copy(a).add(b).add(c).divideScalar(3);
      const more = covered(own, 1) - covered(own, -1);
      // What is as free on both sides, such as an awning, tells by its slope.
      const isRight = Math.abs(more) < 0.3 ? normal.y > -0.6 : more < 0;
      if (isRight) right += area;
      else wrong += area;
    }
    // Hems that hide each other keep it from being nothing. Inside out, it was 0.30, 0.25, and 0.14.
    expect(wrong / (right + wrong)).toBeLessThan(0.1);
  });
});
