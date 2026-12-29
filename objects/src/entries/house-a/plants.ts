import { type BufferGeometry, Color, Matrix4, Vector3 } from 'three';
import { bar, buildGeometry, type PartBin, type Shade } from './geometry';

/** A closed, thin leaf that grows from the origin along +z, folds along its rib, and bends down. */
function leaf(length: number, width: number, bend: number, fold = 0.35): BufferGeometry {
  const rows = 8;
  const columns = 2;
  const positions: number[] = [];
  const indices: number[] = [];
  const surface = (t: number, side: number, lift: number): Vector3 => {
    const spread = Math.sin(Math.PI * t ** 0.72) ** 0.85 * (width / 2);
    const angle = bend * t;
    const reach = bend === 0 ? t * length : (Math.sin(angle) / bend) * length;
    const drop = bend === 0 ? 0 : ((1 - Math.cos(angle)) / bend) * length;
    const x = side * spread;
    const rise = Math.abs(side) * spread * fold + lift * (1 - Math.abs(side) * 0.8);
    return new Vector3(x, -drop + rise * Math.cos(angle), reach + rise * Math.sin(angle));
  };
  for (const lift of [0.003, -0.003]) {
    const base = positions.length / 3;
    for (let row = 0; row <= rows; row += 1) {
      for (let column = 0; column <= columns; column += 1) {
        const side = (column / columns) * 2 - 1;
        surface(row / rows, side, lift).toArray(positions, positions.length);
        if (row === rows || column === columns) continue;
        const a = base + row * (columns + 1) + column;
        const b = a + columns + 1;
        if (lift > 0) indices.push(a, b, a + 1, b, b + 1, a + 1);
        else indices.push(a, a + 1, b, a + 1, b + 1, b);
      }
    }
  }
  const geometry = buildGeometry(positions, positions, indices);
  geometry.computeVertexNormals();
  return geometry;
}

export interface PlantShape {
  position: Vector3;
  stems: number;
  height: number;
  leafLength: number;
  leafWidth: number;
  spread: number;
  color: Color;
}

/** Stems that lean out from one pot, each ending in a leaf, with a few smaller leaves below. */
export function addPlant(
  bin: PartBin,
  material: string,
  shape: PlantShape,
  random: () => number,
  options: { place: Matrix4; shade: Shade },
): void {
  const { position, stems, height, leafLength, leafWidth, spread, color } = shape;
  const pale = color.clone().lerp(new Color(0.55, 0.6, 0.25), 0.35);
  for (let index = 0; index < stems; index += 1) {
    const turn = index * 2.4 + random() * 0.5;
    const rise = height * (0.55 + 0.45 * ((index + 1) / stems)) * (0.9 + random() * 0.2);
    const lean = spread * (1.15 - (0.75 * (index + 1)) / stems) * (0.8 + random() * 0.4);
    const direction = new Vector3(Math.sin(turn), 0, Math.cos(turn));
    const tip = position
      .clone()
      .addScaledVector(direction, lean)
      .add(new Vector3(0, rise, 0));
    const stem = (t: number): Vector3 =>
      position
        .clone()
        .addScaledVector(direction, lean * t ** 1.8)
        .add(new Vector3(0, rise * t, 0));
    bin.add(
      material,
      bar(stem, (t) => 0.0075 - 0.0035 * t, 5, 5),
      color.clone().multiplyScalar(0.8),
      options,
    );
    const size = 0.75 + random() * 0.45;
    const blade = leaf(leafLength * size, leafWidth * size, 0.9 + random() * 0.8);
    blade.rotateX(-0.45 + random() * 0.35);
    blade.rotateY(turn + (random() - 0.5) * 0.6);
    blade.translate(tip.x, tip.y, tip.z);
    bin.add(material, blade, color.clone().lerp(pale, random()), options);
  }
}
