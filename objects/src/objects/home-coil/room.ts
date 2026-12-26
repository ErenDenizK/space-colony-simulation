import { type Color, ExtrudeGeometry, Path, Shape, Vector2, Vector3 } from 'three';
import type { HomeDescription } from '../../homes/description';
import { type Space, toSpace } from '../../kit/hard-space';
import { shade } from '../../kit/palette';
import { gridSurface, type PartBin, roundedRectangle } from '../../kit/shapes';
import { type Form, insideRing } from './form';
import { smooth } from './plan-curve';
import { facePoint } from './printed-wall';
import type { ShellPlan } from './shell';

/**
 * The living room. Its own space starts on the floor below the middle of the large window: x to the
 * right as seen from outside, y up, and z out toward the glass, so the room lies at negative z.
 */
export interface Room {
  form: Form;
  ceiling: number;
  depth: number;
  at: (x: number, y: number, z: number) => Vector3;
  /** The inner face of the wall. 0 is the front, a quarter turn the right end, half a turn the back. */
  wall: (angle: number, y: number) => Vector3;
  /** Space on that face: x along it to the right for whoever looks at it, y up, z into the room. */
  onWall: (angle: number, y: number) => Space;
  /** A point on the back wall as seen from the window: x and y as in the room, z out of the wall. */
  onBack: (x: number, y: number, z: number) => Vector3;
  /** The same as `onWall`, but it bends with the wall. */
  onCurve: (angle: number, y: number) => Space;
}

/** What a room says about itself. Points are in the space of the house. */
export interface RoomReport {
  lamps: Vector3[];
  /** Where a lamp of folded paper hangs, if this room has one. */
  paperLantern?: Vector3;
  stands: HomeDescription['stands'];
}

export interface Niche {
  angle: number;
  y: number;
  width: number;
  height: number;
}

/** The lining runs this far into the front wall, so that no slit stays between them. */
const LAP = 0.02;

export function planRoom(plan: ShellPlan): Room {
  const { form } = plan;
  const { left, right, ceiling } = form.room;
  const front = plan.glassZ - 0.3;
  const at = (x: number, y: number, z: number): Vector3 =>
    new Vector3(form.window.x + x, form.floor + y, front + z);
  /** What the coils take away from the outer face, with their waves and folds. */
  const lostAt = (y: number): number =>
    form.main.thickness[1] +
    0.012 * y * y +
    (form.isBorn ? 0.12 : form.isFrigid && form.weight === 2 ? 0.36 : 0.16);
  const isFree = (p: Vector3): boolean =>
    insideRing(form.main, p.x, p.y, Math.min(p.z, front), lostAt(p.y)) < 1;
  // As deep as planned, or as the coils leave it at the height of the upper shelf.
  let { depth } = form.room;
  while (depth > 3 && !isFree(at((right - left) / 2, Math.min(1.85, ceiling * 0.8), -depth)))
    depth -= 0.05;
  const half = (left + right) / 2;
  const middle = (right - left) / 2;
  // The landed room is a tight bag with straight sides, the born room a round hollow.
  const square = 2 / (form.isBorn ? 2.7 : 4.2);
  const bent = (v: number): number => Math.sign(v) * Math.abs(v) ** square;
  const wall = (angle: number, y: number): Vector3 => {
    const high = Math.min(1, Math.max(0, y / ceiling));
    const drawn = form.isBorn
      ? (1 - high ** (form.weight === 2 ? 5 : 3)) ** (1 / 2.3)
      : (1 - high ** 7) ** (1 / 2.6);
    const x = bent(Math.sin(angle)) * half * drawn;
    const reach = depth / 2;
    const cosine = bent(Math.cos(angle));
    const z = cosine * reach * (cosine > 0 ? 1.5 : 1) * drawn;
    // Never closer to the outer face than the coils are thick.
    const fits = (share: number): boolean => {
      const p = at(middle + x * share, y, -reach + z * share);
      return isFree(p);
    };
    let [low, high2] = [0.05, 1];
    if (!fits(1))
      for (let i = 0; i < 9; i += 1) {
        const share = (low + high2) / 2;
        if (fits(share)) low = share;
        else high2 = share;
      }
    else low = 1;
    const p = at(middle + x * low, y, -reach + z * low);
    // Small windows have their own deep reveals, and the wall gives way to them.
    for (const { opening, width } of plan.ports) {
      const { ring, wall: outside } = plan.main;
      const line = ring.at(opening.center);
      const [px, , pz] = facePoint(outside, opening.center, form.floor + 1.3);
      const inward = (px - p.x) * line.nx + (pz - p.z) * line.nz;
      const aside = Math.abs((p.x - px) * line.nz - (p.z - pz) * line.nx) - width / 2 - 0.2;
      const near = (1 - smooth(0, 0.45, aside)) * (1 - smooth(1.9, 2.4, y)) * smooth(0.3, 0.8, y);
      const missing = Math.max(0, form.recess * 0.6 + 0.62 - inward) * near;
      p.x -= line.nx * missing;
      p.z -= line.nz * missing;
    }
    // In front of the glass nothing may stand, so there the wall is the plane of the window itself.
    const { window } = form;
    if (
      cosine > 0 &&
      Math.abs(p.x - window.x) < window.width / 2 + 0.3 &&
      y < window.y - form.floor + window.height / 2 + 0.16
    )
      p.z = front + LAP;
    p.z = Math.min(p.z, front + LAP);
    return p;
  };
  const onWall = (angle: number, y: number): Space => {
    const along = wall(angle + 0.02, y).sub(wall(angle - 0.02, y));
    // Seen from inside, the angle grows to the left at the back.
    const facing = new Vector3(along.z, 0, -along.x).normalize();
    const center = at(middle, y, -depth / 2);
    const position = wall(angle, y);
    if (facing.dot(center.sub(position)) < 0) facing.negate();
    return toSpace({ position, facing });
  };
  const onCurve = (angle: number, y: number): Space => {
    const flat = onWall(angle, y);
    const [zero, side] = [flat(0, 0, 0), flat(1, 0, 0)];
    const step = wall(angle + 0.02, y).sub(wall(angle - 0.02, y));
    const perMeter = 0.04 / Math.max(0.01, Math.hypot(step.x, step.z));
    const turn = Math.sign(step.dot(side.sub(zero))) * perMeter;
    const out = flat(0, 0, 1).sub(zero);
    return (px, py, pz) => wall(angle + px * turn, y + py).addScaledVector(out, pz);
  };
  const onBack = (x: number, y: number, z: number): Vector3 => {
    const wanted = at(x, 0, 0).x;
    let [low, high] = [Math.PI / 2, (Math.PI * 3) / 2];
    for (let i = 0; i < 20; i += 1) {
      const middleAngle = (low + high) / 2;
      if (wall(middleAngle, y).x > wanted) low = middleAngle;
      else high = middleAngle;
    }
    return onWall((low + high) / 2, y)(0, 0, z);
  };
  return { form, ceiling, depth, at, wall, onWall, onCurve, onBack };
}

/** Floor, wall, ceiling, and the front wall that keeps the light in, except at the window. */
export function addShell(
  parts: PartBin,
  room: Room,
  options: {
    wall: Color;
    /** Another color for some places on it. */
    paint?: (angle: number, y: number) => Color;
    floor: Color;
    /** Inward swelling of the face, and a shade that goes with it. */
    relief: (angle: number, y: number) => { inward: number; shade: number };
    columns: number;
    rows: number;
    /** Even rows of this height instead, where the wall shows its coils. */
    pitch?: number;
    niches?: readonly Niche[];
  },
): void {
  const { form, ceiling, at, wall } = room;
  const { niches = [] } = options;
  const center = at((form.room.right - form.room.left) / 2, 0, -room.depth / 2);
  const tones: number[] = [];
  const paints: Color[] = [];
  const heights = options.pitch
    ? [
        ...Array.from(
          { length: Math.floor((ceiling * 0.94) / options.pitch) },
          (_, r) => r * options.pitch!,
        ),
        ...[0.95, 0.975, 0.99, 0.9995].map((share) => ceiling * share),
      ]
    : Array.from(
        { length: options.rows + 1 },
        (_, r) => ceiling * (1 - (1 - r / options.rows) ** 1.25) * 0.9995,
      );
  const angles = Array.from(
    { length: options.columns + 1 },
    (_, c) => (c / options.columns) * Math.PI * 2,
  );
  const front = at(0, 0, 0).z;
  const rows = heights.map((y) =>
    angles.map((angle) => {
      const p = wall(angle, y);
      const { inward, shade: tone } = options.relief(angle, y);
      tones.push(tone);
      paints.push(options.paint?.(angle, y) ?? options.wall);
      const to = new Vector3(center.x - p.x, 0, center.z - p.z);
      const far = to.length();
      if (far > 0.2 && p.z < front - 0.001) p.addScaledVector(to, inward / far);
      return p;
    }),
  );
  const last = rows.at(-1)!;
  const top = last.reduce((sum, p) => sum.add(p), new Vector3()).divideScalar(last.length);
  rows.push(last.map(() => top.clone()));
  tones.push(...last.map(() => 1));
  paints.push(...last.map(() => options.paint?.(0, ceiling) ?? options.wall));
  parts.add(
    'room',
    gridSurface(rows, {
      keep: (r, c) => {
        const corners = [rows[r]![c]!, rows[r]![c + 1]!, rows[r + 1]![c]!, rows[r + 1]![c + 1]!];
        if (corners.every((p) => p.z >= front - 0.001)) return false;
        if (r + 1 >= heights.length) return true;
        const y = (heights[r]! + heights[r + 1]!) / 2;
        const p = wall((angles[c]! + angles[c + 1]!) / 2, y);
        return niches.every((niche) => {
          const middle = wall(niche.angle, y);
          const [w, h] = [niche.width / 2 + 0.07, niche.height / 2 + 0.07];
          return (
            (Math.hypot(p.x - middle.x, p.z - middle.z) / w) ** 2.4 +
              Math.abs((y - niche.y) / h) ** 2.4 >
            1
          );
        });
      },
    }),
    (_p, _n, index) => shade(paints[index]!, tones[index]!),
  );
  const floor = [0, 0.6, 1].map((share) =>
    angles.map((angle) => {
      const p = wall(angle, 0);
      return new Vector3(
        center.x + (p.x - center.x) * share,
        form.floor,
        center.z + (p.z - center.z) * share,
      );
    }),
  );
  parts.add('room', gridSurface(floor), options.floor);
  // The front wall stops where the coils bend away from it.
  const { window } = form;
  const least = window.width / 2 + 0.16;
  const edges = heights.flatMap((y, r) => {
    const xs = rows[r]!.filter((p) => p.z >= front - 0.001).map((p) => p.x - at(0, 0, 0).x);
    if (xs.length < 2 && y > window.y + window.height / 2 + 0.3 - form.floor) return [];
    // Behind the round front of a drum it may not reach through the coils. Beside the glass it has
    // to close the room, and above it there is nothing left to close where the vault begins.
    const isAbove = y > window.y - form.floor + window.height / 2 + 0.05;
    const enough = isAbove ? 0.1 : window.width / 2 + 0.06;
    const isOut = (x: number): boolean => {
      const p = at(x, y, 0);
      return insideRing(form.main, p.x, p.y, p.z, 0.16) >= 1;
    };
    const held = (x: number): number => {
      let kept = x;
      while (Math.abs(kept) > enough && isOut(kept)) kept -= Math.sign(kept) * 0.04;
      return kept;
    };
    const [left, right] = [
      held(Math.min(-least, ...xs) - 0.05),
      held(Math.max(least, ...xs) + 0.05),
    ];
    return isAbove && (isOut(left) || isOut(right)) ? [] : [{ y, left, right }];
  });
  const plate = new Shape([
    ...edges.map(({ y, right }) => new Vector2(right, y)),
    ...edges.map(({ y, left }) => new Vector2(left, y)).reverse(),
  ]);
  // A little narrower than the reveal, so that their edges overlap.
  plate.holes.push(
    new Path(
      roundedRectangle(window.width + 0.084, window.height + 0.084, window.radius + 0.042, 10)
        .map((p) => p.clone().setY(p.y + window.y - form.floor))
        .reverse(),
    ),
  );
  const origin = at(0, 0, -0.02);
  parts.add(
    'room',
    new ExtrudeGeometry(plate, { depth: 0.03, bevelEnabled: false }).translate(
      origin.x,
      origin.y,
      origin.z,
    ),
    options.wall,
  );
}
