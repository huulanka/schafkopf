import { DEFAULT_RULES, type RuleOptions, type Seat, type TableSave } from '../engine';
import type { Strength } from '../ai';
import { DEFAULT_TABLE } from '../characters';
import { type Stats, emptyStats } from '../stats/stats';

/** Persistent settings, account and progress (localStorage, versioned keys). */

export type Tempo = 'langsam' | 'normal' | 'schnell';
export interface Settings extends RuleOptions {
  sau: number;
  solo: number;
  tempo: Tempo;
  derb: boolean;
  hilfe: boolean;
  ton: boolean;
  ambiente: boolean;
  haptik: boolean;
  trainer: boolean;
  /** "figur" = every character plays at their own strength. */
  staerke: 'figur' | Strength;
  table: string[];
  /** Classic 2D table, the 3D tavern, or 'auto': 3D where the device handles it well (see `wants3d`). */
  ansicht: 'auto' | 'klassisch' | '3d';
}

export const DEFAULTS: Settings = {
  ...DEFAULT_RULES,
  sau: 10,
  solo: 50,
  tempo: 'normal',
  derb: true,
  hilfe: true,
  ton: true,
  ambiente: false,
  haptik: true,
  trainer: false,
  staerke: 'figur',
  table: DEFAULT_TABLE.slice(),
  ansicht: 'auto',
};

export interface Konto {
  bal: number[];
  runde: number;
  hist: { n: number; g: string; d: number[] }[];
  dealer: Seat;
  /** Remaining games of running Bockrunden. */
  bock?: number[];
  /** Money in the Stock, in cents. */
  stock?: number;
}

export interface Progress {
  /** Best quiz score per lesson (0..1). */
  lessons: Record<string, number>;
  practiceStreak: number;
}

const store = {
  get<T>(k: string, d: T): T {
    try {
      const v = localStorage.getItem(k);
      return v ? { ...d, ...JSON.parse(v) } : d;
    } catch {
      return d;
    }
  },
  set(k: string, v: unknown): void {
    try {
      localStorage.setItem(k, JSON.stringify(v));
    } catch {
      /* storage unavailable (private mode, file preview) – play on without saving */
    }
  },
};

const K = {
  s: 'schafkopf.einst.v2',
  k: 'schafkopf.konto.v2',
  st: 'schafkopf.stats.v1',
  p: 'schafkopf.lernen.v1',
  t: 'schafkopf.turnier.v1',
  d: 'schafkopf.tisch.v1',
  a: 'schafkopf.start.v1',
};

/** Nobody has played, learned or changed a setting in this browser, and the first question was not asked yet. */
export function isFirstStart(): boolean {
  try {
    return ![K.a, K.s, K.k, K.p, K.t, K.d].some(k => localStorage.getItem(k));
  } catch {
    return false;
  }
}
export const firstStartDone = (): void => store.set(K.a, { done: true });

export const S: Settings = store.get(K.s, structuredClone(DEFAULTS));
export const KONTO: Konto = store.get<Konto>(K.k, { bal: [0, 0, 0, 0], runde: 0, hist: [], dealer: 3 });
export const STATS: Stats = store.get<Stats>(K.st, emptyStats());
export const PROGRESS: Progress = store.get<Progress>(K.p, { lessons: {}, practiceStreak: 0 });

// Until December 2026 'klassisch' was the stored default for everyone; the tavern was a preview. Once, it
// becomes 'auto', so the 3D tavern reaches the players it was made for.
const ANSICHT_V2 = 'schafkopf.ansicht.v2';
try {
  if (!localStorage.getItem(ANSICHT_V2)) {
    if (S.ansicht === 'klassisch') S.ansicht = 'auto';
    localStorage.setItem(ANSICHT_V2, '1');
  }
} catch {
  /* storage unavailable */
}

export const saveSettings = (): void => store.set(K.s, S);
export const saveKonto = (): void => store.set(K.k, KONTO);
export const saveStats = (): void => store.set(K.st, STATS);
export const saveProgress = (): void => store.set(K.p, PROGRESS);

export function resetKonto(): void {
  Object.assign(KONTO, { bal: [0, 0, 0, 0], runde: 0, hist: [], bock: [], stock: 0 });
  saveKonto();
}
export function resetStats(): void {
  Object.assign(STATS, emptyStats());
  saveStats();
}

export const SPEED: Record<Tempo, number> = { langsam: 1.5, normal: 1, schnell: 0.5 };

/** URL switches for demos and the screenshot script: ?seed=1&autoplay=1&tempo=schnell&open=schule */
export const PARAMS = new URLSearchParams(location.search);

/** A running tournament (plain data), or null. */
export const loadTour = <T>(): T | null => {
  try {
    const v = localStorage.getItem(K.t);
    return v ? (JSON.parse(v) as T) : null;
  } catch {
    return null;
  }
};
export const saveTour = (state: unknown): void => {
  if (state) store.set(K.t, state);
  else
    try {
      localStorage.removeItem(K.t);
    } catch {
      /* ignore */
    }
};

/** The table of a deal that is still running (seed + action log), so a reload can carry on with it. */
export const loadDeal = (): TableSave | null => {
  try {
    const v = localStorage.getItem(K.d);
    return v ? (JSON.parse(v) as TableSave) : null;
  } catch {
    return null;
  }
};
export const saveDeal = (save: TableSave | null): void => {
  if (save) store.set(K.d, save);
  else
    try {
      localStorage.removeItem(K.d);
    } catch {
      /* ignore */
    }
};
