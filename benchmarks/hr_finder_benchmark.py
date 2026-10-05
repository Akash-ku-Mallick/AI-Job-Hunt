"""
Benchmark + scorecard for hr_finder against the real jobs in MongoDB.

  python benchmarks/hr_finder_benchmark.py --part A|B|all [--limit N] [--json out.json] [--user-id <oid>]
                                           [--p2-sample 25] [--b-sample 10] [--b-companies "A,B,C"]
                                           [--apollo]   (Part B may spend Apollo calls inside APOLLO_BUDGET)

Safety: the real database is wrapped in a read-only proxy (any write raises). Part B runs pass 3
(hr_finder.tasks._run_search) against an in-memory FakeDB seeded with the company's real contacts.
No e-mail is ever sent. Part B does real homepage fetches, web searches (DuckDuckGo / Bing, Tavily capped) and real
SMTP RCPT probes (capped, sequential, 2 s pause between companies). Apollo is only called with --apollo, inside
APOLLO_BUDGET; endpoints already known to be blocked on the plan are pre-seeded so they are not called again.
"""
import argparse
import collections
import importlib.util
import json
import os
import re
import statistics
import sys
import time
from time import perf_counter

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, ROOT)
os.chdir(ROOT)

import mongo_client  # noqa: E402
from hr_finder import contacts as C  # noqa: E402
from hr_finder import extract as X  # noqa: E402
from hr_finder import find_recruiter  # noqa: E402
from hr_finder import result as R  # noqa: E402
from hr_finder import apollo, search, store, tasks, verify  # noqa: E402

TAVILY_CAP, PROBE_CAP, MAX_PER_COMPANY, PAUSE_S = 12, 40, 4, 2.0
APOLLO_BUDGET = {"search": 1, "match": 1}     # what is left of the task's allowance (3 searches, 1 enrichment)
APOLLO_KNOWN_BLOCKED = (apollo.EP_PEOPLE, apollo.EP_PEOPLE_OLD)   # HTTP 403 "not included in your Free plan" (observed)
BIG_COMPANIES = {"google", "amazon", "microsoft", "tcs", "tata consultancy", "infosys", "wipro", "accenture",
                 "deloitte", "ibm", "cognizant", "hcl", "capgemini", "oracle", "sap", "adobe", "meta", "apple",
                 "flipkart", "paytm", "swiggy", "zomato", "uber", "walmart", "jpmorgan", "goldman", "kpmg", "pwc", "ey"}


# ----------------------------------------------------------------------------- safety
class _ROColl:
    READ = {"find", "find_one", "count_documents", "distinct", "estimated_document_count"}

    def __init__(self, c):
        self._c = c

    def aggregate(self, pipeline, *a, **k):
        if any(set(stage) & {"$out", "$merge"} for stage in pipeline):
            raise RuntimeError("benchmark: write stage blocked")
        return self._c.aggregate(pipeline, *a, **k)

    def __getattr__(self, name):
        if name in self.READ:
            return getattr(self._c, name)
        raise RuntimeError(f"benchmark: write/unknown op '{name}' blocked on the real database")


class ReadOnlyDB:
    def __init__(self, db):
        self._db = db

    def __getitem__(self, name):
        return _ROColl(self._db[name])

    def __getattr__(self, name):
        return self[name]


# ----------------------------------------------------------------------------- helpers
def mask_email(e):
    if not e or "@" not in e:
        return e or ""
    local, dom = e.split("@", 1)
    return f"{local[:1]}***@{dom}"


def mask_name(n):
    parts = (n or "").split()
    return " ".join([parts[0]] + [p[:1] + "." for p in parts[1:]]) if parts else ""


def pct(a, b):
    return round(100.0 * a / b, 1) if b else 0.0


def stats(xs):
    xs = sorted(x for x in xs if x is not None)
    if not xs:
        return {"n": 0, "median": None, "p95": None, "max": None}
    p95 = xs[min(len(xs) - 1, int(round(0.95 * (len(xs) - 1))))]
    return {"n": len(xs), "median": round(statistics.median(xs), 1), "p95": round(p95, 1), "max": round(xs[-1], 1)}


def job_source(j):
    s = (j.get("Source") or j.get("source") or "").strip().lower()
    for k in ("linkedin", "indeed", "naukri", "hirist"):
        if k in s:
            return k
    u = (j.get("ReferenceURL") or "").lower()
    for k in ("linkedin", "indeed", "naukri", "hirist"):
        if k in u:
            return k
    return "other"


def primary_user(db):
    c = collections.Counter(j.get("userId") for j in db["jobs"].find({}, {"userId": 1}) if j.get("userId"))
    return c.most_common(1)[0][0]


TITLE_CLASSES = [
    ("recruiter/HR", re.compile(r"recruit|talent|\bhr\b|human res|people (?:partner|ops|operations|culture)|"
                                 r"staffing|sourc|headhunt|acquisition|hiring", re.I)),
    ("engineer", re.compile(r"engineer|developer|programmer|architect|devops|\bsde\b|qa\b|tester|scientist|"
                            r"analyst|designer|consultant", re.I)),
    ("manager", re.compile(r"manager|director|head|lead|vp\b|vice president|founder|ceo|cto|coo|president|owner|"
                           r"partner|principal", re.I)),
]


def title_class(title):
    t = title or ""
    if not t.strip():
        return "unknown"
    for name, rx in TITLE_CLASSES:
        if rx.search(t):
            return name
    return "unknown"


def tokens(name):
    stop = {"pvt", "ltd", "private", "limited", "inc", "llc", "technologies", "technology", "solutions", "services",
            "india", "software", "systems", "global", "group", "the", "and", "labs", "corp", "company", "co"}
    return [t for t in re.split(r"[^a-z0-9]+", (name or "").lower()) if len(t) >= 3 and t not in stop]


def domain_class(email, company):
    """company | free-mail | job-board | unrelated | none  (independent of hr_finder's own check)."""
    dom = X.email_domain(email)
    if not dom:
        return "none"
    if X.is_free_mail(dom):
        return "free-mail"
    label = X.domain_label(dom)
    toks = tokens(company)
    squashed = "".join(toks) or X.squash(company)
    if label and (label == X.squash(company) or label == squashed or
                  (len(label) >= 3 and (label in squashed or squashed.startswith(label)))
                  or any(t in label or (len(label) >= 4 and label in t) for t in toks)):
        return "company"
    if X.is_not_company_domain(dom):
        return "job-board"
    initials = "".join(t[0] for t in re.split(r"[^a-z0-9]+", (company or "").lower()) if t)
    if len(initials) >= 2 and label == initials:
        return "company"
    return "unrelated"


def company_match(job_norm, contact_norm):
    if not contact_norm:
        return "unknown"
    if contact_norm == job_norm:
        return "exact"
    a, b = set(job_norm.split()), set(contact_norm.split())
    if job_norm in contact_norm or contact_norm in job_norm:
        return "substring"
    if a & b:
        return "partial-tokens"
    return "mismatch"


# independent ground-truth regexes (deliberately not reusing hr_finder.extract.find_emails)
GT_EMAIL = re.compile(r"[A-Za-z0-9._%+-]+@[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)+")
GT_BAD_LOCAL = re.compile(r"^(no-?reply|donotreply|do-not-reply|unsubscribe|privacy|support|abuse)$", re.I)
GT_BAD_DOM = re.compile(r"(linkedin|naukri|indeed|hirist|glassdoor|example|sentry|w3\.org)", re.I)
GT_NAME = re.compile(r"(?:recruiter|hr(?: manager| contact| name)?|hiring manager|contact(?: person| name)?|posted by|"
                     r"reach out to)\s*[:\-]?\s*(?:Mr\.?|Ms\.?|Mrs\.?)?\s*([A-Z][a-z]{2,}(?: [A-Z][a-z]{2,}){1,2})")


def ground_truth(job):
    text = (job.get("Description") or "") + "\n" + (job.get("ContactEmail") or "")
    emails = []
    for m in GT_EMAIL.findall(text):
        e = m.strip(".,;:-").lower()
        loc, _, dom = e.partition("@")
        if GT_BAD_LOCAL.match(loc) or GT_BAD_DOM.search(dom) or e.endswith((".png", ".jpg", ".gif")) or e in emails:
            continue
        emails.append(e)
    names = []
    for m in GT_NAME.findall(job.get("Description") or ""):
        if not re.search(r"(?i)team|manager|resources|acquisition|details|email|phone", m) and m not in names:
            names.append(m)
    return {"emails": emails, "names": names}


# ----------------------------------------------------------------------------- Part A
LLM_LOG = []

def run_part_a(db, jobs, uid, p2_sample):
    ro = ReadOnlyDB(db)
    rows = []
    for i, job in enumerate(jobs):
        r = find_recruiter(job, uid, allow_ai=False, allow_background=True, persist=False, db=ro)
        rows.append({"job": job, "src": job_source(job), "r": r, "cold": i == 0})
    # pass 2 on up to p2_sample jobs without an email, round-robin across sources
    pool = collections.defaultdict(list)
    for row in rows:
        if not (row["r"]["found"] and row["r"]["contact"]["email"]):
            pool[row["src"]].append(row)
    picked, srcs = [], sorted(pool)
    while len(picked) < p2_sample and any(pool.values()):
        for s in srcs:
            if pool[s] and len(picked) < p2_sample:
                picked.append(pool[s].pop(0))
    from hr_finder import llm
    llm_log = []
    orig_call = llm._call_groq

    def call(messages, timeout):
        t = perf_counter()
        try:
            out = orig_call(messages, timeout)
            llm_log.append({"ok": True, "ms": round((perf_counter() - t) * 1000), "models": llm.models()})
            return out
        except Exception as e:  # noqa: BLE001
            llm_log.append({"ok": False, "ms": round((perf_counter() - t) * 1000), "err": str(e)[:100], "models": llm.models()})
            raise

    llm._call_groq = call
    for row in picked:
        r2 = find_recruiter(row["job"], uid, allow_ai=True, allow_background=True, persist=False, db=ro)
        row["r2"] = r2
        time.sleep(0.4)
    llm._call_groq = orig_call
    LLM_LOG[:] = llm_log
    # quality + ground truth
    for row in rows:
        quality(row, ro)
    return rows


def contact_company_norm(ro, r, job_norm):
    cid = r["contact"].get("contactId")
    if not cid:
        return job_norm, "created from post/AI (no stored company)"
    doc = ro["hr_contacts"].find_one({"_id": store.to_oid(cid)}, {"normalized_company": 1, "company_name": 1})
    if not doc:
        return None, "contact doc missing"
    n = doc.get("normalized_company") or mongo_client.normalize_company_name(doc.get("company_name") or "")
    return n, doc.get("company_name") or ""


def quality(row, ro):
    job = row["job"]
    gt = ground_truth(job)
    row["gt"] = gt
    for key, r in (("q", row["r"]), ("q2", row.get("r2"))):
        if not r or not (r["found"] and r["contact"]["email"]):
            continue
        company = r["company"]["name"] or ""
        email = r["contact"]["email"]
        cn, cname = contact_company_norm(ro, r, r["company"]["normalized"] or "")
        flags = []
        dc = domain_class(email, company)
        if dc in ("free-mail", "job-board", "unrelated"):
            flags.append(f"email domain {dc}")
        tc = title_class(r["contact"]["title"])
        if tc == "engineer":
            flags.append("title looks like an engineer, not recruiting")
        elif tc == "manager":
            flags.append("title is manager-like")
        cm = company_match(r["company"]["normalized"] or "", cn)
        if cm in ("substring", "partial-tokens", "mismatch"):
            flags.append(f"contact company '{cname}' vs job company ({cm})")
        if not r["contact"]["name"]:
            flags.append("no person name (generic mailbox)")
        row.setdefault("kinds", {})[key] = r["contact"].get("kind")
        row[key] = {"domainClass": dc, "titleClass": tc, "companyMatch": cm, "flags": flags,
                    "contactCompany": cname}
    # ground-truth recall (pass-1 result only)
    r = row["r"]
    got = (r["contact"]["email"] or "").lower() if r["found"] else ""
    if gt["emails"]:
        row["gtEmail"] = "hit" if got in gt["emails"] else ("other-email" if got else "miss")
    if gt["names"]:
        n = (r["contact"]["name"] or "").lower()
        row["gtName"] = "hit" if n and any(g.lower().split()[0] == n.split()[0] for g in gt["names"]) else "miss"


def summarize_a(rows):
    def block(rs):
        n = len(rs)
        found = [x for x in rs if x["r"]["found"] and x["r"]["contact"]["email"]]
        out = {"n": n, "found": len(found), "foundPct": pct(len(found), n),
               "pass": dict(collections.Counter((x["r"]["pass"] or "none") for x in rs)),
               "labels": dict(collections.Counter(x["r"]["emailLabel"] or "none" for x in rs)),
               "wouldQueue": sum(1 for x in rs if x["r"]["background"]["what"]),
               "wouldQueueWhat": dict(collections.Counter(",".join(x["r"]["background"]["what"]) for x in rs if x["r"]["background"]["what"])),
               "pass1Ms": stats([x["r"]["timingsMs"]["pass1"] for x in rs if not x["cold"]]),
               "totalMs": stats([x["r"]["timingsMs"]["total"] for x in rs if not x["cold"]])}
        return out

    res = {"overall": block(rows), "bySource": {}}
    for s in sorted({x["src"] for x in rows}):
        res["bySource"][s] = block([x for x in rows if x["src"] == s])
    cold = next((x for x in rows if x["cold"]), None)
    res["coldFirstCall"] = cold["r"]["timingsMs"] if cold else None
    p2 = [x for x in rows if "r2" in x]
    f2 = [x for x in p2 if x["r2"]["found"] and x["r2"]["contact"]["email"]]
    res["pass2"] = {"n": len(p2), "found": len(f2), "foundPct": pct(len(f2), len(p2)),
                    "bySource": dict(collections.Counter(x["src"] for x in p2)),
                    "foundBySource": dict(collections.Counter(x["src"] for x in f2)),
                    "pass2Ms": stats([x["r2"]["timingsMs"]["pass2"] for x in p2 if x["r2"]["timingsMs"]["pass2"]]),
                    "totalMs": stats([x["r2"]["timingsMs"]["total"] for x in p2]),
                    "within800Pct": pct(sum(1 for x in p2 if 0 < x["r2"]["timingsMs"]["pass2"] <= 800), len(p2)),
                    "noAiCall": sum(1 for x in p2 if not x["r2"]["timingsMs"]["pass2"]),
                    "reasons": dict(collections.Counter((x["r2"]["reason"] or "")[:90] for x in p2 if not x["r2"]["found"])),
                    "errors": [x["r2"]["reason"] for x in p2 if (x["r2"]["reason"] or "").startswith("lookup failed")],
                    "llmCalls": len(LLM_LOG), "llmOk": sum(1 for l in LLM_LOG if l["ok"]),
                    "llmErrors": dict(collections.Counter(l.get("err", "")[:60] for l in LLM_LOG if not l["ok"])),
                    "llmLatencyOkMs": stats([l["ms"] for l in LLM_LOG if l["ok"]]),
                    "llmModelsAvailable": LLM_LOG[-1]["models"] if LLM_LOG else None}
    qrows = [(x, x["q"]) for x in rows if "q" in x] + [(x, x["q2"]) for x in p2 if "q2" in x]
    res["quality"] = {"contacts": len(qrows),
                      "domainClass": dict(collections.Counter(q["domainClass"] for _, q in qrows)),
                      "titleClass": dict(collections.Counter(q["titleClass"] for _, q in qrows)),
                      "companyMatch": dict(collections.Counter(q["companyMatch"] for _, q in qrows)),
                      "flagged": sum(1 for _, q in qrows if q["flags"]),
                      "kind": dict(collections.Counter((x["r"]["contact"].get("kind") or "none") for x in rows if "q" in x)),
                      "syntheticTitle": sum(1 for x in rows if "q" in x and (x["r"]["contact"]["title"] or "") == "Recruiting / Hiring Team"),
                      "withWarnings": sum(1 for x in rows if "q" in x and x["r"].get("warnings")),
                      "domainMatchesCompany": dict(collections.Counter(str(x["r"].get("domainMatchesCompany")) for x in rows if "q" in x))}
    gte = [x for x in rows if "gtEmail" in x]
    gtn = [x for x in rows if "gtName" in x]
    res["groundTruth"] = {"jobsWithEmail": len(gte), "emailHit": sum(1 for x in gte if x["gtEmail"] == "hit"),
                          "emailOther": sum(1 for x in gte if x["gtEmail"] == "other-email"),
                          "emailMiss": sum(1 for x in gte if x["gtEmail"] == "miss"),
                          "jobsWithName": len(gtn), "nameHit": sum(1 for x in gtn if x["gtName"] == "hit"),
                          "misses": [{"title": x["job"].get("Title"), "company": x["job"].get("Company"), "src": x["src"],
                                      "gtEmails": [mask_email(e) for e in x["gt"]["emails"]], "gtNames": [mask_name(n) for n in x["gt"]["names"]],
                                      "returned": mask_email(x["r"]["contact"]["email"] or ""), "returnedName": mask_name(x["r"]["contact"]["name"] or ""),
                                      "result": x.get("gtEmail") or x.get("gtName")}
                                     for x in rows if x.get("gtEmail") in ("miss", "other-email") or x.get("gtName") == "miss"]}
    sus = []
    res["quality"]["genericMailboxOnly"] = sum(1 for _, q in qrows if q["flags"] == ["no person name (generic mailbox)"])
    for x, q in qrows:
        if q["flags"] and q["flags"] != ["no person name (generic mailbox)"]:
            r = x["r2"] if q is x.get("q2") and "r2" in x else x["r"]
            sus.append({"title": x["job"].get("Title"), "company": x["job"].get("Company"), "src": x["src"], "pass": r["pass"],
                        "name": mask_name(r["contact"]["name"] or ""), "contactTitle": r["contact"]["title"],
                        "email": mask_email(r["contact"]["email"]), "label": r["emailLabel"], "flags": q["flags"]})
    sus.sort(key=lambda s: -len(s["flags"]))
    res["suspicious"] = sus
    return res


# ----------------------------------------------------------------------------- scoring
LABEL_CREDIT = {"verified": 1.0, "untested": 0.5, "likely": 0.5, "unverifiable": 0.3, "invalid": 0.0}
DOMAIN_CREDIT = {"company": 1.0, "free-mail": 0.5, "unrelated": 0.2, "job-board": 0.0, "none": 0.0}
TITLE_CREDIT = {"recruiter/HR": 1.0, "manager": 0.6, "unknown": 0.5, "engineer": 0.2}
COMPANY_CREDIT = {"exact": 1.0, "unknown": 0.7, "partial-tokens": 0.4, "substring": 0.3, "mismatch": 0.0}


def score(rows, s_overall_p2):
    """
    Coverage 30 + correctness 30 + email trust 25 + speed 15 (end-to-end: a job with no contact earns 0 on the first three).
      coverage    = 30 * effective found rate; effective = pass-1 found + (pass-2 found rate) * the rest (extrapolated from the sample)
      correctness = 30 * sum(company credit x title credit) / n   (company: exact 1, unknown .7, partial .4, substring .3, mismatch 0;
                                                                    title: recruiter/HR 1, manager .6, unknown .5, engineer .2)
      trust       = 25 * sum(label credit x domain credit) / n    (label: verified 1, untested/likely .5, unverifiable .3, invalid 0;
                                                                    domain: company 1, free-mail .5, unrelated .2, job-board 0)
      speed       = 7.5 * min(1, 100ms / pass-1 p95) + 7.5 * min(1, 800ms / pass-2 median)
    Pass-2 finds are credited at the mean credit of the pass-1 finds of the same group.
    """
    p2rate = (s_overall_p2["found"] / s_overall_p2["n"]) if s_overall_p2["n"] else 0.0
    p2med = s_overall_p2["pass2Ms"]["median"]

    def one(rs):
        n = len(rs)
        if not n:
            return None
        found = [x for x in rs if "q" in x]
        p1 = len(found)
        cov = 30 * (p1 + p2rate * (n - p1)) / n
        cc = [COMPANY_CREDIT[x["q"]["companyMatch"]] * TITLE_CREDIT[x["q"]["titleClass"]] for x in found]
        tc = [LABEL_CREDIT.get(x["r"]["emailLabel"] or "", 0) * DOMAIN_CREDIT[x["q"]["domainClass"]] for x in found]
        corr = 30 * (sum(cc) + (statistics.mean(cc) if cc else 0) * p2rate * (n - p1)) / n
        trust = 25 * (sum(tc) + (statistics.mean(tc) if tc else 0) * p2rate * (n - p1)) / n
        t1 = stats([x["r"]["timingsMs"]["pass1"] for x in rs if not x["cold"]])["p95"]
        sp1 = 7.5 * min(1.0, 100.0 / t1) if t1 else 7.5
        # no AI call needed on the whole sample (pass 2 skipped) -> the pass costs 0 ms -> full marks
        sp2 = 7.5 * min(1.0, 800.0 / p2med) if p2med else (7.5 if s_overall_p2["n"] else 0.0)
        return {"coverage": round(cov, 1), "correctness": round(corr, 1), "trust": round(trust, 1),
                "speed": round(sp1 + sp2, 1), "total": round(cov + corr + trust + sp1 + sp2, 1)}

    out = {"overall": one(rows)}
    for s in sorted({x["src"] for x in rows}):
        out[s] = one([x for x in rows if x["src"] == s])
    return out


# ----------------------------------------------------------------------------- Part B
class Budget:
    def __init__(self):
        self.tavily = 0
        self.probes = 0
        self.ddg = 0
        self.probe_log = []   # per probe: dict
        self.catchall = 0
        self.bing = 0
        self.apollo = {"profile": 0, "search": 0, "match": 0, "denied": 0}


def install_budget(b, use_apollo=False):
    orig_ddg, orig_tav, orig_bing = search._ddg, search._tavily, search._bing
    orig_probe = verify._probe
    orig_http = apollo._http

    def ddg(q, max_results=8):
        b.ddg += 1
        return orig_ddg(q, max_results)

    def bing(q, max_results=8):
        b.bing += 1
        return orig_bing(q, max_results)

    def http(method, path, params=None, body=None):
        kind = "match" if path == apollo.EP_MATCH else ("profile" if path == apollo.EP_PROFILE else "search")
        if not use_apollo or b.apollo[kind] >= APOLLO_BUDGET.get(kind, 0):
            b.apollo["denied"] += 1
            raise RuntimeError("benchmark: Apollo budget used up")
        b.apollo[kind] += 1
        return orig_http(method, path, params, body)

    def tav(q, max_results=8):
        if b.tavily >= TAVILY_CAP:
            return []
        b.tavily += 1
        return orig_tav(q, max_results)

    def probe(email, mx):
        if b.probes >= PROBE_CAP:
            raise RuntimeError("probe cap reached")
        b.probes += 1
        if email.startswith("fakemail_canary_"):
            b.catchall += 1
        t = perf_counter()
        try:
            code, msg = orig_probe(email, mx)
        except Exception as e:  # noqa: BLE001
            b.probe_log.append({"domain": X.email_domain(email), "mx": mx, "code": 0, "msg": f"exception {e}"[:100], "kind": "error",
                                "ms": round((perf_counter() - t) * 1000)})
            raise
        b.probe_log.append({"domain": X.email_domain(email), "mx": mx, "code": code, "msg": str(msg)[:100],
                            "kind": C.classify_smtp(code, msg), "ms": round((perf_counter() - t) * 1000)})
        return code, msg

    search._ddg, search._bing, search._tavily, verify._probe, apollo._http = ddg, bing, tav, probe, http
    if not use_apollo:
        apollo.api_key = lambda: ""       # the source is skipped entirely


def load_fake_db():
    spec = importlib.util.spec_from_file_location("fake_mongo", os.path.join(ROOT, "tests", "fake_mongo.py"))
    m = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(m)
    return m.FakeDB()


def pick_b_jobs(ro, jobs, uid, n, companies=()):
    """Jobs where pass 1 + pass 2 find nothing; distinct mid-size companies; round-robin over sources.
    `companies`: use exactly these companies (in this order) instead."""
    if companies:
        picked = []
        for name in companies:
            job = next((j for j in jobs if (j.get("Company") or "").strip().lower() == name.strip().lower()), None)
            if job is None:
                print(f"[B] company not found among the user's jobs: {name}", file=sys.stderr)
                continue
            picked.append((job, find_recruiter(job, uid, allow_ai=True, allow_background=False, persist=False, db=ro)))
            time.sleep(0.4)
        return picked
    pool = collections.defaultdict(list)
    seen = set()
    for job in jobs:
        comp = (job.get("Company") or "").strip()
        norm = mongo_client.normalize_company_name(comp)
        if not comp or norm in seen or any(b in norm for b in BIG_COMPANIES):
            continue
        r = find_recruiter(job, uid, allow_ai=False, allow_background=False, persist=False, db=ro)
        if r["found"] and r["contact"]["email"]:
            continue
        seen.add(norm)
        pool[job_source(job)].append((job, r))
    picked, srcs = [], sorted(pool)
    while len(picked) < n and any(pool.values()):
        for s in srcs:
            while pool[s] and len(picked) < n:
                job, r = pool[s].pop(0)
                r2 = find_recruiter(job, uid, allow_ai=True, allow_background=False, persist=False, db=ro)
                time.sleep(0.4)
                if r2["found"] and r2["contact"]["email"]:
                    continue
                picked.append((job, r2))
                break
    return picked


def plausibility(person, company, people, res=None):
    """Judge the chosen person from the search evidence only."""
    if not person or not person.get("name"):
        return "n/a", "no person chosen"
    if res and any(str(e).startswith("Apollo: ") and "no email" not in e and "plan" not in e for e in res.get("evidence") or []):
        return "plausible", "Apollo matched this person at the company's domain"
    toks = tokens(company)
    ent = next((p for p in people if p.get("name") == person.get("name")), None)
    if ent is None:
        return "doubtful", "person came from stored contacts / post, not from this search"
    title = ent.get("title") or ""
    tc = title_class(title)
    in_title = any(t in title.lower() for t in toks)
    if tc == "recruiter/HR" and (in_title or not title):
        return "plausible", f"public profile title '{title[:50]}' is recruiting/HR"
    if tc == "recruiter/HR":
        return "plausible", f"HR-like title '{title[:50]}'; company token matched in profile text"
    if tc in ("engineer",):
        return "wrong", f"title '{title[:50]}' is not a recruiter"
    return "doubtful", f"title '{title[:50]}' ({tc}) is not clearly HR"


def run_part_b(db, jobs, uid, n, companies=(), use_apollo=False):
    ro = ReadOnlyDB(db)
    budget = Budget()
    install_budget(budget, use_apollo)
    picks = pick_b_jobs(ro, jobs, uid, n, companies)
    captured = {}
    orig_fp, orig_vc = search.find_people, verify.verify_candidates

    def fp(company, city, dbx=None, persist=True, budget=None):
        out = orig_fp(company, city, dbx, persist, budget)
        captured["people"], captured["evidence"] = out[0], out[1]
        return out

    def vc(emails):
        out = orig_vc(emails)
        captured["emails"], captured["attempts"] = list(emails), out[1]
        captured["best"] = out[0]
        return out

    search.find_people, verify.verify_candidates = fp, vc
    results = []
    for k, (job, r2) in enumerate(picks):
        comp = (job.get("Company") or "").strip()
        norm = mongo_client.normalize_company_name(comp)
        fake = load_fake_db()
        for d in ro["hr_contacts"].find({"normalized_company": norm}):
            fake["hr_contacts"].insert_one(d)
        cd = ro["company_domains"].find_one({"normalized_company": norm})
        if cd:
            fake["company_domains"].insert_one(cd)
        if use_apollo:  # endpoints already seen to be plan-restricted: remembered, so they are not called again
            fake["hr_finder_usage"].insert_one({"_id": "apollo:endpoints", "blocked": {
                ep: {"at": C.utcnow(), "reason": "not included in the Free plan (seen earlier)"} for ep in APOLLO_KNOWN_BLOCKED}})
        apollo.reset_state()
        fake.calls.clear()
        captured.clear()
        store.clear_caches()
        c = r2["contact"]
        person = None
        if c.get("firstName") and c.get("name") and len(c["name"].split()) > 1:
            person = {"firstName": c["firstName"], "lastName": c["name"].split(" ", 1)[1], "title": c.get("title"),
                      "linkedinUrl": c.get("linkedinUrl"), "contactId": c.get("contactId")}
        task = {"_id": f"bench{k}", "userId": uid, "normalizedCompany": norm, "company": comp,
                "payload": {"job": tasks.job_snapshot(job), "person": person, "reason": r2.get("reason"),
                            "allowPaid": bool(use_apollo)}}
        t0 = perf_counter()
        err, res = None, None
        pb0, ca0 = budget.probes, budget.catchall
        tv0, dd0, bg0 = budget.tavily, budget.ddg, budget.bing
        ap0 = dict(budget.apollo)
        try:
            res = R.finalize(tasks._run_search(fake, task, apollo_persist=bool(use_apollo)))
        except Exception as e:  # noqa: BLE001
            err = f"{type(e).__name__}: {e}"[:200]
        dt = perf_counter() - t0
        people = captured.get("people") or []
        verdict, why = plausibility((res or {}).get("contact") or {}, comp, people, res)
        row = {"title": job.get("Title"), "company": comp, "src": job_source(job),
               "domain": (res or {}).get("company", {}).get("domain"), "domainSource": (res or {}).get("company", {}).get("domainSource"),
               "peopleFound": len(people), "personFromPass2": bool(person),
               "peopleTop": [{"name": mask_name(p["name"]), "title": (p.get("title") or "")[:60]} for p in people[:3]],
               "chosen": mask_name(((res or {}).get("contact") or {}).get("name") or ""),
               "chosenTitle": ((res or {}).get("contact") or {}).get("title"),
               "candidates": [mask_email(e) for e in captured.get("emails", [])],
               "tavily": budget.tavily - tv0, "ddg": budget.ddg - dd0, "bing": budget.bing - bg0,
               "apollo": {k: budget.apollo[k] - ap0[k] for k in budget.apollo},
               "sources": (res or {}).get("sources"), "warnings": (res or {}).get("warnings"),
               "kind": ((res or {}).get("contact") or {}).get("kind"),
               "evidence": [str(e)[:140] for e in ((res or {}).get("evidence") or [])][:8],
               "tavilyCapHit": budget.tavily >= TAVILY_CAP, "probes": budget.probes - pb0, "catchAllProbes": budget.catchall - ca0,
               "label": (res or {}).get("emailLabel") or "none", "email": mask_email(((res or {}).get("contact") or {}).get("email") or ""),
               "reason": ((res or {}).get("reason") or "")[:160], "seconds": round(dt, 1), "error": err,
               "realDbWrites": 0, "fakeDbWrites": len(fake.writes()), "plausibility": verdict, "why": why,
               "smtp": [a["smtpStatus"][:70] for a in captured.get("attempts", [])] or [((captured.get("best") or {}).get("smtpStatus") or "")[:70]]}
        results.append(row)
        print(f"[B {k + 1}/{len(picks)}] {comp}: domain={row['domain']} people={row['peopleFound']} label={row['label']} {row['seconds']}s",
              file=sys.stderr)
        time.sleep(PAUSE_S)
    search.find_people, verify.verify_candidates = orig_fp, orig_vc
    kinds = collections.Counter(p["kind"] for p in budget.probe_log)
    answered = sum(v for k, v in kinds.items() if k in ("deliverable", "invalid"))
    summary = {"n": len(results),
               "domainResolved": sum(1 for r in results if r["domain"]),
               "personFound": sum(1 for r in results if r["chosen"]),
               "labels": dict(collections.Counter(r["label"] for r in results)),
               "medianSeconds": round(statistics.median([r["seconds"] for r in results]), 1) if results else None,
               "plausibility": dict(collections.Counter(r["plausibility"] for r in results)),
               "tavilyCalls": budget.tavily, "ddgCalls": budget.ddg, "bingCalls": budget.bing, "apolloCalls": budget.apollo,
               "domainSources": dict(collections.Counter(r["domainSource"] or "none" for r in results)),
               "catchAllProbes": budget.catchall, "probes": budget.probes,
               "probeKinds": dict(kinds), "probesAnswered": answered, "probesBlockedOrUnanswered": len(budget.probe_log) - answered,
               "errors": [r["error"] for r in results if r["error"]],
               "probeSamples": [dict(p, domain=p["domain"]) for p in budget.probe_log[:12]]}
    return {"rows": results, "summary": summary}


# ----------------------------------------------------------------------------- main
def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--part", choices=["A", "B", "all"], default="all")
    ap.add_argument("--limit", type=int, default=0, help="limit number of jobs loaded (0 = all)")
    ap.add_argument("--json", default="")
    ap.add_argument("--user-id", default="")
    ap.add_argument("--p2-sample", type=int, default=25)
    ap.add_argument("--b-sample", type=int, default=10)
    ap.add_argument("--b-companies", default="", help="comma-separated company names to use for Part B, in order")
    ap.add_argument("--apollo", action="store_true", help="let Part B call Apollo inside APOLLO_BUDGET")
    a = ap.parse_args()

    db = mongo_client.get_db()
    if db is None:
        sys.exit("database unavailable")
    ro = ReadOnlyDB(db)
    uid = store.to_oid(a.user_id) if a.user_id else primary_user(db)
    jobs = list(ro["jobs"].find({"userId": uid}))
    if a.limit:
        jobs = jobs[:a.limit]
    print(f"user {uid}: {len(jobs)} jobs", file=sys.stderr)
    out = {"userJobs": len(jobs), "sourceCounts": dict(collections.Counter(job_source(j) for j in jobs))}

    if a.part in ("A", "all"):
        rows = run_part_a(db, jobs, uid, a.p2_sample)
        out["A"] = summarize_a(rows)
        out["score"] = score(rows, out["A"]["pass2"])
        out["A"]["rowsBrief"] = [{"src": x["src"], "company": x["job"].get("Company"), "pass": x["r"]["pass"],
                                  "label": x["r"]["emailLabel"], "ms": x["r"]["timingsMs"]["pass1"]} for x in rows]
    if a.part in ("B", "all"):
        out["B"] = run_part_b(db, jobs, uid, a.b_sample, [c for c in a.b_companies.split(",") if c.strip()], a.apollo)
    text = json.dumps(out, indent=1, default=str)
    if a.json:
        with open(a.json, "w", encoding="utf-8") as f:
            f.write(text)
    print(text if not a.json else json.dumps({k: v for k, v in out.items() if k in ("score", "userJobs")}, default=str))


if __name__ == "__main__":
    main()
