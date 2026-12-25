import { describe, expect, it } from 'vitest';
import type { WebGLRenderer } from 'three';
import { Eyes, OPENING_SECONDS } from '../../src/view/eyes/eyes.ts';
import { pruned } from '../../src/view/eyes/prune.ts';
import {
  HEAT_FRAGMENT,
  warmObjectFragment,
  warmTerrainFragment,
} from '../../src/view/eyes/shaders.ts';

describe('opening an eye', () => {
  const eyes = (): Eyes => new Eyes(null as unknown as WebGLRenderer, {}, new Map(), 0);

  it('takes its time, stops when it is open, and leaves nothing when it is shut', () => {
    const one = eyes();
    expect(one.advance(1)).toBe(false);
    expect(one.isOpen).toBe(false);
    one.set('heat');
    expect(one.advance(OPENING_SECONDS / 2)).toBe(true);
    expect(one.isOpen).toBe(true);
    expect(one.advance(OPENING_SECONDS)).toBe(true);
    expect(one.advance(1)).toBe(false);
    one.set(null);
    expect(one.advance(OPENING_SECONDS / 2)).toBe(true);
    expect(one.isOpen).toBe(true);
    one.advance(OPENING_SECONDS);
    expect(one.isOpen).toBe(false);
    expect(one.advance(1)).toBe(false);
  });

  it('can be open or shut at once', () => {
    const one = eyes();
    one.set('heat', true);
    expect(one.isOpen).toBe(true);
    expect(one.advance(1)).toBe(false);
    one.set(null, true);
    expect(one.isOpen).toBe(false);
  });
});

const WARM_OBJECT_FRAGMENT = warmObjectFragment();
const WARM_TERRAIN_FRAGMENT = warmTerrainFragment();

describe('shaders of the eyes', () => {
  it('name far fewer textures than a graphics card has to offer', () => {
    for (const shader of [HEAT_FRAGMENT, WARM_OBJECT_FRAGMENT, WARM_TERRAIN_FRAGMENT]) {
      const textures = shader.match(/uniform\s+(?:highp\s+)?sampler\w+/g) ?? [];
      expect(textures.length).toBeLessThanOrEqual(8);
      expect(shader.match(/void main\(\)/g)).toHaveLength(1);
      expect(shader.split('{').length).toBe(shader.split('}').length);
    }
    // What is broken or carried away in the ordinary picture has to be gone here as well.
    expect(WARM_OBJECT_FRAGMENT).toContain('bool isCarriedOff()');
    expect(WARM_OBJECT_FRAGMENT).toContain('vec2 brokenAt(');
  });

  it('keep what main can reach, and every switch', () => {
    const shader = pruned(`
precision highp float; // a comment { that opens
uniform sampler2D uUsed;
uniform sampler2D uIdle;
#ifdef ONE
const vec2 PAIR[2] = vec2[](vec2(1.0), vec2(2.0));
#endif
struct Thing {
  float a;
};
float inner(vec2 at) { return texture(uUsed, at).r; }
float outer(vec2 at) { return inner(at); }
float idle() { return texture(uIdle, vec2(0.0)).r; }
layout(location = 0) out vec4 outColor;
void main() {
#ifdef ONE
  outColor = vec4(outer(PAIR[0]));
#endif
}
`);
    expect(shader).toContain('uUsed');
    expect(shader).toContain('PAIR[2]');
    expect(shader).toContain('float inner');
    expect(shader).not.toContain('uIdle');
    expect(shader).not.toContain('Thing');
    expect(shader.match(/^#ifdef ONE$/gm)).toHaveLength(2);
  });
});
