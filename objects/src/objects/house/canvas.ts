import { Color, type Mesh, Vector3 } from 'three';
import { blend, PALETTE, shade } from '../../kit/palette';
import { clamp01, lerp, smoothstep, stage } from '../../kit/shapes';
import { clampRing, contactShade } from '../../kit/soft-parts';
import type { SurfaceKit } from '../../kit/surfaces';
import { clothPaint, END_EDGE } from './cloth';
import { type HouseForm, type Side } from './form';
import { addApron, addBallast } from './foot';
import { createLitCloth } from './glow';
import { cord, hem } from './plain';
import { addRear } from './rear';
import { addRoof } from './roof';
import { addSaddle } from './saddle';
import type { House } from './traits';
import { addWall } from './wall';

/** Ropes are sewn into the free edges, so that the cloth has a visible, finished thickness. */
function addHems(house: House): void {
  const { parts, form } = house;
  for (const side of [1, -1] as const) {
    const upper = form.straps.slice(0, -1).flatMap((from, bay) =>
      Array.from({ length: 4 }, (_, i) => {
        const t = lerp(from, form.straps[bay + 1]!, i / 4) * END_EDGE;
        return form.skinPoint(t, 1 - form.ridgeScallop(t), side, false);
      }),
    );
    const tape = [0.03, -0.02].map((lift) =>
      upper.map((p) => p.clone().add(new Vector3(0, lift, side * (0.012 - lift * 0.8)))),
    );
    parts.add('canvas', hem(tape[0]!, tape[1]!, new Vector3(0, 0.6, side)), PALETTE.rope);
    // Lacing between the ridge edge and the spine. By night it stands dark in front of the light.
    form.straps.slice(0, -1).forEach((from, bay) => {
      const to = Math.min(form.straps[bay + 1]!, END_EDGE);
      const tOf = (stop: number): number => lerp(from, to, (stop + 1) / 6);
      const stops = [0, 1, 2, 3, 4].map((stop) => {
        const t = tOf(stop);
        if (stop % 2 === 0) return form.spinePoint(t).add(new Vector3(0, -0.03, side * 0.066));
        const s = 1 - form.ridgeScallop(t) - 0.009;
        return form.skinPoint(t, s, side).addScaledVector(form.baseNormal(t, s, side), 0.014);
      });
      // The cord lies on the cushion before it reaches the spine.
      const drape = (leg: number, share: number): Vector3 | null => {
        const fromEdge = leg % 2 === 0 ? 1 - share : share;
        return fromEdge > 0.5
          ? null
          : cushionPoint(form, tOf(leg + share), fromEdge * 1.8, side, 0.014);
      };
      // It is too thin for a shadow map: its shadow would only leave scratches.
      parts.add('shadowless', cord(stops, 0.013, drape), shade(PALETTE.rope, 0.92));
    });
  }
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
    return Array.from({ length: 4 }, (_, i) =>
      lerp(from, to, 0.5 - 0.5 * Math.cos((i / 4) * Math.PI)),
    );
  });
  stops[0] = first;
  stops.push(last);
  const hood = form.fromEnd(0.55);
  const rows = stops.map((t) => {
    const flank = (side: Side): Vector3[] =>
      // The film runs on under the edge of the canvas, but not where one looks into the hood.
      [t > hood ? -0.1 : -0.5, 0.08, 0.45, 1].map((share) => cushionPoint(form, t, share, side));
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

export function addCanvas(house: House): void {
  for (const side of [1, -1] as const) {
    stage('wall', () => addWall(house, side));
    stage('apron', () => addApron(house, side));
  }
  addRoof(house);
  stage('rear', () => addRear(house));
  stage('hems', () => addHems(house));
  stage('ballast', () => addBallast(house));
  if (house.footing === 'deck') stage('rail', () => addDeckRail(house));
  addSaddle(house);
}
