import Phaser from 'phaser';
import { TILE } from '../config';
import { landmarks, type Building } from './cityMap';
import type { Txt } from './ui';
import { audio } from './audio';
import { session } from './session';
import { clampMeter } from '../core/meters';
import type { Actor } from '../entities/Actor';
import type { MissionScene } from '../scenes/MissionScene';

const center = (t: number): number => t * TILE + TILE / 2;
/** A story's stage lives in session.state.items[side_<id>]: 0 not begun, 1 in progress, 2 ready to finish, 9 done. */
const DONE = 9;

export interface SidePrompt { key: object; label: string; x: number; y: number; run: () => void }
type Ask = (speaker: string, text: string, options: string[]) => Promise<string | null>;
type Sign = (x: number, y: number, text: string, color: number) => Txt;

interface Door { x: number; y: number }

/**
 * Side stories in free roam, one per person in Dez's life, each opening as the story reaches them:
 * - Ada's rent (chapter 2): Kessler the landlord wants forty dollars; pay him, or see his collectors.
 * - Rosa's coats (chapter 2): carry the winter drive across town to St. Anthony's.
 * - Lena's family grocery (chapter 3): the Flats boys come round for "insurance".
 * - Lucy's tournament (chapter 5): ten dollars to enter, and somebody to practice against.
 * Lena and Lucy keep a relationship count (items rel_lena / rel_lucy) that the endings remember.
 */
export class SideStories {
  private ada: Door | null = null;
  private rosa: Door | null = null;
  private church: Door;
  private grocery: Door;
  private wexler: Door | null = null;
  /** Who is fighting for which story right now. */
  private fights: { id: string; foes: Actor[] }[] = [];

  constructor(private s: MissionScene, plain: { b: Building; i: number }[], taken: Set<number>, sign: Sign, private ask: Ask) {
    const lm = landmarks();
    const door = (b: Building | undefined): Door | null => (b ? { x: center(b.x + b.door), y: (b.y + b.h) * TILE } : null);
    this.ada = door(lm.get("Ada's apartment"));
    this.rosa = door(lm.get("Rosa's kitchen"));
    this.wexler = door(lm.get('Hotel Wexler'));
    // the church and the grocery take two plain buildings nobody else is using, the same ones every time
    const free = plain.filter(({ i }) => !taken.has(i)).sort((p, q) => ((p.i * 53) % 97) - ((q.i * 53) % 97));
    const grocery = free.find(({ b }) => b.kind === 4) ?? free[0];
    const church = free.find((f) => f !== grocery && Math.abs(f.b.x - grocery.b.x) > 20) ?? free[1];
    this.grocery = door(grocery.b)!;
    this.church = door(church.b)!;
    taken.add(grocery.i); taken.add(church.i);
    sign(this.church.x, this.church.y - 52, "ST. ANTHONY'S", 0xe8dcc0);
    if (this.chapter >= 3) sign(this.grocery.x, this.grocery.y - 52, 'KOWALSKI GROCERY', 0xe8c070);
    // a fight that was under way when the last roam ended picks up again
    if (this.stage('ada') === 1) this.at('ada');
    if (this.stage('lena') === 1) this.at('lena');
  }

  private get chapter(): number {
    const c = session.state.chapter;
    return c === 'E' ? 99 : Number(c) || 0;
  }

  private stage(id: string): number { return session.state.items[`side_${id}`] ?? 0; }
  private set(id: string, v: number): void { session.state.items[`side_${id}`] = v; }
  private near(d: Door | null, fx: number, fy: number): boolean { return !!d && Math.abs(fx - d.x) <= 18 && fy >= d.y - 6 && fy <= d.y + 26; }
  private rel(who: 'lena' | 'lucy', n: number): void { session.state.items[`rel_${who}`] = (session.state.items[`rel_${who}`] ?? 0) + n; }
  private bark(who: string, text: string): void { this.s.hud?.bark(who, text); }

  doorPrompt(fx: number, fy: number): SidePrompt | null {
    const ch = this.chapter;
    if (this.near(this.ada, fx, fy) && ch >= 2) {
      const d = this.ada!;
      const a = this.stage('ada');
      if (a === 0 || a === 2) return { key: d, label: "Knock at Ada's", x: d.x, y: d.y - 20, run: () => void this.adaStory() };
      if (ch >= 5 && a === DONE && this.stage('lucy') !== DONE) return { key: d, label: 'Lucy wants a word', x: d.x, y: d.y - 20, run: () => void this.lucyStory() };
    }
    if (this.near(this.rosa, fx, fy) && ch >= 2 && this.stage('rosa') === 0) {
      const d = this.rosa!;
      return { key: d, label: 'Ma Rossi is waving you in', x: d.x, y: d.y - 20, run: () => void this.rosaStory() };
    }
    if (this.near(this.church, fx, fy)) {
      // the church is the church: no walking in on whatever shop this front used to be
      const d = this.church;
      if (this.stage('rosa') === 1) return { key: d, label: 'Deliver the coats to Father Bruno', x: d.x, y: d.y - 20, run: () => this.rosaDeliver() };
      return { key: d, label: "St. Anthony's", x: d.x, y: d.y - 20, run: () => this.bark('FATHER BRUNO', Phaser.Utils.Array.GetRandom(['Mass is at nine on Sunday, my son.', 'Light a candle, if you like. Rosa does.', 'The door is always open. Just not today.'])) };
    }
    if (this.near(this.grocery, fx, fy) && ch >= 3) {
      const l = this.stage('lena');
      const d = this.grocery;
      if (l === 0 || l === 2) return { key: d, label: 'Lena is behind the counter', x: d.x, y: d.y - 20, run: () => void this.lenaStory() };
    }
    return null;
  }

  /** Side stories with something waiting, for the map. */
  mapMarks(): { x: number; y: number; color: number; label: string }[] {
    const t = (v: number): number => Math.floor(v / TILE);
    const out: { x: number; y: number; color: number; label: string }[] = [];
    const add = (d: Door | null, when: boolean): void => { if (d && when) out.push({ x: t(d.x), y: t(d.y), color: 0xe8a0c0, label: 'Somebody needs you' }); };
    const ch = this.chapter;
    add(this.ada, ch >= 2 && ([0, 2].includes(this.stage('ada')) || (ch >= 5 && this.stage('ada') === DONE && this.stage('lucy') !== DONE)));
    add(this.wexler, this.stage('ada') === 1);
    add(this.rosa, ch >= 2 && this.stage('rosa') === 0);
    add(this.church, this.stage('rosa') === 1);
    add(this.grocery, ch >= 3 && this.stage('lena') !== DONE);
    return out;
  }

  // ================= Ada =================
  private async adaStory(): Promise<void> {
    const st = session.state;
    if (this.stage('ada') === 2) {
      await this.ask('ADA', "Kessler came by himself this morning. Hat in his hands. Says the rent's paid through the spring. What did you do?", ['Asked nicely.']);
      this.set('ada', DONE);
      this.rel('lucy', 1);
      this.bark('LUCY', "(from the other room) He did NOT ask nicely.");
      return;
    }
    const pick = await this.ask('ADA', "Kessler raised the rent again. Forty dollars by Friday or Lucy and I are on the street. His two boys came round to make sure I understood.", [
      ...(st.money >= 40 ? ['Here. Forty dollars.'] : []),
      'Where do I find his boys?',
      'Not now, Ada.',
    ]);
    if (!pick || pick.startsWith('Not')) return;
    if (pick.startsWith('Here')) {
      st.money -= 40;
      audio.pickup();
      this.set('ada', DONE);
      this.rel('lucy', 1);
      this.bark('ADA', "...Thank you, Dez. Don't tell Lucy. She'll want to pay you back.");
      return;
    }
    this.set('ada', 1);
    this.bark('ADA', "They drink at the Hotel Wexler. Dez. Don't do anything that sends you back.");
    this.s.hud?.toast("Kessler's collectors: Hotel Wexler, Lakeshore");
    this.at('ada');
  }

  // ================= Lena =================
  private async lenaStory(): Promise<void> {
    if (this.stage('lena') === 2) {
      await this.ask('LENA', "Papa wants to give you free bread for life. I told him you'd only take the rye. ...Thank you. Tell Marco I said so. Actually, don't. I'll tell him.", ['Rye it is.']);
      this.set('lena', DONE);
      this.rel('lena', 2);
      session.state.meters.MO_HOPE = clampMeter(session.state.meters.MO_HOPE + 3);
      this.s.hud?.toast("Mo's hope +3");
      return;
    }
    const pick = await this.ask('LENA', "Flats boys come every Saturday for 'insurance'. Papa pays because he's scared. They're out front right now, waiting for him.", [
      "We'll run them off.",
      'Not today, Lena.',
    ]);
    if (pick !== "We'll run them off.") return;
    this.set('lena', 1);
    this.at('lena');
  }

  // ================= Lucy =================
  private async lucyStory(): Promise<void> {
    const st = session.state;
    const pick = await this.ask('LUCY', "There's a tournament at the library Saturday. Ten dollars to enter. Aunt Ada says no. I need somebody to practice against. And ten dollars.", [
      ...(st.money >= 10 ? ["Here's ten. Set up the board."] : []),
      "I'm short, kid. Next time.",
    ]);
    if (!pick?.startsWith('Here')) return;
    st.money -= 10;
    await this.s.openOverlay('Minigame', { id: 'chess' });
    this.set('lucy', DONE);
    this.rel('lucy', 2);
    this.bark('LUCY', "If I win, I'm putting the trophy on YOUR shelf. So you have to look at it.");
  }

  // ================= Rosa =================
  private async rosaStory(): Promise<void> {
    const pick = await this.ask('ROSA', "Desmond. Coats for the winter drive, for Father Bruno at St. Anthony's. My back won't carry them across town and Marco forgets. You won't forget.", [
      "I'll take them.",
      'Later, Mrs. Rossi.',
    ]);
    if (pick !== "I'll take them.") return;
    this.set('rosa', 1);
    this.s.hud?.toast("Carry the coats to St. Anthony's");
  }

  private rosaDeliver(): void {
    this.set('rosa', DONE);
    session.state.items.medkitBonus = 1;
    audio.bell();
    this.bark('FATHER BRUNO', "Rosa's coats! Bless her. Take this, my son. Rosa says you need it more than the poor do.");
    this.s.hud?.toast("Rosa's first-aid tin: one more medkit on every job");
  }

  // ================= fights =================
  /** Put a story's heavies on the street: Kessler's two collectors at the Wexler, three Flats boys at the grocery. */
  private at(id: 'ada' | 'lena'): void {
    const d = id === 'ada' ? this.wexler : this.grocery;
    if (!d) { this.set(id, 2); return; }
    const kinds = id === 'ada' ? ['goon', 'goon'] : ['thug', 'thugBlackjack', 'thug'];
    const foes: Actor[] = [];
    kinds.forEach((k, n) => {
      const e = this.s.spawnCityEnemy(k, Math.floor(d.x / TILE) + n - 1, Math.floor((d.y + 22) / TILE), `side_${id}`);
      if (e) foes.push(e);
    });
    this.fights.push({ id, foes });
  }

  update(): void {
    for (const f of [...this.fights]) {
      if (f.foes.some((e) => e.alive && !['down', 'dead', 'fled', 'surrender'].includes(e.state))) continue;
      this.fights.splice(this.fights.indexOf(f), 1);
      this.set(f.id, 2);
      audio.pickup();
      if (f.id === 'ada') { this.bark('DEZ', "Tell Kessler the rent's paid. Through the spring."); this.s.hud?.toast("Go back to Ada's"); }
      else { this.bark('DEZ', "And stay off the Row!"); this.s.hud?.toast('Go back in and see Lena'); }
    }
  }

  /** Things the ending remembers. */
  static epilogue(): string[] {
    const it = session.state.items;
    const out: string[] = [];
    if ((it.rel_lucy ?? 0) >= 3) out.push('Lucy Carter won the city chess title in 1944.');
    if ((it.rel_lena ?? 0) >= 2) out.push('The Kowalski grocery never paid the Flats boys again.');
    if (it.side_rosa === DONE) out.push("Rosa Rossi's winter coat drive ran every year until 1960.");
    return out;
  }
}

