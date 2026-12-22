import {
  type Card,
  type Seat,
  type SeatView,
  type Phase,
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
  type Settlement,
  type TableEvent,
  type BockReason,
  Table,
  totalDeltas,
  bockReason,
  BOCK_GAMES,
  gameRank,
  roundFromView,
  driveDeal,
} from '../engine';
import { type Strength, type Decision, decide, heuristicPlay } from '../ai';
import { BANTER, byId, quipFor, type Mood } from '../characters';
import { assessBid, assessPlay } from '../training/trainer';
import { type Replay, replayOf } from '../training/replay';
import { recordGame } from '../stats/stats';
import { portrait } from '../art/portraits';
import { $, esc, eur, eurPlain, cls, sleep, getSpeed } from './dom';
import { S, KONTO, STATS, PARAMS, saveKonto, saveStats, loadDeal, saveDeal } from './state';
import { cardSVG } from '../art/cards';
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
  shake,
  type Box,
} from './anim';
import { askYesNo, humanBid } from './panel';
import { humanPlay } from './input';
import { dlg, type ReasonEntry } from './dialogs';
import { replayDialog } from './replay';
import { showWirt, hideWirt } from './wirt';
import { activeTour, afterGame, pts, ptsPlain, roundEnd, tablePoints, tourChars, tourTable } from './turnier';
import { tavern } from './view3d';
import type { Moment } from '../three/api';
import type { Tournament } from '../tournament';
import type { Host, SeatAction } from '../net';
import type { Character } from '../characters';

/** Live game state shared with the header buttons. */
const SEED = PARAMS.has('seed') ? Number(PARAMS.get('seed')) : null;

export const live = {
  /** The session table; recreated when the stored balance no longer matches it (e.g. after a reset). */
  T: null as Table | null,
  /** What seat 0 may see of the table, refreshed after every action. */
  V: null as SeatView | null,
  /**
   * The current deal as seat 0 knows it (other hands hidden), rebuilt from `V`; also after it ended,
   * for the "Letzter Stich" dialog.
   */
  R: null as Round | null,
  /** Why each card of the current and last trick was played. */
  reasons: new Map<string, ReasonEntry>(),
  /** The table's log up to the end of the last deal, for looking back at it; null if there is nothing to see. */
  replay: null as Replay | null,
  autoplay: PARAMS.has('autoplay'),
  /** The guided first game was asked for; it starts before the next deal. */
  guided: false,
  rng: (SEED != null ? mulberry32(SEED) : Math.random) as Rng,
};

const strengthOf = (s: Seat): Strength => (S.staerke === 'figur' ? charAt(s).strength : S.staerke);
const aggrOf = (s: Seat): number => charAt(s).aggr + (strengthOf(s) === 'anfaenger' ? 1.2 : 0);
const auto = () => live.autoplay;

/** Close a result dialog automatically in demo mode. */
function autoClose(ms: number): number {
  if (!auto()) return 0;
  return window.setTimeout(() => document.querySelector<HTMLElement>('#dlg-box .unten .bt:last-child')?.click(), ms);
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

/** The house rules and tariff from the settings. */
export function settingsRules(): { rules: RuleOptions; tarif: Tarif } {
  const rules: RuleOptions = {
    ramsch: S.ramsch,
    geier: S.geier,
    farbwenz: S.farbwenz,
    bettel: S.bettel,
    kurz: !!S.kurz,
    bock: !!S.bock,
    stock: !!S.stock,
  };
  return { rules, tarif: { sau: S.sau, solo: S.solo } };
}

function tableFor(): Table {
  const { rules, tarif } = settingsRules();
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
  } else if (T.phase === 'idle' && JSON.stringify([T.rules, T.tarif]) !== JSON.stringify([rules, tarif])) {
    T.apply({ type: 'rules', rules, tarif });
  }
  return T;
}

/**
 * An online table this browser hosts (set by `ui/online.ts`): the host's table and the people at it. Guests'
 * seats are decided over the network, every event goes out to them, and the stored balance stays untouched.
 */
export const online = {
  host: null as Host | null,
  table: null as Table | null,
  /** Who sits at seats 1–3, for names, portraits and the 3D figures. */
  chars: [] as Character[],
  /** Stores the hosted table after every action, so a reloaded page can open it again. */
  keep: null as (() => void) | null,
};

/** Whether this session may be stored and resumed (not in demo mode, with a fixed seed or in a tournament). */
const keepDeal = () => !auto() && SEED == null && !activeTour() && !online.host;

/**
 * After a reload: take up the deal that was running, if it still fits the stored balance. Call before the
 * first `runde()`; it then carries on where the deal stopped.
 */
export function resumeDeal(): boolean {
  const save = keepDeal() ? loadDeal() : null;
  if (!save) return false;
  try {
    const T = Table.load(save);
    if (T.phase === 'idle' || tableState(T) !== kontoState()) throw new Error('stale');
    live.T = T;
    look(T);
    return true;
  } catch {
    saveDeal(null);
    return false;
  }
}

/** Puts a deal that is already running on the table (after a reload). */
function showRunning(T: Table): void {
  look(T);
  showView();
}

/** Draws seat 0's current view (`live.V` / `live.R`) onto the table at once, without animation. */
export function showView(): void {
  const R = live.R;
  if (!R) return;
  renderFilz(R);
  setInfo(R);
  renderTafel();
  renderHand(R, false);
  for (const s of [1, 2, 3] as const) setBacks(s, R.handSize(s));
  for (const p of R.trick) $('.slot' + p.seat).innerHTML = `<div class="card">${cardSVG(p.card)}</div>`;
}

/** The AI's action for `s`; seat 0 in demo mode plays like a Stammtisch player without extra boldness. */
export function aiFor(T: Table, s: Seat): Decision<Action> {
  const p = s === 0 ? { strength: 'stammtisch' as const, aggr: 0 } : { strength: strengthOf(s), aggr: aggrOf(s) };
  return decide(T, s, p, live.rng);
}

/** Seat 0 sees the table only through its own view; the UI renders from it, never from the full deal. */
function look(T: Table): void {
  live.V = T.viewFor(0);
  live.R = roundFromView(live.V);
}

/** The bid to beat: the last announced game, and who announced it. */
function bestBid(v: SeatView): { minRank: number; bidder: Seat | null } {
  const last = v.bids.filter(b => b.game).pop();
  return { minRank: last ? gameRank(last.game!) : 0, bidder: last?.seat ?? null };
}

/** Where the card of the next play flies from (the human's hand card, or the seat). */
let playedFrom: Box | null = null;

/** The human at seat 0 answers through the UI. */
export async function humanAct(phase: Exclude<Phase, 'idle'>): Promise<SeatAction> {
  const V = live.V!;
  const R = live.R!;
  switch (phase) {
    case 'klopf': {
      const yes = await askYesNo(
        `Deine erstn ${R.perHand === 6 ? 'drei' : 'vier'} Kartn. Klopfst?`,
        'Klopfa!',
        'Ned klopfa',
      );
      return { type: 'klopf', seat: 0, yes };
    }
    case 'bid': {
      const { minRank, bidder } = bestBid(V);
      const game = await humanBid(R, minRank, bidder, V.rules);
      if (S.trainer) {
        const a = assessBid(R.hands[0]!, minRank, V.rules, game, S.derb);
        STATS.bids[a.grade]++;
        showWirt(a.grade, a.text);
      }
      return { type: 'bid', seat: 0, game };
    }
    case 'kontra': {
      const yes = await askYesNo(
        `${nameOf(V.player!)} spuit ${gname(V.game!)}. Gibst Kontra?`,
        'Kontra!',
        'Passt scho',
      );
      return { type: 'kontra', seat: 0, yes };
    }
    case 're':
      return { type: 're', seat: 0, yes: await askYesNo('Kontra gega di! Sagst Re?', 'Re!', 'Lieber ned') };
    case 'play': {
      const p = await humanPlay(R);
      playedFrom = p.r;
      if (S.trainer) setTimeout(() => trainerFeedback(R, p.c), 60);
      return { type: 'play', seat: 0, card: p.c };
    }
  }
}

/** An AI seat (and seat 0 in demo mode): think a moment, decide, and note why. */
async function aiAct(T: Table, s: Seat, phase: Exclude<Phase, 'idle'>): Promise<Action> {
  const think = { klopf: 300, bid: 650, kontra: 0, re: 0, play: T.round!.trick.length ? 600 : 750 }[phase];
  await sleep(s === 0 && phase === 'play' ? 500 : think);
  const d = aiFor(T, s);
  const a = d.value;
  if (s === 0) {
    if (a.type === 'play') {
      const el = document.querySelector(`#hand .card[data-c="${a.card}"]`);
      playedFrom = el ? rectOf(el) : seatRect(0);
    }
    return a;
  }
  if (a.type === 'klopf' && a.yes) logReason(s, 'klopft', d.reason);
  if (a.type === 'bid') logReason(s, a.game ? `sagt ${gname(a.game)} an` : 'sagt weiter', d.reason);
  if (a.type === 'kontra' && a.yes) logReason(s, 'gibt Kontra', d.reason);
  if (a.type === 're' && a.yes) logReason(s, 'sagt Re', d.reason);
  if (a.type === 'play') {
    live.reasons.set(a.card, { seat: s, reason: d.reason });
    logReason(s, cardName(a.card), d.reason);
  }
  return a;
}

/** Before a seat acts: show whose turn it is; a new trick keeps only the reasons of the last one. */
function turnStarts(s: Seat, phase: Exclude<Phase, 'idle'>): void {
  if (phase === 'kontra' || phase === 're') return;
  if (phase !== 'klopf' || s !== 0) markTurn(s);
  // Now and then somebody who is not on turn takes a sip (3D only).
  if (Math.random() < 0.07) {
    const o = randomSeat();
    if (o !== s) tavern()?.gesture(o, 'drink');
  }
  const R = live.R!;
  if (phase === 'play' && R.trick.length === 0) {
    const last = R.lastTrick;
    for (const [k] of live.reasons) if (!last?.cards.some(x => x.card === k)) live.reasons.delete(k);
  }
}

/** Per deal: what the presentation remembers between events. */
/** Big moments stay rare: at most one table pound in this many deals. */
const POUND_EVERY = 3;
let dealsShown = 0;
let poundedAt = -POUND_EVERY;

/**
 * „Auf'n Tisch hau'n“: an Original pounds the table – in 3D the camera jolts and everything on the table
 * jumps. Only for real highlights, and never twice within a few deals.
 */
async function pound(seat: Seat): Promise<void> {
  if (seat === 0 || dealsShown - poundedAt < POUND_EVERY) return;
  poundedAt = dealsShown;
  const t = tavern();
  if (t) return t.pound(seat);
  SND.knall();
  shake();
  await sleep(600);
}

/**
 * A cinematic camera moment in 3D. At most one per deal, and a mere knock only every few deals; none for people
 * who asked for less motion or play at a fast tempo.
 */
let momentAt = -POUND_EVERY;
function moment(m: Moment, seat: Seat): void {
  const t = tavern();
  if (!t || getSpeed() < 0.6 || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  // The four cards of a Tout's last trick are one moment.
  if (m !== 'tout' && dealsShown - momentAt < (m === 'klopf' ? POUND_EVERY : 1)) return;
  momentAt = dealsShown;
  t.moment(m, seat);
}

export interface DealShow {
  /** Money everybody paid into the Stock when the cards were thrown in. */
  paid: number[] | null;
  zam: boolean;
}

/**
 * Shows the events of one action from seat 0's point of view: animations, sounds, banners, quips. It only
 * uses the seat's view (`live.V` / `live.R`), so an online guest can drive it with what the host sends.
 */
export async function present(events: TableEvent[], refresh: () => void, st: DealShow): Promise<void> {
  const O = live.R;
  refresh();
  const R = live.R!;
  for (const e of events) {
    switch (e.type) {
      case 'dealt':
        if (e.packet === 0) {
          dealsShown++;
          renderFilz(R);
          setInfo(R);
          renderTafel();
          await sleep(300);
          await dealAnim(R, 0);
          renderFilz(R);
        } else {
          markTurn(-1);
          await dealAnim(R, 1);
        }
        break;
      case 'klopf':
        if (e.yes) {
          SND.klopf();
          if (e.seat === 0) {
            say(0, '*klopf klopf*');
            vibrate([20, 60, 20]);
          } else {
            moment('klopf', e.seat);
            tavern()?.gesture(e.seat, 'slam');
            quip(e.seat, 'klopf', 1, 'smug');
            await sleep(900);
          }
        }
        setInfo(R);
        renderFilz(R);
        break;
      case 'bid':
        if (e.seat === 0) {
          say(0, e.game ? 'I dad spuin!' : 'Weiter.');
          await sleep(500);
        } else {
          if (e.game) quip(e.seat, e.game.type === 'sau' ? 'play' : 'playSolo', 1, 'smug');
          else quip(e.seat, 'pass', 0.85);
          await sleep(1000);
        }
        break;
      case 'stock':
        if (!R.game) st.paid = e.deltas;
        break;
      case 'zam': {
        st.zam = true;
        markTurn(-1);
        const V = live.V!;
        banner(
          'Zamgschmissn!',
          st.paid
            ? `Jeder zahlt ${eurPlain(-st.paid[0]!)} in Stock – jetzt san ${eurPlain(V.stock)} drin`
            : 'Koaner spuit – es werd neu gebn',
          2200,
        );
        quip(randomSeat(), 'zam', 1, 'angry');
        if (st.paid) SND.klirr();
        break;
      }
      case 'game': {
        markTurn(-1);
        const g = e.game;
        const bp = e.player;
        renderHand(R, false);
        renderFilz(R);
        setInfo(R);
        if (g.type === 'ramsch') {
          banner('Ramsch!', 'Wer de meistn Augn hod, zahlt', 2200);
          quip(randomSeat(), 'ramsch');
        } else {
          banner(bp === 0 ? 'Du spuist' : nameOf(bp!) + ' spuit', gname(g), 2400);
          if (g.tout && bp) quip(bp, 'tout', 1, 'smug');
          if (g.type === 'bettel' && bp) quip(bp, 'bettel');
        }
        SND.tusch();
        await sleep(2400);
        if (g.sie) {
          stamp('SIE!');
          schaum(60);
          SND.klirr();
          await sleep(1800);
        }
        break;
      }
      case 'kontra':
      case 're':
        if (e.yes) {
          const word = e.type === 'kontra' ? 'Kontra' : 'Re';
          if (e.seat === 0) say(0, word + '!');
          else quip(e.seat, e.type, 1, e.type === 'kontra' ? 'angry' : 'smug');
          tavern()?.gesture(e.seat, 'slam');
          const bp = R.player;
          if (e.type === 'kontra' && bp) {
            setMood(bp, 'shocked');
            tavern()?.gesture(bp, 'hit');
          }
          stamp(word.toUpperCase() + '!');
          SND.klopf();
          if (e.type === 're') await pound(e.seat);
          await sleep(1600);
        }
        renderFilz(R);
        break;
      case 'play': {
        const s = e.seat;
        const c = e.card;
        const prev = O!.trick;
        if (s === 0) renderHand(R, false);
        else setBacks(s, R.handSize(s));
        const winsNow = trickWinner([...prev.map(t => t.card), c], R.ctx) === prev.length;
        const slam =
          prev.length > 0 && winsNow && R.ctx.isTrump(c) && prev.reduce((a, t) => a + points(t.card), 0) >= 15;
        const from =
          s === 0
            ? (playedFrom ?? seatRect(0))
            : rectOf($('#backs' + s), ...(cardSize().map(x => x * 0.5) as [number, number]));
        playedFrom = null;
        if (R.game!.tout && O!.tricks.length === R.perHand - 1) moment('tout', s);
        else if (e.revealed) moment('rufsau', s);
        await playAnim(s, c, from, slam);
        // ---- Reactions ----
        if (e.revealed) {
          if (s === 0) say(0, 'I hob de Sau!');
          else quip(s, 'reveal', 1, 'happy');
          renderFilz(R);
          setInfo(R);
        } else if (e.searched && s !== 0 && s !== R.partner) quip(s, 'search', 0.5);
        else if (prev.length && points(c) >= 10 && s !== 0 && R.game!.type !== 'ramsch') {
          const wi = trickWinner(
            prev.map(t => t.card),
            R.ctx,
          );
          if (R.knownSide(s, prev[wi]!.seat) === 'same') quip(s, 'smear', 0.4);
        }
        break;
      }
      case 'trick': {
        markTurn(-1);
        await sleep(850);
        const w = e.winner;
        await collectAnim(w);
        if (e.pts >= 25) funken(seatRect(w));
        if (e.pts >= 35 && w !== 0) await pound(w);
        if (e.pts >= 20 && w !== 0) {
          quip(w, 'trickBig', 0.5, 'happy');
          if (e.pts >= 25) prost(w);
        }
        if (e.pts >= 20 && R.game!.type !== 'ramsch') {
          const loser = SEATS.find(x => x !== 0 && x !== w && R.knownSide(x, w) === 'opp' && Math.random() < 0.3);
          if (loser) quip(loser, 'trickLost', 1, 'angry');
        }
        renderFilz(R);
        setInfo(R);
        await sleep(250);
        break;
      }
      case 'end':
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
        break;
      case 'rules':
      case 'bock':
        break;
    }
  }
}

/** One complete game, from the deal to the settlement. */
/** Empties the table for a new deal. */
export function clearTable(): void {
  live.reasons.clear();
  clearLog();
  hideWirt();
  clearTrick();
  markTurn(-1);
  $('#hand').innerHTML = '';
  for (const s of [1, 2, 3] as const) setBacks(s, 0);
  playedFrom = null;
}

export async function runde(): Promise<void> {
  const host = online.host;
  const tour = host ? null : activeTour();
  const T = host ? online.table! : tour ? tourTable(tour) : tableFor();
  // Snapshot of the stored balance (the tournament and online tables do not touch it).
  const before = tour || host ? '' : kontoState();
  if (host) seatWith(online.chars);
  else if (tour) seatWith(tourChars(tour));
  else seatTable();
  renderSeats();
  clearTable();
  if (T.phase !== 'idle') showRunning(T);
  const st: DealShow = { paid: null, zam: false };
  await driveDeal(
    T,
    (s, phase) => {
      turnStarts(s, phase);
      if (s === 0 && !auto()) return humanAct(phase);
      return host?.isGuest(s) ? host.act(s) : aiAct(T, s, phase);
    },
    {
      show: ev => {
        if (keepDeal()) saveDeal(T.phase === 'idle' ? null : T.save());
        online.keep?.();
        host?.publish(ev);
        return present(ev, () => look(T), st);
      },
      refused: (s, _a, e) => host?.refuse(s, e.message),
    },
  );
  if (st.zam) {
    if (!tour && !host) syncKonto(T, before, st.paid ?? [0, 0, 0, 0]);
    renderTafel();
    await sleep(2400);
    return;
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
  const R = live.R!;
  const r = T.last!;
  const g = R.game!;
  const total = totalDeltas(r);
  live.replay = replayOf(T.save());
  if (tour) {
    // Tournament games count points, not money; the money balance and its statistics stay untouched.
    afterGame(tour, total, T.dealer);
  } else if (!online.host) {
    syncKonto(T, before, total);
    KONTO.runde++;
    KONTO.hist.push({
      n: KONTO.runde,
      g: gname(g) + (g.type === 'ramsch' ? '' : ' (' + nameOf(R.player!) + ')'),
      d: total,
    });
    if (KONTO.hist.length > 60) KONTO.hist.shift();
    saveKonto();
    recordGame(STATS, T.round!, r, KONTO.bal[0]!);
    saveStats();
  }
  await settlementDialog(r, {
    tarif: T.tarif,
    rules: T.rules,
    standing: tour ? tablePoints(tour) : online.host ? T.balances : KONTO.bal,
    tour,
    replay: live.replay,
  });
  if (tour) {
    if (tour.roundOver) await roundEnd(tour, autoClose);
  } else if (!online.host) await banter();
}

/**
 * Shows a finished deal: sounds, moods, a saying and the settlement with the standings. Everything comes
 * from seat 0's point of view, so an online guest shows its settlement with the same code.
 */
export async function settlementDialog(
  r: Settlement,
  o: { tarif: Tarif; rules: RuleOptions; standing: number[]; tour?: Tournament | null; replay?: Replay | null },
): Promise<void> {
  const R = live.R!;
  const g = R.game!;
  const tour = o.tour ?? null;
  const total = totalDeltas(r);
  renderTafel();
  const money = tour ? pts : eur;
  const moneyPlain = tour ? ptsPlain : eurPlain;
  const standing = o.standing;

  const me = total[0]!;
  if (me > 0) {
    SND.klirr();
    vibrate([15, 40, 15]);
    if (r.schwarz || me >= 3 * o.tarif.solo) schaum();
  } else if (me < 0) SND.boo();
  // A real highlight: the Original with the most at stake pounds the table – in triumph or in rage.
  const big =
    r.schwarz ||
    g.tout ||
    g.sie ||
    r.durchmarsch != null ||
    Math.max(...total.map(d => Math.abs(d))) >= 3 * o.tarif.solo;
  if (big) {
    const s = ([1, 2, 3] as Seat[]).sort((a, b) => Math.abs(total[b]!) - Math.abs(total[a]!))[0]!;
    setMood(s, total[s]! > 0 ? 'happy' : 'angry', 3000);
    await pound(s);
  }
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
    // In 3D the winners raise their glasses; a big loser drowns it.
    if (r.deltas[s]! > 0) tavern()?.gesture(s, 'cheer');
    else if (r.deltas[s]! < 0 && Math.random() < 0.5) tavern()?.gesture(s, 'drink');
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
  const bock = o.rules.bock ? bockReason(r) : null;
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
  const html = `<h2>${title}</h2><div class="kreide">${lines.map(l => `<div>${l}</div>`).join('')}</div>${tbl}${sprHtml}
<div class="unten">${o.replay ? '<button class="bt grau" type="button" data-v="replay">Nomoi oschaun</button>' : ''}<button class="bt" type="button" data-v="weiter">${tour ? 'Nächstes Spiel' : 'Nächste Runde'}</button></div>`;
  for (;;) {
    const timer = autoClose(2600);
    const v = await dlg(html);
    clearTimeout(timer);
    if (v !== 'replay' || !o.replay) return;
    await replayDialog(o.replay);
  }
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
  const V = live.V;
  if (!V || !live.R || V.phase !== 'play' || V.turn !== 0) return;
  const d = heuristicPlay(live.R, 0);
  const el = document.querySelector(`#hand .card[data-c="${d.value}"]`);
  if (el) {
    el.classList.remove('tipp');
    void (el as HTMLElement).offsetWidth;
    el.classList.add('tipp');
  }
  say(0, `Da Wirt moant: ${cardName(d.value)}. ${d.reason}`, 5200);
}
