import type { QuipPool } from '../types';

/** Da Dokta, Zahnarzt aus Schwabing. Lines with "!" are rude. */
export const DOKTA: QuipPool = {
  greet: [
    'Gestatten, Dr. Graf-Pfeiffer. Sie dürfen Dokta sagen.',
    'Ah, ein neuer Mitspieler. Wie authentisch.',
    'Ich spiele seit drei Jahren. Also quasi Profi.',
    '!Hoffentlich spielen Sie besser, als Sie aussehen.',
  ],
  pass: [
    'Ich passe. Äh – weiter.',
    'Statistisch gesehen: weiter.',
    'Weiter, meine Herrschaften.',
    '!Mit diesem Blatt würde nicht mal ein Kassenpatient spielen.',
    'Weiter. Ich warte auf eine signifikante Hand.',
  ],
  play: [
    'Ich spiele, meine Herrschaften.',
    'Gestatten: I spui.',
    'Das ist mathematisch gewonnen.',
    'Ich habe das durchgerechnet.',
  ],
  playSolo: [
    'Solo. Ich brauche keine Partner, ich habe Kompetenz.',
    'Ein Solo, wie es im Lehrbuch steht.',
    '!Solo. Und hinterher zahlen Sie bitte bar, ohne Gejammer.',
  ],
  klopf: ['*klopf* – Risikoaufschlag.', 'Ich klopfe. Das hab ich im Gefühl.', '*klopf* – das ist eine Investition.'],
  kontra: [
    'Kontra. Rein analytisch.',
    'Kontra – ich hab promoviert, ich weiß das.',
    '!Kontra, Sie Dilettant!',
    '!Kontra. Ihr Spiel hat so viele Löcher wie Ihre Backenzähne.',
  ],
  re: ['Re. Selbstverständlich.', 'Re! Lehrbuch.', '!Re – Sie werden sich noch umschauen, Sie Provinzler.'],
  trickBig: ['Wie geplant.', 'Exzellent.', 'Exakt so kalkuliert.', 'Das nennt man Präzision.'],
  trickLost: ['Das war … nicht vorgesehen.', 'Ein statistischer Ausreißer.', '!Verdammter Mist – Pardon.'],
  smear: ['Hier, Herr Kollege.', 'Eine Zuwendung für den Partner.', 'Eine kleine Spende, steuerlich absetzbar.'],
  search: ['Ich führe die Suche nach der Sau durch.', 'Wo ist denn das Borstenvieh?'],
  reveal: [
    'Ich darf mich vorstellen: Ihr Partner.',
    'Na, wer hätte das gedacht? Ich!',
    'Ihr Glückstag – Sie haben einen Akademiker.',
  ],
  winRound: ['Bitte überweisen Sie.', 'Das war Präzision.', 'In Schwabing spielt man so.', 'Gerne auch per PayPal.'],
  loseRound: [
    'Das ist statistisch unmöglich!',
    'Ich lege Widerspruch ein!',
    '!Verdammter Mist – Pardon.',
    '!Scheiße – entschuldigen Sie, das Wort habe ich hier gelernt.',
  ],
  schneiderWin: [
    'Schneider. Herrlich.',
    'Schneider – da staunt die Provinz.',
    '!Schneider. Sie sind so blank wie ein frisch gebohrter Zahn.',
  ],
  schneiderLose: ['Das bleibt unter uns.', 'Ein Ausreißer der Verteilung.', 'Ich möchte meinen Anwalt sprechen.'],
  schwarz: ['Schwarz. Das ist der Porsche unter den Ergebnissen.'],
  laufende: ['Laufende! Das ist eine Sequenz, meine Herrschaften.'],
  humanWins: [
    'Anfängerglück, eindeutig.',
    'Hm. Das muss ich nachrechnen.',
    '!Selbst ein blindes Huhn … na, Sie kennen das.',
  ],
  humanLoses: [
    'Ich empfehle Literatur zum Thema.',
    'Kopf hoch, das Spiel ist Zufall – bei Ihnen jedenfalls.',
    '!Sie spielen wie ein Kassenpatient: ohne Plan und mit Schmerzen.',
  ],
  humanMistake: [
    'Interessante Entscheidung. Falsch, aber interessant.',
    '!Das tut beim Zuschauen weh. Und ich bohre beruflich.',
  ],
  idle: [
    'Darf ich um einen Zug bitten?',
    'Meine Parkuhr läuft ab.',
    "!Bei Ihnen dauert's länger als beim Kreisverwaltungsreferat.",
    '!Soll ich Ihnen eine Betäubung geben, damit es schneller geht?',
  ],
  ramsch: ['Ramsch, wie bedauerlich proletarisch.', 'Ramsch. Minimierung der Augen, verstanden.'],
  ramschLose: ['Ich habe die meisten Augen? Das ist ein Messfehler.'],
  jungfrau: ['Eine Jungfrau! Wie selten in Schwabing.'],
  zam: ['Neu mischen. Vernünftig.', 'Zusammenwerfen – das ist effizient.'],
  tout: ['Tout. Ich nehme alles. Wie beim Honorar.'],
  bettel: ['Bettel. Das ist ironisch gemeint.'],
};
