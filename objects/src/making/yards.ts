import { drawnOut, grows, laid, rises } from '../kit/making';
import type { Part } from '../kit/making-parts';
import { byHand, SINK_METERS, setFront, type Window } from '../kit/making-ways';
import { PALETTE } from '../kit/palette';
import { big } from './halls';
import { box, felled, lifted, loadIn, type Site, tilted, usedUp } from './site';

/** The three balls are blown up one after another, each out of its own dish. */
export function oxygenPlant(site: Site): void {
  const mast = { foot: [-6.45, 0, 1.3], toward: [0, 1] } as const;
  const winch = [-6.45, 0.3, -6.4] as const;
  const up = [0.24, 0.32] as const;
  site
    .others(0.34)
    .marks({ x: [-7.2, 7.2], z: [-5, 4.6] }, 0.2)
    .crate({ x: [-5.85, 0.06], y: [-0.2, 3.1], z: [1, 4.3] }, [0.02, 0.1])
    .crate({ x: [0.02, 2.75], y: [-0.2, 3.15], z: [1.1, 4.65] }, [0.09, 0.17])
    .cart([4.6, 5.6], [2.6, 1.2, 4.4], [0.17, 0.2], 0.94, 0.4)
    .stack('roll', { at: [-3.4, 6.6], along: 'x', length: 4 }, [0.17, 0.21], [0.28, 0.62])
    .winch(winch, up, 0.33)
    .pull(winch, [-6.45, 6.2, 1.3], up, mast)
    .add(
      tilted(
        big('hard', 6, ({ high }) => high.y > 6),
        up,
        mast,
      ),
    );
  [-4.85, 0, 4.85].forEach((x, i) => {
    const stands = 0.12 + i * 0.05;
    const start = 0.26 + i * 0.12;
    site.add(
      // Ring, posts, and dish: whatever carries a ball stands before the ball is blown up.
      rises(
        big('hard', 0.3, (part) => isAt(x)(part) && part.high.y < 2),
        [stands, stands + 0.08],
      ),
      grows(
        big('canvas', 3, (part) => isAt(x)(part) && part.low.y > 1.1),
        [start, start + 0.15],
        { from: [x, 1.35, -2.65] },
      ),
    );
  });
}

const isAt =
  (x: number) =>
  ({ low, high }: Pick<Part, 'low' | 'high'>): boolean =>
    low.x > x - 2.5 && high.x < x + 2.5 && high.z < 0;

/** Two crates, and two bags of cloth that rise as the water comes in. */
export function waterPlant(site: Site): void {
  const isGauge = ({ mesh, low, high }: Part): boolean =>
    !/^(glow|lamp|ground|contact)/.test(mesh.name) &&
    low.x > 2.9 &&
    high.x < 4.7 &&
    low.z > 1 &&
    high.z < 2.15 &&
    low.y > 0.3 &&
    high.y < 4.7;
  const isTank =
    (x: number, z: number, reach: number) =>
    ({ mesh, low, high, middle }: Part): boolean => {
      if (!/^(canvas|hard)$/.test(mesh.name)) return false;
      const isNear = Math.hypot(middle.x - x, middle.z - z) < reach;
      const isWrapped =
        low.x > x - reach - 0.6 && high.x < x + reach + 0.6 && high.z < z + reach + 0.6;
      if (mesh.name === 'hard') return isNear && low.y > 3.8 && Math.abs(middle.x - x) < 0.6;
      return isNear && isWrapped && high.y > 1.3 && middle.y > 0.9;
    };
  const isLarge = isTank(3.2, -1.55, 3.7);
  site
    .others(0.3)
    .marks({ x: [-8.6, 6.9], z: [-5, 4.5] }, 0.18)
    .crate({ x: [-8.5, -4.2], y: [-0.25, 2.75], z: [-1.65, 2.7] }, [0.02, 0.1])
    .crate({ x: [-2.4, 0.45], y: [-0.2, 3.12], z: [-0.05, 4.45] }, [0.09, 0.17])
    .cart([-4.6, 5.4], [-2.2, 1.2, 4], [0.17, 0.2], 0.94, 2.6)
    .stack('roll', { at: [4.4, 6.4], along: 'x', length: 6 }, [0.14, 0.18], [0.2, 0.44])
    .add(
      lifted(big('canvas', 1, isTank(-3.1, -2.75, 2.4)), [0.2, 0.34]),
      lifted(big('hard', 1, isTank(-3.1, -2.75, 2.4)), [0.2, 0.34]),
      // The gauge is sewn into the cloth. Without it the tank would fill with an open slit.
      lifted(
        { test: (part) => isGauge(part) || (part.sizeMeters > 1 && isLarge(part)) },
        [0.32, 0.6],
      ),
      // Rails and rungs are one ladder, and it is leaned against the full tank.
      tilted(
        big(
          ['hard', 'fittings'],
          0.3,
          ({ low, high }) => low.x > 4.4 && high.x < 6.6 && low.z > -0.8 && high.z < 0.8,
        ),
        [0.61, 0.69],
        { foot: [6.4, 0, 0], toward: [1, 0] },
      ),
    )
    .lastly(
      [0.74, 0.945],
      { x: [-2.3, 0.4], y: [-0.2, 0.7], z: [4.3, 5.8] },
      { x: [0.5, 2.8], y: [-0.2, 2.2], z: [2.5, 3.4] },
      { x: [6.9, 9.3], y: [-0.2, 2.5], z: [1.1, 4.1] },
      { x: [-9.8, -6.4], y: [-0.2, 2], z: [2.7, 4] },
      { x: [6, 9.6], y: [-0.4, 1.2], z: [-4, -2] },
    );
}

/** Four batteries weigh ten tons each: the ship's carrier has to fly four times. */
export function batteryBank(site: Site): void {
  const xs = [-2.85, -0.5, 1.8, 4.1];
  /** From and to which x the pipes end, and when they are laid. */
  const pipes = [
    [-2, 0, 0.24],
    [0, 2, 0.355],
    [2, 5, 0.46],
  ] as const;
  site.others(0.16).marks({ x: [-4.2, 5.4], z: [-1.9, 1.9] }, 0.3);
  for (const [i, x] of xs.entries())
    site.crate({ x: [x - 1.16, x + 1.16], y: [-0.2, 2.3], z: [-1.75, 1.75] }, [
      0.02 + i * 0.115,
      0.1 + i * 0.115,
    ]);
  site
    .cart([-6.2, 4.4], [-3.4, 0.9, 1.6], [0.11, 0.14], 0.94, 2.4)
    .stack('roll', { at: [1.6, 6], along: 'x', length: 5 }, [0.4, 0.44], [0.55, 0.7])
    .add(
      // As soon as two stand, the pipe between them is laid in front, and so on.
      ...pipes.map(([least, most, comes]) =>
        rises(
          big(
            'hard',
            1.7,
            ({ low, high }) => high.y < 0.8 && low.z > 1 && high.x > least && high.x <= most,
          ),
          [comes, comes + 0.07],
        ),
      ),
      // The awning: two poles on their brackets go up together, and the cloth is drawn over them.
      rises(
        big(
          'hard',
          0.4,
          ({ low, high, mesh }) => mesh.name === 'hard' && low.y > 1.85 && high.x - low.x < 0.3,
        ),
        [0.46, 0.52],
        { inTurn: [1, 0, 0], overlap: 0.7 },
      ),
      lifted(
        big('hard', 9, ({ low }) => low.y > 1.9),
        [0.48, 0.55],
      ),
      drawnOut(big('canvas', 9), [0.55, 0.7], { along: [1, 0, 0] }),
      drawnOut(
        big('canvas', 6, ({ low, high }) => high.x - low.x < 0.6),
        [0.7, 0.82],
        { along: [0, 0, 1], inTurn: [1, 0, 0] },
      ),
    )
    .lastly(
      [0.82, 0.945],
      { x: [-4.4, 5.6], y: [-0.2, 0.5], z: [-3.4, -2.6] },
      { x: [-6.3, -4.2], y: [-0.2, 1.5], z: [0.9, 3] },
    );
}

/** The bins come folded flat. Each is opened on its shelf, before the next shelf goes in. */
export function storesRack(site: Site): void {
  const frames = [-2.95, 0, 2.95];
  site
    .others(0.86)
    .marks({ x: [-3.3, 3.3], z: [-0.95, 0.95] }, 0.14)
    .cart([-4.6, 2.6], [-6, -0.2, 3.4], [0.02, 0.05], 0.94, 0.3)
    // Its poles become the frames and then the beams of the shelves.
    .stack('poles', { at: [-0.4, 2.9], along: 'x', length: 3 }, [0.01, 0.05], [0.07, 0.66]);
  for (const [i, x] of frames.entries())
    site.add(
      tilted(
        big(
          'hard',
          2.5,
          ({ low, high, middle }) => Math.abs(middle.x - x) < 0.2 && high.x - low.x < 0.5,
        ),
        [0.07 + i * 0.025, 0.12 + i * 0.025],
        { foot: [x, 0, 0], toward: [-1, 0] },
      ),
    );
  site.add(
    // The cross at the back is what keeps the frames from falling over.
    drawnOut(
      big('hard', 5.9, ({ low, high }) => high.y - low.y > 2),
      [0.16, 0.2],
      { along: [1, 0, 0], maybe: true },
    ),
  );
  const opened: number[] = [];
  for (const level of [0, 1, 2]) {
    const start = 0.19 + level * 0.225;
    const y = 0.25 + level * 0.775;
    site.add(
      drawnOut(
        big('hard', 5.9, ({ low, high }) => low.y > y - 0.12 && high.y < y + 0.12),
        [start, start + 0.04],
        { along: [1, 0, 0], inTurn: [0, 0, 1], maybe: true },
      ),
      laid(
        big(
          'hard',
          1.2,
          ({ low, high }) => low.y > y - 0.05 && high.y < y + 0.14 && high.z - low.z > 1.1,
        ),
        [start + 0.03, start + 0.08],
        { along: [1, 0, 0], overlap: 0.7, maybe: true },
      ),
    );
    for (const [i, x] of [-2.1, -0.7, 0.7, 2.1].entries()) {
      const bin = loadIn({ x: [x - 0.75, x + 0.75], y: [y + 0.02, y + 0.73], z: [-0.7, 0.7] });
      const opens = start + 0.08 + i * 0.03;
      opened.push(opens);
      site.add(drawnOut(bin, [opens, opens + 0.05], { along: [0, 1, 0], maybe: true }));
    }
  }
  site
    .passing(
      'pallet',
      (parts, name) => parts.add(name, box([1.5, 0.12, 1.1], [2.6, 0.06, 2.9]), PALETTE.woodDark),
      (where) => [rises(where, [0.03, 0.06], { goes: 0.9 })],
    )
    .passing(
      'folded',
      (parts, name) => {
        for (let i = 0; i < opened.length; i += 1)
          parts.add(name, box([1.25, 0.07, 0.9], [2.6, 0.17 + i * 0.08, 2.9]), PALETTE.linen);
      },
      // One folded bin leaves the pallet for each that opens on a shelf.
      (where) => [
        usedUp(
          rises(where, [0.05, 0.11], { inTurn: [0, 1, 0], overlap: 0.6 }),
          [opened[0]!, opened.at(-1)!],
          ({ middle }) => middle.y,
        ),
      ],
    )
    .add(
      drawnOut(
        big('canvas', 6, ({ low }) => low.y > 2.5),
        [0.85, 0.94],
        { along: [1, 0, 0] },
      ),
    );
}

/** The sail with its cells lies folded in the crate, and is drawn along the row once the frames stand. */
export function solarField(site: Site): void {
  const up = [0.16, 0.38] as const;
  const isFrame = ({ low, high }: Part): boolean =>
    high.x - low.x < 0.7 && low.y < 0.1 && high.y > 2.5;
  site
    .others(0.46)
    .marks({ x: [-12.8, 11], z: [-3, 3] }, 0.2)
    .crate({ x: [10.9, 12.8], y: [-0.2, 2.1], z: [-3, 3] }, [0.02, 0.1])
    .stack('poles', { at: [5, 7.6], along: 'x', length: 6 }, [0.09, 0.13], [0.15, 0.24])
    .cart([9.4, 5.2], [11.4, 1, 2.8], [0.1, 0.13], 0.94, 2.4)
    .add(
      // The frames hang on their line, so one pull from the crate brings up the whole row.
      felled(big('hard', 5.5, isFrame), up, [-1, 0]),
      felled(big('hard', 20), up, [-1, 0]),
      drawnOut(
        big(
          ['canvas', 'hard', 'cells', 'fittings'],
          0,
          ({ mesh, low, high, middle }) =>
            low.y > 0.35 &&
            middle.x < 11.15 &&
            low.x > -12.7 &&
            (mesh.name === 'cells' || (middle.z > -0.9 && middle.z < 0.9 && high.z - low.z > 3)),
        ),
        [0.38, 0.84],
        { along: [-1, 0, 0], from: [11.1, 1, 0] },
      ),
    );
}

/** The sheet, the plates in the middle, and the mats from there outward. Bags hold the rim. */
export function landingPad(site: Site): void {
  const reachOf = ({ middle }: Part): number => Math.hypot(middle.x, middle.z);
  const rings = [
    [5, 7.4, 0.36, 0.48],
    [7.4, 10.2, 0.46, 0.62],
    [10.2, 13, 0.62, 0.86],
  ] as const;
  const roll = { z: -16.9, length: 18 };
  site
    .others(0.24)
    .stack(
      'roll',
      { at: [0, roll.z], along: 'x', length: roll.length },
      [0.005, 0.04],
      [0.05, 0.21],
    )
    .add(
      unrolled(roll, [0.04, 0.22]),
      grows(
        big('hard', 2.4, (part) => reachOf(part) < 5.2 && part.high.y < 0.2),
        [0.22, 0.38],
        { from: [0, 0, 0], outward: true },
      ),
    );
  for (const [near, far, comes, done] of rings) {
    site.add(
      rises(
        big('canvas', 3.8, (part) => reachOf(part) >= near && reachOf(part) < far),
        [comes, done],
        { inTurn: true, overlap: 0.6 },
      ),
    );
  }
  for (const [i, x] of [-17.5, 17.5].entries())
    site.passing(
      'mats',
      (parts, name) => {
        for (let k = 0; k < 8; k += 1)
          parts.add(name, box([3, 0.18, 2.6], [x, 0.1 + k * 0.21, 4]), PALETTE.canvas);
      },
      (where) => [
        usedUp(
          rises(where, [0.16 + i * 0.05, 0.24 + i * 0.05], { inTurn: [0, 1, 0], overlap: 0.6 }),
          [0.36 + i * 0.02, 0.8 + i * 0.02],
          ({ middle }) => middle.y,
        ),
      ],
    );
}

/** The large sheet is rolled off from one side, as wide as its roll at first. */
const unrolled = ({ z: start, length }: { z: number; length: number }, window: Window) =>
  byHand(big('canvas', 30), window, ({ low, high }, own) => (x, y, z, out) => {
    const reach = high.z - low.z;
    setFront(out, (z - low.z) / reach, own);
    const narrow = length / (high.x - low.x) - 1;
    [out.x, out.y, out.z] = [x * narrow, -SINK_METERS - Math.max(0, y), start - z];
  });
