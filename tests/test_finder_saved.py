"""
Tests for keeping the recruiter finder's result on the job (jobs.recruiterFinder) and for adding an email by hand
(hr_finder/manual.py). Offline: fake MongoDB, Verifalia and SMTP stubbed.

    python tests/test_finder_saved.py
"""
import os
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, ROOT)
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
os.environ["HR_FINDER_NO_VERIFALIA"] = "1"

from bson import ObjectId  # noqa: E402

from fake_mongo import FakeDB  # noqa: E402
from hr_finder import check as chk  # noqa: E402
from hr_finder import contacts as C  # noqa: E402
from hr_finder import manual, store, tasks, verify  # noqa: E402

USER = ObjectId()
REF = "https://www.naukri.com/job-listings-mern-stack-developer-inimisttech-1"
_REAL_SMTP = verify.smtp_candidates


def smtp(label):
    def run(emails):
        return {"email": emails[0], "label": label, "verificationStatus": "deliverable" if label == "verified" else "unknown",
                "isCatchAll": False, "smtpStatus": "250 OK" if label == "verified" else "550 policy (Zoho Mail)",
                "mxHost": "mx.zoho.in", "verifiedAt": "2026-10-08T05:00:00",
                "evidence": None if label == "verified" else "mail server refuses checks from this network (Zoho Mail)",
                "probes": 1}, []
    return run


def fresh(label="unverifiable"):
    db = FakeDB()
    store.clear_caches()
    verify.smtp_candidates = smtp(label)
    db["jobs"].insert_one({"userId": USER, "ReferenceURL": REF, "Title": "MERN Stack Developer", "Company": "Inimist"})
    return db


def teardown_module(module=None):
    verify.smtp_candidates = _REAL_SMTP


def test_save_job_result_snapshot():
    db = fresh()
    res = {"found": True, "pass": "database", "contact": {"name": "Sharleen Kaur", "email": "s@inimisttech.com"},
           "emailLabel": "unverifiable", "reason": "x", "evidence": ["e1"], "company": {"name": "Inimist"},
           "background": {"state": "none", "taskId": None, "what": []}, "timingsMs": {"total": 12}}
    store.save_job_result(db, USER, REF, res)
    saved = db["jobs"].find_one({"ReferenceURL": REF})[store.JOB_FIELD]
    assert saved["contact"]["email"] == "s@inimisttech.com" and saved["emailLabel"] == "unverifiable" and saved["savedAt"]
    # another user's job with the same URL is not touched
    other = db["jobs"].insert_one({"userId": ObjectId(), "ReferenceURL": REF}).inserted_id
    store.save_job_result(db, USER, REF, dict(res, emailLabel="verified"))
    assert store.JOB_FIELD not in db["jobs"].find_one({"_id": other})


def test_manual_add_creates_contact_and_saves_result():
    db = fresh("verified")
    out = manual.add_email(REF, str(USER), "Sharleen.Kaur@inimisttech.com", name="Sharleen Kaur", title="HR Manager", db=db)
    assert out["ok"], out
    r = out["result"]
    assert r["found"] and r["pass"] == "manual" and r["emailLabel"] == "verified"
    assert r["contact"]["email"] == "sharleen.kaur@inimisttech.com" and r["contact"]["name"] == "Sharleen Kaur"
    doc = db[store.CONTACTS].find_one({"proEmail": "sharleen.kaur@inimisttech.com"})
    assert doc["contactSource"] == "manual" and doc["company_name"] == "Inimist" and "MANUAL_ENTRY" in doc["tags"]
    assert C.label_for(doc, "sharleen.kaur@inimisttech.com") == "verified"
    saved = db["jobs"].find_one({"ReferenceURL": REF})[store.JOB_FIELD]
    assert saved["pass"] == "manual" and saved["emailLabel"] == "verified"
    # adding the same address again reuses the stored contact
    manual.add_email(REF, str(USER), "sharleen.kaur@inimisttech.com", db=db, check=False)
    assert db[store.CONTACTS].count_documents({"proEmail": "sharleen.kaur@inimisttech.com"}) == 1


def test_manual_add_validation():
    db = fresh()
    assert not manual.add_email(REF, str(USER), "not-an-email", db=db)["ok"]
    assert manual.add_email("https://unknown/job", str(USER), "a@b.com", db=db)["error"] == "job not found"
    assert manual.add_email(REF, str(ObjectId()), "a@b.com", db=db)["error"] == "job not found"  # someone else's job


def test_manual_contact_ranks_first():
    found = {"firstName": "Head", "lastName": "Recruiter", "job_title": "Head of Talent Acquisition",
             "proEmail": "head@inimisttech.com", "emailLabel": "verified", "verifiedAt": "2026-10-01",
             "verifiedEmail": "head@inimisttech.com"}
    mine = {"firstName": "Sharleen", "lastName": "Kaur", "job_title": "HR", "proEmail": "s@inimisttech.com",
            "contactSource": "manual", "emailLabel": "untested"}
    ranked = C.rank_contacts([found, mine])
    assert ranked[0][0] is mine  # (doc, email, label, score), best first


def test_check_updates_saved_result():
    db = fresh("unverifiable")
    manual.add_email(REF, str(USER), "s@inimisttech.com", name="Sharleen Kaur", db=db, check=False)
    assert db["jobs"].find_one({"ReferenceURL": REF})[store.JOB_FIELD]["emailLabel"] == "untested"
    verify.smtp_candidates = smtp("verified")
    out = chk.check_email("s@inimisttech.com", db=db, job_ref=REF, user_id=str(USER))
    assert out["label"] == "verified"
    saved = db["jobs"].find_one({"ReferenceURL": REF})[store.JOB_FIELD]
    assert saved["emailLabel"] == "verified" and saved["reason"] == out["reason"]
    # a check of a different address leaves the saved result alone
    chk.check_email("other@inimisttech.com", db=db, job_ref=REF, user_id=str(USER))
    assert db["jobs"].find_one({"ReferenceURL": REF})[store.JOB_FIELD]["contact"]["email"] == "s@inimisttech.com"


def test_background_task_result_is_saved():
    db = fresh("verified")
    task_id = db[store.TASKS].insert_one({"userId": USER, "jobRef": REF, "company": "Inimist", "normalizedCompany": "inimist",
                                          "what": ["verify"], "state": "queued",
                                          "payload": {"email": "s@inimisttech.com", "firstName": "Sharleen",
                                                      "lastName": "Kaur"}}).inserted_id
    tasks.run_task(task_id, db=db)
    saved = db["jobs"].find_one({"ReferenceURL": REF}).get(store.JOB_FIELD)
    assert saved and saved["emailLabel"] == "verified" and saved["background"]["state"] == "done", saved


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
