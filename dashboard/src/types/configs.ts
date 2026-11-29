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

export interface IndeedCountryConfig {
  code: string;
  name: string;
  domain: string;
  enabled: boolean;
}

export interface IndeedMultiCountryConfig {
  enabled: boolean;
  countries: IndeedCountryConfig[];
}

export const DEFAULT_INDEED_COUNTRIES: IndeedCountryConfig[] = [
  { code: 'in', name: 'India', domain: 'in.indeed.com', enabled: true },
  { code: 'ae', name: 'United Arab Emirates', domain: 'ae.indeed.com', enabled: true },
  { code: 'uk', name: 'United Kingdom', domain: 'uk.indeed.com', enabled: true },
  { code: 'us', name: 'United States', domain: 'www.indeed.com', enabled: true },
  { code: 'ca', name: 'Canada', domain: 'ca.indeed.com', enabled: true },
  { code: 'de', name: 'Germany', domain: 'de.indeed.com', enabled: false },
  { code: 'sg', name: 'Singapore', domain: 'sg.indeed.com', enabled: false },
  { code: 'au', name: 'Australia', domain: 'au.indeed.com', enabled: false },
];

// Indeed takes ONE location per search, so each target is one (role, location) search.
export interface IndeedSearchTarget {
  role: string;
  location: string;
  domain?: string;
  country?: string;
  countryName?: string;
  workMode?: string;
  autoRemoteLocation?: boolean;
  salaryMin?: string;
  salaryCurrency?: string;
  salaryPeriod?: string;
  customInstructions?: string;
  llmModel?: string;
}

export interface IndeedConfigData {
  isEnabled?: boolean;
  searches?: IndeedSearchTarget[];
  multiCountry?: IndeedMultiCountryConfig;
  autoRemoteLocation?: boolean;
  maxJobs?: number;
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

export interface GreenhouseConfigData {
  isEnabled?: boolean;
  role?: string;
  location?: string;
  datePosted?: string;
  salaryBucket?: string;
  workTypes?: string[];
  employmentTypes?: string[];
  customUrl?: string;
  maxJobs?: number;
  salaryMin?: string;
  salaryCurrency?: string;
  salaryPeriod?: string;
  customInstructions?: string;
  minScore?: number;
  llmModel?: string;
  [key: string]: unknown;
}

export type PipelineViewMode = 'terminal' | 'office_2d' | 'split';

export interface PipelineVisualizerConfig {
  viewMode: PipelineViewMode;
  showSpeechBubbles: boolean;
  showLogTicker: boolean;
  animationSpeed: 0.5 | 1 | 2;
}

export const DEFAULT_PIPELINE_VISUALIZER: PipelineVisualizerConfig = {
  viewMode: 'terminal',
  showSpeechBubbles: true,
  showLogTicker: true,
  animationSpeed: 1,
};

export interface UserSearchConfig {
  _id?: string;
  userId?: string;
  selectedSources: Record<string, boolean>;
  autoApply: boolean;
  pipelineVisualizer?: PipelineVisualizerConfig;
  providers: {
    linkedin: LinkedinConfigData;
    indeed: IndeedConfigData;
    hirist: HiristConfigData;
    naukri: NaukriConfigData;
    wellfound: WellfoundConfigData;
    greenhouse: GreenhouseConfigData;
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
    greenhouse: false,
  },
  autoApply: false,
  pipelineVisualizer: { ...DEFAULT_PIPELINE_VISUALIZER },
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
      autoRemoteLocation: true,
      maxJobs: 40,
      multiCountry: {
        enabled: true,
        countries: DEFAULT_INDEED_COUNTRIES,
      },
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
    },
    greenhouse: {
      isEnabled: false,
      role: "",
      location: "",
      datePosted: "past_ten_days",
      salaryBucket: "",
      workTypes: ["remote", "hybrid"],
      employmentTypes: ["full_time"],
      customUrl: "",
      maxJobs: 30,
      salaryMin: "",
      salaryCurrency: "USD",
      salaryPeriod: "Yearly",
      customInstructions: "",
      minScore: 75,
      llmModel: "openai/gpt-oss-120b"
    }
  }
};
