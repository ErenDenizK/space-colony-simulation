import { ShapeGeometry, Shape, Vector3 } from 'three';
import { type Opening, PORTHOLE, WINDOW } from './form';
import { button, type PartBin, place, profileRing, roundedRectangle, softBox } from './geometry';
import { PALETTE, wornEdges } from './palette';

/** How far the room-side edge of the reveal lies behind the clamp ring. */
export const REVEAL_DEPTH = 0.56;

/** A hard frame clamped through the canvas: flange, bolts, nose, seal, glass, and a deep reveal. */
function addOpening(parts: PartBin, opening: Opening, bolts: number): void {
  const { center, side } = opening;
  const shape = { ...opening, cornerSteps: 9 };
  const toSpace = (x: number, y: number, z: number): Vector3 =>
    new Vector3(center.x + x * side, center.y + y, center.z + z * side);
  // The small round opening bends the canvas more, so its flange has to reach farther.
  const reach = opening === PORTHOLE ? 0.195 : 0.165;
  parts.add(
    'hard',
    profileRing(
      shape,
      [
        [reach, -0.12],
        [reach, -0.022],
        [0.15, -0.005],
        [0.075, -0.005],
        [0.062, 0.01],
        [0.062, 0.075],
        [0.042, 0.095],
        [0.004, 0.095],
        [-0.012, 0.08],
        [-0.012, -0.12],
      ],
      toSpace,
      { closeProfile: true },
    ),
    wornEdges(PALETTE.shellDark),
  );
  parts.add(
    'hard',
    profileRing(
      shape,
      [
        [0, -0.01],
        [0, 0.02],
        [-0.026, 0.012],
        [-0.026, -0.01],
      ],
      toSpace,
      { closeProfile: true },
    ),
    PALETTE.rubber,
  );
  const outline = roundedRectangle(
    opening.width + 0.23,
    opening.height + 0.23,
    opening.radius + 0.115,
    10,
  );
  outline.push(outline[0]!);
  const lengths = [0];
  outline.forEach((p, i) => {
    if (i > 0) lengths.push(lengths[i - 1]! + p.distanceTo(outline[i - 1]!));
  });
  const total = lengths[lengths.length - 1]!;
  for (let bolt = 0; bolt < bolts; bolt += 1) {
    const wanted = (bolt / bolts) * total;
    const index = Math.max(
      1,
      lengths.findIndex((length) => length >= wanted),
    );
    const share = (wanted - lengths[index - 1]!) / (lengths[index]! - lengths[index - 1]!);
    const p = outline[index - 1]!.clone().lerp(outline[index]!, share);
    parts.add(
      'fittings',
      button(toSpace(p.x, p.y, -0.006), new Vector3(0, 0, side), 0.015, 0.013, 6),
      PALETTE.steel,
    );
  }
  const glass = new ShapeGeometry(
    new Shape(roundedRectangle(opening.width, opening.height, opening.radius, 8)),
  );
  parts.add(
    'glass',
    place(glass, center.clone().add(new Vector3(0, 0, 0.004 * side)), [
      0,
      side === 1 ? 0 : Math.PI,
      0,
    ]),
    PALETTE.linen,
  );
  parts.add(
    'room',
    profileRing(
      shape,
      [
        [0.0, -0.1],
        [0.05, -REVEAL_DEPTH + 0.02],
        [0.065, -REVEAL_DEPTH],
        [0.18, -REVEAL_DEPTH],
        [0.18, -REVEAL_DEPTH + 0.04],
      ],
      toSpace,
      { orient: false },
    ),
    PALETTE.wood,
  );
}

export function addWindows(parts: PartBin): void {
  addOpening(parts, WINDOW, 30);
  addOpening(parts, PORTHOLE, 12);
  const { center, height } = WINDOW;
  const x = center.x + 0.66;
  parts.add(
    'hard',
    softBox([0.05, height, 0.08], [x, center.y, center.z + 0.02], 0.012),
    PALETTE.shellDark,
  );
  // The sill plate throws grit clear of the canvas and catches the light from inside.
  parts.add(
    'hard',
    softBox(
      [WINDOW.width - WINDOW.radius * 2, 0.03, 0.13],
      [center.x, center.y - height / 2 - 0.03, center.z + 0.13],
      0.012,
      [0.12, 0, 0],
    ),
    PALETTE.shellDark,
  );
}
