"""One automation run for one user: scrape -> JD automation -> contact -> auto-send or queue."""
import json
import logging
import os
import re
import threading
from datetime import datetime, timedelta

from .db import ROOT_DIR, get_db, is_dry_run
from . import contacts
from . import outreach
from . import queue as q
from . import settings as st
from .util import PidLock, RUN_LOCK_FILE, dashboard_pipeline_running, python_cmd

log = logging.getLogger("automation")

SCRAPE_TIMEOUT = 90 * 60
JD_PARSER_TIMEOUT = 180
AUTH_LINE_RE = re.compile(r"^\[AUTH_REQUIRED\]\s*([\w-]+):\s*(.*)$", re.MULTILINE)
SUMMARY_RE = re.compile(r"Raw Scraped:\s*(\d+)\s*\|\s*Qualified:\s*(\d+)")
SCRAPE_LOG = os.path.join(ROOT_DIR, "logs", "automation_scrape.log")

_run_mutex = threading.Lock()


class NullNotifier:
    def run_summary(self, user_id, status, summary):
        pass

    def auth_required(self, user_id, providers, message):
        pass

    def auto_sent(self, item):
        pass

    def new_item(self, item):
        pass


def parse_auth_lines(output):
    """[(provider, message)] from the pipeline's [AUTH_REQUIRED] lines."""
    return [(m.group(1).lower(), m.group(2).strip()) for m in AUTH_LINE_RE.finditer(output or "")]


def parse_jd_output(stdout):
    """The JSON object jd_parser.py prints (same parsing as scraper_pipeline.run_auto_apply_for_job)."""
    if not stdout:
        return {}
    start, end = stdout.find("{"), stdout.rfind("}")
    if start == -1 or end == -1:
        return {}
    try:
        return json.loads(stdout[start:end + 1])
    except ValueError:
        return {}


def run_scraper(user_id, sources, max_jobs):
    """Runs scraper_pipeline.py (no --auto-apply) and returns (returncode, output)."""
    from scraper_engine.utils import run_cmd
    cmd = [python_cmd(), "-u", os.path.join(ROOT_DIR, "scraper_pipeline.py"), "--workers", "3",
           "--sources", *sources, "--user-id", str(user_id), "--max-jobs-per-source", str(max_jobs)]
    env = dict(os.environ, PYTHONIOENCODING="utf-8")
    log.info("Starting scrape for %s: %s", user_id, " ".join(sources))
    res = run_cmd(cmd, timeout=SCRAPE_TIMEOUT, label="automation scrape", cwd=ROOT_DIR, env=env)
    output = (res.stdout or "") + ("\n" + res.stderr if res.stderr else "")
    try:
        os.makedirs(os.path.dirname(SCRAPE_LOG), exist_ok=True)
        with open(SCRAPE_LOG, "a", encoding="utf-8") as f:
            f.write(f"\n===== {datetime.now().isoformat()} user {user_id} =====\n{output}\n")
    except OSError:
        pass
    return res.returncode, output


def run_jd_parser(job):
    """Same invocation as scraper_pipeline.run_auto_apply_for_job, with a 180 s timeout."""
    from scraper_engine.utils import run_cmd
    ref_url = job.get("ReferenceURL") or ""
    args = [python_cmd(), os.path.join(ROOT_DIR, "jd_parser.py")]
    args += ["--url", ref_url] if ref_url else ["--text", job.get("Description", "")]
    res = run_cmd(args, timeout=JD_PARSER_TIMEOUT, label="jd_parser", cwd=ROOT_DIR,
                  env=dict(os.environ, PYTHONIOENCODING="utf-8"))
    if res.returncode not in (0,):
        log.warning("jd_parser exit %s for %s: %s", res.returncode, ref_url, (res.stderr or "")[-300:])
    return parse_jd_output(res.stdout)


def candidate_jobs(user_id, since, limit, db=None):
    """Qualified jobs (Status Filtered) created/updated since `since` that are not in the queue yet."""
    db = db if db is not None else get_db()
    flt = {"userId": st.to_oid(user_id), "Status": "Filtered",
           "$or": [{"created_at": {"$gte": since}}, {"updated_at": {"$gte": since}}]}
    jobs = list(db["jobs"].find(flt).sort("Score", -1).limit(max(limit * 3, limit)))
    queued = q.queued_job_refs(user_id, [j.get("ReferenceURL") for j in jobs if j.get("ReferenceURL")], db)
    out = [j for j in jobs if j.get("ReferenceURL") and j["ReferenceURL"] not in queued]
    return out[:limit]


def process_job(job, user_id, settings, db=None, dry_run=False, notifier=None, jd_runner=run_jd_parser,
                verifier=contacts.verify_email):
    """Runs one job through JD automation and contact lookup, then auto-sends or queues it.
    Returns "auto_sent", "queued" or "error"."""
    db = db if db is not None else get_db()
    notifier = notifier or NullNotifier()
    import mongo_client
    ref = job["ReferenceURL"]
    title, company = job.get("Title") or "", job.get("Company") or ""

    parse_data = {} if dry_run else (jd_runner(job) or {})
    contact = contacts.find_contact(company, parse_data, job, db, verifier=None if dry_run else verifier)
    user_doc = outreach.get_user(user_id, db)
    primary = outreach.is_primary_user(user_id, db)
    draft = outreach.build_draft(user_doc, outreach.load_user_email_config(user_doc, primary), title, company,
                                 (contact or {}).get("name"), llm_draft=parse_data.get("emailDraft"), primary=primary)
    try:
        score = float(job.get("Score") or parse_data.get("score") or 0)
    except (TypeError, ValueError):
        score = 0.0

    item = {
        "title": title, "company": company, "location": job.get("Location") or "",
        "score": score,
        "contactEmail": (contact or {}).get("email"), "contactName": (contact or {}).get("name"),
        "emailVerified": bool((contact or {}).get("verified")),
        "contactSource": (contact or {}).get("source"),
        "draft": {"subject": draft["subject"], "body": draft["body"]},
        "resumeUrl": outreach.resume_url(user_doc),
    }
    sent_today = st.sent_today_count(user_id, db)
    recent = st.company_recently_contacted(user_id, company, db)
    auto, reason = st.auto_send_decision(item, settings, sent_today=sent_today, recently_contacted=recent)
    item["status"] = "pending_email" if not item["contactEmail"] else "pending_approval"
    if auto:
        min_score = float(((settings or {}).get("autoSend") or {}).get("minScore", 85))
        item["reason"] = f"auto-sent: score {score:g} >= {min_score:g}, verified email"
    else:
        item["reason"] = reason

    if dry_run:
        log.info("[dry-run] %s at %s (score %s, email %s, verified %s) -> %s", title, company, score,
                 item["contactEmail"], item["emailVerified"], "AUTO-SEND" if auto else f"queue: {reason}")
        return "auto_sent" if auto else "queued"

    saved = q.upsert_item(user_id, ref, item, db)
    mongo_client.update_job_status(ref, "Pending Outreach" if item["contactEmail"] else "Enriched (No Email)",
                                   extra_data={"ContactEmail": item["contactEmail"] or ""}, user_id=st.to_oid(user_id))
    if auto:
        ok, message = outreach.send_queue_item(saved, db, auto=True)
        if ok:
            notifier.auto_sent(q.get_item(saved["_id"], db))
            return "auto_sent"
        saved = q.get_item(saved["_id"], db) or saved
        if saved.get("status") == "failed":
            notifier.new_item(saved)
            return "error"
        q.set_status(saved["_id"], "pending_approval", db, reason=message)
        saved = q.get_item(saved["_id"], db) or saved
    notifier.new_item(saved)
    return "queued"


def run_for_user(user_id, trigger="schedule", db=None, dry_run=None, notifier=None, scraper=run_scraper,
                 jd_runner=run_jd_parser):
    """One full run. Returns the run summary dict (with "status")."""
    db = db if db is not None else get_db()
    dry_run = is_dry_run() if dry_run is None else dry_run
    notifier = notifier or NullNotifier()
    user_id = st.to_oid(user_id)
    settings = st.load_settings(user_id, db)
    started = datetime.utcnow()
    summary = {"scraped": 0, "qualified": 0, "autoSent": 0, "queued": 0, "errors": []}
    run_log = []

    def note(msg):
        run_log.append(f"{datetime.utcnow().strftime('%H:%M:%S')} {msg}")
        log.info("[run %s] %s", user_id, msg)

    def finish(status):
        next_run = datetime.utcnow() + timedelta(minutes=settings["intervalMinutes"])
        st.save_settings(user_id, {"lastRunAt": started, "nextRunAt": next_run, "lastRunStatus": status,
                                   "lastRunSummary": summary}, db)
        db["automation_runs"].update_one({"_id": run_id}, {"$set": {
            "finishedAt": datetime.utcnow(), "status": status, "summary": summary, "log": run_log[-200:]}})
        return dict(summary, status=status)

    # Only one run at a time, and never while the dashboard pipeline is running
    lock = PidLock(RUN_LOCK_FILE)
    busy = dashboard_pipeline_running()
    if busy or not _run_mutex.acquire(blocking=False):
        reason = "dashboard pipeline is running" if busy else "another automation run is active"
        run_id = db["automation_runs"].insert_one({"userId": user_id, "startedAt": started, "trigger": trigger,
                                                   "status": "skipped", "log": []}).inserted_id
        note(f"Skipped: {reason}")
        summary["errors"].append(f"Skipped: {reason}")
        return finish("skipped")
    try:
        if not lock.acquire():
            run_id = db["automation_runs"].insert_one({"userId": user_id, "startedAt": started, "trigger": trigger,
                                                       "status": "skipped", "log": []}).inserted_id
            summary["errors"].append("Skipped: another automation run holds the run lock")
            return finish("skipped")
        run_id = db["automation_runs"].insert_one({"userId": user_id, "startedAt": started, "trigger": trigger,
                                                   "status": "running", "log": []}).inserted_id
        status = "ok"
        auth = []
        try:
            if dry_run:
                note(f"[dry-run] would scrape {settings['sources']} (max {settings['maxJobsPerRun']} per source)")
                since = settings.get("lastRunAt") or (started - timedelta(days=1))
                if not isinstance(since, datetime):
                    since = started - timedelta(days=1)
            else:
                code, output = scraper(user_id, settings["sources"], settings["maxJobsPerRun"])
                auth = parse_auth_lines(output)
                m = SUMMARY_RE.search(output or "")
                if m:
                    summary["scraped"], summary["qualified"] = int(m.group(1)), int(m.group(2))
                if code not in (0,):
                    summary["errors"].append(f"Scraper exited with code {code}")
                note(f"Scrape finished (exit {code}): {summary['scraped']} scraped, {summary['qualified']} qualified")
                since = started
            for provider, message in auth:
                summary["errors"].append(f"{provider}: login required")
                note(f"AUTH_REQUIRED {provider}: {message}")
            if auth:
                status = "auth_required"
                notifier.auth_required(user_id, [p for p, _ in auth], auth[0][1])

            jobs = candidate_jobs(user_id, since, settings["maxJobsPerRun"], db)
            note(f"{len(jobs)} qualified job(s) to process")
            for job in jobs:
                try:
                    result = process_job(job, user_id, settings, db, dry_run=dry_run, notifier=notifier,
                                         jd_runner=jd_runner)
                except Exception as e:
                    log.exception("Job %s failed", job.get("ReferenceURL"))
                    result = "error"
                    summary["errors"].append(f"{job.get('Title')} at {job.get('Company')}: {e}"[:300])
                if result == "auto_sent":
                    summary["autoSent"] += 1
                elif result == "queued":
                    summary["queued"] += 1
            if status == "ok" and summary["errors"] and not jobs:
                status = "error"
        except Exception as e:
            log.exception("Run failed for %s", user_id)
            summary["errors"].append(str(e)[:300])
            status = "error"
        result = finish(status)
        if status == "error" or summary["autoSent"] or summary["queued"] or summary["qualified"]:
            notifier.run_summary(user_id, status, summary)
        return result
    finally:
        lock.release()
        _run_mutex.release()
