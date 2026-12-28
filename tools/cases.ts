const T = 'TERRAIN_VERTEX, TERRAIN_FRAGMENT';
const S = `${T}, SEA`;
const water1 = 'waterAt(vPosition, up, eye, away, uPlain * 0.6, gustAt(vPosition.xz, planet, foot), above, shore)';
const water2 = 'waterAt(vPosition, up, eye, away, mix(dry, uPlain, smoothstep(0.4, 1.5, shore.depth)) * 0.6, gustAt(vPosition.xz, planet, foot), above, shore)';
const c = (from: string, to: string): [string, string] => [from, to];
const early: [string, string][] = [c(water1, 'vec3(0.1 * above.beam)')];
const late: [string, string][] = [c(water2, 'vec3(0.1 * above.beam)')];
const shore: [string, string][] = [c('Shore shore = shoreAt(vPosition.xz, vLift, coast, landward, edge, away, eye);', 'Shore shore = Shore(sea, max(-sea, 0.0), 0.0, 0.0, 0.0, vec2(0.0), 0.0, 0.0, 0.0, 0.0, 0.0, 0.0);')];
const look: [string, string][] = [c('IceTop top = iceLook(vPosition, planet, landward, frozen, away, up, settled, rises, bent, openIce);', 'IceTop top; top.color = vec3(0.1); top.dust = top.bare = top.rough = top.lit = top.snow = top.water = 0.5;')];
const washes: [string, string][] = [c('if (ice < 1.0) wash(vPosition, coast, landward, foot, away, shore, n, open, cover, land);', '')];
const mirror: [string, string][] = [c('if (bare > 0.01) {', 'if (false) {')];
const film: [string, string][] = [c('if (soaked > 0.01) result += soaked * filmLight(', 'if (false) result += soaked * filmLight(')];
const rafts: [string, string][] = [c('float under = uAfloat.z > 0.5 ? washed(vPosition.xz, vLift, foot, shore) : 1.0;', 'float under = 1.0;')];

const O = 'OBJECT_VERTEX, OBJECT_FRAGMENT';
export const cases: [string, string, [string, string][]][] = [
  ['shore', S, []],
  ['shore, loops', S, [['loops', '.']]],
  ['ground, loops', T, [['loops', '.']]],
  ['object', O, []],
  ['object, loops', O, [['loops', '.']]],
  ['object torn', `${O}, TORN`, []],
  ['object film', `${O}, FILM`, []],
  ['object near bars', `${O}, BAR NEAR`, []],
  ['open sea', 'OPEN_SEA_VERTEX, OPEN_SEA_FRAGMENT', []],
  ['open sea, loops', 'OPEN_SEA_VERTEX, OPEN_SEA_FRAGMENT', [['loops', '.']]],
  ['shore afar both', `${S}, AFAR`, []],
  ['shore afar both, fine', `${S}, AFAR`, [['loops', 'NOTHING']]],
];
void [early, late, shore, look, washes, mirror, film, rafts];
