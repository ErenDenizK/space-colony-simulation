/**
 * The sky that water mirrors, as a table.
 *
 * Waves blur what they mirror, so nobody sees how the light of the sky was added up. The sum along
 * a ray depends on three numbers only: how high the star stands, how steeply the ray climbs, and
 * the angle between the two as seen from above. It is worked out once for each air. Clouds stay
 * apart, because they differ from place to place: the table knows what their light and their shade
 * would do.
 */

import { AIR } from './air.ts';

/** Steps of the table: angles beside the star, climbs, and heights of the star. */
export const MIRRORED = { sides: 32, climbs: 32, heights: 24 };

/** Reads the table. Needs `AIR` and `CLOUDS`. */
export const MIRRORED_SKY = /* glsl */ `
uniform highp sampler3D uMirrored; // three parts side by side, see MIRRORED_SKY_FRAGMENT

/** Cloud cover as in \`cloudField\`, over a wider place. */
float cloudBlurred(vec3 onSphere, float level) {
  float edge = 1.0 - uCloud.x;
  float n = withBand(cloudRead(cloudPlace(onSphere), level), normalize(onSphere)).x;
  // A border gets softer once the picture of it is coarser than the 1,024 texels of the first map.
  float soft = 0.05 * max(level - log2(float(textureSize(uCloudMap, 0).x) / 1024.0), 0.0);
  return smoothstep(edge - 0.06 - soft, edge + 0.4 + soft * 0.5, n);
}

/** Light of the sky from one direction, seen from the level sea, blurred by waves that lean by \`spread\`. */
vec3 skyMirrored(vec3 from, vec3 up, vec3 ray, float spread) {
  float climb = clamp(dot(ray, up), 0.0, 1.0);
  float sine = dot(up, uStarDirection);
  vec3 along = ray - up * climb;
  vec3 toStar = uStarDirection - up * sine;
  float beside = dot(along, toStar) / max(sqrt(dot(along, along) * dot(toStar, toStar)), 1e-5);
  const vec3 SIZE = vec3(${MIRRORED.sides}.0, ${MIRRORED.climbs}.0, ${MIRRORED.heights}.0);
  vec3 at = vec3(sqrt(clamp(0.5 - 0.5 * beside, 0.0, 1.0)), sqrt(climb), 0.5 + 0.5 * sign(sine) * sqrt(abs(sine)));
  at = (at * (SIZE - 1.0) + 0.5) / SIZE;
  at.x /= 3.0;
  vec3 light = textureLod(uMirrored, at, 0.0).rgb;
  float closed = closedOver(from + uCenter);
  // Below the cloud of a shower there is one light only, and it is darkest along the horizon. See \`weatherAt\`.
  vec3 shut = vec3(0.0);
  if (closed > 0.0) shut = (uStarLight * (starlightAt(uCloud.w, sine) * max(sine, 0.0) + skyAt(uCloud.w, sine)) * throughAt(showerPart(from + uCenter)) / PI + uNight * max(uThrough.g, uThrough.b)) * 3.0 / 7.0 * (1.0 + 2.0 * climb);
  vec3 flash = flashMirrored(from + uCenter, ray);
  if (uCloud.x <= 0.0) return mix(light, shut, closed) + flash;
  // Clouds count as one thin sheet. Waves blur most of all a low, distant one.
  float shell = uRadius + mix(uCloud.z, uCloud.w, 0.35);
  float b = dot(from, ray);
  float way = -b + sqrt(max(b * b - dot(from, from) + shell * shell, 0.0));
  float texel = 6.283 * uRadius / float(textureSize(uCloudMap, 0).x);
  float cover = cloudBlurred(from + ray * way, log2(max(way * (0.06 + 2.5 * spread) / texel, 1.0)));
  float depth = uCloud.y * (uCloud.w - uCloud.z);
  float holds = cover * (1.0 - exp(-depth * 0.8));
  // Thin edges in front of the star burn, and thick bellies are gray.
  float through = exp(-cover * depth * 0.4);
  vec3 thick = textureLod(uMirrored, at + vec3(1.0 / 3.0, 0.0, 0.0), 0.0).rgb;
  vec3 thin = textureLod(uMirrored, at + vec3(2.0 / 3.0, 0.0, 0.0), 0.0).rgb;
  light = max(light + holds * (thick + through * thin), 0.0);
  // The cloud of a storm is dark below, and so is its image.
  light *= mix(1.0, mix(uShower.w, 1.0, uFar), holds);
  return mix(light, shut, closedOver(from + ray * way + uCenter)) + flash;
}
`;

/**
 * Works the table out: the same sum as in the pass that draws the air, in few steps. Waves blur it. The first part
 * is the sky without clouds. The second one is what a thick cloud adds to it, with all that it hides
 * behind it taken away. The third one is the light that shines through a thin one.
 */
export const MIRRORED_SKY_FRAGMENT = /* glsl */ `
precision highp float;
${AIR}
uniform float uHeight; // share of the way through the table
layout(location = 0) out vec4 outColor;
const vec3 SIZE = vec3(${MIRRORED.sides}.0, ${MIRRORED.climbs}.0, ${MIRRORED.heights}.0);
void main() {
  int part = int(gl_FragCoord.x) / int(SIZE.x);
  vec2 at = (vec2(mod(gl_FragCoord.x, SIZE.x), gl_FragCoord.y) - 0.5) / (SIZE.xy - 1.0);
  float beside = 1.0 - 2.0 * at.x * at.x;
  float climb = at.y * at.y;
  float high = uHeight * 2.0 - 1.0;
  float sineHere = sign(high) * high * high;
  // Straight up is y, and the star stands above x.
  vec3 star = vec3(sqrt(max(1.0 - sineHere * sineHere, 0.0)), sineHere, 0.0);
  vec3 ray = vec3(vec2(beside, sqrt(max(1.0 - beside * beside, 0.0))) * sqrt(1.0 - climb * climb), climb).xzy;
  vec3 from = vec3(0.0, uRadius, 0.0);

  const int STEPS = 3;
  float top = uRadius + uAirShape.x;
  float b = dot(from, ray);
  float reach = -b + sqrt(max(b * b - uRadius * uRadius + top * top, 0.0));
  // Waves of a usual sea take the edge off the glow around the star.
  float cosine = dot(ray, star) * 0.94;
  vec3 phaseHaze = hazePhase(cosine);
  float phaseGas = 3.0 / (16.0 * PI) * (1.0 + cosine * cosine);
  // Light under thick smog has met many of its grains and taken on their color.
  vec3 filtered = pow(uHazeAlbedo, vec3(0.45 * smoothstep(1.0, 3.0, uHaze.g * uAirShape.z)));

  float height = mix(uCloud.z, uCloud.w, 0.35);
  float shell = uRadius + height;
  float cloudAt = uCloud.x > 0.0 ? -b + sqrt(max(b * b - uRadius * uRadius + shell * shell, 0.0)) : 1e9;
  vec3 q = from + ray * min(cloudAt, reach);
  float sine = dot(q, star) / length(q);
  vec3 direct = uStarLight * starlightAt(uCloud.w, sine);
  vec3 thick = uCloudColor.rgb * (direct * 0.055 + uStarLight * skyAt(height, sine) / PI * 0.75 + uNight * 0.7);
  vec3 thin = uCloudColor.rgb * direct * 0.5 * lobe(0.6, cosine);

  float mine = dot(normalize(from), star);
  float bends = mix(uBend, 1.0, smoothstep(0.02, -0.06, mine));
  vec3 light = vec3(0.0);
  vec3 behind = vec3(0.0);
  vec3 kept = vec3(1.0);
  vec3 before = vec3(0.0);
  float past = 0.0;
  for (int i = 0; i < STEPS; i++) {
    float share = float(i + 1) / float(STEPS);
    float after = reach * share * share;
    float dt = after - past;
    vec3 p = from + ray * (past + 0.5 * dt);
    float r = length(p);
    float up = max(r - uRadius, 0.0);
    sine = mix(mine, dot(p, star) / r, bends);
    vec3 gas = uGas * exp(-up / uAirShape.y);
    vec3 haze = uHaze * exp(-up / uAirShape.z);
    vec3 lost = max(gas + haze, vec3(1e-9));
    vec3 dust = haze * uHazeAlbedo;
    vec3 straight = dust * 0.75 * uHazeForward;
    vec3 source = uStarLight * (starlightAt(up, sine) * (gas * phaseGas + dust * phaseHaze)
      + scatteredAt(up, sine, 1.0) * filtered * (gas + dust - straight) / max(lost - straight, vec3(1e-12)) * lost);
    source += uNight * (gas + haze * dot(uHazeAlbedo, vec3(0.333))) * 0.42;
    if (cloudAt >= past && cloudAt < after) before = kept;
    vec3 sent = kept * source * (1.0 - exp(-lost * dt)) / lost;
    light += sent;
    if (cloudAt < after) behind += sent;
    kept *= exp(-lost * dt);
    past = after;
  }
  outColor = vec4(part == 0 ? light : part == 1 ? before * thick - behind : before * thin, 1.0);
}
`;
