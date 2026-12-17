import type { Card, Seat } from '../engine';
import type { Look } from '../characters/types';
import type { CreateAtelier, CreateTavern, Quality, Tavern } from '../three/api';
import { $, getSpeed } from './dom';
import { SND } from './sound';

/**
 * Switches between the classic 2D table and the 3D tavern. three.js and the scene are a separate module
 * (dist/3d/tavern.js), loaded only when the 3D view is switched on; the 2D game stays one small file.
 */

let current: Tavern | null = null;
let loading: Promise<boolean> | null = null;

export const tavern = (): Tavern | null => current;

function quality(): Quality {
  const q = new URLSearchParams(location.search).get('qualitaet');
  if (q === 'hoch' || q === 'mittel') return q;
  // Phones and tablets, and machines with few cores, get the lighter setting.
  const touch = navigator.maxTouchPoints > 0 && matchMedia('(pointer: coarse)').matches;
  const weak = (navigator.hardwareConcurrency ?? 8) <= 4;
  return touch || weak ? 'mittel' : 'hoch';
}

/**
 * Whether 'auto' shows the 3D tavern: on computers with WebGL 2 and more than four cores. Phones, tablets
 * and weak machines get the classic table, which is made for small screens and touch.
 */
export function wants3d(): boolean {
  const touch = navigator.maxTouchPoints > 0 && matchMedia('(pointer: coarse)').matches;
  const weak = (navigator.hardwareConcurrency ?? 8) <= 4;
  if (touch || weak || location.protocol === 'file:') return false;
  try {
    return !!document.createElement('canvas').getContext('webgl2');
  } catch {
    return false;
  }
}

async function loadModule(): Promise<{ createTavern: CreateTavern; createAtelier: CreateAtelier }> {
  // In development Vite serves the TypeScript source; the build ships the module next to index.html.
  const url = import.meta.env.DEV ? '/src/three/tavern.ts' : new URL('3d/tavern.js', document.baseURI).href;
  return import(/* @vite-ignore */ url);
}

/**
 * Turns the 3D view on. Resolves false if it cannot run here (no WebGL, opened from a file, offline before
 * the first visit); the 2D table then simply stays.
 */
export function enable3d(
  state: () => { backs: number[]; trick: { seat: Seat; card: Card }[]; looks: Look[] },
): Promise<boolean> {
  if (current) return Promise.resolve(true);
  if (loading) return loading;
  loading = (async () => {
    const app = $('#app');
    const canvas = document.createElement('canvas');
    canvas.id = 'szene';
    canvas.setAttribute('aria-hidden', 'true');
    const veil = document.createElement('div');
    veil.id = 'laden3d';
    veil.innerHTML = '<b>Da Wirt sperrt auf …</b><i><s></s></i>';
    app.prepend(canvas);
    app.appendChild(veil);
    try {
      const { createTavern } = await loadModule();
      const t = createTavern(canvas, {
        assets: import.meta.env.DEV ? '/3d/' : new URL('3d/', document.baseURI).href,
        speed: getSpeed,
        quality: quality(),
        sound: k => SND[k](),
        progress: p => veil.querySelector('s')!.style.setProperty('width', Math.round(p * 100) + '%'),
      });
      await t.ready;
      current = t;
      const s = state();
      t.sync(s.backs, s.trick);
      await t.setPeople(s.looks);
      document.body.classList.add('d3');
      return true;
    } catch (e) {
      console.warn('3D tavern unavailable', e);
      canvas.remove();
      return false;
    } finally {
      veil.remove();
      loading = null;
    }
  })();
  return loading;
}

export function disable3d(): void {
  if (!current) return;
  current.dispose();
  current = null;
  document.body.classList.remove('d3');
  document.getElementById('szene')?.remove();
}

/** The look-dev view (`?ansicht=atelier`): takes over the page and shows every generated asset. */
export async function openAtelier(): Promise<void> {
  const host = document.createElement('div');
  host.id = 'atelier';
  document.body.appendChild(host);
  try {
    const { createAtelier } = await loadModule();
    const { ROSTER } = await import('../characters/roster');
    const { guests } = await import('../characters/guests');
    const figures = [...ROSTER, ...guests(4, 7)].map(c => ({ id: c.id, label: c.name, look: c.look }));
    await createAtelier(host, { figures }).ready;
    host.dataset.ready = '1';
  } catch (e) {
    console.warn('Atelier unavailable', e);
    host.remove();
  }
}
