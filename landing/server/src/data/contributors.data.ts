export interface Contributor {
  id: string;
  name: string;
  role: string;
  avatar: string;
  github: string;
  contributions: string[];
  badges: string[];
  commits: number;
}

export const CONTRIBUTORS_DATA: Contributor[] = [
  {
    id: "akash-mallick",
    name: "Akash Kumar Mallick",
    role: "Lead Architect & Maintainer",
    avatar: "https://github.com/Akash-ku-Mallick.png",
    github: "https://github.com/Akash-ku-Mallick",
    contributions: ["Core Orchestrator", "Dashboard", "Portal Signup Bot", "Email Watcher"],
    badges: ["Maintainer", "Architecture", "Fullstack"],
    commits: 48
  },
  {
    id: "hassan-mahmood",
    name: "Hassan Mahmood",
    role: "Core Contributor & AI Pipeline",
    avatar: "https://github.com/ai-with-hassan.png",
    github: "https://github.com/ai-with-hassan",
    contributions: ["Groq LLM Engine", "Document Generation", "Prompt Engineering"],
    badges: ["AI / LLM", "Core", "Prompts"],
    commits: 24
  },
  {
    id: "open-source-community",
    name: "Open Source Contributors",
    role: "Community & Ecosystem",
    avatar: "https://github.com/github.png",
    github: "https://github.com/Akash-ku-Mallick/AI-Job-Hunt",
    contributions: ["Portal Scrapers", "Translations (EN/HI/OR)", "Bug Fixes", "Documentation"],
    badges: ["Community", "i18n", "Docs"],
    commits: 12
  }
];
