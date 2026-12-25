import { Vector3 } from 'three';
import { blend, PALETTE } from '../../kit/palette';
import { button, type PartBin, rope, softBox } from '../../kit/shapes';
import { clampRing, deltaRing, quilt, type Spot, stitches, strap } from '../../kit/soft-parts';
import {
  BED,
  CAB,
  CAB_BACK,
  LOAD_BACK,
  LOAD_FRONT,
  LOAD_HALF_WIDTH,
  type LoadShape,
  roundCorners,
} from './form';

/** Where straps cross the cover, as shares of its length. */
export const STRAPS = [0.34, 0.68] as const;
const v = (x: number, y: number, z: number): Vector3 => new Vector3(x, y, z);

/** The swollen cover: a place on it for shares of its length and of its width. */
export type Cover = (u: number, across: number, liftMeters?: number) => Spot;

export function addLoad(
  parts: PartBin,
  shape: LoadShape,
  options: { seed: number; wear: number; /** Place of the repair, 0 to 1. */ patchAt: number },
): Cover {
  const { seed, wear, patchAt } = options;
  const length = LOAD_FRONT - LOAD_BACK;
  const cover = (u: number, w: number): Spot => {
    const x = LOAD_FRONT - u * length;
    const alongV = shape.coverAt(x, w + 0.004).sub(shape.coverAt(x, w - 0.004));
    const alongU = shape.coverAt(x - 0.01, w).sub(shape.coverAt(x + 0.01, w));
    return { point: shape.coverAt(x, w), normal: alongV.cross(alongU).normalize() };
  };
  const swollen = quilt(parts, cover, {
    sizeMeters: [length, 2.6],
    strapsU: STRAPS,
    strapsV: [0.5],
    swellMeters: 0.08,
    foldMeters: 0.006,
    perMeter: 11,
    hemRadius: 0.014,
    seed,
    group: 'cover',
    hemGroup: 'canvas',
  });
  // The end at the tail. The other end is open, clamped round the back of the cab.
  quilt(
    parts,
    (u, w) => {
      const top = shape.coverAt(LOAD_BACK, u);
      // It begins above the hem of the clamp, which covers its lower edge.
      const rise = top.y - BED.top;
      const low = Math.min(0.12, rise * 0.5);
      return { point: top.setY(BED.top + low + (rise - low) * w), normal: v(-1, 0, 0) };
    },
    {
      sizeMeters: [1.96, 1],
      swellMeters: 0.05,
      foldMeters: 0,
      hemRadius: 0,
      perMeter: 7,
      seed,
      group: 'cover',
    },
  );
  addClamps(parts, shape);

  // Each strap leaves the ridge on both sides and ends in a ring on the edge of the bed.
  for (const u of STRAPS)
    for (const side of [1, -1]) {
      const x = LOAD_FRONT - u * length;
      const path = Array.from({ length: 15 }, (_, i) => {
        const w = 0.5 - side * (i / 14) * 0.367;
        return swollen(u, w, 0.006);
      });
      const ring = deltaRing(parts, {
        foot: v(x, BED.top - 0.03, side * (BED.halfWidth + 0.028)),
        pull: v(0, 1, -side * 0.12),
        across: v(1, 0, 0),
        strapWidth: 0.055,
        detail: 0.6,
      });
      strap(parts, path, {
        widthMeters: 0.055,
        ring,
        bendMeters: 0.2,
        foldBackMeters: 0.12,
        // It is tightened from the door side, and only sewn on the other.
        ...(side > 0 && { buckle: 'cam' as const, buckleMeters: 0.2 }),
        stitched: side > 0,
      });
      parts.add(
        'hard',
        softBox([0.09, 0.05, 0.03], [x, BED.top - 0.035, side * (BED.halfWidth + 0.012)], 0.0088),
        PALETTE.fitting,
      );
    }

  if (wear > 0.25) addPatch(parts, swollen, patchAt);
  addBed(parts);
  return swollen;
}

/**
 * The cover is held all around: one bolted ring runs over the arch against the back wall of the cab,
 * and the same ring runs along the edge of the bed from one foot of the arch to the other.
 */
function addClamps(parts: PartBin, shape: LoadShape): void {
  const steps = 34;
  const depth = CAB_BACK - LOAD_FRONT + 0.004;
  const low = v(0, BED.top - 0.03, 0);
  const arch = Array.from({ length: steps + 1 }, (_, i) => shape.coverAt(LOAD_FRONT, i / steps));
  clampRing(parts, [arch[0]!.clone().setY(low.y), ...arch, arch.at(-1)!.clone().setY(low.y)], {
    toHard: v(1, 0, 0),
    inside: v(LOAD_FRONT, BED.top + 0.1, 0),
    barWidthMeters: depth,
    hemMeters: 0.055,
    stitched: false,
    boltSpacingMeters: 0.46,
    boltsAboveMeters: BED.top + 0.08,
  });
  const y = BED.top + 0.062;
  const edge = LOAD_HALF_WIDTH + 0.006;
  const tail = LOAD_BACK - 0.012;
  clampRing(
    parts,
    roundCorners([
      { at: v(LOAD_FRONT + 0.03, y, edge), radius: 0 },
      { at: v(tail, y, edge), radius: 0.02 },
      { at: v(tail, y, -edge), radius: 0.02 },
      { at: v(LOAD_FRONT + 0.03, y, -edge), radius: 0 },
    ]),
    {
      toHard: v(0, -1, 0),
      inside: v((LOAD_FRONT + LOAD_BACK) / 2, y, 0),
      hemMeters: 0.055,
      stitched: false,
      boltSpacingMeters: 0.46,
    },
  );
}

/** One sewn repair, low on the flank where a stone or a tool once went through. */
function addPatch(
  parts: PartBin,
  swollen: (u: number, w: number, lift?: number) => Spot,
  place: number,
): void {
  // In the last bay or in the first one, never under a strap.
  const u0 = place < 0.5 ? 0.76 + place * 0.14 : 0.08 + (place - 0.5) * 0.2;
  const w0 = 0.11 + 0.08 * ((place * 7) % 1);
  const [u1, w1] = [u0 + 0.11, w0 + 0.07];
  const steps = 8;
  const at = (a: number, b: number, lift: number): Spot =>
    swollen(u0 + (u1 - u0) * a, w0 + (w1 - w0) * b, lift);
  const edge = Array.from({ length: steps * 4 + 1 }, (_, i) => {
    const s = i / steps;
    if (s <= 1) return [s, 0] as const;
    if (s <= 2) return [1, s - 1] as const;
    if (s <= 3) return [3 - s, 1] as const;
    return [0, 4 - s] as const;
  });
  quilt(parts, (a, b) => at(a, b, 0.004), {
    sizeMeters: [0.25, 0.2],
    swellMeters: 0.003,
    foldMeters: 0,
    perMeter: 12,
    hemRadius: 0.003,
    group: 'cover',
    color: blend(PALETTE.canvas, PALETTE.canvasSoil, 0.45),
  });
  stitches(
    parts,
    edge.map(([a, b]) => at(0.06 + a * 0.88, 0.07 + b * 0.86, 0.007)),
    { lengthMeters: 0.012, spacingMeters: 0.02 },
  );
}

function addBed(parts: PartBin): void {
  const [length, x] = [BED.front - BED.back, (BED.front + BED.back) / 2];
  parts.add(
    'hard',
    softBox([length, 0.05, BED.halfWidth * 2 - 0.03], [x, BED.top - 0.045, 0], 0),
    PALETTE.shellDark,
  );
  // A folded edge runs all around the tray and catches the light.
  for (const side of [-1, 1])
    parts.add(
      'hard',
      softBox(
        [length, 0.085, 0.045],
        [x, BED.top - 0.035, side * (BED.halfWidth - 0.02)],
        0.014,
        [0, 0, 0],
        1,
      ),
      PALETTE.shell,
    );
  parts.add(
    'hard',
    softBox([0.045, 0.085, BED.halfWidth * 2], [BED.back, BED.top - 0.035, 0], 0.014, [0, 0, 0], 1),
    PALETTE.shell,
  );
}

/** A quilted pad over the roof of the cab, as on the house: it keeps the heat in. */
export function addRoofPad(parts: PartBin, seed: number): void {
  const { center, width, height, radius } = CAB;
  const top = center.y + height / 2;
  const [arc, run] = [(radius * Math.PI) / 2, width - radius * 2];
  const reach = arc * 0.98;
  const total = run + reach * 2;
  const outline = (u: number): Spot => {
    const s = u * total - reach;
    if (s >= 0 && s <= run) return { point: v(CAB_BACK + radius + s, top, 0), normal: v(0, 1, 0) };
    const [side, angle] = s < 0 ? [-1, -s / radius] : [1, (s - run) / radius];
    const normal = v(side * Math.sin(angle), Math.cos(angle), 0);
    const corner = v(side < 0 ? CAB_BACK + radius : CAB_BACK + radius + run, top - radius, 0);
    return { point: corner.addScaledVector(normal, radius), normal };
  };
  const [near, far] = [0.885, -0.985];
  const pad = quilt(
    parts,
    (u, w) => {
      const { point, normal } = outline(u);
      return { point: point.addScaledVector(normal, 0.004).setZ(near + (far - near) * w), normal };
    },
    {
      sizeMeters: [total, near - far],
      strapsV: PAD_STRAPS,
      swellMeters: 0.055,
      foldMeters: 0.005,
      perMeter: 7,
      hemRadius: 0.013,
      seed,
    },
  );
  for (const w of PAD_STRAPS) {
    const path = Array.from({ length: 22 }, (_, i) => pad(0.012 + (i / 21) * 0.976, w, 0.005));
    strap(parts, path, { widthMeters: 0.055, stitched: true });
    for (const end of [path[0]!, path.at(-1)!]) {
      // A bolted bar holds each end of the strap on the shell.
      const across = v(0, 0, 0.05);
      const at = end.point.clone().addScaledVector(end.normal, 0.012);
      parts.add(
        'hard',
        rope([at.clone().sub(across), at, at.clone().add(across)], 0.014, 10),
        PALETTE.fitting,
      );
      for (const z of [-0.042, 0.042])
        parts.add(
          'fittings',
          button(
            at
              .clone()
              .add(v(0, 0, z))
              .addScaledVector(end.normal, 0.008),
            end.normal,
            0.012,
            0.01,
            6,
          ),
          PALETTE.steel,
        );
    }
  }
}
const PAD_STRAPS = [0.32, 0.68] as const;
