/**
 * The lines in a shell of ice. It finds the same ones as `src/view/shell.ts` and computes them the
 * same way. What is said there about their causes holds here.
 */

import { BENDS, CLEAR_OF_LINES, CLEFTS, LINE, PATCHES, SWIMS_FROM } from '../shell.ts';
import { TURN } from './air.ts';
import { SCRAMBLE } from './craters.ts';

const number = (value: number): string => {
  const text = String(value);
  return /[.e]/.test(text) ? text : `${text}.0`;
};

export const SHELL = /* glsl */ `
${SCRAMBLE}
${TURN}
uniform vec4 uShell; // share of the lines, share of the places with a dome or a jumbled field, height of piles where stones weigh as much as here, radius of the still sea
uniform int uShellSeed;
uniform mat4 uCleft[${CLEFTS}]; // see Shell.numbers

struct Shell {
  float high; // above the still sea, in meters
  vec3 slope; // change of that height per meter along each axis of the planet
  float stain; // what has come up from below with the water, dark
  float fresh; // young, clean ice
  float blocks; // broken ice that lies as it was pushed out
  float fine; // 1 on the smooth ice of a band
};

const Shell NO_SHELL = Shell(0.0, vec3(0.0), 0.0, 0.0, 0.0, 0.0);

float bellAt(float x) {
  return exp(-x * x);
}
vec2 lotsOf(uint h) {
  return vec2(float(h & 65535u), float(h >> 16u)) / 65535.0;
}

/** The piece of a jumbled field: way to its edge, its lot, and where it came from. In widths of a piece. */
vec4 pieceAt(vec2 at, uint seed) {
  vec2 home = floor(at);
  float near = 9.0;
  float next = 9.0;
  vec2 a = vec2(0.0);
  vec2 b = vec2(0.0);
  vec2 own = vec2(0.0);
  for (int i = -1; i <= 1; i++)
    for (int j = -1; j <= 1; j++) {
      vec2 cell = home + vec2(i, j);
      uvec3 h = scramble(uvec3(uvec2(ivec2(cell) + 512), seed));
      vec2 to = cell + 0.05 + 0.9 * lotsOf(h.x) - at;
      float d = dot(to, to);
      if (d < near) { next = near; b = a; near = d; a = to; own = lotsOf(h.y); }
      else if (d < next) { next = d; b = to; }
    }
  vec2 way = b - a;
  float edge = 0.5 * dot(a + b, way) / max(length(way), 1e-5);
  float angle = (own.y - 0.5) * 1.5;
  float s = sin(angle);
  float c = cos(angle);
  return vec4(edge, own.x, a - vec2(c * a.x - s * a.y, s * a.x + c * a.y));
}

/** Domes and jumbled fields. In a field, \`p\` moves to where its piece came from. Returns the cover. */
float patchAt(inout vec3 p, float foot, inout Shell shell) {
  float size = uShell.w / ${number(PATCHES.across)};
  vec3 cell = floor(p / size);
  uvec3 h = scramble(uvec3(ivec3(cell) + 512 + ivec3(0, 0, uShellSeed)));
  vec2 third = lotsOf(h.z);
  if (third.x >= uShell.y) return 0.0;
  vec2 second = lotsOf(h.y);
  vec3 middle = (cell + 0.3 + 0.4 * vec3(lotsOf(h.x), second.x)) * size;
  float from = length(middle);
  if (abs(from - uShell.w) > ${number(PATCHES.off)} * size) return 0.0;
  vec3 up = middle / from;
  float reach = size * mix(${number(PATCHES.small)}, ${number(PATCHES.large)}, second.y);
  vec3 to = p - up * uShell.w;
  float uneven = 1.0 + 0.1 * sin(to.x * 5.0 / reach + 2.0 * sin(to.y * 4.0 / reach)) + 0.08 * sin(to.z * 9.0 / reach + 1.0);
  float far = length(to);
  float x = far / reach * uneven;
  if (x >= 1.0) return 0.0;
  if (third.y < 0.5) {
    float left = 1.0 - x * x;
    shell.high = 0.028 * reach * left * left * uShell.z;
    shell.slope = -0.028 * 4.0 * left * x * uShell.z * to / max(far, 1.0);
    shell.stain = 0.35 * left * left;
    return 0.0;
  }
  float inside = smoothstep(1.0, 0.93, x);
  vec3 e1 = normalize(cross(up, abs(up.y) < 0.8 ? vec3(0.0, 1.0, 0.0) : vec3(1.0, 0.0, 0.0)));
  vec3 e2 = cross(up, e1);
  float wide = clamp(reach * 0.21, 60.0, 300.0);
  vec2 at = vec2(dot(to, e1), dot(to, e2)) / wide;
  uint seed = h.x & 65535u;
  vec4 piece = pieceAt(at, seed);
  float soft = max(0.05, foot / wide);
  float whole = smoothstep(0.05, 0.05 + soft, piece.x) * (piece.y < ${number(PATCHES.sunk)} ? 0.0 : inside);
  float tall = 3.0 + 9.0 * piece.y;
  // Up the edge of a piece, away from the gap.
  float step = 0.02;
  vec2 rises = (vec2(pieceAt(at + vec2(step, 0.0), seed).x, pieceAt(at + vec2(0.0, step), seed).x) - piece.x) / step;
  float side = whole * (1.0 - whole) * 4.0;
  shell.high = (whole * tall - 5.0) * inside * uShell.z;
  shell.slope = (e1 * rises.x + e2 * rises.y) * side * min(tall / (soft * wide), 0.7);
  shell.blocks = 0.6 * inside * (1.0 - whole);
  shell.stain = inside * mix(0.75, 0.12, whole);
  shell.fresh = 0.5 * side;
  p += (e1 * piece.z + e2 * piece.w) * wide * inside;
  return inside * (1.0 - whole);
}

/** The shell at a place on the planet. \`foot\` is the size of the triangle or the pixel that asks. */
Shell shellAt(vec3 p, float foot) {
  Shell shell = NO_SHELL;
  if (uShell.x <= 0.0) return shell;
  vec3 up = normalize(p);
  float cover = patchAt(p, foot, shell);
  for (int i = 0; i < ${CLEFTS}; i++) {
    vec4 across = uCleft[i][0];
    vec4 along = uCleft[i][1];
    vec4 third = uCleft[i][2];
    vec4 sizes = uCleft[i][3];
    if (sizes.y < foot * 0.12) continue;
    float lean = dot(across.xyz, up);
    float slant = 1.0 - lean * lean;
    float open = smoothstep(0.12, 0.35, slant);
    if (open <= 0.0) continue;
    float b = dot(p, along.xyz);
    float t = dot(p, third.xyz);
    float k = 6.283185307 / across.w;
    float phase = along.w * 6.283185307;
    float bend = ${number(BENDS.far)} * sin(k * b / ${number(BENDS.farWay)} + 1.9 * sin(k * t / 4.1 + phase * 3.0) + phase * 5.0)
      + ${number(BENDS.near)} * sin(k * (b + 0.8 * t) / ${number(BENDS.nearWay)} + phase * 7.0);
    float s = dot(p, across.xyz) / across.w + bend + along.w;
    float cell = floor(s);
    uvec3 h = scramble(uvec3(uint(int(cell) + 4096), uint(third.w), 77u));
    vec2 one = lotsOf(h.x);
    vec2 two = lotsOf(h.y);
    float worn = fract(sizes.w);
    if (one.y >= floor(sizes.w) / 100.0) continue;
    float root = sqrt(slant);
    float far = (s - cell - 0.3 - 0.4 * one.x) * across.w / root;
    float goes = sin(k * b / 6.0 + two.x * 6.283185307) + sin(k * t / 4.7 + two.y * 6.283185307);
    float keep = smoothstep(-1.0, -0.2, goes) * open;
    if (keep <= 0.0) continue;
    float wide = mix(sizes.x, sizes.y, two.x * two.x) * (0.5 + 0.5 * keep)
      * (1.0 + 0.13 * sin(b / (1.9 * sizes.y) + 2.3 * sin(t / (4.3 * sizes.y)) + phase) + 0.1 * sin((b - t) / (5.3 * sizes.y) + 3.0 * sin(b / (7.7 * sizes.y))));
    float drawn = max(wide, foot);
    float thin = wide / drawn;
    float x = abs(far) / drawn;
    vec3 out_ = (across.xyz - up * lean) / root;
    float kind = two.y;
    if (x < 3.6) {
      float high;
      float falls;
      float hides;
      float stain;
      float fresh;
      float blocks = 0.0;
      float fine = 0.0;
      if (kind < 0.58) {
        float soft = ${number(LINE.soft)} + ${number(LINE.worn)} * worn;
        float u = (x - ${number(LINE.crest)}) / soft;
        float crest = bellAt(u);
        float trough = bellAt(x / ${number(LINE.trough)});
        high = crest - 0.4 * trough;
        falls = -2.0 * u / soft * crest + 0.8 * x / ${number(LINE.trough * LINE.trough)} * trough;
        hides = smoothstep(2.2, 1.3, x);
        stain = 0.8 * bellAt((x - 1.5) / 0.8) + 0.5 * trough;
        fresh = 0.7 * crest * crest + 0.3 * trough;
        blocks = crest;
      } else if (kind < 0.8) {
        float u = (x - 1.1) / 0.35;
        float crest = bellAt(u);
        float trough = bellAt(x / 0.5);
        high = 0.22 * crest - 0.6 * trough;
        falls = -0.44 * u / 0.35 * crest + 4.8 * x * trough;
        hides = smoothstep(1.7, 1.0, x);
        stain = 0.45 * bellAt(x / 0.8);
        fresh = trough;
      } else {
        fine = 1.0 - smoothstep(${number(LINE.band - 0.2)}, ${number(LINE.band + 0.15)}, x);
        high = fine * (0.16 + 0.07 * cos(9.0 * x));
        falls = -0.63 * sin(9.0 * x) * fine * thin;
        hides = fine;
        stain = (0.5 * one.x + 0.18 * cos(9.0 * x) * thin) * fine;
        fresh = 0.8 * fine;
      }
      float left = 1.0 - cover;
      float rise = wide * sizes.z * thin * keep;
      shell.high += rise * high * left;
      shell.slope += out_ * sign(far) * rise / drawn * falls * left;
      float shows = thin * keep;
      float young = 1.0 - worn;
      float under = 1.0 - hides * shows * left;
      shell.stain = shell.stain * under + stain * shows * young * left * (0.45 + 0.55 * one.x);
      shell.fresh = shell.fresh * under + fresh * shows * young * young * left;
      shell.blocks = max(shell.blocks * under, blocks * shows * left * (1.0 - 0.8 * worn));
      shell.fine = max(shell.fine * under, fine * shows * left);
      cover = max(cover, hides * keep * 0.9);
    }
    // What is older stands apart on both sides.
    float moved = sign(far) * exp(-abs(far) / (0.12 * across.w)) * keep * wide;
    p += (kind < 0.8 ? 1.4 * cross(up, out_) : -${number(LINE.band)} * out_) * moved;
  }
  return shell;
}

/** Nobody founds a town on a ridge, and ice that rests on the ground does not break with the tides. */
float shellShare(vec2 at, float sea) {
  return uShell.x * smoothstep(${number(CLEAR_OF_LINES[0])}, ${number(CLEAR_OF_LINES[1])}, length(at)) * smoothstep(0.0, -${number(SWIMS_FROM)}, sea);
}

/** How much broken ice of the shell lies at a place near the town. */
float blocksAt(vec2 at, float sea, float step) {
  float share = shellShare(at, sea);
  if (share <= 0.0) return 0.0;
  float y = sqrt(max(uShell.w * uShell.w - dot(at, at), 0.0));
  return share * shellAt(uTurn[0] * at.x + uTurn[1] * y + uTurn[2] * at.y, step).blocks;
}
`;
