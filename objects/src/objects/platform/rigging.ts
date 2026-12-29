import { ExtrudeGeometry, Shape, Vector2, Vector3 } from 'three';
import { stud } from '../../kit/hard-space';
import { blend, PALETTE, shade } from '../../kit/palette';
import { button, loftLoops, type PartBin, rod, softBox } from '../../kit/shapes';
import { deltaRing, type Spot, stay, stitches } from '../../kit/soft-parts';
import { forgedLink } from './beam';
import { hoopSpots } from './envelope';
import {
  cutBox,
  LINE_Z,
  type Load,
  METERS_PER_SHARE,
  type Plan,
  PLATE_Y,
  type Side,
  skinSpot,
  tape,
} from './form';

const STRAP_WIDTH = 0.17;
const THICKNESS = 0.022;
const LINK = { width: 0.36, height: 0.27, wire: 0.026, lift: 0.05 };
/** The link that hangs in it, and the bolt through the plate at the other end of the strap. */
const SHACKLE = { wire: 0.021, length: 0.3, foot: 0.093, bolt: 0.028 };
const STRAP_COLOR = shade(PALETTE.webbing, 1.02);

/**
 * The end of a strap: around a bar, and back on top of itself. `away` points from the bar along
 * the strap, `out` away from what the strap lies on.
 */
export function turnAround(
  bar: Vector3,
  away: Vector3,
  out: Vector3,
  wireRadius: number,
  foldBack: number,
  thickness = THICKNESS,
): { path: Spot[]; sewn: Spot[] } {
  const turn = wireRadius + 0.003;
  const at = (along: number, up: number): Vector3 =>
    bar.clone().addScaledVector(away, along).addScaledVector(out, up);
  const path = [
    ...Array.from({ length: 7 }, (_, i): Spot => {
      const angle = (i / 6) * Math.PI;
      const normal = out
        .clone()
        .multiplyScalar(-Math.cos(angle))
        .addScaledVector(away, -Math.sin(angle));
      return { point: bar.clone().addScaledVector(normal, turn), normal };
    }),
    // It closes on the strap within a hand's width.
    { point: at(0.1, 0.004), normal: out },
    { point: at(foldBack, 0.004), normal: out },
  ];
  const sewn = [0.12, foldBack - 0.02].map((along) => ({
    point: at(along, 0.004 + thickness),
    normal: out,
  }));
  return { path, sewn };
}

/** Thread, on the front only: at the back nobody comes closer than the width of the deck. */
function sew(parts: PartBin, sewn: readonly Spot[]): void {
  if (sewn[0]!.point.z < 0) return;
  for (const sideways of [-0.055, 0.055])
    stitches(parts, sewn, { sideways, lengthMeters: 0.04, spacingMeters: 0.09, group: 'skin' });
}

/** A doubled patch of cloth that spreads the pull of the ring into the skin. */
function addLoadPatch(parts: PartBin, plan: Plan, { x, share }: Load, side: Side): void {
  const SIDES = side > 0 ? 32 : 10;
  const at = (angle: number, reach: number, lift: number): Spot => {
    // Rounder than a rectangle, straighter than an ellipse, like the patches on a sail.
    const [cos, sin] = [Math.cos(angle), Math.sin(angle)];
    const round = (value: number): number => Math.sign(value) * Math.abs(value) ** 0.62;
    return skinSpot(
      plan,
      x + round(cos) * 0.34 * reach,
      share + (round(sin) * 0.52 * reach) / METERS_PER_SHARE,
      side,
      lift,
    );
  };
  const loop = (reach: number, lift: number): Vector3[] =>
    Array.from({ length: SIDES }, (_, i) => at((i / SIDES) * Math.PI * 2, reach, lift).point);
  parts.add(
    'skin',
    loftLoops([loop(1, 0), loop(0.985, 0.016), loop(0.55, 0.018)], { capEnd: true, orient: false }),
    blend(PALETTE.canvas, PALETTE.ballast, 0.72),
  );
  const hem = Array.from({ length: SIDES + 1 }, (_, i) =>
    at((i / SIDES) * Math.PI * 2, 0.88, 0.019),
  );
  if (side > 0) stitches(parts, hem, { lengthMeters: 0.06, spacingMeters: 0.12, group: 'skin' });
}

/** One hoop: over the ridge to a link on each side, and on around the belly. */
function addHoop(parts: PartBin, plan: Plan, load: Load): void {
  const { x, share } = load;
  const links = ([1, -1] as const).map((side) => {
    const { point, normal } = skinSpot(plan, x, share, side);
    const up = skinSpot(plan, x, share + 0.012, side)
      .point.sub(skinSpot(plan, x, share - 0.012, side).point)
      .normalize();
    const across = up.clone().cross(normal).normalize();
    const center = point.clone().addScaledVector(normal, LINK.lift);
    addLoadPatch(parts, plan, load, side);
    // Hoop, belly strap, and line meet in this ring, and all the weight goes through it.
    forgedLink(parts, {
      foot: center.clone().addScaledVector(up, -LINK.height / 2),
      pull: up,
      across,
      footHalf: LINK.width / 2,
      headHalf: LINK.width / 2,
      length: LINK.height,
      wire: LINK.wire,
      round: 0.085,
      steps: side > 0 ? 7 : 3,
      sides: side > 0 ? 7 : 3,
    });
    const bar = (end: number): Vector3 =>
      center.clone().addScaledVector(up, end * (LINK.height / 2));
    return { side, normal, up, across, bar };
  });
  const near = 0.3 / METERS_PER_SHARE;
  for (const { side, normal, up, bar } of links) {
    const end = turnAround(bar(1), up, normal, LINK.wire, 0.46);
    const path = [...hoopSpots(plan, x, 0.998, share + near, side, 0.012), ...end.path];
    parts.add('skin', tape(path, STRAP_WIDTH, THICKNESS), STRAP_COLOR);
    sew(parts, end.sewn);
  }
  const [front, back] = links.map(({ normal, up, bar }) =>
    turnAround(bar(-1), up.clone().negate(), normal, LINK.wire, 0.4),
  );
  const belly = [
    ...[...back!.path].reverse(),
    ...hoopSpots(plan, x, share - near, 0, -1, 0.012),
    ...hoopSpots(plan, x, 0, share - near, 1, 0.012).slice(1),
    ...front!.path,
  ];
  parts.add('skin', tape(belly, STRAP_WIDTH * 0.8, THICKNESS), STRAP_COLOR);
  for (const { side, normal, up, bar } of links) {
    // The shackle lies inside the ring on its lower bar, one leg on each side of the belly strap.
    const inside = bar(-1).addScaledVector(up, LINK.wire + SHACKLE.wire);
    const hole = load.hole.clone().multiply(new Vector3(1, 1, side));
    // In front of the plate, where the head of the bolt holds it.
    hole.z += side * 0.05;
    addLoadStrap(parts, inside, hole, side, normal);
  }
}

/** The free strap between the ring on the skin and the plate above the line. */
function addLoadStrap(
  parts: PartBin,
  from: Vector3,
  to: Vector3,
  side: Side,
  skinNormal: Vector3,
): void {
  const pull = from.clone().sub(to).normalize();
  const across = pull.clone().cross(skinNormal).normalize();
  const normal = across.clone().cross(pull).normalize();
  if (normal.dot(skinNormal) < 0) normal.negate();
  const shared = {
    across,
    headHalf: STRAP_WIDTH / 2 + 0.03,
    round: 0.06,
    wire: SHACKLE.wire,
    steps: side > 0 ? 5 : 2,
    sides: side > 0 ? 6 : 3,
  };
  const down = pull.clone().negate();
  const heads = [
    forgedLink(parts, {
      ...shared,
      foot: from,
      pull: down,
      footHalf: SHACKLE.foot,
      length: SHACKLE.length,
      offset: normal.clone().multiplyScalar(LINK.wire + SHACKLE.wire + 0.004),
    }),
    // Its narrow end runs around the bolt.
    forgedLink(parts, {
      ...shared,
      foot: to.clone().addScaledVector(pull, -SHACKLE.bolt - SHACKLE.wire),
      pull,
      footHalf: SHACKLE.bolt + SHACKLE.wire,
      length: 0.24,
    }),
  ] as const;
  const way = heads[0].clone().sub(heads[1]).normalize();
  const ends = [
    turnAround(heads[0], way.clone().negate(), normal, SHACKLE.wire, 0.44),
    turnAround(heads[1], way, normal, SHACKLE.wire, 0.44),
  ];
  const path = [...[...ends[0]!.path].reverse(), ...ends[1]!.path];
  parts.add('skin', tape(path, STRAP_WIDTH, THICKNESS), STRAP_COLOR);
  for (const { sewn } of ends) sew(parts, sewn);
  const axis = new Vector3(0, 0, side);
  const plate = to.clone().setZ(to.z - side * 0.024);
  if (side > 0) parts.add('fittings', stud(plate, axis, SHACKLE.bolt, 0.05, 8), PALETTE.steel);
  const head = plate.clone().addScaledVector(axis, 0.046);
  parts.add('fittings', stud(head, axis, 0.062, 0.012, side > 0 ? 14 : 7), PALETTE.fitting);
  if (side > 0) parts.add('fittings', stud(head, axis, 0.036, 0.034, 6), PALETTE.steel);
}

/** A plate with three holes above and one below: three pulls become one. */
function riggingPlate(at: Vector3, side: Side): ExtrudeGeometry {
  const corners = [
    [-0.34, 0.21],
    [0, -0.3],
    [0.34, 0.21],
  ].map(([x, y]) => new Vector2(x, y));
  const shape = new Shape();
  corners.forEach((corner, i) => {
    const toward = (other: Vector2): Vector2 =>
      corner.clone().addScaledVector(other.clone().sub(corner).normalize(), 0.15);
    const [enter, leave] = [toward(corners[(i + 2) % 3]!), toward(corners[(i + 1) % 3]!)];
    if (i === 0) shape.moveTo(enter.x, enter.y);
    else shape.lineTo(enter.x, enter.y);
    shape.quadraticCurveTo(corner.x, corner.y, leave.x, leave.y);
  });
  shape.closePath();
  const geometry = new ExtrudeGeometry(shape, {
    depth: 0.036,
    curveSegments: side > 0 ? 7 : 3,
    bevelThickness: 0.01,
    bevelSize: 0.012,
    bevelSegments: 1,
  });
  return geometry.translate(at.x, at.y, at.z - 0.018);
}

/** From the plate, one line goes straight down to the edge of the deck. */
function addLine(parts: PartBin, x: number, side: Side): void {
  const plate = new Vector3(x, PLATE_Y, side * LINE_Z);
  parts.add('hard', riggingPlate(plate, side), PALETTE.shell);
  const foot = new Vector3(x, 0, side * LINE_Z);
  addFoot(parts, foot);
  const ring = deltaRing(parts, {
    foot: foot.clone().setY(0.13),
    pull: new Vector3(0, 1, 0),
    across: new Vector3(1, 0, 0),
    strapWidth: 0.06,
    heightMeters: 0.13,
    wireRadius: 0.014,
    detail: 0.3,
  });
  const top = plate.clone().setY(PLATE_Y - 0.17);
  stay(parts, top, ring, {
    radiusMeters: 0.027,
    screwMeters: 1.5,
    color: shade(PALETTE.steel, 0.5),
    detail: side > 0 ? 0.35 : 0.2,
  });
  parts.add('fittings', rod(top.clone().setY(PLATE_Y - 0.62), top, 0.048, 10), PALETTE.steel);
}

/** A lug on a bolted plate, in the edge beam: this is where the deck hangs. */
function addFoot(parts: PartBin, at: Vector3): void {
  parts.add('hard', cutBox([0.46, 0.036, 0.4], [at.x, 0.018, at.z], 0.0084), PALETTE.fitting);
  parts.add('hard', softBox([0.16, 0.15, 0.036], [at.x, 0.08, at.z], 0), PALETTE.fitting);
  for (const dx of [-0.17, 0.17])
    for (const dz of [-0.14, 0.14])
      parts.add(
        'fittings',
        button(new Vector3(at.x + dx, 0.035, at.z + dz), new Vector3(0, 1, 0), 0.026, 0.022, 6),
        PALETTE.steel,
      );
}

export function addRigging(parts: PartBin, plan: Plan): void {
  for (const load of plan.loads) addHoop(parts, plan, load);
  for (const side of [1, -1] as const)
    for (const x of plan.lineXs.slice(1)) addLine(parts, x, side);
}
