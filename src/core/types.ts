export type MeterName = 'CREW_TRUST' | 'MO_HOPE';
export type Difficulty = 'story' | 'standard' | 'noir';
export type CharacterId = 'dez' | 'mo' | 'julian';

export interface Choices {
  C1?: 'REAL' | 'FORGED';
  C2?: 'BOARD' | 'GO';
  C3?: 'ACCUSE' | 'CONFRONT' | 'BURY';
  C4?: 'TAKE' | 'WALK';
}

export interface GameState {
  version: number;
  /** New Game+ round (0 or absent: the first time through). */
  ngPlus?: number;
  chapter: string;
  step: number;
  difficulty: Difficulty;
  meters: Record<MeterName, number>;
  flags: Record<string, boolean>;
  choices: Choices;
  money: number;
  debt: number;
  /** Purchased / found items: molotov, suit, brassKnuckles, ammoBox, gifts... */
  items: Record<string, number>;
}

/** Data-driven effect block used by dialogue, missions and cutscenes. */
export interface Effects {
  meters?: Partial<Record<MeterName, number>>;
  flags?: Record<string, boolean>;
  choices?: Choices;
  money?: number;
  debt?: number;
  items?: Record<string, number>;
  /** Choice C3: also derives JULIAN_CONFESSED / SUSPECTED / MORROW_HUNTS_JULIAN from CREW_TRUST. */
  c3?: 'ACCUSE' | 'CONFRONT' | 'BURY';
}

/** Condition block: every listed property must hold. */
export interface Condition {
  flag?: string;
  notFlag?: string;
  meter?: MeterName;
  gte?: number;
  lt?: number;
  /** Compare a key choice, e.g. { choice: 'C2', eq: 'BOARD' } or { choice: 'C1', ne: 'REAL' }. */
  choice?: 'C1' | 'C2' | 'C3' | 'C4';
  eq?: string;
  ne?: string;
  /** Item count at least 1. */
  item?: string;
}
