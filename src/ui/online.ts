import { type Seat, type SeatView, type TableEvent, Table, roundFromView } from '../engine';
import { type Character, type Look, byId, guest as guestChar } from '../characters';
import { BroadcastTransport, Guest, Host, type OnlineModule, type SeatInfo, type Transport, randomId } from '../net';
import { portrait } from '../art/portraits';
import { $, esc, eurPlain, cls, sleep } from './dom';
import { S, PARAMS } from './state';
import { banner } from './anim';
import { dlg } from './dialogs';
import { markTurn, nameOf, renderSeats, renderTafel, say, seatWith, tafelHook } from './table';
import {
  type DealShow,
  aiFor,
  clearTable,
  humanAct,
  live,
  online,
  present,
  settlementDialog,
  settingsRules,
  showView,
} from './game';

/**
 * Online play in the browser: open a table (become its host) or join one from a link. The host runs the
 * normal game loop (`runde()` in host mode); a guest runs `guestLoop()`, which shows what the host sends
 * with the same presenter as the offline game and answers when it is its turn.
 */

// ---- profile ---------------------------------------------------------------------------------------------

interface Profile {
  name: string;
  /** Picks the figure: the look of a generated guest. */
  figur: number;
  /** Secret that gets a guest its seat back after a dropped connection. */
  token: string;
}

const PROFILE = 'schafkopf.online.v1';

function loadProfile(): Profile {
  try {
    const p = JSON.parse(localStorage.getItem(PROFILE) ?? 'null') as Profile | null;
    if (p && typeof p.name === 'string' && typeof p.figur === 'number' && /^[a-z0-9]{8,32}$/.test(p.token)) return p;
  } catch {
    /* fresh profile below */
  }
  return { name: '', figur: Math.floor(Math.random() * 1000), token: randomId(16) };
}

function saveProfile(p: Profile): void {
  try {
    localStorage.setItem(PROFILE, JSON.stringify(p));
  } catch {
    /* play on without saving */
  }
}

const lookOf = (p: Profile): Look => guestChar('figur-' + p.figur).look;

/** Name and figure for the table. Resolves null if the dialog is closed. */
async function profileDialog(title: string, go: string): Promise<Profile | null> {
  const p = loadProfile();
  const html = () => `<h2>${esc(title)}</h2>
<div class="online-ich"><span class="bild" id="online-bild">${portrait(lookOf(p))}</span>
<div><label>Wia hoaßt'n du?<br><input type="text" id="online-name" maxlength="20" value="${esc(p.name)}" placeholder="Dei Nam"></label>
<button class="bt klein grau" type="button" data-a="figur">Andere Figur</button></div></div>
<div class="unten"><button class="bt grau" type="button" data-v="zu">Na, doch ned</button><button class="bt" type="button" data-v="los">${esc(go)}</button></div>`;
  for (;;) {
    const v = await dlg(html(), {
      onClick: el => {
        if (el.closest('[data-a="figur"]')) {
          p.figur = Math.floor(Math.random() * 100000);
          $('#online-bild').innerHTML = portrait(lookOf(p));
          return true;
        }
        if (el.closest('[data-v="los"]')) p.name = $<HTMLInputElement>('#online-name').value.trim().slice(0, 20);
        return false;
      },
    });
    if (v !== 'los') return null;
    if (p.name) break;
  }
  saveProfile(p);
  return p;
}

// ---- transport -------------------------------------------------------------------------------------------

let module: Promise<OnlineModule> | null = null;

function loadModule(): Promise<OnlineModule> {
  // In development Vite serves the TypeScript source; the build ships the module next to index.html.
  const url = import.meta.env.DEV ? '/src/net/online.ts' : new URL('net/online.js', document.baseURI).href;
  return (module ??= import(/* @vite-ignore */ url) as Promise<OnlineModule>);
}

/** `?netz=lokal` keeps the table inside this browser (tabs), for tests and for trying it alone. */
const local = () => PARAMS.get('netz') === 'lokal';

async function transportFor(room: string): Promise<Transport> {
  if (local()) return new BroadcastTransport(room);
  return (await loadModule()).trysteroTransport(room);
}

export function tableLink(room: string): string {
  const u = new URL(location.href);
  u.search = local() ? '?netz=lokal' : '';
  u.hash = 'tisch=' + room;
  return u.href;
}

export function roomFromLink(): string | null {
  return /(?:^|[#&])tisch=([a-z0-9]{6,32})/.exec(location.hash)?.[1] ?? null;
}

// ---- seats and the Kreidetafel --------------------------------------------------------------------------

/** A seat as a character for the table: the Stammtisch character of an AI seat, or a person's figure. */
function asChar(info: SeatInfo): Character {
  if (info.kind === 'ai' && info.char) return byId(info.char);
  const base = guestChar('online-' + info.name);
  return {
    ...base,
    id: 'online',
    name: info.name,
    title: info.kind === 'host' ? 'hod an Tisch aufgmacht' : info.online ? 'Gast' : 'is weg – d’Figur spuit weiter',
    look: info.look ?? base.look,
    // People talk for themselves.
    quips: {},
  };
}

function seatPeople(seats: readonly SeatInfo[]): void {
  online.chars = seats.slice(1).map(asChar);
  seatWith(online.chars);
  renderSeats();
}

function onlineTafel(balances: () => number[]): void {
  tafelHook.html = () => {
    const bal = balances();
    const rows = ([0, 1, 2, 3] as Seat[])
      .map(
        i =>
          `<div class="z"><span>${esc(nameOf(i))}</span><span class="${cls(bal[i]!)}">${eurPlain(bal[i]!)}</span></div>`,
      )
      .join('');
    return `<h3>Kreidetafel</h3>${rows}<div class="klein">Online-Tisch</div>`;
  };
  renderTafel();
}

function seatList(seats: readonly SeatInfo[], me: Seat): string {
  return seats
    .map((s, i) => {
      const who = s.kind === 'ai' ? 'Stammtisch' : s.kind === 'host' ? 'Wirt' : s.online ? 'Gast' : 'weg';
      return `<li class="${s.kind}${i === me ? ' ich' : ''}"><span class="bild">${portrait(s.look ?? byId(s.char ?? 'sepp').look)}</span><b>${esc(s.name)}</b><small>${who}</small></li>`;
    })
    .join('');
}

const closeDialog = (v: string) => document.querySelector<HTMLElement>(`#dlg-box [data-v="${v}"]`)?.click();

// ---- host ------------------------------------------------------------------------------------------------

/** Opens a table: the host's profile, the link with its QR code, and a list of who has sat down. */
export async function openTable(): Promise<boolean> {
  const p = await profileDialog('Tisch aufmachen', 'Tisch aufmachen');
  if (!p) return false;
  const room = randomId(10);
  const link = tableLink(room);
  let net: Transport;
  try {
    net = await transportFor(room);
  } catch (e) {
    console.warn('online module unavailable', e);
    banner('Koa Netz', 'Da Tisch geht grad ned auf', 2400);
    return false;
  }
  const { rules, tarif } = settingsRules();
  const table = new Table({ rules, tarif, seed: Math.floor(Math.random() * 2 ** 32), dealer: 3 });
  const ai = S.table.map(byId).map(c => ({ name: c.name, char: c.id }));
  const host = new Host(net, table, { name: p.name, look: lookOf(p) }, ai, {
    fallback: async s => {
      await sleep(500);
      return aiFor(table, s).value;
    },
    changed: seats => {
      seatPeople(seats);
      const ul = document.getElementById('online-sitze');
      if (ul) ul.innerHTML = seatList(seats, 0);
    },
  });
  seatPeople(host.seats);
  const qr = local()
    ? ''
    : await loadModule().then(
        m => m.qrSvg(link),
        () => '',
      );
  const v = await dlg(
    `<h2>Dei Tisch is offa</h2>
<p class="kreide">Schick deine Leit den Link – oder lass'n vom Handy abscanna. Freie Plätz übernimmt da Stammtisch.</p>
<div class="online-link">${qr ? `<div class="qr">${qr}</div>` : ''}<div><input type="text" readonly id="online-link" value="${esc(link)}">
<button class="bt klein grau" type="button" data-a="kopiern">Link kopiern</button></div></div>
<ul class="online-sitze" id="online-sitze">${seatList(host.seats, 0)}</ul>
<div class="unten"><button class="bt grau" type="button" data-v="zu">Zuamacha</button><button class="bt" type="button" data-v="los">Anfanga</button></div>`,
    {
      wide: true,
      onClick: el => {
        if (!el.closest('[data-a="kopiern"]')) return false;
        void navigator.clipboard?.writeText(link).then(() => banner('Kopiert', 'Jetzt no schicka', 1400));
        $<HTMLInputElement>('#online-link').select();
        return true;
      },
    },
  );
  if (v !== 'los') {
    host.close();
    return false;
  }
  online.host = host;
  online.table = table;
  onlineTafel(() => table.balances);
  return true;
}

// ---- guest -----------------------------------------------------------------------------------------------

interface Update {
  events: TableEvent[];
  view: SeatView;
}

const at = {
  guest: null as Guest | null,
  queue: [] as Update[],
  wake: null as (() => void) | null,
  gone: false,
};

/** True while this browser sits at somebody else's table. */
export const isGuest = (): boolean => at.guest != null && !at.gone;

function push(u: Update): void {
  at.queue.push(u);
  at.wake?.();
}

function next(): Promise<Update | null> {
  if (at.queue.length) return Promise.resolve(at.queue.shift()!);
  if (at.gone) return Promise.resolve(null);
  return new Promise(res => {
    at.wake = () => {
      at.wake = null;
      res(at.gone ? null : at.queue.shift()!);
    };
  });
}

function goneHome(title: string, text: string): void {
  at.gone = true;
  at.guest?.leave();
  tafelHook.html = null;
  history.replaceState(null, '', location.pathname + location.search);
  banner(title, text, 3000);
  at.wake?.();
}

/** Join the table of a link: profile, connect, wait to be seated. Resolves false if it did not work out. */
export async function joinTable(room: string): Promise<boolean> {
  const p = await profileDialog('Zum Tisch', 'Hinsetzen');
  if (!p) {
    history.replaceState(null, '', location.pathname + location.search);
    return false;
  }
  let net: Transport;
  try {
    net = await transportFor(room);
  } catch (e) {
    console.warn('online module unavailable', e);
    banner('Koa Netz', 'Zum Tisch kimmst grad ned', 2400);
    return false;
  }
  at.gone = false;
  at.queue = [];
  let seated = false;
  at.guest = new Guest(
    net,
    { name: p.name, look: lookOf(p), token: p.token },
    {
      seats: seats => {
        seated = true;
        seatPeople(seats);
        const ul = document.getElementById('online-sitze');
        if (ul) ul.innerHTML = seatList(seats, 0);
        renderTafel();
      },
      update: (events, view) => {
        push({ events, view });
        closeDialog('los');
      },
      refused: reason => {
        say(0, reason, 3400);
        // Ask again with the view as it is.
        if (live.V) push({ events: [], view: live.V });
      },
      full: () => {
        goneHome('Ois bsetzt', 'Am Tisch is koa Platz mehr frei');
        closeDialog('zu');
      },
      hostLeft: () => goneHome('Da Wirt is ganga', 'Der Tisch is aufglöst'),
    },
  );
  onlineTafel(() => live.V?.balances ?? [0, 0, 0, 0]);
  const v = await dlg(
    `<h2>Am Tisch</h2><p class="kreide" id="online-warten">Suach an Tisch …</p>
<ul class="online-sitze" id="online-sitze"></ul>
<div class="unten"><button class="bt grau" type="button" data-v="zu">Wieder geh</button><button class="bt versteckt" type="button" data-v="los">Los</button></div>`,
    { wide: true },
  );
  // Waiting for the host to start: say so once the seat is ours.
  void (async () => {
    while (!seated && !at.gone) await sleep(200);
    const w = document.getElementById('online-warten');
    if (w) w.textContent = 'Du hockst. Jetzt wart ma, bis da Wirt ofangt.';
  })();
  if (v !== 'los' || at.gone) {
    if (!at.gone) goneHome('Pfiad di', 'Du bist wieder dahoam');
    return false;
  }
  return true;
}

/**
 * A guest's game: show every update as it comes (one after another, with the offline presenter and
 * settlement), and answer when it is the guest's turn. Returns when the host is gone.
 */
export async function guestLoop(): Promise<void> {
  let st: DealShow = { paid: null, zam: false };
  let first = true;
  for (;;) {
    const u = await next();
    if (!u) break;
    const refresh = () => {
      live.V = u.view;
      live.R = roundFromView(u.view);
    };
    if (u.events.some(e => e.type === 'dealt' && e.packet === 0)) {
      clearTable();
      st = { paid: null, zam: false };
    } else if (first) {
      // Joined in the middle of a deal: put it on the table as it stands.
      clearTable();
      refresh();
      showView();
    }
    first = false;
    await present(u.events, refresh, st);
    renderTafel();
    const end = u.events.find(e => e.type === 'end');
    if (end && end.type === 'end')
      await settlementDialog(end.settlement, { tarif: u.view.tarif, rules: u.view.rules, standing: u.view.balances });
    const v = u.view;
    if (at.queue.length || v.phase === 'idle' || v.turn == null) {
      markTurn(-1);
      continue;
    }
    if (v.turn !== 0) {
      if (v.phase !== 'kontra' && v.phase !== 're') markTurn(v.turn);
      continue;
    }
    if (v.phase === 'bid' || v.phase === 'play') markTurn(0);
    const a = await humanAct(v.phase);
    at.guest?.act(a);
  }
  at.guest = null;
  online.chars = [];
}
