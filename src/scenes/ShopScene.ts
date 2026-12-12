import Phaser from 'phaser';
import { HEIGHT, WIDTH } from '../config';
import { session } from '../systems/session';
import { audio } from '../systems/audio';
import { speakerInfo, txt, type Txt } from '../systems/ui';
import { sanitize } from '../systems/font';
import type { Effects } from '../core/types';
import { finishOverlay, type OverlayData } from './overlay';
import shop from '../data/shop.json';

interface Item { id: string; name: string; desc: string; price: number; once?: boolean; effects: Effects; if?: { debtAbove?: number } }

/** Izzy's pawnshop: spend money on gear, suits, gifts or the debt. */
export class ShopScene extends Phaser.Scene {
  private rows: Txt[] = [];
  private cashText!: Txt;
  private info!: Txt;

  constructor() { super('Shop'); }

  create(data: OverlayData): void {
    this.add.rectangle(0, 0, WIDTH, HEIGHT, 0x0b0a0c, 0.92).setOrigin(0);
    txt(this, 20, 14, shop.title, 0xffb347, 2);
    const sp = speakerInfo(shop.greeting.speaker);
    txt(this, 20, 36, `${sp.name}: "${shop.greeting.text}"`, 0xc8bca0).setMaxWidth(WIDTH - 40);
    this.cashText = txt(this, 20, HEIGHT - 40, '', 0x9fc27a);
    this.info = txt(this, 20, HEIGHT - 28, '', 0xa89c84).setMaxWidth(WIDTH - 40);
    const close = txt(this, WIDTH - 70, HEIGHT - 16, '[ LEAVE ]', 0xffb347).setInteractive({ useHandCursor: true });
    close.on('pointerdown', () => finishOverlay(this, data));
    this.input.keyboard!.on('keydown-ESC', () => finishOverlay(this, data));
    this.render();
  }

  private render(): void {
    this.rows.forEach((r) => r.destroy());
    this.rows = [];
    const s = session.state;
    (shop.items as Item[]).forEach((it, i) => {
      const owned = it.once && (s.items[it.id] ?? 0) > 0;
      const hidden = it.if?.debtAbove !== undefined && s.debt <= it.if.debtAbove;
      if (hidden) return;
      const afford = s.money >= it.price;
      const label = `${it.name.padEnd(44, '.')} ${owned ? 'SOLD' : '$' + it.price}`;
      const t = txt(this, 28, 60 + i * 16, label, owned ? 0x5a5448 : afford ? 0xe8dcc0 : 0x8a5a4a);
      t.setInteractive({ useHandCursor: !owned });
      t.on('pointerover', () => { t.setTint(owned ? 0x5a5448 : 0xffb347); this.info.setText(sanitize(it.desc + (s.items[it.id] && !it.once ? `   (have ${s.items[it.id]})` : ''))); });
      t.on('pointerout', () => t.setTint(owned ? 0x5a5448 : afford ? 0xe8dcc0 : 0x8a5a4a));
      t.on('pointerdown', () => {
        if (owned) return;
        if (s.money < it.price) { audio.empty(); this.info.setText("Izzy: \"Come back when you're holding.\""); return; }
        s.money -= it.price;
        session.apply(it.effects);
        audio.pickup();
        this.render();
        this.info.setText(`Bought: ${sanitize(it.name)}`);
      });
      this.rows.push(t);
    });
    this.cashText.setText(`Cash $${s.money}     Owed to Morrow $${s.debt}`);
  }
}
