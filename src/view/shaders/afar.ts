/**
 * The land from far above. See `afar.ts`, which has the same formula for its colors and says why each
 * tone lies where it does.
 *
 * Nothing here is a pattern of its own. The noise only makes the borders of the causes ragged, and it is
 * the same noise that lifts and lowers the ground: its valleys are lower than the land around them, so
 * they are darker and wetter, and the star shades the slopes on both sides of them.
 */

import { RIVER } from '../rivers.ts';
import {
  BARE,
  BLOWN,
  CREST,
  FRONT,
  FULL,
  LIE_STEPS,
  REGIONS,
  RUGGED,
  SOAKED,
  SOFT,
  STEEP,
  THIN,
  WET,
} from '../afar.ts';

const number = (value: number): string => (Number.isInteger(value) ? `${value}.0` : `${value}`);

/**
 * Needs `GROUND` and `uRubble`. Only a program with `AFAR` draws anything of it, and one with `ALL_AFAR` as well
 * draws nothing else. Even where it is never used, it would make every pixel slower.
 */
export const LAND_AFAR = /* glsl */ `
#if defined(AFAR) && !defined(FAR_SHARE)
#define FAR_SHARE
uniform float uAfar; // 0 for an eye that is close enough for the details of the ground, 1 for one in orbit
#endif
uniform vec4 uTones; // share of the land under dust, how wet the lowest land is, mean slope of the mesh,
  // and how deep air and water have cut it, from 0 to 1

vec3 luckOf(vec3 cell) {
  vec3 q = fract(cell * vec3(0.1031, 0.1030, 0.0973));
  q += dot(q, q.yxz + 33.33);
  return fract((q.xxy + q.yxx) * q.zyx);
}

/**
 * Gullies that run down a slope: how high a place lies between them, from -1 to 1, and how steeply it rises
 * toward aside, as a share of the most. Waves of noise know nothing of the slope they are on, and
 * land that is full of them looks like cloth. So each cell of a grid has a straight wave of its own along
 * the slope, and where two cells meet, their gullies join. The place is in widths of the grid, and
 * two gullies fit into one width.
 */
vec2 gulliesAt(vec3 place, vec3 aside) {
  vec3 home = floor(place);
  vec3 at = place - home;
  vec3 share = at * at * (3.0 - 2.0 * at);
  vec2 sum = vec2(0.0);
  for (int i = 0; i < 8; i++) {
    vec3 corner = vec3(float(i & 1), float((i >> 1) & 1), float(i >> 2));
    vec3 weight = mix(1.0 - share, share, corner);
    float phase = 4.0 * PI * dot(at - corner - 0.7 * luckOf(home + corner), aside);
    sum += weight.x * weight.y * weight.z * vec2(cos(phase), -sin(phase));
  }
  return sum;
}

struct Afar {
  vec3 color;
  vec3 n;
  float snow;
};

/**
 * The color of the ground without frost: how low it lies, how much dust is blown away, the cosine of its slope for whatever slides
 * off it, how steep the land around it is, and whether it is a wall of rock. See toneAt in the module of the same name.
 */
vec3 toneAfar(float low, float blown, float slides, float steep, float wall, float thawed, vec3 plain) {
  float soft = mix(${number(SOFT.still)}, ${number(SOFT.windy)}, uTones.w);
  float dark = mix(${number(THIN)}, ${number(FULL)}, smoothstep(uTones.x - soft, uTones.x + soft, low)) + ${number(BLOWN)} * (blown - 0.5);
  float soaked = uTones.y * thawed * smoothstep(uTones.x + (${number(WET.from)}), uTones.x + ${number(WET.to)}, low);
  // The banks of a small stream in a plain are soil. There is rock only where the land itself is steep.
  float rugged = smoothstep(${number(RUGGED.from)}, ${number(RUGGED.to)}, steep / uTones.z);
  float crest = uTones.w * (1.0 - smoothstep(${number(CREST.to)}, ${number(CREST.from)}, low));
  float slope = 1.0 - smoothstep(${number(STEEP.to)}, ${number(STEEP.from)}, slides);
  float bare = ${number(BARE)} * max(rugged * max(slope, crest), wall);
  vec3 color = mix(plain, uPatch, dark) * mix(vec3(1.0), vec3(${SOAKED.map(number).join(', ')}), soaked);
  return mix(color, uRubble, bare);
}

/**
 * The vector ground is what the mesh knows: rock, dune, patch, openness. The number low tells how low the
 * place lies, and pixel how many meters wide a pixel is. The normal n is that of the mesh.
 */
Afar landAfar(vec3 planet, vec3 up, vec3 n, vec4 ground, float low, float pixel, float afar) {
  low = min(low * ${number(255 / LIE_STEPS)}, 1.0);
  vec4 wide = texture(uNoise, cutGently(planet / 9000.0));
  vec4 small = texture(uNoise, cutGently(planet / 2700.0));
  vec3 at = planet.zxy / 810.0;
  vec4 tiny = texture(uNoise, cutGently(at));
  float level = max(dot(n, up), 0.2);
  vec3 climbs = up * level - n;
  float steep = length(climbs) / level;
  vec2 climate = climateAt(planet);
  float strength = clamp(steep / uTones.z, 0.0, 1.5) * (1.0 - 0.45 * climate.r);
  // On the way down, this relief makes way for the real one first.
  float shown = smoothstep(0.5, 1.0, afar);
  float carved = 0.0; // from -1 in a gully to 1 between two of them
  vec3 tilt = vec3(0.0);
  if (shown > 0.0 && uTones.w > 0.0) {
    // Water and wind run down the slope that the mesh knows, and what they cut leads into larger gullies.
    // Plains stay plain, mountains are cut deep, and snow fills what is small.
    vec3 aside = cross(up, climbs) / max(length(climbs), 1e-4);
    // On the face of a cliff there is no room for a valley, and few gullies break it.
    float cut = uTones.w * strength * smoothstep(0.15, 0.6, steep / uTones.z) * (0.6 + 0.8 * wide.a)
      * (1.0 - 0.6 * smoothstep(1.4, 3.0, steep / uTones.z)) * (0.35 + 1.3 * smoothstep(0.3, 0.7, small.b));
    // Harder and softer rock bends them, and lets some end early.
    vec3 bends = (small.rga - 0.5) * 0.24 + (tiny.rga - 0.5) * 0.07;
    vec2 large = gulliesAt(planet / 840.0 + bends, turned(aside)) * smoothstep(75.0, 38.0, pixel) * (0.5 + small.g);
    // Dead level ground has no way down, and a direction of no length would be no number.
    vec3 bent = aside + 0.8 * large.y * climbs / max(length(climbs), 1e-4);
    bent /= max(length(bent), 1e-4);
    vec2 fine = gulliesAt(planet / 340.0 + 7.0 + 1.6 * bends, turned(bent)) * smoothstep(30.0, 15.0, pixel) * smoothstep(0.2, 0.9, tiny.a);
    tilt = (aside * large.y * 0.2 + bent * fine.y * 0.14) * cut;
    carved = (0.65 * large.x + 0.35 * fine.x) * min(cut, 1.0);
  }
  if (shown > 0.0) {
    // What is left are low swells. Between two of its numbers, the block of noise is a plane. Over less
    // than their distance, the slope would jump from one plane to the next, and the land would look woven.
    vec3 aside = normalize(cross(up, vec3(0.31, 0.2, 0.93)) + 1e-6);
    vec3 ahead = cross(up, aside);
    float reach = max(15.0, pixel);
    vec2 rises = vec2(texture(uNoise, cutGently(at + turned(aside).zxy * reach / 810.0)).r,
      texture(uNoise, cutGently(at + turned(ahead).zxy * reach / 810.0)).r) - tiny.r;
    tilt += (aside * rises.x + ahead * rises.y) * (6.0 / reach) * (0.35 + 0.85 * strength * strength);
  }
  n = n / level - tilt * shown;
  n = normalize(n);
  // Loose ground still holds on a short slope where it would slide off a long one.
  float slides = mix(level, dot(n, up), 0.5);

  float x = low + (wide.r - 0.5) * 0.16 + (wide.a - 0.5) * 0.08 + (small.r - 0.5) * 0.16 + (tiny.r - 0.5) * 0.12
    - 0.09 * carved;
  // Regions that the wind has swept, and regions where it has left its dust. Their borders are ragged, like all others.
  float region = 0.62 * texture(uNoise, cutGently(planet / ${number(REGIONS.wide)} + (wide.rgb - 0.5) * 0.06)).r + 0.38 * texture(uNoise, cutGently(planet.yzx / ${number(REGIONS.bays)} + (small.rgb - 0.5) * 0.07)).g - 0.5;
  // Without air, nothing sorts the dust. What is left are old sheets of lava, and the ground around them.
  float sorted = mix(0.4, 1.0, uTones.w);
  x += sorted * ${number(REGIONS.differ)} * region;
  float swept = smoothstep(-0.27, 0.27, region + 0.12 * (small.b - 0.5) + 0.06 * (tiny.b - 0.5));
  vec3 color = toneAfar(x, clamp(1.9 * (0.35 * wide.g + 0.35 * small.g + 0.3 * tiny.g) - 0.45, 0.0, 1.0), slides, steep, ground.r, 1.0 - climate.g, uPlain * (1.0 - uDuneShade * ground.g));
  color *= mix(1.0, mix(${number(REGIONS.paler)}, ${number(REGIONS.darker)}, swept), sorted);
  // No two places have quite the same dust and rock.
  color *= 0.76 + 0.2 * wide.b + 0.14 * small.r + 0.14 * tiny.r;
  color = mix(color, uSeam.rgb, ground.g * uSeam.a * 0.62);
  float snow = climate.r * smoothstep(0.52, 0.8, dot(n, up) + (wide.b - 0.5) * 0.2) * mix(1.0, 0.9, ground.b);
  return Afar(mix(color, uFrostColor, snow), n, snow);
}

/**
 * The same ground with a river in it. See rivers.ts. The number river.x is 1 along its middle and falls off
 * evenly to the next corners, by so much from pixel to pixel. Most rivers are narrower than a pixel and count by their share.
 */
vec3 rivered(vec3 color, vec2 river, float pixel, float falls) {
  if (river.x <= 0.0) return color;
  // Its valley is damp and full of mud.
  float valley = river.x * river.x * smoothstep(0.0, 0.5, river.y);
  color *= 1.0 - 0.42 * valley * vec3(1.0, 0.82, 0.86);
  // Between three corners on a river, it splits into the three sides.
  if (falls < 1e-5) return color;
  float d = (1.0 - river.x) / falls;
  float bank = 0.5 * mix(${number(RIVER.least)}, ${number(RIVER.most)}, river.y) / pixel;
  float share = clamp(d + 0.5, -bank, bank) - clamp(d - 0.5, -bank, bank);
  return mix(color, uPlain * vec3(0.1, 0.15, 0.19), 0.9 * share);
}

/**
 * How much of the land this far away from the eye is drawn as from orbit. On the way down, the ground
 * right below shows its details first, and the horizon does so last. So only few places are drawn
 * both ways at once, which costs the most.
 */
float afarAt(float away) {
#if defined(ALL_AFAR)
  return 1.0;
#elif defined(AFAR)
  float above = length(cameraPosition - uCenter) - uRadius;
  return smoothstep(0.0, 1.0, uAfar + ${number(FRONT)} * (uAfar - clamp(above / away, 0.0, 1.0)));
#else
  return 0.0;
#endif
}

/**
 * The bright dust that young craters have thrown out, for an eye far above. See raysAt. From here one sees that
 * a streak is made of many small falls: it is dense near the crater, breaks up farther out, and has
 * no edge.
 */
float raysAfar(vec3 place, float pixel) {
  float bright = 0.0;
  for (int i = 0; i < uRays.length(); i++) {
    float radius = uRays[i].w;
    if (radius <= 0.0) break;
    vec3 up = uRays[i].xyz;
    vec3 v = place - up * uRadius;
    float far = length(v);
    float r = far / radius;
    if (r > 16.0) continue;
    vec3 level = v - up * dot(v, up);
    vec3 out_ = level / max(length(level), 1e-3);
    vec4 clumps = texture(uNoise, cutGently(place / (radius * 2.6)));
    vec4 crumbs = texture(uNoise, cutGently(place / (radius * 0.7)));
    // A streak is not quite straight, and gets no wider than what fell there.
    out_ += (clumps.rgb - 0.5) * 0.1;
    float fine = log2(64.0 * pixel / far);
    float main_ = textureLod(uNoise, out_ * 1.1 + float(i) * 0.37, max(fine, 0.0)).r;
    float thin = textureLod(uNoise, out_ * 3.7 + float(i) * 0.19, max(fine + 1.9, 0.0)).g;
    float ray = smoothstep(0.35, 1.0, 0.55 * main_ + 0.45 * thin);
    float ends = mix(4.0, 16.0, main_ * main_);
    float left = max(1.0 - r / ends, 0.0) * 2.4 / (1.4 + 0.25 * r);
    float fallen = smoothstep(0.2, 0.9, 0.6 * clumps.a + 0.4 * crumbs.r + 0.5 * left - 0.2);
    float sheet = 0.7 * smoothstep(3.4, 0.9, r + 0.9 * crumbs.g + 0.8 * thin - 0.6);
    bright = max(bright, max(ray * left * fallen, sheet));
  }
  return min(bright, 1.0);
}

/** Turns what answers the light on the ground into what does so for an eye that is as far as afar says. */
void seenAfar(inout Skin skin, Afar land, float afar) {
  float powder = (1.0 - uFeel.z) * (1.0 - land.snow) * mix(0.45, 1.0, 1.0 - smoothstep(6e-5, 2e-4, uWindFeel.z)) * (1.0 - 0.6 * uFeel.y);
  skin.snow = mix(skin.snow, land.snow, afar);
  skin.film *= 1.0 - afar;
  skin.crust = mix(skin.crust, land.snow * uSnowFeel.x, afar);
  skin.lamp = mix(skin.lamp, 1.0, afar);
  skin.day = mix(skin.day, smoothstep(-0.02, 0.14, dot(land.n, key.to)), afar);
  skin.powder = mix(skin.powder, powder, afar);
  // Grains and flour send more light back toward the star. As a whole, the land must not send back more
  // than its color says, so what they add on average over all directions is taken away again.
  skin.lit = mix(skin.lit, 1.0 / mix(mix(1.217, 1.026, skin.powder), 1.0, land.snow), afar);
}
`;
