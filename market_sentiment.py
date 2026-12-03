# Copyright (c) 2026 Akash Kumar Mallick. All Rights Reserved.
# SPDX-License-Identifier: LicenseRef-AIJobHunt-Personal-NonCommercial
# See LICENSE and NOTICE in the repository root for attribution and usage terms.

"""Cross-user Job Market Sentiment Engine (anonymized, k-anonymous).

Aggregates supply (jobs, portals, GCC, rejection reasons), employer responsiveness
(email_threads, received_emails), and corporate mail gatekeeping (company_domains,
outreach_suppressions) into deterministic market indices and an AI executive brief.
"""
import argparse
import json
import logging
import os
import re
import statistics
import sys
from datetime import datetime, timedelta

from dotenv import load_dotenv

load_dotenv()

log = logging.getLogger("market_sentiment")

SNAPSHOTS = "market_sentiment_snapshots"

ROLE_BUCKETS = (
    ("AI / ML", re.compile(r"\b(ai|ml|machine learning|llm|genai|data scientist|nlp)\b", re.I)),
    ("Backend", re.compile(r"\b(backend|back-end|node|python|java|golang|go\b|django|fastapi|spring)\b", re.I)),
    ("Frontend", re.compile(r"\b(frontend|front-end|react|next\.?js|angular|vue|ui engineer)\b", re.I)),
    ("Fullstack", re.compile(r"\b(full[- ]?stack|mern|mean)\b", re.I)),
    ("DevOps / Cloud", re.compile(r"\b(devops|sre|cloud|kubernetes|aws|gcp|azure|platform)\b", re.I)),
    ("Data Engineering", re.compile(r"\b(data engineer|spark|etl|snowflake|bigquery|analytics)\b", re.I)),
)

EMAIL_RE = re.compile(r"[a-zA-Z0-9_.+-]+@[a-zA-Z0-9-]+\.[a-zA-Z0-9-.]+")
PHONE_RE = re.compile(r"\+?\d[\d\s\-()]{7,}\d")


def min_cohort_users() -> int:
    try:
        return max(1, int(os.getenv("MARKET_SENTIMENT_MIN_COHORT_USERS", "5")))
    except (TypeError, ValueError):
        return 5


def scrub_pii(text: str) -> str:
    if not text:
        return ""
    cleaned = EMAIL_RE.sub("[redacted-email]", str(text))
    cleaned = PHONE_RE.sub("[redacted-phone]", cleaned)
    return cleaned[:400]


def classify_role_family(title: str) -> str:
    t = title or ""
    for label, pat in ROLE_BUCKETS:
        if pat.search(t):
            return label
    return "Other Engineering / Tech"


def compute_responsiveness_score(
    delivery_rate: float,
    human_reply_rate: float,
    positive_rate: float,
    silent_fail_rate: float,
) -> float:
    raw = (
        0.25 * delivery_rate
        + 0.30 * human_reply_rate
        + 0.35 * positive_rate
        + 0.10 * max(0.0, 100.0 - silent_fail_rate)
    )
    return round(max(0.0, min(100.0, raw)), 1)


def _consented_user_ids(db) -> list:
    if db is None:
        return []
    return [
        u["_id"]
        for u in db["users"].find({"analyticsConsent": {"$ne": False}}, {"_id": 1})
        if u.get("_id") is not None
    ]


def compute_market_sentiment(db, days: int = 30, llm_fn=None) -> dict:
    now = datetime.utcnow()
    since = now - timedelta(days=days)
    k_min = min_cohort_users()

    consented_ids = _consented_user_ids(db)
    user_filter = {"userId": {"$in": consented_ids}} if consented_ids else {}

    # 1. Supply & Job Quality Signals
    job_flt = {**user_filter, "$or": [{"created_at": {"$gte": since}}, {"updated_at": {"$gte": since}}]}
    jobs = list(db["jobs"].find(job_flt, {
        "userId": 1, "Title": 1, "Source": 1, "Location": 1, "Score": 1,
        "isDeleted": 1, "deletionReason": 1, "subReason": 1, "gcc_profile": 1,
    }))

    distinct_job_users = {str(j.get("userId")) for j in jobs if j.get("userId")}
    role_counts: dict[str, dict] = {}
    portal_counts: dict[str, int] = {}
    work_modes = {"remote": 0, "hybrid": 0, "onsite": 0, "unspecified": 0}
    gcc_stats = {"gccJobs": 0, "domesticJobs": 0}
    rejection_themes: dict[str, int] = {}
    agency_or_poor_jd = 0

    for j in jobs:
        rf = classify_role_family(j.get("Title") or "")
        rc = role_counts.setdefault(rf, {"role": rf, "count": 0, "users": set(), "scoreSum": 0, "scoreCnt": 0})
        rc["count"] += 1
        if j.get("userId"):
            rc["users"].add(str(j["userId"]))
        if isinstance(j.get("Score"), (int, float)):
            rc["scoreSum"] += float(j["Score"])
            rc["scoreCnt"] += 1

        src = (j.get("Source") or "other").strip().lower() or "other"
        portal_counts[src] = portal_counts.get(src, 0) + 1

        loc = (j.get("Location") or "").lower()
        if "remote" in loc:
            work_modes["remote"] += 1
        elif "hybrid" in loc:
            work_modes["hybrid"] += 1
        elif loc:
            work_modes["onsite"] += 1
        else:
            work_modes["unspecified"] += 1

        gcc = (j.get("gcc_profile") or {}).get("is_foreign_subsidiary_or_gcc")
        if gcc:
            gcc_stats["gccJobs"] += 1
        else:
            gcc_stats["domesticJobs"] += 1

        if j.get("isDeleted"):
            reason = (j.get("subReason") or j.get("deletionReason") or "other").lower()
            rejection_themes[reason] = rejection_themes.get(reason, 0) + 1
            if reason in ("agency_recruiter", "poor_jd", "unrealistic_reqs"):
                agency_or_poor_jd += 1

    # 2. Employer Responsiveness & Thread Outcomes
    thread_flt = {**user_filter, "$or": [{"sentAt": {"$gte": since}}, {"lastOutboundAt": {"$gte": since}}]}
    threads = list(db["email_threads"].find(thread_flt, {
        "userId": 1, "status": 1, "delivery": 1, "aiAnalysis": 1,
        "sentAt": 1, "lastOutboundAt": 1, "lastInboundAt": 1, "jobTitle": 1,
    }))
    distinct_thread_users = {str(t.get("userId")) for t in threads if t.get("userId")}
    total_threads = len(threads)

    outcomes: dict[str, int] = {}
    bounced = 0
    silent_failed = 0
    human_replies = 0
    positive_replies = 0
    scores = []
    latencies_hours = []
    anonymized_themes = []

    for t in threads:
        st = (t.get("status") or "sent").lower()
        ai = t.get("aiAnalysis") or {}
        outcome = (ai.get("outcome") or "PENDING").upper()
        outcomes[outcome] = outcomes.get(outcome, 0) + 1

        if st == "bounced" or outcome.startswith("BOUNCE_"):
            bounced += 1
        elif st == "silent_failed" or outcome == "NO_REPLY_SILENT":
            silent_failed += 1
        if st in ("replied", "interview", "offer", "rejected") or outcome in (
            "OFFER", "INTERVIEW_INVITE", "POSITIVE_REPLY", "QUESTION", "REJECTION"
        ):
            human_replies += 1
        if st in ("replied", "interview", "offer") or outcome in ("OFFER", "INTERVIEW_INVITE", "POSITIVE_REPLY", "QUESTION"):
            positive_replies += 1
        if isinstance(ai.get("score"), (int, float)):
            scores.append(float(ai["score"]))

        sent_at = t.get("sentAt") or t.get("lastOutboundAt")
        in_at = t.get("lastInboundAt")
        if isinstance(sent_at, datetime) and isinstance(in_at, datetime) and in_at > sent_at:
            latencies_hours.append((in_at - sent_at).total_seconds() / 3600.0)

        if ai.get("whatWorkedOrFailed") and len(anonymized_themes) < 25:
            anonymized_themes.append(
                f"{classify_role_family(t.get('jobTitle') or '')} [{outcome}]: {scrub_pii(ai['whatWorkedOrFailed'])}"
            )

    delivered = max(0, total_threads - bounced)
    delivery_rate = round((delivered / total_threads) * 100, 1) if total_threads else 100.0
    human_reply_rate = round((human_replies / delivered) * 100, 1) if delivered else 0.0
    positive_rate = round((positive_replies / delivered) * 100, 1) if delivered else 0.0
    silent_fail_rate = round((silent_failed / total_threads) * 100, 1) if total_threads else 0.0
    responsiveness_score = compute_responsiveness_score(delivery_rate, human_reply_rate, positive_rate, silent_fail_rate)

    # 3. Corporate Gatekeeping & Contact Decay
    total_domains = db["company_domains"].count_documents({})
    blocked_domains = db["company_domains"].count_documents({"externalMailBlocked": True})
    policy_suppressions = db["outreach_suppressions"].count_documents({"scope": "domain_policy"})
    undeliverable_suppressions = db["outreach_suppressions"].count_documents({"category": "undeliverable"})

    policy_lockdown_rate = round((blocked_domains / total_domains) * 100, 1) if total_domains else 0.0
    ghost_saturation_rate = round((agency_or_poor_jd / len(jobs)) * 100, 1) if jobs else 0.0

    # Enforce k-anonymity on role-family breakdowns
    role_breakdown = []
    suppressed_segments = 0
    for rc in sorted(role_counts.values(), key=lambda x: x["count"], reverse=True):
        if len(rc["users"]) < k_min and len(distinct_job_users) >= k_min:
            suppressed_segments += 1
            continue
        role_breakdown.append({
            "role": rc["role"],
            "jobCount": rc["count"],
            "distinctUsers": len(rc["users"]),
            "avgFitScore": round(rc["scoreSum"] / rc["scoreCnt"], 1) if rc["scoreCnt"] else None,
        })

    cohort_users = len(distinct_job_users | distinct_thread_users)
    k_anonymous_satisfied = cohort_users >= k_min

    # 4. AI Market Sentiment Digest
    ai_digest = _synthesize_digest(
        days=days,
        total_jobs=len(jobs),
        total_threads=total_threads,
        responsiveness_score=responsiveness_score,
        positive_rate=positive_rate,
        silent_fail_rate=silent_fail_rate,
        policy_lockdown_rate=policy_lockdown_rate,
        ghost_saturation_rate=ghost_saturation_rate,
        role_breakdown=role_breakdown,
        rejection_themes=rejection_themes,
        anonymized_themes=anonymized_themes,
        llm_fn=llm_fn,
    )

    return {
        "periodDays": days,
        "periodStart": since,
        "generatedAt": now,
        "privacy": {
            "consentedUsers": len(consented_ids),
            "activeCohortUsers": cohort_users,
            "kThreshold": k_min,
            "kAnonymousSatisfied": k_anonymous_satisfied,
            "suppressedLowCohortSegments": suppressed_segments,
        },
        "indices": {
            "marketResponsivenessScore": responsiveness_score,
            "deliveryRate": delivery_rate,
            "humanReplyRate": human_reply_rate,
            "positiveConversionRate": positive_rate,
            "silentFailureRate": silent_fail_rate,
            "policyLockdownRate": policy_lockdown_rate,
            "ghostSpamSaturationRate": ghost_saturation_rate,
            "avgThreadScore": round(statistics.mean(scores), 1) if scores else None,
            "medianReplyLatencyHours": round(statistics.median(latencies_hours), 1) if latencies_hours else None,
        },
        "supply": {
            "totalJobs": len(jobs),
            "workModes": work_modes,
            "gccVsDomestic": gcc_stats,
            "portals": [{"portal": k, "count": v} for k, v in sorted(portal_counts.items(), key=lambda x: -x[1])],
            "roleFamilies": role_breakdown,
            "rejectionThemes": [{"reason": k, "count": v} for k, v in sorted(rejection_themes.items(), key=lambda x: -x[1])[:10]],
        },
        "demand": {
            "trackedThreads": total_threads,
            "bounced": bounced,
            "silentFailed": silent_failed,
            "humanReplies": human_replies,
            "positiveReplies": positive_replies,
            "outcomes": [{"outcome": k, "count": v} for k, v in sorted(outcomes.items(), key=lambda x: -x[1])],
        },
        "gatekeeping": {
            "totalDomainsTracked": total_domains,
            "externalMailBlockedDomains": blocked_domains,
            "domainPolicySuppressions": policy_suppressions,
            "undeliverableSuppressions": undeliverable_suppressions,
        },
        "aiDigest": ai_digest,
    }


def _synthesize_digest(*, days, total_jobs, total_threads, responsiveness_score, positive_rate,
                       silent_fail_rate, policy_lockdown_rate, ghost_saturation_rate,
                       role_breakdown, rejection_themes, anonymized_themes, llm_fn=None) -> dict:
    if total_jobs == 0 and total_threads == 0:
        return {
            "marketMood": "INSUFFICIENT_DATA",
            "headline": "Not enough outreach or job data in this window to score market sentiment.",
            "keySignals": [],
            "model": "none",
        }

    prompt = (
        "You are a labor market intelligence analyst synthesizing anonymized hiring platform telemetry.\n"
        "Return ONLY JSON: {\"marketMood\": \"BULLISH|BALANCED|COOLING|TIGHT\", "
        "\"headline\": \"1-2 sentence executive takeaway\", "
        "\"keySignals\": [\"bullet 1\", \"bullet 2\", \"bullet 3\"]}"
    )
    payload = {
        "windowDays": days,
        "totalJobs": total_jobs,
        "trackedThreads": total_threads,
        "responsivenessScore": responsiveness_score,
        "positiveConversionRate": positive_rate,
        "silentFailureRate": silent_fail_rate,
        "policyLockdownRate": policy_lockdown_rate,
        "ghostSpamRate": ghost_saturation_rate,
        "topRoles": role_breakdown[:5],
        "rejectionThemes": rejection_themes,
        "sampleOutcomes": anonymized_themes[:10],
    }

    try:
        if llm_fn is None:
            import groq_client
            raw = groq_client.call_ai_chat(
                [{"role": "system", "content": prompt}, {"role": "user", "content": json.dumps(payload)}],
                format_json=True, temperature=0.2, timeout=25, max_tokens=500,
            )
            data = groq_client.safe_parse_json(raw)
            model_used = "groq_or_ollama"
        else:
            raw = llm_fn([{"role": "system", "content": prompt}, {"role": "user", "content": json.dumps(payload)}])
            data = json.loads(raw) if isinstance(raw, str) else raw
            model_used = "custom_llm"

        mood = str(data.get("marketMood") or "BALANCED").upper()
        if mood not in ("BULLISH", "BALANCED", "COOLING", "TIGHT"):
            mood = "BALANCED"
        return {
            "marketMood": mood,
            "headline": str(data.get("headline") or "")[:400],
            "keySignals": [str(s)[:220] for s in (data.get("keySignals") or [])[:5]],
            "model": model_used,
        }
    except Exception as exc:
        log.warning("Market sentiment digest fallback: %s", exc)
        mood = "BULLISH" if responsiveness_score >= 60 else ("COOLING" if responsiveness_score < 30 else "BALANCED")
        return {
            "marketMood": mood,
            "headline": f"Market Responsiveness stands at {responsiveness_score}/100 across {total_threads} threads and {total_jobs} jobs.",
            "keySignals": [
                f"Positive conversion rate: {positive_rate}% | Silent failure rate: {silent_fail_rate}%",
                f"Corporate cold-email policy lockdown (5.7.1): {policy_lockdown_rate}%",
                f"Agency/poor-JD saturation: {ghost_saturation_rate}%",
            ],
            "model": "deterministic_fallback",
        }


def save_snapshot(db, snapshot: dict) -> str:
    res = db[SNAPSHOTS].insert_one(snapshot)
    return str(res.inserted_id)


def _json_safe(obj):
    if isinstance(obj, datetime):
        return obj.isoformat()
    if isinstance(obj, dict):
        return {k: _json_safe(v) for k, v in obj.items() if k != "_id"}
    if isinstance(obj, list):
        return [_json_safe(x) for x in obj]
    return obj


def main(argv=None) -> int:
    ap = argparse.ArgumentParser(description="Compute & store anonymized market sentiment snapshot")
    ap.add_argument("--generate", action="store_true", help="Compute and store a snapshot")
    ap.add_argument("--days", type=int, default=30, help="Lookback window in days")
    ap.add_argument("--json", action="store_true", help="Output JSON")
    args = ap.parse_args(argv)

    from mongo_client import get_db
    db = get_db()
    if db is None:
        print(json.dumps({"success": False, "error": "Database unavailable"}))
        return 1

    snap = compute_market_sentiment(db, days=max(1, min(365, args.days)))
    snap_id = save_snapshot(db, snap) if args.generate else None
    out = {"success": True, "snapshotId": snap_id, "snapshot": _json_safe(snap)}
    print(json.dumps(out))
    return 0


if __name__ == "__main__":
    sys.exit(main())
