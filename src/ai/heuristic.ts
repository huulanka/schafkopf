import { type Card, type Seat, fullDeck, points, rankOf, suitOf, cardName, SUIT_NAME } from '../engine/cards';
import { trickWinner } from '../engine/context';
import { isSolo } from '../engine/games';
import type { Round } from '../engine/round';
import type { Decision } from './bidding';

/**
 * Rule-based card play ("Stammtisch" strength). Encodes the classic table wisdom:
 * the declarer's party pulls trumps, the defenders search the called ace,
 * partners grease ("schmieren") safe tricks, cheap cards go on lost tricks.
 * Every branch names its reason so the trainer can explain it.
 */
export function heuristicPlay(R: Round, seat: Seat): Decision<Card> {
  const legal = R.legal(seat);
  if (legal.length === 1) return { value: legal[0]!, reason: 'Nur de oane Karte is erlaubt.' };
  const g = R.game!;
  const ctx = R.ctx;
  const hand = R.hands[seat]!;
  const tcards = R.trickCards();
  const isT = (c: Card) => ctx.isTrump(c);
  const byStr = (a: Card, b: Card) => ctx.str(a) - ctx.str(b);
  const lowest = (list: Card[]) =>
    list.slice().sort((a, b) => points(a) - points(b) || (isT(a) ? 1 : 0) - (isT(b) ? 1 : 0) || byStr(a, b))[0]!;
  const wins = (c: Card) => trickWinner([...tcards, c], ctx) === tcards.length;
  const unseen = fullDeck().filter(c => !R.played.has(c) && !hand.includes(c));
  const higherOut = (c: Card) => unseen.some(u => ctx.eff(u) === ctx.eff(c) && ctx.str(u) > ctx.str(c));
  const trumpsOut = unseen.filter(isT).length;
  const say = (value: Card, reason: string): Decision<Card> => ({ value, reason });

  if (g.type === 'ramsch') {
    if (!tcards.length)
      return say(
        legal.slice().sort((a, b) => byStr(a, b) || points(a) - points(b))[0]!,
        'Im Ramsch spielt man niedrig aus, damit man den Stich nicht kriegt.',
      );
    const under = legal.filter(c => !wins(c));
    if (under.length)
      return say(
        under.sort((a, b) => points(b) - points(a) || byStr(b, a))[0]!,
        'Drunterbleiben und dabei möglichst viele Augen loswerden.',
      );
    return say(
      legal.slice().sort((a, b) => byStr(b, a))[0]!,
      'Der Stich ist eh weg – dann mit der höchsten Karte, die später gefährlich wäre.',
    );
  }
  if (g.type === 'bettel') {
    if (seat === R.player) {
      if (!tcards.length)
        return say(legal.slice().sort(byStr)[0]!, 'Beim Bettel spielt der Spieler die kleinste Karte aus.');
      const under = legal.filter(c => !wins(c));
      if (under.length) return say(under.sort(byStr).pop()!, 'Die höchste Karte, die gerade noch drunter bleibt.');
      return say(legal.slice().sort(byStr)[0]!, 'Es geht nicht drunter – dann wenigstens die kleinste.');
    }
    return say(legal.slice().sort(byStr)[0]!, 'Gegen den Bettel klein bleiben, damit der Spieler stechen muss.');
  }

  const playerSide = R.onPlayerSide(seat);

  // ---- Leading ----
  if (!tcards.length) {
    const trumps = legal.filter(isT).sort(byStr);
    const aces = legal.filter(c => !isT(c) && rankOf(c) === 'A' && !higherOut(c));
    if (playerSide && trumps.length && trumpsOut > 0) {
      const top = trumps[trumps.length - 1]!;
      if (!higherOut(top))
        return say(
          top,
          `Trumpf ziehen mit dem höchsten (${cardName(top)}): Als Spielpartei holt man den Gegnern die Trümpfe raus.`,
        );
      if (seat === R.player && isSolo(g))
        return say(top, 'Als Solospieler Trumpf ziehen, damit die Gegner nicht schmieren können.');
      if (g.type === 'sau') {
        const c = trumps.find(c => rankOf(c) !== 'O') ?? trumps[0]!;
        return say(c, 'Trumpf ziehen, aber die Ober aufheben – die werden später noch gebraucht.');
      }
      return say(top, 'Trumpf ziehen.');
    }
    if (!playerSide && g.type === 'sau' && !R.searched) {
      const cs = legal.filter(c => ctx.eff(c) === g.suit);
      if (cs.length)
        return say(
          cs.sort(byStr)[0]!,
          `Die Rufsau suchen: ${SUIT_NAME[g.suit!]} ausspielen, dann muss der Partner seine Sau zeigen.`,
        );
    }
    if (aces.length) return say(aces[0]!, `Die freie ${cardName(aces[0]!)} holt sicher ihre Augen.`);
    const side = legal.filter(c => !isT(c));
    if (side.length) {
      const cnt = (s: string) => hand.filter(c => !isT(c) && suitOf(c) === s).length;
      const c = side.sort(
        (a, b) =>
          (points(a) >= 10 ? 1 : 0) - (points(b) >= 10 ? 1 : 0) || cnt(suitOf(a)) - cnt(suitOf(b)) || byStr(a, b),
      )[0]!;
      return say(c, 'Eine kurze Farbe mit einer kleinen Karte anspielen – so wird man frei und kann später stechen.');
    }
    return say(trumps[0]!, 'Nur noch Trumpf – den kleinsten.');
  }

  // ---- Following ----
  const wi = trickWinner(tcards, ctx);
  const curSeat = R.trick[wi]!.seat;
  const cur = tcards[wi]!;
  const partnerWins = R.knownSide(seat, curSeat) === 'same';
  const last = tcards.length === 3;
  const trickPts = tcards.reduce((a, c) => a + points(c), 0);
  const winners = legal.filter(wins).sort(byStr);
  const ledEff = ctx.eff(tcards[0]!);
  const ledBefore = R.tricks.some(t => ctx.eff(t.cards[0]!.card) === ledEff);
  const safe = last || (!higherOut(cur) && (ctx.eff(cur) === 'T' || !ledBefore));

  if (partnerWins && safe) {
    const c = legal.slice().sort((a, b) => {
      const v = (x: Card) => points(x) - (isT(x) ? (['O', 'U'].includes(rankOf(x)) ? 20 : 6) : 0);
      return v(b) - v(a);
    })[0]!;
    return say(
      c,
      points(c) >= 10
        ? `Schmieren: Der Partner hat den Stich sicher, also ${cardName(c)} mit ${points(c)} Augen drauf.`
        : 'Der Partner hat den Stich – möglichst viele Augen dazugeben.',
    );
  }
  if (winners.length && !partnerWins) {
    if (last) {
      const cheap = winners[0]!;
      if (trickPts + points(cheap) >= 4 || !isT(cheap) || ctx.str(cheap) < 92)
        return say(cheap, `Als Letzter so billig wie möglich stechen (${cardName(cheap)}).`);
    } else {
      const boss = winners.filter(c => !higherOut(c));
      if (boss.length && (trickPts >= 10 || !isT(boss[0]!))) {
        const c = boss.sort((a, b) => points(b) - points(a))[0]!;
        return say(
          c,
          `${cardName(c)} ist die höchste Karte, die noch draußen ist – damit gehört der Stich sicher uns.`,
        );
      }
      if (trickPts >= 14) {
        const c = winners[winners.length - 1]!;
        return say(c, `Es liegen schon ${trickPts} Augen – hoch stechen, damit keiner mehr drübergeht.`);
      }
      if (!isT(winners[0]!) && ledEff !== 'T')
        return say(winners[winners.length - 1]!, 'Die Farbe mit der höchsten Karte bedienen und den Stich holen.');
    }
  }
  if (partnerWins && !safe && winners.length && trickPts >= 10)
    return say(
      winners[winners.length - 1]!,
      'Der Partner liegt vorn, ist aber nicht sicher – lieber selber übernehmen.',
    );
  const c = lowest(legal);
  return say(
    c,
    winners.length
      ? 'Der Stich lohnt sich nicht – eine billige Karte abgeben.'
      : `Den Stich kriegt man eh nicht – die billigste Karte (${cardName(c)}) dazu.`,
  );
}
