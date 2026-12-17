import { settings } from './settings';

/**
 * The on-screen controls' state, read by the mission each frame: the left stick moves, the right
 * stick aims (and fires while held past its dead zone). Buttons send ordinary key presses instead.
 */
export const touch = {
  move: [0, 0] as [number, number],
  aim: null as number | null,
  firing: false,
};

/** Show on-screen controls: always, never, or (auto) when the device has a touch screen. */
export function touchEnabled(): boolean {
  if (settings.touch === 'on') return true;
  if (settings.touch === 'off') return false;
  return typeof navigator !== 'undefined' && (navigator.maxTouchPoints > 0 || 'ontouchstart' in window);
}

/** Press and release a key, as if typed: everything bound to keys (menus too) answers it. */
export function tapKey(name: string, hold = 90): void {
  const code = KEYCODES[name];
  if (!code) return;
  const fire = (type: string): void => {
    const named: Record<string, [string, string]> = { ESC: ['Escape', 'Escape'], SPACE: [' ', 'Space'], ENTER: ['Enter', 'Enter'], TAB: ['Tab', 'Tab'] };
    const [key, kc] = named[name] ?? [name.toLowerCase(), `Key${name}`];
    const ev = new KeyboardEvent(type, { key, code: kc, bubbles: true });
    Object.defineProperty(ev, 'keyCode', { get: () => code });
    Object.defineProperty(ev, 'which', { get: () => code });
    window.dispatchEvent(ev);
  };
  fire('keydown');
  setTimeout(() => fire('keyup'), hold);
}

const KEYCODES: Record<string, number> = {
  ESC: 27, SPACE: 32, ENTER: 13, TAB: 9,
  ...Object.fromEntries('ABCDEFGHIJKLMNOPQRSTUVWXYZ'.split('').map((c) => [c, c.charCodeAt(0)])),
};
