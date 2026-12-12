import type { Choices, GameState } from './types';

export type EndingId = 'BROTHERS' | 'RAT' | 'KINGPIN' | 'PRICE_OF_SILENCE' | 'LAST_SUMMER';

export interface EndingInput {
  meters: { CREW_TRUST: number; MO_HOPE: number };
  flags: Record<string, boolean>;
  choices: Choices;
}

/** Gate for offering choice C2 (Ch13). */
export function brothersGate(s: EndingInput): boolean {
  return !!s.flags.JULIAN_CONFESSED && s.meters.MO_HOPE >= 60;
}

/** Pure ending resolver. Evaluated in order, first match wins. */
export function resolveEnding(s: EndingInput): EndingId {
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
