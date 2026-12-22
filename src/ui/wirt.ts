import type { Grade } from '../training/trainer';
import { $, esc } from './dom';

export const NOTE: Record<Grade, [string, string]> = {
  gut: ['✓', 'Guad gspuit'],
  ok: ['~', 'Geht so'],
  fehler: ['✗', 'Des war nix'],
};

let t = 0;
/** The landlord's trainer card in the corner: grade + explanation. */
export function showWirt(grade: Grade, text: string, ms = 7000): void {
  const w = $('#wirt');
  const [sym, title] = NOTE[grade];
  w.className = 'an ' + grade;
  w.innerHTML = `<span class="note" aria-hidden="true">${sym}</span><div><b>Da Wirt: ${title}</b>${esc(text)}</div><button class="zu" type="button" aria-label="Schließen">×</button>`;
  w.querySelector('button')!.onclick = hideWirt;
  clearTimeout(t);
  t = window.setTimeout(hideWirt, ms);
}
export function hideWirt(): void {
  $('#wirt').className = '';
  $('#wirt').onclick = null;
}

/**
 * The landlord explains a step of the guided game (`html` is trusted markup). The card stays until the next one.
 * `buttons` are `[value, label]`; the promise resolves with the value of the one that is pressed, and without
 * buttons at once.
 */
export function tellWirt(
  title: string,
  html: string,
  o: { buttons?: [string, string][]; quit: () => void },
): Promise<string> {
  clearTimeout(t);
  const w = $('#wirt');
  const buttons = o.buttons ?? [];
  w.className = 'an lehrt';
  w.innerHTML = `<div><b>${esc(title)}</b><p>${html}</p><div class="reihe">${buttons
    .map(([v, l]) => `<button class="bt klein" type="button" data-w="${esc(v)}">${esc(l)}</button>`)
    .join('')}<button class="ende" type="button" data-w="quit">Beenden</button></div></div>`;
  if (!buttons.length) {
    w.onclick = e => {
      if ((e.target as HTMLElement).closest('[data-w="quit"]')) o.quit();
    };
    return Promise.resolve('');
  }
  w.querySelector<HTMLButtonElement>('[data-w]')!.focus({ preventScroll: true });
  return new Promise(res => {
    w.onclick = e => {
      const v = (e.target as HTMLElement).closest<HTMLElement>('[data-w]')?.dataset.w;
      if (v === 'quit') o.quit();
      else if (v) res(v);
    };
  });
}
