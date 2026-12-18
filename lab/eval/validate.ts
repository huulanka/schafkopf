import { appendFileSync, mkdirSync, readFileSync, readdirSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { parseArgs } from 'node:util';
import {
  type Action,
  type Card,
  type Rng,
  type Seat,
  type TableSave,
  SEATS,
  Table,
  mulberry32,
  sameGame,
} from '../../src/engine';
import { type AgentProfile, type Strength, decide } from '../../src/ai';
import { LAB_RULES, LAB_TARIF } from '../rules';
import { dealSeeds } from '../run';
import { type Grade, gradeBid, gradePlay, lossOf } from './grade';

/**
 * Validation of the reference evaluator (stage 1a). Every command appends JSON lines to `<out>/<command>.jsonl`,
 * so long runs can be split into shards (`--shard i/n`) and resumed; `docs/lab/evaluator-validation.md` is written
 * from these files.
 *
 *   npm run lab:validate -- convergence --positions 40
 *   npm run lab:validate -- ladder --deals 60 --shard 0/4
 *   npm run lab:validate -- duel --deals 200 --shard 0/4
 *   npm run lab:validate -- spike --runs lab/runs
 */

const PROFI: AgentProfile = { strength: 'profi', aggr: 0 };

interface Args {
  out: string;
  shard: [number, number];
  worlds: number;
}

function write(a: Args, name: string, row: object): void {
  mkdirSync(a.out, { recursive: true });
  appendFileSync(join(a.out, `${name}.jsonl`), JSON.stringify(row) + '\n');
}

const mine = (a: Args, i: number) => i % a.shard[1] === a.shard[0];

/** A fresh lab table for one deal. */
const tableFor = (seed: number): Table => new Table({ rules: LAB_RULES, tarif: LAB_TARIF, seed, dealer: 3 });

/** A player of the given strength, or uniformly random among legal actions. */
function player(kind: Strength | 'random', rng: Rng): (t: Table, s: Seat) => Action {
  if (kind !== 'random')
    return (t, s) => decide(t, s, { strength: kind, aggr: kind === 'anfaenger' ? 1.2 : 0 }, rng).value;
  return (t, s) => {
    if (t.phase === 'play') {
      const legal = t.round!.legal(s);
      return { type: 'play', seat: s, card: legal[Math.floor(rng() * legal.length)]! };
    }
    return decide(t, s, PROFI, rng).value;
  };
}

/** Grade quality at different numbers of worlds against a large reference. */
function convergence(a: Args, positions: number): void {
  const sizes = [8, 16, 32, 64];
  const refWorlds = 192;
  let k = 0;
  for (const seed of dealSeeds(11, 400)) {
    if (k >= positions) break;
    const t = tableFor(seed);
    const rng = mulberry32(seed);
    t.apply({ type: 'deal' });
    // Stop at a random card-play decision with a real choice.
    const stopAt = Math.floor(rng() * 24);
    let n = 0;
    while (t.phase !== 'idle') {
      const s = t.turn!;
      if (t.phase === 'play' && t.round!.legal(s).length > 1 && n++ === stopAt) {
        if (mine(a, k)) {
          const ref = gradePlay(t, s, refWorlds, mulberry32(1));
          const best = ref.options[0]!.value;
          const evRef = new Map(ref.options.map(o => [o.value, o.ev]));
          const rows = sizes.map(w => {
            const g = gradePlay(t, s, w, mulberry32(1000 + w));
            const top = g.options[0]!.value;
            return {
              worlds: w,
              sameBest: top === best,
              // Loss, measured by the reference, of the card this smaller sample would choose.
              lossOfChoice: evRef.get(best)! - evRef.get(top)!,
              meanAbsDiff: g.options.reduce((x, o) => x + Math.abs(o.ev - evRef.get(o.value)!), 0) / g.options.length,
            };
          });
          write(a, 'convergence', { seed, trick: t.round!.tricks.length + 1, options: ref.options.length, rows });
        }
        k++;
        break;
      }
      t.apply(decide(t, s, PROFI, rng).value);
    }
  }
}

/** Mean grade of players of known strength in one seat among three Profi bots, and their results. */
function ladder(a: Args, deals: number): void {
  const kinds: (Strength | 'random')[] = ['random', 'anfaenger', 'stammtisch', 'profi'];
  dealSeeds(21, deals).forEach((seed, d) => {
    if (!mine(a, d)) return;
    const seat = SEATS[d % 4]!;
    for (const kind of kinds) {
      const t = tableFor(seed);
      const rng = mulberry32(seed ^ 0x51);
      const me = player(kind, rng);
      const losses: { phase: string; trick: number; loss: number }[] = [];
      t.apply({ type: 'deal' });
      while (t.phase !== 'idle') {
        const s = t.turn!;
        const act = s === seat ? me(t, s) : decide(t, s, PROFI, rng).value;
        if (s === seat && act.type === 'play' && t.round!.legal(s).length > 1) {
          const g = gradePlay(t, s, a.worlds, mulberry32(seed + losses.length));
          losses.push({ phase: 'play', trick: t.round!.tricks.length + 1, loss: lossOf(g, c => c === act.card) });
        }
        if (s === seat && act.type === 'bid') {
          const g = gradeBid(t, s, 16, mulberry32(seed));
          losses.push({
            phase: 'bid',
            trick: 0,
            loss: lossOf(g, x => (x == null ? act.game == null : sameGame(x, act.game))),
          });
        }
        t.apply(act);
      }
      write(a, 'ladder', { seed, seat, kind, money: t.last ? t.last.deltas[seat] : 0, losses });
    }
  });
}

/** DD-PIMC against Profi in the same seat on the same deals (both bid like Profi; only card play differs). */
function duel(a: Args, deals: number): void {
  dealSeeds(31, deals).forEach((seed, d) => {
    if (!mine(a, d)) return;
    const seat = SEATS[d % 4]!;
    const row: Record<string, number> = {};
    for (const who of ['profi', 'ddpimc'] as const) {
      const t = tableFor(seed);
      const rng = mulberry32(seed ^ 0xd0e1);
      t.apply({ type: 'deal' });
      while (t.phase !== 'idle') {
        const s = t.turn!;
        let act: Action;
        if (s === seat && who === 'ddpimc' && t.phase === 'play' && t.round!.legal(s).length > 1) {
          const card: Card = gradePlay(t, s, a.worlds, mulberry32(seed + t.log.length)).options[0]!.value;
          act = { type: 'play', seat: s, card };
        } else act = decide(t, s, PROFI, rng).value;
        t.apply(act);
      }
      row[who] = t.last ? t.last.deltas[seat]! : 0;
    }
    write(a, 'duel', { seed, seat, ...row });
  });
}

/** Re-grade every decision the models made in the spike, from the logs alone. */
function spike(a: Args, runsDir: string): void {
  // The reference seat plays the same deals in every run: grade it once.
  const referenceDone = new Set<number>();
  for (const dir of readdirSync(runsDir).sort()) {
    const file = join(runsDir, dir, 'run.jsonl');
    if (!existsSync(file)) continue;
    const lines = readFileSync(file, 'utf8')
      .trim()
      .split('\n')
      .map(l => JSON.parse(l));
    const meta = lines[0];
    // Only finished runs (an end line) of real models.
    if (meta.kind !== 'run' || lines.at(-1).kind !== 'end' || meta.model.id === 'random') continue;
    const agent = `${meta.model.id}${meta.model.settings?.reasoning ? ' (reasoning ' + meta.model.settings.reasoning.effort + ')' : ''}`;
    const deals = lines.filter(
      l => l.kind === 'deal' && (l.variant === 'model' || (l.variant === 'reference' && !referenceDone.has(l.seed))),
    );
    for (const d of deals) if (d.variant === 'reference') referenceDone.add(d.seed);
    deals.forEach((deal, i) => {
      if (!mine(a, i)) return;
      const save = deal.save as TableSave;
      const seat = deal.seat as Seat;
      const t = new Table(save.config);
      const losses: { phase: string; trick: number; loss: number }[] = [];
      for (const act of save.log) {
        if (act.type !== 'deal' && act.type !== 'rules' && act.seat === seat) {
          if (act.type === 'play' && t.round!.legal(seat).length > 1) {
            const g: Grade<Card> = gradePlay(t, seat, a.worlds, mulberry32(deal.seed + losses.length));
            losses.push({ phase: 'play', trick: t.round!.tricks.length + 1, loss: lossOf(g, c => c === act.card) });
          } else if (act.type === 'bid') {
            const g = gradeBid(t, seat, 16, mulberry32(deal.seed));
            losses.push({
              phase: 'bid',
              trick: 0,
              loss: lossOf(g, x => (x == null ? act.game == null : sameGame(x, act.game))),
            });
          }
        }
        t.apply(act);
      }
      write(a, 'spike', {
        agent,
        variant: deal.variant,
        deal: deal.deal,
        seed: deal.seed,
        seat,
        money: deal.delta,
        losses,
      });
    });
  }
}

function main(): void {
  const { positionals, values } = parseArgs({
    allowPositionals: true,
    options: {
      out: { type: 'string', default: join('lab', 'validation') },
      shard: { type: 'string', default: '0/1' },
      worlds: { type: 'string', default: '32' },
      positions: { type: 'string', default: '40' },
      deals: { type: 'string', default: '60' },
      runs: { type: 'string', default: join('lab', 'runs') },
    },
  });
  const [i, n] = values.shard.split('/').map(Number) as [number, number];
  const a: Args = { out: values.out, shard: [i, n], worlds: Number(values.worlds) };
  const t0 = Date.now();
  switch (positionals[0]) {
    case 'convergence':
      convergence(a, Number(values.positions));
      break;
    case 'ladder':
      ladder(a, Number(values.deals));
      break;
    case 'duel':
      duel(a, Number(values.deals));
      break;
    case 'spike':
      spike(a, values.runs);
      break;
    default:
      console.log(
        'usage: npm run lab:validate -- convergence|ladder|duel|spike [--deals n] [--shard i/n] [--worlds n]',
      );
      process.exitCode = 1;
      return;
  }
  console.log(`${positionals[0]} shard ${values.shard} done in ${((Date.now() - t0) / 1000).toFixed(0)} s`);
}

main();
