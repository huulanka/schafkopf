import { execFileSync } from 'node:child_process';
import { copyFileSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { runAnchor } from '../../lab/anchor';
import { readRun } from '../../lab/analyze';
import { RunLog } from '../../lab/log/runLog';
import { RandomModel } from '../../lab/llm/random';
import { Budget } from '../../lab/llm/types';
import { buildProtocol } from '../../lab/report/protocol';
import { anchorDeals, loadSeedList } from '../../lab/seeds';

const hasTypst = (() => {
  try {
    execFileSync('typst', ['--version'], { stdio: 'ignore' });
    return true;
  } catch {
    return false;
  }
})();

describe('lab: Stammtischprotokoll', { timeout: 120_000 }, () => {
  it('builds the protocol from run logs, with numbers, table talk and Reviewer 2', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'wdm-protocol-'));
    const log = new RunLog(dir);
    const model = new RandomModel(2);
    log.write('run', {
      mode: 'anchor',
      agent: 'random',
      model: { id: model.id, settings: model.settings },
      seedList: { version: 'anchor-v1', deals: [0, 4] },
      probeTricks: [2, 4, 6],
    });
    await runAnchor({
      model,
      deals: anchorDeals(loadSeedList('anchor-v1')).slice(0, 4),
      concurrency: 2,
      budget: new Budget(1),
      maxRetries: 0,
      probeTricks: [2, 4, 6],
      emit: (k, d) => log.write(k, d),
    });
    const data = buildProtocol([readRun(dir)], {
      number: 'WdM-TEST-0001',
      date: '2026-12-18',
      grades: true,
      worlds: 8,
    });
    expect(data.agents).toHaveLength(1);
    expect(data.agents[0]!.deals).toBe(4);
    expect(data.agents[0]!.cardLoss!.n).toBeGreaterThan(0);
    expect(data.highlight).not.toBeNull();
    expect(data.review.points.length).toBeGreaterThan(2);
    expect(data.abstract).toMatch(/played 4 deals/);
    // Same logs, same protocol.
    const again = buildProtocol([readRun(dir)], {
      number: 'WdM-TEST-0001',
      date: '2026-12-18',
      grades: true,
      worlds: 8,
    });
    expect(JSON.stringify(again)).toBe(JSON.stringify(data));

    if (hasTypst) {
      const out = mkdtempSync(join(tmpdir(), 'wdm-protocol-pdf-'));
      writeFileSync(join(out, 'data.json'), JSON.stringify(data));
      copyFileSync(join(import.meta.dirname, '../../lab/report/template.typ'), join(out, 'main.typ'));
      execFileSync('typst', ['compile', join(out, 'main.typ'), join(out, 'out.pdf')]);
    }
  });
});
