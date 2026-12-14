import chaptersData from '../data/chapters.json';
import { checkCondition } from './meters';
import type { Condition, GameState } from './types';

export type StepType = 'mission' | 'drive' | 'corkboard' | 'minigame' | 'ending';
export interface Step { type: StepType; id: string; if?: Condition | Condition[] }
export interface Chapter {
  id: string; title: string; date: string; stub?: boolean; summary?: string;
  month?: string; day?: number; year?: number; playable?: string[];
  headline?: string; subhead?: string; steps?: Step[];
  /** Only played when this holds (e.g. the finale chapters are skipped on the Brothers path). */
  if?: Condition | Condition[];
}

export const CHAPTERS = chaptersData.chapters as Chapter[];

export const getChapter = (id: string): Chapter => {
  const c = CHAPTERS.find((ch) => ch.id === id);
  if (!c) throw new Error(`Unknown chapter ${id}`);
  return c;
};

/** Next playable chapter after `id` (skipping stubs and chapters whose condition fails), or null at the end. */
export function nextPlayableChapter(id: string, state?: GameState): { chapter: Chapter; skipped: Chapter[] } | null {
  const i = CHAPTERS.findIndex((c) => c.id === id);
  const skipped: Chapter[] = [];
  for (let j = i + 1; j < CHAPTERS.length; j++) {
    const ch = CHAPTERS[j];
    if (!ch.stub && (!state || checkCondition(state, ch.if))) return { chapter: ch, skipped };
    skipped.push(CHAPTERS[j]);
  }
  return null;
}

/**
 * Every gun the crew has carried on a job up to (and including) the given point in the story:
 * what you can pick from in free roam.
 */
export function arsenalUpTo(chapterId: string, step: number, missions: Record<string, { party?: { weapons?: string[] }[] }>): string[] {
  const out: string[] = [];
  for (const ch of CHAPTERS) {
    const steps = ch.steps ?? [];
    const last = ch.id === chapterId ? step : steps.length - 1;
    steps.slice(0, last + 1).forEach((st) => {
      if (st.type !== 'mission') return;
      for (const p of missions[st.id]?.party ?? []) for (const w of p.weapons ?? []) if (!out.includes(w)) out.push(w);
    });
    if (ch.id === chapterId) break;
  }
  return out;
}

export const playableChapters = (): Chapter[] => CHAPTERS.filter((c) => !c.stub);
