import { type RuleOptions, type Tarif, DEFAULT_TARIF } from '../src/engine';

/**
 * The fixed rule set of the lab: Sauspiel, Farb-Solo, Wenz (each also as Tout), Kontra/Re, Schneider, Schwarz,
 * Laufende. No Ramsch, Geier, Farbwenz, Bettel, Klopfen, Bock or Stock. If everybody passes, the cards are thrown in.
 * Changing anything here is a new rule-set version: results of different versions are not comparable.
 */
export const LAB_RULES_VERSION = 'wdm-rules-1';

export const LAB_RULES: RuleOptions = {
  ramsch: false,
  geier: false,
  farbwenz: false,
  bettel: false,
  kurz: false,
  bock: false,
  stock: false,
  klopfen: false,
};

export const LAB_TARIF: Tarif = { ...DEFAULT_TARIF };
