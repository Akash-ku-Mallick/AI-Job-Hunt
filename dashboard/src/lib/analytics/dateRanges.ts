export type DateRangePreset = '7d' | '14d' | '30d' | '90d' | 'all' | 'custom';

export interface ResolvedDateRange {
  startDate: Date | null;
  endDate: Date;
  label: string;
  days: number;
}

/**
 * Resolves date range preset into concrete start/end Dates for MongoDB queries.
 */
export function resolveDateRange(
  preset?: string | null,
  customStart?: string | null,
  customEnd?: string | null
): ResolvedDateRange {
  const now = new Date();
  // Set endDate to end of current day in UTC
  const endDate = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 23, 59, 59, 999);

  if (preset === 'custom' && customStart) {
    const start = new Date(customStart);
    const end = customEnd ? new Date(customEnd) : endDate;
    if (!isNaN(start.getTime()) && !isNaN(end.getTime())) {
      const diffMs = Math.max(0, end.getTime() - start.getTime());
      const days = Math.max(1, Math.ceil(diffMs / (1000 * 60 * 60 * 24)));
      return {
        startDate: start,
        endDate: end,
        label: `${start.toLocaleDateString()} - ${end.toLocaleDateString()}`,
        days,
      };
    }
  }

  const p = (preset || '30d').toLowerCase() as DateRangePreset;

  switch (p) {
    case '7d': {
      const start = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000);
      start.setHours(0, 0, 0, 0);
      return { startDate: start, endDate, label: 'Last 7 Days', days: 7 };
    }
    case '14d': {
      const start = new Date(now.getTime() - 14 * 24 * 60 * 60 * 1000);
      start.setHours(0, 0, 0, 0);
      return { startDate: start, endDate, label: 'Last 14 Days', days: 14 };
    }
    case '90d': {
      const start = new Date(now.getTime() - 90 * 24 * 60 * 60 * 1000);
      start.setHours(0, 0, 0, 0);
      return { startDate: start, endDate, label: 'Last 90 Days', days: 90 };
    }
    case 'all': {
      return { startDate: null, endDate, label: 'All Time', days: 365 };
    }
    case '30d':
    default: {
      const start = new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000);
      start.setHours(0, 0, 0, 0);
      return { startDate: start, endDate, label: 'Last 30 Days', days: 30 };
    }
  }
}
