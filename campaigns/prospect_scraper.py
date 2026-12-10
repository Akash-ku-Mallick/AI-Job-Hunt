"""ReactIn-inspired LinkedIn Prospect Signal Scraper & Enrichment Pipeline.

Signal sources ("SmartLists"):
  - people_search: LinkedIn faceted People Search URLs (e.g. geoUrn + keywords)
  - post_engagers: LinkedIn posts or hiring content search results (post author, excerpt, commenters/reactors)
  - hiring_companies: Cross-references active jobs in MongoDB `jobs` -> finds HR/Hiring Managers at hiring companies

Uses authenticated `browser-act` (`linkedin-session`), detects auth walls via `scraper_engine.base.detect_linkedin_logout`,
deduplicates contacts by normalized LinkedIn URL into `hr_contacts`, runs `hr_finder` company domain + email verification,
computes `intentTemperature` (hot/medium/cold), `icpScore` (0-100), and editable `aiHook`, and optionally auto-enrolls
qualified prospects into a selected campaign respecting daily caps.
"""
import argparse
import json
import logging
import os
import random
import re
import shutil
import subprocess
import sys
import time
import urllib.parse
from datetime import datetime, timedelta, timezone

from bs4 import BeautifulSoup
from bson import ObjectId

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
if ROOT not in sys.path:
    sys.path.insert(0, ROOT)

from hr_finder import contacts as C  # noqa: E402
from hr_finder import domains as hr_domains  # noqa: E402
from hr_finder import verify as hr_verify  # noqa: E402
from scraper_engine.base import ScraperAuthError, ScraperError, detect_linkedin_logout  # noqa: E402

from . import engine, enrich as company_enrich, prospect_ai as pai  # noqa: E402
from .store import CAMPAIGNS, PROSPECT_SOURCES, PROSPECT_SOURCE_RUNS, ensure_indexes, get_db, now, to_oid  # noqa: E402

log = logging.getLogger("campaigns.prospects")

SESSION_ID = "linkedin-session"
BROWSER_TIMEOUT_SEC = 90
LINKEDIN_PROFILE_RE = re.compile(r"https?://(?:[a-z]{2,3}\.)?linkedin\.com/in/([A-Za-z0-9\-_%]+)", re.I)
HIRING_TEXT_RE = re.compile(r"#hiring\b|\bactively\s+hiring\b|\bwe['’]?re\s+hiring\b|\bis\s+hiring\b", re.I)
PRONOUN_RE = re.compile(r"\s*\((?:he|she|they|him|her|them)[^)]*\)\s*", re.I)
AT_SPLIT_RE = re.compile(r"\s+(?:at|@)\s+", re.I)
CONNECT_UI_RE = re.compile(
    r"^(?:connect|follow|message|pending|view profile|see open roles|is hiring|hiring|open to work|verified|1st|2nd|3rd\+?|\d+(?:st|nd|rd|th)(?:\s+degree\s+connection)?|•\s*\d+(?:st|nd|rd|th)|mutual connection.*)$",
    re.I,
)
MUTUAL_LINE_RE = re.compile(r"\b(?:is|are)\s+a?\s*mutual\s+connection\b|\b\d+\s+other\s+mutual\s+connections?\b", re.I)
TENURE_TAIL_RE = re.compile(r"\s+(?:since|from)\s+(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec|[a-z]+|\d{4})\b.*$|,.*$", re.I)


def normalize_linkedin_url(url):
    if not url:
        return ""
    u = str(url).strip()
    if u.startswith("/in/"):
        u = "https://www.linkedin.com" + u
    m = LINKEDIN_PROFILE_RE.search(u)
    if not m:
        return ""
    slug = m.group(1).strip("/")
    return f"https://www.linkedin.com/in/{slug}/" if slug else ""


def split_person_name(raw_name):
    cleaned = PRONOUN_RE.sub(" ", raw_name or "")
    cleaned = re.split(r"[|•·–—]", cleaned)[0]
    cleaned = re.sub(r"[\U00010000-\U0010ffff]", "", cleaned)  # strip supplementary plane emojis
    cleaned = re.sub(r"[^A-Za-zÀ-ÿ.'\-\s]", " ", cleaned)
    cleaned = re.sub(r"\s+", " ", cleaned).strip(" .,-")
    if not cleaned:
        return "HR", "Recruiter"
    parts = cleaned.split(" ")
    if len(parts) == 1:
        return parts[0], ""
    return parts[0], " ".join(parts[1:3])


def extract_title_and_company(headline, secondary_text=""):
    """Extract (job_title, company_name) from LinkedIn headline + optional 'Current: X at Y' line."""
    title = re.sub(r"\s+", " ", (headline or "").strip())
    company = ""

    # Check "Current: Role at Company" first if headline doesn't carry `at Company`
    sec = re.sub(r"\s+", " ", (secondary_text or "").strip())
    sec_clean = re.sub(r"^(?:Current|Past)\s*:\s*", "", sec, flags=re.I).strip()

    for candidate in (title, sec_clean):
        if not candidate:
            continue
        m = AT_SPLIT_RE.split(candidate, maxsplit=1)
        if len(m) == 2 and m[0].strip() and m[1].strip():
            cand_title = m[0].strip(" |•·,-")
            comp_raw = re.split(r"[|•·]|\s+[-–—]\s+", m[1].strip())[0]
            cand_comp = TENURE_TAIL_RE.sub("", comp_raw).strip(" ,.-")
            if cand_comp and len(cand_comp) <= 80:
                if candidate == title or not title:
                    title = cand_title
                company = cand_comp
                break

    title = re.split(r"[|•]", title)[0].strip(" ,.-")[:140]
    return title, company[:100]


def _card_containers_for_people(soup):
    selectors = [
        "div[role='list'] > div[role='listitem']",
        "div[role='listitem']",
        "li.reusable-search__result-container",
        "div[data-chameleon-result-urn]",
        "div[data-view-name='search-entity-result-universal-template']",
    ]
    for sel in selectors:
        found = [el for el in soup.select(sel) if el.find("a", href=re.compile(r"/in/"))]
        if found:
            return found

    # Resilient fallback: find profile links and walk up to their compact list/card container
    seen_boxes = set()
    containers = []
    for a in soup.find_all("a", href=re.compile(r"linkedin\.com/in/|/in/")):
        box = a.find_parent(["li", "article"]) or a.find_parent("div")
        for _ in range(3):
            if box and box.parent and box.parent.name in ("div", "li") and len(box.find_all("a", href=re.compile(r"/in/"))) <= 1:
                if len(box.get_text(" ", strip=True)) < 40:
                    box = box.parent
                    continue
            break
        if box and id(box) not in seen_boxes:
            seen_boxes.add(id(box))
            containers.append(box)
    return containers


def _extract_primary_link_and_name(card):
    """Finds the main person `/in/` URL and shortest clean name inside one result card (ignoring mutual connections)."""
    links = card.find_all("a", href=re.compile(r"/in/"))
    if not links:
        return "", ""

    primary_url = ""
    candidates_for_primary = []
    for a in links:
        norm = normalize_linkedin_url(a.get("href", ""))
        if not norm:
            continue
        own_txt = a.get_text(" ", strip=True)
        parent_txt = a.parent.get_text(" ", strip=True) if (a.parent and a.parent is not card and len(a.parent.find_all("a", href=re.compile(r"/in/"))) <= 1) else ""
        if not primary_url and (MUTUAL_LINE_RE.search(own_txt) or (parent_txt and MUTUAL_LINE_RE.search(parent_txt))):
            continue
        if not primary_url:
            primary_url = norm
        if norm != primary_url:
            continue

        # Collect candidate text from non-empty spans OR whole anchor text
        for candidate_src in (
            [sp.get_text(" ", strip=True) for sp in a.find_all("span", attrs={"aria-hidden": "true"})]
            + [a.get_text(" ", strip=True)]
            + [(a.get("aria-label") or "").strip()]
        ):
            txt = (candidate_src or "").strip()
            txt = re.sub(r"^View\s+(.+?)'s\s+profile.*$", r"\1", txt, flags=re.I).strip()
            txt = re.split(r"\s*•\s*(?:1st|2nd|3rd\+?)\b", txt)[0].strip()
            txt = re.sub(r"\s+", " ", txt)
            if txt and not CONNECT_UI_RE.match(txt) and not MUTUAL_LINE_RE.search(txt):
                candidates_for_primary.append(txt)

    if not primary_url:
        return "", ""

    name_text = min(candidates_for_primary, key=len) if candidates_for_primary else ""
    if name_text:
        # Handle visually-hidden + visible double name inside same string: "Jane Doe Jane Doe"
        words = name_text.split()
        if len(words) >= 2 and len(words) % 2 == 0 and words[: len(words) // 2] == words[len(words) // 2 :]:
            name_text = " ".join(words[: len(words) // 2])
    return primary_url, name_text


def parse_people_search_html(html):
    """Extracts normalized prospect dicts from a LinkedIn People Search HTML snapshot."""
    if not html:
        return []
    soup = BeautifulSoup(html, "html.parser")
    results = []
    seen_urls = set()

    for card in _card_containers_for_people(soup):
        url, name_text = _extract_primary_link_and_name(card)
        if not url or url in seen_urls:
            continue

        if not name_text:
            title_el = card.select_one(".entity-result__title-text a span[aria-hidden='true'], .entity-result__title-text")
            if title_el:
                name_text = title_el.get_text(" ", strip=True)

        if not name_text or "LinkedIn Member" in name_text:
            continue

        headline_el = card.select_one(".entity-result__primary-subtitle, .t-14.t-black.t-normal")
        sec_el = card.select_one(".entity-result__summary, .entity-result__summary--2-lines")
        loc_el = card.select_one(".entity-result__secondary-subtitle, .t-14.t-normal:not(.t-black)")

        headline = headline_el.get_text(" ", strip=True) if headline_el else ""
        secondary = sec_el.get_text(" ", strip=True) if sec_el else ""
        location = loc_el.get_text(" ", strip=True) if loc_el else ""

        # Heuristic fallback for 2026 obfuscated LinkedIn CSS classes (div[role="listitem"])
        if not headline:
            raw_lines = [
                re.sub(r"\s+", " ", ln).strip()
                for ln in card.get_text("\n").splitlines()
                if ln.strip()
            ]
            filtered = []
            for ln in raw_lines:
                if ln == name_text or CONNECT_UI_RE.match(ln) or MUTUAL_LINE_RE.search(ln):
                    continue
                if "LinkedIn Member" in ln or len(ln) <= 2:
                    continue
                if ln.startswith(name_text + " ") and "•" in ln:
                    continue
                # Skip names of mutual connections before mutual line
                if not filtered or filtered[-1] != ln:
                    filtered.append(ln)

            # Drop mutual connection person names and profile header duplicates / badge lines
            cleaned_lines = []
            low_name = name_text.lower()
            for ln in raw_lines:
                low_ln = ln.lower()
                if MUTUAL_LINE_RE.search(ln) or "mutual connection" in low_ln:
                    if cleaned_lines and len(cleaned_lines[-1].split()) <= 4 and "@" not in cleaned_lines[-1]:
                        cleaned_lines.pop()
                    continue
                if low_ln == low_name or CONNECT_UI_RE.match(ln) or "LinkedIn Member" in ln or len(ln) <= 2:
                    continue
                if low_ln.startswith(low_name) and ("•" in ln or "degree connection" in low_ln):
                    continue
                if low_ln in ("is hiring", "see open roles") or low_ln.startswith("see open roles"):
                    continue
                if not cleaned_lines or cleaned_lines[-1] != ln:
                    cleaned_lines.append(ln)

            if cleaned_lines:
                headline = cleaned_lines[0]
            if len(cleaned_lines) >= 2 and not location:
                location = cleaned_lines[1]
            if len(cleaned_lines) >= 3 and not secondary:
                secondary = " ".join(cleaned_lines[2:5])

        first, last = split_person_name(name_text)
        job_title, company_name = extract_title_and_company(headline, secondary)
        card_text = card.get_text(" ", strip=True)
        hiring_badge = bool(
            HIRING_TEXT_RE.search(card_text)
            or card.select_one("[aria-label*='hiring' i], img[alt*='hiring' i]")
        )

        seen_urls.add(url)
        results.append({
            "firstName": first,
            "lastName": last,
            "job_title": job_title,
            "company_name": company_name,
            "location": location[:140],
            "linkedinUrl": url,
            "hiringBadge": hiring_badge,
            "headline": headline[:240],
        })

    return results


def parse_post_engagers_html(html, source_url=""):
    """Extracts hiring post authors + commenters/engagers + post excerpt from a LinkedIn post/feed snapshot."""
    if not html:
        return []
    soup = BeautifulSoup(html, "html.parser")
    results = []
    seen_urls = set()

    post_blocks = soup.select("div.feed-shared-update-v2, article.main-feed-activity-card, main")
    if not post_blocks:
        post_blocks = [soup]

    for block in post_blocks:
        text_el = block.select_one(
            ".feed-shared-update-v2__description, .update-components-text, .attributed-text-segment-list__content"
        )
        post_excerpt = re.sub(r"\s+", " ", text_el.get_text(" ", strip=True)).strip()[:240] if text_el else ""

        # 1. Post author
        author_link = block.select_one(
            ".update-components-actor__container a[href*='/in/'], a.update-components-actor__meta-link[href*='/in/']"
        )
        if author_link:
            norm = normalize_linkedin_url(author_link.get("href", ""))
            if norm and norm not in seen_urls:
                name_el = block.select_one(".update-components-actor__title span[aria-hidden='true'], .update-components-actor__name")
                desc_el = block.select_one(".update-components-actor__description")
                raw_name = (name_el.get_text(" ", strip=True) if name_el else author_link.get_text(" ", strip=True)).strip()
                headline = desc_el.get_text(" ", strip=True) if desc_el else ""
                if raw_name and "LinkedIn Member" not in raw_name:
                    first, last = split_person_name(raw_name)
                    title, company = extract_title_and_company(headline)
                    seen_urls.add(norm)
                    results.append({
                        "firstName": first,
                        "lastName": last,
                        "job_title": title,
                        "company_name": company,
                        "location": "",
                        "linkedinUrl": norm,
                        "hiringBadge": bool(HIRING_TEXT_RE.search(post_excerpt or headline)),
                        "engagementType": "post_author",
                        "postExcerpt": post_excerpt,
                        "postUrl": source_url,
                    })

        # 2. Commenters / Engagers on the post
        comments = block.select("article.comments-comment-item, div.comments-comment-entity, div[data-view-name*='comment']")
        for cm in comments:
            link = cm.select_one("a[href*='/in/']")
            if not link:
                continue
            norm = normalize_linkedin_url(link.get("href", ""))
            if not norm or norm in seen_urls:
                continue
            name_el = cm.select_one(".comments-post-meta__name-text span[aria-hidden='true'], .comments-post-meta__name-text")
            sub_el = cm.select_one(".comments-post-meta__headline")
            body_el = cm.select_one(".comments-comment-item__main-content, .comments-comment-entity__content")
            raw_name = (name_el.get_text(" ", strip=True) if name_el else link.get_text(" ", strip=True)).strip()
            headline = sub_el.get_text(" ", strip=True) if sub_el else ""
            comment_txt = re.sub(r"\s+", " ", body_el.get_text(" ", strip=True)).strip()[:180] if body_el else post_excerpt
            if not raw_name or "LinkedIn Member" in raw_name:
                continue
            first, last = split_person_name(raw_name)
            title, company = extract_title_and_company(headline)
            seen_urls.add(norm)
            results.append({
                "firstName": first,
                "lastName": last,
                "job_title": title,
                "company_name": company,
                "location": "",
                "linkedinUrl": norm,
                "hiringBadge": bool(HIRING_TEXT_RE.search(comment_txt or headline)),
                "engagementType": "commenter",
                "postExcerpt": comment_txt or post_excerpt,
                "postUrl": source_url,
            })

    return results


# --- browser-act runner --------------------------------------------------------------------------------

def _browser_act_bin():
    env_path = os.environ.get("BROWSER_ACT_PATH")
    if env_path and (os.path.exists(env_path) or shutil.which(env_path)):
        return env_path
    if hasattr(sys, "prefix") and sys.prefix:
        for rel in (("Scripts", "browser-act.exe"), ("bin", "browser-act")):
            cand = os.path.join(sys.prefix, *rel)
            if os.path.exists(cand):
                return cand
    found = shutil.which("browser-act") or shutil.which("browser-act.exe")
    if found:
        return found
    home = os.path.expanduser("~")
    for cand in (
        os.path.join(home, ".local", "bin", "browser-act.exe"),
        os.path.join(home, ".local", "bin", "browser-act"),
        os.path.join(home, "AppData", "Roaming", "npm", "browser-act.cmd"),
        os.path.join(home, "AppData", "Roaming", "npm", "browser-act.exe"),
    ):
        if os.path.exists(cand):
            return cand
    return "browser-act"


def _run_browser_cmd(args, timeout=BROWSER_TIMEOUT_SEC):
    cmd = [_browser_act_bin()] + args
    try:
        return subprocess.run(cmd, capture_output=True, text=True, encoding="utf-8", timeout=timeout)
    except subprocess.TimeoutExpired:
        return subprocess.CompletedProcess(args=cmd, returncode=124, stdout="", stderr="browser-act timed out")
    except FileNotFoundError:
        return subprocess.CompletedProcess(args=cmd, returncode=1, stdout="", stderr="browser-act executable not found")


def _sync_browser_act_handshake():
    """Syncs local .agents/skills/browser-act handshake if browser-act reports [BLOCKING]."""
    res = _run_browser_cmd(["get-skills", "main"], timeout=30)
    if res.stdout and ("---" in res.stdout or "name: browser-act" in res.stdout):
        skill_dir = os.path.join(ROOT, ".agents", "skills", "browser-act")
        os.makedirs(skill_dir, exist_ok=True)
        with open(os.path.join(skill_dir, "SKILL.md"), "w", encoding="utf-8") as f:
            f.write(res.stdout)
        _run_browser_cmd(["get-skills", "core", "--skill-version", "2.0.2"], timeout=30)


def _get_browser_id():
    res = _run_browser_cmd(["browser", "list"], timeout=20)
    out = (res.stdout or "") + " " + (res.stderr or "")
    if "[BLOCKING]" in out:
        _sync_browser_act_handshake()
        res = _run_browser_cmd(["browser", "list"], timeout=20)
        out = res.stdout or ""
    if res.returncode == 0 and res.stdout:
        m = re.search(r"id=(chrome_local_[a-zA-Z0-9_]+)", res.stdout) or re.search(r"id=([a-zA-Z0-9_]+)", res.stdout)
        if m:
            return m.group(1), res.stdout.strip()
    create_res = _run_browser_cmd(
        ["browser", "create", "--type", "chrome", "--name", "linkedin-scraper", "--desc", "LinkedIn Scraper", "--objective", "Prospect Scraping"],
        timeout=30,
    )
    m = re.search(r"id=([a-zA-Z0-9_]+)", create_res.stdout or "")
    if m:
        return m.group(1), (create_res.stdout or "").strip()
    return None, (create_res.stderr or create_res.stdout or out).strip()


def check_linkedin_session():
    """Check whether `browser-act` binary is installed, browser profile exists, and `linkedin-session` is open."""
    bin_path = _browser_act_bin()
    available = os.path.exists(bin_path) or shutil.which(bin_path) is not None
    if not available:
        return {"browserActInstalled": False, "sessionActive": False, "sessionId": SESSION_ID, "raw": ""}
    b_res = _run_browser_cmd(["browser", "list"], timeout=15)
    s_res = _run_browser_cmd(["session", "list"], timeout=15)
    browsers_out = b_res.stdout or ""
    sessions_out = s_res.stdout or ""
    has_browser = "id=" in browsers_out
    session_open = SESSION_ID in sessions_out
    return {
        "browserActInstalled": True,
        "sessionActive": session_open or has_browser,
        "sessionOpen": session_open,
        "hasBrowser": has_browser,
        "sessionId": SESSION_ID,
        "raw": f"browsers: {browsers_out.strip()} | sessions: {sessions_out.strip()}"[:400],
    }


def _with_page_param(url, page_num):
    parsed = urllib.parse.urlparse(url)
    qs = urllib.parse.parse_qs(parsed.query, keep_blank_values=True)
    qs["page"] = [str(page_num)]
    new_query = urllib.parse.urlencode(qs, doseq=True)
    return urllib.parse.urlunparse(parsed._replace(query=new_query))


def _ensure_browser_navigated(url):
    nav_res = _run_browser_cmd(["--session", SESSION_ID, "navigate", url])
    nav_err = ((nav_res.stdout or "") + " " + (nav_res.stderr or "")).strip()
    if nav_res.returncode != 0 or "230301" in nav_err or "no active session" in nav_err.lower():
        if "[BLOCKING]" in nav_err:
            _sync_browser_act_handshake()
        browser_id, b_detail = _get_browser_id()
        if not browser_id:
            raise ScraperError("linkedin", f"No browser-act Chrome instance found: {b_detail[:220]}")
        _run_browser_cmd(["session", "close", SESSION_ID], timeout=20)
        open_res = _run_browser_cmd(["browser", "open", browser_id, url, "--session", SESSION_ID, "--headed"], timeout=45)
        if open_res.returncode != 0:
            open_detail = ((open_res.stdout or "") + " " + (open_res.stderr or "")).strip()[:260]
            raise ScraperError("linkedin", f"Could not open browser-act session '{SESSION_ID}': {open_detail}")

    _run_browser_cmd(["--session", SESSION_ID, "wait", "stable", "--timeout", "15000"], timeout=30)
    url_res = _run_browser_cmd(["--session", SESSION_ID, "eval", "window.location.href"], timeout=20)
    curr_url = (url_res.stdout or url).strip()
    if any(w in curr_url.lower() for w in ("/uas/login", "authwall", "checkpoint", "login-submit", "signup")):
        html_res = _run_browser_cmd(["--session", SESSION_ID, "get", "html"], timeout=25)
        return html_res.stdout or "", curr_url

    # Scroll cleanly with `eval` (supported by browser-act) to trigger lazy hydration of LinkedIn result cards
    for frac in (0.45, 0.85, 1.0):
        _run_browser_cmd(
            ["--session", SESSION_ID, "eval", f"window.scrollTo(0, document.body.scrollHeight * {frac})"],
            timeout=20,
        )
        time.sleep(1.1)

    _run_browser_cmd(
        ["--session", SESSION_ID, "wait", "selector", "--selector", "a[href*='/in/']", "--timeout", "8000"],
        timeout=20,
    )
    html_res = _run_browser_cmd(["--session", SESSION_ID, "get", "html"], timeout=30)
    html = html_res.stdout or ""
    if len(html.strip()) < 200:
        detail = ((html_res.stderr or "") + " " + nav_err).strip()[:240]
        raise ScraperError("linkedin", f"Empty page HTML returned from browser-act session '{SESSION_ID}'. {detail}".strip())
    return html, curr_url


def _expand_post_engagers_dom():
    """Clicks 'Load more comments' / 'Show previous comments' buttons once or twice so post_engagers gets deeper threads."""
    click_js = (
        "(function(){"
        "var clicked=0;"
        "var btns=Array.from(document.querySelectorAll('button,a'));"
        "for(var i=0;i<btns.length;i++){"
        "var t=(btns[i].innerText||'').toLowerCase().trim();"
        "if(/load more comments|show previous comments|see more comments|view more comments/.test(t)){"
        "btns[i].click(); clicked++; if(clicked>=2) break;"
        "}"
        "}"
        "return clicked;"
        "})()"
    )
    for _ in range(2):
        res = _run_browser_cmd(["--session", SESSION_ID, "eval", click_js], timeout=15)
        if not (res.stdout or "").strip().isdigit() or int((res.stdout or "0").strip()) == 0:
            break
        time.sleep(1.5)
    html_res = _run_browser_cmd(["--session", SESSION_ID, "get", "html"], timeout=30)
    return html_res.stdout or ""


def _daily_scrape_used(db, user_id):
    since = now() - timedelta(hours=24)
    runs = db[PROSPECT_SOURCE_RUNS].find(
        {"userId": to_oid(user_id), "startedAt": {"$gte": since}},
        {"scraped": 1},
    )
    return sum(int(r.get("scraped") or 0) for r in runs)


def _hiring_company_urls(db, user_id, max_companies=5):
    """Build targeted LinkedIn People Search URLs from non-deleted active jobs at companies missing verified HRs."""
    uid = to_oid(user_id)
    flt = {"isDeleted": {"$ne": True}, "Company": {"$nin": ["", None]}}
    if uid is not None:
        flt = {"$and": [flt, {"$or": [{"userId": uid}, {"userId": {"$exists": False}}, {"userId": None}]}]}
    jobs = list(db["jobs"].find(flt, {"Company": 1, "Title": 1}).sort("updated_at", -1).limit(80))
    urls = []
    seen_comp = set()
    for j in jobs:
        comp = (j.get("Company") or "").strip()
        key = pai.normalize_company(comp)
        if not key or key in seen_comp:
            continue
        seen_comp.add(key)
        # Skip if we already have >= 2 verified HR contacts at this company
        verified_cnt = db["hr_contacts"].count_documents({
            "company_name": {"$regex": re.escape(comp), "$options": "i"},
            "verificationStatus": "deliverable",
        })
        if verified_cnt >= 2:
            continue
        q = urllib.parse.quote(f"human resources OR talent acquisition {comp}")
        urls.append((comp, f"https://www.linkedin.com/search/results/people/?keywords={q}&origin=GLOBAL_SEARCH_HEADER"))
        if len(urls) >= max_companies:
            break
    return urls


def scrape_linkedin_source(db, user_id, source, emit=None):
    """Runs browser-act against LinkedIn with anti-ban caps, authwall detection, and live events."""
    stype = source.get("sourceType") or "people_search"
    url = (source.get("url") or "").strip()
    max_pages = max(1, min(10, int(source.get("maxPagesPerRun") or 2)))
    max_profiles = max(1, min(60, int(source.get("maxProfilesPerRun") or 25)))
    daily_cap = max(5, min(150, int(source.get("dailyProfileCap") or 40)))

    used_today = _daily_scrape_used(db, user_id)
    remaining_budget = max(0, daily_cap - used_today)
    if remaining_budget == 0:
        return [], {"pagesScanned": 0, "capReached": True, "note": f"Daily scrape safety cap reached ({daily_cap}/24h)"}
    budget = min(max_profiles, remaining_budget)

    collected = []
    seen = set()
    pages_scanned = 0

    if stype == "post_engagers":
        if not url:
            raise ValueError("LinkedIn post or feed URL is required for post_engagers source")
        if emit:
            emit("scraping", "scrape_start", workerId="scraper-linkedin", provider="linkedin", message="Opening LinkedIn post / engagers feed")
        html, cur_url = _ensure_browser_navigated(url)
        pages_scanned += 1
        auth_err = detect_linkedin_logout(html, cur_url)
        if not auth_err:
            expanded = _expand_post_engagers_dom()
            if len(expanded.strip()) >= 200:
                html = expanded
        rows = parse_post_engagers_html(html, url)
        if auth_err and not rows:
            if emit:
                emit("scraping", "auth_required", workerId="scraper-linkedin", provider="linkedin", message=auth_err)
            raise ScraperAuthError("linkedin", auth_err)
        for row in rows:
            if row["linkedinUrl"] not in seen:
                seen.add(row["linkedinUrl"])
                collected.append(row)
                if emit:
                    emit("scraping", "scrape_progress", workerId="scraper-linkedin", provider="linkedin",
                         title=f"{row['firstName']} {row['lastName']}".strip(), company=row.get("company_name") or "")
                if len(collected) >= budget:
                    break
        if emit:
            emit("scraping", "scrape_done", workerId="scraper-linkedin", provider="linkedin", count=len(collected))
        return collected, {"pagesScanned": pages_scanned, "capReached": len(collected) >= budget}

    start_page = 1
    if stype == "hiring_companies":
        target_urls = [(None, u) for _, u in _hiring_company_urls(db, user_id, max_companies=max_pages)]
    else:
        if not url:
            raise ValueError("LinkedIn people search URL is required")
        try:
            start_page = max(1, min(25, int(source.get("nextPageCursor") or 1)))
        except Exception:
            start_page = 1
        target_urls = [(p, _with_page_param(url, p)) for p in range(start_page, start_page + max_pages)]

    if emit:
        page_note = f" (starting page {start_page})" if stype == "people_search" and start_page > 1 else ""
        emit("scraping", "scrape_start", workerId="scraper-linkedin", provider="linkedin", message=f"Scanning up to {len(target_urls)} LinkedIn search page(s){page_note}")

    last_page_num = start_page
    hit_empty_end = False
    for p_idx, (page_num, page_url) in enumerate(target_urls, start=1):
        if len(collected) >= budget:
            break
        if page_num is not None:
            last_page_num = page_num
        html, cur_url = _ensure_browser_navigated(page_url)
        pages_scanned += 1
        rows = parse_people_search_html(html)
        auth_err = detect_linkedin_logout(html, cur_url)
        if auth_err and not rows:
            if emit:
                emit("scraping", "auth_required", workerId="scraper-linkedin", provider="linkedin", message=auth_err)
            raise ScraperAuthError("linkedin", auth_err)
        if not rows:
            hit_empty_end = True
            break
        added_this_page = 0
        for row in rows:
            if row["linkedinUrl"] not in seen:
                seen.add(row["linkedinUrl"])
                collected.append(row)
                added_this_page += 1
                if emit:
                    emit("scraping", "scrape_progress", workerId="scraper-linkedin", provider="linkedin",
                         title=f"{row['firstName']} {row['lastName']}".strip(), company=row.get("company_name") or "")
                if len(collected) >= budget:
                    break
        if added_this_page == 0 or len(collected) >= budget or p_idx >= len(target_urls):
            if added_this_page == 0:
                hit_empty_end = True
                break
        else:
            time.sleep(random.uniform(2.5, 4.5))

    meta = {"pagesScanned": pages_scanned, "capReached": used_today + len(collected) >= daily_cap}
    if stype == "people_search":
        next_cursor = 1 if (hit_empty_end or last_page_num >= 25) else (last_page_num + 1)
        meta["nextPageCursor"] = next_cursor
        meta["startPage"] = start_page

    if emit:
        emit("scraping", "scrape_done", workerId="scraper-linkedin", provider="linkedin", count=len(collected))
    return collected, meta


# --- Ingestion + Waterfall Enrichment ------------------------------------------------------------------

def _discover_and_verify_email(db, doc, verify_budget_left):
    """Attempt hr_finder domain lookup + email generation + verification on one contact."""
    existing_email = next((e for e in C.doc_emails(doc) if C.label_for(doc, e) == "verified"), None)
    if existing_email:
        return "verified", 0

    first = (doc.get("firstName") or "").strip()
    last = (doc.get("lastName") or "").strip()
    company = (doc.get("company_name") or "").strip()
    if not first or not company or not C.has_real_name(doc):
        return C.label_for(doc) or "untested", 0

    # 1. Domain from existing contacts, website, or hr_finder.domains
    domain = C.host_of(doc.get("company_website") or "")
    if not domain:
        same_comp = list(db["hr_contacts"].find(
            {"company_name": {"$regex": f"^{re.escape(company)}$", "$options": "i"}},
            {"company_website": 1, "proEmail": 1, "emails": 1, "firstName": 1, "lastName": 1, "verifiedAt": 1,
             "verificationStatus": 1, "emailLabel": 1, "isCatchAll": 1, "smtpStatus": 1, "contactSource": 1},
        ).limit(20))
        domain, _, trusted = C.fast_domain(company, pai.normalize_company(company), same_comp)
        if not domain or not trusted:
            dom, _, _ = hr_domains.resolve(company, context=[doc.get("location") or ""])
            domain = dom or domain

    if not domain:
        return None, 0

    patterns_docs = list(db["hr_contacts"].find(
        {"proEmail": {"$regex": f"@{re.escape(domain)}$", "$options": "i"}},
        {"firstName": 1, "lastName": 1, "proEmail": 1, "emails": 1, "verifiedAt": 1, "verificationStatus": 1,
         "emailLabel": 1, "isCatchAll": 1, "smtpStatus": 1, "contactSource": 1},
    ).limit(25))
    patterns = C.learn_patterns(patterns_docs, domain)
    cands = C.candidate_emails(first, last, domain, patterns=patterns, limit=4)
    if not cands:
        return None, 0

    if verify_budget_left <= 0:
        guess = cands[0]
        db["hr_contacts"].update_one(
            {"_id": doc["_id"]},
            {"$set": {
                "company_website": doc.get("company_website") or f"https://{domain}",
                "proEmail": doc.get("proEmail") or guess,
                "emailLabel": doc.get("emailLabel") or "untested",
                "updated_at": now(),
            }},
        )
        return doc.get("emailLabel") or "untested", 0

    best, _attempts = hr_verify.verify_candidates(cands, db=db, persist=True)
    email = (best.get("email") or cands[0]).lower()
    label = best.get("label") or "untested"
    v_status = best.get("verificationStatus") or ("deliverable" if label == "verified" else ("catch_all" if best.get("isCatchAll") else "unknown"))

    db["hr_contacts"].update_one(
        {"_id": doc["_id"]},
        {"$set": {
            "company_website": doc.get("company_website") or f"https://{domain}",
            "proEmail": email,
            "verifiedEmail": email,
            "verificationStatus": v_status,
            "isCatchAll": bool(best.get("isCatchAll")),
            "emailLabel": label,
            "smtpStatus": (best.get("smtpStatus") or "")[:300],
            "verifiedAt": now(),
            "contactSource": "linkedin_prospect_scraper",
            "updated_at": now(),
        },
        "$addToSet": {"emails": {
            "email": email,
            "validationStatus": v_status,
            "isCatchAll": bool(best.get("isCatchAll")),
            "label": label,
            "isPrimary": True,
        }}},
    )
    return label, 1


def ingest_and_enrich(db, user_id, source, raw_prospects, run_enrich=True, verify_limit=15, use_ai=True, emit=None):
    """Deduplicates into `hr_contacts`, enriches emails & companies, scores intent & hooks, and auto-enrolls."""
    uid = to_oid(user_id)
    user = db["users"].find_one({"_id": uid}) or {}
    source_id = source.get("_id")
    list_name = (source.get("name") or "LinkedIn Signal").strip()
    t = now()

    inserted = 0
    updated = 0
    contact_ids = []
    docs_for_ai = []
    emails_verified_now = 0
    verify_budget = int(verify_limit)

    if emit:
        emit("tier1", "tier1_done", workerId="tier1-clerk", count=len(raw_prospects), message=f"Matched {len(raw_prospects)} unique LinkedIn profiles")
        emit("tier2", "tier2_start", count=len(raw_prospects), meta={"workers": 3})

    for idx_r, raw in enumerate(raw_prospects):
        ln_url = normalize_linkedin_url(raw.get("linkedinUrl") or "")
        if not ln_url:
            continue
        w_id = f"llm-{(idx_r % 3) + 1}"
        full_name = f"{raw.get('firstName') or 'HR'} {raw.get('lastName') or ''}".strip()
        if emit:
            emit("tier2", "tier2_eval_start", workerId=w_id, title=full_name, company=raw.get("company_name") or "")

        existing = db["hr_contacts"].find_one({"linkedinUrl": ln_url})
        open_jobs = pai.evaluate_company_hiring_signals(db, raw.get("company_name") or "", uid)
        sigs = pai.build_intent_signals(raw, source=source, open_jobs=open_jobs)

        base_fields = {
            "firstName": raw.get("firstName") or "HR",
            "lastName": raw.get("lastName") or "",
            "job_title": raw.get("job_title") or "",
            "company_name": raw.get("company_name") or "",
            "location": raw.get("location") or "",
            "linkedinUrl": ln_url,
            "prospectList": list_name,
            "sourceId": source_id,
            "sourceType": source.get("sourceType") or "people_search",
            "hiringBadge": bool(raw.get("hiringBadge") or (existing or {}).get("hiringBadge")),
            "openJobsMatched": [j["title"] for j in open_jobs] or ((existing or {}).get("openJobsMatched") or []),
            "signalUpdatedAt": t,
            "updated_at": t,
        }

        if existing:
            merged_sigs = list(existing.get("intentSignals") or [])
            seen_s = {(s.get("kind"), s.get("label")) for s in merged_sigs if isinstance(s, dict)}
            for s in sigs:
                if (s.get("kind"), s.get("label")) not in seen_s:
                    merged_sigs.append(s)
                    seen_s.add((s.get("kind"), s.get("label")))
            base_fields["intentSignals"] = merged_sigs
            # Preserve richer existing fields when raw is empty
            for k in ("job_title", "company_name", "location"):
                if not base_fields[k] and existing.get(k):
                    base_fields[k] = existing[k]
            db["hr_contacts"].update_one({"_id": existing["_id"]}, {"$set": base_fields})
            cid = existing["_id"]
            doc = db["hr_contacts"].find_one({"_id": cid})
            updated += 1
        else:
            base_fields["intentSignals"] = sigs
            base_fields["addedBy"] = {"userId": uid, "source": "linkedin_prospect_scraper"}
            base_fields["created_at"] = t
            cid = db["hr_contacts"].insert_one(base_fields).inserted_id
            doc = db["hr_contacts"].find_one({"_id": cid})
            inserted += 1

        if run_enrich and doc:
            label, used_v = _discover_and_verify_email(db, doc, verify_budget)
            verify_budget -= used_v
            if label == "verified" and used_v:
                emails_verified_now += 1
            doc = db["hr_contacts"].find_one({"_id": cid}) or doc

        best_label = next((C.label_for(doc, e) for e in C.doc_emails(doc) if C.label_for(doc, e) != "invalid"), None)
        temp, icp = pai.score_intent_and_icp(doc, signals=doc.get("intentSignals"), open_jobs=open_jobs, email_label=best_label)
        doc["intentTemperature"] = temp
        doc["icpScore"] = icp
        doc["_openJobs"] = open_jobs
        if emit:
            emit(
                "tier2",
                "tier2_qualified" if temp in ("hot", "medium") else "tier2_skipped",
                workerId=w_id,
                title=full_name,
                company=raw.get("company_name") or "",
                score=icp,
            )
        docs_for_ai.append(doc)
        contact_ids.append(cid)

    # Enrich companies (size/industry) once cleanly using campaigns.enrich
    if run_enrich and docs_for_ai:
        comp_names = list({d.get("company_name") for d in docs_for_ai if d.get("company_name")})
        if comp_names:
            try:
                company_enrich.enrich(db, comp_names, limit=25)
            except Exception as exc:  # noqa: BLE001
                log.warning("Company enrichment skipped: %s", exc)

    # AI Hook generation (preserving user-edited hooks!)
    to_write_hooks = [d for d in docs_for_ai if not d.get("aiHookEdited")]
    pai.generate_ai_hooks_batch(to_write_hooks, user=user, use_ai=use_ai)

    hot_count = medium_count = cold_count = 0
    for d in docs_for_ai:
        temp = d.get("intentTemperature") or "cold"
        if temp == "hot":
            hot_count += 1
        elif temp == "medium":
            medium_count += 1
        else:
            cold_count += 1
        upd = {
            "intentTemperature": temp,
            "icpScore": int(d.get("icpScore") or 0),
        }
        if not d.get("aiHookEdited") and d.get("aiHook"):
            upd["aiHook"] = d["aiHook"]
        db["hr_contacts"].update_one({"_id": d["_id"]}, {"$set": upd})

    if emit:
        emit("sync", "db_sync", workerId="sync-coord", count=inserted, meta={"inserted": inserted, "updated": updated})

    enrolled_count = 0
    auto_camp_id = source.get("autoEnrollCampaignId")
    if auto_camp_id and contact_ids:
        min_temp = (source.get("autoEnrollMinTemp") or "medium").lower()
        min_rank = pai.TEMP_ORDER.get(min_temp, 1)
        qualified_ids = [
            d["_id"] for d in docs_for_ai
            if pai.TEMP_ORDER.get(d.get("intentTemperature"), 1) >= min_rank
        ]
        if qualified_ids:
            try:
                camp = db[CAMPAIGNS].find_one({"_id": to_oid(auto_camp_id), "userId": uid})
                if camp and camp.get("status") in ("active", "paused", "draft"):
                    if emit:
                        emit("auto_apply", "auto_apply_start", workerId="auto-apply", count=len(qualified_ids))
                    res = engine.enroll(db, uid, auto_camp_id, qualified_ids)
                    enrolled_count = int(res.get("enrolled") or 0)
                    if emit and enrolled_count > 0:
                        emit("auto_apply", "auto_apply_done", workerId="auto-apply", count=enrolled_count, message=f"Enrolled {enrolled_count} into {camp.get('name')}")
            except Exception as exc:  # noqa: BLE001
                log.warning("Auto-enroll failed: %s", exc)

    return {
        "scraped": len(raw_prospects),
        "inserted": inserted,
        "updated": updated,
        "emailsVerified": emails_verified_now,
        "hot": hot_count,
        "medium": medium_count,
        "cold": cold_count,
        "enrolled": enrolled_count,
        "contactIds": [str(x) for x in contact_ids],
    }


def _make_emitter(db, run_id):
    seq_state = {"seq": 0}

    def emit(stage, action, **fields):
        seq_state["seq"] += 1
        ev = {
            "ts": round(time.time(), 3),
            "seq": seq_state["seq"],
            "stage": stage,
            "action": action,
            **{k: v for k, v in fields.items() if v is not None},
        }
        line = fields.get("message") or f"[{stage}] {action} {fields.get('title') or ''} {fields.get('company') or ''}".strip()
        db[PROSPECT_SOURCE_RUNS].update_one(
            {"_id": run_id},
            {
                "$set": {"stage": stage, "updatedAt": now()},
                "$push": {
                    "events": {"$each": [ev], "$slice": -200},
                    "logLines": {"$each": [line], "$slice": -100},
                },
            },
        )
    return emit


def next_run_for_interval(interval, base=None):
    """Compute next scheduled run timestamp for daily/weekly SmartList intervals."""
    base = base or now()
    if interval == "daily":
        return base + timedelta(hours=24)
    if interval == "weekly":
        return base + timedelta(days=7)
    return None


def run_due_scheduled_sources(db, now_dt=None):
    """Runs at most one due scheduled SmartList source if no LinkedIn session run is active."""
    if db is None:
        return None
    if db[PROSPECT_SOURCE_RUNS].find_one({"status": "running"}):
        return None
    t = now_dt or now()
    due = db[PROSPECT_SOURCES].find_one(
        {
            "status": "active",
            "scheduleInterval": {"$in": ["daily", "weekly"]},
            "$or": [{"nextRunAt": {"$lte": t}}, {"nextRunAt": None}, {"nextRunAt": {"$exists": False}}],
        },
        sort=[("nextRunAt", 1), ("lastRunAt", 1)],
    )
    if not due:
        return None
    return run_source(db, due["userId"], due["_id"], use_ai=True)


def run_source(db, user_id, source_id, use_ai=True, run_id=None):
    try:
        import groq_client
        groq_client.set_active_user(user_id)
    except Exception:
        pass
    uid, sid = to_oid(user_id), to_oid(source_id)
    source = db[PROSPECT_SOURCES].find_one({"_id": sid, "userId": uid})
    if not source:
        return {"success": False, "error": "Prospect source not found"}

    started = now()
    if run_id is not None:
        rid = to_oid(run_id)
        db[PROSPECT_SOURCE_RUNS].update_one(
            {"_id": rid},
            {"$set": {"pid": os.getpid(), "status": "running", "stage": "init", "updatedAt": started}},
        )
    else:
        rid = db[PROSPECT_SOURCE_RUNS].insert_one({
            "userId": uid,
            "sourceId": sid,
            "sourceName": source.get("name"),
            "sourceType": source.get("sourceType"),
            "status": "running",
            "stage": "init",
            "pid": os.getpid(),
            "events": [],
            "logLines": [],
            "startedAt": started,
            "updatedAt": started,
        }).inserted_id

    emit = _make_emitter(db, rid)
    emit("init", "started", workerId="collector-bot", message=f"Booting SmartList: {source.get('name')}", meta={"sources": ["linkedin"], "autoApply": bool(source.get("autoEnrollCampaignId")), "workers": 3})

    raw_verify_limit = source.get("verifyPerRunLimit")
    verify_limit = int(raw_verify_limit) if raw_verify_limit is not None else int(source.get("maxProfilesPerRun") or 25)
    next_sched = next_run_for_interval(source.get("scheduleInterval"))

    try:
        raw, meta = scrape_linkedin_source(db, uid, source, emit=emit)
        stats = ingest_and_enrich(
            db,
            uid,
            source,
            raw,
            run_enrich=source.get("autoEnrich", True),
            verify_limit=verify_limit,
            use_ai=use_ai,
            emit=emit,
        )
        finished = now()
        next_sched = next_run_for_interval(source.get("scheduleInterval"), finished)
        emit("complete", "finished", workerId="sync-coord", message=f"Finished: {stats['scraped']} scraped, {stats['hot']} Hot, {stats['emailsVerified']} verified")
        db[PROSPECT_SOURCE_RUNS].update_one(
            {"_id": rid},
            {"$set": {**stats, **meta, "status": "completed", "stage": "complete", "finishedAt": finished, "updatedAt": finished}},
        )
        src_set = {"lastRunAt": finished, "lastError": None, "nextRunAt": next_sched, "updatedAt": finished}
        if "nextPageCursor" in meta:
            src_set["nextPageCursor"] = meta["nextPageCursor"]
        db[PROSPECT_SOURCES].update_one(
            {"_id": sid},
            {
                "$set": src_set,
                "$inc": {
                    "stats.totalScraped": stats["scraped"],
                    "stats.totalInserted": stats["inserted"],
                    "stats.totalVerified": stats["emailsVerified"],
                    "stats.totalHot": stats["hot"],
                    "stats.totalEnrolled": stats["enrolled"],
                    "stats.runs": 1,
                },
            },
        )
        return {"success": True, "runId": str(rid), **meta, **stats}
    except ScraperAuthError as auth_exc:
        finished = now()
        err_msg = str(auth_exc)
        emit("failed", "finished", workerId="scraper-linkedin", message=err_msg[:200])
        db[PROSPECT_SOURCE_RUNS].update_one(
            {"_id": rid},
            {"$set": {"status": "auth_required", "stage": "failed", "error": err_msg[:400], "finishedAt": finished, "updatedAt": finished}},
        )
        db[PROSPECT_SOURCES].update_one(
            {"_id": sid},
            {"$set": {"lastRunAt": finished, "lastError": err_msg[:400], "nextRunAt": next_sched, "updatedAt": finished}},
        )
        return {"success": False, "runId": str(rid), "authRequired": True, "error": err_msg}
    except Exception as exc:  # noqa: BLE001
        finished = now()
        err_msg = f"{type(exc).__name__}: {exc}"
        emit("failed", "finished", workerId="scraper-linkedin", message=err_msg[:200])
        db[PROSPECT_SOURCE_RUNS].update_one(
            {"_id": rid},
            {"$set": {"status": "failed", "stage": "failed", "error": err_msg[:400], "finishedAt": finished, "updatedAt": finished}},
        )
        db[PROSPECT_SOURCES].update_one(
            {"_id": sid},
            {"$set": {"lastRunAt": finished, "lastError": err_msg[:400], "nextRunAt": next_sched, "updatedAt": finished}},
        )
        return {"success": False, "runId": str(rid), "error": err_msg}


def main(argv=None):
    if hasattr(sys.stdout, "reconfigure"):
        try:
            sys.stdout.reconfigure(encoding="utf-8")
        except Exception:
            pass
    logging.basicConfig(level=logging.INFO, stream=sys.stderr)
    ap = argparse.ArgumentParser(prog="campaigns.prospect_scraper")
    ap.add_argument("command", choices=["run-source", "session-status", "enrich-one"])
    ap.add_argument("--user-id")
    ap.add_argument("--source-id")
    ap.add_argument("--run-id")
    ap.add_argument("--contact-id")
    ap.add_argument("--no-ai", action="store_true")
    args = ap.parse_args(argv)

    if args.command == "session-status":
        print(json.dumps({"success": True, **check_linkedin_session()}, default=str))
        return 0

    db = get_db()
    if db is None:
        print(json.dumps({"success": False, "error": "Database unavailable"}))
        return 1
    ensure_indexes(db)

    if args.command == "run-source":
        if not args.user_id or not args.source_id:
            print(json.dumps({"success": False, "error": "--user-id and --source-id are required"}))
            return 1
        res = run_source(db, args.user_id, args.source_id, use_ai=not args.no_ai, run_id=args.run_id)
        print(json.dumps(res, default=str))
        return 0

    if args.command == "enrich-one":
        uid = to_oid(args.user_id)
        cid = to_oid(args.contact_id)
        doc = db["hr_contacts"].find_one({"_id": cid})
        if not doc:
            print(json.dumps({"success": False, "error": "Prospect not found"}))
            return 1
        label, _ = _discover_and_verify_email(db, doc, verify_budget_left=1)
        doc = db["hr_contacts"].find_one({"_id": cid})
        open_jobs = pai.evaluate_company_hiring_signals(db, doc.get("company_name") or "", uid)
        sigs = pai.build_intent_signals(doc, open_jobs=open_jobs)
        temp, icp = pai.score_intent_and_icp(doc, signals=sigs, open_jobs=open_jobs, email_label=label)
        doc["intentSignals"] = sigs
        doc["intentTemperature"] = temp
        doc["icpScore"] = icp
        doc["_openJobs"] = open_jobs
        if not doc.get("aiHookEdited"):
            user = db["users"].find_one({"_id": uid}) or {}
            pai.generate_ai_hooks_batch([doc], user=user, use_ai=not args.no_ai)
        upd = {
            "intentSignals": sigs,
            "intentTemperature": temp,
            "icpScore": icp,
            "openJobsMatched": [j["title"] for j in open_jobs],
            "signalUpdatedAt": now(),
        }
        if not doc.get("aiHookEdited") and doc.get("aiHook"):
            upd["aiHook"] = doc["aiHook"]
        db["hr_contacts"].update_one({"_id": cid}, {"$set": upd})
        print(json.dumps({"success": True, "emailLabel": label, "intentTemperature": temp, "icpScore": icp, "aiHook": upd.get("aiHook") or doc.get("aiHook")}, default=str))
        return 0


if __name__ == "__main__":
    sys.exit(main())
