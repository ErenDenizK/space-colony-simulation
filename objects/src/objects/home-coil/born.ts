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
import { clearOfLeaf, intoLock } from '../../homes/doorway';
import { halvesAt } from './form';
import type { Entrance, Well } from './landed';
import { addBedding, addNook, carry } from './places';
import {
  crownOf,
  DEEP_METERS,
  grooveLines,
  REACH,
  type ShellPlan,
  SIDE_DOOR,
  type Volume,
} from './shell';
import { RAMP } from './site';
import { addBoot } from './things';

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

/** A ring of fired clay around a pane. Its pieces were laid one by one, so it shows their joints. */
function addClayRing(
  parts: PartBin,
  space: Space,
  size: { width: number; height: number; radius: number },
  options: { reach?: number; stand?: number; deep?: number; pieces?: number; group?: string } = {},
): void {
  const { reach = 0.17, stand = 0.1, deep = 0.12, pieces = 14, group = 'hard' } = options;
  const steps = 10;
  parts.add(
    group,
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
  group = 'glass',
): void {
  const rows = [1, 0.8, 0.55, 0.28, 0.02].map((share) =>
    roundedRectangle(
      size.width * share + 0.03,
      size.height * share + 0.03,
      size.radius * share + 0.015,
      7,
      3,
    ).map((p) => space(p.x, p.y, bulge * (1 - share ** 2))),
  );
  parts.add(group, gridSurface(rows, { closed: true }), PALETTE.linen);
}

/**
 * A leaf of bamboo staves, shaped like the push of the air: round at both ends. It opens inward and
 * laps behind its ring, so that the air in the house itself holds it shut.
 */
function addDoor(parts: PartBin, plan: ShellPlan): Entrance {
  const { door, isIce } = plan.form;
  const middle = door.floor + door.height / 2;
  const space = plan.doorSpace;
  const radius = door.width * 0.485;
  const size = { width: door.width, height: door.height, radius };
  const portY = Math.min(door.height * 0.27, 1.5 - middle + door.floor);
  const port = { width: 0.3, height: 0.3, radius: 0.15 };
  addBedding(parts, plan, space, size, REACH.born.door, plan.doorOpening);
  addClayRing(parts, space, size, { reach: REACH.born.door, stand: 0.09, pieces: 12 });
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
      parts.add('leaf', rod(space(x, from, -0.075), space(x, to, -0.075), pitch * 0.515, 8), tone);
      // Knots of the cane.
      for (let y = from + 0.18 + ((i * 0.37) % 0.3); y < to - 0.05; y += 0.42)
        parts.add(
          'leaf',
          rod(space(x, y - 0.007, -0.075), space(x, y + 0.007, -0.075), pitch * 0.555, 8),
          shade(tone, 0.82),
        );
    }
  }
  // Two bands of local metal hold the staves; pins go through to the inside.
  for (const y of [-door.height * 0.27, door.height * 0.06]) {
    const wide = door.width / 2 - 0.015;
    parts.add(
      'leaf',
      carry(softBox([wide * 2, 0.055, 0.018], [0, y, -0.022], 0.008), space),
      HERE.metal,
    );
    for (const x of [-0.8, -0.27, 0.27, 0.8])
      parts.add(
        'leaf',
        rod(space(x * wide, y, -0.02), space(x * wide, y, -0.004), 0.012, 8),
        shade(HERE.metal, 1.25),
      );
  }
  const portSpace = within(space, { position: [0, portY, -0.035] });
  addClayRing(parts, portSpace, port, {
    reach: 0.06,
    stand: 0.035,
    deep: 0.06,
    pieces: 0,
    group: 'leaf',
  });
  addPane(parts, within(portSpace, { position: [0, 0, -0.02] }), port, 0.02, 'leaf-glass');
  // A bow of bent cane to pull at, dark from hands.
  const side = door.width / 2 - 0.13;
  parts.add(
    'leaf',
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
  parts.add(
    'hard',
    carry(
      softBox(
        [halfSill * 2 - 0.02, DEEP_METERS + door.floor - 0.03, deep - 0.02],
        [0, (door.floor - 0.03 - DEEP_METERS) / 2 - middle, deep / 2 - 0.1],
        0.03,
      ),
      space,
    ),
    shade(HERE.clay, 0.84),
  );
  // The hall: a bench for boots, a lamp, and where the floor is high, the steps up to warm air.
  const hall = (x: number, y: number, z: number): Vector3 => space(x, y, -0.16 + z);
  // Deep enough for the leaf to swing in.
  const [wide, hallDeep] = [door.width + 0.52, door.width + 0.42];
  parts.add(
    'hall',
    profileRing(
      { width: wide, height: door.height + 0.1, radius: 0.35, cornerSteps: 5 },
      [
        [0, 0],
        [0, -hallDeep],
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
          return hall(
            0.12 + u * 0.3,
            portY + 0.05 - v * 0.8,
            0.13 - hallDeep + 0.045 * Math.sin(u * 19) * v,
          );
        }),
      ),
    ),
    HERE.indigo,
  );
  // Boots of everybody who lives here, in a row on the floor, and one pair kicked off.
  const floorY = -door.height / 2 - 0.05;
  for (const [i, size] of [1, 0.92, 0.62].entries())
    for (const side of [-1, 1])
      addBoot(
        parts,
        hall(wide / 2 - 0.42 + 0.02 * i, floorY, -0.42 - 0.24 * i + side * 0.055 * size),
        size,
        [HERE.indigo, HERE.madder, HERE.ochre][i]!,
      );
  // A lantern of cast glass under the arch, on a hook of bent cane.
  const [lampX, lampY] = [-door.width / 2 - 0.09, door.height / 2 - 0.3];
  const lampAt = space(lampX, lampY, 0.27);
  parts.add(
    'hard',
    rope(
      [
        space(lampX, lampY + 0.13, 0.02),
        space(lampX, lampY + 0.2, 0.12),
        space(lampX, lampY + 0.19, 0.23),
        space(lampX, lampY + 0.08, 0.27),
      ],
      0.013,
      6,
    ),
    PALETTE.woodDark,
  );
  addGlobe(parts, 'glow', lampAt, 0.075);
  return {
    lamp: lampAt.clone().add(new Vector3(0, -0.02, 0)),
    target: space(0, -middle, 0.9),
    hall: hall(-wide * 0.25, door.height * 0.32, -0.45),
    way: {
      at: space(0, door.floor - middle, 0),
      floorMeters: 0.34,
      outMeters: plan.form.weight === 2 ? RAMP.length : 0.9,
      // The leaf swings in, so one goes on until it has room to close.
      inMeters: intoLock(0.16 + hallDeep, clearOfLeaf(door.width)),
    },
    nooks: [],
    // Its pins stand in the ring, in the plane of the staves.
    leaf: { hinge: space(-door.width / 2 + 0.01, 0, -0.115), angle: 1.5 },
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
  const size = SIDE_DOOR;
  const space = plan.backSpace;
  addBedding(parts, plan, space, size, REACH.born.back, opening);
  addClayRing(parts, space, size, { reach: REACH.born.back, stand: 0.08, pieces: 9 });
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
function addWell(parts: PartBin, volume: Volume): Well {
  const { body } = volume;
  const { at } = crownOf(volume);
  const [long, deep] = halvesAt(body, body.top - 0.1);
  const [rx, rz] = [long * 0.68, deep * 0.68];
  const lens = [1, 0.8, 0.5, 0.02].map((part) =>
    Array.from({ length: 32 }, (_, k) => {
      const angle = (k / 32) * Math.PI * 2;
      return new Vector3(
        at.x + Math.cos(angle) * rx * part,
        body.top - 0.16 + 0.2 * (1 - part ** 2),
        at.z + Math.sin(angle) * rz * part,
      );
    }),
  );
  parts.add('glass', gridSurface(lens, { closed: true, flip: true }), PALETTE.linen);
  return { at: new Vector3(at.x, body.top - 0.24, at.z), radius: [rx * 0.94, rz * 0.94] };
}

/** A long vault does not close by itself. Fired tiles lie on its ridge, each lapped by the next. */
function addRidgeTiles(parts: PartBin, volume: Volume): void {
  const { body } = volume;
  const { at, radius } = crownOf(volume);
  const [from, to] = [at.x - radius[0] - 0.02, at.x + radius[0] + 0.02];
  const count = Math.round((to - from) / 0.46);
  const pitch = (to - from) / count;
  for (let i = 0; i < count; i += 1) {
    const rows = [0, 0.04, 1.06, 1.1].map((u, r) =>
      Array.from({ length: 13 }, (_, k) => {
        const angle = -0.32 + ((Math.PI + 0.64) * k) / 12;
        const wide = (r === 0 || r === 3 ? 0.3 : 0.34) + 0.025 * u;
        return new Vector3(
          from + (i + u) * pitch,
          body.top - 0.13 + Math.sin(angle) * wide * 0.5,
          at.z + Math.cos(angle) * wide * 1.15,
        );
      }),
    );
    parts.add(
      'hard',
      gridSurface(rows),
      blend(HERE.clay, HERE.plaster, 0.45 + 0.15 * ((i * 5) % 3)),
    );
  }
}

/** Posts and a rail of thick cane beside the ramp: on a heavy world a hand always wants a hold. */
function addRails(parts: PartBin, plan: ShellPlan): void {
  const { door } = plan.form;
  const middle = door.floor + door.height / 2;
  const count = 4;
  for (const side of [-1, 1]) {
    const tops: Vector3[] = [];
    for (let i = 0; i <= count; i += 1) {
      const u = i / count;
      const out = 0.62 + (RAMP.length - 0.95) * u;
      const wide = side * (RAMP.halfWidth + 0.13 + 0.12 * u * u);
      const low = door.floor * (1 - u) - middle;
      const top = plan.doorSpace(wide, low + 0.98, out);
      tops.push(top);
      parts.add('hard', rod(plan.doorSpace(wide, low, out), top, 0.055, 10), HERE.bamboo);
      parts.add(
        'hard',
        rope(
          Array.from({ length: 10 }, (_, k) => {
            const angle = (k / 9) * Math.PI * 4;
            return new Vector3(
              top.x + Math.cos(angle) * 0.06,
              top.y - 0.09 + (k / 9) * 0.05,
              top.z + Math.sin(angle) * 0.06,
            );
          }),
          0.009,
          4,
        ),
        HERE.rope,
      );
    }
    const [first, last] = [tops[0]!, tops[count]!];
    const beyond = last.clone().sub(first).normalize();
    const rail = [
      first.clone().addScaledVector(beyond, -0.18),
      ...tops,
      last.clone().addScaledVector(beyond, 0.2),
    ];
    parts.add('hard', rope(rail, 0.055, 9), HERE.bamboo);
  }
}

/** Everything that is not coils. Not one part of a ship is left. */
export function addBornParts(parts: PartBin, plan: ShellPlan): Entrance & { wells: Well[] } {
  const { form } = plan;
  const { window } = form;
  const space: Space = (x, y, z) => new Vector3(window.x + x, window.y + y, plan.glassZ + z);
  const ring = within(space, { position: [0, 0, 0.03] });
  addBedding(parts, plan, ring, window, REACH.born.window);
  addClayRing(parts, ring, window, { pieces: 18, reach: REACH.born.window });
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
  plan.ports.forEach(({ width, height, opening, space: at }, index) => {
    const size = { width, height, radius: height / 2 };
    addBedding(parts, plan, at, size, REACH.born.port, opening);
    addClayRing(parts, at, size, { reach: REACH.born.port, stand: 0.07, pieces: 7 });
    addPane(parts, at, size, 0.03);
    entrance.nooks.push(
      addNook(
        parts,
        `nook${index}`,
        within(at, { position: [0, 0, -0.1] }),
        { width: width + 0.4, height: 0.76, depth: 0.34 },
        { wall: HERE.plaster, cloth: HERE.indigo, floor: HERE.clay, thing: HERE.madder },
        (['leaves', 'vessels'] as const)[(index + form.plan) % 2]!,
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
  // The long house breathes through its chimneys; its own roof is closed.
  const open = plan.volumes.filter(({ body }) => body.ridge === 0);
  for (const volume of plan.volumes) if (volume.body.ridge > 0) addRidgeTiles(parts, volume);
  return { ...entrance, wells: open.map((volume) => addWell(parts, volume)) };
}
