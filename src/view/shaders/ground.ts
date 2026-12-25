/**
 * What open ground is made of, close to the eye: its relief from waves of several meters down to
 * grains, how it takes the light, and what feet and wind have left in it.
 *
 * Nothing here knows a planet. Every amount follows from `Footing`, so ground that would hold a
 * boot looks hard, ground that would wet it mirrors, and powder swallows the light.
 */

/** Reads the marks that `src/view/traces.ts` plans. Channels: dug, thrown up, trodden, drifted. */
const TRACES = /* glsl */ `
uniform sampler2D uTrace;
uniform vec4 uTraceArea; // middle, half width, 1 where there is one
uniform vec4 uHouse; // middle of the house that the picture is about, its heading, 1 where there is one
uniform vec2 uHouseSize;

/** 1 inside the area of the marks, 0 outside, with a soft border. */
float traced(vec2 at) {
  if (uTraceArea.w <= 0.0) return 0.0;
  vec2 q = abs(at - uTraceArea.xy) / uTraceArea.z;
  return 1.0 - smoothstep(0.86, 0.97, max(q.x, q.y));
}
vec4 traceAt(vec2 at) {
  return textureLod(uTrace, (at - uTraceArea.xy) / uTraceArea.z * 0.5 + 0.5, uTraceBlur);
}
/** Height that the marks give to the ground, in meters. */
float traceHeight(vec2 at) {
  vec4 t = traceAt(at);
  return t.a + t.g * (1.0 - smoothstep(0.0, 0.5, t.r / max(uFeet.y, 1e-3))) - t.r;
}
/** The same without drifts. They are too wide and gentle for the eye to see behind. */
float markHeight(vec2 at) {
  vec4 t = traceAt(at);
  return t.g * (1.0 - smoothstep(0.0, 0.5, t.r / max(uFeet.y, 1e-3))) - t.r;
}
/** Share of a light that low marks let through, for a light that stands in this direction. */
float traceShade(vec2 at, vec3 toLight, float here) {
  float flat_ = length(toLight.xz);
  if (flat_ < 1e-3) return 1.0;
  float climb = max(toLight.y, 0.02) / flat_;
  vec2 way = toLight.xz / flat_;
  float reach = clamp((uFeet.y * 1.2 + 0.02) / climb, 0.03, 1.4);
  float above = 0.0;
  for (int i = 1; i <= 7; i++) {
    float t = reach * float(i) * float(i) / 49.0;
    above = max(above, (traceHeight(at + way * t) - here - t * climb) / (0.004 + 0.06 * t));
  }
  return 1.0 - smoothstep(0.0, 1.0, above);
}
/** Distance to the wall of that house, in meters. */
float houseAway(vec2 at) {
  if (uHouse.w <= 0.0) return 1e3;
  float s = sin(uHouse.z);
  float c = cos(uHouse.z);
  vec2 to = at - uHouse.xy;
  vec2 q = abs(vec2(c * to.x - s * to.y, s * to.x + c * to.y)) - uHouseSize * 0.5;
  return length(max(q, 0.0)) + min(max(q.x, q.y), 0.0);
}
`;

export const SKIN = /* glsl */ `
uniform vec4 uFeel; // share that is loose, frozen, wet, and under snow
uniform vec4 uFeet; // snow baked to crust, depth of a step in meters, how sharp its edge stays, dust that clings
uniform vec4 uGrit; // stones among the grains, wind against what lifts them, meters between ripples, shine of dry grains
uniform float uPixelsPerRadian;
float uTraceBlur = 0.0;
${TRACES}

/** What the ground does with light at one place, besides its color. */
struct Skin {
  float film; // liquid that stands on it and mirrors
  float damp; // liquid between the grains
  float crust; // hard, baked surface with a dull shine
  float powder; // dust without air, which throws light straight back
  float sparkle; // loose crystals
  float snow;
  float shade; // light of the star, and of the lamp, that low marks let through
  float lampShade;
};
Skin skin = Skin(0.0, 0.0, 0.0, 0.0, 0.0, 0.0, 1.0, 1.0);

float hash1(vec2 p) {
  vec3 q = fract(vec3(p.xyx) * 0.1031);
  q += dot(q, q.yzx + 33.33);
  return fract((q.x + q.y) * q.z);
}
vec2 lean(vec2 p) {
  vec3 q = fract(vec3(p.xyx) * vec3(0.1031, 0.1030, 0.0973));
  q += dot(q, q.yzx + 33.33);
  return fract((q.xx + q.yz) * q.zy) * 2.0 - 1.0;
}
/** Smooth noise from about -0.7 to 0.7 with its slope. A texture would show its texels this close. */
vec3 wave(vec2 p) {
  vec2 i = floor(p);
  vec2 f = p - i;
  vec2 u = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
  vec2 du = 30.0 * f * f * (f * (f - 2.0) + 1.0);
  vec2 ga = lean(i);
  vec2 gb = lean(i + vec2(1.0, 0.0));
  vec2 gc = lean(i + vec2(0.0, 1.0));
  vec2 gd = lean(i + vec2(1.0, 1.0));
  float va = dot(ga, f);
  float vb = dot(gb, f - vec2(1.0, 0.0));
  float vc = dot(gc, f - vec2(0.0, 1.0));
  float vd = dot(gd, f - vec2(1.0, 1.0));
  return vec3(va + u.x * (vb - va) + u.y * (vc - va) + u.x * u.y * (va - vb - vc + vd),
    ga + u.x * (gb - ga) + u.y * (gc - ga) + u.x * u.y * (ga - gb - gc + gd)
      + du * (u.yx * (va - vb - vc + vd) + vec2(vb, vc) - va));
}
/** One size of lumps. It fades where it gets too small to see, before it can flicker. */
vec3 lumps(vec2 at, float size, float high, float foot) {
  float keep = high * (1.0 - smoothstep(0.16, 0.5, foot / size));
  if (keep <= 0.0) return vec3(0.0);
  // Each size is turned, so that no two of them line up.
  float turn = size * 7.3;
  mat2 r = mat2(cos(turn), sin(turn), -sin(turn), cos(turn));
  vec3 w = wave(r * at / size + size * 13.7);
  return keep * vec3(w.x, (w.yz * r) / size);
}
/** Rounded stones, sunk into finer ground. Height, slope, and how much of the place is stone. */
vec4 stones(vec2 at, float cell, float share, float foot) {
  float keep = 1.0 - smoothstep(0.1, 0.35, foot / cell);
  if (keep <= 0.0) return vec4(0.0);
  vec2 home = floor(at / cell);
  vec4 best = vec4(0.0);
  for (int y = -1; y <= 1; y++)
    for (int x = -1; x <= 1; x++) {
      vec2 one = home + vec2(x, y);
      vec3 h = hash3(one + cell * 31.0);
      if (h.z > share) continue;
      float radius = cell * mix(0.16, 0.46, h.z / share * h.x);
      vec2 to = at - (one + 0.25 + 0.5 * h.xy) * cell;
      to = mat2(1.0, h.x * 0.5, h.y * 0.4 - 0.2, 1.0 + 0.5 * h.y) * to;
      float q = dot(to, to) / (radius * radius);
      if (q >= 1.0) continue;
      float up = sqrt(1.0 - q);
      float high = radius * 0.52 * smoothstep(0.0, 0.55, up);
      if (high <= best.x) continue;
      best = vec4(high, -to / radius * 0.52 / max(up, 0.38), 1.0);
    }
  return best * keep;
}

/**
 * Relief of open ground without marks, in meters, and its slope. \`foot\` is the width of a pixel
 * on the ground.
 */
vec3 relief(vec2 at, float foot, float trodden) {
  float crust = uFeet.x;
  float powder = uFeel.w * (1.0 - crust);
  float air = step(1e-4, uGrit.y);
  float soil = 1.0 - uFeel.w;
  float left = 1.0 - 0.8 * trodden;
  // Large swells are the same for all, and powder snow has nothing else.
  vec3 sum = lumps(at, 7.1, 0.09, foot) + lumps(at, 2.3, 0.032 + 0.02 * powder, foot);
  // Soil breaks into crumbs of every size. Damp soil clumps, and dry sand runs smooth.
  float crumbs = left * soil * mix(0.5, 1.35, max(uFeel.z, uFeel.y)) * mix(1.0, 1.3, 1.0 - air);
  sum += lumps(at, 0.83, 0.011 * left * (0.35 + soil), foot) + lumps(at, 0.31, 0.007 * crumbs, foot)
    + lumps(at, 0.117, 0.0032 * crumbs, foot) + lumps(at, 0.043, 0.0013 * (crumbs + 0.25 * crust), foot);
  // Wind lays loose grains into ripples that bend, fork, and die out in patches.
  float moved = smoothstep(0.7, 1.8, uGrit.y) * (1.0 - uFeel.z) * (1.0 - uFeel.z) * uFeel.x * soil * left;
  if (moved > 0.0 && uGrit.z > 0.0) {
    for (int i = 0; i < 2; i++) {
      float size = uGrit.z * (i == 0 ? 1.0 : 11.0);
      float keep = moved * (1.0 - smoothstep(0.1, 0.3, foot / size));
      if (keep <= 0.0) continue;
      vec3 bend = wave(at / (size * 9.0)) + 0.35 * wave(at / (size * 3.1) + 5.0);
      vec3 patch_ = wave(at / (size * 23.0) + 9.0);
      float phase = (dot(at, WIND) / size + bend.x * 2.4) * 6.2832;
      float slope = cos(phase + 0.45 * sin(phase));
      float high = size * (i == 0 ? 0.055 : 0.02) * smoothstep(-0.35, 0.2, patch_.x) * keep;
      sum += high * vec3(sin(phase), (WIND * 6.2832 / size + bend.yz * 2.4 * 6.2832 / (size * 9.0)) * slope);
    }
  }
  // Hard snow is cut by the wind into low steps that point into it, with thin broken edges.
  if (crust > 0.0) {
    vec2 q = vec2(dot(at, WIND) / 2.6, dot(at, vec2(-WIND.y, WIND.x)) / 0.85);
    vec3 cut = wave(q) + 0.5 * wave(q * 2.3 + 3.0);
    float keep = crust * uFeel.w * left * (1.0 - smoothstep(0.1, 0.5, foot));
    float step_ = smoothstep(-0.03, 0.06, cut.x);
    float rise = 6.0 * step_ * (1.0 - step_) / 0.09;
    vec2 along = (cut.y / 2.6) * WIND + (cut.z / 0.85) * vec2(-WIND.y, WIND.x);
    sum += keep * 0.026 * vec3(step_, rise * along) * 1.0;
    vec3 next = wave(q * 1.7 + 11.0);
    float second = smoothstep(0.12, 0.17, next.x);
    sum += keep * 0.012 * vec3(second, 6.0 * second * (1.0 - second) / 0.05 * 1.7 * ((next.y / 2.6) * WIND + (next.z / 0.85) * vec2(-WIND.y, WIND.x)));
  }
  return sum;
}

/** Width of a pixel on level ground. Neighbors would tell it wrong at the rim of a hole. */
float footAt(vec3 p) {
  vec3 to = cameraPosition - p;
  float away = length(to);
  return away / uPixelsPerRadian / max(to.y / away, 0.02);
}

/** Share of a pattern that lies above its limit, for an amount from 0 to 1. */
float patchy(float amount, float pattern, float soft) {
  return smoothstep(1.0 - amount - soft, 1.0 - amount + soft, pattern) * smoothstep(0.0, 0.06, amount);
}

/**
 * Follows the eye into deep marks, so that a hole hides its far wall. Moves the point along the
 * ray and returns whether the place is in the area of the marks.
 */
float enter(inout vec3 p, vec3 eye, float away) {
  float inside = traced(p.xz);
  if (inside <= 0.0) return 0.0;
  float texel = uTraceArea.z / 1024.0;
  float slant = max(eye.y, 0.05);
  uTraceBlur = clamp(log2(away / uPixelsPerRadian / sqrt(slant) / texel), 0.0, 6.0);
  if (away > 34.0 || eye.y < 0.02) return inside;
  // Seen at a low angle, a deep hole would need too many steps, so it is taken as less deep.
  float reach = min((uFeet.y * 1.15 + 0.01) / slant, 1.5);
  vec2 way = -eye.xz / length(eye.xz);
  float fall = slant / length(eye.xz);
  float high = min(uFeel.w * 0.1 + 0.04, 1.2 * fall);
  float from = -high / fall;
  float before = from;
  const int N = 40;
  for (int i = 0; i <= N; i++) {
    float t = mix(from, reach, float(i) / float(N));
    float over = -t * fall - markHeight(p.xz + way * t);
    if (over <= 0.0) {
      // The surface lies between the last two steps. Halving finds it.
      float low = before;
      float far = t;
      for (int k = 0; k < 4; k++) {
        float middle = 0.5 * (low + far);
        if (-middle * fall - markHeight(p.xz + way * middle) > 0.0) low = middle; else far = middle;
      }
      p.xz += way * 0.5 * (low + far) * inside;
      return inside;
    }
    before = t;
  }
  p.xz += way * reach * inside;
  return inside;
}

/**
 * Lays the skin over the ground. Changes the color, the normal, and how much of the sky it sees.
 * \`p\` may already have been moved by \`enter\`.
 */
vec3 skinned(vec3 color, vec3 p, vec3 planet, float away, float bare, float worn, float marks, inout vec3 n, inout float open) {
  float foot = min(footAt(p), away * 0.05);
  float close = bare * (1.0 - smoothstep(500.0, 1600.0, away));
  if (close <= 0.0) return color;
  vec2 at = p.xz;
  vec4 mark = marks > 0.0 ? traceAt(at) * marks : vec4(0.0);
  float trodden = clamp(max(worn * 0.75, mark.b), 0.0, 1.0);
  vec3 shape = relief(at, foot, trodden);
  // Wide patterns that decide where it is wet, snowed over, or swept.
  vec4 wide = texture(uNoise, vec3(at / 41.0, 0.21));
  vec4 fine = texture(uNoise, vec3(at / 7.3, 0.63));
  float low = clamp(0.5 - shape.x * 7.0, 0.0, 1.0); // hollows
  float pattern = clamp(wide.r * 0.5 + fine.g * 0.24 + low * 0.26, 0.0, 1.0);

  // Relief in the marks.
  vec2 slope = shape.yz;
  float cavity = clamp(-shape.x * 9.0, -0.3, 0.5) * (1.0 - smoothstep(0.02, 0.2, foot));
  if (marks > 0.0) {
    float e = uTraceArea.z / 1024.0 * exp2(uTraceBlur);
    float here = traceHeight(at);
    vec2 fall = vec2(traceHeight(at + vec2(e, 0.0)) - traceHeight(at - vec2(e, 0.0)),
      traceHeight(at + vec2(0.0, e)) - traceHeight(at - vec2(0.0, e))) / (2.0 * e);
    // A wall of snow or dust cannot stand steeper than its grains hold.
    fall *= min(1.0, 1.9 / max(length(fall), 1e-3));
    slope = slope * (1.0 - 0.6 * smoothstep(0.0, uFeet.y * 0.6, mark.r)) + fall * marks;
    cavity += smoothstep(0.0, 1.0, mark.r / (uFeet.y + 0.004)) * mix(0.25, 0.6, smoothstep(0.01, 0.15, uFeet.y));
    skin.shade = mix(1.0, traceShade(at, uStarDirection, here), marks);
    if (uLampPosition.w > 0.0) skin.lampShade = mix(1.0, traceShade(at, normalize(uLampPosition.xyz - p), here), marks);
  }

  // Liquid gathers in hollows and in every step that sank.
  float sunk = marks > 0.0 ? smoothstep(0.25, 0.8, mark.r / (uFeet.y + 0.002)) : 0.0;
  float wet = uFeel.z;
  float wetless = 1.0 - wet;
  skin.damp = clamp(0.8 * patchy(wet, pattern, 0.3) + 0.9 * wet, 0.0, 1.0);
  float pool = patchy(wet * wet * 0.62, pattern * 0.86 + 0.14 * low + 0.12 * sunk * wet, 0.018 + 0.06 * smoothstep(0.02, 0.4, foot));
  skin.film = pool * smoothstep(0.1, 0.35, wet);

  // Fallen snow, where there is little of it, lies in the hollows and behind every edge.
  float lee = dot(n.xz * 3.0 - slope, WIND);
  float hidden = clamp(pattern * 0.55 + 0.45 * fine.r + 0.5 * clamp(lee, -0.6, 0.6) + 0.3 * sunk * wetless, 0.0, 1.0);
  float flakes = patchy(uFeel.w * mix(0.8, 1.0, uFeel.w), mix(hidden, pattern, uFeel.w), 0.07 + 0.08 * uFeel.w);
  skin.snow = max(flakes, smoothstep(0.8, 1.0, uFeel.w));
  skin.snow *= 1.0 - 0.75 * trodden * (1.0 - uFeel.w);
  skin.crust = uFeet.x * skin.snow * (1.0 - 0.5 * mark.b);
  skin.powder = uFeet.w * smoothstep(0.01, 0.0, uGrit.y);
  skin.sparkle = max(skin.snow * (1.0 - 0.6 * uFeet.x), uGrit.w * (1.0 - wet));

  // Grains, crumbs, and the odd stone.
  float speck = hash1(floor(at / 0.012)) - 0.5;
  float grainy = (1.0 - smoothstep(0.006, 0.03, foot)) * (1.0 - skin.snow) * (1.0 - skin.film);
  color *= 1.0 + speck * 0.16 * grainy + (fine.a - 0.5) * 0.2 * (1.0 - skin.snow);
  vec4 stone = vec4(0.0);
  if (uGrit.x > 0.0) {
    stone = stones(at, 0.34, 0.55 * uGrit.x, foot);
    vec4 small = stones(at + 3.0, 0.13, 0.6 * uGrit.x, foot);
    if (small.x > stone.x) stone = small;
    stone *= 1.0 - max(0.75 * trodden, skin.film * 0.6);
    slope = mix(slope, stone.yz, step(1e-4, stone.w) * clamp(stone.w, 0.0, 1.0));
    float tint = hash1(floor(at / 0.34));
    // Pebbles are pale where they are dry, and their feet stay dark.
    color = mix(color, color * mix(0.75, 1.35, tint), stone.w);
    open *= mix(1.0, smoothstep(0.0, 0.03, stone.x) * 0.5 + 0.5, stone.w);
    skin.film *= 1.0 - stone.w;
  }

  float dark = mix(1.0, 0.42, skin.damp);
  color *= mix(1.0, dark, 1.0 - 0.45 * stone.w);
  color = mix(color, uFrostColor * mix(1.0, 0.9, uFeet.x), skin.snow * mix(0.95, 1.0, uFeel.w));
  // Broken crust and trodden snow turn gray, and a boot turns up the darker soil below dust.
  float turned = clamp(mark.b + 0.7 * smoothstep(0.2, 0.9, mark.r / (uFeet.y + 0.002)), 0.0, 1.0);
  color *= mix(vec3(1.0), mix(vec3(0.72), vec3(0.8, 0.85, 0.92), skin.snow), turned * (1.0 - 0.6 * skin.damp));

  slope = mix(slope, vec2(0.0), skin.film) * close;
  n = normalize(n - vec3(slope.x, 0.0, slope.y));
  open *= 1.0 - clamp(cavity, -0.1, 0.75) * close * (1.0 - skin.film);
  // Nothing under a wall sees much sky.
  open *= 1.0 - 0.6 * exp(-max(houseAway(at), 0.0) / 0.38);
  return color;
}

/** Light that this ground sends to the eye. */
vec3 groundLight(vec3 color, Light light, vec3 p, vec3 n, vec3 eye, vec3 up, float open) {
  light.star *= skin.shade;
  light.lamp *= skin.lampShade;
  float toStar = max(dot(n, uStarDirection), 0.0);
  float toEye = max(dot(n, eye), 0.05);
  vec3 toLamp = uLampPosition.xyz - p;
  float lampAway = max(length(toLamp), 0.01);
  toLamp /= lampAway;
  if (skin.powder > 0.0) {
    // Dust without air: each grain hides its own shadow when the light stands behind the eye.
    float back = dot(eye, uStarDirection);
    float surge = 0.72 + 0.75 * exp(-(1.0 - back) / 0.09);
    light.star *= mix(1.0, surge * 1.05 / (toStar + toEye + 0.12), skin.powder);
  }
  vec3 result = reflected(color, light);
  float sine = dot(up, uStarDirection);
  float height = length(p - uCenter) - uRadius;
  float wet = max(skin.film, 0.45 * skin.damp);
  float shine = max(wet, 0.6 * skin.crust);
  if (shine > 0.0) {
    vec3 m = normalize(mix(n, up, 0.9 * skin.film));
    float fresnel = 0.021 + 0.979 * pow(1.0 - clamp(dot(m, eye), 0.0, 1.0), 5.0);
    fresnel = mix(fresnel * 0.35, fresnel, skin.film);
    vec3 mirrored = reflect(-eye, m);
    float low = pow(1.0 - max(dot(mirrored, up), 0.0), 3.0);
    vec3 sky = uStarLight * skyAt(height, sine) / PI * (1.0 + 1.6 * low) + uNight * (0.6 + 1.4 * low);
    float power = mix(mix(18.0, 46.0, skin.damp), 900.0, skin.film);
    float glow = (power + 8.0) / 25.0;
    float star = pow(max(dot(normalize(eye + uStarDirection), m), 0.0), power) * glow;
    float lamp = pow(max(dot(normalize(eye + toLamp), m), 0.0), power * 0.5) * glow;
    vec3 warm = light.lamp / max(dot(n, toLamp), 0.12);
    result *= 1.0 - 0.8 * skin.film;
    result += shine * (fresnel * sky * mix(1.0, open, 0.7)
      + light.star / max(toStar, 0.08) * step(0.001, toStar) * star * 0.05
      + warm * lamp * 0.05 + light.colony * fresnel * 0.6);
  }
  // Single crystals flash. Each cell holds one, and it turns dark before it can flicker.
  float foot = footAt(p);
  float near = skin.sparkle * (1.0 - smoothstep(0.012, 0.05, foot));
  if (near > 0.0) {
    vec2 cell = floor(p.xz / 0.035);
    vec3 h = hash3(cell + 3.1);
    vec3 flake = normalize(up + vec3(h.x - 0.5, 0.0, h.y - 0.5) * 1.5);
    vec2 in_ = fract(p.xz / 0.035) - 0.2 - 0.6 * h.yz;
    float dot_ = smoothstep(0.17, 0.05, length(in_));
    float byStar = smoothstep(0.985, 0.998, dot(normalize(eye + uStarDirection), flake));
    float byLamp = smoothstep(0.975, 0.997, dot(normalize(eye + toLamp), flake));
    result += near * dot_ * (light.star * byStar * 2.2 + light.lamp * byLamp * 2.6) / PI;
  }
  return result;
}

/** Height up to which the ground lies against a wall here, in meters. */
float bankAt(vec3 p) {
  float blown = smoothstep(0.3, 1.5, uGrit.y) * uFeel.x;
  float high = 0.03 + 0.34 * uFeel.w * (1.0 - 0.45 * uFeet.x) + 0.16 * blown * (1.0 - uFeel.w) + 0.07 * uFeet.w;
  return high * (0.35 + 0.8 * texture(uNoise, p / 5.1).r + 0.5 * (texture(uNoise, p / 1.7).g - 0.5));
}
`;

/** Presses marks into the map of the ground around the target house. */
export const TRACE_VERTEX = /* glsl */ `
precision highp float;
uniform vec4 uTraceArea;
in vec2 corner;
in vec4 spot; // x, z, heading, half the width of its square
in vec4 form; // half its length, kind, depth, a number of its own
in vec2 size; // half the width and half the length of the mark
out vec2 vAt;
out vec2 vWorld;
flat out vec3 vForm;
flat out vec2 vSize;
flat out float vHeading;
void main() {
  float s = sin(spot.z);
  float c = cos(spot.z);
  vec2 p = corner * vec2(spot.w, form.x);
  vec2 world = spot.xy + vec2(c * p.x + s * p.y, -s * p.x + c * p.y);
  vAt = p;
  vWorld = world;
  vForm = form.yzw;
  vSize = size;
  vHeading = spot.z;
  gl_Position = vec4((world - uTraceArea.xy) / uTraceArea.z, 0.0, 1.0);
}
`;
/** Marks do not add up. The deepest one wins, so the blend keeps the largest value of each channel. */
export const TRACE_FRAGMENT = /* glsl */ `
precision highp float;
uniform vec4 uFeel;
uniform vec4 uFeet;
in vec2 vAt;
in vec2 vWorld;
flat in vec3 vForm;
flat in vec2 vSize;
flat in float vHeading;
layout(location = 0) out vec4 outColor;
float hash(vec2 p) {
  vec3 q = fract(vec3(p.xyx) * 0.1031);
  q += dot(q, q.yzx + 33.33);
  return fract((q.x + q.y) * q.z);
}
float soft(vec2 p) {
  vec2 i = floor(p);
  vec2 f = p - i;
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x), mix(hash(i + vec2(0.0, 1.0)), hash(i + 1.0), f.x), f.y);
}
float box(vec2 p, vec2 half_) {
  vec2 q = abs(p) - half_;
  return length(max(q, 0.0)) + min(max(q.x, q.y), 0.0);
}
void main() {
  float kind = vForm.x;
  float depth = vForm.y;
  float crumble = (soft(vWorld * 34.0) - 0.5) * 0.03 * (1.2 - uFeet.z);
  float deep = smoothstep(0.03, 0.15, depth);
  outColor = vec4(0.0);
  if (kind < 0.5) {
    // A sole: wide in front, narrow in the middle, with bars across it.
    float along = vAt.y / vSize.y;
    float waist = mix(1.0, 0.72, smoothstep(0.55, 0.05, abs(along + 0.18)) * (1.0 - deep));
    float d = length(vec2(vAt.x / waist, max(abs(vAt.y) - (vSize.y - vSize.x), 0.0))) - vSize.x + crumble;
    float edge = mix(0.02, 0.006, uFeet.z) + 0.12 * deep;
    float inside = smoothstep(edge * 0.5, -edge, d);
    float bars = smoothstep(0.25, 0.45, abs(fract(vAt.y / 0.037 + 0.1 * sin(vAt.x * 60.0)) - 0.5));
    float tread = bars * smoothstep(-0.004, -0.014, d) * smoothstep(0.35, 0.75, uFeet.z) * (1.0 - deep);
    float rim = smoothstep(0.045 + 0.1 * deep, 0.0, abs(d - 0.016 - 0.03 * deep)) * step(0.0, d + 0.01);
    outColor = vec4(depth * inside * (1.0 - 0.4 * tread), depth * rim * mix(0.3, 0.12, deep) * (1.0 - 0.6 * uFeet.x), 0.0, 0.0);
  } else if (kind < 1.5) {
    float ragged = (soft(vWorld * 1.7) - 0.5) * 0.5 + (soft(vWorld * 6.1) - 0.5) * 0.22;
    float d = length(vec2(vAt.x, max(abs(vAt.y) - vSize.y, 0.0))) + ragged * vSize.x;
    float inside = smoothstep(vSize.x * 1.5, vSize.x * 0.55, d);
    float bumpy = mix(0.75 + 0.5 * soft(vWorld * 5.0) * soft(vWorld * 11.0), 0.86 + 0.2 * soft(vWorld * 2.6), deep);
    float bank = smoothstep(vSize.x * 0.8, 0.0, abs(d - vSize.x * 1.55));
    outColor = vec4(depth * inside * bumpy, depth * bank * 0.3, inside, 0.0);
  } else if (kind < 2.5) {
    float wobble = (soft(vWorld * 0.6) - 0.5) * 0.12;
    float d = abs(abs(vAt.x + wobble) - 0.78) - 0.15 + crumble;
    float inside = smoothstep(0.03, -0.02, d) * step(abs(vAt.y), vSize.y + 0.05);
    float cleats = 0.65 + 0.35 * smoothstep(0.2, 0.4, abs(fract(vAt.y / 0.16 + abs(vAt.x)) - 0.5));
    outColor = vec4(depth * inside * cleats, 0.25 * depth * smoothstep(0.08, 0.0, abs(d - 0.05)), inside * 0.7, 0.0);
  } else {
    // Behind a wall the wind lets go of what it carries. In front of it, it digs.
    const vec2 WIND = vec2(0.36, 0.933);
    float s = sin(vHeading);
    float c = cos(vHeading);
    vec2 wind = vec2(c * WIND.x - s * WIND.y, s * WIND.x + c * WIND.y);
    float d = box(vAt, vSize) + (soft(vWorld * 0.7) - 0.5) * 0.9 + (soft(vWorld * 2.3) - 0.5) * 0.25;
    vec2 from = vAt - clamp(vAt, -vSize, vSize);
    float lee = dot(from, wind) / (length(from) + 0.5);
    float behind = smoothstep(-0.4, 0.8, lee);
    float reach = mix(0.45, 2.7, behind);
    float high = depth * mix(0.45, 1.0, behind) * exp(-max(d, 0.0) * max(d, 0.0) / (reach * reach));
    float dug = depth * 0.32 * smoothstep(0.1, -0.7, lee) * smoothstep(0.75, 0.0, abs(d - 1.5));
    outColor = vec4(dug, 0.0, 0.0, high * smoothstep(6.0, 4.5, d));
  }
}
`;
