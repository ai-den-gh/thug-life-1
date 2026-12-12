import type { PixelSprite } from './spriteData';

/**
 * Hand-cleaned pixel sprites of the three brothers, traced from characters.png
 * (left to right: Dez, Mo, Julian). One letter per pixel; '.' is transparent.
 * Drawn at 2x into 40x48 frames, feet on the frame's bottom edge.
 */
const PALETTE: Record<string, string> = {
  k: '#100d13', K: '#1f1a26',
  b: '#804d2e', B: '#64381f',
  g: '#8a8890', G: '#5e5e64', d: '#403f45',
  w: '#ede9db', r: '#c8161c', m: '#8a1440',
  s: '#dea874', S: '#bd8a59',
  h: '#7f5124', H: '#5a3b19',
  p: '#f3ceb1', P: '#dab091',
  n: '#323563', N: '#21274c', q: '#404157',
  y: '#e8c20a', c: '#f0d8a0', o: '#ff4010',
};

const HEROES: Record<string, string[]> = {
  dez: [
    '....kkkkkkkkkk....',
    '...kGGGGGGGGGGk...',
    '..kGGGGGGGGGGGGk..',
    '.kddddddddddddddk.',
    '.kbbbbbbbbbbbbbbk.',
    '.kbbbbbbbbbbbbbbk.',
    '.kbbbbbbbbbbbbbbk.',
    '.kbbbbkbbbbkbbbbk.',
    '.kbbbbkbbbbkbbbbk.',
    '.kbbbbbbbbbbbbbbk.',
    '.kBbbbbbbbbbbbbBk.',
    '..kBBBBBBBBBBBBk..',
    '.kgggggwrrwgggggk.',
    'kgggggggrrgggggggk',
    'kgGgggggrrgggggGgk',
    'kbgggggggggggggGbk',
    '.kkgggggggggggkkk.',
    '...kggggggggggk...',
    '...kGGGGGGGGGGk...',
    '...kGGGGkkGGGGk...',
    '...kGGGk..kGGGk...',
    '..kkkkkk..kkkkkk..',
  ],
  mo: [
    '...kkkkkkkkkk...',
    '..khhhhhhhhhhk..',
    '.khhhhhhhhhhhhk.',
    '.khhhhhhhhhhhHk.',
    'kHHHHHHHHHHHHHHk',
    '.kssssssssssssk.',
    '.kssssssssssssk.',
    '.kssskssssksssk.',
    '.kssskssssksssk.',
    '.kssssssssssssk.',
    '.kSsssssssccccco',
    '..kSSSSSSSSSSk..',
    '..kwrwwwwwwrwk..',
    '.kswrwwwwwwrwsk.',
    '.kswrwwwwwwrwsk.',
    '.kskrwwwwwwrksk.',
    '..kkqqqqqqqqkk..',
    '...kqqqqqqqqk...',
    '...kqqqkkqqqk...',
    '...kqqk..kqqk...',
    '..kkkkk..kkkkk..',
  ],
  julian: [
    '....kkkkkkkk....',
    '..kkKKKKKKKKkk..',
    '.kKKKKKKKKKKKKk.',
    '.kKKKKKKKKKKKKk.',
    '.kKKpppppppppKk.',
    '.kKpppppppppppk.',
    '.kppppppppppppk.',
    '.kpppkppppkpppk.',
    '.kpppkppppkpppk.',
    '.kppppppppppppk.',
    '.kPppppppppppPk.',
    '..kPPPPPPPPPPk..',
    '..kNNNwmmwNNNk..',
    '.kNNnnnmmnnnNNk.',
    '.kNNnnnmmnnnNNk.',
    '.kpNnyyyyyynNpk.',
    '.kkNnnnnnnnnNkk.',
    '...kNNNNNNNNk...',
    '...kNNNkkNNNk...',
    '...kNNk..kNNk...',
    '..kkkkk..kkkkk..',
  ],
};

const CH = 'abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789!#$%&*+-/:;<=>?@^_~';

/** The hero grid converted to the shared sprite format. */
export function heroSprite(name: string): PixelSprite | null {
  const grid = HEROES[name];
  if (!grid) return null;
  const letters = Object.keys(PALETTE);
  return {
    pal: letters.map((l) => PALETTE[l]),
    rows: grid.map((r) => r.split('').map((ch) => (ch === '.' ? '.' : CH[letters.indexOf(ch)])).join('')),
  };
}
