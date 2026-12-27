import { type Color, Vector3 } from 'three';
import { blend, PALETTE, shade } from '../../kit/palette';
import { gridSurface, type PartBin, softBox } from '../../kit/shapes';
import type { Pane } from './berths';
import { CARGO_STEPS, HOLD, YARD_STEPS } from './plan';
import { cord, rod, type Spot, upright } from './shapes';
import type { Veils } from './veils';

const FLOOR = HOLD.floor;
/** Inside of the hold, as far as one sees it through the wide door. */
const ROOM = {
  left: -4.44,
  right: 1.34,
  back: -3.2,
  front: HOLD.depth / 2 - HOLD.set - 0.4,
  top: 5.9,
};
const v = (x: number, y: number, z: number): Vector3 => new Vector3(x, y, z);

type Size = [number, number, number];

/** Things that lie on a floor: x and z of the ship, and y from that floor. */
class Stow {
  constructor(
    private readonly parts: PartBin,
    private readonly group = 'hold',
    private readonly floor: number = FLOOR,
  ) {}

  box(size: Size, [x, y, z]: Size, color: Color, radius = 0, turn = 0): void {
    this.parts.add(this.group, softBox(size, [x, this.floor + y, z], radius, [0, turn, 0]), color);
  }

  rod(from: Size, to: Size, radius: number, color: Color, sides = 6): void {
    this.parts.add(
      this.group,
      rod(
        v(from[0], this.floor + from[1], from[2]),
        v(to[0], this.floor + to[1], to[2]),
        radius,
        sides,
      ),
      color,
    );
  }

  /** A crate as everything here came in one: a painted box with dark edges and two webbing straps. */
  crate([w, h, d]: Size, [x, y, z]: Size, color: Color, turn = 0): void {
    this.box([w, h, d], [x, y + h / 2, z], color, 0.05, turn);
    const [cos, sin] = [Math.cos(turn), Math.sin(turn)];
    for (const side of [-1, 1]) {
      const off = side * w * 0.28;
      this.box(
        [0.06, h + 0.024, d + 0.024],
        [x + off * cos, y + h / 2, z - off * sin],
        PALETTE.webbing,
        0,
        turn,
      );
    }
    this.box([w + 0.02, 0.05, d + 0.02], [x, y + 0.045, z], PALETTE.fitting, 0, turn);
    this.box([w + 0.02, 0.04, d + 0.02], [x, y + h - 0.16, z], shade(color, 0.6), 0, turn);
  }

  /** Walls and roofs of houses stand on edge like books, with felt between them. */
  panels(count: number, [x, y, z]: Size, [long, high]: readonly [number, number]): void {
    for (let i = 0; i < count; i += 1) {
      const color =
        i % 3 === 1 ? PALETTE.shell : i % 3 === 2 ? PALETTE.canvas : PALETTE.shellInside;
      this.box(
        [0.13, high - (i % 2) * 0.12, long],
        [x + i * 0.17, y + (high - (i % 2) * 0.12) / 2, z],
        color,
      );
      this.box([0.14, 0.05, long + 0.01], [x + i * 0.17, y + high * 0.62, z], PALETTE.webbing);
    }
    for (const end of [-1, 1])
      this.box(
        [count * 0.17 + 0.2, 0.09, 0.09],
        [x + ((count - 1) * 0.17) / 2, y + 0.05, z + end * long * 0.36],
        PALETTE.woodDark,
      );
  }

  /** Rolled skins of houses in a pyramid. */
  rolls([x, y, z]: Size, long: number, rows: number): void {
    for (let row = 0; row < rows; row += 1)
      for (let i = 0; i < rows - row; i += 1) {
        const at = x + (i - (rows - row - 1) / 2) * 0.56;
        const up = y + 0.28 + row * 0.49;
        this.rod(
          [at, up, z - long / 2],
          [at, up, z + long / 2],
          0.275,
          i % 2 ? PALETTE.canvas : PALETTE.lining,
          12,
        );
        for (const s of [-0.3, 0.3])
          this.rod(
            [at, up, z + s * long - 0.03],
            [at, up, z + s * long + 0.03],
            0.285,
            PALETTE.webbing,
            12,
          );
      }
  }

  drum([x, y, z]: Size, color: Color): void {
    this.parts.add(
      this.group,
      upright(
        [
          [0.02, 0],
          [0.29, 0],
          [0.3, 0.03],
          [0.285, 0.3],
          [0.3, 0.33],
          [0.285, 0.36],
          [0.3, 0.84],
          [0.28, 0.87],
          [0.02, 0.86],
        ],
        [x, this.floor + y, z],
        14,
      ),
      color,
    );
  }
}

/** The room itself: ribs that take the lashings, boards on the floor, and a strip of lamps. */
function addRoom(parts: PartBin, veils: Veils): Vector3 {
  const { left, right, back, front, top } = ROOM;
  const wall = blend(PALETTE.shellInside, PALETTE.shell, 0.3);
  const face = (rows: Vector3[][], color: Color): void => {
    parts.add('hold', gridSurface(rows), color);
  };
  const zs = Array.from({ length: 7 }, (_, i) => back + ((front - back) * i) / 6);
  const side = (x: number): Vector3[][] =>
    [FLOOR, FLOOR + 1.1, FLOOR + 2.3, FLOOR + 3.5, top].map((y) => zs.map((z) => v(x, y, z)));
  face(side(left), wall);
  face(side(right), wall);
  const xs = Array.from({ length: 6 }, (_, i) => left + ((right - left) * i) / 5);
  face(
    [FLOOR, FLOOR + 1.5, FLOOR + 3, top].map((y) => xs.map((x) => v(x, y, back))),
    wall,
  );
  face(
    xs.map((x) => zs.map((z) => v(x, top, z))),
    shade(wall, 0.9),
  );
  face(
    xs.map((x) => zs.map((z) => v(x, FLOOR + 0.004, z))),
    blend(PALETTE.wood, PALETTE.fitting, 0.45),
  );
  const stow = new Stow(parts);
  for (const z of zs.slice(1)) {
    for (const x of [left + 0.05, right - 0.05])
      stow.box([0.1, top - FLOOR, 0.14], [x, (top - FLOOR) / 2, z - 0.1], PALETTE.shellDark);
    stow.box(
      [right - left, 0.14, 0.14],
      [(left + right) / 2, top - FLOOR - 0.07, z - 0.1],
      PALETTE.shellDark,
    );
  }
  for (const y of [0.7, 1.7, 2.7])
    for (const x of [left + 0.12, right - 0.12])
      stow.box([0.05, 0.08, front - back], [x, y, (front + back) / 2], PALETTE.steel);
  addWayUp(stow);
  // Rails in the floor, bright from use, on which everything rolls toward the door.
  for (const x of [-2.5, -1.25, 0])
    stow.box([0.1, 0.012, front - back], [x, 0.008, (front + back) / 2], PALETTE.steel);
  for (const z of [front - 1.3, back + 1.6]) {
    stow.box([2.5, 0.07, 0.24], [-1.3, top - FLOOR - 0.17, z], PALETTE.shellDark);
    veils.add(
      'holdlamps',
      softBox([2.3, 0.03, 0.15], [-1.3, top - 0.22, z], 0),
      PALETTE.linen,
      0.97,
    );
  }
  return v(-1.3, top - 0.45, (front + back) / 2 + 0.6);
}

/**
 * How one gets out of the hold and up without a suit: a ladder at the back wall to a hatch in the
 * roof, and beside it the door to the lock. The load hides the door until nearly all of it is gone.
 */
function addWayUp(stow: Stow): void {
  const { back, top } = ROOM;
  const [x, z, high] = [-1.42, back + 0.16, top - FLOOR];
  const iron = PALETTE.steel;
  for (const side of [-1, 1]) {
    stow.box([0.05, high, 0.05], [x + side * 0.23, high / 2, z], PALETTE.accent);
    for (const y of [1, 2.6, 4.2])
      stow.box([0.05, 0.05, 0.14], [x + side * 0.23, y, z - 0.08], PALETTE.shellDark);
  }
  for (let y = 0.3; y < high - 0.1; y += 0.32)
    stow.rod([x - 0.23, y, z], [x + 0.23, y, z], 0.018, iron);
  // The hatch stands a hand below the roof, with a wheel in its middle.
  stow.box([1.06, 0.1, 1.06], [x, high - 0.05, z + 0.42], PALETTE.shellDark, 0.04);
  stow.box([0.86, 0.06, 0.86], [x, high - 0.12, z + 0.42], PALETTE.shell, 0.02);
  stow.rod([x, high - 0.22, z + 0.42], [x, high - 0.12, z + 0.42], 0.15, PALETTE.accent, 10);
  const [door, wide, tall] = [-0.1, 0.96, 2.02];
  stow.box(
    [wide + 0.2, tall + 0.12, 0.06],
    [door, (tall + 0.12) / 2, back + 0.03],
    PALETTE.shellDark,
    0.02,
  );
  stow.box([wide, tall, 0.06], [door, tall / 2 + 0.02, back + 0.07], PALETTE.shell, 0.02);
  stow.box([0.3, 0.44, 0.02], [door, 1.52, back + 0.11], PALETTE.shellDark);
  stow.box([0.24, 0.38, 0.02], [door, 1.52, back + 0.116], PALETTE.linen);
  stow.box([0.26, 0.05, 0.05], [door + 0.3, 1.02, back + 0.13], PALETTE.accent);
}

/** Crates between the legs of the ship for 12. Those beside the door leave first. */
export function addYard(parts: PartBin, step: number, random: () => number): void {
  const stow = new Stow(parts, 'hard', 0);
  const colors = [PALETTE.shell, PALETTE.shellInside, PALETTE.ballast, shade(PALETTE.shell, 0.8)];
  const at = (angle: number, reach: number): [number, number, number] => [
    Math.sin(angle) * reach,
    0.09,
    Math.cos(angle) * reach,
  ];
  const piles = [3.45, 3.8, 1.93, 2.28, 4.12, 4.46];
  piles
    .slice(0, Math.round((piles.length * (YARD_STEPS - 1 - step)) / (YARD_STEPS - 1)))
    .forEach((angle, i) => {
      const [x, y, z] = at(angle, 5.7);
      const turn = angle + (random() - 0.5) * 0.12;
      // Boards keep the crates off the cold ground, and have sunk into it.
      for (const side of [-0.45, 0.45])
        stow.box(
          [1.62, 0.26, 0.16],
          [x + Math.sin(angle) * side, -0.04, z + Math.cos(angle) * side],
          PALETTE.woodDark,
          0,
          turn,
        );
      const tall = 1.1 + random() * 0.4;
      stow.crate([1.5, tall, 1.2], [x, y, z], colors[i % 4]!, turn);
      if (i % 3 !== 2)
        stow.crate(
          [1.15, 0.75, 0.95],
          [x, y + tall, z],
          colors[(i + 1) % 4]!,
          turn + (random() - 0.5) * 0.2,
        );
    });
}

/** What is still in the hold. Step 0 is the first evening, and at the last step it is empty. */
export function addCargo(
  parts: PartBin,
  veils: Veils,
  step: number,
  random: () => number,
): Vector3 {
  const lamp = addRoom(parts, veils);
  const stow = new Stow(parts);
  const { left, right, back, front } = ROOM;
  const green = PALETTE.shell;
  const pale = PALETTE.shellInside;
  // From the back to the door. Whatever is nearest to the door leaves first.
  const loads: (() => void)[] = [
    () => {
      stow.crate([2.6, 2.5, 1.7], [left + 1.6, 0, back + 1], green);
      stow.crate([2.4, 2.3, 1.7], [right - 1.45, 0, back + 1], shade(green, 0.85));
      stow.crate([1.9, 1.1, 1.4], [left + 1.7, 2.5, back + 1], pale);
    },
    () => {
      stow.panels(9, [left + 0.55, 0, back + 3.4], [2.6, 2.7]);
      stow.crate([1.5, 1.3, 1.3], [right - 1, 0, back + 2.8], PALETTE.ballast);
      stow.crate([1.2, 0.9, 1.1], [right - 1.1, 1.3, back + 2.8], green, 0.08);
    },
    () => {
      stow.rolls([right - 1.45, 2.3, back + 1], 1.6, 3);
      stow.crate([1.1, 1, 1], [right - 0.8, 0, back + 4.1], shade(green, 0.9), 0.05);
      stow.crate([1.3, 0.8, 1], [left + 1.2, 2.72, back + 3.3], pale, 0.05);
    },
    () => {
      stow.panels(8, [left + 0.5, 0, front - 1.2], [2.2, 2.9]);
      stow.crate([1.2, 1.2, 1.1], [right - 1.9, 0, front - 1.75], green, -0.06);
      stow.crate([0.9, 0.7, 0.8], [right - 1.95, 1.2, front - 1.75], PALETTE.accent, 0.12);
    },
    () => {
      stow.crate([1.35, 1.35, 1.2], [right - 0.95, 0, front - 0.78], pale, 0.04);
      stow.crate([1.1, 0.9, 1], [right - 0.95, 1.35, front - 0.8], green, -0.07);
      stow.crate([0.8, 0.6, 0.7], [right - 1.05, 2.25, front - 0.75], PALETTE.ballast, 0.1);
      stow.drum([-1.5, 0, front - 0.7], PALETTE.ink);
      stow.drum([-0.86, 0, front - 0.95], PALETTE.shellInside);
    },
  ];
  loads.slice(0, CARGO_STEPS - 1 - step).forEach((load) => load());
  if (step === 0) return lamp;
  // Straps that held what is gone hang on the rails, and one bay is a workshop from the first week.
  for (let i = 0; i < Math.min(step + 1, 5); i += 1) {
    const z = front - 0.5 - i * 1.15;
    const long = 0.7 + random() * 0.6;
    stow.box([0.02, long, 0.06], [right - 0.17, 2.7 - long / 2, z], PALETTE.webbing);
    stow.box([0.05, 0.08, 0.08], [right - 0.17, 2.66 - long, z], PALETTE.steel);
  }
  if (step >= 4) {
    stow.box([0.75, 0.07, 2.2], [left + 0.62, 0.92, front - 1.7], PALETTE.wood);
    for (const z of [front - 0.8, front - 2.6])
      stow.box([0.6, 0.88, 0.08], [left + 0.6, 0.44, z], PALETTE.woodDark);
    stow.box([0.04, 0.9, 1.9], [left + 0.18, 1.75, front - 1.7], PALETTE.woodDark);
    for (let i = 0; i < 6; i += 1)
      stow.box(
        [0.05, 0.22 + random() * 0.3, 0.07],
        [left + 0.22, 1.75 + random() * 0.1, front - 2.45 + i * 0.3],
        i % 2 ? PALETTE.steel : PALETTE.accent,
      );
    stow.box([0.4, 0.3, 0.5], [left + 0.62, 1.1, front - 1.2], PALETTE.ink);
  }
  if (step === CARGO_STEPS - 1) {
    // Nobody unloads any more. Long tables stand here when the whole town eats together.
    for (const x of [-2.2, -0.3]) {
      stow.box([0.8, 0.06, 2.6], [x, 0.76, -0.6], PALETTE.wood);
      stow.box([0.6, 0.72, 0.1], [x, 0.37, -1.5], PALETTE.woodDark);
      stow.box([0.6, 0.72, 0.1], [x, 0.37, 0.3], PALETTE.woodDark);
      for (const side of [-1, 1])
        stow.box([0.28, 0.05, 2.5], [x + side * 0.62, 0.45, -0.6], PALETTE.woodDark);
    }
    const line = Array.from({ length: 13 }, (_, i) => {
      const u = i / 12;
      return v(
        left + 0.2 + (right - left - 0.4) * u,
        FLOOR + 3.9 - 0.55 * Math.sin(Math.PI * u),
        front - 0.9 - 1.8 * u,
      );
    });
    parts.add('hold', cord(line, 0.01), PALETTE.fitting);
    line
      .slice(1, -1)
      .forEach((at) =>
        veils.add(
          'holdlamps',
          softBox([0.09, 0.12, 0.09], [at.x, at.y - 0.09, at.z], 0),
          PALETTE.linen,
          0.97,
        ),
      );
  }
  return lamp;
}

/**
 * The wide door as two openings, because the page limits the light of each. It throws light far out
 * over the ramp for whoever still unloads.
 */
export const mouthPanes = (): Pane[] =>
  [-1, 1].map((side) => ({
    center: v(
      HOLD.door.x + (side * HOLD.door.width) / 4,
      FLOOR + HOLD.door.height / 2,
      HOLD.depth / 2,
    ),
    heading: 0,
    width: HOLD.door.width / 2,
    height: HOLD.door.height,
  }));

/** Where people work in the hold. There is room for them once some of the load is gone. */
export function cargoSpots(step: number): Spot[] {
  const { left, right, front } = ROOM;
  const spots: Spot[] = [];
  if (step >= 1)
    spots.push({ at: v(right - 1.6, FLOOR, front - 1.1), heading: 0.3, seated: false });
  if (step >= 3)
    spots.push({ at: v(left + 2.4, FLOOR, front - 1.9), heading: -0.4, seated: false });
  // At the bench.
  if (step >= 4)
    spots.push({ at: v(left + 1.35, FLOOR, front - 1.5), heading: -Math.PI / 2, seated: false });
  return spots;
}
