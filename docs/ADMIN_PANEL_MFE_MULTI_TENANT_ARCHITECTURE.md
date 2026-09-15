# Next.js Multi-Tenant & Micro-Frontend (MFE) Admin Architecture
## Enterprise Specification with HR Enrichment Pipeline, SMTP Verification & Crowdsourced Data Commons

---

## 1. Executive Summary

As the **AI Job Hunt Agent** transitions from a personal productivity bot to a multi-tenant enterprise recruitment and job application platform, its frontend and service architecture must evolve to satisfy three core requirements:

1. **Micro Frontend (MFE) Decoupling**: Separating high-velocity candidate workflows, high-security administrator operations, and public marketing experiences into independently deployable, fault-isolated Next.js applications.
2. **Robust Multi-Tenancy**: Providing strict tenant data isolation (organizations, teams, individual candidates) while supporting custom domains, subdomains (`tenant.jobhunt.io`), and tiered resource quotas.
3. **Global HR Intelligence & Verification Commons**: Harnessing the platform's Apollo-grade SMTP verification engine, crowdsourced deliverability feedback (`VALID`, `BOUNCED`, `WRONG_PERSON`), and recruiter contributions into a centralized administrative moderation and curation hub.

This document serves as the authoritative architectural specification for the platform's multi-tenant micro-frontend transformation and admin operations console.

---

## 2. High-Level System Topology

```mermaid
graph TD
    Client["Client Browsers / End Users & Admins"] --> Ingress["Cloudflare Edge / Nginx Reverse Proxy"]
    
    subgraph RoutingLayer["Next.js Domain & Tenant Ingress Layer"]
        Ingress -->|"app.jobhunt.io or [tenant].jobhunt.io"| TenantApp["Next.js App: Tenant Dashboard (/app)"]
        Ingress -->|"admin.jobhunt.io or jobhunt.io/admin"| AdminApp["Next.js App: Admin & Ops Console (/admin)"]
        Ingress -->|"jobhunt.io (Root)"| LandingApp["Next.js App: Marketing & Landing"]
    end

    subgraph CoreServices["Shared Micro-Service Modules (Turborepo Monorepo)"]
        TenantApp --> SharedAuth["@shared/auth (Wildcard JWT + RBAC)"]
        AdminApp --> SharedAuth
        
        TenantApp --> ScopedDB["@shared/db (Tenant-Scoped Data Access)"]
        AdminApp --> GlobalDB["@shared/db (Global Data Commons & Platform Admin)"]
        
        TenantApp --> SharedUI["@shared/ui (Component System & Design Tokens)"]
        AdminApp --> SharedUI
        LandingApp --> SharedUI
    end

    subgraph DataPartitioning["Multi-Tenant Database Architecture (MongoDB)"]
        GlobalDB --> GlobalCommons[("Shared Global Data Commons<br/>• Verified Companies & MX Patterns<br/>• Global HR Contacts (adminApproved)<br/>• Deliverability & Bounce Intelligence")]
        ScopedDB --> TenantStore[("Tenant Isolated Store (tenantId)<br/>• Candidate Resumes & JDs<br/>• Sent Email History & Notes<br/>• IHRUserInteraction Records")]
    end

    subgraph ExecutionPlane["Workers & Automation Daemons"]
        AdminApp --> VerifierDaemon["SMTP Verifier & Catch-All Engine (Port 25/587)"]
        TenantApp --> HRPipeline["hr_pipeline.py (Batch CSV Enrichment)"]
        TenantApp --> PythonScrapers["authenticated_scraper.py & jd_parser.py"]
    end
```

---

## 3. Micro Frontend (MFE) Architecture Strategy

Next.js provides native primitives for micro frontends. Rather than relying on fragile runtime Webpack Module Federation that struggles with React Server Components (RSC) and Server Actions in React 19 / Next.js 15+, we adopt **Next.js Multi-Zones** combined with **Turborepo Monorepo Isolation**.

### Architecture Comparison Matrix

| Evaluation Dimension | Option A: Next.js Multi-Zones (`rewrites`) | Option B: Decoupled Subdomains (`admin.domain.com`) | Option C: Webpack Module Federation |
| :--- | :--- | :--- | :--- |
| **Routing Model** | Unified single domain: `/`, `/app/*`, `/admin/*` | Multi-domain: `jobhunt.io`, `app.jobhunt.io`, `admin.jobhunt.io` | Single domain, runtime container loading |
| **Authentication Sharing** | Native (same origin, shared cookies) | Streamlined via wildcard cookies (`.jobhunt.io`) | Complex (runtime auth propagation) |
| **Fault Isolation** | High (distinct Node.js processes per zone) | Highest (completely separate DNS & infrastructure) | Medium (runtime host crash vulnerability) |
| **App Router & RSC Compatibility** | 100% Native | 100% Native | Prone to breaking across RSC boundaries |
| **Deployment Independence** | Each zone has its own CI/CD pipeline | Each subdomain has its own CI/CD pipeline | Manifest coordination required |
| **Recommended Stance** | **Standard / Staging Deployment** | **Production Enterprise Tier** | **Not Recommended for Next.js 15+** |

### Monorepo Structure (`pnpm-workspace.yaml`)

```text
ai-job-hunt-agent/
├── apps/
│   ├── dashboard/                # Tenant candidate dashboard (Next.js - Port 3000)
│   ├── admin/                    # Admin & HR Intelligence Console (Next.js - Port 3001)
│   └── landing/                  # High-speed public marketing portal (Next.js - Port 3002)
├── packages/
│   ├── database/                 # Shared MongoDB client, Tenant query wrappers, Schemas
│   ├── auth/                     # Wildcard JWT session, RBAC middleware, cookies
│   ├── ui/                       # Shared Tailwind/Radix components (tables, badges, charts)
│   ├── hr-enrichment-sdk/        # Shared email permutation, SMTP verification interfaces
│   └── config/                   # Shared TypeScript and ESLint configurations
├── workers/                      # Python daemons (scraper, jd_parser, hr_pipeline, email_watcher)
├── package.json
└── turbo.json
```

---

## 4. Next.js Multi-Tenant Ingress & Routing Engine

### Domain Resolution Hierarchy
1. **System Admin Zone**: `admin.jobhunt.io` or `jobhunt.io/admin/*`
2. **Tenant Custom Domain**: `careers.acmecorp.com` (verified via CNAME)
3. **Tenant Subdomain**: `[tenantSlug].jobhunt.io`
4. **Default Candidate App**: `app.jobhunt.io`
5. **Marketing Website**: `jobhunt.io`

### Next.js Edge Middleware Pipeline (`middleware.ts`)

```mermaid
sequenceDiagram
    autonumber
    actor User as Client Request
    participant MW as Next.js Middleware
    participant Cache as Redis / In-Memory Tenant Cache
    participant DB as MongoDB (tenants Collection)
    participant Route as Next.js App Route

    User->>MW: GET https://acme.jobhunt.io/hr-pipeline
    MW->>MW: Extract hostname: "acme.jobhunt.io"
    MW->>MW: Check for reserved keywords ("admin", "api", "www")

    alt Hostname is "admin.jobhunt.io" OR path is "/admin"
        MW->>MW: Validate Session JWT (Role == 'SUPERADMIN')
        alt Non-Admin
            MW-->>User: 403 Forbidden or Redirect /login
        else Authorized
            MW->>Route: Rewrite to /admin/*
        end
    else Hostname is Tenant Subdomain ("acme")
        MW->>Cache: Lookup tenant by slug: "acme"
        alt Cache Miss
            MW->>DB: Query Tenant where slug = "acme"
            DB-->>MW: Return Tenant Record
            MW->>Cache: Cache Tenant Record (TTL 5 min)
        end
        MW->>Route: Rewrite to /_tenant/acme/hr-pipeline
        MW->>Route: Set Headers: x-tenant-id, x-tenant-slug, x-tenant-plan
    end
    Route-->>User: Rendered Multi-Tenant View
```

---

## 5. Hybrid Multi-Tenant Data Commons Model

To balance tenant privacy with the exponential network effects of an Apollo-grade recruiter directory, the database adopts a **Hybrid Partitioning Architecture**:

```
┌────────────────────────────────────────────────────────────────────────┐
│                        MONGODB DATABASE ATLAS                          │
├────────────────────────────────────┬───────────────────────────────────┤
│        SHARED GLOBAL COMMONS       │     TENANT-ISOLATED DATA STORE    │
│  (Readable by all active tenants)  │ (Enforced by tenantId partition)  │
├────────────────────────────────────┼───────────────────────────────────┤
│ • Verified Corporate Domains       │ • Candidate Resumes & CVs         │
│ • Company MX Pattern Schemas       │ • Tailored Job Descriptions (JDs) │
│ • Public HR Contacts               │ • Sent Email Outreach History     │
│   (adminApproved == true)          │ • Private Candidate Notes         │
│ • Collective Deliverability Scores │ • IHRUserInteraction Records      │
│ • Crowdsourced Feedback Aggregates │ • User Integration Credentials    │
└────────────────────────────────────┴───────────────────────────────────┘
```

### TypeScript Data Contracts (`@shared/database`)

```typescript
// Shared Global Recruiter Record
export interface IHRContactRecord {
  _id: ObjectId;
  isGlobal: boolean;                      // True = accessible across all tenants
  tenantId?: ObjectId;                   // Present only if tenant-private draft
  company_name: string;
  normalized_company: string;
  company_website?: string;
  job_title?: string;
  occupation?: string;
  emails: IHREmailItem[];                 // Multi-email list with validationStatus & confidence
  
  // Admin Curation & Moderation
  adminApproved: boolean;
  adminReviewedBy?: ObjectId;
  adminReviewedAt?: Date;
  verificationStatus: EmailValidationStatus; // 'admin_approved' | 'pending_admin_review' | etc.
  
  // Crowdsourced Intelligence Aggregates
  feedbackMetrics: {
    validVotes: number;
    invalidVotes: number;
    bounceCount: number;
    lastFeedbackAt?: Date;
  };
  feedbackHistory?: IEmailFeedbackEntry[];
  contributedBy?: {
    userId: ObjectId;
    tenantId: ObjectId;
    userEmail: string;
  };
  createdAt: Date;
  updatedAt: Date;
}

// Strictly Isolated Tenant-User Interaction
export interface IHRUserInteraction {
  _id: ObjectId;
  tenantId: ObjectId;                    // Strict tenant discriminator
  userId: ObjectId;
  contactId: ObjectId;                   // Reference to global or tenant HR contact
  emailSent: boolean;
  lastEmailSentDate?: string;
  sentEmailsHistory?: any[];
  myEmailFeedback?: Record<string, 'VALID' | 'BOUNCED' | 'WRONG_PERSON'>;
  privateNotes?: string;
  updatedAt: Date;
  createdAt: Date;
}

// Tenant Organization Record
export interface ITenant {
  _id: ObjectId;
  name: string;
  slug: string;                          // e.g. "acme" -> acme.jobhunt.io
  customDomain?: string;                 // e.g. "jobs.acmecorp.com"
  status: 'ACTIVE' | 'SUSPENDED' | 'TRIAL' | 'ARCHIVED';
  plan: 'FREE' | 'STARTER' | 'PRO' | 'ENTERPRISE';
  quotas: {
    maxUsers: number;
    monthlyScrapes: number;
    monthlyAiTokens: number;
    monthlyEmails: number;
    monthlyHREnrichments: number;
    maxConcurrentBrowsers: number;
  };
  usage: {
    currentScrapes: number;
    currentAiTokens: number;
    currentEmails: number;
    currentHREnrichments: number;
    activeBrowsers: number;
  };
  createdAt: Date;
  updatedAt: Date;
}
```

---

## 6. Admin Panel Functional Architecture

The Admin Console (`apps/admin`) is designed for platform operators, reliability engineers, and community data moderators.

```text
Admin Portal
├── /admin (Executive Overview & Telemetry)
│   ├── Platform KPIs: Active Organizations, Monthly Recurring Revenue, Verified HR Pool Size
│   ├── Pipeline Health: Active Python Workers, SMTP Verification Latency, noVNC Displays
│   └── Live Event Stream: Real-time user signups, enrichment jobs, high-bounce alerts
│
├── /admin/hr-enrichment (HR Intelligence & Moderation Hub)
│   ├── 1. Verification Moderation Queue (/admin/hr-enrichment/queue)
│   │   ├── Table of contacts with status "pending_admin_review"
│   │   ├── Side-by-side Inspection: Raw CSV Inputs, LinkedIn Profile, SMTP Ping Results
│   │   └── Bulk Actions: "Approve to Global Commons", "Reject & Blacklist", "Re-test Port 25 Ping"
│   │
│   ├── 2. Deliverability & Bounce Intelligence (/admin/hr-enrichment/bounces)
│   │   ├── Real-time Crowdsourced Feedback: Log of user-reported 'BOUNCED' & 'WRONG_PERSON'
│   │   ├── Domain Reputation Tracker: Identify corporate mailservers rejecting probe connections
│   │   └── Catch-All Canary Analytics: Global ratio of Accept-All mail servers vs standard MX
│   │
│   └── 3. Corporate Domain & Pattern Governance (/admin/hr-enrichment/domains)
│       ├── Domain Pattern Registry (e.g., google.com -> {first}.{last}; amazon.com -> {last}{first_initial})
│       └── Domain Blacklist (disposable email domains, known spam-traps, honeypots)
│
├── /admin/tenants (Tenant & Organization Management)
│   ├── Organization Directory with Quota Consumption Meters
│   ├── Plan Allocator: Upgrades, overrides, custom AI token quotas
│   ├── Custom Domain Verification: Automated CNAME and SSL challenge verification
│   └── Tenant Impersonation: 1-click audit-logged login as target tenant for customer support
│
├── /admin/pipeline (Worker Daemons & Automation Infrastructure)
│   ├── Live Worker Supervision: hr_pipeline.py, authenticated_scraper.py, email_watcher.py
│   ├── SMTP Socket Pool Monitor: Connection rate-limiting to prevent IP blacklisting
│   ├── noVNC Browser Pool: Active Xvfb sessions (:101, :102) and active WebSocket tunnels
│   └── Master Circuit Breaker: Emergency Pause Switch (`.pipeline_pause`)
│
├── /admin/users (Cross-Tenant Identity & RBAC)
│   ├── User Directory with filter by Tenant, Role, and Status
│   ├── Role Assigner: SUPERADMIN, TENANT_ADMIN, RECRUITER, CANDIDATE
│   └── Security Actions: Revoke refresh tokens, force MFA, audit session IPs
│
└── /admin/audit-logs (Enterprise Security & Compliance)
    └── Immutable audit trails for tenant impersonations, contact approvals, and plan changes
```

---

## 7. Role-Based Access Control (RBAC) Matrix

| Capability | SUPERADMIN | TENANT_ADMIN | RECRUITER / CANDIDATE |
| :--- | :---: | :---: | :---: |
| **Manage Platform Tenants & Plans** | Yes | No | No |
| **Approve / Reject HR Recruiter Pool** | Yes | No | No |
| **View System Infrastructure & Daemons** | Yes | No | No |
| **Tenant Impersonation Mode** | Yes | No | No |
| **Manage Tenant Team Members** | Yes | Yes (Own Tenant) | No |
| **Execute Batch CSV Enrichment** | Yes | Yes (Quota Bound) | Yes (Quota Bound) |
| **Send Email Outreach to HR** | Yes | Yes (Own Config) | Yes (Own Config) |
| **Submit New HR Recruiter to Review** | Yes | Yes | Yes |
| **Flag Email Deliverability (Vote)** | Yes | Yes | Yes |
| **View Private Outreach Logs** | Yes (Via Audit) | Yes (Tenant Only) | Yes (Own Records) |

---

## 8. Implementation Roadmap

### Phase 1: Core Multi-Tenant Database & Partitioning
- Update `models.ts` with `IHRContactRecord`, `IHRUserInteraction`, `ITenant`, and `ITenantQuotas`.
- Create compound indexes on MongoDB: `{ tenantId: 1, createdAt: -1 }`, `{ slug: 1 }`, and `{ "emails.email": 1 }`.
- Develop migration script `scripts/migrate-tenant-commons.js` to backfill legacy users into a Default Tenant and categorize existing HR contacts into the Global Commons.

### Phase 2: Turborepo Monorepo & MFE Infrastructure
- Initialize Turborepo configuration (`turbo.json`, `pnpm-workspace.yaml`).
- Extract `@shared/database`, `@shared/auth`, and `@shared/ui`.
- Stand up `apps/admin` Next.js skeleton linked to shared packages.
- Configure Next.js Multi-Zone rewrites for single-origin unified routing.

### Phase 3: HR Intelligence & Verification Console (`/admin/hr-enrichment`)
- Build **Verification Moderation Queue UI** for records in `pending_admin_review`.
- Implement review APIs (`/api/admin/contacts/approve`, `/api/admin/contacts/reject`).
- Build **Deliverability & Bounce Dashboard** to track crowdsourced feedback (`BOUNCED`, `WRONG_PERSON`).
- Build **Corporate Domain Pattern Editor** to calibrate MX permutation formulas.

### Phase 4: Tenant & User Governance
- Build Tenant Directory with quota meters and search filters.
- Implement Tenant Creation modal with automated slug collision prevention.
- Implement secure, short-lived Tenant Impersonation tokens with top-bar warning banners.
- Build User Management directory with RBAC elevation controls.

### Phase 5: Pipeline Worker & Resource Telemetry
- Build worker status API reading daemon PIDs, `.pipeline_status.json`, and noVNC ports.
- Integrate circuit-breaker controls (`.pipeline_pause`).
- Build Groq LLM and SMTP socket usage visualization charts.

---

## 9. Verification & Quality Assurance Plan

### Automated Test Specifications
1. **Tenant Isolation Verification**:
   - Create two isolated tenants: `Tenant A` and `Tenant B`.
   - Ensure `Tenant A` cannot read or mutate `Tenant B`'s candidate resumes, JDs, or `IHRUserInteraction` logs.
2. **Moderation Lifecycle Test**:
   - Submit an HR contact from `Tenant A` with `pending_admin_review`.
   - Verify `Tenant B` cannot see it in general queries.
   - Superadmin approves the contact via `/api/admin/contacts/approve`.
   - Verify the contact is now visible in the Global Commons to `Tenant B`.
3. **RBAC Guard Enforcement**:
   - Attempt access to `/admin` and `/api/admin/*` using a `candidate` or `tenant_admin` JWT token.
   - Assert `403 Forbidden` response.
4. **Middleware Ingress Test**:
   - Send requests with `Host: acme.localhost:3000`.
   - Assert `x-tenant-slug: acme` is injected and routed to `/_tenant/acme/*`.

### Manual Test Scenarios
1. **End-to-End Moderation**:
   - Standard user drops CSV in `/hr-pipeline` containing unknown HR recruiter.
   - Recruiter flags as `pending_admin_review`.
   - Log into `/admin/hr-enrichment/queue` as Superadmin.
   - Click **Approve to Global Commons**; verify contact appears in all tenant search results.
2. **Crowdsourced Deliverability Feedback**:
   - Mark an outreach as `BOUNCED` in the candidate dashboard.
   - Check `/admin/hr-enrichment/bounces` and verify the bounce metrics counter increments immediately.
3. **Tenant Impersonation Session**:
   - In `/admin/tenants`, click **Impersonate Tenant**.
   - Confirm seamless redirection to the tenant's view with an persistent top notification bar ("Impersonating Tenant: Acme Corp").
   - Click "Exit Impersonation" and verify return to the Admin Console.
