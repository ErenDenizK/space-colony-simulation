/**
 * A frozen sea at its shore.
 *
 * Ice that lies on the beach is frozen to it and stands still. Ice that floats moves with every tide
 * and every long wave below it. So there is a step between the two, the ice foot, and a crack that
 * never heals. Farther out, wind pushes the ice until its thick parts run aground, and there it
 * breaks and piles up. Those heaps follow the depth of the water, and so they follow the coast.
 *
 * The floating sheet is made of plates, and what happens where two of them meet is drawn by lot. Some
 * push together and raise a low ridge of blocks. Some work against each other, so the crack between
 * them opens, and freezes again. The rest have healed. One side is always a little higher. From above,
 * longer fractures cross the whole sheet, some hundred meters to some kilometers apart.
 *
 * What a crack shows depends on how thick the ice is. See `sea-ice.ts`. Where it is thin, water
 * stands in the crack, and the weight of the snow pushes the sheet down, so water comes up and
 * soaks the snow beside it. Where the ice is kilometers thick, a crack is dry, and a wide one is a
 * trough between two broken walls.
 *
 * Wind lays the snow out in drifts, long and flat toward it and steep in their lee, and sweeps the
 * ice bare between them. Without wind, snow lies as it fell.
 *
 * Without air there is no wind and no water at the surface. Ice goes off into space there, grain by
 * grain, and leaves behind the dust that was in it. So an old sheet is as gray as the land, and only
 * its form tells what it is: level, with a net of cracks between shoulders that they have pushed up.
 * It shines blue where a crack is young, and at its rim, which lifts and breaks against the shore,
 * because the sheet grows a little each time a crack fills and freezes.
 */

import { CUT } from './cut.ts';

/** How ice begins: the ledge on the beach, and how much is heaped up where the water is shallow. Needs `at`, `sea`, and `step`. */
const RIM = /* glsl */ `  Ice ice = Ice(0.05, vec2(0.0), 0.0, 0.0, 0.0, 1e3, Plate(1e3, vec2(1.0, 0.0), 0.0, 0.0, 1e3, 0.0, 1e3, 0.0, vec2(1.0, 0.0), 1e3, 0.0, 0.0, 0.0));
  if (uIce.x <= 0.0) return ice;
  at += uShell.zw;
  float depth = max(-sea, 0.0);
  float wander = wanderAt(at);
  float way = -sea / max(uRun.w, 0.012);
  float ends = 6.0 + 3.0 * wander + 0.9 * sin(at.x * 0.23 + 2.0 * sin(at.y * 0.19)) + 0.25 * sin(at.x * 1.1 - at.y * 0.8);
  ice.ledge = smoothstep(ends + max(0.8, step), ends, way);
  ice.crack = abs(way - ends - 1.9 - 0.6 * sin(at.x * 0.17 + at.y * 0.13 + 1.5 * sin(at.x * 0.05)));
  // Where nothing lifts and lowers the sheet, it has grown onto the beach without a step.
  float foot = mix(0.08, 0.22 + 0.24 * uIce.y, uShell.y);
  ice.ledge *= 1.0 - uSheet.y;
  ice.lift = mix(0.05, foot, ice.ledge);
  ice.crack += 1e3 * uSheet.y;

  float bend = depth * (1.0 + 0.24 * wander);
  float first = (bend - 1.25) / 0.45;
  float second = (bend - 4.6) / 1.0;
  float heap = exp(-first * first) * (0.62 + 0.38 * wanderAt(at.yx * 0.7 + 90.0))
    + exp(-second * second) * smoothstep(-0.15, 0.6, wanderAt(at * 0.6 + 200.0));
  if (uSheet.y > 0.0) {
    // No tide has worn this rim, so it lies against the land itself.
    float rim = (way - 5.0 - 2.5 * wander) / (3.6 + 1.4 * wanderAt(at.yx * 0.9 + 40.0));
    heap = mix(heap, exp(-rim * rim) * smoothstep(-1.5, 1.5, way), uSheet.y);
    ice.lift += uSheet.y * uIce.y * 0.3 * exp(-max(way, 0.0) / 14.0) * smoothstep(0.0, 3.0, way);
  }
`;

/** Its shape. Needs `SURF`. */
export const ICE = /* glsl */ `
uniform vec4 uIce; // 1 where the sea at the town is frozen, height of the heaps in meters, how far cracks open in meters, time as a share of their breath
uniform vec2 uSheet; // how hard the wind pushes the ice, from 0 to 1; 1 where there is no air
uniform vec4 uShell; // 1 where a crack reaches the water, 0 where the ice is thicker; how much tides and waves work at it, from 0 to 1; where this world begins to draw its lots, in meters along x and z

vec3 lotOf(vec2 p) {
  vec3 q = fract(vec3(p.xyx) * vec3(0.1031, 0.1030, 0.0973));
  q += dot(q, q.yxz + 33.33);
  return fract((q.xxy + q.yzz) * q.zyx);
}

struct Plate {
  float d; // meters to the next plate
  vec2 way; // direction toward it
  float own; // a number by lot
  float other; // that of the next plate
  float crack; // meters to the nearest crack that works
  float lot; // its number by lot
  float ridge; // meters to the nearest line along which two floes press
  float press; // how hard they press there, from 0 to 1
  vec2 toRidge; // direction toward it
  float lead; // meters to the middle of the nearest crack that has opened wide and frozen over
  float half_; // half its width in meters
  float age; // how long ago, from 0 to 1
  float floe; // a number by lot for the whole floe
};

struct Ice {
  float lift; // height of its top above the still sea, in meters
  vec2 fall; // change of that height per meter
  float side; // 1 on a broken side, 0 on its top
  float heap; // how much of it is broken up here, from 0 to 1
  float ledge; // 1 on the part that is frozen to the beach
  float crack; // meters from the crack at its foot
  Plate plate;
};

/** From -1 to 1, so slow that a coast of some hundred meters has a few different stretches. */
float wanderAt(vec2 at) {
  return sin(at.x / 31.0 + 1.7 * sin(at.y / 47.0)) * sin(at.y / 27.0 + 1.3 * sin(at.x / 61.0));
}

/**
 * The floe that a plate belongs to. Ice under pressure breaks along two directions that meet at 48
 * degrees, and a later crack ends at an older one. So floes lie in slanting rows, each row cut
 * anew. Whole plates belong to a floe, or its sides would be straight.
 */
const vec2 ACROSS_ROWS = vec2(0.423, 0.906);
const vec2 ALONG_ROWS = vec2(-0.390, 0.921);
vec2 floeOf(vec2 cell) {
  float row = floor(dot(cell, ACROSS_ROWS) / 4.3 + 0.4 * sin(cell.x * 0.31 + 1.3 * sin(cell.y * 0.23)));
  float cut = lotOf(vec2(row, 3.0)).x * 3.0 + 0.4 * sin(cell.y * 0.37 + row);
  return vec2(row, floor(dot(cell, ALONG_ROWS) / 5.6 + cut));
}
/**
 * Where a floe has drifted, from 0 to 1 along x and z, and a number by lot. A row moves as one for the
 * most part, so what opens between two rows goes on past many floes.
 */
vec3 driftOf(vec2 floe) {
  vec3 own = lotOf(floe + 47.0);
  return vec3(mix(lotOf(vec2(floe.x, 71.0)).xy, own.xy, 0.3), own.z);
}
/** Where a place lies in its floe, about -0.5 to 0.5 across the rows and along them. */
vec2 withinFloe(vec2 q, vec2 floe) {
  float row = dot(q, ACROSS_ROWS) / 4.3 + 0.4 * sin(q.x * 0.31 + 1.3 * sin(q.y * 0.23)) - floe.x;
  float cut = lotOf(vec2(floe.x, 3.0)).x * 3.0 + 0.4 * sin(q.y * 0.37 + floe.x);
  return clamp(vec2(row, dot(q, ALONG_ROWS) / 5.6 + cut - floe.y) - 0.5, -0.6, 0.6);
}

/**
 * The plate that a place belongs to, and the nearest border of each kind. Each floe has drifted some
 * way of its own. Where the border lies across the way that two of them went apart, a lead has
 * opened, and where it lies along that way, one floe slid past the other and only a crack is left.
 * So leads run in steps, wide at one and narrow at the next, as real ones do. Each floe has turned a little
 * as well, so most leads are wedges and run out into a crack. Where two floes have come
 * closer, they have pressed up a ridge. Ice tears along its weak places, so no border is straight.
 */
Plate platesAt(vec2 at) {
  vec2 q = at + 2.6 * vec2(sin(at.y / 19.0 + 1.3 * sin(at.x / 31.0)), sin(at.x / 17.0 + 1.7 * sin(at.y / 37.0)))
    + 1.1 * vec2(sin(at.y / 8.3 + 1.6 * sin(at.x / 11.7)), sin(at.x / 7.1 + 1.9 * sin(at.y / 12.9)))
    + 0.5 * vec2(sin(at.y / 3.7 + 2.0 * sin(at.x / 6.1)), sin(at.x / 4.3 + 2.0 * sin(at.y / 5.3)))
    + 0.22 * vec2(sin(at.y / 0.83 + 2.3 * sin(at.x / 1.9)), sin(at.x / 0.97 + 2.1 * sin(at.y / 1.7)));
  q /= 28.0;
  vec2 home = floor(q);
  vec2 a = vec2(9.0);
  vec2 first = home;
  for (int y = -1; y <= 1; y++)
    for (int x = -1; x <= 1; x++) {
      vec2 cell = home + vec2(x, y);
      vec2 to = cell + 0.12 + 0.76 * lotOf(cell + 5.0).xy - q;
      if (dot(to, to) < dot(a, a)) { a = to; first = cell; }
    }
  Plate plate = Plate(1e3, vec2(1.0, 0.0), lotOf(first + 5.0).z, 0.0, 1e3, 0.0, 1e3, 0.0, vec2(1.0, 0.0), 1e3, 0.0, 0.0, 0.0);
  vec2 floe = floeOf(first);
  vec3 drifts = driftOf(floe);
  plate.floe = drifts.z;
  vec2 turned = withinFloe(q - 0.5, floe) * (fract(drifts.z * 7.0) - 0.5) * 1.1;
  for (int y = -1; y <= 1; y++)
    for (int x = -1; x <= 1; x++) {
      if (x == 0 && y == 0) continue;
      vec2 cell = first + vec2(x, y);
      vec3 lot = lotOf(cell + 5.0);
      vec2 b = cell + 0.12 + 0.76 * lot.xy - q;
      vec2 way = normalize(b - a);
      float d = max(dot(0.5 * (a + b), way), 0.0) * 28.0;
      if (d < plate.d) { plate.d = d; plate.way = way; plate.other = lot.z; }
      if (d > 19.6) continue;
      vec2 next = floeOf(cell);
      if (next == floe) continue;
      vec3 others = driftOf(next);
      // The border as a whole decides more than each of its pieces, or a lead would end at every corner.
      vec2 whole = next.x != floe.x ? ACROSS_ROWS * sign(next.x - floe.x) : ALONG_ROWS * sign(next.y - floe.y);
      // Wind that pushes the whole sheet closes more than it opens.
      float apart = 1.3 * dot(others.xy - drifts.xy, mix(whole, way, 0.3)) - 0.12 * uSheet.x
        + (next.x != floe.x ? turned.y : turned.x);
      if (apart < -0.2) {
        if (d < plate.ridge) { plate.ridge = d; plate.toRidge = way; plate.press = min(-1.6 * apart - 0.32, 1.0); }
        continue;
      }
      if (d < plate.crack) { plate.crack = d; plate.lot = fract(drifts.z + others.z); }
      // Many are narrow and few are wide.
      float half_ = 4.5 * apart * apart;
      if (apart > 0.12 && half_ - d > plate.half_ - plate.lead) {
        plate.lead = d;
        plate.half_ = half_;
        // What opened together froze together, so a lead keeps its color past some floes.
        plate.age = fract(lotOf(vec2(7.0 * min(floe.x, next.x) + floor(min(floe.y, next.y) / 3.0), 91.0)).x + 0.12 * (drifts.z + others.z));
      }
    }
  return plate;
}

/**
 * How far two floes have pushed up a ridge between them, from 0 to 1, and half its width in meters.
 * It is low in places, and never gone.
 */
vec2 ridgeAt(Plate plate, vec2 at) {
  float wide = (1.7 + 1.2 * plate.press + 1.4 * uSheet.x) * (1.0 + 0.5 * wanderAt(at * 2.3 + 11.0));
  float high = (0.75 + 0.25 * plate.press) * (0.62 + 0.38 * smoothstep(-0.45, 0.4, wanderAt(at * 1.6 + 150.0)));
  return vec2(exp(-plate.ridge * plate.ridge / (wide * wide)) * high, wide);
}

/**
 * Blocks of broken ice, lying as they fell: height of the highest one here, change of that height
 * along x and z, and how far inside of its edge the place lies, all in meters. A block is a piece of
 * the sheet, longer than wide, with an edge of its own, and what lies on another one hides it.
 */
vec4 heapedAt(vec2 at, float heap, float size, float seed) {
  vec2 q = at / size;
  vec2 home = floor(q);
  vec4 best = vec4(0.0);
  for (int y = -1; y <= 1; y++)
    for (int x = -1; x <= 1; x++) {
      vec2 cell = home + vec2(x, y);
      vec3 lot = lotOf(cell + seed);
      vec3 more = lotOf(cell + seed + 71.0);
      // Toward the rim of the heap they get smaller and fewer, and none of them fades away.
      float there = smoothstep(lot.z - 0.12, lot.z + 0.12, heap * 1.5);
      if (there <= 0.0) continue;
      vec2 to = q - cell - 0.12 - 0.76 * lot.xy;
      vec2 turn = normalize(more.xy - 0.5 + 1e-3);
      vec2 on = vec2(dot(to, turn), dot(to, vec2(-turn.y, turn.x)));
      vec2 reach = vec2(0.72, 0.45) * (0.55 + 0.6 * more.z) * there;
      vec2 edge = reach - abs(on);
      float corner = 0.72 * (reach.x + reach.y) - 0.7 * dot(abs(on), vec2(1.0, 0.8 + 0.4 * lot.x));
      float inside = min(min(edge.x, edge.y), corner) * size;
      if (inside <= 0.0) continue;
      float steep = fract(more.z * 7.31 + lot.z * 3.7);
      vec2 tilt = turn * (0.08 + 0.55 * steep * steep);
      float high = uIce.y * (0.25 + 0.75 * fract(lot.x * 9.7 + more.y)) * (0.3 + 0.7 * heap) + dot(tilt, to) * size;
      if (high > best.x) best = vec4(high, tilt, inside);
    }
  return best;
}

/** The ice over water of some depth. \`step\` is the size of the triangle or the pixel that asks. */
Ice iceAt(vec2 at, float sea, float step) {
${RIM}  if (uSheet.y < 0.5) {
    ice.plate = platesAt(at);
    // Of two neighbors, one floats a little higher.
    float middle = 0.5 * (ice.plate.own + ice.plate.other);
    ice.lift += (1.0 - ice.ledge) * 0.1 * mix(middle, ice.plate.own, smoothstep(0.0, 0.35, ice.plate.d));
    // What has frozen last is thin and floats low.
    ice.lift -= uShell.x * (1.0 - ice.ledge) * 0.06 * smoothstep(0.1, -0.1, ice.plate.lead - ice.plate.half_);
    vec2 ridge = ridgeAt(ice.plate, at);
    heap = max(heap, ridge.x);
    // Snow has filled the gaps between the blocks and lies against them on both sides.
    float slant = 0.3 / (ridge.y * ridge.y);
    float bank = 0.55 * uIce.y * exp(-ice.plate.ridge * ice.plate.ridge * slant) * (1.0 - ice.ledge);
    ice.lift += bank;
    ice.fall = ice.plate.toRidge * bank * 2.0 * ice.plate.ridge * slant;
    // Each tide works at the hinge between the ice on the land and the ice that floats, and breaks it.
    float hinge = ice.crack / (1.1 + 0.9 * uSheet.x);
    heap = max(heap, uShell.y * 0.72 * exp(-hinge * hinge) * smoothstep(-0.1, 0.5, wanderAt(at * 1.9 + 33.0)));
  }
  heap *= 1.0 - ice.ledge;
  if (heap < 0.02) return ice;
  heap = min(heap, 1.0);
  float seen = smoothstep(1.7, 0.7, step);
  float size = 1.5 + 0.9 * uIce.y;
  vec4 slab = heapedAt(at, heap, size, 17.0);
  if (step < 0.6) {
    // Between the large ones lie smaller ones.
    vec4 small = heapedAt(at + 0.31 * size, min(1.25 * heap, 1.0), 0.43 * size, 131.0);
    small.x *= 0.7;
    if (small.x > slab.x) slab = small;
  }
  float level = ice.lift;
  ice.lift = max(level, mix(level + uIce.y * heap * 0.32, max(slab.x, level), seen));
  float there = slab.x > level ? 1.0 : 0.0;
  ice.fall = mix(ice.fall, slab.yz, seen * there);
  ice.heap = mix(heap * 0.7, there, seen);
  ice.side = there * smoothstep(0.16 + step, 0.03, slab.w) * min(0.25 / max(step, 0.01), 1.0) * smoothstep(0.05, 0.3, slab.x - level) * seen;
  return ice;
}
`;

/** Its color. Needs `ICE` and everything that the ground has. */
export const ICE_LOOK = /* glsl */ `
${CUT}
// Whether anything smaller than some meters can be seen. Where the answer stands in the text, the card
// leaves out what depends on it, and that makes every pixel faster.
#ifdef ALL_AFAR
const bool CLOSE_BY = false;
#else
const bool CLOSE_BY = true;
#endif

/**
 * The same ice for an eye in orbit. There, a pixel holds dozens of plates and hundreds of blocks. Asked for
 * one of them, each pixel would show another by lot, and the card would pay for all of them.
 */
Ice iceInOrbit(vec2 at, float sea, float step) {
${RIM}  heap = min(heap * (1.0 - ice.ledge), 1.0);
  ice.lift += uIce.y * heap * 0.32;
  ice.heap = 0.7 * heap;
  return ice;
}

float lumpsAt(vec2 at, float foot) {
  return noiseAt(cutAt(at / 2.9), foot / 2.9).r * 0.6 + noiseAt(cutAt(at / 0.9 + 7.0), foot / 0.9).a * 0.4;
}

/** Height of an old crack at some distance from its middle: a trough between two shoulders. */
float troughAt(float d, float wide) {
  float shoulder = (d - 2.1 * wide) / (0.9 * wide);
  return wide * (0.12 * exp(-shoulder * shoulder) - 0.26 * exp(-d * d / (wide * wide)));
}

/** The same net of cracks twice, coarse and fine: height, change along x and z, and the coarse distance. */
vec4 cracksAt(vec2 at, float foot) {
  vec2 bent = at + 3.0 * (noiseAt(cutAt(at / 41.0), foot / 41.0).rg - 0.5);
  float e = max(0.12, foot);
  vec3 d = 37.0 * vec3(net(bent / 37.0), net((bent + vec2(e, 0.0)) / 37.0), net((bent + vec2(0.0, e)) / 37.0));
  vec3 h = vec3(troughAt(d.x, 1.0), troughAt(d.y, 1.0), troughAt(d.z, 1.0)) * smoothstep(1.2, 0.4, foot);
  if (foot < 0.35) {
    vec2 q = bent + 11.0;
    vec3 f = 8.3 * vec3(net(q / 8.3), net((q + vec2(e, 0.0)) / 8.3), net((q + vec2(0.0, e)) / 8.3));
    h += vec3(troughAt(f.x, 0.3), troughAt(f.y, 0.3), troughAt(f.z, 0.3)) * smoothstep(0.35, 0.12, foot);
  }
  return vec4(h.x, (h.yz - h.x) / e, d.x);
}

/**
 * Slope of the hollows that wind and dry air eat into bare ice. Each is a bowl around its middle, and
 * where two of them meet, a worn rim is left.
 */
vec2 hollowsAt(vec2 at) {
  vec2 q = at / 0.13;
  vec2 home = floor(q);
  vec3 sum = vec3(0.0, 0.0, 1e-6);
  for (int y = -1; y <= 1; y++)
    for (int x = -1; x <= 1; x++) {
      vec2 cell = home + vec2(x, y);
      vec2 to = cell + 0.1 + 0.8 * hash3(cell).xy - q;
      sum += vec3(to, 1.0) * exp(-16.0 * dot(to, to));
    }
  return -0.6 * sum.xy / sum.z;
}

/**
 * Relief of the snow in meters, at a place along the wind and across it. Where the wind can lift
 * grains, it cuts sastrugi: crests along the wind, some meters long and half a meter apart, up to
 * 20 cm high where the number worn is 1, and none where it is 0. Where it cannot, snow lies as it
 * fell, in soft swells.
 */
float snowTop(vec2 lee, float foot, float blown, float worn) {
  float height = 0.0;
  if (blown > 0.0) {
    vec4 cut = noiseAt(cutAt(vec2(lee.x / 21.0, lee.y / 5.3)), foot / 5.3);
    float crest = smoothstep(0.3, 1.0, cut.b);
    height = blown * (0.2 * worn * crest * (0.35 + 0.65 * cut.r) + 0.05 * (cut.g - 0.5));
    // Ripples lie across the wind, a hand's width apart.
    if (foot < 0.05) height += blown * (1.0 - worn * crest) * 0.012 * smoothstep(0.05, 0.02, foot) * (noiseAt(cutAt(vec2(lee.x / 1.5, lee.y / 4.0) + 3.0), foot / 1.5).a - 0.5);
  }
  if (blown < 1.0) {
    height += (1.0 - blown) * 0.07 * (noiseAt(cutAt(lee / 11.0), foot / 11.0).r - 0.5);
    // Frost that nothing disturbs grows in tufts as wide as a hand.
    if (foot < 0.16) height += (1.0 - blown) * 0.016 * smoothstep(0.16, 0.05, foot) * (noiseAt(cutAt(lee / 2.3 + 9.0), foot / 2.3).b - 0.5);
    if (foot < 0.05) height += (1.0 - blown) * 0.01 * smoothstep(0.05, 0.015, foot) * (noiseAt(cutAt(lee / 0.9 + 2.0), foot / 0.9).a - 0.5);
  }
  return height;
}

/** What the eye sees from above: where the sheet has torn, and where it has been pressed. */
struct Torn {
  float water; // share of dark water, or of ice so new that it is as dark
  float gray; // share of ice that is thin and gray
  float wall; // share of broken walls, too steep for snow
  float hollow; // share of the sky that those walls hide
  float lit; // share of the star's light that they let through
  float tone; // how much more snow lies on one floe than on another, from -0.5 to 0.5
  vec2 rises; // change of height per meter
};

/**
 * Adds one family of long fractures, some \`size\` meters apart and running across the way \`across\`.
 * Each of them opens in some places and is pressed in others, and in between it is a scar, so it
 * goes on for many floes and tapers instead of ending. Where water is within reach, a gap is a lead:
 * it opened in steps, so its ice is dark in the middle and paler toward both sides. Where the
 * ice is thick, it is a trough: two broken walls with a floor between them, and a rim that has risen.
 * \`rough\` tears its edges, and \`held\` closes it where the town has looked for ice that holds.
 */
void tearAt(vec2 at, vec2 across, float size, float seed, float foot, float rough, float held, vec3 star, inout Torn torn) {
  // A pixel that holds several of them shows their mean, which is that of the snow.
  float shown = 1.0 - smoothstep(0.035, 0.1, foot / size);
  if (shown <= 0.0) return;
  vec2 q = vec2(dot(at, across), dot(at, vec2(-across.y, across.x))) / size;
  float first = 0.53 * q.y + seed;
  float second = 1.37 * q.y + 2.3 * seed + 0.9 * sin(0.41 * q.y);
  float bend = 0.42 * sin(first) + 0.15 * sin(second) + 0.035 * sin(5.3 * q.y + 1.7 * sin(1.9 * q.y))
    + 0.01 * sin(19.0 * q.y + 2.0 * sin(7.3 * q.y)) + 0.004 * (rough - 0.5);
  float lean = 0.22 * cos(first) + 0.2 * cos(second);
  float even = inversesqrt(1.0 + lean * lean);
  vec2 over = (across + vec2(-across.y, across.x) * lean) * even; // the way across it, here
  float u = q.x + bend;
  float home = floor(u);
  float toStar = dot(star.xz, over);
  float climbs = star.y / max(abs(toStar), 0.05); // how much a ray rises on each meter across it
  for (float i = -1.0; i < 1.5; i++) {
    vec3 lot = lotOf(vec2(home + i, 31.0 + 17.0 * seed));
    float d = (u - home - i - 0.2 - 0.6 * lot.x) * size * even;
    if (i == 0.0) torn.tone += (d > 0.0 ? lot.y : lotOf(vec2(home - 1.0, 31.0 + 17.0 * seed)).y) * 0.5 - 0.25;
    float along = 0.23 * q.y + 40.0 * lot.y;
    // Wind that pushes the whole sheet closes more than it opens.
    float drift = 1.7 * lot.z - 0.75 + 0.5 * sin(along) + 0.28 * sin(2.7 * along + 6.0 * lot.x) - 0.1 * uSheet.x;
    float far = abs(d);
    float side = sign(d);
    if (drift < -0.35) {
      // A ridge, higher where it was pressed harder. It throws its shadow to one side.
      float high = 0.0022 * size * min(-drift - 0.35, 1.0) * (0.5 + rough) * (1.0 - held);
      float wide = max(2.6 * high, foot);
      if (far > 12.0 * high + 3.0 * foot) continue;
      float bank = exp(-far * far / (wide * wide));
      torn.rises -= over * side * 2.0 * high * far / (wide * wide) * bank * shown;
      if (side * toStar < 0.0) torn.lit *= 1.0 - 0.8 * shown * smoothstep(0.0, 0.3 * high + 0.5 * foot, high - (far + 0.4 * wide) * climbs) * min(2.0 * high / foot, 1.0);
      continue;
    }
    float open = max(drift, 0.0);
    float half_ = mix(0.016, 0.022, uShell.x) * size * open * open * (0.6 + 0.8 * rough) * (1.0 - held) * (1.0 - held);
    float within = half_ - far;
    // A gap that is narrower than a pixel gets fainter, and does not end.
    float band = clamp(within / foot + 0.5, 0.0, 1.0) * min(2.0 * half_ / foot, 1.0) * shown;
    // What is left of an old one is a groove that snow has nearly filled.
    float groove = max(2.0, foot);
    float old = exp(-far * far / (groove * groove)) * shown;
    torn.rises += over * side * 0.5 * far / (groove * groove) * old;
    torn.hollow = max(torn.hollow, 0.3 * old * min(2.0 / foot, 1.0));
    if (band <= 0.0) continue;
    if (uShell.x > 0.0) {
      float age = fract(lot.z * 7.3 + lot.x * 3.1);
      float inward = clamp(far / max(half_, 0.01), 0.0, 1.0);
      // It opened in two or three steps, and what froze first lies outside.
      float pale = 0.45 * smoothstep(0.38, 0.46, inward + 0.3 * (rough - 0.5)) + 0.3 * smoothstep(0.7, 0.76, inward + 0.2 * (rough - 0.5));
      torn.water = max(torn.water, uShell.x * band * smoothstep(0.4, 0.2, age) * (1.0 - smoothstep(0.0, 0.3, pale)));
      torn.gray = max(torn.gray, uShell.x * band * (1.0 - 0.8 * age) * (1.0 - 0.8 * pale));
    }
    float thick = 1.0 - uShell.x;
    if (thick > 0.0) {
      float deep = min(0.3 * half_, 60.0);
      float run = 1.4 * deep; // from the edge to the foot of the wall
      float wall = clamp((run - within) / foot + 0.5, 0.0, 1.0) * band * min(run / foot, 1.0);
      torn.wall = max(torn.wall, thick * wall);
      torn.rises += over * side * 0.7 * thick * wall;
      // Its rims have risen a little, because less weighs on what lies below them.
      torn.rises -= over * side * 0.08 * thick * smoothstep(-2.5 * half_, 0.0, within) * (1.0 - band) * min(half_ / foot, 1.0) * shown;
      float down = deep * clamp(within / run, 0.0, 1.0);
      float path = toStar * side > 0.0 ? half_ - far : half_ + far;
      torn.lit *= 1.0 - 0.94 * thick * band * smoothstep(0.0, 0.12 * deep + 0.4 * foot * climbs, down - path * climbs);
      torn.hollow = max(torn.hollow, 0.4 * thick * band * smoothstep(0.0, run, within));
    }
  }
}

/** What the eye sees of the frozen sea. */
struct IceTop {
  vec3 color;
  float water; // share that is open water at the bottom of a crack
  float dust; // share under the same dust as the land
  float lit; // share of the star's light that no block and no crest holds back
  float snow; // share that is snow
  float bare; // share that is clean, even ice, which mirrors
  float rough; // mean square slope of that ice, where it is too small to see
};

/**
 * Color of the frozen sea. Changes the normal, which must come in without the shape of the land. What
 * houses, feet, and wheels have done to the snow lies in \`settled\`, and \`leans\` is how steeply it rises.
 */
IceTop iceLook(vec3 p, vec3 planet, vec2 fall, Ice ice, float away, vec3 up, Settled settled, vec2 leans, inout vec3 n, inout float open) {
  IceTop seen = IceTop(vec3(0.0), 0.0, 0.0, 1.0, 0.0, 0.0, 0.0);
  float foot = max(length(dFdx(p)), length(dFdy(p)));
  // From straight above, one sees the tops of blocks and not their sides. From farther away, a side is
  // thinner than a pixel, and a line around each block would look like scribble.
  ice.side *= smoothstep(0.02, 0.55, 1.0 - dot(normalize(cameraPosition - p), up)) * (1.0 - 0.7 * smoothstep(0.08, 0.4, foot));
  // Each world draws other lots, so no two of them have the same ice.
  vec2 at = p.xz + uShell.zw;
  vec2 lee = vec2(dot(at, uWind), dot(at, vec2(-uWind.y, uWind.x)));
  float blown = smoothstep(0.35, 1.0, uWindFeel.x);
  // The sheet is torn from some hundred meters to some kilometers. Ice that wind pushes breaks along
  // two ways that lie 24 degrees to both sides of the push. A shell that grew thick, and swelled while
  // the water below it froze, has torn along ways of its own.
  float turn = 6.2832 * lotOf(uShell.zw).x * (1.0 - uShell.x);
  vec2 push = uWind * cos(turn) + vec2(-uWind.y, uWind.x) * sin(turn);
  vec2 aside = vec2(-push.y, push.x);
  vec4 fine = foot < 160.0 ? noiseAt(cutAt(at / 310.0), foot / 310.0) : vec4(0.5);
  vec4 region = noiseAt(cutAt(at / 2900.0 + 5.0), foot / 2900.0);
  Torn torn = Torn(0.0, 0.0, 0.0, 0.0, 1.0, 0.0, vec2(0.0));
  float home = length(p.xz);
  vec3 star = vec3(key.to.x, max(dot(up, key.to), 0.02), key.to.z);
  float whole = (1.0 - smoothstep(0.35, 0.6, home / uRadius));
  tearAt(at, aside * 0.914 + push * 0.407, 560.0, 1.0, foot, fine.g, uIce.x * smoothstep(900.0, 200.0, home), star, torn);
  tearAt(at, aside * 0.914 - push * 0.407, 830.0, 2.0, foot, fine.r, uIce.x * smoothstep(1200.0, 200.0, home), star, torn);
  tearAt(at, aside * 0.93 + push * 0.37, 2300.0, 3.0, foot, region.b, uIce.x * smoothstep(1800.0, 300.0, home), star, torn);
  tearAt(at, aside * 0.88 - push * 0.475, 3700.0, 4.0, foot, region.g, uIce.x * smoothstep(2100.0, 350.0, home), star, torn);
  if (whole > 0.0) tearAt(at, aside * 0.99 + push * 0.14, 8900.0, 5.0, foot, region.r, uIce.x * smoothstep(3800.0, 500.0, home) + 1.0 - whole, star, torn);

  seen.water = torn.water * 0.75 * (1.0 - uSheet.y);
  open *= 1.0 - torn.hollow;
  seen.lit = torn.lit;
  // From far away, the cracks of an old sheet are lines where a little less dust lies.
  float dust = uSheet.y * (0.86 - 0.4 * torn.wall);
  seen.dust = dust;
  if (uSheet.y > 0.0) {
    vec2 slope = -ice.fall - torn.rises;
    float young = 0.0;
    if (CLOSE_BY && foot < 1.2) {
      vec4 cracks = cracksAt(at, foot);
      slope -= cracks.yz * (1.0 - ice.heap);
      // One in a few has opened lately. Dust has not covered it yet.
      float lately = smoothstep(0.56, 0.62, noiseAt(cutAt(at / 83.0), foot / 83.0).b);
      float ragged = noiseAt(cutAt(at / 1.7), foot / 1.7).a;
      young = lately * smoothstep(0.45 + foot, 0.1, cracks.w + 0.5 * ragged) * (1.0 - ice.heap);
      open *= 1.0 - 0.3 * clamp(-cracks.x * 3.0, 0.0, 1.0);
    }
    // From the steepest slabs, some of it has slid off. Only where the ice has broken is it clean.
    float slid = ice.heap * smoothstep(0.3, 0.62, length(ice.fall) + 0.55 * noiseAt(cutAt(at / 2.3), foot / 2.3).r - 0.2);
    dust = min(mix(dust, 1.0, smoothstep(1500.0, 400.0, away)), 1.0 - max(max(0.85 * young, max(0.8 * ice.side, 0.6 * torn.wall)), 0.4 * slid)) * uSheet.y;
    seen.dust = dust;
    // Clear ice takes the red out of the light that goes through it.
    vec3 blue = mix(uIceColor, vec3(0.42, 0.6, 0.72), 0.6);
    vec3 clean = mix(blue, blue * vec3(0.55, 0.76, 0.86), 0.7 * ice.side);
    vec3 leaning = up + vec3(slope.x, 0.0, slope.y);
    vec3 dusty = normalize(n + leaning - up);
    if (uSheet.y >= 0.5) {
      n = normalize(mix(normalize(leaning), dusty, dust));
      open *= 1.0 - 0.4 * ice.side;
      seen.color = clean;
      return seen;
    }
  }
  // How much snow the wind has left in one place and taken from the next, over some hundred meters.
  vec4 spots = noiseAt(cutAt(lee / mix(vec2(1300.0), vec2(2300.0, 700.0), blown)), foot / 700.0);
  float snowed = 0.95 + (0.07 * (region.r - spots.r) + 0.05 * torn.tone) * (1.0 - smoothstep(4000.0, 20000.0, away));
  vec3 gray = mix(uSeaColor * 1.6, uIceColor, 0.45);
  float fallen = climateAt(planet).r;
  Plate plate = ice.plate;
  float e = max(0.1, foot);
  float near = smoothstep(0.9, 0.3, foot);
  // Drifts are longer along the wind that has laid them. Where none blows, no direction is special.
  vec4 broad = noiseAt(cutAt(lee / mix(vec2(75.0), vec2(310.0, 95.0), blown)), foot / 75.0);
  vec4 drift = CLOSE_BY && foot < 6.0 ? noiseAt(cutAt(lee / mix(vec2(17.0), vec2(38.0, 11.0), blown) + 5.0), foot / 11.0) : vec4(0.5);

  vec4 crumbs = CLOSE_BY ? noiseAt(cutAt(at / 7.0), foot / 7.0) : vec4(0.5);
  float ragged = crumbs.a - 0.5;

  // How deep the snow lies, in meters. Wind takes it from one place to the next, and on level ice there
  // is little that holds it, so some of the ice lies bare. Each size is seen until a pixel hides it.
  float deep = mix(0.26, 0.13, blown) + mix(0.1, 0.3, blown) * (spots.r - 0.5) + mix(0.1, 0.24, uShell.x) * torn.tone
    + mix(0.12, 0.42, blown) * (0.62 * (broad.r - 0.5) + 0.38 * (drift.g - 0.5));
  // It gathers behind what stands in the wind.
  float behind = mix(0.5, 0.5 + 0.5 * dot(plate.toRidge, -uWind), blown);
  deep += uIce.y * 0.6 * behind * exp(-plate.ridge / mix(3.0, 7.0, blown * behind)) * smoothstep(4.0, 1.5, foot);
  // On ice that has frozen last lies what has fallen since.
  float inside = uShell.x * clamp((plate.half_ - plate.lead) / max(foot, 0.08) + 0.5, 0.0, 1.0) * min(2.0 * plate.half_ / foot, 1.0) * (1.0 - ice.ledge);
  deep *= mix(1.0, 0.1 + 0.75 * plate.age, inside);
  deep *= fallen * (1.0 - 0.8 * torn.gray);
  // It slides off a wall and lies at its foot.
  deep += 0.3 * torn.hollow - torn.wall * (0.6 + 1.2 * (broad.b - 0.5));
  // Behind a house, it lies in a tail. Before it, and around its corners, the wind has swept it away.
  deep += settled.lift - 0.4 * settled.coarse;
  // Its weight pushes thin ice down. Water comes up through a crack that works, soaks the snow
  // beside it, and freezes there. It reaches farther where the sheet lies low.
  float reach = 0.4 + 8.0 * pow(smoothstep(0.25, 0.95, broad.g), 1.5) * (1.0 - 0.5 * blown) * smoothstep(0.35, 0.8, plate.lot);
  float from = min(plate.crack, ice.crack) / reach + 0.3 * (drift.r - 0.5);
  float soaked = uShell.x * smoothstep(2.0, 0.2, from) * (1.0 - ice.ledge) * smoothstep(5.0, 2.0, foot);
  deep -= 0.34 * soaked * soaked;

  // A crack that has healed is a line where the snow has sunk a little.
  float scar = 0.12 * plate.other * plate.own * exp(-plate.d * plate.d / (0.09 + foot * foot)) * min(0.5 / max(foot, 0.1), 1.0);
  // Thick ice tears a little deeper in every cold spell, always along the same net, and the snow above
  // it has sunk into a trough. Wind fills some of them.
  float groove = max(1.1, foot);
  float sunk = (1.0 - uShell.x) * (0.35 + plate.own * plate.other) * mix(1.0, smoothstep(0.25, 0.8, broad.b), 0.75 * blown) * exp(-plate.d * plate.d / (groove * groove)) * smoothstep(4.0, 1.5, foot);
  vec2 sinks = -plate.way * 0.5 * sunk * plate.d / (groove * groove);
  // Its relief. The wind wears down what lies deep and hard.
  float worn = smoothstep(0.02, 0.3, deep) * smoothstep(0.2, 0.75, drift.b * 0.6 + broad.b * 0.4) * (1.0 - inside) * (1.0 - soaked) * (1.0 - settled.packed);
  float top = 0.0;
  float lit = 1.0;
  vec2 rises = vec2(0.0);
  if (CLOSE_BY && near > 0.0) {
    top = snowTop(lee, foot, blown, worn) * near;
    float right = snowTop(lee + e * vec2(uWind.x, -uWind.y), foot, blown, worn) * near;
    float ahead = snowTop(lee + e * uWind.yx, foot, blown, worn) * near;
    rises = (vec2(right, ahead) - top) / e;
    // Wind undercuts what faces it, and lets the rest run out.
    rises *= 1.0 + 0.7 * blown * clamp(dot(rises, uWind) * 6.0, -0.6, 1.0);
    float sine = max(dot(up, key.to), 0.03);
    if (blown > 0.0 && sine < 0.5 && foot < 0.4) {
      // A crest throws its shadow over the snow behind it.
      vec2 toStar = key.to.xz / max(length(key.to.xz), 1e-3);
      float far = clamp(0.09 / sine, 0.25, 0.9);
      float over = snowTop(lee + far * vec2(dot(toStar, uWind), dot(toStar, vec2(-uWind.y, uWind.x))), foot, blown, worn) - top - far * sine;
      lit = 1.0 - 0.8 * smoothstep(0.0, 0.05 + 0.5 * foot, over) * smoothstep(0.4, 0.15, foot);
    }
  }
  float level = length(key.to.xz);
  float toward = dot(plate.toRidge, key.to.xz) / max(level, 1e-3);
  if (CLOSE_BY && toward > 0.05 && plate.ridge < 14.0) {
    // So does a ridge, from the uneven line of its highest blocks.
    float along = plate.ridge / toward;
    vec2 foot_ = p.xz + plate.toRidge * plate.ridge;
    float high = uIce.y * (0.7 + 0.5 * plate.press) * (0.25 + 1.5 * noiseAt(cutAt(foot_ / 9.0), foot / 9.0).a);
    float over = high - along * max(dot(up, key.to), 0.02) / max(level, 1e-3);
    lit *= 1.0 - 0.85 * smoothstep(0.0, 0.08 + 0.05 * along + 0.3 * foot, over) * smoothstep(0.3, 1.2, along);
  }
  // From above, the swells are left: some tens of meters wide and less than a meter high, some hundred
  // meters wide and a few meters high, and some kilometers wide, as high as a house.
  float swell = (broad.r * 0.8 + drift.r * mix(0.08, 0.18, blown)) * smoothstep(0.1, 0.5, foot)
    + spots.g * mix(5.0, 3.0, blown) * smoothstep(0.6, 3.0, foot) + region.g * 14.0 * smoothstep(3.0, 12.0, foot);
  // A wall has broken into ledges.
  swell += 0.5 * torn.wall * crumbs.b * smoothstep(2.0, 0.5, foot);
  vec2 swells = fallOf(p.xz, swell);
  // Ice shows through the last centimeters, so the snow has no edge. From far away, a pixel holds
  // drifts and the ice between them, and shows their mean.
  float hidden = smoothstep(1.0, 9.0, foot) * mix(0.05, 0.16, blown) + smoothstep(9.0, 60.0, foot) * mix(0.07, 0.24, blown) + smoothstep(60.0, 300.0, foot) * mix(0.03, 0.12, blown);
  float soft = 0.05 + 0.05 * blown * (1.0 - near) + 0.09 * soaked + hidden;
  float snow = smoothstep(-soft, soft, deep + top - 0.03);
  float lying = snow;
  // On blocks it stays where they lie flat.
  snow = mix(snow, snow * smoothstep(0.55, 0.2, length(ice.fall) + 0.4 * (drift.a - 0.5)), ice.heap) * (1.0 - ice.side);

  // Bare ice is dark where it is clear and water lies close below it. What has frozen fast is full of
  // bubbles, and white. Old, thick ice is blue: it sends back seven tenths of what snow does.
  float bubbles = smoothstep(0.25, 0.85, 0.35 * plate.floe + 0.35 * drift.g + 0.3 * broad.b);
  vec3 glass = mix(uIceColor * vec3(0.84, 0.96, 1.02), mix(uSeaColor * 1.5, uIceColor * vec3(0.6, 0.78, 0.87), 0.85), uShell.x);
  vec3 bare = mix(glass, mix(uIceColor, uFrostColor, 0.25 * (1.0 - uShell.x)) * 0.95, 0.2 + 0.8 * bubbles) * snowed;
  bare = mix(bare, gray, torn.gray);
  bare = mix(bare, mix(gray, uIceColor * 0.9, plate.age), inside);
  // Blocks are pieces of an old sheet, pale with bubbles, and rime grows on them.
  bare = mix(bare, mix(uIceColor, uFrostColor, 0.45), 0.8 * ice.heap);
  // What has soaked the snow is a pale, dull crust. Next to the crack, the ice is new and thin.
  bare = mix(bare, mix(uIceColor, uFrostColor, 0.55) * 0.82, min(1.4 * soaked, 1.0) * smoothstep(0.0, 0.7, from));
  // Wind eats hollows into bare ice, as wide as a hand, with sharp rims between them.
  float eaten = mix(0.25, 1.0, blown) * (1.0 - inside) * (1.0 - 0.6 * uShell.x);
  float close = smoothstep(0.07, 0.014, foot);
  vec2 cups = vec2(0.0);
  if (CLOSE_BY && close > 0.0 && snow < 0.98) cups = hollowsAt(at + 0.08 * (crumbs.rg - 0.5)) * eaten * close * (0.5 + crumbs.b);
  if (CLOSE_BY && foot < 0.16 && snow < 0.98) {
    // One looks into it. Old cracks stand in the clear ice as pale sheets, and the deeper ones move
    // against the upper ones when the eye moves.
    vec3 eye = normalize(cameraPosition - p);
    vec2 into = -eye.xz / 1.31 / sqrt(max(1.0 - dot(eye.xz, eye.xz) / 1.72, 0.2));
    float clear = smoothstep(0.16, 0.05, foot) * (1.0 - 0.7 * inside);
    for (int i = 0; i < 2; i++) {
      float k = float(i);
      vec2 q = at + into * (0.12 + 0.55 * k) + 40.0 * k;
      vec4 veins = noiseAt(cutAt(q / 5.0), foot / 5.0);
      float sheet = net((q + 1.6 * (drift.ba - 0.5)) / mix(3.1, 5.3, k)) * mix(3.1, 5.3, k);
      float there = smoothstep(0.3, 0.6, mix(crumbs.g, drift.r, k));
      float wide = 0.02 + 0.1 * veins.a * veins.a + 0.05 * k;
      bare = mix(bare, uFrostColor, clear * there * (0.75 - 0.4 * k) * smoothstep(wide + foot, 0.0, sheet) * min(wide / foot, 1.0));
      float bubble = noiseAt(cutAt(q / 0.5), foot / 0.5).a;
      bare = mix(bare, uFrostColor * 0.8, clear * (0.3 - 0.12 * k) * smoothstep(0.55, 0.95, bubble) * smoothstep(0.35, 0.65, veins.a));
    }
  }
  // The foot is spray that froze where it fell: lumpy, gray, and full of the sand of the beach.
  float lumps = CLOSE_BY && ice.ledge > 0.0 ? lumpsAt(at, foot) : 0.0;
  bare = mix(bare, mix(uIceColor * 0.8, uPlain, 0.15 + 0.5 * smoothstep(0.45, 0.7, lumps)), 0.8 * ice.ledge);
  // Soaked snow is gray, and light goes deep into it.
  // Frost is never of one tone: where it lies loose, light sinks into it.
  float grainy = smoothstep(1.0, 0.1, foot) * (0.1 * ragged + 0.06 * (crumbs.r - 0.5));
  vec3 white = uFrostColor * snowed * (1.02 + grainy + 0.1 * (broad.a - 0.5) + 0.05 * (plate.floe - 0.5) - scar - 0.12 * sunk) * mix(vec3(1.0), vec3(0.66, 0.74, 0.8), smoothstep(0.02, 0.6, soaked) * smoothstep(0.3, 0.02, deep));
  // Where people walk, its grains have grown together, and it is gray.
  white *= mix(vec3(1.0), vec3(0.72, 0.78, 0.85), 0.8 * settled.packed);
  vec3 color = mix(bare, white, snow);
  // Where it is thin, light comes back from the ice below and has lost its red.
  color *= 1.0 - 0.4 * lying * (1.0 - lying) * vec3(1.0, 0.55, 0.3);
  // Broken sides are clear and blue, and the light goes some way into them.
  vec3 deepBlue = uIceColor * vec3(0.34, 0.58, 0.74);
  color = mix(color, deepBlue, 0.8 * ice.side);
  float face = ice.ledge * (1.0 - ice.ledge) * 4.0 * min(mix(0.15, 0.6, uShell.y) / max(foot, 0.15), 1.0);
  color = mix(color, deepBlue, 0.75 * face);
  // On a wall, it is the inside of the sheet that shows.
  color = mix(color, uIceColor * vec3(0.7, 0.88, 1.0), 0.6 * torn.wall);
  vec2 landward = fall / max(length(fall), 1e-4);
  // The step between two plates. Snow evens it out.
  float along = clamp(plate.d / 0.35, 0.0, 1.0);
  float steps = 0.05 * (plate.own - plate.other) * 6.0 * along * (1.0 - along) / 0.35;
  vec2 bends = ice.fall - plate.way * steps * (1.0 - ice.ledge) * (1.0 - snow) * smoothstep(0.5, 0.1, foot) + (rises * lying + cups * (1.0 - lying) + swells + sinks) * (1.0 - ice.heap);
  bends += leans + torn.rises;
  vec3 bentUp = up - vec3(bends.x, 0.0, bends.y) - vec3(landward.x, 0.0, landward.y) * 1.3 * face;
  n = normalize(bentUp);
  if (CLOSE_BY && ice.ledge > 0.0) {
    vec2 climbs = vec2(lumpsAt(at + vec2(e, 0.0), foot), lumpsAt(at + vec2(0.0, e), foot)) - lumps;
    n = normalize(n - vec3(climbs.x, 0.0, climbs.y) / e * 0.16 * ice.ledge * (1.0 - snow));
  }
  // Between blocks and in the hollows of the snow, less of the sky is seen.
  open *= 1.0 - max(max(0.45 * ice.side, 0.27 * face), 0.3 * worn * blown * near * smoothstep(0.06, 0.0, top));

  // The crack at the foot opens and closes with the water below, not everywhere at once.
  // Under thick ice no water comes up, and where nothing works at them, cracks are dry and narrow. The
  // widest one runs along the shore: ice that grows colder shrinks, and the land does not.
  float opens = 0.15 + 0.85 * uShell.y;
  float breath = 0.5 + 0.5 * sin(HALF_TURN * 2.0 * uIce.w + p.x * 0.021 + p.z * 0.017);
  float gape = mix(0.4 + 0.5 * ragged, 0.06 + uIce.z * breath + 0.25 * max(ragged, 0.0), uShell.y);
  float line = clamp((gape - ice.crack - ragged * 0.5 * uShell.y) / max(foot, 0.03) + 0.5, 0.0, 1.0) * min(gape * 2.0 / max(foot, 0.03), 1.0);
  // Those between the floes open and close as well, each in its own time. They are wide in some
  // places and narrow in others, and closed nowhere.
  float other = 0.5 + 0.5 * sin(HALF_TURN * 2.0 * (uIce.w + plate.lot * 7.0));
  float width = (0.025 + 1.5 * uIce.z * (0.3 + 0.7 * other)) * (0.4 + 1.5 * drift.r * drift.r) * opens;
  line = max(line, (1.0 - ice.ledge) * clamp((width - plate.crack - ragged * 0.06) / max(foot, 0.03) + 0.5, 0.0, 1.0) * min(width * 2.0 / max(foot, 0.03), 1.0));
  // In the middle of a trough, the ice has torn a hand's width, and one sees into the dark.
  float slit = 0.035 * plate.own * plate.other * (1.0 - uShell.x) * (0.4 + 1.2 * broad.a);
  line = max(line, clamp((slit - plate.d) / max(foot, 0.02) + 0.5, 0.0, 1.0) * min(slit * 2.0 / max(foot, 0.02), 1.0));
  // Water that has come up through them lies beside them and freezes gray.
  float rim = uShell.x * smoothstep(1.3 + ragged, 0.2, ice.crack) * (1.0 - ice.ledge);
  color = mix(color, bare * 0.72, 0.55 * rim * (0.4 + 0.6 * breath));
  seen.water = max(seen.water, line * (1.0 - ice.heap * 0.6));
  seen.lit *= mix(1.0, lit, 1.0 - ice.heap);
  // A wide lamp looks past what is so small.
  seen.lit = mix(1.0, seen.lit, nightSharp());
  seen.snow = snow;
  seen.bare = (1.0 - snow) * (1.0 - ice.heap) * (1.0 - ice.ledge) * (1.0 - 0.7 * torn.wall) * (1.0 - 0.8 * min(soaked, 1.0)) * (1.0 - seen.water);
  seen.rough = 0.0015 + 0.02 * eaten * eaten * (1.0 - close * close);
  // From orbit, ice has the color that the look of the world gives it.
  seen.color = mix(color, uIceColor * snowed * mix(0.8, 1.06, snow), smoothstep(4000.0, 40000.0, away));
  float afar = seaAfar(away);
  if (afar > 0.0) seen.color = mix(seen.color, iceAfar(p, uIceColor * mix(0.8, 1.06, snow), uPlain, uSeaColor * 1.6, 1.0 - uShell.x, uShell.y, away / uPixelsPerRadian), afar);
  return seen;
}
`;
