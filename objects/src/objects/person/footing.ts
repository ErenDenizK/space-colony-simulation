import {
  Color,
  DataTexture,
  Group,
  LinearFilter,
  Matrix4,
  Mesh,
  type MeshStandardMaterial,
  PlaneGeometry,
  RGBAFormat,
  Vector3,
} from 'three';
import type { SurfaceKit } from '../../kit/surfaces';
import { gridSurface, smoothstep } from '../../kit/shapes';
import { soleOutline } from './boots';
import { GROWN, type Stature } from '../../body/stature.ts';
import { type Frames, type Side, SIDES, signOf, SIZE } from './rig';

const UP = new Vector3(0, 1, 0);

/** Soil pushed up around a sole that has sunk in: high at the rubber, gone after a hand's width. */
export function createLip(
  ground: MeshStandardMaterial,
  rest: Frames,
  sink: number,
  { joints }: Stature = GROWN,
): Group {
  const group = new Group();
  for (const side of SIDES) {
    const frame = rest[`foot${side}`];
    const turn = new Matrix4().extractRotation(frame);
    const origin = new Vector3().setFromMatrixPosition(frame);
    const grow = [0.001, 0.0045, 0.011, 0.024, 0.05, 0.09];
    const height = [-0.01, sink * 0.45, sink * 0.62, sink * 0.36, sink * 0.09, -0.0015];
    const rows = grow.map((out, r) =>
      soleOutline(signOf(side), out, 44).map((point, i) => {
        const p = point.multiplyScalar(joints).applyMatrix4(turn).add(origin);
        // Uneven, because the foot was put down once and not pressed by a machine.
        const angle = (i / 44) * Math.PI * 2;
        const uneven = 1 + 0.3 * Math.sin(angle * 2 + origin.z * 40) + 0.16 * Math.sin(angle * 5);
        const h = height[r]!;
        return p.setY(h > 0 ? h * joints * uneven : h);
      }),
    );
    const mesh = new Mesh(gridSurface(rows, { closed: true, flip: true }), ground);
    // At its rim the lip takes the light of the plain, so that no edge shows where they meet.
    const normal = mesh.geometry.getAttribute('normal');
    const n = new Vector3();
    for (let i = 0; i < normal.count; i += 1) {
      const share = [0, 0, 0.1, 0.35, 0.8, 1][Math.floor(i / 44)]!;
      n.fromBufferAttribute(normal, i);
      if (n.y < 0) n.negate();
      n.lerp(UP, share).normalize();
      normal.setXYZ(i, n.x, n.y, n.z);
    }
    mesh.name = 'lip';
    mesh.receiveShadow = true;
    group.add(mesh);
  }
  return group;
}

/** A soft dark film under each foot. It fades while the foot is in the air. */
export function createContact(
  surfaces: SurfaceKit,
  { joints }: Stature = GROWN,
): {
  group: Group;
  follow: (frames: Frames) => void;
} {
  const size = 64;
  const data = new Uint8Array(size * size * 4);
  for (let row = 0; row < size; row += 1)
    for (let column = 0; column < size; column += 1) {
      const u = ((column + 0.5) / size) * 2 - 1;
      const v = ((row + 0.5) / size) * 2 - 1;
      const reach = Math.hypot(u, v);
      const alpha = 0.72 * smoothstep(1, 0.42, reach);
      data.set([255, 255, 255, Math.round(alpha * 255)], (row * size + column) * 4);
    }
  const map = new DataTexture(data, size, size, RGBAFormat);
  map.minFilter = map.magFilter = LinearFilter;
  map.needsUpdate = true;
  const material = surfaces.createSurface({
    color: new Color(0x120b08),
    map,
    transparent: true,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
    roughness: 1,
    dust: 0,
    variation: 0,
  });
  const group = new Group();
  const films = {} as Record<Side, Mesh>;
  for (const side of SIDES) {
    const geometry = new PlaneGeometry(0.2, 0.4).rotateX(-Math.PI / 2);
    const film = new Mesh(geometry, material);
    film.name = 'contact';
    film.renderOrder = -1;
    films[side] = film;
    group.add(film);
  }
  const forward = new Vector3();
  return {
    group,
    follow: (frames) => {
      for (const side of SIDES) {
        const frame = frames[`foot${side}`];
        const film = films[side];
        forward.set(0, 0, 1).transformDirection(frame);
        film.rotation.y = Math.atan2(forward.x, forward.z);
        film.position.setFromMatrixPosition(frame);
        const lift = Math.max(0, film.position.y / joints - SIZE.ankle);
        film.position
          .add(
            forward
              .setY(0)
              .normalize()
              .multiplyScalar(0.047 * joints),
          )
          .setY(0.0025);
        // Smaller instead of fainter, because both feet share one material.
        film.scale.setScalar(joints * Math.max(0.01, 1 - smoothstep(0.02, 0.1, lift)));
      }
    },
  };
}
