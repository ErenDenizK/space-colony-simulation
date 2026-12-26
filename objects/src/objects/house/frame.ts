import { Vector3 } from 'three';
import { clampedWindow } from '../../kit/hard-parts';
import { clothPaint } from './cloth';
import { EAVE, type HouseForm, leanOf, type Side } from './form';
import { cap, cord, slab } from './plain';
import type { House } from './traits';
import {
  button,
  clamp01,
  gridSurface,
  lerp,
  loftLoops,
  rope,
  smoothstep,
  softBox,
  sweepInPlane,
  turned,
  stage,
} from '../../kit/shapes';
import { blend, PALETTE, shade } from '../../kit/palette';
import {
  boxLoop,
  clampRing,
  contactShade,
  groundAnchor,
  soilLip,
  stay,
} from '../../kit/soft-parts';

/** The frame stands this far beyond the end of the canvas, which hangs in it. */
const FRAME_BEYOND_METERS = 0.095;

/** Outline of a beam that is beveled only outside, where light and eyes meet it. */
const BEVELED = (width: number, height: number, cut: number): [number, number][] => [
  [width / 2, height / 2 - cut],
  [width / 2 - cut, height / 2],
  [-width / 2, height / 2],
  [-width / 2, -height / 2],
  [width / 2 - cut, -height / 2],
  [width / 2, -height / 2 + cut],
];

/** Outline of a beam whose edges nobody sees from the ground. */
const SQUARE = (width: number, height: number): [number, number][] => [
  [width / 2, height / 2],
  [-width / 2, height / 2],
  [-width / 2, -height / 2],
  [width / 2, -height / 2],
];

function addSpine({ parts, form }: House): void {
  const acrossRidge = new Vector3(0, 0, 1);
  const path = Array.from({ length: 13 }, (_, i) =>
    form.spinePoint(lerp(form.spineStart, 1, i / 12)),
  );
  parts.add('hard', sweepInPlane(path, acrossRidge, BEVELED(0.15, 0.11, 0.024)), PALETTE.shellDark);
  // The spine traveled in lengths. A sleeve and two pins join them at every strap.
  for (const strap of form.straps.slice(1, -1)) {
    const sleeve = [-0.158, 0.158].map((offset) => form.spinePoint(strap + form.fromCrate(offset)));
    parts.add('hard', sweepInPlane(sleeve, acrossRidge, SQUARE(0.19, 0.15)), PALETTE.fitting);
    for (const offset of [-0.11, 0.11]) {
      const pin = form.spinePoint(strap + form.fromCrate(offset));
      for (const side of [1, -1])
        parts.add(
          'fittings',
          button(pin.clone().setZ(side * 0.074), new Vector3(0, 0, side), 0.02, 0.014, 6),
          PALETTE.steel,
        );
    }
  }
  // Over the crate it stands on two shoes, and a cap closes its end.
  for (const meters of [-2.25, -0.237]) {
    const { x } = form.spinePoint(form.fromCrate(meters));
    parts.add('hard', softBox([0.2, 0.28, 0.13], [x, 3.23, 0], 0.03), PALETTE.fitting);
  }
  const start = form.spinePoint(form.spineStart);
  parts.add(
    'hard',
    softBox([0.1, 0.15, 0.19], [start.x + 0.01, start.y, 0], 0.025),
    PALETTE.fitting,
  );
}

function framePlane(t: number): Vector3 {
  return new Vector3(1, leanOf(t), 0).normalize();
}

function addEndFrame({ parts, form, footing, ground }: House): void {
  const t = form.fromEnd(-FRAME_BEYOND_METERS);
  const normal = framePlane(1);
  const steps = 10;
  const half = (side: 1 | -1): Vector3[] =>
    Array.from({ length: steps + 1 }, (_, i) => form.basePoint(t, i / steps, side));
  const path = [...half(1), ...half(-1).reverse()];
  parts.add('hard', sweepInPlane(path, normal, BEVELED(0.2, 0.15, 0.03)), PALETTE.shellDark);
  for (const side of [1, -1] as const) {
    // Telescoping sleeves: the frame is taller than the crate that carried it.
    for (const s of [0.41, 0.76]) {
      const sleeve = Array.from({ length: 2 }, (_, i) =>
        form.basePoint(t, s + (i - 0.5) * 0.064, side),
      );
      parts.add('hard', sweepInPlane(sleeve, normal, SQUARE(0.245, 0.195)), PALETTE.fitting);
      const out = form.baseNormal(1, s, side);
      for (const shift of [-0.018, 0.018]) {
        const pin = form.basePoint(t, s + shift, side).addScaledVector(out, 0.118);
        parts.add('fittings', button(pin, out, 0.026, 0.018, 6), PALETTE.steel);
      }
    }
    // The bank has swallowed a foot where it is deep: the leg goes on down through it, and the
    // ground has closed around it with a raised lip.
    const buried = form.basePoint(t, 0.05, side);
    const level = ground.heightAt(buried.x, buried.z);
    if (level > 0.16) {
      const leg = form.basePoint(t, form.shareAt(t, level), side);
      soilLip(parts, footing, boxLoop(leg, 0.15, 0.2, 0.03), {
        heightMeters: 0.075,
        reachMeters: 0.4,
        overlapMeters: 0.012,
        innerMeters: 0.066,
        shade: 1.5,
        detail: 0.4,
        seed: 6,
        groundAt: ground.heightAt,
      });
      continue;
    }
    const foot = form.basePoint(t, 0, side);
    parts.add(
      'hard',
      slab([0.5, 0.06, 0.46], [foot.x, 0, foot.z], { hidden: ['bottom'] }),
      PALETTE.fitting,
    );
    parts.add(
      'hard',
      slab([0.27, 0.2, 0.3], [foot.x - 0.01, 0.12, foot.z], { hidden: ['bottom'] }),
      PALETTE.fitting,
    );
    if (footing === 'deck')
      contactShade(parts, boxLoop(foot, 0.5, 0.46), { reachMeters: 0.1, strength: 0.6 });
    // The plate is bedded: soil lies over its edge, so no light runs under it.
    soilLip(parts, footing, boxLoop(foot, 0.5, 0.46), {
      heightMeters: 0.05,
      reachMeters: 0.34,
      overlapMeters: 0.035,
      innerMeters: 0.024,
      detail: 0.4,
      seed: 4,
    });
    for (const [dx, dz] of [
      [0.19, 0.17],
      [-0.19, 0.17],
      [0.19, -0.17],
      [-0.19, -0.17],
    ] as const)
      parts.add(
        'fittings',
        button(new Vector3(foot.x + dx, 0.029, foot.z + dz), new Vector3(0, 1, 0), 0.028, 0.03, 6),
        PALETTE.steel,
      );
  }
  // Two legs and the spine meet here.
  const apex = form.spinePoint(t);
  parts.add(
    'hard',
    softBox([0.24, 0.52, 0.34], [apex.x + 0.02, apex.y - 0.14, 0], 0.04, [0, 0, leanOf(1)]),
    PALETTE.fitting,
  );
  parts.add(
    'fittings',
    button(new Vector3(apex.x - 0.02, apex.y - 0.02, 0.17), new Vector3(0, 0, 1), 0.05, 0.03, 8),
    PALETTE.steel,
  );
  parts.add(
    'fittings',
    button(new Vector3(apex.x - 0.02, apex.y - 0.02, -0.17), new Vector3(0, 0, -1), 0.05, 0.03, 8),
    PALETTE.steel,
  );
}

/** Everything on a floating platform stays inside its rail. */
const DECK_REACH_METERS = 6.25;

/**
 * Two stays pull the end frame outward. That single pull stretches the whole house. They are a mesh
 * of their own because they throw no shadow: under this wide sun, a line this thin would only leave
 * broken dashes on the sand.
 */
function addStays({ parts, form, footing, ground }: House, originX: number): void {
  const apex = form.spinePoint(form.fromEnd(-0.16));
  for (const side of [1, -1] as const) {
    const from = apex.clone().add(new Vector3(-0.12, -0.02, side * 0.1));
    const at = new Vector3(form.shiftAlong(1, 0) - 3, 0, side * 1.75);
    // A deck ends early. There the stays run down steeply, and the jointed spine alone, bolted
    // stiff, keeps the frame out.
    if (footing === 'deck')
      at.setX(-Math.sqrt(DECK_REACH_METERS ** 2 - 1.95 ** 2) + originX).setZ(side * 1.95);
    const pull = from.clone().sub(at).normalize();
    const group = 'shadowless';
    parts.add(group, softBox([0.13, 0.12, 0.1], from.toArray(), 0.03), PALETTE.fitting);
    const ring = groundAnchor(parts, footing, {
      at,
      pull,
      across: new Vector3(0, 0, 1),
      groundAt: ground.heightAt,
      group,
      detail: 0.25,
    });
    stay(parts, from, ring, { radiusMeters: 0.022, screwMeters: 1.15, detail: 0.35, group });
  }
}

/**
 * The end wall is the pressure wall, one hand behind the frame: gores like a parachute, clamped
 * around the round window of the sleeping loft. The loft is why the house rises toward this end.
 */
export const LOFT_WINDOW = { insideMeters: 0.42, y: 3.28, radius: 0.41 };

/**
 * A point on the inside of the whole hull at one place along the house: the canvas up to its free
 * edge, then the ridge cushion.
 */
function hullPoint(form: HouseForm, t: number, s: number, side: Side, inset: number): Vector3 {
  const edge = 1 - form.ridgeScallop(t);
  const normal = form.baseNormal(t, s, side);
  // Without the small folds, which a bound hem has pulled smooth.
  if (s <= edge) return form.skinPoint(t, s, side, false).addScaledVector(normal, -inset);
  const atEdge = form.heightOf(t, edge, side);
  const share = (s - edge) / (1 - edge);
  const cushion = 0.14 * Math.sin((Math.min(1, share * 1.25) * Math.PI) / 2);
  const height = lerp(atEdge, cushion, smoothstep(0, 0.4, share));
  return form.basePoint(t, s, side).addScaledVector(normal, height - inset);
}

/**
 * The rim of an end wall as a closed line: up the front, down the back, and along the foot. Returns
 * a place for a share of its length, and the share that lies on the ground, at the end of the line.
 */
function rimCurve(
  rimPoint: (s: number, side: Side) => Vector3,
  foot: number,
): { at: (share: number) => Vector3; footShare: number } {
  const outline: Vector3[] = [];
  const steps = 90;
  for (let i = 0; i <= steps; i += 1) outline.push(rimPoint(lerp(foot, 1, i / steps), 1));
  for (let i = steps; i >= 0; i -= 1) outline.push(rimPoint(lerp(foot, 1, i / steps), -1));
  const lengths = [0];
  outline.forEach((point, i) => {
    if (i > 0) lengths.push(lengths[i - 1]! + point.distanceTo(outline[i - 1]!));
  });
  const last = lengths[lengths.length - 1]!;
  const total = last + outline[0]!.distanceTo(outline[outline.length - 1]!);
  const at = (share: number): Vector3 => {
    const wanted = (share - Math.floor(share)) * total;
    let k = lengths.findIndex((length) => length > wanted);
    if (k < 0) k = lengths.length;
    const from = lengths[k - 1]!;
    return outline[k - 1]!.clone().lerp(
      outline[k % outline.length]!,
      (wanted - from) / ((lengths[k] ?? total) - from),
    );
  };
  return { at, footShare: (total - last) / total };
}

/** The same rim as evenly spaced points on the smooth shape, for the wall of the room. */
export function endRim(
  form: HouseForm,
  t: number,
  inset: number,
  foot: number,
  count: number,
): Vector3[] {
  const { at } = rimCurve(
    (s, side) => form.basePoint(t, s, side).addScaledVector(form.baseNormal(t, s, side), -inset),
    foot,
  );
  return Array.from({ length: count }, (_, i) => at(i / count));
}

/**
 * The clamp ring of the pressure wall is a bent beam, so it does not follow the swelling of the
 * canvas around it. It runs in one even line a hand inside the lowest places of the canvas.
 */
function clampLine(form: HouseForm, t: number): (s: number, side: Side, inset: number) => Vector3 {
  const count = 80;
  const linesOf = (side: Side): number[] => {
    const heights = Array.from({ length: count + 1 }, (_, i) =>
      hullPoint(form, t, i / count, side, 0).distanceTo(form.basePoint(t, i / count, side)),
    );
    let line = heights.map((_, i) => Math.min(...heights.slice(Math.max(0, i - 4), i + 5)));
    for (let pass = 0; pass < 14; pass += 1)
      line = line.map(
        (height, i) => (line[Math.max(0, i - 1)]! + 2 * height + line[Math.min(count, i + 1)]!) / 4,
      );
    return line;
  };
  const lines = { 1: linesOf(1), [-1]: linesOf(-1) } as Record<Side, number[]>;
  return (s, side, inset) => {
    const place = Math.min(s, 1 - 1e-6) * count;
    const line = lines[side];
    const height = lerp(line[Math.floor(place)]!, line[Math.floor(place) + 1]!, place % 1);
    const point = form
      .basePoint(t, s, side)
      .addScaledVector(form.baseNormal(t, s, side), height - inset);
    return point.setX(form.shiftAlong(t, point.y));
  };
}

/** Inside the hood, one bound hem runs up, over the ridge, and down, and a cord laces it. */
function addHoodLacing({ parts, form }: House): void {
  const hemTo = 0.998;
  const frameAt = form.fromEnd(-FRAME_BEYOND_METERS);
  const profile = [
    [form.fromEnd(0.19), 0.074],
    [hemTo, 0.05],
    [hemTo, 0.01],
  ] as const;
  // The canvas folds inward at its two seams, so the hem folds there too.
  const shares = [
    ...Array.from({ length: 11 }, (_, i) => lerp(0.06, 1, i / 10)),
    form.lowSeam + 0.001,
    EAVE,
  ].sort((a, b) => a - b);
  // It starts under the outer edge of the clamp ring.
  const clamp = clampLine(form, form.fromEnd(LOFT_WINDOW.insideMeters));
  const underClamp = [1, -1].map((side) => shares.map((s) => clamp(s, side as Side, 0.07)));
  const rows = [
    [...underClamp[0]!, ...underClamp[1]!.reverse()],
    ...profile.map(([t, depth]) => [
      ...shares.map((s) => hullPoint(form, t, s, 1, depth)),
      ...shares.map((s) => hullPoint(form, t, s, -1, depth)).reverse(),
    ]),
  ];
  parts.add(
    'canvas',
    loftLoops(rows, { closed: false, orient: false }),
    shade(PALETTE.canvas, 0.9),
  );
  const eyeletAt = form.fromEnd(0.118);
  for (const side of [1, -1] as const) {
    const count = 7;
    const shareAt = (step: number): number => lerp(0.14, 0.9, step / (count * 2));
    // From eyelets in the hem it goes around pins on the frame.
    const stops = Array.from({ length: count * 2 + 1 }, (_, i) => {
      const s = shareAt(i);
      if (i % 2 === 0)
        return hullPoint(form, eyeletAt, s, side, 0.07).addScaledVector(
          form.baseNormal(eyeletAt, s, side),
          -0.008,
        );
      const normal = form.baseNormal(1, s, side).negate();
      const pin = form.basePoint(frameAt, s, side).addScaledVector(normal, 0.095);
      parts.add('shadowless', cap(pin, normal, 0.018, 0.03, 5), PALETTE.steel);
      return pin.clone().addScaledVector(normal, 0.01);
    });
    parts.add('shadowless', cord(stops, 0.01), shade(PALETTE.rope, 0.92));
  }
}

function addEndWall(house: House): void {
  const { parts, form, footing } = house;
  const { insideMeters, y: middleY, radius } = LOFT_WINDOW;
  const t = form.fromEnd(insideMeters);
  // On a deck the wall comes all the way down to a rail. Elsewhere bags cover its foot.
  const foot = footing === 'deck' ? 0.004 : 0.02;
  const clamp = clampLine(form, t);
  const { at: rim, footShare } = rimCurve((s, side) => clamp(s, side, 0.11), foot);
  const outward = framePlane(t).multiplyScalar(-1);
  const center = new Vector3(form.shiftAlong(t, middleY), middleY, 0);
  const cloth = clothPaint(house);
  // Few lobes, each full. Cords in the seams between them carry the load from the ring around the
  // window to the ring at the canvas, as on a pressure balloon.
  const [lobes, across, rings] = [10, 4, 4];
  // One lobe stands in the middle at the top, so that both halves mirror each other.
  const crown = (1 - footShare) / 2;
  const seamAt = (lobe: number): number => crown + (lobe - 0.5) / lobes;
  const start = radius + 0.1;
  const along = (
    share: number,
    rho: number,
  ): { point: Vector3; fromHole: number; left: number } => {
    const edge = rim(share);
    const ray = edge.clone().sub(center);
    const length = ray.length();
    const point = center
      .clone()
      .addScaledVector(ray.divideScalar(length), lerp(start, length, rho));
    return { point, fromHole: rho * (length - start), left: (1 - rho) * (length - start) };
  };
  const round = (value: number): number => Math.sqrt(1 - (1 - clamp01(value)) ** 2);
  const places: { share: number; across: number; lobe: number }[] = [];
  for (let lobe = 0; lobe < lobes; lobe += 1)
    for (let i = 0; i < across; i += 1) {
      const eased = 0.5 - 0.5 * Math.cos((i / across) * Math.PI);
      const share = lerp(i / across, eased, 0.75);
      places.push({ share: seamAt(lobe + share), across: share, lobe });
    }
  const wallPoint = (place: (typeof places)[number], rho: number, lift = 0): Vector3 => {
    const { point, fromHole, left } = along(place.share, rho);
    const width = along(seamAt(place.lobe), rho).point.distanceTo(
      along(seamAt(place.lobe + 1), rho).point,
    );
    const held = round(fromHole / 0.3) * round(left / 0.34);
    const full = Math.sqrt(Math.max(0, 4 * place.across * (1 - place.across)));
    const height = 0.03 + held * (0.05 + Math.min(0.2, 0.3 * width) * full);
    return point.addScaledVector(outward, height + lift);
  };
  const rows = Array.from({ length: rings + 1 }, (_, ring) => {
    const rho = lerp(ring / rings, 0.5 - 0.5 * Math.cos((ring / rings) * Math.PI), 0.7);
    return places.map((place) => wallPoint(place, rho));
  });
  parts.add(
    'canvas',
    gridSurface(rows, { closed: true, flip: true }),
    (position, _normal, index) => {
      const share = places[index % places.length]!.across;
      const ring = Math.floor(index / places.length);
      // Dust and years gather in the seams and under the clamp.
      return cloth(position, share === 0 || ring === rings ? 1.1 : 0.1, 0.97);
    },
  );
  // One bent bar, bolted through, clamps the wall and the canvas together.
  const bar = Array.from({ length: 24 }, (_, i) => rim(i / 24).addScaledVector(outward, 0.035));
  parts.add('hard', sweepInPlane(bar, outward, SQUARE(0.085, 0.075), true), PALETTE.shellDark);
  for (let i = 0; i < lobes * 2; i += 1) {
    const bolt = rim(seamAt(0) + (i + 0.5) / (lobes * 2)).addScaledVector(outward, 0.071);
    if (bolt.y > 0.75) parts.add('fittings', button(bolt, outward, 0.019, 0.012, 6), PALETTE.steel);
  }
  // The same window as in the walls, only round, and leaning with the frame.
  const up = new Vector3(-leanOf(t), 1, 0).normalize();
  clampedWindow(parts, {
    at: { position: center.clone().addScaledVector(outward, 0.05), facing: outward, up },
    groups: { lining: 'room' },
    width: radius * 2,
    height: radius * 2,
    radius,
    depth: LOFT_REVEAL_METERS,
    innerReach: 0.1,
    boltPitch: 0.4,
    detail: 0.35,
    isPlain: true,
    liningPaint: blend(PALETTE.wood, PALETTE.linen, 0.45),
  });
  if (footing !== 'deck') return;
  const [near, far] = [form.basePoint(t, 0, 1), form.basePoint(t, 0, -1)];
  const path = [near, near.clone().lerp(far, 0.33), near.clone().lerp(far, 0.67), far].map((p) =>
    p.setY(0.062),
  );
  clampRing(parts, path, {
    toHard: new Vector3(0, -1, 0),
    inside: new Vector3(0, 0.062, 0),
    stitched: false,
    boltSpacingMeters: 0.36,
    clothColor: (position) => cloth(position, 0),
  });
  contactShade(parts, boxLoop(near.clone().lerp(far, 0.5).setY(0), 0.14, near.z - far.z - 0.1), {
    reachMeters: 0.2,
    strength: 0.6,
  });
}

/** From the loft window to the wall of the room behind it. */
export const LOFT_REVEAL_METERS = 0.34;

/** A work lamp hangs from an arm on the apex block. Under the hood it grazes the gores of the end wall. */
export const hoodLampAt = (form: HouseForm): Vector3 =>
  new Vector3(form.shiftAlong(1, 0) - 0.74, 4.2, 0);

function addHoodLamp({ parts, form }: House): void {
  const { x, y } = hoodLampAt(form);
  // The arm is bolted under the block and turns up at its end, so that the cord cannot slip off.
  const armY = 4.8;
  const post = form.shiftAlong(form.fromEnd(-FRAME_BEYOND_METERS), armY);
  parts.add(
    'hard',
    softBox([0.13, 0.34, 0.16], [post + 0.02, armY + 0.12, 0], 0.02),
    PALETTE.fitting,
  );
  parts.add(
    'fittings',
    rope(
      [
        [post, 0],
        [x - 0.06, 0],
        [x - 0.02, -0.008],
        [x + 0.02, -0.004],
        [x + 0.045, 0.02],
        [x + 0.05, 0.055],
      ].map(([px, dy]) => new Vector3(px, armY + dy!, 0)),
      0.013,
      5,
    ),
    PALETTE.steel,
  );
  const loop = Array.from({ length: 6 }, (_, i) => {
    const angle = (i / 6) * Math.PI * 2;
    return new Vector3(x, armY - 0.02 + Math.cos(angle) * 0.03, Math.sin(angle) * 0.02);
  });
  parts.add('canvas', rope(loop, 0.005, 3, true), PALETTE.webbing);
  parts.add(
    'canvas',
    rope([new Vector3(x, armY - 0.05, 0), new Vector3(x, y + 0.2, 0)], 0.007, 6),
    PALETTE.webbing,
  );
  parts.add(
    'fittings',
    turned(
      [
        [0.02, 0.22],
        [0.03, 0.14],
        [0.11, 0.05],
        [0.115, 0.03],
      ].reverse() as [number, number][],
      [x, y, 0],
      12,
    ),
    PALETTE.fitting,
  );
  parts.add(
    'glow',
    turned(
      [
        [0.05, -0.02],
        [0.075, 0.0],
        [0.075, 0.032],
      ],
      [x, y, 0],
      8,
    ),
    PALETTE.linen,
  );
}

/** `originX` is where the object's origin lies along the house, for what must stay on a deck. */
export function addFrame(house: House, originX: number): void {
  stage('spine', () => addSpine(house));
  stage('mast', () => addEndFrame(house));
  stage('stays', () => addStays(house, originX));
  stage('end wall', () => addEndWall(house));
  stage('lacing', () => addHoodLacing(house));
  stage('hood lamp', () => addHoodLamp(house));
}

/** How far the clamp stands out from the smooth shape: as far as the canvas has swelled there. */
const CLAMP_LIFT_METERS = 0.08;

/** The bulkhead ring that clamps the canvas to the crate, from the ground over the ridge. */
export function addCrateClamp(house: House): void {
  const { parts, form, footing } = house;
  const steps = 10;
  const x = 3.142;
  const t = form.fromCrate(0.06);
  const half = (side: Side): Vector3[] => {
    const points = Array.from({ length: steps + 1 }, (_, i) => {
      const s = i / steps;
      return form
        .basePoint(t, s, side)
        .addScaledVector(form.baseNormal(t, s, side), CLAMP_LIFT_METERS)
        .setX(x);
    });
    const foot = footing === 'deck' ? 0.002 : -0.08;
    return [points[0]!.clone().setY(foot), ...points.filter(({ y }) => y > 0)];
  };
  parts.add(
    'hard',
    sweepInPlane([...half(1), ...half(-1).reverse()], new Vector3(1, 0, 0), SQUARE(0.1, 0.12)),
    PALETTE.shellDark,
  );
  // It ends in the ground. At the back the bank covers it.
  const foot = form.basePoint(t, 0, 1);
  soilLip(parts, footing, boxLoop(foot.setX(x + 0.01), 0.14, 0.2), {
    heightMeters: 0.04,
    reachMeters: 0.2,
    overlapMeters: 0.02,
    detail: 0.4,
    seed: 2,
  });
}
