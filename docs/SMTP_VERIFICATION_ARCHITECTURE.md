# Apollo-Grade Real-Time SMTP Verification ("SMTP Tickling") & Catch-All Engine

This document details the architecture, protocol mechanics, and confidence scoring model implemented in the AI Job Hunt Agent for real-time email verification.

---

## 1. Overview & Problem Statement

When performing outreach to HR recruiters and talent acquisition leads, sending emails to non-existent addresses results in **hard bounces (550 User Unknown)**, degrading domain sender reputation and causing emails to be flagged as spam. Conversely, blindly trusting predicted emails or catch-all corporate domains leads to low deliverability.

To solve this, our system implements an **Apollo-grade silent verification engine** that validates email deliverability in real time without sending spam or alerting recipients.

---

## 2. Core Protocol Mechanics

```
                  +---------------------------------------+
                  |  Candidate HR Record & Target Domain  |
                  +---------------------------------------+
                                      |
                                      v
                  +---------------------------------------+
                  |     1. DNS / MX Record Resolution     |
                  |     - Queries priority MX hosts       |
                  |     - LRU Caching for zero latency    |
                  +---------------------------------------+
                                      |
                                      v
                  +---------------------------------------+
                  |  2. Catch-All Canary Detection Ping   |
                  |  - Sends RCPT TO: fakemail123@domain  |
                  |  - Classifies Accept-All mail servers |
                  +---------------------------------------+
                                      |
                +---------------------+---------------------+
                |                                           |
         (Standard MX Server)                      (Catch-All Server)
                |                                           |
                v                                           v
  +---------------------------+               +---------------------------+
  |  3. Real-Time SMTP Ping   |               | 4. AI Confidence Scoring  |
  |  - HELO -> MAIL FROM      |               | - Schema popularity rank  |
  |  - RCPT TO: candidate     |               | - Role/Seniority alignment|
  |  - QUIT (No email body!)  |               | - Historical deliverability|
  +---------------------------+               +---------------------------+
                \                                           /
                 +--------------------+--------------------+
                                      |
                                      v
                  +---------------------------------------+
                  | 5. Final Classification & Score       |
                  | - Deliverable (90-100%)               |
                  | - Catch-All (65-80%)                  |
                  | - Undeliverable (0%)                  |
                  +---------------------------------------+
```

---

## 3. Step-by-Step Verification Protocol

### Step 1: DNS & MX Record Lookup
Before establishing socket connections, the module queries DNS records for the domain's Mail Exchange (`MX`) hosts.
- **Tooling**: Uses `dns.resolver.resolve(domain, 'MX')`.
- **Priority Ranking**: Sorts MX servers by preference number (lowest integer = primary mail server).
- **Caching**: Maintains an in-memory DNS lookup cache to eliminate redundant queries across multiple candidates at the same company.

### Step 2: Real-Time SMTP Ping ("SMTP Tickling")
To check whether a specific mailbox exists without delivering an actual message:
1. Opens a socket connection to the primary MX host on port **25** (with port 587/465 fallback).
2. Sends `EHLO verifier.jobhunt-agent.ai` / `HELO`.
3. Sends `MAIL FROM: <verifier@jobhunt-agent.ai>`.
4. Sends `RCPT TO: <candidate@company.com>`.
5. Analyzes the raw server response code:
   - **`250` / `251` OK**: The mailbox exists and is active.
   - **`550` / `551` / `552` / `553` User Unknown**: The mailbox does not exist.
   - **`421` / `450` / `451` Greylisting / Rate Limit**: Temporary error or anti-spam protection.
6. **SILENT QUIT**: Immediately sends `QUIT` or closes the socket connection **BEFORE** sending `DATA` or any message body. The candidate never receives any notification or email.

### Step 3: Catch-All & Firewall Handling (Canary Ping)
Many enterprise mail servers (e.g. Microsoft 365, Google Workspace, Proofpoint) are configured as **Catch-All (Accept-All)**, replying `250 OK` to any address to prevent directory harvesting.

To handle Catch-All domains:
1. **Canary Ping**: The system generates a randomized non-existent address (e.g. `nonexistent_canary_x987y654@company.com`).
2. Performs an SMTP tickle on the canary address.
3. If the server replies `250 OK` to the fake address, the domain is flagged as **`is_catch_all = True`**.

---

## 4. AI Confidence Score Heuristics

For Catch-All domains or when direct SMTP tickling encounters firewalls, the engine calculates a **0–100% AI Confidence Score** based on weighted metrics:

| Metric Factor | Condition / Criteria | Impact |
| :--- | :--- | :--- |
| **SMTP Response** | Server returned explicit `250 OK` on non-catch-all server | **+40%** |
| **Email Schema Rank** | Pattern is `first.last@domain` or `first@domain` | **+30%** |
| **Role Alignment** | Candidate title matches HR/Recruiter/Talent Acquisition | **+15%** |
| **MX Health** | Active primary MX host with valid A record | **+10%** |
| **Company Website** | Resolved active corporate domain | **+5%** |
| **Catch-All Flag** | Domain accepts all emails (Canary `250 OK`) | Standardized to **65–80%** max |
| **Bounced Record** | Previously recorded failed attempt in MongoDB | Set to **0% (Blocked)** |

---

## 5. Classification Categories

Each verified email address is assigned one of three status labels:
1. **`deliverable` (Confidence 90-100%)**: Confirmed active mailbox via direct SMTP `250 OK` on a non-catch-all server.
2. **`catch_all` (Confidence 65-80%)**: Server accepts all incoming mail. High confidence schema pattern matches company convention.
3. **`undeliverable` (Confidence 0%)**: Server returned `550 User Unknown` or failed DNS MX lookup.

---

## 6. Integration API & Data Model

HR contact records in MongoDB `hr_contacts` are augmented with the following verification metadata fields:

```json
{
  "firstName": "Priyanka",
  "lastName": "Yadav",
  "company_name": "Nice Overseas Service",
  "proEmail": "priyanka.yadav@niceoverseasservice.com",
  "emailConfidence": 95,
  "verificationStatus": "deliverable",
  "isCatchAll": false,
  "smtpStatus": "250 OK - Mailbox Active",
  "mxHost": "mail.niceoverseasservice.com",
  "verifiedAt": "2026-08-11T00:20:00Z"
}
```
