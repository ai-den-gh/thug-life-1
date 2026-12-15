/**
 * Player settings, kept in localStorage: volumes, screen shake, and which key does what.
 * Read anywhere with `settings`; change with `setSetting` / `bindKey` (both save at once).
 */

/** Rebindable actions and their default keys (Phaser key names). */
export const ACTIONS = {
  use: { label: 'Use / talk / open', key: 'E' },
  reload: { label: 'Reload', key: 'R' },
  melee: { label: 'Punch / melee', key: 'F' },
  ability: { label: 'Special ability', key: 'Q' },
  medkit: { label: 'First-aid kit', key: 'H' },
  holster: { label: 'Gun away / out', key: 'X' },
  wheel: { label: 'Gun wheel', key: 'V' },
  swap: { label: 'Next gun', key: 'C' },
  molotov: { label: 'Molotov', key: 'G' },
  cover: { label: 'Take cover', key: 'Z' },
  takedown: { label: 'Takedown / grab', key: 'T' },
  map: { label: 'Map', key: 'M' },
} as const;
export type Action = keyof typeof ACTIONS;

export interface Settings {
  music: number; // 0..1
  sfx: number; // 0..1
  shake: boolean;
  touch: 'auto' | 'on' | 'off';
  keys: Record<Action, string>;
}

const KEY = 'brickrow.settings';

const defaults = (): Settings => ({
  music: 0.8,
  sfx: 0.9,
  shake: true,
  touch: 'auto',
  keys: Object.fromEntries(Object.entries(ACTIONS).map(([a, d]) => [a, d.key])) as Record<Action, string>,
});

function load(): Settings {
  const d = defaults();
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) ?? 'null') as Partial<Settings> | null;
    if (!raw) return d;
    return { ...d, ...raw, keys: { ...d.keys, ...(raw.keys ?? {}) } };
  } catch {
    return d;
  }
}

export const settings: Settings = load();

const listeners: (() => void)[] = [];
export function onSettingsChange(fn: () => void): void { listeners.push(fn); }

function save(): void {
  try { localStorage.setItem(KEY, JSON.stringify(settings)); } catch { /* ignore */ }
  listeners.forEach((fn) => fn());
}

export function setSetting<K extends Exclude<keyof Settings, 'keys'>>(k: K, v: Settings[K]): void {
  settings[k] = v;
  save();
}

/** Bind an action to a key; whatever else had that key swaps to this action's old key. */
export function bindKey(action: Action, key: string): void {
  const old = settings.keys[action];
  for (const a of Object.keys(settings.keys) as Action[]) if (a !== action && settings.keys[a] === key) settings.keys[a] = old;
  settings.keys[action] = key;
  save();
}

export function resetKeys(): void {
  settings.keys = defaults().keys;
  save();
}

/** Keys the game uses for fixed jobs, which can't be taken by a rebind. */
export const RESERVED = ['W', 'A', 'S', 'D', 'UP', 'DOWN', 'LEFT', 'RIGHT', 'SHIFT', 'SPACE', 'ESC', 'TAB', 'ONE', 'TWO', 'THREE', 'ENTER', 'F1'];

/** Turn a KeyboardEvent into a Phaser key name (letters and a few others), or null. */
export function keyName(e: KeyboardEvent): string | null {
  if (/^Key[A-Z]$/.test(e.code)) return e.code.slice(3);
  const map: Record<string, string> = { Digit4: 'FOUR', Digit5: 'FIVE', Digit6: 'SIX', Digit7: 'SEVEN', Digit8: 'EIGHT', Digit9: 'NINE', Digit0: 'ZERO', Backquote: 'BACKTICK', CapsLock: 'CAPS_LOCK', ControlLeft: 'CTRL', AltLeft: 'ALT' };
  return map[e.code] ?? null;
}

/** How a key name reads on screen. */
export function keyLabel(k: string): string {
  const map: Record<string, string> = { FOUR: '4', FIVE: '5', SIX: '6', SEVEN: '7', EIGHT: '8', NINE: '9', ZERO: '0', BACKTICK: '`', CAPS_LOCK: 'CAPS', CTRL: 'CTRL', ALT: 'ALT' };
  return map[k] ?? k;
}
