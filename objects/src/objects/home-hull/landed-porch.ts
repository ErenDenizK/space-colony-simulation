import { Shape, ShapeGeometry, Vector3 } from 'three';
import { bottle, lampStrip, pressureDoor, steps } from '../../kit/hard-parts';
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
import { circleLoop, contactShade, groundAnchor, stay } from '../../kit/soft-parts';
import { lashing, v3 } from './furnish';
import { ASIDE, DECK, FLOOR, type LandedForm, LOCK, NOSE, NOSE_FOOT, PORCH } from './landed-form';
import { DARK, landingLeg, PRIMER, prop, WHITE, WHITE_OLD } from './landed-hull';
import { ShiftedBin } from './shifted-bin';

const [FIRST, LAST] = [(-6 * Math.PI) / 180, (186 * Math.PI) / 180];
const SPANS = 6;
/** A point of the nose, seen from its axis. A quarter turn is its back. */
const onNose = (r: number, y: number, turn: number): Vector3 =>
  v3(NOSE.x + r * Math.cos(turn), y, NOSE.z - r * Math.sin(turn));

/** The shell of the nose by height: how far it is from the axis, and which way it faces. */
class Shell {
  private readonly slopes: (readonly [number, number])[];

  constructor(private readonly outline: LandedForm['nose']) {
    this.slopes = outline.map((_, i) => {
      const a = outline[Math.max(0, i - 1)]!;
      const b = outline[Math.min(outline.length - 1, i + 1)]!;
      const length = Math.hypot(b[0] - a[0], b[1] - a[1]);
      return [(b[1] - a[1]) / length, -(b[0] - a[0]) / length] as const;
    });
  }

  /** Radius and height, moved into the shell by `inset`. */
  at(y: number, inset = 0): readonly [number, number] {
    const above = this.outline.findIndex(([, height]) => height >= y);
    const k = above < 0 ? this.outline.length - 1 : Math.max(1, above);
    const [a, b] = [this.outline[k - 1]!, this.outline[k]!];
    const t = Math.min(1, Math.max(0, (y - a[1]) / Math.max(1e-6, b[1] - a[1])));
    const [s, u] = [this.slopes[k - 1]!, this.slopes[k]!];
    return [
      Math.max(0.004, lerp(a[0], b[0], t) - lerp(s[0], u[0], t) * inset),
      lerp(a[1], b[1], t) - lerp(s[1], u[1], t) * inset,
    ];
  }

  point(turn: number, y: number, inset = 0): Vector3 {
    const [r, height] = this.at(y, inset);
    return onNose(r, height, turn);
  }
}

/** The shell, panel by panel. An open one keeps a rim as wide as a hand, or nothing at all. */
function addPanels(parts: PartBin, form: LandedForm, shell: Shell, rings: readonly number[]): void {
  const { noseTop, panels } = form.build;
  // The descent burned the tip, and the streaks reach down past the seam.
  const paint = (p: Vector3): ReturnType<typeof blend> => {
    const around = Math.atan2(NOSE.z - p.z, p.x - NOSE.x);
    const streak = 2.1 + 0.4 * Math.sin(around * 7) + 0.25 * Math.sin(around * 17 + 1);
    const burnt = smoothstep(noseTop - streak, noseTop - streak * 0.3, p.y);
    return blend(WHITE, PALETTE.fitting, 0.8 * burnt);
  };
  panels.forEach((row, r) => {
    const [y0, y1] = [rings[r]!, rings[r + 1]!];
    for (let k = 0; k < SPANS; k += 1) {
      const kind = row[k];
      if (kind === '.') continue;
      // The first panel is the one at the left edge, as somebody at the door sees it.
      const [t0, t1] = [lerp(LAST, FIRST, k / SPANS), lerp(LAST, FIRST, (k + 1) / SPANS)];
      if (kind === 'x') {
        const isTip = r === panels.length - 1 && !form.build.sawn;
        const tall = isTip ? 14 : 5;
        const face = (inset: number): Vector3[][] =>
          Array.from({ length: tall + 1 }, (_, j) =>
            Array.from({ length: 7 }, (__, i) =>
              shell.point(lerp(t0, t1, i / 6), lerp(y0, y1, j / tall), inset),
            ),
          );
        parts.add('hard', gridSurface(face(0), { flip: true }), paint);
        parts.add('porch', gridSurface(face(NOSE.wall)), PRIMER);
        continue;
      }
      const middle = [(t0 + t1) / 2, (y0 + y1) / 2] as const;
      const wide = ((t1 - t0) / 2) * shell.at(middle[1])[0] * 2;
      const [w, h] = [Math.abs(wide), y1 - y0];
      const loop = (margin: number, radius: number, inset: number): Vector3[] =>
        roundedRectangle(w - margin * 2, h - margin * 2, radius, 5, 6).map(({ x, y }) =>
          shell.point(middle[0] + (x / w) * (t1 - t0), middle[1] + y, inset),
        );
      const outer = loop(0, 0.001, 0);
      const rim = loop(0.14, 0.24, 0);
      const inner = loop(0.14, 0.24, NOSE.wall);
      parts.add('hard', gridSurface([outer, rim], { closed: true, flip: true }), paint);
      parts.add('hard', gridSurface([rim, inner], { closed: true, flip: true }), WHITE_OLD);
      parts.add(
        'porch',
        gridSurface([inner, loop(0, 0.001, NOSE.wall)], { closed: true, flip: true }),
        PRIMER,
      );
    }
  });
}

/** One bar along the edges of the shell: here the two halves of the nose held together. */
function addEdge(parts: PartBin, form: LandedForm, shell: Shell): void {
  const end = form.noseEnd;
  const heights = form.nose.map(([, y]) => y).filter((y) => y < end - 0.01);
  if (form.build.sawn) heights.push(end);
  const side = (turn: number): Vector3[] => heights.map((y) => shell.point(turn, y, NOSE.wall / 2));
  const tip = shell.point(0, end, NOSE.wall / 2).setX(NOSE.x);
  const paths = form.build.sawn
    ? [side(FIRST), side(LAST)]
    : [[...side(FIRST), tip, ...side(LAST).reverse()]];
  const section = [
    [-0.075, -0.05],
    [-0.088, -0.035],
    [-0.088, 0.035],
    [-0.07, 0.052],
    [0.07, 0.052],
    [0.088, 0.035],
    [0.088, -0.035],
    [0.075, -0.05],
  ] as const;
  for (const path of paths) {
    const frames = path.map((p, i) => {
      const along = path[Math.min(path.length - 1, i + 1)]!.clone()
        .sub(path[Math.max(0, i - 1)]!)
        .normalize();
      const out = along
        .clone()
        .cross(v3(0, 0, 1))
        .normalize();
      return section.map(([u, w]) =>
        p
          .clone()
          .addScaledVector(out, u)
          .add(v3(0, 0, w)),
      );
    });
    parts.add(
      'hard',
      loftLoops(
        [...section, section[0]].map((_, k) => frames.map((f) => f[k % section.length]!)),
        { closed: false },
      ),
      WHITE_OLD,
    );
  }
  for (const turn of [FIRST, LAST])
    for (let y = 0.95; y < end - 0.4; y += 0.62) {
      const p = shell.point(turn, y, NOSE.wall / 2);
      parts.add('hard', softBox([0.065, 0.12, 0.03], [p.x, y, p.z + 0.055], 0.01), DARK);
      parts.add('fittings', bolt(p.x, y, p.z + 0.07, 0.016), PALETTE.steel);
    }
}

/** What is left where a saw went through the shell, and the canvas that closes the hole. */
function addHood(parts: PartBin, form: LandedForm, shell: Shell): void {
  const y = form.noseEnd;
  const arc = (inset: number, dy = 0): Vector3[] =>
    Array.from({ length: 31 }, (_, i) =>
      shell.point(lerp(LAST, FIRST, i / 30), y, inset).add(v3(0, dy, 0)),
    );
  const rim = [arc(-0.03, -0.09), arc(-0.03, 0.02), arc(NOSE.wall + 0.03, 0.02)];
  parts.add('hard', loftLoops([...rim, arc(NOSE.wall + 0.03, -0.09)], { closed: false }), DARK);
  const [a, b] = [arc(0)[0]!, arc(0)[30]!];
  const pole = [a, b].map((p) => p.clone().add(v3(0, 0.03, 0.12)));
  parts.add('fittings', rod(pole[0]!, pole[1]!, 0.045, 14), PALETTE.steel);
  // It was pulled tight once. Now rain stands in it until somebody pushes from below.
  const rows = 9;
  const cloth = Array.from({ length: rows + 1 }, (_, r) => {
    const back = r / rows;
    return arc(0, 0.045).map((edge, i) => {
      const front = pole[0]!
        .clone()
        .lerp(pole[1]!, i / 30)
        .add(v3(0, 0.05, 0));
      const u = Math.sin((i / 30) * Math.PI);
      return front.lerp(edge, back).add(v3(0, -0.34 * Math.sin(back * Math.PI) * u, 0));
    });
  });
  const canvas = blend(PALETTE.canvas, PALETTE.ballast, 0.35);
  parts.add('cloth', gridSurface(cloth, { flip: true }), canvas);
  // Its front edge is rolled around the pole and tied.
  const along = pole[1]!.clone().sub(pole[0]!);
  const onPole = (u: number): Vector3 => pole[0]!.clone().addScaledVector(along, u);
  parts.add('cloth', rod(onPole(0.05), onPole(0.95), 0.068, 14), canvas);
  for (let i = 0; i < 6; i += 1)
    parts.add('cloth', lashing(onPole(0.08 + i * 0.168), along, 0.072, 0.05, 12), PALETTE.webbing);
  for (let i = 1; i < 30; i += 3) {
    const p = shell.point(lerp(LAST, FIRST, i / 30), y - 0.03, -0.05);
    parts.add('fittings', softBox([0.05, 0.16, 0.05], p.toArray(), 0.012), PALETTE.steel);
  }
}

function addNose(deck: PartBin, porch: PartBin, form: LandedForm): void {
  const { build } = form;
  const shell = new Shell(form.nose);
  const end = form.noseEnd;
  const rings = build.sawn
    ? [NOSE_FOOT, 1.6, NOSE.bend, end]
    : [NOSE_FOOT, 1.6, NOSE.bend, lerp(NOSE.bend, end, 0.38), lerp(NOSE.bend, end, 0.7), end];
  addPanels(porch, form, shell, rings);
  addEdge(porch, form, shell);

  // Hoops and stringers stay everywhere, because they are what holds.
  for (const y of rings.slice(0, build.sawn ? 3 : 5)) {
    const height = Math.max(y, NOSE_FOOT + 0.06);
    const steps = 36;
    const path = Array.from({ length: steps + 1 }, (_, i) =>
      shell.point(lerp(LAST, FIRST, i / steps), height, NOSE.wall),
    );
    const inward = path.map((p) => v3(NOSE.x - p.x, 0, NOSE.z - p.z).normalize());
    porch.add('porch', webbing(path, inward, 0.07, 0.085), shade(PRIMER, 0.82));
  }
  for (let k = 1; k < SPANS; k += 1) {
    const turn = lerp(LAST, FIRST, k / SPANS);
    const path = Array.from({ length: 22 }, (_, i) =>
      shell.point(turn, lerp(NOSE_FOOT + 0.02, end - 0.04, (i / 21) ** 0.85), NOSE.wall - 0.02),
    );
    const outward = path.map((p) => v3(p.x - NOSE.x, 0.0001, p.z - NOSE.z).normalize());
    porch.add('porch', webbing(path, outward, 0.085, NOSE.wall - 0.012), shade(PRIMER, 0.9));
  }
  if (build.sawn) addHood(porch, form, shell);
  addNoseLegs(deck, form, shell);

  const { lantern } = form;
  const hook = build.sawn
    ? shell.point(Math.PI / 3, end - 0.1, NOSE.wall)
    : shell.point(Math.PI / 2, end - 0.6, NOSE.wall);
  porch.add(
    'fittings',
    rope([lantern.clone().add(v3(0, 0.14, 0)), lantern.clone().lerp(hook, 0.5), hook], 0.007, 6),
    DARK,
  );
  porch.add(
    'glow',
    softBox([0.17, 0.2, 0.17], lantern.toArray(), 0.05, [0, 0.4, 0], 2),
    PALETTE.linen,
  );
  for (const dy of [-0.115, 0.115])
    porch.add(
      'hard',
      softBox([0.2, 0.035, 0.2], [lantern.x, lantern.y + dy, lantern.z], 0.016, [0, 0.4, 0]),
      DARK,
    );
}

/** A shell that was made to split the wind stands across it now, so it needs legs and wires. */
function addNoseLegs(deck: PartBin, form: LandedForm, shell: Shell): void {
  const { build } = form;
  const spot = (degrees: number, y: number, out: number): Vector3 =>
    form.porch(shell.point((degrees * Math.PI) / 180, y, -out));
  if (build.sawn) {
    for (const degrees of [22, 58, 94, 130]) {
      const turn = (degrees * Math.PI) / 180;
      const head = spot(degrees, 2.1, 0.03);
      const foot = v3(head.x + 0.72 * Math.cos(turn), 0, head.z - 0.72 * Math.sin(turn));
      prop(deck, foot, head, build.leg * 0.6);
    }
    return;
  }
  for (const [degrees, foot] of [
    [26, v3(5.9, 0, -0.6)],
    [58, v3(4.6, 0, -2.6)],
    [122, v3(1.95, 0, -2.75)],
  ] as const) {
    const at = spot(degrees, NOSE.bend, 0.05);
    const turn = (degrees * Math.PI) / 180;
    deck.add('hard', softBox([0.13, 0.34, 0.3], at.toArray(), 0.03, [0, turn, 0]), DARK);
    landingLeg(deck, at, foot.clone().add(v3(ASIDE, 0, 0)), build.leg * 1.05);
  }
  for (const [degrees, x, z] of [
    [-4, 6.1, 1.9],
    [58, 6.0, -2.7],
    [122, 1.2, -4.0],
  ] as const) {
    const from = spot(degrees, lerp(NOSE.bend, build.noseTop, 0.38), 0.02);
    const at = v3(x + ASIDE, 0, z);
    const ring = groundAnchor(deck, 'deck', {
      at,
      pull: from.clone().sub(at).normalize(),
      detail: 0.6,
    });
    stay(deck, from, ring, { radiusMeters: 0.012 + build.leg * 0.05, detail: 0.6 });
    deck.add(
      'hard',
      softBox([0.1, 0.12, 0.1], from.toArray(), 0.02, [0, (degrees * Math.PI) / 180, 0]),
      DARK,
    );
  }
}

function addLock(parts: PartBin): void {
  const lean = (y: number): number => 1.1 - 0.105 * (y - DECK);
  parts.add(
    'hard',
    place(
      smoothTurned(
        [
          ...[0.45, 0.9, 1.4, 1.9, 2.4, 2.86].map((y): [number, number] => [lean(y), y]),
          [0.83, 2.98],
          [0.72, 3.07],
          [0.55, 3.15],
          [0.3, 3.2],
          [0.004, 3.22],
        ],
        64,
      ),
      [LOCK.x, 0, LOCK.z],
      [-Math.PI / 2, 0, 0],
    ),
    WHITE,
  );
  for (const y of [0.76, 2.82])
    parts.add(
      'hard',
      turned(
        [
          [lean(y), y - 0.05],
          [lean(y) + 0.04, y - 0.03],
          [lean(y) + 0.04, y + 0.03],
          [lean(y), y + 0.05],
        ],
        [LOCK.x, 0, LOCK.z],
        64,
      ),
      WHITE_OLD,
    );
  const door = v3(LOCK.x, FLOOR + LOCK.height / 2, LOCK.doorZ);
  parts.add(
    'hard',
    profileRing(
      { width: LOCK.width, height: LOCK.height, radius: 0.24, cornerSteps: 10 },
      [
        [0.16, -0.9],
        [0.16, -0.02],
        [0.15, 0],
        [0.1, 0],
      ],
      (x, y, z) => door.clone().add(v3(x, y, z)),
      { orient: false },
    ),
    WHITE_OLD,
  );
  // What one sees through the port: the pale wall of the lock, and the light on it.
  const back = new Shape(roundedRectangle(LOCK.width + 0.1, LOCK.height + 0.1, 0.26, 8));
  parts.add(
    'lock',
    new ShapeGeometry(back).translate(door.x, door.y, door.z - 0.5),
    PALETTE.shellInside,
  );
  parts.add(
    'lock',
    profileRing(
      { width: LOCK.width, height: LOCK.height, radius: 0.24, cornerSteps: 8 },
      [
        [0.03, -0.12],
        [0.03, -0.52],
      ],
      (x, y, z) => door.clone().add(v3(x, y, z)),
      { orient: false },
    ),
    PALETTE.shellInside,
  );
  pressureDoor(parts, {
    at: { position: door },
    width: LOCK.width,
    height: LOCK.height,
    radius: 0.24,
    hingeSide: 'right',
    leafPaint: shade(blend(PALETTE.wool, PALETTE.shell, 0.34), 0.78),
    detail: 0.8,
  });
  // A curved cut of hull keeps rain off the seal.
  const y = FLOOR + LOCK.height + 0.24;
  const brow = Array.from({ length: 25 }, (_, i) => {
    const t = (i / 24) * 2 - 1;
    const p = (dy: number, dz: number): Vector3 =>
      v3(LOCK.x + t * 0.72, y + dy - 0.15 * t * t, LOCK.doorZ + dz);
    return [p(0.07, -0.4), p(0.014, 0.42), p(-0.04, 0.43), p(-0.045, 0.4), p(0.03, -0.4)];
  });
  parts.add('hard', loftLoops(brow, { capStart: true, capEnd: true }), WHITE_OLD);
  lampStrip(parts, {
    at: { position: [LOCK.x, y - 0.02, LOCK.doorZ + 0.17], facing: [0, -1, 0.05] },
    length: 0.4,
    width: 0.1,
  });
}

/** Where the platform ends below the nose. */
const backOf = (x: number): number =>
  x > LOCK.x + 0.4 ? NOSE.z - Math.sqrt(Math.max(0, 1.84 ** 2 - (x - NOSE.x) ** 2)) : 0.1;

/**
 * The platform. Planks were the first thing that went over the side, so one walks on a grating: a
 * third of the weight, no water stays on it, and whoever looks down sees how far down it is.
 */
function addPlatform(deck: PartBin, porch: PartBin, form: LandedForm): void {
  const { left, right, front } = PORCH;
  const { lift, leg } = form.build;
  const pitch = 0.098;
  const count = Math.round((right - left) / pitch);
  const steel = shade(PALETTE.steel, 0.72);
  for (let i = 0; i <= count; i += 1) {
    const x = lerp(left, right, i / count);
    const back = backOf(x);
    porch.add(
      'hard',
      softBox([0.016, 0.042, front - back], [x, DECK - 0.021, (front + back) / 2], 0.002),
      (p) => {
        // Boots keep the way to the door bright.
        const way = Math.exp(-(((p.x - LOCK.x) / 0.55) ** 4)) * smoothstep(1.5, 1.9, p.z);
        return shade(steel, 1 + 0.35 * way);
      },
    );
  }
  for (let z = front - 0.24; z > -1.1; z -= 0.24) {
    const from = z > 0.1 ? left : LOCK.x + 0.45;
    const half = Math.sqrt(Math.max(0, 1.84 ** 2 - (z - NOSE.z) ** 2));
    const to = z > NOSE.z ? right : NOSE.x + half;
    porch.add('hard', rod(v3(from, DECK - 0.012, z), v3(to, DECK - 0.012, z), 0.009, 4), steel);
  }
  // The frame below, with holes that somebody drilled for a week to save nine kilograms.
  const beam = (x0: number, z0: number, x1: number, z1: number): void => {
    const long = Math.hypot(x1 - x0, z1 - z0);
    const size: [number, number, number] = z0 === z1 ? [long, 0.14, 0.035] : [0.035, 0.14, long];
    porch.add('hard', softBox(size, [(x0 + x1) / 2, DECK - 0.115, (z0 + z1) / 2], 0.012), DARK);
  };
  beam(left, front - 0.02, right, front - 0.02);
  beam(left, 1.0, right, 1.0);
  beam(left + 0.02, 0.15, left + 0.02, front);
  beam(right - 0.02, 0.55, right - 0.02, front);
  for (let x = left + 0.3; x < right - 0.2; x += 0.42)
    porch.add(
      'hard',
      place(
        turned(
          [
            [0.042, 0],
            [0.042, 0.004],
          ],
          [0, 0, 0],
          16,
        ),
        [x, DECK - 0.115, front - 0.003],
        [Math.PI / 2, 0, 0],
      ),
      shade(DARK, 0.35),
    );
  const top = DECK + lift - 0.17;
  const posts = [
    [left + 0.12, front - 0.12],
    [right - 0.12, front - 0.12],
    [left + 0.12, 1.0],
    [right - 0.12, 1.0],
  ] as const;
  const corner = ([x, z]: readonly [number, number], y: number): Vector3 => v3(x + ASIDE, y, z);
  for (const post of form.weight === 2 ? [...posts, [LOCK.x, front - 0.12] as const] : posts) {
    const foot = corner(post, 0);
    deck.add('hard', rod(foot, corner(post, top), leg * 0.56, 14), DARK);
    deck.add(
      'fittings',
      turned(
        [
          [leg * 1.9, 0],
          [leg * 1.9, 0.014],
          [leg * 0.8, 0.03],
        ],
        foot.toArray(),
        20,
      ),
      PALETTE.steel,
    );
    contactShade(deck, circleLoop(foot, leg * 1.7), {
      reachMeters: 0.14,
      strength: 0.5,
      detail: 0.5,
    });
  }
  // Where it stands high, wires keep the posts from folding.
  if (form.weight === 0)
    for (const [a, b] of [
      [0, 1],
      [1, 3],
    ] as const)
      for (const [low, high] of [
        [a, b],
        [b, a],
      ] as const)
        deck.add(
          'fittings',
          rod(corner(posts[low]!, 0.1), corner(posts[high]!, top - 0.05), 0.008, 5),
          PALETTE.steel,
        );
}

/** A tube at the hand, and the cargo net of the hold below it: nobody falls through that. */
function netRail(parts: PartBin, path: readonly Vector3[]): void {
  const up = (p: Vector3, y: number): Vector3 => p.clone().add(v3(0, y, 0));
  const tall = 1.02;
  parts.add(
    'hard',
    rope(
      path.map((p) => up(p, tall)),
      0.024,
      10,
    ),
    PALETTE.accent,
  );
  for (const p of path) {
    parts.add('hard', rod(up(p, -0.12), up(p, tall), 0.02, 10), DARK);
    parts.add('hard', softBox([0.07, 0.1, 0.07], up(p, -0.09).toArray(), 0.012), DARK);
  }
  const cord = PALETTE.rope;
  for (let i = 0; i + 1 < path.length; i += 1) {
    const [a, b] = [path[i]!, path[i + 1]!];
    const cells = Math.max(2, Math.round(a.distanceTo(b) / 0.17));
    const rows = 5;
    const knot = (c: number, r: number): Vector3 => {
      // It hangs a little between the posts.
      const slack = 0.05 * Math.sin((c / cells) * Math.PI) * (r / rows);
      return up(a.clone().lerp(b, c / cells), 0.05 + (r / rows) * 0.9 - slack);
    };
    for (let c = 0; c < cells; c += 1)
      for (let r = 0; r < rows; r += 1) {
        parts.add('cloth', rod(knot(c, r), knot(c + 1, r + 1), 0.0055, 4), cord);
        parts.add('cloth', rod(knot(c + 1, r), knot(c, r + 1), 0.0055, 4), cord);
      }
    for (const r of [0, rows])
      parts.add(
        'cloth',
        rope(
          Array.from({ length: 7 }, (_, k) => knot((k / 6) * cells, r)),
          0.012,
          5,
        ),
        cord,
      );
  }
}

/**
 * The way up. The first builders make steps as high as steps are, wherever they are. With little
 * weight that gives a long stair that nobody needs, and with much weight a ramp was laid over it.
 */
function addWayUp(deck: PartBin, porch: PartBin, form: LandedForm): void {
  const { left, right, front } = PORCH;
  const height = DECK + form.build.lift;
  const at = (x: number, z: number): Vector3 => v3(x, DECK, z);
  const edge = front - 0.04;
  const side = [at(right - 0.04, edge), at(right - 0.04, 1.85), at(right - 0.04, 0.85)];
  const doorX = LOCK.x;
  if (form.weight === 0) {
    const width = 0.86;
    const middle = front - 0.06 - width / 2;
    steps(deck, {
      at: { position: [left + ASIDE + 0.01, 0, middle], facing: [-1, 0, 0] },
      height,
      width,
      count: 10,
      run: 0.27,
      handrail: 'both',
      paint: DARK,
    });
    netRail(porch, [at(left + 0.04, edge), at(2.72, edge), at(4.03, edge), ...side]);
    // The rope that people really use, and the mat below it.
    const rail = at(right - 0.62, edge + 0.1);
    const foot = form.porch(rail).setY(0.05);
    const line = [
      form.porch(rail).setY(height + 1.0),
      ...[0.75, 0.5, 0.25, 0].map((u) => foot.clone().add(v3(0, u * height, 0.05 * u))),
    ];
    deck.add('cloth', rope(line, 0.018, 8), PALETTE.rope);
    for (let y = 0.5; y < height; y += 0.45)
      deck.add(
        'cloth',
        softBox([0.075, 0.07, 0.075], [foot.x, y, foot.z + 0.03], 0.03),
        PALETTE.rope,
      );
    deck.add(
      'cloth',
      softBox([0.95, 0.09, 0.8], [foot.x, 0.045, foot.z + 0.2], 0.04, [0, 0.1, 0], 3),
      shade(PALETTE.ballast, 0.9),
    );
    return;
  }
  const half = 0.76;
  const leftSide = [at(left + 0.04, 1.3), at(left + 0.04, edge)];
  netRail(porch, [...leftSide, at(doorX - half, edge)]);
  netRail(porch, [at(doorX + half, edge), ...side]);
  const start = v3(doorX + ASIDE, 0, front - 0.01);
  if (form.weight === 1) {
    steps(deck, {
      at: { position: start.toArray() },
      height,
      width: 1.4,
      run: 0.29,
      handrail: 'both',
      paint: DARK,
    });
    return;
  }
  // Two floor plates of the hold, with cleats, and rails from the cargo bay on both sides.
  const run = 2.2;
  const slope = Math.atan2(height, run);
  const on = (x: number, u: number, up: number): Vector3 =>
    v3(start.x + x, height * (1 - u) + up, start.z + run * u);
  for (const x of [-0.36, 0.36])
    deck.add(
      'hard',
      softBox([0.7, 0.05, Math.hypot(run, height)], on(x, 0.5, -0.03).toArray(), 0.012, [
        slope,
        0,
        0,
      ]),
      shade(WHITE_OLD, 0.86),
    );
  for (let i = 0; i < 9; i += 1)
    deck.add(
      'hard',
      softBox([1.3, 0.03, 0.045], on(0, (i + 0.6) / 9.4, 0.008).toArray(), 0.01, [slope, 0, 0]),
      DARK,
    );
  for (const s of [-1, 1]) {
    const line = [0.02, 0.5, 0.97].map((u) => on(s * 0.74, u, 0));
    for (const p of line) deck.add('hard', rod(p, p.clone().add(v3(0, 0.86, 0)), 0.034, 12), DARK);
    for (const [y, r] of [
      [0.86, 0.042],
      [0.46, 0.026],
    ] as const)
      deck.add(
        'hard',
        rod(line[0]!.clone().add(v3(0, y, 0)), line[2]!.clone().add(v3(0, y, 0.12)), r, 12),
        y > 0.6 ? PALETTE.accent : DARK,
      );
  }
  contactShade(
    deck,
    [on(-0.7, 0, 0), on(-0.7, 1, 0), on(0.7, 1, 0), on(0.7, 0, 0)].map((p) => p.setY(0)),
    { reachMeters: 0.25, strength: 0.55, detail: 0.6 },
  );
}

/** The sheltered corner under the nose: a case to sit on, boots, a mop, and a bottle of air. */
function addNook(parts: PartBin): void {
  const turn = 0.62;
  const seat = v3(4.42, DECK, -0.28);
  parts.add(
    'porch',
    softBox([1.1, 0.42, 0.46], [seat.x, DECK + 0.21, seat.z], 0.05, [0, -turn, 0], 3),
    blend(PALETTE.shell, PALETTE.canvas, 0.12),
  );
  for (const s of [-0.36, 0.36])
    parts.add(
      'porch',
      softBox(
        [0.06, 0.44, 0.49],
        [seat.x + s * Math.cos(turn), DECK + 0.21, seat.z + s * Math.sin(turn)],
        0.016,
        [0, -turn, 0],
      ),
      DARK,
    );
  for (const [dx, dz, yaw] of [
    [-0.12, 0.42, 0.35],
    [0.12, 0.5, 0.1],
  ] as const) {
    const at = v3(seat.x - 0.1 + dx, DECK, seat.z + dz);
    parts.add(
      'porch',
      place(softBox([0.115, 0.03, 0.3], [0, 0.016, 0.03], 0.012), at, [0, yaw, 0]),
      DARK,
    );
    parts.add(
      'porch',
      place(softBox([0.1, 0.09, 0.26], [0, 0.07, 0.04], 0.042, [0, 0, 0], 2), at, [0, yaw, 0]),
      WHITE_OLD,
    );
    parts.add(
      'porch',
      place(
        turned(
          [
            [0.056, 0.08],
            [0.058, 0.2],
            [0.064, 0.33],
            [0.05, 0.335],
          ],
          [0, 0, -0.05],
          16,
        ),
        at,
        [0.05, yaw, 0],
      ),
      WHITE_OLD,
    );
  }
  const [foot, head] = [v3(4.95, DECK + 0.24, 1.0), v3(5.13, DECK + 1.62, 0.66)];
  parts.add('porch', rod(foot, head, 0.016, 10), PALETTE.wood);
  parts.add(
    'porch',
    place(
      turned(
        [
          [0.1, -0.23],
          [0.075, -0.1],
          [0.03, 0.02],
        ],
        [0, 0, 0],
        14,
      ),
      foot,
      [0.22, 0, 0.13],
    ),
    PALETTE.rope,
  );
  bottle(parts, {
    at: { position: [3.95, DECK, -0.95] },
    groups: { hard: 'porch', fittings: 'porch' },
    detail: 0.5,
  });
}

export function addLandedPorch(deck: PartBin, form: LandedForm): void {
  const porch = new ShiftedBin(deck, form.porch(v3(0, 0, 0)));
  addNose(deck, porch, form);
  addLock(porch);
  addPlatform(deck, porch, form);
  addWayUp(deck, porch, form);
  addNook(porch);
  if (form.weight < 2) return;
  contactShade(
    deck,
    [
      v3(PORCH.left, 0, 1.0),
      v3(PORCH.left, 0, PORCH.front),
      v3(PORCH.right, 0, PORCH.front),
      v3(PORCH.right, 0, 1.0),
    ].map((p) => p.add(v3(ASIDE, 0, 0))),
    { reachMeters: 0.35, strength: 0.5 },
  );
}
