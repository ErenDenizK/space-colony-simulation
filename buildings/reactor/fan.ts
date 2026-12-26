import { type BufferGeometry, Color, Vector3 } from 'three';
import { PALETTE, blend, shade } from '../../objects/src/kit/palette';
import { gridSurface, lerp, type PartBin, rope } from '../../objects/src/kit/shapes';
import { thinTube, v } from '../power-kit/plain';
import { COLLAR, type Fan, RIBS, SHEET } from './form';

/** Folds between two ribs: place across the bay, and how far the fold stands out of it. */
const FOLDS = [
  [0, 0],
  [0.25, 1],
  [0.5, -0.35],
  [0.75, 1],
  [1, 0],
] as const;

/** Heat bleaches the sheet close to the collar. */
const SCORCHED = new Color(0x8f7f6c);

/** Thin sheet, folded like paper between the ribs. Each fold is crisp. */
export function addSheets(parts: PartBin, fan: Fan): void {
  const steps = 9;
  for (let bay = 0; bay + 1 < RIBS; bay += 1) {
    const at = (fold: number, i: number): Vector3 => {
      const [f, out] = FOLDS[fold]!;
      // Between the ribs the free edge hollows out, and so does the edge at the collar.
      const bow = 4 * f * (1 - f);
      const s = lerp(SHEET.from + 0.02 * bow, SHEET.to - 0.075 * bow, i / steps);
      const [a, b] = [fan.rib(bay, s), fan.rib(bay + 1, s)];
      const width = a.distanceTo(b);
      const normal = fan
        .normal(bay, s)
        .lerp(fan.normal(bay + 1, s), f)
        .normalize();
      return a.lerp(b, f).addScaledVector(normal, out * width * 0.17 + 0.02);
    };
    for (let fold = 0; fold + 1 < FOLDS.length; fold += 1) {
      const rows = Array.from({ length: steps + 1 }, (_, i) => [at(fold, i), at(fold + 1, i)]);
      const tone = fold % 2 === 0 ? 1 : 0.95;
      parts.add('canvas', gridSurface(rows), (_p, _n, index) => {
        const s = Math.floor(index / 2) / steps;
        return shade(blend(PALETTE.canvas, SCORCHED, 0.75 * (1 - s) ** 5), tone);
      });
    }
    // A hem of webbing along the free edge.
    const edge = FOLDS.map((_, fold) => at(fold, steps));
    const below = FOLDS.map((_, fold) => at(fold, steps).lerp(at(fold, steps - 1), 0.1));
    for (const lift of [0.006, -0.006])
      parts.add(
        'canvas',
        gridSurface(
          [edge, below].map((row) =>
            row.map((p) => p.clone().addScaledVector(fan.outward(bay), lift)),
          ),
        ),
        PALETTE.webbing,
      );
  }
}

/** The ribs carry the heat up and out. They end as bare spines. */
export function addRibs(parts: PartBin, fan: Fan): void {
  for (let i = 0; i < RIBS; i += 1) {
    const path = Array.from({ length: 13 }, (_, k) => fan.rib(i, k / 12));
    parts.add(
      'hard',
      rope(
        path,
        (t) => (t > 0.93 ? lerp(0.034, 0.006, (t - 0.93) / 0.07) : lerp(0.082, 0.04, t)),
        9,
      ),
      PALETTE.shellDark,
    );
    // Bolted sockets at the collar, and clips that hold the sheet.
    parts.add('hard', thinTube([fan.rib(i, 0), fan.rib(i, 0.075)], 0.115, 12), PALETTE.fitting);
    for (const s of [0.16, 0.42, 0.68, 0.915])
      parts.add(
        'hard',
        thinTube([fan.rib(i, s - 0.008), fan.rib(i, s + 0.008)], lerp(0.105, 0.062, s), 9),
        PALETTE.steel,
      );
  }
  // Two hoops of webbing keep the frill from folding over in a gust.
  for (const s of [0.42, 0.68]) {
    const width = 0.075;
    for (let bay = 0; bay + 1 < RIBS; bay += 1) {
      const row = (shift: number): Vector3[] =>
        [bay, bay + 1].map((i) =>
          fan
            .rib(i, s + shift / fan.length(i))
            .addScaledVector(fan.normal(i, s), -lerp(0.12, 0.09, s)),
        );
      parts.add('canvas', gridSurface([row(width / 2), row(-width / 2)]), PALETTE.webbing);
    }
  }
}

/** The ring of pipe that hands the heat to the ribs, and the light that hangs below it. */
export function addCollar(parts: PartBin): void {
  const ring = (radius: number, y: number, tube: number, sides: number): BufferGeometry =>
    rope(
      Array.from({ length: 40 }, (_, i) => {
        const angle = (i / 40) * Math.PI * 2;
        return v(Math.cos(angle) * radius, y, Math.sin(angle) * radius);
      }),
      tube,
      sides,
      true,
    );
  parts.add('hard', ring(COLLAR.radius, COLLAR.height - 0.02, 0.12, 12), PALETTE.shellDark);
  parts.add('hard', ring(COLLAR.radius - 0.02, COLLAR.height - 0.2, 0.05, 8), PALETTE.steel);
  parts.add('glow', ring(COLLAR.radius + 0.07, COLLAR.height + 0.13, 0.018, 6), PALETTE.linen);
}
