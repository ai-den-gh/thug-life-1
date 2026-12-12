import { describe, expect, it } from 'vitest';
import { SaveSystem, type KV, type SaveData } from '../src/core/saveSystem';
import { createNewState } from '../src/core/gameState';

function kv(): KV {
  const m = new Map<string, string>();
  return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => void m.set(k, v), removeItem: (k) => void m.delete(k) };
}

describe('cloud save merge', () => {
  it('takes a newer cloud save and keeps a newer local one', () => {
    const s = new SaveSystem(kv());
    const local = createNewState();
    local.chapter = '3';
    s.save(1, local, 'local', 1000);
    const remote: SaveData = { version: 1, savedAt: 2000, label: 'cloud', state: { ...createNewState(), chapter: '7' } };
    expect(s.merge(1, remote)).toBe('in');
    expect(s.load(1)?.chapter).toBe('7');
    expect(s.merge(1, { ...remote, savedAt: 1500, label: 'older' })).toBe('here');
    expect(s.peek(1)?.label).toBe('cloud');
  });

  it('ignores a missing or broken cloud save', () => {
    const s = new SaveSystem(kv());
    expect(s.merge('auto', undefined)).toBe('none');
    s.save('auto', createNewState(), 'local', 5);
    expect(s.merge('auto', { garbage: true } as unknown as SaveData)).toBe('here');
    expect(s.peek('auto')?.label).toBe('local');
  });

  it('reports every write and delete', () => {
    const s = new SaveSystem(kv());
    const seen: string[] = [];
    s.onWrite = (slot, d) => seen.push(`${slot}:${d ? 'save' : 'delete'}`);
    s.save(2, createNewState(), 'x');
    s.delete(2);
    expect(seen).toEqual(['2:save', '2:delete']);
  });
});
