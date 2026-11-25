# HR finder

One module (`hr_finder/`) that returns **one target recruiter and one email** for a job. It is
the only recruiter-lookup logic: the MCP tools, the automation worker and the dashboard all call it.

## Passes

| Pass | Budget | What it does |
|---|---|---|
| 1. Fast (no AI) | <= 100 ms in-process, warm connection | Extract a contact from the job post (regex only). **One** Mongo round trip (`$facet`/`$or`) fetches a matching existing contact and the company's enriched contacts. Post contact already stored and identical -> no write. Post contact new -> insert in the standard `hr_contacts` format, label `untested`. No post contact -> best enriched contact for the company: `verified` is used as is; anything else is used now and verified once in the background. |
| 2. AI | 500-800 ms | Only when pass 1 has no usable email **and** there is something to choose from (stored people at the company, a person named in the post, or a known email pattern). One fast Groq call (JSON, small prompt, hard timeout 1.5 s). Output: the one person to target, a one-line reason, and the email built from the known pattern. Label `likely`. Never `verified`. With nothing to choose from the call is skipped (0 ms). |
| 3. Background | seconds | Every job that ends pass 1/2 without an email queues this (unless `persist=False`), plus "verify once". Steps, in order: company domain (cache -> job post -> contacts -> **derived** from the name -> web search -> Apollo organization lookup) -> person + email (**Apollo** -> web search for public recruiter profiles -> pattern + SMTP). The result is saved (`company_domains` + `hr_contacts`) so pass 1 finds it next time. |

Pass 1 never does SMTP or web calls. SMTP verification takes 1-3 s and always runs in pass 3.

Notes on the passes as built:

- The pass-1 read is one `hr_contacts` aggregate (`$or` on company / post emails / profile links, plus
  `$unionWith` for the `company_domains` row and, first time per user, the user's own addresses). Company
  contacts are cached in the process for 10 minutes, so a repeat call for the same company does no read.
- `hr_contacts` is one pool shared by every user (the dashboard keeps per-user state in `hr_user_interactions`;
  `jd_parser.py` stores contacts without a `userId`). The finder never filters it by `userId`; only the user's own
  addresses and `hr_finder_tasks` are per user. Before a contact is inserted the pool is searched for its address
  (case-insensitive); an address already stored is reused, never copied.
- A job given as a ReferenceURL string costs one extra `jobs` read; it is counted in `timingsMs.total`,
  not in `pass1`.
- A person named in the post plus a known company pattern gives a `likely` address in pass 1 with no AI
  call (`pass: "job_post"`). Without a pattern the person is handed to pass 3, which looks for exactly that
  person (Apollo `people/match` by name + domain first, then pattern + SMTP).
- Pass 2 only reports the `likely` address; it is written to the contact by the background check.
- Pass 2 models: `llama-3.1-8b-instant` (override with `HR_FINDER_MODEL`), then `openai/gpt-oss-20b`, then
  `groq_client.GROQ_ROTATION_POOL`. A model the key cannot use (HTTP 404) is remembered for 24 h (temp file,
  keyed by a hash of the key), the model that answered last is tried first. On HTTP 429: one retry on the same
  model when `Retry-After` <= 0.4 s, otherwise the next model. Everything stays inside the 1.5 s limit.

### Shared mailboxes

`hr@`, `careers@`, `jobs@`, `recruitment@`, `talent@`, `info@` ... are reported as `contact.kind = "mailbox"`
with `title: null`, a reason that says it is a shared hiring mailbox, and a warning. (The synthetic title
"Recruiting / Hiring Team" is no longer written or returned.) When the post only gives a mailbox and a named
recruiter with an address of the **same or better** label is stored for the company, the person is returned
instead (`pass: "database"`). A mailbox printed in the post beats a guessed personal address (`likely`,
catch-all `unverifiable`, old permutation guesses).

### Pass 3 in detail

1. **Company domain.** Cache (`company_domains`), then an address or link in the post, then contacts' real
   addresses. Then the free **derived resolver** (`hr_finder/domains.py`): candidate domains from the
   normalized name (legal/industry suffixes dropped; joined and whole-name forms x `.com .in .io .ai .co.in
   .co .tech .net .org`, at most 12), MX checked in parallel, homepages fetched in parallel (https, 4 s,
   200 KB, at most 6) and accepted only when `<title>` / `og:site_name` / the visible text carries the
   company's distinctive word(s). Parked / for-sale pages and job boards are rejected. Source `derived`.
   When another candidate also matches, or has MX but cannot be read, the answer is flagged "not certain" and a
   web search is asked to settle it. Then a **web search** for the official site: a result is accepted when the
   domain's label *is* the company name (`expediagroup.com` for Expedia); a label that only contains a word of
   the name (`oneelevate.com` for "Nex Elevate") needs a homepage titled with the exact name and, when the job
   has a location, that location on the page. Last, the Apollo organization lookup (see below).
2. **Person.** Apollo first (below). Otherwise public LinkedIn profiles from the web search plus stored
   contacts without an address. Only people with **recruiter / HR / talent / people-ops evidence** in their
   title are eligible; for a small company (<= 50 employees per Apollo, or <= 5 profiles found) a founder / CTO /
   hiring or engineering manager is accepted too. Nobody eligible -> no person is returned and no SMTP probe is
   spent. Profile titles are parsed strictly ("Name - Title - Company"; the company must be in the company
   segment, in "Title at Company", or in the snippet's current-position text; roles longer than 80 characters
   or written as a sentence are dropped).
3. **Email.** Known pattern first, then common patterns (at most 4 addresses), SMTP-checked. When every
   address of the first recruiter is rejected, one more recruiter profile is tried.
4. **Web search engines** (`hr_finder/search.py`): DuckDuckGo HTML, Bing RSS, Tavily last. An engine that
   answers with a bot challenge (DuckDuckGo: HTTP 202 "anomaly" page) is skipped for 30 minutes. Results are
   filtered for relevance (must mention the company) because Bing returns unrelated filler to bot-like
   traffic and ignores `site:` at times. Results are cached 30 days. Per-run call budget:
   `HR_FINDER_SEARCH_CALLS` (free engines, default 6) and `HR_FINDER_TAVILY_CALLS` (default 2).

## Apollo.io source (`hr_finder/apollo.py`)

| | |
|---|---|
| Key | `APPOLO_API_KEY` or `APOLLO_API_KEY` in `.env`. No key -> the source is skipped silently. The key is never logged or returned; only its last 4 characters are shown. |
| Calls | Header `x-api-key`, base `https://api.apollo.io/api/v1`, 8 s timeouts, >= 1 s between calls. |
| People search (free) | `POST mixed_people/api_search` (fallback `mixed_people/search`) by domain / organization id, `person_titles` = recruiter, talent acquisition, human resources, hr, people operations, hiring; the job's city; `per_page` 10. Returns no emails. If the city gives nothing, one more search without it. |
| Reveal (1 credit) | `POST people/match` for the **single** best-ranked person (Apollo id), or by name + domain for a person named in the post. `reveal_personal_emails=false`. A name match that returns somebody else is discarded. |
| Label mapping | `verified` -> `verified` (evidence "Apollo: verified", no SMTP probe); `likely to engage` / `guessed` / `extrapolated` -> `likely` (one SMTP probe of that address may raise it to `verified` or reject it); `unavailable` / missing -> no email, pass 3 continues with pattern + SMTP for that person. |
| Organization (1 credit) | `organizations/enrich?domain=` or `mixed_companies/search` by name -> primary domain, organization id, employee count; stored in `company_domains` with `domainSource: "apollo"`. Because it costs a credit it runs only after the free derived resolver and the web search found nothing. |
| Credit cap | `APOLLO_DAILY_CREDIT_CAP` (default 10 per UTC day) counts reveals + organization lookups in `hr_finder_usage` `{_id: "apollo:<YYYY-MM-DD>", reveals, searches, orgLookups}`. Cap reached -> no reveal, pass 3 falls back to web search. Never a reveal for a company that already has a verified contact. Searches, matches and lookups are cached 30 days in `hr_finder_search_cache`. |
| Errors | 401 -> source off for the process. 403 "not accessible on your plan" -> remembered per endpoint in `hr_finder_usage` `{_id: "apollo:endpoints"}` for 7 days and not called again. 422 -> skipped. 429 -> source unavailable for 15 minutes or `Retry-After` (also stored, `{_id: "apollo:state"}`). |
| Read-only | `persist=False` -> no Apollo call at all unless `allow_paid=True` (`tasks.run_search_now(db, job, allow_paid=True)`; used by the benchmark). |
| Status | `python -m hr_finder.cli apollo-check` / MCP tool `apollo_status()`: `GET users/api_profile`, returns `{keyPresent, keyHint, ok, status, profile (credit figures only), rateLimits, endpoints, usageToday, dailyCreditCap, note}`. |

**Plan note (checked 2026-10-03 with the configured key):** the key is valid (Free plan, 85 credits) but
Apollo answers HTTP 403 `API_INACCESSIBLE` ("not included in your Free plan") for `mixed_people/api_search`,
`mixed_people/search`, `mixed_companies/search` and `people/match`. Only `users/api_profile` works. On this
plan the source therefore adds nothing; it starts working without code changes once the plan includes API
access. `organizations/enrich` was not called.

## Verifalia deliverability check (`hr_finder/verifalia.py`)

Our SMTP probe runs from this machine's IP, and Microsoft 365, Mimecast, Proofpoint and others often refuse it,
so many addresses end up `unverifiable` or `untested`. [Verifalia](https://verifalia.com/developers) checks from
its own servers.

- **When:** only after our probe could not judge an address (blocked network, no answer, DNS failure), never for a
  known catch-all server (Verifalia would only say "catch-all" too). Up to 2 paid checks per lookup: a built
  candidate Verifalia calls dead is marked `invalid` and the next one is tried. Also on demand: **Check
  deliverability** on a Recruiter Finder result (`POST /api/hr-finder/verify`, `python -m hr_finder.cli check`),
  and inside the MCP `verify_email_contact` tool when SMTP says "unknown".
- **Mapping:** Deliverable -> `verified`; Undeliverable -> `invalid`; Risky catch-all -> `unverifiable`;
  Risky disposable / honeypot / parked -> `invalid`; Unknown -> `unverifiable`. Role accounts and free providers
  are noted in the evidence.
- **Budget:** Standard quality (1 credit). The free plan has 25 credits a day; `VERIFALIA_DAILY_CAP` (default
  25) caps our use per UTC day (`hr_finder_usage`, `verifalia:<day>`). HTTP 402 (no credits) pauses Verifalia
  until the next UTC day. Read-only lookups (`persist=False`) never spend a credit.
- **Cache:** every answer is kept 30 days per address in `email_checks` (shared by all users), so an address
  is never paid for twice; "Check again" on a cached answer forces a new check.
- **Credentials:** `VERIFALIA_USERNAME` / `VERIFALIA_PASSWORD` (a dedicated Verifalia user with only the
  email-validations permission). Never logged. `python -m hr_finder.cli verifalia-status` shows today's use and
  the account balance. Tests set `HR_FINDER_NO_VERIFALIA=1`.

## Saved result and manual emails

- **Saved on the job:** the latest result is kept in `jobs.recruiterFinder` (after a dashboard lookup, a finished
  background task, a deliverability check of that address, or a manual add), so the job card shows it after a
  reload without a new lookup or credit. "Find again" reuses stored contacts and earlier checks.
- **Add email** on the job card (`POST /api/hr-finder/manual`, `python -m hr_finder.cli add --job-ref R
  --user-id U --email E [--name N] [--title T] [--no-check]`): the address is stored in `hr_contacts` with
  `contactSource: "manual"` (tag `MANUAL_ENTRY`), ranks first in later lookups for that company, is checked unless
  `--no-check`, and becomes the job's saved result.

## Email labels

| Label | Meaning | Auto-send |
|---|---|---|
| `verified` | Mail server accepted the address (not a catch-all), or Apollo reports it as verified | yes |
| `likely` | Built from a pattern seen on other real addresses at the domain, or Apollo's unverified guess | no |
| `untested` | Found (job post, CSV, manual) but not checked yet | no |
| `unverifiable` | Catch-all domain or the server would not answer | no |
| `invalid` | Mail server rejected it | never used |

An email printed in a job post starts as `untested` and becomes `verified` only after the SMTP check.

SMTP check (`hr_finder/verify.py`): a random canary address is probed first. Accepted -> catch-all ->
`unverifiable`. Refused with a block message -> `unverifiable` with evidence "mail server refuses checks from
this network" (Outlook / Microsoft 365, Mimecast and Proofpoint are named; no candidate address is probed, and
that provider is not probed again in the process). No answer -> `unverifiable`. The MX lookup is done with
dnspython (4 s): no MX (NXDOMAIN, no MX answer, null MX) -> `invalid`; a DNS timeout, no working nameserver or any
other DNS error -> `unverifiable` ("MX lookup failed"), and that failure is not cached. The canary is not counted in
the candidate budget (`probes`). An `unverifiable` address that follows a pattern seen on **two or more** real
addresses at the domain is reported as `likely`, with that evidence.

Mapping of existing contacts: `verified` only when `verificationStatus == "deliverable"`, `isCatchAll` is
not true and a check is recorded (`verifiedAt` / `smtpStatus`). A missing status and the `SMTP_VERIFIED`
tag mean nothing. `catch_all` -> `unverifiable`. `undeliverable` -> `invalid` only when the server rejected
the address itself (no MX, user unknown); a reply that blocks our IP (`5.7.1`, block lists, socket errors)
-> `unverifiable`. The verification fields describe `verifiedEmail` (or `proEmail`); any other address on
the contact is `untested`, or `invalid` when it is in `rejectedEmails`. An address is not checked again while it
is `verified` or was checked in the last 30 days.

After a check, `proEmail` is the best address the server did not reject: the checked address replaces a
`proEmail` that is empty or was rejected (now or earlier); a pattern guess stored as `proEmail` is cleared when every
candidate is rejected; a job-post or hand-entered `proEmail` that was not rejected is kept. Every rejected address
goes to `rejectedEmails`, so it is never offered again (not even as `likely`). Old `proEmail` values with a legacy status were permutation guesses, so they do not count as
evidence of the company's email pattern unless the server accepted them.

## API

```python
from hr_finder import find_recruiter, get_task

result = find_recruiter(
    job,                 # job dict (Title, Company, Description, ReferenceURL, ...) or a ReferenceURL string
    user_id=None,
    allow_ai=True,       # pass 2
    allow_background=True,  # pass 3 (verify once / search)
    persist=True,        # False = read-only: no inserts/updates, no background tasks (used by benchmarks)
    db=None,
    background=None,     # "process" (default; env HR_FINDER_BACKGROUND) or "thread" (automation worker)
    allow_paid=False,    # recorded in the pass-3 task; only matters for read-only pass-3 runs (see Apollo)
)
```

`find_recruiter` never raises; on any problem it returns `found: false` with a `reason`.
With `persist=False` nothing is written or started: `background.state` is `none` and `background.what`
lists what would have been queued.

Result (always this shape; missing values are `None`):

```json
{
  "found": true,
  "pass": "job_post | database | ai | background | null",
  "contact": {"name": "", "firstName": "", "title": "", "email": "", "phone": "",
              "linkedinUrl": "", "contactId": "hr_contacts _id or null",
              "kind": "person | mailbox | null"},
  "emailLabel": "verified | likely | untested | unverifiable | invalid | null",
  "reason": "one line: why this person / this email",
  "evidence": ["short strings: where each fact came from"],
  "company": {"name": "", "normalized": "", "domain": "",
              "domainSource": "job_post | contact | cache | derived | search | apollo | guess"},
  "timingsMs": {"pass1": 0, "pass2": 0, "total": 0},
  "background": {"state": "none | queued | running | done | failed", "taskId": null, "what": []},
  "sources": ["job_post", "database", "ai", "apollo", "derived_domain", "web_search", "smtp"],
  "warnings": ["shared hiring mailbox, not a named person", "email is on a free-mail domain; ...",
               "email domain x.com does not match the company; ..."],
  "domainMatchesCompany": true
}
```

New fields (additive): `contact.kind` (`mailbox` = a shared address with no named person; `null` when there is
neither a name nor an email), `sources` (what was tried, in order), `warnings`, and `domainMatchesCompany`
(`true` = the email's domain is the company's domain or visibly belongs to its name; `false` = free-mail or
unrelated domain; `null` = no email).

`get_task(task_id)` returns `{state, what, result (same shape as above, when done), error, updatedAt}`.

## Background tasks

Stored in `hr_finder_tasks`: `{_id, userId, jobRef, company, state, what: ["verify" | "search"],
result, error, createdAt, updatedAt}`. Inside the long-running automation worker they run on a
thread; from the CLI / MCP / dashboard they run in a detached `python -m hr_finder.cli task --id <id>`.
A task is created at most once per `(userId, normalized company, email-or-"search")` per 24 h.

## CLI

```
python -m hr_finder.cli find --job-ref <ReferenceURL> [--user-id <id>] [--no-ai] [--no-background] [--no-persist] [--wait <seconds>]
python -m hr_finder.cli find --company "Acme" --title "React Developer" --text "<job text>"
python -m hr_finder.cli task --id <taskId>          # run a queued task (internal)
python -m hr_finder.cli status --id <taskId>        # print the task as JSON
python -m hr_finder.cli apollo-check                # Apollo key / plan / endpoint status (the key is never printed)
python -m hr_finder.cli check --email <addr> [--contact-id <id>] [--force]   # deliverability of one address
python -m hr_finder.cli verifalia-status            # Verifalia use today + balance
```

`find`, `status` and `apollo-check` print exactly one single-line JSON object as the last line of stdout; all
logging goes to stderr. `find` returns at once and leaves pass 3 to the detached task unless `--wait` is given.
`--wait N` waits up to N seconds for a background task and returns the task's result when it finishes in time.

## Environment variables

| Variable | Default | Meaning |
|---|---|---|
| `APPOLO_API_KEY` / `APOLLO_API_KEY` | empty | Apollo key; empty = source skipped |
| `APOLLO_DAILY_CREDIT_CAP` | 10 | Apollo credits (reveals + organization lookups) per UTC day |
| `HR_FINDER_SEARCH_CALLS` | 6 | free web-search calls per background run |
| `HR_FINDER_TAVILY_CALLS` | 2 | Tavily calls per background run |
| `HR_FINDER_MODEL` | `llama-3.1-8b-instant` | first Groq model tried in pass 2 |
| `HR_FINDER_BACKGROUND` | `process` | `process` or `thread` |
| `VERIFALIA_USERNAME` / `VERIFALIA_PASSWORD` | empty | Verifalia user; empty = Verifalia skipped |
| `VERIFALIA_DAILY_CAP` | 25 | Verifalia checks per UTC day (free plan allowance) |
| `GROQ_API_KEY`, `TAVILY_API_KEY` | - | as in the rest of the project |

## Storage

- `hr_contacts` (existing): new fields `emailLabel`, `emailEvidence` (list), `contactSource`
  (`job_post | web_search | apollo | csv | manual`), `verifiedAt`, `companyDomain`, `verifiedEmail` (the address the
  verification fields describe), `rejectedEmails` (addresses the server rejected). Existing fields are kept.
  Indexes on `normalized_company`, `companyDomain`, `proEmail`, `linkedinEmail`, `emails.email` and `linkedinUrl`
  (the pool is read without a `userId` prefix). A nameless post address is stored as `HR Recruiter`
  with an empty `job_title`.
- `company_domains`: `{normalized_company, domain, domainSource, mxOk, isCatchAll,
  patterns: [{pattern, count, verifiedCount}], apolloOrgId, employees, updatedAt}`. Patterns use tokens such as
  `{first}.{last}`, `{first}`, `{f}{last}`, `{first}{l}`, `{first}_{last}`.
- `hr_finder_tasks`: see above, plus `normalizedCompany`, `dedupeKey` and `payload` (what to verify / search).
  `_id` is an ObjectId, `userId` has the same type as `jobs.userId`, `createdAt` / `updatedAt` are dates.
- `hr_finder_search_cache`: `{query, results, source, createdAt}` (30-day reuse; Apollo entries use
  `apollo:people:...`, `apollo:match:...`, `apollo:org:...` as the query).
- `hr_finder_usage`: `apollo:<YYYY-MM-DD>` (daily counters), `apollo:endpoints` (endpoints blocked on the
  plan / seen working), `apollo:state` (rate-limit back-off).
