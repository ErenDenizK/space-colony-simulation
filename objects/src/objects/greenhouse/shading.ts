import { type Material, ShaderChunk } from 'three';

/** Changes one piece of a material's fragment shader, on top of what the kit already does. */
function patch(material: Material, name: string, from: string, to: string): void {
  const before = material.onBeforeCompile.bind(material);
  const key = material.customProgramCacheKey();
  material.onBeforeCompile = (shader, renderer) => {
    before(shader, renderer);
    shader.fragmentShader = shader.fragmentShader.replace(from, to);
  };
  material.customProgramCacheKey = () => `${key}-${name}`;
}

/**
 * With multisampling, a pixel that only grazes a thin triangle reads its values from outside of it.
 * Light can turn negative there, which leaves a black speck on a leaf or on the film.
 */
export function withoutSpecks<T extends Material>(material: T): T {
  patch(
    material,
    'without-specks',
    '#include <opaque_fragment>',
    'outgoingLight = clamp(outgoingLight, vec3(0.0), vec3(60.0));\n#include <opaque_fragment>',
  );
  return material;
}

/**
 * Lamps of the stage stand among the plants to draw leaf shadows on the ground outside. At arm's
 * length they would burn white points into leaves and film, which get their light from the room.
 */
export function withoutLamps<T extends Material>(material: T): T {
  patch(
    material,
    'without-lamps',
    '#include <lights_fragment_begin>',
    ShaderChunk.lights_fragment_begin.replace('#if ( NUM_SPOT_LIGHTS > 0 ) &&', '#if 0 &&'),
  );
  return material;
}

/**
 * Lamps hang above, so upper leaves are bright and the soil lies in their shade. The room light of
 * the kit falls off with distance alone; this adds what the leaves above keep from those below.
 */
export function withShadeBelow<T extends Material>(
  material: T,
  from: readonly [meters: number, share: number],
  to: readonly [meters: number, share: number],
): T {
  const [a, b, low, high] = [from[0], to[0], from[1], to[1]].map((value) => value.toFixed(3));
  patch(
    material,
    `shade-below-${a}-${b}-${low}-${high}`,
    '#include <lights_physical_fragment>',
    `totalEmissiveRadiance *= mix(${low}, ${high}, smoothstep(${a}, ${b}, vSurfaceRoom.y));
    #include <lights_physical_fragment>`,
  );
  return material;
}
