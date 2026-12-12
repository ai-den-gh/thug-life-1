import Phaser from 'phaser';
import { session } from '../systems/session';

/** Scenes like minigames run either as a chapter step or as an overlay on a mission. */
export interface OverlayData { mode?: 'step' | 'overlay'; onDone?: () => void; id?: string }

export function finishOverlay(scene: Phaser.Scene, data: OverlayData): void {
  if (data.mode === 'overlay') {
    scene.scene.stop();
    data.onDone?.();
  } else {
    scene.cameras.main.fadeOut(500);
    scene.cameras.main.once('camerafadeoutcomplete', () => session.completeStep(scene));
  }
}
