import { BufferGeometry, type Color, Float32BufferAttribute, Mesh } from 'three';
import type { MeshStandardMaterial, Vector3 } from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { rope } from '../../kit/shapes';
import type { SurfaceKit, SurfaceOptions } from '../../kit/surfaces';

/**
 * Lacing is a few pixels wide at arm's length and a fraction of a pixel across the yard, where it
 * would break into dots along the tubes. So every vertex knows the middle of its cord, and the
 * material draws the cord thinner with distance: the turns around the tube vanish, the strand that
 * carries the skin only becomes fine.
 */
export class CordBin {
  private readonly geometries: BufferGeometry[] = [];

  /** `vanish` tells for each place of the path how much of the cord is gone from afar, 0 to 1. */
  add(
    path: Vector3[],
    radius: number,
    sides: number,
    color: Color,
    vanish: readonly number[],
  ): void {
    const geometry = rope(path, radius, sides);
    const position = geometry.getAttribute('position');
    const thin = new Float32Array(position.count * 3);
    const colors = new Float32Array(position.count * 3);
    for (let i = 0; i < position.count; i += 1) {
      const row = Math.floor(i / sides);
      const middle = path[row]!;
      const share = vanish[row]!;
      thin[i * 3] = (middle.x - position.getX(i)) * share;
      thin[i * 3 + 1] = (middle.y - position.getY(i)) * share;
      thin[i * 3 + 2] = (middle.z - position.getZ(i)) * share;
      color.toArray(colors, i * 3);
    }
    geometry.setAttribute('thin', new Float32BufferAttribute(thin, 3));
    geometry.setAttribute('color', new Float32BufferAttribute(colors, 3));
    this.geometries.push(geometry);
  }

  mesh(material: MeshStandardMaterial): Mesh {
    const mesh = new Mesh(mergeGeometries(this.geometries), material);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    return mesh;
  }
}

export function createCordMaterial(
  surfaces: SurfaceKit,
  options: SurfaceOptions,
): MeshStandardMaterial {
  const material = surfaces.createSurface(options);
  const weather = material.onBeforeCompile.bind(material);
  material.onBeforeCompile = (shader, renderer) => {
    weather(shader, renderer);
    shader.vertexShader = `attribute vec3 thin;\n${shader.vertexShader.replace(
      '#include <begin_vertex>',
      `#include <begin_vertex>
      transformed += thin * smoothstep(8.0, 13.0, length((modelViewMatrix * vec4(position, 1.0)).xyz));`,
    )}`;
  };
  material.customProgramCacheKey = () => 'antenna-cords';
  return material;
}
