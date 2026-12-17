import { MISSIONS } from '../data/index';
/**
 * Port Ashby as an open map for free roam between missions: a grid of city blocks cut by two-lane
 * roads, sidewalks with street lamps, plazas, alleys and parking lots, and the harbor along the
 * bottom edge. Generated from a fixed seed so the city is the same every time.
 *
 * Tile letters match mission maps: '#' building, '=' road, '.' sidewalk, '_' concrete, ':' pier,
 * '~' water, 'L' street lamp, 'c' crate.
 */

/** Road width in tiles: two lanes, each two tiles wide. */
export const ROAD = 4;
export const BLOCK_W = 17; // road (4) + sidewalk + 11 interior + sidewalk
export const BLOCK_H = 15; // road (4) + sidewalk + 9 interior + sidewalk
export const BX = 9;
export const BY = 7;
export const CITY_COLS = BLOCK_W * BX + ROAD;
/** Open country east of town: fields, the highway in, the state penitentiary at the end of it. */
export const COUNTRY_W = 72;
export const MAP_COLS = CITY_COLS + COUNTRY_W;
/** The highway's top row: it carries on the east-west road at this row of blocks out of town. */
export const HWY_Y = BLOCK_H * 3;
/** The penitentiary: its walls (tiles), and the gate where the highway runs in on the west side. */
export const PRISON = { x: MAP_COLS - 24, y: HWY_Y - 9, w: 22, h: ROAD + 18 };
const ROAD_ROWS = BLOCK_H * BY + ROAD;
/** Rows of the street grid (where the traffic runs), above the harbor. */
export const STREET_ROWS = ROAD_ROWS;
export const CITY_ROWS = ROAD_ROWS + 8;
/** Interiors sit on a strip below the lake, out of sight of the street. */
const ROOM_W = 16;
const ROOM_H = 11;
/** Two strips of interiors below the harbor: the shops, and under them the bank. */
const MAP_ROWS = CITY_ROWS + 1 + (ROOM_H + 1) * 2;
/** The room kind of the Port Ashby Savings Bank (only one building in town opens onto it). */
export const BANK_KIND = 6;
/** The 3rd Precinct house, with the cells at the back. */
export const POLICE_KIND = 7;
/** Ma Rossi's laundry: only the Rossi Hand Laundry opens onto it. */
export const LAUNDRY_KIND = 8;
/** The jail cell in the precinct room (offset from the room's top left), and where you stand in it. */
export const CELL = { x: 10, y: 1, w: 5, h: 4 };

/** What's behind a building's front door. Buildings of the same kind share one interior. */
export interface Room {
  kind: number;
  name: string;
  x: number; y: number; w: number; h: number;
  floor: string;
  /** Where you appear inside, and the doorway out (tiles). */
  spawn: [number, number];
  exit: [number, number];
  keeper: { cast: string; x: number; y: number; greet: string[] };
  props: { key: string; x: number; y: number; solid?: boolean }[];
  crates?: [number, number][];
  shop?: boolean;
}

const ROOM_KINDS: Omit<Room, 'kind' | 'x' | 'y' | 'w' | 'h' | 'spawn' | 'exit'>[] = [
  {
    name: "Sal's Diner", floor: ';',
    keeper: { cast: 'ped_baker', x: 7, y: 2, greet: ['Coffee? Pie? Sit anywhere, hon.', "Kitchen closes at two. After that it's coffee and opinions."] },
    props: [{ key: 'bar', x: 3, y: 3, solid: true }, { key: 'bar', x: 6, y: 3, solid: true }, { key: 'table', x: 2, y: 6, solid: true }, { key: 'table', x: 6, y: 6, solid: true }, { key: 'table', x: 10, y: 6, solid: true }, { key: 'table', x: 12, y: 3, solid: true }, { key: 'plant', x: 13, y: 1 }, { key: 'plant', x: 1, y: 8 }, { key: 'record', x: 1, y: 1 }, { key: 'poster', x: 10, y: 1 }, { key: 'phone', x: 14, y: 8 }],
  },
  {
    name: 'The Anchor Bar', floor: ':',
    keeper: { cast: 'ped_bartender', x: 6, y: 2, greet: ["What'll it be? And don't say milk.", 'Long day? Everybody in here had a long day.'] },
    props: [{ key: 'bar', x: 3, y: 3, solid: true }, { key: 'bar', x: 6, y: 3, solid: true }, { key: 'piano', x: 12, y: 1, solid: true }, { key: 'cards', x: 3, y: 7, solid: true }, { key: 'table', x: 8, y: 7, solid: true }, { key: 'table', x: 12, y: 5, solid: true }, { key: 'barrel', x: 1, y: 1, solid: true }, { key: 'barrel', x: 2, y: 1, solid: true }, { key: 'barrel', x: 1, y: 2, solid: true }, { key: 'poster', x: 7, y: 1 }, { key: 'plant', x: 14, y: 8 }],
  },
  {
    name: "Izzy's Pawn & Sundries", floor: ',', shop: true,
    keeper: { cast: 'ped_dealer', x: 7, y: 2, greet: ['Cash only. No questions, no receipts.', "Look, don't touch. Unless you're buying."] },
    props: [{ key: 'desk', x: 6, y: 3, solid: true }, { key: 'desk', x: 8, y: 3, solid: true }, { key: 'safe', x: 13, y: 1, solid: true }, { key: 'lockers', x: 1, y: 1, solid: true }, { key: 'lockers', x: 1, y: 5, solid: true }, { key: 'poster', x: 10, y: 1 }, { key: 'record', x: 11, y: 1 }, { key: 'newsstand', x: 11, y: 6, solid: true }, { key: 'chess', x: 4, y: 7, solid: true }, { key: 'plant', x: 2, y: 8 }, { key: 'phone', x: 14, y: 4 }],
  },
  {
    name: "Gino's Barbershop", floor: ';',
    keeper: { cast: 'ped_oldman', x: 6, y: 3, greet: ['Shave and a trim? You look like a man with a story.', 'Sit, sit. I cut the mayor once. He tipped lousy.'] },
    props: [{ key: 'desk', x: 4, y: 4, solid: true }, { key: 'desk', x: 8, y: 4, solid: true }, { key: 'bench', x: 2, y: 7, solid: true }, { key: 'bench', x: 9, y: 7, solid: true }, { key: 'lockers', x: 3, y: 1, solid: true }, { key: 'poster', x: 8, y: 1 }, { key: 'poster', x: 10, y: 1 }, { key: 'plant', x: 13, y: 1 }, { key: 'phone', x: 1, y: 2 }, { key: 'chess', x: 12, y: 5, solid: true }, { key: 'newsstand', x: 12, y: 8, solid: true }],
  },
  {
    name: 'Kowalski Grocery', floor: ':',
    keeper: { cast: 'ped_housewife', x: 7, y: 2, greet: ['Fresh bread today. Day-old tomorrow, half price.', "You're tracking mud in! ...Fine. What do you need?"] },
    props: [{ key: 'desk', x: 6, y: 3, solid: true }, { key: 'lockers', x: 1, y: 1, solid: true }, { key: 'lockers', x: 9, y: 1, solid: true }, { key: 'barrel', x: 1, y: 6, solid: true }, { key: 'barrel', x: 2, y: 6, solid: true }, { key: 'barrel', x: 1, y: 7, solid: true }, { key: 'plant', x: 13, y: 7 }, { key: 'plant', x: 14, y: 8 }, { key: 'pump', x: 13, y: 1, solid: true }, { key: 'newsstand', x: 11, y: 4, solid: true }],
    crates: [[4, 6], [4, 7], [5, 7], [10, 6], [10, 7], [11, 7]],
  },
  {
    name: 'Harbor Warehouse', floor: '_',
    keeper: { cast: 'ped_dockworker', x: 4, y: 3, greet: ["You lost? This ain't a public building, pal.", "If Morrow sent you, the crates are by the back wall."] },
    props: [{ key: 'lockers', x: 1, y: 1, solid: true }, { key: 'desk', x: 3, y: 4, solid: true }, { key: 'phone', x: 5, y: 4 }, { key: 'barrel', x: 13, y: 1, solid: true }, { key: 'barrel', x: 14, y: 1, solid: true }, { key: 'barrel', x: 13, y: 2, solid: true }, { key: 'crane', x: 9, y: 1, solid: true }, { key: 'ledger', x: 4, y: 4 }],
    crates: [[7, 4], [8, 4], [7, 5], [11, 4], [12, 4], [12, 5], [11, 7], [12, 7], [13, 7], [1, 7], [2, 7], [1, 8], [6, 8]],
  },
  {
    // BANK_KIND: marble floor, a long teller counter, the vault at the back
    name: 'Port Ashby Savings Bank', floor: ';',
    keeper: { cast: 'ped_businessman', x: 7, y: 2, greet: ['Deposits on the left, withdrawals on the right.', 'Good afternoon. Do you have an account with us, sir?'] },
    props: [{ key: 'bar', x: 2, y: 3, solid: true }, { key: 'bar', x: 5, y: 3, solid: true }, { key: 'bar', x: 8, y: 3, solid: true }, { key: 'safe', x: 13, y: 1, solid: true }, { key: 'lockers', x: 11, y: 1, solid: true }, { key: 'bench', x: 2, y: 7, solid: true }, { key: 'bench', x: 10, y: 7, solid: true }, { key: 'plant', x: 1, y: 8 }, { key: 'plant', x: 14, y: 8 }, { key: 'poster', x: 5, y: 1 }, { key: 'desk', x: 13, y: 5, solid: true }],
  },
  {
    // POLICE_KIND: the desk sergeant up front, lockers and a bench, the cells at the back right
    name: '3rd Precinct', floor: '_',
    keeper: { cast: 'cop', x: 4, y: 3, greet: ['Name and business. Make it quick.', "Lost your dog? Fill out a form. Lost your wallet? Fill out two."] },
    props: [{ key: 'desk', x: 3, y: 4, solid: true }, { key: 'desk', x: 5, y: 4, solid: true }, { key: 'phone', x: 6, y: 4 }, { key: 'lockers', x: 1, y: 1, solid: true }, { key: 'lockers', x: 2, y: 1, solid: true }, { key: 'bench', x: 2, y: 7, solid: true }, { key: 'bench', x: 11, y: 7, solid: true }, { key: 'poster', x: 6, y: 1 }, { key: 'poster', x: 8, y: 1 }, { key: 'ledger', x: 4, y: 4 }, { key: 'plant', x: 14, y: 8 }],
  },
  {
    // LAUNDRY_KIND: Ma's counter up front, washtubs and lines of washing behind, steam and soap
    name: 'Rossi Hand Laundry', floor: ':',
    keeper: { cast: 'rosa', x: 7, y: 2, greet: ["Marco? No - one of his friends. Sit, I'll get you coffee.", "You smell like the docks. Give me that shirt.", 'Wine. Whatever it is, it was wine. I get it out.'] },
    props: [{ key: 'desk', x: 5, y: 3, solid: true }, { key: 'desk', x: 8, y: 3, solid: true }, { key: 'washtub', x: 2, y: 5, solid: true }, { key: 'washtub', x: 2, y: 7, solid: true }, { key: 'washtub', x: 13, y: 5, solid: true }, { key: 'linen', x: 4, y: 6 }, { key: 'linen', x: 10, y: 6 }, { key: 'linen', x: 10, y: 1 }, { key: 'barrel', x: 1, y: 1, solid: true }, { key: 'plant', x: 14, y: 8 }, { key: 'poster', x: 3, y: 1 }, { key: 'record', x: 13, y: 1 }],
  },
];

/** A traffic lane: cars run along `fixed` (a tile row for 'h' lanes, a column for 'v') in direction `dir`. */
/** A lane of traffic; `fixed` is its centre line in tiles (x for a 'v' lane, y for an 'h' lane). */
export interface Lane { axis: 'h' | 'v'; fixed: number; dir: 1 | -1 }
export interface ParkedCar { x: number; y: number; vertical: boolean }
/** A building's footprint in tiles; `style` picks its roof and front. */
export interface Building { x: number; y: number; w: number; h: number; style: number; door: number; kind: number }

export interface CityMap {
  map: string[];
  lanes: Lane[];
  parked: ParkedCar[];
  /** Sidewalk tiles, for pedestrians. */
  sidewalks: [number, number][];
  buildings: Building[];
  rooms: Room[];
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
  const g: string[][] = Array.from({ length: MAP_ROWS }, () => Array<string>(MAP_COLS).fill('#'));
  const put = (x: number, y: number, c: string): void => { if (x >= 0 && y >= 0 && x < CITY_COLS && y < MAP_ROWS) g[y][x] = c; };

  // roads, then the sidewalk ring of every block
  for (let y = 0; y < ROAD_ROWS; y++) {
    for (let x = 0; x < CITY_COLS; x++) {
      const rx = x % BLOCK_W;
      const ry = y % BLOCK_H;
      if (rx < ROAD || ry < ROAD) g[y][x] = '=';
      else if (rx === ROAD || rx === BLOCK_W - 1 || ry === ROAD || ry === BLOCK_H - 1) g[y][x] = '.';
    }
  }

  const parked: ParkedCar[] = [];
  const buildings: Building[] = [];
  /** Split a run of building tiles into two or three buildings of their own. */
  const addRow = (x0: number, y0: number, w: number, h: number): void => {
    let x = x0;
    while (x < x0 + w) {
      const left = x0 + w - x;
      const bw = left <= 6 ? left : 3 + Math.floor(rand() * Math.min(5, left - 3));
      const style = Math.floor(rand() * 1000);
      buildings.push({ x, y: y0, w: bw, h, style, door: Math.floor(bw / 2), kind: style % BANK_KIND });
      x += bw;
    }
  };
  // block interiors
  for (let by = 0; by < BY; by++) {
    for (let bx = 0; bx < BX; bx++) {
      const x0 = bx * BLOCK_W + ROAD + 1;
      const y0 = by * BLOCK_H + ROAD + 1;
      const w = BLOCK_W - ROAD - 2;
      const h = BLOCK_H - ROAD - 2;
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
        addRow(x0, y0, ax - x0, h);
        addRow(ax + 1, y0, x0 + w - ax - 1, h);
      } else {
        // the whole block is buildings, shoulder to shoulder
        addRow(x0, y0, w, h);
      }
    }
  }

  // street lamps along the sidewalks
  for (let y = 0; y < ROAD_ROWS; y++) {
    for (let x = 0; x < CITY_COLS; x++) {
      if (g[y][x] !== '.') continue;
      const rx = x % BLOCK_W;
      const ry = y % BLOCK_H;
      if ((ry === ROAD || ry === BLOCK_H - 1) && rx === 10) put(x, y, 'L');
      if ((rx === ROAD || rx === BLOCK_W - 1) && ry === 9) put(x, y, 'L');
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
    lanes.push({ axis: 'h', fixed: by * BLOCK_H + 0.5, dir: -1 }, { axis: 'h', fixed: by * BLOCK_H + 2.5, dir: 1 });
  }
  for (let bx = 0; bx <= BX; bx++) {
    lanes.push({ axis: 'v', fixed: bx * BLOCK_W + 0.5, dir: -1 }, { axis: 'v', fixed: bx * BLOCK_W + 2.5, dir: 1 });
  }

  // the interiors, side by side on their own strip
  const rooms: Room[] = ROOM_KINDS.map((k, kind) => {
    const x0 = 1 + (kind % BANK_KIND) * ROOM_W;
    const y0 = CITY_ROWS + 1 + (kind >= BANK_KIND ? ROOM_H + 1 : 0);
    for (let y = y0 + 1; y < y0 + ROOM_H - 1; y++) for (let x = x0 + 1; x < x0 + ROOM_W - 1; x++) put(x, y, k.floor);
    put(x0 + 3, y0 + 5, 'L');
    put(x0 + ROOM_W - 4, y0 + 5, 'L');
    for (const [cx, cy] of k.crates ?? []) put(x0 + cx, y0 + cy, 'c');
    // the cells: walled in all round (the bars are drawn over the front wall)
    if (kind === POLICE_KIND) {
      for (let y = CELL.y; y < CELL.y + CELL.h; y++) {
        for (let x = CELL.x; x < CELL.x + CELL.w; x++) {
          const edge = x === CELL.x || x === CELL.x + CELL.w - 1 || y === CELL.y + CELL.h - 1;
          put(x0 + x, y0 + y, edge ? '#' : ':');
        }
      }
    }
    const ex = x0 + Math.floor(ROOM_W / 2);
    return {
      ...k, kind, x: x0, y: y0, w: ROOM_W, h: ROOM_H,
      spawn: [ex, y0 + ROOM_H - 2], exit: [ex, y0 + ROOM_H - 1],
      keeper: { ...k.keeper, x: x0 + k.keeper.x, y: y0 + k.keeper.y },
      props: k.props.map((p) => ({ ...p, x: x0 + p.x, y: y0 + p.y })),
    };
  });

  // the bank: a wide front a couple of blocks from where you start
  {
    const sp: [number, number] = [BLOCK_W * 2 + 6, BLOCK_H * 2 + ROAD];
    const cands = buildings.filter((b) => b.w >= 4 && Math.hypot(b.x + b.door - sp[0], b.y + b.h - sp[1]) > 10)
      .sort((p, q) => Math.hypot(p.x + p.door - sp[0], p.y + p.h - sp[1]) - Math.hypot(q.x + q.door - sp[0], q.y + q.h - sp[1]));
    if (cands[0]) cands[0].kind = BANK_KIND;
    // the precinct house: another wide front, a few blocks the other way
    const pol = buildings.filter((b) => b.kind !== BANK_KIND && b.w >= 4 && Math.hypot(b.x + b.door - sp[0], b.y + b.h - sp[1]) > 24)
      .sort((p, q) => Math.hypot(p.x + p.door - sp[0], p.y + p.h - sp[1]) - Math.hypot(q.x + q.door - sp[0], q.y + q.h - sp[1]));
    if (pol[0]) pol[0].kind = POLICE_KIND;
  }
  // out of town: fields, the shore carried on east, the highway, and the prison
  for (let y = 0; y < CITY_ROWS; y++) for (let x = CITY_COLS; x < MAP_COLS; x++) g[y][x] = y < STREET_ROWS ? 'g' : g[y][CITY_COLS - 1] === '~' ? '~' : 'g';
  for (let x = CITY_COLS; x < PRISON.x + 6; x++) {
    for (let y = HWY_Y; y < HWY_Y + ROAD; y++) g[y][x] = '=';
    if ((x - CITY_COLS) % 9 === 4) { g[HWY_Y - 1][x] = 'L'; g[HWY_Y + ROAD][x + 4 < MAP_COLS ? x + 4 : x] = 'L'; }
  }
  {
    const P = PRISON;
    for (let y = P.y; y < P.y + P.h; y++) {
      for (let x = P.x; x < P.x + P.w; x++) {
        const edge = x === P.x || y === P.y || x === P.x + P.w - 1 || y === P.y + P.h - 1;
        g[y][x] = edge ? '#' : '_';
      }
    }
    // the gate, the drive up to the cell house, the cell house itself, towers at the corners
    for (let y = HWY_Y; y < HWY_Y + ROAD; y++) for (let x = P.x; x < P.x + 6; x++) g[y][x] = '=';
    // the gateway is wider than the road, so a car clears the gateposts
    for (const y of [HWY_Y - 1, HWY_Y + ROAD]) for (let x = P.x; x < P.x + 6; x++) g[y][x] = '_';
    for (let y = P.y + 3; y < P.y + P.h - 3; y++) for (let x = P.x + 10; x < P.x + P.w - 3; x++) g[y][x] = '#';
    for (const [tx, ty] of [[P.x, P.y], [P.x + P.w - 2, P.y], [P.x, P.y + P.h - 2], [P.x + P.w - 2, P.y + P.h - 2]]) {
      for (let y = ty; y < ty + 2; y++) for (let x = tx; x < tx + 2; x++) g[y][x] = '#';
    }
    for (const [lx, ly] of [[P.x + 3, P.y + 3], [P.x + 3, P.y + P.h - 4], [P.x + 7, HWY_Y - 2], [P.x + 7, HWY_Y + ROAD + 1]]) g[ly][lx] = 'L';
  }
  const sidewalks: [number, number][] = [];
  for (let y = 0; y < CITY_ROWS; y++) for (let x = 0; x < CITY_COLS; x++) if (g[y][x] === '.') sidewalks.push([x, y]);

  const spawn: [number, number] = [BLOCK_W * 2 + 6, BLOCK_H * 2 + ROAD];
  cached = { map: g.map((r) => r.join('')), lanes, parked, sidewalks, spawn, buildings, rooms };
  return cached;
}

/**
 * Where a job is in the city, and how you arrive: out on a pier, at a building's front door, or on a
 * street corner. `at` is the marker tile; `to` is the tile you walk to in the arrival scene.
 */
export interface Destination { kind: 'pier' | 'door' | 'street'; at: [number, number]; to: [number, number] }

export function markerFor(id: string, title: string, minDist = 12, maxDist = 40): Destination {
  const { buildings, spawn } = cityMap();
  let h = 2166136261;
  for (const ch of id) h = Math.imul(h ^ ch.charCodeAt(0), 16777619) >>> 0;
  if (/pier|boardwalk|harbor|waterfront/i.test(title)) {
    // a pier: walk out to the end of it
    const piers: number[] = [];
    for (let x = 0; x < CITY_COLS; x += 12) piers.push(x);
    const px = piers.sort((a, b) => Math.abs(a - spawn[0]) - Math.abs(b - spawn[0]))[h % Math.min(3, piers.length)];
    return { kind: 'pier', at: [px, ROAD_ROWS + 1], to: [px, ROAD_ROWS + 5] };
  }
  if (/alley|park|yard|dragnet|goodbyes|evening|street/i.test(title)) {
    const [x, y] = markerTile(id);
    return { kind: 'street', at: [x, y], to: [x, y] };
  }
  // a place the story keeps coming back to is always the same building
  const known = landmarks().get(placeOf(title));
  if (known) return { kind: 'door', at: [known.x + known.door, known.y + known.h], to: [known.x + known.door, known.y + known.h - 1] };
  // a building: its front door, a block or more away
  const fronts = buildings.filter((b) => {
    const d = Math.hypot(b.x + b.door - spawn[0], b.y + b.h - spawn[1]);
    return d > minDist && d < maxDist;
  });
  const b = (fronts.length ? fronts : buildings)[h % (fronts.length || buildings.length)];
  return { kind: 'door', at: [b.x + b.door, b.y + b.h], to: [b.x + b.door, b.y + b.h - 1] };
}

/** The place in a mission title: "Rossi Hand Laundry - the morning after" is the Rossi Hand Laundry. */
export function placeOf(title: string): string {
  return title.split(/,| - | – | — |: /)[0].trim();
}

const STREET_JOB = /pier|boardwalk|harbor|waterfront|alley|park|yard|dragnet|goodbyes|evening|street|\bday\b/i;
let placeMap: Map<string, Building> | null = null;
/**
 * Every named place in the story gets its own building, the same one every time you go there and in
 * every session: places are handed out in alphabetical order, each to the first free building its name
 * hashes to.
 */
export function landmarks(): Map<string, Building> {
  if (placeMap) return placeMap;
  const { buildings } = cityMap();
  const places = [...new Set(Object.values(MISSIONS as Record<string, { title?: string }>)
    .filter((m) => !(m as { flashback?: boolean }).flashback) // the past isn't on today's map
    .map((m) => m.title ?? '').filter((t) => t && !STREET_JOB.test(t)).map(placeOf))].sort();
  placeMap = new Map();
  const used = new Set<number>();
  for (const p of places) {
    let h = 2166136261;
    for (const ch of p) h = Math.imul(h ^ ch.charCodeAt(0), 16777619) >>> 0;
    let i = h % buildings.length;
    for (let n = 0; n < buildings.length && (used.has(i) || buildings[i].kind >= BANK_KIND); n++) i = (i + 1) % buildings.length;
    if (used.has(i)) break;
    used.add(i);
    placeMap.set(p, buildings[i]);
  }
  // the laundry opens onto Ma's laundry, not whatever shop that front happened to be
  const laundry = placeMap.get('Rossi Hand Laundry');
  if (laundry) laundry.kind = LAUNDRY_KIND;
  return placeMap;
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
