import type { MeshStandardMaterial } from 'three';
import type { SurfaceKit } from '../../kit/surfaces';

/**
 * Dark film cells. Their lines are thinner than a pixel from a few steps away, where drawn lines
 * would shimmer. So each line fades to its average tone while it is still two pixels wide, and the
 * swell of the rows fades to the even curve of the cloth. From afar only the soft difference in tone
 * from cell to cell is left.
 */
export function createCellMaterial(surfaces: SurfaceKit, dust: number): MeshStandardMaterial {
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
        float line = 1.0 - smoothstep(width - blur * 0.5, width + blur * 0.5, away);
        float pixels = width * 2.0 / blur;
        return mix(width * 2.0, line, smoothstep(1.4, 2.3, pixels));
      }
      ${shader.fragmentShader
        .replace(
          '#include <color_fragment>',
          `#include <color_fragment>
        float near = 1.0 - smoothstep(0.05, 0.2, max(fwidth(vCell.x), fwidth(vCell.y)));
        vec2 which = floor(vCell);
        float luck = fract(sin(dot(which, vec2(12.9898, 78.233))) * 43758.5453);
        diffuseColor.rgb *= 1.0 + (luck - 0.5) * 0.26 * near;
        float gaps = max(cellLines(vCell.x, 0.014), cellLines(vCell.y, 0.02));
        float bars = cellLines(vCell.x * 3.0 + 0.5, 0.04);
        float fingers = cellLines(vCell.y * 16.0, 0.075);
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.15, 0.105, 0.07), max(bars * 0.21, fingers * 0.09));
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.006, 0.006, 0.008), gaps * 0.85);`,
        )
        .replace(
          '#include <lights_physical_fragment>',
          // The film is matted against glare. A full reflection of a pale sky would turn it gray.
          `#include <lights_physical_fragment>
        material.specularColor *= 0.18;
        material.specularColorBlended *= 0.18;
        material.specularF90 *= 0.06;`,
        )}`;
  };
  material.customProgramCacheKey = () => 'antenna-cells';
  return material;
}
