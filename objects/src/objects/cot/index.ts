import { DoubleSide, Group, Vector3 } from 'three';
import { COT } from '../../body/life/acts.ts';
import type { ObjectDefinition } from '../../contract';
import { PALETTE, shade } from '../../kit/palette';
import { button, gridSurface, lerp, PartBin, rod, rope, softBox, webbing } from '../../kit/shapes';

const [WIDE, LONG, TOP] = [COT.wideMeters, COT.longMeters, COT.topMeters];
/** Height of the two poles, and thickness of the mattress that lies on the cloth between them. */
const RAIL = 0.35;
const PAD = 0.09;
/** Where the head end can be raised, measured from the end of the bed. */
export const HINGE_METERS = 0.74;
const RADIUS = 0.017;

const at = (x: number, y: number, z: number): Vector3 => new Vector3(x, y, z);

/** Bends the head end up: a place on the flat bed, and where it is once that end is raised. */
const raisedBy =
  (angle: number) =>
  (x: number, y: number, z: number): Vector3 => {
    const over = -LONG / 2 + HINGE_METERS - z;
    if (over <= 0 || angle === 0) return at(x, y, z);
    // Around the hinge the mattress bends softly.
    const soft = 0.16;
    const bent = angle * Math.min(1, over / soft);
    const run = over < soft ? over * (1 - (bent * bent) / 6) : over * Math.cos(angle) + soft * 0.02;
    const rise = over < soft ? (over * bent) / 2 : (over - soft / 2) * Math.sin(angle);
    const lift = y - RAIL;
    return at(x, RAIL + rise + lift * Math.cos(bent), z + over - run + lift * Math.sin(bent));
  };

type Bend = ReturnType<typeof raisedBy>;

/** The mattress: a long cushion with seams across, thinner at each of them. */
function mattress(bend: Bend): ReturnType<typeof gridSurface> {
  const [half, end] = [WIDE / 2 - 0.012, LONG / 2 - 0.012];
  const sides = 32;
  const steps = 49;
  const rows = Array.from({ length: steps + 1 }, (_, r) => {
    const z = lerp(-end, end, r / steps);
    const near = Math.min(1, (end - Math.abs(z)) / 0.035);
    const round = Math.sqrt(Math.max(0, 1 - (1 - near) ** 2));
    const seam = Math.exp(-(((((z + 9) / 0.245) % 1) - 0.5) ** 2) / 0.0035);
    return Array.from({ length: sides }, (_, i) => {
      const angle = (i / sides) * Math.PI * 2;
      const [c, s] = [Math.cos(angle), Math.sin(angle)];
      const [x, y] = [Math.sign(c) * Math.abs(c) ** 0.28, Math.sign(s) * Math.abs(s) ** 0.42];
      const thick = (PAD / 2) * (1 - 0.13 * seam) * lerp(0.35, 1, round);
      return bend(x * (half - 0.03 * (1 - round)), TOP - PAD / 2 + y * thick, z);
    });
  });
  return gridSurface(rows, { closed: true });
}

/** A pillow with four corners, and a hollow where a head has lain. */
function pillow(bend: Bend): ReturnType<typeof gridSurface> {
  const [wide, long, thick] = [0.31, 0.185, COT.pillowMeters];
  const rows = Array.from({ length: 13 }, (_, r) => {
    const v = (r / 12) * 2 - 1;
    return Array.from({ length: 36 }, (_, i) => {
      const angle = (i / 36) * Math.PI * 2;
      const u = Math.cos(angle);
      const swell = ((1 - Math.abs(u) ** 2.6) * (1 - Math.abs(v) ** 2.6)) ** 0.42;
      const upper = Math.sin(angle) >= 0;
      const hollow = 0.42 * Math.exp(-(u * u) / 0.16 - (v * v) / 0.6);
      const y = Math.sign(Math.sin(angle)) * swell * (upper ? 0.92 - hollow : 0.3);
      // Its corners are drawn out a little.
      const drawn = 1 - 0.07 * (1 - u * u) - 0.07 * (1 - v * v);
      return bend(
        u * wide * drawn,
        TOP + thick * (0.34 + y) - 0.004,
        -LONG / 2 + 0.215 + v * long * drawn,
      );
    });
  });
  return gridSurface(rows, { closed: true });
}

/** Two poles, the cloth between them, and an arch at the head that cloth is laced into. */
function addFrame(parts: PartBin, bend: Bend): void {
  const [x, end] = [WIDE / 2 - RADIUS, LONG / 2];
  for (const s of [-1, 1]) {
    const pole = Array.from({ length: 25 }, (_, i) =>
      bend(s * x, RAIL, lerp(-end + 0.01, end - 0.045, i / 24)),
    );
    parts.add('hard', rope(pole, RADIUS, 9), PALETTE.shell);
    parts.add(
      'hard',
      button(at(s * x, RAIL, end - 0.049), at(0, 0, 1), 0.019, 0.012, 12),
      PALETTE.rubber,
    );
    // A sleeve where the pole comes apart for the crate.
    parts.add(
      'hard',
      rod(at(s * x, RAIL, -0.16), at(s * x, RAIL, -0.02), 0.022, 12),
      PALETTE.shellDark,
    );
    parts.add(
      'hard',
      softBox([0.012, 0.016, 0.05], [s * (x + 0.024), RAIL, -0.09], 0.002),
      PALETTE.accent,
    );
  }
  const cloth = Array.from({ length: 21 }, (_, r) =>
    Array.from({ length: 13 }, (_, c) => {
      const u = (c / 12) * 2 - 1;
      // The cloth is wound around the poles and hangs a little between them.
      const sag = 0.02 * (1 - u * u);
      return bend(u * (x + 0.012), RAIL + 0.02 - sag, lerp(-end + 0.05, end - 0.05, r / 20));
    }),
  );
  parts.add('soft', gridSurface(cloth), PALETTE.canvasSoil);
  for (const s of [-1, 1]) {
    const sleeve = Array.from({ length: 21 }, (_, r) =>
      Array.from({ length: 6 }, (_, c) => {
        const angle = (c / 5) * Math.PI * 1.1;
        return bend(
          s * (x + 0.021 * Math.sin(angle)),
          RAIL + 0.021 * Math.cos(angle),
          lerp(-end + 0.05, end - 0.05, r / 20),
        );
      }),
    );
    parts.add('soft', gridSurface(sleeve), PALETTE.canvasSoil);
  }
  addHead(parts, bend, x, end);
}

/** Poles that stay where the legs are once the head end has been raised, and the props below it. */
function addBase(parts: PartBin, bend: Bend): void {
  const [x, hinge] = [WIDE / 2 - 0.05, HINGE_METERS - LONG / 2];
  for (const s of [-1, 1]) {
    parts.add(
      'hard',
      rod(at(s * x, RAIL - 0.02, hinge + 0.06), at(s * x, RAIL - 0.02, 0.1 - LONG / 2), 0.014, 9),
      PALETTE.shell,
    );
    const foot = at(s * x, RAIL - 0.01, 0.22 - LONG / 2);
    parts.add('hard', rod(foot, bend(s * x, RAIL, 0.36 - LONG / 2), 0.009, 8), PALETTE.steel);
    parts.add(
      'hard',
      softBox([0.034, 0.036, 0.05], [s * x, RAIL - 0.016, foot.z], 0.006),
      PALETTE.fitting,
    );
  }
}

/** The one line that rises: an arch behind the pillow, with a cloth to lean on. */
function addHead(parts: PartBin, bend: Bend, x: number, end: number): void {
  const [low, high] = [RAIL, RAIL + 0.36];
  const arch = Array.from({ length: 21 }, (_, i) => {
    const angle = Math.PI * (i / 20);
    const [c, s] = [Math.cos(angle), Math.sin(angle)];
    return bend(
      -Math.sign(c) * Math.abs(c) ** 0.45 * x,
      lerp(low, high, Math.abs(s) ** 0.45),
      -end + 0.01,
    );
  });
  parts.add('hard', rope(arch, RADIUS, 9), PALETTE.shell);
  const panel = Array.from({ length: 7 }, (_, r) =>
    Array.from({ length: 17 }, (_, c) => {
      const u = (c / 16) * 2 - 1;
      const v = r / 6;
      const pinch = 0.012 * Math.cos(u * Math.PI * 7) * (v > 0.9 ? 1 : 0);
      return bend(
        u * (x - 0.045 - 0.05 * v ** 5),
        lerp(low + 0.03, high - 0.045, v) + pinch,
        -end + 0.012 + 0.012 * Math.cos((u * Math.PI) / 2) * Math.sin(Math.PI * v),
      );
    }),
  );
  parts.add('soft', gridSurface(panel), PALETTE.canvas);
  // Cord from the cloth to the arch, one eye after the other.
  const lace = Array.from({ length: 23 }, (_, i) => {
    const u = -0.6 + (1.2 * i) / 22;
    return bend(
      u * x,
      i % 2 ? high - 0.058 : high + 0.004,
      -end + (i % 2 ? 0.018 : 0.013 * ((i % 4) - 1)),
    );
  });
  parts.add('soft', rope(lace, 0.0035, 5), PALETTE.rope);
}

/** Two pairs of legs that fold flat between the poles, each held open by a strut with a latch. */
function addLegs(parts: PartBin): void {
  const x = WIDE / 2 - 0.055;
  for (const [z, way] of [
    [-0.7, 1],
    [0.7, -1],
  ] as const) {
    for (const s of [-1, 1]) {
      parts.add(
        'hard',
        softBox([0.035, 0.07, 0.07], [s * (x + 0.012), RAIL - 0.022, z], 0.01),
        PALETTE.shellDark,
      );
      parts.add(
        'hard',
        rod(at(s * x, RAIL - 0.03, z), at(s * x, 0.03, z + way * 0.05), 0.014, 9),
        PALETTE.shell,
      );
      parts.add(
        'hard',
        button(at(s * x, -0.004, z + way * 0.05), at(0, 1, 0), 0.03, 0.04, 14),
        PALETTE.rubber,
      );
      parts.add(
        'hard',
        rod(at(s * x, 0.17, z + way * 0.03), at(s * x, RAIL - 0.01, z + way * 0.25), 0.008, 7),
        PALETTE.steel,
      );
      parts.add(
        'hard',
        softBox([0.02, 0.026, 0.05], [s * x, RAIL - 0.014, z + way * 0.25], 0.004),
        PALETTE.fitting,
      );
    }
    parts.add(
      'hard',
      rod(at(-x, 0.075, z + way * 0.043), at(x, 0.075, z + way * 0.043), 0.011, 8),
      PALETTE.shell,
    );
    parts.add(
      'hard',
      softBox([0.09, 0.03, 0.022], [0.12, 0.075, z + way * 0.043], 0.008),
      PALETTE.accent,
    );
  }
}

/** Straps that hold the mattress to the poles, so that it does not slide away from whoever turns over. */
function addStraps(parts: PartBin, bend: Bend): void {
  const [half, low] = [WIDE / 2 - 0.006, RAIL - 0.024];
  for (const z of [-0.36, 0.62]) {
    for (const s of [-1, 1]) {
      const path = [
        bend(s * (half - 0.05), TOP - 0.004, z),
        bend(s * (half - 0.018), TOP - 0.014, z),
        bend(s * (half + 0.002), TOP - 0.045, z),
        bend(s * (half + 0.004), RAIL, z),
        bend(s * (half - 0.012), low, z),
      ];
      const out = [
        at(0, 1, 0),
        at(s * 0.6, 0.8, 0),
        at(s, 0.1, 0),
        at(s, 0, 0),
        at(s * 0.5, -0.8, 0),
      ];
      parts.add(
        'soft',
        webbing(
          path,
          out.map((n) => n.normalize()),
          0.036,
          0.004,
        ),
        PALETTE.webbing,
      );
    }
    parts.add(
      'hard',
      softBox([0.008, 0.03, 0.05], [half + 0.007, TOP - 0.062, z], 0.003),
      PALETTE.fitting,
    );
  }
}

/** A light bed that came folded in a crate, for the clinic and for a corner of a home. */
export const definition = {
  id: 'cot',
  title: 'Folding bed',
  radiusMeters: 1.1,
  heightMeters: 0.75,
  parameters: {
    raised: { label: 'Slope of the head end', min: 0, max: 0.6, step: 0.05, initial: COT.raised },
  },
  shots: {
    close: { position: [1.7, 1.25, 1.5], target: [0, 0.35, -0.1], fovDegrees: 34 },
    head: { position: [1.0, 0.95, -0.2], target: [0, 0.45, -0.8], fovDegrees: 32 },
  },
  build: ({ surfaces }, values) => {
    const { raised = COT.raised } = values;
    const bend = raisedBy(raised);
    const parts = new PartBin();
    addFrame(parts, bend);
    addLegs(parts);
    if (raised > 0) addBase(parts, bend);
    parts.add('soft', mattress(bend), (p) => shade(PALETTE.linen, p.y < TOP - 0.05 ? 0.92 : 0.98));
    parts.add('soft', pillow(bend), shade(PALETTE.linen, 1.05));
    addStraps(parts, bend);
    const root = parts.mesh(
      'soft',
      surfaces.createSurface({ vertexColors: true, side: DoubleSide, roughness: 0.95 }),
    );
    const hard = parts.mesh(
      'hard',
      surfaces.createSurface({ vertexColors: true, roughness: 0.55, metalness: 0.15 }),
    );
    const group = new Group();
    group.add(root, hard);
    return { root: group };
  },
} satisfies ObjectDefinition;
