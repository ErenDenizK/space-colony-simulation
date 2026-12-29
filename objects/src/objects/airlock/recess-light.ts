import { type MeshStandardMaterial, ShaderChunk, Vector3, Vector4 } from 'three';

/** A round bar between two points that throws a shadow in the recess. */
export interface Bar {
  from: Vector3;
  to: Vector3;
  radius: number;
  toRadius?: number;
}

/** A flat rounded rectangle that throws a shadow, as a sheet or, with `rim`, as a frame. */
export interface Panel {
  middle: Vector3;
  /** Unit vectors in its plane. */
  right: Vector3;
  up: Vector3;
  width: number;
  height: number;
  radius: number;
  /** Width of the frame. Without it, the panel is whole. */
  rim?: number;
}

export interface Shadows {
  bars: Bar[];
  panels: Panel[];
}

const FUNCTIONS = (bars: number, panels: number): string => /* glsl */ `
  uniform mat4 modelViewMatrix;
  uniform vec4 recessBars[${bars * 2}];
  uniform vec4 recessPanels[${panels * 3}];
  uniform float recessRims[${panels}];
  float recessBox(vec2 q, vec2 size, float round_) {
    vec2 d = abs(q) - size + round_;
    return length(max(d, 0.0)) + min(max(d.x, d.y), 0.0) - round_;
  }
  /** Light that reaches this place. The source looks 2 * spread wide and stands \`reach\` away. */
  float recessLight(vec3 toLightView, float reach, float spread) {
    vec3 p = vSurfaceRoom;
    // The object is never scaled, so the transpose turns a direction back into its space.
    vec3 l = normalize(transpose(mat3(modelViewMatrix)) * toLightView);
    float lit = 1.0;
    for (int i = 0; i < ${panels}; i++) {
      vec4 c = recessPanels[i * 3]; vec4 u = recessPanels[i * 3 + 1]; vec4 v = recessPanels[i * 3 + 2];
      vec3 n = cross(u.xyz, v.xyz);
      float slope = dot(l, n);
      if (abs(slope) < 0.0001) continue;
      float t = dot(c.xyz - p, n) / slope;
      if (t <= 0.0 || t >= reach) continue;
      vec3 q = p + l * t - c.xyz;
      vec2 at = vec2(dot(q, u.xyz), dot(q, v.xyz));
      float soft = 0.0012 + t * spread / max(abs(slope), 0.35);
      float dark = 1.0 - smoothstep(-soft, soft, recessBox(at, vec2(u.w, v.w), c.w));
      float rim = recessRims[i];
      if (rim > 0.0)
        dark *= smoothstep(-soft, soft, recessBox(at, vec2(u.w, v.w) - rim, max(c.w - rim, 0.001)));
      lit *= 1.0 - dark * smoothstep(0.0, 0.012, t);
    }
    for (int i = 0; i < ${bars}; i++) {
      vec4 a = recessBars[i * 2]; vec4 b = recessBars[i * 2 + 1];
      vec3 ba = b.xyz - a.xyz; vec3 oa = p - a.xyz;
      float along = dot(ba, l);
      float h = clamp((dot(ba, oa) - along * dot(l, oa)) / max(dot(ba, ba) - along * along, 0.00001), 0.0, 1.0);
      vec3 near = a.xyz + ba * h;
      float t = dot(near - p, l);
      if (t <= 0.0 || t >= reach) continue;
      float r = mix(a.w, b.w, h);
      float soft = 0.0012 + t * spread;
      float dark = 1.0 - smoothstep(-soft, soft, length(p + l * t - near) - r);
      // A source that looks wider than the bar is never fully hidden by it.
      lit *= 1.0 - dark * min(1.0, 1.3 * r / soft) * smoothstep(0.0, r + 0.012, t);
    }
    return lit;
  }`;

/** Sun and lamps as they look from the recess: half of their apparent width. */
const SUN_SPREAD = 0.03;
const LAMP_SPREAD = 0.075;
/** What stands closer than this toward the sun is computed; the shadow map brings the rest. */
const NEAR_SHARE = (5 / 440).toFixed(5);

/** The usual lights, but with the shadows of the recess in place of those from a map. */
function lightsChunk(): string {
  const chunk = ShaderChunk.lights_fragment_begin;
  const sun = 'vDirectionalShadowCoord[ i ] ) : 1.0;';
  const lamp = 'vSpotLightCoord[ i ] ) : 1.0;';
  const lampLookup =
    'directLight.color *= ( directLight.visible && receiveShadow ) ? getShadow( spotShadowMap';
  if (!chunk.includes(sun) || !chunk.includes(lamp) || !chunk.includes(lampLookup))
    throw new Error('three changed its light shader; update recess-light.ts');
  return chunk
    .replace(
      sun,
      `vDirectionalShadowCoord[ i ] - vec4(0.0, 0.0, ${NEAR_SHARE}, 0.0) ) : 1.0;
       directLight.color *= recessLight(directLight.direction, 50.0, ${SUN_SPREAD});`,
    )
    .replace(
      lampLookup,
      `directLight.color *= recessLight(directLight.direction, length(spotLight.position - geometryPosition), ${LAMP_SPREAD});
       if (false) directLight.color *= ( directLight.visible && receiveShadow ) ? getShadow( spotShadowMap`,
    );
}

/**
 * People stand so close to the door that the texels of a shadow map would show as steps. The parts
 * that throw shadows there are few and simple, so each point of the recess looks for them itself,
 * at any distance without a step. What stands farther off, such as another building, still comes
 * from the shadow map.
 */
export function lightRecess(
  material: MeshStandardMaterial,
  { bars, panels }: Shadows,
): MeshStandardMaterial {
  const uniforms = {
    recessBars: {
      value: bars.flatMap(({ from, to, radius, toRadius = radius }) => [
        new Vector4(from.x, from.y, from.z, radius),
        new Vector4(to.x, to.y, to.z, toRadius),
      ]),
    },
    recessPanels: {
      value: panels.flatMap(({ middle, right, up, width, height, radius }) => [
        new Vector4(middle.x, middle.y, middle.z, radius),
        new Vector4(right.x, right.y, right.z, width / 2),
        new Vector4(up.x, up.y, up.z, height / 2),
      ]),
    },
    recessRims: { value: panels.map(({ rim = 0 }) => rim) },
  };
  const weather = material.onBeforeCompile.bind(material);
  const key = material.customProgramCacheKey.bind(material);
  material.onBeforeCompile = (shader, renderer) => {
    weather(shader, renderer);
    Object.assign(shader.uniforms, uniforms);
    shader.fragmentShader = shader.fragmentShader
      .replace('void main() {', `${FUNCTIONS(bars.length, panels.length)}\nvoid main() {`)
      .replace('#include <lights_fragment_begin>', lightsChunk());
  };
  material.customProgramCacheKey = () => `${key()}-recess-${bars.length}-${panels.length}`;
  return material;
}
