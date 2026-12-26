import { BoxGeometry, Color, Group, Mesh, MeshStandardMaterial, Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import type { ColonyObject } from '../src/contract';
import { type Making, makingOf, rises, shareAt } from '../src/kit/making';
import { inLifts, liftsOf, passes } from '../src/kit/making-lifts';
import { beam, Site, type Stay } from '../src/kit/making-site';
import type { MakingPlan } from '../src/kit/making-ways';
import { SurfaceKit } from '../src/kit/surfaces';

const world = { worldDust: { value: new Color(0.5, 0.3, 0.2) }, worldDustiness: { value: 1 } };
const surfaces = new SurfaceKit(world, new MeshStandardMaterial());
const paint = new Color(1, 1, 1);

function box(name: string, size: [number, number, number], at: [number, number, number]): Mesh {
  const geometry = new BoxGeometry(...size, 1, 8, 1).translate(...at);
  const mesh = new Mesh(geometry, new MeshStandardMaterial());
  mesh.name = name;
  return mesh;
}

function make(meshes: Mesh[], making: MakingPlan): Making {
  const root = new Group();
  root.add(...meshes);
  const object = { root, radius: 5, height: 4, making } as unknown as ColonyObject;
  return makingOf(object);
}

/** Height of each corner at a share of the work. */
function heights(mesh: Mesh, work: number): number[] {
  const { position, makingTime, makingFrom } = mesh.geometry.attributes;
  return Array.from({ length: position!.count }, (_, i) => {
    const times = [makingTime!.getX(i), makingTime!.getY(i), makingTime!.getZ(i)] as const;
    return position!.getY(i) + makingFrom!.getY(i) * (1 - shareAt([...times], work));
  });
}

describe('a wall in lifts', () => {
  const lifts = liftsOf(3, [0.1, 0.5], [0.5, 0.5], 0.06);

  it('climbs, rests for as long as the lift dries, and climbs on', () => {
    expect(lifts[0]!.window[0]).toBeCloseTo(0.1);
    expect(lifts[1]!.window[1]).toBeCloseTo(0.5);
    expect(lifts[1]!.window[0] - lifts[0]!.window[1]).toBeCloseTo(0.06);
    expect(passes(lifts, 0)).toBeCloseTo(0.1);
    expect(passes(lifts, 1.5)).toBeCloseTo(lifts[0]!.window[1]);
    expect(passes(lifts, 9)).toBeCloseTo(0.5);
  });

  it('has nothing above the front, and all below it in its place', () => {
    const wall = box('wall', [4, 3, 0.4], [0, 1.5, 0]);
    make([wall], { steps: [inLifts({ mesh: 'wall' }, lifts, { travel: 0.04 })] });
    const [, dries] = lifts[0]!.window;
    const resting = heights(wall, dries + 0.01);
    const final = heights(wall, 1);
    final.forEach((y, i) => {
      if (y <= 1.5) expect(resting[i]).toBeCloseTo(y);
      else expect(resting[i]).toBeLessThan(1.5);
    });
    expect(Math.max(...heights(wall, 0))).toBeLessThan(0);
  });
});

describe('work that no step names', () => {
  it('waits for the share that the plan gives', () => {
    const wall = box('wall', [4, 3, 0.4], [0, 1.5, 0]);
    const rest = box('hard', [0.5, 0.5, 0.5], [0, 0.25, 3]);
    make([wall, rest], { steps: [rises({ mesh: 'wall' }, [0, 0.5])], restFrom: 0.6 });
    const comes = Array.from(rest.geometry.getAttribute('makingTime').array).filter(
      (_, i) => i % 3 === 0,
    );
    expect(Math.min(...comes)).toBeGreaterThanOrEqual(0.6 - 1e-6);
  });
});

describe('a site', () => {
  const stay: Stay = { comes: 0.1, done: 0.2, goes: 0.5 };
  const post = (x: number) => beam(new Vector3(x, 0, 0), new Vector3(x, 2, 0), 0.1);

  it('keeps a time for each of its pieces, and is gone at the end', () => {
    const later: Stay = { comes: 0.3, done: 0.4, goes: 0.7 };
    const { temporary, steps } = new Site()
      .add('form', post(0), paint, stay, new Vector3(0, -0.2, 0))
      .add('form', post(2), paint, later, new Vector3(2, -0.2, 0))
      .finish(surfaces);
    const wall = box('wall', [4, 3, 0.4], [0, 1.5, 3]);
    make([wall], { steps: [rises({ mesh: 'wall' }, [0, 0.5]), ...steps], temporary });
    const [form] = temporary as [Mesh];
    const topOf = (work: number): number => Math.max(...heights(form, work));
    expect([topOf(0), topOf(1)].every((y) => y < 0)).toBe(true);
    const x = form.geometry.getAttribute('position');
    const tops = (work: number, side: number): number =>
      Math.max(...heights(form, work).filter((_, i) => x.getX(i) > 1 === side > 0));
    expect(tops(0.25, -1)).toBeGreaterThan(1.9);
    expect(tops(0.25, 1)).toBeLessThan(0);
    expect(tops(0.65, -1)).toBeLessThan(0);
    expect(tops(0.65, 1)).toBeGreaterThan(1.9);
  });

  it('refuses two pieces in one place, and more than a page can spend', () => {
    const site = new Site().add('form', post(0), paint, stay, new Vector3(0, -0.2, 0));
    const other: Stay = { ...stay, goes: 0.8 };
    expect(() => site.add('form', post(0), paint, other, new Vector3(0, -0.2, 0))).toThrow(
      'share the corner',
    );
    const big = new Site();
    for (let i = 0; i < 230; i += 1) big.add('form', post(i), paint, stay, new Vector3(i, -0.2, 0));
    expect(() => big.finish(surfaces)).toThrow('too many');
  });
});
