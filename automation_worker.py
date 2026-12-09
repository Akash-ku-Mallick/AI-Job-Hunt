# Copyright (c) 2026 Akash Kumar Mallick. All Rights Reserved.
# SPDX-License-Identifier: LicenseRef-AIJobHunt-Personal-NonCommercial
# See LICENSE and NOTICE in the repository root for attribution and usage terms.

"""
Job-hunt automation worker (see docs/automation.md).

    python automation_worker.py                 # run forever for every user with automation enabled
    python automation_worker.py --once          # one run for each enabled user, then exit
    python automation_worker.py --once --user-id <id> --dry-run
    python automation_worker.py --resolve-only [--user-id <id>]   # apply finished recruiter searches once, then exit
    python automation_worker.py --research-item <queue item id> --user-id <id>   # "Search again", then exit
    python automation_worker.py --once --user-id <id> --run-id <automation_runs id> [--sources linkedin naukri]

--dry-run never scrapes, never sends email or Telegram messages and writes nothing to MongoDB except its
own automation_runs document (dryRun: true): it reads settings and jobs, skips jd_parser, and records
what it would do. --run-id is how the MCP tool run_automation starts a one-off run it can follow.
"""
import argparse
import logging
import logging.handlers
import os
import signal
import sys
import threading
import time
from datetime import datetime, timedelta

ROOT_DIR = os.path.dirname(os.path.abspath(__file__))
if ROOT_DIR not in sys.path:
    sys.path.insert(0, ROOT_DIR)

from dotenv import load_dotenv  # noqa: E402

load_dotenv(os.path.join(ROOT_DIR, ".env"))

from automation import db as adb  # noqa: E402
from automation import outreach, runner  # noqa: E402
from automation import queue as q  # noqa: E402
from automation import settings as st  # noqa: E402
from automation.telegram_bot import bot_for_user, start_polling_thread  # noqa: E402
from automation.util import PidLock, WORKER_LOCK_FILE  # noqa: E402

VERSION = "1.0.0"
HEARTBEAT_EVERY = 30
COMMANDS_EVERY = 10
APPROVED_EVERY = 15
SCHEDULE_EVERY = 30
USERS_EVERY = 60
FINDER_EVERY = 20
CAMPAIGN_TICK_EVERY = 30      # cold-outreach campaigns (campaigns/): scheduler pass
CAMPAIGN_SYNC_EVERY = 120     # read replies by IMAP
CAMPAIGN_RECONCILE_EVERY = 300
PROSPECT_SOURCE_CHECK_EVERY = 300  # run scheduled LinkedIn SmartLists every 5 minutes
STALE_SENDING = timedelta(minutes=10)
STOP_WAIT_SECONDS = 60   # "stop" command: how long the current step may take before the worker exits anyway

log = logging.getLogger("automation")


def setup_logging(verbose=False):
    os.makedirs(os.path.join(ROOT_DIR, "logs"), exist_ok=True)
    fmt = logging.Formatter("%(asctime)s %(levelname)s %(threadName)s: %(message)s")
    file_handler = logging.handlers.RotatingFileHandler(
        os.path.join(ROOT_DIR, "logs", "automation_worker.log"), maxBytes=2_000_000, backupCount=5, encoding="utf-8")
    file_handler.setFormatter(fmt)
    stream = logging.StreamHandler(sys.stdout)
    stream.setFormatter(fmt)
    log.handlers[:] = [file_handler, stream]
    log.setLevel(logging.DEBUG if verbose else logging.INFO)
    log.propagate = False


class MultiNotifier:
    """Routes runner notifications to the user's Telegram bot (if configured)."""

    def __init__(self, worker):
        self.worker = worker

    def _bot(self, user_id):
        return self.worker.bot(user_id)

    def run_summary(self, user_id, status, summary, items=None, report_url=None):
        bot = self._bot(user_id)
        if bot:
            bot.run_summary(user_id, status, summary, items=items, report_url=report_url)

    def auth_required(self, user_id, providers, message):
        bot = self._bot(user_id)
        if bot:
            bot.auth_required(user_id, providers, message)

    def auto_sent(self, item):
        bot = item and self._bot(item.get("userId"))
        if bot:
            bot.auto_sent(item)

    def new_item(self, item):
        bot = item and self._bot(item.get("userId"))
        if bot:
            bot.new_item(item)


class Worker:
    def __init__(self, dry_run=False, only_user=None, run_id=None, sources=None):
        self.dry_run = dry_run
        self.only_user = st.to_oid(only_user) if only_user else None
        self.run_id = run_id          # --once: the automation_runs document to use
        self.sources = sources        # --once: one-run override of settings.sources
        self.stop = threading.Event()
        self.bots = {}           # user_id -> TelegramBot (None when not configured)
        self.poll_threads = {}   # user_id -> Thread
        self.run_thread = None
        self.active_user = None
        self.pending_runs = []   # [(user_id, trigger, {run_id, sources, source})]
        self.notifier = MultiNotifier(self)
        self.users = []
        self.stopping_since = None   # monotonic time a "stop" command was consumed; None while not stopping

    @property
    def db(self):
        return adb.get_db()

    # --- users / bots -----------------------------------------------------------------------------

    def refresh_users(self):
        users = st.enabled_user_ids(self.db)
        if self.only_user is not None:
            users = [self.only_user]
        self.users = users
        for uid in users:
            if uid not in self.bots:
                self.bots[uid] = bot_for_user(uid, self.db, dry_run=self.dry_run)
                if self.bots[uid] is None:
                    log.info("User %s has no Telegram bot configured; notifications are off.", uid)
            bot = self.bots.get(uid)
            if bot and not self.dry_run and uid not in self.poll_threads:
                self.poll_threads[uid] = start_polling_thread(bot, self.stop)

    def bot(self, user_id):
        user_id = st.to_oid(user_id)
        if user_id not in self.bots:
            self.bots[user_id] = bot_for_user(user_id, self.db, dry_run=self.dry_run)
        return self.bots[user_id]

    # --- periodic jobs ----------------------------------------------------------------------------

    def heartbeat(self):
        self.db["automation_heartbeat"].update_one(
            {"_id": "worker"},
            {"$set": {"updatedAt": datetime.utcnow(), "pid": os.getpid(), "version": VERSION,
                      "users": [str(u) for u in self.users],
                      "running": bool(self.run_thread and self.run_thread.is_alive())}},
            upsert=True)

    def final_heartbeat(self):
        """Last heartbeat on a graceful stop: marked stopped and already stale, so the dashboard shows offline."""
        self.db["automation_heartbeat"].update_one(
            {"_id": "worker"},
            {"$set": {"updatedAt": datetime(1970, 1, 1), "stoppedAt": datetime.utcnow(), "stopped": True,
                      "pid": os.getpid(), "version": VERSION, "running": False}},
            upsert=True)

    def reset_stale_sending(self):
        cutoff = datetime.utcnow() - STALE_SENDING
        res = self.db[st.QUEUE].update_many({"status": "sending", "updatedAt": {"$lt": cutoff}},
                                            {"$set": {"status": "failed", "error": "Interrupted while sending",
                                                      "updatedAt": datetime.utcnow()}})
        if getattr(res, "modified_count", 0):
            log.warning("Marked %s interrupted 'sending' item(s) as failed.", res.modified_count)

    def expire_commands(self):
        """A command nobody consumed within AUTOMATION_COMMAND_TTL_SECONDS is closed, never executed."""
        for cmd in st.expire_commands(self.db, self.only_user):
            log.warning("Command %s for %s from %s expired (created %s); not executed.", cmd.get("command"),
                        cmd.get("userId"), cmd.get("source"), cmd.get("createdAt"))

    def fail_stale_runs(self):
        n = runner.fail_stale_runs(self.db)
        if n:
            log.warning("Marked %s run(s) with no live process as abandoned.", n)

    def run_in_progress(self, user_id, exclude_id=None):
        """True while a run for this user is going: in this worker, or a live one-off process."""
        user_id = st.to_oid(user_id)
        if self.active_user == user_id:
            return True
        flt = {"userId": user_id, "status": {"$in": list(runner.ACTIVE_STATUSES)}}
        if exclude_id is not None:
            flt["_id"] = {"$ne": runner.run_oid(exclude_id)}
        # a "queued" run document waiting in this worker's own queue is not a run in progress; a one-off
        # process's run is (it has a pid before it reports "running")
        return any(runner.run_is_active(r) and (r.get("status") == "running" or r.get("pid"))
                   for r in self.db[runner.RUNS].find(flt, {"status": 1, "pid": 1, "updatedAt": 1, "startedAt": 1}))

    def poll_commands(self):
        self.expire_commands()
        flt = {"consumedAt": None}
        if self.only_user is not None:
            flt["userId"] = self.only_user
        for cmd in list(self.db["automation_commands"].find(flt).sort("createdAt", 1).limit(20)):
            if st.command_expired(cmd):
                continue  # only still here when the database is read-only (--dry-run)
            uid, name = cmd.get("userId"), cmd.get("command")
            result, extra = "ok", {}
            if name == "run":
                run_id = cmd.get("runId")
                if run_id is None and not self.dry_run:
                    # Dashboard/Telegram commands get their run document here, so every command has a runId
                    run_id = runner.create_run_doc(uid, self.db, trigger="manual", source=cmd.get("source"),
                                                   sources=cmd.get("sources"))
                    extra["runId"] = run_id
                if self.run_in_progress(uid, exclude_id=run_id):
                    result = "run already in progress"
                    if run_id is not None:
                        runner.fail_run(run_id, "A run is already in progress", self.db, status="skipped",
                                        neverStarted=True)
                elif self.request_run(uid, "manual", run_id=run_id, sources=cmd.get("sources"),
                                      source=cmd.get("source")):
                    result = "run queued"
                else:
                    result = "run already queued"
                    if run_id is not None:
                        runner.fail_run(run_id, "Skipped: another run was already queued for this user", self.db,
                                        status="skipped")
            elif name in ("pause", "resume"):
                # The dashboard/Telegram may already have set `paused`; setting it again is harmless
                st.save_settings(uid, {"paused": name == "pause"}, self.db)
                if name == "pause":
                    # a run in progress stops after its current step and ends as "cancelled"
                    n = runner.request_cancel(uid, self.db)
                    if n:
                        log.info("Pause: asked %s active run(s) for %s to stop.", n, uid)
            elif name == "stop":
                result = self.begin_stop(uid)
            else:
                result = f"unknown command {name}"
            log.info("Command %s for %s from %s: %s", name, uid, cmd.get("source"), result)
            self.db["automation_commands"].update_one(
                {"_id": cmd["_id"]}, {"$set": dict(extra, consumedAt=datetime.utcnow(), result=result)})

    def begin_stop(self, user_id):
        """`stop` command: cancel this worker's active run (it ends after its current step), drop the queued runs,
        and shut down once the run has finished (or after STOP_WAIT_SECONDS). See check_stopping."""
        if self.stopping_since is not None:
            return "already stopping"
        self.stopping_since = time.monotonic()
        for uid in {st.to_oid(user_id), self.active_user} - {None}:
            n = runner.request_cancel(uid, self.db)
            if n:
                log.info("Stop: asked %s active run(s) for %s to stop.", n, uid)
        pending, self.pending_runs = self.pending_runs, []
        for _, _, opts in pending:
            if opts.get("run_id") is not None and not self.dry_run:
                self._safe(lambda: runner.fail_run(opts["run_id"], "Worker stopped by user", self.db,
                                                   status="cancelled", neverStarted=True))
        return "stopping"

    def check_stopping(self):
        """Called every loop turn. Once a stop was requested and the run is done (or the wait ran out), sets
        self.stop so run_forever shuts down gracefully. Returns True when it did."""
        if self.stopping_since is None or self.stop.is_set():
            return False
        running = bool(self.run_thread and self.run_thread.is_alive())
        if running and time.monotonic() - self.stopping_since < STOP_WAIT_SECONDS:
            return False
        log.info("Stopped by user.")
        self.stop.set()
        return True

    def send_approved(self):
        flt = {"status": "approved"}
        if self.only_user is not None:
            flt["userId"] = self.only_user
        for item in list(self.db[st.QUEUE].find(flt).sort("updatedAt", 1).limit(10)):
            if self.stop.is_set():
                return
            ok, message = outreach.send_queue_item(item, self.db, auto=False)
            if ok:
                bot = self.bot(item["userId"])
                if bot:
                    bot.send(f"Sent: {item.get('title')} at {item.get('company')} to {item.get('contactEmail')}"
                             .replace("<", "&lt;").replace(">", "&gt;"))
            else:
                log.info("Approved item %s not sent: %s", item["_id"], message)

    def resolve_finder_tasks(self):
        """Queue items waiting on an hr_finder background search/verification: pick up finished tasks."""
        if self.dry_run:
            return
        runner.resolve_finder_tasks(self.db, notifier_for=self.bot, only_user=self.only_user)

    def resolve_once(self):
        """One resolve_finder_tasks pass (--resolve-only, and the end of a --once run). Returns the items updated."""
        if self.dry_run:
            return 0
        n = runner.resolve_finder_tasks(self.db, notifier_for=self.bot, only_user=self.only_user)
        log.info("Recruiter results: %s queue item(s) updated.", n)
        return n

    def run_due(self, user_id):
        s = st.load_settings(user_id, self.db)
        if not s.get("enabled") or s.get("paused") or not st.in_active_hours(s):
            return False
        next_run = s.get("nextRunAt")
        return not isinstance(next_run, datetime) or datetime.utcnow() >= next_run

    def schedule_runs(self):
        for uid in self.users:
            if uid == self.active_user:
                continue
            if self.run_due(uid):
                self.request_run(uid, "schedule")

    # --- runs -------------------------------------------------------------------------------------

    def request_run(self, user_id, trigger, run_id=None, sources=None, source=None):
        """Queues a run. Returns False when one is already queued for the user and this request could
        not be merged into it (a waiting run without a run document takes over the given one)."""
        user_id = st.to_oid(user_id)
        opts = {"run_id": run_id, "sources": sources, "source": source}
        for i, (u, _, pending) in enumerate(self.pending_runs):
            if u != user_id:
                continue
            if run_id is not None and pending.get("run_id") is None:
                self.pending_runs[i] = (user_id, trigger, opts)
                return True
            return run_id is None
        self.pending_runs.append((user_id, trigger, opts))
        return True

    def start_next_run(self):
        if self.stopping_since is not None:
            return
        if self.run_thread and self.run_thread.is_alive():
            return
        if not self.pending_runs:
            return
        user_id, trigger, opts = self.pending_runs.pop(0)
        if trigger == "schedule" and not self.run_due(user_id):
            return  # a run finished since this was queued and moved nextRunAt
        self.active_user = user_id

        def _target():
            try:
                result = runner.run_for_user(user_id, trigger=trigger, db=self.db, dry_run=self.dry_run,
                                             notifier=self.notifier, run_id=opts.get("run_id"),
                                             sources=opts.get("sources"), source=opts.get("source"))
                log.info("Run for %s (%s) finished: %s", user_id, trigger, result)
            except Exception as e:
                log.exception("Run for %s crashed", user_id)
                if opts.get("run_id") is not None:
                    self._safe(lambda: runner.fail_run(opts["run_id"], f"Run crashed: {e}", self.db))
            finally:
                self.active_user = None

        self.run_thread = threading.Thread(target=_target, name=f"run-{user_id}", daemon=True)
        self.run_thread.start()

    # --- main loops -------------------------------------------------------------------------------

    def run_campaigns(self):
        """Cold-outreach campaigns on their own thread (SMTP / IMAP / AI drafts must not delay the main loop).
        All state is in MongoDB, so this resumes ongoing campaigns after a restart: reconcile first, then ticks."""
        from campaigns import engine as ce, inbox as ci, prospect_scraper as cps
        from campaigns.store import ensure_indexes as campaign_indexes
        owner = ce.worker_id()
        self._safe(lambda: campaign_indexes(self.db))
        self._safe(lambda: log.info("Campaign reconcile at startup: %s", ce.reconcile(self.db)))
        last = {"tick": 0.0, "sync": 0.0, "rec": time.monotonic(), "prospects": time.monotonic() - 240.0}
        while not self.stop.is_set():
            now = time.monotonic()
            if now - last["sync"] >= CAMPAIGN_SYNC_EVERY:
                last["sync"] = now
                self._safe(lambda: ci.sync_all(self.db, owner))
            if now - last["tick"] >= CAMPAIGN_TICK_EVERY:
                last["tick"] = now

                def _tick():
                    out = ce.tick(self.db, owner)
                    if out:
                        log.info("Campaign tick: %s", out)
                self._safe(_tick)
            if now - last["rec"] >= CAMPAIGN_RECONCILE_EVERY:
                last["rec"] = now
                self._safe(lambda: ce.reconcile(self.db))
            if now - last["prospects"] >= PROSPECT_SOURCE_CHECK_EVERY:
                last["prospects"] = now

                def _scheduled_sources():
                    res = cps.run_due_scheduled_sources(self.db)
                    if res:
                        log.info("Scheduled SmartList run: %s", res)
                self._safe(_scheduled_sources)
            self.stop.wait(2)

    def _safe(self, fn):
        try:
            fn()
        except Exception:
            log.exception("%s failed", fn.__name__)

    def run_forever(self):
        log.info("Automation worker %s started (pid %s, dry_run=%s)", VERSION, os.getpid(), self.dry_run)
        if not self.dry_run:  # a dry run creates nothing, not even indexes
            self._safe(lambda: q.ensure_indexes(self.db))
        self._safe(self.reset_stale_sending)
        self._safe(self.expire_commands)
        self._safe(self.fail_stale_runs)
        last = {"hb": 0, "cmd": 0, "appr": 0, "sched": 0, "users": 0, "finder": 0}
        campaign_thread = None
        if not self.dry_run:
            campaign_thread = threading.Thread(target=self.run_campaigns, name="campaigns", daemon=True)
            campaign_thread.start()
        while not self.stop.is_set():
            now = time.monotonic()
            if now - last["users"] >= USERS_EVERY:
                last["users"] = now
                self._safe(self.refresh_users)
            if now - last["hb"] >= HEARTBEAT_EVERY:
                last["hb"] = now
                self._safe(self.heartbeat)
            if now - last["cmd"] >= COMMANDS_EVERY:
                last["cmd"] = now
                self._safe(self.poll_commands)
            if now - last["appr"] >= APPROVED_EVERY:
                last["appr"] = now
                self._safe(self.send_approved)
            if now - last["finder"] >= FINDER_EVERY:
                last["finder"] = now
                self._safe(self.resolve_finder_tasks)
            if now - last["sched"] >= SCHEDULE_EVERY:
                last["sched"] = now
                self._safe(self.schedule_runs)
            self._safe(self.start_next_run)
            self._safe(self.check_stopping)
            self.stop.wait(1)
        log.info("Stopping; waiting for the current run to finish its step...")
        if self.run_thread and self.run_thread.is_alive():
            self.run_thread.join(timeout=15)
        if campaign_thread and campaign_thread.is_alive():
            campaign_thread.join(timeout=15)
        self._safe(self.final_heartbeat)
        log.info("Automation worker stopped.")

    def run_once(self):
        if not self.dry_run:  # a dry run creates nothing, not even indexes
            self._safe(lambda: q.ensure_indexes(self.db))
        users = [self.only_user] if self.only_user is not None else st.enabled_user_ids(self.db)
        self.users = users
        if not users:
            log.info("No users have automation enabled.")
        for uid in users:
            if self.stop.is_set():
                break
            s = st.load_settings(uid, self.db)
            if not s.get("enabled"):
                log.info("User %s does not have automation enabled; running anyway because --user-id was given.", uid)
            try:
                # This process exits when the run ends: hr_finder's background tasks run in their own detached
                # process so they still finish (the worker's resolve step picks their results up later).
                result = runner.run_for_user(uid, trigger="manual", db=self.db, dry_run=self.dry_run,
                                             notifier=self.notifier, run_id=self.run_id, sources=self.sources,
                                             finder_background="process")
            except BaseException as e:  # incl. KeyboardInterrupt / SystemExit: the run document must get a final status
                log.exception("Run for %s crashed", uid)
                if self.run_id:
                    self._safe(lambda: runner.fail_run(self.run_id, f"Run crashed: {type(e).__name__}: {e}", self.db))
                raise
            log.info("Run for %s finished: %s", uid, result)
        # The run's own background searches are still going; results that finished meanwhile (earlier runs,
        # "Search again") are applied now, the rest by the next resolve.
        self._safe(self.resolve_once)


def install_crash_logging():
    """Uncaught exceptions and fatal crashes go to the log (stderr is the run log of a one-off run), and every exit
    says why, so a process that is killed from outside is told apart from one that failed: a kill leaves no
    "exiting" line at all."""
    import atexit
    import faulthandler

    def hook(exc_type, exc, tb):
        log.critical("Uncaught exception", exc_info=(exc_type, exc, tb))

    sys.excepthook = hook
    try:
        faulthandler.enable()
    except Exception:  # noqa: BLE001  (no usable stderr)
        pass
    atexit.register(lambda: log.info("Process %s exiting normally", os.getpid()))
    log.info("Process %s started (parent %s)", os.getpid(), os.getppid())


def main():
    parser = argparse.ArgumentParser(description="Job-hunt automation worker")
    parser.add_argument("--once", action="store_true", help="One run for each enabled user, then exit")
    parser.add_argument("--user-id", default=None, help="Only this user")
    parser.add_argument("--dry-run", action="store_true",
                        help="Never scrape or send email/Telegram; only the automation_runs document is written")
    parser.add_argument("--run-id", default=None,
                        help="With --once --user-id: use this automation_runs document id for the run")
    parser.add_argument("--sources", nargs="*", default=None,
                        help="With --once: one-run override of settings.sources")
    parser.add_argument("--resolve-only", action="store_true",
                        help="Apply finished recruiter searches to the queue once (no run), then exit")
    parser.add_argument("--research-item", default=None, metavar="QUEUE_ID",
                        help="Start a new recruiter search for this pending_email queue item (needs --user-id), then exit")
    parser.add_argument("--verbose", action="store_true")
    args = parser.parse_args()
    setup_logging(args.verbose)
    install_crash_logging()
    if args.run_id and not (args.once and args.user_id):
        log.error("--run-id needs --once and --user-id.")
        return 1
    if args.run_id:
        from bson import ObjectId
        if not ObjectId.is_valid(args.run_id):
            log.error("--run-id must be a 24-character hex id.")
            return 1

    if args.research_item and not args.user_id:
        log.error("--research-item needs --user-id.")
        return 1
    if args.research_item:
        from bson import ObjectId
        if not ObjectId.is_valid(args.research_item):
            log.error("--research-item must be a 24-character hex id.")
            return 1

    if args.dry_run:
        import mongo_client
        real = mongo_client.get_db()
        if real is None:
            log.error("MongoDB is not reachable.")
            return 1
        ro = adb.ReadOnlyDB(real, writable=(st.RUNS,))  # the run document is the only thing a dry run writes
        adb.set_db(ro)
        adb.set_dry_run(True)
        mongo_client.get_db = lambda: ro  # helpers such as update_job_status/log_activity become no-ops
        log.info("DRY RUN: no scrape, no email, no Telegram, no MongoDB writes except the automation_runs document.")
    elif adb.get_db() is None:
        log.error("MongoDB is not reachable.")
        return 1

    if args.research_item:
        result = runner.research_item(args.research_item, adb.get_db(), user_id=args.user_id)
        log.info("Search again for %s: %s", args.research_item, result)
        return 0 if result.get("ok") else 1
    if args.resolve_only:
        if args.dry_run:
            log.info("--resolve-only has nothing to do in a dry run.")
            return 0
        Worker(only_user=args.user_id).resolve_once()
        return 0

    # A one-off run for a given run document (MCP) does not take the worker lock: it never polls Telegram or
    # sends approved items, and .automation_run.lock already keeps two runs from overlapping.
    lock = PidLock(WORKER_LOCK_FILE)
    if not args.dry_run and not args.run_id and not lock.acquire():
        log.error("Another automation worker is already running (%s). Exiting.", WORKER_LOCK_FILE)
        return 2

    worker = Worker(dry_run=args.dry_run, only_user=args.user_id, run_id=args.run_id, sources=args.sources)

    def _stop(*_):
        log.info("Shutdown requested.")
        worker.stop.set()

    signal.signal(signal.SIGINT, _stop)
    try:
        signal.signal(signal.SIGTERM, _stop)
    except (AttributeError, ValueError):
        pass
    if hasattr(signal, "SIGBREAK"):
        signal.signal(signal.SIGBREAK, _stop)

    try:
        if args.once:
            worker.run_once()
        else:
            worker.run_forever()
    finally:
        lock.release()
    return 0


if __name__ == "__main__":
    sys.exit(main())
