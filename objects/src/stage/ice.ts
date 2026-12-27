import {
  BoxGeometry,
  Color,
  Euler,
  InstancedMesh,
  Matrix4,
  MeshStandardMaterial,
  Quaternion,
  Vector3,
} from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { createRandom } from '../kit/random';
import type { Setting } from './settings';
import { toColor } from './sky';
import { groundHeight } from './terrain';

/** Each ridge is a line where two fields of sea ice pushed against each other and broke. */
const RIDGES = [
  { from: [-190, -60], to: [160, -150], slabs: 130, size: 3.4 },
  { from: [60, -48], to: [210, 40], slabs: 80, size: 2.4 },
  { from: [-120, 90], to: [-60, -46], slabs: 60, size: 1.9 },
  { from: [-420, -320], to: [420, -380], slabs: 170, size: 8 },
] as const;

/** Tilted slabs along the ridges, thick enough to show their blue edges. */
export function createPressureRidges(setting: Setting): InstancedMesh {
  const random = createRandom(417);
  const count = RIDGES.reduce((sum, ridge) => sum + ridge.slabs, 0);
  const geometry: BoxGeometry = new RoundedBoxGeometry(1, 0.2, 0.72, 2, 0.05);
  const mesh = new InstancedMesh(geometry, new MeshStandardMaterial({ roughness: 0.5 }), count);
  const pale = toColor(setting.ground.light);
  const deep = toColor(setting.ground.strata[2]);
  const color = new Color();
  let index = 0;
  for (const { from, to, slabs, size } of RIDGES) {
    const along = Math.atan2(to[1] - from[1], to[0] - from[0]);
    for (let slab = 0; slab < slabs; slab += 1) {
      const t = (slab + random()) / slabs;
      const bend = Math.sin(t * 9 + from[0]) * size * 2.2;
      const scatter = (random() + random() - 1) * size * 1.7;
      const x = from[0] + (to[0] - from[0]) * t - Math.sin(along) * (bend + scatter);
      const z = from[1] + (to[1] - from[1]) * t + Math.cos(along) * (bend + scatter);
      const scale = size * (0.35 + random() ** 2 * 1.1);
      const tilt = (0.25 + random() * 0.75) * (scatter > 0 ? 1 : -1);
      mesh.setMatrixAt(
        index,
        new Matrix4().compose(
          new Vector3(x, groundHeight(x, z) + scale * 0.12, z),
          new Quaternion().setFromEuler(
            new Euler(tilt, -along + (random() - 0.5) * 1.1, (random() - 0.5) * 0.5, 'YXZ'),
          ),
          new Vector3(scale * 1.25, scale, scale),
        ),
      );
      mesh.setColorAt(index, color.lerpColors(pale, deep, random() ** 2 * 0.75));
      index += 1;
    }
  }
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  mesh.name = 'pressure ridges';
  return mesh;
}
