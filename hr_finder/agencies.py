"""
IT recruitment agency discovery and contact-pool builder.

Populates `hr_contacts` for staffing agencies (the 5 pre-seeded Indian IT agencies or any
custom agency added on `/agencies`) from:
  1. Local CSVs (`Gurugram.csv` if present) matching the agency name/domains and recruiting roles
  2. Free Apollo people search (`hr_finder.apollo.search_people`, 0 credits) + optional gated reveals
  3. Public web/LinkedIn recruiter search (`hr_finder.search.find_people`)
  4. General agency talent-pool mailboxes (e.g. `resume@manpowergroup.com`, `we.care@adecco.com`)

CLI:
    python -m hr_finder.agencies discover --company "Randstad India" --domains randstad.in randstad.com --agency-id <id>
"""
import argparse
import csv
import json
import os
import re
import sys
from datetime import datetime
from typing import Any, Dict, List, Optional

from bson import ObjectId

import mongo_client

from . import apollo, contacts as C, search as S, store, verify

ROOT_DIR = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DEFAULT_CSV_PATH = os.path.join(ROOT_DIR, "Gurugram.csv")
PROSPECT_LIST = "india-it-agencies"

AGENCY_TITLES = [
    "IT Recruitment Consultant",
    "Senior Technical Recruiter",
    "Talent Acquisition Specialist",
    "Technology Recruitment Consultant",
    "Delivery Manager",
    "Technical Recruiter",
    "IT Recruiter",
    "Recruitment Consultant",
]

STARTER_AGENCIES: List[Dict[str, Any]] = [
    {
        "slug": "randstad-india",
        "name": "Randstad India",
        "priority": 1,
        "website": "https://www.randstad.in",
        "domains": ["randstad.in", "randstad.com"],
        "registerUrl": "https://www.randstad.in/applicants/",
        "applyUrl": "https://www.randstad.in/contact-us/",
        "jobsUrl": "https://www.randstad.in/jobs/",
        "linkedinSearchUrl": "https://www.linkedin.com/search/results/people/?keywords=Randstad+IT+Recruiter+India",
        "generalEmails": [],
        "whatsapp": "",
        "locations": ["Chandigarh", "Panchkula", "Gurugram", "Noida", "Remote"],
        "notes": "Supports unsolicited applications; register candidate profile and connect with IT Recruitment Consultants.",
    },
    {
        "slug": "manpowergroup-india",
        "name": "ManpowerGroup India",
        "priority": 2,
        "website": "https://www.manpower.co.in/en/",
        "domains": ["manpowergroup.com", "manpowergroup.co.in", "manpower.co.in"],
        "registerUrl": "https://manpowergroup.co.in/contact.aspx",
        "applyUrl": "https://manpowergroup.co.in/contact.aspx",
        "jobsUrl": "https://www.manpower.co.in/en/",
        "linkedinSearchUrl": "https://www.linkedin.com/search/results/people/?keywords=ManpowerGroup+IT+Recruiter+India",
        "generalEmails": ["resume@manpowergroup.com"],
        "whatsapp": "",
        "locations": ["Gurugram", "Noida", "Chandigarh", "Remote"],
        "notes": "IT & Experis professional staffing; direct talent inbox resume@manpowergroup.com.",
    },
    {
        "slug": "adecco-india",
        "name": "Adecco India",
        "priority": 3,
        "website": "https://www.adecco.com/en-in",
        "domains": ["adecco.com", "adecco.co.in"],
        "registerUrl": "https://www.adecco.com/en-in",
        "applyUrl": "https://www.adecco.com/en-in",
        "jobsUrl": "https://www.adecco.com/en-in",
        "linkedinSearchUrl": "https://www.linkedin.com/search/results/people/?keywords=Adecco+IT+Recruiter+India",
        "generalEmails": ["we.care@adecco.com"],
        "whatsapp": "",
        "locations": ["Gurugram", "Noida", "Chandigarh", "Remote"],
        "notes": "Candidate talent network matches CVs to future IT staffing openings.",
    },
    {
        "slug": "quess-corp",
        "name": "Quess Corp",
        "priority": 4,
        "website": "https://careers.quesscorp.com/",
        "domains": ["quesscorp.com", "quessjobs.com"],
        "registerUrl": "https://reqruit.quessjobs.com/myinfo.php",
        "applyUrl": "https://reqruit.quessjobs.com/myinfo.php",
        "jobsUrl": "https://careers.quesscorp.com/",
        "linkedinSearchUrl": "https://www.linkedin.com/search/results/people/?keywords=Quess+IT+Recruiter+India",
        "generalEmails": [],
        "whatsapp": "",
        "locations": ["Gurugram", "Noida", "Chandigarh", "Remote"],
        "notes": "Dedicated Quess IT Staffing division via careers.quesscorp.com and reqruit.quessjobs.com.",
    },
    {
        "slug": "ciel-hr",
        "name": "CIEL HR",
        "priority": 5,
        "website": "https://www.cielhr.com/",
        "domains": ["cielhr.com"],
        "registerUrl": "https://www.cielhr.com/jobs",
        "applyUrl": "https://www.cielhr.com/jobs",
        "jobsUrl": "https://www.cielhr.com/jobs",
        "linkedinSearchUrl": "https://www.linkedin.com/search/results/people/?keywords=CIEL+HR+IT+Recruiter",
        "generalEmails": [],
        "whatsapp": "+91 7816 000 111",
        "locations": ["Delhi", "Noida", "Haryana", "Punjab", "Chandigarh", "Gurugram"],
        "notes": "Strong IT staffing coverage across Delhi NCR, Noida, Haryana, and Punjab.",
    },
]


def _clean(val: Any) -> str:
    return re.sub(r"\s+", " ", str(val or "")).strip()


def _name_tokens(company_name: str) -> List[str]:
    stop = {"india", "pvt", "ltd", "limited", "corp", "group", "services", "private", "inc", "staffing"}
    tokens = [t for t in re.findall(r"[a-z0-9]+", (company_name or "").lower()) if len(t) >= 3 and t not in stop]
    return tokens or [t for t in re.findall(r"[a-z0-9]+", (company_name or "").lower()) if t]


def _matches_agency(haystack: str, tokens: List[str], domains: List[str]) -> bool:
    low = (haystack or "").lower()
    if any(d.lower() in low for d in domains if d):
        return True
    return bool(tokens) and any(t in low for t in tokens)


def scan_csv_agency_contacts(
    company_name: str,
    domains: Optional[List[str]] = None,
    csv_path: str = DEFAULT_CSV_PATH,
) -> List[Dict[str, Any]]:
    """Extracts recruiting/HR contacts from Gurugram.csv matching `company_name` or `domains`."""
    if not csv_path or not os.path.exists(csv_path):
        return []
    tokens = _name_tokens(company_name)
    domains = domains or []
    matches: List[Dict[str, Any]] = []
    seen = set()
    try:
        with open(csv_path, "r", encoding="utf-8", errors="ignore", newline="") as f:
            reader = csv.reader(f)
            first_row = next(reader, None)
            if not first_row:
                return []
            has_header = any(h.strip() in ("firstName", "first_name", "linkedinUrl", "proEmail") for h in first_row)
            headers = [h.strip() for h in first_row] if has_header else []
            rows_iter = reader if has_header else [first_row, *reader]
            for row in rows_iter:
                if not row:
                    continue
                joined = " ".join(row)
                if not _matches_agency(joined, tokens, domains):
                    continue
                if headers:
                    rec = {headers[i]: row[i] if i < len(row) else "" for i in range(len(headers))}
                    first = _clean(rec.get("firstName") or rec.get("first_name"))
                    last = _clean(rec.get("lastName") or rec.get("last_name"))
                    title = _clean(rec.get("job_title") or rec.get("occupation"))
                    loc = _clean(rec.get("location"))
                    li = _clean(rec.get("linkedinUrl"))
                    comp = _clean(rec.get("company_name")) or company_name
                    email = _clean(rec.get("proEmail") or rec.get("linkedinEmail") or rec.get("email")).lower()
                else:
                    first = _clean(row[0] if len(row) > 0 else "")
                    last = _clean(row[1] if len(row) > 1 else "")
                    li = next((_clean(c) for c in row if "linkedin.com/in/" in str(c).lower()), "")
                    email = _clean(row[8] if len(row) > 8 else "").lower() or _clean(row[7] if len(row) > 7 else "").lower()
                    title = _clean(row[5] if len(row) > 5 else "") or _clean(row[4] if len(row) > 4 else "")
                    loc = _clean(row[6] if len(row) > 6 else "")
                    comp = _clean(row[32] if len(row) > 32 else "") or company_name

                if not first or not (li or email):
                    continue
                # Ensure the role/company genuinely references the agency (avoid unrelated keywords in long taglines)
                if not _matches_agency(f"{title} {comp}", tokens, domains):
                    continue
                key = (li.rstrip("/").lower() or email or f"{first}:{last}").lower()
                if key in seen:
                    continue
                seen.add(key)
                matches.append({
                    "firstName": first,
                    "lastName": last,
                    "title": title[:120],
                    "location": loc,
                    "linkedinUrl": li,
                    "email": email if "@" in email else "",
                    "company": comp or company_name,
                    "source": "csv_import",
                })
    except OSError:
        return []
    return matches


def _upsert_agency_contact(
    db,
    user_id: Optional[ObjectId],
    agency_id: Optional[ObjectId],
    company_name: str,
    person: Dict[str, Any],
    domain: Optional[str] = None,
) -> str:
    """Inserts or links one contact into `hr_contacts`. Returns 'inserted' | 'updated' | 'skipped'."""
    if db is None:
        return "skipped"
    norm = mongo_client.normalize_company_name(company_name)
    email = _clean(person.get("email")).lower()
    if email and "@" not in email:
        email = ""
    li = _clean(person.get("linkedinUrl")).rstrip("/")
    first = _clean(person.get("firstName"))
    last = _clean(person.get("lastName"))
    title = _clean(person.get("title") or person.get("job_title"))[:120]
    source = person.get("source") or "agency_discovery"
    is_generic = bool(person.get("isGenericMailbox"))

    or_clauses: List[Dict[str, Any]] = []
    if email:
        esc = re.escape(email)
        or_clauses.extend([
            {"proEmail": {"$regex": f"^{esc}$", "$options": "i"}},
            {"linkedinEmail": {"$regex": f"^{esc}$", "$options": "i"}},
            {"emails.email": {"$regex": f"^{esc}$", "$options": "i"}},
        ])
    if li:
        or_clauses.append({"linkedinUrl": {"$regex": f"^{re.escape(li)}/?$", "$options": "i"}})
    if not or_clauses and first and last and norm:
        or_clauses.append({
            "normalized_company": norm,
            "firstName": {"$regex": f"^{re.escape(first)}$", "$options": "i"},
            "lastName": {"$regex": f"^{re.escape(last)}$", "$options": "i"},
        })

    existing = db["hr_contacts"].find_one({"$or": or_clauses}) if or_clauses else None
    now = datetime.utcnow()

    if existing:
        updates: Dict[str, Any] = {"updated_at": now, "prospectList": PROSPECT_LIST}
        if title and not existing.get("job_title"):
            updates["job_title"] = title
        if person.get("location") and not existing.get("location"):
            updates["location"] = _clean(person.get("location"))
        if email and not existing.get("proEmail"):
            updates["proEmail"] = email
        if li and not existing.get("linkedinUrl"):
            updates["linkedinUrl"] = li
        add_sets: Dict[str, Any] = {"tags": {"$each": ["AGENCY_STAFF", source.upper()]}}
        if agency_id is not None:
            add_sets["agencyIds"] = agency_id
        update_ops: Dict[str, Any] = {"$set": updates, "$addToSet": add_sets}
        if email and email not in C.doc_emails(existing):
            update_ops["$push"] = {
                "emails": {
                    "email": email,
                    "type": "generic" if is_generic else "work",
                    "source": source,
                    "validationStatus": person.get("emailLabel") or "untested",
                    "createdAt": now,
                }
            }
        db["hr_contacts"].update_one({"_id": existing["_id"]}, update_ops)
        return "updated"

    label = person.get("emailLabel") or ("untested" if email else None)
    doc: Dict[str, Any] = {
        "firstName": first or "Hiring",
        "lastName": last or "Team",
        "company_name": company_name,
        "normalized_company": norm,
        "company_website": f"https://{domain}" if domain else "",
        "job_title": title or ("General Talent Pool" if is_generic else "IT Recruiter"),
        "occupation": title or "Recruiting",
        "location": _clean(person.get("location")),
        "linkedinUrl": li,
        "proEmail": email or None,
        "linkedinEmail": "",
        "emailLabel": label,
        "prospectList": PROSPECT_LIST,
        "isGenericMailbox": is_generic,
        "agencyIds": [agency_id] if agency_id is not None else [],
        "tags": ["AGENCY_STAFF", source.upper(), "SHARED_POOL"],
        "status": "HR_SCANNED",
        "emails": (
            [{
                "email": email,
                "type": "generic" if is_generic else "work",
                "source": source,
                "validationStatus": label or "untested",
                "isPrimary": True,
                "createdAt": now,
            }]
            if email
            else []
        ),
        "contributors": [user_id] if user_id is not None else [],
        "created_at": now,
        "updated_at": now,
    }
    db["hr_contacts"].insert_one(doc)
    return "inserted"


def discover_agency_contacts(
    db,
    company_name: str,
    domains: Optional[List[str]] = None,
    general_emails: Optional[List[str]] = None,
    locations: Optional[List[str]] = None,
    user_id: Optional[ObjectId] = None,
    agency_id: Optional[ObjectId] = None,
    allow_paid: bool = False,
    max_reveals: int = 3,
    csv_path: str = DEFAULT_CSV_PATH,
) -> Dict[str, Any]:
    """
    Populates IT recruitment consultants & talent mailboxes for one staffing agency
    into `hr_contacts` using Gurugram.csv, Apollo free people search, public web/LinkedIn
    discovery, and agency mailbox seeds.
    """
    domains = [d.strip().lower() for d in (domains or []) if d and d.strip()]
    general_emails = [e.strip().lower() for e in (general_emails or []) if e and "@" in e]
    locations = [l.strip() for l in (locations or []) if l and l.strip()]
    primary_domain = domains[0] if domains else None

    candidates: List[Dict[str, Any]] = []
    counts = {"csv": 0, "apollo": 0, "web": 0, "general": 0, "revealed": 0}

    # 1. Seed agency general talent mailboxes (if provided)
    for em in general_emails:
        candidates.append({
            "firstName": company_name.split()[0],
            "lastName": "Talent Pool",
            "title": "Agency Recruitment Inbox",
            "location": ", ".join(locations[:3]) if locations else "India",
            "email": em,
            "emailLabel": "untested",
            "source": "agency_mailbox",
            "isGenericMailbox": True,
        })
        counts["general"] += 1

    # 2. Local CSV matches (Gurugram.csv)
    csv_people = scan_csv_agency_contacts(company_name, domains=domains, csv_path=csv_path)
    candidates.extend(csv_people)
    counts["csv"] = len(csv_people)

    # 3. Apollo free people search (0 credits per search)
    apollo_people: List[Dict[str, Any]] = []
    for dom in domains[:2]:
        found = apollo.search_people(
            db,
            dom,
            city="India",
            titles=AGENCY_TITLES,
            persist=True,
            allow_paid=True,
        ) or []
        for p in found:
            p_copy = dict(p)
            p_copy["source"] = "apollo_search"
            apollo_people.append(p_copy)
        if len(apollo_people) >= 10:
            break

    if allow_paid and apollo_people:
        reveals_left = max(0, int(max_reveals))
        for p in apollo_people:
            if reveals_left <= 0 or apollo.credits_left(db) <= 0:
                break
            if not p.get("hasEmail") or p.get("email"):
                continue
            rev = apollo.reveal(db, person=p, domain=primary_domain, company=company_name, persist=True, allow_paid=True)
            if rev and rev.get("email"):
                p["email"] = rev["email"]
                p["emailLabel"] = rev.get("label") or "likely"
                counts["revealed"] += 1
            reveals_left -= 1

    candidates.extend(apollo_people)
    counts["apollo"] = len(apollo_people)

    # 4. Web / LinkedIn public search (Tavily / Bing / DDG cached)
    city_hint = locations[0] if locations else "India"
    web_people, _evidence = S.find_people(company_name, city_hint, db=db, persist=True)
    for wp in web_people or []:
        wp_copy = dict(wp)
        wp_copy["source"] = "web_linkedin"
        candidates.append(wp_copy)
    counts["web"] = len(web_people or [])

    # 5. Learn domain email pattern from any known verified contacts & build likely addresses
    patterns = []
    if db is not None and primary_domain:
        norm = mongo_client.normalize_company_name(company_name)
        cd = db[store.DOMAINS].find_one({"normalized": norm}) if norm else None
        existing_docs = list(db["hr_contacts"].find({"normalized_company": norm}).limit(40)) if norm else []
        patterns = C.merge_patterns((cd or {}).get("patterns") or [], C.learn_patterns(existing_docs, primary_domain))

    inserted = 0
    updated = 0
    for c in candidates:
        if not c.get("email") and patterns and primary_domain and c.get("firstName") and c.get("lastName"):
            built = C.build_email(c["firstName"], c["lastName"], patterns[0], primary_domain)
            if built:
                c["email"] = built
                c["emailLabel"] = "likely"
        if c.get("email") and c.get("emailLabel") == "untested":
            try:
                dom = C.email_domain(c["email"])
                if dom and not verify._mx(dom):
                    c["emailLabel"] = "invalid"
            except Exception:
                pass
        res = _upsert_agency_contact(db, user_id, agency_id, company_name, c, domain=primary_domain)
        if res == "inserted":
            inserted += 1
        elif res == "updated":
            updated += 1

    return {
        "success": True,
        "company": company_name,
        "discovered": len(candidates),
        "inserted": inserted,
        "updated": updated,
        "sources": counts,
    }


def main(argv=None) -> int:
    ap = argparse.ArgumentParser(description="IT Staffing Agency discovery CLI")
    sub = ap.add_subparsers(dest="cmd", required=True)
    sub.add_parser("list", help="Print starter IT staffing agencies")
    disc = sub.add_parser("discover", help="Discover IT recruiters for one agency")
    disc.add_argument("--company", required=True)
    disc.add_argument("--domains", nargs="*", default=[])
    disc.add_argument("--general-emails", nargs="*", default=[])
    disc.add_argument("--locations", nargs="*", default=[])
    disc.add_argument("--agency-id", default="")
    disc.add_argument("--user-id", default="")
    disc.add_argument("--allow-paid", action="store_true")
    disc.add_argument("--max-reveals", type=int, default=3)

    args = ap.parse_args(argv)
    if args.cmd == "list":
        print(json.dumps({"success": True, "agencies": STARTER_AGENCIES}, indent=2))
        return 0

    db = mongo_client.get_db()
    if db is None:
        print(json.dumps({"success": False, "error": "Database unavailable"}))
        return 1

    uid = ObjectId(args.user_id) if args.user_id and ObjectId.is_valid(args.user_id) else None
    aid = ObjectId(args.agency_id) if args.agency_id and ObjectId.is_valid(args.agency_id) else None
    result = discover_agency_contacts(
        db,
        company_name=args.company,
        domains=args.domains,
        general_emails=args.general_emails,
        locations=args.locations,
        user_id=uid,
        agency_id=aid,
        allow_paid=args.allow_paid,
        max_reveals=args.max_reveals,
    )
    print(json.dumps(result))
    return 0


if __name__ == "__main__":
    sys.exit(main())
