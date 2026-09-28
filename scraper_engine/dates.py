"""Normalizes the posted-date values that job boards return into ISO YYYY-MM-DD strings."""
import re
from datetime import datetime, timedelta

_ISO_PREFIX = re.compile(r"^(\d{4})-(\d{2})-(\d{2})")


def _today():
    return datetime.now()


def to_iso_date(value, now=None):
    """
    Converts a posted-date value to "YYYY-MM-DD".

    Handles relative text ("Just posted", "Today", "Posted 3 days ago", "30+ days ago",
    "2 weeks ago", "1 month ago", Hindi "आज" / "3 दिन पहले"), ISO strings and
    <time datetime="..."> values, and epoch timestamps in seconds or milliseconds.
    Unrecognised or empty values map to today.
    """
    now = now or _today()

    if isinstance(value, (int, float)) and not isinstance(value, bool):
        ts = float(value)
        if ts > 1e11:  # milliseconds
            ts /= 1000.0
        try:
            return datetime.fromtimestamp(ts).strftime("%Y-%m-%d")
        except (OverflowError, OSError, ValueError):
            return now.strftime("%Y-%m-%d")

    text = str(value or "").strip()
    if not text:
        return now.strftime("%Y-%m-%d")

    m = _ISO_PREFIX.match(text)
    if m:
        return f"{m.group(1)}-{m.group(2)}-{m.group(3)}"

    if text.isdigit() and len(text) >= 10:
        return to_iso_date(int(text), now=now)

    t = text.lower()
    num = re.search(r"(\d+)", t)
    n = int(num.group(1)) if num else 1

    if any(k in t for k in ("just", "today", "now", "hour", "minute", "second", "आज", "अभी", "घंटे", "मिनट")):
        delta = 0
    elif "yesterday" in t or "कल" in t:
        delta = 1
    elif "day" in t or "दिन" in t:
        delta = n
    elif "week" in t or "सप्ताह" in t or "हफ्ते" in t:
        delta = n * 7
    elif "month" in t or "महीने" in t or "माह" in t:
        delta = n * 30
    elif "year" in t or "साल" in t or "वर्ष" in t:
        delta = n * 365
    else:
        for fmt in ("%d %b %Y", "%d %B %Y", "%b %d, %Y", "%B %d, %Y", "%d/%m/%Y"):
            try:
                return datetime.strptime(text, fmt).strftime("%Y-%m-%d")
            except ValueError:
                continue
        return now.strftime("%Y-%m-%d")
    return (now - timedelta(days=delta)).strftime("%Y-%m-%d")
