/** The corners of a planet's mesh as the graphics card gets them. */

import { BufferAttribute } from 'three';
import type { TerrainMeshData } from './terrain-mesh.ts';

type Values = Pick<
  TerrainMeshData,
  'positions' | 'normals' | 'ground' | 'cover' | 'sea' | 'holes' | 'indices' | 'farIndices'
>;

/**
 * What each corner knows, by the names in the shaders, and which corners make up the triangles. Those for an
 * eye far away stand behind all others.
 */
export function landCorners(mesh: Values): {
  corners: Record<string, BufferAttribute>;
  index: BufferAttribute;
} {
  const { indices, farIndices } = mesh;
  let all = indices;
  if (farIndices) {
    all = new Uint32Array(indices.length + farIndices.length);
    all.set(indices);
    all.set(farIndices, indices.length);
  }
  return {
    corners: {
      position: new BufferAttribute(mesh.positions, 3),
      normal: new BufferAttribute(mesh.normals, 3, true),
      ground: new BufferAttribute(mesh.ground, 4, true),
      cover: new BufferAttribute(mesh.cover, 4, true),
      sea: new BufferAttribute(mesh.sea, 1),
      hole: new BufferAttribute(mesh.holes, 1),
    },
    index: new BufferAttribute(all, 1),
  };
}
