import { type Rng, mulberry32, pick, seedFrom } from '../engine/rng';
import type { Strength } from '../ai';
import type { Character, Look, QuipPool } from './types';

/**
 * Guests for tournaments: generated from an id, so the same id always gives the same person
 * (name, look, strength). They share one pool of sayings.
 */

const MEN = [
  'Franz',
  'Xaver',
  'Josef',
  'Alois',
  'Hans',
  'Michl',
  'Schorsch',
  'Korbinian',
  'Ludwig',
  'Toni',
  'Girgl',
  'Hias',
  'Bene',
  'Quirin',
  'Martl',
  'Lenz',
  'Wiggerl',
  'Kaspar',
  'Ferdl',
  'Stefan',
] as const;
const WOMEN = [
  'Vroni',
  'Burgi',
  'Zenzi',
  'Leni',
  'Kathi',
  'Rosi',
  'Gerti',
  'Moni',
  'Wally',
  'Lisl',
  'Afra',
  'Traudl',
  'Annamirl',
  'Steffi',
  'Marille',
  'Gundi',
] as const;
const SURNAMES = [
  'Huber',
  'Maier',
  'Brunner',
  'Gruber',
  'Obermaier',
  'Wimmer',
  'Hinterhuber',
  'Zehetmair',
  'Lechner',
  'Moosbauer',
  'Kerscher',
  'Stangl',
  'Reiter',
  'Sedlmayr',
  'Hofstetter',
  'Aigner',
  'Gschwendtner',
  'Pfanzelt',
  'Weichselgartner',
  'Hartl',
] as const;
const FROM = [
  'Schützenverein Moosach',
  'Freiwillige Feuerwehr Grafing',
  'Trachtenverein Aibling',
  'aus Rosenheim',
  'aus Dachau',
  'Stammgast im Kreuzwirt',
  'Burschenverein Haag',
  'Kirchenchor Ebersberg',
  'Titelverteidiger von 2019',
  'Busfahrer aus Wasserburg',
  'vom Sportverein Kirchseeon',
  'aus Erding',
  'Metzgerei am Platz',
  'Bürgermeister a. D.',
  'zum ersten Mal dabei',
] as const;

const SKINS = ['#eab894', '#f4caa8', '#d9a27e', '#c98e6b', '#f1c9a5'] as const;
const HAIRS = ['#2b1d12', '#6b3a1a', '#c9c4bb', '#8a6a3a', '#3a2a1a', '#b8732e', '#e2d6c3'] as const;
const BGS = ['#355c3a', '#2c4a6b', '#6b3a2c', '#5a4a6b', '#3a5a5a', '#7a5a2a', '#4a3a2a'] as const;
const CLOTH = ['#5d4a2e', '#1f4f7a', '#2f5a2a', '#7a2a2a', '#3a3a3a', '#6b5a3a', '#2a4a5a'] as const;
const ACCENTS = ['#b3122a', '#2f5a2a', '#c9a227', '#1f4f7a', '#e7e0cf'] as const;

/** Sayings for every guest. Lines with "!" are rude. */
export const GAST: QuipPool = {
  greet: [
    'Griaß Gott beinand. Auf a guade Runde!',
    'Servus! Mia kennan uns no ned, oder?',
    'Na, wer gwinnt heit an Korb?',
  ],
  pass: ['Weiter.', 'Do geht nix.', 'Weiter – de Kartn san zum Davolaffa.', '!So a Mistblattl.'],
  play: ['I dad spuin.', 'Auf geht’s!', 'Des probier i.'],
  playSolo: ['Solo – jetzt werd’s ernst.', 'I spui alloa, des langt.', '!Solo, und koana muckt.'],
  kontra: ['Kontra!', 'Des glaub i ned – Kontra.', '!Kontra, du Angeber.'],
  re: ['Re!', 'Freilich Re.'],
  trickBig: ['Des schaut guad aus.', 'Merci!', 'Des zählt.'],
  trickLost: ['Mei, des war z’vui.', 'Hoppala.', '!Kruzifix!'],
  smear: ['Do host was.', 'Schmier ma’s.'],
  search: ['Wo is de Sau?', 'Suach ma’s amoi.'],
  reveal: ['Do is de Sau!', 'Mia zwoa, Partner!'],
  winRound: ['Des waar’s.', 'Punkte san Punkte.', 'Schee war’s.'],
  loseRound: ['Na guad, nächstes Moi.', 'Des is a Turnier, koa Wunschkonzert.', '!Herrgott no amoi.'],
  schneiderWin: ['Schneider – des tuat eich weh.'],
  schneiderLose: ['Schneider … peinlich.'],
  schwarz: ['Schwarz! Des schreib i mir auf.'],
  laufende: ['Mit Laufende, gell.'],
  humanWins: ['Gratuliere, des war sauber.', 'Du kost des ja!'],
  humanLoses: ['Des kost Punkte, mei Liaba.', 'Im Turnier zählt jeder Stich.'],
  humanMistake: ['Hm, des hätt i anders gmacht.'],
  zam: ['Zamschmeißn – nix los heit.', 'Neu gebn, bittschön.'],
  tout: ['Tout! Jetzt schaut’s her.'],
};

const rand = (rng: Rng, a: number, b: number) => a + rng() * (b - a);

function lookFor(rng: Rng, woman: boolean, age: Look['age']): Look {
  const look: Look = {
    body: woman ? 'w' : 'm',
    bg: pick(BGS, rng),
    skin: pick(SKINS, rng),
    cheeks: '#d9766a',
    hair: age === 'old' ? pick(['#c9c4bb', '#e2d6c3'] as const, rng) : pick(HAIRS, rng),
    hairStyle: woman
      ? pick(['bun', 'curly', 'parted'] as const, rng)
      : pick(['short', 'parted', 'bald', 'curly'] as const, rng),
    outfit: woman ? pick(['dirndl', 'janker'] as const, rng) : pick(['janker', 'anzug', 'stallgwand'] as const, rng),
    outfitColor: pick(CLOTH, rng),
    accent: pick(ACCENTS, rng),
    age,
  };
  if (!woman && rng() < 0.35) {
    look.hat = rng() < 0.6 ? 'tirolerhut' : 'kappe';
    look.hatColor = pick(CLOTH, rng);
  }
  if (!woman && rng() < 0.45) {
    look.beardColor = look.hair;
    if (rng() < 0.5) look.mustache = rng() < 0.6 ? 'walrus' : 'thin';
    else look.beard = pick(['full', 'stubble', 'goatee'] as const, rng);
  }
  if (rng() < 0.25) look.glasses = pick(['round', 'hipster'] as const, rng);
  if (woman && rng() < 0.6) look.earrings = true;
  return look;
}

/** A guest, always the same for the same id. */
export function guest(id: string): Character {
  const rng = mulberry32(seedFrom(id));
  const woman = rng() < 0.35;
  const first = woman ? pick(WOMEN, rng) : pick(MEN, rng);
  const last = pick(SURNAMES, rng);
  const age = Math.round(rand(rng, 22, 78));
  const ageGroup: Look['age'] = age < 35 ? 'young' : age < 60 ? 'mid' : 'old';
  const r = rng();
  const strength: Strength = r < 0.2 ? 'anfaenger' : r < 0.85 ? 'stammtisch' : 'profi';
  return {
    id,
    // Bavarian style: surname first, as on a tournament list.
    name: `${last} ${first}`,
    title: pick(FROM, rng),
    age,
    bio: '',
    style: '',
    aggr: Math.round(rand(rng, -0.4, 0.8) * 10) / 10,
    strength,
    look: lookFor(rng, woman, ageGroup),
    quips: GAST,
    rivals: [],
  };
}

/** `n` guests with different names for a tournament field. */
export function guests(n: number, seed: number): Character[] {
  const out: Character[] = [];
  const names = new Set<string>();
  for (let i = 0; out.length < n && i < n * 20; i++) {
    const g = guest(`gast-${seed}-${i}`);
    if (names.has(g.name)) continue;
    names.add(g.name);
    out.push(g);
  }
  return out;
}
