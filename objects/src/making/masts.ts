import { Vector3 } from 'three';
import { CRATE as TURBINE_CRATE, LENGTHS, PIN } from '../../../buildings/wind-turbine/form';
import { drawnOut, grows, laid, rises } from '../kit/making';
import type { Part } from '../kit/making-parts';
import { beam } from '../kit/making-site';
import { PALETTE } from '../kit/palette';
import { type PartBin, rod } from '../kit/shapes';
import { big } from './halls';
import { box, lifted, loadIn, moored, type Site, tilted } from './site';

const NOT_RAISED = /^(glow|pilot|beacon|glass|ground|contact)/;

/** Low stands on which something long is put together, so that nobody has to lift it out of the dust. */
function trestles(
  parts: PartBin,
  name: string,
  places: readonly Vector3[],
  along: 'x' | 'z',
): void {
  for (const at of places) {
    const aside = along === 'x' ? new Vector3(0, 0, 0.7) : new Vector3(0.7, 0, 0);
    for (const sign of [-1, 1])
      parts.add(
        name,
        rod(at.clone().addScaledVector(aside, sign).setY(0), at, 0.06, 5),
        PALETTE.wood,
      );
    const size: [number, number, number] = along === 'x' ? [0.3, 0.1, 0.8] : [0.8, 0.1, 0.3];
    parts.add(name, box(size, [at.x, at.y - 0.08, at.z]), PALETTE.woodDark);
  }
}

/**
 * The mast is put together on the ground, with its head and its rotor. A pole beside its foot gives
 * the winch a lever: it comes down on the side of the winch as the mast goes up. The guys lie ready
 * from the beginning of the raising, and the main one is the line that pulls.
 */
export function windTurbine(site: Site): void {
  const { x, z, width, height, depth } = TURBINE_CRATE;
  const heel = { foot: PIN.toArray(), toward: [-1, 0] } as const;
  const up = [0.42, 0.66] as const;
  site
    .others(0.66)
    .marks({ x: [-1.6, 1.6], z: [-1.6, 1.6] }, 0.3)
    .crate(
      {
        x: [x - width / 2 - 0.35, x + width / 2 + 0.35],
        y: [-0.2, height + 0.5],
        z: [z - depth / 2 - 0.3, z + depth / 2 + 0.3],
      },
      [0.02, 0.1],
    )
    .cart([7.4, 3.4], [10.6, 1, 1], [0.1, 0.13], 0.94, 2.8)
    .passing(
      'trestles',
      (parts, name) =>
        trestles(
          parts,
          name,
          [-4, -11, -18, -24].map((at) => new Vector3(at, 0.7, 0)),
          'x',
        ),
      (where) => [rises(where, [0.08, 0.13], { goes: 0.48 })],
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
      (where) => [laid(where, [0.12, 0.34], { along: [-1, 0, 0], goes: 0.43 })],
    )
    .pole({ foot: [0.6, 0.2, 0], top: 10.4, toward: [1, 0], radius: 0.15 }, [0.24, 0.42], up[0])
    .add(
      moored(
        big('fittings', 10, ({ low, high }) => high.y > 7.5 && low.y < 1.6),
        up,
        heel,
      ),
      tilted(
        {
          test: ({ mesh, low, high }) =>
            !NOT_RAISED.test(mesh.name) &&
            Math.max(Math.abs(low.x), Math.abs(high.x)) < 14.5 &&
            (low.y > 14.7 || (low.y > 0.3 && Math.abs(low.x) < 0.75 && Math.abs(high.x) < 1.2)),
        },
        up,
        heel,
      ),
    )
    .lastly(
      [0.72, 0.945],
      { x: [-13, -9.8], y: [-0.2, 0.8], z: [-1.6, 1.6] },
      { x: [-1.6, 1.6], y: [-0.2, 0.8], z: [9.8, 13] },
      { x: [-1.6, 1.6], y: [-0.2, 0.8], z: [-13, -9.8] },
      { x: [9.5, 13.8], y: [-0.2, 2.6], z: [3.4, 6] },
      { x: [9.5, 13.8], y: [-0.2, 1.4], z: [-5.4, -2.6] },
    );
}

/** The mast lies beside its crate, and two people pull it up. The sails follow on their cord. */
export function antenna(site: Site): void {
  const how = { foot: [-0.05, 0, -0.4], toward: [0.35, -1] } as const;
  const up = [0.2, 0.36] as const;
  const isMast = ({ mesh, middle, high, low }: Part): boolean =>
    /^(hard|fittings|cradle|canvas)$/.test(mesh.name) &&
    low.y > 0.05 &&
    high.y < 7.25 &&
    // The mast leans back and to the side. The sails hang in front of it.
    Math.hypot(middle.x - 0.15 - 0.12 * middle.y, middle.z + 0.35 + 0.25 * middle.y) < 0.4 &&
    high.x - low.x < 1.2;
  site
    .others(0.42)
    .marks({ x: [-1, 1], z: [-1.4, 0.7] }, 0.16)
    .crate({ x: [-3.1, 0.25], y: [-0.2, 1.5], z: [1.4, 4.5] }, [0.02, 0.1])
    .stack(
      'poles',
      { at: [2.9, 0.9], along: 'z', length: 2.6, rows: 2 },
      [0.08, 0.12],
      [0.13, 0.22],
    )
    .cart([2.6, 4.4], [-0.6, 0.9, 3], [0.1, 0.13], 0.94, 0.5)
    .add(
      // Its two guys go up with it and hold it from the first moment.
      moored(
        big('fittings', 4.5, ({ low, high }) => low.y < 0.6 && high.y > 5),
        up,
        how,
      ),
      tilted({ test: isMast }, up, how),
      // The sails lie folded on the crate, and a cord pulls them to the head of the mast.
      drawnOut(
        {
          inside: { x: [-2.2, 1.4], y: [1.05, 6.3], z: [-2.1, 2.8] },
          test: (part) => !isMast(part),
        },
        [0.36, 0.55],
        { along: [0.35, 0.65, -0.67], from: [-0.9, 1.25, 2] },
      ),
      // The dish opens like an umbrella: ribs and cloth together, out of the hub.
      grows(
        {
          mesh: ['hard', 'canvas', 'fittings'],
          test: ({ mesh, low, high, sizeMeters }) =>
            low.y > 6.95 &&
            high.y < 9.8 &&
            sizeMeters > (mesh.name === 'fittings' ? 0.9 : 1.5) &&
            high.z < 0.4,
        },
        [0.58, 0.76],
        { from: [0.75, 7.95, -1.3] },
      ),
    );
}

/** Three legs are joined on trestles. Two stand on their plates, and the third is swung up. */
export function heatWell(site: Site): void {
  const how = { foot: [-4.6, 0.05, 1.8], toward: [0, 1] } as const;
  const up = [0.36, 0.55] as const;
  const winch = [-4.6, 0.3, -9] as const;
  const isInside = ({ low, high }: Part): boolean => low.x > -7.8 && high.x < -1.1;
  const isTower = (part: Part): boolean =>
    /^(hard|fittings)$/.test(part.mesh.name) &&
    isInside(part) &&
    part.high.y > 3.2 &&
    part.low.y > 0.02;
  site
    .others(0.3)
    .marks({ x: [-7.4, -1.8], z: [-2.6, 2.6] }, 0.16)
    .crate({ x: [1.2, 6.3], y: [-0.2, 2.65], z: [-0.5, 2.2] }, [0.02, 0.1])
    .stack('poles', { at: [-0.2, 7], along: 'z', length: 6.4 }, [0.08, 0.12], [0.16, 0.32])
    .cart([3, 5], [3.8, 1, 2.2], [0.1, 0.13], 0.94, 0.5)
    .passing(
      'trestles',
      (parts, name) =>
        trestles(
          parts,
          name,
          [4, 8.6, 13.4].map((far) => new Vector3(-4.6, 0.62, far)),
          'z',
        ),
      (where) => [rises(where, [0.12, 0.17], { inTurn: [0, 0, 1], goes: 0.42 })],
    )
    .passing('legs', lyingTower, (where) => [
      grows(where, [0.16, 0.34], { inTurn: [0, 0, 1], overlap: 0.6, goes: 0.37 }),
    ])
    .pole({ foot: [-4.6, 0, 2.6], top: 6.4, toward: [0, -1] }, [0.2, 0.31], 0.42)
    .winch(winch, up, 0.57)
    .pull(winch, [-4.6, 12.6, -0.1], up, { ...how, goes: 0.56 })
    .add(
      moored(
        big('fittings', 13, ({ low, high }) => low.y < 1 && high.y > 12),
        up,
        how,
      ),
      tilted({ test: isTower }, up, how),
    );
}

/** The tower as it lies there: two legs that meet at the head, and the bars between them. */
function lyingTower(parts: PartBin, name: string): void {
  const [head, foot] = [15.4, 2.4];
  const y = 0.72;
  const wide = (z: number): number => 0.35 + (2.1 * (head - z)) / (head - foot);
  for (const [from, to] of [
    [2.4, 9],
    [9, 15.4],
  ] as const) {
    for (const side of [-1, 1])
      parts.add(
        name,
        rod(
          new Vector3(-4.6 + side * wide(from), y, from),
          new Vector3(-4.6 + side * wide(to), y, to),
          0.09,
          7,
        ),
        PALETTE.shellDark,
      );
  }
  for (const z of [5, 7.4, 9.6, 11.6, 13.4])
    parts.add(
      name,
      beam(
        new Vector3(-4.6 - wide(z), y + 0.05, z),
        new Vector3(-4.6 + wide(z), y + 0.05, z),
        0.07,
      ),
      PALETTE.steel,
    );
}

/** Fifteen ribs push out of the collar, and one sheet is drawn around them. The bank comes last. */
export function reactor(site: Site): void {
  const isRib = ({ low, high }: Part): boolean => low.y > 2.3 && low.y < 2.7 && high.y > 5;
  const isFence = ({ middle }: Part): boolean => Math.hypot(middle.x, middle.z) > 5.8;
  site
    .others(0.4)
    .marks({ x: [-2.2, 2.2], z: [-2.2, 2.2] }, 0.14)
    .crate({ x: [-1.72, 1.72], y: [-0.3, 3.2], z: [-1.72, 1.72] }, [0.02, 0.11])
    .stack('poles', { at: [6.6, 1.5], along: 'z', length: 5 }, [0.08, 0.12], [0.14, 0.36])
    .stack('roll', { at: [8.3, 1.5], along: 'z', length: 4.4 }, [0.3, 0.34], [0.38, 0.55])
    .add(
      grows(big('hard', 3.8, isRib), [0.13, 0.37], {
        from: [0, 2.45, 0],
        inTurn: true,
        overlap: 0.55,
      }),
      drawnOut(
        big('canvas', 4, ({ low, high }) => low.y > 2 && high.y > 5),
        [0.38, 0.56],
        { along: [1, 0, 0] },
      ),
      // The fence is the last job: posts all around, and then its cloth from post to post.
      rises(
        big('hard', 1.1, (part) => isFence(part) && part.high.y < 1.6 && part.sizeMeters < 1.8),
        [0.72, 0.84],
        { inTurn: true, overlap: 0.6 },
      ),
      grows(
        big('canvas', 2, (part) => isFence(part) && part.low.y > 0.7 && part.high.y < 1.6),
        [0.8, 0.94],
        { inTurn: true, overlap: 0.6 },
      ),
      lifted(
        big('ground', 15, ({ middle }) => Math.hypot(middle.x, middle.z) < 2),
        [0.6, 0.8],
      ),
      // Bags hold the foot of the bank, so they wait until the soil is heaped up.
      rises(
        big('canvas', 0.3, (part) => !isFence(part) && part.high.y < 1.2),
        [0.8, 0.945],
        { inTurn: true, overlap: 0.7 },
      ),
    )
    .add(rises(loadIn({ x: [0.4, 1.9], y: [-0.2, 1], z: [1, 6.6] }), [0.62, 0.7], { maybe: true }));
}
