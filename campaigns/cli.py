"""Command line entry points (the dashboard calls these through runPythonJson; each prints one JSON line).

    python -m campaigns.cli run-once   --user-id U          reconcile + read replies + one scheduler pass
    python -m campaigns.cli tick       [--user-id U]
    python -m campaigns.cli sync       [--user-id U]
    python -m campaigns.cli reconcile
    python -m campaigns.cli enroll     --user-id U --campaign-id C --ids-file ids.json
    python -m campaigns.cli send-reply --user-id U --draft-id D
    python -m campaigns.cli regen-step --user-id U --enrollment-id E
    python -m campaigns.cli regen-reply --user-id U --thread-id T
    python -m campaigns.cli mailbox    --user-id U          create / show the user's sender mailbox
    python -m campaigns.cli loop                             standalone scheduler (the automation worker runs it too)
    python -m campaigns.cli ensure-indexes
"""
import argparse
import json
import logging
import os
import signal
import sys
import threading
import time
from datetime import datetime

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
if ROOT not in sys.path:
    sys.path.insert(0, ROOT)


def _json_default(o):
    return str(o)


def _print(obj):
    print(json.dumps(obj, default=_json_default))


def main(argv=None):
    if hasattr(sys.stdout, "reconfigure"):
        try:
            sys.stdout.reconfigure(encoding="utf-8")
        except Exception:
            pass
    logging.basicConfig(level=logging.INFO, stream=sys.stderr, format="%(asctime)s %(levelname)s %(name)s: %(message)s")
    ap = argparse.ArgumentParser(prog="campaigns.cli")
    ap.add_argument("command")
    ap.add_argument("--user-id")
    ap.add_argument("--campaign-id")
    ap.add_argument("--ids-file")
    ap.add_argument("--draft-id")
    ap.add_argument("--enrollment-id")
    ap.add_argument("--thread-id")
    ap.add_argument("--interval", type=int, default=30)
    args = ap.parse_args(argv)

    from campaigns import engine, inbox, mailbox as mb
    from campaigns.store import ensure_indexes, get_db
    db = get_db()
    if db is None:
        _print({"success": False, "error": "Database unavailable"})
        return 1
    cmd = args.command
    try:
        if cmd == "ensure-indexes":
            ensure_indexes(db)
            _print({"success": True})
        elif cmd == "tick":
            _print({"success": True, "outcomes": engine.tick(db, user_id=args.user_id)})
        elif cmd == "sync":
            _print({"success": True, "mailboxes": inbox.sync_all(db, user_id=args.user_id)})
        elif cmd == "reconcile":
            _print({"success": True, **engine.reconcile(db)})
        elif cmd == "run-once":
            ensure_indexes(db)
            rec = engine.reconcile(db)
            synced = inbox.sync_all(db, user_id=args.user_id)
            outcomes = engine.tick(db, user_id=args.user_id)
            _print({"success": True, "reconcile": rec, "sync": synced, "outcomes": outcomes})
        elif cmd == "enroll":
            with open(args.ids_file, "r", encoding="utf-8") as f:
                ids = json.load(f)
            ensure_indexes(db)
            _print({"success": True, **engine.enroll(db, args.user_id, args.campaign_id, ids)})
        elif cmd == "send-reply":
            _print(engine.send_reply(db, args.user_id, args.draft_id))
        elif cmd == "regen-step":
            _print(engine.regenerate_step_draft(db, args.user_id, args.enrollment_id))
        elif cmd == "regen-reply":
            _print(engine.regenerate_reply_draft(db, args.user_id, args.thread_id))
        elif cmd == "mailbox":
            m = mb.get_or_create(db, args.user_id)
            if not m:
                _print({"success": False, "error": "No email settings for this user"})
                return 1
            m.pop("sync", None)
            _print({"success": True, "mailbox": m})
        elif cmd == "loop":
            from automation.util import PidLock
            lock = PidLock(os.path.join(ROOT, ".campaign_worker.lock"))
            if not lock.acquire():
                _print({"success": False, "error": "Campaign worker is already running"})
                return 2
            stop_ev = threading.Event()

            def _stop(*_):
                stop_ev.set()

            signal.signal(signal.SIGINT, _stop)
            try:
                signal.signal(signal.SIGTERM, _stop)
            except (AttributeError, ValueError):
                pass
            if hasattr(signal, "SIGBREAK"):
                signal.signal(signal.SIGBREAK, _stop)

            def _hb(stopped=False):
                try:
                    db["automation_heartbeat"].update_one(
                        {"_id": "campaign_worker"},
                        {"$set": {"updatedAt": datetime.utcnow(), "pid": os.getpid(),
                                  "mode": "campaigns_only", "stopped": stopped}},
                        upsert=True,
                    )
                except Exception:
                    pass

            ensure_indexes(db)
            owner = engine.worker_id()
            last = {"sync": 0.0, "rec": 0.0}
            _hb(stopped=False)
            try:
                engine.reconcile(db)
                while not stop_ev.is_set():
                    t = time.monotonic()
                    if t - last["rec"] >= 300:
                        last["rec"] = t
                        engine.reconcile(db)
                    if t - last["sync"] >= 120:
                        last["sync"] = t
                        inbox.sync_all(db, owner, user_id=args.user_id)
                    out = engine.tick(db, owner, user_id=args.user_id)
                    if out:
                        logging.getLogger("campaigns").info("tick: %s", out)
                    _hb(stopped=False)
                    stop_ev.wait(max(5, args.interval))
            finally:
                _hb(stopped=True)
                lock.release()
        else:
            _print({"success": False, "error": f"Unknown command {cmd}"})
            return 2
        return 0
    except Exception as e:  # noqa: BLE001
        logging.getLogger("campaigns").exception("%s failed", cmd)
        _print({"success": False, "error": str(e)[:500]})
        return 1


if __name__ == "__main__":
    sys.exit(main())
