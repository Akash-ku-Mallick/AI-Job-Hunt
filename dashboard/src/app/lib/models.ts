import { ObjectId } from 'mongodb';
import { JobStatus } from '@/types/jobStatus';
export { JobStatus, JOB_STATUS_CONFIG, getJobStatusInfo } from '@/types/jobStatus';
export type { JobStatusConfig } from '@/types/jobStatus';

export type UserType = 'user' | 'admin' | 'superadmin';

export interface IUserEmailConfig {
  provider?: string;
  host?: string;
  port?: string;
  email?: string;
  password?: string;
  template?: {
    subject: string;
    body: string;
  };
}

export interface IUserResume {
  url: string;              // Cloudinary secure PDF URL
  publicId: string;         // Cloudinary public_id
  format?: string;          // 'pdf'
  bytes?: number;           // file size in bytes
  originalFilename?: string;// original file name e.g. "Akash_Kumar_Mallick_Resume.pdf"
  previewUrl?: string;      // page-1 image preview URL
  uploadedAt: Date | string;
}

export interface IUser {
  _id?: ObjectId;
  email: string;
  password: string; // bcrypt hash
  userType: UserType;
  adminPermissions?: string[];
  analyticsConsent?: boolean;
  lastLoginAt?: Date;
  lastActiveAt?: Date;
  loginCount?: number;
  name: string;
  phone?: string;
  location?: string;
  linkedin?: string;
  github?: string;
  emailConfig?: IUserEmailConfig;
  resume?: IUserResume;
  // 1-5 samples of the user's own writing; outreach_writer imitates their tone (never their content)
  writingSamples?: string[];
  // AI-written candidate profile built from the resume at upload time (used for job matching)
  resumeContext?: string;
  resumeContextSource?: 'ai' | 'raw_text';
  resumeContextUpdatedAt?: Date;
  // Full extracted resume text (server-side only; used to tailor resumes to a JD)
  resumeText?: string;
  resumeTextUpdatedAt?: Date;
  isActive: boolean;
  createdAt: Date;
  updatedAt: Date;
}

export interface IUserSanitized {
  _id: string;
  email: string;
  userType: UserType;
  adminPermissions?: string[];
  analyticsConsent?: boolean;
  lastLoginAt?: string;
  lastActiveAt?: string;
  loginCount?: number;
  name: string;
  phone?: string;
  location?: string;
  linkedin?: string;
  github?: string;
  resume?: IUserResume;
  resumeContext?: string;
  resumeContextUpdatedAt?: string;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
}

/** The user object returned to the client (login, register, refresh, me). Never includes secrets. */
export function sanitizeUser(user: IUser): IUserSanitized {
  const iso = (d?: Date | string) => (d ? new Date(d).toISOString() : new Date().toISOString());
  return {
    _id: user._id!.toString(),
    email: user.email,
    userType: user.userType || 'user',
    adminPermissions: user.adminPermissions || [],
    analyticsConsent: user.analyticsConsent !== false,
    lastLoginAt: user.lastLoginAt ? iso(user.lastLoginAt) : undefined,
    lastActiveAt: user.lastActiveAt ? iso(user.lastActiveAt) : undefined,
    loginCount: user.loginCount || 0,
    name: user.name,
    phone: user.phone || '',
    location: user.location || '',
    linkedin: user.linkedin || '',
    github: user.github || '',
    resume: user.resume,
    resumeContext: user.resumeContext || '',
    resumeContextUpdatedAt: user.resumeContextUpdatedAt ? iso(user.resumeContextUpdatedAt) : undefined,
    isActive: user.isActive,
    createdAt: iso(user.createdAt),
    updatedAt: iso(user.updatedAt),
  };
}

export interface IRefreshToken {
  _id?: ObjectId;
  userId: ObjectId;
  token: string;
  /** Session id shared by every rotated refresh token of one login; embedded in access tokens as `sid`. */
  sid?: string;
  expiresAt: Date;
  revoked: boolean;
  /** Set on logout: every access/refresh token carrying this sid is rejected. */
  sessionRevoked?: boolean;
  revokedAt?: Date;
  userAgent?: string;
  ipAddress?: string;
  createdAt: Date;
}

export interface IJob {
  _id?: ObjectId;
  userId?: ObjectId;
  Title: string;
  Company: string;
  normalized_company: string;
  Location: string;
  ContactEmail?: string;
  ContactPhone?: string;
  ReferenceURL: string;
  Description: string;
  Score?: number;
  cvEvaluated?: boolean;
  reasoning?: string;
  acceptanceChance?: number;
  prepTopics?: string[];
  companyDetail?: string;
  companyResearch?: {
    sourceType?: string;
    researchSummary?: string;
    snippetsUsed?: string[];
    sourceLinks?: { title: string; url: string }[];
  };
  emailDraft?: { subject: string; body: string };
  whatsappDraft?: string;
  Status?: JobStatus | string;
  Error?: string;
  sent_emails?: string[];
  sent_phone_outreaches?: {
    phone: string;
    channel: string;
    messageText?: string;
    sent_at: Date;
  }[];
  outreach_history?: any[];
  updated_at?: Date;
}

export type EmailSourceType = 
  | 'SYSTEM_PREDICTED'
  | 'SMTP_VERIFIED'
  | 'USER_PROVIDED'
  | 'COMMUNITY_VERIFIED';

export type EmailValidationStatus = 
  | 'deliverable'
  | 'catch_all'
  | 'undeliverable'
  | 'pending_validation'
  | 'pending_admin_review'
  | 'admin_approved'
  | 'admin_rejected'
  | 'user_reported_invalid';

export interface IHREmailItem {
  email: string;
  type?: 'work' | 'personal' | 'linkedin' | 'other';
  source?: EmailSourceType;
  validationStatus?: EmailValidationStatus;
  emailConfidence?: number;
  isCatchAll?: boolean;
  isPrimary?: boolean;
  validVotes?: number;
  bounceReports?: number;
  adminApproved?: boolean;
  adminReviewedAt?: Date;
  addedBy?: {
    userId: ObjectId;
    userName?: string;
    userEmail?: string;
  };
  createdAt?: Date;
}

export interface IEmailFeedbackEntry {
  userId: ObjectId;
  email: string;
  status: 'VALID' | 'BOUNCED' | 'WRONG_PERSON';
  comment?: string;
  createdAt: Date;
}

export interface IHRContact {
  _id?: ObjectId;
  userId?: ObjectId; // Backward compatibility for single user
  firstName?: string;
  lastName?: string;
  company_name?: string;
  normalized_company?: string;
  company_website?: string;
  job_title?: string;
  occupation?: string;
  proEmail?: string;
  linkedinEmail?: string;
  linkedinUrl?: string;

  // Multi-Email support
  emails?: IHREmailItem[];

  // Primary verification snapshot
  verificationStatus?: EmailValidationStatus | string;
  emailSource?: EmailSourceType;
  isCatchAll?: boolean;
  emailConfidence?: number;
  smtpStatus?: string;
  verifiedAt?: Date;

  // Provenance / Ownership
  contributedBy?: {
    userId: ObjectId;
    userName?: string;
    userEmail?: string;
  };
  contributors?: ObjectId[];

  // Crowdsourced Feedback Aggregates
  feedbackMetrics?: {
    validVotes: number;
    invalidVotes: number;
    bounceCount: number;
    lastFeedbackAt?: Date;
  };
  feedbackHistory?: IEmailFeedbackEntry[];

  // Backward compatibility fields
  emailSent?: string;
  lastEmailSentDate?: string;
  lastEmailSentTimestamp?: string;
  status?: string;
  tags?: string[];
  sentEmailsHistory?: any[];
  unlinkedJobIds?: string[];
  updated_at?: Date;
  created_at?: Date;
}

export interface IHRUserInteraction {
  _id?: ObjectId;
  userId: ObjectId;
  contactId: ObjectId;
  emailSent?: boolean;
  lastEmailSentDate?: string;
  lastEmailSentTimestamp?: string;
  sentEmailsHistory?: any[];
  unlinkedJobIds?: string[];
  myEmailFeedback?: Record<string, 'VALID' | 'BOUNCED' | 'WRONG_PERSON'>; // email -> status
  privateNotes?: string;
  updatedAt: Date;
  createdAt: Date;
}

export interface IActivityLog {
  _id?: ObjectId;
  userId?: ObjectId;
  type: string;
  title: string;
  description: string;
  status?: string;
  tags?: string[];
  metadata?: Record<string, any>;
  color?: string;
  timestamp: Date;
  date_str: string;
}

export interface IUserIntegration {
  _id?: ObjectId;
  userId?: ObjectId;
  portal_id: string;
  user_status: string;
  auth_type?: string;
  oauth_provider?: string;
  oauth_available?: boolean;
  oauth_options?: string[];
  email_used?: string;
  username?: string;
  password?: string;
  notes?: string;
  signed_up_at?: Date | null;
  updated_at: Date;
}

export interface IAuthTokens {
  accessToken: string;
  refreshToken: string;
  expiresIn: number; // in seconds
}
