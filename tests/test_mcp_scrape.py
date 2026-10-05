"""
Tests for the MCP scrape / search-config tools (mcp_server/scrape_tools.py). No real scrape runs, the real
database is never written (an in-memory fake is used) and every lock/status file lives in a temp dir.

    python -m pytest tests/test_mcp_scrape.py      (if pytest is installed)
    python tests/test_mcp_scrape.py                (plain runner)
"""
import json
import os
import subprocess
import sys
import tempfile
import time

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, ROOT)
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

from bson import ObjectId  # noqa: E402

import mcp_server.server as srv  # noqa: E402
from mcp_server import scrape_tools as st  # noqa: E402
from fake_mongo import FakeDB  # noqa: E402

PY = sys.executable
USER = ObjectId()

SAMPLE_LOG = """======================================================================
Target Sources: ['linkedin', 'naukri'] | Auto-Apply: False | Workers: 3
Running for user: Test <me@example.org>
>>> Running Scraper: LinkedIn (Role: 'React Developer', Loc: 'Pune') <<<
Extracted 18 raw jobs from LinkedIn.
[AUTH_REQUIRED] linkedin: LinkedIn session expired (authwall). password=hunter2
>>> Running Scraper: Naukri (Role: 'React Developer', Loc: 'Pune') <<<
Extracted 7 raw jobs from Naukri.
Total raw jobs extracted across all providers: 25
[FastFilter Tier 1] Total input: 18 | Passed: 10 | Filtered out: 8 (0 API Cost)
[FastFilter Tier 1] Total input: 7 | Passed: 5 | Filtered out: 2 (0 API Cost)
Fetching https://api.example.com/x?token=abcdef123&page=2
Filtering complete! 6 / 25 jobs qualified.
[MongoDB Sync] 4 new jobs inserted (deduplicated), 2 existing jobs refreshed.
======================================================================
                      PIPELINE EXECUTION COMPLETE
======================================================================
Raw Scraped: 25 | Qualified: 6 | Newly Inserted: 4
"""


class TempPaths:
    """Points every scrape_tools file path at a fresh temp dir."""
    NAMES = {"LOG_DIR": "logs", "PIPELINE_STATUS_FILE": ".pipeline_status.json", "PIPELINE_LOG_FILE": ".pipeline.log",
             "PAUSE_FILE": ".pipeline_pause", "AUTOMATION_LOCK_FILE": ".automation_run.lock",
             "MCP_MARKER_FILE": ".mcp_scrape.json", "AUTH_STATUS_FILE": ".pipeline_auth.json"}

    def __enter__(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.saved = {k: getattr(st, k) for k in self.NAMES}
        self.saved_cmd = st.pipeline_command
        for k, name in self.NAMES.items():
            setattr(st, k, os.path.join(self.tmp.name, name))
        return self

    def path(self, key):
        return getattr(st, key)

    def __exit__(self, *exc):
        for k, v in self.saved.items():
            setattr(st, k, v)
        st.pipeline_command = self.saved_cmd
        for _ in range(20):  # the detached runner may still hold the log for a moment on Windows
            try:
                self.tmp.cleanup()
                break
            except OSError:
                time.sleep(0.25)


def dead_pid():
    p = subprocess.Popen([PY, "-c", "pass"])
    p.wait()
    return p.pid


def wait_for(pred, timeout=30):
    end = time.time() + timeout
    while time.time() < end:
        if pred():
            return True
        time.sleep(0.25)
    return False


CONFIG_DOC = {"userId": USER, "selectedSources": {"linkedin": True},
              "providers": {"linkedin": {"isEnabled": True, "searches": [{"role": "React Developer"}]},
                            "indeed": {"isEnabled": False, "role": "x"},
                            "hirist": {"isEnabled": True, "role": ""},
                            "naukri": {"role": "Node", "cookieJar": "SECRET"}}}


# ----------------------------------------------------------------------------- locking / refusal paths

def test_refuses_when_dashboard_pipeline_running():
    with TempPaths() as tp:
        st.write_json(tp.path("PIPELINE_STATUS_FILE"), {"status": "Running", "pid": os.getpid(), "exitCode": None})
        r = st.start_scrape(USER, CONFIG_DOC, "linkedin")
        assert not r["success"] and "dashboard" in r["error"], r
        st.write_json(tp.path("PIPELINE_STATUS_FILE"), {"status": "Paused", "pid": os.getpid()})
        assert not st.start_scrape(USER, CONFIG_DOC, "linkedin")["success"]


def test_refuses_when_automation_lock_held():
    with TempPaths() as tp:
        with open(tp.path("AUTOMATION_LOCK_FILE"), "w") as f:
            f.write(str(os.getpid()))
        r = st.start_scrape(USER, CONFIG_DOC, "linkedin")
        assert not r["success"] and "automation worker" in r["error"], r


def test_refuses_when_mcp_scrape_running():
    with TempPaths() as tp:
        st.write_json(tp.path("MCP_MARKER_FILE"), {"runId": "r1", "status": "running", "pid": os.getpid()})
        r = st.start_scrape(USER, CONFIG_DOC, "linkedin")
        assert not r["success"] and "MCP scrape is already running" in r["error"], r


def test_stale_locks_do_not_block_and_bad_sources_rejected():
    with TempPaths() as tp:
        pid = dead_pid()
        st.write_json(tp.path("PIPELINE_STATUS_FILE"), {"status": "Running", "pid": pid})
        st.write_json(tp.path("MCP_MARKER_FILE"), {"runId": "r1", "status": "running", "pid": pid})
        with open(tp.path("AUTOMATION_LOCK_FILE"), "w") as f:
            f.write(str(pid))
        assert st.busy_reason() is None
        r = st.start_scrape(USER, CONFIG_DOC, "linkedin, monster")
        assert not r["success"] and "monster" in r["error"]


def test_default_sources_and_parse():
    assert st.default_sources(CONFIG_DOC) == ["linkedin", "naukri"]  # indeed disabled, hirist has no role
    assert st.default_sources(CONFIG_DOC, have_override=True) == ["linkedin", "naukri"]
    assert st.default_sources({"providers": {"hirist": {}}}, have_override=True) == list(st.PROVIDERS)
    assert st.default_sources({"providers": {"hirist": {}}}) == []
    assert st.parse_sources("LinkedIn, naukri naukri") == (["linkedin", "naukri"], [])
    assert st.parse_sources(["all"])[0] == list(st.PROVIDERS)
    cmd = st.pipeline_command(["linkedin"], 3, USER, 10, "React Developer", "Pune")
    assert cmd[-6:] == ["--user-id", str(USER), "--role", "React Developer", "--location", "Pune"]
    assert "--max-jobs" in cmd


# ----------------------------------------------------------------------------- detach / status / stop

def test_detached_run_with_dummy_command():
    with TempPaths() as tp:
        dummy = "import sys\nsys.stdout.write(sys.argv[1])\n"
        st.pipeline_command = lambda *a, **k: [PY, "-u", "-c", dummy, SAMPLE_LOG]
        r = st.start_scrape(USER, CONFIG_DOC, "", max_jobs=500, workers=0, role="React Developer", location="Pune")
        assert r["success"], r
        assert r["sources"] == ["linkedin", "naukri"] and r["max_jobs"] == 200 and r["workers"] == 1
        assert r["log_file"].endswith(f"mcp_scrape_{r['run_id']}.log")
        assert wait_for(lambda: st.read_json(tp.path("MCP_MARKER_FILE")).get("status") == "finished"), \
            open(r["log_file"], encoding="utf-8").read()
        status_file = st.read_json(tp.path("PIPELINE_STATUS_FILE"))
        assert status_file["status"] == "Success" and status_file["exitCode"] == 0
        assert status_file["runId"] == r["run_id"] and status_file["sources"] == ["linkedin", "naukri"]
        with open(tp.path("PIPELINE_LOG_FILE"), encoding="utf-8") as f:
            assert "PIPELINE EXECUTION COMPLETE" in f.read()  # mirrored for the dashboard's log view
        s = st.scrape_status()
        assert s["state"] == "finished" and s["exit_code"] == 0 and s["run_id"] == r["run_id"], s
        assert s["counts"]["qualified"] == 6 and s["counts"]["saved_new"] == 4
        assert s["role_override"] == "React Developer"
        assert st.scrape_status(r["run_id"])["state"] == "finished"
        assert not st.scrape_status("nope")["success"]
        assert st.busy_reason() is None
        assert not st.stop_scrape()["success"]  # nothing running


def test_stop_running_mcp_scrape():
    with TempPaths() as tp:
        st.pipeline_command = lambda *a, **k: [PY, "-u", "-c", "import time\nprint('started', flush=True)\n"
                                                                 "time.sleep(120)"]
        r = st.start_scrape(USER, CONFIG_DOC, "linkedin")
        assert r["success"], r
        assert wait_for(lambda: "started" in open(r["log_file"], encoding="utf-8").read())
        assert st.scrape_status()["state"] == "running"
        again = st.start_scrape(USER, CONFIG_DOC, "linkedin")
        assert not again["success"] and "already running" in again["error"]
        stopped = st.stop_scrape(r["run_id"])
        assert stopped["success"] and stopped["state"] == "stopped", stopped
        assert wait_for(lambda: not st.pid_alive(r["pid"]), 10)
        s = st.scrape_status()
        assert s["state"] == "stopped", s
        assert st.read_json(tp.path("PIPELINE_STATUS_FILE"))["status"] == "Failed"
        assert st.busy_reason() is None


def test_stop_refuses_dashboard_run_without_force():
    with TempPaths() as tp:
        st.write_json(tp.path("PIPELINE_STATUS_FILE"), {"status": "Running", "pid": os.getpid()})
        r = st.stop_scrape()
        assert not r["success"] and "force=True" in r["error"]


# ----------------------------------------------------------------------------- log parsing

def test_parse_log_and_status_from_sample():
    parsed = st.parse_log(SAMPLE_LOG + "[MCP_SCRAPE_EXIT] code=0\n")
    c = parsed["counts"]
    assert c["scraped"] == 25 and c["scraped_by_source"] == {"LinkedIn": 18, "Naukri": 7}
    assert (c["tier1_input"], c["tier1_passed"]) == (25, 15)
    assert c["qualified"] == 6 and c["saved_new"] == 4 and c["refreshed"] == 2
    assert parsed["exit_code"] == 0 and parsed["complete"]
    assert parsed["auth_required"][0]["provider"] == "linkedin"
    assert "hunter2" not in json.dumps(parsed)
    with TempPaths() as tp:
        os.makedirs(tp.path("LOG_DIR"))
        log = st.run_log_path("20260101-000000-abcd")
        with open(log, "w", encoding="utf-8") as f:
            f.write(SAMPLE_LOG)  # no exit marker and a dead pid -> failed
        meta = {"runId": "20260101-000000-abcd", "pid": dead_pid(), "status": "running", "logFile": log,
                "startedAt": "2026-01-01T00:00:00Z", "sources": ["linkedin"]}
        st.write_json(st.run_meta_path(meta["runId"]), meta)
        st.write_json(tp.path("AUTH_STATUS_FILE"), {"authRequired": ["linkedin"], "message": "login", "at": "x"})
        s = st.scrape_status(meta["runId"])
        assert s["state"] == "failed" and s["elapsed_seconds"] > 0
        assert len(s["log_tail"]) <= 25 and "action_needed" in s
        tail = "\n".join(s["log_tail"])
        assert "hunter2" not in tail and "abcdef123" not in tail and "token=***" in tail
        assert s["auth_status_file"]["authRequired"] == ["linkedin"]


def test_status_falls_back_to_dashboard_run():
    with TempPaths() as tp:
        assert st.scrape_status()["state"] == "idle"
        st.write_json(tp.path("PIPELINE_STATUS_FILE"), {"status": "Success", "pid": 1, "exitCode": 0,
                                                       "sources": ["naukri"]})
        with open(tp.path("PIPELINE_LOG_FILE"), "w", encoding="utf-8") as f:
            f.write(SAMPLE_LOG)
        s = st.scrape_status()
        assert s["startedBy"] == "dashboard" and s["state"] == "finished" and s["counts"]["scraped"] == 25


# ----------------------------------------------------------------------------- search configs

LINKEDIN = {"isEnabled": True, "minScore": 80, "llmModel": "m1", "customUrl": "", "sessionCookie": "abc",
            "searches": [{"role": "Frontend", "location": "Remote", "salaryMin": "", "salaryCurrency": "INR",
                          "salaryPeriod": "Monthly", "workMode": ["2"], "customInstructions": "", "llmModel": "m1"},
                         {"role": "Backend", "location": "Noida", "workMode": ["1", "2", "3"]}],
            "role": "Frontend", "location": "Remote", "workMode": "2"}


def test_linkedin_target_edit_append_and_mirror():
    new, diff = st.apply_config_changes("linkedin", LINKEDIN, {"role": "React Developer", "location": "Pune",
                                                                "workMode": "remote, hybrid", "minScore": "70"})
    assert new["searches"][0]["role"] == "React Developer" and new["searches"][0]["workMode"] == ["2", "3"]
    assert new["role"] == "React Developer" and new["location"] == "Pune" and new["workMode"] == "2,3"
    assert new["minScore"] == 70 and isinstance(new["minScore"], int)
    assert diff["searches[0].role"] == {"before": "Frontend", "after": "React Developer"}
    assert diff["minScore"] == {"before": 80, "after": 70}
    assert LINKEDIN["searches"][0]["role"] == "Frontend"  # input untouched

    new, diff = st.apply_config_changes("linkedin", LINKEDIN, {"location": "Gurgaon"}, target_index=1)
    assert new["searches"][1]["location"] == "Gurgaon" and new["location"] == "Remote"
    assert "searches[1].location" in diff and "searches[0].role" not in diff and "role" not in diff

    new, diff = st.apply_config_changes("linkedin", LINKEDIN, {"role": "Node", "locations": ["Pune", "Remote"]},
                                        target_index=2)
    assert len(new["searches"]) == 3 and new["searches"][2]["location"] == "Pune, Remote"
    assert new["searches"][2]["workMode"] == ["1", "2", "3"]

    new, _ = st.apply_config_changes("linkedin", LINKEDIN, {"llmModel": "m2", "enabled": "false"})
    assert new["llmModel"] == "m2" and new["searches"][0]["llmModel"] == "m1" and new["isEnabled"] is False


def test_validation_errors():
    def err(source, changes, idx=None):
        try:
            st.apply_config_changes(source, LINKEDIN if source == "linkedin" else {}, changes, idx)
        except ValueError as e:
            return str(e)
        raise AssertionError(f"expected ValueError for {changes}")
    msg = err("linkedin", {"rol": "x", "favoriteColor": "red"})
    assert "rol" in msg and "favoriteColor" in msg and "Allowed" in msg and "role" in msg
    assert "between 0 and 100" in err("linkedin", {"minScore": 150})
    assert "number" in err("naukri", {"minScore": "high"})
    assert "out of range" in err("linkedin", {"role": "x"}, 5)
    assert "needs a role" in err("linkedin", {"location": "Pune"}, 2)
    assert "24 hours" in err("linkedin", {"datePosted": 3})
    assert "workMode" in err("linkedin", {"workMode": "moon"})
    assert "All, Remote" in err("naukri", {"workMode": "moon"})
    assert "INR or USD" in err("indeed", {"salaryCurrency": "EUR"})
    assert "http" in err("indeed", {"customUrl": "javascript:alert(1)"})
    assert "only applies to linkedin" in err("naukri", {"role": "x"}, 1)
    assert "Unknown source" in err("monster", {"role": "x"})
    assert "non-empty" in err("naukri", {})
    assert "min must not exceed" in err("hirist", {"experience": "5-2"})


def test_other_providers_coercion_and_aliases():
    new, diff = st.apply_config_changes("naukri", {"role": "a", "experience": "2", "jobAge": "3", "maxJobs": 60},
                                        {"datePosted": 7, "experience": 3.0, "maxJobs": "40", "salary": "1,200,000",
                                         "period": "annual", "workMode": "on-site"})
    assert new["jobAge"] == "7" and new["experience"] == "3" and new["maxJobs"] == 40
    assert new["salaryMin"] == "1200000" and new["salaryPeriod"] == "Yearly" and new["workMode"] == "On-site"
    assert "role" not in diff
    new, _ = st.apply_config_changes("hirist", {}, {"experience": "2-5", "datePosted": "3", "searchUrl": ""})
    assert (new["minexp"], new["maxexp"], new["posting"]) == ("2", "5", "3")
    new, _ = st.apply_config_changes("indeed", None, {"datePosted": 14, "radius": 25})
    assert new["fromage"] == "14" and new["radius"] == "25" and "llmModel" in new  # built on the defaults


def test_mask_secrets():
    masked = st.mask_secrets(CONFIG_DOC["providers"]["naukri"] | {"nested": {"apiToken": "x", "ok": 1},
                                                                    "password": ""})
    assert masked["cookieJar"] == "***" and masked["nested"]["apiToken"] == "***" and masked["nested"]["ok"] == 1
    assert masked["role"] == "Node"


def test_update_tool_writes_fake_store_only():
    db = FakeDB()
    db["users"].insert_one({"_id": USER, "email": "me@example.org"})
    db["user_search_configs"].insert_one({"userId": USER, "providers": {"linkedin": dict(LINKEDIN),
                                                                        "naukri": {"role": "a"}}})
    saved = srv._scrape_db_user
    srv._scrape_db_user = lambda: (db, USER)
    try:
        r = json.loads(srv.update_search_config("linkedin", {"role": "React Developer", "location": "Pune"}))
        assert r["success"] and r["changed"] and r["savedTo"] == "mongo", r
        assert r["diff"]["searches[0].location"]["after"] == "Pune"
        doc = db["user_search_configs"].find_one({"userId": USER})
        assert doc["providers"]["linkedin"]["searches"][0]["role"] == "React Developer"
        assert doc["providers"]["naukri"] == {"role": "a"}  # other providers untouched
        assert "updatedAt" in doc
        r = json.loads(srv.update_search_config("linkedin", {"role": "React Developer"}))
        assert r["success"] and not r["changed"]
        r = json.loads(srv.update_search_config("naukri", {"bogus": 1}))
        assert not r["success"] and "Allowed" in r["error"]
        g = json.loads(srv.get_search_config("linkedin"))
        assert g["storage"] == "mongo" and g["config"]["sessionCookie"] == "***" and g["hasSearchCriteria"]
        g = json.loads(srv.get_search_config("hirist"))
        assert g["storage"] == "default" and not g["hasSearchCriteria"]
        assert not json.loads(srv.get_search_config("monster"))["success"]
    finally:
        srv._scrape_db_user = saved


def test_pipeline_one_run_override():
    import scraper_pipeline as sp
    cfg = {"role": "Frontend", "location": "Remote", "customUrl": "https://x", "searches": [
        {"role": "Frontend", "location": "Remote", "workMode": ["2"]}, {"role": "Backend"}]}
    out = sp.apply_search_override(cfg, "React Developer", "Pune")
    assert out["role"] == "React Developer" and out["customUrl"] == ""
    assert out["searches"] == [{"role": "React Developer", "location": "Pune", "workMode": ["2"]}]
    assert cfg["searches"][0]["role"] == "Frontend" and cfg["customUrl"] == "https://x"  # original untouched
    out = sp.apply_search_override({"role": "Node", "location": "Noida"}, "", "Pune")
    assert out["role"] == "Node" and out["location"] == "Pune" and "searches" not in out


def test_search_config_help():
    overview = st.search_config_help()
    assert overview["success"] and set(overview["providerSpecificKeys"]) == set(st.PROVIDERS)
    for p in st.PROVIDERS:
        keys = {k["key"]: k for k in st.search_config_help(p)["keys"]}
        assert set(keys) == set(st.allowed_fields(p)), p
        assert all(k["meaning"] for k in keys.values()), p
    assert {k["key"]: k for k in st.search_config_help("hirist")["keys"]}["experience"]["example"] == "2-5"
    assert "searchTargets" in st.search_config_help("linkedin")
    assert st.search_config_help("monster")["success"] is False


# ----------------------------------------------------------------------------- automation run tools

class AutomationEnv(TempPaths):
    """TempPaths plus a fake database behind the server's automation tools."""

    def __enter__(self):
        super().__enter__()
        from mcp_server import automation_tools as at
        self.at = at
        self.db = FakeDB()
        self.db["users"].insert_one({"_id": USER, "email": "me@example.org"})
        self.saved_srv = (srv.get_db, srv.primary_user_id)
        self.saved_cmd_fn = at.one_off_command
        srv.get_db = lambda: self.db
        srv.primary_user_id = lambda db: USER
        self.commands = []

        def dummy(user_id, run_id, dry_run=False, sources=None):
            self.commands.append(self.saved_cmd_fn(user_id, run_id, dry_run, sources))
            return [PY, "-u", "-c", "print('one-off started password=hunter2')"]

        at.one_off_command = dummy
        return self

    def __exit__(self, *exc):
        srv.get_db, srv.primary_user_id = self.saved_srv
        self.at.one_off_command = self.saved_cmd_fn
        return super().__exit__(*exc)

    def heartbeat(self, age_seconds):
        from datetime import datetime, timedelta
        self.db["automation_heartbeat"].update_one(
            {"_id": "worker"}, {"$set": {"updatedAt": datetime.utcnow() - timedelta(seconds=age_seconds)}}, upsert=True)


def test_run_automation_worker_online_inserts_command_with_run_id():
    with AutomationEnv() as env:
        env.heartbeat(5)
        r = json.loads(srv.run_automation(sources="naukri, linkedin"))
        assert r["success"] and r["mode"] == "worker" and r["workerOnline"] and r["pid"] is None, r
        cmd = env.db["automation_commands"].find_one({})
        assert cmd["command"] == "run" and cmd["source"] == "mcp" and cmd["consumedAt"] is None
        assert str(cmd["runId"]) == r["run_id"] and cmd["sources"] == ["naukri", "linkedin"]
        assert str(cmd["_id"]) == r["commandId"]
        run = env.db["automation_runs"].find_one({"_id": cmd["runId"]})
        assert run["status"] == "queued" and run["phase"] == "queued" and run["trigger"] == "manual"
        assert run["source"] == "mcp" and run["userId"] == USER and run["dryRun"] is False and run["items"] == []
        assert env.commands == []  # nothing was spawned
        s = json.loads(srv.automation_run_status(r["commandId"]))  # a commandId resolves to its run
        assert s["run_id"] == r["run_id"] and s["status"] == "queued" and s["command"]["state"] == "pending", s
        st_ = json.loads(srv.automation_status())
        assert st_["pendingCommands"] == 1 and st_["run"]["run_id"] == r["run_id"]
        assert st_["run"]["phase"] == "queued" and st_["run"]["active"] and "items" not in st_["lastRun"]
        assert not json.loads(srv.run_automation(sources="monster"))["success"]
        assert not json.loads(srv.run_automation(user="nobody@example.org"))["success"]


def test_run_automation_offline_starts_detached_one_off():
    with AutomationEnv() as env:
        env.heartbeat(600)  # stale heartbeat = offline
        r = json.loads(srv.run_automation(sources="naukri"))
        assert r["success"] and r["mode"] == "one-off" and not r["workerOnline"] and r["pid"], r
        assert r["log_file"].endswith(f"automation_run_{r['run_id']}.log")
        assert env.db["automation_commands"].count_documents({}) == 0  # no command left behind for later
        real = env.commands[0]
        assert real[-7:] == ["--once", "--user-id", str(USER), "--run-id", r["run_id"], "--sources", "naukri"], real
        assert real[2].endswith("automation_worker.py") and "--dry-run" not in real
        run = env.db["automation_runs"].find_one({"_id": ObjectId(r["run_id"])})
        assert run["status"] == "queued" and run["mode"] == "one-off" and run["pid"] == r["pid"]
        assert run["sources"] == ["naukri"] and run["logFile"] == r["log_file"]
        assert wait_for(lambda: "one-off started" in st._read_text(r["log_file"]))
        assert wait_for(lambda: not st.pid_alive(r["pid"]))
        # The dummy process exited without finishing the run: reported as failed, with the log tail
        s = json.loads(srv.automation_run_status(r["run_id"]))
        assert s["status"] == "failed" and s["pid_alive"] is False and "exited without finishing" in s["note"], s
        assert s["log_tail"] == ["one-off started password=***"] and s["mode"] == "one-off"

        # dry run: one-off even when the worker is online, and wait_seconds returns the status
        env.heartbeat(5)
        r = json.loads(srv.run_automation(dry_run=True, wait_seconds=20))
        assert r["success"] and r["mode"] == "dry-run" and "--dry-run" in env.commands[1], r
        assert env.db["automation_runs"].find_one({"_id": ObjectId(r["run_id"])})["dryRun"] is True
        assert r["status"]["status"] == "failed" and r["note"] == "Run finished: failed."
        assert env.db["automation_commands"].count_documents({}) == 0


def test_run_automation_refuses_when_busy():
    with AutomationEnv() as env:
        env.heartbeat(600)
        with open(env.path("AUTOMATION_LOCK_FILE"), "w") as f:
            f.write(str(os.getpid()))
        r = json.loads(srv.run_automation())
        assert not r["success"] and "middle of a run" in r["error"], r
        r = json.loads(srv.run_automation(dry_run=True))
        assert not r["success"]
        os.remove(env.path("AUTOMATION_LOCK_FILE"))
        st.write_json(env.path("PIPELINE_STATUS_FILE"), {"status": "Running", "pid": os.getpid()})
        assert "dashboard" in json.loads(srv.run_automation())["error"]
        assert env.commands == [] and env.db["automation_runs"].count_documents({}) == 0
        # With the worker online the command is still queued, with a warning
        env.heartbeat(5)
        r = json.loads(srv.run_automation())
        assert r["success"] and r["mode"] == "worker" and "dashboard" in r["warning"]


def test_automation_run_status_formatting():
    from datetime import datetime, timedelta
    with AutomationEnv() as env:
        db = env.db
        assert json.loads(srv.automation_run_status())["status"] == "none"
        now = datetime.utcnow()
        waiting = db["automation_queue"].insert_one({"userId": USER, "status": "pending_approval"}).inserted_id
        no_email = db["automation_queue"].insert_one({"userId": USER, "status": "pending_email"}).inserted_id
        sent = db["automation_queue"].insert_one({"userId": USER, "status": "sent"}).inserted_id
        items = [
            {"jobRef": "https://j/1", "title": "Frontend Dev", "company": "Acme", "score": 92.0, "outcome": "auto_sent",
             "reason": "auto-sent: score 92 >= 85, verified email", "contactEmail": "hr@acme.io", "emailVerified": True,
             "queueId": str(sent)},
            {"jobRef": "https://j/2", "title": "React Dev", "company": "Beta", "score": 71.0,
             "outcome": "queued_pending_approval", "reason": "Score 71 is below the auto-send threshold 85",
             "contactEmail": "jobs@beta.io", "emailVerified": False, "queueId": str(waiting)},
            {"jobRef": "https://j/3", "title": "UI Dev", "company": "Gamma", "score": 95.0,
             "outcome": "queued_pending_email", "reason": "No recruiter email found", "contactEmail": None,
             "emailVerified": False, "queueId": str(no_email)},
            {"jobRef": "https://j/4", "title": "Dev", "company": "Delta", "score": 60.0, "outcome": "error",
             "reason": "boom", "contactEmail": None, "emailVerified": False, "queueId": None},
        ]
        done = db["automation_runs"].insert_one({
            "userId": USER, "startedAt": now - timedelta(minutes=9), "finishedAt": now - timedelta(minutes=5),
            "updatedAt": now - timedelta(minutes=5), "trigger": "manual", "source": "mcp", "mode": "worker",
            "status": "auth_required", "phase": "done", "phaseDetail": "4 job(s) processed", "dryRun": False,
            "pid": dead_pid(), "items": items, "log": ["x"],
            "summary": {"scraped": 40, "qualified": 4, "autoSent": 1, "queued": 2, "skipped": 0,
                        "errors": ["linkedin: login required", "Dev at Delta: boom"]}}).inserted_id
        st.write_json(env.path("AUTH_STATUS_FILE"), {"authRequired": ["linkedin"], "message": "authwall token=abc"})
        db["automation_settings"].insert_one({"userId": USER, "enabled": True, "nextRunAt": now + timedelta(hours=1)})

        s = json.loads(srv.automation_run_status(str(done)))
        assert s["success"] and s["status"] == "auth_required" and s["phase"] == "done" and not s["dryRun"], s
        assert s["elapsed_seconds"] == 240 and s["nextRunAt"] and "log" not in s and "log_tail" not in s
        assert s["summary"] == {"scraped": 40, "qualified": 4, "processed": 4, "autoSent": 1, "waiting": 2,
                                "skipped": 0, "errors": 2}
        assert s["autoSent"] == [{"title": "Frontend Dev", "company": "Acme", "contactEmail": "hr@acme.io",
                                  "score": 92.0}]
        assert [w["queueId"] for w in s["waiting"]] == [str(waiting), str(no_email)]
        assert s["waiting"][0]["needs"] == "approval" and s["waiting"][0]["queueStatus"] == "pending_approval"
        assert s["waiting"][1]["needs"] == "email" and s["waiting"][0]["reason"].startswith("Score 71")
        assert "resolve_queue_item(queueId" in s["hint"] and "offline" in s["hint"]
        assert s["errors"] == ["linkedin: login required", "Dev at Delta: boom"]
        assert s["authRequired"]["providers"] == ["linkedin"] and s["authRequired"]["message"] == "authwall token=***"

        # A worker run whose process died mid-run is reported as failed; a live one keeps its phase
        dead = db["automation_runs"].insert_one({
            "userId": USER, "startedAt": now - timedelta(minutes=2), "updatedAt": now, "status": "running",
            "phase": "processing", "phaseDetail": "job 4/12: Frontend Dev @ Acme", "pid": dead_pid(),
            "items": [], "summary": {}}).inserted_id
        s = json.loads(srv.automation_run_status())  # latest run
        assert s["run_id"] == str(dead) and s["status"] == "failed" and "exited without finishing" in s["note"], s
        assert s["phaseDetail"] == "job 4/12: Frontend Dev @ Acme"
        db["automation_runs"].update_one({"_id": dead}, {"$set": {"pid": os.getpid()}})
        s = json.loads(srv.automation_run_status(str(dead)))
        assert s["status"] == "running" and s["phase"] == "processing" and "Still running" in s["note"]

        # Dry-run wording
        dry = db["automation_runs"].insert_one({
            "userId": USER, "startedAt": now, "finishedAt": now, "status": "ok", "phase": "done", "dryRun": True,
            "mode": "dry-run", "logFile": os.path.join(env.path("LOG_DIR"), "missing.log"),
            "items": [dict(items[0], outcome="would_auto_send", queueId=None),
                      dict(items[1], outcome="would_queue", queueId=None)],
            "summary": {"scraped": 0, "qualified": 0, "autoSent": 1, "queued": 1, "errors": []}}).inserted_id
        s = json.loads(srv.automation_run_status(str(dry)))
        assert s["dryRun"] and s["summary"]["wouldAutoSend"] == 1 and s["summary"]["wouldQueue"] == 1
        assert len(s["wouldAutoSend"]) == 1 and len(s["wouldQueue"]) == 1 and "autoSent" not in s and "hint" not in s
        assert "Dry run" in s["note"] and s["log_tail"] == []

        # Commands: expired, pending without a run, and unknown ids
        expired = db["automation_commands"].insert_one({
            "userId": USER, "command": "run", "source": "mcp", "createdAt": now - timedelta(hours=3),
            "consumedAt": now, "result": "expired"}).inserted_id
        s = json.loads(srv.automation_run_status(str(expired)))
        assert s["status"] == "expired" and s["run_id"] is None and "nothing was run" in s["note"]
        pending = db["automation_commands"].insert_one({
            "userId": USER, "command": "run", "source": "dashboard", "createdAt": now, "consumedAt": None}).inserted_id
        s = json.loads(srv.automation_run_status(str(pending)))
        assert s["status"] == "pending" and "offline" in s["note"]
        assert json.loads(srv.automation_status())["pendingCommands"] == 1
        assert not json.loads(srv.automation_run_status("not-an-id"))["success"]
        assert not json.loads(srv.automation_run_status(str(ObjectId())))["success"]
        other = db["automation_runs"].insert_one({"userId": ObjectId(), "status": "ok"}).inserted_id
        assert not json.loads(srv.automation_run_status(str(other)))["success"]  # another user's run


if __name__ == "__main__":
    tests = [(n, f) for n, f in sorted(globals().items()) if n.startswith("test_") and callable(f)]
    failed = 0
    for name, fn in tests:
        try:
            fn()
            print(f"PASS {name}")
        except Exception as e:  # noqa: BLE001
            failed += 1
            import traceback
            traceback.print_exc()
            print(f"FAIL {name}: {e}")
    print(f"\n{len(tests) - failed}/{len(tests)} passed")
    sys.exit(1 if failed else 0)
