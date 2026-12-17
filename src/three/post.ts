import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js';
import type { Quality } from './api';

/**
 * The film look, kept cheap and crisp: bloom on the lamp, then (in display space) a grade with warm
 * highlights, cool shadows and a soft vignette. No depth of field or grain, so the cards stay sharp.
 */

const Grade = {
  uniforms: { tDiffuse: { value: null } },
  vertexShader: `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.); }`,
  fragmentShader: `uniform sampler2D tDiffuse; varying vec2 vUv;
void main(){
  vec3 c = texture2D(tDiffuse, vUv).rgb;
  float l = dot(c, vec3(.299, .587, .114));
  c = mix(c, c * vec3(1.05, 1.0, .92), smoothstep(.4, .95, l));
  c = mix(c, c * vec3(.9, .98, 1.06), 1. - smoothstep(.0, .3, l));
  c = mix(vec3(l), c, 1.12);
  c = (c - .5) * 1.05 + .5;
  vec2 d = vUv - .5;
  c *= 1. - smoothstep(.18, .7, dot(d, d)) * .45;
  gl_FragColor = vec4(clamp(c, 0., 1.), 1.);
}`,
};

export interface Post {
  render(): void;
  setSize(w: number, h: number): void;
  dispose(): void;
}

export function createPost(
  renderer: THREE.WebGLRenderer,
  scene: THREE.Scene,
  camera: THREE.PerspectiveCamera,
  quality: Quality,
): Post {
  const size = renderer.getDrawingBufferSize(new THREE.Vector2());
  const target = new THREE.WebGLRenderTarget(size.x, size.y, {
    type: THREE.HalfFloatType,
    samples: quality === 'hoch' ? 4 : 0,
  });
  const composer = new EffectComposer(renderer, target);
  composer.addPass(new RenderPass(scene, camera));
  const div = quality === 'hoch' ? 2 : 4;
  const bloom = new UnrealBloomPass(new THREE.Vector2(size.x / div, size.y / div), 0.4, 0.6, 1.05);
  composer.addPass(bloom);
  composer.addPass(new OutputPass());
  const grade = new ShaderPass(Grade);
  composer.addPass(grade);

  return {
    render() {
      composer.render();
    },
    setSize(w, h) {
      composer.setSize(w, h);
      bloom.resolution.set(w / div, h / div);
    },
    dispose() {
      composer.dispose();
      target.dispose();
    },
  };
}
