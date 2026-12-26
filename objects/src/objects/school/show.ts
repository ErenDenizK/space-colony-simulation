import { PlaneGeometry, Shape, ShapeGeometry, Vector2, Vector3 } from 'three';
import type { Footing } from '../../contract';
import { crateShell, lampStrip, slattedDeck } from '../../kit/hard-parts';
import { blend, PALETTE, wornEdges } from '../../kit/palette';
import { type PartBin, place, profileRing, smoothstep, softBox } from '../../kit/shapes';
import { boxLoop, contactShade } from '../../kit/soft-parts';
import { pressedField } from '../../kit/hall/lock';
import { Nook } from '../../kit/hall/nook';
import { plainFoot } from '../../kit/hall/plain';
import { heightAt, SHOW, SHOW_MIDDLE } from './form';

/** How far behind the lip of the crate the glass stands. */
const SET = 0.27;
const WALL = 0.13;
export const EDGE_LAMP = new Vector3(SHOW.x, SHOW.top - 0.24, SHOW.front - 0.12);

/** Closes the crate at its back, where the roof of the tent is lower than the crate. */
function addGable(parts: PartBin): void {
  const half = SHOW.width / 2 - 0.05;
  const r = SHOW.radius - 0.05;
  const steps = 26;
  const upper: Vector2[] = [];
  const lower: Vector2[] = [];
  for (let i = 0; i <= steps; i += 1) {
    const x = -half + (i / steps) * half * 2;
    const corner = Math.max(0, Math.abs(x) - (half - r));
    const top = SHOW.top - 0.05 - r + Math.sqrt(Math.max(0, r * r - corner * corner));
    upper.push(new Vector2(SHOW.x + x, top));
    lower.push(
      new Vector2(SHOW.x + x, Math.min(top - 0.01, heightAt(SHOW.x + x, SHOW.back) - 0.62)),
    );
  }
  const plate = new Shape([...lower, ...upper.reverse()]);
  parts.add('hard', place(new ShapeGeometry(plate), [0, 0, SHOW.back + 0.09]), PALETTE.shell);
  parts.add('room', place(new ShapeGeometry(plate), [0, 0, SHOW.back + 0.14]), PALETTE.shellInside);
}

/** The largest crate that ever came down. Its open side is the window of the school. */
export function addShow(parts: PartBin, footing: Footing): void {
  const depth = SHOW.front - SHOW.back;
  const height = SHOW.top - SHOW.bottom;
  crateShell(parts, {
    at: { position: [SHOW.x, SHOW_MIDDLE, (SHOW.front + SHOW.back) / 2] },
    groups: { lining: 'room' },
    width: SHOW.width,
    height,
    depth,
    radius: SHOW.radius,
    wall: WALL,
    back: 'none',
    recess: depth - 0.02,
    hoops: [depth / 2 - 0.5],
    // Grit lies on whatever is level, and nobody climbs up here to brush it.
    paint: (_position, normal) =>
      blend(PALETTE.shell, PALETTE.canvasSoil, 0.45 * smoothstep(0.55, 1, normal.y)),
  });
  const roof = new Nook(parts, 'hard', [SHOW.x, SHOW.top, SHOW.back], [-Math.PI / 2, 0, 0]);
  for (const side of [-1, 1])
    pressedField(
      roof,
      [2.25, 2.1],
      [side * 1.24, -1.46, 0.006],
      blend(PALETTE.shell, PALETTE.canvasSoil, 0.3),
      0.3,
    );
  addGable(parts);
  const glass = SHOW.front - SET;
  const inner = {
    width: SHOW.width - WALL * 2,
    height: height - WALL * 2,
    radius: SHOW.radius - WALL,
    cornerSteps: 10,
  };
  const at = (x: number, y: number, z: number): Vector3 =>
    new Vector3(SHOW.x + x, SHOW_MIDDLE + y, glass + z);
  parts.add(
    'hard',
    profileRing(
      inner,
      [
        [0.01, -0.05],
        [0.01, 0.06],
        [-0.07, 0.06],
        [-0.085, 0.045],
        [-0.085, -0.05],
      ],
      at,
      { closeProfile: true },
    ),
    wornEdges(PALETTE.shellDark),
  );
  parts.add(
    'hard',
    profileRing(
      inner,
      [
        [-0.084, 0.012],
        [-0.105, 0.012],
        [-0.105, -0.012],
        [-0.084, -0.012],
      ],
      at,
      { orient: false },
    ),
    PALETTE.rubber,
  );
  for (const x of [-0.98, 0.98]) {
    parts.add(
      'hard',
      softBox([0.06, inner.height - 0.1, 0.1], [SHOW.x + x, SHOW_MIDDLE, glass], 0.012),
      PALETTE.shellDark,
    );
    for (const end of [-1, 1])
      parts.add(
        'hard',
        softBox(
          [0.14, 0.05, 0.13],
          [SHOW.x + x, SHOW_MIDDLE + end * (inner.height / 2 - 0.09), glass],
          0.012,
        ),
        PALETTE.shellDark,
      );
  }
  parts.add(
    'glass',
    place(new PlaneGeometry(inner.width - 0.14, inner.height - 0.14), [SHOW.x, SHOW_MIDDLE, glass]),
    PALETTE.linen,
  );
  // The two flaps of its lid stand out to both sides and keep the low sun off the pane.
  lampStrip(parts, {
    at: {
      position: [SHOW.x, SHOW.top - WALL - 0.004, SHOW.front - 0.13],
      facing: [0, -1, 0],
      up: [0, 0, 1],
    },
    groups: { glow: 'shine' },
    length: 1.7,
    width: 0.09,
    height: 0.03,
  });
  // The lower flap is a bench at the height of a child's knee.
  const bench = { y: 0.4, depth: 0.62, width: SHOW.width - 0.5 };
  slattedDeck(parts, {
    at: { position: [SHOW.x, bench.y, SHOW.front + 0.03] },
    width: bench.width,
    depth: bench.depth,
    pitch: 0.155,
    outerRadius: 0.22,
    wornAt: 0.4,
  });
  for (const side of [-1, 0, 1]) {
    plainFoot(
      parts,
      footing,
      new Vector3(SHOW.x + side * (bench.width / 2 - 0.35), 0, SHOW.front + bench.depth - 0.16),
      bench.y - 0.08,
      0.24,
    );
    // Cross beams carry the crate off the ground.
    parts.add(
      'hard',
      softBox(
        [0.16, 0.2, depth - 0.2],
        [SHOW.x + side * (SHOW.width / 2 - 0.5), 0.1, SHOW_MIDDLE + 2.3],
        0.02,
      ),
      PALETTE.fitting,
    );
  }
  contactShade(
    parts,
    boxLoop(new Vector3(SHOW.x, 0, SHOW.front - 0.6), SHOW.width - 0.2, 2.2, 0.2),
    {
      reachMeters: 0.6,
      strength: 0.75,
      detail: 0.4,
      steps: 3,
    },
  );
}
