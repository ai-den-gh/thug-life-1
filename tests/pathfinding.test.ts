import { describe, expect, it } from 'vitest';
import { findPath } from '../src/systems/pathfinding';

const grid = (rows: string[]) => ({
  cols: rows[0].length,
  rows: rows.length,
  passable: (x: number, y: number) => rows[y][x] !== '#',
});

describe('findPath', () => {
  it('walks around a wall instead of through it', () => {
    const g = grid([
      '.....',
      '.###.',
      '.#...',
      '.#.#.',
      '.....',
    ]);
    const p = findPath(g.cols, g.rows, g.passable, { x: 2, y: 2 }, { x: 0, y: 0 })!;
    expect(p).not.toBeNull();
    expect(p[p.length - 1]).toEqual({ x: 0, y: 0 });
    for (const t of p) expect(g.passable(t.x, t.y)).toBe(true);
  });

  it('returns null when the goal is sealed off', () => {
    const g = grid([
      '..#..',
      '..#..',
      '..#..',
    ]);
    expect(findPath(g.cols, g.rows, g.passable, { x: 0, y: 1 }, { x: 4, y: 1 })).toBeNull();
  });

  it('retargets a blocked goal to a neighbouring tile', () => {
    const g = grid([
      '.....',
      '..#..',
      '.....',
    ]);
    const p = findPath(g.cols, g.rows, g.passable, { x: 0, y: 1 }, { x: 2, y: 1 })!;
    const end = p[p.length - 1];
    expect(g.passable(end.x, end.y)).toBe(true);
    expect(Math.abs(end.x - 2) + Math.abs(end.y - 1)).toBeLessThanOrEqual(2);
  });

  it('does not cut corners diagonally', () => {
    const g = grid([
      '.#',
      '..',
    ]);
    const p = findPath(g.cols, g.rows, g.passable, { x: 0, y: 0 }, { x: 1, y: 1 })!;
    expect(p.length).toBe(2);
  });
});
