import type { Look, Mood } from '../characters/types';

/**
 * Portraits are assembled from parts (outfit, head, hair, hat, beard, glasses …)
 * so six characters × five moods need no image files. Eyes and mouth carry CSS
 * classes for blinking and talking animations.
 */

const INK = '#2a1a0c';

function outfit(l: Look): string {
  const c = l.outfitColor;
  const a = l.accent;
  const body = `<path d="M10 100Q14 77 50 74Q86 77 90 100Z" fill="${c}"/>`;
  switch (l.outfit) {
    case 'janker':
      return `${body}<path d="M38 76 50 100 62 76" fill="${a}"/><path d="M44 74 50 88 56 74Z" fill="#f3ede0"/>
<path d="M36 77 44 92M64 77 56 92" stroke="${a}" stroke-width="3"/><circle cx="50" cy="92" r="1.6" fill="#e9c46a"/><circle cx="50" cy="97" r="1.6" fill="#e9c46a"/>
<path d="M47 76 50 80 53 76" fill="none" stroke="${INK}" stroke-width="1"/>`;
    case 'dirndl':
      return `<path d="M10 100Q14 79 50 77Q86 79 90 100Z" fill="#fbf6ea"/><path d="M24 100Q26 86 36 84Q50 92 64 84Q74 86 76 100Z" fill="${c}"/>
<path d="M30 86Q50 98 70 86" stroke="${a}" stroke-width="2.2" fill="none"/><path d="M40 100V92M60 100V92" stroke="#e9b923" stroke-width="1.2"/>
<path d="M16 88Q20 80 30 79M84 88Q80 80 70 79" stroke="#e8dcc0" stroke-width="2" fill="none"/>`;
    case 'anzug':
      return `${body}<path d="M41 74 50 100 59 74Z" fill="#fbfbfb"/><path d="M47.5 78 50 75 52.5 78 51.3 98H48.7Z" fill="${a}"/>
<path d="M37 75 46 88 41 100M63 75 54 88 59 100" stroke="#1d1f22" stroke-width="1.4" fill="none"/>`;
    case 'soutane':
      return `${body}<rect x="44" y="73" width="12" height="6" rx="1.5" fill="${a}"/><path d="M50 82V100" stroke="#333" stroke-width="1"/>
<circle cx="50" cy="86" r="1.1" fill="#333"/><circle cx="50" cy="92" r="1.1" fill="#333"/><circle cx="50" cy="98" r="1.1" fill="#333"/>
<path d="M30 94l4-4 4 4-4 4z" fill="#e9b923" opacity=".9"/>`;
    case 'stallgwand':
      return `<path d="M10 100Q14 77 50 74Q86 77 90 100Z" fill="#b3122a"/>
<path d="M10 100Q14 77 50 74Q86 77 90 100Z" fill="url(#karo)"/>
<path d="M28 100V84Q50 90 72 84V100Z" fill="${c}"/><path d="M34 84 38 76M66 84 62 76" stroke="${c}" stroke-width="4"/>
<circle cx="36" cy="86" r="1.6" fill="${a}"/><circle cx="64" cy="86" r="1.6" fill="${a}"/>`;
    case 'hoodie':
      return `<path d="M30 78Q50 70 70 78L66 84Q50 78 34 84Z" fill="${c}" opacity=".85"/>${body}
<path d="M44 78V92M56 78V92" stroke="#ddd" stroke-width="1.2"/><circle cx="44" cy="93" r="1.2" fill="#ddd"/><circle cx="56" cy="93" r="1.2" fill="#ddd"/>
<rect x="38" y="94" width="24" height="6" rx="2" fill="#5a5a62"/>`;
  }
}

function hairBack(l: Look): string {
  const h = l.hair;
  switch (l.hairStyle) {
    case 'bun':
      return `<ellipse cx="50" cy="46" rx="24" ry="25" fill="${h}"/><circle cx="50" cy="22" r="9" fill="${h}"/><path d="M42 22Q50 18 58 22" stroke="#00000033" stroke-width="1.5" fill="none"/>`;
    case 'curly':
      return `<ellipse cx="50" cy="44" rx="21" ry="20" fill="${h}"/>`;
    default:
      return '';
  }
}

function hairFront(l: Look): string {
  const h = l.hair;
  switch (l.hairStyle) {
    case 'bald':
      return `<path d="M31 50Q30 42 34 38M69 50Q70 42 66 38" stroke="${h}" stroke-width="4" stroke-linecap="round" fill="none"/>`;
    case 'short':
      return `<path d="M32 46Q31 28 50 27Q69 28 68 46Q64 35 50 34Q36 35 32 46Z" fill="${h}"/>`;
    case 'bun':
      return `<path d="M32 50Q32 30 50 29Q68 30 68 50Q64 38 50 37Q40 36 32 50Z" fill="${h}"/><path d="M50 30V38" stroke="#00000033" stroke-width="1"/>`;
    case 'parted':
      return `<path d="M31 47Q29 25 50 25Q71 25 69 44Q62 31 44 33Q37 37 31 47Z" fill="${h}"/><path d="M44 33Q56 27 67 36" stroke="#ffffff22" stroke-width="1.4" fill="none"/>`;
    case 'curly':
      return [32, 39, 46, 53, 60, 67]
        .map((x, i) => `<circle cx="${x}" cy="${33 - (i % 2) * 3}" r="5.2" fill="${h}"/>`)
        .join('');
    case 'undercut':
      return `<path d="M33 42Q34 24 52 24Q70 25 69 40Q60 29 46 32Q38 34 33 42Z" fill="${h}"/><path d="M32 44V52M68 44V52" stroke="${h}" stroke-width="2" opacity=".5"/>`;
  }
}

function hat(l: Look): string {
  const c = l.hatColor ?? '#333';
  switch (l.hat) {
    case 'tirolerhut':
      return `<ellipse cx="50" cy="33" rx="30" ry="6" fill="${c}"/><ellipse cx="50" cy="33" rx="30" ry="6" fill="#00000033"/>
<path d="M32 33Q32 12 50 12Q68 12 68 33Z" fill="${c}"/><path d="M36 30Q50 34 64 30V26Q50 30 36 26Z" fill="#6b3a1a"/>
<path d="M65 27Q72 8 64 3M65 27Q76 10 73 4M65 27Q80 14 80 8M65 27Q70 12 69 5" stroke="#3a3026" stroke-width="2" fill="none" stroke-linecap="round"/>
<circle cx="65" cy="27" r="2.8" fill="#b89a5a"/><path d="M40 20Q46 16 52 17" stroke="#ffffff22" stroke-width="2" fill="none"/>`;
    case 'kappe':
      return `<path d="M31 38Q31 20 50 20Q69 20 69 38Z" fill="${c}"/><path d="M28 38Q50 32 76 38Q74 44 60 41Q44 38 28 38Z" fill="${c}"/>
<path d="M28 38Q50 34 74 39" stroke="#00000044" stroke-width="1.4" fill="none"/><text x="50" y="32" font-size="7" font-weight="800" text-anchor="middle" fill="#e9b923" font-family="Arial,sans-serif">FENDT</text>`;
    case 'beanie':
      return `<path d="M31 40Q30 16 50 15Q70 16 69 40Z" fill="${c}"/><rect x="30" y="34" width="40" height="7" rx="3" fill="${c}"/><rect x="30" y="34" width="40" height="7" rx="3" fill="#00000026"/>
${[36, 42, 48, 54, 60, 66].map(x => `<path d="M${x} 20V33" stroke="#00000022" stroke-width="1.4"/>`).join('')}<circle cx="50" cy="13" r="4.5" fill="#f3ede0"/>`;
    case 'pileolus':
      return `<path d="M40 30Q50 22 60 30Q50 27 40 30Z" fill="${c}"/>`;
    default:
      return '';
  }
}

function eyes(l: Look, mood: Mood): string {
  const L = 43;
  const R = 57;
  const y = 50;
  if (mood === 'happy')
    return `<g class="augen"><path d="M${L - 3} ${y + 0.5}Q${L} ${y - 3} ${L + 3} ${y + 0.5}M${R - 3} ${y + 0.5}Q${R} ${y - 3} ${R + 3} ${y + 0.5}" stroke="${INK}" stroke-width="1.8" fill="none" stroke-linecap="round"/></g>`;
  const r = mood === 'shocked' ? 3 : 2.2;
  const white =
    mood === 'shocked'
      ? `<circle cx="${L}" cy="${y}" r="4.2" fill="#fff"/><circle cx="${R}" cy="${y}" r="4.2" fill="#fff"/>`
      : `<ellipse cx="${L}" cy="${y}" rx="3.4" ry="2.6" fill="#fff"/><ellipse cx="${R}" cy="${y}" rx="3.4" ry="2.6" fill="#fff"/>`;
  const lid =
    l.age === 'old'
      ? `<path d="M${L - 3.6} ${y - 1.5}Q${L} ${y - 3.6} ${L + 3.6} ${y - 1.5}M${R - 3.6} ${y - 1.5}Q${R} ${y - 3.6} ${R + 3.6} ${y - 1.5}" stroke="${INK}" stroke-width=".8" fill="none" opacity=".6"/>`
      : '';
  return `<g class="augen">${white}<circle cx="${L + 0.4}" cy="${y + 0.2}" r="${r}" fill="${INK}"/><circle cx="${R + 0.4}" cy="${y + 0.2}" r="${r}" fill="${INK}"/>
<circle cx="${L + 1.1}" cy="${y - 0.7}" r=".7" fill="#fff"/><circle cx="${R + 1.1}" cy="${y - 0.7}" r=".7" fill="#fff"/>${lid}</g>`;
}

function brows(l: Look, mood: Mood): string {
  const col = l.hairStyle === 'bald' || l.age === 'old' ? '#8a857c' : l.hair;
  const w = l.age === 'old' ? 2.8 : 2.2;
  const p = (d: string) => `<path d="${d}" stroke="${col}" stroke-width="${w}" fill="none" stroke-linecap="round"/>`;
  switch (mood) {
    case 'angry':
      return p('M38 42.5 47 46M62 42.5 53 46');
    case 'shocked':
      return p('M38 41Q43 37 47 40M53 40Q57 37 62 41');
    case 'happy':
      return p('M38 44Q43 41 47 43M53 43Q57 41 62 44');
    case 'smug':
      return p('M38 43Q43 39 47 42M53 45 62 44.5');
    default:
      return p('M38 44.5 47 44M53 44 62 44.5');
  }
}

function mouth(mood: Mood): string {
  const lip = '#8a3a2a';
  let d: string;
  switch (mood) {
    case 'happy':
      d = `<path d="M42 63Q50 72 58 63Q50 66 42 63Z" fill="#7a1a1a" stroke="${lip}" stroke-width="1"/><path d="M44.5 64Q50 66 55.5 64" stroke="#fff" stroke-width="1.6"/>`;
      break;
    case 'angry':
      d = `<path d="M43 67Q50 61 57 67" stroke="${lip}" stroke-width="2" fill="none" stroke-linecap="round"/>`;
      break;
    case 'shocked':
      d = `<ellipse cx="50" cy="66" rx="3.6" ry="4.6" fill="#5a1010" stroke="${lip}" stroke-width="1"/>`;
      break;
    case 'smug':
      d = `<path d="M43 65Q51 67 57 62" stroke="${lip}" stroke-width="1.9" fill="none" stroke-linecap="round"/>`;
      break;
    default:
      d = `<path d="M44 65Q50 67 56 65" stroke="${lip}" stroke-width="1.8" fill="none" stroke-linecap="round"/>`;
  }
  return `<g class="mund">${d}</g>`;
}

function facialHair(l: Look): string {
  const c = l.beardColor ?? l.hair;
  let s = '';
  if (l.beard === 'full') s += `<path d="M32 54Q33 78 50 80Q67 78 68 54Q63 70 50 70Q37 70 32 54Z" fill="${c}"/>`;
  if (l.beard === 'stubble')
    s += `<path d="M34 58Q36 76 50 77Q64 76 66 58Q62 70 50 71Q38 70 34 58Z" fill="${c}" opacity=".35"/>`;
  if (l.beard === 'goatee') s += `<path d="M45 70Q50 78 55 70Q50 72 45 70Z" fill="${c}"/>`;
  if (l.mustache === 'walrus')
    s += `<path d="M36 63Q42 56 50 61Q58 56 64 63Q60 70 50 65Q40 70 36 63Z" fill="${c}" stroke="#00000033" stroke-width=".6"/>`;
  if (l.mustache === 'thin') s += `<path d="M43 61Q50 58 57 61" stroke="${c}" stroke-width="1.6" fill="none"/>`;
  return s;
}

function glasses(l: Look): string {
  if (l.glasses === 'round')
    return `<circle cx="43" cy="50" r="6" fill="#cfe6f2" fill-opacity=".25" stroke="#2a2a2a" stroke-width="1.5"/><circle cx="57" cy="50" r="6" fill="#cfe6f2" fill-opacity=".25" stroke="#2a2a2a" stroke-width="1.5"/>
<path d="M49 50H51M37 49 32 47M63 49 68 47" stroke="#2a2a2a" stroke-width="1.4"/>`;
  if (l.glasses === 'hipster')
    return `<rect x="36" y="45" width="13" height="10" rx="3" fill="#cfe6f2" fill-opacity=".2" stroke="#111" stroke-width="2.4"/><rect x="51" y="45" width="13" height="10" rx="3" fill="#cfe6f2" fill-opacity=".2" stroke="#111" stroke-width="2.4"/>
<path d="M49 49H51M36 48 32 47M64 48 68 47" stroke="#111" stroke-width="2"/>`;
  return '';
}

/** Full SVG portrait (viewBox 100×100) for a look and mood. */
export function portrait(l: Look, mood: Mood = 'neutral'): string {
  const ry = l.age === 'old' ? 22 : 21;
  const rx = l.age === 'old' ? 19 : 17.5;
  const wrinkles =
    l.age === 'old'
      ? `<path d="M41 38Q50 36 59 38M43 41Q50 39.5 57 41" stroke="#00000022" stroke-width="1" fill="none"/><path d="M34 52l-2 1M66 52l2 1M38 60Q40 64 42 64M62 60Q60 64 58 64" stroke="#00000026" stroke-width="1" fill="none"/>`
      : '';
  const angryTint = '';
  const earrings = l.earrings
    ? `<circle cx="32" cy="58" r="2.2" fill="#e9b923"/><circle cx="68" cy="58" r="2.2" fill="#e9b923"/>`
    : '';
  return `<svg viewBox="0 0 100 100" aria-hidden="true" class="portrait stimmung-${mood}">
<rect width="100" height="100" fill="url(#abendhimmel)"/><rect width="100" height="100" fill="${l.bg}" opacity=".42"/><rect width="100" height="100" fill="url(#vignette)"/>
${hairBack(l)}${outfit(l)}<path d="M10 100Q14 77 50 74Q86 77 90 100Z" fill="url(#kante)"/>
<path d="M44 66H56V76Q50 79 44 76Z" fill="${l.skin}"/><path d="M44 72Q50 76 56 72" stroke="#00000022" stroke-width="2" fill="none"/>
<ellipse cx="${50 - rx}" cy="53" rx="3.8" ry="5" fill="${l.skin}"/><ellipse cx="${50 + rx}" cy="53" rx="3.8" ry="5" fill="${l.skin}"/>
<ellipse cx="50" cy="51" rx="${rx}" ry="${ry}" fill="${l.skin}"/><ellipse cx="50" cy="51" rx="${rx}" ry="${ry}" fill="url(#gesicht)"/><ellipse cx="50" cy="51" rx="${rx}" ry="${ry}" fill="url(#kante)"/>
<g class="rot"><ellipse cx="50" cy="51" rx="${rx}" ry="${ry}" fill="#e03020" opacity="0"/></g>
${wrinkles}<circle cx="39" cy="58" r="3.6" fill="${l.cheeks}" opacity=".45"/><circle cx="61" cy="58" r="3.6" fill="${l.cheeks}" opacity=".45"/>
${eyes(l, mood)}${brows(l, mood)}
<path d="M50 50Q48 57 47 58.5Q50 60.5 53 58.5" fill="none" stroke="#00000040" stroke-width="1.1" stroke-linecap="round"/>
${mouth(mood)}${facialHair(l)}${hairFront(l)}${glasses(l)}${hat(l)}${earrings}${angryTint}
</svg>`;
}

/** Shared SVG defs used by portraits. */
export const PORTRAIT_DEFS = `<linearGradient id="abendhimmel" x1=".3" y1="0" x2=".7" y2="1"><stop offset="0" stop-color="#3a2470"/><stop offset=".55" stop-color="#d2407e"/><stop offset="1" stop-color="#ff8a3a"/></linearGradient>
<linearGradient id="kante" x1="0" x2="1"><stop offset="0" stop-color="#ffc48a" stop-opacity=".3"/><stop offset=".3" stop-color="#ffc48a" stop-opacity="0"/><stop offset=".72" stop-color="#ff3d8b" stop-opacity="0"/><stop offset="1" stop-color="#ff3d8b" stop-opacity=".62"/></linearGradient>
<radialGradient id="vignette" cx=".5" cy=".42" r=".7"><stop offset=".55" stop-color="#000" stop-opacity="0"/><stop offset="1" stop-color="#000" stop-opacity=".45"/></radialGradient>
<radialGradient id="gesicht" cx=".38" cy=".35" r=".8"><stop offset="0" stop-color="#fff" stop-opacity=".22"/><stop offset=".6" stop-color="#fff" stop-opacity="0"/><stop offset="1" stop-color="#4a1440" stop-opacity=".28"/></radialGradient>
<pattern id="karo" width="8" height="8" patternUnits="userSpaceOnUse"><rect width="8" height="8" fill="#b3122a"/><rect width="4" height="8" fill="#fff" opacity=".35"/><rect width="8" height="4" fill="#fff" opacity=".35"/></pattern>`;
