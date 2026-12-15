/** Wirtshaus props: Maßkrug, antlers, Herrgottswinkel, window and lamp (all SVG). */

export const KRUG = `<svg class="krug" viewBox="0 0 44 54" aria-hidden="true"><path d="M30 18h6a6 6 0 0 1 6 6v12a6 6 0 0 1-6 6h-6" fill="none" stroke="#d6e2e8" stroke-width="3.5"/><rect x="4" y="11" width="27" height="40" rx="3" fill="#f2b632" stroke="#d6e2e8" stroke-width="2.4"/><path d="M10 18v28M17 18v28M24 18v28" stroke="#ffd56a" stroke-width="1.6" opacity=".7"/><path d="M2 14q2-9 9-6 4-7 10-2 6-5 10 2 5 0 3 6z" fill="#fffdf3"/><circle cx="9" cy="30" r="1" fill="#fff8"/><circle cx="20" cy="38" r="1.2" fill="#fff8"/></svg>`;

export const GEWEIH = `<svg viewBox="0 0 120 80" aria-hidden="true"><ellipse cx="60" cy="62" rx="16" ry="14" fill="#6b4220" stroke="#3a1f0c" stroke-width="2"/><ellipse cx="60" cy="62" rx="10" ry="9" fill="#efe3c8"/>
<g fill="none" stroke="#efe3c8" stroke-width="4" stroke-linecap="round"><path d="M54 58Q40 40 22 34M40 44Q34 30 36 18M30 38Q18 28 12 30M66 58Q80 40 98 34M80 44Q86 30 84 18M90 38Q102 28 108 30"/></g>
<g fill="none" stroke="#b8a888" stroke-width="1.2" opacity=".6"><path d="M54 58Q40 40 22 34M66 58Q80 40 98 34"/></g></svg>`;

export const HERRGOTTSWINKEL = `<svg viewBox="0 0 80 100" aria-hidden="true"><path d="M0 0H80L40 100Z" fill="#00000022"/><rect x="36" y="6" width="8" height="58" fill="#5a3415"/><rect x="22" y="18" width="36" height="8" fill="#5a3415"/>
<path d="M40 22v26M33 22h14" stroke="#e9c46a" stroke-width="2"/><circle cx="40" cy="20" r="3" fill="#e9c46a"/>
<path d="M14 72h52" stroke="#6b4220" stroke-width="5"/><path d="M22 70q-4-10 2-14 6 4 2 14M56 70q-4-10 2-14 6 4 2 14" fill="#3f8f2f"/><circle cx="24" cy="58" r="2" fill="#c8102e"/><circle cx="58" cy="58" r="2" fill="#e9b923"/></svg>`;

export function fenster(night: boolean): string {
  const sky = night
    ? `<rect width="70" height="90" fill="#0e1a33"/><circle cx="48" cy="22" r="8" fill="#f6efd0"/><circle cx="51" cy="20" r="7" fill="#0e1a33"/>${[
        [12, 14],
        [24, 30],
        [58, 48],
        [16, 52],
        [40, 12],
      ]
        .map(([x, y]) => `<circle cx="${x}" cy="${y}" r=".9" fill="#fff"/>`)
        .join('')}<path d="M0 74Q20 64 40 72T70 68V90H0Z" fill="#0a1222"/>`
    : `<rect width="70" height="90" fill="#9cc8ee"/><circle cx="52" cy="20" r="7" fill="#fff3b0"/><path d="M8 26q6-6 12 0 6-4 10 2H8z" fill="#fff"/><path d="M0 70Q20 58 40 66T70 60V90H0Z" fill="#5d9a4a"/><path d="M36 64l6-14 6 14z" fill="#e8e8e8"/><path d="M40 52h4v-8h-4z" fill="#b3122a"/>`;
  return `<svg viewBox="0 0 70 90" aria-hidden="true">${sky}<path d="M35 0V90M0 45H70" stroke="#5a3415" stroke-width="5"/><rect x="2" y="2" width="66" height="86" fill="none" stroke="#5a3415" stroke-width="5"/>
<path d="M-6 0Q8 40 2 90L-6 90Z M76 0Q62 40 68 90L76 90Z" fill="#b3122a" opacity=".9"/><path d="M-6 0Q8 40 2 90M76 0Q62 40 68 90" stroke="#fff" stroke-width="1" stroke-dasharray="3 3" fill="none" opacity=".5"/></svg>`;
}

export const LAMPE = `<svg viewBox="0 0 120 90" aria-hidden="true"><path d="M60 0V30" stroke="#2a1a0c" stroke-width="2"/><path d="M28 60Q30 34 60 30Q90 34 92 60Z" fill="#3a4a2a" stroke="#1a220f" stroke-width="2"/>
<path d="M28 60H92" stroke="#e9b923" stroke-width="3"/><ellipse cx="60" cy="62" rx="16" ry="5" fill="#fff3c0" class="birne"/></svg>`;
