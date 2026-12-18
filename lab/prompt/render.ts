import { type Seat, type SeatView, SEATS, makeCtx, roundFromView, sortHand } from '../../src/engine';
import type { LegalAction } from './actions';
import { cardLabel, gameLabel } from './names';

/** Bump on any change to the wording below: results of different prompt versions are not comparable. */
export const PROMPT_VERSION = 'wdm-prompt-1';

/** The rules of the lab rule set (`LAB_RULES`), in English with the Bavarian terms. Sent once per conversation. */
export const RULES_TEXT = `You are playing Schafkopf, a Bavarian trick-taking card game for four players.

CARDS. 32 cards in four suits: Acorns (E, Eichel), Leaves (G, Gras), Hearts (H, Herz), Bells (S, Schelln).
Ranks: Ace (A), Ten (10), King (K), Ober (O), Unter (U), Nine (9), Eight (8), Seven (7).
A card is written as suit letter + rank, e.g. HO = Ober of Hearts, E10 = Ten of Acorns.
Card points: Ace 11, Ten 10, King 4, Ober 3, Unter 2, 9/8/7 nothing. The deck has 120 points.

DEAL AND BIDDING. Each player gets 8 cards. Starting left of the dealer, each player bids once:
pass, or announce a game. A higher game beats a lower one: Sauspiel < Wenz < Solo; any Tout beats every plain game;
on equal games the earlier player keeps it. If everybody passes, the cards are thrown in.

GAMES.
- Sauspiel (partner game): the declarer calls the Ace of a plain suit (Acorns, Leaves or Bells, never Hearts).
  The declarer must not hold that Ace and must hold another card of that suit that is not trump. Whoever holds the
  called Ace is the declarer's secret partner; nobody else knows who it is until the Ace is played.
  Trumps from high to low: EO GO HO SO, EU GU HU SU, then HA H10 HK H9 H8 H7.
- Solo (one against three): the declarer names a trump suit. Trumps: the four Obers, the four Unters
  (as above), then the trump suit A 10 K 9 8 7.
- Wenz (one against three): only the four Unters are trump (EU GU HU SU). Obers rank as plain suit cards
  between King and Nine.
- Tout: a Solo or Wenz where the declarer promises to win every trick. Counts double.
In plain suits the order is A 10 K (O in Wenz) 9 8 7. Trump is a suit of its own.

PLAY. The player left of the dealer leads the first trick; the winner of a trick leads the next.
You must follow the led suit (trump counts as one suit). If you cannot, you may play any card.
There is no obligation to win a trick. The highest trump wins, otherwise the highest card of the led suit.
Sauspiel extras: when the called suit is led for the first time, the holder of the called Ace must play it.
The holder may not discard the called Ace on another suit before that, and may lead the called suit only with
the Ace itself, unless they hold four or more cards of that suit.

KONTRA AND RE. After the game is fixed, each opponent of the declaring party may say Kontra (doubles the
value); the declaring party may then answer Re (doubles again).

WINNING AND MONEY. The declaring party wins with at least 61 points; the opponents need 60 to defeat it.
Schneider: the losers took 30 points or fewer. Schwarz: the losers took no trick.
Tariff: Sauspiel 10 cents per player, Solo and Wenz 50 cents per opponent; +10 cents each for Schneider, Schwarz
and every Laufender (unbroken run of top trumps held by one party, counted from 3, in Wenz from 2).
A Tout has no Schneider or Schwarz extra but counts double. Kontra and Re double everything.

YOUR ANSWER. At each decision you get the table as you can see it and a numbered list of legal actions.
Reply with one JSON object and nothing else:
{"action": "<id from the list, e.g. a2>", "reason": "<one short sentence>", "comment": "<optional remark to the table, at most 80 characters>"}`;

const PHASE: Record<SeatView['phase'], string> = {
  idle: 'between deals',
  klopf: 'Klopfen',
  bid: 'bidding',
  kontra: 'Kontra (opponents may double)',
  re: 'Re (declaring party may double again)',
  play: 'card play',
};

/**
 * The table as `v.seat` may see it, plus the legal actions. Built from the `SeatView` alone, so it cannot
 * contain a card the seat does not know.
 */
export function renderState(v: SeatView, actions: readonly LegalAction[]): string {
  const me = v.seat;
  const lines: string[] = [];
  const dealer = v.deal?.dealer ?? v.dealer;
  lines.push(`You are seat ${me}. Play goes clockwise 0 → 1 → 2 → 3 → 0. The dealer is seat ${dealer}.`);
  lines.push(`Phase: ${PHASE[v.phase]}.`);

  if (v.bids.length)
    lines.push(
      'Bidding: ' +
        v.bids.map(b => `seat ${b.seat} ${b.game ? 'announced ' + gameLabel(b.game) : 'passed'}`).join('; ') +
        '.',
    );

  const r = roundFromView(v);
  if (v.game && v.player != null && r) {
    lines.push(`Game: ${gameLabel(v.game)}, declared by seat ${v.player}${v.player === me ? ' (you)' : ''}.`);
    lines.push(
      'Parties as far as you know: ' +
        SEATS.filter(s => s !== me)
          .map(s => partyOf(r.knownSide(me, s), s))
          .join('; ') +
        '.',
    );
    if (v.kontra) lines.push(`Kontra was given${v.re ? ', and Re was answered' : ''}.`);
  }

  if (v.tricks.length) {
    lines.push('Tricks so far:');
    v.tricks.forEach((t, i) =>
      lines.push(
        `  ${i + 1}. ${t.cards.map(p => `seat ${p.seat}: ${p.card}`).join(', ')} → won by seat ${t.winner} (${t.pts} points)`,
      ),
    );
    const taken = SEATS.map(s => v.tricks.filter(t => t.winner === s).reduce((a, t) => a + t.pts, 0));
    lines.push('Points taken: ' + SEATS.map(s => `seat ${s}: ${taken[s]}`).join(', ') + '.');
  }
  if (v.phase === 'play')
    lines.push(
      v.trick.length
        ? `Current trick: ${v.trick.map(p => `seat ${p.seat}: ${p.card}`).join(', ')}. You play next.`
        : 'You lead the next trick.',
    );

  const ctx = makeCtx(v.game ?? { type: 'sau' });
  lines.push(`Your hand (${v.hand.length} cards): ${sortHand(v.hand, ctx).map(cardLabel).join(', ')}.`);
  if (v.phase === 'play')
    lines.push(
      'Cards left: ' +
        SEATS.filter(s => s !== me)
          .map(s => `seat ${s}: ${v.handSizes[s]}`)
          .join(', ') +
        '.',
    );

  lines.push('Legal actions:');
  for (const a of actions) lines.push(`  ${a.id}: ${a.label}`);
  return lines.join('\n');
}

function partyOf(side: 'same' | 'opp' | 'unknown', s: Seat): string {
  if (side === 'same') return `seat ${s} is on your side`;
  if (side === 'opp') return `seat ${s} is against you`;
  return `seat ${s} unknown`;
}
