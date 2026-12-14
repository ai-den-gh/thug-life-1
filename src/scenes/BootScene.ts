import Phaser from 'phaser';
import { buildPixelFont } from '../systems/font';
import { charKey, lookFor, makeCharacter, makeCommonTextures } from '../systems/textures';
import { makeSpritePickups } from '../systems/sprites';
import charactersData from '../data/characters.json';

export class BootScene extends Phaser.Scene {
  constructor() { super('Boot'); }

  preload(): void {
    this.load.image('logo', '/icon-512.png');
  }

  create(): void {
    buildPixelFont(this);
    makeCommonTextures(this);
    makeSpritePickups(this);
    for (const id of Object.keys(charactersData.playable)) makeCharacter(this, charKey(id), lookFor(id));
    for (const id of Object.keys(charactersData.enemies)) makeCharacter(this, charKey(id), lookFor(id));
    this.scene.launch('Debug');
    this.scene.start('Title');
  }
}
