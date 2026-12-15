/** Tiny DOM helpers – no framework needed for a card table. */

export function $<T extends HTMLElement = HTMLElement>(sel: string, root: ParentNode = document): T {
  const el = root.querySelector<T>(sel);
  if (!el) throw new Error(`Element ${sel} not found`);
  return el;
}
export const $$ = <T extends HTMLElement = HTMLElement>(sel: string, root: ParentNode = document): T[] => [
  ...root.querySelectorAll<T>(sel),
];

const ESC: Record<string, string> = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
export const esc = (t: unknown): string => String(t).replace(/[&<>"']/g, c => ESC[c]!);

/** Signed euro amount from cents, e.g. "+1,50 €". */
export const eur = (c: number): string =>
  (c < 0 ? '−' : c > 0 ? '+' : '') + (Math.abs(c) / 100).toFixed(2).replace('.', ',') + ' €';
export const eurPlain = (c: number): string =>
  (c < 0 ? '−' : '') + (Math.abs(c) / 100).toFixed(2).replace('.', ',') + ' €';
export const cls = (n: number): string => (n < 0 ? 'neg' : n > 0 ? 'pos' : '');

/** Global pause (while the school or a menu is open, the AI waits). */
let paused = false;
const waiters: (() => void)[] = [];
export function setPaused(p: boolean): void {
  paused = p;
  if (!p) waiters.splice(0).forEach(f => f());
}
const pauseGate = () => (paused ? new Promise<void>(r => waiters.push(r)) : Promise.resolve());

let speed = 1;
export const setSpeed = (s: number): void => {
  speed = s;
  document.documentElement.style.setProperty('--tempo', String(s));
};
export const getSpeed = (): number => speed;

/** Sleep scaled by the game tempo; also waits while the game is paused. */
export async function sleep(ms: number): Promise<void> {
  await new Promise(r => setTimeout(r, ms * speed));
  await pauseGate();
}

/** Render "**bold**", line breaks and [[EO,GO]] card fans in lesson text. */
export function richText(text: string, card: (c: string) => string): string {
  return text
    .split('\n')
    .map(line =>
      esc(line)
        .replace(/\*\*(.+?)\*\*/g, '<b>$1</b>')
        .replace(
          /\[\[([A-Z0-9,]+)\]\]/g,
          (_m, list: string) => `<span class="mini">${list.split(',').map(card).join('')}</span>`,
        ),
    )
    .join('<br>');
}
