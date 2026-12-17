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
import { SettingsScene } from './scenes/SettingsScene';
import { settings } from './systems/settings';
import { MinigameScene } from './scenes/MinigameScene';
import { ShopScene } from './scenes/ShopScene';
import { ArsenalScene } from './scenes/ArsenalScene';
import { ControlsScene } from './scenes/ControlsScene';
import { CorkboardScene } from './scenes/CorkboardScene';
import { EndingScene } from './scenes/EndingScene';
import { OpeningScene } from './scenes/OpeningScene';
import { MapScene } from './scenes/MapScene';
import { TouchScene } from './scenes/TouchScene';
import { CinemaScene } from './scenes/CinemaScene';
import { session } from './systems/session';

// Screen shake can be turned off in Settings: every camera's shake goes through here.
const shake = Phaser.Cameras.Scene2D.Camera.prototype.shake;
Phaser.Cameras.Scene2D.Camera.prototype.shake = function (this: Phaser.Cameras.Scene2D.Camera, ...args: Parameters<typeof shake>) {
  return settings.shake ? shake.apply(this, args) : this;
};

const game = new Phaser.Game({
  type: Phaser.AUTO,
  parent: 'game',
  width: WIDTH,
  height: HEIGHT,
  backgroundColor: '#0b0a0c',
  pixelArt: true,
  roundPixels: true,
  // Fill the window at any size, keeping 16:9; the canvas stays 480x270 and is scaled up crisply.
  scale: { mode: Phaser.Scale.FIT, autoCenter: Phaser.Scale.CENTER_BOTH },
  physics: { default: 'arcade', arcade: { debug: false } },
  input: { gamepad: true },
  disableContextMenu: true,
  scene: [BootScene, TitleScene, ChapterCardScene, MissionScene, HudScene, CinemaScene, DialogueScene, DriveScene, PauseScene, MinigameScene, ShopScene, ArsenalScene, ControlsScene, SettingsScene, CorkboardScene, EndingScene, OpeningScene, MapScene, TouchScene, DebugScene],
});

// Player accounts and cloud saves (only when a Firebase project is configured; see .env.example)
session.game = game;
session.connectCloud();

// Exposed for debugging from the browser console.
(window as unknown as { tl: object }).tl = { game, session };
