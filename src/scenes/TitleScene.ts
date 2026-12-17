import { ACHIEVEMENTS, unlocked } from '../systems/achievements';
import Phaser from 'phaser';
import { HEIGHT, WIDTH } from '../config';
import { Menu, txt, type MenuItem } from '../systems/ui';
import { collectibleTotal, foundSet } from '../systems/collectibles';
import { medalTally } from '../systems/report';
import { session } from '../systems/session';
import { cloud } from '../systems/cloud';
import { audio } from '../systems/audio';
import { MANUAL_SLOTS, type SlotId } from '../core/saveSystem';
import { playableChapters } from '../core/flow';
import type { Difficulty } from '../core/types';

export class TitleScene extends Phaser.Scene {
  private menu?: Menu;
  private sub: Phaser.GameObjects.GameObject[] = [];

  constructor() { super('Title'); }

  create(): void {
    this.cameras.main.fadeIn(600);
    this.add.rectangle(0, 0, WIDTH, HEIGHT, 0x0b0a0c).setOrigin(0);
    // Skyline silhouette with lit windows
    for (let i = 0; i < 26; i++) {
      const w = 14 + Math.floor(Math.random() * 22);
      const h = 40 + Math.floor(Math.random() * 90);
      const x = i * 19 - 6;
      this.add.rectangle(x, HEIGHT - h, w, h, 0x15131a).setOrigin(0);
      for (let k = 0; k < 6; k++) {
        if (Math.random() < 0.35) this.add.rectangle(x + 3 + Math.floor(Math.random() * (w - 6)), HEIGHT - h + 6 + Math.floor(Math.random() * (h - 12)), 2, 3, 0xffb347, 0.7).setOrigin(0);
      }
    }
    this.add.rectangle(0, HEIGHT - 12, WIDTH, 12, 0x0b0a0c).setOrigin(0);
    this.add.particles(0, -10, 'rain', { x: { min: 0, max: WIDTH + 80 }, speedY: { min: 260, max: 340 }, speedX: -60, lifespan: 1100, quantity: 3, frequency: 16, rotate: 12 });

    txt(this, 40, 40, 'BRICK', 0xe8dcc0, 4);
    txt(this, 40 + 6 * 6 * 4, 40, 'ROW', 0xd8343a, 4);
    txt(this, 42, 80, 'PORT ASHBY  -  1939', 0xffb347);
    txt(this, 42, 92, 'A crime drama in three men', 0x8a8070);

    const saves = session.saves;
    const items: MenuItem[] = [
      { label: 'New Game', action: () => this.difficultyMenu() },
      ...(session.ngPlusBase ? [{ label: `New Game+ (round ${session.ngPlusBase.ngPlus + 2}, $${session.ngPlusBase.money + (session.ngPlusBase.items.stash ?? 0)} carried)`, action: () => this.difficultyMenu(true) }] : []),
      { label: 'Continue (autosave)', action: () => this.loadSlot('auto'), disabled: !saves.peek('auto') },
      { label: 'Load Game', action: () => this.loadMenu(), disabled: !MANUAL_SLOTS.some((s) => saves.peek(s)) },
      { label: 'Chapter Select', action: () => this.chapterMenu(), disabled: !session.completedGame },
      { label: 'Extras', action: () => this.extrasMenu() },
      { label: 'Controls', action: () => { this.scene.launch('Controls', { from: this.scene.key }); this.scene.pause(); } },
      { label: 'Settings', action: () => { this.scene.launch('Settings', { from: this.scene.key }); this.scene.pause(); } },
    ];
    if (cloud.enabled) {
      // accounts: sign in to keep your saves and endings in the cloud, across devices
      const who = cloud.user ? cloud.user.displayName ?? cloud.user.email ?? 'Player' : null;
      items.push(who
        ? { label: `Sign out (${who.slice(0, 22)})`, action: () => void cloud.signOut() }
        : { label: 'Sign in with Google - cloud saves', action: () => void cloud.signIn() });
      // refresh the menu when the player signs in or out, or their cloud saves arrive
      let first = true;
      const off = cloud.onChange(() => { if (first) { first = false; return; } this.scene.restart(); });
      const onSaves = (): void => { this.scene.restart(); };
      this.game.events.on('cloud-saves', onSaves);
      this.events.once('shutdown', () => { off(); this.game.events.off('cloud-saves', onSaves); });
    }
    this.menu = new Menu(this, 52, 130, items);
    txt(this, 8, HEIGHT - 11, 'WASD move - mouse aim - click shoot - E use - Esc pause - F4 mute', 0x5a5448);

    const unlock = (): void => { audio.unlock(); audio.playTheme('title'); };
    this.input.once('pointerdown', unlock);
    this.input.keyboard!.once('keydown', unlock);
    if (audio.ctx) audio.playTheme('title');
  }

  private clearSub(): void {
    this.menu?.destroy();
    this.sub.forEach((o) => o.destroy());
    this.sub = [];
  }

  private back(): void {
    this.scene.restart();
  }

  private difficultyMenu(plus = false): void {
    this.clearSub();
    this.sub.push(txt(this, 52, 116, 'DIFFICULTY', 0x8a8070));
    const pick = (d: Difficulty) => () => {
      audio.unlock();
      if (plus) { session.newGamePlus(this, d); return; }
      session.newGame(d); session.startChapter(this, 'P');
    };
    this.menu = new Menu(this, 52, 130, [
      { label: 'Story    - half damage taken', action: pick('story') },
      { label: 'Standard - lethal both ways', action: pick('standard') },
      { label: 'Noir     - one hit kills, both ways', action: pick('noir') },
      { label: 'Back', action: () => this.back() },
    ]);
  }

  /** Every achievement; the hidden one stays a question mark until it's earned. */
  private extrasMenu(): void {
    this.clearSub();
    this.menu = new Menu(this, 52, 130, [
      { label: 'Opening Film', action: () => session.goto(this, 'Opening', {}) },
      { label: 'Flashbacks', action: () => this.flashbackMenu() },
      { label: `Collectibles (${foundSet().size}/${collectibleTotal()})   Gold medals: ${medalTally().gold}`, action: () => undefined },
      { label: `Achievements (${unlocked().size}/${ACHIEVEMENTS.length})`, action: () => this.achievementsMenu() },
      { label: 'Back', action: () => this.back() },
    ]);
  }

  /** Playable memories from before Ashby State, opened as the story reaches them. */
  private flashbackMenu(): void {
    this.clearSub();
    const done = session.completedGame;
    const fb = (id: string, name: string, from: string): MenuItem => {
      const open = done || !!session.chapterSnapshot(from);
      let played = false;
      try { played = !!localStorage.getItem('brickrow.played.' + id); } catch { /* ignore */ }
      return open
        ? { label: `${played ? '* ' : '  '}${name}`, action: () => session.playStandalone(this, id) }
        : { label: `  ??? (reach Chapter ${from})`, action: () => undefined, disabled: true };
    };
    this.menu = new Menu(this, 52, 130, [
      fb('fb_stickball', '1929 - Stickball on Brick Row', '2'),
      fb('fb_first_job', '1930 - The First Job', '6'),
      { label: 'Back', action: () => this.extrasMenu() },
    ]);
  }

  private achievementsMenu(): void {
    this.clearSub();
    this.sub.push(txt(this, 52, 116, 'ACHIEVEMENTS', 0x8a8070));
    const got = unlocked();
    ACHIEVEMENTS.forEach((a, i) => {
      const have = got.has(a.id);
      const y = 130 + i * 18;
      const name = have || !a.hidden ? a.name : '? ? ?';
      const desc = have || !a.hidden ? a.desc : 'Hidden until you find it.';
      this.sub.push(txt(this, 52, y, (have ? '* ' : '  ') + name, have ? 0xffb347 : 0x6a6458));
      this.sub.push(txt(this, 64, y + 8, desc, have ? 0xa89c84 : 0x4a4438));
    });
    this.menu = new Menu(this, 52, 130 + ACHIEVEMENTS.length * 18 + 4, [{ label: 'Back', action: () => this.back() }]);
  }

  private loadMenu(): void {
    this.clearSub();
    this.sub.push(txt(this, 52, 116, 'LOAD', 0x8a8070));
    const items: MenuItem[] = (['auto', ...MANUAL_SLOTS] as SlotId[]).map((slot) => {
      const d = session.saves.peek(slot);
      const name = slot === 'auto' ? 'Auto  ' : `Slot ${slot}`;
      return { label: d ? `${name} - ${d.label}` : `${name} - empty`, action: () => this.loadSlot(slot), disabled: !d };
    });
    items.push({ label: 'Back', action: () => this.back() });
    this.menu = new Menu(this, 52, 130, items);
  }

  private chapterMenu(): void {
    this.clearSub();
    // the list is long: cover the tagline and the key hint so it has the screen to itself
    this.sub.push(this.add.rectangle(0, 100, WIDTH, HEIGHT - 100, 0x0b0a0c, 0.9).setOrigin(0));
    this.sub.push(txt(this, 52, 104, 'CHAPTER SELECT', 0x8a8070));
    this.sub.push(txt(this, 230, 104, '* = your own run (choices kept)', 0x6a6458));
    const items: MenuItem[] = playableChapters().map((c) => ({
      label: `${session.chapterSnapshot(c.id) ? '* ' : '  '}${c.id === 'P' ? 'Prologue' : c.id === 'E' ? 'Epilogue' : 'Chapter ' + c.id}${c.id === 'E' ? '' : ' - ' + c.title}`,
      action: () => { audio.unlock(); session.replayChapter(this, c.id); },
    }));
    items.push({ label: 'Back', action: () => this.back() });
    this.menu = new Menu(this, 52, 115, items, 8);
  }

  private loadSlot(slot: SlotId): void {
    audio.unlock();
    session.loadFrom(this, slot);
  }
}
