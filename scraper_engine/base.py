import abc
from typing import List, Dict, Any

class BaseScraperProvider(abc.ABC):
    """
    Abstract Base Class for all Job Scraper Providers (e.g. LinkedIn, Indeed, Glassdoor, etc.)
    """
    provider_id: str = "base"
    name: str = "Base Provider"
    description: str = ""

    @abc.abstractmethod
    def scrape(self, config: Dict[str, Any], max_jobs: int = 25) -> List[Dict[str, Any]]:
        """
        Executes scraping using the provided configuration dict.
        Returns a list of raw job dictionaries with standard schema:
        {
            "JobId": str,
            "Title": str,
            "Company": str | None (None when the employer is unknown; never ""),
            "Location": str,
            "ReferenceURL": str,
            "Description": str,
            "DatePosted": str,
            "Source": str,
            "Salary": str (optional),
        }
        """
        pass


class ScraperAuthError(Exception):
    """Raised by a provider when the site shows it is logged out (login wall, checkpoint)."""

    def __init__(self, provider: str, message: str):
        super().__init__(f"{provider}: {message}")
        self.provider = provider
        self.message = message


class ScraperError(Exception):
    """
    Raised by a provider when it could not scrape at all (browser session not created, empty page,
    unknown page layout, anti-bot page in an unattended run), so the pipeline logs a clear per-source
    error instead of a silent "0 jobs".
    """

    def __init__(self, provider: str, message: str):
        super().__init__(f"{provider}: {message}")
        self.provider = provider
        self.message = message


# --- LinkedIn logged-out detection -------------------------------------------------------------

import json as _json
import os as _os
import re as _re
from datetime import datetime as _datetime

_LOGOUT_URL_MARKERS = ("/authwall", "/uas/login", "/checkpoint/", "linkedin.com/login", "/login?", "/signup")
_LOGOUT_HTML_MARKERS = (
    "authwall", "/uas/login-submit", "login-submit", "sign in to view", "join-form", "sign-in-form",
    'name="session_key"', "/checkpoint/challenge", "join linkedin", "sign in to linkedin",
)
_JOB_CARD_RE = _re.compile(
    r'data-(?:occludable-)?job-id\s*=|componentkey\s*=\s*"job-card-component-ref-\d+'
    r'|class="[^"]*\b(?:job-card-container|base-search-card|job-search-card)\b',
    _re.IGNORECASE,
)


def has_linkedin_job_cards(html: str) -> bool:
    return bool(html) and bool(_JOB_CARD_RE.search(html))


def detect_linkedin_logout(html: str, url: str = ""):
    """
    Returns a message when a LinkedIn search page looks logged out (authwall, login or checkpoint
    page) and shows no job cards; returns None otherwise. Pages with job cards never count as
    logged out, even when they carry a "Sign in" link (the public guest search page does).
    """
    html = html or ""
    if has_linkedin_job_cards(html):
        return None
    low_url = (url or "").lower()
    for marker in _LOGOUT_URL_MARKERS:
        if marker in low_url:
            return f"LinkedIn redirected to a login page ({marker.strip('/?')}). Log in to LinkedIn in the scraper browser."
    low_html = html.lower()
    for marker in _LOGOUT_HTML_MARKERS:
        if marker in low_html:
            return f"LinkedIn shows a sign-in wall ('{marker}') and no job cards. Log in to LinkedIn in the scraper browser."
    return None


# Sidecar file the dashboard reads to show a "log in again" banner (see docs/automation.md).
PROJECT_ROOT = _os.path.dirname(_os.path.dirname(_os.path.abspath(__file__)))
AUTH_STATUS_FILE = _os.path.join(PROJECT_ROOT, ".pipeline_auth.json")


def read_auth_status() -> dict:
    try:
        with open(AUTH_STATUS_FILE, "r", encoding="utf-8") as f:
            data = _json.load(f)
        return data if isinstance(data, dict) else {}
    except (OSError, ValueError):
        return {}


def _write_auth_status(data: dict):
    try:
        with open(AUTH_STATUS_FILE, "w", encoding="utf-8") as f:
            _json.dump(data, f)
    except OSError as e:
        print(f"[auth] Could not write {AUTH_STATUS_FILE}: {e}", flush=True)


def mark_auth_required(provider: str, message: str, user_id=None):
    data = read_auth_status()
    providers = [p for p in (data.get("authRequired") or []) if p != provider] + [provider]
    _write_auth_status({"authRequired": providers, "message": message, "at": _datetime.utcnow().isoformat() + "Z",
                        "userId": str(user_id) if user_id else data.get("userId")})


def clear_auth_required(provider: str):
    data = read_auth_status()
    providers = data.get("authRequired") or []
    if provider not in providers:
        return
    remaining = [p for p in providers if p != provider]
    if not remaining:
        try:
            _os.remove(AUTH_STATUS_FILE)
        except OSError:
            pass
        return
    data["authRequired"] = remaining
    _write_auth_status(data)
