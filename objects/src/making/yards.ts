import { drawnOut, grows, laid, rises } from '../kit/making';
import type { Part } from '../kit/making-parts';
import { PALETTE } from '../kit/palette';
import { big } from './halls';
import { box, lifted, loadIn, type Site, tilted } from './site';

/** The three balls are blown up one after another, each out of its own dish. */
export function oxygenPlant(site: Site): void {
  site
    .others(0.22)
    .crate({ x: [-5.85, 0.06], y: [-0.2, 3.1], z: [1, 4.3] }, [0.03, 0.12])
    .crate({ x: [0.02, 2.75], y: [-0.2, 3.15], z: [1.1, 4.65] }, [0.13, 0.21])
    .pull([-6.45, 0.3, -5.4], [-6.45, 6.2, 1.3], [0.24, 0.32], {
      foot: [-6.45, 0, 1.3],
      toward: [0, 1],
    })
    .add(
      tilted(
        big('hard', 6, ({ high }) => high.y > 6),
        [0.24, 0.32],
        {
          foot: [-6.45, 0, 1.3],
          toward: [0, 1],
        },
      ),
    );
  [-4.85, 0, 4.85].forEach((x, i) => {
    const start = 0.33 + i * 0.12;
    site.add(
      lifted(
        big(
          ['hard'],
          0.3,
          ({ low, high, middle }) => isAt(x)({ middle }) && low.y > 0.1 && high.y < 2,
        ),
        [start, start + 0.04],
      ),
      grows(
        big('canvas', 3, ({ low, middle }) => isAt(x)({ middle }) && low.y > 1.1),
        [start + 0.04, start + 0.17],
        { from: [x, 1.35, -2.65] },
      ),
    );
  });
}
const isAt =
  (x: number) =>
  ({ middle }: Pick<Part, 'middle'>): boolean =>
    Math.abs(middle.x - x) < 2.4 && middle.z < -0.3;

/** Two crates, and two bags of cloth that rise as the water comes in. */
export function waterPlant(site: Site): void {
  const tank = (x: number, z: number, reach: number) =>
    big(['canvas', 'hard'], 1, ({ mesh, low, high, middle }) => {
      const isNear = Math.hypot(middle.x - x, middle.z - z) < reach;
      const isWrapped =
        low.x > x - reach - 0.6 && high.x < x + reach + 0.6 && high.z < z + reach + 0.6;
      if (mesh.name === 'hard') return isNear && low.y > 3.8 && Math.abs(middle.x - x) < 0.6;
      return isNear && isWrapped && high.y > 1.3 && middle.y > 0.9;
    });
  site
    .others(0.2)
    .crate({ x: [-8.5, -4.2], y: [-0.25, 2.75], z: [-1.65, 2.7] }, [0.03, 0.12])
    .crate({ x: [-2.4, 0.45], y: [-0.2, 3.12], z: [-0.05, 4.45] }, [0.13, 0.21])
    .stack('roll', { at: [4.4, 6.4], along: 'x', length: 6 }, [0.14, 0.18], 0.36)
    .add(
      lifted(tank(-3.1, -2.75, 2.4), [0.24, 0.38]),
      lifted(tank(3.2, -1.55, 3.7), [0.37, 0.64]),
      grows(
        big('hard', 5.5, ({ low, high }) => low.x > 4 && low.y < 0.1 && high.y > 5),
        [0.66, 0.72],
        { outward: true, inTurn: [1, 0, 0], overlap: 0.8 },
      ),
      grows(
        big(
          ['hard', 'canvas', 'sight', 'fittings'],
          0,
          ({ mesh, low, high }) =>
            (mesh.name !== 'canvas' || high.x - low.x < 1.6) &&
            low.x > 2.9 &&
            high.x < 4.6 &&
            low.z > 1 &&
            high.z < 2.1 &&
            low.y > 0.3 &&
            high.y < 4.6,
        ),
        [0.64, 0.7],
        { from: [3.75, 0.5, 1.6] },
      ),
    );
}

/** Four batteries weigh ten tons each: the ship's carrier has to fly four times. */
export function batteryBank(site: Site): void {
  const xs = [-2.85, -0.5, 1.8, 4.1];
  site.others(0.36);
  for (const [i, x] of xs.entries())
    site.crate({ x: [x - 1.16, x + 1.16], y: [-0.2, 2.3], z: [-1.75, 1.75] }, [
      0.02 + i * 0.12,
      0.11 + i * 0.12,
    ]);
}

/** The bins come folded flat. Each is opened on its shelf, before the next shelf goes in. */
export function storesRack(site: Site): void {
  const frames = [-2.95, 0, 2.95];
  for (const [i, x] of frames.entries())
    site.add(
      tilted(
        big(
          'hard',
          2.5,
          ({ low, high, middle }) => Math.abs(middle.x - x) < 0.2 && high.x - low.x < 0.5,
        ),
        [0.08 + i * 0.025, 0.13 + i * 0.025],
        { foot: [x, 0, 0], toward: [-1, 0] },
      ),
    );
  for (const level of [0, 1, 2]) {
    const start = 0.19 + level * 0.23;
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
      site.add(drawnOut(bin, [opens, opens + 0.05], { along: [0, 1, 0], maybe: true }));
    }
  }
  site
    .others(0.86)
    .passing(
      'pallet',
      (parts, name) => {
        parts.add(name, box([1.5, 0.12, 1.1], [2.6, 0.06, 2.9]), PALETTE.woodDark);
        for (let i = 0; i < 7; i += 1)
          parts.add(name, box([1.25, 0.09, 0.9], [2.6, 0.17 + i * 0.1, 2.9]), PALETTE.linen);
      },
      (where) => [rises(where, [0.02, 0.09], { goes: 0.62 })],
    )
    .stack('poles', { at: [-0.4, 2.9], along: 'x', length: 3 }, [0.005, 0.05], 0.18);
}

/** The sail with its cells lies folded in the crate, and is drawn along the row once the frames stand. */
export function solarField(site: Site): void {
  site
    .others(0.3)
    .crate({ x: [10.9, 12.8], y: [-0.2, 2.1], z: [-3, 3] }, [0.03, 0.12])
    .stack('poles', { at: [6, 5.4], along: 'x', length: 6 }, [0.12, 0.16], 0.32)
    .add(
      tilted(
        big('hard', 5.5, ({ low, high }) => high.x - low.x < 0.6 && low.y < 0.1 && high.y > 2.5),
        [0.15, 0.33],
        { toward: [-1, 0], inTurn: [-1, 0, 0], overlap: 0.4 },
      ),
      drawnOut(big('hard', 20), [0.33, 0.43], { along: [-1, 0, 0] }),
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
        [0.45, 0.72],
        { along: [-1, 0, 0], from: [11.1, 1, 0] },
      ),
    );
}

/** The sheet, the plates in the middle, and the mats from there outward. Bags hold the rim. */
export function landingPad(site: Site): void {
  const reachOf = ({ middle }: Part): number => Math.hypot(middle.x, middle.z);
  const rings = [
    [5, 7.4, 0.36, 0.5],
    [7.4, 10.2, 0.48, 0.64],
    [10.2, 13, 0.62, 0.8],
  ] as const;
  site.stack('roll', { at: [-6, -18], along: 'x', length: 7 }, [0.005, 0.03], 0.2).add(
    grows(big('canvas', 30), [0.03, 0.18], { from: [0, -0.1, 0], outward: true }),
    grows(
      big('hard', 2.4, (part) => reachOf(part) < 5.2 && part.high.y < 0.2),
      [0.16, 0.36],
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
        for (let k = 0; k < 6; k += 1)
          parts.add(name, box([3, 0.2, 2.6], [x, 0.12 + k * 0.23, 4]), PALETTE.canvas);
      },
      (where) => [rises(where, [0.18 + i * 0.05, 0.24 + i * 0.05], { goes: 0.56 + i * 0.16 })],
    );
}
