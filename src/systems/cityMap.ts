/**
 * Port Ashby as an open map for free roam between missions: a grid of city blocks cut by two-lane
 * roads, sidewalks with street lamps, plazas, alleys and parking lots, and the harbor along the
 * bottom edge. Generated from a fixed seed so the city is the same every time.
 *
 * Tile letters match mission maps: '#' building, '=' road, '.' sidewalk, '_' concrete, ':' pier,
 * '~' water, 'L' street lamp, 'c' crate.
 */

export const BLOCK_W = 16; // road (3) + sidewalk + 11 interior + sidewalk
export const BLOCK_H = 14; // road (3) + sidewalk + 9 interior + sidewalk
const BX = 6;
const BY = 5;
export const CITY_COLS = BLOCK_W * BX + 3;
const ROAD_ROWS = BLOCK_H * BY + 3;
export const CITY_ROWS = ROAD_ROWS + 8;

/** A traffic lane: cars run along `fixed` (a tile row for 'h' lanes, a column for 'v') in direction `dir`. */
export interface Lane { axis: 'h' | 'v'; fixed: number; dir: 1 | -1 }
export interface ParkedCar { x: number; y: number; vertical: boolean }

export interface CityMap {
  map: string[];
  lanes: Lane[];
  parked: ParkedCar[];
  /** Sidewalk tiles, for pedestrians. */
  sidewalks: [number, number][];
  spawn: [number, number];
}

function rng(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

let cached: CityMap | null = null;

export function cityMap(): CityMap {
  if (cached) return cached;
  const rand = rng(1939);
  const g: string[][] = Array.from({ length: CITY_ROWS }, () => Array<string>(CITY_COLS).fill('#'));
  const put = (x: number, y: number, c: string): void => { if (x >= 0 && y >= 0 && x < CITY_COLS && y < CITY_ROWS) g[y][x] = c; };

  // roads, then the sidewalk ring of every block
  for (let y = 0; y < ROAD_ROWS; y++) {
    for (let x = 0; x < CITY_COLS; x++) {
      const rx = x % BLOCK_W;
      const ry = y % BLOCK_H;
      if (rx < 3 || ry < 3) g[y][x] = '=';
      else if (rx === 3 || rx === BLOCK_W - 1 || ry === 3 || ry === BLOCK_H - 1) g[y][x] = '.';
    }
  }

  const parked: ParkedCar[] = [];
  // block interiors
  for (let by = 0; by < BY; by++) {
    for (let bx = 0; bx < BX; bx++) {
      const x0 = bx * BLOCK_W + 4;
      const y0 = by * BLOCK_H + 4;
      const w = BLOCK_W - 5;
      const h = BLOCK_H - 5;
      const r = rand();
      if (r < 0.14) {
        // plaza with a lamp and a few crates
        for (let y = y0; y < y0 + h; y++) for (let x = x0; x < x0 + w; x++) put(x, y, '_');
        put(x0 + Math.floor(w / 2), y0 + Math.floor(h / 2), 'L');
        for (let k = 0; k < 3; k++) put(x0 + 1 + Math.floor(rand() * (w - 2)), y0 + 1 + Math.floor(rand() * (h - 2)), 'c');
      } else if (r < 0.3) {
        // parking lot
        for (let y = y0; y < y0 + h; y++) for (let x = x0; x < x0 + w; x++) put(x, y, '_');
        for (let x = x0 + 1; x < x0 + w - 1; x += 3) if (rand() < 0.55) parked.push({ x, y: y0 + 1, vertical: true });
        for (let x = x0 + 1; x < x0 + w - 1; x += 3) if (rand() < 0.4) parked.push({ x, y: y0 + h - 3, vertical: true });
      } else if (r < 0.5) {
        // two buildings with an alley between them
        const ax = x0 + 3 + Math.floor(rand() * (w - 6));
        for (let y = y0; y < y0 + h; y++) put(ax, y, '_');
        if (rand() < 0.7) put(ax, y0 + 2 + Math.floor(rand() * (h - 4)), 'c');
      }
      // otherwise the whole block is one building
    }
  }

  // street lamps along the sidewalks
  for (let y = 0; y < ROAD_ROWS; y++) {
    for (let x = 0; x < CITY_COLS; x++) {
      if (g[y][x] !== '.') continue;
      const rx = x % BLOCK_W;
      const ry = y % BLOCK_H;
      if ((ry === 3 || ry === BLOCK_H - 1) && rx === 9) put(x, y, 'L');
      if ((rx === 3 || rx === BLOCK_W - 1) && ry === 8) put(x, y, 'L');
    }
  }

  // the harbor: a boardwalk, piers and the lake
  for (let y = ROAD_ROWS; y < CITY_ROWS; y++) {
    for (let x = 0; x < CITY_COLS; x++) {
      if (y === ROAD_ROWS) put(x, y, '.');
      else if (y === ROAD_ROWS + 1) put(x, y, ':');
      else put(x, y, x % 12 < 2 && y < ROAD_ROWS + 6 ? ':' : '~');
    }
  }
  for (let x = 5; x < CITY_COLS; x += 12) put(x, ROAD_ROWS, 'L');

  // two lanes per road: the upper/left lane runs west/north, the lower/right lane east/south
  const lanes: Lane[] = [];
  for (let by = 0; by <= BY; by++) {
    lanes.push({ axis: 'h', fixed: by * BLOCK_H, dir: -1 }, { axis: 'h', fixed: by * BLOCK_H + 2, dir: 1 });
  }
  for (let bx = 0; bx <= BX; bx++) {
    lanes.push({ axis: 'v', fixed: bx * BLOCK_W, dir: -1 }, { axis: 'v', fixed: bx * BLOCK_W + 2, dir: 1 });
  }

  const sidewalks: [number, number][] = [];
  for (let y = 0; y < CITY_ROWS; y++) for (let x = 0; x < CITY_COLS; x++) if (g[y][x] === '.') sidewalks.push([x, y]);

  const spawn: [number, number] = [BLOCK_W * 2 + 5, BLOCK_H * 2 + 3];
  cached = { map: g.map((r) => r.join('')), lanes, parked, sidewalks, spawn };
  return cached;
}

/** Where the marker for a mission sits: a sidewalk tile picked from the mission id, away from the spawn. */
export function markerTile(missionId: string): [number, number] {
  const { sidewalks, spawn } = cityMap();
  let h = 2166136261;
  for (const ch of missionId) h = Math.imul(h ^ ch.charCodeAt(0), 16777619) >>> 0;
  const far = sidewalks.filter(([x, y]) => {
    const d = Math.hypot(x - spawn[0], y - spawn[1]);
    return d > 14 && d < 34;
  });
  return far[h % far.length];
}
