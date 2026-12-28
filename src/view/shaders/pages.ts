/**
 * The skin of the land, drawn once and kept.
 *
 * The ground is cut into square pages. Each is the shader of the ground, run once from straight
 * above for a small square and kept in one layer of an image. There are pages of many widths, each
 * twice as wide as the next finer one, and a pixel reads those whose texels are as large as itself.
 * So the land costs a pixel a few reads from every height, and what is drawn into the pages may
 * take its time. `pages.ts` decides which ones are there, and `ground-pages.ts` draws them.
 */

import { FEEL, RUNNELS } from './floor.ts';

/** Texels along a page that belong to it alone. */
export const PAGE_TEXELS = 128;
/** Texels on each side that repeat what lies beside it, for the filter. */
export const PAGE_GUTTER = 6;
export const PAGE_SIDE = PAGE_TEXELS + 2 * PAGE_GUTTER;
/** Width of a texel in the finest pages, in meters. */
export const FINEST_TEXEL = 0.01;
/** Widths of pages. The widest ones hold a planet in four. */
export const PAGE_LEVELS = 18;
/** Cells along each side of the table, for each level. The table repeats beyond them. */
export const TABLE_SIDE = 64;
/** Texels around a page that its relief is drawn for, because hollows and shadows look farther. */
export const SKETCH_MARGIN = 32;
/** Reliefs that are drawn at once, before the pages that need them. As many layers for the color follow. */
export const SKETCHES = 8;
export const SKETCH_SIDE = PAGE_TEXELS + 2 * SKETCH_MARGIN;
/** Longest pixel, in widths, that is read sharp. The graphics card takes as many samples along it. */
export const PAGE_STRETCH = 8;
/** Pixels in a radian of the eye that a page is drawn for. Only what fades with distance needs it. */
export const PAGE_RADIAN = 2000;
/** From this width of a texel on, the relief of the floor has faded to nothing, in meters. */
export const SKETCHED_TO = 5;

/** Where a place lies on the map that the pages are cut from. Needs `uCenter`. */
export const ON_MAP = /* glsl */ `
/**
 * Around the town, x and z. Farther out, the map keeps every area, so it holds the whole planet and
 * no page is wasted: only on the far side do things look bent on it.
 */
vec2 onMap(vec3 p) {
  float up = normalize(p - uCenter).y;
  return p.xz * mix(1.0, sqrt(2.0 / max(1.0 + up, 1e-6)), smoothstep(0.004, 0.04, 1.0 - up));
}
`;

/** A vector turned with the ground, so that up is the second axis, and back. */
export const LEVELED = /* glsl */ `
vec3 leveled(vec3 v, vec3 up) {
  vec3 both = up + vec3(0.0, 1.0, 0.0);
  return v - both * dot(both, v) / max(1.0 + up.y, 1e-4) + vec3(0.0, 2.0 * dot(up, v), 0.0);
}
vec3 unleveled(vec3 v, vec3 up) {
  vec3 both = up + vec3(0.0, 1.0, 0.0);
  return v - both * dot(both, v) / max(1.0 + up.y, 1e-4) + up * (2.0 * v.y);
}
`;

export const PAGE_VERTEX = /* glsl */ `
precision highp float;
uniform vec3 uCenter;
uniform vec4 uPage; // middle on the map, half its width with what lies around it, and width of a texel, in meters
in vec3 position;
in vec3 normal;
in vec4 ground;
in vec4 cover;
in float sea;
in float hole;
out vec3 vPosition;
out vec3 vNormal;
out vec2 vMap;
centroid out vec4 vGround;
centroid out vec4 vCover;
out float vSea;
centroid out float vHole;
#ifdef SEA
out float vLift;
#endif
${ON_MAP}
void main() {
  vPosition = position;
  vNormal = normal;
  vGround = ground;
  vCover = cover;
  vSea = sea;
  vHole = hole;
#ifdef SEA
  vLift = 0.0;
#endif
  vMap = onMap(position);
  gl_Position = vec4((vMap - uPage.xy) / uPage.z, 0.0, 1.0);
}
`;

/**
 * The shape of the ground in four numbers of eight bits. Most ground is nearly level, and a low star shows
 * the smallest slope there. So the numbers lie closer to each other around level ground than on walls.
 */
const SHAPE = /* glsl */ `
/** A direction on level ground, and back. Goes with its third power, so that it is quick to read. */
vec2 packedSlope(vec2 n) {
  vec2 x = 7.95495 * n;
  vec2 root = pow(x + sqrt(x * x + 1.0), vec2(1.0 / 3.0));
  return 0.5 + 0.235705 * (root - 1.0 / root);
}
vec2 slopeOf(vec2 packed) {
  vec2 c = packed * 2.0 - 1.0;
  vec2 n = c * (0.4 + 0.6 * c * c);
  // As a rise, which is what lies between two texels.
  return -n / sqrt(max(1.0 - dot(n, n), 0.0025));
}
/** How steeply one has to look up, from half a meter down on each meter to straight up. */
float climbOf(float packed) { return 1.0 / max(1.0 - packed, 0.004) - 1.5; }
/** A little more light than on a plain reaches what stands out of it. */
const float OPEN = 1.1;
vec4 packedShape(vec2 n, float open, float climb) { return vec4(packedSlope(n), open / OPEN, (climb + 0.5) / (climb + 1.5)); }
`;

/**
 * The shader of the ground, for a page. It writes the shape as it works with it, and here that is packed
 * into eight bits.
 *
 * Eight bits show steps in a smooth plain, unless chance decides where one ends. That chance must have no
 * pattern: near the eye a texel is wider than a pixel, and smooth snow looked like woven cloth. It goes by the
 * place, so a page has the same grain each time it is drawn, and neighbors agree where they overlap.
 */
export const packedPage = (ground: string): string => /* glsl */ `
#define main drawSkin
${ground}
#undef main
/** Four numbers from -0.5 to 0.5, others for each texel. */
vec4 anyChance(ivec2 texel) {
  uvec4 h = uvec4(uint(texel.x), uint(texel.y), uint(texel.x + 7919), uint(texel.y + 104729));
  h = h * 1664525u + 1013904223u;
  h += h.yzwx * h.wxyz;
  h ^= h >> 16u;
  h += h.yzwx * h.wxyz;
  h ^= h >> 16u;
  return vec4(h & 65535u) / 65535.0 - 0.5;
}
void main() {
  drawSkin();
  ivec2 texel = ivec2(floor(vMap / uPage.w));
  // drawSkin has rounded the color by a regular pattern, which this takes back.
  float regular = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))) - 0.5;
  outColor += (anyChance(texel + 4099) - regular) / 255.0;
  vec4 shape = outShape;
  vec2 n = -shape.xy / sqrt(1.0 + dot(shape.xy, shape.xy));
  outShape = packedShape(n, shape.z, shape.w) + anyChance(texel) / 255.0;
}
`;

/** Stands in for `ON_FLOOR` while a page is drawn: the relief of just this page. */
export const ON_SKETCH = /* glsl */ `
${LEVELED}
${SHAPE}
${FEEL}
${RUNNELS}
uniform highp sampler2DArray uSketch;
uniform float uSketchLayer;
uniform vec4 uPage;
uniform vec4 uShadeFrom; // a lamp that the ground is shaded from in place of the star, and whether there is one
in vec2 vMap;
/** Reads the relief at a place on the map, as wide as dx and dy say. */
vec4 floorAt(vec2 at, vec2 dx, vec2 dy) {
  vec2 q = (at - uPage.xy) / (uPage.w * ${SKETCH_SIDE.toFixed(1)}) + 0.5;
  float wide = max(length(dx), length(dy)) / uPage.w;
  return textureLod(uSketch, vec3(q, uSketchLayer), log2(max(wide, 1.0)));
}
float floorTexel(vec2 at) { return uPage.w; }
/** How much of the relief there is, from 0 to 1. */
float floorShare(vec2 at) { return 1.0 - smoothstep(${(SKETCHED_TO * 0.3).toFixed(2)}, ${SKETCHED_TO.toFixed(2)}, uPage.w); }
/** What the color of the ground needs, as the map of the floor keeps it, and the share that is missing. */
vec4 mapAt(vec2 at, vec2 dx, vec2 dy, float first, out float open) {
  float share = floorShare(at);
  open = 1.0 - share;
  if (share <= 0.0) return vec4(0.0);
  vec2 q = (at - uPage.xy) / (uPage.w * ${SKETCH_SIDE.toFixed(1)}) + 0.5;
  return textureLod(uSketch, vec3(q, uSketchLayer + ${SKETCHES.toFixed(1)}), 0.0) * share;
}
/** The place by which the skin of the ground is known. */
vec2 skinPlace(vec3 p) { return vMap; }
/** How far the eye would be from which a texel looks like a pixel. */
float farFrom(vec3 p) { return uPage.w * ${PAGE_RADIAN.toFixed(1)}; }
`;

/** What a page tells about a place. */
export const PAGES = /* glsl */ `
${SHAPE}
uniform sampler2D uPageTable; // for each level and place: which layer, how fresh its shade is, which page it is, and how much it shows
uniform highp sampler2DArray uPageColor; // root of the color; snow above a half, and standing water below it
uniform highp sampler2DArray uPageShape; // see SHAPE: slope along x and z, how much of the sky is open, and the horizon toward the star
uniform float uPageBias; // levels by which all pages are read coarser

struct Page {
  vec3 color;
  float snow;
  float film;
  vec2 rises; // meters per meter, on level ground
  float open;
  float horizon; // how steeply one has to look up from here toward the light to see past the ground
  float fresh; // how much that still counts, although the light has moved on since
};

/** Finds the finest page there is from a level on. Returns what it holds, and how much of it shows. */
float pageAt(inout int level, vec2 at, vec2 dx, vec2 dy, out vec4 color, out vec4 shape, out float fresh) {
  fresh = 0.0;
  color = vec4(0.25, 0.25, 0.25, 0.5);
  shape = vec4(0.5, 0.5, 1.0 / OPEN, 0.0);
  for (; level < ${PAGE_LEVELS}; level++) {
    float size = ${(FINEST_TEXEL * PAGE_TEXELS).toFixed(4)} * exp2(float(level));
    vec2 q = at / size;
    vec2 home = floor(q);
    ivec2 cell = ivec2(home);
    ivec2 row = cell & ${TABLE_SIDE - 1};
    ivec4 entry = ivec4(texelFetch(uPageTable, ivec2(row.x, row.y + level * ${TABLE_SIDE}), 0) * 255.0 + 0.5);
    ivec2 tag = (cell >> ${Math.log2(TABLE_SIDE)}) & 15;
    if (entry.a == 0 || entry.b != (tag.x | (tag.y << 4))) continue;
    vec3 uv = vec3(((q - home) * ${PAGE_TEXELS.toFixed(1)} + ${PAGE_GUTTER.toFixed(1)}) / ${PAGE_SIDE.toFixed(1)}, float(entry.r | ((entry.g & 3) << 8)));
    fresh = float(entry.g >> 2) / 63.0;
    float scale = ${(PAGE_TEXELS / PAGE_SIDE).toFixed(6)} / size;
    color = textureGrad(uPageColor, uv, dx * scale, dy * scale);
    shape = textureGrad(uPageShape, uv, dx * scale, dy * scale);
    return float(entry.a) / 255.0;
  }
  return 1.0;
}

/** The land at a place on the map. A pixel there reaches along dx and dy. */
Page landOf(vec2 at, vec2 dx, vec2 dy) {
  // The short and the long axis of the ellipse that the pixel covers.
  float both = dot(dx, dx) + dot(dy, dy);
  float area = abs(dx.x * dy.y - dx.y * dy.x);
  float long_ = sqrt(0.5 * (both + sqrt(max(both * both - 4.0 * area * area, 0.0))));
  float narrow = max(area / max(long_, 1e-9), long_ / ${PAGE_STRETCH.toFixed(1)});
  float fine = max(log2(max(narrow, 1e-6) / ${FINEST_TEXEL.toFixed(4)}) + uPageBias, 0.0);
  int level = min(int(fine), ${PAGE_LEVELS - 1});
  int wanted = level;
  vec4 color;
  vec4 shape;
  float fresh;
  float shown = pageAt(level, at, dx, dy, color, shape, fresh);
  // Halfway to the next level it begins to mix in, and a new page appears little by little.
  float share = level == wanted ? smoothstep(0.65, 1.0, fine - float(wanted)) : 0.0;
  share = max(share, 1.0 - shown);
  if (share > 0.0 && level < ${PAGE_LEVELS - 1}) {
    vec4 color2;
    vec4 shape2;
    float fresh2;
    level++;
    pageAt(level, at, dx, dy, color2, shape2, fresh2);
    fresh = mix(fresh, fresh2, share);
    color = mix(color, color2, share);
    shape = mix(shape, shape2, share);
  }
  float lies = color.a * 2.0 - 1.0;
  return Page(color.rgb * color.rgb, max(lies, 0.0), max(-lies, 0.0), slopeOf(shape.xy), shape.z * OPEN, climbOf(shape.w), fresh);
}
`;
