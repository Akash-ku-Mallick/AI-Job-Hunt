import type { PipelineStage, PipelineWorkerEvent } from './types';

export interface PipelineCounts {
  rawScraped: number;
  tier1Passed: number;
  tier1Rejected: number;
  qualified: number;
  skipped: number;
  unscored: number;
  inserted: number;
  refreshed: number;
  emailsSent: number;
  enriched: number;
}

export interface WorkerSignal {
  workerId: string;
  stage: PipelineStage | string;
  action: string;
  provider?: string;
  title?: string;
  company?: string;
  score?: number;
  count?: number;
  waitSeconds?: number;
  message?: string;
  seq: number;
  ts: number;
}

export interface PipelineTelemetryState {
  stage: PipelineStage;
  counts: PipelineCounts;
  activeProviders: string[];
  configuredWorkers: number;
  autoApplyEnabled: boolean;
  latestLine: string;
  workerSignals: Record<string, WorkerSignal>;
  allEvents: PipelineWorkerEvent[];
  recentEvents: PipelineWorkerEvent[];
  authRequiredProviders: string[];
}

const PROVIDER_NAME_MAP: Record<string, string> = {
  linkedin: 'linkedin',
  'linkedin jobs': 'linkedin',
  indeed: 'indeed',
  'indeed jobs': 'indeed',
  hirist: 'hirist',
  'hirist.tech': 'hirist',
  naukri: 'naukri',
  'naukri.com': 'naukri',
  wellfound: 'wellfound',
  greenhouse: 'greenhouse',
  mygreenhouse: 'greenhouse',
};

function normalizeProvider(raw?: string): string | undefined {
  if (!raw) return undefined;
  const cleaned = raw.trim().toLowerCase();
  if (PROVIDER_NAME_MAP[cleaned]) return PROVIDER_NAME_MAP[cleaned];
  for (const key of Object.keys(PROVIDER_NAME_MAP)) {
    if (cleaned.includes(key)) return PROVIDER_NAME_MAP[key];
  }
  return cleaned;
}

/**
 * Fallback/replay parser: extracts structured PipelineWorkerEvent[] from raw .pipeline.log lines.
 */
export function parseLogTextToEvents(logs: string): PipelineWorkerEvent[] {
  if (!logs) return [];
  const lines = logs.split(/\r?\n/);
  const events: PipelineWorkerEvent[] = [];
  let seq = 0;
  let currentProvider: string | undefined;
  let llmCursor = 0;
  let workerCount = 3;

  const push = (partial: Omit<PipelineWorkerEvent, 'ts' | 'seq'>) => {
    seq += 1;
    events.push({
      ts: seq,
      seq,
      ...partial,
    });
  };

  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line) continue;

    // Header line: Target Sources: ['linkedin', ...] | Auto-Apply: True | Workers: 3
    const headerMatch = line.match(/Target Sources:\s*(\[[^\]]*\])\s*\|\s*Auto-Apply:\s*(True|False)\s*\|\s*Workers:\s*(\d+)/i);
    if (headerMatch) {
      workerCount = Math.max(1, parseInt(headerMatch[3], 10) || 3);
      push({
        stage: 'init',
        action: 'started',
        meta: {
          autoApply: headerMatch[2].toLowerCase() === 'true',
          workers: workerCount,
        },
      });
      continue;
    }

    // Running Scraper: LinkedIn Jobs ...
    const scraperMatch = line.match(/^>>>\s*Running Scraper:\s*([^(]+)/i);
    if (scraperMatch) {
      currentProvider = normalizeProvider(scraperMatch[1]);
      push({
        stage: 'scraping',
        action: 'scrape_start',
        workerId: currentProvider ? `scraper-${currentProvider}` : 'scraper-main',
        provider: currentProvider,
      });
      continue;
    }

    // Scraped item: -> [Indeed] Scraped: Title at Company
    const scrapedItemMatch = line.match(/^->\s*\[([^:\]]+)[^\]]*\]\s*Scraped:\s*(.+?)\s+at\s+(.+?)(?:\s*\(Canonical:.*\))?$/i);
    if (scrapedItemMatch) {
      const prov = normalizeProvider(scrapedItemMatch[1]) || currentProvider;
      push({
        stage: 'scraping',
        action: 'scrape_progress',
        workerId: prov ? `scraper-${prov}` : 'scraper-main',
        provider: prov,
        title: scrapedItemMatch[2].trim(),
        company: scrapedItemMatch[3].trim(),
      });
      continue;
    }

    // Extracted N raw jobs from <Provider>.
    const extractedMatch = line.match(/^Extracted\s+(\d+)\s+raw jobs from\s+(.+?)\.?$/i);
    if (extractedMatch) {
      const prov = normalizeProvider(extractedMatch[2]) || currentProvider;
      push({
        stage: 'scraping',
        action: 'scrape_done',
        workerId: prov ? `scraper-${prov}` : 'scraper-main',
        provider: prov,
        count: parseInt(extractedMatch[1], 10) || 0,
      });
      continue;
    }

    // [AUTH_REQUIRED] provider: msg
    const authMatch = line.match(/^\[AUTH_REQUIRED\]\s*([^:]+):\s*(.+)$/i);
    if (authMatch) {
      const prov = normalizeProvider(authMatch[1]);
      push({
        stage: 'scraping',
        action: 'auth_required',
        workerId: prov ? `scraper-${prov}` : 'scraper-main',
        provider: prov,
        message: authMatch[2].trim(),
      });
      continue;
    }

    // [SCRAPE_ERROR] provider: msg
    const scrapeErrMatch = line.match(/^\[SCRAPE_ERROR\]\s*([^:]+):\s*(.+)$/i);
    if (scrapeErrMatch) {
      const prov = normalizeProvider(scrapeErrMatch[1]);
      push({
        stage: 'scraping',
        action: 'scrape_error',
        workerId: prov ? `scraper-${prov}` : 'scraper-main',
        provider: prov,
        message: scrapeErrMatch[2].trim(),
      });
      continue;
    }

    // [FastFilter Tier 1] Total input: X | Passed: Y | Filtered out: Z
    const t1Match = line.match(/^\[FastFilter Tier 1\]\s*Total input:\s*(\d+)\s*\|\s*Passed:\s*(\d+)\s*\|\s*Filtered out:\s*(\d+)/i);
    if (t1Match) {
      push({
        stage: 'tier1',
        action: 'tier1_done',
        workerId: 'tier1-clerk',
        count: parseInt(t1Match[2], 10) || 0,
        meta: {
          total: parseInt(t1Match[1], 10) || 0,
          passed: parseInt(t1Match[2], 10) || 0,
          rejected: parseInt(t1Match[3], 10) || 0,
        },
      });
      continue;
    }

    // [FastFilter Tier 2] Evaluating N candidate jobs
    const t2StartMatch = line.match(/^\[FastFilter Tier 2\]\s*Evaluating\s+(\d+)\s+candidate jobs/i);
    if (t2StartMatch) {
      push({
        stage: 'tier2',
        action: 'tier2_start',
        count: parseInt(t2StartMatch[1], 10) || 0,
      });
      continue;
    }

    // [Groq Cloud] All models rate limited. Waiting 15s...
    const rateMatch = line.match(/^\[Groq Cloud\]\s*All models rate limited\.\s*Waiting\s*(\d+)s/i);
    if (rateMatch) {
      llmCursor = (llmCursor % workerCount) + 1;
      push({
        stage: 'tier2',
        action: 'rate_limit_wait',
        workerId: `llm-${llmCursor}`,
        waitSeconds: parseInt(rateMatch[1], 10) || 5,
      });
      continue;
    }

    // [+] QUALIFIED: 'Title' at 'Company' - Score: 85%
    const qualMatch = line.match(/^\[\+\]\s*QUALIFIED:\s*'(.+?)'\s+at\s+'(.+?)'\s*-\s*Score:\s*([\d.]+)%/i);
    if (qualMatch) {
      llmCursor = (llmCursor % workerCount) + 1;
      push({
        stage: 'tier2',
        action: 'tier2_qualified',
        workerId: `llm-${llmCursor}`,
        title: qualMatch[1],
        company: qualMatch[2],
        score: parseFloat(qualMatch[3]),
      });
      continue;
    }

    // [-] Skipped: 'Title' at 'Company' - Score: 20%
    const skipMatch = line.match(/^\[-\]\s*Skipped:\s*'(.+?)'\s+at\s+'(.+?)'\s*-\s*Score:\s*([\d.]+)%/i);
    if (skipMatch) {
      llmCursor = (llmCursor % workerCount) + 1;
      push({
        stage: 'tier2',
        action: 'tier2_skipped',
        workerId: `llm-${llmCursor}`,
        title: skipMatch[1],
        company: skipMatch[2],
        score: parseFloat(skipMatch[3]),
      });
      continue;
    }

    // [!] UNSCORED: 'Title' at 'Company' - ...
    const unscoredMatch = line.match(/^\[!\]\s*UNSCORED:\s*'(.+?)'\s+at\s+'(.+?)'\s*-\s*(.+)$/i);
    if (unscoredMatch) {
      llmCursor = (llmCursor % workerCount) + 1;
      push({
        stage: 'tier2',
        action: 'tier2_unscored',
        workerId: `llm-${llmCursor}`,
        title: unscoredMatch[1],
        company: unscoredMatch[2],
        message: unscoredMatch[3],
      });
      continue;
    }

    // [MongoDB Sync] 15 new jobs inserted (deduplicated), 16 existing jobs refreshed.
    const syncMatch = line.match(/^\[MongoDB Sync\]\s*(\d+)\s+new jobs inserted.*?,\s*(\d+)\s+existing jobs refreshed/i);
    if (syncMatch) {
      push({
        stage: 'sync',
        action: 'db_sync',
        workerId: 'sync-coord',
        count: parseInt(syncMatch[1], 10) || 0,
        meta: {
          inserted: parseInt(syncMatch[1], 10) || 0,
          updated: parseInt(syncMatch[2], 10) || 0,
        },
      });
      continue;
    }

    // [Auto-Apply Engine] Processing newly scraped job: 'Title' at Company...
    const aaStartMatch = line.match(/^\[Auto-Apply Engine\]\s*Processing newly scraped job:\s*'(.+?)'\s+at\s+(.+?)\.\.\.$/i);
    if (aaStartMatch) {
      push({
        stage: 'auto_apply',
        action: 'auto_apply_start',
        workerId: 'auto-apply',
        title: aaStartMatch[1],
        company: aaStartMatch[2],
      });
      continue;
    }

    // -> [SUCCESS] Auto-Apply email sent to ...!
    const aaSentMatch = line.match(/^->\s*\[SUCCESS\]\s*Auto-Apply email sent to\s+([^!]+)/i);
    if (aaSentMatch) {
      push({
        stage: 'auto_apply',
        action: 'auto_apply_sent',
        workerId: 'auto-apply',
        message: aaSentMatch[1].trim(),
      });
      continue;
    }

    // -> Enriched (No Email). Saved to database.
    if (/^->\s*(?:Enriched \(No Email\)|Pending Outreach)/i.test(line)) {
      push({
        stage: 'auto_apply',
        action: 'auto_apply_done',
        workerId: 'auto-apply',
        message: line.replace(/^->\s*/, ''),
      });
      continue;
    }

    // Raw Scraped: 130 | Qualified: 31 | Newly Inserted: 15
    const completeMatch = line.match(/^Raw Scraped:\s*(\d+)\s*\|\s*Qualified:\s*(\d+)\s*\|\s*Newly Inserted:\s*(\d+)/i);
    if (completeMatch) {
      push({
        stage: 'complete',
        action: 'finished',
        meta: {
          raw: parseInt(completeMatch[1], 10) || 0,
          qualified: parseInt(completeMatch[2], 10) || 0,
          inserted: parseInt(completeMatch[3], 10) || 0,
        },
      });
    }
  }

  return events;
}

function getLatestLogLine(logs: string): string {
  if (!logs) return '';
  const lines = logs.split(/\r?\n/);
  for (let i = lines.length - 1; i >= 0; i--) {
    const t = lines[i].trim();
    if (t && !/^=+$/.test(t)) return t;
  }
  return '';
}

export function buildPipelineTelemetryState(params: {
  status: string;
  logs: string;
  events?: PipelineWorkerEvent[];
  sources?: string[];
  authRequired?: string[];
  autoApply?: boolean;
}): PipelineTelemetryState {
  const { status, logs, events, sources = [], authRequired = [], autoApply = false } = params;
  const resolvedEvents = events && events.length > 0 ? events : parseLogTextToEvents(logs);

  const counts: PipelineCounts = {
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

  let stage: PipelineStage = 'idle';
  let configuredWorkers = 3;
  let autoApplyEnabled = autoApply;
  const activeSet = new Set<string>(sources.map((s) => s.toLowerCase()));
  const authSet = new Set<string>(authRequired.map((s) => s.toLowerCase()));
  const workerSignals: Record<string, WorkerSignal> = {};

  for (const ev of resolvedEvents) {
    if (ev.provider) activeSet.add(ev.provider.toLowerCase());

    if (ev.action === 'started') {
      stage = 'init';
      const meta = ev.meta || {};
      if (typeof meta.workers === 'number') configuredWorkers = Math.max(1, meta.workers);
      if (typeof meta.autoApply === 'boolean') autoApplyEnabled = meta.autoApply;
      if (Array.isArray(meta.sources)) {
        meta.sources.forEach((s) => activeSet.add(String(s).toLowerCase()));
      }
    } else if (ev.action === 'scrape_start') {
      stage = 'scraping';
    } else if (ev.action === 'scrape_done') {
      stage = 'scraping';
      counts.rawScraped += ev.count || 0;
    } else if (ev.action === 'auth_required' && ev.provider) {
      authSet.add(ev.provider.toLowerCase());
    } else if (ev.action === 'tier1_done') {
      stage = 'tier1';
      const meta = ev.meta || {};
      counts.tier1Passed += Number(meta.passed ?? ev.count ?? 0);
      counts.tier1Rejected += Number(meta.rejected ?? 0);
    } else if (ev.action === 'tier2_start' || ev.action === 'tier2_eval_start' || ev.action === 'rate_limit_wait') {
      stage = 'tier2';
    } else if (ev.action === 'tier2_qualified') {
      stage = 'tier2';
      counts.qualified += 1;
    } else if (ev.action === 'tier2_skipped') {
      stage = 'tier2';
      counts.skipped += 1;
    } else if (ev.action === 'tier2_unscored') {
      stage = 'tier2';
      counts.unscored += 1;
    } else if (ev.action === 'db_sync') {
      stage = 'sync';
      const meta = ev.meta || {};
      counts.inserted = Number(meta.inserted ?? ev.count ?? counts.inserted);
      counts.refreshed = Number(meta.updated ?? counts.refreshed);
    } else if (ev.action === 'auto_apply_start') {
      stage = 'auto_apply';
      autoApplyEnabled = true;
    } else if (ev.action === 'auto_apply_sent') {
      stage = 'auto_apply';
      counts.emailsSent += 1;
    } else if (ev.action === 'auto_apply_done') {
      stage = 'auto_apply';
      counts.enriched += 1;
    } else if (ev.action === 'finished') {
      stage = 'complete';
      const meta = ev.meta || {};
      if (typeof meta.raw === 'number') counts.rawScraped = meta.raw;
      if (typeof meta.qualified === 'number') counts.qualified = meta.qualified;
      if (typeof meta.inserted === 'number') counts.inserted = meta.inserted;
    }

    if (ev.workerId) {
      workerSignals[ev.workerId] = {
        workerId: ev.workerId,
        stage: ev.stage,
        action: ev.action,
        provider: ev.provider,
        title: ev.title,
        company: ev.company,
        score: ev.score,
        count: ev.count,
        waitSeconds: ev.waitSeconds,
        message: ev.message,
        seq: ev.seq,
        ts: ev.ts,
      };
    }
  }

  if (status === 'Paused') {
    stage = 'paused';
  } else if (status === 'Failed') {
    stage = 'failed';
  } else if (status === 'Success') {
    stage = 'complete';
  } else if (status === 'Idle' && resolvedEvents.length === 0) {
    stage = 'idle';
  }

  return {
    stage,
    counts,
    activeProviders: Array.from(activeSet),
    configuredWorkers,
    autoApplyEnabled,
    latestLine: getLatestLogLine(logs),
    workerSignals,
    allEvents: resolvedEvents,
    recentEvents: resolvedEvents.slice(-15),
    authRequiredProviders: Array.from(authSet),
  };
}
