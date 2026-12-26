import { Color, type Mesh, MeshStandardMaterial, Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import type { ObjectDefinition } from '../src/contract';
import { atWork, type Making, makingOf, STAYS } from '../src/kit/making';
import { createRandom, hashText } from '../src/kit/random';
import { SurfaceKit } from '../src/kit/surfaces';
import { PLANNED, planFor } from '../src/making';

const modules = import.meta.glob<{ definition: ObjectDefinition }>([
  '../src/objects/{antenna,home-eaves}/index.ts',
  '../../buildings/*/index.ts',
]);
const SLOW_MILLISECONDS = 240_000;
/** What a phone can draw beside the building without a stutter. */
const MOST_TRIANGLES = 2500;

async function making(id: string, change: Record<string, number> = {}): Promise<Making> {
  const file = id.startsWith('buildings/')
    ? `../../${id}/index.ts`
    : `../src/objects/${id}/index.ts`;
  const { definition } = await modules[file]!();
  const initial = Object.entries(definition.parameters ?? {}).map(([key, p]) => [key, p.initial]);
  const world = { worldDust: { value: new Color(0.5, 0.3, 0.2) }, worldDustiness: { value: 1 } };
  const built = await definition.build(
    {
      surfaces: new SurfaceKit(world, new MeshStandardMaterial()),
      random: createRandom(hashText(definition.id) + 1),
      nightness: 0,
      footing: 'soil',
    },
    { ...(Object.fromEntries(initial) as Record<string, number>), ...change },
  );
  return makingOf(built, planFor(id, built));
}

interface Corner {
  place: [number, number, number];
  time: [number, number, number];
  from: [number, number, number];
}

function cornersOf(mesh: Mesh, root: Mesh['parent']): Corner[] {
  const read = (name: string) => mesh.geometry.getAttribute(name);
  const [position, time, from] = [read('position'), read('makingTime'), read('makingFrom')];
  const point = new Vector3();
  const three = (list: typeof time, i: number): [number, number, number] => [
    list.getX(i),
    list.getY(i),
    list.getZ(i),
  ];
  return Array.from({ length: position.count }, (_, i) => {
    point.fromBufferAttribute(position, i).applyMatrix4(mesh.matrixWorld);
    root?.worldToLocal(point);
    return { place: point.toArray(), time: three(time, i), from: three(from, i) };
  });
}

/** Area of all triangles that can be seen: above the ground and not collapsed. */
function areaSeen(mesh: Mesh, corners: readonly Corner[], work: number): number {
  const index = mesh.geometry.getIndex();
  const count = index?.count ?? corners.length;
  const at = (i: number): Vector3 => {
    const { place, time, from } = corners[index ? index.getX(i) : i]!;
    return new Vector3(...atWork(place, time, from, work));
  };
  let area = 0;
  for (let i = 0; i < count; i += 3) {
    const [a, b, c] = [at(i), at(i + 1), at(i + 2)];
    if (Math.max(a.y, b.y, c.y) < -0.02) continue;
    area += b.sub(a).cross(c.sub(a)).length() / 2;
  }
  return area;
}

const rootOf = (mesh: Mesh): Mesh['parent'] => {
  let root: Mesh['parent'] = mesh.parent;
  while (root?.parent) root = root.parent;
  return root;
};

const trianglesOf = ({ geometry }: Mesh): number =>
  (geometry.getIndex()?.count ?? geometry.getAttribute('position').count) / 3;

function check({ meshes, temporary }: Making, says: string): void {
  const passing = temporary.children as Mesh[];
  const triangles = passing.reduce((sum, mesh) => sum + trianglesOf(mesh), 0);
  expect(triangles, `triangles that go again in ${says}`).toBeLessThan(MOST_TRIANGLES);
  const times: number[][] = [];
  for (const mesh of [...meshes, ...passing]) {
    const corners = cornersOf(mesh, rootOf(mesh));
    const passes = passing.includes(mesh);
    // Reading one corner at a time through `expect` would take minutes.
    let wrong = 0;
    for (const { place, time, from } of corners) {
      const [comes, done, goes] = time;
      const isFinite = [...time, ...from].every(Number.isFinite);
      const ends = passes ? goes + done - comes <= 1.0001 : goes === STAYS && done <= 1;
      const last = atWork(place, time, from, 1);
      const isExact = passes || last.every((value, axis) => value === place[axis]);
      if (!isFinite || !ends || !isExact || comes < 0) wrong += 1;
      if (from.some((value) => Math.abs(value) > 0.05)) times.push([comes, done]);
    }
    expect(wrong, `corners of ${mesh.name} with a wrong time`).toBe(0);
    if (/^(ground|contact)/.test(mesh.name)) continue;
    expect(areaSeen(mesh, corners, 0), `${mesh.name} on bare ground`).toBeLessThan(0.02);
    if (passes) expect(areaSeen(mesh, corners, 1), `${mesh.name} at the end`).toBeLessThan(0.02);
  }
  for (let tenth = 0; tenth < 10; tenth += 1) {
    const [from, to] = [tenth / 10, (tenth + 1) / 10];
    const moves = times.some(([comes, done]) => comes! < to - 0.01 && done! > from + 0.01);
    expect(moves, `something changes from ${from} to ${to}`).toBe(true);
  }
}

describe('what is framed and raised', () => {
  it.each(PLANNED)(
    '%s comes from bare ground and is left as it was',
    { timeout: SLOW_MILLISECONDS },
    async (id) => {
      check(await making(id), id);
    },
  );

  it('knows other homes with eaves', { timeout: SLOW_MILLISECONDS }, async () => {
    const id = 'home-eaves';
    const { definition } = await modules['../src/objects/home-eaves/index.ts']!();
    for (const [key, { min, max }] of Object.entries(definition.parameters ?? {}))
      for (const value of [min, max]) check(await making(id, { [key]: value }), `${key} ${value}`);
  });
});
