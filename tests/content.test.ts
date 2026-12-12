import { describe, expect, it } from 'vitest';

/* eslint-disable @typescript-eslint/no-explicit-any */
const ALL = import.meta.glob('../src/data/**/*.json', { eager: true, import: 'default' }) as Record<string, any>;
const load = (p: string): any => ALL[`../src/data/${p}`];
const loadDir = (dir: string): Record<string, any> =>
  Object.assign({}, ...Object.entries(ALL).filter(([k]) => k.startsWith(`../src/data/${dir}/`)).map(([, v]) => v));

const MISSIONS = loadDir('missions');
const DIALOGUE = loadDir('dialogue');
const CUTSCENES = loadDir('cutscenes');
const CHARS = load('characters.json');
const MINIGAMES = load('minigames.json');
const CHAPTERS = load('chapters.json').chapters as any[];

function walk(o: unknown, fn: (k: string, v: any) => void): void {
  if (Array.isArray(o)) o.forEach((v) => walk(v, fn));
  else if (o && typeof o === 'object') for (const [k, v] of Object.entries(o)) { fn(k, v); walk(v, fn); }
}

describe('story content', () => {
  it('loads the data', () => {
    expect(Object.keys(MISSIONS).length).toBeGreaterThan(30);
    expect(Object.keys(DIALOGUE).length).toBeGreaterThan(50);
    expect(CHAPTERS.length).toBe(17);
  });

  it('every chapter step points at existing data', () => {
    const ids: Record<string, Set<string>> = {
      mission: new Set(Object.keys(MISSIONS)),
      drive: new Set(Object.keys(load('drives.json'))),
      corkboard: new Set(Object.keys(load('corkboard.json'))),
      minigame: new Set(Object.keys(MINIGAMES)),
      ending: new Set(['final']),
    };
    for (const ch of CHAPTERS) for (const s of ch.steps ?? []) expect(ids[s.type]?.has(s.id), `chapter ${ch.id} ${s.type}:${s.id}`).toBe(true);
  });

  it('missions reference real dialogue, cutscenes, minigames and enemy types', () => {
    const bad: string[] = [];
    for (const [id, m] of Object.entries(MISSIONS)) {
      walk(m, (k, v) => {
        if (k === 'dialogue' && typeof v === 'string' && !DIALOGUE[v]) bad.push(`${id}: dialogue ${v}`);
        if (k === 'cutscene' && typeof v === 'string' && !CUTSCENES[v]) bad.push(`${id}: cutscene ${v}`);
        if (k === 'minigame' && typeof v === 'string' && !MINIGAMES[v]) bad.push(`${id}: minigame ${v}`);
      });
      for (const e of m.enemies ?? []) if (!CHARS.enemies[e.type]) bad.push(`${id}: enemy ${e.type}`);
    }
    expect(bad).toEqual([]);
  });

  it('door tiles and door entries match', () => {
    const bad: string[] = [];
    for (const [id, m] of Object.entries(MISSIONS)) {
      const rows: string[] = m.map;
      const doors = new Set((m.doors ?? []).map((d: any) => `${d.x},${d.y}`));
      rows.forEach((row, y) => [...row].forEach((c, x) => { if (c === 'D' && !doors.has(`${x},${y}`)) bad.push(`${id}: stray D ${x},${y}`); }));
      for (const d of m.doors ?? []) if (rows[d.y]?.[d.x] !== 'D') bad.push(`${id}: door ${d.x},${d.y} not on a D tile`);
    }
    expect(bad).toEqual([]);
  });

  it('branches never dead-end and never hide a line', () => {
    // the runner treats a branch as a silent jump: a line on it is never shown, and with no
    // matching branch and no fallback the conversation just stops (skipping its flags)
    const bad: string[] = [];
    for (const [id, d] of Object.entries(DIALOGUE) as [string, { nodes: Record<string, { branch?: unknown; next?: string; text?: string; choices?: unknown }> }][]) {
      for (const [nid, n] of Object.entries(d.nodes)) {
        if (!n.branch) continue;
        if (n.text) bad.push(`${id}.${nid}: text on a branch`);
        if (!n.next) bad.push(`${id}.${nid}: no fallback`);
      }
    }
    expect(bad).toEqual([]);
  });

  it('dialogue links and speakers resolve', () => {
    const speakers = new Set([...Object.keys(CHARS.speakers), ...Object.keys(CHARS.playable), 'RADIO', 'NARRATOR']);
    const bad: string[] = [];
    for (const [id, d] of Object.entries(DIALOGUE)) {
      if (!d.nodes[d.start]) bad.push(`${id}: start ${d.start}`);
      for (const [nid, n] of Object.entries<any>(d.nodes)) {
        if (n.speaker && !speakers.has(n.speaker)) bad.push(`${id}.${nid}: speaker ${n.speaker}`);
        const targets = [n.next, n.timeout?.next, ...(n.choices ?? []).map((c: any) => c.next), ...(n.branch ?? []).map((b: any) => b.next)];
        for (const t of targets) if (t && t !== 'end' && !d.nodes[t]) bad.push(`${id}.${nid}: next ${t}`);
      }
    }
    expect(bad).toEqual([]);
  });

  it('every flag a mission waits on can be set', () => {
    const set = new Set<string>();
    const used = new Map<string, string>();
    const collect = (src: string, o: unknown): void => walk(o, (k, v) => {
      if (k === 'flags') (Array.isArray(v) ? v : Object.keys(v ?? {})).forEach((f: string) => set.add(f));
      if (['openFlag', 'callFlag', 'alarmFlag', 'loudFlag'].includes(k) && typeof v === 'string') set.add(v);
      if (k === 'group' && typeof v === 'string') set.add(`CLEARED_${v}`);
      if (['completeOn', 'until', 'requiresFlag', 'notFlag', 'flag'].includes(k) && typeof v === 'string') used.set(v, src);
    });
    for (const [id, m] of Object.entries(MISSIONS)) { collect(id, m); set.add('CLEARED_start'); }
    for (const [id, d] of Object.entries(DIALOGUE)) collect(id, d);
    collect('minigames', MINIGAMES);
    collect('corkboard', load('corkboard.json'));
    collect('chapters', CHAPTERS);
    // Flags the engine sets itself.
    for (const f of ['LOUD', 'SOMEONE_SURRENDERED', 'JULIAN_CONFESSED', 'SUSPECTED', 'MORROW_HUNTS_JULIAN']) set.add(f);
    const missing = [...used].filter(([f]) => !set.has(f)).map(([f, src]) => `${f} (${src})`);
    expect(missing).toEqual([]);
  });

  it('every major choice value can be made', () => {
    const text = JSON.stringify([DIALOGUE, MISSIONS]);
    for (const [c, vals] of Object.entries({ C1: ['REAL', 'FORGED'], C2: ['BOARD', 'GO'], C4: ['TAKE', 'WALK'] }))
      for (const v of vals) expect(text, `${c}=${v}`).toMatch(new RegExp(`"${c}":"${v}"`));
    for (const v of ['ACCUSE', 'CONFRONT', 'BURY']) expect(text, `C3=${v}`).toMatch(new RegExp(`"c3":"${v}"`));
  });
});
