import Phaser from 'phaser';
import { HEIGHT, WIDTH } from '../config';
import { audio } from '../systems/audio';
import { txt, type Txt } from '../systems/ui';
import { ACTIONS, RESERVED, bindKey, keyLabel, keyName, resetKeys, setSetting, settings, type Action } from '../systems/settings';

interface Row { label: () => string; left?: () => void; right?: () => void; press?: () => void }

/**
 * Settings: volumes, screen shake, touch controls, and key bindings. Up/down (or the mouse) picks a
 * line, left/right changes it, Enter/click opens it. Opened from the title screen and the pause menu.
 */
export class SettingsScene extends Phaser.Scene {
  private rows: Row[] = [];
  private texts: Txt[] = [];
  private index = 0;
  private cursor!: Txt;
  private from = 'Title';
  private page: 'main' | 'keys' = 'main';
  private waiting: Action | null = null;
  private note!: Txt;

  constructor() { super('Settings'); }

  create(data: { from: string }): void {
    this.from = data.from;
    this.page = 'main';
    this.waiting = null;
    this.add.rectangle(0, 0, WIDTH, HEIGHT, 0x0b0a0c, 0.95).setOrigin(0);
    txt(this, WIDTH / 2, 10, 'SETTINGS', 0xffb347, 2).setOrigin(0.5, 0);
    this.cursor = txt(this, 0, 0, '>', 0xffb347);
    this.note = txt(this, WIDTH / 2, HEIGHT - 14, '', 0x8a8070).setOrigin(0.5, 0);
    this.build();
    const kb = this.input.keyboard!;
    kb.on('keydown', (e: KeyboardEvent) => this.onKey(e));
  }

  private bar(v: number): string {
    const n = Math.round(v * 10);
    return '[' + '#'.repeat(n) + '-'.repeat(10 - n) + ']';
  }

  private build(): void {
    this.texts.forEach((t) => t.destroy());
    this.texts = [];
    const step = (k: 'music' | 'sfx', d: number) => () => { setSetting(k, Phaser.Math.Clamp(Math.round((settings[k] + d) * 10) / 10, 0, 1)); audio.applyVolumes(); audio.click(); };
    if (this.page === 'main') {
      this.rows = [
        { label: () => `Music volume      ${this.bar(settings.music)}`, left: step('music', -0.1), right: step('music', 0.1) },
        { label: () => `Sound effects     ${this.bar(settings.sfx)}`, left: step('sfx', -0.1), right: step('sfx', 0.1) },
        { label: () => `Screen shake      ${settings.shake ? 'ON' : 'OFF'}`, press: () => setSetting('shake', !settings.shake) },
        { label: () => `Touch controls    ${settings.touch.toUpperCase()}`, press: () => setSetting('touch', settings.touch === 'auto' ? 'on' : settings.touch === 'on' ? 'off' : 'auto') },
        { label: () => 'Key bindings...', press: () => { this.page = 'keys'; this.index = 0; this.build(); } },
        { label: () => 'Back', press: () => this.close() },
      ];
      this.note.setText('Left/right to change - Enter to toggle - ESC to go back');
    } else {
      const acts = Object.keys(ACTIONS) as Action[];
      this.rows = [
        ...acts.map((a): Row => ({
          label: () => `${ACTIONS[a].label.padEnd(20)} ${this.waiting === a ? '[ press a key ]' : keyLabel(settings.keys[a])}`,
          press: () => { this.waiting = a; this.note.setText('Press the new key (ESC cancels)'); },
        })),
        { label: () => 'Reset to defaults', press: () => resetKeys() },
        { label: () => 'Back', press: () => { this.page = 'main'; this.index = 4; this.build(); } },
      ];
      this.note.setText('Enter on a line, then press the key you want');
    }
    const y0 = this.page === 'main' ? 60 : 32;
    const gap = this.page === 'main' ? 16 : 13;
    this.rows.forEach((r, i) => {
      const t = txt(this, 80, y0 + i * gap, r.label(), 0xe8dcc0);
      t.setInteractive({ useHandCursor: true });
      t.on('pointerover', () => { if (!this.waiting) this.select(i); });
      t.on('pointerdown', (p: Phaser.Input.Pointer) => {
        if (this.waiting) return;
        this.select(i);
        // click left half of a slider to lower it, right half to raise it
        if (r.left && r.right) (p.x < t.x + t.width * 0.75 ? r.left : r.right)();
        else r.press?.();
        this.refresh();
      });
      this.texts.push(t);
    });
    this.index = Math.min(this.index, this.rows.length - 1);
    this.select(this.index);
  }

  private refresh(): void {
    if (!this.scene.isActive()) return;
    this.rows.forEach((r, i) => this.texts[i]?.setText(r.label()));
  }

  private select(i: number): void {
    this.index = i;
    const t = this.texts[i];
    if (t) this.cursor.setPosition(t.x - 10, t.y);
  }

  private onKey(e: KeyboardEvent): void {
    if (this.waiting) {
      const a = this.waiting;
      this.waiting = null;
      if (e.code !== 'Escape') {
        const k = keyName(e);
        if (!k || RESERVED.includes(k)) this.note.setText('That key is taken by movement or menus. Try another.');
        else { bindKey(a, k); audio.click(); this.note.setText(`${ACTIONS[a].label}: ${keyLabel(k)}`); }
      } else this.note.setText('Enter on a line, then press the key you want');
      this.refresh();
      return;
    }
    const r = this.rows[this.index];
    if (e.code === 'ArrowUp' || e.code === 'KeyW') this.select((this.index + this.rows.length - 1) % this.rows.length);
    else if (e.code === 'ArrowDown' || e.code === 'KeyS') this.select((this.index + 1) % this.rows.length);
    else if (e.code === 'ArrowLeft' || e.code === 'KeyA') r.left?.();
    else if (e.code === 'ArrowRight' || e.code === 'KeyD') r.right?.();
    else if (e.code === 'Enter' || e.code === 'Space' || e.code === 'KeyE') { audio.click(); r.press?.(); }
    else if (e.code === 'Escape') {
      if (this.page === 'keys') { this.page = 'main'; this.index = 4; this.build(); } else this.close();
      return;
    }
    this.refresh();
  }

  private close(): void {
    audio.click();
    this.scene.stop();
    this.scene.resume(this.from);
  }
}
