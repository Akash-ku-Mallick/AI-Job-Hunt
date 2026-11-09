export type ProviderId = 'linkedin' | 'indeed' | 'hirist' | 'naukri' | string;

export type ScraperSources = Record<string, boolean>;

export interface ProviderMeta {
  id: ProviderId;
  name: string;
  description: string;
  badgeColor?: string;
  isEnabled: boolean;  // Configured as active for the user
  isSelected: boolean; // Checked for active pipeline execution
}

export interface LinkedInSearchTarget {
  location: string;
  role: string;
  salaryMin?: string;
  salaryCurrency?: string;
  salaryPeriod?: string;
  workMode?: string[];
  customInstructions?: string;
  llmModel?: string;
}

export interface LinkedinConfigData {
  isEnabled?: boolean;
  minScore: number;
  llmModel: string;
  searches: LinkedInSearchTarget[];
  role?: string;
  location?: string;
  workMode?: string | string[];
  salaryMin?: string;
  salaryCurrency?: string;
  salaryPeriod?: string;
  customInstructions?: string;
  resumeLink?: string;
  customUrl?: string;
  sessionCookie?: string;
  keywords?: string[];
  [key: string]: any;
}

// Indeed takes ONE location per search, so each target is one (role, location) search.
export interface IndeedSearchTarget {
  role: string;
  location: string;
  workMode?: string;
  salaryMin?: string;
  salaryCurrency?: string;
  salaryPeriod?: string;
  customInstructions?: string;
  llmModel?: string;
}

export interface IndeedConfigData {
  isEnabled?: boolean;
  searches?: IndeedSearchTarget[];
  workMode?: string;
  role?: string;
  location?: string;
  fromage?: string;
  radius?: string;
  customUrl?: string;
  salaryMin?: string;
  salaryCurrency?: string;
  salaryPeriod?: string;
  customInstructions?: string;
  minScore?: number;
  llmModel?: string;
  [key: string]: any;
}

export interface HiristConfigData {
  isEnabled?: boolean;
  role?: string;
  location?: string;
  minexp?: string;
  maxexp?: string;
  posting?: string;
  workMode?: string;
  customUrl?: string;
  salaryMin?: string;
  salaryCurrency?: string;
  salaryPeriod?: string;
  customInstructions?: string;
  minScore?: number;
  llmModel?: string;
  resumeLink?: string;
  [key: string]: any;
}

export interface NaukriConfigData {
  isEnabled?: boolean;
  role?: string;
  location?: string;
  experience?: string;
  jobAge?: string;
  workMode?: string;
  maxJobs?: number;
  salaryMin?: string;
  salaryCurrency?: string;
  salaryPeriod?: string;
  customInstructions?: string;
  minScore?: number;
  llmModel?: string;
  [key: string]: any;
}

export interface WellfoundConfigData {
  isEnabled?: boolean;
  role?: string;
  locationTagIds?: string;
  remoteCompanyLocationTagIds?: string;
  roleTagIds?: string;
  skillTagIds?: string;
  yearsExperienceMin?: string;
  yearsExperienceMax?: string;
  includeJobsWithoutExperience?: boolean;
  jobTypes?: string;
  workMode?: string;
  salaryMin?: string;
  salaryMax?: string;
  maxJobs?: number;
  apolloSignature?: string;
  wfCfp?: string;
  operationId?: string;
  customInstructions?: string;
  minScore?: number;
  llmModel?: string;
  [key: string]: any;
}

export interface UserSearchConfig {
  _id?: string;
  userId?: string;
  selectedSources: Record<string, boolean>;
  autoApply: boolean;
  providers: {
    linkedin: LinkedinConfigData;
    indeed: IndeedConfigData;
    hirist: HiristConfigData;
    naukri: NaukriConfigData;
    wellfound: WellfoundConfigData;
    [key: string]: any;
  };
  updatedAt?: string | Date;
}

export const DEFAULT_SEARCH_CONFIG: UserSearchConfig = {
  // Neutral defaults: every user sets their own roles, locations and instructions.
  // A provider with no role configured is skipped by the scraper.
  selectedSources: {
    linkedin: true,
    indeed: false,
    hirist: true,
    naukri: true,
    wellfound: false,
  },
  autoApply: false,
  providers: {
    linkedin: {
      isEnabled: true,
      minScore: 80,
      llmModel: "openai/gpt-oss-120b",
      searches: [
        {
          role: "",
          location: "",
          salaryMin: "",
          salaryCurrency: "INR",
          salaryPeriod: "Monthly",
          workMode: ["1", "2", "3"],
          customInstructions: "",
          llmModel: "openai/gpt-oss-120b"
        }
      ],
      role: "",
      location: "",
      salaryMin: "",
      salaryCurrency: "INR",
      salaryPeriod: "Monthly",
      workMode: "1,2,3",
      customInstructions: "",
      customUrl: "",
      resumeLink: ""
    },
    indeed: {
      isEnabled: false,
      searches: [
        {
          role: "",
          location: "",
          workMode: "Remote",
          salaryMin: "",
          salaryCurrency: "INR",
          salaryPeriod: "Monthly",
          customInstructions: "",
          llmModel: "openai/gpt-oss-120b"
        }
      ],
      role: "",
      location: "",
      fromage: "1",
      radius: "50",
      customUrl: "",
      salaryMin: "",
      salaryCurrency: "INR",
      salaryPeriod: "Monthly",
      customInstructions: "",
      minScore: 75,
      llmModel: "openai/gpt-oss-120b"
    },
    hirist: {
      isEnabled: true,
      role: "",
      location: "",
      minexp: "",
      maxexp: "",
      posting: "3",
      workMode: "All",
      customUrl: "",
      salaryMin: "",
      salaryCurrency: "INR",
      salaryPeriod: "Yearly",
      customInstructions: "",
      minScore: 75,
      llmModel: "openai/gpt-oss-120b",
      resumeLink: ""
    },
    naukri: {
      isEnabled: true,
      role: "",
      location: "",
      experience: "",
      jobAge: "3",
      workMode: "All",
      maxJobs: 60,
      salaryMin: "",
      salaryCurrency: "INR",
      salaryPeriod: "Yearly",
      customInstructions: "",
      minScore: 75,
      llmModel: "openai/gpt-oss-120b"
    },
    wellfound: {
      isEnabled: false,
      role: "",
      locationTagIds: "",
      remoteCompanyLocationTagIds: "",
      roleTagIds: "",
      skillTagIds: "",
      yearsExperienceMin: "3",
      yearsExperienceMax: "4",
      includeJobsWithoutExperience: true,
      jobTypes: "full_time",
      workMode: "remote",
      salaryMin: "",
      salaryMax: "",
      maxJobs: 30,
      apolloSignature: "",
      wfCfp: "",
      operationId: "",
      customInstructions: "",
      minScore: 75,
      llmModel: "openai/gpt-oss-120b"
    }
  }
};
