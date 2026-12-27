/** The bed of the sea where the tide has left it. A trial. `src/view/sea-bed.ts` lays it out. */

/** What everything that knows the bed reads. */
export const BED = /* glsl */ `
uniform highp sampler2D uBedMap; // depth of the water that stands there, or below 0 how far the ground is above it; rise along x and z; share of mud, or below 0 how far the ground is above half a meter below high water
uniform vec4 uBed; // middle along x and z, half the width, or 0 without a bed; meters that the sea has fallen
uniform vec4 uBedSand; // meters between two ripples; height above the water at which sand begins to look dry, in meters; way of the waves at the shore, along x and z
/** Share of a place that the bed is responsible for, from 0 to 1. */
float bedShare(vec2 at) {
  if (uBed.z <= 0.0) return 0.0;
  vec2 q = abs(at - uBed.xy) / uBed.z;
  return smoothstep(0.985, 0.95, max(q.x, q.y));
}
vec4 bedAt(vec2 at, vec2 dx, vec2 dy) {
  float scale = 0.5 / uBed.z;
  vec2 uv = (at - uBed.xy) * scale + 0.5;
  vec2 size = vec2(textureSize(uBedMap, 0));
  float wide = max(length(dx), length(dy)) * scale * size.x;
  vec4 far = textureGrad(uBedMap, uv, dx * scale, dy * scale);
  if (wide > 1.5) return far;
  // Close by, a cubic B-spline, or every pool would have the corners of the map.
  vec2 q = uv * size - 0.5;
  vec2 f = fract(q);
  q -= f;
  vec2 f2 = f * f;
  vec2 f3 = f2 * f;
  vec2 w0 = (1.0 - f) * (1.0 - f) * (1.0 - f) / 6.0;
  vec2 w1 = (4.0 - 6.0 * f2 + 3.0 * f3) / 6.0;
  vec2 low = w0 + w1;
  vec2 a = (q - 0.5 + w1 / low) / size;
  vec2 b = (q + 1.5 + f3 / 6.0 / (1.0 - low)) / size;
  vec4 near = mix(
    mix(textureLod(uBedMap, b, 0.0), textureLod(uBedMap, vec2(a.x, b.y), 0.0), low.x),
    mix(textureLod(uBedMap, vec2(b.x, a.y), 0.0), textureLod(uBedMap, a, 0.0), low.x), low.y);
  return mix(near, far, smoothstep(0.7, 1.5, wide));
}
/** Height above high water, for places near it. Below 0.5 m under it, only that they are lower. */
float aboveHighAt(vec4 bed) { return -bed.w - 0.5; }
/** Share of a bed that the sea covers at all. Waves climb a little higher than the still water. */
float everWet(vec4 bed) { return smoothstep(0.62, 0.3, aboveHighAt(bed)); }
/**
 * What the last high water has left where its waves turned: pebbles, crumbs of rock, and pumice. Each
 * wave ran up in a tongue and pushed them into an arc. The arcs meet in points that show to the sea,
 * with most of it along the upper edge. Returns how much of the ground it covers, from 0 to 1.
 */
float strandAt(vec2 at, vec4 bed) {
  float high = aboveHighAt(bed);
  if (high < -0.45 || high > 0.9) return 0.0;
  vec4 far = textureLod(uNoise, cutAt(at / 88.0 + 4.0), 0.0);
  vec4 tongue = textureLod(uNoise, cutAt(at / 23.0 + 1.0), 0.0);
  float top = 0.16 + 0.2 * far.r - 0.3 * abs(2.0 * tongue.g - 1.0);
  float older = 0.42 + 0.2 * far.g - 0.26 * abs(2.0 * tongue.b - 1.0);
  float a = high - top;
  float b = high - older;
  float heaps = textureLod(uNoise, cutAt(at / 5.3 + 6.0), 0.0).b;
  float young = exp(a < 0.0 ? a / 0.045 : -a / 0.012) * mix(0.25, 1.0, smoothstep(0.3, 0.65, heaps));
  float old = exp(b < 0.0 ? b / 0.03 : -b / 0.014) * 0.55 * smoothstep(0.4, 0.75, heaps);
  return clamp(max(young, old), 0.0, 1.0);
}
/** How strong the ripples are, from 0 to 1. Their fields fade into sand that is nearly smooth. */
float rippled(vec2 at, float mud) {
  float field = textureLod(uNoise, cutAt(at / 137.0 + 3.0), 0.0).r * 0.5 + textureLod(uNoise, cutAt(at / 41.0 + 9.0), 0.0).g * 0.32
    + textureLod(uNoise, cutAt(at / 9.7 + 2.0), 0.0).b * 0.18;
  return mix(0.1, 1.0, smoothstep(0.32, 0.55, field)) * (1.0 - 0.8 * smoothstep(0.25, 0.7, mud));
}
/** Height of the ripples from trough to crest. A seventh of their distance (Wiberg and Harris 1994, from memory). */
#define RIPPLE_HEIGHT (0.15 * uBedSand.x)
`;

/** Its skin near the eye, for the map of heights. Needs \`BED\`, \`shows\`, \`wave\`, \`cut\`, and \`stones\`. */
export const BED_RELIEF = /* glsl */ `
/** Rows of low rounded waves across \`way\`, that fork and end as those under water do. From -0.5 to 0.5. */
float rows(vec2 at, vec2 way, float size) {
  if (shows(size) <= 0.0) return 0.0;
  vec2 q = vec2(dot(at, way), dot(at, vec2(-way.y, way.x)));
  vec4 wide = texture(uNoise, cutAt(q / (size * vec2(170.0, 210.0)) + 2.0));
  vec4 bend = texture(uNoise, cutAt(q / (size * vec2(34.0, 47.0)) + 7.0));
  float phase = q.x / size + (wide.r - 0.5) * 15.0 + (bend.g - 0.5) * 1.6;
  float other = q.x / (size * 1.13) + (wide.g - 0.5) * 15.0 + (bend.b - 0.5) * 1.6 + 0.4;
  float a = 0.5 + 0.5 * cos(6.2831853 * phase);
  float b = 0.5 + 0.5 * cos(6.2831853 * other);
  // Narrow crests and wide troughs, as waves that swing to and fro leave them.
  float both = mix(a, b, smoothstep(0.44, 0.56, wide.a));
  // Where the last thin water ran over them, their crests are worn flat.
  float crest = pow(both, 1.6);
  crest = mix(crest, min(crest, 0.55), smoothstep(0.52, 0.68, bend.a * 0.4 + wide.b * 0.6));
  return (crest - 0.4) * shows(size) * mix(0.7, 1.15, bend.r);
}
/** Height in meters above the bed of the map, and stones. */
vec2 bedSkin(vec2 at, vec4 bed) {
  float mud = max(bed.w, 0.0);
  // The thin sheet that runs up at high water leaves the beach smooth.
  float some = rippled(at, mud) * smoothstep(-0.02, -0.3, aboveHighAt(bed));
  vec2 way = uBedSand.zw;
  // Behind a bar the water runs along the shore, and its ripples lie across those of the waves.
  float turned_ = smoothstep(0.55, 0.68, textureLod(uNoise, cutAt(at / 61.0 + 21.0), 0.0).b);
  // Two fields do not cross each other. Between them the sand is nearly smooth.
  some *= 1.0 - 3.4 * turned_ * (1.0 - turned_);
  float size = uBedSand.x;
  float height = RIPPLE_HEIGHT * some * mix(rows(at, way, size), rows(at + 31.0, normalize(vec2(-way.y, way.x) + 0.35 * way), 1.35 * size) * 1.2, turned_);
  // Longer waves of sand in a few places, and the soft unevenness of all sand that has been under water.
  float strong = smoothstep(0.52, 0.7, textureLod(uNoise, cutAt(at / 173.0 + 13.0), 0.0).g) * (1.0 - mud);
  height += 0.05 * strong * rows(at + 11.0, normalize(way + 0.3 * vec2(-way.y, way.x)), 21.0 * size);
  vec4 middle = cut(at, 3.1);
  vec4 fine = cut(at, 0.83);
  // What settles in a pool evens out its floor.
  float even = 1.0 - 0.65 * smoothstep(-0.02, 0.04, bed.x);
  height += (cut(at, 9.0).r - 0.5) * 0.045 * even * shows(2.0);
  height += ((middle.r - 0.5) * 0.013 * shows(0.8) + (fine.g - 0.5) * 0.008 * shows(0.2) + (cut(at, 0.21).b - 0.5) * 0.004 * shows(0.05)) * mix(1.0, 0.6, mud) * even;
  // What drains out of the sand cuts little rills on its way to the next pool.
  float falls = length(bed.yz);
  if (falls > 0.02 && shows(0.25) > 0.0)
    height -= 0.02 * smoothstep(0.02, 0.07, falls) * runnels(at * 9.0, bed.yz) * shows(0.25) * smoothstep(0.02, -0.05, bed.x);
  // A channel eats into its bank here and there, and leaves a step as high as a hand is wide.
  float eaten = smoothstep(0.5, 0.62, textureLod(uNoise, cutAt(at / 27.0 + 14.0), 0.0).a) * smoothstep(0.075, 0.12, falls);
  if (eaten > 0.0) {
    float past = -bed.x - 0.055 - 0.05 * (middle.g - 0.5) - 0.02 * (fine.r - 0.5);
    height += 0.05 * eaten * smoothstep(0.0, 0.012, past) * exp(-max(past, 0.0) / 0.12) * shows(0.2);
  }
  // Pebbles lie apart, and a few more of them where water has run.
  float runs = smoothstep(-0.05, 0.02, bed.x) * smoothstep(0.01, 0.03, falls);
  float line = strandAt(at, bed);
  vec2 rock = stones(at, 0.21, 0.02 + 0.22 * runs * smoothstep(0.45, 0.7, middle.b) + 0.3 * line * line, 1.0, 0.25);
  vec2 more = stones(at + 5.1, 0.095, 0.03 * smoothstep(0.4, 0.7, fine.b) + 0.8 * line, 0.8, 0.0);
  height += 0.012 * line * smoothstep(0.3, 0.7, fine.g) + rock.x + more.x;
  return vec2(height, max(rock.y, more.y) > 0.0 ? max(rock.y, more.y) : min(rock.y, more.y));
}
`;

/** Its look. Needs \`BED\`, \`WATER\`, and the skin of the ground. */
export const BED_LOOK = /* glsl */ `
uniform float uStarFree; // share of the star that the land around the flat does not hide
/** The same for whatever lights the place. The lamp of the night has its own maps for what stands in its way. */
float starFree() { return key.night > 0.0 ? 1.0 : uStarFree; }
/** Image of the star, or of the lamp of the night, on calm water. */
vec3 keyOnWater(vec3 n, vec3 up, vec3 eye, float variance, float ahead, Light level) {
  if (dot(up, key.to) <= 0.002) return vec3(0.0);
  return starFree() * level.beam * nightSharp() * glitter(n, eye, key.to, variance + 0.25 * key.wide * key.wide, ahead);
}
struct Bed {
  float share; // of this place that is bed, and not land or sea
  float under; // share of the pixel that lies under water
  float depth; // of that water, in meters
  float gloss; // how much of the sand holds water up to its very top
  float mud;
};
/** The sand before any water: pale and even where waves have washed and sorted it, gray where mud has settled. */
vec3 bedColor(vec2 at, float mud, float foot) {
  float mean = dot(uPlain, vec3(0.3, 0.5, 0.2));
  // Sand that every tide turns over has lost its dust, and most of its rust with it.
  vec3 sand = mix(uPlain, vec3(mean), 0.28) * 1.08;
  vec3 silt = mix(uPatch, vec3(dot(uPatch, vec3(0.3, 0.5, 0.2))), 0.55) * 0.72;
  vec4 wide = texture(uNoise, cutAt(at / 71.0));
  vec4 middle = texture(uNoise, cutAt(at / 11.0 + 5.0));
  // Heavy dark grains lie in thin veils where the last water ran.
  float veil = smoothstep(0.45, 0.85, 0.6 * middle.g + 0.4 * wide.b);
  vec3 color = mix(sand, silt, mud) * (0.9 + 0.2 * wide.r) * (1.0 - 0.13 * veil);
  float grains = 1.0 - smoothstep(0.003, 0.02, foot);
  if (grains > 0.0) color *= 1.0 + 0.22 * grains * (texture(uNoise, cutAt(at / 0.093 + 5.0)).r - 0.5);
  // Coarse grains of lava and of pumice lie among the fine ones, more of them where water has sorted the sand.
  float grit = 1.0 - smoothstep(0.004, 0.016, foot);
  if (grit > 0.0) {
    vec4 coarse = texture(uNoise, cutAt(at / 0.23 + 3.0));
    float many = 0.5 + 0.5 * smoothstep(0.3, 0.8, middle.r);
    color *= 1.0 - 0.38 * grit * many * (1.0 - mud) * smoothstep(0.88, 0.97, coarse.a);
    color *= 1.0 + 0.3 * grit * many * (1.0 - mud) * smoothstep(0.92, 0.98, coarse.g);
  }
  return color;
}
/** How dark wet sand is. Water between the grains sends light back in (Lekner and Dorf 1988), and strengthens its color. */
vec3 moistened(vec3 color, float moist) {
  float mean = max(dot(color, vec3(0.3, 0.5, 0.2)), 1e-3);
  vec3 wet = color * mix(vec3(1.0), color / mean, 0.35) * 0.46;
  return mix(color * 1.1, wet, moist);
}
/**
 * Light from a pool without the image in it, which \`bedMirror\` adds. \`ground\` is its floor as it
 * would shine in the open, with all of its ripples.
 */
vec3 poolLight(vec3 p, vec3 up, vec3 eye, float away, float depth, vec3 ground, vec2 at, Light level) {
  float foot = away / uPixelsPerRadian;
  // The wind only gets hold of water that is deep enough, and leaves some of it alone.
  float gust = smoothstep(0.42, 0.7, texture(uNoise, cutAt(at / 47.0 + 17.0)).r) * smoothstep(0.02, 0.12, depth);
  vec2 lean = (texture(uNoise, vec3(at / vec2(0.55, 0.9), 0.3)).rg - 0.5) * 0.035 + (texture(uNoise, vec3(at / vec2(0.17, 0.26), 0.7)).gb - 0.5) * 0.03;
  float shown = 1.0 - smoothstep(0.04, 0.3, foot / sqrt(max(dot(eye, up), 0.03)));
  float strength = gust * clamp(length(uRipple.xx) * 40.0, 0.35, 1.0);
  vec3 n = normalize(up + vec3(lean.x, 0.0, lean.y) * strength * shown);
  float spread = 0.004 + 0.03 * strength * (1.0 - shown);
  float ahead = clamp(dot(n, eye), 0.02, 1.0);
  float share = mirrorShare(ahead, spread);
  // The light crosses the water on its way down, and again on its way to the eye.
  float cosine = sqrt(1.0 - (1.0 - ahead * ahead) / 1.78);
  vec3 clear = exp(-(uSwallow * 1.3 + 0.35) * depth * (1.0 + 1.0 / cosine));
  vec3 light = mix(reflected(uSeaColor * 1.2, level), ground, clear) * (1.0 - share);
  light += keyOnWater(n, up, eye, spread * spread + 6e-5, ahead, level);
  return light + lampsOnWater(p, n, eye, ahead, spread * spread + 1e-5);
}
/** What the star and lamps send back from the film on wet sand, and how much light it mirrors at all. */
vec3 wetGlare(vec3 p, vec3 up, vec3 n, vec3 eye, float rough, Light level, out float share) {
  vec3 calm = normalize(mix(up, n, 0.4));
  float ahead = clamp(dot(calm, eye), 0.02, 1.0);
  share = mirrorShare(ahead, rough);
  vec3 light = lampsOnWater(p, calm, eye, ahead, rough * rough);
  light += keyOnWater(calm, up, eye, rough * rough, ahead, level);
  return light;
}
`;
