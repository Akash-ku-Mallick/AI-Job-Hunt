import fs from 'fs';
import path from 'path';
import { readAuthRequired } from '@/app/lib/automation';
import type { PipelineWorkerEvent } from '@/lib/pipeline/types';

export interface PipelineTelemetrySnapshot {
  status: string;
  logs: string;
  events: PipelineWorkerEvent[];
  sources: string[];
  exitCode: number | null;
  authRequired: string[];
  authMessage: string | null;
}

const MAX_EVENTS = 400;

export function readPipelineEvents(eventsFile: string): PipelineWorkerEvent[] {
  if (!fs.existsSync(eventsFile)) return [];
  try {
    const raw = fs.readFileSync(eventsFile, 'utf8');
    if (!raw.trim()) return [];
    const lines = raw.split(/\r?\n/);
    const parsed: PipelineWorkerEvent[] = [];
    for (const line of lines) {
      const trimmed = line.trim();
      if (!trimmed) continue;
      try {
        const obj = JSON.parse(trimmed);
        if (obj && typeof obj === 'object' && typeof obj.action === 'string') {
          parsed.push(obj as PipelineWorkerEvent);
        }
      } catch {
        // Ignore partial line while writer is flushing
      }
    }
    return parsed.length > MAX_EVENTS ? parsed.slice(-MAX_EVENTS) : parsed;
  } catch {
    return [];
  }
}

export function getPipelineTelemetrySnapshot(projectRoot: string): PipelineTelemetrySnapshot {
  const logFile = path.join(projectRoot, '.pipeline.log');
  const statusFile = path.join(projectRoot, '.pipeline_status.json');
  const eventsFile = path.join(projectRoot, '.pipeline_events.jsonl');

  let status = 'Idle';
  let logs = '';
  let exitCode: number | null = null;
  let sources: string[] = [];

  if (fs.existsSync(statusFile)) {
    try {
      const statusData = JSON.parse(fs.readFileSync(statusFile, 'utf8'));
      status = statusData.status || 'Idle';
      exitCode = statusData.exitCode ?? null;
      if (Array.isArray(statusData.sources)) {
        sources = statusData.sources;
      }
      if (status === 'Running') {
        try {
          process.kill(statusData.pid, 0);
        } catch {
          status = 'Failed';
        }
      }
    } catch {
      // Ignore unreadable status marker
    }
  }

  if (fs.existsSync(logFile)) {
    try {
      logs = fs.readFileSync(logFile, 'utf8');
    } catch {
      logs = '';
    }
  }

  const events = readPipelineEvents(eventsFile);
  const { authRequired, authMessage } = readAuthRequired();

  return { status, logs, events, sources, exitCode, authRequired, authMessage };
}
