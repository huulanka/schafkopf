/**
 * Tunes the bidding thresholds by duels: seats 0 and 2 bid with a shifted threshold, seats 1 and 3 with
 * the current one, on the same deals. If the shifted seats win money, the current threshold is off.
 *
 *   npx tsx scripts/tune-bidding.ts [games] [kind] [deltas...]
 *     kind: sau | solo | figur | kontra | re
 */
import type { Seat } from '../src/engine/cards';
import { mulberry32 } from '../src/engine/rng';
import { DEFAULT_TARIF } from '../src/engine/scoring';
import { Table } from '../src/engine/table';
import { THRESHOLDS, decide, type AgentProfile } from '../src/ai';

const N = Number(process.argv[2] ?? 4000);
const KIND = (process.argv[3] ?? 'sau') as 'sau' | 'solo' | 'figur' | 'kontra' | 're';
const DELTAS = process.argv.slice(4).map(Number);
// KURZ=1 tunes the short game (24 cards).
const RULES = { ramsch: true, geier: true, farbwenz: false, bettel: false, kurz: process.env.KURZ === '1' };
const P: AgentProfile = { strength: 'stammtisch', aggr: 0 };

function shift(d: number): () => void {
  const saved = JSON.stringify(THRESHOLDS);
  for (const t of Object.values(THRESHOLDS)) {
    if (KIND === 'sau') t.sau.score += d;
    if (KIND === 'solo') t.solo.score += d;
    if (KIND === 'figur') t.figur += d;
    if (KIND === 're') {
      t.re.sau += d;
      t.re.solo += d;
    }
    if (KIND === 'kontra') {
      t.kontra.sau += d;
      t.kontra.solo += d;
    }
  }
  return () => Object.assign(THRESHOLDS, JSON.parse(saved));
}

function run(d: number) {
  // Same deals for every setting; the AI's own randomness comes from a separate stream.
  const deals = mulberry32(99);
  const rng = mulberry32(7);
  const bal = [0, 0, 0, 0];
  let ramsch = 0;
  let games = 0;
  for (let i = 0; i < N; i++) {
    const table = new Table({
      rules: RULES,
      tarif: DEFAULT_TARIF,
      seed: Math.floor(deals() * 2 ** 32),
      dealer: (i % 4) as Seat,
    });
    while (!table.last) {
      if (table.phase === 'idle') table.apply({ type: 'deal' });
      while (table.phase !== 'idle') {
        const s = table.turn!;
        const bold = s % 2 === 0 && (table.phase === 'bid' || table.phase === 'kontra' || table.phase === 're');
        const undo = bold ? shift(d) : null;
        const a = decide(table, s, P, rng).value;
        undo?.();
        table.apply(a);
      }
    }
    games++;
    if (table.round!.game!.type === 'ramsch') ramsch++;
    table.last.deltas.forEach((x, k) => (bal[k]! += x));
  }
  const bold = (bal[0]! + bal[2]!) / 2 / games;
  return { d, boldCtPerGame: +bold.toFixed(2), ramschPct: +((100 * ramsch) / games).toFixed(1) };
}

for (const d of DELTAS) console.log(JSON.stringify(run(d)));
