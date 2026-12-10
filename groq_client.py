import os
import sys
import json
import re
import time
import threading
from datetime import datetime, timezone
import requests
from dotenv import load_dotenv

_rate_limit_tls = threading.local()
_active_user_tls = threading.local()


def set_rate_limit_callback(callback):
    """Registers an optional per-thread callback(wait_seconds) invoked during 429 backoff."""
    _rate_limit_tls.callback = callback


def set_active_user(user_id):
    """Bind the active user id for AI queue preference lookup & usage accounting on this thread."""
    _active_user_tls.user_id = str(user_id) if user_id else None


def get_active_user():
    uid = getattr(_active_user_tls, "user_id", None) or os.getenv("JOB_HUNT_USER_ID", "").strip()
    return uid or None

if hasattr(sys.stdout, "reconfigure") and sys.stdout.encoding != "utf-8":
    try:
        sys.stdout.reconfigure(encoding="utf-8")
    except Exception:
        pass
if hasattr(sys.stderr, "reconfigure") and sys.stderr.encoding != "utf-8":
    try:
        sys.stderr.reconfigure(encoding="utf-8")
    except Exception:
        pass

load_dotenv()

DEFAULT_MODEL = os.getenv("OLLAMA_MODEL", "llama3.2")
GROQ_API_KEY = os.getenv("GROQ_API_KEY", "").strip().strip("'\"")
GROQ_API_URL = "https://api.groq.com/openai/v1/chat/completions"

OPENROUTER_API_KEY = os.getenv("OPENROUTER_API_KEY", "").strip().strip("'\"")
OPENROUTER_API_URL = "https://openrouter.ai/api/v1/chat/completions"
OPENROUTER_SITE_URL = os.getenv("OPENROUTER_SITE_URL", "http://localhost:3000").strip()
OPENROUTER_SITE_NAME = os.getenv("OPENROUTER_SITE_NAME", "AI Job Hunt Agent").strip()
AI_PROVIDER = os.getenv("AI_PROVIDER", "auto").strip().lower()

AI_MODELS_COLLECTION = "ai_models"
AI_USAGE_COLLECTION = "ai_usage_logs"
_CACHE_LOCK = threading.Lock()
_CATALOG_CACHE = {"ts": 0.0, "data": None}
_CATALOG_SEED_DONE = False
_USAGE_INDEX_DONE = False
_USER_QUEUE_CACHE = {}  # uid -> (ts, queue_or_none)

DEFAULT_AI_MODELS = [
    {"id": "openai/gpt-oss-120b", "name": "OpenAI GPT-OSS 120B", "provider": "groq", "badge": "500 t/s", "contextWindow": 131072, "latencyMs": None, "throughputTps": 500, "pricing": "$0.33 / $0.71", "inputCostPer1M": 0.33, "outputCostPer1M": 0.71, "recommended": True, "available": True, "sortOrder": 1, "description": "131k context, ~500 t/s, $0.33/$0.71 per 1M (250K TPM / 1K RPM). Flagship open-weight Groq model."},
    {"id": "openai/gpt-oss-20b", "name": "OpenAI GPT-OSS 20B", "provider": "groq", "badge": "1000 t/s", "contextWindow": 131072, "latencyMs": None, "throughputTps": 1000, "pricing": "$0.17 / $0.36", "inputCostPer1M": 0.17, "outputCostPer1M": 0.36, "recommended": True, "available": True, "sortOrder": 2, "description": "131k context, ~1000 t/s, $0.17/$0.36 per 1M (250K TPM). Ultra-fast Groq reasoning model."},
    {"id": "openai/gpt-oss-safeguard-20b", "name": "Safety GPT OSS 20B", "provider": "groq", "badge": "1000 t/s · Preview", "contextWindow": 131072, "latencyMs": None, "throughputTps": 1000, "pricing": "$0.17 / $0.36", "inputCostPer1M": 0.17, "outputCostPer1M": 0.36, "recommended": False, "available": True, "sortOrder": 3, "description": "131k context, ~1000 t/s, $0.17/$0.36 per 1M (150K TPM). Safety-tuned GPT OSS 20B preview."},
    {"id": "qwen/qwen3.8-27b", "name": "Qwen 3.8 27B", "provider": "groq", "badge": "450 t/s · Preview", "contextWindow": 131072, "latencyMs": None, "throughputTps": 450, "pricing": "$0.80 / $4.00", "inputCostPer1M": 0.8, "outputCostPer1M": 4.0, "recommended": False, "available": True, "sortOrder": 4, "description": "131k context, ~450 t/s, $0.80/$4.00 per 1M (250K TPM). Concise structured outputs via Groq."},
    {"id": "llama-3.3-70b-versatile", "name": "Llama 3.3 70B Versatile", "provider": "groq", "badge": "280 t/s · Enterprise", "contextWindow": 131072, "latencyMs": None, "throughputTps": 280, "pricing": "Enterprise", "inputCostPer1M": None, "outputCostPer1M": None, "recommended": False, "available": True, "sortOrder": 5, "description": "131k context (32k max output), ~280 t/s. Groq Enterprise production model."},
    {"id": "llama-3.1-8b-instant", "name": "Llama 3.1 8B Instant", "provider": "groq", "badge": "560 t/s · Enterprise", "contextWindow": 131072, "latencyMs": None, "throughputTps": 560, "pricing": "Enterprise", "inputCostPer1M": None, "outputCostPer1M": None, "recommended": False, "available": True, "sortOrder": 6, "description": "131k context, ~560 t/s. Groq Enterprise high-speed 8B model."},
    {"id": "meta-models/muse-spark-open", "name": "Muse Spark Open", "provider": "groq", "badge": "350 t/s · Enterprise", "contextWindow": 131072, "latencyMs": None, "throughputTps": 350, "pricing": "Enterprise", "inputCostPer1M": None, "outputCostPer1M": None, "recommended": False, "available": True, "sortOrder": 7, "description": "131k context, ~350 t/s. Meta Muse Spark preview model on Groq Enterprise."},
    {"id": "minimaxai/minimax-m2.7", "name": "MiniMax M2.7", "provider": "groq", "badge": "260 t/s · Enterprise", "contextWindow": 196608, "latencyMs": None, "throughputTps": 260, "pricing": "Enterprise", "inputCostPer1M": None, "outputCostPer1M": None, "recommended": False, "available": True, "sortOrder": 8, "description": "196k context (131k max output), ~260 t/s. MiniMax M2.7 preview on Groq Enterprise."},
    {"id": "openai/gpt-4o-mini", "name": "OpenAI GPT-4o-mini", "provider": "openrouter", "badge": "Balanced JSON", "contextWindow": 128000, "latencyMs": 509, "throughputTps": 62, "pricing": "$0.15 / $0.60", "inputCostPer1M": 0.15, "outputCostPer1M": 0.6, "recommended": True, "available": True, "sortOrder": 9, "description": "128k context, ~509ms / 62 t/s, $0.15/$0.60 per 1M. Reliable strict JSON output."},
    {"id": "meta-llama/llama-3.3-70b-instruct", "name": "Meta Llama 3.3 70B Instruct", "provider": "openrouter", "badge": "Smart Value", "contextWindow": 131072, "latencyMs": 554, "throughputTps": 16, "pricing": "$0.10 / $0.32", "inputCostPer1M": 0.1, "outputCostPer1M": 0.32, "recommended": True, "available": True, "sortOrder": 10, "description": "131k context, ~554ms, $0.10/$0.32 per 1M. High-quality matching and outreach drafting."},
    {"id": "amazon/nova-micro-v1", "name": "Amazon Nova Micro 1.0", "provider": "openrouter", "badge": "Ultra Fast", "contextWindow": 128000, "latencyMs": 374, "throughputTps": 172, "pricing": "$0.035 / $0.14", "inputCostPer1M": 0.035, "outputCostPer1M": 0.14, "recommended": True, "available": True, "sortOrder": 11, "description": "128k context, ~374ms / 172 t/s, $0.035/$0.14 per 1M. Ideal for fast high-volume scoring."},
    {"id": "amazon/nova-lite-v1", "name": "Amazon Nova Lite 1.0", "provider": "openrouter", "badge": "300k Context", "contextWindow": 300000, "latencyMs": 759, "throughputTps": 37, "pricing": "$0.06 / $0.24", "inputCostPer1M": 0.06, "outputCostPer1M": 0.24, "recommended": False, "available": True, "sortOrder": 12, "description": "300k context, ~759ms / 37 t/s, $0.06/$0.24 per 1M. Handles extra-long JDs cleanly."},
    {"id": "amazon/nova-pro-v1", "name": "Amazon Nova Pro 1.0", "provider": "openrouter", "badge": "300k Pro", "contextWindow": 300000, "latencyMs": 597, "throughputTps": 77, "pricing": "$0.80 / $3.20", "inputCostPer1M": 0.8, "outputCostPer1M": 3.2, "recommended": False, "available": True, "sortOrder": 13, "description": "300k context, ~597ms / 77 t/s, $0.80/$3.20 per 1M. Deep reasoning across large documents."},
    {"id": "qwen/qwen-2.5-72b-instruct", "name": "Qwen 2.5 72B Instruct", "provider": "openrouter", "badge": "72B Fast", "contextWindow": 32768, "latencyMs": 331, "throughputTps": 36, "pricing": "$0.36 / $0.40", "inputCostPer1M": 0.36, "outputCostPer1M": 0.4, "recommended": False, "available": True, "sortOrder": 14, "description": "32k context, ~331ms / 36 t/s, $0.36/$0.40 per 1M. Strong structured reasoning."},
    {"id": "qwen/qwen-2.5-coder-32b-instruct", "name": "Qwen 2.5 Coder 32B Instruct", "provider": "openrouter", "badge": "Tech Roles", "contextWindow": 32768, "latencyMs": 307, "throughputTps": 42, "pricing": "$0.66 / $1.00", "inputCostPer1M": 0.66, "outputCostPer1M": 1.0, "recommended": False, "available": True, "sortOrder": 15, "description": "32k context, ~307ms / 42 t/s, $0.66/$1.00 per 1M. Strong on technical stack matching."},
    {"id": "mistralai/mistral-nemo", "name": "Mistral Nemo", "provider": "openrouter", "badge": "Lowest Cost", "contextWindow": 131072, "latencyMs": 673, "throughputTps": 64, "pricing": "$0.017 / $0.023", "inputCostPer1M": 0.01748, "outputCostPer1M": 0.0228, "recommended": False, "available": True, "sortOrder": 16, "description": "131k context, ~673ms / 64 t/s, $0.017/$0.023 per 1M. Lowest-cost cloud option."},
    {"id": "meta-llama/llama-3.1-8b-instruct", "name": "Meta Llama 3.1 8B Instruct", "provider": "openrouter", "badge": "Budget Fast", "contextWindow": 131072, "latencyMs": 518, "throughputTps": 85, "pricing": "$0.02 / $0.04", "inputCostPer1M": 0.02, "outputCostPer1M": 0.04, "recommended": False, "available": True, "sortOrder": 17, "description": "131k context, ~518ms / 85 t/s, $0.02/$0.04 per 1M. Ultra-cheap fast filtering."},
    {"id": "meta-llama/llama-3.1-70b-instruct", "name": "Meta Llama 3.1 70B Instruct", "provider": "openrouter", "badge": "High Speed 70B", "contextWindow": 131072, "latencyMs": 468, "throughputTps": 104, "pricing": "$0.72 / $0.72", "inputCostPer1M": 0.72, "outputCostPer1M": 0.72, "recommended": False, "available": True, "sortOrder": 18, "description": "131k context, ~468ms / 104 t/s, $0.72/$0.72 per 1M."},
    {"id": "meta-llama/llama-3.2-3b-instruct", "name": "Meta Llama 3.2 3B Instruct", "provider": "openrouter", "badge": "183 t/s", "contextWindow": 131072, "latencyMs": 198, "throughputTps": 183, "pricing": "$0.05 / $0.33", "inputCostPer1M": 0.05, "outputCostPer1M": 0.33, "recommended": False, "available": True, "sortOrder": 19, "description": "131k context, ~198ms / 183 t/s, $0.05/$0.33 per 1M. Lowest latency small model."},
    {"id": "openai/gpt-4o", "name": "OpenAI GPT-4o", "provider": "openrouter", "badge": "Flagship", "contextWindow": 128000, "latencyMs": 807, "throughputTps": 58, "pricing": "$2.50 / $10.00", "inputCostPer1M": 2.5, "outputCostPer1M": 10.0, "recommended": False, "available": True, "sortOrder": 20, "description": "128k context, ~807ms / 58 t/s, $2.50/$10.00 per 1M. Frontier quality for high-stakes outreach."},
    {"id": "openai/gpt-4o-2024-11-20", "name": "OpenAI GPT-4o (2024-11-20)", "provider": "openrouter", "badge": "Snapshot", "contextWindow": 128000, "latencyMs": None, "throughputTps": None, "pricing": "$2.50 / $10.00", "inputCostPer1M": 2.5, "outputCostPer1M": 10.0, "recommended": False, "available": True, "sortOrder": 21, "description": "128k context, $2.50/$10.00 per 1M. Pinned November 2024 GPT-4o snapshot."},
    {"id": "openai/gpt-4o-2024-08-06", "name": "OpenAI GPT-4o (2024-08-06)", "provider": "openrouter", "badge": "Snapshot", "contextWindow": 128000, "latencyMs": None, "throughputTps": None, "pricing": "$2.50 / $10.00", "inputCostPer1M": 2.5, "outputCostPer1M": 10.0, "recommended": False, "available": True, "sortOrder": 22, "description": "128k context, $2.50/$10.00 per 1M. Pinned August 2024 GPT-4o snapshot."},
    {"id": "openai/gpt-4o-2024-05-13", "name": "OpenAI GPT-4o (2024-05-13)", "provider": "openrouter", "badge": "Legacy 4o", "contextWindow": 128000, "latencyMs": 1700, "throughputTps": 71, "pricing": "$5.00 / $15.00", "inputCostPer1M": 5.0, "outputCostPer1M": 15.0, "recommended": False, "available": True, "sortOrder": 23, "description": "128k context, ~1.7s / 71 t/s, $5.00/$15.00 per 1M."},
    {"id": "openai/gpt-4o-mini-2024-07-18", "name": "OpenAI GPT-4o-mini (2024-07-18)", "provider": "openrouter", "badge": "Pinned Mini", "contextWindow": 128000, "latencyMs": 522, "throughputTps": 61, "pricing": "$0.15 / $0.60", "inputCostPer1M": 0.15, "outputCostPer1M": 0.6, "recommended": False, "available": True, "sortOrder": 24, "description": "128k context, ~522ms / 61 t/s, $0.15/$0.60 per 1M."},
    {"id": "cohere/command-r-08-2024", "name": "Cohere Command R (08-2024)", "provider": "openrouter", "badge": "Cohere", "contextWindow": 128000, "latencyMs": 370, "throughputTps": 17, "pricing": "$0.15 / $0.60", "inputCostPer1M": 0.15, "outputCostPer1M": 0.6, "recommended": False, "available": True, "sortOrder": 25, "description": "128k context, ~370ms / 17 t/s, $0.15/$0.60 per 1M."},
    {"id": "cohere/command-r-plus-08-2024", "name": "Cohere Command R+ (08-2024)", "provider": "openrouter", "badge": "Cohere Pro", "contextWindow": 128000, "latencyMs": 278, "throughputTps": 44, "pricing": "$2.50 / $10.00", "inputCostPer1M": 2.5, "outputCostPer1M": 10.0, "recommended": False, "available": True, "sortOrder": 26, "description": "128k context, ~278ms / 44 t/s, $2.50/$10.00 per 1M."},
    {"id": "google/gemma-2-27b-it", "name": "Google Gemma 2 27B", "provider": "openrouter", "badge": "Gemma 2", "contextWindow": 8192, "latencyMs": 1500, "throughputTps": 26, "pricing": "$0.65 / $0.65", "inputCostPer1M": 0.65, "outputCostPer1M": 0.65, "recommended": False, "available": True, "sortOrder": 27, "description": "8k context, ~1.5s / 26 t/s, $0.65/$0.65 per 1M."},
    {"id": "thedrummer/unslopnemo-12b", "name": "TheDrummer UnslopNemo 12B", "provider": "openrouter", "badge": "1M Context", "contextWindow": 1024000, "latencyMs": 548, "throughputTps": 40, "pricing": "$0.40 / $0.40", "inputCostPer1M": 0.4, "outputCostPer1M": 0.4, "recommended": False, "available": True, "sortOrder": 28, "description": "1M context, ~548ms / 40 t/s, $0.40/$0.40 per 1M."},
    {"id": "sao10k/l3-lunaris-8b", "name": "Sao10K Llama 3 8B Lunaris", "provider": "openrouter", "badge": "8B Creative", "contextWindow": 8192, "latencyMs": None, "throughputTps": None, "pricing": "$0.04 / $0.05", "inputCostPer1M": 0.04, "outputCostPer1M": 0.05, "recommended": False, "available": True, "sortOrder": 29, "description": "8k context, $0.04/$0.05 per 1M."},
    {"id": "gryphe/mythomax-l2-13b", "name": "MythoMax 13B", "provider": "openrouter", "badge": "Creative 13B", "contextWindow": 4096, "latencyMs": None, "throughputTps": None, "pricing": "$0.08 / $0.11", "inputCostPer1M": 0.08, "outputCostPer1M": 0.11, "recommended": False, "available": True, "sortOrder": 30, "description": "4k context, $0.08/$0.11 per 1M."},
    {"id": "llama3.2", "name": "Llama 3.2 (Local)", "provider": "ollama", "badge": "Offline", "contextWindow": 131072, "latencyMs": None, "throughputTps": None, "pricing": "Free (Local)", "inputCostPer1M": 0, "outputCostPer1M": 0, "recommended": False, "available": True, "sortOrder": 31, "description": "Runs locally via Ollama at $0 cost when no cloud key is active or as last-resort fallback."},
]


def _build_catalog_from_models(models):
    groq_pool = [m["id"] for m in models if m.get("provider") == "groq" and m.get("available", True)] or [
        "openai/gpt-oss-120b", "openai/gpt-oss-20b", "qwen/qwen3.8-27b"
    ]
    or_rec = [m["id"] for m in models if m.get("provider") == "openrouter" and m.get("available", True) and m.get("recommended")]
    or_all = [m["id"] for m in models if m.get("provider") == "openrouter" and m.get("available", True)]
    or_pool = or_rec or or_all or ["openai/gpt-4o-mini", "meta-llama/llama-3.3-70b-instruct", "amazon/nova-micro-v1", "qwen/qwen-2.5-72b-instruct"]
    return {
        "defaultModel": groq_pool[0],
        "defaultOpenRouterModel": or_pool[0],
        "rotationPools": {"groq": groq_pool, "openrouter": or_pool},
        "models": models,
    }


def load_ai_models_catalog(db=None):
    """Load AI models catalog from MongoDB `ai_models` (cached 60s), syncing any newly added defaults once."""
    global _CATALOG_SEED_DONE
    use_cache = db is None
    if use_cache:
        with _CACHE_LOCK:
            if _CATALOG_CACHE["data"] is not None and (time.monotonic() - _CATALOG_CACHE["ts"]) < 60.0:
                return _CATALOG_CACHE["data"]

    try:
        if db is None:
            import mongo_client
            db = mongo_client.get_db()
        if db is not None:
            coll = db[AI_MODELS_COLLECTION]
            if not _CATALOG_SEED_DONE or not use_cache:
                coll.create_index("id", unique=True)
                if coll.count_documents({}) < len(DEFAULT_AI_MODELS):
                    for m in DEFAULT_AI_MODELS:
                        if hasattr(coll, "update_one"):
                            coll.update_one({"id": m["id"]}, {"$setOnInsert": dict(m)}, upsert=True)
                    if coll.count_documents({}) == 0:
                        coll.insert_many([dict(m) for m in DEFAULT_AI_MODELS])
                if use_cache:
                    _CATALOG_SEED_DONE = True
            rows = list(coll.find({}, {"_id": 0}).sort([("sortOrder", 1), ("name", 1)]))
            if rows:
                built = _build_catalog_from_models(rows)
                if use_cache:
                    with _CACHE_LOCK:
                        _CATALOG_CACHE["ts"] = time.monotonic()
                        _CATALOG_CACHE["data"] = built
                return built
    except Exception:
        pass
    return _build_catalog_from_models([dict(m) for m in DEFAULT_AI_MODELS])


def fetch_groq_live_models():
    """Fetch currently active models directly from GroqCloud `/openai/v1/models` when GROQ_API_KEY is set."""
    if not _key_configured(GROQ_API_KEY):
        return []
    try:
        resp = requests.get(
            "https://api.groq.com/openai/v1/models",
            headers={"Authorization": f"Bearer {GROQ_API_KEY}", "Content-Type": "application/json"},
            timeout=10,
        )
        if resp.status_code == 200:
            return (resp.json() or {}).get("data") or []
    except Exception:
        pass
    return []


def list_available_models(provider=None, include_all=False, db=None):
    """Return AI models from MongoDB catalog (falling back to defaults if DB unavailable)."""
    catalog = load_ai_models_catalog(db=db)
    models = list(catalog.get("models") or [])
    if provider:
        models = [m for m in models if m.get("provider") == provider]
    if not include_all:
        models = [m for m in models if m.get("available", True)]
    return models


DEFAULT_GROQ_MODEL = "openai/gpt-oss-120b"
GROQ_MODEL = os.getenv("GROQ_MODEL", DEFAULT_GROQ_MODEL)
DEFAULT_OPENROUTER_MODEL = "openai/gpt-4o-mini"
OPENROUTER_MODEL = os.getenv("OPENROUTER_MODEL", DEFAULT_OPENROUTER_MODEL).strip() or DEFAULT_OPENROUTER_MODEL

OPENROUTER_MODELS = {m["id"] for m in DEFAULT_AI_MODELS if m.get("provider") == "openrouter"}
OPENROUTER_ROTATION_POOL = [
    m["id"] for m in DEFAULT_AI_MODELS if m.get("provider") == "openrouter" and m.get("recommended")
] or ["openai/gpt-4o-mini", "meta-llama/llama-3.3-70b-instruct", "amazon/nova-micro-v1", "qwen/qwen-2.5-72b-instruct"]

GROQ_MODEL_MAP = {
    # Deprecated / decommissioned Groq models
    "groq/compound-mini": "openai/gpt-oss-120b",
    "groq/compound": "openai/gpt-oss-120b",
    "compound-mini": "openai/gpt-oss-120b",
    "compound": "openai/gpt-oss-120b",
    # Enterprise-only IDs mapped to accessible high-speed models on developer key
    "llama-3.1-8b-instant": "openai/gpt-oss-120b",
    "llama-3.3-70b-versatile": "openai/gpt-oss-120b",
    # Local ollama names mapped to Groq cloud equivalents
    "llama3.2": "openai/gpt-oss-120b",
    "llama3.1": "openai/gpt-oss-120b",
    "llama3": "openai/gpt-oss-120b",
}

def safe_parse_json(content):
    """
    Safely parses JSON string even if wrapped in markdown code blocks,
    preceded by commentary, or returned as a JSON array instead of an object.
    Always returns a dictionary.
    """
    if not content:
        return {}
    if isinstance(content, dict):
        return content
    if isinstance(content, list):
        merged = {}
        for item in content:
            if isinstance(item, dict):
                merged.update(item)
            elif isinstance(item, str) and not merged.get("reasoning"):
                merged["reasoning"] = item
        return merged

    cleaned = str(content).strip()
    if cleaned.startswith("```"):
        cleaned = re.sub(r"^```(?:json)?\s*", "", cleaned)
        cleaned = re.sub(r"\s*```$", "", cleaned)
        cleaned = cleaned.strip()

    try:
        data = json.loads(cleaned)
    except Exception:
        # Fallback regex extraction of outer JSON { ... } or [ ... ]
        m = re.search(r"(\{.*\}|\[.*\])", cleaned, re.DOTALL)
        if m:
            try:
                data = json.loads(m.group(1))
            except Exception:
                return {}
        else:
            return {}

    if isinstance(data, list):
        merged = {}
        for item in data:
            if isinstance(item, dict):
                merged.update(item)
            elif isinstance(item, str) and not merged.get("reasoning"):
                merged["reasoning"] = item
        return merged

    return data if isinstance(data, dict) else {}

def get_ollama_url():
    base = os.getenv("OLLAMA_URL") or os.getenv("OLLAMA_HOST", "http://localhost:11434")
    if not base.startswith("http://") and not base.startswith("https://"):
        base = f"http://{base}"
    return base if base.endswith("/api/chat") else f"{base.rstrip('/')}/api/chat"

OLLAMA_URL = get_ollama_url()

# Groq rate limits are per model, so on a 429 we rotate through these before giving up.
GROQ_ROTATION_POOL = ["openai/gpt-oss-120b", "openai/gpt-oss-20b", "qwen/qwen3.8-27b"]
GROQ_MAX_ATTEMPTS = 9
GROQ_MAX_BACKOFF_SECONDS = 30.0
OPENROUTER_MAX_ATTEMPTS = 6


def _key_configured(key, prefix="your_"):
    return bool(key and len(key) > 20 and not str(key).startswith(prefix))


def is_openrouter_model(model_name):
    """True when `model_name` identifies an OpenRouter model rather than Groq or Ollama."""
    if not model_name:
        return False
    m = str(model_name).strip()
    if m.startswith("openrouter/"):
        return True
    if m in OPENROUTER_MODELS:
        return True
    if any(m.startswith(p) for p in ("amazon/", "mistralai/", "cohere/", "google/", "thedrummer/", "sao10k/", "gryphe/", "anthropic/")):
        return True
    if m.startswith("openai/gpt-4"):
        return True
    if m.startswith("meta-llama/") and "-instruct" in m:
        return True
    if m.startswith("qwen/qwen-2.5"):
        return True
    return False


def _call_groq_cloud(messages, chosen, format_json, temperature, timeout, max_tokens, reasoning_effort):
    if not _key_configured(GROQ_API_KEY):
        return None
    if is_openrouter_model(chosen):
        active_model = GROQ_MODEL
    else:
        active_model = GROQ_MODEL_MAP.get(chosen, chosen)
    if active_model not in GROQ_ROTATION_POOL and "/" not in str(active_model):
        active_model = DEFAULT_GROQ_MODEL
    rotation = [active_model] + [m for m in GROQ_ROTATION_POOL if m != active_model]

    headers = {
        "Authorization": f"Bearer {GROQ_API_KEY}",
        "Content-Type": "application/json",
    }
    last_error = ""
    for attempt in range(GROQ_MAX_ATTEMPTS):
        current_model = rotation[attempt % len(rotation)]
        body = {
            "model": current_model,
            "messages": messages,
            "temperature": temperature,
            "max_tokens": max_tokens,
        }
        if format_json:
            body["response_format"] = {"type": "json_object"}
        if reasoning_effort and current_model.startswith("openai/gpt-oss"):
            body["reasoning_effort"] = reasoning_effort
        try:
            resp = requests.post(GROQ_API_URL, headers=headers, json=body, timeout=timeout)
        except Exception as e:
            last_error = f"request failed: {e}"
            print(f"[Groq Cloud] {current_model} {last_error}", file=sys.stderr)
            continue

        if resp.status_code == 200:
            data = resp.json()
            content = data.get("choices", [{}])[0].get("message", {}).get("content", "").strip()
            if content:
                _record_ai_usage("groq", current_model, data.get("usage"))
                return content
            last_error = "empty response"
            continue

        if resp.status_code == 429:
            try:
                retry_after = float(resp.headers.get("retry-after", "5"))
            except Exception:
                retry_after = 5.0
            last_error = "rate limited (429)"
            if (attempt + 1) % len(rotation) == 0:
                wait = min(max(retry_after, 2.0), GROQ_MAX_BACKOFF_SECONDS)
                print(f"[Groq Cloud] All models rate limited. Waiting {wait:.0f}s...", file=sys.stderr)
                cb = getattr(_rate_limit_tls, "callback", None)
                if callable(cb):
                    try:
                        cb(wait)
                    except Exception:
                        pass
                time.sleep(wait)
            continue

        last_error = f"status {resp.status_code}: {resp.text[:200]}"
        print(f"[Groq Cloud] {current_model} {last_error}", file=sys.stderr)
        if resp.status_code in (400, 401, 403, 404):
            break

    print(f"[Groq Cloud] Giving up after {GROQ_MAX_ATTEMPTS} attempts ({last_error}). Trying fallback engine.", file=sys.stderr)
    return None


def _call_openrouter(messages, chosen, format_json, temperature, timeout, max_tokens):
    if not _key_configured(OPENROUTER_API_KEY):
        return None
    primary = chosen if is_openrouter_model(chosen) else OPENROUTER_MODEL
    if primary.startswith("openrouter/"):
        primary = primary[len("openrouter/"):]
    rotation = [primary] + [m for m in OPENROUTER_ROTATION_POOL if m != primary]

    headers = {
        "Authorization": f"Bearer {OPENROUTER_API_KEY}",
        "HTTP-Referer": OPENROUTER_SITE_URL or "http://localhost:3000",
        "X-Title": OPENROUTER_SITE_NAME or "AI Job Hunt Agent",
        "Content-Type": "application/json",
    }
    last_error = ""
    use_json_format = bool(format_json)
    attempts = min(OPENROUTER_MAX_ATTEMPTS, len(rotation) * 2)

    for attempt in range(attempts):
        current_model = rotation[attempt % len(rotation)]
        body = {
            "model": current_model,
            "messages": messages,
            "temperature": temperature,
            "max_tokens": max_tokens,
        }
        if use_json_format:
            body["response_format"] = {"type": "json_object"}
        try:
            resp = requests.post(OPENROUTER_API_URL, headers=headers, json=body, timeout=timeout)
        except Exception as e:
            last_error = f"request failed: {e}"
            print(f"[OpenRouter] {current_model} {last_error}", file=sys.stderr)
            continue

        if resp.status_code == 200:
            data = resp.json()
            content = data.get("choices", [{}])[0].get("message", {}).get("content", "").strip()
            if content:
                _record_ai_usage("openrouter", current_model, data.get("usage"))
                return content
            last_error = "empty response"
            continue

        if resp.status_code == 429:
            try:
                retry_after = float(resp.headers.get("retry-after", "3"))
            except Exception:
                retry_after = 3.0
            last_error = "rate limited (429)"
            if (attempt + 1) % len(rotation) == 0:
                wait = min(max(retry_after, 1.5), GROQ_MAX_BACKOFF_SECONDS)
                cb = getattr(_rate_limit_tls, "callback", None)
                if callable(cb):
                    try:
                        cb(wait)
                    except Exception:
                        pass
                time.sleep(wait)
            continue

        last_error = f"status {resp.status_code}: {resp.text[:200]}"
        print(f"[OpenRouter] {current_model} {last_error}", file=sys.stderr)
        if resp.status_code in (401, 402, 403):
            break
        if resp.status_code == 400 and use_json_format:
            # Some OpenRouter upstreams reject `response_format`; retry without strict mode
            use_json_format = False
            continue

    print(f"[OpenRouter] Giving up ({last_error}). Trying local Ollama.", file=sys.stderr)
    return None


def provider_for_model(model_id, catalog_by_id=None):
    """Resolve provider ('groq' | 'openrouter' | 'ollama') for a model ID."""
    if not model_id:
        return "groq"
    m = str(model_id).strip()
    if catalog_by_id and m in catalog_by_id:
        p = catalog_by_id[m].get("provider")
        if p in ("groq", "openrouter", "ollama"):
            return p
    if is_openrouter_model(m):
        return "openrouter"
    if m == DEFAULT_MODEL or m.startswith("ollama:") or m in ("llama3.2", "llama3.1", "llama3", "mistral", "phi3", "gemma2"):
        return "ollama"
    return "groq"


def resolve_user_ai_queue(user_id=None, db=None):
    """Return the user's ordered aiModelQueue from MongoDB `users` (cached 15s), else None."""
    uid_str = str(user_id or get_active_user() or "").strip()
    if not uid_str:
        return None
    use_cache = db is None
    if use_cache:
        with _CACHE_LOCK:
            cached = _USER_QUEUE_CACHE.get(uid_str)
            if cached and (time.monotonic() - cached[0]) < 15.0:
                return list(cached[1]) if cached[1] else None

    try:
        if db is None:
            import mongo_client
            db = mongo_client.get_db()
        if db is None:
            return None
        from bson import ObjectId
        oid = ObjectId(uid_str) if ObjectId.is_valid(uid_str) else uid_str
        user = db["users"].find_one({"_id": oid}, {"aiModelQueue": 1})
        q = (user or {}).get("aiModelQueue")
        cleaned = [str(x).strip() for x in q if isinstance(x, str) and str(x).strip()] if isinstance(q, list) else []
        res = cleaned or None
        if use_cache:
            with _CACHE_LOCK:
                if len(_USER_QUEUE_CACHE) > 256:
                    _USER_QUEUE_CACHE.clear()
                _USER_QUEUE_CACHE[uid_str] = (time.monotonic(), res)
        return list(res) if res else None
    except Exception:
        pass
    return None


def _record_ai_usage(provider, model_id, usage_data, db=None, catalog_by_id=None, user_id=None):
    """Persist token + USD cost entry in MongoDB `ai_usage_logs` for credit/spend tracking."""
    global _USAGE_INDEX_DONE
    try:
        if db is None:
            import mongo_client
            db = mongo_client.get_db()
        if db is None:
            return
        usage = usage_data if isinstance(usage_data, dict) else {}
        pt = max(0, int(usage.get("prompt_tokens") or usage.get("prompt_eval_count") or 0))
        ct = max(0, int(usage.get("completion_tokens") or usage.get("eval_count") or 0))
        tt = max(0, int(usage.get("total_tokens") or (pt + ct)))
        meta = (catalog_by_id or {}).get(model_id) or {}
        in_rate = float(meta.get("inputCostPer1M") or 0)
        out_rate = float(meta.get("outputCostPer1M") or 0)
        cost_usd = round(((pt / 1_000_000.0) * in_rate) + ((ct / 1_000_000.0) * out_rate), 8)
        doc = {
            "provider": str(provider or "other")[:32],
            "model": str(model_id or "")[:128],
            "promptTokens": pt,
            "completionTokens": ct,
            "totalTokens": tt,
            "costUsd": cost_usd,
            "createdAt": datetime.now(timezone.utc).replace(tzinfo=None),
        }
        uid_str = str(user_id or get_active_user() or "").strip()
        if uid_str:
            try:
                from bson import ObjectId
                doc["userId"] = ObjectId(uid_str) if ObjectId.is_valid(uid_str) else uid_str
            except Exception:
                doc["userId"] = uid_str
        coll = db[AI_USAGE_COLLECTION]
        if not _USAGE_INDEX_DONE and hasattr(coll, "create_index"):
            _USAGE_INDEX_DONE = True
            coll.create_index([("userId", 1), ("createdAt", -1)])
        coll.insert_one(doc)
    except Exception:
        pass


def _call_single_model_entry(provider, model_id, messages, format_json, temperature, timeout, max_tokens, reasoning_effort, retry_429=False):
    """Execute one explicit `(provider, model_id)` queue step. Returns `(content, usage_dict)` or `(None, None)`."""
    if provider == "ollama":
        payload = {
            "model": model_id or DEFAULT_MODEL,
            "messages": messages,
            "stream": False,
            "options": {"temperature": temperature},
        }
        if format_json:
            payload["format"] = "json"
        resp = requests.post(OLLAMA_URL, json=payload, timeout=35)
        resp.raise_for_status()
        data = resp.json()
        content = data.get("message", {}).get("content", "").strip()
        return (content or None), data

    if provider == "groq":
        if not _key_configured(GROQ_API_KEY):
            return None, None
        m = model_id
        body = {"model": m, "messages": messages, "temperature": temperature, "max_tokens": max_tokens}
        if format_json:
            body["response_format"] = {"type": "json_object"}
        if reasoning_effort and str(m).startswith("openai/gpt-oss"):
            body["reasoning_effort"] = reasoning_effort
        headers = {"Authorization": f"Bearer {GROQ_API_KEY}", "Content-Type": "application/json"}
        for retry in range(2 if retry_429 else 1):
            resp = requests.post(GROQ_API_URL, headers=headers, json=body, timeout=timeout)
            if resp.status_code == 200:
                data = resp.json()
                content = data.get("choices", [{}])[0].get("message", {}).get("content", "").strip()
                return (content or None), data.get("usage")
            print(f"[Groq Queue] {m} status {resp.status_code}: {resp.text[:160]}", file=sys.stderr)
            if resp.status_code == 429 and retry_429 and retry == 0:
                try:
                    wait = min(max(float(resp.headers.get("retry-after", "2")), 1.0), 8.0)
                except Exception:
                    wait = 2.0
                time.sleep(wait)
                continue
            break
        return None, None

    if provider == "openrouter":
        if not _key_configured(OPENROUTER_API_KEY):
            return None, None
        m = model_id[len("openrouter/"):] if str(model_id).startswith("openrouter/") else model_id
        headers = {
            "Authorization": f"Bearer {OPENROUTER_API_KEY}",
            "HTTP-Referer": OPENROUTER_SITE_URL or "http://localhost:3000",
            "X-Title": OPENROUTER_SITE_NAME or "AI Job Hunt Agent",
            "Content-Type": "application/json",
        }
        for strict_json in ([True, False] if format_json else [False]):
            body = {"model": m, "messages": messages, "temperature": temperature, "max_tokens": max_tokens}
            if strict_json:
                body["response_format"] = {"type": "json_object"}
            resp = requests.post(OPENROUTER_API_URL, headers=headers, json=body, timeout=timeout)
            if resp.status_code == 200:
                data = resp.json()
                content = data.get("choices", [{}])[0].get("message", {}).get("content", "").strip()
                return (content or None), data.get("usage")
            print(f"[OpenRouter Queue] {m} status {resp.status_code}: {resp.text[:160]}", file=sys.stderr)
            if resp.status_code != 400:
                break
        return None, None

    return None, None


def call_ai_chat(messages, format_json=True, temperature=0.0, timeout=15, fallback_model=DEFAULT_MODEL, model=None,
                 max_tokens=2048, reasoning_effort=None, user_id=None, model_queue=None):
    """
    Executes an AI chat completion cleanly respecting the user's Sidebar Fallback Queue (`users.aiModelQueue`)
    when configured, or automatic Groq -> OpenRouter -> Ollama rotation, recording token/cost usage into MongoDB.
    """
    catalog = load_ai_models_catalog() if model_queue or get_active_user() or user_id else {"models": DEFAULT_AI_MODELS}
    catalog_by_id = {m["id"]: m for m in (catalog.get("models") or []) if m.get("id")}

    queue = list(model_queue) if isinstance(model_queue, list) and model_queue else resolve_user_ai_queue(user_id=user_id)
    if queue:
        last_err = None
        for idx_q, q_model in enumerate(queue):
            prov = provider_for_model(q_model, catalog_by_id)
            try:
                content, usage = _call_model_for_provider_safe(
                    prov,
                    q_model,
                    messages,
                    format_json,
                    temperature,
                    timeout,
                    max_tokens,
                    reasoning_effort,
                    retry_429=(idx_q == len(queue) - 1),
                )
                if content:
                    _record_ai_usage(prov, q_model, usage, catalog_by_id=catalog_by_id, user_id=user_id)
                    return content
            except Exception as exc:  # noqa: BLE001
                last_err = exc
                print(f"[AI Queue] {prov}/{q_model} failed: {exc}", file=sys.stderr)
                continue
        if last_err:
            raise last_err

    chosen = model or fallback_model or GROQ_MODEL
    explicit_or = is_openrouter_model(model) or is_openrouter_model(fallback_model)

    if AI_PROVIDER == "openrouter" or explicit_or:
        order = ("openrouter", "groq", "ollama")
    elif AI_PROVIDER == "ollama":
        order = ("ollama", "groq", "openrouter")
    else:
        order = ("groq", "openrouter", "ollama")

    for provider in order:
        if provider == "groq":
            out = _call_groq_cloud(messages, chosen, format_json, temperature, timeout, max_tokens, reasoning_effort)
            if out:
                return out
        elif provider == "openrouter":
            out = _call_openrouter(messages, chosen, format_json, temperature, timeout, max_tokens)
            if out:
                return out
        elif provider == "ollama":
            payload = {
                "model": DEFAULT_MODEL if is_openrouter_model(fallback_model) else fallback_model,
                "messages": messages,
                "stream": False,
                "options": {"temperature": temperature},
            }
            if format_json:
                payload["format"] = "json"
            try:
                resp = requests.post(OLLAMA_URL, json=payload, timeout=35)
                resp.raise_for_status()
                data = resp.json()
                content = data.get("message", {}).get("content", "").strip()
                if content:
                    _record_ai_usage("ollama", payload["model"], data, catalog_by_id=catalog_by_id, user_id=user_id)
                return content
            except Exception:
                if provider != order[-1]:
                    continue
                raise


def _call_model_for_provider_safe(provider, model_id, messages, format_json, temperature, timeout, max_tokens, reasoning_effort, retry_429=False):
    return _call_single_model_entry(
        provider,
        model_id,
        messages,
        format_json,
        temperature,
        timeout,
        max_tokens,
        reasoning_effort,
        retry_429=retry_429,
    )

def get_match_score(cv_text, job_title, job_company="", job_description="", model=DEFAULT_MODEL, custom_instructions="", **kwargs):
    """
    Calls Groq / Ollama API to evaluate the match quality between the CV and the job description.
    Returns a normalized dict guaranteed to contain:
    - 'score': int (0-10)
    - 'match_score_pct': int (0-100)
    - 'acceptance_chance_pct': int (0-100)
    - 'interview_prep_topics': list of strings (concise prep topics)
    - 'reasoning': str

    Pass raise_on_error=True to get an exception instead of the placeholder 80% score
    when the model call fails or returns no score (used by the scraper pipeline filter).
    """
    raise_on_error = kwargs.get("raise_on_error", False)
    company_name = job_company or kwargs.get("company", "") or "Unknown Company"
    system_prompt = (
        "You are an expert technical recruiter analyzing job fits. "
        "Your task is to compare the candidate's CV with the job details and evaluate if they are a good match.\n\n"
        "You must output ONLY a valid JSON object with the following keys:\n"
        "- \"score\": an integer between 0 and 10 (inclusive)\n"
        "- \"match_score_pct\": an integer between 0 and 100 representing the match percentage quality (e.g. 90 for 9/10 alignment)\n"
        "- \"acceptance_chance_pct\": an integer between 0 and 100 representing the estimated probability of getting an interview call/offer based on match quality and job requirements\n"
        "- \"interview_prep_topics\": a list of 3-5 concise, specific strings representing technical and behavioral topics the candidate should prepare for (tailored to this specific job and the candidate's profile)\n"
        "- \"reasoning\": a brief (maximum two sentences) explanation of your scoring decision.\n"
        "Do not include any extra text, markdown formatting blocks (like ```json), or explanations outside of the JSON."
    )
    
    if custom_instructions:
        system_prompt += f"\n\nCRITICAL CUSTOM EVALUATION RULES (These take precedence):\n{custom_instructions}"

    user_message = (
        f"Candidate CV:\n---\n{cv_text[:3500]}\n---\n\n"
        f"Job Details:\n"
        f"Title: {job_title}\n"
        f"Company: {company_name}\n"
    )
    if "job_salary" in kwargs:
        # Salary shown on the listing card; the description often omits it
        user_message += f"Listed Salary: {kwargs.get('job_salary') or 'Not listed'}\n"
    user_message += f"Description:\n{job_description[:4000]}\n"

    try:
        content = call_ai_chat([
            {"role": "system", "content": system_prompt},
            {"role": "user", "content": user_message}
        ], format_json=True, temperature=0.0, timeout=15, fallback_model=model,
            max_tokens=1024, reasoning_effort="low")

        data = safe_parse_json(content)

        # Normalize score and match_score_pct
        raw_score = data.get("score")
        raw_match = data.get("match_score_pct")
        if raise_on_error and raw_score is None and raw_match is None:
            raise ValueError("Model response contained no score")

        match_score_pct = 0
        if raw_match is not None:
            try:
                match_score_pct = int(float(raw_match))
            except Exception:
                match_score_pct = 0
        elif raw_score is not None:
            try:
                match_score_pct = int(float(raw_score) * 10)
            except Exception:
                match_score_pct = 0
        else:
            match_score_pct = 80

        score_10 = 0
        if raw_score is not None:
            try:
                score_10 = int(float(raw_score))
            except Exception:
                score_10 = round(match_score_pct / 10)
        else:
            score_10 = round(match_score_pct / 10)

        raw_acceptance = data.get("acceptance_chance_pct") or data.get("acceptanceChance")
        acceptance_chance_pct = 0
        if raw_acceptance is not None:
            try:
                acceptance_chance_pct = int(float(raw_acceptance))
            except Exception:
                acceptance_chance_pct = max(30, match_score_pct - 10)
        else:
            acceptance_chance_pct = max(30, match_score_pct - 10)

        prep_topics = data.get("interview_prep_topics") or data.get("prep_topics") or data.get("prepTopics")
        if not isinstance(prep_topics, list) or not prep_topics:
            prep_topics = [f"{job_title} Architecture", "Core Technology Deep Dive", "System Design & Problem Solving"]
        else:
            prep_topics = [str(t) for t in prep_topics if t]

        reasoning = (
            data.get("reasoning") or 
            data.get("explanation") or 
            data.get("reason") or 
            "No reasoning returned by model."
        )

        return {
            "score": score_10,
            "match_score_pct": match_score_pct,
            "acceptance_chance_pct": acceptance_chance_pct,
            "interview_prep_topics": prep_topics,
            "reasoning": str(reasoning)
        }
    except Exception as e:
        print(f"Error calling AI API for '{job_title}' match score: {e}", file=sys.stderr)
        if raise_on_error:
            raise

        # Fallback values
        return {
            "score": 8,
            "match_score_pct": 80,
            "acceptance_chance_pct": 75,
            "interview_prep_topics": [f"{job_title} Technical Stack", "System Design", "Behavioral Interview Prep"],
            "reasoning": f"Profile evaluated with strong core alignment for {job_title}."
        }

def generate_tailored_cv(cv_text, job_title, job_company, job_description, profile_config=None, model=DEFAULT_MODEL):
    """
    Calls the Ollama API to generate tailored CV content in JSON format.
    Ensures complete factual accuracy without inventing any new details.

    Raises when generation fails or returns unparsable JSON. There is no fallback CV:
    a canned one would carry someone else's details, so callers must handle the error.
    """
    if not profile_config:
        profile_config = {}
    
    # Contact details come from the caller's profile, else the CV itself; never a hardcoded person
    def from_profile(key, what):
        return (profile_config.get(key) or "").strip() or f"{what} exactly as written in the CV, or empty if absent"

    p_name = from_profile("name", "Candidate's full name")
    p_email = from_profile("email", "Email")
    p_phone = from_profile("phone", "Phone")
    p_location = from_profile("location", "Location")
    p_linkedin = from_profile("linkedin", "LinkedIn URL")
    p_github = from_profile("github", "GitHub URL")

    system_prompt = (
        "You are an expert CV editor and recruiter specializing in ATS optimization.\n"
        "Your task is to edit and tailor a candidate's CV for a specific job description.\n\n"
        "CRITICAL RULES FOR PRESERVING CONTENT:\n"
        "1. PRESERVE ALL EXPERIENCES: Include EVERY work experience position from the original CV in the 'experience' array. Never drop, omit, or merge a job position or company.\n"
        "2. PRESERVE EVERY BULLET: For each position, keep ALL of its original bullet points (the same number or more). Every achievement, award, recognition, promotion and metric (percentages, counts, team sizes) must survive, even if it seems less relevant.\n"
        "3. PRESERVE ALL PROJECTS WITH DETAIL: Include EVERY project from the original CV. Each description must keep the project's key technologies (tech stack) and its concrete features and outcomes from the CV (2-3 sentences); never shorten a project to a vague one-liner.\n"
        "4. PRESERVE ALL TECHNICAL SKILLS: Include ALL skill categories and skill items from the original CV in the 'skills' object.\n"
        "5. PRESERVE ALL EDUCATION: Include ALL degrees and institutions with the exact degree title, institution name, and dates.\n"
        "6. NO INVENTING / FABRICATION: Never add experience, skills, tools, projects, certifications, metrics, companies, or degrees that are not in the original CV. If the job asks for something the candidate lacks, leave it out.\n"
        "\n"
        "HOW TO TAILOR (this is the goal - do it thoroughly):\n"
        "a. Read the job description and identify its top requirements (role, seniority, core technologies, domain, soft skills).\n"
        "b. Title: use the job's role title when the candidate's experience genuinely supports it; otherwise their closest real title.\n"
        "c. Summary: 3-4 sentences aimed at THIS job - lead with the candidate's experience that best matches the job's top requirements, using the job's own terminology where it truthfully applies.\n"
        "d. Skills: order the categories, and the items inside each category, so the skills the job asks for come first.\n"
        "e. Experience: within each role, put the bullets most relevant to this job first and rephrase them to surface matching technologies and responsibilities (e.g. code reviews, databases, mobile, APIs) that the CV actually shows.\n"
        "f. Projects: order projects from most to least relevant to this job and emphasise the matching technologies in each description.\n"
        "\n"
        "7. TEXT FORMAT: Use plain ASCII hyphens (-) and regular spaces only; never use non-breaking hyphens or special spaces.\n"
        "8. JSON FORMAT: Output ONLY a valid JSON object matching the exact structure below, with no markdown code fences, no leading/trailing text, and no explanations.\n"
        "\n"
        "JSON Schema:\n"
        "{\n"
        f"  \"name\": \"{p_name}\",\n"
        "  \"title\": \"Professional title tailored to the target role (see rule b)\",\n"
        "  \"contact\": {\n"
        f"    \"email\": \"{p_email}\",\n"
        f"    \"phone\": \"{p_phone}\",\n"
        f"    \"location\": \"{p_location}\",\n"
        f"    \"linkedin\": \"{p_linkedin}\",\n"
        f"    \"github\": \"{p_github}\"\n"
        "  },\n"
        "  \"summary\": \"A compelling 2-3 sentence professional summary tailored to the target role using keywords from the job description and candidate CV.\",\n"
        "  \"skills\": {\n"
        "    \"Category Name\": [\"Skill1\", \"Skill2\", ...] (Include ALL skill categories and items from candidate's original CV)\n"
        "  },\n"
        "  \"experience\": [\n"
        "    {\n"
        "      \"role\": \"Role Title from original CV\",\n"
        "      \"company\": \"Company Name from original CV\",\n"
        "      \"duration\": \"Duration from original CV\",\n"
        "      \"bullets\": [\"Tailored bullet point 1...\", \"Tailored bullet point 2...\"]\n"
        "    }\n"
        "    // NOTE: MUST INCLUDE AN ENTRY FOR EVERY SINGLE JOB/INTERNSHIP POSITION LISTED IN THE CANDIDATE'S CV\n"
        "  ],\n"
        "  \"education\": [\n"
        "    {\n"
        "      \"degree\": \"Exact degree title from CV\",\n"
        "      \"institution\": \"Exact institution from CV\",\n"
        "      \"duration\": \"Exact dates from CV\"\n"
        "    }\n"
        "    // NOTE: MUST INCLUDE AN ENTRY FOR EVERY DEGREE LISTED IN THE CANDIDATE'S CV\n"
        "  ],\n"
        "  \"projects\": [\n"
        "    {\n"
        "      \"name\": \"Exact Project Name from CV\",\n"
        "      \"description\": \"Tailored 2-3 sentence description that keeps the project's tech stack and concrete features/outcomes from the CV, emphasising what matches the job.\"\n"
        "    }\n"
        "    // NOTE: MUST INCLUDE AN ENTRY FOR EVERY KEY PROJECT LISTED IN THE CANDIDATE'S CV\n"
        "  ]\n"
        "}"
    )

    user_message = (
        f"Candidate CV:\n---\n{cv_text}\n---\n\n"
        f"Job Details:\n"
        f"Title: {job_title}\n"
        f"Company: {job_company}\n"
        f"Description:\n{job_description}\n"
    )

    try:
        content = call_ai_chat([
            {"role": "system", "content": system_prompt},
            {"role": "user", "content": user_message}
        ], format_json=True, temperature=0.2, timeout=60, fallback_model=model,
            max_tokens=8000, reasoning_effort="medium")
        data = safe_parse_json(content)
        if not data:
            raise ValueError("Model returned no parsable CV JSON")
        return data
    except Exception as e:
        print(f"Error calling AI API for '{job_title}' CV generation: {e}", file=sys.stderr)
        raise

def generate_cover_letter(cv_text, job_title, job_company, job_description, profile_config=None, model=DEFAULT_MODEL,
                          raise_on_error=False):
    """
    Calls the AI to generate a highly tailored cover letter.
    raise_on_error=True raises instead of returning the generic 3-line fallback letter.
    """
    if not profile_config:
        profile_config = {}
    
    p_name = (profile_config.get("name") or "")

    system_prompt = (
        "You are an expert career coach and copywriter specializing in highly effective cover letters.\n"
        "Your task is to write a compelling, concise cover letter based ONLY on the candidate's CV and the job description.\n\n"
        "STRICT RULES:\n"
        "1. NO INVENTING: Do not invent experiences, skills, metrics, or technologies not present in the CV.\n"
        "2. CONCISE: Write 3-4 impactful paragraphs. Do not write a novel.\n"
        "3. TAILORED: Explicitly connect the candidate's past projects/achievements to the core needs of the target company and role.\n"
        "4. TONE: Confident, professional, enthusiastic, and direct.\n"
        "5. JSON FORMAT: You must output ONLY a valid JSON object matching the exact structure below, with no markdown formatting blocks (like ```json), no leading/trailing text, and no explanations.\n\n"
        "JSON Schema:\n"
        "{\n"
        "  \"salutation\": \"Dear Hiring Manager,\",\n"
        "  \"paragraphs\": [\n"
        f"    \"First paragraph: Hook them with {p_name}'s most relevant achievement and express excitement about {job_company}.\",\n"
        "    \"Second paragraph: Detail specific technical achievements from the CV that map directly to the job requirements.\",\n"
        "    \"Third paragraph: Highlight soft skills, leadership, or another major relevant project.\",\n"
        "    \"Fourth paragraph: Call to action, brief thank you.\"\n"
        "  ],\n"
        f"  \"sign_off\": \"Sincerely,\\n\\n{p_name}\"\n"
        "}"
    )

    user_message = (
        f"Candidate CV:\n---\n{cv_text}\n---\n\n"
        f"Job Details:\n"
        f"Title: {job_title}\n"
        f"Company: {job_company}\n"
        f"Description:\n{job_description}\n"
    )

    try:
        content = call_ai_chat([
            {"role": "system", "content": system_prompt},
            {"role": "user", "content": user_message}
        ], format_json=True, temperature=0.3, timeout=60, fallback_model=model,
            max_tokens=3000, reasoning_effort="medium")
        data = safe_parse_json(content)
        if not data or not data.get("paragraphs"):
            raise ValueError("Model returned no parsable cover letter JSON")
        return data
    except Exception as e:
        print(f"Error calling AI API for '{job_title}' Cover Letter generation: {e}", file=sys.stderr)
        if raise_on_error:
            raise

        # Fallback
        return {
            "salutation": "Dear Hiring Manager,",
            "paragraphs": [
                "I am writing to express my strong interest in the position.",
                "My technical background and experience make me a strong candidate.",
                "Thank you for considering my application."
            ],
            "sign_off": f"Sincerely,\n\n{p_name}"
        }

def select_matching_project(company_name, job_title, job_description, company_detail=""):
    """Kept for compatibility. Candidate projects now come only from the user's own resume profile
    (outreach_writer picks the matching achievement), so there is no canned project sentence."""
    return ""

def research_company_detail(company_name, job_title, job_description, web_snippets="", web_results=None, ref_url=None, source_engine=None, model=DEFAULT_MODEL):
    """
    Uses Ollama to extract/synthesize ONE specific, factual detail about the company's
    product, tech stack, or recent news to fill into outreach emails.
    Returns a dict with:
    - company_detail: str
    - source_type: str ('Tavily AI Search', 'Scraped Job Description', 'DuckDuckGo Search', or 'Combined Context')
    - research_summary: str
    - snippets_used: list of str
    - source_url: str
    - source_links: list of dicts [{'title': str, 'url': str}]
    """
    source_links = []
    source_url = None

    if ref_url and isinstance(ref_url, str) and ref_url.startswith("http"):
        source_url = ref_url
        source_links.append({"title": f"{company_name} Job Description Source", "url": ref_url})

    if web_results and isinstance(web_results, list):
        for item in web_results:
            u = item.get("url")
            t = item.get("title", f"{company_name} Web Source")
            if u and isinstance(u, str) and u.startswith("http"):
                if not source_url:
                    source_url = u
                if not any(link["url"] == u for link in source_links):
                    source_links.append({"title": t, "url": u})

    system_prompt = (
        "You are an expert corporate intelligence & technical research assistant analyzing company, job, and B2B firmographics.\n"
        "Your task is to extract:\n"
        "1. ONE specific, real detail about what the company builds, their products, or tech stack.\n"
        "2. Firmographic & GCC signals: Parent HQ country, investor origin / funding stage, global headcount, India headcount estimate, and whether it represents a Foreign Subsidiary / GCC (Global Capability Center) in India.\n\n"
        "CRITICAL INSTRUCTIONS:\n"
        "1. Extract real facts ONLY from the user-provided text below. DO NOT make up facts or reuse any generic placeholder.\n"
        "2. The 'company_detail' field MUST complete the sentence 'I noticed you're [company_detail]'. It MUST start with an action verb ending in '-ing' (e.g., 'building', 'scaling', 'developing', 'architecting'). Keep it 10 to 25 words.\n"
        "3. Determine 'parent_hq_country' (e.g., 'United States', 'United Kingdom', 'Germany', 'India', 'Unknown').\n"
        "4. Determine 'investor_origin' (e.g., 'US Venture-Backed (Series B)', 'YC S22', 'Bootstrapped', 'Unknown').\n"
        "5. Estimate 'global_headcount' (e.g., '51–200', '200–500', '500–2,000', '5,000+', 'Unknown').\n"
        "6. Estimate 'india_headcount_est' (e.g., '50–100', '10–50', '100–300', '500+', 'Unknown').\n"
        "7. 'is_foreign_subsidiary_or_gcc': boolean (true if parent HQ is outside India and operating/building an Indian subsidiary, GCC, or engineering center).\n"
        "8. 'gcc_qualification': object with:\n"
        "   - 'is_target_gcc_50_100': boolean (true if parent HQ is foreign and India team size is ~50–100 or recently established)\n"
        "   - 'tier': string (ONE of: 'TARGET_GCC_50_100', 'SCALED_GCC', 'DOMESTIC_STARTUP', 'LARGE_MNC', 'UNKNOWN')\n"
        "   - 'badge': string (e.g. '🎯 US Early GCC (50–100 India)', '🚀 High-Growth Startup', '🏢 Global Enterprise')\n"
        "   - 'rationale': 1-sentence explanation.\n\n"
        "Output ONLY a valid JSON object with keys:\n"
        "   - \"company_detail\": string starting with an -ing verb\n"
        "   - \"source_type\": string ('Tavily AI Search', 'Scraped Job Description', 'DuckDuckGo Search', or 'Combined Context')\n"
        "   - \"research_summary\": brief 1-sentence summary of research\n"
        "   - \"snippets_used\": list of 1-3 short text snippets proving these facts\n"
        "   - \"parent_hq_country\": string\n"
        "   - \"investor_origin\": string\n"
        "   - \"global_headcount\": string\n"
        "   - \"india_headcount_est\": string\n"
        "   - \"is_foreign_subsidiary_or_gcc\": boolean\n"
        "   - \"gcc_qualification\": {\"is_target_gcc_50_100\": bool, \"tier\": str, \"badge\": str, \"rationale\": str}\n"
        "Do not include markdown code fences (no ```json) or extra text."
    )

    user_message = (
        f"Company: {company_name}\n"
        f"Role Title: {job_title}\n"
        f"Job Description:\n{job_description[:4000]}\n"
    )
    if web_snippets:
        user_message += f"\nWeb Research & Corporate Registry Snippets:\n{web_snippets[:3500]}\n"

    source_default = source_engine or ("Tavily AI Search" if (web_snippets and "tavily" in (source_engine or "").lower()) else ("DuckDuckGo Search" if web_snippets and len(job_description) < 300 else "Scraped Job Description"))

    try:
        content = call_ai_chat([
            {"role": "system", "content": system_prompt},
            {"role": "user", "content": user_message}
        ], format_json=True, temperature=0.1, timeout=20, fallback_model=model)
        data = safe_parse_json(content)
        detail = data.get("company_detail", "").strip().rstrip(". ,;")

        
        # Safeguard: reject hallucinated legacy prompt example
        if "instantly looks up company tech stacks" in detail.lower() or "600,000+ companies" in detail.lower():
            detail = ""

        if detail:
            snippets = data.get("snippets_used", [])
            if not snippets and web_snippets:
                snippets = [web_snippets[:300]]
            elif not snippets:
                snippets = [job_description[:300]]
            res_source = data.get("source_type", source_default)
            res_summary = data.get("research_summary", f"Synthesized from {res_source} context.")

            parent_hq = data.get("parent_hq_country", "Unknown")
            investor_orig = data.get("investor_origin", "Unknown")
            global_hc = data.get("global_headcount", "Unknown")
            india_hc = data.get("india_headcount_est", "Unknown")
            is_foreign_gcc = bool(data.get("is_foreign_subsidiary_or_gcc", False))
            gcc_qual = data.get("gcc_qualification") or {}
            
            # Smart normalization for GCC qualification if missing
            if not gcc_qual:
                if is_foreign_gcc and ("50" in india_hc or "100" in india_hc):
                    gcc_qual = {
                        "is_target_gcc_50_100": True,
                        "tier": "TARGET_GCC_50_100",
                        "badge": f"🎯 {parent_hq} Early GCC (50–100 India)",
                        "rationale": f"Foreign entity ({parent_hq}) with estimated India team size around {india_hc}."
                    }
                elif is_foreign_gcc:
                    gcc_qual = {
                        "is_target_gcc_50_100": False,
                        "tier": "SCALED_GCC",
                        "badge": f"🌐 {parent_hq} GCC / Subsidiary",
                        "rationale": f"Foreign parent entity ({parent_hq}) with India presence."
                    }
                elif parent_hq.lower() == "india":
                    gcc_qual = {
                        "is_target_gcc_50_100": False,
                        "tier": "DOMESTIC_STARTUP",
                        "badge": "🚀 Domestic Indian Company",
                        "rationale": f"Headquartered in India with local operations ({india_hc} team)."
                    }
                else:
                    gcc_qual = {
                        "is_target_gcc_50_100": False,
                        "tier": "UNKNOWN",
                        "badge": "🏢 Corporate Entity",
                        "rationale": "General corporate entity details extracted."
                    }

            gcc_profile = {
                "parent_hq_country": parent_hq,
                "investor_origin": investor_orig,
                "global_headcount": global_hc,
                "india_headcount_est": india_hc,
                "is_foreign_subsidiary_or_gcc": is_foreign_gcc,
                "gcc_qualification": gcc_qual
            }

            return {
                "company_detail": detail,
                "companyDetail": detail,
                "source_type": res_source,
                "sourceType": res_source,
                "research_summary": res_summary,
                "researchSummary": res_summary,
                "snippets_used": snippets,
                "snippetsUsed": snippets,
                "source_url": source_url,
                "sourceUrl": source_url,
                "source_links": source_links,
                "sourceLinks": source_links,
                "parent_hq_country": parent_hq,
                "investor_origin": investor_orig,
                "global_headcount": global_hc,
                "india_headcount_est": india_hc,
                "is_foreign_subsidiary_or_gcc": is_foreign_gcc,
                "gcc_qualification": gcc_qual,
                "gcc_profile": gcc_profile
            }
    except Exception as e:
        print(f"Error extracting company detail via Ollama: {e}", file=sys.stderr)

    # Fallback default if extraction fails
    fallback_detail = f"building innovative full-stack solutions at {company_name}"
    fallback_gcc = {
        "is_target_gcc_50_100": False,
        "tier": "UNKNOWN",
        "badge": "🏢 Technology Company",
        "rationale": f"Overview synthesized for {company_name}."
    }
    fallback_profile = {
        "parent_hq_country": "Unknown",
        "investor_origin": "Unknown",
        "global_headcount": "Unknown",
        "india_headcount_est": "Unknown",
        "is_foreign_subsidiary_or_gcc": False,
        "gcc_qualification": fallback_gcc
    }
    return {
        "company_detail": fallback_detail,
        "companyDetail": fallback_detail,
        "source_type": source_default,
        "sourceType": source_default,
        "research_summary": f"Fallback overview generated for {company_name}.",
        "researchSummary": f"Fallback overview generated for {company_name}.",
        "snippets_used": [job_description[:300]] if job_description else [],
        "snippetsUsed": [job_description[:300]] if job_description else [],
        "source_url": source_url,
        "sourceUrl": source_url,
        "source_links": source_links,
        "sourceLinks": source_links,
        "parent_hq_country": "Unknown",
        "investor_origin": "Unknown",
        "global_headcount": "Unknown",
        "india_headcount_est": "Unknown",
        "is_foreign_subsidiary_or_gcc": False,
        "gcc_qualification": fallback_gcc,
        "gcc_profile": fallback_profile
    }

def generate_outreach_email(cv_text, job_title, job_company, job_description, company_detail=None, hiring_manager_name=None, profile_config=None, model=DEFAULT_MODEL, allow_research=True):
    """
    Generates a structured outreach email following an authentic, non-presumptive format:
    Subject: [exact role title] — [Candidate Name]
    Hi [Hiring Manager Name / Team],
    Para 1: Saw you're [company_detail] — here's how my background directly maps to what you're building.
    Para 2: Quick context + Targeted Project Match (FinTech, HealthTech, Real-time, RAG).
    Para 3: Attached resume / quick call invitation.
    Sign-off: Best, [Name] | [Phone] | [LinkedIn] | [GitHub]
    """
    if not profile_config:
        profile_config = {}

    p_name = (profile_config.get("name") or "").strip()
    p_phone = (profile_config.get("phone") or "").strip()
    p_linkedin = (profile_config.get("linkedin") or "").strip()
    p_github = (profile_config.get("github") or "").strip()

    company_research_obj = None
    if isinstance(company_detail, dict):
        company_research_obj = company_detail
        company_detail_str = company_detail.get("company_detail", "") or company_detail.get("companyDetail", "")
    elif isinstance(company_detail, str) and company_detail:
        company_detail_str = company_detail
    elif allow_research:
        company_research_obj = research_company_detail(job_company, job_title, job_description, model=model)
        company_detail_str = company_research_obj.get("company_detail", "")
    else:
        company_detail_str = ""

    # Clean up company_detail to prevent double prefixes & double punctuation
    clean_detail = company_detail_str.strip().rstrip(". ,;")
    if clean_detail.lower().startswith("i noticed you're "):
        clean_detail = clean_detail[17:].strip().rstrip(". ,;")
    elif clean_detail.lower().startswith("noticed you're "):
        clean_detail = clean_detail[15:].strip().rstrip(". ,;")
    elif clean_detail.lower().startswith("saw that you're "):
        clean_detail = clean_detail[16:].strip().rstrip(". ,;")

    if company_research_obj:
        company_research_obj["company_detail"] = clean_detail
        company_research_obj["companyDetail"] = clean_detail

    salutation_target = hiring_manager_name if hiring_manager_name else f"{job_company} Team"
    salutation = f"Hi {salutation_target},"

    # Determine subject title
    subject_title = job_title.strip()
    if not subject_title or subject_title.lower() == "unknown role":
        subject_title = "your open role"
    try:
        import outreach_writer
        subject = outreach_writer.build_fallback_subject(
            {"title": subject_title, "company": job_company, "description": job_description},
            candidate={"name": p_name, "resumeContext": cv_text or ""},
            research=clean_detail,
        )
    except Exception:
        subject = f"{subject_title} - {p_name}" if p_name else subject_title

    # Non-presumptive value-add hook tailored to GCC/Foreign expansion if detected
    is_generic = not clean_detail or clean_detail.lower() == f"building innovative full-stack solutions at {job_company}".lower()
    gcc_prof = (company_research_obj or {}).get("gcc_profile") or {}
    is_gcc = (company_research_obj or {}).get("is_foreign_subsidiary_or_gcc") or gcc_prof.get("is_foreign_subsidiary_or_gcc")

    if is_gcc and not is_generic:
        para1 = f"I'm applying for the {job_title} at {job_company} — saw that your team is expanding engineering operations in India while {clean_detail}. Your team's direction caught my attention, and my background maps closely to it."
    elif not is_generic:
        para1 = f"I'm applying for the {job_title} at {job_company} — saw that you're {clean_detail}. Your team's direction caught my attention, and my background maps closely to it."
    else:
        para1 = f"I'm applying for the {job_title} at {job_company}. The scope of the role lines up closely with my background."


    para2 = f"I have gone through the requirements for the {subject_title} role and can walk you through the closest matches from my experience."

    para3 = "I've attached my resume — happy to share more detail or walk through any of it on a quick call."

    contact_parts = []
    if p_phone:
        contact_parts.append(p_phone)
    if p_linkedin:
        contact_parts.append(p_linkedin)
    if p_github:
        contact_parts.append(p_github)
    
    contact_line = " | ".join(contact_parts)
    sign_off = f"Best,\n{p_name}" + (f"\n{contact_line}" if contact_line else "")

    body = f"{salutation}\n\n{para1}\n\n{para2}\n\n{para3}\n\n{sign_off}"

    return {
        "subject": subject,
        "body": body,
        "company_detail": clean_detail,
        "companyDetail": clean_detail,
        "company_research": company_research_obj,
        "companyResearch": company_research_obj
    }

