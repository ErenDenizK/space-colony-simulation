import { Box3, Vector3 } from 'three';
import type { Shade } from './geometry';

/** Solid things in a room, simplified to boxes, for the light that is worked out while building. */
export function solid(
  centerX: number,
  bottom: number,
  centerZ: number,
  width: number,
  height: number,
  depth: number,
): Box3 {
  return new Box3(
    new Vector3(centerX - width / 2, bottom, centerZ - depth / 2),
    new Vector3(centerX + width / 2, bottom + height, centerZ + depth / 2),
  );
}

/** Distance along a ray to a box, or Infinity. A ray that starts inside a box ignores that box. */
function hitDistance(origin: Vector3, direction: Vector3, box: Box3): number {
  let near = -Infinity;
  let far = Infinity;
  for (const axis of ['x', 'y', 'z'] as const) {
    const inverse = 1 / (direction[axis] || 1e-9);
    const a = (box.min[axis] - origin[axis]) * inverse;
    const b = (box.max[axis] - origin[axis]) * inverse;
    near = Math.max(near, Math.min(a, b));
    far = Math.min(far, Math.max(a, b));
  }
  return near > 0 && near <= far ? near : Infinity;
}

const GOLDEN_ANGLE = 2.399963;

/**
 * Soft shadows and contact darkness inside a room, stored in the vertex colors. The room material
 * lights surfaces from one lamp without shadows; this is what puts the furniture on the floor.
 */
export function bakeRoomLight(
  solids: readonly Box3[],
  lamp: Vector3,
  lampRadius: number,
  shadowTone = 0.34,
): Shade {
  const lampPoints = Array.from({ length: 14 }, (_, index) => {
    const reach = Math.sqrt((index + 0.5) / 14) * lampRadius;
    const angle = index * GOLDEN_ANGLE;
    return new Vector3(Math.cos(angle) * reach, (index % 3) * 0.02, Math.sin(angle) * reach).add(
      lamp,
    );
  });
  const directions = Array.from({ length: 28 }, (_, index) => {
    const y = 1 - (2 * index + 1) / 28;
    const ring = Math.sqrt(1 - y * y);
    return new Vector3(
      Math.cos(index * GOLDEN_ANGLE) * ring,
      y,
      Math.sin(index * GOLDEN_ANGLE) * ring,
    );
  });
  const origin = new Vector3();
  const ray = new Vector3();
  const reachMeters = 0.8;
  return (point, normal) => {
    origin.copy(point).addScaledVector(normal, 0.018);
    let lit = 0;
    for (const target of lampPoints) {
      ray.copy(target).sub(origin);
      const distance = ray.length();
      ray.divideScalar(distance);
      if (!solids.some((box) => hitDistance(origin, ray, box) < distance)) lit += 1;
    }
    let open = 0;
    let total = 0;
    for (const direction of directions) {
      const facing = direction.dot(normal);
      if (facing <= 0.05) continue;
      let nearest = reachMeters;
      for (const box of solids) nearest = Math.min(nearest, hitDistance(origin, direction, box));
      open += facing * Math.sqrt(nearest / reachMeters);
      total += facing;
    }
    const direct = shadowTone + (1 - shadowTone) * (lit / lampPoints.length);
    return direct * (0.3 + 0.7 * (total > 0 ? open / total : 1));
  };
}
