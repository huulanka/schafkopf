import {
  type Card,
  type Game,
  type Seat,
  SEATS,
  Round,
  gameRank,
  cardName,
  points,
  trickWinner,
  mulberry32,
  type Rng,
} from '../engine';
import { type Strength, chooseGame, chooseKlopf, chooseKontra, chooseRe, playCard, heuristicPlay } from '../ai';
import { BANTER, byId, quipFor, type Mood } from '../characters';
import { assessBid, assessPlay } from '../training/trainer';
import { recordGame } from '../stats/stats';
import { portrait } from '../art/portraits';
import { $, esc, eur, eurPlain, cls, sleep } from './dom';
import { S, KONTO, STATS, PARAMS, saveKonto, saveStats } from './state';
import { SND, vibrate } from './sound';
import {
  seatTable,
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

/** Live game state shared with the header buttons. */
export const live = {
  R: null as Round | null,
  /** Why each card of the current and last trick was played. */
  reasons: new Map<string, ReasonEntry>(),
  autoplay: PARAMS.has('autoplay'),
  rng: (PARAMS.has('seed') ? mulberry32(Number(PARAMS.get('seed'))) : Math.random) as Rng,
};

const strengthOf = (s: Seat): Strength => (S.staerke === 'figur' ? charAt(s).strength : S.staerke);
const aggrOf = (s: Seat): number => charAt(s).aggr + (strengthOf(s) === 'anfaenger' ? 1.2 : 0);
const auto = () => live.autoplay;

/** Close a result dialog automatically in demo mode. */
function autoClose(ms: number): void {
  if (auto()) setTimeout(() => document.querySelector<HTMLElement>('#dlg-box .unten .bt:last-child')?.click(), ms);
}

/** One complete game, from the deal to the settlement. */
export async function runde(): Promise<void> {
  seatTable();
  renderSeats();
  const R = new Round(KONTO.dealer, live.rng);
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
  for (const s of R.order) {
    if (s === 0) {
      R.klopf[0] = auto()
        ? chooseKlopf(R.first4[0]!, 0, live.rng).value
        : await askYesNo('Deine erstn vier Kartn. Klopfst?', 'Klopfa!', 'Ned klopfa');
      if (R.klopf[0]) {
        SND.klopf();
        say(0, '*klopf klopf*');
        vibrate([20, 60, 20]);
      }
    } else {
      markTurn(s);
      await sleep(300);
      const d = chooseKlopf(R.first4[s]!, aggrOf(s), live.rng);
      R.klopf[s] = d.value;
      if (d.value) {
        SND.klopf();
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
  let best: Game | null = null;
  let bp: Seat | null = null;
  for (const s of R.order) {
    markTurn(s);
    const minRank: number = best ? gameRank(best) : 0;
    if (s === 0) {
      const g: Game | null = auto() ? chooseGame(R.hands[0]!, minRank, S, 0).value : await humanBid(R, minRank, bp);
      if (S.trainer && !auto()) {
        const a = assessBid(R.hands[0]!, minRank, S, g, S.derb);
        STATS.bids[a.grade]++;
        showWirt(a.grade, a.text);
      }
      if (g) {
        best = g;
        bp = 0;
        say(0, 'I dad spuin!');
      } else say(0, 'Weiter.');
      await sleep(500);
    } else {
      await sleep(650);
      const d = chooseGame(R.hands[s]!, minRank, S, aggrOf(s));
      logReason(s, d.value ? `sagt ${gname(d.value)} an` : 'sagt weiter', d.reason);
      if (d.value) {
        best = d.value;
        bp = s;
        quip(s, d.value.type === 'sau' ? 'play' : 'playSolo', 1, 'smug');
      } else quip(s, 'pass', 0.85);
      await sleep(1000);
    }
  }
  markTurn(-1);
  if (!best) {
    if (!S.ramsch) {
      banner('Zamgschmissn!', 'Koaner spuit – es werd neu gebn', 2200);
      quip(randomSeat(), 'zam', 1, 'angry');
      await sleep(2400);
      KONTO.dealer = ((KONTO.dealer + 1) % 4) as Seat;
      saveKonto();
      return;
    }
    best = { type: 'ramsch' };
  }
  R.setGame(best, bp);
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
    return abrechnung(R);
  }

  // ---- Kontra / Re ----
  if (best.type !== 'ramsch') {
    for (const s of R.order) {
      if (R.onPlayerSide(s)) continue;
      let k: boolean;
      if (s === 0)
        k = auto()
          ? chooseKontra(R, 0, 0).value
          : await askYesNo(`${nameOf(bp!)} spuit ${gname(best)}. Gibst Kontra?`, 'Kontra!', 'Passt scho');
      else {
        const d = chooseKontra(R, s, aggrOf(s));
        k = d.value;
        if (k) logReason(s, 'gibt Kontra', d.reason);
      }
      if (k) {
        R.kontra = true;
        if (s === 0) say(0, 'Kontra!');
        else quip(s, 'kontra', 1, 'angry');
        if (bp) setMood(bp, 'shocked');
        stamp('KONTRA!');
        SND.klopf();
        await sleep(1600);
        break;
      }
    }
    if (R.kontra) {
      for (const s of [R.player, R.partner].filter((x): x is Seat => x != null)) {
        let re: boolean;
        if (s === 0)
          re = auto() ? chooseRe(R, 0, 0).value : await askYesNo('Kontra gega di! Sagst Re?', 'Re!', 'Lieber ned');
        else {
          const d = chooseRe(R, s, aggrOf(s));
          re = d.value;
          if (re) logReason(s, 'sagt Re', d.reason);
        }
        if (re) {
          R.re = true;
          if (s === 0) say(0, 'Re!');
          else quip(s, 're', 1, 'smug');
          stamp('RE!');
          SND.klopf();
          await sleep(1600);
          break;
        }
      }
    }
    renderFilz(R);
  }

  // ---- Spielen ----
  while (!R.done) {
    const s = R.turn();
    markTurn(s);
    let c: Card;
    let from;
    const lead = R.trick.length === 0;
    if (lead) {
      // keep the reasons of the last trick for the "Letzter Stich" dialog
      const last = R.lastTrick;
      for (const [k] of live.reasons) if (!last?.cards.some(x => x.card === k)) live.reasons.delete(k);
    }
    const before = R.clone();
    if (s === 0) {
      if (auto()) {
        await sleep(500);
        c = heuristicPlay(R, 0).value;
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
      const d = playCard(R, s, strengthOf(s), live.rng);
      c = d.value;
      live.reasons.set(c, { seat: s, reason: d.reason });
      logReason(s, cardName(c), d.reason);
      from = rectOf($('#backs' + s), ...(cardSize().map(x => x * 0.5) as [number, number]));
    }
    const prev = R.trick.slice();
    const wasRevealed = R.revealed;
    const wasSearched = R.searched;
    const res = R.play(s, c);
    if (s === 0) renderHand(R, false);
    else setBacks(s, R.hands[s]!.length);
    const winsNow = trickWinner([...prev.map(t => t.card), c], R.ctx) === prev.length;
    const slam = prev.length > 0 && winsNow && R.ctx.isTrump(c) && prev.reduce((a, t) => a + points(t.card), 0) >= 15;
    await playAnim(s, c, from, slam);

    // ---- Reactions ----
    if (!wasRevealed && R.revealed) {
      if (s === 0) say(0, 'I hob de Sau!');
      else quip(s, 'reveal', 1, 'happy');
      renderFilz(R);
      setInfo(R);
    } else if (!wasSearched && R.searched && s !== 0 && s !== R.partner) quip(s, 'search', 0.5);
    else if (prev.length && points(c) >= 10 && s !== 0 && R.game!.type !== 'ramsch') {
      const wi = trickWinner(
        prev.map(t => t.card),
        R.ctx,
      );
      if (R.knownSide(s, prev[wi]!.seat) === 'same') quip(s, 'smear', 0.4);
    }
    if (res.done) {
      markTurn(-1);
      await sleep(850);
      const w = res.winner!;
      await collectAnim(w);
      if (res.pts! >= 25) funken(seatRect(w));
      if (res.pts! >= 20 && w !== 0) {
        quip(w, 'trickBig', 0.5, 'happy');
        if (res.pts! >= 25) prost(w);
      }
      if (res.pts! >= 20 && R.game!.type !== 'ramsch') {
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
  return abrechnung(R);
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

async function abrechnung(R: Round): Promise<void> {
  const r = R.settle({ sau: S.sau, solo: S.solo });
  const g = R.game!;
  r.deltas.forEach((d, i) => (KONTO.bal[i]! += d));
  KONTO.runde++;
  KONTO.hist.push({
    n: KONTO.runde,
    g: gname(g) + (g.type === 'ramsch' ? '' : ' (' + nameOf(R.player!) + ')'),
    d: r.deltas.slice(),
  });
  if (KONTO.hist.length > 60) KONTO.hist.shift();
  KONTO.dealer = ((KONTO.dealer + 1) % 4) as Seat;
  saveKonto();
  recordGame(STATS, R, r, KONTO.bal[0]!);
  saveStats();
  renderTafel();

  const me = r.deltas[0]!;
  if (me > 0) {
    SND.klirr();
    vibrate([15, 40, 15]);
    if (r.schwarz || me >= 3 * S.solo) schaum();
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
  if (m.length) lines.push(m.join(' · ') + ` – Faktor ${r.mult}`);
  lines.push(`Wert: ${eurPlain(r.value)}${g.type !== 'sau' && g.type !== 'ramsch' ? ' pro Gegner' : ''}`);
  const title = me > 0 ? 'Gwonna!' : me < 0 ? 'Verlorn!' : 'Ausgleich';
  if (r.schwarz && !g.sie) stamp('SCHWARZ!');
  else if (r.schneider && g.type !== 'ramsch') stamp('SCHNEIDER!');
  const tbl = `<table><thead><tr><th></th><th class="r">Augn</th><th class="r">Stich</th><th class="r">Gwinn</th><th class="r">Konto</th></tr></thead><tbody>${SEATS.map(
    i =>
      `<tr><td>${esc(nameOf(i))}</td><td class="r">${r.taken[i]}</td><td class="r">${r.stiche[i]}</td><td class="r ${cls(r.deltas[i]!)}">${eur(r.deltas[i]!)}</td><td class="r">${eurPlain(KONTO.bal[i]!)}</td></tr>`,
  ).join('')}</tbody></table>`;
  const sprHtml = spr?.[1]
    ? `<p class="spruch"><span class="bild">${portrait(charAt(spr[0]).look, r.deltas[spr[0]]! >= 0 ? 'happy' : 'angry')}</span><span>${esc(nameOf(spr[0]))}: „${esc(spr[1])}“</span></p>`
    : '';
  if (spr?.[1]) say(spr[0], spr[1], 4000);
  await sleep(r.schneider || r.schwarz ? 1200 : 300);
  autoClose(2600);
  await dlg(`<h2>${title}</h2><div class="kreide">${lines.map(l => `<div>${l}</div>`).join('')}</div>${tbl}${sprHtml}
<div class="unten"><button class="bt" type="button" data-v="weiter">Nächste Runde</button></div>`);
  await banter();
}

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
  const R = live.R;
  if (!R || R.turn() !== 0 || R.done) return;
  const d = heuristicPlay(R, 0);
  const el = document.querySelector(`#hand .card[data-c="${d.value}"]`);
  if (el) {
    el.classList.remove('tipp');
    void (el as HTMLElement).offsetWidth;
    el.classList.add('tipp');
  }
  say(0, `Da Wirt moant: ${cardName(d.value)}. ${d.reason}`, 5200);
}
