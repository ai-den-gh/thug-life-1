// A fair fight: the player aims at the nearest enemy it can see, with human-ish error and reaction time,
// and fires its real weapon; the AI brothers fight on their own. Reports win/loss per combat mission.
// Usage: node tools/playtest/fairfight.mjs [missionId...] (needs the dev server on :5173)
import { chromium } from 'playwright';

const MISSIONS = process.argv.slice(2).length ? process.argv.slice(2) : ['prologue_brawl', 'ch3_docks', 'payroll', 'ch5_dragnet', 'ch7_yard', 'ch14_casino'];
const RUNS = Number(process.env.RUNS ?? 2);
const LIMIT_MS = 90000;
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 960, height: 540 } });
const errors = [];
page.on('pageerror', (e) => errors.push(e.message));
await page.goto(process.env.URL ?? 'http://localhost:5173/');
await page.waitForFunction(() => window.tl && window.tl.game.scene.isActive('Title'), null, { timeout: 30000 });
const plan = await page.evaluate(async () => (await import('/src/data/chapters.json')).default.chapters
  .flatMap((c) => (c.steps || []).map((s, i) => [c.id, i, s.id])));

for (const id of MISSIONS) {
  const step = plan.find((p) => p[2] === id);
  const results = [];
  for (let run = 0; run < RUNS; run++) {
    await page.evaluate(([cid, i, id]) => {
      const { session } = window.tl;
      session.newGame('standard');
      session.state.chapter = cid; session.state.step = i;
      session.goto(window.tl.game.scene.getScenes(true)[0], 'Mission', { id, mode: 'step' });
    }, step);
    await page.waitForTimeout(1500);
    const t0 = Date.now();
    let outcome = 'timeout';
    let down = false;
    while (Date.now() - t0 < LIMIT_MS) {
      const s = await page.evaluate(() => {
        const g = window.tl.game;
        const m = g.scene.getScene('Mission');
        if (g.scene.isActive('Dialogue')) return { state: 'dialogue' };
        if (!g.scene.isActive('Mission')) return { state: 'left' };
        if (m.failed) return { state: 'failed' };
        if (m.completing) return { state: 'won' };
        if (m.inCutscene || !m.active) return { state: 'wait' };
        const a = m.active;
        const foes = m.enemies.filter((e) => e.alive && e.hostile && e.visible && !['down', 'dead', 'surrender', 'fled'].includes(e.state));
        if (!foes.length && m.enemies.length && m.enemies.every((e) => !e.alive || ['down', 'dead', 'surrender', 'fled'].includes(e.state))) return { state: 'cleared' };
        const seen = foes.filter((e) => m.los(a.x, a.y + 8, e.x, e.y + 8))
          .sort((p, q) => Phaser.Math.Distance.Between(p.x, p.y, a.x, a.y) - Phaser.Math.Distance.Between(q.x, q.y, a.x, a.y));
        const cam = m.cameras.main;
        const r = g.canvas.getBoundingClientRect();
        const toPage = (x, y) => [r.left + ((x - cam.worldView.x) * cam.zoom / cam.width) * r.width, r.top + ((y - cam.worldView.y) * cam.zoom / cam.height) * r.height];
        const t = seen[0];
        return { state: 'fight', melee: !!a.weapon?.melee, hp: a.hp, target: t ? toPage(t.x, t.y + 8) : null, dist: t ? Phaser.Math.Distance.Between(t.x, t.y, a.x, a.y) : 0,
          ahead: t ? toPage(a.x + (t.x - a.x) * 0.5, a.y + (t.y - a.y) * 0.5) : null };
      });
      if (s.state === 'failed' || s.state === 'won' || s.state === 'left' || s.state === 'cleared') { outcome = s.state; break; }
      if (s.state === 'dialogue') { await page.keyboard.press('Space'); await page.waitForTimeout(200); await page.keyboard.press('Digit1'); continue; }
      if (s.state !== 'fight' || !s.target) { if (down) { await page.mouse.up(); down = false; } await page.waitForTimeout(250); continue; }
      // aim error: about a body width at mid range
      const err = 14;
      await page.mouse.move(s.target[0] + (Math.random() - 0.5) * err * 2, s.target[1] + (Math.random() - 0.5) * err * 2);
      if (s.melee && s.dist > 30) {
        // close the distance for fists
        const dx = s.target[0] - 480; const dy = s.target[1] - 270;
        const keys = [dx > 20 ? 'd' : dx < -20 ? 'a' : null, dy > 20 ? 's' : dy < -20 ? 'w' : null].filter(Boolean);
        for (const k of keys) await page.keyboard.down(k);
        await page.waitForTimeout(220);
        for (const k of keys) await page.keyboard.up(k);
        continue;
      }
      await page.mouse.down(); down = true;
      await page.waitForTimeout(180);
      await page.mouse.up(); down = false;
      await page.waitForTimeout(70); // reaction
    }
    results.push(outcome);
  }
  console.log(id.padEnd(16), results.join(' '));
}
console.log(errors.length ? errors.slice(0, 5).join('\n') : 'NO ERRORS');
await browser.close();
