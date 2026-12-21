import { type Card, type Seat, SEATS, sortHand, makeCtx, cardName } from '../engine';
import { type Replay, assessDecision, describeStep } from '../training/replay';
import type { Grade } from '../training/trainer';
import { cardSVG } from '../art/cards';
import { $, esc } from './dom';
import { S } from './state';
import { dlg } from './dialogs';
import { gname, nameOf } from './table';
import { NOTE } from './wirt';

interface Verdict {
  grade: Grade;
  text: string;
  /** The better card, if there was one. */
  better: Card | null;
}

/**
 * The last deal again, card by card and with open hands. The player's own decisions are judged one after another in
 * the background, from what they knew at that moment, and marked in the list.
 */
export async function replayDialog(r: Replay): Promise<void> {
  const last = r.steps.length - 1;
  const ctx = makeCtx(r.game);
  const verdicts = new Map<number, Verdict | null>();
  let at = 0;
  let open = true;

  const card = (c: Card, extra = '') =>
    `<div class="card${extra}" role="img" aria-label="${esc(cardName(c))}">${cardSVG(c)}</div>`;

  const show = (step: number) => {
    at = Math.max(0, Math.min(last, step));
    const s = r.steps[at]!;
    const v = verdicts.get(at);
    const own = r.decisions.some(d => d.step === at);
    for (const seat of SEATS) {
      const mine = v?.better && seat === 0 ? v.better : null;
      $(`#rp-h${seat}`).innerHTML = sortHand(s.hands[seat]!, ctx)
        .map(c => card(c, c === mine ? ' besser' : ''))
        .join('');
      $(`#rp-a${seat}`).textContent = `${s.taken[seat]} Augn`;
    }
    $('#rp-stich').innerHTML = SEATS.map(seat => {
      const p = s.trick.find(x => x.seat === seat);
      return `<div class="rp-k${seat}">${p ? card(p.card, s.winner === seat ? ' sticht' : '') : ''}</div>`;
    }).join('');
    $('#rp-text').textContent = `${s.trickNo ? `Stich ${s.trickNo}: ` : ''}${describeStep(s, nameOf, S.derb)}`;
    const w = $('#rp-wirt');
    w.className = 'rp-wirt ' + (v?.grade ?? '');
    w.textContent = v ? `Da Wirt: ${v.text}` : own && !verdicts.has(at) ? 'Da Wirt überlegt no …' : '';
    ($('#rp-pos') as HTMLInputElement).value = String(at);
    ($('#rp-zruck') as HTMLButtonElement).disabled = at === 0;
    ($('#rp-vor') as HTMLButtonElement).disabled = at === last;
    for (const b of document.querySelectorAll<HTMLElement>('#rp-liste [data-r]')) {
      if (Number(b.dataset.r) === at) b.setAttribute('aria-current', 'step');
      else b.removeAttribute('aria-current');
    }
  };

  const label = (d: Replay['decisions'][number]) =>
    d.action.type === 'play'
      ? `Stich ${r.steps[d.step]!.trickNo}: ${cardName(d.action.card)}`
      : d.action.game
        ? 'Dei Ansage'
        : 'Du: weiter';
  const chip = (d: Replay['decisions'][number]) => {
    const v = verdicts.get(d.step);
    return `<button type="button" class="rp-zug ${v?.grade ?? ''}" data-r="${d.step}"><span aria-hidden="true">${v ? NOTE[v.grade][0] : '…'}</span> ${esc(label(d))}${v ? `<span class="nur-vorlesen">, ${NOTE[v.grade][1]}</span>` : ''}</button>`;
  };

  // One decision per tick, so the dialog stays responsive while the search runs.
  const judge = (i: number) => {
    const d = r.decisions[i];
    if (!open || !d) return;
    const a = assessDecision(d, S.derb);
    const better = a && 'best' in a && a.grade !== 'gut' ? a.best.card : null;
    verdicts.set(d.step, a && { grade: a.grade, text: a.text, better });
    const old = document.querySelector<HTMLElement>(`#rp-liste [data-r="${d.step}"]`);
    if (old) {
      const focused = old === document.activeElement;
      old.outerHTML = chip(d);
      if (focused) $(`#rp-liste [data-r="${d.step}"]`).focus();
    }
    if (d.step === at) show(at);
    else if (i === r.decisions.length - 1) show(at);
    setTimeout(() => judge(i + 1), 20);
  };

  const keys = (e: KeyboardEvent) => {
    // The slider moves with the arrow keys by itself.
    if ((e.target as HTMLElement).id === 'rp-pos') return;
    const to = { ArrowLeft: at - 1, ArrowRight: at + 1, Home: 0, End: last }[e.key];
    if (to === undefined) return;
    e.preventDefault();
    show(to);
  };
  document.addEventListener('keydown', keys);

  const seat = (s: Seat) =>
    `<section class="rp-sitz rp-s${s}" aria-label="${esc(nameOf(s))}"><h3>${esc(nameOf(s))} <small id="rp-a${s}"></small></h3><div class="rp-hand" id="rp-h${s}"></div></section>`;
  const done = dlg(
    `<h2>Nomoi oschaun</h2>
<p class="kreide">${esc(gname(r.game))}${r.team.length ? ` – ${r.team.map(t => esc(nameOf(t))).join(' und ')}` : ''}</p>
<div class="rp-tisch">${SEATS.map(seat).join('')}<div class="rp-stich" id="rp-stich"></div></div>
<p class="kreide rp-text" id="rp-text" aria-live="polite"></p>
<p class="rp-wirt" id="rp-wirt" aria-live="polite"></p>
<div class="rp-leiste"><button class="bt klein" type="button" id="rp-zruck" data-r="zruck" aria-label="Zug zurück">◀</button><input type="range" id="rp-pos" min="0" max="${last}" value="0" aria-label="Zug"><button class="bt klein" type="button" id="rp-vor" data-r="vor" aria-label="Nächster Zug">▶</button></div>
${r.decisions.length ? `<h3>Deine Entscheidungen</h3><div class="rp-liste" id="rp-liste">${r.decisions.map(chip).join('')}</div>` : '<div id="rp-liste"></div>'}
<div class="unten"><button class="bt" type="button" data-v="ok">Passt</button></div>`,
    {
      wide: true,
      onClick: t => {
        const to = t.closest<HTMLElement>('[data-r]')?.dataset.r;
        if (to === undefined) return false;
        show(to === 'vor' ? at + 1 : to === 'zruck' ? at - 1 : Number(to));
        return true;
      },
    },
  );
  $('#rp-pos').oninput = e => show(Number((e.target as HTMLInputElement).value));
  show(0);
  setTimeout(() => judge(0), 50);
  await done;
  open = false;
  document.removeEventListener('keydown', keys);
}
