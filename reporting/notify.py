"""Unified process-completion helper: generate HTML report, start tunnel, notify Telegram & FCM."""

from __future__ import annotations

import logging
from datetime import datetime, timezone
from typing import Any, Dict, List, Optional

from reporting.fcm_client import send_fcm_notification
from reporting.generator import generate_run_report
from reporting.tunnel_host import get_public_report_url

log = logging.getLogger("reporting.notify")


def finalize_and_notify_run(
    *,
    db: Any,
    user_id: Any,
    process_type: str,
    status: str,
    headline: str,
    subtitle: str,
    push_body: str,
    kpis: List[Dict[str, Any]],
    items: Optional[List[Dict[str, Any]]] = None,
    errors: Optional[List[str]] = None,
    trigger: str = "manual",
    duration_seconds: Optional[float] = None,
    run_id: Optional[str] = None,
    section_title: str = "Processed Items",
    dry_run: bool = False,
    start_tunnel: bool = True,
    telegram_notifier: Any = None,
    automation_summary: Optional[Dict[str, Any]] = None,
) -> Dict[str, Any]:
    """Generate reports/*.html, resolve HTTPS tunnel link, record metadata, and notify."""
    report = generate_run_report(
        process_type=process_type,
        status=status,
        headline=headline,
        subtitle=subtitle,
        kpis=kpis,
        items=items,
        errors=errors,
        trigger=trigger,
        duration_seconds=duration_seconds,
        run_id=run_id,
        section_title=section_title,
    )

    urls = get_public_report_url(report["filename"], start_tunnel=start_tunnel and not dry_run)
    best_url = urls["best_url"]

    if db is not None and not dry_run:
        try:
            from bson import ObjectId

            uid = ObjectId(str(user_id)) if user_id is not None and ObjectId.is_valid(str(user_id)) else user_id
            db["run_reports"].insert_one(
                {
                    "userId": uid,
                    "reportId": report["report_id"],
                    "processType": process_type,
                    "status": status,
                    "headline": headline,
                    "filename": report["filename"],
                    "localUrl": urls["local_url"],
                    "publicUrl": urls["public_url"],
                    "createdAt": datetime.now(timezone.utc).replace(tzinfo=None),
                }
            )
        except Exception as exc:
            log.debug("Could not persist run_reports metadata: %s", exc)

    telegram_sent = False
    try:
        if telegram_notifier is not None and automation_summary is not None:
            telegram_notifier.run_summary(
                user_id,
                status,
                automation_summary,
                items=items,
                report_url=best_url,
            )
            telegram_sent = True
        elif not dry_run and db is not None and user_id is not None:
            from automation.telegram_bot import bot_for_user

            bot = bot_for_user(user_id, db, dry_run=dry_run)
            if bot is not None:
                bot.send_process_report(headline, push_body, report_url=best_url)
                telegram_sent = True
    except Exception as exc:
        log.warning("Telegram notification failed: %s", exc)

    fcm_result = send_fcm_notification(
        db,
        user_id,
        title=headline,
        body=push_body,
        url=best_url,
        report_id=report["report_id"],
        process_type=process_type,
        dry_run=dry_run,
    )

    return {
        "report": report,
        "urls": urls,
        "telegram_sent": telegram_sent,
        "fcm": fcm_result,
    }
