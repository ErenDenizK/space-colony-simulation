/** What the eye for the ground draws: shares of what lies there, their light, and the picture. */

import { RAY } from '../shaders/passes.ts';
import { TERRAIN_FRAGMENT } from '../shaders/terrain.ts';
import { pruned } from './prune.ts';

const MAIN = 'void main() {';

type Rgb = readonly [number, number, number];

/** What each kind of ground sends back of white light, in linear light. */
export const PALETTE = {
  /** Ice in the ground, and what lies below all dust on worlds like Titan. */
  ICE: [0.31, 0.52, 0.6],
  /** Snow, and ice on a sea. */
  RIME: [0.6, 0.76, 0.82],
  AIR_ICE: [0.86, 0.745, 0.565],
  /** Bare rock. */
  WINE: [0.138, 0.032, 0.048],
  LOOSE_ON_ROCK: [0.225, 0.183, 0.147],
  LOOSE: [0.178, 0.178, 0.18],
  /** The top of a cloud deck without water. */
  DECK: [0.24, 0.245, 0.26],
} as const satisfies Record<string, Rgb>;

const COLORS = Object.entries(PALETTE)
  .map(
    ([name, color]) =>
      `const vec3 ${name} = vec3(${color.map((one) => one.toFixed(3)).join(', ')});`,
  )
  .join('\n');

/**
 * The functions that paint the ground get shares here where the ordinary picture gives them colors:
 * red is bedrock, green is loose ground, and blue is frost. So every border lies where the ordinary
 * picture has it. All that those functions multiply in, such as grain and drifts, is left over as the sum
 * of the three, and is the brightness of the photograph.
 */
const GROUND_MAIN = /* glsl */ `
uniform sampler2D uDepth; // how far away the finished picture is at each pixel
uniform sampler2D uMakeup; // along the planet's axis: ice in the ground, and share of the frost that is air
uniform vec4 uTownMakeup; // ice in the ground around the town, whether rock is in reach, whether ice lies below all dust, water in the droplets of a deck
uniform vec4 uLiquid; // color of an open sea, and 1 where it is water

${COLORS}

/** The same ragged borders as in climateAt. */
vec2 makeupAt(vec3 planet) {
  float ragged = (texture(uNoise, planet / 21000.0).r - 0.5) * 0.16 + (texture(uNoise, planet / 5200.0).g - 0.5) * 0.05;
  return texture(uMakeup, vec2((normalize(planet).y + ragged) * 0.5 + 0.5, 0.5)).rg;
}

/** How much a slope of small relief faces the light, around 0. Set by fieldsAt. */
float small = 0.0;
/**
 * Two fields around 0. The first two numbers are broad, and the last two are only a few pixels wide at every
 * distance, as the ground of real worlds is. Wind draws them out along the circles of latitude. The second
 * field is also a height, so light from the direction way shows its shapes.
 */
vec4 fieldsAt(vec3 planet, vec3 way, float foot) {
  vec3 stretched = vec3(1.0, 1.0 + 0.4 * uGrain.x, 1.0);
  vec4 sum = vec4(0.0);
  vec2 weight = vec2(0.0);
  float size = 33000.0;
  small = 0.0;
  for (int i = 0; i < 12; i++) {
    float pixels = size / foot;
    float shows = smoothstep(1.5, 6.0, pixels);
    if (shows <= 0.0) break;
    vec3 q = planet * stretched / size + float(i) * 0.31;
    vec2 cell = texture(uNoise, q).rg - 0.5;
    float isFine = 1.0 - smoothstep(24.0, 90.0, pixels);
    sum += vec4(cell * (1.0 - isFine), cell * isFine) * shows;
    weight += vec2(1.0 - isFine, isFine) * vec2(1.0 - isFine, isFine) * shows;
    float rough = smoothstep(2.0, 9.0, pixels) * (1.0 - smoothstep(90.0, 420.0, pixels));
    if (rough > 0.0) small += rough * (cell.g + 0.5 - texture(uNoise, q + way * stretched * 0.07).g) / 0.07;
    size *= 0.41;
  }
  return sum / sqrt(max(weight, vec2(1.0))).xxyy;
}

void main() {
  // Whatever stands before the ground is left to the finished picture.
  float nearest = texelFetch(uDepth, ivec2(gl_FragCoord.xy), 0).r;
  if (gl_FragCoord.z > nearest + 2.5 * fwidth(gl_FragCoord.z) + 2e-6) discard;

  vec3 fromCenter = vPosition - uCenter;
  float r = length(fromCenter);
  vec3 up = fromCenter / r;
  float altitude = r - uRadius;
  vec3 planet = onPlanet(vPosition);
  vec3 toEye = cameraPosition - vPosition;
  float away = length(toEye);
  vec3 eye = toEye / away;
  vec3 n = normalize(vNormal);
  n = normalize(mix(n, up, mix(0.2, 0.8, uCloudWorld) * smoothstep(9000.0, 34000.0, away)));
  bool block = vCover.w > 0.5;

  // By day the star lights the ground, and by night the brighter side of the sky.
  float sine = dot(up, uStarDirection);
  float dayTime = uShadowOn * smoothstep(-0.07, 0.12, sine);
  vec3 moon = normalize(uNightSide + up * 0.35);
  // The side that the light comes from, along the ground.
  vec3 flatStar = uStarDirection - up * sine;
  float slant = length(flatStar);
  vec3 aside = normalize(mix(moon - up * dot(moon, up), flatStar / max(slant, 1e-3), dayTime * smoothstep(0.1, 0.4, slant)));
  float rough = 0.0;
  vec3 source = dayTime > 0.3 ? uStarDirection : moon;
  Craters craters = cratersAt(planet, turned(eye), turned(source), turned(block ? up : n), away / uPixelsPerRadian);

  // Beside the town, a smooth map of the land hides the edges of the triangles.
  float near = uLayHalf > 0.0 && !block ? smoothstep(0.95, 0.7, max(abs(vPosition.x), abs(vPosition.z)) / uLayHalf) : 0.0;
  near *= 1.0 - craters.touched;
  if (near > 0.0) {
    const vec2 E = vec2(4.0, 0.0);
    vec2 at = vPosition.xz;
    vec2 fall = vec2(layAt(at + E.xy, vPosition.y) - layAt(at - E.xy, vPosition.y),
      layAt(at + E.yx, vPosition.y) - layAt(at - E.yx, vPosition.y)) / (2.0 * E.x);
    vec3 lies = vSea > 500.0 ? vNormal - vec3(0.0, 1.0, 0.0) : vec3(0.0);
    n = normalize(mix(n, normalize(vec3(-fall.x, 1.0, -fall.y) + lies * 1.4), near));
  }
  float open = vGround.a * standingShade(vPosition);
  float level = dot(n, up);
  vec3 color = DECK;
  float glow = 0.0;
  float dug = 1.0;
  float shine = 0.0;

  if (uCloudWorld > 0.5) {
    // The deck keeps its belts and billows. Only what its droplets hold gives it a color.
    float along = normalize(planet).y;
    float wave = (texture(uNoise, vec3(planet.x, planet.y * 2.2, planet.z) / 30000.0).r - 0.5) * 0.34
      + (texture(uNoise, vec3(planet.x, planet.y * 3.0, planet.z) / 9000.0).g - 0.5) * 0.08;
    float belt = 0.5 + 0.5 * sin((along + wave / uBelts.x * 2.4) * uBelts.x * PI * 2.0 + 0.8);
    float streak = clamp(vGround.g * 0.55 + texture(uNoise, vec3(planet.x, planet.y * 5.0, planet.z) / 26000.0).a * 0.45, 0.0, 1.0);
    float thick = smoothstep(0.1, 0.9, belt * 0.55 + streak * 0.5);
    float foot = max(length(dFdx(planet)), length(dFdy(planet)));
    vec3 slope = billows(planet, foot);
    slope -= up * dot(slope, up);
    float lively = 0.22 + 0.78 * smoothstep(0.32, 1.05, texture(uNoise, planet / 17000.0).g * 0.7 + vGround.r * 0.5);
    n = normalize(n - slope * mix(0.036, 0.012, smoothstep(8000.0, 30000.0, away)) * lively);
    color = DECK * mix(0.6, 1.25, thick);
    color = mix(color, ICE * mix(0.45, 0.95, thick), 0.75 * uTownMakeup.w * mix(0.45, 1.0, thick));
  } else {
    // Halfway down, hills are too gentle to read.
    float region = smoothstep(700.0, 2400.0, away) * (1.0 - smoothstep(9000.0, 24000.0, away));
    if (!block) n = normalize(up + (n - up * dot(n, up)) / max(dot(n, up), 0.2) * (1.0 + 1.5 * region));
    float foot = widthOf(away, eye, up);
    Settled settled = settledAt(vPosition.xz);
    float worn = settled.packed *= 1.0 - smoothstep(1.5, 6.0, foot);
    vec2 rises = settledSlope(vPosition.xz, foot);
    if (!block) n = normalize(n - vec3(rises.x, 0.0, rises.y));
    float walls = block ? 0.0 : max(smoothstep(0.9, 0.66, level), vGround.r * smoothstep(0.985, 0.86, level));
    // From far away a wall is a line around a hill, as on a map with contours. There, the broad ground
    // behind it says what it is made of.
    walls *= 1.0 - 0.85 * smoothstep(8.0, 45.0, foot);
    float bare = 1.0 - walls;
    foot = widthOf(away, eye, n);
    Land land = Land(0.0, 0.1, block ? 1.0 : 0.0, 0.5, 0.5, 0.5);
    Cover cover = Cover(9.0, 0.0, 0.0, 0.0);
    vec3 thrown = vec3(clamp(craters.rocky, 0.0, 1.0), craters.coarse, vCover.z);
    vec3 even = n;
    if (!block) cover = coverAt(vPosition, planet, up, vCover, thrown, walls, altitude, foot, n, open, land);
    vec3 share = coveredGround(vPosition, planet, altitude, dot(n, up), 0.0, bare, vGround.b, vGround.g, worn, n, open);
    if (!block) settle(settled, even, n, cover, land, share);
    float close = 1.0 - smoothstep(0.5, 1.4, foot);
#ifndef SEA
    if (!block && close > 0.0 && cover.deep > -land.unsure) {
      // Close by, the floor has prints, pebbles, and ripples.
      vec3 trodden = share;
      vec3 bent = n;
      float hollow = open;
      skinOf(vPosition, up, normalize(vNormal), clamp(share.b, 0.0, 1.0), worn, settled.firm, trodden, bent, hollow);
      float loose = close * smoothstep(-land.unsure, land.unsure, cover.deep);
      share = mix(share, trodden, loose);
      n = normalize(mix(n, bent, loose));
      open = mix(open, hollow, loose);
    }
#endif
    // From higher up, ways are only darker, because boots have pressed them.
    float darker = 1.0 - 0.5 * worn * (1.0 - close);
    share *= darker;
    share = max(coverColor(cover, land, planet, altitude, foot, share), 0.0);
    float tone = share.r + share.g + share.b;
    share /= max(tone, 1e-4);

    vec2 makeup = makeupAt(planet);
    // The town digs its ice where it stands, whatever the mean of that latitude is.
    makeup.x = mix(max(makeup.x, uTownMakeup.x), makeup.x, smoothstep(1500.0, 9000.0, length(vPosition.xz)));
    // Sand that the wind still moves covers some of the ice, but the cracks between plates are full of it.
    float seam = vGround.g * uSeam.a;
    makeup.x = mix(makeup.x * (1.0 - 0.45 * vGround.g * (1.0 - uSeam.a)), max(makeup.x, 0.8), clamp(seam * 1.4, 0.0, 1.0));

    vec4 fields = fieldsAt(planet, turned(aside), foot);
    vec2 broad = fields.xy;
    vec2 fine = fields.zw;

    // Around a town, a pixel is smaller than what is known of the land. Drawn as strongly there, chance would
    // drown out houses and ways. From orbit it would look like fur, and basins and craters carry the picture.
    float calm = mix(0.35, 1.0, smoothstep(1.0, 14.0, foot)) * mix(1.0, 0.4, smoothstep(35.0, 100.0, foot));
    // Dust slides off what is steep, and a young crater has thrown out what lay below it.
    float rays = uRays[0].w > 0.0 ? raysAt(planet) : 0.0;
    float steep = 1.0 - smoothstep(0.82, 1.0, dot(n, up));
    steep = max(steep, smoothstep(0.06, 0.5, length(craters.slope)));
    float swept = 0.6 * steep + 0.35 * rays + 0.5 * (0.95 - tone / darker);

    // Rock is never bare everywhere. Dust lies in its hollows.
    float rock = share.r * clamp(0.78 + 0.5 * swept + 0.9 * broad.x + 0.9 * calm * fine.x, 0.25, 1.0);
    vec2 molten_ = uVents > 0 ? molten(planet, away) : vec2(0.0);
    rock = mix(rock, 1.0, molten_.x);
    glow = molten_.y;
    float frost = share.b * (1.0 - molten_.x);
    float rest = max(1.0 - rock - frost, 0.0);

    // Ice in the ground shows where the dust is thin. Elsewhere the dust only takes on a breath of it.
    float bareIce = smoothstep(0.14, 0.92, 0.43 + 0.8 * swept + 0.95 * broad.y + 0.8 * calm * fine.y);
    float ice = makeup.x * mix(0.25, 0.85, bareIce);

    // Tones within a kind of ground are stretched, as in every picture of this sort.
    float light = pow(clamp(tone, 0.2, 1.7), 1.6) * max(1.0 + 0.3 * mix(0.75, 1.0, calm) * fine.x + 0.25 * broad.y + 0.25 * rays, 0.2);
    // Plains under dust are smooth, and bare ground is rough.
    rough = calm * mix(0.2, 1.0, clamp(0.45 + 1.6 * broad.y + 0.8 * swept + 0.4 * share.r - 0.3 * frost, 0.0, 1.0)) * (1.0 - 0.8 * settled.packed);
    vec3 loose = mix(LOOSE, LOOSE_ON_ROCK, uTownMakeup.y);
    // Never cooler than gray, or dry ground would seem to hold ice.
    loose *= 1.0 + clamp(broad.x, -0.12, 0.5) * vec3(0.28, 0.0, -0.28) * uTownMakeup.y;
    vec3 below = uTownMakeup.z > 0.5 ? ICE * 0.95 : WINE * mix(0.75, 1.3, land.bed) * (1.0 + 0.7 * calm * fine.y);
    vec3 rime = mix(RIME, AIR_ICE, makeup.y);
    color = (mix(loose, ICE, ice) * rest + below * rock + rime * clamp(0.93 + 0.5 * broad.x, 0.75, 1.05) * frost) * light;
    if (block) color = below * mix(0.7, 1.1, land.shade);
#ifdef SEA
    vec4 coast = coastAt(vPosition.xz, vSea);
    float sea = coast.x;
    float edge = max(fwidth(sea), 0.02);
    float wet = smoothstep(edge, -edge, sea);
    float floes = texture(uNoise, planet / 7400.0).b * 0.6 + texture(uNoise, planet / 1900.0).b * 0.4;
    float frozen = smoothstep(0.42, 0.58, climateAt(planet).g * 1.3 - 0.15 + (floes - 0.5) * 0.5);
    // Sheets of ice on a sea are cleaner than ice in the ground. Dust lies on them in streaks.
    float clean = clamp(0.6 + 1.1 * broad.x + 0.7 * fine.x, 0.0, 1.0);
    vec3 sheet = mix(mix(ICE, RIME, clean), AIR_ICE, 0.72 * climateAt(planet).r * makeup.y) * (0.86 + 0.6 * fine.y);
    // The bed of a shallow sea shines through a little.
    vec3 liquid = uLiquid.rgb * mix(1.0, 1.9, pow(smoothstep(-30.0, 0.0, sea), 2.0) * uLiquid.a) * (1.0 + 0.5 * broad.y);
    color = mix(color, mix(liquid, sheet, frozen), wet);
    dug = 1.0 - wet;
    n = normalize(mix(n, up, wet));
    shine = wet * (1.0 - frozen);
    rough *= 1.0 - shine;
#endif
    color = blackened(color, settled.dark);
  }

  if (block) craters.slope = vec3(0.0);
  // The rims of craters are what tells such a picture from a painted one. From afar they are drawn steeper.
  n = leaned(n, up, craters.slope * dug * (1.0 + 0.8 * smoothstep(3000.0, 20000.0, away)));
  filled = -up * vHole;
  float sky = open * mix(1.0, craters.open, dug) * (0.5 + 0.5 * dot(n, up));
  float facing = max(dot(n, uStarDirection), 0.0);
  float sun = dayTime > 0.0 && facing > 0.0 ? facing * (dayTime > 0.3 ? craters.lit : 1.0) * starShadow(vPosition, n) : 0.0;
  // A photograph is exposed for the light that there is, so a low star is not a weak one.
  sun /= max(0.33, pow(max(sine, 0.0), 0.8));
  // Maps are photographed under a low star, because a high one leaves no relief. So where it stands
  // high, the land is shaded a little as if its light came lower from the same side.
  float shaped = max(dot(n, normalize(aside + up * 0.5)), 0.0) / 0.447;
  sun *= mix(1.0, clamp(shaped, 0.15, 1.9), 0.75 * smoothstep(0.2, 0.7, sine));
  float raised = clamp(1.0 + 0.13 * rough * small, 0.35, 1.7);
  sun *= raised;
  vec3 byDay = mix(1.0, raised, 0.3) * vec3(0.18, 0.187, 0.2) * sky + vec3(1.0, 0.98, 0.94) * 1.0 * sun;
  float side = max(dot(n, moon), 0.0);
  vec3 byNight = vec3(0.96, 0.99, 1.04) * (0.2 * sky + 1.15 * raised * side * side * mix(craters.lit, 1.0, 0.3) * mix(0.4, 1.0, open));
  // Fields of frost would turn that night into day and drown the lamps.
  byNight *= 1.0 - 0.55 * smoothstep(0.25, 0.75, dot(color, vec3(0.333)));
  vec3 light = mix(byNight, byDay, dayTime);
  color *= light;
  if (shine > 0.0) {
    float low = pow(clamp(1.0 - dot(eye, up), 0.0, 1.0), 4.0);
    color += shine * light * vec3(0.05, 0.07, 0.085) * low;
  }
  outColor = vec4(color, 1.0) * (1.0 - glow);
}
`;

/** The shader of the ground with another end. */
export function groundFragment(): string {
  const at = TERRAIN_FRAGMENT.lastIndexOf(MAIN);
  return pruned(TERRAIN_FRAGMENT.slice(0, at) + GROUND_MAIN);
}

/** Lays the ground into the finished picture, whose own colors have faded to gray. */
export const GROUND_OVER = /* glsl */ `
precision highp float;
${RAY}
uniform sampler2D uImage; // the finished picture
uniform sampler2D uBefore; // what was seen before this eye opened
uniform sampler2D uDrawn; // color of the ground in linear light, times how much of the pixel it covers
uniform sampler2D uDepth;
uniform sampler2D uAirKept;
uniform vec3 uStarDirection;
uniform float uShadowOn;
uniform float uShare; // how far this eye has opened, from 0 to 1
in vec2 vUv;
layout(location = 0) out vec4 outColor;
const vec3 GRAY = vec3(0.299, 0.587, 0.114);

vec3 encode(vec3 c) {
  c = max(c, 0.0);
  // The brightest ice keeps its shape.
  c = c / (1.0 + 0.22 * c);
  return mix(c * 12.92, 1.055 * pow(c, vec3(1.0 / 2.4)) - 0.055, step(0.0031308, c));
}

float hash(vec2 p) {
  vec3 q = fract(vec3(p.xyx) * 0.1031);
  q += dot(q, q.yzx + 33.33);
  return fract((q.x + q.y) * q.z);
}

void main() {
  vec3 seen = texture(uImage, vUv).rgb;
  vec4 ground = texture(uDrawn, vUv);
  float light = dot(seen, GRAY);
  float night = uShadowOn > 0.5 ? 1.0 - smoothstep(-0.1, 0.16, uStarDirection.y) : 1.0;
  float kept = clamp(dot(texture(uAirKept, vUv).rgb, vec3(0.333)), 0.0, 1.0);

  // Lamps are warm, stand before the sky, and have no thick air before them. Twilight is only warm.
  // Under an orange sky everything is warm, so what counts is how much warmer it is than its surroundings.
  // Empty space says nothing, or the whole edge of a red world would be a lamp.
  float around = 9.0;
  float ratio = float(textureSize(uImage, 0).y) / float(textureSize(uImage, 0).x);
  for (int i = 0; i < 12; i++) {
    float angle = float(i) * 2.4;
    vec2 at = vUv + vec2(cos(angle) * ratio, sin(angle)) * (0.03 + 0.012 * float(i));
    if (texture(uDepth, at).r >= 1.0) continue;
    vec3 there = texture(uImage, at).rgb;
    around = min(around, max(there.r - there.b, 0.0));
  }
  float warmth = seen.r - seen.b - (around > 1.0 ? 0.0 : 1.3 * around);
  float solid = 1.0 - step(1.0, texture(uDepth, vUv).r);
  float lamp = smoothstep(0.06, 0.28, warmth) * smoothstep(0.2, 0.55, light) * solid * smoothstep(0.12, 0.5, kept);
  lamp *= night;

  // What is not ground keeps its light and its shape and gives its color away.
  vec3 gray = vec3(light) * mix(vec3(1.0), vec3(0.96, 0.99, 1.05), night);
  vec3 things = gray;
  // Smog before the sky would shine like a lamp of its own around a ground that this eye sees clearly.
  things = mix(things * mix(vec3(0.34, 0.37, 0.42), vec3(1.0), max(solid, kept)), seen, lamp);

  // Dust, smog, and cloud let this eye through, and still say how far away the land is.
  float clear = mix(0.6, 1.0, sqrt(kept));
  // A camera is never quite without noise, and a stretch brings it out.
  float grain = hash(gl_FragCoord.xy) - 0.5;
  float tint = hash(gl_FragCoord.yx + 91.7) - 0.5;
  vec3 own = ground.rgb / max(ground.a, 1e-3);
  own *= 1.0 + 0.1 * grain + 0.06 * tint * vec3(1.0, 0.0, -1.0);
  own = encode(own);
  vec3 land = mix(gray, own, clear);
  land += 0.6 * seen * lamp;

  // First the picture loses its colors. Then its light goes over, and the new colors rise.
  float fades = smoothstep(0.0, 0.42, uShare);
  float turns = smoothstep(0.25, 0.8, uShare);
  float colors = smoothstep(0.4, 1.0, uShare);
  land = mix(mix(vec3(dot(land, GRAY)), seen, lamp), land, colors);
  vec3 before = texture(uBefore, vUv).rgb;
  vec3 pale = mix(vec3(dot(before, GRAY)), before, max(lamp, 0.1));
  vec3 color = mix(before, pale, fades);
  color = mix(color, mix(things, land, ground.a), turns);
  outColor = vec4(color, dot(color, GRAY));
}
`;
