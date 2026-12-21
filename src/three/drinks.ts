import * as THREE from 'three';

/**
 * What's on the table to drink, built from lathe profiles: a Maß Helles, a Maß Dunkles, a Weißbier in
 * its curved glass and a stoneware Steinkrug with a pewter lid. Everything stands on a Bierfilzl.
 */

export type Drink = 'hell' | 'dunkel' | 'weiss' | 'stein';

const lathe = (pts: [number, number][], seg = 32) =>
  new THREE.LatheGeometry(
    pts.map(([x, y]) => new THREE.Vector2(x, y)),
    seg,
  );

/** Outer radius of a Weißbier glass at height y (0…0.26). */
function weissR(y: number): number {
  const keys: [number, number][] = [
    [0, 0.029],
    [0.012, 0.031],
    [0.05, 0.036],
    [0.09, 0.031],
    [0.2, 0.041],
    [0.26, 0.044],
  ];
  for (let i = 1; i < keys.length; i++) {
    const [y1, r1] = keys[i]!;
    const [y0, r0] = keys[i - 1]!;
    if (y <= y1) {
      const k = (y - y0) / (y1 - y0);
      return r0 + (r1 - r0) * (0.5 - Math.cos(Math.PI * k) / 2);
    }
  }
  return keys[keys.length - 1]![1];
}

export class Drinks {
  private glass = new THREE.MeshStandardMaterial({
    color: '#b9c8be',
    // Not mirror-smooth: soft highlights read better in the stylised light and never sparkle in the bloom.
    roughness: 0.2,
    metalness: 0.1,
    transparent: true,
    opacity: 0.24,
  });
  private beer: Record<'hell' | 'dunkel' | 'weiss', THREE.Material> = {
    hell: new THREE.MeshStandardMaterial({
      color: '#e08a10',
      emissive: '#8a4400',
      emissiveIntensity: 0.35,
      roughness: 0.2,
      transparent: true,
      opacity: 0.92,
    }),
    dunkel: new THREE.MeshStandardMaterial({
      color: '#4a1e08',
      emissive: '#4a1400',
      emissiveIntensity: 0.3,
      roughness: 0.55,
      transparent: true,
      opacity: 0.97,
    }),
    weiss: new THREE.MeshStandardMaterial({
      color: '#e09a30',
      emissive: '#8a5000',
      emissiveIntensity: 0.3,
      roughness: 0.55,
      transparent: true,
      opacity: 0.94,
    }),
  };
  private foam = new THREE.MeshStandardMaterial({ color: '#e8dcc6', roughness: 0.95 });
  private darkFoam = new THREE.MeshStandardMaterial({ color: '#d6bf98', roughness: 0.95 });
  private coasterMats: THREE.Material[];
  private coasterGeo = new THREE.CylinderGeometry(0.062, 0.062, 0.004, 40);
  private massGeo = lathe([
    [0, 0],
    [0.058, 0],
    [0.061, 0.012],
    [0.063, 0.21],
    [0.057, 0.21],
    [0.055, 0.02],
    [0, 0.02],
  ]);

  constructor(coaster: THREE.Texture) {
    for (const m of Object.values(this.beer)) m.vertexColors = true;
    for (const m of [this.glass, ...Object.values(this.beer)]) m.userData.glossy = true;
    const edge = new THREE.MeshStandardMaterial({ color: '#e8dcc0', roughness: 1 });
    this.coasterMats = [edge, new THREE.MeshStandardMaterial({ map: coaster, roughness: 1 }), edge];
  }

  make(kind: Drink, level: number): THREE.Group {
    const g = new THREE.Group();
    const coaster = new THREE.Mesh(this.coasterGeo, this.coasterMats);
    coaster.position.y = -0.002;
    coaster.receiveShadow = true;
    g.add(coaster);
    // The glass itself is a group of its own, so it can be lifted off the coaster (`userData.vessel`).
    const v = new THREE.Group();
    g.add(v);
    g.userData.vessel = v;
    if (kind === 'weiss') this.weissbier(v, level);
    else if (kind === 'stein') this.steinkrug(v);
    else this.mass(v, kind, level);
    v.traverse(o => {
      if ((o as THREE.Mesh).isMesh) o.castShadow = true;
    });
    return g;
  }

  /** Beer is deep amber at the bottom and light under the foam: painted into the vertices. */
  private shade(geo: THREE.BufferGeometry): THREE.BufferGeometry {
    geo.computeBoundingBox();
    const { min, max } = geo.boundingBox!;
    const pos = geo.getAttribute('position');
    const col = new Float32Array(pos.count * 3);
    for (let i = 0; i < pos.count; i++) {
      const k = (pos.getY(i) - min.y) / (max.y - min.y || 1);
      col.set([0.62 + 0.38 * k, 0.42 + 0.58 * k, 0.25 + 0.75 * k], i * 3);
    }
    geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
    return geo;
  }

  private handle(g: THREE.Group, mat: THREE.Material, r: number, x: number, y: number): void {
    const h = new THREE.Mesh(new THREE.TorusGeometry(r, 0.011, 10, 24, Math.PI), mat);
    h.rotation.z = -Math.PI / 2;
    h.position.set(x, y, 0);
    g.add(h);
  }

  private mass(g: THREE.Group, kind: 'hell' | 'dunkel', level: number): void {
    g.add(new THREE.Mesh(this.massGeo, this.glass));
    const h = 0.17 * level;
    // Thick glass bends the light: from outside the beer seems to reach almost to the outer wall.
    const beer = new THREE.Mesh(this.shade(new THREE.CylinderGeometry(0.0605, 0.0595, h, 40, 6)), this.beer[kind]);
    beer.position.y = 0.02 + h / 2;
    const foam = new THREE.Mesh(
      new THREE.SphereGeometry(0.0608, 32, 10, 0, Math.PI * 2, 0, Math.PI / 2),
      kind === 'dunkel' ? this.darkFoam : this.foam,
    );
    foam.scale.y = 0.35;
    foam.position.y = 0.02 + h;
    g.add(beer, foam);
    this.handle(g, this.glass, 0.05, 0.062, 0.11);
  }

  private weissbier(g: THREE.Group, level: number): void {
    const N = 14;
    const outer: [number, number][] = [[0, 0]];
    for (let i = 0; i <= N; i++) outer.push([weissR((0.26 * i) / N), (0.26 * i) / N]);
    const inner: [number, number][] = [];
    for (let i = N; i >= 1; i--) {
      const y = (0.26 * i) / N;
      inner.push([weissR(y) - 0.003, y]);
    }
    inner.push([weissR(0.016) - 0.003, 0.016], [0, 0.016]);
    g.add(new THREE.Mesh(lathe([...outer, ...inner]), this.glass));
    // Cloudy beer following the glass, then the big Weißbier head.
    const top = 0.016 + 0.2 * level;
    const beerPts: [number, number][] = [[0, 0.016]];
    for (let i = 0; i <= 10; i++) {
      const y = 0.016 + ((top - 0.016) * i) / 10;
      beerPts.push([weissR(y) - 0.004, y]);
    }
    beerPts.push([0, top]);
    g.add(new THREE.Mesh(this.shade(lathe(beerPts, 28)), this.beer.weiss));
    const rTop = weissR(top) - 0.004;
    const head = new THREE.Mesh(new THREE.CylinderGeometry(rTop + 0.001, rTop, 0.035, 28), this.foam);
    head.position.y = top + 0.0175;
    const cap = new THREE.Mesh(
      new THREE.SphereGeometry(rTop + 0.001, 24, 8, 0, Math.PI * 2, 0, Math.PI / 2),
      this.foam,
    );
    cap.scale.y = 0.5;
    cap.position.y = top + 0.035;
    g.add(head, cap);
  }

  private steinkrug(g: THREE.Group): void {
    const glaze = document.createElement('canvas');
    glaze.width = 256;
    glaze.height = 128;
    const c = glaze.getContext('2d')!;
    c.fillStyle = '#9ea3a6';
    c.fillRect(0, 0, 256, 128);
    for (let i = 0; i < 900; i++) {
      c.fillStyle = `rgba(${Math.random() < 0.5 ? '255,255,255' : '40,40,50'},0.08)`;
      c.fillRect(Math.random() * 256, Math.random() * 128, 2, 2);
    }
    c.fillStyle = '#2a4b8f';
    c.fillRect(0, 18, 256, 7);
    c.fillRect(0, 103, 256, 7);
    c.strokeStyle = '#2a4b8f';
    c.lineWidth = 4;
    for (let x = 16; x < 256; x += 32) {
      c.beginPath();
      c.moveTo(x, 40);
      c.quadraticCurveTo(x + 16, 64, x, 88);
      c.quadraticCurveTo(x - 16, 64, x, 40);
      c.stroke();
    }
    const tex = new THREE.CanvasTexture(glaze);
    tex.colorSpace = THREE.SRGBColorSpace;
    const stone = new THREE.MeshStandardMaterial({ map: tex, roughness: 0.7 });
    const body = new THREE.Mesh(
      lathe([
        [0, 0],
        [0.055, 0],
        [0.06, 0.02],
        [0.062, 0.1],
        [0.058, 0.18],
        [0.054, 0.2],
        [0, 0.2],
      ]),
      stone,
    );
    g.add(body);
    this.handle(g, stone, 0.055, 0.06, 0.105);
    const pewter = new THREE.MeshStandardMaterial({ color: '#7d786e', metalness: 0.6, roughness: 0.6 });
    const lid = new THREE.Group();
    const disc = new THREE.Mesh(
      lathe([
        [0, 0.03],
        [0.03, 0.026],
        [0.058, 0.008],
        [0.06, 0],
        [0, 0],
      ]),
      pewter,
    );
    const thumb = new THREE.Mesh(new THREE.SphereGeometry(0.012, 12, 8), pewter);
    thumb.position.set(0.066, 0.016, 0);
    lid.add(disc, thumb);
    // Hinged at the handle and left a little open.
    lid.position.set(0.058, 0.2, 0);
    disc.position.x = -0.058;
    thumb.position.x = 0.008;
    lid.rotation.z = -0.35;
    g.add(lid);
  }
}
