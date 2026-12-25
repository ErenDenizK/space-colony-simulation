import { type BufferGeometry, Color, ExtrudeGeometry, Path, Shape, Vector3 } from 'three';
import type { Space } from '../../kit/hard-space';
import { blend, PALETTE } from '../../kit/palette';
import {
  gridSurface,
  loftLoops,
  type PartBin,
  profileRing,
  rod,
  roundedRectangle,
  softBox,
} from '../../kit/shapes';
import { facePoint, frameHalfWidth, frameTop, liftedHeight, type Opening } from './printed-wall';
import type { ShellPlan } from './shell';

const clamp01 = (value: number): number => Math.min(1, Math.max(0, value));
const smooth = (u: number): number => u * u * (3 - 2 * u);

/** Moves a finished part into a space that only turns and shifts. */
export function carry(geometry: BufferGeometry, space: Space): BufferGeometry {
  if (!geometry.getAttribute('normal')) geometry.computeVertexNormals();
  const position = geometry.getAttribute('position');
  const normal = geometry.getAttribute('normal');
  const [p, n] = [new Vector3(), new Vector3()];
  for (let i = 0; i < position.count; i += 1) {
    p.fromBufferAttribute(position, i);
    n.fromBufferAttribute(normal, i).add(p);
    const at = space(p.x, p.y, p.z);
    n.copy(space(n.x, n.y, n.z)).sub(at);
    position.setXYZ(i, at.x, at.y, at.z);
    normal.setXYZ(i, n.x, n.y, n.z);
  }
  return geometry;
}

/** What stands behind the coils and around a frame, up to their arch, so that no slit stays open. */
export function backing(
  plan: ShellPlan,
  opening: Opening,
  space: Space,
  hole: { width: number; height: number; radius: number },
  z: number,
  depth = 0.05,
): BufferGeometry {
  const frame = opening.frame!;
  const shape = new Shape();
  // A hand wider than the frame, so that it stays inside the coils where the wall turns away.
  const beyond = 0.1;
  const reach = frame.halfWidth + beyond;
  const wide = (y: number): number => Math.max(0.3, frameHalfWidth(frame, y) + beyond);
  const low = Math.max(opening.sill, 0.02) - 0.12;
  const steps = 12;
  const side = Array.from({ length: steps + 1 }, (_, i) => low + ((frame.y - low) * i) / steps);
  const top = Array.from({ length: 25 }, (_, i) => {
    const x = reach * (1 - i / 12);
    const over = frameTop(frame, Math.min(Math.abs(x), frame.halfWidth)) + beyond;
    // Between the frame and the arch it closes what the coils leave open.
    const arch = Math.abs(x) < frame.halfWidth * 0.8 ? archAt(plan, opening, x) + 0.1 : 0;
    return [x, Math.max(over, arch)] as const;
  });
  shape.moveTo(-wide(low), low - frame.y);
  shape.lineTo(wide(low), low - frame.y);
  for (const y of side) shape.lineTo(wide(y), y - frame.y);
  for (const [x, y] of top) shape.lineTo(x, y - frame.y);
  for (const y of side.reverse()) shape.lineTo(-wide(y), y - frame.y);
  shape.closePath();
  shape.holes.push(new Path(roundedRectangle(hole.width, hole.height, hole.radius, 9).reverse()));
  return carry(
    new ExtrudeGeometry(shape, { depth, bevelEnabled: false }).translate(0, 0, z - depth),
    space,
  );
}

/** Ice at the back of a gap, where no day comes. */
const DEEP_ICE = new Color(0.04, 0.17, 0.24);

/**
 * How a frame is held in the coils. In soil, plaster or canvas closes the joint. In ice, a gap stays
 * open around it: air moves there, or the warm room would melt its own wall. It stands on the sill,
 * hangs from the arch, and lamp light comes out of the gap.
 */
export function addBedding(
  parts: PartBin,
  plan: ShellPlan,
  space: Space,
  size: { width: number; height: number; radius: number },
  reach: number,
  opening: Opening = plan.windowOpening,
): void {
  const { isBorn, isIce } = plan.form;
  if (!isIce) {
    const paint = isBorn ? blend(PALETTE.lining, PALETTE.canvasSoil, 0.25) : PALETTE.canvas;
    // Its hole is a little wider than the frame, whose own edge covers it.
    const hole = {
      width: size.width + 0.07,
      height: size.height + 0.07,
      radius: size.radius + 0.035,
    };
    parts.add('hard', backing(plan, opening, space, hole, -0.03), paint);
    return;
  }
  const frame = opening.frame!;
  const behind = {
    width: size.width + reach * 2 - 0.08,
    height: size.height + reach * 2 - 0.08,
    radius: size.radius + reach - 0.04,
  };
  parts.add('ice', backing(plan, opening, space, behind, frame.deep - 0.03), DEEP_ICE);
  // The lining runs on behind the frame: mats of reed, or the canvas of the ship.
  parts.add(
    'hard',
    profileRing(
      { ...size, cornerSteps: 8 },
      [
        [reach - 0.03, -0.01],
        [reach - 0.02, -0.06],
        [reach - 0.02, frame.deep - 0.04],
      ],
      space,
      { orient: false },
    ),
    isBorn ? blend(PALETTE.lining, PALETTE.accent, 0.22) : PALETTE.canvas,
  );
  // It stands on the sill and hangs from the arch. Between them nothing touches the ice.
  const top = size.height / 2 + reach;
  for (const share of size.width > 1 ? [-0.62, 0, 0.62] : [0]) {
    const x = share * (size.width / 2);
    parts.add(
      'hard',
      rod(
        space(x, top - 0.05, -0.13),
        space(x, archAt(plan, opening, x) - frame.y + 0.05, -0.13),
        isBorn ? 0.024 : 0.013,
        8,
      ),
      isBorn ? new Color(0xa1885a) : PALETTE.shellDark,
    );
  }
}

/** Underside of the coils that arch over an opening. */
export const archAt = (plan: ShellPlan, opening: Opening, x: number): number =>
  liftedHeight(
    plan.wall,
    opening.center + x,
    opening.spring + (plan.wall.climbs ? plan.climbedAt(opening) : 0) + 0.001,
  );

/**
 * One sack of wet soil, pressed by hand into the place between the top of a frame and the coils
 * above it. It takes the shape of both.
 */
export function packedSack(
  plan: ShellPlan,
  opening: Opening,
  space: Space,
  [from, to]: readonly [number, number],
  z: number,
  deep: number,
): BufferGeometry {
  const frame = opening.frame!;
  const wide = to - from;
  const sack = softBox([wide, 1, deep], [0, 0, 0], 0.14, [0, 0, 0], 5);
  const position = sack.getAttribute('position');
  for (let i = 0; i < position.count; i += 1) {
    const x = (from + to) / 2 + position.getX(i);
    const [low, high] = [frameTop(frame, x) - 0.035, archAt(plan, opening, x) + 0.03];
    const v = Math.min(1, Math.max(0, position.getY(i) + 0.5));
    // Full in the middle, drawn in where it is sewn shut.
    const full = 1 - 0.35 * Math.abs((position.getX(i) / wide) * 2) ** 4;
    position.setXYZ(
      i,
      x,
      low + (high - low) * v - frame.y,
      z + position.getZ(i) * full + 0.03 * Math.sin(x * 9 + v * 3),
    );
  }
  sack.computeVertexNormals();
  return carry(sack, space);
}

/**
 * A small lit place behind a small window, so that it has depth instead of a painted glow. It lies
 * in its own group, because every group knows one lamp. Returns where that lamp hangs.
 */
export function addNook(
  parts: PartBin,
  group: string,
  space: Space,
  size: { width: number; height: number; depth: number },
  colors: { wall: Color; cloth: Color; floor: Color },
): Vector3 {
  const { width, height, depth } = size;
  parts.add(
    group,
    profileRing(
      { width, height, radius: 0.12, cornerSteps: 4 },
      [
        [0, 0],
        [0, -depth],
      ],
      space,
      { capEnd: true, orient: false },
    ),
    (p) => (p.y < space(0, -height * 0.4, 0).y ? colors.floor : colors.wall),
  );
  // A cloth drawn half aside, with folds.
  const rows = [0.48, 0, -0.42].map((v) =>
    Array.from({ length: 21 }, (_, i) => {
      const u = i / 20;
      return space(
        width * (0.12 + 0.36 * u),
        v * height,
        -0.12 + 0.028 * Math.sin(u * 26) * (1 + (0.5 - v) * 0.5),
      );
    }),
  );
  parts.add(group, gridSurface(rows), colors.cloth);
  return space(-width * 0.16, height * 0.24, -depth * 0.45);
}

/** The underside of a house that stands on feet: a slab a hand above the arches. */
export function floorSlab(plan: ShellPlan): BufferGeometry {
  const { ring, wall, form } = plan;
  const count = 64;
  const loop = (y: number): Vector3[] =>
    Array.from({ length: count }, (_, i) => {
      const s = (i / count) * ring.lengthMeters;
      // It stays behind the doors, which reach down to their own steps.
      const near = Math.max(
        ...[plan.doorOpening, plan.backOpening].map((opening) =>
          smooth(clamp01((opening.halfWidth + 0.7 - Math.abs(s - opening.center)) / 0.5)),
        ),
      );
      const [x, , z] = facePoint(wall, s, y, form.thickness[0] * 0.7 + near * (form.recess + 0.1));
      return new Vector3(x, y, z);
    });
  const [low, high] = [form.lift + 0.02, form.lift + 0.14];
  return loftLoops([loop(high), loop(low)], { capEnd: true });
}
