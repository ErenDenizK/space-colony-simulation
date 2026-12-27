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
 * them opens, and freezes again. The rest have healed. One side is always a little higher.
 *
 * Wind lays the snow out in drifts, long and flat toward it and steep in their lee. Without wind,
 * snow lies as it fell. Its weight pushes the sheet down, and water comes up through the cracks and
 * freezes, so there the ice is bare beside them.
 *
 * Without air there is no wind and no water at the surface. Ice goes off into space there, grain by
 * grain, and leaves behind the dust that was in it. So an old sheet is as gray as the land, and only
 * its form tells what it is: level, with a net of cracks between shoulders that they have pushed up.
 * It shines blue where a crack is young, and at its rim, which lifts and breaks against the shore,
 * because the sheet grows a little each time a crack fills and freezes.
 */

import { CUT } from './cut.ts';

/** Its shape. Needs `SURF`. */
export const ICE = /* glsl */ `
uniform vec4 uIce; // 1 where the sea at the town is frozen, height of the heaps in meters, how far cracks open in meters, time as a share of their breath
uniform vec2 uSheet; // how hard the wind pushes the ice, from 0 to 1; 1 where there is no air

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
 * The number size is the width of a plate in meters: there are small ones in the large ones.
 */
Plate platesAt(vec2 at, float size) {
  at *= 28.0 / size;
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
      float d = max(dot(0.5 * (a + b), way), 0.0) * size;
      if (d < plate.d) { plate.d = d; plate.way = way; plate.other = lot.z; }
      if (d > 0.7 * size) continue;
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
      float half_ = size * 0.16 * apart * apart;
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
  float high = (0.6 + 0.4 * plate.press) * (0.55 + 0.45 * smoothstep(-0.45, 0.4, wanderAt(at * 1.6 + 150.0)));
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
      float there = smoothstep(lot.z - 0.12, lot.z + 0.12, heap * 1.3);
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
  Ice ice = Ice(0.05, vec2(0.0), 0.0, 0.0, 0.0, 1e3, Plate(1e3, vec2(1.0, 0.0), 0.0, 0.0, 1e3, 0.0, 1e3, 0.0, vec2(1.0, 0.0), 1e3, 0.0, 0.0, 0.0));
  if (uIce.x <= 0.0) return ice;
  float depth = max(-sea, 0.0);
  float wander = wanderAt(at);
  float way = -sea / max(uRun.w, 0.012);
  float ends = 6.0 + 3.0 * wander + 0.9 * sin(at.x * 0.23 + 2.0 * sin(at.y * 0.19)) + 0.25 * sin(at.x * 1.1 - at.y * 0.8);
  ice.ledge = smoothstep(ends + max(0.8, step), ends, way);
  ice.crack = abs(way - ends - 1.9 - 0.6 * sin(at.x * 0.17 + at.y * 0.13 + 1.5 * sin(at.x * 0.05)));
  float foot = 0.22 + 0.24 * uIce.y;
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
  if (uSheet.y < 0.5) {
    ice.plate = platesAt(at, 28.0);
    // Of two neighbors, one floats a little higher.
    float middle = 0.5 * (ice.plate.own + ice.plate.other);
    ice.lift += (1.0 - ice.ledge) * 0.1 * mix(middle, ice.plate.own, smoothstep(0.0, 0.35, ice.plate.d));
    // What has frozen last is thin and floats low.
    ice.lift -= (1.0 - ice.ledge) * 0.06 * smoothstep(0.1, -0.1, ice.plate.lead - ice.plate.half_);
    vec2 ridge = ridgeAt(ice.plate, at);
    heap = max(heap, ridge.x);
    // Snow has filled the gaps between the blocks and lies against them on both sides.
    float slant = 0.3 / (ridge.y * ridge.y);
    float bank = 0.55 * uIce.y * exp(-ice.plate.ridge * ice.plate.ridge * slant) * (1.0 - ice.ledge);
    ice.lift += bank;
    ice.fall = ice.plate.toRidge * bank * 2.0 * ice.plate.ridge * slant;
    // Each tide works at the hinge between the ice on the land and the ice that floats, and breaks it.
    float hinge = ice.crack / (1.1 + 0.9 * uSheet.x);
    heap = max(heap, 0.72 * exp(-hinge * hinge) * smoothstep(-0.1, 0.5, wanderAt(at * 1.9 + 33.0)));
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
  if (blown < 1.0) height += (1.0 - blown) * 0.07 * (noiseAt(cutAt(lee / 11.0), foot / 11.0).r - 0.5);
  return height;
}

/** What happens between large floes. */
struct Parted {
  float open; // share of dark water, or of ice so new that it is as dark
  float gray; // share of ice that is thin and gray
  float tone; // how much brighter one floe is than another, from -0.5 to 0.5
  vec2 pushed; // slope of the ridges along which they press
};

/**
 * Adds floes of some width in meters. Where two of them part, dark water shows, and freezes over:
 * gray first, then as pale as the rest. A gap that is narrower than a pixel gets fainter, and does
 * not end. \`wide\` makes all gaps wider or narrower.
 */
void partedAt(vec2 at, float size, float wide, float foot, float shown, inout Parted parted) {
  if (shown <= 0.0) return;
  vec4 drifted = texture(uNoise, cutAt(at / (11.4 * size)));
  Plate plate = platesAt(at + (drifted.rg - 0.5) * 0.41 * size, size);
  float torn = 0.45 + 1.1 * drifted.a;
  float gap = plate.half_ * torn * wide;
  float band = clamp((gap - plate.lead) / foot + 0.5, 0.0, 1.0) * min(2.0 * gap / foot, 1.0);
  float young = clamp((0.4 - plate.age) * 5.0, 0.0, 1.0);
  float crack = 0.0043 * size * torn;
  float line = clamp((crack - plate.crack) / foot + 0.5, 0.0, 1.0) * min(2.0 * crack / foot, 1.0);
  parted.open = max(parted.open, max(band * young, line) * shown);
  parted.gray = max(parted.gray, band * (1.0 - young) * (1.0 - 0.75 * plate.age) * shown);
  parted.tone += (plate.floe - 0.5) * shown;
  // Where they press, a ridge as wide as a street has one bright side and one dark one.
  float broad = max(4.0, foot);
  parted.pushed += plate.toRidge * (plate.ridge / broad) * exp(-plate.ridge * plate.ridge / (broad * broad)) * (0.9 * 4.0 / broad) * (0.3 + torn) * (0.4 + plate.press) * shown;
}

/** What the eye sees of the frozen sea. */
struct IceTop {
  vec3 color;
  float water; // share that is open water at the bottom of a crack
  float dust; // share under the same dust as the land
  float lit; // share of the star's light that no block and no crest holds back
  float snow; // share that is snow
};

/**
 * Color of the frozen sea. Changes the normal, which must come in without the shape of the land. What
 * houses, feet, and wheels have done to the snow lies in \`settled\`, and \`leans\` is how steeply it rises.
 */
IceTop iceLook(vec3 p, vec3 planet, vec2 fall, Ice ice, float away, vec3 up, Settled settled, vec2 leans, inout vec3 n, inout float open) {
  IceTop seen = IceTop(vec3(0.0), 0.0, 0.0, 1.0, 0.0);
  float foot = max(length(dFdx(p)), length(dFdy(p)));
  // The sheet is broken into floes of a kilometer as well, and those lie in larger ones that are some
  // kilometers wide. The town has chosen one that holds, so no wide lead comes near it.
  float held = uIce.x * smoothstep(500.0, 240.0, length(p.xz));
  Parted parted = Parted(0.0, 0.0, 0.0, vec2(0.0));
  partedAt(p.xz, 290.0, 1.6, foot, (1.0 - smoothstep(9.0, 26.0, foot)) * (1.0 - smoothstep(8000.0, 15000.0, length(p.xz))) * (1.0 - held), parted);
  held = uIce.x * smoothstep(2400.0, 1500.0, length(p.xz));
  partedAt(p.xz + 9000.0, 1050.0, 2.2, foot, (1.0 - smoothstep(40.0, 110.0, foot)) * (1.0 - smoothstep(0.35, 0.6, length(p.xz) / uRadius)) * (1.0 - held), parted);
  // From orbit these drifts would look like woven cloth.
  vec4 region = texture(uNoise, planet / 1500.0);
  vec2 lee = vec2(dot(p.xz, uWind), dot(p.xz, vec2(-uWind.y, uWind.x)));
  float blown = smoothstep(0.35, 1.0, uWindFeel.x);
  vec4 spots = texture(uNoise, cutAt(lee / mix(vec2(1300.0), vec2(2300.0, 700.0), blown)));
  float snowed = 0.95 + (0.07 * region.r - (0.05 + 0.1 * blown) * spots.r - 0.02 + 0.05 * parted.tone) * (1.0 - smoothstep(4000.0, 20000.0, away));

  float close = uIce.x * smoothstep(1400.0, 500.0, away);
  seen.water = parted.open * 0.75 * (1.0 - uSheet.y);
  vec3 bare = uIceColor * snowed;
  vec3 gray = mix(uSeaColor * 1.6, uIceColor, 0.45);
  bare = mix(bare, gray, parted.gray * (1.0 - uSheet.y));
  n = normalize(n - vec3(parted.pushed.x, 0.0, parted.pushed.y) * (1.0 - uSheet.y));
  // From far away, the cracks of an old sheet are lines where a little less dust lies.
  float dust = uSheet.y * (0.86 - 0.4 * max(parted.open, parted.gray));
  seen.dust = dust;
  if (uSheet.y > 0.0) {
    vec2 slope = -ice.fall;
    float young = 0.0;
    if (foot < 1.2) {
      vec4 cracks = cracksAt(p.xz, foot);
      slope -= cracks.yz * (1.0 - ice.heap);
      // One in a few has opened lately. Dust has not covered it yet.
      float lately = smoothstep(0.56, 0.62, noiseAt(cutAt(p.xz / 83.0), foot / 83.0).b);
      float torn = noiseAt(cutAt(p.xz / 1.7), foot / 1.7).a;
      young = lately * smoothstep(0.45 + foot, 0.1, cracks.w + 0.5 * torn) * (1.0 - ice.heap);
      open *= 1.0 - 0.3 * clamp(-cracks.x * 3.0, 0.0, 1.0);
    }
    // From the steepest slabs, some of it has slid off. Only where the ice has broken is it clean.
    float slid = ice.heap * smoothstep(0.3, 0.62, length(ice.fall) + 0.55 * noiseAt(cutAt(p.xz / 2.3), foot / 2.3).r - 0.2);
    dust = min(mix(dust, 1.0, smoothstep(1500.0, 400.0, away)), 1.0 - max(max(0.85 * young, 0.8 * ice.side), 0.4 * slid)) * uSheet.y;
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
  // From above, the picture shows how much snow lies there and not its forms. From orbit, ice keeps
  // the color that the look of the world gives it.
  float fallen = climateAt(planet).r;
  seen.snow = 0.82 * fallen * (1.0 - 0.8 * parted.gray);
  vec3 distant = mix(bare, uFrostColor * snowed, seen.snow * (1.0 - smoothstep(4000.0, 40000.0, away)));
  seen.color = distant;
  if (close <= 0.0) return seen;

  Plate plate = ice.plate;
  float e = max(0.1, foot);
  float near = smoothstep(0.9, 0.3, foot);
  // Drifts are longer along the wind that has laid them. Where none blows, no direction is special.
  vec4 broad = noiseAt(cutAt(lee / mix(vec2(75.0), vec2(310.0, 95.0), blown)), foot / 75.0);
  vec4 drift = noiseAt(cutAt(lee / mix(vec2(17.0), vec2(38.0, 11.0), blown) + 5.0), foot / 11.0);

  // How deep the snow lies, in meters. Wind takes it from one place to the next.
  float deep = mix(0.24, 0.212, blown) + mix(0.12, 0.42, blown) * (0.62 * broad.r + 0.38 * drift.g - 0.5);
  // It gathers behind what stands in the wind.
  float behind = mix(0.5, 0.5 + 0.5 * dot(plate.toRidge, -uWind), blown);
  deep += uIce.y * 0.6 * behind * exp(-plate.ridge / mix(3.0, 7.0, blown * behind));
  // On ice that has frozen last lies what has fallen since.
  float inside = clamp((plate.half_ - plate.lead) / max(foot, 0.08) + 0.5, 0.0, 1.0) * min(2.0 * plate.half_ / foot, 1.0) * (1.0 - ice.ledge);
  deep *= mix(1.0, 0.1 + 0.75 * plate.age, inside);
  deep *= fallen * (1.0 - 0.8 * parted.gray);
  // Behind a house, it lies in a tail. Before it, and around its corners, the wind has swept it away.
  deep += settled.lift - 0.4 * settled.coarse;
  // Its weight pushes the sheet down. Water comes up through a crack that works, soaks the snow
  // beside it, and freezes there. It reaches farther where the sheet lies low.
  float reach = 0.4 + 8.0 * pow(smoothstep(0.25, 0.95, broad.g), 1.5) * (1.0 - 0.5 * blown) * smoothstep(0.35, 0.8, plate.lot);
  float from = min(plate.crack, ice.crack) / reach + 0.45 * (drift.r - 0.5);
  float soaked = smoothstep(2.0, 0.2, from) * (1.0 - ice.ledge);
  deep -= 0.34 * soaked * soaked;

  // A crack that has healed is a line where the snow has sunk a little.
  float scar = 0.12 * plate.other * plate.own * exp(-plate.d * plate.d / (0.09 + foot * foot)) * min(0.5 / max(foot, 0.1), 1.0);
  // Its relief. The wind wears down what lies deep and hard.
  float worn = smoothstep(0.02, 0.3, deep) * smoothstep(0.2, 0.75, drift.b * 0.6 + broad.b * 0.4) * (1.0 - inside) * (1.0 - soaked) * (1.0 - settled.packed);
  float top = 0.0;
  float lit = 1.0;
  vec2 rises = vec2(0.0);
  if (near > 0.0) {
    top = snowTop(lee, foot, blown, worn) * near;
    float right = snowTop(lee + e * vec2(uWind.x, -uWind.y), foot, blown, worn) * near;
    float ahead = snowTop(lee + e * uWind.yx, foot, blown, worn) * near;
    rises = (vec2(right, ahead) - top) / e;
    // Wind undercuts what faces it, and lets the rest run out.
    rises *= 1.0 + 0.7 * blown * clamp(dot(rises, uWind) * 6.0, -0.6, 1.0);
    float sine = max(dot(up, uStarDirection), 0.03);
    if (blown > 0.0 && sine < 0.5 && foot < 0.4) {
      // A crest throws its shadow over the snow behind it.
      vec2 toStar = uStarDirection.xz / max(length(uStarDirection.xz), 1e-3);
      float far = clamp(0.09 / sine, 0.25, 0.9);
      float over = snowTop(lee + far * vec2(dot(toStar, uWind), dot(toStar, vec2(-uWind.y, uWind.x))), foot, blown, worn) - top - far * sine;
      lit = 1.0 - 0.8 * smoothstep(0.0, 0.05 + 0.5 * foot, over) * smoothstep(0.4, 0.15, foot);
    }
  }
  float level = length(uStarDirection.xz);
  float toward = dot(plate.toRidge, uStarDirection.xz) / max(level, 1e-3);
  if (toward > 0.05 && plate.ridge < 14.0) {
    // So does a ridge, from the uneven line of its highest blocks.
    float along = plate.ridge / toward;
    vec2 foot_ = p.xz + plate.toRidge * plate.ridge;
    float high = uIce.y * (0.7 + 0.5 * plate.press) * (0.25 + 1.5 * noiseAt(cutAt(foot_ / 9.0), foot / 9.0).a);
    float over = high - along * max(dot(up, uStarDirection), 0.02) / max(level, 1e-3);
    lit *= 1.0 - 0.85 * smoothstep(0.0, 0.08 + 0.05 * along + 0.3 * foot, over) * smoothstep(0.3, 1.2, along);
  }
  // From above, the long swells are left, some tens of meters wide and a hand high.
  vec2 swells = fallOf(p.xz, broad.r * 0.8 + drift.r * 0.18 * blown) * smoothstep(0.1, 0.5, foot) * smoothstep(6.0, 2.0, foot);
  // Ice shows through the last centimeters, so the snow has no edge. From far away, a pixel holds
  // crests and the ice between them.
  float soft = 0.035 + 0.09 * blown * (1.0 - near) + 0.09 * soaked;
  float snow = smoothstep(-0.5 * soft, 1.5 * soft, deep + top);
  float lying = snow;
  // On blocks it stays where they lie flat.
  snow = mix(snow, snow * smoothstep(0.55, 0.2, length(ice.fall) + 0.4 * (drift.a - 0.5)), ice.heap) * (1.0 - ice.side);

  // Bare ice is dark where it is clear. What has frozen fast is full of bubbles, and white.
  float bubbles = smoothstep(0.25, 0.85, 0.35 * plate.floe + 0.35 * drift.g + 0.3 * broad.b);
  vec3 bareClear = mix(uSeaColor * 1.5, uIceColor * vec3(0.6, 0.78, 0.87), 0.85);
  bare *= mix(vec3(0.6, 0.74, 0.82), vec3(0.93), bubbles);
  bare = mix(bareClear, bare, 0.35 + 0.65 * bubbles);
  bare = mix(bare, mix(gray, uIceColor * 0.9, plate.age), inside);
  // Blocks are pieces of an old sheet, pale with bubbles, and rime grows on them.
  bare = mix(bare, mix(uIceColor, uFrostColor, 0.45), 0.8 * ice.heap);
  // What has soaked the snow is a pale, dull crust. Next to the crack, the ice is new and thin.
  bare = mix(bare, mix(uIceColor, uFrostColor, 0.55) * 0.82, min(1.4 * soaked, 1.0) * smoothstep(0.0, 0.7, from));
  if (foot < 0.16 && snow < 0.98) {
    // One looks into it. Old cracks stand in the clear ice as pale sheets, and the deeper ones move
    // against the upper ones when the eye moves.
    vec3 eye = normalize(cameraPosition - p);
    vec2 into = -eye.xz / 1.31 / sqrt(max(1.0 - dot(eye.xz, eye.xz) / 1.72, 0.2));
    float clear = smoothstep(0.16, 0.05, foot) * (1.0 - 0.7 * inside);
    for (int i = 0; i < 2; i++) {
      float k = float(i);
      vec2 q = p.xz + into * (0.12 + 0.55 * k) + 40.0 * k;
      vec4 torn = noiseAt(cutAt(q / 5.0), foot / 5.0);
      float sheet = net((q + 2.4 * (torn.rg - 0.5)) / 5.3) * 5.3;
      float there = smoothstep(0.42, 0.66, torn.b);
      bare = mix(bare, uFrostColor * 0.85, clear * there * (0.42 - 0.2 * k) * smoothstep(0.03 + 0.3 * torn.a * torn.a + foot + 0.1 * k, 0.0, sheet));
      float bubble = noiseAt(cutAt(q / 0.5), foot / 0.5).a;
      bare = mix(bare, uFrostColor * 0.8, clear * (0.5 - 0.25 * k) * smoothstep(0.68, 0.8, bubble) * smoothstep(0.35, 0.65, torn.a));
    }
  }
  // The foot is spray that froze where it fell: lumpy, gray, and full of the sand of the beach.
  float lumps = ice.ledge > 0.0 ? lumpsAt(p.xz, foot) : 0.0;
  bare = mix(bare, mix(uIceColor * 0.8, uPlain, 0.15 + 0.5 * smoothstep(0.45, 0.7, lumps)), 0.8 * ice.ledge);
  // Soaked snow is gray, and light goes deep into it.
  vec3 white = uFrostColor * (0.97 + 0.1 * (broad.a - 0.5) + 0.05 * (plate.floe - 0.5) - scar) * mix(vec3(1.0), vec3(0.66, 0.74, 0.8), smoothstep(0.02, 0.6, soaked) * smoothstep(0.3, 0.02, deep));
  // Where people walk, its grains have grown together, and it is gray.
  white *= mix(vec3(1.0), vec3(0.72, 0.78, 0.85), 0.8 * settled.packed);
  vec3 color = mix(bare, white, snow);
  // Where it is thin, light comes back from the ice below and has lost its red.
  color *= 1.0 - 0.4 * lying * (1.0 - lying) * vec3(1.0, 0.55, 0.3);
  // Broken sides are clear and blue, and the light goes some way into them.
  vec3 deepBlue = uIceColor * vec3(0.34, 0.58, 0.74);
  color = mix(color, deepBlue, 0.8 * ice.side);
  float face = ice.ledge * (1.0 - ice.ledge) * 4.0;
  color = mix(color, deepBlue, 0.75 * face);
  vec2 landward = fall / max(length(fall), 1e-4);
  // The step between two plates. Snow evens it out.
  float along = clamp(plate.d / 0.35, 0.0, 1.0);
  float steps = 0.05 * (plate.own - plate.other) * 6.0 * along * (1.0 - along) / 0.35;
  vec2 bends = ice.fall - plate.way * steps * (1.0 - ice.ledge) * (1.0 - snow) * smoothstep(0.5, 0.1, foot) + (rises + swells) * lying * (1.0 - ice.heap);
  bends += leans;
  vec3 bentUp = up - vec3(bends.x, 0.0, bends.y) - vec3(landward.x, 0.0, landward.y) * 1.3 * face;
  n = normalize(mix(n, normalize(bentUp), close));
  if (ice.ledge * close > 0.0) {
    vec2 climbs = vec2(lumpsAt(p.xz + vec2(e, 0.0), foot), lumpsAt(p.xz + vec2(0.0, e), foot)) - lumps;
    n = normalize(n - vec3(climbs.x, 0.0, climbs.y) / e * 0.16 * ice.ledge * close * (1.0 - snow));
  }
  // Between blocks and in the hollows of the snow, less of the sky is seen.
  open *= 1.0 - close * max(max(0.45 * ice.side, 0.27 * face), 0.3 * worn * blown * near * smoothstep(0.06, 0.0, top));

  // The crack at the foot opens and closes with the water below, not everywhere at once.
  float breath = 0.5 + 0.5 * sin(HALF_TURN * 2.0 * uIce.w + p.x * 0.021 + p.z * 0.017);
  float torn = noiseAt(cutAt(p.xz / 7.0), foot / 7.0).a - 0.5;
  float gape = 0.06 + uIce.z * breath + 0.25 * max(torn, 0.0);
  float line = clamp((gape - ice.crack - torn * 0.5) / max(foot, 0.03) + 0.5, 0.0, 1.0) * min(gape * 2.0 / max(foot, 0.03), 1.0);
  // Those between the floes open and close as well, each in its own time. They are wide in some
  // places and narrow in others, and closed nowhere.
  float other = 0.5 + 0.5 * sin(HALF_TURN * 2.0 * (uIce.w + plate.lot * 7.0));
  float width = (0.025 + 1.5 * uIce.z * (0.3 + 0.7 * other)) * (0.4 + 1.5 * drift.r * drift.r);
  line = max(line, (1.0 - ice.ledge) * clamp((width - plate.crack - torn * 0.06) / max(foot, 0.03) + 0.5, 0.0, 1.0) * min(width * 2.0 / max(foot, 0.03), 1.0));
  // Water that has come up through them lies beside them and freezes gray.
  float rim = smoothstep(1.3 + torn, 0.2, ice.crack) * (1.0 - ice.ledge);
  color = mix(color, bare * 0.72, 0.55 * rim * (0.4 + 0.6 * breath));
  seen.water = max(seen.water, line * close * (1.0 - ice.heap * 0.6));
  seen.lit = mix(1.0, lit, close * (1.0 - ice.heap));
  seen.snow = mix(seen.snow, snow, close);
  seen.color = mix(distant, color, close);
  return seen;
}
`;
