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
import { gridSurface } from '../../kit/shapes';
import type { SurfaceKit } from '../../kit/surfaces';
import { withoutSpecks } from './shading';

/** Shades of gray, from no light to all of it. A corner picks one with its texture coordinate. */
const STEPS = 64;

function lightRamp(): DataTexture {
  const gray = new Color();
  const data = Uint8Array.from({ length: STEPS * 4 }, (_, i) => {
    const light = gray.setScalar(Math.floor(i / 4) / (STEPS - 1)).convertLinearToSRGB().r;
    return i % 4 === 3 ? 255 : Math.round(light * 255);
  });
  const map = new DataTexture(data, STEPS, 1, RGBAFormat);
  map.colorSpace = SRGBColorSpace;
  map.minFilter = map.magFilter = LinearFilter;
  map.needsUpdate = true;
  return map;
}

/** Quilted cloth with the grow lamps behind it. It tells for each corner how much light comes out. */
export class LitCloth {
  private readonly sheets: BufferGeometry[] = [];

  add(
    rows: Vector3[][],
    paint: (row: number, column: number) => Color,
    light: (row: number, column: number) => number,
    options: { keep?: (row: number, column: number) => boolean; flip?: boolean } = {},
  ): void {
    const geometry = gridSurface(rows, options);
    const each = <T>(read: (row: number, column: number) => T): T[] =>
      rows.flatMap((row, r) => row.map((_, c) => read(r, c)));
    const colors = each((r, c) => paint(r, c).toArray()).flat();
    const uv = each((r, c) => [light(r, c), 0.5]).flat();
    geometry.setAttribute('color', new BufferAttribute(new Float32Array(colors), 3));
    geometry.setAttribute('uv', new BufferAttribute(new Float32Array(uv), 2));
    this.sheets.push(geometry);
  }

  mesh(name: string, surfaces: SurfaceKit, look: { dust: number; strength: number }): Mesh {
    const material = surfaces.createSurface({
      vertexColors: true,
      color: 0xffffff,
      side: DoubleSide,
      roughness: 0.86,
      dust: look.dust,
      dustBandMeters: 0.45,
      variation: 0.18,
      emissive: new Color(1, 0.78, 0.5),
      emissiveMap: lightRamp(),
      emissiveIntensity: look.strength,
    });
    const mesh = new Mesh(mergeGeometries(this.sheets), withoutSpecks(material));
    mesh.name = name;
    mesh.castShadow = mesh.receiveShadow = true;
    return mesh;
  }
}
