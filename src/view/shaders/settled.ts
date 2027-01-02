/**
 * What houses, stones, people, and disasters have done to the ground.
 *
 * One map holds it: how far the ground lies above or below the open plain, how firmly it is
 * pressed, how coarse and how damp it is. The graphics card draws the map from one formula for
 * everything that stands in the wind, once for the whole town and once more, far finer, for the
 * surroundings of the eye. The mesh of the ground is lifted by the map, and its light follows from
 * the slopes of the map, so what the eye sees from the hill is what it stands on later.
 */

import { SHAPE } from '../craters.ts';
import { MESH_FILLS, SCOOP_RISE, WALL_INSIDE, WALL_RISE } from '../sills.ts';
import { TRACE_CODES } from '../traces.ts';
import { CRATER_PROFILE } from './craters.ts';
import { CUT } from './cut.ts';

/** How far a small crater has thrown what lay in it, in its radii. */
const THROWN = 5;
/**
 * What is black goes into the map so much stronger than what is damp that no warm ring hides it.
 */
const BLACK = 3;

/**
 * The line of a crack, in meters to the right of a place so far along it. The crack in the ground
 * and the one in the walls above it follow the same line. Needs `uNoise`.
 */
export const CRACK_LINE = /* glsl */ `
float crackBend(float along, float chance) {
  return 9.0 * (textureLod(uNoise, vec3(along / 90.0, chance, 0.3), 1.0).r - 0.5)
    + 2.6 * (textureLod(uNoise, vec3(along / 19.0, chance, 0.7), 1.0).g - 0.5)
    + 0.9 * (textureLod(uNoise, vec3(along / 5.0, chance, 0.1), 0.0).r - 0.5);
}
float crackLine(float along, float chance) {
  return crackBend(along, chance) - crackBend(0.0, chance) + (chance - 0.5) * (2.4 + 0.5 * along);
}
`;

/**
 * Reads the map. The left half is the town, the right half lies around the eye.
 *
 * What feet have done is stored as one number, from 1 in the middle of a way to 0 where nobody
 * goes. Where ways meet, the larger number counts, so they join like real ones. The number holds
 * the whole cross section: a pressed floor, and beside it a low rim of what was pushed aside.
 */
export const SETTLED_MAP = /* glsl */ `
uniform sampler2D uSettled; // height, trodden, coarse, or leveled below 0, and damp, or dark below 0
uniform vec4 uSettledTown; // middle along x and z, half its width, and 0 where nothing has settled
uniform vec4 uSettledNear; // the same around the eye
uniform vec4 uTread; // depth of a way in meters, height of its rim, whether anybody still walks, and whether wind moves sand
/** What the map holds: height without ways, how much people walk there, coarse, and damp. */
vec4 settledRaw(vec4 tile, float right, vec2 at) {
  vec2 size = vec2(textureSize(uSettled, 0));
  vec2 half_ = vec2(0.5 * size.x, size.y);
  vec2 q = clamp(((at - tile.xy) / tile.z * 0.5 + 0.5) * half_, vec2(0.5), half_ - 0.5);
  return textureLod(uSettled, (q + vec2(right * half_.x, 0.0)) / size, 0.0);
}
/** The same with ways pressed into the ground, and soil pushed to their sides. */
vec4 settledTile(vec4 tile, float right, vec2 at) {
  vec4 here = settledRaw(tile, right, at);
  // Where the wind fills a way faster than feet can clear it, it leaves neither rim nor edge.
  float firm = clamp(2.4 * uTread.y / max(uTread.x, 1e-4), 0.0, 1.0);
  // It is a hollow and no trench: deepest in the middle, where most have gone.
  float worn = smoothstep(0.82, 0.985, here.g);
  float floor_ = uTread.z * (0.68 * smoothstep(mix(0.02, 0.26, firm), mix(1.0, 0.72, firm), here.g) + 0.32 * worn);
  // Below 0.16 only a few have walked, all over the place, and nobody has pushed anything aside.
  float rim = uTread.z * smoothstep(0.16, 0.28, here.g) * (1.0 - smoothstep(0.28, 0.5, here.g));
  here.r += rim * uTread.y - floor_ * uTread.x;
  // Beyond 1, it says how smooth and hard the ground has become.
  here.g = uTread.z * (0.3 * smoothstep(0.02, 0.16, here.g) + 0.7 * smoothstep(0.24, 0.7, here.g) + worn);
  return here;
}
/** How far a tile knows about a place, from 0 to 1. It fades out toward its edge. */
float settledShare(vec4 tile, vec2 at) {
  if (tile.w <= 0.0) return 0.0;
  vec2 off = abs(at - tile.xy) / tile.z;
  return 1.0 - smoothstep(0.8, 0.98, max(off.x, off.y));
}

struct Settled {
  float lift; // meters above the open plain
  float packed; // pressed by feet and wheels, from 0 to 1
  float firm; // so often that it is hard and smooth, from 0 to 1
  float coarse; // how much of the fine ground the wind has carried off
  float leveled; // cleared by machines: neither slabs nor puddles are left there, from 0 to 1
  float damp; // wet from what drips there, or, under frozen air, kept free of frost by warmth
  float dark; // black with soot, or so deep in a crack that no light comes back
};

/** What has settled at a place. */
Settled settledAt(vec2 at) {
  float fine = settledShare(uSettledNear, at);
  float wide = settledShare(uSettledTown, at) * (1.0 - fine);
  vec4 here = vec4(0.0);
  if (wide > 0.0) here += wide * settledTile(uSettledTown, 0.0, at);
  if (fine > 0.0) here += fine * settledTile(uSettledNear, 1.0, at);
  return Settled(here.r, clamp(here.g, 0.0, 1.0), clamp(here.g - 1.0, 0.0, 1.0), clamp(here.b, 0.0, 1.0),
    clamp(-here.b, 0.0, 1.0), clamp(here.a, 0.0, 1.0), clamp(-0.5 * here.a, 0.0, 1.0));
}

/** The same for the height alone. */
float settledLift(vec2 at) {
  return settledAt(at).lift;
}
`;

/** Lifts the mesh. */
export const SETTLED_VERTEX = /* glsl */ `
${SETTLED_MAP}
uniform vec4 uNearGround; // middle along x and z of the finer mesh, half its width, and its step in meters, 0 without one
uniform float uNearRelief; // how much of the forms the finer mesh shows, from 0 to 1
uniform float uGroundStep; // step of the planet's mesh per meter from the town
/**
 * Width inside the border of the finer mesh in which the coarse one stays where it is, in meters. No
 * triangle with a sunken corner may reach past the border, or it would open a trench there, and
 * they grow with the distance from the town.
 */
float nearMargin(vec2 at) { return max(2.6, 1.2 * length(at) * uGroundStep); }
/**
 * How far a corner sinks, in meters. The ground around the eye has a finer mesh of its own, and the
 * coarse one goes out of its way, under water as well.
 */
float sunken(vec2 at) {
#ifdef FINE
  return 0.0;
#else
  vec2 off = abs(at - uNearGround.xy);
  return uNearGround.w > 0.0 && max(off.x, off.y) < uNearGround.z - nearMargin(at) ? 3.0 : 0.0;
#endif
}
/** Drifts without ways, and without anything that is smaller than a step of the planet's mesh. */
float broadLift(vec2 at) {
  float share = settledShare(uSettledTown, at);
  if (share <= 0.0) return 0.0;
  float sum = 0.0;
  for (int i = 0; i < 4; i++)
    sum += settledRaw(uSettledTown, 0.0, at + 0.7 * vec2(i % 2 * 2 - 1, i / 2 * 2 - 1)).r;
  return 0.25 * share * sum;
}
float settledHeight(vec2 at) {
  float lift = broadLift(at);
#ifdef FINE
  vec2 off = abs(at - uNearGround.xy);
  float edge = max(off.x, off.y);
  // Whatever is narrower than two steps of this mesh would show its triangles as a saw, and a crest
  // that bends too sharply would show them as scallops. With these weights and distances, a tenth
  // of the first is left and a third of the second. The light still knows the exact form.
  float close = 0.0;
  float own = 0.0;
  for (int i = -1; i <= 1; i++)
    for (int k = -1; k <= 1; k++) {
      float there = settledLift(at + 1.15 * uNearGround.w * vec2(i, k));
      close += float((2 - abs(i)) * (2 - abs(k))) / 16.0 * there;
      if (i == 0 && k == 0) own = there;
    }
  // What lies against a wall must not come through it that way, into the room behind.
  close = min(close, own + ${MESH_FILLS.toFixed(2)});
  // A way is as narrow as the steps of the coarse mesh, which would cut it into teeth. So it is
  // relief only here, and farther away the light alone shows it. It has to end before the coarse
  // mesh comes up again, or that one would lie over the ways.
  float ends = uNearGround.z - nearMargin(at) - 1.0;
  // From higher up it fades, so nothing jumps where the finer mesh is taken away.
  lift = mix(lift, close, uNearRelief * (1.0 - smoothstep(ends - 7.0, ends, edge)));
#endif
  return lift;
}
`;

/** A surface under soot. A little of it shines through. */
export const BLACKENED = /* glsl */ `
vec3 blackened(vec3 color, float dark) { return mix(color, color * 0.05 + 0.005, dark); }
`;

/** What the ground makes of it. Needs `SETTLED_MAP`, `Cover`, and the light. */
export const SETTLED = /* glsl */ `
vec2 fallOf(vec4 tile, float right, vec2 at, float e) {
  return vec2(
    settledTile(tile, right, at + vec2(e, 0.0)).r - settledTile(tile, right, at - vec2(e, 0.0)).r,
    settledTile(tile, right, at + vec2(0.0, e)).r - settledTile(tile, right, at - vec2(0.0, e)).r) / (2.0 * e);
}

/** How steeply the lift rises along x and z, for a pixel of some size in meters. */
vec2 settledSlope(vec2 at, float foot) {
  float fine = settledShare(uSettledNear, at);
  float wide = settledShare(uSettledTown, at) * (1.0 - fine);
  float size = float(textureSize(uSettled, 0).x);
  vec2 slope = vec2(0.0);
  float e = 4.0 * uSettledTown.z / size;
  // From far away, the map is finer than the picture and would shimmer.
  wide *= 1.0 - smoothstep(1.6, 6.0, foot / e);
  if (wide > 0.0) slope += wide * fallOf(uSettledTown, 0.0, at, e);
  if (fine > 0.0) slope += fine * fallOf(uSettledNear, 1.0, at, 4.0 * uSettledNear.z / size);
  return slope;
}

/** A drift throws a shadow of its own, finer than any map of shadows. */
float settledShade(vec2 at, vec3 from, float lift, float sine, float foot) {
  vec2 toward = from.xz;
  float flat_ = length(toward);
  if (flat_ < 0.05 || sine <= 0.0 || sine > 0.75) return 1.0;
  toward /= flat_;
  float climb = sine / flat_;
  float over = 0.0;
  float far = 0.22;
  for (int i = 0; i < 6; i++, far *= 1.75) {
    // Closer than a pixel nobody sees a shadow, and no drift is as high as the light is out there.
    if (far < foot) continue;
    if (climb * far > 1.5) break;
    float above = settledLift(at + toward * far) - lift - climb * far;
    over = max(over, above / (0.02 + 0.05 * far));
  }
  return 1.0 - 0.92 * smoothstep(0.0, 1.0, over);
}

${BLACKENED}
/**
 * Changes the ground where something has stood in the wind, or somebody has walked. The vector even
 * is its normal without the stones of the land.
 */
void settle(Settled s, vec3 even, inout vec3 n, inout Cover cover, inout Land land, inout vec3 color) {
  // What the wind lays down is clean, and covers whatever lay there.
  float laid = smoothstep(0.02, 0.16, s.lift) * (1.0 - s.packed);
  // A thin layer still shows what lies below it, so a drift has no rim of its own color.
  float thick = smoothstep(0.03, 0.55, s.lift) * (1.0 - s.packed);
  color = mix(color, mix(uPlain, uFrostColor, uFrost * (1.0 - s.damp)) * 1.05, 0.5 * mix(thick, laid, uFrost));
  n = normalize(mix(n, even, max(laid, 0.8 * s.packed)));
  land.stone *= 1.0 - max(laid, 0.9 * s.packed);
  cover.deep += s.lift;
  // Where it digs, only what is too heavy stays, and between it the older, darker ground.
  float left = s.coarse * (1.0 - laid) * (1.0 - s.packed);
  cover.coarse = max(cover.coarse * (1.0 - max(laid, 0.7 * s.packed)), 0.36 * left);
  cover.packed = max(cover.packed, s.packed);
  if (uFrost <= 0.0) {
    cover.damp = max(cover.damp, s.damp);
#if !defined(SEA) && !defined(DRY)
    // At a sea, wash darkens all that is wet.
    color *= 1.0 - 0.3 * s.damp;
#endif
  }
}
`;

/** Size of the drifts around a building, from its width across the wind and its height, in meters. */
const DRIFT_SIZE = /* glsl */ `
float driftSize(float width, float height) { return pow(width * width * height, 1.0 / 3.0); }
`;

/** One rectangle for each thing, as far as its drift can reach. */
export const SETTLING_VERTEX = /* glsl */ `
precision highp float;
uniform vec4 uTile; // middle along x and z, half the width, and 0 for the left half or 1 for the right
uniform vec2 uWind;
in vec2 corner;
in vec4 spot; // x, z, and the direction ahead
in vec4 size; // half its width, half its depth, its height, and a number that differs for each
in vec4 life; // how far its drift has grown, how far it lies buried, 1 for a stone or 0.4 of how round its corners are, soil that lies against it on all sides
// For what touches the ground, size holds half the size of its image, the number of that image, and
// the scale of the thing. Life holds the middle of the image in the space of the thing, how far its
// drift has grown, and how often somebody comes there.
// Or for a trace: how much of it is left, how much of its soot, and its number in TRACE_CODES. Its height is its depth.
out vec2 vAt;
${DRIFT_SIZE}
flat out vec4 vSpot;
flat out vec4 vSize;
flat out vec4 vLife;
#ifdef INDOORS
flat out float vMost;
#endif
void main() {
  vSpot = spot;
  vSize = size;
  vLife = life;
#ifdef INDOORS
  // Here, the third number is the direction as an angle, and the fourth how high the ground may lie.
  vSpot = vec4(spot.xy, sin(spot.z), cos(spot.z));
  vMost = spot.w;
#endif
#if defined(WEAR)
  vec2 at = uTile.xy + corner * uTile.z;
#elif defined(SPARED) && defined(WAYS)
  vec2 along = normalize(spot.zw - spot.xy + 1e-4);
  vec2 at = mix(spot.xy, spot.zw, 0.5 + 0.5 * corner.x) + (along * corner.x + vec2(-along.y, along.x) * corner.y) * (size.x + 16.0);
#elif defined(SPARED)
  vec2 at = spot.xy + corner * (length(size.xy) + 18.0);
#elif defined(WAYS)
  // From one end of a stretch of the way to the other, with room for its rim.
  vec2 along = normalize(spot.zw - spot.xy + 1e-4);
  float room = 5.0 * max(size.x, uTile.z / float(TILE)) + 2.2;
  vec2 at = mix(spot.xy, spot.zw, 0.5 + 0.5 * corner.x) + (along * corner.x + vec2(-along.y, along.x) * corner.y) * room;
#elif defined(PAD)
  vec2 at = spot.xy + corner * (length(size.xy) + 12.0);
#elif defined(CONTACT)
  vec2 own = (life.xy + corner * size.xy) * size.w;
  vec2 at = spot.xy + vec2(vSpot.w, -vSpot.z) * own.x + vSpot.zw * own.y;
#elif defined(SILL)
  // As far as its sides rise above anything that could lie there.
  vec2 own = corner * (size.xy + 3.2);
  vec2 at = spot.xy + vec2(spot.w, -spot.z) * own.x + spot.zw * own.y;
#elif defined(BOWL)
  vec2 at = spot.xy + corner * 3.4;
#elif defined(SWEPT) || defined(THAWED)
  // Around a door, as wide as people keep it free, or around something warm.
  vec2 at = spot.xy + corner * (size.x + 2.0) * 1.3;
#else
  float reach = length(size.xy);
  // Wider than any drift, or the edge of the rectangle would cut it off.
  vec2 aim = vec2(-uWind.y, uWind.x);
  float wide = dot(size.xy, abs(vec2(dot(aim, vec2(spot.w, -spot.z)), dot(aim, spot.zw))));
  vec2 along = vec2(-reach - 3.0 * size.z - 1.0, reach + mix(4.4, 6.4, life.y) * driftSize(2.0 * wide, size.z) + 1.0);
  if (life.z > 0.5) along.y = 9.0 * reach;
  float aside = reach + 3.0 * size.z + 1.0;
  vec2 at = spot.xy + uWind * mix(along.x, along.y, corner.x * 0.5 + 0.5) + aim * corner.y * aside;
  if (life.z > 1.5) {
    // A trace has nothing to do with the wind. This is its room to the right and ahead.
    vec2 room = life.z < ${TRACE_CODES.crater}.5 ? size.xy * ${THROWN.toFixed(1)}
      : life.z < ${TRACE_CODES.soot}.5 ? vec2(size.x + 1.4 * size.y, 1.4 * size.y)
      : life.z < ${TRACE_CODES.crack}.5 ? size.xy + vec2(14.0, 0.0) : size.yy;
    vec2 q = corner * room;
    at = spot.xy + vec2(spot.w, -spot.z) * q.x + spot.zw * q.y;
  }
#endif
  vAt = at;
  vec2 place = (at - uTile.xy) / uTile.z;
  // Each half of the picture is one tile, and the scissor cuts off what reaches over.
  gl_Position = vec4(place.x * 0.5 - 0.5 + uTile.w, place.y, 0.0, 1.0);
}
`;

/**
 * The formula. Lengths are shares of the height of what stands there, in meters below.
 *
 * In front of a wall, the wind turns down and digs a trench at its foot, and what it digs out and
 * what it brings along lies in a crescent one height away. Around the windward corners it runs
 * fastest and leaves only pebbles. Behind the wall it drops what it carries: first in two wings,
 * and with the years in one long tail.
 */
export const SETTLING_FRAGMENT = /* glsl */ `
precision highp float;
uniform highp sampler3D uNoise;
uniform vec2 uWind;
uniform float uRain; // how much drips from the roofs, from 0 to 1
uniform vec4 uTread;
uniform vec3 uBank; // height of loose ground along every wall and how far it runs out, in meters, and how much of it is snow
uniform vec3 uPress; // how high ground is pushed up around a foot, in meters; walks to one house that the ground still remembers; and how deep feet dig before a step, in meters
#ifdef CONTACT
uniform highp sampler2DArray uContact; // for each model, meters to whatever touches the ground, below 0 under it, and half the width of that; then the same for whatever hangs close above it
#endif
in vec2 vAt;
flat in vec4 vSpot;
flat in vec4 vSize;
flat in vec4 vLife;
#ifdef INDOORS
flat in float vMost;
#endif
layout(location = 0) out vec4 outColor;
uniform vec4 uTile;

${DRIFT_SIZE}
${CUT}
float ragged(vec2 at, float size) { return texture(uNoise, cutAt(at / size + 9.0 * vSize.w)).g - 0.5; }
/** The same without its finest parts, for lines that feet have made. */
float wavy(vec2 at, float size) { return textureLod(uNoise, cutAt(at / size + 9.0 * vSize.w), 2.0).g - 0.5; }
float hump(float x) { float y = max(0.0, 1.0 - x * x); return y * y; }
/** How far a place is from a box around the origin, in meters. */
float boxed(vec2 at, vec2 half_) { return length(max(abs(at) - half_, 0.0)); }
/** A drift: a foot that runs out softly, and a crest that the wind keeps sharp. */
float drift(float x) { float y = max(0.0, 1.0 - abs(x)); return y * y * (2.0 - y); }

/** Share of the ground that feet have pressed, after so many walks over a way. */
float trampled(float walks) { return walks / (walks + 13.0); }

#ifdef CONTACT
/** What is known about a place in the space of the thing, in meters at its own scale. */
vec4 contactAt(vec2 at) {
  return texture(uContact, vec3((at - vLife.xy) / vSize.xy * 0.5 + 0.5, vSize.z));
}
#endif

/** Keeps the ground from lying higher than this. The smaller number counts, so the others are large. */
void limited(float most) { outColor = vec4(most, 1e4, 1e4, 1e4); }

/** Marks where people walk. The number is 1 in the middle of a way. */
void trodden(float much) {
  // The larger number counts here, so the other three have to be smaller than any that is there.
  outColor = vec4(-1e3, much, -1.0, -1e3);
}

/**
 * Drifts do not cross a way that is in use, because somebody clears it. What is left at its sides
 * is loose and falls until it lies about as flat as sand can, so the cut is a slope and no cliff.
 */
void clearAway(float much, float beyond) {
  outColor = vec4(1.0 - 0.92 * much * (1.0 - smoothstep(0.0, 1.9, beyond)), 1.0, 1.0, 1.0);
}

#if !defined(PAD) && !defined(WAYS) && !defined(THAWED) && !defined(SWEPT) && !defined(HEAPED)
${CRATER_PROFILE}
${CRACK_LINE}
/** What a disaster has left, at a place to its right and ahead of it. See traces.ts. */
vec4 traced(vec2 at) {
  float left = vLife.x;
  if (vLife.z < ${TRACE_CODES.crater}.5) {
    // A bowl with a rim, like every other crater, and around it what was thrown out, in tongues.
    float away = length(at);
    vec2 to = at / max(away, 1e-3);
    float uneven = textureLod(uNoise, vec3(to * 0.21, vSize.w), 1.0).r - 0.5;
    float r = away / (vSize.x * (1.0 + 0.3 * uneven));
    // Their edges are frayed, or they would look like lines that somebody has drawn.
    float tongue = smoothstep(-0.02, 0.2, textureLod(uNoise, vec3(to * 0.8 + 3.0, vSize.w), 2.0).g - 0.5 + 0.4 * wavy(vAt, 9.0));
    float thrown = smoothstep(${THROWN.toFixed(1)}, 1.0, r) * smoothstep(0.75, 1.1, r);
    thrown *= thrown * mix(tongue, 1.0, smoothstep(2.0, 1.1, r));
    float lumps = smoothstep(-0.08, 0.3, 0.6 * ragged(vAt, 5.0) + 0.5 * ragged(vAt, 1.7));
    float heaped = smoothstep(-0.1, 0.3, wavy(vAt, 11.0));
    float lift = vSize.x * craterProfile(r, ${SHAPE.floor.toFixed(2)}, 0.05, 0.0, 1.0).x + 0.09 * thrown * heaped;
    // Soil from below is darker than snow.
    return vec4(lift, 0.0, 0.9 * thrown * lumps, -1.4 * uBank.z * thrown * lumps) * left;
  }
  if (vLife.z < ${TRACE_CODES.soot}.5) {
    // Air that rushed out has carried it from an opening in the wall behind this place: black there,
    // and in rays that end after some meters. A row of windows is a wide opening.
    vec2 from = vec2(sign(at.x) * max(abs(at.x) - vSize.x, 0.0), at.y);
    float away = length(from);
    vec2 to = from / max(away, 1e-3);
    float ray = textureLod(uNoise, vec3(0.55 * to.x + at.x / 5.0, vSize.w, 0.2), 0.0).g - 0.5;
    float fan = mix(1.0, smoothstep(-0.05, 0.6, to.y), smoothstep(0.0, 1.2, away));
    // Where a pane gave way first, most of the air went out, and its ray goes far beyond the rest.
    float strong = 0.0;
    for (float i = 1.0; i < 4.0; i++) {
      vec3 luck = fract(sin(vec3(12.99, 78.23, 37.72) * i + 61.0 * vSize.w) * 4375.85);
      float d = abs(at.x - vSize.x * (2.0 * luck.x - 1.0) - 0.5 * (luck.y - 0.5) * at.y);
      strong = max(strong, (0.5 + 0.5 * luck.z) * smoothstep(1.0, 0.35, d / (0.4 + 0.1 * at.y)));
    }
    float ends = vSize.y * mix(clamp(0.45 + 1.3 * ray, 0.22, 0.85), 1.3, strong);
    float grains = 0.3 * ragged(vAt, 5.0) + 0.5 * ragged(vAt, 1.3) * smoothstep(0.0, 0.5, away / ends);
    float black = fan * smoothstep(1.0, 0.2, away / ends + grains);
    return vec4(0.0, 0.0, 0.0, -${BLACK.toFixed(1)} * left * black);
  }
  if (vLife.z > ${TRACE_CODES.crack}.5) {
    // An engine has blown at the ground for some seconds: a shallow bowl, a low rim on the side where
    // the dust could fly away, and that dust in tongues beyond it. The jet itself was sooty.
    float away = length(at);
    vec2 to = at / max(away, 1e-3);
    float uneven = textureLod(uNoise, vec3(to * 0.23, vSize.w), 1.0).r - 0.5;
    float r = away / (vSize.x * (1.0 + 0.5 * uneven)) + 0.12 * wavy(vAt, 3.0);
    float free = 0.5 + 0.5 * to.y;
    float bowl = r < 1.0 ? hump(r) : 0.0;
    float rim = hump((r - 1.12) / 0.42) * mix(0.3, 1.0, free) * (0.75 + 0.8 * ragged(vAt, 2.6));
    float tongue = smoothstep(-0.12, 0.3, textureLod(uNoise, vec3(to * 0.9 + 3.0, vSize.w), 2.0).g - 0.5 + 0.5 * wavy(vAt, 6.0));
    float flown = smoothstep(vSize.y, 1.2 * vSize.x, away) * smoothstep(0.85, 1.25, r);
    flown *= flown * tongue * mix(0.25, 1.0, free);
    float grit = smoothstep(1.15, 0.5, r) * smoothstep(-0.2, 0.25, ragged(vAt, 1.9));
    float black = vLife.y * smoothstep(0.75, 0.05, r + 0.7 * ragged(vAt, 1.6) + 0.3 * wavy(vAt, 5.0));
    return vec4(left * (vSize.z * (0.4 * rim - bowl) + 0.055 * flown), 0.0, 0.6 * left * grit, -0.4 * ${BLACK.toFixed(1)} * black);
  }
  float t = at.y / vSize.y;
  float ends = sqrt(max(1.0 - t * t, 0.0));
  float off = at.x - crackLine(at.y, vSize.w);
  float half_ = vSize.x * ends * (0.75 + 1.1 * ragged(vec2(at.y, 0.0), 11.0));
  // On the coarse map it is drawn wider and shallower, or it would break up into dots.
  float drawn = max(half_, 1.4 * uTile.z / float(TILE));
  float inside = max(1.0 - abs(off) / drawn, 0.0) * mix(1.0, clamp(half_ / drawn, 0.0, 1.0), 0.75) * step(0.001, ends);
  // One side has sunk a little.
  float beside = max(1.0 - max(off, 0.0) / 8.0, 0.0);
  float sunk = 0.22 * vSize.z * ends * smoothstep(-0.2, 0.2, off) * beside * beside;
  return vec4(-vSize.z * inside - sunk, 0.0, 0.5 * inside, -${BLACK.toFixed(1)} * smoothstep(0.1, 0.8, inside)) * left;
}
#endif

#ifdef WEAR
uniform float uWear; // how deep open ground has worn down where it has worn most, in meters
/**
 * Open ground that has worn down, see worn.ts: how far, in meters, and how much of it is a bank on
 * which only what is heavy stays. Land like this has an old level, a floor, and little in between.
 */
vec2 worn(vec2 at) {
  vec2 blown = vec2(dot(at, uWind), dot(at, vec2(-uWind.y, uWind.x)));
  float region = textureLod(uNoise, cutAt(blown / vec2(1300.0, 800.0) + 5.3), 1.0).r;
  float broad = textureLod(uNoise, cutAt(blown / vec2(620.0, 300.0) + 3.1), 1.0).r;
  float middle = textureLod(uNoise, cutAt(blown / vec2(230.0, 120.0) + 7.7), 1.0).g;
  float small = textureLod(uNoise, cutAt(blown / vec2(70.0, 44.0) + 1.3), 0.0).g - 0.5;
  float fine = textureLod(uNoise, cutAt(blown.yx / vec2(19.0, 23.0) + 4.1), 0.0).r - 0.5;
  float finest = textureLod(uNoise, cutAt(at / 7.0 + 8.2), 0.0).g - 0.5;
  // Where little has worn, the land stays level and quiet, and small hollows stand alone.
  float much = smoothstep(0.4, 0.58, region);
  float n = mix(0.5 * broad + 0.5 * middle - 0.035, 0.72 * broad + 0.28 * middle + 0.012, much);
  // Runnels cut back into the edge, so it is a line of its own and no contour of a wave.
  n += 0.07 * small + 0.055 * fine + 0.02 * finest;
  float in_ = (n - 0.492) / 0.05;
  // Steep below the edge, and then ever flatter: what has come down lies there.
  float t = clamp(in_, 0.0, 1.0);
  float low = 1.0 - (1.0 - t) * (1.0 - t) * (1.0 - 0.35 * t);
  float bank = smoothstep(0.0, 0.1, in_) * smoothstep(1.15, 0.35, in_);
  float deep = mix(0.45, 1.0, much);
  // Ribs between the runnels stand out of the bank, and blocks have come down.
  float rough = bank * (0.2 * fine + 0.16 * finest);
  float floor_ = low * 0.08 * (small + 0.5);
  float level = 0.1 * middle;
  return vec2(uWear * (deep * (0.82 * low - rough) + floor_ + level), bank * clamp(0.55 + 1.6 * fine + 1.2 * finest, 0.0, 1.0));
}
#endif

void main() {
  vec2 q = vAt - vSpot.xy;
#if defined(WEAR)
  vec2 wear = worn(vAt);
  outColor = vec4(-wear.x, 0.0, wear.y, 0.0);
#elif defined(SPARED)
  // Feet, wheels, and walls keep the ground below them, and it stands out as the rest wears down.
#ifdef WAYS
  vec2 to = vSpot.zw - vSpot.xy;
  float away = length(q - to * clamp(dot(q, to) / max(dot(to, to), 1e-3), 0.0, 1.0)) - vSize.x - 1.0;
#else
  float away = boxed(vec2(dot(q, vec2(vSpot.w, -vSpot.z)), dot(q, vSpot.zw)), vSize.xy) - 2.0;
#endif
  float spared = 1.0 - smoothstep(0.0, 1.0, (away + 9.0 * wavy(vAt, 41.0)) / (5.0 + 5.0 * wavy(vAt, 130.0)));
  outColor = vec4(1.0 - spared, 1.0, 1.0, 1.0);
#elif defined(PAD)
  // Level ground below a thing, with a bank around it. See padLift in settling.ts.
  vec2 off = abs(vec2(dot(q, vec2(vSpot.w, -vSpot.z)), dot(q, vSpot.zw))) - vSize.xy;
  vec2 near = max(off, 0.0);
  float level = vLife.z - dot(q, vLife.xy);
  float bank = length(near) * (1.0 + 0.5 * wavy(vAt, 17.0)) / (1.2 + 2.0 * abs(level));
  float held = 1.0 - smoothstep(0.0, 1.0, bank);
  // Whoever clears a place stops here and there, a little beyond it, and never along a line. Twice as
  // much as counts, so that no gravel in the wind brings a puddle back.
  float beyond = length(near) + min(max(off.x, off.y), 0.0) - 2.0 + 7.0 * wavy(vAt, 19.0) + 3.0 * wavy(vAt, 7.0);
  outColor = vec4(level * held, 0.0, -2.0 * vLife.w * (1.0 - smoothstep(-1.5, 1.5, beyond)), 0.0);
#elif defined(WAYS)
  vec2 to = vSpot.zw - vSpot.xy;
  float long_ = max(length(to), 1e-3);
  to /= long_;
  float ahead = dot(q, to);
  float t = clamp(ahead, 0.0, long_);
  float texel = uTile.z / float(TILE);
  // Nobody walks a straight line, and nobody steps on the same spot twice. Wide ways wander more.
  float sway = (0.35 + 0.4 * vSize.x) * (1.5 * wavy(vAt, 53.0) + 0.7 * wavy(vAt, 19.0));
  float d = length(q - to * t) + sway;
  // Whoever turns off cuts the corner.
  float meets = max(vLife.x * exp(-t / 2.2), vLife.y * exp((t - long_) / 2.2));
  float half_ = max(vSize.x * (1.0 + 0.7 * meets), 0.8 * texel);
#ifdef CLEARS
  clearAway(uTread.z * (1.0 - 0.42 * exp(-vSize.y / 1.4)), d - 0.7 * max(vSize.x, 0.6 * min(vSize.z, 1.0)));
#else
  // Where many go, the middle has been trodden long ago, and those who step aside widen it.
  // They do so by different lengths, so the way has no edge: prints become fewer until none is left.
  // Along the way, too, it is wide here and narrow there.
  float uneven = (0.5 + 0.5 * vSize.x) * (1.7 * wavy(vAt, 9.0) + 1.3 * wavy(vAt.yx, 3.7));
  float aside = max(d + 1.3 * uneven * half_, 0.0) / (half_ * (1.0 + 0.8 * wavy(vAt, 29.0)));
  // Those who come by a few times a day never press all of it.
  float much = trampled(uPress.y * vSize.y) * (0.22 + 0.78 * vSize.y / (vSize.y + 0.8));
  float feet = much * exp(-0.5 * aside * aside) * mix(1.0, vSize.x / half_, 0.6);
  // Wind blows dust across a way, in tongues that begin at its side. Only many feet keep it off.
  vec2 blown = vec2(dot(vAt, uWind), dot(vAt, vec2(-uWind.y, uWind.x)));
  float tongue = textureLod(uNoise, cutAt(blown / vec2(31.0, 6.5) + 9.0 * vSize.w), 1.0).g;
  feet *= 1.0 - 0.6 * uTread.w * smoothstep(0.42, 0.8, tongue) * (1.0 - 0.8 * vSize.y / (vSize.y + 4.0));
  // Wheels keep to two ruts, and a rover presses as much as six people. Where one comes by once a
  // month, its tracks are prints like others.
  float gauge = abs(abs(dot(q, vec2(-to.y, to.x)) + sway) - 0.95);
  float beyond = max(abs(ahead - 0.5 * long_) - 0.5 * long_, 0.0);
  float rut = max(0.2, 0.8 * texel);
  float wheeled = smoothstep(0.08, 0.6, vSize.z) * uTread.w;
  float wheels = 0.8 * smoothstep(0.08, 0.6, vSize.z) * trampled(uPress.y * 0.6 * vSize.z) * exp(-0.5 * gauge * gauge / (rut * rut)) * smoothstep(0.4, 0.1, beyond) * 0.2 / rut;
  // Between the ruts lies what the wheels threw there, and nobody walks where rovers go if they can help it.
  trodden(1.0 - (1.0 - feet * mix(1.0, 0.45, wheeled)) * (1.0 - wheels));
#endif
#elif defined(THAWED)
  // Two warm things together clear a wider place than each alone.
  outColor = vec4(0.0, 0.0, 0.0, 1.0 - smoothstep(0.55, 1.45, length(q) / vSize.x));
#elif defined(SWEPT)
  float reach = length(q * mat2(vSpot.w, -vSpot.z, vSpot.z, vSpot.w) * vec2(1.0, 0.8)) / vSize.x;
  reach += 0.6 * wavy(vAt, 31.0);
#if defined(EVER)
  // Nobody ever heaped soil before a door, also where nobody goes in any more.
  clearAway(1.0, (reach - 0.75) * vSize.x);
#elif defined(CLEARS)
  clearAway(uTread.z * vLife.x, (reach - 0.75) * vSize.x);
#else
  // Everybody leaves by a different line, so what they tread has no outline, and only the way
  // itself gets hard.
  float strewn = 0.8 * wavy(vAt, 11.0) + 0.6 * wavy(vAt.yx, 4.3);
  trodden(0.8 * vLife.y * (1.0 - smoothstep(0.05, 1.0, reach + strewn)));
#endif
#elif defined(BOWL)
  // In front of a step, feet turn, wait, and scrape. They dig a bowl wider than the step, and what
  // they push out lies around it. The way leaves it ahead, so there the rim is trodden down.
  vec2 at = vec2(dot(q, vec2(vSpot.w, -vSpot.z)), dot(q, vSpot.zw));
  at += 0.8 * vec2(wavy(vAt, 13.0), wavy(vAt.yx, 11.0)) + 0.5 * vec2(wavy(vAt, 4.1), wavy(vAt.yx, 3.3));
  vec2 from = (at - vec2(0.0, 0.32)) / vec2(vSize.x, mix(0.62, 1.05, smoothstep(-0.2, 0.7, at.y)));
  float r = length(from);
#if defined(CLEARS)
  // Whoever goes in and out keeps the steps free, and what lies beside them runs out softly.
  outColor = vec4(1.0 - 0.96 * uTread.z * vLife.x * (1.0 - smoothstep(0.9, 2.3, r)), 1.0, 1.0, 1.0);
#elif defined(WORN)
  // Everybody passes here, so the ground is trodden from the step to where the ways part.
  float passed = length((at - vec2(0.0, 1.0)) / vec2(1.5, 2.1)) + 0.7 * wavy(vAt, 7.0);
  trodden(0.93 * vLife.y * (1.0 - smoothstep(0.3, 1.15, passed)));
#else
  float hollow = 1.0 - smoothstep(0.1, 1.0, r);
  float beside = 1.0 - 0.9 * smoothstep(0.35, 0.9, from.y / max(r, 0.1));
  // The step itself keeps feet from the ground below it.
  float rim = drift((r - 1.16) / 0.42) * beside * smoothstep(-1.1, -0.5, from.y);
  float dug = vLife.y * uPress.z * (1.0 - smoothstep(0.2, 0.6, uTile.z / float(TILE)));
  outColor = vec4(dug * (0.3 * rim * max(1.0 + 3.0 * wavy(vAt, 7.0), 0.0) - hollow), 0.0, 0.0, 0.0);
#endif
#elif defined(SILL)
  // Whoever lives behind a window digs it out, and throws the soil beside it. See sills.ts.
  vec2 at = vec2(dot(q, vec2(vSpot.w, -vSpot.z)), dot(q, vSpot.zw));
#ifdef LIMITS
  limited(vSize.z + dot(q, vLife.xy) + ${SCOOP_RISE.toFixed(2)} * boxed(at, vSize.xy));
#else
  vec2 off = vec2(abs(at.x) - vSize.x - 0.7, at.y - 0.6) + 0.5 * vec2(wavy(vAt, 7.0), wavy(vAt.yx, 5.0));
  // Most throw it to the same side.
  float side = (at.x > 0.0) == (vSize.w > 0.5) ? 1.0 : 0.45;
  off /= vec2(0.55, 0.8);
  outColor = vec4(vLife.z * side * exp(-dot(off, off)), 0.0, 0.0, 0.0);
#endif
#elif defined(INDOORS)
  // No ground comes up through a floor, however deep a house stands and whatever lies outside.
  vec2 at = vec2(dot(q, vec2(vSpot.w, -vSpot.z)), dot(q, vSpot.zw)) / vSize.w;
  float inside = texture(uContact, vec3((at - vLife.xy) / vSize.xy * 0.5 + 0.5, vSize.z + 1.0)).r * vSize.w;
  limited(vMost + dot(q, vLife.zw) + ${WALL_RISE.toFixed(1)} * max(inside + ${WALL_INSIDE.toFixed(2)}, 0.0));
#elif defined(CONTACT)
  vec2 right = vec2(vSpot.w, -vSpot.z);
  vec2 at = vec2(dot(q, right), dot(q, vSpot.zw)) / vSize.w;
  vec4 here = contactAt(at) * vSize.w;
  float d = here.x;
  float wide = here.y;
  // Little gets in below a floor, or it would come up through its boards.
  float beneath = smoothstep(-0.45, -0.05, here.z);
  float edge = 1.0 - smoothstep(0.86, 1.0, max(abs(at.x - vLife.x) / vSize.x, abs(at.y - vLife.y) / vSize.y));
#ifdef VISITED
  // Whoever built it has dug and driven all around it, and whoever mends it walks around it.
  // Nobody keeps to a lane there, so it never gets as firm as a way and has no rim: one would
  // stand around the house like a curb.
  float off = max(d + 2.6 * wavy(vAt, 13.0) + 1.2 * wavy(vAt.yx, 4.0), 0.0) / 3.0;
  float walks = uPress.y * vLife.w * max(1.0 + 2.4 * wavy(vAt, 29.0), 0.0);
  trodden(edge * 0.15 * trampled(walks) * max(1.0 - off, 0.0));
#elif defined(PRESSED)
  // What is heavy sinks, and the ground that gives way stands around it as a low wall.
  float texel = uTile.z / float(TILE);
  float high = min(uPress.x, 0.05 + 0.6 * wide) * (0.75 + 1.3 * wavy(vAt, 5.0));
  float run = 0.07 + 1.3 * high;
  float around = d > 0.0 ? exp(-pow(d / run, 1.5)) : 1.0 - smoothstep(0.0, 0.35, -d);
  outColor = vec4(edge * high * around * (1.0 - smoothstep(0.12, 0.4, texel)), 0.0, 0.0, 0.0);
#elif defined(CLOSE)
  // Nobody walks or shovels right along a wall. So there the ground is as loose as the wind has
  // left it, and it is never even: here it covers the lowest edge, and there the wall comes out.
  float away = max(here.z, 0.0);
  float heavy = smoothstep(0.15, 0.9, here.w);
#if defined(CLEARS)
  float free = heavy * edge * (1.0 - smoothstep(0.12, 0.5, away + 0.5 * wavy(vAt, 5.0)));
  outColor = vec4(1.0, 1.0 - 0.92 * free, 1.0, 1.0);
#else
  float lump = 0.75 + 1.7 * wavy(vAt, 11.0) + 0.8 * wavy(vAt.yx, 5.0);
  outColor = vec4(edge * beneath * heavy * 0.5 * uBank.x * max(lump, 0.05) * exp(-pow(away / 0.42, 1.5)), 0.0, 0.0, 0.0);
#endif
#else
  vec2 wind = vec2(dot(uWind, right), dot(uWind, vSpot.zw));
  // How far apart both samples are decides how softly the side of the wind turns into the lee. Read
  // closer, the ground would break off halfway between two walls.
  const vec2 E = vec2(0.45, 0.0);
  vec4 across = contactAt(at + E.xy) - contactAt(at - E.xy);
  vec4 along = contactAt(at + E.yx) - contactAt(at - E.yx);
  vec4 faces = -(across * wind.x + along * wind.y) / (2.0 * E.x); // 1 before it, -1 behind it
  float grown = vLife.z;
  // Wind also closes a low gap below a wall, so there the wall counts and not its feet.
  float heavy = smoothstep(0.15, 0.9, here.w);
  // Whatever the world is like, some ground lies against the foot of a wall.
  float lump = 0.8 + 1.7 * wavy(vAt, 19.0) + 0.7 * wavy(vAt.yx, 6.0);
  float away = max(here.z, 0.0);
  float lift = 0.6 * uBank.x * beneath * heavy * max(lump, 0.12) * (1.0 - 0.7 * grown * smoothstep(0.1, 0.9, faces.z)) * exp(-pow(away / uBank.y, 1.3));
  // Each foot, peg, and bag has a small drift behind it, and a dent before it.
  float light = 1.0 - smoothstep(0.15, 0.7, wide);
  float shelter = 0.0;
  for (int i = 1; i <= 6; i++) {
    float far = 0.14 * float(i);
    vec2 before = contactAt(at - wind * far / vSize.w).xy * vSize.w;
    shelter += smoothstep(0.12, -0.05, before.x) * (1.0 - float(i) / 7.0) * (0.03 + 0.2 * min(before.y, 0.3));
  }
  lift += grown * light * min(0.6 * shelter, 0.12) * smoothstep(-0.06, 0.03, d);
  lift -= grown * 0.045 * light * hump((d - 0.1) / 0.17) * smoothstep(0.0, 0.8, faces.x);
  outColor = vec4(edge * lift, 0.0, 0.0, 0.0);
#endif
#else
  // Into the space of the thing: to its right, and ahead of it.
  vec2 at = vec2(dot(q, vec2(vSpot.w, -vSpot.z)), dot(q, vSpot.zw));
#ifndef HEAPED
  if (vLife.z > 1.5) {
    outColor = traced(at);
    return;
  }
#endif
  vec2 wind = vec2(dot(uWind, vec2(vSpot.w, -vSpot.z)), dot(uWind, vSpot.zw));
  vec2 half_ = vSize.xy;
  float h = vSize.z;
  bool stone = vLife.z > 0.5;
  float grown = vLife.x;
  float buried = vLife.y;
  vec2 side = vec2(-wind.y, wind.x);
  float s = dot(at, wind);
  float c = dot(at, side);
  float radius = stone ? 0.0 : min(vLife.z / 0.4, 1.0) * min(half_.x, half_.y);
  vec2 core = half_ - radius;
  float wide = dot(core, abs(side)) + radius;

  // Where the line of the wind through this place leaves the thing.
  float ci = clamp(c, -0.999 * wide, 0.999 * wide);
  vec2 on = side * ci;
  vec2 slant = max(abs(wind), 1e-3);
  vec2 sense = vec2(wind.x < 0.0 ? -1.0 : 1.0, wind.y < 0.0 ? -1.0 : 1.0);
  vec2 leaves = (half_ - sense * on) / slant;
  float leaving = min(leaves.x, leaves.y);
  // Round corners give way earlier.
  if (radius > 0.0)
    for (int i = 0; i < 5; i++) leaving -= max(boxed(on + wind * leaving, core) - radius, 0.0);
  float behind = s - leaving;
  vec2 near = at - clamp(at, -core, core);
  float d = max(length(near) - radius, 0.0);
  if (stone) {
    d = max(length(at) - wide, 0.0);
    near = at;
    behind = s - sqrt(max(wide * wide - ci * ci, 0.0));
  }
  float faces = d > 1e-3 ? -dot(normalize(near), wind) : 0.0; // 1 before it, -1 behind it
  // Gusts bend a drift as a whole. Its face stays smooth.
  float wander = ragged(vAt, 210.0);
  float bent = ragged(vAt.yx, 90.0);

  float lift = 0.0;
  float coarse = 0.0;
  float damp = 0.0;
  if (stone) {
    // A pointed tail in the lee, a hollow before it, and soil that has closed around its foot.
    float long_ = wide * 4.6 * (1.0 + 0.9 * wander);
    float t = clamp(behind / long_, 0.0, 1.0);
    float ridge = drift((c + 1.3 * bent * wide * t) / (wide * mix(1.15, 0.2, t)));
    lift += grown * 0.46 * h * ridge * (1.0 - t) * smoothstep(-0.9 * wide, 0.2 * wide, s);
    // At the very foot it is shallow, because the stone has settled into it.
    float hollow = hump((d - 0.25 * wide) / (0.6 * wide)) * smoothstep(-0.1, 0.8, faces) * mix(0.4, 1.0, smoothstep(0.0, 0.25 * wide, d));
    lift += grown * h * (0.05 * drift((d - 1.1 * wide) / (0.8 * wide)) * smoothstep(0.0, 0.9, faces) - 0.15 * hollow);
    coarse += grown * hollow * smoothstep(-0.1, 0.3, ragged(vAt, 7.0)) * 0.6;
    // Frost and heat break small pieces off it. They lie close by, and most of them where neither
    // wind nor water comes.
    float broken = d / ((0.5 + 0.9 * wide) * (1.0 - 0.4 * faces + 1.2 * ragged(vAt, 13.0)));
    coarse += 0.75 * exp(-broken * broken);
    lift += 0.12 * h * exp(-d / (0.3 * wide)) * (1.0 - grown * smoothstep(-0.2, 0.5, faces));
    // Without wind, a low skirt lies all around, hollow like any slope that small impacts wear
    // down, and what they have broken off the stone lies in it.
    float skirt = max(0.0, 1.0 - d / (1.15 * min(wide, 1.4 * h) * (1.0 + 0.5 * ragged(vAt, 11.0))));
    lift += vLife.w * 0.3 * min(h, 1.2 * wide) * skirt * skirt;
    coarse += vLife.w * 0.7 * hump(2.2 * skirt - 1.0) * smoothstep(-0.05, 0.25, ragged(vAt, 5.0));
#ifdef HEAPED
  } else {
    // What people have pushed there lies as steep as soil can, load beside load, with its hollow in front.
    float load = 0.3 * abs(sin((at.x + at.y) * 1.25 + 3.0 * wander)) + 0.5 * ragged(vAt, 9.0);
    float pushed = vLife.w * h;
    lift += pushed * 0.4 * smoothstep(0.0, 1.0, 1.0 - (d - 0.25 * load) / (0.62 * h * (0.75 + 0.25 * vLife.w)));
    lift -= pushed * 0.03 * hump((d - 0.95 * h) / (0.4 * h));
#else
  } else {
    // The crescent before the wall. When nobody shovels any more, it moves up to the wall.
    float crest = mix(0.62, 0.2, buried) * h * (1.0 + 0.6 * wander);
    // At the corners the wind slips by, so the crescent swings wide of them and thins out.
    vec2 broad = half_ + 0.35 * h;
    float round_ = (length(at / broad) - 1.0) * min(broad.x, broad.y) + 0.35 * h;
    float r = mix(d, max(round_, 0.0), 0.6 * (1.0 - buried)) - crest;
    float before = smoothstep(-0.2, 0.85, faces) * (1.0 + 1.1 * wander);
    float ridge = drift(r < 0.0 ? r / mix(0.45 * h, crest * 2.4, buried) : r / (1.5 * h));
    lift += grown * h * mix(0.13, 0.36, buried) * ridge * before * (1.0 + 0.8 * bent);
    lift -= grown * h * 0.07 * (1.0 - buried) * hump(d / (0.34 * h)) * smoothstep(0.0, 0.5, faces);
    // The windward corners.
    for (int i = -1; i <= 1; i += 2) {
      vec2 out_ = side * float(i);
      vec2 corner = core * vec2(out_.x < 0.0 ? -1.0 : 1.0, out_.y < 0.0 ? -1.0 : 1.0) + out_ * radius;
      vec2 rel = at - corner;
      vec2 e = vec2(dot(rel, wind) / h - 0.35, dot(rel, out_) / h - 0.15) / vec2(0.85, 0.36);
      float dug = exp(-dot(e, e));
      lift -= grown * h * 0.095 * dug * (1.0 - 0.7 * buried);
      coarse += grown * dug * (1.0 - 0.8 * buried);
    }
    // The lee: two wings that start at the sides, run together, and end in one point.
    float long_ = driftSize(2.0 * wide, h) * mix(2.7, 3.9, buried) * (1.0 + 0.25 * uBank.z) * (1.0 + 0.6 * wander);
    float t = clamp(behind / long_, 0.0, 1.0);
    float off = c + 0.7 * bent * t * wide;
    float apart = wide * 0.82 * (1.0 - smoothstep(0.0, 0.85, t));
    float thick = wide * mix(0.5, 0.42, t);
    float left = drift((off + apart) / thick);
    float right = drift((off - apart) / thick);
    float wings = left + right - left * right;
    float full = 1.0 - smoothstep(0.3, 1.2, abs(off) / (wide * mix(1.0, 0.25, t)));
    float shape = max(wings, full * mix(0.3, 1.0, buried));
    float along = smoothstep(-0.9 * h, 0.8 * h, behind) * (1.0 - t) * (1.0 - t * t);
    lift += grown * h * mix(0.27 + 0.1 * uBank.z, 0.68, buried) * shape * along;
    // Rain runs off the roof and washes a line around the house.
    float drip = uRain * hump((d - 0.42) / 0.2);
    lift -= 0.035 * drip;
    coarse += 0.6 * drip;
    damp += uRain * 0.8 * hump((d - 0.3) / 0.55);
#endif
  }
  outColor = vec4(lift, 0.0, coarse, damp);
#endif
}
`;
