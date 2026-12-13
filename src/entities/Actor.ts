import Phaser from 'phaser';
import { bloodVariant, heldWeaponKey, PUNCH_FRAMES } from '../systems/sprites';
import { handKey } from '../systems/textures';
import { WeaponState } from './Weapon';
import type { CharacterId } from '../core/types';

export type Faction = 'crew' | 'cop' | 'ferro' | 'outfit' | 'fed' | 'npc';
export type EnemyState = 'idle' | 'patrol' | 'combat' | 'retreat' | 'surrender' | 'down' | 'dead' | 'fled';

/** Any character on the map: player characters, enemies, NPCs and cutscene actors. */
/** How long a punch animation runs; the hit lands at full extension (PUNCH_HIT_MS). */
export const PUNCH_MS = 260;
export const PUNCH_HIT_MS = 110;

export class Actor extends Phaser.Physics.Arcade.Sprite {
  faction: Faction;
  hp = 100;
  maxHp = 100;
  speed = 70;
  aim = 0;
  weapons: WeaponState[] = [];
  weaponIndex = 0;
  /** The gun is put away (X): out of sight, and a click throws a punch instead. */
  holstered = false;
  melee: WeaponState | null = null;
  gun: Phaser.GameObjects.Image;
  gun2: Phaser.GameObjects.Image;
  /** Fists on the gun: the grip hand, and the other hand on a long gun's barrel (or on the second pistol). */
  hand!: Phaser.GameObjects.Image;
  hand2!: Phaser.GameObjects.Image;
  stunnedUntil = 0;
  hurtUntil = 0;
  baseKey: string;
  icon: Phaser.GameObjects.BitmapText | null = null;
  // crew
  charId?: CharacterId;
  joined = true;
  abilityReadyAt = 0;
  slideUntil = 0;
  downUntil = 0;
  slideReadyAt = 0;
  rushUntil = 0;
  // enemy
  kind = '';
  state: EnemyState = 'idle';
  aware = false;
  detection = 0;
  patrol: Phaser.Math.Vector2[] = [];
  patrolIdx = 0;
  facing = 0;
  role: 'normal' | 'flanker' = 'normal';
  group = 'start';
  target: Actor | null = null;
  moveTarget: Phaser.Math.Vector2 | null = null;
  nextDecision = 0;
  nextShotAt = 0;
  retreated = false;
  retreatUntil = 0;
  combatSince = 0;
  callFlag?: string;
  blockedSince = 0;
  sidestep = 0;
  lastSeenX = 0;
  lastSeenY = 0;
  lastSeenAt = 0;
  hitAt = -99999;
  lastAttacker: Actor | null = null;
  dodgeReadyAt = 0;
  reloadHide = false;
  investigate: Phaser.Math.Vector2 | null = null;
  investigateUntil = 0;
  // navigation
  path: { x: number; y: number }[] = [];
  pathGoal = '';
  pathAt = 0;
  stuckSince = 0;
  reviveProgress = 0;
  /** Punch animation runs until this time (wind-up, then the hit frame for the last 140ms). */
  punchUntil = 0;
  /** How bloodied this actor's clothes are from kills (0-3). */
  blood = 0;

  /** Spatter the sprite after a kill. Only sprite-sheet characters (with all frames) get stained. */
  addBlood(amount: number): void {
    this.setBlood(this.blood + amount);
  }

  /** Set how bloodied the clothes are (0 clean, up to 3). */
  setBlood(level: number): void {
    this.setStains(level, this.mud);
  }

  /** Mud on the shoes and trousers from walking in the rain (0 clean, up to 3). */
  mud = 0;
  /** Distance walked in the rain toward the next level of mud. */
  mudWalk = 0;
  setMud(level: number): void {
    this.setStains(this.blood, level);
  }

  private setStains(blood: number, mud: number): void {
    blood = Phaser.Math.Clamp(blood, 0, 3);
    mud = Phaser.Math.Clamp(mud, 0, 3);
    if ((blood === this.blood && mud === this.mud) || this.texture.frameTotal < 15) return;
    this.blood = blood;
    this.mud = mud;
    const frame = this.frame.name;
    this.anims.stop();
    this.setTexture(blood || mud ? bloodVariant(this.scene, this.baseKey, blood, mud) : this.baseKey, frame);
  }
  /** Body facing set by player input; null = face the aim direction. */
  face: 'left' | 'right' | 'front' | 'back' | null = null;
  following = false;
  // npc
  npcId?: string;
  dialogueId?: string;
  talkOnce = false;
  talked = false;

  constructor(scene: Phaser.Scene, x: number, y: number, key: string, faction: Faction) {
    super(scene, x, y, key, 0);
    this.baseKey = key;
    this.faction = faction;
    scene.add.existing(this);
    scene.physics.add.existing(this);
    const body = this.body as Phaser.Physics.Arcade.Body;
    body.setSize(16, 24).setOffset((this.width - 16) / 2, this.height - 26);
    this.gun = scene.add.image(x, y, 'gun').setOrigin(0, 0.5).setVisible(false);
    this.gun2 = scene.add.image(x, y, 'gun').setOrigin(0, 0.5).setVisible(false);
    const hk = handKey(scene, key);
    this.hand = scene.add.image(x, y, hk).setVisible(false);
    this.hand2 = scene.add.image(x, y, hk).setVisible(false);
  }

  get alive(): boolean { return this.hp > 0 && this.state !== 'dead' && !(this.faction === 'crew' && this.state === 'down'); }
  get feetY(): number { return this.y + 16; }
  get weapon(): WeaponState | null { return (this.holstered ? null : this.weapons[this.weaponIndex]) ?? this.melee; }

  /** Is a gun out where people can see it? */
  get armed(): boolean { return !this.holstered && this.weapons.length > 0 && this.alive; }
  /** Point bullets come from / are aimed at. */
  get centerY(): number { return this.y + 4; }
  get hostile(): boolean {
    return this.faction !== 'crew' && this.faction !== 'npc' && this.alive && !['surrender', 'down', 'dead', 'fled'].includes(this.state);
  }

  equip(ids: string[], meleeId: string | undefined, infinite = false): void {
    this.weapons = ids.map((id) => new WeaponState(id, infinite));
    this.melee = meleeId ? new WeaponState(meleeId) : null;
    this.weaponIndex = 0;
    const w = this.weapons[0];
    this.setGunTexture();
  }

  /** Show the sheet art for the current gun (or melee weapon when unarmed). */
  private setGunTexture(): void {
    const w = this.weapons[this.weaponIndex] ?? this.melee;
    const key = w ? heldWeaponKey(this.scene, w.id) : null;
    if (key) { this.gun.setTexture(key).setOrigin(0.3, 0.45); this.gun2.setTexture(key).setOrigin(0.3, 0.45); }
    else this.gun.setTexture(w && (w.def.auto || w.def.pellets || w.id === 'springfield') ? 'gun_long' : 'gun').setOrigin(0, 0.5);
  }

  cycleWeapon(): void {
    if (this.weapons.length < 2) return;
    this.weaponIndex = (this.weaponIndex + 1) % this.weapons.length;
    this.setGunTexture();
  }

  syncVisuals(time: number, moving: boolean): void {
    const left = Math.cos(this.aim) < 0;
    // Which way the body faces: the player's A/D choice, NPCs face the camera when standing, everyone else faces their aim.
    const punching = time < this.punchUntil && this.texture.frameTotal > 10;
    // A punch always turns toward the target; otherwise the player's A/D choice, NPCs face the camera
    // when standing, and everyone else faces their aim.
    const vertical = punching && this.texture.frameTotal > 29 && Math.abs(Math.sin(this.aim)) > 0.72;
    const face = punching ? (vertical ? (Math.sin(this.aim) > 0 ? 'front' : 'back') : left ? 'left' : 'right') : this.face ?? (this.faction === 'npc' && !moving ? 'front' : left ? 'left' : 'right');
    const hasFront = this.texture.frameTotal > 8;
    const front = face === 'front' && hasFront;
    const back = face === 'back' && this.texture.frameTotal > 14;
    this.setFlipX(face === 'left');
    this.setDepth(this.feetY);
    if (punching) {
      // wind-up, half-way, full extension (held), then back through half-way
      const t = PUNCH_MS - (this.punchUntil - time);
      const stage = t < 70 ? 0 : t < 110 ? 1 : t < 200 ? 2 : 1;
      const brass = this.melee?.id === 'brassKnuckles' && this.texture.frameTotal > 17;
      const set = vertical
        ? (face === 'front' ? (brass ? PUNCH_FRAMES.downBrass : PUNCH_FRAMES.downBare) : (brass ? PUNCH_FRAMES.upBrass : PUNCH_FRAMES.upBare))
        : brass ? PUNCH_FRAMES.brass : PUNCH_FRAMES.bare;
      this.anims.stop();
      this.setFrame(this.texture.frameTotal > 14 ? set[stage] : stage ? 9 : 8);
    }
    else if (moving && this.alive && this.state !== 'surrender') this.anims.play(this.texture.key + (back ? '_walkb' : front ? '_walkf' : '_walk'), true);
    else { this.anims.stop(); this.setFrame(back ? 10 : front ? 4 : 0); }
    const hasGun = this.visible && !punching && !this.holstered && this.weapons.length > 0 && this.alive && !['surrender', 'down'].includes(this.state) && this.faction !== 'npc';
    const w = this.weapons[this.weaponIndex];
    this.gun.setVisible(hasGun).setPosition(this.x + (left ? -5 : 5), this.y + 9).setRotation(this.aim).setDepth(this.feetY + (back ? -1 : 1)).setFlipY(left);
    this.gun2.setVisible(hasGun && !!w?.def.dual).setPosition(this.x + (left ? 4 : -4), this.y + 11).setRotation(this.aim).setDepth(this.feetY - 1).setFlipY(left);
    // hands on the gun: one on the grip, the other on a long gun's barrel or on the second pistol
    const long = /thompson|shotgun|springfield|sawedoff|long/.test(this.gun.texture.key);
    const ca = Math.cos(this.aim);
    const sa = Math.sin(this.aim);
    const grip = this.gun.originX < 0.1 ? 2 : 0;
    this.hand.setVisible(hasGun).setPosition(this.gun.x + ca * grip, this.gun.y + sa * grip).setDepth(this.gun.depth + 0.1);
    if (w?.def.dual) this.hand2.setVisible(hasGun).setPosition(this.gun2.x, this.gun2.y).setDepth(this.gun2.depth + 0.1);
    else {
      const reach = this.gun.displayWidth * 0.42;
      this.hand2.setVisible(hasGun && long).setPosition(this.gun.x + ca * reach, this.gun.y + sa * reach).setDepth(this.gun.depth + 0.1);
    }
    if (time < this.hurtUntil) this.setTintFill(0xffffff);
    else if (time < this.stunnedUntil) this.setTint(0x8888cc);
    else if (this.state === 'surrender') this.setTint(0xd8d0c0);
    else this.clearTint();
    if (this.icon) this.icon.setPosition(this.x, this.y - 25).setDepth(this.feetY + 2);
  }

  setIcon(text: string | null, color = 0xffffff): void {
    if (!text) { this.icon?.setVisible(false); return; }
    if (!this.icon) this.icon = this.scene.add.bitmapText(this.x, this.y, 'pixel', text, 6).setOrigin(0.5, 1);
    this.icon.setText(text).setTint(color).setVisible(true);
  }

  destroy(fromScene?: boolean): void {
    this.gun?.destroy();
    this.gun2?.destroy();
    this.hand?.destroy();
    this.hand2?.destroy();
    this.icon?.destroy();
    super.destroy(fromScene);
  }
}
