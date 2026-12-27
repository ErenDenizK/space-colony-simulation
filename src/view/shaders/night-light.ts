/**
 * Light of the night that comes from somewhere: a giant, another body, or the band of stars.
 *
 * `src/view/night.ts` finds it. While the star's light can still reach a place, that place knows
 * nothing of it. Deeper in the night it takes the star's place, with the same maps of shadows, the
 * same craters, and the same relief. So a night costs what a day costs, and no light is there twice.
 */

/** What a place needs to know about that lamp. Needs its uniforms, see `AIR`. */
export const NIGHT = /* glsl */ `
/** Share of their color that things lose at night, when eyes see little of it. */
const float NIGHT_PALE = 0.72;
/** Sine of half the width from which on a lamp lights a side of things and throws no shadow of small ones. */
const float WIDE_LAMP = 0.15;
/** How far the night has its own lamp, where the star stands at a sine. */
float nightLit(float sine) { return 1.0 - smoothstep(uNightFrom.x - 0.2, uNightFrom.x, sine); }
/** Share of the night's light that comes from everywhere there. */
float evenShare(float sine) { return mix(1.0, uNightFrom.y, nightLit(sine)); }
/** Where the light comes from that throws the shadows of a place: the star, or the lamp of its night. */
vec3 keyAt(float sine) { return sine > uNightFrom.x ? uStarDirection : uNightTo.xyz; }
/** Sine of half the width of that lamp. That of a star is too small to count. */
float keyWide(float sine) { return sine > uNightFrom.x ? 0.0 : uNightTo.w; }
/** 1 for a light that is small enough to be mirrored as a point, and 0 for a wide one. */
float nightSharp(float sine) { return 1.0 - smoothstep(0.5 * WIDE_LAMP, WIDE_LAMP, keyWide(sine)); }
`;

/** Turns the rays of `nightShadow`, for the programs that draw pixels. */
export const RAY_TURN =
  'rayTurn = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));';

/** Shadows of a lamp that is as wide as a giant in the sky, or as the band of stars. */
export const NIGHT_SHADOW = /* glsl */ `
/** Whether small relief throws a shadow at a place. */
bool keyIsSharp(float sine) {
  return sine > uNightFrom.x ? uShadowOn > 0.5 : uNightTo.w < WIDE_LAMP;
}

/** Turns the pattern of rays from pixel to pixel, so that their edges blend. See \`RAY_TURN\`. */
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
 */
float nightShadow(vec3 p, vec3 n) {
  if (uNightTo.w < 0.02) return mapShadow(p, n, uNightTo.xyz);
  float lit = 0.0;
  float open = 1.0;
  float facing = clamp(dot(n, uNightTo.xyz), 0.0, 1.0);
  // The part of the lamp that a slope hides from itself is not a shadow. See \`byNight\`.
  float wide = min(uNightTo.w, max(0.75 * facing, 0.04));
  float slant = sqrt(1.0 - facing * facing);
  for (int i = 0; i < 4; i++) {
    float size = uShadowTexel[i];
    vec3 q = p + n * size * (0.6 + 1.9 * slant);
    if (i == 3) q += filled;
    mat4 map = uShadowMatrix[i];
    vec3 at = (map * vec4(q, 1.0)).xyz;
    vec2 border = abs(at.xy - 0.5) * 2.0;
    float inside = 1.0 - smoothstep(0.82, 0.97, max(border.x, border.y));
    if (inside <= 0.0 || at.z <= 0.0 || at.z >= 1.0) continue;
    // Depth that one unit of a ray crosses.
    float rise = length(vec3(map[0].z, map[1].z, map[2].z)) * size / wide;
    float hidden = 0.0;
    int rays = NIGHT_RAYS;
    for (int k = 0; k < NIGHT_RAYS; k++) {
      // Spread evenly, with the first four far apart. If those agree, so would the others.
      float turn = 2.3999632 * float(k) + 6.2831853 * rayTurn;
      vec2 way = vec2(cos(turn), sin(turn)) * sqrt((mod(3.0 * float(k), float(NIGHT_RAYS)) + 0.5) / float(NIGHT_RAYS)) * uShadowStep;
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
    lit += (1.0 - hidden / float(rays)) * inside * open;
    open *= 1.0 - inside;
    if (open < 0.01) break;
  }
  return lit + open;
}
`;

/** Puts the lamp in the place of the star. Needs `Light`. */
export const BY_NIGHT = /* glsl */ `
void byNight(inout Light light, vec3 p, vec3 n, vec3 up, float sine, float open) {
  float wide = uNightTo.w;
  float high = dot(up, uNightTo.xyz);
  vec3 sent = uNightBeam.rgb * nightLit(sine) * smoothstep(-0.02, 0.1, high);
  light.pale = NIGHT_PALE;
  light.level = sent * max(high, 0.0);
  light.beam = light.star = vec3(0.0);
  // A part of a wide lamp still looks over the edge of what turns away from its middle.
  float facing = dot(n, uNightTo.xyz);
  float met = facing > wide ? facing : facing < -wide ? 0.0 : (facing + wide) * (facing + wide) / (4.0 * wide);
  if (uNightBeam.g <= 0.0 || (starFrom >= 0.0 && met <= starFrom)) return;
  // What hides a part of the sky hides as much of a lamp that fills a good part of it.
  light.beam = sent * mix(1.0, open, min(2.0 * wide, 1.0));
  if (uNightBeam.w > 0.0) light.beam *= mix(1.0, nightShadow(p, facing > 0.0 ? n : up), uNightBeam.w);
  light.star = light.beam * met;
}
`;
