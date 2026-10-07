"""Cold-outreach campaigns: multi-step email sequences to HR prospects, sent from each user's own mailbox.

Modules: store (collections, indexes, states), schedule (windows, timezones), mailbox (caps, counters, leases),
transport (MIME, SMTP, IMAP), drafts (AI / template messages), engine (enroll, scheduler tick, send, reconcile),
inbox (read replies, classify, stop sequences), cli (dashboard + worker entry points).
See docs/campaigns.md.
"""
