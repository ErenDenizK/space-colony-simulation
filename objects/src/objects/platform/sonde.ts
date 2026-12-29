import { CatmullRomCurve3, Vector3 } from 'three';
import { smoothTurned, stud } from '../../kit/hard-space';
import { PALETTE, shade } from '../../kit/palette';
import {
  loftLoops,
  type PartBin,
  place,
  rod,
  rope,
  roundedRectangle,
  softBox,
} from '../../kit/shapes';
import { deltaRing, type Spot } from '../../kit/soft-parts';
import { camBuckle, ribbon } from '../../kit/soft-strap';

const BOX = { width: 0.62, height: 0.42, depth: 0.46, radius: 0.1 };
const UP = new Vector3(0, 1, 0);

/**
 * Instruments hang far below on a thin line, in air that the platform has not disturbed. The case
 * is lashed into two straps, because whoever hauls it up wears gloves and has one hand free.
 */
export function addSonde(parts: PartBin, start: Vector3): void {
  const line = (u: number): Vector3 =>
    start.clone().add(new Vector3(-3.4 * (1.9 * u - 0.9 * u * u), -15 * u, 0));
  const knot = line(1);
  // Under its load the line ends upright.
  const path = Array.from({ length: 40 }, (_, i) => line(i / 39));
  parts.add('fittings', rope(path, 0.022, 6), PALETTE.fitting);

  const top = knot.y - 0.34;
  const middle = new Vector3(knot.x, top - BOX.height / 2, 0);
  const { width, height, depth, radius } = BOX;
  parts.add(
    'hard',
    softBox([width, height, depth], middle.toArray(), radius, [0, 0, 0], 3),
    PALETTE.shell,
  );
  // The lid closes on a dark seal.
  parts.add(
    'hard',
    loftLoops(
      (
        [
          [-0.004, -0.009],
          [0.004, -0.006],
          [0.004, 0.006],
          [-0.004, 0.009],
        ] as const
      ).map(([out, y]) =>
        roundedRectangle(width + out * 2, depth + out * 2, radius + out, 6).map(
          (p) => new Vector3(middle.x + p.x, top - 0.14 + y, -p.y),
        ),
      ),
    ),
    PALETTE.rubber,
  );
  const ring = deltaRing(parts, {
    foot: knot.clone().add(new Vector3(0, -0.02, 0)),
    pull: new Vector3(0, -1, 0),
    across: new Vector3(1, 0, 0),
    strapWidth: 0.3,
    heightMeters: 0.13,
    wireRadius: 0.013,
    detail: 0.7,
  });
  for (const side of [-1, 1]) addLashing(parts, middle, ring.center, side);

  // The cable is clamped above the eye, and comes in through a gland below a loop of slack, so that
  // the pull never reaches the plug.
  for (const dy of [0.1, 0.17]) {
    const at = line(1 - dy / 15);
    parts.add('fittings', softBox([0.085, 0.035, 0.062], at.toArray(), 0.009), PALETTE.steel);
    for (const dx of [-0.028, 0.028])
      parts.add(
        'fittings',
        stud(at.clone().add(new Vector3(dx, 0, 0.031)), new Vector3(0, 0, 1), 0.011, 0.014, 6),
        PALETTE.fitting,
      );
  }
  const plug = new Vector3(middle.x - width / 2, middle.y + 0.03, 0.05);
  const slack = new CatmullRomCurve3([
    line(1 - 0.21 / 15),
    line(1 - 0.12 / 15).add(new Vector3(-0.07, 0, 0.03)),
    knot.clone().add(new Vector3(-0.24, -0.02, 0.06)),
    knot.clone().add(new Vector3(-0.47, -0.3, 0.06)),
    plug.clone().add(new Vector3(-0.21, -0.08, 0)),
    plug.clone().add(new Vector3(-0.09, 0, 0)),
    plug,
  ]);
  parts.add('fittings', rope(slack.getPoints(44), 0.0125, 8), PALETTE.rubber);
  parts.add('fittings', stud(plug, new Vector3(-1, 0, 0), 0.042, 0.022, 20, true), PALETTE.fitting);
  parts.add(
    'fittings',
    stud(plug.clone().add(new Vector3(-0.02, 0, 0)), new Vector3(-1, 0, 0), 0.027, 0.055, 6, true),
    PALETTE.steel,
  );
  addCupWheel(parts, new Vector3(middle.x, top - height, 0));
}

/** One strap around the case, over its corners, up to the ring. */
function addLashing(parts: PartBin, middle: Vector3, ring: Vector3, side: number): void {
  const x = middle.x + side * 0.12;
  const [h, d] = [BOX.height / 2 + 0.002, BOX.depth / 2 + 0.002];
  const r = BOX.radius;
  const arc = (sz: number, sy: number, from: number): Spot[] =>
    Array.from({ length: 8 }, (_, i) => {
      const angle = from + (i / 7) * (Math.PI / 2);
      const normal = new Vector3(0, Math.sin(angle), Math.cos(angle));
      return {
        point: new Vector3(x, middle.y + sy * (h - r), sz * (d - r)).addScaledVector(normal, r),
        normal,
      };
    });
  const lean = new Vector3(0, 0.45, 0.9).normalize();
  const head = (sz: number): Spot => ({
    point: ring.clone().add(new Vector3(side * 0.1, 0.004, sz * 0.016)),
    normal: lean.clone().multiply(new Vector3(1, 1, sz)),
  });
  // From the ring down the front, below the case, and up at the back.
  const around = [...arc(1, 1, 0).reverse(), ...arc(1, -1, -Math.PI / 2).reverse()];
  const behind = [...arc(-1, -1, -Math.PI).reverse(), ...arc(-1, 1, Math.PI / 2).reverse()];
  const path = [head(1), ...around, ...behind, head(-1)];
  parts.add('canvas', ribbon(path, 0.062, 0.008), PALETTE.webbing);
  if (side < 0) return;
  camBuckle(
    parts,
    { point: new Vector3(x, middle.y - 0.03, d + 0.008), normal: new Vector3(0, 0, 1) },
    new Vector3(0, -1, 0),
    { width: 0.062 },
  );
}

/** Three cups that the wind turns: the one instrument that everybody can read from afar. */
function addCupWheel(parts: PartBin, at: Vector3): void {
  const hub = at.clone().add(new Vector3(0, -0.36, 0));
  parts.add('fittings', stud(at, new Vector3(0, -1, 0), 0.085, 0.03, 24, true), PALETTE.fitting);
  parts.add('fittings', rod(at, hub, 0.02, 12), PALETTE.steel);
  parts.add(
    'fittings',
    place(
      smoothTurned(
        [
          [0.022, 0.09],
          [0.05, 0.075],
          [0.058, 0.03],
          [0.056, -0.03],
          [0.035, -0.055],
          [0.001, -0.062],
        ],
        24,
      ),
      hub,
      [-Math.PI / 2, 0, 0],
    ),
    PALETTE.fitting,
  );
  const cup = [
    ...Array.from({ length: 6 }, (_, i): [number, number] => {
      const angle = (i / 5) * (Math.PI / 2);
      return [Math.max(0.001, 0.095 * Math.sin(angle)), -0.095 * Math.cos(angle)];
    }),
    [0.1, 0.004] as [number, number],
    [0.092, 0.006] as [number, number],
    ...Array.from({ length: 4 }, (_, i): [number, number] => {
      const angle = (1 - i / 3) * (Math.PI / 2);
      return [Math.max(0.001, 0.086 * Math.sin(angle)), -0.086 * Math.cos(angle)];
    }),
  ];
  for (let i = 0; i < 3; i += 1) {
    const angle = 0.5 + (i / 3) * Math.PI * 2;
    const out = new Vector3(Math.cos(angle), 0, Math.sin(angle));
    const end = hub.clone().addScaledVector(out, 0.33);
    parts.add(
      'fittings',
      rod(hub, hub.clone().addScaledVector(out, 0.24), 0.0105, 8),
      PALETTE.steel,
    );
    // The mouth of each cup looks along the circle, always the same way around.
    const along = out.clone().cross(UP);
    parts.add(
      'hard',
      place(smoothTurned(cup, 22), end.clone().addScaledVector(along, 0.02), [
        0,
        Math.atan2(along.x, along.z),
        0,
      ]),
      ({ x, z }) =>
        Math.hypot(x - end.x, z - end.z) < 0.05 ? shade(PALETTE.linen, 0.8) : PALETTE.linen,
    );
  }
}
