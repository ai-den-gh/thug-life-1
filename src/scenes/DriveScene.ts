import Phaser from 'phaser';
import { DISTRICTS, HEIGHT, WIDTH, hex } from '../config';
import { session } from '../systems/session';
import { audio } from '../systems/audio';
import { makeVehicle } from '../systems/textures';
import { speakerInfo, txt, type Txt } from '../systems/ui';
import { sanitize } from '../systems/font';
import drives from '../data/drives.json';

interface DriveData {
  title: string; length: number; maxSpeed: number; trafficEvery: number; district: string;
  roadColor: string; curbColor: string; lines: { at: number; speaker: string; text: string }[];
  car?: { color: string; w: number; h: number; label?: string };
  chase?: { every: number; max: number; speed: number; catch: number; color: string; label: string; siren: boolean; busted: string };
}

const ROAD_L = 150;
const ROAD_R = 330;
const LANES = [172, 216, 262, 308];

/** Short scripted top-down drive: the road scrolls, the car steers and dodges traffic. */
export class DriveScene extends Phaser.Scene {
  private d!: DriveData;
  private car!: Phaser.GameObjects.Image;
  private speed = 0;
  private vx = 0;
  private dist = 0;
  private condition = 100;
  private traffic: { img: Phaser.GameObjects.Image; v: number }[] = [];
  private scenery: Phaser.GameObjects.Rectangle[] = [];
  private dashes: Phaser.GameObjects.Rectangle[] = [];
  private nextTraffic = 400;
  private lineIdx = 0;
  private sub!: Txt;
  private subName!: Txt;
  private subBg!: Phaser.GameObjects.Rectangle;
  private subUntil = 0;
  private bar!: Phaser.GameObjects.Rectangle;
  private condText!: Txt;
  private keys!: Record<string, Phaser.Input.Keyboard.Key>;
  private finished = false;
  private crashCooldown = 0;
  private chasers: { img: Phaser.GameObjects.Image; light: Phaser.GameObjects.Rectangle; contact: number }[] = [];
  private nextChaser = 0;
  private driveId = '';

  constructor() { super('Drive'); }

  create(data: { id: string }): void {
    this.d = (drives as unknown as Record<string, DriveData>)[data.id];
    this.driveId = data.id;
    this.chasers = [];
    this.nextChaser = this.d.chase ? 1500 : Infinity;
    Object.assign(this, { speed: 60, vx: 0, dist: 0, condition: 100, traffic: [], scenery: [], dashes: [], nextTraffic: 600, lineIdx: 0, finished: false, subUntil: 0 });
    this.cameras.main.fadeIn(400);
    audio.playTheme('swing');
    audio.rain(true);
    const dist = DISTRICTS[this.d.district];
    this.add.rectangle(0, 0, WIDTH, HEIGHT, 0x18161a).setOrigin(0);
    this.add.rectangle(ROAD_L, 0, ROAD_R - ROAD_L, HEIGHT, hex(this.d.roadColor)).setOrigin(0);
    this.add.rectangle(ROAD_L - 22, 0, 22, HEIGHT, 0x4a4640).setOrigin(0);
    this.add.rectangle(ROAD_R, 0, 22, HEIGHT, 0x4a4640).setOrigin(0);
    this.add.rectangle(ROAD_L - 2, 0, 2, HEIGHT, hex(this.d.curbColor)).setOrigin(0);
    this.add.rectangle(ROAD_R, 0, 2, HEIGHT, hex(this.d.curbColor)).setOrigin(0);
    this.add.rectangle(238, 0, 4, HEIGHT, 0x8a7a40).setOrigin(0);
    for (let i = 0; i < 10; i++) {
      for (const x of [193, 285]) this.dashes.push(this.add.rectangle(x, i * 30, 2, 14, 0x8a8a80).setOrigin(0));
    }
    // Buildings on both sides
    for (let i = 0; i < 12; i++) {
      for (const side of [0, 1]) {
        const w = 60 + Math.random() * 60;
        const h = 30 + Math.random() * 40;
        const x = side ? ROAD_R + 26 : ROAD_L - 26 - w;
        const r = this.add.rectangle(x, i * 50 - 50, w, h, hex(dist.wall)).setOrigin(0).setStrokeStyle(1, hex(dist.trim));
        this.scenery.push(r);
        for (let k = 0; k < 3; k++) {
          const lit = Math.random() < 0.4;
          const wnd = this.add.rectangle(x + 6 + k * (w / 3), i * 50 - 50 + 6, 6, 5, lit ? 0xffb347 : 0x1a1820).setOrigin(0);
          this.scenery.push(wnd);
        }
      }
    }
    const car = this.d.car ?? { color: '#b02a32', w: 26, h: 46 };
    makeVehicle(this, `car_${this.driveId}`, car.w, car.h, car.color, car.label);
    if (this.d.chase) makeVehicle(this, `chaser_${this.driveId}`, 24, 44, this.d.chase.color, this.d.chase.label);
    makeVehicle(this, 'traffic_a', 24, 42, '#3a8a5a');
    makeVehicle(this, 'traffic_b', 24, 44, '#c8a040');
    makeVehicle(this, 'traffic_c', 26, 52, '#d07a30', 'BUS');
    this.car = this.add.image(LANES[2], HEIGHT - 70, `car_${this.driveId}`).setDepth(10);
    this.add.particles(0, -10, 'rain', { x: { min: 0, max: WIDTH }, speedY: { min: 300, max: 380 }, lifespan: 900, quantity: 3, frequency: 16 }).setDepth(20);

    // UI
    this.add.rectangle(0, 0, WIDTH, 14, 0x0b0a0c, 0.8).setOrigin(0).setDepth(30);
    txt(this, 6, 3, sanitize(this.d.title.toUpperCase()), 0xe8dcc0).setDepth(31);
    txt(this, WIDTH - 70, 3, this.d.district.toUpperCase(), 0xffb347).setDepth(31);
    this.add.rectangle(160, 5, 160, 4, 0x2a2620).setOrigin(0).setDepth(31);
    this.bar = this.add.rectangle(160, 5, 0, 4, 0xffb347).setOrigin(0).setDepth(32);
    this.condText = txt(this, 6, 18, '', 0xc8bca0).setDepth(31);
    this.subBg = this.add.rectangle(20, HEIGHT - 36, WIDTH - 40, 28, 0x0e0c12, 0.85).setOrigin(0).setDepth(30).setVisible(false);
    this.subName = txt(this, 26, HEIGHT - 32, '').setDepth(31);
    this.sub = txt(this, 26, HEIGHT - 22, '').setDepth(31).setMaxWidth(WIDTH - 52);

    const kb = this.input.keyboard!;
    this.keys = kb.addKeys('W,A,S,D,UP,DOWN,LEFT,RIGHT') as Record<string, Phaser.Input.Keyboard.Key>;
    kb.on('keydown-ESC', () => this.pause());
  }

  private pause(): void {
    this.scene.pause();
    this.scene.launch('Pause', { parent: 'Drive' });
  }

  private say(speaker: string, text: string): void {
    const sp = speakerInfo(speaker);
    this.subBg.setVisible(true);
    this.subName.setText(sanitize(sp.name)).setTint(sp.color);
    this.sub.setText(sanitize(text));
    this.subUntil = this.time.now + 4200;
  }

  update(time: number, delta: number): void {
    if (this.finished) return;
    const dt = delta / 1000;
    const pad = this.input.gamepad?.getPad(0);
    const k = this.keys;
    const gas = k.W.isDown || k.UP.isDown || (pad?.R2 ?? 0) > 0.2 || !!pad?.A;
    const brake = k.S.isDown || k.DOWN.isDown || (pad?.L2 ?? 0) > 0.2;
    let steer = (k.D.isDown || k.RIGHT.isDown ? 1 : 0) - (k.A.isDown || k.LEFT.isDown ? 1 : 0);
    if (pad && Math.abs(pad.leftStick.x) > 0.2) steer = pad.leftStick.x;
    if (pad?.isButtonDown(9) && time > this.crashCooldown) { this.pause(); return; }

    this.speed += (gas ? 120 : brake ? -220 : -25) * dt;
    const offRoad = this.car.x < ROAD_L + 10 || this.car.x > ROAD_R - 10;
    this.speed = Phaser.Math.Clamp(this.speed, 0, offRoad ? 90 : this.d.maxSpeed);
    this.vx = Phaser.Math.Linear(this.vx, steer * (60 + this.speed * 0.5), 0.15);
    this.car.x = Phaser.Math.Clamp(this.car.x + this.vx * dt, ROAD_L - 10, ROAD_R + 10);
    this.car.rotation = this.vx * 0.0025;
    const scroll = this.speed * dt;
    this.dist += scroll;

    for (const r of this.dashes) { r.y += scroll; if (r.y > HEIGHT) r.y -= 300; }
    for (const r of this.scenery) { r.y += scroll; if (r.y > HEIGHT) r.y -= 600; }

    if (this.dist > this.nextTraffic && this.dist < this.d.length - 600) {
      this.nextTraffic = this.dist + this.d.trafficEvery * Phaser.Math.FloatBetween(0.5, 1.1);
      const lane = Phaser.Math.Between(0, 3);
      const oncoming = lane < 2;
      const key = Phaser.Utils.Array.GetRandom(['traffic_a', 'traffic_b', 'traffic_c']);
      const img = this.add.image(LANES[lane], -40, key).setDepth(9).setFlipY(oncoming);
      this.traffic.push({ img, v: oncoming ? -110 : 80 });
    }
    for (const t of this.traffic) {
      t.img.y += scroll - t.v * dt;
      if (time > this.crashCooldown && Math.abs(t.img.x - this.car.x) < 22 && Math.abs(t.img.y - this.car.y) < 44) {
        this.crashCooldown = time + 900;
        this.speed *= 0.3;
        this.condition -= 20;
        audio.crash();
        this.cameras.main.shake(250, 0.012);
        this.car.x += this.car.x < t.img.x ? -16 : 16;
        this.say('MO', this.condition > 40 ? 'EASY! Pruitt\'s gonna want this back!' : 'Dez, she\'s fallin\' apart!');
      }
    }
    this.traffic = this.traffic.filter((t) => {
      if (t.img.y > HEIGHT + 60 || t.img.y < -120) { t.img.destroy(); return false; }
      return true;
    });

    if (this.d.chase && this.updateChase(time, dt)) return;
    const line = this.d.lines[this.lineIdx];
    if (line && this.dist >= line.at) { this.say(line.speaker, line.text); this.lineIdx++; }
    if (this.subUntil && time > this.subUntil) {
      this.subUntil = 0;
      this.subBg.setVisible(false); this.sub.setText(''); this.subName.setText('');
    }
    this.bar.width = 160 * Math.min(1, this.dist / this.d.length);
    this.condText.setText(`CAR ${Math.max(0, this.condition)}%   ${Math.round(this.speed / 4)} MPH`);

    if (this.condition <= 0) return this.fail();
    if (this.dist >= this.d.length) {
      this.finished = true;
      this.cameras.main.fadeOut(600);
      this.cameras.main.once('camerafadeoutcomplete', () => session.completeStep(this));
    }
  }

  /** Pursuers come up from behind; ram you if they stay in contact; crash into traffic. Returns true on fail. */
  private updateChase(time: number, dt: number): boolean {
    const c = this.d.chase!;
    if (this.dist > this.nextChaser && this.chasers.length < c.max && this.dist < this.d.length - 500) {
      this.nextChaser = this.dist + c.every * 0.25;
      const img = this.add.image(Phaser.Math.Clamp(this.car.x + Phaser.Math.Between(-40, 40), ROAD_L + 14, ROAD_R - 14), HEIGHT + 40, `chaser_${this.driveId}`).setDepth(9);
      const light = this.add.rectangle(img.x, img.y - 6, 8, 3, 0xff2020).setDepth(11);
      this.chasers.push({ img, light, contact: 0 });
      if (c.siren) audio.siren();
    }
    for (const ch of this.chasers) {
      const rel = this.speed - c.speed * (ch.contact > 0 ? 0.9 : 1);
      ch.img.y += rel * dt;
      ch.img.y = Math.max(ch.img.y, this.car.y + 30);
      const dx = this.car.x - ch.img.x;
      ch.img.x += Phaser.Math.Clamp(dx, -1, 1) * Math.min(Math.abs(dx), 80 * dt);
      ch.light.setPosition(ch.img.x, ch.img.y - 6).setFillStyle(Math.floor(time / 150) % 2 ? 0xff2020 : 0x2040ff).setVisible(c.siren);
      const touching = Math.abs(dx) < 24 && Math.abs(ch.img.y - this.car.y) < 50;
      if (touching) {
        ch.contact += dt;
        if (time > this.crashCooldown) {
          this.crashCooldown = time + 600;
          this.condition -= 6;
          audio.crash();
          this.cameras.main.shake(150, 0.008);
          this.car.x += dx > 0 ? 10 : -10;
        }
      } else ch.contact = Math.max(0, ch.contact - dt * 0.5);
      if (ch.contact > c.catch) {
        this.fail(c.busted);
        return true;
      }
      for (const t of this.traffic) {
        if (Math.abs(t.img.x - ch.img.x) < 22 && Math.abs(t.img.y - ch.img.y) < 44) {
          ch.img.setData('dead', true);
          audio.crash();
          this.say('MO', Phaser.Utils.Array.GetRandom(['HA! Into the bus!', 'Scratch one!', 'See ya, flatfoot!']));
        }
      }
    }
    this.chasers = this.chasers.filter((ch) => {
      if (ch.img.getData('dead') || ch.img.y > HEIGHT + 120) {
        const boom = this.add.circle(ch.img.x, ch.img.y, 18, 0xffa030, 0.8).setDepth(12);
        this.tweens.add({ targets: boom, alpha: 0, scale: 2, duration: 400, onComplete: () => boom.destroy() });
        ch.img.destroy(); ch.light.destroy();
        return false;
      }
      return true;
    });
    return false;
  }

  private fail(msg = 'THE CAR IS WRECKED'): void {
    this.finished = true;
    this.add.rectangle(0, 0, WIDTH, HEIGHT, 0x000000, 0.7).setOrigin(0).setDepth(40);
    txt(this, WIDTH / 2, 110, msg, 0xd8343a, 2).setOrigin(0.5, 0).setDepth(41);
    txt(this, WIDTH / 2, 140, 'click or press E to retry', 0xe8dcc0).setOrigin(0.5, 0).setDepth(41);
    const retry = (): void => session.retryStep(this);
    this.input.once('pointerdown', retry);
    this.input.keyboard!.once('keydown-E', retry);
  }
}
