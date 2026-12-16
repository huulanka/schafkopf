import { type Seat, Table } from '../engine';
import { type Character, ROSTER, byId, guest } from '../characters';
import {
  type Format,
  type TournamentState,
  FORMATS,
  HUMAN,
  TOURNAMENT_RULES,
  TOURNAMENT_TARIF,
  Tournament,
  makeField,
  prizeFor,
} from '../tournament';
import { recordTournament } from '../stats/stats';
import { portrait } from '../art/portraits';
import { esc, cls } from './dom';
import { STATS, loadTour, saveStats, saveTour } from './state';
import { dlg } from './dialogs';
import { tafelHook } from './table';

/**
 * The tournament in the browser: keeps the running `Tournament` (saved after every game),
 * the table the human plays at, and the dialogs for the draw, the standings and the prize giving.
 */

const live = {
  t: null as Tournament | null,
  table: null as Table | null,
  /** Round the `table` belongs to. */
  tableRound: -1,
};

/** The person behind a field entry. */
export function personOf(id: string): Character {
  return ROSTER.some(c => c.id === id) ? byId(id) : guest(id);
}
const nameOfEntrant = (id: string): string => (id === HUMAN ? 'Du' : personOf(id).name);

/** Signed points, e.g. "+20". */
export const pts = (n: number): string => (n > 0 ? '+' : n < 0 ? '−' : '') + Math.abs(n);
export const ptsPlain = (n: number): string => (n < 0 ? '−' : '') + Math.abs(n);

export function activeTour(): Tournament | null {
  return live.t;
}

function activate(t: Tournament | null): void {
  live.t = t;
  live.table = null;
  live.tableRound = -1;
  tafelHook.html = t ? tafelHTML : null;
  saveTour(t?.s ?? null);
}

/** Resume a tournament saved before a reload. */
export function resumeTour(): void {
  const s = loadTour<TournamentState>();
  if (s?.version === 1 && s.round < s.format.rounds) activate(new Tournament(s));
}

export function startTour(format: Format): Tournament {
  const seed = Math.floor(Math.random() * 2 ** 31);
  const { field } = makeField(seed);
  const t = Tournament.create(format, field, seed);
  activate(t);
  return t;
}

/** The three people at the human's table this round. */
export function tourChars(t: Tournament): Character[] {
  return t.myTable.slice(1).map(e => personOf(e.id));
}

/** The table the human plays at; a new one for every round. */
export function tourTable(t: Tournament): Table {
  if (!live.table || live.tableRound !== t.s.round) {
    live.table = new Table({
      rules: TOURNAMENT_RULES,
      tarif: TOURNAMENT_TARIF,
      seed: Math.floor(Math.random() * 2 ** 32),
      dealer: t.s.dealer,
    });
    live.tableRound = t.s.round;
  }
  return live.table;
}

/** Points of the people at the human's table, seat by seat. */
export const tablePoints = (t: Tournament): number[] => t.s.tables[0]!.map(i => t.s.points[i]!);

/** Book a finished game of the human's table and let the other tables catch up. */
export function afterGame(t: Tournament, deltas: readonly number[], dealer: Seat): void {
  t.recordMine(deltas, dealer);
  t.playOthers();
  saveTour(t.s);
}

function tafelHTML(): string {
  const t = live.t!;
  const ps = tablePoints(t);
  const rows = t.myTable
    .map(
      (e, i) =>
        `<div class="z"><span>${esc(nameOfEntrant(e.id))}</span><span class="${cls(ps[i]!)}">${ptsPlain(ps[i]!)}</span></div>`,
    )
    .join('');
  const f = t.s.format;
  return `<h3>${esc(f.label)}</h3>${rows}<div class="z bock"><span>Platz ${t.myPlace} von ${t.s.field.length}</span></div><div class="klein">Runde ${Math.min(t.s.round + 1, f.rounds)}/${f.rounds} · Spiel ${Math.min(t.s.played[0]! + 1, f.games)}/${f.games}</div>`;
}

/** The ranking as a table; the human's row is marked and always shown. */
export function standingsHTML(t: Tournament, top = 10, prizes = false): string {
  const st = t.standings();
  const of = st.length;
  const rows = st.filter((x, k) => k < top || x.index === 0 || (prizes && x.place === of));
  return `<table class="rangliste"><thead><tr><th class="r">Platz</th><th></th><th>Name</th><th class="r">Punkte</th>${prizes ? '<th>Preis</th>' : ''}</tr></thead><tbody>${rows
    .map(x => {
      const me = x.index === 0;
      const prize = prizes ? prizeFor(x.place, of) : null;
      const face = me ? '' : `<span class="mini">${portrait(personOf(x.entrant.id).look)}</span>`;
      return `<tr class="${me ? 'ich' : ''}"><td class="r">${x.place}.</td><td>${face}</td><td>${esc(nameOfEntrant(x.entrant.id))}</td><td class="r ${cls(x.points)}">${ptsPlain(x.points)}</td>${prizes ? `<td>${prize ? esc(prize) : ''}</td>` : ''}</tr>`;
    })
    .join('')}</tbody></table>`;
}

/** Choose a format. Resolves with the new tournament, or null. */
export async function chooseFormat(): Promise<Tournament | null> {
  const v = await dlg(
    `<h2>Preisschafkopf</h2>
<p class="kreide">Im Nebenzimmer is heit Turnier: 24 Leit an sechs Tisch, gspuit werd um Punkte. Nach jeder Rund werd neu auglost, und am End gibt's an Preistisch – vom Geschenkkorb bis zum Trostpreis.</p>
<p>Gwertet werd wia beim Geld, nur in Punkten: <b>Sauspiel 20</b>, <b>Solo und Wenz 50</b>, Schneider, Schwarz und jeder Laufende <b>10</b>. Koa Ramsch, koa Klopfa – zamgschmissne Spiele zählen ned. Kontra und Re gibt's scho.</p>
<div class="menue">${FORMATS.map(
      f =>
        `<button class="bt" type="button" data-v="${f.id}">${esc(f.label)}<small>${f.rounds} Rundn à ${f.games} Spiele</small></button>`,
    ).join('')}</div>`,
    { wide: true },
  );
  const f = FORMATS.find(x => x.id === v);
  if (!f) return null;
  const t = startTour(f);
  await drawDialog(t, 'Auslosung');
  return t;
}

/** Shows where the human sits this round. */
export async function drawDialog(t: Tournament, title: string): Promise<void> {
  const people = tourChars(t);
  await dlg(
    `<h2>${esc(title)}</h2><p class="kreide">Runde ${t.s.round + 1} von ${t.s.format.rounds}: Du hockst an Tisch 1 mit …</p>
<div class="tischkarte">${people
      .map(
        c =>
          `<div><span class="bild">${portrait(c.look, 'happy')}</span><b>${esc(c.name)}</b><small>${esc(c.title)}</small></div>`,
      )
      .join('')}</div>
<div class="unten"><button class="bt" type="button" data-v="los">Auf geht's!</button></div>`,
    { wide: true },
  );
}

/** In the menu: standings of the running tournament, with the option to give up. */
export async function tourMenu(t: Tournament): Promise<void> {
  const v = await dlg(
    `<h2>${esc(t.s.format.label)}</h2><p class="kreide">Runde ${t.s.round + 1} von ${t.s.format.rounds}, Spiel ${Math.min(t.s.played[0]! + 1, t.s.format.games)} von ${t.s.format.games}. Du bist grad auf Platz ${t.myPlace}.</p>${standingsHTML(t)}
<div class="unten"><button class="bt grau" type="button" data-v="aufgeben">Turnier aufgebn</button><button class="bt" type="button" data-v="weiter">Weiterspuin</button></div>`,
    { wide: true },
  );
  if (v === 'aufgeben') activate(null);
}

/**
 * After the human's table finished a round: standings, then the next draw – or the prize giving.
 * Returns true while the tournament goes on.
 */
export async function roundEnd(t: Tournament, autoClose: (ms: number) => void): Promise<boolean> {
  t.finishOthers();
  const last = t.s.round + 1 >= t.s.format.rounds;
  if (!last) {
    autoClose(2600);
    await dlg(
      `<h2>Runde ${t.s.round + 1} is aus!</h2><p class="kreide">Zwischenstand – du bist auf Platz ${t.myPlace}. Jetzt werd umgsetzt.</p>${standingsHTML(t)}
<div class="unten"><button class="bt" type="button" data-v="weiter">Zur Auslosung</button></div>`,
      { wide: true },
    );
    t.nextRound();
    saveTour(t.s);
    live.table = null;
    autoClose(2600);
    await drawDialog(t, 'Tischwechsel');
    return true;
  }
  t.nextRound();
  const place = t.myPlace;
  const of = t.s.field.length;
  const prize = prizeFor(place, of);
  const mine = t.s.points[0]!;
  recordTournament(STATS, {
    date: new Date().toISOString().slice(0, 10),
    format: t.s.format.label,
    place,
    of,
    points: mine,
  });
  saveStats();
  const head =
    place === 1
      ? `<h2>Turniersieger!</h2><p class="kreide">Mit ${ptsPlain(mine)} Punkt host as ganze Feld higlegt. Da Wirt drahd persönlich an Tusch.</p>`
      : `<h2>Preisverleihung</h2><p class="kreide">Platz ${place} von ${of} mit ${ptsPlain(mine)} Punkt.${prize ? ` Du kriagst ${esc(prize)}.` : ' Für an Preis hod’s heit ned glangt – nächstes Moi!'}</p>`;
  autoClose(3200);
  await dlg(
    `${head}${standingsHTML(t, 8, true)}<div class="unten"><button class="bt" type="button" data-v="weiter">Zruck an Stammtisch</button></div>`,
    { wide: true },
  );
  activate(null);
  return false;
}
