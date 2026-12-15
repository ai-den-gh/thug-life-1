import Phaser from 'phaser';
import { HEIGHT, WIDTH } from '../config';
import { Menu, txt, type MenuItem } from '../systems/ui';
import { session } from '../systems/session';
import { MANUAL_SLOTS, type SlotId } from '../core/saveSystem';

export class PauseScene extends Phaser.Scene {
  private menu?: Menu;
  private extra: Phaser.GameObjects.GameObject[] = [];
  private parentKey = 'Mission';

  constructor() { super('Pause'); }

  create(data: { parent: string }): void {
    this.parentKey = data.parent;
    this.add.rectangle(0, 0, WIDTH, HEIGHT, 0x0b0a0c, 0.86).setOrigin(0);
    txt(this, 40, 24, 'PAUSED', 0xe8dcc0, 2);
    txt(this, 40, 46, session.label(), 0x8a8070);
    const s = session.state;
    txt(this, 280, 28, 'OWED TO GUS MORROW', 0x8a8070);
    txt(this, 280, 40, `$${s.debt.toLocaleString('en-US')}`, 0xd8343a, 2);
    txt(this, 280, 62, `Cash on hand: $${s.money.toLocaleString('en-US')}`, 0xe8dcc0);
    txt(this, 40, HEIGHT - 24, 'Saves resume from the start of the current scene.', 0x5a5448);
    this.input.keyboard!.on('keydown-ESC', () => this.resume());
    this.main();
  }

  private reset(): void {
    this.menu?.destroy();
    this.extra.forEach((o) => o.destroy());
    this.extra = [];
  }

  private main(): void {
    this.reset();
    this.menu = new Menu(this, 52, 80, [
      { label: 'Resume', action: () => this.resume() },
      { label: 'Save Game', action: () => this.slots('save') },
      { label: 'Load Game', action: () => this.slots('load') },
      { label: 'Retry Scene', action: () => session.retryStep(this) },
      { label: 'Controls', action: () => this.controls() },
      { label: 'Quit to Title', action: () => session.goto(this, 'Title', {}) },
    ]);
  }

  private slots(mode: 'save' | 'load'): void {
    this.reset();
    this.extra.push(txt(this, 52, 66, mode === 'save' ? 'SAVE TO SLOT' : 'LOAD', 0x8a8070));
    const list: SlotId[] = mode === 'save' ? MANUAL_SLOTS : ['auto', ...MANUAL_SLOTS];
    const items: MenuItem[] = list.map((slot) => {
      const d = session.saves.peek(slot);
      const name = slot === 'auto' ? 'Auto  ' : `Slot ${slot}`;
      const when = d ? new Date(d.savedAt).toLocaleString() : '';
      return {
        label: d ? `${name} - ${d.label}  (${when})` : `${name} - empty`,
        disabled: mode === 'load' && !d,
        action: () => {
          if (mode === 'save') { session.saveTo(slot); this.slots('save'); this.extra.push(txt(this, 52, 160, 'Saved.', 0x9fc27a)); }
          else session.loadFrom(this, slot);
        },
      };
    });
    items.push({ label: 'Back', action: () => this.main() });
    this.menu = new Menu(this, 52, 80, items);
  }

  private controls(): void {
    this.reset();
    const lines = [
      'WASD / left stick ........ move      Shift ...... sprint',
      'Mouse / right stick ...... aim       Click / RT . shoot',
      'F / right click / RB ..... melee     R .......... reload',
      'Q / Y .................... ability   E / A ...... use (hold)',
      'TAB, 1-3 / LB ............ switch character',
      'Space / B ................ slide (Mo)  C / wheel . weapon',
      'X ........................ gun away / out   V ... choose your gun (3 each)',
      'H / dpad down ............ first-aid kit   G ... Molotov',
      'Esc / Start .............. pause     M .......... mute',
      'F1 ....................... debug overlay (F2 skip scene)',
    ];
    lines.forEach((l, i) => this.extra.push(txt(this, 40, 70 + i * 11, l, 0xc8bca0)));
    this.menu = new Menu(this, 52, 180, [{ label: 'Back', action: () => this.main() }]);
  }

  private resume(): void {
    this.scene.stop();
    this.scene.resume(this.parentKey);
    if (this.parentKey === 'Mission') this.scene.resume('Hud');
  }
}
