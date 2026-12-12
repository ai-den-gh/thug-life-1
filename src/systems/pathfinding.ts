/**
 * A* on the tile grid, 8-way without cutting corners. Pure (no Phaser) so it can be unit-tested.
 * `passable(tx, ty)` decides which tiles can be walked; the result is a list of tile coordinates
 * from the first step after `from` up to and including `to`, smoothed so that straight runs collapse.
 */
export type Passable = (tx: number, ty: number) => boolean;

export interface Tile { x: number; y: number }

const SQRT2 = Math.SQRT2;
const DIRS: [number, number, number][] = [
  [1, 0, 1], [-1, 0, 1], [0, 1, 1], [0, -1, 1],
  [1, 1, SQRT2], [1, -1, SQRT2], [-1, 1, SQRT2], [-1, -1, SQRT2],
];

/** Binary min-heap keyed by f-score. */
class Heap {
  private items: number[] = [];
  private keys: number[] = [];
  get size(): number { return this.items.length; }
  push(item: number, key: number): void {
    this.items.push(item);
    this.keys.push(key);
    let i = this.items.length - 1;
    while (i > 0) {
      const p = (i - 1) >> 1;
      if (this.keys[p] <= this.keys[i]) break;
      this.swap(i, p);
      i = p;
    }
  }
  pop(): number {
    const top = this.items[0];
    const lastItem = this.items.pop()!;
    const lastKey = this.keys.pop()!;
    if (this.items.length) {
      this.items[0] = lastItem;
      this.keys[0] = lastKey;
      let i = 0;
      for (;;) {
        const l = i * 2 + 1;
        const r = l + 1;
        let m = i;
        if (l < this.keys.length && this.keys[l] < this.keys[m]) m = l;
        if (r < this.keys.length && this.keys[r] < this.keys[m]) m = r;
        if (m === i) break;
        this.swap(i, m);
        i = m;
      }
    }
    return top;
  }
  private swap(a: number, b: number): void {
    [this.items[a], this.items[b]] = [this.items[b], this.items[a]];
    [this.keys[a], this.keys[b]] = [this.keys[b], this.keys[a]];
  }
}

/** Find a path; if `to` is blocked, aim for the nearest passable tile next to it. Null when unreachable. */
export function findPath(cols: number, rows: number, passable: Passable, from: Tile, to: Tile, maxNodes = 4000): Tile[] | null {
  const ok = (x: number, y: number): boolean => x >= 0 && y >= 0 && x < cols && y < rows && passable(x, y);
  let goal = to;
  if (!ok(goal.x, goal.y)) {
    let best: Tile | null = null;
    let bd = Infinity;
    for (let r = 1; r <= 2 && !best; r++) {
      for (let dy = -r; dy <= r; dy++) {
        for (let dx = -r; dx <= r; dx++) {
          const x = to.x + dx;
          const y = to.y + dy;
          if (!ok(x, y)) continue;
          const d = Math.hypot(x - from.x, y - from.y);
          if (d < bd) { bd = d; best = { x, y }; }
        }
      }
    }
    if (!best) return null;
    goal = best;
  }
  if (from.x === goal.x && from.y === goal.y) return [];
  const idx = (x: number, y: number): number => y * cols + x;
  const g = new Map<number, number>();
  const came = new Map<number, number>();
  const closed = new Set<number>();
  const open = new Heap();
  const h = (x: number, y: number): number => {
    const dx = Math.abs(x - goal.x);
    const dy = Math.abs(y - goal.y);
    return dx + dy + (SQRT2 - 2) * Math.min(dx, dy);
  };
  const start = idx(from.x, from.y);
  g.set(start, 0);
  open.push(start, h(from.x, from.y));
  const target = idx(goal.x, goal.y);
  let expanded = 0;
  while (open.size) {
    const cur = open.pop();
    if (cur === target) break;
    if (closed.has(cur)) continue;
    closed.add(cur);
    if (++expanded > maxNodes) return null;
    const cx = cur % cols;
    const cy = (cur - cx) / cols;
    const cg = g.get(cur)!;
    for (const [dx, dy, cost] of DIRS) {
      const nx = cx + dx;
      const ny = cy + dy;
      if (!ok(nx, ny)) continue;
      if (dx && dy && (!ok(cx + dx, cy) || !ok(cx, cy + dy))) continue; // no corner cutting
      const n = idx(nx, ny);
      if (closed.has(n)) continue;
      const ng = cg + cost;
      if (ng < (g.get(n) ?? Infinity)) {
        g.set(n, ng);
        came.set(n, cur);
        open.push(n, ng + h(nx, ny));
      }
    }
  }
  if (!came.has(target)) return null;
  const out: Tile[] = [];
  for (let c = target; c !== start; c = came.get(c)!) out.push({ x: c % cols, y: Math.floor(c / cols) });
  out.reverse();
  return smooth(out, from, ok);
}

/** Drop waypoints that can be skipped with a straight walk (sampled against the grid). */
function smooth(path: Tile[], from: Tile, ok: (x: number, y: number) => boolean): Tile[] {
  if (path.length < 3) return path;
  const clear = (a: Tile, b: Tile): boolean => {
    const steps = Math.ceil(Math.hypot(b.x - a.x, b.y - a.y) * 3);
    for (let i = 1; i < steps; i++) {
      const t = i / steps;
      const x = a.x + (b.x - a.x) * t;
      const y = a.y + (b.y - a.y) * t;
      // check the tiles a body-width around the line, so smoothed paths don't clip corners
      for (const [ox, oy] of [[0.3, 0.3], [-0.3, 0.3], [0.3, -0.3], [-0.3, -0.3]]) {
        if (!ok(Math.round(x + ox), Math.round(y + oy))) return false;
      }
    }
    return true;
  };
  const out: Tile[] = [];
  let anchor = from;
  let i = 0;
  while (i < path.length) {
    let j = path.length - 1;
    while (j > i && !clear(anchor, path[j])) j--;
    out.push(path[j]);
    anchor = path[j];
    i = j + 1;
  }
  return out;
}
