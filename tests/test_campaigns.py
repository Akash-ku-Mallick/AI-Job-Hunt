"""
Unit tests for cold-outreach campaigns (campaigns/), using the in-memory fake MongoDB. SMTP, IMAP and the AI
writer are stubbed: nothing is sent and the real database is never touched.

    python tests/test_campaigns.py
"""
import os
import sys
from datetime import datetime, timedelta

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, ROOT)
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

from bson import ObjectId  # noqa: E402

from automation import db as adb  # noqa: E402
from campaigns import drafts as dr  # noqa: E402
from campaigns import engine, inbox, transport  # noqa: E402
from campaigns import mailbox as mb  # noqa: E402
from campaigns import schedule as sch  # noqa: E402
from campaigns import store  # noqa: E402
from fake_mongo import FakeDB  # noqa: E402

USER = ObjectId()
SENDER = "sender@gmail.com"
SENT = []           # EmailMessage objects "sent" by the SMTP stub
SMTP_FAIL = []      # exceptions to raise on the next sends
AI_CALLS = []

_REAL = {"smtp": transport.smtp_send, "ai": dr.ai_write}


def fake_smtp(cfg, msg):
    if SMTP_FAIL:
        raise SMTP_FAIL.pop(0)
    SENT.append(msg)


def fake_ai(kind, job, candidate, recruiter=None, previous=None, samples=None, recent_drafts=None):
    AI_CALLS.append(kind)
    n = len(AI_CALLS)
    return {"subject": f"{job.get('title')} idea {n}", "body": f"Hi {recruiter.get('name') if recruiter else ''},\n\n{kind} body {n}",
            "source": "ai"}


def teardown_module(module=None):
    transport.smtp_send = _REAL["smtp"]
    dr.ai_write = _REAL["ai"]
    adb.set_db(None)


ALL_DAY = {"days": [1, 2, 3, 4, 5, 6, 7], "start": "00:00", "end": "23:59"}


def fresh(settings=None, steps=None):
    db = FakeDB()
    adb.set_db(db)
    transport.smtp_send = fake_smtp
    dr.ai_write = fake_ai
    SENT.clear()
    SMTP_FAIL.clear()
    AI_CALLS.clear()
    store.ensure_indexes(db)
    db["users"].insert_one({"_id": USER, "name": "Asha Rao", "resumeContext": "Built things.",
                            "emailConfig": {"host": "smtp.gmail.com", "port": "587", "email": SENDER, "password": "x"}})
    s = {"dailyCap": 10, "timezone": "UTC", "window": ALL_DAY, "approval": "auto", "requireVerified": True,
         "stopOnCompanyReply": True, "draftLeadMinutes": 0}
    s.update(settings or {})
    steps = steps or [
        {"stepId": "s1", "type": "email", "delay": {"days": 0}, "ai": {"mode": "ai"},
         "template": {"subject": "Hello {firstName}", "body": "Hi {firstName} at {company}"}},
        {"stepId": "s2", "type": "email", "delay": {"days": 3}, "ai": {"mode": "ai"}},
        {"stepId": "s3", "type": "email", "delay": {"days": 4}, "ai": {"mode": "template"},
         "template": {"body": "Last note, {firstName}."}},
    ]
    mbox = mb.get_or_create(db, USER)
    db[store.MAILBOXES].update_one({"_id": mbox["_id"]}, {"$set": {"limits": {"dailyCap": 40, "minGapSec": 0, "maxGapSec": 0},
                                                                   "timezone": "UTC"}})
    cid = db[store.CAMPAIGNS].insert_one({"userId": USER, "name": "Test", "status": "active", "mailboxId": mbox["_id"],
                                          "goal": {"role": "Backend Engineer", "pitch": "Python APIs"},
                                          "steps": steps, "settings": s, "stats": {}}).inserted_id
    return db, cid, mbox["_id"]


def contact(db, email, company="Acme", status="deliverable", first="Priya"):
    return db["hr_contacts"].insert_one({"firstName": first, "lastName": "K", "company_name": company,
                                         "job_title": "HR Manager",
                                         "emails": [{"email": email, "validationStatus": status, "isPrimary": True}]}).inserted_id


def due_now(db, enrollment_id=None):
    """Moves time forward: the enrollment(s) become due and the mailbox gap is over."""
    flt = {"_id": enrollment_id} if enrollment_id else {}
    db[store.ENROLLMENTS].update_many(dict(flt, state="scheduled"), {"$set": {"nextRunAt": datetime.utcnow() - timedelta(seconds=1)}})
    db[store.MAILBOXES].update_many({}, {"$set": {"send.nextSendAt": None}})


def enr(db, contact_id):
    return db[store.ENROLLMENTS].find_one({"contactId": contact_id})


# --- tests ----------------------------------------------------------------------------------------------

def test_pick_email_prefers_verified_and_skips_invalid():
    c = {"emails": [{"email": "a@x.com", "validationStatus": "undeliverable"},
                    {"email": "b@x.com", "validationStatus": "unknown"},
                    {"email": "c@x.com", "validationStatus": "deliverable"}], "proEmail": "d@x.com"}
    assert engine.pick_email(c) == ("c@x.com", "verified")
    assert engine.pick_email({"emails": [{"email": "a@x.com", "validationStatus": "undeliverable"}]}) == (None, None)


def test_enroll_rules():
    db, cid, _ = fresh()
    ok = contact(db, "priya@acme.com")
    unverified = contact(db, "u@acme.com", status="unknown")
    blocked = contact(db, "blocked@acme.com")
    store.suppress(db, USER, email="blocked@acme.com", reason="manual")
    res = engine.enroll(db, USER, cid, [ok, unverified, blocked, ObjectId()])
    assert res["enrolled"] == 1, res
    reasons = sorted(s["reason"] for s in res["skipped"])
    assert any("not verified" in r for r in reasons) and any("do-not-contact" in r for r in reasons)
    # same campaign again, and another active campaign: both refused
    assert engine.enroll(db, USER, cid, [ok])["skipped"][0]["reason"] == "Already in this campaign"
    cid2 = db[store.CAMPAIGNS].insert_one({"userId": USER, "status": "active", "steps": [], "settings": {}}).inserted_id
    assert engine.enroll(db, USER, cid2, [ok])["skipped"][0]["reason"] == "Already in another active campaign"
    # once the first enrollment ended the contact can join another campaign
    engine.finish(db, enr(db, ok), store.COMPLETED, "done")
    assert engine.enroll(db, USER, cid2, [ok])["enrolled"] == 1
    # another user cannot use this campaign
    try:
        engine.enroll(db, ObjectId(), cid, [ok])
        raise AssertionError("expected ValueError")
    except ValueError:
        pass


def test_sequence_threads_followups_and_completes():
    db, cid, _ = fresh()
    c = contact(db, "priya@acme.com")
    engine.enroll(db, USER, cid, [c])
    out = engine.tick(db, "w1")
    assert out == {"sent": 1}, out
    first = SENT[-1]
    assert first["To"] == "priya@acme.com" and first["Message-ID"] and not first["In-Reply-To"]
    e = enr(db, c)
    assert e["state"] == "scheduled" and e["stepIndex"] == 1
    assert timedelta(days=2, hours=23) < e["nextRunAt"] - datetime.utcnow() <= timedelta(days=3)
    # not due yet: nothing happens
    assert engine.tick(db, "w1") == {}
    due_now(db)
    assert engine.tick(db, "w1") == {"sent": 1}
    second = SENT[-1]
    assert second["Subject"] == f"Re: {first['Subject']}"
    assert second["In-Reply-To"] == first["Message-ID"]
    assert first["Message-ID"] in second["References"]
    due_now(db)
    engine.tick(db, "w1")
    third = SENT[-1]
    assert third["In-Reply-To"] == second["Message-ID"] and "Last note, Priya." in third.get_content()
    assert first["Message-ID"] in third["References"] and second["Message-ID"] in third["References"]
    e = enr(db, c)
    assert e["state"] == "completed" and e["active"] is False
    thread = db[store.THREADS].find_one({"enrollmentId": e["_id"]})
    assert thread["lastRfcMessageId"] == third["Message-ID"] and len(thread["references"]) == 3
    camp = db[store.CAMPAIGNS].find_one({"_id": cid})
    assert camp["stats"]["sent"] == 3 and camp["stats"]["completed"] == 1 and camp["stats"]["enrolled"] == 1
    assert AI_CALLS == ["email", "followup"]  # step 3 is template mode


def test_mailbox_spacing_one_send_per_gap():
    db, cid, mbox_id = fresh()
    db[store.MAILBOXES].update_one({"_id": mbox_id}, {"$set": {"limits.minGapSec": 120, "limits.maxGapSec": 120}})
    a, b = contact(db, "a@one.com", "One"), contact(db, "b@two.com", "Two")
    engine.enroll(db, USER, cid, [a, b])
    assert engine.tick(db, "w1") == {"sent": 1}
    out = engine.tick(db, "w1")
    assert out == {"mailbox busy": 1}, out  # the gap is not over
    waiting = [x for x in db[store.ENROLLMENTS].find({}) if x["stepIndex"] == 0][0]
    assert waiting["nextRunAt"] > datetime.utcnow() + timedelta(seconds=100)
    due_now(db)
    assert engine.tick(db, "w1") == {"sent": 1}


def test_daily_caps_reschedule_to_next_window():
    db, cid, _ = fresh(settings={"dailyCap": 1})
    a, b = contact(db, "a@one.com", "One"), contact(db, "b@two.com", "Two")
    engine.enroll(db, USER, cid, [a, b])
    engine.tick(db, "w1")
    due_now(db)
    out = engine.tick(db, "w1")
    assert out == {"cap reached": 1}, out
    left = db[store.ENROLLMENTS].find_one({"lastError": {"$exists": True}})
    assert left["nextRunAt"].date() > datetime.utcnow().date() and "cap" in left["lastError"]
    assert len(SENT) == 1


def test_mailbox_cap_is_shared_across_campaigns():
    db, cid, mbox_id = fresh()
    db[store.MAILBOXES].update_one({"_id": mbox_id}, {"$set": {"limits.dailyCap": 1}})
    a, b = contact(db, "a@one.com", "One"), contact(db, "b@two.com", "Two")
    cid2 = db[store.CAMPAIGNS].insert_one(dict(db[store.CAMPAIGNS].find_one({"_id": cid}), _id=ObjectId())).inserted_id
    engine.enroll(db, USER, cid, [a])
    engine.enroll(db, USER, cid2, [b])
    engine.tick(db, "w1")
    due_now(db)
    assert engine.tick(db, "w1") == {"cap reached": 1}
    assert len(SENT) == 1


def test_outside_window_waits():
    db, cid, _ = fresh(settings={"window": {"days": [1, 2, 3, 4, 5, 6, 7], "start": "00:00", "end": "00:01"}})
    c = contact(db, "a@one.com")
    engine.enroll(db, USER, cid, [c])
    at = (datetime.utcnow() + timedelta(days=1)).replace(hour=12, minute=0)
    assert engine.tick(db, "w1", at=at) == {"outside window": 1}
    assert enr(db, c)["nextRunAt"] >= at.replace(hour=0, minute=0) + timedelta(days=1)
    assert not SENT


def test_review_first_n_needs_approval_then_auto():
    db, cid, _ = fresh(settings={"approval": "review_first_n", "reviewFirstN": 1})
    a, b = contact(db, "a@one.com", "One"), contact(db, "b@two.com", "Two")
    engine.enroll(db, USER, cid, [a])
    assert engine.tick(db, "w1") == {"awaiting approval": 1}
    e = enr(db, a)
    assert e["state"] == "awaiting_approval"
    draft = db[store.DRAFTS].find_one({"_id": e["pendingDraftId"]})
    assert draft["status"] == "pending"
    # what the dashboard's approve endpoint does
    db[store.DRAFTS].update_one({"_id": draft["_id"]}, {"$set": {"status": "approved", "body": "Edited body", "editedByUser": True,
                                                                 "approvedAt": datetime.utcnow()}})
    db[store.ENROLLMENTS].update_one({"_id": e["_id"]}, {"$set": {"state": "scheduled", "nextRunAt": datetime.utcnow()}})
    assert engine.tick(db, "w1") == {"sent": 1}
    assert SENT[-1].get_content().strip() == "Edited body"
    engine.enroll(db, USER, cid, [b])
    due_now(db)
    out = engine.tick(db, "w1")
    assert out.get("sent") == 1, out  # past the first N: no review


def test_review_first_n_releases_waiting_drafts_after_n_approvals():
    db, cid, _ = fresh(settings={"approval": "review_first_n", "reviewFirstN": 1})
    a, b, c = contact(db, "a@one.com", "One"), contact(db, "b@two.com", "Two"), contact(db, "c@three.com", "Three")
    engine.enroll(db, USER, cid, [a, b, c])
    assert engine.tick(db, "w1") == {"awaiting approval": 3}  # nothing approved yet: every draft waits
    d = db[store.DRAFTS].find_one({"enrollmentId": enr(db, a)["_id"]})
    db[store.DRAFTS].update_one({"_id": d["_id"]}, {"$set": {"status": "approved", "approvedAt": datetime.utcnow()}})
    db[store.ENROLLMENTS].update_one({"_id": enr(db, a)["_id"]}, {"$set": {"state": "scheduled", "nextRunAt": datetime.utcnow()}})
    for _ in range(9):  # one approval reached N: the other two are released and sent in turn (one per gap)
        engine.tick(db, "w1")
        due_now(db)
    assert {m["To"] for m in SENT} == {"a@one.com", "b@two.com", "c@three.com"}
    assert db[store.DRAFTS].count_documents({"autoApproved": True}) == 2


def test_reply_stops_sequence_drafts_answer_and_stops_company():
    db, cid, mbox_id = fresh()
    a, b = contact(db, "priya@acme.com", "Acme"), contact(db, "ravi@acme.com", "Acme", first="Ravi")
    engine.enroll(db, USER, cid, [a])
    engine.tick(db, "w1")
    engine.enroll(db, USER, cid, [b])
    first = SENT[-1]
    mbox = db[store.MAILBOXES].find_one({"_id": mbox_id})
    parsed = {"rfcMessageId": "<r1@acme.com>", "inReplyTo": first["Message-ID"], "references": [first["Message-ID"]],
              "from": "priya@acme.com", "fromName": "Priya K", "subject": "Re: " + first["Subject"],
              "bodyText": "Sure, send your resume.\n\nOn Mon wrote:\n> old", "newText": "Sure, send your resume.",
              "date": datetime.utcnow()}
    label = inbox.apply_inbound(db, USER, mbox, parsed, classify_fn=lambda p: {"label": "interested", "summary": "wants resume"})
    assert label == "interested"
    ea, eb = enr(db, a), enr(db, b)
    assert ea["state"] == "replied" and not ea["active"]
    assert eb["state"] == "stopped" and "company" in eb["stoppedReason"]
    reply_draft = db[store.DRAFTS].find_one({"kind": "reply"})
    assert reply_draft and reply_draft["status"] == "pending" and reply_draft["subject"].startswith("Re: ")
    thread = db[store.THREADS].find_one({"enrollmentId": ea["_id"]})
    assert thread["unread"] == 1 and thread["status"] == "needs_reply" and thread["lastRfcMessageId"] == "<r1@acme.com>"
    camp = db[store.CAMPAIGNS].find_one({"_id": cid})
    assert camp["stats"]["replied"] == 1 and camp["stats"]["positive"] == 1
    # the same message again is ignored; a second message from them is stored but is not a second "reply"
    assert inbox.apply_inbound(db, USER, mbox, parsed, classify_fn=lambda p: {"label": "interested"}) == "duplicate"
    again = dict(parsed, rfcMessageId="<r2@acme.com>", newText="Also, are you open to Pune?")
    assert inbox.apply_inbound(db, USER, mbox, again, classify_fn=lambda p: {"label": "question"}) == "question"
    camp = db[store.CAMPAIGNS].find_one({"_id": cid})
    assert camp["stats"]["replied"] == 1 and db[store.MESSAGES].count_documents({"direction": "in"}) == 2
    db[store.DRAFTS].update_many({"kind": "reply", "_id": {"$ne": reply_draft["_id"]}}, {"$set": {"status": "rejected"}})
    # a reply with an unfilled placeholder is refused
    db[store.DRAFTS].update_one({"_id": reply_draft["_id"]}, {"$set": {"body": "My notice period is [notice period]."}})
    res = engine.send_reply(db, USER, reply_draft["_id"])
    assert not res["success"] and "[notice period]" in res["error"]
    db[store.DRAFTS].update_one({"_id": reply_draft["_id"]}, {"$set": {"body": "My notice period is 30 days."}})
    # answer it from the Inbox: threaded on their message, sent to whoever wrote
    res = engine.send_reply(db, USER, reply_draft["_id"])
    assert res["success"], res
    sent = SENT[-1]
    assert sent["In-Reply-To"] == "<r1@acme.com>" and first["Message-ID"] in sent["References"]
    assert sent["To"] == "priya@acme.com" and sent["Subject"] == "Re: " + first["Subject"]
    assert engine.send_reply(db, USER, reply_draft["_id"])["success"] is False  # never twice


def test_bounce_report_suppresses_everywhere():
    db, cid, mbox_id = fresh()
    a = contact(db, "gone@acme.com")
    engine.enroll(db, USER, cid, [a])
    engine.tick(db, "w1")
    first = SENT[-1]
    mbox = db[store.MAILBOXES].find_one({"_id": mbox_id})
    parsed = {"rfcMessageId": "<dsn1@google.com>", "from": "mailer-daemon@googlemail.com", "subject": "Delivery Status Notification (Failure)",
              "embeddedIds": [first["Message-ID"]], "references": [], "isReport": True, "newText": "Address not found"}
    assert inbox.apply_inbound(db, USER, mbox, parsed, classify_fn=inbox.classify) == "bounce"
    assert enr(db, a)["state"] == "bounced"
    assert store.is_suppressed(db, ObjectId(), "gone@acme.com")[0]  # global: other users are protected too


def test_out_of_office_pauses_and_resumes():
    db, cid, mbox_id = fresh()
    a = contact(db, "away@acme.com")
    engine.enroll(db, USER, cid, [a])
    engine.tick(db, "w1")
    first = SENT[-1]
    mbox = db[store.MAILBOXES].find_one({"_id": mbox_id})
    back = (datetime.utcnow() + timedelta(days=5)).strftime("%Y-%m-%d")
    parsed = {"rfcMessageId": "<ooo@acme.com>", "inReplyTo": first["Message-ID"], "from": "away@acme.com",
              "subject": "Automatic reply: hello", "autoSubmitted": "auto-replied", "newText": "I am away"}
    assert inbox.apply_inbound(db, USER, mbox, parsed, classify_fn=lambda p: {"label": "ooo", "oooUntil": back}) == "ooo"
    e = enr(db, a)
    assert e["state"] == "paused_ooo" and e["resumeAt"] > datetime.utcnow() + timedelta(days=4)
    assert engine.resume_ooo(db, at=e["resumeAt"] + timedelta(minutes=1)) == 1
    assert enr(db, a)["state"] == "scheduled"
    assert db[store.THREADS].find_one({})["unread"] == 0  # an auto-reply is not a conversation


def test_unsubscribe_and_rule_classifier():
    assert inbox.rule_classify({"from": "x@a.com", "subject": "Re: hi", "newText": "Please remove me from your list"})["label"] == "unsubscribe"
    assert inbox.rule_classify({"from": "x@a.com", "subject": "Out of Office", "newText": "back Monday"})["label"] == "ooo"
    assert inbox.rule_classify({"from": "x@a.com", "subject": "Re: hi", "newText": "Let's talk"}) is None
    db, cid, mbox_id = fresh()
    a = contact(db, "no@acme.com")
    engine.enroll(db, USER, cid, [a])
    engine.tick(db, "w1")
    mbox = db[store.MAILBOXES].find_one({"_id": mbox_id})
    parsed = {"rfcMessageId": "<u@acme.com>", "inReplyTo": SENT[-1]["Message-ID"], "from": "no@acme.com",
              "subject": "Re: x", "newText": "Stop emailing me"}
    assert inbox.apply_inbound(db, USER, mbox, parsed, classify_fn=inbox.classify) == "unsubscribe"
    assert enr(db, a)["state"] == "unsubscribed"
    assert store.is_suppressed(db, USER, "no@acme.com")[0]


def test_smtp_errors_retry_then_fail_and_release_caps():
    db, cid, mbox_id = fresh(settings={"dailyCap": 5})
    a = contact(db, "a@one.com")
    engine.enroll(db, USER, cid, [a])
    SMTP_FAIL.extend([OSError("network down")] * 3)
    assert engine.tick(db, "w1") == {"retry": 1}
    e = enr(db, a)
    assert e["attempts"] == 1 and e["state"] == "scheduled" and "network down" in e["lastError"]
    day = sch.local_day_key(datetime.utcnow(), "UTC")
    assert mb.used(db, mb.counter_key("cmp", cid, day)) == 0  # the failed send gave its cap back
    due_now(db)
    engine.tick(db, "w1")
    due_now(db)
    assert engine.tick(db, "w1") == {"failed": 1}
    assert enr(db, a)["state"] == "failed"
    # a refused recipient is a bounce, no retry
    db2, cid2, _ = fresh()
    b = contact(db2, "nobody@one.com")
    engine.enroll(db2, USER, cid2, [b])
    SMTP_FAIL.append(transport.PermanentSendError("550 no such user"))
    assert engine.tick(db2, "w1") == {"bounced": 1}
    assert store.is_suppressed(db2, USER, "nobody@one.com")[0]


def test_step_is_never_sent_twice():
    db, cid, mbox_id = fresh()
    a = contact(db, "a@one.com")
    engine.enroll(db, USER, cid, [a])
    e = enr(db, a)
    c = db[store.CAMPAIGNS].find_one({"_id": cid})
    draft = engine.step_draft(db, e, c, 0)
    cfg, name = mb.user_email_config(db, USER)
    mbox = db[store.MAILBOXES].find_one({"_id": mbox_id})
    ok1, _ = engine.deliver(db, e, draft, "initial", cfg, name, mbox, idempotency_key=f"step:{e['_id']}:0")
    ok2, why = engine.deliver(db, e, draft, "initial", cfg, name, mbox, idempotency_key=f"step:{e['_id']}:0")
    assert ok1 and not ok2 and why == "already sent or being sent" and len(SENT) == 1


def _crash_mid_send(db, cid, email):
    """A message left in 'sending' (the process died during SMTP), 10 minutes ago."""
    a = contact(db, email)
    engine.enroll(db, USER, cid, [a])
    e = enr(db, a)
    c = db[store.CAMPAIGNS].find_one({"_id": cid})
    draft = engine.step_draft(db, e, c, 0)
    thread = engine._ensure_thread(db, e, draft["subject"], e["mailboxId"])
    old = datetime.utcnow() - timedelta(minutes=10)
    db[store.MESSAGES].insert_one({"userId": USER, "campaignId": cid, "enrollmentId": e["_id"], "threadId": thread["_id"],
                                   "direction": "out", "kind": "initial", "stepIndex": 0, "draftId": draft["_id"],
                                   "idempotencyKey": f"step:{e['_id']}:0", "rfcMessageId": "<crash@gmail.com>",
                                   "subject": draft["subject"], "bodyText": draft["body"], "status": "sending",
                                   "createdAt": old, "updatedAt": old})
    db[store.ENROLLMENTS].update_one({"_id": e["_id"]}, {"$set": {"state": "sending", "updatedAt": old}})
    return a


def test_reconcile_after_crash():
    # found in the Sent folder: recorded as sent and the sequence moves on
    db, cid, _ = fresh()
    a = _crash_mid_send(db, cid, "a@one.com")
    out = engine.reconcile(db, checker_factory=lambda db_, uid: (lambda mid: True))
    assert out["confirmed"] == 1
    e = enr(db, a)
    assert e["state"] == "scheduled" and e["stepIndex"] == 1
    assert db[store.THREADS].find_one({"enrollmentId": e["_id"]})["lastRfcMessageId"] == "<crash@gmail.com>"
    # not in the Sent folder: sent again, once
    db, cid, _ = fresh()
    a = _crash_mid_send(db, cid, "b@one.com")
    assert engine.reconcile(db, checker_factory=lambda db_, uid: (lambda mid: False))["rescheduled"] == 1
    assert engine.tick(db, "w1") == {"sent": 1}
    assert db[store.MESSAGES].count_documents({"status": "sent"}) == 1
    # cannot check (no IMAP) for hours: failed with a clear reason instead of a possible duplicate
    db, cid, _ = fresh()
    a = _crash_mid_send(db, cid, "c@one.com")
    later = datetime.utcnow() + timedelta(hours=7)
    assert engine.reconcile(db, at=later, checker_factory=lambda db_, uid: (lambda mid: None))["failed"] == 1
    assert enr(db, a)["state"] == "failed" and "Sent folder" in enr(db, a)["stoppedReason"]


def test_paused_campaign_sends_nothing_and_resumes():
    db, cid, _ = fresh()
    a = contact(db, "a@one.com")
    engine.enroll(db, USER, cid, [a])
    db[store.CAMPAIGNS].update_one({"_id": cid}, {"$set": {"status": "paused"}})
    assert engine.tick(db, "w1") == {} and not SENT
    db[store.CAMPAIGNS].update_one({"_id": cid}, {"$set": {"status": "active"}})
    assert engine.tick(db, "w1") == {"sent": 1}


def test_linkedin_task_step():
    steps = [{"stepId": "l1", "type": "linkedin_task", "delay": {"days": 0}, "ai": {"mode": "ai"}},
             {"stepId": "e1", "type": "email", "delay": {"days": 1}, "ai": {"mode": "ai"}}]
    db, cid, _ = fresh(steps=steps)
    a = contact(db, "a@one.com")
    engine.enroll(db, USER, cid, [a])
    assert engine.tick(db, "w1") == {"task created": 1}
    task = db[store.TASKS].find_one({})
    assert task["status"] == "open" and task["body"] and not SENT
    e = enr(db, a)
    assert e["stepIndex"] == 1 and e["nextRunAt"] > datetime.utcnow() + timedelta(hours=23)
    assert AI_CALLS == ["linkedin_note"]


class FakeImap:
    def __init__(self, box, validity=1):
        self.box, self.validity = box, validity

    def __enter__(self):
        return self

    def __exit__(self, *a):
        return False

    def select(self, folder="INBOX", readonly=True):
        return self.validity

    def uids_after(self, last_uid, since_days=3):
        return sorted(u for u in self.box if u > int(last_uid or 0))

    def fetch(self, uid):
        return self.box[uid]


def test_inbox_sync_cursor_resumes_and_dedupes():
    db, cid, mbox_id = fresh()
    a = contact(db, "priya@acme.com")
    engine.enroll(db, USER, cid, [a])
    engine.tick(db, "w1")
    first = SENT[-1]
    reply = transport.build_message("priya@acme.com", "Priya K", SENDER, "Re: " + first["Subject"], "Yes, let's talk.",
                                    "<rep1@acme.com>", in_reply_to=first["Message-ID"], references=[first["Message-ID"]])
    noise = transport.build_message("news@shop.com", "", SENDER, "Sale", "50% off", "<n1@shop.com>")
    box = {7: noise.as_bytes(), 8: reply.as_bytes()}
    mbox = db[store.MAILBOXES].find_one({"_id": mbox_id})
    res = inbox.sync_mailbox(db, mbox, "w1", imap_factory=lambda: FakeImap(box), classify_fn=lambda p: {"label": "interested"})
    assert res["fetched"] == 2 and res["matched"] == 1, res
    assert db[store.MAILBOXES].find_one({"_id": mbox_id})["sync"]["lastUid"] == 8
    # restart: nothing new after the cursor
    res = inbox.sync_mailbox(db, mbox, "w2", imap_factory=lambda: FakeImap(box), classify_fn=lambda p: {"label": "interested"})
    assert res["fetched"] == 0
    # the server rebuilt the folder (new UIDVALIDITY): rescanned, but the reply is not processed twice
    res = inbox.sync_mailbox(db, mbox, "w2", imap_factory=lambda: FakeImap({1: reply.as_bytes()}, validity=2),
                             classify_fn=lambda p: {"label": "interested"})
    assert res["labels"] == {"duplicate": 1}, res
    assert db[store.MESSAGES].count_documents({"direction": "in"}) == 1


def test_transport_roundtrip_and_quote_stripping():
    m = transport.build_message(SENDER, "Asha", "x@y.com", "Hello", "Body text", "<id1@gmail.com>",
                                in_reply_to="<p@y.com>", references=["<a@y.com>", "<p@y.com>"])
    p = transport.parse_message(m.as_bytes())
    assert p["rfcMessageId"] == "<id1@gmail.com>" and p["inReplyTo"] == "<p@y.com>"
    assert p["references"] == ["<a@y.com>", "<p@y.com>"] and p["from"] == SENDER and p["newText"] == "Body text"
    text = "Thanks, Tuesday works.\n\nOn Mon, 5 Oct 2026 at 10:00, Asha <a@b.com> wrote:\n> earlier"
    assert transport.strip_quoted(text) == "Thanks, Tuesday works."
    assert transport.reply_subject("Re: Hi") == "Re: Hi" and transport.reply_subject("Hi") == "Re: Hi"


def test_schedule_windows_and_business_days():
    s = {"timezone": "Asia/Kolkata", "window": {"days": [1, 2, 3, 4, 5], "start": "09:30", "end": "18:00"}}
    # Saturday 2026-10-10 06:00 UTC = 11:30 IST: not a working day -> Monday 09:30 IST = 04:00 UTC
    sat = datetime(2026, 10, 10, 6, 0)
    assert not sch.in_window(sat, s)
    assert sch.next_window_start(sat, s) == datetime(2026, 10, 12, 4, 0)
    # Monday 05:00 UTC = 10:30 IST: inside
    assert sch.in_window(datetime(2026, 10, 12, 5, 0), s)
    # Friday + 1 business day = Monday
    fri = datetime(2026, 10, 9, 6, 0)
    assert sch.add_business_delay(fri, {"delay": {"days": 1, "businessDaysOnly": True}}, s).date().isoformat() == "2026-10-12"
    assert sch.step_delay({"delay": {"minutes": 5}}) == timedelta(minutes=5)
    assert sch.local_day_key(datetime(2026, 10, 9, 20, 0), "Asia/Kolkata") == "2026-10-10"


def _run_all():
    failures = 0
    tests = [(n, f) for n, f in sorted(globals().items()) if n.startswith("test_") and callable(f)]
    for name, fn in tests:
        try:
            fn()
            print(f"PASS {name}")
        except Exception as e:  # noqa: BLE001
            failures += 1
            import traceback
            traceback.print_exc()
            print(f"FAIL {name}: {e!r}")
    teardown_module()
    print(f"\n{len(tests) - failures}/{len(tests)} passed")
    return failures


if __name__ == "__main__":
    sys.exit(1 if _run_all() else 0)
