import { ObjectId } from 'mongodb';

export type UserType = 'user';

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
  userType: UserType; // 'user' for now
  name: string;
  phone?: string;
  location?: string;
  linkedin?: string;
  github?: string;
  emailConfig?: IUserEmailConfig;
  resume?: IUserResume;
  isActive: boolean;
  createdAt: Date;
  updatedAt: Date;
}

export interface IUserSanitized {
  _id: string;
  email: string;
  userType: UserType;
  name: string;
  phone?: string;
  location?: string;
  linkedin?: string;
  github?: string;
  resume?: IUserResume;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface IRefreshToken {
  _id?: ObjectId;
  userId: ObjectId;
  token: string;
  expiresAt: Date;
  revoked: boolean;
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
  Status?: string;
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

export interface IHRContact {
  _id?: ObjectId;
  userId?: ObjectId;
  firstName?: string;
  lastName?: string;
  company_name?: string;
  normalized_company?: string;
  job_title?: string;
  occupation?: string;
  proEmail?: string;
  linkedinEmail?: string;
  linkedinUrl?: string;
  verificationStatus?: string;
  isCatchAll?: boolean;
  emailSent?: string;
  status?: string;
  tags?: string[];
  sentEmailsHistory?: any[];
  updated_at?: Date;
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
