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
    c = sub.add_parser("check", help="deliverability of one address (Verifalia, else our SMTP probe)")
    c.add_argument("--email", required=True)
    c.add_argument("--contact-id", help="record the result on this hr_contacts document")
    c.add_argument("--force", action="store_true", help="ignore a cached Verifalia answer (spends a credit)")
    c.add_argument("--job-ref", help="also update this job's saved finder result")
    c.add_argument("--user-id")
    a = sub.add_parser("add", help="add a recruiter email by hand for a job")
    a.add_argument("--job-ref", required=True)
    a.add_argument("--user-id", required=True)
    a.add_argument("--email", required=True)
    a.add_argument("--name", default="")
    a.add_argument("--title", default="")
    a.add_argument("--linkedin", default="")
    a.add_argument("--no-check", action="store_true")
    sub.add_parser("verifalia-status")
    b = sub.add_parser("bounce", help="record delivery feedback from an NDR / bounce email")
    b.add_argument("--file", help="path to .eml or raw bounce text file")
    b.add_argument("--text", help="raw bounce message snippet")
    b.add_argument("--email", help="failed recipient email")
    b.add_argument("--code", help="SMTP status code e.g. 5.1.1, 5.7.1")
    b.add_argument("--diag", help="Diagnostic error message")
    b.add_argument("--job-ref", help="job ReferenceURL")
    b.add_argument("--user-id", help="user ObjectId string")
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
    if args.cmd == "check":
        from .check import check_email
        return check_email(args.email, contact_id=args.contact_id, force=args.force, job_ref=args.job_ref,
                           user_id=args.user_id)
    if args.cmd == "add":
        from .manual import add_email
        return add_email(args.job_ref, args.user_id, args.email, name=args.name, title=args.title,
                         linkedin_url=args.linkedin, check=not args.no_check)
    if args.cmd == "verifalia-status":
        from . import verifalia
        import mongo_client
        return {**verifalia.status(mongo_client.get_db()), "balance": verifalia.balance()}
    if args.cmd == "bounce":
        from .delivery.bounce import parse_bounce
        from .delivery.feedback import record_bounce
        import mongo_client
        raw_content = ""
        if args.file:
            with open(args.file, "r", encoding="utf-8", errors="ignore") as f:
                raw_content = f.read()
        elif args.text:
            raw_content = args.text

        info = parse_bounce(
            raw_content or {"recipient": args.email, "code": args.code, "diagnostic": args.diag},
            fallback_recipient=args.email,
        )
        if args.email:
            info["recipient"] = args.email.strip().lower()
        if args.code:
            info["smtpCode"] = args.code
        if args.diag:
            info["diagnostic"] = args.diag
        return record_bounce(mongo_client.get_db(), info, user_id=args.user_id, job_ref=args.job_ref, source="cli")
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
    if args.job_ref and not args.no_persist:  # the dashboard's job card shows it again after a reload
        try:
            import mongo_client
            from . import store
            store.save_job_result(mongo_client.get_db(), args.user_id, args.job_ref, res)
        except Exception as e:  # noqa: BLE001
            print(f"[hr_finder] saving the result on the job failed: {e!r}", file=sys.stderr)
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
            elif args.cmd in ("check", "add"):
                out = {"ok": False, "error": f"check failed: {type(e).__name__}: {e}"[:200]}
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
