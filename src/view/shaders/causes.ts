/**
 * Light in the space between the planets, and what stands in it. One screen for the whole system.
 *
 * Fine dust lies in the plane of the orbits, as around our Sun, where it is the zodiacal light. The
 * star lights it, less and less with the distance, and behind every ball a shadow lies in it. So
 * one sees light leave, fade, and arrive, and that night is the shadow of a world. Orbits, the way
 * of the town around its axis, and smaller pictures of a world that never turns lie in the same
 * space. All of it is worked out for each ray, so nothing has to be drawn twice.
 *
 * Lengths are radii of the settled world, and its center is the origin.
 */

import { RAY } from './passes.ts';

/** Most orbits, balls, and smaller pictures of the world in one system. */
export const MOST = { orbits: 9, balls: 10, twins: 8 };

export const CAUSES_FRAGMENT = /* glsl */ `
precision highp float;
precision highp sampler3D;
${RAY}
uniform sampler3D uNoise;
uniform vec4 uMiddle; // center of the world, and its radius, in meters
uniform vec4 uLight; // place of the star, and its radius; 0 without one
uniform vec3 uTint; // color of its light
uniform vec3 uLit; // direction to the star, as the world is lit
uniform vec4 uPlane; // the way that the plane of the orbits faces, and the radius of the own orbit
uniform vec4 uPole; // the axis of the world, and hours of its day, or 0 where none passes
uniform vec4 uTown; // direction of the town, and 1 where it has a day
uniform vec4 uBelt; // orbits between which water flows, 1 where there are some, and the orbit that gets as much light as Earth
uniform vec4 uOrbits[${MOST.orbits}]; // radius, angle of whoever is there, strength, and way around
uniform vec4 uBalls[${MOST.balls}]; // places and radii of everything round, the world first
uniform vec4 uTwins[${MOST.twins}]; // places and radii of smaller pictures of the world
uniform vec4 uTwinTowns[${MOST.twins}]; // the direction of the town on them, and how much of each shows
uniform vec4 uMoonWay; // place of a giant, and the radius of the way around it; 0 without one
uniform vec3 uGround; // what the world looks like from far away
uniform vec4 uGiant; // place and radius of that giant
uniform float uPixelRatio;
uniform vec3 uShown; // share of all of it, what one is in this picture, and seconds
in vec2 vUv;
layout(location = 0) out vec4 outColor;

const float PI = 3.14159265;

/** Distance to a ball, or a very long one. */
float hit(vec3 from, vec3 ray, vec4 ball) {
  vec3 to = ball.xyz - from;
  float along = dot(to, ray);
  float aside = dot(to, to) - along * along;
  float inside = ball.w * ball.w - aside;
  return inside > 0.0 && along > 0.0 ? along - sqrt(inside) : 1e9;
}

/** Two directions that lie in a plane. The second is a quarter of a turn further. */
void across(vec3 facing, out vec3 a, out vec3 b) {
  a = normalize(abs(facing.y) < 0.9 ? cross(facing, vec3(0.0, 1.0, 0.0)) : cross(facing, vec3(1.0, 0.0, 0.0)));
  b = cross(facing, a);
}

/**
 * A line of so many pixels. Where one pixel reaches over much of its plane, as at the edge of it, there is none.
 * \`off\` is as far as its middle is from here, in the same unit as \`pixel\`.
 */
float line(float off, float pixel, float wide) {
  return step(pixel, 0.15) * (1.0 - smoothstep(wide * uPixelRatio * 0.5, wide * uPixelRatio * 0.5 + 1.0, abs(off) / max(pixel, 1e-7)));
}

/** Share of the light that balls before a place leave to it, as the star sees it. */
float shadeAt(vec3 at) {
  vec3 way = at - uLight.xyz;
  float far = length(way);
  way /= max(far, 1e-4);
  float open = 1.0;
  for (int i = 0; i < ${MOST.balls}; i++) {
    vec4 ball = uBalls[i];
    if (ball.w <= 0.0) continue;
    vec3 to = ball.xyz - uLight.xyz;
    float along = dot(to, way);
    if (along <= 0.0 || along > far) continue;
    float aside = length(to - way * along);
    float soft = 0.06 * ball.w + 0.035 * (far - along);
    open *= smoothstep(ball.w - soft, ball.w + soft, aside);
  }
  return open;
}

void main() {
  vec3 ray = rayAt(vUv);
  vec3 from = (uEye - uMiddle.xyz) / uMiddle.w;
  // One pixel, as an angle.
  float pixel = length(fwidth(ray)) * 0.7071;
  float nearest = 1e9;
  for (int i = 0; i < ${MOST.balls}; i++) if (uBalls[i].w > 0.0) nearest = min(nearest, hit(from, ray, uBalls[i]));
  float own = hit(from, ray, vec4(0.0, 0.0, 0.0, 1.0));
  vec3 light = vec3(0.0);
  float covered = 0.0;

  if (uLight.w > 0.0) {
    vec3 toStar = uLight.xyz - from;
    float away = length(toStar);
    toStar /= away;
    float wide = uLight.w / away;
    float apart = acos(clamp(dot(ray, toStar), -1.0, 1.0));

    // The plane of the orbits.
    vec3 facing = uPlane.xyz;
    float steep = dot(ray, facing);
    float t = dot(uLight.xyz - from, facing) / (abs(steep) < 1e-5 ? 1e-5 : steep);
    if (t > 0.0 && t < nearest) {
      vec3 at = from + ray * t;
      vec3 out_ = at - uLight.xyz;
      float r = length(out_);
      vec3 a;
      vec3 b;
      across(facing, a, b);
      vec2 flat_ = vec2(dot(out_, a), dot(out_, b));
      float turn = atan(flat_.y, flat_.x);
      float foot = t * pixel; // across the ray
      float slant = max(abs(steep), 0.03);
      // Distance from the star, in orbits of this world.
      float far = r / uPlane.w;
      float shade = shadeAt(at);
      // Grains drift in long threads along their orbits.
      vec2 swirl = vec2(cos(turn), sin(turn));
      float threads = texture(uNoise, vec3(swirl * 0.35, far * 1.9 + 0.13)).r * 0.6
        + texture(uNoise, vec3(swirl * 0.9 + 0.37, far * 6.5)).g * 0.4;
      float falls = 1.0 / (0.14 + far * far);
      float ends = smoothstep(2.9, 1.0, far) * smoothstep(1.0, 1.6, r / uLight.w);
      // Before the face of a ball, so little of it lies in the way that nobody sees it.
      ends *= step(1e8, nearest);
      float dust = 0.030 * falls * ends * (0.62 + 0.76 * threads) * min(1.0 / slant, 5.0) * 0.45;
      // It gives back more light where the star stands behind it.
      dust *= 0.75 + 1.1 * pow(max(dot(ray, toStar), 0.0), 6.0);
      // Warm close to the star and cold far from it, around the light that Earth gets.
      float warmth = log(r / uBelt.w);
      vec3 dustTint = uTint * mix(mix(vec3(1.22, 0.80, 0.50), vec3(1.0, 0.92, 0.84), smoothstep(-1.1, 0.0, warmth)),
        vec3(0.52, 0.72, 1.18), smoothstep(-0.1, 0.75, warmth));
      if (uBelt.z > 0.0) {
        float soft = 0.03 * uPlane.w;
        float within = smoothstep(uBelt.x - soft, uBelt.x + soft, r) * (1.0 - smoothstep(uBelt.y - soft, uBelt.y + soft, r));
        dustTint = mix(dustTint, vec3(0.42, 1.0, 0.86), 0.8 * within * uBelt.z);
        dust *= 1.0 + 0.8 * within * uBelt.z;
        dust += 0.012 * within * uBelt.z * (0.6 + 0.8 * threads);
      }
      light += dustTint * dust * mix(0.06, 1.0, shade);

      // At the edge of the plane, all orbits would run together.
      float clear_ = smoothstep(0.012, 0.045, abs(steep));
      for (int i = 0; i < ${MOST.orbits}; i++) {
        vec4 one = uOrbits[i];
        if (one.z <= 0.0) continue;
        // Seen from the side, a pixel reaches over more of the plane.
        vec3 radial = out_ / max(r, 1e-4);
        float lean = length(radial - ray * dot(radial, ray));
        float off = (r - one.x) * lean;
        // Behind whoever flies there, the way is bright, and it fades with the time that has passed.
        float passed = mod((one.y - turn) * one.w, 2.0 * PI);
        float trail = mix(0.13, 1.0, exp(-passed * 0.95));
        light += (0.75 * line(off, foot, i == 0 ? 1.7 : 1.0) + 0.10 * exp(-abs(off) / (foot * 5.0)))
          * one.z * trail * clear_ * mix(vec3(1.0), uTint, 0.5) * mix(0.35, 1.0, shade);
      }
    }

    // Light around the star, which the eye cannot hold, and the threads of its own air.
    if (nearest > away - uLight.w * 1.05) {
      float x = max(apart / wide, 1.0);
      vec3 side = ray - toStar * dot(ray, toStar);
      vec3 threadsAt = normalize(side + 1e-6);
      float threads = texture(uNoise, threadsAt * 0.42 + 0.2).r * 0.55 + texture(uNoise, threadsAt * 1.3).b * 0.45;
      float air = exp(-(x - 1.0) * 3.0) * 0.55 + 0.20 * exp(-(x - 1.0) * mix(1.5, 0.5, threads));
      float veil = 0.11 / (1.0 + 0.35 * x * x) + 0.010 / (0.3 + apart * 2.0);
      vec3 glow = uTint * vec3(1.0, 0.93, 0.82);
      float edge = smoothstep(wide + pixel, wide - pixel, apart);
      light += glow * (air * (1.0 - edge) + veil);
      // Its face: hot in the middle, redder toward the edge, with grains that rise and sink.
      float deep = sqrt(max(1.0 - (apart * apart) / (wide * wide), 0.0));
      vec3 face = ray * (away - uLight.w * deep) + from - uLight.xyz;
      float grains = texture(uNoise, face / uLight.w * 1.7 + 0.01 * uShown.z).r * 0.6 + texture(uNoise, face / uLight.w * 5.1).g * 0.4;
      vec3 hot = pow(glow, vec3(mix(2.2, 1.0, deep))) * (1.55 + 0.95 * deep) * (0.82 + 0.36 * grains);
      light = mix(light, hot, edge);
      covered = max(covered, edge);
    }
  }

  // The way of a moon around its giant. Where the giant takes the star away, the way is dark.
  if (uMoonWay.w > 0.0) {
    float steep = dot(ray, uPole.xyz);
    float t = dot(uMoonWay.xyz - from, uPole.xyz) / (abs(steep) < 1e-5 ? 1e-5 : steep);
    if (t > 0.0 && t < nearest) {
      vec3 at = from + ray * t;
      vec3 out_ = at - uMoonWay.xyz;
      float r = length(out_);
      vec3 radial = out_ / max(r, 1e-4);
      float off = (r - uMoonWay.w) * length(radial - ray * dot(radial, ray));
      float foot = t * pixel;
      vec3 here = normalize(-uMoonWay.xyz);
      float passed = atan(dot(cross(radial, here), uPole.xyz), dot(radial, here));
      passed = passed < 0.0 ? passed + 2.0 * PI : passed;
      float behind = dot(out_, uLit);
      float aside = length(out_ - uLit * behind);
      float dark = behind < 0.0 ? 1.0 - smoothstep(uGiant.w - foot, uGiant.w + foot, aside) : 0.0;
      float trail = mix(0.22, 1.0, exp(-passed * 0.7));
      vec3 tint = mix(mix(vec3(1.0, 0.86, 0.62), uTint, 0.3), vec3(0.16, 0.30, 0.85), dark);
      light += (0.8 * line(off, foot, 2.0) + 0.12 * exp(-abs(off) / (foot * 5.0)) * step(foot, 0.15)) * max(trail, 0.9 * dark) * tint;
    }
  }

  // Smaller pictures of a world that always shows the same side to what it circles.
  for (int i = 0; i < ${MOST.twins}; i++) {
    vec4 twin = uTwins[i];
    float shows = uTwinTowns[i].w;
    if (shows <= 0.0) continue;
    vec3 to = twin.xyz - from;
    float away = dot(to, ray);
    if (away <= 0.0) continue;
    float off = length(to - ray * away);
    float foot = away * pixel;
    if (off > twin.w * 1.6 || away > nearest) continue;
    float disc = 1.0 - smoothstep(twin.w - foot, twin.w + foot * 0.5, off);
    float deep = sqrt(max(twin.w * twin.w - off * off, 0.0));
    vec3 n = normalize(from + ray * (away - deep) - twin.xyz);
    vec3 sun = uMoonWay.w > 0.0 ? uLit : normalize(uLight.xyz - twin.xyz);
    float eclipse = 1.0;
    if (uGiant.w > 0.0) {
      vec3 past = twin.xyz - uGiant.xyz;
      float behind = dot(past, uLit);
      if (behind < 0.0) eclipse = smoothstep(uGiant.w * 0.9, uGiant.w * 1.08, length(past - uLit * behind));
    }
    float day = smoothstep(-0.04, 0.25, dot(n, sun)) * max(dot(n, sun) * 0.8 + 0.2, 0.0) * eclipse;
    vec3 ball = uGround / max(max(uGround.r, max(uGround.g, uGround.b)), 0.05) * uTint * day * 0.85 + vec3(0.010, 0.014, 0.030);
    ball += vec3(0.16, 0.24, 0.5) * 0.35 * pow(clamp(off / twin.w, 0.0, 1.0), 6.0);
    // The town on it. By day it is a mark in the light, and by night a lamp.
    vec3 town = uTwinTowns[i].xyz;
    vec3 place = twin.xyz + town * twin.w;
    vec3 toTown = place - from;
    float spot = length(toTown - ray * dot(toTown, ray));
    float faces = smoothstep(-0.05, 0.1, dot(town, -ray));
    float dot_ = (1.0 - smoothstep(max(twin.w * 0.15, foot * 1.6), max(twin.w * 0.15, foot * 1.6) + foot, spot)) * faces;
    float sunny = smoothstep(-0.05, 0.1, dot(town, sun)) * eclipse;
    ball = mix(ball, mix(vec3(1.0, 0.55, 0.2), vec3(1.0, 0.9, 0.65), sunny), dot_);
    light = mix(light, ball, disc * shows);
    covered = mix(covered, 1.0, disc * shows);
  }

  // Without a star, only the disc of the galaxy lights the world, and only from its side.
  if (uLight.w <= 0.0 && own < 1e8) {
    float facing = dot(from + ray * own, uLit);
    covered = 0.94 * smoothstep(0.85, -0.25, facing);
    light += vec3(0.30, 0.36, 0.50) * 0.16 * pow(clamp(dot(ray, from + ray * own) + 1.0, 0.0, 1.0), 2.5) * smoothstep(-0.2, 0.9, facing);
  }

  // The axis of the world, and the way on which it carries the town through day and night.
  vec3 pole = uPole.xyz;
  if (uPole.w > 0.0 && uMoonWay.w <= 0.0) {
    vec3 side = cross(ray, pole);
    float off = abs(dot(from, normalize(side + 1e-6)));
    vec3 normal = cross(side, pole);
    float t = -dot(from, normal) / dot(ray, normal);
    float high = dot(from + ray * t, pole);
    float stick = smoothstep(0.99, 1.02, abs(high)) * (1.0 - smoothstep(1.30, 1.42, abs(high)));
    if (t > 0.0 && t < nearest) light += 0.55 * line(off, t * pixel, 1.4) * stick;
  }
  if (uTown.w > 0.0) {
    vec3 town = uTown.xyz;
    // A moon turns as well, but its day comes from the way around its giant, which is drawn already.
    if (uPole.w > 0.0 && uMoonWay.w <= 0.0) {
      float height = dot(town, pole);
      float across_ = sqrt(max(1.0 - height * height, 0.0)) * 1.03;
      float steep = dot(ray, pole);
      float t = (height * 1.03 - dot(from, pole)) / (abs(steep) < 1e-5 ? 1e-5 : steep);
      vec3 out_ = from + ray * t - pole * height * 1.03;
      float r = length(out_);
      vec3 radial = out_ / max(r, 1e-4);
      float foot = t * pixel;
      float off = (r - across_) * length(radial - ray * dot(radial, ray));
      vec3 here = normalize(town - pole * height);
      float passed = atan(dot(cross(radial, here), pole), dot(radial, here));
      passed = passed < 0.0 ? passed + 2.0 * PI : passed;
      float isDay = smoothstep(-0.03, 0.03, dot(normalize(pole * height + radial * across_), uLit));
      float front = t < own ? 1.0 : 0.10;
      float trail = mix(0.34, 1.0, exp(-passed * 0.8));
      vec3 tint = mix(vec3(0.22, 0.42, 1.0), vec3(1.0, 0.80, 0.42), isDay);
      float ring = line(off, foot, 2.0) + 0.14 * exp(-abs(off) / (foot * 5.0)) * step(foot, 0.15);
      // A short stroke for every hour of ours, and on a long day for every day of ours.
      float hours = uPole.w < 130.0 ? uPole.w : uPole.w / 24.0;
      float stroke = 0.0;
      if (hours < 130.0) {
        float near = abs(fract(passed / (2.0 * PI) * hours + 0.5) - 0.5) / hours * 2.0 * PI * across_;
        float whole = abs(fract(passed / (2.0 * PI) * hours / 6.0 + 0.5) - 0.5) * 6.0 < 0.5 ? 1.0 : 0.0;
        float reach = (r - across_) * step(across_, r);
        stroke = line(near, foot, 1.2) * step(across_, r) * (1.0 - smoothstep(0.045 + 0.05 * whole, 0.05 + 0.05 * whole, reach));
      }
      if (t > 0.0) light += (0.85 * ring * trail + 0.5 * stroke) * tint * front;
    }
    // The place itself: the only warm light here.
    vec3 place = town * 1.03;
    vec3 to = place - from;
    float away = dot(to, ray);
    float off = length(to - ray * away) / (away * pixel * uPixelRatio);
    float front = smoothstep(-0.02, 0.06, dot(town, normalize(from - town)));
    float beats = 0.9 + 0.1 * sin(uShown.z * 2.2);
    // Something dark around it, so that it is found on a bright ground as well.
    float around = front * 0.72 * (1.0 - smoothstep(6.0, 15.0, off));
    light *= 1.0 - around;
    covered = max(covered, around);
    // On the far side, its ring shines through faintly, so that nobody looks for it in vain.
    light += mix(0.3, 1.0, front) * vec3(1.0, 0.9, 0.74) * 0.8 * (1.0 - smoothstep(0.5, 1.3, abs(off - 8.5)));
    light += front * (vec3(1.0, 0.86, 0.6) * 1.6 * (1.0 - smoothstep(2.6, 3.8, off)) + vec3(1.0, 0.55, 0.2) * 0.55 * beats * exp(-off * off / 90.0));
  }

  light = min(light, vec3(4.0)) * uShown.x * uShown.y;
  outColor = vec4(light, covered * uShown.x);
}
`;
