import { BoxGeometry, type Color, Vector3 } from 'three';
import { RIBBON_PIECE, RIBBON_PIECES } from '../../body/ribbon.ts';
import { PALETTE, shade } from '../../kit/palette';
import { loftLoops, rope, roundedRectangle, softBox } from '../../kit/shapes';
import { addBolt, at, enamel } from './parts';
import { boneIndex, type Frames } from './rig';
import type { SkinBin } from './skin-bin';

/** The crate on the back, in the space of the chest. */
const CRATE = { x: 0, y: 0.2, z: -0.245, width: 0.3, height: 0.385, depth: 0.15, corner: 0.055 };

/** The loose end of the pack's strap. It hangs, or streams in the wind; see `body/ribbon.ts`. */
function addRibbon(bin: SkinBin, rest: Frames, color: Color): void {
  const length = RIBBON_PIECE * RIBBON_PIECES;
  const band = new BoxGeometry(0.004, length, 0.034, 1, RIBBON_PIECES * 5, 1);
  band.translate(0, -length / 2, 0).applyMatrix4(rest.ribbon1);
  const top = new Vector3().setFromMatrixPosition(rest.ribbon1).y;
  const first = boneIndex('ribbon1');
  // The steel tongue at its tip is what draws it down when the wind lets go.
  const tongue = new BoxGeometry(0.007, 0.03, 0.037);
  tongue.translate(0, 0.008 - length, 0).applyMatrix4(rest.ribbon1);
  bin.add('fittings', tongue, PALETTE.steel, 'ribbon4');
  bin.add('cloth', band, color, ({ y }) => {
    // In the middle of a piece its own bone carries the cloth, and at a joint both do.
    const along = Math.min(Math.max((top - y) / RIBBON_PIECE - 0.5, 0), RIBBON_PIECES - 1);
    const before = Math.min(Math.floor(along), RIBBON_PIECES - 2);
    return [
      [first + before, 1 - (along - before)],
      [first + before + 1, along - before],
    ];
  });
}

/** The pack. A ribbon that shows the wind hangs from it if it gets a color. */
export function addPack(bin: SkinBin, ribbonColor?: Color): void {
  const { rest } = bin;
  const { x, y, z, width, height, depth, corner } = CRATE;
  const loop = (inset: number, dz: number, round = corner): Vector3[] =>
    roundedRectangle(width - inset * 2, height - inset * 2, round - inset * 0.6, 6).map((p) =>
      at(x + p.x, y + p.y, z + dz),
    );
  const put = (
    group: string,
    geometry: Parameters<SkinBin['add']>[1],
    paint: Parameters<SkinBin['add']>[2],
  ): void => {
    bin.addTo('pack', group, geometry, paint);
  };
  const h = depth / 2;
  const split = 0.012;
  // Two shells with a dark seal between them, like the lid and the body of the house crate.
  put(
    'hard',
    loftLoops(
      [
        loop(0.014, h),
        loop(0.004, h - 0.005),
        loop(0, h - 0.014),
        loop(0, split + 0.004),
        loop(0.003, split + 0.002),
      ],
      { capStart: true },
    ),
    enamel(PALETTE.shell, bin.wear),
  );
  put('hard', loftLoops([loop(0.004, split + 0.004), loop(0.004, split - 0.004)]), PALETTE.rubber);
  put(
    'hard',
    loftLoops(
      [
        loop(0.003, split - 0.002),
        loop(0, split - 0.004),
        loop(0, -h + 0.016),
        loop(0.005, -h + 0.005),
        loop(0.017, -h),
        loop(0.042, -h),
        loop(0.047, -h + 0.006),
        loop(0.056, -h + 0.007),
      ],
      { capEnd: true },
    ),
    enamel(PALETTE.shell, bin.wear),
  );
  // A cushion keeps the hard crate off the back.
  put(
    'cloth',
    softBox([0.23, 0.31, 0.062], [x, y - 0.005, z + h + 0.024], 0.028, [0, 0, 0], 2),
    PALETTE.ballast,
  );
  // Lift it by this: the only ochre on the crate.
  const top = y + height / 2;
  const handle = [
    at(-0.062, top - 0.004, z - 0.02),
    at(-0.062, top + 0.018, z - 0.02),
    at(-0.056, top + 0.028, z - 0.02),
    at(-0.046, top + 0.032, z - 0.02),
    at(0.046, top + 0.032, z - 0.02),
    at(0.056, top + 0.028, z - 0.02),
    at(0.062, top + 0.018, z - 0.02),
    at(0.062, top - 0.004, z - 0.02),
  ];
  put('hard', rope(handle, 0.0065, 7), PALETTE.accent);
  for (const side of [-1, 1])
    put(
      'fittings',
      softBox([0.024, 0.006, 0.034], [side * 0.062, top + 0.002, z - 0.02], 0.002),
      PALETTE.steel,
    );
  // Air comes over the right shoulder into the neck ring, with a coupling at both ends.
  const socket = at(-0.106, 0.392, -0.097);
  const hose = [
    at(-0.112, top + 0.012, z + 0.03),
    at(-0.114, top + 0.036, z + 0.034),
    at(-0.119, top + 0.055, z + 0.056),
    at(-0.121, top + 0.056, z + 0.088),
    at(-0.117, top + 0.042, z + 0.118),
    socket.clone().add(at(-0.0105, 0.024, -0.011)),
  ];
  const inChest = rest.chest.clone().invert();
  const [low, high] = [hose[0]!.z, socket.z - 0.011];
  const place = new Vector3();
  bin.add(
    'hard',
    rope(smooth(hose, 4), 0.0098, 10).applyMatrix4(rest.chest),
    shade(PALETTE.rubber, 1.25),
    (point) => {
      const along = (place.copy(point).applyMatrix4(inChest).z - low) / (high - low);
      const onChest = Math.min(1, Math.max(0, along));
      return [
        [boneIndex('pack'), 1 - onChest],
        [boneIndex('chest'), onChest],
      ];
    },
  );
  put(
    'fittings',
    rope([at(-0.112, top - 0.004, z + 0.03), at(-0.113, top + 0.016, z + 0.031)], 0.0135, 12),
    PALETTE.steel,
  );
  // The elbow: out of the ring, around the corner, and up into the hose.
  const outward = at(-0.74, 0, -0.68);
  bin.addTo(
    'chest',
    'fittings',
    rope(
      smooth(
        [
          socket.clone().addScaledVector(outward, -0.012),
          socket.clone().addScaledVector(outward, 0.006),
          socket.clone().add(at(-0.0105, 0.008, -0.0095)),
          socket.clone().add(at(-0.0105, 0.026, -0.011)),
        ],
        4,
      ),
      0.0125,
      12,
    ),
    PALETTE.steel,
  );
  for (const side of [-1, 1])
    for (const dy of [-0.13, 0.13])
      addBolt(bin, 'pack', at(side * (width / 2 - 0.03), y + dy, z - h), at(0, 0, -1), 0.0045);
  if (ribbonColor) addRibbon(bin, rest, ribbonColor);
}

/** Something to sit on: the crate the suit came in. Its top is level with the edge of a deck. */
export function addSeat(bin: SkinBin, topMeters: number): void {
  const size = { width: 0.56, depth: 0.42, round: 0.07 };
  const loop = (inset: number, y: number): Vector3[] =>
    roundedRectangle(
      size.width - inset * 2,
      size.depth - inset * 2,
      size.round - inset * 0.7,
      7,
    ).map((p) => at(p.x, y, p.y - 0.125));
  const lid = topMeters - 0.085;
  const put = (geometry: Parameters<SkinBin['add']>[1], paint: Parameters<SkinBin['add']>[2]) =>
    bin.add('hard', geometry, paint, 'seat');
  put(
    loftLoops([loop(0.012, -0.02), loop(0, 0.03), loop(0, lid - 0.012), loop(0.004, lid - 0.007)]),
    enamel(PALETTE.shell, bin.wear),
  );
  put(loftLoops([loop(0.006, lid - 0.01), loop(0.006, lid + 0.004)]), PALETTE.rubber);
  put(
    loftLoops(
      [
        loop(0.004, lid),
        loop(0, lid + 0.005),
        loop(0, topMeters - 0.02),
        loop(0.006, topMeters - 0.006),
        loop(0.02, topMeters),
        loop(0.05, topMeters),
        loop(0.055, topMeters - 0.005),
      ],
      { capEnd: true },
    ),
    enamel(PALETTE.shell, bin.wear),
  );
  for (const side of [-1, 1]) {
    const x = side * 0.17;
    const front = -0.125 + size.depth / 2;
    bin.add(
      'fittings',
      softBox([0.05, 0.062, 0.01], [x, lid - 0.002, front + 0.003], 0.002),
      PALETTE.steel,
      'seat',
    );
    bin.add(
      'fittings',
      softBox([0.036, 0.046, 0.012], [x, lid - 0.004, front + 0.011], 0.0085, [0.06, 0, 0], 2),
      PALETTE.accent,
      'seat',
    );
  }
}

/** Rounds a chain of points; Catmull-Rom passes through every one of them. */
export function smooth(points: readonly Vector3[], steps: number): Vector3[] {
  const result: Vector3[] = [];
  for (let i = 0; i + 1 < points.length; i += 1) {
    const [a, b, c, d] = [
      points[Math.max(0, i - 1)]!,
      points[i]!,
      points[i + 1]!,
      points[Math.min(points.length - 1, i + 2)]!,
    ];
    for (let s = 0; s < steps; s += 1) {
      const t = s / steps;
      const term = (p: number, q: number, r: number, w: number): number =>
        0.5 *
        (2 * q +
          (r - p) * t +
          (2 * p - 5 * q + 4 * r - w) * t * t +
          (3 * q - p - 3 * r + w) * t ** 3);
      result.push(at(term(a.x, b.x, c.x, d.x), term(a.y, b.y, c.y, d.y), term(a.z, b.z, c.z, d.z)));
    }
  }
  result.push(points[points.length - 1]!.clone());
  return result;
}
