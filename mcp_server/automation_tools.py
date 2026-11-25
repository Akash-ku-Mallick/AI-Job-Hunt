"""Starting and following automation runs for the MCP server (tools live in mcp_server/server.py).

run_automation hands the run to the worker when it is online (an automation_commands "run" document that
carries the id of a run document created up front). When the worker is offline, or for a dry run, it starts
`automation_worker.py --once --user-id <id> --run-id <id>` detached, with its output in
logs/automation_run_<run_id>.log. Either way the automation_runs document is what automation_run_status reads.
"""
import os
import subprocess
import time
from datetime import datetime

from bson import ObjectId

from mcp_server import scrape_tools

ROOT_DIR = scrape_tools.ROOT_DIR
HEARTBEAT_STALE_SECONDS = 120
MAX_WAIT_SECONDS = 50
STARTING_GRACE_SECONDS = 45   # a detached run may take this long to write its first update
LOG_TAIL_LINES = 15
AUTO_OUTCOMES = ("auto_sent", "would_auto_send")
WAITING_OUTCOMES = ("queued_pending_approval", "queued_pending_email", "would_queue")
ACTIVE_STATUSES = ("queued", "running")


def run_log_path(run_id):
    return os.path.join(scrape_tools.LOG_DIR, f"automation_run_{run_id}.log")


def worker_state(db):
    """(online, heartbeat age in seconds or None)."""
    hb = db["automation_heartbeat"].find_one({"_id": "worker"}) or {}
    updated = hb.get("updatedAt")
    age = (datetime.utcnow() - updated).total_seconds() if isinstance(updated, datetime) else None
    return (age is not None and age < HEARTBEAT_STALE_SECONDS), age


def one_off_command(user_id, run_id, dry_run=False, sources=None):
    cmd = [scrape_tools.python_cmd(), "-u", os.path.join(ROOT_DIR, "automation_worker.py"), "--once",
           "--user-id", str(user_id), "--run-id", str(run_id)]
    if dry_run:
        cmd.append("--dry-run")
    if sources:
        cmd += ["--sources", *sources]
    return cmd


def _spawn_detached(cmd, log_path):
    """Same detach pattern as scrape_tools.start_scrape: the run survives the MCP server."""
    kwargs = {}
    if os.name == "nt":
        kwargs["creationflags"] = subprocess.CREATE_NEW_PROCESS_GROUP | subprocess.DETACHED_PROCESS
    else:
        kwargs["start_new_session"] = True
    os.makedirs(os.path.dirname(log_path), exist_ok=True)
    with open(log_path, "ab") as logf:
        return subprocess.Popen(cmd, cwd=ROOT_DIR, stdout=logf, stderr=subprocess.STDOUT, stdin=subprocess.DEVNULL,
                                close_fds=True, env=dict(os.environ, PYTHONIOENCODING="utf-8"), **kwargs)


def start_run(db, user_id, dry_run=False, sources="", wait_seconds=0):
    from automation import runner
    from automation import settings as auto_settings

    chosen, unknown = scrape_tools.parse_sources(sources)
    if unknown:
        return {"success": False, "error": f"Unknown source(s): {unknown}. Use any of {list(scrape_tools.PROVIDERS)}."}
    try:
        wait_seconds = max(0, min(int(wait_seconds or 0), MAX_WAIT_SECONDS))
    except (TypeError, ValueError):
        return {"success": False, "error": "wait_seconds must be a number (0-50)."}
    dry_run = bool(dry_run)
    online, age = worker_state(db)
    busy = scrape_tools.busy_reason()

    if online and not dry_run:
        run_id = runner.create_run_doc(user_id, db, trigger="manual", source="mcp", sources=chosen or None,
                                       mode="worker")
        command = {"userId": user_id, "command": "run", "source": "mcp", "createdAt": datetime.utcnow(),
                   "consumedAt": None, "runId": run_id}
        if chosen:
            command["sources"] = chosen
        command_id = db["automation_commands"].insert_one(command).inserted_id
        result = {"success": True, "run_id": str(run_id), "mode": "worker", "commandId": str(command_id),
                  "userId": str(user_id), "workerOnline": True, "pid": None, "log_file": None,
                  "sources_override": chosen or None,
                  "note": "The worker picks this up within ~10 s. Emails may be sent automatically per the "
                          "auto-send rules. Follow it with automation_run_status(run_id).",
                  "expiresInSeconds": auto_settings.command_ttl_seconds()}
        if busy:
            result["warning"] = f"{busy} The worker will record this run as skipped if that is still going on."
    else:
        if busy:
            return {"success": False, "error": busy, "workerOnline": online}
        run_id = ObjectId()
        mode = "dry-run" if dry_run else "one-off"
        log_path = run_log_path(run_id)
        runner.create_run_doc(user_id, db, trigger="manual", source="mcp", sources=chosen or None, dry_run=dry_run,
                              run_id=run_id, mode=mode, logFile=log_path, pid=None)
        try:
            proc = _spawn_detached(one_off_command(user_id, run_id, dry_run, chosen), log_path)
        except Exception as e:  # noqa: BLE001
            runner.fail_run(run_id, f"Could not start the run: {e}", db, status="failed")
            return {"success": False, "error": f"Could not start the run: {e}", "run_id": str(run_id)}
        # The run records its own pid when it starts; fill it in until then
        db["automation_runs"].update_one({"_id": run_id, "pid": None}, {"$set": {"pid": proc.pid}})
        if dry_run:
            note = ("Dry run started in the background: no scrape, no email, nothing queued. It lists what the "
                    "next real run would do with the jobs already scraped. Read it with automation_run_status(run_id).")
        else:
            note = ("The worker is offline, so a one-off run was started in the background (scrape, then auto-send "
                    "or queue; emails may be sent automatically per the auto-send rules). A run usually takes "
                    "minutes: poll automation_run_status(run_id) every ~30-60 s. Approved queue items are only "
                    "sent while the worker is running (scripts/start_automation_worker.bat).")
        result = {"success": True, "run_id": str(run_id), "mode": mode, "userId": str(user_id),
                  "workerOnline": online, "pid": proc.pid, "log_file": log_path, "sources_override": chosen or None,
                  "note": note}

    if wait_seconds:
        status = wait_for_run(db, user_id, result["run_id"], wait_seconds)
        result["status"] = status
        if status.get("status") in ACTIVE_STATUSES or status.get("status") == "starting":
            result["note"] = (f"Still running after {wait_seconds} s; call automation_run_status("
                              f"\"{result['run_id']}\") to follow it.")
        else:
            result["note"] = f"Run finished: {status.get('status')}."
    return result


def wait_for_run(db, user_id, run_id, seconds, poll=2.0):
    deadline = time.monotonic() + seconds
    while True:
        status = run_status(db, user_id, run_id)
        if status.get("status") not in ACTIVE_STATUSES + ("starting",) or time.monotonic() >= deadline:
            return status
        time.sleep(min(poll, max(0.1, deadline - time.monotonic())))


def _find_run(db, user_id, run_id):
    """(run, command, error). run_id may be a run id, a command id, or empty for the latest run."""
    runs, commands = db["automation_runs"], db["automation_commands"]
    run_id = (run_id or "").strip()
    if not run_id:
        return runs.find_one({"userId": user_id}, {"log": 0}, sort=[("startedAt", -1)]), None, None
    if not ObjectId.is_valid(run_id):
        return None, None, f"'{run_id}' is not a run id or command id."
    oid = ObjectId(run_id)
    run = runs.find_one({"_id": oid, "userId": user_id}, {"log": 0})
    if run:
        return run, None, None
    command = commands.find_one({"_id": oid, "userId": user_id})
    if not command:
        return None, None, f"No automation run or command with id '{run_id}'."
    if command.get("runId") is not None:
        run = runs.find_one({"_id": command["runId"]}, {"log": 0})
    return run, command, None


def _command_info(command):
    from automation import settings as auto_settings
    if not command:
        return None
    if command.get("consumedAt") is None:
        state = "expired" if auto_settings.command_expired(command) else "pending"
    else:
        state = "expired" if command.get("result") == "expired" else "consumed"
    return {"commandId": str(command["_id"]), "command": command.get("command"), "source": command.get("source"),
            "state": state, "result": command.get("result"), "createdAt": command.get("createdAt"),
            "consumedAt": command.get("consumedAt")}


def run_status(db, user_id, run_id=""):
    from automation import settings as auto_settings

    run, command, err = _find_run(db, user_id, run_id)
    if err:
        return {"success": False, "error": err}
    online, age = worker_state(db)
    settings = auto_settings.load_settings(user_id, db)
    auth_file = scrape_tools.read_json(scrape_tools.AUTH_STATUS_FILE)
    auth = None
    if auth_file.get("authRequired"):
        auth = {"providers": auth_file.get("authRequired"),
                "message": scrape_tools.strip_secrets(auth_file.get("message") or ""), "at": auth_file.get("at"),
                "action_needed": "Log in to these providers again on the PC (.pipeline_auth.json), then re-run."}
    base = {"success": True, "userId": str(user_id), "workerOnline": online, "heartbeatAgeSeconds": age,
            "nextRunAt": settings.get("nextRunAt") if settings.get("enabled") and not settings.get("paused") else None,
            "authRequired": auth, "command": _command_info(command)}
    if not run:
        if command:
            info = base["command"]
            base.update(status=info["state"], run_id=None, note={
                "pending": "The worker has not picked this command up yet"
                           + ("." if online else " and looks offline; it expires after "
                              f"{auto_settings.command_ttl_seconds()} s. run_automation starts a one-off run instead."),
                "expired": "This command expired before a worker picked it up; nothing was run.",
            }.get(info["state"], f"The command was handled ({info.get('result')}) but has no run attached."))
        else:
            base.update(status="none", run_id=None, note="No automation run yet. Start one with run_automation.")
        return base

    now = datetime.utcnow()
    status = run.get("status")
    started, finished = run.get("startedAt"), run.get("finishedAt")
    pid = run.get("pid")
    pid_alive = scrape_tools.pid_alive(pid) if pid else False
    notes = []
    if status in ACTIVE_STATUSES and pid and not pid_alive:
        # The process that ran (or was to run) it is gone and never wrote a final status
        status = "failed"
        notes.append(f"The run's process (pid {pid}) exited without finishing; see log_tail.")
    elif status == "queued" and run.get("mode") in ("one-off", "dry-run") and not pid:
        age_s = (now - started).total_seconds() if isinstance(started, datetime) else 0
        status = "starting" if age_s < STARTING_GRACE_SECONDS else "failed"
        if status == "failed":
            notes.append("The one-off run never started.")
    elif status == "queued" and run.get("mode") == "worker" and not online:
        notes.append("Waiting for the worker, which looks offline; the command expires after "
                     f"{auto_settings.command_ttl_seconds()} s and the run is then marked expired.")
    elapsed = None
    if isinstance(started, datetime):
        end = finished if isinstance(finished, datetime) else now
        elapsed = int((end - started).total_seconds())

    items = run.get("items") or []
    summary = run.get("summary") or {}
    dry = bool(run.get("dryRun"))
    queue_ids = [ObjectId(i["queueId"]) for i in items if i.get("queueId") and ObjectId.is_valid(i["queueId"])]
    current = {}
    if queue_ids:
        current = {str(d["_id"]): d.get("status")
                   for d in db["automation_queue"].find({"_id": {"$in": queue_ids}}, {"status": 1})}
    auto_sent = [{"title": i.get("title"), "company": i.get("company"), "contactEmail": i.get("contactEmail"),
                  "score": i.get("score")} for i in items if i.get("outcome") in AUTO_OUTCOMES]
    waiting = [{"queueId": i.get("queueId"), "title": i.get("title"), "company": i.get("company"),
                "score": i.get("score"), "reason": i.get("reason"), "contactEmail": i.get("contactEmail"),
                "emailVerified": bool(i.get("emailVerified")), "needs": "email" if not i.get("contactEmail")
                else "approval", "queueStatus": current.get(i.get("queueId"))}
               for i in items if i.get("outcome") in WAITING_OUTCOMES]
    errors = list(summary.get("errors") or [])
    for i in items:
        if i.get("outcome") == "error":
            line = f"{i.get('title')} at {i.get('company')}: {i.get('reason')}"[:300]
            if line not in errors:
                errors.append(line)

    result = dict(base)
    result.update({
        "run_id": str(run["_id"]), "status": status, "phase": "done" if status == "failed" else run.get("phase"),
        "phaseDetail": run.get("phaseDetail") or "", "dryRun": dry, "trigger": run.get("trigger"),
        "source": run.get("source"), "mode": run.get("mode") or "worker", "sources": run.get("sources"),
        "startedAt": started, "finishedAt": finished, "updatedAt": run.get("updatedAt"), "elapsed_seconds": elapsed,
        "summary": {"scraped": summary.get("scraped", 0), "qualified": summary.get("qualified", 0),
                    "processed": len(items),
                    ("wouldAutoSend" if dry else "autoSent"): summary.get("autoSent", 0),
                    ("wouldQueue" if dry else "waiting"): summary.get("queued", 0),
                    "skipped": summary.get("skipped", 0), "errors": len(errors)},
        ("wouldAutoSend" if dry else "autoSent"): auto_sent,
        ("wouldQueue" if dry else "waiting"): waiting,
        "skipped": [{"title": i.get("title"), "company": i.get("company"), "reason": i.get("reason")}
                    for i in items if i.get("outcome") == "skipped"],
        "errors": errors,
    })
    if dry:
        notes.append("Dry run: nothing was scraped, sent or queued. These are the jobs already scraped that the "
                     "next real run would handle this way.")
    elif any(w["queueStatus"] in ("pending_approval", "pending_email") for w in waiting):
        result["hint"] = ("For each waiting job call resolve_queue_item(queueId, \"send\") or "
                          "resolve_queue_item(queueId, \"skip\"); pass email=... when it needs a recruiter email. "
                          "Approved items are sent by the worker within ~15 s"
                          + ("." if online else " once it is running (it looks offline: "
                                                "scripts/start_automation_worker.bat)."))
    if status in ACTIVE_STATUSES + ("starting",):
        notes.append("Still running; call automation_run_status again in ~30-60 s.")
    if run.get("mode") in ("one-off", "dry-run") or run.get("logFile"):
        log_file = run.get("logFile") or run_log_path(run["_id"])
        text = scrape_tools._read_text(log_file)
        result.update(pid=pid, pid_alive=pid_alive, log_file=log_file,
                      log_tail=[scrape_tools.strip_secrets(l) for l in text.splitlines() if l.strip()][-LOG_TAIL_LINES:])
    if notes:
        result["note"] = " ".join(notes)
    return result


def status_extras(db, user_id):
    """What automation_status adds about runs and commands."""
    from automation import runner
    from automation import settings as auto_settings
    run = db["automation_runs"].find_one({"userId": user_id}, {"log": 0, "items": 0}, sort=[("startedAt", -1)])
    info = None
    if run:
        info = {"run_id": str(run["_id"]), "status": run.get("status"), "phase": run.get("phase"),
                "phaseDetail": run.get("phaseDetail") or "", "active": runner.run_is_active(run),
                "dryRun": bool(run.get("dryRun")), "trigger": run.get("trigger"), "source": run.get("source"),
                "startedAt": run.get("startedAt"), "finishedAt": run.get("finishedAt"),
                "summary": run.get("summary")}
    return {"run": info, "pendingCommands": auto_settings.pending_command_count(user_id, db),
            "commandTtlSeconds": auto_settings.command_ttl_seconds()}
