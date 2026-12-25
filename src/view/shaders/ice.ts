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

import { SHELL } from './shell.ts';

/** Its shape. Needs `SURF`. */
export const ICE = /* glsl */ `
${SHELL}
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
  float pair; // one that belongs to the border between them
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

/** The plate that a place belongs to. Ice tears along its weak places, so no border is straight. */
Plate plateAt(vec2 at) {
  const float SIZE = 43.0;
  vec2 q = at + 5.0 * vec2(sin(at.y / 19.0 + 1.3 * sin(at.x / 31.0)), sin(at.x / 17.0 + 1.7 * sin(at.y / 37.0)))
    + 0.7 * vec2(sin(at.y / 3.7 + 2.0 * sin(at.x / 6.1)), sin(at.x / 4.3 + 2.0 * sin(at.y / 5.3)));
  q /= SIZE;
  vec2 home = floor(q);
  vec2 a = vec2(9.0);
  vec2 b = vec2(9.0);
  vec2 first = home;
  vec2 second = home;
  for (int y = -1; y <= 1; y++)
    for (int x = -1; x <= 1; x++) {
      vec2 cell = home + vec2(x, y);
      vec2 to = cell + 0.12 + 0.76 * lotOf(cell + 5.0).xy - q;
      if (dot(to, to) < dot(a, a)) { b = a; second = first; a = to; first = cell; }
      else if (dot(to, to) < dot(b, b)) { b = to; second = cell; }
    }
  vec2 way = normalize(b - a + 1e-5);
  return Plate(max(dot(0.5 * (a + b), way), 0.0) * SIZE, way, lotOf(first + 5.0).z, lotOf(second + 5.0).z, lotOf(first + second + 0.5).x);
}

/** How far two plates have pushed up a ridge between them, from 0 to 1. */
float ridgeAt(Plate plate, vec2 at) {
  float many = 0.3 + 0.25 * uSheet.x;
  if (plate.pair > many) return 0.0;
  float wide = (0.9 + 1.6 * uSheet.x) * (1.0 + 0.4 * wanderAt(at * 2.3 + 11.0));
  return exp(-plate.d * plate.d / (wide * wide)) * smoothstep(-0.45, 0.3, wanderAt(at * 1.6 + 150.0));
}

/**
 * The ice over water of some depth. \`step\` is the size of the triangle or the pixel that asks, and
 * \`blocks\` is how much broken ice a line of the shell has left there.
 */
Ice iceAt(vec2 at, float sea, float step, float blocks) {
  Ice ice = Ice(0.05, vec2(0.0), 0.0, 0.0, 0.0, 1e3, Plate(1e3, vec2(1.0, 0.0), 0.0, 0.0, 1.0));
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
    ice.plate = plateAt(at);
    // Of two neighbors, one floats a little higher.
    float middle = 0.5 * (ice.plate.own + ice.plate.other);
    ice.lift += (1.0 - ice.ledge) * 0.1 * mix(middle, ice.plate.own, smoothstep(0.0, 0.35, ice.plate.d));
    heap = max(heap, 0.9 * ridgeAt(ice.plate, at));
    // Each tide works at the hinge between the ice on the land and the ice that floats, and breaks it.
    float hinge = ice.crack / (1.1 + 0.9 * uSheet.x);
    heap = max(heap, 0.72 * exp(-hinge * hinge) * smoothstep(-0.1, 0.5, wanderAt(at * 1.9 + 33.0)));
  }
  heap *= 1.0 - ice.ledge;
  // What a whole shell pushes out is larger than what wind and tides can lift.
  float tall = blocks > heap ? max(uIce.y, 1.7) : uIce.y;
  heap = max(heap, blocks);
  if (heap < 0.02) return ice;
  heap = min(heap, 1.0);
  float seen = smoothstep(2.6, 1.3, step);
  // Slabs lie as they fell. Each one is a flat piece with a slope of its own.
  float size = 1.5 + 0.9 * tall;
  vec2 q = at / size;
  vec2 home = floor(q);
  float near = 8.0;
  float next = 8.0;
  vec2 best = vec2(0.0);
  vec2 which = home;
  for (int y = -1; y <= 1; y++)
    for (int x = -1; x <= 1; x++) {
      vec2 cell = home + vec2(x, y);
      vec2 to = q - cell - 0.1 - 0.8 * lotOf(cell).xy;
      // Longer than wide.
      float d = dot(to, to) * 0.8 + abs(to.x * 0.7 + to.y * 0.3) * 0.3;
      if (d < near) { next = near; near = d; best = to; which = cell; } else next = min(next, d);
    }
  vec3 lot = lotOf(which + 17.0);
  vec3 more = lotOf(which + 71.0);
  // They get fewer toward the rim of the heap, and none of them fades away.
  float there = smoothstep(lot.x - 0.06, lot.x + 0.06, heap * 1.25);
  vec2 tilt = (more.xy - 0.5) * 1.1 * there;
  float high = tall * there * (0.12 + 0.88 * lot.y * lot.y) * (0.35 + 0.65 * heap);
  float slab = high + dot(tilt, best) * size;
  ice.lift = max(ice.lift, mix(tall * heap * 0.32, max(slab, 0.05), seen));
  ice.fall = tilt * seen;
  ice.heap = heap * mix(0.7, there, seen);
  float gap = (next - near) * size;
  ice.side = there * smoothstep(0.34 + step, 0.1, gap) * smoothstep(0.05, 0.4, high) * seen;
  return ice;
}
`;

/** Its color. Needs `ICE` and everything that the ground has. */
export const ICE_LOOK = /* glsl */ `
float lumpsAt(vec2 at, float foot) {
  return noiseAt(vec3(at.x / 2.9, 0.37, at.y / 2.9), foot / 2.9).r * 0.6 + noiseAt(vec3(at.x / 0.9, 0.61, at.y / 0.9), foot / 0.9).a * 0.4;
}

/** Height of an old crack at some distance from its middle: a trough between two shoulders. */
float troughAt(float d, float wide) {
  float shoulder = (d - 2.1 * wide) / (0.9 * wide);
  return wide * (0.12 * exp(-shoulder * shoulder) - 0.26 * exp(-d * d / (wide * wide)));
}

/** The same net of cracks twice, coarse and fine: height, change along x and z, and the coarse distance. */
vec4 cracksAt(vec2 at, float foot) {
  vec2 bent = at + 3.0 * (noiseAt(vec3(at.x / 41.0, 0.23, at.y / 41.0), foot / 41.0).rg - 0.5);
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

/** The same ice a short way beside. */
Ice shifted(Ice ice, vec2 by) {
  ice.plate.d = abs(ice.plate.d - dot(ice.plate.way, by));
  return ice;
}

/**
 * Snow on the ice: above 0 where it lies, and the relief of its top in meters.
 */
vec2 snowOn(vec2 at, float foot, Ice ice, float works, float shelf, float fallen) {
  vec2 along = vec2(dot(at, uWind), dot(at, vec2(-uWind.y, uWind.x)));
  float blown = smoothstep(0.02, 0.2, uSheet.x);
  // Drifts are longer along the wind that has laid them. Where none blows, no direction is special.
  vec2 longer = mix(vec2(34.0, 7.0), vec2(90.0, 17.0), uSheet.x);
  float drift = noiseAt(vec3(along.x / longer.x, 0.31, along.y / 34.0), foot / 34.0).r * 0.6 + noiseAt(vec3(along.x / longer.y, 0.77, along.y / 7.0), foot / 7.0).g * 0.4;
  float d = ice.plate.d;
  float behind = 0.5 - 0.5 * dot(ice.plate.way, uWind) * blown;
  float gathers = step(ice.plate.pair, 0.3 + 0.25 * uSheet.x) * exp(-d / 4.0) * behind;
  // It fills the furrow of a crack that has healed.
  float fills = (1.0 - works) * exp(-d * d / 0.12);
  float swept = drift - 0.38 - 0.22 * smoothstep(0.0, 5.0, shelf) + 0.08 * ice.ledge + 0.3 * gathers + 0.12 * fills;
  // Where water has come up, there is none. It spreads farther on one side than on the other.
  float wide = noiseAt(vec3(at.x / 23.0, 0.63, at.y / 23.0), foot / 23.0).g;
  float wet = 9.0 * smoothstep(0.35, 0.8, wide) - 1.0;
  float from = min(mix(1e3, d, works), ice.crack);
  float lain = 0.16 * (from - wet) + 1.6 * (drift - 0.5) + 0.6 * ice.ledge;
  float much = mix(clamp(lain, -1.0, 1.0), swept, blown) - 0.7 * (1.0 - fallen);
  float carved = noiseAt(vec3(along.x / 3.4, 0.45, along.y / mix(2.8, 0.8, blown)), foot / mix(2.8, 0.8, blown)).r - 0.5;
  return vec2(much, carved * mix(0.09, 0.16, blown));
}

/**
 * Color of the frozen sea. Changes the normal, and returns in \`water\` the share that is open water
 * at the bottom of a crack, and in \`dust\` the share under the same dust as the land.
 */
vec3 iceLook(vec3 p, vec3 planet, vec2 fall, Ice ice, Shell shell, float shelled, float sea, float away, vec3 up, inout vec3 n, inout float open, out float water, out float dust) {
  float foot = max(length(dFdx(p)), length(dFdy(p)));
  // Sea ice breaks into plates. Dark water shows where they part, wide in some places, closed in others.
  vec4 drifted = texture(uNoise, planet / 3300.0);
  vec2 bent = p.xz + (drifted.rg - 0.5) * 900.0;
  float wide = mix(4.0, 60.0, smoothstep(0.45, 0.85, drifted.a));
  float leads = smoothstep(wide + foot, wide * 0.5, net(bent / 1500.0) * 1500.0) * smoothstep(0.3, 0.6, drifted.a)
    + 0.5 * smoothstep(9.0 + foot, 3.0, net(bent / 380.0 + 7.0) * 380.0) * smoothstep(0.42, 0.7, drifted.b);
  leads = min(leads, 1.0) * (1.0 - smoothstep(14.0, 60.0, foot)) * (1.0 - smoothstep(8000.0, 15000.0, length(p.xz)));
  // Beside the town, ice that is held by the shore stays whole but for the cracks of the tide.
  float held = uIce.x * smoothstep(500.0, 240.0, length(p.xz));
  leads *= 1.0 - held;
  // A shell that is thick does not part like floes. It breaks along lines of its own.
  leads *= 1.0 - uShell.x;
  vec3 tilted = shelled * vec3(dot(uTurn[0], shell.slope), dot(uTurn[1], shell.slope), dot(uTurn[2], shell.slope));
  n = normalize(mix(n, up, shelled) - tilted);
  float fresh = shelled * shell.fresh;
  open *= 1.0 - 0.35 * shelled * clamp(-shell.high * 0.2, 0.0, 1.0);
  // From orbit these drifts would look like woven cloth.
  float snowed = 0.9 + (0.22 * texture(uNoise, planet / 1500.0).g - 0.1 * texture(uNoise, planet / 420.0).r - 0.06) * (1.0 - smoothstep(4000.0, 20000.0, away));

  float close = uIce.x * smoothstep(1400.0, 500.0, away);
  water = leads * 0.75 * (1.0 - uSheet.y);
  vec3 bare = uIceColor * snowed;
  // From far away, the cracks of an old sheet are lines where a little less dust lies.
  dust = uSheet.y * (0.86 - 0.4 * leads);
  if (uSheet.y > 0.0) {
    vec2 slope = -ice.fall;
    float young = 0.0;
    if (foot < 1.2) {
      vec4 cracks = cracksAt(p.xz, foot);
      slope -= cracks.yz * (1.0 - ice.heap);
      // One in a few has opened lately. Dust has not covered it yet.
      float lately = smoothstep(0.56, 0.62, noiseAt(vec3(p.x / 83.0, 0.87, p.z / 83.0), foot / 83.0).b);
      float torn = noiseAt(vec3(p.x / 1.7, 0.41, p.z / 1.7), foot / 1.7).a;
      young = lately * smoothstep(0.45 + foot, 0.1, cracks.w + 0.5 * torn) * (1.0 - ice.heap);
      open *= 1.0 - 0.3 * clamp(-cracks.x * 3.0, 0.0, 1.0);
    }
    // From the steepest slabs, some of it has slid off. Only where the ice has broken is it clean.
    float slid = ice.heap * smoothstep(0.3, 0.62, length(ice.fall) + 0.55 * noiseAt(vec3(p.x / 2.3, 0.7, p.z / 2.3), foot / 2.3).r - 0.2);
    dust = min(mix(dust, 1.0, smoothstep(1500.0, 400.0, away)), 1.0 - max(max(max(0.85 * young, 0.65 * fresh), 0.8 * ice.side), 0.4 * slid)) * uSheet.y;
    // Clear ice takes the red out of the light that goes through it.
    vec3 blue = mix(uIceColor, vec3(0.42, 0.6, 0.72), 0.6);
    vec3 clean = mix(blue, blue * vec3(0.55, 0.76, 0.86), 0.7 * ice.side);
    vec3 leaning = up - tilted + vec3(slope.x, 0.0, slope.y);
    vec3 dusty = normalize(n + vec3(slope.x, 0.0, slope.y));
    if (uSheet.y >= 0.5) {
      n = normalize(mix(normalize(leaning), dusty, dust));
      open *= 1.0 - 0.4 * ice.side;
      return clean;
    }
  }
  bare = mix(bare, uIceColor * vec3(0.62, 0.8, 0.9), 0.55 * fresh);
  if (close <= 0.0) return bare;

  Plate plate = ice.plate;
  float ridged = ridgeAt(plate, p.xz);
  // A crack that still works is wide in some places and closed in others.
  float works = smoothstep(0.62, 0.64, plate.pair);
  float wavers = noiseAt(vec3(p.x / 13.0, 0.37, p.z / 13.0), foot / 13.0).r;
  float shelf = max(-sea, 0.0);

  // Snow: how much of it lies here, and which way it falls off.
  float fallen = climateAt(planet).r;
  vec2 lies = snowOn(p.xz, foot, ice, works, shelf, fallen);
  float e = max(0.14, foot);
  float near = smoothstep(0.7, 0.25, foot);
  vec2 rising = vec2(0.0);
  vec2 relief = vec2(0.0);
  if (near > 0.0) {
    vec2 right = snowOn(p.xz + vec2(e, 0.0), foot, shifted(ice, vec2(e, 0.0)), works, shelf, fallen);
    vec2 ahead = snowOn(p.xz + vec2(0.0, e), foot, shifted(ice, vec2(0.0, e)), works, shelf, fallen);
    rising = vec2(right.x, ahead.x) - lies.x;
    relief = (vec2(right.y, ahead.y) - lies.y) / e * near;
  }
  // In the lee, a drift ends in a steep edge. Toward the wind, it gets thin slowly.
  float lee = smoothstep(-0.2, 0.6, dot(rising / max(length(rising), 1e-5), -uWind)) * smoothstep(0.02, 0.2, uSheet.x);
  float soft = mix(mix(0.07, 0.17, smoothstep(0.02, 0.2, uSheet.x)), 0.03, lee);
  float snow = smoothstep(-soft, soft, lies.x) * (1.0 - ice.side);
  float edge = snow * (1.0 - snow) * 4.0;
  vec2 snowSlope = rising / e * near * edge * 0.5 / soft * 0.24 + relief * snow;

  // Bare ice is dark where it is clear. What has frozen fast is full of bubbles, and white.
  float clear = noiseAt(vec3(p.x / 58.0, 0.11, p.z / 58.0), foot / 58.0).b;
  float patches = noiseAt(vec3(p.x / 7.3, 0.53, p.z / 7.3), foot / 7.3).g;
  float bubbles = smoothstep(0.3, 0.8, 0.5 * plate.own + 0.35 * patches + 0.3 * clear);
  vec3 bareClear = mix(uSeaColor * 1.5, uIceColor * vec3(0.5, 0.68, 0.76), 0.62);
  bare *= mix(vec3(0.6, 0.74, 0.82), vec3(0.93), bubbles);
  bare = mix(bareClear, bare, 0.35 + 0.65 * bubbles);
  if (foot < 0.16) {
    // One looks into it. Old cracks stand in the clear ice as pale sheets, and the deeper ones move
    // against the upper ones when the eye moves.
    vec3 eye = normalize(cameraPosition - p);
    vec2 into = -eye.xz / 1.31 / sqrt(max(1.0 - dot(eye.xz, eye.xz) / 1.72, 0.2));
    float shown = smoothstep(0.16, 0.05, foot);
    for (int i = 0; i < 2; i++) {
      float k = float(i);
      vec2 q = p.xz + into * (0.12 + 0.55 * k) + 40.0 * k;
      vec4 torn = noiseAt(vec3(q.x / 5.0, 0.21 + 0.3 * k, q.y / 5.0), foot / 5.0);
      float sheet = net((q + 2.4 * (torn.rg - 0.5)) / 5.3) * 5.3;
      float there = smoothstep(0.42, 0.66, torn.b);
      bare = mix(bare, uFrostColor * 0.85, shown * there * (0.42 - 0.2 * k) * smoothstep(0.03 + 0.3 * torn.a * torn.a + foot + 0.1 * k, 0.0, sheet));
      float bubble = noiseAt(vec3(q.x / 0.5, 0.7 + 0.1 * k, q.y / 0.5), foot / 0.5).a;
      bare = mix(bare, uFrostColor * 0.8, shown * (0.5 - 0.25 * k) * smoothstep(0.68, 0.8, bubble) * smoothstep(0.35, 0.65, torn.a));
    }
  }
  // Water that has come up through a crack that works freezes beside it, gray and smooth.
  float young = works * (1.0 - ice.ledge) * smoothstep(0.25 + 1.6 * wavers * wavers, 0.0, plate.d + foot * 0.5) * smoothstep(3.0, 0.8, foot);
  bare = mix(bare, bareClear * 0.85, 0.7 * young);
  // A crack that has healed is a thin scar. It is pale, and nowhere the same.
  float scar = (1.0 - works) * smoothstep(0.02 + 0.16 * wavers * wavers + 0.7 * foot, 0.0, plate.d) * smoothstep(0.35, 0.6, wavers) * smoothstep(0.7, 0.2, foot);
  bare = mix(bare, uFrostColor * 0.88, 0.6 * scar);
  // The foot is spray that froze where it fell: lumpy, gray, and full of the sand of the beach.
  float lumps = ice.ledge > 0.0 ? lumpsAt(p.xz, foot) : 0.0;
  bare = mix(bare, mix(uIceColor * 0.8, uPlain, 0.15 + 0.5 * smoothstep(0.45, 0.7, lumps)), 0.8 * ice.ledge);
  vec3 color = mix(bare, uFrostColor, close * snow);
  // Light goes into its edges and comes out bluer, and right below them it is dark.
  color *= 1.0 - 0.16 * edge * near * vec3(1.0, 0.8, 0.65);
  // Broken sides are clear and blue, and the light goes some way into them.
  vec3 deep = uIceColor * vec3(0.34, 0.58, 0.74);
  color = mix(color, deep, 0.8 * ice.side * close);
  float face = ice.ledge * (1.0 - ice.ledge) * 4.0;
  color = mix(color, deep, 0.75 * face * close);
  vec2 landward = fall / max(length(fall), 1e-4);
  // The step between two plates, and the furrow where they meet. Snow evens both out.
  float along = clamp(plate.d / 0.35, 0.0, 1.0);
  float steps = 0.05 * (plate.own - plate.other) * 6.0 * along * (1.0 - along) / 0.35;
  float furrow = plate.d / 0.1;
  steps -= (1.0 - 0.7 * works) * 0.07 * furrow * exp(-furrow * furrow) / 0.1;
  vec2 bends = ice.fall - plate.way * steps * (1.0 - ice.ledge) * (1.0 - 0.75 * snow) * smoothstep(0.5, 0.1, foot) + snowSlope;
  vec3 bentUp = up - tilted - vec3(bends.x, 0.0, bends.y) - vec3(landward.x, 0.0, landward.y) * 1.3 * face;
  n = normalize(mix(n, normalize(bentUp), close));
  if (ice.ledge * close > 0.0) {
    vec2 rises = vec2(lumpsAt(p.xz + vec2(e, 0.0), foot), lumpsAt(p.xz + vec2(0.0, e), foot)) - lumps;
    n = normalize(n - vec3(rises.x, 0.0, rises.y) / e * 0.16 * ice.ledge * close * (1.0 - snow));
  }
  open *= 1.0 - 0.45 * max(max(ice.side, face * 0.6), 0.5 * ridged * (1.0 - ice.side)) * close;

  // The crack at the foot opens and closes with the water below, not everywhere at once.
  float breath = 0.5 + 0.5 * sin(HALF_TURN * 2.0 * uIce.w + p.x * 0.021 + p.z * 0.017);
  float torn = noiseAt(vec3(p.x / 7.0, 0.5, p.z / 7.0), foot / 7.0).a - 0.5;
  float gape = 0.06 + uIce.z * breath + 0.25 * max(torn, 0.0);
  float line = clamp((gape - ice.crack - torn * 0.5) / max(foot, 0.03) + 0.5, 0.0, 1.0) * min(gape * 2.0 / max(foot, 0.03), 1.0);
  // Those between the plates open and close as well, each in its own time.
  float other = 0.5 + 0.5 * sin(HALF_TURN * 2.0 * (uIce.w + plate.pair * 7.0));
  float width = works * (0.02 + 1.5 * uIce.z * (0.3 + 0.7 * other)) * smoothstep(0.42, 0.72, wavers + 0.35 * torn);
  line = max(line, step(0.005, width) * (1.0 - ice.ledge) * clamp((width - plate.d) / max(foot, 0.03) + 0.5, 0.0, 1.0) * min(width * 2.0 / max(foot, 0.03), 1.0));
  // Water that has come up through them lies beside them and freezes gray.
  float rim = smoothstep(1.3 + torn, 0.2, ice.crack) * (1.0 - ice.ledge);
  color = mix(color, bare * 0.72, 0.55 * rim * close * (0.4 + 0.6 * breath));
  water = max(water, line * close * (1.0 - ice.heap * 0.6));
  return color;
}
`;
