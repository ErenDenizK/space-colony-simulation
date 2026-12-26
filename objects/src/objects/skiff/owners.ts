/** Four boats and the people they belong to, told by what each has left in the boat. */
import { Vector3 } from 'three';
import { blend, PALETTE, shade } from '../../kit/palette';
import { castBeam, coil, oldSteel, SEA, seaworn, smooth, tube } from '../../kit/sea';
import {
  button,
  gridSurface,
  lerp,
  loftLoops,
  type Paint,
  type PartBin,
  smoothstep,
  softBox,
  webbing,
} from '../../kit/shapes';
import { blade, bladder, holdfast, weedTone } from '../weed-rack/kelp';
import {
  besideSkin,
  BOARD,
  edgeAt,
  placeOnSkin,
  roomAt,
  SOLE,
  THWART,
  TRANSOM_LEAN,
  transomAt,
} from './form';
import { bailer, oar, rowlock, wound } from './gear';
import { addHull, addThwart, AFLOAT, CANE, type HullLook, THWARTS, TONES, v3 } from './hull';

type Random = () => number;
export type Owner = (parts: PartBin, weed: PartBin, random: Random) => void;

const ROWLOCK = THWARTS.middle - 0.31;
const ON_THWART = THWART + 0.0195;
const UP = v3(0, 1, 0);

/** An oar left in its rowlock and swung back along the side, as one does when the hands are needed. */
function trailedOar(parts: PartBin, side: 1 | -1, paint = PALETTE.canvas): void {
  const pivot = v3(
    side * (roomAt(ROWLOCK, edgeAt(ROWLOCK) - 0.01) + 0.006),
    edgeAt(ROWLOCK) + 0.08,
    ROWLOCK,
  );
  const way = v3(side * 0.045, 0.035, 1).normalize();
  const grip = pivot.clone().addScaledVector(way, 0.72);
  oar(parts, {
    grip,
    tip: grip.clone().addScaledVector(way, -2.42),
    facing: v3(side * 0.5, 0.85, 0),
    paint,
    collar: 0.72,
  });
}

/** An oar pulled in and laid over the thwarts. */
const stowedOar = (
  parts: PartBin,
  x: readonly [number, number],
  z: readonly [number, number],
  paint = PALETTE.canvas,
): void => oar(parts, { grip: v3(x[0], ON_THWART, z[0]), tip: v3(x[1], ON_THWART, z[1]), paint });

// --- The weed cutter ----------------------------------------------------------------------------

/** Wet weed lies flat and slides. It fills the boat between two thwarts, from side to side. */
const LOAD = { aft: -0.2, fore: 0.79, high: 0.2 };
/** The heads of the thwart before it, over which some of it has slid. */
const OVER = { aft: THWARTS.fore - 0.115, fore: THWARTS.fore + 0.115 };

/** Height of the load above the water. */
function loadAt(x: number, z: number): number {
  const along = (z - LOAD.aft) / (LOAD.fore - LOAD.aft);
  const rise = smoothstep(0, 0.3, along) * (1 - 0.35 * smoothstep(0.7, 1, along));
  // It leans toward the side over which it came in.
  const lean = 1 - 0.55 * smoothstep(-0.35, 0.6, x);
  const lumps = 1 + 0.13 * Math.sin(7 * x + 1) * Math.cos(9 * z);
  return SOLE + 0.012 + LOAD.high * rise * lean * lumps;
}

/** Highest of all that lies in the boat there. */
const topAt = (x: number, z: number): number => {
  if (z > OVER.aft - 0.03 && z < OVER.fore + 0.03) return THWART;
  return z < OVER.aft ? loadAt(x, z) : SOLE;
};

function addLoad(weed: PartBin, random: Random): void {
  const rows = Array.from({ length: 9 }, (_, i) => {
    const z = lerp(LOAD.aft, LOAD.fore, i / 8);
    return Array.from({ length: 9 }, (_unused, k) => {
      const room = roomAt(z, loadAt(0, z)) - 0.004;
      const x = lerp(-room, room, k / 8);
      return v3(x, loadAt(x, z), z);
    });
  });
  weed.add('weed', gridSurface(rows, { flip: true }), shade(weedTone(0), 0.7));
  // Straps as they slid from the hook: along the boat, one over the other. Four went on over the thwart.
  const count = 19;
  for (let i = 0; i < count; i += 1) {
    const isLong = i % 4 === 1;
    const start = lerp(-0.12, 0.12, random());
    const end = isLong ? lerp(1.3, 1.62, random()) : lerp(0.55, 0.75, random());
    const across = lerp(-0.46, 0.4, ((i * 7) % count) / (count - 1));
    const sway = lerp(-0.13, 0.13, random());
    const lift = 0.006 + 0.02 * (i / count);
    const steps = isLong ? 11 : 6;
    const path = Array.from({ length: steps + 1 }, (_, k) => {
      const z = lerp(start, end, k / steps);
      const bent = across + sway * Math.sin(k * 1.1 + i) + 0.1 * Math.sin(z * 4 + i);
      const y = topAt(bent, z) + lift;
      const room = roomAt(z, y) - 0.045;
      return v3(Math.max(-room, Math.min(room, bent)), y, z);
    });
    const width = lerp(0.055, 0.085, random());
    blade(weed, { path, facing: UP, width, dry: 0.12 * random(), ruffle: 0.009 }, random);
  }
  holdfast(weed, v3(0.05, loadAt(0.05, 0.4) + 0.055, 0.4), v3(0.6, 1, 0.2), 0.055, weedTone(0.3));
}

/** What still hangs over the side where it was hauled in. The ends trail in the water. */
function addOverhang(weed: PartBin, random: Random): void {
  for (const [i, z] of [0.08, 0.15, 0.24, 0.31, 0.42, 0.49, 0.58].entries()) {
    const edge = edgeAt(z);
    const { t } = placeOnSkin(z, edge);
    const wale = besideSkin(t, 1, -1, 0.06);
    const drop = [0.34, 0.66, 0.52, 0.72, 0.44, 0.62, 0.3][i]!;
    const drift = lerp(-0.1, 0.05, random());
    const layer = 0.007 * (i % 2);
    const path = smooth(
      [
        v3(-0.26, loadAt(-0.26, z) + 0.03, z - 0.05),
        v3(wale.x + 0.15, edge - 0.02, z),
        v3(wale.x + 0.055, edge + 0.034 + layer, z),
        v3(wale.x - 0.016 - layer, edge - 0.02, z + drift * 0.2),
        v3(wale.x - 0.018 - layer, edge - drop * 0.5, z + drift * 0.6),
        v3(wale.x - 0.012 - layer, edge - drop, z + drift),
      ],
      2,
    );
    const width = lerp(0.05, 0.078, random());
    blade(weed, { path, facing: v3(-0.4, 1, 0), width, dry: 0.08, ruffle: 0.012 }, random);
    if (i % 3 === 0)
      bladder(
        weed,
        path[3]!.clone().add(v3(0, 0.02, 0.04)),
        v3(1, 0.2, 0.4),
        0.018,
        weedTone(0.35, 0.9),
      );
  }
}

/** A hook of steel on a long cane. It cuts the weed below the raft, and it is greased every evening. */
function addSickle(parts: PartBin): void {
  const [from, to] = [v3(0.43, ON_THWART + 0.001, -1.92), v3(0.36, ON_THWART + 0.001, 1.06)];
  parts.add('wood', tube([from, to], 0.018, 8), blend(CANE, PALETTE.wood, 0.35));
  const axis = to.clone().sub(from).normalize();
  wound(parts, to.clone().addScaledVector(axis, -0.06), axis, 0.02, 0.14);
  wound(parts, from.clone().addScaledVector(axis, 0.5), axis, 0.0185, 0.22, PALETTE.canvas);
  const rows = Array.from({ length: 9 }, (_, i) => {
    const share = i / 8;
    const angle = lerp(-0.25, 2.75, share);
    const [r, wide] = [
      lerp(0.15, 0.17, share),
      lerp(0.03, 0.055, Math.sin(Math.PI * Math.min(1, share * 0.9 + 0.1))),
    ];
    const spot = (reach: number, high: number): Vector3 =>
      v3(to.x - 0.15 + Math.cos(angle) * reach, to.y + high, to.z + 0.03 + Math.sin(angle) * reach);
    const w = share === 1 ? 0.004 : wide;
    return [spot(r + 0.004, 0.004), spot(r - w, 0), spot(r + 0.004, -0.004)];
  });
  // Bright where the whetstone has been, and dull behind it.
  const paint: Paint = (_p, _n, index) =>
    blend(SEA.steel, SEA.magnesium, Math.floor(index / 9) % 2 === 1 ? 0.75 : 0.1);
  const loops = [0, 1, 2, 0].map((k) => rows.map((row) => row[k]!.clone()));
  parts.add('steel', loftLoops(loops, { closed: false }), paint);
}

const cutter: Owner = (parts, weed, random) => {
  // Lime costs nothing here: it grows on every pump.
  const lime = blend(SEA.chalk, PALETTE.linen, 0.4);
  addHull(parts, {
    sheer: lime,
    transom: lime,
    strakes: [undefined, undefined, undefined, shade(lime, 0.92)],
    age: 0.35,
  });
  addLoad(weed, random);
  addOverhang(weed, random);
  addSickle(parts);
  // Wet weed is heavy. Old rope around the edge saves the cane from it.
  const { t: from } = placeOnSkin(0.02, 9);
  const { t: to } = placeOnSkin(0.72, 9);
  for (let i = 0; i < 4; i += 1) {
    const [a, b] = [lerp(from, to, i / 4), lerp(from, to, (i + 1) / 4)];
    const spot = (t: number): Vector3 => besideSkin(t, 1, -1, 0.004).add(v3(0, -0.006, 0));
    const [p, q] = [spot(a), spot(b)];
    wound(parts, p.clone().lerp(q, 0.5), q.clone().sub(p), 0.049, p.distanceTo(q), SEA.oldRope);
  }
  for (const side of [1, -1] as const) rowlock(parts, ROWLOCK, side);
  trailedOar(parts, -1, blend(PALETTE.canvas, PALETTE.woodDark, 0.4));
  stowedOar(parts, [0.02, 0.2], [-1.95, 0.52], blend(PALETTE.canvas, PALETTE.woodDark, 0.4));
};

// --- The diver ----------------------------------------------------------------------------------

/**
 * A bottle from the ship. The air here holds no oxygen, so its steel has gone black, and pale crusts
 * grow on it. Only in the seat of the valve, where a little oxygen always leaks, is there a ring of rust.
 */
function addBottle(
  parts: PartBin,
  foot: Vector3,
  long: number,
  tone: ReturnType<typeof shade>,
): void {
  const r = 0.082;
  const outline: [number, number][] = [
    [0.04, 0],
    [0.068, 0.012],
    [r, 0.045],
    [r, long * 0.42],
    [r, long - 0.1],
    [r * 0.86, long - 0.05],
    [r * 0.55, long - 0.012],
    [0.026, long + 0.008],
    [0.023, long + 0.03],
  ];
  const loops = outline.map(([radius, along]) =>
    Array.from({ length: 14 }, (_, k) => {
      const angle = (k / 14) * Math.PI * 2;
      return foot.clone().add(v3(Math.cos(angle) * radius, Math.sin(angle) * radius, along));
    }),
  );
  const bare = blend(SEA.steel, SEA.magnesium, 0.12);
  parts.add('cast', loftLoops(loops, { capStart: true, capEnd: true }), (p, n) => {
    // Paint wears off the shoulder first, and crust grows where drops hang.
    const along = p.z - foot.z - 0.014 * Math.sin(p.x * 60);
    const metal = blend(bare, SEA.carbonate, 0.55 * smoothstep(0.2, 0.8, -n.y));
    return blend(tone, metal, smoothstep(long - 0.13, long - 0.09, along));
  });
  const top = foot.clone().add(v3(0, 0, long + 0.028));
  const rust = shade(blend(PALETTE.accent, PALETTE.clay, 0.6), 0.75);
  parts.add('steel', button(top.clone().add(v3(0, 0, -0.024)), v3(0, 0, 1), 0.03, 0.008, 9), rust);
  parts.add('steel', softBox([0.04, 0.04, 0.05], [top.x, top.y, top.z + 0.02], 0.009), oldSteel);
  parts.add(
    'steel',
    button(top.clone().add(v3(0, 0.018, 0.022)), UP, 0.028, 0.02, 8),
    blend(SEA.steel, SEA.carbonate, 0.35),
  );
}

function addBottles(parts: PartBin): void {
  const y = SOLE + 0.082;
  const from = -0.12;
  addBottle(parts, v3(-0.02, y, from), 0.62, blend(PALETTE.canvas, SEA.magnesium, 0.35));
  addBottle(parts, v3(0.155, y, from + 0.03), 0.62, PALETTE.shell);
  // Two chocks and a strap: a bottle that rolls breaks a rib.
  for (const x of [-0.128, 0.263])
    parts.add(
      'wood',
      castBeam(v3(x, SOLE + 0.022, from + 0.06), v3(x, SOLE + 0.022, from + 0.55), {
        width: 0.05,
        height: 0.046,
        soften: 0.012,
      }),
      TONES.thwart,
    );
  for (const z of [from + 0.16, from + 0.42]) {
    const over = [
      v3(0.262, SOLE + 0.046, z),
      v3(0.244, y + 0.03, z),
      v3(0.19, y + 0.079, z),
      v3(0.155, y + 0.0835, z),
      v3(0.068, y + 0.084, z),
      v3(-0.02, y + 0.0835, z),
      v3(-0.06, y + 0.077, z),
      v3(-0.109, y + 0.03, z),
      v3(-0.127, SOLE + 0.046, z),
    ];
    const out = [
      v3(1, 0.3, 0),
      v3(1, 0.4, 0),
      v3(0.5, 1, 0),
      v3(0, 1, 0),
      v3(0, 1, 0),
      v3(0, 1, 0),
      v3(-0.5, 1, 0),
      v3(-1, 0.4, 0),
      v3(-1, 0.3, 0),
    ].map((n) => n.normalize());
    parts.add('cloth', webbing(over, out, 0.042, 0.005), PALETTE.webbing);
  }
}

/** A ladder that hangs over the side, for somebody with a bottle on the back and cold hands. */
function addSteps(parts: PartBin): void {
  const [aft, fore] = [0.06, 0.4];
  const z = (aft + fore) / 2;
  const edge = edgeAt(z);
  const wale = -(Math.abs(besideSkin(placeOnSkin(z, 9).t, 1, -1, BOARD * 0.5 + 0.02).x) + 0.034);
  const metal = seaworn(SEA.magnesium, AFLOAT, { chalks: true });
  for (const side of [aft, fore]) {
    const line = smooth(
      [
        v3(wale + 0.125, edge - 0.1, side),
        v3(wale + 0.12, edge, side),
        v3(wale + 0.095, edge + 0.03, side),
        v3(wale + 0.03, edge + 0.032, side),
        v3(wale, edge, side),
        v3(wale - 0.012, edge - 0.2, side),
        v3(wale - 0.012, edge - 0.55, side),
        v3(wale - 0.012, edge - 0.95, side),
      ],
      3,
    );
    parts.add('cast', tube(line, 0.0125, 7), metal);
  }
  for (const down of [0.24, 0.5, 0.76]) {
    const y = edge - down;
    parts.add(
      'cast',
      castBeam(v3(wale - 0.012, y, aft), v3(wale - 0.012, y, fore), {
        width: 0.062,
        height: 0.022,
        soften: 0.008,
      }),
      metal,
    );
  }
  wound(parts, v3(wale - 0.012, edge - 0.09, aft), v3(0.06, 1, 0), 0.013, 0.12, PALETTE.canvas);
}

const diver: Owner = (parts, _weed, random) => {
  // Bright, because whoever comes up from below looks for it.
  const bright = blend(PALETTE.accent, PALETTE.canvas, 0.1);
  addHull(parts, {
    sheer: bright,
    transom: bright,
    strakes: [undefined, undefined, undefined, shade(bright, 0.94)],
    age: 0.15,
  });
  addBottles(parts);
  addSteps(parts);
  // The hose lies on the stern seat in the order in which it runs out.
  const rubber = blend(PALETTE.rubber, PALETTE.steel, 0.16);
  const hose = coil(
    {
      center: v3(-0.17, THWART, -1.74),
      reach: 0.155,
      radius: 0.0125,
      turns: 5.5,
      abreast: 2,
      steps: 14,
      start: 0.4,
    },
    random,
  );
  parts.add('rope', tube(hose, 0.0125, 6), rubber);
  const last = hose.at(-1)!;
  const ahead = last.clone().sub(hose.at(-3)!).normalize();
  const end = smooth(
    [
      last,
      last.clone().addScaledVector(ahead, 0.09),
      v3(0.1, THWART + 0.02, -1.62),
      v3(0.16, THWART - 0.02, -1.5),
      v3(0.2, SOLE + 0.03, -1.3),
      v3(0.24, SOLE + 0.014, -1.05),
    ],
    4,
  );
  parts.add('rope', tube(end, 0.0125, 6), rubber);
  parts.add(
    'cast',
    button(v3(0.243, SOLE + 0.022, -1.06), v3(0.12, 0, 1), 0.024, 0.07, 9),
    PALETTE.accent,
  );
  addBelt(parts);
  // Plates for patches below the water, with the holes already cast.
  for (const [i, turn] of [0.1, -0.16, 0.05].entries())
    parts.add(
      'cast',
      softBox([0.32, 0.014, 0.25], [-0.14 + 0.02 * i, SOLE + 0.0075 + 0.0145 * i, -0.86], 0.006, [
        0,
        turn,
        0,
      ]),
      shade(SEA.magnesium, 0.86 + 0.08 * i),
    );
  for (const side of [1, -1] as const) rowlock(parts, ROWLOCK, side);
  const white = blend(PALETTE.canvas, SEA.chalk, 0.4);
  stowedOar(parts, [0.4, 0.3], [-1.32, 1.16], white);
  stowedOar(parts, [-0.38, -0.27], [-1.4, 1.09], white);
};

/** Cast weights on a strap, hung over the thwart where the diver sits down to put it on. */
function addBelt(parts: PartBin): void {
  const { middle } = THWARTS;
  const x = 0.03;
  const half = 0.115;
  const over = [
    v3(x, THWART - 0.13, middle - half - 0.01),
    v3(x, THWART - 0.02, middle - half - 0.004),
    v3(x, THWART + 0.002, middle - half + 0.012),
    v3(x, THWART + 0.002, middle + half - 0.012),
    v3(x, THWART - 0.02, middle + half + 0.004),
    v3(x, THWART - 0.15, middle + half + 0.012),
  ];
  const out = [
    v3(0, 0, -1),
    v3(0, 0.3, -1),
    v3(0, 1, -0.4),
    v3(0, 1, 0.4),
    v3(0, 0.3, 1),
    v3(0, 0, 1),
  ].map((n) => n.normalize());
  parts.add('cloth', webbing(over, out, 0.05, 0.006), PALETTE.webbing);
  for (const dz of [-0.058, 0.058])
    parts.add(
      'cast',
      softBox([0.085, 0.034, 0.066], [x, THWART + 0.024, middle + dz], 0.012),
      shade(SEA.magnesium, 0.7),
    );
  for (const side of [-1, 1])
    parts.add(
      'cast',
      softBox([0.085, 0.066, 0.032], [x, THWART - 0.085, middle + side * (half + 0.024)], 0.012),
      shade(SEA.magnesium, 0.7),
    );
}

// --- The family ---------------------------------------------------------------------------------

/** A line in loops along both sides. Whoever falls in, however small, finds something to hold. */
function addGrabLine(parts: PartBin): void {
  const marks = [0.07, 0.19, 0.31, 0.43, 0.55, 0.67, 0.79, 0.9];
  for (const side of [1, -1] as const)
    for (let i = 0; i + 1 < marks.length; i += 1) {
      const path = Array.from({ length: 9 }, (_, k) => {
        const share = k / 8;
        const t = lerp(marks[i]!, marks[i + 1]!, share);
        const p = besideSkin(t, 1, side, BOARD * 0.5 + 0.05);
        return p.add(v3(-side * 0.006, -0.012 - 0.3 * share * (1 - share), 0));
      });
      parts.add('rope', tube(path, 0.0085, 5), SEA.rope);
    }
}

/** A cushion filled with dry weed. */
function cushion(
  parts: PartBin,
  center: Vector3,
  size: readonly [number, number, number],
  tone = PALETTE.accent,
): void {
  const [wide, high, deep] = size;
  const rows = [-1, -0.8, -0.3, 0.3, 0.8, 1].map((v) =>
    [-1, -0.8, -0.3, 0.3, 0.8, 1].map((u) => ({
      u,
      v,
      swell: (1 - Math.abs(u) ** 4) * (1 - Math.abs(v) ** 4),
    })),
  );
  const face = (isTop: boolean): Vector3[][] =>
    rows.map((row) =>
      row.map(({ u, v, swell }) =>
        center
          .clone()
          .add(
            v3(
              (u * wide) / 2,
              isTop ? high * (0.4 + 0.6 * swell) : high * 0.4 * (1 - swell),
              (v * deep) / 2,
            ),
          ),
      ),
    );
  parts.add('cloth', gridSurface(face(true), { flip: true }), (_p, n) =>
    shade(tone, 0.75 + 0.35 * Math.max(0, n.y)),
  );
  parts.add('cloth', gridSurface(face(false)), shade(tone, 0.6));
}

/** A boat for the water beside the boat: an offcut of board, a splinter of cane, and a rag. */
function toyBoat(parts: PartBin, at: Vector3, turn: number): void {
  const [c, s] = [Math.cos(turn), Math.sin(turn)];
  const to = (x: number, y: number, z: number): Vector3 =>
    at.clone().add(v3(x * c + z * s, y, -x * s + z * c));
  const outline = [
    [0, -0.13],
    [0.036, -0.125],
    [0.05, -0.03],
    [0.042, 0.06],
    [0, 0.15],
    [-0.042, 0.06],
    [-0.05, -0.03],
    [-0.036, -0.125],
  ] as const;
  const loops = [
    [0.6, 0],
    [0.92, 0.024],
    [1, 0.045],
    [0.84, 0.045],
    [0.78, 0.032],
  ].map(([k, y]) => outline.map(([x, z]) => to(x * k!, y!, z * k!)));
  parts.add('wood', loftLoops(loops, { capStart: true, capEnd: true }), (p) =>
    p.y - at.y > 0.02 ? PALETTE.accent : TONES.thwart,
  );
  parts.add('wood', tube([to(0, 0.03, 0.03), to(0.012, 0.25, 0.02)], 0.0055, 5), CANE);
  const sail = [
    [to(0.011, 0.24, 0.02), to(0.03, 0.235, 0.0)],
    [to(0.03, 0.155, 0.02), to(0.062, 0.15, -0.055)],
    [to(0.012, 0.07, 0.026), to(0.05, 0.068, -0.1)],
  ];
  parts.add('cloth', gridSurface(sail), PALETTE.linen);
  parts.add('cloth', gridSurface(sail, { flip: true }), PALETTE.linen);
}

/** Height of the seat for somebody small. */
const SEAT = SOLE + 0.11;

const family: Owner = (parts) => {
  const blue = blend(PALETTE.ink, PALETTE.canvas, 0.22);
  addHull(parts, {
    sheer: blue,
    transom: blue,
    strakes: [undefined, undefined, undefined, PALETTE.linen],
    age: 0.25,
  });
  // A star that somebody small has painted, as high as the arm reached.
  const sun = v3(0.24, 0.265, transomAt(0.265) - 0.0135);
  parts.add('wood', button(sun, v3(0, -TRANSOM_LEAN, -1), 0.085, 0.006, 14), PALETTE.accent);
  addGrabLine(parts);
  // A seat of its own, so low that small feet reach the boards.
  addThwart(parts, { z: -1.1, y: SEAT, deep: 0.2, tone: blend(PALETTE.accent, TONES.thwart, 0.4) });
  cushion(parts, v3(0.05, SEAT - 0.001, -1.1), [0.3, 0.065, 0.22]);
  oar(parts, {
    grip: v3(-0.1, THWART + 0.0145, -0.27),
    tip: v3(-0.33, THWART + 0.0145, -1.66),
    paint: PALETTE.accent,
    blade: [0.4, 0.15],
    radius: 0.0135,
    collar: null,
  });
  toyBoat(parts, v3(0.2, THWART, -1.74), 0.7);
  // A blanket, folded over the bow seat.
  const wool = blend(PALETTE.leaf, PALETTE.canvas, 0.3);
  for (const [i, tone] of [shade(wool, 0.8), PALETTE.linen, wool].entries())
    parts.add(
      'cloth',
      softBox(
        [0.36 - 0.012 * i, 0.024, 0.2 - 0.008 * i],
        [-0.16 + 0.004 * i, THWART + 0.0115 + 0.0225 * i, THWARTS.fore + 0.003 * i],
        0.011,
        [0, 0.12 + 0.03 * i, 0],
      ),
      tone,
    );
  for (const side of [1, -1] as const) rowlock(parts, ROWLOCK, side);
  const cream = blend(PALETTE.canvas, PALETTE.accent, 0.15);
  trailedOar(parts, -1, cream);
  stowedOar(parts, [0.4, 0.27], [-1.3, 1.17], cream);
  bailer(parts, v3(0.16, SOLE, 0.5), 0.5);
};

// --- The spare ----------------------------------------------------------------------------------

/** A piece of board, sewn over a hole. `t` and `s` are its ranges along the boat and around it. */
function patch(
  parts: PartBin,
  side: 1 | -1,
  t: readonly [number, number],
  s: readonly [number, number],
  tone: ReturnType<typeof shade>,
): void {
  const [n, m] = [6, 4];
  const spot = (i: number, k: number, out: number, grown = 0): Vector3 => {
    const [u, v] = [lerp(-grown, 1 + grown, i / n), lerp(-grown, 1 + grown, k / m)];
    return besideSkin(lerp(t[0], t[1], u), lerp(s[0], s[1], v), side, out);
  };
  const [low, high] = [BOARD * 0.5, BOARD + 0.011];
  const grid = Array.from({ length: n + 1 }, (_, i) =>
    Array.from({ length: m + 1 }, (_, k) => spot(i, k, high)),
  );
  const paint = seaworn(tone, AFLOAT);
  parts.add('wood', gridSurface(grid, { flip: side < 0 }), paint);
  const rim: [number, number][] = [
    ...Array.from({ length: n }, (_, i) => [i, 0] as [number, number]),
    ...Array.from({ length: m }, (_, k) => [n, k] as [number, number]),
    ...Array.from({ length: n }, (_, i) => [n - i, m] as [number, number]),
    ...Array.from({ length: m }, (_, k) => [0, m - k] as [number, number]),
  ];
  const [outer, inner] = [
    rim.map(([i, k]) => spot(i, k, low)),
    rim.map(([i, k]) => spot(i, k, high)),
  ];
  parts.add(
    'wood',
    gridSurface([outer, inner], { closed: true, flip: side > 0 }),
    seaworn(shade(tone, 0.6), AFLOAT),
  );
  // Big stitches over its edge, made by somebody in a hurry.
  rim.forEach(([i, k], index) => {
    if ((i === 0 || i === n) && (k === 0 || k === m)) return;
    if (i === 0 || i === n ? k % 2 === 0 : i % 2 === 0) return;
    const [u, v] = [Math.sign(i - n / 2), Math.sign(k - m / 2)];
    const isEnd = i === 0 || i === n;
    // Meters from the edge outward, as a share of the boat and of the way around it.
    const at = (meters: number, out: number): Vector3 =>
      besideSkin(
        lerp(t[0], t[1], i / n) + (isEnd ? (u * meters) / 4.2 : 0.0012),
        lerp(s[0], s[1], k / m) + (isEnd ? 0.008 : v * meters),
        side,
        out,
      );
    const line = [
      at(-0.028, high - 0.002),
      at(-0.008, high + 0.007),
      at(0.012, high + 0.002),
      at(0.036, BOARD * 0.7),
    ];
    parts.add('rope', tube(line, 0.0068, 5), index % 4 === 1 ? SEA.rope : SEA.oldRope);
  });
}

/** The oar below the cover: its height at its blade, and how it rises toward the bow. */
const RIDGE = { low: 0.386, rise: 0.151 };

/** Old canvas over the bow half, with an oar below it as a ridge, so that rain runs off. */
function addCover(parts: PartBin): void {
  const [aft, fore] = [0.02, 1.74];
  const last = 24;
  const rows = Array.from({ length: last + 1 }, (_, i) => {
    const share = i / last;
    const z = lerp(aft, fore, share);
    const { t } = placeOnSkin(z, 9);
    const edge = edgeAt(z);
    const wale = Math.abs(besideSkin(t, 1, 1, BOARD * 0.5 + 0.02).x) + 0.0235;
    const ridge = RIDGE.low + RIDGE.rise * (z + 0.42) + 0.023;
    // Between two ties, the hem hangs lower.
    const hem = 0.1 - 0.022 * Math.cos(share * Math.PI * 6);
    const across: [number, number][] = [
      [wale + 0.004, edge - hem],
      [wale + 0.006, edge - 0.015],
      [wale - 0.01, edge + 0.0165],
      [wale * 0.62, lerp(ridge, edge + 0.016, 0.62) - 0.02],
      [wale * 0.28, lerp(ridge, edge + 0.016, 0.28) - 0.012],
      [0, ridge],
    ];
    const half = across.map(([x, y]) => v3(-x, y, z));
    return [
      ...half,
      ...across
        .slice(0, -1)
        .toReversed()
        .map(([x, y]) => v3(x, y, z)),
    ];
  });
  const cloth = blend(PALETTE.canvas, PALETTE.webbing, 0.22);
  const seam = (z: number): number => 1 - 0.22 * Math.exp(-(((z - 0.98) / 0.03) ** 2));
  parts.add('cloth', gridSurface(rows, { flip: true }), (p, n) =>
    blend(
      shade(cloth, (0.84 + 0.2 * Math.max(0, n.y)) * seam(p.z)),
      SEA.salt,
      0.25 * smoothstep(0.4, 1, n.y),
    ),
  );
  // Its hem is turned over a cord that shows at the open end.
  parts.add(
    'rope',
    tube(
      rows[0]!.map((p) => p.clone().add(v3(0, 0.002, -0.004))),
      0.011,
      6,
    ),
    SEA.oldRope,
  );
  const mend = rows
    .slice(8, 14)
    .map((row) => row.slice(1, 5).map((p, k) => p.clone().add(v3(k === 0 ? -0.003 : 0, 0.005, 0))));
  parts.add('cloth', gridSurface(mend, { flip: true }), blend(PALETTE.ink, PALETTE.canvas, 0.55));
  // Cords under the boat hold it down against the wind.
  for (const i of [8, 16])
    for (const side of [1, -1] as const) {
      const p = rows[i]![side < 0 ? 0 : rows[i]!.length - 1]!;
      const { t } = placeOnSkin(p.z, p.y);
      const line = [0, 1, 2, 3, 4].map((k) => {
        const s = lerp(placeOnSkin(p.z, p.y).s, 0.3, k / 4);
        return besideSkin(t, s, side, BOARD + 0.006);
      });
      parts.add('rope', tube([p.clone().add(v3(0, 0.02, 0)), ...line], 0.0075, 5), SEA.oldRope);
    }
}

const spare: Owner = (parts) => {
  const { board } = TONES;
  const look: HullLook = {
    sheer: blend(PALETTE.shell, SEA.chalk, 0.5),
    transom: shade(board, 1.15),
    // Nobody has scraped off the weed below the water for a year.
    strakes: [
      SEA.weed,
      blend(board, SEA.weed, 0.5),
      blend(board, PALETTE.ballast, 0.35),
      blend(board, SEA.chalk, 0.32),
    ],
    age: 0.9,
  };
  addHull(parts, look, 1);
  patch(parts, -1, [0.22, 0.37], [0.68, 0.93], blend(TONES.thwart, PALETTE.canvas, 0.35));
  patch(parts, 1, [0.4, 0.56], [0.66, 0.9], SEA.magnesium);
  addCover(parts);
  const ridge = (z: number): Vector3 => v3(0, RIDGE.low + RIDGE.rise * (z + 0.42), z);
  oar(parts, { grip: ridge(1.8), tip: ridge(-0.42), blade: [0.5, 0.12], collar: null });
  const [grip, tip] = [v3(-0.3, ON_THWART, 0.02), v3(-0.02, ON_THWART, -2.12)];
  oar(parts, { grip, tip, tone: SEA.oldBamboo, blade: [0.56, 0.13], collar: 0.55 });
  for (const side of [1, -1] as const) rowlock(parts, ROWLOCK, side);
  bailer(parts, v3(0.2, SOLE, -1.25), 0.4);
};

export const OWNERS: readonly Owner[] = [cutter, diver, family, spare];
