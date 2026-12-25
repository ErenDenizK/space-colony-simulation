/**
 * What lies on the rock at a place, and how it looks.
 *
 * Three hands change it in turn, each in its own file: the land itself (`coverAt` here), whatever
 * stands or walks there (`settle` in `settled.ts`), and the sea (`wash` in `sea.ts`). Only then
 * does `coverColor` turn it into a color. So wet sand is dry sand made wet, and never a third kind.
 *
 * Rock never fades into sand. It has a relief of its own, loose ground lies on it, and a place
 * shows rock where the relief stands higher than the cover is deep. Far away, where a pixel holds
 * many such places, it shows the share of them.
 */

export const COVER = /* glsl */ `
uniform vec3 uRubble; // mean color of all layers of rock, for what has fallen from them
uniform float uDamp; // how wet the lowest ground is, from 0 to 1

struct Cover {
  float deep;   // meters of loose ground over the rock. Below 0, rock stands out
  float coarse; // 0 is dust or sand, 0.5 gravel, 1 blocks
  float damp;   // 0 is dry, 1 soaked
  float packed; // pressed by feet and wheels, from 0 to 1
};

/** What the land itself knows about a place, for its color. */
struct Land {
  float walls;  // 1 on a wall of rock, 0 on open ground
  float unsure; // meters of relief that the pixel is too coarse to resolve
  float stone;  // share of the pixel that single stones cover
  float shade;  // how light or dark those stones are
  float hard;   // how well the layer of rock at this height holds, from 0 to 1
  float bed;    // fine layers inside of it
};

/** How much of a pattern of one size a pixel of another size still resolves, from 0 to 1. */
float seen(float size, float foot) {
  return 1.0 - smoothstep(0.2, 0.75, foot / size);
}

/**
 * Broken rock, at most one piece per cell: its slope along x and z, the share of the pixel that it
 * covers, and its shade. A piece smaller than two pixels is left to the color of the ground.
 */
vec4 pieces(vec2 at, float cell, float share, float foot) {
  if (share <= 0.0 || foot > cell * 0.15) return vec4(0.0);
  vec2 home = floor(at / cell);
  vec3 h = hash3(home + cell * 1.7);
  if (h.z > share) return vec4(0.0);
  float radius = cell * mix(0.07, 0.3, h.x * h.x);
  float keep = smoothstep(1.0, 2.2, radius / foot);
  if (keep <= 0.0) return vec4(0.0);
  vec2 to = at - (home + mix(vec2(0.33), vec2(0.67), fract(h.xy * 7.7))) * cell;
  float turn = h.y * 6.28;
  vec2 x = vec2(cos(turn), sin(turn));
  vec2 q = vec2(dot(to, x), dot(to, vec2(-x.y, x.x)) * mix(1.0, 1.5, h.x)) / radius;
  // Between a ball and a box, because it broke along its cracks.
  vec2 a = abs(q);
  float d = mix(length(q), max(a.x + 0.3 * a.y, a.y), 0.6);
  float edge = foot / radius;
  float share_ = smoothstep(1.0 + edge, 1.0 - edge, d) * keep;
  // Flat on top, and steep only near its rim.
  vec2 side = (x * q.x + vec2(-x.y, x.x) * q.y) / max(length(q), 1e-3);
  return vec4(side * mix(0.15, 1.5, smoothstep(0.35, 0.95, d)), share_, fract(h.x * 13.7));
}

/**
 * What came down a slope lies in tongues and between rills that all run down it. The number fall stays
 * the same down the slope. Each flood leaves its load where it loses speed, so a tongue ends in a ragged
 * front, which the number front decides. From far away, tongues would look like hair, so only their mean
 * remains as apart goes to 0.
 */
float tongues(float coarse, float fall, float along, float front, float apart) {
  if (coarse <= 0.0) return 0.0;
  float load = texture(uNoise, vec3(fall * 1.7, 0.31, along)).r * 0.6 + front;
  return clamp(coarse * mix(0.8, mix(0.25, 1.35, smoothstep(0.42, 0.6, load + (coarse - 0.4) * 0.12)), apart), 0.0, 1.0);
}

/**
 * The land before anybody touches it. The vector lies has what the mesh knows: depth, coarseness,
 * and the number that stays the same down a slope. The vector thrown has what a crater dug up: how much
 * rock its wall shows, coarseness, and such a number again. Turns the normal to the steps of the rock.
 */
Cover coverAt(vec3 p, vec3 planet, vec3 up, vec3 eye, vec4 lies, vec3 thrown, float walls, float altitude, float foot,
  inout vec3 n, inout float open, out Land land) {
  Cover cover = Cover((mix(lies.x, 0.42, thrown.x) * 2.0 - 1.0) * 8.0, lies.y, 0.0, 0.0);
  land = Land(walls, 0.1, 0.0, 0.5, 0.5, 0.5);

  // Relief of the rock: ridges and hollows from 150 meters down to 2. Small patches seen from high
  // above would look like camouflage, so they give way to their mean long before they blur.
  vec4 broad = texture(uNoise, planet / 610.0);
  vec4 small = texture(uNoise, planet.zxy / 71.0);
  float wide = 1.0 - smoothstep(2.0, 9.0, foot);
  float fine = seen(6.0, foot);
  float stand = (broad.r - 0.5) * 2.0 * wide + (small.r - 0.5) * 2.2 * fine;
  land.unsure = 0.08 + 0.9 * (1.0 - wide) + 0.8 * (1.0 - fine);
  // Close by, single stones and cracks make every edge ragged.
  float crumbs = seen(1.2, foot);
  float crumb = crumbs > 0.0 ? (texture(uNoise, planet.yzx / 13.0).r - 0.5) * crumbs : 0.0;
  stand += crumb * 0.9;

  if (walls > 0.0) {
    // Layers differ in how well they hold. Hard ones stand as steps. Soft ones wear back into
    // slopes, and there lies what has fallen from above.
    float bend = (texture(uNoise, planet / 2300.0).g - 0.5) * 26.0;
    float height = altitude + bend;
    vec4 layer = texture(uStrata, vec2(height / uStrataHeight, 0.5));
    float above = texture(uStrata, vec2((height + 6.0) / uStrataHeight, 0.5)).a;
    // Straight up and down, the wall has the same ribs and gullies in all layers.
    vec3 below = normalize(planet) * uRadius;
    vec4 ribs = texture(uNoise, below / 420.0);
    // Layers break off in slabs, wide along the wall and thin across it.
    vec4 joints = texture(uNoise, below / 150.0 + vec3(0.3, 0.9, 0.3) * height / 44.0);
    // Along the wall, one layer holds here and has broken off there, over hundreds of meters.
    float held = texture(uNoise, below / 2600.0 + vec3(height / 90.0)).a;
    land.bed = texture(uNoise, vec3(height / 47.0, below.xz / 1900.0)).r;
    land.hard = layer.a + (held - 0.5) * 0.9 + (land.bed - 0.5) * 0.5 * seen(5.0, foot);
    float step_ = smoothstep(0.3, 0.6, land.hard);
    vec3 flat_ = up * dot(n, up);
    n = normalize(mix(n, normalize(flat_ + (n - flat_) * mix(0.55, 2.4, step_)), walls));
    // Water cuts a gully to a sharp line, so light turns there from one side to the other at once.
    float rib = abs(ribs.r - 0.5) * 2.0;
    float gully = smoothstep(0.3, 0.05, rib);
    cover.deep += walls * (mix(1.6, -1.8, step_) + 1.8 * gully - 1.2 * smoothstep(0.4, 0.9, rib));
    cover.coarse = mix(cover.coarse, clamp(0.4 + (above - layer.a) * 0.6 + 0.3 * gully, 0.0, 0.95), walls);
    float relief = (joints.r - 0.5) * 3.4 * fine + crumb * 2.0;
    stand = mix(stand, relief, walls);
    land.unsure = mix(land.unsure, 0.15 + 1.5 * (1.0 - fine), walls);
    // Read twice more, along the wall and up it. A slope taken from the triangles would show them,
    // and one taken from the pixels beside this one would break up into squares.
    float reach = max(3.0, foot);
    vec3 aside = cross(up, n);
    aside /= max(length(aside), 1e-3);
    vec3 upward = cross(n, aside);
    vec2 fall = abs(vec2(texture(uNoise, normalize(onPlanet(p + aside * reach)) * uRadius / 420.0).r,
      texture(uNoise, normalize(onPlanet(p + upward * reach)) * uRadius / 420.0).r) - 0.5) * 2.0 - rib;
    n = normalize(n - (aside * fall.x + upward * fall.y) * (8.0 * wide * walls / reach));
    // Joints break the rock into faces that look left and right, up and down.
    vec2 face = smoothstep(0.44, 0.56, joints.ga) - 0.5;
    n = normalize(n + (aside * face.x + upward * face.y) * (0.5 * fine * walls * step_));
    open *= 1.0 - walls * 0.35 * smoothstep(0.5, 0.0, rib);
  }

  // From the walls comes one load, and from a crater another. Whichever is coarser shows.
  float along = dot(planet, vec3(0.4, 0.5, 0.3)) / 2600.0;
  float front = broad.a * 0.25 + small.r * 0.15 * fine;
  float apart = (1.0 - walls) * wide;
  cover.coarse = max(tongues(cover.coarse, lies.z, along, front, apart), tongues(thrown.y, thrown.z, along, front, apart));
  cover.deep -= stand;
  // Water sinks into hollows and stays below a slope, where fine soil holds it.
  cover.damp = uDamp * (1.0 - walls) * smoothstep(0.5, 4.5, cover.deep) * smoothstep(0.62, 0.3, broad.g * 0.7 + small.g * 0.3);
  // Where the cover is thin, wind and frost bring up the stones below it.
  cover.coarse = max(cover.coarse, 0.5 * smoothstep(0.9, 0.0, cover.deep) * (1.0 - walls));
  if (cover.coarse > 0.02) {
    // A drawn stone has no height. Seen at a low angle it would be a dash, so only its color is left.
    // Whatever is wider than a step is a body of its own, and never drawn here.
    float share = smoothstep(0.1, 0.9, cover.coarse) * smoothstep(0.3, 0.6, dot(eye, n));
    vec4 one = pieces(p.xz, 3.1, share * 0.6, foot);
    vec4 little = pieces(p.xz + 3.0, 0.9, share, foot);
    if (little.z > one.z) one = little;
    land.stone = one.z;
    land.shade = one.w;
    // Only the part along the surface counts, so that the sum can never be nothing.
    vec3 lean = vec3(one.x, 0.0, one.y);
    n = normalize(n + (lean - n * dot(lean, n)) * one.z);
  }
  return cover;
}

/** Turns what lies there into a color. Loose is the ground where it lies deep. */
vec3 coverColor(Cover cover, Land land, vec3 planet, float altitude, float foot, vec3 loose) {
  float bare = smoothstep(land.unsure, -land.unsure, cover.deep);
  // Snow fills the gaps between small stones first.
  float gravel = smoothstep(0.15, 0.7, cover.coarse) * (1.0 - 0.6 * uFrost);
  // Between stones there is shade, so rubble is darker than the rock that it came from.
  vec3 color = mix(loose, uRubble * 0.66, 0.78 * gravel);
  color = mix(color, uRubble * mix(0.6, 1.02, land.shade), land.stone);
  if (bare > 0.0) {
    float bend = (texture(uNoise, planet / 2300.0).g - 0.5) * 26.0;
    vec3 rock = texture(uStrata, vec2((altitude + bend) / uStrataHeight, 0.5)).rgb;
    // From far away, single layers would flicker along the walls like stitches.
    rock = mix(rock, uRubble, mix(1.0, 0.2, seen(16.0, foot))) * mix(0.74, 1.1, land.bed);
    // Dust lies as a film on level rock. Only walls are swept clean.
    color = mix(color, mix(mix(rock, loose, 0.5), rock, land.walls), bare);
  }
  return color;
}
`;
