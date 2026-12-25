import { Vector3 } from 'three';
import { PALETTE } from '../../kit/palette';
import { type PartBin, rod, rope, softBox } from '../../kit/shapes';
import { deltaRing, type Spot, strap, sweepFrames } from '../../kit/soft-parts';
import { BED, roundCorners, TREAD, WHEEL } from './form';
import { addWheel } from './wheel';

const v = (x: number, y: number, z: number): Vector3 => new Vector3(x, y, z);
const TREAD_RADIUS = WHEEL.radius + TREAD.cleatMeters;
const STRAP_Z = 0.24;
const BAR = 0.021;

/** The spare stands in a saddle at the tail, and two straps pull it against a hoop on the frame. */
export function addSpare(
  parts: PartBin,
  options: { roll: number; dust: number; wear: number },
): void {
  const inner = BED.back - 0.17;
  const center = v(inner - WHEEL.width / 2, BED.top + 0.01 + TREAD_RADIUS, 0);
  addWheel(parts, { center, outward: v(-1, 0, 0), hasMotor: false, ...options });
  addSaddle(parts, center);

  // The hoop stands behind the wheel, one post beside each strap.
  const barX = BED.back - 0.1;
  const tread = center.y + Math.sqrt(TREAD_RADIUS ** 2 - STRAP_Z ** 2);
  const barY = tread - 0.05;
  const postZ = STRAP_Z + 0.09;
  parts.add(
    'hard',
    rope(
      roundCorners([
        { at: v(barX, BED.top - 0.05, -postZ), radius: 0 },
        { at: v(barX, barY, -postZ), radius: 0.055 },
        { at: v(barX, barY, postZ), radius: 0.055 },
        { at: v(barX, BED.top - 0.05, postZ), radius: 0 },
      ]),
      BAR,
      12,
    ),
    PALETTE.shellDark,
  );
  for (const side of [-1, 1]) {
    // A socket on the edge of the bed holds each post.
    parts.add(
      'hard',
      rod(
        v(barX, BED.top - 0.075, side * postZ),
        v(barX, BED.top + 0.05, side * postZ),
        BAR + 0.012,
        18,
      ),
      PALETTE.fitting,
    );
    parts.add(
      'hard',
      softBox([0.12, 0.07, 0.07], [barX + 0.05, BED.top - 0.04, side * postZ], 0.012),
      PALETTE.fitting,
    );
    addLashing(parts, center, side * STRAP_Z, tread, v(barX, barY, side * STRAP_Z));
  }
}

/** A sheet bent to the curve of the tread, on two arms that reach out from the bed. */
function addSaddle(parts: PartBin, center: Vector3): void {
  const width = WHEEL.width * 0.72;
  const reach = 0.47;
  const steps = 16;
  const frames = Array.from({ length: steps + 1 }, (_, i) => {
    const angle = -reach + (2 * reach * i) / steps;
    const down = v(0, -Math.cos(angle), Math.sin(angle));
    return {
      origin: center.clone().addScaledVector(down, TREAD_RADIUS + 0.007),
      side: v(1, 0, 0),
      up: down,
    };
  });
  const half = width / 2;
  // Its long edges are rolled away from the tire.
  parts.add(
    'hard',
    sweepFrames(frames, [
      [-half, 0.03],
      [-half, 0.006],
      [-half + 0.008, 0],
      [half - 0.008, 0],
      [half, 0.006],
      [half, 0.03],
      [half - 0.012, 0.03],
      [half - 0.012, 0.014],
      [-half + 0.012, 0.014],
      [-half + 0.012, 0.03],
    ]),
    PALETTE.shell,
  );
  const [from, to] = [BED.back + 0.04, center.x - WHEEL.width / 2 + 0.005];
  for (const side of [-1, 1])
    parts.add(
      'hard',
      softBox(
        [from - to, 0.07, 0.07],
        [(from + to) / 2, BED.top - 0.005, side * STRAP_Z],
        0.014,
        [0, 0, 0],
        1,
      ),
      PALETTE.shellDark,
    );
}

/** A strap with a sewn eye around the hoop, over the tread, and down the face to a ring. */
function addLashing(parts: PartBin, center: Vector3, z: number, tread: number, bar: Vector3): void {
  const outer = center.x - WHEEL.width / 2 - 0.004;
  const inner = center.x + WHEEL.width / 2;
  const path: Spot[] = [];
  const turn = BAR + 0.002;
  // Around the hoop: up its front, over it, and off toward the wheel.
  for (let i = 0; i <= 8; i += 1) {
    const angle = -2.1 + (i / 8) * 3.5;
    const normal = v(Math.cos(angle), Math.sin(angle), 0);
    path.push({ point: bar.clone().addScaledVector(normal, turn), normal });
  }
  const top = tread + 0.004;
  path.push({ point: v(inner - 0.035, top, z), normal: v(0.2, 1, 0).normalize() });
  for (const share of [0.35, 0.7])
    path.push({ point: v(inner - WHEEL.width * share, top, z), normal: v(0, 1, 0) });
  const round = 0.045;
  for (let i = 0; i <= 5; i += 1) {
    const angle = (i / 5) * (Math.PI / 2);
    const normal = v(-Math.sin(angle), Math.cos(angle), 0);
    path.push({
      point: v(outer + round, top - round, z).addScaledVector(normal, round),
      normal,
    });
  }
  const low = 2 * center.y - tread + 0.16;
  for (let i = 1; i <= 4; i += 1)
    path.push({
      point: v(outer, top - round + ((low - top + round) * i) / 4, z),
      normal: v(-1, 0, 0),
    });
  const ring = deltaRing(parts, {
    foot: v(outer + 0.006, BED.top + 0.022, z),
    pull: v(-0.05, 1, 0),
    across: v(0, 0, 1),
    strapWidth: 0.055,
    detail: 0.6,
    heightMeters: 0.06,
  });
  strap(parts, path, {
    widthMeters: 0.055,
    ring,
    bendMeters: 0.04,
    foldBackMeters: 0.1,
    buckle: 'cam',
    buckleMeters: 0.42,
  });
}
