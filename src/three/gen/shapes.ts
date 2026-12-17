import * as THREE from 'three';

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
