import Phaser from 'phaser';
import { HEIGHT, WIDTH } from '../config';
import { audio } from '../systems/audio';
import { txt, type Txt } from '../systems/ui';
import { finishOverlay, type OverlayData } from './overlay';
import weaponsData from '../data/weapons.json';

interface ArsenalData extends OverlayData {
  /** Gun ids you can take out, in order. */
  guns: string[];
  /** What's in your hand now (a gun id, or null for fists). */
  current: string | null;
  /** Called with the gun chosen, or null to put it away and use your fists. */
  onPick: (id: string | null) => void;
}

const WEAPONS = weaponsData as Record<string, { name: string; damage: number; magazine?: number; auto?: boolean; pellets?: number; silenced?: boolean; dual?: boolean }>;

/** Free roam: pick what to carry. 0 or click "Fists" to put the gun away; ESC to keep what you've got. */
export class ArsenalScene extends Phaser.Scene {
  constructor() { super('Arsenal'); }

  create(data: ArsenalData): void {
    this.add.rectangle(0, 0, WIDTH, HEIGHT, 0x0b0a0c, 0.86).setOrigin(0);
    txt(this, 20, 14, 'WHAT ARE YOU CARRYING?', 0xffb347, 2);
    txt(this, 20, 34, 'Click one, or press its number. ESC: keep what you have.', 0x8a8070);
    const options: (string | null)[] = [null, ...data.guns];
    const rows: Txt[] = [];
    const pick = (id: string | null): void => {
      audio.reload();
      data.onPick(id);
      finishOverlay(this, data);
    };
    options.forEach((id, i) => {
      const w = id ? WEAPONS[id] : null;
      const tags = w ? [w.auto ? 'automatic' : '', w.pellets ? 'spread' : '', w.silenced ? 'silenced' : '', w.dual ? 'two guns' : ''].filter(Boolean).join(', ') : 'gun away';
      const name = w ? w.name : 'Fists';
      const here = (id ?? null) === data.current;
      const t = txt(this, 28, 56 + i * 15, `${i}  ${name.padEnd(18, ' ')} ${tags}${here ? '   < in hand' : ''}`, here ? 0x9fc27a : 0xe8dcc0);
      t.setInteractive({ useHandCursor: true });
      t.on('pointerover', () => t.setTint(0xffb347));
      t.on('pointerout', () => t.setTint(here ? 0x9fc27a : 0xe8dcc0));
      t.on('pointerdown', () => pick(id));
      rows.push(t);
    });
    this.input.keyboard!.on('keydown', (e: KeyboardEvent) => {
      if (e.key === 'Escape' || e.key === 'v' || e.key === 'V') { finishOverlay(this, data); return; }
      const n = Number(e.key);
      if (Number.isInteger(n) && n >= 0 && n < options.length) pick(options[n]);
    });
  }
}
