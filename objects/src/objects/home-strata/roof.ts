import { type BufferGeometry, Color, Quaternion, Vector3 } from 'three';
import { blend, PALETTE, shade } from '../../kit/palette';
import {
  gridSurface,
  lerp,
  orientOutward,
  type PartBin,
  place,
  softBox,
  turned,
} from '../../kit/shapes';
import { caveOf } from './cave';
import { byWeight, type BornForm, type Colors } from './form';
import { Furnisher } from './furniture';
import { STOVE } from './hearth';
import { addFoot, type Dune } from './land';
import { addIce, addWedge, crispTunnel, sheet, wedges } from './reveals';
import { DEPTH } from './wall';

const UP = new Vector3(0, 1, 0);

/**
 * What one sees of a born house from a hill or from behind: the lights on its back, the shaft
 * through which it breathes, and the steps on which somebody climbs up to sweep the panes.
 */
export function addRoof(parts: PartBin, form: BornForm, colors: Colors, dune: Dune): void {
  const { glass, about } = form;
  const by = byWeight(about.weight);
  const { well, left, back } = caveOf(form);
  const [x, z] = [glass.x + well[0], glass.z + well[1]];
  if (about.plan === 0) {
    addLight(parts, form, colors, dune, [x, z], by(0.56, 0.62, 0.72));
    addShaft(parts, form, colors, dune, [glass.x + left + 0.35, glass.z + back + 0.9], 1);
    addSteps(parts, form, colors, dune, 0.5, [x + 1.35, z - 0.25]);
  } else {
    // Three lights, from the largest over the table to the smallest over the bed of a child.
    addLight(parts, form, colors, dune, [x, z], by(0.42, 0.46, 0.55));
    addLight(parts, form, colors, dune, [x - 1.75, z + 0.35], by(0.32, 0.35, 0.42));
    addLight(parts, form, colors, dune, [x - 3.15, z + 1.15], by(0.24, 0.26, 0.32));
    addShaft(parts, form, colors, dune, [glass.x + STOVE.x, glass.z + STOVE.z], 0.85);
    addSteps(parts, form, colors, dune, 0.3, [x - 0.75, z - 0.8]);
  }
  addNiche(parts, form, colors);
}

/**
 * A light well: a collar of fired clay or sawn ice that stands clear of the sand, with a bent pane
 * that leans to the court. At night the light of the room stands in it.
 */
function addLight(
  parts: PartBin,
  form: BornForm,
  colors: Colors,
  { heightAt }: Dune,
  [x, z]: [number, number],
  radius: number,
): void {
  const { isIce, weight } = form.about;
  const high = radius * byWeight(weight)(1.7, 1.25, 0.85);
  const around = Array.from({ length: 12 }, (_, i) => (i / 12) * Math.PI * 2);
  const low = Math.min(
    ...around.map((t) => heightAt(x + Math.cos(t) * radius * 1.2, z + Math.sin(t) * radius * 1.2)),
  );
  const base = heightAt(x, z) - 0.06;
  const lean = (0.26 * high) / radius;
  const circle = (r: number, y: number): Vector3[] =>
    Array.from({ length: 44 }, (_, i) => {
      const t = (i / 44) * Math.PI * 2;
      // The rim is cut at a slant, and everything above the sand follows it a little.
      const share = Math.max(0, y) / high;
      return new Vector3(
        x + Math.cos(t) * r,
        base + y - lean * share * Math.sin(t) * r * 1.1,
        z + Math.sin(t) * r + 0.1 * high * share,
      );
    });
  const ring = (rows: readonly (readonly [number, number])[]): BufferGeometry =>
    gridSurface(
      rows.map(([r, y]) => circle(r, y)),
      { closed: true, flip: true },
    );
  const wall = 0.13 + radius * 0.08;
  const outer = ring([
    [radius + wall + 0.1, low - base - 0.3],
    [radius + wall + 0.06, 0.02],
    [radius + wall, high * 0.5],
    [radius + wall - 0.01, high * 0.86],
    [radius + wall + 0.03, high * 0.9],
    [radius + wall + 0.035, high * 0.97],
    [radius + wall - 0.01, high],
    [radius + 0.02, high + 0.005],
    [radius - 0.01, high - 0.02],
    [radius - 0.02, high * 0.72],
  ]);
  if (isIce) addIce(form, outer, colors.ice[3]!, (p) => (p.y > base + 0.05 ? 0.5 : 0.25));
  else
    parts.add('clay', outer, (p) =>
      shade(colors.clay, p.y > base + high * 0.72 ? 1.12 : 0.92 + 0.04 * Math.sin(p.y * 26)),
    );
  const lens = [1, 0.85, 0.6, 0.3, 0.001].map((share) =>
    circle((radius - 0.004) * share, high - 0.035 + radius * 0.3 * (1 - share * share)),
  );
  parts.add('glass', gridSurface(lens, { closed: true, flip: true }), PALETTE.linen);
  // The pane is oiled from inside, so that all of it is bright at night and nobody looks in.
  const light = [1, 0.85, 0.6, 0.3, 0.001].map((share) =>
    circle((radius - 0.012) * share, high - 0.055 + radius * 0.3 * (1 - share * share)),
  );
  parts.add('lantern', gridSurface(light, { closed: true, flip: true }), PALETTE.linen);
}

/** The shaft through which the house breathes: rings of clay, each pushed into the one below it. */
function addShaft(
  parts: PartBin,
  form: BornForm,
  colors: Colors,
  { heightAt }: Dune,
  [x, z]: [number, number],
  size: number,
): void {
  const by = byWeight(form.about.weight);
  const high = by(2.5, 1.45, 0.75) * size;
  const wide = by(0.16, 0.23, 0.34);
  const y = heightAt(x, z);
  const count = by(4, 3, 2);
  const outline: [number, number][] = [[wide + 0.16, -0.5]];
  outline.push([wide + 0.14, 0.04], [wide + 0.04, 0.1]);
  for (let i = 0; i < count; i += 1) {
    const [low, up] = [lerp(0.1, high, i / count), lerp(0.1, high, (i + 1) / count)];
    const r = lerp(wide, wide * 0.7, i / count);
    outline.push([r + 0.02, low], [r - 0.012, up - 0.07], [r + 0.022, up - 0.05], [r + 0.022, up]);
  }
  const top = wide * 0.72;
  parts.add(
    'clay',
    turned([...outline, [top - 0.05, high], [top - 0.06, high - 0.1]], [x, y, z], 24),
    (p) => shade(colors.clay, 0.86 + 0.1 * Math.sin((p.y - y) * 9)),
  );
  parts.add('clay', turned([[top - 0.055, 0]], [x, y + high - 0.09, z], 20), PALETTE.rubber);
  // A bent cap on three feet keeps the sand out.
  for (let i = 0; i < 3; i += 1) {
    const t = i * 2.094 + 0.5;
    parts.add(
      'clay',
      softBox(
        [0.05, 0.2, 0.05],
        [x + Math.cos(t) * top * 0.9, y + high + 0.08, z + Math.sin(t) * top * 0.9],
        0.012,
      ),
      shade(colors.clay, 0.8),
    );
  }
  parts.add(
    'clay',
    turned(
      [
        [top + 0.09, 0],
        [top + 0.1, 0.03],
        [top * 0.8, 0.1],
        [top * 0.3, 0.15],
        [0.01, 0.16],
      ],
      [x, y + high + 0.16, z],
      24,
    ),
    shade(colors.clay, 1.08),
  );
}

/**
 * Steps from the plain over the wall and up the back of the dune to the lights: slabs with a round
 * nose, set into the sand. Where weight is low they are as high as a knee.
 */
function addSteps(
  parts: PartBin,
  form: BornForm,
  colors: Colors,
  { heightAt }: Dune,
  share: number,
  to: [x: number, z: number],
): void {
  const { back, backEnds, about } = form;
  const by = byWeight(about.weight);
  const s = lerp(backEnds.left, backEnds.right, share);
  const { at, out } = back.station(s);
  const crest = back.shape.crest(s);
  const stone = about.isIce ? colors.ice[3]! : blend(colors.worn, PALETTE.linen, 0.12);
  // The body of the stair is rammed like the wall. Only what the foot touches is stone.
  const flank = about.isIce ? stone : blend(colors.strata[2]!, colors.strata[3]!, 0.6);
  const rise = by(0.46, 0.235, 0.16);
  const wide = by(0.62, 0.66, 0.68);
  const slab = (at: Vector3, way: Vector3, deep: number, tall: number, tone: number): void => {
    const turn = new Quaternion().setFromUnitVectors(new Vector3(0, 0, 1), way);
    const box = softBox([wide, tall, deep], [0, -tall / 2, 0], 0.045, [0, 0, 0], 2);
    parts.add('clay', box.applyQuaternion(turn).translate(at.x, at.y, at.z), (_p, n) =>
      shade(n.y > 0.7 ? stone : flank, tone * (n.y > 0.7 ? 1.05 : 0.8)),
    );
  };
  // In front of the wall they stand on the ground, one before the other.
  const count = Math.max(1, Math.ceil(crest / rise) - 1);
  const run = by(0.34, 0.27, 0.24);
  const inward = out.clone().negate();
  const face = back.atHeight(s, 0.1).sub(at).dot(out);
  // Close to the wall, along it, so that the stair does not reach far into the land.
  for (let i = 0; i < count; i += 1) {
    const y = crest - rise * (i + 1);
    const here = back.station(s + (i + 0.2) * run);
    const near = back.atHeight(s + (i + 0.2) * run, 0.1).addScaledVector(here.out, wide / 2 - 0.12);
    slab(near.setY(y), here.right, run + 0.06, y - DEPTH, 0.95 + 0.06 * Math.sin(i * 2.3));
  }
  const { right } = back.station(s);
  // One slab lies across the top of the wall and joins the two flights.
  slab(
    at
      .clone()
      .addScaledVector(out, face - 0.12)
      .addScaledVector(right, 0.1)
      .setY(crest + 0.03),
    right,
    wide * 0.9,
    0.17,
    1,
  );
  // Behind it they follow the slope.
  const start = at.clone().addScaledVector(inward, 0.1);
  const end = new Vector3(to[0], 0, to[1]);
  const way = end.clone().sub(start).setY(0);
  const long = way.length();
  way.normalize();
  const side = way.clone().cross(UP);
  let last = crest;
  for (let d = 0.15; d < long; d += 0.04) {
    const bend = 0.28 * Math.sin((d / long) * Math.PI);
    const p = start.clone().addScaledVector(way, d).addScaledVector(side, bend);
    const y = heightAt(p.x, p.z);
    const isFlat = d + 0.5 > long;
    if (y - last < rise * 0.92 && !isFlat) continue;
    slab(p.setY(y + 0.05), way, run + 0.12, 0.3, 0.95 + 0.07 * Math.sin(d * 9));
    last = y;
    if (isFlat) break;
  }
  addFoot(parts, back, backEnds.left + 0.2, backEnds.right - 0.2, () => 0.1);
}

/** A niche in the wall behind the house, with a lamp for whoever comes home from the greenhouses. */
function addNiche(parts: PartBin, form: BornForm, colors: Colors): void {
  const { back, niche, about } = form;
  const { at, right, out } = back.station(niche.s);
  wedges(back, niche, { count: 11, width: 0.12, proud: 0.02, depth: 0.12 }).forEach((wedge, i) =>
    addWedge(parts, form, colors, wedge, i, i === 0 ? 0.5 : 0.9 + 0.1 * Math.sin(i * 4)),
  );
  const inner = blend(colors.plaster, PALETTE.accent, 0.2);
  parts.add(
    'clay',
    crispTunnel(
      back,
      niche,
      [
        [0.004, 0.11],
        [-0.01, 0.2],
        [-0.02, 0.36],
      ],
      30,
    ),
    shade(inner, 0.85),
  );
  parts.add('clay', sheet(back, niche, 0.35, 30), shade(inner, 0.8));
  const face = back.atHeight(niche.s, niche.y).sub(at).dot(out);
  const spot = (x: number, y: number, depth: number): [number, number, number] => {
    const p = at
      .clone()
      .addScaledVector(right, x)
      .addScaledVector(out, face - depth)
      .setY(niche.base! + y);
    return p.toArray();
  };
  const sill = softBox([niche.a * 2 + 0.16, 0.07, 0.42], [0, 0, 0], 0.024, [0, 0, 0], 2);
  parts.add(
    'clay',
    place(sill, new Vector3(...spot(0, -0.03, 0.13)), [0, Math.atan2(out.x, out.z), 0]),
    about.isIce ? colors.ice[3]! : shade(colors.clay, 1.05),
  );
  const kit = new Furnisher(parts, new Vector3(), 'clay');
  const size = Math.min(1, niche.b / 0.3);
  parts.add(
    'lantern',
    orientOutward(
      turned(
        [
          [0.05 * size, 0],
          [0.085 * size, 0.05 * size],
          [0.09 * size, 0.13 * size],
          [0.06 * size, 0.2 * size],
          [0.02, 0.22 * size],
        ],
        spot(-0.06, 0.02, 0.18),
        18,
      ),
    ),
    PALETTE.linen,
  );
  kit.bowl(spot(0.15, 0.005, 0.12), 0.06, 0.045, new Color(PALETTE.ink));
}
