import { type BufferGeometry, Vector3 } from 'three';
import { type Paint, PartBin } from '../../kit/shapes';

/** Passes parts on to another bin without the triangles that nobody can see. */
export class TrimmingBin extends PartBin {
  constructor(
    private readonly target: PartBin,
    /** Tells whether a point is out of sight. A triangle goes when all of its corners are. */
    private readonly isHidden: (point: Vector3, group: string) => boolean,
  ) {
    super();
  }

  override add(group: string, geometry: BufferGeometry, paint: Paint): this {
    // The edge of the cut must shade as if the rest were still there.
    if (!geometry.getAttribute('normal')) geometry.computeVertexNormals();
    const position = geometry.getAttribute('position');
    const point = new Vector3();
    const hidden = Array.from({ length: position.count }, (_, i) =>
      this.isHidden(point.fromBufferAttribute(position, i), group),
    );
    const from = geometry.index ? Array.from(geometry.index.array) : hidden.map((_, i) => i);
    const kept: number[] = [];
    for (let i = 0; i < from.length; i += 3) {
      const [a, b, c] = [from[i]!, from[i + 1]!, from[i + 2]!];
      if (!(hidden[a] && hidden[b] && hidden[c])) kept.push(a, b, c);
    }
    if (kept.length === 0) return this;
    geometry.setIndex(kept);
    this.target.add(group, geometry, paint);
    return this;
  }
}
