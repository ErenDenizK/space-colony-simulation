import { type BufferGeometry, Color, Matrix4, Vector3 } from 'three';
import { type Paint, PartBin } from '../../kit/shapes';

/**
 * A bin that moves every part before it hands it on. Tank, porch, and rooms are drawn once, and
 * stand higher, turned, or mirrored in each home. Paint still sees the place where a part was drawn.
 */
export class MovedBin extends PartBin {
  private readonly isMirrored: boolean;

  constructor(
    private readonly target: PartBin,
    private readonly by: Matrix4,
  ) {
    super();
    this.isMirrored = by.determinant() < 0;
  }

  override add(group: string, geometry: BufferGeometry, paint: Paint): this {
    if (!geometry.getAttribute('normal')) geometry.computeVertexNormals();
    let own = paint;
    if (typeof paint === 'function') {
      const [position, normal] = [
        geometry.getAttribute('position'),
        geometry.getAttribute('normal'),
      ];
      const [at, facing] = [new Vector3(), new Vector3()];
      const colors = Array.from({ length: position.count }, (_, i) =>
        new Color().copy(
          paint(at.fromBufferAttribute(position, i), facing.fromBufferAttribute(normal, i), i),
        ),
      );
      own = (_p, _n, i) => colors[i]!;
    }
    geometry.applyMatrix4(this.by);
    // A mirror turns every face inside out, so its corners are named the other way around.
    if (this.isMirrored) {
      const order = geometry.index
        ? Array.from(geometry.index.array)
        : Array.from({ length: geometry.getAttribute('position').count }, (_, i) => i);
      for (let i = 0; i < order.length; i += 3)
        [order[i + 1], order[i + 2]] = [order[i + 2]!, order[i + 1]!];
      geometry.setIndex(order);
    }
    this.target.add(group, geometry, own);
    return this;
  }
}

export const shiftBy = (x: number, y: number, z: number): Matrix4 =>
  new Matrix4().makeTranslation(x, y, z);
