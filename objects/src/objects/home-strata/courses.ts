import { blend, shade } from '../../kit/palette';
import { clamp01 } from '../../kit/shapes';
import type { BornForm, Colors, Form } from './form';
import type { Hole } from './openings';
import { type Course, DEPTH, type Wall, wobble } from './wall';

/** Highest place of a wall. */
function highestOf({ shape: { crest, from, to } }: Wall): number {
  let most = 0;
  for (let s = from; s <= to; s += 0.2) most = Math.max(most, crest(s));
  return most;
}

/** Lifts as the wind and the hands left them: thick and thin, a little uneven, never repeated. */
function lifts(wall: Wall, colors: Colors): Course[] {
  const high = highestOf(wall);
  const pattern: [thick: number, tone: number][] = [
    [0.34, 1],
    [0.2, 2],
    [0.09, 0],
    [0.3, 3],
    [0.24, 2],
    [0.07, 4],
    [0.36, 1],
    [0.13, 3],
    [0.25, 2],
    [0.1, 0],
    [0.32, 3],
    [0.06, 4],
    [0.22, 1],
    [0.34, 2],
    [0.15, 0],
    [0.28, 3],
    [0.2, 1],
    [0.08, 4],
    [0.3, 2],
    [0.26, 1],
    [0.12, 3],
    [0.3, 2],
    [0.2, 0],
    [0.3, 3],
  ];
  const courses: Course[] = [];
  let y = DEPTH;
  for (let i = -1; y < high + 0.1; i += 1) {
    // The first lift fills the trench and ends a hand below the ground.
    const [thick, tone] = i < 0 ? [-0.12 - DEPTH, 2] : pattern[i % pattern.length]!;
    const [low, up] = [y, y + thick];
    // A lift bows a little where the basket was emptied. The foot is level.
    const bow =
      (at: number) =>
      (s: number): number =>
        at +
        0.05 * clamp01(at / 0.8) * wobble(s * 0.5, Math.floor(at * 2) * 0.35) +
        0.03 * clamp01(at) * Math.sin(s * 0.35);
    courses.push({
      low: bow(low),
      high: bow(up),
      color: (s, at) => shade(colors.strata[tone]!, 1 + 0.07 * wobble(s * 0.8 + i * 3, at)),
      proud: tone === 4 ? 0.012 : tone === 0 ? -0.006 : 0.004 * Math.sin(i * 2.4),
    });
    y = up;
  }
  return courses;
}

/**
 * Lifts between boards. A lift is as high as the board, more or less, and holds four or five thin
 * layers that the rammer left, each as thick as the basket was full. They come from one pit, so their
 * color hardly differs, and they sag where a wall was still wet when the next lift came.
 */
function rammed(wall: Wall, colors: Colors): Course[] {
  const high = highestOf(wall);
  const { strata } = colors;
  const boards = [0.78, 0.58, 0.84, 0.62, 0.74, 0.55, 0.8, 0.6, 0.7, 0.58];
  const shares = [
    [0.27, 0.16, 0.31, 0.26],
    [0.18, 0.34, 0.2, 0.28],
    [0.3, 0.13, 0.22, 0.35],
    [0.24, 0.29, 0.12, 0.35],
  ];
  const sagged = (y: number): ((s: number) => number) => {
    const row = Math.round(y * 50) / 50;
    return (s) =>
      y +
      clamp01(y / 0.6) *
        (0.075 * wobble(s * 0.6, row * 0.5) - 0.1 * Math.exp(-(((s - 2.6) / 2.2) ** 2)));
  };
  // The boards were straight, so a joint between two lifts is too. A layer between them ends where the
  // foot of the rammer came down, a finger higher here and lower there. No plank looks like that.
  const tamped = (y: number): ((s: number) => number) => {
    const line = sagged(y);
    return (s) => line(s) + 0.02 * wobble(s * 3.1, y * 17) + 0.014 * wobble(s * 6.7, y * 29);
  };
  const courses: Course[] = [];
  let y = DEPTH;
  [-0.12 - DEPTH, ...boards].forEach((board, lift) => {
    if (y > high + 0.2) return;
    shares[lift % shares.length]!.forEach((share, i, all) => {
      const [low, up] = [y, y + board * share];
      const tone = strata[[2, 3, 2, 1][(lift * 3 + i) % 4]!]!;
      const own = shade(blend(strata[2]!, tone, 0.62), lift < 2 ? 1.04 : 1.2);
      courses.push({
        low: i === 0 ? sagged(low) : tamped(low),
        high: i === all.length - 1 ? sagged(up) : tamped(up),
        color: (s, at) => shade(own, 1 + 0.07 * wobble(s * 0.7 + i * 2 + lift, at * 1.4)),
        proud: 0.011 * Math.sin(lift * 2.6 + 0.6) + 0.003 * Math.sin(i * 2.1),
        // Layers only change their color. Between two lifts there is the joint of the boards.
        seam: [i === 0 ? 1.3 : 0, i === all.length - 1 ? 1.3 : 0],
      });
      y = up;
    });
  });
  return courses;
}

/** Distance from the edge of an opening, in meters. Below 0 it is inside. */
const beside = (hole: Hole, s: number, y: number): number => {
  const [u, v] = [Math.abs(s - hole.s) / hole.a, Math.abs(y - hole.y) / hole.b];
  const share = (u ** hole.power + v ** hole.power) ** (1 / hole.power);
  // From the middle to this place, less the part of the way that lies in the opening.
  return Math.hypot(s - hole.s, y - hole.y) * (1 - 1 / Math.max(1e-6, share));
};

/** Light that comes through a wall of ice: from its openings, and from the room behind it. */
interface Glow {
  openings: readonly (readonly [hole: Hole, light: number, reach: number])[];
  light: (s: number, y: number) => number;
}

function glowOf(
  openings: Glow['openings'],
  room: (s: number, y: number) => number = () => 0,
): Glow {
  return {
    openings,
    light: (s, y) =>
      clamp01(
        room(s, y) +
          openings.reduce(
            (sum, [hole, strength, reach]) =>
              sum + strength * Math.exp(-Math.max(0, beside(hole, s, y)) / reach),
            0,
          ),
      ),
  };
}

function frontGlow({ floor, ceiling, mouths, door }: Form): Glow {
  const [window, ...small] = mouths as [Hole, ...Hole[]];
  const middle = (floor + ceiling) / 2;
  return glowOf(
    [[window, 0.85, 0.62], ...small.map((hole) => [hole, 0.42, 0.34] as const), [door, 0.34, 0.4]],
    (s, y) =>
      0.16 *
      Math.exp(-(((s + 0.5) / 2.8) ** 2)) *
      Math.exp(-(((y - middle) / ((ceiling - floor) * 0.7)) ** 2)),
  );
}

/**
 * Sawn ice. Every course climbs a little and leans in, with blocks that get smaller toward the top,
 * as with a dome of snow. All blocks are nearly of one tone. What differs is how far the light has to
 * come: it fades evenly with the way through the ice.
 */
function blocks(wall: Wall, colors: Colors, { openings, light }: Glow): Course[] {
  const { from, to } = wall.shape;
  const high = highestOf(wall);
  const luck = (n: number, row: number): number => {
    const v = Math.sin(n * 12.9898 + row * 78.233) * 43758.5453;
    return v - Math.floor(v);
  };
  const melt = (s: number, y: number): number =>
    openings.reduce(
      (most, [hole]) => Math.max(most, Math.exp(-Math.max(0, beside(hole, s, y) - 0.06) / 0.16)),
      0,
    );
  const courses: Course[] = [];
  let y = DEPTH - 0.4;
  for (let i = 0; y < high + 0.35; i += 1) {
    const step = Math.max(0, i - 2);
    const thick = Math.max(0.25, 0.56 * 0.93 ** step);
    const length = Math.max(0.6, 1.3 * 0.94 ** step);
    const joints: number[] = [];
    let s = from - length * luck(0, i);
    for (let piece = 0; s < to; piece += 1) {
      s += length * (0.8 + 0.4 * luck(piece + 9, i));
      if (s > from + 0.2) joints.push(s);
    }
    const edge =
      (at: number) =>
      (along: number): number =>
        at + 0.034 * along + 0.03 * Math.sin(along * 0.5 + 1) * clamp01(at);
    courses.push({
      low: edge(y),
      high: edge(y + thick),
      joints,
      color: (at, up, n) => {
        // Old snow in the block makes it paler. Where the wall is thick, near the ground, it is bluer.
        const depth = clamp01(1 - up / 2.6);
        const base = blend(colors.ice[2]!, colors.ice[4]!, 0.55 * depth);
        const snow = 0.12 + 0.2 * luck(n + 31, i) + 0.1 * wobble(at * 1.3, up * 2.1);
        return blend(base, colors.ice[3]!, clamp01(snow + 0.25 * melt(at, up)));
      },
      glow: (at, up, n) => clamp01(light(at, up) * (0.92 + 0.16 * luck(n + 50, i))),
      proud: 0.008 * (luck(i, 3) - 0.5),
      melt,
    });
    y += thick;
  }
  return courses;
}

export function coursesOf(form: Form, colors: Colors): Course[] {
  const { about, wall } = form;
  if (about.isIce) return blocks(wall, colors, frontGlow(form));
  return about.isBorn ? lifts(wall, colors) : rammed(wall, colors);
}

/** The wall that holds the land back behind a house of the born. */
export const backCourses = ({ about, back, niche }: BornForm, colors: Colors): Course[] =>
  about.isIce ? blocks(back, colors, glowOf([[niche, 0.7, 0.45]])) : lifts(back, colors);

/**
 * The earth or ice behind the faces. Where the edge of an opening crosses the line between two courses
 * a chip of the face is missing, and at night the lamps would shine through it. Its own lines are
 * level, so they hardly ever meet those in front.
 */
export function coreOf(form: Form, colors: Colors): Course[] {
  const { isIce } = form.about;
  const tone = isIce ? colors.ice[2]! : shade(colors.strata[2]!, 0.7);
  const thick = 0.47;
  const { light } = frontGlow(form);
  const low = (i: number): number => DEPTH - 0.02 + i * thick;
  return Array.from({ length: Math.ceil((highestOf(form.wall) + 1.4) / thick) }, (_, i) => ({
    low: () => low(i),
    high: () => low(i + 1),
    color: () => tone,
    ...(isIce && { glow: light }),
    proud: -0.05,
    seam: [0, 0] as const,
  }));
}
