"""
Unit tests for the automation worker, using an in-memory fake MongoDB. Nothing is sent and the real
database is never touched.

    python -m pytest tests/test_automation.py      (if pytest is installed)
    python tests/test_automation.py                (plain runner)
"""
import os
import sys
from datetime import datetime, timedelta

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, ROOT)
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

from bson import ObjectId  # noqa: E402

import mongo_client  # noqa: E402
from automation import db as adb  # noqa: E402
from automation import outreach, runner  # noqa: E402
from automation import queue as q  # noqa: E402
from automation import settings as st  # noqa: E402
from automation.telegram_bot import TelegramBot  # noqa: E402
from fake_mongo import DuplicateKeyError, FakeDB  # noqa: E402
from scraper_engine.base import ScraperAuthError, detect_linkedin_logout  # noqa: E402

USER = ObjectId()
CHAT = "12345"


def fresh_db():
    db = FakeDB()
    db["users"].insert_one({"_id": USER, "name": "Test User", "email": "me@example.org",
                            "emailConfig": {"host": "smtp.test", "port": "587", "email": "me@test.dev",
                                            "password": "x",
                                            "template": {"subject": "{title} at {company}",
                                                         "body": "Hi {firstName}, about {company}{jobRoleSentence}."}}})
    adb.set_db(db)
    adb.set_dry_run(False)
    mongo_client.get_db = lambda: db
    outreach.is_primary_user = lambda user_id, db=None: False  # never touch frontend_jobs.json
    q._indexes_done.clear()
    q.ensure_indexes(db)
    return db


SETTINGS = st.normalize({"enabled": True, "activeHours": {"start": "09:00", "end": "21:00"},
                         "dailyEmailCap": 5, "autoSend": {"enabled": True, "minScore": 85, "requireVerified": True}})
NOON = datetime(2026, 9, 29, 12, 0)


# --- auto-send rule -----------------------------------------------------------------------------------

def test_auto_send_decision_matrix():
    good = {"contactEmail": "hr@acme.io", "emailVerified": True, "score": 90}
    assert st.auto_send_decision(good, SETTINGS, NOON, 0, False) == (True, "")
    cases = [
        ({**good, "score": 80}, NOON, 0, False, "below the auto-send threshold"),
        ({**good, "emailVerified": False}, NOON, 0, False, "not verified"),
        ({**good, "contactEmail": None}, NOON, 0, False, "No recruiter email"),
        (good, datetime(2026, 9, 29, 22, 30), 0, False, "Outside active hours"),
        (good, NOON, 5, False, "Daily email cap"),
        (good, NOON, 0, True, "Already emailed this company"),
    ]
    for item, now, sent, recent, expect in cases:
        ok, reason = st.auto_send_decision(item, SETTINGS, now, sent, recent)
        assert not ok and expect in reason, (item, reason)
    assert st.auto_send_decision({**good, "score": 85}, SETTINGS, NOON, 4, False)[0]  # boundary: >= and < cap
    off = st.normalize({"autoSend": {"enabled": False}})
    assert st.auto_send_decision(good, off, NOON, 0, False) == (False, "Auto-send is turned off")
    lax = st.normalize({"autoSend": {"requireVerified": False}})
    assert st.auto_send_decision({**good, "emailVerified": False}, lax, NOON, 0, False)[0]


def test_active_hours_across_midnight():
    night = {"activeHours": {"start": "22:00", "end": "02:00"}}
    at = lambda h, m=0: datetime(2026, 9, 29, h, m)  # noqa: E731
    assert st.in_active_hours(night, at(23))
    assert st.in_active_hours(night, at(0, 30))
    assert st.in_active_hours(night, at(22))
    assert not st.in_active_hours(night, at(2))
    assert not st.in_active_hours(night, at(12))
    day = {"activeHours": {"start": "09:00", "end": "21:00"}}
    assert st.in_active_hours(day, at(9)) and st.in_active_hours(day, at(20, 59))
    assert not st.in_active_hours(day, at(21)) and not st.in_active_hours(day, at(8, 59))
    assert st.in_active_hours({"activeHours": {"start": "00:00", "end": "00:00"}}, at(3))


def test_settings_defaults_and_clamps():
    s = st.normalize({"intervalMinutes": 5, "sources": ["LinkedIn", "bogus"], "autoSend": {"minScore": 70}})
    assert s["intervalMinutes"] == 30 and s["sources"] == ["linkedin"]
    assert s["autoSend"] == {"enabled": True, "minScore": 70, "requireVerified": True}
    assert s["activeHours"] == {"start": "09:00", "end": "21:00"} and s["dailyEmailCap"] == 12


# --- queue --------------------------------------------------------------------------------------------

def test_queue_upsert_is_unique_per_user_and_job():
    db = fresh_db()
    a = q.upsert_item(USER, "https://jobs/1", {"title": "Dev", "company": "Acme", "status": "pending_email"}, db)
    b = q.upsert_item(USER, "https://jobs/1", {"title": "Dev 2", "company": "Acme",
                                               "contactEmail": "hr@acme.io", "status": "pending_approval"}, db)
    assert a["_id"] == b["_id"]
    assert db["automation_queue"].count_documents({}) == 1
    assert b["title"] == "Dev 2" and b["status"] == "pending_approval" and b["createdAt"] == a["createdAt"]
    other = q.upsert_item(ObjectId(), "https://jobs/1", {"title": "Dev"}, db)
    assert other["_id"] != a["_id"]
    try:
        db["automation_queue"].insert_one({"userId": USER, "jobRef": "https://jobs/1"})
        raise AssertionError("unique index not enforced")
    except DuplicateKeyError:
        pass
    # A final state is never reopened by a later upsert, and bad transitions are refused
    q.set_status(a["_id"], "skipped", db)
    c = q.upsert_item(USER, "https://jobs/1", {"status": "pending_approval"}, db)
    assert c["status"] == "skipped"
    assert q.set_status(a["_id"], "approved", db) is None


# --- sending ------------------------------------------------------------------------------------------

def _patch_smtp(sent):
    outreach._smtp_send = lambda cfg, msg: sent.append(msg)
    outreach.load_resume_attachment = lambda user, primary=False: ("cv.pdf", b"%PDF-1.4 test")


def test_send_queue_item_marks_sent_and_enforces_cap():
    db = fresh_db()
    sent = []
    _patch_smtp(sent)
    db["jobs"].insert_one({"userId": USER, "ReferenceURL": "https://jobs/2", "Title": "Dev", "Company": "Acme",
                           "Status": "Pending Outreach"})
    item = q.upsert_item(USER, "https://jobs/2", {"title": "Dev", "company": "Acme", "contactEmail": "hr@acme.io",
                                                  "emailVerified": True, "score": 90, "status": "pending_approval",
                                                  "draft": {"subject": "S", "body": "B"}}, db)
    ok, msg = outreach.send_queue_item(item, db, auto=True)
    assert ok, msg
    assert len(sent) == 1 and sent[0]["To"] == "hr@acme.io"
    done = q.get_item(item["_id"], db)
    assert done["status"] == "sent" and isinstance(done["sentAt"], datetime)
    job = db["jobs"].find_one({"ReferenceURL": "https://jobs/2"})
    assert job["Status"] == "Auto-Applied" and "hr@acme.io" in job["sent_emails"]
    act = db["activity_logs"].find_one({"type": "EMAIL_SENT"})
    assert act and act["userId"] == USER
    assert st.sent_today_count(USER, db) == 1
    # Company dedupe blocks a second auto-send to the same company
    item2 = q.upsert_item(USER, "https://jobs/3", {"title": "Dev", "company": "Acme Pvt Ltd",
                                                   "contactEmail": "other@acme.io", "emailVerified": True,
                                                   "status": "pending_approval", "draft": {"subject": "S", "body": "B"}}, db)
    ok, msg = outreach.send_queue_item(item2, db, auto=True)
    assert not ok and "company" in msg
    # Daily cap is enforced for approved sends too
    st.save_settings(USER, {"dailyEmailCap": 1}, db)
    q.set_status(item2["_id"], "approved", db)
    ok, msg = outreach.send_queue_item(q.get_item(item2["_id"], db), db, auto=False)
    assert not ok and "cap" in msg and len(sent) == 1
    assert q.get_item(item2["_id"], db)["status"] == "approved"


def test_process_job_auto_sends_or_queues():
    db = fresh_db()
    sent = []
    _patch_smtp(sent)
    s = st.normalize({"activeHours": {"start": "00:00", "end": "00:00"}})
    verifier = lambda email: {"status": "deliverable", "deliverable": True}  # noqa: E731
    jobs = [
        {"ReferenceURL": "https://jobs/a", "Title": "Dev", "Company": "Alpha", "Score": 92},
        {"ReferenceURL": "https://jobs/b", "Title": "Dev", "Company": "Beta", "Score": 70},
        {"ReferenceURL": "https://jobs/c", "Title": "Dev", "Company": "Gamma", "Score": 95},
    ]
    parse = {"https://jobs/a": {"extractedEmail": "hr@alpha.io"}, "https://jobs/b": {"extractedEmail": "hr@beta.io"},
             "https://jobs/c": {}}
    for j in jobs:
        db["jobs"].insert_one(dict(j, userId=USER, Status="Filtered"))
    results = [runner.process_job(j, USER, s, db, jd_runner=lambda job: parse[job["ReferenceURL"]],
                                  verifier=verifier) for j in jobs]
    assert results == ["auto_sent", "queued", "queued"], results
    a = q.find_item(USER, "https://jobs/a", db)
    assert a["status"] == "sent" and a["reason"].startswith("auto-sent: score 92 >= 85")
    b = q.find_item(USER, "https://jobs/b", db)
    assert b["status"] == "pending_approval" and "below" in b["reason"]
    assert b["draft"]["subject"] == "Dev at Beta" and "Hi Hiring Team, about Beta" in b["draft"]["body"]
    c = q.find_item(USER, "https://jobs/c", db)
    assert c["status"] == "pending_email" and c["contactEmail"] is None
    assert len(sent) == 1


# --- Telegram -----------------------------------------------------------------------------------------

class FakeResp:
    def __init__(self, result):
        self.status_code = 200
        self._result = result

    def json(self):
        return {"ok": True, "result": self._result}


class FakeHttp:
    def __init__(self):
        self.calls = []
        self.next_id = 100

    def post(self, url, json=None, timeout=None):
        method = url.rsplit("/", 1)[-1]
        self.calls.append((method, json))
        if method == "sendMessage":
            self.next_id += 1
            return FakeResp({"message_id": self.next_id})
        if method == "getUpdates":
            return FakeResp([])
        return FakeResp(True)

    def sent_texts(self):
        return [p["text"] for m, p in self.calls if m == "sendMessage"]


def make_bot(db):
    http = FakeHttp()
    return TelegramBot(USER, "TOKEN", CHAT, db=db, dry_run=False, http=http), http


def test_telegram_chat_filter_and_pause():
    db = fresh_db()
    bot, http = make_bot(db)
    bot.handle_update({"update_id": 1, "message": {"message_id": 1, "chat": {"id": 999}, "text": "/pause"}})
    assert http.calls == [] and not st.load_settings(USER, db)["paused"]
    bot.handle_update({"update_id": 2, "message": {"message_id": 2, "chat": {"id": int(CHAT)}, "text": "/pause"}})
    assert st.load_settings(USER, db)["paused"] is True
    cmd = db["automation_commands"].find_one({"command": "pause"})
    assert cmd and cmd["source"] == "telegram" and cmd["consumedAt"] is None
    assert any("Paused" in t for t in http.sent_texts())
    bot.handle_update({"update_id": 3, "message": {"message_id": 3, "chat": {"id": int(CHAT)}, "text": "/run"}})
    assert db["automation_commands"].find_one({"command": "run"})


def test_telegram_callback_send_approves_and_sends():
    db = fresh_db()
    bot, http = make_bot(db)
    item = q.upsert_item(USER, "https://jobs/t", {"title": "Dev <Senior>", "company": "Acme & Co",
                                                  "contactEmail": "hr@acme.io", "status": "pending_approval",
                                                  "draft": {"subject": "S", "body": "B"}}, db)
    bot.send_card(item)
    card = http.sent_texts()[-1]
    assert "Dev &lt;Senior&gt;" in card and "Acme &amp; Co" in card  # HTML-escaped
    assert q.get_item(item["_id"], db)["telegramMessageId"] == 101
    seen = []
    original = outreach.send_queue_item
    outreach.send_queue_item = lambda it, db=None, auto=False: (seen.append(it["status"]) or (True, "Sent to hr@acme.io"))
    try:
        # A callback from another chat is ignored
        bot.handle_update({"update_id": 5, "callback_query": {"id": "cb0", "data": f"send:{item['_id']}",
                                                              "message": {"message_id": 101, "chat": {"id": 1}}}})
        assert seen == [] and q.get_item(item["_id"], db)["status"] == "pending_approval"
        bot.handle_update({"update_id": 6, "callback_query": {"id": "cb1", "data": f"send:{item['_id']}",
                                                              "message": {"message_id": 101,
                                                                          "chat": {"id": int(CHAT)}}}})
    finally:
        outreach.send_queue_item = original
    assert seen == ["approved"]
    assert any(m == "answerCallbackQuery" for m, _ in http.calls)
    # Skip on another item
    other = q.upsert_item(USER, "https://jobs/u", {"title": "X", "company": "Y", "status": "pending_email"}, db)
    bot.handle_update({"update_id": 7, "callback_query": {"id": "cb2", "data": f"skip:{other['_id']}",
                                                          "message": {"message_id": 5, "chat": {"id": int(CHAT)}}}})
    assert q.get_item(other["_id"], db)["status"] == "skipped"


def test_telegram_reply_with_email():
    db = fresh_db()
    bot, http = make_bot(db)
    item = q.upsert_item(USER, "https://jobs/r", {"title": "Dev", "company": "Acme", "status": "pending_email"}, db)
    bot.send_card(item)
    mid = q.get_item(item["_id"], db)["telegramMessageId"]
    chat = {"id": int(CHAT)}
    bot.handle_update({"update_id": 8, "message": {"message_id": 9, "chat": chat, "text": "not-an-email",
                                                   "reply_to_message": {"message_id": mid}}})
    assert q.get_item(item["_id"], db)["status"] == "pending_email"
    assert "not a valid email" in http.sent_texts()[-1]
    bot.handle_update({"update_id": 9, "message": {"message_id": 10, "chat": chat, "text": " HR@Acme.io ",
                                                   "reply_to_message": {"message_id": mid}}})
    updated = q.get_item(item["_id"], db)
    assert updated["status"] == "pending_approval" and updated["contactEmail"] == "hr@acme.io"
    assert updated["emailVerified"] is False
    last = [p for m, p in http.calls if m == "sendMessage"][-1]
    buttons = [b["callback_data"] for b in last["reply_markup"]["inline_keyboard"][0]]
    assert f"send:{item['_id']}" in buttons  # the card is re-sent with a Send button
    assert updated["telegramMessageId"] != mid


def test_telegram_offset_persisted():
    db = fresh_db()
    bot, http = make_bot(db)
    http.post = lambda url, json=None, timeout=None: FakeResp(
        [{"update_id": 41, "message": {"message_id": 1, "chat": {"id": 7}, "text": "/help"}}])
    assert bot.poll_once() == 1
    assert db["automation_settings"].find_one({"userId": USER})["telegramOffset"] == 42


# --- LinkedIn logout detection ------------------------------------------------------------------------

AUTHWALL_HTML = ("<html><head><title>Sign Up | LinkedIn</title></head><body>" + "x" * 1200 +
                 '<form class="join-form" action="/signup/cold-join"></form>'
                 '<a href="https://www.linkedin.com/uas/login?session_redirect=jobs">Sign in</a></body></html>')
LOGIN_HTML = '<html><body><form class="login__form" action="/checkpoint/lg/login-submit"><input name="session_key"></form></body></html>'
SEARCH_HTML = ("<html><body><ul>"
               '<li data-occludable-job-id="4012345678"><div class="job-card-container" data-job-id="4012345678">'
               '<a class="job-card-list__title" href="/jobs/view/4012345678/">Frontend Engineer</a></div></li>'
               '</ul><a href="/uas/login">Sign in</a> Sign in to view more jobs</body></html>')
GUEST_HTML = ('<html><body><div class="base-card relative base-search-card job-search-card">'
              '<h3 class="base-search-card__title">Dev</h3></div><a href="/login">Sign in</a></body></html>')


def test_linkedin_logout_detection():
    assert detect_linkedin_logout(AUTHWALL_HTML)
    assert detect_linkedin_logout(LOGIN_HTML)
    assert detect_linkedin_logout("<html><body>" + "y" * 2000 + "</body></html>",
                                  "https://www.linkedin.com/authwall?trk=gf&sessionRedirect=x")
    assert detect_linkedin_logout("<html></html>", "https://www.linkedin.com/checkpoint/challenge/abc")
    assert detect_linkedin_logout(SEARCH_HTML) is None
    assert detect_linkedin_logout(SEARCH_HTML, "https://www.linkedin.com/uas/login") is None  # cards win
    assert detect_linkedin_logout(GUEST_HTML) is None
    assert detect_linkedin_logout("<html><body>no results</body></html>",
                                  "https://www.linkedin.com/jobs/search/?keywords=dev") is None


def test_linkedin_provider_raises_on_authwall():
    from subprocess import CompletedProcess
    from scraper_engine.linkedin_provider import LinkedInProvider
    p = LinkedInProvider()
    p._run_browser_cmd = lambda args, timeout=0: CompletedProcess(args, 0, "https://www.linkedin.com/authwall?x=1", "")
    try:
        p._check_logged_out("s", "<html><body>" + "z" * 1500 + "</body></html>")
        raise AssertionError("expected ScraperAuthError")
    except ScraperAuthError as e:
        assert e.provider == "linkedin" and "login" in e.message.lower()
    p._check_logged_out("s", SEARCH_HTML)  # has cards: no raise
    assert runner.parse_auth_lines("x\n[AUTH_REQUIRED] linkedin: LinkedIn shows a sign-in wall\ny") == [
        ("linkedin", "LinkedIn shows a sign-in wall")]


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
    print(f"\n{len(tests) - failures}/{len(tests)} passed")
    return failures


if __name__ == "__main__":
    sys.exit(1 if _run_all() else 0)
