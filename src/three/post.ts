import * as THREE from 'three';
import { FullScreenQuad } from 'three/examples/jsm/postprocessing/Pass.js';
import type { Quality } from './api';

/**
 * The film look in as few pixels as possible. The scene is drawn once, multisampled, into a compact HDR target;
 * everything else is worked out from that picture and its depth:
 *
 * - ambient occlusion on the high setting (contact shadows where hands rest on the table, under mugs, in folds),
 *   from depth alone and at a reduced size, so the scene is never drawn a second time;
 * - bloom on true light sources, from a pyramid that starts at a quarter of the size;
 * - one last full-size pass that puts them together: tone mapping, gold highlights, violet shadows, vignette.
 *
 * No depth of field or grain, so the cards stay sharp.
 */

const VERT = /* glsl */ `varying vec2 vUv;
void main(){ vUv = uv; gl_Position = vec4( position.xy, 0.0, 1.0 ); }`;

const VIEW = /* glsl */ `
uniform sampler2D tDepth;
uniform vec2 uClip;
uniform vec2 uTan;
float viewZ( vec2 uv ){ return uClip.x * uClip.y / ( uClip.y - texture2D( tDepth, uv ).r * ( uClip.y - uClip.x ) ); }
vec3 viewPos( vec2 uv ){ float z = viewZ( uv ); return vec3( ( uv * 2.0 - 1.0 ) * uTan * z, -z ); }`;

/** Occlusion from the depth buffer: a spiral of taps around each pixel, turned per pixel, blurred away next. */
const AO = /* glsl */ `varying vec2 vUv;
${VIEW}
uniform vec2 uTexel;
const float R = 0.2;
const int N = 9;
void main(){
	vec3 p = viewPos( vUv );
	vec3 r = viewPos( vUv + vec2( uTexel.x, 0.0 ) ) - p, l = p - viewPos( vUv - vec2( uTexel.x, 0.0 ) );
	vec3 u = viewPos( vUv + vec2( 0.0, uTexel.y ) ) - p, d = p - viewPos( vUv - vec2( 0.0, uTexel.y ) );
	vec3 n = normalize( cross( abs( r.z ) < abs( l.z ) ? r : l, abs( u.z ) < abs( d.z ) ? u : d ) );
	float turn = fract( 52.9829189 * fract( dot( floor( gl_FragCoord.xy ), vec2( 0.06711056, 0.00583715 ) ) ) ) * 6.2831853;
	vec2 size = min( R / ( -p.z * uTan ) * 0.5, vec2( 0.12 ) );
	float sum = 0.0;
	for ( int i = 0; i < N; i ++ ) {
		float a = ( float( i ) + 0.5 ) / float( N );
		float t = a * 25.13 + turn;
		vec3 v = viewPos( vUv + vec2( cos( t ), sin( t ) ) * a * size ) - p;
		float vv = dot( v, v );
		float f = max( 1.0 - vv / ( R * R ), 0.0 );
		sum += f * f * f * max( ( dot( v, n ) - 0.004 - 0.0015 * -p.z ) / ( vv + 0.0008 ), 0.0 );
	}
	gl_FragColor = vec4( max( 0.0, 1.0 - sum * 0.16 / float( N ) ), -p.z, 0.0, 1.0 );
}`;

/** Averages the 4 × 4 pixels over which the spiral turns, but never across an edge in depth. */
const AO_BLUR = /* glsl */ `varying vec2 vUv;
uniform sampler2D tDiffuse;
uniform vec2 uTexel;
void main(){
	vec2 c = texture2D( tDiffuse, vUv ).rg;
	float sum = c.r, w = 1.0;
	for ( int y = -2; y < 2; y ++ ) for ( int x = -2; x < 2; x ++ ) {
		vec2 s = texture2D( tDiffuse, vUv + ( vec2( x, y ) + 0.5 ) * uTexel ).rg;
		float k = max( 0.0, 1.0 - abs( s.g - c.g ) * 30.0 / c.g );
		sum += s.r * k; w += k;
	}
	gl_FragColor = vec4( sum / w, c.g, 0.0, 1.0 );
}`;

/** Halves the picture with four soft taps; the first step keeps only what is brighter than white. */
const DOWN = /* glsl */ `varying vec2 vUv;
uniform sampler2D tDiffuse;
uniform vec2 uTexel;
uniform float uCut;
void main(){
	vec3 c = vec3( 0.0 );
	for ( int i = 0; i < 4; i ++ ) {
		vec3 s = texture2D( tDiffuse, vUv + ( vec2( i & 1, i >> 1 ) * 2.0 - 1.0 ) * uTexel ).rgb;
		float l = max( s.r, max( s.g, s.b ) );
		c += min( s, vec3( 12.0 ) ) * ( uCut > 0.0 ? smoothstep( uCut, uCut + 0.5, l ) : 1.0 );
	}
	gl_FragColor = vec4( c * 0.25, 1.0 );
}`;

const UP = /* glsl */ `varying vec2 vUv;
uniform sampler2D tDiffuse;
uniform vec2 uTexel;
void main(){
	vec3 c = texture2D( tDiffuse, vUv ).rgb * 4.0;
	for ( int i = 0; i < 4; i ++ ) {
		vec2 o = vec2( i & 1, i >> 1 ) * 2.0 - 1.0;
		c += texture2D( tDiffuse, vUv + o * uTexel ).rgb;
		c += texture2D( tDiffuse, vUv + vec2( o.x * ( o.x * o.y + 1.0 ), o.y * ( 1.0 - o.x * o.y ) ) * uTexel ).rgb * 2.0;
	}
	gl_FragColor = vec4( c / 16.0, 1.0 );
}`;

const FINAL = /* glsl */ `varying vec2 vUv;
uniform sampler2D tDiffuse;
uniform sampler2D tBloom;
#ifdef AO
uniform sampler2D tAo;
uniform vec2 uTexel;
${VIEW}
/** The occlusion at full size: of the four nearest small pixels, those at this pixel's depth count. */
float occlusion(){
	float z = viewZ( vUv );
	vec2 at = vUv / uTexel - 0.5, f = fract( at ), base = ( floor( at ) + 0.5 ) * uTexel;
	float sum = 0.0, w = 0.0;
	for ( int i = 0; i < 4; i ++ ) {
		vec2 o = vec2( i & 1, i >> 1 );
		vec2 s = texture2D( tAo, base + o * uTexel ).rg;
		vec2 b = mix( 1.0 - f, f, o );
		float k = ( b.x * b.y + 0.001 ) / ( 0.002 + abs( s.g - z ) / z );
		sum += s.r * k; w += k;
	}
	return sum / w;
}
#endif
/** Khronos PBR Neutral: colours stay what they are until just below white, so the cards keep their true art. */
vec3 neutral( vec3 c ){
	float x = min( c.r, min( c.g, c.b ) );
	c -= x < 0.08 ? x - 6.25 * x * x : 0.04;
	float peak = max( c.r, max( c.g, c.b ) );
	if ( peak < 0.76 ) return c;
	float p = 1.0 - 0.0576 / ( peak - 0.52 );
	c *= p / peak;
	return mix( vec3( p ), c, 1.0 / ( 0.15 * ( peak - p ) + 1.0 ) );
}
void main(){
	vec3 c = texture2D( tDiffuse, vUv ).rgb;
	#ifdef AO
	// Occlusion shades towards a warm dark, not towards grey, and hardly at all where the picture is bright:
	// light bounces around between pale surfaces, and the card faces stay clean.
	float bright = smoothstep( 0.3, 0.7, dot( c, vec3( 0.3, 0.59, 0.11 ) ) );
	c *= mix( vec3( 0.16, 0.1, 0.08 ), vec3( 1.0 ), mix( occlusion(), 1.0, bright * 0.85 ) );
	#endif
	c += texture2D( tBloom, vUv ).rgb * 0.34;
	c = neutral( c );
	c = mix( c * 12.92, 1.055 * pow( max( c, 0.0 ), vec3( 0.41666 ) ) - 0.055, step( 0.0031308, c ) );
	float l = dot( c, vec3( 0.299, 0.587, 0.114 ) );
	// Violet in the shadows, gold in the light, a little more contrast and colour than life; white stays white.
	c *= mix( vec3( 1.02, 0.93, 1.12 ), vec3( 1.03, 1.0, 0.96 ), smoothstep( 0.05, 0.55, l ) );
	c = mix( vec3( l ), c, 1.08 );
	c = mix( c, c * c * ( 3.0 - 2.0 * c ), 0.24 );
	vec2 d = vUv - vec2( 0.5, 0.46 );
	c *= 1.0 - smoothstep( 0.16, 0.62, dot( d, d ) ) * 0.42;
	// Half a step of dither: dark walls fade without bands; far too little to be seen as grain.
	c += ( fract( 52.9829189 * fract( dot( gl_FragCoord.xy, vec2( 0.06711056, 0.00583715 ) ) ) ) - 0.5 ) / 255.0;
	gl_FragColor = vec4( c, 1.0 );
}`;

export interface Post {
  /** The picture of the scene before the effects. */
  readonly target: THREE.WebGLRenderTarget;
  /** Compiles the scene's shaders for this pipeline, so the first frame does not stutter. */
  compile(): Promise<unknown>;
  render(): void;
  setSize(w: number, h: number): void;
  dispose(): void;
}

/** Steps of the bloom pyramid, each half the size of the one before. */
const LEVELS = 4;

export function createPost(
  renderer: THREE.WebGLRenderer,
  scene: THREE.Scene,
  camera: THREE.PerspectiveCamera,
  quality: Quality,
): Post {
  const hoch = quality === 'hoch';
  // 32 bits per pixel instead of 64: a half-float target twice as big would be the dearest part of the frame.
  const small = renderer.extensions.has('EXT_color_buffer_float');
  const hdr = small
    ? { format: THREE.RGBFormat, type: THREE.UnsignedInt101111Type }
    : { format: THREE.RGBAFormat, type: THREE.HalfFloatType };
  const flat = { depthBuffer: false, generateMipmaps: false };
  const target = new THREE.WebGLRenderTarget(1, 1, { ...hdr, samples: 4 });
  if (hoch) target.depthTexture = new THREE.DepthTexture(1, 1, THREE.UnsignedIntType);
  const ao = hoch
    ? [0, 1].map(
        () =>
          new THREE.WebGLRenderTarget(1, 1, {
            ...flat,
            format: THREE.RGFormat,
            type: THREE.HalfFloatType,
            minFilter: THREE.NearestFilter,
            magFilter: THREE.NearestFilter,
          }),
      )
    : [];
  const bloom = Array.from({ length: LEVELS }, () => new THREE.WebGLRenderTarget(1, 1, { ...hdr, ...flat }));

  const pass = (fragmentShader: string, uniforms: Record<string, unknown>, more: THREE.ShaderMaterialParameters = {}) =>
    new THREE.ShaderMaterial({
      vertexShader: VERT,
      fragmentShader,
      uniforms: Object.fromEntries(Object.entries(uniforms).map(([k, value]) => [k, { value }])),
      depthTest: false,
      depthWrite: false,
      toneMapped: false,
      ...more,
    });
  const clip = new THREE.Vector2();
  const tan = new THREE.Vector2();
  const aoTexel = new THREE.Vector2();
  const view = { tDepth: target.depthTexture, uClip: clip, uTan: tan, uTexel: aoTexel };
  const aoMat = pass(AO, view);
  const blurMat = pass(AO_BLUR, { tDiffuse: null, uTexel: aoTexel });
  const downMat = pass(DOWN, { tDiffuse: null, uTexel: new THREE.Vector2(), uCut: 0 });
  const upMat = pass(
    UP,
    { tDiffuse: null, uTexel: new THREE.Vector2() },
    { transparent: true, blending: THREE.AdditiveBlending },
  );
  const finalMat = pass(
    FINAL,
    { ...(hoch ? view : {}), tDiffuse: target.texture, tBloom: bloom[0]!.texture, tAo: ao[0]?.texture ?? null },
    { defines: hoch ? { AO: '' } : {} },
  );
  const quad = new FullScreenQuad();

  const run = (mat: THREE.ShaderMaterial, to: THREE.WebGLRenderTarget | null, from?: THREE.WebGLRenderTarget) => {
    if (from) {
      mat.uniforms.tDiffuse!.value = from.texture;
      if (mat !== blurMat) (mat.uniforms.uTexel!.value as THREE.Vector2).set(1 / from.width, 1 / from.height);
    }
    quad.material = mat;
    renderer.setRenderTarget(to);
    quad.render(renderer);
  };

  return {
    target,
    async compile() {
      renderer.setRenderTarget(target);
      const done = renderer.compileAsync(scene, camera);
      renderer.setRenderTarget(null);
      await done;
    },
    render() {
      renderer.setRenderTarget(target);
      renderer.render(scene, camera);
      const autoClear = renderer.autoClear;
      renderer.autoClear = false;
      if (hoch) {
        clip.set(camera.near, camera.far);
        tan.y = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)) / camera.zoom;
        tan.x = tan.y * camera.aspect;
        run(aoMat, ao[1]!);
        run(blurMat, ao[0]!, ao[1]);
      }
      downMat.uniforms.uCut!.value = 1.05;
      let from = target;
      for (const b of bloom) {
        run(downMat, b, from);
        downMat.uniforms.uCut!.value = 0;
        from = b;
      }
      for (let i = LEVELS - 1; i > 0; i--) run(upMat, bloom[i - 1]!, bloom[i]);
      run(finalMat, null);
      renderer.autoClear = autoClear;
    },
    setSize(w, h) {
      // Always the renderer's own ratio: when it drops on a slow machine, every pass here gets cheaper too.
      const ratio = renderer.getPixelRatio();
      const W = Math.max(1, Math.floor(w * ratio));
      const H = Math.max(1, Math.floor(h * ratio));
      // At two pixels per point, two samples smooth an edge as well as four do at one, for half the work.
      const samples = ratio > 1.7 ? 2 : 4;
      if (target.samples !== samples) {
        target.samples = samples;
        target.dispose();
      }
      target.setSize(W, H);
      // The occlusion is soft anyway: less than one sample per CSS pixel is enough.
      const div = Math.max(1.5, ratio * 1.4);
      for (const t of ao) t.setSize(Math.ceil(W / div), Math.ceil(H / div));
      if (ao[0]) aoTexel.set(1 / ao[0].width, 1 / ao[0].height);
      const first = Math.max(4, ratio * 3);
      bloom.forEach((b, i) => b.setSize(Math.ceil(W / first / 2 ** i), Math.ceil(H / first / 2 ** i)));
    },
    dispose() {
      target.depthTexture?.dispose();
      for (const t of [target, ...ao, ...bloom]) t.dispose();
      for (const m of [aoMat, blurMat, downMat, upMat, finalMat]) m.dispose();
      quad.dispose();
    },
  };
}
