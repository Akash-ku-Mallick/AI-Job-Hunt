"""One small Groq call that picks the person to email. Hard wall-clock timeout; never raises."""
import json
import os
import re
import sys
import threading
import time
from concurrent.futures import ThreadPoolExecutor, TimeoutError as FutureTimeout

GROQ_URL = "https://api.groq.com/openai/v1/chat/completions"
MODEL = "llama-3.1-8b-instant"
FALLBACK_MODEL = "openai/gpt-oss-20b"  # used when the key has no access to MODEL (Groq answers 404)
PASS2_TIMEOUT = 1.5
MAX_PEOPLE = 12

_pool = ThreadPoolExecutor(max_workers=4, thread_name_prefix="hr-finder-llm")
_local = threading.local()
_state_lock = threading.Lock()
_unavailable = set()  # models this key cannot use; learned once per process

SYSTEM = ("You choose the ONE person a job applicant should email about a job. Prefer a recruiter, talent "
          "acquisition or HR person; otherwise the hiring manager or a founder; an engineer only as a last resort. "
          "Prefer someone in the job's city. Reply with JSON only: "
          '{"pick": <number from the people list, or null>, '
          '"name": <full name of a contact person written in the job post who is not in the list, else null>, '
          '"title": <that person\'s title or null>, "reason": "<at most 15 words>"}. Never invent a name.')


def _api_key():
    return os.environ.get("GROQ_API_KEY", "").strip().strip("'\"")


def _session():
    s = getattr(_local, "session", None)
    if s is None:
        import requests
        s = _local.session = requests.Session()
    return s


ROTATION_FALLBACK = ("openai/gpt-oss-20b", "openai/gpt-oss-120b", "qwen/qwen3.8-27b")
RETRY_AFTER_MAX = 0.4          # a 429 is retried on the same model only when Groq asks for at most this wait
RATE_LIMIT_COOLDOWN = 20.0     # otherwise the model is skipped for this long
MODEL_CACHE_HOURS = 24
_cooldown = {}                 # model -> monotonic time until which it is rate limited
_working = []                  # [model] that answered last; tried first
_cache_loaded = []


def _rotation():
    """groq_client.GROQ_ROTATION_POOL when that module is already loaded (importing it here would cost
    pass-2 time); otherwise the same list as a constant."""
    mod = sys.modules.get("groq_client")
    try:
        return tuple(mod.GROQ_ROTATION_POOL) if mod is not None else ROTATION_FALLBACK
    except Exception:  # noqa: BLE001
        return ROTATION_FALLBACK


def _cache_path():
    import hashlib
    import tempfile
    tag = hashlib.sha256(_api_key().encode()).hexdigest()[:12]
    return os.path.join(tempfile.gettempdir(), f"hr_finder_groq_models_{tag}.json")


def _load_model_cache():
    """Which models this key can use is probed once and remembered for a day (also across processes)."""
    if _cache_loaded or len(_api_key()) < 20:
        return
    _cache_loaded.append(True)
    try:
        with open(_cache_path(), encoding="utf-8") as f:
            data = json.load(f)
        if time.time() - float(data.get("at") or 0) < MODEL_CACHE_HOURS * 3600:
            with _state_lock:
                _unavailable.update(data.get("unavailable") or [])
                if data.get("working") and not _working:
                    _working.append(data["working"])
    except Exception:  # noqa: BLE001
        pass


def _save_model_cache():
    try:
        with open(_cache_path(), "w", encoding="utf-8") as f:
            json.dump({"at": time.time(), "unavailable": sorted(_unavailable), "working": _working[0] if _working else None}, f)
    except Exception:  # noqa: BLE001
        pass


def reset_state():
    with _state_lock:
        _unavailable.clear()
        _cooldown.clear()
        del _working[:]
        _cache_loaded[:] = [True]  # tests: never read the on-disk cache


def models():
    """Usable models, best first: the one that worked last, the configured one, the fallback, the rotation pool.
    Models the key cannot use (404) are left out; rate-limited ones go to the back."""
    _load_model_cache()
    wanted = list(_working) + [os.environ.get("HR_FINDER_MODEL") or MODEL, FALLBACK_MODEL] + list(_rotation())
    now = time.monotonic()
    with _state_lock:
        out = [m for i, m in enumerate(wanted) if m and m not in _unavailable and m not in wanted[:i]]
        return [m for m in out if _cooldown.get(m, 0) <= now] + [m for m in out if _cooldown.get(m, 0) > now]


def _retry_after(resp):
    try:
        return float(resp.headers.get("retry-after"))
    except (TypeError, ValueError, AttributeError):
        return None


def _post(messages, timeout):
    """
    One answer inside `timeout`. 404 -> the model is remembered as unavailable and the next one is tried.
    429 -> one quick retry when Retry-After <= 0.4 s, otherwise the next model (rate limits are per model).
    """
    deadline = time.monotonic() + timeout
    last = "no Groq model available"
    for model in models():
        retried = False
        while True:
            left = deadline - time.monotonic()
            if left <= 0.05:
                raise RuntimeError(last)
            body = {"model": model, "messages": messages, "temperature": 0, "max_tokens": 120,
                    "response_format": {"type": "json_object"}}
            if model.startswith("openai/gpt-oss"):  # reasoning model: keep the thinking short, leave room for it
                body.update(reasoning_effort="low", max_tokens=400)
            resp = _session().post(GROQ_URL, timeout=(min(left, 1.0), left), json=body,
                                   headers={"Authorization": f"Bearer {_api_key()}", "Content-Type": "application/json"})
            if resp.status_code == 200:
                with _state_lock:
                    changed = _working[:1] != [model]
                    _working[:] = [model]
                if changed:
                    _save_model_cache()
                return resp.json()["choices"][0]["message"]["content"]
            last = f"Groq HTTP {resp.status_code}: {resp.text[:120]}"
            if resp.status_code == 429:
                wait = _retry_after(resp)
                room = deadline - time.monotonic() > (wait or 0) + 0.3
                if not retried and wait is not None and wait <= RETRY_AFTER_MAX and room:
                    retried = True
                    time.sleep(max(wait, 0.05))
                    continue
                with _state_lock:
                    _cooldown[model] = time.monotonic() + max(wait or 0, RATE_LIMIT_COOLDOWN)
                break  # next model
            if resp.status_code == 404 or any(x in resp.text for x in ("model_not_found", "does not exist", "decommissioned")):
                with _state_lock:
                    _unavailable.add(model)
                _save_model_cache()
                break  # next model
            raise RuntimeError(last)
    raise RuntimeError(last)


def _call_groq(messages, timeout):
    """Returns the raw JSON text. Tests replace this function."""
    if len(_api_key()) < 20:
        raise RuntimeError("GROQ_API_KEY is not set")
    return _post(messages, timeout)


def warm_up(timeout=3.0):
    """Open the TLS connection ahead of time (optional; long-running callers may call it once)."""
    def work():
        try:
            _session().get("https://api.groq.com/openai/v1/models", timeout=timeout,
                           headers={"Authorization": f"Bearer {_api_key()}"})
        except Exception:  # noqa: BLE001
            pass
    try:
        for _ in range(4):
            _pool.submit(work)
    except Exception:  # noqa: BLE001
        pass


def excerpt(text, limit=1200):
    """Head and tail of the post: contact details are usually at the end."""
    text = re.sub(r'[ \t]+', ' ', re.sub(r'\n{2,}', '\n', text or "")).strip()
    if len(text) <= limit:
        return text
    return text[:limit // 3] + "\n...\n" + text[-(2 * limit // 3):]


def build_messages(job, people, pattern=None, domain=None):
    lines = [f"{i + 1}. {p.get('name')} | {p.get('title') or 'title unknown'} | {p.get('location') or ''}".strip(" |")
             for i, p in enumerate(people[:MAX_PEOPLE])]
    user = (f"Company: {job.get('Company') or ''}\nJob: {job.get('Title') or ''}\nCity: {job.get('Location') or ''}\n"
            f"Company email pattern: {(pattern + '@' + domain) if pattern and domain else 'unknown'}\n"
            f"People:\n{chr(10).join(lines) if lines else '(none known)'}\n"
            f"Job post excerpt:\n{excerpt(job.get('Description') or job.get('description') or '')}")
    return [{"role": "system", "content": SYSTEM}, {"role": "user", "content": user}]


def pick_person(job, people, pattern=None, domain=None, timeout=PASS2_TIMEOUT):
    """
    -> {"index": int|None, "name": str|None, "title": str|None, "reason": str} or None when the model failed,
    timed out or answered nonsense. Returns within `timeout` seconds whatever the network does.
    """
    try:
        future = _pool.submit(_call_groq, build_messages(job, people, pattern, domain), timeout)
        raw = future.result(timeout=timeout)
        data = raw if isinstance(raw, dict) else json.loads(re.search(r'\{.*\}', raw, re.S).group(0))
    except FutureTimeout:
        print(f"[hr_finder] LLM timed out after {timeout}s", file=sys.stderr)
        return None
    except Exception as e:  # noqa: BLE001
        print(f"[hr_finder] LLM failed: {e}", file=sys.stderr)
        return None
    if not isinstance(data, dict):
        return None
    index = None
    try:
        n = int(data.get("pick"))
        if 1 <= n <= min(len(people), MAX_PEOPLE):
            index = n - 1
    except (TypeError, ValueError):
        pass
    name = data.get("name") if isinstance(data.get("name"), str) and data.get("name").strip() else None
    if index is None and not name:
        return None
    return {"index": index, "name": name.strip() if name else None,
            "title": data.get("title") if isinstance(data.get("title"), str) else None,
            "reason": str(data.get("reason") or "").strip()[:160]}
