/**
 * Light of the night that comes from somewhere: a giant, another body, or the band of stars.
 *
 * `src/view/night.ts` finds it. While the star's light can still reach a place, that place knows
 * nothing of it. Behind the edge of the day it takes the star's place, with the same maps of shadows,
 * the same craters, and the same relief. So a night costs what a day costs, and no light is there twice.
 */

/** Sine of the height from which the band of stars lights a plain, at most. Chosen, see decision 0070. */
export const BAND_HIGH = 0.22;
/** Sine of the height of the middle of the brighter side of the night sky. */
export const NIGHT_SIDE_HIGH = 0.12;
/** How far below a horizon the bright part of the band may stand before nothing of its light is left there. */
export const BAND_SINKS = 0.6;

const number = (value: number): string => (Number.isInteger(value) ? `${value}.0` : `${value}`);
const cosineOf = (sine: number): number => Number(Math.sqrt(1 - sine * sine).toFixed(6));

/** What throws the shadows of a place. Needs its uniforms, see `AIR`. */
export const NIGHT = /* glsl */ `
/** Share of their color that things lose at night, when eyes see little of it. */
const float NIGHT_PALE = 0.72;
/** Sine of half the width from which on a lamp lights a side of things and throws no shadow of small ones. */
const float WIDE_LAMP = 0.15;

/** The star, or the lamp of the night. */
struct Key {
  vec3 to; // direction to it
  float wide; // sine of half its width. That of a star is too small to count.
  float night; // how far the night has its own lamp here, or 0 while the star counts
  float most; // share of that lamp's light that comes down to this part of the planet
};
Key key = Key(vec3(0.0, 1.0, 0.0), 0.0, 0.0, 0.0);

/**
 * Finds out what lights a place. The star has gone where even its height does not help it to look past
 * the edge of the planet, as \`starlightAt\` has it. From there on, its night has its own lamp.
 *
 * A giant is so far away that it stands in the same direction for the whole planet, higher or lower over
 * each horizon. The band of stars goes around all of the sky, so no part of the planet lies on the dark
 * side of it. Its light comes from the side of its brightest part, and as low as anywhere else.
 */
void findKey(vec3 p) {
  vec3 from = p - uCenter;
  float r = max(length(from), uRadius);
  vec3 up = from / r;
  float sine = dot(up, uStarDirection);
  // Below the middle height the difference is 0. A graphics card can make it a last digit less, and a root of that is no number.
  float gone = uNightFrom.x > 1.0 ? uNightFrom.x : -sqrt(max(r * r - uRadius * uRadius, 0.0)) / r - 0.012;
  if (sine > gone) {
    key = Key(uStarDirection, 0.0, 0.0, 0.0);
    return;
  }
  key.wide = uNightTo.w;
  key.night = 1.0 - smoothstep(gone - 0.1, gone, sine);
  key.to = uNightTo.xyz;
  float high = dot(up, key.to);
  if (uNightFrom.z > 0.5) {
    vec3 aside = key.to - up * high;
    float side = max(length(aside), 1e-4);
    float low = min(high, ${number(BAND_HIGH)});
    // Straight above, the band has no side, and its light comes from everywhere.
    key.most = min(side / ${number(cosineOf(BAND_HIGH))}, 1.0) * smoothstep(${number(-BAND_SINKS)}, 0.0, high);
    low = max(low, 0.5 * ${number(BAND_HIGH)});
    key.to = aside / side * sqrt(1.0 - low * low) + up * low;
  } else key.most = smoothstep(-0.02, 0.1, high);
}

/** Share of the night's light that comes from everywhere at that place. */
float evenShare() { return mix(1.0, uNightFrom.y, key.night); }
/** 1 for a light that is small enough to be mirrored as a point, and 0 for a wide one. */
float nightSharp() { return 1.0 - smoothstep(0.5 * WIDE_LAMP, WIDE_LAMP, key.wide); }

/** Light of the night sky as an eye sees it on land. Too much blue would lie over all as a veil. */
vec3 nightSky() {
  return mix(uNight, dot(uNight, vec3(0.2126, 0.7152, 0.0722)) * vec3(0.79, 1.02, 1.42), uNightFrom.w);
}
/**
 * Light of the sky itself. One side of it is brighter, low above the horizon, so that shapes stay
 * readable. That side is the same all around the planet, and level ground gets as much of it everywhere.
 */
vec3 nightOver(vec3 n, vec3 up, float dome) {
  vec3 aside = uNightSide - up * dot(uNightSide, up);
  float side = 0.5 + 0.5 * dot(n, aside * ${number(cosineOf(NIGHT_SIDE_HIGH))} + up * ${number(NIGHT_SIDE_HIGH)});
  return nightSky() * PI * (0.3 + 0.7 * dome) * (0.55 + 2.25 * side * side * side);
}
`;

/** Begins a program that draws pixels: finds what lights the place, and turns the rays of its shadow. */
export const FIND_KEY = `findKey(vPosition);
  rayTurn = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));`;

/** Shadows of a lamp that is as wide as a giant in the sky, or as the band of stars. */
export const NIGHT_SHADOW = /* glsl */ `
/** Whether small relief throws a shadow at a place. */
bool keyIsSharp() {
  return key.night > 0.0 ? key.wide < WIDE_LAMP : uShadowOn > 0.5;
}

/** Turns the pattern of rays from pixel to pixel, so that their edges blend. See \`FIND_KEY\`. */
float rayTurn = 0.0;
const int NIGHT_RAYS = 8;
/** Stretches of a ray, in units in which its cone grows by a texel: one for what is near, one for what is far. */
const vec2 STRETCH = vec2(2.0, 24.0);

/**
 * Share of the night's lamp that reaches a place. Where things touch, their shadow is dark and sharp. The
 * farther it falls, the wider and the weaker it gets, because more and more of the lamp looks past them.
 *
 * Eight rays go to places all over the lamp. The maps do not say how far away something is that hides the
 * lamp, only whether it is farther than some way. So each ray asks at the start and at the end of a stretch,
 * and what lies between the two counts at the place where the ray is there.
 *
 * Where two maps overlap, chance decides for each pixel which one it asks, so none pays for both.
 */
float nightShadow(vec3 p, vec3 n) {
  if (key.wide < 0.02) return mapShadow(p, n, key.to);
  float facing = clamp(dot(n, key.to), 0.0, 1.0);
  // The part of the lamp that a slope hides from itself is not a shadow. See \`byNight\`.
  float wide = min(key.wide, max(0.75 * facing, 0.04));
  float slant = sqrt(1.0 - facing * facing);
  // The widest map is for hills. They hide next to nothing of a light that comes from half of the sky.
  int maps = uNightFrom.z > 0.5 ? 3 : 4;
  for (int i = 0; i < maps; i++) {
    float size = uShadowTexel[i];
    vec3 q = p + n * size * (0.6 + 1.9 * slant);
    if (i == 3) q += filled;
    mat4 map = uShadowMatrix[i];
    vec3 at = (map * vec4(q, 1.0)).xyz;
    vec2 border = abs(at.xy - 0.5) * 2.0;
    float inside = 1.0 - smoothstep(0.82, 0.97, max(border.x, border.y));
    if (inside <= rayTurn || at.z <= 0.0 || at.z >= 1.0) continue;
    // Depth that one unit of a ray crosses.
    float rise = length(vec3(map[0].z, map[1].z, map[2].z)) * size / wide;
    float hidden = 0.0;
    int rays = NIGHT_RAYS;
    for (int k = 0; k < NIGHT_RAYS; k++) {
      // Spread evenly, with the first four far apart. If those agree, so would the others.
      float turn = 2.3999632 * float(k) + 6.2831853 * rayTurn;
      vec2 way = vec2(cos(turn), sin(turn)) * sqrt((mod(3.0 * float(k), float(NIGHT_RAYS)) + 0.5) / float(NIGHT_RAYS)) * shadowStep();
      vec2 near = clamp(at.xy + way, 0.002, 0.998);
      vec2 middle = clamp(at.xy + way * 7.0, 0.002, 0.998);
      vec2 far = clamp(at.xy + way * 48.0, 0.002, 0.998);
      float met = starTap(i, near, at.z - STRETCH.x * rise) - starTap(i, near, at.z);
      met += starTap(i, middle, at.z - STRETCH.y * rise) - starTap(i, middle, at.z - STRETCH.x * rise);
      met += 1.0 - starTap(i, far, at.z - STRETCH.y * rise);
      hidden += min(met, 1.0);
      if (k == 3 && (hidden <= 0.0 || hidden >= 4.0)) {
        rays = 4;
        break;
      }
    }
    return 1.0 - hidden / float(rays);
  }
  return 1.0;
}
`;

/** Puts the lamp in the place of the star. Needs `Light`. */
export const BY_NIGHT = /* glsl */ `
void byNight(inout Light light, vec3 p, vec3 n, vec3 up, float open) {
  float wide = key.wide;
  vec3 sent = uNightBeam.rgb * key.night * key.most;
  light.pale = NIGHT_PALE;
  light.level = sent * max(dot(up, key.to), 0.0);
  light.beam = light.star = vec3(0.0);
  // A part of a wide lamp still looks over the edge of what turns away from its middle.
  float facing = dot(n, key.to);
  float met = facing > wide ? facing : facing < -wide ? 0.0 : (facing + wide) * (facing + wide) / (4.0 * wide);
  if (max(sent.r, sent.g) <= 0.0 || (starFrom >= 0.0 && met <= starFrom)) return;
  // A wide lamp stands low. So a hole that hides a third of the sky hides most of it.
  float gone = 0.8 * smoothstep(0.02, 0.45, 1.0 - open);
  light.beam = sent * (1.0 - gone * smoothstep(0.04, 0.3, wide));
  if (uNightBeam.w > 0.0) light.beam *= mix(1.0, nightShadow(p, facing > 0.0 ? n : up), uNightBeam.w);
  light.star = light.beam * met;
}
`;
