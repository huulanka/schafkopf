import { type Card, type Seat, sortHand, cardName, gameName } from '../engine';
import type { Round } from '../engine/round';
import { type Character, type Mood, type QuipEvent, byId, quipFor } from '../characters';
import { cardSVG, BACK } from '../art/cards';
import { portrait } from '../art/portraits';
import { KRUG } from '../art/props';
import { $, $$, esc, eurPlain, cls } from './dom';
import { tavern } from './view3d';
import { S, KONTO } from './state';

/** Who sits where (seats 1..3 are characters; seat 0 is the human). */
export const seats: { chars: Character[] } = { chars: [] };
export const charAt = (s: Seat): Character => seats.chars[s - 1]!;
export const nameOf = (s: Seat): string => (s === 0 ? 'Du' : charAt(s).name);
export const gname = (g: Round['game']): string => gameName(g, S.derb);

export function seatTable(): void {
  seats.chars = S.table.map(byId);
}

/** Seat other people than the chosen Stammtisch (for example at a tournament table). */
export function seatWith(chars: Character[]): void {
  seats.chars = chars.slice(0, 3);
}

/** Replaces the Kreidetafel content while set (the tournament shows its points there). */
export const tafelHook: { html: (() => string) | null } = { html: null };

export function renderSeats(): void {
  for (const i of [1, 2, 3] as const) {
    const c = charAt(i);
    $('#s' + i).innerHTML = `<div style="position:relative"><div class="bild">${portrait(c.look)}</div>${KRUG}</div>
<div class="name">${esc(c.name)}</div><div class="titel">${esc(c.title)}</div><div class="info" id="info${i}"></div><div class="backs" id="backs${i}"></div><div class="gespielt" id="gesp${i}"></div>`;
  }
  void tavern()?.setPeople([1, 2, 3].map(s => charAt(s as Seat).look));
}

const moodT: Record<number, number> = {};
export function setMood(s: Seat, mood: Mood, ms = 2600): void {
  if (s === 0) return;
  // The 3D figure shows the same face as the portrait.
  tavern()?.mood(s, mood, mood === 'neutral' ? undefined : ms / 1000);
  const el = document.querySelector('#s' + s + ' .bild');
  if (!el) return;
  el.innerHTML = portrait(charAt(s).look, mood);
  clearTimeout(moodT[s]);
  if (mood !== 'neutral') moodT[s] = window.setTimeout(() => setMood(s, 'neutral'), ms);
  const sitz = $('#s' + s);
  const fx = mood === 'angry' ? 'wackeln' : mood === 'happy' ? 'huepfen' : '';
  if (fx) {
    sitz.classList.remove('wackeln', 'huepfen');
    void sitz.offsetWidth;
    sitz.classList.add(fx);
  }
}

const bubT: Record<number, number> = {};
export function say(s: Seat, text: string, ms = 2900): void {
  if (!text) return;
  const b = $('#b' + s);
  b.textContent = text;
  b.classList.add('an');
  clearTimeout(bubT[s]);
  const sitz = s ? document.getElementById('s' + s) : null;
  sitz?.classList.add('redet');
  bubT[s] = window.setTimeout(() => {
    b.classList.remove('an');
    sitz?.classList.remove('redet');
  }, ms);
  const talk = Math.min(ms, 300 + text.length * 45);
  window.setTimeout(() => sitz?.classList.remove('redet'), talk);
  if (s) tavern()?.speaking(s, talk / 1000);
}

/** Let a character react to an event, with a chance and an optional mood. */
export function quip(s: Seat, ev: QuipEvent, chance = 1, mood?: Mood): string {
  if (s === 0 || Math.random() > chance) return '';
  const t = quipFor(charAt(s), ev, S.derb);
  say(s, t);
  if (mood) setMood(s, mood);
  return t;
}
export const randomSeat = (): Seat => (1 + Math.floor(Math.random() * 3)) as Seat;

export function setBacks(s: Seat, n: number): void {
  const el = document.getElementById('backs' + s);
  if (el) el.innerHTML = Array.from({ length: n }, () => `<div class="card">${BACK}</div>`).join('');
}
export function markTurn(s: Seat | -1): void {
  for (const i of [1, 2, 3]) $('#s' + i).classList.toggle('dran', i === s);
}

export function setInfo(R: Round | null): void {
  if (!R) return;
  for (const s of [1, 2, 3] as const) {
    const t: string[] = [];
    if (R.klopf[s]) t.push('klopft');
    if (R.game && R.game.type !== 'ramsch' && s === R.player) t.push('spuit');
    if (R.game && R.revealed && s === R.partner) t.push('Partner');
    if (R.tricks.length) t.push(R.won[s] + (R.won[s] === 1 ? ' Stich' : ' Stiche'));
    const el = document.getElementById('info' + s);
    if (el) el.textContent = t.join(' · ');
  }
}

export function renderTafel(): void {
  if (tafelHook.html) {
    $('#tafel').innerHTML = tafelHook.html();
    return;
  }
  const rows = ([0, 1, 2, 3] as Seat[])
    .map(
      i =>
        `<div class="z"><span>${esc(nameOf(i))}</span><span class="${cls(KONTO.bal[i]!)}">${eurPlain(KONTO.bal[i]!)}</span></div>`,
    )
    .join('');
  const extra: string[] = [];
  const bock = KONTO.bock ?? [];
  if (bock.length)
    extra.push(
      `${bock.length > 1 ? 'Doppelbock' : 'Bock'}: no ${Math.max(...bock)} Spiel${Math.max(...bock) > 1 ? 'e' : ''}`,
    );
  if (KONTO.stock) extra.push(`Stock: ${eurPlain(KONTO.stock)}`);
  $('#tafel').innerHTML =
    `<h3>Kreidetafel</h3>${rows}${extra.map(x => `<div class="z bock"><span>${x}</span></div>`).join('')}<div class="klein">Runde ${KONTO.runde} · Geber: ${esc(nameOf(KONTO.dealer))}</div>`;
}

export function renderFilz(R: Round | null): void {
  const f = $('#filz-in');
  if (!R || !R.game) {
    const k = R ? R.klopf.filter(Boolean).length : 0;
    f.innerHTML = `<b>${R ? 'Gebn werd' : 'Griaß di!'}</b>${R ? 'Vorhand: ' + esc(nameOf(R.forehand)) : 'Hock di hi.'}${k ? `<br><span class="m">${k}× klopft</span>` : ''}`;
    return;
  }
  const g = R.game;
  const m: string[] = [];
  const k = R.klopf.filter(Boolean).length;
  if (k) m.push(k + '× klopft');
  if (R.kontra) m.push('Kontra');
  if (R.re) m.push('Re');
  if (R.bock) m.push(R.bock > 1 ? 'Doppelbock' : 'Bock');
  let who = g.type === 'ramsch' ? 'Jeder gega jeden' : 'Spieler: ' + nameOf(R.player!);
  if (g.type === 'sau' && R.revealed) who += ' + ' + nameOf(R.partner!);
  f.innerHTML = `<b>${esc(gname(g))}</b>${esc(who)}<br>Deine Augn: ${R.taken[0]}${m.length ? '<br>' + m.map(x => `<span class="m">${x}</span>`).join('') : ''}`;
}

export function renderHand(R: Round, interactive: boolean): void {
  const h = $('#hand');
  const cards = sortHand(R.hands[0]!, R.ctx);
  const legal = interactive ? R.legal(0) : [];
  const n = cards.length;
  h.classList.toggle('hilfe', S.hilfe);
  h.innerHTML = cards
    .map((c, i) => {
      const ok = interactive && legal.includes(c);
      const off = i - (n - 1) / 2;
      const title = interactive && !ok ? R.illegalReason(0, c) : cardName(c);
      return `<div class="card ${interactive ? (ok ? 'ok' : 'no') : ''}" data-c="${c}" style="--rot:${off * 2.6}deg;--lift:${off * off * 1.1}px" ${ok ? 'tabindex="0" role="button"' : ''} aria-label="${esc(cardName(c))}" title="${esc(title)}">${cardSVG(c)}</div>`;
    })
    .join('');
}

export function renderHandCards(list: Card[]): void {
  const n = list.length;
  $('#hand').innerHTML = list
    .map(
      (c, i) =>
        `<div class="card" data-c="${c}" aria-label="${esc(cardName(c))}" style="--rot:${(i - (n - 1) / 2) * 2.6}deg">${cardSVG(c)}</div>`,
    )
    .join('');
}

/**
 * In the 3D view, the card a player just put on the table is also shown flat next to them, so it can be
 * read at a glance. `null` takes it away.
 */
export function showPlayed(s: Seat, c: Card | null): void {
  let el = document.getElementById('gesp' + s);
  if (!el && s === 0) {
    el = document.createElement('div');
    el.className = 'gespielt';
    el.id = 'gesp0';
    $('#app').appendChild(el);
  }
  if (!el) return;
  el.innerHTML = c ? `<div class="card" aria-label="${esc(cardName(c))}">${cardSVG(c)}</div>` : '';
}

export function clearPlayed(): void {
  for (const s of [0, 1, 2, 3] as const) showPlayed(s, null);
}

export function clearTrick(): void {
  tavern()?.clear();
  clearPlayed();
  $$('.slot').forEach(s => (s.innerHTML = ''));
}

/** "Warum?" panel: one line per AI decision. */
export function logReason(s: Seat, what: string, reason: string): void {
  const list = $('#protokoll-liste');
  const li = document.createElement('li');
  li.innerHTML = `<b>${esc(nameOf(s))}</b> <span class="k">${esc(what)}</span><br>${esc(reason)}`;
  list.prepend(li);
  while (list.children.length > 40) list.lastElementChild!.remove();
}
export function clearLog(): void {
  $('#protokoll-liste').innerHTML = '';
}
