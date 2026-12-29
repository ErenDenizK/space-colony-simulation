import { BufferGeometry, Color, InstancedMesh, Mesh, MeshStandardMaterial } from 'three';
import { describe, expect, it } from 'vitest';
import type { BuildContext, Footing, ObjectDefinition, ParameterValues } from '../src/contract';
import { createRandom, hashText } from '../src/kit/random';
import { SurfaceKit } from '../src/kit/surfaces';

/** The finished set. Contest entries are kept as they were judged and are not tested. */
const modules = import.meta.glob<{ definition: ObjectDefinition }>('../src/objects/*/index.ts', {
  eager: true,
});
const OBJECTS = Object.entries(modules).map(
  ([path, { definition }]) => [path.split('/').at(-2) ?? '', definition] as const,
);
const FOOTINGS: readonly Footing[] = ['soil', 'ice', 'deck'];
/**
 * A ceiling against accidents, not a target: the house, ship, and greenhouse need simpler versions
 * for the distance before a town can be made of them. See the cost table in the README.
 */
const MAX_TRIANGLES = 270_000;
/** Some objects shape their cloth point by point, and a parameter test builds a dozen of them. */
const SLOW_MILLISECONDS = 240_000;
const MAX_MESHES = 40;

function contextFor(id: string, footing: Footing, seed = 1, nightness = 1): BuildContext {
  const world = { worldDust: { value: new Color(0.5, 0.3, 0.2) }, worldDustiness: { value: 1 } };
  return {
    surfaces: new SurfaceKit(world, new MeshStandardMaterial()),
    random: createRandom(hashText(id) + seed),
    nightness,
    footing,
  };
}

function initialValues(definition: ObjectDefinition): ParameterValues {
  return Object.fromEntries(
    Object.entries(definition.parameters ?? {}).map(([key, { initial }]) => [key, initial]),
  );
}

interface Digest {
  triangles: number;
  meshes: number;
  hash: number;
  broken: string[];
}

async function digest(
  definition: ObjectDefinition,
  footing: Footing,
  values = initialValues(definition),
  seed = 1,
): Promise<Digest> {
  const built = await definition.build(contextFor(definition.id, footing, seed), values);
  built.update?.(4);
  const result: Digest = { triangles: 0, meshes: 0, hash: 7, broken: [] };
  built.root.traverse((child) => {
    if (!(child instanceof Mesh)) return;
    const geometry = child.geometry as BufferGeometry;
    const position = geometry.getAttribute('position');
    const corners = geometry.index?.count ?? position.count;
    result.triangles += (corners / 3) * (child instanceof InstancedMesh ? child.count : 1);
    result.meshes += 1;
    for (const value of position.array) {
      if (!Number.isFinite(value)) {
        result.broken.push(child.name || 'unnamed mesh');
        break;
      }
      result.hash = Math.imul(result.hash ^ Math.round(value * 10_000), 16_777_619) >>> 0;
    }
  });
  return result;
}

describe.each(OBJECTS)('%s', { timeout: SLOW_MILLISECONDS }, (folder, definition) => {
  it('is named after its folder and offers a close view', () => {
    expect(definition.id).toBe(folder);
    expect(definition.shots.close).toBeDefined();
  });

  it('keeps every initial value inside its range', () => {
    for (const [key, { min, max, initial }] of Object.entries(definition.parameters ?? {})) {
      expect(initial, key).toBeGreaterThanOrEqual(min);
      expect(initial, key).toBeLessThanOrEqual(max);
    }
  });

  it.each(FOOTINGS)('builds on %s within its budget, without broken points', async (footing) => {
    const { triangles, meshes, broken } = await digest(definition, footing);
    expect(broken).toEqual([]);
    expect(triangles).toBeGreaterThan(1_000);
    expect(triangles).toBeLessThan(MAX_TRIANGLES);
    expect(meshes).toBeLessThanOrEqual(MAX_MESHES);
  });

  it('builds the same object from the same inputs', async () => {
    expect(await digest(definition, 'soil')).toEqual(await digest(definition, 'soil'));
  });

  it('builds at the ends of every parameter', async () => {
    for (const [key, { min, max }] of Object.entries(definition.parameters ?? {})) {
      for (const value of [min, max]) {
        const values = { ...initialValues(definition), [key]: value };
        const { broken } = await digest(definition, 'soil', values);
        expect(broken, `${key}=${value}`).toEqual([]);
      }
    }
  });
});
