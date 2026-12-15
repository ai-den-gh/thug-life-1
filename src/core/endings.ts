import type { Choices, GameState } from './types';

export type EndingId = 'NOBODY' | 'BROTHERS' | 'RAT' | 'KINGPIN' | 'PRICE_OF_SILENCE' | 'LAST_SUMMER';

export interface EndingInput {
  meters: { CREW_TRUST: number; MO_HOPE: number };
  flags: Record<string, boolean>;
  choices: Choices;
}

/** Gate for offering choice C2 (Ch13). */
export function brothersGate(s: EndingInput): boolean {
  return !!s.flags.JULIAN_CONFESSED && s.meters.MO_HOPE >= 60;
}

/**
 * Ending 6, Nobody Walks Away: everybody betrayed everybody. Julian gave Haines the real ledger, Dez accused
 * him in front of Morrow, and the crew's trust and Mo's hope both fell below 20.
 */
export function nobodyGate(s: EndingInput): boolean {
  return s.choices.C1 === 'REAL' && s.choices.C3 === 'ACCUSE' && s.meters.CREW_TRUST < 20 && s.meters.MO_HOPE < 20;
}

/** Pure ending resolver. Evaluated in order, first match wins. */
export function resolveEnding(s: EndingInput): EndingId {
  // Chapter 13 marks the path (NOBODY_PATH) when the gate holds; the meters can't buy it back after that.
  if (s.flags.NOBODY_PATH || nobodyGate(s)) return 'NOBODY';
  if (brothersGate(s) && s.choices.C2 === 'BOARD') return 'BROTHERS';
  // From here on Mo went to the casino and died in Ch14.
  if (s.choices.C1 === 'REAL' && !s.flags.JULIAN_CONFESSED && s.meters.CREW_TRUST < 40) return 'RAT';
  if (s.choices.C4 === 'TAKE') return 'KINGPIN';
  if (s.choices.C3 === 'ACCUSE' && s.choices.C4 === 'WALK') return 'PRICE_OF_SILENCE';
  return 'LAST_SUMMER';
}

/** Whether Mo survives a given ending. */
export const moSurvives = (e: EndingId): boolean => e === 'BROTHERS';

/** Apply choice C3 (Ch10) and its derived flags. Mutates the given state. */
export function applyC3(state: GameState, choice: NonNullable<Choices['C3']>): void {
  state.choices.C3 = choice;
  if (choice === 'CONFRONT') {
    if (state.meters.CREW_TRUST >= 60) state.flags.JULIAN_CONFESSED = true;
    else state.flags.SUSPECTED = true;
  } else if (choice === 'ACCUSE') {
    state.flags.MORROW_HUNTS_JULIAN = true;
  }
}
