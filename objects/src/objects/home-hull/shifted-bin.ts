import type { BufferGeometry, Vector3 } from 'three';
import { type Paint, PartBin } from '../../kit/shapes';

/**
 * A bin that moves every part before it hands it on. The tank and the porch are drawn at one height
 * and hang at another in each weight. Paint still sees the place where a part was drawn.
 */
export class ShiftedBin extends PartBin {
  constructor(
    private readonly target: PartBin,
    private readonly by: Vector3,
  ) {
    super();
  }

  override add(group: string, geometry: BufferGeometry, paint: Paint): this {
    const { x, y, z } = this.by;
    geometry.translate(x, y, z);
    this.target.add(
      group,
      geometry,
      typeof paint === 'function' ? (p, n, i) => paint(p.sub(this.by), n, i) : paint,
    );
    return this;
  }
}
