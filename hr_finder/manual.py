"""add_email: a recruiter address the user typed in by hand for a job ("Add email" on the job card).

The contact goes into the shared hr_contacts pool (contactSource "manual", label "untested"), ranks first in
later lookups for that company, and becomes the job's saved finder result. With check=True it is checked right
away (Verifalia when set up, else our SMTP probe), which may change the label.
"""
import re

import mongo_client

from . import contacts as C
from . import result as R
from . import store

EMAIL_RE = re.compile(r"^[^\s@]+@[^\s@]+\.[^\s@]{2,}$")


def add_email(job_ref, user_id, email, name="", title="", linkedin_url="", check=True, db=None):
    """-> {ok, result (finder result shape), error?}"""
    db = db if db is not None else mongo_client.get_db()
    email = (email or "").strip().lower()
    if not EMAIL_RE.match(email):
        return {"ok": False, "error": "not a valid email address"}
    uid = store.to_oid(user_id) if user_id else None
    job = db["jobs"].find_one({"ReferenceURL": job_ref, **({"userId": uid} if uid is not None else {})})
    if not job:
        return {"ok": False, "error": "job not found"}
    company = str(job.get("Company") or "").strip()
    norm = mongo_client.normalize_company_name(company)
    parts = [p for p in re.split(r"\s+", (name or "").strip()) if p]
    first, last = (parts[0], " ".join(parts[1:])) if parts else (None, "")

    doc = store.find_by_email(db, email)
    evidence = ["added by hand on the job card"]
    if doc is None:
        doc = store.new_contact_doc(uid, company, norm, first, last, email, "untested", "manual", evidence,
                                    title=(title or "").strip(), linkedin_url=(linkedin_url or "").strip())
        store.insert_contact(db, doc, dedupe=False)
    else:
        fields = {"contactSource": "manual", "updated_at": C.utcnow()}
        if first and not C.has_real_name(doc):
            fields.update(firstName=first, lastName=last)
        if title and not doc.get("job_title"):
            fields["job_title"] = title.strip()
        if linkedin_url and not doc.get("linkedinUrl"):
            fields["linkedinUrl"] = linkedin_url.strip()
        db[store.CONTACTS].update_one({"_id": doc["_id"]}, {"$set": fields, "$addToSet": {"emailEvidence": evidence[0]}})
        doc.update(fields)
    store.invalidate_company(None, norm)

    res = R.blank()
    res["company"].update(name=company or None, normalized=norm or None)
    res.update(found=True, emailLabel=C.label_for(doc, email) or "untested", contact=R.contact_view(doc, email),
               reason="address you added by hand", evidence=list(evidence))
    res["pass"] = "manual"
    if check:
        from .check import check_email
        out = check_email(email, contact_id=str(doc["_id"]), db=db)
        if out.get("ok"):
            res.update(emailLabel=out["label"], reason=f"address you added by hand; {out['reason']}",
                       evidence=out["evidence"] + evidence)
    R.finalize(res)
    store.save_job_result(db, uid, job_ref, res)
    return {"ok": True, "result": res}
