import { type BufferGeometry, Color, Matrix4, Vector3 } from 'three';
import { blend, PALETTE, shade } from '../../objects/src/kit/palette';
import {
  gridSurface,
  lerp,
  orientOutward,
  place,
  rod,
  rope,
  softBox,
  turned,
} from '../../objects/src/kit/shapes';
import { cast } from '../../objects/src/objects/person/mesher';
import { blendMin, capsule, ellipsoid, type Field } from '../../objects/src/objects/person/sculpt';
import { folded } from './cloth';

/** What people hold. Each thing is drawn around the place where a hand holds it. */
export type Thing =
  'can' | 'mug' | 'book' | 'seedling' | 'radio' | 'driver' | 'dough' | 'glider' | 'rabbit';

type Paint = Color | ((position: Vector3, normal: Vector3, index: number) => Color);
type Part = readonly [BufferGeometry, Paint];

const at = (x: number, y: number, z: number): Vector3 => new Vector3(x, y, z);
const LINEN = shade(PALETTE.linen, 0.9);
const ENAMEL = blend(PALETTE.shell, PALETTE.leafDark, 0.25);

/** The hand holds the top of the handle; the spout points along +z. */
function can(): Part[] {
  const belly = turned(
    [
      [0.001, -0.205],
      [0.066, -0.205],
      [0.072, -0.198],
      [0.066, -0.1],
      [0.05, -0.078],
      [0.042, -0.076],
      [0.04, -0.082],
    ],
    [0, 0, 0],
    20,
  );
  const handle = rope(
    [
      at(0, -0.155, -0.066),
      at(0, -0.1, -0.098),
      at(0, -0.03, -0.075),
      at(0, 0.002, -0.02),
      at(0, 0.002, 0.03),
      at(0, -0.03, 0.05),
      at(0, -0.078, 0.047),
    ],
    0.0075,
    7,
  );
  const spout = rope(
    [at(0, -0.18, 0.05), at(0, -0.15, 0.115), at(0, -0.09, 0.185), at(0, -0.045, 0.25)],
    (t) => lerp(0.016, 0.0085, t),
    8,
  );
  const rose = place(
    turned(
      [
        [0.008, 0],
        [0.021, 0.018],
        [0.021, 0.024],
        [0.001, 0.027],
      ],
      [0, 0, 0],
      12,
    ),
    [0, -0.047, 0.246],
    [0.95, 0, 0],
  );
  return [
    [belly, ENAMEL],
    [spout, ENAMEL],
    [rose, shade(ENAMEL, 0.8)],
    [handle, PALETTE.accent],
  ];
}

/** The origin is the middle of the mug, and the hands lie around it. */
function mug(): Part[] {
  const wall = turned(
    [
      [0.001, -0.047],
      [0.033, -0.047],
      [0.0395, -0.038],
      [0.041, 0.046],
      [0.0365, 0.047],
      [0.0355, 0.03],
      [0.001, 0.03],
    ],
    [0, 0, 0],
    18,
  );
  return [
    [
      wall,
      (p) =>
        p.y > 0.028 && Math.hypot(p.x, p.z) < 0.0362 && p.y < 0.032
          ? shade(PALETTE.woodDark, 0.6)
          : p.y > 0.043
            ? PALETTE.ink
            : LINEN,
    ],
  ];
}

/** Open, with the spine along z and the pages up. The origin is the middle of the cover. */
function book(): Part[] {
  const [half, tall] = [0.125, 0.19];
  const parts: Part[] = [];
  const lean = 0.3;
  for (const side of [-1, 1]) {
    const cover = place(
      softBox([half + 0.008, 0.005, tall + 0.012], [side * (half / 2 + 0.002), 0, 0], 0.002),
      [0, 0, 0],
      [0, 0, side * lean],
    );
    parts.push([cover, shade(PALETTE.ink, 0.9)]);
    const arch = Array.from({ length: 9 }, (_, i) => {
      const u = i / 8;
      const rise = 0.016 * (1.15 * (1 - (1 - Math.min(1, u * 3)) ** 2) - 0.3 * u) + 0.004;
      return [side * half * u, rise] as const;
    });
    const rows = [-1, 1].map((end) => arch.map(([x, y]) => at(x, y, (end * tall) / 2)));
    const feet = [-1, 1].map((end) => arch.map(([x]) => at(x, 0.002, (end * tall) / 2)));
    const page = [
      gridSurface(rows, { flip: side > 0 }),
      gridSurface([feet[0]!, rows[0]!], { flip: side > 0 }),
      gridSurface([rows[1]!, feet[1]!], { flip: side > 0 }),
      gridSurface(
        [rows, feet].map((pair) => pair.map((row) => row[8]!)),
        { flip: side < 0 },
      ),
    ];
    page.forEach((geometry, i) =>
      parts.push([
        place(geometry, [0, 0, 0], [0, 0, side * lean]),
        (_p, _n, index) =>
          shade(LINEN, i > 0 ? 0.8 : index % 9 === 0 ? 0.6 : index % 9 === 1 ? 0.88 : 1),
      ]),
    );
  }
  return parts;
}

/** A pot of five leaves. The origin is the middle of the pot. */
function seedling(): Part[] {
  const pot = turned(
    [
      [0.001, -0.05],
      [0.036, -0.05],
      [0.047, 0.024],
      [0.053, 0.024],
      [0.053, 0.046],
      [0.045, 0.046],
      [0.043, 0.034],
      [0.001, 0.036],
    ],
    [0, 0, 0],
    18,
  );
  const parts: Part[] = [
    [pot, (p) => (p.y > 0.033 && Math.hypot(p.x, p.z) < 0.044 ? PALETTE.woodDark : PALETTE.clay)],
  ];
  for (let leaf = 0; leaf < 7; leaf += 1) {
    const angle = leaf * 2.4 + 0.5;
    const tall = 0.1 + 0.022 * leaf;
    const out = at(Math.cos(angle), 0, Math.sin(angle));
    const across = at(-Math.sin(angle), 0, Math.cos(angle));
    const reach = 0.1 - 0.009 * leaf;
    const curve = (u: number): Vector3 =>
      out
        .clone()
        .multiplyScalar(reach * u * u)
        .add(at(0, 0.035 + tall * Math.sin(Math.min(1, u * 1.1) * Math.PI * 0.52), 0));
    const rows = Array.from({ length: 8 }, (_, i) => {
      const v = i / 7;
      const wide = 0.062 * v ** 0.7 * (1 - v) + 0.0006;
      const middle = curve(0.35 + 0.65 * v);
      return [-1, 0, 1].map((lane) =>
        middle
          .clone()
          .addScaledVector(across, wide * lane)
          .add(at(0, wide * 0.4 * Math.abs(lane), 0)),
      );
    });
    const color = blend(PALETTE.leafDark, PALETTE.leaf, (leaf * 0.37) % 1);
    parts.push([rope([0, 0.2, 0.4].map(curve), 0.0028, 4), PALETTE.leafDark]);
    parts.push([gridSurface(rows), (_p, _n, i) => shade(color, i % 3 === 1 ? 1.25 : 1)]);
  }
  return parts;
}

/** A receiver on its back with the lid off. It stands on the table below the origin. */
function radio(): Part[] {
  const parts: Part[] = [
    [softBox([0.21, 0.06, 0.135], [0, 0.031, 0], 0.016, [0, 0, 0], 2), ENAMEL],
    [softBox([0.18, 0.004, 0.105], [0, 0.0615, 0], 0.002), PALETTE.fitting],
    [softBox([0.065, 0.016, 0.05], [-0.045, 0.069, -0.012], 0.004), shade(PALETTE.ballast, 1)],
    [softBox([0.05, 0.012, 0.03], [0.03, 0.068, 0.025], 0.003), PALETTE.accent],
    [
      rope(
        [
          at(-0.012, 0.066, -0.02),
          at(0.02, 0.086, -0.035),
          at(0.05, 0.08, -0.02),
          at(0.066, 0.065, 0),
        ],
        0.0028,
        5,
      ),
      PALETTE.wool,
    ],
  ];
  for (const [x, z] of [
    [0.045, -0.03],
    [0.066, -0.03],
  ] as const)
    parts.push([rod(at(x, 0.06, z), at(x, 0.08, z), 0.008, 10), PALETTE.steel]);
  // The lid lies beside it, with its screws.
  parts.push([
    softBox([0.2, 0.012, 0.125], [0.06, 0.007, 0.2], 0.005, [0, 0.25, 0]),
    shade(ENAMEL, 0.92),
  ]);
  return parts;
}

/** The hand holds the ochre handle; the blade points along +z. */
const driver = (): Part[] => [
  [
    rope(
      [at(0, 0, -0.052), at(0, 0, -0.02), at(0, 0, 0.02), at(0, 0, 0.05)],
      (t) => 0.0115 - 0.003 * Math.abs(2 * t - 1) ** 3,
      8,
    ),
    PALETTE.accent,
  ],
  [rod(at(0, 0, 0.05), at(0, 0, 0.13), 0.0035, 6), PALETTE.steel],
];

/** A board with dough that somebody is kneading. It stands on the table below the origin. */
function dough(): Part[] {
  const lump: Field = (x, y, z) => {
    const mass = ellipsoid([0, 0.045, 0], [0.115, 0.047, 0.08])(x, y, z);
    // Dented by the heels of both hands.
    const dents =
      0.02 *
      Math.exp(-(((Math.abs(x) - 0.052) / 0.034) ** 2) - ((z + 0.02) / 0.05) ** 2) *
      (y > 0.03 ? 1 : 0);
    return Math.max(mass + dents, 0.02 - y);
  };
  const flour = shade(PALETTE.linen, 0.95);
  return [
    [softBox([0.36, 0.02, 0.24], [0, 0.0105, 0], 0.007), blend(PALETTE.wood, PALETTE.linen, 0.12)],
    [
      cast(lump, at(-0.13, 0.01, -0.1), at(0.13, 0.11, 0.1), { cell: 0.009, triangles: 420 }),
      flour,
    ],
  ];
}

/** Folded from paper, like those that hang over the bed. Held by its keel; it flies along +z. */
function glider(): Part[] {
  const nose = at(0, 0.03, 0.17);
  const back = [
    at(-0.1, 0.05, -0.1),
    at(-0.012, 0.036, -0.12),
    at(0, -0.02, -0.11),
    at(0.012, 0.036, -0.12),
    at(0.1, 0.05, -0.1),
  ];
  return [
    [
      gridSurface(back.map((p) => [p, nose.clone()])),
      (_p, _n, i) => shade(LINEN, i > 3 && i < 6 ? 0.8 : 1),
    ],
  ];
}

/** A rabbit sewn from the ends of blankets, held around its middle. It looks along +z. */
function rabbit(): Part[] {
  const forms: Field[] = [
    ellipsoid([0, -0.03, 0], [0.05, 0.062, 0.043]),
    ellipsoid([0, 0.062, 0.008], [0.044, 0.04, 0.041]),
    ...[-1, 1].flatMap((s) => [
      capsule([s * 0.018, 0.09, 0], [s * 0.034, 0.168, -0.016], 0.0135, 0.0115),
      capsule([s * 0.036, 0.0, 0.012], [s * 0.066, -0.036, 0.03], 0.0155, 0.0135),
      capsule([s * 0.026, -0.076, 0.01], [s * 0.036, -0.12, 0.032], 0.019, 0.0165),
    ]),
  ];
  const field: Field = (x, y, z) => forms.reduce((d, form) => blendMin(d, form(x, y, z), 0.012), 1);
  const cloth = folded(field, 0.55, 0.009);
  const eyes: Part[] = [-1, 1].map((s) => [
    place(
      turned(
        [
          [0.0055, 0],
          [0.0045, 0.003],
          [0.001, 0.004],
        ],
        [0, 0, 0],
        7,
      ),
      [s * 0.017, 0.07, 0.0465],
      [Math.PI / 2, 0, 0],
    ),
    PALETTE.fitting,
  ]);
  return [
    [
      orientOutward(
        cast(field, at(-0.1, -0.16, -0.07), at(0.1, 0.2, 0.08), { cell: 0.0085, triangles: 900 }),
      ),
      (p, n) =>
        cloth(p, n).multiply(
          p.y > 0.135 ? blend(PALETTE.clay, PALETTE.ballast, 0.55) : shade(PALETTE.ballast, 1.1),
        ),
    ],
    ...eyes,
  ];
}

const THINGS: Record<Thing, () => Part[]> = {
  can,
  mug,
  book,
  seedling,
  radio,
  driver,
  dough,
  glider,
  rabbit,
};

export function addThing(
  put: (group: string, geometry: BufferGeometry, paint: Paint) => void,
  thing: Thing,
  frame: Matrix4,
): void {
  const back = frame.clone().invert();
  const [p, n] = [new Vector3(), new Vector3()];
  for (const [geometry, paint] of THINGS[thing]())
    put(
      'things',
      geometry.applyMatrix4(frame),
      paint instanceof Color
        ? paint
        : (position, normal, index) =>
            paint(
              p.copy(position).applyMatrix4(back),
              n.copy(normal).transformDirection(back),
              index,
            ),
    );
}
