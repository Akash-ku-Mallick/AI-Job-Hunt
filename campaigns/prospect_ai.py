"""Intent signals, ICP scoring, and AI personalized hook generation for LinkedIn prospects."""
import json
import logging
import re
from datetime import datetime, timezone

from hr_finder import contacts as C

log = logging.getLogger("campaigns")

TEMP_ORDER = {"hot": 3, "medium": 2, "cold": 1}


def _utcnow():
    return datetime.now(timezone.utc).replace(tzinfo=None)


def normalize_company(name):
    n = re.sub(r"[^a-z0-9 ]+", " ", (name or "").lower())
    n = re.sub(
        r"\b(pvt|private|ltd|limited|inc|llc|llp|corp|corporation|co|technologies|technology|solutions|india|services)\b",
        " ",
        n,
    )
    return re.sub(r"\s+", " ", n).strip()


def evaluate_company_hiring_signals(db, company_name, user_id=None, limit=5):
    """Find active scraped jobs matching `company_name` so HR prospects at hiring companies score Hot."""
    if db is None or not (company_name or "").strip():
        return []
    key = normalize_company(company_name)
    if not key or len(key) < 3:
        return []
    flt = {"isDeleted": {"$ne": True}, "Company": {"$regex": re.escape(company_name.strip().split()[0]), "$options": "i"}}
    if user_id is not None:
        flt = {"$and": [flt, {"$or": [{"userId": user_id}, {"userId": {"$exists": False}}, {"userId": None}]}]}
    rows = list(db["jobs"].find(flt, {"Title": 1, "Company": 1, "DatePosted": 1, "ReferenceURL": 1}).sort("updated_at", -1).limit(30))
    matched = []
    seen = set()
    for r in rows:
        comp_norm = normalize_company(r.get("Company") or "")
        if not comp_norm:
            continue
        if comp_norm == key or key in comp_norm or comp_norm in key:
            title = (r.get("Title") or "").strip()
            if title and title.lower() not in seen:
                seen.add(title.lower())
                matched.append({"title": title, "company": r.get("Company") or company_name, "url": r.get("ReferenceURL") or ""})
                if len(matched) >= limit:
                    break
    return matched


def build_intent_signals(raw_prospect, source=None, open_jobs=None):
    """Build normalized intentSignals list from source type, #hiring badges, posts, and matched jobs."""
    signals = list(raw_prospect.get("intentSignals") or [])
    existing_keys = {(s.get("kind"), s.get("label")) for s in signals if isinstance(s, dict)}
    captured = _utcnow()

    def add(kind, label, weight, evidence="", url=""):
        if (kind, label) in existing_keys:
            return
        existing_keys.add((kind, label))
        signals.append({
            "kind": kind,
            "label": label,
            "weight": int(weight),
            "evidence": (evidence or "")[:280],
            "url": (url or "")[:400],
            "capturedAt": captured,
        })

    if raw_prospect.get("hiringBadge"):
        add("hiring_badge", "Actively Hiring Badge", 40, "Profile carries LinkedIn #Hiring frame/signal")

    if raw_prospect.get("engagementType"):
        etype = raw_prospect["engagementType"]
        label = {"post_author": "Hiring Post Author", "commenter": "Post Commenter", "reactor": "Post Engager"}.get(etype, "Post Engager")
        add("post_engagement", label, 45, raw_prospect.get("postExcerpt") or "", raw_prospect.get("postUrl") or "")

    for j in open_jobs or []:
        add("company_hiring", f"Hiring: {j['title'][:60]}", 45, f"Matched active job listing at {j.get('company')}", j.get("url") or "")
        break

    if source:
        stype = source.get("sourceType") or "people_search"
        if stype == "people_search":
            add("search_match", f"SmartList: {source.get('name') or 'LinkedIn Search'}", 15, source.get("url") or "", source.get("url") or "")
        elif stype == "hiring_companies":
            add("company_hiring", f"Target Company: {raw_prospect.get('company_name') or ''}", 35, "Cross-matched from scraped job listings")

    return signals


def score_intent_and_icp(prospect, signals=None, open_jobs=None, email_label=None):
    """Returns (intentTemperature: hot|medium|cold, icpScore: 0..100)."""
    sigs = signals if signals is not None else (prospect.get("intentSignals") or [])
    rscore = C.role_score(prospect)  # 100 recruiter, 60 manager, 35 other, 20 engineer
    has_high_intent = any((s.get("weight") or 0) >= 35 or s.get("kind") in ("hiring_badge", "post_engagement", "company_hiring") for s in sigs)
    has_company = bool((prospect.get("company_name") or "").strip())

    # Base ICP fit: role relevance + company presence + email quality + signal weights
    icp = 0
    icp += 45 if rscore >= 100 else (30 if rscore >= 60 else 15)
    if has_company:
        icp += 15
    if (prospect.get("location") or "").strip():
        icp += 5
    icp += min(25, sum(int(s.get("weight") or 10) for s in sigs) // 2)
    if email_label == "verified":
        icp += 10
    elif email_label in ("likely", "untested"):
        icp += 4
    icp = max(0, min(100, icp))

    if has_high_intent or (open_jobs and len(open_jobs) > 0) or prospect.get("hiringBadge"):
        temp = "hot"
    elif rscore >= 60 and has_company and icp >= 55:
        temp = "medium"
    else:
        temp = "cold"

    return temp, icp


def _extract_user_focus(user):
    """Extract concise candidate skill/role focus from user profile without hardcoding a specific stack."""
    if not isinstance(user, dict):
        return "product and software engineering"
    skills = user.get("skills")
    if isinstance(skills, list):
        clean = [str(s).strip() for s in skills if str(s).strip()][:4]
        if clean:
            return ", ".join(clean)
    target_roles = user.get("targetRoles") or user.get("roles")
    if isinstance(target_roles, list):
        clean_r = [str(r).strip() for r in target_roles if str(r).strip()][:2]
        if clean_r:
            return " and ".join(clean_r)
    ctx = (user.get("resumeContext") or user.get("headline") or "").strip()
    if ctx:
        m = re.search(r"(?:skills?|stack|experience\s+in|focused\s+on)\s*[:\-]\s*([^\n.;]{6,90})", ctx, re.I)
        if m:
            return m.group(1).strip()
    return "product and software engineering"


def deterministic_hook(prospect, signals=None, open_jobs=None, user=None):
    """Concrete, non-generic 1-2 sentence hook grounded in real captured signals."""
    company = (prospect.get("company_name") or "").strip()
    role = (prospect.get("job_title") or prospect.get("occupation") or "").strip()
    sigs = signals if signals is not None else (prospect.get("intentSignals") or [])
    focus = _extract_user_focus(user)

    post_sig = next((s for s in sigs if s.get("kind") == "post_engagement" and s.get("evidence")), None)
    if post_sig:
        snippet = post_sig["evidence"].strip().replace("\n", " ")[:120].rstrip("., ")
        return f"Saw your LinkedIn activity around \"{snippet}\" — my experience across {focus} aligns closely with what your team is hiring for."

    if open_jobs:
        jt = open_jobs[0].get("title") or "engineering"
        return f"Noticed {company or 'your team'} is actively hiring for {jt}; my recent work in {focus} maps directly to that role."

    if prospect.get("hiringBadge") and company:
        return f"Saw you're actively hiring at {company} — sharing a quick note given my production experience in {focus}."

    if company and role:
        return f"Given your {role} focus at {company}, I wanted to share my background in {focus} for upcoming team needs."
    if company:
        return f"Following {company}'s growth and wanted to introduce my background across {focus}."
    return f"Sharing a brief intro based on my production experience across {focus}."


def _request_hook_chunk(chunk, start_offset, user_prompt_prefix, system, groq_client):
    """Calls Groq/Ollama for one small chunk of prospects with reasoning_effort='low' and non-strict JSON fallback."""
    batch_items = []
    for local_i, p in enumerate(chunk):
        sigs = [s.get("evidence") or s.get("label") for s in (p.get("intentSignals") or []) if s.get("evidence") or s.get("label")]
        batch_items.append({
            "index": start_offset + local_i,
            "name": f"{p.get('firstName', '')} {p.get('lastName', '')}".strip(),
            "title": p.get("job_title") or "",
            "company": p.get("company_name") or "",
            "signals": sigs[:3],
            "matchedJobs": [j.get("title") for j in (p.get("_openJobs") or [])][:2],
        })
    user_prompt = user_prompt_prefix + json.dumps(batch_items, ensure_ascii=False)
    messages = [{"role": "system", "content": system}, {"role": "user", "content": user_prompt}]

    for strict_json in (True, False):
        try:
            raw = groq_client.call_ai_chat(
                messages,
                format_json=strict_json,
                temperature=0.35,
                timeout=45,
                max_tokens=1500,
                reasoning_effort="low",
            )
            parsed = groq_client.safe_parse_json(raw) or {}
            hooks = parsed.get("hooks")
            if isinstance(hooks, list) and hooks:
                return hooks
        except Exception as exc:  # noqa: BLE001
            log.debug("AI hook chunk (format_json=%s) failed: %s", strict_json, exc)
    return []


def generate_ai_hooks_batch(prospects, user=None, use_ai=True):
    """Populates `aiHook` across all prospects; chunks batches of 5 for reliable Groq JSON output."""
    if not prospects:
        return prospects

    for p in prospects:
        p["aiHook"] = deterministic_hook(p, p.get("intentSignals"), p.get("_openJobs"), user=user)

    if not use_ai:
        return prospects

    try:
        import groq_client
    except Exception:
        return prospects

    resume_summary = ((user or {}).get("resumeContext") or "")[:500].strip()
    user_prompt_prefix = (
        (f"Candidate background summary:\n{resume_summary}\n\n" if resume_summary else "")
        + "Prospects:\n"
    )
    system = (
        "You write crisp 1-sentence personalized cold-email opening hooks for B2B recruiting outreach. "
        "Rules: NO greetings ('Hi name'), NO clichés ('hope this finds you well', 'reaching out', 'dynamic team'), "
        "maximum 28 words per hook, reference the prospect's exact company, open role, or LinkedIn signal naturally. "
        'Return strictly valid JSON: {"hooks": [{"index": 0, "hook": "..."}]}'
    )

    chunk_size = 5
    for start in range(0, len(prospects), chunk_size):
        chunk = prospects[start : start + chunk_size]
        rows = _request_hook_chunk(chunk, start, user_prompt_prefix, system, groq_client)
        for row in rows:
            if not isinstance(row, dict):
                continue
            idx = row.get("index")
            hook = (row.get("hook") or "").strip()
            if isinstance(idx, int) and 0 <= idx < len(prospects) and 15 <= len(hook) <= 260:
                prospects[idx]["aiHook"] = hook

    return prospects
