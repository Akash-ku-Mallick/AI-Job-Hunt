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

export interface IndeedConfigData {
  isEnabled?: boolean;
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
  customUrl?: string;
  salaryMin?: string;
  salaryCurrency?: string;
  salaryPeriod?: string;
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
    [key: string]: any;
  };
  updatedAt?: string | Date;
}

export const DEFAULT_SEARCH_CONFIG: UserSearchConfig = {
  selectedSources: {
    linkedin: true,
    indeed: false,
    hirist: true,
    naukri: true,
  },
  autoApply: false,
  providers: {
    linkedin: {
      isEnabled: true,
      minScore: 80,
      llmModel: "openai/gpt-oss-120b",
      searches: [
        {
          role: "Full Stack Developer",
          location: "Gurugram",
          salaryMin: "100000",
          salaryCurrency: "INR",
          salaryPeriod: "Monthly",
          workMode: ["1", "2"],
          customInstructions: "Prioritize React, Next.js, MERN, and AI integrations. Require at least 2+ years exp.",
          llmModel: "openai/gpt-oss-120b"
        },
        {
          role: "Full Stack Developer",
          location: "Bengaluru",
          salaryMin: "100000",
          salaryCurrency: "INR",
          salaryPeriod: "Monthly",
          workMode: ["2", "3"],
          customInstructions: "Prioritize React, Next.js, MERN, and AI integrations. Require at least 2+ years exp.",
          llmModel: "openai/gpt-oss-120b"
        }
      ],
      role: "Full Stack Developer",
      location: "Gurugram",
      salaryMin: "100000",
      salaryCurrency: "INR",
      salaryPeriod: "Monthly",
      workMode: "1,2",
      customInstructions: "Prioritize React, Next.js, MERN, and AI integrations. Require at least 2+ years exp.",
      customUrl: "",
      resumeLink: "https://collection.cloudinary.com/ddcwkfmxq/ca498b940120d359388d949e70307c69"
    },
    indeed: {
      isEnabled: false,
      role: "Full Stack Developer",
      location: "Remote",
      fromage: "1",
      radius: "50",
      customUrl: "",
      salaryMin: "100000",
      salaryCurrency: "INR",
      salaryPeriod: "Monthly",
      customInstructions: "Filter for React, Node.js, and TypeScript engineering roles.",
      minScore: 75,
      llmModel: "openai/gpt-oss-120b"
    },
    hirist: {
      isEnabled: true,
      role: "Full Stack Developer",
      location: "Gurgaon/Gurugram",
      minexp: "2",
      maxexp: "3",
      posting: "3",
      workMode: "All",
      customUrl: "https://www.hirist.tech/c/full-stack-jobs?ref=homepagecat&minexp=2&maxexp=3&loc=Bangalore_Bhubaneshwar_Chandigarh_Gurgaon%2FGurugram&posting=3",
      salaryMin: "1200000",
      salaryCurrency: "INR",
      salaryPeriod: "Yearly",
      customInstructions: "Prioritize Next.js, MERN, React Native, and AI integrations (LLM, RAG, OpenAI API). Ignore Angular and .NET.",
      minScore: 75,
      llmModel: "openai/gpt-oss-120b",
      resumeLink: "https://collection.cloudinary.com/ddcwkfmxq/ca498b940120d359388d949e70307c69"
    },
    naukri: {
      isEnabled: true,
      role: "Full Stack Developer, Full Stack Development, Java Full Stack",
      location: "Mohali, Noida, Gurgaon, Delhi NCR",
      experience: "3",
      jobAge: "3",
      workMode: "All",
      customUrl: "https://www.naukri.com/fullstack-developer-fullstack-development-java-fullstack-jobs-in-mohali?k=fullstack%20developer%2C%20fullstack%20development%2C%20java%20fullstack&l=mohali%2C%20noida&nignbevent_src=jobsearchDeskGNB&experience=3",
      salaryMin: "1000000",
      salaryCurrency: "INR",
      salaryPeriod: "Yearly",
      customInstructions: "Prioritize Full Stack roles with React, Next.js, Node.js or Java Fullstack. Check AI integrations (LLM, RAG).",
      minScore: 75,
      llmModel: "openai/gpt-oss-120b"
    }
  }
};
