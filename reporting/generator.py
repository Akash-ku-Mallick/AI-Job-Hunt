"""Fill templates/run_report.html safely and store reports under gitignored reports/."""

from __future__ import annotations

import html
import os
import secrets
import time
from datetime import datetime, timezone
from string import Template
from typing import Any, Dict, List, Optional

ROOT_DIR = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
TEMPLATE_PATH = os.path.join(ROOT_DIR, "templates", "run_report.html")
REPORTS_DIR = os.path.join(ROOT_DIR, "reports")
DEFAULT_RETENTION_DAYS = 14


def _esc(value: Any) -> str:
    return html.escape("" if value is None else str(value), quote=True)


def _format_duration(seconds: Optional[float]) -> str:
    if seconds is None or seconds < 0:
        return "—"
    secs = int(round(seconds))
    if secs < 60:
        return f"{secs}s"
    mins, rem = divmod(secs, 60)
    if mins < 60:
        return f"{mins}m {rem:02d}s"
    hrs, mins = divmod(mins, 60)
    return f"{hrs}h {mins:02d}m"


def _status_style(status: str) -> tuple[str, str]:
    norm = (status or "ok").strip().lower()
    if norm in ("ok", "completed", "success", "done"):
        return "ok", "Completed"
    if norm in ("partial", "warn", "cancelled"):
        return "warn", norm.capitalize()
    return "error", norm.capitalize()


def _badge_for_outcome(outcome: str) -> tuple[str, str]:
    norm = (outcome or "").lower()
    if norm in ("auto_sent", "sent", "would_auto_send", "inserted", "replied"):
        return "ok", outcome.replace("_", " ")
    if norm.startswith(("queued_", "would_queue")) or norm in ("pending_approval", "task created", "awaiting approval", "filtered"):
        return "warn", outcome.replace("_", " ")
    if "fail" in norm or "error" in norm or "bounce" in norm:
        return "error", outcome.replace("_", " ")
    return "", (outcome or "processed").replace("_", " ")


def prune_old_reports(reports_dir: str = REPORTS_DIR, retention_days: Optional[int] = None) -> int:
    """Remove HTML reports older than retention_days so local laptop storage stays tidy."""
    if not os.path.isdir(reports_dir):
        return 0
    days = retention_days
    if days is None:
        try:
            days = int(os.getenv("REPORTS_RETENTION_DAYS", DEFAULT_RETENTION_DAYS))
        except ValueError:
            days = DEFAULT_RETENTION_DAYS
    if days <= 0:
        return 0

    cutoff = time.time() - days * 86400
    removed = 0
    for name in os.listdir(reports_dir):
        if not name.endswith(".html"):
            continue
        path = os.path.join(reports_dir, name)
        try:
            if os.path.isfile(path) and os.path.getmtime(path) < cutoff:
                os.remove(path)
                removed += 1
        except OSError:
            pass
    return removed


def _render_kpis(kpis: List[Dict[str, Any]]) -> str:
    blocks: List[str] = []
    for k in kpis:
        tone = str(k.get("tone") or "")
        cls = tone if tone in ("ok", "warn", "err", "accent") else ""
        note_html = f'<div class="kpi-note">{_esc(k["note"])}</div>' if k.get("note") else ""
        blocks.append(
            f'<div class="kpi">'
            f'<div class="kpi-label">{_esc(k.get("label", "Metric"))}</div>'
            f'<div class="kpi-value {cls}">{_esc(k.get("value", 0))}</div>'
            f'{note_html}'
            f'</div>'
        )
    return "\n      ".join(blocks)


def _render_items_section(items: List[Dict[str, Any]], section_title: str = "Processed Items") -> str:
    if not items:
        return (
            f'<section class="panel">'
            f'<div class="panel-head"><span class="panel-title">{_esc(section_title)}</span>'
            f'<span class="panel-meta">0 entries</span></div>'
            f'<div class="empty">No individual items recorded for this run.</div>'
            f'</section>'
        )

    rows: List[str] = []
    for item in items[:200]:
        title = item.get("title") or item.get("role") or "Untitled role"
        company = item.get("company") or "—"
        location = item.get("location") or ""
        score = item.get("score")
        score_str = f"{round(float(score))}%" if isinstance(score, (int, float)) else "—"
        contact = item.get("contactEmail") or item.get("toEmail") or "—"
        outcome = str(item.get("outcome") or item.get("status") or "processed")
        badge_cls, badge_text = _badge_for_outcome(outcome)
        reason = item.get("reason") or ""
        ref = item.get("jobRef") or item.get("url") or ""

        title_cell = (
            f'<a class="link" href="{_esc(ref)}" target="_blank" rel="noreferrer">{_esc(title)}</a>'
            if ref and str(ref).startswith(("http://", "https://"))
            else _esc(title)
        )
        loc_line = f'<div class="muted">{_esc(company)} &middot; {_esc(location)}</div>' if location else f'<div class="muted">{_esc(company)}</div>'
        reason_line = f'<div class="muted" style="margin-top:4px">{_esc(reason)}</div>' if reason else ""

        rows.append(
            "<tr>"
            f"<td><div>{title_cell}</div>{loc_line}</td>"
            f'<td class="mono">{_esc(score_str)}</td>'
            f'<td class="mono">{_esc(contact)}</td>'
            f'<td><span class="badge {badge_cls}">{_esc(badge_text)}</span>{reason_line}</td>'
            "</tr>"
        )

    shown_note = f"{len(items)} total" if len(items) <= 200 else f"Showing 200 of {len(items)}"
    return (
        f'<section class="panel">'
        f'<div class="panel-head"><span class="panel-title">{_esc(section_title)}</span>'
        f'<span class="panel-meta">{_esc(shown_note)}</span></div>'
        f'<div class="table-wrap"><table>'
        f'<thead><tr><th>Role &amp; Company</th><th>Score</th><th>Contact</th><th>Outcome</th></tr></thead>'
        f'<tbody>{"".join(rows)}</tbody>'
        f'</table></div></section>'
    )


def _render_errors_section(errors: List[str]) -> str:
    if not errors:
        return ""
    items_html = "".join(f'<div class="err-item">{_esc(err)}</div>' for err in errors[:50])
    return (
        '<section class="panel">'
        '<details class="err-box" open>'
        f'<summary>Errors &amp; Warnings ({len(errors)})</summary>'
        f'<div class="err-list">{items_html}</div>'
        '</details></section>'
    )


def generate_run_report(
    *,
    process_type: str,
    status: str,
    headline: str,
    subtitle: str,
    kpis: List[Dict[str, Any]],
    items: Optional[List[Dict[str, Any]]] = None,
    errors: Optional[List[str]] = None,
    trigger: str = "manual",
    duration_seconds: Optional[float] = None,
    run_id: Optional[str] = None,
    section_title: str = "Processed Items",
    reports_dir: str = REPORTS_DIR,
    template_path: str = TEMPLATE_PATH,
) -> Dict[str, str]:
    """Render templates/run_report.html with run values and store under reports/.

    Returns {"report_id", "filename", "filepath", "created_at"}.
    """
    os.makedirs(reports_dir, exist_ok=True)
    prune_old_reports(reports_dir=reports_dir)

    with open(template_path, "r", encoding="utf-8") as f:
        tpl = Template(f.read())

    now_local = datetime.now().astimezone()
    ts_slug = datetime.now(timezone.utc).strftime("%Y%m%d-%H%M%S")
    safe_proc = "".join(ch for ch in process_type.lower() if ch.isalnum() or ch in ("-", "_")) or "run"
    token = secrets.token_hex(16)
    filename = f"{ts_slug}-{safe_proc}-{token}.html"
    filepath = os.path.join(reports_dir, filename)

    status_class, status_label = _status_style(status)
    host_label = os.environ.get("COMPUTERNAME") or os.environ.get("HOSTNAME") or "laptop"

    rendered = tpl.safe_substitute(
        PAGE_TITLE=_esc(f"{headline} — AI Job Hunt Report"),
        PROCESS_LABEL=_esc(process_type.replace("_", " ").title()),
        STATUS_CLASS=_esc(status_class),
        STATUS_LABEL=_esc(status_label),
        HEADLINE=_esc(headline),
        SUBTITLE=_esc(subtitle),
        TRIGGER_LABEL=_esc(trigger),
        DURATION_LABEL=_esc(_format_duration(duration_seconds)),
        RUN_AT=_esc(now_local.strftime("%Y-%m-%d %H:%M %Z")),
        KPI_CARDS_HTML=_render_kpis(kpis),
        ITEMS_SECTION_HTML=_render_items_section(items or [], section_title=section_title),
        ERRORS_SECTION_HTML=_render_errors_section(errors or []),
        REPORT_ID=_esc(run_id or token[:12]),
        HOST_LABEL=_esc(host_label),
    )

    with open(filepath, "w", encoding="utf-8") as f:
        f.write(rendered)

    return {
        "report_id": run_id or token[:12],
        "filename": filename,
        "filepath": filepath,
        "created_at": now_local.isoformat(),
    }
