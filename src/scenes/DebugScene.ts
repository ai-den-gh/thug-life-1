import Phaser from 'phaser';
import { session } from '../systems/session';
import { txt, type Txt } from '../systems/ui';
import { audio } from '../systems/audio';
import { resolveEnding } from '../core/endings';
import { TOP_SCENES } from '../systems/session';

/** Always-on top scene. F1 toggles meters/flags overlay; F2 skips the current scene; M mutes. */
export class DebugScene extends Phaser.Scene {
  private text!: Txt;
  private bg!: Phaser.GameObjects.Rectangle;
  private visible = false;

  constructor() { super({ key: 'Debug', active: false }); }

  create(): void {
    this.bg = this.add.rectangle(4, 4, 200, 10, 0x000000, 0.8).setOrigin(0).setVisible(false);
    this.text = txt(this, 8, 8, '', 0x9fc27a).setVisible(false);
    const kb = this.input.keyboard!;
    kb.addCapture(['F1', 'F2', 'TAB', 'SPACE']);
    kb.on('keydown-F1', () => {
      this.visible = !this.visible;
      this.bg.setVisible(this.visible);
      this.text.setVisible(this.visible);
    });
    kb.on('keydown-F2', () => {
      if (!this.visible) return;
      const mgr = this.scene.manager;
      const cur = TOP_SCENES.find((k) => mgr.isActive(k));
      if (cur) session.completeStep(mgr.getScene(cur));
    });
    kb.on('keydown-F4', () => audio.toggleMute());
  }

  update(): void {
    if (this.scene.manager.getIndex('Debug') !== this.scene.manager.scenes.length - 1) this.scene.bringToTop();
    if (!this.visible) return;
    const s = session.state;
    const flags = Object.entries(s.flags).filter(([, v]) => v).map(([k]) => k);
    const flagLines: string[] = [];
    for (let i = 0; i < flags.length; i += 3) flagLines.push('  ' + flags.slice(i, i + 3).join(' '));
    const lines = [
      'DEBUG (F1)   F2: skip scene',
      `chapter ${s.chapter} step ${s.step}  diff ${s.difficulty}`,
      `CREW_TRUST ${s.meters.CREW_TRUST}   MO_HOPE ${s.meters.MO_HOPE}`,
      `money $${s.money}  debt $${s.debt}`,
      `choices ${JSON.stringify(s.choices)}`,
      `ending-if-now ${resolveEnding(s)}`,
      'flags:',
      ...flagLines,
    ];
    this.text.setText(lines.join('\n'));
    const b = this.text.getTextBounds().local;
    this.bg.setSize(b.width + 8, b.height + 8);
  }
}
