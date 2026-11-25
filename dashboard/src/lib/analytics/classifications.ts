/**
 * Classification taxonomy for operational cleanup vs true candidate rejection,
 * and multi-tier organization intelligence.
 */

export const OPERATIONAL_DELETION_REASONS = [
  'feed_cleanup',
  'data_cleanup',
  'forwarded_to_parser',
  'user_feed_reset',
  'bulk_cleanup',
  'pipeline_forwarded',
] as const;

export const CANDIDATE_REJECTION_REASONS = [
  'manual_reject',
  'rejected_post_parsing',
  'rescored_below_threshold',
] as const;

export const CANDIDATE_REJECTION_SUB_REASONS = [
  'agency_recruiter',
  'tech_mismatch',
  'exp_mismatch',
  'location_onsite',
  'poor_jd',
  'unrealistic_reqs',
  'general_dislike',
  'other_dealbreaker',
] as const;

/**
 * Returns true if a deletion event was administrative/operational (e.g. bulk cleanup, feed reset, forwarded).
 */
export function isOperationalDeletion(deletionReason?: string | null, subReason?: string | null): boolean {
  const r = (deletionReason || '').toLowerCase();
  const s = (subReason || '').toLowerCase();
  return (
    OPERATIONAL_DELETION_REASONS.includes(r as any) ||
    s === 'user_feed_reset' ||
    s === 'bulk_cleanup' ||
    s === 'pipeline_forwarded'
  );
}

/**
 * Returns true if a deletion was a genuine candidate rejection based on job suitability/quality.
 */
export function isCandidateRejection(deletionReason?: string | null, subReason?: string | null): boolean {
  const r = (deletionReason || '').toLowerCase();
  const s = (subReason || '').toLowerCase();
  return (
    CANDIDATE_REJECTION_REASONS.includes(r as any) ||
    CANDIDATE_REJECTION_SUB_REASONS.includes(s as any)
  );
}

export type CompanyTier =
  | 'INSUFFICIENT_DATA'
  | 'HIGH_QUALITY'
  | 'LOW_MATCH'
  | 'AGENCY_SUSPECTED'
  | 'SPAM_SUSPECTED';

export interface CompanyClassification {
  tier: CompanyTier;
  label: string;
  badgeColor: string; // Tailwind color classes
  recommendation: string;
  isBlacklistCandidate: boolean;
}

export interface CompanyRawStats {
  totalJobs: number;
  reviewedJobs: number;
  candidateRejections: number;
  operationalDeletions: number;
  agencyCount: number;
  techMismatchCount: number;
  poorJdCount: number;
  qualifiedJobs: number;
  outreachCount: number;
}

/**
 * Classifies a company based on statistical evidence and rejection sub-reasons.
 */
export function classifyCompany(stats: CompanyRawStats): CompanyClassification {
  const { totalJobs, reviewedJobs, candidateRejections, agencyCount, techMismatchCount, poorJdCount } = stats;

  // Rule 1: Insufficient Data (< 5 reviewed postings)
  if (totalJobs < 5 && reviewedJobs < 5) {
    return {
      tier: 'INSUFFICIENT_DATA',
      label: 'Insufficient Data',
      badgeColor: 'bg-slate-800 text-slate-400 border-slate-700',
      recommendation: 'Needs 5+ reviewed listings to establish a reliable hiring pattern.',
      isBlacklistCandidate: false,
    };
  }

  // Rule 2: Agency / Consultancy Suspected (>= 2 agency_recruiter rejections or >= 30% of postings)
  if (agencyCount >= 2 || (reviewedJobs > 0 && agencyCount / reviewedJobs >= 0.3)) {
    return {
      tier: 'AGENCY_SUSPECTED',
      label: 'Agency Suspected',
      badgeColor: 'bg-amber-950/90 text-amber-300 border-amber-800/90',
      recommendation: 'Staffing agency / third-party recruiter. Consider adding to company blacklist.',
      isBlacklistCandidate: true,
    };
  }

  // Rule 3: Spam Suspected (>= 60% candidate rejections driven by poor JD or low quality)
  const rejectionRatio = reviewedJobs > 0 ? candidateRejections / reviewedJobs : 0;
  if (rejectionRatio >= 0.6 && (poorJdCount >= 2 || candidateRejections >= 5)) {
    return {
      tier: 'SPAM_SUSPECTED',
      label: 'Spam Suspected',
      badgeColor: 'bg-rose-950/90 text-rose-300 border-rose-800/90',
      recommendation: 'High volume of rejected or poor-quality listings. Recommended for blacklisting.',
      isBlacklistCandidate: true,
    };
  }

  // Rule 4: Low Stack Match (Legitimate employer, but tech stack mismatch >= 50%)
  if (reviewedJobs > 0 && techMismatchCount / reviewedJobs >= 0.5) {
    return {
      tier: 'LOW_MATCH',
      label: 'Low Stack Match',
      badgeColor: 'bg-purple-950/90 text-purple-300 border-purple-800/90',
      recommendation: 'Legitimate company with stack mismatch. Add negative keywords in search config instead.',
      isBlacklistCandidate: false,
    };
  }

  // Rule 5: High Quality
  return {
    tier: 'HIGH_QUALITY',
    label: 'High Quality',
    badgeColor: 'bg-emerald-950/90 text-emerald-300 border-emerald-800/90',
    recommendation: 'Strong alignment with your profile. Prioritize for recruiter outreach.',
    isBlacklistCandidate: false,
  };
}
