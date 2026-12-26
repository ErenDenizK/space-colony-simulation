/** Shader functions shared by the sky, the ground, the haze, and the object materials. */

export const NOISE_GLSL = /* glsl */ `
float hash31(vec3 p) {
  p = fract(p * vec3(0.1031, 0.1030, 0.0973));
  p += dot(p, p.yxz + 33.33);
  return fract((p.x + p.y) * p.z);
}
float valueNoise(vec3 p) {
  vec3 cell = floor(p);
  vec3 f = fract(p);
  f = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
  return mix(
    mix(mix(hash31(cell), hash31(cell + vec3(1, 0, 0)), f.x),
        mix(hash31(cell + vec3(0, 1, 0)), hash31(cell + vec3(1, 1, 0)), f.x), f.y),
    mix(mix(hash31(cell + vec3(0, 0, 1)), hash31(cell + vec3(1, 0, 1)), f.x),
        mix(hash31(cell + vec3(0, 1, 1)), hash31(cell + vec3(1, 1, 1)), f.x), f.y), f.z);
}
float fractalNoise(vec3 p) {
  return 0.55 * valueNoise(p) + 0.28 * valueNoise(p * 2.03 + 7.1) + 0.17 * valueNoise(p * 4.1 + 3.7);
}
`;

export const SKY_UNIFORMS_GLSL = /* glsl */ `
uniform vec3 skyZenith;
uniform vec3 skyHorizon;
uniform vec3 skyGlow;
uniform vec3 skyCore;
uniform float skyFalloff;
uniform vec3 sunDirection;
`;

/** Sky light in a direction, without the sun's disc and the stars. Haze uses the same function. */
export const SKY_GLSL = /* glsl */ `
vec3 skyGradient(vec3 direction) {
  float height = clamp(direction.y, 0.0, 1.0);
  return mix(skyHorizon, skyZenith, pow(height, skyFalloff));
}
vec3 skyScatter(vec3 direction) {
  float toSun = max(dot(direction, sunDirection), 0.0);
  return skyGlow * (0.55 * pow(toSun, 5.0) + 0.6 * pow(toSun, 28.0)) + skyCore * pow(toSun, 220.0);
}
`;
