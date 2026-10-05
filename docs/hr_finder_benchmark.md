# hr_finder benchmark

Run: `python benchmarks/hr_finder_benchmark.py --part A|B|all [--limit N] [--json out.json]`.
Real DB wrapped read-only (any write raises); Part B pass 3 ran against an in-memory FakeDB. No e-mail sent.
Primary user = the user with most jobs: **124 jobs** (the other 46 jobs in the collection belong to a second user or have no `userId`).
Source = `Source` field, falling back to the `ReferenceURL` host; `other` = company career pages / unknown (32 jobs; the `Source` field is empty on most rows).
Emails are masked, person names shortened to first name + initial, no phone numbers.

## Rerun after the improvements (2026-10-03) - before / after

Run: `--part A`, then `--part B --apollo --b-companies "<the same 10 companies>"`. Same user, same 124 jobs,
real DB still read-only, pass 3 against the in-memory FakeDB. Everything below this section is the original
baseline, unchanged.

### Score (Part A, same formula)

| | Coverage /30 | Correctness /30 | Trust /25 | Speed /15 | **Total /100** |
|---|---|---|---|---|---|
| Baseline | 6.3 | 6.2 | 2.2 | 15.0 | **29.6** |
| After | 6.3 | 4.1 | 2.2 | 15.0 | **27.6** |

The Part A score did **not** go up, and it cannot from this run: Part A measures pass 1 + pass 2 against the
real database, the benchmark is not allowed to write to it, so nothing pass 3 finds is there for pass 1 to pick
up. The 2.1-point drop in correctness is the removal of the synthetic title: 17 nameless contacts used to carry
"Recruiting / Hiring Team", which the scorer counted as a recruiter title (credit 1.0); they now have
`title: null` (credit 0.5; title classes went from recruiter/HR 25, unknown 1 to recruiter/HR 8, unknown 18).
The contacts returned are the same 26. One scoring change: when
no AI call is needed on the pass-2 sample the pass-2 half of the speed score is full (0 ms), not 0.

### Part A details

| Metric | Baseline | After |
|---|---|---|
| Pass 1 found (email) | 26 / 124 (21.0%) | 26 / 124 (21.0%) |
| Pass 1 median / p95 / max | 48.2 / 57.5 / 64.2 ms | 42.2 / 56.6 / 64.7 ms (earlier run the same day: 37.1 / 46.0 / 55.3) |
| Jobs that would queue pass 3 | 116 (98 search, 18 verify) | 116 (98 search, 18 verify); every job without an email queues a search |
| Pass 2 found (25-job sample) | 0 / 25 | 0 / 25 |
| Pass 2 AI calls | 22 (15 OK, 7 HTTP 429) | 3 (3 OK, 0 errors); 22 skipped: nothing to choose from |
| Pass 2 total time, median | 425 ms | 0.4 ms (498 ms on the 3 jobs that needed the call) |
| Models usable for the key | gpt-oss-20b only, no retry | gpt-oss-20b, gpt-oss-120b, qwen3.8-27b in rotation; 404 model remembered |
| Contacts with the synthetic title | 15 | 0 (`kind`: mailbox 13, person 13) |
| Results carrying a warning | n/a | 16 / 26 (shared mailbox, free-mail or unrelated domain) |
| `domainMatchesCompany` | n/a | true 23, false 3 |
| Ground truth (email / named recruiter) | 18 / 18, 5 / 5 | 18 / 18, 5 / 5 |

### Part B - the same 10 companies

| Company | Baseline: domain -> person -> label | After: domain (source) -> person (title) -> label |
|---|---|---|
| ChangeLeaders.in | changeleaders.in -> Diksha S. -> verified | changeleaders.in (derived) -> Pooja S. (Associate Consultant Recruitment) -> **invalid** in the run; rerun after the parser fix: Diksha S. (HR Business Partner) -> **verified** (second recruiter tried, 7 probes) |
| Expedia | expedia.com -> Sam J. -> unverifiable | expediagroup.com (search) -> Komal J. (Hiring Engineering Talent) -> unverifiable (catch-all) |
| RentoMojo | rentomojo.com -> Ketan K. (title was a tagline) -> unverifiable | rentomojo.com (search) -> Anandd K. P. (Head of Human Resources Operations) -> unverifiable (catch-all) |
| Nex Elevate Recruitment | none | **wrong** in the run: oneelevate.com (search). After the strict-label fix: none |
| mobifly | mobifly.tech -> Ankit G. (HR Recruiter) -> unverifiable | mobifly.tech (search) -> Sandeep R. (Associate Manager-HR) -> unverifiable ("mail server refuses checks from this network (Outlook / Microsoft 365)") |
| LANEONE VENTURES | none | none |
| Sandpiper | sandpipercomms.com -> Nilofar M. (no role evidence) -> unverifiable | **wrong** domain in the run (sandpiperabaco.com); nobody chosen: "1 profile(s) found, none with a recruiting / HR title". After the fix: no domain when re-checked without Tavily; the resort's page is titled exactly "Sandpiper", so only the new "job location must be on the page" rule keeps it out (not re-tested live) |
| Barclays | barclays.co.uk -> Harjot B. (stored) -> unverifiable | barclays.com (derived) -> Harjot B. (stored, HR - Recruiter) -> unverifiable (Proofpoint refuses this network) |
| Sutraa Technosoft | none (Tavily cap) | sutraatechnosoft.com (search) -> no public recruiter profile |
| Bridge - A Padmalaya Company | none (Tavily cap) | **wrong** in the run: bridgebase.com (search). After the fix: none |

| Summary | Baseline | After (the run) | After the two fixes made from this run |
|---|---|---|---|
| Domain resolved | 6 / 10, all by search | 9 / 10, of which **3 wrong** (label only contained a word of the name) | 6 / 10, 0 wrong expected (the 3 wrong hosts were re-checked individually; no second full run) |
| Domain sources | search 6 | derived 2, search 7 | derived 2, search 4 |
| Person chosen | 6 (3 plausible, 3 doubtful) | 5, all with a recruiting / HR title (4 from public profiles, 1 stored) | same |
| Person without role evidence | 2 (RentoMojo, Sandpiper) | 0 | 0 |
| Labels | verified 1, unverifiable 5, none 4 | verified 0, unverifiable 4, invalid 1, none 5 | verified 1, unverifiable 4, none 5 |
| Median time | 7.7 s | 13.1 s (homepage checks, a second engine, 1 s pauses) | - |
| Web calls | DuckDuckGo 16 (mostly empty), Tavily 10 | DuckDuckGo 1 (bot challenge, then skipped), Bing 20, Tavily 12 | + Tavily 3, Bing 7 for the re-checks |
| SMTP probes | 10 (6 canary + 4) | 10 (5 canary + 5) | + 8 (3 canary + 5) |
| Apollo | - | 3 search-type calls + 1 `people/match`, all HTTP 403 (Free plan); 0 credits spent | - |

Honest reading: person selection is clearly better (no tagline / unrelated people; nobody is guessed without
role evidence) and DuckDuckGo no longer wastes calls, but the run itself was **not** better on the headline
numbers: it lost the one `verified` (fixed afterwards and confirmed on a rerun with the saved search answer)
and accepted three wrong domains from the search (fixed afterwards; confirmed that all three are rejected now).
The full Part B was not run a second time: the Tavily allowance for this work (15 calls) was used up.

**Codinova Technologies** (the failing live case, "could not confirm the company's email domain"): now
codinova.com (derived: the homepage title names the company) -> Swati S. (HR Business Partner, public profile
via Tavily) -> `unverifiable` (the server is a catch-all) in 18.9 s, 1 probe, 2 Tavily calls. Saved to the
fake DB; pass 1 then answers from it in 0.5 ms (`pass: database`, `domainSource: cache`).

### Why DuckDuckGo returned nothing

From this machine `html.duckduckgo.com` answers **HTTP 202** with a bot-challenge ("anomaly") page for every
query, with any client. The old code treated anything but 200 as an empty result. It is now detected and the
engine is skipped for 30 minutes. Other free HTML sources tried from this machine: Brave 429, Mojeek 403,
Yahoo 500, Startpage captcha, Ecosia 403, Qwant 403. **Bing's RSS output works but is unreliable**: it ignores
`site:linkedin.com/in`, and for some queries returns unrelated filler (results are therefore filtered for
relevance). It finds official sites (mobifly.tech, rentomojo.com), not LinkedIn profiles. People search still
depends on Tavily.

### Apollo

Key present (`APPOLO_API_KEY`). `GET users/api_profile` -> 200: Free plan figures, 85 credits remaining, rate
limits 50/min, 200/h, 600/day. Every endpoint the source needs answered HTTP 403 `API_INACCESSIBLE` ("not
included in your Free plan"): `mixed_people/api_search`, `mixed_people/search`, `mixed_companies/search`,
`people/match`. No credit was spent. There is no Apollo column in the table because Apollo returned no data;
the source is exercised only by the stubbed unit tests.

### Bugs from the baseline list

All six are fixed and covered by tests (`tests/test_hr_finder.py`): `tasks.py` `people[0]` fallback,
`search.py` `parse_people`, `llm.py` 429 handling, `extract.py` `NOT_COMPANY_DOMAINS`, `store.py` synthetic
title, `verify.py` catch-all probe.

### Still weak

- Coverage in pass 1 only rises as pass 3 results are written to the real database; that was not measured.
- 4 of 5 found addresses are `unverifiable`: catch-all servers and this IP being refused by Outlook /
  Proofpoint. No fix in code; it needs a clean sending host or a verification API.
- A company whose name is one common word (Sandpiper, Bridge) cannot be resolved safely from the name; these
  now end with no domain instead of a wrong one.
- The derived resolver can pick a namesake when the real site cannot be read (mobifly.ai was confirmed while
  mobifly.tech refused the TLS handshake); it is flagged "not certain" and a search result overrides it, but
  with no search result the namesake would be kept.
- Pass 3 is slower (median 13 s).
- Apollo is unusable on the Free plan.

---

# Baseline (original run)

## Part A - offline scorecard (pass 1, `allow_ai=False`, `persist=False`)

| Source | n | Found (email) | job_post | database | none | Labels | Would queue bg | Pass-1 median / p95 / max ms |
|---|---|---|---|---|---|---|---|---|
| linkedin | 59 | 13 (22.0%) | 8 | 5 | 46 | untested 8, unverifiable 5 | 54 (46 search, 8 verify) | 48.8 / 57.4 / 64.2 |
| indeed | 12 | 2 (16.7%) | 1 | 1 | 10 | untested 1, unverifiable 1 | 11 | 47.4 / 50.2 / 54.7 |
| naukri | 19 | 0 (0%) | 0 | 0 | 19 | - | 19 (search) | 47.4 / 48.4 / 48.7 |
| hirist | 2 | 0 (0%) | 0 | 0 | 2 | - | 2 (search) | 49.6 / 50.5 / 50.5 |
| other | 32 | 11 (34.4%) | 9 | 2 | 21 | untested 9, unverifiable 2 | 30 | 48.4 / 59.0 / 60.9 |
| **overall** | 124 | **26 (21.0%)** | 18 | 8 | 98 | untested 18, unverifiable 8 | 116 (98 search, 18 verify) | **48.2 / 57.5 / 64.2** |

Cold first call: 46.4 ms pass 1 (47.0 total). The 100 ms pass-1 budget is met with margin (the ~45 ms floor is the Atlas round trip).
No `verified`, `likely` or `invalid` label appeared in pass 1: no job-post email was already verified, and none of the 8 database hits was ever SMTP-verified cleanly.

### Pass 2 (`allow_ai=True`) on 25 jobs without an email (6 linkedin, 6 indeed, 6 naukri, 5 other, 2 hirist)

| Metric | Value |
|---|---|
| Found | **0 / 25 (0%)** |
| AI calls made | 22 (3 had no people and no usable text) |
| AI calls OK / failed | 15 / 7 (all 7 = Groq HTTP 429 on `openai/gpt-oss-20b`) |
| Model actually used | `openai/gpt-oss-20b` (llama-3.1-8b-instant is 404 for this key, so the fallback is the only model) |
| Pass-2 time (AI step) median / p95 / max | 432.7 / 659.5 / 764.9 ms (88% within 800 ms) |
| Total time median / p95 / max | 425.3 / 660.2 / 765.2 ms |
| Failures / timeouts | 0 timeouts; 7 rate-limit errors; 0 exceptions |
| Why nothing found | 22/25 had no stored contact at the company at all; 3 got a person (2 stored HR contacts, 1 named in post) but the company has no email pattern, so no address could be built |

Pass 2 can only build an address from a *known company pattern*, and the user's contact book has patterns for almost none of the companies in the jobs feed. Its practical yield on this data set is 0.

### Quality of the 26 contacts found

| Check | Result |
|---|---|
| Company match (contact's company vs job company, normalized) | exact 26 / 26 (no substring-only matches; contacts are looked up by normalized company) |
| Title class | recruiter/HR 25, unknown 1, manager 0, engineer 0 |
| Email domain | company 24, free-mail 1, unrelated 1 |
| Generic mailbox with synthetic title "Recruiting / Hiring Team", no person name | 15 / 26 |
| Flagged in any way | 17 / 26 |

### Suspicious cases (all that exist; the first two are strict, the rest are weak "no person" cases)

| # | Job | Company | Returned | Why suspicious |
|---|---|---|---|---|
| 1 | Full Stack Developer | Geoloide | (no name) "Recruiting / Hiring Team", h***@gmail.com, untested | Free-mail address taken from the post; could be an agency or a personal inbox; no way to tell it belongs to the company |
| 2 | Full Stack Developer | Sukhna Foods | (no name), r***@nutriobox.com, untested | Domain unrelated to the company name (probably a sister brand); job-board/agency posting; unverified |
| 3 | Senior Full Stack Engineer | TechCorp | (no name), h***@techcorp.com, untested | Generic mailbox; generic company name, so the domain match is weak evidence |
| 4 | Senior Frontend Engineer | CLANX | (no name), j***@clanx.ai, untested | Generic mailbox, no person |
| 5 | Full Stack Developer | MedTech Solutions | (no name), h***@medtech.com, untested | Generic company name, domain may be another firm |
| 6 | Full Stack Engineer | iValueLabs Private Limited | (no name), h***@ivaluelabsindia.com, untested | Generic mailbox; domain has an `india` suffix (regional entity) |
| 7 | Full Stack Developer | Codechavo | (no name), a***@codechavo.com, untested | Generic mailbox |
| 8 | Full Stack Developer | Techanic Infotech | (no name), h***@techanicinfotech.com, untested | Generic mailbox |
| 9 | Frontend Developer | MetaDesign Solutions | (no name), h***@metadesignsolutions.com, untested | Generic mailbox |
| 10 | Mobile Engineer | SuperKalam | (no name), j***@superkalam.com, untested | Generic mailbox |
| 11 | Full-Stack Software Engineer I | Babaclick | (no name), i***@babaclick.com, untested | Generic mailbox |
| 12 | Senior Software Engineer | Cvent | (no name), r***@cvent.com, untested | Generic mailbox on a big company; a person would be better |
| 13 | Founding Full Stack Developer | DIGIDEL SOLUTIONS | (no name), h***@digidelsolutions.com, untested | Generic mailbox |
| 14 | SDE I / II | DoneHai | (no name), c***@donehai.com, untested | Generic mailbox |
| 15 | SDE-I (Full Stack) | Innovaccer | (no name), p***@innovaccer.com, untested | Generic mailbox |

Not suspicious but worth knowing: the two database hits at Google (Neeti M., "Human Resources Specialist at Google", n***@google.com) and EY (Alisha D., "Talent Acquisition", a***@ey.com) are correct and company-domain; `google.com` is in `extract.NOT_COMPANY_DOMAINS` (line 19), so the finder can never *resolve* Google's own domain through search/post, only through stored contacts.

### Ground truth (independent regex over Description / ContactEmail)

| Check | Result |
|---|---|
| Jobs whose text contains an email | 18 -> finder returned the same email in **18 / 18** |
| Jobs naming a recruiter (`Recruiter:`, `Hiring manager`, "Meet the hiring team" etc.) | 5 -> finder returned that person's name in **5 / 5** |
| Misses | none |

Caveat: the 5 named people have no email, so these jobs count as "not found" in the coverage numbers (the person was returned, the address was not).

## Part B - live pass-3 trial (10 jobs, fake DB, real DDG/Tavily/SMTP)

Candidates: jobs where pass 1 + pass 2 found nothing, distinct companies, big names (Google, TCS, ...) excluded, round-robin over sources (hirist 2, indeed 2, linkedin 2, naukri 2, other 2).

| Company | Source | Domain (source) | People | Chosen (title) | Candidates / probes | Label | Time | Plausible? |
|---|---|---|---|---|---|---|---|---|
| ChangeLeaders.in | hirist | changeleaders.in (search) | 5 | Diksha S. (Talent Acquisition) | 4 / 2 (1 catch-all test + 1 RCPT) | **verified** | 8.9 s | plausible: recruitment/TA title at the company |
| Expedia | indeed | expedia.com (search) | 7 | Sam J. (Talent Acquisition Lead at Expedia Group) | 4 / 1 | unverifiable (catch-all) | 7.4 s | plausible: TA lead at Expedia |
| RentoMojo | linkedin | rentomojo.com (search) | 1 | Ketan K. ("The Power of Ordinary") | 4 / 1 | unverifiable (catch-all) | 8.0 s | doubtful: "title" is the company tagline, not a role |
| Nex Elevate Recruitment | naukri | none | 0 | - | 0 / 0 | none | 2.6 s | n/a: no MX-backed domain found |
| mobifly | other | mobifly.tech (search) | 6 | Ankit G. (HR Recruiter) | 4 / 2 | unverifiable (Outlook blocked our IP) | 8.3 s | plausible: HR Recruiter at mobifly |
| LANEONE VENTURES | hirist | none | 0 | - | 0 / 0 | none | 2.6 s | n/a |
| Sandpiper | indeed | sandpipercomms.com (search) | 1 | Nilofar M. (title is scraped post text "hreya kalla (Adfluence Hub) - ...") | 4 / 2 | unverifiable (Outlook blocked) | 8.8 s | doubtful: no role evidence, text is a list of unrelated names; domain may also be wrong (Sandpiper is a common name) |
| Barclays | linkedin | barclays.co.uk (search) | 0 (person came from stored contacts) | Harjot B. (HR - Recruiter, stored contact, Gurugram) | 4 / 2 | unverifiable (Proofpoint blocked) | 8.8 s | plausible as a person, but not from the search; address never checked |
| Sutraa Technosoft | naukri | none | 0 | - | 0 / 0 | none | 0.2 s | n/a: 0.2 s means search returned nothing instantly (Tavily cap reached) |
| Bridge - A Padmalaya Company | other | none | 0 | - | 0 / 0 | none | 0.2 s | n/a: same, Tavily cap reached |

| Summary | |
|---|---|
| Domain resolved | 6 / 10 (60%); all 6 via `search`; 4 failures (2 of them with the Tavily cap exhausted, so the true rate is likely higher) |
| Person found | 6 / 10 (60%); 5 from the public search, 1 from stored contacts |
| Labels | verified 1, unverifiable 5, likely 0, invalid 0, none 4 |
| Median time (all 10) | 7.7 s (8.0-8.9 s when a domain resolved; 0.2-2.6 s when not) |
| Plausibility | plausible 3 (+ Barclays plausible-by-stored-contact), doubtful 3, wrong 0 |
| Web calls | DuckDuckGo 16 (most returned nothing, so Tavily was the real engine), Tavily 10 (cap reached) |
| SMTP | 10 probes counted (6 catch-all tests + 4 RCPT). Answered: 3 domains (1 verified, 2 catch-all). Blocked: 3 domains (2 Outlook "5.7.1 client host blocked", 1 Proofpoint "Blocked - see ipcheck.proofpoint.com") |
| Real DB writes | 0; fake DB received the saves (3-5 writes per company) |
| Errors | none |

Only 1 of 10 ended as `verified`, and 5 of the 6 resolved companies could not be verified at all: 3 because this machine's IP is blocked, 2 because the domain is catch-all.

## Part C - score

Formula (all end-to-end over the user's jobs; a job without a contact earns 0 on the first three; pass-2 is extrapolated from the 25-job sample, which means 0):

- Coverage /30 = 30 x (pass-1 found + pass-2 rate x remaining) / n
- Correctness /30 = 30 x sum(company credit x title credit) / n. Company: exact 1, unknown .7, partial .4, substring .3, mismatch 0. Title: recruiter/HR 1, manager .6, unknown .5, engineer .2
- Email trust /25 = 25 x sum(label credit x domain credit) / n. Label: verified 1, untested/likely .5, unverifiable .3, invalid 0. Domain: company 1, free-mail .5, unrelated .2, job-board 0
- Speed /15 = 7.5 x min(1, 100 ms / pass-1 p95) + 7.5 x min(1, 800 ms / pass-2 median)

| Source | Coverage /30 | Correctness /30 | Trust /25 | Speed /15 | **Total /100** |
|---|---|---|---|---|---|
| linkedin | 6.6 | 6.4 | 2.2 | 15.0 | **30.1** |
| indeed | 5.0 | 5.0 | 1.7 | 15.0 | **26.7** |
| naukri | 0.0 | 0.0 | 0.0 | 15.0 | **15.0** |
| hirist | 0.0 | 0.0 | 0.0 | 15.0 | **15.0** |
| other | 10.3 | 10.3 | 3.8 | 15.0 | **39.4** |
| **overall** | 6.3 | 6.2 | 2.2 | 15.0 | **29.6** |

Quality of what is returned is high (correctness credit per found contact is about 0.98); the score is low because coverage is low and almost nothing is verified. Pass 3, which the score does not include, resolves a domain and a person for about 60% of the companies tried, but 5 of 6 cannot be confirmed from this network.

### Top 5 improvements, by expected impact

1. **Verify from a clean network path.** 3 of 6 resolved domains were blocked (Outlook, Proofpoint) and 2 more were catch-all, so `verified` is nearly unreachable from this IP. Run the SMTP probes from a host with a reputable IP (small VPS with reverse DNS and a proper EHLO), or use a verification API as a fallback for Outlook/Proofpoint MX hosts. Would turn most `unverifiable` into usable results.
2. **Run pass 3 for every unfound job automatically (queue it, do not wait for a user click).** 98 of 124 jobs have nothing after pass 1 and pass 2 adds 0 on this data; pass 3 found a plausible person at 60% of companies. Covers the 19 naukri and 2 hirist jobs which currently score 0.
3. **Make pass 2 productive or skip it.** It only builds an address when the company already has a learned pattern, and 22 of 25 sampled companies have no stored contact at all. Skip the AI call when `people` is empty and `patterns` is empty (saves 400-700 ms and a rate-limited Groq call), or seed patterns from a pass-3 result. Also fix the model: llama-3.1-8b-instant returns 404 and the fallback gpt-oss-20b hit HTTP 429 on 7 of 22 calls with no retry.
4. **Stop choosing a person without role evidence.** In pass 3 the keyword fallback takes `people[0]` even if its title is not HR, and `parse_people` accepts taglines and scraped post text as titles (RentoMojo "The Power of Ordinary", Sandpiper). Require a recruiter/HR/TA title (score 100) or at least a company token in the title itself, otherwise mark the person "weak" and do not spend SMTP probes.
5. **Prefer a named person over the generic mailbox from the post, and treat generic mailboxes as a distinct label.** 15 of 26 found contacts are "Recruiting / Hiring Team" generic addresses (hr@, careers@, jobs@), `untested` and queued for background verification. Tag them `generic` so the UI/automation does not treat them like a personal recruiter, and run pass 3 anyway to find a human at that domain; also flag free-mail and unrelated domains (Geoloide, Sukhna Foods) before use.

## Bugs / weaknesses found in hr_finder (read-only review, nothing edited)

- `hr_finder/tasks.py:291` - fallback `people[0]` is used even when the top candidate has no recruiter/HR title ("best title match" is a misnomer).
- `hr_finder/search.py:59-90` (`parse_people`) - the "title" can be a company tagline or a block of scraped post text; the company-token check runs on title + snippet, so unrelated people pass (RentoMojo, Sandpiper).
- `hr_finder/llm.py:62-67` - HTTP 429 breaks out of the model loop with no retry and no switch to the other model; 7 of 22 pass-2 calls failed this way. `llm.py:14` default model is not available to this key.
- `hr_finder/extract.py:19` - `google.com` (also `apple.com`, `github.com`, `workday.com` on other lines) is in `NOT_COMPANY_DOMAINS`, so Google/Apple/GitHub can never resolve their own domain via post or search.
- `hr_finder/store.py:163` - jobs-post emails with no name get the synthetic title "Recruiting / Hiring Team", which then reads as a real role in the result (`contact.title`).
- `hr_finder/verify.py:58-61` - the catch-all probe counts as an SMTP probe and its failure (blocked IP) is swallowed (`except Exception: pass`), so a blocked domain is only discovered on the next probe; for budgeting, each company costs 2-5 probes, not 1-4.

## Not measured

- Per-pass wall time of pass 3 end to end inside the real detached process (only `_run_search` was timed, 7-9 s on success).
- DDG's real success rate: DuckDuckGo returned mostly empty, so Tavily (capped at 10 calls) decided the outcome; the 2 companies after the cap were not really tested. Rerun Part B after the cap resets with a larger `--b-sample`.
- Whether verified addresses actually deliver (RCPT accepted is not delivery); no mail was sent.
- Pass 2 with a known company pattern (no such job in the sample), so the 500-800 ms target is measured only for the model call itself plus the no-pattern path.
- Correctness of the 24 company-domain contacts beyond the title and company-name checks (no manual LinkedIn verification).
