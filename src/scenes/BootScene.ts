import Phaser from 'phaser';
import { buildPixelFont } from '../systems/font';
import { charKey, lookFor, makeCharacter, makeCommonTextures } from '../systems/textures';
import { makeSpritePickups } from '../systems/sprites';
import charactersData from '../data/characters.json';
import { openingSeen } from './OpeningScene';

export class BootScene extends Phaser.Scene {
  constructor() { super('Boot'); }

  create(): void {
    buildPixelFont(this);
    makeCommonTextures(this);
    makeSpritePickups(this);
    for (const id of Object.keys(charactersData.playable)) makeCharacter(this, charKey(id), lookFor(id));
    for (const id of Object.keys(charactersData.enemies)) makeCharacter(this, charKey(id), lookFor(id));
    this.scene.launch('Debug');
    // the very first launch plays the opening film; after that, straight to the menu
    this.scene.start(openingSeen() ? 'Title' : 'Opening');
  }
}
