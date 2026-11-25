"""automation_queue: one item per (userId, jobRef), with guarded status transitions."""
from datetime import datetime

from bson import ObjectId

from .db import get_db
from .settings import QUEUE, company_key, to_oid

STATUSES = ("pending_email", "pending_approval", "approved", "sending", "sent", "skipped", "failed")
OPEN_STATUSES = ("pending_email", "pending_approval", "approved")
FINAL_STATUSES = ("sent", "skipped")

# from-status -> allowed to-statuses. "sent" and "skipped" are final.
TRANSITIONS = {
    "pending_email": {"pending_approval", "approved", "skipped", "sending", "failed"},
    "pending_approval": {"pending_approval", "pending_email", "approved", "skipped", "sending", "failed"},
    "approved": {"sending", "skipped", "pending_approval", "failed"},
    "sending": {"sent", "failed", "approved"},
    "failed": {"approved", "pending_approval", "pending_email", "skipped"},
    "sent": set(),
    "skipped": set(),
}

_indexes_done = set()


def ensure_indexes(db=None):
    db = db if db is not None else get_db()
    if db is None or id(db) in _indexes_done:
        return
    specs = [
        (QUEUE, [("userId", 1), ("jobRef", 1)], {"unique": True}),
        (QUEUE, [("userId", 1), ("status", 1), ("createdAt", -1)], {}),
        ("automation_commands", [("userId", 1), ("consumedAt", 1)], {}),
        ("automation_runs", [("userId", 1), ("startedAt", -1)], {}),
    ]
    for coll, keys, opts in specs:
        try:
            db[coll].create_index(keys, **opts)
        except Exception as e:  # e.g. the dashboard created the same keys under another name
            import logging
            logging.getLogger("automation").debug("create_index %s %s: %s", coll, keys, e)
    _indexes_done.add(id(db))


def item_oid(item_id):
    if isinstance(item_id, dict):
        item_id = item_id.get("_id")
    return item_id if isinstance(item_id, ObjectId) else ObjectId(str(item_id))


def get_item(item_id, db=None):
    db = db if db is not None else get_db()
    try:
        return db[QUEUE].find_one({"_id": item_oid(item_id)})
    except Exception:
        return None


def find_item(user_id, job_ref, db=None):
    db = db if db is not None else get_db()
    return db[QUEUE].find_one({"userId": to_oid(user_id), "jobRef": job_ref})


def upsert_item(user_id, job_ref, fields, db=None):
    """Creates the item or updates it in place; never creates a second item for the same job.
    An item already in a final state (sent/skipped) keeps its status."""
    db = db if db is not None else get_db()
    now = datetime.utcnow()
    fields = {k: v for k, v in dict(fields).items() if k not in ("_id", "userId", "jobRef", "createdAt")}
    if "company" in fields:
        fields["normalizedCompany"] = company_key(fields.get("company"))
    existing = find_item(user_id, job_ref, db)
    if existing and existing.get("status") in FINAL_STATUSES:
        fields.pop("status", None)
    fields["updatedAt"] = now
    on_insert = {"userId": to_oid(user_id), "jobRef": job_ref, "createdAt": now}
    for key, default in (("telegramMessageId", None), ("sentAt", None), ("error", None),
                         ("contactEmail", None), ("contactName", None), ("emailVerified", False),
                         ("resumeUrl", None), ("reason", ""), ("status", "pending_approval")):
        if key not in fields:
            on_insert[key] = default
    db[QUEUE].update_one({"userId": to_oid(user_id), "jobRef": job_ref},
                         {"$set": fields, "$setOnInsert": on_insert}, upsert=True)
    return find_item(user_id, job_ref, db)


def can_transition(current, new):
    return new in TRANSITIONS.get(current, set())


def set_status(item_id, status, db=None, expect=None, **fields):
    """Moves an item to `status` if the transition is allowed. Returns the updated item or None.
    expect: {field: value} the item must still have (compare-and-set on what the caller read, e.g. its status
    and contactEmail), so a change someone made in the meantime is never overwritten."""
    if status not in STATUSES:
        raise ValueError(f"Unknown queue status: {status}")
    db = db if db is not None else get_db()
    oid = item_oid(item_id)
    allowed_from = [s for s, targets in TRANSITIONS.items() if status in targets]
    update = dict(fields)
    update.update(status=status, updatedAt=datetime.utcnow())
    if "company" in update:
        update["normalizedCompany"] = company_key(update["company"])
    flt = {"_id": oid, "status": {"$in": allowed_from}}
    if expect:
        flt = {"$and": [flt, dict(expect)]}
    res = db[QUEUE].update_one(flt, {"$set": update})
    if not getattr(res, "matched_count", 0):
        return None
    return db[QUEUE].find_one({"_id": oid})


def claim_for_sending(item_id, db=None, from_statuses=("approved", "pending_approval", "failed"), contact_email=None):
    """Atomically moves an item to `sending` so two senders never send the same item. With contact_email, only
    while the item still has that address (it was not changed after the sender read it)."""
    db = db if db is not None else get_db()
    flt = {"_id": item_oid(item_id), "status": {"$in": list(from_statuses)}}
    if contact_email is not None:
        flt["contactEmail"] = contact_email
    return db[QUEUE].find_one_and_update(
        flt,
        {"$set": {"status": "sending", "updatedAt": datetime.utcnow()}},
        return_document=True,
    )


def list_items(user_id=None, status=None, limit=20, db=None):
    db = db if db is not None else get_db()
    q = {}
    if user_id is not None:
        q["userId"] = to_oid(user_id)
    if status:
        q["status"] = {"$in": list(status)} if isinstance(status, (list, tuple, set)) else status
    return list(db[QUEUE].find(q).sort("createdAt", -1).limit(int(limit)))


def status_counts(user_id, db=None):
    db = db if db is not None else get_db()
    return {s: db[QUEUE].count_documents({"userId": to_oid(user_id), "status": s}) for s in STATUSES}


def queued_job_refs(user_id, job_refs, db=None):
    db = db if db is not None else get_db()
    if not job_refs:
        return set()
    return {d["jobRef"] for d in db[QUEUE].find({"userId": to_oid(user_id), "jobRef": {"$in": list(job_refs)}},
                                                  {"jobRef": 1})}
