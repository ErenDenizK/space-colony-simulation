import { Color, Vector3 } from 'three';
import { blend, PALETTE, shade } from '../../kit/palette';
import { gridSurface, lerp, type PartBin } from '../../kit/shapes';
import { thinTube } from '../../../../buildings/power-kit/plain';
import { BAY_METERS, type RowForm } from './form';

/** Film between two straps, as shares of the bay. The rest is cream cloth. */
const FILM = { from: 0.115, to: 0.885, low: 0.035, high: 0.955 } as const;
const CELLS = 7;
/** Share of the first and the last cell in which the film narrows. */
const ROUND_END = 0.16;
/** The film lies this high on its cloth, in meters. Closer, the two would flicker from afar. */
const ABOVE = 0.004;
/** Half of the gap between two cells, as a share of the width of the sail. */
const GAP = 0.0012;
const STRAP_METERS = 0.075;

/** Night blue, light enough to keep its color under a red sky. Each cell is its own piece of film. */
const CELL = new Color(0.046, 0.07, 0.135);
/** Film from another batch came out a little browner. */
const OTHER_CELL = new Color(0.072, 0.068, 0.108);
/** Two bright lines gather the current of a strip, at these shares of its width. */
const BUSBARS = [0.27, 0.73] as const;
const BUSBAR_METERS = 0.026;
const BUSBAR = shade(PALETTE.steel, 0.85);

const luck = (a: number, b: number): number => {
  const value = Math.sin(a * 12.9898 + b * 78.233) * 43758.5453;
  return value - Math.floor(value);
};

/** Dark film in strips from edge to edge, one between every two straps. */
export function addFilm(parts: PartBin, form: RowForm, seed: number): void {
  const across = [0, ...BUSBARS, 1];
  for (let bay = 0; bay < form.drawn; bay += 1) {
    addBusbars(parts, form, bay);
    const batch = blend(CELL, OTHER_CELL, luck(bay * 1.7, seed));
    for (let cell = 0; cell < CELLS; cell += 1) {
      const isEnd = cell === 0 || cell === CELLS - 1;
      // The ends of a strip are cut round, so that no corner can lift.
      const steps = !isEnd ? [0, 1] : cell === 0 ? [0, ROUND_END, 1] : [0, 1 - ROUND_END, 1];
      const rows = steps.map((step) =>
        across.map((s) => {
          const cut = isEnd && step === (cell === 0 ? 0 : 1) ? 0.085 : 0;
          const f = lerp(FILM.from + cut, FILM.to - cut, s);
          // Between two cells, a finger's breadth of the cloth shows.
          const gap = step === 0 ? GAP : step === 1 ? -GAP : 0;
          const v = lerp(FILM.low, FILM.high, (cell + step) / CELLS) + gap;
          return form.at(bay + f, v, ABOVE).point;
        }),
      );
      const own = 0.72 + 0.62 * luck(bay + seed, cell);
      const base = shade(batch, own);
      parts.add('cells', gridSurface(rows), (_p, _n, index) => {
        // Every cell opens toward its upper edge, so the seam to the next one is a clear line.
        const up = steps[Math.floor(index / across.length)]!;
        return shade(base, 0.7 + 0.75 * up);
      });
    }
  }
}

/** They lie on the corners of the film, so that no swelling of the sail can swallow them. */
function addBusbars(parts: PartBin, form: RowForm, bay: number): void {
  const half = BUSBAR_METERS / 2 / BAY_METERS;
  for (const share of BUSBARS) {
    const f = bay + lerp(FILM.from, FILM.to, share);
    const rows = Array.from({ length: CELLS + 1 }, (_, i) => {
      // The ends of the film are cut round and bend down. The lines stop before that.
      const cell = Math.min(CELLS - ROUND_END, Math.max(ROUND_END, i));
      const v = lerp(FILM.low, FILM.high, cell / CELLS);
      const middle = form.at(f, v, ABOVE + 0.004).point;
      return [-half, half].map((side) => middle.clone().setX(middle.x - side * BAY_METERS));
    });
    parts.add('cells', gridSurface(rows), BUSBAR);
  }
}

/** The bay, counted from the crate, whose backing tore in a storm and is only laced in. */
const LACED_BAY = 11;

/** How far the backing hangs from the film: like every cloth between two straps, only heavier. */
const sagAt = (f: number, v: number): number =>
  -0.03 - 0.17 * 4 * f * (1 - f) * Math.sin(Math.PI * v) ** 0.7;

/** Where the backing is measured: across a bay, and from the front edge up. */
const BELOW = [0, 0.27, 0.73, 1] as const;
const DOWN = [0, 0.42, 1] as const;

/** It lies in its own shade all day. So the seams are dark, and what the wind lifts sticks low down. */
function backingPaint(_point: Vector3, _normal: Vector3, index: number): Color {
  const seam = [0.6, 0.95, 0.95, 0.6][index % BELOW.length]!;
  const soil = [0.4, 0.06, 0][Math.floor(index / BELOW.length)]!;
  return shade(blend(PALETTE.canvas, PALETTE.canvasSoil, soil), seam);
}

/** Its new piece is a little too small, so it hangs deep on its cord, and the dark shows around it. */
function addLacedBay(parts: PartBin, form: RowForm, bay: number): void {
  const heights = [0.05, 0.24, 0.55, 0.93];
  const across = [0.15, 0.3, 0.5, 0.7, 0.85];
  parts.add(
    'canvas',
    gridSurface(
      [0, 0.5, 1].map((v) => [0, 1].map((f) => form.at(bay + f, v, -0.02).point)),
      { flip: true },
    ),
    shade(PALETTE.canvas, 0.42),
  );
  // Its weight has gathered low down.
  const at = (f: number, v: number): Vector3 => {
    const deep = Math.sin((Math.PI * (f - 0.15)) / 0.7) * Math.sin(Math.PI * (1 - v) ** 1.5);
    return form.at(bay + f, v, -0.06 - 0.36 * Math.max(0, deep)).point;
  };
  parts.add(
    'canvas',
    gridSurface(
      heights.map((v) => across.map((f) => at(f, v))),
      { flip: true },
    ),
    blend(PALETTE.ballast, PALETTE.canvas, 0.35),
  );
  const count = 11;
  for (const [edge, batten] of [
    [across[0]!, 0],
    [across[across.length - 1]!, 1],
  ] as const) {
    const cord = Array.from({ length: count }, (_, i) => {
      const v = lerp(heights[0]!, heights[heights.length - 1]!, i / (count - 1));
      return i % 2 ? form.at(bay + batten, v, -0.05).point : at(edge, v);
    });
    parts.add('canvas', thinTube(cord, 0.014, 3), PALETTE.linen);
  }
}

/** Cream cloth around the film, the straps that hold it down, and its plain lower side. */
export function addCloth(parts: PartBin, form: RowForm): void {
  const heights = [0, FILM.low, 0.32, 0.68, FILM.high, 1];
  const last = form.drawn;
  for (let rib = 0; rib <= last; rib += 1) {
    const left = rib === 0 ? 0 : FILM.to - 1;
    const right = rib === last ? 0 : FILM.from;
    const columns = [left, 0, right].filter((f, i, all) => i === 0 || f !== all[i - 1]);
    if (columns.length > 1)
      parts.add(
        'canvas',
        gridSurface(heights.map((v) => columns.map((f) => form.at(rib + f, v).point))),
        PALETTE.canvas,
      );
  }
  for (let bay = 0; bay < last; bay += 1) {
    const across = [FILM.from, 0.3, 0.5, 0.7, FILM.to];
    for (const [a, b] of [
      [0, FILM.low + 0.02],
      [FILM.high - 0.02, 1],
    ] as const)
      parts.add(
        'canvas',
        gridSurface([a, b].map((v) => across.map((f) => form.at(bay + f, v).point))),
        PALETTE.canvas,
      );
    if (bay === LACED_BAY) {
      addLacedBay(parts, form, bay);
      continue;
    }
    parts.add(
      'canvas',
      gridSurface(
        DOWN.map((v) => BELOW.map((f) => form.at(bay + f, v, sagAt(f, v)).point)),
        { flip: true },
      ),
      backingPaint,
    );
  }
}

/**
 * Webbing over every seam, from the front edge up and around the spine. The cloth swells on both
 * sides of it, so it is pulled tight from swell to swell. Lower, its edges would sink into them.
 */
export function addStraps(parts: PartBin, form: RowForm): void {
  const side = new Vector3(1, 0, 0);
  for (let rib = 0; rib <= form.drawn; rib += 1) {
    const spots = [0, 0.2, 0.42, 0.66, 0.86, 1].map((v) => form.at(rib, v, 0.02).point);
    const spine = form.spine(rib);
    const normal = form.normal(rib);
    spots.push(spine.clone().addScaledVector(normal, 0.058));
    const row = (share: number): Vector3[] =>
      spots.map((p) => p.clone().addScaledVector(side, share * STRAP_METERS));
    parts.add('canvas', gridSurface([row(0.5), row(-0.5)]), PALETTE.webbing);
  }
}

/** What has not been drawn out, or has been taken in: a roll with its cream side outside. */
export function addRoll(parts: PartBin, form: RowForm): void {
  const left = (form.bays - form.drawn) * BAY_METERS;
  if (left < 0.5) return;
  const radius = 0.13 + Math.sqrt((left * 0.016) / Math.PI);
  const rib = form.drawn;
  const spots = [-0.012, 0.1, 0.3, 0.5, 0.7, 0.9, 1.012].map((v) => ({
    ...form.at(rib, Math.min(1, Math.max(0, v))),
    v,
  }));
  const { low, high } = form.edges(rib);
  const along = high.clone().sub(low).normalize();
  const normal = form.normal(rib);
  const sides = 12;
  // Loosely rolled, it bulges between its lashings and sags a little on the frames.
  const rows = spots.map(({ point, v: share }) => {
    const middle = point
      .clone()
      .addScaledVector(along, share < 0 ? -0.06 : share > 1 ? 0.06 : 0)
      .addScaledVector(normal, radius * 0.94)
      .add(new Vector3(-radius * 0.4, 0, 0));
    return Array.from({ length: sides }, (_, i) => {
      const angle = (i / sides) * Math.PI * 2;
      const r = radius * (1 + 0.05 * Math.sin(angle * 2 + share * 9));
      return middle
        .clone()
        .add(new Vector3(Math.cos(angle) * r, 0, 0))
        .addScaledVector(normal, Math.sin(angle) * r);
    });
  });
  parts.add('canvas', gridSurface(rows, { closed: true, flip: true }), PALETTE.canvas);
  for (const row of [rows[0]!, rows.at(-1)!]) {
    const middle = row.reduce((sum, p) => sum.add(p), new Vector3()).divideScalar(sides);
    // Turn over turn shows at the end, cream and dark.
    for (const [share, color] of [
      [1, PALETTE.canvas],
      [0.8, CELL],
      [0.66, PALETTE.canvas],
      [0.46, CELL],
      [0.3, PALETTE.fitting],
    ] as const) {
      const out = along.clone().multiplyScalar(row === rows[0] ? -1 : 1);
      const ring = row.map((p) =>
        middle
          .clone()
          .lerp(p, share)
          .addScaledVector(out, 0.004 * (1 - share) * 10),
      );
      const cap = gridSurface([ring, ring.map(() => middle.clone().addScaledVector(out, 0.03))], {
        closed: true,
      });
      parts.add('canvas', cap, color);
    }
  }
  for (const at of [1, 3, 5]) {
    const row = rows[at]!;
    const middle = row.reduce((sum, p) => sum.add(p), new Vector3()).divideScalar(sides);
    const loop = [...row, row[0]!].map((p) => middle.clone().lerp(p, 1.03));
    parts.add(
      'canvas',
      gridSurface(
        [-0.5, 0.5].map((s) => loop.map((p) => p.clone().addScaledVector(along, s * 0.08))),
      ),
      PALETTE.webbing,
    );
  }
}

/**
 * Battens below the straps keep the sail wide open. They show on the back, where it is cream. Toward
 * the mast, where wind pulls hardest, there is one to a strap; toward the crate every second is enough.
 */
export function addBattens(parts: PartBin, form: RowForm): void {
  for (let rib = 0; rib <= form.bays; rib += 1) {
    if (form.frames.includes(rib)) continue;
    if (rib < form.bays * 0.62 && (form.bays - rib) % 2 === 1) continue;
    // Without a sail to hold, they came down with the roll.
    if (rib > form.drawn) continue;
    const path = [0.01, 0.5, 1.02].map((v) => form.at(rib, v, -0.03).point);
    parts.add('hard', thinTube(path, 0.022, 4), PALETTE.fitting);
  }
}
