import Phaser from 'phaser';
import { TILE, WIDTH, HEIGHT } from '../config';
import { Actor } from '../entities/Actor';
import { DARK_DEPTH } from './Lighting';
import { SPRITES } from './spriteData';
import { makeVehicle } from './textures';
import { drawCityBuildings, drawRoadMarkings } from './cityArt';
import { cityMap, BLOCK_H, BLOCK_W, BX, BY, CITY_COLS, CITY_ROWS, MAP_COLS, HWY_Y, PRISON, ROAD, STREET_ROWS, markerFor, landmarks, BANK_KIND, POLICE_KIND, CELL, type Building, type Destination, type Lane, type Room } from './cityMap';
import { txt, type Txt } from './ui';
import { audio } from './audio';
import { touch, touchEnabled } from './touch';
import { settings } from './settings';
import { session } from './session';
import { RADIO } from '../data/index';
import { runDialogue } from '../scenes/DialogueScene';
import { CityExtras } from './CityExtras';
import type { Dialogue, DialogueChoice } from '../core/dialogueRunner';
import type { MissionScene } from '../scenes/MissionScene';

/**
 * Free roam between missions: pedestrians who stroll the sidewalks and scatter at gunfire,
 * traffic you can pull a driver out of and drive yourself, a wanted level that sends the police,
 * and a marker that starts the next job.
 */

interface Ped { a: Actor; tx: number; ty: number; waitUntil: number; fleeUntil: number; fx: number; fy: number; speed: number; picked?: boolean }
/** A beat cop: strolls like anyone else, but notices bodies, blood and gunfire. */
interface Patrol extends Ped { mode: 'beat' | 'body' | 'stop'; askedAt: number }
interface Body { x: number; y: number; found: boolean; a: Actor }
interface Car {
  img: Phaser.Physics.Arcade.Image;
  lane: Lane | null; // null once someone has taken it (driven or abandoned)
  speed: number;
  cruise: number;
  heading: number;
  /** A roadster: quicker off the line, a higher top end, lighter on its feet, and it can't take a beating. */
  sport?: boolean;
}

const PED_COUNT = 28;
/** Hit points of a car: passing traffic, a chase car, and the one you're driving. */
const TRAFFIC_HP = 120;
/** What the desk sergeant pays for each kind of street thug, and the citations for a run of them. */
const BOUNTY: Record<string, number> = { thug: 20, thugBlackjack: 30, goon: 45 };
const AWARDS = [
  { at: 1, name: "CITIZEN'S COMMENDATION", cash: 10 },
  { at: 3, name: 'PRECINCT CITATION', cash: 25 },
  { at: 6, name: 'MEDAL OF VALOR', cash: 50 },
  { at: 10, name: 'KEY TO THE CITY', cash: 100 },
];
const CHASER_HP = 170;
const PLAYER_CAR_HP = 240;
const PATROL_COUNT = 4;
/** How far a cop can see a crime, a body or a bloodstain. */
const COP_SIGHT = 230;
const CAR_TYPES = ['sedan ford', 'taxi', 'packard', 'roadster', 'delivery truck', 'pickup', 'sedan', 'limo', 'roadster cream', 'ford'];
/** Top speed and acceleration of a roadster. */
const SPORT_SPEED = 340;
const SPORT_ACCEL = 270;
const SPORT_HP = 150;
const CAR_W = 36;
const CAR_H = 70;
/** Traffic light cycle per crossing (ms): east-west green, amber, north-south green, amber. */
const GREEN_MS = 6500;
const AMBER_MS = 1800;
const CYCLE_MS = 2 * (GREEN_MS + AMBER_MS);
const MAX_SPEED = 230;
const center = (t: number): number => t * TILE + TILE / 2;

/** A story drive (drives.json). */
export interface DriveDef {
  title: string; length: number; district: string;
  /** Start at the gate of the state penitentiary, out in the country, on the highway into town. */
  fromPrison?: boolean;
  lines: { at: number; speaker: string; text: string }[];
  chase?: { every: number; max: number; speed: number; catch: number; color: string; label: string; siren: boolean; busted: string };
}

export class CityLife {
  peds: Ped[] = [];
  cars: Car[] = [];
  driving: Car | null = null;
  wanted = 0;
  patrol: Patrol[] = [];
  private bodies: Body[] = [];
  /** Until when the city is on edge after a body turned up: cops are harder to talk round. */
  private onEdgeUntil = 0;
  private questioning = false;
  private bloodFadeAt = 0;
  private lookAt = 0;
  private quietSince = 0;
  private pedGroup: Phaser.Physics.Arcade.Group;
  private carGroup: Phaser.Physics.Arcade.Group;
  private pedKeys: string[];
  private marker: { x: number; y: number; g: Phaser.GameObjects.Graphics; label: Txt };
  private hudG: Phaser.GameObjects.Graphics;
  private hint: Txt;
  private arriving = false;
  private cuffing = 0;
  /** Street-corner business near where you start: a hot-dog cart, a phone booth, a newsboy. */
  /** Safehouses, rackets, the clock, taxis and posters (not on story drives). */
  extras: CityExtras | null = null;
  private corners: { kind: 'cart' | 'phone' | 'news'; x: number; y: number; a?: Actor }[] = [];
  private shoutAt = 0;
  /** A bank job: 'held' once you've stuck up the counter, 'cleaned' once the vault's empty. */
  private heist: 'held' | 'cleaned' | null = null;
  private bankDone = false;
  /** A side job from the newsboy: run an envelope to a door across town before the time's up. */
  private job: { x: number; y: number; place: string; until: number; pay: number } | null = null;
  private jobText!: Txt;
  private shoutIdx = 0;
  private cash!: Txt;
  /** The manhunt in chapter 5: twice the beat cops, and any of them knows Dez on sight. */
  hunted = false;
  private get patrolTarget(): number { return this.hunted ? PATROL_COUNT * 2 + 2 : PATROL_COUNT; }
  private scareAt = 0;
  /** Where the job (or the drive) ends, and how you arrive there. */
  dest: Destination;
  /** A story drive through the city: its lines, and whoever's chasing you. */
  private driveDef: DriveDef | null = null;
  private driveStart = 1;
  private linesSaid = new Set<number>();
  private chasers: { img: Phaser.Physics.Arcade.Image; heading: number; speed: number; slowFor: number }[] = [];
  /** Cars on fire or burnt out: smoke (and flames, near the end) until they go cold. */
  private burning: { img: Phaser.Physics.Arcade.Image; next: number; until: number }[] = [];
  private chaseAt = 0;
  private sirenAt = 0;
  private caught = 0;
  get isDrive(): boolean { return !!this.driveDef; }
  private eKey: Phaser.Input.Keyboard.Key;
  private ui: Phaser.GameObjects.GameObject[] = [];
  private lightsG: Phaser.GameObjects.Graphics;
  /** Inside a building: which room, and where to come back out on the street. */
  inside: { room: Room; back: [number, number] } | null = null;

  constructor(private s: MissionScene, private nextId: string, nextTitle: string, drive?: DriveDef, driveTo?: string) {
    this.driveDef = drive ?? null;
    const city = cityMap();
    this.pedKeys = Object.keys(SPRITES).filter((k) => k.startsWith('ped_') && k !== 'ped_soldier');
    this.pedGroup = s.physics.add.group();
    this.carGroup = s.physics.add.group({ immovable: true });

    // the buildings themselves: rooftops and street fronts over the plain wall tiles; lit windows glow
    s.lamps.push(...drawCityBuildings(s, city.buildings, s.m.district));
    // the bank, with its name in gold over the door
    for (const b of city.buildings.filter((b) => b.kind === BANK_KIND)) {
      const x = (b.x + b.door) * TILE + TILE / 2;
      const y = (b.y + b.h) * TILE - 40;
      const t = txt(s, x, y, 'PORT ASHBY SAVINGS BANK', 0xf0d060).setOrigin(0.5).setDepth(-88);
      s.add.rectangle(x, y, t.width + 10, t.height + 6, 0x14202a, 0.95).setStrokeStyle(1, 0xc8a040).setDepth(-89);
    }
    // the precinct house: a blue sign, the globe lamps either side, and two prowl cars out front
    for (const b of city.buildings.filter((b) => b.kind === POLICE_KIND)) {
      const x = (b.x + b.door) * TILE + TILE / 2;
      const y = (b.y + b.h) * TILE - 40;
      const t = txt(s, x, y, 'POLICE - 3RD PRECINCT', 0xe8f0ff).setOrigin(0.5).setDepth(-88);
      s.add.rectangle(x, y, t.width + 10, t.height + 6, 0x1a2a5a, 0.95).setStrokeStyle(1, 0x9ab0e0).setDepth(-89);
      for (const dx of [-28, 28]) {
        s.add.circle(x + dx, y + 12, 4, 0x6ab0ff).setDepth(-88);
        s.lamps.push({ x: x + dx, y: y + 16, r: 46 });
      }
    }
    this.drawCountry();
    // the cells' bars, over the front wall of the cell
    const station = city.rooms[POLICE_KIND];
    if (station) {
      makeBarsTexture(s);
      const by = (station.y + CELL.y + CELL.h - 1) * TILE;
      for (let x = CELL.x + 1; x < CELL.x + CELL.w - 1; x++) s.add.image((station.x + x) * TILE, by, 'cell_bars').setOrigin(0).setDepth(by + 40);
    }
    // the places from the story have their names up over the door
    for (const [place, b] of landmarks()) {
      const label = place.toUpperCase().replace(/^THE /, '').slice(0, 22);
      const x = (b.x + b.door) * TILE + TILE / 2;
      const y = (b.y + b.h) * TILE - 40;
      const t = txt(s, x, y, label, 0xf0d890).setOrigin(0.5).setDepth(-88);
      s.add.rectangle(x, y, t.width + 8, t.height + 5, 0x1a1214, 0.92).setStrokeStyle(1, 0x8a6a3a).setDepth(-89);
    }
    // the ground under a building is never seen: stop drawing it (it still blocks)
    for (const b of city.buildings) {
      for (let y = b.y; y < b.y + b.h; y++) for (let x = b.x; x < b.x + b.w; x++) {
        const t = s.layer.getTileAt(x, y);
        if (t) t.visible = false;
      }
    }
    drawRoadMarkings(s);
    this.lightsG = s.add.graphics().setDepth(STREET_ROWS * TILE + 100);

    // pedestrians
    for (let i = 0; i < PED_COUNT; i++) this.spawnPed(true);
    if (!drive) this.setUpCorners(city.sidewalks, city.spawn);
    // Chapter 5: Dez's face is in every paper, and the whole force is out looking for him
    this.hunted = session.state.chapter === '5' && !drive;
    if (this.hunted) {
      this.wantedPosters(city.buildings);
      s.time.delayedCall(1200, () => s.hud?.bark('RADIO', 'All units: Desmond Carter, wanted for the payroll job. Approach with caution.'));
      s.time.delayedCall(5200, () => s.hud?.bark('DEZ', 'Every cop in town has my face. Keep off the main drag.'));
    }
    for (let i = 0; i < this.patrolTarget; i++) this.spawnPatrol(true);
    // traffic: one car per lane, a second on every other lane
    city.lanes.forEach((lane, i) => {
      this.addTraffic(lane, Math.random());
      if (i % 2 === 0) this.addTraffic(lane, Math.random());
    });
    // parked cars, free to take
    for (const p of city.parked) {
      const car = this.makeCar(center(p.x), p.y * TILE + CAR_H / 2 + 4, -Math.PI / 2, null);
      car.speed = 0;
    }

    // colliders
    const p = s.physics;
    p.add.collider(this.pedGroup, s.layer);
    p.add.collider(this.pedGroup, s.solidGroup);
    p.add.collider(s.crewGroup, this.pedGroup);
    p.add.collider(s.crewGroup, this.carGroup);
    p.add.collider(s.enemyGroup, this.carGroup);
    p.add.overlap(s.bullets, this.pedGroup, (b, ped) => {
      const info = s.bulletInfo.get(b as Phaser.GameObjects.GameObject);
      const a = ped as unknown as Actor;
      if (!info || !a.alive) return;
      s.killBullet(b as Phaser.GameObjects.GameObject);
      this.hitPed(a, info.dmg, info.owner);
    });
    p.add.overlap(s.bullets, this.carGroup, (b, c) => this.shootCar(b as Phaser.Physics.Arcade.Image, c as Phaser.Physics.Arcade.Image));

    // the marker for the next job
    this.dest = drive ? markerFor(driveTo ?? `drive:${drive.title}`, driveTo ? nextTitle : drive.title, 34, 90) : markerFor(nextId, nextTitle);
    const [mx, my] = this.dest.at;
    const g = s.add.graphics().setDepth(DARK_DEPTH + 3);
    const label = txt(s, 0, 0, nextTitle.toUpperCase(), 0xffd860).setDepth(DARK_DEPTH + 3);
    label.setPosition(center(mx) - label.width / 2, center(my) - 34);
    this.marker = { x: center(mx), y: center(my), g, label };

    // screen overlay: wanted stars, the arrow to the marker, controls
    this.hudG = s.add.graphics().setScrollFactor(0).setDepth(DARK_DEPTH + 20);
    this.cash = txt(s, WIDTH - 60, 58, '', 0x9fc27a).setScrollFactor(0).setDepth(DARK_DEPTH + 21);
    this.jobText = txt(s, 8, 58, '', 0x8ac0f0).setScrollFactor(0).setDepth(DARK_DEPTH + 21);
    this.hint = txt(s, 0, HEIGHT - 12, '', 0xa89c84).setScrollFactor(0).setDepth(DARK_DEPTH + 20);
    this.ui.push(this.hudG, this.hint);
    this.eKey = s.input.keyboard!.addKey(settings.keys.use);
    if (!drive) this.extras = new CityExtras(s, this);
    this.quietSince = s.time.now;
    this.streetBounds();
    for (const c of s.crew()) c.holstered = true;
    // the way out of every interior: a door in the bottom wall, a mat in front of it
    for (const r of city.rooms) {
      const x = center(r.exit[0]);
      const y = (r.exit[1] + 1) * TILE;
      s.add.rectangle(x, y - TILE - 7, 30, 12, 0x7a3a2a).setDepth(-80);
      s.add.rectangle(x, y - TILE - 7, 24, 7, 0x9a5a3a).setDepth(-80);
      s.add.image(x, y, 'door').setOrigin(0.5, 1).setDepth(y - TILE - 14);
      s.lamps.push({ x, y: y - TILE - 24, r: 30, a: 0.6 });
    }
  }

  // ================= going inside =================
  /** Keep the camera on the streets; the interiors below the lake stay out of view. */
  private streetBounds(): void {
    this.s.cameras.main.setBounds(0, 0, MAP_COLS * TILE, CITY_ROWS * TILE);
  }

  /** "Go inside" at a building's front door, or "Leave" at a room's doorway. */
  doorPrompt(fx: number, fy: number): { key: object; label: string; x: number; y: number; run: () => void } | null {
    if (this.driving) return null;
    if (this.inside) {
      const r = this.inside.room;
      const x = center(r.exit[0]);
      const y = r.exit[1] * TILE;
      return Math.hypot(fx - x, fy - y) < 30 ? { key: r, label: `Leave ${r.name}`, x, y: y - 8, run: () => this.leave() } : null;
    }
    const extra = this.extras?.doorPrompt(fx, fy);
    if (extra) return extra;
    const city = cityMap();
    for (const b of city.buildings) {
      const x = center(b.x + b.door);
      const y = (b.y + b.h) * TILE;
      if (Math.abs(fx - x) < 18 && fy > y - 6 && fy < y + 26) {
        const r = city.rooms[b.kind];
        return { key: b, label: `Go inside ${r.name}`, x, y: y - 20, run: () => this.enter(b) };
      }
    }
    return null;
  }

  /** Headlights: a beam ahead of every car that's moving (and the one you're driving). */
  headlights(): { x: number; y: number; angle: number; len: number }[] {
    const out: { x: number; y: number; angle: number; len: number }[] = [];
    const cars = [...this.cars, ...this.chasers.map((c) => ({ img: c.img, heading: c.heading, speed: c.speed, lane: null }))];
    for (const c of cars) {
      if (Math.abs(c.speed) < 5 && c !== this.driving) continue;
      const h = c.heading;
      out.push({ x: c.img.x + Math.cos(h) * (CAR_H / 2 - 4), y: c.img.y + Math.sin(h) * (CAR_H / 2 - 4), angle: h, len: c === this.driving ? 170 : 120 });
    }
    return out;
  }

  private setUpCorners(sidewalks: [number, number][], spawn: [number, number]): void {
    const s = this.s;
    makeCornerTextures(s);
    const near = sidewalks.filter(([x, y]) => { const d = Math.hypot(x - spawn[0], y - spawn[1]); return d > 3 && d < 14; })
      .sort((a, b) => (a[0] * 31 + a[1] * 17) % 23 - (b[0] * 31 + b[1] * 17) % 23);
    const taken: [number, number][] = [];
    const pick = (): [number, number] | null => {
      const t = near.find(([x, y]) => taken.every(([u, v]) => Math.hypot(x - u, y - v) > 5));
      if (t) taken.push(t);
      return t ?? null;
    };
    for (const kind of ['cart', 'phone', 'news'] as const) {
      const t = pick();
      if (!t) continue;
      const x = center(t[0]);
      const y = center(t[1]);
      if (kind === 'news') {
        const a = new Actor(s, x, y - 10, s.lookKey('city_newsboy', undefined, 'ped_boy' in SPRITES ? 'ped_boy' : this.pedKeys[0]), 'npc');
        a.face = 'front';
        this.corners.push({ kind, x, y, a });
        s.add.image(x + 12, y + 6, 'corner_papers').setDepth(y + 6);
      } else {
        const img = s.physics.add.staticImage(x, y - (kind === 'phone' ? 14 : 4), kind === 'cart' ? 'corner_cart' : 'corner_phone');
        img.setDepth(y + 12);
        s.physics.add.collider(s.crewGroup, img);
        this.corners.push({ kind, x, y });
      }
    }
  }

  /** The newsboy hollers the day's headlines at anyone passing. */
  private updateNewsboy(time: number): void {
    const n = this.corners.find((c) => c.kind === 'news');
    if (!n?.a) return;
    n.a.syncVisuals(time, false);
    const me = this.s.active;
    if (time < this.shoutAt || Phaser.Math.Distance.Between(me.x, me.y, n.x, n.y) > 170) return;
    this.shoutAt = time + 9000;
    const lines = RADIO[this.s.m.radioDate ?? ''] ?? [];
    const pool = lines.length ? lines.map((l) => l.text) : ['Read all about it!'];
    const text = pool[this.shoutIdx++ % pool.length];
    this.s.hud?.bark('NEWSBOY', `Extra! Extra! ${text.length > 70 ? text.slice(0, 67).replace(/\s+\S*$/, '') + '...' : text}`);
  }

  /** "Everybody down! Nobody's a hero today." The alarm goes, and the guards come for you. */
  private stickUp(r: { x: number; y: number }): void {
    this.heist = 'held';
    audio.alarm();
    this.s.cameras.main.shake(200, 0.006);
    this.s.hud?.bark(this.s.active.kind.toUpperCase(), Phaser.Utils.Array.GetRandom(["Everybody down! Nobody's a hero today!", 'This is a stick-up! Hands on the floor!', "Nobody moves, nobody bleeds!"]));
    this.s.time.delayedCall(1400, () => this.s.hud?.bark('TELLER', "Please! Don't shoot! The vault's in the back!"));
    // the guards come out of the back office, and one more from the lobby
    for (const [dx, dy] of [[2, 1], [13, 7], [8, 8]] as const) this.s.spawnCityEnemy('guard', r.x + dx, r.y + dy);
  }

  private crackVault(): void {
    const take = Phaser.Math.Between(140, 280);
    session.state.money += take;
    this.heist = 'cleaned';
    this.bankDone = true;
    audio.unlock();
    audio.pickup();
    this.s.hud?.toast(`The vault: +$${take}`);
    this.s.hud?.bark(this.s.active.kind.toUpperCase(), "That's the lot. Out the front, now - the cops'll be on the way.");
  }

  /** "Take this to the man at ___. Don't open it." */
  private offerJob(): void {
    const me = this.s.active;
    const far = [...landmarks()].map(([place, b]) => ({ place, x: center(b.x + b.door), y: (b.y + b.h) * TILE + 6 }))
      .filter((p) => { const d = Phaser.Math.Distance.Between(p.x, p.y, me.x, me.y); return d > 500 && d < 1800; });
    if (!far.length) { this.s.hud?.bark('NEWSBOY', "Nothin' today, mister."); return; }
    const t = far[Math.floor(Math.random() * far.length)];
    const secs = Math.round(Phaser.Math.Distance.Between(t.x, t.y, me.x, me.y) / 38) + 25;
    this.job = { ...t, until: this.s.time.now + secs * 1000, pay: 8 + Math.round(secs / 6) };
    audio.click();
    this.s.hud?.bark('NEWSBOY', `Numbers slips for the man at ${t.place}. ${secs} seconds, and don't open it.`);
  }

  private updateJob(time: number): void {
    const j = this.job;
    if (!j) { if (this.jobText.text) this.jobText.setText(''); return; }
    const left = Math.ceil((j.until - time) / 1000);
    this.jobText.setText(`ENVELOPE > ${j.place.toUpperCase()}  ${Math.max(0, left)}s`);
    const me = this.s.active;
    const px = this.driving ? this.driving.img.x : me.x;
    const py = this.driving ? this.driving.img.y : me.y + 10;
    if (Phaser.Math.Distance.Between(px, py, j.x, j.y) < 40) {
      session.state.money += j.pay;
      audio.pickup();
      this.s.hud?.toast(`Delivered. +$${j.pay}`);
      this.job = null;
    } else if (left <= 0) {
      this.s.hud?.bark('DEZ', "Too slow. Somebody else'll run it next time.");
      this.job = null;
    }
  }

  /** The cart and the booth: a hot dog for a dollar, a favour on the phone for fifteen. */
  cornerPrompt(fx: number, fy: number): { key: object; label: string; x: number; y: number; hold?: number; run: () => void } | null {
    const cab = this.extras?.cornerPrompt(fx, fy);
    if (cab) return cab;
    if (this.driving) return null;
    const st = session.state;
    // the bank: stick up the counter, then crack the vault
    if (this.inside?.room.kind === BANK_KIND) {
      const r = this.inside.room;
      const counter = { x: center(r.keeper.x), y: (r.keeper.y + 2) * TILE + 20 };
      const vault = { x: center(r.x + 13), y: (r.y + 2) * TILE + 16 };
      const me1 = this.s.active;
      if (!this.heist && !this.bankDone && Phaser.Math.Distance.Between(fx, fy, counter.x, counter.y) < 46) {
        if (!me1.armed) return { key: r, label: 'Draw a gun (X) to stick up the bank', x: counter.x, y: counter.y - 20, run: () => this.s.hud?.toast('You need a gun out for this.') };
        return { key: r, label: 'Stick up the bank', x: counter.x, y: counter.y - 20, run: () => this.stickUp(r) };
      }
      if (this.heist === 'held' && Phaser.Math.Distance.Between(fx, fy, vault.x, vault.y) < 40) {
        return { key: vault, label: 'Crack the vault (hold E)', x: vault.x, y: vault.y - 24, hold: 3.5, run: () => this.crackVault() };
      }
    }
    // Ma's laundry gets blood out of anything, and doesn't ask
    const laundry = landmarks().get('Rossi Hand Laundry');
    const me0 = this.s.active;
    if (laundry && (me0.blood > 0 || me0.mud > 0)) {
      const lx = center(laundry.x + laundry.door);
      const ly = (laundry.y + laundry.h) * TILE;
      if (Math.abs(fx - lx) < 40 && Math.abs(fy - ly) < 30) {
        return { key: laundry, label: st.money >= 3 ? 'Get your clothes cleaned ($3)' : "Clothes cleaned, $3 (you're short)", x: lx, y: ly - 24, run: () => {
          if (st.money < 3) { this.s.hud?.toast('Not enough for the laundry.'); return; }
          st.money -= 3;
          me0.setBlood(0);
          me0.setMud(0);
          audio.pickup();
          this.s.hud?.bark('MRS. ROSSI', Phaser.Utils.Array.GetRandom(["Give it here. I don't want to know.", "Wine. It's wine. Say it's wine.", "Sit. Five minutes. Don't drip on my floor."]));
        } };
      }
    }
    for (const c of this.corners) {
      if (c.kind === 'news' && Phaser.Math.Distance.Between(fx, fy, c.x, c.y + 8) < 34) {
        if (this.job) return null;
        return { key: c, label: 'Ask the newsboy for work', x: c.x, y: c.y - 24, run: () => this.offerJob() };
      }
      if (Phaser.Math.Distance.Between(fx, fy, c.x, c.y + 8) > 30) continue;
      if (c.kind === 'cart') {
        return { key: c, label: st.money >= 1 ? 'Buy a hot dog ($1)' : 'Hot dogs, $1 (you\'re broke)', x: c.x, y: c.y - 12, run: () => {
          if (st.money < 1) { this.s.hud?.bark('VENDOR', 'No dough, no dog, pal.'); return; }
          st.money -= 1;
          const me = this.s.active;
          me.hp = Math.min(me.maxHp, me.hp + 40);
          audio.pickup();
          this.s.hud?.bark('VENDOR', Phaser.Utils.Array.GetRandom(['Mustard and onions. Enjoy.', 'Best dog in Port Ashby.', 'Eat it while it\'s hot.']));
        } };
      }
      if (c.kind === 'phone') {
        if (!this.wanted) return { key: c, label: 'Phone booth (nobody to call)', x: c.x, y: c.y - 30, run: () => this.s.hud?.toast('The line hums. Nobody to call.') };
        // the bigger the heat, the bigger the favour
        const fee = 15 * this.wanted;
        return { key: c, label: st.money >= fee ? `Call in a favour: lose the cops ($${fee})` : `Call in a favour ($${fee}, you're short)`, x: c.x, y: c.y - 30, run: () => {
          if (st.money < fee) { this.s.hud?.toast('Not enough for a favour.'); return; }
          st.money -= fee;
          this.wanted = 0;
          audio.click();
          this.s.hud?.bark('RADIO', 'All units, disregard. Suspect description was wrong. Resume patrol.');
        } };
      }
    }
    return null;
  }

  /** Close behind someone on the street (and not in a car): lift their wallet. */
  pickPrompt(fx: number, fy: number): { key: object; label: string; x: number; y: number; run: () => void } | null {
    if (this.driving || this.inside || this.wanted) return null;
    const now = this.s.time.now;
    for (const p of this.peds) {
      if (!p.a.alive || p.picked || p.fleeUntil > now) continue;
      if (Phaser.Math.Distance.Between(fx, fy, p.a.x, p.a.y + 10) > 26) continue;
      return { key: p, label: 'Pick their pocket', x: p.a.x, y: p.a.y - 4, run: () => this.pickpocket(p) };
    }
    return null;
  }

  private pickpocket(p: Ped): void {
    const me = this.s.active;
    const a = p.a;
    p.picked = true;
    // from behind it's easy; if they're looking at you, it isn't
    const toMe = Phaser.Math.Angle.Between(a.x, a.y, me.x, me.y);
    const facing = Math.abs(Phaser.Math.Angle.Wrap(toMe - a.aim)) < 1.1;
    const odds = (facing ? 0.4 : 0.85) - me.blood * 0.08;
    if (Math.random() < odds) {
      const take = Phaser.Math.Between(2, 14) + (Math.random() < 0.1 ? 20 : 0);
      session.state.money += take;
      audio.pickup();
      this.s.hud?.toast(`Lifted a wallet: +$${take}`);
      return;
    }
    // caught
    audio.punch();
    a.setIcon('!', 0xd8343a);
    this.s.hud?.bark('BYSTANDER', Phaser.Utils.Array.GetRandom(['Hey! Thief! THIEF!', 'My wallet! Stop him!', 'Get your hand outta my coat!']));
    this.panic(a.x, a.y, 160);
    if (this.copSees(me.x, me.y + 8, COP_SIGHT + 60)) this.crime(1);
  }

  private moveTo(x: number, y: number, then: () => void): void {
    const me = this.s.active;
    const cam = this.s.cameras.main;
    this.s.inCutscene = true;
    (me.body as Phaser.Physics.Arcade.Body).setVelocity(0, 0);
    audio.click();
    cam.fadeOut(160, 0, 0, 0);
    cam.once('camerafadeoutcomplete', () => {
      then();
      me.setPosition(x, y - 10);
      (me.body as Phaser.Physics.Arcade.Body).reset(x, y - 10);
      cam.centerOn(x, y);
      cam.fadeIn(220, 0, 0, 0);
      this.s.inCutscene = false;
    });
  }

  private enter(b: Building): void {
    const room = cityMap().rooms[b.kind];
    const back: [number, number] = [center(b.x + b.door), (b.y + b.h) * TILE + 18];
    this.moveTo(center(room.spawn[0]), center(room.spawn[1]), () => {
      this.inside = { room, back };
      this.s.cameras.main.setBounds(room.x * TILE, room.y * TILE, room.w * TILE, room.h * TILE);
      this.marker.label.setVisible(false);
    });
  }

  private leave(): void {
    if (!this.inside) return;
    const [x, y] = this.inside.back;
    this.moveTo(x, y, () => {
      const wasBank = this.inside?.room.kind === BANK_KIND;
      this.inside = null;
      this.streetBounds();
      this.marker.label.setVisible(true);
      if (wasBank && this.heist) {
        this.s.hud?.bark('RADIO', 'All units! Robbery at Port Ashby Savings! Shots fired!');
        this.crime(this.heist === 'cleaned' ? 3 : 2);
        this.heist = null;
      }
    });
  }

  // ================= pedestrians =================
  /** Where the street life gathers round: you, or the door you went in by. */
  private get anchor(): { x: number; y: number } {
    if (this.inside) return { x: this.inside.back[0], y: this.inside.back[1] };
    return this.s.active;
  }

  private spawnPed(anywhere: boolean): void {
    const city = cityMap();
    const me = this.anchor;
    let tile: [number, number] | undefined;
    for (let tries = 0; tries < 40 && !tile; tries++) {
      const t = city.sidewalks[Math.floor(Math.random() * city.sidewalks.length)];
      const d = me ? Math.hypot(center(t[0]) - me.x, center(t[1]) - me.y) : 9999;
      if (anywhere ? d > 60 && d < 900 : d > 300 && d < 800) tile = t;
    }
    if (!tile) return;
    const id = this.pedKeys[Math.floor(Math.random() * this.pedKeys.length)];
    const key = this.s.lookKey(`city_${id}`, undefined, id);
    const a = new Actor(this.s, center(tile[0]), center(tile[1]) - 10, key, 'npc');
    a.hp = a.maxHp = 30;
    this.pedGroup.add(a);
    (a.body as Phaser.Physics.Arcade.Body).setDrag(400, 400);
    this.peds.push({ a, tx: a.x, ty: a.y, waitUntil: 0, fleeUntil: 0, fx: 0, fy: 0, speed: 26 + Math.random() * 14 });
  }

  /** A sidewalk tile a few steps away in a straight line, so people stroll along the pavement. */
  private nextStroll(p: Ped): void {
    const g = cityMap().map;
    const tx = Math.floor(p.a.x / TILE);
    const ty = Math.floor((p.a.y + 10) / TILE);
    const dirs = Phaser.Utils.Array.Shuffle([[1, 0], [-1, 0], [0, 1], [0, -1]]);
    const walk = (x: number, y: number): boolean => g[y]?.[x] === '.' || g[y]?.[x] === 'L';
    for (const [dx, dy] of dirs) {
      let n = 0;
      const max = 3 + Math.floor(Math.random() * 8);
      while (n < max && walk(tx + dx * (n + 1), ty + dy * (n + 1))) n++;
      if (n > 0) { p.tx = center(tx + dx * n); p.ty = center(ty + dy * n) - 10; return; }
    }
    p.tx = p.a.x; p.ty = p.a.y;
  }

  /** Gunfire or a fight: everyone nearby runs. */
  panic(x: number, y: number, radius: number, shooter?: Actor): void {
    const now = this.s.time.now;
    if (shooter?.faction === 'crew' && this.wanted < 2 && !this.selfDefense() && this.copSees(shooter.x, shooter.y + 8)) this.crime(1);
    for (const p of this.peds) {
      if (!p.a.alive) continue;
      if (Phaser.Math.Distance.Between(p.a.x, p.a.y, x, y) > radius) continue;
      if (p.fleeUntil < now) p.a.setIcon('!', 0xffd860);
      p.fleeUntil = now + 3500 + Math.random() * 2500;
      p.fx = x; p.fy = y;
    }
  }

  /** Pulled a gun on the street: everyone close enough to see it runs, and someone yells about it. */
  gunDrawn(a: Actor): void {
    const near = this.peds.filter((p) => p.a.alive && p.fleeUntil < this.s.time.now && Phaser.Math.Distance.Between(p.a.x, p.a.y, a.x, a.y) < 150);
    this.panic(a.x, a.y, 150);
    if (near.length) this.s.hud?.bark('BYSTANDER', Phaser.Utils.Array.GetRandom(["He's got a gun!", 'Gun! He has a gun!', 'Somebody call the cops!', 'Run!']));
  }

  hitPed(a: Actor, dmg: number, src: Actor | null): void {
    if (!a.alive) return;
    a.hp -= dmg;
    a.hurtUntil = this.s.time.now + 90;
    this.s.blood(a.x, a.y + 10, 4);
    this.panic(a.x, a.y, 200);
    if (a.hp > 0) return;
    a.state = 'dead';
    a.setIcon(null);
    (a.body as Phaser.Physics.Arcade.Body).setVelocity(0, 0).enable = false;
    a.anims.stop();
    a.setFrame(0).setRotation(Math.random() < 0.5 ? Math.PI / 2 : -Math.PI / 2).setTint(0x6a5a5a).setDepth(a.feetY - 20);
    this.s.add.image(a.x, a.y + 14, 'blood').setScale(2).setDepth(-50).setAlpha(0.9);
    const wasCop = this.patrol.some((p) => p.a === a);
    if (src?.faction === 'crew') {
      src.addBlood(1);
      // The police only come if one of them saw it; otherwise the body waits to be found.
      if (this.copSees(a.x, a.y) || this.copSees(src.x, src.y)) this.crime(wasCop ? 2 : 1);
      else this.bodies.push({ x: a.x, y: a.y + 10, found: false, a });
    }
  }

  /** Is any police officer (on the beat or on the chase) looking at this spot? */
  private copSees(x: number, y: number, range = COP_SIGHT): boolean {
    const cops = [...this.patrol.filter((p) => p.a.alive).map((p) => p.a), ...this.s.enemies.filter((e) => e.alive && e.faction === 'cop')];
    return cops.some((c) => Phaser.Math.Distance.Between(c.x, c.y, x, y) < range && this.s.los(c.x, c.y + 8, x, y));
  }

  /** Pedestrians in reach of a punch. */
  meleeTargets(): Actor[] {
    return [...this.peds, ...this.patrol].filter((p) => p.a.alive).map((p) => p.a);
  }

  isPed(a: Actor): boolean {
    return this.peds.some((p) => p.a === a) || this.patrol.some((p) => p.a === a);
  }

  private updatePeds(time: number): void {
    const me = this.s.active;
    for (const p of this.peds) {
      const a = p.a;
      if (!a.alive) continue;
      const body = a.body as Phaser.Physics.Arcade.Body;
      let moving = false;
      if (p.fleeUntil > time) {
        const ang = Phaser.Math.Angle.Between(p.fx, p.fy, a.x, a.y);
        body.setVelocity(Math.cos(ang) * 95, Math.sin(ang) * 95);
        a.aim = ang;
        moving = true;
      } else {
        if (a.icon) a.setIcon(null);
        const d = Phaser.Math.Distance.Between(a.x, a.y, p.tx, p.ty);
        if (d < 4 || body.blocked.none === false) {
          // straight on to the next corner: people in a city keep walking
          this.nextStroll(p);
          const ang = Phaser.Math.Angle.Between(a.x, a.y, p.tx, p.ty);
          body.setVelocity(Math.cos(ang) * p.speed, Math.sin(ang) * p.speed);
          moving = p.tx !== a.x || p.ty !== a.y;
        } else {
          const ang = Phaser.Math.Angle.Between(a.x, a.y, p.tx, p.ty);
          body.setVelocity(Math.cos(ang) * p.speed, Math.sin(ang) * p.speed);
          a.aim = ang;
          moving = true;
        }
      }
      a.face = Math.abs(Math.sin(a.aim)) > 0.8 && moving ? (Math.sin(a.aim) < 0 ? 'back' : 'front') : null;
      a.syncVisuals(time, moving);
    }
    // keep a crowd around the player: recycle anyone (or any body) left far behind
    for (let i = this.peds.length - 1; i >= 0; i--) {
      const a = this.peds[i].a;
      if (Phaser.Math.Distance.Between(a.x, a.y, this.anchor.x, this.anchor.y) > 1100) {
        this.bodies = this.bodies.filter((b) => b.a !== a);
        a.destroy();
        this.peds.splice(i, 1);
      }
    }
    for (let n = 0; this.peds.length < PED_COUNT && n < PED_COUNT; n++) this.spawnPed(false);
  }

  /** WANTED bills pasted up along the street fronts. */
  private wantedPosters(buildings: Building[]): void {
    let k = 0;
    for (const b of buildings) {
      if ((b.x * 7 + b.y * 3) % 3 !== 0) continue;
      const x = (b.x + (b.door > b.w / 2 ? 1 : b.w - 2)) * TILE + 6 + (k % 2) * 10;
      const y = (b.y + b.h) * TILE - 22;
      const g = this.s.add.graphics().setDepth(-88);
      g.fillStyle(0xe8dcb8, 1).fillRect(x, y, 12, 15);
      g.fillStyle(0x2a2018, 1).fillRect(x + 1, y + 1, 10, 2); // WANTED
      g.fillStyle(0x6a5a48, 1).fillRect(x + 3, y + 4, 6, 7); // the mugshot
      g.fillStyle(0x2a2018, 1).fillRect(x + 4, y + 5, 4, 3).fillRect(x + 2, y + 12, 8, 1);
      k++;
    }
  }

  // ================= the beat cops =================
  private spawnPatrol(anywhere: boolean): void {
    const city = cityMap();
    const me = this.anchor;
    for (let tries = 0; tries < 40; tries++) {
      const t = city.sidewalks[Math.floor(Math.random() * city.sidewalks.length)];
      const d = me ? Math.hypot(center(t[0]) - me.x, center(t[1]) - me.y) : 9999;
      if (anywhere ? d < 200 || d > 900 : d < 320 || d > 800) continue;
      const a = new Actor(this.s, center(t[0]), center(t[1]) - 10, this.s.lookKey('city_cop', undefined, 'cop'), 'npc');
      a.hp = a.maxHp = 60;
      this.pedGroup.add(a);
      (a.body as Phaser.Physics.Arcade.Body).setDrag(400, 400);
      this.patrol.push({ a, tx: a.x, ty: a.y, waitUntil: 0, fleeUntil: 0, fx: 0, fy: 0, speed: 30, mode: 'beat', askedAt: -99999 });
      return;
    }
  }

  private updatePatrol(time: number): void {
    const me = this.s.active;
    const look = time > this.lookAt;
    if (look) this.lookAt = time + 250;
    for (const p of [...this.patrol]) {
      const a = p.a;
      if (!a.alive || !a.active) continue;
      const body = a.body as Phaser.Physics.Arcade.Body;
      if (look && p.mode === 'beat') {
        // a body in plain sight
        for (const b of this.bodies) {
          if (b.found || Phaser.Math.Distance.Between(a.x, a.y, b.x, b.y) > 170 || !this.s.los(a.x, a.y + 8, b.x, b.y)) continue;
          b.found = true;
          p.mode = 'body';
          p.tx = b.x; p.ty = b.y - 24;
          a.setIcon('!', 0xd8343a);
          this.onEdgeUntil = time + 90000;
          this.s.hud?.bark('COP', Phaser.Utils.Array.GetRandom(["We got a body here! Somebody call it in!", 'Jesus. Get the sergeant down here.', "Nobody touch nothin'!"]));
          // standing right there with blood on you (or a gun out): that's enough
          if ((me.blood > 0 || me.armed) && !this.driving && Phaser.Math.Distance.Between(a.x, a.y, me.x, me.y) < COP_SIGHT && this.s.los(a.x, a.y + 8, me.x, me.y + 8)) this.crime(1);
          break;
        }
        // during the manhunt, any cop who gets a good look at him knows him
        if (this.hunted && !this.wanted && !this.inside && Phaser.Math.Distance.Between(a.x, a.y, me.x, me.y) < (this.driving ? 110 : COP_SIGHT) &&
            this.s.los(a.x, a.y + 8, me.x, me.y + 8)) {
          a.setIcon('!', 0xd8343a);
          this.s.hud?.bark('COP', Phaser.Utils.Array.GetRandom(["That's Carter! The one from the papers!", 'Hey! HEY! That\'s him!', 'Carter! Hands where I can see \'em!']));
          this.crime(2);
        }
        // a gun out on the street, in plain view: that's a fight
        if (!this.wanted && !this.driving && !this.inside && me.armed && !this.selfDefense() && Phaser.Math.Distance.Between(a.x, a.y, me.x, me.y) < COP_SIGHT && this.s.los(a.x, a.y + 8, me.x, me.y + 8)) {
          a.setIcon('!', 0xd8343a);
          this.s.hud?.bark('COP', Phaser.Utils.Array.GetRandom(['Gun! He\'s got a gun!', 'Drop the iron! Drop it!', 'Police! Put it down - now!']));
          this.crime(1);
        }
        // blood on the player's clothes: walk over and ask about it
        if (p.mode === 'beat' && me.blood > 0 && !this.carrying && !this.selfDefense() && !this.driving && !this.wanted && !this.questioning && time - p.askedAt > 30000 &&
            Phaser.Math.Distance.Between(a.x, a.y, me.x, me.y) < 150 && this.s.los(a.x, a.y + 8, me.x, me.y + 8)) {
          p.mode = 'stop';
          a.setIcon('?', 0xffd860);
          this.s.hud?.bark('COP', 'Hey! You there. Hold it.');
        }
      }
      // joined the chase (and became a real cop) just now
      if (!a.active) continue;
      let moving = false;
      if (p.mode === 'stop') {
        if (this.driving || this.wanted || me.blood === 0) { p.mode = 'beat'; a.setIcon(null); }
        else {
          const d = Phaser.Math.Distance.Between(a.x, a.y, me.x, me.y);
          const ang = Phaser.Math.Angle.Between(a.x, a.y, me.x, me.y);
          a.aim = ang;
          if (d > 34) { body.setVelocity(Math.cos(ang) * 70, Math.sin(ang) * 70); moving = true; }
          else { body.setVelocity(0, 0); p.askedAt = time; p.mode = 'beat'; a.setIcon(null); void this.question(p); }
        }
      } else {
        const d = Phaser.Math.Distance.Between(a.x, a.y, p.tx, p.ty);
        if (d < 4 || body.blocked.none === false) {
          body.setVelocity(0, 0);
          if (!p.waitUntil) p.waitUntil = time + (p.mode === 'body' ? 8000 : 150 + Math.random() * 350);
          if (time > p.waitUntil) { p.waitUntil = 0; p.mode = 'beat'; a.setIcon(null); this.nextStroll(p); }
        } else {
          const ang = Phaser.Math.Angle.Between(a.x, a.y, p.tx, p.ty);
          const sp = p.mode === 'body' ? 70 : p.speed;
          body.setVelocity(Math.cos(ang) * sp, Math.sin(ang) * sp);
          a.aim = ang;
          moving = true;
        }
      }
      a.face = Math.abs(Math.sin(a.aim)) > 0.8 && moving ? (Math.sin(a.aim) < 0 ? 'back' : 'front') : null;
      a.syncVisuals(time, moving);
    }
    for (let i = this.patrol.length - 1; i >= 0; i--) {
      const a = this.patrol[i].a;
      if (Phaser.Math.Distance.Between(a.x, a.y, this.anchor.x, this.anchor.y) > 1100) { a.destroy(); this.patrol.splice(i, 1); }
    }
    for (let n = 0; this.patrol.length < this.patrolTarget && n < this.patrolTarget; n++) this.spawnPatrol(false);
  }

  /** "That blood on your coat yours?" Lie, pay, or run. A bad answer and he calls it in. */
  private async question(p: Patrol): Promise<void> {
    this.questioning = true;
    const me = this.s.active;
    const state = session.state;
    const edge = this.s.time.now < this.onEdgeUntil;
    const choices: DialogueChoice[] = [
      { text: 'Butcher shop on Fulton. Long shift.', next: null, effects: { flags: { __Q_LIE: true } } },
      { text: 'Fell down the stairs. You should see the stairs.', next: null, effects: { flags: { __Q_LIE: true } } },
      ...(state.money >= 20 ? [{ text: "(Fold a twenty into his hand) Buy yourself a nice dinner, officer.", next: null, effects: { money: -20, flags: { __Q_BRIBE: true } } }] : []),
      { text: '(Run for it)', next: null, effects: { flags: { __Q_RUN: true } } },
    ];
    const d: Dialogue = {
      start: 'q0',
      nodes: {
        q0: { speaker: 'COP', text: edge ? "Hold it. Somebody got carved up a few blocks over. That blood on your coat yours?" : "Easy, pal. That's a lot of blood on your shirt. Wanna tell me about it?", choices },
      },
    };
    await runDialogue(this.s, d);
    const f = state.flags;
    const lie = !!f.__Q_LIE;
    const bribe = !!f.__Q_BRIBE;
    delete f.__Q_LIE; delete f.__Q_BRIBE; delete f.__Q_RUN;
    // the bloodier you are (and the jumpier the city), the less a story holds up
    const chance = bribe ? (edge ? 0.45 : 0.9) : lie ? 0.75 - 0.18 * me.blood - (edge ? 0.25 : 0) : 0;
    if (Math.random() < chance) {
      this.s.hud?.bark('COP', bribe ? "I didn't see nothin'. Get outta here." : '...Alright. Go home and wash up.');
    } else {
      this.s.hud?.bark('COP', bribe ? "You tryin' to buy a cop? Hands up!" : lie ? "Nice try. Hands where I can see 'em!" : 'Stop! Police!');
      this.crime(1);
    }
    this.questioning = false;
  }

  // ================= traffic =================
  private makeCar(x: number, y: number, heading: number, lane: Lane | null): Car {
    const n = this.cars.length % CAR_TYPES.length;
    const key = `cityveh2_${n}`;
    makeVehicle(this.s, key, CAR_W, CAR_H, '#555', CAR_TYPES[n]);
    const img = this.s.physics.add.image(x, y, key);
    this.carGroup.add(img);
    const sport = CAR_TYPES[n].startsWith('roadster');
    const car: Car = { img, lane, speed: 0, cruise: sport ? 85 + Math.random() * 30 : 55 + Math.random() * 40, heading, sport };
    this.orient(car);
    this.cars.push(car);
    return car;
  }

  /** The sheet cars face up the screen; turn the image to the heading and fit the body to it. */
  private orient(car: Car): void {
    const img = car.img;
    img.setRotation(car.heading + Math.PI / 2);
    const body = img.body as Phaser.Physics.Arcade.Body;
    const horizontal = Math.abs(Math.cos(car.heading)) > 0.7;
    const [bw, bh] = car === this.driving ? [40, 40] : horizontal ? [CAR_H - 6, CAR_W - 6] : [CAR_W - 6, CAR_H - 6];
    body.setSize(bw, bh).setOffset((img.width - bw) / 2, (img.height - bh) / 2);
    img.setDepth(img.y + 16);
  }

  private addTraffic(lane: Lane, at: number): void {
    const len = (lane.axis === 'h' ? CITY_COLS : STREET_ROWS) * TILE;
    const along = at * len;
    const x = lane.axis === 'h' ? along : center(lane.fixed);
    const y = lane.axis === 'h' ? center(lane.fixed) : along;
    const heading = lane.axis === 'h' ? (lane.dir > 0 ? 0 : Math.PI) : lane.dir > 0 ? Math.PI / 2 : -Math.PI / 2;
    this.makeCar(x, y, heading, lane);
  }

  /** Phase of the lights at crossing (bx, by): which way is green, and whether it's turning. */
  lightAt(bx: number, by: number, time: number): { h: 'green' | 'amber' | 'red'; v: 'green' | 'amber' | 'red' } {
    const t = (time + (bx * 3 + by * 5) * 1700) % CYCLE_MS;
    if (t < GREEN_MS) return { h: 'green', v: 'red' };
    if (t < GREEN_MS + AMBER_MS) return { h: 'amber', v: 'red' };
    if (t < 2 * GREEN_MS + AMBER_MS) return { h: 'red', v: 'green' };
    return { h: 'red', v: 'amber' };
  }

  /** A car coming up to a crossing stops at the line unless its light is green. */
  private mustStop(car: Car, lane: Lane, time: number): boolean {
    const along = lane.axis === 'h' ? car.img.x : car.img.y;
    const front = along + lane.dir * (CAR_H / 2);
    const span = lane.axis === 'h' ? BLOCK_W : BLOCK_H;
    const count = lane.axis === 'h' ? BX : BY;
    for (let k = 0; k <= count; k++) {
      const edge = (k * span + (lane.dir > 0 ? 0 : ROAD)) * TILE - lane.dir * 18;
      const gap = (edge - front) * lane.dir;
      if (gap < 0 || gap > 26) continue;
      // the crossing this car is about to enter: k along its road, and its own road's index across
      const across = Math.round((lane.fixed - 1.5) / (lane.axis === 'h' ? BLOCK_H : BLOCK_W));
      const l = lane.axis === 'h' ? this.lightAt(k, across, time) : this.lightAt(across, k, time);
      return (lane.axis === 'h' ? l.h : l.v) !== 'green';
    }
    return false;
  }

  /** Traffic lights on the corners of every crossing in view: a pole and a three-lamp head each way. */
  private drawLights(time: number): void {
    const g = this.lightsG;
    g.clear();
    const v = this.s.cameras.main.worldView;
    const lamp = { green: 0x48e070, amber: 0xf0b030, red: 0xe83838 } as const;
    for (let by = 0; by <= BY; by++) {
      for (let bx = 0; bx <= BX; bx++) {
        const x0 = bx * BLOCK_W * TILE;
        const y0 = by * BLOCK_H * TILE;
        const x1 = x0 + ROAD * TILE;
        const y1 = y0 + ROAD * TILE;
        if (x1 < v.x - 40 || x0 > v.right + 40 || y1 < v.y - 60 || y0 > v.bottom + 40) continue;
        const l = this.lightAt(bx, by, time);
        // the corners: north-west and south-east face east-west traffic, the others north-south
        const corners: [number, number, 'h' | 'v'][] = [[x0 - 8, y0 - 6, 'h'], [x1 + 8, y1 + 22, 'h'], [x1 + 8, y0 - 6, 'v'], [x0 - 8, y1 + 22, 'v']];
        for (const [cx, cy, axis] of corners) {
          if (cx < 0 || cy < 0 || cx > CITY_COLS * TILE || cy > STREET_ROWS * TILE) continue;
          const state = axis === 'h' ? l.h : l.v;
          g.fillStyle(0x000000, 0.3).fillEllipse(cx + 3, cy + 1, 10, 4);
          g.fillStyle(0x15121a).fillRect(cx - 2, cy - 26, 4, 27);
          g.fillStyle(0x4a4e56).fillRect(cx - 1, cy - 26, 2, 26);
          g.fillStyle(0x15121a).fillRect(cx - 5, cy - 44, 10, 20);
          g.fillStyle(0x2e3a2e).fillRect(cx - 4, cy - 43, 8, 18);
          (['red', 'amber', 'green'] as const).forEach((c, i) => {
            const on = state === c;
            g.fillStyle(on ? lamp[c] : 0x1c1c1c).fillCircle(cx, cy - 39 + i * 6, 2.4);
            if (on) g.fillStyle(lamp[c], 0.25).fillCircle(cx, cy - 39 + i * 6, 6);
          });
        }
      }
    }
  }

  private updateTraffic(dt: number): void {
    const time = this.s.time.now;
    const blockers: { x: number; y: number }[] = [
      ...this.s.crew().map((c) => ({ x: c.x, y: c.y + 8 })),
      ...this.peds.filter((p) => p.a.alive).map((p) => ({ x: p.a.x, y: p.a.y + 8 })),
      ...this.s.enemies.filter((e) => e.alive).map((e) => ({ x: e.x, y: e.y + 8 })),
    ];
    for (const car of this.cars) {
      const lane = car.lane;
      if (!lane || car === this.driving) continue;
      const img = car.img;
      const dx = Math.cos(car.heading);
      const dy = Math.sin(car.heading);
      // brake for anything in the lane just ahead: people, or the car in front
      let clear = true;
      const ahead = (x: number, y: number): boolean => {
        const fwd = (x - img.x) * dx + (y - img.y) * dy;
        const side = Math.abs((x - img.x) * -dy + (y - img.y) * dx);
        return fwd > 0 && fwd < CAR_H / 2 + 34 && side < 24;
      };
      for (const b of blockers) if (ahead(b.x, b.y)) { clear = false; break; }
      if (clear) for (const o of this.cars) if (o !== car && ahead(o.img.x, o.img.y)) { clear = false; break; }
      if (clear && this.mustStop(car, lane, time)) clear = false;
      car.speed = clear ? Math.min(car.cruise, car.speed + 90 * dt) : Math.max(0, car.speed - 260 * dt);
      (img.body as Phaser.Physics.Arcade.Body).setVelocity(dx * car.speed, dy * car.speed);
      // through traffic: off one edge of town, back in at the other
      const w = CITY_COLS * TILE;
      const h = STREET_ROWS * TILE;
      if (img.x < -30) img.x = w + 20; else if (img.x > w + 30) img.x = -20;
      if (img.y < -30) img.y = h + 20; else if (img.y > h + 30) img.y = -20;
      img.setDepth(img.y + 16);
    }
    const v = this.s.cameras.main.worldView;
    for (const car of this.cars) {
      const { x, y } = car.img;
      car.img.setVisible(x > v.x - 40 && x < v.right + 40 && y > v.y - 40 && y < v.bottom + 40);
    }
  }

  // ================= driving =================
  /** "Steal the car" when the player stands next to one. */
  nearCar(): Car | null {
    const me = this.s.active;
    let best: Car | null = null;
    let bd = 44;
    for (const c of this.cars) {
      const d = Phaser.Math.Distance.Between(me.x, me.y + 8, c.img.x, c.img.y);
      if (d < bd) { bd = d; best = c; }
    }
    return best;
  }

  enterCar(car: Car): void {
    const me = this.s.active;
    if (car.lane && car.speed > 0) {
      // the driver bails out and runs
      this.spawnPedAt(car.img.x + Math.cos(car.heading + Math.PI / 2) * 30, car.img.y + Math.sin(car.heading + Math.PI / 2) * 30, me.x, me.y);
    }
    car.lane = null;
    car.speed = 0;
    this.driving = car;
    (car.img.body as Phaser.Physics.Arcade.Body).setImmovable(false);
    this.carGroup.remove(car.img);
    this.s.physics.add.collider(car.img, this.s.layer, () => { car.speed *= -0.3; });
    this.s.physics.add.collider(car.img, this.carGroup, () => { car.speed *= -0.3; audio.punch(); });
    this.s.physics.add.collider(car.img, this.s.solidGroup, () => { car.speed *= -0.3; });
    this.shootable(car.img, car.sport ? SPORT_HP : PLAYER_CAR_HP);
    this.s.ridersIn();
    if (car.sport) this.s.hud?.toast('A roadster: fast, and it handles like a dream. Fragile, though.');
    this.s.physics.add.overlap(car.img, this.pedGroup, (_c, ped) => {
      const a = ped as unknown as Actor;
      if (this.driving === car && Math.abs(car.speed) > 70 && a.alive) { this.hitPed(a, 999, me); audio.punch(); }
    });
    // the cops on foot chasing you (and anyone else with a gun) go under the wheels too
    this.s.physics.add.overlap(car.img, this.s.enemyGroup, (_c, other) => {
      const e = other as unknown as Actor;
      if (this.driving !== car || Math.abs(car.speed) < 70 || !e.alive || e.state === 'dead') return;
      this.s.damage(e, 999, car.img.x, car.img.y, me);
      audio.punch();
      this.s.cameras.main.shake(90, 0.005);
      car.speed *= 0.8;
    });
    this.orient(car);
    me.setVisible(false);
    me.gun.setVisible(false);
    me.gun2.setVisible(false);
    (me.body as Phaser.Physics.Arcade.Body).setVelocity(0, 0).enable = false;
    this.s.cameras.main.startFollow(car.img, true, 0.1, 0.1);
    audio.pickup();
  }

  private spawnPedAt(x: number, y: number, fromX: number, fromY: number): void {
    const id = this.pedKeys[Math.floor(Math.random() * this.pedKeys.length)];
    const a = new Actor(this.s, x, y, this.s.lookKey(`city_${id}`, undefined, id), 'npc');
    a.hp = a.maxHp = 30;
    this.pedGroup.add(a);
    const p: Ped = { a, tx: x, ty: y, waitUntil: 0, fleeUntil: 0, fx: fromX, fy: fromY, speed: 30 };
    this.peds.push(p);
    p.fleeUntil = this.s.time.now + 5000;
    a.setIcon('!', 0xffd860);
  }

  exitCar(): void {
    const car = this.driving;
    if (!car) return;
    const me = this.s.active;
    this.driving = null;
    car.speed = 0;
    (car.img.body as Phaser.Physics.Arcade.Body).setVelocity(0, 0).setImmovable(true);
    this.carGroup.add(car.img);
    this.orient(car);
    // step out on the driver's side, or the other side if that's a wall
    for (const side of [1, -1]) {
      const x = car.img.x + Math.cos(car.heading - side * Math.PI / 2) * 30;
      const y = car.img.y + Math.sin(car.heading - side * Math.PI / 2) * 30 - 10;
      if (this.s.walkable(x, y + 10) || side === -1) { me.setPosition(x, y); break; }
    }
    me.setVisible(true);
    (me.body as Phaser.Physics.Arcade.Body).enable = true;
    this.s.cameras.main.startFollow(me, true, 0.12, 0.12);
    if (this.driveDef) this.s.ridersOut(me.x, me.y);
  }

  /** Player driving: W/S throttle and brake, A/D steer, E to get out. */
  private drive(dt: number): void {
    const car = this.driving!;
    const k = this.s.input.keyboard!;
    const down = (c: string): boolean => k.checkDown(k.addKey(c), 0);
    // on a touch screen the left stick drives: push up for gas, down to brake, sideways to steer
    const [tx, ty] = touchEnabled() ? touch.move : [0, 0];
    const up = down('W') || down('UP') || ty < -0.35;
    const back = down('S') || down('DOWN') || ty > 0.35;
    const steer = Math.abs(tx) > 0.3 ? Math.sign(tx) : (down('D') || down('RIGHT') ? 1 : 0) - (down('A') || down('LEFT') ? 1 : 0);
    const top = car.sport ? SPORT_SPEED : MAX_SPEED;
    if (up) car.speed = Math.min(top, car.speed + (car.speed < 0 ? 400 : car.sport ? SPORT_ACCEL : 170) * dt);
    else if (back) car.speed = Math.max(-90, car.speed - (car.speed > 0 ? 380 : 120) * dt);
    else car.speed *= Math.pow(0.35, dt);
    if (Math.abs(car.speed) < 2 && !up && !back) car.speed = 0;
    const grip = Phaser.Math.Clamp(car.speed / 120, -1, 1);
    car.heading += steer * (car.sport ? 3.1 : 2.6) * grip * dt;
    (car.img.body as Phaser.Physics.Arcade.Body).setVelocity(Math.cos(car.heading) * car.speed, Math.sin(car.heading) * car.speed);
    (car.img.body as Phaser.Physics.Arcade.Body).setCollideWorldBounds(true);
    this.orient(car);
    const me = this.s.active;
    me.setPosition(car.img.x, car.img.y - 10);
    // E gets out (in a chase too: slow down first, then make a run for it on foot)
    if (Phaser.Input.Keyboard.JustDown(this.eKey) && Math.abs(car.speed) < 60) this.exitCar();
  }

  // ================= street thugs =================
  // Port Ashby's small-timers jump you anywhere in town. Put one down and haul the body to the
  // 3rd Precinct: the desk sergeant pays a bounty, and enough of them earns a citation. They were
  // bad men, so none of this touches the crew's meters.

  private thugs: Actor[] = [];
  private thugAt = 0;
  private corpses: { a: Actor; type: string }[] = [];
  carrying: { a: Actor; type: string } | null = null;

  private updateThugs(time: number, canControl: boolean): void {
    if (this.driveDef) return;
    const me = this.s.active;
    if (!me.alive && this.carrying) this.dropBody(true);
    this.thugs = this.thugs.filter((t) => {
      if (!t.alive) return false;
      if (Phaser.Math.Distance.Between(t.x, t.y, me.x, me.y) > 720) { this.s.removeEnemy(t); return false; }
      return true;
    });
    if (!this.thugAt) this.thugAt = time + Phaser.Math.Between(25000, 45000);
    if (time > this.thugAt && canControl && !this.inside && !this.driving && !this.wanted && !this.thugs.length && me.alive) {
      this.thugAt = time + Phaser.Math.Between(45000, 90000) * (this.extras?.isNight ? 0.5 : 1);
      this.spawnThugs();
    }
    // the body over your shoulder (in the trunk while you drive)
    const c = this.carrying;
    if (c) {
      if (!c.a.active) { this.carrying = null; return; }
      c.a.setVisible(!this.driving && !this.inside);
      c.a.setPosition(me.x + (me.flipX ? 3 : -3), me.y - 9).setRotation(me.flipX ? -Math.PI / 2 : Math.PI / 2).setDepth(me.depth + 2);
      if (!me.holstered) this.dropBody(false);
    }
  }

  private spawnThugs(): void {
    const me = this.s.active;
    const g = cityMap().map;
    for (let tries = 0; tries < 40; tries++) {
      const ang = Math.random() * Math.PI * 2;
      const tx = Math.floor((me.x + Math.cos(ang) * 270) / TILE);
      const ty = Math.floor((me.y + Math.sin(ang) * 200) / TILE);
      if (g[ty]?.[tx] !== '.' && g[ty]?.[tx] !== '=') continue;
      const n = Phaser.Math.Between(1, 3);
      for (let i = 0; i < n; i++) {
        const type = Math.random() < 0.2 ? 'goon' : Math.random() < 0.5 ? 'thugBlackjack' : 'thug';
        const e = this.s.spawnCityEnemy(type, tx, ty, 'thugs');
        if (!e) continue;
        e.setPosition(e.x + (i === 1 ? 16 : i === 2 ? -16 : 0), e.y + (i ? 6 : 0));
        e.setData('street', type);
        this.thugs.push(e);
      }
      this.s.hud?.bark('THUG', Phaser.Utils.Array.GetRandom(["Hey! Empty your pockets, pal!", 'Wrong street, friend.', 'That\'s one of the Brick Row boys. Get him!', 'Nice coat. Hand it over.']));
      return;
    }
  }

  /** Is the player fighting off a street thug right now? Then the cops call it self-defence. */
  private selfDefense(): boolean {
    const me = this.s.active;
    return this.thugs.some((t) => t.alive && Phaser.Math.Distance.Between(t.x, t.y, me.x, me.y) < 380);
  }

  private thugKilled(e: Actor): void {
    const type = e.getData('street') as string;
    this.corpses.push({ a: e, type });
    if (this.corpses.length > 6) {
      const old = this.corpses.shift()!;
      if (old !== this.carrying) this.s.removeEnemy(old.a);
    }
    if (!this.s.active.getData('bountyTold')) {
      this.s.active.setData('bountyTold', true);
      this.s.hud?.toast('Bounty: carry the body to the 3rd Precinct');
    }
  }

  private dropBody(destroy: boolean): void {
    const c = this.carrying;
    if (!c) return;
    this.carrying = null;
    if (destroy) { this.corpses = this.corpses.filter((o) => o !== c); this.s.removeEnemy(c.a); return; }
    const me = this.s.active;
    c.a.setVisible(true).setPosition(me.x + (me.flipX ? -14 : 14), me.y + 2).setDepth(me.feetY - 20);
  }

  private stationDoor(): { x: number; y: number } | null {
    const b = cityMap().buildings.find((o) => o.kind === POLICE_KIND);
    return b ? { x: (b.x + b.door + 0.5) * TILE, y: (b.y + b.h) * TILE + 8 } : null;
  }

  /** E near a thug's body picks it up; E at the precinct door with one on your shoulder turns it in. */
  bountyPrompt(fx: number, fy: number): { key: object; label: string; x: number; y: number; run: () => void } | null {
    if (this.driving || this.inside || this.driveDef) return null;
    const c = this.carrying;
    if (c) {
      const d = this.stationDoor();
      if (!d || Phaser.Math.Distance.Between(fx, fy, d.x, d.y) > 44) return null;
      if (this.wanted) return { key: c, label: 'Lose the cops before you walk in', x: d.x, y: d.y - 20, run: () => this.s.hud?.toast('Not with the cops after you.') };
      return { key: c, label: `Turn in the body (+$${BOUNTY[c.type] ?? 20})`, x: d.x, y: d.y - 20, run: () => this.turnIn(c) };
    }
    for (const o of this.corpses) {
      if (!o.a.active || Phaser.Math.Distance.Between(fx, fy, o.a.x, o.a.y + 10) > 28) continue;
      return { key: o, label: 'Pick up the body (bounty)', x: o.a.x, y: o.a.y - 6, run: () => {
        this.carrying = o;
        this.s.active.holstered = true;
        audio.punch();
        this.s.hud?.toast('Take him to the 3rd Precinct. X drops him.');
      } };
    }
    return null;
  }

  private turnIn(c: { a: Actor; type: string }): void {
    const st = session.state;
    const pay = BOUNTY[c.type] ?? 20;
    this.carrying = null;
    this.corpses = this.corpses.filter((o) => o !== c);
    this.s.removeEnemy(c.a);
    st.money += pay;
    const n = (st.items.bounties ?? 0) + 1;
    st.items.bounties = n;
    audio.pickup();
    this.s.hud?.bark('SERGEANT', Phaser.Utils.Array.GetRandom(['One less hood on my streets. Here.', "I don't ask how. Sign here.", 'He had paper on him in three precincts. Good riddance.']));
    const award = AWARDS.find((a) => a.at === n);
    if (award) {
      st.money += award.cash;
      audio.bell();
      this.s.hud?.flashAbility(award.name);
      this.s.hud?.toast(`${award.name}: +$${pay + award.cash}`);
    } else this.s.hud?.toast(`Bounty paid: +$${pay}  (${n} turned in)`);
  }

  // ================= the police =================
  /** For the extras: would a cop see something happen here? */
  copWatching(x: number, y: number): boolean { return this.copSees(x, y + 8, COP_SIGHT + 60); }

  /** Where the next job's star is. */
  jobMarker(): { x: number; y: number } { return { x: this.marker.x, y: this.marker.y }; }

  crime(stars: number): void {
    // a story drive has its own chase; the beat cops' wanted level stays out of it
    if (this.driveDef) return;
    this.extras?.notoriety(stars);
    const before = this.wanted;
    this.wanted = Math.min(3, this.wanted + stars);
    this.quietSince = this.s.time.now;
    this.beatCopsJoinChase();
    if (this.wanted > before) this.s.hud?.bark('COP', Phaser.Utils.Array.GetRandom(['All cars, shots fired downtown!', "That's him! Stop right there!", 'Call it in, call it in!']));
  }

  onEnemyKilled(e: Actor, by: Actor | null): void {
    if (by?.faction === 'crew' && e.faction === 'cop') this.crime(1);
    if (e.getData('street')) this.thugKilled(e);
  }

  /** Once the police want you, the beat cops nearby join the chase as the real thing. */
  private beatCopsJoinChase(): void {
    const me = this.s.active;
    for (let i = this.patrol.length - 1; i >= 0; i--) {
      const a = this.patrol[i].a;
      if (!a.alive || Phaser.Math.Distance.Between(a.x, a.y, me.x, me.y) > 420) continue;
      this.s.spawnCityEnemy('cop', Math.floor(a.x / TILE), Math.floor((a.y + 10) / TILE));
      a.destroy();
      this.patrol.splice(i, 1);
    }
  }

  private updatePolice(time: number): void {
    const me = this.s.active;
    const cops = this.s.enemies.filter((e) => e.alive && e.faction === 'cop');
    if (this.wanted > 0 && !this.driving && !this.s.inCutscene) {
      // a cop with his hands on you and no gun in yours: two seconds and the cuffs go on
      const grabbed = (!me.armed || this.wanted === 1) && cops.some((c) => Phaser.Math.Distance.Between(c.x, c.y, me.x, me.y) < 26);
      if (this.wanted === 1 && me.armed && time > this.dropGunAt && cops.some((c) => Phaser.Math.Distance.Between(c.x, c.y, me.x, me.y) < 140)) {
        this.dropGunAt = time + 6000;
        this.s.hud?.bark('COP', Phaser.Utils.Array.GetRandom(["Drop the gun! You're under arrest!", "Put it down, nice and slow. You're coming with me.", 'Hands where I can see them!']));
      }
      if (!grabbed) this.cuffing = 0;
      else if (!this.cuffing) { this.cuffing = time; this.s.hud?.bark('COP', 'Got you! Hands behind your back!'); }
      else if (time - this.cuffing > 2000) { this.cuffing = 0; this.jail(); return; }
    }
    if (this.wanted > 0) {
      // more stars, more cops; they come from the street, out of sight
      if (cops.length < this.wanted * 2 && Math.random() < 0.02) this.spawnCop();
      const seen = cops.some((c) => Phaser.Math.Distance.Between(c.x, c.y, me.x, me.y) < 260 && this.s.los(c.x, c.y, me.x, me.y));
      if (seen) this.quietSince = time;
      if (time - this.quietSince > 12000) {
        this.wanted--;
        this.quietSince = time;
        if (!this.wanted) this.s.hud?.bark('RADIO', 'All units, suspect lost. Resume patrol.');
      }
    } else {
      // no longer wanted: the cops drift off once they're out of sight
      for (const c of cops) {
        if (Phaser.Math.Distance.Between(c.x, c.y, me.x, me.y) > 360) this.s.removeEnemy(c);
      }
    }
  }

  /** Hitting a cop: whatever it was before, now they shoot back. */
  copHurt(): void {
    if (this.driveDef || this.wanted >= 2) return;
    this.crime(2 - this.wanted);
  }

  private dropGunAt = 0;

  private spawnCop(): void {
    const me = this.s.active;
    const g = cityMap().map;
    for (let tries = 0; tries < 30; tries++) {
      const ang = Math.random() * Math.PI * 2;
      const tx = Math.floor((me.x + Math.cos(ang) * 320) / TILE);
      const ty = Math.floor((me.y + Math.sin(ang) * 230) / TILE);
      if (g[ty]?.[tx] === '=' || g[ty]?.[tx] === '.') {
        this.s.spawnCityEnemy('cop', tx, ty);
        return;
      }
    }
  }

  /** The player went down: wake up at the start of town, cops called off. */
  wasted(msg: string): void {
    this.dropBody(true);
    if (this.driveDef) { this.s.failDrive(this.driveDef.chase?.busted ?? 'WASTED'); return; }
    const me = this.s.active;
    if (this.driving) this.exitCar();
    const banner = txt(this.s, 0, 0, msg.includes('DEAD') ? 'WASTED' : msg, 0xd8343a, 3).setScrollFactor(0).setDepth(DARK_DEPTH + 30);
    banner.setPosition(WIDTH / 2 - banner.width / 2, HEIGHT / 2 - 20);
    this.s.inCutscene = true;
    this.s.cameras.main.fadeOut(1600);
    this.s.time.delayedCall(1800, () => {
      banner.destroy();
      this.wanted = 0;
      for (const c of this.s.enemies.filter((e) => e.faction === 'cop')) this.s.removeEnemy(c);
      if (this.inside) { this.inside = null; this.streetBounds(); this.marker.label.setVisible(true); }
      const [sx, sy] = cityMap().spawn;
      me.setPosition(center(sx), center(sy) - 10);
      me.hp = me.maxHp;
      me.state = 'idle';
      me.setRotation(0).clearTint().setVisible(true);
      me.setIcon(null);
      (me.body as Phaser.Physics.Arcade.Body).enable = true;
      this.s.cameras.main.startFollow(me, true, 0.12, 0.12);
      this.s.cameras.main.fadeIn(600);
      this.s.inCutscene = false;
    });
  }

  /**
   * Busted: a night in the cells at the 3rd Precinct. Half your cash goes on the fine, they keep your
   * guns till morning (you get them back), and the sergeant lets you out the front.
   */
  jail(): void {
    const s = this.s;
    const me = s.active;
    const city = cityMap();
    const room = city.rooms[POLICE_KIND];
    const station = city.buildings.find((b) => b.kind === POLICE_KIND);
    if (!room || !station) { this.wanted = 0; this.wasted('WASTED'); return; }
    if (this.driving) this.exitCar();
    s.inCutscene = true;
    const banner = txt(s, 0, 0, 'BUSTED', 0x6ab0ff, 3).setScrollFactor(0).setDepth(DARK_DEPTH + 30);
    banner.setPosition(WIDTH / 2 - banner.width / 2, HEIGHT / 2 - 20);
    audio.siren();
    s.cameras.main.fadeOut(1400);
    s.time.delayedCall(1600, () => {
      banner.destroy();
      this.wanted = 0;
      this.heist = null;
      for (const c of s.enemies.filter((e) => e.faction === 'cop')) s.removeEnemy(c);
      // in the cell
      const cx = center(room.x + CELL.x + 2);
      const cy = center(room.y + CELL.y + 1);
      this.inside = { room, back: [center(station.x + station.door), (station.y + station.h) * TILE + 18] };
      s.cameras.main.setBounds(room.x * TILE, room.y * TILE, room.w * TILE, room.h * TILE);
      this.marker.label.setVisible(false);
      me.setPosition(cx, cy - 10);
      (me.body as Phaser.Physics.Arcade.Body).enable = true;
      (me.body as Phaser.Physics.Arcade.Body).reset(cx, cy - 10);
      me.hp = me.maxHp;
      me.state = 'idle';
      me.setRotation(0).clearTint().setVisible(true).setIcon(null);
      me.holstered = true;
      me.face = 'front';
      me.setBlood(0);
      s.cameras.main.startFollow(me, true, 0.12, 0.12);
      s.cameras.main.fadeIn(800);
      this.dropBody(true);
      const fine = Math.ceil(session.state.money / 2);
      session.state.money -= fine;
      s.time.delayedCall(1400, () => s.hud?.bark('DESK SERGEANT', Phaser.Utils.Array.GetRandom(['Rise and shine, sweetheart.', 'Had a nice nap? The city\'s still there.', 'Your lawyer called. Just kidding. Nobody called.'])));
      s.time.delayedCall(4200, () => s.hud?.bark('DESK SERGEANT', fine > 0 ? `Fine's paid: $${fine} out of your pocket. Don't let me see you again.` : "You're broke, so it's a warning. Don't let me see you again."));
      // let out into the front office
      s.time.delayedCall(7200, () => {
        s.cameras.main.fadeOut(300);
        s.cameras.main.once('camerafadeoutcomplete', () => {
          const ox = center(room.spawn[0]);
          const oy = center(room.spawn[1]) - 26;
          (me.body as Phaser.Physics.Arcade.Body).reset(ox, oy - 10);
          s.cameras.main.fadeIn(400);
          s.inCutscene = false;
          s.hud?.toast('Out on the street again. Leave by the front door.');
        });
      });
    });
  }

  // ================= frame =================
  update(time: number, dt: number, canControl: boolean): void {
    const me0 = (): Actor => this.s.active;
    if (this.driving && canControl) this.drive(dt);
    this.updatePeds(time);
    this.updatePatrol(time);
    this.updateNewsboy(time);
    this.updateThugs(time, canControl);
    this.extras?.update(time);
    // only draw the traffic that's near the screen; the rest still drives, unseen
    const v = this.s.cameras.main.worldView;
    for (const c of this.cars) {
      const on = c.img.x > v.x - 80 && c.img.x < v.right + 80 && c.img.y > v.y - 80 && c.img.y < v.bottom + 80;
      if (c.img.visible !== on) c.img.setVisible(on);
    }
    this.updateJob(time);
    this.updateTraffic(dt);
    this.drawLights(time);
    // blood on your clothes dries and fades, a level a minute
    if (!this.bloodFadeAt) this.bloodFadeAt = time + 60000;
    if (time > this.bloodFadeAt) { this.bloodFadeAt = time + 60000; if (me0().blood > 0) me0().setBlood(me0().blood - 1); }
    if (!this.driveDef) this.updatePolice(time);
    // walking around with a gun out keeps scaring whoever comes close
    const me1 = this.s.active;
    if (!this.driving && me1.alive && !me1.holstered && me1.weapons.length && time > this.scareAt) {
      this.scareAt = time + 400;
      this.panic(me1.x, me1.y, 110);
    }
    if (this.driveDef) this.updateDrive(time, dt);
    this.updateBurning(time);
    this.drawMarker(time);
    this.drawHud(time);
    // the job: walk (or drive) up to the marker
    const me = this.s.active;
    const px = this.driving ? this.driving.img.x : me.x;
    const py = this.driving ? this.driving.img.y : me.y + 10;
    if (!this.arriving && canControl && Phaser.Math.Distance.Between(px, py, this.marker.x, this.marker.y) < (this.driving ? 44 : 22)) {
      if (this.wanted > 0) { this.s.hud?.bark('DEZ', 'Not with the cops on us. Lose them first.'); this.quietSince = Math.min(this.quietSince, time); }
      else void this.arrive();
    }
  }

  /** Got there: pull up, get out, and the arrival scene walks you in. */
  private async arrive(): Promise<void> {
    this.arriving = true;
    this.chasers.forEach((c) => (c.img.body as Phaser.Physics.Arcade.Body).setVelocity(0, 0));
    if (this.driving) {
      const car = this.driving;
      const body = car.img.body as Phaser.Physics.Arcade.Body;
      await new Promise<void>((r) => this.s.tweens.add({ targets: car, speed: 0, duration: 500, ease: 'Quad.easeOut',
        onUpdate: () => body.setVelocity(Math.cos(car.heading) * car.speed, Math.sin(car.heading) * car.speed), onComplete: () => r() }));
      this.exitCar();
    }
    this.marker.g.setVisible(false);
    this.marker.label.setVisible(false);
    await this.s.arrivalScene(this.dest, this.driveDef ? '' : this.marker.label.text);
    if (this.driveDef) session.completeStep(this.s, true);
    else session.enterMission(this.s, this.nextId);
  }

  /**
   * Out of town: trees and fence posts in the fields, the dashed line down the highway, a CITY LIMITS
   * sign where Port Ashby starts, and the penitentiary's name over its gate, with searchlights on the towers.
   */
  private drawCountry(): void {
    const s = this.s;
    const rand = ((seed) => () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; })(41);
    const g = s.add.graphics().setDepth(-95);
    const x0 = CITY_COLS * TILE;
    const hy = HWY_Y * TILE;
    const R = ROAD * TILE;
    // the centre line and the shoulders
    for (let x = x0 + 18; x < (PRISON.x - 1) * TILE; x += 28) g.fillStyle(0xd8b040, 0.85).fillRect(x, hy + R / 2 - 1, 14, 2);
    g.fillStyle(0xd8d0b8, 0.5).fillRect(x0, hy + 2, (PRISON.x - CITY_COLS) * TILE, 1).fillRect(x0, hy + R - 3, (PRISON.x - CITY_COLS) * TILE, 1);
    // fence posts along the fields
    for (let x = x0 + 40; x < (PRISON.x - 2) * TILE; x += 22) {
      for (const y of [hy - 46, hy + R + 44]) { g.fillStyle(0x5a4028).fillRect(x, y, 3, 9); g.fillStyle(0x7a6040).fillRect(x - 11, y + 2, 22, 1); }
    }
    // trees: a dark round crown over a short trunk, a shadow under it; none on the road or in the prison
    const trees = s.add.graphics();
    for (let i = 0; i < 150; i++) {
      const tx = x0 + 60 + rand() * ((MAP_COLS - CITY_COLS) * TILE - 80);
      const ty = 30 + rand() * (STREET_ROWS * TILE - 60);
      if (Math.abs(ty - (hy + R / 2)) < R / 2 + 70) continue;
      if (tx > (PRISON.x - 2) * TILE && ty > (PRISON.y - 3) * TILE && ty < (PRISON.y + PRISON.h + 3) * TILE) continue;
      const r = 9 + rand() * 7;
      const c = [0x2e4a24, 0x3a5a2a, 0x2a4020][Math.floor(rand() * 3)];
      g.fillStyle(0x000000, 0.28).fillEllipse(tx + 4, ty + r + 4, r * 2.2, r * 0.9);
      trees.fillStyle(0x4a3220).fillRect(tx - 2, ty, 4, r + 2);
      trees.fillStyle(c).fillCircle(tx, ty - 2, r).fillStyle(0x4e7034, 0.7).fillCircle(tx - r * 0.3, ty - r * 0.45, r * 0.45);
    }
    trees.setDepth(STREET_ROWS * TILE);
    // CITY LIMITS, at the edge of town on the westbound side
    const sx = x0 + 70;
    const sy = hy - 40;
    g.fillStyle(0x3a2a1c).fillRect(sx - 1, sy + 6, 3, 30);
    const t1 = txt(s, sx, sy, 'PORT ASHBY', 0x1a1a1a).setOrigin(0.5).setDepth(-88);
    txt(s, sx, sy + 9, 'CITY LIMITS', 0x1a1a1a).setOrigin(0.5).setDepth(-88);
    s.add.rectangle(sx, sy + 4, t1.width + 12, 24, 0xe8e2cc).setStrokeStyle(1, 0x3a3a3a).setDepth(-89);
    // the penitentiary's name over the gate
    const gx = (PRISON.x + 3) * TILE;
    const gy = hy - 28;
    const t2 = txt(s, gx, gy, 'STATE PENITENTIARY', 0xd8d8d0).setOrigin(0.5).setDepth(-88);
    s.add.rectangle(gx, gy, t2.width + 10, t2.height + 6, 0x2a2a30, 0.95).setStrokeStyle(1, 0x8a8a90).setDepth(-89);
    // searchlights sweeping from the towers
    for (const [tx, ty] of [[PRISON.x + 1, PRISON.y + 1], [PRISON.x + 1, PRISON.y + PRISON.h - 1]]) {
      const beam = s.add.triangle(tx * TILE, ty * TILE, 0, 0, 220, -26, 220, 26, 0xfff0c0, 0.14).setOrigin(0, 0.5)
        .setBlendMode(Phaser.BlendModes.ADD).setDepth(DARK_DEPTH + 1);
      s.tweens.add({ targets: beam, angle: { from: 130, to: 230 }, duration: 5200, yoyo: true, repeat: -1, ease: 'Sine.easeInOut' });
    }
  }

  // ================= story drives =================
  /** Start the drive: in the car, on the street by the spawn, pointed east. */
  startDrive(): void {
    const [sx, sy] = cityMap().spawn;
    const laneY = (Math.floor(sy / BLOCK_H) * BLOCK_H + 2.5) * TILE;
    let [cx, cy, heading] = [center(sx), laneY, 0];
    // out of the prison gate, in the westbound lane, pointed at town
    if (this.driveDef?.fromPrison) [cx, cy, heading] = [(PRISON.x + 4) * TILE, (HWY_Y + 0.5) * TILE, Math.PI];
    const car = this.makeCar(cx, cy, heading, null);
    this.enterCar(car);
    this.driveStart = Math.max(1, Phaser.Math.Distance.Between(car.img.x, car.img.y, this.marker.x, this.marker.y));
    this.chaseAt = this.s.time.now + 7000;
    this.s.hud?.bark('DEZ', this.driveDef?.fromPrison ? 'Free air. Get us away from this place. W to drive, A and D to steer - follow the star.' : 'W to drive, steer with A and D. Follow the star.');
  }

  private updateDrive(time: number, dt: number): void {
    const d = this.driveDef!;
    const car = this.driving;
    if (this.arriving) return;
    const me = this.s.active;
    const at = car ? car.img : me;
    // the lines come as the road goes by
    const progress = 1 - Phaser.Math.Distance.Between(at.x, at.y, this.marker.x, this.marker.y) / this.driveStart;
    d.lines.forEach((l, i) => {
      if (!this.linesSaid.has(i) && l.at / d.length <= Math.max(0, progress) + 0.02) { this.linesSaid.add(i); this.s.hud?.bark(l.speaker, l.text); }
    });
    const ch = d.chase;
    if (!ch) return;
    if (!car) { this.chaseOnFoot(dt, ch.label); return; }
    if (time > this.chaseAt && this.chasers.length < ch.max) { this.chaseAt = time + ch.every; this.spawnChaser(car); }
    if (ch.siren && time > this.sirenAt && this.chasers.length) { this.sirenAt = time + 1800; audio.siren(); }
    let close = false;
    for (const c of this.chasers) {
      const body = c.img.body as Phaser.Physics.Arcade.Body;
      const want = Phaser.Math.Angle.Between(c.img.x, c.img.y, car.img.x, car.img.y);
      c.heading = Phaser.Math.Angle.RotateTo(c.heading, want, 2.4 * dt);
      c.speed = Math.min(MAX_SPEED * 0.86, c.speed + 120 * dt);
      body.setVelocity(Math.cos(c.heading) * c.speed, Math.sin(c.heading) * c.speed);
      c.img.setRotation(c.heading + Math.PI / 2).setDepth(c.img.y + 16);
      // stuck on a corner: drop back onto a road behind you
      c.slowFor = body.speed < 25 ? c.slowFor + dt : 0;
      if (c.slowFor > 1.2) { c.slowFor = 0; this.placeBehind(c.img, car); c.speed = 60; }
      if (Phaser.Math.Distance.Between(c.img.x, c.img.y, car.img.x, car.img.y) < 46 && Math.abs(car.speed) < 90) close = true;
    }
    this.caught = close ? this.caught + dt : Math.max(0, this.caught - dt);
    if (this.caught > ch.catch * 2.5) { this.caught = 0; this.s.failDrive(ch.busted); }
  }

  private spawnChaser(car: Car): void {
    const ch = this.driveDef!.chase!;
    const key = `chase_${ch.label}`;
    makeVehicle(this.s, key, CAR_W, CAR_H, ch.color, /police/i.test(ch.label) ? 'police cruiser' : 'sedan ford');
    const img = this.s.physics.add.image(car.img.x, car.img.y, key);
    this.placeBehind(img, car);
    const body = img.body as Phaser.Physics.Arcade.Body;
    body.setSize(40, 40).setOffset((img.width - 40) / 2, (img.height - 40) / 2);
    this.s.physics.add.collider(img, this.s.layer);
    this.s.physics.add.collider(img, this.carGroup);
    this.s.physics.add.collider(img, car.img, () => { car.speed *= 0.85; audio.punch(); this.s.cameras.main.shake(120, 0.006); });
    this.chasers.push({ img, heading: Phaser.Math.Angle.Between(img.x, img.y, car.img.x, car.img.y), speed: 80, slowFor: 0 });
    this.shootable(img, CHASER_HP);
    this.s.hud?.toast(ch.label);
  }

  /**
   * You got out: the chase cars run up on you and stop, and the men inside pile out after you on foot
   * (police or Ferros). The cars stay where they stopped.
   */
  private chaseOnFoot(dt: number, label: string): void {
    const me = this.s.active;
    for (let i = this.chasers.length - 1; i >= 0; i--) {
      const c = this.chasers[i];
      const body = c.img.body as Phaser.Physics.Arcade.Body;
      const d = Phaser.Math.Distance.Between(c.img.x, c.img.y, me.x, me.y);
      if (d > 80) {
        const want = Phaser.Math.Angle.Between(c.img.x, c.img.y, me.x, me.y);
        c.heading = Phaser.Math.Angle.RotateTo(c.heading, want, 2.4 * dt);
        c.speed = Math.min(MAX_SPEED * 0.7, c.speed + 120 * dt);
        body.setVelocity(Math.cos(c.heading) * c.speed, Math.sin(c.heading) * c.speed);
        c.img.setRotation(c.heading + Math.PI / 2).setDepth(c.img.y + 16);
        c.slowFor = body.speed < 25 ? c.slowFor + dt : 0;
        if (c.slowFor < 1.5) continue;
      }
      // pull up, doors open, out they come
      body.setVelocity(0, 0).setImmovable(true);
      this.chasers.splice(i, 1);
      const type = /police/i.test(label) ? 'cop' : 'ferro';
      for (const side of [1, -1]) {
        const x = c.img.x + Math.cos(c.heading + side * Math.PI / 2) * 26;
        const y = c.img.y + Math.sin(c.heading + side * Math.PI / 2) * 26;
        this.s.spawnCityEnemy(type, Math.floor(x / TILE), Math.floor(y / TILE));
      }
      audio.unlock();
      this.s.hud?.bark(type === 'cop' ? 'COP' : 'THUG', type === 'cop' ? 'Out of the car! Out! Hands up!' : "There they are! Out, out, get 'em!");
    }
  }

  // ================= shooting cars =================
  /** Give a car hit points and let bullets find it (traffic gets this through the car group). */
  private shootable(img: Phaser.Physics.Arcade.Image, hp: number): void {
    if (img.getData('hp') === undefined) img.setData('hp', hp);
    if (img.getData('shot')) return;
    img.setData('shot', true);
    this.s.physics.add.overlap(this.s.bullets, img, (_i, b) => this.shootCar(b as Phaser.Physics.Arcade.Image, img));
  }

  /** A bullet into a car: sparks, the car's hit points down, smoke, then fire, then it goes up. */
  private shootCar(b: Phaser.Physics.Arcade.Image, img: Phaser.Physics.Arcade.Image): void {
    const info = this.s.bulletInfo.get(b);
    if (!info || !b.active || !img.active) return;
    // your own rounds don't hit the car you're sitting in, and shots from right beside a car go past it
    if (this.driving?.img === img && info.crew) return;
    if (Phaser.Math.Distance.Between(info.sx, info.sy, img.x, img.y) < 24) return;
    this.s.killBullet(b);
    if (img.getData('wreck')) return;
    const spark = this.s.add.circle(b.x, b.y, 2, 0xfff0a0).setDepth(img.y + 30);
    this.s.tweens.add({ targets: spark, alpha: 0, scale: 2, duration: 120, onComplete: () => spark.destroy() });
    audio.tink();
    this.hurtCar(img, info.dmg, info.owner);
  }

  hurtCar(img: Phaser.Physics.Arcade.Image, dmg: number, by: Actor | null): void {
    if (img.getData('wreck')) return;
    const max = img.getData('maxHp') ?? img.getData('hp') ?? TRAFFIC_HP;
    if (img.getData('maxHp') === undefined) img.setData('maxHp', max);
    const hp = (img.getData('hp') ?? TRAFFIC_HP) - dmg;
    img.setData('hp', hp);
    if (hp < max * 0.55 && !this.burning.some((f) => f.img === img)) this.burning.push({ img, next: 0, until: Infinity });
    if (hp <= 0) this.explodeCar(img, by);
  }

  private explodeCar(img: Phaser.Physics.Arcade.Image, by: Actor | null): void {
    img.setData('wreck', true);
    const s = this.s;
    const { x, y } = img;
    const me = s.active;
    if (this.driving?.img === img) { this.exitCar(); s.damage(me, 45, x, y, by); }
    const ci = this.chasers.findIndex((c) => c.img === img);
    if (ci >= 0) this.chasers.splice(ci, 1);
    const car = this.cars.find((c) => c.img === img);
    if (car) { car.lane = null; car.speed = 0; }
    (img.body as Phaser.Physics.Arcade.Body).setVelocity(0, 0).setImmovable(true);
    img.setTint(0x3a2e2a);
    // the blast
    s.cameras.main.shake(320, 0.014);
    audio.crash();
    audio.shot('shotgun');
    const ball = s.add.circle(x, y, 18, 0xffb040, 0.95).setBlendMode(Phaser.BlendModes.ADD).setDepth(DARK_DEPTH + 3);
    s.tweens.add({ targets: ball, scale: 3.2, alpha: 0, duration: 420, ease: 'Quad.easeOut', onComplete: () => ball.destroy() });
    const scorch = s.add.ellipse(x, y + 4, 70, 40, 0x000000, 0.45).setDepth(-94);
    void scorch;
    for (let i = 0; i < 12; i++) {
      const a = Math.random() * Math.PI * 2;
      const bit = s.add.rectangle(x, y, 3, 2, i % 3 ? 0x2a2a2e : 0xff9030).setDepth(y + 40);
      s.tweens.add({ targets: bit, x: x + Math.cos(a) * (40 + Math.random() * 50), y: y + Math.sin(a) * (30 + Math.random() * 40), angle: 360, alpha: 0, duration: 700, onComplete: () => bit.destroy() });
    }
    // anyone close is hurt or killed, and the cars beside it catch
    const R = 70;
    for (const e of [...s.enemies, ...s.party.filter((p) => p.joined)]) {
      if (!e.alive || !e.visible) continue;
      const d = Phaser.Math.Distance.Between(x, y, e.x, e.y + 10);
      if (d < R) s.damage(e, Math.round(140 * (1 - d / R)) + 20, x, y, by);
    }
    for (const p of [...this.peds]) if (p.a.alive && Phaser.Math.Distance.Between(x, y, p.a.x, p.a.y + 10) < R) this.hitPed(p.a, 999, by);
    for (const other of [...this.cars.map((c) => c.img), ...this.chasers.map((c) => c.img)]) {
      if (other !== img && other.active && Phaser.Math.Distance.Between(x, y, other.x, other.y) < 56) {
        const o = other;
        s.time.delayedCall(250, () => this.hurtCar(o, 90, by));
      }
    }
    if (!this.driveDef && by?.faction === 'crew') this.crime(1);
    const f = this.burning.find((b) => b.img === img);
    if (f) f.until = s.time.now + 25000;
    else this.burning.push({ img, next: 0, until: s.time.now + 25000 });
  }

  /** Smoke from a damaged car; flames from a badly hurt or burnt-out one. */
  private updateBurning(time: number): void {
    for (let i = this.burning.length - 1; i >= 0; i--) {
      const f = this.burning[i];
      if (!f.img.active || time > f.until) { this.burning.splice(i, 1); continue; }
      if (time < f.next || !f.img.visible) continue;
      const max = f.img.getData('maxHp') ?? TRAFFIC_HP;
      const hp = f.img.getData('hp') ?? max;
      const wreck = !!f.img.getData('wreck');
      f.next = time + (wreck ? 140 : hp < max * 0.25 ? 120 : 260);
      const x = f.img.x + (Math.random() - 0.5) * 14;
      const y = f.img.y - 6 + (Math.random() - 0.5) * 10;
      const fire = wreck || hp < max * 0.25;
      if (fire) {
        const fl = this.s.add.circle(x, y, 3 + Math.random() * 2, Math.random() < 0.5 ? 0xff9a30 : 0xffd060, 0.9).setBlendMode(Phaser.BlendModes.ADD).setDepth(DARK_DEPTH + 3);
        this.s.tweens.add({ targets: fl, y: y - 14, scale: 0.3, alpha: 0, duration: 380, onComplete: () => fl.destroy() });
      }
      const sm = this.s.add.circle(x, y - 4, 4, wreck ? 0x222024 : 0x6a6a70, 0.55).setDepth(f.img.y + 60);
      this.s.tweens.add({ targets: sm, y: y - 46, x: x - 14, scale: 3, alpha: 0, duration: 1600, onComplete: () => sm.destroy() });
    }
  }

  /** A road tile some way behind the car, off screen. */
  private placeBehind(img: Phaser.GameObjects.Image, car: Car): void {
    const g = cityMap().map;
    for (let r = 260; r < 520; r += 30) {
      for (const da of [0, 0.4, -0.4, 0.9, -0.9, 1.6, -1.6]) {
        const a = car.heading + Math.PI + da;
        const x = car.img.x + Math.cos(a) * r;
        const y = car.img.y + Math.sin(a) * r;
        if (g[Math.floor(y / TILE)]?.[Math.floor(x / TILE)] === '=') { img.setPosition(x, y); return; }
      }
    }
    img.setPosition(car.img.x - Math.cos(car.heading) * 300, car.img.y - Math.sin(car.heading) * 300);
  }

  private drawMarker(time: number): void {
    const { g, x, y } = this.marker;
    const pulse = 0.5 + 0.5 * Math.sin(time / 220);
    g.clear();
    g.lineStyle(2, 0xffd860, 0.5 + 0.5 * pulse).strokeCircle(x, y, 14 + pulse * 4);
    g.fillStyle(0xffd860, 0.18).fillCircle(x, y, 14);
    star(g, x, y - 20 - pulse * 2, 6, 0xffd860, 1);
  }

  private drawHud(time: number): void {
    const g = this.hudG;
    g.clear();
    // how close the chase is to running you down
    if (this.driveDef?.chase && this.caught > 0) {
      const f = Math.min(1, this.caught / (this.driveDef.chase.catch * 2.5));
      g.fillStyle(0x000000, 0.6).fillRect(WIDTH / 2 - 52, 30, 104, 6);
      g.fillStyle(0xd8343a, 1).fillRect(WIDTH / 2 - 50, 32, 100 * f, 2);
    }
    this.cash.setText(`$${session.state.money}`);
    // wanted stars, top right
    for (let i = 0; i < 3; i++) {
      const lit = i < this.wanted;
      const flash = lit && Math.floor(time / 300) % 2 === 0;
      star(g, WIDTH - 46 + i * 14, 46, 5, lit ? (flash ? 0xffffff : 0xd8343a) : 0x3a3440, lit ? 1 : 0.7);
    }
    // arrow toward the marker when it's off screen
    const cam = this.s.cameras.main;
    const sx = this.marker.x - cam.scrollX;
    const sy = this.marker.y - cam.scrollY;
    if (sx < 0 || sy < 0 || sx > WIDTH || sy > HEIGHT) {
      const ang = Math.atan2(sy - HEIGHT / 2, sx - WIDTH / 2);
      const ex = Phaser.Math.Clamp(WIDTH / 2 + Math.cos(ang) * 1000, 16, WIDTH - 16);
      const ey = Phaser.Math.Clamp(HEIGHT / 2 + Math.sin(ang) * 1000, 24, HEIGHT - 24);
      g.fillStyle(0xffd860, 0.9).fillTriangle(
        ex + Math.cos(ang) * 8, ey + Math.sin(ang) * 8,
        ex + Math.cos(ang + 2.5) * 7, ey + Math.sin(ang + 2.5) * 7,
        ex + Math.cos(ang - 2.5) * 7, ey + Math.sin(ang - 2.5) * 7,
      );
    }
    const hit = this.extras?.attackTarget();
    if (hit) {
      const hx = hit.x - cam.scrollX;
      const hy = hit.y - cam.scrollY;
      if (hx < 0 || hy < 0 || hx > WIDTH || hy > HEIGHT) {
        const ang = Math.atan2(hy - HEIGHT / 2, hx - WIDTH / 2);
        const ex = Phaser.Math.Clamp(WIDTH / 2 + Math.cos(ang) * 1000, 16, WIDTH - 16);
        const ey = Phaser.Math.Clamp(HEIGHT / 2 + Math.sin(ang) * 1000, 24, HEIGHT - 24);
        g.fillStyle(0xd8343a, 0.95).fillTriangle(
          ex + Math.cos(ang) * 8, ey + Math.sin(ang) * 8,
          ex + Math.cos(ang + 2.5) * 7, ey + Math.sin(ang + 2.5) * 7,
          ex + Math.cos(ang - 2.5) * 7, ey + Math.sin(ang - 2.5) * 7,
        );
      }
    }
    // the envelope's door: a blue diamond there, and an arrow at the edge when it's off screen
    if (this.job) {
      const jx = this.job.x - cam.scrollX;
      const jy = this.job.y - cam.scrollY;
      const pulse = 0.5 + 0.5 * Math.sin(time / 200);
      if (jx < 0 || jy < 0 || jx > WIDTH || jy > HEIGHT) {
        const ang = Math.atan2(jy - HEIGHT / 2, jx - WIDTH / 2);
        const ex = Phaser.Math.Clamp(WIDTH / 2 + Math.cos(ang) * 1000, 16, WIDTH - 16);
        const ey = Phaser.Math.Clamp(HEIGHT / 2 + Math.sin(ang) * 1000, 24, HEIGHT - 24);
        g.fillStyle(0x8ac0f0, 0.9).fillTriangle(ex + Math.cos(ang) * 8, ey + Math.sin(ang) * 8, ex + Math.cos(ang + 2.5) * 7, ey + Math.sin(ang + 2.5) * 7, ex + Math.cos(ang - 2.5) * 7, ey + Math.sin(ang - 2.5) * 7);
      } else {
        const sz = 6 + pulse * 2;
        g.fillStyle(0x8ac0f0, 0.85).fillTriangle(jx, jy - 18 - sz, jx + sz, jy - 18, jx - sz, jy - 18).fillTriangle(jx, jy - 18 + sz, jx + sz, jy - 18, jx - sz, jy - 18);
      }
    }
    const msg = this.driving ? 'W/S gas and brake - A/D steer - E get out' : 'Free roam: explore, or head for the star to start the job';
    if (this.hint.text !== msg) { this.hint.setText(msg); this.hint.setX(WIDTH / 2 - this.hint.width / 2); }
  }
}

function star(g: Phaser.GameObjects.Graphics, x: number, y: number, r: number, color: number, alpha: number): void {
  const pts: Phaser.Math.Vector2[] = [];
  for (let k = 0; k < 10; k++) {
    const rr = k % 2 ? r * 0.45 : r;
    const ang = -Math.PI / 2 + (k * Math.PI) / 5;
    pts.push(new Phaser.Math.Vector2(x + Math.cos(ang) * rr, y + Math.sin(ang) * rr));
  }
  g.fillStyle(color, alpha).fillPoints(pts, true);
}

/** The cart and the phone booth, painted once. */
function makeCornerTextures(s: Phaser.Scene): void {
  if (!s.textures.exists('corner_cart')) {
    const g = s.make.graphics({}, false);
    g.fillStyle(0x1a1214).fillRect(0, 6, 30, 16);
    g.fillStyle(0xd8d0c0).fillRect(1, 7, 28, 14); // white tin
    g.fillStyle(0xc83a2a).fillRect(1, 13, 28, 3); // red stripe
    g.fillStyle(0x1a1214).fillRect(2, 0, 26, 7);
    g.fillStyle(0xe8b040).fillRect(3, 1, 12, 5).fillStyle(0xc83a2a).fillRect(15, 1, 12, 5); // the umbrella
    g.fillStyle(0x1a1214).fillCircle(6, 23, 3).fillCircle(24, 23, 3);
    g.generateTexture('corner_cart', 30, 26);
    g.destroy();
  }
  if (!s.textures.exists('corner_phone')) {
    const g = s.make.graphics({}, false);
    g.fillStyle(0x1a1214).fillRect(0, 0, 18, 34);
    g.fillStyle(0x6a1e1e).fillRect(1, 1, 16, 32); // red booth
    g.fillStyle(0x8a2a2a).fillRect(1, 1, 16, 3);
    g.fillStyle(0xb8c8d0).fillRect(3, 7, 12, 18); // glass
    g.fillStyle(0xe8f0f4).fillRect(4, 8, 3, 6);
    g.fillStyle(0x1a1214).fillRect(8, 12, 4, 6); // the phone inside
    g.fillStyle(0xf0e0a0).fillRect(4, 2, 10, 2); // TELEPHONE
    g.generateTexture('corner_phone', 18, 34);
    g.destroy();
  }
  if (!s.textures.exists('corner_papers')) {
    const g = s.make.graphics({}, false);
    g.fillStyle(0x1a1214).fillRect(0, 0, 12, 9);
    g.fillStyle(0xe0d8c4).fillRect(1, 1, 10, 7);
    g.fillStyle(0x3a3430).fillRect(2, 2, 8, 1).fillRect(2, 4, 5, 1).fillRect(2, 6, 7, 1);
    g.generateTexture('corner_papers', 12, 9);
    g.destroy();
  }
}

/** Iron bars across a cell's front: one tile wide, standing a little proud of the wall. */
function makeBarsTexture(s: Phaser.Scene): void {
  if (s.textures.exists('cell_bars')) return;
  const g = s.make.graphics({}, false);
  g.fillStyle(0x1a1a20).fillRect(0, 0, 32, 3).fillRect(0, 29, 32, 3);
  for (let x = 2; x < 32; x += 6) { g.fillStyle(0x1a1a20).fillRect(x, 0, 3, 32); g.fillStyle(0x6a6a78).fillRect(x + 1, 1, 1, 30); }
  g.generateTexture('cell_bars', 32, 32);
  g.destroy();
}
