/**
 * A frozen sea at its shore.
 *
 * Ice that lies on the beach is frozen to it and stands still. Ice that floats moves with every tide
 * and every long wave below it. So there is a step between the two, the ice foot, and a crack that
 * never heals. Farther out, wind pushes the ice until its thick parts run aground, and there it
 * breaks and piles up. Those heaps follow the depth of the water, and so they follow the coast.
 */

/** Its shape. Needs `SURF`. */
export const ICE = /* glsl */ `
uniform vec4 uIce; // 1 where the sea at the town is frozen, height of the heaps in meters, how far cracks open in meters, time as a share of their breath

vec3 lotOf(vec2 p) {
  vec3 q = fract(vec3(p.xyx) * vec3(0.1031, 0.1030, 0.0973));
  q += dot(q, q.yxz + 33.33);
  return fract((q.xxy + q.yzz) * q.zyx);
}

struct Ice {
  float lift; // height of its top above the still sea, in meters
  vec2 fall; // change of that height per meter
  float side; // 1 on a broken side, 0 on its top
  float heap; // how much of it is broken up here, from 0 to 1
  float ledge; // 1 on the part that is frozen to the beach
  float crack; // meters from the crack at its foot
};

/** From -1 to 1, so slow that a coast of some hundred meters has a few different stretches. */
float wanderAt(vec2 at) {
  return sin(at.x / 31.0 + 1.7 * sin(at.y / 47.0)) * sin(at.y / 27.0 + 1.3 * sin(at.x / 61.0));
}

/** The ice over water of some depth. \`step\` is the size of the triangle or the pixel that asks. */
Ice iceAt(vec2 at, float sea, float step) {
  Ice ice = Ice(0.05, vec2(0.0), 0.0, 0.0, 0.0, 1e3);
  float depth = max(-sea, 0.0);
  float wander = wanderAt(at);
  float way = -sea / max(uRun.w, 0.012);
  float ends = 6.0 + 3.0 * wander + 0.9 * sin(at.x * 0.23 + 2.0 * sin(at.y * 0.19)) + 0.25 * sin(at.x * 1.1 - at.y * 0.8);
  ice.ledge = smoothstep(ends + max(0.8, step), ends, way);
  ice.crack = abs(way - ends - 1.9 - 0.6 * sin(at.x * 0.17 + at.y * 0.13 + 1.5 * sin(at.x * 0.05)));
  float foot = 0.22 + 0.24 * uIce.y;
  ice.lift = mix(0.05, foot, ice.ledge);

  float bend = depth * (1.0 + 0.24 * wander);
  float first = (bend - 1.25) / 0.45;
  float second = (bend - 4.6) / 1.0;
  float heap = exp(-first * first) * (0.62 + 0.38 * wanderAt(at.yx * 0.7 + 90.0))
    + exp(-second * second) * smoothstep(-0.15, 0.6, wanderAt(at * 0.6 + 200.0));
  heap *= 1.0 - ice.ledge;
  if (heap < 0.02) return ice;
  heap = min(heap, 1.0);
  float seen = smoothstep(2.6, 1.3, step);
  // Slabs lie as they fell. Each one is a flat piece with a slope of its own.
  float size = 1.5 + 0.9 * uIce.y;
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
  float high = uIce.y * there * (0.12 + 0.88 * lot.y * lot.y) * (0.35 + 0.65 * heap);
  float slab = high + dot(tilt, best) * size;
  ice.lift = max(ice.lift, mix(uIce.y * heap * 0.32, max(slab, 0.05), seen));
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

/**
 * Color of the frozen sea. Changes the normal, and returns in \`water\` the share that is open water
 * at the bottom of a crack.
 */
vec3 iceLook(vec3 p, vec3 planet, vec2 fall, Ice ice, float sea, float away, vec3 up, inout vec3 n, inout float open, out float water) {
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
  // From orbit these drifts would look like woven cloth.
  vec4 broad = texture(uNoise, planet / 1500.0);
  vec4 patches = texture(uNoise, planet / 420.0);
  float snowed = 0.9 + (0.22 * broad.g - 0.1 * patches.r - 0.06) * (1.0 - smoothstep(4000.0, 20000.0, away));

  float close = uIce.x * smoothstep(1400.0, 500.0, away);
  water = leads * 0.75;
  vec3 bare = uIceColor * snowed;
  if (close <= 0.0) return bare;

  // Wind lays the snow of the land out over the ice, in drifts that get fewer, and packs it behind heaps.
  vec2 along = vec2(dot(p.xz, uWind), dot(p.xz, vec2(-uWind.y, uWind.x)));
  float drift = noiseAt(vec3(along.x / 90.0, 0.31, along.y / 34.0), foot / 34.0).r * 0.6 + noiseAt(vec3(along.x / 17.0, 0.77, along.y / 7.0), foot / 7.0).g * 0.4;
  // This pattern repeats every ninety meters, so from above it would be wallpaper. It stays near the
  // eye, and wide patches that do not repeat say where the snow lies. Without wind there is no drift.
  float blown = (1.0 - smoothstep(0.1, 0.8, foot)) * smoothstep(0.0, 0.02, uWindFeel.w);
  drift = 0.5 + (drift - 0.5) * blown + (broad.r - 0.5) * 0.45 + (patches.b - 0.5) * 0.5;
  float shelf = max(-sea, 0.0);
  float want = mix(0.62, 0.4, smoothstep(0.0, 5.0, shelf)) - 0.08 * ice.ledge + 0.12 * ice.heap;
  float soft = mix(0.2, 0.08, blown);
  float snow = smoothstep(1.0 - want - soft, 1.0 - want + soft, drift) * climateAt(planet).r * (1.0 - ice.side);
  // Bare ice is dark where it is clear, with white seams that have opened once and frozen again.
  float clear = noiseAt(vec3(p.x / 58.0, 0.11, p.z / 58.0), foot / 58.0).b;
  float seams = 0.0;
  if (foot < 0.6) {
    float fine = net(p.xz / 9.0 + 3.0) * 9.0;
    seams = smoothstep(0.1 + foot, 0.02, fine) * 0.6 * (1.0 - smoothstep(0.2, 0.6, foot));
  }
  bare *= mix(vec3(0.62, 0.78, 0.86), vec3(0.95), smoothstep(0.3, 0.7, mix(clear, patches.g, smoothstep(0.1, 0.6, foot))));
  bare = mix(bare, uFrostColor * 0.92, seams);
  // The foot is spray that froze where it fell: lumpy, gray, and full of the sand of the beach.
  float lumps = ice.ledge > 0.0 ? lumpsAt(p.xz, foot) : 0.0;
  bare = mix(bare, mix(uIceColor * 0.8, uPlain, 0.15 + 0.5 * smoothstep(0.45, 0.7, lumps)), 0.8 * ice.ledge);
  vec3 color = mix(bare, uFrostColor, close * snow);
  // Broken sides are clear and blue, and the light goes some way into them.
  vec3 deep = uIceColor * vec3(0.34, 0.58, 0.74);
  color = mix(color, deep, 0.8 * ice.side * close);
  float face = ice.ledge * (1.0 - ice.ledge) * 4.0;
  color = mix(color, deep, 0.75 * face * close);
  vec2 landward = fall / max(length(fall), 1e-4);
  vec3 bentUp = up - vec3(ice.fall.x, 0.0, ice.fall.y) - vec3(landward.x, 0.0, landward.y) * 1.3 * face;
  n = normalize(mix(n, normalize(bentUp), close));
  if (ice.ledge * close > 0.0) {
    float e = max(0.12, foot);
    vec2 rises = vec2(lumpsAt(p.xz + vec2(e, 0.0), foot), lumpsAt(p.xz + vec2(0.0, e), foot)) - lumps;
    n = normalize(n - vec3(rises.x, 0.0, rises.y) / e * 0.16 * ice.ledge * close * (1.0 - snow));
  }
  open *= 1.0 - 0.45 * max(ice.side, face * 0.6) * close;

  // The crack at the foot opens and closes with the water below, not everywhere at once.
  float breath = 0.5 + 0.5 * sin(HALF_TURN * 2.0 * uIce.w + p.x * 0.021 + p.z * 0.017);
  float torn = noiseAt(vec3(p.x / 7.0, 0.5, p.z / 7.0), foot / 7.0).a - 0.5;
  float gape = 0.06 + uIce.z * breath + 0.25 * max(torn, 0.0);
  float line = clamp((gape - ice.crack - torn * 0.5) / max(foot, 0.03) + 0.5, 0.0, 1.0) * min(gape * 2.0 / max(foot, 0.03), 1.0);
  // Others run out from the shore and across, between plates as large as a house.
  float plates = net(p.xz / 47.0 + torn * 0.05) * 47.0;
  float other = 0.5 + 0.5 * sin(HALF_TURN * 2.0 * uIce.w + p.x * 0.035 - p.z * 0.043 + 2.0);
  float width = 0.02 + 0.6 * uIce.z * other * smoothstep(0.45, 0.65, clear);
  line = max(line, (1.0 - ice.ledge) * clamp((width - plates) / max(foot, 0.03) + 0.5, 0.0, 1.0) * min(width * 2.0 / max(foot, 0.03), 1.0));
  // Water that has come up through them lies beside them and freezes gray.
  float rim = smoothstep(1.3 + torn, 0.2, ice.crack) * (1.0 - ice.ledge);
  color = mix(color, bare * 0.72, 0.55 * rim * close * (0.4 + 0.6 * breath));
  water = max(water, line * close * (1.0 - ice.heap * 0.6));
  return color;
}
`;
