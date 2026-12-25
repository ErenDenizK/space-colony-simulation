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
uniform float uStoneRound; // 1 where liquid has rounded the stones, 0 where they stay broken
uniform vec4 uPane; // its large window: place along the front, height in the world, half its width and height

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

float grayOf_(vec3 color) { return dot(color, vec3(0.3, 0.55, 0.15)); }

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
  float high; // height of the relief here, in meters
};
Skin skin = Skin(0.0, 0.0, 0.0, 0.0, 0.0, 0.0, 1.0, 1.0, 0.0);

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
/** A stone at a place, or its shade, or what the wind has laid down behind it. */
struct Stone {
  float high; // height above the ground, in meters. 0 beside the stone
  vec2 slope;
  float body; // 1 on the stone
  float foot; // 1 right beside it, where the ground is dark and damp
  float star; // light that passes beside it
  float lamp;
  float tail; // loose grains in its lee
  float luck; // a number of its own
};
/**
 * Stones that lie in finer ground, some deep and some shallow. Liquid rounds them, and where
 * nothing flows they keep their broken faces. Each one throws its own short shadow, because that
 * is what tells an eye that it lies there.
 */
Stone stonesAt(vec2 at, float cell, float share, float foot, float round_, vec3 toLamp) {
  Stone one = Stone(0.0, vec2(0.0), 0.0, 0.0, 1.0, 1.0, 0.0, 0.5);
  float keep = 1.0 - smoothstep(0.1, 0.3, foot / cell);
  if (keep <= 0.0 || share <= 0.0) return one;
  // Water and wind sort them. They crowd in some places and leave others bare.
  float crowd = share * smoothstep(-0.3, 0.32, wave(at / (cell * 11.0) + cell * 7.0).x) * 1.35;
  vec2 home = floor(at / cell);
  vec2 sunward = uStarDirection.xz / max(uStarDirection.y, 0.12);
  vec2 lampward = toLamp.xz / max(toLamp.y, 0.1);
  for (int y = -1; y <= 1; y++)
    for (int x = -1; x <= 1; x++) {
      vec2 place = home + vec2(x, y);
      vec3 h = hash3(place + cell * 31.0);
      if (h.z > crowd) continue;
      vec3 k = hash3(place + cell * 57.0 + 3.0);
      // Many small ones and few large ones.
      float radius = cell * mix(0.09, 0.47, k.x * k.x * k.x * 0.85 + 0.15 * k.y);
      vec2 to = at - (place + 0.3 + 0.4 * h.xy) * cell;
      float turn = k.z * 6.2832;
      mat2 r = mat2(cos(turn), -sin(turn), sin(turn), cos(turn));
      float long_ = mix(1.0, 1.75, k.y);
      vec2 q = r * to / radius * vec2(1.0, long_);
      float tall = radius * mix(0.35, 0.8, h.x) * mix(1.25, 0.8, round_);
      float d = length(q);
      vec2 way = q / max(d, 1e-3);
      if (round_ < 0.5) {
        // Broken rock: a few flat faces that meet in worn edges.
        float flat_ = 0.0;
        vec2 toward = way;
        for (int i = 0; i < 5; i++) {
          float angle = float(i) * 1.2566 + 0.34 * sin(k.x * 40.0 + float(i) * 2.1);
          vec2 face = vec2(cos(angle), sin(angle));
          float past = dot(q, face) / mix(0.74, 0.95, fract(k.y * 7.0 + float(i) * 0.37));
          if (past > flat_) { flat_ = past; toward = face; }
        }
        d = mix(d, flat_, 0.75);
        way = normalize(mix(way, toward, 0.8));
      }
      way = (way * vec2(1.0, long_)) * r;
      if (d < 1.0) {
        vec2 tilt = vec2(k.z - 0.5, k.x - 0.5) * 0.5 * (1.0 - round_);
        float up = sqrt(1.0 - d * d) + dot(q, tilt) * (1.0 - d);
        float high = tall * up;
        if (high > one.high) {
          one.high = high;
          vec2 lean_ = -way * d / max(up, 0.5) * 0.8 + tilt * r;
          one.slope = lean_ * mix(1.3, 0.8, round_);
          one.body = keep;
          one.luck = k.y;
        }
      }
      one.foot = max(one.foot, keep * smoothstep(1.4, 1.0, d) * smoothstep(0.012, 0.04, radius));
      // The point lies in the shade if a stone stands between it and the light.
      vec2 reach = sunward * tall;
      float along = clamp(dot(-to, reach) / max(dot(reach, reach), 1e-6), 0.0, 1.0);
      float beside = length(to + reach * along) / (radius * mix(0.8, 0.35, along));
      one.star = min(one.star, 1.0 - keep * smoothstep(1.1, 0.75, beside) * step(1.0, d));
      reach = lampward * tall;
      along = clamp(dot(-to, reach) / max(dot(reach, reach), 1e-6), 0.0, 1.0);
      beside = length(to + reach * along) / (radius * mix(0.8, 0.35, along));
      one.lamp = min(one.lamp, 1.0 - keep * smoothstep(1.1, 0.75, beside) * step(1.0, d));
      vec2 behind = vec2(dot(to, WIND), dot(to, vec2(-WIND.y, WIND.x))) / radius;
      one.tail = max(one.tail, keep * smoothstep(-0.2, 0.8, behind.x) * smoothstep(5.5, 1.0, behind.x)
        * smoothstep(1.05 - 0.13 * behind.x, 0.2, abs(behind.y)));
    }
  return one;
}

/** Small craters of one size. Height and slope: a bowl, and the rim that it threw up. */
vec3 bowls(vec2 at, float cell, float share, float foot) {
  float keep = 1.0 - smoothstep(0.06, 0.2, foot / cell);
  if (keep <= 0.0) return vec3(0.0);
  vec2 home = floor(at / cell);
  vec3 sum = vec3(0.0);
  for (int i = 0; i < 4; i++) {
    vec2 place = floor(at / cell - 0.5) + vec2(i & 1, i >> 1);
    vec3 h = hash3(place + cell * 11.0);
    if (h.z > share) continue;
    float luck = h.z / share;
    float radius = cell * mix(0.07, 0.36, luck * luck * h.x);
    vec2 to = at - (place + 0.5 + 0.28 * (h.xy - 0.5)) * cell;
    float q = length(to) / radius;
    if (q > 2.0) continue;
    // Old ones are worn down to a shallow dent.
    float fresh = mix(0.12, 1.0, pow(fract(h.x * 17.3 + h.y * 5.0), 2.0));
    float high = q < 1.0 ? q * q * 0.5 - 0.4 : 0.1 * pow(2.0 - q, 2.0);
    float rise = q < 1.0 ? q : -0.2 * (2.0 - q);
    sum += keep * fresh * vec3(high * radius * 0.42, to / max(length(to), 1e-4) * rise * 0.42);
  }
  return sum;
}

/**
 * Relief of open ground without marks, in meters, and its slope. \`foot\` is the width of a pixel
 * on the ground.
 */
float swell = 0.0; // height of the widest waves alone
vec3 relief(vec2 at, float foot, float trodden) {
  float crust = uFeet.x * uFeel.w;
  float powder = uFeel.w * (1.0 - uFeet.x);
  float air = step(1e-4, uGrit.y);
  float soil = 1.0 - uFeel.w;
  float left = 1.0 - 0.8 * trodden;
  // Large swells are the same for all, and powder snow has nothing else.
  vec3 sum = lumps(at, 23.0, 0.2, foot);
  swell = sum.x;
  sum += lumps(at, 7.1, 0.09, foot) + lumps(at, 2.3, 0.032 + 0.02 * powder, foot);
  // Soil breaks into crumbs of every size. Damp soil clumps, and dry sand runs smooth.
  float crumbs = left * soil * mix(0.45, 1.6, max(uFeel.z, uFeel.y)) * air;
  sum += lumps(at, 0.83, 0.011 * left * (0.35 + soil * air), foot) + lumps(at, 0.31, 0.009 * crumbs, foot)
    + lumps(at, 0.117, 0.0045 * crumbs, foot) + lumps(at, 0.043, 0.0018 * (crumbs + 0.3 * crust), foot);
  // Without air, stones of every size have hit the ground, and nothing has smoothed it since.
  if (air < 0.5) {
    sum += bowls(at, 9.7, 0.8, foot) + left * (bowls(at + 3.0, 3.1, 0.8, foot) + bowls(at + 7.0, 1.07, 0.75, foot)
      + bowls(at + 1.0, 0.37, 0.7, foot) + bowls(at + 5.0, 0.13, 0.7, foot)
      + lumps(at, 0.19, 0.0035, foot) + lumps(at, 0.031, 0.0011, foot));
  }
  // Wind lays loose grains into ripples that bend, fork, and die out in patches.
  float moved = smoothstep(0.7, 1.8, uGrit.y) * (1.0 - uFeel.z) * (1.0 - uFeel.z) * uFeel.x * soil * left;
  if (moved > 0.0 && uGrit.z > 0.0) {
    for (int i = 0; i < 2; i++) {
      float size = uGrit.z * (i == 0 ? 1.35 : 13.0);
      float keep = moved * (1.0 - smoothstep(0.1, 0.34, foot / size));
      if (keep <= 0.0) continue;
      vec3 bend = wave(at / (size * 9.0)) + 0.35 * wave(at / (size * 3.1) + 5.0);
      vec3 patch_ = wave(at / (size * 23.0) + 9.0);
      float phase = (dot(at, WIND) / size + bend.x * 2.4) * 6.2832;
      float slope = cos(phase + 0.45 * sin(phase));
      float high = size * (i == 0 ? 0.075 : 0.03) * smoothstep(-0.35, 0.15, patch_.x) * keep;
      sum += high * vec3(sin(phase), (WIND * 6.2832 / size + bend.yz * 2.4 * 6.2832 / (size * 9.0)) * slope);
    }
  }
  // Powder drifts into soft low waves across the wind.
  if (powder > 0.0 && air > 0.5) {
    vec2 across = vec2(-WIND.y, WIND.x);
    for (int i = 0; i < 2; i++) {
      vec2 size = i == 0 ? vec2(1.5, 6.5) : vec2(0.5, 1.9);
      float keep = powder * left * (1.0 - smoothstep(0.1, 0.45, foot / size.x)) * smoothstep(0.05, 0.5, uGrit.y);
      if (keep <= 0.0) continue;
      vec2 q = vec2(dot(at, WIND), dot(at, across)) / size + float(i) * 5.0;
      vec3 w = wave(q + vec2(0.4 * wave(q).x, 0.0));
      sum += keep * (i == 0 ? 0.075 : 0.017) * vec3(w.x, w.y / size.x * WIND + w.z / size.y * across);
    }
  }
  // Wind carves hard snow into long low ridges. Their noses stand steep against it, and their
  // backs run out in its lee. Between them lies the older crust, rough as a file.
  if (crust > 0.0) {
    vec2 across = vec2(-WIND.y, WIND.x);
    for (int i = 0; i < 2; i++) {
      vec2 size = i == 0 ? vec2(3.7, 1.05) : vec2(1.3, 0.42);
      float keep = crust * left * (1.0 - smoothstep(0.08, 0.4, foot / size.y));
      if (keep <= 0.0) continue;
      vec2 q = vec2(dot(at, WIND), dot(at, across)) / size;
      q += (wave(q * 0.6 + 4.0).x) * vec2(0.9, 0.5);
      float first = wave(q + float(i) * 9.0).x;
      // Shifted by its own height, a wave leans over.
      vec3 w = wave(q + vec2(0.55 * first, 0.0) + float(i) * 9.0);
      float t = clamp((w.x + 0.16) / 0.42, 0.0, 1.0);
      float rise = 6.0 * t * (1.0 - t) / 0.42;
      float high = keep * (i == 0 ? 0.085 : 0.024);
      sum += high * vec3(t * t * (3.0 - 2.0 * t), rise * (w.y / size.x * WIND + w.z / size.y * across));
    }
    sum += crust * left * (lumps(at, 0.09, 0.004, foot) + lumps(at, 0.21, 0.006, foot));
  }
  return sum;
}

/** Width of a pixel on level ground. Neighbors would tell it wrong at the rim of a hole. */
float footAt(vec3 p) {
  vec3 to = cameraPosition - p;
  float away = length(to);
  return away / uPixelsPerRadian / pow(clamp(to.y / away, 0.02, 1.0), 0.8);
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
  vec4 wide = texture(uNoise, vec3(at / 41.0, 0.21));
  vec4 fine = texture(uNoise, vec3(at / 7.3, 0.63));
  vec3 toLamp = uLampPosition.xyz - p;
  float air = step(1e-4, uGrit.y);
  float wet = uFeel.z;

  // Relief in the marks.
  vec2 slope = shape.yz;
  float high = shape.x;
  float cavity = clamp(-shape.x * 6.0, -0.3, 0.45) * (1.0 - smoothstep(0.02, 0.2, foot));
  float sunk = 0.0;
  if (marks > 0.0) {
    float e = uTraceArea.z / 1024.0 * exp2(uTraceBlur);
    float here = traceHeight(at);
    vec2 fall = vec2(traceHeight(at + vec2(e, 0.0)) - traceHeight(at - vec2(e, 0.0)),
      traceHeight(at + vec2(0.0, e)) - traceHeight(at - vec2(0.0, e))) / (2.0 * e);
    // A wall of snow or dust cannot stand steeper than its grains hold.
    fall *= min(1.0, 1.9 / max(length(fall), 1e-3));
    sunk = smoothstep(0.25, 0.8, mark.r / (uFeet.y + 0.002));
    slope = slope * (1.0 - 0.6 * smoothstep(0.0, uFeet.y * 0.6, mark.r)) + fall * marks;
    high += here * marks;
    cavity += smoothstep(0.0, 1.0, mark.r / (uFeet.y + 0.004)) * mix(0.3, 0.72, smoothstep(0.01, 0.15, uFeet.y));
    skin.shade = mix(1.0, traceShade(at, uStarDirection, here), marks);
    if (uLampPosition.w > 0.0) skin.lampShade = mix(1.0, traceShade(at, normalize(toLamp), here), marks);
  }

  // Beyond that map, ways between the houses are shallow troughs with a low bank on each side.
  if (worn > 0.02 && foot < 1.6) {
    float e = max(uWornArea.x / 512.0, foot);
    vec2 rise = vec2(wornAt(p + vec3(e, 0.0, 0.0)) - wornAt(p - vec3(e, 0.0, 0.0)),
      wornAt(p + vec3(0.0, 0.0, e)) - wornAt(p - vec3(0.0, 0.0, e))) / (2.0 * e);
    float deep_ = 0.03 + 0.9 * uFeet.y;
    float bank = 1.0 - 2.6 * smoothstep(0.12, 0.5, worn);
    slope += rise * deep_ * bank * 1.6 * (1.0 - marks);
    high -= deep_ * smoothstep(0.2, 0.7, worn) * (1.0 - marks);
    cavity += 0.35 * smoothstep(0.25, 0.7, worn) * (1.0 - marks);
  }

  // Stones of two sizes. Powder snow has buried them.
  Stone stone = stonesAt(at, 0.62, uGrit.x * (1.0 - 0.6 * trodden), foot, uStoneRound, toLamp);
  Stone small = stonesAt(at + 3.0, 0.19, uGrit.x * (1.0 - 0.8 * trodden), foot, uStoneRound, toLamp);
  float star = min(stone.star, small.star);
  float lamp = min(stone.lamp, small.lamp);
  float beside = max(stone.foot, small.foot);
  float tail = max(stone.tail, 0.7 * small.tail) * smoothstep(0.4, 1.2, uGrit.y) * (1.0 - wet);
  if (small.high > stone.high) stone = small;

  // Liquid finds its level. It stands in the lowest hollows and in every step, and the ground
  // around it is the darker the nearer it lies.
  float table = high - swell + (wide.r - 0.5) * 0.06 + (fine.g - 0.5) * 0.05 - 0.07 * sunk * wet - 0.02 * trodden * wet + 0.185 - 0.255 * wet;
  float soft = 0.003 + 0.012 * min(foot, 1.0);
  skin.film = smoothstep(soft, -soft, table) * smoothstep(0.1, 0.35, wet);
  skin.damp = clamp(wet * (0.75 + 1.1 * smoothstep(0.085, 0.0, table) + 0.35 * beside + 0.5 * mark.b), 0.0, 1.0);

  // Fallen snow lies where the wind lets go of it: in long tongues, in hollows, behind stones.
  // It has a thickness, so its edge catches the light.
  float little = uFeel.w * (1.0 - smoothstep(0.75, 0.95, uFeel.w));
  skin.snow = smoothstep(0.75, 0.95, uFeel.w);
  if (little > 0.0) {
    vec2 across = vec2(-WIND.y, WIND.x);
    vec2 q = vec2(dot(at, WIND) / 3.9, dot(at, across) / 1.5);
    vec3 one = wave(q + 2.0);
    vec3 two = wave(q * 2.7 + 7.0) * (1.0 - smoothstep(0.15, 0.5, foot));
    vec3 three = wave(q * 8.1 + 5.0) * (1.0 - smoothstep(0.05, 0.16, foot));
    float lie = 0.5 + 0.95 * one.x + 0.42 * two.x + 0.2 * three.x - 2.2 * shape.x + 0.45 * tail + 0.12 * sunk;
    float from = 0.5 + (0.5 - little) * 0.8;
    float t = clamp((lie - from) / 0.16, 0.0, 1.0);
    vec2 g = 0.95 * one.yz + 1.13 * two.yz + 1.62 * three.yz;
    vec2 edge = (g.x / 3.9 * WIND + g.y / 1.5 * across) * 6.0 * t * (1.0 - t) / 0.16;
    skin.snow = max(skin.snow, t * t * (3.0 - 2.0 * t) * smoothstep(0.0, 0.06, uFeel.w) * (1.0 - 0.7 * trodden));
    slope = mix(slope, slope * 0.35, skin.snow) + 0.022 * edge * (1.0 - smoothstep(0.05, 0.4, foot));
    high += 0.022 * skin.snow;
  }
  skin.crust = uFeet.x * skin.snow * (1.0 - 0.5 * mark.b);
  skin.powder = uFeet.w * (1.0 - air);
  skin.sparkle = max(skin.snow * (1.0 - 0.6 * uFeet.x), uGrit.w * (1.0 - wet));

  // Grains and crumbs. Hollows between crumbs are darker, and what the wind can lift is paler.
  float speck = hash1(floor(at / 0.012)) - 0.5;
  float open_ = (1.0 - skin.snow) * (1.0 - skin.film);
  float grainy = (1.0 - smoothstep(0.006, 0.03, foot)) * open_;
  color *= 1.0 + speck * 0.18 * grainy + (fine.a - 0.5) * 0.22 * (1.0 - skin.snow)
    + (wide.g - 0.5) * 0.16 * (1.0 - skin.snow);
  color *= mix(1.0, 1.12, tail * open_);

  float on = stone.body * step(1e-4, stone.high);
  skin.film *= 1.0 - on;
  // Dust has settled on stones as well, but their faces stand out from it.
  vec3 rock = mix(color, vec3(grayOf_(color)), 0.55) * mix(0.42, 1.15, stone.luck);
  color = mix(color, rock, on * mix(0.9, 0.55, uFeet.w));
  slope = mix(slope, stone.slope, on);
  float held = skin.damp * (1.0 - 0.35 * on);
  color *= mix(1.0, 0.25, held);
  color = mix(color, uFrostColor * mix(1.0, 0.9, uFeet.x), skin.snow * mix(0.93, 1.0, uFeel.w) * (1.0 - on * 0.8));
  // Broken crust and trodden snow turn gray, and a boot turns up the darker soil below dust.
  float turned = clamp(0.8 * mark.b + 0.7 * smoothstep(0.2, 0.9, mark.r / (uFeet.y + 0.002)), 0.0, 1.0);
  color *= mix(vec3(1.0), mix(vec3(0.7), vec3(0.8, 0.85, 0.92), skin.snow), turned * (1.0 - 0.6 * skin.damp));

  slope = mix(slope, vec2(0.0), skin.film) * close;
  n = normalize(n - vec3(slope.x, 0.0, slope.y));
  open *= 1.0 - clamp(cavity, -0.1, 0.8) * close * (1.0 - skin.film);
  open *= 1.0 - 0.35 * beside * (1.0 - on) * close;
  // Nothing under a wall sees much sky.
  open *= 1.0 - 0.6 * exp(-max(houseAway(at), 0.0) / 0.38);
  skin.shade *= mix(1.0, star, close);
  skin.lampShade *= mix(1.0, lamp, close);
  // Shadows of walls and roofs drape over the relief instead of running straight across it.
  float drape = clamp(high, -0.2, 0.2) * close * (1.0 - skin.film);
  leanStar = -vec3(uStarDirection.x, 0.0, uStarDirection.z) / max(uStarDirection.y, 0.1) * drape;
  leanLamp = -vec3(toLamp.x, 0.0, toLamp.z) / max(toLamp.y, 0.3) * drape;
  return color;
}

/** What still liquid shows of the house beside it: light in x, and how much of the sky it hides in y. */
vec2 houseMirrored(vec3 p, vec3 way, float rough) {
  if (uHouse.w <= 0.0) return vec2(0.0);
  float s = sin(uHouse.z);
  float c = cos(uHouse.z);
  vec2 to = p.xz - uHouse.xy;
  vec2 q = vec2(c * to.x - s * to.y, s * to.x + c * to.y);
  vec2 r = vec2(c * way.x - s * way.z, s * way.x + c * way.z);
  float front = uHouseSize.y * 0.5;
  if (r.y > -1e-3 || q.y < front) return vec2(0.0);
  float t = (front - q.y) / r.y;
  vec2 hit = vec2(q.x + r.x * t, p.y + way.y * t - uPane.y);
  float blur = 0.03 + rough * t;
  vec2 glass = smoothstep(blur, -blur, abs(hit - vec2(uPane.x, 0.0)) - uPane.zw);
  float thin = min(uPane.z / (uPane.z + blur), 1.0) * min(uPane.w / (uPane.w + blur), 1.0);
  float wall = smoothstep(blur + 1.2, -blur - 0.6, abs(hit.x) - uHouseSize.x * 0.5 - 1.2) * smoothstep(1.9 + blur, 1.5 - blur, hit.y);
  return vec2(glass.x * glass.y * thin, wall);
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
    // A breath of air is enough to make a mirror image waver.
    vec3 stir = wave(p.xz * 5.0) * 0.011 + wave(p.xz * vec2(13.0, 19.0)) * 0.006;
    vec3 m = normalize(mix(n, up + vec3(stir.y, 0.0, stir.z) * clamp(uGrit.y, 0.3, 1.5), 0.94 * skin.film));
    float fresnel = 0.021 + 0.979 * pow(1.0 - clamp(dot(m, eye), 0.0, 1.0), 5.0);
    fresnel = mix(fresnel * 0.4, fresnel, skin.film);
    vec3 mirrored = reflect(-eye, m);
    float low = pow(1.0 - max(dot(mirrored, up), 0.0), 3.0);
    vec3 sky = uStarLight * skyAt(height, sine) / PI * (1.0 + 1.6 * low) * mix(1.0, 0.5, uGaze.w) + uNight * (0.6 + 1.4 * low);
    vec2 house = houseMirrored(p, mirrored, mix(0.3, 0.012, skin.film));
    sky *= 1.0 - 0.9 * house.y;
    float power = mix(mix(18.0, 60.0, skin.damp), 900.0, skin.film);
    float glow = (power + 8.0) / 25.0;
    float star = pow(max(dot(normalize(eye + uStarDirection), m), 0.0), power) * glow;
    float lamp = pow(max(dot(normalize(eye + toLamp), m), 0.0), power * 0.5) * glow;
    vec3 warm = light.lamp / max(dot(n, toLamp), 0.12);
    result *= 1.0 - 0.85 * skin.film;
    result += shine * (fresnel * sky * mix(1.0, open, 0.7)
      + light.star / max(toStar, 0.08) * step(0.001, toStar) * star * 0.05
      + warm * lamp * 0.05 + light.colony * fresnel * 0.6
      + uWindowLight * vec3(0.8, 0.72, 0.6) * uLampPosition.w / 90.0 * house.x * fresnel * mix(1.6, 1.0, skin.film));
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
  float high = 0.09 + 0.3 * uFeel.w * (1.0 - 0.45 * uFeet.x) + 0.14 * blown * (1.0 - uFeel.w) + 0.08 * uFeet.w;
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
  } else if (kind > 3.5) {
    float d = box(vAt, vSize) + (soft(vWorld * 0.9) - 0.5) * 0.5 + (soft(vWorld * 3.7) - 0.5) * 0.2;
    float uneven = 0.6 + 0.8 * soft(vWorld * 1.9 + 3.0);
    outColor = vec4(0.0, 0.0, 0.0, depth * uneven * (1.0 - smoothstep(-0.1, 0.85, d)));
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
    float dug = depth * 0.26 * smoothstep(0.1, -0.7, lee) * smoothstep(0.35, 0.65, soft(vWorld * 0.31 + 9.0))
      * smoothstep(1.0, 0.0, abs(d - 1.6 + 1.6 * (soft(vWorld * 0.47) - 0.5)));
    outColor = vec4(dug, 0.0, 0.0, high * smoothstep(6.0, 4.5, d));
  }
}
`;
