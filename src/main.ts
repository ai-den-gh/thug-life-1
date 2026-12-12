import Phaser from 'phaser';
import { HEIGHT, WIDTH } from './config';
import { BootScene } from './scenes/BootScene';
import { TitleScene } from './scenes/TitleScene';
import { ChapterCardScene } from './scenes/ChapterCardScene';
import { MissionScene } from './scenes/MissionScene';
import { HudScene } from './scenes/HudScene';
import { DialogueScene } from './scenes/DialogueScene';
import { DriveScene } from './scenes/DriveScene';
import { PauseScene } from './scenes/PauseScene';
import { DebugScene } from './scenes/DebugScene';
import { MinigameScene } from './scenes/MinigameScene';
import { ShopScene } from './scenes/ShopScene';
import { CorkboardScene } from './scenes/CorkboardScene';
import { EndingScene } from './scenes/EndingScene';
import { session } from './systems/session';

const fitZoom = (): number => Math.max(1, Math.floor(Math.min(window.innerWidth / WIDTH, window.innerHeight / HEIGHT)));

const game = new Phaser.Game({
  type: Phaser.AUTO,
  parent: 'game',
  width: WIDTH,
  height: HEIGHT,
  backgroundColor: '#0b0a0c',
  pixelArt: true,
  roundPixels: true,
  scale: { mode: Phaser.Scale.NONE, zoom: fitZoom(), autoCenter: Phaser.Scale.CENTER_BOTH },
  physics: { default: 'arcade', arcade: { debug: false } },
  input: { gamepad: true },
  disableContextMenu: true,
  scene: [BootScene, TitleScene, ChapterCardScene, MissionScene, HudScene, DialogueScene, DriveScene, PauseScene, MinigameScene, ShopScene, CorkboardScene, EndingScene, DebugScene],
});

window.addEventListener('resize', () => game.scale.setZoom(fitZoom()));
// Exposed for debugging from the browser console.
(window as unknown as { tl: object }).tl = { game, session };
