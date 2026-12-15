import { describe, expect, it } from 'vitest';
import { applyC3, brothersGate, moSurvives, nobodyGate, resolveEnding, type EndingInput } from '../src/core/endings';
import { createNewState } from '../src/core/gameState';

const make = (o: Partial<{ trust: number; hope: number; flags: Record<string, boolean>; choices: EndingInput['choices'] }> = {}): EndingInput => ({
  meters: { CREW_TRUST: o.trust ?? 50, MO_HOPE: o.hope ?? 50 },
  flags: o.flags ?? {},
  choices: o.choices ?? {},
});

describe('resolveEnding', () => {
  it('BROTHERS: confessed, hope >= 60, Mo boards', () => {
    expect(resolveEnding(make({ hope: 60, flags: { JULIAN_CONFESSED: true }, choices: { C2: 'BOARD', C1: 'REAL' } }))).toBe('BROTHERS');
  });

  it('BROTHERS wins even if C4 is set (Ch15 skipped)', () => {
    expect(resolveEnding(make({ hope: 90, flags: { JULIAN_CONFESSED: true }, choices: { C2: 'BOARD', C4: 'TAKE' } }))).toBe('BROTHERS');
  });

  it('not BROTHERS when Mo goes to the casino', () => {
    expect(resolveEnding(make({ hope: 80, flags: { JULIAN_CONFESSED: true }, choices: { C2: 'GO', C4: 'WALK' } }))).toBe('LAST_SUMMER');
  });

  it('not BROTHERS when hope is 59', () => {
    expect(resolveEnding(make({ hope: 59, flags: { JULIAN_CONFESSED: true }, choices: { C2: 'BOARD', C4: 'TAKE' } }))).toBe('KINGPIN');
  });

  it('not BROTHERS without confession', () => {
    expect(resolveEnding(make({ hope: 100, choices: { C2: 'BOARD' } }))).toBe('LAST_SUMMER');
  });

  it('RAT: real ledger, no confession, trust < 40', () => {
    expect(resolveEnding(make({ trust: 39, choices: { C1: 'REAL', C4: 'TAKE', C3: 'ACCUSE' } }))).toBe('RAT');
  });

  it('not RAT at trust 40', () => {
    expect(resolveEnding(make({ trust: 40, choices: { C1: 'REAL', C4: 'TAKE' } }))).toBe('KINGPIN');
  });

  it('not RAT with forged ledger', () => {
    expect(resolveEnding(make({ trust: 0, choices: { C1: 'FORGED', C4: 'WALK' } }))).toBe('LAST_SUMMER');
  });

  it('not RAT if Julian confessed', () => {
    expect(resolveEnding(make({ trust: 10, hope: 10, flags: { JULIAN_CONFESSED: true }, choices: { C1: 'REAL', C4: 'WALK' } }))).toBe('LAST_SUMMER');
  });

  it('KINGPIN: Dez takes the crown', () => {
    expect(resolveEnding(make({ choices: { C1: 'FORGED', C3: 'ACCUSE', C4: 'TAKE' } }))).toBe('KINGPIN');
  });

  it('PRICE OF SILENCE: accused publicly and walked away', () => {
    expect(resolveEnding(make({ choices: { C1: 'FORGED', C3: 'ACCUSE', C4: 'WALK' } }))).toBe('PRICE_OF_SILENCE');
  });

  it('LAST SUMMER: default', () => {
    expect(resolveEnding(make({ choices: { C3: 'BURY', C4: 'WALK' } }))).toBe('LAST_SUMMER');
    expect(resolveEnding(make())).toBe('LAST_SUMMER');
  });

  it('Mo survives only in BROTHERS', () => {
    expect(moSurvives('BROTHERS')).toBe(true);
    for (const e of ['RAT', 'KINGPIN', 'PRICE_OF_SILENCE', 'LAST_SUMMER'] as const) expect(moSurvives(e)).toBe(false);
  });

  it('is pure (does not mutate input)', () => {
    const input = make({ hope: 70, flags: { JULIAN_CONFESSED: true }, choices: { C2: 'BOARD' } });
    const copy = JSON.stringify(input);
    resolveEnding(input);
    expect(JSON.stringify(input)).toBe(copy);
  });
});

describe('C3 and gate', () => {
  it('CONFRONT with trust >= 60 sets JULIAN_CONFESSED', () => {
    const s = createNewState();
    s.meters.CREW_TRUST = 60;
    applyC3(s, 'CONFRONT');
    expect(s.flags.JULIAN_CONFESSED).toBe(true);
    expect(s.flags.SUSPECTED).toBeUndefined();
  });

  it('CONFRONT with trust < 60 sets SUSPECTED', () => {
    const s = createNewState();
    s.meters.CREW_TRUST = 59;
    applyC3(s, 'CONFRONT');
    expect(s.flags.JULIAN_CONFESSED).toBeUndefined();
    expect(s.flags.SUSPECTED).toBe(true);
  });

  it('ACCUSE makes Morrow hunt Julian', () => {
    const s = createNewState();
    applyC3(s, 'ACCUSE');
    expect(s.flags.MORROW_HUNTS_JULIAN).toBe(true);
  });

  it('brothersGate requires confession and hope >= 60', () => {
    expect(brothersGate(make({ hope: 60, flags: { JULIAN_CONFESSED: true } }))).toBe(true);
    expect(brothersGate(make({ hope: 59, flags: { JULIAN_CONFESSED: true } }))).toBe(false);
    expect(brothersGate(make({ hope: 99 }))).toBe(false);
  });
});

describe('Ending 6: Nobody Walks Away', () => {
  const betrayed = { C1: 'REAL', C3: 'ACCUSE', C4: 'WALK' } as const;
  it('wins when every betrayal lines up, before Rat', () => {
    expect(resolveEnding(make({ trust: 19, hope: 19, choices: { ...betrayed } }))).toBe('NOBODY');
  });
  it('needs both meters below 20', () => {
    expect(resolveEnding(make({ trust: 20, hope: 10, choices: { ...betrayed } }))).toBe('RAT');
    expect(resolveEnding(make({ trust: 10, hope: 20, choices: { ...betrayed } }))).toBe('RAT');
  });
  it('needs the real ledger and the accusation', () => {
    expect(resolveEnding(make({ trust: 5, hope: 5, choices: { C1: 'FORGED', C3: 'ACCUSE', C4: 'WALK' } }))).toBe('PRICE_OF_SILENCE');
    expect(resolveEnding(make({ trust: 5, hope: 5, choices: { C1: 'REAL', C3: 'BURY', C4: 'WALK' } }))).toBe('RAT');
  });
  it('holds once Chapter 13 has marked the path', () => {
    expect(resolveEnding(make({ trust: 30, hope: 30, flags: { NOBODY_PATH: true }, choices: { ...betrayed } }))).toBe('NOBODY');
  });
  it('nobodyGate checks all four conditions', () => {
    expect(nobodyGate({ meters: { CREW_TRUST: 0, MO_HOPE: 0 }, flags: {}, choices: { ...betrayed } })).toBe(true);
  });
});
