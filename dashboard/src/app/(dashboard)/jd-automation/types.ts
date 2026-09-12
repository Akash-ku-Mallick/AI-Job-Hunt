export interface Job {
  Title: string;
  Company: string;
  normalized_company?: string;
  Location: string;
  ContactEmail?: string;
  ContactPhone?: string;
  ReferenceURL: string;
  Description: string;
  Score?: number;
  Status: string;
  cvEvaluated?: boolean;
  reasoning?: string;
  acceptanceChance?: number;
  prepTopics?: string[];
  companyDetail?: string;
  companyResearch?: CompanyResearch;
  emailDraft?: EmailDraft;
  whatsappDraft?: string;
  linkedinDraft?: string;
  sent_emails?: string[];
  sent_phone_outreaches?: any[];
  outreach_history?: OutreachHistoryEntry[];
  updated_at?: string;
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
  emailDraft?: EmailDraft;
  whatsappDraft?: string;
  linkedinDraft?: string;
  fastMode?: boolean;
}
