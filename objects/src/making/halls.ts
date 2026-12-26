import { Vector3 } from 'three';
import { pointAt as clinicAt } from '../../../buildings/clinic/form';
import { pointAt as foundryAt } from '../../../buildings/foundry/form';
import { LANTERN } from '../../../buildings/school/form';
import { drawnOut, grows, rises } from '../kit/making';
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
function hoopOn(at: (s: number) => Vector3, middle: Vector3, steps = 15): Vector3[] {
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
    .others(0.3)
    .stack('poles', { at: [1.6, 8.6], along: 'x', length: 6 }, [0.005, 0.04], 0.36)
    .stack('roll', { at: [1.2, 10.4], along: 'x', length: 7 }, [0.02, 0.055], 0.46)
    .crate({ x: [4.8, 7.6], y: [-0.2, 3.05], z: [-0.8, 2.95] }, [0.05, 0.14])
    .pull([-4.2, 0.3, -7.6], [-4.2, 7.1, 3.5], [0.15, 0.25], gate)
    .pull([2.2, 0.3, -7.6], [2.2, 6.1, 3.5], [0.15, 0.25], gate)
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
        [0.44, 0.63],
        { along: [0, 0, -1], from: -3.6, to: 6.2 },
      ),
    );
}

/** The furnace house stands first, inside a scaffold. The hall for the plates grows out to it. */
export function foundry(site: Site): void {
  const end = { foot: [9.2, 0, -0.45], toward: [1, 0] } as const;
  const isHouse = ({ low, high }: Part): boolean =>
    low.x > -5.05 && high.x < 1.1 && low.y > 0.1 && high.y < 7.9 && low.z > -3.2 && high.z < 2.75;
  site
    .others(0.28)
    .stack('poles', { at: [5, 7.4], along: 'x', length: 6 }, [0.005, 0.04], 0.36)
    .stack('roll', { at: [5, 9.2], along: 'x', length: 6.5 }, [0.02, 0.055], 0.46)
    .scaffold({
      x: [-5.9, 2],
      z: [-4.2, 3.7],
      top: 9.3,
      window: [0.07, 0.27],
      goes: 0.74,
      open: 'front',
    })
    .crate({ x: [4.3, 7.2], y: [-0.2, 3.15], z: [1.5, 4.65] }, [0.28, 0.35])
    .pull([1.5, 0.3, -5.4], [9.2, 3.9, -0.6], [0.36, 0.42], end)
    .hoops(
      [0.86, 0.71, 0.56, 0.41, 0.26, 0.11].map((t) =>
        hoopOn((s) => foundryAt(t, s), foundryAt(t, 0.5).multiply(new Vector3(1, 0.3, 1))),
      ),
      [0.4, 0.5],
      { toward: [1, 0], goes: 0.7 },
    )
    .add(
      rises(big('hard', 2, isHouse), [0.08, 0.29]),
      grows(
        big(['hard', 'fittings'], 9, ({ middle }) => middle.x < -6),
        [0.28, 0.36],
        { from: [-10.4, 0.4, -0.35], outward: true },
      ),
      tilted(
        big('hard', 1.5, ({ low, high }) => low.x > 8.6 && high.x < 9.6 && high.y < 4.4),
        [0.36, 0.42],
        end,
      ),
      ...drawnOver(
        [true, false].map((sheet) =>
          big(
            'canvas',
            4.1,
            (part) => part.middle.x > 0.8 && part.middle.y < 4 && isSheet(part) === sheet,
          ),
        ),
        [0.48, 0.63],
        { along: [-1, 0, 0], from: -9.3, to: -0.5 },
      ),
      drawnOut(
        big('canvas', 1.5, ({ low, middle }) => low.y > 4.4 && middle.x < 1.2 && middle.x > -5),
        [0.64, 0.72],
        { along: [0, 1, 0] },
      ),
    );
}

/** A long skin on two rails. The hoops leave when it is full of air and stands by itself. */
export function clinic(site: Site): void {
  const bays = [
    { x: [-3.75, 1.85], window: [0.62, 0.68] },
    { x: [2, 7.95], window: [0.69, 0.75] },
  ] as const;
  const isOver = ({ middle, high }: Part): boolean => middle.z < 3.7 || high.y > 3;
  site
    .others(0.2)
    .stack('poles', { at: [3.5, 9.4], along: 'x', length: 8 }, [0.005, 0.04], 0.33)
    .stack('roll', { at: [3.5, 11.2], along: 'x', length: 7 }, [0.02, 0.055], 0.42)
    .crate({ x: [-8.4, -4.4], y: [-0.2, 3.2], z: [1.4, 5.15] }, [0.05, 0.14])
    .hoops(
      [0.13, 0.25, 0.37, 0.49, 0.61, 0.73, 0.85].map((t) =>
        hoopOn((s) => clinicAt(t, s), new Vector3(0, 1.2, 0)),
      ),
      [0.18, 0.34],
      { toward: [-1, 0], goes: 0.76 },
    )
    .add(
      drawnOut(
        big('room', 14, ({ high }) => high.y < 0.6),
        [0.09, 0.2],
        { along: [1, 0, 0] },
      ),
      drawnOut(
        big('hard', 18, ({ low }) => low.y > 3.5),
        [0.33, 0.42],
        { along: [1, 0, 0], inTurn: [0, 0, -1] },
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
      feet: [
        [middle - 2.4, 6.6],
        [middle + 2.4, 6.6],
        [middle, 9.2],
      ],
    });
  }
}

/** A mast pulls the tent up, as in every circus. The lantern comes down on it as its crown. */
export function school(site: Site): void {
  const [x, z] = [LANTERN.x, LANTERN.z];
  site
    .others(0.3)
    .stack('roll', { at: [-2.5, 8.6], along: 'x', length: 6 }, [0.005, 0.04], 0.3)
    .crate({ x: [-0.25, 6.05], y: [-0.2, 4.1], z: [2.4, 6.15] }, [0.05, 0.13])
    .crate({ x: [8.7, 12.1], y: [-0.2, 3.25], z: [1.1, 5.1] }, [0.15, 0.22])
    .pole({ foot: [x, 0, z], top: 6.3, toward: [-1, 0], radius: 0.13 }, [0.22, 0.31], 0.68)
    .pull([9, 0.3, z - 7], [x, 6.1, z], [0.22, 0.31], {
      foot: [x, 0, z],
      toward: [-1, 0],
      goes: 0.55,
    })
    .pull([-6.5, 0.3, z - 6], [x, 6.2, z], [0.22, 0.31], {
      foot: [x, 0, z],
      toward: [-1, 0],
      goes: 0.55,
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
    );
}

/** The clean hall: deck and roof first, on four jacks, and the skin between them. */
export function electronicsWorks(site: Site): void {
  const roof = [0.22, 0.34] as const;
  site
    .others(0.4)
    .stack('roll', { at: [-1, 6.4], along: 'x', length: 6 }, [0.005, 0.04], 0.34)
    .crate({ x: [5.45, 8.1], y: [-0.2, 3.5], z: [-1.6, 2.35] }, [0.13, 0.21])
    .passing(
      'jacks',
      (parts, name) => jacks(parts, name),
      (where) => [lifted(where, roof, { goes: 0.68 })],
    )
    .add(
      drawnOut(
        big('hard', 13, ({ high }) => high.y < 0.8),
        [0.03, 0.14],
        { along: [1, 0, 0] },
      ),
      lifted(
        big('hard', 10, ({ low, high }) => low.y > 4 && high.y < 4.4),
        roof,
      ),
      // The drum of the filter stands before its duct, which is put together from there.
      rises(
        big(['hard', 'canvas'], 0.5, ({ high }) => high.x < -6.4 && high.y < 2.6),
        [0.3, 0.38],
      ),
      grows(
        big('hard', 11, ({ high }) => high.y > 5),
        [0.66, 0.78],
        { from: [-7.62, 2.25, 0.27], outward: true },
      ),
      rises(
        big('canvas', 3.7, ({ low, middle }) => low.y < 5 && middle.y < 4.1),
        [0.38, 0.64],
        { open: 0.3 },
      ),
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
