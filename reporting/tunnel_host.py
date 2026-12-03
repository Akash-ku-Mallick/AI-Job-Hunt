"""Dedicated local HTTP server for reports/ plus Cloudflare Quick Tunnel manager."""

from __future__ import annotations

import argparse
import ctypes
import hmac
import html
import json
import logging
import os
import re
import secrets
import shutil
import subprocess
import sys
import time
from datetime import datetime, timezone
from http import HTTPStatus
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from typing import Any, Dict, Optional
from urllib.parse import parse_qs, urlparse

ROOT_DIR = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
if ROOT_DIR not in sys.path:
    sys.path.insert(0, ROOT_DIR)

REPORTS_DIR = os.path.join(ROOT_DIR, "reports")
TUNNEL_STATE_PATH = os.path.join(ROOT_DIR, ".tunnel_state.json")
TUNNEL_LOG_PATH = os.path.join(ROOT_DIR, "logs", "cloudflared_tunnel.log")
SERVER_LOG_PATH = os.path.join(ROOT_DIR, "logs", "report_server.log")
DEFAULT_PORT = int(os.getenv("REPORT_SERVER_PORT", "8787"))

FILENAME_RE = re.compile(r"^[A-Za-z0-9._-]+\.html$")
TRYCLOUDFLARE_RE = re.compile(r"https://[a-z0-9-]+\.trycloudflare\.com", re.IGNORECASE)

log = logging.getLogger("reporting.tunnel")


def find_cloudflared_binary() -> Optional[str]:
    found = shutil.which("cloudflared")
    if found:
        return found
    for candidate in (
        r"C:\Program Files (x86)\cloudflared\cloudflared.exe",
        r"C:\Program Files\cloudflared\cloudflared.exe",
        os.path.expandvars(r"%LOCALAPPDATA%\Microsoft\WinGet\Links\cloudflared.exe"),
    ):
        if candidate and os.path.isfile(candidate):
            return candidate
    return None


def _is_pid_alive(pid: Optional[int]) -> bool:
    if not pid or pid <= 0:
        return False
    if os.name == "nt":
        PROCESS_QUERY_LIMITED_INFORMATION = 0x1000
        handle = ctypes.windll.kernel32.OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION, False, int(pid))
        if not handle:
            return False
        try:
            code = ctypes.c_ulong()
            if ctypes.windll.kernel32.GetExitCodeProcess(handle, ctypes.byref(code)):
                return code.value == 259  # STILL_ACTIVE
            return False
        finally:
            ctypes.windll.kernel32.CloseHandle(handle)
    try:
        os.kill(int(pid), 0)
        return True
    except OSError:
        return False


def _terminate_pid(pid: Optional[int]) -> None:
    if not pid or not _is_pid_alive(pid):
        return
    try:
        if os.name == "nt":
            subprocess.run(["taskkill", "/PID", str(pid), "/T", "/F"], capture_output=True, check=False)
        else:
            os.kill(int(pid), 15)
    except Exception:
        pass


def read_tunnel_state() -> Dict[str, Any]:
    if not os.path.isfile(TUNNEL_STATE_PATH):
        return {}
    try:
        with open(TUNNEL_STATE_PATH, "r", encoding="utf-8") as f:
            data = json.load(f)
            return data if isinstance(data, dict) else {}
    except Exception:
        return {}


def write_tunnel_state(state: Dict[str, Any]) -> None:
    tmp = f"{TUNNEL_STATE_PATH}.tmp"
    with open(tmp, "w", encoding="utf-8") as f:
        json.dump(state, f, indent=2)
    os.replace(tmp, TUNNEL_STATE_PATH)


def is_report_server_healthy(port: int = DEFAULT_PORT, timeout: float = 1.5, require_index: bool = False) -> bool:
    import requests

    try:
        resp = requests.get(f"http://127.0.0.1:{port}/health", timeout=timeout)
        if resp.status_code != 200:
            return False
        data = resp.json()
        if not data.get("ok"):
            return False
        if require_index and not data.get("supports_index"):
            return False
        return True
    except Exception:
        return False


def _load_firebase_web_config() -> Dict[str, str]:
    """Read optional Firebase Web config from .env or environment."""
    try:
        from dotenv import load_dotenv

        load_dotenv(os.path.join(ROOT_DIR, ".env"), override=True)
    except Exception:
        pass
    keys = {
        "apiKey": os.getenv("FIREBASE_WEB_API_KEY", "").strip(),
        "authDomain": os.getenv("FIREBASE_WEB_AUTH_DOMAIN", "").strip(),
        "projectId": os.getenv("FIREBASE_PROJECT_ID", "").strip() or os.getenv("FIREBASE_WEB_PROJECT_ID", "").strip(),
        "messagingSenderId": os.getenv("FIREBASE_WEB_MESSAGING_SENDER_ID", "").strip(),
        "appId": os.getenv("FIREBASE_WEB_APP_ID", "").strip(),
    }
    if all(keys.values()):
        return keys
    return {}


def _build_sw_js(web_cfg: Dict[str, str]) -> str:
    cfg_json = json.dumps(web_cfg)
    return (
        "importScripts('https://www.gstatic.com/firebasejs/10.14.1/firebase-app-compat.js');\n"
        "importScripts('https://www.gstatic.com/firebasejs/10.14.1/firebase-messaging-compat.js');\n"
        f"const cfg = {cfg_json};\n"
        "if (cfg && cfg.apiKey && cfg.projectId && cfg.appId) {\n"
        "  firebase.initializeApp(cfg);\n"
        "  const messaging = firebase.messaging();\n"
        "  messaging.onBackgroundMessage((payload) => {\n"
        "    const n = payload.notification || {};\n"
        "    const title = n.title || 'AI Job Hunt Run Finished';\n"
        "    const options = { body: n.body || 'Tap to view run report', data: payload.data || {} };\n"
        "    self.registration.showNotification(title, options);\n"
        "  });\n"
        "}\n"
        "self.addEventListener('notificationclick', (event) => {\n"
        "  event.notification.close();\n"
        "  const url = (event.notification && event.notification.data && event.notification.data.url) || '/';\n"
        "  event.waitUntil(clients.openWindow(url));\n"
        "});\n"
    )


def _render_pair_page(code: str, web_cfg: Dict[str, str], vapid_key: str) -> str:
    escaped_code = html.escape(code, quote=True)
    cfg_json = json.dumps(web_cfg)
    vapid_json = json.dumps(vapid_key)
    ready = bool(web_cfg and vapid_key)
    disabled_note = (
        ""
        if ready
        else '<p style="color:#f59e0b;font-size:13px">Firebase Web Config / VAPID key is not set yet in .env.</p>'
    )
    return f"""<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width,initial-scale=1" />
  <title>Enable Mobile Push Notifications — AI Job Hunt</title>
  <style>
    body {{ background:#07080d; color:#eef0f5; font-family:Inter,Segoe UI,sans-serif; padding:24px 16px; margin:0; }}
    .card {{ max-width:440px; margin:40px auto; background:#121622; border:1px solid rgba(238,240,245,0.1); border-radius:16px; padding:24px; }}
    h1 {{ font-size:18px; margin:0 0 8px; }}
    p {{ color:#a3a9b8; font-size:13px; line-height:1.5; margin:0 0 16px; }}
    button {{ width:100%; padding:12px 16px; border-radius:10px; border:0; background:#3b82f6; color:#fff; font-weight:600; font-size:14px; cursor:pointer; }}
    button:disabled {{ opacity:0.5; cursor:not-allowed; }}
    #status {{ margin-top:14px; font-family:ui-monospace,monospace; font-size:12px; color:#a3a9b8; word-break:break-word; }}
  </style>
</head>
<body>
  <div class="card">
    <h1>Pair Device for Push Notifications</h1>
    <p>Grant notification permission so finished automation, scraper, and campaign reports push straight to this device.</p>
    {disabled_note}
    <button id="enableBtn" {"" if ready else "disabled"}>Enable Push Notifications</button>
    <div id="status"></div>
  </div>
  <script src="https://www.gstatic.com/firebasejs/10.14.1/firebase-app-compat.js"></script>
  <script src="https://www.gstatic.com/firebasejs/10.14.1/firebase-messaging-compat.js"></script>
  <script>
    const cfg = {cfg_json};
    const vapidKey = {vapid_json};
    const code = {json.dumps(escaped_code)};
    const statusEl = document.getElementById('status');
    const btn = document.getElementById('enableBtn');
    if (btn && !btn.disabled) {{
      btn.addEventListener('click', async () => {{
        btn.disabled = true;
        statusEl.textContent = 'Requesting browser permission...';
        try {{
          const perm = await Notification.requestPermission();
          if (perm !== 'granted') throw new Error('Permission denied (' + perm + ')');
          if (!firebase.apps.length) firebase.initializeApp(cfg);
          const reg = await navigator.serviceWorker.register('/firebase-messaging-sw.js');
          const messaging = firebase.messaging();
          const token = await messaging.getToken({{ vapidKey, serviceWorkerRegistration: reg }});
          if (!token) throw new Error('Could not obtain FCM token');
          const resp = await fetch('/push-pair', {{
            method: 'POST',
            headers: {{ 'Content-Type': 'application/json' }},
            body: JSON.stringify({{ code, token, deviceLabel: navigator.platform || 'Mobile Browser', userAgent: navigator.userAgent }})
          }});
          const data = await resp.json();
          if (!resp.ok || !data.ok) throw new Error(data.error || 'Pairing failed');
          statusEl.style.color = '#4cc38a';
          statusEl.textContent = 'Paired cleanly! This device will now receive run completion alerts.';
        }} catch (err) {{
          btn.disabled = false;
          statusEl.style.color = '#e5484d';
          statusEl.textContent = String(err && err.message ? err.message : err);
        }}
      }});
    }}
  </script>
</body>
</html>"""


def _render_reports_index_html(reports_dir: str, is_forwarded: bool) -> str:
    """Build a dark-Ink HTML index listing all generated *.html reports cleanly."""
    meta_by_filename: Dict[str, Dict[str, Any]] = {}
    try:
        from dotenv import load_dotenv

        load_dotenv(os.path.join(ROOT_DIR, ".env"), override=False)
        from mongo_client import get_db

        db = get_db()
        if db is not None:
            for doc in db["run_reports"].find().sort("createdAt", -1).limit(200):
                fname = str(doc.get("filename") or "").strip()
                if fname:
                    meta_by_filename[fname] = doc
    except Exception:
        pass

    entries = []
    if os.path.isdir(reports_dir):
        for name in os.listdir(reports_dir):
            if not FILENAME_RE.match(name):
                continue
            full = os.path.join(reports_dir, name)
            if not os.path.isfile(full):
                continue
            stat = os.stat(full)
            meta = meta_by_filename.get(name, {})
            created = meta.get("createdAt")
            created_str = (
                created.strftime("%Y-%m-%d %H:%M UTC")
                if isinstance(created, datetime)
                else datetime.fromtimestamp(stat.st_mtime, tz=timezone.utc).strftime("%Y-%m-%d %H:%M UTC")
            )
            entries.append(
                {
                    "filename": name,
                    "headline": str(meta.get("headline") or name),
                    "processType": str(meta.get("processType") or "run"),
                    "status": str(meta.get("status") or "ok"),
                    "createdStr": created_str,
                    "sizeKb": max(1, round(stat.st_size / 1024)),
                    "mtime": stat.st_mtime,
                }
            )
    entries.sort(key=lambda e: e["mtime"], reverse=True)

    rows_html = []
    for e in entries:
        st_lower = e["status"].lower()
        badge_cls = "ok" if st_lower in ("ok", "completed", "success") else ("warn" if st_lower in ("partial", "cancelled") else "err")
        rows_html.append(
            "<tr>"
            f'<td><span class="badge">{html.escape(e["processType"])}</span></td>'
            f'<td><a class="link" href="/r/{html.escape(e["filename"], quote=True)}">{html.escape(e["headline"])}</a>'
            f'<div class="muted">{html.escape(e["filename"])}</div></td>'
            f'<td><span class="badge {badge_cls}">{html.escape(e["status"])}</span></td>'
            f'<td class="mono">{html.escape(e["createdStr"])}</td>'
            f'<td class="mono">{e["sizeKb"]} KB</td>'
            "</tr>"
        )

    body_block = (
        '<div class="table-wrap"><table>'
        '<thead><tr><th>Process</th><th>Report</th><th>Status</th><th>Generated</th><th>Size</th></tr></thead>'
        f'<tbody>{"".join(rows_html)}</tbody></table></div>'
        if rows_html
        else '<div class="empty">No HTML reports stored in reports/ yet.</div>'
    )
    mode_label = "Forwarded Quick Tunnel" if is_forwarded else "Localhost Report Host"
    return f"""<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width,initial-scale=1" />
  <title>Run Reports Index — AI Job Hunt</title>
  <style>
    body {{ background:#07080d; color:#eef0f5; font-family:-apple-system,BlinkMacSystemFont,"Segoe UI",Inter,sans-serif; padding:24px 16px; margin:0; font-size:14px; }}
    .shell {{ max-width:980px; margin:0 auto; display:flex; flex-direction:column; gap:16px; }}
    .head {{ background:#121622; border:1px solid rgba(238,240,245,0.09); border-radius:14px; padding:18px 20px; display:flex; flex-wrap:wrap; align-items:center; justify-content:space-between; gap:12px; }}
    h1 {{ font-size:18px; margin:0; }}
    .muted {{ color:#7a8296; font-size:12px; font-family:ui-monospace,monospace; }}
    .pill {{ padding:4px 10px; border-radius:8px; background:#1a1f2e; border:1px solid rgba(238,240,245,0.1); font-size:12px; font-family:ui-monospace,monospace; color:#a3a9b8; }}
    .panel {{ background:#121622; border:1px solid rgba(238,240,245,0.09); border-radius:14px; overflow:hidden; }}
    .table-wrap {{ width:100%; overflow-x:auto; }}
    table {{ width:100%; border-collapse:collapse; text-align:left; }}
    th {{ background:#0d1018; color:#7a8296; font-size:12px; font-weight:500; padding:10px 14px; border-bottom:1px solid rgba(238,240,245,0.09); white-space:nowrap; }}
    td {{ padding:12px 14px; border-bottom:1px solid rgba(238,240,245,0.05); vertical-align:top; }}
    tr:last-child td {{ border-bottom:none; }}
    .link {{ color:#60a5fa; text-decoration:none; font-weight:500; }}
    .link:hover {{ text-decoration:underline; }}
    .mono {{ font-family:ui-monospace,monospace; font-size:12px; color:#a3a9b8; white-space:nowrap; font-variant-numeric:tabular-nums; }}
    .badge {{ display:inline-block; padding:2px 8px; border-radius:6px; font-size:11px; font-family:ui-monospace,monospace; background:#1a1f2e; border:1px solid rgba(238,240,245,0.1); color:#a3a9b8; }}
    .badge.ok {{ color:#4cc38a; border-color:rgba(76,195,138,0.3); background:rgba(76,195,138,0.1); }}
    .badge.warn {{ color:#f59e0b; border-color:rgba(245,158,11,0.3); background:rgba(245,158,11,0.1); }}
    .badge.err {{ color:#e5484d; border-color:rgba(229,72,77,0.3); background:rgba(229,72,77,0.1); }}
    .empty {{ padding:28px; text-align:center; color:#7a8296; }}
  </style>
</head>
<body>
  <main class="shell">
    <header class="head">
      <div>
        <h1>HTML Run Reports ({len(entries)})</h1>
        <div class="muted" style="margin-top:4px">{html.escape(mode_label)}</div>
      </div>
      <span class="pill">{len(entries)} stored</span>
    </header>
    <section class="panel">{body_block}</section>
  </main>
</body>
</html>"""


class ReportRequestHandler(BaseHTTPRequestHandler):
    reports_dir = REPORTS_DIR

    def log_message(self, format: str, *args: Any) -> None:
        log.info("%s - %s", self.address_string(), format % args)

    def _send_bytes(self, status: int, body: bytes, content_type: str) -> None:
        self.send_response(status)
        self.send_header("Content-Type", content_type)
        self.send_header("Content-Length", str(len(body)))
        self.send_header("X-Content-Type-Options", "nosniff")
        self.send_header("Referrer-Policy", "no-referrer")
        self.send_header("Cache-Control", "no-store")
        self.end_headers()
        self.wfile.write(body)

    def _send_json(self, status: int, payload: Dict[str, Any]) -> None:
        self._send_bytes(status, json.dumps(payload).encode("utf-8"), "application/json; charset=utf-8")

    def do_GET(self) -> None:
        parsed = urlparse(self.path)
        path = parsed.path

        if path == "/health":
            self._send_json(
                HTTPStatus.OK,
                {"ok": True, "supports_index": True, "pid": os.getpid(), "reportsDir": self.reports_dir},
            )
            return

        if path == "/reports":
            qs = parse_qs(parsed.query)
            provided = (qs.get("token") or [""])[0].strip()
            forwarded_host = str(self.headers.get("CF-Connecting-IP") or self.headers.get("X-Forwarded-For") or "").strip()
            host_hdr = str(self.headers.get("Host") or "").lower()
            is_local = not forwarded_host and (host_hdr.startswith("127.0.0.1") or host_hdr.startswith("localhost"))
            state = read_tunnel_state()
            expected = str(state.get("index_token") or "").strip()
            authorized = is_local or (bool(expected) and bool(provided) and hmac.compare_digest(provided, expected))
            if not authorized:
                self._send_json(HTTPStatus.FORBIDDEN, {"error": "Valid token required to view reports index"})
                return
            html_doc = _render_reports_index_html(os.path.abspath(self.reports_dir), is_forwarded=not is_local)
            self._send_bytes(HTTPStatus.OK, html_doc.encode("utf-8"), "text/html; charset=utf-8")
            return

        if path.startswith("/r/"):
            filename = path[len("/r/"):]
            if not FILENAME_RE.match(filename):
                self._send_json(HTTPStatus.NOT_FOUND, {"error": "Not found"})
                return
            reports_root = os.path.abspath(self.reports_dir)
            target = os.path.abspath(os.path.join(reports_root, filename))
            if not target.startswith(reports_root + os.sep) or not os.path.isfile(target):
                self._send_json(HTTPStatus.NOT_FOUND, {"error": "Report not found"})
                return
            with open(target, "rb") as f:
                self._send_bytes(HTTPStatus.OK, f.read(), "text/html; charset=utf-8")
            return

        if path == "/firebase-messaging-sw.js":
            web_cfg = _load_firebase_web_config()
            self._send_bytes(
                HTTPStatus.OK,
                _build_sw_js(web_cfg).encode("utf-8"),
                "application/javascript; charset=utf-8",
            )
            return

        if path == "/push-pair":
            qs = parse_qs(parsed.query)
            code = (qs.get("code") or [""])[0].strip()
            if not code:
                self._send_json(HTTPStatus.BAD_REQUEST, {"error": "Missing pairing code"})
                return
            web_cfg = _load_firebase_web_config()
            vapid_key = os.getenv("FIREBASE_VAPID_KEY", "").strip()
            self._send_bytes(
                HTTPStatus.OK,
                _render_pair_page(code, web_cfg, vapid_key).encode("utf-8"),
                "text/html; charset=utf-8",
            )
            return

        self._send_json(HTTPStatus.NOT_FOUND, {"error": "Not found"})

    def do_POST(self) -> None:
        parsed = urlparse(self.path)
        if parsed.path != "/push-pair":
            self._send_json(HTTPStatus.NOT_FOUND, {"error": "Not found"})
            return

        try:
            length = int(self.headers.get("Content-Length") or "0")
        except ValueError:
            length = 0
        if length <= 0 or length > 16384:
            self._send_json(HTTPStatus.BAD_REQUEST, {"error": "Invalid body"})
            return

        try:
            payload = json.loads(self.rfile.read(length).decode("utf-8"))
        except Exception:
            self._send_json(HTTPStatus.BAD_REQUEST, {"error": "Invalid JSON"})
            return

        code = str(payload.get("code") or "").strip()
        token = str(payload.get("token") or "").strip()
        if not code or not token:
            self._send_json(HTTPStatus.BAD_REQUEST, {"error": "Code and token required"})
            return

        try:
            from dotenv import load_dotenv
            load_dotenv(os.path.join(ROOT_DIR, ".env"))
            from mongo_client import get_db

            db = get_db()
            if db is None:
                self._send_json(HTTPStatus.SERVICE_UNAVAILABLE, {"error": "Database unavailable"})
                return

            now_dt = datetime.now(timezone.utc).replace(tzinfo=None)
            pair_doc = db["fcm_pairing_codes"].find_one_and_update(
                {"code": code, "usedAt": None, "expiresAt": {"$gt": now_dt}},
                {"$set": {"usedAt": now_dt}},
            )
            if not pair_doc:
                self._send_json(HTTPStatus.FORBIDDEN, {"error": "Pairing code invalid or expired"})
                return

            db["fcm_tokens"].update_one(
                {"userId": pair_doc["userId"], "token": token},
                {
                    "$set": {
                        "deviceLabel": str(payload.get("deviceLabel") or "Mobile Browser")[:80],
                        "userAgent": str(payload.get("userAgent") or "")[:300],
                        "updatedAt": now_dt,
                        "lastUsedAt": now_dt,
                    },
                    "$setOnInsert": {"createdAt": now_dt},
                },
                upsert=True,
            )
            self._send_json(HTTPStatus.OK, {"ok": True})
        except Exception as exc:
            log.exception("push-pair failed")
            self._send_json(HTTPStatus.INTERNAL_SERVER_ERROR, {"error": str(exc)})


def run_report_server(port: int = DEFAULT_PORT, reports_dir: str = REPORTS_DIR) -> None:
    os.makedirs(reports_dir, exist_ok=True)
    os.makedirs(os.path.dirname(SERVER_LOG_PATH), exist_ok=True)
    ReportRequestHandler.reports_dir = os.path.abspath(reports_dir)
    server = ThreadingHTTPServer(("127.0.0.1", port), ReportRequestHandler)
    log.info("Serving %s cleanly on http://127.0.0.1:%s", ReportRequestHandler.reports_dir, port)
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        pass
    finally:
        server.server_close()


def _spawn_detached(cmd: list[str], log_path: str) -> subprocess.Popen:
    os.makedirs(os.path.dirname(log_path), exist_ok=True)
    log_file = open(log_path, "ab")
    kwargs: Dict[str, Any] = {
        "cwd": ROOT_DIR,
        "stdin": subprocess.DEVNULL,
        "stdout": log_file,
        "stderr": subprocess.STDOUT,
    }
    if os.name == "nt":
        DETACHED_PROCESS = 0x00000008
        CREATE_NEW_PROCESS_GROUP = 0x00000200
        CREATE_NO_WINDOW = 0x08000000
        kwargs["creationflags"] = DETACHED_PROCESS | CREATE_NEW_PROCESS_GROUP | CREATE_NO_WINDOW
    else:
        kwargs["start_new_session"] = True
    return subprocess.Popen(cmd, **kwargs)


def ensure_report_server(port: int = DEFAULT_PORT, timeout: float = 5.0) -> bool:
    if is_report_server_healthy(port, require_index=True):
        return True
    # Upgrade older running report server process cleanly if it lacks /reports index support
    if is_report_server_healthy(port, require_index=False):
        try:
            import requests

            pid = requests.get(f"http://127.0.0.1:{port}/health", timeout=1.0).json().get("pid")
            if pid:
                _terminate_pid(int(pid))
                time.sleep(0.3)
        except Exception:
            pass
    _spawn_detached([sys.executable, __file__, "serve", "--port", str(port)], SERVER_LOG_PATH)
    deadline = time.monotonic() + timeout
    while time.monotonic() < deadline:
        if is_report_server_healthy(port, timeout=1.0, require_index=True):
            return True
        time.sleep(0.25)
    return is_report_server_healthy(port, timeout=1.0)


def ensure_quick_tunnel(port: int = DEFAULT_PORT, wait_seconds: float = 12.0) -> Optional[str]:
    """Ensure local server + Cloudflare Quick Tunnel are running and return public https:// URL."""
    if not ensure_report_server(port=port):
        log.warning("Could not start local report server on port %s", port)
        return None

    state = read_tunnel_state()
    if (
        state.get("public_url")
        and state.get("port") == port
        and _is_pid_alive(state.get("tunnel_pid"))
    ):
        if not state.get("index_token"):
            state["index_token"] = secrets.token_hex(16)
            write_tunnel_state(state)
        return str(state["public_url"]).rstrip("/")

    cloudflared_bin = find_cloudflared_binary()
    if not cloudflared_bin:
        log.info("cloudflared binary not found; falling back to localhost URL.")
        return None

    # Clean stale previous tunnel if any
    if state.get("tunnel_pid"):
        _terminate_pid(state.get("tunnel_pid"))

    os.makedirs(os.path.dirname(TUNNEL_LOG_PATH), exist_ok=True)
    # Truncate previous log so we read the fresh tunnel URL
    with open(TUNNEL_LOG_PATH, "w", encoding="utf-8") as f:
        f.write("")

    proc = _spawn_detached(
        [cloudflared_bin, "tunnel", "--url", f"http://127.0.0.1:{port}", "--no-autoupdate"],
        TUNNEL_LOG_PATH,
    )

    deadline = time.monotonic() + wait_seconds
    public_url: Optional[str] = None
    while time.monotonic() < deadline:
        if proc.poll() is not None:
            break
        try:
            with open(TUNNEL_LOG_PATH, "r", encoding="utf-8", errors="ignore") as f:
                text = f.read()
            match = TRYCLOUDFLARE_RE.search(text)
            if match:
                public_url = match.group(0).rstrip("/")
                break
        except OSError:
            pass
        time.sleep(0.35)

    if public_url:
        write_tunnel_state(
            {
                "public_url": public_url,
                "port": port,
                "tunnel_pid": proc.pid,
                "index_token": secrets.token_hex(16),
                "started_at": datetime.now(timezone.utc).isoformat(),
            }
        )
    return public_url


def stop_tunnel_and_server() -> Dict[str, Any]:
    state = read_tunnel_state()
    if state.get("tunnel_pid"):
        _terminate_pid(state.get("tunnel_pid"))
    if os.path.isfile(TUNNEL_STATE_PATH):
        try:
            os.remove(TUNNEL_STATE_PATH)
        except OSError:
            pass
    return {"stopped": True}


def get_public_report_url(filename: str, port: int = DEFAULT_PORT, start_tunnel: bool = True) -> Dict[str, Any]:
    ensure_report_server(port=port)
    public_base = ensure_quick_tunnel(port=port) if start_tunnel else None
    local_url = f"http://127.0.0.1:{port}/r/{filename}"
    public_url = f"{public_base}/r/{filename}" if public_base else None
    return {
        "local_url": local_url,
        "public_url": public_url,
        "best_url": public_url or local_url,
        "tunnel_base": public_base,
    }


def main(argv: Optional[list[str]] = None) -> int:
    logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(message)s")
    ap = argparse.ArgumentParser(prog="reporting.tunnel_host")
    ap.add_argument("command", choices=["serve", "start", "status", "stop"])
    ap.add_argument("--port", type=int, default=DEFAULT_PORT)
    args = ap.parse_args(argv)

    if args.command == "serve":
        run_report_server(port=args.port)
        return 0
    if args.command == "start":
        ok_srv = ensure_report_server(port=args.port)
        url = ensure_quick_tunnel(port=args.port) if ok_srv else None
        state = read_tunnel_state()
        idx_tok = state.get("index_token")
        print(
            json.dumps(
                {
                    "server_ok": ok_srv,
                    "public_url": url,
                    "index_url": f"{url}/reports?token={idx_tok}" if url and idx_tok else None,
                    "local_index_url": f"http://127.0.0.1:{args.port}/reports" if ok_srv else None,
                    "port": args.port,
                }
            )
        )
        return 0 if ok_srv else 1
    if args.command == "status":
        state = read_tunnel_state()
        alive = _is_pid_alive(state.get("tunnel_pid"))
        srv_ok = is_report_server_healthy(args.port)
        pub_url = str(state.get("public_url")).rstrip("/") if alive and state.get("public_url") else None
        idx_tok = state.get("index_token") if alive else None
        print(
            json.dumps(
                {
                    "server_ok": srv_ok,
                    "tunnel_alive": alive,
                    "public_url": pub_url,
                    "index_url": f"{pub_url}/reports?token={idx_tok}" if pub_url and idx_tok else None,
                    "local_index_url": f"http://127.0.0.1:{args.port}/reports" if srv_ok else None,
                    "port": args.port,
                    "cloudflared_installed": bool(find_cloudflared_binary()),
                }
            )
        )
        return 0
    if args.command == "stop":
        print(json.dumps(stop_tunnel_and_server()))
        return 0
    return 1


if __name__ == "__main__":
    sys.exit(main())
