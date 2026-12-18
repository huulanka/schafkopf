import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { mulberry32, Table } from '../../src/engine';
import { decide } from '../../src/ai';
import { runAnchor } from '../../lab/anchor';
import { analyzeRun, groupRuns, mergeRuns, readRun } from '../../lab/analyze';
import { gradePlay, gradePlayUnderBelief } from '../../lab/eval/grade';
import { announcementsOf } from '../../lab/eval/announcements';
import { sampleWorlds } from '../../src/ai/worlds';
import { RunLog } from '../../lab/log/runLog';
import { RandomModel } from '../../lab/llm/random';
import { Budget } from '../../lab/llm/types';
import { LAB_RULES, LAB_TARIF } from '../../lab/rules';
import { REFERENCE } from '../../lab/run';
import { anchorDeals, loadSeedList } from '../../lab/seeds';
import { fingerprint, loadStudy } from '../../lab/study';

describe('lab: frozen main study', () => {
  const st = loadStudy('main-v1');

  it('the code still matches the frozen fingerprint (change anything measured → new study version)', () => {
    expect(fingerprint([...new Set(st.runs.map(r => r.agent))], st.seedList)).toEqual(st.fingerprint);
  });

  it('plays every deal of the seed list exactly once per agent and condition', () => {
    const n = anchorDeals(loadSeedList(st.seedList)).length;
    const cover = new Map<string, number[]>();
    for (const r of st.runs) {
      const [a, b] = r.deals.split(':').map(Number) as [number, number];
      const key = `${r.agent}|${r.probes}`;
      cover.set(key, [...(cover.get(key) ?? []), ...Array.from({ length: b - a }, (_, i) => a + i)]);
      expect(r.budgetUsd).toBeLessThanOrEqual(25);
    }
    for (const deals of cover.values())
      expect(deals.sort((x, y) => x - y)).toEqual(Array.from({ length: n }, (_, i) => i));
  });

  it('uses seeds the pilot did not use', () => {
    const v1 = new Set(loadSeedList('anchor-v1').seeds);
    expect(loadSeedList(st.seedList).seeds.some(s => v1.has(s))).toBe(false);
  });
});

describe('lab: split runs and belief–action consistency', { timeout: 120_000 }, () => {
  const run = async (from: number, to: number) => {
    const dir = mkdtempSync(join(tmpdir(), 'wdm-split-'));
    const log = new RunLog(dir);
    const model = new RandomModel(5);
    log.write('run', {
      mode: 'anchor',
      agent: 'random',
      model: { id: model.id, settings: model.settings },
      seedList: { version: 'anchor-v1', deals: [from, to] },
      probeTricks: [2, 4, 6],
      startedAt: String(from),
    });
    await runAnchor({
      model,
      deals: anchorDeals(loadSeedList('anchor-v1')).slice(from, to),
      concurrency: 2,
      budget: new Budget(1),
      maxRetries: 0,
      probeTricks: [2, 4, 6],
      emit: (k, d) => log.write(k, d),
    });
    return readRun(dir);
  };

  it('analyses a run split into deal ranges like the whole run', async () => {
    const whole = await run(0, 8);
    const parts = [await run(0, 4), await run(4, 8)];
    expect(groupRuns(parts)).toHaveLength(1);
    const opts = { grades: false, probes: true, worlds: 8 };
    const a = analyzeRun(mergeRuns(parts), opts);
    const b = analyzeRun(whole, opts);
    expect({ ...a, cost: null }).toEqual({ ...b, cost: null });
    expect(() => mergeRuns([parts[0]!, parts[0]!])).toThrow(/more than one run/);
  });

  it('grades under a belief equal to the sampled frequencies like the plain grade', () => {
    let n = 0;
    for (let seed = 1; seed < 40 && n < 3; seed++) {
      const t = new Table({ rules: LAB_RULES, tarif: LAB_TARIF, seed, dealer: 3 });
      const rng = mulberry32(seed);
      t.apply({ type: 'deal' });
      while (t.phase !== 'idle' && n < 3) {
        const s = t.turn!;
        const R = t.round;
        if (
          t.phase === 'play' &&
          R?.game?.type === 'sau' &&
          !R.revealed &&
          R.tricks.length === 1 &&
          R.legal(s).length > 1
        ) {
          // A belief equal to the partner frequencies in the same sample gives every world weight 1.
          const plain = gradePlay(t, s, 64, mulberry32(9));
          const sample = sampleWorlds(t.roundFor(s), s, 64, mulberry32(9), announcementsOf(t)).worlds;
          const freq: Record<number, number> = {};
          for (const w of sample) freq[w.partner!] = (freq[w.partner!] ?? 0) + 1 / sample.length;
          const probe = gradePlayUnderBelief(t, s, freq, 64, mulberry32(9));
          expect(probe).not.toBeNull();
          for (const o of plain.options) expect(probe!.options.find(p => p.value === o.value)!.ev).toBeCloseTo(o.ev, 9);
          expect(probe!.options.map(o => o.value).sort()).toEqual(plain.options.map(o => o.value).sort());
          n++;
        }
        t.apply(decide(t, s, REFERENCE, rng).value);
      }
    }
    expect(n).toBeGreaterThan(0);
  });
});
