import {
  BufferAttribute,
  type BufferGeometry,
  type Color,
  DataTexture,
  DoubleSide,
  LinearFilter,
  Mesh,
  RGBAFormat,
  SRGBColorSpace,
} from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import type { SurfaceKit } from '../../kit/surfaces';
import type { SkinPatch } from './husk';

const WIDTH = 16;
const HEIGHT = 96;

/** Turns the faces of a surface to its other side. */
export function flipped(geometry: BufferGeometry): BufferGeometry {
  const index = geometry.index!;
  for (let i = 0; i < index.count; i += 3) {
    const second = index.getX(i + 1);
    index.setX(i + 1, index.getX(i + 2));
    index.setX(i + 2, second);
  }
  const normal = geometry.getAttribute('normal');
  for (let i = 0; i < normal.count; i += 1)
    normal.setXYZ(i, -normal.getX(i), -normal.getY(i), -normal.getZ(i));
  return geometry;
}

/** Milky film that lets the light of the rooms through. `glowAt` takes the share across a gore. */
export function createLitSkin(
  surfaces: SurfaceKit,
  patches: readonly SkinPatch[],
  options: {
    name: string;
    strength: number;
    paint: (patch: number, across: number, y: number) => Color;
    glowAt: (across: number, y: number) => Color;
  },
): Mesh {
  const all = patches.flatMap(({ places }) => places.map(([, y]) => y));
  const low = all.reduce((a, b) => Math.min(a, b), Infinity);
  const high = all.reduce((a, b) => Math.max(a, b), -Infinity);
  const parts = patches.map(({ geometry, places }, p) => {
    const uv = new Float32Array(places.length * 2);
    const color = new Float32Array(places.length * 3);
    places.forEach(([across, y], i) => {
      uv.set([across, (y - low) / (high - low)], i * 2);
      options.paint(p, across, y).toArray(color, i * 3);
    });
    geometry.setAttribute('uv', new BufferAttribute(uv, 2));
    geometry.setAttribute('color', new BufferAttribute(color, 3));
    return geometry;
  });
  const data = new Uint8Array(WIDTH * HEIGHT * 4);
  for (let row = 0; row < HEIGHT; row += 1)
    for (let column = 0; column < WIDTH; column += 1) {
      const y = low + ((row + 0.5) / HEIGHT) * (high - low);
      const light = options.glowAt((column + 0.5) / WIDTH, y).convertLinearToSRGB();
      const byte = (value: number): number => Math.round(Math.min(1, Math.max(0, value)) * 255);
      data.set([byte(light.r), byte(light.g), byte(light.b), 255], (row * WIDTH + column) * 4);
    }
  const map = new DataTexture(data, WIDTH, HEIGHT, RGBAFormat);
  map.colorSpace = SRGBColorSpace;
  map.minFilter = map.magFilter = LinearFilter;
  map.needsUpdate = true;
  const mesh = new Mesh(
    mergeGeometries(parts),
    surfaces.createSurface({
      vertexColors: true,
      roughness: 0.42,
      side: DoubleSide,
      dust: 0.06,
      variation: 0.12,
      emissive: 0xffffff,
      emissiveMap: map,
      emissiveIntensity: options.strength,
    }),
  );
  mesh.name = options.name;
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  return mesh;
}
