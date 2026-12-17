import * as THREE from 'three';

/** Draws into a fresh canvas and wraps it as an sRGB texture. */
export function canvasTexture(w: number, h: number, draw: (g: CanvasRenderingContext2D) => void): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  draw(c.getContext('2d')!);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

/** The Bierfilzl of the house: "Gold'ner Ochs" in blue and red on felt. */
export function coasterTexture(): THREE.CanvasTexture {
  return canvasTexture(256, 256, g => {
    g.fillStyle = '#f7f1e3';
    g.beginPath();
    g.arc(128, 128, 126, 0, Math.PI * 2);
    g.fill();
    g.lineWidth = 14;
    g.strokeStyle = '#1d6fb8';
    g.beginPath();
    g.arc(128, 128, 112, 0, Math.PI * 2);
    g.stroke();
    g.fillStyle = '#7a1020';
    g.font = 'bold 30px Georgia, serif';
    g.textAlign = 'center';
    g.fillText("Gold'ner", 128, 120);
    g.fillText('Ochs', 128, 156);
  });
}
