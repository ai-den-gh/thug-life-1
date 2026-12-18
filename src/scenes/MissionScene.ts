import Phaser from 'phaser';
import { HEIGHT, TILE, WIDTH } from '../config';
import charactersData from '../data/characters.json';
import { CUTSCENES as CUTSCENE_DATA, getDialogue, MISSIONS as MISSION_DATA, RADIO } from '../data/index';
import { Actor, PUNCH_HIT_MS, PUNCH_MS } from '../entities/Actor';
import { WeaponState } from '../entities/Weapon';
import { updateEnemy, VISION, type AIWorld } from '../entities/enemyAI';
import { findPath } from '../systems/pathfinding';
import { session } from '../systems/session';
import { audio } from '../systems/audio';
import { settings } from '../systems/settings';
import { Lighting, DARK_DEPTH, type Cone, type Light } from '../systems/Lighting';
import { castLook, charKey, makeCharacter, makeProp, makeTileset, makeVehicle } from '../systems/textures';
import { checkCondition } from '../core/meters';
import type { CharacterId, Condition, Effects } from '../core/types';
import { line, runDialogue } from './DialogueScene';
import { CityLife, type DriveDef } from '../systems/CityLife';
import { drawDecor } from '../systems/decor';
import drivesData from '../data/drives.json';
import type { Destination } from '../systems/cityMap';
import { speakerInfo, type Txt } from '../systems/ui';
import type { CinemaScene } from './CinemaScene';
import { arsenalUpTo, getChapter } from '../core/flow';
import { CITY_ROWS, cityMap, placeOf } from '../systems/cityMap';
import { showReport } from '../systems/report';
import { Collectibles } from '../systems/collectibles';
import type { MapMark } from './MapScene';
import { touch, touchEnabled } from '../systems/touch';
import type { HudScene } from './HudScene';

// ---------- mission data types ----------
interface PartyDef { id: CharacterId; x: number; y: number; weapons?: string[]; melee?: string; joinFlag?: string }
interface NpcDef { id: string; speaker: string; x: number; y: number; color?: string; hat?: string; character?: string; cast?: string; dialogue?: string; once?: boolean; if?: Condition | Condition[]; face?: number }
interface VehicleDef { id: string; x: number; y: number; w: number; h: number; color: string; label?: string; showFlag?: string }
interface DoorDef { x: number; y: number; lockpick?: number; requiresFlag?: string; openFlag?: string; lockedText?: string }
interface InteractDef {
  id: string; x: number; y: number; label?: string; hold?: number; only?: CharacterId; if?: Condition | Condition[]; color?: string; effects?: Effects;
  pickup?: 'medkit' | 'ammo'; prop?: string; dialogue?: string; minigame?: string; shop?: boolean; once?: boolean; hidden?: boolean;
  bark?: { speaker: string; text: string };
}
interface PropDef { key: string; x: number; y: number; solid?: boolean }
interface Pick { if?: Condition | Condition[]; id: string }
interface EnemyDef { type: string; x: number; y: number; group?: string; when?: Condition | Condition[]; delay?: number; patrol?: [number, number][]; facing?: number; role?: 'flanker'; alert?: boolean; callFlag?: string }
interface TriggerDef { x: number; y: number; w: number; h: number; if?: Condition | Condition[]; once?: boolean; effects?: Effects; bark?: { speaker: string; text: string } }
interface BarkDef { when?: Condition | Condition[]; speaker: string; text: string; delay?: number }
export interface MissionData {
  title: string; district: string; radioDate?: string; radioTicker?: boolean; ambient: number; rain?: boolean; fog?: boolean; music?: string;
  stealth?: { loudFlag: string; alarmFlag: string };
  map: string[];
  party: PartyDef[]; npcs?: NpcDef[]; vehicles?: VehicleDef[]; doors?: DoorDef[]; interactables?: InteractDef[];
  enemies?: EnemyDef[]; triggers?: TriggerDef[]; barks?: BarkDef[];
  objectives?: { text: string; until: string; if?: Condition | Condition[] }[];
  surrender?: { spare?: Effects; execute?: Effects };
  completeOn?: string;
  medkits?: number;
  onComplete?: { cutscene?: string; dialogue?: string; cutscenes?: Pick[]; dialogues?: Pick[] };
  onStart?: { cutscene?: string; dialogue?: string };
  props?: PropDef[];
  snow?: boolean;
  flashback?: boolean;
}
interface CutsceneStep { type: string; [k: string]: unknown }
interface CutsceneData { actors: Record<string, { x: number; y: number; color?: string; hat?: string; cast?: string; character?: string; hidden?: boolean; gun?: string; kneel?: boolean }>; steps: CutsceneStep[] }

interface BulletInfo { dmg: number; crew: boolean; sx: number; sy: number; range: number; owner: Actor; vx: number; vy: number }
interface Crate { img: Phaser.Physics.Arcade.Image; hp: number }
/** `unlocked`: opened once, so it opens freely from now on; `openedAt`: when it last swung open. */
interface Door { def: DoorDef; img: Phaser.Physics.Arcade.Image; open: boolean; unlocked?: boolean; openedAt?: number }
const DOOR_CLOSE_MS = 4000;
interface Interact { def: InteractDef; img: Phaser.GameObjects.Image; used: boolean }
interface Vehicle { def: VehicleDef; img: Phaser.Physics.Arcade.Image; shown: boolean }
interface Candidate { key: object; label: string; hold: number; x: number; y: number; run: () => void }

const MISSIONS = MISSION_DATA as unknown as Record<string, MissionData>;
const CUTSCENES = CUTSCENE_DATA as unknown as Record<string, CutsceneData>;
const PLAYABLE = charactersData.playable as Record<string, {
  name: string; short: string; hp: number; speed: number; sprintMul: number; weapons: string[]; melee: string;
  canSlide?: boolean; canLockpick?: boolean; ability: { id: string; name: string; cooldown: number }; theme: string;
  /** The three guns that are theirs: all the gun menu offers them. */
  arsenal: string[];
}>;
/** Most guns anyone carries at once. */
const MAX_GUNS = 3;
const ENEMIES = charactersData.enemies as Record<string, { name: string; hp: number; speed: number; weapon: string; faction: 'cop' | 'ferro' | 'outfit' | 'fed' }>;

const TILE_OF: Record<string, number> = { '_': 0, '#': 1, '=': 2, '.': 3, ':': 4, '~': 5, ',': 6, ';': 7, 'g': 8 };
const PROPS = new Set(['c', 'L', 'R', 'D']);
const tileCenter = (t: number): number => t * TILE + TILE / 2;
/** Sprite y so the actor's feet sit in the middle of tile row ty. */
const actorY = (ty: number): number => tileCenter(ty) - 10;

export class MissionScene extends Phaser.Scene implements AIWorld {
  m!: MissionData;
  missionId = '';
  hud!: HudScene;
  party: Actor[] = [];
  active!: Actor;
  enemies: Actor[] = [];
  npcs: Actor[] = [];
  medkits = 1;
  enemyTime = 1;
  quickDrawUntil = 0;
  revealUntil = 0;
  inCutscene = false;
  completing = false;
  /** For the report card: when the job proper started, damage the crew took, and how often someone went down. */
  private jobStart = 0;
  /** Brothers' combos: crew shots hit twice as hard until this time; the crew takes much less until this one; the rush knocks people out. */
  private comboDmgUntil = 0;
  private comboGuardUntil = 0;
  private comboKO = false;
  private collect: Collectibles | null = null;
  private hurt = 0;
  private downs = 0;
  failed = false;
  holdProgress = 0;
  holdKey: object | null = null;
  prompt: Candidate | null = null;
  /** Whether a fight was going on last frame, and when the last standoff played. */
  private combatWas = false;
  private standoffAt = -99999;
  /** Free roam between missions (mission id '__city'). */
  city: CityLife | null = null;

  layer!: Phaser.Tilemaps.TilemapLayer;
  private blocked: boolean[][] = [];
  /** Tiles crates and parked cars sit on, rebuilt a few times a second for pathfinding. */
  private navBlocked = new Set<number>();
  private navBuiltAt = -1;
  private water: boolean[][] = [];
  private fires: { x: number; y: number; until: number; nextTick: number; src: Actor; fx: Phaser.GameObjects.Particles.ParticleEmitter }[] = [];
  private cols = 0;
  private rows = 0;
  bullets!: Phaser.Physics.Arcade.Group;
  bulletInfo = new WeakMap<Phaser.GameObjects.GameObject, BulletInfo>();
  crewGroup!: Phaser.Physics.Arcade.Group;
  enemyGroup!: Phaser.Physics.Arcade.Group;
  private npcGroup!: Phaser.Physics.Arcade.Group;
  solidGroup!: Phaser.Physics.Arcade.StaticGroup;
  private crateGroup!: Phaser.Physics.Arcade.StaticGroup;
  private doorGroup!: Phaser.Physics.Arcade.StaticGroup;
  private crates: Crate[] = [];
  private doors: Door[] = [];
  private interacts: Interact[] = [];
  private vehicles: Vehicle[] = [];
  private radios: Phaser.GameObjects.Image[] = [];
  lamps: Light[] = [];
  private flashes: (Light & { until: number })[] = [];
  private spawnQueue: { def: EnemyDef; at: number; done: boolean }[] = [];
  private barkQueue: { def: BarkDef; at: number; done: boolean }[] = [];
  private firedTriggers = new Set<number>();
  private lighting!: Lighting;
  private overlay!: Phaser.GameObjects.Graphics;
  private keys!: Record<string, Phaser.Input.Keyboard.Key>;
  private prevPad: boolean[] = [];
  private mouseWasDown = false;
  private cutActors: Record<string, Actor> = {};
  private coverOwner = new Map<object, Actor>();
  private rushHit = new Set<Actor>();
  private startTime = 0;

  constructor() { super('Mission'); }

  // ================= setup =================
  create(data: { id: string; next?: string; drive?: string; base?: string }): void {
    this.missionId = data.id;
    this.city = null;
    this.scripted = false;
    const driveDef = data.drive ? (drivesData as unknown as Record<string, DriveDef>)[data.drive] : undefined;
    this.m = data.id === '__city' ? cityMission(data.next!)
      : data.id === '__drive' ? cityMission(data.base ?? 'payroll', driveDef!.title, driveDef!.lines.map((l) => l.speaker.toLowerCase()))
      : MISSIONS[data.id];
    if (!this.m) throw new Error(`Unknown mission ${data.id}`);
    Object.assign(this, {
      party: [], enemies: [], npcs: [], medkits: 1, enemyTime: 1, quickDrawUntil: 0, revealUntil: 0, inCutscene: false,
      completing: false, failed: false, comboDmgUntil: 0, comboGuardUntil: 0, comboKO: false, jobStart: 0, hurt: 0, downs: 0, holdProgress: 0, holdKey: null, prompt: null, crates: [], doors: [], interacts: [],
      vehicles: [], radios: [], lamps: [], casings: [], flashes: [], spawnQueue: [], barkQueue: [], cutActors: {}, prevPad: [], mouseWasDown: false,
    });
    this.firedTriggers = new Set();
    this.coverOwner = new Map();
    this.rushHit = new Set();
    this.bulletInfo = new WeakMap();
    this.startTime = this.time.now;

    this.buildMap();
    this.crewGroup = this.physics.add.group();
    this.enemyGroup = this.physics.add.group();
    this.npcGroup = this.physics.add.group({ immovable: true });
    this.bullets = this.physics.add.group({ allowGravity: false });
    this.buildProps();
    this.spawnParty();
    this.spawnNpcs();
    this.collect = new Collectibles(this, data.id, this.m.map, this.m.party.map((p): [number, number] => [p.x, p.y]));
    this.spawnQueue = (this.m.enemies ?? []).map((def) => ({ def, at: 0, done: false }));
    this.barkQueue = (this.m.barks ?? []).map((def) => ({ def, at: 0, done: false }));
    // Rosa's first-aid tin (her side story) is one more on every job
    this.medkits = (this.m.medkits ?? 1) + (data.id === '__city' ? 0 : session.state.items.medkitBonus ?? 0);
    this.updateSpawns(this.time.now);
    this.setupColliders();

    const cam = this.cameras.main;
    cam.setBounds(0, 0, this.cols * TILE, this.rows * TILE);
    cam.setRoundPixels(true);
    this.physics.world.setBounds(0, 0, this.cols * TILE, this.rows * TILE);
    this.setActiveChar(this.party.find((p) => p.joined)!);
    cam.fadeIn(500);
    // a cleaning kit bought at Izzy's gets used on the way in: every gun runs clean again
    const items = session.state.items;
    if ((items.cleaningKit ?? 0) > 0) {
      items.cleaningKit--;
      for (const k of Object.keys(items)) if (k.startsWith('wear_')) delete items[k];
      this.time.delayedCall(1200, () => this.hud?.toast('Cleaned and oiled every gun'));
    }

    this.lighting = new Lighting(this, this.m.ambient, this.lamps);
    this.overlay = this.add.graphics().setDepth(DARK_DEPTH + 10);
    if (this.m.fog) this.addFog();

    const kb = this.input.keyboard!;
    const K = settings.keys;
    this.keys = kb.addKeys('W,A,S,D,SHIFT,SPACE,TAB,ONE,TWO,THREE,ESC,UP,DOWN,LEFT,RIGHT') as Record<string, Phaser.Input.Keyboard.Key>;
    // the rebindable ones, under their action names
    for (const a of Object.keys(K) as (keyof typeof K)[]) this.keys[a] = kb.addKey(K[a]);
    kb.on(`keydown-${K.holster}`, () => this.controllable() && this.toggleHolster());
    // choose what to carry
    kb.on(`keydown-${K.wheel}`, () => { if (this.controllable() && !this.city?.driving) void this.openArsenal(); });
    kb.on('keydown-ESC', () => this.pause());
    kb.on('keydown-TAB', () => this.cycleChar());
    kb.on('keydown-ONE', () => this.switchTo('dez'));
    kb.on('keydown-TWO', () => this.switchTo('mo'));
    kb.on('keydown-THREE', () => this.switchTo('julian'));
    kb.on(`keydown-${K.reload}`, () => this.reload());
    kb.on(`keydown-${K.ability}`, () => this.useAbility());
    kb.on(`keydown-${K.medkit}`, () => this.useMedkit());
    kb.on(`keydown-${K.swap}`, () => this.controllable() && this.active.cycleWeapon());
    kb.on(`keydown-${K.molotov}`, () => this.throwMolotov());
    kb.on(`keydown-${K.cover}`, () => this.toggleCover());
    kb.on(`keydown-${K.takedown}`, () => this.takedown());
    kb.on(`keydown-${K.map}`, () => void this.openMap());
    this.input.on('wheel', () => this.controllable() && this.active.cycleWeapon());
    this.input.setDefaultCursor('none');
    this.events.once('shutdown', () => { this.input.setDefaultCursor('default'); audio.rain(false); });

    audio.rain(!!this.m.rain);
    this.fires = [];
    this.setSepia(!!this.m.flashback);
    // Every mission opens on a short establishing shot, then its own opening scene and dialogue.
    this.combatWas = false;
    this.standoffAt = -99999;
    if (data.id !== '__city' && data.id !== '__drive') {
      const os = this.m.onStart;
      this.inCutscene = true;
      this.time.delayedCall(250, async () => {
        await this.playIntro();
        if (os?.cutscene) await this.runCutscene(os.cutscene);
        if (os?.dialogue) await runDialogue(this, getDialogue(os.dialogue));
        this.inCutscene = false;
        this.jobStart = this.time.now;
      });
    }
    if (data.id === '__city') this.city = new CityLife(this, data.next!, MISSIONS[data.next!].title);
    if (data.id === '__drive') {
      this.city = new CityLife(this, data.next ?? '', data.next ? MISSIONS[data.next].title : driveDef!.title, driveDef, data.next);
      const city = this.city;
      this.time.delayedCall(30, () => city.startDrive());
      this.cameras.main.fadeIn(500);
    }
    this.scene.launch('Cinema');
    this.scene.launch('Hud', { mission: this });
    this.hud = this.scene.get('Hud') as HudScene;
    this.scene.bringToTop('Hud');
    this.scene.bringToTop('Cinema');
    // phones and tablets: sticks and buttons on screen
    if (touchEnabled()) { this.scene.launch('Touch'); this.scene.bringToTop('Touch'); }
    this.scene.bringToTop('Debug');
  }

  private buildMap(): void {
    const rows = this.m.map;
    this.rows = rows.length;
    this.cols = rows[0].length;
    const data: number[][] = [];
    this.blocked = [];
    this.water = [];
    for (let y = 0; y < this.rows; y++) {
      const row: number[] = [];
      const br: boolean[] = [];
      const wr: boolean[] = [];
      for (let x = 0; x < this.cols; x++) {
        let ch = rows[y][x];
        if (PROPS.has(ch)) {
          let k = x - 1;
          while (k >= 0 && PROPS.has(rows[y][k])) k--;
          ch = k >= 0 && rows[y][k] !== '#' ? rows[y][k] : rows[y][x + 1] && !PROPS.has(rows[y][x + 1]) && rows[y][x + 1] !== '#' ? rows[y][x + 1] : '_';
        }
        const idx = TILE_OF[ch] ?? 0;
        row.push(idx);
        br.push(idx === 1);
        wr.push(idx === 5);
      }
      data.push(row);
      this.blocked.push(br);
      this.water.push(wr);
    }
    const key = makeTileset(this, this.m.district);
    const map = this.make.tilemap({ data, tileWidth: TILE, tileHeight: TILE });
    const tiles = map.addTilesetImage(key, key, TILE, TILE, 0, 0)!;
    this.layer = map.createLayer(0, tiles, 0, 0)!.setDepth(-100);
    this.layer.setCollision([1, 5]);
    drawDecor(this, data, this.m.district, !!this.m.rain, this.missionId);
  }

  private buildProps(): void {
    this.solidGroup = this.physics.add.staticGroup();
    this.crateGroup = this.physics.add.staticGroup();
    this.doorGroup = this.physics.add.staticGroup();
    this.m.map.forEach((row, y) => {
      [...row].forEach((ch, x) => {
        const cx = tileCenter(x);
        const cy = tileCenter(y);
        if (ch === 'c') {
          const img = this.crateGroup.create(cx, cy, 'crate') as Phaser.Physics.Arcade.Image;
          img.setDepth(cy + 14);
          (img.body as Phaser.Physics.Arcade.StaticBody).setSize(26, 22).setOffset(1, 9);
          this.crates.push({ img, hp: 70 });
          this.add.ellipse(cx, cy + 15, 30, 9, 0x000000, 0.32).setDepth(-97);
        } else if (ch === 'L') {
          // on the pavement it's a lamppost; inside, a lamp hanging from the ceiling
          const outside = this.missionId === '__city' || this.missionId === '__drive' ? y < CITY_ROWS
            : [[1, 0], [-1, 0], [0, 1], [0, -1]].some(([dx, dy]) => '.='.includes(this.m.map[y + dy]?.[x + dx] ?? '#'));
          this.lamps.push({ x: cx, y: cy, r: 95, street: outside });
        } else if (ch === 'R') {
          this.radios.push(this.add.image(cx, cy, 'radio').setDepth(cy));
          this.lamps.push({ x: cx, y: cy, r: 40 });
        }
      });
    });
    for (const def of this.m.doors ?? []) {
      // the door art rises 20px above its tile; it only blocks its own tile
      const img = this.doorGroup.create(tileCenter(def.x), tileCenter(def.y) - 10, 'door') as Phaser.Physics.Arcade.Image;
      (img.body as Phaser.Physics.Arcade.StaticBody).setSize(32, 32).setOffset(0, 20);
      img.setDepth(tileCenter(def.y) + 16);
      this.blocked[def.y][def.x] = true;
      this.doors.push({ def, img, open: false });
    }
    for (const def of this.m.vehicles ?? []) {
      const key = `veh_${this.missionId}_${def.id}`;
      makeVehicle(this, key, def.w * TILE - 4, def.h * TILE - 4, def.color, def.label);
      const img = this.solidGroup.create(def.x * TILE + (def.w * TILE) / 2, def.y * TILE + (def.h * TILE) / 2, key) as Phaser.Physics.Arcade.Image;
      img.setDepth((def.y + def.h) * TILE);
      this.vehicles.push({ def, img, shown: true });
    }
    for (const p of this.m.props ?? []) {
      const key = makeProp(this, p.key);
      const fr = this.textures.getFrame(key);
      const cx = p.x * TILE + Math.max(TILE, fr.width) / 2;
      const cy = p.y * TILE + Math.max(TILE, fr.height) / 2;
      if (p.solid) {
        const img = this.solidGroup.create(cx, cy, key) as Phaser.Physics.Arcade.Image;
        img.setDepth(cy + fr.height / 2);
        this.add.ellipse(cx, cy + fr.height / 2 - 2, fr.width + 4, 8, 0x000000, 0.3).setDepth(-97);
        this.vehicles.push({ def: { id: 'prop', x: p.x, y: p.y, w: 1, h: 1, color: '' }, img, shown: true });
      } else {
        this.add.image(cx, cy, key).setDepth(cy + fr.height / 2 - 20);
      }
    }
    for (const def of this.m.interactables ?? []) {
      const key = def.pickup ?? (def.prop ? makeProp(this, def.prop) : def.id === 'alarm' ? 'alarmbox' : 'bags');
      const img = this.add.image(tileCenter(def.x), tileCenter(def.y), key).setDepth(tileCenter(def.y) - 8);
      if (def.hidden) img.setVisible(false);
      this.interacts.push({ def, img, used: false });
    }
  }

  private spawnParty(): void {
    for (const def of this.m.party) {
      const p = PLAYABLE[def.id];
      const a = new Actor(this, tileCenter(def.x), actorY(def.y), charKey(def.id), 'crew');
      a.charId = def.id;
      const items = session.state.items;
      a.hp = a.maxHp = p.hp + (items.suit ? 25 : 0);
      a.speed = p.speed;
      let melee: string | undefined = def.melee ?? p.melee;
      if (melee === 'none') melee = undefined;
      // Dez fights in brass knuckles from the day he walks out (not inside the prison)
      else if (def.id === 'dez' && melee === 'fists' && (items.brassKnuckles || this.missionId !== 'prologue_prison')) melee = 'brassKnuckles';
      a.equip(def.weapons ?? p.weapons, melee);
      if (items.ammoBox && a.weapons.length) a.weapons.forEach((w) => w.addMagazine());
      a.joined = !def.joinFlag || session.flag(def.joinFlag);
      if (def.joinFlag === RIDING) a.setData('rider', true);
      a.setVisible(a.joined).setActive(a.joined);
      (a.body as Phaser.Physics.Arcade.Body).enable = a.joined;
      a.setCollideWorldBounds(true);
      this.party.push(a);
      this.crewGroup.add(a);
    }
    if (session.state.items.ammoBox && this.party.some((c) => c.weapons.length)) session.apply({ items: { ammoBox: -1 } });
  }

  /** NPCs whose condition doesn't hold yet; they walk in once it does (e.g. Lucy after Ada's talk). */
  private pendingNpcs: NonNullable<MissionData['npcs']> = [];

  private spawnNpcs(): void {
    this.pendingNpcs = [];
    for (const def of this.m.npcs ?? []) {
      if (checkCondition(session.state, def.if)) this.spawnNpc(def);
      else this.pendingNpcs.push(def);
    }
  }

  private updatePendingNpcs(): void {
    if (!this.pendingNpcs.length) return;
    this.pendingNpcs = this.pendingNpcs.filter((def) => {
      if (!checkCondition(session.state, def.if)) return true;
      const a = this.spawnNpc(def);
      a.setAlpha(0);
      this.tweens.add({ targets: a, alpha: 1, duration: 400 });
      return false;
    });
  }

  /** NPCs never just stand there: they pace about their spot, glancing around between steps. */
  private npcWander(n: Actor, time: number): boolean {
    const nb = n.body as Phaser.Physics.Arcade.Body;
    let home = n.getData('home') as { x: number; y: number } | undefined;
    if (!home) { home = { x: n.x, y: n.y }; n.setData('home', home); }
    let tx = n.getData('wx') as number | undefined;
    let ty = n.getData('wy') as number | undefined;
    const pause = (n.getData('pause') as number | undefined) ?? 0;
    if (time < pause) { nb.setVelocity(0, 0); n.aim += Math.sin(time / 500) * 0.01; return false; }
    const arrived = tx === undefined || ty === undefined || Phaser.Math.Distance.Between(n.x, n.y, tx, ty) < 3;
    const ahead = tx !== undefined && ty !== undefined && !this.walkable(n.x + Math.sign(tx - n.x) * 8, n.y + Math.sign(ty - n.y) * 8);
    if (arrived || ahead) {
      // the next spot: a few steps from home, somewhere you can stand
      for (let i = 0; i < 8; i++) {
        const x = home.x + Phaser.Math.Between(-28, 28);
        const y = home.y + Phaser.Math.Between(-14, 14);
        if (this.walkable(x, y) && this.los(n.x, n.y + 8, x, y + 8)) { tx = x; ty = y; break; }
      }
      if (tx === undefined || ty === undefined) { tx = home.x; ty = home.y; }
      n.setData('wx', tx).setData('wy', ty);
      // only a breath between steps, now and then
      if (arrived && Math.random() < 0.35) { n.setData('pause', time + 300 + Math.random() * 700); nb.setVelocity(0, 0); return false; }
    }
    const ang = Phaser.Math.Angle.Between(n.x, n.y, tx!, ty!);
    nb.setVelocity(Math.cos(ang) * 18, Math.sin(ang) * 18);
    n.aim = ang;
    return true;
  }

  private spawnNpc(def: NonNullable<MissionData['npcs']>[number]): Actor {
    {
      const key = this.lookKey(def.id, def.character, def.cast, def.color, def.hat, def.speaker === 'GUARD');
      const a = new Actor(this, tileCenter(def.x), actorY(def.y), key, 'npc');
      const sc = def.cast ? (castLook(def.cast) as { scale?: number } | null)?.scale : undefined;
      if (sc) a.setScale(sc).setData('sc', sc);
      if (def.face !== undefined) a.setData('face', Phaser.Math.DegToRad(def.face));
      a.npcId = def.id;
      a.dialogueId = def.dialogue;
      a.talkOnce = !!def.once;
      a.kind = def.speaker;
      a.aim = Math.PI;
      this.npcGroup.add(a);
      (a.body as Phaser.Physics.Arcade.Body).setImmovable(true);
      this.npcs.push(a);
      return a;
    }
  }

  /** Texture key for a character: playable id, named cast member, or ad-hoc colors. */
  lookKey(id: string, character?: string, cast?: string, color?: string, hat?: string, cop = false): string {
    if (character) return charKey(character);
    if (cast) {
      // named cast look, or any sheet sprite by name (e.g. 'ped_soldier')
      const key = `char_cast_${cast}`;
      const look = castLook(cast) ?? { body: '#e8e0d0', coat: color ?? '#6a6a7a', skin: '#e0a878', hat: hat ?? '#2a2a30' };
      makeCharacter(this, key, look);
      return key;
    }
    const key = cop ? `char_npc_cop_${id}` : `char_npc_${id}`;
    makeCharacter(this, key, { body: '#e8e0d0', coat: color ?? '#6a6a7a', skin: '#e0a878', hat: hat ?? '#2a2a30', hatStyle: cop ? 'cap' : 'fedora', extra: cop ? 'badge' : 'glasses' });
    return key;
  }

  /** A short beat across a post: out to one side and the other, perpendicular to where they face. */
  private beatFor(x: number, y: number, facing: number): Phaser.Math.Vector2[] {
    const axes: [number, number][] = Math.abs(Math.cos(facing)) > Math.abs(Math.sin(facing)) ? [[0, 1], [1, 0]] : [[1, 0], [0, 1]];
    for (const [ax, ay] of axes) {
      const reach = (dir: number): number => {
        let n = 0;
        while (n < 3 && this.navPassable(x + ax * dir * (n + 1), y + ay * dir * (n + 1))) n++;
        return n;
      };
      const a = reach(-1);
      const b = reach(1);
      if (a + b < 2) continue;
      const pt = (k: number) => new Phaser.Math.Vector2(tileCenter(x + ax * k), actorY(y + ay * k));
      return [pt(-a), pt(0), pt(b), pt(0)];
    }
    return [];
  }

  private spawnEnemy(def: EnemyDef): void {
    const t = ENEMIES[def.type];
    const e = new Actor(this, tileCenter(def.x), actorY(def.y), charKey(def.type), t.faction);
    e.kind = def.type;
    e.hp = e.maxHp = t.hp;
    e.speed = t.speed;
    e.group = def.group ?? 'start';
    e.role = def.role ?? 'normal';
    e.callFlag = def.callFlag;
    const isMelee = !!new WeaponState(t.weapon).melee;
    e.equip(isMelee ? [] : [t.weapon], isMelee ? t.weapon : undefined, true);
    e.facing = Phaser.Math.DegToRad(def.facing ?? 180);
    e.aim = e.facing;
    e.patrol = (def.patrol ?? []).map(([px, py]) => new Phaser.Math.Vector2(tileCenter(px), actorY(py)));
    // Nobody just stands guard: without a route, they pace a short beat across their post.
    if (e.patrol.length < 2) e.patrol = this.beatFor(def.x, def.y, e.facing);
    e.setCollideWorldBounds(true);
    this.enemyGroup.add(e);
    this.enemies.push(e);
    const startAware = def.alert || !!def.when || !this.isQuiet();
    if (startAware) {
      e.aware = true;
      e.state = 'combat';
      e.combatSince = this.time.now;
    } else {
      e.state = e.patrol.length > 1 ? 'patrol' : 'idle';
    }
    if (def.when) {
      e.setAlpha(0);
      this.tweens.add({ targets: e, alpha: 1, duration: 300 });
    }
  }

  private setupColliders(): void {
    const p = this.physics;
    for (const g of [this.crewGroup, this.enemyGroup]) {
      p.add.collider(g, this.layer);
      p.add.collider(g, this.solidGroup);
      p.add.collider(g, this.crateGroup);
      p.add.collider(g, this.doorGroup);
    }
    p.add.collider(this.crewGroup, this.npcGroup);
    p.add.collider(this.bullets, this.layer, (b) => this.killBullet(b as Phaser.GameObjects.GameObject));
    p.add.collider(this.bullets, this.doorGroup, (b) => this.killBullet(b as Phaser.GameObjects.GameObject));
    p.add.overlap(this.bullets, this.crateGroup, (b, c) => this.bulletVsCover(b as Phaser.Physics.Arcade.Image, c as Phaser.Physics.Arcade.Image));
    p.add.overlap(this.bullets, this.solidGroup, (b, c) => this.bulletVsCover(b as Phaser.Physics.Arcade.Image, c as Phaser.Physics.Arcade.Image));
    p.add.overlap(this.bullets, this.enemyGroup, (b, e) => this.bulletVsActor(b as Phaser.Physics.Arcade.Image, e as unknown as Actor));
    p.add.overlap(this.bullets, this.crewGroup, (b, c) => this.bulletVsActor(b as Phaser.Physics.Arcade.Image, c as unknown as Actor));
  }

  private addFog(): void {
    for (let i = 0; i < 6; i++) {
      const f = this.add.image(Math.random() * this.cols * TILE, Math.random() * this.rows * TILE, 'fog').setScale(5).setAlpha(0.1).setDepth(DARK_DEPTH - 1);
      this.tweens.add({ targets: f, x: f.x + 200, duration: 20000 + Math.random() * 10000, yoyo: true, repeat: -1, ease: 'Sine.inOut' });
    }
  }

  // ================= AIWorld =================
  crew(): Actor[] {
    return this.party.filter((c) => c.joined && c.alive);
  }

  flag(name: string): boolean { return session.flag(name); }
  setFlag(name: string): void { session.setFlag(name); }

  isQuiet(): boolean {
    return !!this.m.stealth && !session.flag(this.m.stealth.loudFlag);
  }

  isBlocked(tx: number, ty: number): boolean {
    if (tx < 0 || ty < 0 || tx >= this.cols || ty >= this.rows) return true;
    return this.blocked[ty][tx];
  }

  los(ax: number, ay: number, bx: number, by: number): boolean {
    const d = Math.hypot(bx - ax, by - ay);
    const steps = Math.ceil(d / 8);
    for (let i = 1; i < steps; i++) {
      const t = i / steps;
      if (this.isBlocked(Math.floor((ax + (bx - ax) * t) / TILE), Math.floor((ay + (by - ay) * t) / TILE))) return false;
    }
    return true;
  }

  walkable(x: number, y: number): boolean {
    const fy = y + 10;
    if (this.isBlocked(Math.floor(x / TILE), Math.floor(fy / TILE))) return false;
    if (this.water[Math.floor(fy / TILE)]?.[Math.floor(x / TILE)]) return false;
    for (const c of this.crates) if (c.img.active && Math.abs(c.img.x - x) < 20 && Math.abs(c.img.y - fy) < 20) return false;
    for (const v of this.vehicles) {
      if (!v.shown) continue;
      const b = v.img.getBounds();
      if (x > b.left - 8 && x < b.right + 8 && fy > b.top - 8 && fy < b.bottom + 8) return false;
    }
    return true;
  }

  // ================= navigation =================
  private navPassable(tx: number, ty: number): boolean {
    if (this.isBlocked(tx, ty) || this.water[ty]?.[tx]) return false;
    return !this.navBlocked.has(ty * this.cols + tx);
  }

  private rebuildNav(): void {
    if (this.time.now - this.navBuiltAt < 400) return;
    this.navBuiltAt = this.time.now;
    this.navBlocked.clear();
    for (const c of this.crates) if (c.img.active) this.navBlocked.add(Math.floor(c.img.y / TILE) * this.cols + Math.floor(c.img.x / TILE));
    for (const v of this.vehicles) {
      if (!v.shown) continue;
      const b = v.img.getBounds();
      for (let ty = Math.floor(b.top / TILE); ty <= Math.floor((b.bottom - 1) / TILE); ty++) {
        for (let tx = Math.floor(b.left / TILE); tx <= Math.floor((b.right - 1) / TILE); tx++) this.navBlocked.add(ty * this.cols + tx);
      }
    }
  }

  /** Is a straight walk between two feet positions clear for a body about 14px wide? */
  private clearWalk(ax: number, ay: number, bx: number, by: number): boolean {
    const d = Math.hypot(bx - ax, by - ay);
    const steps = Math.max(1, Math.ceil(d / 8));
    for (let i = 1; i <= steps; i++) {
      const t = i / steps;
      const x = ax + (bx - ax) * t;
      const y = ay + (by - ay) * t;
      for (const ox of [-7, 7]) {
        if (!this.navPassable(Math.floor((x + ox) / TILE), Math.floor(y / TILE))) return false;
      }
    }
    return true;
  }

  navTo(a: Actor, x: number, y: number, speedMul: number): boolean {
    const body = a.body as Phaser.Physics.Arcade.Body;
    const now = this.time.now;
    const dist = Math.hypot(x - a.x, y - a.y);
    if (dist < 6) { body.setVelocity(0, 0); a.path = []; return false; }
    this.rebuildNav();
    const feetY = a.y + 10;
    let wx = x;
    let wy = y;
    if (!this.clearWalk(a.x, feetY, x, y + 10)) {
      const gx = Math.floor(x / TILE);
      const gy = Math.floor((y + 10) / TILE);
      const goal = `${gx},${gy}`;
      const stuck = a.stuckSince && now - a.stuckSince > 500;
      if (goal !== a.pathGoal || now - a.pathAt > 1500 || !a.path.length || stuck) {
        const tiles = findPath(this.cols, this.rows, (tx, ty) => this.navPassable(tx, ty), { x: Math.floor(a.x / TILE), y: Math.floor(feetY / TILE) }, { x: gx, y: gy });
        a.path = (tiles ?? []).map((t) => ({ x: t.x * TILE + TILE / 2, y: t.y * TILE + TILE / 2 - 10 }));
        if (a.path.length) a.path[a.path.length - 1] = { x, y };
        a.pathGoal = goal;
        a.pathAt = now;
        a.stuckSince = 0;
      }
      while (a.path.length > 1 && Math.hypot(a.path[0].x - a.x, a.path[0].y - a.y) < 8) a.path.shift();
      // skip ahead when the next-but-one waypoint is already in a straight line
      if (a.path.length > 1 && this.clearWalk(a.x, feetY, a.path[1].x, a.path[1].y + 10)) a.path.shift();
      if (a.path.length) { wx = a.path[0].x; wy = a.path[0].y; }
    } else a.path = [];
    const ang = Math.atan2(wy - a.y, wx - a.x);
    const sp = a.speed * speedMul * (a.faction === 'crew' ? 1 : this.enemyTime);
    body.setVelocity(Math.cos(ang) * sp, Math.sin(ang) * sp);
    if (body.blocked.left || body.blocked.right || body.blocked.up || body.blocked.down) {
      if (!a.stuckSince) a.stuckSince = now;
    } else a.stuckSince = 0;
    return true;
  }

  hidingSpot(e: Actor, tgt: Actor): Phaser.Math.Vector2 | null {
    let best: Phaser.Math.Vector2 | null = null;
    let bd = Infinity;
    const ex = Math.floor(e.x / TILE);
    const ey = Math.floor((e.y + 10) / TILE);
    for (let dy = -4; dy <= 4; dy++) {
      for (let dx = -4; dx <= 4; dx++) {
        const tx = ex + dx;
        const ty = ey + dy;
        if (!this.navPassable(tx, ty)) continue;
        const px = tx * TILE + TILE / 2;
        const py = ty * TILE + TILE / 2 - 10;
        if (this.los(px, py + 8, tgt.x, tgt.centerY)) continue;
        if (Phaser.Math.Distance.Between(px, py, tgt.x, tgt.y) < 60) continue;
        const d = Math.hypot(dx, dy);
        if (d < bd) { bd = d; best = new Phaser.Math.Vector2(px, py); }
      }
    }
    return best;
  }

  allyInLine(e: Actor, x: number, y: number): boolean {
    const others = e.faction === 'crew' ? this.crew() : this.enemies.filter((o) => o.hostile);
    return others.some((o) => o !== e && Phaser.Math.Distance.Between(e.x, e.y, o.x, o.y) < Phaser.Math.Distance.Between(e.x, e.y, x, y)
      && distToSegment(o.x, o.centerY, e.x, e.y + 8, x, y) < 12);
  }

  alert(e: Actor, target: Actor | null): void {
    if (e.aware) return;
    if (target) { e.lastSeenX = target.x; e.lastSeenY = target.y; e.lastSeenAt = this.time.now; }
    e.investigate = null;
    e.aware = true;
    e.state = 'combat';
    e.combatSince = this.time.now;
    e.detection = 1;
    e.target = target;
    e.nextShotAt = this.time.now + 500;
    e.setIcon('!', 0xd8343a);
    this.time.delayedCall(1200, () => e.active && e.setIcon(null));
    if (this.isQuiet()) this.raiseAlarm();
    for (const o of this.enemies) {
      if (!o.aware && o.alive && o.state !== 'down' && Phaser.Math.Distance.Between(o.x, o.y, e.x, e.y) < 200) this.alert(o, target);
    }
  }

  raiseAlarm(): void {
    if (!this.m.stealth || !this.isQuiet()) return;
    session.setFlag(this.m.stealth.loudFlag);
    session.setFlag(this.m.stealth.alarmFlag);
    audio.alarm();
    this.cameras.main.flash(200, 120, 0, 0);
  }

  pickCombatSpot(e: Actor, tgt: Actor): Phaser.Math.Vector2 {
    const V = Phaser.Math.Vector2;
    const d = Phaser.Math.Distance.Between(e.x, e.y, tgt.x, tgt.y);
    if (e.role === 'flanker') {
      const base = Phaser.Math.Angle.Between(tgt.x, tgt.y, e.x, e.y);
      for (const off of [1.2, -1.2, 0.7, -0.7]) {
        const a = base + off * (e.x > tgt.x ? 1 : -1);
        const p = new V(tgt.x + Math.cos(a) * 130, tgt.y + Math.sin(a) * 130);
        if (this.walkable(p.x, p.y) && this.los(p.x, p.y, tgt.x, tgt.y)) return p;
      }
    }
    // Low cover: crates and cars between us and the target.
    let best: Phaser.Math.Vector2 | null = null;
    let bestD = Infinity;
    let bestObj: object | null = null;
    const covers: Phaser.GameObjects.Image[] = [...this.crates.filter((c) => c.img.active).map((c) => c.img), ...this.vehicles.filter((v) => v.shown).map((v) => v.img)];
    for (const c of covers) {
      const owner = this.coverOwner.get(c);
      if (owner && owner !== e && owner.alive && owner.state === 'combat') continue;
      if (Phaser.Math.Distance.Between(e.x, e.y, c.x, c.y) > 230) continue;
      const a = Phaser.Math.Angle.Between(tgt.x, tgt.y, c.x, c.y);
      const r = c.width / 2 + 16;
      const p = new V(c.x + Math.cos(a) * r, c.y - 8 + Math.sin(a) * r);
      if (Phaser.Math.Distance.Between(p.x, p.y, tgt.x, tgt.y) < 70 || !this.walkable(p.x, p.y)) continue;
      const pd = Phaser.Math.Distance.Between(e.x, e.y, p.x, p.y);
      if (pd < bestD) { bestD = pd; best = p; bestObj = c; }
    }
    if (best && bestObj) { this.coverOwner.set(bestObj, e); return best; }
    const range = e.weapon?.def.range ?? 250;
    if (d > range * 0.6 || !this.los(e.x, e.y, tgt.x, tgt.y)) {
      const p = new V(Phaser.Math.Linear(e.x, tgt.x, 0.4), Phaser.Math.Linear(e.y, tgt.y, 0.4));
      if (this.walkable(p.x, p.y)) return p;
      return new V(tgt.x, tgt.y);
    }
    const a = Phaser.Math.Angle.Between(e.x, e.y, tgt.x, tgt.y) + (Math.random() < 0.5 ? 1 : -1) * Math.PI / 2;
    const p = new V(e.x + Math.cos(a) * 40, e.y + Math.sin(a) * 40);
    return this.walkable(p.x, p.y) ? p : new V(e.x, e.y);
  }

  retreatPoint(e: Actor, tgt: Actor): Phaser.Math.Vector2 {
    const base = Phaser.Math.Angle.Between(tgt.x, tgt.y, e.x, e.y);
    for (const off of [0, 0.5, -0.5, 1, -1, 1.5, -1.5]) {
      const p = new Phaser.Math.Vector2(e.x + Math.cos(base + off) * 160, e.y + Math.sin(base + off) * 160);
      if (this.walkable(p.x, p.y)) return p;
    }
    return new Phaser.Math.Vector2(e.x, e.y);
  }

  // ================= combat =================
  fire(a: Actor, w: WeaponState, angle: number, extraSpread: number): void {
    if (w.melee) { this.meleeAttack(a, w); return; }
    const d = w.def;
    const isCrew = a.faction === 'crew';
    const ts = isCrew ? 1 : this.enemyTime;
    const side = d.dual ? w.dualSide * 4 : 0;
    const ox = a.x + Math.cos(angle) * 12 + Math.cos(angle + Math.PI / 2) * side;
    const oy = a.y + 8 + Math.sin(angle) * 12 + Math.sin(angle + Math.PI / 2) * side;
    const n = d.pellets ?? 1;
    const spread = (d.spread ?? 0) + extraSpread;
    for (let i = 0; i < n; i++) {
      const ang = angle + Phaser.Math.FloatBetween(-spread, spread);
      const b = this.bullets.create(ox, oy, 'bullet') as Phaser.Physics.Arcade.Image;
      b.setRotation(ang).setDepth(DARK_DEPTH - 2);
      const sp = (d.speed ?? 400) * (n > 1 ? Phaser.Math.FloatBetween(0.85, 1.1) : 1);
      const vx = Math.cos(ang) * sp;
      const vy = Math.sin(ang) * sp;
      (b.body as Phaser.Physics.Arcade.Body).setSize(4, 4).setAllowGravity(false);
      b.setVelocity(vx * ts, vy * ts);
      this.bulletInfo.set(b, { dmg: d.damage, crew: isCrew, sx: ox, sy: oy, range: d.range ?? 300, owner: a, vx, vy });
    }
    this.flashes.push({ x: ox, y: oy, r: d.silenced ? 26 : 70, a: 1, until: this.time.now + 60 });
    const flash = this.add.image(ox, oy, 'flash').setDepth(DARK_DEPTH + 3).setBlendMode(Phaser.BlendModes.ADD).setScale(d.silenced ? 0.4 : 0.8);
    this.time.delayedCall(50, () => flash.destroy());
    this.gunSmoke(ox, oy, angle, d.silenced ? 1 : n > 1 ? 3 : 2);
    if (w.id !== 'revolver') this.ejectCasing(a, angle, n > 1);
    const cam = this.cameras.main;
    const far = !isCrew && Phaser.Math.Distance.Between(a.x, a.y, cam.midPoint.x, cam.midPoint.y) > 260;
    audio.shot(w.soundKind(), far);
    if (isCrew && d.pellets) cam.shake(80, 0.004);
    if (!d.silenced) this.makeNoise(a, 380);
  }

  /** A little smoke hanging at the muzzle after the shot, drifting up and off. */
  private gunSmoke(x: number, y: number, angle: number, puffs: number): void {
    for (let i = 0; i < puffs; i++) {
      const p = this.add.circle(x, y, 2 + Math.random() * 2, 0xb8b4ac, 0.38).setDepth(DARK_DEPTH - 3);
      const drift = 6 + Math.random() * 10;
      this.tweens.add({
        targets: p, x: x + Math.cos(angle) * drift + (Math.random() - 0.5) * 6, y: y + Math.sin(angle) * drift - 8 - Math.random() * 8,
        scale: 2.4 + Math.random(), alpha: 0, duration: 520 + Math.random() * 380, ease: 'Sine.easeOut', onComplete: () => p.destroy(),
      });
    }
  }

  private casings: Phaser.GameObjects.Rectangle[] = [];
  /** The spent case flips out to the right of the gun, bounces once, and stays on the floor. */
  private ejectCasing(a: Actor, angle: number, shell: boolean): void {
    const side = angle + Math.PI / 2 * (Math.cos(angle) >= 0 ? -1 : 1) * -1;
    const x0 = a.x + Math.cos(angle) * 6;
    const y0 = a.y + 8;
    const dist = 10 + Math.random() * 14;
    const x1 = x0 + Math.cos(side) * dist + (Math.random() - 0.5) * 6;
    const y1 = y0 + 6 + Math.abs(Math.sin(side)) * dist * 0.4 + Math.random() * 6;
    const c = this.add.rectangle(x0, y0, shell ? 3 : 2, shell ? 2 : 1, shell ? 0xb02a20 : 0xd8b040).setDepth(y0 + 20);
    const lift = 10 + Math.random() * 6;
    const t = { k: 0 };
    this.tweens.add({
      targets: t, k: 1, duration: 360, ease: 'Linear',
      onUpdate: () => { const k = t.k; c.setPosition(x0 + (x1 - x0) * k, y0 + (y1 - y0) * k - Math.sin(Math.PI * Math.min(1, k * 1.25)) * lift * (k < 0.8 ? 1 : 0.3)); c.setRotation(k * 9); },
      onComplete: () => { c.setDepth(-96).setRotation(Math.random() * Math.PI).setAlpha(0.9); audio.tink(); },
    });
    this.casings.push(c);
    if (this.casings.length > 160) this.casings.shift()?.destroy();
  }

  private makeNoise(src: Actor, radius: number): void {
    this.city?.panic(src.x, src.y, radius * 1.4, src);
    for (const e of this.enemies) {
      if (e.aware || !e.alive || e.state === 'down') continue;
      const d = Phaser.Math.Distance.Between(e.x, e.y, src.x, src.y);
      if (d < radius) this.alert(e, src.faction === 'crew' ? src : this.nearestCrew(e));
      else if (d < radius * 1.7 && !e.investigate) { e.investigate = new Phaser.Math.Vector2(src.x, src.y); e.investigateUntil = 0; }
    }
    if (src.faction === 'crew' && this.isQuiet()) this.raiseAlarm();
  }

  // ---------- cutscenes before missions and fights ----------
  /** Letterbox bars and captions live in the Cinema overlay, so camera zooms leave them alone. */
  private get cinema(): CinemaScene { return this.scene.get('Cinema') as CinemaScene; }

  private letterbox(on: boolean, ms: number): Promise<void> {
    return this.cinema.bars(on, ms);
  }

  /** Wait, but let any key or click cut it short. */
  private skippableWait(ms: number): Promise<void> {
    return new Promise((res) => {
      let done = false;
      const finish = (): void => {
        if (done) return;
        done = true;
        this.input.keyboard?.off('keydown', finish);
        this.input.off('pointerdown', finish);
        res();
      };
      this.time.delayedCall(ms, finish);
      this.time.delayedCall(150, () => { if (!done) { this.input.keyboard?.on('keydown', finish); this.input.on('pointerdown', finish); } });
    });
  }

  /** Something worth looking at first: the enemies, whoever you've come to see, or the job itself. */
  private pointOfInterest(): { x: number; y: number } | null {
    const foes = this.enemies.filter((e) => e.alive && e.visible);
    if (foes.length) {
      const g = foes[0].group;
      const grp = foes.filter((e) => e.group === g);
      // the one standing nearest the middle of the group (the average can fall inside a wall)
      const mx = grp.reduce((t, e) => t + e.x, 0) / grp.length;
      const my = grp.reduce((t, e) => t + e.y, 0) / grp.length;
      const c = grp.reduce((b, e) => (Phaser.Math.Distance.Between(e.x, e.y, mx, my) < Phaser.Math.Distance.Between(b.x, b.y, mx, my) ? e : b));
      return { x: c.x, y: c.y };
    }
    const n = this.npcs.find((n) => n.dialogueId);
    if (n) return { x: n.x, y: n.y };
    const it = this.interacts.find((i) => !i.def.hidden && !i.def.pickup);
    return it ? { x: it.img.x, y: it.img.y } : null;
  }

  /** Move the camera's centre and zoom together (Phaser's own pan and zoom effects fight each other). */
  private camGlide(x: number, y: number, zoom: number, ms: number, ease = 'Sine.easeInOut'): Promise<void> {
    const cam = this.cameras.main;
    cam.stopFollow();
    const from = { x: cam.midPoint.x, y: cam.midPoint.y, z: cam.zoom };
    return new Promise((res) => {
      this.tweens.add({
        targets: from, x, y, z: zoom, duration: ms, ease,
        onUpdate: () => { cam.setZoom(from.z); cam.centerOn(from.x, from.y); },
        onComplete: () => res(),
      });
    });
  }

  /** Cutscenes take the whole screen: the HUD steps aside. */
  private hudVisible(on: boolean): void {
    if (this.scene.get('Hud')) this.scene.setVisible(on, 'Hud');
  }

  /**
   * Establishing shot, in three cuts: a wide look at the place pushing slowly in, a close look at what
   * matters here (the enemies, whoever you've come to see, the job), then a glide down to your character,
   * who takes the room in. The title card fades up and the place and date type themselves out.
   */
  private async playIntro(): Promise<void> {
    const cam = this.cameras.main;
    let ch: { id: string; title: string; date: string } | null = null;
    try { ch = getChapter(session.state.chapter); } catch { ch = null; }
    // a flashback stands outside the story: no chapter, and the year is in its title
    if (this.m.flashback) ch = null;
    const label = this.m.flashback ? 'FLASHBACK' : !ch ? '' : ch.id === 'P' ? 'PROLOGUE' : ch.id === 'E' ? 'EPILOGUE' : `CHAPTER ${ch.id}`;
    this.hudVisible(false);
    const cin = this.cinema;
    const place = `${this.m.district}${ch ? ' - ' + ch.date : ''}`;
    const measure = cin.caption(0, 0, place, 0);
    const placeW = measure.width;
    measure.destroy();
    const card = [
      cin.caption(12, HEIGHT - 26, label, 0xffb347),
      cin.caption(12, HEIGHT - 17, this.m.title.toUpperCase(), 0xf2ece0, this.m.title.length > 36 ? 1 : 2),
    ];
    card.forEach((t) => t.setAlpha(0));
    const bars = this.letterbox(true, 450);
    cin.tweens.add({ targets: card, alpha: 1, duration: 500, delay: 250 });
    this.time.delayedCall(500, () => card.push(cin.typeCaption(WIDTH - 12 - placeW, 11, place, 0xa89c84)));
    const poi = this.pointOfInterest();
    const me = this.active;
    let skipped = false;
    const shot = async (ms: number): Promise<void> => {
      if (skipped) return;
      const t0 = this.time.now;
      await this.skippableWait(ms);
      if (this.time.now - t0 < ms - 60) skipped = true;
    };
    const push = (from: number, to: number, ms: number): void => {
      this.tweens.killTweensOf(cam);
      cam.setZoom(from);
      this.tweens.add({ targets: cam, zoom: to, duration: ms, ease: 'Sine.easeOut' });
    };
    cam.stopFollow();
    // 1. wide: the whole scene, pushing in
    const far = poi && Phaser.Math.Distance.Between(poi.x, poi.y, me.x, me.y) > 80;
    const cx = far ? (poi!.x + me.x) / 2 : me.x;
    const cy = far ? (poi!.y + me.y) / 2 : me.y;
    cam.centerOn(cx, cy);
    push(0.82, 0.96, 1700);
    await bars;
    await shot(1250);
    // 2. close on what matters here, drifting a little
    if (far && !skipped) {
      cam.centerOn(poi!.x, poi!.y);
      push(1.65, 1.85, 1400);
      this.tweens.add({ targets: cam, scrollX: cam.scrollX + 10, duration: 1400, ease: 'Sine.easeInOut' });
      await shot(1150);
    }
    // 3. down to you: you look the place over
    if (!skipped) {
      this.tweens.killTweensOf(cam);
      const base = me.aim;
      const look = { v: 0 };
      this.tweens.add({ targets: look, v: 1, duration: 1500, ease: 'Sine.easeInOut', onUpdate: () => { me.aim = base + Math.sin(look.v * Math.PI * 2) * 0.9; } });
      await Promise.race([this.camGlide(me.x, me.y, 1.25, 1100), shot(1100)]);
      if (!skipped) { push(1.25, 1.12, 600); await shot(550); }
    }
    this.tweens.killTweensOf(cam);
    cam.setZoom(1);
    cam.startFollow(me, true, 0.12, 0.12);
    cin.tweens.add({ targets: card, alpha: 0, duration: 300, onComplete: () => cin.clearCaptions() });
    await this.letterbox(false, 350);
    this.hudVisible(true);
  }

  /** A puff of dust at someone's feet. */
  private dustPuff(x: number, y: number): void {
    for (let i = 0; i < 7; i++) {
      const d = this.add.rectangle(x + (Math.random() - 0.5) * 8, y, 2, 2, 0xb8a888, 0.8).setDepth(y + 1);
      this.tweens.add({ targets: d, x: d.x + (Math.random() - 0.5) * 22, y: y - 3 - Math.random() * 6, alpha: 0, duration: 500 + Math.random() * 300, ease: 'Quad.easeOut', onComplete: () => d.destroy() });
    }
  }

  /** A glint off the end of a raised gun. */
  private glint(a: Actor): void {
    const x = a.gun.x + Math.cos(a.aim) * a.gun.displayWidth * 0.6;
    const y = a.gun.y + Math.sin(a.aim) * a.gun.displayWidth * 0.6;
    const g = this.add.graphics({ x, y }).setDepth(DARK_DEPTH + 3).setBlendMode(Phaser.BlendModes.ADD);
    g.fillStyle(0xfff6d0, 1).fillRect(-4, -0.5, 8, 1).fillRect(-0.5, -4, 1, 8).fillRect(-1, -1, 2, 2);
    g.setScale(0.2);
    this.tweens.add({ targets: g, scale: 1, duration: 140, yoyo: true, hold: 120, onComplete: () => g.destroy() });
  }

  /** A fight breaks out: freeze, zoom in on the two sides, a taunt and a comeback, then go. */
  private async playStandoff(foe: Actor): Promise<void> {
    this.standoffAt = this.time.now;
    this.inCutscene = true;
    this.hudVisible(false);
    const cam = this.cameras.main;
    const me = this.active;
    const faction = foe.faction as 'cop' | 'ferro' | 'outfit' | 'fed';
    const who = STANDOFF[faction] ?? STANDOFF.ferro;
    audio.punch();
    cam.flash(120, 255, 240, 220);
    cam.stopFollow();
    // Both guns start pointing at the floor and come up slowly: theirs during the taunt, yours during the answer.
    const toFoe = Phaser.Math.Angle.Between(me.x, me.y, foe.x, foe.y);
    const toMe = Phaser.Math.Angle.Between(foe.x, foe.y, me.x, me.y);
    const lowered = (ang: number): number => (Math.cos(ang) >= 0 ? 1.25 : Math.PI - 1.25);
    const raise = (a: Actor, to: number, ms: number): void => {
      const from = lowered(to);
      const d = Phaser.Math.Angle.Wrap(to - from);
      a.aim = from;
      const o = { v: 0 };
      this.tweens.add({ targets: o, v: 1, duration: ms, ease: 'Sine.easeInOut', onUpdate: () => { a.aim = from + d * o.v; } });
    };
    me.aim = lowered(toFoe);
    foe.aim = lowered(toMe);
    // close on them: a tilted frame, pushing in, the heart going
    const closeUp = (a: Actor, tilt: number, ms: number): void => {
      this.tweens.killTweensOf(cam);
      cam.setRotation(tilt).setZoom(2.3).centerOn(a.x, a.y);
      this.tweens.add({ targets: cam, zoom: 2.7, duration: ms, ease: 'Sine.easeIn' });
      audio.heartbeat();
      this.time.delayedCall(Math.min(700, ms / 2), () => audio.heartbeat());
      this.dustPuff(a.x, a.feetY);
    };
    closeUp(foe, -0.05, 1700);
    await this.letterbox(true, 160);
    const cin = this.cinema;
    const name = cin.caption(-1, 8, who.name, 0xd8343a, 2);
    const say = (speaker: string, text: string, color: number): Txt => { audio.chatter(speaker, text); return cin.caption(-1, HEIGHT - 19, `${speakerInfo(speaker).name}: ${text}`, color); };
    const taunt = say(who.speaker, Phaser.Utils.Array.GetRandom(who.lines), 0xe8dcc0);
    raise(foe, toMe, 1500);
    this.time.delayedCall(1450, () => this.glint(foe));
    await this.skippableWait(1600);
    taunt.destroy();
    // cut: close on you, tilted the other way
    closeUp(me, 0.05, 1400);
    const meId = me.charId ?? 'dez';
    const back = say(meId.toUpperCase(), Phaser.Utils.Array.GetRandom(COMEBACKS[meId] ?? COMEBACKS.dez), 0xffb347);
    raise(me, toFoe, 1200);
    this.time.delayedCall(1150, () => this.glint(me));
    await this.skippableWait(1300);
    back.destroy();
    name.destroy();
    cin.clearCaptions();
    // cut: both of them; they shoot first, and it goes past you
    const fit = Math.min(WIDTH * 0.7 / Math.max(1, Math.abs(me.x - foe.x)), (HEIGHT - 80) / Math.max(1, Math.abs(me.y - foe.y) + 40));
    this.tweens.killTweensOf(cam);
    cam.setRotation(0);
    this.cinema.speedLines(220);
    cam.setZoom(Phaser.Math.Clamp(fit, 1, 1.6)).centerOn((me.x + foe.x) / 2, (me.y + foe.y) / 2 + 4);
    foe.aim = toMe;
    me.aim = toFoe;
    const w = foe.weapons[foe.weaponIndex];
    if (w && !w.def.melee) {
      await this.skippableWait(350);
      this.fire(foe, w, toMe + (Math.random() < 0.5 ? -0.2 : 0.2), 0);
      cam.flash(60, 255, 250, 230);
      cam.shake(180, 0.008);
    }
    await this.skippableWait(450);
    await Promise.all([this.camGlide(me.x, me.y, 1, 220, 'Quad.easeIn'), this.letterbox(false, 220)]);
    cam.setZoom(1).setRotation(0);
    cam.startFollow(me, true, 0.12, 0.12);
    this.hudVisible(true);
    this.inCutscene = false;
  }

  // ---------- free roam ----------
  /** A police officer joining the chase in free roam (tile coordinates). */
  spawnCityEnemy(type: string, tx: number, ty: number, group = 'citycops'): Actor | undefined {
    this.spawnEnemy({ type, x: tx, y: ty, alert: true, group });
    return this.enemies[this.enemies.length - 1];
  }

  /** Take someone out of the scene entirely (cops giving up the chase). */
  removeEnemy(e: Actor): void {
    this.enemies = this.enemies.filter((o) => o !== e);
    e.gun.destroy();
    e.gun2.destroy();
    e.setIcon(null);
    e.destroy();
  }

  arrestOnSight(): boolean { return !!this.city; }

  setAmbient(v: number): void { this.lighting?.setAmbient(v); }

  wantedLevel(): number { return this.city?.wanted ?? 0; }

  /** Story drives: the others in the car climb out beside you (and fight with you). */
  ridersOut(x: number, y: number): void {
    this.party.forEach((c, i) => {
      if (c === this.active || c.joined || !c.alive || c.getData('rider') !== true) return;
      c.joined = true;
      c.setPosition(x + (i % 2 ? 22 : -22), y + 6).setVisible(true).setActive(true);
      (c.body as Phaser.Physics.Arcade.Body).enable = true;
    });
  }

  /** ...and back in when you take a car again. */
  ridersIn(): void {
    for (const c of this.party) {
      if (c === this.active || c.getData('rider') !== true || !c.joined) continue;
      c.joined = false;
      c.setVisible(false).setActive(false);
      c.gun.setVisible(false);
      c.gun2.setVisible(false);
      (c.body as Phaser.Physics.Arcade.Body).enable = false;
    }
  }

  /** Under a roof: a wood, carpet or tiled floor, or inside one of the city's rooms. */
  isIndoors(): boolean {
    if (this.city?.inside) return true;
    if (this.city?.driving) return false;
    const a = this.active;
    if (!a || !this.layer?.layer) return false; // the map is gone once the mission has shut down
    const k = this.layer.getTileAtWorldXY(a.x, a.y + 14)?.index;
    return k === 4 || k === 6 || k === 7;
  }

  /** A scripted walk is moving the player: leave their velocity alone. */
  scripted = false;

  /** Got there: letterbox, the camera finds the place, the lead walks up to it, the name comes up, fade. */
  async arrivalScene(dest: Destination, title: string): Promise<void> {
    this.inCutscene = true;
    this.scripted = true;
    this.hudVisible(false);
    const cine = this.scene.get('Cinema') as CinemaScene;
    void cine.bars(true, 500);
    const cam = this.cameras.main;
    const a = this.active;
    const body = a.body as Phaser.Physics.Arcade.Body;
    const tx = dest.to[0] * TILE + TILE / 2;
    const ty = dest.to[1] * TILE + TILE / 2 - 10;
    cam.stopFollow();
    cam.pan((a.x + tx) / 2, (a.y + ty) / 2 - 10, 900, 'Sine.easeInOut');
    cam.zoomTo(dest.kind === 'pier' ? 1.25 : 1.5, 900, 'Sine.easeInOut');
    // walk there, around anything in the way
    const feet = a.y + 10;
    const tiles = findPath(this.cols, this.rows, (x, y) => this.navPassable(x, y), { x: Math.floor(a.x / TILE), y: Math.floor(feet / TILE) }, { x: dest.to[0], y: dest.to[1] });
    const path = (tiles ?? [{ x: dest.to[0], y: dest.to[1] }]).map((t) => ({ x: t.x * TILE + TILE / 2, y: t.y * TILE + TILE / 2 - 10 }));
    const t0 = this.time.now;
    for (const p of path) {
      await new Promise<void>((done) => {
        const ev = this.time.addEvent({ delay: 16, loop: true, callback: () => {
          const d = Phaser.Math.Distance.Between(a.x, a.y, p.x, p.y);
          if (d < 4 || this.time.now - t0 > 6000) { ev.remove(); body.setVelocity(0, 0); done(); return; }
          const ang = Phaser.Math.Angle.Between(a.x, a.y, p.x, p.y);
          body.setVelocity(Math.cos(ang) * 70, Math.sin(ang) * 70);
          a.aim = ang;
          a.face = Math.abs(Math.cos(ang)) > 0.6 ? (Math.cos(ang) < 0 ? 'left' : 'right') : Math.sin(ang) < 0 ? 'back' : 'front';
        } });
      });
    }
    body.setVelocity(0, 0);
    a.face = dest.kind === 'pier' ? 'front' : 'back';
    if (dest.kind === 'pier') {
      // look out over the water
      cam.pan(tx, ty + 40, 1400, 'Sine.easeInOut');
      cam.zoomTo(1.1, 1400, 'Sine.easeInOut');
    } else {
      cam.pan(tx, ty - 8, 700, 'Sine.easeInOut');
      cam.zoomTo(1.9, 700, 'Sine.easeInOut');
      if (dest.kind === 'door') audio.unlock();
    }
    if (title) {
      const cap = cine.typeCaption(WIDTH / 2, HEIGHT - 26, title.toUpperCase(), 0xf0e0b0, 2, 45);
      cine.time.delayedCall(3600, () => cap.active && cap.destroy());
    }
    await new Promise<void>((r) => this.time.delayedCall(dest.kind === 'pier' ? 2200 : 1500, () => r()));
    if (dest.kind === 'door') this.tweens.add({ targets: a, alpha: 0, y: a.y - 6, duration: 400 });
    cam.fadeOut(700);
    await new Promise<void>((r) => cam.once('camerafadeoutcomplete', () => r()));
    void cine.bars(false, 0);
    this.scripted = false;
  }

  /** Why the scene failed, for the playtest bots. */
  failMsg = '';

  /** The chase caught you. */
  failDrive(msg: string): void {
    if (this.failed) return;
    this.failed = true;
    this.failMsg = msg;
    this.physics.pause();
    this.hud.showFail(msg);
  }

  /** Walked into the job's marker: fade out and start the mission. */
  startMissionFromCity(id: string): void {
    this.inCutscene = true;
    this.cameras.main.fadeOut(600);
    this.cameras.main.once('camerafadeoutcomplete', () => session.enterMission(this, id));
  }

  private nearestCrew(from: Actor): Actor | null {
    let best: Actor | null = null;
    let bd = Infinity;
    for (const c of this.crew()) {
      const d = Phaser.Math.Distance.Between(from.x, from.y, c.x, c.y);
      if (d < bd) { bd = d; best = c; }
    }
    return best;
  }

  meleeAttack(a: Actor, w: WeaponState): void {
    a.punchUntil = this.time.now + PUNCH_MS;
    a.punchHand ^= 1;
    audio.whoosh();
    // The blow lands when the arm is fully out, not on the click.
    this.time.delayedCall(PUNCH_HIT_MS, () => { if (a.alive && a.active) this.landBlow(a, w); });
  }

  private landBlow(a: Actor, w: WeaponState): void {
    const range = (w.def.range ?? 30) + 14;
    const isCrew = a.faction === 'crew';
    const pool = isCrew ? this.enemies.filter((e) => e.alive && !['down', 'fled', 'dead'].includes(e.state)) : this.crew();
    if (isCrew && this.city) pool.push(...this.city.meleeTargets());
    let best: Actor | null = null;
    let bd = Infinity;
    for (const t of pool) {
      const d = Phaser.Math.Distance.Between(a.x, a.y, t.x, t.y);
      const diff = Math.abs(Phaser.Math.Angle.Wrap(Phaser.Math.Angle.Between(a.x, a.y, t.x, t.y) - a.aim));
      if (d < range && diff < 1.2 && d < bd) { bd = d; best = t; }
    }
    if (best && this.city?.isPed(best)) {
      audio.punch();
      this.impact((a.x + best.x) / 2, (a.y + best.y) / 2 + 6, w.id === 'brassKnuckles');
      this.city.hitPed(best, w.def.damage, a);
      const ang = Phaser.Math.Angle.Between(a.x, a.y, best.x, best.y);
      if (best.alive) (best.body as Phaser.Physics.Arcade.Body).setVelocity(Math.cos(ang) * 160, Math.sin(ang) * 160);
      return;
    }
    for (const c of this.crates) {
      if (c.img.active && Phaser.Math.Distance.Between(a.x, a.y + 8, c.img.x, c.img.y) < range) this.damageCrate(c, w.def.damage * 0.5);
    }
    if (!best) return;
    audio.punch();
    const brass = w.id === 'brassKnuckles';
    this.impact((a.x + best.x) / 2, (a.y + best.y) / 2 + 6, brass);
    if (isCrew && !best.aware && (w.def.takedown || a.charId === 'julian') && best.state !== 'surrender') {
      this.knockOut(best);
      return;
    }
    const kb = w.def.knockback ?? 100;
    const ang = Phaser.Math.Angle.Between(a.x, a.y, best.x, best.y);
    this.damage(best, w.def.damage, a.x, a.y, a);
    if (best.alive && best.body) {
      (best.body as Phaser.Physics.Arcade.Body).setVelocity(Math.cos(ang) * kb, Math.sin(ang) * kb);
      best.stunnedUntil = this.time.now + 260;
    }
  }

  /** A punch connecting: a starburst at the point of contact, a tiny hit-stop and a shake. */
  private impact(x: number, y: number, brass: boolean): void {
    const g = this.add.graphics().setDepth(DARK_DEPTH + 3).setPosition(x, y);
    const color = brass ? 0xffd860 : 0xfff4dc;
    g.fillStyle(color, 1);
    for (let k = 0; k < 8; k++) {
      const ang = (k / 8) * Math.PI * 2 + 0.2;
      const len = k % 2 ? 5 : 9;
      g.fillTriangle(Math.cos(ang) * len, Math.sin(ang) * len, Math.cos(ang + 0.5) * 2, Math.sin(ang + 0.5) * 2, Math.cos(ang - 0.5) * 2, Math.sin(ang - 0.5) * 2);
    }
    g.fillStyle(0xffffff, 1).fillCircle(0, 0, 2.5);
    g.setScale(0.5);
    this.tweens.add({ targets: g, scale: 1.3, alpha: 0, duration: 170, ease: 'Quad.out', onComplete: () => g.destroy() });
    this.cameras.main.shake(70, brass ? 0.005 : 0.003);
    // hit-stop: freeze the world for a beat so the blow reads
    this.physics.world.pause();
    this.time.delayedCall(45, () => this.physics.world.resume());
  }

  private knockOut(e: Actor, by?: Actor): void {
    e.state = 'down';
    e.aware = false;
    (e.body as Phaser.Physics.Arcade.Body).setVelocity(0, 0).enable = false;
    e.setRotation(Math.PI / 2).setTint(0x8a8a8a);
    e.setIcon('zz', 0x9a9a9a);
    const who = by?.charId ?? 'julian';
    const lines: Record<string, string[]> = {
      julian: ['Sleep it off.', 'Shh.', 'Nothing personal.'],
      dez: ['Night night.', 'Stay down.', "That's for Brick Row."],
      mo: ['Sorry, pal.', 'Down you go.', 'Shoulda stayed home.'],
    };
    this.hud?.bark(who.toUpperCase(), Phaser.Utils.Array.GetRandom(lines[who] ?? lines.julian));
  }

  private inCover(target: Actor, fx: number, fy: number): boolean {
    const toShooter = Phaser.Math.Angle.Between(target.x, target.y + 8, fx, fy);
    const check = (x: number, y: number, reach: number): boolean =>
      Phaser.Math.Distance.Between(target.x, target.y + 8, x, y) < reach &&
      Math.abs(Phaser.Math.Angle.Wrap(Phaser.Math.Angle.Between(target.x, target.y + 8, x, y) - toShooter)) < 0.9;
    const wall = !this.los(target.x, target.y + 8, target.x + Math.cos(toShooter) * 22, target.y + 8 + Math.sin(toShooter) * 22);
    return wall || this.crates.some((c) => c.img.active && check(c.img.x, c.img.y, 42)) ||
      this.vehicles.some((v) => v.shown && check(v.img.x, v.img.y, v.img.width / 2 + 26));
  }

  /** Is there something to crouch behind right here (a wall, a crate or a car within reach)? */
  private coverNear(a: Actor): boolean {
    for (let i = 0; i < 8; i++) {
      const ang = (i / 8) * Math.PI * 2;
      if (!this.los(a.x, a.y + 8, a.x + Math.cos(ang) * 20, a.y + 8 + Math.sin(ang) * 20)) return true;
    }
    return this.crates.some((c) => c.img.active && Phaser.Math.Distance.Between(a.x, a.y + 8, c.img.x, c.img.y) < 40) ||
      this.vehicles.some((v) => v.shown && Phaser.Math.Distance.Between(a.x, a.y + 8, v.img.x, v.img.y) < v.img.width / 2 + 24);
  }

  /** Every shot dirties the gun; past a few hundred rounds it can jam. A cleaning kit (pawnshop) resets them all. */
  private wearGun(w: WeaponState): void {
    if (w.melee) return;
    const items = session.state.items;
    const key = `wear_${w.id}`;
    const n = (items[key] ?? 0) + 1;
    items[key] = n;
    if (Math.random() < Math.min(0.03, Math.max(0, (n - 300) / 30000))) {
      w.jammed = true;
      audio.empty();
      this.hud.toast(`Jammed! ${settings.keys.reload} to clear it - a cleaning kit would help`);
    }
  }

  /** Z: crouch behind whatever's close, or stand back up. */
  toggleCover(): void {
    if (!this.controllable() || this.city?.driving) return;
    const a = this.active;
    if (a.crouched) { a.crouched = false; a.setIcon(null); return; }
    if (!this.coverNear(a)) { this.hud.toast('Nothing to get behind here.'); return; }
    a.crouched = true;
    (a.body as Phaser.Physics.Arcade.Body).setVelocity(0, 0);
    audio.click();
    this.hud.toast('In cover - move to break it');
  }

  /**
   * T: an enemy who hasn't seen you, or has his back to you, gets put to sleep. One who's looking
   * at you gets grabbed as a human shield: his friends won't shoot through him. T again shoves him off.
   */
  takedown(): void {
    if (!this.controllable() || this.city?.driving) return;
    const a = this.active;
    const now = this.time.now;
    if (a.shield) { this.releaseShield(a, true); return; }
    const e = this.enemies
      .filter((o) => o.alive && !['down', 'dead', 'fled', 'held', 'surrender'].includes(o.state) && Phaser.Math.Distance.Between(a.x, a.y, o.x, o.y) < 28)
      .sort((p, q) => Phaser.Math.Distance.Between(a.x, a.y, p.x, p.y) - Phaser.Math.Distance.Between(a.x, a.y, q.x, q.y))[0];
    if (!e) { this.hud.toast('Get right up close.'); return; }
    a.crouched = false;
    const fromBehind = Math.abs(Phaser.Math.Angle.Wrap(Phaser.Math.Angle.Between(e.x, e.y, a.x, a.y) - e.aim)) > 1.9;
    if (!e.aware || fromBehind) {
      audio.punch();
      this.impact((a.x + e.x) / 2, (a.y + e.y) / 2 + 6, false);
      this.knockOut(e, a);
      return;
    }
    a.shield = e;
    a.shieldUntil = now + 7000;
    e.state = 'held';
    (e.body as Phaser.Physics.Arcade.Body).setVelocity(0, 0).enable = false;
    e.setIcon('!!', 0xd8343a);
    audio.punch();
    this.hud.toast('Human shield - T to shove him off');
    this.hud.bark(a.charId === 'mo' ? 'MO' : a.charId === 'dez' ? 'DEZ' : 'JULIAN', Phaser.Utils.Array.GetRandom(['Nobody move!', 'Back off or he gets it!', 'Easy... easy.']));
  }

  private releaseShield(a: Actor, shove: boolean): void {
    const e = a.shield;
    a.shield = null;
    if (!e || !e.alive) return;
    e.setIcon(null);
    e.state = 'combat';
    (e.body as Phaser.Physics.Arcade.Body).enable = true;
    e.stunnedUntil = this.time.now + (shove ? 1400 : 300);
    if (shove) (e.body as Phaser.Physics.Arcade.Body).setVelocity(Math.cos(a.aim) * 240, Math.sin(a.aim) * 240);
  }

  /** The held man stays in front of you, where you aim. */
  private updateShield(a: Actor, time: number): void {
    const e = a.shield;
    if (!e) return;
    if (!e.alive || !a.alive || time > a.shieldUntil) { this.releaseShield(a, false); return; }
    e.setPosition(a.x + Math.cos(a.aim) * 13, a.y + Math.sin(a.aim) * 10 - 1);
    e.aim = a.aim;
    e.setDepth(Math.sin(a.aim) > 0 ? a.depth + 1 : a.depth - 1);
  }

  damage(t: Actor, amount: number, fx: number, fy: number, src: Actor | null): void {
    if (!t.alive || this.failed) return;
    const now = this.time.now;
    if (t.faction === 'crew') {
      if (this.inCutscene || this.completing) return;
      amount *= session.damageTakenMul();
      if (now < this.comboGuardUntil) amount *= 0.35;
      if (now < t.slideUntil) amount *= 0.5;
      if (t !== this.active) amount *= 0.4; // AI-controlled companions are a little sturdier
    } else {
      if (t.state === 'surrender' && src?.faction === 'crew') { this.killEnemy(t, true); return; }
      amount *= session.damageDealtMul();
      if (src?.faction === 'crew' && now < this.comboDmgUntil) amount *= 2;
    }
    // a human shield in the way takes it instead
    if (t.shield?.alive && src && src !== t.shield && Math.abs(Phaser.Math.Angle.Wrap(Phaser.Math.Angle.Between(t.x, t.y, fx, fy) - t.aim)) < 1.1) {
      this.damage(t.shield, amount, fx, fy, src);
      return;
    }
    const covered = this.inCover(t, fx, fy) && now > t.stunnedUntil;
    if (t.crouched && !src?.weapon?.melee) amount *= covered ? 0.2 : 0.65;
    else if (covered) amount *= 0.5;
    t.hp -= amount;
    if (t.faction === 'crew') this.hurt += Math.max(0, amount);
    t.hurtUntil = now + 70;
    t.hitAt = now;
    if (src) t.lastAttacker = src;
    this.blood(t.x, t.y + 6, 3);
    if (t.faction === 'crew') {
      audio.hurt();
      if (t === this.active) this.cameras.main.shake(90, 0.006);
      if (t.hp <= 0) { t.hp = 0; this.crewDown(t); }
      return;
    }
    if (!t.aware && src) this.alert(t, src);
    if (t.faction === 'cop' && src?.faction === 'crew') this.city?.copHurt();
    if (t.hp <= 0) {
      // the killer gets blood on them: more for melee and point-blank kills
      if (src?.faction === 'crew') {
        const close = Phaser.Math.Distance.Between(src.x, src.y, t.x, t.y) < 70 || !!src.weapon?.melee;
        src.addBlood(close ? 2 : 1);
      }
      this.city?.onEnemyKilled(t, src);
      this.killEnemy(t, false);
      return;
    }
    this.maybeSurrender(t);
  }

  private maybeSurrender(e: Actor): void {
    if (!e.alive || e.state === 'surrender' || e.hp > e.maxHp * 0.5 || !this.m.surrender) return;
    const others = this.enemies.filter((o) => o !== e && o.hostile).length;
    const pending = this.spawnQueue.some((q) => !q.done && q.at > 0);
    const crewN = this.crew().length;
    if (pending) return;
    const chance = others === 0 ? 0.75 : others + 1 < crewN ? 0.35 : 0;
    if (Math.random() >= chance) return;
    e.state = 'surrender';
    (e.body as Phaser.Physics.Arcade.Body).setVelocity(0, 0);
    e.setIcon('HANDS UP', 0xf0f0f0);
    session.setFlag('SOMEONE_SURRENDERED');
    audio.click();
  }

  private killEnemy(e: Actor, executed: boolean): void {
    e.hp = 0;
    e.state = 'dead';
    e.setIcon(null);
    (e.body as Phaser.Physics.Arcade.Body).setVelocity(0, 0).enable = false;
    e.anims.stop();
    e.setFrame(0).setRotation(Math.random() < 0.5 ? Math.PI / 2 : -Math.PI / 2).setTint(0x6a5a5a);
    e.setDepth(e.feetY - 20);
    this.blood(e.x, e.y + 10, 8);
    this.add.image(e.x, e.y + 14, 'blood').setScale(2.5).setDepth(-50).setAlpha(0.9);
    if (executed) {
      session.apply(this.m.surrender?.execute);
      this.hud?.bark('MO', '...he had his hands up, Dez.');
    }
  }

  private spare(e: Actor): void {
    session.apply(this.m.surrender?.spare);
    e.state = 'fled';
    e.setIcon(null);
    (e.body as Phaser.Physics.Arcade.Body).enable = false;
    this.hud?.bark(this.active.charId === 'mo' ? 'MO' : 'DEZ', this.active.charId === 'mo' ? 'Go on. Beat it. Go home.' : 'Walk away. Keep walking.');
    this.tweens.add({ targets: e, alpha: 0, x: e.x + 60, duration: 900, onComplete: () => e.setVisible(false) });
  }

  /** A companion at 0 HP is downed and bleeds out unless helped up; the active character dying fails the scene. */
  private crewDown(c: Actor): void {
    (c.body as Phaser.Physics.Arcade.Body).setVelocity(0, 0);
    this.blood(c.x, c.y + 10, 10);
    const name = PLAYABLE[c.charId!].name;
    if (this.crew().length === 0) {
      c.state = 'dead';
      c.setRotation(Math.PI / 2).setTint(0x7a5a5a);
      this.fail(`${name.toUpperCase()} IS DEAD`);
      return;
    }
    c.state = 'down';
    this.downs++;
    c.downUntil = this.time.now + 30000;
    c.setRotation(Math.PI / 2);
    c.setIcon('HELP', 0xd8343a);
    if (c === this.active) this.setActiveChar(this.crew()[0]);
    this.hud.bark(c.charId === 'mo' ? 'MO' : c.charId === 'dez' ? 'DEZ' : 'JULIAN', c.charId === 'mo' ? "I'm hit! Dez — I'm hit bad!" : "I'm down... get me up...");
  }

  /** Revive a downed brother. Only a revive the player does counts toward CREW_TRUST. */
  private reviveCrew(c: Actor, by: Actor = this.active): void {
    c.state = 'idle';
    c.hp = Math.round(c.maxHp * 0.35);
    c.downUntil = 0;
    c.setRotation(0).setIcon(null);
    audio.pickup();
    if (by === this.active) session.apply({ meters: { CREW_TRUST: 2 } });
    this.hud.bark(PLAYABLE[by.charId!].short, Phaser.Utils.Array.GetRandom(['Up. Nobody stays behind.', 'On your feet. We leave together.', 'I got you. Move.']));
  }

  downedCrew(): Actor[] {
    return this.party.filter((c) => c.joined && c.state === 'down');
  }

  private fail(msg: string): void {
    if (this.city) { this.city.wasted(msg); return; }
    if (this.failed) return;
    this.failed = true;
    this.failMsg = msg;
    this.physics.pause();
    this.enemyTime = 1;
    this.hud.showFail(msg);
  }

  blood(x: number, y: number, n: number): void {
    for (let i = 0; i < n; i++) {
      const p = this.add.rectangle(x, y, 2, 2, 0x9a1b1b).setDepth(DARK_DEPTH - 3);
      this.tweens.add({ targets: p, x: x + Phaser.Math.Between(-16, 16), y: y + Phaser.Math.Between(-10, 14), alpha: 0, duration: 400, onComplete: () => p.destroy() });
    }
  }

  private damageCrate(c: Crate, dmg: number): void {
    c.hp -= dmg;
    c.img.setTint(0xffffff);
    this.time.delayedCall(40, () => c.img.active && c.img.clearTint());
    if (c.hp > 0) return;
    const x = c.img.x;
    const y = c.img.y;
    c.img.destroy();
    this.add.image(x, y + 10, 'crate_broken').setDepth(-40);
    for (let i = 0; i < 6; i++) {
      const s = this.add.rectangle(x, y, 3, 2, 0x7a5a3a).setDepth(y);
      this.tweens.add({ targets: s, x: x + Phaser.Math.Between(-24, 24), y: y + Phaser.Math.Between(-10, 20), angle: 180, alpha: 0, duration: 500, onComplete: () => s.destroy() });
    }
    audio.punch();
  }

  killBullet(b: Phaser.GameObjects.GameObject): void {
    this.bulletInfo.delete(b);
    b.destroy();
  }

  private bulletVsCover(b: Phaser.Physics.Arcade.Image, cover: Phaser.Physics.Arcade.Image): void {
    const info = this.bulletInfo.get(b);
    if (!info) return;
    if (!cover.active || !cover.visible) return;
    // Shooting over your own cover is fine; low cover catches some rounds aimed past it.
    if (Phaser.Math.Distance.Between(info.sx, info.sy, cover.x, cover.y) < 44) return;
    const seen = b.getData('cv') as object | undefined;
    if (seen === cover) return;
    b.setData('cv', cover);
    if (Math.random() < 0.55) {
      const crate = this.crates.find((c) => c.img === cover);
      if (crate) this.damageCrate(crate, info.dmg);
      this.killBullet(b);
    }
  }

  private bulletVsActor(b: Phaser.Physics.Arcade.Image, t: Actor): void {
    const info = this.bulletInfo.get(b);
    if (!info || !t.alive || info.owner === t) return;
    if (info.crew === (t.faction === 'crew')) return;
    if (['down', 'dead', 'fled'].includes(t.state) && t.faction !== 'crew') return;
    this.killBullet(b);
    this.damage(t, info.dmg, info.sx, info.sy, info.owner);
  }

  /** M: the map of where you are, with what matters marked on it. */
  private async openMap(): Promise<void> {
    if (!this.controllable() || this.missionId === '__drive') return;
    const t = (v: number): number => Math.floor(v / TILE);
    const marks: MapMark[] = [];
    if (this.city) {
      const j = this.city.jobMarker();
      marks.push({ x: t(j.x), y: t(j.y), color: 0xd8343a, label: 'Next job', shape: 'star' });
      marks.push(...(this.city.extras?.mapMarks() ?? []));
    } else {
      for (const it of this.interacts) if (!it.used && !it.def.hidden && !it.def.pickup && checkCondition(session.state, it.def.if)) marks.push({ x: it.def.x, y: it.def.y, color: 0xffb347, label: 'Something to do', shape: 'star' });
      for (const c of this.party) if (c.joined && c !== this.active) marks.push({ x: t(c.x), y: t(c.y), color: 0x9fc27a, label: 'Crew' });
    }
    await this.openOverlay('Map', { title: this.city ? `Port Ashby - ${this.m.district}` : this.m.title, rows: this.m.map, you: [t(this.active.x), t(this.active.y)], marks });
  }

  // ================= player =================
  private controllable(): boolean {
    return !this.inCutscene && !this.completing && !this.failed && this.scene.isActive() && !this.scene.isActive('Dialogue');
  }

  setActiveChar(c: Actor): void {
    this.active = c;
    this.cameras.main.startFollow(c, true, 0.12, 0.12);
    // free roam plays the district's own tune; jobs play the character's theme
    const DISTRICT_THEMES: Record<string, string> = { 'The Docks': 'docks', 'Little Calabria': 'calabria', 'The Flats': 'flats', Lakeshore: 'lakeshore', 'Brick Row': 'blues' };
    const theme = this.missionId === '__city' ? DISTRICT_THEMES[this.m.district] ?? 'blues'
      : this.m.music && this.party.filter((p) => p.joined).length > 1 ? PLAYABLE[c.charId!].theme : this.m.music;
    audio.playTheme(theme ?? PLAYABLE[c.charId!].theme);
    this.holdProgress = 0;
  }

  private switchTo(id: CharacterId): void {
    if (!this.controllable()) return;
    const c = this.party.find((p) => p.charId === id && p.joined && p.alive);
    if (c && c !== this.active) { (this.active.body as Phaser.Physics.Arcade.Body).setVelocity(0, 0); this.setActiveChar(c); audio.click(); }
  }

  private cycleChar(): void {
    if (!this.controllable()) return;
    const list = this.party.filter((p) => p.joined && p.alive);
    if (list.length < 2) return;
    const i = list.indexOf(this.active);
    this.switchTo(list[(i + 1) % list.length].charId!);
  }

  private reload(): void {
    const jw = this.active?.weapon;
    if (jw?.jammed) {
      jw.jammed = false;
      jw.reloadUntil = this.time.now + 900;
      audio.reload();
      this.hud.toast('Cleared the jam');
      return;
    }
    if (!this.controllable()) return;
    const w = this.active.weapons[this.active.weaponIndex];
    if (w?.startReload(this.time.now)) audio.reload();
  }

  private useMedkit(): void {
    if (!this.controllable()) return;
    const a = this.active;
    if (this.medkits <= 0 || a.hp >= a.maxHp) { audio.empty(); return; }
    this.medkits--;
    a.hp = Math.min(a.maxHp, a.hp + 70);
    audio.pickup();
    this.hud.bark(PLAYABLE[a.charId!].short, 'Patched up. Barely.');
  }

  private useAbility(): void {
    if (!this.controllable()) return;
    const a = this.active;
    const now = this.time.now;
    const ab = PLAYABLE[a.charId!].ability;
    if (now < a.abilityReadyAt) { audio.empty(); return; }
    a.abilityReadyAt = now + ab.cooldown * 1000;
    // a brother close by with his own move ready joins in: a combo, and both go on cooldown
    const partner = this.party.find((c) => c !== a && c.joined && c.alive && c.state !== 'down' && now >= c.abilityReadyAt
      && Phaser.Math.Distance.Between(a.x, a.y, c.x, c.y) < 180);
    this.comboKO = false;
    if (partner) {
      partner.abilityReadyAt = now + PLAYABLE[partner.charId!].ability.cooldown * 1000;
      const pair = [a.charId, partner.charId].sort().join('+');
      const COMBOS: Record<string, [string, string, string]> = {
        'dez+mo': ['WRECKING CREW', "MO: I got your back, big man!", "DEZ: Keep 'em busy, kid!"],
        'julian+mo': ['CALLED SHOTS', 'JULIAN: Left, third table. Now.', "MO: Already on it, professor."],
        'dez+julian': ['READ AND RUSH', 'JULIAN: Two behind the bar, one at the door.', 'DEZ: Then stay behind me.'],
      };
      const [name, l1, l2] = COMBOS[pair] ?? ['TEAMWORK', '', ''];
      const line = a.charId === pair.split('+')[0] ? l2 : l1;
      this.hud.flashAbility(`COMBO: ${name}`);
      if (line) { const [sp, ...t] = line.split(': '); this.hud.bark(sp, t.join(': ')); }
      this.cameras.main.flash(120, 255, 230, 160);
      if (pair === 'dez+mo') {
        // the charge goes in under bullet time, and whoever it hits stays down
        this.comboKO = true;
        this.setEnemyTime(0.3);
        this.quickDrawUntil = now + 2500;
        audio.slowmo();
        // Mo started it: Dez wades in front of him and soaks it up while Mo shoots
        if (ab.id !== 'bullRush') this.comboGuardUntil = now + 3000;
      } else if (pair === 'julian+mo') {
        // he calls the targets, Mo puts them down: long bullet time, double damage
        this.revealUntil = now + 8000;
        this.setEnemyTime(0.25);
        this.quickDrawUntil = now + 4500;
        this.comboDmgUntil = now + 6000;
        audio.slowmo();
        return;
      } else if (pair === 'dez+julian') {
        // Julian reads the room, Dez stands in front of it
        this.revealUntil = now + 8000;
        this.comboGuardUntil = now + 6000;
        audio.ability();
      }
    } else this.hud.flashAbility(ab.name);
    if (ab.id === 'bullRush') {
      a.rushUntil = now + 450;
      this.rushHit.clear();
      (a.body as Phaser.Physics.Arcade.Body).setVelocity(Math.cos(a.aim) * 340, Math.sin(a.aim) * 340);
      this.cameras.main.shake(300, 0.008);
      audio.ability();
    } else if (ab.id === 'quickDraw') {
      this.setEnemyTime(0.25);
      this.quickDrawUntil = now + 3000;
      audio.slowmo();
    } else if (ab.id === 'readTheRoom') {
      this.revealUntil = now + 8000;
      audio.ability();
    }
  }

  private setEnemyTime(ts: number): void {
    this.enemyTime = ts;
    this.bullets.getChildren().forEach((b) => {
      const info = this.bulletInfo.get(b);
      if (info && !info.crew) (b as Phaser.Physics.Arcade.Image).setVelocity(info.vx * ts, info.vy * ts);
    });
  }

  private padDown(i: number): boolean {
    const pad = this.input.gamepad?.getPad(0);
    return !!pad && pad.isButtonDown(i);
  }

  private padPressed(i: number): boolean {
    const down = this.padDown(i);
    const was = this.prevPad[i] ?? false;
    this.prevPad[i] = down;
    return down && !was;
  }

  private pause(): void {
    if (this.failed || !this.scene.isActive() || this.scene.isActive('Dialogue')) return;
    this.scene.pause();
    this.scene.pause('Hud');
    this.scene.launch('Pause', { parent: 'Mission' });
    this.scene.bringToTop('Pause');
    this.scene.bringToTop('Debug');
  }

  private handleInput(time: number, dt: number): void {
    const a = this.active;
    const body = a.body as Phaser.Physics.Arcade.Body;
    const k = this.keys;
    const pad = this.input.gamepad?.getPad(0);
    // pad edge buttons
    if (this.padPressed(9)) return this.pause();
    if (this.padPressed(4)) this.cycleChar();
    if (this.padPressed(3)) this.useAbility();
    if (this.padPressed(2)) this.reload();
    if (this.padPressed(13)) this.useMedkit();
    if (this.padPressed(12)) a.cycleWeapon();
    if (this.padPressed(15)) this.throwMolotov();

    let mx = (k.D.isDown || k.RIGHT.isDown ? 1 : 0) - (k.A.isDown || k.LEFT.isDown ? 1 : 0);
    let my = (k.S.isDown || k.DOWN.isDown ? 1 : 0) - (k.W.isDown || k.UP.isDown ? 1 : 0);
    if (pad && Math.hypot(pad.leftStick.x, pad.leftStick.y) > 0.2) { mx = pad.leftStick.x; my = pad.leftStick.y; }
    const onTouch = touchEnabled();
    if (onTouch && Math.hypot(touch.move[0], touch.move[1]) > 0.15) { mx = touch.move[0]; my = touch.move[1]; }
    const len = Math.hypot(mx, my);
    if (len > 1) { mx /= len; my /= len; }
    if (a.crouched && len > 0.2) { a.crouched = false; }
    if (a.crouched) { mx = 0; my = 0; }
    this.updateShield(a, time);
    // A / D (or stick left/right) show the side view; W shows the back, S the front. The last one sticks.
    if (mx < -0.1) a.face = 'left';
    else if (mx > 0.1) a.face = 'right';
    else if (my < -0.1) a.face = 'back';
    else if (my > 0.1) a.face = 'front';
    else if (!a.face) a.face = 'front';

    // aim
    const cam = this.cameras.main;
    if (pad && Math.hypot(pad.rightStick.x, pad.rightStick.y) > 0.3) {
      a.aim = Math.atan2(pad.rightStick.y, pad.rightStick.x);
      this.hud.padAim = true;
    } else if (onTouch) {
      // the right stick aims; with it let go, you face where you walk
      if (touch.aim !== null) a.aim = touch.aim;
      else if (len > 0.2) a.aim = Math.atan2(my, mx);
      this.hud.padAim = true;
    } else {
      const p = this.input.activePointer;
      const wp = cam.getWorldPoint(p.x, p.y);
      a.aim = Phaser.Math.Angle.Between(a.x, a.y + 8, wp.x, wp.y);
      if (p.velocity.length() > 0) this.hud.padAim = false;
    }

    const def = PLAYABLE[a.charId!];
    if (time < a.rushUntil) {
      this.bullRushTick(a);
    } else if (time < a.slideUntil) {
      body.velocity.scale(0.97);
    } else {
      if (a.rushUntil && time >= a.rushUntil) { a.rushUntil = 0; body.setVelocity(0, 0); }
      const slidePressed = Phaser.Input.Keyboard.JustDown(k.SPACE) || this.padPressed(1);
      if (def.canSlide && slidePressed && len > 0.1 && time > a.slideReadyAt) {
        a.slideUntil = time + 380;
        a.slideReadyAt = time + 900;
        body.setVelocity(mx * def.speed * 2.6, my * def.speed * 2.6);
        audio.whoosh();
      } else {
        const sprint = k.SHIFT.isDown || (pad?.L2 ?? 0) > 0.3 || this.padDown(10);
        const sp = def.speed * (sprint && !a.shield ? def.sprintMul : 1) * (this.city?.carrying ? 0.65 : 1) * (a.shield ? 0.5 : 1);
        body.setVelocity(mx * sp, my * sp);
      }
    }

    // fire
    const p = this.input.activePointer;
    const fireDown = (onTouch ? touch.firing : p.leftButtonDown()) || (pad?.R2 ?? 0) > 0.3;
    const meleeDown = (!onTouch && p.rightButtonDown()) || Phaser.Input.Keyboard.JustDown(k.melee) || this.padPressed(5);
    const w = a.weapon;
    if (w && fireDown && time >= a.slideUntil) {
      const semi = !w.melee && !w.def.auto;
      if (!semi || !this.mouseWasDown) {
        const r = w.jammed ? 'jammed' : w.tryFire(time);
        if (r === 'jammed') { if (!this.mouseWasDown) { audio.empty(); this.hud.toast(`Jammed! ${settings.keys.reload} to clear it`); } }
        else if (r === 'ok') { this.fire(a, w, a.aim, 0); this.wearGun(w); }
        else if (r === 'empty' && !this.mouseWasDown) {
          // click on an empty gun: hear it, then the reload starts on its own (if there's a spare magazine)
          audio.empty();
          if (w.startReload(time)) audio.reload();
        }
      }
    }
    this.mouseWasDown = fireDown;
    if (meleeDown && a.melee) {
      if (a.melee.tryFire(time) === 'ok') this.meleeAttack(a, a.melee);
    }
    a.weapons.forEach((wp) => { if (wp.update(time)) audio.click(); });
    void dt;
  }

  /** Free roam: the list of every gun the crew has carried so far; pick one (or fists). */
  private async openArsenal(): Promise<void> {
    const a = this.active;
    // a job that starts you with no gun (the prison, a brawl) means no gun: you can't conjure one
    if (!this.city && !a.weapons.length) {
      this.hud.toast(this.missionId === 'prologue_prison' ? 'No guns in the joint.' : 'No gun on you for this one.');
      return;
    }
    // their own three guns, and nothing else
    const guns = a.charId ? PLAYABLE[a.charId].arsenal : a.weapons.map((w) => w.id);
    const current = a.holstered || !a.weapons.length ? null : a.weapons[a.weaponIndex].id;
    await this.openOverlay('Arsenal', {
      guns, current,
      onPick: (id: string | null) => {
        if (!id) { a.holstered = true; return; }
        if (!a.weapons.some((w) => w.id === id)) a.equip([id, ...a.weapons.map((w) => w.id)].slice(0, MAX_GUNS), a.melee?.id);
        a.weaponIndex = Math.max(0, a.weapons.findIndex((w) => w.id === id));
        a.holstered = false;
        this.hud.toast(`${a.weapons[a.weaponIndex].def.name} out`);
      },
    });
  }

  /** Put the gun away, or take it out. */
  toggleHolster(): void {
    const a = this.active;
    if (!a.weapons.length) return;
    a.holstered = !a.holstered;
    if (a.holstered) { audio.click(); this.hud.toast('Gun away'); } else { audio.reload(); this.hud.toast('Gun out'); this.city?.gunDrawn(a); }
  }

  private bullRushTick(a: Actor): void {
    for (const e of this.enemies) {
      if (!e.alive || this.rushHit.has(e) || ['down', 'dead', 'fled'].includes(e.state)) continue;
      if (Phaser.Math.Distance.Between(a.x, a.y, e.x, e.y) < 30) {
        this.rushHit.add(e);
        if (this.comboKO && e.alive && e.state !== 'held') { this.knockOut(e, a); audio.punch(); continue; }
        this.damage(e, 30, a.x, a.y, a);
        if (e.alive && e.body) {
          const ang = Phaser.Math.Angle.Between(a.x, a.y, e.x, e.y);
          (e.body as Phaser.Physics.Arcade.Body).setVelocity(Math.cos(ang) * 300, Math.sin(ang) * 300);
          e.stunnedUntil = this.time.now + 1600;
          e.moveTarget = null;
          e.nextDecision = this.time.now + 1800;
          this.coverOwner.forEach((owner, key) => { if (owner === e) this.coverOwner.delete(key); });
        }
        audio.punch();
      }
    }
    for (const c of this.crates) {
      if (c.img.active && Phaser.Math.Distance.Between(a.x, a.y + 10, c.img.x, c.img.y) < 34) this.damageCrate(c, 999);
    }
  }

  /**
   * Companion brain: hold a formation slot beside the leader, revive downed brothers when it is safe,
   * cover the leader by shooting whoever threatens them, use cover in a firefight, never shoot through
   * a friend, reload during lulls, and keep quiet in stealth until the alarm goes up.
   */
  private updateCompanions(time: number): void {
    const leader = this.active;
    const dt = this.game.loop.delta / 1000;
    const quiet = this.isQuiet();
    const others = this.crew().filter((c) => c !== leader);
    const hostiles = this.enemies.filter((e) => e.hostile && (!quiet || e.aware));
    others.forEach((c, slot) => {
      const body = c.body as Phaser.Physics.Arcade.Body;
      c.face = null; // AI brothers face where they aim
      c.weapons.forEach((w) => w.update(time));
      const w = c.weapons[c.weaponIndex];

      // --- revive a downed brother if nobody is shooting at the spot ---
      const down = this.downedCrew().find((dn) => !hostiles.some((e) => Phaser.Math.Distance.Between(e.x, e.y, dn.x, dn.y) < 150 && this.los(e.x, e.y + 8, dn.x, dn.centerY)));
      if (down && !this.inCutscene) {
        const near = Phaser.Math.Distance.Between(c.x, c.y, down.x, down.y) < 22;
        if (!near) { this.navTo(c, down.x, down.y, 1.2); c.reviveProgress = 0; }
        else {
          body.setVelocity(0, 0);
          c.aim = Phaser.Math.Angle.Between(c.x, c.y, down.x, down.y);
          c.reviveProgress += dt;
          if (c.reviveProgress >= 2.2) { c.reviveProgress = 0; this.reviveCrew(down, c); }
        }
        return;
      }
      c.reviveProgress = 0;

      // --- pick a target: whoever threatens the leader first, then the closest visible one ---
      let tgt: Actor | null = null;
      let bs = Infinity;
      for (const e of hostiles) {
        const d = Phaser.Math.Distance.Between(c.x, c.y, e.x, e.y);
        if (d > 300 || !this.los(c.x, c.y + 8, e.x, e.centerY)) continue;
        let score = d;
        if (e.target === leader) score *= 0.6;
        if (e.target === c) score *= 0.75;
        score *= 0.7 + 0.3 * (e.hp / e.maxHp);
        if (score < bs) { bs = score; tgt = e; }
      }

      // --- shoot (with a little lead), unless a brother is in the way ---
      if (tgt && w) {
        const tb = tgt.body as Phaser.Physics.Arcade.Body;
        const lead = Math.min(0.4, Phaser.Math.Distance.Between(c.x, c.y, tgt.x, tgt.y) / (w.def.speed ?? 400)) * 0.6;
        c.aim = Phaser.Math.Angle.Between(c.x, c.y + 8, tgt.x + tb.velocity.x * lead, tgt.centerY + tb.velocity.y * lead);
        if (time >= c.nextShotAt && !this.allyInLine(c, tgt.x, tgt.centerY)) {
          const r = w.tryFire(time, 1);
          if (r === 'ok') { this.fire(c, w, c.aim, 0.1); c.nextShotAt = time + w.def.fireRate * (w.def.auto ? 1.3 : 2.2); }
          else if (r === 'empty') w.startReload(time);
        }
      } else if (w && !w.melee && !w.reloading && w.mag < (w.def.magazine ?? 0) * 0.5 && !hostiles.some((e) => this.los(c.x, c.y + 8, e.x, e.centerY))) {
        w.startReload(time); // top up during a lull
      }

      if (this.inCutscene) { body.setVelocity(0, 0); return; }

      // --- move: cover near the leader in a fight, otherwise a formation slot behind them ---
      let gx: number;
      let gy: number;
      const threat = tgt ?? hostiles.find((e) => e.aware && Phaser.Math.Distance.Between(e.x, e.y, leader.x, leader.y) < 260) ?? null;
      const cover = threat ? this.companionCover(c, leader, threat) : null;
      if (cover) { gx = cover.x; gy = cover.y; }
      else {
        const back = leader.aim + Math.PI + (slot === 0 ? -0.75 : 0.75);
        gx = leader.x + Math.cos(back) * 34;
        gy = leader.y + Math.sin(back) * 30;
        if (!this.walkable(gx, gy)) { gx = leader.x; gy = leader.y; }
      }
      const dGoal = Phaser.Math.Distance.Between(c.x, c.y, gx, gy);
      const dLeader = Phaser.Math.Distance.Between(c.x, c.y, leader.x, leader.y);
      // hysteresis so they don't jitter on the spot
      if (dGoal > (c.following ? 8 : 26)) {
        c.following = true;
        this.navTo(c, gx, gy, dLeader > 180 ? 1.3 : 1);
        if (!tgt) c.aim = Math.atan2(body.velocity.y, body.velocity.x);
      } else {
        c.following = false;
        body.setVelocity(0, 0);
        if (!tgt && !threat) c.aim = leader.aim;
      }
    });
  }

  /** A spot behind a crate or car, close to the leader, that blocks the threat but keeps a line to shoot from. */
  private companionCover(c: Actor, leader: Actor, threat: Actor): Phaser.Math.Vector2 | null {
    let best: Phaser.Math.Vector2 | null = null;
    let bd = Infinity;
    const covers: Phaser.GameObjects.Image[] = [...this.crates.filter((k) => k.img.active).map((k) => k.img), ...this.vehicles.filter((v) => v.shown).map((v) => v.img)];
    for (const k of covers) {
      if (Phaser.Math.Distance.Between(leader.x, leader.y, k.x, k.y) > 140) continue;
      const a = Phaser.Math.Angle.Between(threat.x, threat.y, k.x, k.y);
      const r = k.width / 2 + 16;
      const p = new Phaser.Math.Vector2(k.x + Math.cos(a) * r, k.y - 8 + Math.sin(a) * r);
      if (!this.walkable(p.x, p.y)) continue;
      if ([...this.crew()].some((o) => o !== c && Phaser.Math.Distance.Between(o.x, o.y, p.x, p.y) < 18)) continue;
      const d = Phaser.Math.Distance.Between(c.x, c.y, p.x, p.y);
      if (d < bd) { bd = d; best = p; }
    }
    return best;
  }

  // ================= world logic =================
  private updateSpawns(time: number): void {
    for (const q of this.spawnQueue) {
      if (q.done) continue;
      if (!q.def.when) { q.done = true; this.spawnEnemy(q.def); continue; }
      if (!checkCondition(session.state, q.def.when)) continue;
      if (!q.at) q.at = time + (q.def.delay ?? 0);
      if (time >= q.at) { q.done = true; this.spawnEnemy(q.def); }
    }
    // Party members joining.
    for (const c of this.party) {
      const def = this.m.party.find((p) => p.id === c.charId)!;
      if (!c.joined && def.joinFlag && session.flag(def.joinFlag)) {
        c.joined = true;
        c.setVisible(true).setActive(true).setAlpha(0);
        (c.body as Phaser.Physics.Arcade.Body).enable = true;
        this.tweens.add({ targets: c, alpha: 1, duration: 400 });
      }
    }
    // Vehicles that appear on a flag.
    for (const v of this.vehicles) {
      const show = !v.def.showFlag || session.flag(v.def.showFlag);
      if (show !== v.shown) {
        v.shown = show;
        v.img.setVisible(show);
        (v.img.body as Phaser.Physics.Arcade.StaticBody).enable = show;
      }
    }
    // Cleared groups.
    const groups = new Set((this.m.enemies ?? []).map((d) => d.group ?? 'start'));
    for (const g of groups) {
      const flag = `CLEARED_${g}`;
      if (session.flag(flag)) continue;
      const allSpawned = this.spawnQueue.every((q) => (q.def.group ?? 'start') !== g || q.done);
      const members = this.enemies.filter((e) => e.group === g);
      if (allSpawned && members.length && members.every((e) => !e.hostile)) session.setFlag(flag);
    }
  }

  private updateBarks(time: number): void {
    for (const b of this.barkQueue) {
      if (b.done || !checkCondition(session.state, b.def.when)) continue;
      if (!b.at) b.at = time + (b.def.delay ?? 0);
      if (time >= b.at) { b.done = true; this.hud.bark(b.def.speaker, b.def.text); }
    }
  }

  private updateTriggers(): void {
    (this.m.triggers ?? []).forEach((t, i) => {
      if (t.once !== false && this.firedTriggers.has(i)) return;
      if (!checkCondition(session.state, t.if)) return;
      const inside = this.crew().some((c) => {
        const tx = Math.floor(c.x / TILE);
        const ty = Math.floor((c.y + 10) / TILE);
        return tx >= t.x && tx < t.x + t.w && ty >= t.y && ty < t.y + t.h;
      });
      if (!inside) return;
      this.firedTriggers.add(i);
      session.apply(t.effects);
      if (t.bark) this.hud.bark(t.bark.speaker, t.bark.text);
    });
  }

  currentObjective(): string {
    const down = this.downedCrew()[0];
    if (down) return `Help ${PLAYABLE[down.charId!].name.split(' ')[0]} up! (${Math.max(0, Math.ceil((down.downUntil - this.time.now) / 1000))}s)`;
    for (const o of this.m.objectives ?? []) {
      if (!session.flag(o.until) && checkCondition(session.state, o.if)) return o.text;
    }
    return '';
  }

  private openDoor(d: Door): void {
    d.open = true;
    d.unlocked = true;
    d.openedAt = this.time.now;
    (d.img.body as Phaser.Physics.Arcade.StaticBody).enable = false;
    d.img.setTexture('door_open').setDepth(-60); // the doorway stays drawn under whoever walks through
    this.blocked[d.def.y][d.def.x] = false;
    if (d.def.openFlag) session.setFlag(d.def.openFlag);
    audio.click();
  }

  /**
   * Doors swing shut on their own a few seconds after they're opened, once nobody is standing in the
   * doorway. A door that has been opened once stays unlocked, and the AI pushes it open as it walks up.
   */
  private updateDoors(time: number): void {
    const people = [...this.party.filter((p) => p.joined && p.visible), ...this.enemies, ...this.npcs].filter((a) => a.alive);
    for (const d of this.doors) {
      const dx = d.img.x;
      const dy = d.img.y + 10; // the door's own tile
      if (d.open) {
        if (time - (d.openedAt ?? 0) < DOOR_CLOSE_MS) continue;
        if (people.some((a) => Math.abs(a.x - dx) < 26 && Math.abs(a.y + 10 - dy) < 30)) { d.openedAt = time - DOOR_CLOSE_MS + 600; continue; }
        d.open = false;
        (d.img.body as Phaser.Physics.Arcade.StaticBody).enable = true;
        d.img.setTexture('door').setDepth(tileCenter(d.def.y) + 16);
        audio.click();
      } else if (d.unlocked) {
        const ai = people.find((a) => a !== this.active && Math.abs(a.x - dx) < 24 && Math.abs(a.y + 10 - dy) < 44);
        if (ai) this.openDoor(d);
      }
    }
  }

  private interactionCandidates(): Candidate[] {
    const a = this.active;
    const out: Candidate[] = [];
    const car = this.city?.nearCar();
    if (car) out.push({ key: car, label: 'Steal the car', hold: 0, x: car.img.x, y: car.img.y, run: () => this.city!.enterCar(car) });
    const fx = a.x;
    const fy = a.y + 10;
    const near = (x: number, y: number, r = 40): boolean => Phaser.Math.Distance.Between(fx, fy, x, y) < r;
    const door = this.city?.doorPrompt(fx, fy);
    if (door) out.push({ ...door, hold: 0 });
    const corner = this.city?.cornerPrompt(fx, fy);
    if (corner) out.push({ ...corner, hold: corner.hold ?? 0 });
    const pick = this.city?.pickPrompt(fx, fy);
    if (pick) out.push({ ...pick, hold: 0.7 });
    const bounty = this.city?.bountyPrompt(fx, fy);
    if (bounty) out.push({ ...bounty, hold: 0 });
    for (const n of this.npcs) {
      if (!n.dialogueId || (n.talkOnce && n.talked) || !near(n.x, n.y + 10, 52)) continue;
      const name = n.kind === 'MO' ? 'Mo' : n.kind === 'CLERK' ? 'the clerk' : n.kind === 'GUARD' ? 'Hollis' : n.kind;
      out.push({ key: n, label: `Talk to ${name}`, hold: 0, x: n.x, y: n.y, run: () => this.talk(n) });
    }
    for (const d of this.doors) {
      if (d.open || !near(d.img.x, d.img.y, 46)) continue;
      if (d.unlocked) {
        out.push({ key: d, label: 'Open door', hold: 0, x: d.img.x, y: d.img.y, run: () => this.openDoor(d) });
      } else if (d.def.lockpick) {
        const can = PLAYABLE[a.charId!].canLockpick;
        out.push({ key: d, label: can ? 'Pick the lock' : 'Locked', hold: can ? d.def.lockpick : 0, x: d.img.x, y: d.img.y,
          run: () => can ? this.openDoor(d) : this.hud.bark('NARRATOR', d.def.lockedText ?? 'Locked.') });
      } else if (d.def.requiresFlag && !session.flag(d.def.requiresFlag)) {
        out.push({ key: d, label: 'Door', hold: 0, x: d.img.x, y: d.img.y, run: () => this.hud.bark('GUARD', d.def.lockedText ?? 'Locked.') });
      } else {
        out.push({ key: d, label: 'Open door', hold: 0, x: d.img.x, y: d.img.y, run: () => this.openDoor(d) });
      }
    }
    for (const it of this.interacts) {
      const def = it.def;
      if (it.used || def.pickup || !checkCondition(session.state, def.if) || !near(it.img.x, it.img.y)) continue;
      if (def.only && def.only !== a.charId) {
        out.push({ key: it, label: `${def.label} (${PLAYABLE[def.only].name.split(' ')[0]} only)`, hold: 0, x: it.img.x, y: it.img.y, run: () => audio.empty() });
        continue;
      }
      out.push({ key: it, label: def.label ?? 'Use', hold: def.hold ?? 0, x: it.img.x, y: it.img.y, run: () => void this.useInteractable(it) });
    }
    for (const r of this.radios) {
      if (near(r.x, r.y)) out.push({ key: r, label: 'Listen to the radio', hold: 0, x: r.x, y: r.y, run: () => this.playRadio() });
    }
    for (const c of this.downedCrew()) {
      if (near(c.x, c.y + 10, 44)) out.push({ key: c, label: `Help ${PLAYABLE[c.charId!].name.split(' ')[0]} up`, hold: 2, x: c.x, y: c.y, run: () => this.reviveCrew(c) });
    }
    for (const e of this.enemies) {
      if (e.state === 'surrender' && near(e.x, e.y + 10)) out.push({ key: e, label: 'Let him run', hold: 0, x: e.x, y: e.y, run: () => this.spare(e) });
    }
    out.sort((p, q) => Phaser.Math.Distance.Between(fx, fy, p.x, p.y) - Phaser.Math.Distance.Between(fx, fy, q.x, q.y));
    return out;
  }

  private updateInteraction(time: number, dt: number): void {
    const a = this.active;
    for (const it of this.interacts) {
      if (it.used || !it.def.pickup) continue;
      if (Phaser.Math.Distance.Between(a.x, a.y + 10, it.img.x, it.img.y) < 22) {
        it.used = true;
        it.img.destroy();
        audio.pickup();
        if (it.def.pickup === 'medkit') { this.medkits++; this.hud.toast('+1 first-aid kit'); }
        else { a.weapons.forEach((w) => w.addMagazine()); this.hud.toast(a.weapons.length ? '+ammo' : 'Ammo (no gun to load)'); }
      }
    }
    const c = this.interactionCandidates()[0] ?? null;
    this.prompt = c;
    const eDown = this.keys.use.isDown || this.padDown(0);
    const ePressed = Phaser.Input.Keyboard.JustDown(this.keys.use) || this.padPressed(0);
    if (!c) { this.holdProgress = 0; this.holdKey = null; return; }
    if (c.hold > 0) {
      if (eDown && (this.holdKey === c.key || this.holdKey === null)) {
        this.holdKey = c.key;
        this.holdProgress += dt;
        if (Math.floor(time / 120) % 2 === 0) audio.lockTick();
        if (this.holdProgress >= c.hold) { this.holdProgress = 0; this.holdKey = null; c.run(); }
      } else { this.holdProgress = 0; this.holdKey = null; }
    } else if (ePressed) {
      c.run();
    }
  }

  private async useInteractable(it: Interact): Promise<void> {
    const def = it.def;
    if (def.once !== false) it.used = true;
    (this.active.body as Phaser.Physics.Arcade.Body).setVelocity(0, 0);
    if (def.dialogue) await runDialogue(this, getDialogue(def.dialogue));
    if (def.minigame) await this.openOverlay('Minigame', { id: def.minigame });
    if (def.shop) await this.openOverlay('Shop', {});
    session.apply(def.effects);
    if (def.bark) this.hud.bark(def.bark.speaker, def.bark.text);
    if (!def.dialogue && !def.minigame && !def.shop) audio.pickup();
    if (def.id === 'payroll') it.img.setVisible(false);
    if (def.id === 'alarm') it.img.setTint(0x555555);
  }

  /** Pause the mission and run an overlay scene (minigame, shop); resolves when it closes. */
  openOverlay(key: string, data: object): Promise<void> {
    return new Promise((resolve) => {
      this.scene.pause();
      this.scene.pause('Hud');
      // the crosshair is the HUD's, and the HUD is paused: show the real pointer for the board or the counter
      this.input.setDefaultCursor('default');
      this.scene.launch(key, { ...data, mode: 'overlay', parent: 'Mission', onDone: () => {
        this.input.setDefaultCursor('none');
        this.scene.resume();
        this.scene.resume('Hud');
        resolve();
      } });
      this.scene.bringToTop(key);
      this.scene.bringToTop('Debug');
    });
  }

  private async talk(n: Actor): Promise<void> {
    n.talked = true;
    (this.active.body as Phaser.Physics.Arcade.Body).setVelocity(0, 0);
    n.aim = Phaser.Math.Angle.Between(n.x, n.y, this.active.x, this.active.y);
    const me = this.active;
    const cam = this.cameras.main;
    void this.camGlide((n.x + me.x) / 2, (n.y + me.y) / 2 + 2, 1.35, 450);
    await runDialogue(this, getDialogue(n.dialogueId!));
    this.tweens.killTweensOf(cam);
    await this.camGlide(me.x, me.y, 1, 350);
    cam.startFollow(me, true, 0.12, 0.12);
  }

  private playRadio(): void {
    const lines = RADIO[this.m.radioDate ?? ''] ?? [];
    lines.forEach((l) => this.hud.bark(l.speaker, l.text));
  }

  // ================= completion & cutscene =================
  private async complete(): Promise<void> {
    this.completing = true;
    this.crew().forEach((c) => (c.body as Phaser.Physics.Arcade.Body).setVelocity(0, 0));
    this.setEnemyTime(1);
    await this.wait(600);
    const oc = this.m.onComplete;
    const pick = (list?: Pick[], single?: string): string | undefined =>
      list?.find((p) => checkCondition(session.state, p.if))?.id ?? single;
    const cut = pick(oc?.cutscenes, oc?.cutscene);
    const dlg = pick(oc?.dialogues, oc?.dialogue);
    if (cut) await this.runCutscene(cut);
    if (dlg) await runDialogue(this, getDialogue(dlg));
    if (!this.missionId.startsWith('__')) {
      const crew = this.party.filter((c) => c.joined);
      await showReport(this.cinema, {
        id: this.missionId, title: this.m.title, place: placeOf(this.m.title),
        ms: this.time.now - (this.jobStart || this.time.now),
        kills: this.enemies.filter((e) => e.state === 'dead').length,
        knockouts: this.enemies.filter((e) => e.state === 'down' || e.state === 'surrender').length,
        hurt: this.hurt, maxHp: crew.reduce((n, c) => n + c.maxHp, 0) || 100, downs: this.downs,
        quiet: this.m.stealth ? !session.flag(this.m.stealth.loudFlag) : undefined,
        enemies: (this.m.enemies ?? []).length,
      });
    }
    this.cameras.main.fadeOut(700);
    this.cameras.main.once('camerafadeoutcomplete', () => session.completeStep(this));
  }

  private wait(ms: number): Promise<void> {
    return new Promise((r) => this.time.delayedCall(ms, r));
  }

  async runCutscene(id: string): Promise<void> {
    const cs = CUTSCENES[id];
    this.inCutscene = true;
    const cam = this.cameras.main;
    this.cutActors = {};
    for (const c of this.party) if (c.joined) this.cutActors[c.charId!] = c;
    for (const n of this.npcs) if (n.npcId) this.cutActors[n.npcId] = n;
    for (const [name, def] of Object.entries(cs.actors ?? {})) {
      let key: string;
      if (def.character) key = charKey(def.character);
      else if (def.cast) key = this.lookKey(name, undefined, def.cast);
      else {
        key = `char_cut_${name}`;
        makeCharacter(this, key, { body: '#e8e0d0', coat: def.color ?? '#6a6a7a', skin: '#e0a878', hat: def.hat ?? '#2a2a30', hatStyle: name.startsWith('cop') ? 'cap' : 'fedora', extra: name.startsWith('cop') ? 'badge' : 'mustache' });
      }
      const a = new Actor(this, tileCenter(def.x), actorY(def.y), key, 'npc');
      (a.body as Phaser.Physics.Arcade.Body).enable = false;
      a.aim = Math.PI;
      if (def.gun) a.equip([def.gun], undefined, true);
      if (def.hidden) a.setVisible(false);
      if (def.kneel) a.setScale(1, 0.85).setData('kneel', true);
      this.cutActors[name] = a;
    }
    for (const step of cs.steps) {
      switch (step.type) {
        case 'letterbox': this.hud.setLetterbox(!!step.on); await this.wait(450); break;
        case 'freezeParty': this.party.forEach((p) => p.body && (p.body as Phaser.Physics.Arcade.Body).setVelocity(0, 0)); break;
        case 'pan': {
          const a = step.actor ? this.cutActors[step.actor as string] : null;
          const px = a ? a.x : tileCenter(step.x as number);
          const py = a ? a.y : tileCenter(step.y as number);
          cam.stopFollow();
          await new Promise<void>((r) => { cam.pan(px, py, (step.duration as number) ?? 1000, 'Sine.easeInOut', false, (_c: unknown, p: number) => { if (p >= 1) r(); }); });
          break;
        }
        case 'bark': this.hud.bark(step.speaker as string, step.text as string); break;
        case 'show': this.cutActors[step.actor as string]?.setVisible(true).setAlpha(1); break;
        case 'hide': this.cutActors[step.actor as string]?.setVisible(false); break;
        case 'face': {
          const a = this.cutActors[step.actor as string];
          const b = this.cutActors[step.to as string];
          if (a && b) a.aim = Phaser.Math.Angle.Between(a.x, a.y, b.x, b.y);
          break;
        }
        case 'teleport': this.cutActors[step.actor as string]?.setPosition(tileCenter(step.x as number), actorY(step.y as number)); break;
        case 'sepia': this.setSepia(!!step.on); break;
        case 'music': audio.playTheme((step.theme as string) ?? null); break;
        case 'fadeOut': cam.fadeOut((step.ms as number) ?? 600); await this.wait((step.ms as number) ?? 600); break;
        case 'fadeIn': cam.fadeIn((step.ms as number) ?? 600); await this.wait((step.ms as number) ?? 600); break;
        case 'effects': session.apply(step.effects as Effects); break;
        case 'say': await runDialogue(this, line(step.speaker as string, step.text as string)); break;
        case 'move': {
          const a = this.cutActors[step.actor as string];
          if (!a?.active) break;
          const tx = tileCenter(step.x as number);
          const ty = actorY(step.y as number);
          a.aim = Math.atan2(ty - a.y, tx - a.x);
          a.anims.play(a.baseKey + '_walk', true);
          await new Promise<void>((r) => this.tweens.add({ targets: a, x: tx, y: ty, duration: step.duration as number, onComplete: () => r() }));
          a.anims.stop();
          a.setFrame(0);
          if (step.remove) a.destroy();
          break;
        }
        case 'zoom': cam.zoomTo(step.zoom as number, step.duration as number); await this.wait(step.duration as number); break;
        case 'shoot': {
          const from = this.cutActors[step.from as string];
          const to = this.cutActors[step.to as string];
          if (!from?.active || !to?.active) break;
          from.aim = Phaser.Math.Angle.Between(from.x, from.y, to.x, to.y);
          const g = this.add.graphics().setDepth(DARK_DEPTH + 4);
          g.lineStyle(1, 0xfff2b0, 1).lineBetween(from.x + Math.cos(from.aim) * 12, from.y + 8, to.x, to.y + 4);
          this.tweens.add({ targets: g, alpha: 0, duration: 200, onComplete: () => g.destroy() });
          this.flashes.push({ x: from.x, y: from.y + 8, r: 90, a: 1, until: this.time.now + 90 });
          audio.shot((step.gun as 'pistol' | 'shotgun' | 'smg') ?? 'pistol');
          cam.shake(150, 0.01);
          break;
        }
        case 'kill': {
          const a = this.cutActors[step.actor as string];
          if (!a?.active) break;
          a.setScale(1).setRotation(Math.PI / 2).setTint(0x8a7070);
          a.anims.stop();
          a.gun.setVisible(false);
          a.weapons = [];
          this.blood(a.x, a.y + 10, 12);
          this.add.image(a.x, a.y + 14, 'blood').setScale(3).setDepth(-50);
          break;
        }
        case 'flash': cam.flash(220, 255, 240, 210); break;
        case 'wait': await this.wait(step.ms as number); break;
        case 'siren': audio.siren(); break;
        case 'headline': await this.hud.headline(step.text as string, step.sub as string); break;
      }
    }
    cam.startFollow(this.active, true, 0.12, 0.12);
    this.inCutscene = false;
  }

  setSepia(on: boolean): void {
    const fx = this.cameras.main.postFX;
    if (!fx) return;
    fx.clear();
    if (on) { fx.addColorMatrix().sepia(); return; }
    // otherwise each part of town has its own light: a gentle colour cast and a touch more contrast
    const [r, g, b] = GRADES[this.m.district] ?? [1, 1, 1];
    const cm = fx.addColorMatrix();
    cm.set([r, 0, 0, 0, 0, 0, g, 0, 0, 0, 0, 0, b, 0, 0, 0, 0, 0, 1, 0]);
    cm.contrast(0.08, true);
  }

  // ================= molotov =================
  private throwMolotov(): void {
    if (!this.controllable()) return;
    if (!(session.state.items.molotov > 0)) { audio.empty(); this.hud.toast('No Molotovs (buy at Izzy\'s)'); return; }
    session.apply({ items: { molotov: -1 } });
    const a = this.active;
    const p = this.input.activePointer;
    const wp = this.cameras.main.getWorldPoint(p.x, p.y);
    const d = Math.min(170, Phaser.Math.Distance.Between(a.x, a.y, wp.x, wp.y));
    const tx = a.x + Math.cos(a.aim) * d;
    const ty = a.y + 8 + Math.sin(a.aim) * d;
    const bottle = this.add.image(a.x, a.y, 'molotov').setDepth(DARK_DEPTH - 1);
    audio.whoosh();
    this.tweens.add({ targets: bottle, x: tx, duration: 520, angle: 720 });
    this.tweens.add({ targets: bottle, y: { from: a.y, to: ty }, duration: 520, ease: (t: number) => t - Math.sin(t * Math.PI) * 0.35, onComplete: () => {
      bottle.destroy();
      this.ignite(tx, ty, a);
    } });
  }

  private ignite(x: number, y: number, src: Actor): void {
    audio.crash();
    const fx = this.add.particles(x, y, 'px', {
      x: { min: -34, max: 34 }, y: { min: -20, max: 20 }, speedY: { min: -50, max: -15 }, lifespan: 600,
      scale: { start: 4, end: 0 }, tint: [0xffe080, 0xffa030, 0xff5020], quantity: 4, frequency: 35, blendMode: 'ADD',
    }).setDepth(DARK_DEPTH + 2);
    this.fires.push({ x, y, until: this.time.now + 4500, nextTick: 0, src, fx });
    this.makeNoise(src, 300);
  }

  private updateFires(time: number): void {
    for (const f of this.fires) {
      this.flashes.push({ x: f.x, y: f.y, r: 90 + Math.random() * 10, a: 0.9, until: time + 30 });
      if (time < f.nextTick) continue;
      f.nextTick = time + 250;
      for (const t of [...this.enemies, ...this.crew()]) {
        if (!t.alive || ['dead', 'fled', 'down'].includes(t.state)) continue;
        if (Math.abs(t.x - f.x) < 40 && Math.abs(t.y + 12 - f.y) < 26) {
          this.damage(t, 12, f.x, f.y, f.src);
          if (t.faction !== 'crew' && t.alive) { t.stunnedUntil = time + 200; t.nextDecision = 0; }
        }
      }
    }
    this.fires = this.fires.filter((f) => {
      if (time < f.until) return true;
      f.fx.stop();
      this.time.delayedCall(700, () => f.fx.destroy());
      return false;
    });
  }

  // ================= main loop =================
  update(time: number, delta: number): void {
    if (this.failed) return;
    const dt = Math.min(delta, 50) / 1000;
    if (this.quickDrawUntil && time > this.quickDrawUntil) { this.quickDrawUntil = 0; this.setEnemyTime(1); }

    if (this.controllable() && !this.city?.driving) {
      this.collect?.update(this.active.x, this.active.y);
      this.handleInput(time, dt);
      this.updateInteraction(time, dt);
    } else {
      this.prompt = null;
      if (this.active?.body && !this.active.rushUntil && !this.scripted) (this.active.body as Phaser.Physics.Arcade.Body).setVelocity(0, 0);
    }
    if (!this.inCutscene) this.updateCompanions(time);

    const moving = new Set<Actor>();
    for (const e of this.enemies) if (!this.inCutscene && updateEnemy(this, e, time, dt)) moving.add(e);
    if (this.inCutscene) this.enemies.forEach((e) => e.body && (e.body as Phaser.Physics.Arcade.Body).setVelocity(0, 0));

    this.updateSpawns(time);
    this.updateFires(time);
    if (!this.completing) {
      this.updateBarks(time);
      this.updateTriggers();
      this.updatePendingNpcs();
      this.updateDoors(time);
      for (const c of this.downedCrew()) {
        if (time > c.downUntil) {
          c.state = 'dead';
          c.setTint(0x7a5a5a).setIcon(null);
          this.fail(`${PLAYABLE[c.charId!].name.toUpperCase()} BLED OUT`);
          return;
        }
      }
      if (this.m.completeOn && session.flag(this.m.completeOn) && !this.downedCrew().length) void this.complete();
    }

    // bullets out of range
    this.bullets.getChildren().forEach((b) => {
      const info = this.bulletInfo.get(b);
      const img = b as Phaser.Physics.Arcade.Image;
      if (!info || Phaser.Math.Distance.Between(info.sx, info.sy, img.x, img.y) > info.range) this.killBullet(b);
    });

    for (const c of this.party) {
      if (!c.joined) continue;
      const v = (c.body as Phaser.Physics.Arcade.Body).velocity;
      // walking in the rain splashes mud up the trouser legs, a level every ten tiles or so
      const ground = this.m.rain && c.alive && c.visible && v.length() > 5 ? this.layer.getTileAtWorldXY(c.x, c.y + 14)?.index : -1;
      if (ground === TILE_OF['_'] || ground === TILE_OF['='] || ground === TILE_OF['.']) { // outdoors, not wood floors or carpet
        c.mudWalk += v.length() * dt;
        if (c.mudWalk > TILE * 10 && c.mud < 3) { c.mudWalk = 0; c.setMud(c.mud + 1); }
      }
      c.syncVisuals(time, c.alive && v.length() > 5);
    }
    for (const e of this.enemies) {
      if (e.state === 'dead' || e.state === 'down') { e.gun.setVisible(false); continue; }
      const v = (e.body as Phaser.Physics.Arcade.Body).velocity;
      e.syncVisuals(time, v.length() > 5 || moving.has(e) && v.length() > 1);
    }
    for (const n of this.npcs) {
      if (n.alive) {
        const d = Phaser.Math.Distance.Between(n.x, n.y, this.active.x, this.active.y);
        const nb = n.body as Phaser.Physics.Arcade.Body;
        let walking = false;
        if (this.inCutscene || !n.visible) nb.setVelocity(0, 0);
        else if (d < 56) {
          // somebody walks up: stop and look at them, so they can talk
          nb.setVelocity(0, 0);
          n.aim = Phaser.Math.Angle.Between(n.x, n.y, this.active.x, this.active.y);
        } else walking = this.npcWander(n, time);
        n.face = walking && Math.abs(Math.sin(n.aim)) > 0.8 ? (Math.sin(n.aim) < 0 ? 'back' : 'front') : null;
        n.syncVisuals(time, walking);
      }
    }
    for (const a of Object.values(this.cutActors)) if (a.active) a.syncVisuals(time, a.anims.isPlaying);
    // whoever is talking bobs a little with the words
    const speaking = this.scene.isActive('Dialogue') ? (this.registry.get('speaking') as string | null) : null;
    for (const a of [...this.party, ...this.npcs, ...Object.values(this.cutActors)]) {
      if (!a.active) continue;
      const who = a.charId ? a.charId.toUpperCase() : a.kind;
      const base = (a.getData('sc') as number | undefined) ?? 1;
      if (speaking && who === speaking && a.alive) a.setScale(base, base * (1 + 0.06 * Math.abs(Math.sin(time / 85))));
      else if (a.scaleY !== base && a.scaleX === base && !a.getData('kneel')) a.setScale(base);
    }

    this.city?.update(time, dt, this.controllable());
    // A fight breaking out (judged only while the player is in control, so it can't slip past during the intro).
    if (this.controllable() && !this.city) {
      const fighting = this.enemies.some((e) => e.alive && e.aware && e.hostile && e.visible);
      if (fighting && !this.combatWas && time - this.standoffAt > 25000) {
        const foe = this.enemies.filter((e) => e.alive && e.aware && e.hostile)
          .sort((a, b) => Phaser.Math.Distance.Between(a.x, a.y, this.active.x, this.active.y) - Phaser.Math.Distance.Between(b.x, b.y, this.active.x, this.active.y))[0];
        if (foe) void this.playStandoff(foe);
      }
      this.combatWas = fighting;
    }
    this.drawLighting(time);
    this.drawReadTheRoom(time);
  }

  private drawLighting(time: number): void {
    const lights: Light[] = [...this.lamps];
    for (const c of this.crew()) lights.push({ x: c.x, y: c.y + 6, r: c === this.active ? 80 : 50, a: c === this.active ? 1 : 0.7 });
    for (const n of this.npcs) lights.push({ x: n.x, y: n.y + 6, r: 40, a: 0.5 });
    for (const a of Object.values(this.cutActors)) if (a.active) lights.push({ x: a.x, y: a.y + 6, r: 60 });
    this.flashes = this.flashes.filter((f) => f.until > time);
    lights.push(...this.flashes);
    if (this.revealUntil > time) lights.push({ x: this.active.x, y: this.active.y, r: 200, a: 0.4 });
    const cones: Cone[] = [];
    for (const e of this.enemies) {
      if (!e.aware && e.alive && e.state !== 'down' && e.state !== 'dead' && e.state !== 'surrender') {
        cones.push({ x: e.x + Math.cos(e.aim) * 6, y: e.y + 8, angle: e.aim, len: VISION.range });
      }
    }
    if (this.city) cones.push(...this.city.headlights());
    const v = this.cameras.main.worldView;
    const near = (l: Light): boolean => l.x + l.r > v.x && l.x - l.r < v.right && l.y + l.r > v.y && l.y - l.r < v.bottom;
    this.lighting.draw(this.cameras.main, lights.filter(near), cones.filter((c) => near({ x: c.x, y: c.y, r: c.len })));
  }

  private drawReadTheRoom(time: number): void {
    const g = this.overlay;
    g.clear();
    if (time > this.revealUntil) return;
    const fade = Math.min(1, (this.revealUntil - time) / 800);
    const jul = this.active;
    for (const e of this.enemies) {
      if (!e.alive || ['dead', 'fled'].includes(e.state)) continue;
      const col = e.state === 'down' ? 0x777777 : e.state === 'surrender' ? 0xf0f0f0 : e.aware ? 0xd8343a : 0xffb347;
      g.lineStyle(1, col, fade).strokeRect(e.x - 9, e.y - 22, 18, 44);
      if (!e.aware && e.state !== 'down' && e.state !== 'surrender') {
        g.lineStyle(1, 0xffb347, 0.6 * fade);
        g.beginPath();
        g.moveTo(e.x, e.y + 8);
        g.arc(e.x, e.y + 8, VISION.range, e.aim - VISION.half, e.aim + VISION.half);
        g.closePath();
        g.strokePath();
      }
      if (e.hostile && this.los(e.x, e.y + 8, jul.x, jul.centerY) && Phaser.Math.Distance.Between(e.x, e.y, jul.x, jul.y) < 360) {
        g.lineStyle(1, 0xd8343a, 0.5 * fade).lineBetween(e.x, e.y + 8, jul.x, jul.centerY);
      }
    }
    for (const d of this.doors) {
      g.lineStyle(1, d.open ? 0x9fc27a : 0xffb347, fade).strokeRect(d.img.x - 14, d.img.y - 4, 28, 28);
    }
    for (const it of this.interacts) {
      if (!it.used && checkCondition(session.state, it.def.if)) g.lineStyle(1, 0xc9a050, fade).strokeCircle(it.img.x, it.img.y, 12);
    }
    for (const t of this.m.triggers ?? []) {
      if (checkCondition(session.state, t.if)) g.lineStyle(1, 0x9fc27a, fade).strokeRect(t.x * TILE, t.y * TILE, t.w * TILE, t.h * TILE);
    }
  }
}

/** Distance from point P to segment AB. */
function distToSegment(px: number, py: number, ax: number, ay: number, bx: number, by: number): number {
  const dx = bx - ax;
  const dy = by - ay;
  const len = dx * dx + dy * dy;
  const t = len ? Phaser.Math.Clamp(((px - ax) * dx + (py - ay) * dy) / len, 0, 1) : 0;
  return Math.hypot(px - (ax + dx * t), py - (ay + dy * t));
}

/**
 * Free roam: the open city, with the lead of the next mission (and their loadout) out on the street.
 */
function cityMission(nextId: string, driveTitle?: string, speakers: string[] = []): MissionData {
  const next = MISSIONS[nextId];
  const city = cityMap();
  const lead = next.party.find((p) => !p.joinFlag) ?? next.party[0];
  return {
    title: 'Port Ashby',
    district: next.district,
    radioDate: next.radioDate,
    radioTicker: !!next.radioDate,
    ambient: 0.3,
    rain: next.rain,
    snow: next.snow,
    fog: next.fog || next.district === 'The Docks',
    map: city.map,
    // in town everybody carries something, even in chapters where the job itself is unarmed (it starts put away)
    party: [{ ...lead, joinFlag: undefined, x: city.spawn[0], y: city.spawn[1], weapons: (lead.weapons ?? PLAYABLE[lead.id].weapons).length ? lead.weapons ?? PLAYABLE[lead.id].weapons : [PLAYABLE[lead.id].arsenal[0]] },
      // on a drive, whoever has lines in the car is riding along (they get out when you do)
      ...[...new Set(speakers)].filter((id): id is CharacterId => id !== lead.id && id in PLAYABLE)
        .map((id) => ({ id, x: city.spawn[0], y: city.spawn[1], joinFlag: RIDING }))],
    objectives: [{ text: driveTitle ? `${driveTitle}: drive to the star` : session.state.chapter === '5' ? `Stay out of sight of the cops. Get to: ${next.title}` : `Head for the star: ${next.title}`, until: '__CITY_NEVER' }],
    medkits: 2,
    // inside the buildings: the furniture, whoever runs the place, and a word with them
    props: city.rooms.flatMap((r) => r.props),
    npcs: city.rooms.map((r) => ({ id: `keeper${r.kind}`, speaker: 'NPC', cast: r.keeper.cast, x: r.keeper.x, y: r.keeper.y, face: Math.PI / 2 })),
    interactables: city.rooms.flatMap((r) => {
      const who = r.keeper.cast.replace('ped_', '');
      const talk: InteractDef = {
        id: `talk${r.kind}`, x: r.keeper.x, y: r.keeper.y + 1, hidden: true, once: false, label: `Talk to the ${who}`,
        bark: { speaker: who.toUpperCase(), text: r.keeper.greet[Math.floor(Math.random() * r.keeper.greet.length)] },
      };
      return r.shop ? [talk, { id: `shop${r.kind}`, x: r.keeper.x + 3, y: r.keeper.y + 1, hidden: true, once: false, label: 'Browse the counter', shop: true }] : [talk];
    }),
  };
}

/** The join flag of the people riding with you on a drive: never set, they join when you get out. */
const RIDING = '__RIDING';

/** Colour cast per district (red, green, blue gains). */
const GRADES: Record<string, [number, number, number]> = {
  'The Docks': [0.9, 0.98, 1.1], // cold, wet, blue
  'Little Calabria': [1.08, 1.0, 0.86], // warm amber
  'Brick Row': [1.05, 0.97, 0.9], // dusty brick
  Lakeshore: [1.02, 1.04, 0.88], // green-gold money
  'The Flats': [1.08, 0.95, 0.85], // rust and smoke
};

const STANDOFF: Record<'cop' | 'ferro' | 'outfit' | 'fed', { name: string; speaker: string; lines: string[] }> = {
  ferro: { name: 'THE FERRO BOYS', speaker: 'THUG', lines: ['Nicky Ferro sends his regards!', 'Ferro Street says hello!', "Get 'em! Nobody walks out!"] },
  cop: { name: 'PORT ASHBY POLICE', speaker: 'COP', lines: ['Police! Drop it, now!', "Hands where I can see 'em!", 'Nobody move!'] },
  outfit: { name: 'THE OUTFIT', speaker: 'GOON', lines: ['Chicago sends its regards.', 'Nothing personal, boys.', "Morrow's money, Morrow's rules."] },
  fed: { name: 'FEDERAL AGENTS', speaker: 'FBI', lines: ["Federal agents! You're under arrest!", 'FBI! Get down on the floor!', 'This is the United States government!'] },
};
const COMEBACKS: Record<string, string[]> = {
  dez: ['Eight years I waited for this.', 'Come on, then.', 'Here we go.'],
  mo: ["Stay behind me, Julian!", "Ma's gonna kill me.", "Okay. Okay. Let's go."],
  julian: ['Oh, splendid.', 'Gentlemen. Let us be civilized about this.', 'I do hate this part.'],
};
