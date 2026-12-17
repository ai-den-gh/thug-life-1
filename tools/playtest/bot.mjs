// Auto-plays every story mission against a running dev server and reports which ones finish.
// The bot skips dialogue (first choice), kills hostiles, and teleports to each NPC, item, door and
// trigger to interact. Usage: node tools/playtest/bot.mjs [missionId ...]
// Needs playwright on NODE_PATH and the dev server on http://localhost:5173.
import { chromium } from 'playwright';

const only = process.argv.slice(2);
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 960, height: 540 } });
const errors = [];
page.on('pageerror', (e) => errors.push(e.message + ' @ ' + (e.stack || '').split('\n').slice(1, 5).map((l) => l.trim()).join(' < ')));
await page.addInitScript(() => localStorage.setItem('brickrow.openingSeen', '1'));
await page.goto('http://localhost:5173/');
await page.waitForFunction(() => window.tl && window.tl.game.scene.isActive('Title'), null, { timeout: 30000 });
const plan = await page.evaluate(async () => (await import('/src/data/chapters.json')).default.chapters
  .flatMap((c) => (c.steps || []).map((s, i) => [c.id, i, s.type, s.id])).filter((x) => x[2] === 'mission'));

for (const [cid, i, , id] of plan) {
  if (only.length && !only.includes(id)) continue;
  const before = errors.length;
  await page.evaluate(([cid, i, id]) => {
    const { session } = window.tl;
    session.newGame('standard');
    session.state.chapter = cid; session.state.step = i;
    session.goto(window.tl.game.scene.getScenes(true)[0], 'Mission', { id, mode: 'step' });
    window.__bot = { k: 0 };
    import('/src/data/minigames.json').then((x) => { window.__mg = x.default; });
  }, [cid, i, id]);
  await page.waitForTimeout(1200);
  let result = 'STUCK';
  for (let t = 0; t < 160; t++) {
    const st = await page.evaluate(([cid, i]) => {
      const g = window.tl.game; const s = window.tl.session.state;
      if (s.chapter !== cid || s.step !== i) return 'DONE';
      if (g.scene.isActive('Dialogue')) { const d = g.scene.getScene('Dialogue'); return d.choosing?.() ? 'CHOOSE' : 'TALK'; }
      if (g.scene.isActive('Minigame')) { // play it as a win
        const mg = g.scene.getScene('Minigame'); if (!window.__bot.mg) { window.__bot.mg = 1; mg.finish(window.__mg[mg.data0.id ?? 'chess']?.done); } return 'MINIGAME';
      }
      window.__bot.mg = 0;
      if (g.scene.isActive('Shop')) return 'SHOP';
      const m = g.scene.getScene('Mission');
      if (m?.completing && g.scene.isActive('Mission')) return 'TALK'; // the report card: any key
      if (!g.scene.isActive('Mission') || !m.active) return 'WAIT';
      for (const c of m.crew()) c.hp = c.maxHp ?? 100;
      for (const e of m.enemies) if (e.alive && e.hostile) m.killEnemy(e, false);
      const T = 32; const targets = [];
      for (const n of m.npcs) if (n.dialogueId && !(n.talkOnce && n.talked) && n.visible !== false) targets.push([n.x, n.y + 18, n]);
      for (const x of m.interacts) if (!x.used && x.img.visible && !x.def.shop) targets.push([x.img.x, x.img.y + 14, x]);
      for (const d of m.doors) if (!d.open) targets.push([d.img.x, d.img.y + 20, d]);
      for (const tr of m.m.triggers ?? []) targets.push([(tr.x + tr.w / 2) * T, (tr.y + tr.h / 2) * T, null]);
      if (!targets.length) return 'IDLE';
      const [x, y, key] = targets[window.__bot.k++ % targets.length];
      m.active.body.reset(x, y);
      const cands = m.interactionCandidates();
      const c = cands.find((c) => c.key === key) ?? cands[0];
      if (c) c.run();
      return 'ACT';
    }, [cid, i]);
    if (st === 'DONE') { result = 'DONE'; break; }
    if (st === 'SHOP') await page.keyboard.press('Escape');
    if (st === 'CHOOSE') await page.keyboard.press('1');
    else if (st === 'TALK') await page.keyboard.press('Space');
    await page.waitForTimeout(st === 'ACT' ? 250 : 120);
  }
  const why = result === 'DONE' ? '' : await page.evaluate(() => {
    const m = window.tl.game.scene.getScene('Mission'); const s = window.tl.session.state;
    const objs = (m.m?.objectives ?? []).filter((o) => !s.flags[o.until]).map((o) => o.text);
    return JSON.stringify({ objectives: objs.slice(0, 2), completeOn: m.m?.completeOn, hostiles: m.enemies.filter((e) => e.alive && e.hostile).length });
  });
  console.log(cid.padEnd(3), id.padEnd(16), result, why, errors.length > before ? 'ERR ' + errors.slice(before).join(' | ') : '');
}
await browser.close();
