/**
 * Works out the large weather of a planet on one day, in a small map. Goes with `SCREEN_VERTEX`.
 *
 * Every line has its line in `weather-field.ts`, which says the same about single places. Whoever changes
 * one changes the other, and `node tools/weather.ts` tells how far they are apart on a real card.
 */

import { ARM } from '../../core/planet/weather-systems.ts';
import { BENDS, EARLY, GRADIENTS, STORM, SWIRLS } from '../weather-field.ts';

/** So many whirls can turn the air at once, and so many of them belong to storms, of which there are at most so many. */
export const MOST_WINDINGS = 48;
export const MOST_STORM_LOWS = 16;
export const MOST_STORMS = 3;

/** Swirls smaller than so many texels are left out, and those of twice that size are whole. */
const SHARPEST = 1.8;

const float = (value: number): string => value.toFixed(5);
const both = ([from, to]: readonly [number, number]): string => `${float(from)}, ${float(to)}`;
const span = ({ from, to }: { from: number; to: number }): string => both([from, to]);

export const WEATHER_FIELD_FRAGMENT = /* glsl */ `
precision highp float;
precision highp int;
precision highp sampler2D;
uniform float uOffset; // longitude of the left border, beside where the drift has brought it
uniform float uLocked; // 1 where the star never moves
uniform float uBelted; // share of belts
uniform float uStretch; // how far rotation draws weather out
uniform vec2 uBelts; // radians in a day by which belts go ahead, and what the town goes ahead
uniform vec4 uLayers; // weight and age of both layers
uniform vec3 uShifts[2];
uniform int uCount;
uniform vec4 uWindings[${MOST_WINDINGS}]; // middle, radius
uniform vec3 uTwists[${MOST_WINDINGS}]; // how far each has turned both layers, and how much cloud it has
uniform sampler2D uRanks; // normal values
uniform vec2 uRankAt; // the lowest raw value, and the step from one to the next
uniform vec3 uTown[3]; // east, up, south
uniform int uStorms;
uniform vec4 uFront[${MOST_STORMS}]; // reach, side, how tightly it winds, how much of the storm there is
uniform vec4 uCourse[${MOST_STORMS}]; // direction that it goes, where its cloud ends behind and ahead, how far it opens the sky
uniform int uStormCount;
uniform vec3 uStormLows[${MOST_STORM_LOWS}]; // way past the town, strength, and the storm that it belongs to
uniform float uEdge; // normal value at which clouds begin
in vec2 vUv;
layout(location = 0) out vec4 outFirst; // where the first layer comes from, and the normal value of the weather
layout(location = 1) out vec4 outSecond; // where the second layer comes from

const float PI = 3.14159265;
const vec3 SLOPES[16] = vec3[](${GRADIENTS.map((slope) => `vec3(${slope.map((c) => c.toFixed(1)).join(', ')})`).join(', ')});

float corner(ivec3 at, vec3 to) {
  uint h = uint(at.x) * 0x8da6b343u ^ uint(at.y) * 0xd8163841u ^ uint(at.z) * 0xcb1ab31fu;
  h = (h ^ (h >> 15)) * 0x2c1b3c6du;
  h ^= h >> 12;
  return dot(SLOPES[h & 15u], to);
}
float swirl(vec3 at) {
  vec3 whole = floor(at);
  ivec3 i = ivec3(whole);
  vec3 f = at - whole;
  vec3 e = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
  vec4 low = vec4(
    corner(i, f), corner(i + ivec3(1, 0, 0), f - vec3(1.0, 0.0, 0.0)),
    corner(i + ivec3(0, 1, 0), f - vec3(0.0, 1.0, 0.0)), corner(i + ivec3(1, 1, 0), f - vec3(1.0, 1.0, 0.0))
  );
  vec4 high = vec4(
    corner(i + ivec3(0, 0, 1), f - vec3(0.0, 0.0, 1.0)), corner(i + ivec3(1, 0, 1), f - vec3(1.0, 0.0, 1.0)),
    corner(i + ivec3(0, 1, 1), f - vec3(0.0, 1.0, 1.0)), corner(i + ivec3(1), f - vec3(1.0))
  );
  vec4 plane = mix(low, high, e.z);
  vec2 line = mix(plane.xy, plane.zw, e.y);
  return mix(line.x, line.y, e.x);
}

/** Where the air of a layer has come from, before lows and belts carried it to a place. */
vec3 carried(vec3 p, int which, float age) {
  for (int i = 0; i < uCount; i++) {
    vec3 m = uWindings[i].xyz;
    float near = dot(p, m);
    float away = 2.0 * (1.0 - near) / (uWindings[i].w * uWindings[i].w);
    if (away >= 5.0) continue;
    float angle = uTwists[i][which] * exp(-away) * (1.0 - smoothstep(3.5, 5.0, away));
    float c = cos(angle);
    p = p * c + cross(m, p) * sin(angle) + m * near * (1.0 - c);
  }
  float back = -(uBelts.x * cos(6.0 * asin(clamp(p.y, -1.0, 1.0))) - uBelts.y) * age;
  float s = sin(back);
  float c = cos(back);
  p = vec3(p.x * c - p.z * s, p.y * uStretch, p.x * s + p.z * c);
  vec3 bend = p * ${float(BENDS.parts)} + uShifts[which];
  float bx = swirl(bend);
  float bz = swirl(bend + vec3(31.0, 0.0, 17.0));
  return p + vec3(bx * ${float(BENDS.wide)}, bz * ${float(BENDS.high)}, bz * ${float(BENDS.wide)});
}
/** \`texel\` is the way between two texels there. Where lows wind the weather tight, small swirls fall between them. */
float swirlsOf(vec3 at, int which, float texel) {
  float sum = 0.0;
${SWIRLS.map(
  ({ parts, weight }) =>
    `  sum += ${float(weight)} * (1.0 - smoothstep(0.5, 1.0, ${float(SHARPEST * parts)} * texel)) * swirl(at * ${float(parts)} + uShifts[which]);`,
).join('\n')}
  return sum;
}
float squeezed(vec3 at) {
  vec3 a = dFdx(at);
  vec3 b = dFdy(at);
  return sqrt(max(dot(a, a), dot(b, b)));
}

/** As \`passedOver\` in \`weather-systems.ts\`, for a band that stands in the middle of its cloud. */
float partOf(float along, float beside, float wound) {
  float r = max(length(vec2(along, beside)), ${float(ARM.core)});
  float inward = max(-log(r), 0.0);
  float outward = max(r - 1.0, 0.0);
  float edge = wound * ((${float(ARM.lags)} + ${float(ARM.winds)} * inward) * inward - (${float(ARM.lags)} + ${float(ARM.bends)} * outward) * outward);
  float turn = (${float(0.5 * ARM.band)} + edge - atan(along, -beside) + ${float(ARM.before)}) / (2.0 * PI);
  float behind = fract(turn) * 2.0 * PI - ${float(ARM.before)};
  float width = ${float(ARM.band)} * (r < 1.0 ? pow(r, ${float(ARM.narrows)}) : 1.0 - ${float(ARM.tapers.share)} * smoothstep(${span(ARM.tapers)}, r));
  return behind * r / width;
}
/** How far a storm fills the sky over a place, and how far it empties it. */
vec2 stormAt(int storm, vec3 at) {
  vec4 front = uFront[storm];
  vec4 course = uCourse[storm];
  float rise = dot(at, uTown[1]);
  if (front.w <= 0.0 || rise < -0.5) return vec2(0.0);
  vec2 flat_ = vec2(dot(at, uTown[0]), dot(at, uTown[2])) * sqrt(2.0 / (1.0 + rise)) / front.x;
  vec2 way = vec2(sin(course.x), cos(course.x));
  float ahead = dot(flat_, way);
  float aside = front.y * dot(flat_, vec2(way.y, -way.x));
  float from = abs(aside - ${float(STORM.beside)} + ${float(STORM.bows)} * ahead * ahead);
  float fills = (1.0 - smoothstep(${both([STORM.wide - STORM.soft, STORM.wide + STORM.soft])}, from))
    * smoothstep(course.y - ${float(STORM.ends)}, course.y + ${float(STORM.ends)}, ahead)
    * (1.0 - smoothstep(course.z - ${float(STORM.ends)}, course.z + ${float(STORM.ends)}, ahead));
  float clears = 0.0;
  for (int i = 0; i < uStormCount; i++) {
    if (int(uStormLows[i].z) != storm) continue;
    float strength = uStormLows[i].y;
    float along = ahead - uStormLows[i].x;
    float away = length(vec2(along, aside - 1.0));
    if (strength <= 0.0 || away >= ${float(ARM.ends.to)}) continue;
    float part = partOf(along, aside - 1.0, front.z);
    float armed = smoothstep(${both(STORM.arm.begins)}, part) * (1.0 - smoothstep(${both(STORM.arm.ends)}, part)) * (1.0 - smoothstep(${span(STORM.arm)}, away));
    float core = ${float(STORM.middle.share)} * (1.0 - smoothstep(${span(STORM.middle)}, away));
    fills = 1.0 - (1.0 - fills) * (1.0 - strength * max(armed, core));
    float dry = smoothstep(0.9, 1.9, part) * (1.0 - smoothstep(2.1, 3.3, part)) * smoothstep(0.1, 0.5, away) * (1.0 - smoothstep(1.2, 2.2, away));
    float fair = smoothstep(-1.9, -0.9, part) * (1.0 - smoothstep(-0.9, 0.1, part)) * smoothstep(0.3, 0.8, away) * (1.0 - smoothstep(1.4, 2.4, away));
    clears = 1.0 - (1.0 - clears) * (1.0 - strength * max(${float(STORM.dry)} * dry, ${float(STORM.fair)} * fair));
  }
  return vec2(fills, clears) * front.w;
}

void main() {
  float longitude = (vUv.x - 0.5) * 2.0 * PI - uOffset;
  float latitude = (vUv.y - 0.5) * PI;
  vec3 at = vec3(cos(latitude) * cos(longitude), sin(latitude), cos(latitude) * sin(longitude));
  float early = uLocked > 0.5
    ? ${float(EARLY.star)} * smoothstep(-0.1, 0.95, at.y)
    : ${float(EARLY.belt)} * uBelted * cos(6.0 * latitude);
  for (int i = 0; i < uCount; i++) {
    vec3 between = at - uWindings[i].xyz;
    float away = dot(between, between) / (uWindings[i].w * uWindings[i].w);
    if (away < 5.0) early += ${float(EARLY.low)} * uTwists[i].z * exp(-away) * (1.0 - smoothstep(3.5, 5.0, away)) * smoothstep(0.0, 0.12, away);
  }
  vec3 first = carried(at, 0, uLayers.y);
  vec3 second = carried(at, 1, uLayers.w);
  float raw = early + uLayers.x * swirlsOf(first, 0, squeezed(first)) + uLayers.z * swirlsOf(second, 1, squeezed(second));
  int last = textureSize(uRanks, 0).x - 1;
  float place = clamp((raw - uRankAt.x) / uRankAt.y, 0.0, float(last) - 0.001);
  int before = int(place);
  float usual = mix(texelFetch(uRanks, ivec2(before, 0), 0).r, texelFetch(uRanks, ivec2(before + 1, 0), 0).r, fract(place));
  // Each storm that comes joins what others have left.
  vec2 storm = vec2(0.0);
  for (int i = 0; i < uStorms; i++) storm = 1.0 - (1.0 - storm) * (1.0 - stormAt(i, at));
  storm.y *= 1.0 - storm.x;
  float normal = mix(usual, uEdge - ${float(STORM.clears)} + ${float(STORM.gaps)} * (usual - uEdge), storm.y * uCourse[0].w);
  normal = mix(normal, uEdge + ${float(STORM.fills)} + ${float(STORM.heaps)} * max(usual - uEdge, ${float(STORM.deepest)}), storm.x);
  // Rotation draws weather out. Its small part keeps its size, so what one way loses the others gain.
  outFirst = vec4(first / sqrt(uStretch), normal);
  outSecond = vec4(second / sqrt(uStretch), 1.0);
}
`;
