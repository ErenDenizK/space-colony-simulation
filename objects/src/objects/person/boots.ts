import { type Color, Matrix4, Vector3 } from 'three';
import { blend, PALETTE, shade } from '../../kit/palette';
import { loftLoops, rope, smoothstep, softBox } from '../../kit/shapes';
import { CUFF } from './body';
import { cast } from './mesher';
import { addBuckle, at, band, circle, hoop, oval, resample, strapFrame, strapTail } from './parts';
import { boneIndex, type Frames, type Side, SIDES, signOf, SIZE } from './rig';
import {
  blendMax,
  blendMin,
  capsule,
  closeness,
  creases,
  ellipsoid,
  type Field,
  inFrame,
  leave,
} from './sculpt';
import type { SkinBin, WeightsAt } from './skin-bin';

const GROUND = -SIZE.ankle;
const SOLE_TOP = GROUND + 0.033;
const SOLE = { middle: 0.047, half: 0.138, power: 2.5 } as const;

const soleWidth = (along: number): number => 0.045 + 0.0085 * smoothstep(-0.3, 0.45, along);
/** The big toe lies on the inside, so the outline leans there. */
const soleLean = (sign: number, along: number): number => -sign * 0.009 * smoothstep(0, 1, along);

/** The outline of a sole in the space of a foot, wider at the ball and hooked toward the inside. */
export function soleOutline(sign: number, grow: number, count = 44): Vector3[] {
  return Array.from({ length: count }, (_, i) => {
    const angle = (i / count) * Math.PI * 2;
    const [s, c] = [Math.sin(angle), Math.cos(angle)];
    const { power } = SOLE;
    const k = (Math.abs(s) ** power + Math.abs(c) ** power) ** (-1 / power);
    const along = c * k;
    return at(
      s * k * (soleWidth(along) + grow) + soleLean(sign, along),
      0,
      SOLE.middle + along * (SOLE.half + grow),
    );
  });
}

/** The boot bends over the ball of the foot, a little farther back on top than in the sole. */
function toeWeights(rest: Frames, side: Side): (point: Vector3) => number {
  const toFoot = rest[`foot${side}`].clone().invert();
  const p = new Vector3();
  return (point) => {
    p.copy(point).applyMatrix4(toFoot);
    return smoothstep(SIZE.ball - 0.03, SIZE.ball + 0.018, p.z);
  };
}

function bootForms(rest: Frames, side: Side): { boot: Field; foot: Field; shaft: Field } {
  const sign = signOf(side);
  const heel = ellipsoid([0, -0.03, -0.034], [0.042, 0.058, 0.05]);
  const ankle = capsule([0, 0.02, -0.006], [0, -0.02, 0.02], 0.049, 0.046);
  const instep = capsule([0, -0.018, 0.03], [-sign * 0.003, -0.042, 0.095], 0.043, 0.035);
  const toe = ellipsoid([-sign * 0.006, -0.045, 0.122], [0.048, 0.034, 0.056]);
  // Cloth-like leather breaks across the ankle and again over the ball of the foot.
  const breaks = creases([
    {
      from: [sign * 0.05, 0.012, 0.03],
      to: [-sign * 0.05, 0.004, 0.045],
      depth: 0.0105,
      width: 0.0115,
    },
    {
      from: [-sign * 0.05, 0.03, 0.03],
      to: [sign * 0.045, 0.036, 0.03],
      depth: 0.008,
      width: 0.0115,
    },
    {
      from: [sign * 0.05, -0.03, 0.1],
      to: [-sign * 0.04, -0.012, 0.092],
      depth: 0.0055,
      width: 0.0105,
    },
  ]);
  const foot = inFrame(rest[`foot${side}`], (x, y, z) => {
    let d = blendMin(heel(x, y, z), ankle(x, y, z), 0.03);
    d = blendMin(d, instep(x, y, z), 0.03);
    d = blendMin(d, toe(x, y, z), 0.03);
    // The leather comes straight up out of the welt, so the lowest part has the shape of the sole.
    const along = Math.max(-1, Math.min(1, (z - SOLE.middle) / SOLE.half));
    const k =
      (Math.abs((x - soleLean(sign, along)) / soleWidth(along)) ** SOLE.power +
        Math.abs((z - SOLE.middle) / SOLE.half) ** SOLE.power) **
      (1 / SOLE.power);
    const outside = (k - 1) * 0.052 + 0.0045 + 0.012;
    const above = y - (SOLE_TOP + 0.02) + 0.012;
    const rand =
      Math.hypot(Math.max(0, outside), Math.max(0, above)) +
      Math.min(0, Math.max(outside, above)) -
      0.012;
    d = blendMin(d, rand, 0.026);
    return blendMax(d, SOLE_TOP - 0.004 - y, 0.004);
  });
  const shaft = inFrame(rest[`shin${side}`], (x, y, z) => {
    const down = -y;
    const inside = Math.min(SIZE.shin, Math.max(CUFF.boot - 0.012, down));
    const roll = 0.004 * Math.exp(-(((inside - CUFF.boot) / 0.011) ** 2));
    const r = 0.0585 - 0.006 * smoothstep(CUFF.boot, SIZE.shin, inside) + roll;
    const d = Math.hypot(x, (z - 0.002) / 1.08) - r;
    const beyond = down - inside;
    return Math.hypot(Math.max(0, d + 0.008), beyond) - 0.008 + Math.min(0, d + 0.008);
  });
  const folded = inFrame(rest[`foot${side}`], breaks);
  return {
    foot,
    shaft,
    boot: (x, y, z) => {
      const d = blendMin(foot(x, y, z), shaft(x, y, z), 0.024);
      return Math.abs(d) > 0.02 ? d : d + folded(x, y, z);
    },
  };
}

/** Rubber with a heel: the arch does not touch the ground, and a groove runs around the side. */
function addSole(bin: SkinBin, rest: Frames, side: Side, sign: number, bend: WeightsAt): void {
  const loop = (grow: number, y: number, arch = 0): Vector3[] =>
    soleOutline(sign, grow, 30).map((q) => {
      const free = smoothstep(-0.022, -0.012, q.z) * smoothstep(0.066, 0.03, q.z);
      return q.setY(y + arch * free);
    });
  const put = (geometry: Parameters<SkinBin['add']>[1], paint: Color): void => {
    bin.add('hard', geometry.applyMatrix4(rest[`foot${side}`]), paint, bend);
  };
  put(
    loftLoops(
      [
        loop(-0.008, GROUND, 0.012),
        loop(0.0005, GROUND + 0.003, 0.012),
        loop(0.003, GROUND + 0.015, 0.004),
        loop(0.0032, GROUND + 0.018),
        loop(0.0008, GROUND + 0.0195),
        loop(0.0008, GROUND + 0.0215),
        loop(0.0034, GROUND + 0.023),
        loop(0.0034, SOLE_TOP - 0.003),
        loop(0.0018, SOLE_TOP),
        loop(-0.014, SOLE_TOP),
      ],
      { capStart: true, capEnd: true },
    ),
    shade(PALETTE.rubber, 1.5),
  );
  // The welt: a cord that holds the leather to the rubber.
  bin.add(
    'cloth',
    rope(loop(0.0008, SOLE_TOP + 0.0014), 0.003, 4, true).applyMatrix4(rest[`foot${side}`]),
    shade(PALETTE.webbing, 1.1),
    bend,
  );
}

export function addBoots(bin: SkinBin, rest: Frames, footing: string): void {
  for (const side of SIDES) {
    const sign = signOf(side);
    const frame = rest[`foot${side}`];
    const { boot, foot, shaft } = bootForms(rest, side);
    const toFoot = frame.clone().invert();
    const toShin = rest[`shin${side}`].clone().invert();
    const p = new Vector3();
    const leather = blend(PALETTE.webbing, PALETTE.shellDark, 0.35);
    const paint = (position: Vector3, normal: Vector3): Color => {
      p.copy(position).applyMatrix4(toFoot);
      // A rubber bumper around the toe, where boots meet stones.
      const bumper = smoothstep(0.11, 0.128, p.z - 0.4 * (p.y + 0.05));
      return shade(
        blend(leather, shade(PALETTE.rubber, 2.1), bumper * 0.85),
        1 - 0.45 * closeness(boot, position, normal, 0.014),
      );
    };
    const inToe = toeWeights(rest, side);
    const bend: WeightsAt = (point) => {
      const toe = inToe(point);
      return [
        [boneIndex(`foot${side}`), 1 - toe],
        [boneIndex(`toe${side}`), toe],
      ];
    };
    const weights: WeightsAt = (point) => {
      const [a, b] = [foot(point.x, point.y, point.z), shaft(point.x, point.y, point.z)];
      const share = smoothstep(-0.016, 0.016, a - b);
      const toe = inToe(point);
      return [
        [boneIndex(`foot${side}`), (1 - share) * (1 - toe)],
        [boneIndex(`toe${side}`), (1 - share) * toe],
        [boneIndex(`shin${side}`), share],
      ];
    };
    const low = new Vector3(Infinity, Infinity, Infinity);
    const high = low.clone().negate();
    for (const q of [
      at(0, GROUND, -0.06).applyMatrix4(frame),
      at(0, GROUND, 0.15).applyMatrix4(frame),
      at(0, -CUFF.boot, 0).applyMatrix4(rest[`shin${side}`]),
    ]) {
      low.min(q);
      high.max(q);
    }
    bin.add(
      'cloth',
      cast(boot, low.addScalar(-0.085), high.addScalar(0.085), {
        cell: 0.0088,
        triangles: 900,
        keep: (q) =>
          p.copy(q).applyMatrix4(toFoot).y > SOLE_TOP - 0.001 &&
          -p.copy(q).applyMatrix4(toShin).y > CUFF.boot - 0.002,
      }),
      paint,
      weights,
    );
    // A padded roll closes the shaft around the cloth.
    const roll = hoop(oval(0.058, 0.063), circle(0.0085, 6), 22);
    const top = rest[`shin${side}`]
      .clone()
      .multiply(new Matrix4().setPosition(0, -CUFF.boot + 0.0045, 0.002));
    bin.add('cloth', roll.applyMatrix4(top), shade(leather, 1.12), `shin${side}`);
    addSole(bin, rest, side, sign, bend);

    // The strap that holds the boot comes up out of the welt on one side and goes in on the other.
    const middle = at(0, -0.045, 0.042).applyMatrix4(frame);
    const over = Array.from({ length: 23 }, (_, i) => {
      const angle = sign * (-1.95 + (i / 22) * 3.9);
      const direction = at(Math.sin(angle), Math.cos(angle), 0.55 * Math.max(0, Math.cos(angle)));
      const ray = direction.transformDirection(frame);
      // Over the fillet of the ankle, but never up the shaft when the foot is bent.
      const near = leave(foot, middle, ray, 0.14);
      const beyond = leave(boot, middle, ray, 0.14);
      return near.addScaledVector(ray, Math.min(0.009, beyond.distanceTo(near)));
    });
    const path = resample(over, 0.0095).filter(
      (q) => p.copy(q).applyMatrix4(toFoot).y > SOLE_TOP - 0.006,
    );
    const strap = band(path, boot, { width: 0.024, thickness: 0.0035 });
    bin.add('cloth', strap.geometry, PALETTE.webbing, bend);
    // The buckle sits high on the outside, where a hand comes down to it.
    const place = Math.round(strap.middle.length * 0.64);
    const along = strap.middle[place + 1]!.clone().sub(strap.middle[place - 1]!);
    addBuckle(
      bin,
      strapFrame(strap.middle[place]!, along, strap.normals[place]!),
      0.024,
      `foot${side}`,
      PALETTE.shellDark,
    );
    bin.add(
      'cloth',
      strapTail(strap.middle.slice(place), strap.normals.slice(place), 0.024, 0.036),
      shade(PALETTE.webbing, 1.12),
      `foot${side}`,
    );
    if (footing === 'ice') addIceTeeth(bin, side, sign);
  }
}

/** On ice a steel frame with short teeth is strapped under the sole. */
function addIceTeeth(bin: SkinBin, side: Side, sign: number): void {
  const y = GROUND + 0.006;
  bin.addTo(
    `foot${side}`,
    'fittings',
    rope(
      soleOutline(sign, 0.0055).map((q) => q.setY(y)),
      0.0035,
      6,
      true,
    ),
    PALETTE.steel,
  );
  for (const [x, z] of [
    [-0.05, 0.11],
    [0.05, 0.11],
    [-0.05, 0.02],
    [0.05, 0.02],
    [-0.03, 0.18],
    [0.03, 0.18],
  ] as const)
    bin.addTo(
      `foot${side}`,
      'fittings',
      softBox([0.005, 0.022, 0.012], [x * 0.93, y - 0.006, z], 0.001),
      PALETTE.steel,
    );
}
