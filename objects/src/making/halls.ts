import { Vector3 } from 'three';
import { pointAt as clinicAt } from '../../../buildings/clinic/form';
import { pointAt as foundryAt } from '../../../buildings/foundry/form';
import { LANTERN } from '../../../buildings/school/form';
import { drawnOut, grows, laid, rises } from '../kit/making';
import type { Part } from '../kit/making-parts';
import type { Where } from '../kit/making-ways';
import { PALETTE } from '../kit/palette';
import { type PartBin, rod } from '../kit/shapes';
import { drawnOver, lifted, loadIn, type Site, tilted } from './site';

/** Everything of these meshes that is at least so large, and for which `test` holds. */
export const big = (
  mesh: string | readonly string[],
  meters: number,
  test: (part: Part) => boolean = () => true,
): Where => ({ mesh, test: (part) => part.sizeMeters >= meters && test(part) });

const size = ({ low, high }: Part, axis: 'x' | 'y' | 'z'): number => high[axis] - low[axis];

/** The skin itself, and not a strap on it. */
const isSheet = ({ areaSquareMeters, sizeMeters }: Part): boolean =>
  areaSquareMeters > sizeMeters * 0.8;

/** Places on a section of a hall, a hand's width inside its skin. */
function hoopOn(at: (s: number) => Vector3, middle: Vector3, steps = 11): Vector3[] {
  return Array.from({ length: steps + 1 }, (_, i) => {
    const point = at(i / steps);
    const inward = middle.clone().sub(point).setX(0).normalize();
    return point.addScaledVector(inward, 0.24);
  });
}

/** The gate is turned up first, then one hoop after another, and the skin is drawn over them. */
export function workshop(site: Site): void {
  const gate = { foot: [-0.7, 0, 3.55], toward: [0, 1] } as const;
  site
    .others(0.6)
    .marks({ x: [-6.9, 5.4], z: [-6.1, 3.7] }, 0.2)
    .crate({ x: [4.8, 7.6], y: [-0.2, 3.05], z: [-0.8, 2.95] }, [0.02, 0.1])
    .stack('poles', { at: [1.6, 8.6], along: 'x', length: 6 }, [0.08, 0.12], [0.15, 0.36])
    .stack('roll', { at: [-0.7, -7.6], along: 'x', length: 8 }, [0.28, 0.32], [0.43, 0.6])
    .cart([7.4, 5], [6.2, 1.3, 2.9], [0.11, 0.14], 0.94, 0.7)
    .pull([-4.2, 0.3, -7.6], [-4.2, 7.1, 3.5], [0.15, 0.25], gate)
    .pull([2.2, 0.3, -7.6], [2.2, 6.1, 3.5], [0.15, 0.25], gate)
    .winch([-4.2, 0.3, -7.6], [0.15, 0.25], 0.26)
    .winch([2.2, 0.3, -7.6], [0.15, 0.25], 0.26)
    .add(
      tilted(
        big('hard', 13, ({ middle }) => middle.z > 3),
        [0.15, 0.25],
        gate,
      ),
      tilted(
        big('room', 11, (part) => size(part, 'z') < 0.35 && size(part, 'y') > 4),
        [0.25, 0.39],
        { toward: [0, 1], inTurn: [0, 0, -1], overlap: 0.4 },
      ),
      drawnOut(
        big('room', 8, (part) => size(part, 'z') > 7.5 && size(part, 'x') < 1),
        [0.37, 0.45],
        { along: [0, 0, -1], inTurn: [1, 0, 0] },
      ),
      ...drawnOver(
        [
          big('canvas', 4.6, (part) => part.middle.z < 3 && isSheet(part)),
          big('canvas', 4.6, (part) => part.middle.z < 3 && !isSheet(part)),
          big('room', 4.6, ({ low, high }) => high.y > 6.5 && low.z < -5),
        ],
        // From the back to the gate: drawn the other way, its folds would hang over the open gate.
        [0.43, 0.61],
        { along: [0, 0, 1], from: -6.2, to: 3.6 },
      ),
    )
    .lastly(
      [0.8, 0.945],
      { x: [7.6, 8.6], y: [-0.2, 2], z: [-0.5, 2] },
      { x: [8.6, 10.5], y: [-0.2, 1.5], z: [1, 3] },
      { x: [-12.3, -9.9], y: [-0.2, 1.2], z: [1.7, 3.4] },
      { x: [10.4, 11.9], y: [-0.2, 1.2], z: [1.4, 3] },
    );
}

/**
 * The furnace house is a part of the ship and comes in one piece. Around it stands a scaffold for
 * its coat, and the hall for the plates grows out to it.
 */
export function foundry(site: Site): void {
  const end = { foot: [9.2, 0, -0.45], toward: [1, 0] } as const;
  const isChute = ({ mesh, middle, high, low }: Part): boolean =>
    /^(hard|fittings|canvas)$/.test(mesh.name) &&
    middle.x < -4.3 &&
    high.x < -4 &&
    low.x > -10.8 &&
    Math.abs(middle.y - 1.4 * (middle.x + 10.7)) < 2.3 &&
    high.z < 1.2 &&
    middle.y > 0.7;
  const isTrestle = ({ low, high }: Part): boolean =>
    low.x > -7 && high.x < -6.4 && low.y < 0.05 && high.y > 4;
  site
    .others(0.6)
    .marks({ x: [-5.2, 9.8], z: [-3.6, 3.1] }, 0.3)
    .add(rises(loadIn({ x: [-5, 1.1], y: [-0.2, 0.6], z: [-3.4, 2.6] }), [0.02, 0.06]))
    .crate({ x: [-5.05, 1.1], y: [0.1, 7.9], z: [-3.2, 2.75] }, [0.02, 0.12])
    .crate({ x: [4.3, 7.2], y: [-0.2, 3.15], z: [1.5, 4.65] }, [0.12, 0.2])
    .cart([2.6, 5.2], [5.75, 1.4, 4], [0.2, 0.23], 0.94, 0.3)
    .stack('poles', { at: [5, 7.4], along: 'x', length: 6, rows: 2 }, [0.2, 0.24], [0.27, 0.37])
    .stack('roll', { at: [3.4, 9.4], along: 'x', length: 6 }, [0.22, 0.26], [0.39, 0.52])
    .scaffold({ x: [-4.7, 0.3], z: [3.05, 3.85], top: 8.4, window: [0.13, 0.24], goes: 0.58 })
    .scaffold({ x: [-4.7, 0.3], z: [-4.5, -3.7], top: 8.4, window: [0.15, 0.26], goes: 0.6 })
    .add(
      tilted(big('hard', 4, isTrestle), [0.18, 0.23], { toward: [-1, 0], inTurn: true }),
      lifted({ test: isChute }, [0.23, 0.32]),
      tilted(
        big('hard', 1.5, ({ low, high }) => low.x > 8.6 && high.x < 9.6 && high.y < 4.4),
        [0.24, 0.32],
        end,
      ),
    )
    .props(
      [
        [9.2, 3.2, -2.6],
        [9.2, 3.2, 1.7],
      ],
      [0.24, 0.32],
      { ...end, goes: 0.5 },
    )
    .hoops(
      [0.84, 0.66, 0.48, 0.3, 0.12].map((t) =>
        hoopOn((s) => foundryAt(t, s), foundryAt(t, 0.5).multiply(new Vector3(1, 0.3, 1))),
      ),
      [0.29, 0.4],
      { toward: [1, 0], goes: 0.55 },
    )
    .add(
      ...drawnOver(
        [true, false].map((sheet) =>
          big(
            'canvas',
            4.1,
            (part) => part.middle.x > 0.8 && part.middle.y < 4 && isSheet(part) === sheet,
          ),
        ),
        [0.39, 0.54],
        { along: [-1, 0, 0], from: -9.3, to: -0.5 },
      ),
      // The coat hangs from the edge of the roof and is let down, quilt by quilt.
      drawnOut(
        big('canvas', 1.5, ({ low, middle }) => low.y > 4.4 && middle.x < 1.2 && middle.x > -5),
        [0.46, 0.57],
        { along: [0, -1, 0] },
      ),
    );
  fins(site);
  site.add(
    rises(loadIn({ x: [0.8, 9.6], y: [-0.2, 0.9], z: [2.3, 3.5] }), [0.8, 0.9], {
      inTurn: [1, 0, 0],
      overlap: 0.4,
    }),
    // Its first plates are what the foundry shows for its work, so they come last.
    laid(loadIn({ x: [7.8, 12], y: [-0.1, 1.3], z: [3.2, 6.8] }), [0.86, 0.945], {
      along: [0, 1, 0],
      overlap: 0.6,
    }),
    rises(
      big('canvas', 6, ({ middle }) => middle.x < -8),
      [0.78, 0.9],
    ),
  );
}

/** The rail that cools the furnace: its forks stand on the hall, and the plates are pushed up out of it. */
function fins(site: Site): void {
  const [first, step, wide] = [1.35, 1.3, 0.62];
  const isAbove = ({ low, middle }: Part): boolean => middle.z < 0.2 && low.y > 3.8;
  site.add(
    // Each fork opens out of its foot on the hall.
    ...[2.2, 5, 7.8, 9.2].map((x, i) =>
      drawnOut(
        big(
          'hard',
          0.52,
          (part) =>
            isAbove(part) &&
            Math.abs(part.middle.x - x) < 0.3 &&
            size(part, 'z') > 0.3 &&
            part.sizeMeters < 1.7,
        ),
        [0.54 + i * 0.01, 0.57 + i * 0.01],
        { along: [0, 1, 0] },
      ),
    ),
    drawnOut(
      big(['hard', 'fittings'], 8, (part) => isAbove(part) && size(part, 'x') > 8),
      [0.58, 0.64],
      { along: [1, 0, 0] },
    ),
  );
  for (let i = 0; i < 7; i += 1) {
    const x = first + i * step;
    const start = 0.64 + i * 0.022;
    site.add(
      grows(
        big(
          'hard',
          0.3,
          (part) => isAbove(part) && part.low.y > 4.4 && Math.abs(part.middle.x - x) < wide,
        ),
        [start, start + 0.034],
        { line: [Math.cos(0.92), 0, -Math.sin(0.92)] },
      ),
    );
  }
}

/** A long skin on two rails. The hoops leave when it is full of air and stands by itself. */
export function clinic(site: Site): void {
  const bays = [
    { x: [-3.75, 1.85], window: [0.62, 0.68] },
    { x: [2, 7.95], window: [0.69, 0.75] },
  ] as const;
  const isOver = ({ middle, high }: Part): boolean => middle.z < 3.7 || high.y > 3;
  site
    .others(0.6)
    .marks({ x: [-9.4, 11.2], z: [-4.4, 4.4] }, 0.16)
    .crate({ x: [-8.4, -4.4], y: [-0.2, 3.2], z: [1.4, 5.15] }, [0.02, 0.1])
    .stack('poles', { at: [3.5, 9.4], along: 'x', length: 8 }, [0.08, 0.12], [0.17, 0.33])
    .stack('roll', { at: [5, 11.2], along: 'x', length: 7 }, [0.11, 0.15], [0.42, 0.59])
    .cart([-2.6, 7.2], [-4.6, 1.3, 4.6], [0.1, 0.13], 0.94, 0.3)
    .hoops(
      [0.13, 0.25, 0.37, 0.49, 0.61, 0.73, 0.85].map((t) =>
        hoopOn((s) => clinicAt(t, s), new Vector3(0, 1.2, 0)),
      ),
      [0.18, 0.34],
      { toward: [-1, 0], goes: 0.64 },
    )
    .add(
      drawnOut(
        big('room', 14, ({ high }) => high.y < 0.6),
        [0.09, 0.2],
        { along: [1, 0, 0] },
      ),
      // The two rails are carried up whole, and stay on the hoops.
      lifted(
        big('hard', 18, ({ low }) => low.y > 3.5),
        [0.33, 0.41],
        { inTurn: [0, 0, -1], overlap: 0.6 },
      ),
      ...drawnOver(
        [
          big('canvas', 5, (part) => isOver(part) && isSheet(part)),
          big('canvas', 5, (part) => isOver(part) && !isSheet(part)),
          big(['skylight', 'room'], 5, ({ mesh, high }) => mesh.name === 'skylight' || high.y > 4),
        ],
        [0.42, 0.61],
        { along: [1, 0, 0], from: -9.5, to: 11.2 },
      ),
    );
  for (const { x, window } of bays) {
    const middle = (x[0] + x[1]) / 2;
    site.hoist(loadIn({ x, y: [0.4, 2.8], z: [2.9, 4.9] }), window, {
      apex: [middle, 5.9, 5.6],
      load: [middle, 2.4, 4.4],
      foot: [middle, 0.45, 4.3],
      toward: [0, 1],
      lies: [middle, 6.6],
      feet: [
        [middle - 3.2, 6.4],
        [middle + 3.2, 6.4],
        [middle, 10.6],
      ],
    });
  }
}

/** A mast pulls the tent up, as in every circus. The lantern comes down on it as its crown. */
export function school(site: Site): void {
  const [x, z] = [LANTERN.x, LANTERN.z];
  site
    .others(0.34)
    .marks({ x: [-5.4, 11.3], z: [-6.7, 5.5] }, 0.2)
    .crate({ x: [-0.25, 6.05], y: [-0.2, 4.1], z: [2.4, 6.15] }, [0.02, 0.1])
    .crate({ x: [8.7, 12.1], y: [-0.2, 3.25], z: [1.1, 5.1] }, [0.09, 0.17])
    .stack('roll', { at: [-4.5, 8.4], along: 'x', length: 6 }, [0.12, 0.16], [0.3, 0.48])
    .winch([9, 0.3, z - 7], [0.22, 0.31], 0.33)
    .winch([-6.5, 0.3, z - 6], [0.22, 0.31], 0.33)
    .pole({ foot: [x, 0, z], top: 6.3, toward: [-1, 0], radius: 0.13 }, [0.22, 0.31], 0.68)
    .pull([9, 0.3, z - 7], [x, 6.1, z], [0.22, 0.31], {
      foot: [x, 0, z],
      toward: [-1, 0],
      // The tent itself holds the mast as soon as it goes up.
      goes: 0.33,
    })
    .pull([-6.5, 0.3, z - 6], [x, 6.2, z], [0.22, 0.31], {
      foot: [x, 0, z],
      toward: [-1, 0],
      // The tent itself holds the mast as soon as it goes up.
      goes: 0.33,
    })
    .crate({ x: [x - 1.75, x + 1.75], y: [5.75, 8.7], z: [z - 1.75, z + 1.75] }, [0.55, 0.65])
    .add(
      lifted(
        big(
          ['canvas', 'skylight'],
          2.5,
          ({ mesh, middle, high }) => mesh.name === 'skylight' || (middle.x > -5.6 && high.y < 6.4),
        ),
        [0.33, 0.54],
      ),
      // The line of flags lies over the roof and is pulled up in the middle.
      lifted(
        big('canvas', 18, ({ high }) => high.y > 8.5),
        [0.72, 0.78],
      ),
    )
    .lastly(
      [0.79, 0.945],
      { x: [0, 5.8], y: [-0.2, 0.45], z: [6, 7] },
      { x: [9.2, 12], y: [-0.2, 0.45], z: [4.95, 6.3] },
      { x: [-6, 9.2], y: [-0.2, 0.7], z: [4, 8] },
    );
}

/** The clean hall: feet, deck, and roof first, on four jacks, and the skin between them. */
export function electronicsWorks(site: Site): void {
  const roof = [0.25, 0.36] as const;
  const stacks = [-4.1, -1.9, 0.3, 2.5];
  site
    .others(0.6)
    .marks({ x: [-7, 8.4], z: [-4.5, 3.8] }, 0.14)
    .add(
      drawnOut(
        big('hard', 13, ({ high }) => high.y < 0.8),
        [0.08, 0.17],
        { along: [1, 0, 0] },
      ),
      // It stands on feet, and each of them on a plate, so these have to be there first.
      rises(loadIn({ x: [-6.6, 5.4], y: [-0.2, 0.58], z: [-4.2, 2.62] }), [0.02, 0.09], {
        inTurn: [1, 0, 0],
        overlap: 0.7,
      }),
    )
    .crate(
      { x: [5.45, 8.1], y: [-0.2, 3.5], z: [-1.6, 2.35] },
      [0.12, 0.21],
      [{ x: [5.1, 8.5], y: [-0.2, 0.95], z: [-1.8, 2] }],
    )
    .cart([8.6, 5.4], [6.75, 1.5, 2], [0.21, 0.24], 0.94, 0.9)
    .stack('roll', { at: [-1, 6.4], along: 'x', length: 6 }, [0.25, 0.29], [0.39, 0.57])
    .passing(
      'jacks',
      (parts, name) => jacks(parts, name),
      (where) => [lifted(where, roof, { goes: 0.62 })],
    )
    .ladder([1.6, 4.9], [1.6, 4.5, 3.1], [0.58, 0.62], 0.86)
    .add(
      lifted(
        big('hard', 10, ({ low, high }) => low.y > 4 && high.y < 4.4),
        roof,
      ),
      // The drum of the filter stands on its own feet before its duct comes.
      rises(loadIn({ x: [-8.7, -6.6], y: [-0.2, 2.6], z: [-0.8, 1.3] }), [0.32, 0.4]),
      rises(
        big('canvas', 3.7, ({ low, middle }) => low.y < 5 && middle.y < 4.1),
        [0.38, 0.6],
        { open: 0.3 },
      ),
      // The filters come folded and are pulled open like bellows.
      ...stacks.map((x, i) =>
        drawnOut(
          loadIn({ x: [x - 1, x + 1], y: [4.2, 5.25], z: [-0.8, 1.2] }),
          [0.6 + i * 0.025, 0.64 + i * 0.025],
          { along: [0, 1, 0] },
        ),
      ),
      grows(
        big('hard', 11, ({ high }) => high.y > 5),
        [0.72, 0.81],
        { from: [-7.62, 2.25, 0.27], outward: true },
      ),
      // The pipes along the front, the rack at the corner, and the steps can wait for the last days.
      drawnOut(
        big('fittings', 7, ({ middle, high }) => middle.z > 2.8 && high.y < 1.8),
        [0.82, 0.9],
        { along: [1, 0, 0], inTurn: [0, 1, 0], overlap: 0.4 },
      ),
      rises(loadIn({ x: [-6.6, -5.3], y: [-0.2, 1.3], z: [2.5, 3.2] }), [0.86, 0.91]),
      drawnOut(loadIn({ x: [5.4, 8.2], y: [-0.2, 0.95], z: [2.1, 4.5] }), [0.89, 0.945], {
        along: [0, 0, 1],
      }),
    );
}

/** Two frames that hold the roof up until the skin and its ribs do. */
function jacks(parts: PartBin, name: string): void {
  const top = 4.12;
  for (const z of [-2.2, 1.5]) {
    const [left, right] = [-4.4, 3.3].map((x) => new Vector3(x, 0, z)) as [Vector3, Vector3];
    for (const foot of [left, right])
      parts.add(name, rod(foot, foot.clone().setY(top), 0.09, 7), PALETTE.steel);
    parts.add(name, rod(left, right.clone().setY(top), 0.04, 5), PALETTE.steel);
    parts.add(name, rod(right, left.clone().setY(top), 0.04, 5), PALETTE.steel);
  }
}
