"""Company enrichment for prospect filters: size bucket and industry, once per company, shared by every user.

The LLM estimates from its own knowledge (company name + website); results are labelled source "llm_estimate"
and cached in outreach_companies, then copied onto hr_contacts (companySize, industry) so the prospect filters
stay single indexed queries. Unknown companies get "unknown" and are not asked again for 30 days.

    python -m campaigns.enrich --companies-file names.json      (prints one JSON line)
"""
import argparse
import json
import logging
import re
import sys
from datetime import timedelta

from .store import get_db, now

log = logging.getLogger("campaigns")

COMPANIES = "outreach_companies"
SIZE_BUCKETS = ("1-10", "11-50", "51-200", "201-500", "501-1000", "1001-5000", "5001-10000", "10000+")
BATCH = 10
RETRY_UNKNOWN_DAYS = 30


def normalize(name):
    n = re.sub(r"[^a-z0-9 ]+", " ", (name or "").lower())
    n = re.sub(r"\b(pvt|private|ltd|limited|inc|llc|llp|corp|corporation|co|technologies|technology|solutions)\b", " ", n)
    return re.sub(r"\s+", " ", n).strip()


def llm_estimate(batch):
    """[{name, website}] -> {name: {sizeBucket, industry}}."""
    import groq_client
    system = ("You estimate company facts for a job seeker's prospect list. For each company give the employee "
              f"count bucket (one of {', '.join(SIZE_BUCKETS)}, or 'unknown' if you do not recognise the company) and "
              "a short industry (2-4 words, e.g. 'IT services', 'Fintech', 'EdTech', 'Staffing and recruiting'). "
              "Never guess wildly: 'unknown' is better than a made-up size. "
              'Return ONLY JSON: {"companies": [{"name": "...", "sizeBucket": "...", "industry": "..."}]}')
    lines = "\n".join(f"- {c['name']}" + (f" ({c['website']})" if c.get("website") else "") for c in batch)
    raw = groq_client.call_ai_chat([{"role": "system", "content": system}, {"role": "user", "content": lines}],
                                   format_json=True, temperature=0.0, timeout=60, max_tokens=1200)
    data = groq_client.safe_parse_json(raw) or {}
    out = {}
    for row in (data.get("companies") if isinstance(data, dict) else data) or []:
        if isinstance(row, dict) and row.get("name"):
            size = row.get("sizeBucket") if row.get("sizeBucket") in SIZE_BUCKETS else "unknown"
            out[normalize(row["name"])] = {"sizeBucket": size, "industry": (row.get("industry") or "").strip()[:60] or None}
    return out


def enrich(db, names, estimate=None, limit=40):
    """Enriches up to `limit` company names not cached yet. Returns {asked, enriched, cached}."""
    estimate = estimate or llm_estimate
    todo, seen, cached = [], set(), 0
    for name in names:
        key = normalize(name)
        if not key or key in seen:
            continue
        seen.add(key)
        doc = db[COMPANIES].find_one({"normalized": key})
        recent = doc and doc.get("enrichedAt") and doc["enrichedAt"] > now() - timedelta(days=RETRY_UNKNOWN_DAYS)
        if doc and (doc.get("sizeBucket") != "unknown" or recent):
            cached += 1
            _copy_to_contacts(db, name, doc)
            continue
        site = (db["hr_contacts"].find_one({"company_name": name, "company_website": {"$nin": ["", None]}},
                                           {"company_website": 1}) or {}).get("company_website")
        todo.append({"name": name, "website": site, "key": key})
        if len(todo) >= limit:
            break
    enriched = 0
    for i in range(0, len(todo), BATCH):
        batch = todo[i:i + BATCH]
        try:
            res = estimate(batch)
        except Exception as e:  # noqa: BLE001
            log.warning("Company enrichment batch failed: %s", e)
            continue
        for c in batch:
            got = res.get(c["key"]) or {"sizeBucket": "unknown", "industry": None}
            doc = {"normalized": c["key"], "name": c["name"], "website": c.get("website"), "sizeBucket": got["sizeBucket"],
                   "industry": got.get("industry"), "source": "llm_estimate", "enrichedAt": now()}
            db[COMPANIES].update_one({"normalized": c["key"]}, {"$set": doc}, upsert=True)
            _copy_to_contacts(db, c["name"], doc)
            enriched += 1
    return {"asked": len(todo), "enriched": enriched, "cached": cached}


def _copy_to_contacts(db, name, doc):
    fields = {}
    if doc.get("sizeBucket") and doc["sizeBucket"] != "unknown":
        fields["companySize"] = doc["sizeBucket"]
    if doc.get("industry"):
        fields["industry"] = doc["industry"]
    if fields:
        db["hr_contacts"].update_many({"company_name": name}, {"$set": fields})


def main(argv=None):
    logging.basicConfig(level=logging.INFO, stream=sys.stderr)
    ap = argparse.ArgumentParser()
    ap.add_argument("--companies-file", required=True)
    args = ap.parse_args(argv)
    try:
        with open(args.companies_file, "r", encoding="utf-8") as f:
            names = [n for n in json.load(f) if isinstance(n, str) and n.strip()]
        db = get_db()
        db[COMPANIES].create_index([("normalized", 1)], unique=True)
        print(json.dumps({"success": True, **enrich(db, names)}))
        return 0
    except Exception as e:  # noqa: BLE001
        print(json.dumps({"success": False, "error": str(e)[:300]}))
        return 1


if __name__ == "__main__":
    sys.exit(main())
