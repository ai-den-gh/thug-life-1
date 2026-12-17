import { cloud, ALL_SLOTS, slotDoc } from './cloud';
import Phaser from 'phaser';
import type { Difficulty, Effects, GameState } from '../core/types';
import { cloneState, createNewState } from '../core/gameState';
import { applyEffects } from '../core/meters';
import { SaveSystem, type SlotId } from '../core/saveSystem';
import { getChapter, nextPlayableChapter, type StepType } from '../core/flow';
import { checkCondition } from '../core/meters';
import { MISSIONS } from '../data/index';

/** Free roam comes before every mission except the prison (Dez is inside) and flashbacks. */
function roamsBefore(id: string): boolean {
  const m = (MISSIONS as Record<string, { flashback?: boolean }>)[id];
  return !!m && id !== 'prologue_prison' && !m.flashback;
}

const OVERLAYS = ['Hud', 'Cinema', 'Dialogue', 'Pause', 'Minigame', 'Shop', 'Arsenal', 'Map', 'Touch'];
const COMPLETED_KEY = 'thuglife1.completedGame';
const NG_KEY = 'brickrow.newGamePlus';
const CHAPTER_KEY = 'brickrow.chapterStart.';
const STEP_SCENES: Record<StepType, string> = { mission: 'Mission', drive: 'Drive', corkboard: 'Corkboard', minigame: 'Minigame', ending: 'Ending' };
export const TOP_SCENES = Object.values(STEP_SCENES);

class Session {
  state: GameState = createNewState();
  /** Snapshot taken at the start of the current step; manual saves and retries use it. */
  checkpoint: GameState = cloneState(this.state);
  readonly saves = new SaveSystem();

  /** Hook the saves up to the player's cloud account, when this build has one configured. */
  connectCloud(): void {
    if (!cloud.enabled) return;
    this.saves.onWrite = (slot, data) => void cloud.pushSave(slot, data);
    cloud.onCloudSaves = (remote) => {
      for (const slot of ALL_SLOTS) {
        const won = this.saves.merge(slot, remote[slotDoc(slot)]);
        // ours is newer (or the cloud has none): send it up
        if (won === 'here') void cloud.pushSave(slot, this.saves.peek(slot));
      }
      this.game?.events.emit('cloud-saves');
    };
    void cloud.init();
  }

  /** Set by main.ts so the session can tell scenes that saves changed. */
  game?: Phaser.Game;
  /** The step ("chapter:step") free roam last led into, so a retry doesn't send you back to the street. */
  private roamedAt = '';
  /** A mission played on its own from the title screen (a flashback): finishing or quitting it goes back to the title. */
  standalone: string | null = null;

  newGame(difficulty: Difficulty): void {
    this.state = createNewState(difficulty);
    this.checkpoint = cloneState(this.state);
    this.standalone = null;
  }

  apply(fx: Effects | undefined): void {
    applyEffects(this.state, fx);
  }

  setFlag(name: string, v = true): void {
    this.state.flags[name] = v;
  }

  flag(name: string): boolean {
    return !!this.state.flags[name];
  }

  damageTakenMul(): number {
    // New Game+: every round after the first, they hit a quarter harder
    return { story: 0.35, standard: 0.65, noir: 999 }[this.state.difficulty] * (1 + 0.25 * (this.state.ngPlus ?? 0));
  }

  damageDealtMul(): number {
    // ...and take a little more killing
    return this.state.difficulty === 'noir' ? 999 : 1 / (1 + 0.3 * (this.state.ngPlus ?? 0));
  }

  /** New Game+ is open once you've seen an ending: what you carried out of the last run. */
  get ngPlusBase(): { money: number; items: Record<string, number>; ngPlus: number } | null {
    try { const raw = localStorage.getItem(NG_KEY); return raw ? JSON.parse(raw) : null; } catch { return null; }
  }

  /**
   * Start over with the money (stash included) and the guns and gear from the last run; the city's
   * places, rackets and side stories start fresh. The enemies are tougher each round.
   */
  newGamePlus(scene: Phaser.Scene, difficulty: Difficulty): void {
    const base = this.ngPlusBase;
    this.newGame(difficulty);
    if (base) {
      const keep = Object.entries(base.items).filter(([k]) => !/^(safe_|racket|side_|rel_|wear_|stash$|notoriety$|bounties$)/.test(k));
      this.state.items = Object.fromEntries(keep);
      this.state.money = base.money + (base.items.stash ?? 0);
      this.state.ngPlus = base.ngPlus + 1;
    }
    this.startChapter(scene, 'P');
  }

  label(): string {
    const c = getChapter(this.state.chapter);
    return `${c.id === 'P' ? 'Prologue' : c.id === 'E' ? 'Epilogue' : 'Ch.' + c.id} - ${c.title}`;
  }

  saveTo(slot: SlotId): void {
    this.saves.save(slot, this.checkpoint, this.label());
  }

  loadFrom(scene: Phaser.Scene, slot: SlotId): boolean {
    this.standalone = null;
    const s = this.saves.load(slot);
    if (!s) return false;
    this.state = s;
    if (s.step === 0) this.goto(scene, 'ChapterCard', { chapter: s.chapter });
    else this.runStep(scene);
    return true;
  }

  get completedGame(): boolean {
    try { return localStorage.getItem(COMPLETED_KEY) === '1'; } catch { return false; }
  }

  /** The state you had when you last started this chapter, if you've reached it. */
  chapterSnapshot(id: string): GameState | null {
    try { const raw = localStorage.getItem(CHAPTER_KEY + id); return raw ? (JSON.parse(raw) as GameState) : null; } catch { return null; }
  }

  /** Chapter Select: replay a chapter with the choices and meters you had there, or fresh if you never got that far. */
  replayChapter(scene: Phaser.Scene, id: string): void {
    const snap = this.chapterSnapshot(id);
    if (snap) { this.state = cloneState(snap); this.startChapter(scene, id); return; }
    this.newGame('standard');
    this.startChapter(scene, id);
  }

  markGameComplete(): void {
    try { localStorage.setItem(COMPLETED_KEY, '1'); } catch { /* ignore */ }
    // what this run carries into New Game+
    try { localStorage.setItem(NG_KEY, JSON.stringify({ money: this.state.money, items: this.state.items, ngPlus: this.state.ngPlus ?? 0 })); } catch { /* ignore */ }
  }

  /** Begin a chapter: autosave, then the newspaper/calendar card. */
  startChapter(scene: Phaser.Scene, id: string): void {
    this.state.chapter = id;
    this.state.step = 0;
    this.checkpoint = cloneState(this.state);
    this.saves.save('auto', this.state, this.label());
    // remembered for Chapter Select: replaying from here keeps your choices and meters
    try { localStorage.setItem(CHAPTER_KEY + id, JSON.stringify(this.state)); } catch { /* ignore */ }
    this.goto(scene, 'ChapterCard', { chapter: id });
  }

  runStep(scene: Phaser.Scene): void {
    const ch = getChapter(this.state.chapter);
    let step = ch.steps?.[this.state.step];
    // Skip steps whose condition doesn't hold on this playthrough.
    while (step && !checkCondition(this.state, step.if)) {
      this.state.step++;
      step = ch.steps?.[this.state.step];
    }
    if (!step) return this.finishChapter(scene);
    this.checkpoint = cloneState(this.state);
    // Between missions the city is open: roam, then walk up to the job's marker to start it.
    // (Not on a retry, which goes straight back in.)
    const at = `${this.state.chapter}:${this.state.step}`;
    if (step.type === 'mission' && this.roamedAt !== at && roamsBefore(step.id)) {
      this.roamedAt = at;
      this.goto(scene, 'Mission', { id: '__city', next: step.id, mode: 'step' });
      return;
    }
    this.roamedAt = at;
    // Drives happen out on the streets of Port Ashby, toward the next job if there is one.
    if (step.type === 'drive') {
      const steps = ch.steps ?? [];
      const after = steps.slice(this.state.step + 1).find((s) => s.type === 'mission');
      const before = [...steps.slice(0, this.state.step)].reverse().find((s) => s.type === 'mission');
      const next = steps[this.state.step + 1]?.type === 'mission' ? steps[this.state.step + 1].id : undefined;
      this.goto(scene, 'Mission', { id: '__drive', drive: step.id, next, base: (after ?? before)?.id, mode: 'step' });
      return;
    }
    this.goto(scene, STEP_SCENES[step.type], { id: step.id, mode: 'step' });
  }

  /** From free roam into the mission it was leading up to. */
  enterMission(scene: Phaser.Scene, id: string): void {
    this.goto(scene, 'Mission', { id, mode: 'step' });
  }

  /** Play one mission on its own, outside the story (the flashbacks). */
  playStandalone(scene: Phaser.Scene, id: string): void {
    this.newGame('standard');
    this.standalone = id;
    this.checkpoint = cloneState(this.state);
    this.goto(scene, 'Mission', { id, mode: 'step' });
  }

  retryStep(scene: Phaser.Scene): void {
    this.state = cloneState(this.checkpoint);
    if (this.standalone) { this.goto(scene, 'Mission', { id: this.standalone, mode: 'step' }); return; }
    this.runStep(scene);
  }

  completeStep(scene: Phaser.Scene, noRoam = false): void {
    if (this.standalone) {
      try { localStorage.setItem('brickrow.played.' + this.standalone, '1'); } catch { /* ignore */ }
      this.standalone = null;
      this.goto(scene, 'Title', {});
      return;
    }
    this.state.step++;
    // pulled up at the next job's door already: no walk around town first
    if (noRoam) this.roamedAt = `${this.state.chapter}:${this.state.step}`;
    this.runStep(scene);
  }

  private finishChapter(scene: Phaser.Scene): void {
    const next = nextPlayableChapter(this.state.chapter, this.state);
    if (!next) {
      this.markGameComplete();
      this.goto(scene, 'Title', {});
      return;
    }
    this.startChapter(scene, next.chapter.id);
  }

  /** Stop overlay scenes and switch to a top-level scene. */
  goto(scene: Phaser.Scene, key: string, data: object): void {
    // Switch after the current frame: callers often run inside a scene's own update (a camera-fade
    // callback, a timer), and tearing that scene down mid-frame leaves the rest of its update
    // touching destroyed objects.
    scene.game.events.once(Phaser.Core.Events.POST_RENDER, () => this.switchTo(scene.game, key, data));
  }

  private switchTo(game: Phaser.Game, key: string, data: object): void {
    const mgr = game.scene;
    for (const k of OVERLAYS) if (mgr.isActive(k) || mgr.isPaused(k) || mgr.isSleeping(k)) mgr.stop(k);
    for (const s of mgr.getScenes(true)) {
      const k = s.scene.key;
      if (k !== 'Debug' && k !== key && !OVERLAYS.includes(k)) mgr.stop(k);
    }
    // Paused scenes are not returned by getScenes(true).
    for (const k of TOP_SCENES) if (k !== key && mgr.isPaused(k)) mgr.stop(k);
    if (mgr.isActive(key) || mgr.isPaused(key)) mgr.stop(key);
    mgr.start(key, data);
  }
}

export const session = new Session();
