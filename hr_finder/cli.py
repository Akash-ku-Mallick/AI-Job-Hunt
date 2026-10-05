"""
python -m hr_finder.cli find --job-ref <ReferenceURL> [--user-id <id>] [--no-ai] [--no-background] [--no-persist] [--wait <s>]
python -m hr_finder.cli find --company "Acme" --title "React Developer" --text "<job text>"
python -m hr_finder.cli task --id <taskId>      # run a queued task (internal)
python -m hr_finder.cli status --id <taskId>    # print the task as JSON
python -m hr_finder.cli apollo-check            # Apollo key / plan / endpoint status as JSON (the key is never printed)

`find`, `status` and `apollo-check` print exactly one single-line JSON object as the LAST line of stdout; everything else goes to stderr.
"""
import argparse
import json
import sys
import time


def _parser():
    ap = argparse.ArgumentParser(prog="python -m hr_finder.cli")
    sub = ap.add_subparsers(dest="cmd", required=True)
    f = sub.add_parser("find")
    f.add_argument("--job-ref")
    f.add_argument("--company")
    f.add_argument("--title", default="")
    f.add_argument("--text", default="")
    f.add_argument("--location", default="")
    f.add_argument("--user-id")
    f.add_argument("--no-ai", action="store_true")
    f.add_argument("--no-background", action="store_true")
    f.add_argument("--no-persist", action="store_true")
    f.add_argument("--thread", action="store_true", help="run background work on a thread (needs --wait to finish)")
    f.add_argument("--wait", type=float, default=0)
    sub.add_parser("apollo-check")
    for name in ("task", "status"):
        s = sub.add_parser(name)
        s.add_argument("--id", required=True)
    return ap


def _run(args):
    from . import find_recruiter, get_task, run_task
    if args.cmd == "task":
        run_task(args.id)
        return None
    if args.cmd == "status":
        return get_task(args.id)
    if args.cmd == "apollo-check":
        from . import apollo
        db = None
        if apollo.api_key():
            try:
                import mongo_client
                db = mongo_client.get_db()
            except Exception:  # noqa: BLE001
                db = None
        return apollo.check_key(db)
    if args.job_ref:
        job = args.job_ref
    elif args.company or args.text:
        job = {"Company": args.company or "", "Title": args.title, "Description": args.text, "Location": args.location,
               "ReferenceURL": f"{args.title}_{args.company or ''}"}
    else:
        from .result import blank
        return blank("give --job-ref, or --company / --text")
    res = find_recruiter(job, user_id=args.user_id, allow_ai=not args.no_ai, allow_background=not args.no_background,
                         persist=not args.no_persist, background="thread" if args.thread else "process")
    task_id = res["background"].get("taskId")
    if args.wait > 0 and task_id and res["background"]["state"] in ("queued", "running"):
        deadline = time.monotonic() + args.wait
        while time.monotonic() < deadline:
            time.sleep(0.5)
            task = get_task(task_id)
            if task["state"] in ("done", "failed"):
                if task["state"] == "done" and task.get("result"):
                    done = task["result"]
                    done["timingsMs"] = res["timingsMs"]
                    return done
                res["background"]["state"] = task["state"]
                break
    return res


def main(argv=None):
    args = _parser().parse_args(argv)
    real_stdout = sys.stdout
    sys.stdout = sys.stderr  # stray prints from any imported module must not pollute the JSON line
    try:
        try:
            out = _run(args)
        except Exception as e:  # noqa: BLE001
            from .result import blank
            if args.cmd == "find":
                out = blank(f"lookup failed: {type(e).__name__}: {e}"[:200])
            elif args.cmd == "apollo-check":
                out = {"keyPresent": None, "ok": False, "note": f"check failed: {type(e).__name__}"}
            else:
                out = {"state": "failed", "what": [], "result": None, "error": str(e), "updatedAt": None}
    finally:
        sys.stdout = real_stdout
    if out is not None:
        real_stdout.write(json.dumps(out, ensure_ascii=False, default=str) + "\n")
        real_stdout.flush()
    return 0


if __name__ == "__main__":
    sys.exit(main())
