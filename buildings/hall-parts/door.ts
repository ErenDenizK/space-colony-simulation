import { type BufferGeometry, Group, type Material, Vector3 } from 'three';
import { type DoorOptions, pressureDoor } from '../../objects/src/kit/hard-openings';
import { type Space, toSpace } from '../../objects/src/kit/hard-space';
import { type Paint, PartBin, smoothstep } from '../../objects/src/kit/shapes';
import type { Motion } from '../motion';

/** How far the leaf opens, in radians. A little more than square to the wall, so it is out of the way. */
const OPEN = 1.78;
/** A leaf this heavy takes its time, and a motor moves it. */
const SECONDS = 2.6;
/** So little that nobody sees it, but the kit then builds the back of the leaf too. */
const AJAR = 1e-5;

/** Remembers parts instead of keeping them. */
class Notebook extends PartBin {
  readonly parts: { group: string; geometry: BufferGeometry; paint: Paint }[] = [];

  override add(group: string, geometry: BufferGeometry, paint: Paint): this {
    this.parts.push({ group, geometry, paint });
    return this;
  }
}

/** A leaf that `dress` hangs into its house, with the materials of the house. */
export interface Leaf {
  /** Everything that turns, around the pins. */
  hinge: Group;
  /** Makes the parts of one group, if the leaf has any. */
  dress: (group: string, material: Material, castShadow: boolean) => void;
  motion: Motion;
}

/**
 * A door like that of the kit, with a leaf that turns. The kit draws a door at one angle, so it
 * draws this one at two, and whatever lies elsewhere the second time belongs to the leaf.
 */
export function hangingDoor(parts: PartBin, options: DoorOptions): Leaf {
  const [shut, open] = [new Notebook(), new Notebook()];
  pressureDoor(shut, { ...options, open: AJAR });
  pressureDoor(open, { ...options, open: 1 });
  const { width = 1.02 } = options;
  const space: Space = toSpace(options.at);
  // The kit hangs the leaf on pins at this place.
  const pin = space(-width / 2 - 0.012, 0, 0.087);
  const leaf = new PartBin();
  const groups = new Set<string>();
  shut.parts.forEach(({ group, geometry, paint }, i) => {
    const [here, there] = [geometry, open.parts[i]!.geometry].map((one) =>
      new Vector3().fromBufferAttribute(one.getAttribute('position'), 0),
    ) as [Vector3, Vector3];
    if (here.distanceTo(there) < 0.001) {
      parts.add(group, geometry, paint);
      return;
    }
    groups.add(group);
    leaf.add(group, geometry, paint);
  });
  const hinge = new Group();
  hinge.name = 'door';
  hinge.position.copy(pin);
  return {
    hinge,
    dress: (group, material, castShadow) => {
      if (!groups.has(group)) return;
      const mesh = leaf.mesh(group, material, castShadow);
      mesh.geometry.translate(-pin.x, -pin.y, -pin.z);
      hinge.add(mesh);
    },
    motion: {
      seconds: SECONDS,
      loops: false,
      pose: (seconds) => {
        hinge.rotation.y = -OPEN * smoothstep(0, 1, seconds / SECONDS);
      },
    },
  };
}
