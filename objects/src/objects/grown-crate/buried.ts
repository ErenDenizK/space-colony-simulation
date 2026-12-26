import { Vector3 } from 'three';
import { PALETTE } from '../../kit/palette';
import {
  clamp01,
  gridSurface,
  lerp,
  rod,
  smoothstep,
  softBox,
  turned,
  webbing,
  stage,
} from '../../kit/shapes';
import { contactShade, type Spot } from '../../kit/soft-parts';
import { CRATE } from '../house/crate';
import { EAVE, type Side } from '../house/form';
import {
  bamboo,
  crateBox,
  lash,
  sack,
  sackAt,
  TINT,
  UP,
  v3,
  vary,
  set,
  facing,
  iceBlock,
  stone,
} from './make';
import { addPatches } from './mending';
import {
  addBank,
  addHill,
  around,
  type HeightAt,
  type HillPlan,
  type Station,
  hillHeight,
  range,
  sheet,
  terraceRise,
  TERRACES,
} from './mound';
import { RIGHT, ROOF_EDGE, type Site, spineTop } from './site';
import { bench, type Masonry, plank, wall } from './walls';

/**
 * Worlds without enough air overhead. What the sky lets through is stopped by weight, so people
 * heap what the ground gives over their house: soil, or snow and sawn ice.
 */

const CRATE_COLORS = [PALETTE.shell, PALETTE.ballast, PALETTE.shellInside, PALETTE.shellDark];

/** A box or sack as a course of the first, hurried wall. */
function boxStack(site: Site, x: number, z: number, count: number, turn: number): number {
  const { parts, random, between } = site;
  let y = -0.05;
  for (let i = 0; i < count; i += 1) {
    const height = between(0.42, 0.52);
    const size = [between(0.68, 0.76), height, between(0.46, 0.52)] as const;
    crateBox(
      parts,
      v3(x + between(-0.03, 0.03), y, z + between(-0.03, 0.03)),
      size,
      turn + between(-0.07, 0.07),
      vary(CRATE_COLORS[Math.floor(random() * 4)]!, random, 0.08),
    );
    y += height;
  }
  return y;
}

/** Sacks in courses along a line, each course set back a little and its joints crossed. */
function sackWall(site: Site, from: Vector3, to: Vector3, courses: number): void {
  const { parts, random, between } = site;
  const length = from.distanceTo(to);
  const along = to.clone().sub(from).normalize();
  const count = Math.max(1, Math.round(length / 0.62));
  for (let course = 0; course < courses; course += 1)
    for (let i = 0; i < count; i += 1) {
      const share = (i + (course % 2 === 0 ? 0.5 : 0.75)) / count;
      if (share > 1) continue;
      const at = from.clone().lerp(to, share);
      at.y += course * 0.215 - 0.03 + between(-0.012, 0.012);
      const turned = along.clone().applyAxisAngle(UP, between(-0.08, 0.08));
      sackAt(
        parts,
        at,
        turned,
        [between(0.62, 0.72), between(0.25, 0.29), between(0.36, 0.42)],
        vary(TINT.sack, random),
        random() * 9,
      );
    }
}

/** A drum without its ends keeps the soil away from the small window in the back. */
function addSleeve(site: Site, heightAt: HeightAt): void {
  const { parts, form } = site;
  const { center } = form.porthole;
  const [inner, sides] = [0.42, 20];
  let end = center.z - 0.3;
  while (heightAt(center.x, end) > center.y - inner * 0.4 && end > -5) end -= 0.05;
  end -= 0.12;
  const ring = (radius: number, z: number): Vector3[] =>
    Array.from({ length: sides }, (_, i) => {
      const angle = (i / sides) * Math.PI * 2;
      return v3(center.x + Math.cos(angle) * radius, center.y + Math.sin(angle) * radius, z);
    });
  const start = center.z - 0.02;
  const tube = [
    ring(inner, start),
    ring(inner, end),
    ring(inner + 0.06, end),
    ring(inner + 0.06, end + 0.05),
    ring(inner + 0.02, end + 0.05),
    ring(inner + 0.02, start),
  ];
  // Pale inside, so that it hands on what light there is.
  parts.add('hard', gridSurface(tube.slice(0, 2), { closed: true }), PALETTE.linen);
  parts.add('hard', gridSurface(tube.slice(1), { closed: true }), PALETTE.shell);
}

/** A hood over the pipe through which the house breathes. */
function addVent(site: Site, x: number, z: number, heightAt: HeightAt, rise = 0.75): void {
  const { parts } = site;
  const y = heightAt(x, z);
  const top = y + rise;
  parts.add('hard', rod(v3(x, y - 0.4, z), v3(x, top, z), 0.085, 12), PALETTE.shellDark);
  parts.add('fittings', rod(v3(x, top - 0.09, z), v3(x, top - 0.05, z), 0.1, 12), PALETTE.steel);
  parts.add(
    'hard',
    turned(
      [
        [0.09, 0.05],
        [0.2, 0.05],
        [0.19, 0.09],
        [0.1, 0.16],
        [0.03, 0.18],
      ],
      [x, top, z],
      14,
    ),
    PALETTE.shell,
  );
  for (let i = 0; i < 3; i += 1) {
    const angle = (i / 3) * Math.PI * 2 + 0.4;
    const [dx, dz] = [Math.cos(angle) * 0.075, Math.sin(angle) * 0.075];
    parts.add(
      'fittings',
      rod(v3(x + dx, top, z + dz), v3(x + dx, top + 0.07, z + dz), 0.008, 5),
      PALETTE.steel,
    );
  }
  // Wires to three stones, because everybody holds on to it when they mend the roof.
  collar(site, x, z, heightAt, 0.2);
}

/** Flat stones around whatever comes out of the heap, so that the soil does not run down beside it. */
function collar(site: Site, x: number, z: number, heightAt: HeightAt, radius: number): void {
  const { parts, random, between } = site;
  const count = 6;
  const masonry = heightAt(x, z) > 0;
  if (!masonry) return;
  for (let i = 0; i < count; i += 1) {
    const angle = (i / count) * Math.PI * 2 + between(-0.15, 0.15);
    const [px, pz] = [x + Math.cos(angle) * radius, z + Math.sin(angle) * radius];
    parts.add(
      'earth',
      set(
        softBox([0.16, 0.09, 0.2], [0, 0, 0], 0.03),
        v3(px, heightAt(px, pz) + 0.02, pz),
        facing(v3(-Math.sin(angle), 0, Math.cos(angle))),
      ),
      vary(TINT.stone, random),
    );
  }
}

/** A polished tube brings daylight down into the kitchen, past the bends that stop radiation. */
function addLightPipe(site: Site, x: number, z: number, heightAt: HeightAt): void {
  const { parts } = site;
  const y = heightAt(x, z);
  const top = y + 0.42;
  parts.add('hard', rod(v3(x, y - 0.4, z), v3(x, top, z), 0.17, 16), PALETTE.shellInside);
  parts.add(
    'fittings',
    rod(v3(x, top - 0.035, z), v3(x, top + 0.012, z), 0.195, 16),
    PALETTE.steel,
  );
  const dome = [0, 0.3, 0.6, 0.85, 1].map((share) => {
    const angle = (share * Math.PI) / 2;
    return Array.from({ length: 14 }, (_, i) => {
      const around = (i / 14) * Math.PI * 2;
      const radius = 0.165 * Math.max(0.02, Math.cos(angle));
      return v3(
        x + Math.cos(around) * radius,
        top + 0.012 + 0.15 * Math.sin(angle),
        z + Math.sin(around) * radius,
      );
    });
  });
  parts.add('film', gridSurface(dome, { closed: true, flip: true }), PALETTE.linen);
  parts.add('hard', rod(v3(x, top + 0.004, z), v3(x, top + 0.014, z), 0.16, 16), PALETTE.ink);
  // A bent sheet behind it catches a low sun.
  const mirror = Array.from({ length: 7 }, (_, i) => {
    const angle = Math.PI + 0.5 + (i / 6) * (Math.PI - 1);
    return [0, 0.42].map((dy) =>
      v3(
        x + Math.cos(angle) * (0.21 + dy * 0.2),
        top - 0.02 + dy,
        z + Math.sin(angle) * (0.21 + dy * 0.2),
      ),
    );
  });
  parts.add('fittings', gridSurface(mirror), PALETTE.steel);
  collar(site, x, z, heightAt, 0.29);
}

// --- About eight years after the landing ---

/**
 * Sacks in courses on the steep roof over the beds, where loose soil would slide off. Each course
 * rests on a pole or on the one below, and straps over the ridge let one side balance the other.
 */
function addSackRoof(site: Site, from: number, to: number): void {
  const { parts, form, random, between } = site;
  const spacing = 0.3;
  const roofLength = (x: number, side: Side): number => {
    const t = form.tAt(x, 4);
    return form.basePoint(t, 1, side).distanceTo(form.basePoint(t, EAVE, side));
  };
  /** A place on the roof, by its distance from the ridge. */
  const spotAt = (x: number, down: number, side: Side, lift: number): Spot => {
    const t = form.tAt(x, 4);
    const s = 1 - (down / roofLength(x, side)) * (1 - EAVE);
    const normal = form.baseNormal(t, s, side);
    return { point: form.basePoint(t, s, side).addScaledVector(normal, lift), normal };
  };
  const coursesAt = (x: number, side: Side): number =>
    Math.max(1, Math.floor((roofLength(x, side) * 0.74 - 0.2) / spacing));
  for (const side of [1, -1] as const) {
    const most = Math.max(coursesAt(from, side), coursesAt(to, side));
    for (let course = most - 1; course >= 0; course -= 1) {
      const down = 0.24 + course * spacing;
      let run = from - (course % 2) * 0.37;
      let last = from;
      while (run < to - 0.25) {
        const start = Math.max(run, from);
        const end = Math.min(to, run + between(0.66, 0.82));
        run = end;
        if (end - start < 0.24 || coursesAt((start + end) / 2, side) <= course) continue;
        last = end;
        const spots = range(start + 0.01, end - 0.01, 6).map((x) =>
          spotAt(x, down + 0.012 * Math.sin(x * 9 + course), side, 0.13),
        );
        sack(parts, spots, 0.37, 0.21, vary(TINT.sack, random), course * 7 + end);
      }
      // A pole under the lowest course keeps all of them from sliding.
      if (course === most - 1 && last > from + 0.4) {
        const low = down + spacing * 0.62;
        const [a, b] = [from - 0.1, last + 0.08].map((x) => spotAt(x, low, side, 0.2).point);
        bamboo(parts, a!, b!, 0.032);
      }
    }
  }
  for (let x = from + 0.32; x < to; x += 0.62) {
    const spots = ([-1, 1] as const).map((side) => {
      const low = 0.24 + coursesAt(x, side) * spacing - spacing * 0.4;
      return range(0.12, low, 7).map((down) => spotAt(x, down, side, 0.335));
    });
    const over = [...spots[0]!.reverse(), ...spots[1]!];
    parts.add(
      'cloth',
      webbing(
        over.map(({ point }) => point),
        over.map(({ normal }) => normal),
        0.05,
        0.008,
      ),
      PALETTE.webbing,
    );
  }
}

/** The first bank: against the back and the tall end, as high as the eave, behind a hurried wall. */
function buildFirstBank(site: Site): void {
  const { parts, form, endX, random, between } = site;
  const court = 2.95;
  const reach = 1.86;
  const line = { right: court, end: endX - 0.02, back: -2.05, front: 1.74, corner: 0.5 };
  const stations = around(line, { back: 30, corner: 7, end: 14 });
  const topAt = (at: Vector3): number => lerp(2.62, 2.92, smoothstep(endX, endX + 1.6, at.x));
  const lineHeight = 0.86;
  const bankAt = (offset: number, { at }: { at: Vector3 }): number => {
    const q = Math.min(1, Math.max(0, offset) / reach);
    const bump =
      0.05 * Math.sin(at.x * 2.3 + offset * 2) + 0.03 * Math.sin(at.z * 4.1 - offset * 5);
    return lerp(topAt(at), lineHeight, q ** 0.94) + bump * Math.sin(Math.PI * q);
  };
  stage('bank', () =>
    addBank(
      parts,
      stations,
      [-0.75, -0.3, 0, 0.2, 0.45, 0.75, 1.05, 1.3, 1.55, 1.72, reach],
      bankAt,
    ),
  );
  // Over the roof, as far up as loose soil stays: on the flat end that is the ridge itself.
  const roofAt: HeightAt = (x, z) => {
    const slope = 2.92 + (z + 2.05) * 0.74;
    const y = Math.min(slope, spineTop(form, x) - 0.07);
    return y + 0.03 * Math.sin(x * 3.1 + z * 4) * Math.sin(x * 1.3);
  };
  stage('roof soil', () =>
    parts.add(
      'ground',
      sheet(roofAt, range(endX - 0.3, CRATE.left - 0.02, 34), range(-2.06, -0.12, 11)),
      PALETTE.linen,
    ),
  );

  // The wall below it. Everything that was empty was filled and stacked.
  const out = reach + 0.16;
  const [backZ, sideX] = [line.back - out, line.end - out];
  let x = court - 0.36;
  let next = 0;
  while (x > endX + 0.5) {
    const kind = next % 3;
    if (kind === 1) {
      const top = boxStack(site, x, backZ, 2, 0);
      if (random() < 0.6)
        sackAt(parts, v3(x, top - 0.02, backZ), v3(1, 0, 0), [0.66, 0.24, 0.4], TINT.sack, x);
      x -= 0.76;
    } else {
      const width = Math.min(between(1.3, 2.1), x - endX - 0.1);
      const [from, to] = [v3(x + 0.36, 0, backZ), v3(x + 0.36 - width, 0, backZ)];
      if (kind === 0) wall(site, 'stones', { from, to, thick: 0.36, height: () => 0.92 });
      else sackWall(site, from, to, 4);
      x -= width;
    }
    next += 1;
  }
  // Around the corner, where nothing square fits, sacks.
  const bend = Array.from({ length: 5 }, (_, i) => {
    const angle = (i / 4) * (Math.PI / 2);
    const radius = out + line.corner;
    return v3(
      line.end + line.corner - Math.sin(angle) * radius,
      0,
      line.back + line.corner - Math.cos(angle) * radius,
    );
  });
  sackWall(site, v3(x + 0.36, 0, backZ), bend[0]!, 4);
  for (let i = 0; i < 4; i += 1) sackWall(site, bend[i]!, bend[i + 1]!, 4);
  wall(site, 'stones', {
    from: bend[4]!,
    to: v3(sideX, 0, 0.5),
    thick: 0.36,
    height: (u) => 0.92 + 0.08 * Math.sin(u * 9),
  });
  sackWall(site, v3(sideX, 0, 0.5), v3(sideX, 0, 2.0), 4);

  // The end of the bank that one sees from the front, stepped down from the frame.
  const face = 1.98;
  const columns = [
    { x: endX - 0.52, boxes: 4 },
    { x: endX - 1.18, boxes: 3 },
    { x: endX - 1.82, boxes: 2 },
  ];
  for (const { x: at, boxes } of columns) {
    const top = boxStack(site, at, face - 0.06, boxes, 0);
    sackAt(
      parts,
      v3(at + between(-0.05, 0.05), top - 0.02, face - 0.06),
      v3(1, 0, between(-0.1, 0.1)),
      [0.7, 0.26, 0.42],
      vary(TINT.sack, random),
      at,
    );
  }
  // At the crate the bank ends upright, so that the radiator keeps the open sky.
  const steps = [5, 4, 3];
  steps.forEach((boxes, i) => boxStack(site, court + 0.02, -2.42 - i * 0.7, boxes, Math.PI / 2));

  stage('sleeve', () => addSleeve(site, (_x, z) => bankAt(-z - 2.05, { at: v3(0, 0, 0) })));
  stage('roof sacks', () =>
    addSackRoof(site, form.shiftAlong(1, 4) + 0.3, form.shiftAlong(form.straps[1]!, 4)),
  );
  footing(site, [v3(sideX - 0.2, 0, -4), v3(sideX - 0.2, 0, 2.2)]);
}

/**
 * On ice, a warm house has to stand free of what covers it. Blocks stand a step away from the cloth,
 * poles bridge the gap, and only on a sheet over them does the snow lie.
 */
function buildFirstBlocks(site: Site): void {
  const { parts, form, endX, random, between } = site;
  const court = 2.95;
  const [backZ, endWall] = [-2.72, endX - 1.24];
  const top = 2.7;
  const thick = 0.4;
  const { center } = form.porthole;
  wall(site, 'ice', {
    from: v3(court, 0, backZ),
    to: v3(endWall, 0, backZ),
    thick,
    height: () => top,
    opening: { from: court - center.x - 0.48, to: court - center.x + 0.48, low: 1.34, high: 2.3 },
  });
  const [fromZ, toZ] = [backZ - thick / 2, 2.35];
  wall(site, 'ice', {
    from: v3(endWall, 0, fromZ),
    to: v3(endWall, 0, toZ),
    thick,
    height: (u) => (u < 0.8 ? top : u < 0.9 ? top * 0.72 : top * 0.3),
  });

  const line = {
    right: court - 0.1,
    end: endWall - 0.2,
    back: backZ - 0.2,
    front: 3.3,
    corner: 0.35,
  };
  const stations = around(line, { back: 26, corner: 7, end: 20 });
  const reach = 2.7;
  const bankAt = (offset: number, { at, out }: Pick<Station, 'at' | 'out'>): number => {
    const q = Math.min(1, Math.max(0, offset) / reach);
    const along = at.x - at.z;
    // The wind packs it against the back and has carried it past the corners.
    const high =
      1.95 *
      smoothstep(3.3, 0.4, at.z) *
      (out.z < -0.99 ? lerp(0.55, 1, smoothstep(court, court - 2.2, at.x)) : 1) *
      (1 + 0.1 * Math.sin(along * 1.9));
    return high * (1 - q) ** 1.75 * (1 + 0.05 * Math.sin(along * 4 + offset * 5)) - 0.012 * q;
  };
  stage('bank', () =>
    addBank(parts, stations, [-0.12, 0, 0.12, 0.3, 0.55, 0.85, 1.2, 1.6, 2, 2.35, reach], bankAt),
  );
  stage('sleeve', () =>
    addSleeve(site, (_x, z) =>
      Math.max(
        z > -2.95 ? 3 : 0,
        bankAt(-z + backZ - 0.2, { at: v3(center.x, 0, backZ), out: v3(0, 0, -1) }),
      ),
    ),
  );

  // Poles from the wall to the ridge, a sheet, and the snow on it.
  const [left, right] = [endWall - 0.05, court + 0.1];
  const lineAt = (x: number, share: number): Vector3 => {
    const ridge = spineTop(form, Math.max(x, endX - 1)) + 0.05;
    return v3(x, lerp(top + 0.1, ridge, share), lerp(backZ - 0.05, 0.06, share));
  };
  const poles = Math.round((right - left) / 0.66);
  stage('poles', () => {
    for (let i = 0; i <= poles; i += 1) {
      const x = lerp(left + 0.1, right - 0.08, i / poles);
      bamboo(parts, lineAt(x, -0.07), lineAt(x, 1.06 + between(0, 0.05)), 0.043, {
        tint: TINT.bambooOld,
      });
    }
  });
  const xs = range(left, right, 34);
  const cloth = (x: number, share: number): Vector3 => {
    const sag = 0.05 * Math.sin(((x - left) / (right - left)) * poles * Math.PI) ** 2;
    return lineAt(x, share).add(v3(0, 0.055 - sag, 0));
  };
  stage('roof soil', () => {
    parts.add(
      'cloth',
      gridSurface(xs.map((x) => range(-0.05, 1.0, 5).map((share) => cloth(x, share)))),
      PALETTE.ballast,
    );
    parts.add(
      'ground',
      gridSurface(
        xs.map((x, i) =>
          [0, 0.02, 0.08, 0.2, 0.36, 0.52, 0.68, 0.82, 0.91, 0.95, 0.97].map((share, k, all) => {
            const isEdge = i === 0 || i === xs.length - 1 || k === 0 || k === all.length - 1;
            const round = clamp01(Math.min(share / 0.12, (0.97 - share) / 0.1)) ** 0.5;
            const thickAt = 0.42 + 0.07 * Math.sin(x * 2.2 + share * 5) + 0.03 * Math.sin(x * 7);
            return cloth(x, share).add(v3(0, isEdge ? 0 : thickAt * Math.max(0.1, round), 0));
          }),
        ),
      ),
      PALETTE.linen,
    );
  });
  // Sacks along the ridge keep the snow from sliding down over the window.
  for (let x = left + 0.4; x < right - 0.3; x += 0.7) {
    const at = lineAt(x, 0.975);
    const after = lineAt(x + 0.1, 0.975);
    sackAt(
      parts,
      at.add(v3(0, 0.05, 0)),
      after.sub(lineAt(x, 0.975)),
      [0.7, 0.27, 0.36],
      vary(TINT.sack, random),
      x,
    );
  }
  // A low wall before the end of the front, where the wind comes around the corner.
  const until = site.windowX - 1.6;
  wall(site, 'ice', {
    from: v3(until, 0, 2.98),
    to: v3(endWall, 0, 2.98),
    thick: 0.36,
    height: (u) => (u < 0.3 ? 0.38 : u < 0.72 ? 0.76 : 1.14),
  });
  // Blocks that were sawn and not used yet, and the sled that brought them.
  const heap = v3(endWall + 0.5, 0, 3.9);
  for (const [dx, y, turn] of [
    [0, 0.17, 0.2],
    [0.72, 0.17, -0.1],
    [0.36, 0.53, 0.06],
  ] as const)
    parts.add(
      'ice',
      iceBlock([0.62, 0.36, 0.42], v3(heap.x + dx, y, heap.z), facing(v3(1, 0, turn)), random),
      TINT.iceDeep,
    );
}

/** Dark line where a wall meets the ground. */
function footing({ parts }: Site, [from, to]: readonly [Vector3, Vector3]): void {
  const loop = [from, v3(from.x + 0.5, 0, from.z), v3(to.x + 0.5, 0, to.z), to];
  contactShade(parts, loop, { reachMeters: 0.16, strength: 0.5, detail: 0.3, steps: 3 });
}

// --- About thirty-five years after the landing ---

/** The wall that holds the heap at the tall end. The bed under the ridge keeps its window. */
function addGable(site: Site, kind: Masonry, plan: HillPlan, heightAt: HeightAt): void {
  const { parts, endX } = site;
  const thick = kind === 'ice' ? 0.55 : 0.62;
  const middle = plan.left - thick / 2;
  const [fromZ, toZ] = [plan.back - 0.3, plan.front + 1.25];
  const foot = plan.front + 0.12;
  wall(site, kind, {
    from: v3(middle, 0, fromZ),
    to: v3(middle, 0, toZ),
    thick,
    batter: 0.045,
    height: (share) => {
      // It rises in steps, as high as one filling of the form.
      const z = lerp(fromZ, toZ, share);
      const run = Math.floor((z - foot) / 0.62) * 0.62 + foot;
      if (z >= foot) return 2.75 - (1 + (run - foot) / 0.62) * 0.68;
      const hill = heightAt(plan.left, Math.min(plan.front - 0.1, run + (z < 0 ? 0.62 : 0)));
      return hill + 0.12;
    },
    opening: { from: -fromZ - 0.52, to: -fromZ + 0.52, low: 2.8, high: 3.8 },
  });
  // The way through the wall is wide outside and lined with pale board, to bring in what light it can.
  const outer = plan.left - thick + 0.03;
  const inner = endX - 0.42;
  const corners = [
    [-1, 0],
    [1, 0],
    [1, 1],
    [-1, 1],
  ] as const;
  const ring = (x: number, half: number, low: number, high: number): Vector3[] =>
    corners.map(([z, y]) => v3(x, lerp(low, high, y), z * half));
  const [near, far] = [ring(inner, 0.46, 2.84, 3.74), ring(outer, 0.52, 2.8, 3.8)];
  for (let i = 0; i < 4; i += 1) {
    const j = (i + 1) % 4;
    parts.add(
      'hard',
      gridSurface([
        [near[i]!, near[j]!],
        [far[i]!, far[j]!],
      ]),
      PALETTE.lining,
    );
  }
  plank(site, v3(plan.left - thick / 2 - 0.02, 3.86, 0), [thick + 0.06, 0.11, 1.5]);
  plank(
    site,
    v3(plan.left - thick / 2 - 0.06, 2.78, 0),
    [thick + 0.12, 0.05, 1.2],
    0,
    PALETTE.wood,
  );
  // Between the wall and the frame a pier closes the heap toward the front.
  const right = endX - 0.12;
  wall(site, kind, {
    from: v3(right, 0, plan.front - 0.28),
    to: v3(plan.left - 0.05, 0, plan.front - 0.28),
    thick: 0.46,
    height: () => 3.0,
  });
}

/** The rim over the front: stones or blocks behind a beam that is tied back over the ridge. */
function addRim(site: Site, kind: Masonry, plan: HillPlan): void {
  const { parts, between } = site;
  const isIce = kind === 'ice';
  const rim: Masonry = isIce ? 'ice' : 'stones';
  const [left, right] = [plan.left, plan.court + 0.12];
  // The filled cover on the roof of the crate stays where it is.
  const onCrate = 3.2;
  const line = plan.front - 0.08;
  const deep = isIce ? 0.34 : 0.36;
  const base = plan.frontMeters - (isIce ? 0.4 : 0.54);
  const uneven = (u: number): number =>
    plan.frontMeters - base + (isIce ? 0.02 : 0.05 + 0.03 * Math.sin(u * 21));
  wall(site, rim, {
    from: v3(right, base, line),
    to: v3(left, base, line),
    thick: deep,
    height: uneven,
    sunk: 0,
  });
  // On the crate: along the front, the side, and the back.
  const [frontZ, backZ] = [1.78, -1.8];
  const height = 0.48;
  const pieces: [Vector3, Vector3][] = [
    [v3(ROOF_EDGE, onCrate, frontZ), v3(right - 0.25, onCrate, frontZ)],
    [v3(ROOF_EDGE - 0.1, onCrate, backZ), v3(ROOF_EDGE - 0.1, onCrate, frontZ)],
    [v3(right - 0.25, onCrate, backZ), v3(ROOF_EDGE, onCrate, backZ)],
  ];
  for (const [from, to] of pieces)
    wall(site, rim, { from, to, thick: 0.3, height: () => height, sunk: 0 });

  const beamY = base - (isIce ? 0.16 : 0.02);
  const beamZ = isIce ? plan.front - 0.02 : plan.front + 0.17;
  const culms = [
    [0, 0, 0.055],
    [0.02, 0.1, 0.048],
    [-0.095, 0.02, 0.05],
  ] as const;
  stage('beam', () => {
    for (const [dz, dy, radius] of culms)
      bamboo(
        parts,
        v3(left - 0.12 + between(-0.08, 0.08), beamY + dy, beamZ + dz),
        v3(right + 0.02 + between(0, 0.1), beamY + dy, beamZ + dz),
        radius,
        { tint: TINT.bambooOld },
      );
  });
  const ties = Math.round((right - left) / 0.98);
  for (let i = 0; i <= ties; i += 1) {
    const x = lerp(left + 0.15, right - 0.15, i / ties);
    stage('ties', () => lash(parts, v3(x, beamY + 0.045, beamZ - 0.025), v3(1, 0, 0), 0.115));
    if (isIce) {
      // Rafters carry the snow across the gap that keeps it frozen.
      const [from, to] = [
        v3(x, beamY + 0.2, beamZ + between(0.16, 0.3)),
        v3(x, beamY + 0.42, beamZ - 1.1),
      ];
      stage('beam', () => bamboo(parts, from, to, 0.045, { tint: TINT.bambooOld }));
      continue;
    }
    const path = [
      v3(x, beamY + 0.06, beamZ + 0.11),
      v3(x, beamY + 0.19, beamZ + 0.08),
      v3(x, beamY + 0.4, plan.front + 0.12),
      v3(x, plan.frontMeters + 0.05, plan.front - 0.02),
      v3(x, plan.frontMeters + 0.07, plan.front - 0.24),
      v3(x, plan.frontMeters + 0.02, plan.front - 0.5),
    ];
    const normals = [
      v3(0, 0, 1),
      v3(0, 0.3, 1),
      v3(0, 0.1, 1),
      v3(0, 1, 0.8),
      v3(0, 1, 0),
      v3(0, 1, 0),
    ];
    stage('ties', () =>
      parts.add(
        'cloth',
        webbing(
          path,
          normals.map((n) => n.normalize()),
          0.06,
          0.009,
        ),
        PALETTE.webbing,
      ),
    );
  }
  if (isIce) stage('beam', () => addIceEave(site, plan, beamY, beamZ));
}

/** Mat and posts of the eave that keeps the sun off the ice. */
function addIceEave(site: Site, plan: HillPlan, beamY: number, beamZ: number): void {
  const { parts, windowX, form } = site;
  const [left, right] = [plan.left, plan.court + 0.12];
  // A mat of reeds closes the space below the rafters, but not where the air has to pass.
  parts.add(
    'hard',
    gridSurface(
      range(left, right, 24).map((x) => [
        v3(x, beamY + 0.245, plan.front + 0.02),
        v3(x, beamY + 0.32, plan.front - 0.42),
        v3(x, beamY + 0.42, plan.front - 0.9),
      ]),
    ),
    TINT.reedDark,
  );
  const small = form.smallWindow;
  const posts = [plan.left + 0.12, windowX - 1.37, windowX + 1.37, right - 0.12].filter(
    (x) => !small || Math.abs(x - small.center.x) > small.width / 2 + 0.12,
  );
  for (const x of posts) {
    bamboo(parts, v3(x, -0.05, beamZ), v3(x, beamY - 0.03, beamZ), 0.055);
    parts.add(
      'ice',
      iceBlock([0.34, 0.3, 0.34], v3(x, 0.08, beamZ), facing(v3(1, 0, 0.05)), site.random),
      TINT.ice,
    );
  }
}

/** Two walls that shelter the door from dust, cold, and glare, and a bench on their quiet side. */
function addPorchWalls(site: Site, kind: Masonry): void {
  const { parts, random } = site;
  const x = RIGHT + 0.42;
  wall(site, kind, {
    from: v3(x, 0, 1.92),
    to: v3(x, 0, 4.75),
    thick: 0.42,
    height: (u) => (u < 0.34 ? 2.62 : u < 0.62 ? 1.95 : u < 0.84 ? 1.25 : 0.72),
  });
  const low = 2.98;
  wall(site, kind, {
    from: v3(low, 0, 2.98),
    to: v3(low, 0, 4.7),
    thick: 0.34,
    height: (u) => (u < 0.72 ? 1.12 : 0.76),
  });
  // A coping keeps the edge from crumbling where everybody leans.
  if (kind === 'rammed') {
    wall(site, 'stones', {
      from: v3(low, 1.09, 2.96),
      to: v3(low, 1.09, 4.2),
      thick: 0.42,
      height: () => 0.1,
      sunk: 0,
    });
    wall(site, 'stones', {
      from: v3(x, 2.59, 1.9),
      to: v3(x, 2.59, 2.88),
      thick: 0.5,
      height: () => 0.11,
      sunk: 0,
    });
  } else {
    parts.add(
      'cloth',
      softBox([0.42, 0.05, 1.2], [low, 1.15, 3.58], 0.022, [0, 0, 0], 2),
      PALETTE.ballast,
    );
  }
  bench(
    site,
    kind,
    v3(low - 0.42, 0, 3.86),
    1.35,
    -Math.PI / 2,
    random() < 0.5 ? PALETTE.wool : PALETTE.ink,
  );
  // Painted stones, one for each child of the house, on the wall by the door.
  const paints = [PALETTE.wool, PALETTE.ink, PALETTE.accent, PALETTE.leaf, PALETTE.linen];
  const count = 3 + Math.floor(random() * 3);
  for (let i = 0; i < count; i += 1) {
    const size = 0.1 + 0.05 * random();
    parts.add(
      'hard',
      softBox(
        [size, size * 0.62, size * 0.8],
        [low + 0.02, 1.2 + size * 0.28, 3.12 + i * 0.2],
        0.03,
        [0, i, 0],
        2,
      ),
      paints[i]!,
    );
  }
}

/**
 * A step of the same make along the foot of the front. It holds the warmth of the floor, and the
 * sacks from the landing have disappeared behind it.
 */
function addPlinth(site: Site, kind: Masonry, plan: HillPlan): void {
  const { parts, between, random } = site;
  const [left, right] = [plan.left - 0.02, 2.82];
  const [line, top] = [2.92, kind === 'ice' ? 0.62 : 0.66];
  wall(site, kind === 'ice' ? 'ice' : 'stones', {
    from: v3(right, 0, line),
    to: v3(left, 0, line),
    thick: 0.34,
    height: () => top,
  });
  wall(site, kind === 'ice' ? 'ice' : 'stones', {
    from: v3(right - 0.15, 0, 2.2),
    to: v3(right - 0.15, 0, line),
    thick: 0.3,
    height: () => top,
  });
  parts.add(
    'ground',
    sheet(
      // Behind the stones it goes down to the ground, so that no gap between them shows a hollow.
      (x, z) =>
        z > line
          ? 0
          : top + 0.07 + 0.17 * smoothstep(2.75, 2.05, z) + 0.03 * Math.sin(x * 2.9 + z * 3),
      range(left, right - 0.05, 40),
      [...range(1.8, line - 0.02, 6), line + 0.02],
    ),
    PALETTE.linen,
  );
  // What people bring home from their walks.
  const { windowX } = site;
  for (const x of [windowX - 1.75, windowX + 1.62, windowX + 1.9, right - 0.5]) {
    if (x < left + 0.4 || x > right - 0.3 || random() < 0.2) continue;
    const size = between(0.16, 0.3);
    parts.add(
      'earth',
      stone(
        [size, size * between(0.7, 1.3), size * 0.8],
        v3(x, top + size * 0.35, 2.86),
        facing(v3(1, 0, x)),
        random,
        6,
      ),
      vary(random() < 0.5 ? TINT.earthPale : TINT.stoneDark, random, 0.2),
    );
  }
}

function addTerraces(site: Site, kind: Masonry, plan: HillPlan, heightAt: HeightAt): void {
  const { parts, random } = site;
  const isIce = kind === 'ice';
  // Steps of sacks or blocks across the steep end of the roof.
  for (const [i, z] of TERRACES.entries()) {
    for (let x = plan.left + 0.42 + i * 0.2; x < plan.court; x += 0.62) {
      const rise = terraceRise(site, plan, x);
      if (rise < 0.08) continue;
      const courses = Math.max(1, Math.round(rise / 0.24));
      const foot = heightAt(x, z + 0.16);
      for (let course = 0; course < courses; course += 1) {
        const y = foot - 0.06 + course * 0.22;
        const shift = course % 2 === 0 ? 0 : 0.3;
        if (isIce)
          parts.add(
            'ice',
            iceBlock([0.6, 0.23, 0.3], v3(x + shift, y + 0.11, z), facing(v3(1, 0, 0)), random),
            vary(TINT.ice, random, 0.06),
          );
        else
          sackAt(
            parts,
            v3(x + shift, y, z + 0.02),
            v3(1, 0, 0.04 * Math.sin(x * 9)),
            [0.68, 0.26, 0.36],
            vary(TINT.sack, random),
            x,
          );
      }
    }
  }
}

function addStones(
  { parts, random, between }: Site,
  kind: Masonry,
  plan: HillPlan,
  heightAt: HeightAt,
): void {
  // Stones that came up with the soil.
  for (let i = 0; i < 16; i += 1) {
    const [x, z] = [
      between(plan.left + 0.5, plan.court),
      between(plan.back + 0.4, plan.front - 0.5),
    ];
    const size = between(0.12, 0.34);
    if (kind !== 'ice')
      parts.add(
        'earth',
        stone(
          [size, size * 0.55, size * 0.8],
          v3(x, heightAt(x, z), z),
          facing(v3(1, 0.4, x)),
          random,
          6,
        ),
        vary(TINT.stone, random),
      );
  }
}

const hillPlan = ({ endX }: Site, isIce: boolean): HillPlan => ({
  left: endX - 1.32,
  back: -5.06,
  backMeters: 0.95,
  front: isIce ? 2.44 : 1.88,
  frontMeters: isIce ? 3.72 : 3.52,
  gap: isIce ? 0.22 : 0,
  court: 2.95,
});

/** The beam under the rim, for whoever props it while it is loaded. */
export function rimBeamOf(site: Site): { left: number; right: number; y: number; z: number } {
  const plan = hillPlan(site, false);
  const [y, z] = [plan.frontMeters - 0.56, plan.front + 0.17];
  return { left: plan.left, right: plan.court, y, z };
}

function buildHill(site: Site, kind: 'rammed' | 'ice'): void {
  const { endX } = site;
  const isIce = kind === 'ice';
  const plan = hillPlan(site, isIce);
  const heightAt = hillHeight(site, plan);
  const overCrate = { ...plan, front: 1.8, frontMeters: 3.62, gap: 0.1 };
  stage('hill', () =>
    addHill(site, plan, heightAt, { plan: overCrate, heightAt: hillHeight(site, overCrate) }),
  );
  stage('gable', () => addGable(site, kind, plan, heightAt));
  stage('rim', () => addRim(site, kind, plan));
  stage('terraces', () => addTerraces(site, kind, plan, heightAt));
  stage('stones', () => addStones(site, kind, plan, heightAt));
  // The wall along the back, and the one that keeps the radiator free.
  stage('wall', () =>
    wall(site, isIce ? 'ice' : 'stones', {
      from: v3(plan.court, 0, plan.back - 0.16),
      to: v3(plan.left, 0, plan.back - 0.16),
      thick: 0.42,
      height: (u) => plan.backMeters + 0.08 + 0.05 * Math.sin(u * 17),
    }),
  );
  stage('gable', () =>
    wall(site, kind, {
      from: v3(plan.court + 0.16, 0, -2.06),
      to: v3(plan.court + 0.16, 0, plan.back - 0.36),
      thick: 0.44,
      batter: 0.03,
      height: (u) => heightAt(plan.court, lerp(-2.06, plan.back, u)) + 0.1,
    }),
  );
  stage('plinth', () => addPlinth(site, kind, plan));
  stage('sleeve', () => addSleeve(site, heightAt));
  stage('pipes', () => {
    addVent(site, 1.6, -0.75, heightAt);
    addLightPipe(site, endX + 2.7, -0.9, heightAt);
  });
  stage('porch', () => addPorchWalls(site, kind));
}

export function buildBuried(site: Site, kind: 'rammed' | 'ice'): void {
  if (site.stage === 2) buildHill(site, kind);
  else stage('wall', () => (kind === 'rammed' ? buildFirstBank(site) : buildFirstBlocks(site)));
  stage('patches', () => addPatches(site, site.stage === 1 ? 2 : 5));
}
