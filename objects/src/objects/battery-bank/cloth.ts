import type { Color, Vector3 } from 'three';
import { sandbag } from '../../../../buildings/hall-parts/ground';
import { zigzag } from '../../../../buildings/hall-parts/skin';
import type { Footing } from '../../contract';
import { lampStrip } from '../../kit/hard-parts';
import { blend, PALETTE, shade } from '../../kit/palette';
import { gridSurface, lerp, loftLoops, type PartBin, rod, rope, softBox } from '../../kit/shapes';
import { type Spot, stitches } from '../../kit/soft-parts';
import { type BankForm, CELL, depthOf, ROOF, SCREEN, v } from './form';

/** The cloth that is doubled where straps rub and sand flies: undyed, but thicker and darker. */
const DOUBLED = blend(PALETTE.ballast, PALETTE.canvasSoil, 0.45);
/** Soil that was pressed into a mold, paler than the soil around it. */
const BLOCK = blend(PALETTE.ballast, PALETTE.shellInside, 0.5);
/** The outer straps run this far inside the edge, as a share of the length. */
const EDGE = 0.02;
/** Width of the doubled cloth below a strap, in meters. */
const BAND = 0.34;

/** How far the free edge of the awning hangs down between two straps, in meters. */
const SAG = 0.2;
const hang = (f: number): number => 1 - (2 * f - 1) ** 2;

/** A light roof over the way along the doors. It ends before the coolers, which need the sky. */
export function addAwning(parts: PartBin, form: BankForm, footing: Footing): void {
  const straps = [EDGE, ...form.straps, 1 - EDGE];
  const long = form.right - form.left;
  const half = BAND / 2 / long;
  const ws = [0, 0.2, 0.55, 0.94, 1];
  const us = [0, 0.09, 0.25, 0.5, 0.75, 0.91, 1];
  /** Cloth hangs between two straps, most at its free edge, which hollows out. */
  const on = (i: number, f: number, w: number): Vector3 => {
    const u = lerp(straps[i]! + half, straps[i + 1]! - half, f);
    const free = 1 - Math.abs(2 * f - 1) ** 2.6;
    const { point } = form.awning(u, lerp(0.05 * free, 1, w));
    return point.add(v(0, -SAG * hang(f) * (1 - Math.min(1, w)) ** 0.7, 0));
  };
  for (let i = 0; i + 1 < straps.length; i += 1) {
    parts.add('canvas', gridSurface(ws.map((w) => us.map((f) => on(i, f, w)))), (_p, _n, index) =>
      shade(PALETTE.canvas, (index % us.length) % (us.length - 1) ? 1 : 0.88),
    );
    // A hem of doubled cloth hangs down in front and keeps the low sun off the doors.
    parts.add(
      'canvas',
      gridSurface(
        [0, 1].map((down) =>
          [-0.08, 0.09, 0.25, 0.5, 0.75, 0.91, 1.08].map((f) => {
            const free = Math.max(0, hang(f));
            const at = on(i, Math.min(1, Math.max(0, f)), 0);
            return at.add(
              v((f < 0 ? -0.5 : f > 1 ? 0.5 : 0) * BAND, -down * (0.34 - 0.14 * free), 0.015),
            );
          }),
        ),
        { flip: true },
      ),
      DOUBLED,
    );
  }
  for (const [i, u] of straps.entries()) {
    // It lies in the sewn surface instead of on top of it, edge to edge with the thin cloth.
    parts.add(
      'canvas',
      gridSurface(ws.map((w) => [-half, half].map((du) => form.awning(u + du, w).point))),
      DOUBLED,
    );
    const isEnd = i === 0 || i === straps.length - 1;
    const front = form.awning(u, 0).point;
    const aside = isEnd ? (i === 0 ? -0.25 : 0.25) : 0;
    const eye = peg(parts, footing, v(front.x + aside, 0, front.z + 0.72));
    const lifted = [1, 0.94, 0.42, 0].map((w) => {
      const { point, normal } = form.awning(u, w);
      return { point: point.addScaledVector(normal, 0.014), normal };
    });
    const out = v(0, 0.35, 1).normalize();
    strip(parts, [...lifted, { point: eye.clone().add(v(0, 0.02, 0)), normal: out }], {
      width: 0.08,
      color: shade(PALETTE.webbing, 0.8),
    });
    const grip = lifted.at(-1)!.point.clone().lerp(eye, 0.52);
    parts.add('fittings', softBox([0.13, 0.17, 0.05], grip.toArray(), 0), PALETTE.steel);
    parts.add(
      'hard',
      softBox([0.09, 0.1, 0.05], grip.add(v(0, 0, 0.045)).toArray(), 0),
      PALETTE.accent,
    );
  }
  addPoles(parts, form, straps);
}

/** A strap as one sheet along a path of places. It is only as thick as webbing is. */
function strip(
  parts: PartBin,
  path: readonly Spot[],
  { width, color }: { width: number; color: Color },
): void {
  const rows = path.map(({ point, normal }, i) => {
    const [before, after] = [path[Math.max(0, i - 1)]!, path[Math.min(path.length - 1, i + 1)]!];
    const side = after.point
      .clone()
      .sub(before.point)
      .cross(normal)
      .setLength(width / 2);
    const lifted = point.clone().addScaledVector(normal, 0.01);
    return [lifted.clone().sub(side), lifted.add(side)];
  });
  parts.add('canvas', gridSurface(rows), color);
}

/** A block of pressed soil that is sunk into the ground. `top` is the middle of its upper side. */
export function addBlock(
  parts: PartBin,
  top: Vector3,
  [wide, long]: readonly [number, number],
  deep: number,
  { turn = 0, splay = 0 } = {},
): void {
  const ring = (grow: number, y: number): Vector3[] =>
    [
      [1, -1],
      [-1, -1],
      [-1, 1],
      [1, 1],
    ].map(([x, z]) =>
      v(x! * (wide / 2 + grow), y, z! * (long / 2 + grow))
        .applyAxisAngle(v(0, 1, 0), turn)
        .add(v(top.x, 0, top.z)),
    );
  const rings = [ring(splay, -deep), ring(0, top.y - 0.03), ring(-0.03, top.y)];
  // The rim is worn pale. Three pieces keep it sharp.
  [1, 1.25].forEach((tone, i) =>
    parts.add('hard', loftLoops(rings.slice(i, i + 2), { orient: false }), shade(BLOCK, tone)),
  );
  parts.add(
    'hard',
    gridSurface([
      [rings[2]![0]!, rings[2]![1]!],
      [rings[2]![3]!, rings[2]![2]!],
    ]),
    BLOCK,
  );
}

/** A strap ends at a block that is sunk into the ground, with a ring on its top. */
function peg(parts: PartBin, footing: Footing, at: Vector3): Vector3 {
  const deep = depthOf(footing);
  const [wide, high] = footing === 'ice' ? [0.16, 0.14] : [0.3, footing === 'deck' ? 0.06 : 0.16];
  addBlock(parts, v(at.x, high, at.z), [wide, wide], deep, { turn: 0.2, splay: 0.04 });
  parts.add('hard', softBox([0.12, 0.05, 0.05], [at.x, high + 0.02, at.z], 0), PALETTE.fitting);
  return at.setY(high + 0.03);
}

/** A dark tube carries the ridge. In front, a strut pushes each strap up and out. */
function addPoles(parts: PartBin, form: BankForm, straps: readonly number[]): void {
  const ridge = Array.from({ length: 5 }, (_, i) =>
    form.awning(lerp(-0.016, 1.016, i / 4), 0.92).point.add(v(0, -0.06, 0)),
  );
  parts.add('hard', rope(ridge, 0.055, 7), PALETTE.shellDark);
  const posts = [...form.crates.map((x) => x - 0.72), form.crates.at(-1)! + 0.72];
  for (const [i, x] of posts.entries()) {
    if (i % 2 && i < posts.length - 1) continue;
    const head = form.awning(form.u(x), 0.92).point.add(v(0, -0.06, 0));
    parts.add('hard', rod(v(x, ROOF - 0.04, head.z), head, 0.036, 5), PALETTE.fitting);
  }
  for (const [i, u] of straps.entries()) {
    const tip = form.awning(u, 0.012).point.add(v(0, -0.04, 0));
    const heel = v(posts[i]! + (i === 0 || i === straps.length - 1 ? 0 : -0.14), ROOF - 0.3, 1.5);
    parts.add('hard', rod(tip, heel, 0.036, 5), PALETTE.fitting);
  }
}

/** Behind, every crate has a screen of its own against the wind. One is rolled up. */
export function addScreens(parts: PartBin, form: BankForm, footing: Footing): void {
  const { top, topZ } = SCREEN;
  parts.add(
    'hard',
    rod(v(form.left + 0.5, top + 0.02, topZ), v(form.right - 0.02, top + 0.02, topZ), 0.05, 10),
    PALETTE.shellDark,
  );
  for (const [i, x] of form.crates.entries()) {
    if (i === form.open) {
      addRoll(parts, x);
      continue;
    }
    addScreen(parts, form, i);
    const foot = form.screen(i, 0, 1).point;
    sandbag(parts, footing, {
      at: foot.add(v(0.05 * Math.sin(i * 4), 0, -0.02)).setY(0),
      out: v(0, 0, -1),
      length: 2.12,
      height: 0.36,
      depth: 0.54,
      seed: i * 1.7 + 2,
      color: shade(DOUBLED, 0.9),
    });
    // Where the ground falls away, a row of bags below carries the one that is seen.
    if (footing !== 'deck')
      parts.add('hard', softBox([2.04, 0.8, 0.4], [x, 0.1 - 0.4, foot.z], 0), shade(DOUBLED, 0.7));
    // Neighbors are laced to each other, and the slit between them lets air in.
    if (i + 1 < form.count && i + 1 !== form.open) {
      const holes = (crate: number, u: number, shift: number): Vector3[] =>
        Array.from({ length: 6 }, (_, k) => {
          const { point, normal } = form.screen(crate, u, 0.08 + (k + shift) * 0.14);
          return point.addScaledVector(normal, 0.03);
        });
      zigzag(parts, holes(i, 0.95, 0), holes(i + 1, -0.95, 0.5), { radius: 0.013 });
    }
  }
}

function addScreen(parts: PartBin, form: BankForm, crate: number): void {
  // A strap down the middle holds it, so it swells in two cushions.
  const swell = (u: number, w: number): number =>
    0.13 * (1 - Math.abs(2 * Math.abs(u) - 1) ** 2.6) * Math.min(1, 5 * w + 0.15, 2.4 * (1 - w)) +
    // Between two loops the upper edge slackens.
    0.02 * Math.cos(u * 10.5) * Math.exp(-w * 7);
  const on = (u: number, w: number, lift = 0): Spot => {
    const { point, normal } = form.screen(crate, u, w);
    return { point: point.addScaledVector(normal, swell(u, w) + lift), normal };
  };
  const us = [-1, -0.94, -0.78, -0.5, -0.22, -0.045];
  us.push(...us.map((u) => -u).reverse());
  const crease = (index: number): number => ([0, 5, 6, 11].includes(index % 12) ? 0.8 : 1);
  const sheet = (ws: readonly number[], lift: number): Vector3[][] =>
    ws.map((w) => us.map((u) => on(u, w, lift).point));
  parts.add('canvas', gridSurface(sheet([0, 0.08, 0.2, 0.36, 0.52, 0.62], 0)), (_p, _n, index) =>
    shade(PALETTE.canvas, (index % 12) % 11 ? 1 : 0.86),
  );
  // Flying sand wears the lower part, so it is doubled and can be changed.
  parts.add('canvas', gridSurface(sheet([0.62, 0.66, 0.78, 0.9, 1], 0)), (_p, _n, index) =>
    shade(DOUBLED, crease(index) - 0.05 * Math.floor(index / 12)),
  );
  const line = (w: number, lift: number): Spot[] => us.map((u) => on(u, w, lift));
  for (const w of [0.632, 0.655])
    stitches(parts, line(w, 0.002), { lengthMeters: 0.035, spacingMeters: 0.07, group: 'canvas' });
  for (const side of [-1, 1]) {
    const hem = [0, 0.1, 0.25, 0.45, 0.7, 1].map((w) => on(side * 0.995, w, 0.004).point);
    parts.add('canvas', rope(hem, 0.022, 6), PALETTE.rope);
  }
  parts.add(
    'canvas',
    gridSurface([0, 0.3, 0.65, 1].map((w) => [-0.045, 0.045].map((u) => on(u, w, 0.012).point))),
    shade(PALETTE.webbing, 0.8),
  );
  // Loops of webbing hang it on the rail.
  for (const u of [-0.9, -0.3, 0.3, 0.9]) {
    const { point, normal } = on(u, 0.09, 0.012);
    const [out, over] = [point.clone(), v(point.x, SCREEN.top + 0.085, SCREEN.topZ - 0.02)];
    strip(
      parts,
      [out, over].map((p) => ({ point: p, normal })),
      { width: 0.1, color: PALETTE.webbing },
    );
  }
  if (crate === 1) addPatch(parts, on);
}

/** A tear that somebody has mended with what was there. */
function addPatch(parts: PartBin, on: (u: number, w: number, lift?: number) => Spot): void {
  const [u0, u1, w0, w1] = [0.24, 0.72, 0.26, 0.45];
  parts.add(
    'canvas',
    gridSurface(
      [w0, (w0 + w1) / 2, w1].map((w) =>
        [u0, (u0 + u1) / 2, u1].map((u) => on(u, w + 0.02 * u, 0.02).point),
      ),
    ),
    blend(PALETTE.ballast, PALETTE.shell, 0.35),
  );
  for (const w of [w0 + 0.012, w1 - 0.012])
    stitches(
      parts,
      [0, 0.25, 0.5, 0.75, 1].map((f) => {
        const u = lerp(u0, u1, f);
        return on(u, w + 0.02 * u, 0.0205);
      }),
      { lengthMeters: 0.04, spacingMeters: 0.06, group: 'canvas' },
    );
}

/** A screen rolled around its own foot and tied up below the rail. */
function addRoll(parts: PartBin, x: number): void {
  const { top, topZ } = SCREEN;
  const at = v(x, top - 0.13, topZ - 0.17);
  const long = 1.02;
  const turns = Array.from({ length: 2 }, (_, k) => v(x + (k * 2 - 1) * long, at.y, at.z));
  parts.add('canvas', rod(turns[0]!, turns[1]!, 0.15, 12), PALETTE.canvas);
  for (const side of [-1, 1])
    parts.add(
      'canvas',
      rod(v(x + side * (long - 0.01), at.y, at.z), v(x + side * (long + 0.03), at.y, at.z), 0.1, 7),
      DOUBLED,
    );
  for (const dx of [-0.6, 0.6])
    parts.add(
      'canvas',
      rod(v(x + dx - 0.045, at.y, at.z), v(x + dx + 0.045, at.y, at.z), 0.162, 9),
      PALETTE.webbing,
    );
  parts.add(
    'canvas',
    softBox([1.9, 0.05, 0.2], [x, top + 0.04, topZ - 0.06], 0, [0.3, 0, 0]),
    PALETTE.canvas,
  );
}

/** Dust on the fins holds the heat in, so a ladder and a long brush always stand here. */
export function addCare(parts: PartBin, form: BankForm, footing: Footing): void {
  const x = form.crates.at(-1)! + CELL.width / 2;
  const [foot, head] = [v(x + 0.55, 0.05, -0.5), v(x + 0.05, ROOF + 0.42, -0.5)];
  // One sill carries both, so that their feet do not sink in.
  addBlock(parts, v(x + 0.5, 0.07, -0.12), [0.26, 1.5], depthOf(footing));
  const at = (share: number, z: number): Vector3 => foot.clone().lerp(head, share).setZ(z);
  const [near, far] = [-0.28, -0.72];
  for (const z of [near, far]) parts.add('hard', rod(at(0, z), at(1, z), 0.028, 8), PALETTE.steel);
  for (let i = 1; i < 8; i += 1)
    parts.add('hard', rod(at(i / 8, near), at(i / 8, far), 0.02, 5), PALETTE.steel);
  const [low, high] = [v(x + 0.5, 0.06, 0.45), v(x + 0.05, 1.85, 0.32)];
  const on = (share: number): Vector3 => low.clone().lerp(high, share);
  parts.add('hard', rod(on(0.12), on(1), 0.022, 7), PALETTE.wood);
  parts.add('hard', rod(on(0.62), on(0.82), 0.03, 8), PALETTE.accent);
  parts.add('hard', softBox([0.12, 0.13, 0.42], on(0.09).toArray(), 0), PALETTE.woodDark);
}

/** A strip of light below the front pole, over the way along the doors. */
export function addWorkLight(parts: PartBin, form: BankForm): Vector3 {
  const at = form.awning(0.3, 0.08).point.add(v(0, -0.17, 0));
  lampStrip(parts, { at: { position: at, facing: [0, -1, 0.15] }, length: 1.3, width: 0.06 });
  for (const dx of [-0.4, 0.4])
    parts.add(
      'hard',
      rod(at.clone().add(v(dx, 0.15, 0)), at.clone().add(v(dx, 0, 0)), 0.012, 6),
      PALETTE.fitting,
    );
  return at.add(v(0, -0.08, 0));
}
