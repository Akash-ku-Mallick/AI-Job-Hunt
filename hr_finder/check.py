"""check_email: "Check deliverability" for one address (dashboard button, MCP verify tool).

Verifalia first (cached 30 days, free plan 25 a day); when it is not set up or out of credits, our own SMTP probe.
The result is recorded on the contact (hr_contacts verification fields, the same ones the background check
writes), so every screen shows the same label afterwards.
"""
from . import contacts as C
from . import store, tasks, verify, verifalia


def _db():
    import mongo_client
    return mongo_client.get_db()


def check_email(email, contact_id=None, force=False, db=None, job_ref=None, user_id=None):
    """-> {ok, email, label, provider, cached, reason, evidence, saved, verifalia: {usedToday, dailyCap, ...}}"""
    db = db if db is not None else _db()
    email = (email or "").strip().lower()
    if "@" not in email:
        return {"ok": False, "error": "not an email address"}
    res, why = (verifalia.check(email, db=db, force=force) if verify.verifalia_enabled()
                else (None, verifalia.unavailable_reason(db)))
    note = None
    if res is None:
        note = f"Verifalia not used: {why}" if why else None
        res = verify.smtp_candidates([email])[0]
        res["provider"] = "smtp"
    evidence = [tasks._evidence_line(res)] + ([note] if note else [])

    saved = False
    doc = None
    if contact_id:
        try:
            doc = db[store.CONTACTS].find_one({"_id": store.to_oid(contact_id)})
        except Exception:  # noqa: BLE001
            doc = None
    if doc is None:
        doc = store.find_by_email(db, email)
    if doc is not None and email in C.doc_emails(doc) + [(doc.get("verifiedEmail") or "").lower()]:
        tasks._save_check(db, doc, tasks._verification_fields(res), evidence)
        store.invalidate_company(None, doc.get("normalized_company"))
        saved = True

    reason = tasks._label_reason(res)
    store.update_job_check(db, user_id, job_ref, email, res["label"], reason, evidence)
    return {"ok": True, "email": email, "label": res["label"], "provider": res.get("provider"),
            "cached": bool(res.get("cached")), "classification": res.get("classification"),
            "status": res.get("status"), "flags": res.get("flags") or [], "reason": reason,
            "evidence": evidence, "saved": saved, "verifalia": verifalia.status(db)}
