import { Vector3 } from 'three';
import { PALETTE } from '../../kit/palette';
import {
  button,
  lerp,
  type PartBin,
  profileRing,
  rope,
  softBox,
  loftLoops,
} from '../../kit/shapes';
import { lampStrip } from '../../kit/hard-parts';
import { stud, toSpace } from '../../kit/hard-space';
import { beam, bigBolt, type Section, sectionsAlong, sleeved } from './beam';
import {
  cutBox,
  basePoint,
  baseNormal,
  bayAt,
  FLANK,
  LINE_Z,
  type Plan,
  ridgeY,
  type Side,
  skinEdge,
  skinSpot,
} from './form';

const CLEARANCE = 0.4;
const UP = new Vector3(0, 1, 0);
/** The mast is as tall as a house of seven floors, so it is a real beam. */
const BOW = { width: 0.42, depth: 0.36, radius: 0.085 };
const SPINE = { width: 0.25, height: 0.27, radius: 0.06 };

/** The spine follows the ridge at a constant distance. `side` moves a point to one of its faces. */
function spineFrame(plan: Plan, x: number): Section {
  const e = 0.01;
  const [a, b] = [Math.max(plan.bowX, x - e), Math.min(plan.noseX - 0.001, x + e)];
  const along = new Vector3(b - a, ridgeY(plan, b) - ridgeY(plan, a), 0).normalize();
  const up = new Vector3(-along.y, along.x, 0);
  return {
    origin: new Vector3(x, ridgeY(plan, x), 0).addScaledVector(up, CLEARANCE),
    side: new Vector3(0, 0, 1),
    up,
  };
}

export function addSpine(parts: PartBin, plan: Plan): void {
  const reach = plan.noseX - plan.bowX;
  // Dense at the nose, where the line turns down.
  const xs = Array.from({ length: 48 }, (_, i) => plan.noseX - 0.004 - reach * (i / 47) ** 1.7);
  const frames = xs.map((x) => spineFrame(plan, x));
  // It runs a step past the bow, so that the two beams cross instead of meeting at a point.
  const [last, before] = [frames[47]!, frames[46]!];
  const on = last.origin.clone().sub(before.origin).normalize();
  const tip = (meters: number, grow = 0): Section => ({
    ...last,
    origin: last.origin.clone().addScaledVector(on, meters),
    grow,
  });
  parts.add(
    'hard',
    beam([...frames, tip(0.74)], SPINE.width, SPINE.height, SPINE.radius),
    PALETTE.shellDark,
  );
  // The end of the tube is closed with a cap.
  parts.add(
    'hard',
    beam([tip(0.66), tip(0.68, 0.02), tip(0.76, 0.02), tip(0.785, 0)], 0.27, 0.29, 0.07),
    PALETTE.fitting,
  );
  // It traveled in lengths. A bolted sleeve joins them at every strap.
  for (const x of plan.strapXs) {
    const stretch = [-0.27, 0, 0.27].map((dx) => spineFrame(plan, x + dx));
    parts.add('hard', beam(sleeved(stretch), 0.34, 0.36, 0.075), PALETTE.fitting);
    const middle = stretch[1]!;
    // The shoe under it presses on the strap.
    parts.add(
      'hard',
      cutBox(
        [0.26, 0.26, 0.26],
        middle.origin.clone().addScaledVector(middle.up, -0.24).toArray(),
        0.03,
        [0, 0, Math.atan2(-middle.up.x, middle.up.y)],
      ),
      PALETTE.fitting,
    );
    for (const dx of [-0.16, 0.16])
      for (const side of [1, -1])
        parts.add(
          'fittings',
          stud(
            spineFrame(plan, x + dx).origin.setZ(side * 0.17),
            new Vector3(0, 0, side),
            0.04,
            0.03,
            6,
          ),
          PALETTE.steel,
        );
  }
}

/** One cord per bay and side. Open it, and the envelope folds back into its crate. */
export function addLacing(parts: PartBin, plan: Plan): void {
  for (const { from, to } of [plan.bowX, ...plan.strapXs.slice(0, -1)].map((x) =>
    bayAt(plan, x + 0.01),
  ))
    for (const side of [1, -1] as Side[]) {
      // In the first bay a plate closes the corner, so the cord starts beside it.
      const isFirst = from <= plan.bowX + 0.001;
      const start = isFirst ? from + 1.35 : from;
      const HOLES = isFirst ? 2 : 4;
      const at = (share: number): number => lerp(start, to, share);
      const path: Vector3[] = [];
      for (let i = 0; i <= HOLES; i += 1) {
        const pin = spineFrame(plan, at((i + 0.35) / (HOLES + 0.7)));
        const head = pin.origin.setZ(side * 0.135);
        path.push(head);
        // The cord runs behind the head of a pin. Nobody sees the far side from close by.
        if (side > 0)
          parts.add('fittings', stud(head, new Vector3(0, 0, 1), 0.045, 0.03, 6), PALETTE.steel);
        if (i === HOLES) break;
        const x = at((i + 0.85) / (HOLES + 0.7));
        const hole = skinSpot(plan, x, skinEdge(plan, x) - 0.008, side, 0.012);
        path.push(hole.point);
        parts.add(
          'fittings',
          stud(hole.point, hole.normal, 0.058, 0.024, side > 0 ? 8 : 4),
          PALETTE.steel,
        );
      }
      parts.add('canvas', rope(path, 0.021, 5), PALETTE.rope);
    }
}

const ARCH_STEPS = 40;
/** Middle of the casting in which bow and spine cross. */
const KNUCKLE = { width: 0.64, height: 0.78, depth: 0.66 };

/** From the foot on the deck straight up, then around the envelope to the peak. */
export function bowPath(plan: Plan, side: Side): Vector3[] {
  const arch = Array.from({ length: ARCH_STEPS + 1 }, (_, i) => {
    const s = lerp(FLANK, 1, i / ARCH_STEPS);
    const normal = baseNormal(plan, plan.bowX, s, side).setX(0).normalize();
    return basePoint(plan, plan.bowX, s, side).addScaledVector(normal, LINE_Z - 6.82);
  });
  // Both halves run on in their own direction until they meet: a pointed arch.
  const [end, before] = [arch[ARCH_STEPS]!, arch[ARCH_STEPS - 1]!];
  const way = end.clone().sub(before);
  arch.push(end.clone().addScaledVector(way, (side * 0.1 - end.z) / way.z));
  return [new Vector3(plan.bowX, -0.1, side * LINE_Z), ...arch];
}

const LAMP_Y = 6.1;
const lampHead = (plan: Plan, side: number): Vector3 =>
  new Vector3(plan.bowX + 0.86, LAMP_Y, side * (LINE_Z + 0.04));
const lampFacing = (side: number): Vector3 => new Vector3(0.42, -1, side * -0.3).normalize();

/** Where the light of a mast lamp starts, just below its lens. */
export const mastLamp = (plan: Plan, side: number): Vector3 =>
  lampHead(plan, side).addScaledVector(lampFacing(side), 0.1);

/** A flood lamp on a bracket, turned down so as not to blind anybody. */
function addMastLamp(parts: PartBin, plan: Plan, side: number): void {
  const head = lampHead(plan, side);
  const facing = lampFacing(side);
  const at = { position: head, facing, up: [0, 0, -1] as const };
  const space = toSpace(at);
  // The housing, with a back that slopes so that rain and dust run off.
  parts.add(
    'hard',
    profileRing(
      { width: 0.8, height: 0.32, radius: 0.09, cornerSteps: 6 },
      [
        [0, 0.02],
        [0, -0.1],
        [-0.03, -0.14],
        [-0.09, -0.17],
      ],
      space,
      { capEnd: true },
    ),
    PALETTE.fitting,
  );
  lampStrip(parts, { at, length: 0.74, width: 0.27, height: 0.07 });
  // A forked arm from a bolted plate, with a knuckle on each side to turn the head.
  const root = new Vector3(plan.bowX + 0.2, LAMP_Y + 0.42, side * (LINE_Z + 0.04));
  parts.add(
    'hard',
    cutBox(
      [0.06, 0.44, 0.24],
      root
        .clone()
        .setY(LAMP_Y + 0.36)
        .toArray(),
      0.012,
    ),
    PALETTE.fitting,
  );
  for (const end of [-1, 1]) {
    const knuckle = space(end * 0.43, 0, -0.05);
    parts.add(
      'hard',
      rope(
        [
          root,
          root
            .clone()
            .lerp(knuckle, 0.3)
            .add(new Vector3(0, 0.12, 0)),
          root
            .clone()
            .lerp(knuckle, 0.75)
            .add(new Vector3(0, 0.1, 0)),
          knuckle,
        ],
        0.022,
        8,
      ),
      PALETTE.fitting,
    );
    const axis = space(end, 0, 0)
      .sub(space(0, 0, 0))
      .normalize();
    parts.add('fittings', button(knuckle, axis, 0.05, 0.03, 16), PALETTE.steel);
  }
}

/** The bow: two masts that become one arch. It is the gesture of the platform. */
export function addBow(parts: PartBin, plan: Plan): void {
  const along = new Vector3(1, 0, 0);
  const sleeve = (points: readonly Vector3[], side: number): void => {
    const sections = sectionsAlong(points, along);
    parts.add(
      'hard',
      beam(sleeved(sections), BOW.depth + 0.09, BOW.width + 0.09, 0.1),
      PALETTE.fitting,
    );
    // Bolts outside and on the side toward the deck: the two faces a climber can reach.
    const [a, b] = [points[0]!, points[points.length - 1]!];
    const way = b.clone().sub(a).normalize();
    const out = new Vector3(0, way.z, -way.y);
    if (out.z * side < 0) out.negate();
    const middle = points[Math.floor(points.length / 2)]!;
    if (points.length < 3) middle.copy(a).lerp(b, 0.5);
    const reach = a.distanceTo(b) * 0.28;
    for (const end of [-1, 1]) {
      const at = middle.clone().addScaledVector(way, end * reach);
      bigBolt(parts, at.clone().addScaledVector(out, BOW.width / 2 + 0.044), out);
      if (side > 0) bigBolt(parts, at.clone().setX(plan.bowX + BOW.depth / 2 + 0.044), along);
    }
  };
  for (const side of [1, -1] as const) {
    const path = bowPath(plan, side);
    parts.add(
      'hard',
      beam(sectionsAlong(path, along), BOW.depth, BOW.width, BOW.radius),
      PALETTE.shellDark,
    );
    const at = (y: number): Vector3 => new Vector3(plan.bowX, y, side * LINE_Z);
    // The mast telescopes: three lengths, each held by a pinned sleeve.
    for (const y of [4.6, 9.2]) sleeve([at(y - 0.34), at(y), at(y + 0.34)], side);
    addMastLamp(parts, plan, side);
    sleeve(path.slice(16, 19), side);
    sleeve(path.slice(-5, -2), side);
    sleeve([at(0.02), at(0.3), at(0.6)], side);
    parts.add(
      'hard',
      cutBox([0.86, 0.05, 0.72], [plan.bowX, 0.026, side * LINE_Z], 0.012),
      PALETTE.fitting,
    );
    for (const dx of [-0.35, 0.35])
      for (const dz of [-0.27, 0.27])
        parts.add(
          'fittings',
          stud(new Vector3(plan.bowX + dx, 0.05, side * LINE_Z + dz), UP, 0.045, 0.035, 6),
          PALETTE.steel,
        );
    // The first strap pulls at a lug on the mast.
    const lug = plan.loads[0]!.hole;
    parts.add(
      'hard',
      cutBox([0.44, 0.2, 0.036], [lug.x - 0.13, lug.y, side * LINE_Z], 0.01),
      PALETTE.fitting,
    );
  }
  // The low end of the spine is bolted to the collar of the nose.
  const nose = spineFrame(plan, plan.noseX - 0.004).origin;
  parts.add(
    'hard',
    softBox([0.52, 0.34, 0.36], [nose.x - 0.14, nose.y - 0.08, 0], 0.07, [0, 0, 0], 3),
    PALETTE.fitting,
  );
  // Behind it a plate on each side fills the corner between spine, bow, and skin.
  for (const side of [1, -1]) {
    const under = (dx: number, down: number): Vector3 => {
      const { origin, up } = spineFrame(plan, plan.bowX + dx);
      return origin.addScaledVector(up, -down);
    };
    const outline = [under(0.12, 0.05), under(1.5, 0.05), under(1.48, 0.17), under(1.14, 0.42)];
    outline.push(under(0.34, 0.62), under(0.12, 0.62));
    const face = (z: number): Vector3[] => outline.map((p) => p.clone().setZ(side * z));
    parts.add(
      'hard',
      loftLoops([face(0.128), face(0.158)], { capStart: true, capEnd: true }),
      PALETTE.shellDark,
    );
    for (const dx of [0.5, 0.88, 1.26])
      bigBolt(parts, under(dx, 0.09).setZ(side * 0.157), new Vector3(0, 0, side), 0.03);
  }
  // One casting closes the corner. Both halves of the bow and the spine end in it.
  const peak = new Vector3(plan.bowX, spineFrame(plan, plan.bowX).origin.y + 0.02, 0);
  const { width, height, depth } = KNUCKLE;
  parts.add(
    'hard',
    softBox([width, height, depth], peak.toArray(), 0.11, [0, 0, 0], 4),
    PALETTE.fitting,
  );
  for (const side of [1, -1])
    for (const [dx, dy] of [
      [-0.2, -0.26],
      [0.2, -0.26],
      [-0.2, 0.26],
      [0.2, 0.26],
    ] as const)
      bigBolt(
        parts,
        peak.clone().add(new Vector3(dx, dy, side * (depth / 2 - 0.002))),
        new Vector3(0, 0, side),
      );
}
