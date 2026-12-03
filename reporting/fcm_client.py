"""Firebase Cloud Messaging (HTTP v1) sender using a Service Account JSON."""

from __future__ import annotations

import json
import logging
import os
from typing import Any, Dict, List, Optional

ROOT_DIR = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
log = logging.getLogger("reporting.fcm")

FCM_SCOPE = "https://www.googleapis.com/auth/firebase.messaging"


def _load_service_account_info() -> Optional[Dict[str, Any]]:
    try:
        from dotenv import load_dotenv

        load_dotenv(os.path.join(ROOT_DIR, ".env"), override=True)
    except Exception:
        pass
    raw_json = os.getenv("FIREBASE_SERVICE_ACCOUNT_JSON", "").strip()
    if raw_json:
        try:
            data = json.loads(raw_json)
            if isinstance(data, dict) and data.get("project_id") and data.get("private_key"):
                return data
        except Exception as exc:
            log.warning("Invalid FIREBASE_SERVICE_ACCOUNT_JSON: %s", exc)

    file_ref = os.getenv("FIREBASE_SERVICE_ACCOUNT_FILE", "firebase_service_account.json").strip()
    candidate = file_ref if os.path.isabs(file_ref) else os.path.join(ROOT_DIR, file_ref)
    if os.path.isfile(candidate):
        try:
            with open(candidate, "r", encoding="utf-8") as f:
                data = json.load(f)
            if isinstance(data, dict) and data.get("project_id") and data.get("private_key"):
                return data
        except Exception as exc:
            log.warning("Could not read Firebase service account file %s: %s", candidate, exc)
    return None


def is_fcm_configured() -> bool:
    return _load_service_account_info() is not None


def _get_fcm_access_token(sa_info: Dict[str, Any]) -> tuple[str, str]:
    from google.auth.transport.requests import Request
    from google.oauth2 import service_account

    creds = service_account.Credentials.from_service_account_info(sa_info, scopes=[FCM_SCOPE])
    creds.refresh(Request())
    return str(creds.token), str(sa_info["project_id"])


def send_fcm_notification(
    db: Any,
    user_id: Any,
    *,
    title: str,
    body: str,
    url: str,
    report_id: str = "",
    process_type: str = "run",
    dry_run: bool = False,
) -> Dict[str, Any]:
    """Send FCM push notification to every registered device token for user_id."""
    if db is None:
        return {"configured": is_fcm_configured(), "sent": 0, "failed": 0, "reason": "no_db"}

    sa_info = _load_service_account_info()
    if not sa_info:
        return {"configured": False, "sent": 0, "failed": 0, "reason": "fcm_not_configured"}

    try:
        from bson import ObjectId

        uid = ObjectId(str(user_id)) if user_id is not None and ObjectId.is_valid(str(user_id)) else user_id
    except Exception:
        uid = user_id

    flt: Dict[str, Any] = {"userId": uid} if uid is not None else {}
    tokens: List[Dict[str, Any]] = list(db["fcm_tokens"].find(flt))
    if not tokens:
        return {"configured": True, "sent": 0, "failed": 0, "reason": "no_tokens"}

    if dry_run:
        log.info("[dry-run] would send FCM push to %d device(s): %s -> %s", len(tokens), title, url)
        return {"configured": True, "sent": len(tokens), "failed": 0, "dry_run": True}

    import requests

    try:
        access_token, project_id = _get_fcm_access_token(sa_info)
    except Exception as exc:
        log.warning("Failed to obtain FCM access token: %s", exc)
        return {"configured": True, "sent": 0, "failed": len(tokens), "error": str(exc)}

    endpoint = f"https://fcm.googleapis.com/v1/projects/{project_id}/messages:send"
    headers = {
        "Authorization": f"Bearer {access_token}",
        "Content-Type": "application/json; charset=utf-8",
    }

    sent = 0
    failed = 0
    removed = 0
    for doc in tokens:
        token = str(doc.get("token") or "").strip()
        if not token:
            continue
        payload: Dict[str, Any] = {
            "message": {
                "token": token,
                "notification": {"title": title[:120], "body": body[:240]},
                "data": {
                    "url": url,
                    "reportId": report_id,
                    "processType": process_type,
                },
            }
        }
        if url.startswith("https://"):
            payload["message"]["webpush"] = {"fcm_options": {"link": url}}

        try:
            resp = requests.post(endpoint, headers=headers, json=payload, timeout=15)
            if resp.status_code == 200:
                sent += 1
            else:
                failed += 1
                err_txt = resp.text[:400]
                log.warning("FCM send failed (%s): %s", resp.status_code, err_txt)
                if resp.status_code == 404 or "UNREGISTERED" in err_txt:
                    db["fcm_tokens"].delete_one({"_id": doc["_id"]})
                    removed += 1
        except Exception as exc:
            failed += 1
            log.warning("FCM request error: %s", exc)

    return {"configured": True, "sent": sent, "failed": failed, "removed": removed}
