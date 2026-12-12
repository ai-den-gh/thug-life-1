import { describe, expect, it } from 'vitest';
import { createNewState } from '../src/core/gameState';
import { applyEffects, checkCondition } from '../src/core/meters';
import { DialogueRunner, type Dialogue } from '../src/core/dialogueRunner';

describe('meters', () => {
  it('start values from data', () => {
    const s = createNewState();
    expect(s.meters).toEqual({ CREW_TRUST: 40, MO_HOPE: 30 });
    expect(s.debt).toBe(4000);
  });

  it('clamps to 0..100', () => {
    const s = createNewState();
    applyEffects(s, { meters: { CREW_TRUST: 500, MO_HOPE: -500 } });
    expect(s.meters).toEqual({ CREW_TRUST: 100, MO_HOPE: 0 });
  });

  it('conditions', () => {
    const s = createNewState();
    s.flags.A = true;
    expect(checkCondition(s, { flag: 'A' })).toBe(true);
    expect(checkCondition(s, { notFlag: 'A' })).toBe(false);
    expect(checkCondition(s, { meter: 'MO_HOPE', gte: 30 })).toBe(true);
    expect(checkCondition(s, [{ meter: 'MO_HOPE', lt: 30 }, { flag: 'A' }])).toBe(false);
  });
});

describe('DialogueRunner', () => {
  const d: Dialogue = {
    start: 'a',
    nodes: {
      a: { speaker: 'MO', text: 'hi', next: 'b' },
      b: {
        speaker: 'DEZ', text: '?',
        choices: [
          { text: 'kind', next: 'c', effects: { meters: { MO_HOPE: 10 } } },
          { text: 'hidden', next: null, if: { flag: 'NOPE' } },
        ],
        timeout: { seconds: 5, next: null, effects: { meters: { MO_HOPE: -5 } } },
      },
      c: { branch: [{ if: { meter: 'MO_HOPE', gte: 40 }, next: 'd' }], next: null },
      d: { speaker: 'MO', text: 'thanks', effects: { flags: { THANKED: true } } },
    },
  };

  it('walks, chooses, branches and applies effects', () => {
    const s = createNewState();
    const r = new DialogueRunner(d, s);
    expect(r.current?.text).toBe('hi');
    r.advance();
    expect(r.visibleChoices().length).toBe(1);
    r.choose(0);
    expect(s.meters.MO_HOPE).toBe(40);
    expect(r.current?.text).toBe('thanks');
    expect(s.flags.THANKED).toBe(true);
    r.advance();
    expect(r.done).toBe(true);
  });

  it('timeout counts as silence', () => {
    const s = createNewState();
    const r = new DialogueRunner(d, s);
    r.advance();
    r.timeout();
    expect(r.picks).toEqual(['(silence)']);
    expect(s.meters.MO_HOPE).toBe(25);
    expect(r.done).toBe(true);
  });
});

describe('extended conditions and effects', () => {
  it('choice conditions', () => {
    const s = createNewState();
    expect(checkCondition(s, { choice: 'C2', ne: 'BOARD' })).toBe(true);
    s.choices.C2 = 'BOARD';
    expect(checkCondition(s, { choice: 'C2', eq: 'BOARD' })).toBe(true);
    expect(checkCondition(s, { choice: 'C2', ne: 'BOARD' })).toBe(false);
  });

  it('c3 effect derives flags from trust', () => {
    const s = createNewState();
    s.meters.CREW_TRUST = 65;
    applyEffects(s, { c3: 'CONFRONT' });
    expect(s.choices.C3).toBe('CONFRONT');
    expect(s.flags.JULIAN_CONFESSED).toBe(true);
  });

  it('items', () => {
    const s = createNewState();
    expect(checkCondition(s, { item: 'molotov' })).toBe(false);
    applyEffects(s, { items: { molotov: 2 } });
    applyEffects(s, { items: { molotov: -1 } });
    expect(s.items.molotov).toBe(1);
    expect(checkCondition(s, { item: 'molotov' })).toBe(true);
  });
});
