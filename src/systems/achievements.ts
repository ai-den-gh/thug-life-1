/** Achievements: one for each ending. Kept in this browser, apart from the save slots. */
export interface Achievement { id: string; name: string; desc: string; hidden?: boolean }

export const ACHIEVEMENTS: Achievement[] = [
  { id: 'BROTHERS', name: 'Brothers', desc: 'Put Mo on the train. All three of them made it.' },
  { id: 'PRICE_OF_SILENCE', name: 'The Price of Silence', desc: 'Accuse Julian, then walk away from the crown.' },
  { id: 'KINGPIN', name: 'Kingpin', desc: "Take Gus Morrow's chair." },
  { id: 'RAT', name: 'The Rat', desc: 'Let the real ledger reach the Bureau.' },
  { id: 'LAST_SUMMER', name: 'Last Summer', desc: 'Walk away with nothing.' },
  { id: 'NOBODY', name: 'Nobody Walks Away', desc: 'Betray each other at every turn.', hidden: true },
];

const KEY = 'thuglife1.achievements';

export function unlocked(): Set<string> {
  try { return new Set(JSON.parse(localStorage.getItem(KEY) ?? '[]') as string[]); } catch { return new Set(); }
}

/** Unlock an achievement; true when it is new. */
export function unlock(id: string): boolean {
  const got = unlocked();
  if (got.has(id)) return false;
  got.add(id);
  try { localStorage.setItem(KEY, JSON.stringify([...got])); } catch { /* private mode: it just won't stick */ }
  return true;
}
