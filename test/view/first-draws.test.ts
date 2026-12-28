import { describe, expect, it } from 'vitest';
import {
  BufferGeometry,
  Group,
  InstancedMesh,
  InterleavedBufferAttribute,
  RawShaderMaterial,
  WebGLRenderTarget,
  type BufferAttribute,
  type WebGLRenderer,
} from 'three';
import { FirstDraws, tinyCopies, tinyLike, type Use } from '../../src/view/first-draws.ts';
import { NearGround } from '../../src/view/near-ground.ts';

/** What a graphics card has to know about the corners of something. */
function layoutOf(geometry: BufferGeometry): Record<string, unknown> {
  return Object.fromEntries(
    Object.entries(geometry.attributes).map(([name, one]) => {
      const { itemSize, normalized } = one;
      const { array } = one as BufferAttribute;
      const rows = one instanceof InterleavedBufferAttribute ? [one.data.stride, one.offset] : [];
      return [name, [array.constructor.name, itemSize, normalized, one.constructor.name, ...rows]];
    }),
  );
}

describe('the first draw with each program', () => {
  it('lays corners out as the ground does, with room for one triangle', () => {
    const { geometry } = new NearGround(40, 2).mesh;
    const tiny = tinyLike(geometry);
    expect(layoutOf(tiny)).toEqual(layoutOf(geometry));
    expect(tiny.getAttribute('position').count).toBe(3);
    expect(tiny.index?.array).toEqual(new Uint32Array(3));
  });

  it('knows things that stay in place and things that move', () => {
    const [still, moving] = tinyCopies().map((one) => Object.keys(layoutOf(one)));
    expect(still).toEqual(['position', 'normal', 'paint', 'trait', 'state']);
    expect(moving).toEqual(expect.arrayContaining([...still!, 'joint', 'pose', 'other']));
  });

  const drawn: { material: unknown; many: boolean }[] = [];
  const renderer = {
    setRenderTarget: () => {},
    render: (scene: Group) => {
      const [thing] = scene.children as InstancedMesh[];
      drawn.push({ material: thing!.material, many: thing instanceof InstancedMesh });
    },
  } as unknown as WebGLRenderer;

  it('draws a few at a time, waits for the card, and never draws the same twice', () => {
    drawn.length = 0;
    const [first, second, late, twin] = [1, 2, 3, 1].map((program) =>
      Object.assign(new RawShaderMaterial(), { program }),
    );
    let isLateReady = false;
    const draws = new FirstDraws(
      renderer,
      (one) => one !== late || isLateReady,
      (one) => (one as unknown as { program: number }).program,
    );
    const into = new WebGLRenderTarget(8, 8);
    const [corners] = tinyCopies();
    const uses = [late, first, twin, second].map((material): Use => ({
      material: material!,
      corners: corners!,
      way: 'many',
      into,
    }));
    draws.expect(uses);
    expect(draws.draw(1)).toBe(1);
    expect(draws.draw(5)).toBe(1);
    expect(drawn.map(({ material }) => material)).toEqual([first, second]);
    expect(draws.isCold).toBe(true);
    isLateReady = true;
    expect(draws.draw(5)).toBe(1);
    expect(draws.isCold).toBe(false);
    // Another world with the same programs costs nothing, until the card has lost them.
    draws.expect(uses);
    expect(draws.draw(5)).toBe(0);
    draws.forget();
    draws.expect(uses);
    expect(draws.draw(5)).toBe(3);
  });
});
