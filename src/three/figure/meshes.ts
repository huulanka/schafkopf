import type { Look } from '../../characters/types';
import { type SculptMesh, drive, withTape } from '../gen/sdf';
import { type FigureQuality, figureSteps } from './body';

/**
 * Where a figure's meshes come from, fastest first: the browser's IndexedDB (a figure built on an earlier
 * visit), a web worker (meshing off the main thread, several figures at once), or – if neither works – the
 * main thread in slices. The figure itself is then assembled from these meshes on the main thread.
 */

declare const __TAVERN_BUILD__: string;
/** Cached meshes are only valid for the build that made them. */
const BUILD = typeof __TAVERN_BUILD__ === 'string' ? __TAVERN_BUILD__ : 'dev';

const DB = 'schafkopf-3d';
const STORE = 'figuren';
/** Most figures kept; the oldest go first. A figure is a few MB. */
const KEEP = 12;

export const figureKey = (l: Look, q: FigureQuality): string => `${BUILD}|${JSON.stringify(q)}|${JSON.stringify(l)}`;

function openDb(): Promise<IDBDatabase | null> {
  // In development the sculpting code changes all the time, so nothing is cached.
  if (BUILD === 'dev' || typeof indexedDB === 'undefined') return Promise.resolve(null);
  return new Promise(res => {
    try {
      const r = indexedDB.open(DB, 1);
      r.onupgradeneeded = () => r.result.createObjectStore(STORE);
      r.onsuccess = () => res(r.result);
      r.onerror = () => res(null);
      r.onblocked = () => res(null);
    } catch {
      res(null);
    }
  });
}

let db: Promise<IDBDatabase | null> | null = null;
const database = () => (db ??= openDb());

interface Entry {
  at: number;
  meshes: SculptMesh[];
}

/** Cached meshes for a figure, or null. Never throws. */
export async function cachedMeshes(key: string): Promise<SculptMesh[] | null> {
  const d = await database();
  if (!d) return null;
  return new Promise(res => {
    try {
      const r = d.transaction(STORE).objectStore(STORE).get(key);
      r.onsuccess = () => res((r.result as Entry | undefined)?.meshes ?? null);
      r.onerror = () => res(null);
    } catch {
      res(null);
    }
  });
}

/** Keeps a figure's meshes for the next visit, dropping figures of older builds and the oldest ones. */
export async function cacheMeshes(key: string, meshes: SculptMesh[]): Promise<void> {
  const d = await database();
  if (!d) return;
  try {
    const store = d.transaction(STORE, 'readwrite').objectStore(STORE);
    store.put({ at: Date.now(), meshes } satisfies Entry, key);
    const all = store.getAllKeys();
    all.onsuccess = () => {
      const keys = (all.result as string[]).filter(k => k !== key);
      for (const k of keys) if (!k.startsWith(BUILD + '|')) store.delete(k);
      const mine = keys.filter(k => k.startsWith(BUILD + '|'));
      if (mine.length < KEEP) return;
      // Too many: read their ages and drop the oldest.
      let left = mine.length;
      const ages: [string, number][] = [];
      for (const k of mine) {
        const g = store.get(k);
        g.onsuccess = () => {
          ages.push([k, (g.result as Entry).at]);
          if (--left) return;
          ages.sort((a, b) => a[1] - b[1]);
          for (const [old] of ages.slice(0, mine.length - KEEP + 1)) store.delete(old);
        };
      }
    };
  } catch {
    /* the figure is just built again next time */
  }
}

// ---- the worker ----------------------------------------------------------------------------------------

interface Job {
  look: Look;
  q: FigureQuality;
}

type Reply = { ok: true; meshes: SculptMesh[] } | { ok: false; error: string };

const transferables = (ms: SculptMesh[]): Transferable[] =>
  ms.flatMap(m =>
    [m.position, m.normal, m.color, m.surf, m.index, m.skinIndex, m.skinWeight]
      .filter((a): a is NonNullable<typeof a> => a != null)
      .map(a => a.buffer),
  );

/** True inside a dedicated worker. */
const inWorker = (): boolean => {
  const W = (globalThis as { WorkerGlobalScope?: new () => unknown }).WorkerGlobalScope;
  return W != null && globalThis instanceof W;
};

/**
 * The worker's side: the 3D module is loaded a second time as the worker's script (so three.js is not
 * shipped twice), builds the figure without slicing and sends the meshes back.
 */
export function serveFigureJobs(): void {
  if (!inWorker()) return;
  // The eyes are painted on a 2D canvas; a worker has no document, but it has OffscreenCanvas.
  const g = globalThis as { document?: unknown };
  g.document ??= { createElement: () => new OffscreenCanvas(1, 1) };
  self.onmessage = (e: MessageEvent<Job>) => {
    let reply: Reply;
    try {
      const { meshes } = drive(withTape(figureSteps(e.data.look, e.data.q), null));
      reply = { ok: true, meshes };
      (self as unknown as Worker).postMessage(reply, transferables(meshes));
      return;
    } catch (err) {
      reply = { ok: false, error: String(err) };
    }
    (self as unknown as Worker).postMessage(reply);
  };
}

let workerUrl: string | null = null;
/** The URL the 3D module was loaded from; set by the module's entry point. */
export function setWorkerScript(url: string): void {
  workerUrl = url;
}

/** Meshes a figure in a worker. Resolves null if workers are not available or the job fails. */
export function meshInWorker(look: Look, q: FigureQuality): Promise<SculptMesh[] | null> {
  if (!workerUrl || typeof Worker === 'undefined') return Promise.resolve(null);
  return new Promise(res => {
    let w: Worker;
    try {
      w = new Worker(workerUrl!, { type: 'module', name: 'figur' });
    } catch {
      res(null);
      return;
    }
    const done = (v: SculptMesh[] | null) => {
      w.terminate();
      res(v);
    };
    w.onmessage = (e: MessageEvent<Reply>) => {
      if (!e.data.ok) console.warn('figure worker failed', e.data.error);
      done(e.data.ok ? e.data.meshes : null);
    };
    w.onerror = e => {
      console.warn('figure worker unavailable', e.message);
      e.preventDefault();
      done(null);
    };
    w.postMessage({ look, q } satisfies Job);
  });
}
