/**
 * What the eye for the stores draws: dark houses with lit windows, the crates in the clear ground,
 * and the ice below them.
 */

import { FINISH } from '../objects/model.ts';
import { OBJECT_FRAGMENT } from '../shaders/object.ts';
import { RAY } from '../shaders/passes.ts';
import { pruned } from './prune.ts';

const MAIN = 'void main() {';

/**
 * Alpha says what a pixel shows: 0 for the ground, 0.2 for a crate in it, 0.5 for a thing that people
 * built, 0.6 for the walls of a home, and 1 for a window, which keeps its ordinary picture. A mean of two of them at an edge is
 * harmless. The color of a crate is its own, and the green of a thing is the light on its form.
 */
const CRATE = '0.2';
const THING = '0.5';
const HOME = '0.6';

/** Things without color. Where they are broken, torn, or carried away, they are so here as well. */
export function quietFragment(): string {
  const at = OBJECT_FRAGMENT.lastIndexOf(MAIN);
  return pruned(
    `${OBJECT_FRAGMENT.slice(0, at)}${
      /* glsl */ `
uniform float uHome; // 1 for what has windows that stay as they are
uniform float uDeck; // meters up to which the eye looks through its floors as through the ground, or 0
uniform sampler2D uSeenDepth;
uniform vec2 uSeenClip;
/** Whatever the ordinary picture hides behind the ground stays hidden, or footings would show. */
bool isBuried() {
  float z = texelFetch(uSeenDepth, ivec2(gl_FragCoord.xy), 0).r * 2.0 - 1.0;
  float near = uSeenClip.x, far = uSeenClip.y;
  float seen = 2.0 * near * far / (far + near - z * (far - near));
  float own = gl_FragCoord.z * 2.0 - 1.0;
  float away = 2.0 * near * far / (far + near - own * (far - near));
  return away > seen * 1.003 + 0.3;
}
void main() {
  vec3 coat = coatOf(vState.y);
  aging = vec4(wearOf(vState.y), coat.xy);
#ifdef TORN
  if (isCarriedOff()) discard;
#endif
#if defined(BAR) && BAR == NEAR
  if (vBar.w < 1.0) discard;
#endif
  int finish = int(vKind.x + 0.5);
  float shows = uHome > 0.5 ? ${HOME} : ${THING};
#ifdef HOSTED
  shows = 1.0;
#elif defined(FILM)
  // The room behind a pane keeps its picture, and the pane is in that picture already.
  if (uHome > 0.5) discard;
#else
  // The edge of a deck stays, or nobody would know what the houses stand on.
  if (vLocal.y < uDeck && abs(vNormal.y) > 0.5) discard;
  if (uHome > 0.5 && (finish == ${FINISH.room} || finish == ${FINISH.lamp} || finish == ${FINISH.membrane})) shows = 1.0;
#endif
  if (isBuried()) discard;
  // Its form in the light of the night sky, and an edge that stands out from the dark.
  vec3 n = normalize(vNormal) * (gl_FrontFacing ? 1.0 : -1.0);
  float across = 1.0 - abs(dot(n, normalize(cameraPosition - vPosition)));
  float moon = 0.5 + 0.5 * dot(n, normalize(vec3(0.6, 0.55, -0.6)));
  float form = 0.27 * moon * moon + 0.1 * uHome * max(n.y, 0.0) + 0.45 * across * across * across * (1.0 - abs(n.y));
  outColor = vec4(0.0, form, 0.0, shows);
}
`
    }`,
  );
}

/** What a place for a crate shows: a crate, a trace, or nothing, because none has ever been there. */
export const CRATE_IS = { there: 1, gone: 0, unknown: -1 } as const;
/** Ropes come after the stores in the number that says what a thing is. */
export const ROPE = 3;

export const CRATE_VERTEX = /* glsl */ `
precision highp float;
uniform mat4 modelViewMatrix;
uniform mat4 projectionMatrix;
in vec3 position; // in meters
in vec3 normal;
in float part; // see PART
in mat4 instanceMatrix;
in vec4 crate; // which store, meters below the surface, tone, and what is there, see CRATE_IS
uniform float uShows;
out vec3 vAt;
out vec3 vNormal;
out vec3 vWorld;
flat out float vPart;
flat out vec4 vCrate;
void main() {
  vAt = position;
  vNormal = mat3(instanceMatrix) * normal;
  vPart = part;
  vCrate = crate;
  vec4 world = instanceMatrix * vec4(position, 1.0);
  vWorld = world.xyz;
  gl_Position = projectionMatrix * modelViewMatrix * world;
  // Whatever shows something else falls together into a point outside of the picture.
  if (abs(crate.w - uShows) > 0.5) gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
}
`;

const CRATE_HEAD = /* glsl */ `
precision highp float;
uniform highp sampler3D uNoise;
uniform vec3 cameraPosition;
in vec3 vAt;
in vec3 vNormal;
in vec3 vWorld;
flat in float vPart;
flat in vec4 vCrate;
layout(location = 0) out vec4 outColor;
const vec3 STRAW = vec3(0.74, 0.64, 0.45);
const vec3 COPPER = vec3(0.58, 0.345, 0.255);
const vec3 WATER = vec3(0.48, 0.75, 1.0);
const vec3 HEMP = vec3(0.30, 0.36, 0.44);
vec3 paint() {
  return vCrate.x < 0.5 ? STRAW : vCrate.x < 1.5 ? COPPER : vCrate.x < 2.5 ? WATER : HEMP;
}
/** Light comes from above, and little of it gets far down. */
float reaching(float depth) { return exp(-max(depth - 1.0, 0.0) / 6.5); }
/** A line of some width that fades where it is thinner than a pixel. */
float line(float off, float wide, float pixel) {
  return (1.0 - smoothstep(wide - pixel, wide + pixel, off)) * min(1.0, wide / pixel);
}
`;

/** Sacks on a pallet, a case with a wheel and bars on it, or a tank. */
export const CRATE_FRAGMENT = /* glsl */ `${CRATE_HEAD}
void main() {
  vec3 n = normalize(vNormal);
  vec3 toEye = normalize(cameraPosition - vWorld);
  float grain = texture(uNoise, vAt * vec3(1.9, 1.3, 1.9) + vCrate.z * 7.0).r;
  float pixel = max(length(fwidth(vAt)) * 0.7, 1e-4);
  bool isLoad = abs(vPart - 1.0) < 0.5;
  vec3 color = paint() * (0.8 + 0.3 * vCrate.z) * (0.86 + 0.28 * grain);
  float shine = 0.0;
  if (vCrate.x < 0.5) {
    color *= isLoad ? 1.0 : 0.35;
  } else if (vCrate.x < 1.5) {
    // The wheel and the bars are bare metal, and the case below them is dull.
    color *= isLoad ? 1.3 : 0.55 * (1.0 - 0.45 * line(abs(abs(vAt.x) - 0.5), 0.05, pixel));
    shine = isLoad ? 0.35 : 0.0;
  } else if (vCrate.x < 2.5) {
    color *= isLoad ? 1.0 - 0.35 * line(abs(abs(vAt.y + 0.02) - 0.18), 0.03, pixel) : 0.4;
    shine = isLoad ? 0.5 : 0.0;
  }
  // The night sky lights what faces up, and a little comes from the side.
  float sky = 0.5 + 0.5 * n.y;
  float light = 0.2 + 0.72 * sky * sky + 0.16 * max(dot(n, normalize(vec3(0.55, 0.2, 0.8))), 0.0);
  // It is dark between things that stand close together.
  light *= mix(0.45, 1.0, smoothstep(-0.6, 0.25, vAt.y));
  float gloss = pow(max(dot(n, normalize(toEye + vec3(0.3, 0.9, 0.35))), 0.0), 28.0);
  if (vCrate.x > 2.5) light = 1.0;
  color = (color * light + shine * gloss * vec3(0.55, 0.65, 0.75)) * reaching(vCrate.y + 0.55 - vAt.y);
  outColor = vec4(color, ${CRATE});
}
`;

/** The place where a crate once stood: its outline in its own color, as a mark on the floor. */
export const TRACE_FRAGMENT = /* glsl */ `${CRATE_HEAD}
uniform vec3 uHalf[3]; // half the size of each kind
void main() {
  // The ropes of an empty net stay as they are.
  if (vCrate.x > 2.5) {
    outColor = vec4(paint(), ${CRATE});
    return;
  }
  if (vNormal.y < -0.5) discard;
  vec3 size = uHalf[int(vCrate.x + 0.5)];
  vec2 rim = size.xz - abs(vAt.xz);
  bool isRound = vCrate.x > 1.5;
  float edge = isRound ? size.x - length(vAt.xz) : min(rim.x, rim.y);
  if (edge < 0.0 && vNormal.y > 0.5) discard;
  float pixel = max(length(fwidth(vAt.xz)) * 0.7, 1e-4);
  // An outline that is thinner than a pixel becomes a dull floor of the same color.
  float drawn = line(abs(edge - 0.07), 0.07, pixel);
  float cover = clamp(0.95 * drawn + 0.16 + 0.22 * smoothstep(0.1, 0.5, pixel), 0.0, 1.0);
  // So dark, straw would look like copper, and water like the ice around it.
  vec3 worn = vCrate.x < 0.5 ? vec3(0.56, 0.60, 0.72) : vCrate.x < 1.5 ? vec3(0.66, 0.55, 0.50) : vec3(0.7);
  vec3 color = paint() * worn * (0.85 + 0.3 * vCrate.z) * reaching(vCrate.y);
  // Only the floors of nets are thick enough to be seen from the side.
  if (vNormal.y < 0.5) cover = 1.0;
  outColor = vec4(color * cover, ${CRATE} * cover);
}
`;

/** Joins the quiet picture, the windows, the crates, and the ice below them. */
export const STORES_FRAGMENT = /* glsl */ `
precision highp float;
precision highp sampler3D;
${RAY}
uniform sampler2D uImage; // the finished picture
uniform sampler2D uBefore; // what was seen before this eye opened
uniform sampler2D uDrawn; // crates, and what is a thing or a window
uniform sampler2D uDepth;
uniform sampler2D uAirKept;
uniform sampler2D uPlot; // how clear the ground is, and how deep it is dug out below a water plant
uniform sampler3D uNoise;
uniform float uPlotHalf;
uniform vec3 uMiddle; // of the town, and how far it reaches
uniform vec4 uGives; // light of the ice, its first meter, how fast it gets dark, how uneven it is
uniform vec3 uForward;
uniform vec3 uStarDirection;
uniform float uShadowOn; // 0 on a world without a star
uniform vec4 uAirShape; // see \`AIR\`
uniform float uShare; // how far this eye has opened, from 0 to 1
in vec2 vUv;
layout(location = 0) out vec4 outColor;

const vec3 DEEP = vec3(0.016, 0.029, 0.056);
const vec3 NIGHT = vec3(0.120, 0.186, 0.280);
const vec3 PALE = vec3(0.36, 0.46, 0.59);
const vec3 CLEAR = vec3(0.010, 0.021, 0.038);
const vec3 ICE = vec3(0.47, 0.70, 0.86);
const vec3 MOON = vec3(0.30, 0.41, 0.56);
const int STEPS = 9;

/** The light that ice in the ground sends back along a look that goes down from a place. */
float iceBelow(vec3 from, vec3 look) {
  // Ice bends a flat look down, so even from the heap one sees what lies below a place.
  vec3 down = refract(look, vec3(0.0, 1.0, 0.0), 1.0 / 1.31);
  float sum = 0.0;
  float deep = 34.0 / float(STEPS);
  for (int i = 0; i < STEPS; i++) {
    float into = (float(i) + 0.5) * deep;
    vec3 at = from + down * ((uGives.y + into) / max(-down.y, 0.3));
    // Turned against each other and of no common length, so that no pattern comes back.
    vec3 other = vec3(0.8 * at.x + 0.6 * at.z, at.y, 0.8 * at.z - 0.6 * at.x);
    vec4 wide = texture(uNoise, at / vec3(231.0, 90.0, 231.0));
    vec4 near = texture(uNoise, other / vec3(74.0, 38.0, 74.0));
    float lumps = 0.45 * wide.r + 0.35 * near.g + 0.2 * texture(uNoise, at / 27.0).b;
    // Where old ice has torn and frozen again, it is white.
    float seam = pow(max(1.0 - abs(2.0 * near.r - 1.0), 0.0), 14.0) * smoothstep(0.35, 0.6, wide.g);
    float hollow = texture(uPlot, at.xz / uPlotHalf * 0.5 + 0.5).g;
    // Nobody digs a clean ball.
    float isLeft = smoothstep(-2.0, 2.5, into - hollow * (0.75 + 0.6 * lumps));
    float body = mix(1.0, 0.5 + 0.75 * smoothstep(0.32, 0.68, lumps) + 1.1 * seam, uGives.w);
    float shown = 1.0 - smoothstep(-6.0, 0.0, into - 40.0 * smoothstep(0.62, 1.0, uShare));
    sum += body * isLeft * shown * exp(-into / uGives.z);
  }
  return sum * deep / uGives.z;
}

vec2 scattered(vec2 cell) {
  vec3 p = fract(vec3(cell.xyx) * vec3(0.1031, 0.1030, 0.0973));
  p += dot(p, p.yzx + 33.33);
  return fract((p.xx + p.yz) * p.zy);
}
/** Where ice has cracked at a place, in fields about a meter across. Some borders never broke. */
float cracked(vec2 at, float wide) {
  vec2 cell = floor(at), near = vec2(0.0), next = vec2(0.0), own = cell, other = cell;
  float first = 9.0, second = 9.0;
  for (int v = -1; v <= 1; v++)
    for (int u = -1; u <= 1; u++) {
      vec2 one = cell + vec2(u, v);
      vec2 to = one + 0.15 + 0.7 * scattered(one) - at;
      float far = dot(to, to);
      if (far < first) { second = first; next = near; other = own; first = far; near = to; own = one; }
      else if (far < second) { second = far; next = to; other = one; }
    }
  float off = 0.5 * (second - first) / max(distance(near, next), 0.05);
  // Both cells of a border give it the same luck.
  float luck = fract(scattered(own).x + scattered(other).x);
  return (1.0 - smoothstep(0.0, wide, off)) * smoothstep(0.35, 0.95, luck);
}
/**
 * Clear lake ice shows itself by its cracks: white on the surface, and below it as pale walls that
 * go down and fade. The last number is the size of one in meters.
 */
float cracksBelow(vec3 from, vec3 look, float pixel) {
  vec3 down = refract(look, vec3(0.0, 1.0, 0.0), 1.0 / 1.31);
  vec2 bend = 9.0 * (texture(uNoise, vec3(from.xz / 97.0, 0.4)).rg - 0.5);
  float thin = 0.22 / max(0.22, pixel);
  float sum = 0.75 * thin * cracked((from.xz + bend) / 47.0, max(0.22, pixel) / 47.0);
  sum += 0.3 * thin * thin * cracked((from.zx - bend) / 13.0, max(0.12, pixel) / 13.0);
  for (int i = 1; i <= 4; i++) {
    float deep = 1.5 * float(i);
    vec2 at = from.xz + down.xz * deep / max(-down.y, 0.3);
    sum += 0.13 * exp(-deep / 4.0) * cracked((at + bend) / 47.0, (1.1 + pixel) / 47.0);
  }
  return sum;
}

/** Light of the crates that the ice around them scatters. Green also holds the form of things. */
vec3 scatteredLight() {
  vec2 size = vec2(textureSize(uDrawn, 0));
  float level = max(log2(size.y / 42.0), 0.0);
  vec2 texel = exp2(level) / size;
  vec3 sum = vec3(0.0);
  for (int i = 0; i < 4; i++) {
    vec2 off = vec2(i % 2 == 0 ? -0.6 : 0.6, i < 2 ? -0.6 : 0.6);
    sum += textureLod(uDrawn, vUv + off * texel, level).rgb;
  }
  sum *= 0.25;
  return vec3(sum.r, min(sum.g, 0.52 * (sum.r + sum.b)), sum.b);
}

/** Red light around a pixel. On a world with an orange sky, only what stands out from it is a lamp. */
float around() {
  vec2 size = vec2(textureSize(uImage, 0));
  vec2 away = 0.085 * vec2(size.y / size.x, 1.0);
  float sum = 0.0;
  for (int i = 0; i < 8; i++) {
    float turn = 0.7854 * float(i) + 0.3;
    sum += textureLod(uImage, vUv + away * (i % 2 == 0 ? 1.0 : 0.7) * vec2(cos(turn), sin(turn)), 0.0).r;
  }
  return sum / 8.0;
}

/** Lamplight as pale as cream, so that only the stores have a strong color. */
vec3 calmed(vec3 seen) {
  float light = dot(seen, vec3(0.299, 0.587, 0.114));
  return min(mix(seen, light * vec3(1.12, 1.0, 0.76), 0.8), vec3(0.8, 0.74, 0.6));
}

void main() {
  vec3 seen = texture(uImage, vUv).rgb;
  vec4 drawn = texture(uDrawn, vUv);
  float isThing = smoothstep(0.22, 0.48, drawn.a);
  float keeps = smoothstep(0.66, 0.98, drawn.a);
  float isHome = smoothstep(0.51, 0.59, drawn.a);
  float light = dot(seen, vec3(0.299, 0.587, 0.114));
  float night = uShadowOn > 0.5 ? 1.0 - smoothstep(-0.1, 0.12, uStarDirection.y) : 1.0;
  // Lamps are bright because there is little blue in them. Without them, everything is quiet.
  float calm = mix(light, min(light, seen.b * 1.15), night);
  float low = calm / (mix(0.95, 0.45, night) + calm);
  vec3 ink = low < 0.4 ? mix(DEEP, NIGHT, low / 0.4) : mix(NIGHT, PALE, (low - 0.4) / 0.6);

  vec3 ray = rayAt(vUv);
  float depth = texture(uDepth, vUv).r;
  vec3 at = uEye + ray * (axisDistance(depth) / max(dot(ray, uForward), 1e-3));
  float isGround = depth < 1.0 && ray.y < 0.0 ? 1.0 - uAirShape.w : 0.0;
  vec2 spot = at.xz / uPlotHalf * 0.5 + 0.5;
  float clear = 0.0;
  if (isGround > 0.0 && all(greaterThan(spot, vec2(0.0))) && all(lessThan(spot, vec2(1.0)))) {
    float ragged = texture(uNoise, vec3(at.xz / 170.0, 0.3)).r - 0.5 + 0.4 * (texture(uNoise, vec3(at.xz / 31.0, 0.7)).g - 0.5);
    clear = smoothstep(0.12, 0.62, texture(uPlot, spot).r + 0.7 * ragged * (1.0 - texture(uPlot, spot).r));
    // It begins in the middle of the town.
    float open = smoothstep(0.12, 0.72, uShare) * 1.35;
    clear *= smoothstep(open, open - 0.3, distance(at.xz, uMiddle.xy) / uMiddle.z);
  }
  // Thick air lies before what is far away.
  float kept = dot(texture(uAirKept, vUv).rgb, vec3(0.333));
  float air = mix(mix(0.25, 0.7, uAirShape.w), 1.0, sqrt(clamp(kept, 0.0, 1.0)));
  float shows = smoothstep(0.3, 0.7, uShare);
  // Green alone is the form of a thing beside it.
  vec3 load = vec3(drawn.r, min(drawn.g, 0.85 * max(drawn.r, drawn.b)), drawn.b);
  vec3 crates = load * shows * air * mix(clear, 1.0, uAirShape.w);
  float hides = smoothstep(0.0, 0.19, drawn.a) * smoothstep(0.0, 0.008, max(drawn.r, drawn.b)) * shows * mix(clear, 1.0, uAirShape.w);

  // The surface stays as a thin film with its stones and tracks, and the night sky lies on it.
  float flatness = pow(clamp(1.0 + ray.y, 0.0, 1.0), 5.0);
  // Where there is hardly any ice, the ground is dark, but not a hole.
  float bare = 1.0 - smoothstep(0.0, 0.14, uGives.x);
  vec3 glass = CLEAR * (1.0 + 1.4 * bare) + ink * (0.2 + 0.24 * bare) + MOON * 0.14 * flatness;
  vec3 ground = mix(ink, glass, clear);
  if (clear > 0.01) {
    ground += scatteredLight() * 0.55 * shows * clear * (1.0 - hides);
    if (uGives.x > 0.0) ground += ICE * uGives.x * iceBelow(at, ray) * clear * air * (1.0 - hides);
  }
  ground = ground * (1.0 - hides) + crates;
  if (clear > 0.01 && uGives.w > 0.5) {
    float pixel = distance(at, uEye) * length(fwidth(ray)) * 0.5;
    ground += MOON * 0.7 * cracksBelow(at, ray, pixel) * clear * air * (1.0 - 0.6 * hides);
  }
  // By night, the light that falls from the windows still lies on the ice and on the homes.
  float gold = clamp(1.7 * (seen.r - 1.3 * seen.b) / max(seen.r, 0.02), 0.0, 1.0);
  vec3 warm = calmed(seen) * gold * night * smoothstep(0.04, 0.2, seen.r - 1.1 * around());
  ground += warm * 0.6 * (1.0 - hides) * clear;
  vec3 form = MOON * drawn.g * mix(1.0, 0.8, uAirShape.w);
  vec3 color = mix(ground, ink * 0.8 + form + warm * mix(0.1, 0.7, isHome), isThing);
  color = mix(color, calmed(seen) * mix(0.85, 1.0, night), keeps);
  color = mix(texture(uBefore, vUv).rgb, color, max(smoothstep(0.0, 0.45, uShare), 0.0));
  outColor = vec4(color, dot(color, vec3(0.299, 0.587, 0.114)));
}
`;
