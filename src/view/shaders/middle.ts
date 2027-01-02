import { CUT } from './cut.ts';

/** The one field that leads, for the maps of the floor and for the ground beyond them. */
const COVER_DEPTH = /* glsl */ `
${CUT}
uniform vec4 uMiddle; // shares of the open ground: rock, ridges of sand, nets over ice, small craters
uniform vec4 uSand; // color of grains that the wind keeps clean, and how far they differ from the ground

/**
 * How deep loose ground lies over the rock, as a number around 0. Wide forms lead, and each has
 * lobes of its own.
 */
float depthAt(vec2 at) {
  float broad = textureLod(uNoise, cutAt(at / 171.0 + 2.0), 1.0).r - 0.5;
  // Bent by slow waves and not by the noise itself, which would fold them like marbled paper.
  vec2 bent = at + 7.0 * vec2(sin(at.y / 31.0 + 1.4 * sin(at.x / 53.0)), sin(at.x / 37.0 + 1.6 * sin(at.y / 47.0)));
  float lobes = textureLod(uNoise, cutAt(bent / 47.0 + 9.0), 1.0).g - 0.5;
  return broad * 1.3 + lobes * 0.62;
}
/** Which depth a share of the land lies below. */
float depthOf(float share) { return share <= 0.0 ? -9.0 : (share - 0.5) * 1.15 - 0.1 * (0.5 - share); }
`;

/**
 * What the land shows between half a meter and ten meters: plates of rock that look out of the
 * ground, blocks that broke off them, ridges of sand, nets of cracks over ice, and small craters.
 * From a hill or from the air, this is what the eye reads, because grains and prints are gone there.
 *
 * One number leads: how deep loose ground lies over the rock. Where it is thin, plates and blocks
 * show. Where it is deep, sand lies in ridges. Most places are in between and stay quiet. How much
 * there is of each follows from the world, see `middle.ts`.
 *
 * Every function takes the width of a texel. What is finer than that fades to its mean, so the
 * ground keeps its tone from every height.
 */
export const MIDDLE = /* glsl */ `
uniform float uStanding; // see standing.ts
uniform vec4 uMiddleSize; // meters between ridges, across a net, across a plate; how much blocks are rounded
${COVER_DEPTH}
/** Three numbers from 0 to 1 that belong to a cell of this world. In whole numbers, so every machine
    gets the same. */
vec3 lotOf(vec2 cell, int salt) {
  uvec3 v = uvec3(ivec3(ivec2(cell), salt + int(uLots.x * 65536.0))) * 1664525u + 1013904223u;
  v.x += v.y * v.z; v.y += v.z * v.x; v.z += v.x * v.y;
  v ^= v >> 16u;
  v.x += v.y * v.z; v.y += v.z * v.x; v.z += v.x * v.y;
  return vec3(v >> 8u) / 16777216.0;
}
/** 1 for what a texel can show, 0 for what is finer. */
float resolves(float size, float texel) { return smoothstep(1.5, 4.0, size / texel); }

/** A net of cracks that never meet in a grid. */
struct Slab {
  float edge; // meters to the nearest crack
  vec2 to; // from the middle of the plate, in meters
  vec2 beyond; // the same for the plate on the other side of that crack
  vec3 lot;
  vec3 other; // the numbers of that plate
};
Slab slabAt(vec2 at, float size, int salt) {
  vec2 q = at / size;
  vec2 home = floor(q);
  vec2 first = vec2(9.0);
  vec2 second = vec2(9.0);
  vec2 cell = home;
  vec2 next = home;
  for (int y = -1; y <= 1; y++)
    for (int x = -1; x <= 1; x++) {
      vec2 one = home + vec2(x, y);
      vec2 to = q - one - 0.08 - 0.84 * lotOf(one, salt).xy;
      if (dot(to, to) < dot(first, first)) { second = first; next = cell; first = to; cell = one; }
      else if (dot(to, to) < dot(second, second)) { second = to; next = one; }
    }
  float edge = (dot(second, second) - dot(first, first)) / (2.0 * max(length(second - first), 1e-3));
  return Slab(edge * size, first * size, second * size, lotOf(cell, salt + 7), lotOf(next, salt + 7));
}

/**
 * How much people have cleared a place: with their feet on the ways and a few steps around them, and
 * in all, so also with machines. Those take rock and hollows away, and leave the sand as it was.
 */
vec2 yardAt(vec2 at) {
  if (settledShare(uSettledTown, at) <= 0.0) return vec2(0.0);
  Settled here = settledAt(at);
  float sum = here.packed;
  for (int i = 0; i < 6; i++) {
    float turn = 1.05 * float(i) + 0.3;
    sum += settledAt(at + mix(4.0, 9.0, float(i & 1)) * vec2(sin(turn), cos(turn))).packed;
  }
  float trodden = smoothstep(0.1, 1.6, sum);
  return vec2(trodden, max(trodden, here.leveled));
}

/** Turns a way across a net of plates, whose axes follow the joints of the rock, back into one on the ground. */
vec2 unbent(vec2 to) { return vec2(0.83, 0.56) * to.x + vec2(-0.56, 0.83) * to.y / 1.5; }
/** How high a plate stands, in meters, where the cover is thin by some depth. It lies in sheets: where the upper one is gone, the one below shows, a step lower. */
float plateTop(float thin, vec2 to, vec3 lot, float soft) {
  // A lone plate that hardly looks out would be an outline in the sand with nothing in it.
  return min(thin, 0.3) * 0.6 + min(thin, 0.0) * 0.9 + 0.22 * smoothstep(0.3 - soft, 0.3 + soft, thin + (lot.z - 0.5) * 0.22) + (lot.z - 0.62) * 0.26 + dot(to, lot.yz - 0.5) * 0.05;
}

struct Middle {
  float height; // meters
  float rock; // share of the place where bare rock shows
  float stone; // the same for blocks, and below 0 the shade beside them
  float sand; // share under clean sand
  float gravel; // share of coarse ground, from which the wind has taken the sand
  float tone; // how light a plate or a patch is, around 0
  float fresh; // bright ground that a young crater has brought up
  float deep; // how deep loose ground lies over the rock, around 0
};

/** Blocks of rock, at most one in a cell. Returns their height and their share, or their shade below 0. */
vec2 blocksAt(vec2 at, float cell, float share, float texel, int salt) {
  if (share <= 0.01 || resolves(cell * 0.24, texel) <= 0.0) return vec2(0.0);
  vec2 home = floor(at / cell);
  vec2 best = vec2(0.0);
  for (int y = -1; y <= 1; y++)
    for (int x = -1; x <= 1; x++) {
      vec2 one = home + vec2(x, y);
      vec3 lot = lotOf(one, salt);
      if (lot.z > share) continue;
      vec3 more = lotOf(one, salt + 3);
      // Twice as wide means a quarter as many.
      // Toward the edge of a field they become smaller before there are none.
      float radius = cell * 0.055 / sqrt(max(1.0 - 0.93 * more.x, 0.07)) * smoothstep(0.0, 0.35, 1.0 - lot.z / share);
      if (radius < 0.02) continue;
      vec2 to = at - (one + 0.12 + 0.76 * lot.xy) * cell;
      if (dot(to, to) > 6.0 * radius * radius) continue;
      float c = cos(more.y * 6.28);
      float s = sin(more.y * 6.28);
      vec2 own = vec2(c * to.x + s * to.y, (c * to.y - s * to.x) * (1.05 + 0.7 * more.z)) / radius;
      float corners = max(max(abs(own.x), abs(own.y)), abs(own.x) * 0.66 + abs(own.y) * 0.76 + 0.1);
      float ring = mix(corners, length(own), uMiddleSize.w);
      float keep = resolves(radius * 2.0, texel);
      float soft = 0.7 * texel / radius;
      float inside = smoothstep(1.0 + soft, 1.0 - soft - 0.12, ring) * keep;
      float top = radius * mix(0.45, 0.95, more.z) * (1.0 + 0.45 * own.x * (more.x - 0.5)) * mix(1.0, sqrt(max(1.0 - ring * ring, 0.0)), 0.35 + 0.6 * uMiddleSize.w);
      best.x = max(best.x, top * inside);
      best.y = inside > 0.5 * keep || best.y > 0.0 ? max(best.y, inside) : min(best.y, -0.8 * keep * smoothstep(1.7, 1.0, ring));
    }
  return best;
}

/**
 * Round hollows that small bodies have struck, at most one in a cell. Returns the height, the share of
 * sand in them, that of the rim, and how much bright ground from below lies there.
 */
vec4 pitsAt(vec2 at, float cell, float share, float filled, float ragged, float texel, int salt) {
  if (share <= 0.0 || resolves(cell * 0.3, texel) <= 0.0) return vec4(0.0);
  vec2 home = floor(at / cell - 0.5);
  vec4 sum = vec4(0.0);
  for (int y = 0; y <= 1; y++)
    for (int x = 0; x <= 1; x++) {
      vec2 one = home + vec2(x, y);
      vec3 lot = lotOf(one, salt);
      if (lot.z > share) continue;
      // Toward the edge of a swarm they grow faint, or that edge would cut through them.
      float there = smoothstep(0.0, 0.3, 1.0 - lot.z / share);
      vec3 more = lotOf(one, salt + 3);
      float radius = cell * 0.09 / sqrt(max(1.0 - 0.9 * more.x, 0.1));
      vec2 to = at - (one + 0.36 + 0.28 * lot.xy) * cell;
      float q = length(to) / radius;
      if (q > 4.5) continue;
      // Only the youngest are still bright. What they threw lies in a few torn rays, no two alike.
      float young = smoothstep(0.25, 0.0, more.y);
      float turn = atan(to.y, to.x);
      float ray = sin(turn + 40.0 * more.z) + 0.9 * sin(2.0 * turn + 40.0 * lot.x) + 0.8 * sin(5.0 * turn + 40.0 * lot.y)
        + 0.6 * sin(11.0 * turn + 90.0 * more.z) + 0.5 * sin(23.0 * turn + 90.0 * lot.x) + 9.0 * ragged;
      float reach = mix(3.2, 0.7, smoothstep(0.2, 2.6, ray));
      sum.w = max(sum.w, there * young * resolves(radius, texel) * (q < 1.0 ? 0.6 + 0.4 * q * q : exp(-(q - 1.0) * reach)));
      q += ragged;
      // Old ones have lost their rim, and sand has filled them to a flat floor.
      float fresh = there * (1.0 - more.y * more.y * 0.9);
      float full = filled * (0.35 + 0.65 * more.y);
      float bowl = -0.2 * (1.0 - q * q);
      float ring = 0.055 * exp(-(q - 1.0) * (q - 1.0) * (q < 1.0 ? 30.0 : 5.0));
      // Its floor stays a little hollow.
      float ground = q < 1.0 ? max(bowl, -0.2 * (1.0 - full) - 0.03 * (1.0 - q * q)) : 0.0;
      float keep = resolves(radius, texel);
      sum.x += keep * radius * fresh * (ground + ring);
      sum.y = max(sum.y, there * full * smoothstep(1.05, 0.6, q));
      sum.z = max(sum.z, fresh * smoothstep(2.4, 1.1, q) * smoothstep(0.85, 1.0, q));
    }
  return sum;
}

Middle middleOf(vec2 at, float texel, float sag, float coarse, vec2 yards) {
  float yard = yards.y;
  // Hollows of the land count for the tone alone. The map of the land knows heights only to a few
  // centimeters, and in relief those steps would show as a grid.
  float depth = depthAt(at);
  Middle m = Middle(0.0, 0.0, 0.0, 0.0, 0.0, 0.0, 0.0, depth + 1.4 * sag);
  vec4 rough = texture(uNoise, cutAt(at / 9.7));
  vec2 way = vec2(dot(at, uWind), dot(at, vec2(-uWind.y, uWind.x)));
  // Fresh snow lies over everything and leaves only soft forms.
  float powder = uFeel.w * (1.0 - uSnowFeel.x);

  // Rock comes through where the cover is thin. The highest plates look out first, so an outcrop
  // ends in single plates with sand between them, and never in a line.
  float share = uMiddle.x;
  float thin = depthOf(share) - depth;
  if (share > 0.0 && thin > -0.35) {
    vec2 bend = textureLod(uNoise, cutAt(at / 29.0 + 3.0), 2.5).rg - 0.5;
    vec2 bent = at + bend * 5.0;
    // Rock breaks along two directions, one of them more often.
    vec2 along = vec2(dot(bent, vec2(0.83, 0.56)), dot(bent, vec2(-0.56, 0.83)) * 1.5);
    Slab plate = slabAt(along, uMiddleSize.z, 11);
    Slab piece = slabAt(along, uMiddleSize.z * 0.36, 29);
    // Some plates have broken on, others are whole.
    float broken = smoothstep(0.55, 0.7, plate.lot.x);
    // Between two plates of different height, the edge is worn round.
    float ledge = 0.004 + 0.04 * texel;
    float worn = thin + (rough.b - 0.5) * 0.04;
    float sheet = smoothstep(0.3 - ledge, 0.3 + ledge, worn + (plate.lot.z - 0.5) * 0.22);
    float round_ = 0.05 + 1.3 * texel;
    // Near a yard, people have broken out whole plates and leveled the ground.
    float mine = plateTop(worn, plate.to, plate.lot, ledge) - (yard > 0.0 ? 1.2 * yardAt(at - unbent(plate.to)).y : 0.0);
    float next = plateTop(worn, plate.beyond, plate.other, ledge) - (yard > 0.0 ? 1.2 * yardAt(at - unbent(plate.beyond)).y : 0.0);
    float top = mix(next, mine, smoothstep(-round_, round_, plate.edge));
    top += (broken * (piece.lot.z - 0.6) * 0.1 + (rough.g - 0.5) * 0.05) * smoothstep(0.0, 2.0 * round_, min(plate.edge, piece.edge));
    // Cracks are open here and closed there. Wind has worn their edges round and filled most with sand.
    float ragged = (rough.b - 0.5) * 0.14;
    // Both sides of a crack agree about it.
    vec3 both = 0.5 * (plate.lot + plate.other);
    float wideAt = mix(0.03, 0.16, smoothstep(0.35, 0.9, rough.a) * both.y);
    // One that is narrower than the map can show would come out as a row of beads.
    float shown = max(wideAt, 0.8 * texel);
    float gap = max(mix(0.5, 1.0, wideAt / shown) * smoothstep(shown + 0.1 + 1.6 * texel, 0.5 * shown, plate.edge + ragged), broken * 0.8 * smoothstep(0.09 + 2.0 * texel, 0.02, piece.edge + ragged) * smoothstep(0.0, 2.0 * round_, plate.edge));
    // Most are full to the brim. Seen from above, a net of open ones looks like a drawing of rock.
    gap *= smoothstep(0.5, 0.85, rough.r + 0.35 * both.x);
    float soft = 0.03 + 0.2 * texel;
    float out_ = smoothstep(-soft, soft, top);
    float keep = resolves(uMiddleSize.z * 0.5, texel);
    // Low rock lies below a thin veil of sand, so an outcrop has no outline.
    // Where a storm lets dust fall on everything alike, a plate as pale as the sand would be a ghost
    // of one, with an edge and nothing in it.
    float veiled = mix(mix(0.3, 0.75, uSand.a), 1.0, smoothstep(0.0, 0.16, top + (rough.g - 0.5) * 0.12));
    m.rock = mix(smoothstep(-0.12, 0.3, thin * 0.7 - 0.05) * (1.0 - yard), out_ * veiled * (1.0 - 0.85 * gap), keep);
    // Sand has gathered at the foot of each step, here more and there less, and only a part of the
    // step is left. An edge that stays sharp all around would again look drawn.
    float step_ = max(next, 0.0) - max(mine, 0.0);
    float bank = max(step_, 0.0) * mix(0.35, 0.95, smoothstep(0.35, 0.65, rough.r)) * exp(-plate.edge / (0.18 + 2.2 * max(step_, 0.0)));
    m.height += keep * bank * (1.0 - 0.7 * powder);
    m.height += keep * out_ * max(top, 0.0) * mix(1.0 - gap * mix(0.06, 0.34, both.x * both.x), 0.08, powder);
    m.tone = keep * m.rock * ((plate.lot.y - 0.5) * 0.6 + broken * (piece.lot.y - 0.5) * 0.35 + 0.5 * sheet - 0.2);
  }

  // Around it, wind has carried the sand away and left what is too heavy. This ground is dark and
  // coarse, and its edge is drawn out along the wind.
  float wind = smoothstep(0.1, 0.45, uWindFeel.x) * (1.0 - smoothstep(0.1, 0.5, uFeel.z));
  if (wind > 0.0) {
    float streak = textureLod(uNoise, cutAt(way / vec2(97.0, 13.0) + 7.0), 0.5).r - 0.5;
    float swept = depthOf(share + 0.2) - depth + 0.3 * streak + 0.24 * (rough.r - 0.5) - 0.3 * yards.x;
    // Dark sand thins out in crumbs. With an even border it would look like a puddle.
    if (uSand.a > 0.0) swept += 0.3 * uSand.a * (texture(uNoise, cutAt(at / 5.3 + 23.0)).b - 0.5);
    m.gravel = wind * smoothstep(-0.13 - 0.1 * uSand.a, 0.17 + 0.1 * uSand.a, swept) * (1.0 - m.rock);
  }

  // Ground with ice in it shrinks in the cold and cracks into a net. Soil runs into the cracks, so
  // each becomes a trough between two low banks.
  if (uMiddle.z > 0.0) {
    float field = smoothstep(0.5, 0.75, textureLod(uNoise, cutAt(at / 260.0 + 11.0), 1.0).b + 0.4 * uMiddle.z) * (1.0 - m.rock) * (1.0 - yard);
    if (field > 0.0) {
      vec2 bent = at + (textureLod(uNoise, cutAt(at / 41.0 + 13.0), 2.0).rg - 0.5) * 9.0;
      float edge = slabAt(bent, uMiddleSize.y, 97).edge;
      float trough = exp(-edge * edge / mix(0.2, 0.9, powder));
      float bank = exp(-(edge - 1.05) * (edge - 1.05) / 0.3);
      m.height += field * uMiddle.z * resolves(1.0, texel) * (0.07 * bank - 0.17 * trough);
      // Dark grains in every crack would look like a net of ink.
      m.gravel = max(m.gravel, mix(0.8, 0.25, uSand.a) * field * trough * resolves(0.7, texel));
    }
  }

  // Where it rains, water has cut beds on its way through the land. They wind, and gravel lies in them.
  float rains = smoothstep(0.05, 0.35, uFeel.z);
  if (rains > 0.0) {
    float here = textureLod(uNoise, cutAt(at / 230.0 + 17.0), 1.5).g;
    vec2 fall = vec2(textureLod(uNoise, cutAt((at + vec2(3.0, 0.0)) / 230.0 + 17.0), 1.5).g, textureLod(uNoise, cutAt((at + vec2(0.0, 3.0)) / 230.0 + 17.0), 1.5).g) - here;
    float steep = length(fall) / 3.0;
    // Meters from the middle of the bed.
    float aside = abs(here - 0.5) / max(steep, 1e-3) + (rough.r - 0.5) * 1.6;
    float runs = smoothstep(0.4, 0.62, textureLod(uNoise, cutAt(at / 390.0 + 19.0), 1.0).r) * smoothstep(0.004, 0.012, steep) * (1.0 - yard);
    float across = mix(1.3, 3.2, smoothstep(0.4, 0.9, textureLod(uNoise, cutAt(at / 390.0 + 19.0), 1.0).r));
    float bed = rains * runs * smoothstep(across, 0.45 * across, aside) * resolves(across, texel);
    float bank = rains * runs * smoothstep(across, 1.3 * across, aside) * smoothstep(2.6 * across, 1.5 * across, aside);
    m.height += 0.05 * bank - 0.24 * bed;
    m.gravel = max(m.gravel, bed);
    m.rock *= 1.0 - bed;
    m.tone *= 1.0 - bed;
  }

  // Snow without wind sinks together over what lies below it.
  if (powder > 0.0) m.height += powder * 0.32 * (textureLod(uNoise, cutAt(at / 37.0 + 23.0), 2.0).r - 0.5);

  // Craters of the size of a room. Under thin air the wind has filled them with sand.
  vec4 pit = vec4(0.0);
  if (uMiddle.w > 0.0) {
    float filled = smoothstep(0.1, 0.35, uWindFeel.x);
    // Without air they stay round.
    float crumbled = mix(0.05, 0.16, filled);
    // A large impact throws out many small stones, so craters come in swarms. A swarm is far wider
    // than any of them, or its edge would cut a ledge into their floors.
    float swarm = uMiddle.w * mix(0.35, 1.0, smoothstep(0.3, 0.7, textureLod(uNoise, cutAt(at / 410.0 + 29.0), 2.0).g));
    pit = pitsAt(at, 37.0, 0.75 * swarm, filled, (rough.r - 0.5) * crumbled, texel, 71) + pitsAt(at + 11.0, 14.0, 0.7 * swarm, filled, (rough.g - 0.5) * crumbled, texel, 83);
    if (filled < 1.0) pit += pitsAt(at + 23.0, 5.7, 0.8 * swarm * (1.0 - filled), filled, (rough.b - 0.5) * crumbled, texel, 89);
    // Wide ones are so old that only a shallow bowl is left.
    vec4 wide = pitsAt(at + 5.0, 96.0, 0.8 * swarm, filled, (rough.a - 0.5) * 0.04, texel, 101);
    pit.x += 0.25 * wide.x;
    m.height *= 1.0 - pit.y;
    m.rock *= 1.0 - pit.y;
    m.tone *= 1.0 - pit.y;
  }

  // Blocks lie where rock is near, most of them at the edge of an outcrop.
  float near = smoothstep(-0.42, -0.02, thin) * smoothstep(0.42, 0.05, thin);
  // Impacts have strewn others all over old, dry land, here a few and there none.
  float stray = 0.34 * uSand.a * smoothstep(0.35, 0.75, textureLod(uNoise, cutAt(at / 47.0 + 13.0), 1.0).g);
  float strewn = max(max(0.8 * near * step(0.001, share), stray), 0.7 * coarse) * (1.0 - pit.y) * (1.0 - yard);
  vec2 large = blocksAt(at, 6.3, strewn * 0.75, texel, 41);
  // The rim of a crater is narrower than the largest blocks, and would cut them into arcs.
  vec2 small = blocksAt(at, 2.3, max(strewn * 0.85, 0.5 * pit.z * (1.0 - yard)), texel, 53);
  // Closer by, blocks are bodies.
  float drawn = smoothstep(0.05, 0.08, texel);
  m.height += max(large.x, small.x) * drawn;
  m.stone = (max(large.y, small.y) > 0.0 ? max(large.y, small.y) : min(large.y, small.y)) * drawn;
  // Crumbs no wider than a hand lie all around an outcrop, and beside ways, where people have
  // thrown them off the lane.
  float aside = smoothstep(0.03, 0.2, yards.x) * smoothstep(0.95, 0.5, yards.x) * (1.0 - uFeel.w);
  float crumbs = max(max(0.95 * near * step(0.001, share), 1.6 * stray), max(0.35 * aside, 0.6 * pit.z)) * smoothstep(0.1, 0.5, rough.a + 0.3 * near) * (1.0 - pit.y);
  // The widest are two hands wide, and those may be bodies as well.
  vec2 crumb = blocksAt(at, 0.55, crumbs, texel, 61) * (uStanding > 0.5 ? drawn : 1.0);
  m.height += crumb.x;
  if (abs(crumb.y) > abs(m.stone)) m.stone = crumb.y;

  // Sand that the wind has left lies in ridges across it, many in a row.
  if (uMiddle.y > 0.0) {
    float size = uMiddleSize.x;
    vec4 bend = textureLod(uNoise, cutAt(way / (size * vec2(23.0, 17.0)) + 31.0), 1.5);
    float deep = depth + (bend.b - 0.5) * 0.3 - depthOf(1.0 - uMiddle.y) - 0.5 * yards.x;
    // Along its way a crest swings a little. One that is straight looks like a cut through the ground.
    float swing = textureLod(uNoise, vec3(way / (size * vec2(13.0, 4.6)), 0.27), 2.0).g - 0.5;
    float phase = way.x / size + (bend.r - 0.5) * 3.0 + 0.3 * swing;
    float f = fract(phase);
    // The side toward the wind is long. The crest is narrow, but grains roll off it, so its last part
    // is an arc that goes on from the slope without a bend.
    float ridge = f < 0.62 ? f / 0.62 : (1.0 - f) / 0.38;
    ridge = ridge < 0.86 ? ridge * ridge : 0.86 - 6.143 * (1.0 - ridge) * (1.0 - ridge);
    // Each crest has a length of its own and ends in a low tail.
    float crest = smoothstep(0.22, 0.6, textureLod(uNoise, cutAt(vec2((floor(phase) + 0.5) * 0.291, way.y / (size * 16.0))), 1.0).b);
    float lies = smoothstep(-0.12, 0.16, deep);
    float keep = resolves(size * 0.4, texel);
    // Rain beats them down.
    float high = lies * mix(0.25, 1.0, crest) * (1.0 - 0.65 * smoothstep(0.1, 0.4, uFeel.z));
    // In the trough between two of them, both have the same height.
    m.height += keep * size * 0.07 * (high * ridge - 0.2 * lies);
    pit *= 1.0 - lies;
    m.sand = clamp(lies * mix(0.6, smoothstep(0.0, 0.35, ridge * crest + 0.3 * lies), keep), 0.0, 1.0) * (1.0 - m.rock);
  }
  // Ridges of sand have buried whatever hollows were there.
  m.height += pit.x;
  m.fresh = pit.w * (1.0 - m.sand);
  m.sand = max(m.sand, pit.y);
  m.gravel *= 1.0 - m.sand;
  return m;
}
`;

/** Writes what the color of the ground needs into the second half of the maps of the floor. */
export const MIDDLE_SHADES = /* glsl */ `
/**
 * Four numbers for \`middleGround\`: the shares of rock, of gravel, and of clean sand, and how much
 * lighter or darker the place is. They are kept, because to find them takes about thirty reads.
 */
vec4 shadesAt(vec2 at, float texel, float sag, Settled shape, float buried) {
  vec2 yards = yardAt(at);
  Middle m = middleOf(at, texel, sag, shape.coarse, yards);
  float worn = shape.packed;
  float open = 1.0 - worn;
  float rock = m.rock * open * (1.0 - buried);
  vec4 rough = texture(uNoise, cutAt(at / 17.0 + 37.0));
  // No way is a ribbon of one tone. Feet stray from it and carry its dust along, and the ground
  // beside it is trodden here and there.
  float light = worn * ((rough.r - 0.5) * 0.5 + (rough.a - 0.5) * 0.25);
  light -= 0.22 * yards.x * smoothstep(0.35, 0.8, rough.g * 0.7 + 0.5 * yards.x) * open;
  light += 0.32 * m.fresh * open;
  // Deep ground holds the rain for long and stays dark. Over rock it dries first.
  light -= 0.3 * uFeel.z * smoothstep(-0.35, 0.4, m.deep + 0.25 * (rough.b - 0.5)) * (1.0 - rock);
  // Dust lies as a thin film on level rock, here more and there less.
  float thinly = texture(uNoise, cutAt(at / 3.9 + 41.0)).a - 0.5;
  light += rock * (0.6 * m.tone + 0.34 * thinly);
  return vec4(rock, m.gravel * open, m.sand * open, light);
}
`;

/** What differs in color. The relief of the same things belongs to the map of heights. */
export const MIDDLE_GROUND = /* glsl */ `
${COVER_DEPTH}
uniform vec3 uRubble; // mean color of all layers of rock, for what has fallen from them

/** The same numbers beyond the maps, where a pixel is too wide for all but their means. */
vec4 meanShades(vec2 at) {
  float depth = depthAt(at);
  float wind = smoothstep(0.1, 0.45, uWindFeel.x) * (1.0 - smoothstep(0.1, 0.5, uFeel.z));
  float rock = uMiddle.x > 0.0 ? smoothstep(-0.12, 0.3, (depthOf(uMiddle.x) - depth) * 0.7 - 0.05) : 0.0;
  float sand = uMiddle.y > 0.0 ? 0.6 * smoothstep(-0.12, 0.16, depth - depthOf(1.0 - uMiddle.y)) * (1.0 - rock) : 0.0;
  float gravel = wind * smoothstep(-0.13, 0.17, depthOf(uMiddle.x + 0.2) - depth) * (1.0 - rock) * (1.0 - sand);
  return vec4(rock, gravel, sand, 0.0);
}

/**
 * The mean of rock, gravel, and sand over the whole land, from the shares alone. From some kilometers
 * up, one patch is a crumb of a few pixels, and thousands of them look like camouflage.
 */
vec3 evenShades() {
  float wind = smoothstep(0.1, 0.45, uWindFeel.x) * (1.0 - smoothstep(0.1, 0.5, uFeel.z));
  // The integral of the soft edge in meanShades over all depths.
  float ramp = clamp((uMiddle.x + 0.095) / 0.571, 0.0, 1.0);
  float rock = uMiddle.x > 0.0 ? 0.571 * ramp * ramp * ramp * (1.0 - 0.5 * ramp) + max(uMiddle.x - 0.476, 0.0) : 0.0;
  float sand = 0.57 * uMiddle.y * (1.0 - rock);
  return vec3(rock, wind * max(min(uMiddle.x + 0.18, 1.0) - rock, 0.0) * (1.0 - sand), sand);
}

/**
 * Colors the ground at a place. The vector here is what the map of the floor keeps for this, see
 * \`shadesAt\`. The color rock is that of the layer at this height, so that plates on the plain
 * and a wall beside it are one rock.
 */
void middleGround(vec4 here, vec3 rock, inout vec3 color, float snow, float film, inout float loose) {
  // Below snow or water, none of it shows. Its relief is in the map of the floor.
  float dry = (1.0 - snow) * (1.0 - film);
  vec3 dust = color;
  // What neither rock nor dark sand covers is dust that has come to rest, and paler than the mean.
  color *= 1.0 + 0.15 * uSand.a * (1.0 - here.x) * (1.0 - here.y) * (1.0 - here.z) * dry;
  // What the wind has left lying is too heavy for it, and it has blown the dust out from between.
  color = mix(color, mix(uRubble * 0.66, uSand.rgb * 1.15, uSand.a), mix(0.42, 0.3, uSand.a) * here.y * dry);
  // Clean sand is pale, and dark where it rains. On a ridge, light and shade have to show its form. With
  // the color of basalt they cancelled each other, and what stood there looked like a stain.
  color = mix(color, mix(mix(uPatch, color, mix(0.4, 0.8, uSand.a)) * 1.12, color * 0.8, smoothstep(0.1, 0.4, uFeel.z)), here.z * dry);
  // Dust of the land has stained the rock, but one can still tell the two apart by their color.
  const vec3 LIGHT = vec3(0.21, 0.72, 0.07);
  vec3 tinted = mix(rock, dust * dot(rock, LIGHT) / max(dot(dust, LIGHT), 1e-4), 0.5);
  // Where rust flies, a plate that lies on the plain is no paler than the dust that comes down on it.
  tinted *= mix(1.0, min(1.0, 1.05 * dot(dust, LIGHT) / max(dot(tinted, LIGHT), 1e-4)), uSand.a);
  // Faces, and not their edges, set an outcrop apart from the ground.
  color = mix(color, mix(tinted, dust, 0.2), here.x * dry);
  color *= 1.0 + here.w * dry;
  loose *= 1.0 - here.x * dry;
}
`;
