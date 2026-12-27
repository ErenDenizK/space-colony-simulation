import { Color, Group } from 'three';
import type { ObjectDefinition } from '../../objects/src/contract';
import { lampStrip } from '../../objects/src/kit/hard-parts';
import { PALETTE, shade } from '../../objects/src/kit/palette';
import { PartBin, rod, softBox } from '../../objects/src/kit/shapes';
import { boxLoop, contactMesh, contactShade } from '../../objects/src/kit/soft-parts';
import { finishes } from '../power-kit/materials';
import { v } from '../power-kit/plain';

const WARM = new Color(1, 0.72, 0.42);

/** Meters. Crates lie three high and four side by side. */
export const RACK = {
  width: 6,
  depth: 1.2,
  shelves: [0.3, 1.06, 1.82],
  roof: 2.72,
  columns: 4,
} as const;
const CRATE = { width: 1.24, height: 0.6, depth: 0.94 } as const;
export const CRATES = RACK.columns * RACK.shelves.length;

const columnAt = (column: number): number =>
  ((column + 0.5) / RACK.columns - 0.5) * (RACK.width - 0.3);

/** The shelf stays when it is empty. That is how one sees what is missing. */
function addShelf(parts: PartBin): void {
  const { width, depth, shelves, roof } = RACK;
  const [side, back] = [width / 2 - 0.06, depth / 2 - 0.05];
  for (const x of [-side, 0, side])
    for (const z of [-back, back])
      parts.add('hard', softBox([0.09, roof, 0.09], [x, roof / 2, z], 0.01), PALETTE.shellDark);
  for (const y of shelves) {
    for (const z of [-back, 0, back])
      parts.add('hard', softBox([width, 0.07, 0.1], [0, y - 0.035, z], 0.01), PALETTE.shellDark);
    for (let i = 0; i < 12; i += 1)
      parts.add(
        'hard',
        softBox([0.4, 0.025, depth - 0.04], [(i - 5.5) * 0.49, y + 0.012, 0], 0),
        shade(PALETTE.wood, 0.72 + 0.09 * ((i * 5) % 4)),
      );
  }
  // Two ropes at the back keep it square.
  for (const [from, to] of [
    [-side, 0],
    [side, 0],
  ] as const)
    parts.add('hard', rod(v(from, 0.25, -back), v(to, roof - 0.1, -back), 0.014, 5), PALETTE.steel);
  // A roof keeps the dust off, and the lamp below it lights what is there.
  parts.add(
    'canvas',
    softBox([width + 0.36, 0.05, depth + 0.5], [0, roof + 0.07, 0.1], 0.02, [0.07, 0, 0]),
    PALETTE.canvas,
  );
  for (const x of [-1.5, 1.5])
    lampStrip(parts, {
      at: { position: [x, roof + 0.0, depth / 2 + 0.2], facing: [0, -0.7, -0.7] },
      length: 1.6,
      width: 0.08,
    });
}

/** Of `count` crates, those at the bottom stay the longest, and those at the left end. */
function addCrates(parts: PartBin, count: number): void {
  const { width, height, depth } = CRATE;
  for (let i = 0; i < count; i += 1) {
    const shelf = i % RACK.shelves.length;
    const column = Math.floor(i / RACK.shelves.length);
    const x = columnAt(column) + 0.035 * Math.sin(i * 7.3);
    const bottom = RACK.shelves[shelf]! + 0.025;
    const y = bottom + height / 2;
    const z = 0.04 * Math.cos(i * 4.1);
    const paint = shade(PALETTE.linen, 0.88 + 0.1 * Math.sin(i * 2.7));
    parts.add('canvas', softBox([width, height, depth], [x, y, z], 0.05, [0, 0, 0], 2), paint);
    // A lid, two straps, and a label in the one warm color.
    parts.add(
      'hard',
      softBox([width + 0.02, 0.05, depth + 0.02], [x, bottom + height - 0.13, z], 0),
      PALETTE.shell,
    );
    for (const dx of [-0.38, 0.38])
      parts.add(
        'hard',
        softBox([0.07, height + 0.014, depth + 0.026], [x + dx, y, z], 0),
        PALETTE.webbing,
      );
    parts.add(
      'hard',
      softBox([0.22, 0.13, 0.012], [x, y - 0.06, z + depth / 2 + 0.004], 0),
      i % 3 === 1 ? PALETTE.accent : PALETTE.shellDark,
    );
  }
}

/** An open shelf for spare parts, as full as the stores are. */
export const definition: ObjectDefinition = {
  id: 'stores-rack',
  title: 'Shelf for spare parts',
  radiusMeters: 3.4,
  heightMeters: 2.9,
  parameters: {
    crates: { label: 'Crates', min: 0, max: CRATES, step: 1, initial: CRATES },
    wear: { label: 'Wear', min: 0, max: 1, step: 0.05, initial: 0.4 },
    dust: { label: 'Dust', min: 0, max: 1, step: 0.05, initial: 0.3 },
    lit: { label: 'Lamps', min: 0, max: 1, step: 0.05, initial: 1 },
  },
  shots: {
    close: { position: [-3, 1.9, 6], target: [0, 1.4, 0], fovDegrees: 46 },
    sixty: { position: [16, 8, 57], target: [0, 1.4, 0], fovDegrees: 14 },
  },
  build: ({ surfaces, nightness }, values) => {
    const { crates = CRATES, wear = 0.4, dust = 0.3, lit = 1 } = values;
    const parts = new PartBin();
    addShelf(parts);
    addCrates(parts, crates);
    contactShade(parts, boxLoop(v(0, 0, 0), RACK.width, RACK.depth, 0.1), {
      reachMeters: 0.5,
      strength: 0.5,
      detail: 0.4,
    });
    const { canvas, hard } = finishes(surfaces, { wear, dust });
    const root = new Group();
    root.add(
      parts.mesh('canvas', canvas),
      parts.mesh('hard', hard),
      parts.mesh('glow', surfaces.createGlow(WARM, (0.8 + nightness * 1.8) * lit), false),
      contactMesh(parts),
    );
    return {
      root,
      lamps: [-1.5, 1.5].map((x) => ({
        position: v(x, RACK.roof - 0.05, RACK.depth / 2 + 0.55),
        target: v(x, 1, 0),
        halfAngle: 1.25,
        color: WARM,
        intensity: 0.7 * lit * nightness,
        sizeMeters: 0.5,
      })),
    };
  },
};
