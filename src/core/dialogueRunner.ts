import type { Condition, Effects, GameState } from './types';
import { applyEffects, checkCondition } from './meters';

export interface DialogueChoice {
  text: string;
  next?: string | null;
  effects?: Effects;
  if?: Condition | Condition[];
}

export interface DialogueNode {
  speaker?: string;
  text?: string;
  next?: string | null;
  effects?: Effects;
  choices?: DialogueChoice[];
  /** Timed choice: when it runs out, silence counts as a choice. */
  timeout?: { seconds: number; next?: string | null; effects?: Effects };
  /** Conditional jump node (no text). First matching branch wins. */
  branch?: { if?: Condition | Condition[]; next: string | null }[];
}

export interface Dialogue {
  start: string;
  nodes: Record<string, DialogueNode>;
}

export class DialogueRunner {
  current: DialogueNode | null = null;
  currentId: string | null = null;
  /** Log of picked choice texts ("(silence)" for timeouts). */
  readonly picks: string[] = [];

  constructor(private dialogue: Dialogue, private state: GameState) {
    this.goto(dialogue.start);
  }

  get done(): boolean {
    return this.current === null;
  }

  visibleChoices(): DialogueChoice[] {
    return (this.current?.choices ?? []).filter((c) => checkCondition(this.state, c.if));
  }

  hasChoices(): boolean {
    return this.visibleChoices().length > 0;
  }

  advance(): void {
    if (!this.current || this.hasChoices()) return;
    this.goto(this.current.next ?? null);
  }

  choose(index: number): void {
    const c = this.visibleChoices()[index];
    if (!c) return;
    this.picks.push(c.text);
    applyEffects(this.state, c.effects);
    this.goto(c.next ?? null);
  }

  timeout(): void {
    const t = this.current?.timeout;
    if (!t) return;
    this.picks.push('(silence)');
    applyEffects(this.state, t.effects);
    this.goto(t.next ?? null);
  }

  private goto(id: string | null, depth = 0): void {
    if (depth > 50) throw new Error('Dialogue branch loop');
    if (!id) {
      this.current = null;
      this.currentId = null;
      return;
    }
    const node = this.dialogue.nodes[id];
    if (!node) throw new Error(`Missing dialogue node: ${id}`);
    applyEffects(this.state, node.effects);
    if (node.branch) {
      const b = node.branch.find((br) => checkCondition(this.state, br.if));
      this.goto(b ? b.next : node.next ?? null, depth + 1);
      return;
    }
    this.current = node;
    this.currentId = id;
  }
}
