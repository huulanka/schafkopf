import {
  type Card,
  type EffSuit,
  type Round,
  type RuleOptions,
  type Seat,
  type Suit,
  type Trick,
  DEFAULT_RULES,
  DEFAULT_TARIF,
  SUIT_NAME,
  Table,
  cardName,
  points,
  rankOf,
  trickWinner,
} from '../engine';
import { heuristicPlay } from '../ai';

/**
 * The guided first game: one scripted deal at the real table, for somebody who has never played. The deal is an
 * ordinary seeded `Table`, so nothing about the rules is special. What the Wirt says is derived from the position
 * and not from a script, so it stays right whatever card the player chooses.
 */

/** Chosen so that every idea of a first game comes up when the player follows the advice; see `guided.test.ts`. */
export const GUIDED_SEED = 3162;
const RULES: RuleOptions = { ...DEFAULT_RULES, klopfen: false, ramsch: false };

export const guidedTable = (seed = GUIDED_SEED): Table =>
  new Table({ rules: RULES, tarif: { ...DEFAULT_TARIF }, seed, dealer: 3 });

/** The aces that can be called in a Sauspiel. */
export const CALLABLE = ['E', 'G', 'S'] as const;
export type Callable = (typeof CALLABLE)[number];

/** Why this ace can or cannot be called with this hand. */
export function callCheck(hand: readonly Card[], suit: Callable): { ok: boolean; text: string } {
  const ace: Card = `${suit}A`;
  if (hand.includes(ace))
    return {
      ok: false,
      text: `Die ${cardName(ace)} hast du selbst. Rufen kannst du nur eine Sau, die ein anderer hat – der wird dann dein Partner.`,
    };
  const own = hand.filter(c => c[0] === suit && !['O', 'U'].includes(rankOf(c)));
  if (!own.length)
    return {
      ok: false,
      text: `Von ${SUIT_NAME[suit]} hast du keine Karte (Ober und Unter zählen nicht, die sind Trumpf). Rufen darfst du nur eine Farbe, von der du selbst eine Karte hast.`,
    };
  return {
    ok: true,
    text: `Genau: Die ${cardName(ace)} fehlt dir, und mit ${own.map(cardName).join(' und ')} hast du die Farbe.`,
  };
}

/** The ideas of a first game, each explained when it first comes up. */
export type Topic = 'ausspielen' | 'trumpf' | 'farbe' | 'frei' | 'schmieren' | 'allein';

export interface Advice {
  /** What the player has to know now; ideas that were explained before are left out. */
  text: string;
  /** Ideas explained in `text`. */
  topics: Topic[];
  /** The card the Wirt would play, and why; null once the player should try alone. */
  hint: { card: Card; reason: string } | null;
}

/** From this trick on (counted from 0) the player decides without a suggested card. */
export const ALONE_FROM = 5;

const effName = (e: EffSuit): string => (e === 'T' ? 'Trumpf' : SUIT_NAME[e as Suit]);
type Name = (s: Seat) => string;

export function recapOf(t: Trick, R: Round, name: Name): string {
  const cards = t.cards.map(p => p.card);
  const best = cards[trickWinner(cards, R.ctx)]!;
  const led = R.ctx.eff(cards[0]!);
  const why =
    led === 'T'
      ? 'dem höchsten Trumpf'
      : R.ctx.isTrump(best)
        ? 'einem Trumpf, der jede Farbe sticht'
        : `der höchsten ${SUIT_NAME[led]}-Karte`;
  const side = R.onPlayerSide(t.winner) ? 'für euch' : 'für die Gegner';
  const who = t.winner === 0 ? 'Den Stich hast du gemacht' : `Den Stich hat ${name(t.winner)} gemacht`;
  return `${who}, mit ${why} (${cardName(best)}): ${t.pts} Augen ${side}.`;
}

/** The called ace has fallen in the last trick: now everybody knows who plays together. */
export const partnerNews = (R: Round, name: Name): string =>
  R.lastTrick?.cards.some(p => p.card === `${R.game!.suit}A`)
    ? `Dabei ist die gerufene Sau gefallen. Jetzt wissen auch ohne offene Karten alle: **${name(R.partner!)} ist dein Partner.**`
    : '';

/** What the Wirt says before the player's card. `R` is the open deal, `own` the player's own view of it. */
export function advise(R: Round, own: Round, seen: ReadonlySet<Topic>, name: Name): Advice {
  const { ctx } = R;
  const topics: Topic[] = [];
  const text: string[] = [];
  /** The long explanation the first time, the short reminder (if any) afterwards. */
  const teach = (t: Topic, first: string, later?: string) => {
    if (!seen.has(t)) {
      topics.push(t);
      text.push(first);
    } else if (later) text.push(later);
  };
  const partner = R.partner!;
  const d = heuristicPlay(own, 0);
  if (!R.trick.length) {
    teach(
      'ausspielen',
      'Du spielst aus und bestimmst damit, was die anderen zugeben müssen. Wer ein Spiel ansagt, spielt am Anfang gern **Trumpf** aus, damit den Gegnern die Trümpfe ausgehen.',
      'Du hast den letzten Stich gemacht, also spielst du aus.',
    );
  } else {
    const led = ctx.eff(R.trick[0]!.card);
    const follows = R.hands[0]!.some(c => ctx.eff(c) === led);
    if (!follows) {
      teach(
        'frei',
        `${effName(led)} ist ausgespielt, und du hast keine Karte davon. Jetzt darfst du jede Karte nehmen: mit Trumpf **stechen** oder etwas anderes **abwerfen**.`,
        `${effName(led)} hast du nicht, also darfst du stechen oder abwerfen.`,
      );
    } else if (led === 'T') {
      teach(
        'trumpf',
        '**Trumpf** ist ausgespielt, also müssen alle Trumpf zugeben, solange sie einen haben. Das heißt **bedienen**. Drübergehen musst du nicht.',
        'Trumpf ist ausgespielt: Trumpf zugeben.',
      );
    } else {
      teach(
        'farbe',
        `**${effName(led)}** ist ausgespielt, also musst du ${effName(led)} zugeben. Ober und Unter zählen als Trumpf, nicht als Farbe.`,
        `${effName(led)} ist ausgespielt: ${effName(led)} zugeben.`,
      );
    }
    const lead = R.trick[trickWinner(R.trickCards(), ctx)]!.seat;
    // Only when the Wirt would do it himself, and once everybody knows the partner.
    if (R.revealed && lead === partner && points(d.value) >= 10)
      teach(
        'schmieren',
        `Der Stich gehört gerade ${name(partner)}, deinem Partner. Leg viele Augen dazu, das heißt **schmieren**.`,
      );
  }
  const legal = R.legal(0);
  if (legal.length === 1) {
    text.push(`Dir bleibt nur ${cardName(legal[0]!)}.`);
    return { text: text.join(' '), topics, hint: null };
  }
  if (R.tricks.length >= ALONE_FROM) {
    teach('allein', '**Jetzt probier es allein.** Wenn du nicht weiterweißt, hilft dir oben der Knopf „Tipp“.');
    return { text: text.join(' '), topics, hint: null };
  }
  return { text: text.join(' '), topics, hint: { card: d.value, reason: d.reason } };
}

/** How the game ended, for the closing words. */
export function resultOf(R: Round, name: Name): { won: boolean; us: number; them: number; text: string } {
  const us = R.taken.reduce((a, p, s) => a + (R.onPlayerSide(s as Seat) ? p : 0), 0);
  const them = 120 - us;
  const won = us >= 61;
  return {
    won,
    us,
    them,
    text: `Du und ${name(R.partner!)} habt zusammen ${us} Augen, die Gegner ${them}. ${won ? 'Zum Gewinnen braucht die Spielpartei 61 – geschafft!' : 'Zum Gewinnen hätte es 61 gebraucht. Macht nichts, das passiert jedem.'}`,
  };
}
