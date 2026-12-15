import Phaser from 'phaser';
import { ARMED_FRAMES, bloodVariant, frontShouldersOf, heldWeaponKey, PUNCH_FRAMES, shoulderOf } from '../systems/sprites';
import { handKey, sleeveKey } from '../systems/textures';
import { WeaponState } from './Weapon';
import type { CharacterId } from '../core/types';

export type Faction = 'crew' | 'cop' | 'ferro' | 'outfit' | 'fed' | 'npc';
export type EnemyState = 'idle' | 'patrol' | 'combat' | 'retreat' | 'surrender' | 'down' | 'dead' | 'fled' | 'held';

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
  /** Arms reaching from the shoulders to the gun: near arm to the grip, far arm to a long gun's barrel or the second pistol. */
  arm!: Phaser.GameObjects.Image;
  arm2!: Phaser.GameObjects.Image;
  stunnedUntil = 0;
  /** Crouched behind cover (Z): can't move, most gunfire from the far side is stopped. */
  crouched = false;
  /** An enemy held in front of you as a human shield (T), and when he breaks free. */
  shield: Actor | null = null;
  shieldUntil = 0;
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
  /** Stands a moment at each end of the beat. */
  patrolRest = 0;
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
  /** Which hand throws the next punch: they alternate, jab and cross. */
  punchHand = 0;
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
    const sk = sleeveKey(scene, key);
    this.arm = scene.add.image(x, y, sk).setOrigin(0, 0.5).setVisible(false);
    this.arm2 = scene.add.image(x, y, sk).setOrigin(0, 0.5).setVisible(false);
  }

  /** Lay an arm from (x0, y0) to (x1, y1). */
  private reach(arm: Phaser.GameObjects.Image, x0: number, y0: number, x1: number, y1: number, depth: number): void {
    const d = Math.max(2, Math.hypot(x1 - x0, y1 - y0));
    arm.setVisible(true).setPosition(x0, y0).setRotation(Math.atan2(y1 - y0, x1 - x0)).setScale(d / 8, 1).setDepth(depth);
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
    this.setScale(1, this.crouched && this.alive ? 0.8 : 1);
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
      const other = this.punchHand === 1 && this.texture.frameTotal > 51;
      const P = PUNCH_FRAMES;
      const set = vertical
        ? (face === 'front' ? (brass ? (other ? P.downBrassL : P.downBrass) : (other ? P.downBareL : P.downBare)) : (brass ? (other ? P.upBrassL : P.upBrass) : (other ? P.upBareL : P.upBare)))
        : brass ? (other ? P.brassL : P.brass) : (other ? P.bareL : P.bare);
      this.anims.stop();
      this.setFrame(this.texture.frameTotal > 14 ? set[stage] : stage ? 9 : 8);
    }
    const hasGun = this.visible && !punching && !this.holstered && this.weapons.length > 0 && this.alive && !['surrender', 'down'].includes(this.state) && this.faction !== 'npc';
    const w = this.weapons[this.weaponIndex];
    const long = !!w && /thompson|shotgun|springfield|sawedoff|long|rifle|tommy/i.test(this.gun.texture.key + w.id);
    const dual = !!w?.def.dual;
    // A gun out: the body without its swinging arms, from any side (both arms are on the gun).
    const armedOk = hasGun && !punching && this.texture.frameTotal > 59 && !!shoulderOf(this.baseKey);
    const fsh = frontShouldersOf(this.baseKey);
    if (punching) { /* set above */ }
    else if (moving && this.alive && this.state !== 'surrender') {
      const suffix = armedOk ? (back ? '_walkgb' : front ? '_walkgf' : '_walkg') : (back ? '_walkb' : front ? '_walkf' : '_walk');
      this.anims.play(this.texture.key + suffix, true);
      // a long gun is heavy: a slower, steadier step
      this.anims.timeScale = hasGun && long ? 0.78 : 1;
    }
    else {
      this.anims.stop();
      this.setFrame(armedOk ? (back ? ARMED_FRAMES.back : front ? ARMED_FRAMES.front : ARMED_FRAMES.stand) : back ? 10 : front ? 4 : 0);
    }
    const ca = Math.cos(this.aim);
    const sa = Math.sin(this.aim);
    // the shoulders, in the world
    const sh = shoulderOf(this.baseKey);
    const side = this.flipX ? -1 : 1;
    const fr = Number(this.frame.name);
    const bob = [ARMED_FRAMES.hop, 54, 58].includes(fr) ? -2 : 0;
    const ox = this.x - this.width / 2;
    const oy = this.y - this.height / 2 + bob;
    let sx: number; let sy: number; let fx: number; let fy: number;
    if ((front || back) && fsh) {
      // facing you or away: a shoulder each side; the one on the aim's side holds the grip
      const [lx, rx, y] = fsh;
      const near = ca >= 0 ? rx : lx;
      const far = ca >= 0 ? lx : rx;
      sx = ox + near; fx = ox + far; sy = fy = oy + y;
    } else {
      sx = this.x + (sh ? (sh[0] - this.width / 2) * side : 2 * side);
      sy = oy + (sh ? sh[1] : this.height / 2 + 2);
      fx = sx - 3 * side;
      fy = sy + 1;
    }
    const gunDepth = this.feetY + (back ? -1 : 1);
    // the far arm: behind the body from the side or from the back, in front of it facing you
    const farDepth = back ? this.feetY - 1.2 : front ? this.feetY + 1.1 : this.feetY - 0.5;
    let gx: number; let gy: number;
    // pointed at the camera the gun is foreshortened, and held up at the chest instead of out past the feet
    const toCam = Math.max(0, sa);
    const fore = 1 - 0.55 * toCam * toCam;
    if (long) {
      // stock tucked at the chest, a hand on the grip just forward of it, the other hand out along the barrel
      gx = sx + ca * 4; gy = sy + (front || back ? 6 : 3);
    } else {
      // a pistol held out in front, both hands on it
      gx = (sx + fx) / 2 + ca * 9; gy = (sy + fy) / 2 + sa * 9 * (1 - 0.6 * toCam) + 1;
    }
    this.gun.setVisible(hasGun).setPosition(gx, gy).setRotation(this.aim).setDepth(gunDepth).setFlipY(ca < 0).setScale(fore, 1);
    this.gun2.setVisible(hasGun && dual).setPosition(fx + ca * 9, fy + sa * 9 * (1 - 0.6 * toCam) + 1).setRotation(this.aim).setDepth(farDepth).setFlipY(ca < 0).setScale(fore, 1);
    // hands: one on the grip; the other cupping it (pistol), out on the barrel (long gun), or on the second pistol
    const grip = (this.gun.originX < 0.1 ? (long ? 6 : 2) : 0) * fore;
    const hx = gx + ca * grip;
    const hy = gy + sa * grip;
    this.hand.setVisible(hasGun).setPosition(hx, hy).setDepth(gunDepth + 0.1);
    if (hasGun) this.reach(this.arm, sx, sy, hx, hy, gunDepth + 0.05); else this.arm.setVisible(false);
    let h2: [number, number];
    if (dual) h2 = [this.gun2.x + ca, this.gun2.y + sa];
    else if (long) { const r = this.gun.displayWidth * (this.gun.originX < 0.1 ? 0.6 : 0.35); h2 = [gx + ca * r, gy + sa * r]; }
    // facing you with a pistol: the second hand cups the first from the other side, no crossed arms
    else if (front) h2 = [hx + (fx < sx ? -2 : 2), hy + 1];
    else h2 = [hx - ca * 1 + sa * 1.5, hy - sa * 1 + 1.5];
    this.hand2.setVisible(hasGun);
    if (hasGun) {
      const hd = dual ? farDepth + 0.1 : long ? gunDepth + 0.1 : gunDepth - 0.05;
      this.hand2.setPosition(h2[0], h2[1]).setDepth(hd);
      this.reach(this.arm2, fx, fy, h2[0], h2[1], dual || !long ? Math.min(hd, farDepth + 0.05) : farDepth);
    } else this.arm2.setVisible(false);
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
    this.arm?.destroy();
    this.arm2?.destroy();
    this.icon?.destroy();
    super.destroy(fromScene);
  }
}
