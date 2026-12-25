import { Color, Vector3 } from 'three';
import { type Space, within } from '../../kit/hard-space';
import { blend, PALETTE, shade } from '../../kit/palette';
import {
  gridSurface,
  type PartBin,
  profileRing,
  rod,
  rope,
  roundedRectangle,
  softBox,
  turned,
} from '../../kit/shapes';
import { middleAt, shareAt } from './form';
import type { Entrance } from './landed';
import { addNook, carry, closingWall, doorReveal, openingSpace, windowField } from './places';
import { grooveLines, type ShellPlan } from './shell';

/** Few materials, and all of them grow, are fired, or are poured here. */
export const HERE = {
  plaster: blend(PALETTE.lining, PALETTE.canvasSoil, 0.25),
  /** On ice there is no soil to plaster with: mats of reed keep the warm rooms from the wall. */
  mat: blend(PALETTE.lining, PALETTE.accent, 0.22),
  clay: blend(blend(PALETTE.clay, PALETTE.canvasSoil, 0.62), PALETTE.lining, 0.16),
  bamboo: new Color(0xc9b283),
  bambooDark: new Color(0xa1885a),
  metal: new Color(0x6d6a63),
  rope: blend(PALETTE.rope, PALETTE.webbing, 0.35),
  indigo: blend(PALETTE.ink, PALETTE.linen, 0.12),
  madder: blend(PALETTE.wool, PALETTE.woodDark, 0.25),
  ochre: PALETTE.accent,
} as const;

/** Clear ice takes the color of the wall. */
const CLEAR = new Color(1, 1, 1);

/** A ring of fired clay around a pane. Its pieces were laid one by one, so it shows their joints. */
function addClayRing(
  parts: PartBin,
  space: Space,
  size: { width: number; height: number; radius: number },
  options: { reach?: number; stand?: number; deep?: number; pieces?: number } = {},
): void {
  const { reach = 0.17, stand = 0.1, deep = 0.12, pieces = 14 } = options;
  const steps = 10;
  parts.add(
    'hard',
    profileRing(
      { ...size, cornerSteps: steps },
      [
        [0, -deep],
        [0, stand * 0.45],
        [reach * 0.12, stand * 0.82],
        [reach * 0.35, stand],
        [reach * 0.72, stand * 0.92],
        [reach * 0.95, stand * 0.6],
        [reach, 0],
        [reach, -0.03],
      ],
      space,
      { orient: false },
    ),
    HERE.clay,
  );
  // Joints of lime between the pieces.
  const inner = roundedRectangle(size.width, size.height, size.radius, steps, 4);
  const way = [0];
  inner.forEach((p, k) => way.push(way[k]! + p.distanceTo(inner[(k + 1) % inner.length]!)));
  const outer = roundedRectangle(
    size.width + reach * 2,
    size.height + reach * 2,
    size.radius + reach,
    steps,
    4,
  );
  for (let i = 0; i < pieces; i += 1) {
    const along = ((i + 0.35) / pieces) * way.at(-1)!;
    const k = way.findIndex((far) => far >= along) % inner.length;
    const [a, b] = [inner[k]!, outer[k]!];
    const path = [
      [0.02, 0.5],
      [0.14, 0.86],
      [0.35, 1.03],
      [0.72, 0.95],
      [0.95, 0.63],
      [1.0, 0.05],
    ].map(([u, h]) => space(a.x + (b.x - a.x) * u!, a.y + (b.y - a.y) * u!, stand * h! + 0.001));
    parts.add('hard', rope(path, 0.0045, 4), shade(HERE.plaster, 0.85));
  }
}

/** Cast glass is thick and a little domed: the air of the room leans on it from inside. */
function addPane(
  parts: PartBin,
  space: Space,
  size: { width: number; height: number; radius: number },
  bulge = 0.05,
): void {
  const rows = [1, 0.8, 0.55, 0.28, 0.02].map((share) =>
    roundedRectangle(size.width * share, size.height * share, size.radius * share, 7, 3).map((p) =>
      space(p.x, p.y, bulge * (1 - share ** 2)),
    ),
  );
  parts.add('glass', gridSurface(rows, { closed: true }), PALETTE.linen);
}

/** A leaf of bamboo staves, shaped like the push of the air: round at both ends. */
function addDoor(parts: PartBin, plan: ShellPlan): Entrance {
  const { door, isIce } = plan.form;
  const middle = door.floor + door.height / 2;
  const space = openingSpace(plan, plan.doorOpening, middle, plan.form.recess * 0.92);
  const radius = door.width * 0.485;
  const size = { width: door.width, height: door.height, radius };
  const portY = Math.min(door.height * 0.27, 1.5 - middle + door.floor);
  const port = { width: 0.3, height: 0.3, radius: 0.15 };
  parts.add(
    isIce ? 'ice' : 'hard',
    closingWall(plan, plan.doorOpening, middle, within(space, { position: [0, 0, -0.02] }), {
      y: 0,
      ...size,
    }),
    isIce ? CLEAR : HERE.plaster,
  );
  parts.add(
    isIce ? 'ice' : 'hard',
    doorReveal(plan, plan.doorOpening, middle, space),
    isIce ? CLEAR : HERE.plaster,
  );
  addClayRing(parts, space, size, { reach: 0.15, stand: 0.09, pieces: 12 });
  const staves = Math.round(door.width / 0.087);
  const pitch = door.width / staves;
  for (let i = 0; i < staves; i += 1) {
    const x = (i + 0.5) * pitch - door.width / 2;
    const end = Math.max(0, Math.abs(x) - (door.width / 2 - radius));
    const high = door.height / 2 - radius + Math.sqrt(Math.max(0, radius ** 2 - end ** 2)) + 0.035;
    const hole = Math.abs(x) < 0.2 ? Math.sqrt(0.2 ** 2 - x ** 2) : 0;
    const spans: [number, number][] =
      hole > 0
        ? [
            [-high, portY - hole],
            [portY + hole, high],
          ]
        : [[-high, high]];
    const tone = blend(HERE.bamboo, HERE.bambooDark, 0.3 + 0.3 * Math.sin(i * 2.7));
    for (const [from, to] of spans) {
      parts.add('hard', rod(space(x, from, -0.075), space(x, to, -0.075), pitch * 0.515, 8), tone);
      // Knots of the cane.
      for (let y = from + 0.18 + ((i * 0.37) % 0.3); y < to - 0.05; y += 0.42)
        parts.add(
          'hard',
          rod(space(x, y - 0.007, -0.075), space(x, y + 0.007, -0.075), pitch * 0.555, 8),
          shade(tone, 0.82),
        );
    }
  }
  // Two bands of local metal hold the staves; pins go through to the inside.
  for (const y of [-door.height * 0.27, door.height * 0.06]) {
    const wide = door.width / 2 - 0.015;
    parts.add(
      'fittings',
      carry(softBox([wide * 2, 0.055, 0.018], [0, y, -0.022], 0.008), space),
      HERE.metal,
    );
    for (const x of [-0.8, -0.27, 0.27, 0.8])
      parts.add(
        'fittings',
        rod(space(x * wide, y, -0.02), space(x * wide, y, -0.004), 0.012, 8),
        shade(HERE.metal, 1.25),
      );
  }
  const portSpace = within(space, { position: [0, portY, -0.035] });
  addClayRing(parts, portSpace, port, { reach: 0.06, stand: 0.035, deep: 0.06, pieces: 0 });
  addPane(parts, within(portSpace, { position: [0, 0, -0.02] }), port, 0.02);
  // A bow of bent cane to pull at, dark from hands.
  const side = door.width / 2 - 0.13;
  parts.add(
    'hard',
    rope(
      Array.from({ length: 13 }, (_, i) => {
        const u = i / 12;
        return space(side, -0.3 + 0.44 * u, -0.03 + 0.085 * Math.sin(u * Math.PI) ** 0.6);
      }),
      0.017,
      7,
    ),
    PALETTE.woodDark,
  );
  // The sill is one slab. Forty years of feet have worn its middle down.
  const [halfSill, deep] = [door.width / 2 + 0.2, 0.42];
  const sill = Array.from({ length: 7 }, (_, r) =>
    Array.from({ length: 17 }, (_, c) => {
      const [u, v] = [(c / 16) * 2 - 1, r / 6];
      const edge = Math.max(Math.abs(u) ** 14, Math.abs(v * 2 - 1) ** 10);
      const worn = 0.05 * Math.exp(-((u / 0.42) ** 2)) * (0.45 + 0.55 * v);
      return space(u * halfSill, door.floor + 0.05 - worn - 0.05 * edge - middle, -0.1 + v * deep);
    }),
  );
  parts.add('hard', gridSurface(sill, { flip: true }), shade(HERE.clay, 0.92));
  // The hall: a bench for boots, a lamp, and where the floor is high, the steps up to warm air.
  const hall = (x: number, y: number, z: number): Vector3 => space(x, y, -0.16 + z);
  const wide = Math.max(1.3, door.width + 0.3);
  parts.add(
    'hall',
    profileRing(
      { width: wide, height: door.height + 0.1, radius: 0.35, cornerSteps: 5 },
      [
        [0, 0],
        [0, -1.15],
      ],
      hall,
      { capEnd: true, orient: false },
    ),
    isIce ? HERE.mat : HERE.plaster,
  );
  parts.add(
    'hall',
    gridSurface(
      Array.from({ length: 4 }, (_, r) =>
        Array.from({ length: 13 }, (_, c) => {
          const [v, u] = [r / 3, c / 12];
          return hall(0.12 + u * 0.3, portY + 0.05 - v * 0.8, -1.02 + 0.045 * Math.sin(u * 19) * v);
        }),
      ),
    ),
    HERE.indigo,
  );
  // A lantern of cast glass under the arch, on a hook of bent cane.
  const top = plan.doorOpening.spring + plan.doorOpening.rise - middle;
  const lampAt = space(-door.width / 2 - 0.02, Math.min(top - 0.3, door.height / 2 + 0.02), 0.3);
  parts.add(
    'hard',
    rope(
      [
        space(-door.width / 2 - 0.12, door.height / 2 - 0.02 + 0.1, -0.02),
        space(-door.width / 2 - 0.1, door.height / 2 + 0.2, 0.1),
        space(-door.width / 2 - 0.05, door.height / 2 + 0.24, 0.22),
        lampAt.clone().add(new Vector3(0, 0.12, 0)),
      ],
      0.012,
      6,
    ),
    PALETTE.woodDark,
  );
  addGlobe(parts, 'glow', lampAt, 0.075);
  return {
    lamp: lampAt.clone().add(new Vector3(0, -0.02, 0)),
    target: space(0, -middle, 0.9),
    hall: hall(-wide * 0.25, door.height * 0.32, -0.45),
    step: space(0, -middle, 0.9),
    nooks: [],
  };
}

/** A lamp of cast glass: a drop with a thick foot. */
export function addGlobe(parts: PartBin, group: string, at: Vector3, radius: number): void {
  parts.add(
    group,
    turned(
      Array.from({ length: 9 }, (_, i) => {
        const angle = -Math.PI / 2 + ((i + 0.4) / 9) * Math.PI;
        return [Math.cos(angle) * radius, Math.sin(angle) * radius * 1.15] as const;
      }),
      at.toArray(),
      16,
    ),
    PALETTE.linen,
  );
}

/** The low door that the neighbors use, and most of all their children. */
function addSideDoor(parts: PartBin, plan: ShellPlan): void {
  const opening = plan.backOpening;
  const size = { width: 0.82, height: 1.36, radius: 0.4 };
  const middle = 0.14 + size.height / 2;
  const space = openingSpace(plan, opening, middle, plan.form.recess * 0.62);
  parts.add(
    'hard',
    closingWall(plan, opening, middle, within(space, { position: [0, 0, -0.02] }), {
      y: 0,
      ...size,
    }),
    plan.form.isIce ? HERE.mat : HERE.plaster,
  );
  parts.add(
    'hard',
    doorReveal(plan, opening, middle, space),
    plan.form.isIce ? HERE.mat : HERE.plaster,
  );
  addClayRing(parts, space, size, { reach: 0.12, stand: 0.08, pieces: 9 });
  parts.add(
    'hard',
    profileRing(
      { ...size, cornerSteps: 9 },
      [
        [0, -0.09],
        [-0.03, -0.05],
        [-0.12, -0.035],
      ],
      space,
      { capEnd: true, orient: false },
    ),
    HERE.indigo,
  );
  for (const y of [-0.3, 0.3])
    parts.add(
      'fittings',
      carry(softBox([0.72, 0.045, 0.016], [0, y, -0.028], 0.007), space),
      HERE.metal,
    );
  parts.add(
    'hard',
    rope(
      [
        space(0.22, -0.1, -0.03),
        space(0.22, -0.02, 0.05),
        space(0.22, 0.08, 0.05),
        space(0.22, 0.16, -0.03),
      ],
      0.014,
      6,
    ),
    PALETTE.woodDark,
  );
}

/** The end of the line is the rim of the light well. Daylight falls through it into the room. */
function addWell(parts: PartBin, plan: ShellPlan): Vector3 {
  const { form } = plan;
  const { crest, isDome } = form;
  const middleY = crest[1] + 0.12;
  if (!isDome) {
    // Under a load of soil the well is short and wide, and its own coils carry the ring of glass.
    const at: [number, number, number] = [-0.9, 0, -0.5];
    for (let i = 0; i < 5; i += 1) {
      const radius = 0.98 - i * 0.045;
      parts.add(
        'hard',
        rope(
          Array.from({ length: 40 }, (_, k) => {
            const angle = (k / 40) * Math.PI * 2;
            return new Vector3(
              at[0] + Math.cos(angle) * radius,
              middleY - 0.12 + i * 0.13 + (0.13 * k) / 40,
              at[2] + Math.sin(angle) * radius,
            );
          }),
          0.082,
          8,
          true,
        ),
        shade(blend(HERE.clay, HERE.plaster, 0.45), 1 - 0.05 * (i % 2)),
      );
    }
    const lens = [1, 0.75, 0.45, 0.02].map((share) =>
      Array.from({ length: 28 }, (_, k) => {
        const angle = (k / 28) * Math.PI * 2;
        return new Vector3(
          at[0] + Math.cos(angle) * 0.74 * share,
          middleY + 0.46 + 0.16 * (1 - share ** 2),
          at[2] + Math.sin(angle) * 0.74 * share,
        );
      }),
    );
    parts.add('glass', gridSurface(lens, { closed: true, flip: true }), PALETTE.linen);
    return new Vector3(at[0], middleY + 0.42, at[2]);
  }
  const share = shareAt(form, crest[1] - 0.1);
  const [cx, cz] = middleAt(form, crest[1] - 0.1);
  const [rx, rz] = [
    form.halfLength * share - form.thickness[1] * 0.8,
    form.halfDepth * share - form.thickness[1] * 0.8,
  ];
  const lens = [1, 0.8, 0.5, 0.02].map((part) =>
    Array.from({ length: 32 }, (_, k) => {
      const angle = (k / 32) * Math.PI * 2;
      return new Vector3(
        cx + Math.cos(angle) * rx * part,
        crest[1] - 0.2 + 0.2 * (1 - part ** 2),
        cz + Math.sin(angle) * rz * part,
      );
    }),
  );
  parts.add('glass', gridSurface(lens, { closed: true, flip: true }), PALETTE.linen);
  return new Vector3(cx, crest[1] - 0.26, cz);
}

/** Posts and a rail of thick cane on the low wall: on a heavy world a hand always wants a hold. */
function addRails(parts: PartBin, plan: ShellPlan): void {
  const { arm, armWall, form } = plan;
  if (form.weight !== 2) return;
  const count = 6;
  const tops: Vector3[] = [];
  for (let i = 0; i <= count; i += 1) {
    const s = arm.lengthMeters * (0.16 + 0.62 * (i / count));
    const at = arm.at(s);
    const inward = armWall.thickness(s, 0.4) / 2 - armWall.offset(s, 0.4);
    const [x, z] = [at.x - at.nx * inward, at.z - at.nz * inward];
    const low = armWall.crest(s) - 0.08;
    const top = new Vector3(x, 0.98, z);
    tops.push(top);
    parts.add('hard', rod(new Vector3(x, low, z), top, 0.05, 10), HERE.bamboo);
    parts.add(
      'hard',
      rope(
        Array.from({ length: 10 }, (_, k) => {
          const angle = (k / 9) * Math.PI * 4;
          return new Vector3(
            x + Math.cos(angle) * 0.055,
            0.9 + (k / 9) * 0.05,
            z + Math.sin(angle) * 0.055,
          );
        }),
        0.009,
        4,
      ),
      HERE.rope,
    );
  }
  const rail: Vector3[] = [];
  for (let i = 0; i + 1 < tops.length; i += 1)
    for (let k = 0; k < 4; k += 1) rail.push(tops[i]!.clone().lerp(tops[i + 1]!, k / 4));
  rail.push(tops[count]!);
  parts.add('hard', rope(rail, 0.05, 9), HERE.bamboo);
}

/** Everything that is not coils. Not one part of a ship is left. */
export function addBornParts(parts: PartBin, plan: ShellPlan): Entrance & { well: Vector3 } {
  const { form } = plan;
  const { window } = form;
  const space: Space = (x, y, z) => new Vector3(window.x + x, window.y + y, plan.glassZ + z);
  parts.add(
    form.isIce ? 'ice' : 'hard',
    windowField(plan, { z: plan.glassZ + 0.03, pads: 0 }),
    form.isIce ? CLEAR : HERE.plaster,
  );
  addClayRing(parts, within(space, { position: [0, 0, 0.03] }), window, { pieces: 18 });
  addPane(parts, space, window);
  // The reveal runs back to the room and opens on the way, to let more light in.
  parts.add(
    'room',
    profileRing(
      { width: window.width, height: window.height, radius: window.radius, cornerSteps: 10 },
      [
        [0, -0.085],
        [0.012, -0.1],
        [0.05, -0.32],
      ],
      space,
      { orient: false },
    ),
    form.isIce ? HERE.mat : blend(HERE.plaster, PALETTE.linen, 0.35),
  );
  const entrance = addDoor(parts, plan);
  addSideDoor(parts, plan);
  const y = form.floor + 1.36;
  plan.ports.forEach(({ opening, width }, index) => {
    const at = openingSpace(plan, opening, y, form.recess * 0.75);
    const height = Math.min(width, 0.5);
    const size = { width, height, radius: height / 2 };
    parts.add(
      'hard',
      closingWall(plan, opening, y, within(at, { position: [0, 0, -0.02] }), { y: 0, ...size }),
      form.isIce ? HERE.mat : HERE.plaster,
    );
    addClayRing(parts, at, size, { reach: 0.1, stand: 0.07, pieces: 7 });
    addPane(parts, at, size, 0.03);
    entrance.nooks.push(
      addNook(
        parts,
        `nook${index}`,
        within(at, { position: [0, 0, -0.1] }),
        { width: width + 0.4, height: 0.9, depth: 0.3 },
        { wall: HERE.plaster, cloth: HERE.indigo, floor: HERE.clay },
      ),
    );
  });
  for (const line of grooveLines(plan))
    parts.add(
      'hard',
      rope(
        line.map((p) => new Vector3(...p)),
        0.024,
        5,
      ),
      HERE.rope,
    );
  if (form.weight === 2) addRails(parts, plan);
  return { ...entrance, well: addWell(parts, plan) };
}
