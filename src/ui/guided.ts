import { type Card, type Seat, type Suit, SEATS, driveDeal, roundFromView, sortHand, cardName } from '../engine';
import { heuristicPlay } from '../ai';
import { cardSVG } from '../art/cards';
import {
  CALLABLE,
  type Callable,
  type Topic,
  advise,
  assessPlay,
  callCheck,
  guidedTable,
  partnerNews,
  recapOf,
  resultOf,
} from '../training';
import { $, esc, richText, sleep } from './dom';
import { type DealShow, clearTable, live, present } from './game';
import { cancelPlay, humanPlay } from './input';
import { dlg } from './dialogs';
import { logReason, nameOf, renderHand, renderSeats, seatTable } from './table';
import { hideWirt, tellWirt } from './wirt';

/**
 * The guided first game at the real table: open cards, a scripted deal, and the Wirt explains every step. It does
 * not touch the balance, the statistics or a stored deal.
 */

class Quit extends Error {}

/** `schule` / `spielen` / `nochmal`: what the player wants next. */
export type AfterGuided = 'schule' | 'spielen' | 'nochmal';

const cards = (c: string) => `<span class="card">${cardSVG(c as Card)}</span>`;

/** Opens with the four suits, the points and the goal; three short steps, each closed by the player. */
const INTRO = [
  {
    title: 'Servus! I bin da Wirt.',
    text: 'Wir spielen jetzt zusammen ein echtes Spiel, und ich erkläre dir jeden Schritt. Alle Karten liegen offen. Um Geld geht es nicht, und falsch machen kannst du nichts.',
  },
  {
    title: 'Dein Blatt',
    text: 'Unten siehst du deine acht Karten. Es gibt vier Farben: Eichel [[EA]] Gras [[GA]] Herz [[HA]] Schelln [[SA]] Reihum legt jeder eine Karte. Diese vier Karten sind ein **Stich**, und die höchste gewinnt ihn.',
  },
  {
    title: 'Trumpf',
    text: 'Manche Karten stechen alle anderen: die **Trümpfe**. Ganz oben stehen die Ober [[EO,GO,HO,SO]] danach die Unter [[EU,GU,HU,SU]] und dann alle Herz. Deine Trümpfe stehen links in der Hand.',
  },
  {
    title: 'Darum geht’s',
    text: 'In den Stichen zählen die **Augen**: Sau 11, Zehner 10, Kini 4, Ober 3, Unter 2, alles andere 0. Zusammen sind es 120. Wer das Spiel ansagt, braucht mit seinem Partner **61**.',
  },
];

function showOpen(hands: Card[][] | null, partner: Seat | null = null): void {
  const el = $('#offen');
  el.classList.toggle('an', !!hands);
  document.body.classList.toggle('gefuehrt', !!hands);
  if (!hands) return void (el.innerHTML = '');
  el.innerHTML =
    '<h3>Offene Karten</h3>' +
    ([1, 2, 3] as Seat[])
      .map(
        s =>
          `<div class="reihe"><b>${esc(nameOf(s))}${s === partner ? '<small>dein Partner</small>' : ''}</b><span class="mini">${sortHand(
            hands[s]!,
          )
            .map(c => `<span class="card" role="img" aria-label="${esc(cardName(c))}">${cardSVG(c)}</span>`)
            .join('')}</span></div>`,
      )
      .join('');
}

/** Plays the guided game. Resolves with what to do next. */
export async function guidedGame(): Promise<AfterGuided> {
  const T = guidedTable();
  seatTable();
  renderSeats();
  clearTable();
  let quit: (e: Quit) => void = () => {};
  const left = new Promise<never>((_, rej) => (quit = rej));
  left.catch(() => {});
  /** Every wait of the player can be cut short by "Beenden". */
  const orQuit = <X>(p: Promise<X>): Promise<X> => Promise.race([p, left]);
  const tell = (title: string, text: string, ...buttons: [string, string][]) =>
    orQuit(tellWirt(title, richText(text, cards), { buttons, quit: () => quit(new Quit()) }));

  const look = () => {
    live.V = T.viewFor(0);
    live.R = roundFromView(live.V);
    const R = T.round;
    if (R) showOpen(R.hands, R.game ? R.partner : null);
  };
  const seen = new Set<Topic>();
  const st: DealShow = { paid: null, zam: false };

  const call = async (): Promise<Suit> => {
    const hand = T.round!.hands[0]!;
    let text =
      'Du hast viele Trümpfe, also sagen wir ein **Sauspiel** an. Dafür rufst du eine Sau, und wer sie hat, wird dein Partner. Welche passt? Du darfst sie **nicht selbst** haben, brauchst aber **eine andere Karte dieser Farbe**.';
    for (;;) {
      const s = (await tell(
        'Welche Sau rufst du?',
        text,
        ...CALLABLE.map((c): [string, string] => [c, cardName(`${c}A`)]),
      )) as Callable;
      const r = callCheck(hand, s);
      if (r.ok) {
        await tell('Passt!', r.text, ['next', 'Ansagen']);
        return s;
      }
      text = r.text + ' Probier eine andere.';
    }
  };

  const play = async (): Promise<Card> => {
    const R = T.round!;
    const own = T.roundFor(0);
    const a = advise(R, own, seen, nameOf);
    a.topics.forEach(t => seen.add(t));
    const hint = a.hint ? `\n\n**Mein Vorschlag: ${cardName(a.hint.card)}.** ${a.hint.reason}` : '';
    const text = a.text + hint;
    for (;;) {
      void tell(`Stich ${R.tricks.length + 1} von 8`, text);
      const m = await orQuit(humanPlay(live.R!, false));
      const g = assessPlay(own, 0, m.c);
      if (g?.grade !== 'fehler' || m.c === a.hint?.card) return m.c;
      renderHand(live.R!, false);
      const v = await tell(
        'Magst noch mal überlegen?',
        g.text.replace('Des war nix. ', ''),
        ['n', 'Andere Karte'],
        ['y', 'Trotzdem spielen'],
      );
      if (v === 'y') return m.c;
    }
  };

  try {
    await driveDeal(
      T,
      async (s, phase) => {
        if (phase === 'bid') {
          if (s !== 0) return { type: 'bid', seat: s, game: null };
          for (const i of INTRO) await tell(i.title, i.text, ['next', 'Weiter']);
          return { type: 'bid', seat: 0, game: { type: 'sau', suit: await call() } };
        }
        if (phase !== 'play') return { type: phase, seat: s, yes: false };
        if (s === 0) return { type: 'play', seat: 0, card: await play() };
        await orQuit(sleep(700));
        const d = heuristicPlay(T.roundFor(s), s);
        logReason(s, cardName(d.value), d.reason);
        return { type: 'play', seat: s, card: d.value };
      },
      {
        show: async ev => {
          await orQuit(present(ev, look, st));
          const R = T.round!;
          if (ev.some(e => e.type === 'trick') && !R.done) {
            const news = partnerNews(R, nameOf);
            await tell(`Stich ${R.tricks.length}`, recapOf(R.lastTrick!, R, nameOf) + (news && `\n\n${news}`), [
              'next',
              'Weiter',
            ]);
          }
          if (ev.some(e => e.type === 'game')) {
            await tell(
              'Dein Partner',
              `Weil die Karten offen liegen, siehst du es schon: **${nameOf(R.partner!)}** hat die ${cardName(`${R.game!.suit}A` as Card)} und spielt mit dir. Im echten Spiel bleibt das geheim, bis die Sau fällt.`,
              ['next', 'Los geht’s'],
            );
          }
        },
      },
    );
    hideWirt();
    const R = T.round!;
    const r = resultOf(R, nameOf);
    const taken = SEATS.map(
      s =>
        `<tr><td>${esc(nameOf(s))}${s !== 0 && s === R.partner ? ' (Partner)' : ''}</td><td class="r">${R.won[s]}</td><td class="r">${R.taken[s]}</td></tr>`,
    ).join('');
    const v = await dlg(
      `<h2>${r.won ? 'Gwonna!' : 'Knapp vorbei!'}</h2><p class="kreide">${esc(recapOf(R.lastTrick!, R, nameOf))}</p><p>${esc(r.text)}</p>
<table><thead><tr><th></th><th class="r">Stiche</th><th class="r">Augen</th></tr></thead><tbody>${taken}</tbody></table>
<p class="kreide">Das war ein ganzes Sauspiel. In der Schule übst du die Grundlagen, am Stammtisch hilft dir der Trainer nach jedem Zug.</p>
<div class="unten"><button class="bt grau" type="button" data-v="nochmal">Noch mal</button><button class="bt grau" type="button" data-v="spielen">An den Stammtisch</button><button class="bt" type="button" data-v="schule">Weiter in die Schule</button></div>`,
    );
    return v === 'nochmal' || v === 'schule' ? v : 'spielen';
  } catch (e) {
    if (!(e instanceof Quit)) throw e;
    return 'spielen';
  } finally {
    cancelPlay();
    hideWirt();
    showOpen(null);
    clearTable();
    live.R = live.V = null;
  }
}

/** „Kennst di aus mit Schafkopf?“ – asked once, at the very first start. */
export async function askFirstTime(): Promise<'neu' | 'schule' | 'kann'> {
  const v = await dlg(
    `<h2>Kennst di aus mit Schafkopf?</h2><p class="kreide">Sag’s mir, dann fangen wir an der richtigen Stelle an.</p>
<div class="menue"><button class="bt gruen" type="button" data-v="neu">Na, no nia gspuit<small>Ein geführtes erstes Spiel, mit offenen Karten</small></button>
<button class="bt" type="button" data-v="schule">A bissl, is lang her<small>In die Schafkopf-Schule zum Auffrischen</small></button>
<button class="bt blau" type="button" data-v="kann">Freilich!<small>Gleich ins Menü</small></button></div>`,
  );
  return v === 'neu' || v === 'schule' ? v : 'kann';
}
