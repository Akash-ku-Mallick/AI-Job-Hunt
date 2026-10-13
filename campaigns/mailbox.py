"""Sender mailboxes: one per user account; daily caps (conditional counters), send spacing and leases.

Credentials are not copied here: they stay in users.emailConfig (what the Email settings page saves) and are read
at send / sync time.
"""
from datetime import timedelta

from . import schedule as sch
from .store import COUNTERS, DEFAULT_MAILBOX_LIMITS, MAILBOXES, now, to_oid

IMAP_HOSTS = {"smtp.gmail.com": "imap.gmail.com", "smtp.office365.com": "outlook.office365.com",
              "smtp-mail.outlook.com": "outlook.office365.com", "smtp.mail.yahoo.com": "imap.mail.yahoo.com",
              "smtp.zoho.com": "imap.zoho.com", "smtp.zoho.in": "imap.zoho.in"}


def user_email_config(db, user_id):
    """(cfg, sender_name) for the user, using automation's rules (email_config.json only for the primary user)."""
    from automation import outreach as ao
    user = db["users"].find_one({"_id": to_oid(user_id)}) or {}
    cfg = ao.load_user_email_config(user, ao.is_primary_user(user_id, db))
    return cfg or {}, user.get("name") or ""


def smtp_ready(cfg):
    return all((cfg or {}).get(k) for k in ("host", "email", "password"))


def imap_settings(cfg):
    """(host, port, user, password) for reading replies, or None. Same app password as SMTP for Gmail/Outlook."""
    cfg = cfg or {}
    if not (cfg.get("email") and cfg.get("password")):
        return None
    host = cfg.get("imapHost") or IMAP_HOSTS.get((cfg.get("host") or "").lower())
    if not host:
        smtp_host = (cfg.get("host") or "").lower()
        host = smtp_host.replace("smtp.", "imap.", 1) if smtp_host.startswith("smtp.") else None
    if not host:
        return None
    return host, int(cfg.get("imapPort") or 993), cfg.get("imapUser") or cfg["email"], cfg["password"]


def get_or_create(db, user_id, cfg=None):
    """The user's mailbox document for the address in their email settings (None without settings)."""
    if cfg is None:
        cfg, _ = user_email_config(db, user_id)
    email = ((cfg or {}).get("email") or "").strip().lower()
    if not email:
        return None
    uid = to_oid(user_id)
    db[MAILBOXES].update_one(
        {"userId": uid, "email": email},
        {"$setOnInsert": {"provider": "gmail" if "gmail" in (cfg.get("host") or "") else "smtp",
                          "limits": dict(DEFAULT_MAILBOX_LIMITS), "timezone": "Asia/Kolkata", "status": "active",
                          "send": {"nextSendAt": None}, "sync": {}, "createdAt": now()}},
        upsert=True)
    return db[MAILBOXES].find_one({"userId": uid, "email": email})


def limits(mailbox):
    out = dict(DEFAULT_MAILBOX_LIMITS)
    out.update({k: v for k, v in ((mailbox or {}).get("limits") or {}).items() if v is not None})
    return out


def counter_key(kind, oid, day):
    return f"{kind}:{oid}:{day}"


def reserve(db, key, cap):
    """Atomically take one unit of today's cap. False when the cap is reached."""
    cap = int(cap or 0)
    if cap <= 0:
        return False
    db[COUNTERS].update_one({"_id": key}, {"$setOnInsert": {"count": 0, "createdAt": now()}}, upsert=True)
    return db[COUNTERS].find_one_and_update({"_id": key, "count": {"$lt": cap}}, {"$inc": {"count": 1}}) is not None


def release(db, key):
    db[COUNTERS].update_one({"_id": key, "count": {"$gt": 0}}, {"$inc": {"count": -1}})


def used(db, key):
    doc = db[COUNTERS].find_one({"_id": key})
    return int((doc or {}).get("count") or 0)


def reserve_send(db, mailbox, campaign, at=None):
    """Takes one unit of both the mailbox and the campaign daily cap. Returns (keys, reason): keys to release if
    the send then fails, or (None, reason) when a cap is full."""
    at = at or now()
    mb_day = sch.local_day_key(at, mailbox.get("timezone") or "UTC")
    cp_day = sch.local_day_key(at, (campaign.get("settings") or {}).get("timezone") or "UTC")
    mb_key = counter_key("mbx", mailbox["_id"], mb_day)
    cp_key = counter_key("cmp", campaign["_id"], cp_day)
    if not reserve(db, mb_key, limits(mailbox)["dailyCap"]):
        return None, f"Mailbox daily cap reached ({limits(mailbox)['dailyCap']})"
    if not reserve(db, cp_key, (campaign.get("settings") or {}).get("dailyCap")):
        release(db, mb_key)
        return None, f"Campaign daily cap reached ({(campaign.get('settings') or {}).get('dailyCap')})"
    return (mb_key, cp_key), ""


def claim_send_slot(db, mailbox_id, owner, at=None, lease_sec=120):
    """Only one sender per mailbox at a time, and never before mailbox.send.nextSendAt (spacing between emails).
    Returns the mailbox document when claimed, else None."""
    at = at or now()
    return db[MAILBOXES].find_one_and_update(
        {"_id": mailbox_id, "status": {"$ne": "paused"},
         "$and": [{"$or": [{"send.nextSendAt": None}, {"send.nextSendAt": {"$lte": at}}]},
                  {"$or": [{"send.leaseUntil": None}, {"send.leaseUntil": {"$exists": False}},
                           {"send.leaseUntil": {"$lte": at}}, {"send.leaseOwner": owner}]}]},
        {"$set": {"send.leaseOwner": owner, "send.leaseUntil": at + timedelta(seconds=lease_sec)}},
        return_document=True)


def finish_send_slot(db, mailbox, owner, sent=True, rng=None):
    """Releases the lease; after a real send the next one waits a random gap (minGapSec..maxGapSec)."""
    lim = limits(mailbox)
    update = {"send.leaseOwner": None, "send.leaseUntil": None}
    if sent:
        update["send.nextSendAt"] = now() + timedelta(seconds=sch.jitter_seconds(lim["minGapSec"], lim["maxGapSec"], rng))
        update["send.lastSentAt"] = now()
    db[MAILBOXES].update_one({"_id": mailbox["_id"], "send.leaseOwner": owner}, {"$set": update})
