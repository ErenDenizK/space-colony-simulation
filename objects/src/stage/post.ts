import {
  AgXToneMapping,
  type Camera,
  DepthTexture,
  type DirectionalLight,
  HalfFloatType,
  LinearFilter,
  Matrix4,
  NearestFilter,
  type PerspectiveCamera,
  type Scene,
  ShaderChunk,
  ShaderMaterial,
  type SpotLight,
  type Texture,
  UnsignedIntType,
  Vector2,
  Vector3,
  type WebGLRenderer,
  WebGLRenderTarget,
} from 'three';
import { FullScreenQuad } from 'three/addons/postprocessing/Pass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { NOISE_GLSL, SKY_GLSL, SKY_UNIFORMS_GLSL } from './glsl';
import type { Setting } from './settings';
import type { SkyUniforms } from './sky';
import { LAMP_FAR_METERS } from './soft-shadows';

export const MAX_LAMPS = 6;

const QUAD_VERTEX = /* glsl */ `
varying vec2 vUv;
void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }`;

const VIEW_GLSL = /* glsl */ `
uniform sampler2D depthMap;
uniform mat4 inverseProjection;
uniform mat4 inverseView;
vec3 viewPosition(vec2 uv) {
  vec4 p = inverseProjection * vec4(vec3(uv, texture2D(depthMap, uv).r) * 2.0 - 1.0, 1.0);
  return p.xyz / p.w;
}`;

/** Contact darkness from depth alone, at two scales: joints and edges, then whole volumes. */
const OCCLUSION_FRAGMENT = /* glsl */ `
varying vec2 vUv;
${VIEW_GLSL}
uniform vec2 resolution;
uniform float focalPixels;
// Depth is known at the middle of a full-size pixel. Read elsewhere, a slanted wall gets stripes.
vec2 onPixel(vec2 uv) {
  vec2 size = vec2(textureSize(depthMap, 0));
  return (floor(uv * size) + 0.5) / size;
}
vec3 normalAt(vec2 uv, vec3 p) {
  vec2 t = 2.0 / vec2(textureSize(depthMap, 0));
  vec3 r = viewPosition(uv + vec2(t.x, 0.0)) - p; vec3 l = p - viewPosition(uv - vec2(t.x, 0.0));
  vec3 u = viewPosition(uv + vec2(0.0, t.y)) - p; vec3 d = p - viewPosition(uv - vec2(0.0, t.y));
  vec3 dx = abs(r.z) < abs(l.z) ? r : l;
  vec3 dy = abs(u.z) < abs(d.z) ? u : d;
  return normalize(cross(dx, dy));
}
float gather(vec3 p, vec3 n, float radius, float turn) {
  float pixels = clamp(radius * focalPixels / -p.z, 2.0, 110.0);
  float sum = 0.0;
  for (int i = 0; i < 16; i++) {
    float f = (float(i) + 0.5) / 16.0;
    float a = float(i) * 2.399963 + turn;
    vec2 uv = vUv + vec2(cos(a), sin(a)) * f * pixels / resolution;
    // Nothing is known beyond the edge of the picture, so those samples stay bright.
    if (any(lessThan(uv, vec2(0.0))) || any(greaterThan(uv, vec2(1.0)))) continue;
    vec3 q = viewPosition(onPixel(uv)) - p;
    float d2 = dot(q, q);
    float facing = max(dot(q, n) - 0.004 * -p.z - 0.04 * sqrt(d2), 0.0) / sqrt(d2 + 0.0001);
    sum += facing * max(0.0, 1.0 - d2 / (radius * radius));
  }
  return sum / 16.0;
}
void main() {
  vec2 here = onPixel(vUv);
  float depth = texture2D(depthMap, here).r;
  vec3 p = viewPosition(here);
  if (depth >= 1.0 || -p.z > 300.0) { gl_FragColor = vec4(1.0); return; }
  vec3 n = normalAt(here, p);
  float turn = 6.2832 * fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));
  float fine = gather(p, n, 0.22, turn);
  float broad = gather(p, n, 1.7, turn + 1.0);
  gl_FragColor = vec4(clamp(1.0 - fine * 1.5, 0.0, 1.0) * clamp(1.0 - broad * 1.35, 0.0, 1.0));
}`;

/** Light in the air: how much sun reaches each stretch of the view ray, plus the glow of lamps. */
const AIR_FRAGMENT = /* glsl */ `
varying vec2 vUv;
${VIEW_GLSL}
uniform vec3 eye;
uniform sampler2D sunMap;
uniform mat4 sunMatrix;
uniform float sunMapMeters;
uniform float density;
uniform float scaleHeight;
uniform float time;
#define LAMPS ${MAX_LAMPS}
uniform int lampCount;
uniform sampler2D lampMap[LAMPS];
uniform mat4 lampMatrix[LAMPS];
uniform vec3 lampPosition[LAMPS];
uniform vec3 lampDirection[LAMPS];
uniform vec3 lampColor[LAMPS];
uniform float lampCosine[LAMPS];
${NOISE_GLSL}
float sunlit(vec3 p) {
  vec4 c = sunMatrix * vec4(p, 1.0);
  if (any(lessThan(c.xyz, vec3(0.0))) || any(greaterThan(c.xyz, vec3(1.0)))) return 1.0;
  return step(c.z - 0.0008, texture2D(sunMap, c.xy).r);
}
vec3 lampAt(vec3 p, vec3 position, vec3 direction, vec3 color, float cosine, float lit) {
  vec3 away = p - position;
  float d2 = dot(away, away);
  float cone = smoothstep(cosine, mix(cosine, 1.0, 0.6), dot(away / sqrt(d2 + 1e-4), direction));
  return color * cone * lit / (d2 + 0.35);
}
#define LAMP_STEP(I) { \
  vec3 toLamp = lampPosition[I] - eye; \
  float along = clamp(dot(toLamp, ray), 0.0, distance_); \
  float gap = length(toLamp - ray * along); \
  float reach = 9.0; \
  if (gap < reach) { \
    float half_ = sqrt(reach * reach - gap * gap); \
    float from = max(along - half_, 0.0); float to = min(dot(toLamp, ray) + half_, distance_); \
    if (to > from) { \
      float stride = (to - from) / 14.0; \
      for (int s = 0; s < 14; s++) { \
        vec3 p = eye + ray * (from + stride * (float(s) + jitter)); \
        vec4 c = lampMatrix[I] * vec4(p, 1.0); c.xyz /= c.w; \
        float lit = c.w > 0.0 && all(greaterThan(c.xy, vec2(0.0))) && all(lessThan(c.xy, vec2(1.0))) \
          ? step(c.z - 0.0004, texture2D(lampMap[I], c.xy).r) : 0.0; \
        lampLight += lampAt(p, lampPosition[I], lampDirection[I], lampColor[I], lampCosine[I], lit) * stride; \
      } } } }
void main() {
  vec3 viewPos = viewPosition(vUv);
  vec3 world = (inverseView * vec4(viewPos, 1.0)).xyz;
  vec3 toPoint = world - eye;
  float distance_ = length(toPoint);
  vec3 ray = toPoint / distance_;
  float jitter = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));

  float reachSun = min(distance_, sunMapMeters);
  float lit = 0.0; float weight = 0.0;
  const float COUNT = 20.0;
  for (float i = 0.0; i < COUNT; i++) {
    vec3 p = eye + ray * reachSun * (i + jitter) / COUNT;
    float w = exp(-max(p.y, 0.0) / scaleHeight) * (0.55 + 0.9 * valueNoise(p * vec3(0.1, 0.22, 0.1) + vec3(time * 0.06, 0.0, 0.0)));
    lit += w * sunlit(p); weight += w;
  }
  vec3 lampLight = vec3(0.0);
  if (lampCount > 0) LAMP_STEP(0)
  if (lampCount > 1) LAMP_STEP(1)
  if (lampCount > 2) LAMP_STEP(2)
  if (lampCount > 3) LAMP_STEP(3)
  if (lampCount > 4) LAMP_STEP(4)
  if (lampCount > 5) LAMP_STEP(5)
  gl_FragColor = vec4(lampLight, lit / max(weight, 0.0001));
}`;

/** Removes the dither of the half-size buffers without smearing across edges in depth. */
const SMOOTH_FRAGMENT = /* glsl */ `
varying vec2 vUv;
${VIEW_GLSL}
uniform sampler2D source;
uniform vec2 texel;
void main() {
  float center = viewPosition(vUv).z;
  vec4 sum = vec4(0.0); float weight = 0.0;
  for (int y = -2; y <= 2; y++) for (int x = -2; x <= 2; x++) {
    vec2 uv = vUv + vec2(float(x), float(y)) * texel;
    float w = exp(-abs(viewPosition(uv).z - center) * 9.0 / max(-center * 0.12, 0.35)) * exp(-float(x * x + y * y) * 0.06);
    sum += texture2D(source, uv) * w; weight += w;
  }
  gl_FragColor = sum / max(weight, 0.0001);
}`;

const COMPOSITE_FRAGMENT = /* glsl */ `
varying vec2 vUv;
${VIEW_GLSL}
uniform sampler2D colorMap;
uniform sampler2D occlusionMap;
uniform sampler2D airMap;
uniform vec3 eye;
uniform vec3 sunColor;
uniform float density;
uniform float scaleHeight;
uniform float sunShare;
uniform float lampGlow;
uniform float occlusionStrength;
${SKY_UNIFORMS_GLSL}
${SKY_GLSL}
void main() {
  vec3 color = texture2D(colorMap, vUv).rgb;
  float depth = texture2D(depthMap, vUv).r;
  vec3 world = (inverseView * vec4(viewPosition(vUv), 1.0)).xyz;
  vec3 toPoint = world - eye;
  float distance_ = length(toPoint);
  vec3 ray = toPoint / distance_;
  vec4 air = texture2D(airMap, vUv);
  if (depth < 1.0) {
    // Bright pixels are lamps and lit rooms; darkness from contact does not apply to them.
    float ao = texture2D(occlusionMap, vUv).r;
    float glow = smoothstep(1.2, 2.5, max(color.r, max(color.g, color.b)));
    color *= mix(1.0, mix(ao, 1.0, glow), occlusionStrength);
    float climb = toPoint.y / scaleHeight;
    float start = exp(-max(eye.y, 0.0) / scaleHeight);
    float path = abs(climb) < 0.001 ? distance_ : distance_ * (1.0 - exp(-climb)) / climb;
    float transmittance = exp(-density * start * max(path, 0.0));
    vec3 level = normalize(vec3(ray.x, max(ray.y, 0.0) * 0.4 + 0.015, ray.z));
    vec3 haze = skyGradient(level) * (1.0 - sunShare) + (skyScatter(level) + skyGradient(level) * sunShare) * air.a;
    color = color * transmittance + haze * (1.0 - transmittance);
  }
  color += air.rgb * density * lampGlow;
  gl_FragColor = vec4(color, 1.0);
}`;

const FINISH_FRAGMENT = /* glsl */ `
varying vec2 vUv;
uniform sampler2D source;
uniform float vignette;
#define saturate(a) clamp(a, 0.0, 1.0)
${ShaderChunk.tonemapping_pars_fragment}
void main() {
  vec3 color = texture2D(source, vUv).rgb;
  vec2 offset = vUv - 0.5;
  color *= 1.0 - vignette * dot(offset, offset);
  color = AgXToneMapping(color);
  // AgX is gentle by design. A little more slope and color keeps the haze from looking washed out.
  color = pow(max(color, 0.0), vec3(1.3));
  float light = dot(color, vec3(0.2126, 0.7152, 0.0722));
  color = mix(vec3(light), color, 1.32);
  gl_FragColor = vec4(max(color, 0.0), 1.0);
  #include <colorspace_fragment>
  // Hides banding in the wide, quiet gradients. It is below one step of an 8-bit display.
  gl_FragColor.rgb += (fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))) - 0.5) / 255.0;
}`;

function createPass(
  fragmentShader: string,
  uniforms: Record<string, { value: unknown }>,
): ShaderMaterial {
  return new ShaderMaterial({
    vertexShader: QUAD_VERTEX,
    fragmentShader,
    uniforms,
    depthTest: false,
    depthWrite: false,
  });
}

export interface PostInputs {
  scene: Scene;
  camera: PerspectiveCamera;
  sun: DirectionalLight;
  lamps: SpotLight[];
  timeSeconds: number;
}

export class PostPipeline {
  private readonly quad = new FullScreenQuad();
  private readonly sceneTarget: WebGLRenderTarget;
  private readonly composedTarget: WebGLRenderTarget;
  private readonly half: [
    WebGLRenderTarget,
    WebGLRenderTarget,
    WebGLRenderTarget,
    WebGLRenderTarget,
  ];
  private readonly occlusion: ShaderMaterial;
  private readonly air: ShaderMaterial;
  private readonly smooth: ShaderMaterial;
  private readonly composite: ShaderMaterial;
  private readonly finish: ShaderMaterial;
  private readonly bloom: UnrealBloomPass;
  private readonly inverseProjection = { value: new Matrix4() };
  private readonly inverseView = { value: new Matrix4() };
  private readonly eye = { value: new Vector3() };

  constructor(
    private readonly renderer: WebGLRenderer,
    setting: Setting,
    sky: SkyUniforms,
    samples: number,
  ) {
    const depthTexture = new DepthTexture(1, 1, UnsignedIntType);
    depthTexture.minFilter = NearestFilter;
    depthTexture.magFilter = NearestFilter;
    this.sceneTarget = new WebGLRenderTarget(1, 1, { type: HalfFloatType, samples, depthTexture });
    this.composedTarget = new WebGLRenderTarget(1, 1, { type: HalfFloatType });
    const createHalf = () =>
      new WebGLRenderTarget(1, 1, {
        type: HalfFloatType,
        depthBuffer: false,
        magFilter: LinearFilter,
      });
    this.half = [createHalf(), createHalf(), createHalf(), createHalf()];

    const view = {
      depthMap: { value: depthTexture },
      inverseProjection: this.inverseProjection,
      inverseView: this.inverseView,
      eye: this.eye,
    };
    const airValues = {
      density: { value: setting.air.densityPerMeter },
      scaleHeight: { value: setting.air.scaleHeightMeters },
    };
    this.occlusion = createPass(OCCLUSION_FRAGMENT, {
      ...view,
      resolution: { value: new Vector2() },
      focalPixels: { value: 1 },
    });
    this.air = createPass(AIR_FRAGMENT, {
      ...view,
      ...airValues,
      time: { value: 0 },
      sunMap: { value: null },
      sunMatrix: { value: new Matrix4() },
      sunMapMeters: { value: 120 },
      lampCount: { value: 0 },
      lampMap: { value: Array.from({ length: MAX_LAMPS }, () => null) },
      lampMatrix: { value: Array.from({ length: MAX_LAMPS }, () => new Matrix4()) },
      lampPosition: { value: Array.from({ length: MAX_LAMPS }, () => new Vector3()) },
      lampDirection: { value: Array.from({ length: MAX_LAMPS }, () => new Vector3()) },
      lampColor: { value: Array.from({ length: MAX_LAMPS }, () => new Vector3()) },
      lampCosine: { value: new Array<number>(MAX_LAMPS).fill(1) },
    });
    this.smooth = createPass(SMOOTH_FRAGMENT, {
      ...view,
      source: { value: null },
      texel: { value: new Vector2() },
    });
    this.composite = createPass(COMPOSITE_FRAGMENT, {
      ...view,
      ...airValues,
      ...sky,
      colorMap: { value: this.sceneTarget.texture },
      occlusionMap: { value: this.half[1].texture },
      airMap: { value: this.half[3].texture },
      sunShare: { value: setting.air.sunShare },
      lampGlow: { value: setting.air.lampGlow },
      occlusionStrength: { value: 0.9 },
    });
    this.finish = createPass(FINISH_FRAGMENT, {
      source: { value: this.composedTarget.texture },
      toneMappingExposure: { value: setting.exposure },
      vignette: { value: 0.42 },
    });
    this.finish.toneMapped = false;
    this.bloom = new UnrealBloomPass(new Vector2(1, 1), setting.bloom, 0.75, 1.25);
    // A hard threshold would draw a visible contour across a bright sky.
    (this.bloom.highPassUniforms as Record<string, { value: number }>).smoothWidth!.value = 0.9;
  }

  /** The tone curve is applied here and not in the materials. */
  static readonly toneMapping = AgXToneMapping;

  setSize(width: number, height: number): void {
    this.sceneTarget.setSize(width, height);
    this.composedTarget.setSize(width, height);
    const halfWidth = Math.max(1, Math.ceil(width / 2));
    const halfHeight = Math.max(1, Math.ceil(height / 2));
    for (const target of this.half) target.setSize(halfWidth, halfHeight);
    (this.occlusion.uniforms.resolution!.value as Vector2).set(halfWidth, halfHeight);
    (this.smooth.uniforms.texel!.value as Vector2).set(1 / halfWidth, 1 / halfHeight);
    this.bloom.setSize(width, height);
  }

  render(inputs: PostInputs): void {
    const { scene, camera, sun, lamps } = inputs;
    camera.updateMatrixWorld();
    this.renderer.setRenderTarget(this.sceneTarget);
    this.renderer.render(scene, camera as Camera);

    this.inverseProjection.value.copy(camera.projectionMatrixInverse);
    this.inverseView.value.copy(camera.matrixWorld);
    camera.getWorldPosition(this.eye.value);
    this.occlusion.uniforms.focalPixels!.value =
      this.half[0].height / (2 * Math.tan((camera.fov * Math.PI) / 360));
    this.updateAir(sun, lamps, inputs.timeSeconds);

    this.draw(this.occlusion, this.half[0]);
    this.smoothInto(this.half[0].texture, this.half[1]);
    this.draw(this.air, this.half[2]);
    this.smoothInto(this.half[2].texture, this.half[3]);
    this.draw(this.composite, this.composedTarget);
    this.bloom.render(this.renderer, this.composedTarget, this.composedTarget, 0, false);
    this.draw(this.finish, null);
  }

  private updateAir(sun: DirectionalLight, lamps: SpotLight[], timeSeconds: number): void {
    const uniforms = this.air.uniforms;
    uniforms.time!.value = timeSeconds;
    uniforms.sunMap!.value = sun.shadow.map?.depthTexture ?? null;
    (uniforms.sunMatrix!.value as Matrix4).copy(sun.shadow.matrix);
    const lit = lamps.filter((lamp) => lamp.visible && lamp.shadow.map).slice(0, MAX_LAMPS);
    uniforms.lampCount!.value = lit.length;
    lit.forEach((lamp, index) => {
      (uniforms.lampMap!.value as (Texture | null)[])[index] =
        lamp.shadow.map?.depthTexture ?? null;
      (uniforms.lampMatrix!.value as Matrix4[])[index]!.copy(lamp.shadow.matrix);
      const position = (uniforms.lampPosition!.value as Vector3[])[index]!;
      lamp.getWorldPosition(position);
      const direction = (uniforms.lampDirection!.value as Vector3[])[index]!;
      lamp.target.getWorldPosition(direction).sub(position).normalize();
      (uniforms.lampColor!.value as Vector3[])
        [index]!.set(lamp.color.r, lamp.color.g, lamp.color.b)
        .multiplyScalar(lamp.intensity);
      (uniforms.lampCosine!.value as number[])[index] = Math.cos(lamp.angle);
    });
  }

  private smoothInto(source: Texture, target: WebGLRenderTarget): void {
    this.smooth.uniforms.source!.value = source;
    this.draw(this.smooth, target);
  }

  private draw(material: ShaderMaterial, target: WebGLRenderTarget | null): void {
    this.renderer.setRenderTarget(target);
    this.quad.material = material;
    this.quad.render(this.renderer);
  }
}

export const LAMP_REACH_METERS = LAMP_FAR_METERS;
