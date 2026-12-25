import {
  HalfFloatType,
  LinearFilter,
  RepeatWrapping,
  ShaderMaterial,
  type Texture,
  Vector2,
  type WebGLRenderer,
  WebGLRenderTarget,
} from 'three';
import { FullScreenQuad } from 'three/addons/postprocessing/Pass.js';
import { NOISE_GLSL, SKY_GLSL, SKY_UNIFORMS_GLSL } from './glsl';
import type { Setting } from './settings';
import { type SkyUniforms, toColor } from './sky';

const WIDTH = 3072;
const HEIGHT = 1536;
const TILES = 24;

/**
 * A sea of cloud below a floating settlement, marched as a volume once and kept as a panorama.
 * The nearest cloud is about 100 m away, so nobody sees that it has no parallax, and a frame
 * costs one texture lookup. Alpha is how much of the sky behind is hidden.
 */
const CLOUD_FRAGMENT = /* glsl */ `
varying vec2 vUv;
uniform vec3 sunLight;
uniform vec3 albedo;
${SKY_UNIFORMS_GLSL}
${NOISE_GLSL}
${SKY_GLSL}
float billow(vec3 p) {
  float sum = 0.0; float amplitude = 0.55;
  for (int i = 0; i < 4; i++) {
    sum += amplitude * (1.0 - abs(valueNoise(p) * 2.0 - 1.0));
    p = p * 2.17 + vec3(9.1, 3.7, 5.3); amplitude *= 0.5;
  }
  return sum;
}
float cloudTop(vec2 p) {
  float distance_ = length(p);
  float bank = valueNoise(vec3(p.x / 1100.0 + 4.0, 1.0, p.y / 620.0 + 2.0));
  float heap = valueNoise(vec3(p / 330.0, 6.0)) * 0.6 + valueNoise(vec3(p / 150.0, 9.0)) * 0.4;
  float tower = smoothstep(0.58, 0.9, bank) * smoothstep(700.0, 2200.0, distance_) * 520.0;
  return -225.0 + heap * 125.0 + bank * 70.0 + tower * (0.35 + 0.65 * heap);
}
float densityAt(vec3 p, bool fine) {
  float top = cloudTop(p.xz);
  float inside = (top - p.y) / 70.0;
  if (inside < -0.9) return 0.0;
  float shape = fine ? billow(p / 105.0) : 0.62;
  return clamp((inside + (shape - 0.66) * 2.6) * 1.5, 0.0, 1.0);
}
void main() {
  float azimuth = (vUv.x - 0.5) * 6.2831853;
  float elevation = (vUv.y - 0.5) * 3.14159265;
  vec3 ray = vec3(sin(azimuth) * cos(elevation), sin(elevation), cos(azimuth) * cos(elevation));
  vec3 origin = vec3(0.0, 6.0, 0.0);
  if (elevation > 0.5) { gl_FragColor = vec4(0.0); return; }
  vec3 light = vec3(0.0); float through = 1.0;
  float travelled = 40.0;
  float cosine = dot(ray, sunDirection);
  // Forward scattering lights the rims toward the sun; a weak backward part keeps the rest alive.
  float phase = 0.55 + 1.5 * pow(max(cosine, 0.0), 6.0) + 0.12 * cosine * cosine;
  travelled *= 1.0 + 0.045 * fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));
  vec3 level = normalize(vec3(ray.x, 0.06, ray.z));
  vec3 haze = skyGradient(level) + skyScatter(level);
  for (int i = 0; i < 170; i++) {
    float stride = 4.0 + travelled * 0.021;
    vec3 p = origin + ray * travelled;
    if (travelled > 9000.0 || through < 0.01 || p.y > 420.0 || p.y < -330.0) break;
    float density = densityAt(p, true);
    if (density > 0.01) {
      float toward = 0.0; float reach = 14.0;
      for (int s = 0; s < 5; s++) {
        toward += densityAt(p + sunDirection * reach, s < 3) * reach * 0.7;
        reach *= 1.9;
      }
      float direct = exp(-toward * 0.022) * 0.75 + exp(-toward * 0.0045) * 0.25;
      float depth = clamp((cloudTop(p.xz) - p.y) / 130.0, 0.0, 1.0);
      vec3 soft = mix(skyZenith * 0.95 + skyHorizon * 0.12, skyHorizon * 0.1 + skyZenith * 0.35, depth);
      vec3 lit = albedo * (sunLight * direct * phase * 0.3 + soft);
      float fade = 1.0 - exp(-travelled / 5200.0);
      lit = mix(lit, haze, fade * fade * 0.5 + fade * 0.5);
      float opacity = 1.0 - exp(-density * stride * 0.05);
      light += through * opacity * lit;
      through *= 1.0 - opacity;
    }
    travelled += stride * (density > 0.01 ? 0.7 : 1.35);
  }
  // Below the deepest step there is only more cloud.
  float floor_ = smoothstep(-0.005, -0.04, ray.y);
  light += through * floor_ * mix(albedo * skyHorizon * 0.4, haze, 0.8);
  through *= 1.0 - floor_;
  gl_FragColor = vec4(light, 1.0 - through);
}`;

/** Averages the dither that hides the steps of the march. */
const SMOOTH_FRAGMENT = /* glsl */ `
varying vec2 vUv;
uniform sampler2D source;
uniform vec2 texel;
void main() {
  vec4 sum = vec4(0.0); float weight = 0.0;
  for (int y = -2; y <= 2; y++) for (int x = -2; x <= 2; x++) {
    float w = exp(-float(x * x + y * y) * 0.28);
    sum += texture2D(source, vUv + vec2(float(x), float(y)) * texel) * w; weight += w;
  }
  gl_FragColor = sum / weight;
}`;

const VERTEX = `varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }`;

function createPanoramaTarget(): WebGLRenderTarget {
  return new WebGLRenderTarget(WIDTH, HEIGHT, {
    type: HalfFloatType,
    depthBuffer: false,
    minFilter: LinearFilter,
    magFilter: LinearFilter,
    wrapS: RepeatWrapping,
  });
}

export function createCloudPanorama(
  renderer: WebGLRenderer,
  setting: Setting,
  sky: SkyUniforms,
): Texture {
  const target = createPanoramaTarget();
  const material = new ShaderMaterial({
    vertexShader: VERTEX,
    fragmentShader: CLOUD_FRAGMENT,
    uniforms: {
      ...sky,
      sunLight: { value: toColor(setting.sun.color).multiplyScalar(setting.sun.intensity) },
      albedo: { value: toColor(setting.ground.light) },
    },
    depthTest: false,
    depthWrite: false,
  });
  const quad = new FullScreenQuad(material);
  const tile = new Vector2(WIDTH / TILES, HEIGHT);
  // In strips, because a browser may give up on a single draw that takes too long.
  target.scissorTest = true;
  for (let index = 0; index < TILES; index += 1) {
    target.scissor.set(index * tile.x, 0, tile.x, tile.y);
    renderer.setRenderTarget(target);
    quad.render(renderer);
  }
  target.scissorTest = false;

  const smooth = new ShaderMaterial({
    vertexShader: VERTEX,
    fragmentShader: SMOOTH_FRAGMENT,
    uniforms: {
      source: { value: target.texture },
      texel: { value: new Vector2(1 / WIDTH, 1 / HEIGHT) },
    },
    depthTest: false,
    depthWrite: false,
  });
  const result = createPanoramaTarget();
  quad.material = smooth;
  renderer.setRenderTarget(result);
  quad.render(renderer);
  renderer.setRenderTarget(null);
  quad.dispose();
  material.dispose();
  smooth.dispose();
  target.dispose();
  return result.texture;
}
