import json
import os
import threading
import time
from typing import Any, Dict, Optional

_DEFAULT_EVENTS_FILE = os.path.join(
    os.path.dirname(os.path.dirname(os.path.abspath(__file__))),
    ".pipeline_events.jsonl",
)
PIPELINE_EVENTS_FILE = os.environ.get("PIPELINE_EVENTS_FILE") or _DEFAULT_EVENTS_FILE

_LOCK = threading.Lock()
_SEQ = 0


def reset_events(path: Optional[str] = None) -> None:
    """Truncates the JSONL events file at the start of a pipeline run."""
    global _SEQ
    target = path or PIPELINE_EVENTS_FILE
    with _LOCK:
        _SEQ = 0
        try:
            parent = os.path.dirname(target)
            if parent:
                os.makedirs(parent, exist_ok=True)
            with open(target, "w", encoding="utf-8") as f:
                f.write("")
        except Exception:
            pass


def emit_pipeline_event(
    stage: str,
    action: str,
    *,
    worker_id: Optional[str] = None,
    provider: Optional[str] = None,
    title: Optional[str] = None,
    company: Optional[str] = None,
    score: Optional[float] = None,
    count: Optional[int] = None,
    wait_seconds: Optional[float] = None,
    message: Optional[str] = None,
    meta: Optional[Dict[str, Any]] = None,
    path: Optional[str] = None,
) -> None:
    """Appends a single structured JSONL event for the 2D office visualizer. Never raises."""
    global _SEQ
    target = path or PIPELINE_EVENTS_FILE
    with _LOCK:
        _SEQ += 1
        payload: Dict[str, Any] = {
            "ts": round(time.time(), 3),
            "seq": _SEQ,
            "stage": stage,
            "action": action,
        }
        if worker_id:
            payload["workerId"] = worker_id
        if provider:
            payload["provider"] = provider
        if title:
            payload["title"] = str(title)[:120]
        if company:
            payload["company"] = str(company)[:80]
        if score is not None:
            payload["score"] = score
        if count is not None:
            payload["count"] = count
        if wait_seconds is not None:
            payload["waitSeconds"] = wait_seconds
        if message:
            payload["message"] = str(message)[:200]
        if meta:
            payload["meta"] = meta

        try:
            with open(target, "a", encoding="utf-8") as f:
                f.write(json.dumps(payload, ensure_ascii=False) + "\n")
                f.flush()
        except Exception:
            pass
