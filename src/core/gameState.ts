import type { Difficulty, GameState } from './types';
import metersData from '../data/meters.json';

export const STATE_VERSION = 1;

export function createNewState(difficulty: Difficulty = 'standard'): GameState {
  return {
    version: STATE_VERSION,
    chapter: 'P',
    step: 0,
    difficulty,
    meters: { CREW_TRUST: metersData.CREW_TRUST.start, MO_HOPE: metersData.MO_HOPE.start },
    flags: {},
    choices: {},
    money: 0,
    debt: 4000,
    items: {},
  };
}

export const cloneState = (s: GameState): GameState => JSON.parse(JSON.stringify(s));
