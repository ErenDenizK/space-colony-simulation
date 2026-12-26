import { Color, Vector3 } from 'three';
import { blend, PALETTE, shade } from '../../kit/palette';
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
import { sleepers, wornWay } from '../../kit/worn';
import { pressed } from '../../kit/yard';
import { type Bank, holdOf } from './bank';
import type { LandedForm } from './form';
import { from } from './furniture';
import { drift } from './land';

const WHITE = new Color(1, 1, 1);

/**
 * What the heap asks of them. Dry soil creeps down to its angle of rest and takes the shelter from
 * the sky with it. So a winch on the crest pulls it back up in a trough, bucket by bucket, panels of
 * the hull hold the ends, and steps lead up to the winch and to the pane. The heap also keeps the
 * warmth in, and only a radiator that looks at the black sky lets it out.
 */
export function addKeeping(parts: PartBin, form: LandedForm, bank: Bank): void {
  const site = siteOf(form);
  addWinch(parts, form, bank, site);
  addTrough(parts, form, bank, site);
  addRadiator(parts, form, bank, site);
  addTerraces(parts, form, bank);
  addClimb(parts, form, bank, site);
}

interface Site {
  /** Across the house: the winch, and the radiator beside it. */
  winch: number;
  radiator: number;
  /** Depth of the crest above the trough. */
  crest: number;
}

function siteOf(form: LandedForm): Site {
  const crest = form.wall.station(0).at.z - 3.35;
  return form.about.plan === 0
    ? { winch: 1.75, radiator: -3.0, crest }
    : { winch: -3.45, radiator: 1.35, crest };
}

const STEEL = blend(PALETTE.steel, PALETTE.shellDark, 0.4);

/** Two legs lean out over the slope, and a drum between two wheels stands behind them. */
function addWinch(
  parts: PartBin,
  { about }: LandedForm,
  bank: Bank,
  { winch: x, crest: z }: Site,
): void {
  const by = <T>(light: T, usual: T, heavy: T): T => ({ light, usual, heavy })[about.weight];
  const high = by(2.5, 2.0, 1.45);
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
  const wheel = by(0.42, 0.5, 0.56);
  for (const side of about.weight === 'light' ? [1] : [-1, 1]) {
    const hub = axle.clone().add(from(side * 0.58, 0, 0));
    const ring = Array.from({ length: 24 }, (_, i) => {
      const t = (i / 24) * Math.PI * 2;
      return hub.clone().add(from(0, Math.cos(t) * wheel, Math.sin(t) * wheel));
    });
    parts.add('hard', rope(ring, 0.026, 6, true), PALETTE.accent);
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

const TROUGH = 0.34;

/** Sheets of the hull, bent up at both sides, lie in the slope from the crates to the crest. */
function addTrough(parts: PartBin, form: LandedForm, bank: Bank, { winch: x, crest }: Site): void {
  const hold = holdOf(form);
  const low = hold.z - 0.2;
  const line = Array.from({ length: 11 }, (_, i) => {
    const z = lerp(low, crest - 0.42, i / 10);
    return from(x, Math.max(bank(x, z), hold.high) + 0.06, z);
  });
  const profile = [
    [-TROUGH - 0.05, 0.25],
    [-TROUGH + 0.03, 0.02],
    [TROUGH - 0.03, 0.02],
    [TROUGH + 0.05, 0.25],
    [TROUGH + 0.09, 0.24],
    [TROUGH + 0.02, -0.04],
    [-TROUGH - 0.02, -0.04],
    [-TROUGH - 0.09, 0.24],
  ] as const;
  // Three sheets, each lapping over the one below it.
  for (const [i, [a, b]] of (
    [
      [0, 4],
      [3, 7],
      [6, 10],
    ] as const
  ).entries())
    parts.add(
      'hard',
      orientOutward(
        gridSurface(
          line
            .slice(a, b + 1)
            .map((p, k) =>
              profile.map(([dx, dy]) =>
                p.clone().add(from(dx * (1 + 0.03 * i), dy + 0.03 * (1 - k / (b - a)), 0)),
              ),
            ),
          { closed: true },
        ),
      ),
      [
        blend(PALETTE.shell, PALETTE.canvas, 0.35),
        shade(PALETTE.shell, 1.1),
        blend(PALETTE.shell, PALETTE.canvas, 0.2),
      ][i]!,
    );
  // The bucket stopped halfway, full.
  const at = line[5]!;
  const steep = Math.atan2(line[6]!.y - line[4]!.y, line[6]!.z - line[4]!.z);
  const size = { light: 1.3, usual: 1.1, heavy: 0.85 }[form.about.weight];
  const put = (box: [number, number, number], y: number, z: number, color: Color): void => {
    parts.add('hard', place(softBox(box, [0, y, z], 0.03), at, [-steep, 0, 0]), color);
  };
  put(
    [0.56, 0.36 * size, 0.62 * size],
    0.24 * size,
    0,
    blend(PALETTE.shellInside, PALETTE.shell, 0.3),
  );
  put([0.62, 0.1, 0.08], 0.44 * size, 0.29 * size, PALETTE.shellDark);
  parts.add(
    'ground',
    place(
      turned(
        [
          [0.25, 0],
          [0.2, 0.08],
          [0.1, 0.15],
          [0.01, 0.17],
        ],
        [0, 0.4 * size, 0],
        14,
      ),
      at,
      [-steep, 0, 0],
    ),
    WHITE,
  );
  const bail = at.clone().add(from(0, 0.36 * size, 0.28 * size));
  const high = { light: 2.5, usual: 2.0, heavy: 1.45 }[form.about.weight];
  const pulley = from(x, bank(x, crest) + high - 0.33, crest - 0.66);
  for (const side of [-1, 1])
    parts.add(
      'hard',
      rod(bail.clone().add(from(side * 0.24, 0, -0.1)), bail.clone().lerp(pulley, 0.3), 0.012, 5),
      PALETTE.steel,
    );
  parts.add('hard', rod(bail.clone().lerp(pulley, 0.3), pulley, 0.014, 5), PALETTE.rope);
  // Below, where it is filled, lies what has come down since.
  parts.add('ground', drift(from(x + 0.1, 0, hold.z - 1.25), 0.85, 0.42, 0.42, 0.1), WHITE);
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

/** Where a slope has a certain height, looked for from above the house outward. */
function contour(
  bank: Bank,
  [cx, cz]: readonly [number, number],
  turn: number,
  height: number,
  limit = 100,
): Vector3 {
  const [dx, dz] = [Math.cos(turn), -Math.sin(turn)];
  let far = 0.5;
  while (far < 9 && Math.abs(cx + dx * far) < limit && bank(cx + dx * far, cz + dz * far) > height)
    far += 0.05;
  return from(cx + dx * far, bank(cx + dx * far, cz + dz * far), cz + dz * far);
}

/** Corners of the house, from which both ends of the heap run down. */
function cornersOf({ wall, front }: LandedForm): readonly [left: number, right: number, z: number] {
  const { at } = wall.station(0);
  return [at.x + front.left + 0.5, at.x + front.right - 0.5, at.z - 2.6];
}

/** How far from the middle anything but soil may stand. */
const REACH = 6.62;

/** Panels of the hull on stakes hold the shoulders of the heap, from where the soil starts to run. */
function addTerraces(parts: PartBin, form: LandedForm, bank: Bank): void {
  const [left, right, z] = cornersOf(form);
  const cream = blend(PALETTE.canvas, PALETTE.shell, 0.3);
  const rows = [
    {
      center: right,
      side: 1,
      from: -0.06,
      to: 0.66,
      paints: [PALETTE.shell, cream, PALETTE.shell],
    },
    { center: left, side: -1, from: -0.5, to: 0.02, paints: [cream, shade(PALETTE.shell, 0.85)] },
  ];
  for (const { center, side, from: start, to, paints } of rows) {
    const height = bank(side * REACH, z);
    paints.forEach((paint, i) => {
      const angle = lerp(start, to, i / (paints.length - 1));
      const turn = side > 0 ? angle : Math.PI - angle;
      const at = contour(bank, [center, z], turn, height + 0.04 * Math.sin(i * 2.7), REACH);
      addPanel(parts, at, turn, paint, 0.05 * Math.sin(i * 3.1 + side));
    });
  }
  // Below them it ran out in tongues, some of them last week.
  for (const [side, dz, long] of [
    [1, 0.5, 1.5],
    [1, -1.5, 1.05],
    [-1, -1.9, 1.3],
  ] as const) {
    const foot = contour(bank, [side > 0 ? right : left, z + dz], side > 0 ? 0 : Math.PI, 0.2);
    parts.add('ground', drift(foot.setY(0), long, long * 0.62, 0.34, 0.2 * dz), WHITE);
  }
}

/** One panel across the fall of the slope, two stakes before it, and soil up to its edge behind. */
function addPanel(parts: PartBin, at: Vector3, turn: number, color: Color, roll: number): void {
  const own = (geometry: Parameters<typeof place>[0]) =>
    place(place(geometry, [0, 0, 0], [-0.14, 0, roll]), at, [0, turn + Math.PI / 2, 0]);
  parts.add('hard', own(softBox([1.5, 0.8, 0.06], [0, -0.02, 0], 0.024)), color);
  parts.add(
    'hard',
    own(pressed(from(0, 0.14, 0.03), from(1, 0, 0), from(0, 1, 0), [1.2, 0.32], 0.024)),
    shade(color, 0.88),
  );
  for (const dx of [-0.4, 0.46])
    parts.add(
      'hard',
      own(rod(from(dx, -0.6, 0.07), from(dx, 0.42 + 0.06 * Math.sin(dx * 9), 0.075), 0.03, 6)),
      PALETTE.steel,
    );
}

/** A way that climbs the end of the heap, steps where it is steepest, and on to all that is up there. */
function addClimb(parts: PartBin, form: LandedForm, bank: Bank, { winch, crest }: Site): void {
  const [left, , z] = cornersOf(form);
  const foot = contour(bank, [left, z], Math.PI - 0.3, 0.06);
  const top = [left + 0.35, z - 0.1] as const;
  const step = [Math.max(-REACH - 0.1, left - 1.5), z - 0.95] as const;
  wornWay(
    parts,
    bank,
    [
      [foot.x - 0.2, foot.z + 2.6],
      [lerp(foot.x, step[0], 0.22), foot.z + 1.1],
      [lerp(foot.x, step[0], 0.6), lerp(foot.z, step[1], 0.6) - 0.35],
      [step[0], step[1]],
    ],
    { width: 0.8, perStretch: 6, tone: 0.72, lip: 0.11 },
  );
  sleepers(parts, bank, [step, [lerp(step[0], top[0], 0.5), z - 0.62], top], {
    count: 5,
    width: 0.86,
    color: shade(PALETTE.shellInside, 0.95),
  });
  const pane = form.glass.x - 0.35;
  wornWay(
    parts,
    bank,
    [
      [top[0], top[1]],
      [Math.min(winch, pane) - 0.6, crest + 0.95],
      [(winch + pane) / 2, crest + 1.0],
      [Math.max(winch, pane) + 0.2, crest + 1.05],
    ],
    { width: 0.62, perStretch: 5, tone: 0.86 },
  );
}
