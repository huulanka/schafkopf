import { mulberry32, cardName, type Card } from '../engine';
import { LESSONS, type Lesson, type Question, type QuizKind, QUIZ_LABEL, makeQuestion, isCorrect } from '../training';
import { cardSVG } from '../art/cards';
import { SAYINGS } from '../characters';
import { $, esc, richText, setPaused } from './dom';
import { PROGRESS, saveProgress } from './state';
import { SND } from './sound';

/** The "Schafkopf-Schule": guided lessons, quizzes and free practice, in a full-screen overlay. */

const root = () => $('#schule');
const rng = mulberry32(Date.now() & 0xffffffff);
let onPractice: (() => void) | null = null;
let onGuided: (() => void) | null = null;

const stars = (score: number | undefined) =>
  score == null ? '☆☆☆' : score >= 0.95 ? '★★★' : score >= 0.8 ? '★★☆' : score >= 0.5 ? '★☆☆' : '☆☆☆';

function frame(title: string, body: string, back = true): void {
  root().innerHTML = `<div class="schule-kopf">${back ? '<button class="bt grau klein" type="button" data-s="uebersicht">← Übersicht</button>' : ''}<h2>${esc(title)}</h2><button class="bt klein" type="button" data-s="zu">Zum Stammtisch</button></div><div class="schule-inhalt">${body}</div>`;
  root().scrollTop = 0;
}

/** `guided` starts the guided first game; without it (online) the school does not offer it. */
export function openSchool(practice: () => void, view?: string, guided: (() => void) | null = null): void {
  onPractice = practice;
  onGuided = guided;
  setPaused(true);
  root().classList.add('an');
  root().onclick = onClick;
  if (view?.startsWith('lektion:')) showLesson(view.slice(8));
  else overview();
}

function close(): void {
  root().classList.remove('an');
  setPaused(false);
}

function overview(): void {
  const done = LESSONS.filter(l => (PROGRESS.lessons[l.id] ?? 0) >= 0.8).length;
  const w = SAYINGS[Math.floor(Math.random() * SAYINGS.length)]!;
  frame(
    'Schafkopf-Schule',
    `<p class="lesetext">Seit Jahren nimmer gspuit? Kein Problem. Kurze Lektionen mit Übungen bringen di wieder an Stammtisch – und da Wirt schaut dir danach beim Spuin über d'Schulter.</p>
${onGuided ? '<button class="bt gruen" type="button" data-s="gefuehrt">Ganz neu? Geführtes erstes Spiel</button>' : ''}
<div class="fortschritt" title="${done} von ${LESSONS.length} Lektionen"><i style="width:${(done / LESSONS.length) * 100}%"></i></div>
<div class="lektionen">${LESSONS.map(
      l =>
        `<button type="button" class="lektion ${(PROGRESS.lessons[l.id] ?? 0) >= 0.8 ? 'fertig' : ''}" data-s="lektion:${l.id}"><b>${esc(l.title)}</b><span>${esc(l.teaser)}</span><span class="sterne" aria-label="Fortschritt">${stars(PROGRESS.lessons[l.id])}</span></button>`,
    ).join('')}</div>
<h3>Freies Üben</h3><div class="uebung">${(Object.keys(QUIZ_LABEL) as QuizKind[]).map(k => `<button type="button" class="bt grau" data-s="frei:${k}">${QUIZ_LABEL[k]}</button>`).join('')}</div>
<h3>Übungsspiel</h3><p class="lesetext">Spiel a echte Rundn – da Wirt bewertet jeden Zug und erklärt, wos besser gwesn waar.</p>
<button class="bt gruen" type="button" data-s="praxis">Übungsspiel mit Trainer starten</button>
<div class="weisheit" style="margin-top:22px"><b>„${esc(w.text)}“</b>${esc(w.meaning)}</div>`,
    false,
  );
}

function showLesson(id: string): void {
  const l = LESSONS.find(x => x.id === id)!;
  frame(
    l.title,
    `<div class="lesetext">${l.sections.map(s => `<h3>${esc(s.heading)}</h3><p>${richText(s.body, c => `<span class="card">${cardSVG(c as Card)}</span>`)}</p>`).join('')}</div>
<div class="unten" style="margin-top:20px;display:flex;gap:8px;flex-wrap:wrap"><button class="bt" type="button" data-s="quiz:${l.id}">Zur Übung (${l.questions} Fragen)</button>${l.practice ? '<button class="bt gruen" type="button" data-s="praxis">Übungsspiel mit Trainer</button>' : ''}</div>`,
  );
}

interface Run {
  lesson: Lesson | null;
  kinds: QuizKind[];
  i: number;
  total: number;
  right: number;
  q: Question;
  picked: Set<string>;
  answered: boolean;
  streak: number;
}
let run: Run | null = null;

function startQuiz(lesson: Lesson | null, kinds: QuizKind[]): void {
  run = {
    lesson,
    kinds,
    i: 0,
    total: lesson ? lesson.questions : Infinity,
    right: 0,
    q: makeQuestion(kinds[0]!, rng, lesson?.games),
    picked: new Set(),
    answered: false,
    streak: 0,
  };
  renderQuestion();
}

function renderQuestion(): void {
  const r = run!;
  const q = r.q;
  const title = r.lesson ? r.lesson.title : `Freies Üben: ${QUIZ_LABEL[r.kinds[0]!]}`;
  const progress = r.lesson
    ? `<div class="fortschritt"><i style="width:${(r.i / r.total) * 100}%"></i></div><p class="kreide">Frage ${r.i + 1} von ${r.total} · ${r.right} richtig</p>`
    : `<p class="kreide">Serie: ${r.streak} richtig hintereinander · Rekord: ${PROGRESS.practiceStreak}</p>`;
  const shown = q.shown?.length
    ? `<div class="karten">${q.shown.map(s => `<figure><span class="card">${cardSVG(s.card)}</span>${s.label ? `<figcaption>${esc(s.label)}</figcaption>` : ''}</figure>`).join('')}</div>`
    : '';
  let answer = '';
  if (q.mode === 'choice')
    answer = `<div class="antworten">${q.options!.map(o => `<button type="button" class="bt" data-q="${esc(o.id)}">${esc(o.label)}</button>`).join('')}</div>`;
  else
    answer = `<div class="karten">${q.cards!.map(c => `<button type="button" class="card" data-q="${c}" aria-pressed="false" aria-label="${cardName(c)}">${cardSVG(c)}</button>`).join('')}</div>${q.mode === 'multi' ? '<button type="button" class="bt" data-s="pruefen">Prüfen</button>' : ''}`;
  frame(
    title,
    `${progress}<div class="frage">${q.context ? `<div class="kontext">${esc(q.context)}</div>` : ''}<div class="text">${esc(q.prompt)}</div>${shown}${answer}<div id="erkl"></div></div>`,
  );
}

function answer(given: string[]): void {
  const r = run!;
  if (r.answered) return;
  r.answered = true;
  const ok = isCorrect(r.q, given);
  if (ok) {
    r.right++;
    r.streak++;
    SND.richtig();
  } else {
    r.streak = 0;
    SND.falsch();
  }
  if (!r.lesson && r.streak > PROGRESS.practiceStreak) {
    PROGRESS.practiceStreak = r.streak;
    saveProgress();
  }
  const ans = new Set(r.q.answer);
  root()
    .querySelectorAll<HTMLElement>('[data-q]')
    .forEach(b => {
      const id = b.dataset.q!;
      if (ans.has(id)) b.classList.add('richtig');
      else if (given.includes(id)) b.classList.add('falsch');
    });
  const last = r.lesson && r.i + 1 >= r.total;
  $('#erkl').innerHTML =
    `<div class="erklaerung ${ok ? 'ja' : 'nein'}"><b>${ok ? 'Richtig!' : 'Leider ned.'}</b> ${esc(r.q.explain)}</div>
<div style="margin-top:10px"><button class="bt" type="button" data-s="${last ? 'ende' : 'weiter'}">${last ? 'Auswertung' : 'Nächste Frage'}</button></div>`;
  root().querySelector<HTMLElement>('#erkl .bt')?.focus();
}

function next(): void {
  const r = run!;
  r.i++;
  r.q = makeQuestion(r.kinds[r.i % r.kinds.length]!, rng, r.lesson?.games);
  r.picked.clear();
  r.answered = false;
  renderQuestion();
}

function finish(): void {
  const r = run!;
  const score = r.right / r.total;
  const id = r.lesson!.id;
  PROGRESS.lessons[id] = Math.max(PROGRESS.lessons[id] ?? 0, score);
  saveProgress();
  const idx = LESSONS.findIndex(l => l.id === id);
  const nextL = LESSONS[idx + 1];
  frame(
    r.lesson!.title,
    `<div class="frage" style="text-align:center"><div class="text">${r.right} von ${r.total} richtig</div><div class="sterne" style="font-size:42px;color:var(--gold)">${stars(score)}</div>
<p class="lesetext">${score >= 0.8 ? 'Sauber! Des sitzt.' : "No ned ganz – schau da de Lektion no amoi o und probier's glei wieder."}</p>
<div style="display:flex;gap:8px;justify-content:center;flex-wrap:wrap"><button class="bt grau" type="button" data-s="quiz:${id}">Nochmal</button>${nextL ? `<button class="bt" type="button" data-s="lektion:${nextL.id}">Weiter: ${esc(nextL.title)}</button>` : ''}<button class="bt gruen" type="button" data-s="praxis">Übungsspiel</button></div></div>`,
  );
  if (score >= 0.8) SND.klirr();
}

function onClick(e: MouseEvent): void {
  const t = e.target as HTMLElement;
  const q = t.closest<HTMLElement>('[data-q]');
  if (q && run && !run.answered) {
    const id = q.dataset.q!;
    if (run.q.mode === 'multi') {
      if (run.picked.has(id)) run.picked.delete(id);
      else run.picked.add(id);
      q.setAttribute('aria-pressed', String(run.picked.has(id)));
    } else answer([id]);
    return;
  }
  const s = t.closest<HTMLElement>('[data-s]')?.dataset.s;
  if (!s) return;
  if (s === 'zu') close();
  else if (s === 'uebersicht') overview();
  else if (s === 'gefuehrt') {
    close();
    onGuided?.();
  } else if (s === 'praxis') {
    close();
    onPractice?.();
  } else if (s.startsWith('lektion:')) showLesson(s.slice(8));
  else if (s.startsWith('quiz:')) {
    const l = LESSONS.find(x => x.id === s.slice(5))!;
    startQuiz(l, l.quiz);
  } else if (s.startsWith('frei:')) startQuiz(null, [s.slice(5) as QuizKind]);
  else if (s === 'pruefen' && run) answer([...run.picked]);
  else if (s === 'weiter') next();
  else if (s === 'ende') finish();
}
