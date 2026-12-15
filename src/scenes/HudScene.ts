import Phaser from 'phaser';
import { audio } from '../systems/audio';
import { HEIGHT, WIDTH } from '../config';
import charactersData from '../data/characters.json';
import { RADIO } from '../data/index';
import { session } from '../systems/session';
import { speakerInfo, txt, type Txt } from '../systems/ui';
import { sanitize } from '../systems/font';
import type { MissionScene } from './MissionScene';

const PLAYABLE = charactersData.playable as Record<string, { name: string; short: string; ability: { name: string; cooldown: number } }>;

interface PartySlot { bg: Phaser.GameObjects.Rectangle; name: Txt; hp: Phaser.GameObjects.Rectangle; ab: Phaser.GameObjects.Rectangle }

/** Screen-space HUD for missions: party, ammo, objective, barks, prompts, radio ticker, letterbox, overlays. */
export class HudScene extends Phaser.Scene {
  mission!: MissionScene;
  padAim = false;
  private slots: PartySlot[] = [];
  private objective!: Txt;
  private objBg!: Phaser.GameObjects.Rectangle;
  private weaponText!: Txt;
  private ammoText!: Txt;
  private medText!: Txt;
  private promptText!: Txt;
  private promptBar!: Phaser.GameObjects.Rectangle;
  private barkBg!: Phaser.GameObjects.Rectangle;
  private barkName!: Txt;
  private barkText!: Txt;
  private barkQueue: { speaker: string; text: string }[] = [];
  private barkUntil = 0;
  private cross!: Phaser.GameObjects.Image;
  private bars: Phaser.GameObjects.Rectangle[] = [];
  private tint!: Phaser.GameObjects.Rectangle;
  private weather: Phaser.GameObjects.Particles.ParticleEmitter[] = [];
  private ticker?: Txt;
  private tickerLines: string[] = [];
  private tickerIdx = 0;
  private toastText!: Txt;
  private abilityFlash!: Txt;
  private titleCard!: Txt;

  constructor() { super('Hud'); }

  create(data: { mission: MissionScene }): void {
    this.mission = data.mission;
    this.barkQueue = [];
    this.barkUntil = 0;
    this.slots = [];
    const m = this.mission.m;

    this.tint = this.add.rectangle(0, 0, WIDTH, HEIGHT, 0x3a5a8a, 0).setOrigin(0);
    this.weather = [];
    if (m.rain) {
      this.weather.push(this.add.particles(0, -10, 'rain', { x: { min: -40, max: WIDTH + 80 }, speedY: { min: 280, max: 360 }, speedX: -50, lifespan: 900, quantity: 2, frequency: 16, rotate: 9, alpha: 0.7 }));
      // drops landing: little rings that open and fade on the ground
      this.weather.push(this.add.particles(0, 0, 'splash', { x: { min: 0, max: WIDTH }, y: { min: 20, max: HEIGHT }, lifespan: 260, quantity: 2, frequency: 30, scale: { start: 0.4, end: 1.3 }, alpha: { start: 0.55, end: 0 } }));
    }
    if (m.snow) {
      this.weather.push(this.add.particles(0, -10, 'snow', { x: { min: -40, max: WIDTH + 40 }, speedY: { min: 25, max: 55 }, speedX: { min: -20, max: 10 }, lifespan: 7000, quantity: 1, frequency: 70, alpha: { min: 0.5, max: 0.95 } }));
    }
    if (m.flashback) {
      const grain = this.add.graphics();
      this.events.on('update', () => {
        grain.clear();
        for (let i = 0; i < 60; i++) grain.fillStyle(Math.random() < 0.5 ? 0x000000 : 0xfff0d0, 0.25).fillRect(Math.random() * WIDTH, Math.random() * HEIGHT, 1, 1);
        if (Math.random() < 0.1) grain.fillStyle(0x000000, 0.2).fillRect(Math.random() * WIDTH, 0, 1, HEIGHT);
      });
      txt(this, WIDTH - 60, HEIGHT - 12, 'MEMORY', 0xc8a070);
    }
    // party
    this.mission.party.forEach((_, i) => {
      const x = 4 + i * 76;
      const bg = this.add.rectangle(x, 4, 72, 22, 0x0e0c12, 0.8).setOrigin(0).setStrokeStyle(1, 0x3a3630);
      const name = txt(this, x + 4, 6, '');
      this.add.rectangle(x + 4, 16, 64, 3, 0x3a1a1a).setOrigin(0);
      const hp = this.add.rectangle(x + 4, 16, 64, 3, 0x9fc27a).setOrigin(0);
      this.add.rectangle(x + 4, 21, 64, 2, 0x2a2620).setOrigin(0);
      const ab = this.add.rectangle(x + 4, 21, 64, 2, 0xffb347).setOrigin(0);
      this.slots.push({ bg, name, hp, ab });
    });
    // objective
    this.objBg = this.add.rectangle(WIDTH - 4, 4, 10, 14, 0x0e0c12, 0.8).setOrigin(1, 0);
    this.objective = txt(this, WIDTH - 8, 7, '', 0xffb347).setOrigin(1, 0);
    // weapon
    this.add.rectangle(4, HEIGHT - 28, 120, 24, 0x0e0c12, 0.8).setOrigin(0).setStrokeStyle(1, 0x3a3630).setName('wbox');
    this.weaponText = txt(this, 8, HEIGHT - 25, '');
    this.ammoText = txt(this, 8, HEIGHT - 15, '', 0xe8dcc0);
    this.medText = txt(this, 130, HEIGHT - 15, '', 0xc8bca0);
    // prompt
    this.promptText = txt(this, WIDTH / 2, HEIGHT - 70, '', 0xe8dcc0).setOrigin(0.5, 0);
    this.add.rectangle(WIDTH / 2 - 40, HEIGHT - 58, 80, 3, 0x2a2620).setOrigin(0).setVisible(false).setName('pbg');
    this.promptBar = this.add.rectangle(WIDTH / 2 - 40, HEIGHT - 58, 0, 3, 0xffb347).setOrigin(0);
    // barks
    this.barkBg = this.add.rectangle(WIDTH / 2, HEIGHT - 46, 360, 26, 0x0e0c12, 0.85).setOrigin(0.5, 0).setVisible(false);
    this.barkName = txt(this, WIDTH / 2 - 174, HEIGHT - 43, '');
    this.barkText = txt(this, WIDTH / 2 - 174, HEIGHT - 33, '').setMaxWidth(348);
    // toast / ability
    this.toastText = txt(this, WIDTH / 2, 40, '', 0x9fc27a).setOrigin(0.5, 0);
    this.abilityFlash = txt(this, WIDTH / 2, 90, '', 0xffb347, 2).setOrigin(0.5).setAlpha(0);
    // ticker
    if (m.radioTicker && m.radioDate) {
      this.tickerLines = (RADIO[m.radioDate] ?? []).map((l) => sanitize(l.text));
      this.add.rectangle(0, 30, WIDTH, 11, 0x0e0c12, 0.75).setOrigin(0);
      txt(this, 3, 31, 'WPAS', 0xd8343a);
      this.ticker = txt(this, WIDTH, 31, '', 0xe8c070);
      const mask = this.make.graphics({}, false).fillRect(30, 30, WIDTH - 30, 11);
      this.ticker.setMask(mask.createGeometryMask());
      this.nextTicker();
    }
    // letterbox
    this.bars = [this.add.rectangle(0, -30, WIDTH, 30, 0x000000).setOrigin(0), this.add.rectangle(0, HEIGHT, WIDTH, 30, 0x000000).setOrigin(0)];
    this.cross = this.add.image(0, 0, 'cross').setTint(0xe8dcc0);
    // title card
    this.titleCard = txt(this, WIDTH / 2, HEIGHT / 2 - 30, m.title.toUpperCase(), 0xe8dcc0).setOrigin(0.5);
    this.tweens.add({ targets: this.titleCard, alpha: 0, delay: 2200, duration: 800 });
  }

  private nextTicker(): void {
    if (!this.ticker || !this.tickerLines.length) return;
    const s = this.tickerLines[this.tickerIdx % this.tickerLines.length];
    this.tickerIdx++;
    this.ticker.setText(s).setX(WIDTH);
    const w = s.length * 6;
    this.tweens.add({ targets: this.ticker, x: 30 - w, duration: (WIDTH + w) * 22, onComplete: () => this.time.delayedCall(1200, () => this.nextTicker()) });
  }

  bark(speaker: string, text: string): void {
    this.barkQueue.push({ speaker, text });
  }

  toast(s: string): void {
    this.toastText.setText(sanitize(s)).setAlpha(1);
    this.tweens.killTweensOf(this.toastText);
    this.tweens.add({ targets: this.toastText, alpha: 0, delay: 1200, duration: 500 });
  }

  flashAbility(name: string): void {
    this.abilityFlash.setText(name).setAlpha(1).setScale(1.4);
    this.tweens.add({ targets: this.abilityFlash, alpha: 0, scale: 1, duration: 900 });
  }

  setLetterbox(on: boolean): void {
    this.tweens.add({ targets: this.bars[0], y: on ? 0 : -30, duration: 400 });
    this.tweens.add({ targets: this.bars[1], y: on ? HEIGHT - 30 : HEIGHT, duration: 400 });
  }

  headline(text: string, sub: string): Promise<void> {
    return new Promise((resolve) => {
      const c = this.add.container(WIDTH / 2, HEIGHT / 2).setScale(0.05).setDepth(100);
      c.add(this.add.rectangle(0, 0, 320, 150, 0xe8dcc0).setStrokeStyle(2, 0x8a8070));
      c.add(txt(this, -148, -66, 'THE ASHBY EVENING STAR  -  EXTRA', 0x15131a));
      c.add(this.add.rectangle(0, -54, 300, 1, 0x15131a));
      c.add(txt(this, -148, -46, text, 0x15131a, 2).setMaxWidth(296));
      c.add(txt(this, -148, 10, sub, 0x4a4436).setMaxWidth(296));
      for (let i = 0; i < 5; i++) c.add(this.add.rectangle(-148, 34 + i * 6, 290 - (i * 37) % 60, 2, 0x9a9080).setOrigin(0));
      this.tweens.add({ targets: c, scale: 1, angle: 720 - 4, duration: 1100, ease: 'Cubic.out' });
      this.time.delayedCall(3600, () => {
        this.tweens.add({ targets: c, alpha: 0, duration: 400, onComplete: () => { c.destroy(); resolve(); } });
      });
    });
  }

  showFail(msg: string): void {
    this.add.rectangle(0, 0, WIDTH, HEIGHT, 0x2a0000, 0.6).setOrigin(0).setDepth(200);
    txt(this, WIDTH / 2, 100, msg, 0xd8343a, 2).setOrigin(0.5).setDepth(201);
    txt(this, WIDTH / 2, 128, 'Deaths are permanent. Try it again.', 0xc8bca0).setOrigin(0.5).setDepth(201);
    const retry = txt(this, WIDTH / 2, 150, '> Retry from the start of this scene (E / click)', 0xffb347).setOrigin(0.5).setDepth(201);
    retry.setInteractive({ useHandCursor: true });
    const go = (): void => session.retryStep(this);
    this.time.delayedCall(700, () => {
      retry.on('pointerdown', go);
      this.input.once('pointerdown', go);
      this.input.keyboard!.once('keydown-E', go);
      this.input.keyboard!.once('keydown-ENTER', go);
    });
  }

  update(time: number): void {
    const ms = this.mission;
    if (!ms || !ms.active) return;
    // no rain under a roof: it stops (and the last drops clear) when you step inside
    const indoors = ms.isIndoors();
    for (const w of this.weather) {
      if (indoors && w.emitting) w.stop();
      else if (!indoors && !w.emitting) w.start();
    }
    audio.rainMuffled(indoors);
    // party
    ms.party.forEach((c, i) => {
      const s = this.slots[i];
      const vis = c.joined;
      [s.bg, s.name, s.hp, s.ab].forEach((o) => o.setVisible(vis));
      if (!vis) return;
      const p = PLAYABLE[c.charId!];
      const isActive = c === ms.active;
      const multi = ms.party.filter((q) => q.joined).length > 1;
      s.bg.setStrokeStyle(1, isActive ? 0xffb347 : 0x3a3630);
      s.name.setText(`${multi ? i + 1 + ' ' : ''}${p.short}`).setTint(isActive ? 0xffb347 : 0xa89c84);
      const frac = Math.max(0, c.hp / c.maxHp);
      s.hp.width = 64 * frac;
      s.hp.fillColor = frac > 0.5 ? 0x9fc27a : frac > 0.25 ? 0xe0b040 : 0xc8503a;
      const cd = p.ability.cooldown * 1000;
      const left = Math.max(0, c.abilityReadyAt - time);
      s.ab.width = 64 * (1 - left / cd);
      s.ab.fillColor = left <= 0 ? 0xffb347 : 0x6a5a40;
    });
    // weapon
    const a = ms.active;
    const w = a.weapon;
    const p = PLAYABLE[a.charId!];
    (this.children.getByName('wbox') as Phaser.GameObjects.Rectangle).setVisible(!!w);
    if (!w) { this.weaponText.setText(''); this.ammoText.setText(''); }
    if (w) {
      this.weaponText.setText(sanitize(w.def.name));
      if (w.melee) this.ammoText.setText('melee').setTint(0xa89c84);
      else if (w.reloading) this.ammoText.setText('reloading...').setTint(0xffb347);
      else this.ammoText.setText(`${w.mag} / ${w.reserve}${w.mag === 0 ? '   R to reload' : ''}`).setTint(w.mag === 0 ? 0xc8503a : 0xe8dcc0);
    }
    const abLeft = Math.max(0, a.abilityReadyAt - time);
    const mol = session.state.items.molotov ?? 0;
    const hasCombat = ms.party.some((c) => c.weapons.length || c.melee);
    this.medText.setVisible(hasCombat).setText(`+${ms.medkits} (H)   Q ${p.ability.name}${abLeft > 0 ? ' ' + Math.ceil(abLeft / 1000) + 's' : ' READY'}${mol ? `   G Molotov x${mol}` : ''}`);
    // objective
    const obj = ms.currentObjective();
    this.objective.setText(obj ? sanitize(obj) : '');
    this.objBg.setVisible(!!obj).width = this.objective.width + 10;
    // prompt
    const pr = ms.prompt;
    if (pr) {
      this.promptText.setText(sanitize(`[E] ${pr.label}${pr.hold ? ' (hold)' : ''}`));
      const pbg = this.children.getByName('pbg') as Phaser.GameObjects.Rectangle;
      pbg.setVisible(pr.hold > 0);
      this.promptBar.width = pr.hold > 0 ? 80 * Math.min(1, ms.holdProgress / pr.hold) : 0;
    } else {
      this.promptText.setText('');
      (this.children.getByName('pbg') as Phaser.GameObjects.Rectangle).setVisible(false);
      this.promptBar.width = 0;
    }
    // barks (held while a dialogue box is open)
    const talking = this.scene.isActive('Dialogue');
    [this.barkBg, this.barkName, this.barkText].forEach((o) => o.setAlpha(talking ? 0 : 1));
    if (talking) this.barkUntil = Math.max(this.barkUntil, time + 400);
    else if (time > this.barkUntil) {
      const next = this.barkQueue.shift();
      if (next) {
        const sp = speakerInfo(next.speaker);
        this.barkBg.setVisible(true);
        this.barkName.setText(sanitize(sp.name)).setTint(sp.color);
        this.barkText.setText(sanitize(next.text));
        audio.chatter(next.speaker, next.text);
        this.barkBg.height = this.barkText.height + 16;
        this.barkUntil = time + Math.max(2600, next.text.length * 60);
      } else if (this.barkBg.visible) {
        this.barkBg.setVisible(false);
        this.barkName.setText('');
        this.barkText.setText('');
      }
    }
    // tint for quick draw
    this.tint.fillAlpha = ms.enemyTime < 1 ? 0.18 : 0;
    // crosshair
    const ptr = this.input.activePointer;
    const showCross = !ms.inCutscene && !ms.completing && !this.scene.isActive('Dialogue');
    if (this.padAim) {
      const cam = ms.cameras.main;
      this.cross.setPosition(a.x - cam.scrollX + Math.cos(a.aim) * 60, a.y + 8 - cam.scrollY + Math.sin(a.aim) * 60);
    } else this.cross.setPosition(ptr.x, ptr.y);
    this.cross.setVisible(showCross).setTint(w && !w.melee && w.mag === 0 ? 0xc8503a : 0xe8dcc0);
  }
}
