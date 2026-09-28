import os
import re
from typing import List, Dict, Any, Tuple
from concurrent.futures import ThreadPoolExecutor, as_completed

try:
    from groq_client import get_match_score
except ImportError:
    import sys
    sys.path.append(os.path.dirname(os.path.dirname(__file__)))
    from groq_client import get_match_score

try:
    from mongo_client import get_db, normalize_company_name
except ImportError:
    get_db = lambda: None
    normalize_company_name = lambda name: name.lower().strip()

NEGATIVE_TITLE_KEYWORDS = ['driver', 'accountant', 'telecaller', 'sales representative', 'customer support', 'nurse', 'plumber', 'electrician']
_NEGATIVE_TITLE_RE = re.compile(r"\b(?:" + "|".join(re.escape(k) for k in NEGATIVE_TITLE_KEYWORDS) + r")\b", re.IGNORECASE)
DEFAULT_MIN_SCORE = 70.0

def has_negative_keyword(title: str) -> bool:
    """Whole-word match: "Driver" or "Device Driver Engineer" match, but "Screwdriver" or "Nursery" do not."""
    return bool(_NEGATIVE_TITLE_RE.search(title or ""))

def coerce_min_score(value, default: float = DEFAULT_MIN_SCORE) -> float:
    """minScore may arrive as a string ("75") or be blank/invalid; fall back to the default."""
    try:
        return float(value)
    except (TypeError, ValueError):
        return default

def get_blacklisted_companies() -> set:
    try:
        db = get_db()
        if db is not None:
            docs = db["blacklisted_companies"].find({}, {"normalized_company": 1})
            return {d["normalized_company"] for d in docs if "normalized_company" in d}
    except Exception:
        pass
    return set()

def tier1_heuristic_prefilter(
    jobs: List[Dict[str, Any]], 
    config: Dict[str, Any]
) -> Tuple[List[Dict[str, Any]], List[Dict[str, Any]]]:
    """
    Tier 1: Instant deterministic filter (0 API cost, execution in <10ms).
    Filters out blacklisted companies, obvious title mismatches, and negative keywords.
    """
    blacklisted = get_blacklisted_companies()
    target_roles = []
    if config.get("searches") and isinstance(config["searches"], list):
        for s in config["searches"]:
            r = (s.get("role") or "").strip().lower()
            if r and r not in target_roles:
                target_roles.append(r)
    if not target_roles and config.get("role"):
        target_roles.append((config.get("role") or "").strip().lower())
    
    # Extract role keywords across all targets
    role_tokens = set()
    for tr in target_roles:
        tokens = [w for w in re.split(r'[\s\-_/,\+]+', tr) if len(w) > 2 and w not in ['senior', 'junior', 'lead', 'staff', 'principal', 'intern']]
        role_tokens.update(tokens)
    
    passed_jobs = []
    rejected_jobs = []
    
    for job in jobs:
        title = (job.get("Title") or "").strip()
        title_lower = title.lower()
        company = (job.get("Company") or "").strip()
        norm_company = normalize_company_name(company)
        
        # 1. Blacklist check
        if norm_company in blacklisted:
            job["filter_reason"] = f"Company '{company}' is blacklisted."
            rejected_jobs.append(job)
            continue
            
        # 2. Negative keyword check (common non-matching roles)
        if has_negative_keyword(title):
            job["filter_reason"] = f"Title contains irrelevant domain keyword."
            rejected_jobs.append(job)
            continue
            
        # 3. Minimum role keyword overlap if target_roles is specified
        if role_tokens:
            matches_token = any(token in title_lower for token in role_tokens)
            # Also allow generic software / engineer if searching technical role
            if not matches_token and any(any(tech in tr for tech in ['frontend', 'backend', 'developer', 'engineer', 'fullstack', 'software']) for tr in target_roles):
                matches_token = any(tech in title_lower for tech in ['software', 'developer', 'engineer', 'programmer', 'full stack', 'web'])
                
            if not matches_token:
                job["filter_reason"] = f"Title '{title}' does not match any target roles ({target_roles})."
                rejected_jobs.append(job)
                continue
                
        passed_jobs.append(job)
        
    print(f"[FastFilter Tier 1] Total input: {len(jobs)} | Passed: {len(passed_jobs)} | Filtered out: {len(rejected_jobs)} (0 API Cost)")
    return passed_jobs, rejected_jobs


def tier2_parallel_llm_filter(
    jobs: List[Dict[str, Any]], 
    config: Dict[str, Any],
    cv_text: str = "",
    max_workers: int = 5
) -> List[Dict[str, Any]]:
    """
    Tier 2: Fast Parallel LLM Fit Evaluation using production Groq models (openai/gpt-oss-120b).
    Evaluates only the candidate jobs passing Tier 1 in seconds.
    """
    if not jobs:
        return []
        
    def settings_for(job: Dict[str, Any]) -> Dict[str, Any]:
        """Provider-level config with the originating search target's settings (job["_target"]) layered on top."""
        merged = dict(config)
        merged.update({k: v for k, v in (job.get("_target") or {}).items() if v not in (None, "")})
        instructions = merged.get("customInstructions", "") or ""
        salary_min = merged.get("salaryMin", "")
        if salary_min:
            instructions += (
                f"\nMinimum salary required: {salary_min} {merged.get('salaryCurrency') or 'USD'} ({merged.get('salaryPeriod') or 'Yearly'}). "
                "Apply this only when the job states its pay (in 'Listed Salary' or the description), converting "
                "between monthly and yearly figures before comparing: lower the score if the stated maximum is below "
                "the minimum. If pay is not stated, do not penalize or mention salary."
            )
        return {
            "min_score": coerce_min_score(merged.get("minScore", DEFAULT_MIN_SCORE)),
            "llm_model": merged.get("llmModel") or "openai/gpt-oss-120b",
            "custom_instructions": instructions,
        }

    base = settings_for({})
    min_score = base["min_score"]
    llm_model = base["llm_model"]
    print(f"[FastFilter Tier 2] Evaluating {len(jobs)} candidate jobs using LLM '{llm_model}' with threshold >= {min_score:g}% (per-search overrides apply)...")

    def evaluate_single(job: Dict[str, Any]) -> Dict[str, Any]:
        title = job.get("Title", "")
        company = job.get("Company", "")
        desc = job.get("Description", "")
        settings = settings_for(job)

        try:
            eval_res = get_match_score(
                cv_text=cv_text,
                job_title=title,
                job_company=company,
                job_description=desc,
                job_salary=job.get("Salary") or "",
                model=settings["llm_model"],
                custom_instructions=settings["custom_instructions"],
                raise_on_error=True
            )
            score_val = eval_res.get("score", 0)
            score_pct = eval_res.get("match_score_pct", score_val * 10)
            reasoning = eval_res.get("reasoning", "Evaluated via FastFilter.")

            job["Score"] = score_pct
            job["reasoning"] = reasoning
            job["_min_score"] = settings["min_score"]
            job["is_qualified"] = score_pct >= settings["min_score"]
            return job
        except Exception as e:
            # Never let a failed evaluation count as a pass; the job is left unscored
            job["Score"] = None
            job["reasoning"] = f"Evaluation error: {e}"
            job["is_qualified"] = False
            job["unscored"] = True
            return job

    qualified_jobs = []
    unscored_jobs = []
    with ThreadPoolExecutor(max_workers=max_workers) as executor:
        futures = {executor.submit(evaluate_single, job): job for job in jobs}
        for future in as_completed(futures):
            try:
                res = future.result()
                if res.get("unscored"):
                    unscored_jobs.append(res)
                    print(f"  [!] UNSCORED: '{res['Title']}' at '{res['Company']}' - {res['reasoning'][:120]}")
                elif res.get("is_qualified", False):
                    qualified_jobs.append(res)
                    print(f"  [+] QUALIFIED: '{res['Title']}' at '{res['Company']}' - Score: {res['Score']}%")
                else:
                    print(f"  [-] Skipped: '{res['Title']}' at '{res['Company']}' - Score: {res.get('Score', 0)}% (< {res.get('_min_score', min_score):g}%)")
            except Exception as e:
                print(f"Worker error in fast filter: {e}")

    if unscored_jobs:
        print(f"[FastFilter Tier 2] WARNING: {len(unscored_jobs)} job(s) could not be scored (LLM unavailable) and were NOT saved. They will be picked up again on the next run.")

    return qualified_jobs
