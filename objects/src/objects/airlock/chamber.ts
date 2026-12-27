import { Color, Path, Shape, ShapeGeometry, SphereGeometry, Vector2, Vector3 } from 'three';
import { allIn, lampStrip, pressureDoor } from '../../kit/hard-parts';
import { PALETTE, shade } from '../../kit/palette';
import {
  lerp,
  type PartBin,
  profileRing,
  rod,
  rope,
  roundedRectangle,
  smoothstep,
  softBox,
  turned,
} from '../../kit/shapes';
import { type AirlockForm, CRATE, DOOR, WALL } from './form';
import { wallShade } from './shade';
import { slab } from './smith';
import { addBoot, addSuit, CHAMBER, HOOK_HEIGHT } from './suit';
import type { Airlock } from './traits';

const BACK = CRATE.back + 0.09;
const FRONT = DOOR.z - 0.15;
/** The second door stands in the line of sight of the first: through one port one sees the next. */
const INNER = { x: 0.09, width: 0.84, height: 1.84 };
const SIDE = -CRATE.width / 2 + WALL;
/** For one person who puts on boots, along the wall that the open door shows. */
const BENCH = { from: -0.3, to: 0.3, depth: 0.36, height: 0.46 };
/** The suit hangs in the corner behind the bench, where people look who stand before the door. */
const SUIT = { x: -0.765, z: -0.655, turn: 0.5 };

const HANG = 0.08;

/** The lamp above the suit. Its light comes from a little before it, so that walls near it glow. */
export const chamberLamp = (form: AirlockForm): Vector3 =>
  new Vector3(SUIT.x + 0.2, form.floor + 1.97, BACK + 0.62);

/** The room between two doors: just large enough to change in. */
export function addChamber({ parts, form, traits }: Airlock): void {
  const inner = {
    // Its panels stand a little before the lining of the crate.
    width: CRATE.width - WALL * 2 - 0.016,
    height: CRATE.height - WALL * 2 - 0.016,
    radius: CRATE.radius - WALL,
    cornerSteps: 14,
  };
  const at = (x: number, y: number, z: number): Vector3 => new Vector3(x, form.middle + y, z);
  // Below the hip the wall is washed often and painted; above it, it is pale and catches the lamp.
  parts.add(
    CHAMBER,
    profileRing(
      inner,
      [
        [0, FRONT],
        [0, BACK + 0.05],
        [-0.05, BACK],
      ],
      at,
      { orient: false },
    ),
    PALETTE.lining,
  );
  // The end wall has a hole behind the second port, so that one looks on into the next room.
  const end = new Shape(
    roundedRectangle(inner.width - 0.1, inner.height - 0.1, inner.radius - 0.05, 14),
  );
  end.holes.push(
    new Path(
      roundedRectangle(0.34, 0.34, 0.17, 10)
        .map((p) => p.add(new Vector2(INNER.x, form.eye - form.middle)))
        .reverse(),
    ),
  );
  parts.add(CHAMBER, new ShapeGeometry(end).translate(0, form.middle, BACK), PALETTE.lining);
  parts.add(
    CHAMBER,
    softBox(
      [inner.width - 0.02, 0.05, FRONT - BACK],
      [0, form.floor - 0.025, (FRONT + BACK) / 2],
      0.01,
    ),
    shade(PALETTE.woodDark, 0.9),
  );
  pressureDoor(parts, {
    at: { position: [INNER.x, form.floor + 0.08 + INNER.height / 2, BACK + 0.03] },
    groups: { ...allIn(CHAMBER), glass: 'glass' },
    // The latch is on the side that the open door shows.
    hingeSide: 'right',
    width: INNER.width,
    height: INNER.height,
    radius: 0.24,
    // Through the port nobody sees its corners.
    detail: traits.open > 0 ? 0.8 : 0.3,
    portAt: form.eye - (form.floor + 0.08 + INNER.height / 2),
    gauge: false,
    kickPlate: false,
    // Coral belongs to the rooms: behind this one, somebody lives.
    leafPaint: PALETTE.clay,
  });
  // A dark bead holds the pane, and through it one sees that somebody lives here.
  parts.add(
    CHAMBER,
    rope(
      Array.from({ length: 36 }, (_, i) => {
        const angle = (i / 36) * Math.PI * 2;
        return new Vector3(
          INNER.x + Math.cos(angle) * 0.136,
          form.eye + Math.sin(angle) * 0.136,
          BACK + 0.045,
        );
      }),
      0.0085,
      6,
      true,
    ),
    PALETTE.rubber,
  );
  addRoomBeyond(parts, new Vector3(INNER.x - 0.05, form.eye, -1.5));
  addBench({ parts, form, traits });
  lampStrip(parts, {
    at: { position: [SUIT.x, form.floor + 2.07, BACK] },
    groups: { hard: CHAMBER },
    length: 0.34,
    width: 0.1,
    height: 0.05,
  });
  addHungSuit({ parts, form, traits });
}

/** What the second port shows of the next room: a lantern, and a shelf with a plant and books. */
function addRoomBeyond(parts: PartBin, at: Vector3): void {
  const lamp = at.clone().add(new Vector3(-0.055, 0.13, 0.16));
  const wall = new ShapeGeometry(new Shape(roundedRectangle(0.95, 0.62, 0.1, 4, 8)));
  parts.add(CHAMBER, wall.translate(at.x, at.y, at.z), new Color(1.25, 0.82, 0.48));
  parts.add(
    CHAMBER,
    new SphereGeometry(0.066, 24, 14).translate(lamp.x, lamp.y, lamp.z),
    (position) =>
      new Color(3, 2.35, 1.5).multiplyScalar(
        lerp(0.8, 1, smoothstep(-0.05, 0.05, position.y - lamp.y)),
      ),
  );
  parts.add(
    CHAMBER,
    rod(lamp.clone().setY(lamp.y + 0.06), lamp.clone().setY(lamp.y + 0.17), 0.004, 6),
    PALETTE.fitting,
  );
  const board = at.y - 0.11;
  parts.add(
    CHAMBER,
    softBox([0.9, 0.022, 0.16], [at.x, board - 0.011, at.z + 0.09], 0.009),
    shade(PALETTE.wood, 1.3),
  );
  const books = [
    [-0.13, 0.024, 0.13, PALETTE.ink],
    [-0.102, 0.03, 0.115, PALETTE.linen],
    [-0.07, 0.026, 0.135, PALETTE.wool],
  ] as const;
  for (const [x, width, height, color] of books)
    parts.add(
      CHAMBER,
      softBox([width, height, 0.1], [at.x + x, board + height / 2, at.z + 0.08], 0.004),
      shade(color, 1.3),
    );
  const pot = at
    .clone()
    .add(new Vector3(0.09, 0, 0.1))
    .setY(board);
  parts.add(
    CHAMBER,
    turned(
      [
        [0.026, 0],
        [0.036, 0.058],
        [0.031, 0.056],
      ],
      [pot.x, pot.y, pot.z],
      20,
    ),
    shade(PALETTE.clay, 1.4),
  );
  for (let leaf = 0; leaf < 9; leaf += 1) {
    const angle = leaf * 2.4;
    const lean = 0.35 + 0.09 * (leaf % 5);
    const tip = (t: number): Vector3 =>
      pot
        .clone()
        .add(
          new Vector3(
            Math.cos(angle) * Math.sin(lean) * 0.13 * t,
            0.05 + (0.14 * t - 0.055 * lean * t * t * 1.6) * Math.cos(lean * 0.6),
            Math.sin(angle) * Math.sin(lean) * 0.07 * t,
          ),
        );
    parts.add(
      CHAMBER,
      rope(
        [0, 0.25, 0.5, 0.75, 1].map(tip),
        (t) =>
          0.002 +
          0.0115 * Math.sin(Math.min(1, t * 1.05) * Math.PI) ** 0.8 * smoothstep(0.1, 0.5, t),
        6,
      ),
      shade(leaf % 2 ? PALETTE.leaf : PALETTE.leafDark, 1.5),
    );
  }
}

function addBench({ parts, form }: Airlock): void {
  const top = form.floor + BENCH.height;
  const middle = (BENCH.from + BENCH.to) / 2;
  const length = BENCH.to - BENCH.from;
  const boards = 3;
  const pitch = BENCH.depth / boards;
  for (let i = 0; i < boards; i += 1)
    parts.add(
      CHAMBER,
      softBox(
        [pitch - 0.012, 0.032, length],
        [SIDE + 0.012 + (i + 0.5) * pitch, top - 0.016, middle],
        0.0095,
        [0, 0, 0],
        2,
      ),
      shade(PALETTE.wood, 0.94 + 0.06 * Math.sin(i * 2.3)),
    );
  for (const z of [BENCH.from + 0.09, BENCH.to - 0.09]) {
    parts.add(
      CHAMBER,
      softBox([BENCH.depth - 0.03, 0.035, 0.03], [SIDE + BENCH.depth / 2, top - 0.05, z], 0.009),
      PALETTE.shellDark,
    );
    parts.add(
      CHAMBER,
      rod(
        new Vector3(SIDE + BENCH.depth - 0.07, top - 0.055, z),
        new Vector3(SIDE + 0.006, top - 0.3, z),
        0.013,
        12,
      ),
      PALETTE.shellDark,
    );
  }
}

function addHungSuit({ parts, form, traits }: Airlock): void {
  // Its feet do not reach the floor.
  const foot = new Vector3(SUIT.x, form.floor + HANG, SUIT.z);
  const height = foot.y + HOOK_HEIGHT;
  const hook = new Vector3(SUIT.x - 0.035, height, BACK + 0.2);
  // A bracket holds the hook a little off the wall, so that the pack fits behind the suit.
  parts.add(
    CHAMBER,
    slab(0.07, 0.11, 0.014, 0.012).translate(hook.x, height + 0.05, BACK),
    PALETTE.fitting,
  );
  parts.add(
    CHAMBER,
    rope(
      [
        [0.05, -0.2],
        [0.05, -0.06],
        [0.046, -0.026],
        [0.03, -0.004],
        [0.008, 0.0],
        [-0.01, 0.012],
        [-0.012, 0.03],
        [0.002, 0.044],
        [0.018, 0.046],
      ].map(([y, z]) => hook.clone().add(new Vector3(0, y!, z!))),
      0.0095,
      12,
    ),
    PALETTE.steel,
  );
  const isWhole = traits.open > 0;
  addSuit(parts, foot, { turn: SUIT.turn + traits.sway * 0.05, hook, isWhole });
  // The wall behind it keeps its shade.
  wallShade(
    parts,
    { width: 0.02, height: 0.7, radius: 0.01, cornerSteps: 4 },
    new Vector3(SUIT.x + 0.02, form.floor + 1.2, BACK + 0.002),
    { reachMeters: 0.42, strength: 0.6 },
  );
  if (!isWhole) return;
  for (const side of [-1, 1])
    addBoot(
      parts,
      new Vector3(SIDE + 0.2, form.floor, 0.02 + side * 0.075),
      Math.PI / 2 + side * 0.06 + traits.sway * 0.05,
    );
}
