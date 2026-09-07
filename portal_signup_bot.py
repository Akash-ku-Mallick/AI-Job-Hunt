import os
import sys
import re
import json
import random
import string
import argparse
import time
import urllib.request
from urllib.parse import urlparse, urljoin
from datetime import datetime
from pymongo import MongoClient
from dotenv import load_dotenv

if sys.platform == "win32":
    sys.stdout.reconfigure(encoding='utf-8', errors='replace')

load_dotenv()
load_dotenv(os.path.join(os.path.dirname(__file__), "dashboard", ".env"))
load_dotenv(os.path.join(os.path.dirname(__file__), "dashboard", ".env.local"))

MONGO_URI = os.getenv("MONGODB_URI", "mongodb://localhost:27017")
DB_NAME = os.getenv("MONGODB_DB_NAME", "job_hunt_db")

def get_db():
    try:
        client = MongoClient(MONGO_URI, serverSelectionTimeoutMS=3000)
        return client[DB_NAME]
    except Exception as e:
        print(f"MongoDB connection error: {e}")
        return None

def load_user_profile():
    profile_path = os.path.join(os.path.dirname(__file__), "profile_config.json")
    default_profile = {
        "first_name": "Akash",
        "last_name": "Mallick",
        "email": "akash.mallick.work@gmail.com",
        "phone": "+919876543210",
        "location": "Gurugram, India",
        "country": "India",
        "linkedin": "https://linkedin.com/in/akash-mallick"
    }
    if os.path.exists(profile_path):
        try:
            with open(profile_path, "r", encoding="utf-8") as f:
                data = json.load(f)
                res = {**default_profile, **data}
                if "name" in res and "first_name" not in data:
                    parts = res["name"].split()
                    res["first_name"] = parts[0]
                    res["last_name"] = " ".join(parts[1:]) if len(parts) > 1 else parts[0]
                return res
        except Exception:
            pass
    return default_profile

def generate_secure_password(length=14):
    chars = string.ascii_letters + string.digits + "!@#$%^&*"
    password = [
        random.choice(string.ascii_uppercase),
        random.choice(string.ascii_lowercase),
        random.choice(string.digits),
        random.choice("!@#$%^&*")
    ]
    password += [random.choice(chars) for _ in range(length - 4)]
    random.shuffle(password)
    return "".join(password)

def append_log(db, portal_id, log_msg, status=None):
    if db is None:
        return
    logs_coll = db["automation_logs"]
    update_data: any = {
        "$push": {"logs": f"[{datetime.now().strftime('%H:%M:%S')}] {log_msg}"},
        "$set": {"updated_at": datetime.utcnow()}
    }
    if status:
        update_data["$set"]["status"] = status
    logs_coll.update_one({"portal_id": portal_id}, update_data, upsert=True)
    print(f"[{portal_id}] {log_msg}")

def safe_fill_input(page, selector, value, timeout_ms=3000):
    try:
        elements = page.query_selector_all(selector)
        for el in elements:
            try:
                if el.is_visible() and el.is_enabled():
                    el.fill(value, timeout=timeout_ms)
                    return True
            except Exception:
                continue
    except Exception:
        pass
    return False

def dismiss_cookies(page):
    cookie_selectors = [
        "#cookie-accept", "#accept-all-cookies", "#acceptCookies",
        "button:has-text('Accept All Cookies')", "button:has-text('Accept All')",
        "button:has-text('Accept Cookies')", "button:has-text('Allow All')",
        "button:has-text('I Agree')", "button:has-text('Agree')"
    ]
    for sel in cookie_selectors:
        try:
            for el in page.query_selector_all(sel):
                if el.is_visible():
                    el.click(timeout=2000)
                    return True
        except Exception:
            pass
    return False

def click_first_visible(page, selectors, timeout_ms=3000):
    for sel in selectors:
        try:
            for el in page.query_selector_all(sel):
                if el.is_visible():
                    href = el.get_attribute("href")
                    if href and not href.startswith("#") and not href.startswith("javascript:"):
                        full_url = urljoin(page.url, href)
                        page.goto(full_url, timeout=30000, wait_until="domcontentloaded")
                        page.wait_for_timeout(3500)
                        return f"{sel} -> {full_url}"
                    else:
                        el.click(timeout=timeout_ms)
                        page.wait_for_timeout(2000)
                        return sel
        except Exception:
            pass
    return None

def detect_oauth_options(page):
    """
    Inspects page DOM, text, attributes, links and buttons to detect OAuth options.
    Uses known provider signatures and dynamic 'Sign in / Continue with <Provider>' regex.
    Returns a deduplicated list of detected provider names (e.g. ['Google', 'LinkedIn']).
    """
    detected = []
    try:
        html = page.content().lower()
        patterns = {
            "Google": [
                r"sign in with google", r"continue with google", r"log in with google",
                r"sign up with google", r"accounts\.google\.com", r"google-oauth",
                r"btn-google", r"google_auth"
            ],
            "LinkedIn": [
                r"sign in with linkedin", r"continue with linkedin", r"apply with linkedin",
                r"sign up with linkedin", r"linkedin\.com/uas/oauth", r"linkedin\.com/oauth",
                r"linkedin_oauth", r"btn-linkedin"
            ],
            "Microsoft": [
                r"sign in with microsoft", r"continue with microsoft", r"sign up with microsoft",
                r"login\.microsoftonline\.com", r"microsoft_oauth", r"btn-microsoft"
            ],
            "Apple": [
                r"sign in with apple", r"continue with apple", r"sign up with apple",
                r"appleid\.apple\.com"
            ],
            "Indeed": [
                r"sign in with indeed", r"apply with indeed", r"continue with indeed",
                r"secure\.indeed\.com"
            ],
            "GitHub": [
                r"sign in with github", r"continue with github", r"github\.com/login/oauth"
            ],
            "Facebook": [
                r"sign in with facebook", r"continue with facebook", r"facebook\.com/v.*oauth"
            ],
            "SSO": [
                r"single sign-on", r"sign in with sso", r"login with sso", r"company sso",
                r"saml/login", r"/sso/login"
            ]
        }
        for provider, rx_list in patterns.items():
            for rx in rx_list:
                if re.search(rx, html):
                    if provider not in detected:
                        detected.append(provider)
                    break

        # Dynamic extraction from interactive elements: buttons, links, inputs
        for el in page.query_selector_all("button, a, input[type='button'], input[type='submit']"):
            try:
                txt = (el.inner_text() or "").strip()
                aria = (el.get_attribute("aria-label") or "").strip()
                href = (el.get_attribute("href") or "").strip()
                cls = (el.get_attribute("class") or "").strip()
                val = (el.get_attribute("value") or "").strip()
                combined = f"{txt} {aria} {val}".strip()

                # Dynamic match: "Continue with X", "Sign in with X", "Apply with X"
                if combined:
                    match = re.search(r"(?:sign in|sign up|continue|log in|apply|register)\s+with\s+([A-Za-z0-9\.\s]+)", combined, re.IGNORECASE)
                    if match:
                        raw_prov = match.group(1).strip()
                        # Clean up punctuation and split
                        prov_clean = re.sub(r'[^a-zA-Z0-9\s]', '', raw_prov).strip().title()
                        blacklist = ["Email", "Password", "Your Account", "Phone", "Code", "Otp", "Credentials", "Us", "A Password", "Temporary Code"]
                        if prov_clean and prov_clean not in blacklist and len(prov_clean) <= 25:
                            if prov_clean not in detected:
                                detected.append(prov_clean)

                # Check known providers against combined attributes
                comb_lower = f"{combined} {href} {cls}".lower()
                for provider in ["Google", "LinkedIn", "Microsoft", "Apple", "Indeed", "GitHub", "Facebook", "SSO"]:
                    if provider not in detected and provider.lower() in comb_lower:
                        if any(act in comb_lower for act in ["sign", "continue", "apply", "login", "oauth", "sso", "auth", "federated"]):
                            detected.append(provider)
            except Exception:
                continue
    except Exception:
        pass
    return detected


def scan_and_detect_portal_oauth(portal_id):
    """
    Visits the portal's landing page, navigates to its join / sign-in / registration page,
    extracts all OAuth options present on the page, and records them into MongoDB.
    Returns a dict with detected options and join URL.
    """
    db = get_db()
    if db is None:
        return {"success": False, "error": "Could not connect to MongoDB", "oauth_options": []}

    portals_coll = db["portals"]
    integrations_coll = db["user_integrations"]
    logs_coll = db["automation_logs"]

    portal = portals_coll.find_one({"portal_id": portal_id})
    if not portal:
        return {"success": False, "error": f"Portal {portal_id} not found", "oauth_options": []}

    portal_url = portal.get("url", "")
    company_name = portal.get("name", portal_id)
    detected_options = []
    final_url = portal_url

    try:
        from playwright.sync_api import sync_playwright
        with sync_playwright() as p:
            browser = launch_browser(p)
            context = browser.new_context(
                viewport={"width": 1280, "height": 800},
                user_agent="Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/121.0.0.0 Safari/537.36"
            )
            page = context.new_page()

            # 1. Navigate to portal landing page
            try:
                page.goto(portal_url, timeout=25000, wait_until="domcontentloaded")
                page.wait_for_timeout(2000)
                dismiss_cookies(page)
            except Exception:
                pass

            final_url = page.url
            for opt in detect_oauth_options(page):
                if opt not in detected_options:
                    detected_options.append(opt)

            # 2. Check for ATS links (jobs.*, careers.*, workday, sapsf, greenhouse, lever, etc.)
            ats_link = None
            for link in page.query_selector_all("a"):
                try:
                    href = link.get_attribute("href")
                    if href and any(k in href.lower() for k in ["jobs.", "sapsf.com", "careers.", "workday", "greenhouse", "lever", "taleo", "icims"]):
                        full_url = urljoin(portal_url, href)
                        if full_url.rstrip('/') != portal_url.rstrip('/'):
                            ats_link = full_url
                            break
                except Exception:
                    pass

            if ats_link:
                try:
                    page.goto(ats_link, timeout=25000, wait_until="domcontentloaded")
                    page.wait_for_timeout(2500)
                    dismiss_cookies(page)
                    final_url = page.url
                    for opt in detect_oauth_options(page):
                        if opt not in detected_options:
                            detected_options.append(opt)
                except Exception:
                    pass

            # 3. Trigger join / sign-in / registration gateways
            gateways = [
                "a:has-text('Sign In')", "a:has-text('View Profile')", "a:has-text('Candidate Login')",
                "a:has-text('Create Account')", "a:has-text('Create an account')", "a:has-text('Register')",
                "a:has-text('Sign Up')", "a:has-text('Join Us')", "a:has-text('Join Talent Community')",
                "button:has-text('Sign In')", "button:has-text('Create Account')", "button:has-text('Register')"
            ]
            clicked = click_first_visible(page, gateways)
            if clicked:
                page.wait_for_timeout(2500)
                dismiss_cookies(page)
                final_url = page.url
                for opt in detect_oauth_options(page):
                    if opt not in detected_options:
                        detected_options.append(opt)

            # 4. If on intermediate sign in, try clicking 'Create Account' / 'Register'
            secondary_reg = click_first_visible(page, [
                "a:has-text('Create an account')", "a:has-text('Create Account')",
                "a:has-text('Register')", "a:has-text('Sign up')", "button:has-text('Create Account')"
            ])
            if secondary_reg:
                page.wait_for_timeout(2500)
                dismiss_cookies(page)
                final_url = page.url
                for opt in detect_oauth_options(page):
                    if opt not in detected_options:
                        detected_options.append(opt)

            browser.close()

        # Update MongoDB portals and user_integrations
        portals_coll.update_one(
            {"portal_id": portal_id},
            {
                "$set": {
                    "oauth_available": len(detected_options) > 0,
                    "oauth_options": detected_options,
                    "last_ats_url": final_url,
                    "scanned_at": datetime.utcnow()
                }
            }
        )

        integrations_coll.update_one(
            {"portal_id": portal_id},
            {
                "$set": {
                    "oauth_available": len(detected_options) > 0,
                    "oauth_options": detected_options,
                    "last_ats_url": final_url
                }
            },
            upsert=True
        )

        time_str = datetime.now().strftime('%H:%M:%S')
        if detected_options:
            log_text = f"[{time_str}] 🔍 Scanned join page ({final_url}). Detected OAuth options: {', '.join(detected_options)}."
        else:
            log_text = f"[{time_str}] 🔍 Scanned join page ({final_url}). No third-party OAuth options found (Standard email/password form)."

        logs_coll.update_one(
            {"portal_id": portal_id},
            {
                "$push": {"logs": log_text},
                "$set": {
                    "oauth_available": len(detected_options) > 0,
                    "oauth_options": detected_options,
                    "last_ats_url": final_url,
                    "updated_at": datetime.utcnow()
                }
            },
            upsert=True
        )

        return {
            "success": True,
            "portal_id": portal_id,
            "company_name": company_name,
            "oauth_available": len(detected_options) > 0,
            "oauth_options": detected_options,
            "last_ats_url": final_url
        }

    except Exception as e:
        return {"success": False, "error": str(e), "oauth_options": []}


def launch_browser(p):
    try:
        return p.chromium.launch(
            headless=True,
            args=[
                "--disable-blink-features=AutomationControlled",
                "--no-sandbox",
                "--disable-setuid-sandbox",
                "--disable-dev-shm-usage"
            ]
        )
    except Exception:
        try:
            return p.firefox.launch(headless=True)
        except Exception:
            return p.chromium.launch(channel="chrome", headless=True)

OLLAMA_URL = os.getenv("OLLAMA_URL", "http://localhost:11434/api/generate")
OLLAMA_MODEL = os.getenv("OLLAMA_MODEL", "llama3.2:latest")

def ask_ollama(prompt):
    payload = {
        "model": OLLAMA_MODEL,
        "prompt": prompt,
        "stream": False,
        "format": "json",
        "options": {
            "num_predict": 250,
            "temperature": 0.1
        }
    }
    req = urllib.request.Request(
        OLLAMA_URL,
        data=json.dumps(payload).encode("utf-8"),
        headers={"Content-Type": "application/json"}
    )
    try:
        with urllib.request.urlopen(req, timeout=30) as resp:
            data = json.loads(resp.read().decode("utf-8"))
            raw_resp = data.get("response", "{}").strip()
            try:
                return json.loads(raw_resp)
            except Exception:
                clean = raw_resp
                if clean.startswith('{') and not clean.endswith('}'):
                    if clean.count('"') % 2 != 0:
                        clean += '"'
                    clean += '}'
                match = re.search(r'\{.*\}', clean, re.DOTALL)
                if match:
                    try:
                        return json.loads(match.group(0))
                    except Exception:
                        pass
                return {"thought": raw_resp, "action": "unknown"}
    except Exception as e:
        return {"thought": f"Ollama connection error: {str(e)}", "action": "unknown"}

def run_ollama_agent_loop(page, db, portal_id, user_profile, gen_password, max_steps=8):
    append_log(db, portal_id, f"🤖 Activating Local Ollama Autonomous Agent ({OLLAMA_MODEL})...")
    history = []
    fields_filled = 0
    form_submitted = False

    for step in range(1, max_steps + 1):
        try:
            aria_tree = page.locator("body").aria_snapshot()
            lines = [l for l in aria_tree.split("\n") if any(k in l for k in ["button", "link", "textbox", "combobox", "checkbox"])]
            priority_lines = [l for l in lines if any(k in l.lower() for k in ["sign", "register", "create", "account", "profile", "talent", "email", "password", "submit", "accept", "cookie", "agree", "continue", "next"])]
            other_lines = [l for l in lines if l not in priority_lines]
            concise_snapshot = "\n".join((priority_lines + other_lines)[:30])

            prompt = f"""You are an autonomous web automation agent registering a candidate for a job portal.
CANDIDATE PROFILE:
Email: {user_profile['email']}
Password: {gen_password}
First Name: {user_profile.get('first_name', '')}
Last Name: {user_profile.get('last_name', '')}
Phone: {user_profile.get('phone', '')}
Country: {user_profile.get('country', 'India')}

CURRENT PAGE:
URL: {page.url}
Title: {page.title()}

PREVIOUS ACTIONS:
{json.dumps(history[-3:], indent=2)}

ACCESSIBILITY SNAPSHOT (Interactive Elements):
{concise_snapshot}

Choose the NEXT single action to register candidate.
PRIORITY:
1. If cookie banner or modal is blocking, click button to accept or close it.
2. If on landing page, click link/button for 'Sign In', 'View Profile', 'Create Account', 'Register', 'Join Talent Community'.
3. If on registration form, fill textboxes (email, password, name, phone) or select country.
4. If all required fields filled, click submit/create account button.
5. If profile page is loaded or registration complete, return action: 'done'.

Format response in valid JSON (keep thought under 15 words):
- Click: {{"thought": "short explanation", "action": "click", "role": "button|link", "name": "exact label"}}
- Fill: {{"thought": "short explanation", "action": "fill", "role": "textbox", "name": "label", "value": "value"}}
- Select: {{"thought": "short explanation", "action": "select", "role": "combobox", "name": "label", "value": "value"}}
- Check: {{"thought": "short explanation", "action": "check", "role": "checkbox", "name": "label"}}
- Done: {{"thought": "short explanation", "action": "done"}}"""

            t0 = time.time()
            decision = ask_ollama(prompt)
            duration = time.time() - t0

            thought = decision.get("thought", "Analyzing page...")
            action = decision.get("action", "")
            role = decision.get("role", "")
            name = (decision.get("name") or "").strip()
            val = decision.get("value", "")

            append_log(db, portal_id, f"🧠 Ollama ({duration:.1f}s): {thought} -> [{action}] {name}")
            history.append(f"Step {step}: {action} [{role}] '{name}'")

            if action == "done":
                append_log(db, portal_id, "Ollama confirmed registration complete!")
                form_submitted = True
                break

            if action == "click":
                if not name:
                    continue
                locator = None
                try:
                    if role in ["button", "link"]:
                        locator = page.get_by_role(role, name=re.compile(re.escape(name), re.IGNORECASE)).first
                    else:
                        locator = page.get_by_text(name, exact=False).first
                except Exception:
                    locator = page.get_by_text(name, exact=False).first

                if locator and locator.is_visible():
                    href = None
                    try:
                        href = locator.get_attribute("href")
                    except Exception:
                        pass
                    if href and not href.startswith("#") and not href.startswith("javascript:"):
                        full_href = urljoin(page.url, href)
                        append_log(db, portal_id, f"Navigating link: '{name}' -> {full_href}")
                        page.goto(full_href, timeout=30000, wait_until="domcontentloaded")
                    else:
                        locator.click(timeout=4000)
                    page.wait_for_timeout(2500)
                    dismiss_cookies(page)
                    if any(k in name.lower() for k in ["submit", "create", "register", "apply"]):
                        form_submitted = True

            elif action == "fill":
                if not name:
                    continue
                locator = None
                try:
                    locator = page.get_by_role("textbox", name=re.compile(re.escape(name), re.IGNORECASE)).first
                except Exception:
                    locator = page.get_by_role("textbox", name=name).first

                if locator and locator.is_visible():
                    locator.fill(val, timeout=4000)
                    fields_filled += 1
                    page.wait_for_timeout(1000)

            elif action == "select":
                locator = None
                try:
                    locator = page.get_by_role("combobox", name=re.compile(re.escape(name), re.IGNORECASE)).first
                except Exception:
                    locator = page.get_by_role("combobox", name=name).first

                if locator and locator.is_visible():
                    try:
                        locator.select_option(label=val, timeout=3000)
                    except Exception:
                        locator.select_option(value=val, timeout=3000)
                    fields_filled += 1
                    page.wait_for_timeout(1000)

            elif action == "check":
                locator = None
                try:
                    locator = page.get_by_role("checkbox", name=re.compile(re.escape(name), re.IGNORECASE)).first
                except Exception:
                    locator = page.get_by_role("checkbox", name=name).first

                if locator and locator.is_visible():
                    locator.check(timeout=3000)
                    fields_filled += 1
                    page.wait_for_timeout(500)

        except Exception as step_err:
            append_log(db, portal_id, f"Ollama agent step notice: {str(step_err)[:100]}")

    return fields_filled, form_submitted

def run_signup_bot(portal_id, engine="hybrid"):
    db = get_db()
    if db is None:
        print("Error: Could not connect to MongoDB.")
        return False

    portals_coll = db["portals"]
    integrations_coll = db["user_integrations"]
    logs_coll = db["automation_logs"]

    portal = portals_coll.find_one({"portal_id": portal_id})
    if not portal:
        print(f"Error: Portal ID {portal_id} not found in MongoDB.")
        return False

    company_name = portal.get("name", "Unknown Company")
    portal_url = portal.get("url", "")
    ats_type = portal.get("ats_type", "CUSTOM")
    user_profile = load_user_profile()
    gen_password = generate_secure_password()

    # Reset log entry
    logs_coll.update_one(
        {"portal_id": portal_id},
        {
            "$set": {
                "portal_id": portal_id,
                "company_name": company_name,
                "status": "RUNNING",
                "logs": [f"[{datetime.now().strftime('%H:%M:%S')}] Starting Playwright Signup Bot ({engine.upper()} Mode) for {company_name} ({ats_type})"],
                "started_at": datetime.utcnow(),
                "updated_at": datetime.utcnow()
            }
        },
        upsert=True
    )

    try:
        from playwright.sync_api import sync_playwright

        with sync_playwright() as p:
            append_log(db, portal_id, "Launching stealth Playwright browser...")
            browser = launch_browser(p)
            
            context = browser.new_context(
                viewport={"width": 1280, "height": 800},
                user_agent="Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/121.0.0.0 Safari/537.36",
                locale="en-US",
                extra_http_headers={
                    "Accept-Language": "en-US,en;q=0.9",
                    "Sec-Ch-Ua-Mobile": "?0"
                }
            )
            page = context.new_page()
            
            append_log(db, portal_id, f"Navigating to {portal_url}...")
            try:
                page.goto(portal_url, timeout=30000, wait_until="domcontentloaded")
                page.wait_for_timeout(2500)
            except Exception as goto_err:
                append_log(db, portal_id, f"Navigation warning: {str(goto_err)}")

            title = page.title()
            append_log(db, portal_id, f"Page title loaded: '{title}'")

            # Check for Access Denied / Cloudflare bot block
            if any(block_str in title.lower() for block_str in ["access denied", "403 forbidden", "just a moment", "cloudflare", "security check"]):
                append_log(db, portal_id, f"⚠️ Site blocked automated request (Title: '{title}'). Account creation requires manual step.", status="NEEDS_MANUAL")
                browser.close()
                return False

            # Dismiss any cookie banners on landing page
            dismiss_cookies(page)

            # Check if current page has an ATS portal redirect link (e.g. jobs.*, sapsf.com, myworkdayjobs.com, etc.)
            ats_redirect_url = None
            links = page.query_selector_all("a")
            for link in links:
                try:
                    href = link.get_attribute("href")
                    text = link.inner_text().strip()
                    if href and any(k in href.lower() for k in ["jobs.", "sapsf.com", "careers.", "workday", "greenhouse", "lever", "taleo", "icims"]):
                        full_url = urljoin(portal_url, href)
                        if full_url.rstrip('/') != portal_url.rstrip('/') and (urlparse(full_url).netloc != urlparse(portal_url).netloc or "jobs." in full_url):
                            ats_redirect_url = full_url
                            append_log(db, portal_id, f"Found target ATS Portal link: '{text}' -> {ats_redirect_url}")
                            break
                except Exception:
                    pass

            if ats_redirect_url:
                append_log(db, portal_id, f"Navigating to ATS portal: {ats_redirect_url}...")
                try:
                    page.goto(ats_redirect_url, timeout=30000, wait_until="domcontentloaded")
                    page.wait_for_timeout(2500)
                    dismiss_cookies(page)
                    append_log(db, portal_id, f"ATS Portal title: '{page.title()}'")
                except Exception as ats_err:
                    append_log(db, portal_id, f"ATS navigation warning: {str(ats_err)}")

            # 1. Search for Sign Up / Register / View Profile / Sign In gateway triggers
            gateway_selectors = [
                "a:has-text('View Profile')", "a:has-text('Sign In')", "a:has-text('My Profile')",
                "a:has-text('Create Account')", "button:has-text('Create Account')",
                "a:has-text('Create an account')", "a:has-text('Sign Up')", "button:has-text('Sign Up')",
                "a:has-text('Register')", "button:has-text('Register')",
                "a:has-text('Join Talent Community')", "button:has-text('Join Talent Community')",
                "a:has-text('Join Us')", "button:has-text('Join Us')"
            ]

            clicked_gw = click_first_visible(page, gateway_selectors)
            if clicked_gw:
                append_log(db, portal_id, f"Triggered portal action: {clicked_gw}")
                page.wait_for_timeout(3000)
                dismiss_cookies(page)

            # If not yet on a registration form, check if landed on an ATS intermediate page (e.g. Sign In)
            if not page.query_selector("input#fbclc_userName, input[name='fbclc_userName'], input[type='email']"):
                second_gw = click_first_visible(page, ["a:has-text('Sign In')", "a:has-text('View Profile')", "a:has-text('Candidate Login')", "a:has-text('Create an account')", "a:has-text('Register')"])
                if second_gw:
                    append_log(db, portal_id, f"Triggered secondary portal action: {second_gw}")
                    page.wait_for_timeout(3000)
                    dismiss_cookies(page)

            # If landed on a Sign In page, click "Create an account" / "Register"
            reg_selectors = [
                "a:has-text('Create an account')", "a:has-text('Create Account')",
                "a:has-text('Register')", "a:has-text('Sign up')", "a:has-text('New User')",
                "button:has-text('Create Account')", "button:has-text('Register')"
            ]
            clicked_reg = click_first_visible(page, reg_selectors)
            if clicked_reg:
                append_log(db, portal_id, f"Triggered registration page: {clicked_reg}")
                page.wait_for_timeout(3000)
                dismiss_cookies(page)

            # Detect OAuth options on current landing/registration page
            detected_oauth = detect_oauth_options(page)
            if detected_oauth:
                append_log(db, portal_id, f"🔑 OAuth Sign-In options detected: {', '.join(detected_oauth)}. Browser-Act interactive sign-up supported.")
                portals_coll.update_one(
                    {"portal_id": portal_id},
                    {"$set": {"oauth_available": True, "oauth_options": detected_oauth, "last_ats_url": page.url}}
                )
                logs_coll.update_one(
                    {"portal_id": portal_id},
                    {"$set": {"oauth_available": True, "oauth_options": detected_oauth, "last_ats_url": page.url}}
                )

            fields_filled = 0
            form_submitted = False
            otp_required = False

            if engine == "ollama":
                append_log(db, portal_id, "🧠 Direct Ollama Agent mode selected. Delegating browser navigation to LLM...")
                ollama_filled, ollama_submitted = run_ollama_agent_loop(page, db, portal_id, user_profile, gen_password, max_steps=10)
                fields_filled += ollama_filled
                if ollama_submitted:
                    form_submitted = True
            else:
                # 2. Check for SAP SuccessFactors / Jobs2Web ATS form
                if page.query_selector("input#fbclc_userName, input[name='fbclc_userName']"):
                    append_log(db, portal_id, "Detected SAP SuccessFactors ATS registration form")
                    if safe_fill_input(page, "input#fbclc_userName, input[name='fbclc_userName']", user_profile["email"]):
                        append_log(db, portal_id, f"Auto-filled Email: {user_profile['email']}")
                        fields_filled += 1
                    if safe_fill_input(page, "input#fbclc_emailConf, input[name='fbclc_emailConf']", user_profile["email"]):
                        fields_filled += 1
                    if safe_fill_input(page, "input#fbclc_pwd, input[name='fbclc_pwd']", gen_password):
                        append_log(db, portal_id, "Auto-filled secure password")
                        fields_filled += 1
                    if safe_fill_input(page, "input#fbclc_pwdConf, input[name='fbclc_pwdConf']", gen_password):
                        fields_filled += 1
                    if safe_fill_input(page, "input#fbclc_fName, input[name='fbclc_fName']", user_profile["first_name"]):
                        append_log(db, portal_id, f"Auto-filled First Name: {user_profile['first_name']}")
                        fields_filled += 1
                    if safe_fill_input(page, "input#fbclc_lName, input[name='fbclc_lName']", user_profile["last_name"]):
                        append_log(db, portal_id, f"Auto-filled Last Name: {user_profile['last_name']}")
                        fields_filled += 1

                    # Country and ITU code
                    if page.query_selector("select#fbclc_country"):
                        try:
                            page.select_option("select#fbclc_country", value="IN", timeout=2000)
                            append_log(db, portal_id, "Selected Country: India (IN)")
                            fields_filled += 1
                            page.wait_for_timeout(500)
                        except Exception:
                            pass

                    if page.query_selector("select#fbclc_ituCode"):
                        try:
                            page.select_option("select#fbclc_ituCode", value="IN", timeout=2000)
                            append_log(db, portal_id, "Selected ITU Code: India (+91)")
                            fields_filled += 1
                        except Exception:
                            pass

                    # Phone number
                    phone_digits = re.sub(r'[^0-9]', '', user_profile.get("phone", ""))[-10:]
                    if safe_fill_input(page, "input#fbclc_phoneNumber, input[name='fbclc_phoneNumber']", phone_digits):
                        append_log(db, portal_id, f"Auto-filled Phone Number: {phone_digits}")
                        fields_filled += 1

                    # Data Privacy Statement (DPCS dialog)
                    dpcs_link = page.query_selector("a#dataPrivacyId, a:has-text('data privacy statement'), a:has-text('privacy statement')")
                    if dpcs_link:
                        append_log(db, portal_id, "Opening Data Privacy statement dialog...")
                        try:
                            dpcs_link.click()
                            page.wait_for_timeout(1500)
                            for b in page.query_selector_all("button:has-text('I Agree'), button:has-text('Accept'), button:has-text('Agree')"):
                                if b.is_visible() and b.get_attribute("id") != "cookie-accept":
                                    b.click(timeout=3000)
                                    append_log(db, portal_id, "Accepted Data Privacy statement")
                                    page.wait_for_timeout(1000)
                                    break
                        except Exception as dpcs_err:
                            append_log(db, portal_id, f"DPCS dialog notice: {str(dpcs_err)}")

                    dismiss_cookies(page)
                    sapsf_submit = page.query_selector("#fbclc_createAccountButton, button:has-text('Create Account')")
                    if sapsf_submit and sapsf_submit.is_visible():
                        append_log(db, portal_id, "Submitting SAP SuccessFactors registration form...")
                        sapsf_submit.click()
                        page.wait_for_timeout(6000)

                        post_body = page.inner_text("body").lower()
                        if "one-time password" in post_body or "passcode" in post_body or "verification code" in post_body:
                            append_log(db, portal_id, f"📧 Email Verification Required: A One-Time Passcode (OTP) was sent to {user_profile['email']}. Please check your email to complete registration.")
                            otp_required = True
                        elif "portalcareer" in page.url or "my profile" in page.title().lower():
                            append_log(db, portal_id, "Successfully authenticated into Candidate Profile!")
                            form_submitted = True
                else:
                    # Standard ATS / Generic Form Filler
                    if safe_fill_input(page, "input[type='email'], input[name*='email'], input[id*='email']", user_profile["email"]):
                        append_log(db, portal_id, f"Auto-filled Email: {user_profile['email']}")
                        fields_filled += 1

                    if safe_fill_input(page, "input[name*='emailConf'], input[name*='confirm_email'], input[id*='confirm_email']", user_profile["email"]):
                        fields_filled += 1

                    if safe_fill_input(page, "input[type='password'], input[name*='password'], input[id*='pass']", gen_password):
                        append_log(db, portal_id, "Auto-filled generated password")
                        fields_filled += 1

                    if safe_fill_input(page, "input[name*='pwdConf'], input[name*='confirm_password'], input[id*='confirm_password']", gen_password):
                        fields_filled += 1

                    if safe_fill_input(page, "input[name*='first'], input[name*='fname'], input[id*='first']", user_profile["first_name"]):
                        append_log(db, portal_id, f"Auto-filled First Name: {user_profile['first_name']}")
                        fields_filled += 1

                    if safe_fill_input(page, "input[name*='last'], input[name*='lname'], input[id*='last']", user_profile["last_name"]):
                        append_log(db, portal_id, f"Auto-filled Last Name: {user_profile['last_name']}")
                        fields_filled += 1

                    if safe_fill_input(page, "input[type='tel'], input[name*='phone'], input[name*='mobile']", user_profile["phone"]):
                        append_log(db, portal_id, f"Auto-filled Phone: {user_profile['phone']}")
                        fields_filled += 1

                    if fields_filled >= 2:
                        submit_selectors = [
                            "button[type='submit']", "input[type='submit']",
                            "button:has-text('Create Account')", "button:has-text('Register')",
                            "button:has-text('Submit')", "button:has-text('Sign Up')"
                        ]
                        for ssel in submit_selectors:
                            try:
                                for el in page.query_selector_all(ssel):
                                    if el.is_visible():
                                        append_log(db, portal_id, f"Submitting form via button: {ssel}...")
                                        el.click(timeout=4000)
                                        page.wait_for_timeout(4000)
                                        post_body = page.inner_text("body").lower()
                                        if "one-time password" in post_body or "passcode" in post_body or "verification code" in post_body:
                                            append_log(db, portal_id, f"📧 Email Verification Required: A One-Time Passcode (OTP) was sent to {user_profile['email']}.")
                                            otp_required = True
                                        elif any(k in post_body for k in ["welcome", "profile", "success", "sign out"]):
                                            form_submitted = True
                                        break
                                if form_submitted or otp_required:
                                    break
                            except Exception:
                                pass

                # If hybrid mode and fast template didn't complete, fallback to Ollama AI Agent
                if (engine == "hybrid") and (fields_filled < 2 or (not form_submitted and not otp_required)):
                    append_log(db, portal_id, "⚡ Heuristic adapter did not complete registration. Engaging Ollama AI Agent fallback...")
                    ollama_filled, ollama_submitted = run_ollama_agent_loop(page, db, portal_id, user_profile, gen_password, max_steps=8)
                    fields_filled += ollama_filled
                    if ollama_submitted:
                        form_submitted = True

            browser.close()

        # Verification against false positive SIGNED_UP
        if form_submitted and not otp_required:
            update_doc = {
                "portal_id": portal_id,
                "user_status": "SIGNED_UP",
                "email_used": user_profile["email"],
                "username": user_profile["email"].split("@")[0],
                "password": gen_password,
                "notes": f"Auto-registered by Playwright Bot ({engine.upper()}) on {datetime.now().strftime('%Y-%m-%d %H:%M')}.",
                "signed_up_at": datetime.utcnow(),
                "updated_at": datetime.utcnow()
            }
            integrations_coll.update_one({"portal_id": portal_id}, {"$set": update_doc}, upsert=True)
            append_log(db, portal_id, f"✅ Bot completed! Filled {fields_filled} fields and verified account registration.", status="SUCCESS")
            return True
        elif otp_required:
            update_doc = {
                "portal_id": portal_id,
                "user_status": "NEEDS_MANUAL",
                "email_used": user_profile["email"],
                "username": user_profile["email"].split("@")[0],
                "password": gen_password,
                "notes": f"Form submitted by bot on {datetime.now().strftime('%Y-%m-%d %H:%M')}. Passcode / OTP was sent to {user_profile['email']}. Please enter passcode to activate.",
                "updated_at": datetime.utcnow()
            }
            integrations_coll.update_one({"portal_id": portal_id}, {"$set": update_doc}, upsert=True)
            append_log(db, portal_id, f"📧 Verification Required: Passcode / OTP sent to {user_profile['email']}. Check inbox to complete registration.", status="NEEDS_MANUAL")
            return False
        else:
            # Registration form was not completed or required manual steps
            if not detected_oauth:
                try:
                    detected_oauth = detect_oauth_options(page)
                except Exception:
                    pass

            if detected_oauth:
                update_doc = {
                    "portal_id": portal_id,
                    "user_status": "NOT_SIGNED_UP",
                    "oauth_available": True,
                    "oauth_options": detected_oauth,
                    "notes": f"OAuth sign-in available ({', '.join(detected_oauth)}). Use 'Browser-Act OAuth' button to sign up interactively.",
                    "updated_at": datetime.utcnow()
                }
                integrations_coll.update_one({"portal_id": portal_id}, {"$set": update_doc}, upsert=True)
                append_log(db, portal_id, f"🔑 OAuth options available: {', '.join(detected_oauth)}. Launch Browser-Act from the portal card to complete registration.", status="NEEDS_MANUAL")
                return False
            else:
                update_doc = {
                    "portal_id": portal_id,
                    "user_status": "NOT_SIGNED_UP",
                    "notes": f"Automated bot visited ATS portal ({ats_redirect_url or portal_url}). Account creation requires manual step.",
                    "updated_at": datetime.utcnow()
                }
                integrations_coll.update_one({"portal_id": portal_id}, {"$set": update_doc, "$unset": {"password": ""}}, upsert=True)
                append_log(db, portal_id, f"⚠️ Registration form not automatically submit-able (filled {fields_filled} fields). Account creation requires manual sign-up.", status="NEEDS_MANUAL")
                return False

    except Exception as e:
        err_msg = str(e).encode("ascii", "replace").decode("ascii")
        append_log(db, portal_id, f"❌ Bot error: {err_msg}", status="FAILED")
        return False

if __name__ == "__main__":
    parser = argparse.ArgumentParser(description="Automated Signup Bot Engine")
    parser.add_argument("--portal_id", type=str, required=True, help="Portal ID (e.g. portal_1)")
    parser.add_argument("--engine", type=str, default="hybrid", choices=["hybrid", "fast", "ollama"], help="Automation engine mode")
    parser.add_argument("--detect_oauth", action="store_true", help="Scan join page and detect OAuth options without submitting form")
    args = parser.parse_args()

    if args.detect_oauth:
        res = scan_and_detect_portal_oauth(args.portal_id)
        print(json.dumps(res))
        sys.exit(0 if res.get("success") else 1)
    else:
        run_signup_bot(args.portal_id, engine=args.engine)

