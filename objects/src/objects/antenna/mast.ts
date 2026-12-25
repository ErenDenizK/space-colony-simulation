import { CatmullRomCurve3, ExtrudeGeometry, Shape, Vector3 } from 'three';
import { hexagon, stud, toSpace } from '../../kit/hard-space';
import { PALETTE, shade } from '../../kit/palette';
import {
  button,
  chamferedOutline,
  lerp,
  type PartBin,
  rod,
  rope,
  smoothstep,
  softBox,
} from '../../kit/shapes';
import { sweepFrames } from '../../kit/soft-parts';
import { type AntennaForm, TUBE } from './form';
import { gland } from './gland';

const X = new Vector3(1, 0, 0);

/** Lengths that slide into each other for the journey: each is thinner than the one below. */
const LENGTHS = [
  { from: 0, to: 0.36, width: 0.21, depth: 0.23 },
  { from: 0.36, to: 0.69, width: 0.175, depth: 0.195 },
  { from: 0.69, to: 1, width: 0.14, depth: 0.16 },
] as const;

const mastFrames = (form: AntennaForm, from: number, to: number, steps: number) =>
  Array.from({ length: steps + 1 }, (_, i) => {
    const { point, front } = form.mast(lerp(from, to, i / steps));
    return { origin: point, side: X, up: front };
  });

export function addMast(parts: PartBin, form: AntennaForm): void {
  for (const { from, to, width, depth } of LENGTHS)
    parts.add(
      'hard',
      sweepFrames(
        mastFrames(form, from, Math.min(1, to + 0.02), 14),
        chamferedOutline(width, depth, 0.03),
      ),
      PALETTE.shellDark,
    );
  for (const [index, share] of [0.36, 0.69].entries()) {
    const { width, depth } = LENGTHS[index]!;
    addSleeve(parts, form, share, width + 0.055, depth + 0.055);
  }
}

/** The bolted sleeve of the family. It grips both lengths. */
function addSleeve(
  parts: PartBin,
  form: AntennaForm,
  share: number,
  width: number,
  depth: number,
  group = 'hard',
): void {
  const half = 0.026;
  parts.add(
    group,
    sweepFrames(
      mastFrames(form, share - half, share + half, 4),
      chamferedOutline(width, depth, 0.03),
    ),
    PALETTE.fitting,
  );
  for (const shift of [-0.55, 0.55]) {
    const { point, along, front } = form.mast(share + half * shift);
    for (const side of [-1, 1]) {
      const face = toSpace({
        position: point.clone().addScaledVector(X, (side * width) / 2),
        facing: X.clone().multiplyScalar(side),
        up: along,
      });
      parts.add(
        'fittings',
        hexagon(face(0, 0, -0.002), X.clone().multiplyScalar(side), 0.024, 0.02),
        PALETTE.steel,
      );
    }
    parts.add(
      'fittings',
      hexagon(point.clone().addScaledVector(front, depth / 2 - 0.002), front, 0.024, 0.02),
      PALETTE.steel,
    );
  }
}

export const HEEL = { width: 0.7, depth: 0.6, corner: 0.07, top: 0.024 };

/** A cheek of the heel, round around the pin, seen from its side. */
function cheek(pinHeight: number, thickness: number): ExtrudeGeometry {
  const [head, foot] = [0.078, 0.125];
  const shape = new Shape();
  shape.moveTo(-foot, 0);
  shape.lineTo(foot, 0);
  const from = 0.32;
  for (let i = 0; i <= 20; i += 1) {
    const angle = lerp(from, Math.PI - from, i / 20);
    shape.lineTo(Math.cos(angle) * head, pinHeight + Math.sin(angle) * head);
  }
  shape.closePath();
  const bevel = 0.006;
  const plate = new ExtrudeGeometry(shape, {
    depth: thickness - bevel * 2,
    bevelThickness: bevel,
    bevelSize: bevel,
    bevelOffset: -bevel,
    bevelSegments: 2,
  });
  plate.translate(0, 0, bevel - thickness / 2);
  return plate.rotateY(Math.PI / 2) as ExtrudeGeometry;
}

/** The heel: a pin on which the mast is raised, between two cheeks on a plate screwed down. */
export function addHeel(parts: PartBin, form: AntennaForm): void {
  const { point } = form.mast(0);
  const low = form.footing === 'deck' ? 0 : -0.03;
  parts.add(
    'foot',
    softBox(
      [HEEL.width, HEEL.top - low, HEEL.depth],
      [0, (HEEL.top + low) / 2, point.z],
      0.013,
      [0, 0, 0],
      3,
    ),
    PALETTE.shellDark,
  );
  for (const side of [-1, 1]) {
    const x = side * 0.146;
    parts.add(
      'foot',
      cheek(point.y - HEEL.top, 0.036).translate(x, HEEL.top - 0.002, point.z),
      PALETTE.fitting,
    );
    // Ribs brace the cheeks against a side wind.
    for (const z of [-0.066, 0.066]) {
      const rib = new Shape();
      rib.moveTo(0, 0);
      rib.lineTo(0.105, 0);
      rib.lineTo(0.105, 0.018);
      rib.lineTo(0.016, 0.115);
      rib.lineTo(0, 0.115);
      rib.closePath();
      const plate = new ExtrudeGeometry(rib, {
        depth: 0.01,
        bevelThickness: 0.003,
        bevelSize: 0.003,
        bevelOffset: -0.003,
        bevelSegments: 1,
      });
      plate.translate(0, 0, -0.005);
      if (side < 0) plate.rotateY(Math.PI);
      plate.translate(x + side * 0.017, HEEL.top - 0.001, point.z + z);
      parts.add('foot', plate, PALETTE.fitting);
    }
    const out = X.clone().multiplyScalar(side);
    const face = point.clone().setX(x + side * 0.017);
    parts.add('fittings', stud(face, out, 0.05, 0.007, 28), PALETTE.steel);
    for (const z of [-1, 1]) {
      const at = new Vector3(
        side * (HEEL.width / 2 - 0.075),
        HEEL.top - 0.001,
        point.z + z * (HEEL.depth / 2 - 0.075),
      );
      const up = new Vector3(0, 1, 0);
      parts.add('fittings', stud(at, up, 0.04, 0.007, 24), PALETTE.steel);
      parts.add('fittings', hexagon(at.setY(HEEL.top + 0.005), up, 0.026, 0.022), PALETTE.steel);
    }
  }
  // A pin with a head on one side and a cotter through its free end on the other.
  const [head, tail] = [point.clone().setX(-0.168), point.clone().setX(0.212)];
  parts.add('fittings', rod(head, tail, 0.027, 24), PALETTE.steel);
  parts.add(
    'fittings',
    hexagon(point.clone().setX(-0.169), X.clone().negate(), 0.042, 0.026),
    PALETTE.steel,
  );
  const ring = Array.from({ length: 21 }, (_, i) => {
    const angle = (i / 20) * Math.PI * 2;
    return new Vector3(
      0.195,
      point.y - 0.042 + Math.cos(angle) * 0.042,
      point.z + Math.sin(angle) * 0.026,
    );
  });
  parts.add('fittings', rope(ring, 0.0036, 7), PALETTE.accent);
  // The shoe rounds off the end, so that the mast can swing down.
  parts.add(
    'foot',
    rod(point.clone().setX(-0.122), point.clone().setX(0.122), 0.112, 40),
    PALETTE.fitting,
  );
  addSleeve(parts, form, 0.046, 0.244, 0.264, 'foot');
}

/** The hoist: a drum at the height of a hand, a line up the mast, a block, and a bridle. */
export function addHoist(parts: PartBin, form: AntennaForm): void {
  const drum = form.mast(0.125);
  const block = form.mast(0.925);
  const drumAt = drum.point.clone().addScaledVector(drum.front, 0.205);
  for (const side of [-1, 1]) {
    parts.add(
      'hard',
      sweepFrames(
        [0.08, 0.29].map((reach) => ({
          origin: drum.point
            .clone()
            .addScaledVector(X, side * 0.088)
            .addScaledVector(drum.front, reach),
          side: X,
          up: drum.along,
        })),
        chamferedOutline(0.014, 0.19, 0.004),
      ),
      PALETTE.fitting,
    );
  }
  const across = (from: number, to: number, radius: number, sides = 24) =>
    rod(drumAt.clone().setX(from), drumAt.clone().setX(to), radius, sides);
  parts.add('hard', across(-0.08, 0.08, 0.05), PALETTE.steel);
  // Wound line, turn beside turn.
  for (let i = 0; i < 6; i += 1)
    parts.add(
      'canvas',
      across(-0.06 + i * 0.02, -0.0415 + i * 0.02, 0.0605, 20),
      shade(PALETTE.webbing, i % 2 ? 0.92 : 1.02),
    );
  parts.add('fittings', across(-0.105, 0.15, 0.014, 14), PALETTE.steel);
  const crank = drum.along
    .clone()
    .multiplyScalar(-0.86)
    .addScaledVector(drum.front, 0.5)
    .normalize();
  const [low, high] = [
    drumAt.clone().setX(0.14),
    drumAt.clone().setX(0.14).addScaledVector(crank, 0.24),
  ];
  parts.add('fittings', rod(low, high, 0.013, 12), PALETTE.steel);
  parts.add('hard', button(low.clone().setX(0.125), X, 0.028, 0.03, 18), PALETTE.fitting);
  parts.add(
    'hard',
    rod(high.clone().setX(0.128), high.clone().setX(0.27), 0.019, 18),
    PALETTE.accent,
  );

  // The block that turns the line stands out from the mast on two plates.
  const wheel = block.point.clone().addScaledVector(block.front, 0.2);
  for (const side of [-1, 1])
    parts.add(
      'hard',
      sweepFrames(
        [0.05, 0.255].map((reach) => ({
          origin: block.point
            .clone()
            .addScaledVector(X, side * 0.036)
            .addScaledVector(block.front, reach),
          side: X,
          up: block.along,
        })),
        chamferedOutline(0.012, 0.13, 0.004),
      ),
      PALETTE.fitting,
    );
  parts.add(
    'fittings',
    rod(wheel.clone().setX(-0.024), wheel.clone().setX(0.024), 0.05, 28),
    PALETTE.steel,
  );
  parts.add(
    'fittings',
    rod(wheel.clone().setX(-0.055), wheel.clone().setX(0.055), 0.014, 12),
    PALETTE.steel,
  );

  // Down the front of the mast to the drum, and forward to the bridle of the highest sail.
  const run = Array.from({ length: 24 }, (_, i) => {
    const { point, front } = form.mast(lerp(0.915, 0.14, i / 23));
    return point.addScaledVector(front, 0.152);
  });
  const highest = form.sails.at(-1)!;
  const edge = highest.start + highest.length - TUBE.radius;
  const knot = form.line(edge + 0.27).point;
  parts.add(
    'canvas',
    rope(
      [
        knot,
        wheel.clone().addScaledVector(block.along, 0.056).addScaledVector(block.front, 0.01),
        wheel.clone().addScaledVector(block.front, -0.05).addScaledVector(block.along, 0.02),
        ...run,
        drumAt.clone().addScaledVector(drum.front, -0.056),
      ],
      0.0085,
      8,
    ),
    PALETTE.webbing,
  );
  parts.add(
    'fittings',
    rod(knot.clone().setX(-0.034), knot.clone().setX(0.034), 0.022, 18),
    PALETTE.steel,
  );
  for (const side of [-1, 1]) {
    const eye = form.line(edge, side * form.halfWidth(edge) * 0.66, 0).point;
    parts.add(
      'canvas',
      rope([eye, eye.clone().lerp(knot, 0.5), knot.clone().setX(side * 0.022)], 0.0085, 8),
      PALETTE.webbing,
    );
    parts.add(
      'fittings',
      rod(
        eye.clone().setX(eye.x - 0.035),
        eye.clone().setX(eye.x + 0.035),
        TUBE.radius + 0.007,
        20,
      ),
      PALETTE.steel,
    );
  }
}

/** The collar the guys are pinned to. */
export function addGuyCollar(parts: PartBin, form: AntennaForm): readonly [Vector3, Vector3] {
  const share = 0.855;
  addSleeve(parts, form, share, 0.19, 0.21);
  const { point, front } = form.mast(share);
  return [-1, 1].map((side) => {
    const lug = point
      .clone()
      .addScaledVector(X, side * 0.075)
      .addScaledVector(front, -0.13);
    parts.add('hard', softBox([0.018, 0.07, 0.09], lug.toArray(), 0.009), PALETTE.fitting);
    return lug.addScaledVector(front, -0.03);
  }) as [Vector3, Vector3];
}

/** Signal and power for the head run down the back of the mast, clipped at even steps. */
export function addRiser(parts: PartBin, form: AntennaForm, endAt: Vector3): void {
  const spot = (share: number, out = 0): Vector3 => {
    const { point, front } = form.mast(share);
    const depth = LENGTHS.find(({ to }) => share <= to)!.depth;
    return point.addScaledVector(front, -depth / 2 - 0.017 - out).setX(0.03);
  };
  const path = Array.from({ length: 26 }, (_, i) => {
    const share = lerp(0.958, 0.09, i / 25);
    const over = [0.36, 0.69, 0.855].map((sleeve) => Math.abs(share - sleeve));
    return spot(share, 0.034 * (1 - smoothstep(0.028, 0.05, Math.min(...over))));
  });
  // It enters the head through the fixed ring of the bearing, and from there runs inside.
  const top = form.mast(1).point;
  const entry = new Vector3(0.03, top.y - 0.045, top.z - 0.126);
  gland(parts, entry, new Vector3(0, -1, 0), 0.0145);
  const heel = form.mast(0).point;
  const lying = form.footing === 'deck' ? 0.0145 : 0.007;
  const ground = (x: number, z: number): Vector3 => new Vector3(x, lying, z);
  const away = heel.z - HEEL.depth / 2;
  gland(parts, endAt, new Vector3(0, 0, -1), 0.0145);
  parts.add(
    'hard',
    rope(
      smooth(
        [
          entry,
          entry.clone().add(new Vector3(0, -0.09, 0)),
          ...path,
          new Vector3(0.05, 0.3, away - 0.1),
          new Vector3(0.09, 0.09, away - 0.17),
          ground(0.18, away - 0.23),
          ground(0.36, away - 0.2),
          ground(0.52, away + 0.02),
          ground(0.55, heel.z + 0.3),
          ground(0.42, lerp(heel.z, endAt.z, 0.45)),
          ground(0.24, lerp(heel.z, endAt.z, 0.75)),
          ground(endAt.x, endAt.z - 0.34),
          endAt.clone().add(new Vector3(0, -0.1, -0.17)),
          endAt.clone().add(new Vector3(0, 0, -0.07)),
          endAt,
        ],
        4,
      ),
      0.0145,
      7,
    ),
    PALETTE.rubber,
  );
  for (const share of [0.11, 0.2, 0.3, 0.46, 0.58, 0.78, 0.94]) {
    const { along } = form.mast(share);
    parts.add(
      'fittings',
      rod(
        spot(share).addScaledVector(along, -0.014),
        spot(share).addScaledVector(along, 0.014),
        0.021,
        12,
      ),
      PALETTE.steel,
    );
  }
}

/** Rounds the corners of a path, so that a cable never shows a kink. */
export function smooth(points: Vector3[], perSpan = 3): Vector3[] {
  return points.length < 3
    ? points
    : new CatmullRomCurve3(points, false, 'centripetal').getPoints(points.length * perSpan);
}
