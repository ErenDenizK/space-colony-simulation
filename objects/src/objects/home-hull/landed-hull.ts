import type { Color, Vector3 } from 'three';
import { clampedWindow } from '../../kit/hard-parts';
import { bolt, smoothTurned } from '../../kit/hard-space';
import { blend, PALETTE, shade } from '../../kit/palette';
import {
  gridSurface,
  lerp,
  loftLoops,
  type PartBin,
  place,
  profileRing,
  rod,
  rope,
  roundedRectangle,
  smoothstep,
  softBox,
  turned,
  webbing,
} from '../../kit/shapes';
import { circleLoop, contactShade, groundAnchor, type Spot, strap } from '../../kit/soft-parts';
import { v3 } from './furnish';
import { type LandedForm, TANK, WINDOW } from './landed-form';

/** Factory white outside, and the green primer wherever the ship was cut open. */
export const WHITE = blend(PALETTE.linen, PALETTE.steel, 0.12);
export const WHITE_OLD = blend(PALETTE.linen, PALETTE.steel, 0.42);
export const PRIMER = blend(PALETTE.shell, PALETTE.shellInside, 0.62);
export const DARK = PALETTE.shellDark;

const RAD = Math.PI / 180;
export const onTank = (x: number, angle: number, radius: number): Vector3 =>
  v3(x, TANK.y + radius * Math.sin(angle), radius * Math.cos(angle));

function addTank(parts: PartBin, form: LandedForm): void {
  const { left } = form;
  const { right, radius, y } = TANK;
  const halfW = WINDOW.width / 2 + 0.02;
  const halfH = WINDOW.height / 2 + 0.02;
  const [low, high] = [
    Math.asin((WINDOW.y - halfH - y) / radius),
    Math.asin((WINDOW.y + halfH - y) / radius),
  ];
  const { porthole } = form;
  const middle = Math.asin((porthole.y - y) / radius);
  const hole = 0.31;
  const columns = [
    ...Array.from({ length: 15 }, (_, i) => lerp(left, right, i / 14)),
    WINDOW.x - halfW,
    WINDOW.x + halfW,
    porthole.x - hole,
    porthole.x + hole,
  ].sort((a, b) => a - b);
  const angles = [
    ...Array.from({ length: 41 }, (_, i) => (-180 + i * 6) * RAD),
    low,
    high,
    middle - hole / radius,
    middle + hole / radius,
  ].sort((a, b) => a - b);
  const isCut = (x: number, a: number): boolean =>
    (Math.abs(x - WINDOW.x) < halfW && a > low && a < high) ||
    (Math.abs(x - porthole.x) < hole && Math.abs(a - middle) * radius < hole);
  parts.add(
    'hard',
    gridSurface(
      angles.map((a) => columns.map((x) => onTank(x, a, radius))),
      {
        keep: (r, c) =>
          !isCut((columns[c]! + columns[c + 1]!) / 2, (angles[r]! + angles[r + 1]!) / 2),
      },
    ),
    WHITE,
  );
  // It was rolled from barrels, and it still shows.
  const ringAt = (x: number, wide: number, tall: number, color: Color, full = true): void => {
    const steps = full ? 64 : 30;
    const path = Array.from({ length: steps + 1 }, (_, i) =>
      full ? (i / steps - 0.25) * Math.PI * 2 : lerp(-125, 30, i / steps) * RAD,
    );
    const rows = (
      [
        [-wide, 0],
        [-wide * 0.6, tall],
        [wide * 0.6, tall],
        [wide, 0],
      ] as const
    ).map(([dx, up]) => path.map((a) => onTank(x + dx, a, radius + up)));
    parts.add('hard', gridSurface(rows, { flip: true }), color);
  };
  for (const x of [left + 0.06, right - 0.06]) ringAt(x, 0.08, 0.05, WHITE_OLD);
  for (const x of [left + 2.2, left + 2.34, 0.18]) ringAt(x, 0.022, 0.014, WHITE_OLD, false);
  const dome = Array.from({ length: 13 }, (_, i): [number, number] => {
    const t = (i / 12) * (Math.PI / 2);
    return [Math.max(0.004, radius * Math.cos(t) ** 0.86), TANK.dome * Math.sin(t)];
  });
  for (const side of [-1, 1])
    parts.add(
      'hard',
      place(smoothTurned(dome, 48), [side < 0 ? left : right, y, 0], [0, (side * Math.PI) / 2, 0]),
      WHITE,
    );
  // The manhole through which men with brushes once climbed into the tank.
  const end = left - TANK.dome;
  if (form.smallWindows >= 2)
    clampedWindow(parts, {
      at: { position: [end - 0.02, y, 0], facing: [-1, 0, 0] },
      groups: { lining: 'snug' },
      width: 0.76,
      height: 0.76,
      radius: 0.38,
      depth: 0.5,
      reach: 0.17,
      boltPitch: 0.2,
      detail: 0.6,
    });
  else {
    const at = v3(end, y, 0);
    parts.add(
      'hard',
      place(
        turned(
          [
            [0.5, -0.06],
            [0.5, 0.02],
            [0.46, 0.045],
            [0.02, 0.05],
          ],
          [0, 0, 0],
          36,
        ),
        at,
        [0, 0, Math.PI / 2],
      ),
      WHITE_OLD,
    );
    for (let i = 0; i < 14; i += 1) {
      const a = ((i + 0.5) / 14) * Math.PI * 2;
      parts.add(
        'fittings',
        place(
          bolt(0, 0, 0, 0.022),
          [end - 0.045, y + Math.sin(a) * 0.42, Math.cos(a) * 0.42],
          [0, -Math.PI / 2, 0],
        ),
        PALETTE.steel,
      );
    }
  }
}

function addWindows(parts: PartBin, form: LandedForm): void {
  const at = (x: number, y: number, z: number): Vector3 =>
    v3(WINDOW.x + x, WINDOW.y + y, WINDOW.z + z);
  // A box carries the load of the shell around the hole that was cut into it.
  parts.add(
    'hard',
    profileRing(
      { width: WINDOW.width, height: WINDOW.height, radius: WINDOW.radius, cornerSteps: 10 },
      [
        [0.26, -0.52],
        [0.15, -0.3],
        [0.15, -0.06],
      ],
      at,
      { orient: false },
    ),
    PRIMER,
  );
  clampedWindow(parts, {
    at: { position: [WINDOW.x, WINDOW.y, WINDOW.z] },
    groups: { lining: 'room' },
    width: WINDOW.width,
    height: WINDOW.height,
    radius: WINDOW.radius,
    depth: 0.47,
    stand: 0.002,
    reach: 0.17,
    innerReach: 0.14,
    mullions: [0.52],
    sill: true,
    detail: 0.8,
    liningPaint: blend(PALETTE.wood, PALETTE.linen, 0.42),
  });
  const { porthole } = form;
  clampedWindow(parts, {
    at: { position: porthole },
    groups: { lining: 'snug' },
    width: 0.62,
    height: 0.62,
    radius: 0.31,
    depth: 0.36,
    reach: 0.15,
    boltPitch: 0.2,
    detail: 0.6,
    liningPaint: blend(PALETTE.wood, PALETTE.linen, 0.2),
  });
}

/** The very piece of hull that was cut out, hinged above the hole it left. */
function addShutter(parts: PartBin): void {
  const width = WINDOW.width + 0.16;
  const arc = WINDOW.height + 0.1;
  const hinge = v3(WINDOW.x, WINDOW.y + WINDOW.height / 2 + 0.27, WINDOW.z + 0.1);
  const lift = 98 * RAD;
  const top = 0.42;
  const [cos, sin] = [Math.cos(lift), Math.sin(lift)];
  // Drawn as it hung in the hull: x along it, y down from the hinge, z out. Then swung up.
  const at = (x: number, down: number, out: number): Vector3 => {
    const a = top - down / TANK.radius;
    const r = TANK.radius + out;
    const y = r * Math.sin(a) - TANK.radius * Math.sin(top);
    const z = r * Math.cos(a) - TANK.radius * Math.cos(top);
    return v3(hinge.x + x, hinge.y + y * cos + z * sin, hinge.z - y * sin + z * cos);
  };
  const outline = roundedRectangle(width, arc, WINDOW.radius, 7, 10);
  const ring = (share: number, out: number, inset = 0): Vector3[] =>
    outline.map((p) =>
      at(p.x * share * (1 - inset / width), 0.05 + arc / 2 - p.y * share * (1 - inset / arc), out),
    );
  const shares = [1, 0.8, 0.6, 0.4, 0.2, 0.004];
  parts.add(
    'hard',
    gridSurface(
      shares.map((s) => ring(s, 0, 0.03)),
      { closed: true },
    ),
    WHITE,
  );
  parts.add(
    'hard',
    gridSurface(
      shares.map((s) => ring(s, -0.06, 0.03)),
      { closed: true, flip: true },
    ),
    PRIMER,
  );
  parts.add(
    'hard',
    loftLoops([ring(1, 0, 0.03), ring(1, -0.012), ring(1, -0.048), ring(1, -0.06, 0.03)], {
      orient: false,
    }),
    WHITE_OLD,
  );
  // The ship's own frames, still riveted to its inner face.
  const beam = (points: Vector3[], wide: number, tall: number): void => {
    const away = points.map(() => v3(0, -1, 0));
    parts.add('hard', webbing(points, away, wide, tall), shade(PRIMER, 0.8));
  };
  for (const x of [-0.92, -0.46, 0, 0.46, 0.92])
    beam(
      Array.from({ length: 8 }, (_, i) => at(x, lerp(0.16, arc - 0.04, i / 7), -0.058)),
      0.036,
      0.05,
    );
  for (const down of [0.5, 1.15])
    beam(
      [-1, 0, 1].map((side) => at(side * (width / 2 - 0.08), down, -0.058)),
      0.05,
      0.075,
    );
  parts.add(
    'fittings',
    rod(hinge.clone().add(v3(-1.12, 0, 0)), hinge.clone().add(v3(1.12, 0, 0)), 0.02, 12),
    PALETTE.steel,
  );
  for (const x of [-0.95, 0, 0.95]) {
    parts.add(
      'hard',
      softBox([0.15, 0.1, 0.2], [hinge.x + x, hinge.y - 0.02, hinge.z - 0.1], 0.014),
      DARK,
    );
    parts.add(
      'hard',
      softBox([0.11, 0.05, 0.26], [hinge.x + x, hinge.y + 0.015, hinge.z + 0.12], 0.012),
      DARK,
    );
  }
  for (const side of [-1, 1]) {
    const foot = v3(WINDOW.x + side * (WINDOW.width / 2 + 0.11), WINDOW.y + 0.36, WINDOW.z + 0.05);
    const head = at(side * (width / 2 - 0.1), 1.0, -0.09);
    const middle = foot.clone().lerp(head, 0.55);
    parts.add('hard', rod(foot, middle, 0.024, 12), DARK);
    parts.add('fittings', rod(middle, head, 0.013, 10), PALETTE.steel);
    for (const p of [foot, head])
      parts.add('hard', softBox([0.055, 0.07, 0.07], p.toArray(), 0.012), DARK);
  }
}

const HEM = 31 * RAD;
const BACK = 205 * RAD;

/**
 * The parachute, sewn into long tubes and filled with air. On other worlds soil would go into them.
 * Here every kilogram hangs from an envelope, so they only keep warmth in and acid off the hull.
 */
function addCoat(parts: PartBin, form: LandedForm, random: () => number): void {
  const { tubes } = form.build;
  const from = form.left + 0.1;
  const pitch = (TANK.right - 0.02 - from) / tubes;
  const base = TANK.radius + 0.02;
  const tall = 0.2 + 0.12 * (pitch - 0.4);
  const steps = 44;
  const lanes = 8;
  for (let g = 0; g < tubes; g += 1) {
    const middle = from + pitch * (g + 0.5);
    const loops = Array.from({ length: steps + 1 }, (_, i) => {
      // Rows crowd at both hems, where a tube closes in a tight curve.
      const u = i / steps;
      const s = u < 0.5 ? 2 * u * u : 1 - 2 * (1 - u) ** 2;
      const a = lerp(HEM, BACK, lerp(u, s, 0.55));
      const end = Math.min(a - HEM, BACK - a) * base;
      const round = Math.sqrt(Math.max(0, 1 - (1 - Math.min(1, end / 0.2)) ** 2));
      // Air gathers where the tube is highest.
      const full = 0.84 + 0.16 * Math.sin(a);
      return Array.from({ length: lanes + 1 }, (__, k) => {
        const across = (k / lanes) * 2 - 1;
        const puff = (1 - Math.abs(across) ** 2.4) ** 0.6;
        return onTank(middle + across * pitch * 0.515, a, base + tall * puff * full * round);
      });
    });
    const isRed = g === Math.round(tubes * 0.17) || g === Math.round(tubes * 0.17) + 1;
    const cloth = isRed ? blend(PALETTE.wool, PALETTE.canvas, 0.42) : PALETTE.canvas;
    const tone = shade(cloth, 0.95 + 0.08 * random());
    parts.add('cloth', gridSurface(loops), (_p, _n, index) => {
      const lane = index % (lanes + 1);
      return lane === 0 || lane === lanes ? shade(tone, 0.72) : tone;
    });
  }
  // A channel under the hem catches what runs down the grooves. It leads to a drum at the end.
  const line = (x: number, dy: number, dz: number): Vector3 => {
    const p = onTank(x, HEM - 0.045, TANK.radius + 0.1);
    return p.add(v3(0, dy - 0.035 * ((TANK.right - x) / 6), dz));
  };
  const section = [
    [0.03, 0.055],
    [-0.02, 0.05],
    [-0.042, 0.02],
    [-0.042, -0.02],
    [-0.02, -0.05],
    [0.03, -0.055],
    [0.03, -0.045],
    [-0.012, -0.04],
    [-0.03, 0],
    [-0.012, 0.04],
    [0.03, 0.045],
  ] as const;
  const [start, stop] = [form.left + 0.02, TANK.right + 0.02];
  parts.add(
    'hard',
    loftLoops(
      [...section, section[0]].map(([dy, dz]) =>
        Array.from({ length: 5 }, (_, i) => line(lerp(start, stop, i / 4), dy, dz)),
      ),
      { closed: false, orient: false },
    ),
    WHITE_OLD,
  );
  const mouth = line(start + 0.03, -0.05, 0);
  const drum = v3(form.left - 0.05, 0, 1.78);
  parts.add(
    'fittings',
    rope(
      [
        mouth,
        mouth.clone().add(v3(0, -0.1, 0.02)),
        v3(mouth.x - 0.02, 2.3, 1.98),
        v3(drum.x, 1.9, 2.0),
        v3(drum.x, 1.2, 1.98),
        v3(drum.x, 0.98, 1.88),
        v3(drum.x, 0.86, drum.z),
      ],
      0.032,
      12,
    ),
    PALETTE.steel,
  );
  parts.add(
    'hard',
    turned(
      [
        [0.2, 0.01],
        [0.23, 0.03],
        [0.23, 0.26],
        [0.244, 0.28],
        [0.23, 0.3],
        [0.23, 0.55],
        [0.244, 0.57],
        [0.23, 0.59],
        [0.23, 0.82],
        [0.2, 0.86],
        [0.05, 0.87],
      ],
      drum.toArray(),
      32,
    ),
    blend(PALETTE.ink, PALETTE.steel, 0.35),
  );
  contactShade(parts, circleLoop(drum, 0.22), { reachMeters: 0.16, strength: 0.55, detail: 0.6 });
}

const saddlesOf = ({ left, build: { saddles } }: LandedForm): number[] =>
  Array.from({ length: saddles }, (_, i) => lerp(left + 0.75, 0.12, i / (saddles - 1)));

/** Straps from ring to ring over the whole coat: nothing else keeps it on the deck in a gust. */
function addStraps(parts: PartBin, form: LandedForm): void {
  const { tubes, straps } = form.build;
  const from = form.left + 0.1;
  const pitch = (TANK.right - 0.02 - from) / tubes;
  const spots = [1, tubes - 1, 3, Math.round(tubes * 0.36)].slice(0, straps);
  for (const seam of spots) {
    const x = from + pitch * seam;
    const isOverWindow = Math.abs(x - WINDOW.x) < 1.45;
    for (const side of isOverWindow ? [-1] : [1, -1]) {
      const [a0, a1] = side > 0 ? [92 * RAD, -8 * RAD] : [88 * RAD, 190 * RAD];
      const path: Spot[] = Array.from({ length: 22 }, (_, i) => {
        const a = lerp(a0, a1, i / 21);
        const lift =
          0.02 +
          0.09 * smoothstep(HEM - 0.1, HEM + 0.12, a) * (1 - smoothstep(BACK - 0.1, BACK, a));
        return { point: onTank(x, a, TANK.radius + lift), normal: v3(0, Math.sin(a), Math.cos(a)) };
      });
      const leg = saddlesOf(form).find((spot) => Math.abs(spot - x) < 0.5);
      // The ring stays clear of the dish of a leg.
      const aside = leg === undefined ? x : leg + (x < leg ? -0.52 : 0.52);
      const at = v3(aside, 0, side * 2.42);
      const pull = path[21]!.point.clone().sub(at).normalize();
      const ring = groundAnchor(parts, 'deck', { at, pull, detail: 0.6 });
      strap(parts, path, {
        widthMeters: form.weight === 2 ? 0.1 : 0.07,
        group: 'cloth',
        ring,
        stitched: false,
        buckle: 'ratchet',
        buckleMeters: 0.5,
      });
    }
  }
}

/** The legs on which the ship came down, bolted to saddles under its tank. */
function addSupports(parts: PartBin, form: LandedForm): void {
  const { leg } = form.build;
  const xs = saddlesOf(form);
  for (const x of xs) {
    const isBesideWindow = x > WINDOW.x - 1.5;
    const [a0, a1] = [-160 * RAD, (isBesideWindow ? -52 : -22) * RAD];
    const wide = 0.09 + leg * 0.5;
    const rows = (
      [
        [-wide, 0],
        [-wide, 0.07],
        [-wide * 0.75, 0.1],
        [wide * 0.75, 0.1],
        [wide, 0.07],
        [wide, 0],
      ] as const
    ).map(([dx, up]) =>
      Array.from({ length: 27 }, (_, i) => {
        const u = i / 26;
        const thin = 0.2 + 0.8 * smoothstep(0, 0.1, Math.min(u, 1 - u));
        return onTank(x + dx, lerp(a0, a1, u), TANK.radius + up * thin);
      }),
    );
    parts.add('hard', gridSurface(rows, { flip: true }), DARK);
    parts.add('hard', softBox([0.34 + leg, 0.24, 1.5], [x, 0.12, 0], 0.03), DARK);
    contactShade(
      parts,
      [v3(x - 0.2, 0, -0.75), v3(x - 0.2, 0, 0.75), v3(x + 0.2, 0, 0.75), v3(x + 0.2, 0, -0.75)],
      {
        reachMeters: 0.4,
        strength: 0.6,
        detail: 0.5,
      },
    );
    for (const side of isBesideWindow ? [-1] : [1, -1]) {
      const a = (side > 0 ? -32 : -148) * RAD;
      const plate = onTank(x, a, TANK.radius + 0.12);
      parts.add('hard', softBox([0.34, 0.4, 0.05], plate.toArray(), 0.014, [-a, 0, 0]), DARK);
      const top = onTank(x, a, TANK.radius + 0.2);
      parts.add(
        'fittings',
        rod(top.clone().add(v3(-0.16, 0, 0)), top.clone().add(v3(0.16, 0, 0)), 0.036, 16),
        PALETTE.steel,
      );
      landingLeg(parts, top, v3(x, 0, side * 2.32), leg);
    }
  }
}

/** An outer sleeve, a bright piston, and a dished foot that was made for soil, not for a deck. */
export function landingLeg(parts: PartBin, top: Vector3, foot: Vector3, radius: number): void {
  const ankle = foot.clone().setY(0.13);
  const at = (t: number): Vector3 => top.clone().lerp(ankle, t);
  parts.add('hard', rod(at(0), at(0.52), radius, 18), WHITE_OLD);
  parts.add('hard', rod(at(0.49), at(0.55), radius * 1.2, 18), DARK);
  parts.add('fittings', rod(at(0.5), at(1), radius * 0.64, 14), PALETTE.steel);
  parts.add('hard', rod(at(0.94), at(1), radius * 0.95, 14), DARK);
  const wide = 0.22 + radius * 1.4;
  parts.add(
    'fittings',
    turned(
      [
        [wide * 0.8, 0],
        [wide, 0.045],
        [wide, 0.065],
        [wide * 0.93, 0.065],
        [wide * 0.72, 0.03],
        [wide * 0.3, 0.07],
        [wide * 0.2, 0.16],
      ],
      foot.toArray(),
      32,
    ),
    shade(PALETTE.steel, 0.9),
  );
  contactShade(parts, circleLoop(foot, wide * 0.8), {
    reachMeters: 0.16,
    strength: 0.6,
    detail: 0.6,
  });
}

export function addLandedHull(parts: PartBin, form: LandedForm, random: () => number): void {
  addTank(parts, form);
  addWindows(parts, form);
  addShutter(parts);
  addCoat(parts, form, random);
  addStraps(parts, form);
  addSupports(parts, form);
  // The way from the tank to the lock has folds, because the two sway apart.
  const folds = Array.from({ length: 31 }, (_, i): [number, number] => {
    const u = i / 30;
    return [0.89 + 0.05 * Math.cos(u * 5 * Math.PI * 2), lerp(1.05, 2.1, u)];
  });
  parts.add(
    'cloth',
    place(smoothTurned(folds, 32), [0, 1.85, 0.2], [0, Math.PI / 2, 0]),
    blend(PALETTE.webbing, PALETTE.steel, 0.4),
  );
}
