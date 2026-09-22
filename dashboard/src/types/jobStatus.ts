/**
 * Shared Job Status Enum & Color-Coded UI Metadata
 * Used across both backend (APIs, MongoDB models, classification) and frontend (Badges, Filters, Modals).
 */

export enum JobStatus {
  FILTERED = 'Filtered',
  SCRAPED = 'Scraped',
  PENDING = 'Pending',
  PROCESSING = 'Processing',
  ENRICHED = 'Enriched',
  OUTREACH_SENT = 'Outreach Sent',
  AUTO_APPLIED = 'Auto-Applied',
  INTERVIEW_SCHEDULED = 'Interview Scheduled',
  OFFER_RECEIVED = 'Offer Received',
  REJECTED = 'Rejected',
  DELIVERY_FAILED = 'Delivery Failed',
  COMPLETED = 'Completed',
}

export interface JobStatusConfig {
  label: string;
  color: 'emerald' | 'amber' | 'rose' | 'sky' | 'cyan' | 'indigo' | 'purple' | 'slate' | 'teal';
  badgeClasses: string;
  dotClass: string;
  description: string;
}

export const JOB_STATUS_CONFIG: Record<JobStatus, JobStatusConfig> = {
  [JobStatus.OFFER_RECEIVED]: {
    label: 'Offer Received',
    color: 'emerald',
    badgeClasses: 'bg-emerald-500/15 border-emerald-500/30 text-emerald-300 shadow-sm shadow-emerald-500/10',
    dotClass: 'bg-emerald-400',
    description: 'Job offer letter received',
  },
  [JobStatus.INTERVIEW_SCHEDULED]: {
    label: 'Interview Scheduled',
    color: 'purple',
    badgeClasses: 'bg-purple-500/15 border-purple-500/30 text-purple-300 shadow-sm shadow-purple-500/10',
    dotClass: 'bg-purple-400',
    description: 'Interview invitation received or confirmed',
  },
  [JobStatus.AUTO_APPLIED]: {
    label: 'Auto-Applied',
    color: 'cyan',
    badgeClasses: 'bg-cyan-500/15 border-cyan-500/30 text-cyan-300 shadow-sm shadow-cyan-500/10',
    dotClass: 'bg-cyan-400',
    description: 'Application automatically submitted via automation bot',
  },
  [JobStatus.OUTREACH_SENT]: {
    label: 'Outreach Sent',
    color: 'sky',
    badgeClasses: 'bg-sky-500/15 border-sky-500/30 text-sky-300 shadow-sm shadow-sky-500/10',
    dotClass: 'bg-sky-400',
    description: 'Custom cold email sent to HR or hiring manager',
  },
  [JobStatus.ENRICHED]: {
    label: 'Enriched',
    color: 'indigo',
    badgeClasses: 'bg-indigo-500/15 border-indigo-500/30 text-indigo-300 shadow-sm shadow-indigo-500/10',
    dotClass: 'bg-indigo-400',
    description: 'Verified HR contacts and company research found',
  },
  [JobStatus.PROCESSING]: {
    label: 'Processing',
    color: 'amber',
    badgeClasses: 'bg-amber-500/15 border-amber-500/30 text-amber-300 shadow-sm shadow-amber-500/10',
    dotClass: 'bg-amber-400 animate-pulse',
    description: 'Agent pipeline actively analyzing JD and extracting contacts',
  },
  [JobStatus.FILTERED]: {
    label: 'Filtered',
    color: 'teal',
    badgeClasses: 'bg-teal-500/10 border-teal-500/25 text-teal-300',
    dotClass: 'bg-teal-400',
    description: 'Qualified and matched against tech stack criteria',
  },
  [JobStatus.SCRAPED]: {
    label: 'Scraped',
    color: 'slate',
    badgeClasses: 'bg-slate-800/80 border-slate-700 text-slate-300',
    dotClass: 'bg-slate-400',
    description: 'Raw scraped job posting pending AI evaluation',
  },
  [JobStatus.PENDING]: {
    label: 'Pending',
    color: 'amber',
    badgeClasses: 'bg-amber-500/10 border-amber-500/20 text-amber-200/90',
    dotClass: 'bg-amber-400',
    description: 'Queued for parsing and outreach generation',
  },
  [JobStatus.REJECTED]: {
    label: 'Rejected',
    color: 'rose',
    badgeClasses: 'bg-rose-500/15 border-rose-500/30 text-rose-300',
    dotClass: 'bg-rose-400',
    description: 'Application was not selected or rejected',
  },
  [JobStatus.DELIVERY_FAILED]: {
    label: 'Delivery Failed',
    color: 'rose',
    badgeClasses: 'bg-rose-950/40 border-rose-500/40 text-rose-300',
    dotClass: 'bg-rose-500',
    description: 'Outreach email bounced or mailbox unavailable',
  },
  [JobStatus.COMPLETED]: {
    label: 'Completed',
    color: 'emerald',
    badgeClasses: 'bg-emerald-500/10 border-emerald-500/25 text-emerald-300',
    dotClass: 'bg-emerald-400',
    description: 'Outreach cycle and follow-up completed',
  },
};

/**
 * Normalizes any freeform or legacy status string into a typed JobStatus enum and its UI configuration.
 */
export function getJobStatusInfo(rawStatus?: string | null): {
  status: JobStatus;
  label: string;
  badgeClasses: string;
  dotClass: string;
  color: string;
} {
  if (!rawStatus) {
    const config = JOB_STATUS_CONFIG[JobStatus.FILTERED];
    return {
      status: JobStatus.FILTERED,
      label: config.label,
      badgeClasses: config.badgeClasses,
      dotClass: config.dotClass,
      color: config.color,
    };
  }

  const s = rawStatus.trim().toLowerCase();

  let matchedStatus = JobStatus.FILTERED;

  if (s.includes('offer')) {
    matchedStatus = JobStatus.OFFER_RECEIVED;
  } else if (s.includes('interview')) {
    matchedStatus = JobStatus.INTERVIEW_SCHEDULED;
  } else if (s.includes('auto-applied') || s.includes('auto_applied') || s === 'applied') {
    matchedStatus = JobStatus.AUTO_APPLIED;
  } else if (s.includes('outreach')) {
    matchedStatus = JobStatus.OUTREACH_SENT;
  } else if (s.includes('enrich')) {
    matchedStatus = JobStatus.ENRICHED;
  } else if (s.includes('process')) {
    matchedStatus = JobStatus.PROCESSING;
  } else if (s.includes('reject')) {
    matchedStatus = JobStatus.REJECTED;
  } else if (s.includes('bounce') || s.includes('fail')) {
    matchedStatus = JobStatus.DELIVERY_FAILED;
  } else if (s.includes('complete')) {
    matchedStatus = JobStatus.COMPLETED;
  } else if (s.includes('pending')) {
    matchedStatus = JobStatus.PENDING;
  } else if (s.includes('scraped')) {
    matchedStatus = JobStatus.SCRAPED;
  } else if (s.includes('filter')) {
    matchedStatus = JobStatus.FILTERED;
  }

  const config = JOB_STATUS_CONFIG[matchedStatus];
  return {
    status: matchedStatus,
    label: config.label,
    badgeClasses: config.badgeClasses,
    dotClass: config.dotClass,
    color: config.color,
  };
}
