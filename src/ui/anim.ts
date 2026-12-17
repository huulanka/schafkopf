import type { Card, Seat } from '../engine';
import type { Round } from '../engine/round';
import { cardSVG, BACK } from '../art/cards';
import { $, $$, esc, getSpeed } from './dom';
import { SND } from './sound';
import { clearPlayed, renderHand, renderHandCards, setBacks, showPlayed } from './table';
import { sortHand } from '../engine';
import { tavern } from './view3d';

export interface Box {
  left: number;
  top: number;
  width: number;
  height: number;
}

export function rectOf(el: Element, w?: number, h?: number): Box {
  const b = el.getBoundingClientRect();
  const W = w ?? (el as HTMLElement).offsetWidth;
  const H = h ?? (el as HTMLElement).offsetHeight;
  return { left: b.left + b.width / 2 - W / 2, top: b.top + b.height / 2 - H / 2, width: W, height: H };
}
export function cardSize(): [number, number] {
  const c = $('.slot0');
  return [c.offsetWidth, c.offsetHeight];
}

interface FlyOpts {
  r0?: number;
  r1?: number;
  s1?: number;
  dur?: number;
  delay?: number;
  fade?: boolean;
}
export function fly(html: string, from: Box, to: Box, o: FlyOpts = {}): Promise<void> {
  const el = document.createElement('div');
  el.className = 'card fly';
  el.innerHTML = html;
  el.style.width = to.width + 'px';
  el.style.height = to.height + 'px';
  el.style.transformOrigin = '0 0';
  document.body.appendChild(el);
  const sx = from.width / to.width;
  const sp = getSpeed();
  const anim = el.animate(
    [
      { transform: `translate(${from.left}px,${from.top}px) rotate(${o.r0 ?? 0}deg) scale(${sx})`, opacity: 1 },
      {
        transform: `translate(${to.left}px,${to.top}px) rotate(${o.r1 ?? 0}deg) scale(${o.s1 ?? 1})`,
        opacity: o.fade ? 0 : 1,
      },
    ],
    { duration: (o.dur ?? 380) * sp, delay: (o.delay ?? 0) * sp, easing: 'cubic-bezier(.2,.7,.3,1)', fill: 'both' },
  );
  return anim.finished.then(
    () => el.remove(),
    () => el.remove(),
  );
}

export function seatRect(s: Seat): Box {
  const [w, h] = cardSize();
  if (s === 0) return rectOf($('#hand'), w, h);
  return rectOf($('#s' + s + ' .bild'), w * 0.5, h * 0.5);
}

export async function dealAnim(R: Round, pass: 0 | 1): Promise<void> {
  const t = tavern();
  if (t) await t.deal(R.order, R.perHand / 2, pass);
  else await dealFlat(R);
  for (const s of [1, 2, 3] as const) setBacks(s, pass ? R.perHand : R.perHand / 2);
  if (pass) renderHand(R, false);
  else renderHandCards(sortHand(R.firstPacket[0]!));
}

async function dealFlat(R: Round): Promise<void> {
  const [w, h] = cardSize();
  const deck = rectOf($('#stich'), w, h);
  const jobs: Promise<void>[] = [];
  let d = 0;
  for (const s of R.order) {
    for (let j = 0; j < R.perHand / 2; j++) {
      jobs.push(fly(BACK, deck, seatRect(s), { dur: 320, delay: d, r1: Math.random() * 20 - 10 }));
      d += 28;
    }
    setTimeout(SND.karte, d * getSpeed());
    d += 40;
  }
  await Promise.all(jobs);
}

export async function playAnim(s: Seat, c: Card, from: Box, slam = false): Promise<void> {
  const t = tavern();
  if (t) {
    showPlayed(s, c);
    return t.play(s, c, slam);
  }
  const slot = $('.slot' + s);
  const [w, h] = cardSize();
  const to = rectOf(slot, w, h);
  if (slam) SND.knall();
  else SND.karte();
  await fly(cardSVG(c), from, to, { dur: slam ? 260 : 330, r0: s === 0 ? 0 : 20 });
  slot.innerHTML = `<div class="card">${cardSVG(c)}</div>`;
  if (slam) shake();
}

export async function collectAnim(w: Seat): Promise<void> {
  const t = tavern();
  if (t) {
    await t.collect(w);
    clearPlayed();
    return;
  }
  const [cw, ch] = cardSize();
  const target = seatRect(w);
  const jobs: Promise<void>[] = [];
  $$('.slot').forEach(slot => {
    const card = slot.firstElementChild;
    if (!card) return;
    const from = rectOf(slot, cw, ch);
    slot.innerHTML = '';
    jobs.push(fly(card.innerHTML, from, target, { dur: 420, s1: w === 0 ? 0.6 : 0.5, fade: true }));
  });
  SND.stich();
  await Promise.all(jobs);
}

let bannerT = 0;
export function banner(t: string, sub = '', ms = 1800): void {
  const b = $('#banner');
  b.innerHTML = esc(t) + (sub ? `<small>${esc(sub)}</small>` : '');
  b.classList.add('an');
  clearTimeout(bannerT);
  bannerT = window.setTimeout(() => b.classList.remove('an'), ms * getSpeed());
}

export function stamp(t: string): void {
  const el = document.createElement('div');
  el.className = 'stempel';
  el.textContent = t;
  $('#app').appendChild(el);
  setTimeout(() => el.remove(), 2000);
}

export function schaum(n = 40): void {
  for (let i = 0; i < n; i++) {
    const el = document.createElement('div');
    el.className = 'schaum';
    const x = Math.random() * innerWidth;
    const sz = 8 + Math.random() * 18;
    el.style.width = el.style.height = sz + 'px';
    document.body.appendChild(el);
    el.animate(
      [
        { transform: `translate(${x}px,${innerHeight + 20}px)`, opacity: 1 },
        {
          transform: `translate(${x + (Math.random() * 80 - 40)}px,${innerHeight * (0.1 + Math.random() * 0.5)}px)`,
          opacity: 0,
        },
      ],
      { duration: 1400 + Math.random() * 1200, delay: Math.random() * 500, easing: 'ease-out', fill: 'forwards' },
    ).finished.then(() => el.remove());
  }
}

/** Golden sparks bursting from a point – for big tricks. */
export function funken(at: Box, n = 22): void {
  const cx = at.left + at.width / 2;
  const cy = at.top + at.height / 2;
  for (let i = 0; i < n; i++) {
    const el = document.createElement('div');
    el.className = 'funke';
    document.body.appendChild(el);
    const a = Math.random() * Math.PI * 2;
    const r = 40 + Math.random() * 90;
    el.animate(
      [
        { transform: `translate(${cx}px,${cy}px) scale(1)`, opacity: 1 },
        { transform: `translate(${cx + Math.cos(a) * r}px,${cy + Math.sin(a) * r + 30}px) scale(0.2)`, opacity: 0 },
      ],
      { duration: 700 + Math.random() * 500, easing: 'cubic-bezier(.1,.8,.3,1)', fill: 'forwards' },
    ).finished.then(() => el.remove());
  }
}

export function shake(): void {
  const t = tavern();
  if (t) return t.shake();
  const a = $('#app');
  a.classList.remove('ruettel');
  void a.offsetWidth;
  a.classList.add('ruettel');
}

export function prost(s: Seat): void {
  const k = document.querySelector('#s' + s + ' .krug');
  if (!k) return;
  k.classList.remove('prost');
  void (k as HTMLElement).offsetWidth;
  k.classList.add('prost');
}
