import { type Seat, BOCK_GAMES } from '../engine';
import type { Round } from '../engine/round';
import { STRENGTH_LABEL } from '../ai';
import { ROSTER, SAYINGS, byId } from '../characters';
import { portrait } from '../art/portraits';
import { cardSVG } from '../art/cards';
import { winRate } from '../stats/stats';
import { $, esc, eur, eurPlain, cls, setPaused } from './dom';
import { S, KONTO, STATS, saveSettings, resetKonto, resetStats, DEFAULTS, type Settings } from './state';
import { nameOf } from './table';

/** Modal chalkboard dialog. Resolves with the `data-v` of the button that closed it. */
export function dlg(
  html: string,
  opts: { paper?: boolean; wide?: boolean; onChange?: (e: Event) => void; onClick?: (el: HTMLElement) => boolean } = {},
): Promise<string> {
  return new Promise(res => {
    const d = $('#dlg');
    const box = $('#dlg-box');
    box.className = 'box' + (opts.paper ? ' papier' : '') + (opts.wide ? ' breit' : '');
    box.innerHTML = `<button class="zu" type="button" data-v="zu" aria-label="Schließen">×</button>` + html;
    d.classList.add('an');
    setPaused(true);
    const close = (v: string) => {
      d.classList.remove('an');
      box.onclick = null;
      box.onchange = null;
      document.removeEventListener('keydown', key);
      setPaused(false);
      res(v);
    };
    const key = (e: KeyboardEvent) => {
      if (e.key === 'Escape') close('zu');
    };
    document.addEventListener('keydown', key);
    box.onclick = e => {
      const t = e.target as HTMLElement;
      if (opts.onClick && opts.onClick(t)) return;
      const b = t.closest<HTMLElement>('[data-v]');
      if (b) close(b.dataset.v!);
    };
    box.onchange = e => opts.onChange?.(e);
    (box.querySelector<HTMLElement>('.unten .bt:last-child') ?? box.querySelector<HTMLElement>('.zu'))!.focus({
      preventScroll: true,
    });
  });
}

const ok = '<div class="unten"><button class="bt" type="button" data-v="ok">Passt</button></div>';

export function weisheit(): string {
  const w = SAYINGS[Math.floor(Math.random() * SAYINGS.length)]!;
  return `<div class="weisheit"><b>„${esc(w.text)}“</b>${esc(w.meaning)}</div>`;
}

export function rulesHTML(): string {
  return `<h2>De Regeln</h2>
<p class="kreide">Gspuit werd zu viert mit 32 Kartn vom bayerischen Blatt: Eichel, Gras, Herz und Schelln. Jeder kriagt acht Kartn. Wer mit seiner Partei mindestens 61 von 120 Augn hod, gwinnt.</p>
<h3>Augn</h3><p>Sau 11 · Zehner 10 · Kini 4 · Ober 3 · Unter 2 · Neuner, Achter, Siebener 0.</p>
<h3>Trumpf im Sauspiel und Farbsolo</h3>
<p>Von oben: Eichel-Ober, Gras-Ober, Herz-Ober, Schelln-Ober, dann de Unter in derselbn Reihenfolg, dann de Trumpffarb: Sau, Zehner, Kini, Neuner, Achter, Siebener. Im Sauspiel is Herz Trumpf, im Farbsolo de ogsagte Farb.</p>
<h3>Spuiarten (von niedrig nach hoch)</h3>
<ul>
<li><b>Sauspiel</b>: Du ruafst a Sau (Eichel, Gras oder Schelln), de du ned selber host – aber a Kartn vo dera Farb muasst ham. Wer de Sau hod, is dei Partner.</li>
${S.bettel ? '<li><b>Bettel</b>: Der Spieler derf koan einzigen Stich macha. Koa Trumpf; Sau, Kini, Ober, Unter, Zehner, Neuner, Achter, Siebener.</li>' : ''}
<li><b>Wenz</b>: Nur de vier Unter san Trumpf. Ober ghern in ihre Farb (zwischen Kini und Neuner).</li>
${S.geier ? '<li><b>Geier</b>: Wie da Wenz, nur mit de Ober ois Trumpf.</li>' : ''}
${S.farbwenz ? '<li><b>Farbwenz</b>: De Unter plus a Farb san Trumpf.</li>' : ''}
<li><b>Farbsolo</b>: Ober, Unter und de ogsagte Farb san Trumpf. Oaner gega drei.</li>
<li><b>Tout</b>: A Solo, bei dem da Spieler alle Stiche macha muass. Zählt doppelt.</li>
<li><b>Sie</b>: Wer alle vier Ober und Unter hod, legt auf und gwinnt – zählt vierfach.</li>
</ul>
<p>Wolln mehrere spuin, gwinnt des höhere Spiel; bei gleichem Rang geht da Vordere vor.</p>
<h3>Zugeben</h3><p>De ausgspuite Farb muass bedient werdn – Trumpf auf Trumpf. Wer ned bedienen ko, derf stecha oder abwerfa. Es gibt koan Stichzwang.</p>
<h3>Rufsau</h3>
<ul><li>Wird de Ruffarb zum erstn Moi ausgspuit („gsuacht“), muass de Rufsau kemma.</li>
<li>De Rufsau derf ned abgschmiert werdn, solang de Farb ned gsuacht is.</li>
<li>Wer de Rufsau hod, derf de Ruffarb nur mit da Sau ausspuin – außer er hod vier oder mehr Kartn vo dera Farb (davonlaufa).</li></ul>
<h3>Klopfen, Kontra, Re</h3><p>Nach de erstn vier Kartn derf jeder klopfa. Vor'm erstn Ausspuin derf de Gegenpartei Kontra gebn, de Spielpartei drauf Re. Jedes Moi verdoppelt sich da Wert.</p>
<h3>Abrechnung</h3><p>Sauspiel ${eurPlain(S.sau)}, Solo ${eurPlain(S.solo)}. Schneider (30 Augn oder weniger) und Schwarz (koa Stich) kostn jeweils ${eurPlain(S.sau)} extra, genauso jeder Laufende ab drei (Wenz und Geier ab zwoa).</p>
${S.kurz || S.bock || S.stock ? `<h3>Hausregeln</h3><ul>${S.kurz ? "<li><b>Kurzer</b>: Gspuit werd mit 24 Kartn, ohne Achter und Siebener. Jeder kriagt sechs (drei und drei), klopft werd nach de erstn drei. A Sie gibt's ned. Augn san's weiterhin 120.</li>" : ''}${S.bock ? `<li><b>Bockrundn</b>: Nach am Re, am 60 zu 60 oder ana Sie zählen de nächstn ${BOCK_GAMES} Spiele doppelt. Kimmt dabei no oana dazu, is Doppelbock (vierfach).</li>` : ''}${S.stock ? `<li><b>Stock</b>: Werd zamgschmissn, zahlt jeder ${eurPlain(S.sau)} in Stock. De nächste Spielpartei, de gwinnt, räumt'n ab.${S.ramsch ? ' (Gilt nur ohne Ramsch.)' : ''}</li>` : ''}</ul>` : ''}
${S.ramsch ? `<h3>Ramsch</h3><p>Spuit koaner, werd gramscht: Trumpf wie im Sauspiel, jeder für si. Wer de meistn Augn hod, zahlt an jeden ${eurPlain(S.sau)}. Jungfrau (koa Stich) verdoppelt. Durchmarsch (alle Stich) gwinnt den Solopreis.</p>` : '<p>Spuit koaner, werd zamgschmissn und neu gebn.</p>'}
<p class="kreide">Du willst's richtig lerna? De Schafkopf-Schule im Menü hod Lektionen, Übungen und an Trainer.</p>${ok}`;
}

export function settingsHTML(): string {
  const cb = (k: keyof Settings, l: string) =>
    `<label for="e-${k}">${l}</label><input type="checkbox" id="e-${k}" data-k="${k}"${S[k] ? ' checked' : ''}>`;
  const sel = (k: keyof Settings, l: string, opts: [string, string][]) =>
    `<label for="e-${k}">${l}</label><select id="e-${k}" data-k="${k}">${opts.map(([v, t]) => `<option value="${v}"${S[k] === v ? ' selected' : ''}>${t}</option>`).join('')}</select>`;
  return `<h2>Einstellungen</h2><div class="einst kreide">
<h4>Tarif</h4>
<label for="e-sau">Sauspiel (Cent)</label><input type="number" id="e-sau" data-k="sau" min="1" max="1000" value="${S.sau}">
<label for="e-solo">Solo (Cent)</label><input type="number" id="e-solo" data-k="solo" min="1" max="5000" value="${S.solo}">
<h4>Spiele</h4>
${cb('ramsch', 'Ramsch, wenn koaner spuit')}${cb('geier', 'Geier erlaubt')}${cb('farbwenz', 'Farbwenz erlaubt')}${cb('bettel', 'Bettel erlaubt')}
<h4>Hausregeln</h4>
${cb('kurz', 'Kurzer (24 Kartn, ohne 7er und 8er)')}${cb('bock', 'Bockrundn (nach Re, 60:60, Sie)')}${cb('stock', 'Stock (wenn zamgschmissn werd, nur ohne Ramsch)')}
<h4>Mitspieler</h4>
${sel('staerke', 'Spielstärke', [
  ['figur', 'Wia de Figur'],
  ['anfaenger', 'Alle Anfänger'],
  ['stammtisch', 'Alle Stammtisch'],
  ['profi', 'Alle Profi'],
])}
${cb('derb', 'Derbe Sprüch')}
<h4>Lernen</h4>
${cb('trainer', 'Trainer bewertet meine Züge')}${cb('hilfe', 'Erlaubte Kartn markieren')}
<h4>Tisch</h4>
${sel('ansicht', 'Ansicht', [
  ['auto', 'Automatisch'],
  ['3d', 'Wirtshaus 3D'],
  ['klassisch', 'Klassisch'],
])}
${sel('tempo', 'Tempo', [
  ['langsam', 'langsam'],
  ['normal', 'normal'],
  ['schnell', 'schnell'],
])}
${cb('ton', 'Ton')}${cb('ambiente', 'Wirtshaus-Geräusche')}${cb('haptik', 'Vibration (Handy)')}
</div>
<div class="unten"><button class="bt grau" type="button" data-v="reset">Kontostand löschen</button><button class="bt grau" type="button" data-v="resetstats">Statistik löschen</button><button class="bt" type="button" data-v="ok">Passt</button></div>`;
}

export function applySetting(e: Event): string | null {
  const t = e.target as HTMLInputElement;
  const k = t.dataset?.k as keyof Settings | undefined;
  if (!k) return null;
  const s = S as unknown as Record<string, unknown>;
  if (t.type === 'checkbox') s[k] = t.checked;
  else if (t.type === 'number') s[k] = Math.max(1, Math.round(Number(t.value) || (DEFAULTS[k] as number)));
  else s[k] = t.value;
  saveSettings();
  return k;
}

export async function settingsDialog(onChange: (k: string) => void): Promise<void> {
  const v = await dlg(settingsHTML(), {
    onChange: e => {
      const k = applySetting(e);
      if (k) onChange(k);
    },
  });
  if (v === 'reset') resetKonto();
  if (v === 'resetstats') resetStats();
  onChange('*');
}

export interface ReasonEntry {
  seat: Seat;
  reason: string;
}

export function lastTrickHTML(R: Round | null, reasons: Map<string, ReasonEntry>): string {
  const t = R?.lastTrick;
  if (!R || !t) return `<h2>Letzter Stich</h2><p class="kreide">No koa Stich gspuit.</p>${ok}`;
  return `<h2>Letzter Stich</h2><div class="karten">${t.cards
    .map(x => {
      const why = reasons.get(x.card)?.reason;
      return `<figure><div class="card">${cardSVG(x.card)}</div><figcaption>${esc(nameOf(x.seat))}${why ? `<small>${esc(why)}</small>` : ''}</figcaption></figure>`;
    })
    .join('')}</div>
<p class="kreide">${esc(nameOf(t.winner))} ${t.winner === 0 ? 'host' : 'hod'} an Stich mit ${t.pts} Augn.</p>${ok}`;
}

export function histHTML(): string {
  const rows = KONTO.hist
    .slice(-12)
    .reverse()
    .map(
      h =>
        `<tr><td>${h.n}</td><td>${esc(h.g)}</td>${h.d.map(d => `<td class="r ${cls(d)}">${eur(d)}</td>`).join('')}</tr>`,
    )
    .join('');
  return `<h2>Kreidetafel</h2><div style="overflow-x:auto"><table><thead><tr><th>#</th><th>Spiel</th>${([0, 1, 2, 3] as Seat[]).map(s => `<th class="r">${esc(nameOf(s))}</th>`).join('')}</tr></thead>
<tbody>${rows || '<tr><td colspan="6">No nix gspuit.</td></tr>'}</tbody>
<tfoot><tr><th></th><th>Stand</th>${KONTO.bal.map(b => `<th class="r ${cls(b)}">${eurPlain(b)}</th>`).join('')}</tr></tfoot></table></div>${ok}`;
}

function sparkline(values: number[]): string {
  if (values.length < 2) return '<p class="kreide">Nach a paar Spiele siehst do deine Kurve.</p>';
  const w = 600;
  const h = 120;
  const min = Math.min(0, ...values);
  const max = Math.max(0, ...values);
  const y = (v: number) => h - 10 - ((v - min) / (max - min || 1)) * (h - 20);
  const x = (i: number) => 10 + (i / (values.length - 1)) * (w - 20);
  const pts = values.map((v, i) => `${x(i).toFixed(1)},${y(v).toFixed(1)}`).join(' ');
  const last = values[values.length - 1]!;
  return `<svg class="verlauf" viewBox="0 0 ${w} ${h}" preserveAspectRatio="none" role="img" aria-label="Kontoverlauf, aktuell ${eurPlain(last)}">
<line x1="10" x2="${w - 10}" y1="${y(0)}" y2="${y(0)}" stroke="#ffffff44" stroke-dasharray="4 4"/>
<polyline points="${pts}" fill="none" stroke="${last >= 0 ? '#8dffb0' : '#ff9d9d'}" stroke-width="3" stroke-linejoin="round" vector-effect="non-scaling-stroke"/></svg>`;
}

export function statsHTML(): string {
  const s = STATS;
  const bar = (label: string, x: { played: number; won: number }) =>
    `<span>${esc(label)}</span><span class="b"><i style="width:${(winRate(x) * 100).toFixed(0)}%"></i></span><span>${x.played ? Math.round(winRate(x) * 100) + ' %' : '–'} <small>(${x.played})</small></span>`;
  const t = s.trainer;
  const tot = t.gut + t.ok + t.fehler;
  const declared = Object.entries(s.declared).sort((a, b) => b[1].played - a[1].played);
  return `<h2>Statistik</h2>
<div class="kacheln">
<div class="kachel"><b>${s.games}</b>Spiele</div>
<div class="kachel"><b>${eurPlain(KONTO.bal[0]!)}</b>Kontostand</div>${(s.turniere ?? []).length ? `<div class="kachel"><b>${Math.min(...s.turniere!.map(x => x.place))}.</b>Bester Turnierplatz</div>` : ''}
<div class="kachel"><b>${eurPlain(s.bestWin)}</b>bester Gwinn</div>
<div class="kachel"><b>${tot ? Math.round((t.gut / tot) * 100) + ' %' : '–'}</b>gute Züge (Trainer)</div>
</div>
<h3>Kontoverlauf</h3>${sparkline(s.balance)}
<h3>Gewonnen nach Rolle</h3><div class="balken">${bar('Spieler', s.roles.spieler)}${bar('Partner', s.roles.partner)}${bar('Gegner', s.roles.gegner)}${bar('Ramsch (ned zahlt)', s.roles.ramsch)}</div>
${declared.length ? `<h3>Deine Spiele</h3><div class="balken">${declared.map(([k, v]) => bar(k, v)).join('')}</div>` : ''}
${tot ? `<h3>Trainer</h3><p class="kreide">${t.gut} guad · ${t.ok} geht so · ${t.fehler} Fehler${s.bids.gut + s.bids.ok + s.bids.fehler ? ` – Ansagen: ${s.bids.gut} richtig eingschätzt, ${s.bids.ok + s.bids.fehler} danebn` : ''}</p>` : '<p class="kreide">Schalt in de Einstellungen den Trainer ei, dann siehst do, wia guad deine Züge san.</p>'}
<h3>Höhepunkte</h3><p class="kreide">Schneider: ${s.highlights.schneider} · Schwarz: ${s.highlights.schwarz} · Tout: ${s.highlights.tout} · Sie: ${s.highlights.sie} · Durchmarsch: ${s.highlights.durchmarsch}</p>${ok}`;
}

/** Pick three regulars for the table. Resolves with the chosen ids (or the old ones on cancel). */
export async function stammtischDialog(): Promise<string[]> {
  let sel = S.table.slice();
  const render = () =>
    ROSTER.map(
      c => `<button type="button" class="figur" data-f="${c.id}" aria-pressed="${sel.includes(c.id)}">
<div class="bild">${portrait(c.look, sel.includes(c.id) ? 'happy' : 'neutral')}</div>
<div><b>${esc(c.name)}</b>, ${esc(c.title)}<br><span class="tag">${c.age} Jahr</span> <span class="tag">${STRENGTH_LABEL[c.strength]}</span><br>${esc(c.bio)}</div>
<div class="stil">${esc(c.style)}</div></button>`,
    ).join('');
  const html = `<h2>Da Stammtisch</h2><p class="kreide">Such dir drei Mitspieler aus. <span id="anzahl"></span></p><div class="stammtisch" id="figuren">${render()}</div>
<div class="unten"><button class="bt grau" type="button" data-v="zu">Abbrechen</button><button class="bt" type="button" data-v="ok" id="st-ok">Hock ma uns hi!</button></div>`;
  const update = () => {
    $('#figuren').innerHTML = render();
    $('#anzahl').textContent = sel.length === 3 ? '' : `(${sel.length} von 3)`;
    ($('#st-ok') as HTMLButtonElement).disabled = sel.length !== 3;
  };
  const v = await dlg(html, {
    wide: true,
    onClick: t => {
      const f = t.closest<HTMLElement>('[data-f]');
      if (!f) return false;
      const id = f.dataset.f!;
      if (sel.includes(id)) sel = sel.filter(x => x !== id);
      else if (sel.length < 3) sel.push(id);
      else sel = [...sel.slice(1), id];
      update();
      return true;
    },
  });
  if (v === 'ok' && sel.length === 3) {
    S.table = sel;
    saveSettings();
  }
  return S.table;
}

/** `tour`: a short description of a running tournament, which the play button then continues. */
export function menuHTML(inGame: boolean, tour?: string, resumed = false, replay = false): string {
  const names = S.table.map(id => byId(id).name).join(', ');
  return `<h2>${inGame ? 'Menü' : "Griaß di im Gold'nen Ochsn!"}</h2>
${inGame ? '' : `<div class="start-karten">${(['EO', 'GO', 'HO', 'SO', 'HA'] as const).map((c, i) => `<div class="card" style="--r:${(i - 2) * 9}deg">${cardSVG(c)}</div>`).join('')}</div>`}
<div class="menue">
<button class="bt" type="button" data-v="spielen">${inGame || resumed ? 'Weiterspuin' : "Pack ma's!"}<small>${tour ? esc(tour) : resumed ? 'Dei Spiel von vorhin geht weiter' : `Am Stammtisch mit ${esc(names)}`}</small></button>
<button class="bt gruen" type="button" data-v="schule">Schafkopf-Schule<small>Lektionen, Übungen, Trainer</small></button>
<button class="bt blau" type="button" data-v="online">Mit Freind spuin<small>Tisch aufmacha, Link schicka – online</small></button>
<button class="bt rot" type="button" data-v="turnier">Preisschafkopf<small>${tour ? 'Rangliste, Turnier aufgebn' : 'Turnier mit 24 Leit um Punkte und Preise'}</small></button>
${replay ? '<button class="bt grau" type="button" data-v="replay">Letztes Spiel oschaun<small>Zug für Zug, mit offene Kartn</small></button>' : ''}
<button class="bt grau" type="button" data-v="stammtisch">Stammtisch wählen<small>Sechs Originale zur Auswahl</small></button>
<button class="bt grau" type="button" data-v="statistik">Statistik<small>Gewinnquoten und Lernkurve</small></button>
<button class="bt grau" type="button" data-v="einst">Einstellungen<small>Tarif, Spiele, Trainer, Ton</small></button>
<button class="bt grau" type="button" data-v="regeln">Regeln<small>Ois Wichtige auf oan Blick</small></button>
</div>${weisheit()}`;
}
