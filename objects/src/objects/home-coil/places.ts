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
  turned,
} from '../../kit/shapes';
import { facePoint, frameHalfWidth, frameTop, liftedHeight, type Opening } from './printed-wall';
import type { ShellPlan, Volume } from './shell';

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
    plan.volumeOf(opening).wall,
    opening.center + x,
    opening.spring + plan.climbedAt(opening) + 0.001,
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
  /** The part of the gap that it fills, from the frame to the arch. */
  [under, over]: readonly [number, number] = [0, 1],
): BufferGeometry {
  const frame = opening.frame!;
  const wide = to - from;
  const sack = softBox([wide, 1, deep], [0, 0, 0], 0.14, [0, 0, 0], 5);
  const position = sack.getAttribute('position');
  for (let i = 0; i < position.count; i += 1) {
    const x = (from + to) / 2 + position.getX(i);
    const [bottom, top] = [frameTop(frame, x) - 0.035, archAt(plan, opening, x) + 0.03];
    const [low, high] = [under, over].map((share) => bottom + (top - bottom) * share) as [
      number,
      number,
    ];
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

/** What stands behind a small window: leaves, books, vessels, or a whole bed for somebody small. */
export type NookThing = 'leaves' | 'books' | 'vessels' | 'bed';

/**
 * A small lit place behind a small window, with a lamp and somebody's things in it, so that one
 * knows from far away that people are at home. It lies in its own group, because every group knows
 * one lamp. Returns where that lamp hangs.
 */
export function addNook(
  parts: PartBin,
  group: string,
  space: Space,
  size: { width: number; height: number; depth: number },
  colors: { wall: Color; cloth: Color; floor: Color; thing: Color },
  thing: NookThing,
): Vector3 {
  const { width, height, depth } = size;
  const isBed = thing === 'bed';
  const add = (geometry: BufferGeometry, color: Color): unknown =>
    parts.add(group, geometry, color);
  add(
    profileRing(
      { width, height, radius: 0.12, cornerSteps: 4 },
      [
        [0, 0],
        [0, -depth],
      ],
      space,
      { capEnd: true, orient: false },
    ),
    colors.wall,
  );
  // A board across it, just below the edge of the pane.
  const board = isBed ? -height * 0.36 : -height * 0.24;
  add(
    carry(softBox([width, 0.05, depth - 0.02], [0, board, -depth / 2], 0.012), space),
    colors.floor,
  );
  const on = board + 0.025;
  const back = -depth * 0.55;
  const round = (
    x: number,
    outline: readonly (readonly [number, number])[],
    color: Color,
  ): void => {
    add(turned(outline, space(x, on, back).toArray(), 14), color);
  };
  if (isBed) {
    add(
      carry(
        softBox([width * 0.96, 0.2, depth * 0.8], [0, on + 0.08, back], 0.08, [0, 0, 0], 3),
        space,
      ),
      PALETTE.linen,
    );
    add(
      carry(
        softBox(
          [width * 0.62, 0.1, depth * 0.84],
          [width * 0.17, on + 0.17, back],
          0.045,
          [0, 0, 0],
          3,
        ),
        space,
      ),
      colors.cloth,
    );
    add(
      carry(
        softBox([0.36, 0.16, 0.44], [-width * 0.32, on + 0.24, back], 0.07, [0, 0, 0.35], 3),
        space,
      ),
      colors.thing,
    );
  } else if (thing === 'leaves') {
    const at = width * 0.1;
    round(
      at,
      [
        [0.05, 0],
        [0.075, 0.1],
        [0.082, 0.11],
        [0.066, 0.12],
      ],
      colors.thing,
    );
    for (let i = 0; i < 11; i += 1) {
      const angle = i * 2.4;
      const [out, high] = [0.08 + 0.05 * ((i * 0.37) % 1), 0.16 + 0.14 * ((i * 0.61) % 1)];
      const rows = Array.from({ length: 6 }, (_, r) => {
        const v = r / 5;
        const wide = 0.022 * Math.sin(Math.PI * Math.min(1, v * 0.9 + 0.1)) + 0.001;
        const reach = out * v ** 1.4;
        return [-1, 0, 1].map((lane) =>
          space(
            at + Math.cos(angle) * reach - Math.sin(angle) * wide * lane,
            on + 0.1 + high * Math.sin(v * 1.9),
            back + Math.sin(angle) * reach * 0.8 + Math.cos(angle) * wide * lane,
          ),
        );
      });
      add(gridSurface(rows), blend(PALETTE.leafDark, PALETTE.leaf, (i * 0.43) % 1));
    }
  } else if (thing === 'books') {
    const covers = [colors.cloth, colors.thing, PALETTE.linen, PALETTE.accent, PALETTE.wool];
    for (let i = 0; i < 6; i += 1)
      add(
        carry(
          softBox([0.03, 0.18 + 0.03 * ((i * 2) % 3), 0.13], [i * 0.034, on + 0.1, back], 0.005),
          space,
        ),
        covers[i % 5]!,
      );
  } else {
    round(
      0.02,
      [
        [0.05, 0],
        [0.095, 0.08],
        [0.06, 0.2],
        [0.035, 0.25],
        [0.045, 0.28],
      ],
      colors.thing,
    );
    round(
      0.18,
      [
        [0.04, 0],
        [0.07, 0.05],
        [0.06, 0.12],
        [0.05, 0.12],
      ],
      colors.cloth,
    );
  }
  // A cloth drawn aside, with folds.
  const rows = [0.48, 0.1, board / height].map((v) =>
    Array.from({ length: 15 }, (_, i) => {
      const u = i / 14;
      return space(
        width * (0.27 + 0.2 * u),
        v * height,
        -0.1 + 0.025 * Math.sin(u * 20) * (1 + (0.5 - v) * 0.5),
      );
    }),
  );
  add(gridSurface(rows), colors.cloth);
  const lamp = space(-width * (isBed ? 0.34 : 0.17), height * (isBed ? 0.28 : 0.06), back - 0.04);
  parts.add(
    'lantern',
    turned(
      [
        [0.02, -0.055],
        [0.055, -0.025],
        [0.058, 0.02],
        [0.03, 0.055],
      ],
      lamp.toArray(),
      14,
    ),
    PALETTE.linen,
  );
  add(
    rod(
      lamp.clone().setY(lamp.y + 0.05),
      space(0, height * 0.49, 0)
        .setX(lamp.x)
        .setZ(lamp.z),
      0.006,
      5,
    ),
    PALETTE.woodDark,
  );
  return lamp.clone().add(space(0, 0, 0.1).sub(space(0, 0, 0)));
}

/** The underside of a house that stands on feet: a slab a hand above the arches. */
export function floorSlab(plan: ShellPlan, { ring, wall, body }: Volume): BufferGeometry {
  const { form } = plan;
  const count = 64;
  const loop = (y: number): Vector3[] =>
    Array.from({ length: count }, (_, i) => {
      const s = (i / count) * ring.lengthMeters;
      // It stays behind the doors, which reach down to their own steps, and behind the lock whose
      // floor lies on the ground.
      const free = Math.max(
        0,
        ...[plan.doorOpening, plan.backOpening]
          .filter((opening) => wall.openings.includes(opening))
          .map((opening) => {
            const isLock = opening === plan.doorOpening;
            const wide = opening.halfWidth + (isLock ? 1 : 0.7);
            const near = smooth(clamp01((wide - Math.abs(s - opening.center)) / 0.5));
            return near * (form.recess + (isLock ? 1.75 : 0.1));
          }),
      );
      const [x, , z] = facePoint(wall, s, y, body.thickness[0] * 0.7 + free);
      return new Vector3(x, y, z);
    });
  const [low, high] = [form.lift + 0.02, form.lift + 0.14];
  return loftLoops([loop(high), loop(low)], { capEnd: true });
}
