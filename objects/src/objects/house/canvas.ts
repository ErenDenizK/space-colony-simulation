import { Color, type Mesh, Vector3 } from 'three';
import type { SurfaceKit } from '../../kit/surfaces';
import {
  COVER,
  distanceTo,
  EAVE,
  EAVE_METERS,
  FORK,
  FORK_FOOT_METERS,
  FORK_HALF_METERS,
  HALF_WIDTH_METERS,
  HEAD_LINE_METERS,
  type HouseForm,
  type Side,
  snapToEdge,
} from './form';
import {
  button,
  clamp01,
  gridSurface,
  lerp,
  type PartBin,
  rope,
  roundedRectangle,
  smoothstep,
  softBox,
} from '../../kit/shapes';
import {
  ballastBag,
  circleLoop,
  clampRing,
  contactShade,
  deltaRing,
  groundAnchor,
  lacing,
  quilt,
  soilLip,
  type Spot,
  stitches,
  strap,
  type StrapRing,
} from '../../kit/soft-parts';
import { HOOP_METERS, LASHING_METERS } from './crate';
import { createLitCloth } from './glow';
import { addSnowBlocks, FROST, snowShare } from './snow';
import { blend, PALETTE, shade } from '../../kit/palette';
import type { House } from './traits';

/** The canvas ends in a rope that the end frame grips, like the edge of a sail in its track. */
export const END_EDGE = 0.998;
/** The outer face of the crate's far end. */
const CRATE_FACE_METERS = 5.78;
/** The canvas is cut here, behind the clamp ring. */
const CUT_EDGE_METERS = 0.08;

/** Half a strap and a little more. Up to here the cloth lies flat, pressed by the strap. */
const PINCH_METERS = 0.047;

/**
 * The cloth of this house at one place. It carries what the ground throws up: a dense band at the
 * foot that thins out in tongues, and dust that the wind has left under the straps.
 */
export function clothPaint(
  house: House,
): (position: Vector3, crease: number, tone?: number, normal?: Vector3) => Color {
  const { footing, traits } = house;
  // Sunlight yellows it over the years.
  const cloth = blend(PALETTE.canvas, PALETTE.ballast, 0.24 * traits.wear);
  // Nothing splashes on a deck. There the foot only grays where people walk past.
  const stain =
    footing === 'ice' ? FROST : footing === 'deck' ? PALETTE.ballast : PALETTE.canvasSoil;
  const reach = lerp(0.35, 1.15, traits.dust) * (footing === 'deck' ? 0.6 : 1);
  const strength = lerp(0.2, 0.95, traits.dust) * (footing === 'deck' ? 0.4 : 1);
  return (position, crease, tone = 1, normal) => {
    const { x, y, z } = position;
    const along = x + z * 0.7 + traits.seed;
    const tongues =
      0.5 * Math.sin(along * 3.1) + 0.3 * Math.sin(along * 7.3 + 1) + 0.2 * Math.sin(along * 15.7);
    const top = 0.42 + reach * (1 + 0.3 * tongues);
    const splash = strength * (1 - smoothstep(0.36, top, y)) ** 1.5;
    const caught = crease * 0.22 * traits.dust;
    const color = blend(shade(cloth, tone * (1 - crease * 0.17)), stain, clamp01(splash + caught));
    return footing === 'ice' && normal ? blend(color, FROST, snowShare(position, normal)) : color;
  };
}

/** Columns crowd toward the straps, and one runs along each edge of a strap, so nothing cuts it. */
function columnsAlong(form: HouseForm, perMeter: number): number[] {
  const columns: number[] = [];
  form.straps.slice(0, -1).forEach((from, bay) => {
    const to = form.straps[bay + 1]!;
    const count = Math.max(8, Math.round((to - from) * form.lengthMeters * perMeter));
    const pinch = PINCH_METERS / form.lengthMeters;
    columns.push(from);
    for (let step = 0; step <= count; step += 1) {
      const u = step / count;
      const crowded = u - (Math.sin(u * Math.PI * 2) / (Math.PI * 2)) * 0.74;
      columns.push(lerp(from + pinch, to - pinch, crowded));
    }
  });
  columns.push(1);
  return columns;
}

const ROWS_PER_METER = { front: 9.5, back: 6 } as const;

/** The rows of the cloth at one place along the house. Straps use the same ones, so they fit it. */
function rowShares(form: HouseForm, side: Side, t: number): { shares: number[]; wallRows: number } {
  const perMeter = side === 1 ? ROWS_PER_METER.front : ROWS_PER_METER.back;
  const wallRows = Math.round(2.05 * perMeter);
  const roofRows = Math.round(1.45 * perMeter);
  const shares: number[] = [];
  const foot = Math.min(0.035, form.lowSeam);
  for (let row = 0; row <= wallRows; row += 1) {
    const u = row / wallRows;
    const crowded = u - (Math.sin(u * Math.PI * 2) / (Math.PI * 2)) * 0.4;
    shares.push(lerp(foot, EAVE, crowded));
  }
  for (let row = 1; row <= roofRows; row += 1)
    shares.push(lerp(EAVE, 1 - form.ridgeScallop(t), (row / roofRows) ** 1.15));
  return { shares, wallRows };
}

function addFlank(house: House, side: Side): void {
  const { parts, form } = house;
  const perMeter = side === 1 ? ROWS_PER_METER.front : ROWS_PER_METER.back;
  const columns = columnsAlong(form, perMeter);
  const sharesAt = columns.map((column) => rowShares(form, side, column).shares);
  const openings = form.openings.filter((opening) => opening.side === side);
  const rows: Vector3[][] = [];
  const places: [number, number][] = [];
  for (let row = 0; row < sharesAt[0]!.length; row += 1) {
    const points = columns.map((column, index) => {
      const s = sharesAt[index]![row]!;
      const placed = Math.min(column, END_EDGE);
      places.push([placed, s]);
      const point = form.skinPoint(placed, s, side);
      if (s < EAVE)
        for (const opening of openings) snapToEdge(opening, point, CUT_EDGE_METERS, 0.9 / perMeter);
      return point;
    });
    rows.push(points);
  }
  const isCut = (row: number, column: number): boolean =>
    openings.some((opening) =>
      [row, row + 1].some((r) =>
        [column, column + 1].some((c) => {
          const point = rows[r]![c]!;
          return point.y < 2.45 && distanceTo(opening, point.x, point.y) < CUT_EDGE_METERS - 0.004;
        }),
      ),
    );
  const cloth = clothPaint(house);
  // Under this wide sky the deep turn beside a strap gets less light than the crown of a bay. That
  // is what shows the swelling where the sun does not reach.
  const depth = side === 1 ? 0.5 : 0.95;
  const paint = (position: Vector3, normal: Vector3, index: number): Color => {
    const [t, s] = places[index]!;
    const strap = Math.min(...form.straps.map((at) => Math.abs(t - at) * form.lengthMeters));
    const hidden =
      side === 1 && s < FORK && strap === Math.abs(t - (form.windowStrap ?? 9)) * form.lengthMeters;
    const nearest = Math.min(hidden ? 9 : strap, Math.abs(s - EAVE) * 5 + 0.05);
    const crease = Math.exp(-nearest / 0.05) + depth * Math.exp(-nearest / 0.16);
    const bay = form.straps.findIndex((at) => t < at);
    // Each panel was cut from another length of cloth.
    const tone = 1 + 0.035 * Math.sin(bay * 2.3 + side + (s > EAVE ? 1.7 : 0));
    return cloth(position, crease, tone, normal);
  };
  // Along the low end, the sun grazes the rear roof. It takes that light, but no shadow of the
  // ridge, which would break into streaks there. The rear wall below it lies in full shadow.
  const { wallRows } = rowShares(form, side, 0);
  // Both parts take their normals from the whole flank, so that no edge shows along the seam.
  const whole = gridSurface(rows, { flip: side === 1 }).getAttribute('normal');
  for (const isRoof of [false, true]) {
    const part = gridSurface(rows, {
      keep: (row, column) => row >= wallRows === isRoof && !isCut(row, column),
      flip: side === 1,
    });
    part.setAttribute('normal', whole.clone());
    parts.add(isRoof && side === -1 ? 'rearRoof' : 'canvas', part, paint);
  }
}

/** A strap lies over the hems, on top of the cloth. */
const STRAP_LIFT_METERS = 0.012;
const STRAP_THICKNESS_METERS = 0.013;

/**
 * How far a strap is held off the canvas by the filled cover. From the lower edge of the cover it
 * runs down free until it meets the wall.
 */
function coverLift(form: HouseForm, at: number, s: number): number {
  if (at < form.coverStrap - 1e-6) return 0;
  const lower = smoothstep(COVER.from - 0.05, COVER.from + 0.012, s);
  const upper = 1 - smoothstep(COVER.to - 0.004, COVER.to + 0.03, s);
  return COVER.pressedMeters * Math.min(lower, upper);
}

/** Straps lie on the skin and carry its load from the spine to the ground. */
function addStraps(house: House): void {
  const { parts, form, footing, ground } = house;
  for (const side of [1, -1] as const) {
    for (const at of form.straps.slice(1, -1)) {
      const isForked = side === 1 && at === form.windowStrap;
      // Where a bank leans on the wall, the strap leaves the cloth above it and runs over the sand.
      const footX = form.strapFootX(at, side);
      const bank = side === -1 ? ground.heightAt(footX, side * (HALF_WIDTH_METERS + 0.35)) : 0;
      const isBanked = bank > 0.45;
      const lowest = isForked
        ? FORK + 0.024
        : isBanked
          ? Math.max(0.17, form.shareAt(at, bank + 0.26))
          : 0.17;
      const top = form.spinePoint(at);
      const shares = rowShares(form, side, at).shares.filter(
        (s) => s > lowest + 0.004 && s < 0.985,
      );
      if (at >= form.coverStrap)
        shares.push(COVER.from - 0.004, COVER.from + 0.012, COVER.to - 0.004, COVER.to + 0.03);
      shares.sort((a, b) => a - b);
      const path: Spot[] = [
        {
          point: top.clone().add(new Vector3(0, 0.05, side * 0.075)),
          normal: new Vector3(0, 0.2, side).normalize(),
        },
        ...withoutStraights(
          [lowest, ...shares, 0.992].reverse().map((s) => {
            const normal = form.baseNormal(at, s, side);
            const lift = STRAP_LIFT_METERS + coverLift(form, at, s);
            return { point: form.skinPoint(at, s, side).addScaledVector(normal, lift), normal };
          }),
          side === 1 ? 0.0025 : 0.005,
        ),
      ];
      const shared = {
        thicknessMeters: STRAP_THICKNESS_METERS,
        // Felt fills the space down to the cloth, so that no light runs along under the strap.
        padMeters: 0.03,
        stitched: false,
      };
      // Thread shows from an arm's length, so it ends where no eye comes close.
      if (side === 1 && !isForked)
        addStrapThread(
          parts,
          path.filter(({ point }) => point.y < 2.5),
        );
      if (isForked) strap(parts, path, { ...shared, ring: addFork(house), foldBackMeters: 0.13 });
      else if (side === 1)
        strap(parts, path, {
          ...shared,
          ring: groundAnchor(parts, footing, {
            ...anchorOf(form, at, side),
            groundAt: ground.heightAt,
          }),
          foldBackMeters: 0.1,
          buckle: 'ratchet',
          buckleMeters: 0.4,
        });
      else {
        // The ratchets are at the front, where one stands on firm ground.
        const anchor = anchorOf(form, at, side);
        // On sand its plate lies buried, level under the slope, and only the head shows.
        const sunk = footing === 'soil' ? 0.07 : 0;
        const ring = groundAnchor(parts, footing, {
          ...anchor,
          plateRadius: 0.1,
          // On sand the plate and its own lip lie out of sight.
          detail: footing === 'soil' ? 0.12 : 0.25,
          groundAt: (x, z) => ground.heightAt(x, z) - sunk,
        });
        if (sunk > 0)
          soilLip(parts, footing, circleLoop(anchor.at, 0.05), {
            heightMeters: 0.022,
            reachMeters: 0.24,
            overlapMeters: 0.03,
            innerMeters: 0.012,
            detail: 0.3,
            seed: at * 9,
            groundAt: ground.heightAt,
          });
        strap(parts, path, {
          ...shared,
          ring,
          foldBackMeters: 0.07,
          ...(isBanked && { bendMeters: 0.08 }),
        });
      }
      // The loop over the spine.
      parts.add(
        'canvas',
        softBox([0.078, 0.235, 0.19], [top.x, top.y - 0.015, 0], 0.03, [0, 0, 0]),
        shade(PALETTE.webbing, 0.94),
      );
    }
  }
}

/** Leaves out points that the straight line past them misses by less than anyone can see. */
function withoutStraights(path: readonly Spot[], toleranceMeters = 0.0025): Spot[] {
  const [first, last] = [path[0]!, path[path.length - 1]!];
  const line = last.point.clone().sub(first.point);
  let [farthest, distance] = [0, toleranceMeters];
  path.forEach(({ point }, i) => {
    const from = point.clone().sub(first.point);
    const off = from.addScaledVector(line, -from.dot(line) / line.lengthSq()).length();
    if (off > distance) [farthest, distance] = [i, off];
  });
  if (farthest === 0) return [first, last];
  return [
    ...withoutStraights(path.slice(0, farthest + 1), toleranceMeters).slice(0, -1),
    ...withoutStraights(path.slice(farthest), toleranceMeters),
  ];
}

function addStrapThread(parts: PartBin, path: readonly Spot[]): void {
  for (const sideways of [-0.025, 0.025])
    stitches(parts, path, {
      sideways,
      above: STRAP_THICKNESS_METERS + 0.0005,
      lengthMeters: 0.026,
      spacingMeters: 0.05,
    });
}

/** Where a strap meets the ground, and how it pulls there. */
function anchorOf(
  form: HouseForm,
  t: number,
  side: Side,
): { at: Vector3; pull: Vector3; detail: number } {
  return {
    at: new Vector3(form.strapFootX(t, side), 0, side * (HALF_WIDTH_METERS + 0.8)),
    pull: new Vector3(0, 0.75, -0.66 * side),
    detail: side === 1 ? 0.32 : 0.25,
  };
}

/** A plate on the row of bolts, which grips the end of a strap. It takes the place of a bolt. */
function addFrameClip(parts: PartBin, x: number, y: number, z: number, boltAt: number): void {
  const width = boltAt * 2 + 0.05;
  parts.add('fittings', softBox([width, 0.05, 0.016], [x, y, z + 0.02], 0.0078), PALETTE.steel);
  for (const side of [-1, 1])
    parts.add(
      'fittings',
      button(new Vector3(x + side * boltAt, y, z + 0.027), new Vector3(0, 0, 1), 0.0135, 0.011, 6),
      PALETTE.fitting,
    );
}

/** Height of the flange of a clamped window above the plane of the wall. */
const FLANGE_METERS = 0.014;
/** From the clear opening to the outer edge of its bolted flange. */
const FLANGE_REACH_METERS = 0.165;

/** The height of a taut line over uneven ground: the hull that a rubber band would take. */
function tautOver(profile: readonly (readonly [number, number])[]): (at: number) => number {
  const hull: (readonly [number, number])[] = [];
  for (const next of profile) {
    while (hull.length > 1) {
      const [a, b] = [hull[hull.length - 2]!, hull[hull.length - 1]!];
      if ((b[1] - a[1]) * (next[0] - a[0]) > (next[1] - a[1]) * (b[0] - a[0])) break;
      hull.pop();
    }
    hull.push(next);
  }
  return (at) => {
    let i = 1;
    while (i < hull.length - 1 && at > hull[i]![0]) i += 1;
    const [a, b] = [hull[i - 1]!, hull[i]!];
    return lerp(a[1], b[1], (at - a[0]) / (b[0] - a[0]));
  };
}

/**
 * No strap may run into glass. Above the window it ends in a ring, and two equal legs spread from
 * there to the frame. The frame carries the pull past the opening, and one strap, plumb below the
 * ring, leads it to the ground. Returns the bar in the ring for the strap from the ridge.
 */
function addFork(house: House): StrapRing {
  const { parts, form, footing, ground } = house;
  const window = form.window!;
  const at = form.windowStrap!;
  const middle = window.center.x;
  const flangeZ = window.center.z + FLANGE_METERS;
  const [radius, wireRadius] = [0.06, 0.01];
  const onSkin = form.skinPoint(at, FORK, 1, false);
  const center = onSkin.clone().setX(middle);
  center.addScaledVector(form.baseNormal(at, FORK, 1).setX(0).normalize(), 0.05);

  // Each leg is straight as seen from the front, and bends only where it passes over the eave.
  const rise = center.y - FORK_FOOT_METERS;
  const legLength = Math.hypot(FORK_HALF_METERS, rise);
  const flangeTop = window.center.y + window.height / 2 + FLANGE_REACH_METERS;
  const edge = (flangeTop + 0.004 - FORK_FOOT_METERS) / rise;
  const last = 1 - (radius + 0.1) / legLength;
  const profile: [number, number][] = [
    [-0.05, flangeZ],
    [edge, flangeZ],
  ];
  for (let i = 1; i < 30; i += 1) {
    const u = lerp(edge, 1, i / 30);
    const heights = [-1, 1].map(
      (hand) =>
        form.skinAt(
          middle + hand * FORK_HALF_METERS * (1 - u),
          lerp(FORK_FOOT_METERS, center.y, u),
          1,
        ).z,
    );
    // Both legs take the higher of the two sides, so that they stay mirror images.
    profile.push([u, Math.max(...heights) + 0.012]);
  }
  profile.push([1, center.z]);
  const taut = tautOver(profile);
  const stops = [
    -0.045,
    0,
    edge * 0.9,
    ...Array.from({ length: 16 }, (_, i) => lerp(edge + 0.03, last, i / 15)),
  ];
  // Webbing is stiff enough to round off the corners of the hull.
  const depthAt = (u: number): number =>
    u < edge ? flangeZ : (taut(u - 0.05) + 2 * taut(u) + taut(Math.min(1, u + 0.05))) / 4;
  const legs = [-1, 1].map((hand): Spot[] => {
    const run = new Vector3(-hand * FORK_HALF_METERS, rise, 0).normalize();
    const flat = new Vector3(run.y, -run.x, 0);
    const pointAt = (u: number): Vector3 =>
      new Vector3(
        middle + hand * FORK_HALF_METERS * (1 - u),
        lerp(FORK_FOOT_METERS, center.y, u),
        depthAt(u),
      );
    return stops.map((u) => {
      const slope = pointAt(u + 0.01).sub(pointAt(u - 0.01));
      const normal = flat.clone().cross(slope).normalize();
      return { point: pointAt(u), normal: normal.z < 0 ? normal.negate() : normal };
    });
  });
  // The ring lies in the plane of the two legs.
  const pulls = legs.map((leg) => leg[leg.length - 1]!.point.clone().sub(center).normalize());
  const facing = pulls[1]!.clone().cross(pulls[0]!).normalize();
  if (facing.z < 0) facing.negate();
  const up = new Vector3(1, 0, 0).cross(facing).normalize();
  if (up.y < 0) up.negate();
  const along = up.clone().cross(facing).normalize();
  const ring = Array.from({ length: 30 }, (_, i) => {
    const angle = (i / 30) * Math.PI * 2;
    return center
      .clone()
      .addScaledVector(along, Math.cos(angle) * radius)
      .addScaledVector(up, Math.sin(angle) * radius);
  });
  parts.add('fittings', rope(ring, wireRadius, 8, true), PALETTE.steel);
  const barAt = (direction: Vector3): StrapRing => ({
    center: center.clone().addScaledVector(direction, radius),
    across: facing.clone().cross(direction).normalize(),
    wireRadius,
  });
  legs.forEach((leg, i) => {
    strap(parts, leg, {
      widthMeters: 0.056,
      thicknessMeters: STRAP_THICKNESS_METERS,
      ring: barAt(pulls[i]!),
      foldBackMeters: 0.13,
      bendMeters: 0.02,
    });
    addFrameClip(parts, middle + (i * 2 - 1) * FORK_HALF_METERS, FORK_FOOT_METERS, flangeZ, 0.06);
  });

  // Below the window it goes on in the same axis, from a plate that spans the middle two bolts.
  const footY = window.center.y * 2 - FORK_FOOT_METERS;
  const flatOut = new Vector3(0, 0, 1);
  const path: Spot[] = [
    { point: new Vector3(middle, footY + 0.018, flangeZ), normal: flatOut },
    { point: new Vector3(middle, footY - 0.046, flangeZ), normal: flatOut },
    // Between two bags it follows the wall down. On a deck it runs straight to its ring.
    ...(footing === 'deck' ? [0.87, 0.82] : [0.87, 0.81, 0.75, 0.69]).map((y) => ({
      point: form.skinAt(middle, y, 1).add(new Vector3(0, 0, 0.02)),
      normal: flatOut,
    })),
  ];
  strap(parts, path, {
    thicknessMeters: STRAP_THICKNESS_METERS,
    ring: groundAnchor(parts, footing, { ...anchorOf(form, at, 1), groundAt: ground.heightAt }),
    ...(footing === 'deck' && { bendMeters: 0.12 }),
    buckle: 'ratchet',
    buckleMeters: 0.4,
  });
  addFrameClip(parts, middle, footY, flangeZ, 0.11);
  return barAt(up);
}

/** A sewn-on piece of canvas with a turned hem. */
function addPatch(
  house: House,
  range: { t: [number, number]; s: [number, number] },
  color: Color,
): void {
  const { parts, form } = house;
  const count = 6;
  const at = (u: number, v: number, lift: number): Vector3 => {
    const t = lerp(range.t[0], range.t[1], u);
    const s = lerp(range.s[0], range.s[1], v);
    return form.skinPoint(t, s, 1).addScaledVector(form.baseNormal(t, s, 1), lift);
  };
  const steps = [
    0,
    0.001,
    ...Array.from({ length: count - 1 }, (_, i) => (i + 1) / count),
    0.999,
    1,
  ];
  const rows = steps.map((v) =>
    steps.map((u) => {
      const edge = Math.min(u, v, 1 - u, 1 - v);
      return at(u, v, edge <= 0 ? -0.004 : edge < 0.06 ? 0.011 : 0.007);
    }),
  );
  parts.add('canvas', gridSurface(rows, { flip: true }), color);
  const inset = 0.08;
  const corners: [number, number][] = [
    [inset, inset],
    [1 - inset, inset],
    [1 - inset, 1 - inset],
    [inset, 1 - inset],
    [inset, inset],
  ];
  const path: Spot[] = [];
  const normal = form.baseNormal(range.t[0], range.s[0], 1);
  corners.slice(0, -1).forEach(([u, v], index) => {
    const [nextU, nextV] = corners[index + 1]!;
    for (let i = 0; i < 10; i += 1)
      path.push({
        point: at(lerp(u, nextU, i / 10), lerp(v, nextV, i / 10), 0.0105),
        normal,
      });
  });
  stitches(parts, [...path, path[0]!]);
}

/** A house that has stood for a while has one repair, and an old one a second, on another bay. */
function addRepairs(house: House): void {
  const { form, traits } = house;
  if (traits.wear < 0.12) return;
  const isFree = (bay: number): boolean => {
    const [from, to] = [form.straps[bay]!, form.straps[bay + 1]!];
    const middle = form.shiftAlong((from + to) / 2, 1.5);
    return [form.window, form.smallWindow].every(
      (opening) => !opening || Math.abs(opening.center.x - middle) > opening.width / 2 + 0.25,
    );
  };
  const bays = form.straps.slice(0, -2).flatMap((_, i) => (isFree(i + 1) ? [i + 1] : []));
  if (bays.length === 0) return;
  const first = Math.floor(traits.repairAt * bays.length);
  const scatter = (traits.repairAt * bays.length) % 1;
  const patch = (bay: number, size: [number, number], along: number, s: number): void => {
    const [from, to] = [form.straps[bay]!, form.straps[bay + 1]!];
    const width = size[0] / form.lengthMeters;
    const start = lerp(from + 0.16 * (to - from), to - 0.16 * (to - from) - width, along);
    const tone = shade(traits.repairCloth, 0.9 + 0.08 * scatter);
    addPatch(house, { t: [start, start + width], s: [s, s + size[1] / 5] }, tone);
  };
  patch(bays[first]!, [0.38, 0.31], 0.2 + 0.6 * scatter, 0.18 + 0.25 * traits.repairUp);
  if (traits.wear > 0.7 && bays.length > 1)
    patch(bays[(first + 1) % bays.length]!, [0.2, 0.52], 0.75 - 0.5 * scatter, 0.32);
}

/** Hems: a rope is sewn into every free edge, so the cloth has a visible, finished thickness. */
function addHems(house: House): void {
  const { parts, form } = house;
  for (const side of [1, -1] as const) {
    const eave = Array.from({ length: 49 }, (_, step) =>
      form.skinPoint(lerp(0.012, END_EDGE, step / 48), EAVE, side),
    );
    parts.add('canvas', rope(eave, 0.014, 4), PALETTE.rope);
    const upper: Vector3[] = [];
    for (let step = 0; step <= 72; step += 1) {
      const t = (step / 72) * END_EDGE;
      upper.push(form.skinPoint(t, 1 - form.ridgeScallop(t), side));
    }
    parts.add('canvas', rope(upper, 0.021, 6), PALETTE.rope);

    const end = Array.from({ length: 45 }, (_, step) =>
      form.skinPoint(END_EDGE, lerp(form.lowSeam * 0.5, 1, step / 44), side),
    );
    parts.add('canvas', rope(end, 0.03, 6), PALETTE.rope);

    // Lacing between the ridge edge and the spine. By night it stands dark in front of the light.
    form.straps.slice(0, -1).forEach((from, bay) => {
      const to = Math.min(form.straps[bay + 1]!, END_EDGE);
      const tOf = (stop: number): number => lerp(from, to, (stop + 1) / 6);
      const pins = [0, 2, 4].map((stop): Spot => {
        const point = form.spinePoint(tOf(stop));
        point.z = side * 0.055;
        point.y -= 0.03;
        return { point, normal: new Vector3(0, 0, side) };
      });
      const eyelets = [1, 3].map((stop): Spot => {
        const t = tOf(stop);
        const s = 1 - form.ridgeScallop(t) - 0.009;
        const normal = form.baseNormal(t, s, side);
        return {
          point: form.skinPoint(t, s, side).addScaledVector(normal, 0.004),
          normal,
        };
      });
      lacing(parts, pins, eyelets, {
        cordRadius: 0.013,
        detail: 0.3,
        fromHoles: 'pin',
        // Too thin for a shadow map: their shadows would only leave scratches.
        group: 'shadowless',
        // The cord lies on the cushion before it reaches the spine.
        drape: (_a, _b, share, leg) => {
          const fromEdge = leg % 2 === 0 ? 1 - share : share;
          if (fromEdge > 0.5) return null;
          return cushionPoint(form, tOf(leg + share), fromEdge * 1.8, side, 0.014);
        },
      });
    });
  }
}

/** One row of bags on each side. At the back the wind has half buried it. */
function addBallast(house: House): void {
  const { parts, form, footing, traits, ground } = house;
  if (footing === 'deck') return;
  if (footing === 'ice') return addSnowBlocks(house);
  const vary = (index: number): number => {
    const value = Math.sin((traits.seed + index) * 91.7) * 431.3;
    return value - Math.floor(value);
  };
  const { straps } = form;
  for (const side of [1, -1] as const) {
    const z = side * (HALF_WIDTH_METERS + 0.24);
    // Toward the tall end the bank at the back has swallowed them.
    straps.slice(0, -1).forEach((from, index) => {
      const start = Math.min(form.strapFootX(from, side, 0.2) - 0.055, 3.074);
      const end = form.strapFootX(Math.min(straps[index + 1]!, END_EDGE), side, 0.2) + 0.055;
      const level = ground.heightAt((start + end) / 2, z + side * 0.2);
      if (level > 0.26) return;
      const kind = side === 1 ? traits.ballast[index]! : 'one';
      const isSplit = kind === 'split';
      const middle = lerp(start, end, 0.42 + 0.16 * vary(index + 50));
      const pieces = isSplit
        ? [
            [start, middle + 0.02],
            [middle - 0.02, end],
          ]
        : [[start, end]];
      pieces.forEach(([near, far], piece) =>
        ballastBag(parts, footing, {
          from: new Vector3(near, 0, z),
          to: new Vector3(far, 0, z),
          outward: new Vector3(0, 0, side),
          groundAt: ground.heightAt,
          heightMeters: 0.56 - (isSplit ? 0.1 * vary(index + piece + 60) : 0),
          detail: side === 1 ? 0.46 : 0.26,
          tone: 0.95 + vary(index + side + piece * 5) * 0.08,
          seed: vary(index * 2 + side + 20 + piece * 7) * 9,
        }),
      );
      // Where a bay pulled loose once, somebody put a second bag on top.
      if (kind !== 'stack') return;
      const half = 0.36 + 0.05 * vary(index + 70);
      const on = lerp(start - half - 0.1, end + half + 0.1, vary(index + 80));
      ballastBag(parts, footing, {
        from: new Vector3(on + half, 0.47, z + 0.09),
        to: new Vector3(on - half, 0.47, z + 0.09),
        outward: new Vector3(0, 0, side),
        depthMeters: 0.4,
        heightMeters: 0.32,
        collar: false,
        groundAt: ground.heightAt,
        detail: 0.36,
        tone: 0.9 + vary(index + 90) * 0.1,
        seed: vary(index + 95) * 9,
      });
    });
  }
  // Around the corner the row goes on under the end frame, until the dune takes over.
  const x = form.shiftAlong(1, 0) + 0.06;
  for (const [near, far] of [
    [1.83, 0.42],
    [0.4, -1.0],
  ] as const)
    ballastBag(parts, footing, {
      from: new Vector3(x, 0, near),
      to: new Vector3(x, 0, far),
      outward: new Vector3(-1, 0, 0),
      depthMeters: 0.5,
      detail: 0.32,
      groundAt: ground.heightAt,
      tone: 0.95 + vary(near) * 0.08,
      seed: vary(far + 7) * 9,
    });
}

/**
 * Nothing holds a hem down on a deck by weight. There the skin ends in a cord under a bolted rail,
 * the same joint as at the crate.
 */
function addDeckRail(house: House): void {
  const { parts, form } = house;
  const railY = 0.062;
  const cloth = clothPaint(house);
  for (const side of [1, -1] as const) {
    const path = Array.from({ length: 27 }, (_, i) => {
      const t = lerp(0.004, form.fromEnd(0.02), i / 26);
      const point = form.basePoint(t, form.shareAt(t, railY), side);
      return point.setY(railY);
    });
    clampRing(parts, path, {
      toHard: new Vector3(0, -1, 0),
      inside: new Vector3(form.shiftAlong(0.5, 0), railY, 0),
      // The skin swells over the hem here.
      stitched: false,
      boltSpacingMeters: 0.36,
      clothColor: (position) => cloth(position, 0),
    });
    const line = path.map((point) => point.clone().setY(0));
    contactShade(
      parts,
      [
        ...line.map((point) => point.clone().add(new Vector3(0, 0, side * 0.05))),
        ...line.map((point) => point.clone().add(new Vector3(0, 0, -side * 0.1))).reverse(),
      ],
      { reachMeters: 0.22, strength: 0.6 },
    );
  }
}

/** Position within a bay between two straps, from 0 to 1. */
function bayShare(form: HouseForm, t: number): number {
  const [from, to] = form.strapsAround(t);
  return clamp01((t - from) / (to - from));
}

const cushionFullness = (form: HouseForm, t: number): number => {
  const b = bayShare(form, t);
  return Math.max(0, 4 * b * (1 - b)) ** 0.4;
};

/**
 * A point on the ridge cushion: `share` runs from the edge of the canvas (0) to the ridge (1). The
 * cushion presses from below against that edge and swells out from under it, never through it.
 */
function cushionPoint(form: HouseForm, t: number, share: number, side: Side, above = 0): Vector3 {
  const edge = 1 - form.ridgeScallop(t) - 0.012;
  const s = lerp(edge, 1, share);
  const underEdge = form.heightOf(t, edge, side) - 0.03;
  const free = 0.13 * cushionFullness(form, t) * Math.sin((clamp01(share * 1.25) * Math.PI) / 2);
  const height = lerp(
    underEdge,
    Math.max(free, underEdge * (1 - share)),
    smoothstep(0, 0.45, share),
  );
  return form.basePoint(t, s, side).addScaledVector(form.baseNormal(t, s, side), height + above);
}

/**
 * The ridge of the pressure hull: clear cushions, one to a bay, filled with water. They close the
 * house under the lacing, let daylight in, and keep radiation out.
 */
export function createSkylight(house: House, surfaces: SurfaceKit, nightness: number): Mesh {
  const { form, traits } = house;
  const first = 0.006;
  const last = 0.997;
  const stops = form.straps.slice(0, -1).flatMap((from, bay) => {
    const to = Math.min(form.straps[bay + 1]!, last);
    return Array.from({ length: 12 }, (_, i) =>
      lerp(from, to, 0.5 - 0.5 * Math.cos((i / 12) * Math.PI)),
    );
  });
  stops[0] = first;
  stops.push(last);
  const hood = form.fromEnd(0.55);
  const rows = stops.map((t) => {
    const flank = (side: Side): Vector3[] =>
      // The film runs on under the edge of the canvas, but not where one looks into the hood.
      [t > hood ? -0.1 : -0.6, 0, 0.12, 0.26, 0.42, 0.6, 0.8, 1].map((share) =>
        cushionPoint(form, t, share, side),
      );
    const right = flank(1);
    const left = flank(-1).reverse();
    const crown = right[right.length - 1]!.clone().lerp(left[0]!, 0.5);
    crown.y += 0.012 + 0.03 * cushionFullness(form, t);
    return [...right, crown, ...left];
  });
  const bright = new Color(1, 0.56, 0.2);
  const deep = new Color(0.42, 0.13, 0.035);
  const dark = traits.isHome ? nightness : 0;
  const lampAt = form.tAt(form.livingX - 0.2, 2.1);
  const mesh = createLitCloth(surfaces, rows, {
    name: 'skylight',
    // Pale film by day. By night the lamp behind it is all one sees, so it must not add sky blue.
    color: blend(PALETTE.linen, PALETTE.ballast, nightness * 0.6),
    strength: traits.isHome ? lerp(0.03, 0.78, dark) : 0,
    texels: [32, 256],
    glowAt: (u, v) => {
      // Rows crowd toward the straps, so the place along the house comes from the row, not from v.
      const row = Math.min(v * (stops.length - 1), stops.length - 1.001);
      const t = lerp(stops[Math.floor(row)]!, stops[Math.floor(row) + 1]!, row % 1);
      const b = bayShare(form, t);
      // The room lamp hangs below one place, the reading lamp at the bed below another. Their light
      // fades along the house, toward each strap, and in the deep edges of a cushion, where there is
      // more water to cross.
      const away = (at: number, reach: number): number =>
        Math.exp(-((((t - at) * form.lengthMeters) / reach) ** 2));
      const lamp = 0.14 + 0.86 * Math.max(away(lampAt, 1.9), 0.72 * away(form.fromEnd(1.1), 0.8));
      const pressed = (4 * b * (1 - b)) ** 0.9;
      const crown = Math.exp(-(((u - 0.5) / 0.2) ** 2));
      const light = lamp * (0.12 + 0.88 * pressed) * (0.25 + 0.75 * crown);
      return deep
        .clone()
        .lerp(bright, light)
        .multiplyScalar(0.08 + 0.92 * light);
    },
  });
  mesh.castShadow = mesh.receiveShadow = true;
  return mesh;
}

/**
 * The side of a filled cover, from its piped edge down to what it lies on. It is a sewn band, like
 * the side of a mattress, and it is what shows how thick the cover is.
 */
function addCoverEdge(
  house: House,
  edge: readonly Spot[],
  middle: Vector3,
  depth: number,
  tone = 0.95,
): void {
  const { parts } = house;
  const cloth = clothPaint(house);
  const count = edge.length;
  const outward = edge.map(({ point, normal }, i) => {
    const before = edge[(i + count - 1) % count]!.point;
    const after = edge[(i + 1) % count]!.point;
    const out = after.clone().sub(before).cross(normal).normalize();
    return out.dot(point.clone().sub(middle)) < 0 ? out.negate() : out;
  });
  const rows = [
    [0, 0],
    [0.12, 0.01],
    [0.4, 0.02],
    [0.7, 0.014],
    [1, -0.006],
  ].map(([down, out]) =>
    edge.map(({ point, normal }, i) =>
      point
        .clone()
        .addScaledVector(normal, -down! * depth)
        .addScaledVector(outward[i]!, out!),
    ),
  );
  parts.add('canvas', gridSurface(rows, { closed: true }), (position, _normal, index) =>
    cloth(position, 0.25 + 0.75 * (Math.floor(index / count) / (rows.length - 1)) ** 2, tone),
  );
}

/** Points around the edge of a quilt. */
function edgeOf(cover: (u: number, v: number) => Spot, countU: number, countV: number): Spot[] {
  const run = (count: number, at: (share: number) => Spot): Spot[] =>
    Array.from({ length: count }, (_, i) => at(i / count));
  return [
    ...run(countU, (u) => cover(u, 0)),
    ...run(countV, (v) => cover(1, v)),
    ...run(countU, (u) => cover(1 - u, 1)),
    ...run(countV, (v) => cover(0, 1 - v)),
  ];
}

/** Places along one direction of the cover: dense where cloth turns, wide on the crowns. */
function coverStops(
  length: number,
  holds: readonly number[],
  halfMeters: number,
  steps: number,
): number[] {
  const stops = [0];
  let from = 0;
  for (const to of [...holds, length]) {
    const end = to === length ? length : to - halfMeters;
    const count = Math.max(7, Math.round((end - from) * steps));
    for (let i = 1; i <= count; i += 1) {
      const eased = 0.5 - 0.5 * Math.cos((i / count) * Math.PI);
      stops.push(lerp(from, end, lerp(i / count, eased, 0.88)));
    }
    if (to === length) break;
    if (halfMeters > 0.01) stops.push(to, to + halfMeters);
    from = to + halfMeters;
  }
  return stops;
}

/**
 * One spends a third of a life in bed, so the shield is thickest there. Over the loft lie two more
 * covers of long cells, filled on site, one on each slope. Each is one closed body: its rounded end
 * comes down onto the canvas, so one sees how thick it is, and the straps sink into it.
 */
function addBedCover(house: House): void {
  const { parts, form, traits } = house;
  const from = form.coverStrap - COVER.beyondMeters / form.lengthMeters;
  const to = form.fromEnd(COVER.clearMeters);
  const width = (to - from) * form.lengthMeters;
  const depth = 1.62;
  const straps = form.straps
    .filter((at) => at >= form.coverStrap && at < 1)
    .map((at) => (at - from) * form.lengthMeters);
  const seams = [depth * 0.345, depth * 0.675];
  const round = (meters: number, reach: number): number =>
    Math.sqrt(1 - (1 - clamp01(meters / reach)) ** 2);
  const nearest = (value: number, places: readonly number[]): number =>
    Math.min(...places.map((place) => Math.abs(value - place)));
  const { crownMeters, seamMeters, pressedMeters } = COVER;
  const halfStrap = 0.038;
  const cellAt = (u: number, v: number): { height: number; hollow: number } => {
    const rim = round(Math.min(u, width - u), 0.12) * round(Math.min(v, depth - v), 0.12);
    const fromSeam = nearest(v, seams);
    const fromStrap = Math.max(0, nearest(u, straps) - halfStrap);
    // Past the first strap the filling ends in one plain roll.
    const cell =
      u < straps[0]! ? 1 : 0.86 * round(fromSeam, 0.15) + 0.14 * clamp01(fromSeam / 0.27);
    const free = round(fromStrap, 0.17);
    // The cloth gathers a little where a strap pulls it down.
    const gather =
      0.006 *
      Math.exp(-fromStrap / 0.09) *
      smoothstep(0, 0.03, fromStrap) *
      Math.sin(v * 38 + 1.8 * Math.sin(v * 7 + traits.seed));
    const height = lerp(pressedMeters, lerp(seamMeters, crownMeters, cell) + gather, free);
    return { height: height * rim, hollow: 1 - Math.min(cell, free, rim) };
  };
  for (const side of [1, -1] as const) {
    const place = (u: number, v: number, lift = 0): Vector3 => {
      const t = from + u / form.lengthMeters;
      const s = lerp(COVER.from, COVER.to, v / depth);
      return form
        .basePoint(t, s, side)
        .addScaledVector(form.baseNormal(t, s, side), cellAt(u, v).height + lift);
    };
    const density = side === 1 ? 12 : 8;
    const us = coverStops(width, straps, halfStrap, density);
    const vs = coverStops(depth, seams, 0, side === 1 ? 21 : 13);
    const cloth = clothPaint(house);
    const paint = (position: Vector3, normal: Vector3, index: number): Color => {
      const { hollow } = cellAt(us[Math.floor(index / vs.length)]!, vs[index % vs.length]!);
      return cloth(position, 1.5 * hollow ** 3, 1.03, normal);
    };
    parts.add(
      side === 1 ? 'canvas' : 'rearRoof',
      gridSurface(
        us.map((u) => vs.map((v) => place(u, v))),
        { flip: side === -1 },
      ),
      paint,
    );
    // The cord in the seam between its upper and its lower sheet runs all the way round.
    const inset = 0.016;
    const corner = 0.05;
    const cord = roundedRectangle(width - inset * 2, depth - inset * 2, corner, 4, 18).map((p) =>
      place(p.x + width / 2, p.y + depth / 2, 0.002),
    );
    parts.add('canvas', rope(cord, 0.0125, side === 1 ? 6 : 4, true), PALETTE.rope);
  }
}

/**
 * The canvas runs on over the crate and hangs down its end to the height of the eave: filled
 * pockets again, so that the airlock is shielded too and the house keeps one hide and one ridge.
 */
function addSaddle(house: House): void {
  const { parts, form } = house;
  const radius = 0.44;
  const [leftX, rightX, bendY] = [3.54, 5.44, EAVE_METERS];
  const arcStart = 0.62;
  const hang = EAVE_METERS - HEAD_LINE_METERS;
  const flat = rightX - leftX;
  const lengths = [arcStart * radius, flat, (Math.PI / 2) * radius, hang];
  const total = lengths.reduce((sum, length) => sum + length, 0);
  const halfWidth = 1.72;
  const strapAt = 0.52;
  const tip = form.spinePoint(form.spineStart);
  const surface = (u: number, v: number): Spot => {
    let d = u * total;
    const valley = smoothstep(0, 0.5, d);
    const point = new Vector3();
    const normal = new Vector3(0, 1, 0);
    let roof = 1;
    if (d < lengths[0]!) {
      const angle = arcStart - d / radius;
      normal.set(-Math.sin(angle), Math.cos(angle), 0);
      point.set(leftX, bendY, 0).addScaledVector(normal, radius);
    } else if ((d -= lengths[0]!) < flat) {
      point.set(leftX + d, bendY + radius, 0);
    } else if ((d -= flat) < lengths[2]!) {
      const angle = d / radius;
      normal.set(Math.sin(angle), Math.cos(angle), 0);
      point.set(rightX, bendY, 0).addScaledVector(normal, radius);
      roof = 1 - smoothstep(0, 1, angle / (Math.PI / 2));
    } else {
      d -= lengths[2]!;
      normal.set(1, 0, 0);
      point.set(rightX + radius, bendY - d, 0);
      roof = 0;
    }
    point.z = v * halfWidth;
    // The spine lies in the cover and presses a valley into it.
    const pressed =
      0.2 * Math.exp(-((point.z / 0.17) ** 2)) * (1 - smoothstep(tip.x, tip.x + 0.16, point.x));
    const lift = (0.17 * (1 - Math.abs(v)) - pressed) * roof * valley;
    point.addScaledVector(normal, lift);
    return { point, normal };
  };
  const hoop = HOOP_METERS / halfWidth;
  // Grazing sun would print the facets of this low dome onto itself, so it throws no shadow. Its
  // underside, a hand's width of filling below, does that.
  const cover = quilt(parts, (u, v) => surface(u, v * 2 - 1), {
    sizeMeters: [total, halfWidth * 2],
    strapsU: [strapAt],
    strapsV: [(1 - hoop) / 2, (1 + hoop) / 2],
    swellMeters: 0.15,
    perMeter: 6,
    hemRadius: 0.018,
    group: 'shadowless',
    hemGroup: 'canvas',
    color: clothPaint(house)(new Vector3(0, 9, 0), 0),
  });
  const at = (u: number, v: number, lift = 0): Spot => cover(u, (v + 1) / 2, lift);
  addCoverEdge(house, edgeOf(cover, 30, 26), surface(0.5, 0).point, 0.095);
  parts.add(
    'hard',
    gridSurface(
      Array.from({ length: 19 }, (_, i) =>
        Array.from({ length: 15 }, (_, k) => at(i / 18, -1 + k / 7, -0.06).point),
      ),
      { flip: true },
    ),
    PALETTE.canvas,
  );
  for (const side of [1, -1]) {
    const path = Array.from({ length: 25 }, (_, i) =>
      at(strapAt, side * lerp(0.03, 1.02, i / 24), STRAP_LIFT_METERS),
    );
    strap(parts, path, { thicknessMeters: STRAP_THICKNESS_METERS, stitched: side === 1 });
    const foot = path[path.length - 1]!.point;
    parts.add(
      'fittings',
      softBox([0.13, 0.03, 0.06], [foot.x, foot.y + 0.005, foot.z], 0.01),
      PALETTE.steel,
    );
  }
  // From the end of the spine two straps part and run down onto the hoops of the crate. That is the
  // last pull of the whole ridge, and it ties the cover down on its way.
  const [turnAt, steps] = [0.79, 30];
  for (const side of [1, -1]) {
    const path: Spot[] = [
      {
        point: tip.clone().add(new Vector3(0.03, 0.02, side * 0.095)),
        normal: new Vector3(0.3, 1, 0).normalize(),
      },
    ];
    for (let i = 1; i <= steps; i += 1) {
      const u = lerp(0.62, 1, i / steps);
      const along = clamp01((u - 0.62) / (turnAt - 0.62));
      // A quick, round bend where the strap meets the line of the hoop.
      path.push(at(u, side * hoop * Math.sin((along * Math.PI) / 2) ** 0.9, 0.01));
    }
    // A link hangs in the lashing ring of the hoop, and the strap runs around its head.
    const ring = deltaRing(parts, {
      foot: new Vector3(CRATE_FACE_METERS + 0.062, LASHING_METERS + 0.012, side * HOOP_METERS),
      pull: new Vector3(0, 1, 0),
      across: new Vector3(0, 0, 1),
    });
    strap(parts, path, {
      thicknessMeters: STRAP_THICKNESS_METERS,
      ring,
      buckle: 'cam',
      foldBackMeters: 0.09,
      buckleMeters: 0.22,
    });
  }
}

/**
 * Where the bank meets the skin at the back, sand has blown up against the cloth and rolled over
 * into a rounded edge.
 */
function addBankEdge(house: House): void {
  const { parts, form, footing, ground } = house;
  if (footing === 'deck') return;
  const line = Array.from({ length: 90 }, (_, i) => {
    const t = lerp(form.fromCrate(0.12), 0.985, i / 89);
    let [low, high] = [0, 0.4];
    for (let step = 0; step < 14; step += 1) {
      const middle = (low + high) / 2;
      const { x, y, z } = form.skinPoint(t, middle, -1, false);
      if (y < ground.heightAt(x, z)) low = middle;
      else high = middle;
    }
    return form.skinPoint(t, low, -1, false).setY(0);
  });
  const [first, last] = [line[0]!, line[line.length - 1]!];
  soilLip(
    parts,
    footing,
    [...line, last.clone().setZ(last.z + 0.5), first.clone().setZ(first.z + 0.5)],
    {
      heightMeters: 0.07,
      reachMeters: 0.34,
      // Its inner edge dives below the cloth, which leans away from it.
      overlapMeters: 0.07,
      innerMeters: -0.03,
      shade: 1.4,
      detail: 0.5,
      seed: 9,
      groundAt: ground.heightAt,
    },
  );
}

export function addCanvas(house: House): void {
  addFlank(house, 1);
  addFlank(house, -1);
  addStraps(house);
  addHems(house);
  addBallast(house);
  addBankEdge(house);
  if (house.footing === 'deck') addDeckRail(house);
  addRepairs(house);
  addBedCover(house);
  addSaddle(house);
}
