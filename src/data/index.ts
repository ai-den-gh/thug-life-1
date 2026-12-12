import type { Dialogue } from '../core/dialogueRunner';
import radio from './radio.json';

type JsonModule = { default: Record<string, unknown> };
const merge = (mods: Record<string, unknown>): Record<string, unknown> =>
  Object.assign({}, ...Object.values(mods).map((m) => (m as JsonModule).default ?? m));

/** All chapter data files are picked up automatically. */
export const DIALOGUES = merge(import.meta.glob('./dialogue/*.json', { eager: true })) as Record<string, Dialogue>;
export const MISSIONS = merge(import.meta.glob('./missions/*.json', { eager: true }));
export const CUTSCENES = merge(import.meta.glob('./cutscenes/*.json', { eager: true }));
export const RADIO = radio as Record<string, { speaker: string; text: string }[]>;

export function getDialogue(id: string): Dialogue {
  const d = DIALOGUES[id];
  if (!d) throw new Error(`Unknown dialogue ${id}`);
  return d;
}
