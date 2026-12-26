import { Vector3 } from 'three';
import { blend, PALETTE, shade } from '../../kit/palette';
import { clamp01, gridSurface, lerp, rod, rope, smoothstep, stage } from '../../kit/shapes';
import { END_EDGE } from './cloth';
import { COVER, HALF_WIDTH_METERS, type HouseForm, type Side } from './form';
import { beam, cap, hem, ribbon, slab } from './plain';
import type { House } from './traits';

/**
 * The roof is a cloth of its own, drawn over the hull from the spine and held off the wall by
 * battens. It takes the light, the dust, and the grit in place of the hull, and its eaves keep the
 * wall in shade from every side. The straps run over it and go down to the ground, clear of the wall.
 */

/** Height of the eave line. It is level all along the house, a hand above the heads of the windows. */
export const EAVE_LINE_METERS = 2.7;
/** Up to this share of the way up the flank the roof lies on the hull. Below, it hangs free. */
const LEAVES = 0.66;
/** The same place, counted along the roof from the ridge (0) to the eave (1). */
const FREE = 0.68;

/** How far around a bay between two straps a place is: 0 at the straps, 1 in the middle. */
function between(form: HouseForm, t: number): number {
  const [from, to] = form.strapsAround(t);
  const b = clamp01((t - from) / (to - from));
  return 4 * b * (1 - b);
}

/** The edge of the roof. Between two straps it is cut hollow, or it would flap. */
export function eavePoint({ form, traits }: House, t: number, side: Side): Vector3 {
  const reach = side === 1 ? traits.eaves.front : traits.eaves.back;
  // Beside the crate the roof is as narrow as the neck of the house.
  const out = lerp(0.26, reach, smoothstep(0, 1.2, t * form.lengthMeters));
  const hollow = 0.1 * between(form, t);
  const y = EAVE_LINE_METERS + hollow * 0.35;
  return new Vector3(
    form.shiftAlong(t, y),
    y,
    side * (form.sectionAt(t, 0.46)[0] + out + 0.1 - hollow),
  );
}

/** A place on the roof: `v` runs from the ridge (0) to the eave (1). */
export function roofPoint(house: House, t: number, v: number, side: Side): Vector3 {
  const { form } = house;
  const at = (share: number): Vector3 =>
    form.skinPoint(t, lerp(1 - form.ridgeScallop(t), LEAVES, share / FREE), side, false);
  if (v <= FREE) return at(v);
  const k = (v - FREE) / (1 - FREE);
  const point = at(FREE).lerp(eavePoint(house, t, side), k);
  // It leaves the hull in a soft bend instead of a fold.
  point.y -= 0.09 * k * (1 - k) * (1 + t);
  return point;
}

/** Height of the free part of the roof above a place at `z`, for what ends below it. */
export function roofBelow(house: House, t: number, z: number, side: Side): number {
  const [leaves, edge] = [roofPoint(house, t, FREE, side), eavePoint(house, t, side)];
  const k = clamp01((z - leaves.z) / (edge.z - leaves.z));
  return lerp(leaves.y, edge.y, k) - 0.18 * k * (1 - k);
}

function addCloth(house: House, side: Side): void {
  const { parts, form, traits } = house;
  const steps = 4;
  const columns = form.straps.slice(0, -1).flatMap((from, bay) => {
    const to = form.straps[bay + 1]!;
    return Array.from({ length: steps }, (_, i) => {
      const u = i / steps;
      return lerp(from, to, u - (Math.sin(u * Math.PI * 2) / (Math.PI * 2)) * 0.55);
    });
  });
  const places = [...columns, 1].map((t) => Math.min(Math.max(t, 0.004), END_EDGE));
  const rowAt = (v: number, lift = 0): Vector3[] =>
    places.map((t) => {
      const point = roofPoint(house, t, v, side);
      return point.setY(point.y + lift);
    });
  const rows = [0, 0.22, 0.46, FREE, 0.85, 1].map((v) => rowAt(v));
  // One length of cloth covers everything where all bays are alike.
  const isPieced = traits.roofs.length > 1;
  const pieces = isPieced ? form.straps.length - 1 : 1;
  for (let piece = 0; piece < pieces; piece += 1) {
    const [start, end] = isPieced ? [piece * steps, (piece + 1) * steps] : [0, places.length];
    parts.add(
      'roof',
      gridSurface(
        rows.map((row) => row.slice(start, end + 1)),
        { flip: side === -1 },
      ),
      traits.roofs[piece % traits.roofs.length]!,
    );
  }
  // What one sees from below, standing at the wall.
  const under = [FREE - 0.02, 0.85, 1].map((v) => rowAt(v, -0.035));
  parts.add('roof', gridSurface(under, { flip: side === 1 }), shade(traits.roofs[0]!, 0.55));
  // A light tape is sewn over the raw edge.
  const tape = [1.004, 0.975].map((v) =>
    places.map((t) => roofPoint(house, t, v, side).add(new Vector3(0, 0.007, side * 0.006))),
  );
  parts.add('roof', hem(tape[0]!, tape[1]!, new Vector3(0, 1, side)), PALETTE.rope);
}

/** A stake that was screwed into the ground, with an eye for the strap. On a deck, an eye alone. */
function addStake({ parts, footing, ground }: House, at: Vector3, side: Side): Vector3 {
  const y = ground.heightAt(at.x, at.z);
  const up = new Vector3(0, 1, 0);
  const foot = at.clone().setY(y);
  if (footing === 'deck') parts.add('fittings', cap(foot, up, 0.085, 0.012, 10), PALETTE.steel);
  else parts.add('hard', cap(foot, up, 0.048, 0.06, 6), PALETTE.fitting);
  const base = y + (footing === 'deck' ? 0.01 : 0.05);
  const eye = [
    [-0.045, 0.085],
    [0.045, 0.085],
    [0.016, 0],
    [-0.016, 0],
  ].map(([dx, dy]) => new Vector3(at.x + dx!, base + dy!, at.z - side * dy! * 0.12));
  parts.add('fittings', rope(eye, 0.009, 4, true), PALETTE.steel);
  return new Vector3(at.x, base + 0.085, at.z - side * 0.01);
}

const STRAP_WIDTH = 0.06;

/** The first strap under the filled cover, or null on a slope without one. */
function coverFrom({ form, traits }: House, side: Side): number | null {
  if (side === 1 && traits.cover.sides === 'back') return null;
  const last = form.straps[form.straps.length - 2]!;
  return traits.cover.bays === 1 ? last : form.coverStrap;
}

/** Whether a strap at the back belongs to the part of the eave that is propped up. */
function isRaised({ form, traits }: House, at: number): boolean {
  if (!traits.raised) return false;
  const [from, to] = traits.raised.map((bay) => form.straps[bay]!);
  return at > from! - 1e-6 && at < to! + 1e-6;
}

/** Height and reach of the poles that prop up an eave: high enough to stand and work below it. */
const [POLE_METERS, POLE_REACH] = [3.02, HALF_WIDTH_METERS + 1.72];

const poleTop = (form: HouseForm, t: number): Vector3 =>
  new Vector3(form.shiftAlong(t, POLE_METERS), POLE_METERS, -POLE_REACH);

/**
 * Whoever works outside wants shade and no grit from above. So they laced one more length of cloth
 * to the eave and propped it up on two poles, as the hood over the door is propped up on its struts.
 */
function addRaisedEave(house: House): void {
  const { parts, form, traits, ground } = house;
  if (!traits.raised) return;
  const [from, to] = traits.raised.map((bay) => form.straps[bay]!) as [number, number];
  const across = 8;
  const pointAt = (u: number, v: number, lift: number): Vector3 => {
    const t = lerp(from, to, u);
    const hung = 4 * u * (1 - u);
    const outer = poleTop(form, t).add(new Vector3(0, -0.17 * hung, 0.24 * hung));
    const point = eavePoint(house, t, -1).lerp(outer, v);
    return point.setY(point.y - 0.13 * 4 * v * (1 - v) + lift);
  };
  const sheet = (vs: readonly number[], lift: number): Vector3[][] =>
    vs.map((v) => Array.from({ length: across + 1 }, (_, i) => pointAt(i / across, v, lift)));
  const cloth = traits.awning;
  parts.add('roof', gridSurface(sheet([0, 0.25, 0.5, 0.75, 1], 0.012), { flip: true }), cloth);
  parts.add('roof', gridSurface(sheet([0, 0.35, 0.7, 1], -0.012)), shade(cloth, 0.6));
  const [edge, inner] = [sheet([1.004], 0.02)[0]!, sheet([0.965], 0.02)[0]!];
  parts.add('roof', hem(edge, inner, new Vector3(0, 1, 0)), PALETTE.rope);
  for (const t of [from, to]) {
    const top = poleTop(form, t);
    const foot = new Vector3(form.shiftAlong(t, 0), 0, top.z + 0.08);
    foot.y = ground.heightAt(foot.x, foot.z) - 0.04;
    parts.add(
      'hard',
      rod(foot, top.clone().add(new Vector3(0, 0.1, 0)), 0.034, 7),
      blend(PALETTE.wood, PALETTE.linen, 0.42),
    );
  }
}

/**
 * Straps carry the pull from the spine over the roof to the ground. A batten holds each one off the
 * wall. The strap over the window stops at the eave, or it would hang across the view.
 */
function addStraps(house: House): void {
  const { parts, form, footing } = house;
  const light = form.tAt(form.porthole.center.x, form.porthole.center.y);
  for (const side of [1, -1] as const)
    for (const [index, at] of [...form.straps.slice(1, -1), 0.985].entries()) {
      const isLast = at > 0.98;
      const edge = eavePoint(house, at, side);
      const wall = form.basePoint(at, 0.6, side);
      // The batten is bolted to the fold of the wall and carries the edge of the roof.
      parts.add(
        'hard',
        beam(wall, edge.clone().add(new Vector3(0, -0.035, -side * 0.03)), [0.046, 0.04]),
        PALETTE.fitting,
      );
      if (isLast) continue;
      const top = form.spinePoint(at);
      const covered = coverFrom(house, side);
      const lift = (v: number): number => {
        const s = lerp(1 - form.ridgeScallop(at), LEAVES, v / FREE);
        const isOnCover = covered !== null && at > covered - 1e-6 && s > COVER.from && s < COVER.to;
        return 0.014 + (isOnCover ? COVER.pressedMeters : 0);
      };
      const stops = [0.02, 0.3, FREE, 1];
      const path = [
        top.clone().add(new Vector3(0, 0.09, side * 0.05)),
        ...stops.map((v) => {
          const { y, z } = roofPoint(house, at, v, side);
          return new Vector3(form.shiftAlong(at, y), y + lift(v), z);
        }),
      ];
      path[path.length - 1]!.z += side * 0.015;
      const isPropped = side === -1 && isRaised(house, at);
      const hasPole = isPropped && house.traits.raised!.includes(index + 1);
      const last = path[path.length - 1]!;
      if ((side === 1 && at === form.windowStrap) || (isPropped && !hasPole))
        path.push(last.clone().add(new Vector3(0, -0.16, -side * 0.05)));
      else {
        const foot = new Vector3(form.shiftAlong(at, 0), 0, side * (HALF_WIDTH_METERS + 0.8));
        // Beside the round light it is staked a hand farther off, clear of the view.
        const beside =
          side === -1 ? Math.min(...[at, light].map((t) => Math.abs(t - light) || 1)) : 1;
        if (beside * form.lengthMeters < 0.95) foot.x += at < light ? 0.17 : -0.17;
        let start = last;
        if (hasPole) {
          start = poleTop(form, at).add(new Vector3(0, 0.05, 0));
          path.push(
            last
              .clone()
              .lerp(start, 0.5)
              .setY(lerp(last.y, start.y, 0.5) - 0.1),
            start,
          );
          foot.z = -POLE_REACH - 0.85;
        }
        const eye = addStake(house, foot, side);
        path.push(eye);
        addRatchet(house, start.clone().lerp(eye, 0.55), start, eye, side);
      }
      const color = footing === 'ice' ? PALETTE.webbing : shade(PALETTE.webbing, 0.78);
      parts.add('canvas', ribbon(path, STRAP_WIDTH), color);
      // The loop over the spine.
      if (side === 1)
        parts.add(
          'canvas',
          slab([0.085, 0.22, 0.2], [top.x, top.y - 0.005, 0], { hidden: ['bottom'] }),
          shade(PALETTE.webbing, 0.94),
        );
    }
}

/** Every strap is pulled tight at the height of the hands, and what is left of it hangs from there. */
function addRatchet({ parts }: House, at: Vector3, from: Vector3, to: Vector3, side: Side): void {
  const lean = Math.atan2(side * (to.z - from.z), from.y - to.y) * side;
  parts.add(
    'fittings',
    slab([0.088, 0.12, 0.04], at, { rotation: [-lean, 0, 0] }),
    shade(PALETTE.steel, 0.6),
  );
  const tail = [
    [0, -0.03, 0.022],
    [0.004, -0.09, 0.045],
    [0.018, -0.24, 0.05],
    [0.03, -0.4, 0.062],
  ].map(([x, y, z]) => new Vector3(at.x + x!, at.y + y!, at.z + side * (z! - y! * 0.13)));
  parts.add('hard', ribbon(tail, 0.046), PALETTE.webbing);
}

/** Places along one direction of the cover: dense where cloth turns, wide on the crowns. */
function coverStops(
  length: number,
  holds: readonly number[],
  half: number,
  count: number,
): number[] {
  const stops = [0];
  let from = 0;
  for (const to of [...holds, length]) {
    const end = to === length ? length : to - half;
    for (let i = 1; i <= count; i += 1) {
      const eased = 0.5 - 0.5 * Math.cos((i / count) * Math.PI);
      stops.push(lerp(from, end, lerp(i / count, eased, 0.88)));
    }
    if (to === length) break;
    if (half > 0.01) stops.push(to + half);
    from = to + half;
  }
  return stops;
}

/**
 * One spends a third of a life in bed, so the shield is thickest there. Over the loft lie covers of
 * long cells, filled on site. Each is one closed body: its rounded edge comes down onto the roof, so
 * one sees how thick it is, and the straps sink into it.
 */
function addBedCover(house: House): void {
  const { parts, form, traits } = house;
  const start = coverFrom(house, -1)!;
  const from = start - COVER.beyondMeters / form.lengthMeters;
  const to = form.fromEnd(COVER.clearMeters);
  const width = (to - from) * form.lengthMeters;
  const depth = 1.3;
  const straps = form.straps
    .filter((at) => at >= start && at < 1)
    .map((at) => (at - from) * form.lengthMeters);
  const seams = [depth * 0.345, depth * 0.675];
  const round = (meters: number, reach: number): number =>
    Math.sqrt(1 - (1 - clamp01(meters / reach)) ** 2);
  const nearest = (value: number, places: readonly number[]): number =>
    Math.min(...places.map((place) => Math.abs(value - place)));
  const { crownMeters, seamMeters, pressedMeters } = COVER;
  const halfStrap = 0.04;
  const heightAt = (u: number, v: number): number => {
    const rim = round(Math.min(u, width - u), 0.1) * round(Math.min(v, depth - v), 0.1);
    const fromStrap = Math.max(0, nearest(u, straps) - halfStrap);
    const cell = lerp(seamMeters, crownMeters, round(nearest(v, seams), 0.17));
    return lerp(pressedMeters, cell, round(fromStrap, 0.19)) * rim;
  };
  const us = coverStops(width, straps, halfStrap, 3);
  const vs = coverStops(depth, seams, 0, 3);
  // It is sewn from the cloth of the roof, with the pale side out. A new one has not been dyed yet.
  const own = traits.roofs[(form.straps.length - 2) % traits.roofs.length]!;
  const color = traits.cover.isNew ? PALETTE.linen : blend(own, PALETTE.ballast, 0.4);
  for (const side of [1, -1] as const) {
    if (coverFrom(house, side) === null) continue;
    const place = (u: number, v: number): Vector3 => {
      const t = from + u / form.lengthMeters;
      const s = lerp(COVER.from, COVER.to, v / depth);
      return form
        .basePoint(t, s, side)
        .addScaledVector(form.baseNormal(t, s, side), 0.03 + heightAt(u, v));
    };
    parts.add(
      'canvas',
      gridSurface(
        us.map((u) => vs.map((v) => place(u, v))),
        { flip: side === -1 },
      ),
      (_position, _normal, index) => {
        const [u, v] = [us[Math.floor(index / vs.length)]!, vs[index % vs.length]!];
        const isSeam = nearest(v, seams) < 0.01 || nearest(u, straps) < 0.05;
        const isRim = Math.min(u, width - u, v, depth - v) < 0.01;
        return isRim ? shade(own, 0.85) : isSeam ? shade(color, 0.84) : color;
      },
    );
  }
}

export function addRoof(house: House): void {
  stage('roof', () => {
    addCloth(house, 1);
    addCloth(house, -1);
  });
  stage('straps', () => addStraps(house));
  stage('cover', () => addBedCover(house));
  stage('eave', () => addRaisedEave(house));
}
