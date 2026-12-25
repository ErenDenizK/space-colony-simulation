import { Vector3 } from 'three';
import { blend, PALETTE } from '../../kit/palette';
import { button, gridSurface, orientOutward, type PartBin, rope, softBox } from '../../kit/shapes';

/**
 * The brush for suits, the same as at the house: a long back on a hook, with a strap around a
 * glove. `lean` turns it a little on its hook, in radians, because it was hung up in passing.
 */
export function addSuitBrush(parts: PartBin, hook: Vector3, lean: number): void {
  const [cos, sin] = [Math.cos(lean), Math.sin(lean)];
  const at = (x: number, y: number, z: number): Vector3 =>
    new Vector3(hook.x + x * cos - y * sin, hook.y + x * sin + y * cos, hook.z + z);
  const upright = (y: number, z: number): Vector3 => hook.clone().add(new Vector3(0, y, z));
  parts.add('doorMetal', button(hook, new Vector3(0, 0, 1), 0.03, 0.012, 28), PALETTE.steel);
  parts.add(
    'doorMetal',
    rope(
      [
        [0, 0],
        [0, 0.035],
        [-0.003, 0.05],
        [-0.002, 0.062],
        [0.006, 0.073],
        [0.018, 0.079],
        [0.032, 0.08],
      ].map(([y, z]) => upright(y!, z!)),
      0.0075,
      12,
    ),
    PALETTE.steel,
  );
  const loop = Array.from({ length: 28 }, (_, i) => {
    const angle = (i / 28) * Math.PI * 2;
    const y = -0.054 + 0.062 * Math.cos(angle);
    return at(0.022 * Math.sin(angle) * (1 - 0.35 * Math.max(0, -Math.cos(angle))), y, 0.055);
  });
  parts.add('door', rope(loop, 0.005, 8, true), PALETTE.webbing);
  // Handle and back are one piece of wood, thin at the neck, with a rounded edge all around.
  const outline: [number, number][] = [
    [-0.096, 0.004],
    [-0.098, 0.012],
    [-0.106, 0.019],
    [-0.13, 0.024],
    [-0.2, 0.025],
    [-0.26, 0.022],
    [-0.285, 0.024],
    [-0.31, 0.032],
    [-0.335, 0.043],
    [-0.36, 0.05],
    [-0.45, 0.052],
    [-0.55, 0.05],
    [-0.58, 0.044],
    [-0.594, 0.034],
    [-0.602, 0.016],
    [-0.603, 0.003],
  ];
  const wood = outline.map(([y, half]) =>
    Array.from({ length: 28 }, (_, i) => {
      const angle = (i / 28) * Math.PI * 2;
      const [c, s] = [Math.cos(angle), Math.sin(angle)];
      const thick = Math.min(half, 0.0135);
      return at(
        Math.sign(c) * Math.abs(c) ** 0.7 * half,
        y,
        0.055 + Math.sign(s) * Math.abs(s) ** 0.7 * thick,
      );
    }),
  );
  parts.add('door', orientOutward(gridSurface(wood, { closed: true })), (position) =>
    // Paler where the hand goes.
    blend(PALETTE.woodDark, PALETTE.wood, position.y > hook.y - 0.3 ? 1 : 0.45),
  );
  // Bristles stand in fine rows, worn round at the corners of the block.
  const count = 26;
  for (let row = 0; row < count; row += 1) {
    const end = Math.abs((row / (count - 1)) * 2 - 1) ** 6;
    const y = -0.352 - row * 0.009;
    const middle = at(0.0012 * Math.sin(row * 2.1), y, 0.062 + 0.026 - 0.005 * end);
    parts.add(
      'door',
      softBox([0.084 - 0.014 * end, 0.0066, 0.052 - 0.01 * end], middle.toArray(), 0.003, [
        0.12,
        0,
        lean,
      ]),
      (position) => blend(PALETTE.woodDark, PALETTE.ballast, position.z > hook.z + 0.09 ? 0.8 : 0),
    );
  }
}
