import Phaser from 'phaser';
import type { Actor } from './Actor';
import type { WeaponState } from './Weapon';

export interface AIWorld {
  enemyTime: number;
  crew(): Actor[];
  los(ax: number, ay: number, bx: number, by: number): boolean;
  fire(a: Actor, w: WeaponState, angle: number, extraSpread: number): void;
  meleeAttack(a: Actor, w: WeaponState): void;
  alert(e: Actor, target: Actor | null): void;
  pickCombatSpot(e: Actor, tgt: Actor): Phaser.Math.Vector2;
  retreatPoint(e: Actor, tgt: Actor): Phaser.Math.Vector2;
  setFlag(name: string): void;
  flag(name: string): boolean;
  /** Steer toward a point, pathfinding around walls. Returns false when already there. */
  navTo(a: Actor, x: number, y: number, speedMul: number): boolean;
  /** Out on the street: cops arrest an unarmed man rather than shoot him. */
  arrestOnSight?(): boolean;
  /** Free roam wanted level: at one star the police only want to take you in. */
  wantedLevel?(): number;
  /** A nearby spot the target cannot see, for reloading or catching breath. */
  hidingSpot(e: Actor, tgt: Actor): Phaser.Math.Vector2 | null;
  /** True if another hostile stands in the line of fire. */
  allyInLine(e: Actor, x: number, y: number): boolean;
}

const VISION_RANGE = 170;
const VISION_HALF_ANGLE = 0.6;

const body = (a: Actor): Phaser.Physics.Arcade.Body => a.body as Phaser.Physics.Arcade.Body;

/**
 * Enemy brain. Unaware: patrol, vision cone, investigate noises.
 * Aware: pick the most dangerous visible target, take cover, flank, hunt the last known position when
 * the crew breaks line of sight, reload out of sight, dodge when hit, never shoot through a friend,
 * and lead moving targets.
 */
export function updateEnemy(w: AIWorld, e: Actor, time: number, dt: number): boolean {
  if (!e.alive || e.state === 'dead' || e.state === 'down' || e.state === 'fled' || e.state === 'held') return false;
  const ts = w.enemyTime;
  const b = body(e);
  if (time < e.stunnedUntil) { b.velocity.scale(0.88); return false; }
  if (e.state === 'surrender') { b.setVelocity(0, 0); return false; }
  e.weapon?.update(time);

  if (!e.aware) return patrol(w, e, time, dt, ts);

  // --- combat ---
  const crew = w.crew();
  if (!crew.length) { b.setVelocity(0, 0); return false; }
  // Target choice: visible beats hidden, close beats far, wounded beats healthy, whoever shot us last gets a bonus.
  let tgt = crew[0];
  let best = Infinity;
  for (const c of crew) {
    const seen = w.los(e.x, e.centerY, c.x, c.centerY);
    let score = Phaser.Math.Distance.Between(e.x, e.y, c.x, c.y) * (seen ? 1 : 2.2);
    score *= 0.75 + 0.25 * (c.hp / c.maxHp);
    if (c === e.lastAttacker && time - e.hitAt < 4000) score *= 0.6;
    if (c === e.target) score *= 0.85; // stick with a target instead of flip-flopping
    if (score < best) { best = score; tgt = c; }
  }
  e.target = tgt;
  const d = Phaser.Math.Distance.Between(e.x, e.y, tgt.x, tgt.y);
  // a cop whose man has put his gun away walks up to cuff him instead of shooting;
  // at one star he tries to take you in even with a gun in your hand
  if (e.faction === 'cop' && w.arrestOnSight?.() && (!tgt.armed || w.wantedLevel?.() === 1)) {
    e.aim = Phaser.Math.Angle.Between(e.x, e.y, tgt.x, tgt.y);
    e.setIcon(null);
    return d > 18 ? w.navTo(e, tgt.x, tgt.y, 1.1) : (b.setVelocity(0, 0), false);
  }
  const los = w.los(e.x, e.y + 8, tgt.x, tgt.centerY);
  if (los) { e.lastSeenX = tgt.x; e.lastSeenY = tgt.y; e.lastSeenAt = time; }
  const unseenFor = time - e.lastSeenAt;
  const weapon = e.weapon;
  const melee = !!weapon?.melee;

  // Lead the target: aim where they will be when the bullet arrives.
  const tb = tgt.body as Phaser.Physics.Arcade.Body | null;
  // partial, noisy lead so moving targets are threatened but strafing still pays off
  const lead = melee || !tb ? 0 : Math.min(0.5, d / (weapon?.def.speed ?? 400)) * Phaser.Math.FloatBetween(0.1, 0.7);
  const ax = tgt.x + (tb?.velocity.x ?? 0) * lead;
  const ay = tgt.centerY + (tb?.velocity.y ?? 0) * lead;
  e.aim = los ? Phaser.Math.Angle.Between(e.x, e.y + 8, ax, ay) : Phaser.Math.Angle.Between(e.x, e.y, e.lastSeenX, e.lastSeenY);

  if (e.callFlag && !w.flag(e.callFlag) && time - e.combatSince > 7000) w.setFlag(e.callFlag);

  if (!e.retreated && !melee && e.hp < e.maxHp * 0.35) {
    e.retreated = true;
    e.state = 'retreat';
    e.retreatUntil = time + 3500;
    e.moveTarget = w.hidingSpot(e, tgt) ?? w.retreatPoint(e, tgt);
  }
  if (e.state === 'retreat' && time > e.retreatUntil) { e.state = 'combat'; e.nextDecision = 0; }

  // Out of ammo: duck out of sight to reload instead of standing in the open.
  if (weapon && !melee && e.state === 'combat' && (weapon.reloading || weapon.mag <= 0) && !e.reloadHide) {
    if (weapon.mag <= 0) weapon.startReload(time);
    e.reloadHide = true;
    e.moveTarget = w.hidingSpot(e, tgt) ?? e.moveTarget;
    e.nextDecision = time + (weapon.def.reload ?? 1500) / ts;
  }
  if (e.reloadHide && weapon && !weapon.reloading) { e.reloadHide = false; e.nextDecision = 0; }

  // Just got hit: sidestep out of the line of fire.
  if (!melee && e.state === 'combat' && time - e.hitAt < 250 && time > e.dodgeReadyAt) {
    e.dodgeReadyAt = time + 2200;
    const side = (Math.random() < 0.5 ? 1 : -1) * Math.PI / 2;
    const a = Phaser.Math.Angle.Between(e.x, e.y, tgt.x, tgt.y) + side;
    e.moveTarget = new Phaser.Math.Vector2(e.x + Math.cos(a) * 48, e.y + Math.sin(a) * 48);
    e.nextDecision = time + 700;
  }

  if (e.state === 'combat' && time >= e.nextDecision) {
    if (melee) {
      e.nextDecision = time + 250;
      e.moveTarget = new Phaser.Math.Vector2(tgt.x, tgt.y);
    } else if (!los && unseenFor > 1200) {
      // Lost them: push to where they were last seen, then sweep toward the nearest crew member.
      e.nextDecision = time + 900;
      const atLast = Phaser.Math.Distance.Between(e.x, e.y, e.lastSeenX, e.lastSeenY) < 24;
      e.moveTarget = atLast ? new Phaser.Math.Vector2(tgt.x, tgt.y) : new Phaser.Math.Vector2(e.lastSeenX, e.lastSeenY);
      if (unseenFor > 2500) e.setIcon('?', 0xffd060);
    } else {
      e.nextDecision = time + Phaser.Math.Between(1300, 2100);
      e.moveTarget = w.pickCombatSpot(e, tgt);
      e.setIcon(null);
    }
  }
  const moving = e.moveTarget ? w.navTo(e, e.moveTarget.x, e.moveTarget.y, e.state === 'retreat' || e.reloadHide ? 1.15 : melee ? 1 : 0.85) : (b.setVelocity(0, 0), false);
  if (!moving && e.moveTarget) e.moveTarget = null;

  if (!weapon) return moving;
  if (melee) {
    // a man you've just hit is off balance for a moment
    if (time - e.hitAt < 500) e.nextShotAt = Math.max(e.nextShotAt, e.hitAt + 500);
    if (d < 34 && time >= e.nextShotAt) {
      // street fighters wind up: slower than the player's own fists, so a brawl is winnable
      e.nextShotAt = time + (weapon.def.fireRate + Phaser.Math.Between(800, 1150)) / ts;
      if (weapon.tryFire(time) === 'ok') w.meleeAttack(e, weapon);
    }
    return moving;
  }
  if (!los) { e.blockedSince = 0; return moving; }
  if (!e.blockedSince) { e.blockedSince = time; e.nextShotAt = Math.max(e.nextShotAt, time + 650 / ts); }
  if (d < (weapon.def.range ?? 300) && time >= e.nextShotAt) {
    // Never shoot through a friend: shuffle sideways for a clear line instead.
    if (w.allyInLine(e, tgt.x, tgt.centerY)) {
      e.nextShotAt = time + 300 / ts;
      if (time >= e.nextDecision - 600) {
        const a = e.aim + (e.sidestep % 2 ? 1 : -1) * Math.PI / 2;
        e.moveTarget = new Phaser.Math.Vector2(e.x + Math.cos(a) * 36, e.y + Math.sin(a) * 36);
        e.sidestep++;
        e.nextDecision = time + 800;
      }
      return moving;
    }
    const r = weapon.tryFire(time);
    if (r === 'empty') { weapon.startReload(time); e.nextShotAt = time + (weapon.def.reload ?? 1500) / ts; }
    else if (r === 'ok') {
      // a burst climbs: the second and third rounds go wider than the first
      const climb = weapon.def.auto ? e.sidestep * 0.05 : 0;
      w.fire(e, weapon, e.aim, (e.state === 'retreat' ? 0.18 : 0.09) + climb);
      if (weapon.def.auto) {
        // three-round bursts with a breath between them, a window to shoot back
        e.sidestep = (e.sidestep + 1) % 3;
        e.nextShotAt = time + (e.sidestep === 0 ? 1500 : weapon.def.fireRate) / ts;
      } else {
        e.nextShotAt = time + (weapon.def.fireRate * Phaser.Math.FloatBetween(2.0, 3.2)) / ts;
      }
    }
  }
  return moving;
}

function patrol(w: AIWorld, e: Actor, time: number, dt: number, ts: number): boolean {
  const b = body(e);
  let moving = false;
  if (e.investigate) {
    // Heard something: walk over, look around, then go back to the route.
    const p = e.investigate;
    if (e.investigateUntil === 0) {
      moving = w.navTo(e, p.x, p.y, 0.6);
      e.facing = Phaser.Math.Angle.Between(e.x, e.y, p.x, p.y);
      if (!moving) e.investigateUntil = time + 2600;
    } else {
      b.setVelocity(0, 0);
      e.facing += dt * 1.6;
      if (time > e.investigateUntil) { e.investigate = null; e.investigateUntil = 0; }
    }
    e.setIcon('?', 0xffd060);
  } else if (e.patrol.length > 1) {
    const p = e.patrol[e.patrolIdx];
    const dx = p.x - e.x;
    const dy = p.y - e.y;
    if (time < e.patrolRest) {
      // a beat at each end: stop and look around
      b.setVelocity(0, 0);
      e.facing += Math.sin(time / 300) * dt * 1.2;
    } else if (Math.hypot(dx, dy) < 4) {
      e.patrolIdx = (e.patrolIdx + 1) % e.patrol.length;
      e.patrolRest = time + 500 + Math.random() * 900;
    } else {
      const a = Math.atan2(dy, dx);
      w.navTo(e, p.x, p.y, 0.45);
      e.facing = Phaser.Math.Angle.RotateTo(e.facing, a, 4 * dt);
      moving = true;
    }
  } else {
    b.setVelocity(0, 0);
  }
  const look = (e.patrol.length > 1 && time >= e.patrolRest) || e.investigate ? e.facing : e.facing + Math.sin(time / 1400) * 0.55;
  e.aim = look;

  let rate = 0;
  let seen: Actor | null = null;
  for (const c of w.crew()) {
    const d = Phaser.Math.Distance.Between(e.x, e.y, c.x, c.y);
    if (d > VISION_RANGE) continue;
    const diff = Math.abs(Phaser.Math.Angle.Wrap(Phaser.Math.Angle.Between(e.x, e.y, c.x, c.y) - look));
    let r = 0;
    if (diff < VISION_HALF_ANGLE && w.los(e.x, e.y, c.x, c.y)) r = (1.7 - d / VISION_RANGE) * 1.3;
    else if (d < 34) r = 0.7;
    if (r > rate) { rate = r; seen = c; }
  }
  if (rate > 0) e.detection = Math.min(1, e.detection + rate * dt * ts);
  else e.detection = Math.max(0, e.detection - 0.35 * dt);
  if (e.detection >= 1) w.alert(e, seen);
  else if (e.detection > 0.12) e.setIcon('?', 0xffd060);
  else if (!e.investigate) e.setIcon(null);
  if (rate > 0 && seen && e.detection > 0.5 && !e.investigate) e.investigate = new Phaser.Math.Vector2(seen.x, seen.y);
  return moving;
}

export function visionCone(e: Actor): { angle: number; len: number } {
  return { angle: e.aim, len: VISION_RANGE };
}
export const VISION = { range: VISION_RANGE, half: VISION_HALF_ANGLE };
