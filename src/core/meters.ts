import type { Condition, Effects, GameState, MeterName } from './types';
import { applyC3 } from './endings';

export const METER_MIN = 0;
export const METER_MAX = 100;

export const clampMeter = (v: number): number =>
  Math.max(METER_MIN, Math.min(METER_MAX, Math.round(v)));

export function adjustMeter(state: GameState, name: MeterName, delta: number): void {
  state.meters[name] = clampMeter(state.meters[name] + delta);
}

export function applyEffects(state: GameState, fx: Effects | undefined): void {
  if (!fx) return;
  if (fx.meters) {
    for (const [k, v] of Object.entries(fx.meters)) adjustMeter(state, k as MeterName, v ?? 0);
  }
  if (fx.flags) Object.assign(state.flags, fx.flags);
  if (fx.choices) Object.assign(state.choices, fx.choices);
  if (fx.money) state.money = Math.max(0, state.money + fx.money);
  if (fx.debt) state.debt = Math.max(0, state.debt + fx.debt);
  if (fx.items) {
    for (const [k, v] of Object.entries(fx.items)) state.items[k] = Math.max(0, (state.items[k] ?? 0) + v);
  }
  if (fx.c3) applyC3(state, fx.c3);
}

export function checkCondition(state: GameState, cond: Condition | Condition[] | undefined): boolean {
  if (!cond) return true;
  if (Array.isArray(cond)) return cond.every((c) => checkCondition(state, c));
  if (cond.flag && !state.flags[cond.flag]) return false;
  if (cond.notFlag && state.flags[cond.notFlag]) return false;
  if (cond.choice) {
    const v = state.choices[cond.choice];
    if (cond.eq !== undefined && v !== cond.eq) return false;
    if (cond.ne !== undefined && v === cond.ne) return false;
  }
  if (cond.item && !(state.items[cond.item] > 0)) return false;
  if (cond.meter) {
    const v = state.meters[cond.meter];
    if (cond.gte !== undefined && !(v >= cond.gte)) return false;
    if (cond.lt !== undefined && !(v < cond.lt)) return false;
  }
  return true;
}
