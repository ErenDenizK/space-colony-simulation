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
  Vector3,
} from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import type { SurfaceKit } from '../../kit/surfaces';

const STEPS = 64;

/**
 * Things that a lamp shines through: cloth in a frame, or blocks of ice. Each corner says how much
 * light comes through there, from 0 to 1, and a ramp turns that into a color.
 */
export class LitParts {
  private readonly pieces: BufferGeometry[] = [];

  add(
    source: BufferGeometry,
    color: Color | ((at: Vector3) => Color),
    through: (at: Vector3) => number,
  ): this {
    const geometry = source.index ? source : source.toNonIndexed();
    if (!geometry.getAttribute('normal')) geometry.computeVertexNormals();
    const position = geometry.getAttribute('position');
    const colors = new Float32Array(position.count * 3);
    const uv = new Float32Array(position.count * 2);
    const place = new Vector3();
    for (let i = 0; i < position.count; i += 1) {
      place.fromBufferAttribute(position, i);
      (color instanceof Color ? color : color(place)).toArray(colors, i * 3);
      const light = through(place);
      uv.set([Math.min(0.99, Math.max(0.01, light)), 0.5], i * 2);
    }
    geometry.setAttribute('color', new BufferAttribute(colors, 3));
    geometry.setAttribute('uv', new BufferAttribute(uv, 2));
    this.pieces.push(geometry);
    return this;
  }

  get isEmpty(): boolean {
    return this.pieces.length === 0;
  }

  mesh(
    surfaces: SurfaceKit,
    options: { name: string; strength: number; roughness: number; ramp: (light: number) => Color },
  ): Mesh {
    const data = new Uint8Array(STEPS * 4);
    for (let i = 0; i < STEPS; i += 1) {
      const { r, g, b } = options.ramp((i + 0.5) / STEPS).convertLinearToSRGB();
      const bytes = [r, g, b].map((v) => Math.round(Math.min(1, Math.max(0, v)) * 255));
      data.set([...bytes, 255], i * 4);
    }
    const map = new DataTexture(data, STEPS, 1, RGBAFormat);
    map.colorSpace = SRGBColorSpace;
    map.minFilter = map.magFilter = LinearFilter;
    map.needsUpdate = true;
    const material = surfaces.createSurface({
      vertexColors: true,
      color: 0xffffff,
      roughness: options.roughness,
      side: DoubleSide,
      dust: 0.1,
      emissive: new Color(1, 1, 1),
      emissiveMap: map,
      emissiveIntensity: options.strength,
    });
    const mesh = new Mesh(mergeGeometries(this.pieces), material);
    mesh.name = options.name;
    mesh.castShadow = mesh.receiveShadow = true;
    return mesh;
  }
}
