import type { GameType } from '../engine';
import type { QuizKind } from './quiz';

/**
 * The guided course ("Schafkopf-Schule"). Each lesson is a short read plus an exercise round.
 * In the text, `[[EO]]` renders a card and `[[EO,GO,HO]]` a small fan of cards.
 */
export interface Lesson {
  id: string;
  title: string;
  /** One-line teaser for the overview. */
  teaser: string;
  sections: { heading: string; body: string }[];
  /** Exercise kinds for the quiz at the end; questions are drawn round-robin. */
  quiz: QuizKind[];
  /** Games the trump/trick questions use (default: all). */
  games?: GameType[];
  questions: number;
  /** Optional practice game after the lesson. */
  practice?: boolean;
}

export const LESSONS: Lesson[] = [
  {
    id: 'stich',
    title: 'Einstieg 1 · Was ist ein Stich?',
    teaser: 'Für alle, die noch nie Karten gespielt haben.',
    sections: [
      {
        heading: 'Eine Karte von jedem',
        body: 'Einer spielt eine Karte aus, die anderen legen reihum je eine dazu. Diese vier Karten sind ein **Stich**. Wer die höchste Karte gelegt hat, bekommt ihn und spielt die nächste Karte aus.',
      },
      {
        heading: 'Die erste Karte bestimmt die Farbe',
        body: 'Liegt zuerst eine Gras-Karte [[G9]] auf dem Tisch, müssen alle Gras zugeben, solange sie Gras haben. Das heißt **bedienen**. Wer kein Gras hat, darf eine andere Karte legen.',
      },
      {
        heading: 'Wer ist höher?',
        body: 'In einer Farbe gilt von oben nach unten: [[GA,G10,GK,G9,G8,G7]] Achtung: Der Zehner ist höher als der Kini. Eine Karte in einer anderen Farbe gewinnt nie, auch keine Sau. Nur Trumpf kann das, und der kommt im zweiten Einstieg.',
      },
    ],
    quiz: ['einfach', 'zugeben'],
    questions: 6,
  },
  {
    id: 'stechen',
    title: 'Einstieg 2 · Was Trumpf bedeutet',
    teaser: 'Karten, die alle anderen stechen.',
    sections: [
      {
        heading: 'Stärker als jede Farbe',
        body: 'Ein **Trumpf** schlägt jede Karte, die kein Trumpf ist. Der Herz-Siebener [[H7]] gewinnt also gegen die Eichel-Sau [[EA]]. Das heißt **stechen**. Es geht nur, wenn du die ausgespielte Farbe nicht hast.',
      },
      {
        heading: 'Welche Karten sind das?',
        body: 'Im normalen Spiel, dem Sauspiel, sind es alle **Ober**, alle **Unter** und alle **Herz**. Einen Ober erkennst du am Zeichen oben [[EO]], einen Unter am Zeichen weiter unten [[EU]].',
      },
      {
        heading: 'Zwei gegen zwei',
        body: 'Im Sauspiel spielen zwei gegen zwei. Gezählt werden nicht die Stiche, sondern die **Augen** auf den Karten. Liegt dein Partner vorn, leg ihm eine Karte mit vielen Augen dazu.',
      },
    ],
    quiz: ['trumpf', 'stich'],
    games: ['sau'],
    questions: 6,
  },
  {
    id: 'blatt',
    title: '1 · Das Blatt und die Augen',
    teaser: '32 Karten, vier Farben, 120 Augen.',
    sections: [
      {
        heading: 'Vier Farben',
        body: 'Gespielt wird mit dem bayerischen Blatt: **Eichel** [[EA]], **Gras** [[GA]], **Herz** [[HA]] und **Schelln** [[SA]]. Jede Farbe hat acht Karten: Sau (Ass), Zehner, Kini (König), Ober, Unter, Neuner, Achter, Siebener.',
      },
      {
        heading: 'Augen zählen',
        body: 'Die Karten haben Punkte, die „Augen“: **Sau 11**, **Zehner 10**, **Kini 4**, **Ober 3**, **Unter 2**, Neuner, Achter, Siebener **0**. Zusammen sind es **120 Augen**. Wer mit seiner Partei **mindestens 61** hat, gewinnt.',
      },
      {
        heading: 'Der Ablauf',
        body: 'Vier Spieler, jeder bekommt acht Karten (erst vier, dann noch mal vier). Reihum spielt jeder eine Karte, die höchste gewinnt den **Stich** und spielt als Nächstes aus. Nach acht Stichen werden die Augen gezählt.',
      },
    ],
    quiz: ['augen'],
    questions: 5,
  },
  {
    id: 'trumpf',
    title: '2 · Trumpf im Sauspiel',
    teaser: 'Ober, Unter, Herz – in dieser Reihenfolge.',
    sections: [
      {
        heading: '14 Trümpfe',
        body: 'Im Sauspiel (dem häufigsten Spiel) sind **alle Ober, alle Unter und alle Herz** Trumpf. Ganz oben steht der Eichel-Ober, „der Alte“.',
      },
      {
        heading: 'Die Reihenfolge',
        body: 'Ober: [[EO,GO,HO,SO]] dann Unter: [[EU,GU,HU,SU]] dann Herz: [[HA,H10,HK,H9,H8,H7]] Die Farbreihenfolge Eichel – Gras – Herz – Schelln gilt bei Obern und Untern.',
      },
      {
        heading: 'Ober und Unter haben keine Farbe',
        body: 'Der Gras-Ober [[GO]] zählt **nicht** als Gras, sondern als Trumpf. In den Farben bleiben also nur Sau, Zehner, Kini, Neuner, Achter, Siebener – der Zehner ist dabei höher als der Kini!',
      },
    ],
    quiz: ['trumpf', 'trumpfzahl'],
    games: ['sau'],
    questions: 6,
  },
  {
    id: 'bedienen',
    title: '3 · Bedienen und Stechen',
    teaser: 'Farbe bedienen, Trumpf auf Trumpf.',
    sections: [
      {
        heading: 'Farbzwang',
        body: 'Wer ausspielt, bestimmt die Farbe. Alle anderen **müssen bedienen**, also dieselbe Farbe zugeben – wird Trumpf ausgespielt, muss Trumpf kommen.',
      },
      {
        heading: 'Stechen oder abwerfen',
        body: 'Hast du die Farbe nicht, darfst du **stechen** (Trumpf spielen) oder eine beliebige Karte **abwerfen**. Einen Stichzwang gibt es nicht: Du musst nicht höher gehen.',
      },
      {
        heading: 'Wer gewinnt den Stich?',
        body: 'Liegt Trumpf im Stich, gewinnt der höchste Trumpf. Sonst gewinnt die höchste Karte der ausgespielten Farbe – eine fremde Farbe gewinnt nie.',
      },
    ],
    quiz: ['bedienen', 'stich'],
    questions: 6,
  },
  {
    id: 'sauspiel',
    title: '4 · Das Sauspiel und die Rufsau',
    teaser: 'Zwei gegen zwei – mit einem geheimen Partner.',
    sections: [
      {
        heading: 'Eine Sau rufen',
        body: 'Wer ein Sauspiel ansagt, ruft eine Sau – Eichel („die Alte“), Gras („die Blaue“) oder Schelln. Wer diese Sau hat, ist sein Partner, verrät es aber nicht. Herz kann man nicht rufen, die eigene Sau auch nicht, und von der gerufenen Farbe musst du selbst eine Karte haben.',
      },
      {
        heading: 'Die Rufsau-Regeln',
        body: '1. Wird die gerufene Farbe zum ersten Mal ausgespielt („gesucht“), **muss** die Sau kommen.\n2. Die Rufsau darf **nicht abgeschmiert** werden, solange die Farbe nicht gesucht ist.\n3. Wer die Sau hat, darf die Farbe **nur mit der Sau** ausspielen – außer mit vier oder mehr Karten der Farbe („davonlaufen“).',
      },
      {
        heading: 'Taktik in einem Satz',
        body: 'Die Spielpartei zieht Trumpf, die Gegner suchen die Sau. „Da Spieler spuit Trumpf, da Gegner spuit Farb.“',
      },
    ],
    quiz: ['rufsau', 'stich'],
    games: ['sau'],
    questions: 6,
  },
  {
    id: 'solo',
    title: '5 · Solo, Wenz und Geier',
    teaser: 'Einer gegen drei.',
    sections: [
      {
        heading: 'Farbsolo',
        body: 'Ober und Unter bleiben Trumpf, aber statt Herz wird eine **Farbe deiner Wahl** Trumpf. Du spielst allein gegen alle drei – gewinnst du, zahlt jeder.',
      },
      {
        heading: 'Wenz',
        body: 'Nur die vier **Unter** sind Trumpf: [[EU,GU,HU,SU]] Die Ober sind normale Farbkarten zwischen Kini und Neuner. Gut mit vielen Untern und langen Farben mit Sau und Zehner.',
      },
      {
        heading: 'Geier',
        body: 'Wie der Wenz, nur mit den vier **Obern** als einzigen Trümpfen.',
      },
      {
        heading: 'Wer darf spielen?',
        body: 'Wollen mehrere spielen, gewinnt das höhere Spiel: Sauspiel < Wenz/Geier < Farbsolo < Tout < Sie. Bei Gleichstand hat der Vordere Recht.',
      },
    ],
    quiz: ['trumpf', 'stich'],
    games: ['solo', 'wenz', 'geier'],
    questions: 6,
  },
  {
    id: 'ansagen',
    title: '6 · Wann spiele ich?',
    teaser: 'Blatt einschätzen wie ein Profi.',
    sections: [
      {
        heading: 'Faustregeln',
        body: '**Sauspiel:** meist ab vier Trümpfen mit zwei Obern oder Untern, besser noch mit einer freien Sau oder einer freien Farbe.\n**Farbsolo:** ab sechs Trümpfen mit mehreren Obern/Untern und möglichst wenigen Farblöchern.\n**Wenz:** ab drei Untern (oder zwei mit dem Eichel-Unter) und Säuen mit Zehnern.',
      },
      {
        heading: 'Frei sein hilft',
        body: 'Hast du eine Farbe gar nicht, bist du dort „frei“ und kannst stechen, wenn sie gespielt wird. Eine einzelne Zehn („blanker Zehner“) ist dagegen gefährlich.',
      },
    ],
    quiz: ['ansage'],
    questions: 6,
    practice: true,
  },
  {
    id: 'abrechnung',
    title: '7 · Abrechnung',
    teaser: 'Schneider, Schwarz, Laufende – und was das kostet.',
    sections: [
      {
        heading: 'Grundtarif',
        body: 'Hier: **Sauspiel 10 ct**, **Solo 50 ct** (einstellbar). Im Sauspiel zahlt jeder Verlierer einem Gewinner, beim Solo zahlen alle drei an den Spieler (oder der Spieler an alle drei).',
      },
      {
        heading: 'Zuschläge',
        body: '**Schneider:** Verlierer hat 30 Augen oder weniger, +10 ct. **Schwarz:** Verlierer ohne Stich, noch mal +10 ct. **Laufende:** Hat eine Partei die höchsten Trümpfe lückenlos (ab drei, im Wenz ab zwei), kostet jeder +10 ct.',
      },
      {
        heading: 'Verdoppeln',
        body: 'Jedes **Klopfen**, **Kontra** und **Re** verdoppelt den Betrag. Tout zählt doppelt, Sie vierfach.',
      },
    ],
    quiz: ['abrechnung'],
    questions: 5,
  },
  {
    id: 'ramsch',
    title: '8 · Ramsch, Klopfen, Kontra',
    teaser: 'Wenn keiner spielt – und wenn alle frech werden.',
    sections: [
      {
        heading: 'Ramsch',
        body: 'Sagt keiner ein Spiel an, wird gerammscht: Trumpf wie im Sauspiel, jeder gegen jeden. Wer die **meisten** Augen hat, verliert. Wer keinen Stich macht („Jungfrau“), verdoppelt den Verlust des Verlierers. Macht einer alle Stiche („Durchmarsch“), gewinnt er.',
      },
      {
        heading: 'Klopfen',
        body: 'Nach den ersten vier Karten darf jeder klopfen – das verdoppelt das Spiel, egal wer es spielt. Klopf nur mit starken ersten Karten (Ober, Unter, Säue).',
      },
      {
        heading: 'Kontra und Re',
        body: 'Vor dem ersten Ausspielen darf ein Gegner „Kontra“ geben, die Spielpartei antwortet mit „Re“. Beides verdoppelt. Kontra gibt man mit Trumpf, nicht mit Hoffnung.',
      },
    ],
    quiz: ['stich', 'abrechnung', 'bedienen'],
    questions: 6,
    practice: true,
  },
];
