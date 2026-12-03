"""CLI helper to trigger a test report + tunnel + Telegram/FCM dispatch."""

from __future__ import annotations

import argparse
import json
import os
import sys
from typing import Optional

ROOT_DIR = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
if ROOT_DIR not in sys.path:
    sys.path.insert(0, ROOT_DIR)


def main(argv: Optional[list[str]] = None) -> int:
    from dotenv import load_dotenv

    load_dotenv(os.path.join(ROOT_DIR, ".env"))
    ap = argparse.ArgumentParser(prog="reporting.cli_test")
    ap.add_argument("--user-id", required=True)
    args = ap.parse_args(argv)

    from mongo_client import get_db
    from reporting.notify import finalize_and_notify_run

    db = get_db()
    if db is None:
        print(json.dumps({"ok": False, "error": "Database unavailable"}))
        return 1

    res = finalize_and_notify_run(
        db=db,
        user_id=args.user_id,
        process_type="diagnostics",
        status="ok",
        headline="Test Notification & Tunnel Check",
        subtitle="Sample run report generated cleanly from your laptop server",
        push_body="Report server & notification channels verified. Tap to inspect HTML dashboard.",
        kpis=[
            {"label": "Sample Metric", "value": 12, "tone": "accent"},
            {"label": "Auto-Sent", "value": 3, "tone": "ok"},
            {"label": "Queued", "value": 4, "tone": "warn"},
            {"label": "Errors", "value": 0},
        ],
        items=[
            {
                "title": "Senior Full Stack Engineer",
                "company": "Sample Company",
                "location": "Gurugram / Remote",
                "score": 88,
                "outcome": "auto_sent",
                "contactEmail": "recruiter@example.com",
                "reason": "Sample verification row",
            }
        ],
        trigger="dashboard_test",
        duration_seconds=1.4,
        section_title="Sample Action Breakdown",
    )
    print(json.dumps({"ok": True, **res}, default=str))
    return 0


if __name__ == "__main__":
    sys.exit(main())
