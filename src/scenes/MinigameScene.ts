import Phaser from 'phaser';
import { HEIGHT, WIDTH } from '../config';
import { session } from '../systems/session';
import { audio } from '../systems/audio';
import { speakerInfo, txt, type Txt } from '../systems/ui';
import { sanitize } from '../systems/font';
import type { Effects } from '../core/types';
import { finishOverlay, type OverlayData } from './overlay';
import games from '../data/minigames.json';

interface Line { speaker: string; text: string }

/** Relationship minigames: chess puzzles with Lucy, poker with Mo, dancing with Lena. */
export class MinigameScene extends Phaser.Scene {
  private data0!: OverlayData;
  private say!: Txt;
  private sayName!: Txt;
  private keyHandler?: (e: KeyboardEvent) => void;

  constructor() { super('Minigame'); }

  create(data: OverlayData): void {
    this.data0 = data;
    this.add.rectangle(0, 0, WIDTH, HEIGHT, 0x15131a, 1).setOrigin(0);
    this.add.rectangle(0, HEIGHT - 40, WIDTH, 40, 0x0e0c12).setOrigin(0);
    this.sayName = txt(this, 10, HEIGHT - 36, '');
    this.say = txt(this, 10, HEIGHT - 26, '').setMaxWidth(WIDTH - 20);
    this.events.once('shutdown', () => { if (this.keyHandler) this.input.keyboard?.off('keydown', this.keyHandler); });
    const id = data.id ?? 'chess';
    if (id === 'chess') this.chess();
    else if (id === 'poker') this.poker();
    else this.dance();
  }

  private talk(l: Line): void {
    const sp = speakerInfo(l.speaker);
    this.sayName.setText(sanitize(sp.name)).setTint(sp.color);
    this.say.setText(sanitize(l.text));
  }

  private async lines(ls: Line[]): Promise<void> {
    for (const l of ls) {
      this.talk(l);
      await this.waitClick();
    }
  }

  private waitClick(): Promise<void> {
    return new Promise((r) => {
      const go = (): void => { this.input.off('pointerdown', go); this.input.keyboard?.off('keydown-E', go); this.input.keyboard?.off('keydown-SPACE', go); r(); };
      this.time.delayedCall(250, () => {
        this.input.on('pointerdown', go);
        this.input.keyboard?.on('keydown-E', go);
        this.input.keyboard?.on('keydown-SPACE', go);
      });
    });
  }

  private finish(fx?: Effects): void {
    session.apply(fx);
    finishOverlay(this, this.data0);
  }

  // ---------------- chess ----------------
  private chess(): void {
    // a fresh board every game: the puzzle data itself is never moved
    const g = { ...games.chess, puzzles: games.chess.puzzles.map((p) => ({ ...p, pieces: { ...(p.pieces as unknown as Record<string, string>) } })) };
    txt(this, 10, 8, g.title.toUpperCase(), 0xffb347, 2);
    txt(this, 10, 62, 'Click a white', 0x8a8070);
    txt(this, 10, 71, 'piece, then its', 0x8a8070);
    txt(this, 10, 80, 'square. Or drag.', 0x8a8070);
    txt(this, 10, 96, 'ESC: stop playing', 0x8a8070);
    this.talk(g.intro);
    const S = 22;
    const ox = (WIDTH - S * 8) / 2;
    const oy = 30;
    const board = this.add.graphics();
    const pieces: Txt[] = [];
    let puzzle = 0;
    let sel: string | null = null;
    let solved = 0;
    const sq = (f: number, r: number): string => 'abcdefgh'[f] + (r + 1);
    const draw = (): void => {
      board.clear();
      pieces.forEach((p) => p.destroy());
      pieces.length = 0;
      const pz = g.puzzles[puzzle];
      for (let f = 0; f < 8; f++) for (let r = 0; r < 8; r++) {
        const x = ox + f * S;
        const y = oy + (7 - r) * S;
        const name = sq(f, r);
        board.fillStyle((f + r) % 2 ? 0xf0dcb0 : 0x8a5a34).fillRect(x, y, S, S);
        if (name === sel) board.lineStyle(2, 0xffb347).strokeRect(x + 1, y + 1, S - 2, S - 2);
        const pc = (pz.pieces as unknown as Record<string, string>)[name];
        if (pc) {
          const white = pc === pc.toUpperCase();
          board.fillStyle(0x1c1622).fillCircle(x + S / 2, y + S / 2, 9);
          board.fillStyle(white ? 0xf4f0e8 : 0x3a3040).fillCircle(x + S / 2, y + S / 2, 8);
          pieces.push(txt(this, x + 8, y + 6, pc.toUpperCase(), white ? 0x1c1622 : 0xf4f0e8));
        }
      }
      for (let i = 0; i < 8; i++) {
        pieces.push(txt(this, ox + i * S + 8, oy + S * 8 + 2, 'abcdefgh'[i], 0x8a8070));
        pieces.push(txt(this, ox - 9, oy + (7 - i) * S + 7, String(i + 1), 0x8a8070));
      }
      pieces.push(txt(this, 10, 30, `Puzzle ${puzzle + 1}/${g.puzzles.length}`, 0xc8bca0));
      pieces.push(txt(this, 10, 42, `Solved: ${solved}`, 0x9fc27a));
    };
    draw();
    let done = false;
    const squareAt = (p: Phaser.Input.Pointer): string | null => {
      const f = Math.floor((p.x - ox) / S);
      const r = 7 - Math.floor((p.y - oy) / S);
      return f < 0 || f > 7 || r < 0 || r > 7 ? null : sq(f, r);
    };
    // walk away from the board any time: what you solved still counts
    this.keyHandler = (e: KeyboardEvent): void => {
      if (e.key !== 'Escape' || done) return;
      done = true;
      this.input.removeAllListeners('pointerdown');
      this.input.removeAllListeners('pointerup');
      this.finish(solved >= g.puzzles.length ? (g.done as Effects) : undefined);
    };
    this.input.keyboard?.on('keydown', this.keyHandler);
    // drag: let go on another square and it's a move
    this.input.on('pointerup', (p: Phaser.Input.Pointer) => {
      const name = squareAt(p);
      if (sel && name && name !== sel && !done) void play(name);
    });
    this.input.on('pointerdown', (p: Phaser.Input.Pointer) => {
      const name = squareAt(p);
      if (name && !done) void play(name);
    });
    const play = async (name: string): Promise<void> => {
      const pz = g.puzzles[puzzle];
      const pcs = pz.pieces as unknown as Record<string, string>;
      if (!sel) {
        if (pcs[name] && pcs[name] === pcs[name].toUpperCase()) { sel = name; audio.click(); draw(); }
        return;
      }
      const move = sel + name;
      sel = null;
      if (pcs[name] && pcs[name] === pcs[name].toUpperCase()) { sel = name; draw(); return; }
      if (pz.solutions.includes(move)) {
        audio.pickup();
        solved++;
        session.apply(g.perSolve as Effects);
        pcs[name] = pcs[move.slice(0, 2)];
        delete pcs[move.slice(0, 2)];
        draw();
        this.talk({ speaker: 'LUCY', text: pz.win });
        this.input.enabled = false;
        await this.wait(1800);
        this.input.enabled = true;
        puzzle++;
        if (puzzle >= g.puzzles.length) {
          done = true;
          this.input.removeAllListeners('pointerdown');
          this.input.removeAllListeners('pointerup');
          await this.lines(g.outro);
          this.finish(g.done as Effects);
          return;
        }
        this.talk({ speaker: 'LUCY', text: 'Next one.' });
        draw();
      } else {
        audio.empty();
        this.talk({ speaker: 'LUCY', text: `Nope. ${pz.hint}` });
        draw();
      }
    };
  }

  private wait(ms: number): Promise<void> { return new Promise((r) => this.time.delayedCall(ms, r)); }

  // ---------------- poker ----------------
  private poker(): void {
    const g = games.poker;
    txt(this, 10, 8, g.title.toUpperCase(), 0xffb347, 2);
    this.add.rectangle(30, 30, WIDTH - 60, 190, 0x2a7a4a).setOrigin(0).setStrokeStyle(3, 0x5a3018);
    const suits = ['S', 'H', 'D', 'C'];
    const deckNew = (): number[] => Phaser.Utils.Array.Shuffle([...Array(52).keys()]);
    const rankName = (c: number): string => '23456789TJQKA'[c % 13];
    let deck: number[] = [];
    let mine: number[] = [];
    let his: number[] = [];
    let hold = [false, false, false, false, false];
    let hand = 0;
    let wins = 0;
    let phase: 'hold' | 'show' = 'hold';
    const objs: Phaser.GameObjects.GameObject[] = [];
    const drawBtn = txt(this, WIDTH / 2 - 15, 200, '[ DRAW ]', 0xffb347).setInteractive({ useHandCursor: true });
    const score = (h: number[]): [number, number[]] => {
      const ranks = h.map((c) => c % 13).sort((a, b) => b - a);
      const counts = new Map<number, number>();
      ranks.forEach((r) => counts.set(r, (counts.get(r) ?? 0) + 1));
      const groups = [...counts.entries()].sort((a, b) => b[1] - a[1] || b[0] - a[0]);
      const flush = h.every((c) => Math.floor(c / 13) === Math.floor(h[0] / 13));
      const uniq = [...new Set(ranks)];
      const straight = uniq.length === 5 && (ranks[0] - ranks[4] === 4 || ranks.join() === '12,3,2,1,0');
      const kick = groups.map((x) => x[0]);
      if (straight && flush) return [8, kick];
      if (groups[0][1] === 4) return [7, kick];
      if (groups[0][1] === 3 && groups[1][1] === 2) return [6, kick];
      if (flush) return [5, kick];
      if (straight) return [4, kick];
      if (groups[0][1] === 3) return [3, kick];
      if (groups[0][1] === 2 && groups[1][1] === 2) return [2, kick];
      if (groups[0][1] === 2) return [1, kick];
      return [0, kick];
    };
    const NAMES = ['high card', 'a pair', 'two pair', 'three of a kind', 'a straight', 'a flush', 'a full house', 'four of a kind', 'a straight flush'];
    const card = (x: number, y: number, c: number, faceUp: boolean, held = false, idx = -1): void => {
      const r = this.add.rectangle(x, y, 34, 46, faceUp ? 0xf4f0e8 : 0x8a2a30).setOrigin(0).setStrokeStyle(2, held ? 0xffb347 : 0x1c1622);
      objs.push(r);
      if (faceUp) {
        const red = Math.floor(c / 13) === 1 || Math.floor(c / 13) === 2;
        objs.push(txt(this, x + 4, y + 4, rankName(c), red ? 0xc02828 : 0x1c1622, 2));
        objs.push(txt(this, x + 20, y + 30, suits[Math.floor(c / 13)], red ? 0xc02828 : 0x1c1622));
      }
      if (idx >= 0) {
        r.setInteractive({ useHandCursor: true }).on('pointerdown', () => { if (phase === 'hold') { hold[idx] = !hold[idx]; audio.click(); render(); } });
        if (held) objs.push(txt(this, x + 4, y + 48, 'HOLD', 0xffb347));
      }
    };
    const render = (): void => {
      objs.forEach((o) => o.destroy());
      objs.length = 0;
      objs.push(txt(this, 40, 36, `MO`, 0x8fb4d8), txt(this, 40, 140, 'DEZ', 0xc9a46a), txt(this, WIDTH - 110, 36, `Hand ${hand + 1}/${g.hands}  Won ${wins}`, 0xe8dcc0));
      his.forEach((c, i) => card(120 + i * 40, 50, c, phase === 'show'));
      mine.forEach((c, i) => card(120 + i * 40, 130, c, true, hold[i] && phase === 'hold', i));
      drawBtn.setText(phase === 'hold' ? '[ DRAW ]' : '[ NEXT ]');
    };
    const deal = (): void => {
      deck = deckNew();
      mine = deck.splice(0, 5);
      his = deck.splice(0, 5);
      hold = [false, false, false, false, false];
      phase = 'hold';
      render();
    };
    drawBtn.on('pointerdown', async () => {
      if (phase === 'hold') {
        mine = mine.map((c, i) => (hold[i] ? c : deck.pop()!));
        // Mo keeps any pairs or better, else his two highest.
        const counts = new Map<number, number>();
        his.forEach((c) => counts.set(c % 13, (counts.get(c % 13) ?? 0) + 1));
        const keepPairs = his.filter((c) => (counts.get(c % 13) ?? 0) >= 2);
        const keep = keepPairs.length ? keepPairs : [...his].sort((a, b) => (b % 13) - (a % 13)).slice(0, 2);
        his = [...keep, ...deck.splice(0, 5 - keep.length)];
        phase = 'show';
        render();
        const [a, ak] = score(mine);
        const [b, bk] = score(his);
        let cmp = a - b;
        for (let i = 0; cmp === 0 && i < ak.length; i++) cmp = ak[i] - bk[i];
        if (cmp > 0) wins++;
        this.talk({ speaker: cmp > 0 ? 'DEZ' : 'MO', text: cmp > 0 ? `${NAMES[a]}. Pay up, kid.` : cmp < 0 ? `${NAMES[b]}! Read 'em and weep, Dez!` : 'A split pot. Even Steven.' });
        audio.pickup();
      } else {
        const b = g.banter[hand];
        hand++;
        if (b) { this.talk(b); await this.waitClick(); }
        if (hand >= g.hands) {
          drawBtn.destroy();
          objs.forEach((o) => o.destroy());
          await this.lines([wins >= 2 ? g.outroWin : g.outroLose]);
          this.finish(g.done as Effects);
          return;
        }
        deal();
      }
    });
    this.talk(g.intro);
    deal();
  }

  // ---------------- dance ----------------
  private dance(): void {
    const g = games.dance;
    txt(this, 10, 8, g.title.toUpperCase(), 0xffb347, 2);
    // ballroom backdrop
    this.add.rectangle(0, 26, WIDTH, 196, 0x3a1a2a).setOrigin(0);
    for (let i = 0; i < 12; i++) this.add.circle(20 + i * 40, 40, 3, 0xffd890);
    const lanes = ['LEFT', 'UP', 'DOWN', 'RIGHT'];
    const arrows = ['<', '^', 'v', '>'];
    const lx = (i: number): number => WIDTH / 2 - 60 + i * 40;
    const hitY = 190;
    for (let i = 0; i < 4; i++) {
      this.add.rectangle(lx(i), 110, 30, 170, 0x000000, 0.25);
      this.add.rectangle(lx(i), hitY, 30, 4, 0xffb347);
      txt(this, lx(i) - 3, hitY + 6, arrows[i], 0xffb347);
    }
    const beat = 60000 / g.bpm;
    const notes: { lane: number; t: number; obj: Phaser.GameObjects.Rectangle; done: boolean }[] = [];
    const start = this.time.now + 2500;
    let tt = 0;
    for (let n = 0; n < g.notes; n++) {
      tt += beat * (n % 8 === 7 ? 2 : n % 3 === 0 ? 0.5 : 1);
      const lane = Phaser.Math.Between(0, 3);
      notes.push({ lane, t: start + tt, obj: this.add.rectangle(lx(lane), -20, 26, 10, [0xe04050, 0x3a6ac8, 0x9fc27a, 0xf0c040][lane]).setStrokeStyle(1, 0x1c1622), done: false });
    }
    let hits = 0;
    let misses = 0;
    const scoreT = txt(this, 10, 30, '', 0xe8dcc0);
    const feedback = txt(this, WIDTH / 2, 150, '', 0xffb347, 2).setOrigin(0.5);
    const press = (lane: number): void => {
      const now = this.time.now;
      const n = notes.find((x) => !x.done && x.lane === lane && Math.abs(x.t - now) < 140);
      if (n) {
        n.done = true; hits++; n.obj.setFillStyle(0xffffff); this.tweens.add({ targets: n.obj, alpha: 0, scale: 1.6, duration: 200 });
        feedback.setText(Math.abs(n.t - now) < 60 ? 'SWELL!' : 'NICE').setAlpha(1);
        audio.blip();
      } else { feedback.setText('oops').setAlpha(1); audio.empty(); }
    };
    const codes: Record<string, number> = { ArrowLeft: 0, KeyA: 0, ArrowUp: 1, KeyW: 1, ArrowDown: 2, KeyS: 2, ArrowRight: 3, KeyD: 3 };
    this.keyHandler = (e: KeyboardEvent): void => { if (codes[e.code] !== undefined) press(codes[e.code]); };
    this.input.keyboard!.on('keydown', this.keyHandler);
    for (let i = 0; i < 4; i++) {
      this.add.zone(lx(i), 110, 34, 200).setInteractive().on('pointerdown', () => press(i));
    }
    audio.playTheme('swing');
    this.talk(g.intro);
    let ended = false;
    this.events.on('update', async (time: number) => {
      if (ended) return;
      for (const n of notes) {
        if (n.done) continue;
        n.obj.y = hitY - (n.t - time) * 0.09;
        if (time - n.t > 160) { n.done = true; misses++; n.obj.setAlpha(0.2); }
      }
      feedback.alpha = Math.max(0, feedback.alpha - 0.02);
      scoreT.setText(`Steps ${hits}   Missed ${misses}`);
      if (notes.every((n) => n.done)) {
        ended = true;
        const pct = hits / notes.length;
        const res = pct >= 0.7 ? g.good : g.ok;
        await this.wait(600);
        await this.lines([{ speaker: res.speaker, text: res.text }]);
        session.apply(res.effects as Effects);
        this.finish(g.done as Effects);
      }
    });
  }
}
