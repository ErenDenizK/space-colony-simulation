/** What the eye for the ground draws: shares of what lies there, their light, and the picture. */

import { RAY } from '../shaders/passes.ts';
import { DUG_EDGE } from '../lookout.ts';
import { FINISH } from '../objects/model.ts';
import { OBJECT_FRAGMENT } from '../shaders/object.ts';
import { TERRAIN_FRAGMENT } from '../shaders/terrain.ts';
import { pruned } from './prune.ts';

const MAIN = 'void main() {';

type Rgb = readonly [number, number, number];

/** What each kind of ground sends back of white light, in linear light. */
export const PALETTE = {
  /** Ice in the ground, and what lies below all dust on worlds like Titan. */
  ICE: [0.25, 0.455, 0.545],
  /** Snow, and ice on a sea. */
  RIME: [0.6, 0.76, 0.82],
  AIR_ICE: [0.92, 0.75, 0.545],
  /** Bare rock. */
  WINE: [0.138, 0.032, 0.048],
  LOOSE_ON_ROCK: [0.225, 0.183, 0.147],
  LOOSE: [0.178, 0.178, 0.18],
} as const satisfies Record<string, Rgb>;

/** The color of droplets that are worth catching, next to gray. */
export const DECK_TINT = [0.7, 1.02, 1.13] as const;

/**
 * How much stronger colors are by night: the first number for gray, less by the second for pure colors. And
 * how early bright ground is held back then.
 */
export const NIGHT_CHROMA = [2.1, 1.8] as const;
export const NIGHT_SHOULDER = 1.25;

const COLORS = Object.entries(PALETTE)
  .map(
    ([name, color]) =>
      `const vec3 ${name} = vec3(${color.map((one) => one.toFixed(3)).join(', ')});`,
  )
  .join('\n');

/** What the ground and what people have heaped up of it have in common. */
const PALETTES = /* glsl */ `
uniform sampler2D uMakeup; // along the planet's axis: ice in the ground, and share of the frost that is air
uniform vec4 uTownMakeup; // ice in the ground around the town, whether rock is in reach, whether ice lies below all dust, unused
uniform vec4 uLiquid; // color of an open sea, and 1 where it is water
uniform float uLocked; // 1 where one side of the planet always faces the star

${COLORS}

/** The same ragged borders as in climateAt. */
vec2 makeupAt(vec3 planet) {
  float ragged = (texture(uNoise, planet / 21000.0).r - 0.5) * 0.16 + (texture(uNoise, planet / 5200.0).g - 0.5) * 0.05;
  return texture(uMakeup, vec2((normalize(planet).y + ragged) * 0.5 + 0.5, 0.5)).rg;
}

/** The light on the ground of a place, and where it comes from. */
struct Lamp {
  float sine; // height of the star
  float day; // 1 by day, 0 by night
  vec3 moon; // the brighter side of the sky at night
  vec3 aside; // the side that the light comes from, along the ground
};
Lamp lampAt(vec3 up) {
  float sine = dot(up, uStarDirection);
  float day = uShadowOn * smoothstep(-0.07, 0.12, sine);
  vec3 moon = normalize(uNightSide + up * 0.35);
  vec3 flatStar = uStarDirection - up * sine;
  float slant = length(flatStar);
  vec3 aside = normalize(mix(moon - up * dot(moon, up), flatStar / max(slant, 1e-3), day * smoothstep(0.1, 0.4, slant)));
  return Lamp(sine, day, moon, aside);
}

/**
 * Light that the ground sends back. The first of the last three numbers is the share of the sky that it sees,
 * the second is 0 in the shadow of a crater, and the third is how much its finest relief faces the light.
 */
vec3 shone(vec3 color, vec3 at, Lamp lamp, vec3 n, vec3 up, float open, float lit, float raised) {
  float sky = open * (0.5 + 0.5 * dot(n, up));
  float facing = max(dot(n, uStarDirection), 0.0);
  float sun = lamp.day > 0.0 && facing > 0.0 ? facing * (lamp.day > 0.3 ? lit : 1.0) * starShadow(at, n) : 0.0;
  // A photograph is exposed for the light that there is, so a low star is not a weak one.
  sun /= max(0.33, pow(max(lamp.sine, 0.0), 0.8));
  // Maps are photographed under a low star, because a high one leaves no relief. So where it stands
  // high, the land is shaded a little as if its light came lower from the same side.
  float shaped = max(dot(n, normalize(lamp.aside + up * 0.5)), 0.0) / 0.447;
  sun *= mix(1.0, clamp(shaped, 0.15, 1.9), 0.75 * smoothstep(0.2, 0.7, lamp.sine));
  sun *= raised;
  vec3 byDay = color * (mix(1.0, raised, 0.3) * vec3(0.18, 0.187, 0.2) * sky + vec3(1.0, 0.98, 0.94) * sun);
  float side = max(dot(n, lamp.moon), 0.0);
  // By night, a long exposure. It holds back what is brightest, as film does, and keeps its hue, or fields
  // of frost would turn the night into day and drown the lamps.
  float pure = 1.0 - min(color.r, min(color.g, color.b)) / max(max(color.r, max(color.g, color.b)), 1e-4);
  float richer = ${NIGHT_CHROMA[0].toFixed(2)} - ${NIGHT_CHROMA[1].toFixed(2)} * pure;
  vec3 rich = max(mix(vec3(dot(color, vec3(0.2126, 0.7152, 0.0722))), color, richer), 0.0);
  // What the sky alone lights is a little blue, so that ivory ground is snow and not sand.
  vec3 byNight = rich * (vec3(0.8, 0.97, 1.24) * 0.2 * sky
    + vec3(1.0, 0.985, 0.98) * 1.4 * raised * side * side * mix(lit, 1.0, 0.3) * mix(0.4, 1.0, open));
  byNight /= 1.0 + ${NIGHT_SHOULDER.toFixed(2)} * dot(byNight, vec3(0.333));
  return mix(byNight, byDay, lamp.day);
}
`;

/**
 * The functions that paint the ground get shares here where the ordinary picture gives them colors:
 * red is bedrock, green is loose ground, and blue is frost. So every border lies where the ordinary
 * picture has it. All that those functions multiply in, such as grain and drifts, is left over as the sum
 * of the three, and is the brightness of the photograph.
 */
const GROUND_MAIN = /* glsl */ `
${PALETTES}

/** How much a slope of small relief faces the light, around 0. Set by fieldsAt. */
float small = 0.0;
/** Each size of the noise lies at another angle, or all their grids would add up to a weave. */
const mat3 ASKEW = mat3(0.5147, -0.3267, -0.7927, 0.7692, 0.5844, 0.2586, 0.3788, -0.7428, 0.5521);
/**
 * Two fields around 0. The first two numbers are broad, and the last two are only a few pixels wide at every
 * distance, as the ground of real worlds is. Wind draws them out along the circles of latitude. The second
 * field is also a height, so light from the direction way shows its shapes.
 */
vec4 fieldsAt(vec3 planet, vec3 way, float foot) {
  vec3 stretched = vec3(1.0, 1.0 + 0.2 * uGrain.x, 1.0);
  vec3 at = planet * stretched;
  vec3 to = way * stretched * 0.07;
  vec4 sum = vec4(0.0);
  vec2 weight = vec2(0.0);
  float size = 33000.0;
  small = 0.0;
  for (int i = 0; i < 12; i++) {
    float pixels = size / foot;
    float shows = smoothstep(1.5, 6.0, pixels);
    if (shows <= 0.0) break;
    at = ASKEW * at;
    to = ASKEW * to;
    vec3 q = at / size + float(i) * 0.31;
    // A little sharper than smooth, because a camera in orbit is sharp down to the pixel.
    vec2 cell = texture(uNoise, q, -0.8).rg - 0.5;
    float isFine = 1.0 - smoothstep(24.0, 90.0, pixels);
    // Shapes much wider than the picture count less, so that every view has regions of its own.
    vec2 part = vec2((1.0 - isFine) * (1.0 - 0.65 * smoothstep(1400.0, 5000.0, pixels)), isFine);
    sum += vec4(cell * part.x, cell * part.y) * shows;
    weight += part * part * shows;
    float rough = smoothstep(2.0, 9.0, pixels) * (1.0 - smoothstep(90.0, 420.0, pixels));
    if (rough > 0.0) small += rough * (cell.g + 0.5 - texture(uNoise, q + to).g) / 0.07;
    size *= 0.41;
  }
  return sum / sqrt(max(weight, vec2(1.0))).xxyy;
}

void main() {
  vec3 fromCenter = vPosition - uCenter;
  float r = length(fromCenter);
  vec3 up = fromCenter / r;
  float altitude = r - uRadius;
  vec3 planet = onPlanet(vPosition);
  vec3 toEye = cameraPosition - vPosition;
  float away = length(toEye);
  vec3 eye = toEye / away;
  vec3 n = normalize(vNormal);
  n = normalize(mix(n, up, 0.2 * smoothstep(9000.0, 34000.0, away)));
  bool block = vCover.w > 0.5;

  // By day the star lights the ground, and by night the brighter side of the sky.
  Lamp lamp = lampAt(up);
  float rough = 0.0;
  vec3 source = lamp.day > 0.3 ? uStarDirection : lamp.moon;
#ifdef CRATERS
  Craters craters = cratersAt(planet, turned(eye), turned(source), turned(block ? up : n), away / uPixelsPerRadian, 0.0);
#else
  Craters craters = NO_CRATERS;
#endif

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
  vec3 color = vec3(0.0);
  float glow = 0.0;
  float dug = 1.0;
  float shine = 0.0;

  // Nothing of a floating town's world is ground, so its deck is colored in the last pass.
  {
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
      skinOf(vPosition, up, normalize(vNormal), clamp(share.b, 0.0, 1.0), worn, settled.firm, 0.0, trodden, bent, hollow);
      float loose = close * smoothstep(-land.unsure, land.unsure, cover.deep);
      share = mix(share, trodden, loose);
      n = normalize(mix(n, bent, loose));
      open = mix(open, hollow, loose);
    }
#endif
    // From higher up, ways are only darker, because boots have pressed them.
    float darker = 1.0 - 0.28 * worn * (1.0 - close);
    share *= darker;
    share = max(coverColor(cover, land, planet, altitude, foot, share), 0.0);
    float tone = share.r + share.g + share.b;
    share /= max(tone, 1e-4);

    vec2 makeup = makeupAt(planet);
    // The side of a slope that faces the cold keeps ice near the surface, and so do hollows. These two follow
    // the land, so the colors lie in it and not on it.
    vec3 axis = vec3(uTurn[0].y, uTurn[1].y, uTurn[2].y) * (uLocked > 0.5 ? -1.0 : sign(planet.y));
    vec3 cold = axis - up * dot(axis, up);
    cold /= max(length(cold), 0.2);
    vec3 tilt = n - up * dot(n, up) - craters.slope * step(vCover.w, 0.5);
    float shaded = clamp(1.5 * dot(tilt, cold), -0.4, 0.55);
    float hollow = clamp(1.4 * (0.93 - vGround.a), 0.0, 0.3);
    if (near > 0.0) {
      const vec2 WIDE = vec2(55.0, 0.0);
      vec2 at = vPosition.xz;
      float rim = 0.25 * (layAt(at + WIDE.xy, vPosition.y) + layAt(at - WIDE.xy, vPosition.y)
        + layAt(at + WIDE.yx, vPosition.y) + layAt(at - WIDE.yx, vPosition.y));
      hollow = mix(hollow, clamp((rim - layAt(at, vPosition.y)) / 7.0, -0.3, 0.35), near);
    }
    hollow = max(hollow, 0.3 * (1.0 - craters.open));
    // The town digs its ice where it stands, whatever the mean of that latitude is.
    makeup.x = mix(max(makeup.x, uTownMakeup.x), makeup.x, smoothstep(1500.0, 9000.0, length(vPosition.xz)));
    // Sand that the wind still moves covers some of the ice, but the cracks between plates are full of it.
    float seam = vGround.g * uSeam.a;
    makeup.x = mix(makeup.x * (1.0 - 0.45 * vGround.g * (1.0 - uSeam.a)), max(makeup.x, 0.8), clamp(seam * 1.4, 0.0, 1.0));

    vec4 fields = fieldsAt(planet, turned(lamp.aside), foot);
    // Toward the edge of a globe, small shapes are seen from the side and would draw out into streaks.
    float edgeOn = (1.0 - smoothstep(0.1, 0.5, dot(eye, up))) * smoothstep(9000.0, 34000.0, away);
    fields.zw *= 1.0 - 0.8 * edgeOn;
    small *= 1.0 - 0.8 * edgeOn;
    vec2 broad = fields.xy;
    vec2 fine = fields.zw;

    // Around a town, a pixel is smaller than what is known of the land. Drawn as strongly there, chance would
    // drown out houses and ways. From orbit it would look like fur, and basins and craters carry the picture.
    float calm = mix(0.4, 1.1, smoothstep(0.5, 7.0, foot)) * mix(1.0, 0.24, smoothstep(35.0, 100.0, foot));
    // Borders stay ragged down to the pixel, also where the relief is calm.
    float torn = mix(0.62, 1.0, smoothstep(3.0, 14.0, foot)) * mix(1.0, 0.85, smoothstep(35.0, 100.0, foot));
    // Dust slides off what is steep, and a young crater has thrown out what lay below it.
#ifdef CRATERS
    float rays = uRays[0].w > 0.0 ? raysAt(planet) : 0.0;
#else
    float rays = 0.0;
#endif
    float steep = 1.0 - smoothstep(0.82, 1.0, dot(n, up));
    steep = max(steep, smoothstep(0.06, 0.5, length(craters.slope)));
    float swept = 0.6 * steep + 0.35 * rays + 0.5 * (0.95 - tone / darker);

    // Rock is never bare everywhere. Dust lies in its hollows.
    float rock = share.r * clamp(0.78 + 0.5 * swept + 0.9 * broad.x + 0.9 * torn * fine.x, 0.25, 1.0);
    vec2 molten_ = vec2(0.0);
#ifdef VENTS
    molten_ = molten(planet, away);
#endif
    rock = mix(rock, 1.0, molten_.x);
    glow = molten_.y;
    float frost = share.b * (1.0 - molten_.x);
    float rest = max(1.0 - rock - frost, 0.0);

    // Ice in the ground shows where the dust is thin. Elsewhere the dust only takes on a breath of it.
    // Ground that is full of ice cracks into polygons when it cools, and dust gathers in the cracks.
    float cracks = 0.0;
    float drawn = (1.0 - smoothstep(0.9, 2.4, foot)) * smoothstep(0.35, 0.8, makeup.x);
    if (drawn > 0.0 && !block) {
      vec2 at = vPosition.xz + 9.0 * (texture(uNoise, vec3(vPosition.xz / 90.0, 0.43)).rg - 0.5);
      float wide = max(0.16, 0.1 * foot);
      cracks = drawn * smoothstep(wide, 0.0, net(at / 15.0)) * (1.0 - share.r);
    }
    // The more ice there is, the more ground shows it. A little of it shows only in the best places.
    // From higher up, a pixel holds both ice and dust, so the borders are less sharp.
    float mixed = mix(0.14, 0.25, smoothstep(2.0, 8.0, foot));
    float bareIce = smoothstep(0.5 - mixed, 0.5 + mixed, 0.12 + 0.28 * makeup.x + 0.55 * swept + shaded + hollow + mix(0.95, 0.7, smoothstep(35.0, 100.0, foot)) * broad.y + 1.05 * torn * fine.y - 0.55 * cracks);
    float ice = smoothstep(0.0, 0.25, makeup.x) * mix(0.2 * makeup.x, mix(0.72, 0.92, makeup.x), bareIce);
    // Feet and wheels bring dust, so a way through a town is no strip of ice.
    ice *= 1.0 - 0.85 * worn;

    // Tones within a kind of ground are stretched, as in every picture of this sort.
    float light = pow(clamp(tone, 0.2, 1.7), 1.6) * max(1.0 + 0.3 * mix(0.75, 1.0, calm) * fine.x + 0.25 * broad.y + 0.25 * rays, 0.2);
    light *= 1.0 - 0.3 * cracks;
    // Plains under dust are smooth, and bare ground is rough.
    rough = calm * mix(0.2, 1.0, clamp(0.45 + 1.6 * broad.y + 0.8 * swept + 0.9 * share.r - 0.3 * frost, 0.0, 1.0)) * (1.0 - 0.8 * settled.packed);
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
// Frozen air lies on them in sheets of its own. Mixed, the two would only be gray.
    float snowed = climateAt(planet).r * makeup.y;
    snowed = smoothstep(0.35, 0.65, snowed + 0.9 * broad.x + 0.5 * fine.x - 0.2) * smoothstep(0.0, 0.2, snowed);
    vec3 sheet = mix(mix(ICE, RIME, clean), AIR_ICE, mix(0.4 * makeup.y, 0.95, snowed)) * (0.86 + 0.6 * fine.y);
    // The bed of a shallow sea shines through a little.
    float shallow = smoothstep(-22.0, 0.0, sea);
    vec3 liquid = uLiquid.rgb * mix(vec3(0.75), vec3(2.6, 2.9, 2.3), pow(shallow, 3.0) * uLiquid.a) * (1.0 + 0.7 * broad.y);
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
  float raised = clamp(1.0 + 0.13 * rough * small, 0.35, 1.7);
  color = shone(color, vPosition, lamp, n, up, open * mix(1.0, craters.open, dug), craters.lit, raised);
  if (shine > 0.0) {
    float low = pow(clamp(1.0 - dot(eye, up), 0.0, 1.0), 4.0);
    color += shine * low * shone(vec3(0.05, 0.07, 0.085), vPosition, lamp, n, up, 1.0, 1.0, 1.0);
  }
  outColor = vec4(color, 1.0) * (1.0 - glow);
}
`;

/**
 * Things only stand before the ground, and what they cover is left to the finished picture. Soil that people
 * have heaped up is ground as well. The ice has gone out of it, because that is what they dug it for.
 */
const THING_MAIN = /* glsl */ `
${PALETTES}

void main() {
  vec3 coat = coatOf(vState.y);
  aging = vec4(wearOf(vState.y), coat.xy);
  hoar = coat.z;
#ifdef TORN
  if (isCarriedOff()) discard;
#endif
  float cover = 1.0;
#ifdef FILM
  // What a broken pane or a torn film no longer covers is ground again.
  bool glass = vTrait.x > 0.9;
  bool burned = isBurned(vState.w);
  if (aging.y > 0.0 || burned) {
#ifndef HOSTED
    if (glass && brokenAt(burned ? 1.6 : smoothstep(0.1, 0.8, aging.y), 0.02).x > 0.5) discard;
#endif
    float weak = texture(uNoise, vLocal / vec3(9.0, 23.0, 23.0) + vState.z).r * 0.7
      + texture(uNoise, vLocal / vec3(1.6, 4.0, 4.0)).g * 0.3;
    if (!glass && weak > (burned ? 0.39 : mix(0.95, 0.5, aging.y))) discard;
  }
#elif defined(BAR)
#if BAR == NEAR
  if (vBar.w < 1.0) discard;
#else
  if (vBar.w >= 1.0) discard;
  cover = covered(normalize(vPosition - seenFrom(vPlace[3].xz, cameraPosition)));
#endif
#elif !defined(HOSTED)
  int finish = int(vKind.x + 0.5);
  if (finish == ${FINISH.soil} && uAirShape.w < 0.5 && uAfloat.z < 0.5) {
    vec3 n = normalize(vNormal);
    vec3 up = normalize(vPosition - uCenter);
    vec3 planet = onPlanet(vPosition);
    float away = length(cameraPosition - vPosition);
    float altitude = length(vPosition - uCenter) - uRadius;
    float level = dot(n, up);
    float open = clamp(vTrait.z, 0.3, 1.0);
    vec3 share;
    if (vTrait.x > 0.5) {
      vec3 edge = toneOf(vState.w) > 1.5 ? vec3(-9.0, 0.0, 12.0) : vec3(0.0, 0.0, ${DUG_EDGE.toFixed(1)});
      share = dugSoil(vPosition, planet, (vLocal - edge) * length(vPlace[0]), altitude, level, away, n);
    } else {
      float mixed = clamp(uSoil.x + dot(uSoil.yz, vPosition.xz), 0.0, 1.0);
      share = coveredGround(vPosition, planet, altitude, level, 0.0, 1.0, mixed, 0.0, settledAt(vPosition.xz).packed, n, open);
    }
    share = max(share, 0.0);
    float tone = share.r + share.g + share.b;
    share /= max(tone, 1e-4);
    // Little frost lies on soil that is tipped again and again.
    if (vTrait.x > 0.5) share = vec3(share.r, share.g + 0.65 * share.b, 0.35 * share.b);
    // Loads differ less than in the living picture, or their streaks would look like zebra hide.
    if (vTrait.x > 0.5) share.rg = (share.r + share.g) * vec2(0.3, 0.7) + 0.3 * (share.r - 0.3) * vec2(1.0, -1.0);
    vec3 below = uTownMakeup.z > 0.5 ? ICE * 0.7 : WINE;
    vec3 color = mix(LOOSE, LOOSE_ON_ROCK, uTownMakeup.y) * share.g + below * share.r + mix(RIME, AIR_ICE, makeupAt(planet).y) * share.b;
// High above the heap, because the shadow map knows its slopes only in steps and would stripe them.
    vec3 at = vPosition + up * (vTrait.x > 0.5 ? 12.0 : 0.0);
    outColor = vec4(shone(color * pow(clamp(tone, 0.2, 1.7), 1.6), at, lampAt(up), n, up, open, 1.0, 1.0), 1.0);
    return;
  }
#endif
#if defined(FILM) || defined(BAR) && BAR == FAR
  // These lie over what is drawn already, and take away as much of it as they cover.
  outColor = vec4(0.0, 0.0, 0.0, cover);
#else
  outColor = vec4(0.0);
#endif
}
`;

/** The shader of the ground with another end. */
export function groundFragment(): string {
  const at = TERRAIN_FRAGMENT.lastIndexOf(MAIN);
  return pruned(TERRAIN_FRAGMENT.slice(0, at) + GROUND_MAIN);
}

/** The shader of a thing with another end. */
export function thingFragment(): string {
  const at = OBJECT_FRAGMENT.lastIndexOf(MAIN);
  return pruned(OBJECT_FRAGMENT.slice(0, at) + THING_MAIN);
}

/** Lays the ground into the finished picture, whose own colors have faded to gray. */
export const GROUND_OVER_FRAGMENT = /* glsl */ `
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
uniform vec2 uDeck; // 1 above a deck of clouds, and the water that its droplets show, from 0 to 1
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

  // What is not ground keeps its light and its shape and gives its color away. Things are developed a little
  // brighter, or a town would sink into ground of the same gray.
  float shown = mix(light, 1.12 * pow(light, 0.82), solid);
  vec3 things = vec3(shown) * mix(vec3(1.0), vec3(0.97, 0.99, 1.04), night * (1.0 - uDeck.x));
  // Smog before the sky would shine like a lamp of its own around a ground that this eye sees clearly.
  things *= mix(mix(vec3(0.36, 0.37, 0.39), vec3(1.0), uDeck.x), vec3(1.0), max(solid, kept));
  // A deck of clouds has no ground. The air that draws it holds the water, so it takes on the color there,
  // most where it is thick, and is graphite where its droplets hold none.
  float deck = uDeck.x * (1.0 - solid) * smoothstep(0.02, 0.2, light) * (1.0 - 0.8 * kept);
  vec3 cloud = vec3(0.86 * pow(light, 1.5)) * mix(vec3(1.0), vec3(${DECK_TINT.map((one) => one.toFixed(2)).join(', ')}), uDeck.y);
  things = mix(things, cloud, deck);
  things = mix(things, seen, lamp);

  // Dust, smog, and cloud let this eye through, and still say how far away the land is.
  float clear = mix(0.72, 1.0, sqrt(kept));
  // A camera is never quite without noise, and a stretch brings it out.
  float grain = hash(gl_FragCoord.xy) - 0.5;
  float tint = hash(gl_FragCoord.yx + 91.7) - 0.5;
  vec3 own = ground.rgb / max(ground.a, 1e-3);
  own *= 1.0 + 0.1 * grain + 0.06 * tint * vec3(1.0, 0.0, -1.0);
  own = encode(own);
  // Haze never makes dark ground much brighter, or a sea would look like a painted floor.
  float haze = min(light, 1.7 * dot(own, GRAY) + 0.03);
  vec3 land = mix(vec3(haze), own, clear);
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
