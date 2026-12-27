import { ExtrudeGeometry, Shape, Vector3 } from 'three';
import type { Footing } from '../../contract';
import { Bench, bolt, OUT, stepsFor, stud } from '../../kit/hard-space';
import { hinge } from '../../kit/hard-parts';
import { PALETTE, wornEdges } from '../../kit/palette';
import { type PartBin, profileRing, rod, rope, softBox } from '../../kit/shapes';
import { boxLoop, contactShade, soilLip } from '../../kit/soft-parts';
import { at3, BOX, FRONT_Z } from './layout';
import { CABIN, FLOOR_Y } from './cabin';

const THICKNESS = 0.09;
const STEPS = 9;
/** The cheeks stand just inside the folded edge, so that the treads take the full width. */
const CHEEK_X = 1.1;
/** The rails run in one plane with the frame of the crate and end on it. */
const RAIL_X = 1.215;
const RAIL_STAND = 0.38;
const RAIL_RADIUS = 0.023;

/** The front of the cabin in one piece: it hinges at the sill, and its inner side is the stair. */
export function addStair(parts: PartBin, footing: Footing): void {
  const length = BOX.height - 0.08;
  const width = BOX.width - 0.02;
  const pivot = at3(CABIN.x, FLOOR_Y - 0.06, FRONT_Z + 0.07);
  const fall = Math.asin(Math.min(0.99, (pivot.y + 0.01) / length));
  const down = at3(0, -Math.sin(fall), Math.cos(fall));
  const out = at3(0, Math.cos(fall), Math.sin(fall));
  // x to the right, y up along the flap, z out of its inner side.
  const bench = new Bench(parts, {
    at: { position: pivot, facing: out, up: down.clone().negate() },
  });
  addPlate(bench, width, length);
  addTreads(parts, bench, { pivot, down, out, length, fall });
  for (const side of [-1, 1] as const) addRail(parts, bench, side, length, fall, pivot);
  for (const x of [-0.62, 0.62])
    hinge(parts, {
      at: { position: pivot.clone().add(new Vector3(x, 0.02, -0.03)), up: [1, 0, 0] },
      height: 0.32,
      leafReach: 0,
      frameReach: 0,
    });
  const foot = pivot.clone().addScaledVector(down, length - 0.04);
  const loop = boxLoop(foot.setY(0), width - BOX.radius, 0.16, 0.05);
  if (footing === 'deck') contactShade(parts, loop, { reachMeters: 0.2 });
  else
    soilLip(parts, footing, loop, {
      heightMeters: 0.06,
      reachMeters: 0.4,
      overlapMeters: 0.015,
      shade: 0.3,
      detail: 0.6,
      seed: 4,
    });
}

/** A sheet with its edge folded up all around, as the front of a crate has to be to stay flat. */
function addPlate(bench: Bench, width: number, length: number): void {
  const r = BOX.radius;
  const w = width / 2 - 0.02;
  const [top, bottom] = [-0.02, -length + 0.02];
  const c = r - 0.02;
  const shape = new Shape();
  shape.moveTo(-w, top - c);
  shape.lineTo(-w, bottom + c);
  shape.absarc(-w + c, bottom + c, c, Math.PI, Math.PI * 1.5, false);
  shape.lineTo(w - c, bottom);
  shape.absarc(w - c, bottom + c, c, -Math.PI / 2, 0, false);
  shape.lineTo(w, top - c);
  shape.absarc(w - c, top - c, c, 0, Math.PI / 2, false);
  shape.lineTo(-w + c, top);
  shape.absarc(-w + c, top - c, c, Math.PI / 2, Math.PI, false);
  bench.add(
    'hard',
    new ExtrudeGeometry(shape, {
      depth: 0.03,
      bevelEnabled: false,
      curveSegments: stepsFor(r),
    }).translate(0, 0, -THICKNESS + 0.012),
    PALETTE.shell,
  );
  bench.add(
    'hard',
    profileRing(
      { width, height: length, radius: r, cornerSteps: stepsFor(r) },
      [
        [-0.016, -THICKNESS],
        [0, -THICKNESS + 0.016],
        [0, -0.016],
        [-0.016, 0],
        [-0.055, 0],
        [-0.068, -0.012],
        [-0.072, -THICKNESS + 0.03],
      ],
      (x, y, z) => at3(x, y - length / 2, z),
    ),
    wornEdges(PALETTE.shell),
  );
}

interface Slope {
  pivot: Vector3;
  down: Vector3;
  out: Vector3;
  length: number;
  fall: number;
}

/** Level boards from cheek to cheek, of the wood that the decks of the houses are made of. */
function addTreads(parts: PartBin, bench: Bench, slope: Slope): void {
  const { pivot, down, out, length, fall } = slope;
  for (const side of [-1, 1])
    bench.add(
      'hard',
      softBox(
        [0.045, length - 0.42, 0.2],
        [side * CHEEK_X, -length / 2, 0.04],
        0.016,
        [0, 0, 0],
        2,
      ),
      PALETTE.shellDark,
    );
  for (let i = 1; i <= STEPS; i += 1) {
    const along = ((i / (STEPS + 1)) * pivot.y) / Math.sin(fall);
    const at = pivot.clone().addScaledVector(down, along).addScaledVector(out, 0.075);
    // Two boards with a gap: grit from the soles falls through.
    for (const [dz, depth] of [
      [-0.055, 0.115],
      [0.069, 0.115],
    ] as const)
      parts.add(
        'hard',
        softBox([CHEEK_X * 2 - 0.045, 0.05, depth], [at.x, at.y, at.z + dz], 0.014),
        PALETTE.woodDark,
      );
    for (const side of [-1, 1])
      parts.add(
        'hard',
        softBox(
          [0.035, 0.03, 0.2],
          [at.x + side * (CHEEK_X - 0.04), at.y - 0.038, at.z + 0.005],
          0.008,
        ),
        PALETTE.fitting,
      );
  }
}

/**
 * One straight rail from the foot of the stair to the frame of the crate, where it meets the hand
 * of somebody who stands in the opening. Its upper end is pinned, so that the flap can close.
 */
function addRail(
  parts: PartBin,
  bench: Bench,
  side: 1 | -1,
  length: number,
  fall: number,
  pivot: Vector3,
): void {
  const x = side * RAIL_X;
  const low = -length + 0.36;
  // Where the line of the rail comes a hand's width before the face of the frame.
  const [cos, sin] = [Math.cos(fall), Math.sin(fall)];
  const face = FRONT_Z + 0.008;
  const rise = (pivot.z + RAIL_STAND * sin - face - 0.09) / cos;
  const top = bench.space(x, rise, RAIL_STAND);
  const before = bench.space(x, rise - 0.12, RAIL_STAND);
  const corner = top.clone();
  const end = at3(top.x, top.y + 0.02, face);
  const bend = Array.from({ length: 11 }, (_, i) => {
    const t = i / 10;
    return before
      .clone()
      .multiplyScalar((1 - t) ** 2)
      .addScaledVector(corner, 2 * t * (1 - t))
      .addScaledVector(end.clone().setZ(face + 0.03), t * t);
  });
  const turn = 0.11;
  const foot = Array.from({ length: 9 }, (_, i) => {
    const a = (i / 8) * (Math.PI / 2);
    return bench.space(x, low + turn * (1 - Math.sin(a)), RAIL_STAND - turn * (1 - Math.cos(a)));
  }).reverse();
  parts.add(
    'hard',
    rope([bench.space(x, low, -0.01), ...foot, ...bend, end], RAIL_RADIUS, 14),
    PALETTE.accent,
  );
  bench.add('fittings', stud(at3(x, low, 0), OUT, 0.052, 0.012, 24), PALETTE.steel);
  // Posts carry it on the way.
  for (const y of [-length * 0.5, -length * 0.16]) {
    parts.add(
      'hard',
      rod(bench.space(x, y, -0.01), bench.space(x, y, RAIL_STAND), 0.015, 12),
      PALETTE.fitting,
    );
    bench.add('fittings', stud(at3(x, y, 0), OUT, 0.036, 0.012, 20), PALETTE.steel);
    parts.add(
      'hard',
      rod(bench.space(x, y - 0.035, RAIL_STAND), bench.space(x, y + 0.035, RAIL_STAND), 0.03, 16),
      PALETTE.fitting,
    );
  }
  const socket = new Bench(parts, { at: { position: end } });
  socket.add('hard', softBox([0.09, 0.17, 0.024], [0, 0, 0], 0.011), PALETTE.fitting);
  socket.add('hard', stud(at3(0, 0, 0.012), OUT, 0.036, 0.05, 20), PALETTE.fitting);
  for (const dy of [-0.06, 0.06]) socket.add('fittings', bolt(0, dy, 0.012, 0.011), PALETTE.steel);
}
