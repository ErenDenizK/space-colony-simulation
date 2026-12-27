import { type Color, DoubleSide, type MeshStandardMaterial } from 'three';
import type { SurfaceKit } from '../../kit/surfaces';
import { FEED, RIB_TURN, RIBS, RIM_RADIUS } from './dish';

/**
 * The cloth of the dish. The sun passes through it, with the seams over the ribs darker, because
 * cloth, pocket, and rib lie on each other there. At night the feed lights it: bright around the
 * hub, and down to a third at the rim, so that the hollow of the bowl stays readable.
 */
export function createBowlMaterial(
  surfaces: SurfaceKit,
  options: { dust: number; glow: Color },
): MeshStandardMaterial {
  const material = surfaces.createSurface({
    vertexColors: true,
    color: 0xffffff,
    side: DoubleSide,
    roughness: 0.8,
    dust: options.dust,
    variation: 0.14,
  });
  const weather = material.onBeforeCompile.bind(material);
  const uniforms = { bowlGlow: { value: options.glow }, bowlFeed: { value: FEED } };
  material.onBeforeCompile = (shader, renderer) => {
    weather(shader, renderer);
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = `varying vec3 vBowlNormal;\n${shader.vertexShader.replace(
      '#include <begin_vertex>',
      '#include <begin_vertex>\nvBowlNormal = objectNormal;',
    )}`;
    shader.fragmentShader = `varying vec3 vBowlNormal;
      uniform vec3 bowlGlow; uniform vec3 bowlFeed;
      float bowlSeam(vec2 at) {
        float gore = atan(at.y, at.x) / 6.2831853 * ${RIBS.toFixed(1)} - ${RIB_TURN.toFixed(3)};
        float away = abs(fract(gore + 0.5) - 0.5) * 6.2831853 / ${RIBS.toFixed(1)} * length(at);
        float soft = max(fwidth(away), 0.004);
        return 1.0 - smoothstep(0.018 - soft, 0.018 + soft, away);
      }
      ${shader.fragmentShader.replace(
        '#include <lights_fragment_end>',
        `#include <lights_fragment_end>
        {
          float seam = bowlSeam(vSurfaceRoom.xy);
          float reach = saturate((length(vSurfaceRoom.xy) - 0.16) / ${(RIM_RADIUS - 0.16).toFixed(3)});
          // The side that is seen: the hollow one looks along +z of the dish.
          float hollow = step(0.0, cross(dFdx(vSurfaceRoom), dFdy(vSurfaceRoom)).z);
          #if NUM_DIR_LIGHTS > 0
            float behind = saturate(dot(-normal, directionalLights[0].direction));
            vec3 passed = directionalLights[0].color * vec3(1.0, 0.8, 0.55) * pow(behind, 0.7);
            reflectedLight.directDiffuse += diffuseColor.rgb * passed * RECIPROCAL_PI
              * 0.46 * mix(1.0, 0.3, seam);
          #endif
          vec3 toFeed = normalize(bowlFeed - vSurfaceRoom);
          // Raised to a power, so that the swell of every gore turns visibly toward the light.
          float facing = pow(saturate(abs(dot(normalize(vBowlNormal), toFeed))), 2.5);
          float fall = mix(0.1, 1.3, pow(1.0 - reach, 1.6)) * mix(0.55, 1.0, facing);
          totalEmissiveRadiance += diffuseColor.rgb * bowlGlow * fall
            * mix(1.0, 0.42, seam) * mix(0.3, 1.0, hollow);
        }`,
      )}`;
  };
  material.customProgramCacheKey = () => 'antenna-bowl';
  return material;
}
