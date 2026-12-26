/**
 * What an eye outside sees through a window by night, and a card that shows the same from afar.
 *
 * One lit window means that somebody is awake, so it may never go dark because its house is far
 * away. But a plain mesh closes small openings, and moves walls in front of the rooms behind them.
 * So each window of each mesh is looked at here, as the picture would draw it. Where a plain mesh
 * does not show the light of the first one, a card takes the place of the glass and of all that can
 * be seen behind it.
 */

import { Vector3 } from 'three';
import type { ObjectLamp, Opening } from '../../../src/view/objects/manifest.ts';
import { FINISH } from '../../../src/view/objects/model.ts';
import { compacted, joined } from './levels.ts';
import { AT, STRIDE, type RawMesh } from './raw.ts';

type Color = [r: number, g: number, b: number];

/** What one ray meets first behind the glass. */
interface Sight {
  /** Number of the triangle, or -1 where it meets nothing. */
  triangle: number;
  finish: number;
  /** What the lamps of the house make of it, while all of them burn. */
  color: Color;
  gloss: number;
  open: number;
}

/** Rays along each side of a window, from several directions: straight on, and from above beside it. */
const RAYS = 10;
const WAYS: readonly (readonly [aside: number, down: number])[] = [
  [0, 0],
  [0.35, -0.2],
  [-0.35, -0.2],
];
/** Nothing farther than this before the glass hides it from an eye far away, in meters. */
const BEFORE = 4;

/** Windows that are nearly dark even from close by may look any way from afar. */
const LEAST_GLOW = 0.05;
/** The light of a window may change by these factors from the first mesh to a plainer one. */
const KEPT = [0.85, 1.2] as const;

const grayOf = ([r, g, b]: Color): number => 0.2126 * r + 0.7152 * g + 0.0722 * b;

/** Whether what a mesh shows in a window can be told from what the first one shows there. */
export function keepsGlow(first: number, now: number): boolean {
  return first < LEAST_GLOW || (now >= first * KEPT[0] && now <= first * KEPT[1]);
}

/** The light of all lamps in a room at a place that faces `n`. The same as in the shader. */
function lampsAt(lamps: readonly ObjectLamp[], room: number, at: Vector3, n: Vector3, free: number): Color {
  const sum: Color = [0, 0, 0];
  for (const lamp of lamps) {
    if (lamp.room !== room) continue;
    const to = new Vector3(...lamp.at).sub(at);
    const reach = lamp.reach ?? 0;
    to.x -= Math.max(-reach, Math.min(reach, to.x));
    const d2 = to.lengthSq();
    const facing = Math.max(0, Math.min(1, (n.dot(to) / Math.sqrt(d2 + 1e-4)) * 0.62 + 0.38));
    const direct = (facing ** 1.5 / (0.4 + 0.36 * d2)) * (0.3 + 0.7 * free);
    (lamp.tint ?? [1, 1, 1]).forEach((tint, k) => (sum[k]! += tint * (direct * 1.7 + 0.2 * free * free)));
  }
  const dimmed = 0.9 / (1 + 0.55 * grayOf(sum));
  return sum.map((value) => value * dimmed) as Color;
}

/** How bright whatever glows in a room is. The same as in the shader. */
function levelOf(lamps: readonly ObjectLamp[], room: number): number {
  const count = lamps.filter((lamp) => lamp.room === room).length;
  return count > 1 ? 1 + 0.35 * Math.log(count) : count;
}

/** Under a warm lamp, an eye sees colors paler than they are. The same as in the shader. */
const paled = (color: Color): Color => color.map((value) => 0.28 * grayOf(color) + 0.72 * value) as Color;

/** What each ray through a window meets, row by row for one direction after the other. */
export function sightsOf(
  { corners, indices }: RawMesh,
  lamps: readonly ObjectLamp[],
  { center, heading, width, height }: Opening,
): Sight[] {
  const right = new Vector3(Math.cos(heading), 0, -Math.sin(heading));
  const inward = new Vector3(-Math.sin(heading), 0, -Math.cos(heading));
  const sights: Sight[] = [];
  const count = corners.length / STRIDE;
  const flat = new Float64Array(count * 3);
  for (const [aside, down] of WAYS) {
    const ray = inward.clone().addScaledVector(right, aside);
    ray.y += down;
    ray.normalize();
    const u = new Vector3().crossVectors(ray, new Vector3(0, 1, 0)).normalize();
    const v = new Vector3().crossVectors(u, ray);
    const spots = Array.from({ length: RAYS * RAYS }, (_, i) => {
      const [across, up] = [i % RAYS, Math.floor(i / RAYS)].map((k) => ((k + 0.5) / RAYS - 0.5) * 0.9);
      const spot = new Vector3(...center).addScaledVector(right, across! * width);
      spot.y += up! * height;
      return [spot.dot(u), spot.dot(v), spot.dot(ray)] as const;
    });
    const [left, low] = [0, 1].map((k) => Math.min(...spots.map((spot) => spot[k]!))) as [number, number];
    const [most, top] = [0, 1].map((k) => Math.max(...spots.map((spot) => spot[k]!))) as [number, number];
    for (let i = 0; i < count; i += 1) {
      const [x, y, z] = [corners[i * STRIDE]!, corners[i * STRIDE + 1]!, corners[i * STRIDE + 2]!];
      flat[i * 3] = x * u.x + y * u.y + z * u.z;
      flat[i * 3 + 1] = x * v.x + y * v.y + z * v.z;
      flat[i * 3 + 2] = x * ray.x + y * ray.y + z * ray.z;
    }
    const nearest = spots.map(() => ({ at: Infinity, triangle: -1, b: 0, c: 0 }));
    for (let i = 0; i < indices.length; i += 3) {
      const [a, b, c] = [indices[i]! * 3, indices[i + 1]! * 3, indices[i + 2]! * 3];
      const [ax, bx, cx] = [flat[a]!, flat[b]!, flat[c]!];
      const [ay, by, cy] = [flat[a + 1]!, flat[b + 1]!, flat[c + 1]!];
      if (Math.max(ax, bx, cx) < left || Math.min(ax, bx, cx) > most) continue;
      if (Math.max(ay, by, cy) < low || Math.min(ay, by, cy) > top) continue;
      if (corners[indices[i]! * STRIDE + AT.finish] === FINISH.film) continue;
      const area = (bx - ax) * (cy - ay) - (cx - ax) * (by - ay);
      if (Math.abs(area) < 1e-12) continue;
      spots.forEach(([x, y, z], k) => {
        const toB = ((x - ax) * (cy - ay) - (cx - ax) * (y - ay)) / area;
        const toC = ((bx - ax) * (y - ay) - (x - ax) * (by - ay)) / area;
        if (toB < 0 || toC < 0 || toB + toC > 1) return;
        const at = flat[a + 2]! + toB * (flat[b + 2]! - flat[a + 2]!) + toC * (flat[c + 2]! - flat[a + 2]!);
        if (at > z - BEFORE && at < nearest[k]!.at) nearest[k] = { at, triangle: i / 3, b: toB, c: toC };
      });
    }
    for (const { triangle, b, c } of nearest) {
      if (triangle < 0) sights.push({ triangle, finish: -1, color: [0, 0, 0], gloss: 0, open: 0 });
      else sights.push(sightOf({ corners, indices }, lamps, ray, triangle, [1 - b - c, b, c]));
    }
  }
  return sights;
}

function sightOf(
  { corners, indices }: RawMesh,
  lamps: readonly ObjectLamp[],
  ray: Vector3,
  triangle: number,
  shares: readonly number[],
): Sight {
  const own = [0, 1, 2].map((k) => indices[triangle * 3 + k]! * STRIDE);
  const mixed = (k: number): number => own.reduce((sum, at, i) => sum + corners[at + k]! * shares[i]!, 0);
  const [finish, room] = [corners[own[0]! + AT.finish]!, corners[own[0]! + AT.slot]!];
  const paint = [0, 1, 2].map((k) => mixed(AT.color + k)) as Color;
  const gloss = mixed(AT.gloss);
  const sight = { triangle, finish, gloss, open: mixed(AT.open) };
  if (finish === FINISH.room) {
    const [a, b, c] = own.map((at) => new Vector3().fromArray(corners, at)) as [Vector3, Vector3, Vector3];
    const n = new Vector3(mixed(AT.facing), mixed(AT.facing + 1), mixed(AT.facing + 2)).normalize();
    if (b.sub(a).cross(c.sub(a)).dot(ray) > 0) n.negate();
    const light = lampsAt(lamps, room, new Vector3(mixed(0), mixed(1), mixed(2)), n, gloss);
    return { ...sight, color: paled(paint).map((value, k) => value * light[k]!) as Color };
  }
  const level = levelOf(lamps, room);
  if (finish === FINISH.lamp) return { ...sight, color: paint.map((value) => value * level * 1.6) as Color };
  if (finish === FINISH.membrane)
    return { ...sight, color: [1, 0.78, 0.5].map((value) => value * level * gloss * 1.15) as Color };
  return { ...sight, color: [0, 0, 0] };
}

const meanOf = (sights: readonly Sight[]): Color =>
  [0, 1, 2].map((k) => sights.reduce((sum, { color }) => sum + color[k]!, 0) / sights.length) as Color;

/** Mean light that a window sends to an eye far away while all lamps burn. 1 is a white wall under them. */
export function glowOf(mesh: RawMesh, lamps: readonly ObjectLamp[], window: Opening): number {
  return grayOf(meanOf(sightsOf(mesh, lamps, window)));
}

/**
 * How far out a card may stand before the glass, in meters: as little as will do. Walls lean out by
 * up to twice the error of their mesh, so at least one step has to lie beyond that.
 */
const STEPS = [0, 0.05, 0.1, 0.2, 0.3, 0.45, 0.65, 0.9, 1.2, 1.5, 2, 2.5, 3];
/** Share of the rays that have to meet the card. A frame may hide the rest. */
const LEAST_SEEN = 0.7;
/** The same as a share of the error of its mesh, at most. */
const MOST_OUT = 2.5;
const GLASS_BEFORE = 0.03;
/**
 * How far a card has to be from any wall that could hide it, in meters and as a share of the error.
 * Closer than that, rounding decides which of the two is in front.
 */
const CLEAR_METERS = 0.01;
const CLEAR_SHARE = 0.04;

/** Corners of a card around the middle of a window, as shares of its sides. */
const SQUARE = [[-0.5, -0.5], [0.5, -0.5], [0.5, 0.5], [-0.5, 0.5]] as const;
const ROUND = Array.from({ length: 8 }, (_, i): readonly [number, number] => {
  const angle = ((i + 0.5) * Math.PI) / 4;
  return [0.53 * Math.cos(angle), 0.53 * Math.sin(angle)];
});

interface Card {
  finish: number;
  paint: Color;
  gloss: number;
  open: number;
}

/** One flat face that looks outward. Its light comes from the room, so its direction points inward. */
function faceOf(window: Opening, isRound: boolean, out: number, { finish, paint, gloss, open }: Card): RawMesh {
  const { center, heading, width, height, room } = window;
  const [sin, cos] = [Math.sin(heading), Math.cos(heading)];
  const shape = isRound ? ROUND : SQUARE;
  const side = finish === FINISH.room ? -1 : 1;
  const corners = shape.flatMap(([across, up]) => [
    center[0] + cos * across * width + sin * out,
    center[1] + up * height,
    center[2] - sin * across * width + cos * out,
    ...[sin * side, 0, cos * side],
    ...[...paint, finish, room, gloss, 0, 0, open, 0],
    ...[0, 0, 1, 0],
  ]);
  const indices = shape.slice(2).flatMap((_, i) => [0, i + 1, i + 2]);
  return { corners: Float32Array.from(corners), indices: Uint32Array.from(indices) };
}

/** Leaves out the glass that lies in a window. */
function withoutGlass({ corners, indices }: RawMesh, window: Opening): RawMesh {
  const [sin, cos] = [Math.sin(window.heading), Math.cos(window.heading)];
  const kept: number[] = [];
  for (let i = 0; i < indices.length; i += 3) {
    const own = [indices[i]!, indices[i + 1]!, indices[i + 2]!];
    const [x, y, z] = [0, 1, 2].map(
      (k) => own.reduce((sum, corner) => sum + corners[corner * STRIDE + k]!, 0) / 3 - window.center[k]!,
    ) as [number, number, number];
    const isIn =
      Math.abs(x * cos - z * sin) < window.width / 2 &&
      Math.abs(y) < window.height / 2 &&
      Math.abs(x * sin + z * cos) < 0.5;
    if (!isIn || corners[own[0]! * STRIDE + AT.finish] !== FINISH.film) kept.push(...own);
  }
  return { corners, indices: Uint32Array.from(kept) };
}

/**
 * Returns a card for a window that sends as much light as `first`, seen from the same places, and
 * glass in front of it. `rest` is all that stays around it.
 */
function cardFor(
  rest: RawMesh,
  lamps: readonly ObjectLamp[],
  window: Opening,
  first: readonly Sight[],
  error: number,
): RawMesh {
  const wanted = meanOf(first);
  const share = (finish: number): number =>
    first.reduce((sum, sight) => sum + (sight.finish === finish ? grayOf(sight.color) : 0), 0);
  const glowing = [FINISH.room, FINISH.lamp, FINISH.membrane];
  const finish = glowing.reduce((most, one) => (share(one) > share(most) ? one : most));
  const lit = first.filter((sight) => sight.finish === finish);
  const mean = (key: 'gloss' | 'open'): number =>
    lit.reduce((sum, sight) => sum + sight[key], 0) / Math.max(1, lit.length);
  // What a wall hides in the corners of a window while its middle is free has no corners.
  const corners = [0, RAYS - 1, RAYS * (RAYS - 1), RAYS * RAYS - 1].map((i) =>
    grayOf(first[i]!.color),
  );
  const isRound = corners.filter((gray) => gray < 0.1 * grayOf(wanted)).length > 2;
  const start = rest.indices.length / 3;
  const glass = { finish: FINISH.film, paint: [1, 1, 1] as Color, gloss: 1, open: 1 };
  const plain: Card = { finish, paint: [0.5, 0.5, 0.5], gloss: mean('gloss'), open: mean('open') };
  const at = (out: number, card: Card): RawMesh =>
    joined([
      faceOf(window, isRound, out, card),
      faceOf(window, isRound, out + GLASS_BEFORE, glass),
    ]);
  const dark: Color = [0, 0, 0];
  const clear = Math.max(CLEAR_METERS, CLEAR_SHARE * error);
  let best: { missing: number; card: RawMesh } | null = null;
  for (const out of STEPS) {
    if (out > Math.max(0.1, MOST_OUT * error)) break;
    const sights = sightsOf(joined([rest, at(out, plain)]), lamps, window);
    const isOwn = ({ triangle }: Sight): boolean => triangle >= start;
    const own = meanOf(sights.map((sight) => (isOwn(sight) ? sight : { ...sight, color: dark })));
    const others = meanOf(
      sights.map((sight) => (isOwn(sight) ? { ...sight, color: dark } : sight)),
    );
    const scale = own.map(
      (value, k) => Math.max(0, wanted[k]! - others[k]!) / Math.max(value, 1e-6),
    ) as Color;
    const paler = scale.map((value) => value * 0.5) as Color;
    // The shader makes the colors of a room paler, so the paint has to be richer.
    const paint =
      finish === FINISH.room
        ? paler.map((value) => (value - 0.28 * grayOf(paler)) / 0.72)
        : finish === FINISH.lamp
          ? paler
          : [0.1, 0.1, 0.1];
    const painted: Card = {
      ...plain,
      paint: paint.map((value) => Math.max(0, Math.min(1, value))) as Color,
      gloss:
        finish === FINISH.membrane ? Math.min(1, plain.gloss * grayOf(scale)) : plain.gloss,
    };
    const missing = Math.max(
      ...[-clear, 0, clear].map((aside) =>
        Math.abs(1 - glowOf(joined([rest, at(out + aside, painted)]), lamps, window) / grayOf(wanted)),
      ),
    );
    if (!best || missing < best.missing) best = { missing, card: at(out, painted) };
    if (sights.filter(isOwn).length >= LEAST_SEEN * sights.length && missing < 0.05) break;
  }
  return best!.card;
}

/** How often to go around all windows, because a card may stand before the window beside it. */
const ROUNDS = 4;

/**
 * Returns what repairs the windows of a plainer mesh wherever they show another light than those of
 * the first one.
 */
export function relighter(
  first: RawMesh,
  lamps: readonly ObjectLamp[],
  windows: readonly Opening[],
): (mesh: RawMesh, error: number) => RawMesh {
  const views = windows.map((window) => ({ window, sights: sightsOf(first, lamps, window) }));
  return (mesh, error) => {
    let rest = mesh;
    const cards = new Map<Opening, RawMesh>();
    for (let round = 0; round < ROUNDS; round += 1) {
      let isDone = true;
      for (const { window, sights } of views) {
        const whole = joined([rest, ...cards.values()]);
        if (keepsGlow(grayOf(meanOf(sights)), glowOf(whole, lamps, window))) continue;
        isDone = false;
        cards.delete(window);
        rest = withoutGlass(rest, window);
        cards.set(
          window,
          cardFor(joined([rest, ...cards.values()]), lamps, window, sights, error),
        );
      }
      if (isDone) break;
    }
    return cards.size === 0 ? mesh : compacted(joined([rest, ...cards.values()]));
  };
}
