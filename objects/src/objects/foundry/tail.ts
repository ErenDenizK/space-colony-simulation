import { type Color, Vector3 } from 'three';
import { blend, PALETTE, shade, wornEdges } from '../../kit/palette';
import {
  gridSurface,
  lerp,
  type PartBin,
  profileRing,
  rod,
  roundedRectangle,
  smoothstep,
  softBox,
} from '../../kit/shapes';
import { type Spot } from '../../kit/soft-parts';
import { sweepFrames } from '../../kit/soft-strap';
import { seat } from '../../kit/hall/seat';
import { Skin, tape } from '../../kit/hall/skin';
import { crateSolid, TrimmingBin } from '../../kit/hall/trim';
import { v } from '../../../../buildings/power-kit/plain';
import { DOOR, DOOR_SOLID, placeOf, pointAt, RAIL, shareAtHeight, TAIL, taut, TOWER } from './form';

const STRAPS = [0, 0.05, 0.19, 0.33, 0.47, 0.61, 0.75, 0.88, 1];
const REAR_STRAPS: readonly number[] = [0, 0.05, 0.33, 0.61, 0.88, 1];
/** The ridge lies below the spine with the plates. */
const RIDGE = 0.5;
const SKIRT = 0.9;

/** Slag dust has stained the skirt, and one length was cut from an old cover. */
function rearCloth(t: number, s: number): Color {
  if (s > SKIRT) return blend(PALETTE.shell, PALETTE.ballast, 0.4);
  const isOld = t > 0.33 && t < 0.61;
  const dust = 0.34 * smoothstep(0.7, 0.54, s);
  return blend(isOld ? OLD : PALETTE.canvas, PALETTE.canvasSoil, dust);
}
const OLD = blend(PALETTE.ballast, PALETTE.webbing, 0.25);

/** The way out for plates, in the wall at the right end. */
const HATCH = { y: 1.93, width: 1.7, height: 2.9, radius: 0.36 } as const;
const TOWER_SOLID = crateSolid([TOWER.x, TOWER.top / 2], [TOWER.width, TOWER.top + 1], 0.02, [
  TOWER.z - TOWER.depth / 2,
  TOWER.z + TOWER.depth / 2,
]);

export function addTail(parts: PartBin): void {
  const outside = new TrimmingBin(parts, [DOOR_SOLID, TOWER_SOLID]);
  const cloth = {
    taut,
    straps: STRAPS,
    swellMeters: 0.21,
    detail: 0.9,
    against: [DOOR_SOLID, TOWER_SOLID],
    // Heat has browned the cloth next to the furnace.
    tone: ({ x }: Vector3) => 1 - 0.2 * Math.exp(-Math.max(0, x - 0.9) / 0.9),
  };
  const skin = new Skin({ ...cloth, seams: [0, 0.2, 0.36, RIDGE] });
  skin.addTo(outside);
  // Behind there is no door to hold, so the cloth hangs from the ridge between fewer straps.
  const rear = new Skin({
    ...cloth,
    straps: REAR_STRAPS,
    seams: [RIDGE, SKIRT, 1],
    swellMeters: 0.26,
    dyed: rearCloth,
  });
  rear.addTo(outside);
  STRAPS.slice(1, -1).forEach((t, i) => {
    const isWhole = REAR_STRAPS.includes(t);
    tape(outside, skin.strapPath(t, 0.004, isWhole ? 0.996 : RIDGE, isWhole ? 40 : 20), {
      width: 0.09,
    });
    for (const s of isWhole ? [0.09, 0.91] : [0.09]) {
      const { point, normal } = taut(t, s);
      const turn = Math.atan2(normal.x, normal.z);
      const at = point.addScaledVector(normal, 0.03 + 0.005 * Math.sin(i * 2));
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
  for (const [sheet, s] of [
    [skin, 0.2],
    [rear, SKIRT],
  ] as const)
    tape(
      outside,
      Array.from({ length: 50 }, (_, i): Spot => sheet.at(lerp(0.004, 0.996, i / 49), s, 0.01)),
      { width: 0.07, color: shade(PALETTE.webbing, 0.92) },
    );
  seat(parts, {
    center: [DOOR.x, (DOOR.bottom + DOOR.top) / 2],
    size: [DOOR.width, DOOR.top - DOOR.bottom],
    radius: 0.34,
    toGround: true,
    spotAt: (x, y) => taut(placeOf(x), shareAtHeight(x, y)),
    inside: v(DOOR.x, 1.4, TAIL.z),
  });
  addEnd(parts);
}

/** A frame at the right end, and a wall with a hatch through which the rail comes out. */
function addEnd(parts: PartBin): void {
  const steps = 48;
  const outline = Array.from({ length: steps + 1 }, (_, i) => pointAt(1, i / steps));
  const frames = outline.map((origin, i) => {
    const along = outline[Math.min(steps, i + 1)]!.clone().sub(outline[Math.max(0, i - 1)]!);
    const side = v(0, along.z, -along.y).normalize();
    if (side.dot(v(0, origin.y - 0.8, origin.z - TAIL.z)) < 0) side.negate();
    return { origin, side, up: v(1, 0, 0) };
  });
  parts.add(
    'hard',
    sweepFrames(
      frames,
      [
        [-0.26, -0.2],
        [0.1, -0.2],
        [0.2, -0.1],
        [0.2, 0.16],
        [0.14, 0.22],
        [-0.18, 0.22],
        [-0.26, 0.14],
      ],
      false,
    ),
    wornEdges(PALETTE.shell),
  );
  // The wall is a fan of cloth between frame and hatch, drawn tight.
  const x = TAIL.to;
  const at = (a: number, b: number, c: number): Vector3 => v(x + c, HATCH.y + b, RAIL.z - a);
  const hole = roundedRectangle(HATCH.width + 0.2, HATCH.height + 0.2, HATCH.radius + 0.1, 8);
  const around = hole.map(({ x: a, y: b }) => {
    const inner = at(a, b, 0.06);
    // Straight out from the middle of the hatch to the frame.
    let best = outline[0]!;
    let most = -Infinity;
    const way = v(0, b, -a).normalize();
    for (const p of outline) {
      const to = p
        .clone()
        .sub(at(0, 0, 0))
        .normalize();
      if (to.dot(way) > most) [best, most] = [p, to.dot(way)];
    }
    const outer = most > 0.97 ? best.clone() : inner.clone().setY(0.02);
    return [inner, outer] as const;
  });
  const rows = [0, 0.12, 0.5, 0.88, 1].map((u) =>
    around.map(([inner, outer]) =>
      inner
        .clone()
        .lerp(outer, u)
        .add(v(0.13 * Math.sin(Math.PI * u) ** 0.6, 0, 0)),
    ),
  );
  parts.add('canvas', gridSurface(rows, { closed: true }), (_p, _n, index) =>
    shade(PALETTE.canvas, index < around.length || index >= around.length * 4 ? 0.8 : 1),
  );
  parts.add(
    'hard',
    profileRing(
      { ...HATCH, cornerSteps: 8 },
      [
        [0.16, 0],
        [0.16, 0.14],
        [0.1, 0.2],
        [0, 0.18],
        [0, -0.4],
        [0.16, -0.4],
      ],
      at,
      { closeProfile: true },
    ),
    wornEdges(PALETTE.shellDark),
  );
  // Strips of cloth hang in the way out. The rail passes above them.
  for (let i = 0; i < 6; i += 1)
    parts.add(
      'canvas',
      softBox(
        [0.02, 2.05, 0.27],
        [x - 0.08 + 0.02 * (i % 2), 1.56, RAIL.z - 0.7 + i * 0.28],
        0.004,
        [0, 0.05 * Math.sin(i * 4), 0.02 * Math.sin(i * 7)],
      ),
      shade(PALETTE.ballast, 0.92 + 0.08 * (i % 2)),
    );
  parts.add('hard', softBox([0.04, 2.9, 1.7], [x - 0.3, 1.93, RAIL.z], 0.004), PALETTE.rubber);
  // The rail, and the post that carries its end.
  const end = RAIL.to;
  parts.add(
    'hard',
    softBox([end - x + 0.4, 0.2, 0.14], [(end + x - 0.4) / 2, RAIL.y + 0.12, RAIL.z], 0.02),
    PALETTE.shellDark,
  );
  for (const side of [-1, 1])
    parts.add(
      'hard',
      rod(v(end - 0.25, 0, RAIL.z + side * 0.95), v(end - 0.25, RAIL.y + 0.18, RAIL.z), 0.06, 10),
      PALETTE.shellDark,
    );
  parts.add(
    'hard',
    softBox([0.24, 0.3, 0.26], [end - 0.2, RAIL.y + 0.1, RAIL.z], 0.03),
    PALETTE.accent,
  );
}
