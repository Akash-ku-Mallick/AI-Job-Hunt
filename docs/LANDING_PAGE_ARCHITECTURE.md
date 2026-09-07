# 🌲 AI-Job-Hunt-Agent Landing Page: Architecture & Technical Specification

## 1. Architectural Overview

The **AI-Job-Hunt-Agent Landing Page** is designed as a standalone, modular web application comprising:
1. **Frontend Client**: Built with **Vite + React 18/19 + TypeScript + Tailwind CSS**, powered by **Redux Toolkit (RTK Query)**, **React Hook Form**, **Zod**, and **i18next** (English, Hindi, Odia).
2. **Backend Server**: A lightweight, standalone **Node.js + Express + TypeScript** service providing contributor data, live project metrics, feedback/contact ingestion, and an **OpenAPI (Swagger) 3.0** specification.
3. **API Synchronization**: **RTK Query Codegen** (`@rtk-query/codegen-openapi`) automatically generates TypeScript interfaces and client RTK Query hooks directly from the backend's OpenAPI contract.

---

## 2. Directory Layout

```
landing/
├── client/                               # Frontend React Application
│   ├── index.html
│   ├── package.json
│   ├── tsconfig.json
│   ├── vite.config.ts
│   ├── tailwind.config.js
│   ├── openapi-config.ts                # RTK Query codegen configuration
│   ├── scripts/
│   │   └── translate.ts                  # Automated i18n translation & sync script
│   └── src/
│       ├── main.tsx                      # Root mount & Redux Provider (< 100 LOC)
│       ├── App.tsx                       # Top-level shell with Suspense & Layout (< 150 LOC)
│       ├── index.css                     # Tailwind imports & CSS variable bindings
│       ├── theme/
│       │   ├── tokens.ts                 # Nature-inspired color palette tokens (< 80 LOC)
│       │   └── ThemeContext.tsx          # Dynamic theme provider (< 100 LOC)
│       ├── i18n/
│       │   ├── config.ts                 # i18next initialization & language detection (< 60 LOC)
│       │   └── locales/
│       │       ├── en.json               # English translations
│       │       ├── hi.json               # Hindi translations
│       │       └── or.json               # Odia translations
│       ├── store/
│       │   ├── index.ts                  # Redux store configuration (< 60 LOC)
│       │   ├── api/
│       │   │   ├── emptyApi.ts           # Base RTK Query API slice (< 40 LOC)
│       │   │   └── generatedApi.ts       # Auto-generated RTK Query endpoints
│       │   └── slices/
│       │       └── uiSlice.ts            # UI state (locale, modals, mobile nav) (< 80 LOC)
│       ├── schemas/
│       │   └── feedbackSchema.ts         # Zod schema for feedback/waitlist (< 40 LOC)
│       ├── types/
│       │   └── landing.types.ts          # Core domain models (< 90 LOC)
│       └── components/
│           ├── common/                   # Reusable atomic UI components
│           │   ├── Button.tsx            # (< 80 LOC)
│           │   ├── Badge.tsx             # (< 50 LOC)
│           │   ├── Card.tsx              # (< 70 LOC)
│           │   ├── SectionHeading.tsx    # (< 60 LOC)
│           │   ├── SkeletonLoader.tsx    # (< 70 LOC)
│           │   └── LanguageSelector.tsx  # (< 90 LOC)
│           ├── layout/
│           │   ├── Navbar.tsx            # Header & responsive navigation (< 180 LOC)
│           │   └── Footer.tsx            # Footer, links, language switcher (< 160 LOC)
│           ├── hero/
│           │   ├── HeroSection.tsx       # Main value proposition & CTAs (< 200 LOC)
│           │   ├── HeroTerminal.tsx      # Simulated agent log output (< 180 LOC)
│           │   └── MetricBadges.tsx      # Fast metrics highlights (< 90 LOC)
│           ├── features/
│           │   ├── FeaturesSection.tsx   # Feature grid container (< 140 LOC)
│           │   └── FeatureCard.tsx       # Single feature card presentation (< 110 LOC)
│           ├── simulator/
│           │   ├── SimulatorSection.tsx  # Interactive Match Simulator (< 220 LOC)
│           │   ├── ScoreMeter.tsx        # Radial/bar score visualization (< 100 LOC)
│           │   └── PrepTopicsList.tsx    # Interview prep topic tags (< 70 LOC)
│           ├── architecture/
│           │   ├── ArchitectureSection.tsx # Interactive architecture diagram (< 210 LOC)
│           │   └── PipelineStep.tsx      # Step card with icons (< 90 LOC)
│           ├── contributors/
│           │   ├── ContributorsSection.tsx # Contributor grid with RTK Query (< 180 LOC)
│           │   ├── ContributorCard.tsx   # Contributor avatar, badges, links (< 140 LOC)
│           │   └── ContributorSkeleton.tsx # Loading state (< 60 LOC)
│           └── feedback/
│               ├── FeedbackSection.tsx   # React Hook Form + Zod form (< 230 LOC)
│               └── FormInput.tsx         # Reusable form field with errors (< 90 LOC)
│
└── server/                               # Backend Node.js + Express + TypeScript
    ├── package.json
    ├── tsconfig.json
    └── src/
        ├── index.ts                      # Server bootstrap & middleware (< 120 LOC)
        ├── routes/
        │   ├── contributors.route.ts     # Contributor metadata endpoint (< 120 LOC)
        │   ├── stats.route.ts            # Live repo statistics endpoint (< 90 LOC)
        │   └── feedback.route.ts         # Zod validated feedback submission (< 130 LOC)
        ├── schemas/
        │   └── feedback.schema.ts        # Zod validation schema (< 40 LOC)
        ├── docs/
        │   └── openapi.ts                # OpenAPI 3.0 specification definition (< 200 LOC)
        └── data/
            └── contributors.data.ts      # Maintainers and contributor profiles (< 90 LOC)
```

---

## 3. Strict 300 LOC Constraint & Code Splitting

Every source file and React component in the application is strictly enforced to **remain under 300 lines of code**. 

### Implementation Strategy:
1. **Lazy Loading by Route & Section**:
   All heavy sections (`FeaturesSection`, `SimulatorSection`, `ArchitectureSection`, `ContributorsSection`, `FeedbackSection`) are imported dynamically via `React.lazy()`:
   ```tsx
   const FeaturesSection = React.lazy(() => import('./components/features/FeaturesSection'));
   const SimulatorSection = React.lazy(() => import('./components/simulator/SimulatorSection'));
   const ContributorsSection = React.lazy(() => import('./components/contributors/ContributorsSection'));
   ```
2. **Suspense with Nature-Themed Skeletons**:
   Each lazy section is wrapped in `<Suspense fallback={<SkeletonLoader />}>` ensuring seamless rendering without layout shifts.
3. **Atomic Component Decomposition**:
   Large UI sections are decomposed into dedicated sub-components (e.g. `ScoreMeter`, `PrepTopicsList`, `ContributorCard`, `FormInput`) so each component handles a single concern.

---

## 4. Nature-Inspired Theme System

The design is grounded in natural, forest-inspired tones configured via decoupled design tokens.

### Token Definitions (`src/theme/tokens.ts`):
```typescript
export const NATURE_THEME = {
  deepForest: "#043915",     // Primary Dark: Deep pine, dark backgrounds, high contrast headers
  leafCanopy: "#4C763B",     // Primary Medium: Moss green, borders, secondary buttons, active cards
  softSage: "#B0CE88",       // Soft Accent: Sprout green, badges, pills, muted outlines
  sunlitFlora: "#FFFD8F",    // Highlight: Sunlit yellow-gold, CTAs, glows, key metrics, star ratings
  
  // Semantic Mappings (allowing instant 1-file theme swapping)
  bgPrimary: "#043915",
  bgSecondary: "#072610",
  surfaceCard: "rgba(76, 118, 59, 0.15)",
  borderSubtle: "rgba(176, 206, 136, 0.25)",
  accentGold: "#FFFD8F",
  textPrimary: "#F4F9F2",
  textMuted: "#B0CE88",
} as const;
```

### CSS Variables & Tailwind Integration:
The tokens are mapped to root CSS variables (`--color-forest`, `--color-canopy`, `--color-sage`, `--color-flora`) in `index.css`. Modifying the color scheme requires updating only `tokens.ts` without touching individual components.

---

## 5. Internationalization (i18n): English, Hindi & Odia

### Supported Languages:
- **English (`en`)**: Primary developer and international language.
- **Hindi (`hi`)**: Widely spoken across India.
- **Odia (`or`)**: Native language of Odisha, India (supporting the creator's cultural heritage and regional inclusivity).

### Translation Pipeline:
1. `src/i18n/locales/{en,hi,or}.json` contains structured translation keys:
   - `navbar`, `hero`, `features`, `simulator`, `architecture`, `contributors`, `feedback`, `footer`.
2. A dedicated translation script (`landing/client/scripts/translate.ts`) validates key parity across all language dictionaries and provides automated translations for missing keys.

---

## 6. API Synchronization with RTK Query Codegen

```
   ┌────────────────────────────────┐
   │ Express Server (src/docs/openapi.ts)
   │ Exposes OpenAPI 3.0 JSON Spec  │
   └───────────────┬────────────────┘
                   │
                   ▼ (npm run codegen)
   ┌────────────────────────────────┐
   │ @rtk-query/codegen-openapi     │
   │ - Reads OpenAPI Spec           │
   │ - Generates TypeScript Models  │
   │ - Generates RTK Query Hooks    │
   └───────────────┬────────────────┘
                   │
                   ▼
   ┌────────────────────────────────┐
   │ React Client                   │
   │ useGetContributorsQuery()      │
   │ useGetStatsQuery()             │
   │ useSubmitFeedbackMutation()    │
   └────────────────────────────────┘
```

1. **Backend Contract**: Express serves the OpenAPI spec at `http://localhost:5001/api-docs/json`.
2. **Codegen Configuration**: `openapi-config.ts` specifies the input schema and output destination (`src/store/api/generatedApi.ts`).
3. **Generated Hooks**: The client imports type-safe hooks without manually writing boilerplate fetching logic.

---

## 7. Form Management & Validation

- **Library**: `react-hook-form` paired with `@hookform/resolvers/zod`.
- **Validation Schema**:
  ```typescript
  export const feedbackSchema = z.object({
    name: z.string().min(2, "Name must be at least 2 characters"),
    email: z.string().email("Please provide a valid email address"),
    category: z.enum(["general", "feature_request", "contributor_inquiry", "bug_report"]),
    message: z.string().min(10, "Message must be at least 10 characters"),
  });
  ```
- **Error Handling**: Real-time inline field validation and animated success states.

---

## 8. Contributors Showcase Architecture

The Contributors feature highlights both GitHub maintainers and community contributors:
- **Backend Service**:
  - `GET /api/contributors`: Returns contributor profiles with avatars, contribution types (core, scraper, llm, frontend, docs), commit counts, and GitHub profiles.
- **Client Presentation**:
  - Filterable by contribution domain (Core Architecture, AI/LLM, Automation, Dashboard).
  - Interactive modal / card view with linkouts to GitHub repositories and commits.
