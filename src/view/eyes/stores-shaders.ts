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
 * harmless. Only crates have a color.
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
  outColor = vec4(0.0, 0.0, 0.0, shows);
}
`
    }`,
  );
}

/** What a place for a crate shows: a crate, a trace, or nothing, because none has ever been there. */
export const CRATE_IS = { there: 1, gone: 0, unknown: -1 } as const;

export const CRATE_VERTEX = /* glsl */ `
precision highp float;
uniform mat4 modelViewMatrix;
uniform mat4 projectionMatrix;
in vec3 position; // from -0.5 to 0.5
in vec3 normal;
in mat4 instanceMatrix;
in vec4 crate; // which store, meters below the surface, tone, and what is there, see CRATE_IS
uniform float uShows;
out vec3 vBox;
out vec3 vSize;
out vec3 vFace;
out vec3 vNormal;
flat out vec4 vCrate;
void main() {
  vBox = position;
  vSize = vec3(length(instanceMatrix[0].xyz), length(instanceMatrix[1].xyz), length(instanceMatrix[2].xyz));
  vFace = normal;
  vNormal = mat3(instanceMatrix) * (normal / vSize);
  vCrate = crate;
  gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(position, 1.0);
  // Whatever shows something else falls together into a point outside of the picture.
  if (abs(crate.w - uShows) > 0.5) gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
}
`;

const CRATE_HEAD = /* glsl */ `
precision highp float;
uniform highp sampler3D uNoise;
in vec3 vBox;
in vec3 vSize;
in vec3 vFace;
in vec3 vNormal;
flat in vec4 vCrate;
layout(location = 0) out vec4 outColor;
const vec3 STRAW = vec3(0.80, 0.68, 0.45);
const vec3 COPPER = vec3(0.60, 0.35, 0.235);
const vec3 WATER = vec3(0.60, 0.77, 0.90);
vec3 paint() { return vCrate.x < 0.5 ? STRAW : vCrate.x < 1.5 ? COPPER : WATER; }
/** Light comes from above, and little of it gets far down. */
float reaching(float depth) { return exp(-max(depth - 1.0, 0.0) / 6.5); }
/** Meters across and along the face that is seen. */
vec2 onFace() {
  vec3 at = vBox * vSize;
  vec3 f = abs(vFace);
  return f.y > 0.5 ? at.xz : f.x > 0.5 ? at.zy : at.xy;
}
vec2 halfFace() {
  vec3 f = abs(vFace);
  return 0.5 * (f.y > 0.5 ? vSize.xz : f.x > 0.5 ? vSize.zy : vSize.xy);
}
/** A dark line of some width that fades where it is thinner than a pixel. */
float line(float off, float wide, float pixel) {
  return (1.0 - smoothstep(wide - pixel, wide + pixel, off)) * min(1.0, wide / pixel);
}
`;

/** A crate of boards, a case with straps, or a tank in its cage. */
export const CRATE_FRAGMENT = /* glsl */ `${CRATE_HEAD}
void main() {
  vec2 at = onFace();
  vec2 rim = halfFace() - abs(at);
  float edge = min(rim.x, rim.y);
  float pixel = max(length(vec2(length(dFdx(at)), length(dFdy(at)))) * 0.6, 1e-4);
  bool lid = vFace.y > 0.5;
  float grain = texture(uNoise, vec3(at * vec2(0.35, 1.7), vCrate.z * 7.0)).r;
  vec3 color = paint() * (0.74 + 0.36 * vCrate.z) * (0.88 + 0.24 * grain);
  float dark = 0.0;
  if (vCrate.x < 0.5) {
    // Boards with gaps, and a batten along the rim.
    float board = abs(fract(at.x / 0.25 + 0.5) - 0.5) * 0.25;
    dark = 0.55 * line(board, 0.012, pixel) * step(0.09, edge) + 0.45 * line(abs(edge - 0.09), 0.01, pixel);
  } else if (vCrate.x < 1.5) {
    // Two straps hold a lid down.
    dark = 0.6 * line(abs(abs(at.x) - 0.4), 0.035, pixel) + 0.4 * line(abs(edge - 0.05), 0.012, pixel);
  } else {
    // A tank shows its cage, and on top the cap.
    vec2 cage = abs(fract(at / 0.28) - 0.5) * 0.28;
    dark = lid ? 0.5 * line(abs(length(at) - 0.13), 0.02, pixel) + 0.3 * line(abs(edge - 0.07), 0.02, pixel)
      : 0.4 * line(min(cage.x, cage.y), 0.012, pixel);
  }
  color *= 1.0 - dark;
  // Where two of them nearly touch, it is dark.
  float open = smoothstep(-0.04, 0.16, edge + 0.05);
  float up = vBox.y + 0.5;
  float side = 0.46 + 0.12 * dot(normalize(vNormal), normalize(vec3(0.5, 0.0, 0.85)));
  float light = lid ? mix(0.78, 1.1, open) : side * mix(0.35, 1.0, up * up) * mix(0.7, 1.0, open);
  color *= light * reaching(vCrate.y + (1.0 - up) * vSize.y);
  outColor = vec4(color, ${CRATE});
}
`;

/** The place where a crate once stood: only its outline, as a trace in the ice. */
export const TRACE_FRAGMENT = /* glsl */ `${CRATE_HEAD}
void main() {
  vec2 at = onFace();
  vec2 rim = halfFace() - abs(at);
  float edge = min(rim.x, rim.y);
  float pixel = max(length(vec2(length(dFdx(at)), length(dFdy(at)))) * 0.6, 1e-4);
  float drawn = line(edge, 0.045, pixel);
  float face = vFace.y > 0.5 ? 1.0 : vFace.y < -0.5 ? 0.0 : 0.3;
  vec3 color = mix(paint(), vec3(0.45, 0.6, 0.75), 0.35);
  outColor = vec4(color * face * (0.95 * drawn + 0.15) * reaching(vCrate.y), 0.0);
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
uniform float uCloudWorld;
uniform float uShare; // how far this eye has opened, from 0 to 1
in vec2 vUv;
layout(location = 0) out vec4 outColor;

const vec3 DEEP = vec3(0.012, 0.022, 0.044);
const vec3 NIGHT = vec3(0.078, 0.128, 0.205);
const vec3 PALE = vec3(0.30, 0.39, 0.51);
const vec3 CLEAR = vec3(0.007, 0.014, 0.026);
const vec3 ICE = vec3(0.50, 0.70, 0.86);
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
    float seam = pow(1.0 - abs(2.0 * near.r - 1.0), 14.0) * smoothstep(0.35, 0.6, wide.g);
    float hollow = texture(uPlot, at.xz / uPlotHalf * 0.5 + 0.5).g;
    // Nobody digs a clean ball.
    float isLeft = smoothstep(-2.0, 2.5, into - hollow * (0.75 + 0.6 * lumps));
    float body = mix(1.0, 0.5 + 0.75 * smoothstep(0.32, 0.68, lumps) + 1.1 * seam, uGives.w);
    float shown = 1.0 - smoothstep(-6.0, 0.0, into - 40.0 * smoothstep(0.62, 1.0, uShare));
    sum += body * isLeft * shown * exp(-into / uGives.z);
  }
  return sum * deep / uGives.z;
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
  float isGround = depth < 1.0 && ray.y < 0.0 ? 1.0 - uCloudWorld : 0.0;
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
  float air = mix(0.2, 1.0, sqrt(clamp(kept, 0.0, 1.0)));
  float shows = smoothstep(0.3, 0.7, uShare);
  vec3 crates = drawn.rgb * shows * air * mix(clear, 1.0, uCloudWorld);
  float hides = smoothstep(0.0, 0.19, drawn.a) * smoothstep(0.0, 0.008, max(drawn.r, drawn.b)) * shows * mix(clear, 1.0, uCloudWorld);

  // The surface stays as a thin film with its stones and tracks.
  vec3 ground = mix(ink, CLEAR + ink * 0.24, clear);
  if (clear > 0.01 && uGives.x > 0.0) ground += ICE * uGives.x * iceBelow(at, ray) * clear * air * (1.0 - hides);
  ground = ground * (1.0 - hides) + crates;
  // By night, the light that falls from the windows still lies on the ice and on the homes.
  float gold = clamp(1.7 * (seen.r - 1.3 * seen.b) / max(seen.r, 0.02), 0.0, 1.0);
  vec3 warm = seen * gold * night * smoothstep(0.04, 0.2, seen.r - 1.1 * around());
  ground += warm * 0.75 * (1.0 - hides) * clear;
  vec3 color = mix(ground, ink * 1.2 + warm * mix(0.1, 0.8, isHome), isThing);
  color = mix(color, seen * mix(0.85, 1.0, night), keeps);
  color = mix(texture(uBefore, vUv).rgb, color, max(smoothstep(0.0, 0.45, uShare), 0.0));
  outColor = vec4(color, dot(color, vec3(0.299, 0.587, 0.114)));
}
`;
