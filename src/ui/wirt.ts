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
}
