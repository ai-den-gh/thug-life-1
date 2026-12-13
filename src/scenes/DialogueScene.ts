import Phaser from 'phaser';
import { HEIGHT, WIDTH } from '../config';
import { DialogueRunner, type Dialogue } from '../core/dialogueRunner';
import { session } from '../systems/session';
import { speakerInfo, txt, type Txt } from '../systems/ui';
import { sanitize } from '../systems/font';
import { audio } from '../systems/audio';

export interface DialogueData { dialogue: Dialogue; onDone?: () => void }

/** Overlay dialogue box: typewriter text, 2-4 options, timed choices. */
export class DialogueScene extends Phaser.Scene {
  private runner!: DialogueRunner;
  private onDone?: () => void;
  private nameText!: Txt;
  private bodyText!: Txt;
  private portrait!: Phaser.GameObjects.Rectangle;
  private portraitText!: Txt;
  private choiceTexts: Txt[] = [];
  private hint!: Txt;
  private timerBar!: Phaser.GameObjects.Rectangle;
  private full = '';
  private shown = 0;
  private sel = 0;
  private timeoutAt = 0;
  private timeoutTotal = 0;
  private padLock = 0;
  private inputLockUntil = 0;

  constructor() { super('Dialogue'); }

  create(data: DialogueData): void {
    this.onDone = data.onDone;
    this.runner = new DialogueRunner(data.dialogue, session.state);
    this.choiceTexts = []; // the scene is reused; last run's texts were destroyed on shutdown
    const y = HEIGHT - 84;
    this.add.rectangle(6, y, WIDTH - 12, 78, 0x0e0c12, 0.94).setOrigin(0).setStrokeStyle(1, 0x5a5040);
    this.portrait = this.add.rectangle(12, y + 6, 34, 34, 0x333333).setOrigin(0);
    this.portraitText = txt(this, 14, y + 18, '', 0x0e0c12);
    this.nameText = txt(this, 54, y + 6, '');
    this.bodyText = txt(this, 54, y + 18, '').setMaxWidth(WIDTH - 74);
    this.hint = txt(this, WIDTH - 60, y + 66, '', 0x5a5448);
    this.timerBar = this.add.rectangle(6, y - 3, 0, 2, 0xd8343a).setOrigin(0);
    for (let i = 0; i < 4; i++) {
      const t = txt(this, 60, 0, '').setInteractive({ useHandCursor: true });
      t.on('pointerover', () => this.highlight(i));
      t.on('pointerdown', () => this.pick(i));
      this.choiceTexts.push(t);
    }
    this.input.on('pointerdown', (_p: Phaser.Input.Pointer, over: Phaser.GameObjects.GameObject[]) => { if (!over.length) this.confirm(); });
    const kb = this.input.keyboard!;
    kb.on('keydown', (e: KeyboardEvent) => {
      if (this.time.now < this.inputLockUntil) return;
      const n = parseInt(e.key, 10);
      if (n >= 1 && n <= 4 && this.choosing()) this.pick(n - 1);
      else if (['ArrowUp', 'KeyW'].includes(e.code)) this.highlight(this.sel - 1);
      else if (['ArrowDown', 'KeyS'].includes(e.code)) this.highlight(this.sel + 1);
      else if (['Enter', 'Space', 'KeyE'].includes(e.code)) this.confirm();
    });
    this.inputLockUntil = this.time.now + 200;
    this.show();
  }

  private choosing(): boolean {
    return this.shown >= this.full.length && this.runner.hasChoices();
  }

  private show(): void {
    this.registry.set('speaking', this.runner?.current?.speaker ?? null);
    const node = this.runner.current;
    if (!node) return this.close();
    const sp = speakerInfo(node.speaker);
    const isNarr = node.speaker === 'NARRATOR';
    this.portrait.setVisible(!isNarr).setFillStyle(sp.color);
    this.portraitText.setVisible(!isNarr).setText(sanitize(node.speaker === 'RADIO' ? 'WPAS' : sp.name.slice(0, 4).toUpperCase()));
    this.nameText.setText(sanitize(sp.name)).setTint(sp.color).setX(isNarr ? 14 : 54);
    this.bodyText.setX(isNarr ? 14 : 54).setMaxWidth(isNarr ? WIDTH - 34 : WIDTH - 74).setTint(isNarr ? 0xc8bca0 : 0xe8dcc0);
    this.full = sanitize(node.text ?? '');
    this.shown = 0;
    this.bodyText.setText('');
    this.choiceTexts.forEach((t) => t.setVisible(false));
    this.timeoutAt = 0;
    this.timerBar.width = 0;
    this.hint.setText('');
  }

  private showChoices(): void {
    const choices = this.runner.visibleChoices();
    const lines = this.bodyText.getTextBounds().local.height;
    const top = HEIGHT - 84 + 22 + lines;
    choices.forEach((c, i) => {
      this.choiceTexts[i].setText(sanitize(`${i + 1}. ${c.text}`)).setPosition(60, top + i * 11).setVisible(true).setMaxWidth(WIDTH - 80);
    });
    this.highlight(0);
    const t = this.runner.current?.timeout;
    if (t) {
      this.timeoutTotal = t.seconds * 1000;
      this.timeoutAt = this.time.now + this.timeoutTotal;
    }
  }

  private highlight(i: number): void {
    const n = this.runner.visibleChoices().length;
    if (!n) return;
    this.sel = (i + n) % n;
    this.choiceTexts.forEach((t, j) => t.setTint(j === this.sel ? 0xffb347 : 0xa89c84));
  }

  private pick(i: number): void {
    if (!this.choosing() || i >= this.runner.visibleChoices().length) return;
    audio.click();
    this.runner.choose(i);
    this.show();
  }

  private confirm(): void {
    if (this.time.now < this.inputLockUntil) return;
    if (this.shown < this.full.length) {
      this.shown = this.full.length;
      this.bodyText.setText(this.full);
      if (this.runner.hasChoices()) this.showChoices();
      return;
    }
    if (this.runner.hasChoices()) return this.pick(this.sel);
    audio.click();
    this.runner.advance();
    this.show();
  }

  update(time: number, delta: number): void {
    if (!this.runner || this.runner.done) return;
    if (this.shown < this.full.length) {
      const before = Math.floor(this.shown);
      this.shown = Math.min(this.full.length, this.shown + delta * 0.06);
      if (Math.floor(this.shown) !== before) {
        this.bodyText.setText(this.full.slice(0, Math.floor(this.shown)));
        if (before % 2 === 0 && this.full[before] !== ' ') audio.voice(this.runner.current?.speaker);
      }
      if (this.shown >= this.full.length && this.runner.hasChoices()) this.showChoices();
    } else if (!this.runner.hasChoices()) {
      this.hint.setText(Math.floor(time / 400) % 2 ? '' : 'E / click');
    }
    if (this.timeoutAt) {
      const left = Math.max(0, this.timeoutAt - time);
      this.timerBar.width = (WIDTH - 12) * (left / this.timeoutTotal);
      if (left <= 0) {
        this.timeoutAt = 0;
        this.runner.timeout();
        this.show();
      }
    }
    const pad = this.input.gamepad?.getPad(0);
    if (pad && time > this.padLock) {
      if (pad.A) { this.confirm(); this.padLock = time + 300; }
      else if (pad.up || pad.leftStick.y < -0.5) { this.highlight(this.sel - 1); this.padLock = time + 200; }
      else if (pad.down || pad.leftStick.y > 0.5) { this.highlight(this.sel + 1); this.padLock = time + 200; }
    }
  }

  private close(): void {
    const cb = this.onDone;
    this.scene.stop();
    cb?.();
  }
}

/** Open a dialogue over the current scene. Resolves when it ends. */
export function runDialogue(scene: Phaser.Scene, dialogue: Dialogue): Promise<void> {
  return new Promise((resolve) => {
    scene.scene.launch('Dialogue', { dialogue, onDone: resolve } satisfies DialogueData);
    scene.scene.bringToTop('Dialogue');
    scene.scene.bringToTop('Debug');
  });
}

export function line(speaker: string, text: string): Dialogue {
  return { start: 'a', nodes: { a: { speaker, text } } };
}
