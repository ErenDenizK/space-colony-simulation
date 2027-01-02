import { type Color, Vector3 } from 'three';
import { blend, PALETTE } from '../../kit/palette';
import { gridSurface, lerp, rod, smoothstep, softBox, turned } from '../../kit/shapes';
import { buildBerm } from './berm';
import { buildBlocks } from './blocks';
import { frontPosts } from './fly';
import {
  bamboo,
  brick,
  facing,
  iceBlock,
  sackAt,
  set,
  stone,
  TINT,
  toward,
  v3,
  vary,
} from './make';
import { addPatches } from './mending';
import {
  addFooting,
  addHill,
  addSkirt,
  BANK_METERS,
  type HeightAt,
  hillHeight,
  type HillPlan,
  range,
  sheet,
  terraceFoot,
  terraceRise,
  TERRACES,
} from './mound';
import { RIGHT, type Site } from './site';
import { addPorchFoot, addWay, CURTAIN_Z } from './porch-foot';
import { bench, type Masonry, plank, wall } from './walls';

/**
 * Worlds without enough air overhead. What the sky lets through is stopped by weight, so people
 * heap what the ground gives over their house: soil, or snow and sawn ice.
 */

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

/** The wall that holds the heap at the tall end. The bed under the ridge keeps its window. */
function addGable(site: Site, kind: Masonry, plan: HillPlan, heightAt: HeightAt): void {
  const { parts, endX } = site;
  const thick = kind === 'ice' ? 0.55 : 0.62;
  const middle = plan.left - thick / 2;
  // It ends flush with the low wall before the front.
  const [fromZ, toZ] = [plan.back - 0.3, plan.front + 0.28];
  const foot = plan.front + 0.3;
  wall(site, kind, {
    from: v3(middle, 0, fromZ),
    to: v3(middle, 0, toZ),
    thick,
    batter: 0.045,
    height: (share) => {
      // It rises in steps, as high as one filling of the form.
      const z = lerp(fromZ, toZ, share);
      const step = Math.floor((z - foot) / 0.62) * 0.62 + foot;
      const hill = heightAt(plan.left, Math.min(plan.front - 0.1, step + (z < 0 ? 0.62 : 0)));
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
  // Before the frame a pier carries the end of the beam. It keeps clear of the cloth: warm walls and
  // what is heaped around them never touch.
  wall(site, kind, {
    from: v3(endX - (kind === 'ice' ? 0.86 : 0.7), 0, plan.front - 0.26),
    to: v3(plan.left - 0.05, 0, plan.front - 0.26),
    thick: 0.46,
    height: () => BEAM_METERS - 0.14,
  });
}

/** Middle of the beam over the front. It clears the eave of the house by a hand. */
const BEAM_METERS = 2.98;
/** Half the height and half the width of the beam: four ribs of the hold, bolted together. */
const [BEAM_HIGH, BEAM_WIDE] = [0.19, 0.13];
/** Side of a post. */
const POST_METERS = 0.22;
/** What the front posts stand on: a low wall before the house and the stakes of its straps. */
const PLINTH_Z = 3.05;

/** Over soil it is filled up to the sill, and over ice it stays below the air under the floor. */
const plinthMeters = (kind: Masonry): number => (kind === 'ice' ? 0.5 : 0.78);

/** Upper side of the rafters, on which the heap lies. */
const bearing = (plan: HillPlan, z: number): number =>
  BEAM_METERS + BEAM_HIGH + 0.1 + 0.16 * (plan.front - z);

/**
 * What carries the heap over the front, for everybody to see: posts on a low wall, a beam from the
 * ribs of the hold on top of them, rafters across the beam whose ends look out, a mat, and on that
 * mat the rim that keeps the heap from running off.
 */
function addFrontFrame(site: Site, kind: Masonry, plan: HillPlan): void {
  const { parts, random } = site;
  const isIce = kind === 'ice';
  const [left, right] = [plan.left, plan.court + 0.02];
  const z = PLINTH_Z - 0.02;
  const paint = PALETTE.shell;
  const y = BEAM_METERS;
  parts.add(
    'hard',
    softBox([right - left + 0.1, BEAM_HIGH * 2, BEAM_WIDE * 2], [(left + right) / 2, y, z], 0.02),
    paint,
  );
  // The flanges of the ribs catch the light, so that the beam reads as steel and not as a board.
  for (const side of [-1, 1])
    parts.add(
      'hard',
      softBox(
        [right - left + 0.1, 0.035, BEAM_WIDE * 2 + 0.07],
        [(left + right) / 2, y + side * BEAM_HIGH, z],
        0,
      ),
      PALETTE.shellInside,
    );
  for (const x of frontPosts(site, site.endX + 0.12, right - 0.1)) {
    const foot = plinthMeters(kind);
    // In three lengths. Its light is measured at corners, and those at both ends lie in the dark.
    const joints = [foot, foot + 0.16, y - 0.95, y - BEAM_HIGH];
    for (const [i, low] of joints.slice(0, -1).entries()) {
      const high = joints[i + 1]!;
      const size: [number, number, number] = [POST_METERS, high - low, POST_METERS];
      parts.add('hard', softBox(size, [x, (low + high) / 2, z], 0), paint);
    }
    // A wide shoe below and a saddle above hand the load on.
    parts.add('hard', softBox([0.46, 0.09, 0.4], [x, foot + 0.03, z], 0), PALETTE.fitting);
    parts.add('hard', softBox([0.5, 0.1, 0.3], [x, y - BEAM_HIGH - 0.05, z], 0), PALETTE.fitting);
    for (const side of [-1, 1]) {
      if (x + side * 0.62 > right || x + side * 0.62 < left) continue;
      parts.add(
        'hard',
        rod(
          v3(x + side * 0.08, y - 0.78, z),
          v3(x + side * 0.58, y - BEAM_HIGH - 0.03, z),
          0.048,
          6,
        ),
        PALETTE.shellInside,
      );
    }
  }
  const count = Math.round((right - left) / 0.62);
  for (let i = 0; i <= count; i += 1) {
    const x = lerp(left + 0.1, right - 0.1, i / count);
    const out = z + 0.32 + 0.07 * random();
    bamboo(
      parts,
      v3(x, bearing(plan, out) - 0.055, out),
      v3(x, bearing(plan, 1.5) - 0.055, 1.5),
      0.052,
      { tint: TINT.bambooOld, knotMeters: 0.7 },
    );
  }
  // Seen from below: the mat on the rafters.
  parts.add(
    'hard',
    toward(
      gridSurface(
        range(left, right, 12).map((x) =>
          [plan.front + 0.08, 2.2, 1.45].map((at) => v3(x, bearing(plan, at) + 0.005, at)),
        ),
      ),
      v3(0, -1, 0),
    ),
    TINT.reedDark,
  );
  const rim = plan.front + (isIce ? 0.02 : 0);
  const base = bearing(plan, rim) + 0.012;
  const masonry = isIce ? 'ice' : 'bricks';
  wall(site, masonry, {
    from: v3(right, base, rim),
    to: v3(left, base, rim),
    thick: 0.36,
    height: () => plan.frontMeters - base + (isIce ? 0.03 : 0.04),
    sunk: 0,
  });
  if (!isIce) addRimEdge(site, plan, rim, base);
  // Where the heap steps back beside the door, a short return holds it.
  wall(site, masonry, {
    from: v3(right - 0.02, base, 1.9),
    to: v3(right - 0.02, base, rim - 0.18),
    thick: 0.32,
    height: () => plan.frontMeters - base + 0.06,
    sunk: 0,
  });
}

/**
 * What keeps the rim in its place: a board on the ends of the rafters before its lowest course, and a
 * course on top that lies across the others. A few bricks wait there for the next repair.
 */
function addRimEdge(site: Site, plan: HillPlan, rim: number, base: number): void {
  const { parts, random, between } = site;
  const [left, right] = [plan.left, plan.court + 0.02];
  plank(
    site,
    v3((left + right) / 2, base + 0.03, rim + 0.215),
    [right - left + 0.06, 0.13, 0.05],
    0,
    TINT.bambooOld,
  );
  const top = plan.frontMeters + 0.04;
  const turn = facing(v3(1, 0, 0));
  const count = Math.round((right - left) / 0.42);
  const size = (right - left) / count;
  const tint = (): Color => vary(blend(TINT.earth, TINT.earthPale, 0.55), random, 0.07);
  for (let i = 0; i < count; i += 1)
    parts.add(
      'earth',
      brick(
        [size - 0.012, 0.085, 0.45],
        v3(left + (i + 0.5) * size, top + 0.042, rim + 0.01),
        turn,
      ),
      tint(),
    );
  const pile = lerp(left, right, between(0.66, 0.74));
  for (const [x, level, angle] of [
    [0, 0, 0.1],
    [0.43, 0, -0.16],
    [0.2, 1, 0.3],
    [-2.3, 0, 0.5],
  ] as const)
    parts.add(
      'earth',
      brick(
        [0.36, 0.13, 0.2],
        v3(pile + x, top + 0.15 + level * 0.13, rim - 0.02),
        facing(v3(Math.cos(angle), 0, Math.sin(angle))),
      ),
      tint(),
    );
}

/**
 * The heap ends in a wall on the edge of the crate, whose steel carries it. The lock behind the door
 * stays bare, because nobody spends more than minutes there, and nothing weighs on its hood.
 */
function addEndWall(site: Site, kind: Masonry, plan: HillPlan, heightAt: HeightAt): void {
  const x = plan.court + 0.31;
  const [low, back, front] = [3.06, -2.0, 1.94];
  wall(site, kind === 'ice' ? 'ice' : 'bricks', {
    coarse: 1.35,
    from: v3(x, low, back),
    to: v3(x, low, front),
    thick: 0.42,
    // It ends level. What the ridge has more than that slopes off behind it.
    height: (u) =>
      Math.min(heightAt(plan.court, lerp(back, front, u)), heightAt(plan.court, 0.9)) - low + 0.08,
    sunk: 0,
  });
}

/** Height of the tall wall beside the door. */
const PORCH_METERS = 2.62;

/** Two walls that shelter the door from dust, cold, and glare, and a bench on their quiet side. */
function addPorchWalls(site: Site, kind: Masonry): void {
  const { parts, random } = site;
  const x = RIGHT + 0.42;
  wall(site, kind, {
    from: v3(x, 0, 1.92),
    to: v3(x, 0, 4.75),
    thick: 0.42,
    // It is tall as far as the beam over the way in, which it carries.
    height: (u) => (u < 0.73 ? PORCH_METERS : u < 0.87 ? 1.25 : 0.72),
  });
  const low = 2.98;
  wall(site, kind, {
    from: v3(low, 0, 2.98),
    to: v3(low, 0, 4.7),
    thick: 0.34,
    height: (u) => (u < 0.72 ? 1.12 : 0.76),
  });
  addFooting(parts, v3(x, 0, 1.92), v3(x, 0, 4.75), 0.42);
  addFooting(parts, v3(low, 0, 2.98), v3(low, 0, 4.7), 0.34);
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
      to: v3(x, 2.59, CURTAIN_Z + 0.24),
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
  addWay(site, kind, {
    from: v3(low, kind === 'rammed' ? 1.18 : 1.1, CURTAIN_Z),
    to: v3(x, PORCH_METERS + (kind === 'rammed' ? 0.07 : 0), CURTAIN_Z),
  });
  // Painted stones, one for each child of the house, on the wall by the door.
  const paints = [PALETTE.wool, PALETTE.ink, PALETTE.accent, PALETTE.leaf, PALETTE.linen];
  const count = 3 + Math.floor(random() * 3);
  for (let i = 0; i < count; i += 1) {
    const size = 0.1 + 0.05 * random();
    parts.add(
      'hard',
      softBox(
        [size, size * 0.62, size * 0.8],
        [low + 0.02, 1.2 + size * 0.28, 3.05 + i * 0.13],
        0.03,
        [0, i, 0],
        2,
      ),
      paints[i]!,
    );
  }
}

/**
 * The low wall before the front, on which the posts stand. Over soil the space behind it was filled,
 * and holds the warmth of the floor. Over ice it stays open, so that the cold can pass below the house.
 */
function addPlinth(site: Site, kind: Masonry, plan: HillPlan): void {
  const { parts, between, random } = site;
  const [left, right] = [plan.left - 0.02, 2.86];
  const [line, top] = [PLINTH_Z, plinthMeters(kind)];
  const isIce = kind === 'ice';
  wall(site, isIce ? 'ice' : 'stones', {
    from: v3(right, 0, line),
    to: v3(left, 0, line),
    thick: 0.36,
    height: () => top,
  });
  if (!isIce) {
    wall(site, 'stones', {
      from: v3(right - 0.15, 0, 2.3),
      to: v3(right - 0.15, 0, line - 0.2),
      thick: 0.3,
      height: () => top,
    });
    parts.add(
      'ground',
      sheet(
        (x, z) => top - 0.03 + 0.1 * smoothstep(2.75, 2.05, z) + 0.02 * Math.sin(x * 2.9 + z * 3),
        range(left, right - 0.05, 16),
        [2.0, 2.3, 2.6, line - 0.12],
      ),
      PALETTE.linen,
    );
  }
  // What people bring home from their walks.
  const { windowX } = site;
  for (const x of [windowX - 1.95, windowX + 1.9, windowX + 2.2, right - 0.6]) {
    if (x < left + 0.4 || x > right - 0.3 || random() < 0.2) continue;
    const size = between(0.16, 0.3);
    parts.add(
      'earth',
      stone(
        [size, size * between(0.7, 1.3), size * 0.8],
        v3(x, top + size * 0.35, line),
        facing(v3(1, 0, x)),
        random,
        6,
      ),
      vary(random() < 0.5 ? TINT.earthPale : TINT.stoneDark, random, 0.2),
    );
  }
}

/**
 * Steps across the heap over the front. Each runs level from the wall at the tall end to the place
 * where the heap has sunk to its height: a course or two of sacks or blocks behind a pole on stakes.
 */
function addTerraces(site: Site, kind: Masonry, plan: HillPlan): void {
  const { parts, random } = site;
  const course = 0.21;
  for (const [step, z] of TERRACES.entries()) {
    const foot = terraceFoot(plan, step);
    let end = plan.left;
    for (let level = 0; level < 2; level += 1) {
      const size = kind === 'ice' ? 0.66 : 0.62;
      for (let x = plan.left + size * (level === 0 ? 0.5 : 0.25); x < plan.court; x += size) {
        if (terraceRise(site, plan, step, x) < (level + 0.55) * course) break;
        end = Math.max(end, x + size / 2);
        const at = v3(x, foot - 0.03 + level * course, z + 0.03 - 0.06 * level);
        if (kind === 'ice')
          parts.add(
            'ice',
            iceBlock(
              [size - 0.015, course + 0.02, 0.32],
              at.setY(at.y + course / 2 + 0.02),
              facing(v3(1, 0, 0)),
              random,
            ),
            vary(TINT.ice, random, 0.06),
          );
        else
          sackAt(
            parts,
            at,
            v3(1, 0, 0.04 * Math.sin(x * 9)),
            [0.71, 0.27, 0.38],
            vary(TINT.sack, random),
            x,
          );
      }
    }
    // The pole takes the push of the lowest course. One end sits in the wall, and one in the heap.
    const pole = v3(0, foot + 0.06, z + 0.25);
    bamboo(parts, pole.clone().setX(plan.left - 0.1), pole.clone().setX(end + 0.12), 0.05, {
      tint: TINT.bambooOld,
      knotMeters: 1,
    });
    const stakes = Math.max(1, Math.round((end - plan.left) / 0.95));
    for (let i = 1; i <= stakes; i += 1) {
      const x = lerp(plan.left, end, i / stakes);
      parts.add(
        'hard',
        rod(v3(x, foot - 0.25, z + 0.32), v3(x, foot + 0.24, z + 0.32), 0.032, 6),
        TINT.bamboo,
      );
    }
  }
}

function buildHill(site: Site, kind: 'rammed' | 'ice'): void {
  const { parts, endX, household, random, between } = site;
  const isIce = kind === 'ice';
  const plan: HillPlan = {
    left: endX - 1.32,
    back: -5.06,
    // Where the eave at the back is propped up high, the heap has to be higher there too.
    backMeters: household.raised ? 1.7 : 0.95,
    front: 2.96,
    frontMeters: 3.78,
    gap: isIce ? 0.22 : 0.05,
    court: 2.95,
  };
  const heightAt = hillHeight(site, plan);
  addHill(site, plan, heightAt);
  addGable(site, kind, plan, heightAt);
  addFrontFrame(site, kind, plan);
  addEndWall(site, kind, plan, heightAt);
  addTerraces(site, kind, plan);
  // Stones that came up with the soil.
  for (let i = 0; i < 10; i += 1) {
    const [x, z] = [
      between(plan.left + 0.5, plan.court),
      between(plan.back + 0.4, plan.front - 0.5),
    ];
    const size = between(0.12, 0.34);
    if (!isIce)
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
  // The wall along the back, and the one that keeps the radiator free.
  wall(site, isIce ? 'ice' : 'stones', {
    from: v3(plan.court, 0, plan.back - 0.16),
    to: v3(plan.left, 0, plan.back - 0.16),
    thick: 0.42,
    coarse: household.raised ? 1.9 : 1.65,
    height: (u) => plan.backMeters + 0.08 + (isIce ? 0 : 0.05 * Math.sin(u * 17)),
  });
  // Soil and snow against the foot of all walls, down to wherever the ground lies.
  const banked = [
    v3(plan.court + 0.4, 0, plan.back - 0.38),
    v3(plan.left - 0.72, 0, plan.back - 0.38),
    v3(plan.left - 0.72, 0, PLINTH_Z + 0.2),
    v3(2.76, 0, PLINTH_Z + 0.2),
  ];
  // The wind brings snow anyway, and nobody wants it before the window.
  addSkirt(parts, banked, isIce ? 0.42 : BANK_METERS);
  wall(site, kind, {
    from: v3(plan.court + 0.16, 0, -2.06),
    to: v3(plan.court + 0.16, 0, plan.back - 0.36),
    thick: 0.44,
    batter: 0.03,
    height: (u) => heightAt(plan.court, lerp(-2.06, plan.back, u)) + 0.1,
  });
  addPlinth(site, kind, plan);
  addSleeve(site, heightAt);
  addVent(site, 1.6, -0.75, heightAt);
  addLightPipe(site, endX + 2.7, -0.9, heightAt);
  addPorchWalls(site, kind);
  addPorchFoot(site, kind);
}

export function buildBuried(site: Site, kind: 'rammed' | 'ice'): void {
  if (site.stage === 2) buildHill(site, kind);
  else if (kind === 'rammed') buildBerm(site);
  else buildBlocks(site);
  addPatches(site, site.stage === 1 ? 2 : 5);
}
