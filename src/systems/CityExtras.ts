import Phaser from 'phaser';
import { TILE, WIDTH } from '../config';
import { DARK_DEPTH } from './Lighting';
import { cityMap, landmarks, BANK_KIND, POLICE_KIND, LAUNDRY_KIND, CITY_ROWS, type Building } from './cityMap';
import { txt, type Txt } from './ui';
import { audio } from './audio';
import { session } from './session';
import { runDialogue } from '../scenes/DialogueScene';
import type { Dialogue, DialogueChoice } from '../core/dialogueRunner';
import type { MissionScene } from '../scenes/MissionScene';
import { SideStories } from './SideStories';

const center = (t: number): number => t * TILE + TILE / 2;

/** What the free-roam city needs from CityLife (kept narrow so the two stay separate). */
export interface CityHost {
  readonly wanted: number;
  readonly driving: unknown;
  readonly inside: unknown;
  crime(stars: number): void;
  copWatching(x: number, y: number): boolean;
}

/** Storefronts the crew can lean on, and what they're called on the sign. */
const RACKET_KINDS: Record<number, string> = { 0: 'diner', 1: 'bar', 3: 'barbershop', 4: 'grocery' };
const SAFE_PRICES = [80, 140, 200];
const RACKET_CAP = 60;
/** One game hour passes every this many real milliseconds. */
const HOUR_MS = 30000;

interface Racket { b: Building; i: number; name: string; x: number; y: number; sign: Txt; underAttack: number; attackers: number }
interface Safe { b: Building; i: number; x: number; y: number; price: number; sign: Txt }

/**
 * The parts of the city that make it worth living in between jobs:
 * - safehouses to buy (rest: heal and save; a stash for cash),
 * - rackets: lean on a shopkeeper, collect what builds up, defend it when the Ferros move in,
 * - the clock: the city goes from day to night and back, and the night is meaner,
 * - taxi stands, for getting across town,
 * - wanted posters that go up as your name gets around.
 */
export class CityExtras {
  private rackets: Racket[] = [];
  private safes: Safe[] = [];
  private taxis: { x: number; y: number }[] = [];
  private clock!: Txt;
  private hour: number;
  private startedAt: number;
  private nextAttack: number;
  private attackMarker: Phaser.GameObjects.Graphics;
  private accrueAt = 0;
  private side: SideStories;

  constructor(private s: MissionScene, private host: CityHost) {
    const city = cityMap();
    const items = session.state.items;
    const special = new Set<Building>([...landmarks().values()]);
    const plain = city.buildings
      .map((b, i) => ({ b, i }))
      .filter(({ b }) => !special.has(b) && ![BANK_KIND, POLICE_KIND, LAUNDRY_KIND].includes(b.kind) && b.y + b.h < CITY_ROWS);
    const order = (i: number): number => (i * 37) % 101;

    // safehouses: one in each third of town, west to east
    const cols = Math.max(...city.buildings.map((b) => b.x + b.w));
    for (let third = 0; third < 3; third++) {
      const pick = plain.filter(({ b }) => b.x >= (cols * third) / 3 && b.x < (cols * (third + 1)) / 3 && !(b.kind in RACKET_KINDS))
        .sort((p, q) => order(p.i) - order(q.i))[0];
      if (!pick) continue;
      const x = center(pick.b.x + pick.b.door);
      const y = (pick.b.y + pick.b.h) * TILE;
      const owned = !!items[`safe_${pick.i}`];
      const sign = this.sign(x, y - 40, owned ? 'YOUR PLACE' : `ROOMS TO LET $${SAFE_PRICES[third]}`, owned ? 0x9fc27a : 0xe8dcc0);
      this.safes.push({ b: pick.b, i: pick.i, x, y, price: SAFE_PRICES[third], sign });
    }
    // rackets: six storefronts spread across town
    const shops = plain.filter(({ b, i }) => b.kind in RACKET_KINDS && !this.safes.some((s) => s.i === i)).sort((p, q) => order(p.i) - order(q.i)).slice(0, 6);
    for (const { b, i } of shops) {
      const x = center(b.x + b.door);
      const y = (b.y + b.h) * TILE;
      const name = RACKET_KINDS[b.kind];
      const r: Racket = { b, i, name, x, y, sign: this.sign(x, y - 52, '', 0x9fc27a), underAttack: 0, attackers: 0 };
      this.rackets.push(r);
      this.refreshRacket(r);
    }
    // side stories: Ada, Rosa, Lena and Lucy
    const taken = new Set<number>([...this.safes.map((sf) => sf.i), ...this.rackets.map((r) => r.i)]);
    this.side = new SideStories(s, plain, taken, (x, y, t, c) => this.sign(x, y - 0, t, c), (sp, t, o) => this.ask(sp, t, o));
    // taxi stands, by the curb, a few blocks apart
    const curbs = city.sidewalks.filter(([sx, sy]) => sy < CITY_ROWS && (sx * 13 + sy * 7) % 157 === 0);
    for (const [tx, ty] of curbs) {
      if (this.taxis.some((t) => Math.hypot(t.x - center(tx), t.y - center(ty)) < 400)) continue;
      const x = center(tx);
      const y = center(ty);
      s.add.rectangle(x, y - 12, 2, 22, 0x2a2a2a).setDepth(y);
      s.add.rectangle(x, y - 24, 20, 9, 0xf0c020).setStrokeStyle(1, 0x2a2010).setDepth(y + 1);
      txt(s, x, y - 24, 'TAXI', 0x1a1408).setOrigin(0.5).setDepth(y + 2);
      this.taxis.push({ x, y });
      if (this.taxis.length >= 6) break;
    }
    // wanted posters: the more trouble you've been, the more walls have your face
    this.posters(city.buildings);

    // the clock: each free roam picks up at a different hour
    this.hour = (9 + (session.state.step * 5 + Number(session.state.chapter) * 3 || 0)) % 24;
    this.startedAt = s.time.now;
    this.clock = txt(s, WIDTH - 60, 70, '', 0xe8dcc0).setScrollFactor(0).setDepth(DARK_DEPTH + 21);
    this.nextAttack = s.time.now + Phaser.Math.Between(70000, 120000);
    this.attackMarker = s.add.graphics().setDepth(DARK_DEPTH + 3);
    this.applyLight();
  }

  private sign(x: number, y: number, text: string, color: number): Txt {
    const t = txt(this.s, x, y, text, color).setOrigin(0.5).setDepth(-88);
    const bg = this.s.add.rectangle(x, y, Math.max(8, t.width + 8), t.height + 5, 0x1a1214, 0.92).setStrokeStyle(1, 0x5a4a3a).setDepth(-89);
    t.on('changed', () => bg.setSize(t.width + 8, t.height + 5));
    t.setData('bg', bg);
    return t;
  }

  private setSign(t: Txt, text: string, color: number): void {
    t.setText(text).setTint(color);
    const bg = t.getData('bg') as Phaser.GameObjects.Rectangle;
    bg.setSize(t.width + 8, t.height + 5).setVisible(!!text);
    t.setVisible(!!text);
  }

  // ================= the clock =================
  /** The hour of day, 0..24 (fractional). */
  get time(): number {
    return (this.hour + (this.s.time.now - this.startedAt) / HOUR_MS) % 24;
  }

  get isNight(): boolean {
    const h = this.time;
    return h >= 20 || h < 6;
  }

  /** Darkness by the hour: bright noon, dusky evening, black small hours. */
  private darkness(): number {
    const h = this.time;
    if (h >= 8 && h < 17) return 0.04;
    if (h >= 17 && h < 21) return 0.04 + ((h - 17) / 4) * 0.48;
    if (h >= 5 && h < 8) return 0.52 - ((h - 5) / 3) * 0.48;
    return 0.52;
  }

  private applyLight(): void {
    this.s.setAmbient(this.darkness());
  }

  private clockText(): string {
    const h = this.time;
    const hh = Math.floor(h);
    const mm = Math.floor((h - hh) * 6) * 10;
    return `${((hh + 11) % 12) + 1}:${String(mm).padStart(2, '0')} ${hh < 12 ? 'AM' : 'PM'}`;
  }

  // ================= posters =================
  private posters(buildings: Building[]): void {
    const heat = session.state.items.notoriety ?? 0;
    if (heat < 3) return;
    const every = heat >= 12 ? 2 : heat >= 6 ? 4 : 7;
    const reward = Math.min(5000, 100 * heat);
    buildings.forEach((b, i) => {
      if (i % every !== 0 || b.y + b.h >= CITY_ROWS) return;
      const x = (b.x + 1) * TILE + 4;
      const y = (b.y + b.h) * TILE - 24;
      const g = this.s.add.graphics().setDepth(-88);
      g.fillStyle(0xe8dcb8, 1).fillRect(x, y, 13, 17);
      g.fillStyle(0x2a2018, 1).fillRect(x + 1, y + 1, 11, 2);
      g.fillStyle(0x6a5a48, 1).fillRect(x + 3, y + 4, 7, 7);
      g.fillStyle(0x2a2018, 1).fillRect(x + 4, y + 5, 5, 3);
      g.fillStyle(0x8a2a20, 1).fillRect(x + 2, y + 13, 9, 2);
    });
    if (heat >= 6) this.s.time.delayedCall(3000, () => this.s.hud?.toast(`Your face is on the walls. $${reward} reward.`));
  }

  /** Called when the police want you: your name gets around. */
  notoriety(stars: number): void {
    const items = session.state.items;
    items.notoriety = (items.notoriety ?? 0) + stars;
  }

  // ================= rackets =================
  private refreshRacket(r: Racket): void {
    const items = session.state.items;
    const owned = !!items[`racket_${r.i}`];
    const cash = items[`racketCash_${r.i}`] ?? 0;
    this.setSign(r.sign, owned ? (r.underAttack ? 'UNDER ATTACK!' : `YOURS  $${cash}`) : '', r.underAttack ? 0xd8343a : 0x9fc27a);
  }

  private ownedRackets(): Racket[] {
    return this.rackets.filter((r) => session.state.items[`racket_${r.i}`]);
  }

  // ================= prompts =================
  /** A door the extras care about (a safehouse, a racket) takes over the plain "go inside". */
  doorPrompt(fx: number, fy: number): { key: object; label: string; x: number; y: number; run: () => void } | null {
    if (this.host.driving || this.host.inside) return null;
    const side = this.side.doorPrompt(fx, fy);
    if (side) return side;
    const st = session.state;
    for (const sf of this.safes) {
      if (Math.abs(fx - sf.x) > 18 || fy < sf.y - 6 || fy > sf.y + 26) continue;
      if (!st.items[`safe_${sf.i}`]) {
        return { key: sf, label: st.money >= sf.price ? `Rent the rooms upstairs ($${sf.price})` : `Rooms to let: $${sf.price} (you're short)`, x: sf.x, y: sf.y - 20, run: () => this.buySafe(sf) };
      }
      return { key: sf, label: 'Your place: rest, save, stash', x: sf.x, y: sf.y - 20, run: () => void this.safeMenu(sf) };
    }
    for (const r of this.rackets) {
      if (Math.abs(fx - r.x) > 18 || fy < r.y - 6 || fy > r.y + 26) continue;
      const owned = !!st.items[`racket_${r.i}`];
      if (!owned) return { key: r, label: `Lean on the ${r.name} owner (protection)`, x: r.x, y: r.y - 20, run: () => this.leanOn(r) };
      const cash = st.items[`racketCash_${r.i}`] ?? 0;
      if (cash > 0) return { key: r, label: `Collect from the ${r.name} ($${cash})`, x: r.x, y: r.y - 20, run: () => this.collect(r) };
      return null; // nothing to collect: walk in as usual
    }
    return null;
  }

  /** E by a taxi stand. */
  cornerPrompt(fx: number, fy: number): { key: object; label: string; x: number; y: number; run: () => void } | null {
    if (this.host.driving || this.host.inside) return null;
    for (const t of this.taxis) {
      if (Phaser.Math.Distance.Between(fx, fy, t.x, t.y) > 28) continue;
      return { key: t, label: this.host.wanted ? "Taxi (not with the cops on you)" : 'Hail a cab ($5)', x: t.x, y: t.y - 30, run: () => void this.taxi() };
    }
    return null;
  }

  // ================= safehouses =================
  private buySafe(sf: Safe): void {
    const st = session.state;
    if (st.money < sf.price) { this.s.hud?.bark('LANDLADY', "Rent's up front, mister. Come back with the money."); return; }
    st.money -= sf.price;
    st.items[`safe_${sf.i}`] = 1;
    audio.pickup();
    this.setSign(sf.sign, 'YOUR PLACE', 0x9fc27a);
    this.s.hud?.bark('LANDLADY', "Second floor, end of the hall. No visitors after ten.");
    this.s.hud?.toast('Safehouse: rest to heal and save, stash your cash');
  }

  private async safeMenu(sf: Safe): Promise<void> {
    const st = session.state;
    const stash = st.items.stash ?? 0;
    const pick = await this.ask('YOUR PLACE', `A bed, a hot plate and a loose floorboard. $${stash} under it.`, [
      'Sleep it off (heal, save the game)',
      ...(st.money > 0 ? [`Hide your cash under the floor ($${st.money})`] : []),
      ...(stash > 0 ? [`Take the stash ($${stash})`] : []),
      'Leave',
    ]);
    if (!pick || pick === 'Leave') return;
    if (pick.startsWith('Sleep')) {
      for (const c of this.s.party) if (c.alive) c.hp = c.maxHp;
      this.s.party.forEach((c) => c.setBlood?.(0));
      this.hour = (this.time + 8) % 24;
      this.startedAt = this.s.time.now;
      session.saves.save('auto', session.state, session.label());
      this.s.cameras.main.fadeOut(500);
      this.s.time.delayedCall(700, () => { this.s.cameras.main.fadeIn(600); this.applyLight(); this.s.hud?.toast('Slept 8 hours. Game saved.'); });
    } else if (pick.startsWith('Hide')) {
      st.items.stash = stash + st.money;
      st.money = 0;
      audio.click();
      this.s.hud?.toast(`Stashed. $${st.items.stash} under the floor.`);
    } else if (pick.startsWith('Take')) {
      st.money += stash;
      st.items.stash = 0;
      audio.pickup();
    }
  }

  // ================= rackets =================
  /** Lean on a shopkeeper: with a gun showing he pays; without, he laughs. A cop who sees it gives you a star. */
  private leanOn(r: Racket): void {
    const me = this.s.active;
    if (!me.armed) {
      this.s.hud?.bark('SHOPKEEPER', Phaser.Utils.Array.GetRandom(['Protection? From what, you? Get lost.', "I pay the Ferros already. Beat it, kid.", "Come back when you're somebody."]));
      this.s.hud?.toast('Show him a gun first');
      return;
    }
    session.state.items[`racket_${r.i}`] = 1;
    session.state.items[`racketCash_${r.i}`] = 0;
    audio.punch();
    this.s.hud?.bark('SHOPKEEPER', Phaser.Utils.Array.GetRandom(['Alright, alright! Twenty a week, Fridays.', "Okay! Okay. Whatever you say.", 'Just keep the Ferros off my back, huh?']));
    this.s.hud?.toast(`The ${r.name} pays you now. Collect at the door.`);
    if (this.host.copWatching(me.x, me.y)) this.host.crime(1);
    this.refreshRacket(r);
  }

  private collect(r: Racket): void {
    const items = session.state.items;
    const cash = items[`racketCash_${r.i}`] ?? 0;
    session.state.money += cash;
    items[`racketCash_${r.i}`] = 0;
    audio.pickup();
    this.s.hud?.toast(`Collected $${cash} from the ${r.name}`);
    this.refreshRacket(r);
  }

  /** Every so often the Ferros hit one of your rackets: get there and run them off, or lose it. */
  private startAttack(time: number): void {
    const mine = this.ownedRackets().filter((r) => !r.underAttack);
    if (!mine.length || this.host.wanted) return;
    const r = Phaser.Utils.Array.GetRandom(mine);
    r.underAttack = time + 100000;
    r.attackers = 0;
    this.refreshRacket(r);
    audio.alarm?.();
    this.s.hud?.bark('RUNNER', `Ferros are shaking down your ${r.name}! Get over there before they take it!`);
  }

  private updateAttacks(time: number): void {
    const me = this.s.active;
    for (const r of this.rackets) {
      if (!r.underAttack) continue;
      // they show up when you get close
      if (!r.attackers && Phaser.Math.Distance.Between(me.x, me.y, r.x, r.y) < 280) {
        for (let k = 0; k < 3; k++) {
          const e = this.s.spawnCityEnemy(k === 2 ? 'ferro' : Math.random() < 0.5 ? 'thug' : 'thugBlackjack', Math.floor(r.x / TILE) + k - 1, Math.floor((r.y + 18) / TILE), 'racket');
          e?.setData('racket', r.i);
        }
        r.attackers = 3;
        this.s.hud?.bark('FERRO', "This is Ferro territory now. Beat it!");
      }
      if (r.attackers) {
        const left = this.s.enemies.filter((e) => e.alive && e.getData('racket') === r.i && !['down', 'dead', 'fled'].includes(e.state)).length;
        if (!left) {
          r.underAttack = 0;
          r.attackers = 0;
          session.state.money += 15;
          audio.pickup();
          this.s.hud?.toast(`Ran the Ferros off the ${r.name}. The owner slips you $15.`);
          this.refreshRacket(r);
          continue;
        }
      }
      if (time > r.underAttack) {
        r.underAttack = 0;
        delete session.state.items[`racket_${r.i}`];
        delete session.state.items[`racketCash_${r.i}`];
        this.s.hud?.toast(`Too late. The Ferros took the ${r.name}.`);
        this.refreshRacket(r);
      }
    }
    // a red diamond over any racket under attack
    const g = this.attackMarker;
    g.clear();
    for (const r of this.rackets) {
      if (!r.underAttack) continue;
      const pulse = 5 + Math.sin(time / 150) * 1.5;
      g.fillStyle(0xd8343a, 0.9).fillTriangle(r.x, r.y - 74 - pulse, r.x - pulse, r.y - 74, r.x + pulse, r.y - 74).fillTriangle(r.x, r.y - 74 + pulse, r.x - pulse, r.y - 74, r.x + pulse, r.y - 74);
    }
  }

  /** The rackets you hold pay into the till while you're out and about (up to a cap each). */
  private accrue(time: number): void {
    if (time < this.accrueAt) return;
    this.accrueAt = time + 6000;
    const items = session.state.items;
    for (const r of this.ownedRackets()) {
      if (r.underAttack) continue;
      items[`racketCash_${r.i}`] = Math.min(RACKET_CAP, (items[`racketCash_${r.i}`] ?? 0) + 1);
      this.refreshRacket(r);
    }
  }

  /** Where the racket under attack is, for the HUD arrow. */
  attackTarget(): { x: number; y: number } | null {
    const r = this.rackets.find((o) => o.underAttack);
    return r ? { x: r.x, y: r.y - 20 } : null;
  }

  // ================= taxis =================
  private async taxi(): Promise<void> {
    const st = session.state;
    if (this.host.wanted) { this.s.hud?.bark('CABBIE', "Not with the cops on your tail, pal. Get lost."); return; }
    if (st.money < 5) { this.s.hud?.bark('CABBIE', "Five bucks, flat. You ain't got it."); return; }
    const dests: { label: string; x: number; y: number }[] = [];
    let ownSafe = false;
    const job = this.s.city?.jobMarker();
    if (job) dests.push({ label: 'The next job', x: job.x, y: job.y + 24 });
    for (const sf of this.safes) if (st.items[`safe_${sf.i}`] && !ownSafe) { ownSafe = true; dests.push({ label: 'Your place', x: sf.x, y: sf.y + 18 }); }
    const station = cityMap().buildings.find((b) => b.kind === POLICE_KIND);
    if (station) dests.push({ label: 'The 3rd Precinct', x: center(station.x + station.door), y: (station.y + station.h) * TILE + 18 });
    const bank = cityMap().buildings.find((b) => b.kind === BANK_KIND);
    if (bank) dests.push({ label: 'The bank', x: center(bank.x + bank.door), y: (bank.y + bank.h) * TILE + 18 });
    // the dialogue box holds four lines: three places and a way out
    dests.splice(3);
    const pick = await this.ask('CABBIE', "Where to? Five bucks anywhere in town.", [...dests.map((d) => d.label), 'Never mind']);
    const d = dests.find((o) => o.label === pick);
    if (!d) return;
    st.money -= 5;
    const me = this.s.active;
    this.s.inCutscene = true;
    this.s.cameras.main.fadeOut(400);
    this.s.time.delayedCall(500, () => {
      (me.body as Phaser.Physics.Arcade.Body).reset(d.x, d.y);
      for (const c of this.s.crew()) if (c !== me) (c.body as Phaser.Physics.Arcade.Body).reset(d.x + 14, d.y + 6);
      this.hour = (this.time + 0.5) % 24;
      this.startedAt = this.s.time.now;
      this.s.cameras.main.fadeIn(500);
      this.s.inCutscene = false;
      this.s.hud?.toast(`Dropped off: ${d.label}`);
    });
  }

  /** For the map (M): your places, the rackets, the cab stands, the side stories, in tiles. */
  mapMarks(): { x: number; y: number; color: number; label?: string; shape?: 'dot' | 'star' | 'square' }[] {
    const t = (v: number): number => Math.floor(v / TILE);
    const items = session.state.items;
    return [
      ...this.safes.map((sf) => items[`safe_${sf.i}`] ? { x: t(sf.x), y: t(sf.y), color: 0x9fc27a, label: 'Your place', shape: 'square' as const } : { x: t(sf.x), y: t(sf.y), color: 0x6a7a5a, label: 'Rooms to let', shape: 'square' as const }),
      ...this.rackets.map((r) => ({ x: t(r.x), y: t(r.y), color: r.underAttack ? 0xd8343a : items[`racket_${r.i}`] ? 0xffb347 : 0x8a7050, label: items[`racket_${r.i}`] ? 'Your racket' : 'Storefront' })),
      ...this.taxis.map((c) => ({ x: t(c.x), y: t(c.y), color: 0xf0c020, label: 'Taxi' })),
      ...this.side.mapMarks(),
    ];
  }

  // ================= a little menu =================
  private async ask(speaker: string, text: string, options: string[]): Promise<string | null> {
    const flags = session.state.flags;
    const choices: DialogueChoice[] = options.map((o, i) => ({ text: o, next: null, effects: { flags: { [`__ASK_${i}`]: true } } }));
    const d: Dialogue = { start: 'a', nodes: { a: { speaker, text, choices } } };
    await runDialogue(this.s, d);
    let picked: string | null = null;
    options.forEach((o, i) => { if (flags[`__ASK_${i}`]) picked = o; delete flags[`__ASK_${i}`]; });
    return picked;
  }

  // ================= every frame =================
  update(time: number): void {
    this.clock.setText(this.clockText() + (this.isNight ? '  night' : ''));
    if (Math.floor(time / 1000) !== Math.floor((time - 16) / 1000)) this.applyLight();
    this.accrue(time);
    if (time > this.nextAttack) { this.nextAttack = time + Phaser.Math.Between(100000, 160000); this.startAttack(time); }
    this.updateAttacks(time);
    this.side.update();
  }

  destroy(): void {
    this.clock.destroy();
  }
}
