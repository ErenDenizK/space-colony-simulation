import { Matrix4, PerspectiveCamera, Texture, Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { Gathering, halton, shiftsFor } from '../../src/view/gathering.ts';
import { SCALES } from '../../src/view/pace.ts';

const camera = new PerspectiveCamera(60, 1, 0.1, 100);
const HERE = { toClip: new Matrix4().copy(camera.projectionMatrix), eye: new Vector3(0, 1, 0) };

describe('shifted samples', () => {
  it('fills the gaps between those before', () => {
    expect([1, 2, 3, 4].map((index) => halton(index, 2))).toEqual([0.5, 0.25, 0.75, 0.125]);
  });

  it.each(SCALES)('looks at every pixel of the canvas often enough at %f', (scale) => {
    expect(shiftsFor(scale) * scale * scale).toBeGreaterThanOrEqual(4);
  });

  it.each(SCALES)('leaves the picture where it is at %f', (scale) => {
    const gathering = new Gathering(true);
    const count = shiftsFor(scale);
    const sum = [0, 0];
    for (let i = 0; i < count; i += 1) {
      const { x, y } = gathering.shift(scale, false, HERE);
      expect(Math.max(Math.abs(x), Math.abs(y))).toBeLessThan(0.6);
      sum[0]! += x / count;
      sum[1]! += y / count;
    }
    expect(Math.hypot(...sum)).toBeLessThan(1e-9);
  });

  it('is finished only after a rest', () => {
    const gathering = new Gathering(true);
    for (let i = 0; i < 100; i += 1) gathering.shift(0.5, false, HERE);
    expect(gathering.isUnfinished).toBe(true);
    let pictures = 0;
    for (; gathering.isUnfinished && pictures < 100; pictures += 1)
      gathering.shift(0.5, true, HERE);
    expect(pictures).toBeLessThan(60);
    expect(pictures % shiftsFor(0.5)).toBe(0);
    gathering.shift(0.5, false, HERE);
    expect(gathering.isUnfinished).toBe(true);
  });
});

describe('pictures on the way', () => {
  const draw = (gathering: Gathering, sight: typeof HERE, rests = false) => {
    gathering.resize(8, 8);
    const { x, y } = gathering.shift(0.5, rests, sight);
    gathering.prepare(new Texture(), sight, 0.5);
    return { isAlone: gathering.eyeMoves, isShifted: x !== 0 || y !== 0 };
  };
  const turned = (angle: number) => ({
    ...HERE,
    toClip: HERE.toClip.clone().multiply(new Matrix4().makeRotationY(angle)),
  });

  it('stand for themselves while the eye turns or walks, and add up when it stays', () => {
    const gathering = new Gathering(true);
    expect(draw(gathering, HERE).isAlone).toBe(false);
    expect(draw(gathering, HERE)).toEqual({ isAlone: false, isShifted: true });
    expect(draw(gathering, turned(0.001))).toEqual({ isAlone: true, isShifted: false });
    const beside = { ...turned(0.001), eye: new Vector3(0.01, 1, 0) };
    expect(draw(gathering, beside)).toEqual({ isAlone: true, isShifted: false });
    expect(draw(gathering, beside)).toEqual({ isAlone: false, isShifted: true });
    expect(draw(gathering, beside, true).isAlone).toBe(false);
  });

  it('smooth their stairs where they have no samples of their own', () => {
    const gathering = new Gathering(false);
    draw(gathering, HERE);
    draw(gathering, turned(0.001));
    expect(gathering.uniforms.uAlone.value).toBe(2);
  });
});

describe('people who walk through small pictures', () => {
  const walker = (x: number, z: number, figure = 1) => ({ figure, x, y: 0, z, scale: 1 });
  const draw = (gathering: Gathering, people: ReturnType<typeof walker>[]) => {
    gathering.resize(8, 8);
    gathering.people = people;
    gathering.prepare(new Texture(), HERE, 0.5);
    const { uPeople, uPerson, uPersonFrom } = gathering.uniforms;
    return { count: uPeople.value, person: uPerson.value[0]!, from: uPersonFrom.value[0]! };
  };

  it('are looked up where they were', () => {
    const gathering = new Gathering(true);
    expect(draw(gathering, [walker(0, -10)]).from.x).toBe(0);
    const { person, from } = draw(gathering, [walker(0.2, -10)]);
    expect(person.x).toBeGreaterThan(0.5);
    expect(person.x + from.x).toBeCloseTo(0.5);
    expect(from.z).toBeCloseTo(10);
  });

  it('come from nowhere when they step out of a door', () => {
    const gathering = new Gathering(true);
    draw(gathering, [walker(-3, -10)]);
    expect(draw(gathering, [walker(3, -10)]).from.x).toBe(0);
    expect(draw(gathering, [walker(3.1, -10, 2)]).from.x).toBe(0);
  });

  it('do not count behind the eye or beside the picture, and the nearest come first', () => {
    const { count, from } = draw(new Gathering(true), [
      ...[walker(0, 10), walker(50, -10, 2)],
      ...[walker(0, -20, 3), walker(0, -5, 4)],
    ]);
    expect(count).toBe(2);
    expect(from.z).toBeCloseTo(5);
  });

  it('are never more than the pass has room for', () => {
    const crowd = Array.from({ length: 60 }, (_, i) => walker(0, -5 - i, i));
    expect(draw(new Gathering(true), crowd).count).toBe(24);
  });
});
