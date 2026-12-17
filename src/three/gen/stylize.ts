import * as THREE from 'three';
import { PAL } from './palette';

/**
 * The house shading: physically based materials (so brass shines and glass reflects) with two painterly
 * changes, patched into three's standard shader.
 *
 * - **Soft toon ramp.** Direct light falls off in two soft bands instead of a smooth cosine, which gives the
 *   flat, readable light-and-shadow shapes of an animated film.
 * - **Warm rim light.** Edges facing away from the camera pick up a warm glow, stronger on the upper side,
 *   so figures and props separate from the dark room.
 *
 * Cards are not touched: they stay unlit `MeshBasicMaterial`, sharp and true to their art.
 */

export interface ToonOptions {
  /** Strength of the rim light; 0 turns it off (e.g. for floors and walls). Default 0.35. */
  rim?: number;
}

/** Shared by every stylised material: one place to tune the rim for the whole scene. */
export const TOON = {
  rimColor: { value: new THREE.Color(PAL.rim) },
};

const RAMP = /* glsl */ `
	float nlRaw = dot( geometryNormal, directLight.direction );
	// Two soft bands: lit and half-lit, with a gentle step between them.
	float band = smoothstep( -0.08, 0.18, nlRaw ) * 0.7 + smoothstep( 0.42, 0.68, nlRaw ) * 0.3;
	vec3 toonIrradiance = band * directLight.color;
	#ifdef TOON_SURF
	// Skin: a softer, wider terminator and light scattered red under the surface where light turns to shadow.
	float soft = smoothstep( -0.3, 0.75, nlRaw );
	float scatter = smoothstep( -0.35, 0.05, nlRaw ) * ( 1.0 - smoothstep( 0.05, 0.5, nlRaw ) );
	toonIrradiance = mix( toonIrradiance, ( soft * vec3( 1.0 ) + scatter * vec3( 0.42, 0.12, 0.06 ) ) * directLight.color, vSurf.x );
	#endif
	vec3 irradiance = saturate( nlRaw ) * directLight.color;`;

const RIM = /* glsl */ `
	{
		vec3 up = normalize( ( viewMatrix * vec4( 0.0, 1.0, 0.0, 0.0 ) ).xyz );
		float fres = pow( 1.0 - saturate( dot( normal, geometryViewDir ) ), 3.0 );
		float top = 0.35 + 0.65 * saturate( dot( normal, up ) * 0.5 + 0.5 );
		reflectedLight.directDiffuse += uRimColor * uRim * fres * top * diffuseColor.rgb;
	}`;

let patchedChunk: string | null = null;
function lightsChunk(): string {
  if (patchedChunk) return patchedChunk;
  const src = THREE.ShaderChunk.lights_physical_pars_fragment;
  const line = 'vec3 irradiance = dotNL * directLight.color;';
  if (!src.includes(line)) throw new Error('three.js lighting chunk changed: update gen/stylize.ts');
  // The ramp lights only the diffuse layer: specular keeps the true cosine, or it would blow up at grazing angles.
  const diffuse = 'reflectedLight.directDiffuse += irradiance * diffuseBRDF';
  if (!src.includes(diffuse)) throw new Error('three.js lighting chunk changed: update gen/stylize.ts');
  patchedChunk = src
    .replace(line, RAMP)
    .replace(diffuse, 'reflectedLight.directDiffuse += toonIrradiance * diffuseBRDF');
  return patchedChunk;
}

const STYLED = Symbol('toon');

/** Turns a standard material into the house shading. Safe to call twice. */
export function stylize<M extends THREE.MeshStandardMaterial>(mat: M, opts: ToonOptions = {}): M {
  const tagged = mat as M & { [STYLED]?: { value: number } };
  const rim = opts.rim ?? 0.35;
  if (tagged[STYLED]) {
    tagged[STYLED].value = rim;
    return mat;
  }
  const uRim = { value: rim };
  tagged[STYLED] = uRim;
  const before = mat.onBeforeCompile.bind(mat);
  mat.onBeforeCompile = (shader, renderer) => {
    before(shader, renderer);
    shader.uniforms.uRimColor = TOON.rimColor;
    shader.uniforms.uRim = uRim;
    if (mat.userData.surf) {
      shader.defines = { ...shader.defines, TOON_SURF: '' };
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', '#include <common>\nattribute vec2 surf;\nvarying vec2 vSurf;')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\nvSurf = surf;');
    }
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        '#include <common>\nuniform vec3 uRimColor;\nuniform float uRim;\n#ifdef TOON_SURF\nvarying vec2 vSurf;\n#endif',
      )
      .replace('#include <lights_physical_pars_fragment>', lightsChunk())
      .replace('#include <lights_fragment_end>', '#include <lights_fragment_end>\n' + RIM);
  };
  const key = mat.customProgramCacheKey.bind(mat);
  mat.customProgramCacheKey = () => key() + '|toon' + (mat.userData.surf ? '|surf' : '');
  mat.needsUpdate = true;
  return mat;
}

/** A new stylised standard material. */
export function toon(params: THREE.MeshStandardMaterialParameters & ToonOptions = {}): THREE.MeshStandardMaterial {
  const { rim, ...rest } = params;
  return stylize(new THREE.MeshStandardMaterial(rest), rim === undefined ? {} : { rim });
}

/** Stylises every standard material below `root` that isn't yet (cards and shader effects are left alone). */
export function stylizeAll(root: THREE.Object3D): void {
  root.traverse(o => {
    const m = o as THREE.Mesh;
    if (!m.isMesh) return;
    for (const mat of Array.isArray(m.material) ? m.material : [m.material]) {
      if ((mat as THREE.MeshStandardMaterial).isMeshStandardMaterial) stylize(mat as THREE.MeshStandardMaterial);
    }
  });
}
