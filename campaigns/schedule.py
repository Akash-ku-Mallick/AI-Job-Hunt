"""Sending windows, timezones and step delays. All stored datetimes are naive UTC (like the rest of the app)."""
import random
import re
from datetime import datetime, timedelta, timezone

# Used when the OS has no IANA database (Windows without the tzdata package). No DST for these.
_FIXED_OFFSETS_MIN = {
    "UTC": 0, "Etc/UTC": 0, "GMT": 0, "Asia/Kolkata": 330, "Asia/Calcutta": 330, "Asia/Dubai": 240,
    "Asia/Singapore": 480, "Asia/Tokyo": 540, "Australia/Sydney": 600, "Europe/London": 0, "Europe/Berlin": 60,
    "Europe/Paris": 60, "America/New_York": -300, "America/Chicago": -360, "America/Denver": -420,
    "America/Los_Angeles": -480,
}


def get_tz(name):
    name = (name or "UTC").strip()
    m = re.fullmatch(r"([+-])(\d{1,2}):?(\d{2})", name)
    if m:
        mins = int(m.group(2)) * 60 + int(m.group(3))
        return timezone(timedelta(minutes=mins if m.group(1) == "+" else -mins))
    try:
        from zoneinfo import ZoneInfo
        return ZoneInfo(name)
    except Exception:
        return timezone(timedelta(minutes=_FIXED_OFFSETS_MIN.get(name, 0)))


def to_local(utc_naive, tz_name):
    return utc_naive.replace(tzinfo=timezone.utc).astimezone(get_tz(tz_name))


def to_utc_naive(local_aware):
    return local_aware.astimezone(timezone.utc).replace(tzinfo=None)


def local_day_key(utc_naive, tz_name):
    """YYYY-MM-DD in the given timezone: the day a daily cap counts against."""
    return to_local(utc_naive, tz_name).strftime("%Y-%m-%d")


def _hm(text, default):
    try:
        h, m = (text or default).split(":")
        return int(h), int(m)
    except (ValueError, AttributeError):
        h, m = default.split(":")
        return int(h), int(m)


def in_window(utc_naive, settings):
    tz_name = settings.get("timezone") or "UTC"
    win = settings.get("window") or {}
    local = to_local(utc_naive, tz_name)
    days = win.get("days") or [1, 2, 3, 4, 5, 6, 7]
    if local.isoweekday() not in days:
        return False
    sh, sm = _hm(win.get("start"), "00:00")
    eh, em = _hm(win.get("end"), "23:59")
    minutes = local.hour * 60 + local.minute
    return sh * 60 + sm <= minutes < eh * 60 + em


def next_window_start(utc_naive, settings, after_today=False):
    """The first moment at or after utc_naive inside the sending window (next day's start when after_today)."""
    tz_name = settings.get("timezone") or "UTC"
    win = settings.get("window") or {}
    days = win.get("days") or [1, 2, 3, 4, 5, 6, 7]
    sh, sm = _hm(win.get("start"), "00:00")
    local = to_local(utc_naive, tz_name)
    if not after_today and in_window(utc_naive, settings):
        return utc_naive
    for offset in range(0, 15):
        day = (local + timedelta(days=offset)).replace(hour=sh, minute=sm, second=0, microsecond=0)
        if after_today and offset == 0:
            continue
        if day.isoweekday() in days and day >= local.replace(second=0, microsecond=0):
            return to_utc_naive(day)
    return utc_naive + timedelta(days=1)


def step_delay(step):
    """timedelta of a step's wait after the previous one: delay {days, hours, minutes}."""
    d = (step or {}).get("delay") or {}
    try:
        return timedelta(days=float(d.get("days") or 0), hours=float(d.get("hours") or 0),
                         minutes=float(d.get("minutes") or 0))
    except (TypeError, ValueError):
        return timedelta(0)


def add_business_delay(start_utc, step, settings):
    """start + the step delay; with delay.businessDaysOnly, weekend days in the campaign timezone don't count."""
    delta = step_delay(step)
    if not ((step or {}).get("delay") or {}).get("businessDaysOnly") or delta < timedelta(days=1):
        return start_utc + delta
    tz_name = settings.get("timezone") or "UTC"
    local = to_local(start_utc, tz_name)
    whole, rest = int(delta.days), delta - timedelta(days=int(delta.days))
    while whole > 0:
        local += timedelta(days=1)
        if local.isoweekday() <= 5:
            whole -= 1
    return to_utc_naive(local) + rest


def jitter_seconds(lo, hi, rng=None):
    lo, hi = int(lo or 0), int(hi or 0)
    if hi <= lo:
        return lo
    return (rng or random).randint(lo, hi)


def parse_iso(value):
    if isinstance(value, datetime):
        return value
    try:
        dt = datetime.fromisoformat(str(value).replace("Z", "+00:00"))
        return dt.astimezone(timezone.utc).replace(tzinfo=None) if dt.tzinfo else dt
    except (TypeError, ValueError):
        return None
