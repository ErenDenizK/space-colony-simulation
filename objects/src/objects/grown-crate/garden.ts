import type { Color, Vector3 } from 'three';
import { blend, PALETTE } from '../../kit/palette';
import { gridSurface, lerp, rope, smoothstep, softBox } from '../../kit/shapes';
import { boxLoop, contactShade } from '../../kit/soft-parts';
import { bamboo, cord, jar, lash, slack, TINT, v3, vary } from './make';
import { range } from './mound';
import { RIGHT, roofPlace, type Site } from './site';

/**
 * What a household on a deck hangs around its house in fifteen years: a frame of bamboo, a garden
 * without soil behind clear film, rails before the edge, and washing in the wind.
 */

/** A net of thin cord, knotted in diamonds, between four corners given as a surface. */
function net(
  site: Site,
  at: (u: number, v: number) => Vector3,
  meshes: readonly [number, number],
  radius = 0.006,
  tint: Color = PALETTE.rope,
): void {
  const [across, down] = meshes;
  // Each cord runs from edge to edge in zigzags; two neighbors meet at every knot.
  for (let row = 0; row <= down; row += 1) {
    const path = range(0, 1, across * 2).map((u, i) =>
      at(u, Math.min(1, Math.max(0, (row + ((row + i) % 2 === 0 ? -0.5 : 0.5)) / down))),
    );
    site.parts.add('cloth', rope(path, radius, 3), tint);
  }
}

/** A rail of lashed culms. Where the deck ends there is nothing below for fifty kilometers. */
function rail(site: Site, points: readonly Vector3[], isWoven = false): void {
  const { parts, between } = site;
  for (let i = 0; i + 1 < points.length; i += 1) {
    const [a, b] = [points[i]!, points[i + 1]!];
    const count = Math.max(1, Math.round(a.distanceTo(b) / 1.05));
    const along = b.clone().sub(a).normalize();
    for (let k = 0; k <= count; k += 1) {
      if (k === count && i + 2 < points.length) continue;
      const foot = a.clone().lerp(b, k / count);
      bamboo(parts, foot, foot.clone().add(v3(0, 1.08 + between(0.02, 0.1), 0)), 0.036);
      for (const y of [1.0, 0.52]) lash(parts, foot.clone().add(v3(0, y, 0)), v3(0, 1, 0), 0.05);
      contactShade(parts, boxLoop(foot, 0.09, 0.09), {
        reachMeters: 0.08,
        strength: 0.5,
        detail: 0.2,
        steps: 2,
      });
    }
    for (const [y, radius] of [
      [1.0, 0.034],
      [0.52, 0.026],
    ] as const) {
      const out = along.clone().multiplyScalar(0.12);
      const lift = v3(0, y + between(-0.02, 0.02), 0);
      bamboo(parts, a.clone().sub(out).add(lift), b.clone().add(out).add(lift), radius, {
        tint: TINT.bambooOld,
      });
    }
    if (isWoven)
      net(
        site,
        (u, v) =>
          a
            .clone()
            .lerp(b, u)
            .add(v3(0, lerp(0.08, 0.98, v), 0)),
        [Math.round(a.distanceTo(b) / 0.2), 5],
        0.0055,
      );
  }
}

/** Leaves around a stem or a bed. Everything here grew from seeds that came along. */
function leaves(
  { parts, random }: Site,
  at: Vector3,
  count: number,
  reach: number,
  tint: Color,
  droop: number,
): void {
  for (let i = 0; i < count; i += 1) {
    const angle = (i * 2.4 + random() * 0.8) % (Math.PI * 2);
    const long = reach * (0.55 + 0.6 * random());
    const rise = reach * (0.75 - droop * random());
    const out = v3(Math.cos(angle), 0, Math.sin(angle));
    const side = v3(-out.z, 0, out.x);
    const half = long * 0.24;
    // It rises, bends under its own weight, and is folded a little along its middle.
    const across = (u: number, width: number): Vector3[] => {
      const on = at
        .clone()
        .addScaledVector(out, long * u)
        .add(v3(0, rise * Math.sin(u * 1.9) - droop * long * u * u * 0.75, 0));
      return [-1, 0, 1].map((hand) =>
        on
          .clone()
          .addScaledVector(side, hand * half * width)
          .add(v3(0, Math.abs(hand) * half * width * 0.4, 0)),
      );
    };
    parts.add(
      'cloth',
      gridSurface([
        across(0, 0.1),
        across(0.3, 0.85),
        across(0.7, 0.95),
        across(1, 0.05),
      ]),
      vary(tint, random, 0.22),
    );
  }
}

/** A net bag with a bed of wet felt in it. Roots need no soil, and soil would weigh a ton. */
function pouch(site: Site, hook: Vector3, drop: number, size: number, kind: number): void {
  const { parts, random } = site;
  const bed = hook.clone().add(v3(0, -drop, 0));
  const sides = 10;
  const ring = (radius: number, y: number): Vector3[] =>
    Array.from({ length: sides }, (_, i) => {
      const angle = (i / sides) * Math.PI * 2;
      return v3(bed.x + Math.cos(angle) * radius, bed.y + y, bed.z + Math.sin(angle) * radius);
    });
  parts.add(
    'cloth',
    gridSurface(
      [
        ring(0.01, -size),
        ring(size * 0.72, -size * 0.72),
        ring(size, -size * 0.1),
        ring(size * 0.9, 0.02),
        ring(0.01, 0.03),
      ],
      {
        closed: true,
        flip: true,
      },
    ),
    (_p, _n, index) =>
      index >= sides * 3 ? PALETTE.woodDark : blend(PALETTE.webbing, PALETTE.leafDark, 0.35),
  );
  // The net around it, gathered at the hook.
  for (let i = 0; i < 5; i += 1) {
    const angle = (i / 5) * Math.PI * 2 + 0.3;
    const around = (radius: number, y: number, turn: number): Vector3 =>
      v3(
        bed.x + Math.cos(angle + turn) * radius,
        bed.y + y,
        bed.z + Math.sin(angle + turn) * radius,
      );
    cord(
      parts,
      [
        hook,
        around(size * 1.02, 0, 0),
        around(size * 0.8, -size * 0.7, 0.35),
        around(0.01, -size * 1.03, 0.6),
      ],
      0.006,
    );
  }
  const green = [PALETTE.leaf, PALETTE.leafDark, blend(PALETTE.leaf, PALETTE.accent, 0.3)][
    kind % 3
  ]!;
  const top = bed.clone().add(v3(0, 0.02, 0));
  if (kind % 3 === 0) {
    leaves(site, top, 18, size * 1.7, green, 0.6);
    for (let i = 0; i < 4; i += 1) {
      const angle = random() * Math.PI * 2;
      const fruit = top
        .clone()
        .add(
          v3(
            Math.cos(angle) * size * 1.02,
            -size * (0.1 + 0.4 * random()),
            Math.sin(angle) * size * 1.02,
          ),
        );
      parts.add(
        'cloth',
        softBox([0.045, 0.045, 0.045], fruit.toArray(), 0.021, [0, 0, 0], 2),
        PALETTE.wool,
      );
    }
  } else if (kind % 3 === 1) {
    // Vines run down over the edge.
    leaves(site, top, 12, size * 1.4, green, 0.6);
    for (let i = 0; i < 5; i += 1) {
      const angle = (i / 5) * Math.PI * 2 + random();
      const long = 0.35 + 0.45 * random();
      const from = top.clone().add(v3(Math.cos(angle) * size, 0, Math.sin(angle) * size));
      cord(
        parts,
        [top, from, from.clone().add(v3(Math.cos(angle) * 0.05, -long, Math.sin(angle) * 0.05))],
        0.005,
        PALETTE.leafDark,
      );
      for (let k = 1; k <= 4; k += 1)
        leaves(
          site,
          from.clone().add(v3(Math.cos(angle) * 0.03, (-long * k) / 4, Math.sin(angle) * 0.03)),
          2,
          0.1,
          green,
          0.8,
        );
    }
  } else leaves(site, top, 21, size * 1.9, green, 0.35);
}

/** The beam before the front, from which the garden hangs. */
export interface Beam {
  beamY: number;
  beamZ: number;
  posts: number[];
  left: number;
  right: number;
}

/** Bamboo ribs carry a milky film before the front. It keeps the mist off, and lets the light in. */
function addAwning(site: Site): Beam {
  const { parts, form, endX, windowX } = site;
  const [left, right] = [endX - 1.1, 2.98];
  const [beamY, beamZ] = [2.86, 3.3];
  const small = form.smallWindow;
  const posts = [left + 0.12, windowX - 1.62, windowX + 1.62, right - 0.08].filter(
    (x, i, all) =>
      (!small || Math.abs(x - small.center.x) > small.width / 2 + 0.16) &&
      all.every((other, k) => k >= i || Math.abs(other - x) > 0.6),
  );
  bamboo(parts, v3(left - 0.1, beamY, beamZ), v3(right + 0.06, beamY, beamZ), 0.044);
  for (const x of posts) {
    bamboo(parts, v3(x, 0, beamZ), v3(x, beamY + 0.1, beamZ), 0.042);
    lash(parts, v3(x, beamY, beamZ + 0.004), v3(1, 0, 0), 0.066);
    contactShade(parts, boxLoop(v3(x, 0, beamZ), 0.1, 0.1), {
      reachMeters: 0.1,
      strength: 0.5,
      detail: 0.2,
      steps: 2,
    });
  }
  // Each rib starts on the roof, above the eave, and bends out to the beam.
  const [low, high] = [form.fromCrate(0.1), 0.985];
  const rib = (x: number, share: number, lift = 0): Vector3 => {
    const t = Math.min(high, Math.max(low, form.tAt(x, 3)));
    const from = roofPlace(site, t, 0.62, 1, 0.1).point;
    const mid = roofPlace(site, t, 0.84, 1, 0.16).point;
    const to = v3(x, beamY + 0.06, beamZ + 0.1);
    const a = v3(x, from.y, from.z).lerp(v3(x, mid.y + 0.12, mid.z + 0.1), share);
    const b = v3(x, mid.y + 0.12, mid.z + 0.1).lerp(to, share);
    return a.lerp(b, share).add(v3(0, lift + 0.1 * Math.sin(Math.PI * share), 0));
  };
  const count = Math.round((right - left) / 0.92);
  const xs = range(left, right, count);
  const shares = [0, 0.16, 0.33, 0.5, 0.67, 0.84, 1];
  for (const x of xs)
    parts.add(
      'hard',
      rope(
        shares.map((share) => rib(x, share, -0.02)),
        0.021,
        6,
      ),
      vary(TINT.bamboo, site.random, 0.1),
    );
  for (let i = 0; i + 1 < xs.length; i += 1)
    parts.add(
      'film',
      gridSurface(
        range(xs[i]!, xs[i + 1]!, 6).map((x, k) =>
          shares.map((share) =>
            rib(
              x,
              share,
              0.012 - 0.055 * Math.sin((Math.PI * k) / 6) * smoothstep(0.1, 0.8, share),
            ),
          ),
        ),
      ),
      PALETTE.linen,
    );
  // Its lower hem, and the drops that the mist leaves there run into a bottle.
  parts.add(
    'cloth',
    rope(
      range(left, right, 20).map((x) => rib(x, 1, 0.012)),
      0.013,
      5,
    ),
    PALETTE.webbing,
  );
  const drip = v3(right - 0.02, beamY - 0.02, beamZ + 0.13);
  parts.add(
    'hard',
    rope([drip, v3(drip.x + 0.02, 1.4, drip.z), v3(drip.x, 0.62, drip.z)], 0.013, 5),
    PALETTE.linen,
  );
  jar(parts, v3(drip.x, 0, drip.z), 0.62, {
    tint: blend(PALETTE.shell, PALETTE.linen, 0.5),
    lid: true,
    sides: 12,
  });
  return { beamY, beamZ, posts, left, right };
}

/**
 * Clear film hangs around each bed of plants down to a hoop. The mist would burn the leaves, and what
 * they breathe out stays with them.
 */
function addClearCover({ parts }: Site, { beamY, beamZ }: Beam, bed: [number, number]): void {
  const [middle, half] = [(bed[0] + bed[1]) / 2, (bed[1] - bed[0]) / 2 + 0.36];
  const deep = 0.36;
  const loop = (y: number, swell: number): Vector3[] =>
    Array.from({ length: 14 }, (_, i) => {
      const angle = (i / 14) * Math.PI * 2;
      const [c, s] = [Math.cos(angle), Math.sin(angle)];
      // Straight along the beam, and round at the ends.
      const x = middle + Math.sign(c) * Math.abs(c) ** 0.4 * (half + swell);
      return v3(x, y, beamZ + Math.sign(s) * Math.abs(s) ** 0.7 * (deep + swell));
    });
  const foot = 0.52;
  parts.add(
    'film',
    gridSurface(
      [
        loop(beamY - 0.02, -0.04),
        loop(lerp(beamY, foot, 0.4), 0.03),
        loop(foot, 0),
      ],
      { closed: true, flip: true },
    ),
    PALETTE.linen,
  );
  for (const [y, radius] of [
    [beamY - 0.04, 0.016],
    [foot, 0.026],
  ] as const) {
    const hoop = loop(y, y === foot ? 0 : -0.04);
    parts.add('hard', rope([...hoop, hoop[0]!.clone()], radius, 4), TINT.bamboo);
  }
}

/** The garden hangs from the beam, everywhere but before the windows and the door. */
function addGarden(site: Site, beam: Beam): void {
  const { beamY, beamZ, posts } = beam;
  /** From where to where plants hang without a gap. */
  const beds: [number, number][] = [];
  const { windowX, form, endX, between } = site;
  const small = form.smallWindow;
  const isFree = (x: number): boolean =>
    Math.abs(x - windowX) > 1.5 &&
    (!small || Math.abs(x - small.center.x) > small.width / 2 + 0.22) &&
    posts.every((post) => Math.abs(post - x) > 0.24);
  let kind = Math.floor(between(0, 3));
  for (let x = endX - 0.72; x < 2.8; x += 0.2) {
    if (!isFree(x)) continue;
    const drop = kind % 2 === 0 ? between(0.5, 0.68) : between(0.95, 1.2);
    pouch(site, v3(x, beamY - 0.03, beamZ), drop, between(0.17, 0.215), kind);
    // A second one hangs from the first, so that a wall of leaves shades the wall of cloth.
    const under = v3(x + 0.03, beamY - drop - 0.24, beamZ);
    pouch(site, under, between(0.42, 0.62), between(0.14, 0.17), kind + 1);
    const bed = beds.at(-1);
    if (bed && x - bed[1] < 1) bed[1] = x;
    else beds.push([x, x]);
    kind += 1;
    x += 0.26;
  }
  for (const bed of beds) addClearCover(site, beam, bed);
}

/** Shirts, trousers, and a sheet. Water is dear here, wind is not. */
function addLaundry(site: Site, from: Vector3, to: Vector3): void {
  const { parts, random, between } = site;
  const line = slack(from, to, 0.12, 14);
  cord(parts, line, 0.007);
  const length = from.distanceTo(to);
  const along = to.clone().sub(from).normalize();
  const side = v3(-along.z, 0, along.x);
  const dyes = [
    PALETTE.linen,
    PALETTE.ink,
    PALETTE.wool,
    PALETTE.canvas,
    PALETTE.accent,
    blend(PALETTE.leaf, PALETTE.linen, 0.4),
  ];
  const on = (run: number): Vector3 => {
    const u = run / length;
    return from
      .clone()
      .lerp(to, u)
      .add(v3(0, -4 * 0.12 * u * (1 - u), 0));
  };
  /** A piece of cloth: its outline as half widths at each height, and how the wind lifts it. */
  const hang = (
    run: number,
    wide: number,
    high: number,
    halves: readonly number[],
    tint: Color,
  ): void => {
    const phase = random() * 6;
    const rows = halves.map((half, i) => {
      const v = i / (halves.length - 1);
      return range(-1, 1, 5).map((u) => {
        const blow = 0.2 * v ** 1.4 * high + 0.03 * Math.sin(u * 3 + v * 4 + phase) * v;
        return on(run + (u * half * wide) / 2)
          .add(v3(0, -v * high * (1 - 0.06 * v), 0))
          .addScaledVector(side, blow);
      });
    });
    parts.add('cloth', gridSurface(rows), vary(tint, random, 0.08));
    for (const u of [-0.8, 0.8])
      parts.add(
        'hard',
        softBox(
          [0.016, 0.07, 0.02],
          on(run + (u * halves[0]! * wide) / 2)
            .add(v3(0, 0.005, 0))
            .toArray(),
          0,
        ),
        PALETTE.wood,
      );
  };
  let run = 0.32;
  let piece = Math.floor(random() * 3);
  while (run < length - 0.5) {
    const tint = dyes[Math.floor(random() * dyes.length)]!;
    const kind = piece % 4;
    if (kind === 0) {
      hang(run + 0.42, 0.84, between(0.8, 0.95), [1, 1, 1, 1, 1], tint);
      run += 1.0;
    } else if (kind === 1) {
      // A shirt hangs by its hem, with its sleeves down.
      hang(run + 0.26, 0.5, 0.62, [1, 0.98, 0.96, 1.0, 1.05], tint);
      hang(run + 0.02, 0.15, 0.46, [0.9, 1, 1, 0.9, 0.8], tint);
      hang(run + 0.5, 0.15, 0.44, [0.9, 1, 1, 0.9, 0.8], tint);
      run += 0.78;
    } else if (kind === 2) {
      hang(run + 0.12, 0.19, 0.78, [1.2, 1.1, 1, 0.9, 0.85], tint);
      hang(run + 0.34, 0.19, 0.8, [1.2, 1.1, 1, 0.9, 0.85], tint);
      run += 0.62;
    } else {
      for (let i = 0; i < 3; i += 1)
        hang(
          run + 0.08 + i * 0.2,
          0.13,
          0.26,
          [1, 0.9, 0.8, 1.1, 0.9],
          dyes[(piece + i) % dyes.length]!,
        );
      run += 0.72;
    }
    piece += 1;
  }
}

/** Everything in the garden. */
export function buildGarden(site: Site): void {
  const { parts, endX, windowX } = site;
  const beam = addAwning(site);
  addGarden(site, beam);
  const outer = endX - 2.02;
  // Around the tall end, and before the front as far as the window leaves it free.
  const gate = Math.max(endX - 0.7, windowX - 3.1);
  rail(
    site,
    [
      v3(endX - 0.5, 0, -3.0),
      v3(outer, 0, -3.0),
      v3(outer, 0, 3.75),
      v3(Math.min(gate, windowX - 1.9), 0, 3.75),
    ],
    true,
  );
  rail(site, [v3(RIGHT + 0.42, 0, 2.1), v3(RIGHT + 0.42, 0, 4.4)], true);
  // The mast of the line stands in the corner of the rail.
  const mast = v3(outer, 0, 3.6);
  bamboo(parts, mast, v3(mast.x, 2.62, mast.z), 0.045);
  addLaundry(site, v3(mast.x + 0.02, 2.42, mast.z), v3(endX - 0.62, 2.5, -2.0));
  // Strips of cloth on a cord tell those at the window how hard it blows.
  const tints = [PALETTE.wool, PALETTE.accent, PALETTE.ink, PALETTE.leaf, PALETTE.linen];
  const stay = slack(v3(mast.x, 2.6, mast.z), v3(endX - 0.98, 2.95, 3.3), 0.1, 6);
  cord(parts, stay, 0.006);
  stay.slice(0, -1).forEach((at, i) => {
    const long = 0.34 + 0.12 * Math.sin(i * 2.7);
    const strip = range(0, 1, 5).map((u) =>
      [0, 0.075 * (1 - 0.35 * u)].map((dx) =>
        at.clone().add(v3(dx + 0.12 * u, -long * u * 0.85, 0.16 * u + 0.03 * Math.sin(u * 7 + i))),
      ),
    );
    parts.add('cloth', gridSurface(strip), tints[i % tints.length]!);
  });
}
