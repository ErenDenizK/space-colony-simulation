import { Color, type Mesh, Vector3 } from 'three';
import { createLitCloth } from '../house/glow';
import { blend, PALETTE, shade, wornEdges } from '../../kit/palette';
import { gridSurface, lerp, type PartBin, rope, smoothstep, softBox } from '../../kit/shapes';
import { type Spot } from '../../kit/soft-parts';
import { sweepFrames } from '../../kit/soft-strap';
import type { SurfaceKit } from '../../kit/surfaces';
import { seat } from '../../kit/hall/seat';
import { Skin, tape } from '../../kit/hall/skin';
import { TrimmingBin } from '../../kit/hall/trim';
import {
  DOOR,
  DOOR_SOLID,
  LEFT_EAVE,
  LINTEL,
  MOUTH,
  outlineAt,
  outwardAt,
  placeOf,
  pointAt,
  RIGHT_EAVE,
  rightAt,
  taut,
} from './form';

const warm = new Color(1, 0.8, 0.5);
const deep = new Color(0.92, 0.42, 0.13);
/** The hoops stand closer together where the hall bends down at its back. */
const HOOPS = [0, 1.55, 3.1, 4.65, 6.2, 7.5].map((d) => placeOf(MOUTH.z - d)).concat([0.8, 0.9, 1]);
const SEAMS = [0, LEFT_EAVE, 0.56, RIGHT_EAVE, 1];
/** Depth of the frame around the mouth, toward the inside. */
const FRAME_IN = 0.3;

const COAT = blend(PALETTE.shell, PALETTE.ballast, 0.55);
const OLD = blend(PALETTE.ballast, PALETTE.webbing, 0.25);

/**
 * The round end takes the wind, so its lower half wears a heavier cloth. One field of the roof was
 * burned through and has been replaced with what there was, and grit lies in the hollow of the roof.
 */
function hallCloth(t: number, s: number): Color {
  if (t > 0.9) return COAT;
  const isOld = t > HOOPS[2]! && t < HOOPS[3]! && s > SEAMS[1]! && s < SEAMS[2]!;
  const isRoof = smoothstep(LEFT_EAVE, 0.42, s) * smoothstep(RIGHT_EAVE, 0.7, s);
  const dust = 0.36 * isRoof * smoothstep(0.35, 0.6, t) * smoothstep(0.86, 0.72, t);
  return blend(isOld ? OLD : PALETTE.canvas, PALETTE.canvasSoil, dust);
}

/** Inner edge of the frame above a place along the mouth. */
function topAt(x: number): number {
  let [low, high] = [0, 1];
  for (let i = 0; i < 24; i += 1) {
    const middle = (low + high) / 2;
    const inner = outlineAt(middle).addScaledVector(outwardAt(middle), -FRAME_IN);
    if (MOUTH.x + inner.x < x) low = middle;
    else high = middle;
  }
  return outlineAt(low).addScaledVector(outwardAt(low), -FRAME_IN).y;
}

const TRANSOM = { left: MOUTH.x - 5.33, right: MOUTH.x + 4.93, bays: 9 } as const;

/** The soft hall with its hard mouth. */
export function addShell(parts: PartBin): void {
  const outside = new TrimmingBin(parts, [DOOR_SOLID]);
  const skin = new Skin({
    taut,
    straps: HOOPS,
    seams: SEAMS,
    swellMeters: 0.2,
    detail: 0.74,
    against: [DOOR_SOLID],
    dyed: hallCloth,
  });
  skin.addTo(outside);
  HOOPS.slice(1, -1).forEach((t, i) => {
    tape(outside, skin.strapPath(t, 0.004, 0.996, 36), { width: 0.09 });
    for (const s of [0.055, 0.95]) {
      const { point, normal } = taut(t, s);
      const turn = Math.atan2(normal.x, normal.z);
      const at = point.clone().addScaledVector(normal, 0.03 + 0.005 * Math.sin(i * 2));
      outside.add(
        'fittings',
        softBox([0.125, 0.12, 0.03], at.toArray(), 0.004, [0, turn, 0]),
        PALETTE.steel,
      );
      at.addScaledVector(normal, 0.024);
      outside.add(
        'hard',
        softBox([0.09, 0.08, 0.035], at.toArray(), 0.004, [0, turn, 0]),
        PALETTE.accent,
      );
    }
  });
  // Tapes along both eaves carry the load from hoop to hoop and down into the soil at the back.
  for (const s of [LEFT_EAVE, RIGHT_EAVE]) {
    const path = Array.from({ length: 56 }, (_, i): Spot =>
      skin.at(lerp(0, 0.994, i / 55), s, 0.012),
    );
    tape(outside, path, { width: 0.07, color: shade(PALETTE.webbing, 0.92) });
  }
  seat(parts, {
    center: [DOOR.front - DOOR.depth / 2, (DOOR.bottom + DOOR.top) / 2],
    size: [DOOR.depth, DOOR.top - DOOR.bottom],
    radius: 0.34,
    toGround: true,
    spotAt: rightAt,
    // Seen from the side, so the ways along the wall run in depth.
    turn: ({ x, y }) => new Vector3(0, y, x),
    inside: new Vector3(2, 1.5, 1),
  });
  addMouth(parts);
  addTransom(parts);
  addCurtain(parts);
  addInside(parts);
}

/** A frame of pressed steel. The hall was folded behind it when it came. */
function addMouth(parts: PartBin): void {
  const steps = 72;
  const frames = Array.from({ length: steps + 1 }, (_, i) => {
    const s = i / steps;
    const { x, y } = outlineAt(s);
    const out = outwardAt(s);
    return {
      origin: new Vector3(MOUTH.x + x, y - (i === 0 || i === steps ? 0.06 : 0), MOUTH.z),
      side: new Vector3(out.x, out.y, 0),
      up: new Vector3(0, 0, 1),
    };
  });
  parts.add(
    'hard',
    sweepFrames(
      frames,
      [
        [-FRAME_IN, -0.34],
        [0.12, -0.34],
        [0.24, -0.22],
        [0.24, 0.2],
        [0.19, 0.25],
        [-0.2, 0.25],
        [-FRAME_IN, 0.16],
      ],
      false,
    ),
    wornEdges(PALETTE.shell),
  );
  // A dark ledge steps in behind the front, so that the frame looks as thick as it is.
  parts.add(
    'hard',
    sweepFrames(
      frames,
      [
        [-FRAME_IN - 0.1, -0.2],
        [-FRAME_IN + 0.02, -0.2],
        [-FRAME_IN + 0.02, 0.05],
        [-FRAME_IN - 0.1, 0.05],
      ],
      false,
    ),
    PALETTE.shellDark,
  );
  // Joints of the four pieces that it was carried in.
  for (const s of [0.13, LEFT_EAVE + 0.075, RIGHT_EAVE - 0.07, 0.9]) {
    const { x, y } = outlineAt(s);
    const out = outwardAt(s);
    const turn = Math.atan2(out.y, out.x);
    parts.add(
      'hard',
      softBox(
        [0.64, 0.42, 0.66],
        [MOUTH.x + x - out.x * 0.02, y - out.y * 0.02, MOUTH.z - 0.04],
        0.03,
        [0, 0, turn],
        1,
      ),
      PALETTE.shellDark,
    );
  }
  for (const s of [0, 1]) {
    const { x } = outlineAt(s);
    parts.add(
      'hard',
      softBox([0.95, 0.09, 0.95], [MOUTH.x + x, 0.035, MOUTH.z - 0.04], 0.03, [0, 0, 0], 1),
      PALETTE.fitting,
    );
  }
  const wide = TRANSOM.right - TRANSOM.left + 0.24;
  const middle = (TRANSOM.right + TRANSOM.left) / 2;
  parts.add(
    'hard',
    softBox([wide, LINTEL.height, 0.3], [middle, LINTEL.y, MOUTH.z - 0.06], 0.035, [0, 0, 0], 1),
    PALETTE.shellDark,
  );
}

/** The place of the lit cloth above the lintel: `u` from left to right, `v` upward. */
function transomAt(u: number, v: number): Vector3 {
  const x = lerp(TRANSOM.left, TRANSOM.right, u);
  const low = LINTEL.y + LINTEL.height / 2 - 0.02;
  const high = Math.max(low + 0.02, topAt(x) + 0.03);
  const bay = Math.abs(Math.sin(u * TRANSOM.bays * Math.PI)) ** 0.7;
  const swell = 0.17 * bay * Math.sin(Math.PI * Math.min(1, v * 0.96 + 0.02)) ** 0.6;
  return new Vector3(x, lerp(low, high, v), MOUTH.z - 0.1 + swell);
}

function addTransom(parts: PartBin): void {
  for (let i = 1; i < TRANSOM.bays; i += 1) {
    const u = i / TRANSOM.bays;
    const path = Array.from({ length: 5 }, (_, k): Spot => ({
      point: transomAt(u, k / 4).add(new Vector3(0, 0, 0.012)),
      normal: new Vector3(0, 0, 1),
    }));
    tape(parts, path, { width: 0.07 });
  }
}

/** Light from the hall stands in the cloth above the gate. */
export function createTransom(surfaces: SurfaceKit, light: number): Mesh {
  const columns = TRANSOM.bays * 8;
  const rows = Array.from({ length: 9 }, (_, r) =>
    Array.from({ length: columns + 1 }, (_, c) => transomAt(c / columns, r / 8)),
  );
  return createLitCloth(surfaces, rows, {
    name: 'transom',
    color: PALETTE.canvas,
    strength: 2.1 * light,
    texels: [TRANSOM.bays * 14, 40],
    glowAt: (u, v) => {
      const aside = Math.abs(((u * TRANSOM.bays) % 1) * 2 - 1);
      const seam = 1 - 0.78 * smoothstep(0.8, 0.98, aside);
      const glow = seam * (0.3 + 0.7 * (1 - v) ** 0.8) * (0.75 + 0.25 * Math.cos((u - 0.42) * 3.4));
      return deep.clone().lerp(warm, glow).multiplyScalar(glow);
    },
  });
}

/** The gate is a quilted curtain. It is drawn half to the right. */
function addCurtain(parts: PartBin): void {
  const [from, to] = [MOUTH.x + 2.15, MOUTH.x + 5.02];
  const top = LINTEL.y - LINTEL.height / 2 - 0.05;
  const z = MOUTH.z - 0.1;
  const folds = 7;
  const columns = folds * 8;
  const levels = [0, 0.03, 0.12, 0.13, 0.32, 0.33, 0.52, 0.53, 0.72, 0.73, 0.9, 0.97, 1];
  const rows = levels.map((v) =>
    Array.from({ length: columns + 1 }, (_, i) => {
      const u = i / columns;
      const wave = Math.sin(u * folds * Math.PI * 2);
      // Seams across hold the folds a little tighter.
      const seam = [0.125, 0.325, 0.525, 0.725].some((at) => Math.abs(v - at) < 0.01) ? 0.8 : 1;
      const deep = (0.1 + 0.075 * v) * seam;
      const x = lerp(from + 0.12 * Math.sin(v * 2.4), to - 0.42 * v ** 2, u);
      return new Vector3(x, lerp(top, 0.13, v), z + wave * deep + 0.05 * v * Math.sin(u * 4));
    }),
  );
  parts.add('canvas', gridSurface(rows, { flip: true }), (_p, _n, index) => {
    const wave = Math.sin(((index % (columns + 1)) / columns) * folds * Math.PI * 2);
    const level = levels[Math.floor(index / (columns + 1))]!;
    const seam = [0.125, 0.325, 0.525, 0.725].some((at) => Math.abs(level - at) < 0.01);
    return shade(PALETTE.canvas, (seam ? 0.8 : 0.96) + 0.08 * wave);
  });
  parts.add(
    'hard',
    rope([new Vector3(MOUTH.x - 5.2, top + 0.03, z), new Vector3(to, top + 0.03, z)], 0.035, 8),
    PALETTE.steel,
  );
  // The leading edge is stiff. A strap at the height of a hand draws it shut.
  parts.add(
    'hard',
    softBox([0.09, top - 0.2, 0.12], [from - 0.02, (top + 0.2) / 2, z + 0.02], 0.02, [0, 0, 0], 1),
    PALETTE.shellDark,
  );
  parts.add(
    'hard',
    softBox([0.05, 0.42, 0.07], [from - 0.03, 1.32, z + 0.12], 0.02, [0, 0, 0], 2),
    PALETTE.accent,
  );
  for (const y of [1.14, 1.5])
    parts.add(
      'hard',
      softBox([0.045, 0.045, 0.1], [from - 0.03, y, z + 0.09], 0.004),
      PALETTE.steel,
    );
}

/** What one sees through the gate of the hall itself: the lining and the hoops that hold it up. */
function addInside(parts: PartBin): void {
  const lining = blend(PALETTE.lining, PALETTE.canvas, 0.35);
  const ts = [0.03, 0.12, 0.22, 0.32, 0.42, 0.52, 0.62, CAPS[0], CAPS[1], CAPS[2]];
  const columns = 34;
  const rows = ts.map((t) =>
    Array.from({ length: columns + 1 }, (_, i) => {
      const { point, normal } = taut(t, i / columns);
      return point.addScaledVector(normal, -0.26);
    }),
  );
  parts.add('room', gridSurface(rows), (_p, _n, index) =>
    shade(lining, Math.floor(index / (columns + 1)) % 2 ? 1 : 0.94),
  );
  for (const t of HOOPS.slice(1, 6)) {
    const path = Array.from({ length: 31 }, (_, i) => {
      const { point, normal } = taut(t, i / 30);
      return point.addScaledVector(normal, -0.3);
    });
    parts.add('room', rope(path, 0.055, 6), PALETTE.shellDark);
  }
  // Purlins from the mouth to the back.
  for (const s of [LEFT_EAVE - 0.02, 0.56, RIGHT_EAVE + 0.02]) {
    const path = Array.from({ length: 9 }, (_, i) => {
      const { point, normal } = taut(lerp(0.02, 0.8, i / 8), s);
      return point.addScaledVector(normal, -0.38);
    });
    parts.add('room', rope(path, 0.045, 6), PALETTE.shellDark);
  }
  void pointAt;
}

/** Places on the round end, where the lining needs more rows. */
const CAPS = [0.74, 0.85, 0.94] as const;
