"""
Tests for the Verifalia deliverability check (hr_finder/verifalia.py, the verify.py second opinion and
hr_finder/check.py). Offline: Verifalia's HTTP layer and our SMTP probe are stubbed; the fake MongoDB is used.

    python tests/test_verifalia.py
"""
import os
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, ROOT)
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
os.environ.pop("HR_FINDER_NO_VERIFALIA", None)

from fake_mongo import FakeDB  # noqa: E402
from hr_finder import check as chk  # noqa: E402
from hr_finder import store, verifalia, verify  # noqa: E402

CALLS = []
ANSWERS = {}       # email -> (classification, status) or an HTTP status int
_REAL = {"http": verifalia._http, "creds": verifalia.credentials, "smtp": verify.smtp_candidates}


def fake_http(method, url, body=None):
    CALLS.append((method, url))
    if url.endswith("credits/balance"):
        return 200, {"freeCredits": 24.0, "freeCreditsResetIn": "05:00:00", "creditPacks": 0}, {}
    email = body["entries"][0]["inputData"]
    ans = ANSWERS.get(email, ("Deliverable", "Success"))
    if isinstance(ans, int):
        return ans, {"title": "nope"}, {}
    if ans == "slow" and method == "POST":
        return 202, {"overview": {"id": "job1", "status": "InProgress"}}, {"Location": "https://api-1.verifalia.com/v2.7/email-validations/job1"}
    return 200, {"overview": {"id": "job1", "status": "Completed"},
                 "entries": {"data": [{"inputData": email, "classification": ans[0], "status": ans[1],
                                       "isRoleAccount": email.startswith("hr@")}]}}, {}


def slow_get(method, url, body=None):
    if method == "POST":
        return fake_http(method, url, body)
    CALLS.append((method, url))
    if url.endswith("job1"):
        return 200, {"entries": {"data": [{"classification": "Undeliverable", "status": "MailboxDoesNotExist"}]}}, {}
    return fake_http(method, url, body)


def smtp_says(label, catch_all=False, evidence="mail server refuses checks from this network (Outlook / Microsoft 365)"):
    def run(emails):
        res = {"email": emails[0], "label": label, "verificationStatus": "catch_all" if catch_all else "unknown",
               "isCatchAll": catch_all, "smtpStatus": "550 5.7.1 Service unavailable; client host blocked",
               "mxHost": "acme-com.mail.protection.outlook.com", "verifiedAt": "2026-10-08T10:00:00",
               "evidence": evidence, "probes": 0}
        return res, []
    return run


def fresh():
    db = FakeDB()
    CALLS.clear()
    ANSWERS.clear()
    verifalia.reset_state()
    verifalia._http = fake_http
    verifalia.credentials = lambda: ("api-user", "secret")
    verify.smtp_candidates = smtp_says("unverifiable")
    os.environ.pop("VERIFALIA_DAILY_CAP", None)
    return db


def teardown_module(module=None):
    verifalia._http = _REAL["http"]
    verifalia.credentials = _REAL["creds"]
    verify.smtp_candidates = _REAL["smtp"]


def test_label_mapping():
    assert verifalia.label_for("Deliverable", "Success") == ("verified", "deliverable", False)
    assert verifalia.label_for("Undeliverable", "MailboxDoesNotExist") == ("invalid", "undeliverable", False)
    assert verifalia.label_for("Risky", "ServerIsCatchAll") == ("unverifiable", "catch_all", True)
    assert verifalia.label_for("Risky", "MailboxIsDea")[0] == "invalid"
    assert verifalia.label_for("Unknown", "SmtpConnectionTimeout")[0] == "unverifiable"


def test_check_caches_and_counts():
    db = fresh()
    res, why = verifalia.check("Priya@Acme.com", db=db)
    assert why is None and res["label"] == "verified" and res["provider"] == "verifalia"
    assert verifalia.used_today(db) == 1 and len(CALLS) == 1
    again, _ = verifalia.check("priya@acme.com", db=db)
    assert again["cached"] and len(CALLS) == 1 and verifalia.used_today(db) == 1  # never paid twice
    verifalia.check("priya@acme.com", db=db, force=True)
    assert len(CALLS) == 2 and verifalia.used_today(db) == 2
    # read-only callers never spend a credit
    res, why = verifalia.check("new@acme.com", db=db, persist=False)
    assert res is None and "read-only" in why and len(CALLS) == 2


def test_daily_cap_and_out_of_credits():
    db = fresh()
    os.environ["VERIFALIA_DAILY_CAP"] = "1"
    assert verifalia.check("a@acme.com", db=db)[0]
    res, why = verifalia.check("b@acme.com", db=db)
    assert res is None and "limit" in why and len(CALLS) == 1
    os.environ.pop("VERIFALIA_DAILY_CAP")
    ANSWERS["c@acme.com"] = 402
    res, why = verifalia.check("c@acme.com", db=db)
    assert res is None and "used up" in why
    res, why = verifalia.check("d@acme.com", db=db)  # paused for the rest of the day, no call made
    assert res is None and "used up" in why and len(CALLS) == 2


def test_not_configured():
    db = fresh()
    verifalia.credentials = lambda: None
    res, why = verifalia.check("a@acme.com", db=db)
    assert res is None and "not set up" in why and not CALLS
    best, _ = verify.verify_candidates(["a@acme.com"], db=db)
    assert best["label"] == "unverifiable" and not CALLS  # our own result, untouched


def test_long_running_job_is_polled():
    db = fresh()
    verifalia._http = slow_get
    ANSWERS["slow@acme.com"] = "slow"
    res, _ = verifalia.check("slow@acme.com", db=db)
    assert res["label"] == "invalid" and [m for m, _ in CALLS] == ["POST", "GET"]


def test_server_errors_fail_over_to_next_host():
    db = fresh()
    hosts = []

    def flaky(method, url, body=None):
        hosts.append(url.split("/")[2])
        if "api-1" in url:
            raise ConnectionError("down")
        if "api-2" in url:
            return 503, {}, {}
        return fake_http(method, url, body)
    verifalia._http = flaky
    res, _ = verifalia.check("a@acme.com", db=db)
    assert res["label"] == "verified" and hosts == ["api-1.verifalia.com", "api-2.verifalia.com", "api-3.verifalia.com"]


def test_second_opinion_only_when_smtp_cannot_judge():
    db = fresh()
    verify.smtp_candidates = smtp_says("verified")
    assert verify.verify_candidates(["a@acme.com"], db=db)[0]["label"] == "verified" and not CALLS
    verify.smtp_candidates = smtp_says("invalid")
    assert verify.verify_candidates(["a@acme.com"], db=db)[0]["label"] == "invalid" and not CALLS
    verify.smtp_candidates = smtp_says("unverifiable", catch_all=True)
    assert verify.verify_candidates(["a@acme.com"], db=db)[0]["label"] == "unverifiable" and not CALLS  # catch-all: no credit spent
    verify.smtp_candidates = smtp_says("unverifiable")
    best, attempts = verify.verify_candidates(["a@acme.com"], db=db)
    assert best["label"] == "verified" and best["provider"] == "verifalia" and len(CALLS) == 1
    assert "our SMTP check" in best["evidence"]


def test_second_opinion_moves_past_dead_candidates_within_budget():
    db = fresh()
    ANSWERS.update({"a.b@acme.com": ("Undeliverable", "MailboxDoesNotExist"),
                    "ab@acme.com": ("Deliverable", "Success")})
    best, attempts = verify.verify_candidates(["a.b@acme.com", "ab@acme.com", "a@acme.com"], db=db)
    assert best["email"] == "ab@acme.com" and best["label"] == "verified"
    assert [a["label"] for a in attempts] == ["invalid", "verified"] and len(CALLS) == 2
    # every paid check says no: never more than VERIFALIA_PER_LOOKUP credits, and the dead address is not offered
    db = fresh()
    ANSWERS.update({e: ("Undeliverable", "MailboxDoesNotExist") for e in ("x@acme.com", "y@acme.com", "z@acme.com")})
    best, attempts = verify.verify_candidates(["x@acme.com", "y@acme.com", "z@acme.com"], db=db)
    assert len(CALLS) == verify.VERIFALIA_PER_LOOKUP
    assert best["email"] == "z@acme.com" and best["label"] == "unverifiable"
    db = fresh()
    ANSWERS["only@acme.com"] = ("Undeliverable", "MailboxDoesNotExist")
    best, _ = verify.verify_candidates(["only@acme.com"], db=db)
    assert best["label"] == "invalid" and best["email"] == "only@acme.com"


def test_check_email_records_on_contact():
    db = fresh()
    cid = db[store.CONTACTS].insert_one({"firstName": "Priya", "company_name": "Acme", "normalized_company": "acme",
                                         "proEmail": "priya@acme.com", "verificationStatus": "unknown"}).inserted_id
    ANSWERS["priya@acme.com"] = ("Undeliverable", "MailboxDoesNotExist")
    out = chk.check_email("priya@acme.com", contact_id=str(cid), db=db)
    assert out["ok"] and out["label"] == "invalid" and out["provider"] == "verifalia" and out["saved"]
    assert "does not work" in out["reason"]
    doc = db[store.CONTACTS].find_one({"_id": cid})
    assert doc["emailLabel"] == "invalid" and doc["verificationStatus"] == "undeliverable"
    assert any("Verifalia" in e for e in doc["emailEvidence"])
    from hr_finder import contacts as C
    assert C.label_for(doc, "priya@acme.com") == "invalid"
    # no Verifalia credits: our SMTP probe answers, and says why
    os.environ["VERIFALIA_DAILY_CAP"] = "0"
    out = chk.check_email("other@acme.com", db=db)
    assert out["provider"] == "smtp" and any("Verifalia not used" in e for e in out["evidence"])
    os.environ.pop("VERIFALIA_DAILY_CAP")


def test_secrets_never_logged(capsys=None):
    import io
    db = fresh()
    ANSWERS["a@acme.com"] = 401
    buf, old = io.StringIO(), sys.stderr
    sys.stderr = buf
    try:
        verifalia.check("a@acme.com", db=db)
    finally:
        sys.stderr = old
    assert "secret" not in buf.getvalue() and "login failed" in buf.getvalue()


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
