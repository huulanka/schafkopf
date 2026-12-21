import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

/** Geometry helpers shared by props and figures: lathe profiles, tubes along points, bevelled extrusions. */

export const v2 = (x: number, y: number) => new THREE.Vector2(x, y);
export const v3 = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);

/** A lathe from [radius, height] pairs, smoothed with a Catmull-Rom curve when `smooth` > 0 points. */
export function lathe(pts: readonly (readonly [number, number])[], seg = 32, smooth = 0): THREE.LatheGeometry {
  let p = pts.map(([x, y]) => v2(x, y));
  if (smooth > 0) {
    const c = new THREE.SplineCurve(p);
    p = c.getPoints(smooth);
  }
  return new THREE.LatheGeometry(p, seg);
}

/** A round tube along a smooth curve through `pts`. */
export function tube(
  pts: readonly THREE.Vector3[],
  r: number,
  seg = 32,
  radial = 8,
  closed = false,
): THREE.TubeGeometry {
  return new THREE.TubeGeometry(new THREE.CatmullRomCurve3([...pts], closed), seg, r, radial, closed);
}

/** Extrudes a 2D shape `depth` deep (along +z, centred), with a soft bevel. */
export function extrude(shape: THREE.Shape, depth: number, bevel = 0.004, curveSegments = 16): THREE.ExtrudeGeometry {
  const g = new THREE.ExtrudeGeometry(shape, {
    depth: depth - bevel * 2,
    bevelEnabled: bevel > 0,
    bevelThickness: bevel,
    bevelSize: bevel,
    bevelSegments: 2,
    curveSegments,
  });
  g.translate(0, 0, -(depth - bevel * 2) / 2);
  return g;
}

/** A heart, centred on (cx, cy), `s` wide; as a path for holes or as a shape. */
export function heart(cx: number, cy: number, s: number, into: THREE.Path = new THREE.Path()): THREE.Path {
  const h = s / 2;
  into.moveTo(cx, cy - h * 0.9);
  into.bezierCurveTo(cx - h * 0.2, cy - h * 0.5, cx - h, cy - h * 0.1, cx - h, cy + h * 0.35);
  into.bezierCurveTo(cx - h, cy + h * 0.85, cx - h * 0.2, cy + h * 0.95, cx, cy + h * 0.5);
  into.bezierCurveTo(cx + h * 0.2, cy + h * 0.95, cx + h, cy + h * 0.85, cx + h, cy + h * 0.35);
  into.bezierCurveTo(cx + h, cy - h * 0.1, cx + h * 0.2, cy - h * 0.5, cx, cy - h * 0.9);
  return into;
}

/** Sets cast/receive shadow on every mesh below `o`. */
export function shadows<T extends THREE.Object3D>(o: T, cast = true, receive = true): T {
  o.traverse(m => {
    if ((m as THREE.Mesh).isMesh) {
      m.castShadow = cast;
      m.receiveShadow = receive;
    }
  });
  return o;
}

/** Two materials that draw the same thing (props make their own copies of plain colours). */
function look(mat: THREE.Material): string {
  const m = mat as THREE.MeshStandardMaterial;
  if (!m.isMeshStandardMaterial || m.map || m.normalMap || m.vertexColors) return mat.uuid;
  return [m.color.getHex(), m.roughness, m.metalness, m.emissive.getHex(), m.customProgramCacheKey(), m.side].join();
}

/**
 * Joins everything below `root` that never moves into one mesh per material, so a room of some two hundred
 * pieces costs a handful of draw calls. Left alone: what is below an object in `alive`, transparent things,
 * and meshes with several materials. `near` decides which pieces may throw a shadow at all.
 */
export function mergeStatic(
  root: THREE.Object3D,
  alive: ReadonlySet<THREE.Object3D>,
  near: (centre: THREE.Vector3) => boolean,
): void {
  root.updateMatrixWorld(true);
  const groups = new Map<string, { mat: THREE.Material; cast: boolean; receive: boolean; parts: THREE.Mesh[] }>();
  const visit = (o: THREE.Object3D) => {
    if (alive.has(o)) return;
    const m = o as THREE.Mesh;
    if (m.isMesh && !Array.isArray(m.material) && !m.material.transparent && m.geometry.attributes.normal) {
      const cast = m.castShadow && near(new THREE.Box3().setFromObject(m).getCenter(new THREE.Vector3()));
      const key = `${look(m.material)}|${cast}|${m.receiveShadow}`;
      const g = groups.get(key) ?? { mat: m.material, cast, receive: m.receiveShadow, parts: [] };
      g.parts.push(m);
      groups.set(key, g);
    }
    for (const c of o.children) visit(c);
  };
  visit(root);
  for (const { mat, cast, receive, parts } of groups.values()) {
    if (parts.length < 2) {
      parts[0]!.castShadow = cast;
      continue;
    }
    const geos = parts.map(m => {
      const g = m.geometry.index ? m.geometry.toNonIndexed() : m.geometry.clone();
      for (const k of Object.keys(g.attributes)) if (!['position', 'normal', 'uv'].includes(k)) g.deleteAttribute(k);
      return g.applyMatrix4(m.matrixWorld);
    });
    const joined = new THREE.Mesh(mergeGeometries(geos), mat);
    for (const g of geos) g.dispose();
    joined.castShadow = cast;
    joined.receiveShadow = receive;
    // Walls and floor last: most of them is hidden behind what has been drawn by then.
    joined.renderOrder = cast ? 0 : 1;
    root.add(joined);
    for (const m of parts) {
      // A piece may carry others (or a light): it stays as an empty place.
      if (m.children.length) {
        const place = new THREE.Group();
        place.applyMatrix4(m.matrix);
        place.add(...m.children);
        m.parent!.add(place);
      }
      m.removeFromParent();
    }
  }
}
