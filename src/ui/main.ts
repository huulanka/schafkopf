import '../styles/index.css';
import { SEATS } from '../engine';
import { CARD_DEFS, cardSVG } from '../art/cards';
import { PORTRAIT_DEFS } from '../art/portraits';
import { FENSTER, GEWEIH, HERRGOTTSWINKEL } from '../art/props';
import { $, setSpeed, sleep } from './dom';
import { S, SPEED, PARAMS, firstStartDone, isFirstStart, saveSettings } from './state';
import { SND, ambience } from './sound';
import {
  setBacks,
  showPlayed,
  seatTable,
  seatWith,
  renderSeats,
  renderTafel,
  renderFilz,
  renderHand,
  say,
  charAt,
} from './table';
import { quipFor } from '../characters';
import { initHandInput, waitingForHuman } from './input';
import {
  dlg,
  rulesHTML,
  settingsDialog,
  lastTrickHTML,
  histHTML,
  statsHTML,
  stammtischDialog,
  menuHTML,
} from './dialogs';
import { replayDialog } from './replay';
import { openSchool } from './school';
import { askFirstTime, guidedGame } from './guided';
import { banner } from './anim';
import { live, runde, tipp, resumeDeal, online } from './game';
import { guestLoop, isGuest, joinTable, openTable, resumeHosting, roomFromLink } from './online';
import { disable3d, enable3d, openAtelier, wants3d } from './view3d';
import { activeTour, chooseFormat, resumeTour, tourChars, tourMenu } from './turnier';

function decorate(): void {
  $('#defs defs').innerHTML = CARD_DEFS + PORTRAIT_DEFS;
  $('#fenster').innerHTML = FENSTER;
  $('#geweih').innerHTML = GEWEIH;
  $('#herrgott').innerHTML = HERRGOTTSWINKEL;
}

function syncSettings(): void {
  setSpeed(PARAMS.get('tempo') === 'schnell' ? 0.35 : SPEED[S.tempo]);
  const ton = $('#kn-ton');
  ton.setAttribute('aria-pressed', String(S.ton));
  ton.textContent = S.ton ? 'Ton an' : 'Ton aus';
  ambience(S.ambiente);
  if (live.R && waitingForHuman()) renderHand(live.R, true);
  syncView();
}

/** Classic table or 3D tavern; switching works in the middle of a game. */
function syncView(): void {
  const asked = PARAMS.get('ansicht') ?? S.ansicht;
  const auto = asked === 'auto';
  const view = auto ? (wants3d() ? '3d' : 'klassisch') : asked;
  if (view === 'atelier') {
    if (!document.getElementById('atelier')) void openAtelier();
    return;
  }
  if (view !== '3d') {
    if (document.body.classList.contains('d3')) {
      disable3d();
      restoreTable();
    }
    return;
  }
  void enable3d(() => ({
    backs: live.R ? SEATS.map(s => live.R!.handSize(s)) : [0, 0, 0, 0],
    trick: live.R ? live.R.trick : [],
    looks: [1, 2, 3].map(s => charAt(s as 1 | 2 | 3).look),
  })).then(ok => {
    // Chosen on purpose it is worth a word; on 'auto' the classic table just stays.
    if (!ok && !auto) banner('3D geht do ned', 'Da Wirt bleibt beim klassischen Tisch', 2600);
    else for (const p of live.R?.trick ?? []) showPlayed(p.seat, p.card);
  });
}

/** Puts the current state back on the 2D table after leaving the 3D view. */
function restoreTable(): void {
  const R = live.R;
  if (!R) return;
  for (const s of [1, 2, 3] as const) setBacks(s, R.handSize(s));
  for (const p of R.trick) $('.slot' + p.seat).innerHTML = `<div class="card">${cardSVG(p.card)}</div>`;
}

let dlgBusy = false;
async function open(fn: () => Promise<unknown>): Promise<void> {
  if (dlgBusy) return;
  dlgBusy = true;
  try {
    await fn();
  } finally {
    dlgBusy = false;
  }
}

/** The main menu. Resolves when the player wants to (continue to) play. */
/** Seat the tournament table or the chosen Stammtisch, whichever is active. */
function seatCurrent(): void {
  const t = activeTour();
  if (online.host) seatWith(online.chars);
  else if (t) seatWith(tourChars(t));
  else seatTable();
  renderSeats();
  renderTafel();
}

function tourLabel(): string | undefined {
  const t = activeTour();
  if (!t) return undefined;
  return `${t.s.format.label}: Runde ${t.s.round + 1}, Platz ${t.myPlace}`;
}

/** Opens the school. Resolves when the player wants to play: a practice game or the guided first one. */
function school(inGame: boolean, view?: string): Promise<void> {
  return new Promise(res =>
    openSchool(
      () => {
        S.trainer = true;
        saveSettings();
        banner('Übungsspiel', "Da Wirt schaut dir über d'Schulter", 2200);
        res();
      },
      view,
      online.host || isGuest()
        ? null
        : () => {
            live.guided = true;
            if (inGame) banner('Geführtes Spiel', 'Es beginnt nach diesem Spiel', 2200);
            res();
          },
    ),
  );
}

/** At the very first start: who has never played gets the guided game, who is rusty the school. */
async function firstStart(): Promise<void> {
  const v = await askFirstTime();
  firstStartDone();
  if (v === 'neu') live.guided = true;
  else if (v === 'schule') await school(false);
  else await menu(false);
}

async function menu(inGame: boolean, resumed = false): Promise<void> {
  for (;;) {
    const v = await dlg(menuHTML(inGame, tourLabel(), resumed, !!live.replay), { wide: true });
    if (v === 'spielen' || v === 'zu') return;
    if (v === 'online') {
      if (isGuest()) banner('Online', 'Du bist scho an am Tisch', 2000);
      else if (await openTable()) return;
      seatCurrent();
    }
    if (v === 'turnier') {
      const t = activeTour();
      if (t) await tourMenu(t);
      else if (await chooseFormat()) {
        if (inGame) banner('Preisschafkopf', 'Nach dem Spiel geht’s ins Nebenzimmer', 2200);
        else seatCurrent();
        return;
      }
      if (!live.R) seatCurrent();
    }
    if (v === 'schule') return school(inGame);
    if (v === 'stammtisch') {
      await stammtischDialog();
      if (!live.R) seatCurrent();
    }
    if (v === 'replay' && live.replay) await replayDialog(live.replay);
    if (v === 'statistik') await dlg(statsHTML(), { wide: true });
    if (v === 'einst') await settingsDialog(syncSettings);
    if (v === 'regeln') await dlg(rulesHTML());
  }
}

/** The guided first game, as often as wanted, and then the school or the Stammtisch. */
async function guided(): Promise<void> {
  live.guided = false;
  let next = await guidedGame();
  while (next === 'nochmal') next = await guidedGame();
  seatCurrent();
  if (next === 'schule') await school(false);
}

function wireButtons(): void {
  $('#kn-menu').onclick = () => open(() => menu(true));
  $('#kn-stich').onclick = () => open(() => dlg(lastTrickHTML(live.R, live.reasons)));
  $('#kn-tipp').onclick = tipp;
  $('#kn-log').onclick = () => {
    const p = $('#protokoll');
    const on = p.classList.toggle('an');
    $('#kn-log').setAttribute('aria-pressed', String(on));
  };
  $('#kn-ton').onclick = () => {
    S.ton = !S.ton;
    saveSettings();
    syncSettings();
    if (S.ton) SND.klirr();
  };
  const hist = () => open(() => dlg(histHTML()));
  $('#tafel').onclick = hist;
  $('#tafel').onkeydown = e => {
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      hist();
    }
  };
}

function registerServiceWorker(): void {
  if ('serviceWorker' in navigator && location.protocol === 'https:')
    navigator.serviceWorker.register('sw.js').catch(() => {});
}

async function main(): Promise<void> {
  decorate();
  resumeTour();
  const resumed = resumeDeal();
  seatCurrent();
  renderFilz(null);
  initHandInput();
  wireButtons();
  syncSettings();
  registerServiceWorker();
  const view = PARAMS.get('open');
  const room = roomFromLink();
  if (room && (await joinTable(room))) {
    // A guest at somebody else's table, until the host is gone; then the normal game.
    await guestLoop();
    seatCurrent();
    await menu(false);
  } else if (!live.autoplay && !room && (await resumeHosting())) {
    // The online table this browser hosted before a reload is open again.
  } else if (live.autoplay) {
    // Demo mode shows the AI's reasoning, unless the screen is too small for it.
    if (matchMedia('(min-width: 700px)').matches) $('#protokoll').classList.add('an');
  } else if (view === 'schule' || view?.startsWith('lektion:')) {
    await school(false, view);
  } else if (view === 'stammtisch') {
    await stammtischDialog();
  } else if (view === 'statistik') {
    await dlg(statsHTML(), { wide: true });
  } else if (isFirstStart()) {
    await firstStart();
  } else {
    await menu(false, resumed);
  }
  SND.klirr();
  seatCurrent();
  const greeter = (1 + Math.floor(Math.random() * 3)) as 1 | 2 | 3;
  say(greeter, quipFor(charAt(greeter), 'greet', S.derb), 3600);
  await sleep(800);
  for (;;) {
    try {
      if (live.guided && !online.host) await guided();
      await runde();
    } catch (e) {
      console.error(e);
      banner('Hoppala', 'A Fehler – neu gebn', 2000);
      await sleep(2000);
    }
  }
}

void main();
