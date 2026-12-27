import { type Color, Shape as Outline, ShapeGeometry, Vector3 } from 'three';
import type { Solid } from '../../kit/hall/trim';
import { blend, PALETTE, shade } from '../../kit/palette';
import {
  button,
  gridSurface,
  lerp,
  type PartBin,
  profileRing,
  roundedRectangle,
} from '../../kit/shapes';
import { outward, type Shape, SMALL } from './cloak';
import { MAST_ANGLE } from './plan';
import type { Veils } from './veils';
import { rod } from './shapes';

/** A window in the cloth: a hard sleeve that stands upright where the cloth leans. */
export interface PortPlan {
  /** Cushion in which it stands. */
  lobe: number;
  /** Middle, above the foot of the cloak. */
  y: number;
  width: number;
  height: number;
  /** Angle around the cloak, for a window that is not in the middle of a cushion. */
  angle?: number;
  /** How far it stands out beyond what the lean of the cloth asks for. */
  stand?: number;
}

export interface Port extends PortPlan {
  angle: number;
  /** How far its sleeve reaches back into the room. */
  deep: number;
  /** From the space of the window (x right, y up, z out of its face) to that of the cloak. */
  space: (x: number, y: number, z: number) => Vector3;
  /** Moves a place along the sleeve until it lies between the cloth and the lining of the room. */
  behindCloth: (point: Vector3) => Vector3;
  solid: Solid;
}

/**
 * Width of the face of a sleeve. A large window has a sturdier one: afar, the lit reveal within it
 * and its outer wall are both off by a hand or two, and the light must not come through.
 */
const frameOf = ({ width }: { width: number }): number => (width > 1.5 ? 0.25 : 0.17);
/** So far behind the cloth a sleeve ends, before the lining of the room begins. */
const BEHIND = 0.22;
/** The cloth ends within the frame, so that no lit wall shows between them from afar. */
const HEM = 0.09;

/**
 * So far beyond the frame a plate behind the cloth keeps the light of the room in. Afar, the strips
 * of cloth above and below a window are thinner than what the mesh may be off, and they tear.
 */
const PLATE = { cabin: 0.32, common: 0.52 } as const;

/** Radius of the corners of an opening, one third of its shorter side. */
export const cornerOf = (width: number, height: number): number => Math.min(width, height) * 0.32;

/** Dark green like the crates. Hands and grit have rubbed its outer edge thin. */
const SLEEVE = blend(PALETTE.shellDark, PALETTE.shell, 0.9);
const EDGE = blend(PALETTE.shell, PALETTE.shellInside, 0.7);

/** Lids hang in the light of the room, but only near the eye: from afar they would float as dashes. */
export const browOf = (room: string): string => `${room}-brow`;

export function portAt(shape: Shape, plan: PortPlan): Port {
  const { lobe, y, width, height, stand = 0 } = plan;
  const angle = plan.angle ?? shape.angle(shape.lobe(lobe));
  const turn = (angle - MAST_ANGLE) / (Math.PI * 2);
  const out = outward(angle);
  const right = new Vector3(out.z, 0, -out.x);
  const middle = shape.at(turn, y);
  // The sleeve ends where it stands clear of the cloth, which leans out toward the ground.
  const reach = (at: number): number => shape.at(turn, at).sub(middle).dot(out);
  const frame = frameOf(plan);
  const [low, high] = [reach(y - height / 2 - frame), reach(y + height / 2 + frame)];
  const front = Math.max(low, high) + 0.17 + stand;
  const deep = 0.6 + stand + Math.abs(low - high);
  const origin = middle.addScaledVector(out, front);
  const [halfX, halfY] = [width / 2 + HEM, height / 2 + HEM];
  const radius = cornerOf(width, height) + HEM * 0.8;
  const from = new Vector3();
  return {
    ...plan,
    angle,
    deep,
    space: (x, up, z) =>
      origin
        .clone()
        .addScaledVector(right, x)
        .addScaledVector(out, z)
        .setY(origin.y + up),
    behindCloth: (point) => {
      const away = point.clone().sub(shape.middle(point.y));
      const outside = away.lengthSq() - (shape.radius(point.y) - BEHIND) ** 2;
      const toward = away.dot(out);
      const root = Math.sqrt(Math.max(0, toward ** 2 - outside));
      return point.addScaledVector(out, root - toward);
    },
    solid: (point) => {
      from.copy(point).sub(origin);
      const qx = Math.abs(from.dot(right)) - halfX + radius;
      const qy = Math.abs(from.y) - halfY + radius;
      const z = from.dot(out);
      const round = Math.hypot(Math.max(qx, 0), Math.max(qy, 0)) + Math.min(Math.max(qx, qy), 0);
      return Math.max(round - radius, -deep - 1 - z, z);
    },
  };
}

export interface PortDress {
  /** Group whose lamp lights the reveal, and the group of what shines there. */
  room: string;
  veil: string;
  /** Share of the opening that a curtain covers, from 0 to 1, with its color. */
  curtain?: { share: number; color: Color; from: 1 | -1 };
  /** Paint of the sleeve. */
  paint?: Color;
  /** The lid that kept the pane safe on the way, raised by this many radians from closed. */
  lid?: number;
  /** The hinges are left of a lid that is gone. */
  hasLostLid?: boolean;
  detail?: number;
  /** The reveal ends at the lining that it was made with, and not in the room. */
  isLined?: boolean;
}

/**
 * The hard sleeve in the cloth, with the plate behind it. A ring faces out of the window where its
 * profile runs inward. The other way round it turns black.
 */
function addSleeve(
  parts: PartBin,
  port: Port,
  { paint = SLEEVE, detail = 1, isLined = false }: Pick<PortDress, 'paint' | 'detail' | 'isLined'>,
) {
  const { width, height, space, behindCloth, deep } = port;
  const frame = frameOf(port);
  const shape = {
    width,
    height,
    radius: cornerOf(width, height),
    cornerSteps: Math.max(2, Math.round(4 * detail)),
  };
  parts.add(
    'hard',
    profileRing(
      shape,
      [
        [frame + PLATE[isLined ? 'common' : 'cabin'], 0.1 - deep],
        [frame, 0.1 - deep],
        [frame, -0.045],
        [frame - 0.006, -0.012],
        [frame - 0.035, 0],
        [0.04, 0],
        [0.012, -0.012],
        [0, -0.05],
        [0.012, -0.2],
      ] as [number, number][],
      (x, y, z) => (z > 0.11 - deep ? space(x, y, z) : behindCloth(space(x, y, z))),
      { orient: false },
    ),
    paint,
  );
  // A bead around its outer edge catches the light of the sky, so that the sleeve is no black hole.
  parts.add(
    'hard',
    profileRing(
      shape,
      [
        [frame + 0.002, -0.016],
        [frame - 0.012, 0.008],
        [frame - 0.032, 0.013],
        [frame - 0.05, 0.001],
      ],
      space,
      { orient: false },
    ),
    paint === SLEEVE ? EDGE : blend(paint, EDGE, 0.5),
  );
  return shape;
}

/** A window: its sleeve with a deep reveal, the pane, and the curtain that people sewed behind it. */
export function addPort(parts: PartBin, veils: Veils, port: Port, dress: PortDress): void {
  const { width, height, space, deep } = port;
  const { room, veil, curtain, paint = SLEEVE, lid } = dress;
  const shape = addSleeve(parts, port, dress);
  // The gasket keeps the pane in, and the lining behind it takes the light of the room.
  parts.add(
    'hard',
    profileRing(
      shape,
      [
        [0.014, -0.17],
        [-0.028, -0.17],
        [-0.028, -0.21],
      ],
      space,
      { orient: false },
    ),
    PALETTE.rubber,
  );
  if (!dress.isLined)
    parts.add(
      room,
      profileRing(
        shape,
        [
          [-0.02, -0.205],
          [0.0, -0.215],
          [0.05, 0.08 - deep],
          [0.09, -deep],
        ],
        space,
        { orient: false },
      ),
      PALETTE.shellInside,
    );
  const pane = new ShapeGeometry(
    new Outline(roundedRectangle(width - 0.03, height - 0.03, shape.radius - 0.015, 3)),
  );
  const position = pane.getAttribute('position');
  for (let i = 0; i < position.count; i += 1) {
    const at = space(position.getX(i), position.getY(i), -0.185);
    position.setXYZ(i, at.x, at.y, at.z);
  }
  pane.computeVertexNormals();
  parts.add('glass', pane, PALETTE.linen);
  if (lid !== undefined && !dress.hasLostLid) addLid(parts, port, room, paint, lid);
  else if (dress.hasLostLid)
    for (const side of [-1, 1])
      parts.add(
        SMALL,
        rod(
          space(side * width * 0.3 - 0.05, height / 2 + 0.085, 0.035),
          space(side * width * 0.3 + 0.05, height / 2 + 0.085, 0.035),
          0.018,
          8,
        ),
        PALETTE.woodDark,
      );
  if (curtain) addCurtain(veils, port, veil, curtain);
}

/** A window that has lost its pane is closed with the lid of a tank, screwed to its sleeve. */
export function addPlate(parts: PartBin, port: Port): void {
  const { width, height, space } = port;
  addSleeve(parts, port, {});
  const radius = cornerOf(width, height) + 0.12;
  const plate = { width: width + 0.24, height: height + 0.24, radius, cornerSteps: 4 };
  const steel = blend(PALETTE.steel, PALETTE.shellInside, 0.4);
  parts.add(
    'hard',
    profileRing(
      plate,
      [
        [-0.004, -0.02],
        [0, 0.014],
        [-0.012, 0.028],
        [-0.13, 0.034],
        [-0.17, 0.052],
      ],
      space,
      { capEnd: true, orient: false },
    ),
    steel,
  );
  for (const x of [-1, 1])
    for (const y of [-1, 0, 1]) {
      const at = space(x * (width / 2 + 0.05), y * (height / 2 - 0.08), 0.03);
      const out = space(0, 0, 1).sub(space(0, 0, 0));
      parts.add(SMALL, button(at, out, 0.026, 0.02, 6), shade(PALETTE.steel, 0.7));
    }
}

/** The lid hangs above its window like a brow. Its pale lower side catches the light of the room. */
function addLid(parts: PartBin, port: Port, room: string, paint: Color, raised: number): void {
  const { width, height, space } = port;
  const radius = cornerOf(width, height) + 0.05;
  // A tall one is folded in two, and only its upper half is raised.
  const [w, h] = [width + 0.13, Math.min(height, 0.66) + 0.13];
  const pin = height / 2 + 0.085;
  const [sin, cos] = [Math.sin(raised), Math.cos(raised)];
  // x to the right, y down along the lid from its hinge, z out of its outer face.
  const onLid = (x: number, y: number, z: number): Vector3 =>
    space(x, pin - (h / 2 - y) * cos + z * sin, 0.035 + (h / 2 - y) * sin + z * cos);
  const shape = { width: w, height: h, radius, cornerSteps: 3 };
  parts.add(
    'hard',
    profileRing(
      shape,
      [
        [-0.02, 0],
        [0, 0.012],
        [0, 0.03],
        [-0.018, 0.045],
        [-0.07, 0.038],
      ],
      onLid,
      { capEnd: true, orient: false },
    ),
    (position, normal) =>
      Math.min(Math.abs(normal.y), Math.hypot(normal.x, normal.z)) > 0.45
        ? blend(paint, EDGE, 0.35)
        : shade(paint, 1 + 0.05 * Math.sin(position.x * 7)),
  );
  parts.add(
    browOf(room),
    profileRing(
      shape,
      [
        [-0.05, 0.012],
        [-0.02, 0],
      ],
      onLid,
      { capStart: true, orient: false },
    ),
    PALETTE.lining,
  );
  for (const side of [-1, 1])
    parts.add(
      SMALL,
      rod(
        space(side * (w / 2 - 0.03), -height * 0.1, 0.01),
        onLid(side * (w / 2 - 0.03), -h * 0.18, 0),
        0.011,
      ),
      PALETTE.steel,
    );
}

/** Cloth on a rod behind the pane. The lamp of the room shines through it. */
function addCurtain(
  veils: Veils,
  { width, height, space }: Port,
  group: string,
  { share, color, from }: NonNullable<PortDress['curtain']>,
): void {
  const [w, h] = [width + 0.1, height + 0.12];
  const columns = Math.max(4, Math.round(9 * share)) * 2;
  const rows = [h / 2, -h / 2].map((y) =>
    Array.from({ length: columns + 1 }, (_, i) => {
      const x = lerp(-w / 2, -w / 2 + w * share, i / columns) * -from;
      return space(x, y, -0.42 + (i % 2 ? 0.026 : -0.026));
    }),
  );
  veils.add(group, gridSurface(rows), color, (i) => (i % 2 ? 0.62 : 0.4));
}
