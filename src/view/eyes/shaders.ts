/** What the eyes draw: how much warmth leaves each surface, and the picture made of it. */

import { FINISH } from '../objects/model.ts';
import { DECK_FINISH } from '../objects/shape.ts';
import { OBJECT_FRAGMENT } from '../shaders/object.ts';
import { RAY } from '../shaders/passes.ts';
import { TERRAIN_FRAGMENT } from '../shaders/terrain.ts';
import { pruned } from './prune.ts';

const MAIN = 'void main() {';

/**
 * The shader of a thing with another end. All that decides where the thing is, and what of it is
 * broken, torn, or carried away, stays the same, so both pictures always show the same shapes.
 */
function withMain(shader: string, main: string): string {
  const at = shader.lastIndexOf(MAIN);
  if (at < 0) throw new Error('This shader has no main function of its own.');
  return pruned(`${shader.slice(0, at)}${main}`);
}

/**
 * Watts per square meter on a scale of powers: 0 for nothing, 1 for a red-hot radiator. What takes
 * in heat is below 0.
 */
const SCALE = /* glsl */ `
float onScale(float watts) { return sign(watts) * log(1.0 + abs(watts) / 5.0) / log(1.0 + 1800.0 / 5.0); }
`;

/**
 * Written for each pixel, times how much of it is covered: warmth given off, warmth taken in, the
 * shape of the thing from dark to bright, and the cover itself.
 */
const WRITE = /* glsl */ `
${SCALE}
/** Stands where a thing has its shape, and says that this is the ground. */
const float GROUND_FORM = 2.0;
vec4 written(float watts, float form, float cover) {
  float at = onScale(watts);
  return vec4(max(at, 0.0), max(-at, 0.0), form, 1.0) * cover;
}
uniform sampler2D uWarmGround; // watts per square meter that the ground gives off
uniform float uWarmHalf;
float groundAtWork(vec2 at) {
  vec2 spot = at / uWarmHalf * 0.5 + 0.5;
  if (any(lessThan(spot, vec2(0.0))) || any(greaterThan(spot, vec2(1.0)))) return 0.0;
  return texture(uWarmGround, spot).r;
}
`;

export const warmTerrainFragment = (): string =>
  withMain(
    TERRAIN_FRAGMENT,
    /* glsl */ `
${WRITE}
void main() {
  float watts = groundAtWork(vPosition.xz);
  if (uVents > 0) {
    // Molten rock gives off tens of thousands of watts.
    float glows = molten(onPlanet(vPosition), length(cameraPosition - vPosition)).y;
    watts = max(watts, 60000.0 * pow(glows, 4.0));
  }
  outColor = written(watts, GROUND_FORM, 1.0);
}
`,
  );

export const warmObjectFragment = (): string =>
  withMain(
    OBJECT_FRAGMENT,
    /* glsl */ `
${WRITE}
uniform sampler2D uWarmth; // for each row of the plan: wall, pane, room, body
uniform float uWarmRows;
uniform float uSuit; // what a person outside gives off, or -1 for everything else
#ifdef HOSTED
uniform sampler2D uHosts; // row of the house around each guest
#endif

vec4 warmthOf(float row) {
  if (row > uWarmRows - 0.5) return vec4(0.0);
  return texelFetch(uWarmth, ivec2(0, int(row + 0.5)), 0);
}

void main() {
  vec3 coat = coatOf(vState.y);
  aging = vec4(wearOf(vState.y), coat.xy);
  hoar = coat.z;
#ifdef TORN
  if (isCarriedOff()) discard;
#endif
#if defined(BAR) && BAR == NEAR
  if (vBar.w < 1.0) discard;
#endif
  int finish = int(vKind.x + 0.5);
  float row = vState.x;
#ifdef HOSTED
  row = texelFetch(uHosts, ivec2(0, int(row + 0.5) - int(uFirstGuest)), 0).r;
#endif
  vec4 warmth = warmthOf(row);
  float open = clamp(vTrait.z, 0.0, 1.0);
  float watts = warmth.x;
  float cover = 1.0;
#ifdef FILM
  bool glass = vTrait.x > 0.9;
  float wreck = aging.y;
  bool burned = isBurned(vState.w);
#ifndef HOSTED
  if (glass && (wreck > 0.0 || burned) && brokenAt(burned ? 1.6 : smoothstep(0.1, 0.8, wreck), 0.02).x > 0.5) discard;
#endif
  if (!glass && (wreck > 0.0 || burned)) {
    float weak = texture(uNoise, vLocal / vec3(9.0, 23.0, 23.0) + vState.z).r * 0.7
      + texture(uNoise, vLocal / vec3(1.6, 4.0, 4.0)).g * 0.3;
    if (weak > (burned ? 0.39 : mix(0.95, 0.5, wreck))) discard;
  }
  watts = warmth.y;
  open = 1.0;
  // No warmth shines through real glass. This eye still sees a little of who is behind it.
  cover = glass ? 0.55 : 0.8;
#elif defined(HOSTED)
  // Clothes are little warmer than a room. The difference is drawn larger, or people would be lost.
  watts = warmth.z + 8.0 * (warmth.w - warmth.z);
  open = clamp(vTrait.x, 0.0, 1.0);
#else
  if (uSuit >= 0.0) watts = uSuit;
  else if ((finish == ${FINISH.room} || finish == ${FINISH.membrane} || finish == ${FINISH.lamp}) && int(vKind.y + 0.5) != int(uOutside + 0.5)) {
    // What a pane lets out is less than what lies behind it.
    watts = 0.7 * warmth.z;
    // Cloth can be a lampshade in a room, or the wall itself. Only the wall sees the sky.
    if (finish == ${FINISH.membrane}) watts = mix(watts, warmth.x, smoothstep(0.02, 0.12, vTrait.z));
    if (finish == ${FINISH.room}) {
      open = clamp(vTrait.x, 0.0, 1.0);
      // A shell can have slits that nobody meant. The back of a room in one of them is wall, or it
      // would look as if warmth leaked there.
      if (!gl_FrontFacing) watts = warmth.x;
    }
#ifdef TORN
    // People cut sick beds, and new plants grow back in tufts, as in the ordinary picture.
    float plant = smoothstep(1.02, 1.2, vColor.g / max(max(vColor.r, vColor.b), 0.001));
    if (aging.w > 0.0 && plant > 0.3 && texture(uNoise, vLocal / vec3(3.1, 0.9, 0.9)).r * 0.6 + 0.2 < aging.w) discard;
#endif
  } else if (finish == ${FINISH.soil}) {
    // The soil against a wall is warm at the wall and as cold as the land at its foot.
    watts = max(groundAtWork(vPosition.xz), warmth.x * smoothstep(0.1, 1.6, vLocal.y));
  } else if (finish == ${FINISH.rock} || finish == ${DECK_FINISH}) watts = 0.0;
#if defined(BAR)
  // Rails and ropes are out in the cold.
  if (uSuit < 0.0) watts = 0.0;
#endif
#endif
  // A surface seen from the side sends less of its warmth this way, and one that faces the cold sky
  // is a little colder. That keeps round things round.
  vec3 n = unit(vNormal);
  vec3 eye = normalize(seenFrom(vPlace[3].xz, cameraPosition) - vPosition);
  float facing = abs(dot(n, eye));
  float form = mix(0.55, 1.0, sqrt(open)) * mix(0.5, 1.0, smoothstep(0.0, 0.8, facing)) * (0.92 - 0.16 * n.y);
  // A round body glows in its middle and cools toward its outline.
  if (uSuit >= 0.0) form = mix(0.35, 1.15, pow(facing, 1.4)) * mix(0.55, 1.0, open) * (1.0 - 0.1 * n.y);
  outColor = written(watts, form, cover);
}
`,
  );

/** Lays the warmth over the finished picture. Its colors are those of a screen, as in that picture. */
export const HEAT_FRAGMENT = /* glsl */ `
precision highp float;
${RAY}
uniform sampler2D uImage; // the finished picture
uniform sampler2D uBefore; // what was seen before this eye opened
uniform sampler2D uDrawn; // see WRITE, with coarser copies for the glow
uniform sampler2D uDepth;
uniform sampler2D uAirKept;
uniform vec3 uForward;
uniform vec3 uStarDirection;
uniform float uShadowOn; // 0 on a world without a star
uniform float uShare; // how far this eye has opened, from 0 to 1
in vec2 vUv;
layout(location = 0) out vec4 outColor;

const vec3 DEEP = vec3(0.012, 0.022, 0.05);
const vec3 NIGHT = vec3(0.085, 0.15, 0.275);
const vec3 PALE = vec3(0.33, 0.45, 0.61);
const vec3 EMBER = vec3(0.27, 0.105, 0.15);
const vec3 RUST = vec3(0.62, 0.23, 0.13);
const vec3 AMBER = vec3(0.93, 0.5, 0.17);
const vec3 GOLD = vec3(1.0, 0.78, 0.42);
const vec3 CREAM = vec3(1.0, 0.96, 0.87);
const vec3 HOLLOW = vec3(0.02, 0.09, 0.15);

/** From a dull red over amber to nearly white. */
vec3 warmColor(float at) {
  vec3 color = mix(EMBER, RUST, smoothstep(0.12, 0.34, at));
  color = mix(color, AMBER, smoothstep(0.32, 0.52, at));
  color = mix(color, GOLD, smoothstep(0.52, 0.74, at));
  return mix(color, CREAM, smoothstep(0.74, 1.0, at));
}

float bspline(float x) { x = abs(x); return x < 1.0 ? (4.0 + x * x * (3.0 * x - 6.0)) / 6.0 : x < 2.0 ? pow(2.0 - x, 3.0) / 6.0 : 0.0; }
/** A coarser copy without its corners. */
float softly(float level) {
  vec2 size = vec2(textureSize(uDrawn, int(level)));
  vec2 spot = vUv * size - 0.5;
  vec2 base = floor(spot);
  float sum = 0.0;
  for (int y = -1; y <= 2; y++)
    for (int x = -1; x <= 2; x++) {
      vec2 at = base + vec2(x, y);
      float w = bspline(spot.x - at.x) * bspline(spot.y - at.y);
      sum += w * textureLod(uDrawn, (at + 0.5) / size, level).r;
    }
  return sum;
}

void main() {
  vec3 seen = texture(uImage, vUv).rgb;
  vec4 warm = texture(uDrawn, vUv);
  float light = dot(seen, vec3(0.299, 0.587, 0.114));
  // Lamps give light here and hardly any warmth. By night, their light is what has little blue.
  float night = uShadowOn > 0.5 ? 1.0 - smoothstep(-0.1, 0.12, uStarDirection.y) : 1.0;
  light = mix(light, min(light, seen.b), night);
  // The land keeps its shapes and its air, in the blue of a night without lamps.
  // By day it sinks further, so that a warm wall is never darker than the ground before it.
  float low = light / (mix(0.95, 0.35, night) + light);
  vec3 cold = low < 0.4 ? mix(DEEP, NIGHT, low / 0.4) : mix(NIGHT, PALE, (low - 0.4) / 0.6);
  float form = warm.a > 0.01 ? warm.b / warm.a : 1.0;
  float isThing = warm.a > 0.01 ? 1.0 - smoothstep(1.2, 1.9, form) : 0.0;
  form = mix(1.0, form, isThing);
  // What people built and what has gone cold has to stand out from the land, or nobody finds it.
  float cover = clamp(warm.a, 0.0, 1.0);
  cold = mix(cold, mix(NIGHT, PALE, 0.22) * form * form, 0.75 * cover * (1.0 - smoothstep(0.0, 0.1, warm.r)) * isThing);
  float gives = warm.r;
  float takes = warm.g;
  // Thick air lies before what is far away.
  float kept = dot(texture(uAirKept, vUv).rgb, vec3(0.333));
  float clear = mix(0.25, 1.0, sqrt(clamp(kept, 0.0, 1.0)));
  // First the picture cools down, and then the warm places appear, the warmest ones first.
  float cools = smoothstep(0.0, 0.6, uShare);
  float shows = smoothstep(0.0, 0.3, (uShare - 0.3) / 0.7 * 1.3 - (1.0 - clamp(gives, 0.0, 1.0)));
  float share = smoothstep(0.02, 0.26, gives) * clear;
  vec3 color = mix(cold, warmColor(gives) * form, share * shows);
  color = mix(color, HOLLOW * (0.6 + 1.2 * low), smoothstep(0.02, 0.4, takes) * 0.85);
  float glow = softly(3.0) * 0.4 + softly(4.0) * 0.35 + softly(5.0) * 0.25;
  color += mix(RUST, AMBER, clamp(glow * 1.6, 0.0, 1.0)) * pow(glow, 1.2) * 0.8 * (1.0 - 0.8 * share) * shows;
  color = mix(texture(uBefore, vUv).rgb, color, cools);
  outColor = vec4(color, dot(color, vec3(0.299, 0.587, 0.114)));
}
`;
