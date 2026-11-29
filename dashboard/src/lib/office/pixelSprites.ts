export const TILE_SIZE = 16;
export const GRID_COLS = 44;
export const GRID_ROWS = 24;
export const CANVAS_WIDTH = GRID_COLS * TILE_SIZE;  // 704 logical px
export const CANVAS_HEIGHT = GRID_ROWS * TILE_SIZE; // 384 logical px
export const RENDER_SCALE = 2;
export const BACKING_WIDTH = CANVAS_WIDTH * RENDER_SCALE;   // 1408 crisp backing px
export const BACKING_HEIGHT = CANVAS_HEIGHT * RENDER_SCALE; // 768 crisp backing px

export type Facing = 'down' | 'up' | 'left' | 'right';
export type WorkerPose = 'idle' | 'walk1' | 'walk2' | 'sit' | 'coffee' | 'alert';

export interface WorkerPalette {
  hair: string;
  skin: string;
  shirt: string;
  pants: string;
  accent: string;
}

export const WORKER_PALETTES: Record<string, WorkerPalette> = {
  'collector-bot': { hair: '#1e293b', skin: '#f6d0a7', shirt: '#0284c7', pants: '#1e293b', accent: '#38bdf8' },
  'tier1-clerk':   { hair: '#27272a', skin: '#ffdbac', shirt: '#475569', pants: '#0f172a', accent: '#22d3ee' },
  'llm-1':         { hair: '#5c3317', skin: '#f6d0a7', shirt: '#7c3aed', pants: '#1e293b', accent: '#a78bfa' },
  'llm-2':         { hair: '#1c1917', skin: '#c68642', shirt: '#059669', pants: '#1e293b', accent: '#34d399' },
  'llm-3':         { hair: '#b45309', skin: '#ffdbac', shirt: '#0891b2', pants: '#1e293b', accent: '#22d3ee' },
  'llm-4':         { hair: '#312e81', skin: '#e0ac69', shirt: '#9333ea', pants: '#1e293b', accent: '#c084fc' },
  'sync-coord':    { hair: '#3f2e21', skin: '#f6d0a7', shirt: '#4f46e5', pants: '#1e293b', accent: '#818cf8' },
  'auto-apply':    { hair: '#111827', skin: '#ffdbac', shirt: '#f8fafc', pants: '#1e293b', accent: '#f59e0b' },
};

function px(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, color: string) {
  ctx.fillStyle = color;
  ctx.fillRect(x, y, w, h);
}

function drawBuildingSign(
  ctx: CanvasRenderingContext2D,
  cx: number,
  y: number,
  text: string,
  accent: string
) {
  const sx = cx * RENDER_SCALE;
  const sy = y * RENDER_SCALE;
  ctx.font = 'bold 14px ui-sans-serif, system-ui, -apple-system, sans-serif';
  const w = Math.round(ctx.measureText(text).width + 20);
  const h = 22;
  const x = Math.round(sx - w / 2);
  px(ctx, x, sy, w, h, 'rgba(15, 23, 42, 0.94)');
  ctx.strokeStyle = accent;
  ctx.lineWidth = 2;
  ctx.strokeRect(x + 1, sy + 1, w - 2, h - 2);
  ctx.fillStyle = '#f8fafc';
  ctx.textAlign = 'center';
  ctx.fillText(text, sx, sy + 16);
}

function drawZonePlate(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  label: string,
  accent: string
) {
  const sx = x * RENDER_SCALE;
  const sy = y * RENDER_SCALE;
  ctx.font = 'bold 12px ui-monospace, SFMono-Regular, Menlo, monospace';
  const w = Math.max(36, Math.round(ctx.measureText(label).width + 14));
  const h = 17;
  px(ctx, sx, sy, w, h, 'rgba(15, 23, 42, 0.92)');
  px(ctx, sx, sy, 4, h, accent);
  ctx.fillStyle = '#f8fafc';
  ctx.textAlign = 'left';
  ctx.fillText(label, sx + 7, sy + 12.5);
}

/**
 * Draws all campus building signs and station plates at native 2x backing resolution (1408x768)
 * so text is razor-sharp while pixel art stays crisp.
 */
export function drawCampusLabels(ctx: CanvasRenderingContext2D) {
  drawBuildingSign(ctx, 10 * TILE_SIZE, 6, 'PORTALS PLAZA', '#38bdf8');
  drawBuildingSign(ctx, 25 * TILE_SIZE + 8, 6, '429 CAFE', '#f59e0b');
  drawBuildingSign(ctx, 22 * TILE_SIZE, 13 * TILE_SIZE - 4, 'FILTER & AI LAB', '#a78bfa');
  drawBuildingSign(ctx, 37 * TILE_SIZE + 8, 6, 'DB VAULT', '#818cf8');
  drawBuildingSign(ctx, 37 * TILE_SIZE + 8, 12 * TILE_SIZE - 4, 'OUTBOX POST', '#fbbf24');

  drawZonePlate(ctx, 2 * TILE_SIZE, 4 * TILE_SIZE - 3, 'CV', '#94a3b8');
  drawZonePlate(ctx, 15 * TILE_SIZE, 8 * TILE_SIZE + 2, 'RAW TRAY', '#38bdf8');

  const sourceDesks: { col: number; row: number; label: string; color: string }[] = [
    { col: 5,  row: 3, label: 'LINKEDIN',   color: '#38bdf8' },
    { col: 10, row: 3, label: 'INDEED',     color: '#60a5fa' },
    { col: 15, row: 3, label: 'HIRIST',     color: '#2dd4bf' },
    { col: 3,  row: 7, label: 'NAUKRI',     color: '#fbbf24' },
    { col: 7,  row: 7, label: 'WELLFOUND',  color: '#fb7185' },
    { col: 11, row: 7, label: 'GREENHOUSE', color: '#34d399' },
  ];
  for (const d of sourceDesks) {
    drawZonePlate(ctx, d.col * TILE_SIZE, (d.row + 1) * TILE_SIZE + 1, d.label, d.color);
  }

  drawZonePlate(ctx, 15 * TILE_SIZE, 18 * TILE_SIZE + 1, 'T1 FILTER', '#22d3ee');
  drawZonePlate(ctx, 20 * TILE_SIZE, 17 * TILE_SIZE + 1, 'AI-1', '#a78bfa');
  drawZonePlate(ctx, 25 * TILE_SIZE, 17 * TILE_SIZE + 1, 'AI-2', '#34d399');
  drawZonePlate(ctx, 23 * TILE_SIZE, 21 * TILE_SIZE + 1, 'AI-3', '#22d3ee');

  drawZonePlate(ctx, 36 * TILE_SIZE + 4, 7 * TILE_SIZE - 3, 'DB SYNC', '#818cf8');
  drawZonePlate(ctx, 37 * TILE_SIZE, 16 * TILE_SIZE + 6, 'OUTBOX', '#fbbf24');
}

/**
 * Draws a vibrant Smallville-style pixel campus environment (44x24 tiles = 704x384):
 * - Lush grass, perimeter trees, park with pond & benches, sandy roads connecting 4 open-interior buildings:
 *   1. Portals Plaza (cols 1..18, rows 1..9): 5 job source desks + CV cabinet + Raw Tray
 *   2. 429 Cafe & Break Park (cols 20..30, rows 1..9): Cafe counter, coffee tables, water cooler
 *   3. Filter & AI Lab (cols 13..30, rows 13..22): Tier 1 Filter + 3 AI Screening Pods
 *   4. DB Vault & Outbox Post (cols 32..42, rows 1..22): MongoDB Sync Table + Outreach Dispatch
 */
export function buildOfficeBackgroundCanvas(): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = CANVAS_WIDTH;
  canvas.height = CANVAS_HEIGHT;
  const ctx = canvas.getContext('2d')!;
  ctx.imageSmoothingEnabled = false;

  // 1. Lush Green Grass Base
  for (let r = 0; r < GRID_ROWS; r++) {
    for (let c = 0; c < GRID_COLS; c++) {
      const x = c * TILE_SIZE;
      const y = r * TILE_SIZE;
      const tone = (c + r) % 2 === 0 ? '#79c84c' : '#71c044';
      px(ctx, x, y, TILE_SIZE, TILE_SIZE, tone);
      // Subtle grass blades & occasional clover/flowers
      if ((c * 7 + r * 13) % 11 === 0) {
        px(ctx, x + 4, y + 5, 2, 1, '#5ca834');
        px(ctx, x + 7, y + 11, 2, 1, '#9be06c');
      }
      if ((c * 5 + r * 3) % 19 === 0) {
        px(ctx, x + 10, y + 4, 2, 2, '#fef08a');
      } else if ((c * 3 + r * 11) % 23 === 0) {
        px(ctx, x + 3, y + 10, 2, 2, '#f9a8d4');
      }
    }
  }

  // 2. Warm Sandy Campus Roads & Cobblestone Connectors
  const paintRoadTile = (c: number, r: number) => {
    const x = c * TILE_SIZE;
    const y = r * TILE_SIZE;
    px(ctx, x, y, TILE_SIZE, TILE_SIZE, ((c + r) % 2 === 0) ? '#ead798' : '#e4cf8d');
    px(ctx, x, y + 15, TILE_SIZE, 1, '#d2bb76');
    if ((c * 3 + r) % 5 === 0) px(ctx, x + 5, y + 6, 3, 2, '#d8c27e');
  };

  // Main horizontal avenue (rows 10..11, cols 2..31)
  for (let r = 10; r <= 11; r++) {
    for (let c = 2; c <= 31; c++) paintRoadTile(c, r);
  }
  // Vertical avenue between left/center buildings and DB/Outbox wing (col 31, rows 5..20)
  for (let r = 5; r <= 20; r++) {
    paintRoadTile(31, r);
  }
  // Left park path (cols 3..11, rows 12..19)
  for (let r = 12; r <= 14; r++) {
    for (let c = 5; c <= 12; c++) paintRoadTile(c, r);
  }
  // Stepping path down into Filter & AI Lab doorway (cols 20..22, row 12)
  paintRoadTile(20, 12);
  paintRoadTile(21, 12);
  // Stepping path from Cafe to Main Avenue (cols 24..25, row 9..10)
  paintRoadTile(24, 9);
  paintRoadTile(25, 9);
  // Stepping path from Portals Plaza door (cols 9..10, row 9..10)
  paintRoadTile(9, 9);
  paintRoadTile(10, 9);
  // Stepping paths into DB Vault (col 32, row 6) and Outbox Post (col 32, row 17)
  paintRoadTile(32, 6);
  paintRoadTile(32, 17);

  // 3. Park Garden & Shimmering Pond (Bottom-Left: cols 1..11, rows 13..22)
  drawFenceRow(ctx, 2, 13, 4);
  drawFenceRow(ctx, 8, 13, 3);
  drawFenceRow(ctx, 2, 22, 9);
  // Pond (cols 2..4, rows 16..18)
  px(ctx, 2 * TILE_SIZE, 16 * TILE_SIZE, 3 * TILE_SIZE, 3 * TILE_SIZE, '#3b82f6');
  px(ctx, 2 * TILE_SIZE + 2, 16 * TILE_SIZE + 2, 3 * TILE_SIZE - 4, 3 * TILE_SIZE - 4, '#60a5fa');
  px(ctx, 2 * TILE_SIZE, 16 * TILE_SIZE, 3 * TILE_SIZE, 2, '#926c44');
  // Park benches
  drawParkBench(ctx, 6 * TILE_SIZE + 4, 15 * TILE_SIZE + 4);
  drawParkBench(ctx, 6 * TILE_SIZE + 4, 19 * TILE_SIZE + 4);
  // Park trees
  drawTree(ctx, 2 * TILE_SIZE, 19 * TILE_SIZE + 4);
  drawTree(ctx, 10 * TILE_SIZE, 15 * TILE_SIZE);
  drawTree(ctx, 10 * TILE_SIZE, 20 * TILE_SIZE);

  // 4. Perimeter Framing Trees & Bushes (like Smallville border)
  for (let c = 0; c < GRID_COLS; c += 2) {
    if (c < 1 || c > 42) continue;
    if (c >= 1 && c <= 18) continue; // Portals roof
    if (c >= 20 && c <= 30) continue; // Cafe roof
    if (c >= 32 && c <= 42) continue; // DB roof
    drawBush(ctx, c * TILE_SIZE, 2);
  }
  for (let r = 1; r < GRID_ROWS - 1; r += 2) {
    drawTree(ctx, 2, r * TILE_SIZE);
    drawTree(ctx, (GRID_COLS - 1) * TILE_SIZE - 2, r * TILE_SIZE);
  }
  for (let c = 2; c < GRID_COLS - 2; c += 3) {
    if (c >= 13 && c <= 30) continue; // AI Lab
    if (c >= 32 && c <= 42) continue; // Outbox
    drawBush(ctx, c * TILE_SIZE, (GRID_ROWS - 1) * TILE_SIZE);
  }

  // 5. BUILDING 1: Portals Plaza (cols 1..18, rows 1..9; door at cols 9..10, row 9)
  drawBuildingShell(ctx, 1, 1, 18, 9, '#334155', '#c8a67c', '#b9966c', [
    { side: 'bottom', start: 9, end: 10 },
  ]);
  drawFilingCabinet(ctx, 2 * TILE_SIZE + 2, 2 * TILE_SIZE);
  drawCopier(ctx, 15 * TILE_SIZE, 6 * TILE_SIZE + 4);

  const sourceDesks: { col: number; row: number; color: string }[] = [
    { col: 5,  row: 3, color: '#38bdf8' },
    { col: 10, row: 3, color: '#60a5fa' },
    { col: 15, row: 3, color: '#2dd4bf' },
    { col: 3,  row: 7, color: '#fbbf24' },
    { col: 7,  row: 7, color: '#fb7185' },
    { col: 11, row: 7, color: '#34d399' },
  ];
  for (const d of sourceDesks) {
    drawWorkstationDesk(ctx, d.col * TILE_SIZE, d.row * TILE_SIZE, d.color, false);
  }

  // 6. BUILDING 2: 429 Cafe & Break Lounge (cols 20..30, rows 1..9; door at cols 24..25, row 9)
  drawBuildingShell(ctx, 20, 1, 11, 9, '#9a3412', '#d6b68c', '#c7a77d', [
    { side: 'bottom', start: 24, end: 25 },
  ]);
  drawVendingMachine(ctx, 21 * TILE_SIZE, 2 * TILE_SIZE);
  drawWaterCooler(ctx, 23 * TILE_SIZE + 6, 2 * TILE_SIZE);
  px(ctx, 26 * TILE_SIZE, 2 * TILE_SIZE + 4, 3 * TILE_SIZE, 14, '#78350f');
  px(ctx, 26 * TILE_SIZE + 2, 2 * TILE_SIZE + 6, 3 * TILE_SIZE - 4, 10, '#92400e');
  px(ctx, 27 * TILE_SIZE, 2 * TILE_SIZE + 7, 10, 6, '#e2e8f0');
  drawCafeTable(ctx, 22 * TILE_SIZE, 6 * TILE_SIZE);
  drawCafeTable(ctx, 27 * TILE_SIZE, 6 * TILE_SIZE);
  drawPottedPlant(ctx, 29 * TILE_SIZE, 2 * TILE_SIZE + 6);

  // 7. BUILDING 3: Filter & AI Lab (cols 13..30, rows 13..22; doors at top cols 20..21 & left row 14)
  drawBuildingShell(ctx, 13, 13, 18, 10, '#0f766e', '#b9b4a8', '#ada89c', [
    { side: 'top', start: 20, end: 21 },
    { side: 'left', start: 14, end: 14 },
  ]);
  drawWorkstationDesk(ctx, 15 * TILE_SIZE, 17 * TILE_SIZE, '#22d3ee', false);
  drawWastebasket(ctx, 18 * TILE_SIZE, 17 * TILE_SIZE + 2);
  drawWorkstationDesk(ctx, 20 * TILE_SIZE, 16 * TILE_SIZE, '#a78bfa', false);
  drawWorkstationDesk(ctx, 25 * TILE_SIZE, 16 * TILE_SIZE, '#34d399', false);
  drawWorkstationDesk(ctx, 23 * TILE_SIZE, 20 * TILE_SIZE, '#22d3ee', false);
  drawPottedPlant(ctx, 14 * TILE_SIZE, 20 * TILE_SIZE + 6);
  drawPottedPlant(ctx, 29 * TILE_SIZE, 20 * TILE_SIZE + 6);

  // 8. BUILDING 4A: MongoDB Sync Vault (cols 32..42, rows 1..10; door at left col 32, row 6)
  drawBuildingShell(ctx, 32, 1, 11, 10, '#3730a3', '#c4a882', '#b59973', [
    { side: 'left', start: 6, end: 6 },
  ]);
  drawConferenceSet(ctx, 36 * TILE_SIZE + 4, 5 * TILE_SIZE);
  drawSideCabinet(ctx, 40 * TILE_SIZE + 4, 3 * TILE_SIZE);
  drawSideCabinet(ctx, 40 * TILE_SIZE + 4, 6 * TILE_SIZE);

  // 9. BUILDING 4B: Outbox Post (cols 32..42, rows 12..22; door at left col 32, row 17)
  drawBuildingShell(ctx, 32, 12, 11, 11, '#b45309', '#cbb79c', '#bfb098', [
    { side: 'left', start: 17, end: 17 },
  ]);
  drawBlueArmchair(ctx, 34 * TILE_SIZE, 19 * TILE_SIZE);
  drawDispatchDesk(ctx, 37 * TILE_SIZE, 15 * TILE_SIZE);
  drawBookshelf(ctx, 40 * TILE_SIZE + 4, 19 * TILE_SIZE);
  drawPottedPlant(ctx, 34 * TILE_SIZE, 14 * TILE_SIZE);

  return canvas;
}

function drawBuildingShell(
  ctx: CanvasRenderingContext2D,
  col: number,
  row: number,
  wCols: number,
  hRows: number,
  roofColor: string,
  floorA: string,
  floorB: string,
  doors: Array<{ side: 'top' | 'bottom' | 'left'; start: number; end: number }>
) {
  const x = col * TILE_SIZE;
  const y = row * TILE_SIZE;
  const w = wCols * TILE_SIZE;
  const h = hRows * TILE_SIZE;

  // Interior floor planks/tiles
  for (let r = row + 1; r < row + hRows - 1; r++) {
    for (let c = col + 1; c < col + wCols - 1; c++) {
      px(ctx, c * TILE_SIZE, r * TILE_SIZE, TILE_SIZE, TILE_SIZE, ((c + r) % 2 === 0) ? floorA : floorB);
      px(ctx, c * TILE_SIZE, r * TILE_SIZE + 15, TILE_SIZE, 1, 'rgba(0,0,0,0.08)');
    }
  }

  // Roof / Top Wall Band
  px(ctx, x, y, w, TILE_SIZE + 6, roofColor);
  px(ctx, x, y, w, 3, 'rgba(255,255,255,0.2)');
  px(ctx, x, y + TILE_SIZE + 4, w, 3, '#334155');

  // Bottom, Left, Right cutaway walls
  px(ctx, x, y + h - 6, w, 6, '#475569');
  px(ctx, x, y + h - 8, w, 2, '#94a3b8');
  px(ctx, x, y, 5, h, '#475569');
  px(ctx, x + w - 5, y, 5, h, '#475569');

  // Carve doorways open onto pathways
  for (const d of doors) {
    if (d.side === 'bottom') {
      for (let dc = d.start; dc <= d.end; dc++) {
        px(ctx, dc * TILE_SIZE, (row + hRows - 1) * TILE_SIZE, TILE_SIZE, TILE_SIZE, floorA);
        px(ctx, dc * TILE_SIZE, (row + hRows) * TILE_SIZE - 4, TILE_SIZE, 4, '#b48a5a');
      }
    } else if (d.side === 'top') {
      for (let dc = d.start; dc <= d.end; dc++) {
        px(ctx, dc * TILE_SIZE, row * TILE_SIZE, TILE_SIZE, TILE_SIZE + 7, floorA);
      }
    } else if (d.side === 'left') {
      for (let dr = d.start; dr <= d.end; dr++) {
        px(ctx, col * TILE_SIZE, dr * TILE_SIZE, TILE_SIZE, TILE_SIZE, floorA);
      }
    }
  }
}

function drawFenceRow(ctx: CanvasRenderingContext2D, startCol: number, row: number, count: number) {
  for (let i = 0; i < count; i++) {
    const x = (startCol + i) * TILE_SIZE;
    const y = row * TILE_SIZE + 4;
    px(ctx, x + 2, y, 3, 10, '#8b5e34');
    px(ctx, x + 11, y, 3, 10, '#8b5e34');
    px(ctx, x, y + 3, TILE_SIZE, 2, '#a47148');
    px(ctx, x, y + 7, TILE_SIZE, 2, '#a47148');
  }
}

function drawParkBench(ctx: CanvasRenderingContext2D, x: number, y: number) {
  px(ctx, x, y, 26, 4, '#92400e');
  px(ctx, x + 1, y + 5, 24, 5, '#b45309');
  px(ctx, x + 2, y + 10, 3, 3, '#334155');
  px(ctx, x + 21, y + 10, 3, 3, '#334155');
}

function drawTree(ctx: CanvasRenderingContext2D, x: number, y: number) {
  px(ctx, x + 5, y + 10, 6, 8, '#78350f');
  px(ctx, x + 2, y + 2, 12, 10, '#15803d');
  px(ctx, x, y + 4, 16, 7, '#16a34a');
  px(ctx, x + 4, y, 8, 5, '#22c55e');
  px(ctx, x + 5, y + 2, 4, 2, '#4ade80');
}

function drawBush(ctx: CanvasRenderingContext2D, x: number, y: number) {
  px(ctx, x + 2, y + 4, 12, 9, '#15803d');
  px(ctx, x + 4, y + 2, 8, 8, '#22c55e');
}

function drawCafeTable(ctx: CanvasRenderingContext2D, x: number, y: number) {
  px(ctx, x - 6, y + 4, 6, 8, '#b45309');
  px(ctx, x + 20, y + 4, 6, 8, '#b45309');
  px(ctx, x + 2, y, 16, 14, '#78350f');
  px(ctx, x + 3, y + 1, 14, 10, '#d97706');
  px(ctx, x + 6, y + 4, 3, 3, '#f8fafc'); // mug
  px(ctx, x + 11, y + 5, 3, 3, '#f8fafc');
}

function drawBookshelf(ctx: CanvasRenderingContext2D, x: number, y: number) {
  px(ctx, x, y, 18, 28, '#785233');
  px(ctx, x + 2, y + 2, 14, 24, '#543822');
  const bookColors = ['#ef4444', '#3b82f6', '#22c55e', '#f59e0b', '#a855f7'];
  for (let shelf = 0; shelf < 3; shelf++) {
    const sy = y + 3 + shelf * 8;
    px(ctx, x + 2, sy + 6, 14, 2, '#8c6239');
    for (let b = 0; b < 4; b++) {
      px(ctx, x + 3 + b * 3, sy + 1, 2, 5, bookColors[(shelf + b) % bookColors.length]);
    }
  }
}

function drawFilingCabinet(ctx: CanvasRenderingContext2D, x: number, y: number) {
  px(ctx, x, y, 20, 26, '#475569');
  px(ctx, x + 1, y + 1, 18, 24, '#64748b');
  for (let i = 0; i < 3; i++) {
    px(ctx, x + 2, y + 3 + i * 7, 16, 6, '#475569');
    px(ctx, x + 7, y + 5 + i * 7, 6, 1, '#cbd5e1');
  }
}

function drawVendingMachine(ctx: CanvasRenderingContext2D, x: number, y: number) {
  px(ctx, x, y, 22, 30, '#7f1d1d');
  px(ctx, x + 2, y + 2, 18, 25, '#991b1b');
  px(ctx, x + 4, y + 4, 10, 14, '#1e293b');
  px(ctx, x + 5, y + 6, 3, 3, '#facc15');
  px(ctx, x + 9, y + 6, 3, 3, '#38bdf8');
  px(ctx, x + 5, y + 11, 3, 3, '#f87171');
  px(ctx, x + 9, y + 11, 3, 3, '#4ade80');
  px(ctx, x + 4, y + 21, 10, 4, '#0f172a');
}

function drawWaterCooler(ctx: CanvasRenderingContext2D, x: number, y: number) {
  px(ctx, x + 2, y, 12, 12, '#38bdf8');
  px(ctx, x + 4, y + 2, 3, 6, '#bae6fd');
  px(ctx, x + 1, y + 12, 14, 16, '#334155');
  px(ctx, x + 3, y + 15, 10, 6, '#1e293b');
  px(ctx, x + 5, y + 17, 2, 2, '#60a5fa');
  px(ctx, x + 9, y + 17, 2, 2, '#f87171');
}

function drawPottedPlant(ctx: CanvasRenderingContext2D, x: number, y: number) {
  px(ctx, x + 4, y + 10, 8, 6, '#7c4a2d');
  px(ctx, x + 3, y + 9, 10, 2, '#9a5e3a');
  px(ctx, x + 5, y + 3, 6, 7, '#166534');
  px(ctx, x + 2, y + 4, 4, 4, '#22c55e');
  px(ctx, x + 10, y + 4, 4, 4, '#22c55e');
  px(ctx, x + 6, y + 1, 4, 4, '#4ade80');
}

function drawWastebasket(ctx: CanvasRenderingContext2D, x: number, y: number) {
  px(ctx, x + 3, y + 4, 10, 10, '#64748b');
  px(ctx, x + 2, y + 3, 12, 2, '#94a3b8');
  px(ctx, x + 5, y + 2, 6, 2, '#e2e8f0');
}

function drawCopier(ctx: CanvasRenderingContext2D, x: number, y: number) {
  px(ctx, x, y + 2, 30, 22, '#64748b');
  px(ctx, x + 2, y, 26, 5, '#cbd5e1');
  px(ctx, x + 3, y + 7, 24, 14, '#94a3b8');
  px(ctx, x + 5, y + 9, 10, 3, '#475569');
  px(ctx, x + 5, y + 14, 10, 3, '#475569');
  px(ctx, x + 19, y + 9, 6, 3, '#38bdf8');
}

function drawSideCabinet(ctx: CanvasRenderingContext2D, x: number, y: number) {
  px(ctx, x, y, 16, 22, '#1e293b');
  px(ctx, x + 2, y + 2, 12, 18, '#334155');
  px(ctx, x + 4, y + 5, 4, 2, '#38bdf8');
  px(ctx, x + 10, y + 5, 2, 2, '#34d399');
  px(ctx, x + 4, y + 12, 8, 2, '#94a3b8');
}

function drawConferenceSet(ctx: CanvasRenderingContext2D, x: number, y: number) {
  const chairs: [number, number][] = [[x + 12, y - 10], [x + 12, y + 26], [x - 10, y + 8], [x + 34, y + 8]];
  for (const [cx, cy] of chairs) {
    px(ctx, cx, cy, 10, 10, '#1d4ed8');
    px(ctx, cx + 2, cy + 2, 6, 6, '#3b82f6');
  }
  px(ctx, x + 4, y, 26, 24, '#1e293b');
  px(ctx, x, y + 4, 34, 16, '#1e293b');
  px(ctx, x + 3, y + 3, 28, 18, '#334155');
}

function drawBlueArmchair(ctx: CanvasRenderingContext2D, x: number, y: number) {
  px(ctx, x, y, 18, 18, '#1e3a8a');
  px(ctx, x + 3, y + 3, 12, 10, '#1d4ed8');
  px(ctx, x + 4, y + 11, 10, 5, '#2563eb');
}

function drawDispatchDesk(ctx: CanvasRenderingContext2D, x: number, y: number) {
  px(ctx, x, y + 4, 34, 16, '#334155');
  px(ctx, x + 2, y + 6, 30, 12, '#475569');
  px(ctx, x + 6, y - 2, 14, 9, '#94a3b8');
  px(ctx, x + 8, y, 10, 5, '#fbbf24');
  px(ctx, x + 24, y + 8, 6, 5, '#f8fafc');
}

export function drawWorkstationDesk(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  screenColor: string,
  activeGlow = false
) {
  px(ctx, x + 12, y - 6, 12, 9, '#881337');
  px(ctx, x + 14, y - 4, 8, 5, '#be123c');
  px(ctx, x, y, 34, 15, '#334155');
  px(ctx, x + 1, y + 1, 32, 11, '#475569');
  px(ctx, x + 10, y - 8, 14, 10, '#cbd5e1');
  px(ctx, x + 12, y - 6, 10, 6, activeGlow ? screenColor : '#1e293b');
  px(ctx, x + 15, y + 2, 4, 3, '#94a3b8');
  px(ctx, x + 4, y + 4, 4, 4, '#fef3c7');
  px(ctx, x + 26, y + 4, 5, 5, '#f8fafc');
}

/**
 * Draws a crisp outlined Smallville-style pixel sprite centered on (cx, cy).
 */
export function drawWorkerSprite(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  palette: WorkerPalette,
  facing: Facing,
  pose: WorkerPose,
  carrying: 'papers' | 'envelope' | null = null,
  isSelected = false,
  animTick = 0
) {
  const x = Math.round(cx - 8);
  const idleBob = pose === 'idle' && animTick % 8 === 4 ? -1 : 0;
  const bob = pose === 'walk1' ? -1 : pose === 'sit' ? 2 : idleBob;
  const y = Math.round(cy - 18 + bob);

  if (isSelected) {
    ctx.strokeStyle = '#38bdf8';
    ctx.lineWidth = 1;
    ctx.strokeRect(x - 2, Math.round(cy - 4), 20, 7);
  }

  ctx.fillStyle = 'rgba(0,0,0,0.28)';
  ctx.fillRect(x + 2, Math.round(cy - 1), 12, 3);

  // Dark 1px RPG-style silhouette outline for crisp readability against grass/wood
  px(ctx, x + 2, y - 1, 12, 11, '#0f172a');
  px(ctx, x + 1, y + 8, 14, 9, '#0f172a');

  const leftLegOffset = pose === 'walk1' ? -1 : pose === 'walk2' ? 1 : 0;
  const rightLegOffset = pose === 'walk1' ? 1 : pose === 'walk2' ? -1 : 0;
  if (pose !== 'sit') {
    px(ctx, x + 4, y + 15 + leftLegOffset, 3, 5, palette.pants);
    px(ctx, x + 9, y + 15 + rightLegOffset, 3, 5, palette.pants);
    px(ctx, x + 4, y + 19 + leftLegOffset, 3, 2, '#020617');
    px(ctx, x + 9, y + 19 + rightLegOffset, 3, 2, '#020617');
  } else {
    px(ctx, x + 4, y + 14, 8, 3, palette.pants);
  }

  px(ctx, x + 3, y + 9, 10, 7, palette.shirt);
  px(ctx, x + 6, y + 10, 4, 5, palette.accent);

  if (pose === 'coffee') {
    const sip = animTick % 4 === 2 ? -1 : 0;
    px(ctx, x + 1, y + 10, 2, 4, palette.shirt);
    px(ctx, x + 13, y + 9 + sip, 2, 4, palette.shirt);
    px(ctx, x + 13, y + 7 + sip, 3, 3, '#f8fafc');
  } else if (pose === 'sit') {
    const leftType = animTick % 2 === 0 ? -1 : 1;
    const rightType = animTick % 2 === 0 ? 1 : -1;
    px(ctx, x + 1, y + 10 + leftType, 2, 4, palette.shirt);
    px(ctx, x + 13, y + 10 + rightType, 2, 4, palette.shirt);
  } else if (pose === 'alert') {
    const wave = animTick % 2 === 0 ? -1 : 0;
    px(ctx, x + 1, y + 7 + wave, 2, 5, palette.shirt);
    px(ctx, x + 13, y + 7 - wave, 2, 5, palette.shirt);
  } else {
    px(ctx, x + 1, y + 9 + (pose === 'walk1' ? 1 : 0), 2, 5, palette.shirt);
    px(ctx, x + 13, y + 9 + (pose === 'walk2' ? 1 : 0), 2, 5, palette.shirt);
  }

  px(ctx, x + 3, y + 1, 10, 8, palette.skin);
  px(ctx, x + 3, y, 10, 3, palette.hair);
  if (facing === 'up') {
    px(ctx, x + 3, y + 2, 10, 6, palette.hair);
  } else if (facing === 'left') {
    px(ctx, x + 7, y + 2, 6, 5, palette.hair);
    px(ctx, x + 4, y + 5, 2, 2, '#0f172a');
  } else if (facing === 'right') {
    px(ctx, x + 3, y + 2, 6, 5, palette.hair);
    px(ctx, x + 10, y + 5, 2, 2, '#0f172a');
  } else {
    px(ctx, x + 3, y + 2, 2, 3, palette.hair);
    px(ctx, x + 11, y + 2, 2, 3, palette.hair);
    px(ctx, x + 5, y + 5, 2, 2, '#0f172a');
    px(ctx, x + 9, y + 5, 2, 2, '#0f172a');
  }

  if (carrying === 'papers') {
    px(ctx, x + 4, y + 11, 8, 4, '#f8fafc');
    px(ctx, x + 5, y + 12, 6, 1, '#64748b');
  } else if (carrying === 'envelope') {
    px(ctx, x + 4, y + 11, 8, 5, '#fef08a');
    px(ctx, x + 5, y + 12, 6, 1, '#d97706');
  }
}

/**
 * Draws a crisp white Smallville-style speech bubble ("CB: LI +25") at native 2x backing resolution.
 */
export function drawSmallvilleBubble(
  ctx: CanvasRenderingContext2D,
  cx: number,
  y: number,
  initials: string,
  text: string,
  tone: 'info' | 'success' | 'warn' | 'error'
) {
  const full = `${initials}: ${text}`.slice(0, 20);
  const scx = cx * RENDER_SCALE;
  const sy = y * RENDER_SCALE;
  ctx.font = 'bold 14px ui-sans-serif, system-ui, -apple-system, sans-serif';
  const paddingX = 9;
  const textWidth = ctx.measureText(full).width;
  const boxW = Math.round(textWidth + paddingX * 2 + 4);
  const boxH = 24;
  const bx = Math.max(8, Math.min(BACKING_WIDTH - boxW - 8, Math.round(scx - boxW / 2)));
  const by = Math.max(4, Math.round(sy - boxH));

  const accent =
    tone === 'success' ? '#059669' :
    tone === 'warn' ? '#d97706' :
    tone === 'error' ? '#e11d48' : '#0284c7';

  // Crisp white card with dark border & pointer tail
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(bx, by, boxW, boxH);
  ctx.fillStyle = accent;
  ctx.fillRect(bx, by, 5, boxH);

  ctx.strokeStyle = '#0f172a';
  ctx.lineWidth = 2;
  ctx.strokeRect(bx + 1, by + 1, boxW - 2, boxH - 2);

  const tx = Math.max(bx + 10, Math.min(bx + boxW - 12, Math.round(scx)));
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(tx - 4, by + boxH - 2, 8, 5);
  ctx.fillStyle = '#0f172a';
  ctx.fillRect(tx - 4, by + boxH, 2, 4);
  ctx.fillRect(tx + 2, by + boxH, 2, 4);
  ctx.fillRect(tx - 2, by + boxH + 4, 4, 2);

  ctx.fillStyle = '#0f172a';
  ctx.textAlign = 'left';
  ctx.fillText(full, bx + paddingX + 2, by + 17);
}
