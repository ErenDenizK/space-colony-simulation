import { Color, Vector3 } from 'three';
import { blend, PALETTE } from '../../kit/palette';
import {
  gridSurface,
  lerp,
  orientOutward,
  type PartBin,
  place,
  rod,
  rope,
  softBox,
  turned,
} from '../../kit/shapes';
import { pressed } from '../../kit/yard';
import { type Bank, holdOf } from './bank';
import type { LandedForm } from './form';
import { from } from './furniture';

const WHITE = new Color(1, 1, 1);

/**
 * What the heap asks of them. Dry soil creeps down to its angle of rest and takes the shelter from
 * the sky with it. So a winch on the crest pulls it back up with a scraper, load by load. The heap
 * also keeps the warmth in, and only a radiator that looks at the black sky lets it out. Between the
 * two somebody wanted to see the hills from the kitchen, and dug a window through to them.
 */
export function addKeeping(parts: PartBin, form: LandedForm, bank: Bank): void {
  const site = siteOf(form);
  addWinch(parts, form, bank, site);
  addTrough(parts, form, bank, site);
  addRadiator(parts, form, bank, site);
  addDormer(parts, form, bank, site);
}

interface Site {
  /** Across the house: the winch, the radiator, and the window between them. */
  winch: number;
  radiator: number;
  pane: number;
  /** Depth of the crest above the trough. */
  crest: number;
}

function siteOf(form: LandedForm): Site {
  const crest = form.wall.station(0).at.z - 3.35;
  return form.about.plan === 0
    ? { winch: 1.95, radiator: -3.15, pane: -0.5, crest }
    : { winch: -3.65, radiator: 1.5, pane: -1.35, crest };
}

const STEEL = blend(PALETTE.steel, PALETTE.shellDark, 0.4);

const winchHeight = ({ about }: LandedForm): number =>
  ({ light: 2.1, usual: 1.65, heavy: 1.25 })[about.weight];

/** Two legs lean out over the slope, and a drum between two wheels stands behind them. */
function addWinch(
  parts: PartBin,
  form: LandedForm,
  bank: Bank,
  { winch: x, crest: z }: Site,
): void {
  const { about } = form;
  const by = <T>(light: T, usual: T, heavy: T): T => ({ light, usual, heavy })[about.weight];
  const high = winchHeight(form);
  const thick = by(0.05, 0.065, 0.1);
  const ground = bank(x, z);
  const top = from(x, ground + high, z - 0.62);
  for (const side of [-1, 1]) {
    const foot = from(x + side * 0.82, 0, z - 0.12);
    foot.y = bank(foot.x, foot.z);
    const head = top.clone().add(from(side * 0.1, 0, 0));
    parts.add('hard', rod(foot.clone().setY(foot.y - 0.3), head, thick, 9), PALETTE.shell);
    parts.add(
      'hard',
      softBox([0.46, 0.09, 0.46], [foot.x, foot.y + 0.02, foot.z], 0.025),
      PALETTE.shellInside,
    );
    // A stay runs back over the crest to a stake, because the pull goes down the slope.
    const stake = from(x + side * 0.6, 0, z + 1.35);
    stake.y = bank(stake.x, stake.z);
    parts.add('hard', rod(head, stake.clone().setY(stake.y + 0.12), 0.016, 5), PALETTE.steel);
    parts.add(
      'hard',
      rod(stake.clone().add(from(0, -0.4, -0.12)), stake.clone().add(from(0, 0.2, 0.05)), 0.035, 6),
      PALETTE.steel,
    );
  }
  const tie = lerp(0.35, 0.5, by(1, 0.5, 0));
  const legAt = (side: number, t: number): Vector3 =>
    from(x + side * lerp(0.82, 0.1, t), lerp(ground, top.y, t), lerp(z - 0.12, top.z, t));
  parts.add('hard', rod(legAt(-1, tie), legAt(1, tie), thick * 0.8, 8), PALETTE.shell);
  parts.add('hard', softBox([0.34, 0.16, 0.16], top.toArray(), 0.03), PALETTE.shellDark);
  const pulley = top.clone().add(from(0, -0.2, 0));
  const turnedOver = (shape: [number, number][], at: Vector3, color: Color, sides = 16): void => {
    parts.add('hard', place(turned(shape, [0, 0, 0], sides), at, [0, 0, Math.PI / 2]), color);
  };
  turnedOver(
    [
      [0.15, -0.05],
      [0.12, -0.012],
      [0.12, 0.012],
      [0.15, 0.05],
    ],
    pulley,
    STEEL,
    14,
  );

  const axle = from(x, ground + 0.62, z + 0.38);
  for (const side of [-1, 1])
    for (const dz of [-0.3, 0.3])
      parts.add(
        'hard',
        rod(
          from(x + side * 0.46, ground - 0.15, axle.z + dz),
          axle.clone().add(from(side * 0.46, 0, 0)),
          0.032,
          6,
        ),
        PALETTE.shell,
      );
  turnedOver(
    [
      [0.27, -0.4],
      [0.27, -0.36],
      [0.15, -0.35],
      [0.2, -0.24],
      [0.2, 0.2],
      [0.15, 0.35],
      [0.27, 0.36],
      [0.27, 0.4],
    ],
    axle,
    PALETTE.shellDark,
    18,
  );
  // A wheel that two people turn. Where a full bucket weighs little, one is enough.
  const wheel = by(0.36, 0.42, 0.48);
  for (const side of about.weight === 'light' ? [1] : [-1, 1]) {
    const hub = axle.clone().add(from(side * 0.58, 0, 0));
    const ring = Array.from({ length: 24 }, (_, i) => {
      const t = (i / 24) * Math.PI * 2;
      return hub.clone().add(from(0, Math.cos(t) * wheel, Math.sin(t) * wheel));
    });
    parts.add('hard', rope(ring, 0.026, 6, true), STEEL);
    for (let i = 0; i < 3; i += 1)
      parts.add('hard', rod(ring[i * 4]!, ring[i * 4 + 12]!, 0.018, 6), PALETTE.steel);
  }
  parts.add(
    'hard',
    rod(axle.clone().add(from(-0.62, 0, 0)), axle.clone().add(from(0.62, 0, 0)), 0.035, 7),
    PALETTE.steel,
  );
  parts.add(
    'hard',
    rope([axle.clone().add(from(0, 0.2, 0)), pulley.clone().add(from(0, 0.13, 0.03))], 0.014, 5),
    PALETTE.rope,
  );
}

/** Half the width of the track. A broad blade takes a load that two people can still pull. */
const TRACK = 0.62;

/** Boards of the hull on edge, the upper pair outside the lower. Between them lies bare soil. */
function addTrough(parts: PartBin, form: LandedForm, bank: Bank, site: Site): void {
  const { winch: x, crest } = site;
  const low = holdOf(form).z + 0.12;
  const at = (z: number, dx = 0): Vector3 => from(x + dx, bank(x + dx, z), z);
  const high = crest - 0.45;
  const paints = [PALETTE.shell, blend(PALETTE.canvas, PALETTE.shell, 0.35), PALETTE.shell];
  for (const side of [-1, 1])
    for (let i = 0; i < 2; i += 1) {
      const [a, b] = [lerp(low, high, i * 0.55), lerp(low, high, i ? 1.04 : 0.6)];
      const dx = side * (TRACK + 0.055 * i);
      const [start, end] = [at(a, dx), at(b, dx)];
      const long = start.distanceTo(end);
      const steep = Math.atan2(end.y - start.y, end.z - start.z);
      const board = softBox([0.05, 0.5, long], [0, 0, 0], 0.018);
      parts.add(
        'hard',
        place(board, start.clone().lerp(end, 0.5), [-steep, 0, 0]),
        paints[i + (side + 1) / 2]!,
      );
      const peg = start
        .clone()
        .lerp(end, 0.22)
        .add(from(side * 0.06, 0, 0));
      parts.add(
        'hard',
        rod(peg.clone().add(from(0, -0.4, 0)), peg.clone().add(from(0, 0.36, 0)), 0.03, 6),
        PALETTE.shellDark,
      );
    }
  addScraper(parts, form, bank, site, lerp(low, high, 0.42));
}

/** A sheet bent like a hand, with a cheek at each end. It stopped halfway, and is full. */
function addScraper(
  parts: PartBin,
  form: LandedForm,
  bank: Bank,
  { winch: x, crest }: Site,
  z: number,
): void {
  const at = from(x, bank(x, z), z);
  const steep = Math.atan2(bank(x, z + 0.3) - bank(x, z - 0.3), 0.6);
  const size = { light: 1.25, usual: 1.05, heavy: 0.85 }[form.about.weight];
  const own = (geometry: Parameters<typeof place>[0]) => place(geometry, at, [-steep, 0, 0]);
  const half = TRACK - 0.07;
  const bend = [
    [0.2, 0.0],
    [0.04, 0.1],
    [-0.04, 0.26],
    [-0.02, 0.44],
    [0.05, 0.54],
  ].map(([dz, y]) => [dz! * size, y! * size] as const);
  const skin = (lift: number): Vector3[] => bend.map(([dz, y]) => from(0, y, dz + lift));
  const rows = [...skin(0), ...skin(-0.05).reverse()];
  const blade = gridSurface(
    [-half, half].map((dx) => rows.map((p) => p.clone().add(from(dx, 0, 0)))),
    { closed: true },
  );
  const iron = blend(PALETTE.shellInside, PALETTE.shell, 0.25);
  parts.add('hard', own(orientOutward(blade)), iron);
  for (const side of [-1, 1])
    parts.add(
      'hard',
      own(softBox([0.05, 0.42 * size, 0.5 * size], [side * half, 0.24 * size, 0.14 * size], 0.02)),
      PALETTE.shellDark,
    );
  parts.add(
    'hard',
    own(softBox([half * 2 + 0.1, 0.07, 0.09], [0, 0.55 * size, 0.03], 0.02)),
    PALETTE.shellDark,
  );
  // The load lies before the blade and is as high as it.
  const load = Array.from({ length: 6 }, (_, r) =>
    Array.from({ length: 9 }, (__, c) => {
      const [u, v] = [(c / 8) * 2 - 1, r / 5];
      const y = 0.46 * size * (1 - v ** 1.6) * (1 - 0.35 * u * u) - 0.05 * v;
      return from(u * (half - 0.03), y, 0.02 + v * 0.75 * size);
    }),
  );
  parts.add('ground', own(gridSurface(load, { flip: true })), WHITE);
  const top = from(x, bank(x, crest) + winchHeight(form) - 0.33, crest - 0.66);
  const hook = from(0, 0.4 * size, 0.7 * size)
    .applyAxisAngle(from(1, 0, 0), -steep)
    .add(at);
  for (const side of [-1, 1]) {
    const cheek = from(side * half, 0.34 * size, 0.32 * size)
      .applyAxisAngle(from(1, 0, 0), -steep)
      .add(at);
    parts.add('hard', rod(cheek, hook, 0.016, 5), PALETTE.steel);
  }
  parts.add('hard', rod(hook, top, 0.014, 5), PALETTE.rope);
}

/** A ring of the ship's tunnel through the slope, with a pane and a hood that keeps the soil off. */
function addDormer(parts: PartBin, form: LandedForm, bank: Bank, { pane: x }: Site): void {
  const radius = { light: 0.52, usual: 0.48, heavy: 0.42 }[form.about.weight];
  const z = holdOf(form).z + 0.62;
  const middle = from(x, bank(x, z) + radius + 0.02, z);
  const turn = (outline: [number, number][], sides = 28) =>
    place(turned(outline, [0, 0, 0], sides), middle, [-Math.PI / 2, 0, 0]);
  const r = radius;
  parts.add(
    'hard',
    turn([
      [r + 0.08, -1.5],
      [r + 0.08, 0],
      [r + 0.15, 0.02],
      [r + 0.15, 0.1],
      [r + 0.1, 0.14],
      [r, 0.12],
      [r - 0.03, 0],
    ]),
    PALETTE.shell,
  );
  parts.add(
    'port',
    turn([
      [r, 0.0],
      [r * 0.6, 0.05],
      [0.01, 0.07],
    ]),
    PALETTE.linen,
  );
  // Half a hoop over it, as wide as a hand, and a cross that carries the pane.
  const hood = [-1, 1].map((edge) =>
    Array.from({ length: 13 }, (_, i) => {
      const angle = lerp(-0.25, Math.PI + 0.25, i / 12);
      const wide = r + 0.17 + (edge > 0 ? 0.05 : 0);
      return middle
        .clone()
        .add(from(Math.cos(angle) * wide, Math.sin(angle) * wide, edge > 0 ? -0.42 : 0.05));
    }),
  );
  for (const flip of [false, true])
    parts.add('hard', gridSurface(hood, { flip }), flip ? PALETTE.shellInside : PALETTE.shellDark);
  parts.add('hard', rope(hood[1]!, 0.026, 6), PALETTE.shellInside);
  for (const spoke of [from(r, 0, 0), from(0, r, 0)])
    parts.add(
      'hard',
      rod(
        middle
          .clone()
          .add(from(0, 0, -0.08))
          .sub(spoke),
        middle
          .clone()
          .add(from(0, 0, -0.08))
          .add(spoke),
        0.022,
        6,
      ),
      PALETTE.shellDark,
    );
}

/** Three pale leaves that lean toward the sky. Without air, this is the only way for heat to go. */
function addRadiator(parts: PartBin, form: LandedForm, bank: Bank, { radiator: x }: Site): void {
  const hold = holdOf(form);
  const z = hold.z + 0.72;
  const ground = bank(x, z);
  const tilt = 0.62;
  const [wide, high] = [0.62, { light: 1.5, usual: 1.35, heavy: 1.1 }[form.about.weight]];
  const middle = from(
    x,
    ground + 0.34 + (high / 2) * Math.cos(tilt),
    z + (high / 2) * Math.sin(tilt) - 0.12,
  );
  const lean = (geometry: Parameters<typeof place>[0]) => place(geometry, middle, [tilt, 0, 0]);
  const leaves = [-1, 0, 1];
  for (const i of leaves) {
    const dx = i * (wide + 0.07);
    parts.add(
      'hard',
      lean(softBox([wide, high, 0.05], [dx, 0, 0], 0.02)),
      blend(PALETTE.linen, PALETTE.shellInside, 0.35),
    );
    for (const dy of [-0.27, 0.05, 0.32])
      parts.add(
        'hard',
        lean(
          pressed(
            from(dx, dy * high, -0.024),
            from(-1, 0, 0),
            from(0, 1, 0),
            [wide - 0.12, high * (dy > 0.3 ? 0.2 : 0.26)],
            0.018,
          ),
        ),
        blend(PALETTE.linen, PALETTE.shellInside, 0.55),
      );
  }
  const reach = 1.5 * (wide + 0.07);
  for (const y of [-high / 2 - 0.03, high / 2 + 0.03])
    parts.add('hard', lean(rod(from(-reach, y, 0), from(reach, y, 0), 0.05, 9)), PALETTE.shellDark);
  for (const side of [-1, 1]) {
    const px = x + side * (reach - 0.3);
    const back = middle
      .clone()
      .add(from(0, high * 0.32 * Math.cos(tilt), high * 0.32 * Math.sin(tilt)));
    const foot = middle.y - (high / 2) * Math.cos(tilt);
    parts.add(
      'hard',
      rod(from(px, bank(px, z) - 0.25, z - 0.1), from(px, foot, z - 0.12), 0.035, 7),
      PALETTE.shell,
    );
    parts.add(
      'hard',
      rod(from(px, bank(px, z + 1.0) - 0.2, z + 1.0), back.setX(px), 0.03, 7),
      PALETTE.shell,
    );
  }
  // Warm water comes out of the heap and goes back into it.
  const from1 = middle
    .clone()
    .add(from(reach, -(high / 2) * Math.cos(tilt), -(high / 2) * Math.sin(tilt)));
  parts.add(
    'hard',
    rope(
      [
        from1,
        from1.clone().add(from(0.16, -0.05, 0.02)),
        from(from1.x + 0.22, bank(from1.x + 0.22, z + 0.15) - 0.15, z + 0.15),
      ],
      0.05,
      8,
    ),
    PALETTE.shellDark,
  );
}
