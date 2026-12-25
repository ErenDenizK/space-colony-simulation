import { lerp, smoothstep } from '../../objects/src/kit/shapes';
import {
  blendMax,
  blendMin,
  capsule,
  curve,
  ellipsoid,
  type Field,
} from '../../objects/src/objects/person/sculpt';

/**
 * Hair as one mass with a clear outline: a shell over the skull that ends at a hairline, and what
 * is gathered or hangs from it. Broad locks lie over each other like shingles. All of it is drawn
 * in the space of `head.ts`.
 */
export type HairStyle =
  'bun' | 'bob' | 'swept' | 'cropped' | 'curls' | 'braid' | 'tousled' | 'wreath' | 'knot' | 'cap';

/** Thickness and hairline by the angle around the head: 0 is ahead, and the crown is the pole. */
interface Cut {
  thick: (around: number, share: number, x: number, z: number) => number;
  /** Way from the crown to the hairline, in degrees. */
  edge: (around: number) => number;
  /** Where hair begins, for a head that is bald on top. */
  start?: (around: number) => number;
}

const MIDDLE = { y: 0.172, z: -0.008 };
const TILT = 0.42;

const hairline = (front: number, temple: number, sides: number, nape: number) => {
  const line = curve([
    [0, front],
    [0.35, front + 0.8],
    [0.62, front + 0.45 * (temple - front)],
    [0.88, temple],
    [1.2, sides],
    [1.62, sides - 4],
    [1.95, nape - 8],
    [Math.PI, nape],
  ]);
  return (around: number): number => line(Math.abs(around));
};

/** Rises slowly on one side and falls off on the other, as a lock does and a cap does not. */
const lock = (at: number): number => {
  const u = at - Math.floor(at);
  return u < 0.74
    ? Math.sin((u / 0.74) * Math.PI * 0.5)
    : Math.cos(((u - 0.74) / 0.26) * Math.PI * 0.5);
};

/** Hair grows thin toward its line, or it would look like a cap. */
const thinning = (share: number, from = 0.74, left = 0.32): number =>
  1 - (1 - left) * smoothstep(from, 1, share);

function shell(skull: Field, { thick, edge, start }: Cut, round = 0.009): Field {
  const [cos, sin] = [Math.cos(TILT), Math.sin(TILT)];
  return (x, y, z) => {
    const d = skull(x, y, z);
    if (d > 0.07) return d - 0.03;
    const [py, pz] = [y - MIDDLE.y, z - MIDDLE.z];
    const r = Math.hypot(x, py, pz) + 1e-6;
    const lift = Math.acos(Math.max(-1, Math.min(1, (py * cos - pz * sin) / r)));
    const around = Math.atan2(x, py * sin + pz * cos);
    const end = (edge(around) * Math.PI) / 180;
    const share = Math.min(1, lift / end);
    let field = blendMax(d - thick(around, share, x, z), (lift - end) * r, round);
    if (start) field = blendMax(field, ((start(around) * Math.PI) / 180 - lift) * r, round);
    return field;
  };
}

/** A gathered end: balls that shrink along a line, laid over each other left and right. */
function plait(points: readonly (readonly [number, number, number])[], thick: number): Field {
  const steps = 9;
  const line = points.map(([, , z], i) => [i / (points.length - 1), z] as const);
  const [x, y, z] = [
    curve(points.map((p, i) => [line[i]![0], p[0]] as const)),
    curve(points.map((p, i) => [line[i]![0], p[1]] as const)),
    curve(line),
  ];
  const balls = Array.from({ length: steps }, (_, i) => {
    const t = i / (steps - 1);
    const r = thick * lerp(1, 0.66, t) * (i === steps - 2 ? 0.62 : 1);
    const side = (i % 2 ? 1 : -1) * thick * 0.2;
    return ellipsoid([x(t) + side, y(t), z(t)], [r, r * 1.05, r * 0.86]);
  });
  return (px, py, pz) => balls.reduce((d, ball) => blendMin(d, ball(px, py, pz), 0.006), 1);
}

const join =
  (k: number, ...fields: Field[]): Field =>
  (x, y, z) =>
    fields.slice(1).reduce((d, field) => blendMin(d, field(x, y, z), k), fields[0]!(x, y, z));

/** Hair that hangs down to a level around face and neck, open in front. */
function curtain(low: number, wide: number, front: number, grooves: number): Field {
  const mass = ellipsoid([0, 0.152, -0.02], [wide, 0.116, 0.108]);
  const face = ellipsoid([0, 0.118, 0.105], [0.066, 0.125, front]);
  const neck = ellipsoid([0, 0.04, -0.01], [0.052, 0.062, 0.062]);
  return (x, y, z) => {
    const strands = 0.0035 * lock(Math.atan2(x, z + 0.02) * grooves + 0.3);
    // The tips turn in a little, so that the outline closes like a bell.
    let d = blendMax(mass(x, y, z) - strands, low + 1.6 * x * x - y, 0.022);
    d = blendMax(d, -face(x, y, z), 0.012);
    return blendMax(d, -neck(x, y, z), 0.01);
  };
}

export function hairOf(style: HairStyle, skull: Field): Field {
  switch (style) {
    case 'bun':
    case 'knot': {
      // Drawn back from a parting on one side.
      const line = hairline(80, 86, 98, 114);
      const drawn = shell(skull, {
        edge: (around) => line(around) - 5 * Math.exp(-(((around - 0.24) / 0.14) ** 2)),
        thick: (around, share) => {
          const from = around - 0.24;
          const valley = 1 - 0.7 * Math.exp(-((from / 0.07) ** 2)) * smoothstep(0.2, 0.55, share);
          const strands = lock(Math.abs(from) * 1.9 + 0.3 * share);
          return (
            thinning(share) *
            (0.007 + (0.005 + 0.009 * strands * smoothstep(0.1, 0.5, share)) * valley)
          );
        },
      });
      const high = style === 'bun';
      const [y, z, r] = high ? [0.262, -0.082, 0.045] : [0.165, -0.122, 0.041];
      const ball = ellipsoid([0, y, z], [r, r * 0.88, r * 0.9]);
      const coil: Field = (px, py, pz) =>
        ball(px, py, pz) - 0.0032 * lock((Math.atan2(px, py - y) / Math.PI) * 2.5 + 26 * (pz - z));
      return join(0.012, drawn, coil);
    }
    case 'bob': {
      const line = hairline(75, 92, 112, 122);
      const parting = 0.34;
      const top = shell(skull, {
        edge: (around) => line(around) - 4 * Math.exp(-(((around - parting) / 0.16) ** 2)),
        thick: (around, share) => {
          const from = around - parting;
          const valley = 1 - 0.6 * Math.exp(-((from / 0.07) ** 2)) * smoothstep(0.15, 0.5, share);
          return 0.0065 + (0.006 + 0.007 * lock(Math.abs(from) * 1.8 - 0.4 * share)) * valley;
        },
      });
      return join(0.014, top, curtain(0.062, 0.0945, 0.112, 4.4));
    }
    case 'braid': {
      const line = hairline(79, 87, 99, 116);
      const drawn = shell(skull, {
        edge: line,
        thick: (around, share) =>
          thinning(share) *
          (0.0085 +
            0.0095 * lock(Math.abs(around) * 1.8 + 0.35 * share) * smoothstep(0.1, 0.5, share)),
      });
      const tail = plait(
        [
          [0.03, 0.115, -0.1],
          [0.066, 0.07, -0.075],
          [0.09, 0.014, -0.012],
          [0.088, -0.05, 0.048],
          [0.076, -0.115, 0.07],
        ],
        0.0235,
      );
      return join(0.01, drawn, tail);
    }
    case 'curls': {
      const balls = Array.from({ length: 46 }, (_, i) => ({
        around: i * 2.39996,
        lift: Math.acos(1 - (1.66 * (i + 0.5)) / 46),
        high: 0.017 + 0.009 * (Math.sin(i * 12.9) * 0.5 + 0.5),
      }));
      const line = hairline(77, 88, 104, 122);
      return shell(
        skull,
        {
          edge: (around) => line(around) + 3.6 * Math.sin(around * 6.2 + 0.4),
          thick: (around, share) => {
            const lift = (share * line(around) * Math.PI) / 180;
            let best = 0;
            for (const ball of balls) {
              const cos =
                Math.cos(lift) * Math.cos(ball.lift) +
                Math.sin(lift) * Math.sin(ball.lift) * Math.cos(around - ball.around);
              const away = Math.acos(Math.min(1, cos)) / 0.31;
              if (away < 1) best = Math.max(best, ball.high * Math.sqrt(1 - away * away));
            }
            return (0.012 + best) * thinning(share, 0.8, 0.45);
          },
        },
        0.014,
      );
    }
    case 'tousled': {
      // A fringe that nobody has combed.
      const line = hairline(72, 86, 103, 121);
      return shell(
        skull,
        {
          edge: (around) => line(around) + 3.4 * Math.sin(around * 6.1 + 0.7),
          thick: (around, share) =>
            0.0095 +
            0.0115 * lock(around * 1.9 + 1.1 * share + 0.2) * smoothstep(0.05, 0.5, share) +
            0.006 * (1 - share),
        },
        0.011,
      );
    }
    case 'cropped': {
      const line = hairline(80, 81, 100, 117);
      return shell(
        skull,
        { edge: line, thick: (_around, share) => 0.0085 * thinning(share, 0.6, 0.15) },
        0.004,
      );
    }
    case 'wreath': {
      // Bald on top: what is left runs from temple to temple around the back.
      const line = hairline(60, 78, 101, 117);
      const start = curve([
        [0, 120],
        [0.85, 110],
        [1.12, 74],
        [1.7, 58],
        [Math.PI, 50],
      ]);
      return shell(skull, {
        edge: line,
        start: (around) => start(Math.abs(around)),
        thick: (around) => 0.0075 + 0.0035 * lock(Math.abs(around) * 2.7),
      });
    }
    case 'cap': {
      // Knitted, with a brim that is turned up.
      return shell(
        skull,
        {
          edge: hairline(76, 84, 98, 112),
          thick: (around, share) =>
            0.0115 +
            0.0012 * Math.cos(around * 22) +
            0.007 * smoothstep(0.66, 0.7, share) +
            0.01 * (1 - share),
        },
        0.008,
      );
    }
    case 'swept': {
      // Short at the sides, and full on top, where it is brushed over from a parting.
      const line = hairline(74, 80, 101, 117);
      return shell(
        skull,
        {
          edge: (around) => line(around) - 5 * Math.exp(-(((around - 0.62) / 0.16) ** 2)),
          thick: (around, share, x, z) => {
            const ahead = Math.abs(around);
            const top = Math.max(smoothstep(1.25, 0.8, ahead), smoothstep(0.62, 0.35, share));
            const parting =
              1 - 0.8 * Math.exp(-(((x - 0.043) / 0.007) ** 2)) * smoothstep(-0.06, 0, z);
            // Each lock runs across the head and lies over the one behind it.
            const locks = lock((z - 0.7 * x) / 0.044);
            const lifted = 0.009 * smoothstep(0.5, 0.9, share) * smoothstep(1, 0.4, ahead);
            const full = (0.01 + 0.0105 * locks + lifted) * parting;
            return lerp(0.0055 * thinning(share, 0.7, 0.3), 0.004 + full, top);
          },
        },
        0.007,
      );
    }
  }
}

/** A short beard that grows out of the jaw and leaves the mouth free. */
export function beardOf(skull: Field, long: number): Field {
  const top = curve([
    [0, 0.112],
    [0.024, 0.11],
    [0.04, 0.105],
    [0.058, 0.122],
    [0.075, 0.152],
  ]);
  const mouth = ellipsoid([0, 0.0965, 0.09], [0.0255, 0.0085, 0.03]);
  const throat = capsule([0, 0.03, -0.03], [0, 0.07, -0.005], 0.05);
  return (x, y, z) => {
    const chin = Math.exp(-((x / 0.032) ** 2)) * smoothstep(0.1, 0.07, y);
    const below = top(Math.abs(x)) - y;
    // Thin where it starts on the cheek, because a thick edge draws a dark line there.
    const thick = lerp(0.002, 0.0056, smoothstep(0, 0.02, below));
    let d = skull(x, y, z) - thick - (0.004 + 0.012 * long) * chin;
    d = blendMax(d, -below, 0.003);
    d = blendMax(d, -0.004 - z, 0.01);
    d = blendMax(d, -mouth(x, y, z), 0.004);
    return blendMax(d, -throat(x, y, z), 0.01);
  };
}
