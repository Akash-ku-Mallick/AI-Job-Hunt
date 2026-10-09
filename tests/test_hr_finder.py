"""
Unit tests for hr_finder, using the in-memory fake MongoDB. No network, no SMTP, no real database.

    python -m pytest tests/test_hr_finder.py      (if pytest is installed)
    python tests/test_hr_finder.py                (plain runner)
"""
import contextlib
import io
import json
import os
import sys
import time
from datetime import datetime, timedelta  # noqa: F401

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
os.environ["HR_FINDER_NO_VERIFALIA"] = "1"  # never spend Verifalia credits in tests (tests/test_verifalia.py stubs it)
sys.path.insert(0, ROOT)
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

from bson import ObjectId  # noqa: E402

import mongo_client  # noqa: E402
from fake_mongo import FakeDB  # noqa: E402
from hr_finder import cli, find_recruiter, get_task, run_task  # noqa: E402
from hr_finder import contacts as C  # noqa: E402
from hr_finder import apollo, domains, llm, search, store, tasks, verify  # noqa: E402
from hr_finder.extract import extract_post_contact  # noqa: E402
from hr_finder.result import blank  # noqa: E402

USER = ObjectId()
LAUNCHED = []
APOLLO_CALLS = []
REAL_CALL_GROQ = llm._call_groq
REAL_MX = verify._mx


def fresh_db():
    db = FakeDB()
    db["users"].insert_one({"_id": USER, "email": "me@example.org", "emailConfig": {"email": "me.sender@gmail.com"}})
    store.clear_caches()
    tasks.clear_recent()
    LAUNCHED.clear()
    tasks._launch_thread = lambda task_id, db=None: LAUNCHED.append(("thread", task_id))
    tasks._launch_process = lambda task_id: LAUNCHED.append(("process", task_id))
    llm._call_groq = lambda messages, timeout: (_ for _ in ()).throw(RuntimeError("LLM must be stubbed in tests"))
    search._ddg = lambda q, max_results=8: []
    search._bing = lambda q, max_results=8: []
    search._tavily = lambda q, max_results=8: []
    search.reset_engines()
    search.MIN_INTERVAL = 0
    domains._fetch = lambda domain: (None, "")          # no homepage is reachable unless a test says so
    apollo._env_loaded = True                             # never read the real .env
    for name in ("APPOLO_API_KEY", "APOLLO_API_KEY", "APOLLO_DAILY_CREDIT_CAP"):
        os.environ.pop(name, None)
    apollo.reset_state()
    apollo.MIN_INTERVAL = 0
    APOLLO_CALLS.clear()

    def no_apollo(method, path, params=None, body=None):
        APOLLO_CALLS.append((method, path, dict(params or {})))
        raise AssertionError("Apollo must be stubbed")
    apollo._http = no_apollo
    llm.reset_state()
    verify.reset_state()
    verify._mx = lambda domain: ["mx." + domain]
    verify._catch_all = lambda domain, mx: False
    verify._probe = lambda email, mx: (_ for _ in ()).throw(AssertionError("SMTP must be stubbed"))
    mongo_client.get_db = lambda: db
    store.ensure_indexes(db, wait=True)
    db.calls.clear()
    return db


def contact(db, first, last, title, company="Acme Labs", email="", **extra):
    doc = {"firstName": first, "lastName": last, "job_title": title, "occupation": "", "location": "Pune",
           "proEmail": email, "linkedinEmail": "", "phoneNumbers": "", "linkedinUrl": "", "company_name": company,
           "company_website": "", "normalized_company": mongo_client.normalize_company_name(company),
           "userId": USER, "tags": ["HR_SCANNED"]}
    doc.update(extra)
    doc["_id"] = db["hr_contacts"].insert_one(doc).inserted_id
    db.calls.clear()
    return doc


def job(desc="", company="Acme Labs", **extra):
    j = {"Title": "React Developer", "Company": company, "Location": "Pune, Maharashtra", "Description": desc,
         "ReferenceURL": f"https://jobs.test/{company}/{abs(hash(desc)) % 9999}", "userId": USER}
    j.update(extra)
    return j


VERIFIED = {"verificationStatus": "deliverable", "isCatchAll": False, "smtpStatus": "250 OK",
            "verifiedAt": "2026-09-20T10:00:00"}

SHAPE = blank()


def assert_shape(res):
    assert set(res) == set(SHAPE), set(res) ^ set(SHAPE)
    for key in ("contact", "company", "timingsMs", "background"):
        assert set(res[key]) == set(SHAPE[key]), (key, set(res[key]) ^ set(SHAPE[key]))
    assert isinstance(res["evidence"], list) and isinstance(res["background"]["what"], list)
    assert res["pass"] in ("job_post", "database", "ai", "background", None)
    assert isinstance(res["sources"], list) and set(res["sources"]) <= {"job_post", "database", "ai", "apollo", "derived_domain",
                                                                         "web_search", "smtp"}
    assert isinstance(res["warnings"], list) and res["domainMatchesCompany"] in (True, False, None)
    assert res["contact"]["kind"] in ("person", "mailbox", None)
    assert (res["contact"]["kind"] is None) == (not res["contact"]["email"] and not res["contact"]["name"])
    assert res["emailLabel"] in C.LABELS + (None,)
    assert res["background"]["state"] in ("none", "queued", "running", "done", "failed")
    json.dumps(res, default=str)


# --- extraction ---------------------------------------------------------------------------------------

def test_extraction_snippets():
    li = ("Acme Labs\nShare\nShow more options\nReact Developer\nPune\nMeet the hiring team\nPriya Sharma\n2nd\n"
          "Talent Acquisition Lead at Acme Labs\nJob poster\nMessage\nAbout the job\nWe build things.")
    cases = [
        # (description, extra job fields, expected email, phone, linkedin slug, name)
        ("Interested candidates share CV at careers@acmelabs.com or call +91 98765 43210.", {},
         "careers@acmelabs.com", "+919876543210", None, None),
        (li, {}, None, None, None, "Priya Sharma"),
        ("Contact Person: Rahul Verma\nEmail: rahul.verma@acmelabs.com\nMobile: 9812345678", {},
         "rahul.verma@acmelabs.com", "+919812345678", None, "Rahul Verma"),
        ("Recruiter: Neha Gupta (Senior Recruiter)\nhttps://www.linkedin.com/in/neha-gupta-12ab/ for queries", {},
         None, None, "neha-gupta-12ab", "Neha Gupta"),
        ("This is an automated post. Do not reply to noreply@acmelabs.com or no-reply@mail.acmelabs.com", {},
         None, None, None, None),
        ("<img src='logo@2x.png'> banner@3x.jpg Apply on company site", {}, None, None, None, None),
        ("Jobs via jobs@naukri.com. Alerts from jobalerts-noreply@linkedin.com and support@indeed.com", {},
         None, None, None, None),
        ("Send your resume to anita.hr.acme@gmail.com. Walk-in on Monday.", {}, "anita.hr.acme@gmail.com", None, None, None),
        ("Mail to me@example.org or hr@acmelabs.com with subject React", {}, "hr@acmelabs.com", None, None, None),
        ("Posted by Karan Mehta. Reach out to Sneha Iyer at sneha@acmelabs.com", {}, "sneha@acmelabs.com", None, None,
         "Sneha Iyer"),
        ("Salary 1200000 to 1800000 per annum. Job id 9876543210123. Contact: Us today!", {}, None, None, None, None),
        ("Great role", {"ContactEmail": "talent@acmelabs.com", "ContactPhone": "+919000011111",
                        "recruiterName": "Vikram Rao"}, "talent@acmelabs.com", "+919000011111", None, "Vikram Rao"),
        ("HR: Divya Nair\nWhatsApp 98111-22333\nagency contact: jobs@staffingco.in or divya.nair@acmelabs.com", {},
         "divya.nair@acmelabs.com", "+919811122333", None, "Divya Nair"),
    ]
    for desc, extra, email, phone, slug, name in cases:
        got = extract_post_contact(job(desc, **extra), own_emails={"me@example.org"})
        assert got["email"] == email, (desc[:40], got["email"])
        assert got["phone"] == phone, (desc[:40], got["phone"])
        assert got["linkedinUrl"] == (f"https://www.linkedin.com/in/{slug}" if slug else None), (desc[:40], got["linkedinUrl"])
        assert got["name"] == name, (desc[:40], got["name"])
    got = extract_post_contact(job(li))
    assert got["title"] == "Talent Acquisition Lead at Acme Labs"
    got = extract_post_contact(job("Send your resume to anita.hr.acme@gmail.com"))
    assert got["freeMail"] and any("free-mail" in e for e in got["evidence"])
    got = extract_post_contact(job("write to rahul.verma@acmelabs.com"))
    assert (got["firstName"], got["lastName"]) == ("Rahul", "Verma") and got["onCompanyDomain"]


# --- pass 1 -------------------------------------------------------------------------------------------

def test_post_contact_already_in_db_no_write():
    db = fresh_db()
    doc = contact(db, "Rahul", "Verma", "HR Manager", email="rahul.verma@acmelabs.com", **VERIFIED)
    res = find_recruiter(job("Email: rahul.verma@acmelabs.com"), db=db)
    assert_shape(res)
    assert res["found"] and res["pass"] == "job_post" and res["emailLabel"] == "verified"
    assert res["contact"]["contactId"] == str(doc["_id"]) and res["contact"]["email"] == "rahul.verma@acmelabs.com"
    assert db.writes() == [] and res["background"]["state"] == "none" and not LAUNCHED
    assert [c for c in db.calls if c[1] in ("find", "aggregate")] == [("hr_contacts", "aggregate")]


def test_new_post_contact_one_insert_untested():
    db = fresh_db()
    res = find_recruiter(job("Contact Person: Rahul Verma\nrahul.verma@acmelabs.com\nCall +91-9812345678"), db=db)
    assert_shape(res)
    assert res["found"] and res["pass"] == "job_post" and res["emailLabel"] == "untested"
    inserts = [c for c in db.calls if c == ("hr_contacts", "insert_one")]
    assert len(inserts) == 1 and len(db["hr_contacts"].docs) == 1
    doc = db["hr_contacts"].docs[0]
    assert doc["firstName"] == "Rahul" and doc["lastName"] == "Verma" and doc["proEmail"] == "rahul.verma@acmelabs.com"
    assert doc["emailLabel"] == "untested" and doc["contactSource"] == "job_post" and doc["emailEvidence"]
    assert doc["normalized_company"] == "acme labs" and doc["userId"] == USER and doc["phoneNumbers"] == "+919812345678"
    assert doc["companyDomain"] == "acmelabs.com" and doc["verifiedAt"] is None and doc["status"] == "HR_SCANNED"
    assert res["contact"]["contactId"] == str(doc["_id"]) and res["contact"]["phone"] == "+919812345678"
    # pass 1 = one read + one insert; queueing the verification is the only other write
    assert db.writes() == [("hr_contacts", "insert_one"), ("hr_finder_tasks", "update_one")]
    assert res["background"]["state"] == "queued" and res["background"]["what"] == ["verify"]
    assert LAUNCHED == [("process", ObjectId(res["background"]["taskId"]))]
    task = db["hr_finder_tasks"].docs[0]
    assert task["userId"] == USER and isinstance(task["_id"], ObjectId) and task["state"] == "queued"
    assert isinstance(task["updatedAt"], datetime) and task["result"] is None and task["error"] is None
    # a nameless address is stored with the existing "HR Recruiter" convention and reported without a name
    res2 = find_recruiter(job("cv to careers@acmelabs.com"), db=db, background="thread")
    assert res2["contact"]["name"] is None and res2["contact"]["email"] == "careers@acmelabs.com"
    assert db["hr_contacts"].docs[-1]["firstName"] == "HR" and LAUNCHED[-1][0] == "thread"


def test_db_verified_contact_returned_as_is():
    db = fresh_db()
    contact(db, "Dev", "Singh", "Software Engineer", email="dev.singh@acmelabs.com", **VERIFIED)
    hr = contact(db, "Meera", "Joshi", "Talent Acquisition Partner", email="meera.joshi@acmelabs.com", **VERIFIED)
    res = find_recruiter(job("We are hiring React developers."), db=db)
    assert_shape(res)
    assert res["found"] and res["pass"] == "database" and res["emailLabel"] == "verified"
    assert res["contact"]["contactId"] == str(hr["_id"]) and res["contact"]["firstName"] == "Meera"
    assert res["background"] == {"state": "none", "taskId": None, "what": []}
    assert db.writes() == [] and not LAUNCHED and res["timingsMs"]["pass2"] == 0
    assert res["company"]["domain"] == "acmelabs.com" and res["company"]["domainSource"] == "contact"


def test_db_untested_contact_verify_queued_once():
    db = fresh_db()
    hr = contact(db, "Meera", "Joshi", "HR Executive", linkedinEmail="meera@acmelabs.com")
    res = find_recruiter(job("Hiring."), db=db)
    assert res["found"] and res["emailLabel"] == "untested" and res["contact"]["email"] == "meera@acmelabs.com"
    assert res["background"]["state"] == "queued" and res["background"]["what"] == ["verify"] and len(LAUNCHED) == 1
    first_task = res["background"]["taskId"]
    db.calls.clear()
    res2 = find_recruiter(job("Hiring again."), db=db)  # same company: served from the module cache
    assert res2["background"]["taskId"] == first_task and len(LAUNCHED) == 1
    assert len(db["hr_finder_tasks"].docs) == 1 and db.writes() == []
    assert [c for c in db.calls if c[0] == "hr_contacts"] == []
    tasks.clear_recent()  # a different process: dedupe must come from the collection
    res3 = find_recruiter(job("Hiring, third time."), db=db)
    assert res3["background"]["taskId"] == first_task and len(LAUNCHED) == 1 and len(db["hr_finder_tasks"].docs) == 1

    # verify once: the task writes the label back, and nothing re-verifies it afterwards
    probes = []
    verify._probe = lambda email, mx: (probes.append(email), (250, "OK"))[1]
    done = run_task(first_task, db=db)
    assert done["state"] == "done" and done["result"]["emailLabel"] == "verified" and done["result"]["pass"] == "background"
    assert_shape(done["result"])
    stored = db["hr_contacts"].find_one({"_id": hr["_id"]})
    assert stored["emailLabel"] == "verified" and stored["verificationStatus"] == "deliverable"
    assert stored["verifiedAt"] and stored["isCatchAll"] is False and stored["verifiedEmail"] == "meera@acmelabs.com"
    assert probes == ["meera@acmelabs.com"]
    assert run_task(first_task, db=db)["state"] == "done" and len(probes) == 1  # a finished task never runs twice
    tasks.clear_recent()
    res4 = find_recruiter(job("Hiring, fourth."), db=db)
    assert res4["emailLabel"] == "verified" and res4["background"]["state"] == "none" and len(probes) == 1
    assert get_task(first_task, db=db)["state"] == "done" and get_task(str(ObjectId()), db=db)["state"] == "none"


def test_unverifiable_checked_recently_is_not_requeued():
    db = fresh_db()
    recent = (C.utcnow() - timedelta(days=3)).isoformat()
    contact(db, "Meera", "Joshi", "HR", email="meera.joshi@acmelabs.com", verificationStatus="catch_all",
            isCatchAll=True, smtpStatus="250 Catch-All Server", verifiedAt=recent)
    res = find_recruiter(job("Hiring."), db=db)
    assert res["emailLabel"] == "unverifiable" and res["background"]["state"] == "none" and db.writes() == []
    old = (C.utcnow() - timedelta(days=45)).isoformat()
    db["hr_contacts"].docs[0]["verifiedAt"] = old
    store.clear_caches()
    assert find_recruiter(job("Hiring."), db=db)["background"]["what"] == ["verify"]


def test_label_mapping_and_false_positives():
    e = "a@x.com"
    base = {"proEmail": e}
    assert C.label_for({**base, **VERIFIED}) == "verified"
    assert C.label_for(base) == "untested"                                    # missing status was shown as deliverable
    assert C.label_for({**base, "tags": ["SMTP_VERIFIED"]}) == "untested"     # tag is added on send
    assert C.label_for({**base, "verificationStatus": "deliverable"}) == "untested"  # never actually checked
    assert C.label_for({**base, **VERIFIED, "isCatchAll": True}) == "unverifiable"
    assert C.label_for({**base, "verificationStatus": "catch_all", "isCatchAll": True}) == "unverifiable"
    assert C.label_for({**base, "verificationStatus": "risky", "verifiedAt": "2026-09-01"}) == "untested"
    assert C.label_for({**base, "verificationStatus": "unknown"}) == "untested"
    assert C.label_for({**base, "verificationStatus": "undeliverable", "smtpStatus": "No MX records found for domain"}) == "invalid"
    assert C.label_for({**base, "verificationStatus": "undeliverable", "smtpStatus": "550 b'5.1.1 User Unknown'"}) == "invalid"
    assert C.label_for({**base, "verificationStatus": "undeliverable"}) == "invalid"
    # the server refused OUR probe (IP block list): says nothing about the address
    assert C.label_for({**base, "verificationStatus": "undeliverable",
                        "smtpStatus": "550 b'5.7.1 Service unavailable, Client host blocked using Spamhaus'"}) == "unverifiable"
    assert C.label_for({**base, "verificationStatus": "undeliverable", "smtpStatus": "500 SMTP Socket Error: refused"}) == "unverifiable"
    # verification fields describe proEmail only
    assert C.label_for({**base, **VERIFIED, "linkedinEmail": "b@y.com"}, "b@y.com") == "untested"
    assert C.label_for({"emails": [{"email": "c@z.com", "validationStatus": "deliverable"}]}) == "untested"
    assert C.label_for({**base, "emailLabel": "verified"}) == "untested"      # label without a recorded check
    assert C.label_for({**base, "emailLabel": "verified", "verifiedAt": "2026-09-01T00:00:00"}) == "verified"
    assert C.label_for({**base, "emailLabel": "likely"}) == "likely" and C.label_for({}) is None
    assert C.classify_smtp(250, "ok") == "deliverable" and C.classify_smtp(451, "greylisted") == "unknown"
    assert C.classify_smtp(550, "5.4.1 Recipient address rejected: Access denied") == "invalid"
    assert C.classify_smtp(554, "Blocked - see https://x") == "blocked"


def test_role_ranking():
    db = fresh_db()
    recent, older = "2026-09-25T00:00:00", "2026-08-01T00:00:00"
    docs = [
        contact(db, "Eng", "One", "Senior Software Engineer", email="eng.one@acmelabs.com", **VERIFIED),
        contact(db, "Cto", "Two", "Co-Founder & CTO", email="cto.two@acmelabs.com"),
        contact(db, "Rec", "Delhi", "Technical Recruiter", email="rec.delhi@acmelabs.com", location="Delhi"),
        contact(db, "Rec", "Pune", "Talent Acquisition Specialist", email="rec.pune@acmelabs.com", location="Pune, India"),
        contact(db, "HR", "Recruiter", "Recruiting / Hiring Team"),                       # placeholder without email
        contact(db, "Bad", "Bounce", "HR Manager", email="bad.bounce@acmelabs.com", verificationStatus="undeliverable",
                smtpStatus="550 5.1.1 user unknown", verifiedAt=older),
    ]
    ranked = C.rank_contacts(docs, "pune")
    assert [d["lastName"] for d, _, _, _ in ranked] == ["Pune", "Delhi", "Two", "One"]
    v_old = contact(db, "Rec", "Old", "Recruiter", email="rec.old@acmelabs.com", **{**VERIFIED, "verifiedAt": older})
    v_new = contact(db, "Rec", "New", "Recruiter", email="rec.new@acmelabs.com", **{**VERIFIED, "verifiedAt": recent})
    ranked = C.rank_contacts(docs + [v_old, v_new], "mumbai")
    assert [d["lastName"] for d, _, _, _ in ranked][:3] == ["New", "Old", "Delhi"]    # verified boost, newest check first
    assert C.is_placeholder(docs[4]) and not C.has_real_name(docs[4])
    # people without a usable address (candidates for a pattern-built email): the rejected one, never the placeholder
    assert [d["lastName"] for d, _, _, _ in C.rank_contacts(docs, "pune", with_email=False)] == ["Bounce"]
    assert C.job_city({"Location": "Bangalore, Karnataka"}) == "bengaluru"


def test_pattern_learning_and_email_building():
    docs = [
        {"firstName": "Asha", "lastName": "Rao", "proEmail": "arao@acme.io", **VERIFIED},
        {"firstName": "Vik", "lastName": "Shah", "linkedinEmail": "vshah@acme.io"},
        {"firstName": "Tom", "lastName": "Lee", "linkedinEmail": "tom.lee@acme.io"},
        {"firstName": "HR", "lastName": "Recruiter", "proEmail": "hr@acme.io"},                    # no real name
        {"firstName": "Out", "lastName": "Side", "linkedinEmail": "out.side@gmail.com"},            # other domain
        # the old enrichment's permutation guess: not evidence of the company's pattern
        {"firstName": "Gus", "lastName": "Guess", "proEmail": "gus.guess@acme.io", "verificationStatus": "catch_all",
         "isCatchAll": True, "verifiedAt": "2026-09-01"},
        {"firstName": "Gia", "lastName": "Guess", "proEmail": "gia.guess@acme.io", "verificationStatus": "risky"},
    ]
    pats = C.learn_patterns(docs, "acme.io")
    assert pats == [{"pattern": "{f}{last}", "count": 2, "verifiedCount": 1},
                    {"pattern": "{first}.{last}", "count": 1, "verifiedCount": 0}]
    assert C.build_email("{f}{last}", "Priya", "Sharma", "acme.io") == "psharma@acme.io"
    expect = {"{first}.{last}": "priya.sharma", "{first}": "priya", "{f}{last}": "psharma", "{first}{l}": "priyas",
              "{first}_{last}": "priya_sharma", "{last}.{first}": "sharma.priya", "{first}{last}": "priyasharma"}
    for p, local in expect.items():
        assert C.build_email(p, "Priya", "Sharma", "acme.io") == f"{local}@acme.io"
        assert C.derive_pattern("Priya", "Sharma", f"{local}@acme.io") == p
    assert C.build_email("{first}.{last}", "Priya", "", "acme.io") is None
    assert C.build_email("{first}", "Priya", "", "acme.io") == "priya@acme.io"
    assert C.derive_pattern("Maria", "De Souza", "maria.souza@acme.io") == "{first}.{last}"
    cands = C.candidate_emails("Priya", "Sharma", "acme.io", pats)
    assert cands[:2] == ["psharma@acme.io", "priya.sharma@acme.io"] and len(cands) == 4 and len(set(cands)) == 4
    merged = C.merge_patterns([{"pattern": "{first}", "count": 5, "verifiedCount": 0}], pats)
    assert [p["pattern"] for p in merged] == ["{f}{last}", "{first}", "{first}.{last}"]


def test_domain_guess_distrust():
    guess = [{"firstName": "A", "lastName": "B", "company_website": "acmelabs.com"}]
    assert C.is_guess_domain("acmelabs.com", "Acme Labs Pvt Ltd", "acme labs")
    assert C.fast_domain("Acme Labs", "acme labs", guess) == ("acmelabs.com", "guess", False)
    real = [{"firstName": "A", "lastName": "B", "company_website": "https://www.acme-group.in/about"}]
    assert C.fast_domain("Acme Labs", "acme labs", real) == ("acme-group.in", "contact", True)
    mail = guess + [{"firstName": "Tom", "lastName": "Lee", "linkedinEmail": "tom.lee@acme.io"}]
    assert C.fast_domain("Acme Labs", "acme labs", mail) == ("acme.io", "contact", True)
    board = [{"company_website": "https://www.linkedin.com/company/acme"}, {"linkedinEmail": "x@gmail.com"}]
    assert C.fast_domain("Acme Labs", "acme labs", board) == (None, None, False)
    cached = {"domain": "acme.io", "mxOk": True}
    assert C.fast_domain("Acme Labs", "acme labs", guess, cached) == ("acme.io", "cache", True)
    post = {"emails": ["jobs@staffingco.in", "hr@acmelabs.co.in"], "links": []}
    assert C.fast_domain("Acme Labs", "acme labs", [], None, post) == ("acmelabs.co.in", "job_post", True)

    # pass 3: the guess is accepted only when it has MX; otherwise the web search decides
    db = fresh_db()
    verify._mx = lambda d: ["mx"] if d in ("acmelabs.com",) else []
    assert search.resolve_domain("Acme Labs", "acme labs", guess, None, {}, db, False) == ("acmelabs.com", "guess")
    verify._mx = lambda d: ["mx"] if d == "acmelabs.io" else []
    search._ddg = lambda q, max_results=8: [
        {"title": "Acme Labs | LinkedIn", "url": "https://www.linkedin.com/company/acme-labs", "snippet": "x"},
        {"title": "Acme Labs reviews", "url": "https://www.ambitionbox.com/reviews/acme-labs", "snippet": "x"},
        {"title": "Acme Labs - Home", "url": "https://www.acmelabs.io/", "snippet": "x"}]
    assert search.resolve_domain("Acme Labs", "acme labs", guess, None, {}, db, False) == ("acmelabs.io", "search")
    search._ddg = lambda q, max_results=8: [{"title": "x", "url": "https://www.glassdoor.co.in/acme", "snippet": "x"},
                                            {"title": "y", "url": "https://unrelated-site.com/acme", "snippet": "x"}]
    verify._mx = lambda d: ["mx"] if d != "acmelabs.com" else []
    assert search.resolve_domain("Acme Labs", "acme labs", guess, None, {}, db, False) == (None, None)
    assert db.writes() == []


# --- pass 2 -------------------------------------------------------------------------------------------

def _pass2_db():
    db = fresh_db()
    contact(db, "Tom", "Lee", "Software Engineer", linkedinEmail="tom.lee@acmelabs.com")  # teaches {first}.{last}
    db["hr_contacts"].docs[0].update(emailLabel="invalid", verifiedEmail="tom.lee@acmelabs.com", proEmail="tom.lee@acmelabs.com")
    contact(db, "Tina", "Roy", "Frontend Developer", linkedinEmail="tina.roy@acmelabs.com", emailLabel="invalid",
            verifiedEmail="tina.roy@acmelabs.com")
    db["company_domains"].insert_one({"normalized_company": "acme labs", "domain": "acmelabs.com", "mxOk": True,
                                      "domainSource": "contact", "patterns": [{"pattern": "{first}.{last}", "count": 3, "verifiedCount": 1}]})
    eng = contact(db, "Arjun", "Nair", "Engineering Manager")
    rec = contact(db, "Kavya", "Menon", "Senior Talent Acquisition Specialist")
    return db, eng, rec


def test_pass2_with_stubbed_llm():
    db, eng, rec = _pass2_db()
    seen = {}

    def fake(messages, timeout):
        seen["prompt"], seen["timeout"] = messages[1]["content"], timeout
        return json.dumps({"pick": 2, "name": None, "reason": "engineering manager owns this role"})
    llm._call_groq = fake
    res = find_recruiter(job("Join our React team."), db=db)
    assert_shape(res)
    assert seen["timeout"] == 1.5 and "Kavya Menon" in seen["prompt"] and "{first}.{last}@acmelabs.com" in seen["prompt"]
    assert res["found"] and res["pass"] == "ai" and res["emailLabel"] == "likely"       # never verified in pass 2
    assert res["contact"]["email"] == "arjun.nair@acmelabs.com" and res["contact"]["contactId"] == str(eng["_id"])
    assert res["reason"] == "engineering manager owns this role" and res["company"]["domainSource"] == "cache"
    assert res["background"]["what"] == ["verify"] and res["background"]["state"] == "queued"
    assert db.writes() == [("hr_finder_tasks", "update_one")]  # the likely address is written only after verification
    # the background check confirms it and stores it on the contact; pass 1 finds it next time
    verify._probe = lambda email, mx: (250, "OK")
    assert run_task(res["background"]["taskId"], db=db)["state"] == "done"
    stored = db["hr_contacts"].find_one({"_id": eng["_id"]})
    assert stored["proEmail"] == "arjun.nair@acmelabs.com" and stored["emailLabel"] == "verified"
    assert db["company_domains"].docs[0]["patterns"][0] == {"pattern": "{first}.{last}", "count": 4, "verifiedCount": 2}
    llm._call_groq = lambda m, t: (_ for _ in ()).throw(AssertionError("pass 2 must not run"))
    again = find_recruiter(job("Join our React team!"), db=db)
    assert again["pass"] == "database" and again["emailLabel"] == "verified" and again["timingsMs"]["pass2"] == 0


def test_pass2_llm_failure_falls_back_to_keywords():
    db, eng, rec = _pass2_db()
    llm._call_groq = lambda m, t: (_ for _ in ()).throw(RuntimeError("Groq HTTP 429"))
    res = find_recruiter(job("Join our React team."), db=db)
    assert res["found"] and res["pass"] == "ai" and res["emailLabel"] == "likely"
    assert res["contact"]["email"] == "kavya.menon@acmelabs.com" and "keyword" in res["reason"]
    llm._call_groq = lambda m, t: "not json at all"
    store.clear_caches()
    assert find_recruiter(job("Join us."), db=db, persist=False)["contact"]["firstName"] == "Kavya"
    # allow_ai=False: no AI call, nothing usable now, the search is queued
    llm._call_groq = lambda m, t: (_ for _ in ()).throw(AssertionError("no AI"))
    off = find_recruiter(job("Join us."), db=db, allow_ai=False, persist=False)
    assert not off["found"] and off["pass"] is None and off["background"] == {"state": "none", "taskId": None, "what": ["search"]}


def test_pass2_timeout_is_hard():
    db, eng, rec = _pass2_db()
    llm._call_groq = lambda m, t: time.sleep(4) or "{}"
    old = llm.PASS2_TIMEOUT
    t0 = time.perf_counter()
    assert llm.pick_person(job("x"), [{"name": "A B", "title": "HR"}], timeout=0.3) is None
    assert time.perf_counter() - t0 < 1.0
    res = find_recruiter(job("Join our React team."), db=db, persist=False)
    assert old == 1.5 and 1400 <= res["timingsMs"]["pass2"] < 2200, res["timingsMs"]
    assert res["found"] and res["contact"]["firstName"] == "Kavya"       # deterministic fallback after the timeout
    assert llm._call_groq is not REAL_CALL_GROQ


def test_pass2_name_from_post_and_no_pattern():
    db = fresh_db()
    contact(db, "Old", "Hand", "", email="old.hand@acmelabs.com", emailLabel="invalid", verifiedEmail="old.hand@acmelabs.com")
    llm._call_groq = lambda m, t: json.dumps({"pick": None, "name": "Ritu Malhotra", "title": "HR Lead", "reason": "named in post"})
    res = find_recruiter(job("Our HR lead Ritu Malhotra will get back to you."), db=db, persist=False)
    assert_shape(res)
    assert not res["found"] and res["contact"]["name"] == "Ritu Malhotra" and res["contact"]["email"] is None
    assert res["contact"]["kind"] == "person" and res["sources"] == ["job_post", "database", "ai"]
    assert res["background"] == {"state": "none", "taskId": None, "what": ["search"]} and db.writes() == []
    llm._call_groq = lambda m, t: json.dumps({"pick": None, "name": "Invented Person", "reason": "x"})
    res = find_recruiter(job("We are hiring."), db=db, persist=False)
    assert not res["found"] and res["contact"]["name"] is None            # a name that is not in the post is refused
    # named in the post + known pattern -> likely address without any AI call
    db2, eng, rec = _pass2_db()
    llm._call_groq = lambda m, t: (_ for _ in ()).throw(AssertionError("no AI needed"))
    res = find_recruiter(job("Recruiter: Kavya Menon\nApply soon."), db=db2)
    assert res["found"] and res["pass"] == "job_post" and res["emailLabel"] == "likely"
    assert res["contact"]["email"] == "kavya.menon@acmelabs.com" and res["contact"]["contactId"] == str(rec["_id"])
    assert db2.writes() == [("hr_finder_tasks", "update_one")] and res["timingsMs"]["pass2"] == 0


# --- pass 3 -------------------------------------------------------------------------------------------

PEOPLE_RESULTS = [
    {"title": "Rohit Bansal - Software Engineer - Zenith Robotics | LinkedIn",
     "url": "https://in.linkedin.com/in/rohit-bansal-1", "snippet": "Pune · Software Engineer · Zenith Robotics"},
    {"title": "Ananya Kapoor - Talent Acquisition Lead - Zenith Robotics | LinkedIn",
     "url": "https://www.linkedin.com/in/ananya-kapoor-77", "snippet": "Location: Pune · Hiring for Zenith Robotics"},
    {"title": "Someone Else - Recruiter - Other Company | LinkedIn",
     "url": "https://www.linkedin.com/in/someone-else", "snippet": "Works at Other Company"},
    {"title": "Zenith Robotics jobs", "url": "https://www.naukri.com/zenith-robotics-jobs", "snippet": "jobs"},
]


def _pass3(db, probe, catch_all=False, llm_answer=None):
    queries = []

    def ddg(q, max_results=8):
        queries.append(q)
        if "official website" in q:
            return [{"title": "Zenith Robotics", "url": "https://www.zenithrobotics.in/", "snippet": "Robots"}]
        return PEOPLE_RESULTS
    search._ddg = ddg
    verify._mx = lambda d: ["mx.zenith"] if d == "zenithrobotics.in" else []
    verify._catch_all = lambda d, mx: catch_all
    verify._probe = probe
    llm._call_groq = (lambda m, t: json.dumps(llm_answer)) if llm_answer else \
        (lambda m, t: (_ for _ in ()).throw(RuntimeError("down")))
    res = find_recruiter(job("We build robots.", company="Zenith Robotics Pvt Ltd"), db=db, allow_ai=False)
    assert not res["found"] and res["background"]["state"] == "queued" and res["background"]["what"] == ["search"]
    assert db["hr_contacts"].docs == []
    return run_task(res["background"]["taskId"], db=db), queries


def test_pass3_deliverable():
    db = fresh_db()
    probes = []

    def probe(email, mx):
        probes.append(email)
        return (250, "OK") if email == "ananya@zenithrobotics.in" else (550, "5.1.1 user unknown")
    task, queries = _pass3(db, probe, llm_answer={"pick": 1, "reason": "talent acquisition lead in Pune"})
    assert task["state"] == "done" and task["error"] is None, task
    res = task["result"]
    assert_shape(res)
    assert res["found"] and res["pass"] == "background" and res["emailLabel"] == "verified"
    assert res["contact"]["name"] == "Ananya Kapoor" and res["contact"]["email"] == "ananya@zenithrobotics.in"
    assert res["company"]["domain"] == "zenithrobotics.in" and res["company"]["domainSource"] == "search"
    assert probes == ["ananya.kapoor@zenithrobotics.in", "ananya@zenithrobotics.in"]  # sequential, stops at the first 250
    assert queries[0] == "Zenith Robotics Pvt Ltd official website"
    assert queries[1] == 'site:linkedin.com/in "Zenith Robotics Pvt Ltd" (recruiter OR "talent acquisition" OR HR) pune'
    doc = db["hr_contacts"].docs[0]
    assert doc["contactSource"] == "web_search" and doc["emailLabel"] == "verified" and doc["proEmail"] == "ananya@zenithrobotics.in"
    assert doc["linkedinUrl"] == "https://www.linkedin.com/in/ananya-kapoor-77" and doc["emailEvidence"] and doc["userId"] == USER
    assert doc["verificationStatus"] == "deliverable" and doc["companyDomain"] == "zenithrobotics.in"
    cd = db["company_domains"].docs[0]
    assert cd["domain"] == "zenithrobotics.in" and cd["mxOk"] and cd["isCatchAll"] is False
    assert cd["patterns"] == [{"pattern": "{first}", "count": 1, "verifiedCount": 1}]
    assert len(db["hr_finder_search_cache"].docs) == 2
    # pass 1 now finds the saved contact with no AI, no search and no background
    again = find_recruiter(job("We build robots!", company="Zenith Robotics Pvt Ltd"), db=db)
    assert again["found"] and again["pass"] == "database" and again["emailLabel"] == "verified"
    assert again["background"]["state"] == "none" and again["company"]["domainSource"] == "cache"


def test_pass3_catch_all_and_llm_fallback():
    db = fresh_db()
    task, _ = _pass3(db, lambda e, mx: (_ for _ in ()).throw(AssertionError("no probe on catch-all")), catch_all=True)
    res = task["result"]
    assert task["state"] == "done" and res["found"] and res["emailLabel"] == "unverifiable"
    assert res["contact"]["name"] == "Ananya Kapoor"                       # keyword ranking: the LLM was down
    assert res["contact"]["email"] == "ananya.kapoor@zenithrobotics.in"    # top pattern
    doc = db["hr_contacts"].docs[0]
    assert doc["emailLabel"] == "unverifiable" and doc["isCatchAll"] is True and doc["verificationStatus"] == "catch_all"
    assert C.label_for(doc) == "unverifiable" and db["company_domains"].docs[0]["isCatchAll"] is True
    assert db["company_domains"].docs[0]["patterns"] == []                 # a catch-all address teaches no pattern


def test_pass3_all_rejected_and_failures_are_captured():
    db = fresh_db()
    probes = []
    task, _ = _pass3(db, lambda e, mx: (probes.append(e), (550, "5.1.1 no such user"))[1])
    res = task["result"]
    assert task["state"] == "done" and not res["found"] and res["emailLabel"] == "invalid" and "rejected" in res["reason"]
    assert len(probes) == 4 and db["hr_contacts"].docs == [] and res["contact"]["email"] is None
    assert_shape(res)

    db = fresh_db()   # an IP block is not a rejection: unverifiable after one probe
    task, _ = _pass3(db, lambda e, mx: (probes.append(e), (550, "5.7.1 Service unavailable, client host blocked"))[1])
    assert task["result"]["emailLabel"] == "unverifiable" and len(probes) == 5

    db = fresh_db()   # no MX-backed domain anywhere
    search._ddg = lambda q, max_results=8: []
    verify._mx = lambda d: []
    res = find_recruiter(job("x", company="Nowhere Co"), db=db, allow_ai=False, background="thread")
    task = run_task(res["background"]["taskId"], db=db)
    assert task["state"] == "done" and not task["result"]["found"] and "domain" in task["result"]["reason"]

    db = fresh_db()   # a crash inside the task is stored, not raised
    res = find_recruiter(job("x", company="Crash Co"), db=db, allow_ai=False)
    search.resolve_domain = lambda *a, **k: (_ for _ in ()).throw(ValueError("boom"))
    try:
        task = run_task(res["background"]["taskId"], db=db)
    finally:
        import importlib
        importlib.reload(search)
    assert task["state"] == "failed" and "ValueError: boom" in task["error"] and task["result"] is None


def test_people_parsing():
    people = search.parse_people(PEOPLE_RESULTS, "Zenith Robotics Pvt Ltd")
    assert [(p["name"], p["title"]) for p in people] == [("Rohit Bansal", "Software Engineer"),
                                                         ("Ananya Kapoor", "Talent Acquisition Lead")]
    assert people[1]["linkedinUrl"] == "https://www.linkedin.com/in/ananya-kapoor-77" and people[1]["location"] == "Pune"
    assert search.people_queries("Acme") == ['site:linkedin.com/in "Acme" (recruiter OR "talent acquisition" OR HR)']


# --- read-only mode, shape, robustness ---------------------------------------------------------------

def test_persist_false_performs_zero_writes():
    db, eng, rec = _pass2_db()
    contact(db, "Meera", "Joshi", "HR Executive", company="Beta Corp", linkedinEmail="meera@betacorp.com")
    llm._call_groq = lambda m, t: json.dumps({"pick": 1, "reason": "recruiter"})
    before = json.dumps([c.docs for c in db.colls.values()], default=str, sort_keys=True)
    cases = [
        (job("Email: new.person@acmelabs.com"), ["verify"], "job_post"),      # would insert + verify
        (job("Hiring.", company="Beta Corp"), ["verify"], "database"),        # would verify
        (job("Join our React team."), ["verify"], "ai"),                      # would verify the likely address
        (job("Hello.", company="Unknown Startup"), ["search"], None),         # would search
    ]
    for j, what, which in cases:
        res = find_recruiter(j, db=db, persist=False)
        assert_shape(res)
        assert res["pass"] == which, (res["pass"], which)
        assert res["background"] == {"state": "none", "taskId": None, "what": what}, res["background"]
    assert find_recruiter(cases[0][0], db=db, persist=False, allow_background=False)["background"]["what"] == []
    assert find_recruiter(cases[0][0], db=db, persist=False)["contact"]["contactId"] is None
    assert db.writes() == [] and not LAUNCHED
    assert db["hr_finder_tasks"].docs == [] and db["hr_finder_search_cache"].docs == []
    assert before == json.dumps([c.docs for c in db.colls.values()], default=str, sort_keys=True)
    store.clear_caches()
    db.calls.clear()
    find_recruiter(job("Hiring."), db=db, persist=False)                      # indexes are skipped when read-only
    time.sleep(0.05)
    assert db.writes() == []


def test_indexes_created_once():
    db = FakeDB()
    store.clear_caches()
    store.ensure_indexes(db, wait=True)
    store.ensure_indexes(db, wait=True)
    made = [c for c in db.calls if c[1] == "create_index"]
    assert len(made) == 10 and ("company_domains", "create_index") in made
    assert db["company_domains"].unique == [["normalized_company"]]


def test_one_read_round_trip_and_cache():
    db = fresh_db()
    contact(db, "Meera", "Joshi", "HR", email="meera.joshi@acmelabs.com", **VERIFIED)
    r1 = find_recruiter(job("Hiring."), db=db)
    assert [c for c in db.calls] == [("hr_contacts", "aggregate")]             # contacts + domain row + own emails in one
    r2 = find_recruiter(job("Hiring more."), db=db)
    assert len(db.calls) == 1 and r1["contact"] == r2["contact"]               # repeat call: cache, no round trip
    r3 = find_recruiter(job("New person: write to zed.new@acmelabs.com"), db=db, persist=False)
    assert len(db.calls) == 2 and r3["pass"] == "job_post"                     # unseen post address: must ask the database
    own = find_recruiter(job("Mail me@example.org or me.sender@gmail.com"), db=db, persist=False)
    assert own["pass"] == "database" and own["contact"]["email"] == "meera.joshi@acmelabs.com"
    assert r1["timingsMs"]["total"] >= r1["timingsMs"]["pass1"] > 0


def test_result_shape_always_complete_and_never_raises():
    class Broken:
        def __getitem__(self, name):
            raise RuntimeError("mongo is down")
    fresh_db()
    for res in (find_recruiter(job("x"), db=Broken()), find_recruiter(None, db=FakeDB()), find_recruiter(42, db=FakeDB()),
                find_recruiter("https://missing.example/job", db=FakeDB()), find_recruiter({}, db=FakeDB()),
                find_recruiter({"Company": None, "Description": None}, db=FakeDB(), persist=False)):
        assert_shape(res)
        assert res["found"] is False and res["reason"] and res["contact"]["email"] is None
    mongo_client.get_db = lambda: None
    res = find_recruiter(job("x"))
    assert_shape(res)
    assert res["reason"] == "database unavailable"
    db = fresh_db()
    db["jobs"].insert_one(job("Contact: hr@acmelabs.com", ReferenceURL="https://jobs.test/1"))
    res = find_recruiter("https://jobs.test/1", user_id=str(USER), db=db, persist=False)   # ReferenceURL string
    assert_shape(res)
    assert res["found"] and res["contact"]["email"] == "hr@acmelabs.com" and res["company"]["name"] == "Acme Labs"


def test_cli_prints_one_single_line_json():
    db = fresh_db()
    db["jobs"].insert_one(job("Contact Person: Rahul Verma\nrahul.verma@acmelabs.com — résumé please",
                              ReferenceURL="https://jobs.test/42"))
    noisy = store.fetch

    def loud_fetch(*a, **k):
        print("debug noise from a library")       # must end up on stderr
        return noisy(*a, **k)
    store.fetch = loud_fetch
    out, err = io.StringIO(), io.StringIO()
    try:
        with contextlib.redirect_stdout(out), contextlib.redirect_stderr(err):
            code = cli.main(["find", "--job-ref", "https://jobs.test/42", "--user-id", str(USER)])
    finally:
        store.fetch = noisy
    lines = out.getvalue().splitlines()
    assert code == 0 and len(lines) == 1 and lines[-1].startswith("{") and "noise" in err.getvalue()
    res = json.loads(lines[-1])
    assert_shape(res)
    assert res["found"] and res["contact"]["email"] == "rahul.verma@acmelabs.com" and res["background"]["state"] == "queued"
    assert LAUNCHED and LAUNCHED[-1][0] == "process"                       # find returns at once; pass 3 is detached
    task_id = res["background"]["taskId"]
    task = db["hr_finder_tasks"].docs[0]
    assert str(task["_id"]) == task_id and task["userId"] == USER and task["jobRef"] == "https://jobs.test/42"

    out = io.StringIO()
    with contextlib.redirect_stdout(out), contextlib.redirect_stderr(io.StringIO()):
        cli.main(["status", "--id", task_id])
    lines = out.getvalue().splitlines()
    status = json.loads(lines[-1])
    assert len(lines) == 1 and status["state"] == "queued" and status["what"] == ["verify"] and status["result"] is None

    verify._probe = lambda email, mx: (250, "OK")
    out = io.StringIO()
    with contextlib.redirect_stdout(out), contextlib.redirect_stderr(io.StringIO()):
        cli.main(["task", "--id", task_id])                               # the detached runner prints nothing
        assert out.getvalue() == ""
        cli.main(["status", "--id", task_id])
        cli.main(["find", "--company", "Solo Co", "--title", "Dev", "--text", "no contact here", "--no-ai", "--no-persist"])
    lines = out.getvalue().splitlines()
    status, adhoc = json.loads(lines[0]), json.loads(lines[1])
    assert len(lines) == 2 and status["state"] == "done" and status["result"]["emailLabel"] == "verified"
    assert_shape(status["result"])
    assert_shape(adhoc)
    assert adhoc["found"] is False and adhoc["background"]["what"] == ["search"]


# --- Apollo source (stubbed HTTP layer) ---------------------------------------------------------------

APOLLO_KEY = "test-apollo-key-SECRET1234"
APOLLO_PEOPLE = {"people": [
    {"id": "p-eng", "first_name": "Rohit", "last_name_obfuscated": "Ba***l", "title": "Software Engineer", "has_email": True},
    {"id": "p-ta", "first_name": "Ananya", "last_name_obfuscated": "Ka***r", "title": "Talent Acquisition Lead", "has_email": True},
    {"id": "p-hr", "first_name": "Isha", "last_name_obfuscated": "Me***a", "title": "HR Intern", "has_email": False}]}


def apollo_on(routes, cap=None):
    """Enable the Apollo source with a stubbed HTTP layer. routes: endpoint -> (status, json) or callable."""
    os.environ["APPOLO_API_KEY"] = APOLLO_KEY
    if cap is not None:
        os.environ["APOLLO_DAILY_CREDIT_CAP"] = str(cap)

    def http(method, path, params=None, body=None):
        APOLLO_CALLS.append((method, path, dict(params or {})))
        hit = routes.get(path, (404, {"error": "no route"}))
        status, data = hit(params or {}) if callable(hit) else hit
        return status, data, {}
    apollo._http = http


def _match(email="ananya.kapoor@zenithrobotics.in", status="verified", first="Ananya", last="Kapoor"):
    return (200, {"person": {"id": "p-ta", "first_name": first, "last_name": last, "title": "Talent Acquisition Lead",
                             "email": email, "email_status": status,
                             "linkedin_url": "https://www.linkedin.com/in/ananya-kapoor-77"}})


def test_apollo_key_missing_is_skipped_silently():
    db = fresh_db()
    assert apollo.api_key() == "" and not apollo.enabled()
    out = apollo.find_contact(db, "Zenith Robotics", "zenithrobotics.in")
    assert out["tried"] is False and out["skipped"] == "no API key" and out["evidence"] == []
    assert apollo.search_people(db, "zenithrobotics.in") is None and apollo.reveal(db, {"apolloId": "x"}, "z.in") is None
    assert apollo.resolve_company(db, "Zenith Robotics") is None
    err = io.StringIO()
    with contextlib.redirect_stderr(err):
        task, _ = _pass3(db, lambda e, mx: (250, "OK"), llm_answer={"pick": 1, "reason": "ta lead"})
    assert task["state"] == "done" and task["result"]["found"] and "apollo" not in task["result"]["sources"]
    assert APOLLO_CALLS == [] and "Apollo" not in err.getvalue() and db["hr_finder_usage"].docs == []
    status = apollo.check_key(db)
    assert status["keyPresent"] is False and status["ok"] is False and status["keyHint"] is None and APOLLO_CALLS == []
    os.environ["APOLLO_API_KEY"] = APOLLO_KEY           # the correctly spelled name works too
    assert apollo.api_key() == APOLLO_KEY and apollo.mask(APOLLO_KEY) == "...1234"


def test_apollo_search_rank_single_reveal_verified():
    db = fresh_db()
    apollo_on({apollo.EP_PEOPLE: (200, APOLLO_PEOPLE), apollo.EP_MATCH: _match()})
    task, queries = _pass3(db, lambda e, mx: (_ for _ in ()).throw(AssertionError("no SMTP for an Apollo-verified address")))
    res = task["result"]
    assert task["state"] == "done" and task["error"] is None, task
    assert_shape(res)
    assert res["found"] and res["emailLabel"] == "verified" and res["contact"]["email"] == "ananya.kapoor@zenithrobotics.in"
    assert res["contact"]["name"] == "Ananya Kapoor" and res["contact"]["kind"] == "person"
    assert "Apollo: verified" in res["evidence"] and "apollo" in res["sources"] and "smtp" not in res["sources"]
    assert res["domainMatchesCompany"] is True and res["warnings"] == []
    paths = [c[1] for c in APOLLO_CALLS]
    assert paths == [apollo.EP_PEOPLE, apollo.EP_MATCH], paths                     # one search, ONE reveal
    search_params, match_params = APOLLO_CALLS[0][2], APOLLO_CALLS[1][2]
    assert search_params["q_organization_domains_list[]"] == ["zenithrobotics.in"] and search_params["per_page"] <= 10
    assert search_params["person_locations[]"] == ["pune"] and "recruiter" in search_params["person_titles[]"]
    assert match_params["id"] == "p-ta" and match_params["reveal_personal_emails"] == "false"
    assert all("people search" not in q.lower() for q in queries) and len(queries) == 1   # only the domain search; no people web search
    usage = db["hr_finder_usage"].find_one({"_id": apollo._today_id()})
    assert usage["reveals"] == 1 and usage["searches"] == 1
    doc = db["hr_contacts"].docs[0]
    assert doc["contactSource"] == "apollo" and doc["emailLabel"] == "verified" and doc["verifiedAt"] and "APOLLO" in doc["tags"]
    assert C.label_for(doc) == "verified" and doc["companyDomain"] == "zenithrobotics.in"
    cd = db["company_domains"].docs[0]
    assert cd["domain"] == "zenithrobotics.in" and cd["patterns"] == [{"pattern": "{first}.{last}", "count": 1, "verifiedCount": 1}]
    # pass 1 now finds it: no Apollo call, no AI, no background
    APOLLO_CALLS.clear()
    again = find_recruiter(job("We build robots!", company="Zenith Robotics Pvt Ltd"), db=db)
    assert again["found"] and again["pass"] == "database" and again["emailLabel"] == "verified" and APOLLO_CALLS == []
    # 30-day cache: the same search and the same match cost nothing the second time
    assert apollo.search_people(db, "zenithrobotics.in", city="pune")[1]["apolloId"] == "p-ta" and APOLLO_CALLS == []
    assert apollo.reveal(db, {"apolloId": "p-ta"}, "zenithrobotics.in")["email"] and APOLLO_CALLS == []
    # a company that already has a verified contact never costs a credit
    out = apollo.find_contact(db, "Zenith", "zenithrobotics.in", city="pune", has_verified=True)
    assert out["email"] is None and "verified contact" in out["skipped"] and APOLLO_CALLS == []


def test_apollo_status_mapping_and_fallthrough():
    assert [apollo.label_for_status(s) for s in ("verified", "Likely to Engage", "guessed", "extrapolated", "unavailable", None, "bounced")] == \
        ["verified", "likely", "likely", "likely", None, None, None]
    # guessed -> likely; one SMTP probe of that single address confirms it
    db = fresh_db()
    apollo_on({apollo.EP_PEOPLE: (200, APOLLO_PEOPLE), apollo.EP_MATCH: _match(status="guessed")})
    probes = []
    task, _ = _pass3(db, lambda e, mx: (probes.append(e), (250, "OK"))[1])
    res = task["result"]
    assert res["emailLabel"] == "verified" and probes == ["ananya.kapoor@zenithrobotics.in"] and "smtp" in res["sources"]
    # guessed, the server is a catch-all -> stays likely with Apollo's evidence
    db = fresh_db()
    apollo_on({apollo.EP_PEOPLE: (200, APOLLO_PEOPLE), apollo.EP_MATCH: _match(status="extrapolated")})
    task, _ = _pass3(db, lambda e, mx: (_ for _ in ()).throw(AssertionError("no probe")), catch_all=True)
    res = task["result"]
    assert res["found"] and res["emailLabel"] == "likely" and "Apollo: extrapolated" in res["evidence"]
    assert db["hr_contacts"].docs[0]["emailLabel"] == "likely" and C.label_for(db["hr_contacts"].docs[0]) == "likely"
    # unavailable -> no Apollo email; falls through to pattern + SMTP for the revealed person
    db = fresh_db()
    apollo_on({apollo.EP_PEOPLE: (200, APOLLO_PEOPLE),
               apollo.EP_MATCH: (200, {"person": {"id": "p-ta", "first_name": "Ananya", "last_name": "Kapoor",
                                                  "title": "Talent Acquisition Lead", "email": None, "email_status": "unavailable"}})})
    probes = []
    task, _ = _pass3(db, lambda e, mx: (probes.append(e), (250, "OK") if e == "ananya@zenithrobotics.in" else (550, "5.1.1 user unknown"))[1])
    res = task["result"]
    assert res["found"] and res["emailLabel"] == "verified" and res["contact"]["email"] == "ananya@zenithrobotics.in"
    assert probes == ["ananya.kapoor@zenithrobotics.in", "ananya@zenithrobotics.in"]
    assert any("Apollo: no email available" in e for e in res["evidence"]) and {"apollo", "smtp"} <= set(res["sources"])
    assert db["hr_contacts"].docs[0]["contactSource"] == "web_search"


def test_apollo_plan_restricted_403_cached_and_skipped():
    db = fresh_db()
    msg = "The api/v1/mixed_people/api_search API is not included in your Free plan and is not accessible"
    apollo_on({apollo.EP_PEOPLE: (403, {"error": msg, "error_code": "API_INACCESSIBLE"}),
               apollo.EP_PEOPLE_OLD: (403, {"error": msg.replace("api_search", "search")})})
    assert apollo.search_people(db, "zenithrobotics.in") is None
    assert [c[1] for c in APOLLO_CALLS] == [apollo.EP_PEOPLE, apollo.EP_PEOPLE_OLD]          # fell back once, then gave up
    row = db["hr_finder_usage"].find_one({"_id": "apollo:endpoints"})
    assert set(row["blocked"]) == {apollo.EP_PEOPLE, apollo.EP_PEOPLE_OLD} and "Free plan" in row["blocked"][apollo.EP_PEOPLE]["reason"]
    APOLLO_CALLS.clear()
    apollo.reset_state()                                                                      # "another process": memory is gone
    assert apollo.search_people(db, "zenithrobotics.in") is None and APOLLO_CALLS == []       # the database remembers
    # pass 3 goes straight to the web search, and a named target can still be matched by name (people/match works)
    task, _ = _pass3(db, lambda e, mx: (250, "OK"), llm_answer={"pick": 1, "reason": "ta lead"})
    assert task["result"]["found"] and task["result"]["contact"]["name"] == "Ananya Kapoor" and APOLLO_CALLS == []
    assert any("not part of this Apollo plan" in e for e in task["result"]["evidence"])
    # the old endpoint is used when only the new one is blocked
    db = fresh_db()
    apollo_on({apollo.EP_PEOPLE: (403, {"error": msg}), apollo.EP_PEOPLE_OLD: (200, APOLLO_PEOPLE)})
    assert len(apollo.search_people(db, "zenithrobotics.in")) == 3
    db["hr_finder_usage"].update_one({"_id": "apollo:endpoints"},                              # the block expires after a week
                                     {"$set": {f"blocked.{apollo.EP_PEOPLE}.at": C.utcnow() - timedelta(days=8)}})
    apollo.reset_state()
    assert apollo.blocked_reason(db, apollo.EP_PEOPLE) is None


def test_apollo_daily_cap_no_reveal_falls_back():
    db = fresh_db()
    apollo_on({apollo.EP_PEOPLE: (200, APOLLO_PEOPLE), apollo.EP_MATCH: _match()}, cap=2)
    db["hr_finder_usage"].insert_one({"_id": apollo._today_id(), "reveals": 1, "orgLookups": 1, "searches": 4})
    assert apollo.credits_left(db) == 0 and apollo.daily_cap() == 2
    probes = []
    task, queries = _pass3(db, lambda e, mx: (probes.append(e), (250, "OK"))[1], llm_answer={"pick": 1, "reason": "ta lead"})
    res = task["result"]
    assert apollo.EP_MATCH not in [c[1] for c in APOLLO_CALLS]                                # nothing revealed
    assert db["hr_finder_usage"].find_one({"_id": apollo._today_id()})["reveals"] == 1
    assert res["found"] and res["contact"]["name"] == "Ananya Kapoor" and res["emailLabel"] == "verified"   # web search + SMTP
    assert any("credit cap" in e for e in res["evidence"]) and len(queries) == 2 and probes
    assert db["hr_contacts"].docs[0]["contactSource"] == "web_search"
    assert apollo.resolve_company(db, "Zenith Robotics") is None                              # paid lookup: also capped
    os.environ["APOLLO_DAILY_CREDIT_CAP"] = "not a number"
    assert apollo.daily_cap() == 10


def test_apollo_read_only_needs_allow_paid_and_named_target():
    db = fresh_db()
    apollo_on({apollo.EP_PEOPLE: (200, APOLLO_PEOPLE), apollo.EP_MATCH: _match("kavya.menon@acmelabs.com", first="Kavya", last="Menon")})
    out = apollo.find_contact(db, "Acme Labs", "acmelabs.com", persist=False)
    assert out["tried"] is False and out["skipped"] == "read-only call" and APOLLO_CALLS == []
    assert apollo.search_people(db, "acmelabs.com", persist=False) is None and APOLLO_CALLS == []
    # a recruiter named in the post: matched by name + domain, no people search
    target = {"firstName": "Kavya", "lastName": "Menon", "title": "Recruiter"}
    out = apollo.find_contact(db, "Acme Labs", "acmelabs.com", target=target, persist=False, allow_paid=True)
    assert out["email"] == "kavya.menon@acmelabs.com" and out["label"] == "verified"
    assert [c[1] for c in APOLLO_CALLS] == [apollo.EP_MATCH]
    params = APOLLO_CALLS[0][2]
    assert params["first_name"] == "Kavya" and params["last_name"] == "Menon" and params["domain"] == "acmelabs.com" and "id" not in params
    assert db["hr_finder_search_cache"].docs == []                                             # read-only: nothing cached
    assert db["hr_finder_usage"].find_one({"_id": apollo._today_id()})["reveals"] == 1         # the credit is still counted
    # end to end: person named in the post, no pattern known -> pass 3 targets that person through Apollo first
    db = fresh_db()
    apollo_on({apollo.EP_MATCH: _match("neha.gupta@zenithrobotics.in", first="Neha", last="Gupta")})
    search._ddg = lambda q, max_results=8: [{"title": "Zenith Robotics", "url": "https://www.zenithrobotics.in/", "snippet": "x"}]
    verify._mx = lambda d: ["mx.zenith"] if d == "zenithrobotics.in" else []
    res = find_recruiter(job("Recruiter: Neha Gupta\nApply soon.", company="Zenith Robotics"), db=db, allow_ai=False)
    assert not res["found"] and res["contact"]["name"] == "Neha Gupta" and res["background"]["what"] == ["search"]
    done = run_task(res["background"]["taskId"], db=db)["result"]
    assert done["found"] and done["contact"]["email"] == "neha.gupta@zenithrobotics.in" and done["contact"]["name"] == "Neha Gupta"
    assert [c[1] for c in APOLLO_CALLS] == [apollo.EP_MATCH] and APOLLO_CALLS[0][2]["first_name"] == "Neha"
    # matched by name but Apollo answers with somebody else: not our person, no address taken from it
    db2 = fresh_db()
    apollo_on({apollo.EP_MATCH: _match("ananya.kapoor@zenithrobotics.in")})
    got = apollo.reveal(db2, {"firstName": "Neha", "lastName": "Gupta"}, "zenithrobotics.in")
    assert got["email"] is None and got["matched"] is False
    # run_search_now: read-only by default, Apollo only with allow_paid
    db = fresh_db()
    apollo_on({apollo.EP_PEOPLE: (200, APOLLO_PEOPLE), apollo.EP_MATCH: _match()})
    search._ddg = lambda q, max_results=8: [{"title": "Zenith Robotics", "url": "https://www.zenithrobotics.in/", "snippet": "x"}]
    verify._mx = lambda d: ["mx.zenith"] if d == "zenithrobotics.in" else []
    out = tasks.run_search_now(db, job("x", company="Zenith Robotics"))
    assert APOLLO_CALLS == [] and not out["found"]
    out = tasks.run_search_now(db, job("x", company="Zenith Robotics"), allow_paid=True)
    assert out["found"] and out["emailLabel"] == "verified" and len(APOLLO_CALLS) == 2
    assert_shape(out)


def test_apollo_errors_backoff_and_key_never_logged():
    db = fresh_db()
    apollo_on({apollo.EP_PEOPLE: (429, {"error": f"Too many requests for key {APOLLO_KEY}"}),
               apollo.EP_PROFILE: (200, {"id": "u1", "email": "me@example.org", "first_name": "Akash", "api_key": APOLLO_KEY,
                                         "num_credits_remaining": 85, "num_lead_credits_used": 0,
                                         "team": {"name": "x", "current_plan_name": "Free", "token": "t0ken"}})})
    err, out = io.StringIO(), io.StringIO()
    with contextlib.redirect_stderr(err), contextlib.redirect_stdout(out):
        assert apollo.search_people(db, "zenithrobotics.in") is None                       # 429 -> back off
        assert apollo.unavailable_reason(db) == "rate limited (backing off)"
        assert apollo.find_contact(db, "Z", "zenithrobotics.in")["skipped"] == "rate limited (backing off)"
        assert len(APOLLO_CALLS) == 1
        apollo.reset_state()                                                                # another process still waits
        assert apollo.unavailable_reason(db) == "rate limited (backing off)"
        db["hr_finder_usage"].docs[:] = [d for d in db["hr_finder_usage"].docs if d["_id"] != "apollo:state"]
        apollo.reset_state()
        apollo._http = lambda *a, **k: (401, {"error": f"Invalid access credentials {APOLLO_KEY}"}, {})
        assert apollo.search_people(db, "zenithrobotics.in") is None and "401" in apollo.unavailable_reason(db)
        apollo.reset_state()
        apollo._http = lambda *a, **k: (422, {"error": f"bad parameter, key={APOLLO_KEY}"}, {})
        assert apollo.reveal(db, {"apolloId": "x"}, "z.in") is None and apollo.unavailable_reason(db) is None
        apollo._http = lambda *a, **k: (_ for _ in ()).throw(RuntimeError(f"boom {APOLLO_KEY}"))
        assert apollo.reveal(db, {"apolloId": "y"}, "z.in") is None
        apollo_on({apollo.EP_PROFILE: (200, {"id": "u1", "email": "me@example.org", "first_name": "Akash", "api_key": APOLLO_KEY,
                                             "num_credits_remaining": 85, "num_lead_credits_used": 0,
                                             "team": {"name": "x", "current_plan_name": "Free", "token": "t0ken"}})})
        status = apollo.check_key(db)
        code = cli.main(["apollo-check"])
    assert status["ok"] and status["keyPresent"] and status["keyHint"] == "...1234"
    assert status["profile"] == {"num_credits_remaining": 85, "num_lead_credits_used": 0, "team.current_plan_name": "Free"}
    assert status["endpoints"][apollo.EP_PROFILE] == "ok" and status["endpoints"][apollo.EP_MATCH] == "not called yet"
    assert status["dailyCreditCap"] == 10 and set(status["usageToday"]) == {"reveals", "searches", "orgLookups"}
    lines = out.getvalue().splitlines()
    assert code == 0 and len(lines) == 1 and json.loads(lines[0])["ok"] is True
    everything = err.getvalue() + out.getvalue() + json.dumps(status, default=str) + \
        json.dumps([c.docs for c in db.colls.values()], default=str)
    assert "SECRET" not in everything and APOLLO_KEY not in everything and "t0ken" not in everything
    assert "me@example.org" not in out.getvalue() and "rate limited" in err.getvalue()
    sys.path.insert(0, ROOT)
    from mcp_server import recruiter_tools as rt
    assert rt.apollo_status(db)["keyHint"] == "...1234" and APOLLO_KEY not in json.dumps(rt.apollo_status(db), default=str)


def test_apollo_company_lookup_feeds_domain():
    db = fresh_db()
    apollo_on({apollo.EP_ORG_SEARCH: (200, {"organizations": [
        {"id": "o-other", "name": "Zenith Bank", "primary_domain": "zenithbank.com"},
        {"id": "o-1", "name": "Zenith Robotics", "primary_domain": "zenith-bots.io", "estimated_num_employees": 30}]}),
        apollo.EP_PEOPLE: (200, {"people": [{"id": "p-f", "first_name": "Omar", "last_name_obfuscated": "S***h", "title": "Co-Founder & CTO"}]}),
        apollo.EP_MATCH: (200, {"person": {"id": "p-f", "first_name": "Omar", "last_name": "Shah", "title": "Co-Founder & CTO",
                                           "email": "omar@zenith-bots.io", "email_status": "verified"}})})
    verify._mx = lambda d: ["mx"] if d == "zenith-bots.io" else []
    info = {}
    assert search.resolve_domain("Zenith Robotics Pvt Ltd", "zenith robotics", [], None, {}, db, True, info=info) == ("zenith-bots.io", "apollo")
    assert info["orgId"] == "o-1" and info["sources"] == ["derived_domain", "web_search", "apollo"]
    assert "Apollo organization" in info["evidence"][0]
    assert db["hr_finder_usage"].find_one({"_id": apollo._today_id()})["orgLookups"] == 1
    assert search.resolve_domain("Zenith Robotics Pvt Ltd", "zenith robotics", [], None, {}, db, False) == (None, None)   # read-only: no Apollo, cache unused
    # whole pass 3: Apollo domain -> a small company (30 people) may be approached through its founder
    res = find_recruiter(job("We build robots.", company="Zenith Robotics Pvt Ltd"), db=db, allow_ai=False)
    done = run_task(res["background"]["taskId"], db=db)["result"]
    assert done["found"] and done["company"]["domainSource"] == "apollo" and done["contact"]["email"] == "omar@zenith-bots.io"
    cd = db["company_domains"].docs[0]
    assert cd["domain"] == "zenith-bots.io" and cd["domainSource"] == "apollo" and cd["apolloOrgId"] == "o-1" and cd["employees"] == 30
    assert [c[1] for c in APOLLO_CALLS].count(apollo.EP_ORG_SEARCH) == 1                    # the lookup was cached


# --- quality fixes ------------------------------------------------------------------------------------

CODINOVA_HOME = ("<html><head><title>Codinova &#8211; Engineering at scale!</title>"
                 "<meta property='og:site_name' content='Codinova'/></head><body><script>var x='spam'</script>"
                 "<h1>We build software</h1></body></html>")


def test_derived_domain_resolver():
    assert domains.core_tokens("Codinova Technologies Pvt. Ltd.") == ["codinova"]
    cands = domains.candidate_domains("Codinova Technologies")
    assert cands[:4] == ["codinova.com", "codinovatechnologies.com", "codinova.in", "codinovatechnologies.in"]
    assert len(cands) <= 12 and len(set(cands)) == len(cands) and "codinova.co.in" in cands and "codinova.ai" in cands
    assert domains.candidate_domains("ChangeLeaders.in")[0] == "changeleaders.in"
    assert domains.candidate_domains("Zenith Robotics")[:2] == ["zenithrobotics.com", "zenithrobotics.in"]
    assert "zenith.com" in domains.candidate_domains("Zenith Robotics") and domains.candidate_domains("X") == []
    assert "gmail.com" not in domains.candidate_domains("Gmail") and "linkedin.com" not in domains.candidate_domains("LinkedIn")

    db = fresh_db()
    fetched = []
    pages = {"codinova.com": ("codinova.com", CODINOVA_HOME)}

    def fetch(domain):
        fetched.append(domain)
        return pages.get(domain, (None, ""))
    domains._fetch = fetch
    verify._mx = lambda d: ["mx"] if d in ("codinova.com", "codinova.io") else []
    info = {}
    got = search.resolve_domain("Codinova Technologies", "codinova technologies", [], None, {}, db, True, info=info)
    assert got == ("codinova.com", "derived") and sorted(fetched) == ["codinova.com", "codinova.io"]     # only MX-backed ones
    assert info["sources"] == ["derived_domain", "web_search"] and "names the company" in info["evidence"][0] and "codinova.io" in info["evidence"][0]
    # (codinova.io has MX but could not be read -> the answer is flagged as not certain, a search is tried, then it is kept)

    fetched.clear()
    verify._mx = lambda d: ["mx"] if d == "codinova.com" else []
    assert domains.resolve("Codinova Technologies") == ("codinova.com", "homepage of codinova.com names the company (og:site_name 'codinova')", [])
    # the whole pass: the failing live case now ends with a domain (and, with no recruiter profile, no guessed person)
    res = find_recruiter(job("Full stack role.", company="Codinova Technologies"), db=db, allow_ai=False)
    done = run_task(res["background"]["taskId"], db=db)["result"]
    assert done["company"]["domain"] == "codinova.com" and done["company"]["domainSource"] == "derived"
    assert not done["found"] and "recruiter" in done["reason"] and "derived_domain" in done["sources"]
    assert db["company_domains"].docs[0]["domain"] == "codinova.com" and db["company_domains"].docs[0]["domainSource"] == "derived"
    assert find_recruiter(job("Another role.", company="Codinova Technologies"), db=db, persist=False)["company"]["domain"] == "codinova.com"

    # parked / for-sale pages, job boards and pages about someone else are rejected
    ok = domains.confirm
    assert ok("Codinova Technologies", "codinova.com", "codinova.com", "<title>codinova.com is for sale | HugeDomains</title>") is None
    assert ok("Codinova Technologies", "codinova.com", "codinova.com", "<title>Codinova</title><body>Buy this domain today</body>") is None
    assert ok("Codinova Technologies", "codinova.com", "linkedin.com", CODINOVA_HOME) is None            # redirected to a job board
    assert ok("Codinova Technologies", "codinova.com", "codinova.com", "<title>Welcome</title><body>" + "nothing here " * 30 + "</body>") is None
    assert ok("Codinova Technologies", "codinova.com", "codinova.com", "") is None
    assert ok("Codinova Technologies", "codinova.in", "codinova.in",
              "<title>Home</title><body>" + "Codinova builds apps. " * 12 + "</body>") == "homepage of codinova.in mentions the company name in its text"
    # a short distinctive word is not enough: "Acme Labs" needs "acme labs" on the page
    assert ok("Acme Labs", "acme.com", "acme.com", "<title>Acme - anvils and more</title>") is None
    assert ok("Acme Labs", "acmelabs.com", "acmelabs.com", "<title>Acme Labs | Home</title>")
    # two confirmed candidates: the page that shares the job's city wins; the other is reported as a rival
    pages.update({"codinova.io": ("codinova.io", "<title>Codinova travel</title><body>Berlin</body>"),
                  "codinova.com": ("codinova.com", CODINOVA_HOME.replace("We build software", "We build software in Noida"))})
    verify._mx = lambda d: ["mx"] if d in ("codinova.com", "codinova.io") else []
    assert domains.resolve("Codinova Technologies", context=("Noida, UP",))[0] == "codinova.com"
    pages["codinova.com"] = ("codinova.com", CODINOVA_HOME)
    pages["codinova.io"] = ("codinova.io", "<title>Codinova travel</title><body>Offices in Noida</body>")
    d, why, rivals = domains.resolve("Codinova Technologies", context=("Noida, UP",))
    assert d == "codinova.io" and rivals == ["codinova.com"] and "not certain" in why
    # ...and a web search that names one of them settles it
    search._bing = lambda q, max_results=8: [{"title": "Codinova", "url": "https://codinova.com/about", "snippet": "Codinova"}]
    assert search.resolve_domain("Codinova Technologies", "codinova technologies", [], None, {}, db, False,
                                 context=("Noida, UP",)) == ("codinova.com", "search")


def test_web_search_rotation_cache_and_budget():
    db = fresh_db()
    calls = []

    def ddg(q, max_results=8):
        calls.append("duckduckgo")
        raise search.EngineBlocked("DuckDuckGo bot challenge (HTTP 202)")

    def bing(q, max_results=8):
        calls.append("bing")
        return [{"title": "How to get help in Windows", "url": "https://support.microsoft.com/x", "snippet": "filler"},
                {"title": "Acme Labs - Home", "url": "https://acmelabs.io/", "snippet": "Acme Labs builds things"}]

    def tavily(q, max_results=8):
        calls.append("tavily")
        return [{"title": "Priya Sharma - Recruiter - Acme Labs | LinkedIn", "url": "https://www.linkedin.com/in/priya-s", "snippet": "x"}]
    search._ddg, search._bing, search._tavily = ddg, bing, tavily
    err = io.StringIO()
    with contextlib.redirect_stderr(err):
        results, source = search.web_search("Acme Labs official website", db, True, must=["acme"])
    assert source == "bing" and [r["url"] for r in results] == ["https://acmelabs.io/"]      # filler dropped by relevance
    assert calls == ["duckduckgo", "bing"] and "bot challenge" in err.getvalue()
    assert search.web_search("Acme Labs official website", db, True, must=["acme"]) == (results, "cache") and len(calls) == 2
    # DuckDuckGo is now skipped (cooldown); Bing has no LinkedIn profiles -> Tavily, last
    calls.clear()
    people, ev = search.find_people("Acme Labs", "", db, True)
    assert calls == ["bing", "tavily"] and people[0]["name"] == "Priya Sharma" and "tavily" in ev[0]
    # per-run budget: free calls and Tavily calls are capped separately; nothing is searched once it is used up
    calls.clear()
    search.reset_engines()
    search._ddg = lambda q, max_results=8: calls.append("duckduckgo") or []
    search._bing = lambda q, max_results=8: calls.append("bing") or []
    search._tavily = lambda q, max_results=8: calls.append("tavily") or []
    budget = search.Budget(free=3, tavily=1)
    for i in range(4):
        search.web_search(f"query {i}", None, False, budget=budget)
    assert calls == ["duckduckgo", "bing", "tavily", "duckduckgo"] and budget.used == {"duckduckgo": 2, "bing": 1, "tavily": 1}
    assert search.web_search("query 9", None, False, budget=budget) == ([], "none") and len(calls) == 4
    # an engine error is not fatal
    search._ddg = lambda q, max_results=8: (_ for _ in ()).throw(ValueError("html changed"))
    search._bing = bing
    with contextlib.redirect_stderr(io.StringIO()):
        assert search.web_search("Acme Labs careers", None, False, must=["acme"])[1] == "bing"
    assert db.writes() == [("hr_finder_search_cache", "update_one"), ("hr_finder_search_cache", "update_one")]


def test_people_parsing_is_strict():
    rows = [
        # company only in the snippet of somebody else's post: not this company's employee
        {"title": "Nilofar Mirza - Adfluence Hub | LinkedIn", "url": "https://in.linkedin.com/in/nilofar",
         "snippet": "shreya kalla (Adfluence Hub) - hiring for Sandpiper and others"},
        # tagline instead of a role: person kept, role dropped only when it is prose
        {"title": "Ketan Kumar - The Power of Ordinary. We rent everything you need - Sandpiper | LinkedIn",
         "url": "https://in.linkedin.com/in/ketan", "snippet": ""},
        {"title": "Asha Rao - HR Recruiter at Sandpiper | LinkedIn", "url": "https://in.linkedin.com/in/asha", "snippet": "Location: Mumbai"},
        {"title": "Vik Shah - Sandpiper | LinkedIn", "url": "https://in.linkedin.com/in/vik",
         "snippet": "Talent Acquisition Partner · Experience: Sandpiper · Location: Pune"},
        {"title": "Ritu Jain - " + "Senior Talent Acquisition Partner and Champion of Everything " * 2 + "- Sandpiper | LinkedIn",
         "url": "https://in.linkedin.com/in/ritu", "snippet": ""},
        {"title": "Dev Mehta - Recruiter - Other Corp | LinkedIn", "url": "https://in.linkedin.com/in/dev",
         "snippet": "Experience: Other Corp. Previously Sandpiper"},
        {"title": "Sandpiper careers", "url": "https://sandpiper.example/careers", "snippet": "x"},
    ]
    people = search.parse_people(rows, "Sandpiper Pvt Ltd")
    assert [(p["name"], p["title"]) for p in people] == [("Ketan Kumar", ""), ("Asha Rao", "HR Recruiter"),
                                                         ("Vik Shah", "Talent Acquisition Partner"), ("Ritu Jain", "")]
    assert people[1]["location"] == "Mumbai"
    assert [bool(C.role_evidence(p["title"])) for p in people] == [False, True, True, False]
    assert C.role_evidence("Co-Founder & CTO") is None and C.role_evidence("Co-Founder & CTO", True) == "leader"
    assert C.role_evidence("People Operations Manager") == "recruiter" and C.role_evidence("Software Engineer", True) is None


def test_pass3_requires_role_evidence():
    db = fresh_db()
    probes = []
    engineers = [PEOPLE_RESULTS[0], {"title": "Meena Das - The Power of Ordinary - Zenith Robotics | LinkedIn",
                                     "url": "https://www.linkedin.com/in/meena-das", "snippet": "x"}] + \
        [{"title": f"Dev Number{c} - Software Engineer - Zenith Robotics | LinkedIn",
          "url": f"https://www.linkedin.com/in/dev-{c}", "snippet": "x"} for c in "abcde"]

    def ddg(q, max_results=8):
        if "official website" in q:
            return [{"title": "Zenith Robotics", "url": "https://www.zenithrobotics.in/", "snippet": "Robots"}]
        return engineers
    search._ddg = ddg
    verify._mx = lambda d: ["mx.zenith"] if d == "zenithrobotics.in" else []
    verify._probe = lambda e, mx: (probes.append(e), (250, "OK"))[1]
    llm._call_groq = lambda m, t: (_ for _ in ()).throw(AssertionError("no AI when nobody is eligible"))
    res = find_recruiter(job("We build robots.", company="Zenith Robotics Pvt Ltd"), db=db, allow_ai=False)
    done = run_task(res["background"]["taskId"], db=db)["result"]
    assert_shape(done)
    assert not done["found"] and done["contact"]["name"] is None and probes == []            # nobody guessed, no SMTP spent
    assert "none with a recruiting / HR title" in done["reason"] and db["hr_contacts"].docs == []
    assert db["company_domains"].docs[0]["domain"] == "zenithrobotics.in"                    # the domain is still saved
    # a small company (few public profiles): the founder is an acceptable target
    db = fresh_db()
    engineers[:] = [PEOPLE_RESULTS[0], {"title": "Omar Shah - Co-Founder & CTO - Zenith Robotics | LinkedIn",
                                        "url": "https://www.linkedin.com/in/omar-shah", "snippet": "x"}]
    search._ddg = ddg
    verify._mx = lambda d: ["mx.zenith"] if d == "zenithrobotics.in" else []
    verify._probe = lambda e, mx: (250, "OK")
    res = find_recruiter(job("We build robots.", company="Zenith Robotics Pvt Ltd"), db=db, allow_ai=False)
    done = run_task(res["background"]["taskId"], db=db)["result"]
    assert done["found"] and done["contact"]["name"] == "Omar Shah" and "small company" in done["reason"]


def test_real_employer_domains_are_not_blocked():
    from hr_finder import extract as X
    for dom in ("google.com", "apple.com", "github.com", "workday.com", "bloomberg.com"):
        assert not X.is_not_company_domain(dom) and not X.is_free_mail(dom)
    for dom in ("linkedin.com", "in.linkedin.com", "naukri.com", "docs.google.com", "play.google.com", "myworkdayjobs.com", "x.com"):
        assert X.is_not_company_domain(dom)
    assert X.is_free_mail("gmail.com") and not X.is_not_company_domain("gmail.com") and X.NOT_COMPANY_DOMAINS is X.JOB_BOARD_SOCIAL_DOMAINS
    got = extract_post_contact(job("Contact neeti.mehra@google.com or jobs-noreply@linkedin.com", company="Google"))
    assert got["email"] == "neeti.mehra@google.com" and got["onCompanyDomain"]
    assert C.fast_domain("Google", "google", [], None, got) == ("google.com", "job_post", True)
    db = fresh_db()
    verify._mx = lambda d: ["mx"]
    search._ddg = lambda q, max_results=8: [{"title": "GitHub", "url": "https://github.com/about", "snippet": "GitHub"}]
    assert search.resolve_domain("GitHub", "github", [], None, {}, db, False) == ("github.com", "search")


def test_generic_mailbox_kind_warnings_and_preference():
    db = fresh_db()
    res = find_recruiter(job("Send your CV to careers@acmelabs.com"), db=db)
    assert_shape(res)
    assert res["found"] and res["contact"]["kind"] == "mailbox" and res["contact"]["title"] is None and res["contact"]["name"] is None
    assert "shared hiring mailbox" in res["reason"] and res["warnings"] == ["shared hiring mailbox, not a named person"]
    assert res["domainMatchesCompany"] is True and res["sources"] == ["job_post", "database"]
    doc = db["hr_contacts"].docs[0]
    assert doc["job_title"] == "" and doc["firstName"] == "HR"                                 # no synthetic title any more
    old = contact(db, "HR", "Recruiter", "Recruiting / Hiring Team", company="Old Co", email="hr@oldco.com")
    legacy = find_recruiter(job("Hiring.", company="Old Co"), db=db, persist=False)          # a contact stored by the old version
    assert legacy["contact"]["kind"] == "mailbox" and legacy["contact"]["title"] is None and legacy["contact"]["contactId"] == str(old["_id"])
    from hr_finder.extract import is_generic_mailbox
    assert all(is_generic_mailbox(e) for e in ("hr@x.com", "careers@x.com", "jobs@x.com", "recruitment@x.com", "talent@x.com",
                                               "info@x.com", "hr.india@x.com", "careers2@x.com"))
    assert not any(is_generic_mailbox(e) for e in ("harsh@x.com", "hrithik.roshan@x.com", "talia@x.com", "p.jobson@x.com"))

    # a named person with an address: kind person, no mailbox warning
    res = find_recruiter(job("Contact Person: Rahul Verma\nrahul.verma@acmelabs.com"), db=db, persist=False)
    assert res["contact"]["kind"] == "person" and res["warnings"] == [] and res["domainMatchesCompany"] is True
    # free-mail and unrelated domains are flagged
    res = find_recruiter(job("Send resume to anita.hr.acme@gmail.com"), db=db, persist=False)
    assert res["domainMatchesCompany"] is False and any("free-mail" in w for w in res["warnings"]) and res["contact"]["kind"] == "person"
    res = find_recruiter(job("Send resume to recruit@nutriobox.com", company="Sukhna Foods"), db=db, persist=False)
    assert res["domainMatchesCompany"] is False and res["contact"]["kind"] == "mailbox"
    assert any("nutriobox.com does not match the company" in w for w in res["warnings"]) and len(res["warnings"]) == 2
    none = find_recruiter(job("nothing", company="Nobody Inc"), db=db, persist=False, allow_ai=False)
    assert none["domainMatchesCompany"] is None and none["contact"]["kind"] is None and none["warnings"] == []

    # preference: a real recruiter with an address of the same or better label beats the mailbox ...
    db = fresh_db()
    hr = contact(db, "Meera", "Joshi", "Talent Acquisition Partner", linkedinEmail="meera.joshi@acmelabs.com")   # untested, real
    res = find_recruiter(job("Send your CV to careers@acmelabs.com"), db=db)
    assert res["pass"] == "database" and res["contact"]["name"] == "Meera Joshi" and res["contact"]["kind"] == "person"
    assert "preferred over the shared mailbox" in res["reason"] and any("careers@acmelabs.com" in e for e in res["evidence"])
    assert [d["proEmail"] for d in db["hr_contacts"].docs if d.get("contactSource") == "job_post"] == ["careers@acmelabs.com"]
    assert res["background"]["what"] == ["verify"] and db["hr_finder_tasks"].docs[0]["payload"]["email"] == "meera.joshi@acmelabs.com"
    # ... but a guessed personal address (pattern / catch-all) does not: the mailbox printed in the post wins
    for extra in ({"emailLabel": "likely", "verifiedEmail": "kavya.menon@acmelabs.com"},
                  {"verificationStatus": "catch_all", "isCatchAll": True, "verifiedAt": "2026-09-20T10:00:00"}):
        db = fresh_db()
        contact(db, "Kavya", "Menon", "Recruiter", email="kavya.menon@acmelabs.com", **extra)
        res = find_recruiter(job("Send your CV to careers@acmelabs.com"), db=db, persist=False)
        assert res["pass"] == "job_post" and res["contact"]["email"] == "careers@acmelabs.com" and res["contact"]["kind"] == "mailbox"
    # an engineer never replaces the hiring mailbox, a verified recruiter does
    db = fresh_db()
    contact(db, "Dev", "Singh", "Software Engineer", email="dev.singh@acmelabs.com", **VERIFIED)
    assert find_recruiter(job("CV to hr@acmelabs.com"), db=db, persist=False)["contact"]["kind"] == "mailbox"
    contact(db, "Meera", "Joshi", "HR Manager", email="meera.joshi@acmelabs.com", **VERIFIED)
    store.clear_caches()
    res = find_recruiter(job("CV to hr@acmelabs.com"), db=db, persist=False)
    assert res["contact"]["firstName"] == "Meera" and res["emailLabel"] == "verified" and res["background"]["what"] == []


def test_search_domain_must_be_the_company_name():
    db = fresh_db()
    verify._mx = lambda d: ["mx"] if d in ("oneelevate.com", "sandpiperabaco.com", "sandpipercomms.com", "expediagroup.com") else []
    pages = {"oneelevate.com": ("oneelevate.com", "<title>One Elevate | Elevate your hiring</title>"),
             "sandpiperabaco.com": ("sandpiperabaco.com", "<title>Sandpiper Abaco Beach Resort | Bahamas</title>"),
             "sandpipercomms.com": ("sandpipercomms.com", "<title>Sandpiper | Communications</title><meta property='og:site_name' content='Sandpiper'>")}
    domains._fetch = lambda d: pages.get(d, (None, ""))
    hits = {"Nex Elevate Recruitment": ["https://oneelevate.com/"], "Sandpiper": ["https://www.sandpiperabaco.com/", "https://sandpipercomms.com/about"],
            "Expedia": ["https://www.expediagroup.com/home"]}
    search._bing = lambda q, max_results=8: [{"title": q, "url": u, "snippet": q} for name, urls in hits.items() if q.startswith(name) for u in urls]
    rd = lambda name: search.resolve_domain(name, name.lower(), [], None, {}, db, False)  # noqa: E731
    assert rd("Nex Elevate Recruitment") == (None, None)                    # "oneelevate" only contains a word of the name
    assert rd("Sandpiper") == ("sandpipercomms.com", "search")              # not the beach resort: its page is titled "Sandpiper"
    assert rd("Expedia") == ("expediagroup.com", "search")                  # name + a generic word fits without a page check
    assert [domains.label_fits(d, c) for d, c in (("oneelevate.com", "Nex Elevate Recruitment"), ("bridgebase.com", "Bridge - A Padmalaya Company"),
                                                  ("codinova.com", "Codinova Technologies"), ("codinovatechnologies.in", "Codinova Technologies Pvt Ltd"),
                                                  ("acme-labs.co.in", "Acme Labs"))] == [False, False, True, True, True]


def test_tavily_style_profiles_and_second_recruiter():
    rows = [
        {"title": "Diksha Sethi - Full Cycle of Recruitment || Talent Acquisition || Employee Engagement and many more things here - ChangeLeaders.in",
         "url": "https://in.linkedin.com/in/diksha-sethi", "snippet": "# Diksha Sethi Headline: Building ChangeLeaders as one stop place for HR needs! "
         "Current role: HR Business Partner Seniority: Partner, Human Resources Location: Gurugram, Haryana, India Experience: 5 years"},
        {"title": "Pooja Sharma - Associate Consultant Recruitment | MBA in HR Management - ChangeLeaders.in",
         "url": "https://in.linkedin.com/in/pooja-sharma", "snippet": "# Pooja Sharma Associate Consultant Recruitment Gurgaon"},
        {"title": "Manish Rao - Helping Companies to Close Positions Faster", "url": "https://in.linkedin.com/in/manish-rao",
         "snippet": "## Experience - Partner - Talent Solutions at HyrPro HR (Apr 2026 to present) - Team Lead at Changeleaders.in (Jan 2024 to Feb 2026)"},
    ]
    people = search.parse_people(rows, "ChangeLeaders.in")
    assert [(p["name"], p["title"]) for p in people] == [("Diksha Sethi", "HR Business Partner"),
                                                         ("Pooja Sharma", "Associate Consultant Recruitment")]   # the ex-employee is out
    # pass 3: every address of the first recruiter is rejected -> the second recruiter is tried once
    db = fresh_db()
    probes = []

    def ddg(q, max_results=8):
        return [{"title": "ChangeLeaders", "url": "https://changeleaders.in/", "snippet": "ChangeLeaders"}] if "official website" in q else rows
    search._ddg = ddg
    verify._mx = lambda d: ["mx"] if d == "changeleaders.in" else []
    verify._probe = lambda e, mx: (probes.append(e), (250, "OK") if e == "pooja@changeleaders.in" else (550, "5.1.1 no such user"))[1]
    res = find_recruiter(job("Recruiters wanted.", company="ChangeLeaders.in", Location="Gurugram"), db=db, allow_ai=False)
    done = run_task(res["background"]["taskId"], db=db)["result"]
    assert done["found"] and done["emailLabel"] == "verified" and done["contact"]["email"] == "pooja@changeleaders.in"
    assert len(probes) == 6 and probes[0].startswith("diksha") and "second choice" in done["reason"]
    assert any("trying the next recruiter profile" in e for e in done["evidence"])
    assert [d["firstName"] for d in db["hr_contacts"].docs] == ["Pooja"]


class _Resp:
    def __init__(self, status, body=None, headers=None):
        self.status_code, self._body, self.headers = status, body, headers or {}
        self.text = json.dumps(body) if body is not None else ""

    def json(self):
        return self._body


def _groq_session(script, log):
    """script: model -> list of responses (popped in order)."""
    class S:
        def post(self, url, timeout=None, json=None, headers=None):
            log.append(json["model"])
            return script[json["model"]].pop(0)
    return S()


def test_llm_429_quick_retry_then_rotation():
    fresh_db()
    os.environ["GROQ_API_KEY"] = "g" * 40
    ok = _Resp(200, {"choices": [{"message": {"content": '{"pick": 1, "reason": "recruiter"}'}}]})
    saved = (llm._session, llm._save_model_cache, llm._call_groq)
    llm._save_model_cache = lambda: None
    llm._call_groq = REAL_CALL_GROQ
    people = [{"name": "A B", "title": "HR"}]
    try:
        # 404 on the default model (remembered), then 429 with a short Retry-After -> one retry on the same model
        log = []
        script = {"llama-3.1-8b-instant": [_Resp(404, {"error": {"code": "model_not_found"}})],
                  "openai/gpt-oss-20b": [_Resp(429, {"error": "rate"}, {"retry-after": "0.1"}), ok]}
        llm._session = lambda: _groq_session(script, log)
        t0 = time.perf_counter()
        assert llm.pick_person(job("x"), people)["index"] == 0
        assert log == ["llama-3.1-8b-instant", "openai/gpt-oss-20b", "openai/gpt-oss-20b"] and time.perf_counter() - t0 < 1.0
        assert llm.models()[0] == "openai/gpt-oss-20b" and "llama-3.1-8b-instant" not in llm.models()   # probed once, cached
        # 429 with a long Retry-After -> no waiting: rotate to another model that works for this key
        log.clear()
        script = {"openai/gpt-oss-20b": [_Resp(429, {"error": "rate"}, {"retry-after": "7"})], "openai/gpt-oss-120b": [ok]}
        t0 = time.perf_counter()
        assert llm.pick_person(job("x"), people)["index"] == 0
        assert log == ["openai/gpt-oss-20b", "openai/gpt-oss-120b"] and time.perf_counter() - t0 < 0.5
        assert llm.models()[0] == "openai/gpt-oss-120b" and llm.models()[-1] == "openai/gpt-oss-20b"   # rate-limited one goes last
        # every model rate limited -> gives up inside the limit, never raises
        log.clear()
        llm.reset_state()
        script = {m: [_Resp(429, {"error": "rate"}, {"retry-after": "30"})] * 3 for m in llm.models()}
        t0 = time.perf_counter()
        with contextlib.redirect_stderr(io.StringIO()):
            assert llm.pick_person(job("x"), people) is None
        assert len(log) == len(set(log)) == len(llm.models()) >= 3 and time.perf_counter() - t0 < 1.5
        # a second short-Retry-After 429 is not retried again on the same model
        log.clear()
        llm.reset_state()
        script = {m: [_Resp(429, {}, {"retry-after": "0.05"}), _Resp(429, {}, {"retry-after": "0.05"}), ok] for m in llm.models()}
        script["openai/gpt-oss-20b"] = [ok]
        assert llm.pick_person(job("x"), people)["index"] == 0
        assert log == ["llama-3.1-8b-instant", "llama-3.1-8b-instant", "openai/gpt-oss-20b"]
    finally:
        llm._session, llm._save_model_cache, llm._call_groq = saved
        os.environ.pop("GROQ_API_KEY", None)


def test_pass2_skipped_without_people_pattern_or_name():
    db = fresh_db()
    llm._call_groq = lambda m, t: (_ for _ in ()).throw(AssertionError("pass 2 must be skipped"))
    res = find_recruiter(job("We are hiring React developers. Great culture.", company="Unknown Startup"), db=db)
    assert_shape(res)
    assert not res["found"] and res["timingsMs"]["pass2"] == 0 and "ai" not in res["sources"]
    assert res["background"]["state"] == "queued" and res["background"]["what"] == ["search"]     # every miss queues pass 3
    assert find_recruiter({"Company": "", "Description": "no company"}, db=db)["background"]["what"] == []
    # with stored people (no pattern) the call still happens: the AI picks who to look for in pass 3
    calls = []
    contact(db, "Kavya", "Menon", "Recruiter", company="Unknown Startup")
    store.clear_caches()
    llm._call_groq = lambda m, t: (calls.append(1), json.dumps({"pick": 1, "reason": "recruiter"}))[1]
    res = find_recruiter(job("We are hiring React developers.", company="Unknown Startup"), db=db, persist=False)
    assert calls == [1] and "ai" in res["sources"] and res["contact"]["name"] == "Kavya Menon" and not res["found"]
    # a named person in the post is a reason to call, too (the model may prefer a stored recruiter)
    db = fresh_db()
    llm._call_groq = lambda m, t: (calls.append(2), json.dumps({"pick": 1, "reason": "named in post"}))[1]
    res = find_recruiter(job("Recruiter: Neha Gupta\nApply soon.", company="Unknown Startup"), db=db, persist=False)
    assert calls[-1] == 2 and res["contact"]["name"] == "Neha Gupta"


def test_verify_block_detection_and_pattern_support():
    fresh_db()
    probes = []
    verify._mx = lambda d: ["acme-com.mail.protection.outlook.com"]
    verify._probe = lambda e, mx: (probes.append(e), (550, "5.7.1 Service unavailable, Client host [1.2.3.4] blocked using Spamhaus"))[1]
    verify._catch_all = lambda d, mx: verify._probe(f"fakemail_canary_x@{d}", mx)             # the real canary path
    best, attempts = verify.verify_candidates(["a.b@acme.com", "a@acme.com"])
    assert best["label"] == "unverifiable" and best["verificationStatus"] == "unknown" and best["isCatchAll"] is False
    assert best["evidence"] == "mail server refuses checks from this network (Outlook / Microsoft 365)"
    assert probes == ["fakemail_canary_x@acme.com"] and attempts == [] and best["probes"] == 0   # the canary is not a candidate probe
    # the same provider is not probed again in this process
    verify._mx = lambda d: ["other-org.mail.protection.outlook.com"]
    best, _ = verify.verify_candidates(["x.y@other.org"])
    assert best["label"] == "unverifiable" and "not probed again" in best["evidence"] and len(probes) == 1
    verify.reset_state()
    for mx, name in (("eu-smtp-inbound-1.mimecast.com", "Mimecast"), ("mxa-00123.gslb.pphosted.com", "Proofpoint"),
                     ("mx.zoho.in", "Zoho Mail"), ("mx.acme.com", None)):  # Zoho refuses dynamic / residential IPs
        assert verify.provider_of(mx) == name
    # canary answered "no such user" -> the server is honest -> candidates are probed
    verify._mx = lambda d: ["mx.acme.com"]
    verify._probe = lambda e, mx: (probes.append(e), (550, "5.1.1 user unknown") if "canary" in e or e.startswith("a.b") else (250, "OK"))[1]
    probes.clear()
    best, attempts = verify.verify_candidates(["a.b@acme.com", "a@acme.com"])
    assert best["label"] == "verified" and best["email"] == "a@acme.com" and best["probes"] == 2 and len(probes) == 3
    # canary accepted -> catch-all; canary timed out -> unverifiable with its own evidence; neither probes candidates
    verify._probe = lambda e, mx: (250, "OK")
    best, _ = verify.verify_candidates(["a.b@acme.com"])
    assert best["label"] == "unverifiable" and best["isCatchAll"] and best["verificationStatus"] == "catch_all" and best["probes"] == 0
    verify._probe = lambda e, mx: (451, "Connection timed out")
    best, _ = verify.verify_candidates(["a.b@acme.com"])
    assert best["label"] == "unverifiable" and not best["isCatchAll"] and "did not answer" in best["evidence"]
    verify._catch_all = lambda d, mx: (_ for _ in ()).throw(OSError("socket closed"))
    assert verify.verify_candidates(["a.b@acme.com"])[0]["label"] == "unverifiable"

    # unverifiable + a pattern with >= 2 known addresses at the domain -> likely (with evidence); 1 example is not enough
    blocked = {"label": "unverifiable", "email": "kavya.menon@acmelabs.com"}
    two = [{"pattern": "{first}.{last}", "count": 2, "verifiedCount": 0}]
    label, why = verify.pattern_support(blocked, two, "Kavya", "Menon")
    assert label == "likely" and "2 known addresses at acmelabs.com use the pattern {first}.{last}" in why
    assert verify.pattern_support(blocked, [{"pattern": "{first}.{last}", "count": 1, "verifiedCount": 1}], "Kavya", "Menon") == (None, None)
    assert verify.pattern_support(blocked, [{"pattern": "{first}", "count": 5, "verifiedCount": 5}], "Kavya", "Menon") == (None, None)
    assert verify.pattern_support({"label": "verified", "email": "kavya.menon@acmelabs.com"}, two, "Kavya", "Menon") == (None, None)
    # end to end through the verify task (pass 2 built the address; the server blocks this network)
    db, eng, rec = _pass2_db()
    llm._call_groq = lambda m, t: json.dumps({"pick": 1, "reason": "recruiter"})
    res = find_recruiter(job("Join our React team."), db=db)
    assert res["emailLabel"] == "likely" and res["contact"]["email"] == "kavya.menon@acmelabs.com"
    verify.reset_state()
    verify._mx = lambda d: ["acmelabs-com.mail.protection.outlook.com"]
    verify._catch_all = lambda d, mx: (550, "5.7.1 Service unavailable, client host blocked")
    verify._probe = lambda e, mx: (_ for _ in ()).throw(AssertionError("no candidate probe after a blocked canary"))
    done = run_task(res["background"]["taskId"], db=db)["result"]
    assert done["found"] and done["emailLabel"] == "likely" and done["sources"] == ["smtp"]
    assert any("refuses checks from this network" in e for e in done["evidence"]) and any("3 known addresses" in e for e in done["evidence"])
    stored = db["hr_contacts"].find_one({"_id": rec["_id"]})
    assert stored["emailLabel"] == "likely" and stored["proEmail"] == "kavya.menon@acmelabs.com" and C.label_for(stored) == "likely"
    assert not C.needs_verify(stored, "kavya.menon@acmelabs.com")                              # checked: not re-queued for 30 days


# --- regressions --------------------------------------------------------------------------------------

def _named_post_db():
    db = fresh_db()
    db["company_domains"].insert_one({"normalized_company": "acme labs", "domain": "acmelabs.com", "mxOk": True,
                                      "domainSource": "contact", "patterns": [{"pattern": "{first}.{last}", "count": 3, "verifiedCount": 1}]})
    return db


NAMED_POST = "Recruiter: Priya Sharma\nApply soon."


def test_verify_task_replaces_a_rejected_guess_with_the_verified_address():
    # (a) pass 1 stores the pattern guess for a person named in the post; the server rejects it but accepts another
    db = _named_post_db()
    res = find_recruiter(job(NAMED_POST), db=db, allow_ai=False)
    assert res["pass"] == "job_post" and res["emailLabel"] == "likely" and res["contact"]["email"] == "priya.sharma@acmelabs.com"
    probes = []
    verify._probe = lambda e, mx: (probes.append(e), (250, "OK") if e == "priya@acmelabs.com" else (550, "5.1.1 user unknown"))[1]
    done = run_task(res["background"]["taskId"], db=db)["result"]
    assert done["emailLabel"] == "verified" and done["contact"]["email"] == "priya@acmelabs.com"
    stored = db["hr_contacts"].docs[0]
    assert stored["proEmail"] == "priya@acmelabs.com" and stored["verifiedEmail"] == "priya@acmelabs.com"
    assert stored["rejectedEmails"] == ["priya.sharma@acmelabs.com"] and C.doc_emails(stored) == ["priya@acmelabs.com"]
    assert C.label_for(stored) == "verified" and C.label_for(stored, "priya.sharma@acmelabs.com") == "invalid"
    store.clear_caches()
    tasks.clear_recent()
    again = find_recruiter(job(NAMED_POST + "!"), db=db, allow_ai=False)   # next pass 1: the good address, no re-check
    assert again["pass"] == "database" and again["emailLabel"] == "verified" and again["contact"]["email"] == "priya@acmelabs.com"
    assert again["background"]["state"] == "none" and probes == ["priya.sharma@acmelabs.com", "priya@acmelabs.com"]

    # (c) a stored contact whose old proEmail was rejected: the verified address replaces it; the old one stays invalid
    db = _named_post_db()
    old = contact(db, "Priya", "Sharma", "Talent Acquisition", email="p.sharma@acmelabs.com", emailLabel="invalid",
                  verifiedEmail="p.sharma@acmelabs.com", verifiedAt="2026-09-01T10:00:00")
    res = find_recruiter(job(NAMED_POST), db=db, allow_ai=False)
    assert res["contact"]["email"] == "priya.sharma@acmelabs.com" and res["contact"]["contactId"] == str(old["_id"])
    verify._probe = lambda e, mx: (250, "OK")
    assert run_task(res["background"]["taskId"], db=db)["result"]["emailLabel"] == "verified"
    stored = db["hr_contacts"].find_one({"_id": old["_id"]})
    assert stored["proEmail"] == "priya.sharma@acmelabs.com" and C.label_for(stored) == "verified"
    assert C.doc_emails(stored) == ["priya.sharma@acmelabs.com"] and stored["rejectedEmails"] == ["p.sharma@acmelabs.com"]
    assert C.label_for(stored, "p.sharma@acmelabs.com") == "invalid"


def test_verify_task_all_rejected_never_offers_the_guess_again():
    # (b) every candidate is rejected: the stored guess is dropped, so pass 1 does not return it as `likely` again
    db = _named_post_db()
    res = find_recruiter(job(NAMED_POST), db=db, allow_ai=False)
    probes = []
    verify._probe = lambda e, mx: (probes.append(e), (550, "5.1.1 user unknown"))[1]
    done = run_task(res["background"]["taskId"], db=db)["result"]
    assert not done["found"] and done["emailLabel"] == "invalid" and len(probes) == 4
    stored = db["hr_contacts"].docs[0]
    assert stored["proEmail"] == "" and stored["rejectedEmails"] == probes and stored["emailLabel"] == "invalid"
    assert C.doc_emails(stored) == [] and C.label_for(stored) is None and C.rank_contacts([stored]) == []
    store.clear_caches()
    tasks.clear_recent()
    again = find_recruiter(job(NAMED_POST + "!"), db=db, allow_ai=False)
    assert again["contact"]["email"] is None and again["emailLabel"] is None and again["contact"]["name"] == "Priya Sharma"
    assert again["background"]["what"] == ["search"] and len(probes) == 4


def test_shared_pool_is_matched_regardless_of_user_and_deduped_on_email():
    other = ObjectId()
    db = fresh_db()
    # stored by jd_parser (no userId) and verified earlier: used as is, not copied
    db["hr_contacts"].insert_one({"firstName": "HR", "lastName": "Recruiter", "company_name": "Acme Labs",
                                  "normalized_company": "acme labs", "proEmail": "careers@acmelabs.com", **VERIFIED})
    db.calls.clear()
    res = find_recruiter(job("cv to careers@acmelabs.com"), db=db)
    assert res["emailLabel"] == "verified" and res["contact"]["contactId"] == str(db["hr_contacts"].docs[0]["_id"])
    assert len(db["hr_contacts"].docs) == 1 and db.writes() == [] and res["background"]["state"] == "none"
    # another user's contact is in the pool too: pass 1 and the background snapshot see it
    mine = contact(db, "Dev", "Singh", "Software Engineer", email="dev.singh@acmelabs.com")
    theirs = contact(db, "Meera", "Joshi", "Talent Acquisition", email="meera.joshi@acmelabs.com", userId=other, **VERIFIED)
    store.clear_caches()
    res = find_recruiter(job("We are hiring."), db=db)
    assert res["pass"] == "database" and res["contact"]["contactId"] == str(theirs["_id"])
    snap, _ = store.company_snapshot(db, USER, "acme labs")
    assert {d["_id"] for d in snap} == {d["_id"] for d in db["hr_contacts"].docs} and mine["_id"] in {d["_id"] for d in snap}

    # same address in another letter case under another company name: reused, never inserted twice
    db = fresh_db()
    db["hr_contacts"].insert_one({"firstName": "HR", "lastName": "Recruiter", "company_name": "ACME Labs India",
                                  "normalized_company": "acme labs india", "proEmail": "Talent@AcmeLabs.com", "userId": other})
    stored = db["hr_contacts"].docs[0]
    db.calls.clear()
    res = find_recruiter(job("Mail talent@acmelabs.com"), db=db)
    assert res["contact"]["contactId"] == str(stored["_id"]) and len(db["hr_contacts"].docs) == 1
    assert ("hr_contacts", "insert_one") not in db.writes()
    doc = store.new_contact_doc(USER, "Acme Labs", "acme labs", None, "", "TALENT@acmelabs.com", "untested", "job_post", [])
    assert store.insert_contact(db, doc) == stored["_id"] and doc["_id"] == stored["_id"] and len(db["hr_contacts"].docs) == 1


class _MX:
    def __init__(self, preference, exchange):
        self.preference, self.exchange = preference, exchange


def test_mx_lookup_timeout_is_unverifiable_not_invalid():
    import dns.exception
    import dns.resolver
    fresh_db()
    verify._mx = REAL_MX
    verify._probe = lambda e, mx: (250, "OK")
    answers = {}

    def resolve(self, qname, rdtype="A", *a, **k):   # offline stand-in for the DNS query
        got = answers[str(qname).rstrip(".")]
        if isinstance(got, Exception):
            raise got
        return got
    real = dns.resolver.Resolver.resolve
    dns.resolver.Resolver.resolve = resolve
    try:
        answers["slow-dns.example"] = dns.exception.Timeout()
        best, _ = verify.verify_candidates(["a@slow-dns.example"])
        assert best["label"] == "unverifiable" and best["evidence"] == "MX lookup failed", best
        assert not verify.has_mx("slow-dns.example")
        answers["slow-dns.example"] = [_MX(20, "mx2.slow-dns.example."), _MX(10, "mx1.slow-dns.example.")]
        best, _ = verify.verify_candidates(["a@slow-dns.example"])        # the timeout was not remembered
        assert best["label"] == "verified" and best["mxHost"] == "mx1.slow-dns.example"
        answers["broken-ns.example"] = dns.resolver.NoNameservers()
        assert verify.verify_candidates(["a@broken-ns.example"])[0]["label"] == "unverifiable"
        answers["gone.example"] = dns.resolver.NXDOMAIN()
        answers["no-mx.example"] = dns.resolver.NoAnswer()
        for d in ("gone.example", "no-mx.example"):
            best, _ = verify.verify_candidates([f"a@{d}"])
            assert best["label"] == "invalid" and best["smtpStatus"].startswith("No MX") and C.label_for(
                {"proEmail": f"a@{d}", "verificationStatus": best["verificationStatus"], "smtpStatus": best["smtpStatus"]}) == "invalid"
            assert not verify.has_mx(d)
    finally:
        dns.resolver.Resolver.resolve = real


def test_generic_words_are_never_a_person_name():
    from hr_finder.extract import is_plausible_person_name
    from hr_finder.result import contact_view, person_view
    recrew = ("Nice-to-have: experience with travel APIs, WhatsApp Business API, early-stage startup experience. "
              "Contact: Hiring Team. Reach out to Business Development. Posted by Recrew AI")
    for desc in (recrew, "Call WhatsApp Business now", "HR: Talent Acquisition", "Contact person: Sales Team",
                 "Hiring Manager: Operations", "Connect with Marketing", "recruiter - Recrew"):
        p = extract_post_contact(job(desc, company="Recrew AI"))
        assert p["name"] is None and p["firstName"] is None, (desc, p["name"])
    p = extract_post_contact(job("Recruiter: Priya Sharma, mail priya@x.com", company="Recrew AI"))
    assert p["name"] == "Priya Sharma"
    for bad in ("Business", "Hiring", "Team", "HR", "Talent", "Recruitment", "Manager", "Development", "Sales",
                "Business Development", "Priya", "", "recrew ai"):
        assert (bad == "Priya") or not is_plausible_person_name(bad, "Recrew AI"), bad
    assert not is_plausible_person_name("Recrew Smith", "Recrew AI")
    assert is_plausible_person_name("Priya Sharma", "Recrew AI")
    # a bad stored / supplied name does not propagate
    assert contact_view({"firstName": "Business", "lastName": "", "proEmail": "a@b.com"})["name"] is None
    assert person_view({"firstName": "Business", "lastName": ""})["name"] is None
    assert person_view({"firstName": "Priya", "lastName": "Sharma"})["name"] == "Priya Sharma"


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
