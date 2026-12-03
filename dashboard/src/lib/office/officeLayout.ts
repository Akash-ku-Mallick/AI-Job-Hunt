import { GRID_COLS, GRID_ROWS, TILE_SIZE, type Facing } from './pixelSprites';

export interface TileCoord {
  col: number;
  row: number;
}

export interface StationDef {
  id: string;
  col: number;
  row: number;
  facing: Facing;
  deskPixel?: { x: number; y: number; color: string };
}

export const STATIONS: Record<string, StationDef> = {
  // Portals Plaza (Building 1, cols 1..18, rows 1..9)
  cv_cabinet:     { id: 'cv_cabinet',     col: 3,  row: 4,  facing: 'up' },
  desk_linkedin:  { id: 'desk_linkedin',  col: 6,  row: 2,  facing: 'down', deskPixel: { x: 5 * TILE_SIZE,  y: 3 * TILE_SIZE, color: '#38bdf8' } },
  desk_indeed:    { id: 'desk_indeed',    col: 11, row: 2,  facing: 'down', deskPixel: { x: 10 * TILE_SIZE, y: 3 * TILE_SIZE, color: '#60a5fa' } },
  desk_hirist:    { id: 'desk_hirist',    col: 16, row: 2,  facing: 'down', deskPixel: { x: 15 * TILE_SIZE, y: 3 * TILE_SIZE, color: '#2dd4bf' } },
  desk_naukri:     { id: 'desk_naukri',     col: 4,  row: 6,  facing: 'down', deskPixel: { x: 3 * TILE_SIZE,  y: 7 * TILE_SIZE, color: '#fbbf24' } },
  desk_wellfound:  { id: 'desk_wellfound',  col: 8,  row: 6,  facing: 'down', deskPixel: { x: 7 * TILE_SIZE,  y: 7 * TILE_SIZE, color: '#fb7185' } },
  desk_greenhouse: { id: 'desk_greenhouse', col: 12, row: 6,  facing: 'down', deskPixel: { x: 11 * TILE_SIZE, y: 7 * TILE_SIZE, color: '#34d399' } },
  copier:         { id: 'copier',         col: 14, row: 7,  facing: 'right' },

  // 429 Cafe & Break Park (Building 2, cols 20..30, rows 1..9)
  vending:        { id: 'vending',        col: 21, row: 4,  facing: 'up' },
  water_cooler:   { id: 'water_cooler',   col: 24, row: 4,  facing: 'up' },
  cafe_1:         { id: 'cafe_1',         col: 21, row: 6,  facing: 'right' },
  cafe_2:         { id: 'cafe_2',         col: 23, row: 6,  facing: 'left' },
  cafe_3:         { id: 'cafe_3',         col: 26, row: 6,  facing: 'right' },
  cafe_4:         { id: 'cafe_4',         col: 28, row: 6,  facing: 'left' },

  // Park Garden Benches (Bottom-Left outdoor park)
  park_bench_1:   { id: 'park_bench_1',   col: 7,  row: 16, facing: 'up' },
  park_bench_2:   { id: 'park_bench_2',   col: 7,  row: 20, facing: 'up' },
  park_pond:      { id: 'park_pond',      col: 5,  row: 17, facing: 'left' },

  // Filter & AI Lab (Building 3, cols 13..30, rows 13..22)
  desk_tier1:     { id: 'desk_tier1',     col: 16, row: 16, facing: 'down', deskPixel: { x: 15 * TILE_SIZE, y: 17 * TILE_SIZE, color: '#22d3ee' } },
  desk_llm_1:     { id: 'desk_llm_1',     col: 21, row: 15, facing: 'down', deskPixel: { x: 20 * TILE_SIZE, y: 16 * TILE_SIZE, color: '#a78bfa' } },
  desk_llm_2:     { id: 'desk_llm_2',     col: 26, row: 15, facing: 'down', deskPixel: { x: 25 * TILE_SIZE, y: 16 * TILE_SIZE, color: '#34d399' } },
  desk_llm_3:     { id: 'desk_llm_3',     col: 24, row: 19, facing: 'down', deskPixel: { x: 23 * TILE_SIZE, y: 20 * TILE_SIZE, color: '#22d3ee' } },
  desk_llm_4:     { id: 'desk_llm_4',     col: 20, row: 19, facing: 'up',   deskPixel: { x: 20 * TILE_SIZE, y: 16 * TILE_SIZE, color: '#c084fc' } },

  // MongoDB Sync Vault (Building 4A, cols 32..42, rows 1..10)
  conf_west:      { id: 'conf_west',      col: 35, row: 6,  facing: 'right' },
  conf_north:     { id: 'conf_north',     col: 37, row: 4,  facing: 'down' },
  conf_south:     { id: 'conf_south',     col: 37, row: 7,  facing: 'up' },
  conf_east:      { id: 'conf_east',      col: 39, row: 6,  facing: 'left' },

  // Outbox Post (Building 4B, cols 32..42, rows 12..22)
  dispatch_desk:  { id: 'dispatch_desk',  col: 38, row: 14, facing: 'down' },
  armchair:       { id: 'armchair',       col: 34, row: 18, facing: 'down' },
  outbox_door:    { id: 'outbox_door',    col: 33, row: 17, facing: 'left' },
};

const BLOCKED: boolean[][] = Array.from({ length: GRID_ROWS }, (_, r) =>
  Array.from({ length: GRID_COLS }, (_, c) => {
    // Outer campus border trees
    if (r === 0 || r >= GRID_ROWS - 1 || c === 0 || c >= GRID_COLS - 1) return true;

    // Building 1: Portals Plaza (cols 1..18, rows 1..9), door at row 9 cols 9..10
    if ((c === 1 || c === 18) && r >= 1 && r <= 9) return true;
    if (r === 1 && c >= 1 && c <= 18) return true;
    if (r === 9 && c >= 1 && c <= 18 && !(c === 9 || c === 10)) return true;
    // Portals Plaza furniture
    if ((r === 2 || r === 3) && c >= 2 && c <= 3) return true; // CV cabinet
    if (r === 3 && ((c >= 5 && c <= 7) || (c >= 10 && c <= 12) || (c >= 15 && c <= 17))) return true;
    if (r === 7 && ((c >= 3 && c <= 5) || (c >= 7 && c <= 9) || (c >= 11 && c <= 13))) return true;
    if ((r === 6 || r === 7) && (c === 15 || c === 16)) return true; // Raw tray copier

    // Building 2: 429 Cafe (cols 20..30, rows 1..9), door at row 9 cols 24..25
    if ((c === 20 || c === 30) && r >= 1 && r <= 9) return true;
    if (r === 1 && c >= 20 && c <= 30) return true;
    if (r === 9 && c >= 20 && c <= 30 && !(c === 24 || c === 25)) return true;
    // Cafe furniture
    if ((r === 2 || r === 3) && (c === 21 || c === 23 || c === 24 || (c >= 26 && c <= 29))) return true;
    if (r === 6 && (c === 22 || c === 27)) return true;

    // Building 3: Filter & AI Lab (cols 13..30, rows 13..22), doors at top cols 20..21 & left row 14
    if (c === 13 && r >= 13 && r <= 22 && r !== 14) return true;
    if (c === 30 && r >= 13 && r <= 22) return true;
    if (r === 22 && c >= 13 && c <= 30) return true;
    if (r === 13 && c >= 13 && c <= 30 && !(c === 20 || c === 21)) return true;
    // AI Lab desks
    if (r === 17 && c >= 15 && c <= 17) return true;
    if (r === 16 && ((c >= 20 && c <= 22) || (c >= 25 && c <= 27))) return true;
    if (r === 20 && c >= 23 && c <= 25) return true;

    // Building 4A: DB Vault (cols 32..42, rows 1..10), door at col 32 row 6
    if (c === 32 && r >= 1 && r <= 10 && r !== 6) return true;
    if (c === 42 && r >= 1 && r <= 10) return true;
    if ((r === 1 || r === 10) && c >= 32 && c <= 42) return true;
    if ((r === 5 || r === 6) && (c === 36 || c === 37 || c === 38)) return true; // Conference table
    if ((r >= 3 && r <= 7) && c >= 40 && c <= 41) return true; // Server racks

    // Building 4B: Outbox Post (cols 32..42, rows 12..22), door at col 32 row 17
    if (c === 32 && r >= 12 && r <= 22 && r !== 17) return true;
    if (c === 42 && r >= 12 && r <= 22) return true;
    if ((r === 12 || r === 22) && c >= 32 && c <= 42) return true;
    if (r === 15 && c >= 37 && c <= 39) return true; // Dispatch desk
    if ((r === 19 || r === 20) && c >= 40 && c <= 41) return true; // Bookshelf
    if (r === 19 && c === 34) return true; // Armchair

    // Park Pond & Fences
    if (r >= 16 && r <= 18 && c >= 2 && c <= 4) return true; // Pond
    if (r === 13 && ((c >= 2 && c <= 5) || (c >= 8 && c <= 10))) return true; // Top fence

    return false;
  })
);

export function isWalkable(col: number, row: number): boolean {
  if (col < 0 || col >= GRID_COLS || row < 0 || row >= GRID_ROWS) return false;
  return !BLOCKED[row][col];
}

export function findPath(start: TileCoord, goal: TileCoord): TileCoord[] {
  if (start.col === goal.col && start.row === goal.row) return [];

  const target: TileCoord = isWalkable(goal.col, goal.row) ? goal : findNearestWalkable(goal);
  const key = (c: number, r: number) => `${c},${r}`;
  const queue: TileCoord[] = [start];
  const cameFrom = new Map<string, TileCoord | null>();
  cameFrom.set(key(start.col, start.row), null);

  const dirs: [number, number][] = [
    [1, 0], [-1, 0], [0, 1], [0, -1],
  ];

  while (queue.length > 0) {
    const curr = queue.shift()!;
    if (curr.col === target.col && curr.row === target.row) {
      const path: TileCoord[] = [];
      let step: TileCoord | null = curr;
      while (step && !(step.col === start.col && step.row === start.row)) {
        path.unshift(step);
        step = cameFrom.get(key(step.col, step.row)) || null;
      }
      return path;
    }

    for (const [dc, dr] of dirs) {
      const nc = curr.col + dc;
      const nr = curr.row + dr;
      if (nc < 0 || nc >= GRID_COLS || nr < 0 || nr >= GRID_ROWS) continue;
      if (!isWalkable(nc, nr) && !(nc === target.col && nr === target.row)) continue;
      const k = key(nc, nr);
      if (!cameFrom.has(k)) {
        cameFrom.set(k, curr);
        queue.push({ col: nc, row: nr });
      }
    }
  }

  return [target];
}

function findNearestWalkable(coord: TileCoord): TileCoord {
  for (let radius = 1; radius <= 4; radius++) {
    for (let dr = -radius; dr <= radius; dr++) {
      for (let dc = -radius; dc <= radius; dc++) {
        const nc = coord.col + dc;
        const nr = coord.row + dr;
        if (isWalkable(nc, nr)) return { col: nc, row: nr };
      }
    }
  }
  return { col: 15, row: 10 };
}

export function tileToPixel(col: number, row: number): { x: number; y: number } {
  return {
    x: col * TILE_SIZE + TILE_SIZE / 2,
    y: row * TILE_SIZE + TILE_SIZE / 2 + 4,
  };
}
