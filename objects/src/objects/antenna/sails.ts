import { BufferGeometry, Float32BufferAttribute, Quaternion, Vector3 } from 'three';
import { hexagon, stud } from '../../kit/hard-space';
import { hinge } from '../../kit/hard-parts';
import { PALETTE, shade } from '../../kit/palette';
import { gridSurface, lerp, type PartBin, rod, rope, smoothstep, softBox } from '../../kit/shapes';
import { type Spot, stitches, tangentsOf } from '../../kit/soft-parts';
import { Cloth, FIELD_CORNER, frameAxis, MARGIN, type TubeSpot } from './cloth';
import type { CordBin } from './cords';
import { type AntennaForm, FOLD_PITCH, JOINT_GAP, type Sail, TUBE } from './form';

const X = new Vector3(1, 0, 0);
const CORD = 0.005;
const HOLE_INSET = 0.028;
/** The cells lie this high on the cloth. Closer, the two would flicker from afar. */
const FILM = 0.0035;
/** Where the two bent battens cross the sail. */
const BATTENS = [-0.36, 0.36] as const;

/** Around the tube: 0 points away from the cloth, positive angles go over its top. */
function onTube({ center, out, up }: TubeSpot, angle: number, radius: number): Vector3 {
  return center
    .clone()
    .addScaledVector(out, Math.cos(angle) * radius)
    .addScaledVector(up, Math.sin(angle) * radius);
}

/** Flat webbing with soft edges, for loops that nobody can lay a finger on. */
export function tape(path: readonly Spot[], width: number, thickness: number): BufferGeometry {
  const ways = tangentsOf(path.map(({ point }) => point));
  const rows = path.map(({ point, normal }, i) => {
    const across = ways[i]!.clone().cross(normal).normalize();
    return (
      [
        [-0.5, 0],
        [-0.47, 1],
        [0.47, 1],
        [0.5, 0],
      ] as const
    ).map(([sideways, above]) =>
      point
        .clone()
        .addScaledVector(across, sideways * width)
        .addScaledVector(normal, above * thickness),
    );
  });
  return gridSurface(rows, { closed: true });
}

/** Where a taut line from the plane of the frame first touches the tube. */
const touch = (tube: TubeSpot, from: Vector3, radius: number): number =>
  Math.PI - Math.acos(Math.min(1, radius / tube.center.distanceTo(from)));

/** A frame bent from one tube, with the corners of the crate it traveled on. */
function addFrame(parts: PartBin, sail: Sail, cloth: Cloth, detail: number): void {
  const axis = frameAxis(sail).map((p) => sail.at(p.x, p.y));
  parts.add('hard', rope(axis, TUBE.radius, detail < 1 ? 7 : 10, true), PALETTE.shellDark);
  for (const v of BATTENS) {
    const [left, right] = [3, 1].map((edge) => cloth.tubeBeside(edge, edge === 1 ? v : -v).center);
    const inside = Array.from({ length: 7 }, (_, i) => {
      const u = (i / 6) * 1.9 - 0.95;
      return cloth.at(u, v, -0.022).point;
    });
    parts.add('hard', rope([left!, ...inside, right!], 0.011, detail < 1 ? 4 : 6), PALETTE.fitting);
  }
}

function addSkin(parts: PartBin, cloth: Cloth, detail: number): void {
  const rim = [0, 1, 2, 3].flatMap((edge) =>
    cloth.outline(edge, detail).map(({ t, slack }) => ({ edge, t, slack })),
  );
  const ring = (inward: number, above: number): Spot[] =>
    rim.map(({ edge, t, slack }) =>
      cloth.fromEdge(edge, t, inward + slack * Math.max(0, 1 - inward / 0.05), above),
    );
  const points = (spots: Spot[]): Vector3[] => spots.map(({ point }) => point);
  const under = rim.map(({ edge, t }) => cloth.fieldEdge(edge, t, 0, 0.03).point);
  parts.add(
    'canvas',
    gridSurface([points(ring(0, 0)), points(ring(0.02, 0.0015)), points(ring(0.055, 0)), under], {
      closed: true,
    }),
    PALETTE.canvas,
  );
  parts.add('canvas', rope(points(ring(0, -0.001)), 0.0072, 4, true), PALETTE.rope);
  const hem = ring(0.047, 0.0008);
  stitches(parts, [...hem, hem[0]!], { spacingMeters: 0.075, lengthMeters: 0.034 });
  // Cream below, where the sail shades the ground.
  parts.add(
    'canvas',
    gridSurface(
      Array.from({ length: 9 }, (_, i) =>
        Array.from(
          { length: 9 },
          (_none, j) => cloth.at(lerp(-0.99, 0.99, j / 8), lerp(-0.99, 0.99, i / 8), -0.006).point,
        ),
      ),
      { flip: true },
    ),
    PALETTE.canvas,
  );
  // A bound edge closes the film against dust, all the way around the field.
  const bound = [0, 1, 2, 3].flatMap((edge) => {
    // On the sides, most places go where the corners bend.
    const isSide = edge % 2 === 1;
    const count = isSide ? Math.round(26 * detail) : 8;
    return Array.from({ length: count }, (_, i) => {
      const s = (i / count) * 2 - 1;
      const t = isSide ? Math.sign(s) * (1 - (1 - Math.abs(s)) ** 2.4) : s;
      return cloth.fieldEdge(edge, t, 0.0015);
    });
  });
  const next = (i: number): Spot => bound[(i + 1) % bound.length]!;
  const last = (i: number): Spot => bound[(i + bound.length - 1) % bound.length]!;
  parts.add(
    'canvas',
    gridSurface(
      [
        [-0.0085, 0],
        [-0.0065, 0.0045],
        [0.0055, 0.0052],
        [0.0085, 0.001],
      ].map(([sideways, above]) =>
        bound.map(({ point, normal }, i) => {
          const across = next(i).point.clone().sub(last(i).point).cross(normal).normalize();
          return point.clone().addScaledVector(across, sideways!).addScaledVector(normal, above!);
        }),
      ),
      { closed: true, flip: true },
    ),
    shade(PALETTE.webbing, 0.72),
  );
}

export function addEyelet(parts: PartBin, spot: Spot, radius: number, sides: number): void {
  const turn = new Quaternion().setFromUnitVectors(new Vector3(0, 0, 1), spot.normal);
  const loops = [
    [2.1, -0.001],
    [1.65, 0.0042],
    [1, 0],
  ].map(([size, above]) =>
    Array.from({ length: sides }, (_, i) => {
      const angle = (i / sides) * Math.PI * 2;
      const reach = radius * size!;
      return new Vector3(Math.cos(angle) * reach, Math.sin(angle) * reach, above)
        .applyQuaternion(turn)
        .add(spot.point);
    }),
  );
  parts.add('fittings', gridSurface(loops, { closed: true }), PALETTE.steel);
}

/**
 * One cord for each edge. It comes up through an eyelet, runs over the tube, lies around it, and
 * goes back below to the next eyelet. Both ends are hitched around the tube.
 */
function addLacing(parts: PartBin, cords: CordBin, cloth: Cloth, detail: number): void {
  const radius = TUBE.radius + CORD - 0.0006;
  for (const [edge, holes] of cloth.holes.entries()) {
    const pitch = holes[1]! - holes[0]!;
    const path: Vector3[] = [];
    /** Turns around the tube are lost from afar; the strand to the eyelet stays, but finer. */
    const vanish: number[] = [];
    const wrap = (t: number, slide: number, from: number, to: number, steps: number): void => {
      for (let i = 0; i <= steps; i += 1) {
        const share = i / steps;
        path.push(
          onTube(
            cloth.tubeBeside(edge, t + slide * smoothstep(0, 1, share)),
            lerp(from, to, share),
            radius,
          ),
        );
        vanish.push(1);
      }
    };
    const thumb = (CORD * 2.1) / cloth.edgeHalf(edge);
    const [start, end] = [holes[0]!, holes.at(-1)!];
    const turns = detail < 1 ? 4 : 6;
    const ends = Math.round(9 * detail);
    wrap(start - pitch * 0.4 - thumb, thumb, Math.PI * 1.35, -Math.PI * 0.62, ends);
    for (const t of holes) {
      const hole = cloth.fromEdge(edge, t, HOLE_INSET);
      const rim = cloth.fromEdge(edge, t, HOLE_INSET - 0.0125).point;
      const inward = hole.point.clone().sub(rim).normalize();
      for (let i = 0; i <= 3; i += 1) {
        const angle = lerp(-0.5, 0.5, i / 3) * Math.PI;
        path.push(
          rim
            .clone()
            .addScaledVector(inward, Math.cos(angle) * 0.0125)
            .addScaledVector(hole.normal, Math.sin(angle) * 0.0125),
        );
        vanish.push(i < 2 ? 1 : 0.25);
      }
      const from = touch(cloth.tubeBeside(edge, t), hole.point, radius);
      wrap(t, pitch * 0.42, from, -from, turns);
      // Where the strand first meets the tube it is still seen.
      vanish[vanish.length - turns - 1] = 0.25;
      addEyelet(parts, hole, 0.0078, Math.round(9 * detail));
    }
    wrap(end + pitch * 0.42, thumb, -Math.PI * 0.62, -Math.PI * 2.6, ends);
    cords.add(path, CORD, detail < 1 ? 3 : 4, shade(PALETTE.rope, 0.95), vanish);
  }
}

/** The corners carry the pull: a sewn patch, an eyelet, and webbing around the bend of the tube. */
function addCorners(parts: PartBin, sail: Sail, cloth: Cloth, detail: number): void {
  const [bow, wrap] = detail < 1 ? [5, 5] : [8, 7];
  for (const end of [-1, 1])
    for (const side of [-1, 1]) {
      const patch = (reach: number, share: number, above: number): Spot => {
        const angle = (share * Math.PI) / 2;
        // The curved far edge follows the round corner of the field.
        return cloth.fromCorner(
          side,
          end,
          0.006 + Math.cos(angle) * reach,
          0.006 + Math.sin(angle) * reach,
          above,
        );
      };
      const size = 0.128;
      const isMirrored = side * end < 0;
      parts.add(
        'canvas',
        gridSurface(
          [0, 0.5, 1, 1.006].map((r, ring) =>
            Array.from(
              { length: bow + 1 },
              (_, i) => patch(size * r, i / bow, ring === 3 ? 0 : 0.0098).point,
            ),
          ),
          { flip: !isMirrored },
        ),
        shade(PALETTE.rope, 0.93),
      );
      stitches(
        parts,
        Array.from({ length: 9 }, (_, i) => patch(size * 0.91, lerp(0.05, 0.95, i / 8), 0.0101)),
        { spacingMeters: 0.024, lengthMeters: 0.014 },
      );

      const along = end < 0 ? TUBE.radius : sail.length - TUBE.radius;
      const bend = TUBE.bend * (1 - Math.SQRT1_2);
      const center = sail.at(side * (sail.half(along) - bend), along - end * bend);
      const up = sail.normal(along);
      const inside = cloth.fromCorner(side, end, 0.068, 0.068, 0.0103);
      const out = center.clone().sub(inside.point);
      out.addScaledVector(up, -out.dot(up)).normalize();
      const tube = { center, out, up };
      const radius = TUBE.radius + 0.0005;
      const lip = cloth.fromCorner(side, end, 0.01, 0.01, 0.0108);
      const from = touch(tube, lip.point, radius);
      const loop: Spot[] = [inside, lip];
      for (let i = 0; i <= wrap; i += 1) {
        const angle = lerp(from, -from, i / wrap);
        const point = onTube(tube, angle, radius);
        loop.push({ point, normal: point.clone().sub(center).normalize() });
      }
      for (const [a, normal] of [
        [0.01, lip.normal],
        [0.09, inside.normal],
      ] as const)
        loop.push({
          point: cloth.fromCorner(side, end, a, a, -0.0085).point,
          normal: normal.clone().negate(),
        });
      parts.add('canvas', tape(loop, 0.034, 0.004), PALETTE.webbing);
      for (const a of [0.027, 0.051])
        parts.add(
          'fittings',
          stud(
            cloth.fromCorner(side, end, a, a, 0.0142).point,
            inside.normal,
            0.0085,
            0.004,
            detail < 1 ? 6 : 9,
          ),
          PALETTE.steel,
        );
    }
}

/** A half shell around a tube, to which a hinge or a line is bolted. */
const saddle = (at: Vector3, length: number) =>
  rod(
    at.clone().addScaledVector(X, -length / 2),
    at.clone().addScaledVector(X, length / 2),
    TUBE.radius + 0.006,
    14,
  );

/** Hinges, and beside them the cable that bridges the joint in a loose bow. */
function addJoint(parts: PartBin, form: AntennaForm, sail: Sail): void {
  const isNear = sail.index === 0;
  const end = sail.start + sail.length;
  const half = form.halfWidth(end);
  const middle = form.line(end + JOINT_GAP / 2, 0, TUBE.radius + 0.004);
  for (const side of [-1, 1]) {
    const x = side * half * 0.6;
    const at = middle.point.clone().setX(x);
    if (isNear)
      hinge(parts, {
        at: { position: at, facing: middle.normal, up: X },
        height: 0.15,
        leafReach: 0.078,
        frameReach: 0.078,
        pinRadius: 0.013,
      });
    else {
      // Out of reach, two straps of steel and their pin are all that can be seen of it.
      const reach = middle.along.clone().multiplyScalar(0.075);
      for (const share of [-0.045, 0.045])
        parts.add(
          'hard',
          rope(
            [at.clone().sub(reach), at.clone().add(reach)].map((p) => p.setX(x + share)),
            0.017,
            6,
          ),
          PALETTE.fitting,
        );
      parts.add(
        'fittings',
        rod(at.clone().setX(x - 0.075), at.clone().setX(x + 0.075), 0.014, 10),
        PALETTE.steel,
      );
    }
    for (const arc of [end - TUBE.radius, end + JOINT_GAP + TUBE.radius])
      parts.add('hard', saddle(form.line(arc, x).point, 0.13), PALETTE.fitting);
  }
  const bow = Array.from({ length: 13 }, (_, i) => {
    const t = i / 12;
    return form.line(
      end + lerp(-0.2, JOINT_GAP + 0.2, t),
      half * 0.8,
      -0.02 - 0.13 * Math.sin(Math.PI * t),
    ).point;
  });
  parts.add('hard', rope(bow, 0.011, 6), PALETTE.rubber);
}

/** One tear in the border, sewn shut with cloth from a ballast bag. */
function addRepair(parts: PartBin, cloth: Cloth): void {
  const at = (a: number, b: number, above: number): Spot =>
    cloth.fromEdge(1, lerp(-0.1, 0.12, a), lerp(0.036, MARGIN - 0.008, b), above);
  parts.add(
    'canvas',
    gridSurface(
      [0, 0.02, 0.5, 0.98, 1].map((b, j) =>
        Array.from({ length: 6 }, (_, i) => at(i / 5, b, j % 4 === 0 ? 0 : 0.003).point),
      ),
    ),
    PALETTE.ballast,
  );
  const edge = [
    [0.05, 0.12],
    [0.5, 0.12],
    [0.95, 0.12],
    [0.95, 0.88],
    [0.5, 0.88],
    [0.05, 0.88],
    [0.05, 0.12],
  ].map(([a, b]) => at(a!, b!, 0.0032));
  stitches(parts, edge, { spacingMeters: 0.022, lengthMeters: 0.013 });
}

export function addSails(parts: PartBin, cords: CordBin, form: AntennaForm, wear: number): void {
  for (const sail of [...form.sails, ...form.folded]) {
    const cloth = new Cloth(sail);
    // Nobody can come closer to the two upper sails than about three meters.
    const detail = sail.index < 2 ? 1 : 0.55;
    addFrame(parts, sail, cloth, detail);
    addSkin(parts, cloth, detail);
    addLacing(parts, cords, cloth, detail);
    addCorners(parts, sail, cloth, detail);
    if (wear > 0.25 && sail.index === 1) addRepair(parts, cloth);
  }
  for (const sail of form.sails.slice(0, -1)) addJoint(parts, form, sail);
  addRoot(parts, form);
}

/** The lowest frame, or the lines that wait for it, are pinned between ears on the rim of the tray. */
function addRoot(parts: PartBin, form: AntennaForm): void {
  const first = form.sails[0]!;
  const hasFolded = form.folded.length > 0;
  for (const side of [-1, 1]) {
    const x = side * form.halfWidth(0) * 0.6;
    const pin = form.line(0, x).point;
    const out = X.clone().multiplyScalar(side);
    for (const ear of [-1, 1])
      parts.add(
        'hard',
        softBox([0.014, 0.115, 0.075], [x + ear * 0.034, pin.y - 0.03, pin.z - 0.004], 0.011),
        PALETTE.fitting,
      );
    parts.add(
      'hard',
      softBox([0.13, 0.016, 0.085], [x, pin.y - 0.078, pin.z - 0.004], 0.0095),
      PALETTE.fitting,
    );
    parts.add(
      'fittings',
      rod(pin.clone().setX(x - 0.05), pin.clone().setX(x + 0.05), 0.0125, 16),
      PALETTE.steel,
    );
    parts.add(
      'fittings',
      hexagon(pin.clone().setX(x + side * 0.041), out, 0.021, 0.014),
      PALETTE.steel,
    );
    const eye = [pin.clone().setX(x - 0.018), pin.clone().setX(x + 0.018)] as const;
    parts.add('hard', rod(...eye, 0.028, 20), PALETTE.shellDark);
    const target = form.line(first.start + TUBE.radius, x).point;
    if (hasFolded) {
      parts.add('canvas', rope([pin, target], 0.0085, 8), PALETTE.webbing);
    } else {
      parts.add('hard', rod(pin, target, 0.017, 16), PALETTE.shellDark);
      parts.add('hard', saddle(target, 0.12), PALETTE.fitting);
    }
  }
}

/** Height of the uppermost folded frame above the tray. */
export const stackHeight = (form: AntennaForm): number =>
  form.folded.length > 0 ? TUBE.radius * 2 + (form.folded.length - 1) * FOLD_PITCH : 0;

/** A field of cells: a place at (-1..1, 0..1) and a height, and the size of the whole. */
export interface CellField {
  width: number;
  length: number;
  at: (s: number, t: number, above: number) => Vector3;
  /** The share of the full width that is left at t, where the corners are round. */
  share?: (t: number) => number;
}

/**
 * All cells as one geometry, in rows sewn to the cloth. `cell` counts them across and along, and the
 * material draws its fine lines from that. `calm` is the normal of the cloth without the swell of
 * the rows, for the view from afar.
 */
export function cellGeometry(form: AntennaForm, spare: CellField | null): BufferGeometry {
  const positions: number[] = [];
  const normals: number[] = [];
  const calm: number[] = [];
  const colors: number[] = [];
  const cells: number[] = [];
  const indices: number[] = [];
  const fields: CellField[] = [...form.sails, ...form.folded].map((sail) => {
    const cloth = new Cloth(sail);
    return {
      width: (cloth.halfWidth - MARGIN) * 2,
      length: (cloth.halfLength - MARGIN) * 2,
      at: (s, t, above) => cloth.field(s, t * 2 - 1, FILM + above).point,
      share: (t) => cloth.fieldShare(t * 2 - 1),
    };
  });
  if (spare) fields.push(spare);
  for (const [index, { width, length, at, share }] of fields.entries()) {
    const columns = Math.round(width / 0.2);
    const rows = Math.round(length / 0.165);
    const across = Array.from(
      { length: 11 },
      (_, i) => Math.sin(((i / 10) * 2 - 1) * 1.25) / Math.sin(1.25),
    );
    const along: number[] = [];
    const bend = [0.015, 0.05, 0.13, 0.25, 0.42, 0.68, 1].map(
      (part) => (part * FIELD_CORNER * rows) / length,
    );
    for (let row = 0; row < rows; row += 1) {
      const steps = [0, 0.07, 0.5, 0.93];
      // More places where the corner of the field bends.
      if (row === 0 && share) steps.push(...bend);
      if (row === rows - 1) steps.push(...(share ? bend.map((step) => 1 - step) : []), 1);
      along.push(...steps.sort((a, b) => a - b).map((step) => row + step));
    }
    // Sewn down along every seam, each row stands up a little between two of them.
    const lift = (row: number, s: number): number =>
      0.006 * Math.abs(Math.sin(Math.PI * row)) ** 0.7 * (1 - Math.abs(s) ** 14);
    const grid = gridSurface(
      along.map((row) => across.map((s) => at(s, row / rows, lift(row, s)))),
    );
    const base = positions.length / 3;
    positions.push(...(grid.getAttribute('position').array as Float32Array));
    normals.push(...(grid.getAttribute('normal').array as Float32Array));
    const e = 0.01;
    for (const row of along) {
      const t = Math.min(1 - e, Math.max(e, row / rows));
      const left = share?.(row / rows) ?? 1;
      for (const s of across) {
        const u = Math.min(0.98, Math.max(-0.98, s));
        const normal = at(u + e, t, 0)
          .sub(at(u - e, t, 0))
          .cross(at(u, t + e, 0).sub(at(u, t - e, 0)))
          .normalize();
        calm.push(normal.x, normal.y, normal.z);
        // Deep blue that opens a little toward the upper edge and the middle, as film does that swells.
        const light = 0.72 + 0.62 * smoothstep(0, 1, row / rows) + 0.16 * (1 - s * s);
        colors.push(0.0014 * light, 0.0074 * light, 0.0255 * light);
        cells.push(((s * left + 1) / 2) * columns, row + index * 16);
      }
    }
    for (const corner of Array.from(grid.index!.array)) indices.push(corner + base);
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new Float32BufferAttribute(positions, 3));
  geometry.setAttribute('normal', new Float32BufferAttribute(normals, 3));
  geometry.setAttribute('calm', new Float32BufferAttribute(calm, 3));
  geometry.setAttribute('color', new Float32BufferAttribute(colors, 3));
  geometry.setAttribute('cell', new Float32BufferAttribute(cells, 2));
  geometry.setIndex(indices);
  return geometry;
}
