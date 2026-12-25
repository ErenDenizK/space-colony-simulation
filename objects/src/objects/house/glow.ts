import {
  BufferAttribute,
  Color,
  DataTexture,
  DoubleSide,
  LinearFilter,
  Mesh,
  RGBAFormat,
  SRGBColorSpace,
  type Vector3,
} from 'three';
import type { SurfaceKit } from '../../kit/surfaces';
import { gridSurface } from '../../kit/shapes';

/**
 * Cloth or paper with a lamp behind it. The brightness varies over the surface, because a lamp
 * behind cloth is never even; `glowAt` returns linear light for u (along a row) and v (over rows).
 */
export function createLitCloth(
  surfaces: SurfaceKit,
  rows: Vector3[][],
  options: {
    name: string;
    color: Color;
    strength: number;
    closed?: boolean;
    flip?: boolean;
    texels: [number, number];
    glowAt: (u: number, v: number) => Color;
  },
): Mesh {
  const geometry = gridSurface(rows, options);
  const columns = rows[0]!.length;
  const uv = new Float32Array(rows.length * columns * 2);
  rows.forEach((row, r) =>
    row.forEach((_, c) =>
      uv.set([c / (columns - 1), r / (rows.length - 1)], (r * columns + c) * 2),
    ),
  );
  geometry.setAttribute('uv', new BufferAttribute(uv, 2));

  const [width, height] = options.texels;
  const data = new Uint8Array(width * height * 4);
  for (let y = 0; y < height; y += 1)
    for (let x = 0; x < width; x += 1) {
      const light = options.glowAt((x + 0.5) / width, (y + 0.5) / height).convertLinearToSRGB();
      const byte = (value: number): number => Math.round(Math.min(1, Math.max(0, value)) * 255);
      data.set([byte(light.r), byte(light.g), byte(light.b), 255], (y * width + x) * 4);
    }
  const map = new DataTexture(data, width, height, RGBAFormat);
  map.colorSpace = SRGBColorSpace;
  map.minFilter = map.magFilter = LinearFilter;
  map.needsUpdate = true;

  const material = surfaces.createSurface({
    color: options.color,
    roughness: 0.6,
    side: DoubleSide,
    dust: 0.08,
    emissive: new Color(1, 1, 1),
    emissiveMap: map,
    emissiveIntensity: options.strength,
  });
  const mesh = new Mesh(geometry, material);
  mesh.name = options.name;
  return mesh;
}
