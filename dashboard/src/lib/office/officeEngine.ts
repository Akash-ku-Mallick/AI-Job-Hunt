import type { PipelineCounts, PipelineTelemetryState } from '@/lib/pipeline/logParser';
import type { PipelineStage, PipelineWorkerEvent } from '@/lib/pipeline/types';
import {
  BACKING_HEIGHT,
  BACKING_WIDTH,
  CANVAS_HEIGHT,
  CANVAS_WIDTH,
  RENDER_SCALE,
  TILE_SIZE,
  WORKER_PALETTES,
  buildOfficeBackgroundCanvas,
  drawCampusLabels,
  drawSmallvilleBubble,
  drawWorkerSprite,
  drawWorkstationDesk,
  type Facing,
  type WorkerPalette,
  type WorkerPose,
} from './pixelSprites';
import { STATIONS, findPath, tileToPixel, type TileCoord } from './officeLayout';

export type WorkerActivityState =
  | 'idle'
  | 'walking'
  | 'working'
  | 'coffee_break'
  | 'alert';

export interface OfficeWorkerSnapshot {
  id: string;
  label: string;
  role: string;
  state: WorkerActivityState;
  bubbleText: string | null;
  currentTask: string | null;
  provider?: string;
}

export interface PlaybackProgressSnapshot {
  mode: 'live' | 'replay' | 'simulate';
  active: boolean;
  index: number;
  total: number;
  stage: PipelineStage;
  counts: PipelineCounts;
  tickerLine: string;
}

interface WaypointStep {
  stationId: string;
  carrying?: 'papers' | 'envelope' | null;
  bubbleText?: string | null;
  bubbleTone?: 'info' | 'success' | 'warn' | 'error';
  poseAfter?: WorkerActivityState;
}

interface OfficeWorker {
  id: string;
  initials: string;
  label: string;
  role: string;
  provider?: string;
  palette: WorkerPalette;
  workStationId: string;
  idleStationId: string;
  breakStationId: string;
  col: number;
  row: number;
  x: number;
  y: number;
  path: TileCoord[];
  waypointQueue: WaypointStep[];
  facing: Facing;
  pose: WorkerPose;
  state: WorkerActivityState;
  carrying: 'papers' | 'envelope' | null;
  bubbleText: string | null;
  bubbleTone: 'info' | 'success' | 'warn' | 'error';
  bubbleTimer: number;
  currentTask: string | null;
  animClock: number;
  rateLimitUntil: number;
}

interface FloatingBadge {
  x: number;
  y: number;
  vy: number;
  text: string;
  color: string;
  life: number;
  maxLife: number;
}

interface FlyingEnvelope {
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
}

const PROVIDER_LABELS: Record<string, string> = {
  linkedin: 'LinkedIn',
  indeed: 'Indeed',
  hirist: 'Hirist',
  naukri: 'Naukri',
  wellfound: 'Wellfound',
  greenhouse: 'Greenhouse',
};

const SOURCE_STATIONS: Record<string, string> = {
  linkedin: 'desk_linkedin',
  indeed: 'desk_indeed',
  hirist: 'desk_hirist',
  naukri: 'desk_naukri',
  wellfound: 'desk_wellfound',
  greenhouse: 'desk_greenhouse',
};

const EMPTY_COUNTS: PipelineCounts = {
  rawScraped: 0,
  tier1Passed: 0,
  tier1Rejected: 0,
  qualified: 0,
  skipped: 0,
  unscored: 0,
  inserted: 0,
  refreshed: 0,
  emailsSent: 0,
  enriched: 0,
};

/**
 * Generates a complete, deterministic end-to-end pipeline run covering every stage and station.
 */
export function buildSimulatedE2EFlow(selectedSources: string[], autoApply = true): PipelineWorkerEvent[] {
  const sources = selectedSources.length > 0
    ? selectedSources
    : ['linkedin', 'indeed', 'hirist', 'naukri', 'wellfound', 'greenhouse'];

  const events: PipelineWorkerEvent[] = [];
  let seq = 0;
  const push = (ev: Omit<PipelineWorkerEvent, 'ts' | 'seq'>) => {
    seq += 1;
    events.push({ ts: seq, seq, ...ev });
  };

  push({
    stage: 'init',
    action: 'started',
    workerId: 'collector-bot',
    message: 'Loading resume context & search targets...',
    meta: { sources, autoApply, workers: 3 },
  });

  const sampleScrapes: Record<string, { count: number; sampleTitle: string; sampleCompany: string; fail?: boolean }> = {
    linkedin:  { count: 25, sampleTitle: 'Full Stack Software Engineer', sampleCompany: 'Recruitable' },
    indeed:    { count: 40, sampleTitle: 'Senior React + Node Engineer', sampleCompany: 'Azzurro AI' },
    hirist:    { count: 3,  sampleTitle: 'Software Engineer - Full Stack', sampleCompany: 'JustDial' },
    naukri:     { count: 60, sampleTitle: 'MERN Stack Developer', sampleCompany: 'Relinns Tech' },
    wellfound:  { count: 0,  sampleTitle: '', sampleCompany: '', fail: true },
    greenhouse: { count: 18, sampleTitle: 'Senior Frontend Engineer', sampleCompany: 'Linear' },
  };

  let totalRaw = 0;
  for (const src of sources) {
    const info = sampleScrapes[src] || { count: 15, sampleTitle: 'Full Stack Engineer', sampleCompany: 'TechCorp' };
    push({
      stage: 'scraping',
      action: 'scrape_start',
      workerId: 'collector-bot',
      provider: src,
      message: `Visiting ${PROVIDER_LABELS[src] || src} terminal...`,
    });

    if (info.fail) {
      push({
        stage: 'scraping',
        action: 'scrape_error',
        workerId: 'collector-bot',
        provider: src,
        message: `${PROVIDER_LABELS[src] || src} returned HTTP 403`,
      });
    } else {
      push({
        stage: 'scraping',
        action: 'scrape_progress',
        workerId: 'collector-bot',
        provider: src,
        title: info.sampleTitle,
        company: info.sampleCompany,
      });
      totalRaw += info.count;
      push({
        stage: 'scraping',
        action: 'scrape_done',
        workerId: 'collector-bot',
        provider: src,
        count: info.count,
      });
    }
  }

  const t1Passed = Math.max(4, Math.round(totalRaw * 0.72));
  const t1Rejected = Math.max(0, totalRaw - t1Passed);
  push({
    stage: 'tier1',
    action: 'tier1_done',
    workerId: 'tier1-clerk',
    count: t1Passed,
    meta: { total: totalRaw, passed: t1Passed, rejected: t1Rejected },
  });

  push({
    stage: 'tier2',
    action: 'tier2_start',
    count: t1Passed,
    meta: { workers: 3, model: 'openai/gpt-oss-120b' },
  });

  const t2Samples: Array<{
    workerId: string;
    action: 'tier2_eval_start' | 'tier2_qualified' | 'tier2_skipped' | 'rate_limit_wait';
    title: string;
    company: string;
    score?: number;
    waitSeconds?: number;
  }> = [
    { workerId: 'llm-1', action: 'tier2_eval_start', title: 'Full Stack AI Engineer', company: 'Recruitable' },
    { workerId: 'llm-2', action: 'tier2_eval_start', title: 'Senior Frontend Developer', company: 'Samsara' },
    { workerId: 'llm-3', action: 'tier2_eval_start', title: 'Java Legacy Maintainer', company: 'Epam' },
    { workerId: 'llm-1', action: 'tier2_qualified', title: 'Full Stack AI Engineer', company: 'Recruitable', score: 85 },
    { workerId: 'llm-2', action: 'tier2_qualified', title: 'Senior Frontend Developer', company: 'Samsara', score: 80 },
    { workerId: 'llm-3', action: 'tier2_skipped', title: 'Java Legacy Maintainer', company: 'Epam', score: 25 },
    { workerId: 'llm-1', action: 'rate_limit_wait', title: 'Context Engineer', company: 'Teradata', waitSeconds: 12 },
    { workerId: 'llm-2', action: 'tier2_eval_start', title: 'Next.js Product Builder', company: 'Weekday AI' },
    { workerId: 'llm-3', action: 'tier2_eval_start', title: 'React Native Lead', company: 'BigRio' },
    { workerId: 'llm-2', action: 'tier2_qualified', title: 'Next.js Product Builder', company: 'Weekday AI', score: 90 },
    { workerId: 'llm-3', action: 'tier2_skipped', title: 'React Native Lead', company: 'BigRio', score: 45 },
    { workerId: 'llm-1', action: 'tier2_qualified', title: 'Context Engineer', company: 'Teradata', score: 85 },
  ];

  for (const step of t2Samples) {
    push({ stage: 'tier2', ...step });
  }

  push({
    stage: 'sync',
    action: 'db_sync',
    workerId: 'sync-coord',
    count: 4,
    meta: { inserted: 4, updated: 2 },
  });

  if (autoApply) {
    push({
      stage: 'auto_apply',
      action: 'auto_apply_start',
      workerId: 'auto-apply',
      title: 'Full Stack AI Engineer',
      company: 'Recruitable',
    });
    push({
      stage: 'auto_apply',
      action: 'auto_apply_sent',
      workerId: 'auto-apply',
      title: 'Full Stack AI Engineer',
      company: 'Recruitable',
      message: 'shiv@recruitable.ai',
    });
    push({
      stage: 'auto_apply',
      action: 'auto_apply_start',
      workerId: 'auto-apply',
      title: 'Next.js Product Builder',
      company: 'Weekday AI',
    });
    push({
      stage: 'auto_apply',
      action: 'auto_apply_done',
      workerId: 'auto-apply',
      title: 'Next.js Product Builder',
      company: 'Weekday AI',
      message: 'Enriched (No Email)',
    });
    push({
      stage: 'auto_apply',
      action: 'auto_apply_start',
      workerId: 'auto-apply',
      title: 'Context Engineer',
      company: 'Teradata',
    });
    push({
      stage: 'auto_apply',
      action: 'auto_apply_sent',
      workerId: 'auto-apply',
      title: 'Context Engineer',
      company: 'Teradata',
      message: 'talent@teradata.com',
    });
  }

  push({
    stage: 'complete',
    action: 'finished',
    meta: { raw: totalRaw, qualified: 4, inserted: 4 },
  });

  return events;
}

export class OfficeSimulation {
  private bgCanvas: HTMLCanvasElement;
  private workers: Map<string, OfficeWorker> = new Map();
  private badges: FloatingBadge[] = [];
  private envelopes: FlyingEnvelope[] = [];
  private stationAlerts: Map<string, string> = new Map();
  private selectedWorkerId: string | null = null;
  private hoveredWorkerId: string | null = null;
  private showSpeechBubbles = true;
  private speedMultiplier = 1;
  private pipelineStatus = 'Idle';
  private activeStage: PipelineStage = 'idle';

  // Live queue
  private lastEnqueuedSeq = 0;
  private eventQueue: PipelineWorkerEvent[] = [];
  private queueDrainTimer = 0;

  private lastCampaignSentCount: number | null = null;
  private campaignSchedulerActive = false;
  private envClock = 0;

  // Replay / Simulated playback
  private playbackMode: 'live' | 'replay' | 'simulate' = 'live';
  private playbackEvents: PipelineWorkerEvent[] = [];
  private playbackIndex = 0;
  private playbackTimer = 0;
  private playbackCounts: PipelineCounts = { ...EMPTY_COUNTS };
  private playbackTicker = '';
  private onPlaybackProgress?: (snap: PlaybackProgressSnapshot) => void;

  constructor() {
    this.bgCanvas = buildOfficeBackgroundCanvas();
  }

  public setOptions(opts: { showSpeechBubbles: boolean; animationSpeed: number }) {
    this.showSpeechBubbles = opts.showSpeechBubbles;
    this.speedMultiplier = opts.animationSpeed || 1;
  }

  /**
   * Returns recommended render/update interval in ms:
   * - 0ms (~60 FPS): active playback, walking workers, flying envelopes, badges, or queued events
   * - 125ms (~8 FPS): workers seated and typing/coffee/alert (minimal CPU while visibly working)
   * - 500ms (~2 FPS): everyone stationary in standby lounge
   */
  public getRecommendedFrameIntervalMs(): number {
    if (
      this.playbackMode !== 'live' ||
      this.eventQueue.length > 0 ||
      this.badges.length > 0 ||
      this.envelopes.length > 0
    ) {
      return 0;
    }
    let hasActiveStationWorker = false;
    for (const w of this.workers.values()) {
      if (w.path.length > 0) return 0;
      if (w.state !== 'idle') hasActiveStationWorker = true;
    }
    return hasActiveStationWorker ? 125 : 500;
  }

  public syncCampaignScheduler(active: boolean, sentToday?: number, dailyCap?: number) {
    if (this.playbackMode !== 'live') return;
    this.campaignSchedulerActive = active;

    if (active && !this.workers.has('auto-apply')) {
      this.ensureRoster(this.workers.size > 0 ? Math.max(1, Array.from(this.workers.keys()).filter((k) => k.startsWith('llm-')).length) : 3, true);
    }

    const bot = this.workers.get('auto-apply');
    if (!bot) return;

    // Only drive Outreach Bot from the standalone campaign scheduler when pipeline isn't actively running auto-apply
    if (this.pipelineStatus === 'Running') return;

    if (active) {
      this.moveWorkerTo(bot, 'dispatch_desk');
      bot.state = 'working';
      const capLabel = typeof sentToday === 'number' && typeof dailyCap === 'number'
        ? `${sentToday}/${dailyCap} today`
        : 'Outbox live';
      bot.currentTask = `Campaign scheduler running (${capLabel})`;

      if (typeof sentToday === 'number') {
        if (this.lastCampaignSentCount !== null && sentToday > this.lastCampaignSentCount) {
          bot.bubbleText = 'Email sent!';
          bot.bubbleTone = 'success';
          bot.bubbleTimer = 4;
          this.envelopes.push({ x: bot.x, y: bot.y - 14, vx: 42, vy: -26, life: 1.5 });
          this.spawnBadge(bot.x, bot.y - 24, 'Sent ✉', '#fbbf24');
        } else if (!bot.bubbleText) {
          bot.bubbleText = capLabel;
          bot.bubbleTone = 'info';
          bot.bubbleTimer = 4;
        }
        this.lastCampaignSentCount = sentToday;
      } else if (!bot.bubbleText) {
        bot.bubbleText = 'Campaigns on';
        bot.bubbleTone = 'info';
        bot.bubbleTimer = 4;
      }
    } else {
      this.lastCampaignSentCount = typeof sentToday === 'number' ? sentToday : null;
      if (bot.state === 'working') {
        bot.state = 'idle';
        bot.carrying = null;
        bot.bubbleText = null;
        bot.currentTask = null;
        this.moveWorkerTo(bot, bot.idleStationId);
      }
    }
  }

  public setPlaybackCallback(cb?: (snap: PlaybackProgressSnapshot) => void) {
    this.onPlaybackProgress = cb;
  }

  public startPlayback(
    mode: 'replay' | 'simulate',
    events: PipelineWorkerEvent[],
    selectedSources: string[],
    autoApply: boolean
  ) {
    if (!events.length) return;
    this.playbackMode = mode;
    this.playbackEvents = [...events];
    this.playbackIndex = 0;
    this.playbackTimer = 0.15;
    this.playbackCounts = { ...EMPTY_COUNTS };
    this.playbackTicker = mode === 'simulate'
      ? 'Starting simulated end-to-end pipeline...'
      : 'Replaying recorded pipeline run...';
    this.eventQueue = [];
    this.badges = [];
    this.envelopes = [];
    this.stationAlerts.clear();
    this.pipelineStatus = 'Running';
    this.activeStage = 'init';

    const hasAutoApply = autoApply || events.some((e) => e.stage === 'auto_apply');
    this.ensureRoster(3, hasAutoApply);

    for (const w of this.workers.values()) {
      w.rateLimitUntil = 0;
      w.carrying = null;
      w.bubbleText = null;
      w.waypointQueue = [];
      w.state = 'idle';
      this.placeAtStation(w, w.idleStationId);
    }

    // Move collector bot immediately to CV cabinet to begin
    const collector = this.workers.get('collector-bot');
    if (collector) {
      collector.bubbleText = 'Booting...';
      collector.bubbleTone = 'info';
      collector.bubbleTimer = 2;
      this.moveWorkerTo(collector, 'cv_cabinet');
    }

    this.emitPlaybackProgress(true);
    void selectedSources;
  }

  public stopPlayback() {
    this.playbackMode = 'live';
    this.playbackEvents = [];
    this.playbackIndex = 0;
    this.emitPlaybackProgress(false);
  }

  private emitPlaybackProgress(active: boolean) {
    this.onPlaybackProgress?.({
      mode: this.playbackMode,
      active,
      index: this.playbackIndex,
      total: this.playbackEvents.length,
      stage: this.activeStage,
      counts: { ...this.playbackCounts },
      tickerLine: this.playbackTicker,
    });
  }

  public setSelectedWorker(id: string | null) {
    this.selectedWorkerId = id;
  }

  public setHoveredWorker(id: string | null) {
    this.hoveredWorkerId = id;
  }

  public getWorkerAt(canvasX: number, canvasY: number): OfficeWorkerSnapshot | null {
    let best: OfficeWorker | null = null;
    let bestDist = 18;
    for (const w of this.workers.values()) {
      const dx = w.x - canvasX;
      const dy = (w.y - 8) - canvasY;
      const d = Math.hypot(dx, dy);
      if (d < bestDist) {
        bestDist = d;
        best = w;
      }
    }
    return best ? this.toSnapshot(best) : null;
  }

  public getSelectedSnapshot(): OfficeWorkerSnapshot | null {
    if (!this.selectedWorkerId) return null;
    const w = this.workers.get(this.selectedWorkerId);
    return w ? this.toSnapshot(w) : null;
  }

  private toSnapshot(w: OfficeWorker): OfficeWorkerSnapshot {
    return {
      id: w.id,
      label: w.label,
      role: w.role,
      state: w.state,
      bubbleText: w.bubbleText,
      currentTask: w.currentTask,
      provider: w.provider,
    };
  }

  private ensureRoster(configuredWorkers: number, autoApplyEnabled: boolean) {
    const desiredIds: string[] = ['collector-bot', 'tier1-clerk'];

    if (!this.workers.has('collector-bot')) {
      this.spawnWorker({
        id: 'collector-bot',
        initials: 'CB',
        label: 'Collector Bot (You)',
        role: 'Portal Scraper & Collector',
        workStationId: 'desk_linkedin',
        idleStationId: 'park_bench_1',
        breakStationId: 'cafe_1',
      });
    }

    if (!this.workers.has('tier1-clerk')) {
      this.spawnWorker({
        id: 'tier1-clerk',
        initials: 'T1',
        label: 'Tier 1 System',
        role: 'Heuristic Prefilter',
        workStationId: 'desk_tier1',
        idleStationId: 'cafe_1',
        breakStationId: 'cafe_2',
      });
    }

    const llmCount = Math.min(4, Math.max(1, configuredWorkers || 3));
    const llmIdleSlots = ['cafe_2', 'cafe_3', 'cafe_4', 'park_bench_2'];
    const llmBreakSlots = ['water_cooler', 'vending', 'cafe_3', 'cafe_4'];
    for (let i = 1; i <= llmCount; i++) {
      const id = `llm-${i}`;
      desiredIds.push(id);
      if (!this.workers.has(id)) {
        this.spawnWorker({
          id,
          initials: `A${i}`,
          label: `AI Analyst #${i}`,
          role: 'Tier 2 LLM Scorer',
          workStationId: `desk_llm_${i}`,
          idleStationId: llmIdleSlots[(i - 1) % llmIdleSlots.length],
          breakStationId: llmBreakSlots[(i - 1) % llmBreakSlots.length],
        });
      }
    }

    desiredIds.push('sync-coord');
    if (!this.workers.has('sync-coord')) {
      this.spawnWorker({
        id: 'sync-coord',
        initials: 'DB',
        label: 'DB Coordinator',
        role: 'MongoDB Sync',
        workStationId: 'conf_north',
        idleStationId: 'conf_east',
        breakStationId: 'water_cooler',
      });
    }

    if (autoApplyEnabled) {
      desiredIds.push('auto-apply');
      if (!this.workers.has('auto-apply')) {
        this.spawnWorker({
          id: 'auto-apply',
          initials: 'OB',
          label: 'Outreach Bot',
          role: 'Auto-Apply & Campaigns',
          workStationId: 'dispatch_desk',
          idleStationId: 'armchair',
          breakStationId: 'vending',
        });
      }
    }

    for (const id of Array.from(this.workers.keys())) {
      if (!desiredIds.includes(id)) {
        this.workers.delete(id);
      }
    }
  }

  public syncRosterAndTelemetry(telemetry: PipelineTelemetryState, pipelineStatus: string) {
    if (this.playbackMode !== 'live') return;

    this.pipelineStatus = pipelineStatus;
    this.activeStage = telemetry.stage;
    const hasAutoApply = telemetry.autoApplyEnabled || this.campaignSchedulerActive;
    this.ensureRoster(telemetry.configuredWorkers, hasAutoApply);

    const latestSeq = telemetry.allEvents[telemetry.allEvents.length - 1]?.seq ?? 0;
    if (latestSeq < this.lastEnqueuedSeq) {
      this.lastEnqueuedSeq = 0;
      this.eventQueue = [];
      this.stationAlerts.clear();
    }

    // Track auth errors on source desks
    for (const prov of telemetry.authRequiredProviders) {
      this.stationAlerts.set(prov, 'Auth needed');
    }

    if (pipelineStatus === 'Paused') {
      for (const w of this.workers.values()) {
        w.waypointQueue = [];
        this.moveWorkerTo(w, w.breakStationId);
        w.state = 'coffee_break';
        w.bubbleText = 'Paused';
        w.bubbleTone = 'warn';
        w.bubbleTimer = 5;
      }
      return;
    }

    if (pipelineStatus === 'Idle' || pipelineStatus === 'Success' || pipelineStatus === 'Failed') {
      for (const w of this.workers.values()) {
        // Leave Outreach Bot working at OUTBOX if the campaign scheduler is actively running
        if (w.id === 'auto-apply' && this.campaignSchedulerActive && pipelineStatus !== 'Failed') {
          continue;
        }
        w.waypointQueue = [];
        w.carrying = null;
        if (pipelineStatus === 'Failed') {
          w.state = 'alert';
          if (w.id === 'collector-bot') {
            w.bubbleText = 'Run failed';
            w.bubbleTone = 'error';
            w.bubbleTimer = 6;
          }
        } else {
          if (w.state !== 'idle') {
            this.moveWorkerTo(w, w.idleStationId);
          }
          w.state = 'idle';
          if (pipelineStatus === 'Success' && w.id === 'sync-coord' && telemetry.counts.qualified > 0) {
            w.bubbleText = `${telemetry.counts.qualified} qualified`;
            w.bubbleTone = 'success';
            w.bubbleTimer = 5;
          }
        }
      }
      return;
    }

    // Running live: enqueue new structured events for sequential process animation
    if (pipelineStatus === 'Running') {
      const fresh = telemetry.allEvents.filter((e) => e.seq > this.lastEnqueuedSeq);
      if (fresh.length > 0) {
        this.lastEnqueuedSeq = fresh[fresh.length - 1].seq;
        if (fresh.length > 25 && this.eventQueue.length === 0) {
          this.eventQueue.push(...fresh.slice(-15));
        } else {
          this.eventQueue.push(...fresh);
        }
      }
    }
  }

  private resolveTargetWorker(ev: PipelineWorkerEvent): OfficeWorker | undefined {
    if (ev.workerId?.startsWith('scraper-')) {
      return this.workers.get('collector-bot');
    }
    if (ev.workerId && this.workers.has(ev.workerId)) {
      return this.workers.get(ev.workerId);
    }
    if (ev.stage === 'init' || ev.stage === 'scraping') {
      return this.workers.get('collector-bot');
    }
    return undefined;
  }

  private updateCountsForEvent(ev: PipelineWorkerEvent) {
    if (ev.action === 'scrape_done') {
      this.playbackCounts.rawScraped += ev.count || 0;
    } else if (ev.action === 'tier1_done') {
      const meta = ev.meta || {};
      this.playbackCounts.tier1Passed += Number(meta.passed ?? ev.count ?? 0);
      this.playbackCounts.tier1Rejected += Number(meta.rejected ?? 0);
    } else if (ev.action === 'tier2_qualified') {
      this.playbackCounts.qualified += 1;
    } else if (ev.action === 'tier2_skipped') {
      this.playbackCounts.skipped += 1;
    } else if (ev.action === 'db_sync') {
      const meta = ev.meta || {};
      this.playbackCounts.inserted = Number(meta.inserted ?? ev.count ?? this.playbackCounts.inserted);
    } else if (ev.action === 'auto_apply_sent') {
      this.playbackCounts.emailsSent += 1;
    } else if (ev.action === 'finished') {
      const meta = ev.meta || {};
      if (typeof meta.raw === 'number') this.playbackCounts.rawScraped = meta.raw;
      if (typeof meta.qualified === 'number') this.playbackCounts.qualified = meta.qualified;
      if (typeof meta.inserted === 'number') this.playbackCounts.inserted = meta.inserted;
    }
  }

  private formatEventTicker(ev: PipelineWorkerEvent): string {
    switch (ev.action) {
      case 'started':
        return ev.message || 'Booting pipeline & loading resume context...';
      case 'scrape_start':
        return `Collector Bot moved to ${PROVIDER_LABELS[ev.provider || ''] || ev.provider} booth...`;
      case 'scrape_progress':
        return `Scraped: ${ev.title} at ${ev.company}`;
      case 'scrape_done':
        return `Collected ${ev.count ?? 0} raw jobs from ${PROVIDER_LABELS[ev.provider || ''] || ev.provider} -> Raw Tray`;
      case 'scrape_error':
      case 'auth_required':
        return `[${PROVIDER_LABELS[ev.provider || ''] || ev.provider}] ${ev.message || 'Source error'}`;
      case 'tier1_done':
        return `[Tier 1] Passed ${ev.count ?? 0} jobs (rejected ${ev.meta?.rejected ?? 0}) -> AI Pods`;
      case 'tier2_eval_start':
        return `[${ev.workerId}] Evaluating '${ev.title}' at ${ev.company}`;
      case 'tier2_qualified':
        return `[+] QUALIFIED (${ev.score}%): '${ev.title}' at ${ev.company}`;
      case 'tier2_skipped':
        return `[-] Skipped (${ev.score ?? 0}%): '${ev.title}' at ${ev.company}`;
      case 'rate_limit_wait':
        return `[Groq 429] ${ev.workerId} taking ${ev.waitSeconds ?? 10}s break at water cooler`;
      case 'db_sync':
        return `[MongoDB Sync] ${ev.count ?? 0} new jobs inserted, ${ev.meta?.updated ?? 0} refreshed`;
      case 'auto_apply_start':
        return `[Outreach Bot] Parsing JD & resolving HR contact for '${ev.title}'`;
      case 'auto_apply_sent':
        return `[SUCCESS] Auto-Apply email sent to ${ev.message}`;
      case 'auto_apply_done':
        return `Saved '${ev.title}' (${ev.message || 'Enriched'})`;
      case 'finished':
        return `Complete — Raw: ${ev.meta?.raw ?? this.playbackCounts.rawScraped} | Qualified: ${ev.meta?.qualified ?? this.playbackCounts.qualified} | Saved: ${ev.meta?.inserted ?? this.playbackCounts.inserted}`;
      default:
        return ev.message || ev.action;
    }
  }

  private applyEvent(ev: PipelineWorkerEvent, now: number) {
    this.activeStage = (ev.stage as PipelineStage) || this.activeStage;
    this.updateCountsForEvent(ev);
    this.playbackTicker = this.formatEventTicker(ev);

    if (ev.action === 'finished') {
      this.pipelineStatus = 'Success';
      for (const w of this.workers.values()) {
        w.waypointQueue = [];
        w.carrying = null;
        w.state = 'idle';
        this.moveWorkerTo(w, w.idleStationId);
      }
      const coord = this.workers.get('sync-coord');
      if (coord) {
        coord.bubbleText = `${this.playbackCounts.qualified} qualified!`;
        coord.bubbleTone = 'success';
        coord.bubbleTimer = 6;
      }
      return;
    }

    const w = this.resolveTargetWorker(ev);
    if (!w) return;

    switch (ev.action) {
      case 'started': {
        w.state = 'working';
        w.carrying = null;
        w.currentTask = 'Loading resume & search config';
        w.bubbleText = 'Loaded CV';
        w.bubbleTone = 'info';
        w.bubbleTimer = 2.5;
        this.moveWorkerTo(w, 'cv_cabinet');
        break;
      }
      case 'scrape_start': {
        const prov = ev.provider || 'linkedin';
        const stationId = SOURCE_STATIONS[prov] || 'desk_linkedin';
        w.workStationId = stationId;
        w.provider = prov;
        w.waypointQueue = [];
        w.carrying = null;
        w.state = 'working';
        w.currentTask = `Scraping ${PROVIDER_LABELS[prov] || prov} booth`;
        w.bubbleText = `-> ${PROVIDER_LABELS[prov] || prov}`;
        w.bubbleTone = 'info';
        w.bubbleTimer = 3;
        this.moveWorkerTo(w, stationId);
        break;
      }
      case 'scrape_progress': {
        w.state = 'working';
        w.currentTask = ev.title ? `${ev.title} @ ${ev.company || ''}` : 'Scraping job cards';
        w.bubbleText = ev.company ? ev.company.slice(0, 14) : 'Scraping...';
        w.bubbleTone = 'info';
        w.bubbleTimer = 2.2;
        break;
      }
      case 'scrape_done': {
        const prov = ev.provider || w.provider || 'linkedin';
        w.state = 'working';
        w.carrying = 'papers';
        w.currentTask = `Carrying ${ev.count ?? 0} ${PROVIDER_LABELS[prov] || prov} jobs -> Raw Tray`;
        w.bubbleText = `+${ev.count ?? 0} -> Tray`;
        w.bubbleTone = 'success';
        w.bubbleTimer = 3.2;
        this.spawnBadge(w.x, w.y - 20, `+${ev.count ?? 0} raw`, '#38bdf8');
        // Physically carry papers from source booth to central Raw Tray / Copier
        this.moveWorkerTo(w, 'copier');
        w.waypointQueue = [
          { stationId: 'desk_tier1', carrying: null, bubbleText: 'To T1 Filter', bubbleTone: 'info', poseAfter: 'working' },
        ];
        break;
      }
      case 'scrape_error':
      case 'auth_required': {
        const prov = ev.provider || w.provider || '';
        if (prov) this.stationAlerts.set(prov, ev.action === 'auth_required' ? 'Auth' : 'Err');
        w.state = 'alert';
        w.carrying = null;
        w.bubbleText = ev.action === 'auth_required' ? 'Auth needed!' : '403 / Err';
        w.bubbleTone = 'error';
        w.bubbleTimer = 3.2;
        w.currentTask = ev.message || 'Source error';
        this.spawnBadge(w.x, w.y - 20, 'Blocked ✗', '#f43f5e');
        break;
      }
      case 'tier1_done': {
        w.state = 'working';
        w.carrying = 'papers';
        w.currentTask = `Filtered ${ev.meta?.total ?? ''} -> ${ev.count ?? 0} passed`;
        w.bubbleText = `T1: ${ev.count ?? 0} ok`;
        w.bubbleTone = 'info';
        w.bubbleTimer = 3.5;
        this.moveWorkerTo(w, 'desk_tier1');
        this.spawnBadge(w.x, w.y - 20, `Pass ${ev.count ?? 0}`, '#22d3ee');
        if (Number(ev.meta?.rejected) > 0) {
          this.spawnBadge(w.x + 22, w.y - 10, `-${ev.meta?.rejected} bin`, '#94a3b8');
        }
        // Also walk collector-bot back toward AI pods handoff
        const collector = this.workers.get('collector-bot');
        if (collector) {
          collector.carrying = null;
          collector.bubbleText = 'Scrapes done';
          collector.bubbleTone = 'success';
          collector.bubbleTimer = 2.5;
          this.moveWorkerTo(collector, collector.idleStationId);
          collector.state = 'idle';
        }
        break;
      }
      case 'tier2_start': {
        for (const bot of this.workers.values()) {
          if (bot.id.startsWith('llm-')) {
            bot.state = 'working';
            bot.currentTask = 'Starting Tier 2 AI scoring';
            this.moveWorkerTo(bot, bot.workStationId);
          }
        }
        break;
      }
      case 'tier2_eval_start': {
        if (w.rateLimitUntil <= now) {
          this.moveWorkerTo(w, w.workStationId);
          w.state = 'working';
        }
        w.carrying = 'papers';
        w.currentTask = ev.title ? `Scoring: ${ev.title}` : 'Scoring JD...';
        w.bubbleText = 'Scoring...';
        w.bubbleTone = 'info';
        w.bubbleTimer = 2.2;
        break;
      }
      case 'rate_limit_wait': {
        const secs = ev.waitSeconds || 10;
        w.rateLimitUntil = now + (this.playbackMode !== 'live' ? 2400 : secs * 1000);
        w.waypointQueue = [];
        this.moveWorkerTo(w, w.breakStationId);
        w.state = 'coffee_break';
        w.carrying = null;
        w.currentTask = `Groq 429 rate limit (${secs}s) -> Water cooler`;
        w.bubbleText = `429: ${Math.round(secs)}s`;
        w.bubbleTone = 'warn';
        w.bubbleTimer = this.playbackMode !== 'live' ? 2.5 : Math.max(3, secs);
        break;
      }
      case 'tier2_qualified': {
        w.rateLimitUntil = 0;
        this.moveWorkerTo(w, w.workStationId);
        w.state = 'working';
        w.carrying = 'papers';
        w.currentTask = `Qualified (${ev.score ?? ''}%): ${ev.title || ''}`;
        w.bubbleText = `${ev.score ?? ''}% ✓`;
        w.bubbleTone = 'success';
        w.bubbleTimer = 2.8;
        this.spawnBadge(w.x, w.y - 22, `+${ev.score ?? ''}% ✓`, '#34d399');
        break;
      }
      case 'tier2_skipped': {
        w.rateLimitUntil = 0;
        this.moveWorkerTo(w, w.workStationId);
        w.state = 'working';
        w.carrying = null;
        w.currentTask = `Skipped (${ev.score ?? 0}%): ${ev.title || ''}`;
        w.bubbleText = `${ev.score ?? 0}% ✗`;
        w.bubbleTone = 'info';
        w.bubbleTimer = 1.8;
        this.spawnBadge(w.x, w.y - 22, `${ev.score ?? 0}%`, '#94a3b8');
        break;
      }
      case 'tier2_unscored': {
        w.state = 'alert';
        w.bubbleText = 'LLM err';
        w.bubbleTone = 'warn';
        w.bubbleTimer = 3;
        break;
      }
      case 'db_sync': {
        // Carry qualified packets from AI pods into the Middle Room DB Sync Table
        w.state = 'working';
        w.carrying = 'papers';
        w.currentTask = `Saving ${ev.count ?? 0} new jobs to MongoDB`;
        w.bubbleText = `Sync +${ev.count ?? 0}`;
        w.bubbleTone = 'success';
        w.bubbleTimer = 4;
        this.placeAtStation(w, 'copier');
        this.moveWorkerTo(w, 'conf_north');
        this.spawnBadge(w.x, w.y - 22, `DB +${ev.count ?? 0}`, '#818cf8');
        // Send LLM analysts & Tier 1 clerk back to lounge once Tier 2 ends
        for (const bot of this.workers.values()) {
          if (bot.id.startsWith('llm-') || bot.id === 'tier1-clerk') {
            bot.carrying = null;
            bot.state = 'idle';
            this.moveWorkerTo(bot, bot.idleStationId);
          }
        }
        break;
      }
      case 'auto_apply_start': {
        w.state = 'working';
        w.carrying = 'envelope';
        w.currentTask = `Parsing JD & HR email: ${ev.title || ''}`;
        w.bubbleText = 'JD -> HR...';
        w.bubbleTone = 'info';
        w.bubbleTimer = 3;
        // Walk from DB Sync Table to Outreach Dispatch Desk
        if (w.col !== STATIONS.dispatch_desk.col || w.row !== STATIONS.dispatch_desk.row) {
          this.moveWorkerTo(w, 'conf_east');
          w.waypointQueue = [
            { stationId: 'dispatch_desk', carrying: 'envelope', bubbleText: 'Drafting...', bubbleTone: 'info', poseAfter: 'working' },
          ];
        }
        break;
      }
      case 'auto_apply_sent': {
        this.moveWorkerTo(w, 'dispatch_desk');
        w.state = 'working';
        w.carrying = null;
        w.currentTask = `Sent outreach to ${ev.message || 'HR'}`;
        w.bubbleText = 'Email sent!';
        w.bubbleTone = 'success';
        w.bubbleTimer = 3.5;
        this.envelopes.push({ x: w.x, y: w.y - 14, vx: 42, vy: -26, life: 1.5 });
        this.spawnBadge(w.x, w.y - 24, 'Sent ✉', '#fbbf24');
        break;
      }
      case 'auto_apply_done': {
        w.carrying = null;
        w.currentTask = ev.message || 'Saved to DB';
        w.bubbleText = 'Saved';
        w.bubbleTone = 'info';
        w.bubbleTimer = 2;
        break;
      }
    }
  }

  private spawnWorker(cfg: {
    id: string;
    initials: string;
    label: string;
    role: string;
    provider?: string;
    workStationId: string;
    idleStationId: string;
    breakStationId: string;
  }) {
    const station = STATIONS[cfg.idleStationId] || STATIONS.park_bench_1;
    const pos = tileToPixel(station.col, station.row);
    const palette = WORKER_PALETTES[cfg.id] || WORKER_PALETTES['llm-1'];
    this.workers.set(cfg.id, {
      ...cfg,
      palette,
      col: station.col,
      row: station.row,
      x: pos.x,
      y: pos.y,
      path: [],
      waypointQueue: [],
      facing: station.facing,
      pose: 'idle',
      state: 'idle',
      carrying: null,
      bubbleText: null,
      bubbleTone: 'info',
      bubbleTimer: 0,
      currentTask: null,
      animClock: Math.random() * 10,
      rateLimitUntil: 0,
    });
  }

  private placeAtStation(w: OfficeWorker, stationId: string) {
    const st = STATIONS[stationId];
    if (!st) return;
    const pos = tileToPixel(st.col, st.row);
    w.col = st.col;
    w.row = st.row;
    w.x = pos.x;
    w.y = pos.y;
    w.facing = st.facing;
    w.path = [];
  }

  private moveWorkerTo(w: OfficeWorker, stationId: string) {
    const target = STATIONS[stationId];
    if (!target) return;
    if (w.col === target.col && w.row === target.row && w.path.length === 0) {
      w.facing = target.facing;
      return;
    }
    const lastInPath = w.path[w.path.length - 1];
    if (lastInPath && lastInPath.col === target.col && lastInPath.row === target.row) return;
    w.path = findPath({ col: w.col, row: w.row }, { col: target.col, row: target.row });
  }

  private spawnBadge(x: number, y: number, text: string, color: string) {
    this.badges.push({ x, y, vy: -14, text, color, life: 1.6, maxLife: 1.6 });
  }

  public update(dtSeconds: number) {
    const dt = Math.min(0.1, dtSeconds) * this.speedMultiplier;
    this.envClock += dt;
    const walkSpeed = 62; // px / sec across campus avenues
    const now = performance.now();

    // 1. Advance Replay or Simulated E2E playback
    if (this.playbackMode !== 'live') {
      this.playbackTimer -= dt;
      if (this.playbackTimer <= 0) {
        if (this.playbackIndex < this.playbackEvents.length) {
          const ev = this.playbackEvents[this.playbackIndex];
          this.playbackIndex += 1;
          this.applyEvent(ev, now);
          this.emitPlaybackProgress(true);
          // Pace events so the bot visibly reaches source booths, drops papers, scores, and dispatches
          if (ev.action === 'started') this.playbackTimer = 1.2;
          else if (ev.action === 'scrape_start') this.playbackTimer = 1.6;
          else if (ev.action === 'scrape_done') this.playbackTimer = 1.8;
          else if (ev.action === 'tier1_done') this.playbackTimer = 1.6;
          else if (ev.action === 'rate_limit_wait') this.playbackTimer = 1.8;
          else if (ev.action === 'db_sync') this.playbackTimer = 2.0;
          else if (ev.action === 'auto_apply_start') this.playbackTimer = 1.4;
          else if (ev.action === 'auto_apply_sent') this.playbackTimer = 1.2;
          else if (ev.action === 'tier2_eval_start') this.playbackTimer = 0.35;
          else this.playbackTimer = 0.65;
        } else {
          this.stopPlayback();
        }
      }
    }

    // 2. Drain live event queue
    if (this.playbackMode === 'live' && this.eventQueue.length > 0) {
      this.queueDrainTimer -= dt;
      if (this.queueDrainTimer <= 0) {
        const nextEv = this.eventQueue.shift()!;
        this.applyEvent(nextEv, now);
        this.queueDrainTimer = this.eventQueue.length > 6 ? 0.16 : 0.35;
      }
    }

    // 3. Update workers along deterministic paths & waypoint queues (zero random wandering)
    for (const w of this.workers.values()) {
      w.animClock += dt;
      if (w.bubbleTimer > 0) {
        w.bubbleTimer = Math.max(0, w.bubbleTimer - dt);
        if (w.bubbleTimer === 0 && w.state !== 'alert') {
          w.bubbleText = null;
        }
      }

      if (w.path.length > 0) {
        const nextTile = w.path[0];
        const targetPx = tileToPixel(nextTile.col, nextTile.row);
        const dx = targetPx.x - w.x;
        const dy = targetPx.y - w.y;
        const dist = Math.hypot(dx, dy);

        if (Math.abs(dx) > Math.abs(dy)) {
          w.facing = dx >= 0 ? 'right' : 'left';
        } else if (Math.abs(dy) > 0.5) {
          w.facing = dy >= 0 ? 'down' : 'up';
        }

        const step = walkSpeed * dt;
        if (dist <= step) {
          w.x = targetPx.x;
          w.y = targetPx.y;
          w.col = nextTile.col;
          w.row = nextTile.row;
          w.path.shift();
          if (w.path.length === 0) {
            const st = Object.values(STATIONS).find((s) => s.col === w.col && s.row === w.row);
            if (st) w.facing = st.facing;
            // Pop next chained waypoint if present (e.g. Raw Tray -> Tier 1 Filter)
            if (w.waypointQueue.length > 0) {
              const wp = w.waypointQueue.shift()!;
              if (wp.carrying !== undefined) w.carrying = wp.carrying;
              if (wp.bubbleText !== undefined) {
                w.bubbleText = wp.bubbleText;
                w.bubbleTone = wp.bubbleTone || 'info';
                w.bubbleTimer = 2.5;
              }
              if (wp.poseAfter) w.state = wp.poseAfter;
              this.moveWorkerTo(w, wp.stationId);
            }
          }
        } else {
          w.x += (dx / dist) * step;
          w.y += (dy / dist) * step;
        }
        w.pose = Math.floor(w.animClock * 7) % 2 === 0 ? 'walk1' : 'walk2';
      } else {
        if (w.state === 'working') {
          w.pose = w.workStationId === 'copier' ? 'idle' : 'sit';
        } else if (w.state === 'coffee_break') {
          w.pose = 'coffee';
        } else if (w.state === 'alert') {
          w.pose = Math.floor(w.animClock * 3) % 2 === 0 ? 'alert' : 'idle';
        } else {
          w.pose = 'idle';
        }
      }
    }

    // 4. Floating badges & envelopes
    for (let i = this.badges.length - 1; i >= 0; i--) {
      const b = this.badges[i];
      b.y += b.vy * dt;
      b.life -= dt;
      if (b.life <= 0) this.badges.splice(i, 1);
    }

    for (let i = this.envelopes.length - 1; i >= 0; i--) {
      const e = this.envelopes[i];
      e.x += e.vx * dt;
      e.y += e.vy * dt;
      e.life -= dt;
      if (e.life <= 0) this.envelopes.splice(i, 1);
    }

    void this.pipelineStatus;
  }

  public render(ctx: CanvasRenderingContext2D) {
    // Pass 1: Crisp 2x pixel-art terrain, buildings, props, and workers
    ctx.setTransform(RENDER_SCALE, 0, 0, RENDER_SCALE, 0, 0);
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(this.bgCanvas, 0, 0);

    // Subtle ambient town life: pond water shimmer & DB Vault server LEDs
    const shimmerPhase = Math.floor(this.envClock * 2.5) % 4;
    ctx.fillStyle = '#bfdbfe';
    ctx.fillRect((2 + (shimmerPhase % 2)) * TILE_SIZE + 5, 16 * TILE_SIZE + 8, 5, 1);
    ctx.fillRect((3 - (shimmerPhase % 2)) * TILE_SIZE + 4, 17 * TILE_SIZE + 10, 6, 1);
    ctx.fillStyle = shimmerPhase % 2 === 0 ? '#34d399' : '#38bdf8';
    ctx.fillRect(41 * TILE_SIZE + 2, 3 * TILE_SIZE + 5, 2, 2);
    ctx.fillRect(41 * TILE_SIZE + 2, 6 * TILE_SIZE + 5, 2, 2);

    // Light up workstation monitors when actively worked on
    for (const w of this.workers.values()) {
      if (w.state === 'working' && w.path.length === 0) {
        const st = STATIONS[w.workStationId];
        if (st?.deskPixel) {
          const pulse = Math.floor(w.animClock * 4) % 2 === 0;
          drawWorkstationDesk(ctx, st.deskPixel.x, st.deskPixel.y, st.deskPixel.color, pulse);
        }
      }
    }

    // Draw small error dots on source desks that hit 403/Auth error
    for (const [prov] of this.stationAlerts.entries()) {
      const stId = SOURCE_STATIONS[prov];
      const st = stId ? STATIONS[stId] : undefined;
      if (st?.deskPixel) {
        ctx.fillStyle = '#f43f5e';
        ctx.fillRect(st.deskPixel.x + 27, st.deskPixel.y - 8, 5, 5);
      }
    }

    // Y-sorted workers
    const sorted = Array.from(this.workers.values()).sort((a, b) => a.y - b.y);
    for (const w of sorted) {
      const isSelected = w.id === this.selectedWorkerId || w.id === this.hoveredWorkerId;
      const animTick = Math.floor(w.animClock * 4);
      drawWorkerSprite(ctx, w.x, w.y, w.palette, w.facing, w.pose, w.carrying, isSelected, animTick);
    }

    // Flying envelopes
    for (const e of this.envelopes) {
      const ex = Math.round(e.x);
      const ey = Math.round(e.y);
      ctx.fillStyle = '#fef08a';
      ctx.fillRect(ex, ey, 8, 5);
      ctx.fillStyle = '#d97706';
      ctx.fillRect(ex + 1, ey + 1, 6, 1);
    }

    // Pass 2: Native 2x (1408x768) razor-sharp signs, zone plates, speech bubbles & badges
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.imageSmoothingEnabled = true;

    drawCampusLabels(ctx);

    if (this.showSpeechBubbles) {
      for (const w of sorted) {
        if (w.bubbleText) {
          drawSmallvilleBubble(ctx, w.x, w.y - 23, w.initials, w.bubbleText, w.bubbleTone);
        } else if (w.state === 'idle' && w.id === 'collector-bot' && this.pipelineStatus === 'Idle') {
          drawSmallvilleBubble(ctx, w.x, w.y - 23, w.initials, 'Ready', 'info');
        }
      }
    }

    for (const b of this.badges) {
      ctx.save();
      ctx.globalAlpha = Math.max(0, Math.min(1, b.life / b.maxLife));
      ctx.font = 'bold 15px ui-monospace, SFMono-Regular, Menlo, monospace';
      ctx.textAlign = 'center';
      const bx = Math.round(b.x * RENDER_SCALE);
      const by = Math.round(b.y * RENDER_SCALE);
      ctx.fillStyle = '#090d16';
      ctx.fillText(b.text, bx + 2, by + 2);
      ctx.fillStyle = b.color;
      ctx.fillText(b.text, bx, by);
      ctx.restore();
    }

    if (this.hoveredWorkerId || this.selectedWorkerId) {
      const target = this.workers.get(this.hoveredWorkerId || this.selectedWorkerId || '');
      if (target) {
        ctx.font = 'bold 13px ui-sans-serif, system-ui, -apple-system, sans-serif';
        ctx.textAlign = 'center';
        const tx = Math.round(target.x * RENDER_SCALE);
        const ty = Math.round(target.y * RENDER_SCALE);
        const textW = ctx.measureText(target.label).width + 16;
        ctx.fillStyle = 'rgba(15, 23, 42, 0.94)';
        ctx.fillRect(Math.round(tx - textW / 2), ty + 8, Math.round(textW), 22);
        ctx.fillStyle = '#f8fafc';
        ctx.fillText(target.label, tx, ty + 23);
      }
    }

    void BACKING_WIDTH;
    void BACKING_HEIGHT;
    void CANVAS_WIDTH;
    void CANVAS_HEIGHT;
  }
}
