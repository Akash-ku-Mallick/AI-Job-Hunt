export const TILE_SIZE = 16;
export const GRID_COLS = 40;
export const GRID_ROWS = 21;
export const CANVAS_WIDTH = GRID_COLS * TILE_SIZE;  // 640
export const CANVAS_HEIGHT = GRID_ROWS * TILE_SIZE; // 336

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
  'collector-bot': { hair: '#0f172a', skin: '#f1c27d', shirt: '#0284c7', pants: '#1e293b', accent: '#38bdf8' },
  'tier1-clerk':   { hair: '#27272a', skin: '#ffdbac', shirt: '#475569', pants: '#0f172a', accent: '#22d3ee' },
  'llm-1':         { hair: '#451a03', skin: '#f1c27d', shirt: '#7c3aed', pants: '#1e293b', accent: '#a78bfa' },
  'llm-2':         { hair: '#1c1917', skin: '#c68642', shirt: '#059669', pants: '#1e293b', accent: '#34d399' },
  'llm-3':         { hair: '#92400e', skin: '#ffdbac', shirt: '#0891b2', pants: '#1e293b', accent: '#22d3ee' },
  'llm-4':         { hair: '#312e81', skin: '#e0ac69', shirt: '#9333ea', pants: '#1e293b', accent: '#c084fc' },
  'sync-coord':    { hair: '#3f2e21', skin: '#f1c27d', shirt: '#4f46e5', pants: '#1e293b', accent: '#818cf8' },
  'auto-apply':    { hair: '#111827', skin: '#ffdbac', shirt: '#f8fafc', pants: '#1e293b', accent: '#f59e0b' },
};

function px(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, color: string) {
  ctx.fillStyle = color;
  ctx.fillRect(x, y, w, h);
}

function drawZonePlate(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  label: string,
  accent: string
) {
  ctx.font = 'bold 6px monospace';
  const w = Math.max(18, Math.round(ctx.measureText(label).width + 6));
  ctx.fillStyle = 'rgba(15, 23, 42, 0.88)';
  ctx.fillRect(x, y, w, 9);
  ctx.fillStyle = accent;
  ctx.fillRect(x, y, 2, 9);
  ctx.fillStyle = '#e2e8f0';
  ctx.textAlign = 'left';
  ctx.fillText(label, x + 4, y + 6.5);
}

/**
 * Renders the static 3-room pixel office background onto an offscreen canvas:
 * - Left Room (cols 0..20): 5 Source Bays (LI, IN, HR, NK, WF) + Raw Tray + T1 Filter + 3 AI Screening Pods
 * - Middle Room (cols 22..29): DB Sync Table + Standby Lounge
 * - Right Room (cols 31..39): Rate-Limit Breakroom + Outreach Mail Dispatch
 */
export function buildOfficeBackgroundCanvas(): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = CANVAS_WIDTH;
  canvas.height = CANVAS_HEIGHT;
  const ctx = canvas.getContext('2d')!;
  ctx.imageSmoothingEnabled = false;

  // 1. Floor tiles per room
  for (let r = 3; r < GRID_ROWS; r++) {
    for (let c = 0; c < 21; c++) {
      const x = c * TILE_SIZE;
      const y = r * TILE_SIZE;
      px(ctx, x, y, TILE_SIZE, TILE_SIZE, (r % 2 === 0) ? '#c4a686' : '#bb9c7c');
      px(ctx, x, y + 7, TILE_SIZE, 1, '#a98a6a');
      px(ctx, x, y + 15, TILE_SIZE, 1, '#a48464');
      if ((c + r) % 2 === 0) px(ctx, x + 8, y, 1, 8, '#a98a6a');
      else px(ctx, x + 3, y + 8, 1, 8, '#a48464');
    }
  }

  for (let r = 3; r < 13; r++) {
    for (let c = 22; c < 30; c++) {
      const x = c * TILE_SIZE;
      const y = r * TILE_SIZE;
      px(ctx, x, y, TILE_SIZE, TILE_SIZE, ((c + r) % 2 === 0) ? '#cca886' : '#c19c7a');
      px(ctx, x, y + 15, TILE_SIZE, 1, '#ae8a68');
    }
  }

  for (let r = 13; r < GRID_ROWS; r++) {
    for (let c = 22; c < 30; c++) {
      const x = c * TILE_SIZE;
      const y = r * TILE_SIZE;
      px(ctx, x, y, TILE_SIZE, TILE_SIZE, ((c + r) % 2 === 0) ? '#8470a6' : '#7b689d');
      if (r === 13 || c === 22 || c === 29 || r === GRID_ROWS - 1) {
        px(ctx, x, y, TILE_SIZE, 2, '#695788');
      }
    }
  }

  for (let r = 3; r < GRID_ROWS; r++) {
    for (let c = 31; c < GRID_COLS; c++) {
      const x = c * TILE_SIZE;
      const y = r * TILE_SIZE;
      px(ctx, x, y, TILE_SIZE, TILE_SIZE, ((c + r) % 2 === 0) ? '#bab29e' : '#b2aa96');
      px(ctx, x, y + 15, TILE_SIZE, 1, '#9e9682');
      px(ctx, x + 15, y, 1, TILE_SIZE, '#9e9682');
    }
  }

  // 2. Top Wall & Vertical Room Divider Walls
  px(ctx, 0, 0, CANVAS_WIDTH, 3 * TILE_SIZE, '#e8e4dc');
  px(ctx, 0, 3 * TILE_SIZE - 4, CANVAS_WIDTH, 4, '#b8b0a0');

  for (let r = 0; r < GRID_ROWS; r++) {
    if (r >= 8 && r <= 10) {
      px(ctx, 21 * TILE_SIZE, r * TILE_SIZE, TILE_SIZE, TILE_SIZE, '#cbb092');
      px(ctx, 21 * TILE_SIZE, r * TILE_SIZE + 15, TILE_SIZE, 1, '#b09474');
    } else {
      px(ctx, 21 * TILE_SIZE, r * TILE_SIZE, TILE_SIZE, TILE_SIZE, '#cfc9bc');
      px(ctx, 21 * TILE_SIZE + 1, r * TILE_SIZE, TILE_SIZE - 2, TILE_SIZE, '#6a655d');
    }
  }

  for (let r = 0; r < GRID_ROWS; r++) {
    if (r >= 8 && r <= 10) {
      px(ctx, 30 * TILE_SIZE, r * TILE_SIZE, TILE_SIZE, TILE_SIZE, '#c2b69f');
      px(ctx, 30 * TILE_SIZE, r * TILE_SIZE + 15, TILE_SIZE, 1, '#a39780');
    } else {
      px(ctx, 30 * TILE_SIZE, r * TILE_SIZE, TILE_SIZE, TILE_SIZE, '#cfc9bc');
      px(ctx, 30 * TILE_SIZE + 1, r * TILE_SIZE, TILE_SIZE - 2, TILE_SIZE, '#6a655d');
    }
  }

  px(ctx, 0, 0, CANVAS_WIDTH, 4, '#56514a');
  px(ctx, 0, CANVAS_HEIGHT - 4, CANVAS_WIDTH, 4, '#56514a');
  px(ctx, 0, 0, 4, CANVAS_HEIGHT, '#56514a');
  px(ctx, CANVAS_WIDTH - 4, 0, 4, CANVAS_HEIGHT, '#56514a');

  // 3. Wall Decor & Appliances
  drawWallClock(ctx, 18, 12);
  drawBookshelf(ctx, 3 * TILE_SIZE, 10);
  drawMonitorBoard(ctx, 6 * TILE_SIZE, 14);
  drawFilingCabinet(ctx, 8 * TILE_SIZE, 12); // CV & Config cabinet
  drawChartPoster(ctx, 12 * TILE_SIZE, 12);
  drawChartPoster(ctx, 15 * TILE_SIZE, 10, true);
  drawWallClock(ctx, 15 * TILE_SIZE + 2, 32);

  drawMirror(ctx, 23 * TILE_SIZE, 12);
  drawMonitorBoard(ctx, 24 * TILE_SIZE + 8, 14);
  drawWallClock(ctx, 27 * TILE_SIZE, 12);
  drawBookshelf(ctx, 22 * TILE_SIZE + 4, 3 * TILE_SIZE);
  drawBookshelf(ctx, 28 * TILE_SIZE, 3 * TILE_SIZE);

  drawVendingMachine(ctx, 32 * TILE_SIZE, 10);
  drawWaterCooler(ctx, 36 * TILE_SIZE + 4, 10);

  const plantTiles: [number, number][] = [
    [1, 3], [11, 3], [1, 8], [1, 18], [17, 18],
    [22, 13], [28, 13], [28, 18],
    [38, 4], [38, 9], [38, 13], [33, 18],
  ];
  for (const [c, r] of plantTiles) {
    drawPottedPlant(ctx, c * TILE_SIZE, r * TILE_SIZE);
  }

  // Wastebaskets (Tier 1 & AI screening discards)
  drawWastebasket(ctx, 8 * TILE_SIZE + 4, 17 * TILE_SIZE);
  drawWastebasket(ctx, 18 * TILE_SIZE, 9 * TILE_SIZE);
  drawWastebasket(ctx, 22 * TILE_SIZE + 4, 19 * TILE_SIZE);

  // Central Raw Inbox / Copier (cols 16..18, rows 7..8)
  drawCopier(ctx, 16 * TILE_SIZE, 7 * TILE_SIZE);
  drawZonePlate(ctx, 16 * TILE_SIZE, 9 * TILE_SIZE - 4, 'RAW TRAY', '#38bdf8');

  // Right-wall filing cabinets in Left Room (keep doorway rows 8..10 clear)
  for (const r of [4, 12, 16]) {
    drawSideCabinet(ctx, 20 * TILE_SIZE - 4, r * TILE_SIZE);
  }

  // Middle Room: DB Sync Conference Table & Lounge Sofas
  drawConferenceSet(ctx, 24 * TILE_SIZE + 8, 6 * TILE_SIZE + 8);
  drawZonePlate(ctx, 24 * TILE_SIZE + 8, 8 * TILE_SIZE + 2, 'DB SYNC', '#818cf8');

  drawBlueSofa(ctx, 24 * TILE_SIZE + 4, 14 * TILE_SIZE);
  drawCoffeeTable(ctx, 24 * TILE_SIZE + 8, 16 * TILE_SIZE + 6);
  drawBlueSofa(ctx, 24 * TILE_SIZE + 4, 18 * TILE_SIZE);

  // Right Room: Breakroom Chairs & Outreach Mail Dispatch Desk
  drawBreakroomChairs(ctx, 32 * TILE_SIZE + 4, 6 * TILE_SIZE);
  drawZonePlate(ctx, 32 * TILE_SIZE, 44, '429 BREAK', '#f59e0b');
  drawBlueArmchair(ctx, 32 * TILE_SIZE + 6, 12 * TILE_SIZE);
  drawDispatchDesk(ctx, 35 * TILE_SIZE, 12 * TILE_SIZE);
  drawZonePlate(ctx, 35 * TILE_SIZE, 13 * TILE_SIZE + 6, 'OUTBOX', '#fbbf24');
  drawBookshelf(ctx, 35 * TILE_SIZE + 8, 17 * TILE_SIZE);

  // Left Room: 5 Dedicated Source Booths + 3 AI Evaluator Desks + 1 Tier-1 Filter Desk
  const desks: { col: number; row: number; label: string; color: string }[] = [
    { col: 3,  row: 5,  label: 'LINKEDIN',  color: '#38bdf8' },
    { col: 8,  row: 5,  label: 'INDEED',    color: '#60a5fa' },
    { col: 13, row: 5,  label: 'HIRIST',    color: '#2dd4bf' },
    { col: 3,  row: 12, label: 'NAUKRI',    color: '#fbbf24' },
    { col: 8,  row: 12, label: 'WELLFOUND', color: '#fb7185' },
    { col: 13, row: 12, label: 'AI PODS',   color: '#a78bfa' },
    { col: 5,  row: 17, label: 'T1 FILTER', color: '#22d3ee' },
  ];
  for (const d of desks) {
    drawWorkstationDesk(ctx, d.col * TILE_SIZE, d.row * TILE_SIZE, d.color, false);
    drawZonePlate(ctx, d.col * TILE_SIZE, (d.row + 1) * TILE_SIZE + 1, d.label, d.color);
  }

  return canvas;
}

function drawWallClock(ctx: CanvasRenderingContext2D, x: number, y: number) {
  px(ctx, x, y, 16, 16, '#334155');
  px(ctx, x + 2, y + 2, 12, 12, '#f8fafc');
  px(ctx, x + 7, y + 4, 2, 4, '#0f172a');
  px(ctx, x + 7, y + 7, 4, 2, '#ef4444');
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

function drawMonitorBoard(ctx: CanvasRenderingContext2D, x: number, y: number) {
  px(ctx, x, y, 20, 14, '#1e293b');
  px(ctx, x + 2, y + 2, 16, 10, '#0f172a');
  px(ctx, x + 4, y + 4, 5, 2, '#38bdf8');
  px(ctx, x + 4, y + 8, 9, 2, '#34d399');
}

function drawFilingCabinet(ctx: CanvasRenderingContext2D, x: number, y: number) {
  px(ctx, x, y, 22, 30, '#475569');
  px(ctx, x + 1, y + 1, 20, 28, '#64748b');
  for (let i = 0; i < 3; i++) {
    px(ctx, x + 2, y + 3 + i * 9, 18, 7, '#475569');
    px(ctx, x + 8, y + 6 + i * 9, 6, 1, '#cbd5e1');
  }
}

function drawChartPoster(ctx: CanvasRenderingContext2D, x: number, y: number, isBars = false) {
  px(ctx, x, y, 18, 22, '#cbd5e1');
  px(ctx, x + 2, y + 2, 14, 18, '#f8fafc');
  if (isBars) {
    px(ctx, x + 4, y + 10, 2, 7, '#3b82f6');
    px(ctx, x + 8, y + 6, 2, 11, '#ef4444');
    px(ctx, x + 12, y + 8, 2, 9, '#f59e0b');
  } else {
    px(ctx, x + 4, y + 5, 10, 2, '#94a3b8');
    px(ctx, x + 4, y + 9, 8, 2, '#94a3b8');
    px(ctx, x + 4, y + 13, 6, 2, '#d97706');
  }
}

function drawMirror(ctx: CanvasRenderingContext2D, x: number, y: number) {
  px(ctx, x, y, 16, 18, '#854d0e');
  px(ctx, x + 2, y + 2, 12, 14, '#bae6fd');
  px(ctx, x + 4, y + 4, 2, 6, '#e0f2fe');
}

function drawVendingMachine(ctx: CanvasRenderingContext2D, x: number, y: number) {
  px(ctx, x, y, 24, 34, '#7f1d1d');
  px(ctx, x + 2, y + 2, 20, 28, '#991b1b');
  px(ctx, x + 4, y + 4, 12, 16, '#1e293b');
  px(ctx, x + 5, y + 6, 3, 3, '#facc15');
  px(ctx, x + 10, y + 6, 3, 3, '#38bdf8');
  px(ctx, x + 5, y + 11, 3, 3, '#f87171');
  px(ctx, x + 10, y + 11, 3, 3, '#4ade80');
  px(ctx, x + 4, y + 23, 12, 4, '#0f172a');
}

function drawWaterCooler(ctx: CanvasRenderingContext2D, x: number, y: number) {
  px(ctx, x + 2, y, 14, 14, '#38bdf8');
  px(ctx, x + 4, y + 2, 4, 8, '#bae6fd');
  px(ctx, x + 1, y + 14, 16, 18, '#334155');
  px(ctx, x + 4, y + 18, 10, 6, '#1e293b');
  px(ctx, x + 6, y + 20, 2, 2, '#60a5fa');
  px(ctx, x + 10, y + 20, 2, 2, '#f87171');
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
  px(ctx, x, y + 2, 34, 24, '#64748b');
  px(ctx, x + 2, y, 30, 6, '#cbd5e1');
  px(ctx, x + 4, y + 8, 26, 16, '#94a3b8');
  px(ctx, x + 6, y + 10, 12, 4, '#475569');
  px(ctx, x + 6, y + 16, 12, 4, '#475569');
  px(ctx, x + 22, y + 10, 6, 3, '#38bdf8');
}

function drawSideCabinet(ctx: CanvasRenderingContext2D, x: number, y: number) {
  px(ctx, x, y, 16, 24, '#334155');
  px(ctx, x + 2, y + 2, 12, 20, '#475569');
  px(ctx, x + 4, y + 6, 8, 2, '#94a3b8');
  px(ctx, x + 4, y + 14, 8, 2, '#94a3b8');
}

function drawConferenceSet(ctx: CanvasRenderingContext2D, x: number, y: number) {
  const chairs: [number, number][] = [[x + 12, y - 12], [x + 12, y + 28], [x - 12, y + 8], [x + 34, y + 8]];
  for (const [cx, cy] of chairs) {
    px(ctx, cx, cy, 10, 10, '#1d4ed8');
    px(ctx, cx + 2, cy + 2, 6, 6, '#3b82f6');
  }
  px(ctx, x + 4, y, 26, 24, '#1e293b');
  px(ctx, x, y + 4, 34, 16, '#1e293b');
  px(ctx, x + 3, y + 3, 28, 18, '#334155');
}

function drawBlueSofa(ctx: CanvasRenderingContext2D, x: number, y: number) {
  px(ctx, x, y, 36, 16, '#1e3a8a');
  px(ctx, x + 3, y + 2, 30, 10, '#1d4ed8');
  px(ctx, x + 4, y + 10, 28, 4, '#2563eb');
}

function drawCoffeeTable(ctx: CanvasRenderingContext2D, x: number, y: number) {
  px(ctx, x, y, 28, 8, '#334155');
  px(ctx, x + 2, y + 1, 24, 4, '#475569');
}

function drawBreakroomChairs(ctx: CanvasRenderingContext2D, x: number, y: number) {
  const spots: [number, number][] = [[0, 0], [20, 0], [0, 26], [20, 26]];
  for (const [ox, oy] of spots) {
    px(ctx, x + ox, y + oy, 10, 10, '#334155');
    px(ctx, x + ox + 2, y + oy + 2, 6, 6, '#475569');
  }
  px(ctx, x - 2, y + 13, 34, 9, '#475569');
}

function drawBlueArmchair(ctx: CanvasRenderingContext2D, x: number, y: number) {
  px(ctx, x, y, 20, 20, '#1e3a8a');
  px(ctx, x + 3, y + 3, 14, 12, '#1d4ed8');
  px(ctx, x + 4, y + 12, 12, 6, '#2563eb');
}

function drawDispatchDesk(ctx: CanvasRenderingContext2D, x: number, y: number) {
  px(ctx, x, y + 4, 34, 18, '#334155');
  px(ctx, x + 2, y + 6, 30, 14, '#475569');
  px(ctx, x + 6, y - 2, 14, 10, '#94a3b8');
  px(ctx, x + 8, y, 10, 6, '#fbbf24');
  px(ctx, x + 24, y + 8, 6, 6, '#f8fafc');
}

export function drawWorkstationDesk(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  screenColor: string,
  activeGlow = false
) {
  px(ctx, x + 12, y - 6, 12, 10, '#881337');
  px(ctx, x + 14, y - 4, 8, 6, '#be123c');
  px(ctx, x, y, 36, 16, '#334155');
  px(ctx, x + 1, y + 1, 34, 12, '#475569');
  px(ctx, x + 11, y - 8, 14, 11, '#cbd5e1');
  px(ctx, x + 13, y - 6, 10, 7, activeGlow ? screenColor : '#1e293b');
  px(ctx, x + 16, y + 3, 4, 3, '#94a3b8');
  px(ctx, x + 4, y + 4, 4, 5, '#fef3c7');
  px(ctx, x + 28, y + 4, 5, 6, '#f8fafc');
}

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
    ctx.strokeRect(x - 1, Math.round(cy - 4), 18, 7);
  }

  ctx.fillStyle = 'rgba(0,0,0,0.28)';
  ctx.fillRect(x + 2, Math.round(cy - 1), 12, 3);

  const leftLegOffset = pose === 'walk1' ? -1 : pose === 'walk2' ? 1 : 0;
  const rightLegOffset = pose === 'walk1' ? 1 : pose === 'walk2' ? -1 : 0;
  if (pose !== 'sit') {
    px(ctx, x + 4, y + 15 + leftLegOffset, 3, 5, palette.pants);
    px(ctx, x + 9, y + 15 + rightLegOffset, 3, 5, palette.pants);
    px(ctx, x + 4, y + 19 + leftLegOffset, 3, 2, '#0f172a');
    px(ctx, x + 9, y + 19 + rightLegOffset, 3, 2, '#0f172a');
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
    px(ctx, x + 5, y + 12, 6, 1, '#94a3b8');
  } else if (carrying === 'envelope') {
    px(ctx, x + 4, y + 11, 8, 5, '#fef08a');
    px(ctx, x + 5, y + 12, 6, 1, '#d97706');
  }
}
