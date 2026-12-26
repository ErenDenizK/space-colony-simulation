import type { Color, Vector3 } from 'three';
import { blend, PALETTE, shade } from '../../kit/palette';
import { clamp01, gridSurface, lerp, rod, rope, smoothstep, softBox } from '../../kit/shapes';
import { boxLoop, contactShade } from '../../kit/soft-parts';
import {
  cord,
  facing,
  jar,
  lash,
  patch,
  post,
  stone,
  SUNK_METERS,
  TINT,
  toward,
  uneven,
  UP,
  v3,
  woven,
} from './make';
import { range } from './mound';
import { RAISED, type Site, spineTop } from './site';

/**
 * The first answer to rain and wind: a second roof of old cloth, high over the house. Cloth has no
 * shape of its own. Here it is pulled tight at poles and hangs in between, so every crease in it
 * leads to something that holds it.
 */

/** Dark spot under whatever stands on the ground. */
export function standing({ parts }: Site, x: number, z: number, size: number): void {
  contactShade(parts, boxLoop(v3(x, 0, z), size, size), {
    reachMeters: 0.1,
    strength: 0.55,
    detail: 0.2,
    steps: 2,
  });
}

/** Posts along the front stand where nobody looks through: beside the window, never before it. */
export function frontPosts({ form, windowX }: Site, left: number, right: number): number[] {
  const small = form.smallWindow;
  return [left, windowX - 1.55, windowX + 1.55, right].filter(
    (x, i, all) =>
      (!small || Math.abs(x - small.center.x) > small.width / 2 + 0.16) &&
      all.every((other, k) => k >= i || Math.abs(other - x) > 0.6),
  );
}

/** Whatever cloth there was: tents, sails, covers of crates. */
const PIECES = [
  PALETTE.ballast,
  blend(PALETTE.canvas, PALETTE.canvasSoil, 0.3),
  blend(PALETTE.ink, PALETTE.canvas, 0.42),
  blend(PALETTE.shell, PALETTE.canvas, 0.35),
  blend(PALETTE.accent, PALETTE.canvas, 0.4),
  blend(PALETTE.webbing, PALETTE.canvas, 0.25),
] as const;

/** Patches were cut from what nobody wore any more. */
const PATCHES = [
  blend(PALETTE.wool, PALETTE.canvasSoil, 0.35),
  blend(PALETTE.linen, PALETTE.canvas, 0.3),
  blend(PALETTE.ink, PALETTE.canvas, 0.15),
  blend(PALETTE.leafDark, PALETTE.canvas, 0.25),
] as const;

/** Beyond the crate, where the cloth ends over the door. */
const RIGHT_END = 6.0;
/** The posts beside the porch. Nobody in a suit should have to walk around them. */
const [DOOR_LEFT, DOOR_RIGHT] = [2.66, 6.1];
/** Cords hold the cloth this far from the heads of the posts. */
const TIE_METERS = 0.17;

interface Fly {
  left: number;
  right: number;
  posts: { front: Vector3[]; back: Vector3[] };
  /** Places along the ridge where a crutch pushes it up. */
  crutches: number[];
  ridgeY: (x: number) => number;
  /** `v` runs from the front edge (-1) over the ridge (0) to the back edge (1). */
  at: (x: number, v: number) => Vector3;
  /** Where a stone pulls the edge down, so that the rain leaves it at one place. */
  low: Vector3;
}

/** Between which two of a list a place lies, and how far on its way: 0 to 1. */
function placeIn(x: number, list: readonly number[]): [number, number, number] {
  let i = 0;
  while (i < list.length - 2 && x > list[i + 1]!) i += 1;
  return [i, i + 1, clamp01((x - list[i]!) / (list[i + 1]! - list[i]!))];
}

function planFly(site: Site): Fly {
  const { form, endX, household } = site;
  const [left, right] = [endX - 1.45, RIGHT_END];
  // Toward the door the edge climbs, so that the rain runs away from it.
  const front = [
    ...frontPosts(site, left + 0.1, DOOR_LEFT)
      .filter((x) => x < DOOR_LEFT - 0.9)
      .map((x, i) => v3(x, i === 0 ? 2.72 : 3.14, i === 0 ? 3.62 : 3.36)),
    v3(DOOR_LEFT, 3.6, 3.66),
    v3(DOOR_RIGHT, 3.86, 4.0),
  ];
  const isRaised = household.raised !== null;
  const backZ = isRaised ? RAISED.z - 0.3 : -3.35;
  // Behind the house they stand in line with the straps, between what is kept there.
  const feet = form.straps
    .slice(1, -1)
    .filter((_, i, all) => (all.length - i) % 2 === 0)
    .map((t) => form.shiftAlong(t, 0));
  const back = [left + 0.1, ...feet.reverse(), DOOR_RIGHT].map((x) =>
    v3(x, (isRaised ? 3.42 : 3.1) + 0.45 * smoothstep(1.5, DOOR_RIGHT, x), backZ),
  );
  const crutches = [
    left + 0.05,
    ...form.straps
      .slice(1)
      .map((t) => form.shiftAlong(t, 4) + 0.16)
      .reverse(),
    3.6,
    DOOR_RIGHT - 0.1,
  ];
  // The ridge of the house hangs through, and a roof that followed it would gather the rain in its
  // middle. So the crutches grow longer there, and the cloth falls in one line to the door.
  const high = spineTop(form, endX - 0.95) + 0.5;
  const ridgeY = (x: number): number => {
    const along = clamp01((x - left) / (right - left));
    const [, , u] = placeIn(x, crutches);
    const line = lerp(high, 4.32, along) - 0.42 * Math.sin(Math.PI * along);
    return Math.max(line, spineTop(form, x) + 0.3) - 0.28 * u * (1 - u);
  };
  const xs = { front: front.map(({ x }) => x), back: back.map(({ x }) => x) };
  const lowX = lerp(xs.front[0]!, xs.front[1]!, 0.42);
  /** The edge between two posts hangs down and draws in, as a slack rope does. */
  const edgeAt = (x: number, side: 'front' | 'back'): { point: Vector3; slack: number } => {
    const list = xs[side];
    const [i, k, u] = placeIn(x, list);
    const [a, b] = [i, k].map((n) => (side === 'front' ? front : back)[n]!) as [Vector3, Vector3];
    const slackness = 4 * u * (1 - u);
    const depth = Math.min(0.34, 0.13 * (b.x - a.x)) * slackness;
    const point = a.clone().lerp(b, u);
    const pulled = side === 'front' ? 0.2 * Math.exp(-(((x - lowX) / 0.4) ** 2)) : 0;
    point.x = x;
    point.y -= depth + pulled;
    point.z -= Math.sign(point.z) * depth * 0.9;
    return { point, slack: slackness * Math.min(1, (b.x - a.x) / 2) };
  };
  const at = (x: number, v: number): Vector3 => {
    const side = v < 0 ? 'front' : 'back';
    const q = Math.abs(v);
    const { point: edge, slack: loose } = edgeAt(x, side);
    const list = side === 'front' ? front : back;
    // From crutch to post the cloth is a tight line. Beside that line it bellies.
    // Over the crate, which is high, it was pulled tighter.
    const tight = 1 - 0.65 * smoothstep(2, 3.2, x);
    const belly = (0.1 + 0.34 * loose) * tight * Math.sin(Math.PI * q ** 0.85);
    const p = v3(x, lerp(ridgeY(x), edge.y, q) - belly, edge.z * q);
    // Creases run out from every post like rays.
    for (const { x: px, z: pz } of list) {
      const [dx, dz] = [x - px, Math.abs(pz) - Math.abs(p.z)];
      const far = Math.hypot(dx, dz);
      if (far > 1.5 || far < 0.02) continue;
      const fade = smoothstep(0.02, 0.3, far) * (1 - smoothstep(0.5, 1.5, far));
      p.y += 0.05 * fade * Math.cos(Math.atan2(dx, dz) * 9);
    }
    p.y += 0.018 * uneven(x, 0, p.z, 0.9, 4);
    // Both ends are cut as an arc from corner to corner. A straight one would flap, and look like the
    // edge of a board.
    const arc = Math.sin(Math.PI * Math.min(1, q)) ** 0.8;
    const [fromLeft, fromRight] = [x - left, right - x].map((far) => clamp01(1 - far / 1.5));
    p.x += arc * (0.62 * fromLeft! - 0.4 * fromRight!);
    p.y -= arc * 0.16 * fromLeft! ** 2;
    return p;
  };
  return {
    ...{ left, right, crutches, ridgeY, at },
    posts: { front, back },
    low: at(lowX, -1),
  };
}

function addCloth(site: Site, { left, right, at }: Fly): void {
  const { parts, random, between } = site;
  // Strips, each lapped over the next like shingles.
  const strips: { from: number; to: number }[] = [];
  for (let x = left; x < right - 0.01;) {
    let to = x + between(1.05, 1.95);
    if (right - to < 0.8) to = right;
    strips.push({ from: x, to });
    x = to;
  }
  const first = Math.floor(random() * PIECES.length);
  const half = [0.05, 0.18, 0.34, 0.51, 0.68, 0.83, 0.94, 1];
  const vs = [...half.map((v) => -v).reverse(), 0, ...half];
  strips.forEach(({ from, to }, i) => {
    const tint = PIECES[(first + i * (i % 2 === 0 ? 1 : 2)) % PIECES.length]!;
    const lift = (i % 2) * 0.02;
    const xs = range(
      from - 0.04,
      Math.min(right, to + 0.04),
      Math.max(4, Math.round((to - from) / 0.31)),
    );
    const rain = (p: Vector3): Color =>
      // Rain has run down it for years, and dust has gone with the rain.
      shade(tint, 0.92 + 0.1 * uneven(p.x * 3, p.y * 0.4, p.z * 0.4, 0.9, i));
    parts.add(
      'cloth',
      toward(gridSurface(xs.map((x) => vs.map((v) => at(x, v).add(v3(0, lift, 0))))), UP),
      rain,
    );
    // The hem was never cut straight. It hangs over the rope in tongues, and the wind plays with it.
    for (const v of [-1, 1]) {
      const out = -v;
      let end = from;
      while (end < to - 0.08) {
        const a = end;
        end = Math.min(to, a + between(0.26, 0.85));
        // Here and there the wind has torn it off.
        if (random() < 0.12) continue;
        const b = end;
        const long = between(0.09, 0.3) * (v < 0 ? 1 : 0.7);
        const phase = random() * 6;
        const rows = [0, 1].map((down) =>
          range(0, 1, 3).map((u) => {
            const p = at(lerp(a, b, u), v);
            const wave = 0.07 * down * Math.sin(phase + u * 3.4);
            const round = down * long * (0.8 + 0.2 * Math.sin(phase * 3 + u * 5));
            return p.add(v3(0.1 * down, -round + 0.01, out * (0.03 + 0.5 * wave + 0.05 * down)));
          }),
        );
        parts.add(
          'cloth',
          toward(gridSurface(rows), v3(0, 0.2, out)),
          shade(tint, 0.86 + 0.1 * random()),
        );
      }
    }
    if (i === 0) return;
    parts.add(
      'cloth',
      rope(
        vs.map((v) => at(from, v).add(v3(0, 0.026, 0))),
        0.012,
        3,
      ),
      PALETTE.webbing,
    );
  });
  // Where it has torn, cloth of another kind is sewn over the tear, never quite straight.
  const width = right - left;
  const start = Math.floor(random() * PIECES.length);
  for (const [i, [u, v, wide, high]] of (
    [
      [0.24, -0.5, 0.62, 0.2],
      [0.47, -0.68, 0.5, 0.17],
      [0.69, -0.42, 0.74, 0.16],
      [0.4, 0.5, 0.66, 0.2],
    ] as const
  ).entries()) {
    const middle = left + width * u;
    const turn = between(-0.22, 0.22);
    const surface = (a: number, b: number, lift: number): Vector3 => {
      const [dx, dv] = [(a - 0.5) * wide, (b - 0.5) * high];
      // One step of `v` is about three and a half meters of cloth.
      return at(middle + dx + turn * dv * 3.5, v + dv - (turn * dx) / 3.5).add(
        v3(0, 0.03 + lift, 0),
      );
    };
    patch(parts, surface, PATCHES[(start + i) % PATCHES.length]!, {
      size: [wide, high * 3.5],
      steps: 4,
      stitchMeters: 0.1,
    });
  }
}

/** Edge ropes, posts with their guys, and the pole under the ridge on its crutches. */
function addPoles(site: Site, fly: Fly): void {
  const { parts, form, windowX } = site;
  const { smallWindow } = form;
  const { left, right, at, posts, ridgeY, crutches } = fly;
  for (const v of [-1, 1])
    parts.add(
      'cloth',
      rope(
        range(left, right, 28).map((x) => at(x, v)),
        0.015,
        4,
      ),
      PALETTE.rope,
    );
  for (const x of [left, right])
    parts.add(
      'cloth',
      rope(
        range(-1, 1, 12).map((v) => at(x, v)),
        0.015,
        4,
      ),
      PALETTE.rope,
    );
  for (const list of [posts.front, posts.back])
    for (const [i, head] of list.entries()) {
      const out = Math.sign(head.z);
      const top = head.clone().add(v3(0, 0.17, out * TIE_METERS));
      const foot = v3(head.x, 0, head.z + out * (TIE_METERS + 0.12));
      post(parts, foot, top, 0.045, { knotMeters: 0.62 });
      const knot = top.clone().add(v3(0, -0.07, 0));
      lash(parts, knot, UP, 0.058);
      // A ring in the hem, and the cord that ties it to its post.
      const ring = at(head.x, out > 0 ? -1 : 1).add(v3(0, 0.02, -out * 0.03));
      cord(parts, [ring, knot], 0.013);
      parts.add(
        'fittings',
        rod(ring.clone().add(v3(0, -0.012, 0)), ring.clone().add(v3(0, 0.022, 0)), 0.045, 8),
        PALETTE.steel,
      );
      standing(site, foot.x, foot.z, 0.09);
      // None before a window. There the post stands by its foot alone: a cord in the lamplight would
      // be a bright thread across the view, and those who step out of the glare would fall over it.
      const isLit = out > 0 && Math.abs(head.x - windowX) < 2.7;
      const isBesideSmall =
        out > 0 && smallWindow !== null && Math.abs(head.x - smallWindow.center.x) < 1.3;
      // None beside the door either. What the last post needs, it gets from the side.
      const isLast = i === list.length - 1;
      if (isLit || isBesideSmall || (out > 0 && !isLast && head.x === DOOR_LEFT)) continue;
      const aside = i === 0 ? -0.36 : isLast ? 0.84 : i % 2 === 0 ? 0.24 : -0.24;
      const peg = v3(head.x + aside, 0, head.z + out * (isLast ? 0.4 : 0.95));
      cord(parts, [top.clone().add(v3(0, -0.06, 0)), peg], 0.009);
      parts.add(
        'hard',
        rod(peg.clone().add(v3(0, -0.5, -0.12 * out)), peg.clone().add(v3(0, 0.12, 0)), 0.018, 5),
        PALETTE.woodDark,
      );
    }
  parts.add(
    'hard',
    rope(
      range(left - 0.32, right + 0.12, 16).map((x) => v3(x, ridgeY(x) - 0.05, 0)),
      0.045,
      6,
    ),
    TINT.bamboo,
  );
  // At its free end two poles from the ground carry it, crossed and tied.
  const cross = v3(left - 0.16, ridgeY(left) - 0.1, 0);
  for (const side of [-1, 1])
    post(
      parts,
      v3(cross.x - 0.1, 0, side * 1.15),
      cross.clone().add(v3(side * 0.05, 0.3, -side * 0.08)),
      0.05,
      { knotMeters: 1.1, tint: TINT.bambooOld },
    );
  lash(parts, cross, v3(1, 0, 0), 0.1);
  for (const x of crutches.slice(1))
    for (const side of [-1, 1])
      parts.add(
        'hard',
        rod(
          v3(x + side * 0.02, spineTop(form, x) - 0.2, side * 0.13),
          v3(x, ridgeY(x) - 0.04, -side * 0.05),
          0.026,
          5,
        ),
        TINT.bambooOld,
      );
}

/** A stone on a cord pulls the edge down between two posts, and the rain follows it into a jar. */
function addRainStone({ parts, random }: Site, low: Vector3): void {
  const hang = v3(low.x, 1.25, low.z);
  cord(parts, [low, hang], 0.009);
  parts.add(
    'earth',
    stone([0.2, 0.17, 0.18], hang.clone().add(v3(0, -0.06, 0)), facing(v3(1, 0, 0.3)), random, 6),
    TINT.stone,
  );
  const foot = v3(low.x, 0, low.z + 0.02);
  parts.add(
    'earth',
    stone(
      [0.62, SUNK_METERS, 0.6],
      foot.clone().setY(0.07 - SUNK_METERS / 2),
      facing(v3(1, 0, 0.5)),
      random,
    ),
    TINT.stoneDark,
  );
  jar(parts, foot.setY(0.06), 0.74, { tint: TINT.jar, sides: 12 });
}

/** A second roof of old cloth over the ridge, on poles, with air between it and the house. */
export function buildFly(site: Site): void {
  const fly = planFly(site);
  addCloth(site, fly);
  addPoles(site, fly);
  addRainStone(site, fly.low);
  buildWindbreak(site, site.endX - 2.12);
}

/** A fence on the side where the wind meets the house: poles, old cloth, and lids of crates. */
function buildWindbreak(site: Site, x: number): void {
  const { parts, random, between } = site;
  const stops = range(-3.4, 2.5, 5);
  const top = (z: number): number => 1.75 + 0.12 * Math.sin(z * 2.3);
  const lean = 0.16;
  const at = (z: number, y: number): Vector3 => v3(x + lean * (y / 1.8), y, z);
  for (const z of stops) {
    post(parts, at(z, 0), at(z, top(z) + between(0.08, 0.3)), 0.04, { knotMeters: 0.55 });
    // A strut on the lee side carries the push.
    parts.add(
      'hard',
      rod(at(z, top(z) * 0.72), v3(x + 0.92, -0.4, z + 0.05), 0.024, 5),
      TINT.bambooOld,
    );
    standing(site, x, z, 0.09);
  }
  for (let i = 0; i + 1 < stops.length; i += 1) {
    const [a, b] = [stops[i]!, stops[i + 1]!];
    const kind = i % 3;
    if (kind === 1) {
      woven(parts, at(a + 0.03, 0.08), v3(0, 0, b - a - 0.06), v3(lean * 0.86, 1.52, 0), {
        seed: i,
      });
      continue;
    }
    if (kind === 2) {
      for (const [k, y] of [0.42, 1.2].entries()) {
        const middle = at((a + b) / 2, y);
        parts.add(
          'hard',
          softBox([0.05, 0.74, b - a - 0.05], middle.toArray(), 0.03, [0, 0, -lean / 1.8]),
          k === 0 ? PALETTE.shell : PALETTE.shellInside,
        );
      }
      continue;
    }
    // Cloth fills with wind like a sail, and is laced to its poles.
    const tint = PIECES[Math.floor(random() * PIECES.length)]!;
    const sail = gridSurface(
      range(0, 1, 6).map((u) =>
        range(0, 1, 6).map((v) => {
          const p = at(lerp(a + 0.05, b - 0.05, u), lerp(0.1, top(lerp(a, b, u)) - 0.06, v));
          return p.add(v3(0.2 * Math.sin(Math.PI * u) * Math.sin(Math.PI * v) ** 0.7, 0, 0));
        }),
      ),
    );
    parts.add('cloth', toward(sail, v3(-1, 0, 0)), tint);
    for (const z of [a, b])
      for (let k = 0; k < 4; k += 1) lash(parts, at(z, 0.25 + k * 0.42), UP, 0.043);
  }
}
