import type { Strength } from '../ai';

/** Situations the characters react to. */
export type QuipEvent =
  | 'greet'
  | 'pass'
  | 'play'
  | 'playSolo'
  | 'klopf'
  | 'kontra'
  | 're'
  | 'trickBig'
  | 'trickLost'
  | 'smear'
  | 'search'
  | 'reveal'
  | 'winRound'
  | 'loseRound'
  | 'schneiderWin'
  | 'schneiderLose'
  | 'schwarz'
  | 'laufende'
  | 'humanWins'
  | 'humanLoses'
  | 'humanMistake'
  | 'idle'
  | 'ramsch'
  | 'ramschLose'
  | 'jungfrau'
  | 'zam'
  | 'tout'
  | 'bettel';

/** Lines starting with "!" are rude ("derb") and hidden in the tame mode. */
export type QuipPool = Partial<Record<QuipEvent, string[]>>;

export type Mood = 'neutral' | 'happy' | 'angry' | 'shocked' | 'smug';

/** Look of the SVG portrait, combined from parts. */
export interface Look {
  bg: string;
  skin: string;
  cheeks: string;
  hair: string;
  hairStyle: 'bald' | 'short' | 'bun' | 'parted' | 'curly' | 'undercut';
  hat?: 'tirolerhut' | 'kopftuch' | 'kappe' | 'beanie' | 'pileolus';
  hatColor?: string;
  beard?: 'full' | 'stubble' | 'goatee';
  beardColor?: string;
  mustache?: 'walrus' | 'thin';
  glasses?: 'round' | 'hipster';
  outfit: 'janker' | 'dirndl' | 'anzug' | 'soutane' | 'stallgwand' | 'hoodie';
  outfitColor: string;
  accent: string;
  earrings?: boolean;
  age: 'young' | 'mid' | 'old';
  /** Body shape for figures: 'm' or 'w'. Older saved looks may lack it; then it is guessed from the outfit. */
  body?: 'm' | 'w';
}

export interface Character {
  id: string;
  name: string;
  /** Short tag line under the name. */
  title: string;
  age: number;
  /** A few sentences of backstory, shown in the Stammtisch picker. */
  bio: string;
  /** How they play, in one line. */
  style: string;
  /** Bidding boldness: positive = bolder. */
  aggr: number;
  strength: Strength;
  look: Look;
  quips: QuipPool;
  /** Whom they like to needle (character ids). */
  rivals: string[];
}
