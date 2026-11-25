"""Delivery intelligence feedback handler.

Updates MongoDB collections (hr_contacts, company_domains, outreach_suppressions, jobs)
based on classified bounce outcomes.
"""
import sys
from typing import Any, Dict, Optional
from bson import ObjectId

from .. import contacts as C
from .. import store
from .bounce import (
    CATEGORY_UNDELIVERABLE,
    CATEGORY_POLICY_BLOCKED,
    CATEGORY_SENDER_BLOCKED,
    CATEGORY_TEMPORARILY_UNAVAILABLE,
    CATEGORY_UNKNOWN,
)


def record_bounce(
    db: Any,
    bounce_info: Dict[str, Any],
    user_id: Optional[Any] = None,
    job_ref: Optional[str] = None,
    source: str = "bounce",
) -> Dict[str, Any]:
    """Apply delivery intelligence feedback from a classified bounce.

    Updates:
    1. hr_contacts: Adds a `delivery` object without overwriting pre-send verification audit.
    2. outreach_suppressions: Adds exact_email or domain_policy suppression.
    3. company_domains: Downgrades / invalidates pattern on 5.1.1, or flags externalMailBlocked on 5.7.1.
    4. jobs: Updates saved recruiter finder status and active job outreach state.
    """
    if db is None:
        return {"ok": False, "reason": "Database unavailable"}

    recipient = (bounce_info.get("recipient") or "").strip().lower()
    if not recipient or "@" not in recipient:
        return {"ok": False, "reason": "No valid recipient email in bounce info"}

    category = bounce_info.get("category") or CATEGORY_UNKNOWN
    smtp_code = bounce_info.get("smtpCode") or "5.0.0"
    diagnostic = bounce_info.get("diagnostic") or ""
    provider = bounce_info.get("provider") or "unknown"
    domain = C.email_domain(recipient)
    uid = store.to_oid(user_id)
    now = C.utcnow()

    delivery_subdoc = {
        "status": "failed",
        "category": category,
        "smtpCode": smtp_code,
        "diagnostic": diagnostic,
        "provider": provider,
        "lastAttemptAt": now,
        "source": source,
    }

    # ---------------- 1. Update hr_contacts ----------------
    contact_doc = store.find_by_email(db, recipient)
    pattern_invalidated = None
    first_name = None
    last_name = None
    norm_comp = None

    if contact_doc:
        first_name = contact_doc.get("firstName")
        last_name = contact_doc.get("lastName")
        norm_comp = contact_doc.get("normalized_company")

        update_fields: Dict[str, Any] = {
            "delivery": delivery_subdoc,
            "deliveryStatus": category,
            "updated_at": now,
        }

        if category == CATEGORY_UNDELIVERABLE:
            # Mailbox does NOT exist: mark label invalid, preserve verification audit
            update_fields["emailLabel"] = "invalid"
            db[store.CONTACTS].update_one(
                {"_id": contact_doc["_id"]},
                {
                    "$set": update_fields,
                    "$addToSet": {
                        "rejectedEmails": recipient,
                        "emailEvidence": f"Delivery failed: mailbox does not exist ({smtp_code} - {diagnostic[:100]})",
                    },
                },
            )
        elif category == CATEGORY_POLICY_BLOCKED:
            # Recipient org policy / tenant transport rule:
            # DO NOT mark contact invalid: the recipient exists!
            db[store.CONTACTS].update_one(
                {"_id": contact_doc["_id"]},
                {
                    "$set": update_fields,
                    "$addToSet": {
                        "emailEvidence": f"Delivery blocked: recipient tenant policy / transport rule ({smtp_code} - {diagnostic[:100]})",
                    },
                },
            )
        elif category == CATEGORY_SENDER_BLOCKED:
            # Sender reputation / anti-spam firewall:
            db[store.CONTACTS].update_one(
                {"_id": contact_doc["_id"]},
                {
                    "$set": update_fields,
                    "$addToSet": {
                        "emailEvidence": f"Delivery blocked: sender reputation / anti-spam firewall ({smtp_code} - {diagnostic[:100]})",
                    },
                },
            )
        else:
            db[store.CONTACTS].update_one(
                {"_id": contact_doc["_id"]},
                {"$set": update_fields},
            )

    # ---------------- 2. Update outreach_suppressions ----------------
    try:
        suppressions_coll = "outreach_suppressions"
        if category == CATEGORY_UNDELIVERABLE:
            # Undeliverable bounces are global (userId: None) so all campaigns & users avoid repeat bounces
            db[suppressions_coll].update_one(
                {"userId": None, "email": recipient},
                {
                    "$set": {
                        "userId": None,
                        "email": recipient,
                        "domain": domain,
                        "scope": "exact_email",
                        "category": category,
                        "smtpCode": smtp_code,
                        "reason": diagnostic or "Mailbox does not exist (5.1.1)",
                        "at": now,
                        "updatedAt": now,
                    }
                },
                upsert=True,
            )
        elif category == CATEGORY_POLICY_BLOCKED and domain and not C.is_free_mail(domain):
            db[suppressions_coll].update_one(
                {"userId": None, "domain": domain, "scope": "domain_policy"},
                {
                    "$set": {
                        "userId": None,
                        "domain": domain,
                        "scope": "domain_policy",
                        "category": category,
                        "smtpCode": smtp_code,
                        "reason": "Organization policy blocks cold external mail (5.7.1)",
                        "at": now,
                        "updatedAt": now,
                    }
                },
                upsert=True,
            )
        elif category == CATEGORY_UNKNOWN:
            db[suppressions_coll].update_one(
                {"userId": None, "email": recipient},
                {
                    "$set": {
                        "userId": None,
                        "email": recipient,
                        "domain": domain,
                        "scope": "exact_email",
                        "category": category,
                        "smtpCode": smtp_code,
                        "reason": diagnostic or "bounce",
                        "at": now,
                        "updatedAt": now,
                    }
                },
                upsert=True,
            )
    except Exception as e:
        print(f"[hr_finder.delivery] suppression update failed: {e}", file=sys.stderr)

    # ---------------- 3. Update company_domains (Pattern Downgrading & Policy Flagging) ----------------
    domain_policy_flagged = False
    if domain and not C.is_free_mail(domain):
        # Look up company domain document
        domain_query: Dict[str, Any] = {"domain": domain}
        if norm_comp:
            domain_query = {"$or": [{"domain": domain}, {"normalized_company": norm_comp}]}
        cd_doc = db[store.DOMAINS].find_one(domain_query)

        if cd_doc:
            cd_norm = cd_doc.get("normalized_company") or norm_comp
            cd_patterns = list(cd_doc.get("patterns") or [])

            if category == CATEGORY_UNDELIVERABLE:
                # Identify pattern that generated this email
                matched_pat = None
                if first_name and last_name:
                    matched_pat = C.derive_pattern(first_name, last_name, recipient)

                # Fallback: check against each known pattern in the doc
                if not matched_pat:
                    local_part = recipient.split("@")[0]
                    for p_item in cd_patterns:
                        p_str = p_item.get("pattern", "")
                        # e.g. if local_part has a dot and pattern is {first}.{last}
                        if "." in local_part and p_str == "{first}.{last}":
                            matched_pat = p_str
                            break

                if matched_pat:
                    pattern_invalidated = matched_pat
                    # Invalidate or decrement pattern confidence
                    for p_item in cd_patterns:
                        if p_item.get("pattern") == matched_pat:
                            p_item["bouncedCount"] = int(p_item.get("bouncedCount") or 0) + 1
                            p_item["status"] = "invalidated"
                            p_item["verifiedCount"] = max(0, int(p_item.get("verifiedCount") or 0) - 1)

                    db[store.DOMAINS].update_one(
                        {"_id": cd_doc["_id"]},
                        {
                            "$set": {
                                "patterns": cd_patterns,
                                "updatedAt": now,
                            }
                        },
                    )
                    if cd_norm:
                        store.invalidate_company(None, cd_norm)

            elif category == CATEGORY_POLICY_BLOCKED:
                domain_policy_flagged = True
                db[store.DOMAINS].update_one(
                    {"_id": cd_doc["_id"]},
                    {
                        "$set": {
                            "externalMailBlocked": True,
                            "policyNote": "Recipient organization blocks external cold mail (5.7.1)",
                            "updatedAt": now,
                        }
                    },
                )
                if cd_norm:
                    store.invalidate_company(None, cd_norm)

    # ---------------- 4. Update jobs collection ----------------
    job_filter: Dict[str, Any] = {}
    if job_ref:
        job_filter = {"ReferenceURL": job_ref}
    elif contact_doc and contact_doc.get("company_name"):
        job_filter = {
            "Company": contact_doc.get("company_name"),
            "sent_emails": recipient,
        }

    if job_filter:
        if uid:
            job_filter["userId"] = uid

        job_updates: Dict[str, Any] = {
            "updated_at": now,
        }

        if category == CATEGORY_UNDELIVERABLE:
            job_updates["Status"] = "Delivery Failed"
            job_updates["recruiterFinder.emailLabel"] = "invalid"
            job_updates["recruiterFinder.reason"] = f"Delivery failed: mailbox does not exist ({smtp_code})"
            job_updates["recruiterFinder.delivery"] = delivery_subdoc
        elif category == CATEGORY_POLICY_BLOCKED:
            job_updates["recruiterFinder.delivery"] = delivery_subdoc
            # Add warning to recruiterFinder
            warning_msg = "Recipient organization blocks external mail (5.7.1). Outreach via LinkedIn recommended."
            db["jobs"].update_many(
                job_filter,
                {
                    "$set": job_updates,
                    "$addToSet": {"recruiterFinder.warnings": warning_msg},
                },
            )
            job_filter = {}  # already updated with $addToSet
        elif category == CATEGORY_SENDER_BLOCKED:
            job_updates["recruiterFinder.delivery"] = delivery_subdoc
            warning_msg = "Delivery blocked by recipient spam filter (5.7.x). Check your sending configuration."
            db["jobs"].update_many(
                job_filter,
                {
                    "$set": job_updates,
                    "$addToSet": {"recruiterFinder.warnings": warning_msg},
                },
            )
            job_filter = {}

        if job_filter:
            db["jobs"].update_many(job_filter, {"$set": job_updates})

    return {
        "ok": True,
        "recipient": recipient,
        "category": category,
        "smtpCode": smtp_code,
        "provider": provider,
        "patternInvalidated": pattern_invalidated,
        "domainPolicyFlagged": domain_policy_flagged,
    }
