export type OutreachArchetype = 'question_led' | 'direct' | 'story_led' | 'results_first';
export type OpenerPreference = 'auto' | 'question' | 'company_work' | 'achievement' | 'requirement' | 'intent';
export type OutreachMessageKind = 'email' | 'followup' | 'linkedin_note' | 'inmail' | 'whatsapp';

export interface ChannelLimits {
  minWords: number;
  maxWords: number;
  maxChars?: number | null;
}

export interface CustomSignatureLink {
  label: string;
  url: string;
}

export interface IJdOutreachConfig {
  _id?: string;
  user_id?: string;
  archetypes: {
    enabled: OutreachArchetype[];
    preference: 'random' | OutreachArchetype;
  };
  opener: {
    preference: OpenerPreference;
  };
  limits: {
    email: ChannelLimits;
    followup: ChannelLimits;
    inmail: ChannelLimits;
    whatsapp: ChannelLimits;
    linkedin_note: ChannelLimits;
  };
  bannedPhrases: string[];
  styleGuidelines: string;
  signature: {
    signoff: string;
    includePhone: boolean;
    includeLinkedin: boolean;
    includeGithub: boolean;
    customLinks: CustomSignatureLink[];
  };
  aiModel: {
    model: string;
    temperature: number;
    defaultMode: 'full' | 'fast';
  };
  created_at?: string | Date;
  updated_at?: string | Date;
}

export const DEFAULT_BANNED_PHRASES = [
  "hope this finds you well",
  "reaching out",
  "reach out",
  "i am writing to",
  "i'm writing to",
  "passionate",
  "synergy",
  "esteemed",
  "kindly",
  "to whom it may concern",
  "i would love the opportunity",
  "i'd love the opportunity",
  "career opportunities",
  "dynamic team",
  "fast-paced",
  "team player",
  "results-driven",
  "leverage my",
  "valuable asset",
  "thank you for your time and consideration",
  "looking forward to hearing from you",
  "delve",
  "thrilled",
  "excited to",
];

export const DEFAULT_JD_OUTREACH_CONFIG: IJdOutreachConfig = {
  archetypes: {
    enabled: ["question_led", "direct", "story_led", "results_first"],
    preference: "random",
  },
  opener: {
    preference: "auto",
  },
  limits: {
    email: { minWords: 70, maxWords: 160, maxChars: null },
    followup: { minWords: 25, maxWords: 80, maxChars: null },
    inmail: { minWords: 50, maxWords: 120, maxChars: null },
    whatsapp: { minWords: 20, maxWords: 60, maxChars: null },
    linkedin_note: { minWords: 12, maxWords: 70, maxChars: 300 },
  },
  bannedPhrases: DEFAULT_BANNED_PHRASES,
  styleGuidelines: "",
  signature: {
    signoff: "Best,",
    includePhone: true,
    includeLinkedin: true,
    includeGithub: true,
    customLinks: [],
  },
  aiModel: {
    model: "openai/gpt-oss-120b",
    temperature: 0.8,
    defaultMode: "full",
  },
};

