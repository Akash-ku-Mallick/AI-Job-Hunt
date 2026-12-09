"""Drafts for campaign steps and replies: AI (outreach_writer) first, the step's template as the fallback.

A draft records which thread message it was written against (basedOnMessageId). If the thread changes before
it is sent (a reply arrived), the draft is stale and is never sent.
"""
import logging

from . import transport
from .store import DRAFTS, DRAFT_APPROVED, DRAFT_PENDING, DRAFT_STALE, MESSAGES, now

log = logging.getLogger("campaigns")

RECENT = 10


def ai_write(kind, job, candidate, recruiter=None, previous=None, samples=None, recent_drafts=None):
    """outreach_writer.write_message; a separate function so tests can replace it."""
    import outreach_writer
    return outreach_writer.write_message(kind, job, candidate, recruiter=recruiter, previous=previous,
                                         samples=samples, recent_drafts=recent_drafts)


def candidate_for(user):
    import outreach_writer
    return outreach_writer.load_candidate(user)


def template_values(enrollment, campaign, user, contact_doc=None):
    c = enrollment.get("contact") or {}
    first = (c.get("firstName") or "").strip() or "there"
    hook = ((contact_doc or {}).get("aiHook") or "").strip()
    return {
        "firstName": first, "lastName": c.get("lastName") or "",
        "fullName": " ".join(x for x in (c.get("firstName"), c.get("lastName")) if x) or first,
        "company": c.get("company") or "your company", "title": c.get("title") or "",
        "role": ((campaign.get("goal") or {}).get("role")) or "a role on your team",
        "senderName": (user or {}).get("name") or "",
        "intentHook": hook,
    }


def fill(text, values):
    out = text or ""
    for k, v in values.items():
        out = out.replace("{" + k + "}", str(v or "")).replace("{{" + k + "}}", str(v or ""))
    return out.replace("{{", "{").replace("}}", "}")


def job_for(enrollment, campaign, contact_doc=None):
    goal = campaign.get("goal") or {}
    c = enrollment.get("contact") or {}
    desc = (goal.get("pitch") or "").strip()
    if c.get("title"):
        desc += f"\n\nThe recipient works at {c.get('company') or 'the company'} as: {c['title']}"
    if (contact_doc or {}).get("aiHook"):
        desc += f"\n\nSignal hook: {contact_doc['aiHook']}"
    open_jobs = [j for j in ((contact_doc or {}).get("openJobsMatched") or []) if j]
    if open_jobs:
        desc += f"\nMatched open roles at company: {', '.join(open_jobs[:3])}"
    return {"title": goal.get("role") or "", "company": c.get("company") or "", "description": desc.strip()}


def thread_messages(db, thread):
    if not thread:
        return []
    return list(db[MESSAGES].find({"threadId": thread["_id"], "status": {"$in": ["sent", "received"]}}).sort("at", 1))


def last_outbound(msgs):
    outs = [m for m in msgs if m.get("direction") == "out"]
    return outs[-1] if outs else None


def recent_bodies(db, user_id):
    docs = db[DRAFTS].find({"userId": user_id, "body": {"$exists": True}}).sort("createdAt", -1).limit(RECENT)
    return [d.get("body") or "" for d in docs if d.get("body")]


def step_kind(step, step_index, thread):
    if (step or {}).get("type") == "linkedin_task":
        return "linkedin_note"
    return "email" if step_index == 0 or not thread else "followup"


def write_step(db, enrollment, campaign, step, step_index, thread, user):
    """{subject, body, source, kind} for one sequence step."""
    kind = step_kind(step, step_index, thread)
    contact_doc = db["hr_contacts"].find_one(
        {"_id": enrollment.get("contactId")},
        {"aiHook": 1, "intentTemperature": 1, "intentSignals": 1, "openJobsMatched": 1},
    ) if enrollment.get("contactId") else None
    values = template_values(enrollment, campaign, user, contact_doc=contact_doc)
    tpl = (step or {}).get("template") or {}
    tpl_subject, tpl_body = fill(tpl.get("subject"), values).strip(), fill(tpl.get("body"), values).strip()
    msgs = thread_messages(db, thread)
    prev = last_outbound(msgs)
    mode = ((step or {}).get("ai") or {}).get("mode") or "ai"
    result = None
    if mode == "ai":
        try:
            res = ai_write(kind, job_for(enrollment, campaign, contact_doc=contact_doc), candidate_for(user),
                           recruiter={"name": " ".join(x for x in ((enrollment.get("contact") or {}).get("firstName"),
                                                                    (enrollment.get("contact") or {}).get("lastName")) if x),
                                      "title": (enrollment.get("contact") or {}).get("title") or ""},
                           previous=({"subject": prev.get("subject"), "body": prev.get("bodyText"),
                                      "sentAt": str(prev.get("at") or "")} if prev else None),
                           samples=(user or {}).get("writingSamples") or [],
                           recent_drafts=recent_bodies(db, enrollment.get("userId")))
            if res and (res.get("body") or "").strip():
                # the writer's own template fallback is weaker than a template the user wrote for this step
                if res.get("source") == "template" and tpl_body:
                    result = None
                else:
                    result = {"subject": res.get("subject") or "", "body": res["body"].strip(),
                              "source": res.get("source") or "ai"}
        except Exception as e:  # noqa: BLE001 - writing must never stop the scheduler
            log.warning("AI draft failed for enrollment %s: %s", enrollment.get("_id"), e)
    if result is None:
        if tpl_body:
            result = {"subject": tpl_subject, "body": tpl_body, "source": "template"}
        else:
            name = values["senderName"]
            body = (f"Hi {values['firstName']},\n\nI am interested in {values['role']} at {values['company']} and "
                    f"would value a short conversation about it.\n\nBest,\n{name}").strip()
            result = {"subject": tpl_subject or f"{values['role']} at {values['company']}", "body": body,
                      "source": "default"}
    if kind == "followup" and thread:
        result["subject"] = transport.reply_subject(thread.get("subject"))  # same thread, always
    elif kind == "linkedin_note":
        result["subject"] = ""
    elif not (result.get("subject") or "").strip():
        result["subject"] = tpl_subject or f"{values['role']} at {values['company']}"
    result["kind"] = kind
    return result


def write_reply(db, enrollment, campaign, thread, inbound, user):
    msgs = thread_messages(db, thread)
    prev = last_outbound(msgs)
    try:
        res = ai_write("reply", job_for(enrollment, campaign), candidate_for(user),
                       recruiter={"name": inbound.get("fromName") or "", "title": (enrollment.get("contact") or {}).get("title") or ""},
                       previous={"subject": inbound.get("subject") or thread.get("subject"),
                                 "body": inbound.get("newText") or inbound.get("bodyText") or "",
                                 "ourMessage": (prev or {}).get("bodyText") or ""},
                       samples=(user or {}).get("writingSamples") or [])
        body, source = (res.get("body") or "").strip(), res.get("source") or "ai"
    except Exception as e:  # noqa: BLE001
        log.warning("AI reply draft failed: %s", e)
        body, source = "", "default"
    if not body:
        first = (inbound.get("fromName") or "").split(" ")[0] or "there"
        body = (f"Hi {first},\n\nThank you for getting back to me. Happy to share anything that helps.\n\n"
                f"Best,\n{(user or {}).get('name') or ''}").strip()
        source = "default"
    return {"subject": transport.reply_subject(thread.get("subject")), "body": body, "source": source, "kind": "reply"}


def save(db, enrollment, written, status, step=None, step_index=None, thread=None, in_reply_to_message=None):
    doc = {
        "userId": enrollment["userId"], "campaignId": enrollment["campaignId"], "enrollmentId": enrollment["_id"],
        "threadId": (thread or {}).get("_id"), "kind": written["kind"],
        "stepId": (step or {}).get("stepId"), "stepIndex": step_index,
        "inReplyToMessageId": (in_reply_to_message or {}).get("_id"),
        "basedOnMessageId": (thread or {}).get("lastMessageId"),
        "subject": written.get("subject") or "", "body": written["body"], "source": written.get("source"),
        "status": status, "editedByUser": False, "createdAt": now(), "updatedAt": now(),
    }
    doc["_id"] = db[DRAFTS].insert_one(doc).inserted_id
    return doc


def is_stale(draft, thread):
    """The thread got a new message after this draft was written."""
    return (thread or {}).get("lastMessageId") != draft.get("basedOnMessageId")


def mark_stale(db, enrollment_id, kinds=("email", "followup", "linkedin_note")):
    db[DRAFTS].update_many({"enrollmentId": enrollment_id, "kind": {"$in": list(kinds)},
                            "status": {"$in": [DRAFT_PENDING, DRAFT_APPROVED]}},
                           {"$set": {"status": DRAFT_STALE, "updatedAt": now()}})
