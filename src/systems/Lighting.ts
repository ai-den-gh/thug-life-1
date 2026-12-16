import Phaser from 'phaser';
import { HEIGHT, WIDTH } from '../config';

/** `street`: a lamppost standing on the pavement (otherwise a lamp hanging from the ceiling). */
export interface Light { x: number; y: number; r: number; a?: number; street?: boolean }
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
  private lampImages: { img: Phaser.GameObjects.Image | Phaser.GameObjects.Shape; x: number; y: number; r: number }[] = [];

  constructor(private scene: Phaser.Scene, private ambient: number, lamps: Light[]) {
    // drawn at half resolution and scaled up: soft darkness doesn't need every pixel, and it's the costliest layer
    this.rt = scene.add.renderTexture(0, 0, WIDTH / LS, HEIGHT / LS).setOrigin(0).setScale(LS).setScrollFactor(0).setDepth(DARK_DEPTH);
    this.brush = scene.make.image({ key: 'light', add: false });
    this.coneBrush = scene.make.image({ key: 'cone', add: false }).setOrigin(0, 0.5);
    for (const l of lamps) {
      if (l.street) { this.streetLamp(l); continue; }
      const glow = scene.add.image(l.x, l.y, 'light').setScale((l.r * 2) / 256).setTint(0xffa040).setAlpha(0.22).setBlendMode(Phaser.BlendModes.ADD).setDepth(DARK_DEPTH + 1);
      // a warm pool on the floor under it, below the people standing in it
      const pool = scene.add.image(l.x, l.y + 6, 'light').setScale((l.r * 1.4) / 256, (l.r * 1.0) / 256).setTint(0xffb060).setAlpha(0.16).setBlendMode(Phaser.BlendModes.ADD).setDepth(-96);
      const post = scene.add.image(l.x, l.y - 2, 'lamp').setDepth(DARK_DEPTH + 2);
      this.lampImages.push({ img: glow, x: l.x, y: l.y, r: l.r }, { img: pool, x: l.x, y: l.y, r: l.r }, { img: post, x: l.x, y: l.y, r: 16 });
    }
  }

  /**
   * A lamppost: the post stands on the pavement among the people (sorted by its foot), its shadow
   * falls across the stones, the lantern's glass shows through the dark, a halo hangs round the head,
   * and the light pools on the ground at its foot.
   */
  private streetLamp(l: Light): void {
    const s = this.scene;
    const foot = l.y + 12;
    const headY = foot - 41;
    const shadow = s.add.ellipse(l.x + 2, foot - 1, 16, 5, 0x000000, 0.35).setDepth(-95);
    const longShadow = s.add.rectangle(l.x + 3, foot - 2, 30, 2, 0x000000, 0.2).setOrigin(0, 0.5).setDepth(-95).setAngle(18);
    const post = s.add.image(l.x, foot, 'streetlamp').setOrigin(0.5, 1).setDepth(foot);
    const glass = s.add.image(l.x, headY, 'streetlamp_glass').setDepth(DARK_DEPTH + 2);
    const halo = s.add.image(l.x, headY, 'light').setScale(48 / 256).setTint(0xffd080).setAlpha(0.55).setBlendMode(Phaser.BlendModes.ADD).setDepth(DARK_DEPTH + 1);
    const glow = s.add.image(l.x, foot - 14, 'light').setScale((l.r * 2) / 256).setTint(0xffa848).setAlpha(0.2).setBlendMode(Phaser.BlendModes.ADD).setDepth(DARK_DEPTH + 1);
    const pool = s.add.image(l.x, foot - 2, 'light').setScale((l.r * 1.5) / 256, (l.r * 0.9) / 256).setTint(0xffc070).setAlpha(0.2).setBlendMode(Phaser.BlendModes.ADD).setDepth(-96);
    // gas lamps breathe a little
    s.tweens.add({ targets: halo, alpha: 0.42, duration: 900 + ((l.x * 13) % 700), yoyo: true, repeat: -1, ease: 'Sine.easeInOut' });
    for (const img of [shadow, longShadow, post, glass, halo, glow, pool]) this.lampImages.push({ img, x: l.x, y: l.y, r: Math.max(l.r, 48) });
  }

  /** How dark it is (0 = broad daylight): the city's clock moves this. */
  setAmbient(v: number): void {
    this.ambient = v;
    this.rt.setVisible(v > 0);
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
