# AI Job Hunt Agent - Architecture & JD Automation Detail Specification

This document details the system architecture, database schema, data persistence models, UI component hierarchy, and outreach history tracking for the **AI Job Hunt Agent**.

---

## 1. System Overview & Architecture

The application is built with a dual architecture:
- **Frontend Dashboard**: Next.js 16 (App Router with Turbopack), React 19, Redux Toolkit Query (RTK Query), Tailwind CSS, Lucide icons, and React Hot Toast. Standardized API slice structure, optimistic cache updates (`onQueryStarted`), and Server-Sent Events (SSE) log streaming specifications are documented in [`docs/RTK_QUERY_API_STANDARDS.md`](file:///e:/Personal%20Projects/AI-Job-Hunt-Agent/docs/RTK_QUERY_API_STANDARDS.md).
- **Backend Automation Core**: Python 3.10+ scripts (`jd_parser.py`, `authenticated_scraper.py`, `mongo_client.py`) powered by Ollama (Llama 3.2 local AI), Groq API, and `browser-act` CLI for headless/headed browser stealth scraping.
- **Persistence Layer**: Dual storage system using MongoDB Atlas / local MongoDB (`jobs`, `hr_contacts`, `activity_logs`) with fallback to local JSON (`frontend_jobs.json`, `email_config.json`).

---

## 2. Data Persistence & Tracking Schema

### A. Jobs Collection (`jobs` in MongoDB & `frontend_jobs.json`)
Every analyzed job description stores both **raw inputs**, **enriched AI evaluation metrics**, and **outreach history**:

```typescript
interface JobDocument {
  // Raw Input & Metadata
  Title: string;
  Company: string;
  normalized_company: string;
  Location: string;
  ContactEmail?: string;
  ContactPhone?: string;
  ReferenceURL: string;
  Description: string;

  // Enriched AI Analysis
  Score: number;                 // CV Match percentage (0-100)
  cvEvaluated: boolean;          // Evaluated against master CV
  reasoning?: string;            // Detailed AI match explanation
  acceptanceChance?: number;     // Estimated acceptance probability %
  prepTopics?: string[];         // Interview prep topics
  companyDetail?: string;        // Synthesized company product/tech stack notes
  companyResearch?: {            // Detailed verification research
    sourceType?: string;
    researchSummary?: string;
    snippetsUsed?: string[];
    sourceLinks?: { title: string; url: string }[];
  };
  emailDraft?: { subject: string; body: string };
  whatsappDraft?: string;

  // Status & Outreach Tracking
  Status: string;                // "Pending" | "Outreach Sent" | "Outreach Sent (WhatsApp)" | "Completed" | "Failed"
  sent_emails: string[];         // Array of recipient email addresses
  sent_phone_outreaches?: {
    phone: string;
    channel: string;
    messageText?: string;
    sent_at: Date;
  }[];
  outreach_history: OutreachHistoryEntry[]; // Complete audit log of sent messages
  updated_at: Date;
}
```

### B. Sent Outreach History Entry Schema (`OutreachHistoryEntry`)
Every dispatched email or WhatsApp message logs a full snapshot:

```typescript
interface OutreachHistoryEntry {
  jobTitle: string;
  company: string;
  subject?: string;
  body: string;                 // EXACT text of sent email or WhatsApp pitch
  to: string;                    // Recipient email or phone number
  cc?: string;
  bcc?: string;
  messageId?: string;           // SMTP message ID
  sentAt: string;                // ISO timestamp
  date: string;                  // YYYY-MM-DD
  channel: "email" | "whatsapp" | "sms" | "call";
  attachmentCount?: number;
}
```

### C. HR Contacts Collection (`hr_contacts`)
Stores recruiter profiles, auto-extracted JD emails/phones, and recipient email history (`sentEmailsHistory`).

---

## 3. Modular Component Structure (`/jd-automation`)

The `jd-automation` feature is modularized cleanly into dedicated subcomponents under `src/app/(dashboard)/jd-automation`:

```
src/app/(dashboard)/jd-automation/
├── types.ts                        # Shared TypeScript interfaces
├── page.tsx                        # Master container & top tab switcher (< 200 lines)
└── components/
    ├── JdAnalyzeForm.tsx           # Form input (URL / Raw Text) & progress stepper
    ├── JdParsedResult.tsx          # CV match score, AI reasoning, research verification
    ├── OutreachSuite.tsx           # Recruiter contact pipeline & Email/WhatsApp editors
    └── JdHistoryTab.tsx            # Searchable history cards, record drawer & follow-up loader
```

### Component Responsibilities:
1. **`JdAnalyzeForm.tsx`**: Manages URL scraping vs. text pasting forms and visual step progress (`Scraping`, `Extracting`, `Researching`, `Matching`, `Drafting`).
2. **`JdParsedResult.tsx`**: Renders radial score chart, AI match reasoning, interview prep topics, and expandable source excerpts.
3. **`OutreachSuite.tsx`**: Provides email recipient controls (`To`, `CC`, `BCC`), AI email refiner (Ollama streaming), copy/send actions, and WhatsApp launch buttons.
4. **`JdHistoryTab.tsx`**: Displays saved JDs filtered by status or search. Clicking a record opens a modal showing the raw JD, enriched research, and **full sent `emailBody` text** with a **"Load for Follow-Up"** action.
5. **`JobClient.tsx` (Main Dashboard)**: Main dashboard overview component. Routes email sends through `POST /api/email`, updating job status to `OUTREACH SENT` and logging to `outreach_history`.

---

## 4. API Endpoints Map

| Endpoint | Method | Purpose |
| :--- | :---: | :--- |
| `/api/jd-automation` | `POST` | Calls `jd_parser.py` to scrape, parse, score CV, research company, and persist enriched job record. |
| `/api/jd-automation/history` | `GET` | Returns list of all stored JDs with enriched fields and complete `outreach_history`. |
| `/api/jd-automation/prompt` | `POST` | Streams AI email refinement suggestions via Ollama. |
| `/api/email` | `POST` | Dispatches SMTP outreach emails (with CV attachment), logs `emailBody` into `hr_contacts` & `jobs.outreach_history`, updates status to `"Outreach Sent"`. |
| `/api/outreach/phone` | `POST` | Formats WhatsApp `wa.me` links, logs `messageText` to `sent_phone_outreaches` and `outreach_history`. |

---

## 5. Audit Review & Recent Improvements

- **Full Message Body Retention**: Both `/api/email` and `/api/outreach/phone` now retain the complete `body` text (`emailBody` or `messageText`) in `outreach_history`.
- **Immediate UI Feedback**: Dispatching an email from either `JobClient.tsx` or `OutreachSuite.tsx` instantly updates local UI badges to **`OUTREACH SENT`**.
- **Follow-Up Workflow**: In `JdHistoryTab.tsx`, clicking **"Load for Follow-Up"** populates the stored job and contact info directly into the outreach editor with a pre-configured follow-up pitch draft.

---

## 6. Guidelines for Future Feature Extensions

1. **Adding New Outreach Channels (e.g., LinkedIn DM / Cold Call Notes)**:
   - Extend `OutreachHistoryEntry` interface in `types.ts`.
   - Include new `channel` identifier (`"linkedin"` | `"call_note"`) when appending to `outreach_history`.

2. **Automated Follow-Up Reminders**:
   - Use `lastOutreachDate` field on the `jobs` document to flag items where `Status === "Outreach Sent"` and `date > 7 days ago`.

3. **Component Sizing Rule**:
   - Keep all new sub-components under 250-300 lines of code by placing modular UI blocks in `jd-automation/components/`.
