import {
  type Card,
  type Game,
  type Seat,
  SEATS,
  Round,
  cardName,
  points,
  trickWinner,
  mulberry32,
  type Rng,
  type Action,
  type RuleOptions,
  type Tarif,
  type TableEvent,
  type BockReason,
  Table,
  totalDeltas,
  bockReason,
  BOCK_GAMES,
} from '../engine';
import { type Strength, type Decision, decide, heuristicPlay } from '../ai';
import { BANTER, byId, quipFor, type Mood } from '../characters';
import { assessBid, assessPlay } from '../training/trainer';
import { recordGame } from '../stats/stats';
import { portrait } from '../art/portraits';
import { $, esc, eur, eurPlain, cls, sleep } from './dom';
import { S, KONTO, STATS, PARAMS, saveKonto, saveStats } from './state';
import { SND, vibrate } from './sound';
import {
  seatTable,
  seatWith,
  renderSeats,
  renderTafel,
  renderFilz,
  renderHand,
  setInfo,
  setBacks,
  markTurn,
  clearTrick,
  say,
  quip,
  setMood,
  randomSeat,
  charAt,
  nameOf,
  gname,
  logReason,
  clearLog,
} from './table';
import {
  banner,
  stamp,
  schaum,
  funken,
  dealAnim,
  playAnim,
  collectAnim,
  rectOf,
  cardSize,
  seatRect,
  prost,
} from './anim';
import { askYesNo, humanBid } from './panel';
import { humanPlay } from './input';
import { dlg, type ReasonEntry } from './dialogs';
import { showWirt, hideWirt } from './wirt';
import { activeTour, afterGame, pts, ptsPlain, roundEnd, tablePoints, tourChars, tourTable } from './turnier';
import { tavern } from './view3d';
import type { Tournament } from '../tournament';

/** Live game state shared with the header buttons. */
const SEED = PARAMS.has('seed') ? Number(PARAMS.get('seed')) : null;

export const live = {
  /** The session table; recreated when the stored balance no longer matches it (e.g. after a reset). */
  T: null as Table | null,
  /** The current deal (also after it ended, for the "Letzter Stich" dialog). */
  R: null as Round | null,
  /** Why each card of the current and last trick was played. */
  reasons: new Map<string, ReasonEntry>(),
  autoplay: PARAMS.has('autoplay'),
  rng: (SEED != null ? mulberry32(SEED) : Math.random) as Rng,
};

const strengthOf = (s: Seat): Strength => (S.staerke === 'figur' ? charAt(s).strength : S.staerke);
const aggrOf = (s: Seat): number => charAt(s).aggr + (strengthOf(s) === 'anfaenger' ? 1.2 : 0);
const auto = () => live.autoplay;

/** Close a result dialog automatically in demo mode. */
function autoClose(ms: number): void {
  if (auto()) setTimeout(() => document.querySelector<HTMLElement>('#dlg-box .unten .bt:last-child')?.click(), ms);
}

/** The session table, kept across games as long as it matches the stored balance. */
/** The parts of the stored balance the table also keeps, to tell whether both still agree. */
const kontoState = () => JSON.stringify([KONTO.dealer, KONTO.bal, KONTO.bock ?? [], KONTO.stock ?? 0]);
const tableState = (T: Table) => JSON.stringify([T.dealer, T.balances, T.bock, T.stock]);

/**
 * Copy the table's balances, Bock and Stock into the stored balance – unless the balance was reset
 * during the deal; then only `deltas` are added, and the next deal starts a fresh table.
 */
function syncKonto(T: Table, before: string, deltas: number[]): void {
  if (kontoState() === before) {
    Object.assign(KONTO, { dealer: T.dealer, bal: T.balances.slice(), bock: T.bock.slice(), stock: T.stock });
  } else deltas.forEach((d, i) => (KONTO.bal[i]! += d));
  saveKonto();
}

function tableFor(): Table {
  const rules: RuleOptions = {
    ramsch: S.ramsch,
    geier: S.geier,
    farbwenz: S.farbwenz,
    bettel: S.bettel,
    kurz: !!S.kurz,
    bock: !!S.bock,
    stock: !!S.stock,
  };
  const tarif: Tarif = { sau: S.sau, solo: S.solo };
  let T = live.T;
  if (!T || tableState(T) !== kontoState()) {
    T = live.T = new Table({
      rules,
      tarif,
      seed: SEED ?? Math.floor(Math.random() * 2 ** 32),
      dealer: KONTO.dealer,
      balances: KONTO.bal.slice(),
      bock: KONTO.bock ?? [],
      stock: KONTO.stock ?? 0,
    });
  } else if (JSON.stringify([T.rules, T.tarif]) !== JSON.stringify([rules, tarif])) {
    T.apply({ type: 'rules', rules, tarif });
  }
  return T;
}

/** The AI's action for `s`; seat 0 in demo mode plays like a Stammtisch player without extra boldness. */
function aiFor(T: Table, s: Seat): Decision<Action> {
  const p = s === 0 ? { strength: 'stammtisch' as const, aggr: 0 } : { strength: strengthOf(s), aggr: aggrOf(s) };
  return decide(T, s, p, live.rng);
}

/** The value of an AI decision, narrowed to the action type the current phase expects. */
function aiValue<K extends Action['type']>(T: Table, s: Seat, type: K): Decision<Extract<Action, { type: K }>> {
  const d = aiFor(T, s);
  if (d.value.type !== type) throw new Error(`AI answered ${d.value.type} in phase ${type}`);
  return d as Decision<Extract<Action, { type: K }>>;
}

/** One complete game, from the deal to the settlement. */
export async function runde(): Promise<void> {
  const tour = activeTour();
  const T = tour ? tourTable(tour) : tableFor();
  // Snapshot of the stored balance (the tournament does not touch it).
  const before = tour ? '' : kontoState();
  if (tour) seatWith(tourChars(tour));
  else seatTable();
  renderSeats();
  T.apply({ type: 'deal' });
  const R = T.round!;
  live.R = R;
  live.reasons.clear();
  clearLog();
  hideWirt();
  clearTrick();
  markTurn(-1);
  renderFilz(R);
  setInfo(R);
  renderTafel();
  $('#hand').innerHTML = '';
  for (const s of [1, 2, 3] as const) setBacks(s, 0);
  await sleep(300);
  await dealAnim(R, 0);
  renderFilz(R);

  // ---- Klopfen ----
  while (T.phase === 'klopf') {
    const s = T.turn!;
    if (s === 0) {
      const yes = auto()
        ? aiValue(T, 0, 'klopf').value.yes
        : await askYesNo(`Deine erstn ${R.perHand === 6 ? 'drei' : 'vier'} Kartn. Klopfst?`, 'Klopfa!', 'Ned klopfa');
      T.apply({ type: 'klopf', seat: 0, yes });
      if (yes) {
        SND.klopf();
        say(0, '*klopf klopf*');
        vibrate([20, 60, 20]);
      }
    } else {
      markTurn(s);
      await sleep(300);
      const d = aiValue(T, s, 'klopf');
      T.apply(d.value);
      if (d.value.yes) {
        SND.klopf();
        tavern()?.gesture(s, 'slam');
        quip(s, 'klopf', 1, 'smug');
        logReason(s, 'klopft', d.reason);
        await sleep(900);
      }
    }
    setInfo(R);
    renderFilz(R);
  }
  markTurn(-1);
  await dealAnim(R, 1);

  // ---- Reizen ----
  let stockPaid: number[] | null = null;
  const onBid = (ev: TableEvent[]) => {
    for (const e of ev) if (e.type === 'stock') stockPaid = e.deltas;
  };
  while (T.phase === 'bid') {
    const s = T.turn!;
    markTurn(s);
    const minRank = T.minRank;
    if (s === 0) {
      const g: Game | null = auto() ? aiValue(T, 0, 'bid').value.game : await humanBid(R, minRank, T.bidder, T.rules);
      if (S.trainer && !auto()) {
        const a = assessBid(R.hands[0]!, minRank, T.rules, g, S.derb);
        STATS.bids[a.grade]++;
        showWirt(a.grade, a.text);
      }
      onBid(T.apply({ type: 'bid', seat: 0, game: g }));
      say(0, g ? 'I dad spuin!' : 'Weiter.');
      await sleep(500);
    } else {
      await sleep(650);
      const d = aiValue(T, s, 'bid');
      const g = d.value.game;
      onBid(T.apply(d.value));
      logReason(s, g ? `sagt ${gname(g)} an` : 'sagt weiter', d.reason);
      if (g) quip(s, g.type === 'sau' ? 'play' : 'playSolo', 1, 'smug');
      else quip(s, 'pass', 0.85);
      await sleep(1000);
    }
  }
  markTurn(-1);
  if (!R.game) {
    const paid = stockPaid as number[] | null;
    banner(
      'Zamgschmissn!',
      paid
        ? `Jeder zahlt ${eurPlain(-paid[0]!)} in Stock – jetzt san ${eurPlain(T.stock)} drin`
        : 'Koaner spuit – es werd neu gebn',
      2200,
    );
    quip(randomSeat(), 'zam', 1, 'angry');
    if (paid) SND.klirr();
    if (!tour) syncKonto(T, before, paid ?? [0, 0, 0, 0]);
    renderTafel();
    await sleep(2400);
    return;
  }
  const best = R.game;
  const bp = R.player;
  renderHand(R, false);
  renderFilz(R);
  setInfo(R);
  if (best.type === 'ramsch') {
    banner('Ramsch!', 'Wer de meistn Augn hod, zahlt', 2200);
    quip(randomSeat(), 'ramsch');
  } else {
    banner(bp === 0 ? 'Du spuist' : nameOf(bp!) + ' spuit', gname(best), 2400);
    if (best.tout && bp) quip(bp, 'tout', 1, 'smug');
    if (best.type === 'bettel' && bp) quip(bp, 'bettel');
  }
  SND.tusch();
  await sleep(2400);

  if (best.sie) {
    stamp('SIE!');
    schaum(60);
    SND.klirr();
    await sleep(1800);
    return abrechnung(T, before, tour);
  }

  // ---- Kontra / Re ----
  while (T.phase === 'kontra') {
    const s = T.turn!;
    let k: boolean;
    if (s === 0)
      k = auto()
        ? aiValue(T, 0, 'kontra').value.yes
        : await askYesNo(`${nameOf(bp!)} spuit ${gname(best)}. Gibst Kontra?`, 'Kontra!', 'Passt scho');
    else {
      const d = aiValue(T, s, 'kontra');
      k = d.value.yes;
      if (k) logReason(s, 'gibt Kontra', d.reason);
    }
    T.apply({ type: 'kontra', seat: s, yes: k });
    if (k) {
      if (s === 0) say(0, 'Kontra!');
      else quip(s, 'kontra', 1, 'angry');
      tavern()?.gesture(s, 'slam');
      if (bp) {
        setMood(bp, 'shocked');
        tavern()?.gesture(bp, 'hit');
      }
      stamp('KONTRA!');
      SND.klopf();
      await sleep(1600);
    }
  }
  while (T.phase === 're') {
    const s = T.turn!;
    let re: boolean;
    if (s === 0)
      re = auto() ? aiValue(T, 0, 're').value.yes : await askYesNo('Kontra gega di! Sagst Re?', 'Re!', 'Lieber ned');
    else {
      const d = aiValue(T, s, 're');
      re = d.value.yes;
      if (re) logReason(s, 'sagt Re', d.reason);
    }
    T.apply({ type: 're', seat: s, yes: re });
    if (re) {
      if (s === 0) say(0, 'Re!');
      else quip(s, 're', 1, 'smug');
      tavern()?.gesture(s, 'slam');
      stamp('RE!');
      SND.klopf();
      await sleep(1600);
    }
  }
  renderFilz(R);

  // ---- Spielen ----
  while (T.phase === 'play') {
    const s = T.turn!;
    markTurn(s);
    let c: Card;
    let from;
    const lead = R.trick.length === 0;
    if (lead) {
      // keep the reasons of the last trick for the "Letzter Stich" dialog
      const last = R.lastTrick;
      for (const [k] of live.reasons) if (!last?.cards.some(x => x.card === k)) live.reasons.delete(k);
    }
    if (s === 0) {
      const before = T.roundFor(0);
      if (auto()) {
        await sleep(500);
        c = aiValue(T, 0, 'play').value.card;
        const el = document.querySelector(`#hand .card[data-c="${c}"]`);
        from = el ? rectOf(el) : seatRect(0);
      } else {
        const p = await humanPlay(R);
        c = p.c;
        from = p.r;
      }
      if (S.trainer && !auto()) setTimeout(() => trainerFeedback(before, c), 60);
    } else {
      await sleep(lead ? 750 : 600);
      const d = aiValue(T, s, 'play');
      c = d.value.card;
      live.reasons.set(c, { seat: s, reason: d.reason });
      logReason(s, cardName(c), d.reason);
      from = rectOf($('#backs' + s), ...(cardSize().map(x => x * 0.5) as [number, number]));
    }
    const prev = R.trick.slice();
    const ev = T.apply({ type: 'play', seat: s, card: c });
    const played = ev.find(e => e.type === 'play')!;
    const trick = ev.find(e => e.type === 'trick');
    if (s === 0) renderHand(R, false);
    else setBacks(s, R.hands[s]!.length);
    const winsNow = trickWinner([...prev.map(t => t.card), c], R.ctx) === prev.length;
    const slam = prev.length > 0 && winsNow && R.ctx.isTrump(c) && prev.reduce((a, t) => a + points(t.card), 0) >= 15;
    await playAnim(s, c, from, slam);

    // ---- Reactions ----
    if (played.revealed) {
      if (s === 0) say(0, 'I hob de Sau!');
      else quip(s, 'reveal', 1, 'happy');
      renderFilz(R);
      setInfo(R);
    } else if (played.searched && s !== 0 && s !== R.partner) quip(s, 'search', 0.5);
    else if (prev.length && points(c) >= 10 && s !== 0 && R.game!.type !== 'ramsch') {
      const wi = trickWinner(
        prev.map(t => t.card),
        R.ctx,
      );
      if (R.knownSide(s, prev[wi]!.seat) === 'same') quip(s, 'smear', 0.4);
    }
    if (trick) {
      markTurn(-1);
      await sleep(850);
      const w = trick.winner;
      await collectAnim(w);
      if (trick.pts >= 25) funken(seatRect(w));
      if (trick.pts >= 20 && w !== 0) {
        quip(w, 'trickBig', 0.5, 'happy');
        if (trick.pts >= 25) prost(w);
      }
      if (trick.pts >= 20 && R.game!.type !== 'ramsch') {
        const loser = SEATS.find(x => x !== 0 && x !== w && R.knownSide(x, w) === 'opp' && Math.random() < 0.3);
        if (loser) quip(loser, 'trickLost', 1, 'angry');
      }
      renderFilz(R);
      setInfo(R);
      await sleep(250);
    }
  }
  markTurn(-1);
  if (R.early === 'tout') {
    banner('Tout verlorn!', 'Do is oana durchgrutscht', 2000);
    SND.boo();
    await sleep(2000);
  }
  if (R.early === 'bettel') {
    banner('Bettel verlorn!', 'Der hod an Stich gmacht', 2000);
    SND.boo();
    await sleep(2000);
  }
  return abrechnung(T, before, tour);
}

function trainerFeedback(before: Round, c: Card): void {
  const a = assessPlay(before, 0, c);
  if (!a) return;
  STATS.trainer[a.grade]++;
  saveStats();
  showWirt(a.grade, a.text);
  if (a.grade === 'fehler' && Math.random() < 0.5) {
    const s = randomSeat();
    setTimeout(() => quip(s, 'humanMistake', 1, 'smug'), 700);
  }
}

async function abrechnung(T: Table, before: string, tour: Tournament | null): Promise<void> {
  const R = T.round!;
  const r = T.last!;
  const g = R.game!;
  const total = totalDeltas(r);
  if (tour) {
    // Tournament games count points, not money; the money balance and its statistics stay untouched.
    afterGame(tour, total, T.dealer);
  } else {
    syncKonto(T, before, total);
    KONTO.runde++;
    KONTO.hist.push({
      n: KONTO.runde,
      g: gname(g) + (g.type === 'ramsch' ? '' : ' (' + nameOf(R.player!) + ')'),
      d: total,
    });
    if (KONTO.hist.length > 60) KONTO.hist.shift();
    saveKonto();
    recordGame(STATS, R, r, KONTO.bal[0]!);
    saveStats();
  }
  renderTafel();
  const money = tour ? pts : eur;
  const moneyPlain = tour ? ptsPlain : eurPlain;
  const standing = tour ? tablePoints(tour) : KONTO.bal;

  const me = total[0]!;
  if (me > 0) {
    SND.klirr();
    vibrate([15, 40, 15]);
    if (r.schwarz || me >= 3 * T.tarif.solo) schaum();
  } else if (me < 0) SND.boo();
  // Moods: winners grin, losers fume
  for (const s of [1, 2, 3] as const) {
    const mood: Mood =
      r.deltas[s]! > 0
        ? 'happy'
        : r.deltas[s]! < 0
          ? r.schneider && g.type !== 'ramsch'
            ? 'shocked'
            : 'angry'
          : 'neutral';
    setMood(s, mood, 5000);
  }

  // What does the table say?
  const ai = [1, 2, 3] as Seat[];
  const winner = ai.slice().sort((a, b) => r.deltas[b]! - r.deltas[a]!)[0]!;
  const loser = ai.slice().sort((a, b) => r.deltas[a]! - r.deltas[b]!)[0]!;
  const line = (s: Seat, ev: Parameters<typeof quipFor>[1]): [Seat, string] => [s, quipFor(charAt(s), ev, S.derb)];
  let spr: [Seat, string] | null = null;
  if (g.type === 'ramsch') {
    const l = r.losers!.find(x => x !== 0);
    if (r.jungfrau && Math.random() < 0.5) spr = line(winner, 'jungfrau');
    else if (l) spr = line(l, 'ramschLose');
  } else if (r.schwarz && !g.sie) spr = r.deltas[winner]! > 0 ? line(winner, 'schwarz') : null;
  else if (r.schneider) {
    const w = ai.find(s => r.deltas[s]! > 0);
    const l = ai.find(s => r.deltas[s]! < 0);
    spr = w && Math.random() < 0.6 ? line(w, 'schneiderWin') : l ? line(l, 'schneiderLose') : null;
  } else if (r.lauf && r.deltas[winner]! > 0 && Math.random() < 0.4) spr = line(winner, 'laufende');
  if (!spr) {
    if (me > 0 && r.deltas[loser]! < 0) spr = line(loser, Math.random() < 0.6 ? 'humanWins' : 'loseRound');
    else if (me < 0 && r.deltas[winner]! > 0) spr = line(winner, Math.random() < 0.5 ? 'humanLoses' : 'winRound');
    else if (r.deltas[winner]! > 0) spr = line(winner, 'winRound');
  }

  const lines: string[] = [];
  if (g.type === 'ramsch') {
    if (r.durchmarsch != null) lines.push(`<b>Durchmarsch!</b> ${esc(nameOf(r.durchmarsch))} hod alle Stich gmacht.`);
    else {
      const ls = r.losers!;
      lines.push(
        `Ramsch: ${ls.map(s => esc(nameOf(s))).join(' und ')} ${ls.length > 1 ? 'zahln' : ls[0] === 0 ? 'zahlst' : 'zahlt'} mit ${r.taken[ls[0]!]} Augn.`,
      );
      if (r.jungfrau) lines.push(`${r.jungfrau}× Jungfrau – verdoppelt.`);
    }
  } else {
    lines.push(`<b>${esc(gname(g))}</b> – ${r.team!.map(s => esc(nameOf(s))).join(' und ')}`);
    if (g.type === 'bettel')
      lines.push(r.won ? 'Koan Stich gmacht – Bettel gwonna.' : 'An Stich gmacht – Bettel verlorn.');
    else if (g.sie) lines.push("Sie! Alle Ober und Unter – des gibt's fast nia.");
    else if (g.tout) lines.push(r.won ? 'Alle Stich – Tout gwonna!' : 'Tout verlorn.');
    else lines.push(`Augn: Spieler ${r.tPts} : ${r.oPts} Gegner – ${r.won ? 'gwonna' : 'verlorn'}.`);
    const x: string[] = [];
    if (r.schneider && !g.sie) x.push('Schneider');
    if (r.schwarz && !g.sie) x.push('Schwarz');
    if (r.lauf) x.push(r.lauf + ' Laufende');
    if (x.length) lines.push(x.join(' · '));
  }
  const m: string[] = [];
  if (r.nK) m.push(r.nK + '× klopft');
  if (r.kontra) m.push('Kontra');
  if (r.re) m.push('Re');
  if (r.bock) m.push(r.bock > 1 ? 'Doppelbock' : 'Bock');
  if (m.length) lines.push(m.join(' · ') + ` – Faktor ${r.mult}`);
  lines.push(
    `Wert: ${moneyPlain(r.value)}${tour ? ' Punkt' : ''}${g.type !== 'sau' && g.type !== 'ramsch' ? ' pro Gegner' : ''}`,
  );
  if (r.stock)
    lines.push(
      `<b>Stock!</b> ${r.stock.seats.map(s => esc(nameOf(s))).join(' und ')} ${r.stock.seats.length > 1 ? 'kriagn' : s0(r.stock.seats) ? 'kriagst' : 'kriagt'} ${eurPlain(r.stock.each)}${r.stock.seats.length > 1 ? ' pro Kopf' : ''} aus'm Stock.`,
    );
  const bock = T.rules.bock ? bockReason(r) : null;
  if (bock) lines.push(`<b>Bockrunde!</b> ${BOCK_WHY[bock]} – de nächstn ${BOCK_GAMES} Spiele zählen doppelt.`);
  const title = me > 0 ? 'Gwonna!' : me < 0 ? 'Verlorn!' : 'Ausgleich';
  if (r.schwarz && !g.sie) stamp('SCHWARZ!');
  else if (r.schneider && g.type !== 'ramsch') stamp('SCHNEIDER!');
  const tbl = `<table><thead><tr><th></th><th class="r">Augn</th><th class="r">Stich</th><th class="r">${tour ? 'Punkte' : 'Gwinn'}</th><th class="r">${tour ? 'Gesamt' : 'Konto'}</th></tr></thead><tbody>${SEATS.map(
    i =>
      `<tr><td>${esc(nameOf(i))}</td><td class="r">${r.taken[i]}</td><td class="r">${r.stiche[i]}</td><td class="r ${cls(total[i]!)}">${money(total[i]!)}</td><td class="r">${moneyPlain(standing[i]!)}</td></tr>`,
  ).join('')}</tbody></table>`;
  const sprHtml = spr?.[1]
    ? `<p class="spruch"><span class="bild">${portrait(charAt(spr[0]).look, r.deltas[spr[0]]! >= 0 ? 'happy' : 'angry')}</span><span>${esc(nameOf(spr[0]))}: „${esc(spr[1])}“</span></p>`
    : '';
  if (spr?.[1]) say(spr[0], spr[1], 4000);
  await sleep(r.schneider || r.schwarz ? 1200 : 300);
  autoClose(2600);
  await dlg(`<h2>${title}</h2><div class="kreide">${lines.map(l => `<div>${l}</div>`).join('')}</div>${tbl}${sprHtml}
<div class="unten"><button class="bt" type="button" data-v="weiter">${tour ? 'Nächstes Spiel' : 'Nächste Runde'}</button></div>`);
  if (tour) {
    if (tour.roundOver) await roundEnd(tour, autoClose);
  } else await banter();
}

const s0 = (seats: Seat[]) => seats.length === 1 && seats[0] === 0;
const BOCK_WHY: Record<BockReason, string> = {
  re: 'Auf a Re gibt’s an Bock',
  sechzig: '60 zu 60 – des schreit nach Bock',
  sie: 'A Sie – do werd bockt',
};

/** Sometimes two regulars start bickering between games. */
async function banter(): Promise<void> {
  if (Math.random() > 0.35) return;
  const ids = S.table;
  const opts = BANTER.filter(b => ids.includes(b.a) && ids.includes(b.b) && (S.derb || !b.derb));
  if (!opts.length) return;
  const b = opts[Math.floor(Math.random() * opts.length)]!;
  const seatOf = (id: string) => (ids.indexOf(id) + 1) as Seat;
  say(seatOf(b.a), b.lines[0], 3200);
  setMood(seatOf(b.a), 'smug', 3000);
  await sleep(1900);
  say(seatOf(b.b), b.lines[1], 3400);
  setMood(seatOf(b.b), byId(b.b).id === 'kevin' ? 'happy' : 'angry', 3000);
  await sleep(1600);
}

/** "Tipp" button: the recommended card with its reason. */
export function tipp(): void {
  const T = live.T;
  if (!T || T.phase !== 'play' || T.turn !== 0) return;
  const d = heuristicPlay(T.roundFor(0), 0);
  const el = document.querySelector(`#hand .card[data-c="${d.value}"]`);
  if (el) {
    el.classList.remove('tipp');
    void (el as HTMLElement).offsetWidth;
    el.classList.add('tipp');
  }
  say(0, `Da Wirt moant: ${cardName(d.value)}. ${d.reason}`, 5200);
}
