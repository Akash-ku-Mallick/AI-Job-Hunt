"""Scrape control and search-config editing for the MCP server (tools live in mcp_server/server.py).

Runs started here are tracked in:
  .mcp_scrape.json                 the latest MCP run (the "MCP scrape marker"; also checked by the dashboard)
  logs/mcp_scrape_<run_id>.json    per-run meta
  logs/mcp_scrape_<run_id>.log     per-run log (also mirrored into .pipeline.log for the dashboard)
  .pipeline_status.json            written in the dashboard's format so the dashboard shows the run
"""
import copy
import json
import os
import re
import secrets as _secrets
import subprocess
import sys
from datetime import datetime

ROOT_DIR = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
LOG_DIR = os.path.join(ROOT_DIR, "logs")
PIPELINE_STATUS_FILE = os.path.join(ROOT_DIR, ".pipeline_status.json")
PIPELINE_LOG_FILE = os.path.join(ROOT_DIR, ".pipeline.log")
PAUSE_FILE = os.path.join(ROOT_DIR, ".pipeline_pause")
AUTOMATION_LOCK_FILE = os.path.join(ROOT_DIR, ".automation_run.lock")
MCP_MARKER_FILE = os.path.join(ROOT_DIR, ".mcp_scrape.json")
AUTH_STATUS_FILE = os.path.join(ROOT_DIR, ".pipeline_auth.json")
RUNNER = os.path.join(os.path.dirname(os.path.abspath(__file__)), "scrape_runner.py")

PROVIDERS = ("linkedin", "indeed", "hirist", "naukri", "wellfound", "greenhouse")
EXIT_RE = re.compile(r"\[MCP_SCRAPE_EXIT\] code=(-?\d+)")


# --------------------------------------------------------------------------- helpers

def pid_alive(pid):
    from automation.util import pid_alive as _alive
    return _alive(pid)


def python_cmd():
    from automation.util import python_cmd as _py
    return _py()


def read_json(path):
    try:
        with open(path, "r", encoding="utf-8") as f:
            data = json.load(f)
        return data if isinstance(data, dict) else {}
    except (OSError, ValueError):
        return {}


def write_json(path, data):
    tmp = f"{path}.{os.getpid()}.tmp"
    with open(tmp, "w", encoding="utf-8") as f:
        json.dump(data, f)
    os.replace(tmp, path)


def _now():
    return datetime.utcnow()


def _iso(dt):
    return dt.isoformat() + "Z"


def _parse_iso(s):
    try:
        return datetime.fromisoformat(str(s).rstrip("Z"))
    except (TypeError, ValueError):
        return None


SECRET_KEY_RE = re.compile(r"token|secret|password|passwd|cookie|api[_-]?key", re.I)


def mask_secrets(obj):
    """Masks the value of any key whose name mentions token/secret/password/cookie/api key."""
    if isinstance(obj, dict):
        return {k: ("***" if SECRET_KEY_RE.search(str(k)) and v not in (None, "") else mask_secrets(v))
                for k, v in obj.items()}
    if isinstance(obj, list):
        return [mask_secrets(v) for v in obj]
    return obj


LOG_SECRET_RE = re.compile(
    r"(?i)((?:password|passwd|token|secret|api[_-]?key|cookie|li_at|authorization)[\"']?\s*[:=]\s*[\"']?)"
    r"(?:bearer\s+)?[^\s\"',;&]+")
URL_SECRET_RE = re.compile(r"(?i)([?&](?:token|key|apikey|api_key|access_token|sig|signature)=)[^&\s]+")


def strip_secrets(line):
    line = LOG_SECRET_RE.sub(r"\1***", line)
    return URL_SECRET_RE.sub(r"\1***", line)


def run_meta_path(run_id):
    return os.path.join(LOG_DIR, f"mcp_scrape_{run_id}.json")


def run_log_path(run_id):
    return os.path.join(LOG_DIR, f"mcp_scrape_{run_id}.log")


def _valid_run_id(run_id):
    return bool(re.fullmatch(r"[0-9A-Za-z-]{1,64}", run_id or ""))


def _read_lock_pid(path):
    try:
        with open(path, "r") as f:
            return int(f.read().strip() or 0)
    except (OSError, ValueError):
        return 0


# --------------------------------------------------------------------------- locking

def busy_reason():
    """Why a new scrape must not start now, or None when nothing is running."""
    marker = read_json(MCP_MARKER_FILE)
    if marker.get("status") == "running" and pid_alive(marker.get("pid")):
        return (f"An MCP scrape is already running (run_id {marker.get('runId')}, pid {marker.get('pid')}). "
                "Check it with scrape_status or stop it with stop_scrape.")
    status = read_json(PIPELINE_STATUS_FILE)
    if status.get("status") in ("Running", "Paused") and pid_alive(status.get("pid")):
        who = "an MCP scrape" if status.get("startedBy") == "mcp" else "the dashboard"
        return (f"A scraper pipeline started from {who} is {status['status'].lower()} (pid {status.get('pid')}). "
                "Wait for it to finish (scrape_status shows progress) or stop it first.")
    lock_pid = _read_lock_pid(AUTOMATION_LOCK_FILE)
    if lock_pid and pid_alive(lock_pid):
        return (f"The automation worker is in the middle of a run (pid {lock_pid}, {os.path.basename(AUTOMATION_LOCK_FILE)}). "
                "Try again after it finishes (automation_status shows the last run).")
    return None


# --------------------------------------------------------------------------- sources / configs

def has_search_criteria(cfg):
    if not cfg:
        return False
    if (cfg.get("role") or "").strip() or (cfg.get("customUrl") or "").strip():
        return True
    return any((s.get("role") or "").strip() for s in (cfg.get("searches") or []) if isinstance(s, dict))


def provider_enabled(doc, source):
    cfg = ((doc or {}).get("providers") or {}).get(source) or {}
    return cfg.get("isEnabled") is not False


def default_sources(doc, have_override=False):
    """Enabled providers with a role / search URL configured. With a role override any enabled provider runs."""
    providers = (doc or {}).get("providers") or {}
    enabled = [s for s in PROVIDERS if provider_enabled(doc, s)]
    chosen = [s for s in enabled if has_search_criteria(providers.get(s))]
    if not chosen and have_override:
        chosen = enabled
    return chosen


def parse_sources(sources):
    """Accepts a list or a comma/space separated string. Returns (sources, unknown)."""
    if isinstance(sources, str):
        items = re.split(r"[,\s]+", sources)
    else:
        items = list(sources or [])
    out, unknown = [], []
    for s in items:
        s = str(s).strip().lower()
        if not s:
            continue
        if s in ("all", "any"):
            out.extend(p for p in PROVIDERS if p not in out)
        elif s in PROVIDERS:
            if s not in out:
                out.append(s)
        else:
            unknown.append(s)
    return out, unknown


def pipeline_command(sources, workers, user_id, max_jobs, role="", location=""):
    cmd = [python_cmd(), "-u", os.path.join(ROOT_DIR, "scraper_pipeline.py"), "--workers", str(workers),
           "--sources", *sources, "--max-jobs", str(max_jobs)]
    if user_id:
        cmd += ["--user-id", str(user_id)]
    if role:
        cmd += ["--role", role]
    if location:
        cmd += ["--location", location]
    return cmd


# --------------------------------------------------------------------------- start / status / stop

def start_scrape(user_id, config_doc, sources="", max_jobs=25, workers=3, role="", location=""):
    role, location = (role or "").strip(), (location or "").strip()
    chosen, unknown = parse_sources(sources)
    if unknown:
        return {"success": False, "error": f"Unknown source(s): {unknown}. Use any of {list(PROVIDERS)}."}
    if not chosen:
        chosen = default_sources(config_doc, have_override=bool(role))
        if not chosen:
            return {"success": False, "error": "No enabled source has search criteria. Set a role with "
                                               "update_search_config, or pass role=... (and sources=...)."}
    try:
        max_jobs = max(1, min(int(max_jobs), 200))
        workers = max(1, min(int(workers), 8))
    except (TypeError, ValueError):
        return {"success": False, "error": "max_jobs and workers must be numbers."}

    reason = busy_reason()
    if reason:
        return {"success": False, "error": reason}

    os.makedirs(LOG_DIR, exist_ok=True)
    run_id = _now().strftime("%Y%m%d-%H%M%S") + "-" + _secrets.token_hex(2)
    log_path, meta_path = run_log_path(run_id), run_meta_path(run_id)
    cmd = pipeline_command(chosen, workers, user_id, max_jobs, role, location)
    meta = {"runId": run_id, "pid": None, "status": "running", "startedBy": "mcp", "userId": str(user_id or ""),
            "sources": chosen, "workers": workers, "maxJobs": max_jobs, "role": role, "location": location,
            "logFile": log_path, "startedAt": _iso(_now()), "exitCode": None}
    write_json(meta_path, meta)
    write_json(MCP_MARKER_FILE, meta)

    # Same resets the dashboard's pipeline/start route does
    with open(PIPELINE_LOG_FILE, "w", encoding="utf-8"):
        pass
    try:
        os.remove(PAUSE_FILE)
    except OSError:
        pass

    runner_cmd = [python_cmd(), "-u", RUNNER, "--run-id", run_id, "--meta", meta_path, "--marker", MCP_MARKER_FILE,
                  "--status-file", PIPELINE_STATUS_FILE, "--dashboard-log", PIPELINE_LOG_FILE, "--", *cmd]
    kwargs = {}
    if os.name == "nt":
        kwargs["creationflags"] = subprocess.CREATE_NEW_PROCESS_GROUP | subprocess.DETACHED_PROCESS
    else:
        kwargs["start_new_session"] = True
    with open(log_path, "ab") as logf:
        proc = subprocess.Popen(runner_cmd, cwd=ROOT_DIR, stdout=logf, stderr=subprocess.STDOUT,
                                stdin=subprocess.DEVNULL, close_fds=True,
                                env=dict(os.environ, PYTHONIOENCODING="utf-8"), **kwargs)
    # The runner records its own pid; fill it in now too unless it already finished
    for path in (meta_path, MCP_MARKER_FILE):
        data = read_json(path)
        if data.get("runId") == run_id and data.get("pid") is None:
            data["pid"] = proc.pid
            write_json(path, data)
    status = read_json(PIPELINE_STATUS_FILE)
    if status.get("runId") != run_id:
        write_json(PIPELINE_STATUS_FILE, {"status": "Running", "pid": proc.pid, "exitCode": None, "sources": chosen,
                                          "startedBy": "mcp", "runId": run_id})
    return {"success": True, "run_id": run_id, "pid": proc.pid, "sources": chosen, "max_jobs": max_jobs,
            "workers": workers, "role_override": role or None, "location_override": location or None,
            "log_file": log_path,
            "note": "Running in the background. Poll scrape_status (every ~30-60 s); a run usually takes minutes."}


COUNT_PATTERNS = {
    "scraped_per_source": re.compile(r"Extracted (\d+) raw jobs from (.+?)\."),
    "scraped_total": re.compile(r"Total raw jobs extracted across all providers: (\d+)"),
    "tier1": re.compile(r"\[FastFilter Tier 1\] Total input: (\d+) \| Passed: (\d+)"),
    "qualified": re.compile(r"Filtering complete! (\d+) / (\d+) jobs qualified"),
    "saved": re.compile(r"\[MongoDB Sync\] (\d+) new jobs inserted.*?, (\d+) existing jobs refreshed"),
    "final": re.compile(r"Raw Scraped: (\d+) \| Qualified: (\d+) \| Newly Inserted: (\d+)"),
}
AUTH_LINE_RE = re.compile(r"\[AUTH_REQUIRED\] (\w+): (.*)")


def parse_log(text):
    """Counts and markers from a pipeline log."""
    counts = {"scraped": None, "scraped_by_source": {}, "tier1_input": None, "tier1_passed": None,
              "qualified": None, "saved_new": None, "refreshed": None}
    t1_in = t1_pass = 0
    t1_seen = False
    for m in COUNT_PATTERNS["scraped_per_source"].finditer(text):
        counts["scraped_by_source"][m.group(2)] = int(m.group(1))
    for m in COUNT_PATTERNS["tier1"].finditer(text):
        t1_seen = True
        t1_in += int(m.group(1))
        t1_pass += int(m.group(2))
    if t1_seen:
        counts["tier1_input"], counts["tier1_passed"] = t1_in, t1_pass
    m = COUNT_PATTERNS["scraped_total"].search(text)
    if m:
        counts["scraped"] = int(m.group(1))
    elif counts["scraped_by_source"]:
        counts["scraped"] = sum(counts["scraped_by_source"].values())
    m = COUNT_PATTERNS["qualified"].search(text)
    if m:
        counts["qualified"] = int(m.group(1))
    m = COUNT_PATTERNS["saved"].search(text)
    if m:
        counts["saved_new"], counts["refreshed"] = int(m.group(1)), int(m.group(2))
    m = COUNT_PATTERNS["final"].search(text)
    if m:
        counts["scraped"], counts["qualified"], counts["saved_new"] = (int(m.group(1)), int(m.group(2)),
                                                                        int(m.group(3)))
    exit_m = list(EXIT_RE.finditer(text))
    auth = {}
    for m in AUTH_LINE_RE.finditer(text):
        auth[m.group(1)] = strip_secrets(m.group(2).strip())
    return {"counts": counts, "exit_code": int(exit_m[-1].group(1)) if exit_m else None,
            "complete": "PIPELINE EXECUTION COMPLETE" in text,
            "no_jobs": "No jobs were extracted from any provider" in text,
            "stopped": "[MCP_SCRAPE_STOPPED]" in text,
            "auth_required": [{"provider": p, "message": msg} for p, msg in auth.items()]}


def _read_text(path):
    try:
        with open(path, "r", encoding="utf-8", errors="replace") as f:
            return f.read()
    except OSError:
        return ""


def _load_run(run_id=""):
    """(meta, error). An empty run_id means the latest MCP run."""
    run_id = (run_id or "").strip()
    if run_id:
        if not _valid_run_id(run_id):
            return None, f"Invalid run_id '{run_id}'."
        meta = read_json(run_meta_path(run_id))
        return (meta, None) if meta else (None, f"No MCP scrape with run_id '{run_id}'.")
    meta = read_json(MCP_MARKER_FILE)
    return (meta, None) if meta else (None, None)


def scrape_status(run_id="", tail_lines=25):
    meta, err = _load_run(run_id)
    if err:
        return {"success": False, "error": err}
    if meta:
        source = "mcp"
        log_text = _read_text(meta.get("logFile") or run_log_path(meta.get("runId", "")))
        pid = meta.get("pid")
    else:
        # No MCP run yet: report the dashboard's pipeline instead
        status = read_json(PIPELINE_STATUS_FILE)
        if not status:
            return {"success": True, "state": "idle", "message": "No scrape has been started yet."}
        source = "dashboard"
        log_text = _read_text(PIPELINE_LOG_FILE)
        pid = status.get("pid")
        meta = {"status": {"Running": "running", "Paused": "paused", "Success": "finished"}.get(
            status.get("status"), "failed"), "sources": status.get("sources"), "exitCode": status.get("exitCode")}

    parsed = parse_log(log_text)
    alive = pid_alive(pid) if pid else False
    recorded = meta.get("status")
    if recorded == "stopped":
        state = "stopped"
    elif recorded in ("running", "paused") and alive:
        state = recorded
    else:
        code = parsed["exit_code"] if parsed["exit_code"] is not None else meta.get("exitCode")
        if code is None and recorded == "finished":
            code = 0
        if code == 0:
            state = "finished"
        elif recorded == "running" and pid is None and source == "mcp":
            started = _parse_iso(meta.get("startedAt"))
            state = "starting" if started and (_now() - started).total_seconds() < 30 else "failed"
        else:
            state = "failed"
    started, finished = _parse_iso(meta.get("startedAt")), _parse_iso(meta.get("finishedAt"))
    elapsed = None
    if started:
        elapsed = int(((finished or _now()) - started).total_seconds())

    auth_file = read_json(AUTH_STATUS_FILE)
    lines = [strip_secrets(l) for l in log_text.splitlines() if l.strip()][-max(1, min(int(tail_lines), 200)):]
    result = {
        "success": True, "startedBy": source, "run_id": meta.get("runId"), "state": state, "pid": pid,
        "pid_alive": alive, "sources": meta.get("sources"), "role_override": meta.get("role") or None,
        "location_override": meta.get("location") or None, "startedAt": meta.get("startedAt"),
        "finishedAt": meta.get("finishedAt"), "elapsed_seconds": elapsed,
        "exit_code": parsed["exit_code"] if parsed["exit_code"] is not None else meta.get("exitCode"),
        "counts": parsed["counts"], "pipeline_complete": parsed["complete"],
        "auth_required": parsed["auth_required"],
        "auth_status_file": {"authRequired": auth_file.get("authRequired") or [],
                             "message": strip_secrets(auth_file.get("message") or ""),
                             "at": auth_file.get("at")} if auth_file else None,
        "log_file": meta.get("logFile"), "log_tail": lines,
    }
    if parsed["no_jobs"]:
        result["note"] = "No jobs were extracted from any provider."
    if parsed["auth_required"] or (auth_file.get("authRequired") if auth_file else None):
        result["action_needed"] = ("A provider needs a fresh login (LinkedIn authwall etc.). Log in again from the "
                                   "dashboard / authenticated_scraper.py, then re-run the scrape.")
    return result


def kill_tree(pid):
    if os.name == "nt":
        r = subprocess.run(["taskkill", "/T", "/F", "/PID", str(int(pid))], capture_output=True, text=True)
        return r.returncode == 0, (r.stdout or r.stderr or "").strip()
    import signal
    try:
        os.killpg(os.getpgid(int(pid)), signal.SIGTERM)
        return True, "SIGTERM sent to process group"
    except OSError as e:
        return False, str(e)


def stop_scrape(run_id="", force=False):
    meta, err = _load_run(run_id)
    if err:
        return {"success": False, "error": err}
    status = read_json(PIPELINE_STATUS_FILE)
    if meta and meta.get("status") == "running" and pid_alive(meta.get("pid")):
        pid = meta["pid"]
        ok, detail = kill_tree(pid)
        stamp = _iso(_now())
        meta.update(status="stopped", exitCode=None, finishedAt=stamp, stoppedAt=stamp)
        write_json(run_meta_path(meta["runId"]), meta)
        if read_json(MCP_MARKER_FILE).get("runId") == meta["runId"]:
            write_json(MCP_MARKER_FILE, meta)
        if status.get("runId") == meta["runId"] or status.get("pid") == pid:
            write_json(PIPELINE_STATUS_FILE, dict(status, status="Failed", exitCode=-1, stoppedBy="mcp"))
        try:
            with open(meta.get("logFile") or run_log_path(meta["runId"]), "a", encoding="utf-8") as f:
                f.write(f"[MCP_SCRAPE_STOPPED] at {stamp}\n")
        except OSError:
            pass
        try:
            os.remove(PAUSE_FILE)
        except OSError:
            pass
        return {"success": ok, "run_id": meta["runId"], "pid": pid, "state": "stopped" if ok else "unknown",
                "detail": detail}
    if run_id:
        return {"success": False, "error": f"Run {run_id} is not running (state: {meta.get('status')})."}
    # No MCP run in progress: maybe a dashboard run
    if status.get("status") in ("Running", "Paused") and pid_alive(status.get("pid")):
        if not force:
            return {"success": False, "error": "The running scrape was started from the dashboard, not MCP. "
                                               "Pass force=True to stop it anyway."}
        ok, detail = kill_tree(status["pid"])
        write_json(PIPELINE_STATUS_FILE, dict(status, status="Failed", exitCode=-1, stoppedBy="mcp"))
        try:
            os.remove(PAUSE_FILE)
        except OSError:
            pass
        return {"success": ok, "pid": status["pid"], "startedBy": "dashboard", "state": "stopped" if ok else "unknown",
                "detail": detail}
    return {"success": False, "error": "No scrape is running."}


# --------------------------------------------------------------------------- search configs

COMMON_FIELDS = {"role", "location", "salaryMin", "salaryCurrency", "salaryPeriod", "customInstructions",
                 "minScore", "llmModel", "isEnabled", "customUrl", "maxJobs"}
PROVIDER_FIELDS = {
    "linkedin": COMMON_FIELDS | {"workMode"},
    "indeed": COMMON_FIELDS | {"fromage", "radius", "workMode"},
    "hirist": COMMON_FIELDS | {"minexp", "maxexp", "posting", "workMode"},
    "naukri": COMMON_FIELDS | {"experience", "jobAge", "workMode"},
    "wellfound": COMMON_FIELDS | {"workMode"},
    "greenhouse": COMMON_FIELDS | {"datePosted", "salaryBucket", "workTypes", "employmentTypes"},
}
LINKEDIN_TARGET_FIELDS = {"role", "location", "salaryMin", "salaryCurrency", "salaryPeriod", "workMode",
                          "customInstructions", "llmModel"}
DATE_FIELD = {"indeed": "fromage", "hirist": "posting", "naukri": "jobAge", "greenhouse": "datePosted"}
ALIASES = {"enabled": "isEnabled", "locations": "location", "searchUrl": "customUrl", "url": "customUrl",
           "salary": "salaryMin", "currency": "salaryCurrency", "period": "salaryPeriod",
           "model": "llmModel", "instructions": "customInstructions", "min_score": "minScore",
           "max_jobs": "maxJobs", "work_mode": "workMode", "keywords": "role", "title": "role"}
FIELD_HELP = {
    "role": "job title / keywords, e.g. 'React Developer'",
    "location": "city or comma list, e.g. 'Pune' or 'Pune, Remote' (alias: locations as a list)",
    "workMode": "linkedin: remote/hybrid/onsite/all (list ok); others: All/Remote/Hybrid/On-site",
    "experience": "naukri: years (int); hirist: 'min-max' e.g. '2-5' sets minexp/maxexp",
    "datePosted": "max age in days -> indeed.fromage / hirist.posting / naukri.jobAge, or past_day|past_five_days|past_ten_days|past_thirty_days for greenhouse",
    "salaryBucket": "greenhouse salary filter e.g. 'more_than_80k', 'more_than_120k'",
    "workTypes": "greenhouse: list/comma of remote, hybrid, in_person",
    "employmentTypes": "greenhouse: list/comma of full_time, part_time, contract, temporary, internship",
    "salaryMin": "number (string stored like the dashboard)", "salaryCurrency": "INR or USD",
    "salaryPeriod": "Monthly or Yearly", "minScore": "0-100", "maxJobs": "1-200 raw jobs per run",
    "llmModel": "model id, e.g. 'openai/gpt-oss-120b'", "customInstructions": "free text for the LLM filter",
    "isEnabled": "true/false (alias: enabled)", "customUrl": "full search URL, overrides role/location (alias: searchUrl)",
    "fromage": "indeed: max job age in days, 1-30", "radius": "indeed: search radius in km, 0-500",
    "posting": "hirist: max job age in days, 1-30", "jobAge": "naukri: max job age in days, 1-30",
    "minexp": "hirist: minimum years of experience, 0-40", "maxexp": "hirist: maximum years of experience, 0-40",
}

# Example value for each key, shown by search_config_help.
FIELD_EXAMPLES = {
    "role": "React Developer", "location": "Pune", "workMode": "remote", "experience": 3, "datePosted": 7,
    "salaryMin": 100000, "salaryCurrency": "INR", "salaryPeriod": "Monthly", "minScore": 75, "maxJobs": 25,
    "llmModel": "openai/gpt-oss-120b", "customInstructions": "Prefer MERN and Next.js; skip Angular and .NET",
    "isEnabled": True, "customUrl": "https://www.naukri.com/react-developer-jobs-in-pune",
    "fromage": 3, "radius": 25, "posting": 3, "jobAge": 3, "minexp": 2, "maxexp": 5,
}


def search_config_help(source=""):
    """The keys update_search_config accepts: for one provider, or an overview of all four."""
    source = (source or "").strip().lower()
    if source and source not in PROVIDERS:
        return {"success": False, "error": f"Unknown source '{source}'. Use one of {list(PROVIDERS)}, or leave it empty."}
    aliases_by_field = {}
    for alias, field in ALIASES.items():
        aliases_by_field.setdefault(field, []).append(alias)

    def describe(src):
        keys = []
        for key in allowed_fields(src):
            if key == "datePosted" or (key == "experience" and src == "hirist"):
                target = DATE_FIELD[src] if key == "datePosted" else "minexp/maxexp"
                aliases = [f"shortcut for {target}"]
            else:
                aliases = aliases_by_field.get(key, [])
            example = "2-5" if (key == "experience" and src == "hirist") else FIELD_EXAMPLES.get(key)
            keys.append({"key": key, "meaning": FIELD_HELP.get(key, ""), "example": example,
                         "aliases": aliases})
        entry = {"source": src, "keys": keys}
        if src == "linkedin":
            entry["searchTargets"] = {
                "note": "LinkedIn keeps several searches. Pass target_index to pick one (0-based); "
                        "target_index = number of targets adds a new one. Target 0 also sets the root fields.",
                "keysPerTarget": sorted(LINKEDIN_TARGET_FIELDS),
                "notEditable": "datePosted (LinkedIn always searches the last 24 hours)",
            }
        return entry

    examples = [
        'update_search_config("linkedin", {"role": "React Developer", "location": "Pune"})',
        'update_search_config("naukri", {"datePosted": 7, "experience": 3})',
        'update_search_config("indeed", {"enabled": false})',
        'update_search_config("hirist", {"experience": "2-5", "minScore": 70})',
    ]
    related = {"get_search_config": "see current values", "scrape_jobs": "search once without saving (role=, location=)"}
    if source:
        return {"success": True, **describe(source), "examples": [e for e in examples if f'"{source}"' in e], "related": related}
    return {
        "success": True,
        "providers": list(PROVIDERS),
        "commonKeys": sorted(COMMON_FIELDS),
        "providerSpecificKeys": {p: sorted(set(allowed_fields(p)) - COMMON_FIELDS) for p in PROVIDERS},
        "keyDetails": {k: {"meaning": v, "example": FIELD_EXAMPLES.get(k), "aliases": aliases_by_field.get(k, [])}
                       for k, v in sorted(FIELD_HELP.items())},
        "linkedinTargets": describe("linkedin")["searchTargets"],
        "examples": examples,
        "related": related,
        "tip": "Call search_config_help(source) for one provider's keys only.",
    }

WORK_MODE_LINKEDIN = {"onsite": "1", "on-site": "1", "on site": "1", "office": "1", "1": "1", "remote": "2",
                      "wfh": "2", "2": "2", "hybrid": "3", "3": "3"}
WORK_MODE_OTHER = {"all": "All", "any": "All", "remote": "Remote", "wfh": "Remote", "hybrid": "Hybrid",
                   "onsite": "On-site", "on-site": "On-site", "on site": "On-site", "office": "On-site"}


def allowed_fields(source):
    fields = set(PROVIDER_FIELDS[source])
    if source in DATE_FIELD:
        fields.add("datePosted")
    if source == "hirist":
        fields.add("experience")
    return sorted(fields)


def _int(value, name, lo, hi):
    try:
        n = int(float(str(value).strip()))
    except (TypeError, ValueError):
        raise ValueError(f"{name} must be a number (got {value!r}).")
    if not lo <= n <= hi:
        raise ValueError(f"{name} must be between {lo} and {hi} (got {n}).")
    return n


def _bool(value, name):
    if isinstance(value, bool):
        return value
    s = str(value).strip().lower()
    if s in ("true", "yes", "1", "on", "enabled"):
        return True
    if s in ("false", "no", "0", "off", "disabled"):
        return False
    raise ValueError(f"{name} must be true or false (got {value!r}).")


def _coerce(source, field, value):
    """Validates one value and converts it to the type the dashboard stores."""
    if field in ("role", "location", "customInstructions", "llmModel"):
        if isinstance(value, (list, tuple)):
            value = ", ".join(str(v).strip() for v in value if str(v).strip())
        value = str(value if value is not None else "").strip()
        if field == "customInstructions" and len(value) > 4000:
            raise ValueError("customInstructions is limited to 4000 characters.")
        if field != "customInstructions" and len(value) > 200:
            raise ValueError(f"{field} is limited to 200 characters.")
        return value
    if field == "customUrl":
        value = str(value or "").strip()
        if value and not re.match(r"https?://", value):
            raise ValueError("customUrl must be a full http(s) URL (or empty to clear it).")
        return value
    if field == "salaryMin":
        if value in (None, ""):
            return ""
        return str(_int(str(value).replace(",", ""), "salaryMin", 0, 10 ** 9))
    if field == "salaryCurrency":
        v = str(value).strip().upper()
        if v not in ("INR", "USD"):
            raise ValueError("salaryCurrency must be INR or USD.")
        return v
    if field == "salaryPeriod":
        v = str(value).strip().capitalize()
        v = {"Year": "Yearly", "Annual": "Yearly", "Annually": "Yearly", "Lpa": "Yearly", "Month": "Monthly"}.get(v, v)
        if v not in ("Monthly", "Yearly"):
            raise ValueError("salaryPeriod must be Monthly or Yearly.")
        return v
    if field == "minScore":
        return _int(value, "minScore", 0, 100)
    if field == "maxJobs":
        return _int(value, "maxJobs", 1, 200)
    if field == "isEnabled":
        return _bool(value, "isEnabled")
    if field == "workMode":
        items = value if isinstance(value, (list, tuple)) else re.split(r"\s*,\s*", str(value or "").strip())
        items = [str(i).strip().lower() for i in items if str(i).strip()]
        if source == "linkedin":
            if not items or items in (["all"], ["any"]):
                return ["1", "2", "3"]
            out = []
            for i in items:
                if i not in WORK_MODE_LINKEDIN:
                    raise ValueError(f"workMode '{i}' is not valid for linkedin; use remote, hybrid, onsite or all.")
                if WORK_MODE_LINKEDIN[i] not in out:
                    out.append(WORK_MODE_LINKEDIN[i])
            return out
        if len(items) != 1 or items[0] not in WORK_MODE_OTHER:
            raise ValueError(f"workMode for {source} must be one of All, Remote, Hybrid, On-site.")
        return WORK_MODE_OTHER[items[0]]
    if field in ("fromage", "posting", "jobAge"):
        return str(_int(value, field, 1, 30))
    if field == "datePosted":
        from scraper_engine.greenhouse_provider import DATE_POSTED_OPTIONS, normalize_date_posted
        if str(value or "").strip().lower() in ("", "any", "all"):
            return ""
        norm = normalize_date_posted(value)
        if not norm:
            raise ValueError(f"datePosted for greenhouse must be one of {list(DATE_POSTED_OPTIONS)} (or days 1/5/10/30).")
        return norm
    if field == "salaryBucket":
        from scraper_engine.greenhouse_provider import SALARY_OPTIONS
        val = str(value or "").strip().lower()
        if val and val not in SALARY_OPTIONS:
            raise ValueError(f"salaryBucket must be one of {list(SALARY_OPTIONS)}.")
        return val
    if field == "workTypes":
        from scraper_engine.greenhouse_provider import WORK_TYPE_ALIASES, WORK_TYPE_OPTIONS
        items = value if isinstance(value, (list, tuple)) else re.split(r"\s*,\s*", str(value or "").strip())
        out = []
        for item in items:
            low = str(item).strip().lower()
            if not low:
                continue
            mapped = WORK_TYPE_ALIASES.get(low, low)
            if mapped not in WORK_TYPE_OPTIONS:
                raise ValueError(f"workTypes items must be in {list(WORK_TYPE_OPTIONS)} (got {item!r}).")
            if mapped not in out:
                out.append(mapped)
        return out
    if field == "employmentTypes":
        from scraper_engine.greenhouse_provider import EMPLOYMENT_TYPE_ALIASES, EMPLOYMENT_TYPE_OPTIONS
        items = value if isinstance(value, (list, tuple)) else re.split(r"\s*,\s*", str(value or "").strip())
        out = []
        for item in items:
            low = str(item).strip().lower()
            if not low:
                continue
            mapped = EMPLOYMENT_TYPE_ALIASES.get(low, low)
            if mapped not in EMPLOYMENT_TYPE_OPTIONS:
                raise ValueError(f"employmentTypes items must be in {list(EMPLOYMENT_TYPE_OPTIONS)} (got {item!r}).")
            if mapped not in out:
                out.append(mapped)
        return out
    if field == "radius":
        return str(_int(value, "radius", 0, 500))
    if field in ("minexp", "maxexp", "experience"):
        return str(_int(value, field, 0, 40))
    raise ValueError(f"Unsupported field {field}.")


def _normalize_changes(source, changes):
    """Resolves aliases, rejects unknown fields and returns {field: coerced value}."""
    if not isinstance(changes, dict) or not changes:
        raise ValueError("changes must be a non-empty object, e.g. {\"role\": \"React Developer\", \"location\": \"Pune\"}.")
    allowed = set(PROVIDER_FIELDS[source])
    out, unknown = {}, []
    for key, value in changes.items():
        field = ALIASES.get(key, key)
        if field == "datePosted":
            if source not in DATE_FIELD:
                raise ValueError("LinkedIn searches are always limited to the last 24 hours; datePosted cannot be changed.")
            field = DATE_FIELD[source]
        if field == "experience" and source == "hirist":
            m = re.fullmatch(r"\s*(\d+)\s*(?:-|to)\s*(\d+)\s*", str(value))
            lo, hi = (m.group(1), m.group(2)) if m else (value, value)
            out["minexp"], out["maxexp"] = _coerce(source, "minexp", lo), _coerce(source, "maxexp", hi)
            if int(out["minexp"]) > int(out["maxexp"]):
                raise ValueError("experience: min must not exceed max.")
            continue
        if field not in allowed:
            unknown.append(key)
            continue
        out[field] = _coerce(source, field, value)
    if unknown:
        help_lines = {f: FIELD_HELP.get(f, "") for f in allowed_fields(source)}
        raise ValueError(f"Unknown or non-editable field(s) for {source}: {unknown}. Allowed: {help_lines}. "
                         f"Call search_config_help(\"{source}\") for details and examples.")
    return out


def _diff(before, after, prefix=""):
    changes = {}
    for key in sorted(set(before) | set(after)):
        b, a = before.get(key), after.get(key)
        if isinstance(b, dict) and isinstance(a, dict):
            changes.update(_diff(b, a, f"{prefix}{key}."))
        elif isinstance(b, list) and isinstance(a, list) and key == "searches":
            for i in range(max(len(b), len(a))):
                bi = b[i] if i < len(b) else {}
                ai = a[i] if i < len(a) else {}
                if bi != ai:
                    changes.update(_diff(bi if isinstance(bi, dict) else {}, ai if isinstance(ai, dict) else {},
                                         f"{prefix}searches[{i}]."))
        elif b != a:
            changes[f"{prefix}{key}"] = {"before": b, "after": a}
    return changes


def default_provider_config(source):
    from mongo_client import DEFAULT_SEARCH_CONFIG
    return copy.deepcopy(DEFAULT_SEARCH_CONFIG["providers"][source])


def apply_config_changes(source, current, changes, target_index=None):
    """Pure merge: returns (new_config, diff). Raises ValueError with a helpful message on bad input."""
    source = (source or "").strip().lower()
    if source not in PROVIDERS:
        raise ValueError(f"Unknown source '{source}'. Use one of {list(PROVIDERS)}.")
    before = copy.deepcopy(current or default_provider_config(source))
    new = copy.deepcopy(before)
    fields = _normalize_changes(source, changes)

    if source != "linkedin":
        if target_index not in (None, 0):
            raise ValueError("target_index only applies to linkedin (which has several search targets).")
        new.update(fields)
        return new, _diff(before, new)

    searches = [dict(s) for s in (new.get("searches") or []) if isinstance(s, dict)]
    if not searches:
        # Legacy config with only root fields: turn it into target 0, like the dashboard does
        searches = [{"role": new.get("role", ""), "location": new.get("location", ""),
                     "salaryMin": new.get("salaryMin", ""), "salaryCurrency": new.get("salaryCurrency", "INR"),
                     "salaryPeriod": new.get("salaryPeriod", "Monthly"),
                     "workMode": _coerce("linkedin", "workMode", new.get("workMode") or "all"),
                     "customInstructions": new.get("customInstructions", ""),
                     "llmModel": new.get("llmModel", "")}]
    target_fields = {k: v for k, v in fields.items() if k in LINKEDIN_TARGET_FIELDS}
    root_fields = {k: v for k, v in fields.items() if k not in LINKEDIN_TARGET_FIELDS}
    if target_index is None and "llmModel" in target_fields:
        root_fields["llmModel"] = target_fields.pop("llmModel")  # no target given: the provider-wide model
    if target_fields or target_index is not None:
        idx = 0 if target_index is None else target_index
        try:
            idx = int(idx)
        except (TypeError, ValueError):
            raise ValueError("target_index must be an integer.")
        if idx == len(searches):
            if not target_fields.get("role"):
                raise ValueError("A new LinkedIn target (target_index = number of targets) needs a role.")
            base = searches[0]
            searches.append({"role": "", "location": "", "salaryMin": "",
                             "salaryCurrency": base.get("salaryCurrency", "INR"),
                             "salaryPeriod": base.get("salaryPeriod", "Monthly"), "workMode": ["1", "2", "3"],
                             "customInstructions": "", "llmModel": new.get("llmModel") or base.get("llmModel", "")})
        elif not 0 <= idx < len(searches):
            raise ValueError(f"target_index {idx} is out of range: linkedin has {len(searches)} target(s) "
                             f"(0..{len(searches) - 1}); use {len(searches)} to append a new one.")
        searches[idx].update(target_fields)
    new.update(root_fields)
    new["searches"] = searches
    primary = searches[0]
    # Mirror the primary target to the root for legacy readers, exactly like the dashboard's POST
    for key in ("role", "location", "salaryMin", "salaryCurrency", "salaryPeriod", "customInstructions"):
        new[key] = primary.get(key, "")
    wm = primary.get("workMode") or ["1", "2", "3"]
    new["workMode"] = ",".join(wm) if isinstance(wm, list) else str(wm)
    return new, _diff(before, new)


def load_config_doc(db, user_id):
    """The user's user_search_configs document (the Configs page's storage), or None."""
    if db is None:
        return None
    return db["user_search_configs"].find_one({"userId": user_id})


def get_provider_config(source, db, user_id):
    """(config, storage) where storage is 'mongo', 'default' or 'file' (no-DB local mode, like the dashboard)."""
    if db is not None:
        doc = load_config_doc(db, user_id)
        cfg = ((doc or {}).get("providers") or {}).get(source)
        return (copy.deepcopy(cfg), "mongo") if cfg else (default_provider_config(source), "default")
    cfg = read_json(os.path.join(ROOT_DIR, f"{source}_config.json"))
    return (cfg, "file") if cfg else (default_provider_config(source), "default")


def save_provider_config(source, cfg, db, user_id):
    if db is not None:
        db["user_search_configs"].update_one(
            {"userId": user_id}, {"$set": {f"providers.{source}": cfg, "updatedAt": datetime.utcnow()}}, upsert=True)
        return "mongo"
    with open(os.path.join(ROOT_DIR, f"{source}_config.json"), "w", encoding="utf-8") as f:
        json.dump(cfg, f, indent=2)
    return "file"
