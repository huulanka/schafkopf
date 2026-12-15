/**
 * Stammtisch wisdom: rules of thumb as they are passed on at the table.
 * The Wirt quotes them in the trainer, characters drop them between games.
 * Each one comes with a plain explanation for learners.
 */
export interface Saying {
  text: string;
  meaning: string;
}

export const SAYINGS: Saying[] = [
  {
    text: 'Da Spieler spuit Trumpf, da Gegner spuit Farb.',
    meaning: 'Die Spielpartei zieht Trümpfe, die Gegner spielen Farben an, damit der Spieler stechen muss.',
  },
  {
    text: "Wer d'Sau ned suacht, is selber oane.",
    meaning: 'Als Gegner im Sauspiel die Ruffarbe anspielen – dann muss der Partner sich zeigen.',
  },
  {
    text: 'Kurz ospuin, lang schmiern.',
    meaning: 'Spiel kurze Farben an, damit du bald frei bist und stechen kannst.',
  },
  {
    text: 'A Sau alloa is no koa Spui.',
    meaning: 'Ohne Trümpfe helfen dir auch Säue nicht – zum Spielen brauchst du Trumpf.',
  },
  {
    text: 'Wer schmiert, der hod.',
    meaning: 'Wenn der Partner den Stich sicher hat, legst du Augen dazu (Sau oder Zehner).',
  },
  {
    text: 'Kontra gibt ma mit Trumpf, ned mit Hoffnung.',
    meaning: 'Kontra nur mit einer Hand, die dem Spieler weh tut – sonst verdoppelst du deinen eigenen Verlust.',
  },
  {
    text: 'Da Vordere hod as Recht.',
    meaning: 'Bei gleich hohen Spielen gewinnt der Spieler, der näher an der Vorhand sitzt.',
  },
  {
    text: 'Wer zählt, gwinnt.',
    meaning: 'Merk dir, welche Trümpfe und Säue schon gefallen sind – dann weißt du, was noch draußen ist.',
  },
  {
    text: 'Im Ramsch is da Gscheidere der, der nix kriagt.',
    meaning: 'Beim Ramsch willst du möglichst wenige Augen – große Karten früh loswerden.',
  },
  {
    text: "Mit oan Ober gehst ned auf d'Jagd.",
    meaning: 'Für ein Sauspiel brauchst du meist vier Trümpfe, darunter zwei Ober oder Unter.',
  },
  {
    text: "Schelln-Sau, de Hundsgfickte – de is nia do, wo ma s' braucht.",
    meaning: 'Die Schellen-Sau hat den derbsten Spitznamen am Tisch. Gerufen wird sie wie jede andere.',
  },
  {
    text: 'Ober sticht Unter, Unter sticht Sau.',
    meaning: 'Im Sauspiel und Solo: Ober vor Unter vor der Trumpffarbe.',
  },
  { text: 'Erst de Trümpf, dann de Säu.', meaning: 'Als Solospieler erst Trumpf ziehen, dann sind deine Säue sicher.' },
  {
    text: 'Der Neuner is a Spatz, und Spatzn fangt ma koa Sau.',
    meaning: 'Kleine Karten (7, 8, 9) haben keine Augen und machen selten Stiche.',
  },
  {
    text: 'Beim Schneider werd ned gjammert, do werd zahlt.',
    meaning: 'Unter 31 Augen ist man „Schneider“ und zahlt einen Tarif extra.',
  },
  {
    text: 'Drei Laufende san a Vermögen.',
    meaning: 'Hat eine Partei die höchsten Trümpfe lückenlos (ab drei), kostet jeder einen Tarif extra.',
  },
  {
    text: 'A Spiel is erst aus, wenn de letzte Kartn liegt.',
    meaning: 'Auch mit 50 Augen nach sechs Stichen kann noch alles kippen – nicht aufgeben.',
  },
  { text: 'Wer klopft, muass aa zahln kenna.', meaning: 'Klopfen verdoppelt alles – auch deinen Verlust.' },
  {
    text: 'Da Partner is nur so guad, wia ma eam vertraut.',
    meaning: 'Im Sauspiel erst schmieren, wenn klar ist, wer zu dir gehört.',
  },
  { text: "Beim Kartln und beim Saufa lernt ma d'Leit kenna.", meaning: 'Kein Tipp – nur die Wahrheit.' },
];
