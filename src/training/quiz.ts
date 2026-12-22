import {
  type Card,
  type Game,
  type GameType,
  type Rng,
  SUITS,
  fullDeck,
  shuffle,
  points,
  cardName,
  makeCtx,
  trickWinner,
  legalMoves,
  sortHand,
  gameName,
  gameValue,
  DEFAULT_TARIF,
  SUIT_NAME,
  pick,
} from '../engine';
import { chooseGame } from '../ai';

/** Kinds of exercises; lessons pick from these. */
export type QuizKind =
  'einfach' | 'zugeben' | 'augen' | 'trumpf' | 'trumpfzahl' | 'stich' | 'bedienen' | 'rufsau' | 'ansage' | 'abrechnung';

export interface Option {
  id: string;
  label: string;
}

/**
 * One exercise. `mode` says how it is answered:
 * - `choice`: pick one of `options`
 * - `pick`: click one card of `cards`
 * - `multi`: click all correct cards of `cards`, then check
 */
export interface Question {
  kind: QuizKind;
  prompt: string;
  /** Context line, e.g. the game being played. */
  context?: string;
  /** A trick or other cards shown above the question. */
  shown?: { card: Card; label?: string }[];
  mode: 'choice' | 'pick' | 'multi';
  cards?: Card[];
  options?: Option[];
  answer: string[];
  explain: string;
}

const deal = (rng: Rng, n: number, from = fullDeck()): Card[] => shuffle(from.slice(), rng).slice(0, n);

const TRUMP_GAMES: Game[] = [
  { type: 'sau', suit: 'E' },
  { type: 'solo', suit: 'E' },
  { type: 'solo', suit: 'G' },
  { type: 'solo', suit: 'S' },
  { type: 'wenz' },
  { type: 'geier' },
];

/** The games a question may use, optionally narrowed by the lesson. */
function gamesFor(games?: readonly GameType[]): Game[] {
  const pool = games ? TRUMP_GAMES.filter(g => games.includes(g.type)) : [];
  return pool.length ? pool : TRUMP_GAMES;
}

function gameLabel(g: Game): string {
  return g.type === 'sau' ? 'Sauspiel (Herz ist Trumpf)' : gameName(g);
}

function numberOptions(correct: number, rng: Rng, spread = [-10, -4, -3, -2, 2, 3, 4, 10, 11]): Option[] {
  const set = new Set([correct]);
  while (set.size < 4) {
    const v = correct + pick(spread, rng);
    if (v >= 0) set.add(v);
  }
  return shuffle([...set], rng).map(v => ({ id: String(v), label: String(v) }));
}

/** Plain cards only: no trump of a Sauspiel, so beginners can look at one idea at a time. */
const plainCards = () => fullDeck().filter(c => !makeCtx({ type: 'sau' }).isTrump(c));

function einfach(rng: Rng): Question {
  const ctx = makeCtx({ type: 'sau' });
  // Two or three cards of the led suit, and somebody who could not follow.
  for (;;) {
    const cards = deal(rng, 4, plainCards());
    const led = ctx.eff(cards[0]!);
    const same = cards.filter(c => ctx.eff(c) === led).length;
    if (same < 2 || same > 3) continue;
    const winner = cards[trickWinner(cards, ctx)]!;
    const suit = SUIT_NAME[led as keyof typeof SUIT_NAME];
    return {
      kind: 'einfach',
      context: 'Es liegt kein Trumpf im Stich.',
      prompt: 'Die Karte ganz links ist ausgespielt. Welche Karte gewinnt den Stich?',
      mode: 'pick',
      cards,
      answer: [winner],
      explain: `${suit} ist ausgespielt, also zählen nur die ${suit}-Karten. Die höchste davon ist ${cardName(winner)}. Reihenfolge: Sau, Zehner, Kini, Neuner, Achter, Siebener.`,
    };
  }
}

function zugeben(rng: Rng): Question {
  const ctx = makeCtx({ type: 'sau' });
  for (;;) {
    const d = deal(rng, 6, plainCards());
    const led = d[0]!;
    const hand = sortHand(d.slice(1), ctx);
    const answer = hand.filter(c => ctx.eff(c) === ctx.eff(led));
    if (!answer.length || answer.length === hand.length) continue;
    const suit = SUIT_NAME[ctx.eff(led) as keyof typeof SUIT_NAME];
    return {
      kind: 'zugeben',
      prompt: `${cardName(led)} ist ausgespielt. Welche deiner Karten darfst du legen? Wähle alle aus.`,
      shown: [{ card: led, label: 'ausgespielt' }],
      mode: 'multi',
      cards: hand,
      answer,
      explain: `${suit} ist ausgespielt, und du hast ${suit}. Also musst du ${suit} zugeben.`,
    };
  }
}

function augen(rng: Rng): Question {
  const cards = deal(rng, 4);
  const sum = cards.reduce((a, c) => a + points(c), 0);
  return {
    kind: 'augen',
    prompt: 'Wie viele Augen liegen in diesem Stich?',
    shown: cards.map(card => ({ card })),
    mode: 'choice',
    options: numberOptions(sum, rng),
    answer: [String(sum)],
    explain:
      cards.map(c => `${cardName(c)} ${points(c)}`).join(' + ') +
      ` = ${sum}. Merke: Sau 11, Zehner 10, Kini 4, Ober 3, Unter 2.`,
  };
}

function trumpf(rng: Rng, games?: readonly GameType[]): Question {
  const g = pick(gamesFor(games), rng);
  const ctx = makeCtx(g);
  const d = shuffle(fullDeck(), rng);
  const t = d.find(c => ctx.isTrump(c))!;
  const others = d.filter(c => !ctx.isTrump(c)).slice(0, 3);
  const cards = shuffle([t, ...others], rng);
  const why =
    g.type === 'wenz'
      ? 'Im Wenz sind nur die vier Unter Trumpf.'
      : g.type === 'geier'
        ? 'Im Geier sind nur die vier Ober Trumpf.'
        : `Trumpf sind alle Ober, alle Unter und ${g.type === 'sau' ? 'Herz' : SUIT_NAME[g.suit!]}.`;
  return {
    kind: 'trumpf',
    context: gameLabel(g),
    prompt: 'Welche dieser Karten ist Trumpf?',
    mode: 'pick',
    cards,
    answer: [t],
    explain: `${cardName(t)} ist Trumpf. ${why}`,
  };
}

function trumpfzahl(rng: Rng, games?: readonly GameType[]): Question {
  const g = pick(gamesFor(games), rng);
  const ctx = makeCtx(g);
  const hand = sortHand(deal(rng, 8), makeCtx({ type: 'bettel' }));
  const n = hand.filter(c => ctx.isTrump(c)).length;
  return {
    kind: 'trumpfzahl',
    context: gameLabel(g),
    prompt: 'Wie viele Trümpfe hast du auf der Hand?',
    shown: hand.map(card => ({ card })),
    mode: 'choice',
    options: numberOptions(n, rng, [-2, -1, 1, 2, 3]),
    answer: [String(n)],
    explain: n
      ? `Trumpf: ${hand
          .filter(c => ctx.isTrump(c))
          .map(cardName)
          .join(', ')}.`
      : 'Kein einziger Trumpf.',
  };
}

function stich(rng: Rng, games?: readonly GameType[]): Question {
  const g = pick(gamesFor(games), rng);
  const ctx = makeCtx(g);
  // Prefer tricks where the answer isn't simply "the highest-looking card"
  let cards = deal(rng, 4);
  for (let i = 0; i < 6 && new Set(cards.map(c => ctx.eff(c))).size < 2; i++) cards = deal(rng, 4);
  const w = trickWinner(cards, ctx);
  const led = ctx.eff(cards[0]!);
  const wc = cards[w]!;
  const why =
    ctx.eff(wc) === 'T' && led !== 'T'
      ? `${cardName(wc)} ist Trumpf und sticht die ausgespielte Farbe.`
      : ctx.eff(wc) === 'T'
        ? `${cardName(wc)} ist der höchste Trumpf im Stich.`
        : `Keiner hat gestochen, also gewinnt die höchste ${SUIT_NAME[led as keyof typeof SUIT_NAME]}-Karte: ${cardName(wc)}.`;
  return {
    kind: 'stich',
    context: gameLabel(g),
    prompt: `Die erste Karte ist ausgespielt. Welche Karte macht den Stich?`,
    mode: 'pick',
    cards,
    answer: [wc],
    explain: why,
  };
}

function bedienen(rng: Rng): Question {
  const g = pick(
    TRUMP_GAMES.filter(x => x.type !== 'sau'),
    rng,
  );
  const ctx = makeCtx(g);
  for (;;) {
    const d = shuffle(fullDeck(), rng);
    const led = d[0]!;
    const hand = sortHand(d.slice(1, 7), ctx);
    const legal = legalMoves(hand, [led], g, ctx, true);
    if (legal.length === hand.length && rng() < 0.7) continue;
    const eff = ctx.eff(led);
    const what = eff === 'T' ? 'Trumpf' : SUIT_NAME[eff];
    return {
      kind: 'bedienen',
      context: gameLabel(g),
      prompt: `${cardName(led)} ist ausgespielt. Welche Karten darfst du spielen? Wähle alle aus.`,
      shown: [{ card: led, label: 'ausgespielt' }],
      mode: 'multi',
      cards: hand,
      answer: legal,
      explain:
        legal.length === hand.length
          ? `Du hast kein ${what} – also darfst du jede Karte spielen (stechen oder abwerfen).`
          : `${what} muss bedient werden${eff !== 'T' ? ' – Ober und Unter zählen dabei als Trumpf, nicht als Farbe' : ''}.`,
    };
  }
}

function rufsau(rng: Rng): Question {
  const sau = makeCtx({ type: 'sau' });
  for (;;) {
    const suit = pick(['E', 'G', 'S'] as const, rng);
    const ace: Card = `${suit}A`;
    const rest = shuffle(
      fullDeck().filter(c => c !== ace),
      rng,
    );
    const hand = sortHand([ace, ...rest.slice(0, 5)], sau);
    const nSuit = hand.filter(c => sau.eff(c) === suit).length;
    const scenario = pick(['lead', 'searched', 'other'] as const, rng);
    let trick: Card[] = [];
    if (scenario === 'searched') trick = [rest.find(c => sau.eff(c) === suit && !hand.includes(c))!];
    if (scenario === 'other')
      trick = [
        rest.find(c => !hand.includes(c) && sau.eff(c) !== suit && !hand.some(h => sau.eff(h) === sau.eff(c)))!,
      ].filter(Boolean);
    if (scenario !== 'lead' && !trick.length) continue;
    const g: Game = { type: 'sau', suit };
    const legal = legalMoves(hand, trick, g, sau, false);
    if (scenario === 'lead' && nSuit >= 4) continue;
    if (scenario === 'lead' && nSuit < 2) continue;
    const explain =
      scenario === 'lead'
        ? `Du hast die gerufene ${cardName(ace)}. Die Ruffarbe darfst du nur mit der Sau selbst anspielen – außer du hast vier oder mehr Karten davon (davonlaufen).`
        : scenario === 'searched'
          ? `Die Ruffarbe ist gesucht – jetzt muss die ${cardName(ace)} kommen, egal was du sonst hast.`
          : `Du kannst nicht bedienen und darfst frei abwerfen oder stechen – aber die Rufsau nicht abschmieren, solange ihre Farbe nicht gesucht ist.`;
    return {
      kind: 'rufsau',
      context: `Sauspiel – ein Mitspieler hat auf ${cardName(ace)} gerufen. Du hast sie!`,
      prompt:
        scenario === 'lead'
          ? 'Du spielst aus. Welche Karten darfst du spielen?'
          : `${cardName(trick[0]!)} ist ausgespielt. Welche Karten darfst du spielen?`,
      shown: trick.map(card => ({ card, label: 'ausgespielt' })),
      mode: 'multi',
      cards: hand,
      answer: legal,
      explain,
    };
  }
}

function ansage(rng: Rng): Question {
  const rules = { ramsch: true, geier: false, farbwenz: false, bettel: false };
  for (let tries = 0; ; tries++) {
    const hand = sortHand(deal(rng, 8));
    const d = chooseGame(hand, 0, rules, 0);
    const cat = !d.value ? 'weiter' : d.value.type === 'sau' ? 'sau' : d.value.type === 'wenz' ? 'wenz' : 'solo';
    if (cat === 'weiter' && tries < 6 && rng() < 0.75) continue;
    const opts: Option[] = [
      { id: 'weiter', label: 'Weiter' },
      { id: 'sau', label: 'Sauspiel' },
      { id: 'wenz', label: 'Wenz' },
      { id: 'solo', label: 'Farbsolo' },
    ];
    return {
      kind: 'ansage',
      context: 'Du sitzt in Vorhand, keiner hat vor dir angesagt.',
      prompt: 'Was würdest du mit diesem Blatt spielen?',
      shown: hand.map(card => ({ card })),
      mode: 'choice',
      options: opts,
      answer: [cat],
      explain: `${d.value ? 'Empfehlung: ' + gameName(d.value) + '. ' : 'Empfehlung: Weiter. '}${d.reason}`,
    };
  }
}

function abrechnung(rng: Rng): Question {
  const t = DEFAULT_TARIF;
  const type = pick<GameType>(['sau', 'sau', 'solo', 'wenz'], rng);
  const g: Game =
    type === 'sau' ? { type, suit: 'G' } : type === 'solo' ? { type, suit: pick([...SUITS], rng) } : { type };
  const schneider = rng() < 0.35;
  const schwarz = schneider && rng() < 0.25;
  const lauf = rng() < 0.5 ? 0 : type === 'wenz' ? pick([2, 3], rng) : pick([3, 4], rng);
  const klopf = rng() < 0.3 ? 1 : 0;
  const kontra = rng() < 0.25;
  const mult = 2 ** (klopf + (kontra ? 1 : 0));
  const v = gameValue(g, { schneider, schwarz, lauf, mult }, t);
  const parts = [`${type === 'sau' ? 'Sauspiel' : 'Solo'}-Tarif ${t[type === 'sau' ? 'sau' : 'solo']} ct`];
  if (schneider) parts.push('Schneider +10');
  if (schwarz) parts.push('Schwarz +10');
  if (lauf) parts.push(`${lauf} Laufende +${lauf * 10}`);
  const facts = [gameName(g), 'gewonnen'];
  if (schwarz) facts.push('Gegner ohne Stich');
  else if (schneider) facts.push('Gegner unter 31 Augen');
  if (lauf) facts.push(`${lauf} Laufende`);
  if (klopf) facts.push('einer hat geklopft');
  if (kontra) facts.push('Kontra');
  const opts = new Set([v, v * 2, v / 2, v + 10, v - 10, v * 3].filter(x => x > 0 && Number.isInteger(x)));
  const options = shuffle([...opts].slice(0, 4), rng);
  if (!options.includes(v)) options[0] = v;
  return {
    kind: 'abrechnung',
    context: `Tarif ${t.sau} ct / ${t.solo} ct. ${facts.join(', ')}.`,
    prompt:
      type === 'sau'
        ? 'Wie viel zahlt jeder Gegner an einen Gewinner?'
        : 'Wie viel zahlt jeder der drei Gegner an den Spieler?',
    mode: 'choice',
    options: shuffle(options, rng).map(x => ({ id: String(x), label: `${x} ct` })),
    answer: [String(v)],
    explain: `${parts.join(', ')}${mult > 1 ? `, dann ×${mult} (${[klopf ? 'Klopfen' : '', kontra ? 'Kontra' : ''].filter(Boolean).join(' und ')})` : ''} = ${v} ct.${type !== 'sau' ? ` Der Solospieler bekommt das von allen drei: ${3 * v} ct.` : ''}`,
  };
}

const GEN: Record<QuizKind, (rng: Rng, games?: readonly GameType[]) => Question> = {
  einfach,
  zugeben,
  augen,
  trumpf,
  trumpfzahl,
  stich,
  bedienen,
  rufsau,
  ansage,
  abrechnung,
};

/** Make an exercise; `games` narrows which games trump questions use. */
export function makeQuestion(kind: QuizKind, rng: Rng, games?: readonly GameType[]): Question {
  return GEN[kind](rng, games);
}

/** Check an answer (a list of option ids or cards). */
export function isCorrect(q: Question, given: readonly string[]): boolean {
  const a = new Set(q.answer);
  return given.length === a.size && given.every(x => a.has(x));
}

export const QUIZ_LABEL: Record<QuizKind, string> = {
  einfach: 'Stich ohne Trumpf',
  zugeben: 'Farbe zugeben',
  augen: 'Augen zählen',
  trumpf: 'Was ist Trumpf?',
  trumpfzahl: 'Trümpfe zählen',
  stich: 'Wer macht den Stich?',
  bedienen: 'Bedienen',
  rufsau: 'Rufsau-Regeln',
  ansage: 'Ansagen',
  abrechnung: 'Abrechnung',
};
