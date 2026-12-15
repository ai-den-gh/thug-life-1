import weaponsData from '../data/weapons.json';

export interface WeaponDef {
  name: string; damage: number; fireRate: number;
  melee?: boolean; range?: number; knockback?: number; takedown?: boolean;
  magazine?: number; reserve?: number; spread?: number; speed?: number; reload?: number;
  pellets?: number; auto?: boolean; silenced?: boolean; dual?: boolean;
}

export const WEAPONS = weaponsData as Record<string, WeaponDef>;

export class WeaponState {
  readonly def: WeaponDef;
  mag: number;
  reserve: number;
  nextShot = 0;
  reloadUntil = 0;
  dualSide = 1;

  constructor(readonly id: string, infinite = false) {
    this.def = WEAPONS[id];
    if (!this.def) throw new Error(`Unknown weapon ${id}`);
    this.mag = this.def.magazine ?? 0;
    this.reserve = infinite ? 9999 : this.def.reserve ?? 0;
  }

  get melee(): boolean { return !!this.def.melee; }
  get reloading(): boolean { return this.reloadUntil > 0; }

  update(now: number): boolean {
    if (this.reloadUntil && now >= this.reloadUntil) {
      const need = (this.def.magazine ?? 0) - this.mag;
      const take = Math.min(need, this.reserve);
      this.mag += take;
      this.reserve -= take;
      this.reloadUntil = 0;
      return true;
    }
    return false;
  }

  /** A gun that hasn't been cleaned can jam; R clears it. */
  jammed = false;

  startReload(now: number): boolean {
    if (this.melee || this.reloading || this.mag >= (this.def.magazine ?? 0) || this.reserve <= 0) return false;
    this.reloadUntil = now + (this.def.reload ?? 1500);
    return true;
  }

  /** Returns 'ok', 'wait' or 'empty'. Consumes a round on 'ok'. */
  tryFire(now: number, rateMul = 1): 'ok' | 'wait' | 'empty' {
    if (now < this.nextShot || this.reloading) return 'wait';
    if (!this.melee) {
      if (this.mag <= 0) return 'empty';
      this.mag--;
    }
    this.nextShot = now + this.def.fireRate * rateMul;
    this.dualSide *= -1;
    return 'ok';
  }

  addMagazine(): void {
    this.reserve += this.def.magazine ?? 0;
  }

  soundKind(): 'pistol' | 'smg' | 'shotgun' | 'rifle' | 'silenced' {
    if (this.def.silenced) return 'silenced';
    if (this.def.pellets) return 'shotgun';
    if (this.def.auto) return 'smg';
    if ((this.def.damage ?? 0) >= 80) return 'rifle';
    return 'pistol';
  }
}
