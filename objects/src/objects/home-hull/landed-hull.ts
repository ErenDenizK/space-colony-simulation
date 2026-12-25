import type { Color, Vector3 } from 'three';
import { clampedWindow } from '../../kit/hard-parts';
import { bolt, smoothTurned } from '../../kit/hard-space';
import { blend, PALETTE, shade, wornEdges } from '../../kit/palette';
import {
  gridSurface,
  lerp,
  loftLoops,
  orientOutward,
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
import { ASIDE, type LandedForm, LOCK, TANK, WINDOW } from './landed-form';
import { ShiftedBin } from './shifted-bin';

/** Factory white outside, and the green primer wherever the ship was cut open. */
export const WHITE = blend(PALETTE.linen, PALETTE.steel, 0.12);
export const WHITE_OLD = blend(PALETTE.linen, PALETTE.steel, 0.42);
export const PRIMER = blend(PALETTE.shell, PALETTE.shellInside, 0.62);
export const DARK = PALETTE.shellDark;
/** The big window came out of the side of the ship, with its frame. */
const FRAME = blend(PALETTE.shell, PALETTE.shellInside, 0.3);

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
    sill: true,
    detail: 0.8,
    framePaint: wornEdges(FRAME),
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
/** The coat ends below the widest part of the tank, where its shadow is. */
const BACK = 222 * RAD;

/** The tubes of the coat, and how high it stands over the tank at a place. */
function coatOf(form: LandedForm): {
  from: number;
  pitch: number;
  heightAt: (x: number, angle: number) => number;
} {
  const from = form.left + 0.1;
  const pitch = (TANK.right - 0.02 - from) / form.build.tubes;
  const tall = 0.2 + 0.12 * (pitch - 0.4);
  const heightAt = (x: number, angle: number): number => {
    const end = Math.min(angle - HEM, BACK - angle) * TANK.radius;
    if (end <= 0) return 0;
    const lane = (x - from) / pitch;
    const across = (lane - Math.floor(lane)) * 2 - 1;
    const round = Math.sqrt(Math.max(0, 1 - (1 - Math.min(1, end / 0.3)) ** 2));
    // Air gathers where the tube is highest.
    const full = 0.84 + 0.16 * Math.sin(angle);
    return tall * (1 - Math.abs(across) ** 2.4) ** 0.6 * full * round;
  };
  return { from, pitch, heightAt };
}

/**
 * The parachute, sewn into long tubes and filled with air. On other worlds soil would go into them.
 * Here every kilogram hangs from an envelope, so they only keep warmth in and acid off the hull.
 */
function addCoat(parts: PartBin, form: LandedForm, random: () => number): void {
  const { tubes } = form.build;
  const { from, pitch, heightAt } = coatOf(form);
  const base = TANK.radius + 0.02;
  const steps = 44;
  const lanes = 8;
  for (let g = 0; g < tubes; g += 1) {
    const middle = from + pitch * (g + 0.5);
    const loops = Array.from({ length: steps + 1 }, (_, i) => {
      // Rows crowd at both hems, where a tube closes in a tight curve.
      const u = i / steps;
      const s = u < 0.5 ? 2 * u * u : 1 - 2 * (1 - u) ** 2;
      const a = lerp(HEM, BACK, lerp(u, s, 0.55));
      return Array.from({ length: lanes + 1 }, (__, k) => {
        const across = (k / lanes) * 2 - 1;
        // A hair inside the seam, so that both sides of it belong to this tube.
        const height = heightAt(middle + across * pitch * 0.4999, a);
        return onTank(middle + across * pitch * 0.515, a, base + height);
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
  addChannel(parts, form);
}

/** A channel under the hem catches what runs down the grooves. A hose leads it to the ballast. */
function addChannel(parts: PartBin, form: LandedForm): void {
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
  const mouth = line(start + 0.05, -0.04, 0);
  parts.add(
    'cloth',
    rope(
      [0, 0.12, 0.3, 0.6, 0.9, 1.2, 1.55, 1.85].map((down, i) => {
        const a = HEM - 0.05 - down / TANK.radius;
        return i === 0 ? mouth : onTank(mouth.x + 0.02, a, TANK.radius + 0.05);
      }),
      0.026,
      10,
    ),
    blend(PALETTE.ink, PALETTE.steel, 0.35),
  );
}

/**
 * The house's own way out. If the deck went down, this envelope would fill, the straps would be cut,
 * and the tank would float off alone. It has lain folded on the roof since the first year.
 */
function addReserve(parts: PartBin, form: LandedForm): void {
  const long = 1.75;
  const x0 = form.left + 0.72;
  const y = TANK.y + TANK.radius + 0.4;
  const round = 0.34;
  const color = blend(PALETTE.accent, PALETTE.canvas, 0.22);
  const bands = [0.2, 0.5, 0.8];
  const rows = Array.from({ length: 41 }, (_, i) => {
    const u = i / 40;
    const end = Math.min(u, 1 - u) / 0.13;
    const close = end >= 1 ? 1 : Math.max(0.05, Math.sqrt(1 - (1 - end) ** 2));
    const pinch = bands.reduce((sum, b) => sum + 0.17 * Math.exp(-(((u - b) / 0.028) ** 2)), 0);
    return Array.from({ length: 32 }, (__, k) => {
      const a = (k / 32) * Math.PI * 2;
      const fold = 1 + 0.05 * Math.sin(a * 7 + Math.sin(u * 9) * 1.5) * close;
      const r = round * close * (1 - pinch) * fold;
      // It has settled into the coat in all these years.
      return v3(
        x0 + long * u,
        y + r * Math.sin(a) * (Math.sin(a) < 0 ? 0.62 : 0.84),
        r * 1.4 * Math.cos(a),
      );
    });
  });
  parts.add('cloth', orientOutward(gridSurface(rows, { closed: true })), color);
  for (const b of bands) {
    const x = x0 + long * b;
    const path = Array.from({ length: 25 }, (_, i) => {
      const a = lerp(200, -20, i / 24) * RAD;
      const down = Math.max(0, -Math.sin(a)) * 0.3;
      return v3(x, y + round * 0.78 * Math.sin(a) - down, round * 1.27 * Math.cos(a) * (1 + down));
    });
    const out = path.map((p) => v3(0, p.y - y + 0.02, p.z).normalize());
    parts.add('cloth', webbing(path, out, 0.075, 0.012), PALETTE.webbing);
    parts.add(
      'hard',
      softBox([0.1, 0.05, 0.075], [x, y + 0.02, round * 1.27 + 0.012], 0.014),
      PALETTE.wool,
    );
  }
  // Lines lead from its mouth to the straps that would carry the house.
  const spots = strapSpots(form).filter(({ isWhole }) => isWhole);
  for (const [k, { x }] of spots.entries())
    for (const angle of [58 * RAD, 122 * RAD]) {
      const start = v3(x0 + long * (k === 0 ? 0.02 : 0.98), y - 0.02, 0);
      const end = onTank(x, angle, TANK.radius + 0.26);
      const path = Array.from({ length: 9 }, (_, i) => {
        const u = i / 8;
        const p = start.clone().lerp(end, u);
        // It lies on the round of the roof.
        const out = v3(0, p.y - TANK.y, p.z);
        const lift = Math.max(0, TANK.radius + 0.25 - out.length());
        return p.addScaledVector(out.normalize(), lift);
      });
      parts.add('cloth', rope(path, 0.011, 5), PALETTE.webbing);
    }
}

/** Where a strap runs over the tank, and on which sides one can see it reach the deck. */
function strapSpots({ left, weight }: LandedForm): { x: number; isWhole: boolean }[] {
  const beside = left + 2.27;
  const spots = [
    { x: left + 0.3, isWhole: true },
    { x: beside, isWhole: true },
    { x: 0.4, isWhole: true },
    { x: -1.75, isWhole: false },
    { x: -0.55, isWhole: false },
  ];
  return weight === 0 ? spots.slice(0, 4) : spots;
}

/** Straps from ring to ring over the whole tank: nothing else keeps it on the deck in a gust. */
function addStraps(parts: PartBin, form: LandedForm): void {
  const { lift } = form.build;
  const reach = TANK.radius + 0.02;
  const { heightAt } = coatOf(form);
  for (const { x, isWhole } of strapSpots(form))
    for (const side of isWhole ? [1, -1] : [-1]) {
      // The stair passes in front of the last strap of a tank that stands high.
      const far = form.weight === 0 ? (x > 0 && side > 0 ? 1.98 : 2.95) : 2.55;
      const height = TANK.y + lift;
      const leave = -Math.atan2(height, far) + Math.acos(reach / Math.hypot(height, far));
      const [a0, a1] = side > 0 ? [92 * RAD, leave] : [(isWhole ? 88 : 36) * RAD, Math.PI - leave];
      const path: Spot[] = Array.from({ length: 40 }, (_, i) => {
        const a = lerp(a0, a1, i / 39);
        // It lies on the crests of the coat, pulled in a little, and passes over the channel.
        const crest = Math.max(...[-0.04, 0, 0.04].map((dx) => heightAt(x + dx, a)));
        const over = side > 0 ? 0.15 * Math.exp(-(((a - HEM + 0.04) / 0.07) ** 4)) : 0;
        return {
          point: form.up(onTank(x, a, reach + 0.01 + Math.max(crest, over))),
          normal: v3(0, Math.sin(a), Math.cos(a)),
        };
      });
      const at = v3(x, 0, side * far);
      const pull = path[39]!.point.clone().sub(at).normalize();
      const ring = groundAnchor(parts, 'deck', { at, pull, detail: 0.6 });
      strap(parts, path, {
        widthMeters: form.weight === 2 ? 0.115 : 0.08,
        color: blend(PALETTE.accent, PALETTE.webbing, 0.5),
        group: 'cloth',
        ring,
        stitched: false,
        buckle: 'ratchet',
        buckleMeters: 0.62,
      });
    }
}

const saddlesOf = ({ left, weight }: LandedForm): number[] =>
  weight === 2 ? [left + 0.45, left + 1.95, -2.2, -1.15, -0.1] : [left + 1.02, 0.1];

/** What carries the tank: thin legs far apart, the ship's own legs, or a row of short props. */
function addSupports(parts: PartBin, form: LandedForm): void {
  const { leg, lift } = form.build;
  const isDown = form.weight === 2;
  for (const x of saddlesOf(form)) {
    const isBesideWindow = x > WINDOW.x - 1.5;
    const [a0, a1] = isDown
      ? [-148 * RAD, (isBesideWindow ? -40 : -32) * RAD]
      : [-160 * RAD, (isBesideWindow ? -38 : -22) * RAD];
    const wide = isDown ? 0.13 : 0.06 + leg * 0.5;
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
        return form.up(onTank(x + dx, lerp(a0, a1, u), TANK.radius + up * thin));
      }),
    );
    parts.add('hard', gridSurface(rows, { flip: true }), DARK);
    for (const side of [1, -1]) {
      const degrees = isBesideWindow && side > 0 ? 45 : 33;
      const a = (side > 0 ? -degrees : degrees - 180) * RAD;
      if (isDown) {
        const head = form.up(onTank(x, a - side * 0.12, TANK.radius + 0.1));
        prop(parts, v3(x, 0, side * 2.42), head, leg * 0.58);
        continue;
      }
      const plate = form.up(onTank(x, a, TANK.radius + 0.12));
      parts.add('hard', softBox([0.2 + leg, 0.4, 0.05], plate.toArray(), 0.014, [-a, 0, 0]), DARK);
      const top = form.up(onTank(x, a, TANK.radius + 0.2));
      parts.add(
        'fittings',
        rod(top.clone().add(v3(-0.16, 0, 0)), top.clone().add(v3(0.16, 0, 0)), 0.036, 16),
        PALETTE.steel,
      );
      const isHigh = form.weight === 0;
      landingLeg(parts, top, v3(x, 0, side * (isHigh ? 1.92 : 2.42)), leg);
    }
  }
  if (form.weight === 0) {
    // Crossed wires turn four thin legs into a frame.
    const [a, b] = saddlesOf(form);
    for (const z of [1, -1])
      for (const [from, to] of [
        [a!, b!],
        [b!, a!],
      ] as const)
        parts.add(
          'fittings',
          rod(v3(from, 0.2, z * 1.9), v3(to, TANK.y + lift - 1.2, z * 1.72), 0.009, 5),
          PALETTE.steel,
        );
  }
  const long = [form.left - 0.2, TANK.right + 0.2] as const;
  const z = isDown ? 0.95 : 0.55;
  contactShade(
    parts,
    [v3(long[0], 0, -z), v3(long[0], 0, z), v3(long[1], 0, z), v3(long[1], 0, -z)],
    { reachMeters: isDown ? 0.75 : 1.1, strength: isDown ? 0.7 : 0.4 - 0.12 * lift },
  );
}

/** A short round post with a plate at each end, driven in with a wedge. */
export function prop(parts: PartBin, foot: Vector3, head: Vector3, radius: number): void {
  parts.add('hard', rod(foot.clone().setY(0.05), head, radius, 16), WHITE_OLD);
  const lean = Math.atan2(head.x - foot.x, head.z - foot.z);
  parts.add(
    'hard',
    softBox([radius * 3.6, 0.07, radius * 4.4], [foot.x, 0.035, foot.z], 0.014, [0, lean, 0]),
    DARK,
  );
  parts.add(
    'hard',
    softBox([radius * 2.9, 0.09, radius * 2.2], [foot.x, 0.1, foot.z], 0.014, [0.25, lean, 0]),
    PALETTE.wood,
  );
  parts.add('hard', rod(head.clone().lerp(foot, 0.09), head, radius * 1.5, 16), DARK);
  contactShade(parts, circleLoop(foot, radius * 2), {
    reachMeters: 0.2,
    strength: 0.6,
    detail: 0.5,
  });
}

/**
 * Water in sacks: what they drink, what they wash with, and what goes over the side first. One pull
 * at the cord that runs through all the pins lets every sack fall.
 */
function addBallast(parts: PartBin, form: LandedForm): void {
  const { left, weight } = form;
  const count = weight === 1 ? 7 : 8;
  const angle = (weight === 0 ? -66 : -50) * RAD;
  const wet = blend(PALETTE.ink, PALETTE.canvas, 0.24);
  const [from, to] = [left + 1.15, weight === 2 ? -2.55 : -0.35];
  if (weight === 2) {
    // Nothing can hang below a tank that lies on its belly. The sacks lean on it instead.
    for (let i = 0; i < 6; i += 1) {
      const x = [left + 0.82, left + 1.22, left + 1.6, -1.82, -1.5, -0.62][i]!;
      sack(
        parts,
        v3(x, 0.02, 1.98 + 0.05 * (i % 2)),
        0.2,
        0.46,
        shade(wet, 0.92 + 0.05 * (i % 3)),
        0.16,
      );
      contactShade(parts, circleLoop(v3(x, 0, 2), 0.17), {
        reachMeters: 0.14,
        strength: 0.55,
        detail: 0.4,
      });
    }
    return;
  }
  const rail = (x: number): Vector3 => form.up(onTank(x, angle, TANK.radius + 0.1));
  parts.add('hard', rod(rail(from - 0.25), rail(to + 0.25), 0.028, 10), DARK);
  const tall = weight === 0 ? 0.62 : 0.5;
  const cord: Vector3[] = [];
  for (let i = 0; i < count; i += 1) {
    const x = lerp(from, to, i / (count - 1));
    const at = rail(x);
    sack(
      parts,
      at.clone().add(v3(0, -tall - 0.13, 0)),
      0.17,
      tall,
      shade(wet, 0.9 + 0.05 * (i % 3)),
    );
    parts.add('fittings', rod(at, at.clone().add(v3(0, -0.14, 0)), 0.014, 8), PALETTE.steel);
    parts.add(
      'hard',
      softBox([0.06, 0.05, 0.05], [at.x, at.y - 0.03, at.z + 0.03], 0.012),
      PALETTE.wool,
    );
    cord.push(at.clone().add(v3(0, -0.03, 0.07)));
    if (i + 1 < count)
      cord.push(rail(lerp(from, to, (i + 0.5) / (count - 1))).add(v3(0, -0.12, 0.07)));
  }
  const end = cord[cord.length - 1]!;
  const grip = form.up(onTank(0.62, -30 * RAD, TANK.radius + 0.12));
  cord.push(
    end
      .clone()
      .lerp(grip, 0.5)
      .add(v3(0, -0.06, 0.05)),
    grip,
  );
  parts.add('cloth', rope(cord, 0.009, 5), PALETTE.wool);
  parts.add(
    'hard',
    rope(
      circleLoop(v3(0, 0, 0), 0.07, 18).map((p) =>
        v3(grip.x + p.x, grip.y - 0.07 + p.z, grip.z + 0.02),
      ),
      0.014,
      8,
      true,
    ),
    PALETTE.wool,
  );
}

/** A skin full of water, tied at the neck. `slump` is how much it gives way below. */
function sack(
  parts: PartBin,
  foot: Vector3,
  radius: number,
  tall: number,
  color: Color,
  slump = 0,
): void {
  const outline = [
    [0.02, 0],
    [0.62 + slump * 2, 0.02],
    [0.93 + slump, 0.13],
    [1, 0.3],
    [0.94, 0.5],
    [0.76, 0.7],
    [0.42, 0.85],
    [0.2, 0.92],
    [0.3, 1],
    [0.02, 1],
  ] as const;
  const rows = outline.map(([r, y], j) =>
    Array.from({ length: 16 }, (_, i) => {
      const a = (i / 16) * Math.PI * 2;
      const fold = j > 4 && j < 9 ? 1 + 0.09 * Math.sin(a * 5) : 1;
      return foot
        .clone()
        .add(v3(Math.cos(a) * r * radius * fold, y * tall, Math.sin(a) * r * radius * fold));
    }),
  );
  parts.add('cloth', orientOutward(gridSurface(rows, { closed: true })), color);
  parts.add(
    'cloth',
    turned(
      [
        [radius * 0.24, tall * 0.905],
        [radius * 0.3, tall * 0.92],
        [radius * 0.24, tall * 0.935],
      ],
      foot.toArray(),
      10,
    ),
    PALETTE.rope,
  );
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

/**
 * The way from the tank to the lock has folds, because the two sway apart. A ring clamps them at
 * each end: one is welded to the dome, and one sits on a neck that goes through the nose.
 */
function addBellows(parts: PartBin): void {
  const [from, to] = [TANK.right + 0.78, TANK.right + 1.44];
  const axis = [LOCK.neckY, LOCK.neckZ] as const;
  const [y, z] = axis;
  const along = (outline: [number, number][], color: Color, group: string): void => {
    parts.add(group, place(smoothTurned(outline, 48), [0, y, z], [0, Math.PI / 2, 0]), color);
  };
  const r = LOCK.neck;
  const folds = Array.from({ length: 49 }, (_, i): [number, number] => {
    const u = i / 48;
    const wave = 0.5 - 0.5 * Math.cos(u * 6 * Math.PI * 2);
    return [r - 0.03 + 0.085 * wave ** 0.8, lerp(from, to, u)];
  });
  along(folds, blend(PALETTE.webbing, PALETTE.steel, 0.4), 'cloth');
  for (const [a, b] of [
    [from - 0.32, from + 0.03],
    [to - 0.03, LOCK.x + ASIDE - 0.4],
  ] as const)
    along(
      [
        [r - 0.05, a],
        [r - 0.05, b],
      ],
      WHITE_OLD,
      'hard',
    );
  for (const x of [from, to]) {
    along(
      [
        [r - 0.06, x - 0.045],
        [r + 0.075, x - 0.045],
        [r + 0.085, x - 0.035],
        [r + 0.085, x + 0.035],
        [r + 0.075, x + 0.045],
        [r - 0.06, x + 0.045],
      ],
      DARK,
      'hard',
    );
    for (let i = 0; i < 20; i += 1) {
      const a = ((i + 0.5) / 20) * Math.PI * 2;
      const at = v3(x, y + Math.sin(a) * (r + 0.09), z + Math.cos(a) * (r + 0.09));
      parts.add(
        'fittings',
        softBox([0.055, 0.03, 0.03], at.toArray(), 0.008, [-a, 0, 0]),
        PALETTE.steel,
      );
    }
  }
}

export function addLandedHull(parts: PartBin, form: LandedForm, random: () => number): void {
  const tank = new ShiftedBin(parts, form.up(v3(0, 0, 0)));
  addTank(tank, form);
  addWindows(tank, form);
  addShutter(tank);
  addCoat(tank, form, random);
  addReserve(tank, form);
  addBellows(tank);
  addStraps(parts, form);
  addSupports(parts, form);
  addBallast(parts, form);
}
