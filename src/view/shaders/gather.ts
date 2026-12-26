/** Adds up small pictures with shifted samples to one of the size of the canvas. */

import { RAY } from './passes.ts';

/**
 * Each small picture is drawn with its samples shifted by a part of a pixel, so that a few of them
 * together have looked at every pixel of the canvas. This pass lays the new one over what the ones
 * before have gathered. What has moved on the screen because the eye did is looked up where it was,
 * and what has changed in any other way is cut to the colors that the new picture has around it.
 *
 * The fourth value counts how much a pixel has gathered: 1 is a sample right in its middle.
 */
export const GATHER_FRAGMENT = /* glsl */ `
precision highp float;
${RAY}
uniform sampler2D uImage; // the new picture, as it is to be shown
uniform sampler2D uDepth;
uniform sampler2D uGathered;
uniform vec3 uForward;
uniform mat4 uBefore; // from a place relative to the eye to where the last picture showed it
uniform vec3 uTravelled; // way of the eye since then, in meters
uniform vec2 uShift; // way of the samples, in pixels of the new picture
uniform vec3 uMemory; // most that is gathered where the picture stands still, where it moves, and at rest
uniform float uRests; // 1 if nothing at all has changed since the last picture
in vec2 vUv;
layout(location = 0) out vec4 outColor;

/** How far a color may lie from the mean around it, in deviations: while still, and moving. */
const vec2 ROOM = vec2(1.6, 1.1);
/** What is left of the count where a color had to be cut. */
const float KEPT = 1.5;
/**
 * How fast a sample loses its weight with the square of its distance: while still, and moving. In a
 * picture that moves, one that counted for its own pixel alone would stand out as a dot.
 */
const vec2 FALLS = vec2(2.29, 0.9);

/** Brightness and two differences of color. Boxes around colors are tighter in this form. */
vec3 split(vec3 c) {
  return vec3(dot(c, vec3(0.25, 0.5, 0.25)), 0.5 * (c.r - c.b), dot(c, vec3(-0.25, 0.5, -0.25)));
}
vec3 joined(vec3 c) {
  float t = c.x - c.z;
  return vec3(t + c.y, c.x + c.z, t - c.y);
}

/** Reads between pixels without blurring (Catmull and Rom), in five steps instead of sixteen. */
vec4 gatheredAt(vec2 uv, vec2 size) {
  vec2 at = uv * size;
  vec2 middle = floor(at - 0.5) + 0.5;
  vec2 f = at - middle;
  vec2 w0 = f * (-0.5 + f * (1.0 - 0.5 * f));
  vec2 w1 = 1.0 + f * f * (-2.5 + 1.5 * f);
  vec2 w2 = f * (0.5 + f * (2.0 - 1.5 * f));
  vec2 w3 = f * f * (-0.5 + 0.5 * f);
  vec2 w12 = w1 + w2;
  vec2 a = (middle - 1.0) / size;
  vec2 b = (middle + w2 / w12) / size;
  vec2 c = (middle + 2.0) / size;
  vec4 sum = textureLod(uGathered, b, 0.0) * (w12.x * w12.y);
  float weight = w12.x * w12.y;
  sum += textureLod(uGathered, vec2(b.x, a.y), 0.0) * (w12.x * w0.y);
  sum += textureLod(uGathered, vec2(a.x, b.y), 0.0) * (w0.x * w12.y);
  sum += textureLod(uGathered, vec2(c.x, b.y), 0.0) * (w3.x * w12.y);
  sum += textureLod(uGathered, vec2(b.x, c.y), 0.0) * (w12.x * w3.y);
  weight += w12.x * w0.y + w0.x * w12.y + w3.x * w12.y + w12.x * w3.y;
  return max(sum / weight, vec4(0.0));
}

void main() {
  vec2 size = vec2(textureSize(uGathered, 0));
  vec2 small = vec2(textureSize(uImage, 0));
  vec2 finer = size / small;
  vec2 at = vUv * small + uShift;
  ivec2 base = ivec2(floor(at));
  ivec2 last = ivec2(small) - 1;
  vec3 colors[9];
  vec3 mean = vec3(0.0);
  vec3 square = vec3(0.0);
  float nearest = 1.0;
  for (int i = 0; i < 9; i++) {
    ivec2 one = base + ivec2(i % 3, i / 3) - 1;
    ivec2 texel = clamp(one, ivec2(0), last);
    vec3 color = split(texelFetch(uImage, texel, 0).rgb);
    colors[i] = color;
    mean += color;
    square += color * color;
    // At an outline, the background moves along with what stands before it.
    nearest = min(nearest, texelFetch(uDepth, texel, 0).r);
  }
  mean /= 9.0;
  vec3 spread = sqrt(max(square / 9.0 - mean * mean, vec3(0.0)));

  vec3 ray = rayAt(vUv + uShift / small);
  vec4 clip = nearest >= 1.0
    ? uBefore * vec4(ray, 0.0)
    : uBefore * vec4(ray * axisDistance(nearest) / dot(ray, uForward) + uTravelled, 1.0);
  vec2 from = clip.xy / clip.w * 0.5 + 0.5;
  float moved = length((from - vUv) * size);
  float moves = smoothstep(0.0, 1.0, moved);
  vec3 exact = vec3(0.0);
  float weight = 0.0;
  for (int i = 0; i < 9; i++) {
    vec2 off = (vec2(base + ivec2(i % 3, i / 3) - 1) + 0.5 - at) * finer;
    float near = exp(-mix(FALLS.x, FALLS.y, moves) * dot(off, off));
    exact += colors[i] * near;
    weight += near;
  }
  vec4 gathered = vec4(0.0);
  // A picture that stands still is copied exactly, or it would blur a little each time.
  if (moved < 0.02) gathered = texelFetch(uGathered, ivec2(gl_FragCoord.xy), 0);
  else if (clip.w > 0.0 && all(greaterThan(from, vec2(0.0))) && all(lessThan(from, vec2(1.0))))
    gathered = gatheredAt(from, size);
  vec3 known = split(gathered.rgb);
  float count = min(gathered.a, uRests > 0.5 ? uMemory.z : mix(uMemory.x, uMemory.y, moves));
  if (uRests < 0.5) {
    vec3 room = spread * mix(ROOM.x, ROOM.y, moves) + 0.004;
    vec3 off = abs(known - mean) / room;
    float over = max(off.x, max(off.y, off.z));
    if (over > 1.0) {
      known = mean + (known - mean) / over;
      // What had to be cut is worth less, but not nothing, or single samples would stand out.
      count = max(count / over, min(count, KEPT));
    }
  }

  // Where little has been gathered, the samples of one picture are too far apart. They are spread
  // along the edge that runs through them, so that it has no stairs.
  vec3 color = exact + known * count;
  float sum = weight + count;
  if (sum < 1.0) {
    vec2 slope = vec2(
      colors[2].x + 2.0 * colors[5].x + colors[8].x - colors[0].x - 2.0 * colors[3].x - colors[6].x,
      colors[6].x + 2.0 * colors[7].x + colors[8].x - colors[0].x - 2.0 * colors[1].x - colors[2].x);
    float steep = length(slope);
    vec2 across = steep > 1e-4 ? slope / steep : vec2(1.0, 0.0);
    float edge = smoothstep(0.04, 0.4, steep);
    vec3 soft = vec3(0.0);
    float all_ = 0.0;
    for (int i = 0; i < 9; i++) {
      vec2 off = vec2(base + ivec2(i % 3, i / 3) - 1) + 0.5 - at;
      float a = dot(off, across);
      float b = dot(off, vec2(-across.y, across.x));
      float w = exp(-a * a * mix(1.9, 2.8, edge) - b * b * mix(1.9, 0.6, edge));
      soft += colors[i] * w;
      all_ += w;
    }
    float lacks = 1.0 - sum;
    color += soft / all_ * lacks;
    sum = 1.0;
    weight = max(weight, 0.0);
  }
  outColor = vec4(clamp(joined(color / sum), 0.0, 1.0), count + weight);
}
`;

/**
 * Brings what has been gathered to the canvas. Adding up shifted samples softens a picture a little,
 * so it is sharpened by as much as its surroundings allow, without halos (after RCAS by AMD,
 * https://github.com/GPUOpen-Effects/FidelityFX-FSR).
 */
export const SHARPEN_FRAGMENT = /* glsl */ `
precision highp float;
uniform sampler2D uImage;
uniform float uSharp; // 0 leaves the picture as it is
in vec2 vUv;
layout(location = 0) out vec4 outColor;
float hash(vec2 p) {
  vec3 q = fract(vec3(p.xyx) * 0.1031);
  q += dot(q, q.yzx + 33.33);
  return fract((q.x + q.y) * q.z);
}
void main() {
  ivec2 at = ivec2(gl_FragCoord.xy);
  ivec2 last = textureSize(uImage, 0) - 1;
  vec3 color = texelFetch(uImage, at, 0).rgb;
  vec3 a = texelFetch(uImage, clamp(at + ivec2(0, 1), ivec2(0), last), 0).rgb;
  vec3 b = texelFetch(uImage, clamp(at + ivec2(1, 0), ivec2(0), last), 0).rgb;
  vec3 c = texelFetch(uImage, clamp(at - ivec2(0, 1), ivec2(0), last), 0).rgb;
  vec3 d = texelFetch(uImage, clamp(at - ivec2(1, 0), ivec2(0), last), 0).rgb;
  vec3 low = min(min(a, b), min(c, d));
  vec3 high = max(max(a, b), max(c, d));
  // The most that can be taken from the neighbors before a color leaves the range of a screen.
  vec3 down = min(low, color) / (4.0 * high + 1e-4);
  vec3 up = (1.0 - max(high, color)) / (4.0 - 4.0 * low + 1e-4);
  vec3 most = min(down, up);
  float share = clamp(min(most.r, min(most.g, most.b)), 0.0, 0.1875) * uSharp;
  color = (color - (a + b + c + d) * share) / (1.0 - 4.0 * share);
  // As in FINISH_FRAGMENT: noise that nobody sees hides the steps of an 8-bit screen.
  float noise = hash(gl_FragCoord.xy) + hash(gl_FragCoord.xy + 17.3) - 1.0;
  outColor = vec4(color + noise / 255.0, 1.0);
}
`;
