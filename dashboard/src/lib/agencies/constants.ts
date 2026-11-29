export type AgencyStatus =
  | 'target'
  | 'registered'
  | 'outreach_active'
  | 'interviewing'
  | 'paused';

export type AgencyRegistrationStatus =
  | 'NOT_STARTED'
  | 'REGISTERED'
  | 'CV_SUBMITTED';

export interface AgencySeed {
  slug: string;
  name: string;
  priority: number;
  website: string;
  domains: string[];
  registerUrl: string;
  applyUrl: string;
  jobsUrl: string;
  linkedinSearchUrl: string;
  generalEmails: string[];
  whatsapp: string;
  locations: string[];
  targetRoles: string[];
  expectedCtc: string;
  strategyNote: string;
}

export interface AgencyRecord extends AgencySeed {
  _id: string;
  userId: string;
  status: AgencyStatus;
  registrationStatus: AgencyRegistrationStatus;
  includeDefaultFooter: boolean;
  defaultFooter: string;
  createdAt: string;
  updatedAt: string;
  stats?: AgencyStats;
}

export interface AgencyStats {
  staffCount: number;
  verifiedEmailCount: number;
  emailsSentCount: number;
  contactedStaffCount: number;
  repliesCount: number;
  notesCount: number;
  lastActivityAt: string | null;
}

export interface AgencyStaffContact {
  id: string;
  firstName: string;
  lastName: string;
  name: string;
  title: string;
  company: string;
  email: string;
  emailLabel: string;
  phone: string;
  linkedinUrl: string;
  location: string;
  isGenericMailbox: boolean;
  tags: string[];
  contacted: boolean;
  lastContactedAt: string | null;
  replied: boolean;
  threadCount: number;
  latestThreadStatus: string | null;
}

export interface AgencyEmailMessage {
  direction: 'out' | 'in';
  kind?: string;
  messageId?: string;
  inReplyTo?: string | null;
  from: string;
  to: string[];
  subject?: string;
  bodyText: string;
  snippet?: string;
  at: string;
}

export interface AgencyEmailThread {
  _id: string;
  agencyId?: string | null;
  company: string;
  jobTitle: string;
  fromEmail: string;
  toEmail: string;
  toEmails: string[];
  rootMessageId: string;
  messageIds: string[];
  subject: string;
  resumeMode: 'current' | 'tailored' | 'none';
  status: string;
  aiAnalysis?: {
    outcome?: string;
    score?: number | null;
    sentiment?: string;
    summary?: string;
    recommendedAction?: string;
    suggestedReply?: string;
  };
  messages: AgencyEmailMessage[];
  sentAt: string;
  lastOutboundAt: string;
  lastInboundAt: string | null;
  updatedAt: string;
}

export interface AgencyNote {
  _id: string;
  agencyId: string;
  userId: string;
  kind: 'note' | 'milestone' | 'call' | 'portal';
  title: string;
  content: string;
  pinned: boolean;
  createdAt: string;
  updatedAt: string;
}

export const STARTER_AGENCIES: AgencySeed[] = [
  {
    slug: 'randstad-india',
    name: 'Randstad India',
    priority: 1,
    website: 'https://www.randstad.in',
    domains: ['randstad.in', 'randstad.com'],
    registerUrl: 'https://www.randstad.in/applicants/',
    applyUrl: 'https://www.randstad.in/contact-us/',
    jobsUrl: 'https://www.randstad.in/jobs/',
    linkedinSearchUrl:
      'https://www.linkedin.com/search/results/people/?keywords=Randstad+IT+Recruiter+India',
    generalEmails: [],
    whatsapp: '',
    locations: ['Chandigarh', 'Panchkula', 'Gurugram', 'Noida', 'Remote'],
    targetRoles: ['Full Stack Developer', 'MERN Developer', 'Software Engineer'],
    expectedCtc: '₹11–12 LPA (negotiable)',
    strategyNote:
      'High priority: supports unsolicited applications. Register candidate profile, submit CV, and connect directly with IT Recruitment Consultants.',
  },
  {
    slug: 'manpowergroup-india',
    name: 'ManpowerGroup India',
    priority: 2,
    website: 'https://www.manpower.co.in/en/',
    domains: ['manpowergroup.com', 'manpowergroup.co.in', 'manpower.co.in'],
    registerUrl: 'https://manpowergroup.co.in/contact.aspx',
    applyUrl: 'https://manpowergroup.co.in/contact.aspx',
    jobsUrl: 'https://www.manpower.co.in/en/',
    linkedinSearchUrl:
      'https://www.linkedin.com/search/results/people/?keywords=ManpowerGroup+IT+Recruiter+India',
    generalEmails: ['resume@manpowergroup.com'],
    whatsapp: '',
    locations: ['Chandigarh', 'Panchkula', 'Gurugram', 'Noida', 'Remote'],
    targetRoles: ['Full Stack Developer', 'MERN Developer', 'Software Engineer'],
    expectedCtc: '₹11–12 LPA (negotiable)',
    strategyNote:
      'IT & Experis professional staffing. Send CV to resume@manpowergroup.com and outreach to their Gurugram/Noida TA consultants.',
  },
  {
    slug: 'adecco-india',
    name: 'Adecco India',
    priority: 3,
    website: 'https://www.adecco.com/en-in',
    domains: ['adecco.com', 'adecco.co.in'],
    registerUrl: 'https://www.adecco.com/en-in',
    applyUrl: 'https://www.adecco.com/en-in',
    jobsUrl: 'https://www.adecco.com/en-in',
    linkedinSearchUrl:
      'https://www.linkedin.com/search/results/people/?keywords=Adecco+IT+Recruiter+India',
    generalEmails: ['we.care@adecco.com'],
    whatsapp: '',
    locations: ['Chandigarh', 'Panchkula', 'Gurugram', 'Noida', 'Remote'],
    targetRoles: ['Full Stack Developer', 'MERN Developer', 'Software Engineer'],
    expectedCtc: '₹11–12 LPA (negotiable)',
    strategyNote:
      'Submit CV into Adecco talent network (we.care@adecco.com) and reach out directly to Senior Technical Recruiters.',
  },
  {
    slug: 'quess-corp',
    name: 'Quess Corp',
    priority: 4,
    website: 'https://careers.quesscorp.com/',
    domains: ['quesscorp.com', 'quessjobs.com'],
    registerUrl: 'https://reqruit.quessjobs.com/myinfo.php',
    applyUrl: 'https://reqruit.quessjobs.com/myinfo.php',
    jobsUrl: 'https://careers.quesscorp.com/',
    linkedinSearchUrl:
      'https://www.linkedin.com/search/results/people/?keywords=Quess+IT+Recruiter+India',
    generalEmails: [],
    whatsapp: '',
    locations: ['Chandigarh', 'Panchkula', 'Gurugram', 'Noida', 'Remote'],
    targetRoles: ['Full Stack Developer', 'MERN Developer', 'Software Engineer'],
    expectedCtc: '₹11–12 LPA (negotiable)',
    strategyNote:
      'Register on reqruit.quessjobs.com, browse dedicated Quess IT Staffing openings, and message Delivery Managers.',
  },
  {
    slug: 'ciel-hr',
    name: 'CIEL HR',
    priority: 5,
    website: 'https://www.cielhr.com/',
    domains: ['cielhr.com'],
    registerUrl: 'https://www.cielhr.com/jobs',
    applyUrl: 'https://www.cielhr.com/jobs',
    jobsUrl: 'https://www.cielhr.com/jobs',
    linkedinSearchUrl:
      'https://www.linkedin.com/search/results/people/?keywords=CIEL+HR+IT+Recruiter',
    generalEmails: [],
    whatsapp: '+91 7816 000 111',
    locations: ['Chandigarh', 'Panchkula', 'Gurugram', 'Noida', 'Delhi', 'Remote'],
    targetRoles: ['Full Stack Developer', 'MERN Developer', 'Software Engineer'],
    expectedCtc: '₹11–12 LPA (negotiable)',
    strategyNote:
      'Strong presence across Delhi NCR, Noida, Haryana, and Punjab. Submit resume via portal/WhatsApp and connect with IT Recruiters.',
  },
];

export const RECRUITER_SEARCH_TITLES = [
  'IT Recruitment Consultant',
  'Senior Technical Recruiter',
  'Talent Acquisition Specialist – IT',
  'Technology Recruitment Consultant',
  'Delivery Manager – IT Staffing',
];

export function buildDefaultFooter(profile?: {
  name?: string;
  linkedin?: string;
  phone?: string;
}): string {
  const name = (profile?.name || '').trim() || 'Akash Kumar Mallick';
  const linkedin = (profile?.linkedin || '').trim() || 'https://www.linkedin.com/in/akash-mallick/';
  const lines = ['Regards,', name, 'Full Stack Developer', `LinkedIn: ${linkedin}`];
  if (profile?.phone?.trim()) {
    lines.push(`Phone: ${profile.phone.trim()}`);
  }
  return lines.join('\n');
}

export function slugifyAgencyName(name: string): string {
  return name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 64);
}
