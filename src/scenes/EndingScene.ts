import Phaser from 'phaser';
import { HEIGHT, WIDTH } from '../config';
import { session } from '../systems/session';
import { cloud } from '../systems/cloud';
import { audio } from '../systems/audio';
import { txt } from '../systems/ui';
import { sanitize } from '../systems/font';
import { charKey } from '../systems/textures';
import { moSurvives, resolveEnding, type EndingId } from '../core/endings';
import endings from '../data/endings.json';
import { unlock } from '../systems/achievements';
import { SideStories } from '../systems/SideStories';
import { ART_H, FilmScene, HANG, SPEAKERS, SUB_Y, TOP, type Cast } from './FilmScene';

interface Panel { art: string; lines: string[]; year?: string }
interface Ending { title: string; theme: string; card?: string; panels: Panel[] }

/**
 * The endings as short films: letterboxed, with film grain, cuts and camera moves between close-ups and
 * wide shots, people who walk, sit, wave, draw and fall, guns that come up in their hands, and impact
 * frames when they go off. Then the credits.
 */
export class EndingScene extends FilmScene {
  /** What the shot does as each line of its text comes up (camera cuts on dialogue). */
  private cue: ((line: number) => void) | null = null;

  constructor() { super('Ending'); }

  private runCue(line: number): void { this.cue?.(line); }

  create(): void {
    const id: EndingId = resolveEnding(session.state);
    session.setFlag(`ENDING_${id}`);
    void cloud.recordEnding(id);
    const e = (endings as Record<string, Ending>)[id];
    // Nobody Walks Away has no score: just the rain, Rosa's bells and the radio, low
    audio.rain(id === 'NOBODY');
    audio.playTheme(e.theme || null);
    this.add.rectangle(0, 0, WIDTH, HEIGHT, 0x050405).setOrigin(0);
    this.layer = this.add.container(0, 0);
    void this.play(id, e);
  }

  private async play(id: EndingId, e: Ending): Promise<void> {
    const cam = this.cameras.main;
    const t1 = txt(this, WIDTH / 2, 110, 'ENDING', 0x8a8070, 2).setOrigin(0.5);
    const t2 = txt(this, WIDTH / 2, 136, e.title, 0xe8dcc0, 3).setOrigin(0.5);
    const t3 = txt(this, WIDTH / 2, 168, id === 'NOBODY' ? 'Desmond Carter - Marco Rossi - Julian Price  1941' : moSurvives(id) ? 'All three of them made it.' : 'Marco "Mo" Rossi  1919 - 1941', 0xd8343a).setOrigin(0.5);
    cam.fadeIn(1200);
    await this.click();
    [t1, t2, t3].forEach((t) => t.destroy());
    for (const p of e.panels) {
      this.clearPanel();
      cam.fadeIn(500);
      this.frame();
      this.cue = null;
      this.drawArt(p.art);
      if (p.year) this.layer.add(txt(this, 12, TOP + 8, p.year, 0xffb347, 3));
      for (let li = 0; li < p.lines.length; li++) {
        this.runCue(li);
        // "NAME: words" is someone speaking: their name above the line, in their color
        const m = /^([A-Z][A-Z .']+): (.*)$/.exec(p.lines[li]);
        const full = sanitize(m ? m[2] : p.lines[li]);
        if (m) this.layer.add(txt(this, WIDTH / 2, SUB_Y + 2, m[1], SPEAKERS[m[1]] ?? 0xa89c84).setOrigin(0.5, 0).setName('speaker'));
        const t = txt(this, WIDTH / 2, SUB_Y + (m ? 14 : 12), '', m ? 0xf4ecdc : 0xd8ccb4).setMaxWidth(WIDTH - 40).setOrigin(0.5, 0);
        this.layer.add(t);
        for (let i = 0; i <= full.length; i += 2) { t.setText(full.slice(0, i)); if (full[i] && full[i] !== ' ' && i % 4 === 0) audio.voice('NARRATOR'); await this.wait(16); }
        t.setText(full);
        await this.click();
        t.destroy();
        this.layer.getByName('speaker')?.destroy();
      }
      cam.fadeOut(500);
      await this.wait(550);
    }
    if (e.card) await this.card(e.card);
    await this.credits(id);
  }

  /** After the credits of Nobody Walks Away: what led here, so the player knows what they did. */
  private async ledger(): Promise<void> {
    this.clearPanel();
    this.cameras.main.fadeIn(800);
    const s = session.state;
    const rows: [string, string, number][] = [
      ['Crew trust', `${Math.round(s.meters.CREW_TRUST)} / 100`, 0xd8343a],
      ["Mo's hope", `${Math.round(s.meters.MO_HOPE)} / 100`, 0xd8343a],
      ['The ledger', s.choices.C1 === 'REAL' ? 'Julian gave Haines the real one' : 'Julian forged it', 0xa89c84],
      ['Chapter 10', s.choices.C3 === 'ACCUSE' ? 'Dez accused Julian in front of Morrow' : String(s.choices.C3 ?? '-'), 0xa89c84],
    ];
    this.layer.add(txt(this, WIDTH / 2, 40, 'WHAT LED HERE', 0xe8dcc0, 2).setOrigin(0.5));
    rows.forEach(([k, v, c], i) => {
      const y = 82 + i * 26;
      this.layer.add(txt(this, 70, y, k, 0x8a8070));
      this.layer.add(txt(this, 190, y, v, c));
      if (i < 2) {
        const n = i === 0 ? s.meters.CREW_TRUST : s.meters.MO_HOPE;
        this.layer.add(this.add.rectangle(190, y + 12, 200, 4, 0x2a2420).setOrigin(0));
        const bar = this.add.rectangle(190, y + 12, 0, 4, 0xd8343a).setOrigin(0);
        this.layer.add(bar);
        this.tweens.add({ targets: bar, width: 2 * Math.max(0, Math.min(100, n)), duration: 1200, delay: 300 + i * 300 });
      }
    });
    this.layer.add(txt(this, WIDTH / 2, 200, 'Keep the crew together. Give Mo something to hope for.', 0x9fc27a).setOrigin(0.5));
    this.layer.add(txt(this, WIDTH / 2, 214, 'There is a way where all three of them make it.', 0x9fc27a).setOrigin(0.5));
    await this.wait(1600);
    await this.click();
  }

  /** The achievement for this ending, as a banner, when it's new. */
  private async achievement(id: EndingId): Promise<void> {
    if (!unlock(id)) return;
    const name = (endings as Record<string, Ending>)[id].title;
    this.clearPanel();
    this.cameras.main.fadeIn(500);
    const box = this.add.rectangle(WIDTH / 2, HEIGHT / 2, 300, 54, 0x14100c).setStrokeStyle(2, 0xffb347);
    this.layer.add(box);
    this.layer.add(txt(this, WIDTH / 2, HEIGHT / 2 - 14, 'ACHIEVEMENT UNLOCKED', 0xffb347).setOrigin(0.5));
    this.layer.add(txt(this, WIDTH / 2, HEIGHT / 2 + 6, name, 0xe8dcc0, 2).setOrigin(0.5));
    audio.pickup();
    await this.wait(1200);
    await this.click();
  }

  private async credits(id: EndingId): Promise<void> {
    this.clearPanel();
    this.cameras.main.fadeIn(800);
    const lines = ['BRICK ROW', '', 'Port Ashby, 1939 - 1946', '', 'Desmond "Dez" Carter', 'Marco "Mo" Rossi', 'Julian Price', '', ...SideStories.epilogue().flatMap((l) => [l, '']), 'Deaths are permanent.', 'There are five other endings.', '', 'Thanks for playing.'];
    const c = this.add.container(0, HEIGHT);
    this.layer.add(c);
    lines.forEach((l, i) => c.add(txt(this, WIDTH / 2, i * 18, l, i === 0 ? 0xe8dcc0 : 0xa89c84, i === 0 ? 3 : 1).setOrigin(0.5, 0)));
    // longer credits (side stories remembered) scroll further, so the last line still lands on screen
    const endY = Math.min(40, HEIGHT - 30 - lines.length * 18);
    this.tweens.add({ targets: c, y: endY, duration: 9000 + (40 - endY) * 20 });
    await this.wait(9500 + (40 - endY) * 20);
    await this.click();
    if (id === 'NOBODY') await this.ledger();
    await this.achievement(id);
    session.markGameComplete();
    session.goto(this, 'Title', {});
  }

  // ================= the shots =================
  private drawArt(key: string): void {
    const R = this.rect.bind(this);
    switch (key) {
      case 'chair': {
        // from the street in the rain: Dez in Morrow's chair behind the lit window; pull back; the neon goes out
        R(0, 0, WIDTH, ART_H, 0x3a2220);
        for (let y = 3; y < ART_H; y += 7) R(0, y, WIDTH, 1, 0x2a1616);
        for (let y = 0; y < ART_H; y += 14) for (let x = (y / 14) % 2 ? 0 : 12; x < WIDTH; x += 24) R(x, y, 1, 7, 0x2a1616);
        R(146, 66, 188, 104, 0x1a1210);
        R(152, 72, 176, 92, 0x6a4a2a);
        const lamp = this.add.circle(250, 92, 56, 0xffc070, 0.2);
        this.art.add(lamp);
        this.flicker(lamp, 0.2, 0.03, 160);
        R(204, 134, 96, 10, 0x4a2a18); R(212, 144, 8, 20, 0x3a2010); R(284, 144, 8, 20, 0x3a2010);
        R(236, 96, 32, 40, 0x5a1a1a);                      // the chair's high back
        const dez = this.actor('dez', 252, 138, { sit: true, face: -1 });
        this.tweens.add({ targets: dez.c, angle: -10, y: 141, duration: 3000, delay: 2200, ease: 'Sine.easeIn' });
        R(238, 72, 4, 92, 0x1a1210); R(152, 114, 176, 4, 0x1a1210);
        const glow = this.add.rectangle(240, 40, 232, 26, 0x40ff80, 0.16);
        const neon = txt(this, 240, 40, 'THE OLIVE BRANCH', 0x70ffa0, 2).setOrigin(0.5);
        this.art.add([glow, neon]);
        // the sign stutters, then dies
        [6400, 6700, 6800, 7300, 7500].forEach((t, i) => this.at(t, () => { const on = i % 2 === 1; neon.setAlpha(on ? 1 : 0.15); glow.setAlpha(on ? 0.16 : 0); audio.click(); }));
        this.at(8200, () => { neon.setAlpha(0.08); glow.setAlpha(0); });
        this.rain(1);
        this.shot(250, 116, 3.2);
        this.at(700, () => this.shot(240, 92, 1, 7000));
        break;
      }
      case 'haines_box': {
        // the Bureau office: the ledger goes in a box, the lamp goes off
        R(0, 0, WIDTH, ART_H, 0x2a2a30); R(0, 130, WIDTH, 56, 0x3a2e26);
        R(330, 26, 96, 70, 0x6a7088);
        for (let i = 0; i < 11; i++) R(330, 28 + i * 6, 96, 3, 0x9a9ab0);
        R(110, 120, 240, 12, 0x5a3a22); R(120, 132, 10, 40, 0x4a2a18); R(330, 132, 10, 40, 0x4a2a18);
        const haines = this.actor('haines', 250, 122, { sit: true, face: -1 });
        void haines;
        R(140, 96, 70, 24, 0xb08a5a); R(140, 96, 70, 4, 0x8a6a40);
        this.art.add(txt(this, 146, 106, 'CLOSED - 1946', 0x3a2a1a));
        R(158, 86, 30, 10, 0x2a1a10);                     // the ledger, going in
        const glow = this.add.circle(312, 104, 70, 0xffd890, 0.22);
        this.art.add(glow);
        R(304, 96, 16, 8, 0x2a5a3a); R(311, 104, 2, 16, 0x8a8a70);
        const dark = this.add.rectangle(0, 0, WIDTH, ART_H, 0x000000, 0).setOrigin(0);
        this.art.add(dark);
        this.at(5600, () => { glow.setAlpha(0); dark.setFillStyle(0x000000, 0.82); audio.click(); });
        this.shot(240, 110, 1.2);
        this.at(1200, () => this.shot(175, 104, 3, 1400));
        this.at(3600, () => this.shot(240, 110, 1.3, 1600));
        break;
      }
      case 'candle': {
        // St. Anthony's: Rosa lights the same candle; the bells
        R(0, 0, WIDTH, ART_H, 0x12101c);
        R(206, 10, 68, 96, 0x2a3a6a); R(238, 10, 4, 96, 0x12101c); R(206, 56, 68, 3, 0x12101c);
        R(140, 132, 200, 8, 0x5a4a3a); R(150, 140, 6, 40, 0x3a2a20); R(324, 140, 6, 40, 0x3a2a20);
        for (let i = 0; i < 9; i++) {
          const x = 152 + i * 21;
          R(x, 118, 5, 14, 0xf0e8d0);
          const f = this.add.circle(x + 2.5, 114, 2.5, 0xffc060).setAlpha(i === 4 ? 0 : 1);
          const h = this.add.circle(x + 2.5, 114, 10, 0xffa030, i === 4 ? 0 : 0.18);
          this.art.add([h, f]);
          if (i === 4) this.at(2600, () => { f.setAlpha(1); h.setAlpha(0.2); this.flicker(f, 0.95, 0.05, 90); this.flicker(h, 0.2, 0.06, 120); });
          else { this.flicker(f, 0.9, 0.1, 80 + i * 11); this.flicker(h, 0.17, 0.05, 120 + i * 9); }
        }
        this.actor('rosa', 340, 182, { back: true, scale: 0.8 });
        [0, 2600, 5200, 7800].forEach((t) => this.at(t, () => audio.bell()));
        this.shot(240, 100, 1);
        this.at(1600, () => this.shot(240, 116, 3.4, 900));
        this.at(4400, () => this.shot(240, 100, 1.1, 3000));
        break;
      }
      case 'letter_ca': {
        // a letter from California, on Rosa's kitchen table
        R(0, 0, WIDTH, ART_H, 0x5a3a22);
        for (let y = 0; y < ART_H; y += 18) R(0, y, WIDTH, 1, 0x4a2e1a);
        const env = this.add.rectangle(240, 96, 220, 120, 0xf0e6d0).setAngle(-4);
        this.art.add(env);
        this.art.add(txt(this, 176, 70, 'Mrs. R. Rossi', 0x3a2a1a).setAngle(-4));
        this.art.add(txt(this, 176, 84, 'Mulberry St., Port Ashby', 0x3a2a1a).setAngle(-4));
        this.art.add(this.add.circle(318, 64, 16, 0x000000, 0).setStrokeStyle(1, 0x6a3a6a));
        this.art.add(txt(this, 304, 60, 'LOS ANGELES', 0x6a3a6a).setAngle(-12));
        R(300, 42, 22, 26, 0x2a6a9a);
        this.art.add(txt(this, 150, 128, 'from L. Kowalski', 0x5a4a3a).setAngle(-4));
        this.shot(240, 96, 1.2);
        this.at(500, () => this.shot(300, 64, 2.6, 6000));
        break;
      }
      case 'graves': {
        // snow; three headstones side by side; Lucy leaves the king on her father's
        this.sky(0x6a6a7a, 0xb8b8c8);
        R(0, 128, WIDTH, 58, 0xe8e8f0);
        const names = ['CARTER', 'ROSSI', 'PRICE'];
        names.forEach((n, i) => {
          const x = 180 + i * 64;
          R(x, 92, 40, 42, 0x6a6a74); R(x, 92, 40, 4, 0x8a8a94);
          this.art.add(txt(this, x + 20, 104, n, 0x2a2a30).setOrigin(0.5, 0));
          R(x - 2, 132, 44, 4, 0xd0d0dc);
        });
        const lucy = this.actor('lucy', 60, 178);
        this.walk(lucy, 196, 3600, 400);
        const king = this.add.container(196, 92).setAlpha(0);
        king.add([this.add.rectangle(-3, -2, 6, 2, 0x1a1a1a).setOrigin(0), this.add.rectangle(-2, -8, 4, 6, 0x1a1a1a).setOrigin(0),
          this.add.rectangle(-3, -10, 6, 2, 0x1a1a1a).setOrigin(0), this.add.rectangle(-1, -14, 2, 4, 0x1a1a1a).setOrigin(0)]);
        this.art.add(king);
        this.at(4600, () => this.tweens.add({ targets: king, alpha: 1, duration: 400 }));
        this.every(60, () => {
          const f = this.add.circle(Math.random() * WIDTH, -4, 1, 0xffffff, 0.9);
          this.art.add(f);
          this.tweens.add({ targets: f, y: ART_H, x: f.x - 20 + Math.random() * 40, duration: 4000 + Math.random() * 2000, onComplete: () => f.destroy() });
        });
        this.shot(240, 120, 1);
        this.at(5200, () => this.shot(200, 92, 3.6, 900));
        this.at(7600, () => this.shot(240, 120, 1, 3000));
        break;
      }
      case 'for_rent': {
        // the empty garage on Brick Row; a FOR RENT sign; the rain starts again
        this.sky(0x3a3a48, 0x5a5a68);
        R(60, 40, 360, 146, 0x6a3a2c);
        for (let y = 44; y < 186; y += 7) R(60, y, 360, 1, 0x4a2a1e);
        R(100, 90, 160, 96, 0x5a5a60);
        for (let y = 94; y < 186; y += 10) R(100, y, 160, 2, 0x4a4a50);
        R(290, 96, 90, 56, 0x1a1a22); R(334, 96, 3, 56, 0x3a2a20); R(290, 122, 90, 3, 0x3a2a20);
        R(300, 104, 30, 16, 0xf0ece0);
        this.art.add(txt(this, 315, 108, 'FOR RENT', 0xb02020).setOrigin(0.5, 0).setScale(0.5));
        this.art.add(txt(this, 240, 54, 'BRICK ROW GARAGE', 0xc8b89a).setOrigin(0.5, 0));
        R(0, 176, WIDTH, 10, 0x2a2a30);
        this.at(3200, () => this.rain(1));
        this.shot(240, 110, 1);
        this.at(600, () => this.shot(315, 112, 3.4, 5000));
        this.at(6400, () => this.shot(240, 110, 1, 3500));
        break;
      }
      case 'station_hall': {
        // B1. Union Station the night of Pearl Harbor: the hall packed, Mo alone on a bench with his ticket and Morrow's gun
        R(0, 0, WIDTH, ART_H, 0x4a3226);
        for (let i = 0; i < 4; i++) {
          const x = 40 + i * 110;
          R(x, 20, 70, 90, 0x1a1a2a); this.art.add(this.add.circle(x + 35, 20, 35, 0x1a1a2a));
          R(x + 34, 0, 2, 110, 0x4a3226); R(x, 64, 70, 2, 0x4a3226);
          const warm = this.add.rectangle(x, 0, 70, 110, 0xffb050, 0.08).setOrigin(0); this.art.add(warm);
        }
        R(0, 140, WIDTH, 46, 0x6a5040);
        // the station clock: 6:40
        this.art.add(this.add.circle(240, 30, 16, 0xf0e8d0).setStrokeStyle(2, 0x2a1a10));
        R(239, 18, 2, 12, 0x1a1a1a); const minute = this.add.rectangle(240, 30, 2, 13, 0x1a1a1a).setOrigin(0.5, 0); this.art.add(minute);
        minute.setAngle(180 + 240 - 180); // forty past
        // the crowd: soldiers, mothers, a newsboy, all moving
        const crowd = ['fbi', 'patron', 'dockhand', 'patron', 'fbi', 'patron'];
        crowd.forEach((id, i) => {
          const a = this.actor(id, i % 2 ? WIDTH + 30 + i * 30 : -30 - i * 30, 156 + (i % 3) * 6, { scale: 0.7 });
          this.walk(a, i % 2 ? -60 : WIDTH + 60, 9000 + i * 900, i * 500);
        });
        this.actor('joey', 420, 176, { face: -1, scale: 0.7 });
        R(170, 160, 100, 6, 0x5a3a22); R(176, 166, 4, 12, 0x3a2418); R(260, 166, 4, 12, 0x3a2418);
        const mo = this.actor('mo', 214, 164, { sit: true });
        const ticket = this.add.rectangle(0, 0, 6, 4, 0xf0e0b0); this.art.add(ticket);
        this.every(30, () => ticket.setPosition(mo.c.x - 12, mo.c.y - 26));
        const dez = this.actor('dez', -40, 182);
        dez.c.setVisible(false);
        this.shot(240, 93, 1);
        this.cue = (i) => {
          if (i === 0) { this.shot(240, 30, 4); this.at(1600, () => this.shot(214, 120, 1.8, 2000)); }
          if (i === 1) this.shot(420, 140, 2.6);
          if (i === 2) {
            ticket.destroy();
            // he draws the pistol halfway, looks at it, puts it back, and stands
            this.shot(214, 124, 3);
            this.arm(mo, 'm1911'); this.raise(mo, 0.6, 600, 200); this.raise(mo, HANG, 600, 1800);
            this.at(2500, () => { mo.gun?.destroy(); mo.gun = undefined; mo.body.setTexture(mo.rig ? mo.rig.body : mo.key, 0); mo.sitting = false; });
            this.at(2900, () => { dez.c.setPosition(292, 182).setVisible(true); this.turn(dez, -1); this.shot(252, 116, 1.9); });
          }
          if (i === 3) this.face(dez, 0, 2.4);
          if (i === 4) {
            this.shot(252, 118, 2);
            // the hand out, palm up; the gun changes hands
            this.raise(dez, 0.1, 500, 100);
            this.at(900, () => { this.arm(mo, 'm1911'); this.raise(mo, 0.1, 400, 0); });
            this.at(1800, () => { mo.gun?.destroy(); mo.gun = undefined; this.raise(mo, HANG, 400); this.raise(dez, HANG, 600); });
          }
          if (i === 5 || i === 7) this.face(mo, 0, 2.4);
          if (i === 6 || i === 8) this.face(dez, 0, 2.4);
          if (i === 9) this.face(mo, 0, 2.4);
        };
        break;
      }
      case 'platform': {
        // B2. Steam on platform 3; Lena and Rosa; the matchstick; Mo's face at the window; the tail lamp into the snow
        this.sky(0x14141e, 0x2a2a3a);
        R(0, 140, WIDTH, 46, 0x5a5650); R(0, 140, WIDTH, 3, 0xc8b040);
        const train = this.add.container(0, 0); this.art.add(train);
        const TR = (x: number, y: number, w: number, h: number, c: number): Phaser.GameObjects.Rectangle => { const r = this.add.rectangle(x, y, w, h, c).setOrigin(0); train.add(r); return r; };
        for (let i = 0; i < 4; i++) { TR(-40 + i * 132, 56, 128, 84, 0x3a2a30); for (let w = 0; w < 4; w++) TR(-30 + i * 132 + w * 30, 70, 20, 18, 0xffd890); }
        const tail = TR(-44, 120, 4, 6, 0xff2020);
        this.every(180, () => {
          const c = this.add.circle(Math.random() * WIDTH, 140, 5, 0xe8e8f0, 0.18); this.art.add(c);
          this.tweens.add({ targets: c, y: 100 - Math.random() * 40, x: c.x + 30, scale: 3, alpha: 0, duration: 2400, onComplete: () => c.destroy() });
        });
        const mo = this.actor('mo', 230, 182);
        const dez = this.actor('dez', 300, 182, { face: -1 });
        const lena = this.actor('lena', 470, 182, { face: -1 });
        const rosa = this.actor('rosa', 520, 182, { face: -1 });
        this.walk(lena, 256, 1400, 400);
        this.walk(rosa, 330, 1800, 600);
        this.shot(240, 110, 1);
        const snow = (): void => { this.every(70, () => {
          const f = this.add.circle(Math.random() * WIDTH, -4, 1, 0xffffff, 0.9); this.art.add(f);
          this.tweens.add({ targets: f, y: ART_H, x: f.x - 20 + Math.random() * 40, duration: 4000, onComplete: () => f.destroy() });
        }); };
        this.cue = (i) => {
          if (i === 0) this.at(2200, () => this.shot(250, 130, 2, 1200));
          if (i === 1) {
            this.shot(265, 124, 2.6);
            this.turn(mo, 1);
            const m = this.add.rectangle(mo.c.x + 7, mo.c.y - 76, 5, 1, 0xf0e0b0); this.art.add(m);
            this.tweens.add({ targets: m, x: dez.c.x - 14, y: dez.c.y - 44, duration: 900, delay: 300 });
            this.raise(dez, 0.4, 400, 900); this.raise(dez, HANG, 400, 1800);
          }
          if (i === 2) this.face(dez, 0, 2.4);
          if (i === 3) {
            // he climbs aboard; the train lurches; his face at the window, his hand on the glass
            mo.c.setVisible(false);
            const face = this.add.sprite(-30 + 132 * 2 + 40, 92, 'char_mo', 0).setScale(1).setOrigin(0.5, 0.5);
            face.setCrop(0, 0, 48, 30); train.add(face);
            const hand = this.add.rectangle(-30 + 132 * 2 + 52, 82, 5, 6, 0xd0a070).setOrigin(0); train.add(hand);
            this.shot(-30 + 132 * 2 + 40, 84, 3.6);
            this.at(600, () => { audio.whoosh(); this.tweens.add({ targets: train, x: -620, duration: 11000, ease: 'Quad.easeIn' }); });
            this.at(2400, () => this.shot(240, 110, 1));
            this.walk(lena, 30, 3600, 2600);
          }
          if (i === 4) {
            snow();
            this.at(0, () => this.shot(240, 120, 1.3));
            this.tweens.add({ targets: tail, alpha: 0, duration: 4000, delay: 1500 });
          }
        };
        break;
      }
      case 'casino_after': {
        // B3. The shooting has stopped: tables over, chips everywhere, the chandelier swinging; the G-men come in
        R(0, 0, WIDTH, ART_H, 0x3a0e16); R(0, 150, WIDTH, 36, 0x7a1a22);
        for (let i = 0; i < 40; i++) R(Math.random() * WIDTH, 150 + Math.random() * 34, 2, 2, [0xd8343a, 0x3a6ad8, 0xf0f0f0, 0x2a2a2a][i % 4]);
        R(60, 140, 60, 10, 0x1e5a2a).setAngle(-18); R(330, 136, 70, 12, 0x1e5a2a).setAngle(12);
        const chand = this.add.container(240, 0); chand.add([this.add.rectangle(0, 0, 1, 26, 0x8a7a40).setOrigin(0.5, 0), this.add.rectangle(0, 26, 34, 8, 0xe8c050)]);
        for (let k = -2; k <= 2; k++) chand.add(this.add.circle(k * 7, 32, 2, 0xfff0b0));
        this.art.add(chand);
        this.tweens.add({ targets: chand, angle: { from: -9, to: 9 }, duration: 1300, yoyo: true, repeat: -1, ease: 'Sine.easeInOut' });
        const smoke = this.add.rectangle(0, 50, WIDTH, 40, 0xc8b8b8, 0.12).setOrigin(0); this.art.add(smoke);
        // the bar, the radio on it, and the two of them sat against it
        R(300, 112, 180, 40, 0x4a2414); R(300, 108, 180, 5, 0x6a3a1a);
        R(420, 86, 30, 22, 0x5a3a1a); R(424, 90, 22, 10, 0xd8b070);
        const dez = this.actor('dez', 340, 178, { sit: true, face: -1 });
        const jul = this.actor('julian', 392, 178, { sit: true, face: -1 });
        const sal = this.actor('sal', 250, 180, { face: -1 });
        const nicky = this.actor('nicky', 200, 180, { face: 1 });
        this.shot(240, 93, 1);
        this.cue = (i) => {
          if (i === 0) { this.at(1800, () => this.shot(240, 60, 2.4, 1500)); }
          if (i === 1) {
            // the doors burst open
            audio.crash();
            this.shot(120, 120, 1.5);
            ['fbi', 'haines', 'fbi', 'fbi'].forEach((id, k) => {
              const a = this.actor(id, -30 - k * 30, 182);
              this.walk(a, 40 + k * 26, 900, k * 120);
              if (id === 'fbi') { this.at(1000, () => this.arm(a, 'thompson')); this.raise(a, 0, 400, 1100); }
            });
          }
          if (i === 2) {
            // Sal puts his hands up; Nicky fights them into the roulette table
            this.shot(225, 126, 2);
            this.raise(sal, -1.3, 500, 200);
            this.at(700, () => { this.turn(nicky, 1); this.tweens.add({ targets: nicky.c, x: 160, angle: -70, duration: 400, ease: 'Quad.easeIn', onComplete: () => audio.punch() }); });
          }
          if (i === 3) { this.shot(435, 96, 4); this.every(500, () => audio.tink()); }
          if (i === 4) this.face(jul, 0, 2.4);
          if (i === 5) this.face(dez, 0, 2.4);
          if (i === 6) { const h = this.actor('haines', 276, 182, { face: 1 }); this.shot(330, 122, 1.9); void h; }
          if (i === 7) this.face(dez, 0, 2.4);
        };
        break;
      }
      case 'olive_arrest': {
        // B4. Morrow alone with one lamp and the same radio; the agents come; he slides the ledger across
        R(0, 0, WIDTH, ART_H, 0x1e1410); R(0, 150, WIDTH, 36, 0x2e1e16);
        R(60, 20, 50, 130, 0x3a2418); R(66, 26, 38, 118, 0x140e0a); // the dark doorway
        const glow = this.add.circle(300, 100, 80, 0xffc070, 0.16); this.art.add(glow); this.flicker(glow, 0.16, 0.03, 160);
        R(290, 70, 22, 10, 0x2a5a3a); R(300, 80, 2, 30, 0x8a8a70);
        R(180, 128, 200, 10, 0x4a2a18); R(190, 138, 8, 40, 0x3a2010); R(362, 138, 8, 40, 0x3a2010);
        const morrow = this.actor('morrow', 270, 130, { sit: true, face: -1 });
        R(330, 112, 26, 16, 0x5a3a1a); R(333, 115, 20, 6, 0xd8b070);  // the radio
        R(236, 118, 4, 10, 0x6a1020);                                  // wine
        const cig = this.add.circle(220, 124, 1.5, 0xff6020); this.art.add(cig); this.flicker(cig, 0.9, 0.2, 200);
        this.smokeFrom(() => [220, 122], 600, 0xa8a0a0);
        const ledger = this.add.rectangle(250, 124, 22, 6, 0x5a1a1a); this.art.add(ledger);
        this.shot(270, 100, 1.2);
        this.at(400, () => this.shot(260, 100, 2, 6000));
        let haines: Cast | null = null;
        this.cue = (i) => {
          if (i === 1) {
            audio.footstep(); this.at(400, () => audio.footstep());
            haines = this.actor('haines', 86, 178);
            ['fbi', 'fbi'].forEach((id, k) => this.actor(id, 40 - k * 26, 178));
            this.walk(haines, 168, 1400, 200);
            this.shot(200, 110, 1.3);
          }
          if (i === 2) { this.shot(230, 118, 3); this.tweens.add({ targets: ledger, x: 196, duration: 900, delay: 400 }); }
          if (i === 3 && haines) this.face(haines, 0, 2.4);
          if (i === 4) { this.turn(morrow, -1); this.shot(90, 90, 2.4); this.at(1400, () => this.face(morrow, 0, 2.4)); }
          if (i === 5 && haines) this.face(haines, 0, 2.4);
          if (i === 6) {
            cig.destroy();
            this.shot(240, 110, 1.4);
            this.at(600, () => { morrow.body.setTexture(morrow.rig ? morrow.rig.body : morrow.key, 0); morrow.sitting = false; this.tweens.add({ targets: morrow.c, y: 150, duration: 600 }); });
          }
        };
        break;
      }
      case 'b_convicted': {
        R(0, 0, WIDTH, ART_H, 0x2a2420);
        this.actor('julian', -100, -100);
        const p = this.paper('MORROW CONVICTED ON ALL COUNTS', 'Bookkeeper testifies for three days');
        p.add(this.add.sprite(56, 40, 'char_julian', 0).setScale(0.8).setOrigin(0.5, 1));
        this.spinIn(p);
        break;
      }
      case 'b_nicky': {
        // the courtroom; Sgt. Walsh sits with his hat in his lap and his eyes closed
        R(0, 0, WIDTH, ART_H, 0x4a3020); R(0, 120, WIDTH, 66, 0x3a2418);
        for (let i = 0; i < 3; i++) R(40 + i * 140, 140, 120, 8, 0x5a3a22);
        const walsh = this.actor('sergeant', 240, 150, { sit: true });
        R(232, 118, 18, 5, 0x1a2a4a);
        void walsh;
        this.actor('patron', 120, 150, { sit: true }); this.actor('patron', 370, 150, { sit: true, face: -1 });
        this.at(200, () => {
          const p = this.paper('NICKY FERRO GETS LIFE', 'For the murder of Officer Doyle');
          p.setScale(0.45).setPosition(400, 46).setAngle(4);
        });
        this.shot(240, 100, 1.2);
        this.at(1200, () => this.shot(240, 104, 3, 3000));
        break;
      }
      case 'b_letters': {
        // Ashby State again, 1942: but this time Lucy's letters are open, pinned to the wall
        R(0, 0, WIDTH, ART_H, 0x4a4640); R(0, 150, WIDTH, 36, 0x3a3634);
        for (let i = 0; i < 14; i++) {
          const x = 100 + (i % 7) * 40 + (i % 2) * 4, y = 30 + Math.floor(i / 7) * 40 + (i % 3) * 3;
          R(x, y, 30, 34, 0xf0e8d8).setAngle((i % 5) - 2);
          for (let k = 0; k < 4; k++) R(x + 4, y + 6 + k * 6, 22, 1, 0x6a6a8a);
          R(x + 13, y + 1, 3, 3, 0xc83030);
        }
        this.actor('dez', 240, 180, { back: true });
        this.bars(0, 0, 60, 186, 10);
        this.shot(240, 80, 1.1);
        this.at(800, () => this.shot(240, 60, 2.2, 4000));
        break;
      }
      case 'b_italy': {
        // Italy, 1944: mud and smoke; a medic kneels over a wounded soldier. It's Mo.
        this.sky(0x6a6458, 0x9a8a70);
        R(0, 130, WIDTH, 56, 0x4a3a28);
        for (let i = 0; i < 12; i++) R(Math.random() * WIDTH, 136 + Math.random() * 40, 20, 3, 0x3a2a1a);
        this.smokeFrom(() => [80 + Math.random() * 40, 130], 300, 0x8a8478);
        this.smokeFrom(() => [400, 128], 420, 0x7a7468);
        const mo = this.actor('mo', 250, 170);
        mo.c.setAngle(-90).setPosition(250, 164);
        const medic = this.actor('fbi', 300, 176, { face: -1 });
        R(290, 130, 10, 4, 0xf0f0f0); R(294, 130, 3, 4, 0xd02020);
        void medic;
        this.at(400, () => audio.shot('rifle', true));
        this.at(1800, () => audio.shot('rifle', true));
        this.shot(240, 120, 1.2);
        this.at(1500, () => this.shot(260, 140, 2.6, 2000));
        break;
      }
      case 'b_heart': {
        // close: a Purple Heart pinned to a hospital pillow
        R(0, 0, WIDTH, ART_H, 0xe8e8e0); R(120, 50, 240, 110, 0xf8f8f4);
        for (let y = 60; y < 160; y += 10) R(120, y, 240, 1, 0xe0e0d8);
        R(234, 60, 12, 26, 0x6a2a8a); R(236, 60, 8, 26, 0xf0f0f0); R(238, 60, 4, 26, 0x6a2a8a);
        this.art.add(this.add.polygon(240, 100, [0, -14, 12, -4, 8, 12, -8, 12, -12, -4], 0xc8a030));
        this.art.add(this.add.polygon(240, 100, [0, -9, 7, -2, 5, 7, -5, 7, -7, -2], 0x7a3aa0));
        this.shot(240, 100, 1.4);
        this.at(500, () => this.shot(240, 96, 3, 4000));
        break;
      }
      case 'b_gate': {
        // the gate opens for Dez again, eighteen months on. This time Lucy and Ada are waiting.
        R(0, 0, WIDTH, ART_H, 0x8a8478);
        for (let y = 0; y < ART_H; y += 12) R(0, y, WIDTH, 1, 0x6a6458);
        R(40, 10, 150, 176, 0xfff4d0);
        const gate = this.bars(40, 10, 150, 176, 14, 0x2a2a2e);
        this.at(500, () => { audio.buzzer(); this.tweens.add({ targets: gate, x: 150, duration: 2200 }); });
        const dez = this.actor('dez', 110, 182);
        const lucy = this.actor('lucy', 380, 182, { face: -1, scale: 0.85 });
        this.actor('ada', 430, 182, { face: -1 });
        this.walk(dez, 200, 1800, 2600);
        this.at(4800, () => this.face(lucy, 0, 2.4));
        this.walk(lucy, 250, 1600, 6200);
        this.at(6000, () => this.shot(240, 120, 1.3, 1500));
        this.shot(240, 100, 1);
        break;
      }
      case 'b_garage': {
        // 1945: Dez and Julian hang the sign. Julian checks it with a level. Dez rolls his eyes.
        this.sky(0x9ac0e0, 0xd8e0e8);
        R(60, 40, 360, 146, 0x7a3a2c);
        for (let y = 44; y < 186; y += 7) R(60, y, 360, 1, 0x5a2a1e);
        R(100, 96, 160, 90, 0x6a6a70);
        const sign = this.add.container(240, 66).setAngle(-5);
        sign.add([this.add.rectangle(0, 0, 220, 22, 0xf0e8d0), txt(this, 0, -4, 'CARTER & PRICE MOTORS', 0x8a1e2e).setOrigin(0.5, 0)]);
        this.art.add(sign);
        const dez = this.actor('dez', 120, 182);
        const jul = this.actor('julian', 360, 182, { face: -1 });
        void dez;
        const level = this.add.rectangle(240, 52, 40, 3, 0xd8c040).setAngle(-5); this.art.add(level);
        this.raise(jul, -1.1, 600, 400);
        this.at(1500, () => { this.tweens.add({ targets: [sign, level], angle: 0, duration: 900 }); });
        this.at(3000, () => this.face(dez, 0, 2.4));
        this.at(3400, () => this.tweens.add({ targets: dez.c, angle: -6, duration: 300, yoyo: true }));
        this.at(4600, () => this.shot(240, 100, 1, 1200));
        this.shot(240, 80, 1.6);
        break;
      }
      case 'homecoming': {
        // B6. Spring, 1946: bunting, a troop train, and Mo with a cane, looking for them in the crowd
        this.sky(0xa8d0f0, 0xe8f0f0);
        R(0, 140, WIDTH, 46, 0x8a8680); R(0, 140, WIDTH, 3, 0xd8c040);
        for (let x = 0; x < WIDTH; x += 20) { this.art.add(this.add.triangle(x + 10, 20, 0, 0, 16, 0, 8, 12, [0xd02020, 0xf0f0f0, 0x2040a0][(x / 20) % 3])); }
        R(0, 18, WIDTH, 1, 0x3a3a3a);
        const train = this.add.container(600, 0); this.art.add(train);
        for (let i = 0; i < 4; i++) { train.add(this.add.rectangle(i * 132, 56, 128, 84, 0x4a5a3a).setOrigin(0)); for (let w = 0; w < 4; w++) train.add(this.add.rectangle(i * 132 + 10 + w * 30, 70, 20, 18, 0xc8d8e0).setOrigin(0)); }
        this.tweens.add({ targets: train, x: -40, duration: 2600, ease: 'Quad.easeOut' });
        this.at(200, () => audio.horn());
        const mo = this.actor('mo', 120, 182);
        mo.c.setVisible(false);
        const cane = this.add.rectangle(0, 0, 2, 30, 0x5a3a1a).setOrigin(0.5, 1); this.art.add(cane); cane.setVisible(false);
        this.every(30, () => cane.setPosition(mo.c.x + mo.face * 18, mo.c.y));
        const fam = [['lena', 300], ['rosa', 340], ['ada', 380], ['lucy', 410], ['julian', 440], ['dez', 470]].map(([id, x]) => this.actor(id as string, x as number, 182, { face: -1, scale: id === 'lucy' ? 0.9 : 1 }));
        this.shot(240, 100, 1);
        this.cue = (i) => {
          if (i === 0) this.at(2800, () => { mo.c.setVisible(true); cane.setVisible(true); this.shot(120, 120, 2.4); });
          if (i === 1) {
            this.shot(260, 110, 1.1);
            fam.forEach((a, k) => this.walk(a, 170 + k * 44, 1600 + k * 300, k * 200));
            this.walk(mo, 110, 900, 300);
          }
          if (i === 2) {
            const dez = fam[5];
            this.shot(260, 116, 1.4);
            const m = this.add.rectangle(dez.c.x - 10, dez.c.y - 44, 5, 1, 0xf0e0b0); this.art.add(m);
            this.at(300, () => this.tweens.add({ targets: m, x: mo.c.x + 7, y: mo.c.y - 76, duration: 1200, delay: 400 }));
          }
          if (i === 3) this.face(mo, 0, 2.4);
        };
        break;
      }
      case 'roof_below': {
        // B7. In front of the garage: Lucy, nineteen, argues with Lena over an engine; three pairs of legs hang off the roof
        this.sky(0xf0a040, 0xd85a50);
        R(40, 40, 400, 146, 0x7a3a2c);
        for (let y = 44; y < 186; y += 7) R(40, y, 400, 1, 0x5a2a1e);
        R(40, 36, 400, 6, 0x4a2418);
        const sign = this.add.container(240, 84);
        sign.add([this.add.rectangle(0, 0, 220, 22, 0xf0e8d0), txt(this, 0, -4, 'CARTER & PRICE MOTORS', 0x8a1e2e).setOrigin(0.5, 0)]);
        this.art.add(sign);
        [180, 240, 300].forEach((x, k) => {
          const leg = this.add.container(x, 42);
          leg.add([this.add.rectangle(-6, 0, 5, 20, [0x2a3a5a, 0x5a5a60, 0x3a2a20][k]).setOrigin(0), this.add.rectangle(2, 0, 5, 20, [0x2a3a5a, 0x5a5a60, 0x3a2a20][k]).setOrigin(0)]);
          this.art.add(leg);
          this.tweens.add({ targets: leg, angle: { from: -6, to: 6 }, duration: 900 + k * 130, yoyo: true, repeat: -1, ease: 'Sine.easeInOut' });
        });
        const car = this.packard(260, 182);
        const hood = this.add.rectangle(290, 146, 40, 4, 0x2f6a3a).setAngle(-30); this.art.add(hood);
        const lucy = this.actor('lucy', 340, 182, { face: -1, scale: 0.9 });
        const lena = this.actor('lena', 380, 182, { face: -1 });
        void car; void lena;
        this.shot(300, 140, 2);
        this.cue = (i) => {
          if (i === 0) { this.at(200, () => this.turn(lucy, 1)); this.raise(lucy, -1.2, 400, 200); this.at(400, () => this.shot(240, 60, 2.6, 1400)); }
          if (i === 1) { this.shot(240, 56, 3.2); this.at(200, () => this.tweens.killTweensOf(this.art.list.filter((o) => o instanceof Phaser.GameObjects.Container && o.y === 42))); }
          if (i === 2) this.shot(240, 110, 1, 2500);
        };
        break;
      }
      case 'roof': {
        // the garage roof at sundown: the three of them sit on the ledge, backs to us, watching the sun go down over the lake
        const g = this.sky(0xf0a040, 0xd85a50);
        const sun = this.add.circle(250, 92, 34, 0xffe0a0);
        const halo = this.add.circle(250, 92, 60, 0xffd080, 0.25);
        this.art.add([halo, sun]);
        this.tweens.add({ targets: [sun, halo], y: 140, duration: 20000, ease: 'Sine.easeIn' });
        R(0, 120, WIDTH, 40, 0x2a5a8a);
        // the sun's path on the water
        const glint = this.add.rectangle(250, 128, 40, 2, 0xffe0a0, 0.6);
        this.art.add(glint);
        this.every(400, () => glint.setSize(30 + Math.random() * 30, 2).setX(250 - glint.width / 2 + 20));
        void g;
        R(0, 118, WIDTH, 3, 0x6a3a40); // the far shore, low on the horizon
        R(30, 150, 420, 36, 0x8a4a2c); R(30, 150, 420, 4, 0xc8783a);
        this.bird(60, 7000, 1500); this.bird(74, 8000, 2600); this.bird(48, 9000, 6000);
        const people = [
          this.actor('julian', 170, 154, { backSit: true }),
          this.actor('dez', 240, 154, { backSit: true }),
          this.actor('mo', 310, 154, { backSit: true }),
        ];
        // close on the backs of their heads one by one, then out to the four of them and the sun
        people.forEach((p, i) => this.at(i * 1500, () => this.shot(p.c.x, p.c.y - 40, 3)));
        this.at(4500, () => this.shot(250, 110, 2.2));
        this.at(4700, () => this.shot(240, 110, 1, 5000));
        break;
      }
      case 'stairwell': {
        // Mo holds the stairs alone: the gun comes up, he fires down into the dark, and he sits down for good
        this.sky(0x0e0c12, 0x2a1a1a);
        for (let i = 0; i < 8; i++) R(60 + i * 30, 160 - i * 16, 120, 16, 0x5a3a2a);
        const glow = this.add.circle(320, 110, 70, 0xffa030, 0.15);
        this.art.add(glow);
        this.flicker(glow, 0.16, 0.08, 70);
        const mo = this.actor('mo', 330, 176, { face: -1 });
        this.arm(mo, 'm1911');
        this.shot(330, 120, 3);
        this.raise(mo, 0.35, 3200, 600);
        this.at(3000, () => this.shot(280, 130, 1.6, 900));
        this.hand(mo, 2000);
        this.face(mo, 3300, 3.6);
        this.at(4200, () => this.shot(240, 130, 1.2));
        [4400, 5100, 5600, 6400, 7400].forEach((t, i) => this.fire(mo, t, { strong: i === 0, at: [90 + Math.random() * 100, 150 + Math.random() * 20] }));
        // flashes from below, answering, the bullets coming back up into the wall around him
        [4800, 5900, 6900, 7900].forEach((t, i) => this.at(t, () => {
          const fx = 80 + Math.random() * 120;
          const f = this.add.star(fx, 150, 6, 2, 7, 0xffe080);
          this.art.add(f);
          this.tweens.add({ targets: f, alpha: 0, duration: 120, onComplete: () => f.destroy() });
          audio.shot('smg', true);
          if (i < 3) this.bullet(fx, 150, 300 + Math.random() * 60, 90 + Math.random() * 40, null);
          else this.bullet(fx, 150, ...this.chest(mo), mo);
        }));
        this.face(mo, 8300, 3.6);
        this.at(8600, () => { this.raise(mo, HANG, 1400); });
        this.at(9800, () => { this.sit(mo); this.tweens.add({ targets: mo.c, y: 180, duration: 800 }); this.shot(330, 130, 2.6, 2400); });
        break;
      }
      case 'freighter': {
        this.sky(0x6a7a9a, 0xc8b8a8);
        R(0, 120, WIDTH, 66, 0x2a5a8a);
        const ship = this.add.container(0, 0);
        this.art.add(ship);
        const SR = (x: number, y: number, w: number, h: number, c: number): void => { ship.add(this.add.rectangle(x, y, w, h, c).setOrigin(0)); };
        SR(120, 90, 240, 40, 0x3a3a44); SR(300, 60, 40, 32, 0xe8e0d0); SR(312, 40, 12, 22, 0x8a2a20);
        ship.add(this.add.sprite(200, 92, charKey('julian'), 10).setScale(1).setOrigin(0.5, 1));
        this.tweens.add({ targets: ship, y: 3, duration: 1400, yoyo: true, repeat: -1, ease: 'Sine.easeInOut' });
        this.tweens.add({ targets: ship, x: 220, scale: 0.8, duration: 15000, ease: 'Sine.easeIn' });
        this.smokeFrom(() => [ship.x + 318 * ship.scale, ship.y + 40 * ship.scale], 500, 0x8a8890);
        this.every(240, () => {
          const w = this.add.rectangle(WIDTH + 10, 140 + Math.random() * 40, 10, 1, 0xd8e8f8, 0.6);
          this.art.add(w);
          this.tweens.add({ targets: w, x: -20, duration: 4000, onComplete: () => w.destroy() });
        });
        this.shot(200, 80, 2.4);
        this.at(800, () => this.shot(260, 100, 1, 6000));
        break;
      }
      case 'letter': {
        R(0, 0, WIDTH, ART_H, 0x5a3a22);
        const lamp = this.add.circle(420, 30, 90, 0xffc070, 0.12);
        this.art.add(lamp);
        this.flicker(lamp, 0.12, 0.04, 140);
        const paper = this.add.rectangle(240, 92, 260, 150, 0xf4f0e8).setAngle(-3);
        this.art.add(paper);
        this.art.add(this.add.rectangle(180, 90, 110, 120, 0xd8c8a0).setAngle(4));
        const mo = this.add.sprite(180, 140, charKey('mo'), 4).setScale(1.8).setOrigin(0.5, 1).setTint(0xd8b888);
        this.art.add(mo);
        this.art.add(txt(this, 250, 110, "I'm sorry. I am.", 0x3a2a1a));
        this.shot(180, 90, 1.8);
        this.at(400, () => this.shot(240, 92, 1.1, 5000));
        this.at(6000, () => this.shot(290, 112, 2.4, 3000));
        break;
      }
      case 'nicky': {
        // in the back: Mo walking away, Nicky's arm coming up behind him
        this.sky(0x2a1018, 0x6a2030);
        R(0, 120, WIDTH, 66, 0x8a1e2e);
        this.rain(1);
        const nicky = this.actor('nicky', 110, 174);
        const mo = this.actor('mo', 300, 174);
        this.walk(mo, 350, 3000, 0);
        this.arm(nicky, 'revolver');
        this.shot(240, 120, 1);
        this.face(nicky, 1000);                   // his eyes
        this.raise(nicky, 0.02, 3400, 1400);
        this.hand(nicky, 2300);                   // the revolver coming up
        this.face(mo, 3200, 2.6);                 // Mo, walking away, not looking back
        this.face(nicky, 4100, 4.2);              // closer
        this.at(4800, () => this.shot(230, 130, 1.2));
        this.fire(nicky, 5300, { target: mo, onHit: () => this.fall(mo, 1) });
        this.at(5700, () => this.shot(340, 150, 2.4));
        this.at(7200, () => this.shot(260, 140, 1.1, 3000));
        break;
      }
      case 'table_full':
      case 'table': {
        // the head of the long table: full, then emptying chair by chair; then only Dez
        R(0, 0, WIDTH, ART_H, 0x2a1418);
        const people: Cast[] = [];
        if (key === 'table_full') for (let i = 0; i < 5; i++) people.push(this.actor('patron', 90 + i * 70, 124, { sit: true, face: i % 2 === 0 ? 1 : -1 }));
        R(40, 110, 400, 40, 0xf0e8d8); R(40, 146, 400, 6, 0x7a4a28);
        const dez = this.actor('dez', 444, 140, { sit: true, face: -1 });
        void dez;
        for (let i = 0; i < 6; i++) {
          const f = this.add.circle(80 + i * 65, 100, 4, 0xffd070);
          const halo = this.add.circle(80 + i * 65, 100, 14, 0xffb040, 0.15);
          this.art.add(halo); this.art.add(f);
          this.flicker(f, 0.9, 0.1, 80 + i * 9);
          this.flicker(halo, 0.15, 0.07, 110 + i * 7);
        }
        people.forEach((p, i) => this.at(4500 + i * 1300, () => this.tweens.add({ targets: p.c, alpha: 0, duration: 1200 })));
        this.shot(240, 110, 1);
        this.at(500, () => this.shot(420, 110, key === 'table' ? 2.6 : 1.4, 9000));
        break;
      }
      case 'raid': {
        // one room, everyone draws: a standoff in close-ups, then the room goes up and Mo falls first
        this.sky(0x101018, 0x2a2a3a);
        R(0, 120, WIDTH, 66, 0x3a3a44);
        const fbi = this.actor('fbi', 80, 176);
        const ferro = this.actor('ferro', 400, 176, { face: -1 });
        const mo = this.actor('mo', 240, 176);
        this.arm(fbi, 'thompson');
        this.arm(ferro, 'shotgun');
        this.arm(mo, 'm1911');
        this.shot(240, 110, 1);
        this.raise(fbi, 0, 2600, 800);
        this.raise(ferro, 0, 2600, 1000);
        this.raise(mo, -0.05, 2000, 1400);
        // cut, cut, cut: hands, eyes, hands
        this.hand(fbi, 1300); this.face(fbi, 1900);
        this.hand(ferro, 2500); this.face(ferro, 3100);
        this.face(mo, 3700); this.hand(mo, 4200);
        this.at(4700, () => this.shot(240, 120, 1.1));
        this.fire(ferro, 5000, { sound: 'shotgun', target: mo, onHit: () => this.fall(mo, -1) });
        [5300, 5420, 5540, 5660, 5780].forEach((t, i) => this.fire(fbi, t, { sound: 'smg', strong: false, at: [380 + i * 12, 70 + i * 9] }));
        this.fire(ferro, 6000, { sound: 'shotgun', at: [40, 90] });
        this.at(6200, () => this.every(160, () => {
          const f = this.add.star(60 + Math.random() * 360, 90 + Math.random() * 60, 6, 2, 7, 0xffe080);
          this.art.add(f);
          this.tweens.add({ targets: f, alpha: 0, scale: 1.6, duration: 120, onComplete: () => f.destroy() });
        }));
        this.at(6400, () => this.shot(230, 160, 2.2, 3000));
        break;
      }
      case 'courtroom': {
        R(0, 0, WIDTH, ART_H, 0x6a4024); R(0, 120, WIDTH, 66, 0x8a5430); R(180, 40, 120, 80, 0x4a2a18);
        this.actor('julian', 240, 120, { sit: true });
        this.actor('dez', 100, 176);
        this.actor('brennan', 400, 176, { face: -1 });
        this.every(1700, () => {
          const f = this.add.rectangle(0, 0, WIDTH, ART_H, 0xffffff, 0.45).setOrigin(0);
          this.art.add(f);
          this.tweens.add({ targets: f, alpha: 0, duration: 260, onComplete: () => f.destroy() });
        });
        this.shot(240, 90, 3);
        this.at(800, () => this.shot(240, 100, 1.3, 4000));
        this.at(5600, () => this.shot(100, 120, 2.8, 0));
        break;
      }
      case 'arizona': {
        this.sky(0x6aa8e0, 0xf0c890);
        R(0, 130, WIDTH, 56, 0xd8a060);
        this.art.add(this.add.circle(400, 50, 22, 0xfff0b0));
        R(80, 90, 10, 50, 0x3a8a4a); R(70, 100, 8, 20, 0x3a8a4a); R(90, 106, 8, 16, 0x3a8a4a);
        const jul = this.actor('julian', 240, 176);
        this.walk(jul, 400, 9000, 2500, 146);
        this.at(2500, () => this.tweens.add({ targets: jul.c, scaleX: 1.1, scaleY: 1.1, duration: 9000 }));
        const weed = this.add.circle(-10, 168, 7, 0x8a6a3a);
        this.art.add(weed);
        this.tweens.add({ targets: weed, x: WIDTH + 20, angle: 720, duration: 7000, delay: 1000 });
        this.tweens.add({ targets: weed, y: 160, duration: 300, yoyo: true, repeat: -1, ease: 'Sine.easeOut' });
        this.shot(240, 130, 2.6);
        this.at(1800, () => this.shot(240, 110, 1, 5000));
        break;
      }
      case 'shotgun': {
        // the shotgun meant for Dez: it comes up slowly, Mo sees it, runs, steps in front of it
        this.sky(0x2a1018, 0x5a1a24);
        R(0, 120, WIDTH, 66, 0x8a1e2e);
        this.rain(1);
        const dez = this.actor('dez', 170, 176);
        const mo = this.actor('mo', 90, 176);
        const thug = this.actor('ferro', 420, 176, { face: -1 });
        this.arm(thug, 'shotgun');
        this.shot(240, 120, 1);
        this.at(800, () => this.shot(415, 125, 3));
        this.raise(thug, 0.02, 3600, 900);
        this.at(2600, () => this.shot(170, 120, 3));             // Dez hasn't seen it
        this.at(3400, () => this.shot(95, 120, 3));              // Mo has
        this.walk(mo, 250, 900, 3900);
        this.at(4300, () => this.shot(250, 130, 1.4));
        this.hand(thug, 1800);
        this.fire(thug, 4900, { sound: 'shotgun', target: mo, onHit: () => this.fall(mo, -1) });
        this.face(dez, 5600, 3);
        this.at(6400, () => { this.walk(dez, 222, 900, 0); });
        this.at(7400, () => { this.sit(dez); this.shot(235, 160, 2.6, 2500); });
        break;
      }
      case 'beach': {
        this.sky(0x8ac8f0, 0xd8f0ff);
        R(0, 100, WIDTH, 40, 0x3a8ac8); R(0, 140, WIDTH, 46, 0xf0d8a0);
        this.art.add(this.add.circle(80, 40, 20, 0xfff0b0));
        R(196, 164, 64, 16, 0xe04050);
        R(218, 160, 18, 8, 0x6a4024);
        this.every(900, () => {
          const w = this.add.rectangle(0, 138, WIDTH, 2, 0xf0f8ff, 0.8).setOrigin(0);
          this.art.add(w);
          this.tweens.add({ targets: w, y: 146, alpha: 0, duration: 1800, onComplete: () => w.destroy() });
        });
        this.bird(30, 9000, 500, 0x5a5a6a); this.bird(46, 11000, 3000, 0x5a5a6a);
        this.actor('dez', 196, 174, { sit: true });
        this.actor('lucy', 262, 174, { sit: true, face: -1, scale: 0.8 });
        this.shot(230, 150, 2.6);
        this.at(500, () => this.shot(240, 100, 1, 7000));
        break;
      }
      default:
        this.sky(0x15131a, 0x2a2630);
    }
  }
}

