"""
hr_finder integration: automation contact lookup, label-aware auto-send, background task resolution by the
worker step, Telegram cards and the MCP recruiter tools. hr_finder.find_recruiter / get_task are stubbed and an
in-memory fake MongoDB is used: nothing is sent, scraped or written to the real database.

    python -m pytest tests/test_recruiter_integration.py      (if pytest is installed)
    python tests/test_recruiter_integration.py                (plain runner)
"""
import json
import os
import sys
from datetime import datetime, timedelta

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
os.environ["HR_FINDER_NO_VERIFALIA"] = "1"  # never spend Verifalia credits in tests (tests/test_verifalia.py stubs it)
sys.path.insert(0, ROOT)
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

import test_automation as ta  # noqa: E402
from test_automation import FINDER_CALLS, FINDER_TABLE, USER, finder_result  # noqa: E402

from automation import outreach  # noqa: E402
from automation import queue as q  # noqa: E402
from automation import runner  # noqa: E402
from automation import settings as st  # noqa: E402
from automation import contacts  # noqa: E402
from automation.telegram_bot import TelegramBot  # noqa: E402
import mcp_server.server as srv  # noqa: E402
from mcp_server import recruiter_tools as rt  # noqa: E402
from fake_mongo import FakeDB  # noqa: E402

ALL_DAY = st.normalize({"enabled": True, "activeHours": {"start": "00:00", "end": "00:00"}})
teardown_module = ta.teardown_module  # pytest: undo the finder stub after this module too


class Cards(runner.NullNotifier):
    def __init__(self):
        self.cards, self.auto = [], []

    def new_item(self, item):
        self.cards.append(item)

    def auto_sent(self, item):
        self.auto.append(item)


def job(ref, company, score=92):
    return {"ReferenceURL": ref, "Title": "Dev", "Company": company, "Score": score}


def process(db, j, notifier=None, dry_run=False):
    db["jobs"].insert_one(dict(j, userId=USER, Status="Filtered"))
    return runner.process_job_item(j, USER, ALL_DAY, db, dry_run=dry_run, notifier=notifier,
                                   jd_runner=lambda x: {})


# --- label-aware decisions ----------------------------------------------------------------------------

def test_verified_auto_sends_and_carries_finder_fields():
    db = ta.fresh_db()
    sent = []
    ta._patch_smtp(sent)
    FINDER_TABLE["Alpha"] = finder_result("HR@Alpha.io", "verified", "Asha", reason="accepted by mail server")
    entry = process(db, job("https://j/1", "Alpha"), Cards())
    assert entry["outcome"] == "auto_sent" and entry["emailLabel"] == "verified" and len(sent) == 1
    assert entry["contactReason"] == "accepted by mail server" and entry["finderPass"] == "database"
    item = q.get_item(entry["queueId"], db)
    assert item["status"] == "sent" and item["emailLabel"] == "verified" and item["contactTitle"]
    call = FINDER_CALLS[0]
    assert call["persist"] is True and call["background"] == "thread" and call["user_id"] == USER


def test_likely_and_untested_wait_for_approval_with_label_in_reason():
    db = ta.fresh_db()
    sent = []
    ta._patch_smtp(sent)
    for company, label in (("Lik", "likely"), ("Unt", "untested"), ("Unv", "unverifiable")):
        FINDER_TABLE[company] = finder_result(f"hr@{company.lower()}.io", label, "Pat")
        cards = Cards()
        entry = process(db, job(f"https://j/{company}", company), cards)
        assert entry["outcome"] == "queued_pending_approval" and not entry["emailVerified"], entry
        assert f"'{label}' (not verified)" in entry["reason"], entry["reason"]
        assert entry["emailLabel"] == label and len(cards.cards) == 1
        text = TelegramBot.card_text(cards.cards[0])
        assert "Pat" in text and "Talent Acquisition" in text and "stub" in text
        word = {"likely": "Likely", "untested": "Not checked yet", "unverifiable": "Can't be verified"}[label]
        assert f"({word})" in text, text
    assert sent == []
    assert contacts.map_finder_result(finder_result("a@b.io", "invalid"))["email"] is None
    assert contacts.map_finder_result(finder_result("a@b.io", "untested"))["verified"] is False


def test_dry_run_is_read_only_for_the_finder():
    db = ta.fresh_db()
    entry = process(db, job("https://j/d", "Alpha"), Cards(), dry_run=True)
    assert entry["outcome"] == "would_auto_send" and entry["emailLabel"] == "verified"
    assert FINDER_CALLS[0]["persist"] is False
    assert db["automation_queue"].count_documents({}) == 0


# --- background tasks ---------------------------------------------------------------------------------

def _pending(db, company="Bg", score=92, task="t1"):
    FINDER_TABLE[company] = finder_result(None, None, state="queued", task=task)
    cards = Cards()
    entry = process(db, job(f"https://j/{company}", company, score), cards)
    assert entry["outcome"] == "queued_pending_email" and entry["finderTaskId"] == task
    assert entry["reason"] == "Searching for a recruiter…"
    item = q.get_item(entry["queueId"], db)
    assert item["status"] == "pending_email" and item["finderTaskId"] == task
    assert "Searching for a recruiter" in TelegramBot.card_text(cards.cards[0])
    return item


def _task(state, **result):
    res = finder_result(**result) if result else None
    return lambda task_id: {"state": state, "what": ["search"], "result": res, "error": None, "updatedAt": None}


def test_background_task_resolves_to_pending_approval():
    db = ta.fresh_db()
    sent = []
    ta._patch_smtp(sent)
    item = _pending(db)
    cards = Cards()
    # still running: nothing changes
    assert runner.resolve_finder_tasks(db, lambda uid: cards, get_task=_task("running")) == 0
    assert q.get_item(item["_id"], db)["status"] == "pending_email" and not cards.cards
    # done, email is only "likely": waits for approval, updated card is sent
    n = runner.resolve_finder_tasks(db, lambda uid: cards, get_task=_task(
        "done", email="ravi@bg.io", label="likely", name="Ravi", reason="pattern first@domain"))
    assert n == 1 and not sent
    got = q.get_item(item["_id"], db)
    assert got["status"] == "pending_approval" and got["contactEmail"] == "ravi@bg.io"
    assert got["emailLabel"] == "likely" and got["contactName"] == "Ravi" and got["emailVerified"] is False
    assert got["finderTaskDone"] is True and "'likely' (not verified)" in got["reason"]
    assert len(cards.cards) == 1 and "Likely" in TelegramBot.card_text(cards.cards[0])
    # a finished item is not looked at again
    assert runner.resolve_finder_tasks(db, lambda uid: cards, get_task=_task("running")) == 0


def test_background_task_verified_auto_sends():
    db = ta.fresh_db()
    sent = []
    ta._patch_smtp(sent)
    st.save_settings(USER, {"enabled": True, "activeHours": {"start": "00:00", "end": "00:00"}}, db)
    item = _pending(db, "Bg2")
    cards = Cards()
    runner.resolve_finder_tasks(db, lambda uid: cards, get_task=_task("done", email="ravi@bg2.io",
                                                                       label="verified", name="Ravi"))
    got = q.get_item(item["_id"], db)
    assert got["status"] == "sent" and len(sent) == 1 and len(cards.auto) == 1 and not cards.cards


def test_background_task_verified_below_score_or_failed():
    db = ta.fresh_db()
    sent = []
    ta._patch_smtp(sent)
    low = _pending(db, "Low", score=60)
    runner.resolve_finder_tasks(db, lambda uid: None, get_task=_task("done", email="a@low.io", label="verified"))
    got = q.get_item(low["_id"], db)
    assert got["status"] == "pending_approval" and got["emailVerified"] is True and "below" in got["reason"]
    failed = _pending(db, "Fail")
    cards = Cards()
    runner.resolve_finder_tasks(db, lambda uid: cards, get_task=lambda t: {"state": "failed", "result": None,
                                                                          "error": "boom"})
    got = q.get_item(failed["_id"], db)
    assert got["status"] == "pending_email" and got["reason"] == "No recruiter email found"
    assert got["finderTaskDone"] and len(cards.cards) == 1 and not sent


def test_background_task_never_overrides_a_user_supplied_email():
    db = ta.fresh_db()
    item = _pending(db, "Mine")
    q.set_status(item["_id"], "pending_approval", db, contactEmail="me@mine.io", emailVerified=False)
    runner.resolve_finder_tasks(db, lambda uid: None, get_task=_task("done", email="other@mine.io",
                                                                      label="verified"))
    got = q.get_item(item["_id"], db)
    assert got["contactEmail"] == "me@mine.io" and got["status"] == "pending_approval"


def _settings(db, **extra):
    st.save_settings(USER, dict({"enabled": True, "activeHours": {"start": "00:00", "end": "00:00"}}, **extra), db)


def test_no_auto_send_while_paused_or_turned_off():
    for extra, why in (({"paused": True}, st.PAUSED_REASON), ({"enabled": False}, "Automation is turned off")):
        db = ta.fresh_db()
        sent = []
        ta._patch_smtp(sent)
        _settings(db, **extra)
        item = _pending(db, "Hold")
        cards = Cards()
        runner.resolve_finder_tasks(db, lambda uid: cards, get_task=_task("done", email="ravi@hold.io",
                                                                           label="verified", name="Ravi"))
        got = q.get_item(item["_id"], db)
        assert got["status"] == "pending_approval" and got["contactEmail"] == "ravi@hold.io", got
        assert why in got["reason"] and sent == [] and not cards.auto and len(cards.cards) == 1, got["reason"]
    # In a run: paused holds even in a run the user started, and a pause made after the run read its settings
    # (ALL_DAY says not paused) stops the auto-send too
    db = ta.fresh_db()
    sent = []
    ta._patch_smtp(sent)
    _settings(db, paused=True)
    db["jobs"].insert_one(dict(job("https://j/p1", "Alpha"), userId=USER, Status="Filtered"))
    entry = runner.process_job_item(job("https://j/p1", "Alpha"), USER, dict(ALL_DAY, paused=True), db,
                                    jd_runner=lambda x: {}, manual_run=True)
    assert entry["outcome"] == "queued_pending_approval" and entry["reason"] == st.PAUSED_REASON, entry
    entry = process(db, job("https://j/p2", "Beta"), Cards())
    assert entry["outcome"] == "queued_pending_approval" and entry["reason"] == st.PAUSED_REASON, entry
    assert q.get_item(entry["queueId"], db)["status"] == "pending_approval" and sent == []


def test_background_result_replaces_or_drops_the_finder_address():
    db = ta.fresh_db()
    sent = []
    ta._patch_smtp(sent)
    _settings(db)
    # The mail server rejected the address the finder offered: it is removed (approving it would bounce)
    FINDER_TABLE["Rej"] = finder_result("hr@rej.io", "untested", "Pat", state="queued", task="t-rej")
    entry = process(db, job("https://j/rej", "Rej"), Cards())
    assert entry["outcome"] == "queued_pending_approval" and entry["contactEmail"] == "hr@rej.io"
    cards = Cards()
    runner.resolve_finder_tasks(db, lambda uid: cards, get_task=_task(
        "done", email="hr@rej.io", label="invalid", name="Pat", reason="the mail server rejected this address"))
    got = q.get_item(entry["queueId"], db)
    assert got["status"] == "pending_email" and got["contactEmail"] is None and got["emailLabel"] is None, got
    assert "rejected hr@rej.io" in got["reason"] and got["finderTaskDone"] and len(cards.cards) == 1
    # A pattern-built guess was rejected and another candidate accepted: the item moves to the verified address
    FINDER_TABLE["Guess"] = finder_result("ravi.k@guess.io", "likely", "Ravi", state="queued", task="t-guess")
    entry = process(db, job("https://j/guess", "Guess"), Cards())
    assert entry["contactEmail"] == "ravi.k@guess.io" and entry["emailLabel"] == "likely"
    runner.resolve_finder_tasks(db, lambda uid: cards, get_task=_task("done", email="ravi@guess.io",
                                                                       label="verified", name="Ravi"))
    got = q.get_item(entry["queueId"], db)
    assert got["status"] == "sent" and got["contactEmail"] == "ravi@guess.io" and got["emailLabel"] == "verified"
    assert [m["To"] for m in sent] == ["ravi@guess.io"]
    # An address the user typed over the finder's guess (dashboard set_email) is theirs: never replaced or dropped
    for company, result in (("TypedA", {"email": "pat@typeda.io", "label": "verified"}),
                            ("TypedB", {"email": "guess@typedb.io", "label": "invalid"})):
        FINDER_TABLE[company] = finder_result(f"guess@{company.lower()}.io", "likely", "Pat", state="queued",
                                              task=f"t-{company}")
        entry = process(db, job(f"https://j/{company}", company), Cards())
        q.set_status(entry["queueId"], "pending_approval", db, contactEmail=f"me@{company.lower()}.io",
                     emailVerified=False)
        runner.resolve_finder_tasks(db, lambda uid: None, get_task=_task("done", **result))
        got = q.get_item(entry["queueId"], db)
        assert got["contactEmail"] == f"me@{company.lower()}.io" and got["status"] == "pending_approval", got
        assert got["finderTaskDone"]
    assert len(sent) == 1


def test_stuck_background_task_is_given_up_and_does_not_starve_newer_items():
    db = ta.fresh_db()
    ta._patch_smtp([])
    old = datetime.utcnow() - timedelta(hours=2)
    a, b, c = (_pending(db, company, task=task) for company, task in (("StuckA", "tA"), ("StuckB", "tB"),
                                                                       ("Fresh", "tC")))
    for it, created in ((c, datetime.utcnow()), (a, old), (b, old + timedelta(seconds=1))):
        db["automation_queue"].update_one({"_id": it["_id"]}, {"$set": {"createdAt": created}})
    tasks = {"tA": {"state": "running", "result": None, "updatedAt": old},   # e.g. its thread died with --once
             "tB": {"state": "queued", "result": None, "updatedAt": old},
             "tC": {"state": "done", "result": finder_result("ana@fresh.io", "likely", "Ana")}}
    cards = Cards()
    # Oldest first: the two stuck items fill the limit, are given up on and leave the filter...
    assert runner.resolve_finder_tasks(db, lambda uid: cards, get_task=tasks.get, limit=2) == 2
    for it in (a, b):
        got = q.get_item(it["_id"], db)
        assert got["finderTaskDone"] and got["status"] == "pending_email", got
        assert got["reason"] == "Recruiter search did not finish"
    assert not q.get_item(c["_id"], db).get("finderTaskDone") and len(cards.cards) == 2
    # ...so the newer item is resolved on the next pass
    assert runner.resolve_finder_tasks(db, lambda uid: cards, get_task=tasks.get, limit=2) == 1
    assert q.get_item(c["_id"], db)["contactEmail"] == "ana@fresh.io"
    # A task still inside the timeout is waited for
    d = _pending(db, "Slow", task="tD")
    tasks["tD"] = {"state": "running", "result": None, "updatedAt": datetime.utcnow() - timedelta(minutes=5)}
    assert runner.resolve_finder_tasks(db, lambda uid: cards, get_task=tasks.get) == 0
    assert q.get_item(d["_id"], db)["reason"] == "Searching for a recruiter…"


def test_background_task_never_overrides_a_change_made_meanwhile():
    db = ta.fresh_db()
    sent = []
    ta._patch_smtp(sent)
    _settings(db)
    # The worker read the item, then the user approved it with a typed email (dashboard "send" + email)
    item = _pending(db, "Race")

    def after_user_approved(task_id):
        db["automation_queue"].update_one({"_id": item["_id"]}, {"$set": {
            "status": "approved", "contactEmail": "me@race.io", "emailVerified": False}})
        return _task("done", email="hr@race.io", label="verified", name="Hr")(task_id)

    runner.resolve_finder_tasks(db, lambda uid: None, get_task=after_user_approved)
    got = q.get_item(item["_id"], db)
    assert got["status"] == "approved" and got["contactEmail"] == "me@race.io" and sent == [], got
    # The worker read the finder's guess, then the user typed another address (dashboard set_email)
    FINDER_TABLE["Race2"] = finder_result("guess@race2.io", "likely", "Pat", state="queued", task="t-race2")
    entry = process(db, job("https://j/race2", "Race2"), Cards())

    def after_user_typed(task_id):
        q.set_status(entry["queueId"], "pending_approval", db, contactEmail="me@race2.io", emailVerified=False)
        return _task("done", email="pat@race2.io", label="verified", name="Pat")(task_id)

    runner.resolve_finder_tasks(db, lambda uid: None, get_task=after_user_typed)
    got = q.get_item(entry["queueId"], db)
    assert got["contactEmail"] == "me@race2.io" and got["status"] == "pending_approval" and sent == [], got
    runner.resolve_finder_tasks(db, lambda uid: None, get_task=_task("done", email="pat@race2.io", label="verified"))
    got = q.get_item(entry["queueId"], db)
    assert got["contactEmail"] == "me@race2.io" and got["finderTaskDone"] and sent == []
    # A sender holding a stale copy never sends to an address changed after it read the item
    stale = q.set_status(entry["queueId"], "approved", db)
    db["automation_queue"].update_one({"_id": stale["_id"]}, {"$set": {"contactEmail": "new@race2.io"}})
    ok, _ = outreach.send_queue_item(stale, db, auto=False)
    assert not ok and sent == [] and q.get_item(stale["_id"], db)["status"] == "approved"


def test_unverified_address_is_never_auto_sent_even_with_require_verified_off():
    db = ta.fresh_db()
    sent = []
    ta._patch_smtp(sent)
    lax = dict(ALL_DAY, autoSend={"enabled": True, "minScore": 85, "requireVerified": False})
    _settings(db, autoSend=lax["autoSend"])
    for company, label in (("LaxL", "likely"), ("LaxU", "untested"), ("LaxC", "unverifiable")):
        FINDER_TABLE[company] = finder_result(f"hr@{company.lower()}.io", label, "Pat")
        db["jobs"].insert_one(dict(job(f"https://j/{company}", company), userId=USER, Status="Filtered"))
        entry = runner.process_job_item(job(f"https://j/{company}", company), USER, lax, db, jd_runner=lambda x: {})
        assert entry["outcome"] == "queued_pending_approval" and "not verified" in entry["reason"], entry
    # The send itself refuses an unverified auto-send as well
    ok, msg = outreach.send_queue_item(q.find_item(USER, "https://j/LaxL", db), db, auto=True)
    assert not ok and "not verified" in msg
    # Background results: only `verified` is sent
    item = _pending(db, "LaxBg")
    runner.resolve_finder_tasks(db, lambda uid: None, get_task=_task("done", email="a@laxbg.io", label="likely"))
    assert q.get_item(item["_id"], db)["status"] == "pending_approval" and sent == []


# --- MCP tools ----------------------------------------------------------------------------------------

class StubFinder:
    def __init__(self, result, tasks=None):
        self.result, self.tasks, self.calls = result, list(tasks or []), []

    def find_recruiter(self, job, user_id=None, **kw):
        self.calls.append((job, kw))
        return self.result

    def get_task(self, task_id):
        return self.tasks.pop(0) if len(self.tasks) > 1 else self.tasks[0]


def _mcp(stub, db=None):
    rt._finder = lambda: stub
    srv.get_db = lambda: db
    srv.mongo_client = srv.mongo_client or True


def test_mcp_find_recruiter_shapes():
    res = finder_result("ravi@acme.io", "likely", "Ravi", reason="pattern")
    stub = StubFinder(res)
    _mcp(stub, FakeDB())
    out = json.loads(srv.find_recruiter(company="Acme", title="Dev", text="hello"))
    for key in ("found", "pass", "contact", "emailLabel", "reason", "evidence", "timingsMs", "background",
                "waitedMs", "nextStep"):
        assert key in out, key
    assert out["emailLabel"] == "likely" and "not verified" in out["nextStep"]
    assert stub.calls[0][0] == {"Company": "Acme", "Title": "Dev", "Description": "hello"}
    json.loads(srv.find_recruiter(job_ref="https://j/1"))
    assert stub.calls[1][0] == "https://j/1"
    assert json.loads(srv.find_recruiter())["found"] is False


def test_mcp_find_recruiter_waits_for_background_task():
    queued = finder_result(None, None, state="queued", task="t9")
    done = finder_result("a@acme.io", "verified", "Ana")
    stub = StubFinder(queued, tasks=[{"state": "running", "result": None},
                                     {"state": "done", "result": done, "what": ["search"]}])
    _mcp(stub, FakeDB())
    clock = [0.0]
    out = rt.find_recruiter(company="Acme", wait_seconds=99, finder=stub,
                            sleep=lambda s: clock.__setitem__(0, clock[0] + s), now=lambda: clock[0])
    assert out["emailLabel"] == "verified" and out["contact"]["email"] == "a@acme.io" and out["waitedMs"] >= 1000
    nowait = rt.find_recruiter(company="Acme", finder=stub)
    assert nowait["background"]["taskId"] == "t9" and "recruiter_search_status" in nowait["nextStep"]
    status = json.loads(srv.recruiter_search_status("t9"))
    assert status["state"] == "done" and status["result"]["emailLabel"] == "verified" and status["taskId"] == "t9"
    assert json.loads(srv.recruiter_search_status(""))["state"] == "none"


def test_mcp_find_hr_contacts_routes_through_finder():
    db = FakeDB()
    for first, email in (("Ravi", "ravi@acme.io"), ("Sam", "sam@acme.io"), ("Tia", None)):
        db["hr_contacts"].insert_one({"firstName": first, "lastName": "X", "company_name": "Acme",
                                      "normalized_company": "acme", "job_title": "Recruiter",
                                      **({"proEmail": email} if email else {})})
    stub = StubFinder(finder_result("ravi@acme.io", "untested", "Ravi"))
    _mcp(stub, db)
    out = json.loads(srv.find_hr_contacts("Acme", job_title="Dev"))
    assert out["success"] and out["finder"]["contact"]["email"] == "ravi@acme.io"
    assert "suggested_email_permutations" not in json.dumps(out)
    others = out["other_contacts"]
    assert [o["name"] for o in others] == ["Sam X"] and others[0]["emailLabel"] == "untested"
    assert stub.calls[0][0]["Title"] == "Dev" and "phone" not in out["finder"]["contact"]
    assert json.loads(srv.find_hr_contacts(""))["success"] is False


def test_verify_email_label_vocabulary():
    assert rt.finder_label({"status": "deliverable"}) == "verified"
    assert rt.finder_label({"status": "catch_all"}) == "unverifiable"
    assert rt.finder_label({"status": "undeliverable"}) == "invalid"
    assert rt.finder_label({"status": "unknown"}) == "unverifiable"
    out = json.loads(srv.verify_email_contact("bad@@x"))
    assert out.get("emailLabel") == "invalid"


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
