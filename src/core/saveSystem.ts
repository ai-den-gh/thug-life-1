import type { GameState } from './types';
import { createNewState, STATE_VERSION } from './gameState';
import { clampMeter } from './meters';

export type SlotId = 'auto' | 1 | 2 | 3;
export const MANUAL_SLOTS: SlotId[] = [1, 2, 3];

export interface SaveData {
  version: number;
  savedAt: number;
  label: string;
  state: GameState;
}

export interface KV {
  getItem(k: string): string | null;
  setItem(k: string, v: string): void;
  removeItem(k: string): void;
}

const PREFIX = 'thuglife1.save.';
export const slotKey = (slot: SlotId): string => `${PREFIX}${slot === 'auto' ? 'auto' : 'slot' + slot}`;

function memoryKV(): KV {
  const m = new Map<string, string>();
  return {
    getItem: (k) => m.get(k) ?? null,
    setItem: (k, v) => void m.set(k, v),
    removeItem: (k) => void m.delete(k),
  };
}

function defaultKV(): KV {
  try {
    if (typeof localStorage !== 'undefined') return localStorage;
  } catch { /* private mode etc. */ }
  return memoryKV();
}

export class SaveSystem {
  /** Called after every write or delete (cloud sync hooks in here). */
  onWrite?: (slot: SlotId, data: SaveData | null) => void;

  constructor(private kv: KV = defaultKV()) {}

  save(slot: SlotId, state: GameState, label: string, now = Date.now()): SaveData {
    const data: SaveData = { version: STATE_VERSION, savedAt: now, label, state: JSON.parse(JSON.stringify(state)) };
    this.kv.setItem(slotKey(slot), JSON.stringify(data));
    this.onWrite?.(slot, data);
    return data;
  }

  /**
   * Take in a save from elsewhere (the cloud) if it is newer than the one here. Returns which copy
   * won: 'in' (the incoming one, now stored), 'here' (ours, which the caller may want to push back)
   * or 'none' (neither exists or the incoming one is unreadable).
   */
  merge(slot: SlotId, incoming: SaveData | null | undefined): 'in' | 'here' | 'none' {
    const here = this.peek(slot);
    const ok = !!incoming && typeof incoming === 'object' && !!incoming.state && Number.isFinite(incoming.savedAt);
    if (!ok) return here ? 'here' : 'none';
    if (here && here.savedAt >= incoming!.savedAt) return 'here';
    const data: SaveData = { ...incoming!, state: normalizeState(incoming!.state) };
    this.kv.setItem(slotKey(slot), JSON.stringify(data));
    return 'in';
  }

  peek(slot: SlotId): SaveData | null {
    const raw = this.kv.getItem(slotKey(slot));
    if (!raw) return null;
    try {
      const data = JSON.parse(raw) as SaveData;
      if (!data || typeof data !== 'object' || !data.state) return null;
      data.state = normalizeState(data.state);
      return data;
    } catch {
      return null;
    }
  }

  load(slot: SlotId): GameState | null {
    return this.peek(slot)?.state ?? null;
  }

  delete(slot: SlotId): void {
    this.kv.removeItem(slotKey(slot));
    this.onWrite?.(slot, null);
  }
}

/** Fill in missing fields and clamp values from an untrusted save. */
export function normalizeState(raw: Partial<GameState>): GameState {
  const base = createNewState(raw.difficulty ?? 'standard');
  const s: GameState = {
    ...base,
    ...raw,
    meters: { ...base.meters, ...(raw.meters ?? {}) },
    flags: { ...(raw.flags ?? {}) },
    choices: { ...(raw.choices ?? {}) },
    items: { ...(raw.items ?? {}) },
  };
  s.meters.CREW_TRUST = clampMeter(Number(s.meters.CREW_TRUST) || 0);
  s.meters.MO_HOPE = clampMeter(Number(s.meters.MO_HOPE) || 0);
  s.version = STATE_VERSION;
  return s;
}
