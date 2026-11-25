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
os.environ["HR_FINDER_NO_VERIFALIA"] = "1"  # never spend Verifalia credits in tests (tests/test_verifalia.py stubs it)
sys.path.insert(0, ROOT)
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

from bson import ObjectId  # noqa: E402

import mongo_client  # noqa: E402
from automation import db as adb  # noqa: E402
from automation import contacts, outreach, runner  # noqa: E402
from automation import queue as q  # noqa: E402
from automation import settings as st  # noqa: E402
from automation.telegram_bot import TelegramBot  # noqa: E402
from fake_mongo import DuplicateKeyError, FakeDB  # noqa: E402
from scraper_engine.base import ScraperAuthError, detect_linkedin_logout  # noqa: E402

USER = ObjectId()
CHAT = "12345"


FINDER_CALLS = []
FINDER_TABLE = {}
_REAL_FIND_RECRUITER = contacts._find_recruiter


def teardown_module(module=None):
    """Undoes fresh_db's finder stub so it does not leak into other test modules (pytest calls this after the
    module; so does the plain runner). The fake database / SMTP stubs stay: they only keep code off real services."""
    contacts._find_recruiter = _REAL_FIND_RECRUITER


def finder_result(email=None, label=None, name=None, title="Talent Acquisition", reason="stub", task=None, state="none"):
    return {"found": bool(email), "pass": "database" if email else None,
            "contact": {"name": name or "", "title": title, "email": email or "", "phone": "", "linkedinUrl": "",
                        "contactId": None},
            "emailLabel": label, "reason": reason, "evidence": ["stub"], "company": {}, "timingsMs": {},
            "background": {"state": state, "taskId": task, "what": []}}


def fake_finder(job, user_id, persist, background):
    FINDER_CALLS.append({"company": job.get("Company"), "persist": persist, "background": background,
                         "user_id": user_id})
    return FINDER_TABLE.get(job.get("Company")) or finder_result()


def fresh_db():
    FINDER_CALLS.clear()
    FINDER_TABLE.clear()
    FINDER_TABLE.update({"Alpha": finder_result("hr@alpha.io", "verified", "Asha"),
                         "Beta": finder_result("hr@beta.io", "verified")})
    contacts._find_recruiter = fake_finder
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
    outreach.ai_write = lambda *a, **k: {"source": "template"}  # never call the real LLM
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
    # Only `verified` is ever auto-sent: turning requireVerified off does not change that
    lax = st.normalize({"enabled": True, "autoSend": {"requireVerified": False}})
    for unverified in ({**good, "emailVerified": False}, {**good, "emailVerified": False, "emailLabel": "likely"},
                       {**good, "emailLabel": "likely"}):
        ok, reason = st.auto_send_decision(unverified, lax, NOON, 0, False)
        assert not ok and "not verified" in reason, (unverified, reason)
    assert st.auto_send_decision({**good, "emailLabel": "verified"}, lax, NOON, 0, False) == (True, "")


def test_paused_or_disabled_automation_never_auto_sends():
    good = {"contactEmail": "hr@acme.io", "emailVerified": True, "emailLabel": "verified", "score": 90}
    paused = dict(SETTINGS, paused=True)
    assert st.auto_send_decision(good, paused, NOON, 0, False) == (False, st.PAUSED_REASON)
    assert st.auto_send_decision(good, paused, NOON, 0, False, manual_run=True) == (False, st.PAUSED_REASON)
    off = dict(SETTINGS, enabled=False)
    ok, reason = st.auto_send_decision(good, off, NOON, 0, False)
    assert not ok and "turned off" in reason
    # A run the user started goes ahead while automation is off (as the worker's manual runs do)
    assert st.auto_send_decision(good, off, NOON, 0, False, manual_run=True) == (True, "")
    # Item-specific reasons come first, so the card still says why this job would not be auto-sent anyway
    assert "below" in st.auto_send_decision({**good, "score": 50}, paused, NOON, 0, False)[1]
    # The send itself re-reads `paused`: a pause during a long run stops the remaining auto-sends
    db = fresh_db()
    sent = []
    _patch_smtp(sent)
    item = q.upsert_item(USER, "https://jobs/pz", {"title": "Dev", "company": "Acme", "contactEmail": "hr@acme.io",
                                                   "emailVerified": True, "emailLabel": "verified", "score": 90,
                                                   "status": "pending_approval", "draft": {"subject": "S", "body": "B"}},
                         db)
    st.save_settings(USER, {"enabled": True, "paused": True}, db)
    assert outreach.send_queue_item(item, db, auto=True) == (False, st.PAUSED_REASON) and sent == []
    assert q.get_item(item["_id"], db)["status"] == "pending_approval"
    # A send the user approved is not an auto-send: pausing does not block it
    ok, msg = outreach.send_queue_item(q.set_status(item["_id"], "approved", db), db, auto=False)
    assert ok, msg
    assert len(sent) == 1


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
    s = st.normalize({"enabled": True, "activeHours": {"start": "00:00", "end": "00:00"}})
    # The recruiter (and its label) comes from the stubbed finder (FINDER_TABLE): Alpha and Beta verified, Gamma none
    jobs = [
        {"ReferenceURL": "https://jobs/a", "Title": "Dev", "Company": "Alpha", "Score": 92},
        {"ReferenceURL": "https://jobs/b", "Title": "Dev", "Company": "Beta", "Score": 70},
        {"ReferenceURL": "https://jobs/c", "Title": "Dev", "Company": "Gamma", "Score": 95},
    ]
    for j in jobs:
        db["jobs"].insert_one(dict(j, userId=USER, Status="Filtered"))
    results = [runner.process_job(j, USER, s, db, jd_runner=lambda job: {}) for j in jobs]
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


# --- command expiry, run documents and live progress --------------------------------------------------

def _snapshot(db, skip=("automation_runs",)):
    import copy
    return {name: copy.deepcopy(coll.docs) for name, coll in db.colls.items() if name not in skip}


class _RunEnv:
    """Keeps run_for_user away from the repository's lock/status files."""

    def __enter__(self):
        import tempfile
        self.tmp = tempfile.TemporaryDirectory()
        self.saved = (runner.RUN_LOCK_FILE, runner.dashboard_pipeline_running)
        runner.RUN_LOCK_FILE = os.path.join(self.tmp.name, ".automation_run.lock")
        runner.dashboard_pipeline_running = lambda: False
        return self

    def __exit__(self, *exc):
        runner.RUN_LOCK_FILE, runner.dashboard_pipeline_running = self.saved
        self.tmp.cleanup()


def test_command_expiry():
    import automation_worker
    db = fresh_db()
    saved_ttl = os.environ.get("AUTOMATION_COMMAND_TTL_SECONDS")
    os.environ["AUTOMATION_COMMAND_TTL_SECONDS"] = "60"
    try:
        assert st.command_ttl_seconds() == 60
        now = datetime.utcnow()
        stale_run = runner.create_run_doc(USER, db, trigger="manual", source="mcp")
        stale = db["automation_commands"].insert_one({
            "userId": USER, "command": "run", "source": "mcp", "createdAt": now - timedelta(minutes=20),
            "consumedAt": None, "runId": stale_run}).inserted_id
        no_date = db["automation_commands"].insert_one({"userId": USER, "command": "run", "source": "dashboard",
                                                        "consumedAt": None}).inserted_id
        fresh_run = runner.create_run_doc(USER, db, trigger="manual", source="mcp")
        fresh = db["automation_commands"].insert_one({
            "userId": USER, "command": "run", "source": "mcp", "createdAt": now, "consumedAt": None,
            "runId": fresh_run, "sources": ["naukri"]}).inserted_id
        assert st.pending_command_count(USER, db) == 1

        worker = automation_worker.Worker(dry_run=False)
        worker.poll_commands()
        for cid in (stale, no_date):
            cmd = db["automation_commands"].find_one({"_id": cid})
            assert cmd["result"] == "expired" and isinstance(cmd["consumedAt"], datetime), cmd
        run = db["automation_runs"].find_one({"_id": stale_run})
        assert run["status"] == "expired" and run["phase"] == "done" and "60 s" in run["phaseDetail"]
        cmd = db["automation_commands"].find_one({"_id": fresh})
        assert cmd["result"] == "run queued" and cmd["consumedAt"]
        # Only the fresh command became a run, and it carries its run document and sources
        assert worker.pending_runs == [(USER, "manual", {"run_id": fresh_run, "sources": ["naukri"], "source": "mcp"})]
        assert db["automation_runs"].find_one({"_id": fresh_run})["status"] == "queued"
        assert st.pending_command_count(USER, db) == 0

        # A dashboard/Telegram command (no runId) gets a run document; with a run already waiting it is merged away
        tg = db["automation_commands"].insert_one({"userId": USER, "command": "run", "source": "telegram",
                                                   "createdAt": datetime.utcnow(), "consumedAt": None}).inserted_id
        worker.poll_commands()
        cmd = db["automation_commands"].find_one({"_id": tg})
        assert cmd["result"] == "run already queued" and cmd["runId"]
        assert db["automation_runs"].find_one({"_id": cmd["runId"]})["status"] == "skipped"
        assert len(worker.pending_runs) == 1
        # A scheduled run that is waiting takes over the run document of a manual command
        other = ObjectId()
        worker.request_run(other, "schedule")
        assert worker.request_run(other, "manual", run_id=fresh_run, source="mcp")
        assert worker.pending_runs[-1] == (other, "manual", {"run_id": fresh_run, "sources": None, "source": "mcp"})
        # Startup closes runs whose process died
        dead = db["automation_runs"].insert_one({"userId": USER, "status": "running", "pid": 0}).inserted_id
        mine = db["automation_runs"].insert_one({"userId": USER, "status": "running", "pid": os.getpid()}).inserted_id
        worker.fail_stale_runs()
        assert db["automation_runs"].find_one({"_id": dead})["status"] == "abandoned"
        assert db["automation_runs"].find_one({"_id": mine})["status"] == "running"
    finally:
        if saved_ttl is None:
            os.environ.pop("AUTOMATION_COMMAND_TTL_SECONDS", None)
        else:
            os.environ["AUTOMATION_COMMAND_TTL_SECONDS"] = saved_ttl
    assert st.command_ttl_seconds() == (int(saved_ttl) if saved_ttl else 900)


SCRAPE_OUTPUT = """>>> Running Scraper: LinkedIn (Role: 'Dev', Loc: 'Pune') <<<
Extracted 18 raw jobs from LinkedIn.
>>> Running Scraper: Naukri (Role: 'Dev', Loc: 'Pune') <<<
Extracted 7 raw jobs from Naukri.
Raw Scraped: 25 | Qualified: 3 | Newly Inserted: 3
"""


def test_once_run_starts_finder_tasks_in_a_detached_process():
    import automation_worker
    db = fresh_db()
    sent = []
    _patch_smtp(sent)
    seen = []
    original = runner.run_for_user
    runner.run_for_user = lambda uid, **kw: seen.append(kw) or {"status": "ok"}
    try:
        automation_worker.Worker(only_user=USER).run_once()
    finally:
        runner.run_for_user = original
    # --once exits when its run ends: thread tasks would die with it (items stuck on "Searching for a recruiter…")
    assert seen and seen[0]["finder_background"] == "process", seen
    # run_for_user hands the mode on to hr_finder
    st.save_settings(USER, {"enabled": True, "activeHours": {"start": "00:00", "end": "00:00"}}, db)

    def scraper(user_id, sources, max_jobs):
        db["jobs"].insert_one({"userId": USER, "ReferenceURL": "https://jobs/o1", "Title": "Dev", "Company": "Alpha",
                               "Score": 60, "Status": "Filtered", "created_at": datetime.utcnow() + timedelta(seconds=5)})
        return 0, ""

    with _RunEnv():
        runner.run_for_user(USER, trigger="manual", db=db, dry_run=False, scraper=scraper, jd_runner=lambda j: {},
                            finder_background="process")
    assert [c["background"] for c in FINDER_CALLS] == ["process"], FINDER_CALLS
    assert sent == []


def test_scrape_progress_detail():
    partial = SCRAPE_OUTPUT.split("Extracted 7")[0]
    assert runner.scrape_progress(partial) == ("LinkedIn 18 scraped; now: Naukri", 18)
    assert runner.scrape_progress(SCRAPE_OUTPUT) == ("LinkedIn 18, Naukri 7 scraped; filtering / saving", 25)
    assert runner.scrape_progress("") == ("", 0)


def test_run_writes_progress_and_items():
    db = fresh_db()
    sent = []
    _patch_smtp(sent)
    st.save_settings(USER, {"enabled": True, "activeHours": {"start": "00:00", "end": "00:00"},
                            "sources": ["linkedin", "indeed"]}, db)
    parse = {"https://jobs/p1": {"extractedEmail": "hr@alpha.io"}, "https://jobs/p2": {"extractedEmail": "hr@beta.io"},
             "https://jobs/p3": {}}
    seen = {}

    def scraper(user_id, sources, max_jobs):
        seen["sources"] = list(sources)
        seen["during"] = db["automation_runs"].find_one({"_id": run_id})
        later = datetime.utcnow() + timedelta(seconds=5)
        for ref, company, score in (("https://jobs/p1", "Alpha", 92), ("https://jobs/p2", "Beta", 70),
                                    ("https://jobs/p3", "Gamma", 95), ("https://jobs/p4", "Delta", 60)):
            db["jobs"].insert_one({"userId": USER, "ReferenceURL": ref, "Title": "Frontend Dev", "Company": company,
                                   "Score": score, "Status": "Filtered", "created_at": later})
        return 0, SCRAPE_OUTPUT

    def jd_runner(job):
        if job["ReferenceURL"] == "https://jobs/p4":
            raise RuntimeError("jd_parser exploded")
        return parse[job["ReferenceURL"]]

    details = []
    runs = db["automation_runs"]
    original_update = runs.update_one

    def recording_update(flt, update, **kw):
        detail = (update.get("$set") or {}).get("phaseDetail")
        if detail:
            details.append(((update["$set"]).get("phase"), detail))
        return original_update(flt, update, **kw)

    runs.update_one = recording_update
    summaries = []

    class Notifier(runner.NullNotifier):
        def run_summary(self, user_id, status, summary, items=None):
            summaries.append((status, list(items or [])))

    run_id = runner.create_run_doc(USER, db, trigger="manual", source="mcp")
    assert runs.find_one({"_id": run_id})["phase"] == "queued"
    with _RunEnv():
        result = runner.run_for_user(USER, trigger="manual", db=db, dry_run=False, notifier=Notifier(),
                                     scraper=scraper, jd_runner=jd_runner, run_id=run_id, sources=["naukri", "bogus"])
    assert seen["sources"] == ["naukri"]  # one-run override; the saved sources are untouched
    assert st.load_settings(USER, db)["sources"] == ["linkedin", "indeed"]
    assert seen["during"]["status"] == "running" and seen["during"]["phase"] == "scraping"
    assert seen["during"]["pid"] == os.getpid()
    assert runs.count_documents({}) == 1 and result["runId"] == str(run_id) and result["status"] == "ok"

    run = runs.find_one({"_id": run_id})
    assert run["status"] == "ok" and run["phase"] == "done" and run["dryRun"] is False
    assert run["trigger"] == "manual" and run["source"] == "mcp" and run["sources"] == ["naukri"]
    assert isinstance(run["updatedAt"], datetime) and isinstance(run["finishedAt"], datetime)
    assert run["summary"]["scraped"] == 25 and run["summary"]["qualified"] == 3
    assert run["summary"]["autoSent"] == 1 and run["summary"]["queued"] == 2 and len(run["summary"]["errors"]) == 1
    assert ("processing", "job 1/4: Frontend Dev @ Gamma") in details and details[-1][0] == "done", details
    assert ("processing", "job 4/4: Frontend Dev @ Delta") in details

    by_company = {i["company"]: i for i in run["items"]}
    assert [i["company"] for i in run["items"]] == ["Gamma", "Alpha", "Beta", "Delta"]  # best score first
    for i in run["items"]:
        assert set(i) == {"jobRef", "title", "company", "score", "outcome", "reason", "contactEmail",
                          "emailVerified", "queueId", "emailLabel", "contactReason", "finderPass",
                          "finderTaskId"}, i
    alpha = by_company["Alpha"]
    assert alpha["outcome"] == "auto_sent" and alpha["contactEmail"] == "hr@alpha.io" and alpha["emailVerified"]
    assert q.get_item(alpha["queueId"], db)["status"] == "sent" and len(sent) == 1
    assert by_company["Beta"]["outcome"] == "queued_pending_approval" and "below" in by_company["Beta"]["reason"]
    gamma = by_company["Gamma"]
    assert gamma["outcome"] == "queued_pending_email" and gamma["contactEmail"] is None
    assert q.get_item(gamma["queueId"], db)["status"] == "pending_email"
    delta = by_company["Delta"]
    assert delta["outcome"] == "error" and "exploded" in delta["reason"] and delta["queueId"] is None
    assert summaries and summaries[0][0] == "ok" and len(summaries[0][1]) == 4
    assert st.load_settings(USER, db)["lastRunStatus"] == "ok"
    assert runner.active_run(USER, db) is None

    # A second run finds p1-p3 queued already; a job already sent/skipped is reported as skipped
    job = {"ReferenceURL": "https://jobs/p1", "Title": "Frontend Dev", "Company": "Alpha", "Score": 92}
    again = runner.process_job_item(job, USER, st.load_settings(USER, db), db, jd_runner=lambda j: parse["https://jobs/p1"])
    assert again["outcome"] == "skipped" and again["reason"] == "Already sent" and len(sent) == 1


def test_dry_run_writes_only_the_run_doc():
    db = fresh_db()
    sent = []
    _patch_smtp(sent)
    st.save_settings(USER, {"enabled": True, "activeHours": {"start": "00:00", "end": "00:00"},
                            "lastRunAt": datetime.utcnow() - timedelta(hours=2)}, db)
    db["hr_contacts"].insert_one({"company_name": "Alpha", "proEmail": "hr@alpha.io", "firstName": "Asha",
                                  "verificationStatus": "deliverable"})
    for ref, company, score in (("https://jobs/d1", "Alpha", 93), ("https://jobs/d2", "Beta", 88)):
        db["jobs"].insert_one({"userId": USER, "ReferenceURL": ref, "Title": "Dev", "Company": company, "Score": score,
                               "Status": "Filtered", "created_at": datetime.utcnow()})
    FINDER_TABLE.pop("Beta")
    before = _snapshot(db)

    def forbidden(*a, **k):
        raise AssertionError("a dry run must not scrape or run jd_parser")

    # 1) dry_run=True on a writable database: the runner itself writes nothing but the run document
    with _RunEnv():
        result = runner.run_for_user(USER, trigger="manual", db=db, dry_run=True, scraper=forbidden,
                                     jd_runner=forbidden)
    assert _snapshot(db) == before and sent == []
    assert FINDER_CALLS and all(c["persist"] is False for c in FINDER_CALLS), FINDER_CALLS  # dry run: read-only
    run = db["automation_runs"].find_one({"_id": ObjectId(result["runId"])})
    assert run["dryRun"] is True and run["status"] == "ok" and run["phase"] == "done"
    outcomes = {i["company"]: i for i in run["items"]}
    assert outcomes["Alpha"]["outcome"] == "would_auto_send" and outcomes["Alpha"]["contactEmail"] == "hr@alpha.io"
    assert outcomes["Alpha"]["reason"].startswith("would auto-send") and outcomes["Alpha"]["queueId"] is None
    assert outcomes["Beta"]["outcome"] == "would_queue" and "No recruiter email" in outcomes["Beta"]["reason"]
    assert run["summary"]["autoSent"] == 1 and run["summary"]["queued"] == 1
    assert "[dry-run]" in run["phaseDetail"]

    # 2) the wrapper --dry-run uses: every write is dropped except to automation_runs
    ro = adb.ReadOnlyDB(db, writable=("automation_runs",))
    ro["automation_queue"].insert_one({"userId": USER, "jobRef": "x"})
    ro["automation_settings"].update_one({"userId": USER}, {"$set": {"paused": True}})
    ro["jobs"].update_many({}, {"$set": {"Status": "Gone"}})
    assert _snapshot(db) == before
    run_id = runner.create_run_doc(USER, ro, dry_run=True, source="mcp")
    with _RunEnv():
        runner.run_for_user(USER, trigger="manual", db=ro, dry_run=True, scraper=forbidden, jd_runner=forbidden,
                            run_id=run_id)
    assert _snapshot(db) == before and db["automation_runs"].count_documents({}) == 2
    assert len(db["automation_runs"].find_one({"_id": run_id})["items"]) == 2


def test_telegram_status_and_summary_show_run():
    db = fresh_db()
    bot, http = make_bot(db)
    bot.cmd_status()
    assert "Run in progress" not in http.sent_texts()[-1]
    run_id = runner.create_run_doc(USER, db, source="mcp")
    db["automation_runs"].update_one({"_id": run_id}, {"$set": {
        "status": "running", "phase": "processing", "phaseDetail": "job 4/12: Frontend Dev @ Acme <x>",
        "summary": {"autoSent": 1, "queued": 2}}})
    bot.cmd_status()
    text = http.sent_texts()[-1]
    assert "Run in progress</b>: processing - job 4/12: Frontend Dev @ Acme &lt;x&gt;" in text
    assert "1 auto-sent, 2 waiting" in text
    # A run that stopped updating (crashed) is not shown as live
    db["automation_runs"].update_one({"_id": run_id}, {"$set": {"updatedAt": datetime.utcnow() - timedelta(hours=1)}})
    bot.cmd_status()
    assert "Run in progress" not in http.sent_texts()[-1]

    items = [{"title": "Dev", "company": "Alpha", "outcome": "auto_sent", "contactEmail": "hr@alpha.io", "score": 92}]
    items += [{"title": f"Dev {n}", "company": "Beta", "outcome": "queued_pending_approval", "score": 70,
               "reason": "Score 70 is below the auto-send threshold 85"} for n in range(14)]
    items.append({"title": "Bad", "company": "Zeta", "outcome": "error", "reason": "x"})
    bot.run_summary(USER, "ok", {"scraped": 30, "qualified": 15, "autoSent": 1, "queued": 14, "errors": []}, items=items)
    text = http.sent_texts()[-1]
    lines = text.split("\n")
    assert lines[2] == "Sent: Dev @ Alpha -> hr@alpha.io"
    assert lines[3].startswith("Waiting: Dev 0 @ Beta (70) - Score 70")
    assert len(lines) == 2 + 10 and lines[-1].startswith("... and 6 more") and "Zeta" not in text
    bot.run_summary(USER, "ok", {"scraped": 1})  # items are optional
    assert http.sent_texts()[-1].count("\n") == 1


def test_stale_runs_are_abandoned_with_a_reason():
    db = fresh_db()
    runs = db["automation_runs"]
    old = datetime.utcnow() - timedelta(minutes=30)
    other = ObjectId()
    dead = runs.insert_one({"userId": USER, "status": "running", "pid": 0, "updatedAt": old}).inserted_id
    alive = runs.insert_one({"userId": USER, "status": "running", "pid": os.getpid()}).inserted_id
    orphan = runs.insert_one({"userId": USER, "status": "queued", "createdAt": old, "updatedAt": old}).inserted_id
    fresh = runs.insert_one({"userId": USER, "status": "queued", "createdAt": datetime.utcnow()}).inserted_id
    waiting = runs.insert_one({"userId": USER, "status": "queued", "createdAt": old, "updatedAt": old}).inserted_id
    db["automation_commands"].insert_one({"userId": USER, "command": "run", "createdAt": datetime.utcnow(),
                                          "consumedAt": None, "runId": waiting})
    theirs = runs.insert_one({"userId": other, "status": "running", "pid": 0}).inserted_id
    assert runner.fail_stale_runs(db, user_id=USER) == 2
    get = lambda i: runs.find_one({"_id": i})  # noqa: E731
    assert get(dead)["status"] == "abandoned" and "gone" in get(dead)["phaseDetail"]
    assert get(dead)["phase"] == "done" and get(dead).get("neverStarted") is None
    assert get(orphan)["status"] == "abandoned" and get(orphan)["neverStarted"] is True
    assert "never started" in get(orphan)["phaseDetail"]
    assert [get(i)["status"] for i in (alive, fresh, waiting, theirs)] == ["running", "queued", "queued", "running"]
    assert runner.fail_stale_runs(db) == 1 and get(theirs)["status"] == "abandoned"  # no user filter: every user


def test_run_now_while_a_run_is_active_does_not_queue_another():
    import automation_worker
    db = fresh_db()
    worker = automation_worker.Worker(dry_run=False)
    # a run in this worker
    worker.active_user = USER
    cmd = db["automation_commands"].insert_one({"userId": USER, "command": "run", "source": "dashboard",
                                                "createdAt": datetime.utcnow(), "consumedAt": None}).inserted_id
    worker.poll_commands()
    done = db["automation_commands"].find_one({"_id": cmd})
    assert done["result"] == "run already in progress", done
    assert worker.pending_runs == []
    assert db["automation_runs"].find_one({"_id": done["runId"]})["status"] == "skipped"
    # a live one-off run in another process (a run document that keeps reporting progress)
    worker.active_user = None
    db["automation_runs"].insert_one({"userId": USER, "status": "running", "updatedAt": datetime.utcnow(),
                                      "startedAt": datetime.utcnow(), "pid": os.getpid()})
    mcp_run = runner.create_run_doc(USER, db, trigger="manual", source="mcp")
    cmd = db["automation_commands"].insert_one({"userId": USER, "command": "run", "source": "mcp", "runId": mcp_run,
                                                "createdAt": datetime.utcnow(), "consumedAt": None}).inserted_id
    worker.poll_commands()
    assert db["automation_commands"].find_one({"_id": cmd})["result"] == "run already in progress"
    assert db["automation_runs"].find_one({"_id": mcp_run})["status"] == "skipped"
    assert worker.pending_runs == []


def test_pause_cancels_the_run_after_its_step():
    import automation_worker
    db = fresh_db()
    st.save_settings(USER, {"enabled": True, "activeHours": {"start": "00:00", "end": "00:00"}}, db)
    called = []

    def scraper(user_id, sources, max_jobs):
        later = datetime.utcnow() + timedelta(seconds=5)
        for ref, company in (("https://jobs/c1", "Alpha"), ("https://jobs/c2", "Beta")):
            db["jobs"].insert_one({"userId": USER, "ReferenceURL": ref, "Title": "Dev", "Company": company,
                                   "Score": 60, "Status": "Filtered", "created_at": later})
        return 0, SCRAPE_OUTPUT

    def jd_runner(job):
        called.append(job["ReferenceURL"])
        # the user pauses while the first job is processed (the worker consumes the pause command)
        db["automation_commands"].insert_one({"userId": USER, "command": "pause", "source": "dashboard",
                                              "createdAt": datetime.utcnow(), "consumedAt": None})
        automation_worker.Worker().poll_commands()
        return {}

    run_id = runner.create_run_doc(USER, db, trigger="manual", source="dashboard")
    with _RunEnv():
        result = runner.run_for_user(USER, trigger="manual", db=db, dry_run=False, scraper=scraper,
                                     jd_runner=jd_runner, run_id=run_id)
    run = db["automation_runs"].find_one({"_id": run_id})
    assert result["status"] == "cancelled" and run["status"] == "cancelled", run
    assert "paused by user" in run["phaseDetail"] and run["phase"] == "done"
    assert len(called) == 1 and len(run["items"]) == 1  # the current step finished, the next job never started
    assert st.load_settings(USER, db)["paused"] is True
    assert st.load_settings(USER, db)["lastRunStatus"] == "cancelled"
    # pausing while the scrape runs: no job is processed
    run2 = runner.create_run_doc(USER, db, trigger="manual", source="dashboard")

    def scraper2(user_id, sources, max_jobs):
        runner.request_cancel(USER, db)
        return 0, SCRAPE_OUTPUT

    called.clear()
    with _RunEnv():
        assert runner.run_for_user(USER, trigger="manual", db=db, dry_run=False, scraper=scraper2,
                                   jd_runner=jd_runner, run_id=run2)["status"] == "cancelled"
    assert called == []


class _ScraperEnv:
    """Points run_scraper at a throwaway scraper_pipeline.py and temp logs."""

    def __init__(self, script):
        import tempfile
        self.tmp = tempfile.TemporaryDirectory()
        with open(os.path.join(self.tmp.name, "scraper_pipeline.py"), "w", encoding="utf-8") as f:
            f.write(script)

    def __enter__(self):
        self.saved = (runner.ROOT_DIR, runner.SCRAPE_LOG, runner.SCRAPE_LIVE_LOG, runner.python_cmd,
                      runner.CANCEL_POLL_SECONDS)
        runner.ROOT_DIR = self.tmp.name
        runner.SCRAPE_LOG = os.path.join(self.tmp.name, "scrape.log")
        runner.SCRAPE_LIVE_LOG = os.path.join(self.tmp.name, "live.log")
        runner.python_cmd = lambda: sys.executable
        runner.CANCEL_POLL_SECONDS = 0.2
        return self

    def __exit__(self, *exc):
        (runner.ROOT_DIR, runner.SCRAPE_LOG, runner.SCRAPE_LIVE_LOG, runner.python_cmd,
         runner.CANCEL_POLL_SECONDS) = self.saved
        self.tmp.cleanup()


def test_scraper_is_launched_unattended():
    os.environ.pop("JOBHUNT_UNATTENDED", None)
    with _ScraperEnv("import os\nprint('UNATTENDED=' + str(os.environ.get('JOBHUNT_UNATTENDED')))\n"):
        code, output = runner.run_scraper(USER, ["naukri"], 5)
    assert code == 0 and "UNATTENDED=1" in output, output
    assert "JOBHUNT_UNATTENDED" not in os.environ  # only the subprocess gets it


def test_pause_kills_the_running_scraper():
    import threading
    import time
    script = "import time\nprint('scraping', flush=True)\ntime.sleep(120)\nprint('NOT REACHED')\n"
    flag = {"on": False}
    with _ScraperEnv(script):
        started = time.monotonic()
        timer = threading.Timer(1.0, lambda: flag.update(on=True))
        timer.start()
        code, output = runner.run_scraper(USER, ["naukri"], 5, cancel=lambda: flag["on"])
        timer.join()
    assert time.monotonic() - started < 30, "scraper was not killed"
    assert code != 0 and "stopped: paused by user" in output and "NOT REACHED" not in output, (code, output)


def _job(db, ref, company, score, created=None, status="Filtered"):
    db["jobs"].insert_one({"userId": USER, "ReferenceURL": ref, "Title": "Dev", "Company": company, "Score": score,
                           "Status": status, "created_at": created or datetime.utcnow(),
                           "updated_at": created or datetime.utcnow()})


def test_candidate_jobs_include_recent_unqueued_backlog():
    db = fresh_db()
    now = datetime.utcnow()
    since = now - timedelta(minutes=5)
    _job(db, "https://j/new", "New", 70, now)                       # this run's scrape
    _job(db, "https://j/left1", "Left1", 90, now - timedelta(hours=5))   # qualified earlier, never queued
    _job(db, "https://j/left2", "Left2", 80, now - timedelta(days=2))
    _job(db, "https://j/old", "Old", 99, now - timedelta(days=5))        # too old
    _job(db, "https://j/sent", "Sent", 99, now - timedelta(hours=2))     # already in the queue as sent
    _job(db, "https://j/skip", "Skipped", 99, now - timedelta(hours=2))
    _job(db, "https://j/pend", "Pending", 99, now - timedelta(hours=2))
    _job(db, "https://j/other", "Other", 99, now - timedelta(hours=2), status="Pending Outreach")
    db["jobs"].insert_one({"userId": ObjectId(), "ReferenceURL": "https://j/foreign", "Company": "Foreign", "Score": 99,
                           "Status": "Filtered", "created_at": now})  # another user's job
    for ref, status in (("https://j/sent", "sent"), ("https://j/skip", "skipped"), ("https://j/pend", "pending_approval")):
        q.upsert_item(USER, ref, {"title": "Dev", "company": ref, "status": status, "draft": {}}, db)
    refs = [j["ReferenceURL"] for j in runner.candidate_jobs(USER, since, 10, db, now=now)]
    assert refs == ["https://j/new", "https://j/left1", "https://j/left2"], refs  # this run's jobs first, then backlog
    assert [j["ReferenceURL"] for j in runner.candidate_jobs(USER, since, 2, db, now=now)] ==         ["https://j/new", "https://j/left1"]  # bounded by the limit
    assert [j["ReferenceURL"] for j in runner.candidate_jobs(USER, since, 1, db, now=now)] == ["https://j/new"]


def test_queued_backlog_does_not_starve_the_limit():
    db = fresh_db()
    now = datetime.utcnow()
    for i in range(40):  # 40 best-scored jobs that are queued already (stuck in Filtered), then one real candidate
        _job(db, f"https://j/q{i}", f"Q{i}", 95, now - timedelta(hours=3))
        q.upsert_item(USER, f"https://j/q{i}", {"title": "Dev", "company": f"Q{i}", "status": "sent", "draft": {}}, db)
    _job(db, "https://j/real", "Real", 60, now - timedelta(hours=3))
    refs = [j["ReferenceURL"] for j in runner.candidate_jobs(USER, now, 2, db, now=now)]
    assert refs == ["https://j/real"], refs


def _run_with_jobs(db, jd_runner, refs=("https://r/1", "https://r/2", "https://r/3")):
    st.save_settings(USER, {"enabled": True, "activeHours": {"start": "00:00", "end": "00:00"}}, db)
    for i, ref in enumerate(refs):
        _job(db, ref, f"Company{i}", 90 - i)
    run_id = runner.create_run_doc(USER, db, trigger="manual", source="dashboard")
    return run_id


def test_a_crashing_job_does_not_stop_the_run():
    db = fresh_db()
    run_id = _run_with_jobs(db, None)
    calls = []

    def jd_runner(job):
        calls.append(job["ReferenceURL"])
        if job["ReferenceURL"] == "https://r/1":
            raise SystemExit(1)            # a child's exit leaking out
        if job["ReferenceURL"] == "https://r/2":
            raise OSError("child process died")
        return {}

    with _RunEnv():
        result = runner.run_for_user(USER, trigger="manual", db=db, dry_run=False, scraper=lambda *a: (0, ""),
                                     jd_runner=jd_runner, run_id=run_id)
    assert calls == ["https://r/1", "https://r/2", "https://r/3"]
    run = db["automation_runs"].find_one({"_id": run_id})
    assert run["status"] == "ok" and run["phase"] == "done" and result["status"] == "ok"
    assert [i["outcome"] for i in run["items"]] == ["error", "error", "queued_pending_email"], run["items"]
    assert len(run["summary"]["errors"]) == 2 and run["summary"]["queued"] == 1
    assert any("crashed" in line for line in run["log"])


def test_interrupted_run_still_gets_a_final_status():
    db = fresh_db()
    run_id = _run_with_jobs(db, None)

    def jd_runner(job):
        raise KeyboardInterrupt()

    with _RunEnv():
        try:
            runner.run_for_user(USER, trigger="manual", db=db, dry_run=False, scraper=lambda *a: (0, ""),
                                jd_runner=jd_runner, run_id=run_id)
            raise AssertionError("KeyboardInterrupt must propagate")
        except KeyboardInterrupt:
            pass
    run = db["automation_runs"].find_one({"_id": run_id})
    assert run["status"] == "error" and run["phase"] == "done" and "Interrupted" in run["phaseDetail"]
    assert isinstance(run["finishedAt"], datetime)


def test_run_gets_a_status_even_when_finish_fails():
    db = fresh_db()
    run_id = _run_with_jobs(db, None, refs=())
    saved = st.save_settings
    calls = {"n": 0}

    def flaky_save(*a, **kw):
        calls["n"] += 1
        raise RuntimeError("db hiccup")

    st.save_settings = flaky_save
    try:
        with _RunEnv():
            result = runner.run_for_user(USER, trigger="manual", db=db, dry_run=False, scraper=lambda *a: (0, ""),
                                         jd_runner=lambda j: {}, run_id=run_id)
    finally:
        st.save_settings = saved
    assert calls["n"] >= 1 and result["status"] in ("ok", "error")
    run = db["automation_runs"].find_one({"_id": run_id})
    assert run["status"] not in runner.ACTIVE_STATUSES and run["phase"] == "done", run  # never left "running"


def test_jd_parser_child_failure_returns_no_data():
    import subprocess
    from scraper_engine import utils
    saved = utils.run_cmd
    utils.run_cmd = lambda *a, **kw: subprocess.CompletedProcess(a[0], 3221225786, "", "killed")  # STATUS_CONTROL_C_EXIT
    try:
        assert runner.run_jd_parser({"ReferenceURL": "https://www.linkedin.com/jobs/view/1/"}) == {}
    finally:
        utils.run_cmd = saved



# --- AI-written emails ----------------------------------------------------------------------------------

AI_CALLS = []


def _stub_ai(source="ai"):
    def fake(job, candidate, recruiter=None, research="", samples=None, recent_drafts=None):
        AI_CALLS.append({"job": job, "candidate": candidate, "recruiter": recruiter, "research": research,
                         "samples": samples, "recent": recent_drafts})
        return {"subject": f"AI: {job['title']}", "body": f"Hi, AI body for {job['company']}", "archetype": "direct",
                "pair": {}, "source": source, "checks": []}
    return fake


def _ai_job(ref, company, score=92):
    return {"ReferenceURL": ref, "Title": "Dev", "Company": company, "Score": score, "Description": "Build APIs"}


def test_build_draft_ai_first_then_template_then_default():
    db = fresh_db()
    user = db["users"].find_one({"_id": USER})
    user["writingSamples"] = ["A sample of how I write to recruiters, long enough."]
    cfg = user["emailConfig"]
    ctx = {"description": "Build APIs", "research": "R", "recruiter": {"name": "Asha", "title": "TA"},
           "recent_drafts": ["old body"]}
    AI_CALLS.clear()
    outreach.ai_write = _stub_ai("ai")
    d = outreach.build_draft(user, cfg, "Dev", "Alpha", "Asha", ai=ctx)
    assert d["source"] == "ai" and d["archetype"] == "direct" and d["subject"] == "AI: Dev"
    call = AI_CALLS[0]
    assert call["samples"] == user["writingSamples"] and call["recent"] == ["old body"] and call["research"] == "R"
    assert call["recruiter"]["name"] == "Asha" and call["job"]["description"] == "Build APIs"
    assert call["candidate"]["name"] == "Test User"  # from the user's own record
    outreach.ai_write = _stub_ai("repaired")
    assert outreach.build_draft(user, cfg, "Dev", "Alpha", "Asha", ai=ctx)["source"] == "repaired"
    # The writer fell back to its own template, or raised: the saved template, then the default
    outreach.ai_write = _stub_ai("template")
    d = outreach.build_draft(user, cfg, "Dev", "Alpha", "Asha", ai=ctx)
    assert d["source"] == "template" and d["body"] == "Hi Asha, about Alpha, specifically regarding the Dev role."

    def boom(*a, **k):
        raise RuntimeError("groq down")
    outreach.ai_write = boom
    assert outreach.build_draft(user, cfg, "Dev", "Alpha", "Asha", ai=ctx)["source"] == "template"
    assert outreach.build_draft(user, {}, "Dev", "Alpha", "Asha", ai=ctx)["source"] == "default"
    # "template" mode (and no ai context) never calls the writer
    AI_CALLS.clear()
    outreach.ai_write = _stub_ai("ai")
    assert outreach.build_draft(user, cfg, "Dev", "Alpha", "Asha", ai=ctx, email_writing="template")["source"] == "template"
    assert outreach.build_draft(user, cfg, "Dev", "Alpha", "Asha")["source"] == "template"
    llm = {"subject": "S", "body": "B"}
    assert outreach.build_draft(user, {}, "Dev", "Alpha", llm_draft=llm, primary=True, ai=ctx,
                                email_writing="template")["source"] == "llm"
    assert AI_CALLS == []
    # emailWriting is a setting: default "ai", junk falls back, "template" is kept
    assert st.normalize({})["emailWriting"] == "ai" and st.normalize({"emailWriting": "x"})["emailWriting"] == "ai"
    assert st.normalize({"emailWriting": "template"})["emailWriting"] == "template"


def test_process_job_stores_ai_source_and_uses_recent_drafts_and_mode():
    db = fresh_db()
    sent = []
    _patch_smtp(sent)
    outreach.ai_write = _stub_ai("ai")
    AI_CALLS.clear()
    s = st.normalize({"enabled": True, "activeHours": {"start": "00:00", "end": "00:00"}})
    for ref, co in (("https://ai/1", "Gamma"), ("https://ai/2", "Delta")):
        db["jobs"].insert_one(dict(_ai_job(ref, co), userId=USER, Status="Filtered"))
    runner.process_job_item(_ai_job("https://ai/1", "Gamma"), USER, s, db, jd_runner=lambda j: {"companyDetail": "Makes X"})
    item = q.find_item(USER, "https://ai/1", db)
    assert item["draft"]["source"] == "ai" and item["draft"]["archetype"] == "direct"
    assert AI_CALLS[0]["research"] == "Makes X" and AI_CALLS[0]["recent"] == []
    runner.process_job_item(_ai_job("https://ai/2", "Delta"), USER, s, db, jd_runner=lambda j: {})
    assert AI_CALLS[1]["recent"] == [item["draft"]["body"]]  # the user's earlier draft
    # template mode: old behaviour, the writer is not called
    AI_CALLS.clear()
    s2 = st.normalize({"enabled": True, "emailWriting": "template", "activeHours": {"start": "00:00", "end": "00:00"}})
    runner.process_job_item(_ai_job("https://ai/3", "Epsilon"), USER, s2, db, jd_runner=lambda j: {})
    assert q.find_item(USER, "https://ai/3", db)["draft"]["source"] == "template" and AI_CALLS == []
    # dry-run never calls the writer either
    runner.process_job_item(_ai_job("https://ai/4", "Zeta"), USER, s, db, dry_run=True)
    assert AI_CALLS == []


def _sent_ai(db, n, source="ai", status="sent"):
    for i in range(n):
        db["automation_queue"].insert_one({"userId": USER, "jobRef": f"https://old/{source}/{status}/{ObjectId()}",
                                           "status": status, "sentAt": datetime.utcnow() - timedelta(days=60),
                                           "draft": {"subject": "S", "body": f"B{i}", "source": source}})


def test_first_ten_ai_emails_need_review_before_auto_send():
    db = fresh_db()
    sent = []
    _patch_smtp(sent)
    good = {"contactEmail": "hr@acme.io", "emailVerified": True, "emailLabel": "verified", "score": 90}
    ai_item, tpl_item = dict(good, draft={"source": "ai"}), dict(good, draft={"source": "template"})
    assert st.auto_send_decision(ai_item, SETTINGS, NOON, 0, False, ai_reviewed=9) == \
        (False, "AI-written email: review needed (9/10 reviewed)")
    assert st.auto_send_decision(dict(good, draft={"source": "repaired"}), SETTINGS, NOON, 0, False, ai_reviewed=0)[0] is False
    assert st.auto_send_decision(ai_item, SETTINGS, NOON, 0, False, ai_reviewed=10) == (True, "")
    assert st.auto_send_decision(tpl_item, SETTINGS, NOON, 0, False, ai_reviewed=0) == (True, "")
    # counted: this user's sent items with an AI source only (not template, not unsent, not other users)
    _sent_ai(db, 3, "ai")
    _sent_ai(db, 2, "repaired")
    _sent_ai(db, 4, "template")
    _sent_ai(db, 5, "ai", status="pending_approval")
    db["automation_queue"].insert_one({"userId": ObjectId(), "jobRef": "x", "status": "sent", "draft": {"source": "ai"}})
    assert st.ai_reviewed_count(USER, db) == 5
    # the send path enforces it for every auto-send, whatever the caller did
    item = q.upsert_item(USER, "https://jobs/ai1", {"title": "Dev", "company": "Acme", "contactEmail": "hr@acme.io",
                                                    "emailVerified": True, "emailLabel": "verified", "score": 90,
                                                    "status": "pending_approval",
                                                    "draft": {"subject": "S", "body": "B", "source": "ai"}}, db)
    ok, msg = outreach.send_queue_item(item, db, auto=True)
    assert not ok and msg == "AI-written email: review needed (5/10 reviewed)" and sent == []
    assert q.get_item(item["_id"], db)["status"] == "pending_approval"
    # a send the user approves is allowed, and counts as reviewed
    ok, msg = outreach.send_queue_item(q.set_status(item["_id"], "approved", db), db, auto=False)
    assert ok and st.ai_reviewed_count(USER, db) == 6
    _sent_ai(db, 4, "ai")
    item2 = q.upsert_item(USER, "https://jobs/ai2", {"title": "Dev", "company": "Other Co", "contactEmail": "x@other.io",
                                                     "emailVerified": True, "emailLabel": "verified", "score": 90,
                                                     "status": "pending_approval",
                                                     "draft": {"subject": "S", "body": "B2", "source": "ai"}}, db)
    ok, msg = outreach.send_queue_item(item2, db, auto=True)
    assert ok, msg  # 10 AI emails sent: auto-send is open
    # runner path: a fresh AI draft goes to pending_approval with the reason while the count is low
    db2 = fresh_db()
    _patch_smtp(sent)
    outreach.ai_write = _stub_ai("ai")
    s = st.normalize({"enabled": True, "activeHours": {"start": "00:00", "end": "00:00"}})
    db2["jobs"].insert_one(dict(_ai_job("https://ai/r1", "Alpha"), userId=USER, Status="Filtered"))
    before = len(sent)
    entry = runner.process_job_item(_ai_job("https://ai/r1", "Alpha"), USER, s, db2, jd_runner=lambda j: {})
    assert entry["outcome"] == "queued_pending_approval" and len(sent) == before
    assert q.find_item(USER, "https://ai/r1", db2)["reason"] == "AI-written email: review needed (0/10 reviewed)"
    _sent_ai(db2, 10, "ai")
    db2["jobs"].insert_one(dict(_ai_job("https://ai/r2", "Beta"), userId=USER, Status="Filtered"))
    entry = runner.process_job_item(_ai_job("https://ai/r2", "Beta"), USER, s, db2, jd_runner=lambda j: {})
    assert entry["outcome"] == "auto_sent" and len(sent) == before + 1


def test_stale_run_lock_from_a_dead_pid_does_not_block():
    import tempfile
    from automation.util import PidLock
    path = os.path.join(tempfile.mkdtemp(), ".automation_run.lock")
    with open(path, "w") as f:
        f.write("999999999")  # no such process
    lock = PidLock(path)
    assert lock.acquire() and lock.held
    with open(path) as f:
        assert f.read() == str(os.getpid())
    lock.release()
    assert not os.path.exists(path)
    with open(path, "w") as f:
        f.write("")  # a half-written lock
    assert PidLock(path).acquire()


def test_stop_command_cancels_the_run_then_shuts_the_worker_down():
    import automation_worker
    import threading
    db = fresh_db()
    run_id = runner.create_run_doc(USER, db, trigger="manual", source="dashboard")
    db["automation_runs"].update_one({"_id": run_id}, {"$set": {"status": "running"}})
    queued = runner.create_run_doc(USER, db, trigger="manual", source="dashboard")
    worker = automation_worker.Worker()
    release = threading.Event()
    worker.run_thread = threading.Thread(target=release.wait, daemon=True)  # stands in for the run's current step
    worker.run_thread.start()
    worker.active_user = USER
    worker.pending_runs = [(USER, "manual", {"run_id": queued})]
    cmd = db["automation_commands"].insert_one({"userId": USER, "command": "stop", "source": "dashboard",
                                                "createdAt": datetime.utcnow(), "consumedAt": None}).inserted_id
    worker.poll_commands()
    assert db["automation_commands"].find_one({"_id": cmd})["result"] == "stopping"
    assert db["automation_runs"].find_one({"_id": run_id})["cancelRequested"] is True
    assert db["automation_runs"].find_one({"_id": queued})["status"] == "cancelled"
    assert worker.pending_runs == [] and not worker.stop.is_set()
    worker.request_run(USER, "schedule")
    worker.start_next_run()  # nothing new starts while stopping
    assert worker.run_thread.is_alive() and worker.check_stopping() is False  # waits for the current step
    release.set()
    worker.run_thread.join(2)
    assert worker.check_stopping() is True and worker.stop.is_set()
    worker.final_heartbeat()
    hb = db["automation_heartbeat"].find_one({"_id": "worker"})
    assert hb["stopped"] is True and hb["running"] is False
    assert datetime.utcnow() - hb["updatedAt"] > timedelta(minutes=2)  # dashboard shows offline right away
    # a run that never ends: the wait is bounded
    w2 = automation_worker.Worker()
    w2.run_thread = threading.Thread(target=threading.Event().wait, daemon=True)
    w2.run_thread.start()
    w2.begin_stop(USER)
    assert w2.begin_stop(USER) == "already stopping" and not w2.check_stopping()
    saved = automation_worker.STOP_WAIT_SECONDS
    automation_worker.STOP_WAIT_SECONDS = 0
    try:
        assert w2.check_stopping() is True
    finally:
        automation_worker.STOP_WAIT_SECONDS = saved


def _pending_email_item(db, ref, task_id, company="Gamma", created=None):
    q.upsert_item(USER, ref, {"title": "Dev", "company": company, "status": "pending_email", "score": 70,
                              "finderTaskId": task_id, "finderTaskDone": False,
                              "reason": "Searching for a recruiter…"}, db)
    item = db["automation_queue"].find_one({"jobRef": ref})
    if created:
        db["automation_queue"].update_one({"_id": item["_id"]}, {"$set": {"createdAt": created}})
    return item["_id"]


def test_resolve_only_applies_finished_and_timed_out_searches():
    import automation_worker
    import hr_finder
    db = fresh_db()
    done_id = _pending_email_item(db, "https://jobs/r1", "task-done")
    stuck_id = _pending_email_item(db, "https://jobs/r2", "task-stuck", company="Jobgether",
                                   created=datetime.utcnow() - timedelta(hours=3))
    tasks = {"task-done": {"state": "done", "what": ["search"], "error": None, "updatedAt": datetime.utcnow(),
                           "result": finder_result("hr@gamma.io", "likely", "Gita")},
             "task-stuck": {"state": "running", "what": ["search"], "result": None, "error": None,
                            "updatedAt": datetime.utcnow() - timedelta(hours=3)}}
    original = hr_finder.get_task
    hr_finder.get_task = lambda tid: tasks[str(tid)]
    try:
        sent = []
        _patch_smtp(sent)
        # a worker that never started: only resolve_once runs; --resolve-only maps to exactly this
        assert automation_worker.Worker(only_user=USER).resolve_once() == 2
        assert automation_worker.Worker(dry_run=True).resolve_once() == 0
    finally:
        hr_finder.get_task = original
    done = db["automation_queue"].find_one({"_id": done_id})
    assert done["status"] == "pending_approval" and done["contactEmail"] == "hr@gamma.io" and done["finderTaskDone"]
    stuck = db["automation_queue"].find_one({"_id": stuck_id})
    assert stuck["status"] == "pending_email" and stuck["finderTaskDone"] is True
    assert stuck["reason"] == "Recruiter search did not finish"
    assert sent == []  # nothing auto-sends: likely (not verified) address


def test_once_run_resolves_finder_results_at_the_end():
    import automation_worker
    fresh_db()
    calls = []
    original = runner.run_for_user, runner.resolve_finder_tasks
    runner.run_for_user = lambda uid, **kw: {"status": "ok"}
    runner.resolve_finder_tasks = lambda db, **kw: calls.append(kw) or 0
    try:
        automation_worker.Worker(only_user=USER).run_once()
    finally:
        runner.run_for_user, runner.resolve_finder_tasks = original
    assert len(calls) == 1 and calls[0]["only_user"] == USER


def test_finder_task_dedupe_skips_stuck_tasks_and_force_starts_a_new_one():
    from hr_finder import tasks as ft
    db = FakeDB()
    started = []
    ft._launch_process = lambda tid: started.append(tid)
    ft.clear_recent()
    job = {"ReferenceURL": "https://jobs/x", "Title": "Dev", "Company": "Delta"}
    args = (db, USER, job, "Delta", "delta", ["search"], {"job": job})
    first = ft.queue(*args)
    assert first["state"] == "queued" and len(started) == 1
    again = ft.queue(*args)  # within 24 h: same task, nothing new started
    assert again["taskId"] == first["taskId"] and len(started) == 1
    # the task's process died: it is stuck "queued" long past the timeout and must not be reused
    old = datetime.utcnow() - timedelta(minutes=ft.STUCK_MINUTES + 5)
    db["hr_finder_tasks"].update_one({"_id": ObjectId(first["taskId"])}, {"$set": {"updatedAt": old}})
    ft.clear_recent()
    third = ft.queue(*args)
    assert third["taskId"] != first["taskId"] and len(started) == 2
    # a live task is reused until the caller asks for a new search explicitly
    assert ft.queue(*args)["taskId"] == third["taskId"] and len(started) == 2
    with ft.force_new():
        forced = ft.queue(*args)
    assert forced["taskId"] not in (first["taskId"], third["taskId"]) and len(started) == 3
    assert ft.queue(*args)["taskId"] == forced["taskId"]  # later normal lookups follow the new task
    ft.clear_recent()


def test_research_item_requeues_a_search_and_records_the_task():
    db = fresh_db()
    forced = []

    def finder(job, user_id, persist, background):
        from hr_finder import tasks as ft
        forced.append((job.get("Company"), ft._force.get(), persist, background))
        return finder_result(None, None, state="queued", task="new-task")

    contacts._find_recruiter = finder
    item_id = _pending_email_item(db, "https://jobs/r3", "old-task", company="Epsilon")
    out = runner.research_item(item_id, db, user_id=USER)
    assert out["ok"] and forced == [("Epsilon", True, True, "process")], (out, forced)
    item = db["automation_queue"].find_one({"_id": item_id})
    assert item["finderTaskId"] == "new-task" and item["finderTaskDone"] is False
    assert item["status"] == "pending_email"
    # only pending_email items, and only the owner's
    db["automation_queue"].update_one({"_id": item_id}, {"$set": {"status": "pending_approval"}})
    assert not runner.research_item(item_id, db, user_id=USER)["ok"]
    assert not runner.research_item(item_id, db, user_id=ObjectId())["ok"]
    # the finder had an address after all: saved for approval, nothing sent
    db["automation_queue"].update_one({"_id": item_id}, {"$set": {"status": "pending_email"}})
    contacts._find_recruiter = lambda *a, **k: finder_result("hr@epsilon.io", "likely", "Eli")
    assert runner.research_item(item_id, db, user_id=USER)["ok"]
    item = db["automation_queue"].find_one({"_id": item_id})
    assert item["status"] == "pending_approval" and item["contactEmail"] == "hr@epsilon.io"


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
