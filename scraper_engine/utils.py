"""Shared helpers for scraper providers: subprocess timeouts, the pipeline pause lock and title cleanup."""
import os
import subprocess
import time

# Timeouts (seconds) for external commands.
BROWSER_CMD_TIMEOUT = 120
JD_PARSER_TIMEOUT = 180

# Repo root: the dashboard's pipeline/pause and pipeline/resume routes use
# path.join(process.cwd(), '..', '.pipeline_pause') with cwd = dashboard/, i.e. the repo root.
PROJECT_ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
PAUSE_FILE = os.path.join(PROJECT_ROOT, ".pipeline_pause")
DEFAULT_PAUSE_MAX_SECONDS = 600

# Keys a search target may override per search (LinkedIn searches[] entries).
TARGET_SETTING_KEYS = ("role", "location", "customInstructions", "salaryMin", "salaryCurrency",
                       "salaryPeriod", "llmModel", "minScore", "domain", "country", "countryName",
                       "autoRemoteLocation")


def run_cmd(cmd, timeout=BROWSER_CMD_TIMEOUT, label="subprocess", **kwargs):
    """
    subprocess.run with capture_output/text/utf-8 and a timeout. On timeout or launch failure it logs
    and returns a CompletedProcess with returncode 124 / 1 and empty stdout instead of raising.
    """
    opts = {"capture_output": True, "text": True, "encoding": "utf-8", "check": False}
    opts.update(kwargs)
    try:
        return subprocess.run(cmd, timeout=timeout, **opts)
    except subprocess.TimeoutExpired:
        print(f"[{label}] Command timed out after {timeout}s: {' '.join(str(c) for c in cmd[:3])} ...", flush=True)
        return subprocess.CompletedProcess(args=cmd, returncode=124, stdout="", stderr=f"timeout after {timeout}s")
    except Exception as e:
        print(f"[{label}] Command failed to run: {e}", flush=True)
        return subprocess.CompletedProcess(args=cmd, returncode=1, stdout="", stderr=str(e))


def pause_max_seconds():
    try:
        return max(0, int(float(os.environ.get("PIPELINE_PAUSE_MAX_SECONDS", DEFAULT_PAUSE_MAX_SECONDS))))
    except (TypeError, ValueError):
        return DEFAULT_PAUSE_MAX_SECONDS


def is_unattended():
    """True when the pipeline runs without a human (automation worker sets JOBHUNT_UNATTENDED=1)."""
    return (os.environ.get("JOBHUNT_UNATTENDED") or "").strip().lower() in ("1", "true", "yes", "on")


def antibot_pause(source, label=None):
    """
    Handles a CAPTCHA/anti-bot page. Unattended runs never wait: logs
    "[<Source>] CAPTCHA/anti-bot page; skipped (unattended run)" and returns False so the caller skips
    the source. Attended runs create the pause lock and wait for "Resume Pipeline" (wait_for_resume).
    Returns True when the run was resumed and the caller should retry.
    """
    if is_unattended():
        print(f"[{source}] CAPTCHA/anti-bot page; skipped (unattended run)", flush=True)
        return False
    return wait_for_resume(label=label or f"{source} Provider", create=True)


def wait_for_resume(label="Pipeline", create=False):
    """
    Blocks while the pause lock file exists, up to PIPELINE_PAUSE_MAX_SECONDS (default 600).
    With create=True the lock file is created first. Returns True when resumed, False on timeout
    (the lock file is then removed so later steps are not blocked).
    """
    if create:
        open(PAUSE_FILE, "w").close()
    if not os.path.exists(PAUSE_FILE):
        return True
    max_wait = pause_max_seconds()
    deadline = time.monotonic() + max_wait
    while os.path.exists(PAUSE_FILE):
        if time.monotonic() >= deadline:
            print(f"[{label}] Pause not resumed within {max_wait}s (PIPELINE_PAUSE_MAX_SECONDS); giving up and continuing.", flush=True)
            try:
                os.remove(PAUSE_FILE)
            except OSError:
                pass
            return False
        time.sleep(2)
    return True


def collapse_repeated_phrase(text):
    """Collapses a title rendered twice ("MERN Stack Developer MERN Stack Developer" or without the space)."""
    s = " ".join((text or "").split())
    n = len(s)
    if n >= 2 and n % 2 == 0 and s[: n // 2] == s[n // 2:]:
        return s[: n // 2]
    if n >= 3 and n % 2 == 1:
        half = n // 2
        if s[half] == " " and s[:half] == s[half + 1:]:
            return s[:half]
    return s


def target_settings(target):
    """Returns the non-empty per-search settings of a search target, for carrying on each scraped job."""
    if not isinstance(target, dict):
        return {}
    return {k: target[k] for k in TARGET_SETTING_KEYS if target.get(k) not in (None, "")}
