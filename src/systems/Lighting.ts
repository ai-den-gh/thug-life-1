import Phaser from 'phaser';
import { HEIGHT, WIDTH } from '../config';

export interface Light { x: number; y: number; r: number; a?: number }
export interface Cone { x: number; y: number; angle: number; len: number }

export const DARK_DEPTH = 50000;
/** Lighting resolution divisor. */
const LS = 2;

/** Fake 2D lighting: a darkness layer with soft holes erased each frame, plus additive amber glows. */
export class Lighting {
  private rt: Phaser.GameObjects.RenderTexture;
  private brush: Phaser.GameObjects.Image;
  /** One brush per light, so every hole is erased in a single batched call. */
  private brushes: Phaser.GameObjects.Image[] = [];
  private coneBrush: Phaser.GameObjects.Image;
  private coneGlows: Phaser.GameObjects.Image[] = [];
  /** Lamp glows and lamp posts, hidden while off camera (a city has hundreds). */
  private lampImages: { img: Phaser.GameObjects.Image; x: number; y: number; r: number }[] = [];

  constructor(private scene: Phaser.Scene, private ambient: number, lamps: Light[]) {
    // drawn at half resolution and scaled up: soft darkness doesn't need every pixel, and it's the costliest layer
    this.rt = scene.add.renderTexture(0, 0, WIDTH / LS, HEIGHT / LS).setOrigin(0).setScale(LS).setScrollFactor(0).setDepth(DARK_DEPTH);
    this.brush = scene.make.image({ key: 'light', add: false });
    this.coneBrush = scene.make.image({ key: 'cone', add: false }).setOrigin(0, 0.5);
    for (const l of lamps) {
      const glow = scene.add.image(l.x, l.y, 'light').setScale((l.r * 2) / 256).setTint(0xffa040).setAlpha(0.22).setBlendMode(Phaser.BlendModes.ADD).setDepth(DARK_DEPTH + 1);
      // a warm pool on the floor under it, below the people standing in it
      const pool = scene.add.image(l.x, l.y + 6, 'light').setScale((l.r * 1.4) / 256, (l.r * 1.0) / 256).setTint(0xffb060).setAlpha(0.16).setBlendMode(Phaser.BlendModes.ADD).setDepth(-96);
      const post = scene.add.image(l.x, l.y - 2, 'lamp').setDepth(DARK_DEPTH + 2);
      this.lampImages.push({ img: glow, x: l.x, y: l.y, r: l.r }, { img: pool, x: l.x, y: l.y, r: l.r }, { img: post, x: l.x, y: l.y, r: 16 });
    }
  }

  draw(cam: Phaser.Cameras.Scene2D.Camera, lights: Light[], cones: Cone[]): void {
    const v = cam.worldView;
    for (const l of this.lampImages) l.img.setVisible(l.x + l.r > v.x && l.x - l.r < v.right && l.y + l.r > v.y && l.y - l.r < v.bottom);
    if (this.ambient <= 0) { this.rt.setVisible(false); return; }
    const rt = this.rt;
    rt.clear();
    rt.fill(0x05060c, this.ambient);
    const sx = cam.scrollX;
    const sy = cam.scrollY;
    while (this.brushes.length < lights.length) this.brushes.push(this.scene.make.image({ key: 'light', add: false }));
    lights.forEach((l, i) => this.brushes[i].setPosition((l.x - sx) / LS, (l.y - sy) / LS).setScale((l.r * 2) / 256 / LS).setAlpha(l.a ?? 1));
    if (lights.length) rt.erase(this.brushes.slice(0, lights.length));
    cones.forEach((c, i) => {
      this.coneBrush.setPosition((c.x - sx) / LS, (c.y - sy) / LS).setRotation(c.angle).setScale(c.len / 160 / LS).setAlpha(0.8);
      rt.erase(this.coneBrush);
      let g = this.coneGlows[i];
      if (!g) {
        g = this.scene.add.image(0, 0, 'cone').setOrigin(0, 0.5).setTint(0xfff0b0).setBlendMode(Phaser.BlendModes.ADD).setDepth(DARK_DEPTH + 1);
        this.coneGlows.push(g);
      }
      g.setVisible(true).setPosition(c.x, c.y).setRotation(c.angle).setScale(c.len / 160).setAlpha(0.14);
    });
    for (let i = cones.length; i < this.coneGlows.length; i++) this.coneGlows[i].setVisible(false);
  }
}
