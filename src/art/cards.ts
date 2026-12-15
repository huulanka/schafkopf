import { type Card, type Suit, type Rank, suitOf, rankOf } from '../engine/cards';

/**
 * The Bavarian deck, drawn in SVG (viewBox 100×160). Own artwork in the spirit of the
 * traditional pattern: suit symbols Eichel (acorn), Gras (leaf), Herz (heart), Schelln (bell),
 * full-length figures for König, Ober and Unter, and a Sau (ace) with its pig.
 */

interface SuitStyle {
  dark: string;
  coat: string;
  light: string;
}
const SC: Record<Suit, SuitStyle> = {
  E: { dark: '#3d2806', coat: '#7a5a1c', light: '#e8c878' },
  G: { dark: '#1d4f15', coat: '#2f6b2a', light: '#9fd08a' },
  H: { dark: '#6e0817', coat: '#a3172b', light: '#f0a0a8' },
  S: { dark: '#7a4b00', coat: '#c27c0e', light: '#ffd98a' },
};

const PIPS: Partial<Record<Rank, [number, number][]>> = {
  '7': [
    [32, 30],
    [68, 30],
    [50, 56],
    [32, 82],
    [68, 82],
    [32, 130],
    [68, 130],
  ],
  '8': [
    [32, 28],
    [68, 28],
    [32, 62],
    [68, 62],
    [32, 98],
    [68, 98],
    [32, 132],
    [68, 132],
  ],
  '9': [
    [32, 28],
    [68, 28],
    [32, 62],
    [68, 62],
    [50, 80],
    [32, 98],
    [68, 98],
    [32, 132],
    [68, 132],
  ],
  '10': [
    [32, 28],
    [68, 28],
    [50, 45],
    [32, 62],
    [68, 62],
    [32, 98],
    [68, 98],
    [50, 115],
    [32, 132],
    [68, 132],
  ],
};
const FIG_NAME: Partial<Record<Rank, string>> = { K: 'KINI', O: 'OBER', U: 'UNTER' };
const SKIN = '#f1c9a5';
const LINE = '#3a2410';

const use = (s: Suit, x: number, y: number, w: number, extra = '') =>
  `<use href="#p-${s}" x="${x}" y="${y}" width="${w}" height="${w}"${extra}/>`;

function sauArt(s: Suit, k: SuitStyle): string {
  const wreath = [...Array(9)]
    .map((_, i) => {
      const a = (-200 + i * 27.5) * (Math.PI / 180);
      const x = 50 + Math.cos(a) * 33;
      const y = 44 + Math.sin(a) * 33;
      return `<ellipse cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" rx="4.2" ry="2" fill="#5a8a3a" transform="rotate(${((a * 180) / Math.PI + 90).toFixed(0)} ${x.toFixed(1)} ${y.toFixed(1)})"/>`;
    })
    .join('');
  return `${wreath}<circle cx="50" cy="44" r="27" fill="${k.light}" opacity=".35"/>${use(s, 22, 16, 56)}
<path d="M14 82Q50 71 86 82L82 96Q50 86 18 96Z" fill="#f7ecd0" stroke="${k.dark}" stroke-width="1"/>
<path d="M14 82 8 86 14 92 18 96M86 82 92 86 86 92 82 96" fill="#e4d4ac" stroke="${k.dark}" stroke-width=".8"/>
<text x="50" y="90.5" font-size="10" font-family="Georgia,serif" font-weight="800" fill="${k.dark}" text-anchor="middle" letter-spacing="3">SAU</text>
<g transform="translate(46 124)" stroke="#7a3f35" stroke-width="1">
 <path d="M-23-3q-8-3-6-9q3-4 5 0q1 3-2 3" fill="none"/>
 <rect x="-16" y="6" width="5.5" height="13" rx="2" fill="#d98e80"/><rect x="-7" y="7" width="5.5" height="12" rx="2" fill="#d98e80"/>
 <rect x="5" y="7" width="5.5" height="12" rx="2" fill="#d98e80"/><rect x="12" y="6" width="5.5" height="13" rx="2" fill="#d98e80"/>
 <path d="M-16 18h5.5M-7 18h5.5M5 18h5.5M12 18h5.5" stroke="#5a2a20" stroke-width="2"/>
 <ellipse cx="-2" cy="0" rx="22" ry="13" fill="#eaa799"/>
 <ellipse cx="-4" cy="-5" rx="15" ry="6" fill="#fff" opacity=".22" stroke="none"/>
 <circle cx="17" cy="-4" r="10.5" fill="#eaa799"/>
 <path d="M11-12 18-22 22-10Z" fill="#d98e80"/>
 <ellipse cx="27.5" cy="-2" rx="4.8" ry="4.2" fill="#f3b8ab"/>
 <circle cx="26.2" cy="-2.4" r=".9" fill="#7a3f35" stroke="none"/><circle cx="28.8" cy="-2.4" r=".9" fill="#7a3f35" stroke="none"/>
 <circle cx="19" cy="-7" r="1.5" fill="#2a1a0c" stroke="none"/><circle cx="19.5" cy="-7.4" r=".5" fill="#fff" stroke="none"/>
 <path d="M19 3q3 2 6 0" fill="none"/>
</g>
<path d="M18 140h64" stroke="${k.dark}" stroke-width=".8" opacity=".5"/>`;
}

function face(beard: 'kini' | 'ober' | 'unter'): string {
  const mus = beard === 'kini' ? '#cfcfcf' : beard === 'ober' ? '#5a3a1a' : '#8a5a2a';
  const kinBart =
    beard === 'kini'
      ? `<path d="M38 44Q40 66 50 68 60 66 62 44 57 54 50 53 43 54 38 44Z" fill="#e2e2e2" stroke="#9a9a9a" stroke-width=".6"/>`
      : '';
  return `<rect x="45.5" y="52" width="9" height="9" fill="#e2b08a"/>
<ellipse cx="50" cy="42" rx="11.5" ry="13" fill="${SKIN}" stroke="#7a5230" stroke-width=".8"/>
<circle cx="45.5" cy="40.5" r="1.3" fill="${LINE}"/><circle cx="54.5" cy="40.5" r="1.3" fill="${LINE}"/>
<path d="M43 37.2 47.5 37.8M57 37.2 52.5 37.8" stroke="${LINE}" stroke-width="1"/>
<circle cx="43" cy="46" r="2.3" fill="#e77" opacity=".4"/><circle cx="57" cy="46" r="2.3" fill="#e77" opacity=".4"/>
<path d="M50 41.5 48.8 46.5 51 46.5" fill="none" stroke="#b07a55" stroke-width=".8"/>${kinBart}
<path d="M42.5 49Q46.5 46 50 48.6 53.5 46 57.5 49 53.5 51.5 50 50 46.5 51.5 42.5 49Z" fill="${mus}"/>`;
}

function legs(k: SuitStyle, lederhose: boolean): string {
  const hose = lederhose ? '#7a4a22' : k.dark;
  return `<path d="M36 100H64L62 120H53L50 106 47 120H38Z" fill="${hose}" stroke="${LINE}" stroke-width=".8"/>
${lederhose ? '<path d="M40 102q4 6 0 12M60 102q-4 6 0 12" stroke="#e8c878" stroke-width=".8" fill="none"/>' : ''}
<rect x="38.5" y="119" width="8" height="13" fill="#f7f3e8" stroke="#bbb" stroke-width=".5"/><rect x="53.5" y="119" width="8" height="13" fill="#f7f3e8" stroke="#bbb" stroke-width=".5"/>
<path d="M38.5 122h8M53.5 122h8M38.5 125h8M53.5 125h8" stroke="#d8d0c0" stroke-width=".6"/>
<path d="M36 132h11v4h-13zM53 132h11l2 4h-13z" fill="#2a1a0c"/>`;
}

function figur(s: Suit, r: Rank, k: SuitStyle): string {
  if (r === 'K') {
    return `<path d="M24 138C24 96 34 70 50 66 66 70 76 96 76 138Z" fill="${k.coat}" stroke="${LINE}" stroke-width="1"/>
<path d="M24 138C26 110 30 88 38 74L42 76C36 96 34 116 34 138ZM76 138C74 110 70 88 62 74L58 76C64 96 66 116 66 138Z" fill="#fbf8f0" stroke="${LINE}" stroke-width=".7"/>
${[30, 70, 34, 66, 28, 72].map((x, i) => `<path d="M${x} ${96 + i * 7}l1 2.6-1 1.4-1-1.4z" fill="#111"/>`).join('')}
<path d="M40 66H60L56 76H44Z" fill="#fbf8f0" stroke="${LINE}" stroke-width=".7"/>
<path d="M50 78V136" stroke="#e9b923" stroke-width="1.4"/>
${use(s, 40, 92, 20)}
<path d="M30 112Q22 86 24 26" stroke="#b8860b" stroke-width="3" fill="none"/><circle cx="24" cy="23" r="4.5" fill="#e9b923" stroke="#7a5a00"/><path d="M24 17v-4M22 15h4" stroke="#7a5a00" stroke-width="1"/>
<circle cx="70" cy="110" r="5" fill="#e9b923" stroke="#7a5a00"/><path d="M70 105v-3M68.5 103.5h3" stroke="#7a5a00"/><path d="M66 100Q70 96 74 104" stroke="${k.coat}" stroke-width="6" fill="none" stroke-linecap="round"/>
${face('kini')}
<path d="M37 32 36 16 43 24 50 12 57 24 64 16 63 32Z" fill="#e9b923" stroke="#7a5a00" stroke-width=".9"/>
<circle cx="50" cy="20" r="2.2" fill="#b3122a"/><circle cx="41.5" cy="27" r="1.5" fill="#1d6fb8"/><circle cx="58.5" cy="27" r="1.5" fill="#1d6fb8"/><rect x="36" y="29" width="28" height="4" fill="#c99a12"/>
<path d="M38 30q1-6 4-7" stroke="#fff6" stroke-width="1" fill="none"/>`;
  }
  if (r === 'O') {
    return `${legs(k, false)}
<path d="M33 102C31 80 38 64 50 62 62 64 69 80 67 102Z" fill="${k.coat}" stroke="${LINE}" stroke-width="1"/>
<path d="M42 62 50 82 58 62Z" fill="#fbf8f0" stroke="${LINE}" stroke-width=".7"/><path d="M38 64 46 86M62 64 54 86" stroke="${k.dark}" stroke-width="2.4"/>
<circle cx="50" cy="88" r="1.5" fill="#e9c46a"/><circle cx="50" cy="94" r="1.5" fill="#e9c46a"/><circle cx="50" cy="100" r="1.5" fill="#e9c46a"/>
<path d="M66 72Q80 58 80 36" stroke="${k.coat}" stroke-width="8" fill="none" stroke-linecap="round"/><circle cx="80" cy="34" r="4" fill="${SKIN}"/>
<path d="M35 72Q28 86 34 98" stroke="${k.coat}" stroke-width="8" fill="none" stroke-linecap="round"/><circle cx="35" cy="99" r="3.6" fill="${SKIN}"/>
${use(s, 67, 6, 28)}
${face('ober')}
<path d="M37 31Q37 15 50 14 63 15 63 31Z" fill="#3a3a3a" stroke="#111" stroke-width=".8"/><rect x="37" y="25" width="26" height="4" fill="${k.coat}"/>
<ellipse cx="50" cy="31" rx="21" ry="4" fill="#2b2b2b"/>
<path d="M60 22Q66 10 60 2" stroke="#eee" stroke-width="2.4" fill="none" stroke-linecap="round"/><path d="M61 20Q70 10 67 2" stroke="#cfc6b0" stroke-width="1.6" fill="none" stroke-linecap="round"/>`;
  }
  // Unter
  return `${legs(k, true)}
<path d="M34 102C32 82 39 66 50 64 61 66 68 82 66 102Z" fill="#fbf8f0" stroke="${LINE}" stroke-width="1"/>
<path d="M41 66 44 102M59 66 56 102M42 84H58" stroke="${k.dark}" stroke-width="3"/><rect x="46" y="81" width="8" height="6" rx="1" fill="#e8c878" stroke="${k.dark}" stroke-width=".6"/>
<path d="M45 64 50 70 55 64" fill="${k.coat}"/>
<path d="M35 74Q22 88 20 108" stroke="#fbf8f0" stroke-width="8" fill="none" stroke-linecap="round"/><circle cx="20" cy="110" r="3.8" fill="${SKIN}"/>
<path d="M65 74Q74 86 68 100" stroke="#fbf8f0" stroke-width="8" fill="none" stroke-linecap="round"/><circle cx="67" cy="101" r="3.6" fill="${SKIN}"/>
${use(s, 6, 108, 28)}
${face('unter')}
<path d="M38 33Q38 19 50 18 62 19 62 33Z" fill="${k.dark}"/><circle cx="50" cy="17" r="3" fill="#b3122a"/><path d="M37 33H63" stroke="${LINE}" stroke-width="1.5"/>
<path d="M58 22q6-4 10 0" stroke="#5a8a3a" stroke-width="2" fill="none"/>`;
}

const cache = new Map<Card, string>();

/** Front of a card as an SVG string (cached). */
export function cardSVG(c: Card): string {
  const hit = cache.get(c);
  if (hit) return hit;
  const s = suitOf(c);
  const r = rankOf(c);
  const k = SC[s];
  let inner: string;
  const pips = PIPS[r];
  if (pips) {
    inner = pips
      .map(([x, y]) => use(s, x - 12, y - 12, 24, y > 80 ? ` transform="rotate(180 ${x} ${y})"` : ''))
      .join('');
    if (r === '10') inner += `<path d="M44 80h12" stroke="${k.dark}" stroke-width=".8" opacity=".5"/>`;
  } else if (r === 'A') inner = sauArt(s, k);
  else inner = figur(s, r, k);
  const label = FIG_NAME[r];
  const band = label
    ? `<rect x="29" y="140" width="42" height="11" rx="2" fill="#f7ecd0" stroke="${k.dark}" stroke-width=".8"/>
<text x="50" y="148.5" font-size="7.6" font-family="Georgia,serif" font-weight="800" fill="${k.dark}" text-anchor="middle" letter-spacing="1.2">${label}</text>`
    : '';
  const idx = `<text x="11.5" y="20" font-size="${r === '10' ? 12 : 14}" font-weight="800" font-family="Georgia,serif" fill="${k.dark}" text-anchor="middle">${r}</text>${use(s, 5.5, 23, 12)}`;
  const corners = [
    [9, 9],
    [91, 9],
    [9, 151],
    [91, 151],
  ]
    .map(
      ([x, y]) => `<path d="M${x! - 3} ${y}h6M${x} ${y! - 3}v6" stroke="${k.dark}" stroke-width=".6" opacity=".35"/>`,
    )
    .join('');
  const svg = `<svg viewBox="0 0 100 160" aria-hidden="true"><rect x="1" y="1" width="98" height="158" rx="8" fill="url(#papier)" stroke="#5b4630" stroke-width="1.2"/>
<rect x="5.5" y="5.5" width="89" height="149" rx="5" fill="none" stroke="${k.dark}" stroke-width="1" opacity=".4"/><rect x="7.5" y="7.5" width="85" height="145" rx="4" fill="none" stroke="${k.dark}" stroke-width=".4" opacity=".3"/>
${corners}${inner}${band}${idx}<g transform="rotate(180 50 80)">${idx}</g>
<rect x="1" y="1" width="98" height="158" rx="8" fill="url(#glanz)"/></svg>`;
  cache.set(c, svg);
  return svg;
}

/** Back of a card: white-blue Bavarian lozenges. */
export const BACK = `<svg viewBox="0 0 100 160" aria-hidden="true"><rect x="1" y="1" width="98" height="158" rx="8" fill="#fbf6ea" stroke="#5b4630" stroke-width="1.2"/>
<rect x="6" y="6" width="88" height="148" rx="5" fill="url(#raute)" stroke="#16518a" stroke-width="1.4"/>
<circle cx="50" cy="80" r="20" fill="#fbf6ea" stroke="#16518a" stroke-width="2.5"/><circle cx="50" cy="80" r="16" fill="none" stroke="#e9b923" stroke-width="1"/>
<text x="50" y="89" font-family="UnifrakturMaguntia,Georgia,serif" font-size="26" fill="#7a1020" text-anchor="middle">S</text>
<rect x="1" y="1" width="98" height="158" rx="8" fill="url(#glanz)"/></svg>`;

/** SVG defs shared by all cards: paper, lozenges, gloss and the four suit symbols. */
export const CARD_DEFS = `<linearGradient id="papier" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#fffaf0"/><stop offset="1" stop-color="#efe0bf"/></linearGradient>
<linearGradient id="glanz" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#fff" stop-opacity=".35"/><stop offset=".35" stop-color="#fff" stop-opacity="0"/><stop offset="1" stop-color="#000" stop-opacity=".06"/></linearGradient>
<pattern id="raute" width="14" height="22" patternUnits="userSpaceOnUse"><rect width="14" height="22" fill="#fff"/><path d="M7 0 14 11 7 22 0 11Z" fill="#1d6fb8"/></pattern>
<symbol id="p-H" viewBox="0 0 20 20"><path d="M10 18.5C4 13.6 1 10.4 1 6.6A4.6 4.6 0 0 1 10 4.6 4.6 4.6 0 0 1 19 6.6C19 10.4 16 13.6 10 18.5Z" fill="#c8102e" stroke="#6e0817" stroke-width=".7"/><path d="M4.2 6.4A2.4 2.4 0 0 1 7.6 4.4" stroke="#ff9aa8" stroke-width="1.1" fill="none" stroke-linecap="round"/></symbol>
<symbol id="p-S" viewBox="0 0 20 20"><path d="M8.3 4Q10 1.2 11.7 4" fill="none" stroke="#7a4b00" stroke-width="1.3"/><circle cx="10" cy="11.3" r="7.6" fill="#eaa51b" stroke="#7a4b00" stroke-width=".7"/><path d="M2.6 10.4H17.4" stroke="#7a4b00" stroke-width="1.3"/><path d="M2.9 12.6H17.1" stroke="#b3122a" stroke-width="1.1"/><circle cx="10" cy="15.4" r="1.4" fill="#4a2a00"/><path d="M10 16.5V18.6" stroke="#4a2a00" stroke-width="1"/><circle cx="6.6" cy="7.6" r="1.4" fill="#ffe39a"/></symbol>
<symbol id="p-G" viewBox="0 0 20 20"><path d="M10 19.2C2.8 14.4 2 7.4 10 .8 18 7.4 17.2 14.4 10 19.2Z" fill="#3f8f2f" stroke="#1d4f15" stroke-width=".7"/><path d="M10 19V3.2M10 8 6.2 5.8M10 11 5.4 8.8M10 14 6.2 12.2M10 8 13.8 5.8M10 11 14.6 8.8M10 14 13.8 12.2" stroke="#1d4f15" stroke-width=".6" fill="none"/><path d="M6 6Q8 3 10 2" stroke="#9fd08a" stroke-width=".8" fill="none"/></symbol>
<symbol id="p-E" viewBox="0 0 20 20"><path d="M10 4.6V1.2" stroke="#5a3a0c" stroke-width="1.4"/><ellipse cx="10" cy="12.8" rx="5" ry="6.2" fill="#d3a447" stroke="#6b4a12" stroke-width=".7"/><path d="M7.6 11.6Q8 15.8 10 17.6" stroke="#f0d08a" stroke-width="1" fill="none"/><path d="M3.6 9.8Q10 1.6 16.4 9.8 10 12 3.6 9.8Z" fill="#6b4a12" stroke="#3d2806" stroke-width=".6"/><path d="M6 8.2 8 9.9M8.5 6.4 11 9.8M11.6 6.3 13.4 9.3M6.6 6.8 5.2 9M9.8 5.4 8 9.4M13 6.8 11.4 9.7" stroke="#a37a2c" stroke-width=".5"/></symbol>`;
