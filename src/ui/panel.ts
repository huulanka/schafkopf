import {
  type Game,
  type RuleOptions,
  type Seat,
  SUIT_NAME,
  gameOptions,
  gameRank,
  hasSie,
  canTout,
  SAU_NICK,
} from '../engine';
import type { Round } from '../engine/round';
import { chooseGame } from '../ai';
import { $, esc } from './dom';
import { S } from './state';
import { gname, nameOf } from './table';

type OnAction = (action: string, root: HTMLElement) => void;

/** Show the action panel above the hand and resolve with the clicked `data-v` value. */
export function ask(html: string, onAction?: OnAction): Promise<string> {
  return new Promise(res => {
    const f = $('#feld');
    f.innerHTML = html;
    f.classList.add('an');
    f.onclick = e => {
      const t = e.target as HTMLElement;
      const a = t.closest<HTMLElement>('[data-a]');
      if (a && onAction) {
        onAction(a.dataset.a!, f);
        return;
      }
      const b = t.closest<HTMLButtonElement>('[data-v]');
      if (!b || b.disabled) return;
      f.classList.remove('an');
      f.onclick = null;
      f.onchange = null;
      res(b.dataset.v!);
    };
    if (onAction) {
      f.onchange = () => onAction('change', f);
      onAction('init', f);
    }
    f.querySelector<HTMLButtonElement>('button:not([disabled])')?.focus({ preventScroll: true });
  });
}

export async function askYesNo(question: string, yes: string, no: string, red = true): Promise<boolean> {
  const v = await ask(
    `<h4>${esc(question)}</h4><div class="reihe"><button class="bt ${red ? 'rot' : ''}" type="button" data-v="y">${esc(yes)}</button><button class="bt grau" type="button" data-v="n">${esc(no)}</button></div>`,
  );
  return v === 'y';
}

/** The human's announcement. Buttons for games that are not allowed or not high enough are disabled. */
export async function humanBid(
  R: Round,
  minRank: number,
  bestSeat: Seat | null,
  rules: RuleOptions = S,
): Promise<Game | null> {
  const hand = R.hands[0]!;
  const opts = gameOptions(hand, rules);
  const valid = (g: Game) =>
    opts.some(o => o.type === g.type && (o.suit ?? '') === (g.suit ?? '') && !o.tout && !o.sie);
  const btn = (g: Game, label: string) =>
    `<button class="bt klein" type="button" data-v="${g.type}:${g.suit ?? ''}" data-t="${g.type}" data-base="${gameRank(g)}"${valid(g) ? '' : ' data-inv="1"'}>${esc(label)}</button>`;
  const suits = ['E', 'G', 'H', 'S'] as const;
  const html = `<h4>${bestSeat != null ? esc(nameOf(bestSeat)) + ' will spuin. Gehst drüber?' : 'Wos mogst spuin?'}</h4>
<div class="reihe"><button class="bt grau" type="button" data-v="weiter">Weiter</button>${hasSie(hand) ? '<button class="bt rot" type="button" data-v="sie">Sie! (alle Ober und Unter)</button>' : ''}</div>
<div class="gr">Sauspiel – Ruf auf …</div><div class="reihe">${(['E', 'G', 'S'] as const).map(s => btn({ type: 'sau', suit: s }, SAU_NICK[s][S.derb ? 'derb' : 'mild'])).join('')}</div>
<div class="gr">Solo</div><div class="reihe">${suits.map(s => btn({ type: 'solo', suit: s }, SUIT_NAME[s] + '-Solo')).join('')}${btn({ type: 'wenz' }, 'Wenz')}${rules.geier ? btn({ type: 'geier' }, 'Geier') : ''}${rules.bettel ? btn({ type: 'bettel' }, 'Bettel') : ''}</div>
${rules.farbwenz ? `<div class="gr">Farbwenz</div><div class="reihe">${suits.map(s => btn({ type: 'farbwenz', suit: s }, SUIT_NAME[s] + '-Wenz')).join('')}</div>` : ''}
<label><input type="checkbox" id="tout"> Tout ansagen (alle Stiche, zählt doppelt)</label>
<div class="reihe"><button class="bt klein grau" type="button" data-a="tipp">Tipp vom Wirt</button></div><div class="tippt" id="tippt"></div>`;
  let tout = false;
  const refresh = (f: HTMLElement) => {
    tout = f.querySelector<HTMLInputElement>('#tout')!.checked;
    f.querySelectorAll<HTMLButtonElement>('[data-base]').forEach(b => {
      const solo = canTout(b.dataset.t as Game['type']);
      const r = Number(b.dataset.base) + (tout && solo ? 10 : 0);
      b.disabled = !!b.dataset.inv || r <= minRank || (tout && !solo);
      b.title = b.dataset.inv
        ? b.dataset.t === 'sau'
          ? 'Auf de Sau kannst ned ruafa (selber ghabt, koa Karte der Farb, oder Herz).'
          : 'Ned erlaubt.'
        : r <= minRank
          ? 'Des is ned höher ois des, wos scho ogsagt is.'
          : '';
    });
  };
  const v = await ask(html, (a, f) => {
    if (a === 'change' || a === 'init') return refresh(f);
    if (a === 'tipp') {
      const d = chooseGame(hand, minRank, rules, 0);
      f.querySelector('#tippt')!.textContent = `Da Wirt moant: ${d.value ? gname(d.value) : 'Weiter'}. ${d.reason}`;
    }
  });
  if (v === 'weiter') return null;
  if (v === 'sie') return { type: 'solo', suit: 'H', sie: true };
  const [type, suit] = v.split(':') as [Game['type'], string];
  const g: Game = { type };
  if (suit) g.suit = suit as Game['suit'];
  if (tout && canTout(type)) g.tout = true;
  return g;
}
