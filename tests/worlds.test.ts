import { describe, expect, it } from 'vitest';
import { type Card, type Seat, SEATS, Table, mulberry32, DEFAULT_TARIF } from '../src/engine';
import { type AgentProfile, decide } from '../src/ai';
import { type Announcements, enumerateWorlds, isConsistent, sampleWorlds } from '../src/ai/worlds';

const RULES = { ramsch: false, geier: false, farbwenz: false, bettel: false, klopfen: false };
const BOT: AgentProfile = { strength: 'stammtisch', aggr: 0.3 };

/** Announcements visible in a table's log for the current deal. */
function announcements(t: Table): Announcements {
  const ann: Required<Omit<Announcements, 'rules'>> & { rules: typeof RULES } = {
    bids: [],
    kontra: [],
    re: [],
    rules: RULES,
  };
  for (const a of t.log) {
    if (a.type === 'deal') {
      ann.bids = [];
      ann.kontra = [];
      ann.re = [];
    }
    if (a.type === 'bid') ann.bids.push({ seat: a.seat, game: a.game });
    if (a.type === 'kontra' && a.yes) ann.kontra.push(a.seat);
    if (a.type === 're' && a.yes) ann.re.push(a.seat);
  }
  return ann;
}

/** Visit every card-play decision of `deals` bot-played deals: (table, seat to move). */
function forEachDecision(deals: number, visit: (t: Table, seat: Seat) => void): void {
  for (let d = 0; d < deals; d++) {
    const t = new Table({ rules: RULES, tarif: DEFAULT_TARIF, seed: 1000 + d, dealer: (d % 4) as Seat });
    const rng = mulberry32(d);
    t.apply({ type: 'deal' });
    while (t.phase !== 'idle') {
      const s = t.turn!;
      if (t.phase === 'play' && t.round!.legal(s).length > 1) visit(t, s);
      t.apply(decide(t, s, BOT, rng).value);
    }
  }
}

describe('exact world sampling', { timeout: 120_000 }, () => {
  it('the true deal is always consistent, and every sampled world is too', () => {
    let checked = 0;
    forEachDecision(24, (t, seat) => {
      const R = t.round!;
      const ann = announcements(t);
      expect(isConsistent(R, R.hands, ann)).toBe(true);
      const view = t.roundFor(seat);
      const { worlds } = sampleWorlds(view, seat, 6, mulberry32(checked), ann);
      for (const w of worlds) {
        expect(w.hands[seat]).toEqual(R.hands[seat]);
        expect(SEATS.map(s => w.hands[s]!.length)).toEqual(SEATS.map(s => R.hands[s]!.length));
        expect(isConsistent(R, w.hands, ann)).toBe(true);
        // Known voids hold.
        for (const s of SEATS) for (const c of w.hands[s]!) expect(R.voids[s]!.has(R.ctx.eff(c))).toBe(false);
      }
      checked++;
    });
    expect(checked).toBeGreaterThan(200);
  });

  it('rejection sampling is uniform over the consistent worlds', () => {
    // Find a late position with a handful of consistent worlds, then compare frequencies with the exact list.
    let tested = 0;
    forEachDecision(40, (t, seat) => {
      if (tested >= 3) return;
      const view = t.roundFor(seat);
      const ann = announcements(t);
      const all = enumerateWorlds(view, seat, ann);
      if (!all || all.length < 3 || all.length > 8) return;
      const n = 4000;
      const { worlds } = sampleWorlds(view, seat, n, mulberry32(7), ann, { forceRejection: true });
      const key = (h: Card[][]) => h.map(x => x.slice().sort().join(',')).join('|');
      const counts = new Map(all.map(h => [key(h), 0]));
      for (const w of worlds) {
        const k = key(w.hands);
        expect(counts.has(k)).toBe(true);
        counts.set(k, counts.get(k)! + 1);
      }
      const expected = n / all.length;
      // Chi-square with k-1 ≤ 7 degrees of freedom; 24.3 is the 0.1 % critical value.
      const chi = [...counts.values()].reduce((a, o) => a + (o - expected) ** 2 / expected, 0);
      expect(chi).toBeLessThan(24.3);
      tested++;
    });
    expect(tested).toBe(3);
  });

  it('uses Kontra and Re to place the called Ace', () => {
    let seen = 0;
    for (let d = 0; d < 80 && seen < 5; d++) {
      const t = new Table({ rules: RULES, tarif: DEFAULT_TARIF, seed: 5000 + d, dealer: 0 });
      const rng = mulberry32(d);
      t.apply({ type: 'deal' });
      while (t.phase === 'bid') t.apply(decide(t, t.turn!, BOT, rng).value);
      const R = t.round;
      if (t.phase !== 'kontra' || R?.game?.type !== 'sau') continue;
      // First opponent says Kontra; the declarer keeps quiet, the partner answers Re.
      t.apply({ type: 'kontra', seat: t.turn!, yes: true });
      t.apply({ type: 're', seat: t.turn!, yes: false });
      t.apply({ type: 're', seat: t.turn!, yes: true });
      const ann = announcements(t);
      const partner = ann.re![0]!;
      expect(partner).toBe(R.partner);
      // An opponent who is not the Kontra sayer: before the Ace is played, only the Re reveals the partner.
      const seat = SEATS.find(s => s !== R.player && s !== partner && !ann.kontra!.includes(s))!;
      const { worlds } = sampleWorlds(t.roundFor(seat), seat, 20, mulberry32(d), ann);
      for (const w of worlds) expect(w.partner).toBe(partner);
      // Without the announcements the partner is uncertain for that seat.
      const loose = sampleWorlds(t.roundFor(seat), seat, 200, mulberry32(d), { rules: RULES });
      expect(new Set(loose.worlds.map(w => w.partner)).size).toBeGreaterThan(1);
      seen++;
    }
    expect(seen).toBe(5);
  });
});
