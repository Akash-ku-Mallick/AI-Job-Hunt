import type { SerializedEmailThread } from "@/app/lib/emailThreads";
import type { AlternateContact } from "@/components/ui/EmailThreadActionModal";

export interface Job {
  _id?: string;
  id?: string;
  Title: string;
  Company: string;
  normalized_company?: string;
  Location: string;
  ContactEmail?: string;
  ContactPhone?: string;
  ReferenceURL: string;
  Description: string;
  Score?: number;
  isDeleted?: boolean;
  deletedAt?: string;
  deletionReason?: string;
  subReason?: string;
  Status: string;
  cvEvaluated?: boolean;
  reasoning?: string;
  acceptanceChance?: number;
  prepTopics?: string[];
  companyDetail?: string;
  companyResearch?: CompanyResearch;
  gcc_profile?: GccProfile;
  emailDraft?: EmailDraft;

  whatsappDraft?: string;
  linkedinDraft?: string;
  sent_emails?: string[];
  sent_phone_outreaches?: any[];
  outreach_history?: OutreachHistoryEntry[];
  autoApplied?: boolean;
  Source?: string;
  source?: string;
  DatePosted?: string;
  date_posted?: string;
  updated_at?: string;
  outreachScore?: number;
  outreachOutcome?: string;
  deliveryStatus?: string;
  emailThreads?: SerializedEmailThread[];
  latestEmailThread?: SerializedEmailThread | null;
  alternateContacts?: AlternateContact[];
}

export interface HRContact {
  firstName?: string;
  lastName?: string;
  company_name?: string;
  job_title?: string;
  proEmail?: string;
  linkedinEmail?: string;
  proPhone?: string;
  phone?: string;
  linkedinUrl?: string;
  tags?: string[];
}

export interface EmailDraft {
  subject: string;
  body: string;
}

export interface SourceLink {
  title: string;
  url: string;
}

export interface GccQualification {
  is_target_gcc_50_100?: boolean;
  tier?: string;
  badge?: string;
  rationale?: string;
}

export interface GccProfile {
  parent_hq_country?: string;
  investor_origin?: string;
  global_headcount?: string;
  india_headcount_est?: string;
  is_foreign_subsidiary_or_gcc?: boolean;
  gcc_qualification?: GccQualification;
}

export interface CompanyResearch {
  company_detail?: string;
  companyDetail?: string;
  source_type?: string;
  sourceType?: string;
  research_summary?: string;
  researchSummary?: string;
  snippets_used?: string[];
  snippetsUsed?: string[];
  source_url?: string;
  sourceUrl?: string;
  source_links?: SourceLink[];
  sourceLinks?: SourceLink[];
  parent_hq_country?: string;
  investor_origin?: string;
  global_headcount?: string;
  india_headcount_est?: string;
  is_foreign_subsidiary_or_gcc?: boolean;
  gcc_qualification?: GccQualification;
  gcc_profile?: GccProfile;
  gccProfile?: GccProfile;
}


export interface OutreachHistoryResumeInfo {
  mode: "current" | "tailored" | "none";
  filename?: string;
  tailoredResumePublicId?: string;
}

export interface OutreachHistoryEntry {
  jobTitle?: string;
  company?: string;
  subject?: string;
  body?: string;
  messageId?: string;
  sentAt?: string;
  date?: string;
  to?: string;
  cc?: string;
  bcc?: string;
  channel?: "email" | "whatsapp" | "linkedin" | "sms" | "call";
  resume?: OutreachHistoryResumeInfo;
}

export interface ParseResponse {
  success: boolean;
  error?: string;
  job?: Job;
  cvEvaluated?: boolean;
  score?: number;
  reasoning?: string;
  acceptanceChance?: number;
  prepTopics?: string[];
  matchedContacts?: HRContact[];
  extractedEmail?: string;
  extractedEmailAdded?: boolean;
  extractedPhone?: string;
  extractedPhoneAdded?: boolean;
  companyDetail?: string;
  companyResearch?: CompanyResearch;
  gcc_profile?: GccProfile;
  emailDraft?: EmailDraft;

  whatsappDraft?: string;
  linkedinDraft?: string;
  fastMode?: boolean;
}
