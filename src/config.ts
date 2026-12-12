export const WIDTH = 480;
export const HEIGHT = 270;
export const TILE = 32;

export const COLORS = {
  ink: 0x0b0a0c,
  paper: 0xe8dcc0,
  amber: 0xffb347,
  moon: 0x7f9cc9,
  blood: 0x9a1b1b,
  neon: 0xd8343a,
  ui: 0xe8dcc0,
  uiDim: 0x8a8070,
  panel: 0x15131a,
  good: 0x9fc27a,
  bad: 0xc8503a,
};

/** District wall / accent colors from the brief. */
export const DISTRICTS: Record<string, { wall: string; trim: string; accent: string }> = {
  'The Docks': { wall: '#5a7a9a', trim: '#2e4058', accent: '#9cc0e0' },
  'Little Calabria': { wall: '#b04a3a', trim: '#5a1e1a', accent: '#f0c040' },
  'Brick Row': { wall: '#a8603c', trim: '#4a2a1a', accent: '#d89a60' },
  Lakeshore: { wall: '#b8c098', trim: '#5a6a50', accent: '#f0ecc8' },
  'The Flats': { wall: '#c06c3a', trim: '#5a2e16', accent: '#f09a50' },
};

export const hex = (s: string): number => parseInt(s.replace('#', ''), 16);
