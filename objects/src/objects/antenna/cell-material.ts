import type { MeshStandardMaterial } from 'three';
import type { SurfaceKit } from '../../kit/surfaces';

/**
 * Dark film cells. Their lines are thinner than a pixel from a few steps away, where drawn lines
 * would shimmer. So each line fades to its average tone once it is thinner than a pixel, and the
 * swell of the rows fades to the even curve of the cloth. From afar only the soft difference in tone
 * from cell to cell is left.
 *
 * `nightness` strengthens the sky in the film: by night it is all that shows the sails.
 */
export function createCellMaterial(
  surfaces: SurfaceKit,
  dust: number,
  nightness: number,
): MeshStandardMaterial {
  const material = surfaces.createSurface({
    vertexColors: true,
    color: 0xffffff,
    roughness: 0.55,
    metalness: 0,
    dust,
    variation: 0.1,
  });
  const weather = material.onBeforeCompile.bind(material);
  material.onBeforeCompile = (shader, renderer) => {
    weather(shader, renderer);
    shader.vertexShader = `attribute vec2 cell;\nattribute vec3 calm;\nvarying vec2 vCell;\n${shader.vertexShader
      .replace(
        '#include <beginnormal_vertex>',
        `#include <beginnormal_vertex>
        float cellFar = length((modelViewMatrix * vec4(position, 1.0)).xyz);
        objectNormal = normalize(mix(objectNormal, calm, smoothstep(5.0, 9.0, cellFar)));`,
      )
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvCell = cell;')}`;
    shader.fragmentShader = `varying vec2 vCell;
      // 'width' is half of the line, as a share of its pitch.
      float cellLines(float at, float width) {
        // The true width across the line; fwidth would call a slanting line thinner than it is.
        float blur = max(length(vec2(dFdx(at), dFdy(at))), 1e-5);
        float away = 0.5 - abs(fract(at) - 0.5);
        // The share of this pixel that the line covers, so that a line thinner than a pixel stays calm.
        float line = clamp((width - away) / blur + 0.5, 0.0, 1.0)
          - clamp((-width - away) / blur + 0.5, 0.0, 1.0);
        float pixels = width * 2.0 / blur;
        return mix(width * 2.0, line, smoothstep(0.45, 1.1, pixels));
      }
      ${shader.fragmentShader
        .replace(
          '#include <color_fragment>',
          `#include <color_fragment>
        float near = 1.0 - smoothstep(0.05, 0.2, max(fwidth(vCell.x), fwidth(vCell.y)));
        vec2 which = floor(vCell);
        float luck = fract(sin(dot(which, vec2(12.9898, 78.233))) * 43758.5453);
        diffuseColor.rgb *= 1.0 + (luck - 0.5) * 0.26 * near;
        float gaps = max(cellLines(vCell.x, 0.02), cellLines(vCell.y, 0.026));
        float bars = cellLines(vCell.x * 3.0 + 0.5, 0.04);
        float fingers = cellLines(vCell.y * 16.0, 0.075);
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.075, 0.1, 0.135), max(bars * 0.2, fingers * 0.09));
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.1, 0.125, 0.16), gaps * 0.36);`,
        )
        .replace(
          '#include <lights_physical_fragment>',
          // The film is matted against glare. A full reflection of a pale sky would turn it gray.
          `#include <lights_physical_fragment>
        material.specularColor *= 0.18;
        material.specularColorBlended *= 0.18;
        material.specularF90 *= 0.06;`,
        )
        .replace(
          '#include <lights_fragment_end>',
          // Instead, the film returns a weak and blurred sky, and only its blue share.
          `#include <lights_fragment_end>
        {
          float graze = pow(1.0 - saturate(dot(geometryNormal, geometryViewDir)), 3.0);
          vec3 skyInFilm = getIBLRadiance(geometryViewDir, geometryNormal, 0.4);
          float skyLight = dot(skyInFilm, vec3(0.25, 0.6, 0.15));
          totalEmissiveRadiance += vec3(0.34, 0.66, 1.0) * skyLight * (0.016 + 0.13 * graze)
            * ${(1 + 2.6 * nightness).toFixed(3)} * (1.0 - gaps * 0.5);
        }`,
        )}`;
  };
  material.customProgramCacheKey = () => 'antenna-cells';
  return material;
}
