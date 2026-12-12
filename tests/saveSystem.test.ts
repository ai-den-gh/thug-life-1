import { describe, expect, it } from 'vitest';
import { SaveSystem, type KV } from '../src/core/saveSystem';
import { createNewState } from '../src/core/gameState';

const mem = (): KV & { m: Map<string, string> } => {
  const m = new Map<string, string>();
  return { m, getItem: (k) => m.get(k) ?? null, setItem: (k, v) => void m.set(k, v), removeItem: (k) => void m.delete(k) };
};

describe('SaveSystem', () => {
  it('round-trips meters, flags, choices in all slots', () => {
    const kv = mem();
    const saves = new SaveSystem(kv);
    const s = createNewState('noir');
    s.meters.CREW_TRUST = 77;
    s.meters.MO_HOPE = 12;
    s.flags.ALARM_CUT = true;
    s.choices.C1 = 'FORGED';
    s.chapter = '4';
    for (const slot of ['auto', 1, 2, 3] as const) {
      saves.save(slot, s, 'test');
      expect(saves.load(slot)).toEqual(s);
    }
    expect(kv.m.size).toBe(4);
  });

  it('saved copy is independent of later mutations', () => {
    const saves = new SaveSystem(mem());
    const s = createNewState();
    saves.save(1, s, 'x');
    s.meters.MO_HOPE = 99;
    expect(saves.load(1)!.meters.MO_HOPE).toBe(30);
  });

  it('handles empty, corrupt and out-of-range data', () => {
    const kv = mem();
    const saves = new SaveSystem(kv);
    expect(saves.load(2)).toBeNull();
    kv.setItem('thuglife1.save.slot2', '{not json');
    expect(saves.load(2)).toBeNull();
    kv.setItem('thuglife1.save.slot3', JSON.stringify({ state: { meters: { CREW_TRUST: 400 } } }));
    const s = saves.load(3)!;
    expect(s.meters).toEqual({ CREW_TRUST: 100, MO_HOPE: 30 });
    expect(s.flags).toEqual({});
  });
});
