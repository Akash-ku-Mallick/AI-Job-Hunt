import os
import sys
import json
import requests
import urllib.parse
from datetime import datetime
from bs4 import BeautifulSoup
from dotenv import load_dotenv

load_dotenv()

USAGE_FILE = os.path.join(os.path.dirname(os.path.abspath(__file__)), ".tavily_usage.json")
CREDITS_LIMIT = 1000

def get_tavily_usage():
    """Reads persistent Tavily usage stats."""
    if os.path.exists(USAGE_FILE):
        try:
            with open(USAGE_FILE, "r", encoding="utf-8") as f:
                return json.load(f)
        except Exception:
            pass
    return {
        "credits_limit": CREDITS_LIMIT,
        "credits_used": 0,
        "last_used_at": None,
        "last_query": None
    }

def record_tavily_usage(query):
    """Increments persistent Tavily usage counter."""
    usage = get_tavily_usage()
    usage["credits_used"] = usage.get("credits_used", 0) + 1
    usage["last_used_at"] = datetime.utcnow().isoformat()
    usage["last_query"] = query
    try:
        with open(USAGE_FILE, "w", encoding="utf-8") as f:
            json.dump(usage, f, indent=2)
    except Exception as e:
        print(f"Warning: Failed to save Tavily usage: {e}", file=sys.stderr)
    return usage

def fetch_duckduckgo_results(query, max_results=5):
    """Fallback search using DuckDuckGo HTML scraping."""
    if not query or len(query.strip()) < 3:
        return []
    try:
        headers = {
            "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36"
        }
        url = f"https://html.duckduckgo.com/html/?q={requests.utils.quote(query)}"
        resp = requests.get(url, headers=headers, timeout=8)
        if resp.status_code == 200:
            soup = BeautifulSoup(resp.text, 'html.parser')
            results = []
            seen_snippets = set()
            for res_div in soup.find_all('div', class_=lambda c: c and ('result' in c or 'results_links' in c))[:10]:
                snippet_el = res_div.find(class_='result__snippet')
                link_el = res_div.find('a', class_='result__a') or res_div.find('a', class_='result__url')
                
                if snippet_el:
                    snippet = snippet_el.get_text().strip()
                    if not snippet or snippet in seen_snippets:
                        continue
                    seen_snippets.add(snippet)
                    
                    title = link_el.get_text().strip() if link_el else query
                    raw_href = link_el.get('href', '') if link_el else ''
                    
                    target_url = raw_href
                    if 'uddg=' in raw_href:
                        try:
                            parsed_qs = urllib.parse.parse_qs(urllib.parse.urlparse(raw_href).query)
                            if 'uddg' in parsed_qs:
                                target_url = parsed_qs['uddg'][0]
                        except Exception:
                            pass
                    if not target_url.startswith('http'):
                        target_url = f"https://duckduckgo.com{raw_href}" if raw_href.startswith('/') else raw_href
                        
                    if snippet and target_url.startswith('http'):
                        results.append({
                            "title": title,
                            "url": target_url,
                            "snippet": snippet
                        })
                        if len(results) >= max_results:
                            break
            return results
    except Exception as e:
        print(f"DuckDuckGo search fallback error: {e}", file=sys.stderr)
    return []

def search_tavily(query, max_results=5):
    """
    Direct Tavily Search API call using official endpoint:
    https://api.tavily.com/search
    Returns list of dicts with title, url, snippet.
    """
    api_key = os.environ.get("TAVILY_API_KEY", "").strip()
    if not api_key:
        return None, "NO_KEY"

    usage = get_tavily_usage()
    if usage.get("credits_used", 0) >= usage.get("credits_limit", CREDITS_LIMIT):
        print(f"[Tavily] Usage limit reached ({usage.get('credits_used')}/{CREDITS_LIMIT} credits). Switching to fallback.", file=sys.stderr)
        return None, "QUOTA_EXCEEDED"

    try:
        payload = {
            "api_key": api_key,
            "query": query,
            "search_depth": "basic",
            "include_answer": False,
            "max_results": max_results
        }
        resp = requests.post("https://api.tavily.com/search", json=payload, timeout=10)
        if resp.status_code == 200:
            data = resp.json()
            record_tavily_usage(query)
            raw_results = data.get("results", [])
            formatted = []
            for r in raw_results:
                snippet = r.get("content", "").strip()
                url = r.get("url", "")
                title = r.get("title", query)
                if snippet and url:
                    formatted.append({
                        "title": title,
                        "url": url,
                        "snippet": snippet
                    })
            return formatted, "SUCCESS"
        else:
            print(f"[Tavily API] Error status {resp.status_code}: {resp.text}", file=sys.stderr)
            return None, f"API_ERROR_{resp.status_code}"
    except Exception as e:
        print(f"[Tavily API] Request exception: {e}", file=sys.stderr)
        return None, "EXCEPTION"

from concurrent.futures import ThreadPoolExecutor

def _execute_single_search(query, max_results=4):
    """Executes a single search query via Tavily with DDG fallback."""
    tavily_results, status = search_tavily(query, max_results=max_results)
    if status == "SUCCESS" and tavily_results:
        return tavily_results, "Tavily AI Search"
    ddg_results = fetch_duckduckgo_results(query, max_results=max_results)
    return ddg_results, "DuckDuckGo Search"

def search_company_intelligence(company_name, job_title=""):
    """
    Unified search entry point.
    Executes concurrent searches:
    1. Product, tech stack & news updates
    2. Headquarters, funding, investor origin, India GCC / entity & headcount signals (Zauba/Tofler/LinkedIn)
    
    Returns:
    {
        "source_type": "Tavily AI Search" | "DuckDuckGo Search",
        "results": [...],
        "credits_info": { "used": ..., "limit": ... }
    }
    """
    if not company_name or company_name.lower() in ["unknown company", "target company"]:
        return {
            "source_type": "No Search",
            "results": [],
            "credits_info": get_tavily_usage()
        }

    # Query 1: Product & Tech stack
    query_prod = f"{company_name} product tech stack platform news"
    # Query 2: Firmographics, GCC, India office, entity, funding, headcount
    query_gcc = f"{company_name} headquarters investors funding (GCC OR 'India entity' OR Bengaluru OR Hyderabad OR Gurugram OR Pune) (Zauba OR Tofler OR LinkedIn OR employees)"

    all_results = []
    seen_urls = set()
    source_types = set()

    try:
        with ThreadPoolExecutor(max_workers=2) as executor:
            fut_prod = executor.submit(_execute_single_search, query_prod, 4)
            fut_gcc = executor.submit(_execute_single_search, query_gcc, 4)
            
            res_prod, src_prod = fut_prod.result()
            res_gcc, src_gcc = fut_gcc.result()
            
            source_types.add(src_prod)
            source_types.add(src_gcc)
            
            for item in (res_prod or []) + (res_gcc or []):
                u = item.get("url", "")
                if u and u not in seen_urls:
                    seen_urls.add(u)
                    all_results.append(item)
    except Exception as e:
        print(f"[Search Engine] Concurrent search error: {e}. Falling back to single search.", file=sys.stderr)
        all_results, single_src = _execute_single_search(query_prod, 5)
        source_types.add(single_src)

    primary_source = "Tavily AI Search" if "Tavily AI Search" in source_types else "DuckDuckGo Search"
    usage = get_tavily_usage()

    return {
        "source_type": primary_source,
        "results": all_results,
        "credits_info": usage
    }

