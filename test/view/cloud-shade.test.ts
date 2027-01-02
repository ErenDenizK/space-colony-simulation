import { Vector2, Vector3, Vector4, type IUniform } from 'three';
import { describe, expect, it } from 'vitest';
import { CloudShade } from '../../src/view/cloud-shade.ts';

/** Meters by which the oldest strip of the map is behind the clouds, at worst over 60 pictures. */
function worstLag(metersEach: number, frontEach = 0): { lag: number; strips: number } {
  const shade = new CloudShade();
  const weather = new Vector4(1, 0, 0, 0);
  let gone = 0;
  const shared: Record<string, IUniform> = {
    uCloud: { value: new Vector4(0.5, 0, 0, 0) },
    uCloudMap: { value: null },
    uFair: { value: new Vector2(1, 1) },
    uGaps: { value: new Vector3(1, 1000, 0.5) },
    // A front whose reach is half of the radius of its planet.
    uVeil: { value: new Vector4(0, 0, 2, 1) },
    uShadeLeft: { value: weather },
    uShower: { value: new Vector4(0, 0, frontEach > 0 ? 1 : 0, 1) },
    uRadius: { value: 40_000 },
  };
  const { height } = shade.target;
  const drawnAt = Array.from({ length: 8 }, () => 0);
  let front = 0;
  let strips = 0;
  let lag = 0;
  for (let picture = 0; picture < 60; picture += 1) {
    gone += metersEach;
    weather.z = gone / 40_000;
    front += frontEach;
    (shared.uShower!.value as Vector4).x = front / 20_000;
    shade.update(shared, ({ scissor }) => {
      const first = Math.round((scissor.y / height) * 8);
      const count = Math.round((scissor.w / height) * 8);
      if (picture > 0) strips += count;
      drawnAt.fill(front + gone, first, first + count);
    });
    lag = Math.max(lag, ...drawnAt.map((x) => Math.abs(x - (front + gone))));
  }
  return { lag, strips: strips / 59 };
}

describe('the shade of the clouds', () => {
  it('draws one strip in each of 60 pictures a second', () => {
    expect(worstLag(0.9)).toEqual({ lag: expect.closeTo(6.3, 3) as number, strips: 1 });
  });

  it('keeps up with the wind where few pictures are drawn', () => {
    // The small window draws 12 pictures in a second, and this wind carries clouds by 54 m.
    expect(worstLag(4.5).lag).toBeLessThan(10);
  });

  it('keeps up with a band of rain', () => {
    expect(worstLag(0, 4.5).lag).toBeLessThan(10);
  });
});
