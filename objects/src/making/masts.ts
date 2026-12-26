import { Vector3 } from 'three';
import { CRATE as TURBINE_CRATE, LENGTHS, PIN } from '../../../buildings/wind-turbine/form';
import { drawnOut, grows, laid, rises } from '../kit/making';
import type { Part } from '../kit/making-parts';
import { PALETTE } from '../kit/palette';
import { rod } from '../kit/shapes';
import { big } from './halls';
import { box, type Site, tilted } from './site';

/**
 * The mast is put together on the ground, with its head and its rotor. A pole beside its foot gives
 * the winch a lever: it comes down on the side of the winch as the mast goes up.
 */
export function windTurbine(site: Site): void {
  const { x, z, width, height, depth } = TURBINE_CRATE;
  const heel = { foot: PIN.toArray(), toward: [-1, 0] } as const;
  const up = [0.32, 0.55] as const;
  const winch = [x - 0.6, height + 0.2, z] as const;
  site
    .crate(
      {
        x: [x - width / 2 - 0.35, x + width / 2 + 0.35],
        y: [-0.2, height + 0.5],
        z: [z - depth / 2 - 0.3, z + depth / 2 + 0.3],
      },
      [0.03, 0.12],
    )
    .passing(
      'trestles',
      (parts, name) => {
        for (const at of [-4, -11, -18, -24]) {
          for (const side of [-0.7, 0.7])
            parts.add(
              name,
              rod(new Vector3(at, 0, side), new Vector3(at, 0.7, 0), 0.06, 5),
              PALETTE.wood,
            );
          parts.add(name, box([0.3, 0.1, 0.8], [at, 0.62, 0]), PALETTE.woodDark);
        }
      },
      (where) => [rises(where, [0.08, 0.13], { goes: 0.4 })],
    )
    .passing(
      'lengths',
      (parts, name) => {
        for (const { from, to, width: thick } of LENGTHS)
          parts.add(
            name,
            box([to - from, thick, thick], [-(from + to) / 2, 1, 0]),
            PALETTE.shellDark,
          );
      },
      (where) => [laid(where, [0.12, 0.3], { along: [-1, 0, 0], goes: 0.31 })],
    )
    .pole({ foot: [0.6, 0.2, 0], top: 10.4, toward: [1, 0], radius: 0.15 }, [0.12, 0.31], up[0])
    .pull(winch, [0.3, 14, 0], up, { ...heel, goes: 0.56 })
    .add(
      tilted(
        {
          test: ({ mesh, low, high }) =>
            !/^(glow|pilot|beacon|glass|ground|contact)/.test(mesh.name) &&
            Math.max(Math.abs(low.x), Math.abs(high.x)) < 14.5 &&
            (low.y > 14.7 || (low.y > 0.3 && Math.abs(low.x) < 0.75 && Math.abs(high.x) < 1.2)),
        },
        up,
        heel,
      ),
    );
}

/** The mast lies beside its crate, and two people pull it up. The sails follow on their cord. */
export function antenna(site: Site): void {
  const how = { foot: [-0.05, 0, -0.4], toward: [0.35, -1] } as const;
  const up = [0.24, 0.4] as const;
  const isMast = ({ mesh, middle, high, low }: Part): boolean =>
    /^(hard|fittings|cradle|canvas)$/.test(mesh.name) &&
    low.y > 0.05 &&
    high.y < 7.25 &&
    // The mast leans back and to the side. The sails hang in front of it.
    Math.hypot(middle.x - 0.15 - 0.12 * middle.y, middle.z + 0.35 + 0.25 * middle.y) < 0.4 &&
    high.x - low.x < 1.2;
  site
    .others(0.36)
    .crate({ x: [-3.1, 0.25], y: [-0.2, 1.5], z: [1.4, 4.5] }, [0.04, 0.14])
    .stack('poles', { at: [3.2, 1.4], along: 'z', length: 2.6 }, [0.12, 0.16], 0.23)
    .pull([-1, 0.25, 6.6], [0.45, 5.8, -1.3], up, how)
    .add(
      tilted({ test: isMast }, up, how),
      // The sails lie folded on the crate, and a cord pulls them to the head of the mast.
      drawnOut(
        {
          inside: { x: [-2.2, 1.4], y: [1.05, 6.3], z: [-2.1, 2.8] },
          test: (part) => !isMast(part),
        },
        [0.42, 0.62],
        { along: [0.35, 0.65, -0.67], from: [-0.9, 1.25, 2] },
      ),
    );
}

/** Three legs are joined on the ground. Two stand on their plates, and the third is swung up. */
export function heatWell(site: Site): void {
  const how = { foot: [-4.6, 0.05, 1.8], toward: [0, 1] } as const;
  const up = [0.33, 0.52] as const;
  const isTower = ({ mesh, low, high }: Part): boolean =>
    /^(hard|fittings)$/.test(mesh.name) &&
    low.x > -7.8 &&
    high.x < -1.1 &&
    high.y > 3.2 &&
    low.y > 0.02;
  site
    .others(0.16)
    .crate({ x: [1.2, 6.3], y: [-0.2, 2.65], z: [-0.5, 2.2] }, [0.04, 0.13])
    .stack('poles', { at: [-4.6, 6.4], along: 'x', length: 6.4 }, [0.13, 0.18], 0.3)
    .stack('poles', { at: [-4.6, 8.2], along: 'x', length: 6.4 }, [0.18, 0.23], 0.31)
    .pole({ foot: [-4.6, 0, 2.6], top: 6.4, toward: [0, -1] }, [0.2, 0.31], 0.4)
    .pull([-4.6, 0.3, -9], [-4.6, 12.6, -0.1], up, how)
    .add(tilted({ test: isTower }, up, how));
}

/** Fifteen ribs push out of the collar, and one sheet is drawn around them. The bank comes last. */
export function reactor(site: Site): void {
  const isRib = ({ low, high }: Part): boolean => low.y > 2.3 && low.y < 2.7 && high.y > 5;
  site
    .others(0.2)
    .crate({ x: [-1.72, 1.72], y: [-0.3, 3.2], z: [-1.72, 1.72] }, [0.08, 0.19])
    .stack('poles', { at: [6.6, 1.5], along: 'z', length: 5 }, [0.01, 0.05], 0.3)
    .stack('roll', { at: [8.3, 1.5], along: 'z', length: 4.4 }, [0.03, 0.07], 0.46)
    .add(
      grows(big('hard', 3.8, isRib), [0.21, 0.42], { from: [0, 2.45, 0], outward: true }),
      drawnOut(
        big('canvas', 4, ({ low, high }) => low.y > 2 && high.y > 5),
        [0.44, 0.62],
        { along: [1, 0, 0] },
      ),
    );
}
