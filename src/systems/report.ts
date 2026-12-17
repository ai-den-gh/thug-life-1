import Phaser from 'phaser';
import { HEIGHT, WIDTH } from '../config';
import { txt } from './ui';
import { audio } from './audio';

/** What happened on a job, for the report card. */
export interface JobStats {
  id: string;
  title: string;
  place: string;
  ms: number;
  kills: number;
  knockouts: number;
  hurt: number;
  maxHp: number;
  downs: number;
  /** A stealth job: was it kept quiet? (undefined: not a stealth job) */
  quiet?: boolean;
  enemies: number;
}

export const MEDALS = ['', 'BRONZE', 'SILVER', 'GOLD'] as const;
const MEDAL_COLOR = [0, 0xc0783a, 0xc8ccd8, 0xffc850];
const KEY = 'brickrow.medal.';

/** Best medal on a job so far (0 none, 1 bronze, 2 silver, 3 gold). */
export function bestMedal(id: string): number {
  try { return Number(localStorage.getItem(KEY + id)) || 0; } catch { return 0; }
}

/** How many golds you hold, of how many jobs you've medalled. */
export function medalTally(): { gold: number; any: number } {
  let gold = 0, any = 0;
  try {
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i)!;
      if (!k.startsWith(KEY)) continue;
      any++;
      if (localStorage.getItem(k) === '3') gold++;
    }
  } catch { /* ignore */ }
  return { gold, any };
}

/**
 * Score a job: one point for each of
 * - under par time (a minute and a half, plus 12 seconds a head),
 * - taking little damage (a fifth of the crew's health or less),
 * - kept it quiet (stealth jobs), or nobody went down (everything else).
 * Bronze for finishing, silver for two, gold for all three.
 */
export function grade(s: JobStats): { medal: number; checks: [string, boolean][] } {
  const par = 90000 + s.enemies * 12000;
  const checks: [string, boolean][] = [
    [`Under ${fmt(par)}`, s.ms <= par],
    ['Barely a scratch', s.hurt <= s.maxHp * 0.2],
    s.quiet !== undefined ? ['Nobody heard a thing', s.quiet] : ['Nobody went down', s.downs === 0],
  ];
  const n = checks.filter(([, ok]) => ok).length;
  return { medal: n >= 3 ? 3 : n === 2 ? 2 : 1, checks };
}

function fmt(ms: number): string {
  const sec = Math.round(ms / 1000);
  return `${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, '0')}`;
}

function waitKey(scene: Phaser.Scene, minMs: number): Promise<void> {
  return new Promise((res) => {
    scene.time.delayedCall(minMs, () => {
      const go = (): void => { scene.input.off('pointerdown', go); scene.input.keyboard?.off('keydown', go); res(); };
      scene.input.on('pointerdown', go);
      scene.input.keyboard?.on('keydown', go);
    });
  });
}

/** The morning paper on a stealth job: how the city heard about it depends on how it went. */
function headline(s: JobStats): [string, string] {
  const place = s.place.toUpperCase();
  if (s.quiet) return ['POLICE BAFFLED', `Break-in at ${s.place}: "Nobody saw a thing"`];
  if (s.kills >= 4) return [`MASSACRE AT ${place}`.slice(0, 30), `${s.kills} dead. Police promise arrests.`];
  return [`GUNFIRE AT ${place}`.slice(0, 30), 'Witnesses describe "a war" in the street'];
}

/**
 * After a job: the front page (stealth jobs), then the report card with a medal. Drawn in the given
 * overlay scene (the Cinema scene, which doesn't zoom), cleared when done.
 */
export async function showReport(scene: Phaser.Scene, s: JobStats): Promise<void> {
  const made: Phaser.GameObjects.GameObject[] = [];
  const add = <T extends Phaser.GameObjects.GameObject>(o: T): T => { made.push(o); return o; };
  const depth = 5000;
  if (s.quiet !== undefined) {
    const [h, sub] = headline(s);
    const p = scene.add.container(WIDTH / 2, HEIGHT / 2).setDepth(depth);
    add(p);
    p.add(scene.add.rectangle(0, 0, 260, 170, 0xe8dcc0).setStrokeStyle(1, 0x5a4a3a));
    p.add(txt(scene, 0, -76, 'THE PORT ASHBY HERALD', 0x2a2018).setOrigin(0.5, 0));
    p.add(scene.add.rectangle(0, -64, 240, 1, 0x2a2018));
    const ht = txt(scene, 0, -56, h, s.quiet ? 0x2a2018 : 0xb02020, 2).setOrigin(0.5, 0);
    if (ht.width > 244) ht.setScale(244 / ht.width);
    p.add(ht);
    p.add(txt(scene, 0, -30, sub, 0x2a2018).setOrigin(0.5, 0).setMaxWidth(236));
    for (let i = 0; i < 7; i++) p.add(scene.add.rectangle(-60, -6 + i * 8, 104, 2, 0x8a7a60));
    p.add(scene.add.rectangle(60, 16, 96, 56, 0x8a7a60));
    p.setScale(0.05).setAngle(-540);
    audio.whoosh();
    scene.tweens.add({ targets: p, scale: 1, angle: -3, duration: 650, ease: 'Cubic.easeOut', onComplete: () => audio.punch() });
    await waitKey(scene, 1100);
    scene.tweens.add({ targets: p, alpha: 0, duration: 200 });
  }
  const { medal, checks } = grade(s);
  const best = bestMedal(s.id);
  if (medal > best) try { localStorage.setItem(KEY + s.id, String(medal)); } catch { /* ignore */ }
  add(scene.add.rectangle(0, 0, WIDTH, HEIGHT, 0x000000, 0.6).setOrigin(0).setDepth(depth));
  const box = add(scene.add.rectangle(WIDTH / 2, HEIGHT / 2, 300, 176, 0x14100c, 0.96).setStrokeStyle(1, 0x5a4a3a).setDepth(depth));
  void box;
  const T = (x: number, y: number, t: string, c: number, sc = 1): Phaser.GameObjects.BitmapText => add(txt(scene, x, y, t, c, sc).setDepth(depth + 1));
  const L = WIDTH / 2 - 138;
  T(WIDTH / 2, HEIGHT / 2 - 80, 'JOB DONE', 0xe8dcc0, 2).setOrigin(0.5, 0);
  T(WIDTH / 2, HEIGHT / 2 - 60, s.title, 0x8a8070).setOrigin(0.5, 0).setMaxWidth(280);
  const rows: [string, string][] = [
    ['Time', fmt(s.ms)],
    ['Put down', `${s.kills} dead, ${s.knockouts} out cold`],
    ['Damage taken', `${Math.round(s.hurt)}`],
  ];
  rows.forEach(([k, v], i) => { T(L, HEIGHT / 2 - 38 + i * 12, k, 0x8a8070); T(L + 100, HEIGHT / 2 - 38 + i * 12, v, 0xe8dcc0); });
  checks.forEach(([k, ok], i) => T(L, HEIGHT / 2 + 4 + i * 12, `${ok ? '+' : '-'} ${k}`, ok ? 0x9fc27a : 0x5a5448));
  // the medal stamps in
  const mx = WIDTH / 2 + 96, my = HEIGHT / 2 + 20;
  const disc = add(scene.add.circle(mx, my, 22, MEDAL_COLOR[medal]).setStrokeStyle(2, 0x2a2018).setDepth(depth + 1).setScale(3).setAlpha(0));
  const name = T(mx, my + 28, MEDALS[medal], MEDAL_COLOR[medal]).setOrigin(0.5, 0).setAlpha(0);
  scene.tweens.add({ targets: disc, scale: 1, alpha: 1, duration: 260, delay: 500, ease: 'Quad.easeIn', onComplete: () => { audio.stamp(); scene.cameras.main.shake(140, 0.006); } });
  scene.tweens.add({ targets: name, alpha: 1, duration: 300, delay: 800 });
  if (medal > best && best > 0) T(mx, my - 36, 'NEW BEST', 0xffb347).setOrigin(0.5, 0);
  T(WIDTH / 2, HEIGHT / 2 + 74, 'press any key', 0x5a5448).setOrigin(0.5, 0);
  await waitKey(scene, 1000);
  made.forEach((o) => o.destroy());
}
