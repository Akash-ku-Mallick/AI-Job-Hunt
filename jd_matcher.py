"""
JD context + embedding vector for matching tailored resumes to job descriptions.

A tailored resume is stored with its JD's context, key requirements and embedding.
When a new tailored resume is requested, the new JD's vector is compared (cosine
similarity) with the user's earlier ones; at >= 80% the earlier resume is reused.

Embeddings come from a small local model (fastembed, BAAI/bge-small-en-v1.5, CPU,
downloaded once to .cache/fastembed). Vectors are L2-normalised, so cosine = dot product.

CLI (used by the dashboard's tailored-resume API route):
    python jd_matcher.py --job-file <path to JSON {"title","company","description"}>
Prints one JSON line: {"success": true, "context": "...", "keys": [...], "vector": [384 floats]}
"""
import os
import sys
import json
import argparse

EMBED_MODEL = "BAAI/bge-small-en-v1.5"
CACHE_DIR = os.path.join(os.path.dirname(os.path.abspath(__file__)), ".cache", "fastembed")
MAX_CONTEXT_CHARS = 2000

KEYS_PROMPT = (
    "Extract the key requirements of this job posting for matching it to resumes. "
    "Output ONLY a JSON object: {\"role\": \"normalised job role\", \"seniority\": \"e.g. junior / mid / senior / lead\", "
    "\"domain\": \"industry or business domain, empty if not stated\", "
    "\"skills\": [\"up to 15 core skills/technologies/tools, most important first\"]}"
)

_model = None


def get_model():
    global _model
    if _model is None:
        from fastembed import TextEmbedding
        os.makedirs(CACHE_DIR, exist_ok=True)
        _model = TextEmbedding(model_name=EMBED_MODEL, cache_dir=CACHE_DIR)
    return _model


def embed(text: str) -> list:
    vec = next(iter(get_model().embed([text])))
    norm = float((vec ** 2).sum()) ** 0.5 or 1.0
    return [round(float(v) / norm, 6) for v in vec]


def cosine(a: list, b: list) -> float:
    """Vectors from embed() are normalised, so the dot product is the cosine similarity."""
    return sum(x * y for x, y in zip(a, b))


def build_context(title: str, company: str, description: str) -> str:
    text = f"{title} at {company}. {' '.join((description or '').split())}"
    return text[:MAX_CONTEXT_CHARS]


def extract_keys(title: str, description: str) -> list:
    """Normalised key requirements (role, seniority, domain, skills) via the app's AI; [] if unavailable."""
    try:
        from groq_client import call_ai_chat, safe_parse_json
        content = call_ai_chat(
            [
                {"role": "system", "content": KEYS_PROMPT},
                {"role": "user", "content": f"Title: {title}\n\nDescription:\n{(description or '')[:4000]}"},
            ],
            format_json=True, temperature=0.0, timeout=20, max_tokens=800, reasoning_effort="low",
        )
        data = safe_parse_json(content)
    except Exception as e:
        print(f"[jd_matcher] key extraction failed: {e}", file=sys.stderr)
        return []
    keys = [data.get("role"), data.get("seniority"), data.get("domain")] + list(data.get("skills") or [])
    seen, out = set(), []
    for k in keys:
        k = str(k or "").strip()
        if k and k.lower() not in seen:
            seen.add(k.lower())
            out.append(k)
    return out[:20]


def analyse_job(title: str, company: str, description: str) -> dict:
    context = build_context(title, company, description)
    keys = extract_keys(title, description)
    # Embed the role, the key requirements and the JD text together, so the match reflects
    # what the job actually asks for rather than boilerplate company copy
    embed_text = f"{title}. Key requirements: {', '.join(keys)}. {context}"
    return {"context": context, "keys": keys, "vector": embed(embed_text)}


def main():
    parser = argparse.ArgumentParser(description="JD context, keys and embedding vector")
    parser.add_argument("--job-file", required=True, help='JSON file {"title","company","description"}')
    args = parser.parse_args()
    try:
        with open(args.job_file, encoding="utf-8") as f:
            job = json.load(f)
        result = analyse_job(job.get("title", ""), job.get("company", ""), job.get("description", ""))
        print(json.dumps({"success": True, **result}))
    except Exception as e:
        print(json.dumps({"success": False, "error": str(e)}))


if __name__ == "__main__":
    main()
