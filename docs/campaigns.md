# Cold outreach campaigns

Multi-step email sequences to HR prospects from the shared `hr_contacts` pool, sent from each user's own mailbox
(the SMTP settings on the Profile page; Gmail needs an app password). Follow-ups go in the same thread and stop
the moment the person replies. Replies are read by IMAP, classified, and get an AI-drafted answer you review.

Dashboard: **Cold Outreach** in the sidebar → `/hr-pipeline/outreach`

| Tab | What it does |
|---|---|
| Overview | Sent / delivered / replies / positive, per-day bars, which step gets replies, reply labels, per-campaign table |
| Prospects | Server-side filters (search, location, company, title, seniority, company size, industry, list, email status, hide contacted / in a campaign), pagination, select rows, a page, or **all matches of the filter**; *Enrich companies* (AI estimate of size + industry, cached per company) |
| Campaigns | Create, edit the sequence (email or LinkedIn-task steps, delay in days/hours/minutes, business days, AI or template), settings (cap, window, time zone, review mode, stop-on-company-reply, verified-only, attach resume), mailbox limits, do-not-contact list, contacts with state and stop / send-now |
| Inbox | Replies (thread view + AI reply draft → Send), *To review* (step drafts waiting for approval), LinkedIn tasks, all threads |

## Data model (MongoDB, `job_hunt_db`)

```
users ─1:N─ outreach_mailboxes            caps, send spacing lease, IMAP sync cursor (credentials stay in users.emailConfig)
users ─1:N─ hr_user_interactions ─N:1─ hr_contacts     the user's overlay on the shared pool (prospectStatus, emailSent…)
users ─1:N─ outreach_campaigns ─N:1─ outreach_mailboxes   steps embedded (stable stepId), settings, cached stats
outreach_campaigns ─1:N─ outreach_enrollments ─N:1─ hr_contacts   one contact in one campaign; nextRunAt = the schedule
outreach_enrollments ─1:1─ outreach_threads ─1:N─ outreach_messages   both directions, Message-ID chain
outreach_enrollments ─1:N─ outreach_drafts      step / reply drafts (pending → approved → sent | stale | rejected)
outreach_enrollments ─1:N─ outreach_tasks       LinkedIn notes for the user to send by hand
outreach_suppressions                           do-not-contact (userId null = global, e.g. hard bounces)
outreach_send_counters                          "mbx:<id>:<day>" / "cmp:<id>:<day>" daily counters
outreach_events                                 append-only log behind the analytics
outreach_companies                              size / industry estimates, copied onto hr_contacts
```

Indexes that enforce the rules (`campaigns/store.py: ensure_indexes`):
- `enrollments {campaignId, contactId}` unique: a contact can't be enrolled in the same campaign twice.
- `enrollments {userId, contactId}` unique where `active: true`: one active campaign per contact for each user.
- `messages {idempotencyKey}` unique (strings only): a step (`step:<enrollment>:<index>`) or a reply draft is sent once.

Enrollment states: `scheduled → (awaiting_approval) → sending → scheduled … → completed`, or `replied`, `bounced`,
`unsubscribed`, `stopped`, `failed`, `paused_ooo` (resumes at `resumeAt`).

## Sending (campaigns/engine.py `tick`)

Every pass (the automation worker's campaigns thread, every 30 s; or `python -m campaigns.cli loop`; or *Process now*):
1. Resume out-of-office enrollments whose return date passed; release drafts waiting for review once the first N
   were approved by hand (`review_first_n`).
2. Write drafts early (`draftLeadMinutes`) so they can be reviewed before they are due.
3. For each due enrollment of an active campaign: claim it (lease), check the do-not-contact list and the sending
   window (campaign time zone), get the draft (AI via `outreach_writer`, step template as the fallback; review mode
   parks it in `awaiting_approval`), claim the mailbox send slot (`send.nextSendAt`, random `minGapSec..maxGapSec`
   gap), take one unit of **both** the mailbox and the campaign daily caps, then send.
4. The message row is written with status `sending` and a generated `Message-ID` **before** SMTP. After SMTP it is
   `sent`, the thread's `references` grow, the next step is scheduled (`delay`, business days optional).

Follow-ups and replies use `Re: <first subject>`, `In-Reply-To` and `References`, so Gmail/Outlook keep one
conversation. A refused recipient is a bounce (stops the enrollment, global suppression); network errors retry 3
times with backoff and give their cap units back.

## Restarts and crashes

Nothing is scheduled in memory: `enrollments.nextRunAt` is the schedule, so a restarted worker simply continues.
`reconcile()` (at startup and every 5 minutes) settles messages a crash left in `sending`: it searches the Sent
folder by Message-ID (Gmail keeps the ID we set), records the send if it is there, sends again if it is not, and if
IMAP can't be reached for 6 hours it fails the enrollment with a clear reason instead of risking a duplicate.
Overdue work after downtime goes out at the normal spacing and caps, never in a burst.

## Replies (campaigns/inbox.py)

Each mailbox's INBOX is read by IMAP from `sync.lastUid` (restart-safe; a new UIDVALIDITY rescans the last 3 days,
Message-ID dedupe prevents double processing). A message belongs to a campaign when its `In-Reply-To` /
`References` (or, for bounce reports, the quoted original Message-ID) matches one of the user's sent messages.
Rules catch bounces, auto-replies and opt-outs; the LLM labels the rest (`interested`, `referral`, `question`,
`not_now`, `not_interested`, `unsubscribe`, `ooo`, `other`).

| Label | Effect |
|---|---|
| bounce | enrollment `bounced`, address suppressed for everyone |
| ooo | `paused_ooo` until the stated return date (else 3 days), then the sequence continues |
| unsubscribe / not_interested | stopped, address on the user's do-not-contact list |
| anything else | `replied` (sequence stops), optionally every contact at that company stops, AI reply draft in the Inbox |

## CLI

```
python -m campaigns.cli run-once --user-id <id>     reconcile + read replies + one pass
python -m campaigns.cli loop                         standalone scheduler (the automation worker runs the same thread)
python -m campaigns.cli enroll --user-id U --campaign-id C --ids-file ids.json
python -m campaigns.cli send-reply --user-id U --draft-id D
python -m campaigns.cli regen-step --user-id U --enrollment-id E  |  regen-reply --user-id U --thread-id T
python -m campaigns.enrich --companies-file names.json
```

Tests (offline, fake MongoDB, SMTP/IMAP/AI stubbed): `python tests/test_campaigns.py`.
