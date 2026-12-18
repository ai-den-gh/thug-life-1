// A fair fight: the player aims at the nearest enemy it can see, with human-ish error and reaction time,
// and fires its real weapon; the AI brothers fight on their own. Nobody is healed and no enemy is
// removed by the script. When nothing is in sight it walks toward the nearest enemy that knows about
// it; when no enemy does, it does the mission's next job (talks, opens doors, uses things, reaches
// triggers) the way the playtest bot does, so story missions play through to their fights.
// Reports won / failed / timeout per run.
// Usage: node tools/playtest/fairfight.mjs [missionId...] (needs the dev server on :5173)
import { chromium } from 'playwright';

const MISSIONS = process.argv.slice(2).length ? process.argv.slice(2) : ['prologue_brawl', 'ch3_docks', 'payroll', 'ch5_dragnet', 'ch7_yard', 'ch14_casino'];
const RUNS = Number(process.env.RUNS ?? 2);
const LIMIT_MS = Number(process.env.LIMIT_MS ?? 240000);
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 960, height: 540 } });
const errors = [];
page.on('pageerror', (e) => errors.push(e.message));
await page.addInitScript(() => localStorage.setItem('brickrow.openingSeen', '1'));
await page.goto(process.env.URL ?? 'http://localhost:5173/');
await page.waitForFunction(() => window.tl && window.tl.game.scene.isActive('Title'), null, { timeout: 30000 });
const plan = await page.evaluate(async () => (await import('/src/data/chapters.json')).default.chapters
  .flatMap((c) => (c.steps || []).map((s, i) => [c.id, i, s.id])));
await page.evaluate(() => { window.__ff = { k: 0, mg: 0 }; });

for (const id of MISSIONS) {
  const step = plan.find((p) => p[2] === id);
  const results = [];
  for (let run = 0; run < RUNS; run++) {
    await page.evaluate(([cid, i, id]) => {
      const { session } = window.tl;
      session.newGame('standard');
      session.state.chapter = cid; session.state.step = i;
      window.__ff.k = 0;
      session.goto(window.tl.game.scene.getScenes(true)[0], 'Mission', { id, mode: 'step' });
    }, step);
    await page.waitForTimeout(1500);
    const t0 = Date.now();
    let outcome = 'timeout';
    let down = false;
    let quietSince = Date.now();
    while (Date.now() - t0 < LIMIT_MS) {
      const s = await page.evaluate(([cid, i]) => {
        const g = window.tl.game;
        const st = window.tl.session.state;
        if (st.chapter !== cid || st.step !== i) return { state: 'won' };
        const m = g.scene.getScene('Mission');
        if (g.scene.isActive('Dialogue')) return { state: 'dialogue' };
        if (g.scene.isActive('Minigame')) {
          const mg = g.scene.getScene('Minigame');
          if (!window.__ff.mg) { window.__ff.mg = 1; mg.finish(true); }
          return { state: 'wait' };
        }
        window.__ff.mg = 0;
        if (g.scene.isActive('Shop')) return { state: 'shop' };
        if (!g.scene.isActive('Mission')) return { state: 'wait' };
        if (m.failed) return { state: 'failed' };
        if (m.completing) return { state: 'won' };
        if (m.inCutscene || !m.active) return { state: 'wait' };
        const a = m.active;
        const live = (e) => e.alive && e.hostile && e.visible && !['down', 'dead', 'surrender', 'fled'].includes(e.state);
        const foes = m.enemies.filter(live);
        const dist = (e) => Phaser.Math.Distance.Between(e.x, e.y, a.x, a.y);
        const seen = foes.filter((e) => dist(e) < 420 && m.los(a.x, a.y + 8, e.x, e.y + 8)).sort((p, q) => dist(p) - dist(q));
        const t = seen[0];
        if (t) {
          window.__ff.rv = 0;
          const cam = m.cameras.main;
          const r = g.canvas.getBoundingClientRect();
          const toPage = (x, y) => [r.left + ((x - cam.worldView.x) * cam.zoom / cam.width) * r.width, r.top + ((y - cam.worldView.y) * cam.zoom / cam.height) * r.height];
          const me = toPage(a.x, a.y + 8);
          // out of the gun's reach: close in first, the way a player would
          const reach = (a.weapon?.def.range ?? 300) * 0.85;
          if (!a.weapon?.melee && dist(t) > reach) {
            m.navTo(a, t.x, t.y, 1);
            const v = a.body.velocity; const len = Math.hypot(v.x, v.y);
            if (len > 1) a.body.reset(a.x + (v.x / len) * 16, a.y + (v.y / len) * 16);
            return { state: 'move' };
          }
          // what a player does in a firefight: patch up when it's going badly, use the move when it's crowded
          const heal = a.hp < a.maxHp * 0.4 && m.medkits > 0;
          const ability = seen.length >= 2 && m.time.now >= a.abilityReadyAt;
          return { state: 'fight', melee: !!a.weapon?.melee, hp: a.hp, heal, ability, target: toPage(t.x, t.y + 8), me, dist: dist(t) };
        }
        // a brother is down and nobody's in our sights: go and get him up
        const hurt = m.party.filter((c) => c !== a && c.joined && c.alive && c.state === 'down').sort((p, q) => dist(p) - dist(q))[0];
        if (hurt) {
          if (dist(hurt) > 22) {
            m.navTo(a, hurt.x, hurt.y, 1);
            const v = a.body.velocity; const len = Math.hypot(v.x, v.y);
            if (len > 1) a.body.reset(a.x + (v.x / len) * 16, a.y + (v.y / len) * 16);
            return { state: 'move' };
          }
          // the game wants E held for two seconds
          const c = m.interactionCandidates().find((c) => c.key === hurt);
          if (c) {
            if (!window.__ff.rv) window.__ff.rv = Date.now();
            if (Date.now() - window.__ff.rv >= 2000) { window.__ff.rv = 0; c.run(); }
            return { state: 'move' };
          }
        }
        // a fight's on but nobody's in sight: walk toward the nearest one (a step a tick, around walls)
        const hunting = [...foes].sort((p, q) => dist(p) - dist(q))[0];
        if (hunting) {
          const b = a.body;
          m.navTo(a, hunting.x, hunting.y, 1);
          const v = b.velocity;
          const len = Math.hypot(v.x, v.y);
          if (len > 1) b.reset(a.x + (v.x / len) * 16, a.y + (v.y / len) * 16);
          return { state: 'move' };
        }
        // nobody's after us: do the next job the mission is waiting on
        const T = 32; const targets = [];
        for (const n of m.npcs) if (n.dialogueId && !(n.talkOnce && n.talked) && n.visible !== false) targets.push([n.x, n.y + 18, n]);
        for (const x of m.interacts) if (!x.used && x.img.visible && !x.def.shop) targets.push([x.img.x, x.img.y + 14, x]);
        for (const d of m.doors) if (!d.open) targets.push([d.img.x, d.img.y + 20, d]);
        for (const tr of m.m.triggers ?? []) targets.push([(tr.x + tr.w / 2) * T, (tr.y + tr.h / 2) * T, null]);
        if (!targets.length) return { state: 'idle' };
        const [x, y, key] = targets[window.__ff.k++ % targets.length];
        a.body.reset(x, y);
        const cands = m.interactionCandidates();
        const c = cands.find((c) => c.key === key) ?? cands[0];
        if (c) c.run();
        return { state: 'act' };
      }, [step[0], step[1]]);
      if (s.state === 'failed' || s.state === 'won') {
        outcome = s.state;
        if (s.state === 'failed') outcome += await page.evaluate((t) => {
          const m = window.tl.game.scene.getScene('Mission');
          const left = m.enemies.filter((e) => e.alive && e.hostile && !['down', 'dead', 'surrender', 'fled'].includes(e.state));
          return `[${m.failMsg}, ${Math.round(t / 1000)}s, ${m.enemies.filter((e) => !e.alive || e.state === 'dead').length} killed, ${left.length} left: ${[...new Set(left.map((e) => e.kind))].join('/')}]`;
        }, Date.now() - t0);
        break;
      }
      if (down && s.state !== 'fight') { await page.mouse.up(); down = false; }
      if (s.state === 'dialogue') { await page.keyboard.press('Space'); await page.waitForTimeout(200); await page.keyboard.press('Digit1'); continue; }
      if (s.state === 'shop') { await page.keyboard.press('Escape'); continue; }
      if (s.state !== 'fight') { await page.waitForTimeout(s.state === 'act' ? 350 : s.state === 'move' ? 120 : 250); continue; }
      quietSince = Date.now();
      if (s.heal) await page.keyboard.press('KeyH');
      // aim the move at the target before using it (the rush goes where you aim)
      if (s.ability) { await page.mouse.move(s.target[0], s.target[1]); await page.keyboard.press('KeyQ'); }
      // aim error: about a body width at mid range
      const err = 14;
      await page.mouse.move(s.target[0] + (Math.random() - 0.5) * err * 2, s.target[1] + (Math.random() - 0.5) * err * 2);
      if (s.melee && s.dist > 30) {
        // close the distance for fists
        const dx = s.target[0] - s.me[0]; const dy = s.target[1] - s.me[1];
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
    void quietSince;
    if (outcome === 'timeout') {
      const why = await page.evaluate(() => {
        const m = window.tl.game.scene.getScene('Mission'); const s = window.tl.session.state;
        const objs = (m.m?.objectives ?? []).filter((o) => !s.flags[o.until]).map((o) => o.text);
        return `[${objs[0] ?? '?'} | hostiles ${m.enemies.filter((e) => e.alive && e.hostile).length}]`;
      });
      outcome += why;
    }
    results.push(outcome);
  }
  console.log(id.padEnd(16), results.join(' '));
}
console.log(errors.length ? errors.slice(0, 5).join('\n') : 'NO ERRORS');
await browser.close();
