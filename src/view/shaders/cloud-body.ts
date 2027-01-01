/**
 * Clouds as bodies, for an eye below them. A trial behind the switch `Stage.hasCloudBodies`.
 *
 * The map of the weather says where a cloud is, as for the clouds without a body. Here it gets a skin of
 * lumps that differ with the height as well, a base with folds, and towers where it is thick. The eye sees
 * little more of it than that skin, so the march looks for the place where the ray meets it, and asks there
 * how much cloud lies toward the star. So each has a lit side, a dark one, and a rim that shines against
 * the star.
 *
 * It stands in `AIR_FRAGMENT`, after `marchCloud`. From above and from orbit, clouds are drawn as before.
 */
export const CLOUD_BODY = /* glsl */ `
uniform float uBodyTest;
bool T(float n) { return abs(uBodyTest - n) < 0.5; }
#define R (uBodyTest > 33.5)
uniform float uCloudBodies; // 1 where clouds are bodies for an eye on the ground, else 0

/** How much higher the layer is in which they stand than the flat one. Chosen by looking. */
const float BODY_TALL = 2.2;
/** How much denser they are, so that a skin is all that one sees. Chosen by looking. */
const float BODY_DENSE = 4.0;
/** How far lumps move the border, on the scale of \`cloudBorder\`. */
const float BODY_LUMPS = 0.9;
/** Widths of the noise that makes lumps, in meters: the largest, the next, and the finest. */
const vec3 BODY_SIZES = vec3(5200.0, 1500.0, 460.0);
/** Meters between samples from which on those two smaller ones are only their mean. */
const vec2 BODY_ENDS = vec2(600.0, 90.0);
/** How far inside of its skin tatters still thin a cloud. */
const float BODY_FRAY = 1.15;
#define BODY_STEPS 8
/** A step with cloud in it is cut in so many parts. */
#define BODY_PARTS 3
/** Looks at the skin, once its place is known to one part of a step. */
#define SKIN_LOOKS 2

float largeAt(vec3 from, float grain) {
  vec3 q = adrift(from);
  if (T(20.0)) return noiseLevel(q / 7800.0, log2(grain / 122.0)).b;
  if (T(22.0) || T(27.0)) { // no period: a second copy, turned and of another size
    vec3 w = vec3(0.36 * q.x + 0.48 * q.y - 0.8 * q.z, -0.8 * q.x + 0.6 * q.y, 0.48 * q.x + 0.64 * q.y + 0.6 * q.z);
    return 0.5 + 0.72 * (noiseLevel(q / 5200.0, log2(grain / 81.0)).b + noiseLevel(w / 7900.0, log2(grain / 123.0)).b - 1.0);
  }
  return noiseLevel(q / BODY_SIZES.x, log2(grain / 81.0)).b;
}
float bodyLayer() { return (uCloud.w - uCloud.z) * BODY_TALL; }

/** A place in that layer. All but \`from\` and \`height\` change slowly enough for a straight line between two steps. */
struct Inside {
  vec3 from;
  float height; // 0 at the bottom of the layer, 1 at its top
  float border; // see \`cloudBorder\`
  float uneven; // heaps and hollows of the weather
  float large; // the largest lump here, from 0 to 1
  float most; // above 0 if there can be cloud
};

/** \`grain\` is the distance between samples. What is finer would only flicker. */
Inside bodyAt(vec3 from, float grain) {
  Inside one;
  one.from = from;
  one.height = (length(from) - uRadius - uCloud.z) / bodyLayer();
  one.border = -1.0;
  one.uneven = 0.0;
  one.large = 0.5;
  one.most = min(1.0 - one.height, one.height + 0.1);
  if (one.most <= 0.0) return one;
  // The outline is the same at every height, or the bend would shear a cloud into leaves.
  vec3 level = normalize(from) * uRadius;
  vec2 bend = noiseLevel(adrift(level) / 14000.0, 0.0).rg - 0.5;
  float free = smoothstep(1200.0, 6000.0, length(from + uCenter));
  vec3 onSphere = normalize(level + vec3(bend.x, bend.y - bend.x, -bend.y) * 1500.0 * free) * uRadius;
  // Curls of the border are left to the lumps.
  float coarse = max(grain, 300.0);
  vec2 weather = cloudWeather(onSphere, coarse);
  one.uneven = weather.y;
  one.border = cloudBorder(onSphere, coarse, weather.x).x * stillClosed(from);
  one.most = min(one.most, one.border + 0.5 * BODY_LUMPS);
  if (one.most <= 0.0) return one;
  one.large = largeAt(from, grain);
  // With the largest lump known, most of the sky turns out to be empty. Border and lump count as straight
  // lines on the way to the next place, so nothing between two empty ones is missed.
  one.most = min(one.most, one.border + BODY_LUMPS * (0.62 * one.large - 0.31 + 0.19));
  return one;
}

Inside bodyBetween(Inside one, Inside other, float share, vec3 from) {
  Inside spot = one;
  spot.from = from;
  spot.height = (length(from) - uRadius - uCloud.z) / bodyLayer();
  spot.border = mix(one.border, other.border, share);
  spot.uneven = mix(one.uneven, other.uneven, share);
  spot.large = mix(one.large, other.large, share);
  return spot;
}

Inside bodyBent(Inside one, Inside mid, Inside other, float s, vec3 from) {
  Inside spot = bodyBetween(one, other, s, from);
  vec3 l = vec3(2.0 * (s - 0.5) * (s - 1.0), 4.0 * s * (1.0 - s), 2.0 * s * (s - 0.5));
  spot.border = dot(l, vec3(one.border, mid.border, other.border));
  spot.uneven = dot(l, vec3(one.uneven, mid.uneven, other.uneven));
  spot.large = dot(l, vec3(one.large, mid.large, other.large));
  return spot;
}

/** How far a place lies inside, from the outline, the base, and the top. As \`cloudSides\`. */
vec3 bodySides(Inside spot, float grain) {
  vec3 at = adrift(spot.from);
  // Lumps that far steps would meet by chance only would lie in the sky as rows of dots.
  float fine = grain < BODY_ENDS.x
    ? mix(noiseLevel(at / BODY_SIZES.y, log2(grain / 23.0)).b, 0.5, smoothstep(0.5, 1.0, grain / BODY_ENDS.x)) : 0.5;
  float finest = grain < BODY_ENDS.y ? noiseLevel(at / BODY_SIZES.z, log2(grain / 7.2)).a : 0.5;
  float lumps = 0.62 * spot.large + 0.27 * fine + 0.11 * finest - 0.5;
  float h = spot.height;
  float inside = spot.border + BODY_LUMPS * lumps * mix(0.6, 1.0, smoothstep(0.0, 0.5, h));
  float tall = 0.2 + 0.8 * smoothstep(0.0, 1.3, inside) * (0.75 + 0.25 * smoothstep(-1.0, 1.5, spot.uneven));
  // The base hangs lower where a cloud is thick, and in folds.
  float base = clamp(0.1 + 0.24 * (1.0 - smoothstep(-0.1, 0.8, inside)) - 0.24 * lumps, 0.0, 0.5);
  return vec3(inside * 2.6, (h - base) / 0.11, (tall - h) / 0.15);
}

/** Optical depth between a place in a body and the star. \`here\` is that place. */
float bodyShade(vec3 p, Inside here, float coarse) {
  float sum = 0.0;
  vec3 off = vec3(0.0);
  if (T(31.0) || T(33.0) || T(41.0)) {
    // What the straight line between two steps makes of this place, against what is really there.
    Inside own = bodyAt(p, max(bodyLayer() * 0.2, 240.0));
    off = vec3(here.border - own.border, here.uneven - own.uneven, here.large - own.large);
    if (T(33.0)) off.z = 0.0;
  }
  vec2 away = bodyLayer() * vec2(0.06, 0.2);
  vec2 span = bodyLayer() * vec2(0.12, 0.18);
  for (int k = 0; k < 2; k++) {
    // A shade is soft, so what is smaller than the way to it is left out.
    if (T(15.0) && k == 1) continue;
    if (T(16.0) && k == 0) continue;
    float grain = max(away[k], 240.0);
    if (T(10.0) || T(17.0)) grain = max(grain, coarse);
    vec3 from = p + uStarDirection * away[k];
    Inside spot;
    if (k == 0 || T(30.0)) {
      // So close by, the weather is the same. Only the lumps differ.
      spot = bodyBetween(here, here, 0.0, from);
      spot.large = largeAt(from, grain);
      spot.most = min(1.0 - spot.height, spot.height + 0.1);
      spot.large += off.z;
    } else { spot = bodyAt(from, grain); spot.border += off.x; spot.uneven += off.y; spot.large += off.z; if (T(31.0) || T(33.0) || T(41.0)) spot.most = min(1.0 - spot.height, spot.height + 0.1); }
    if (T(23.0)) spot.large = 0.5;
    if (T(28.0) || T(27.0)) { spot.height += 0.0; }
    if (spot.most > 0.0) sum += span[k] * smoothstep(T(38.0) ? -0.9 : 0.0, T(38.0) ? 1.6 : 1.0, least(bodySides(spot, grain)));
  }
  return sum * uCloud.y * BODY_DENSE;
}

/** As \`marchCloud\`, which says why border, base, and top count as straight lines between two samples. */
Cloud marchBody(vec3 from, vec3 ray, float t0, float t1, float cosine) {
  Cloud cloud;
  cloud.at = t0;
  cloud.light = vec3(0.0);
  cloud.kept = 1.0;
  if (t1 <= t0) return cloud;
  int steps = T(1.0) ? 96 : T(9.0) || T(37.0) ? 16 : BODY_STEPS;
  float dt = max((t1 - t0) / float(steps), T(1.0) ? 0.02 * bodyLayer() : T(9.0) || T(37.0) ? 0.14 * bodyLayer() : 0.27 * bodyLayer());
  if (T(12.0)) { t0 -= dt / 6.0; steps++; }
  if (T(13.0)) { t0 -= dt / 3.0; steps++; }
  if (T(4.0)) { t0 -= 0.5 * dt; steps++; }
  float grain = 0.6 * dt / float(BODY_PARTS);
  if (T(6.0)) grain = max(grain, 700.0); // fine lumps off everywhere, looks too
  bool plain = T(6.0);
  float phase = mix(lobe(0.72, cosine), lobe(-0.2, cosine), 0.35);
  float soft = mix(lobe(0.3, cosine), 1.0 / (4.0 * PI), 0.5);
  float sum = 0.0;
  float weight = 0.0;
  float comesIn = -1.0;
  float veiled = 1.0;
  float shade = -1.0;
  Inside next = bodyAt(from + ray * t0, dt);
  for (int i = 0; i < steps; i++) {
    float start = t0 + float(i) * dt;
    float span = min(dt, t1 - start);
    if (span <= 0.0) break;
    Inside last = next;
    next = bodyAt(from + ray * (start + span), dt);
    if (max(last.most, next.most) <= 0.0) continue;
    float whole = span / float(BODY_PARTS);
    Inside mid = last;
    bool bent = T(40.0) || T(41.0);
    if (bent) mid = bodyAt(from + ray * (start + 0.5 * span), dt);
    Inside far = last;
    vec3 after = bodySides(last, grain);
    for (int j = 0; j < BODY_PARTS; j++) {
      float begin = start + float(j) * whole;
      float part = whole;
      Inside near = far;
      vec3 before = after;
      far = next;
      if (j < BODY_PARTS - 1)
        { far = bodyBetween(last, next, float(j + 1) / float(BODY_PARTS), from + ray * (begin + part)); if (T(39.0) || T(42.0)) far = bodyAt(far.from, dt); if (bent) far = bodyBent(last, mid, next, float(j + 1) / float(BODY_PARTS), far.from); }
      if (T(7.0) || T(8.0) || T(17.0)) far.large = largeAt(far.from, grain);
      after = bodySides(far, grain);
      if (least(max(before, after)) <= 0.0) continue;
      vec3 end = after;
      if (least(before) < 0.0 && least(after) > 0.0) {
        // On a straight line between two samples the skin would lie a little wrong, by another bit in
        // each part, and rings would run around the cloud.
        vec2 at = vec2(0.0, 1.0);
        vec2 worth = vec2(least(before), least(after));
        vec3 outer = before;
        for (int k = 0; k < (T(11.0) ? 8 : T(36.0) ? 5 : SKIN_LOOKS); k++) {
          float m = mix(at.x, at.y, clamp(worth.x / (worth.x - worth.y), 0.15, 0.85));
          Inside there = bodyBetween(near, far, m, from + ray * (begin + m * part));
          if (T(32.0) || (R && !bent)) there = bodyAt(from + ray * (begin + m * part), dt);
          if (bent) there = bodyBent(last, mid, next, (float(j) + m) / float(BODY_PARTS), there.from);
          vec3 look = bodySides(there, T(2.0) || T(8.0) || T(11.0) ? grain : min(grain, 45.0));
          float v = least(look);
          if (v > 0.0) { at.y = m; worth.y = v; end = look; } else { at.x = m; worth.x = v; outer = look; }
        }
        float root = worth.x / (worth.x - worth.y);
        float skips = mix(at.x, at.y, root);
        before = max(mix(outer, end, root), 0.0);
        begin += skips * part;
        part *= 1.0 - skips;
      }
      vec3 slope = after - before;
      float enter = 0.0;
      float leave = 1.0;
      for (int k = 0; k < 3; k++) {
        if (before[k] < 0.0) enter = max(enter, -before[k] / slope[k]);
        else if (after[k] < 0.0) leave = min(leave, -before[k] / slope[k]);
      }
      if (leave <= enter) continue;
      vec3 half_ = before + slope * 0.5 * (enter + leave);
      float middle = least(half_);
      float share = 0.5 * (leave - enter)
        * (cloudMean(least(before + slope * enter), middle) + cloudMean(middle, least(before + slope * leave)));
      // A cloud right before the eye would hide everything at once, so it thins out there.
      float t = begin + 0.5 * (enter + leave) * part;
      float thick = share * uCloud.y * BODY_DENSE * part * smoothstep(0.0, 500.0, t);
      if (thick <= 1e-4) continue;
      t = begin + mix(enter, leave, 1.0 / (2.0 + thick)) * part;
      vec3 p = from + ray * t;
      float r = length(p);
      vec3 up = p / r;
      // Tatters are smaller than a step. They gnaw at the rim, or it would be a smooth white rope, and give
      // the skin its grain. Far away, and at a flat angle, they lie closer together than pixels do.
      float flat_ = max(abs(dot(ray, up)), 0.04);
      vec3 wisp = adrift(p);
      float near_ = 1.0 - smoothstep(6000.0, 16000.0, t);
      float finer = 0.5;
      if (near_ > 0.0) finer = 0.55 * textureLod(uNoise, wisp / 690.0, log2(max(t / (2900.0 * flat_), 1.0))).a
        + 0.45 * textureLod(uNoise, wisp / 210.0, log2(max(t / (900.0 * flat_), 1.0))).g;
      float gnawed = smoothstep(-0.1, BODY_FRAY, middle - 0.9 * (1.0 - finer) + 0.3);
      thick *= mix(1.0, gnawed, near_);
      if (thick <= 1e-4) continue;
      float kept = exp(-thick);
      float height = r - uRadius;
      float sine = dot(up, uStarDirection);
      float shows = cloud.kept * (1.0 - kept);
      // What is hardly seen takes its shade from its neighbor before it.
      if (R) { if (shade < 0.0 || (shows > 0.05 && !T(35.0))) { Inside mine; if (bent) mine = bodyBent(last, mid, next, (t - start) / span, p); else mine = bodyAt(p, T(39.0) ? grain : dt); shade = bodyShade(p, mine, dt); } } else if (shade < 0.0 || (shows > 0.05 && !T(14.0))) shade = T(3.0) ? 0.6 : bodyShade(p, bodyBetween(near, far, clamp((t - start - float(j) * whole) / whole, 0.0, 1.0), p), T(17.0) ? grain : dt);
      if (comesIn < 0.0) {
        // A star that stands low shines on a cloud through a gap far away, as in \`marchCloud\`.
        comesIn = 1.0;
        if (sine < 0.35) {
          float away = smoothstep(1000.0, 5000.0, sine > 0.0 ? 300.0 / max(sine, 0.03) : 10000.0 - 2.0 * sine * r);
          comesIn = mix(1.0, mix(0.12, 1.0, openFor(p)), away * smoothstep(0.35, 0.2, sine));
        }
        // The sheet of ice above throws its own soft shade.
        veiled = exp(-veilAt(p + uStarDirection * (uVeil.y - uCloud.w) / max(sine, 0.12)) * 0.85);
      }
      vec3 direct = uStarLight * starlightAt(height, sine);
      // Light that crossed the cloud once, light that bounced a few times, and what wanders through all of it.
      vec3 lit = direct * comesIn * veiled
        * (phase * exp(-shade) + 0.63 * soft * (0.88 * exp(-0.6 * shade) + 0.16 * exp(-0.07 * shade)))
        * mix(1.0, 0.72 + 0.56 * finer, near_);
      // How much cloud lies above this place, where 0 is its top.
      float over = max(half_.z, 0.0) * 0.15;
      vec3 sky = uStarLight * skyAt(height, sine) / PI;
      // What the ground and the water below send back.
      vec3 back = uStarLight * (starlightAt(height, sine) * max(sine, 0.0) + skyAt(height, sine)) / PI;
      // What hangs low in a fold sees the land all around. What lies between two folds sees only them.
      float folds = 0.5;
      float foot = log2(max(t / (1500.0 * flat_), 1.0));
      if (!T(5.0) && over < 0.9 && foot < 5.0 && shows > 0.02) {
        vec3 at = adrift(p);
        folds = 0.6 * noiseLevel(at / 2100.0, foot - 0.5).b + 0.4 * noiseLevel(at / 640.0, foot + 1.2).b;
      }
      float hollow = mix(1.0, 0.35 + 1.3 * smoothstep(0.28, 0.72, folds), 1.0 - smoothstep(0.0, 0.9, over));
      vec3 around = (sky * (0.1 + 0.5 * exp(-3.75 * over)) + back * 0.13 + uNight * 0.45) * hollow;
      // Lamps of the town shine into the clouds above it.
      vec3 gap = p - townAt;
      vec3 below = townLight * (TOWN_IN_CLOUD * uGlowBoost * 0.12) / (dot(gap, gap) + 250000.0);
      vec3 flash = uFlashColor.g > 0.0 ? flashWithin(p + uCenter, folds) : vec3(0.0);
      if (T(24.0)) { cloud.light += uStarLight * 0.03 * vec3(largeAt(p, 240.0)) * shows; } else
      if (T(25.0)) { cloud.light += uStarLight * 0.03 * vec3(step(0.5, fract(t / 5200.0)), 0.3, height > uCloud.z + 0.4 * bodyLayer() ? 1.0 : 0.0) * shows; } else
      if (T(26.0)) { cloud.light += uStarLight * 0.03 * vec3(exp(-shade)) * shows; } else
      if (T(18.0)) { float f = fract((t - t0) / whole); cloud.light += uStarLight * 0.03 * vec3(f, 0.2, 1.0 - f) * shows; } else
      cloud.light += uCloudColor.rgb * ((lit + around) * uShower.w + below + flash) * shows;
      sum += t * shows;
      weight += shows;
      cloud.kept *= kept;
      if (cloud.kept < 0.03) break;
    }
    if (cloud.kept < 0.03) break;
  }
  if (weight > 0.0) cloud.at = sum / weight;
  return cloud;
}

/**
 * The clouds that an eye below them sees. On its way up they change over to those without a body before it
 * comes among them, and only on that stretch are both drawn.
 */
Cloud cloudsOver(vec3 from, vec3 ray, float t0, float t1, float limit, float cosine) {
  float bodies = uCloudBodies * (1.0 - smoothstep(0.5, 0.85, (length(from) - uRadius) / uCloud.z));
  Cloud flat_;
  if (bodies < 1.0) flat_ = marchCloud(from, ray, t0, t1, cosine);
  if (bodies <= 0.0) return flat_;
  float top = min(min(sphere(from, ray, uRadius + uCloud.z + bodyLayer()).y, limit), t0 + 26000.0);
  Cloud body = marchBody(from, ray, t0, top, cosine);
  if (bodies >= 1.0) return body;
  float whole = mix(1.0 - flat_.kept, 1.0 - body.kept, bodies);
  if (whole > 0.0) body.at = mix(flat_.at * (1.0 - flat_.kept), body.at * (1.0 - body.kept), bodies) / whole;
  body.light = mix(flat_.light, body.light, bodies);
  body.kept = 1.0 - whole;
  return body;
}
`;
