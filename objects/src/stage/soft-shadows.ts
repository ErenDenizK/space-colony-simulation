import { ShaderChunk } from 'three';

/** Every lamp uses these shadow camera planes, so the shader can turn depth back into meters. */
export const LAMP_NEAR_METERS = 0.25;
export const LAMP_FAR_METERS = 60;

/**
 * Replaces three's plain shadow lookup with percentage-closer soft shadows: sharp where an object
 * touches the ground, softer with distance from it. That contact is what makes things look heavy.
 *
 * `shadow.radius` carries the light's size. For the sun it is the penumbra width in map units per
 * unit of depth; for a lamp, the source diameter divided by the width of the cone at 1 m.
 */
export function installSoftShadows(): void {
  const chunk = ShaderChunk.shadowmap_pars_fragment;
  const start = chunk.lastIndexOf('float getShadow( sampler2D shadowMap');
  const end = chunk.indexOf(
    '#endif',
    chunk.indexOf('return mix( 1.0, shadow, shadowIntensity );', start),
  );
  if (start < 0 || end < 0)
    throw new Error('three changed its shadow shader; update soft-shadows.ts');

  const replacement = /* glsl */ `
    float lampDepthMeters(float depth) {
      return ${LAMP_NEAR_METERS.toFixed(3)} * ${LAMP_FAR_METERS.toFixed(1)} /
        (${LAMP_FAR_METERS.toFixed(1)} - depth * ${(LAMP_FAR_METERS - LAMP_NEAR_METERS).toFixed(3)});
    }
    float shadowTap(sampler2D map, vec2 size, vec2 uv, float receiver) {
      vec2 texel = uv * size - 0.5;
      vec2 f = fract(texel);
      vec2 base = (floor(texel) + 0.5) / size;
      vec2 step_ = 1.0 / size;
      vec4 lit = step(vec4(receiver), vec4(
        texture2D(map, base).r,
        texture2D(map, base + vec2(step_.x, 0.0)).r,
        texture2D(map, base + vec2(0.0, step_.y)).r,
        texture2D(map, base + step_).r));
      return mix(mix(lit.x, lit.y, f.x), mix(lit.z, lit.w, f.x), f.y);
    }
    // Share and summed depth of what stands in front, blended between texels. Without the blend, the
    // width of a soft edge jumps from texel to texel and draws blocks on flat ground.
    vec2 blockerTap(sampler2D map, vec2 size, vec2 uv, float receiver) {
      vec2 texel = uv * size - 0.5;
      vec2 f = fract(texel);
      vec2 base = (floor(texel) + 0.5) / size;
      vec2 step_ = 1.0 / size;
      vec4 depth = vec4(
        texture2D(map, base).r,
        texture2D(map, base + vec2(step_.x, 0.0)).r,
        texture2D(map, base + vec2(0.0, step_.y)).r,
        texture2D(map, base + step_).r);
      vec4 weight = vec4((1.0 - f.x) * (1.0 - f.y), f.x * (1.0 - f.y), (1.0 - f.x) * f.y, f.x * f.y);
      weight *= step(depth, vec4(receiver));
      return vec2(dot(weight, vec4(1.0)), dot(weight, depth));
    }
    vec2 spiral(int index, float count) {
      float angle = float(index) * 2.399963;
      return vec2(cos(angle), sin(angle)) * sqrt((float(index) + 0.5) / count);
    }
    float getShadow( sampler2D shadowMap, vec2 shadowMapSize, float shadowIntensity, float shadowBias, float shadowRadius, vec4 shadowCoord ) {
      bool isLamp = abs(shadowCoord.w - 1.0) > 0.00001;
      shadowCoord.xyz /= shadowCoord.w;
      shadowCoord.z += shadowBias;
      if (shadowCoord.x < 0.0 || shadowCoord.x > 1.0 || shadowCoord.y < 0.0 || shadowCoord.y > 1.0 || shadowCoord.z > 1.0) return 1.0;

      float receiver = shadowCoord.z;
      // A slanted surface changes depth across the soft edge. Following its plane keeps it from
      // shading itself in stripes. At outlines the slope is unusable, so the correction is limited
      // to a few centimeters.
      vec3 alongX = dFdx(shadowCoord.xyz);
      vec3 alongY = dFdy(shadowCoord.xyz);
      float area = alongX.x * alongY.y - alongX.y * alongY.x;
      vec2 slope = abs(area) < 1e-14 ? vec2(0.0) : vec2(
        alongY.y * alongX.z - alongX.y * alongY.z,
        alongX.x * alongY.z - alongY.x * alongX.z) / area;
      vec2 follow = isLamp ? vec2(-0.002, 0.002) : vec2(-0.00012, 0.0003);
      float texel = 1.0 / shadowMapSize.x;
      float receiverMeters = isLamp ? lampDepthMeters(receiver) : receiver;
      float search = isLamp ? min(shadowRadius * 0.5, 0.05) : min(shadowRadius * 0.06, 0.02);
      float blockers = 0.0;
      float depthSum = 0.0;
      for (int i = 0; i < 12; i++) {
        vec2 offset = spiral(i, 12.0) * max(search, texel * 1.5);
        vec2 found = blockerTap(shadowMap, shadowMapSize, shadowCoord.xy + offset,
          receiver + clamp(dot(offset, slope), follow.x, follow.y));
        blockers += found.x;
        depthSum += found.y;
      }
      if (blockers < 0.001) return 1.0;
      float blocker = depthSum / blockers;
      float penumbra = isLamp
        ? shadowRadius * (receiverMeters - lampDepthMeters(blocker)) / (lampDepthMeters(blocker) * receiverMeters)
        : shadowRadius * (receiver - blocker);
      penumbra = clamp(penumbra, texel * 0.75, isLamp ? 0.06 : 0.02);
      float shadow = 0.0;
      for (int i = 0; i < 32; i++) {
        vec2 offset = spiral(i, 32.0) * penumbra;
        shadow += shadowTap(shadowMap, shadowMapSize, shadowCoord.xy + offset, receiver + clamp(dot(offset, slope), follow.x, follow.y));
      }
      return mix(1.0, shadow / 32.0, shadowIntensity);
    }

	`;
  ShaderChunk.shadowmap_pars_fragment = chunk.slice(0, start) + replacement + chunk.slice(end);
}
