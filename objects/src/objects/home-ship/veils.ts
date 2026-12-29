import {
  BufferAttribute,
  type BufferGeometry,
  Color,
  DataTexture,
  DoubleSide,
  LinearFilter,
  Mesh,
  RGBAFormat,
  SRGBColorSpace,
  type Vector3,
} from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import type { SurfaceKit } from '../../kit/surfaces';

const STEPS = 16;

/** Curtains, shades, and lamps: what shines in a room when its lamp is on, each in its own color. */
export class Veils {
  private readonly groups = new Map<string, { geometry: BufferGeometry; color: Color }[]>();

  /** `through` says how much light comes through at a corner, from 0 to 1. */
  add(
    group: string,
    source: BufferGeometry,
    color: Color,
    through: number | ((index: number) => number),
  ): this {
    const geometry = source;
    if (!geometry.getAttribute('normal')) geometry.computeVertexNormals();
    const { count } = geometry.getAttribute('position');
    if (!geometry.index) geometry.setIndex(Array.from({ length: count }, (_, i) => i));
    const uv = new Float32Array(count * 2);
    const colors = new Float32Array(count * 3);
    for (let i = 0; i < count; i += 1) {
      uv[i * 2] = Math.min(0.97, typeof through === 'number' ? through : through(i));
      color.toArray(colors, i * 3);
    }
    geometry.setAttribute('uv', new BufferAttribute(uv, 2));
    geometry.setAttribute('color', new BufferAttribute(colors, 3));
    const list = this.groups.get(group) ?? [];
    this.groups.set(group, [...list, { geometry, color }]);
    return this;
  }

  /** Turns everything that a group has so far to the left, and moves it. */
  move(group: string, { x, y, z }: Vector3, turn = 0): void {
    for (const { geometry } of this.groups.get(group) ?? [])
      geometry.rotateY(turn).translate(x, y, z);
  }

  /**
   * One mesh for each group, or a single one where no lamp ever goes out. `strength` is the light of
   * the brightest place.
   */
  meshes(surfaces: SurfaceKit, light: Color, strength: number, isSingle = false): Mesh[] {
    const all = [...this.groups.values()].flat();
    const groups = isSingle && all.length > 0 ? [['veils', all] as const] : this.groups;
    return [...groups].map(([name, pieces]) => {
      const data = new Uint8Array(STEPS * pieces.length * 4);
      pieces.forEach(({ geometry, color }, row) => {
        const uv = geometry.getAttribute('uv');
        for (let i = 0; i < uv.count; i += 1) uv.setY(i, (row + 0.5) / pieces.length);
        const most = Math.max(color.r, color.g, color.b, 0.01);
        for (let step = 0; step < STEPS; step += 1) {
          const shine = (step + 0.5) / STEPS / most;
          const { r, g, b } = color
            .clone()
            .multiplyScalar(shine)
            .multiply(light)
            .convertLinearToSRGB();
          data.set(
            [...[r, g, b].map((v) => Math.round(Math.min(1, Math.max(0, v)) * 255)), 255],
            (row * STEPS + step) * 4,
          );
        }
      });
      const map = new DataTexture(data, STEPS, pieces.length, RGBAFormat);
      map.colorSpace = SRGBColorSpace;
      map.minFilter = map.magFilter = LinearFilter;
      map.needsUpdate = true;
      const mesh = new Mesh(
        mergeGeometries(pieces.map(({ geometry }) => geometry)),
        surfaces.createSurface({
          vertexColors: true,
          color: 0xffffff,
          roughness: 0.8,
          side: DoubleSide,
          emissive: new Color(1, 1, 1),
          emissiveMap: map,
          emissiveIntensity: strength,
        }),
      );
      mesh.name = name;
      return mesh;
    });
  }
}
