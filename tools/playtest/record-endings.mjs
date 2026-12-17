// Records each of the five endings from the running dev server (npm run dev) into docs/endings/*.mp4.
// Usage: node tools/playtest/record-endings.mjs [ENDING ...]   (needs: pip install imageio-ffmpeg)
import { chromium } from 'playwright';
import { execFileSync } from 'child_process';
import fs from 'fs';
import os from 'os';
import path from 'path';

const URL = process.env.GAME_URL ?? 'http://localhost:5173/';
const ENDINGS = {
  BROTHERS: { flags: { JULIAN_CONFESSED: true }, meters: { MO_HOPE: 75, CREW_TRUST: 70 }, choices: { C1: 'FORGED', C2: 'BOARD', C3: 'CONFRONT' } },
  RAT: { flags: {}, meters: { MO_HOPE: 30, CREW_TRUST: 20 }, choices: { C1: 'REAL', C2: 'GO', C3: 'BURY', C4: 'WALK' } },
  KINGPIN: { flags: {}, meters: { MO_HOPE: 40, CREW_TRUST: 55 }, choices: { C1: 'FORGED', C2: 'GO', C3: 'BURY', C4: 'TAKE' } },
  PRICE_OF_SILENCE: { flags: { MORROW_HUNTS_JULIAN: true }, meters: { MO_HOPE: 40, CREW_TRUST: 55 }, choices: { C1: 'FORGED', C2: 'GO', C3: 'ACCUSE', C4: 'WALK' } },
  LAST_SUMMER: { flags: {}, meters: { MO_HOPE: 40, CREW_TRUST: 55 }, choices: { C1: 'FORGED', C2: 'GO', C3: 'BURY', C4: 'WALK' } },
  NOBODY: { flags: { NOBODY_PATH: true }, meters: { MO_HOPE: 10, CREW_TRUST: 10 }, choices: { C1: 'REAL', C2: 'GO', C3: 'ACCUSE' } },
};
const only = process.argv.slice(2);
const ffmpeg = execFileSync('python3', ['-c', 'import imageio_ffmpeg; print(imageio_ffmpeg.get_ffmpeg_exe())']).toString().trim();
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'endings-'));
const out = path.resolve('docs/endings');
fs.mkdirSync(out, { recursive: true });

const browser = await chromium.launch();
for (const [id, st] of Object.entries(ENDINGS)) {
  if (only.length && !only.includes(id)) continue;
  const ctx = await browser.newContext({ viewport: { width: 960, height: 540 }, recordVideo: { dir: tmp, size: { width: 960, height: 540 } } });
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.addInitScript(() => localStorage.setItem('brickrow.openingSeen', '1'));
  await page.goto(URL);
  await page.waitForFunction(() => window.tl && window.tl.game.scene.isActive('Title'), null, { timeout: 60000 });
  await page.evaluate((st) => {
    const { session, game } = window.tl;
    session.newGame('standard');
    Object.assign(session.state.flags, st.flags);
    Object.assign(session.state.meters, st.meters);
    Object.assign(session.state.choices, st.choices);
    session.goto(game.scene.getScenes(true)[0], 'Ending', {});
  }, st);
  await page.waitForTimeout(3000);
  await page.keyboard.press('Space');
  // each line stays up 5.5s, long enough for the panel's film to play
  for (let n = 0; n < 60; n++) {
    await page.waitForTimeout(5500);
    if (await page.evaluate(() => window.tl.game.scene.isActive('Title'))) break;
    await page.keyboard.press('Space');
  }
  const video = page.video();
  await ctx.close();
  const webm = await video.path();
  const mp4 = path.join(out, id.toLowerCase().replace(/_/g, '-') + '.mp4');
  execFileSync(ffmpeg, ['-loglevel', 'error', '-y', '-i', webm, '-ss', '3', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-crf', '26', '-preset', 'slow', '-movflags', '+faststart', '-an', mp4]);
  console.log(id, path.relative(process.cwd(), mp4), errors.join(' | ') || 'ok');
}
await browser.close();
fs.rmSync(tmp, { recursive: true, force: true });
