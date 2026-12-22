import type { Card } from '../engine';
import type { Round } from '../engine/round';
import { $ } from './dom';
import { rectOf } from './anim';
import { renderHand, say, quip, randomSeat } from './table';
import { vibrate } from './sound';

export interface HumanMove {
  c: Card;
  r: ReturnType<typeof rectOf>;
}

let pending: ((m: HumanMove) => void) | null = null;
let current: Round | null = null;
let idleT = 0;

export const waitingForHuman = (): boolean => pending !== null;

/** Wait for the human to click (or drag) a legal card. With `nag`, the others get impatient after a while. */
export function humanPlay(R: Round, nag = true): Promise<HumanMove> {
  current = R;
  renderHand(R, true);
  $<HTMLButtonElement>('#kn-tipp').disabled = false;
  return new Promise(res => {
    pending = res;
    if (!nag) return;
    const push = () => {
      quip(randomSeat(), 'idle', 1, 'angry');
      idleT = window.setTimeout(push, 25000);
    };
    idleT = window.setTimeout(push, 20000);
  });
}

/** Nobody waits for a card any more (the guided game was left). */
export function cancelPlay(): void {
  pending = null;
  clearTimeout(idleT);
  $<HTMLButtonElement>('#kn-tipp').disabled = true;
}

/** Play the card programmatically (autoplay demo, tests). */
export function submit(c: Card): void {
  const el = document.querySelector<HTMLElement>(`#hand .card[data-c="${c}"]`);
  if (el) choose(el);
}

function choose(el: HTMLElement): void {
  if (!pending || !current) return;
  const c = el.dataset.c as Card;
  if (!current.legal(0).includes(c)) {
    say(0, current.illegalReason(0, c), 3400);
    vibrate([30, 40, 30]);
    return;
  }
  const r = rectOf(el);
  const res = pending;
  pending = null;
  clearTimeout(idleT);
  $<HTMLButtonElement>('#kn-tipp').disabled = true;
  vibrate(12);
  res({ c, r });
}

/** Click, keyboard and drag-and-drop on the hand. */
export function initHandInput(): void {
  const hand = $('#hand');
  const stich = $('#stich');
  let drag: { el: HTMLElement; x: number; y: number; moved: boolean; id: number } | null = null;

  hand.addEventListener('pointerdown', e => {
    if (!pending) return;
    const any = (e.target as HTMLElement).closest<HTMLElement>('.card');
    if (any && !any.classList.contains('ok')) return choose(any);
    const el = any;
    if (!el) return;
    drag = { el, x: e.clientX, y: e.clientY, moved: false, id: e.pointerId };
    el.setPointerCapture(e.pointerId);
  });
  hand.addEventListener('pointermove', e => {
    if (!drag || e.pointerId !== drag.id) return;
    const dx = e.clientX - drag.x;
    const dy = e.clientY - drag.y;
    if (!drag.moved && Math.hypot(dx, dy) < 8) return;
    drag.moved = true;
    drag.el.classList.add('zieht');
    drag.el.style.transform = `translate(${dx}px,${dy}px) rotate(${dx / 20}deg) scale(1.06)`;
    stich.classList.toggle('ziel', dy < -60);
  });
  const end = (e: PointerEvent) => {
    if (!drag || e.pointerId !== drag.id) return;
    const d = drag;
    drag = null;
    stich.classList.remove('ziel');
    const dy = e.clientY - d.y;
    if (!d.moved) return choose(d.el);
    if (dy < -60 && e.type === 'pointerup') {
      choose(d.el);
      if (pending) resetCard(d.el);
    } else resetCard(d.el);
  };
  hand.addEventListener('pointerup', end);
  hand.addEventListener('pointercancel', end);
  hand.addEventListener('keydown', e => {
    const el = (e.target as HTMLElement).closest<HTMLElement>('.card.ok');
    if (el && (e.key === 'Enter' || e.key === ' ')) {
      e.preventDefault();
      choose(el);
    }
  });
}

function resetCard(el: HTMLElement): void {
  el.classList.remove('zieht');
  el.style.transform = '';
}
