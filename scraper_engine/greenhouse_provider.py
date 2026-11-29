import html as html_lib
import json
import os
import re
import shutil
import time
import urllib.error
import urllib.parse
import urllib.request
from datetime import datetime
from typing import Any, Dict, List, Optional

from bs4 import BeautifulSoup

from .base import BaseScraperProvider, ScraperAuthError, ScraperError
from .dates import to_iso_date
from .utils import BROWSER_CMD_TIMEOUT, run_cmd

try:
    from mongo_client import get_db, normalize_company_name
except ImportError:
    get_db = lambda: None
    normalize_company_name = lambda name: (name or "").lower().strip()


MY_GREENHOUSE_BASE = "https://my.greenhouse.io"
MY_GREENHOUSE_SEARCH_URL = f"{MY_GREENHOUSE_BASE}/jobs/search"
BOARDS_API_BASE = "https://boards-api.greenhouse.io/v1/boards"
BLANK_URL = "https://example.com"
SESSION_ID = "greenhouse-session"
DEFAULT_UA = (
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) "
    "AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36"
)

DATE_POSTED_OPTIONS = (
    "past_day",
    "past_five_days",
    "past_ten_days",
    "past_thirty_days",
)
DATE_POSTED_ALIASES = {
    "1": "past_day",
    "24h": "past_day",
    "day": "past_day",
    "past_day": "past_day",
    "5": "past_five_days",
    "5d": "past_five_days",
    "past_five_days": "past_five_days",
    "10": "past_ten_days",
    "10d": "past_ten_days",
    "past_ten_days": "past_ten_days",
    "30": "past_thirty_days",
    "30d": "past_thirty_days",
    "past_thirty_days": "past_thirty_days",
}

SALARY_OPTIONS = (
    "less_than_40k",
    "more_than_40k",
    "more_than_60k",
    "more_than_80k",
    "more_than_100k",
    "more_than_120k",
    "more_than_140k",
    "more_than_160k",
    "more_than_180k",
    "more_than_200k",
)

WORK_TYPE_OPTIONS = ("remote", "hybrid", "in_person")
WORK_TYPE_ALIASES = {
    "remote": "remote",
    "wfh": "remote",
    "hybrid": "hybrid",
    "in_person": "in_person",
    "in-person": "in_person",
    "inperson": "in_person",
    "onsite": "in_person",
    "on-site": "in_person",
    "on site": "in_person",
}

EMPLOYMENT_TYPE_OPTIONS = ("full_time", "part_time", "contract", "temporary", "internship")
EMPLOYMENT_TYPE_ALIASES = {
    "full_time": "full_time",
    "full-time": "full_time",
    "full time": "full_time",
    "fulltime": "full_time",
    "part_time": "part_time",
    "part-time": "part_time",
    "part time": "part_time",
    "contract": "contract",
    "contractor": "contract",
    "temporary": "temporary",
    "temp": "temporary",
    "internship": "internship",
    "intern": "internship",
}


def get_browser_act_path() -> str:
    env_path = os.environ.get("BROWSER_ACT_PATH")
    if env_path and (os.path.exists(env_path) or shutil.which(env_path)):
        return env_path
    path_in_sys = shutil.which("browser-act") or shutil.which("browser-act.exe")
    if path_in_sys:
        return path_in_sys
    home = os.path.expanduser("~")
    for p in (
        os.path.join(home, ".local", "bin", "browser-act.exe"),
        os.path.join(home, ".local", "bin", "browser-act"),
        os.path.join(home, "AppData", "Roaming", "npm", "browser-act.cmd"),
        os.path.join(home, "AppData", "Roaming", "npm", "browser-act.exe"),
    ):
        if os.path.exists(p):
            return p
    return "browser-act"


def _normalize_list(raw: Any, alias_map: Dict[str, str], valid_set: tuple) -> List[str]:
    if not raw:
        return []
    if isinstance(raw, str):
        items = [x.strip() for x in re.split(r"[,;]+", raw) if x.strip()]
    elif isinstance(raw, (list, tuple, set)):
        items = [str(x).strip() for x in raw if str(x).strip()]
    else:
        items = []

    out: List[str] = []
    for item in items:
        low = item.lower().strip()
        mapped = alias_map.get(low, low)
        if mapped in valid_set and mapped not in out:
            out.append(mapped)
    return out


def normalize_date_posted(raw: Any) -> str:
    val = str(raw or "").strip().lower()
    if not val or val in ("any", "all"):
        return ""
    return DATE_POSTED_ALIASES.get(val, val if val in DATE_POSTED_OPTIONS else "")


def normalize_salary_bucket(raw: Any, salary_min: Any = "") -> str:
    val = str(raw or "").strip().lower()
    if val in SALARY_OPTIONS:
        return val
    if not val and salary_min not in (None, ""):
        try:
            num = int(float(str(salary_min).replace(",", "").strip()))
            for threshold, bucket in (
                (200000, "more_than_200k"),
                (180000, "more_than_180k"),
                (160000, "more_than_160k"),
                (140000, "more_than_140k"),
                (120000, "more_than_120k"),
                (100000, "more_than_100k"),
                (80000, "more_than_80k"),
                (60000, "more_than_60k"),
                (40000, "more_than_40k"),
            ):
                if num >= threshold:
                    return bucket
        except (TypeError, ValueError):
            pass
    return ""


def parse_greenhouse_url(url: str) -> Dict[str, Any]:
    """Parses a https://my.greenhouse.io/jobs/search?... URL into config fields."""
    if not url or not isinstance(url, str):
        return {}
    parsed = urllib.parse.urlparse(url.strip())
    pairs = urllib.parse.parse_qsl(parsed.query, keep_blank_values=False)

    out: Dict[str, Any] = {
        "workTypes": [],
        "employmentTypes": [],
    }
    for key, val in pairs:
        if key == "query":
            out["role"] = val.strip()
        elif key == "location":
            out["location"] = val.strip()
        elif key == "date_posted":
            dp = normalize_date_posted(val)
            if dp:
                out["datePosted"] = dp
        elif key == "salary":
            sb = normalize_salary_bucket(val)
            if sb:
                out["salaryBucket"] = sb
        elif key in ("work_type[]", "work_type"):
            wt = WORK_TYPE_ALIASES.get(val.strip().lower(), val.strip().lower())
            if wt in WORK_TYPE_OPTIONS and wt not in out["workTypes"]:
                out["workTypes"].append(wt)
        elif key in ("employment_type[]", "employment_type"):
            et = EMPLOYMENT_TYPE_ALIASES.get(val.strip().lower(), val.strip().lower())
            if et in EMPLOYMENT_TYPE_OPTIONS and et not in out["employmentTypes"]:
                out["employmentTypes"].append(et)
    return out


def build_search_url(config: Dict[str, Any], page: int = 1) -> str:
    """
    Builds a MyGreenhouse search URL from customUrl (preserving multi-value array
    params such as work_type[] / employment_type[]) or structured config fields.
    """
    custom_url = str(config.get("customUrl") or "").strip()
    if custom_url:
        parsed = urllib.parse.urlparse(custom_url)
        if not parsed.scheme:
            parsed = urllib.parse.urlparse(f"https://{custom_url}")
        pairs = [
            (k, v)
            for k, v in urllib.parse.parse_qsl(parsed.query, keep_blank_values=False)
            if k not in ("page", "search_after")
        ]
        if page > 1:
            pairs.append(("page", str(page)))
        query = urllib.parse.urlencode(pairs, doseq=True)
        path = parsed.path or "/jobs/search"
        scheme = parsed.scheme or "https"
        netloc = parsed.netloc or "my.greenhouse.io"
        return urllib.parse.urlunparse((scheme, netloc, path, "", query, ""))

    pairs: List[tuple] = []
    role = str(config.get("role") or "").strip()
    if role:
        pairs.append(("query", role))

    location = str(config.get("location") or "").strip()
    if location:
        pairs.append(("location", location))

    date_posted = normalize_date_posted(config.get("datePosted"))
    if date_posted:
        pairs.append(("date_posted", date_posted))

    salary_bucket = normalize_salary_bucket(config.get("salaryBucket"), config.get("salaryMin"))
    if salary_bucket:
        pairs.append(("salary", salary_bucket))

    work_types = _normalize_list(
        config.get("workTypes") or config.get("workMode"),
        WORK_TYPE_ALIASES,
        WORK_TYPE_OPTIONS,
    )
    for wt in work_types:
        pairs.append(("work_type[]", wt))

    emp_types = _normalize_list(
        config.get("employmentTypes") or config.get("jobTypes"),
        EMPLOYMENT_TYPE_ALIASES,
        EMPLOYMENT_TYPE_OPTIONS,
    )
    for et in emp_types:
        pairs.append(("employment_type[]", et))

    if page > 1:
        pairs.append(("page", str(page)))

    query = urllib.parse.urlencode(pairs, doseq=True)
    return f"{MY_GREENHOUSE_SEARCH_URL}?{query}" if query else MY_GREENHOUSE_SEARCH_URL


def html_to_clean_text(raw_html: str) -> str:
    """Converts Greenhouse HTML/escaped-HTML job content into clean plain text."""
    if not raw_html:
        return ""
    unescaped = html_lib.unescape(str(raw_html))
    soup = BeautifulSoup(unescaped, "html.parser")
    for br in soup.find_all("br"):
        br.replace_with("\n")
    for li in soup.find_all("li"):
        li.insert(0, "\n- ")
    for block in soup.find_all(["p", "div", "ul", "ol", "h1", "h2", "h3", "h4", "section"]):
        block.append("\n")
    text = soup.get_text()
    lines = [re.sub(r"[ \t\xa0]+", " ", ln).strip() for ln in text.splitlines()]
    cleaned = "\n".join(lines)
    return re.sub(r"\n{3,}", "\n\n", cleaned).strip()


def format_locations(locations: Any, work_type: Any = "", fallback: str = "Remote") -> str:
    names: List[str] = []
    if isinstance(locations, list):
        for loc in locations:
            if isinstance(loc, dict):
                n = str(loc.get("name") or loc.get("displayName") or loc.get("city") or "").strip()
            else:
                n = str(loc or "").strip()
            if n and n not in names:
                names.append(n)
    elif isinstance(locations, str) and locations.strip():
        names.append(locations.strip())

    loc_str = ", ".join(names)
    wt = str(work_type or "").replace("_", " ").strip()
    if loc_str and wt and wt.lower() not in loc_str.lower():
        return f"{loc_str} ({wt})"
    return loc_str or wt or fallback or "Remote"


def format_pay_ranges(pay_ranges: Any, pay_range_string: str = "") -> str:
    if pay_range_string and str(pay_range_string).strip():
        return str(pay_range_string).strip()
    if not isinstance(pay_ranges, list) or not pay_ranges:
        return ""
    parts: List[str] = []
    for pr in pay_ranges:
        if not isinstance(pr, dict):
            continue
        title = str(pr.get("title") or "").strip()
        mn = pr.get("min") or pr.get("minCents")
        mx = pr.get("max") or pr.get("maxCents")
        cur = str(pr.get("currencyType") or pr.get("currency") or "").strip()
        if mn or mx:
            span = f"{mn or ''} - {mx or ''}".strip(" -")
            if cur and cur not in span:
                span = f"{cur} {span}".strip()
            parts.append(f"{title}: {span}".strip(": ") if title else span)
    return " | ".join(parts)


def extract_inertia_page_from_html(html_content: str) -> Optional[Dict[str, Any]]:
    """Extracts Inertia's JSON payload from `<div id="app" data-page="...">`."""
    if not html_content:
        return None
    soup = BeautifulSoup(html_content, "html.parser")
    app_div = soup.find("div", id="app")
    if app_div and app_div.get("data-page"):
        try:
            return json.loads(app_div["data-page"])
        except (TypeError, ValueError):
            pass
    m = re.search(r'data-page=(["\'])(.*?)\1', html_content, re.DOTALL)
    if m:
        try:
            return json.loads(html_lib.unescape(m.group(2)))
        except (TypeError, ValueError):
            pass
    return None


def detect_greenhouse_logout(page_data: Optional[Dict[str, Any]], url: str = "") -> Optional[str]:
    """
    Returns an auth-required error message when MyGreenhouse redirected to /users/sign_in
    or rendered the login Inertia component; otherwise None.
    """
    low_url = (url or "").lower()
    if "/users/sign_in" in low_url:
        return "MyGreenhouse redirected to /users/sign_in. Log in to my.greenhouse.io in the scraper Chrome browser."
    if isinstance(page_data, dict):
        comp = str(page_data.get("component") or "").lower()
        page_url = str(page_data.get("url") or "").lower()
        if comp == "login" or "/users/sign_in" in page_url:
            return "MyGreenhouse shows a login wall (/users/sign_in). Log in to my.greenhouse.io in the scraper Chrome browser."
    return None


def extract_xhr_response_json(network_output: str) -> Optional[Dict[str, Any]]:
    """Parses the `response_body={...}` JSON line returned by `browser-act network request <id>`."""
    if not network_output:
        return None
    for line in network_output.splitlines():
        if line.startswith("response_body="):
            raw_json = line[len("response_body="):].strip()
            try:
                data = json.loads(raw_json)
                if isinstance(data, dict):
                    return data
            except (TypeError, ValueError):
                return None
    return None


def extract_cards_from_dom_html(html_content: str) -> List[Dict[str, Any]]:
    """
    Fallback DOM parser for rendered `[data-provides="search-result"]` cards when
    `jobPosts` wasn't captured via Inertia XHR.
    """
    if not html_content:
        return []
    soup = BeautifulSoup(html_content, "html.parser")
    cards = soup.find_all(attrs={"data-provides": "search-result"})
    results: List[Dict[str, Any]] = []
    for card in cards:
        if card.get("data-loading") == "true":
            continue
        link = card.find("a", href=True)
        href = link["href"].strip() if link else ""
        title_el = card.find("h4") or (link.find(["h3", "h4"]) if link else None)
        title = title_el.get_text(" ", strip=True) if title_el else ""
        if not title:
            continue
        comp_el = card.find("p", class_=re.compile(r"\bbody\b"))
        company = comp_el.get_text(" ", strip=True) if comp_el else ""

        tags = [t.get_text(" ", strip=True) for t in card.select(".tag-text") if t.get_text(strip=True)]
        work_type = ""
        locations: List[str] = []
        for tag in tags:
            low = tag.lower()
            if low in ("remote", "hybrid", "in-person", "in person", "on-site"):
                work_type = low.replace("-", "_").replace(" ", "_")
            elif not re.match(r"^\$|^[€£₹]", tag):
                locations.append(tag)

        # Infer urlToken & id from /jobs/<urlToken>/<id>
        m = re.search(r"/jobs/([^/?#]+)/(\d+)", href)
        url_token = m.group(1) if m else ""
        job_id = m.group(2) if m else re.sub(r"[^a-zA-Z0-9]+", "_", href).strip("_")

        results.append({
            "id": job_id or f"gh_dom_{len(results) + 1}",
            "title": title,
            "companyName": company,
            "locations": locations,
            "workType": work_type,
            "firstPublished": "",
            "viewJobPath": href if href.startswith("/jobs/") else "",
            "publicUrl": urllib.parse.urljoin(MY_GREENHOUSE_BASE, href) if href.startswith("/") else href,
            "urlToken": url_token,
            "payRanges": None,
        })
    return results


def parse_job_posts_from_page(page_data: Dict[str, Any]) -> tuple[List[Dict[str, Any]], bool]:
    """Extracts `(jobPosts, moreResultsAvailable)` from an Inertia page payload."""
    props = page_data.get("props") if isinstance(page_data, dict) else {}
    if not isinstance(props, dict):
        return [], False
    posts = props.get("jobPosts")
    if not isinstance(posts, list):
        posts = []
    more = bool(props.get("moreResultsAvailable"))
    return posts, more


def compose_job_description(modal_payload: Optional[Dict[str, Any]], post: Dict[str, Any]) -> tuple[str, str]:
    """
    Extracts `(description, pay_range_string)` from a modal `X-Modal-Request` JSON payload
    (`{jobPost: {...}}`) or a `boards-api` JSON object (`{content: ...}`).
    """
    jp = modal_payload.get("jobPost") if isinstance(modal_payload, dict) and isinstance(modal_payload.get("jobPost"), dict) else modal_payload
    if not isinstance(jp, dict):
        return "", ""

    sections: List[str] = []
    for key in ("introduction", "content", "conclusion"):
        raw_val = jp.get(key)
        if raw_val:
            txt = html_to_clean_text(str(raw_val))
            if txt:
                sections.append(txt)

    if not sections and jp.get("description"):
        txt = html_to_clean_text(str(jp.get("description")))
        if txt:
            sections.append(txt)

    pay_str = str(jp.get("pay_range_string") or "").strip()
    return "\n\n".join(sections).strip(), pay_str


class GreenhouseProvider(BaseScraperProvider):
    provider_id = "greenhouse"
    name = "MyGreenhouse"
    description = "Multi-company job search via my.greenhouse.io inside an authenticated browser session"

    def __init__(self):
        self._browser_act_path = get_browser_act_path()
        self._session_open = False
        self._last_load = 0.0

    def _cmd(self, args: List[str], timeout: int = BROWSER_CMD_TIMEOUT):
        return run_cmd([self._browser_act_path] + args, timeout=timeout, label="Greenhouse Provider")

    @staticmethod
    def _out(res) -> str:
        return ((res.stdout or "") + " " + (res.stderr or "")).strip()

    def _throttle(self, gap: float = 2.0):
        wait = gap - (time.time() - self._last_load)
        if wait > 0:
            time.sleep(wait)
        self._last_load = time.time()

    def _find_browser_id(self) -> Optional[str]:
        res = self._cmd(["browser", "list"], timeout=30)
        out = res.stdout or ""
        if res.returncode == 0 and out:
            chrome_match = re.search(r"id=(chrome_local_[a-zA-Z0-9_]+)", out)
            if chrome_match:
                return chrome_match.group(1)
            any_match = re.search(r"id=([a-zA-Z0-9_]+)", out)
            if any_match:
                return any_match.group(1)
        return None

    def _open_session(self) -> None:
        self._browser_act_path = get_browser_act_path()
        if not self._browser_act_path or not (os.path.exists(self._browser_act_path) or shutil.which(self._browser_act_path)):
            raise ScraperError("greenhouse", f"browser-act CLI not found at '{self._browser_act_path}'.")
        browser_id = self._find_browser_id()
        if not browser_id:
            raise ScraperError(
                "greenhouse",
                "No browser-act Chrome profile found. Create one in browser-act and sign in to my.greenhouse.io.",
            )
        self._cmd(["session", "close", SESSION_ID], timeout=30)
        res = self._cmd(["browser", "open", browser_id, BLANK_URL, "--session", SESSION_ID, "--headed"])
        if res.returncode != 0:
            raise ScraperError("greenhouse", f"Could not open Chrome session: {self._out(res)[:220]}")
        self._session_open = True

    def _close_session(self) -> None:
        if self._session_open:
            self._cmd(["session", "close", SESSION_ID], timeout=30)
            self._session_open = False

    def _fetch_deferred_inertia_xhr(self, url: str, page_data: Optional[Dict[str, Any]]) -> Optional[Dict[str, Any]]:
        """
        MyGreenhouse renders `jobPosts` as an Inertia <Deferred> prop. Request the partial JSON
        directly via same-origin XHR inside the signed-in browser using the page's version/component.
        """
        parsed = urllib.parse.urlparse(url)
        rel_url = parsed.path + (f"?{parsed.query}" if parsed.query else "")
        version = str((page_data or {}).get("version") or "").strip()
        component = str((page_data or {}).get("component") or "jobs").strip()

        js = (
            f"(()=>{{try{{var x=new XMLHttpRequest();x.open('GET',{json.dumps(rel_url)},false);"
            f"x.setRequestHeader('X-Inertia','true');"
            f"x.setRequestHeader('X-Requested-With','XMLHttpRequest');"
            f"x.setRequestHeader('X-Inertia-Partial-Component',{json.dumps(component)});"
            f"x.setRequestHeader('X-Inertia-Partial-Data','browsing,page,moreResultsAvailable,jobPosts');"
            f"if({json.dumps(version)})x.setRequestHeader('X-Inertia-Version',{json.dumps(version)});"
            f"var m=document.querySelector('meta[name=\"csrf-token\"]');"
            f"if(m)x.setRequestHeader('X-CSRF-TOKEN',m.getAttribute('content')||'');"
            f"x.setRequestHeader('Accept','text/html, application/xhtml+xml');"
            f"x.send(null);"
            f"return x.status===200?x.responseText:'';}}catch(e){{return '';}}}})()"
        )
        res = self._cmd(["--session", SESSION_ID, "eval", js], timeout=30)
        raw = (res.stdout or "").strip()
        if not raw:
            return None
        try:
            data = json.loads(raw)
            if isinstance(data, str):
                data = json.loads(data)
            return data if isinstance(data, dict) else None
        except (TypeError, ValueError):
            return None

    def _capture_inertia_from_network(self) -> Optional[Dict[str, Any]]:
        """Reads the `/jobs/search` XHR response JSON directly from browser-act network history."""
        reqs = self._cmd(
            ["--session", SESSION_ID, "network", "requests", "--filter", "/jobs/search", "--type", "xhr"],
            timeout=25,
        )
        if reqs.returncode != 0 or not (reqs.stdout or "").strip():
            return None
        candidates: List[str] = []
        for line in reqs.stdout.splitlines():
            parts = line.split(",", 6)
            if len(parts) >= 6 and parts[1].strip() == "GET" and parts[2].strip() == "200":
                candidates.append(parts[0].strip())
        for req_id in reversed(candidates):
            detail = self._cmd(["--session", SESSION_ID, "network", "request", req_id], timeout=25)
            if detail.returncode == 0:
                parsed = extract_xhr_response_json(detail.stdout or "")
                if parsed and isinstance(parsed.get("props"), dict):
                    return parsed
        return None

    def _load_search_page(self, url: str) -> Dict[str, Any]:
        """Navigates to `url` and extracts `jobPosts` from Inertia initial/deferred XHR or DOM."""
        self._throttle(2.0)
        nav = self._cmd(["--session", SESSION_ID, "navigate", url], timeout=90)
        if nav.returncode != 0:
            out = self._out(nav)
            if "230301" in out or "no active session" in out.lower():
                raise ScraperError("greenhouse", f"Browser session disconnected while loading {url}")
            print(f"[Greenhouse Provider] Warning on navigate: {out[:200]}", flush=True)

        self._cmd(["--session", SESSION_ID, "wait", "stable", "--timeout", "30000"], timeout=45)
        self._cmd(
            ["--session", SESSION_ID, "wait", "selector", "--selector", "[data-provides='search-result']", "--timeout", "10000"],
            timeout=20,
        )

        ev = self._cmd(
            [
                "--session",
                SESSION_ID,
                "eval",
                "(()=>{const el=document.getElementById('app');return JSON.stringify({url:location.href,page:el?el.getAttribute('data-page'):null});})()",
            ],
            timeout=30,
        )
        current_url = url
        page_data: Optional[Dict[str, Any]] = None
        html_content = ""

        if ev.returncode == 0 and (ev.stdout or "").strip():
            raw_out = ev.stdout.strip()
            try:
                envelope = json.loads(raw_out)
                if isinstance(envelope, str):
                    envelope = json.loads(envelope)
                if isinstance(envelope, dict):
                    current_url = str(envelope.get("url") or url)
                    raw_page = envelope.get("page")
                    if isinstance(raw_page, str) and raw_page.strip():
                        page_data = json.loads(raw_page)
                    elif isinstance(raw_page, dict):
                        page_data = raw_page
            except (TypeError, ValueError):
                pass

        if page_data is None:
            html_res = self._cmd(["--session", SESSION_ID, "get", "html"], timeout=45)
            html_content = html_res.stdout or ""
            page_data = extract_inertia_page_from_html(html_content)

        auth_msg = detect_greenhouse_logout(page_data, current_url)
        if auth_msg:
            raise ScraperAuthError("greenhouse", auth_msg)

        # Initial #app[data-page] omits `jobPosts` when MyGreenhouse loads it as an Inertia <Deferred> prop.
        existing_posts, _ = parse_job_posts_from_page(page_data or {})
        if not existing_posts:
            deferred = self._fetch_deferred_inertia_xhr(current_url or url, page_data)
            d_posts, _ = parse_job_posts_from_page(deferred or {})
            if d_posts:
                return deferred  # type: ignore[return-value]

            net_data = self._capture_inertia_from_network()
            n_posts, _ = parse_job_posts_from_page(net_data or {})
            if n_posts:
                return net_data  # type: ignore[return-value]

            if not html_content:
                html_res = self._cmd(["--session", SESSION_ID, "get", "html"], timeout=45)
                html_content = html_res.stdout or ""
            dom_posts = extract_cards_from_dom_html(html_content)
            if dom_posts:
                return {
                    "component": (page_data or {}).get("component") or "jobs",
                    "props": {
                        "jobPosts": dom_posts,
                        "moreResultsAvailable": len(dom_posts) >= 12,
                    },
                }

        if not isinstance(page_data, dict):
            raise ScraperError(
                "greenhouse",
                f"Could not extract Inertia page payload from MyGreenhouse at {current_url}.",
            )
        return page_data

    def _fetch_modal_detail(self, view_job_path: str) -> Optional[Dict[str, Any]]:
        """Fetches job modal JSON inside the authenticated browser session (`X-Modal-Request: true`)."""
        if not view_job_path:
            return None
        path_only = view_job_path
        if view_job_path.startswith("http"):
            parsed = urllib.parse.urlparse(view_job_path)
            path_only = parsed.path + (f"?{parsed.query}" if parsed.query else "")
        if not path_only.startswith("/"):
            return None

        js = (
            f"(() => {{ try {{ var xhr = new XMLHttpRequest(); "
            f"xhr.open('GET', {json.dumps(path_only)}, false); "
            f"xhr.setRequestHeader('X-Modal-Request', 'true'); "
            f"xhr.setRequestHeader('Accept', 'application/json'); "
            f"xhr.send(null); "
            f"return xhr.status === 200 ? xhr.responseText : ''; "
            f"}} catch (e) {{ return ''; }} }})()"
        )
        res = self._cmd(["--session", SESSION_ID, "eval", js], timeout=25)
        raw = (res.stdout or "").strip()
        if not raw:
            return None
        try:
            data = json.loads(raw)
            if isinstance(data, str):
                data = json.loads(data)
            return data if isinstance(data, dict) else None
        except (TypeError, ValueError):
            return None

    def _fetch_boards_api_detail(self, url_token: str, job_id: str) -> Optional[Dict[str, Any]]:
        """Fallback fetch via Greenhouse's public Job Board API (`boards-api.greenhouse.io`)."""
        if not url_token or not job_id:
            return None
        api_url = f"{BOARDS_API_BASE}/{urllib.parse.quote(url_token)}/jobs/{urllib.parse.quote(str(job_id))}?content=true"
        try:
            req = urllib.request.Request(api_url, headers={"User-Agent": DEFAULT_UA, "Accept": "application/json"})
            with urllib.request.urlopen(req, timeout=12) as resp:
                data = json.loads(resp.read().decode("utf-8", errors="replace"))
                return data if isinstance(data, dict) else None
        except Exception:
            return None

    def _load_blacklisted_companies(self) -> set:
        try:
            db = get_db()
            if db is not None:
                docs = db["blacklisted_companies"].find({}, {"normalized_company": 1})
                return {d["normalized_company"] for d in docs if d.get("normalized_company")}
        except Exception:
            pass
        return set()

    def scrape(self, config: Dict[str, Any], max_jobs: int = 25) -> List[Dict[str, Any]]:
        base_url = build_search_url(config, page=1)
        print(f"[Greenhouse Provider] Base Search URL: {base_url}", flush=True)
        print(
            f"[Greenhouse Provider] Target: max {max_jobs} jobs | Role: '{config.get('role') or 'from customUrl'}'",
            flush=True,
        )

        self._open_session()
        try:
            return self._scrape_pages(config, max_jobs)
        finally:
            self._close_session()

    def _scrape_pages(self, config: Dict[str, Any], max_jobs: int) -> List[Dict[str, Any]]:
        blacklisted = self._load_blacklisted_companies()
        all_jobs: List[Dict[str, Any]] = []
        seen_ids = set()
        seen_refs = set()
        page = 1
        max_pages = max(1, min(15, (max_jobs + 14) // 15 + 1))

        while page <= max_pages and len(all_jobs) < max_jobs:
            page_url = build_search_url(config, page=page)
            print(f"[Greenhouse Provider] Loading page {page}: {page_url}", flush=True)
            page_data = self._load_search_page(page_url)
            posts, more_available = parse_job_posts_from_page(page_data)

            if not posts:
                print(f"[Greenhouse Provider] No job posts on page {page}; stopping pagination.", flush=True)
                break

            page_added = 0
            for post in posts:
                if len(all_jobs) >= max_jobs:
                    break
                if not isinstance(post, dict):
                    continue

                raw_id = str(post.get("id") or "").strip()
                title = str(post.get("title") or "").strip()
                if not title:
                    continue

                company_raw = post.get("companyName") or post.get("company_name")
                company = str(company_raw).strip() if company_raw else ""
                if not company:
                    company = None

                if company and normalize_company_name(company) in blacklisted:
                    print(f"  -> [Blacklisted] Skipping '{title}' at '{company}'", flush=True)
                    continue

                view_path = str(post.get("viewJobPath") or "").strip()
                public_url = str(post.get("publicUrl") or "").strip()
                ref_url = public_url or (urllib.parse.urljoin(MY_GREENHOUSE_BASE, view_path) if view_path else page_url)

                if raw_id and raw_id in seen_ids:
                    continue
                if ref_url in seen_refs:
                    continue
                if raw_id:
                    seen_ids.add(raw_id)
                seen_refs.add(ref_url)

                loc_str = format_locations(
                    post.get("locations"),
                    post.get("workType") or post.get("work_type") or "",
                    fallback=str(config.get("location") or "Remote"),
                )
                first_pub = post.get("firstPublished") or post.get("first_published") or ""
                date_posted = to_iso_date(first_pub)

                desc = ""
                modal_pay = ""
                modal_data = self._fetch_modal_detail(view_path)
                if modal_data:
                    desc, modal_pay = compose_job_description(modal_data, post)
                    jp = modal_data.get("jobPost") if isinstance(modal_data.get("jobPost"), dict) else {}
                    if jp.get("public_url"):
                        ref_url = str(jp["public_url"]).strip()

                url_token = str(post.get("urlToken") or "").strip()
                if not desc and url_token and raw_id:
                    api_data = self._fetch_boards_api_detail(url_token, raw_id)
                    if api_data:
                        desc, _ = compose_job_description(api_data, post)

                salary_str = format_pay_ranges(post.get("payRanges"), modal_pay)
                if not desc:
                    summary_parts = [f"MyGreenhouse Job: {title} at {company or 'Unknown Company'}."]
                    if loc_str:
                        summary_parts.append(f"Location: {loc_str}")
                    if salary_str:
                        summary_parts.append(f"Salary: {salary_str}")
                    summary_parts.append(f"URL: {ref_url}")
                    desc = "\n".join(summary_parts)

                job_record: Dict[str, Any] = {
                    "JobId": raw_id or f"gh_{len(all_jobs) + 1}",
                    "Title": title,
                    "Company": company,
                    "Location": loc_str,
                    "ContactEmail": "",
                    "ReferenceURL": ref_url,
                    "Description": desc,
                    "DatePosted": date_posted,
                    "DatePostedRaw": str(first_pub),
                    "Source": "greenhouse",
                }
                if salary_str:
                    job_record["Salary"] = salary_str

                all_jobs.append(job_record)
                page_added += 1
                print(f"  -> [Greenhouse] Scraped: {title} at {company or 'Unknown'}", flush=True)

            print(f"[Greenhouse Provider] Page {page} yielded {page_added} jobs.", flush=True)
            if not more_available or page_added == 0:
                break
            page += 1

        print(f"[Greenhouse Provider] Extraction finished. Total jobs: {len(all_jobs)}", flush=True)
        return all_jobs
