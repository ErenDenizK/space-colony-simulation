import { Vector3 } from 'three';
import { evenlyAround } from '../../objects/src/kit/hard-parts';
import { hexagon } from '../../objects/src/kit/hard-space';
import { PALETTE, shade } from '../../objects/src/kit/palette';
import { clamp01, gridSurface, lerp, type PartBin, smoothstep } from '../../objects/src/kit/shapes';
import { type Spot, stitches } from '../../objects/src/kit/soft-parts';
import { thinTube, v } from '../power-kit/plain';

export const ROTOR_RADIUS = 14;
/** Where the cloth begins and ends, from the axis, in meters. */
const CLOTH = { from: 1.55, to: 13.86 } as const;
const BAYS = 11;
const BAY = (CLOTH.to - CLOTH.from) / BAYS;
/** Where the stays from the sprit take hold: at the fifth strap. */
export const STAY_AT = CLOTH.from + BAY * 5;

/** 0 at a strap, then swelling steeply and flattening: how pressed cloth leaves it. */
const leave = (share: number): number => Math.sqrt(1 - (1 - clamp01(share)) ** 2);

/** Width of the blade, in meters. It is widest where the wind has a short lever but much room. */
function chord(r: number): number {
  const root = lerp(0.62, 2.65, smoothstep(1.3, 3.9, r));
  const taper = lerp(1, 0.37, clamp01((r - 3.6) / (ROTOR_RADIUS - 3.6)) ** 0.85);
  return root * taper * (r > 13.2 ? Math.sqrt(1 - 0.72 * ((r - 13.2) / 0.8) ** 2) : 1);
}

/** Thickness as a share of the width: a round sleeve at the root, a thin wing outside. */
const slimness = (r: number): number =>
  lerp(0.82, 0.2, smoothstep(1.4, 3.4, r)) - 0.07 * smoothstep(3.4, 12, r);

/** Turn of the section out of the plane of the rotor, in radians. */
const twist = (r: number): number => lerp(0.56, 0.05, clamp01((r - 1.2) / 12.8) ** 0.62);

/**
 * Middle of the leading spar. The blade leans into the wind at the root, and the wind bends its
 * outer half back. Its tip trails, as a feather does.
 */
export function spar(r: number): Vector3 {
  const out = clamp01((r - 1) / 13);
  return v(0.16 - 0.95 * out ** 2.3, r, 0.95 * out - 1.0 * out ** 2.1);
}

/** Half thickness of a wing of unit width, blunt in front. */
const wing = (x: number): number =>
  1.477 * Math.sqrt(x) - 0.35 * x - 2.05 * x ** 2 + 1.42 * x ** 3 - 0.497 * x ** 4;

interface Section {
  /** From the leading edge (0) over the back (0.5 is the trailing edge) and along the face. */
  at: (t: number, lift?: number) => Vector3;
}

function section(r: number, rib: number): Section {
  const f = rib - Math.floor(rib);
  // The cloth lies flat below the strap, and swells from its edge.
  const puff = leave((Math.min(f, 1 - f) - 0.05) / 0.38);
  const bow = 4 * f * (1 - f);
  const c = chord(r);
  const angle = twist(r);
  // From the trailing to the leading edge, and out of the face into the wind.
  const forward = v(Math.cos(angle), 0, Math.sin(angle));
  const face = v(-Math.sin(angle), 0, Math.cos(angle));
  const middle = spar(r);
  const at = (t: number, lift = 0): Vector3 => {
    const angleAround = t * Math.PI * 2;
    const x = 0.5 - 0.5 * Math.cos(angleAround);
    const side = t <= 0.5 ? -1 : 1;
    const half = slimness(r) * wing(x) * c * 0.98 + 0.012;
    // Between two straps the skin swells, most of all where it is broad and flat.
    const swell = 0.055 * puff * Math.sin(Math.PI * clamp01(x * 1.04)) ** 0.5;
    const camber = -0.045 * c * Math.sin(Math.PI * x) * smoothstep(2, 4, r);
    // Pulled at the straps only, the trailing edge hollows out between them.
    const behind = (x * c - 0.24 * c) * (1 - 0.055 * bow * smoothstep(0.5, 1, x));
    return middle
      .clone()
      .addScaledVector(forward, -behind)
      .addScaledVector(face, camber + side * (half + swell + lift));
  };
  return { at };
}

const AROUND = 20;
/** Closer together at the leading edge, where the skin turns. */
const around = Array.from({ length: AROUND }, (_, i) => {
  const e = (i / AROUND) * 2 - 1;
  return 0.5 + 0.5 * Math.sign(e) * Math.abs(e) ** 0.86;
});

const radiusAt = (rib: number): number => CLOTH.from + rib * BAY;

/** One soft wing: an inflated skin on a spar, pressed by a strap at each batten. Points to +y. */
export function addBlade(parts: PartBin, turn: (p: Vector3) => Vector3, index: number): void {
  const inBay = [0, 0.05, 0.12, 0.3, 0.7, 0.88, 0.95];
  const ribs = [
    ...Array.from({ length: BAYS }, (_, bay) => inBay.map((f) => bay + f)).flat(),
    BAYS,
  ];
  const surface = (rib: number, t: number, lift = 0): Vector3 =>
    turn(section(radiusAt(rib), rib).at(t, lift));
  parts.add(
    'canvas',
    gridSurface(
      ribs.map((rib) => around.map((t) => surface(rib, t))),
      { closed: true },
    ),
    (_p, _n, i) => {
      const rib = ribs[Math.floor(i / AROUND)]!;
      const f = Math.min(rib % 1, 1 - (rib % 1));
      return shade(PALETTE.canvas, 1 - 0.16 * Math.exp(-f / 0.05));
    },
  );
  // Grit wears cloth away, so the leading edge wears a strip of dark rubber.
  const strip = [0.93, 0.955, 0.98, 1, 1.02, 1.045, 1.07];
  parts.add(
    'hard',
    gridSurface(
      ribs.map((rib) => strip.map((t) => surface(Math.min(rib, BAYS - 1e-6), t % 1, 0.006))),
    ),
    shade(PALETTE.shellDark, 0.8),
  );
  for (let rib = 0; rib <= BAYS; rib += 1) {
    const width = rib === 0 || rib === BAYS ? 0.13 : 0.085;
    // Webbing with its two edges, all around. It lies in the crease that it presses.
    const edge = (width / 2 / BAY) * (rib === BAYS ? 0.6 : 1);
    const band = [
      [-edge, -0.006],
      [-edge, 0.012],
      [edge, 0.012],
      [edge, -0.006],
    ].map(([shift, lift]) =>
      Array.from({ length: 21 }, (_, i) => {
        const at = section(radiusAt(rib + shift!), rib).at((i / 20) % 1, lift);
        return turn(at);
      }),
    );
    parts.add('canvas', gridSurface(band), PALETTE.webbing);
    // The batten reaches out behind the cloth, where a cord hooks on to reef the blade.
    if (rib === 0 || rib === BAYS) continue;
    const tail = surface(rib, 0.5);
    const before = surface(rib, 0.42);
    const back = tail.clone().sub(before).normalize();
    parts.add(
      'hard',
      thinTube([before, tail.clone().addScaledVector(back, 0.1)], 0.02, 7),
      PALETTE.shellDark,
    );
  }
  // One line runs along all battens. Pulled in, it folds the blade before a storm.
  const reef = Array.from({ length: BAYS - 1 }, (_, i) => {
    const tail = surface(i + 1, 0.5);
    return tail.addScaledVector(
      tail
        .clone()
        .sub(surface(i + 1, 0.42))
        .normalize(),
      0.085,
    );
  });
  parts.add('canvas', thinTube(reef, 0.011, 5), PALETTE.rope);
  addRoot(parts, turn);
  if (index === 1) addPatch(parts, surface);
}

/** The spar shows between the hub and the cloth, in the bolted sleeve of the family. */
function addRoot(parts: PartBin, turn: (p: Vector3) => Vector3): void {
  const tube = [0.55, 1.1, 1.75].map((r) => turn(spar(r)));
  parts.add('hard', thinTube(tube, 0.17, 20), PALETTE.shellDark);
  const sleeve = [0.7, 1.12].map((r) => turn(spar(r)));
  parts.add('hard', thinTube(sleeve, 0.215, 20), PALETTE.fitting);
  const along = sleeve[1]!.clone().sub(sleeve[0]!).normalize();
  for (const share of [0.22, 0.78]) {
    const at = sleeve[0]!.clone().lerp(sleeve[1]!, share);
    for (const { x, y } of evenlyAround(0.4, 0.4, 0.2, 0.22)) {
      const out = turn(v(x, 0, y)).normalize();
      out.addScaledVector(along, -out.dot(along)).normalize();
      parts.add(
        'fittings',
        hexagon(at.clone().addScaledVector(out, 0.21), out, 0.032, 0.03),
        PALETTE.steel,
      );
    }
  }
}

/** Something tore here once. The piece of cloth came from another bale. */
function addPatch(
  parts: PartBin,
  surface: (rib: number, t: number, lift?: number) => Vector3,
): void {
  const at = (a: number, b: number, lift: number): Vector3 =>
    surface(lerp(6.2, 6.78, a), lerp(0.66, 0.8, b), lift);
  const steps = Array.from({ length: 7 }, (_, i) => i / 6);
  parts.add(
    'canvas',
    gridSurface(steps.map((a) => steps.map((b) => at(a, b, 0.008)))),
    shade(PALETTE.ballast, 1.06),
  );
  const m = 0.06;
  const corners = [
    [m, m],
    [1 - m, m],
    [1 - m, 1 - m],
    [m, 1 - m],
    [m, m],
  ] as const;
  corners.slice(1).forEach(([a, b], i) => {
    const [a0, b0] = corners[i]!;
    const path = steps.map((s): Spot => {
      const point = at(lerp(a0, a, s), lerp(b0, b, s), 0.009);
      return {
        point,
        normal: at(lerp(a0, a, s), lerp(b0, b, s), 0.1)
          .sub(point)
          .normalize(),
      };
    });
    stitches(parts, path, { lengthMeters: 0.03, spacingMeters: 0.055 });
  });
}
