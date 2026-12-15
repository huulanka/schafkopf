/** Little exchanges between two regulars, played between games when both sit at the table. */
export interface Banter {
  a: string;
  b: string;
  lines: [string, string];
  derb?: boolean;
}

export const BANTER: Banter[] = [
  {
    a: 'sepp',
    b: 'kevin',
    lines: ['Da Preiß hod scho wieder gwunna. Des Land geht unter.', 'Ich bin aus Berlin, nicht aus Preußen, Sepp!'],
  },
  { a: 'sepp', b: 'kevin', lines: ['Kevin, sag amoi "Oachkatzlschwoaf".', 'Eichhörnchen… schwof? Ach, lass mich.'] },
  { a: 'sepp', b: 'kevin', lines: ['Saupreiß, damischer!', 'Danke! Ist das ein Kompliment?'], derb: true },
  {
    a: 'sepp',
    b: 'dokta',
    lines: [
      'Dokta, wann zahlst denn du amoi a Runde?',
      'Ich habe Fixkosten, Sepp. Der Porsche least sich nicht selbst.',
    ],
  },
  {
    a: 'sepp',
    b: 'dokta',
    lines: ['Bei dir zahl i ned amoi für a Füllung.', 'Bei Ihren Zähnen lohnt sich das auch nicht mehr.'],
    derb: true,
  },
  {
    a: 'dokta',
    b: 'wastl',
    lines: [
      'Wastl, riechen Sie das auch? Ach, das sind Sie.',
      'Des is da Geruch von ehrlicher Arbeit, Dokta. Kennst ned, gell?',
    ],
  },
  { a: 'wastl', b: 'dokta', lines: ['Dokta, wia vui PS hod dei Porsche?', '450. Und Ihr Traktor?'] },
  {
    a: 'resi',
    b: 'pfarrer',
    lines: ['Hochwürden, Sie ham scho wieder vier Hoibe.', 'Das Blut Christi wird halt auch nicht weniger, Resi.'],
  },
  {
    a: 'pfarrer',
    b: 'resi',
    lines: ["Resi, kimmst am Sonntag wieder in d'Kirch?", 'Wenn Sie am Freitag wieder zahln, Hochwürden.'],
  },
  {
    a: 'resi',
    b: 'sepp',
    lines: ['Sepp, dei Deckel is länger ois de Speisekartn.', "Schreib's auf, Resi. Wia seit fuchzg Jahr."],
  },
  { a: 'resi', b: 'wastl', lines: ['Wastl, du riechst wieder nach Kuahstoi.', 'Des is Parfüm, Resi. Eau de Gülle.'] },
  {
    a: 'kevin',
    b: 'pfarrer',
    lines: ['Herr Pfarrer, ist Kartenspielen eigentlich Sünde?', 'Nur wenn ma verliert, mei Sohn.'],
  },
  { a: 'pfarrer', b: 'kevin', lines: ['Kevin, bist du überhaupt getauft?', 'Ich bin… achtsam. Zählt das?'] },
  { a: 'wastl', b: 'kevin', lines: ['Kevin, warst scho amoi in am Stall?', 'Ja, im Streichelzoo in Neukölln!'] },
  { a: 'dokta', b: 'sepp', lines: ['Sepp, wissen Sie, dass Bier Karies fördert?', 'Und Zahnärzt fördern Armut.'] },
  {
    a: 'sepp',
    b: 'pfarrer',
    lines: ["Hochwürden, betn S' für mei Blatt?", "Für dei Blatt is beten z'spät, Sepp."],
    derb: true,
  },
];
