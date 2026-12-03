export type PipelineStage =
  | 'idle'
  | 'init'
  | 'scraping'
  | 'tier1'
  | 'tier2'
  | 'sync'
  | 'auto_apply'
  | 'complete'
  | 'paused'
  | 'failed';

export type PipelineEventAction =
  | 'started'
  | 'scrape_start'
  | 'scrape_progress'
  | 'scrape_done'
  | 'auth_required'
  | 'scrape_error'
  | 'tier1_done'
  | 'tier2_start'
  | 'tier2_eval_start'
  | 'tier2_qualified'
  | 'tier2_skipped'
  | 'tier2_unscored'
  | 'rate_limit_wait'
  | 'db_sync'
  | 'auto_apply_start'
  | 'auto_apply_sent'
  | 'auto_apply_done'
  | 'auto_apply_failed'
  | 'finished';

export interface PipelineWorkerEvent {
  ts: number;
  seq: number;
  stage: PipelineStage | string;
  action: PipelineEventAction | string;
  workerId?: string;
  provider?: string;
  title?: string;
  company?: string;
  score?: number;
  count?: number;
  waitSeconds?: number;
  message?: string;
  meta?: Record<string, unknown>;
}
