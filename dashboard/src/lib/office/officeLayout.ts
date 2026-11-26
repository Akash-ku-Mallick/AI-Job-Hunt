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
  // CV & Config Cabinet (Boot step)
  cv_cabinet:     { id: 'cv_cabinet',     col: 8,  row: 3,  facing: 'up' },

  // 5 Dedicated Source Booths (Left Room)
  desk_linkedin:  { id: 'desk_linkedin',  col: 4,  row: 4,  facing: 'down', deskPixel: { x: 3 * TILE_SIZE,  y: 5 * TILE_SIZE,  color: '#38bdf8' } },
  desk_indeed:    { id: 'desk_indeed',    col: 9,  row: 4,  facing: 'down', deskPixel: { x: 8 * TILE_SIZE,  y: 5 * TILE_SIZE,  color: '#60a5fa' } },
  desk_hirist:    { id: 'desk_hirist',    col: 14, row: 4,  facing: 'down', deskPixel: { x: 13 * TILE_SIZE, y: 5 * TILE_SIZE,  color: '#2dd4bf' } },
  desk_naukri:    { id: 'desk_naukri',    col: 4,  row: 11, facing: 'down', deskPixel: { x: 3 * TILE_SIZE,  y: 12 * TILE_SIZE, color: '#fbbf24' } },
  desk_wellfound: { id: 'desk_wellfound', col: 9,  row: 11, facing: 'down', deskPixel: { x: 8 * TILE_SIZE,  y: 12 * TILE_SIZE, color: '#fb7185' } },

  // Central Raw Inbox / Copier (Staging area after scraping)
  copier:         { id: 'copier',         col: 15, row: 8,  facing: 'right' },

  // Tier 1 Heuristic Filter System (Bottom Left)
  desk_tier1:     { id: 'desk_tier1',     col: 6,  row: 16, facing: 'down', deskPixel: { x: 5 * TILE_SIZE,  y: 17 * TILE_SIZE, color: '#22d3ee' } },

  // Tier 2 AI Screening Pods (LLM Evaluators 1..4)
  desk_llm_1:     { id: 'desk_llm_1',     col: 14, row: 11, facing: 'down', deskPixel: { x: 13 * TILE_SIZE, y: 12 * TILE_SIZE, color: '#a78bfa' } },
  desk_llm_2:     { id: 'desk_llm_2',     col: 13, row: 13, facing: 'up',   deskPixel: { x: 13 * TILE_SIZE, y: 12 * TILE_SIZE, color: '#34d399' } },
  desk_llm_3:     { id: 'desk_llm_3',     col: 15, row: 13, facing: 'up',   deskPixel: { x: 13 * TILE_SIZE, y: 12 * TILE_SIZE, color: '#22d3ee' } },
  desk_llm_4:     { id: 'desk_llm_4',     col: 12, row: 11, facing: 'down', deskPixel: { x: 13 * TILE_SIZE, y: 12 * TILE_SIZE, color: '#c084fc' } },

  // Middle Room: DB Sync Conference Table & Standby Lounge
  conf_north:     { id: 'conf_north',     col: 25, row: 5,  facing: 'down' },
  conf_south:     { id: 'conf_south',     col: 25, row: 9,  facing: 'up' },
  conf_west:      { id: 'conf_west',      col: 23, row: 7,  facing: 'right' },
  conf_east:      { id: 'conf_east',      col: 27, row: 7,  facing: 'left' },
  sofa_top_l:     { id: 'sofa_top_l',     col: 24, row: 15, facing: 'down' },
  sofa_top_r:     { id: 'sofa_top_r',     col: 26, row: 15, facing: 'down' },
  sofa_bot_l:     { id: 'sofa_bot_l',     col: 24, row: 17, facing: 'up' },
  sofa_bot_r:     { id: 'sofa_bot_r',     col: 26, row: 17, facing: 'up' },

  // Right Room: Rate-Limit Breakroom & Auto-Apply Outreach Dispatch
  vending:        { id: 'vending',        col: 33, row: 3,  facing: 'up' },
  water_cooler:   { id: 'water_cooler',   col: 36, row: 3,  facing: 'up' },
  break_1:        { id: 'break_1',        col: 32, row: 8,  facing: 'up' },
  break_2:        { id: 'break_2',        col: 34, row: 8,  facing: 'up' },
  dispatch_desk:  { id: 'dispatch_desk',  col: 36, row: 14, facing: 'up' },
  armchair:       { id: 'armchair',       col: 33, row: 14, facing: 'down' },
};

const BLOCKED: boolean[][] = Array.from({ length: GRID_ROWS }, (_, r) =>
  Array.from({ length: GRID_COLS }, (_, c) => {
    if (r < 3 || r >= GRID_ROWS - 1 || c === 0 || c >= GRID_COLS - 1) return true;
    if ((c === 21 || c === 30) && !(r >= 8 && r <= 10)) return true;
    if (c === 20 && (r === 4 || r === 5 || r === 12 || r === 13 || r === 16 || r === 17)) return true;
    if ((r === 5 || r === 12) && ((c >= 3 && c <= 5) || (c >= 8 && c <= 10) || (c >= 13 && c <= 15))) return true;
    if (r === 17 && c >= 5 && c <= 7) return true;
    if ((r === 7 || r === 8) && (c === 16 || c === 17)) return true;
    if ((r === 6 || r === 7) && c >= 24 && c <= 26) return true;
    if ((r === 14 || r === 18) && c >= 24 && c <= 26) return true;
    if (r === 12 && c >= 35 && c <= 37) return true;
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
  return { col: 25, row: 8 };
}

export function tileToPixel(col: number, row: number): { x: number; y: number } {
  return {
    x: col * TILE_SIZE + TILE_SIZE / 2,
    y: row * TILE_SIZE + TILE_SIZE / 2 + 4,
  };
}
