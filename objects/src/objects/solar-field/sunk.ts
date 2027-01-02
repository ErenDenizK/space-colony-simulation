import type { BufferGeometry, Color, Vector3 } from 'three';
import { PartBin } from '../../kit/shapes';

/** How deep things and soil reach, in meters. A row is 27 m long, and no ground is level that far. */
export const DEEP_METERS = 0.7;
const SOIL_METERS = 0.18;

/** Takes parts for another bin and draws whatever ends at the ground down into it. */
class SunkBin extends PartBin {
  constructor(private readonly target: PartBin) {
    super();
  }

  override add(
    group: string,
    geometry: BufferGeometry,
    paint: Color | ((position: Vector3, normal: Vector3, index: number) => Color),
  ): this {
    const position = geometry.getAttribute('position');
    const low = group === 'ground' ? -SOIL_METERS : -DEEP_METERS;
    for (let i = 0; i < position.count; i += 1) if (position.getY(i) < 0) position.setY(i, low);
    this.target.add(group, geometry, paint);
    return this;
  }
}

export const sunk = (parts: PartBin): PartBin => new SunkBin(parts);
