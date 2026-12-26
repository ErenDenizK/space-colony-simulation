/** One bay: tank, net, spars, boom, and floats, and the loops of rope that hold it to the next one. */
import { type BufferGeometry, type Color, Vector3 } from 'three';
import { blend, PALETTE, shade } from '../../kit/palette';
import {
  hanging,
  helix,
  layRope,
  SEA,
  type SeaPlace,
  seaworn,
  smooth,
  tube,
  weedTuft,
  wetUpTo,
} from '../../kit/sea';
import { gridSurface, lerp, type Paint, type PartBin, smoothstep } from '../../kit/shapes';
import { bamboo, bind, bindOval, stud, thickCloth, UP, v3, wheel } from '../raft-stand/pieces';
import { addNet } from './net';
import { BOOM, FLOAT, SPAR, TANK } from './plan';

export interface Bay {
  /** From 0 at -x to 2 at +x. */
  bay: number;
  isWorn: boolean;
  place: SeaPlace;
}

/** Middle of each bay. */
export const BAYS = [-4.7, 0, 4.7] as const;
const X = v3(1, 0, 0);

/** The bay that has lost a float, and which of them. */
const LOST = { bay: 2, float: 1 };
export const hasLost = ({ bay, isWorn }: Bay): boolean => isWorn && bay === LOST.bay;

/** How far the boom hangs down at x where nothing carries it any more. */
export const sagAt = (bay: Bay, x: number): number =>
  hasLost(bay) ? 0.3 * smoothstep(-0.7, 2.2, x) ** 1.3 : 0;

const boomAt = (bay: Bay, x: number): Vector3 => v3(x, BOOM.y - sagAt(bay, x), BOOM.z);

const COATS: readonly (readonly [coat: Color, band: Color])[] = [
  [blend(PALETTE.shell, PALETTE.steel, 0.35), PALETTE.accent],
  [blend(PALETTE.canvas, PALETTE.steel, 0.45), PALETTE.clay],
  [blend(PALETTE.shell, PALETTE.canvas, 0.2), PALETTE.canvas],
];

const onTank = (x: number, angle: number, lift = 0): Vector3 =>
  v3(
    x,
    TANK.y + Math.sin(angle) * (TANK.radius + lift),
    TANK.z + Math.cos(angle) * (TANK.radius + lift),
  );

const painted = (paint: Paint, p: Vector3, n: Vector3, i: number): Color =>
  typeof paint === 'function' ? paint(p, n, i) : paint;

/** The ship's own coat, with the band that once said what was in it. */
function coatOf({ bay, isWorn, place }: Bay): Paint {
  const [coat, band] = COATS[(bay + (isWorn ? 1 : 0)) % COATS.length]!;
  const faded = isWorn ? blend(coat, PALETTE.steel, 0.3) : coat;
  const stripe = isWorn ? blend(band, coat, 0.35) : band;
  const isBand = (x: number): boolean => x > 0.98 && x < 1.4;
  return (p, n, i) => painted(seaworn(isBand(p.x) ? stripe : faded, place), p, n, i);
}

/** Lets what lies on the tank shade as the tank does, however roughly it is built. */
function hugging(geometry: BufferGeometry): BufferGeometry {
  const { position, normal } = geometry.attributes;
  for (let i = 0; i < position!.count; i += 1) {
    const out = v3(0, position!.getY(i) - TANK.y, position!.getZ(i) - TANK.z).normalize();
    normal!.setXYZ(i, out.x, out.y, out.z);
  }
  return geometry;
}

/** Sides of a tank, and of the straps on it: with equal sides, neither comes through the other. */
const SIDES = 22;

/** How far a patch lies above the smooth steel, so that no corner of the steel comes through. */
const LIES = 0.012;

/**
 * Where the coat has come off. Without oxygen the steel below does not rust: it goes dull and dark, and a
 * pale crust creeps in from the edge of the paint.
 */
function addBare(parts: PartBin, bay: Bay): void {
  const spots = [
    { x: -1.32, angle: 0.42, long: 0.3, high: 0.3 },
    { x: 0.52, angle: 2.75, long: 0.42, high: 0.26 },
    ...(bay.isWorn
      ? [
          { x: 0.35, angle: 0.78, long: 0.5, high: 0.33 },
          { x: -0.85, angle: 2.45, long: 0.44, high: 0.33 },
        ]
      : []),
  ];
  spots.forEach((spot, k) => {
    const shift = Math.sin(bay.bay * 5.1 + k * 2.3);
    const sides = 16;
    const ring = (share: number, lift: number, creep = 0): Vector3[] =>
      Array.from({ length: sides }, (_, i) => {
        const turn = (i / sides) * Math.PI * 2;
        const lobes =
          1 +
          0.16 * Math.sin(turn * 3 + k + bay.bay) +
          0.1 * Math.sin(turn * 5 + k * 2) +
          creep * Math.sin(turn * 4 + k);
        return onTank(
          spot.x + shift * 0.16 + Math.cos(turn) * spot.long * lobes * share,
          spot.angle + 0.14 * shift + (Math.sin(turn) * spot.high * lobes * share) / TANK.radius,
          lift,
        );
      });
    // The steel is bent, so a patch needs some rings to lie close to it.
    const skin = (rings: Vector3[][]) => hugging(gridSurface(rings, { closed: true }));
    // The crust creeps in unevenly.
    const crust = [ring(1.07, LIES, 0.05), ring(0.93, LIES)];
    parts.add('steel', skin(crust), shade(blend(SEA.carbonate, SEA.steel, 0.2), 0.8));
    const steel = [0.98, 0.65, 0.33, 0.001].map((share) => ring(share, LIES + 0.002));
    parts.add('steel', skin(steel), shade(SEA.steel, 1.6));
  });
}

function addTank(parts: PartBin, bay: Bay): void {
  const { half, radius } = TANK;
  const middle = v3(0, TANK.y, TANK.z);
  const domes = [0.985, 0.9, 0.7, 0.42, 0.1];
  const dome = domes.map(
    (share, i) => [radius * share, half - 0.27 + [0.03, 0.12, 0.2, 0.25, 0.27][i]!] as const,
  );
  const body = [-1.85, 0.96, 1.0, 1.38, 1.42, 1.85].map((x) => [radius, x] as const);
  const outline = [...dome.map(([r, x]) => [r, -x] as const).toReversed(), ...body, ...dome];
  const paint = coatOf(bay);
  parts.add('steel', wheel(outline, middle, X, SIDES), paint);
  const lid = [
    [0.11, 0],
    [0.11, 0.05],
    [0.15, 0.055],
    [0.15, 0.085],
    [0.09, 0.1],
    [0.01, 0.105],
  ] as const;
  const up = v3(0, 1, 0.35).normalize();
  const hatch = middle
    .clone()
    .add(v3(-0.95, 0, 0))
    .addScaledVector(up, radius - 0.012);
  parts.add('steel', wheel(lid, hatch, up, 14), paint);
  // A lug at each end, by which a crane once held it.
  const lug = [
    [0.075, -0.06],
    [0.07, 0.03],
    [0.045, 0.055],
    [0.005, 0.06],
  ] as const;
  for (const side of [-1, 1])
    parts.add('steel', wheel(lug, v3(side * half, TANK.y, TANK.z), v3(side, 0, 0), 12), paint);
  addBare(parts, bay);
  addStraps(parts, bay);
}

/** Cargo straps of the ship hold the spars on the tank. They are sewn shut, since no buckle was left. */
function addStraps(parts: PartBin, { place }: Bay): void {
  const webbing = seaworn(blend(PALETTE.webbing, PALETTE.canvas, 0.25), place);
  const r = TANK.radius;
  for (const x of SPAR.at)
    parts.add(
      'rope',
      wheel(
        [
          [r - 0.002, -0.045],
          [r + 0.012, -0.04],
          [r + 0.012, 0.04],
          [r - 0.002, 0.045],
        ],
        v3(x + 0.001, TANK.y, TANK.z),
        X,
        SIDES,
      ),
      webbing,
    );
}

function addSpars(parts: PartBin, bay: Bay): void {
  const top = TANK.y + TANK.radius + 0.012 + SPAR.radius;
  SPAR.at.forEach((x, i) => {
    const boom = boomAt(bay, x);
    const over = boom.clone().add(v3(0, BOOM.radius + SPAR.radius, 0));
    const from = v3(x, top, TANK.z);
    const way = over.clone().sub(from).normalize();
    const isNew = !bay.isWorn && bay.bay === 1 && i === 2;
    const tone = isNew
      ? SEA.bamboo
      : shade(SEA.oldBamboo, lerp(0.85, 1.08, (i * 0.37 + bay.bay * 0.61) % 1));
    const ends = [
      from.clone().addScaledVector(way, -0.26),
      over.clone().addScaledVector(way, 0.2),
    ] as const;
    bamboo(parts, ...ends, { radius: SPAR.radius, tone, step: 0.8, sides: 7 }, bay.place);
    // Turns around spar and strap, and around spar and boom.
    for (const side of [-1, 1]) {
      bind(
        parts,
        {
          center: from.clone().add(v3(side * 0.012, 0, side * 0.075)),
          axis: way,
          radius: SPAR.radius,
          turns: 2,
        },
        { radius: 0.014 },
      );
      bindOval(
        parts,
        boom.clone().add(v3(0, SPAR.radius, 0)),
        v3(1, 0, side * 0.9).normalize(),
        { up: BOOM.radius + SPAR.radius, side: 0.14, top: 0.05 },
        { radius: 0.0125, turns: 2, color: SEA.oldRope },
      );
    }
  });
}

/** Room that both poles of the boom take. */
export const PAIR = { up: BOOM.radius * 1.05, side: BOOM.radius * 2.05 };

/** Two poles side by side, because one long enough does not grow. Their joints lie apart. */
function addBoom(parts: PartBin, bay: Bay): void {
  const stations = [-BOOM.half, -0.8, 0.5, 1.45, BOOM.half];
  for (const beside of [-1, 1]) {
    const tone = shade(blend(SEA.oldBamboo, SEA.bamboo, beside > 0 ? 0.35 : 0.05), 0.95);
    for (let i = 1; i < stations.length; i += 1) {
      const [a, b] = [stations[i - 1]!, stations[i]!].map((x) =>
        boomAt(bay, x).add(v3(0, 0, beside * BOOM.radius * 0.98)),
      ) as [Vector3, Vector3];
      if (!hasLost(bay) && i > 1) break;
      const end = hasLost(bay) ? b : v3(BOOM.half, a.y, a.z);
      bamboo(parts, a, end, { radius: BOOM.radius, tone, step: 0.85, sides: 8 }, bay.place);
    }
  }
  for (const x of [-2.12, -0.62, 0.62, 2.12])
    bindOval(parts, boomAt(bay, x), X, PAIR, { radius: 0.0145, turns: 2 });
}

/** A float is two halves, cast in the same mold and bolted at their rims. */
function addFloat(parts: PartBin, bay: Bay, x: number): void {
  const { radius: r, y } = FLOAT;
  const metal = seaworn(shade(SEA.magnesium, 0.97), bay.place, { chalks: true });
  const at = v3(x, y - sagAt(bay, x), BOOM.z);
  const half = [0.05, 0.5, 0.86, 1].map(
    (s) => [r * s, -Math.sqrt(1 - s * s) * r * 0.98 - 0.02] as const,
  );
  const rim = [
    [r + 0.045, -0.02],
    [r + 0.045, 0.02],
  ] as const;
  const outline = [...half, ...rim, ...half.map(([a, b]) => [a, -b] as const).toReversed()];
  parts.add('cast', wheel(outline, at, X, 14), metal);
  for (const angle of [0.6, 1.5]) {
    const side = -1;
    const out = r + 0.022;
    const spot = v3(side * 0.02, Math.sin(angle) * out, Math.cos(angle) * out);
    stud(parts, at.clone().add(spot), v3(side, 0, 0), 0.012);
  }
  // Slings go around float and boom.
  for (const side of [-1, 1]) {
    const loop = Array.from({ length: 13 }, (_, i) => {
      const angle = (i / 12) * Math.PI * 2;
      const [s, c] = [Math.sin(angle), Math.cos(angle)];
      const wide = lerp(r * 0.985, 0.13, smoothstep(0.35, 0.95, s));
      return at
        .clone()
        .add(
          v3(
            side * lerp(0.09, 0.06, smoothstep(0, 1, s)),
            0.062 + s * (r + 0.058 + 0.045),
            c * wide,
          ),
        );
    });
    parts.add('rope', tube(loop, 0.017, 3), side > 0 ? SEA.rope : SEA.oldRope);
  }
}

/** What is left where a float broke loose: a sling that hangs open, and its two chafed ends. */
function addLostSling(parts: PartBin, bay: Bay, x: number, random: () => number): void {
  const top = boomAt(bay, x);
  bindOval(parts, top, X, PAIR, { radius: 0.015, turns: 4, color: SEA.oldRope });
  for (const [side, long] of [
    [-1, 0.5],
    [1, 0.32],
  ] as const) {
    const start = top.clone().add(v3(side * 0.03, -0.02, side * 0.115));
    const line = [
      start,
      start.clone().add(v3(side * 0.02, -long * 0.5, side * 0.02)),
      start.clone().add(v3(side * 0.07, -long, side * 0.05)),
    ];
    layRope(parts, smooth(line, 4), { radius: 0.015, color: SEA.oldRope });
  }
  weedTuft(
    parts,
    { root: top.clone().add(v3(0.3, -0.05, 0)), length: 0.4, count: 7, spread: 0.12 },
    random,
  );
}

/** A ring of thick rope through both lugs. It has room to work, so neither of them breaks. */
function addLinks(parts: PartBin, bay: Bay): void {
  if (bay.bay === 2) return;
  const gap = (BAYS[1] - BAYS[0]) / 2;
  const ring = (center: Vector3, long: number, wide: number, thick: number, tilt: number): void => {
    const path = Array.from({ length: 15 }, (_, i) => {
      const angle = (i / 14) * Math.PI * 2;
      const [c, s] = [Math.cos(angle), Math.sin(angle)];
      return center
        .clone()
        .add(
          v3(
            Math.sign(c) * Math.abs(c) ** 0.7 * long,
            s * wide * Math.sin(tilt),
            s * wide * Math.cos(tilt),
          ),
        );
    });
    layRope(parts, path, { radius: thick, color: thick > 0.03 ? SEA.rope : SEA.oldRope });
  };
  const tank = v3(gap, TANK.y, TANK.z);
  ring(tank, 0.27, 0.115, 0.034, 0.2);
  ring(v3(gap, BOOM.y, BOOM.z), 0.3, 0.145, 0.024, 0.15);
}

/** Lines to anchors before it and to the raft behind it. They go down where no boat can cut them. */
function addMooring(parts: PartBin, bay: Bay, random: () => number): void {
  if (bay.bay === 1) return;
  const side = bay.bay === 0 ? -1 : 1;
  const x = side * 1.9;
  const front = v3(x, TANK.y + 0.3, TANK.z + TANK.radius * 0.84);
  const wet = wetUpTo(bay.place) - 0.12;
  for (const [from, to] of [
    [front, front.clone().add(v3(side * 0.12, -1.9, 0.7))],
    [boomAt(bay, x).add(v3(0, 0.02, -0.1)), v3(x - side * 0.4, -1.4, BOOM.z - 1.15)],
  ] as const) {
    layRope(parts, hanging(from, to, 0.06, 6), { radius: 0.022, wetBelow: wet });
    weedTuft(
      parts,
      { root: from.clone().lerp(to, 0.25), length: 0.3, count: 5, spread: 0.04 },
      random,
    );
  }
  const ring = helix({ start: front, axis: X, radius: 0.05, turns: 1, pitch: 0, steps: 12 });
  parts.add('cast', tube(ring, 0.014, 6), SEA.magnesium);
}

/** Bamboo with a rag, so that a boat finds the end of the bar in a sea of white heads. */
function addMark(parts: PartBin, bay: Bay): void {
  const x = -1.9 - SPAR.radius - 0.032;
  const foot = v3(x, 0.05, TANK.z - TANK.radius - 0.05);
  const top = v3(x - 0.16, 2.05, foot.z - 0.05);
  bamboo(parts, foot, top, { radius: 0.026, tone: SEA.bamboo, step: 0.42 }, bay.place);
  bind(
    parts,
    { center: v3(x + 0.028, 0.5, foot.z), axis: v3(0.3, 1, 0.3), radius: 0.07, turns: 3 },
    { radius: 0.011 },
  );
  const rows = Array.from({ length: 9 }, (_, i) => {
    const t = i / 8;
    return [0, 0.5, 1].map((u) => {
      const flies = v3(0.05 * Math.sin(t * 6 + u), -0.1 * t - 0.05 * Math.sin(t * 5), -0.52 * t);
      return top
        .clone()
        .add(v3(0.012, -0.05 - u * lerp(0.36, 0.26, t), -0.018))
        .add(flies);
    });
  });
  parts.add('cloth', thickCloth(rows, 0.01), blend(PALETTE.wool, PALETTE.canvas, 0.12));
  for (const high of [0.07, 0.38])
    bind(
      parts,
      {
        center: top.clone().add(v3(0.16 * high * 0.5, -high, 0)),
        axis: UP,
        radius: 0.026,
        turns: 3,
      },
      { radius: 0.006 },
    );
}

/** Weed that has taken hold on a tank. It clings to the steel, since the water runs off along it. */
function addGrowth(parts: PartBin, bay: Bay, random: () => number): void {
  const count = bay.isWorn ? 26 : 9;
  const lift = 0.026;
  for (let i = 0; i < count; i += 1) {
    const isBehind = i % 2 === 1;
    const x = lerp(-1.75, 1.75, (i + random() * 0.8) / count);
    const from = lerp(0.35, bay.isWorn ? 1.15 : 0.6, random());
    for (let k = 0; k < 3; k += 1) {
      const shift = (k - 1) * 0.06 + 0.04 * random();
      const [wide, long] = [lerp(0.022, 0.04, random()), lerp(0.8, 1.3, random())];
      const rows = [0, 0.35, 0.7, 1].map((t) => {
        const angle = from - t * long;
        const half = wide * (t === 0 ? 0.35 : 1.1 - 0.8 * t);
        const middle = x + shift * (0.3 + t) + 0.02 * Math.sin(t * 5 + i);
        return [-half, half].map((out) =>
          onTank(middle + out, isBehind ? Math.PI - angle : angle, t === 0 ? 0.004 : lift),
        );
      });
      const tone = shade(
        blend(PALETTE.leafDark, PALETTE.webbing, 0.25 + 0.2 * random()),
        lerp(0.5, 0.85, random()),
      );
      parts.add('rope', hugging(gridSurface(rows, { flip: !isBehind })), tone);
    }
  }
}

export function addBay(parts: PartBin, bay: Bay, random: () => number): void {
  addTank(parts, bay);
  addNet(parts, bay, random);
  addSpars(parts, bay);
  addBoom(parts, bay);
  FLOAT.at.forEach((x, i) => {
    if (hasLost(bay) && i === LOST.float) addLostSling(parts, bay, x, random);
    else addFloat(parts, bay, x);
  });
  addLinks(parts, bay);
  addMooring(parts, bay, random);
  addGrowth(parts, bay, random);
  if (bay.bay === 0 && !bay.isWorn) addMark(parts, bay);
}
