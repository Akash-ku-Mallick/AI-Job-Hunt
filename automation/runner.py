"""One automation run for one user: scrape -> JD automation -> contact -> auto-send or queue."""
import json
import logging
import os
import re
import subprocess
import tempfile
import threading
import time
from datetime import datetime, timedelta

from bson import ObjectId

from .db import ROOT_DIR, get_db, is_dry_run
from . import contacts
from . import outreach
from . import queue as q
from . import settings as st
from .util import PidLock, RUN_LOCK_FILE, dashboard_pipeline_running, kill_process_tree, pid_alive, python_cmd

log = logging.getLogger("automation")

SCRAPE_TIMEOUT = 90 * 60
JD_PARSER_TIMEOUT = 180
AUTH_LINE_RE = re.compile(r"^\[AUTH_REQUIRED\]\s*([\w-]+):\s*(.*)$", re.MULTILINE)
SUMMARY_RE = re.compile(r"Raw Scraped:\s*(\d+)\s*\|\s*Qualified:\s*(\d+)")
SCRAPE_LOG = os.path.join(ROOT_DIR, "logs", "automation_scrape.log")
SCRAPE_LIVE_LOG = os.path.join(ROOT_DIR, "logs", "automation_scrape_live.log")  # output of the scrape in progress
SCRAPE_TICK_SECONDS = 10
SOURCE_START_RE = re.compile(r">>> Running Scraper: ([\w-]+)")
SOURCE_COUNT_RE = re.compile(r"Extracted (\d+) raw jobs from (.+?)\.")
RUNS = st.RUNS
ACTIVE_STATUSES = ("queued", "running")
ACTIVE_STALE = timedelta(minutes=10)  # a queued/running run not updated for this long is not shown as live
QUEUED_GRACE = timedelta(seconds=60)  # a queued run gets this long to start before it can count as abandoned
CANCEL_POLL_SECONDS = 2
BACKLOG_DAYS = 3  # qualified-but-never-queued jobs this recent are picked up again by the next run
CANCEL_REASON = "paused by user"
FINDER_TASK_TIMEOUT = timedelta(minutes=30)  # an hr_finder task still queued/running after this is given up on
AUTO_OUTCOMES = ("auto_sent", "would_auto_send")
WAITING_OUTCOMES = ("queued_pending_approval", "queued_pending_email", "would_queue")

_run_mutex = threading.Lock()


class NullNotifier:
    def run_summary(self, user_id, status, summary, items=None, report_url=None):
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


def new_summary():
    return {"scraped": 0, "qualified": 0, "autoSent": 0, "queued": 0, "skipped": 0, "errors": []}


def run_oid(run_id):
    return run_id if isinstance(run_id, ObjectId) else ObjectId(str(run_id))


def create_run_doc(user_id, db=None, trigger="manual", source=None, sources=None, dry_run=False, run_id=None,
                   **extra):
    """Inserts an automation_runs document with status "queued" (before the run starts, so the caller
    has an id to follow) and returns its _id. run_for_user(run_id=...) then uses that document."""
    db = db if db is not None else get_db()
    now = datetime.utcnow()
    doc = {"userId": st.to_oid(user_id), "startedAt": now, "createdAt": now, "updatedAt": now, "trigger": trigger,
           "source": source, "status": "queued", "phase": "queued", "phaseDetail": "", "summary": new_summary(),
           "items": [], "log": [], "dryRun": bool(dry_run)}
    if sources:
        doc["sources"] = list(sources)
    if run_id is not None:
        doc["_id"] = run_oid(run_id)
    doc.update(extra)
    return db[RUNS].insert_one(doc).inserted_id


def fail_run(run_id, message, db=None, status="error", **extra):
    """Closes a run that never started or died (only while it is still queued/running)."""
    db = db if db is not None else get_db()
    now = datetime.utcnow()
    return db[RUNS].update_one(
        {"_id": run_oid(run_id), "status": {"$in": list(ACTIVE_STATUSES)}},
        {"$set": dict(extra, status=status, phase="done", phaseDetail=str(message)[:300], finishedAt=now,
                      updatedAt=now)})


def fail_stale_runs(db=None, alive=pid_alive, user_id=None, now=None):
    """Marks queued/running runs that have no live process as "abandoned" with a reason. Returns the count.
    running: its pid is gone (worker stopped or restarted, one-off process died).
    queued: no live pid, older than QUEUED_GRACE and no unexpired command waiting for it (its worker is gone).
    An abandoned run that never started has neverStarted: true, so the status card skips it."""
    db = db if db is not None else get_db()
    now = now or datetime.utcnow()
    flt = {"status": {"$in": list(ACTIVE_STATUSES)}}
    if user_id is not None:
        flt["userId"] = st.to_oid(user_id)
    waiting = {c.get("runId") for c in db[st.COMMANDS].find({"consumedAt": None})
               if c.get("runId") is not None and not st.command_expired(c, now)}
    n = 0
    for run in list(db[RUNS].find(flt, {"pid": 1, "status": 1, "updatedAt": 1, "createdAt": 1})):
        if alive(run.get("pid")):
            continue
        if run["status"] == "queued":
            seen = run.get("updatedAt") or run.get("createdAt")
            if run["_id"] in waiting or (isinstance(seen, datetime) and now - seen < QUEUED_GRACE):
                continue
            res = fail_run(run["_id"], "Abandoned: it never started (the worker went away before picking it up)",
                           db, status="abandoned", neverStarted=True)
        else:
            res = fail_run(run["_id"], "Abandoned: the process that ran it is gone (worker stopped or restarted)",
                           db, status="abandoned")
        n += getattr(res, "modified_count", 0) or 0
    return n


def request_cancel(user_id, db=None):
    """Pause during a run: asks the user's queued/running runs to stop. The run checks cancelRequested while
    scraping (and kills the scraper) and between jobs, then ends as "cancelled". Returns the count."""
    db = db if db is not None else get_db()
    res = db[RUNS].update_many({"userId": st.to_oid(user_id), "status": {"$in": list(ACTIVE_STATUSES)}},
                               {"$set": {"cancelRequested": True}})
    return getattr(res, "modified_count", 0) or 0


def run_is_active(run, now=None):
    """True for a queued/running run that was updated recently (a crashed run stops being "live")."""
    if not run or run.get("status") not in ACTIVE_STATUSES:
        return False
    seen = run.get("updatedAt") or run.get("startedAt")
    return isinstance(seen, datetime) and (now or datetime.utcnow()) - seen < ACTIVE_STALE


def active_run(user_id, db=None, exclude_id=None):
    db = db if db is not None else get_db()
    flt = {"userId": st.to_oid(user_id), "status": {"$in": list(ACTIVE_STATUSES)}}
    if exclude_id is not None:
        flt["_id"] = {"$ne": run_oid(exclude_id)}
    run = db[RUNS].find_one(flt, {"log": 0, "items": 0}, sort=[("startedAt", -1)])
    return run if run_is_active(run) else None


def _read_text(path):
    try:
        with open(path, "r", encoding="utf-8", errors="replace") as f:
            return f.read()
    except OSError:
        return ""


def scrape_progress(text):
    """(detail, scraped so far) from the pipeline output written so far, e.g.
    ("LinkedIn 18, Naukri 7 scraped; now: Indeed", 25)."""
    text = text or ""
    counts = {}
    for m in SOURCE_COUNT_RE.finditer(text):
        counts[m.group(2).strip()] = int(m.group(1))
    done = {name.lower() for name in counts}
    current = [s for s in SOURCE_START_RE.findall(text) if s.lower() not in done]
    parts = []
    if counts:
        parts.append(", ".join(f"{name} {n}" for name, n in counts.items()) + " scraped")
    if current:
        parts.append("now: " + current[-1])
    elif counts:
        parts.append("filtering / saving")
    return "; ".join(parts), sum(counts.values())


def run_scraper(user_id, sources, max_jobs, cancel=None):
    """Runs scraper_pipeline.py (no --auto-apply) and returns (returncode, output). The output goes to
    SCRAPE_LIVE_LOG while the scrape runs, so the run document can show per-source progress.
    JOBHUNT_UNATTENDED=1 tells the scrapers nobody is watching (skip a source on CAPTCHA, do not wait).
    cancel: callable polled every CANCEL_POLL_SECONDS; when it returns True the scraper and its children are killed."""
    cmd = [python_cmd(), "-u", os.path.join(ROOT_DIR, "scraper_pipeline.py"), "--workers", "3",
           "--sources", *sources, "--user-id", str(user_id), "--max-jobs-per-source", str(max_jobs)]
    env = dict(os.environ, PYTHONIOENCODING="utf-8", JOBHUNT_UNATTENDED="1", SKIP_PIPELINE_REPORT="1", JOB_HUNT_USER_ID=str(user_id))
    log.info("Starting scrape for %s: %s", user_id, " ".join(sources))
    try:
        os.makedirs(os.path.dirname(SCRAPE_LIVE_LOG), exist_ok=True)
        live_path = SCRAPE_LIVE_LOG
        live = open(live_path, "w", encoding="utf-8")
    except OSError:
        fd, live_path = tempfile.mkstemp(suffix=".log")
        live = os.fdopen(fd, "w", encoding="utf-8")
    code, note = None, ""
    with live:
        try:
            proc = subprocess.Popen(cmd, cwd=ROOT_DIR, env=env, stdin=subprocess.DEVNULL, stdout=live,
                                    stderr=subprocess.STDOUT)
        except Exception as e:  # noqa: BLE001
            proc, code, note = None, 1, f"[automation scrape] could not start: {e}"
        deadline = time.monotonic() + SCRAPE_TIMEOUT
        while proc is not None and code is None:
            try:
                code = proc.wait(timeout=CANCEL_POLL_SECONDS)
                break
            except subprocess.TimeoutExpired:
                pass
            if cancel is not None and cancel():
                note = f"[automation scrape] stopped: {CANCEL_REASON}"
            elif time.monotonic() >= deadline:
                note = f"[automation scrape] timed out after {SCRAPE_TIMEOUT}s"
            else:
                continue
            kill_process_tree(proc)
            try:
                code = proc.wait(timeout=30)
            except subprocess.TimeoutExpired:
                code = -1
            code = 124 if "timed out" in note else (code or -1)
    output = _read_text(live_path) + (("\n" + note) if note else "")
    if live_path != SCRAPE_LIVE_LOG:
        try:
            os.remove(live_path)
        except OSError:
            pass
    try:
        os.makedirs(os.path.dirname(SCRAPE_LOG), exist_ok=True)
        with open(SCRAPE_LOG, "a", encoding="utf-8") as f:
            f.write(f"\n===== {datetime.now().isoformat()} user {user_id} =====\n{output}\n")
    except OSError:
        pass
    return code, output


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


def candidate_jobs(user_id, since, limit, db=None, backlog_days=BACKLOG_DAYS, now=None):
    """Qualified jobs (Status Filtered) not in the queue yet, at most `limit`: first those created/updated since
    `since` (this run's scrape), best score first, then with what is left of the limit the backlog: Filtered jobs of
    the last `backlog_days` days that an earlier run qualified but never queued (it was killed or hit its limit).
    A job already in the queue in any status (pending, sent, skipped) is never returned."""
    db = db if db is not None else get_db()
    uid = st.to_oid(user_id)
    cutoff = (now or datetime.utcnow()) - timedelta(days=backlog_days)
    out, seen = [], set()

    def take(batch):
        queued = q.queued_job_refs(uid, [j["ReferenceURL"] for j in batch], db)
        for j in batch:
            ref = j["ReferenceURL"]
            if ref not in queued and ref not in seen and len(out) < limit:
                seen.add(ref)
                out.append(j)

    for horizon in (since, cutoff):
        if len(out) >= limit:
            break
        flt = {"userId": uid, "Status": "Filtered",
               "$or": [{"created_at": {"$gte": horizon}}, {"updated_at": {"$gte": horizon}}]}
        batch = []
        for j in db["jobs"].find(flt).sort("Score", -1):
            if not j.get("ReferenceURL"):
                continue
            batch.append(j)
            if len(batch) >= max(limit * 3, 30):  # check the queue in chunks so queued jobs cannot starve the limit
                take(batch)
                batch = []
                if len(out) >= limit:
                    break
        if batch and len(out) < limit:
            take(batch)
    return out[:limit]


def process_job_item(job, user_id, settings, db=None, dry_run=False, notifier=None, jd_runner=run_jd_parser,
                     verifier=contacts.verify_email, manual_run=False, finder_background="thread"):
    """Runs one job through JD automation and contact lookup, then auto-sends or queues it. Returns the
    entry for automation_runs.items: {jobRef, title, company, score, outcome, reason, contactEmail,
    emailVerified, queueId} with outcome auto_sent | queued_pending_approval | queued_pending_email |
    would_auto_send | would_queue (dry-run) | skipped | error.
    manual_run: a run the user started (auto-send then does not need automation enabled, see auto_send_decision).
    finder_background: hr_finder's background mode, "thread" (long-running worker) or "process" (one-off run)."""
    db = db if db is not None else get_db()
    notifier = notifier or NullNotifier()
    import mongo_client
    ref = job["ReferenceURL"]
    title, company = job.get("Title") or "", job.get("Company") or ""

    parse_data = {} if dry_run else (jd_runner(job) or {})
    contact = contacts.find_contact(company, parse_data, job, db, verifier=None if dry_run else verifier,
                                    user_id=st.to_oid(user_id), dry_run=dry_run, background=finder_background)
    user_doc = outreach.get_user(user_id, db)
    primary = outreach.is_primary_user(user_id, db)
    research = parse_data.get("companyDetail") or job.get("companyDetail") or ""
    ai_ctx = None if dry_run else {  # dry-run never calls the LLM
        "description": job.get("Description") or "", "research": research,
        "recruiter": {"name": (contact or {}).get("name") or "", "title": (contact or {}).get("title") or ""},
        "recent_drafts": outreach.recent_draft_bodies(user_id, db)}
    draft = outreach.build_draft(user_doc, outreach.load_user_email_config(user_doc, primary), title, company,
                                 (contact or {}).get("name"), llm_draft=parse_data.get("emailDraft"), primary=primary,
                                 ai=ai_ctx, email_writing=(settings or {}).get("emailWriting", "ai"))
    try:
        score = float(job.get("Score") or parse_data.get("score") or 0)
    except (TypeError, ValueError):
        score = 0.0

    item = {
        "title": title, "company": company, "location": job.get("Location") or "",
        "score": score,
        "contactEmail": (contact or {}).get("email"), "contactName": (contact or {}).get("name"),
        "finderEmail": (contact or {}).get("email"),  # what the lookup set; a different contactEmail is the user's
        "emailVerified": bool((contact or {}).get("verified")),
        "contactSource": (contact or {}).get("source"),
        "emailLabel": (contact or {}).get("emailLabel"), "contactReason": (contact or {}).get("reason"),
        "contactTitle": (contact or {}).get("title"),
        "finderPass": (contact or {}).get("pass"), "finderTaskId": (contact or {}).get("taskId"),
        "draft": {k: draft[k] for k in ("subject", "body", "source", "archetype") if draft.get(k)},
        "resumeUrl": outreach.resume_url(user_doc),
    }
    sent_today = st.sent_today_count(user_id, db)
    recent = st.company_recently_contacted(user_id, company, db)
    auto, reason = st.auto_send_decision(
        item, settings, sent_today=sent_today, recently_contacted=recent, manual_run=manual_run,
        ai_reviewed=st.ai_reviewed_count(user_id, db) if st.is_ai_draft(item) else None)
    item["status"] = "pending_email" if not item["contactEmail"] else "pending_approval"
    if auto:
        min_score = float(((settings or {}).get("autoSend") or {}).get("minScore", 85))
        item["reason"] = f"auto-sent: score {score:g} >= {min_score:g}, verified email"
    elif not item["contactEmail"] and (contact or {}).get("taskState") in ("queued", "running"):
        item["reason"] = "Searching for a recruiter…"
    else:
        item["reason"] = reason

    def entry(outcome, why=None, saved=None):
        saved = saved or {}
        return {"jobRef": ref, "title": title, "company": company, "score": score, "outcome": outcome,
                "reason": item["reason"] if why is None else why,
                "contactEmail": saved.get("contactEmail", item["contactEmail"]),
                "emailVerified": bool(saved.get("emailVerified", item["emailVerified"])),
                "emailLabel": saved.get("emailLabel", item["emailLabel"]),
                "contactReason": saved.get("contactReason", item["contactReason"]),
                "finderPass": saved.get("finderPass", item["finderPass"]),
                "finderTaskId": saved.get("finderTaskId", item["finderTaskId"]),
                "queueId": str(saved["_id"]) if saved.get("_id") is not None else None}

    if dry_run:
        log.info("[dry-run] %s at %s (score %s, email %s, verified %s) -> %s", title, company, score,
                 item["contactEmail"], item["emailVerified"], "AUTO-SEND" if auto else f"queue: {reason}")
        if auto:
            return entry("would_auto_send", item["reason"].replace("auto-sent:", "would auto-send:"))
        return entry("would_queue")

    saved = q.upsert_item(user_id, ref, item, db)
    if saved.get("status") in q.FINAL_STATUSES:  # handled earlier (sent or skipped); never reopened
        return entry("skipped", f"Already {saved['status']}", saved)
    mongo_client.update_job_status(ref, "Pending Outreach" if item["contactEmail"] else "Enriched (No Email)",
                                   extra_data={"ContactEmail": item["contactEmail"] or ""}, user_id=st.to_oid(user_id))
    if auto:
        ok, message = outreach.send_queue_item(saved, db, auto=True)
        if ok:
            saved = q.get_item(saved["_id"], db) or saved
            notifier.auto_sent(saved)
            return entry("auto_sent", saved=saved)
        saved = q.get_item(saved["_id"], db) or saved
        if saved.get("status") == "failed":
            notifier.new_item(saved)
            return entry("error", f"Send failed: {saved.get('error') or message}", saved)
        q.set_status(saved["_id"], "pending_approval", db, expect={"status": "pending_approval"}, reason=message)
        saved = q.get_item(saved["_id"], db) or saved
        notifier.new_item(saved)
        return entry("queued_pending_approval", message, saved)
    notifier.new_item(saved)
    return entry("queued_pending_email" if not item["contactEmail"] else "queued_pending_approval", saved=saved)


def process_job(job, user_id, settings, db=None, dry_run=False, notifier=None, jd_runner=run_jd_parser,
                verifier=contacts.verify_email):
    """process_job_item reduced to "auto_sent", "queued" or "error"."""
    outcome = process_job_item(job, user_id, settings, db, dry_run=dry_run, notifier=notifier, jd_runner=jd_runner,
                               verifier=verifier)["outcome"]
    if outcome in AUTO_OUTCOMES:
        return "auto_sent"
    return "error" if outcome == "error" else "queued"


def run_for_user(user_id, trigger="schedule", db=None, dry_run=None, notifier=None, scraper=run_scraper,
                 jd_runner=run_jd_parser, run_id=None, sources=None, source=None, finder_background="thread"):
    """One full run. Returns the run summary dict (with "status" and "runId").

    run_id: an automation_runs document created up front (create_run_doc) to use instead of a new one.
    sources: one-run override of settings.sources. source: who asked ("mcp", "dashboard", "telegram").
    finder_background: "process" for a process that exits after the run (--once), so hr_finder's background
    tasks outlive it; "thread" inside the long-running worker.
    The run document is updated as the run goes: phase, phaseDetail, summary, items, updatedAt.
    In dry-run nothing is scraped, sent or queued and only the run document is written (dryRun: true)."""
    db = db if db is not None else get_db()
    dry_run = is_dry_run() if dry_run is None else dry_run
    notifier = notifier or NullNotifier()
    user_id = st.to_oid(user_id)
    settings = st.load_settings(user_id, db)
    override = [s for s in (str(x).lower().strip() for x in (sources or [])) if s in st.VALID_SOURCES]
    if override:
        settings["sources"] = list(dict.fromkeys(override))
    started = datetime.utcnow()
    summary = new_summary()
    items = []
    run_log = []
    run_id = run_oid(run_id) if run_id else ObjectId()

    def note(msg):
        run_log.append(f"{datetime.utcnow().strftime('%H:%M:%S')} {msg}")
        log.info("[run %s] %s", user_id, msg)

    def open_run(status):
        fields = {"startedAt": started, "updatedAt": started, "status": status, "pid": os.getpid(),
                  "dryRun": bool(dry_run), "sources": settings["sources"], "summary": summary,
                  "phase": "scraping" if status == "running" else "done", "phaseDetail": ""}
        on_insert = {"userId": user_id, "trigger": trigger, "source": source, "createdAt": started,
                     "items": [], "log": []}
        db[RUNS].update_one({"_id": run_id}, {"$set": fields, "$setOnInsert": on_insert}, upsert=True)

    def progress(phase=None, detail=None, item=None):
        fields = {"summary": summary, "updatedAt": datetime.utcnow()}
        if phase:
            fields["phase"] = phase
        if detail is not None:
            fields["phaseDetail"] = str(detail)[:300]
        update = {"$set": fields}
        if item is not None:
            update["$push"] = {"items": item}
        try:
            db[RUNS].update_one({"_id": run_id}, update)
        except Exception as e:  # progress is best effort; the run itself goes on
            log.debug("Run progress update failed: %s", e)

    def cancelled():
        """The user paused: the dashboard / worker set cancelRequested on this run."""
        try:
            doc = db[RUNS].find_one({"_id": run_id}, {"cancelRequested": 1})
        except Exception:  # noqa: BLE001
            return False
        return bool(doc and doc.get("cancelRequested"))

    finished = {"done": False}

    def finish(status, detail=""):
        now = datetime.utcnow()
        if not dry_run:
            next_run = now + timedelta(minutes=settings["intervalMinutes"])
            st.save_settings(user_id, {"lastRunAt": started, "nextRunAt": next_run, "lastRunStatus": status,
                                       "lastRunSummary": summary}, db)
        db[RUNS].update_one({"_id": run_id}, {"$set": {
            "finishedAt": now, "updatedAt": now, "status": status, "phase": "done", "phaseDetail": detail,
            "summary": summary, "log": run_log[-200:]}})
        finished["done"] = True
        return dict(summary, status=status, runId=str(run_id))

    # Only one run at a time, and never while the dashboard pipeline is running
    lock = PidLock(RUN_LOCK_FILE)
    busy = dashboard_pipeline_running()
    if busy or not _run_mutex.acquire(blocking=False):
        reason = "dashboard pipeline is running" if busy else "another automation run is active"
        open_run("skipped")
        note(f"Skipped: {reason}")
        summary["errors"].append(f"Skipped: {reason}")
        return finish("skipped", f"Skipped: {reason}")
    try:
        if not lock.acquire():
            open_run("skipped")
            summary["errors"].append("Skipped: another automation run holds the run lock")
            return finish("skipped", "Skipped: another automation run holds the run lock")
        open_run("running")
        try:
            import groq_client
            groq_client.set_active_user(user_id)
            os.environ["JOB_HUNT_USER_ID"] = str(user_id)
        except Exception:
            pass
        status = "ok"
        auth = []
        was_cancelled = False
        try:
            if cancelled():
                was_cancelled = True
                note(f"Cancelled before starting: {CANCEL_REASON}")
                since = started
            elif dry_run:
                note(f"[dry-run] would scrape {settings['sources']} (max {settings['maxJobsPerRun']} per source)")
                progress("scraping", f"[dry-run] scrape skipped (would scrape {', '.join(settings['sources'])})")
                since = settings.get("lastRunAt") or (started - timedelta(days=1))
                if not isinstance(since, datetime):
                    since = started - timedelta(days=1)
            else:
                progress("scraping", f"starting {', '.join(settings['sources'])}")
                ticking = threading.Event()

                def tick():
                    while not ticking.wait(SCRAPE_TICK_SECONDS):
                        detail, scraped = scrape_progress(_read_text(SCRAPE_LIVE_LOG))
                        summary["scraped"] = max(summary["scraped"], scraped)
                        progress("scraping", detail or f"running {', '.join(settings['sources'])}")

                ticker = None
                if scraper is run_scraper:  # only the real scraper writes SCRAPE_LIVE_LOG
                    ticker = threading.Thread(target=tick, name=f"run-progress-{user_id}", daemon=True)
                    ticker.start()
                try:
                    if scraper is run_scraper:
                        code, output = scraper(user_id, settings["sources"], settings["maxJobsPerRun"], cancel=cancelled)
                    else:
                        code, output = scraper(user_id, settings["sources"], settings["maxJobsPerRun"])
                finally:
                    ticking.set()
                    if ticker:
                        ticker.join(timeout=5)
                auth = parse_auth_lines(output)
                detail, scraped = scrape_progress(output)
                summary["scraped"] = scraped
                m = SUMMARY_RE.search(output or "")
                if m:
                    summary["scraped"], summary["qualified"] = int(m.group(1)), int(m.group(2))
                was_cancelled = cancelled()
                if code not in (0,) and not was_cancelled:
                    summary["errors"].append(f"Scraper exited with code {code}")
                note(f"Scrape finished (exit {code}): {summary['scraped']} scraped, {summary['qualified']} qualified"
                     + (f" ({detail})" if detail else ""))
                since = started
            for provider, message in ([] if was_cancelled else auth):
                summary["errors"].append(f"{provider}: login required")
                note(f"AUTH_REQUIRED {provider}: {message}")
            if auth and not was_cancelled:
                status = "auth_required"
                notifier.auth_required(user_id, [p for p, _ in auth], auth[0][1])

            jobs = [] if was_cancelled else candidate_jobs(user_id, since, settings["maxJobsPerRun"], db)
            total = len(jobs)
            note(f"{total} qualified job(s) to process")
            progress("processing", f"{total} qualified job(s) to process")
            for i, job in enumerate(jobs, 1):
                if cancelled():  # paused by the user: stop after the job that just finished
                    was_cancelled = True
                    note(f"Stopped after {i - 1} of {total} job(s): {CANCEL_REASON}")
                    break
                title, company = job.get("Title") or "", job.get("Company") or ""
                progress("processing", f"job {i}/{total}: {title} @ {company}")
                try:
                    entry = process_job_item(job, user_id, settings, db, dry_run=dry_run, notifier=notifier,
                                             jd_runner=jd_runner, manual_run=trigger != "schedule",
                                             finder_background=finder_background)
                except (Exception, SystemExit) as e:  # one job's failure never stops the run
                    log.exception("Job %s failed", job.get("ReferenceURL"))
                    note(f"{title} @ {company}: crashed: {type(e).__name__}: {e}"[:400])
                    try:
                        score = float(job.get("Score") or 0)
                    except (TypeError, ValueError):
                        score = 0.0
                    entry = {"jobRef": job.get("ReferenceURL"), "title": title, "company": company, "score": score,
                             "outcome": "error", "reason": (str(e) or type(e).__name__)[:300], "contactEmail": None,
                             "emailVerified": False, "queueId": None, "emailLabel": None,
                             "contactReason": None, "finderPass": None, "finderTaskId": None}
                outcome = entry["outcome"]
                if outcome in AUTO_OUTCOMES:
                    summary["autoSent"] += 1
                elif outcome in WAITING_OUTCOMES:
                    summary["queued"] += 1
                elif outcome == "skipped":
                    summary["skipped"] += 1
                else:
                    summary["errors"].append(f"{title} at {company}: {entry.get('reason')}"[:300])
                note(f"{title} @ {company}: {outcome}" + (f" ({entry['reason']})" if entry.get("reason") else ""))
                items.append(entry)
                progress(item=entry)
            if was_cancelled:
                status = "cancelled"
            elif status == "ok" and summary["errors"] and not jobs:
                status = "error"
        except Exception as e:
            log.exception("Run failed for %s", user_id)
            summary["errors"].append(str(e)[:300])
            status = "error"
        except BaseException as e:  # KeyboardInterrupt / SystemExit: record it, then let it go on
            log.exception("Run interrupted for %s", user_id)
            summary["errors"].append(f"Interrupted: {type(e).__name__}"[:300])
            _safe_finish(finish, "error", f"Interrupted: {type(e).__name__}")
            raise
        done = (f"{CANCEL_REASON}: " if status == "cancelled" else "") + \
               (f"{'[dry-run] ' if dry_run else ''}{len(items)} job(s) processed: {summary['autoSent']} "
                f"{'would auto-send' if dry_run else 'auto-sent'}, {summary['queued']} "
                f"{'would wait for you' if dry_run else 'waiting for you'}")
        result = _safe_finish(finish, status, done) or dict(summary, status=status, runId=str(run_id))
        if status != "cancelled" and (status == "error" or summary["autoSent"] or summary["queued"]
                                      or summary["qualified"]):
            try:
                from reporting.notify import finalize_and_notify_run

                elapsed_sec = (datetime.utcnow() - started).total_seconds()
                push_line = (
                    f"Scraped {summary.get('scraped', 0)}, qualified {summary.get('qualified', 0)}, "
                    f"auto-sent {summary.get('autoSent', 0)}, waiting {summary.get('queued', 0)}"
                )
                rep = finalize_and_notify_run(
                    db=db,
                    user_id=user_id,
                    process_type="automation",
                    status=status,
                    headline=f"Automation Run {status.upper()}",
                    subtitle=f"Sources: {', '.join(settings.get('sources') or [])}",
                    push_body=push_line,
                    kpis=[
                        {"label": "Scraped", "value": summary.get("scraped", 0)},
                        {"label": "Qualified", "value": summary.get("qualified", 0), "tone": "accent"},
                        {"label": "Auto-Sent", "value": summary.get("autoSent", 0), "tone": "ok"},
                        {"label": "Waiting", "value": summary.get("queued", 0), "tone": "warn"},
                        {"label": "Errors", "value": len(summary.get("errors") or []), "tone": "err" if summary.get("errors") else ""},
                    ],
                    items=items,
                    errors=summary.get("errors") or [],
                    trigger=trigger,
                    duration_seconds=elapsed_sec,
                    run_id=str(run_id),
                    section_title="Automation Actions",
                    dry_run=bool(dry_run),
                    start_tunnel=not dry_run,
                    telegram_notifier=notifier,
                    automation_summary=summary,
                )
                if not rep.get("telegram_sent"):
                    notifier.run_summary(user_id, status, summary, items=items, report_url=rep["urls"]["best_url"])
            except Exception as rep_err:
                log.warning("Run report/notification failed: %s", rep_err)
                notifier.run_summary(user_id, status, summary, items=items)
        return result
    finally:
        if not finished["done"]:  # no way out of the run may leave its document queued/running
            try:
                fail_run(run_id, "Run ended without a final status", db)
            except Exception:  # noqa: BLE001
                pass
        lock.release()
        _run_mutex.release()


def _safe_finish(finish, status, detail):
    """finish() that never raises (a database hiccup at the very end must not hide the run's outcome)."""
    try:
        return finish(status, detail)
    except Exception:  # noqa: BLE001
        log.exception("Could not write the final run status")
        return None


def resolve_finder_tasks(db=None, notifier_for=None, only_user=None, get_task=None, limit=20, now=None):
    """Worker step: for open queue items waiting on an hr_finder background task (finderTaskId set), read the
    task (oldest items first). When it is done with an email: fill in email/name/label, move pending_email ->
    pending_approval and send the card again, or auto-send when the label is verified and every auto-send rule
    passes. When the mail server rejected the address the finder had given, that address is removed (back to
    pending_email). A task still queued/running after FINDER_TASK_TIMEOUT counts as finished without a result.
    An address the user set (contactEmail differs from finderEmail, the one the finder set) is left alone, and
    every write is conditional on the status and contactEmail read here, so a change the user makes meanwhile
    (new email, approval) wins and nothing is auto-sent. Returns the number of items updated."""
    db = db if db is not None else get_db()
    if get_task is None:
        from hr_finder import get_task
    now = now or datetime.utcnow()
    flt = {"finderTaskId": {"$nin": [None, ""]}, "finderTaskDone": {"$ne": True},
           "status": {"$in": ["pending_email", "pending_approval"]}}
    if only_user is not None:
        flt["userId"] = only_user
    updated = 0
    for item in list(db[st.QUEUE].find(flt).sort([("createdAt", 1), ("_id", 1)]).limit(limit)):
        task = get_task(item["finderTaskId"]) or {}
        state = task.get("state")
        stuck = state in ("queued", "running")
        if stuck:
            seen = task.get("updatedAt") if isinstance(task.get("updatedAt"), datetime) else item.get("createdAt")
            if not isinstance(seen, datetime) or now - seen < FINDER_TASK_TIMEOUT:
                continue
        notifier = notifier_for(item["userId"]) if notifier_for else None
        cur = (item.get("contactEmail") or "").lower()
        # An address the finder did not set was typed by the user (dashboard / MCP); items queued before
        # finderEmail existed count as typed too, as before.
        user_set = bool(cur) and cur != (item.get("finderEmail") or "").lower()
        read = {"status": item["status"], "contactEmail": item.get("contactEmail")}
        result = (task.get("result") or {}) if state == "done" else {}
        mapped = contacts.map_finder_result(result) if result else {}
        new = mapped.get("email")
        fields = {"finderTaskDone": True}
        if user_set or not new:
            rejected = (result.get("contact") or {}).get("email") or ""
            if cur and not user_set and result.get("emailLabel") == "invalid" and rejected.lower() in ("", cur):
                # the mail server rejected the finder's address: never offer it (approving it would bounce)
                fields.update(contactEmail=None, finderEmail=None, emailVerified=False, emailLabel=None,
                              contactReason=result.get("reason"),
                              reason=f"The mail server rejected {cur}; no recruiter email found")
                saved = q.set_status(item["_id"], "pending_email", db, expect=read, **fields)
                if not saved:
                    continue  # the item changed since it was read: looked at again on the next pass
            else:
                if not cur:
                    fields["reason"] = "Recruiter search did not finish" if stuck else "No recruiter email found"
                res = db[st.QUEUE].update_one(dict(read, _id=item["_id"]),
                                              {"$set": dict(fields, updatedAt=datetime.utcnow())})
                if not getattr(res, "matched_count", 0):
                    continue  # the item changed since it was read: looked at again on the next pass
                saved = None if cur else q.get_item(item["_id"], db)
            updated += 1
            if saved and notifier:
                notifier.new_item(saved)
            continue
        fields.update(contactEmail=new, finderEmail=new, emailVerified=mapped["verified"],
                      emailLabel=mapped["emailLabel"], contactReason=mapped["reason"],
                      finderPass=mapped["pass"] or item.get("finderPass"))
        if mapped.get("name") and not item.get("contactName"):
            fields["contactName"] = mapped["name"]
            fields["contactTitle"] = mapped.get("title")
        merged = dict(item, **fields)
        auto, why = st.auto_send_decision(
            merged, st.load_settings(item["userId"], db),
            sent_today=st.sent_today_count(item["userId"], db),
            recently_contacted=st.company_recently_contacted(item["userId"], item.get("company"), db,
                                                             exclude_item_id=item["_id"]),
            ai_reviewed=st.ai_reviewed_count(item["userId"], db) if st.is_ai_draft(item) else None)
        send = bool(auto and mapped["verified"])
        if not auto:
            fields["reason"] = why
        elif not send:
            fields["reason"] = f"Recruiter email is '{mapped['emailLabel']}' (not verified)"
        else:
            fields["reason"] = f"auto-sent: score {float(item.get('score') or 0):g}, verified email"
        saved = q.set_status(item["_id"], "pending_approval", db, expect=read, **fields)
        if not saved:
            continue  # the user changed or approved the item since it was read: their change wins, nothing is sent
        updated += 1
        if send:
            ok, message = outreach.send_queue_item(saved, db, auto=True)
            saved = q.get_item(saved["_id"], db) or saved
            if ok:
                if notifier:
                    notifier.auto_sent(saved)
                continue
            if saved.get("status") != "failed":
                q.set_status(saved["_id"], "pending_approval", db, expect={"status": "pending_approval"},
                             reason=message)
                saved = q.get_item(saved["_id"], db) or saved
        if notifier and (not cur or cur != new or item.get("emailLabel") != mapped["emailLabel"]):
            notifier.new_item(saved)
    return updated


def research_item(item_id, db=None, user_id=None, background="process"):
    """"Search again" for a pending_email item whose recruiter search found nothing or never finished: starts a new
    hr_finder search for its job, ignoring the 24 h dedupe (a task that is stuck is never reused either), and
    records the new task on the item (finderTaskId, finderTaskDone False) so resolve_finder_tasks applies its
    result. The finder's own caps apply (web search, SMTP checks, Apollo only when its daily cap allows). When the
    finder already has an address it is saved right away (pending_approval, never auto-sent from here).
    Returns {"ok": bool, "message": str}."""
    db = db if db is not None else get_db()
    item = q.get_item(item_id, db)
    if not item or (user_id is not None and item.get("userId") != st.to_oid(user_id)):
        return {"ok": False, "message": "Queue item not found"}
    if item.get("status") != "pending_email":
        return {"ok": False, "message": f"Cannot search again for an item with status \"{item.get('status')}\""}
    ref = item.get("jobRef")
    job = db["jobs"].find_one({"userId": item["userId"], "ReferenceURL": ref}) or db["jobs"].find_one({"ReferenceURL": ref}) or {}
    job = dict(job, ReferenceURL=ref, Title=job.get("Title") or item.get("title"),
               Company=job.get("Company") or item.get("company"), Location=job.get("Location") or item.get("location"))
    from hr_finder import tasks as finder_tasks
    with finder_tasks.force_new():
        mapped = contacts.find_contact(job["Company"], None, job, db, user_id=item["userId"], dry_run=False,
                                       background=background)
    read = {"status": "pending_email", "contactEmail": item.get("contactEmail")}
    if mapped and mapped.get("taskId") and not mapped.get("email"):
        res = db[st.QUEUE].update_one(dict(read, _id=item["_id"]), {"$set": {
            "finderTaskId": mapped["taskId"], "finderTaskDone": False, "reason": "Searching again for a recruiter…",
            "updatedAt": datetime.utcnow()}})
        if not getattr(res, "matched_count", 0):
            return {"ok": False, "message": "The item changed in the meantime"}
        return {"ok": True, "message": "Search started", "taskId": mapped["taskId"]}
    if mapped and mapped.get("email"):
        saved = q.set_status(item["_id"], "pending_approval", db, expect=read, contactEmail=mapped["email"],
                             finderEmail=mapped["email"], emailVerified=mapped["verified"],
                             emailLabel=mapped["emailLabel"], contactReason=mapped["reason"],
                             finderPass=mapped["pass"], finderTaskId=mapped.get("taskId"),
                             finderTaskDone=not mapped.get("taskId"), reason="Recruiter email found")
        return {"ok": bool(saved), "message": "Recruiter email found" if saved else "The item changed in the meantime"}
    db[st.QUEUE].update_one(dict(read, _id=item["_id"]), {"$set": {
        "reason": "No recruiter email found", "updatedAt": datetime.utcnow()}})
    return {"ok": True, "message": "No recruiter email found"}
