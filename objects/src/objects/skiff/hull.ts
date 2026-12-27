/**
 * The boat itself. There are no trees here, and steel only comes out of a ship. So the skin is five
 * strakes on each side, pressed from weed, that lap over each other and are sewn together with cord.
 * Ribs of cast magnesium hold them apart, and split bamboo is bent around the edge.
 */
import { type BufferGeometry, Color, Shape, ShapeGeometry, Vector3 } from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { blend, PALETTE, shade } from '../../kit/palette';
import { castBeam, SEA, type SeaPlace, seaworn, tube } from '../../kit/sea';
import {
  gridSurface,
  lerp,
  loftLoops,
  type PartBin,
  smoothstep,
  sweepInPlane,
} from '../../kit/shapes';
import {
  besideSkin,
  BOARD,
  edgeAt,
  KEEL,
  LAPS,
  roomAt,
  skinAt,
  SOLE,
  THWART,
  transomAt,
} from './form';

export const v3 = (x: number, y: number, z: number): Vector3 => new Vector3(x, y, z);
export const SIDES = [1, -1] as const;

/** Bamboo, as pale as straw where hands polish it. */
export const CANE = blend(SEA.bamboo, SEA.rope, 0.4);

/** A boat rises with the water. So it stays wet to a lower line than a raft does. */
export const AFLOAT: SeaPlace = { water: -0.17, windward: v3(-1, 0, 0), spray: 0.3 };

export const TONES = {
  board: blend(SEA.board, PALETTE.ballast, 0.42),
  /** The inside stays drier, and feet keep it clean. */
  inside: blend(SEA.board, PALETTE.ballast, 0.5),
  sole: blend(SEA.board, PALETTE.ballast, 0.75),
  thwart: blend(PALETTE.wood, PALETTE.ballast, 0.66),
  gap: shade(SEA.board, 0.3),
} as const;

export interface HullLook {
  /** Paint of the uppermost strake, and of the boards of the transom. */
  sheer: Color;
  transom?: Color;
  /** Tone of the other strakes, from the keel up. Paint on the fourth makes an owner known from afar. */
  strakes?: readonly (Color | undefined)[];
  /** 0 for a new boat, 1 for one that is old. */
  age: number;
}

const ROWS = 19;
const rows = (count = ROWS): number[] => Array.from({ length: count + 1 }, (_, i) => i / count);

/** Turns a sheet over that was drawn for the other side. */
const sheet = (grid: Vector3[][], side: 1 | -1): BufferGeometry =>
  gridSurface(grid, { flip: side < 0 });

function addStrakes(parts: PartBin, look: HullLook): void {
  LAPS.slice(1).forEach((top, k) => {
    const from = LAPS[k]!;
    const isTop = k === LAPS.length - 2;
    const base = isTop
      ? look.sheer
      : (look.strakes?.[k] ?? shade(TONES.board, [0.94, 1.05, 0.96, 1.06][k]!));
    // Each strake covers the upper edge of the one below it.
    const low = Math.max(0, from - 0.028);
    const middle = lerp(from, top, 0.5);
    for (const side of SIDES) {
      const at = (t: number, s: number, out: number) => besideSkin(t, s, side, out);
      const outer = rows().map((t) => [
        at(t, low, BOARD),
        at(t, middle, BOARD * 0.7),
        at(t, top, 0),
      ]);
      const edge = rows().map((t) => [at(t, low, -0.002), at(t, low, BOARD)]);
      parts.add('wood', sheet(outer, side), seaworn(base, AFLOAT));
      if (k > 0) parts.add('wood', sheet(edge, side), seaworn(shade(base, 0.62), AFLOAT));
      if (k === 0) continue;
      const inner = rows(14).map((t) => [
        at(t, from, -BOARD * 1.1),
        at(t, middle, -BOARD * 0.6),
        at(t, top, -BOARD * 0.35),
      ]);
      const tone = shade(TONES.inside, k % 2 === 0 ? 0.92 : 1.06);
      parts.add('wood', sheet(inner, side === 1 ? -1 : 1), (p, _n, index) =>
        // The lap throws a line of shade that is too thin to be cast.
        shade(tone, lerp(0.85, 1.1, smoothstep(0.1, 0.45, p.y)) * (index % 3 === 2 ? 0.72 : 1)),
      );
    }
  });
}

/** Cord that sews one strake to the next. Each stitch crosses the lap at a slant. */
function addStitches(parts: PartBin): void {
  const [half, high] = [0.0075, 0.008];
  for (const lap of [LAPS[2], LAPS[3], LAPS[4]])
    for (let i = 1; i < 23; i += 1)
      for (const side of SIDES) {
        const t = 0.012 + (i / 23) * 0.965;
        const spot = (dt: number, ds: number, out: number) =>
          besideSkin(t + dt, lap + ds, side, out);
        const [a, b] = [spot(-0.0025, 0.026, BOARD), spot(0.0035, -0.058, BOARD * 0.25)];
        const middle = spot(0.0005, -0.026, BOARD + high);
        const across = v3(0, 0, half);
        const corners = [a, middle, b].map((p, k) => {
          const wide = k === 1 ? 1 : 0.55;
          return [
            p.clone().addScaledVector(across, -wide),
            p.clone().add(v3(side * (k === 1 ? high * 0.5 : 0), 0, 0)),
            p.clone().addScaledVector(across, wide),
          ];
        });
        parts.add('rope', sheet(corners, side), shade(SEA.rope, lap < 0.5 ? 0.62 : 0.95));
      }
}

/** Two halves of a bamboo cane, one on each side of the skin, bound to it and to each other. */
function addWales(parts: PartBin, look: HullLook): void {
  const pale = blend(CANE, SEA.oldBamboo, 0.1 + 0.6 * look.age);
  for (const side of SIDES) {
    const along = (out: number, up: number): Vector3[] =>
      rows(22).map((t) => besideSkin(lerp(0.002, 0.992, t), 1, side, out).add(v3(0, up, 0)));
    parts.add('wood', tube(along(BOARD * 0.5 + 0.02, -0.008), 0.0215, 8), pale);
    const inner = along(-0.021, -0.008).filter(({ x }) => Math.abs(x) > 0.045);
    parts.add('wood', tube(inner, 0.016, 7), shade(pale, 0.92));
    const cap = rows().map((t) => [
      besideSkin(t, 1, side, BOARD * 0.6),
      besideSkin(t, 1, side, -BOARD * 0.6),
    ]);
    parts.add('wood', sheet(cap, side), shade(TONES.board, 0.8));
    for (const t of [0.07, 0.25, 0.43, 0.61, 0.78, 0.91]) band(parts, t, side);
  }
}

/** Four turns of cord around both halves and the edge between them. */
function band(parts: PartBin, t: number, side: 1 | -1): void {
  const middle = besideSkin(t, 1, side, 0.004).add(v3(0, -0.009, 0));
  const out = besideSkin(t, 1, side, 1)
    .sub(besideSkin(t, 1, side, 0))
    .setY(0)
    .normalize();
  const along = v3(-out.z, 0, out.x);
  const loops = [-2, -0.7, 0.7, 2].map((i) =>
    Array.from({ length: 7 }, (_, k) => {
      const angle = ((k + 0.5) / 7) * Math.PI * 2;
      const grown = Math.abs(i) === 2 ? 0 : 0.0045;
      return middle
        .clone()
        .addScaledVector(along, i * 0.0095)
        .addScaledVector(out, Math.cos(angle) * (0.05 + grown))
        .add(v3(0, Math.sin(angle) * (0.026 + grown), 0));
    }),
  );
  parts.add('rope', loftLoops(loops, { capStart: true, capEnd: true }), SEA.rope);
}

/** Ribs, cast in sand. They show above the boards, as far as the inner half of the cane. */
function addRibs(parts: PartBin, look: HullLook, mended?: number): void {
  const metal = blend(SEA.magnesium, SEA.chalk, 0.25 + 0.4 * look.age);
  [0.09, 0.21, 0.33, 0.45, 0.57, 0.69, 0.8].forEach((t, i) => {
    for (const side of SIDES) {
      const isMended = mended === i && side < 0;
      const deep = isMended ? 0.034 : 0.026;
      const path = [0.42, 0.56, 0.68, 0.8, 0.9, 0.985].map((s) => ({
        foot: besideSkin(t, s, side, -BOARD * 0.35),
        top: besideSkin(t, s, side, -BOARD * 0.35 - deep * lerp(1.25, 0.8, s)),
      }));
      const half = 0.017;
      const line = (z: number, isUp: boolean, squeeze = 1): Vector3[] =>
        path.map(({ foot, top }) => (isUp ? top : foot).clone().add(v3(0, 0, z * squeeze)));
      const loops = [
        line(-half, false),
        line(-half, true, 0.6),
        line(half, true, 0.6),
        line(half, false),
      ];
      const tone = isMended ? SEA.bamboo : metal;
      parts.add(
        isMended ? 'wood' : 'cast',
        loftLoops(side < 0 ? loops : loops.reverse(), { closed: false, orient: false }),
        (p) => shade(tone, lerp(0.72, 1.05, smoothstep(0.06, 0.4, p.y))),
      );
    }
  });
}

/** Loose boards to stand on, over a dark bilge. */
function addSole(parts: PartBin): void {
  const [aft, fore] = [-2.02, 1.72];
  const lines = rows(20).map((share) => {
    const z = lerp(aft, fore, share);
    return { z, room: roomAt(z, SOLE - 0.02) };
  });
  const floor = lines.map(({ z, room }) => [
    v3(room + 0.012, SOLE - 0.018, z),
    v3(-room - 0.012, SOLE - 0.018, z),
  ]);
  parts.add('wood', gridSurface(floor), TONES.gap);
  const wide = 0.165;
  for (let i = -3; i <= 3; i += 1) {
    const [left, right] = [(i - 0.5) * wide + 0.007, (i + 0.5) * wide - 0.007];
    const own = lines
      .map(({ z, room }) => ({
        z,
        from: Math.max(left, -room + 0.012),
        to: Math.min(right, room - 0.012),
      }))
      .filter(({ from, to }) => to - from > 0.03);
    if (own.length < 2) continue;
    const loops = [
      own.map(({ z, from }) => v3(from, SOLE - 0.02, z)),
      own.map(({ z, from }) => v3(from, SOLE, z)),
      own.map(({ z, to }) => v3(to, SOLE, z)),
      own.map(({ z, to }) => v3(to, SOLE - 0.02, z)),
    ];
    const tone = shade(TONES.sole, [0.9, 1.04, 0.95, 1.08, 0.93, 1.02, 0.97][i + 3]!);
    parts.add('wood', loftLoops(loops, { closed: false, orient: false }), (p) =>
      // Feet stand in the middle, before each thwart.
      shade(tone, 1 + 0.16 * (1 - smoothstep(0.1, 0.4, Math.abs(p.x)))),
    );
  }
}

export interface ThwartAt {
  z: number;
  deep?: number;
  y?: number;
  tone?: Color;
}

/** A board to sit on, from skin to skin. Where people sit, it is pale and smooth. */
export function addThwart(
  parts: PartBin,
  { z, deep = 0.23, y = THWART, tone = TONES.thwart }: ThwartAt,
): void {
  const thick = 0.028;
  const ends = [z - deep / 2, z + deep / 2].map((at) => roomAt(at, y - thick) + 0.004);
  const loop = (high: number, inset: number): Vector3[] => {
    const [aft, fore] = [z - deep / 2 + inset, z + deep / 2 - inset];
    const cut = [-1, -0.45, 0.45, 1];
    return [
      ...cut.map((share) => v3(share * (ends[0]! - inset * 0.4), high, aft)),
      ...cut.toReversed().map((share) => v3(share * (ends[1]! - inset * 0.4), high, fore)),
    ];
  };
  const loops = [loop(y - thick, 0.004), loop(y - 0.008, 0), loop(y, 0.008)];
  parts.add('wood', loftLoops(loops, { capStart: true, capEnd: true }), (p, n) =>
    shade(tone, (n.y > 0.5 ? 1 : 0.74) * (1 + 0.22 * (1 - smoothstep(0.1, 0.42, Math.abs(p.x))))),
  );
}

/** Cast knees that stand on a thwart and keep the sides from folding. */
function addKnees(parts: PartBin, zs: readonly number[], look: HullLook): void {
  const metal = blend(SEA.magnesium, SEA.chalk, 0.2 + 0.3 * look.age);
  for (const z of zs)
    for (const side of SIDES) {
      const top = edgeAt(z) - 0.035;
      const outer = (y: number): number => roomAt(z, y) - 0.002;
      const reach = 0.13;
      const line = [
        v3(outer(THWART) - reach, THWART - 0.002, 0),
        v3(outer(THWART), THWART - 0.002, 0),
        v3(outer(top), top, 0),
        v3(outer(top) - 0.024, top, 0),
        v3(outer(THWART) - 0.042, THWART + 0.034, 0),
        v3(outer(THWART) - reach, THWART + 0.014, 0),
      ].map((p) => v3(p.x * side, p.y, z));
      const slab = [-0.011, 0.011].map((dz) => line.map((p) => p.clone().add(v3(0, 0, dz))));
      parts.add('cast', loftLoops(slab, { capStart: true, capEnd: true }), metal);
    }
}

/** The backbone: a keel that ends in a skeg, and a cast stem that takes the knocks. */
function addKeel(parts: PartBin, look: HullLook): void {
  const under = rows(16).map((share) => {
    const t = share * 0.93;
    const top = skinAt(t, 0);
    const low = lerp(KEEL, KEEL + 0.02, smoothstep(0.75, 1, share));
    return { z: lerp(-2.02, 1.42, share), top: top.y + 0.02, low };
  });
  const keel = [
    under.map(({ z, top }) => v3(-0.016, top, z)),
    under.map(({ z, low }) => v3(-0.014, low, z)),
    under.map(({ z, low }) => v3(0.014, low, z)),
    under.map(({ z, top }) => v3(0.016, top, z)),
  ];
  const tone = seaworn(shade(TONES.board, 0.8), AFLOAT);
  parts.add('wood', loftLoops(keel, { closed: false, orient: false }), tone);
  const end = [keel[0]![0]!, keel[1]![0]!, keel[2]![0]!, keel[3]![0]!];
  parts.add('wood', loftLoops([end], { capStart: true, orient: false }), tone);

  const stem = [0, 0.1, 0.24, 0.42, 0.6, 0.78, 0.92, 1].map((s) => {
    const p = skinAt(1, s);
    return v3(0, p.y - 0.02 * (1 - s), p.z + 0.018);
  });
  stem.unshift(v3(0, KEEL + 0.032, 1.36));
  stem.push(
    stem
      .at(-1)!
      .clone()
      .add(v3(0, 0.055, 0.012)),
  );
  const outline: [number, number][] = [
    [-0.024, -0.021],
    [0.012, -0.021],
    [0.026, -0.011],
    [0.026, 0.011],
    [0.012, 0.021],
    [-0.024, 0.021],
  ];
  parts.add(
    'cast',
    sweepInPlane(stem, v3(1, 0, 0), outline),
    seaworn(blend(SEA.magnesium, SEA.chalk, 0.2 * look.age), AFLOAT, { chalks: true }),
  );
}

/** A plate that closes the bow and holds the post for the line. */
function addForedeck(parts: PartBin): void {
  const from = 1.66;
  const marks = rows(5).map((share) => {
    const z = lerp(from, 2.16, share);
    const { t, s } = { t: (z - skinAt(0, 1).z) / (skinAt(1, 1).z - skinAt(0, 1).z), s: 1 };
    const p = skinAt(Math.min(1, t), s);
    return { z, x: Math.max(0.012, p.x - 0.036), y: p.y - 0.014 };
  });
  const round = [
    ...marks.map(({ x, y, z }) => v3(x, y, z)),
    ...marks.toReversed().map(({ x, y, z }) => v3(-x, y, z)),
  ];
  // The rear edge curves in, so that a hand finds a hold there.
  const [a, b] = [marks[0]!, 0.09];
  for (const share of [-0.6, -0.2, 0.2, 0.6])
    round.push(v3(share * a.x, a.y, a.z + b * (1 - share ** 2)));
  const lower = round.map((p) => p.clone().add(v3(0, -0.02, 0)));
  parts.add('cast', loftLoops([lower, round], { orient: true }), SEA.magnesium);
  const flat = [
    ...marks.map(({ x, y, z }, i) => {
      const back = i === 0 ? z : z;
      return [
        v3(x, y, back),
        v3(0, y + 0.002, i === 0 ? z + b : Math.max(back, a.z + b)),
        v3(-x, y, back),
      ];
    }),
  ];
  parts.add('cast', gridSurface(flat, { flip: false }), SEA.magnesium);
}

/** The flat end of the boat, with a notch in which an oar can scull. */
function addTransom(parts: PartBin, look: HullLook): void {
  const side = [0, 0.1, 0.2, 0.3, 0.4, 0.5, 0.6, 0.7, 0.8, 0.9, 1].map((s) => skinAt(0, s));
  const top = side.at(-1)!.y;
  const notch = { half: 0.05, deep: 0.075, x: 0 };
  const line = [
    ...side,
    v3(notch.half, top, 0),
    v3(notch.half * 0.8, top - notch.deep * 0.75, 0),
    v3(0, top - notch.deep, 0),
    v3(-notch.half * 0.8, top - notch.deep * 0.75, 0),
    v3(-notch.half, top, 0),
    ...side.toReversed().map(({ x, y }) => v3(-x, y, 0)),
  ];
  const high = side.at(-1)!;
  const face = (dz: number, isBack: boolean): BufferGeometry => {
    const flat = new ShapeGeometry(new Shape(line.map(({ x, y }) => v3(x, y, 0) as never)));
    const position = flat.getAttribute('position');
    for (let i = 0; i < position.count; i += 1) position.setZ(i, transomAt(position.getY(i)) + dz);
    flat.deleteAttribute('uv');
    if (isBack) {
      const index = Array.from(flat.index!.array);
      for (let i = 0; i < index.length; i += 3)
        [index[i + 1], index[i + 2]] = [index[i + 2]!, index[i + 1]!];
      flat.setIndex(index);
    }
    flat.computeVertexNormals();
    return flat;
  };
  const paint = look.transom ?? look.sheer;
  parts.add('wood', face(-0.014, true), seaworn(paint, AFLOAT));
  parts.add('wood', face(0.016, false), TONES.inside);
  const rim = [-0.014, 0.016].map((dz) => line.map(({ x, y }) => v3(x, y, transomAt(y) + dz)));
  parts.add('wood', loftLoops(rim, { orient: true }), seaworn(shade(TONES.board, 0.85), AFLOAT));

  // Two rails across the top end at the notch, and cast corners hold them to the sides.
  for (const s of SIDES) {
    const y = top - 0.012;
    const [inner, outer] = [
      v3(s * (notch.half + 0.004), y, high.z + 0.002),
      v3(s * (high.x + 0.026), y, high.z + 0.002),
    ];
    parts.add(
      'wood',
      castBeam(inner, outer, { width: 0.062, height: 0.036, soften: 0.013 }),
      SEA.oldBamboo,
    );
    const corner = [
      v3(s * (high.x - 0.004), y + 0.012, high.z + 0.024),
      v3(s * (high.x - 0.004), y + 0.014, high.z + 0.17),
      v3(s * (high.x - 0.036), y + 0.014, high.z + 0.17),
      v3(s * (high.x - 0.07), y + 0.012, high.z + 0.075),
      v3(s * (high.x - 0.17), y + 0.012, high.z + 0.05),
      v3(s * (high.x - 0.17), y + 0.012, high.z + 0.024),
    ];
    const below = corner.map((p) => p.clone().add(v3(0, -0.022, 0)));
    parts.add('cast', loftLoops([below, corner], { capStart: true, capEnd: true }), SEA.magnesium);
  }
}

/** A short cast post on the boat, for the eye of a line. */
export function mooringPost(parts: PartBin, foot: Vector3, height = 0.105, radius = 0.021): void {
  const ring = (r: number, y: number): Vector3[] =>
    Array.from({ length: 10 }, (_, i) => {
      const angle = (i / 10) * Math.PI * 2;
      return foot.clone().add(v3(Math.cos(angle) * r, y, Math.sin(angle) * r));
    });
  const loops = [
    ring(radius * 1.7, -0.004),
    ring(radius * 1.6, 0.01),
    ring(radius, 0.022),
    ring(radius * 0.95, height * 0.72),
    ring(radius * 1.55, height * 0.84),
    ring(radius * 1.45, height * 0.95),
    ring(radius * 0.8, height),
  ];
  const skin = mergeGeometries([loftLoops(loops, { capEnd: true })]);
  parts.add('cast', skin, SEA.magnesium);
}

export const THWARTS = { aft: -1.72, middle: -0.32, fore: 0.9 } as const;

export function addHull(parts: PartBin, look: HullLook, mended?: number): void {
  addStrakes(parts, look);
  addStitches(parts);
  addWales(parts, look);
  addRibs(parts, look, mended);
  addSole(parts);
  addKeel(parts, look);
  addForedeck(parts);
  addTransom(parts, look);
  addThwart(parts, { z: THWARTS.aft, deep: 0.36 });
  addThwart(parts, { z: THWARTS.middle });
  addThwart(parts, { z: THWARTS.fore });
  addKnees(parts, [THWARTS.middle, THWARTS.fore], look);
  for (const side of SIDES) {
    // A strip of bamboo carries the thwarts.
    const path = rows(12).map((share) => {
      const z = lerp(-1.95, 1.25, share);
      return v3(side * (roomAt(z, THWART - 0.043) - 0.012), THWART - 0.043, z);
    });
    parts.add('wood', tube(path, 0.0145, 6), SEA.oldBamboo);
  }
}
