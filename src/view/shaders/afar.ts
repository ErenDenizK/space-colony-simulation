/**
 * The land from far above. See `afar.ts`, which has the same formula for its colors and says why each
 * tone lies where it does.
 *
 * Nothing here is a pattern of its own. The noise only makes the borders of the causes ragged, and it is
 * the same noise that lifts and lowers the ground: its valleys are lower than the land around them, so
 * they are darker and wetter, and the star shades the slopes on both sides of them.
 */

import { BARE, CREST, FULL, LIE_STEPS, RUGGED, SOAKED, SOFT, STEEP, WET } from '../afar.ts';

const number = (value: number): string => (Number.isInteger(value) ? `${value}.0` : `${value}`);

/** Needs `GROUND` and `uRubble`. */
export const LAND_AFAR = /* glsl */ `
uniform float uAfar; // 0 for an eye that is close enough for the details of the ground, 1 for one in orbit
uniform vec4 uTones; // share of the land under dust, how wet the lowest land is, mean slope of the mesh,
  // and how deep air and water have cut it, from 0 to 1

struct Afar {
  vec3 color;
  vec3 n;
  float snow;
};

/**
 * The color of the ground without frost: how low it lies, the cosine of its slope for whatever slides
 * off it, how steep the land around it is, and whether it is a wall of rock. See toneAt in the module of the same name.
 */
vec3 toneAfar(float low, float slides, float steep, float wall, float thawed, vec3 plain) {
  float dark = ${number(FULL)} * smoothstep(uTones.x - ${number(SOFT)}, uTones.x + ${number(SOFT)}, low);
  float soaked = uTones.y * thawed * smoothstep(uTones.x + (${number(WET.from)}), uTones.x + ${number(WET.to)}, low);
  // The banks of a small stream in a plain are soil. There is rock only where the land itself is steep.
  float rugged = smoothstep(${number(RUGGED.from)}, ${number(RUGGED.to)}, steep / uTones.z);
  float crest = uTones.w * (1.0 - smoothstep(${number(CREST.to)}, ${number(CREST.from)}, low));
  float slope = 1.0 - smoothstep(${number(STEEP.to)}, ${number(STEEP.from)}, slides);
  float bare = ${number(BARE)} * max(rugged * max(slope, crest), wall);
  vec3 color = pow(plain, vec3(1.0 - dark)) * pow(uPatch, vec3(dark)) * mix(vec3(1.0), vec3(${SOAKED.map(number).join(', ')}), soaked);
  return mix(color, uRubble, bare);
}

/**
 * The vector ground is what the mesh knows: rock, dune, patch, openness. The number low tells how low the
 * place lies, and pixel how many meters wide a pixel is. The normal n is that of the mesh.
 */
Afar landAfar(vec3 planet, vec3 up, vec3 n, vec4 ground, float low, float pixel, float afar) {
  low = min(low * ${number(255 / LIE_STEPS)}, 1.0);
  vec4 wide = texture(uNoise, cutThrough(planet / 9000.0));
  // Valleys and crests of 450, 225, and 112 meters. The card itself fades each of them into its mean
  // before a pixel is as wide.
  vec3 at = planet / 2700.0;
  vec4 small = texture(uNoise, cutThrough(at));
  float level = max(dot(n, up), 0.2);
  float steep = length(n - up * level) / level;
  vec2 climate = climateAt(planet);
  // Plains stay plain, mountains are cut deep, and snow fills what is small.
  float rough = uTones.w * clamp(steep / uTones.z, 0.3, 1.4) * (1.0 - 0.45 * climate.r);
  // On the way down, this relief makes way for the real one first.
  float cut = rough * smoothstep(0.3, 1.0, afar);
  if (uTones.w > 0.0 && afar > 0.3) {
    vec3 aside = normalize(cross(up, vec3(0.31, 0.2, 0.93)) + 1e-6);
    vec3 ahead = cross(up, aside);
    float reach = max(30.0, pixel);
    vec2 rises = vec2(texture(uNoise, cutThrough(at + turned(aside) * reach / 2700.0)).b,
      texture(uNoise, cutThrough(at + turned(ahead) * reach / 2700.0)).b) - small.b;
    n = n / level - (aside * rises.x + ahead * rises.y) * (34.0 * cut / reach);
  }
  n = normalize(n);
  // Loose ground still holds on a short slope where it would slide off a long one.
  float slides = mix(level, dot(n, up), 0.5);

  float x = low + (wide.r - 0.5) * 0.16 + (wide.a - 0.5) * 0.08 + (small.r - 0.5) * 0.16 + (0.5 - small.b) * 0.18 * rough;
  vec3 color = toneAfar(x, slides, steep, ground.r, 1.0 - climate.g, uPlain * (1.0 - uDuneShade * ground.g));
  // No two regions have quite the same dust and rock.
  color *= 0.8 + 0.2 * wide.g + 0.2 * small.g;
  color = mix(color, uSeam.rgb, ground.g * uSeam.a * 0.62);
  float snow = climate.r * smoothstep(0.52, 0.8, dot(n, up) + (wide.b - 0.5) * 0.2) * mix(1.0, 0.9, ground.b);
  return Afar(mix(color, uFrostColor, snow), n, snow);
}

/**
 * How much of the land this far away from the eye is drawn as from orbit. On the way down, the ground
 * right below shows its details first, and the horizon does so last. So only few places are drawn
 * both ways at once, which costs the most.
 */
float afarAt(float away) {
  float above = length(cameraPosition - uCenter) - uRadius;
  return smoothstep(0.0, 1.0, 3.0 * uAfar - 2.0 * clamp(above / away, 0.0, 1.0));
}

/** Turns what answers the light on the ground into what does so for an eye that is as far as afar says. */
void seenAfar(inout Skin skin, Afar land, float afar) {
  float powder = (1.0 - uFeel.z) * (1.0 - land.snow) * mix(0.45, 1.0, 1.0 - smoothstep(6e-5, 2e-4, uWindFeel.z)) * (1.0 - 0.6 * uFeel.y);
  skin.snow = mix(skin.snow, land.snow, afar);
  skin.film *= 1.0 - afar;
  skin.crust = mix(skin.crust, land.snow * uSnowFeel.x, afar);
  skin.lamp = mix(skin.lamp, 1.0, afar);
  skin.day = mix(skin.day, smoothstep(-0.02, 0.14, dot(land.n, uStarDirection)), afar);
  skin.powder = mix(skin.powder, powder, afar);
  // Grains and flour send more light back toward the star. As a whole, the land must not send back more
  // than its color says, so what they add on average over all directions is taken away again.
  skin.lit = mix(skin.lit, 1.0 / mix(mix(1.217, 1.026, skin.powder), 1.0, land.snow), afar);
}
`;
