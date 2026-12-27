import { type BufferGeometry, Group, type Material, Vector3 } from 'three';
import type { Motion } from '../../contract';
import { type Paint, PartBin, smoothstep } from '../../kit/shapes';

interface Part {
  group: string;
  geometry: BufferGeometry;
  paint: Paint;
}

/** Keeps what is drawn into it, in order. */
class Notebook extends PartBin {
  readonly parts: Part[] = [];

  override add(group: string, geometry: BufferGeometry, paint: Paint): this {
    this.parts.push({ group, geometry, paint });
    return this;
  }
}

/** The kit speaks of a leaf only when it is open. By this little nobody sees that it is. */
const SHUT = 1e-5;

/**
 * The kit draws a door with its frame and its leaf in one go. Drawn once shut and once ajar, what
 * has moved is the leaf. It goes into groups of its own, so that it can hang on its own node.
 */
export function splitDoor(parts: PartBin, draw: (bin: PartBin, open: number) => void): void {
  const [shut, ajar] = [new Notebook(), new Notebook()];
  draw(shut, SHUT);
  draw(ajar, 0.6);
  shut.parts.forEach(({ group, geometry, paint }, i) => {
    const [a, b] = [geometry, ajar.parts[i]!.geometry].map((g) => g.getAttribute('position').array);
    const hasMoved = a!.some((value, k) => Math.abs(value - b![k]!) > 0.001);
    const own = group === 'glass' ? 'leafGlass' : 'leaf';
    parts.add(hasMoved ? own : group, geometry, paint);
  });
}

/** Hangs what was drawn as a leaf on its hinge, and returns the way it opens. */
export function hangDoor(
  parts: PartBin,
  materials: Readonly<Record<string, Material>>,
  hinge: { at: Vector3; axis: Vector3; radians: number },
): { node: Group; motion: Motion } {
  const node = new Group();
  node.name = 'door';
  node.position.copy(hinge.at);
  for (const [name, material] of Object.entries(materials)) {
    const mesh = parts.mesh(name, material, !material.transparent);
    mesh.geometry.translate(-hinge.at.x, -hinge.at.y, -hinge.at.z);
    node.add(mesh);
  }
  const axis = hinge.axis.clone().normalize();
  const seconds = 2.6;
  return {
    node,
    motion: {
      seconds,
      loops: false,
      // The seal lets go slowly. Then the leaf swings by its own weight and comes to rest softly.
      pose: (time) => {
        const u = Math.min(1, Math.max(0, time / seconds));
        const swing = 0.04 * smoothstep(0, 0.22, u) + 0.96 * smoothstep(0.16, 1, u);
        node.quaternion.setFromAxisAngle(axis, hinge.radians * swing);
      },
    },
  };
}
