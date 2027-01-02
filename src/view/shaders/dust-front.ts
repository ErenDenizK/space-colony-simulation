/**
 * The front of a dust storm as a body in the air. `dust-front.ts` says where it is and how large, and
 * `AIR_FRAGMENT` marches through it once for each ray, so it is the same thing from the street, from the
 * hill, and from space.
 */

/**
 * How much of the star a front takes from a place behind it. Goes with `AIR`. All that the star lights asks
 * this, and the programs of ground and things have no room for another uniform. So the numbers lie where
 * nobody else looks: in the alpha of the first texels of the tables of the air. See `FRONT_TEXELS`.
 */
const SHADE = /* glsl */ `
/** Share of the light of the star that gets past it. It does not know the billows, so no edge flickers. */
float pastFront(vec3 site) {
  float high = frontNumber(0);
  if (high <= 0.0) return 1.0;
  vec2 goes = vec2(frontNumber(1), frontNumber(2));
  float length_ = frontNumber(4);
  float halfWidth = frontNumber(5);
  float across = dot(site.xz, vec2(-goes.y, goes.x));
  float behind = high * frontNumber(3) - across * across / (2.4 * halfWidth) - dot(site.xz, goes);
  float up = length(site - uCenter) + uCenter.y;
  float toward = -dot(uStarDirection.xz, goes);
  // The far side of the planet has the same x and z, and no front.
  float wide = (1.0 - smoothstep(0.75, 1.0, abs(across) / halfWidth)) * step(uCenter.y, site.y);
  // Before it, a ray that runs toward it meets its leaning crest, and behind it, one that follows it meets its rear.
  float gap = behind < 0.0 ? max(-behind - frontNumber(7), 0.0) / max(toward, 0.04)
    : max(behind - 0.97 * length_, 0.0) / max(-toward, 0.04);
  float meets = up + gap * uStarDirection.y + gap * gap * (1.0 - uStarDirection.y * uStarDirection.y) / (2.0 * uRadius);
  float hides = wide * (1.0 - smoothstep(0.8 * high, 1.15 * high, meets));
  // The way that the ray has in it ends at its crest, or at its nose or rear.
  float room = (toward > 0.0 ? max(length_ - max(behind, 0.0), 0.0) : clamp(behind, 0.0, length_)) / max(abs(toward), 0.04);
  float deep = frontNumber(6) * min(max(1.15 * high - meets, 0.0) / max(uStarDirection.y, 0.05), room);
  return 1.0 - hides * (1.0 - exp(-0.6 * deep));
}
`;

/** The same for the programs of ground and things. */
export const FRONT_SHADE = /* glsl */ `
float frontNumber(int i) { return texelFetch(uAirTables, ivec2(i, 0), 0).a; }
${SHADE}`;

/** The same for the air, which asks at every step and has the numbers at hand. */
export const FRONT_SHADE_OF_AIR = /* glsl */ `
uniform vec4 uFront; // way that it goes, x and z; meters that its nose has come past the town; how far it has risen, or 0
uniform vec4 uFrontSize; // height, length, half its width, extinction per meter
uniform vec4 uFrontShape; // meters by which its crest leans forward, size of its billows, 1 where it runs along the ground as a river, and how much light of the sky gets into it
float frontNumber(int i) {
  return i == 0 ? uFrontSize.x * uFront.w : i < 3 ? uFront[i - 1] : i == 3 ? uFront.z / (uFrontSize.x * uFront.w)
    : i < 7 ? uFrontSize[i - 3] : uFrontShape.x;
}
${SHADE}`;

/** Marches through it. Needs `AIR`, `FRONT_SHADE_OF_AIR`, and `Cloud` and `sphere` of `AIR_FRAGMENT`. */
export const FRONT_BODY = /* glsl */ `
#define FRONT_STEPS 30
uniform vec4 uFrontTint; // color that its dust gives to light that wanders in it, and how far the tables of the air know already that the town lies under it
uniform vec4 uFrontSpark; // a flash in it, in its own space, and how bright it is
uniform vec3 uFrontSparkColor;

/** Meters behind its nose, to the side of its middle, and above the ground of the town. */
vec3 inFront(vec3 site) {
  float along = dot(site.xz, uFront.xy);
  // The far side of the planet has the same x and z. There, the front is out of reach.
  float across = dot(site.xz, vec2(-uFront.y, uFront.x)) + (site.y < uCenter.y ? 1e6 : 0.0);
  // It spreads from one place, so its nose bows.
  float nose = uFront.z - across * across / (2.4 * uFrontSize.z);
  return vec3(nose - along, across, length(site - uCenter) + uCenter.y);
}
/** A direction in the same space. */
vec3 towardFront(vec3 ray) {
  return vec3(-dot(ray.xz, uFront.xy), dot(ray.xz, vec2(-uFront.y, uFront.x)), ray.y);
}

/** How far a place lies inside of it, in meters, without billows: below 0 outside. */
float frontHull(vec3 at) {
  float high = uFrontSize.x * uFront.w;
  float size = uFrontSize.x;
  // It is highest right behind its nose.
  float sinks = mix(1.0, 0.8, smoothstep(1.2 * size, 5.0 * size, at.x));
  float top = high * sinks * (1.0 - smoothstep(0.7, 1.0, abs(at.y) / uFrontSize.z));
  float rises = clamp(at.z / size, 0.0, 1.0);
  float face = at.x + uFrontShape.x * rises * rises;
  // Wind drives the lowest dust ahead of the rest.
  face += 0.35 * size * exp(-max(at.z, 0.0) / (0.07 * size));
  // Its rear is as steep, or a low star behind it would find no face there, and nobody would see it go.
  float ends = min(face, uFrontSize.y - at.x - 0.3 * size * rises);
  float round_ = 0.42 * size;
  vec2 corner = max(round_ - vec2(ends, top - at.z), 0.0);
  return min(round_ - length(corner), min(ends, top - at.z));
}
/**
 * Billows, from about -0.6 to 0.4 of their size: round on the outside, with creases between them. They roll up
 * over the nose while it goes on, and its own way is the clock for that. \`pixel\` leaves out what is too fine.
 */
float frontBillows(vec3 at, float pixel, bool isFine) {
  float size = uFrontSize.x;
  vec3 q = vec3(at.x + 0.35 * uFront.z, at.y, at.z - 0.22 * uFront.z) / size;
  // The block holds six bulges of its third pattern along each side.
  float texels = pixel * 64.0 / size;
  float large = textureLod(uNoise, q / 5.2, log2(max(texels / 5.2, 1.0))).b;
  // From space its bulges are finer than hair, and what one sees are the swells of the whole body.
  if (uFar > 0.0) large = mix(large, 0.35 + 0.6 * textureLod(uNoise, q / vec3(31.0, 47.0, 31.0), 0.0).g, 0.7 * uFar);
  float sum = 0.62 * large;
  if (!isFine) return 0.38 - sum - 0.19;
  float middle = textureLod(uNoise, q / 1.9 + 0.37, log2(max(texels / 1.9, 1.0))).b;
  float small = textureLod(uNoise, q / 0.62 + 0.71, log2(max(texels / 0.62, 1.0))).b;
  return 0.38 - sum - 0.26 * middle - 0.12 * small;
}
/** Dust at a place, as a share of what it has in its middle, and how far inside that is. */
vec2 frontDust(vec3 at, float pixel, bool isFine) {
  float hull = frontHull(at);
  float size = uFrontShape.y;
  if (hull < -0.5 * size || hull > 1.4 * size) return vec2(step(0.0, hull), hull);
  float inside = hull + size * frontBillows(at, pixel, isFine);
  return vec2(smoothstep(0.0, 0.06 * uFrontSize.x, inside), inside);
}
/**
 * Sand that runs along the ground in streams. They lie along the wind, wind around each other, and leave
 * ground free between them, and the sky above them is clear. Gives
 * how much there is at the ground, and the height over which that falls to a third, and then the same for what hangs above it.
 */
vec4 riverDust(vec3 at, float pixel) {
  float size = uFrontSize.x;
  float bends = textureLod(uNoise, vec3(at.x + 0.5 * uFront.z, at.y, 0.0) / (190.0 * size), 0.0).g - 0.5;
  vec2 q = vec2(at.x + 1.7 * uFront.z, at.y + 46.0 * size * bends) / size;
  float level = log2(max(pixel * 64.0 / (26.0 * size), 1.0));
  float streams = textureLod(uNoise, vec3(q.x / 150.0, q.y / 26.0, 0.13), level).r;
  float fine = textureLod(uNoise, vec3(q.x / 34.0, q.y / 7.0, at.z / (2.5 * size) + 0.4), level + 1.9).g;
  // Tongues run ahead of it, and its rear breaks up into single ones.
  float comes = smoothstep(-26.0, 60.0, at.x / size + 90.0 * (streams - 0.5));
  float leaves = smoothstep(0.45, 1.0, at.x / uFrontSize.y);
  float thick = smoothstep(0.34 + 0.6 * leaves, 0.8 + 0.3 * leaves, 0.72 * streams + 0.28 * fine + 0.12);
  thick *= comes * (1.0 - smoothstep(0.75, 1.0, abs(at.y) / uFrontSize.z)) * uFront.w;
  // The first gusts throw it up, so its head stands over the roofs before the rest comes.
  float head = 1.0 + 1.3 * exp(-max(at.x, 0.0) / (34.0 * size));
  // Its top hardly changes from stream to stream, or each of them would stand there as a curtain.
  float low = size * (0.3 + 0.16 * bends) * head;
  // Above the streams hangs what is finer than sand: a long, low bank that one sees from far away.
  float swells = textureLod(uNoise, vec3(q.x / 420.0, at.y / (300.0 * size), at.z / (60.0 * size)), 0.0).r;
  float aloft = 0.14 * smoothstep(-9.0, 10.0, at.x / size + 14.0 * (streams - 0.5)) * (1.0 - smoothstep(-10.0, 9.0, (at.x - uFrontSize.y) / size + 14.0 * (fine - 0.5)));
  aloft *= (1.0 - smoothstep(0.75, 1.0, abs(at.y) / uFrontSize.z)) * uFront.w * (0.5 + swells);
  return vec4(thick * 2.6, low, aloft, size * (0.9 + 2.4 * swells * swells));
}

/** Mean of a layer over a step that leads from one height to another. */
float meanLies(float from, float to, float high) {
  float za = max(from, 0.0) / high;
  float zb = max(to, 0.0) / high;
  return abs(zb - za) < 0.02 ? exp(-0.5 * (za + zb)) : (exp(-za) - exp(-zb)) / (zb - za);
}

/** How much of the light from a flash gets through so many meters of dust and around the corner. */
vec3 sparkAt(vec3 at, float dust) {
  vec3 to = uFrontSpark.xyz - at;
  float reach = 0.34 * uFrontSize.x;
  float away = length(to) / reach;
  return uFrontSparkColor * uFrontSpark.w * exp(-1.25 * away) / (0.12 + away * away);
}

/** Height above the land, where a map of it is known. Sand runs over every rise and through every hollow. */
float overLand(vec3 site, float otherwise) {
  float bowed = -0.5 * dot(site.xz, site.xz) / uRadius;
  return uLayHalf > 0.0 && max(abs(site.x), abs(site.z)) < uLayHalf ? site.y - layAt(site.xz, bowed) : otherwise;
}

Cloud marchFront(vec3 from, vec3 ray, float t0, float t1, float cosine) {
  Cloud body;
  body.at = t0; body.light = vec3(0.0); body.kept = 1.0;
  float size = uFrontSize.x;
  bool runs = uFrontShape.z > 0.5;
  // The shell in which it stands. The town stands at its foot.
  float ground = -uCenter.y - uRadius;
  float most = runs ? 12.0 * size + 160.0 : size * uFront.w + 0.5 * uFrontShape.y;
  vec2 outer = sphere(from, ray, uRadius + ground + most + 1200.0 * uFar);
  if (outer.x > outer.y || outer.y <= t0) return body;
  float a = max(outer.x, t0);
  float b = min(outer.y, t1);
  // Deep below the ground of the town lies nothing of it that an eye could tell from the rest.
  vec2 inner = sphere(from, ray, uRadius + ground - 1.5 * size - 400.0);
  if (inner.x < inner.y && inner.x > a) b = min(b, inner.x);
  // Its nose and its rear cut the rest. Both bow a little, so some room is left.
  vec3 site = from + uCenter;
  float before = (runs ? 62.0 * size : 0.9 * size + uFrontShape.x + uFrontShape.y);
  float nose = uFront.z + before - dot(site.xz, uFront.xy);
  float goes = dot(ray.xz, uFront.xy);
  float meets = nose / (abs(goes) < 1e-4 ? 1e-4 : goes);
  if (goes > 0.0) b = min(b, nose > 0.0 ? meets : a);
  else if (nose < 0.0) a = max(a, meets);
  if (b <= a) return body;

  // Dust flows over hills. An eye far above sees where the ground lies below each ray, and takes that for the
  // height on which the dust stands. From the side, hills stand in it or before it.
  vec3 ends = from + ray * t1;
  float down = smoothstep(0.12, 0.45, -dot(ray, normalize(ends)));
  float lift = down * clamp(length(ends) - uRadius - ground, 0.0, 3000.0);
  vec3 way = towardFront(uStarDirection);
  float extinction = uFrontSize.w;
  float finest = runs ? 0.4 * size : 0.025 * size;
  float t = a;
  float last = a;
  float sum = 0.0;
  float weight = 0.0;
  // Grains throw light forward. What has met many of them comes from everywhere.
  float phase = mix(lobe(0.62, cosine), lobe(-0.15, cosine), 0.3);
  float wide = mix(lobe(0.25, cosine), 1.0 / (4.0 * PI), 0.5);
  for (int i = 0; i < FRONT_STEPS; i++) {
    if (t >= b || body.kept < 0.05) break;
    vec3 p = from + ray * t;
    vec3 at = inFront(p + uCenter) - vec3(0.0, 0.0, lift);
    if (runs) at.z = overLand(p + uCenter, at.z);
    float pixel = uAirFoot * t;
    vec2 dust;
    float runsOn = 0.0;
    if (runs) {
      // Sand lies lower than a step is long. So each step asks for it in its middle, and gets the mean over its
      // heights. A single look would draw each step as a ring around the eye.
      // With 30 of them, they also have to reach the horizon.
      runsOn = max(finest, 0.24 * t * (1.0 - down)) + max(at.z - 10.0 * size, 0.0) * 0.5;
      runsOn = min(min(runsOn, 0.35 * (t + 6.0)), b - t + 0.01);
      vec3 ahead = from + ray * (t + runsOn) + uCenter;
      vec3 next = inFront(ahead) - vec3(0.0, 0.0, lift);
      next.z = overLand(ahead, next.z);
      vec4 sand = riverDust(0.5 * (at + next), pixel);
      float below = sand.x * meanLies(at.z, next.z, sand.y);
      float above = sand.z * meanLies(at.z, next.z, sand.w);
      dust = vec2(below + above, mix(sand.y, sand.w, above / max(below + above, 1e-5)));
    } else dust = frontDust(at, pixel, true);
    // No rim is thinner than a step, or it would be cut into slices.
    float far = b - t;
    float stride = dust.y < 0.0 ? max(-dust.y * 0.7, max(finest, 0.0015 * t)) : max(max(finest, 0.35 * min(dust.y, 0.5 * size) + 0.05 * (t - last)), 0.45 / extinction);
    // Around an eye inside of it, the first meters count most.
    stride = min(stride, max(0.5 * (t + 6.0), 0.01 * size));
    stride = runs ? runsOn : min(stride, far + 0.01);
    if (dust.x > 0.001) {
      float foot = runs ? 1.0 : 1.0 + 0.35 * exp(-max(at.z, 0.0) / (0.09 * size));
      float thins = runs ? 1.0 : 1.0 - 0.35 * smoothstep(0.6, 1.0, at.x / uFrontSize.y);
      float lost = extinction * dust.x * foot * thins;
      // An eye in space gets used to the land, and sees sand on its way as a pale breath over it.
      if (runs) lost *= 1.0 + 2.0 * uFar;
      float gusts = 1.0;
      if (!runs) {
        // Nothing in a storm is even. Swaths of thicker dust lie along the wind and race through it.
        vec3 blows = vec3(at.x + 2.6 * uFront.z, at.y, at.z) / (size * vec3(1.5, 0.75, 0.5));
        gusts = textureLod(uNoise, blows, log2(max(pixel * 64.0 / size, 1.0))).g;
        // Whoever stands in it sees into its gaps, and some lamps come through there.
        lost *= mix(1.0, 0.34 + 1.0 * smoothstep(0.25, 0.85, gusts), uFrontTint.a);
        gusts = mix(0.72 + 0.56 * gusts, 0.3 + 1.4 * gusts, uFrontTint.a);
      }
      float keeps = exp(-lost * stride);
      float shows = body.kept * (1.0 - keeps);
      // How much of it lies between here and the star, and above.
      float shade = 0.0;
      float over = 0.0;
      if (runs) {
        shade = 0.5 * lost * dust.y / max(way.z, 0.08);
        over = 0.5 * lost * dust.y;
      } else {
        // A town that lies under it knows all of this from the tables of the air.
        if (uFrontTint.a < 0.95) {
          shade = frontDust(at + way * 0.05 * size, pixel, false).x * 0.1 * size * extinction
            + frontDust(at + way * 0.28 * size, pixel, false).x * 0.36 * size * extinction;
        }
        shade += 1.5 * extinction * max(frontHull(at + way * 0.75 * size), 0.0);
        shade *= 1.0 - uFrontTint.a;
        over = extinction * max(size * uFront.w * 0.9 - at.z, 0.0) * step(0.0, dust.y);
      }
      float height = max(length(p) - uRadius, 0.0);
      float sine = dot(p, uStarDirection) / length(p);
      vec3 direct = uStarLight * starlightAt(height, sine);
      // Light that wanders gets through far more dust than a beam.
      vec3 lit = direct * (phase * exp(-shade) + wide * (0.5 + 0.9 * uFrontShape.w) / (1.0 + 0.55 * shade + 0.05 * shade * shade));
      // The sky lights its crest and its outer side, and its foot hardly gets anything.
      float rises = clamp(at.z / max(size * uFront.w, 1.0), 0.0, 1.0);
      float creases = runs ? 1.0 : mix(0.35, 1.0, smoothstep(0.34 * uFrontShape.y, 0.0, dust.y));
      // A bulge is lit from above and dark below, where more of the body hangs over it.
      if (!runs && uFrontTint.a < 0.95) creases *= 1.0 / (1.0 + 2.2 * extinction * max(frontDust(at + vec3(0.0, 0.0, 0.11 * size), pixel, true).y, 0.0));
      float sees = 1.0 / (1.0 + 0.45 * over) * creases * (runs ? 1.0 : mix(0.45, 1.0, rises));
      // Around a town that lies under it, the light of the sky has come through its dust already.
      sees = mix(sees * uFrontShape.w, 0.07 + 0.11 * min(uFrontShape.w, 1.0), uFrontTint.a);
      vec3 sky = (uStarLight * skyAt(height, sine) / PI + uNight * 0.6) * 0.75 * sees;
      vec3 source = (lit * mix(1.0, 0.25, uFrontTint.a) + sky) * uFrontTint.rgb * gusts;
      // Light that falls out of doors and windows fills the dust around each house.
      vec2 lot = ((p + uCenter).xz - uPoolArea.xy) / max(uPoolArea.z, 1.0);
      if (uFrontTint.a > 0.0 && max(abs(lot.x), abs(lot.y)) < 1.0)
        source += uFrontTint.a * uFrontTint.rgb * uWindowLight * textureLod(uPools, lot * 0.5 + 0.5, 1.5).rgb * exp(-max(at.z, 0.0) / 7.0) / PI;
      if (uFrontSpark.w > 0.0) source += sparkAt(at, lost) * mix(vec3(1.0), uFrontTint.rgb, 0.35);
      body.light += shows * source;
      sum += shows * t;
      weight += shows;
      body.kept *= keeps;
    } else last = t;
    t += stride;
  }
  if (weight > 0.0) body.at = sum / weight;
  // What is left at the end is nothing, or the disc of the star would burn through any storm.
  body.kept = max(body.kept - 0.05, 0.0) / 0.95;
  return body;
}
`;
