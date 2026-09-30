"""
Job-hunt automation worker (see docs/automation.md).

    python automation_worker.py                 # run forever for every user with automation enabled
    python automation_worker.py --once          # one run for each enabled user, then exit
    python automation_worker.py --once --user-id <id> --dry-run

--dry-run never sends email or Telegram messages and never writes to MongoDB: it reads settings and
jobs, skips the scrape and jd_parser, and logs what it would do.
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
STALE_SENDING = timedelta(minutes=10)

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

    def run_summary(self, user_id, status, summary):
        bot = self._bot(user_id)
        if bot:
            bot.run_summary(user_id, status, summary)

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
    def __init__(self, dry_run=False, only_user=None):
        self.dry_run = dry_run
        self.only_user = st.to_oid(only_user) if only_user else None
        self.stop = threading.Event()
        self.bots = {}           # user_id -> TelegramBot (None when not configured)
        self.poll_threads = {}   # user_id -> Thread
        self.run_thread = None
        self.active_user = None
        self.pending_runs = []   # [(user_id, trigger)]
        self.notifier = MultiNotifier(self)
        self.users = []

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

    def reset_stale_sending(self):
        cutoff = datetime.utcnow() - STALE_SENDING
        res = self.db[st.QUEUE].update_many({"status": "sending", "updatedAt": {"$lt": cutoff}},
                                            {"$set": {"status": "failed", "error": "Interrupted while sending",
                                                      "updatedAt": datetime.utcnow()}})
        if getattr(res, "modified_count", 0):
            log.warning("Marked %s interrupted 'sending' item(s) as failed.", res.modified_count)

    def poll_commands(self):
        flt = {"consumedAt": None}
        if self.only_user is not None:
            flt["userId"] = self.only_user
        for cmd in list(self.db["automation_commands"].find(flt).sort("createdAt", 1).limit(20)):
            uid, name = cmd.get("userId"), cmd.get("command")
            result = "ok"
            if name == "run":
                self.request_run(uid, "manual")
                result = "run queued"
            elif name in ("pause", "resume"):
                # The dashboard/Telegram may already have set `paused`; setting it again is harmless
                st.save_settings(uid, {"paused": name == "pause"}, self.db)
            else:
                result = f"unknown command {name}"
            log.info("Command %s for %s from %s: %s", name, uid, cmd.get("source"), result)
            self.db["automation_commands"].update_one({"_id": cmd["_id"]},
                                                      {"$set": {"consumedAt": datetime.utcnow(), "result": result}})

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

    def request_run(self, user_id, trigger):
        user_id = st.to_oid(user_id)
        if all(u != user_id for u, _ in self.pending_runs):
            self.pending_runs.append((user_id, trigger))

    def start_next_run(self):
        if self.run_thread and self.run_thread.is_alive():
            return
        if not self.pending_runs:
            return
        user_id, trigger = self.pending_runs.pop(0)
        if trigger == "schedule" and not self.run_due(user_id):
            return  # a run finished since this was queued and moved nextRunAt
        self.active_user = user_id

        def _target():
            try:
                result = runner.run_for_user(user_id, trigger=trigger, db=self.db, dry_run=self.dry_run,
                                             notifier=self.notifier)
                log.info("Run for %s (%s) finished: %s", user_id, trigger, result)
            except Exception:
                log.exception("Run for %s crashed", user_id)
            finally:
                self.active_user = None

        self.run_thread = threading.Thread(target=_target, name=f"run-{user_id}", daemon=True)
        self.run_thread.start()

    # --- main loops -------------------------------------------------------------------------------

    def _safe(self, fn):
        try:
            fn()
        except Exception:
            log.exception("%s failed", fn.__name__)

    def run_forever(self):
        log.info("Automation worker %s started (pid %s, dry_run=%s)", VERSION, os.getpid(), self.dry_run)
        self._safe(lambda: q.ensure_indexes(self.db))
        self._safe(self.reset_stale_sending)
        last = {"hb": 0, "cmd": 0, "appr": 0, "sched": 0, "users": 0}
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
            if now - last["sched"] >= SCHEDULE_EVERY:
                last["sched"] = now
                self._safe(self.schedule_runs)
            self._safe(self.start_next_run)
            self.stop.wait(1)
        log.info("Stopping; waiting for the current run to finish its step...")
        if self.run_thread and self.run_thread.is_alive():
            self.run_thread.join(timeout=15)
        log.info("Automation worker stopped.")

    def run_once(self):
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
            result = runner.run_for_user(uid, trigger="manual", db=self.db, dry_run=self.dry_run,
                                         notifier=self.notifier)
            log.info("Run for %s finished: %s", uid, result)


def main():
    parser = argparse.ArgumentParser(description="Job-hunt automation worker")
    parser.add_argument("--once", action="store_true", help="One run for each enabled user, then exit")
    parser.add_argument("--user-id", default=None, help="Only this user")
    parser.add_argument("--dry-run", action="store_true", help="Never send email/Telegram or write to MongoDB")
    parser.add_argument("--verbose", action="store_true")
    args = parser.parse_args()
    setup_logging(args.verbose)

    if args.dry_run:
        import mongo_client
        real = mongo_client.get_db()
        if real is None:
            log.error("MongoDB is not reachable.")
            return 1
        ro = adb.ReadOnlyDB(real)
        adb.set_db(ro)
        adb.set_dry_run(True)
        mongo_client.get_db = lambda: ro  # helpers such as update_job_status/log_activity become no-ops
        log.info("DRY RUN: no email, no Telegram, no MongoDB writes.")
    elif adb.get_db() is None:
        log.error("MongoDB is not reachable.")
        return 1

    lock = PidLock(WORKER_LOCK_FILE)
    if not args.dry_run and not lock.acquire():
        log.error("Another automation worker is already running (%s). Exiting.", WORKER_LOCK_FILE)
        return 2

    worker = Worker(dry_run=args.dry_run, only_user=args.user_id)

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
