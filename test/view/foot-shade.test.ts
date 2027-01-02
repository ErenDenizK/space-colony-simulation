import { DoubleSide } from 'three';
import { describe, expect, it } from 'vitest';
import { FootShade, footShadeMaterial, type Sole } from '../../src/view/foot-shade.ts';

const SOMEBODY = { x: 3, y: 1, z: -2, heading: 0.4, scale: 1, slope: [0.1, -0.2] as const };
const sole = (lift: number): Sole => ({
  ...{ x: 3.1, ground: 1, z: -2, heading: 0.4, lift, size: 1, body: { x: 3, z: -2 } },
});
const laid = (shade: FootShade, row: number, name: string): number[] => {
  const values = shade.mesh.geometry.getAttribute(name);
  return [0, 1, 2, 3].map((k) => values.getComponent(row, k));
};

describe('shade at the feet', () => {
  it('can be seen from above, whichever way its corners go around', () => {
    expect(footShadeMaterial({}).side).toBe(DoubleSide);
  });

  it('is not there as long as nobody is', () => {
    const shade = new FootShade(footShadeMaterial({}));
    shade.lay([], []);
    expect(shade.mesh.visible).toBe(false);
    shade.lay([SOMEBODY], []);
    expect(shade.mesh.visible).toBe(true);
    shade.lay([], []);
    expect(shade.mesh.visible).toBe(false);
  });

  it('is darkest below a sole on the ground, and goes evenly as that sole rises', () => {
    const shade = new FootShade(footShadeMaterial({}));
    let before = Infinity;
    for (let lift = 0; lift < 0.15; lift += 0.01) {
      shade.lay([SOMEBODY], [sole(lift)]);
      const dark = laid(shade, 1, 'spot')[3]!;
      expect(dark).toBeLessThan(before);
      if (lift > 0) expect(before - dark).toBeLessThan(0.1);
      before = dark;
    }
    shade.lay([SOMEBODY], [sole(0.3)]);
    expect(shade.mesh.geometry.instanceCount).toBe(1);
  });

  it('lies on the slope on which the body stands, and rides with it', () => {
    const shade = new FootShade(footShadeMaterial({}));
    shade.lay([SOMEBODY], [sole(0)]);
    for (const row of [0, 1]) {
      const [alongX, alongZ, x, z] = laid(shade, row, 'lies');
      expect([alongX, alongZ]).toEqual([0.1, -0.2].map(Math.fround));
      expect([x, z]).toEqual([3, -2]);
    }
  });

  it('has room for more people than are ever outside', () => {
    const shade = new FootShade(footShadeMaterial({}));
    const crowd = Array.from({ length: 50 }, (_, i) => ({ ...SOMEBODY, x: i }));
    const soles = Array.from({ length: 48 }, () => sole(0));
    shade.lay(crowd, soles);
    expect(shade.mesh.geometry.instanceCount).toBe(98);
    shade.lay([...crowd, ...crowd, ...crowd, ...crowd], soles);
    expect(shade.mesh.geometry.instanceCount).toBeLessThanOrEqual(192);
  });
});
