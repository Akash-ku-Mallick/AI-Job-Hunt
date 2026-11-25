import json
import re
import time
import urllib.request
import urllib.parse
from datetime import datetime
from .base import BaseScraperProvider, ScraperError
from .dates import to_iso_date

try:
    from mongo_client import get_db, normalize_company_name
except ImportError:
    get_db = lambda: None
    normalize_company_name = lambda name: name.lower().strip()

WELLFOUND_GRAPHQL_URL = "https://wellfound.com/graphql"

# Default headers that mimic the Wellfound talent-web SPA
DEFAULT_HEADERS = {
    "Accept": "*/*",
    "Accept-Language": "en-IN,en-GB;q=0.9,en-US;q=0.8,en;q=0.7",
    "Content-Type": "application/json",
    "apollographql-client-name": "talent-web",
    "x-angellist-dd-client-referrer-resource": "/jobs",
    "x-apollo-operation-name": "JobSearchResultsX",
    "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/122.0.0.0 Safari/537.36",
}

# Default operation extension (persisted query hash)
DEFAULT_OPERATION_ID = "tfe/5f366cd305b4f13cf6098df75f7ff2bb92fa42b9a74cb3a3aec7bdc69c6b051e"

# Remote preference mapping
REMOTE_PREFERENCE_MAP = {
    "remote": "REMOTE_ONLY",
    "hybrid": "HYBRID_ONLY",
    "onsite": "IN_OFFICE_ONLY",
    "on-site": "IN_OFFICE_ONLY",
    "all": None,
}

# Common job type mapping
JOB_TYPE_MAP = {
    "full_time": "full_time",
    "part_time": "part_time",
    "contract": "contract",
    "internship": "internship",
}


class WellfoundProvider(BaseScraperProvider):
    provider_id = "wellfound"
    name = "Wellfound (AngelList)"
    description = "Startup-focused job search via Wellfound GraphQL API with role, skill, and location filters"

    def _build_graphql_payload(self, config: dict, page: int = 1) -> dict:
        """Builds the GraphQL request payload from the user's config."""
        filter_input = {}

        filter_input["page"] = page

        # Location tag IDs (comma-separated string in config)
        location_tags = config.get("locationTagIds", "")
        if location_tags:
            ids = [t.strip() for t in str(location_tags).split(",") if t.strip()]
            filter_input["locationTagIds"] = ids

        # Remote company location tag IDs
        remote_loc_tags = config.get("remoteCompanyLocationTagIds", "")
        if remote_loc_tags:
            ids = [t.strip() for t in str(remote_loc_tags).split(",") if t.strip()]
            filter_input["remoteCompanyLocationTagIds"] = ids

        # Role tag IDs
        role_tags = config.get("roleTagIds", "")
        if role_tags:
            ids = [t.strip() for t in str(role_tags).split(",") if t.strip()]
            filter_input["roleTagIds"] = ids

        # Skill tag IDs
        skill_tags = config.get("skillTagIds", "")
        if skill_tags:
            ids = [t.strip() for t in str(skill_tags).split(",") if t.strip()]
            filter_input["skillTagIds"] = ids

        # Experience range
        min_exp = config.get("yearsExperienceMin")
        max_exp = config.get("yearsExperienceMax")
        if min_exp is not None or max_exp is not None:
            filter_input["yearsExperience"] = {
                "min": int(min_exp) if min_exp not in (None, "", "null") else None,
                "max": int(max_exp) if max_exp not in (None, "", "null") else None,
            }

        filter_input["includeJobsWithoutExperience"] = config.get("includeJobsWithoutExperience", True)

        # Job types
        job_types = config.get("jobTypes", "full_time")
        if isinstance(job_types, str):
            job_types = [t.strip() for t in job_types.split(",") if t.strip()]
        filter_input["jobTypes"] = job_types

        # Remote preference
        work_mode = str(config.get("workMode", "remote")).lower()
        remote_pref = REMOTE_PREFERENCE_MAP.get(work_mode)
        if remote_pref:
            filter_input["remotePreference"] = remote_pref

        # Salary range
        salary_min = config.get("salaryMin")
        salary_max = config.get("salaryMax")
        filter_input["salary"] = {
            "min": int(salary_min) if salary_min not in (None, "", "null") else None,
            "max": int(salary_max) if salary_max not in (None, "", "null") else None,
        }

        # Equity range
        filter_input["equity"] = {"min": None, "max": None}

        # Custom Apollo signature & cfp from config (rotatable by user)
        apollo_sig = config.get("apolloSignature", "")
        wf_cfp = config.get("wfCfp", "")
        operation_id = config.get("operationId", DEFAULT_OPERATION_ID)

        payload = {
            "operationName": "JobSearchResultsX",
            "variables": {"filterConfigurationInput": filter_input},
            "extensions": {"operationId": operation_id},
        }

        return payload, apollo_sig, wf_cfp

    def _fetch_page(self, config: dict, page: int) -> dict:
        """Fetches a single page of results from the Wellfound GraphQL API."""
        payload, apollo_sig, wf_cfp = self._build_graphql_payload(config, page)
        body = json.dumps(payload).encode("utf-8")

        headers = dict(DEFAULT_HEADERS)
        if apollo_sig:
            headers["x-apollo-signature"] = apollo_sig
        if wf_cfp:
            headers["x-wf-cfp"] = wf_cfp

        req = urllib.request.Request(WELLFOUND_GRAPHQL_URL, data=body, headers=headers, method="POST")

        for attempt in range(2):
            try:
                with urllib.request.urlopen(req, timeout=20) as resp:
                    return json.loads(resp.read().decode("utf-8"))
            except urllib.error.HTTPError as he:
                if he.code == 429:
                    print(f"[Wellfound Provider] Rate-limited (HTTP 429); waiting 5s before retry...", flush=True)
                    time.sleep(5)
                else:
                    print(f"[Wellfound Provider] HTTP {he.code} on page {page}", flush=True)
                    raise ScraperError("wellfound", f"Wellfound API returned HTTP {he.code}")
            except Exception as e:
                if attempt == 0:
                    print(f"[Wellfound Provider] Fetch error on page {page}: {e}; retrying...", flush=True)
                    time.sleep(2)
                else:
                    raise ScraperError("wellfound", f"Could not fetch Wellfound page {page}: {e}")
        return {}

    @staticmethod
    def _extract_jobs_from_response(data: dict) -> tuple:
        """Parses the GraphQL response and returns (jobs_list, has_next_page)."""
        # Navigate the GraphQL response structure
        # Typical path: data -> talent -> jobSearchResults -> edges / pageInfo
        talent = (data.get("data") or {}).get("talent") or {}
        search_results = talent.get("jobSearchResults") or talent.get("jobListings") or {}

        # Try multiple possible response shapes
        edges = search_results.get("edges") or search_results.get("results") or []
        page_info = search_results.get("pageInfo") or {}
        has_next = page_info.get("hasNextPage", bool(edges))
        total_count = search_results.get("totalCount") or search_results.get("totalStartupCount") or 0

        jobs = []
        for edge in edges:
            node = edge.get("node") or edge if isinstance(edge, dict) else {}
            # The node may contain the job listing directly or nested under "listing"
            listing = node.get("listing") or node.get("jobListing") or node
            startup = listing.get("startup") or listing.get("company") or node.get("startup") or {}

            job_id = str(listing.get("id") or node.get("id") or "")
            title = listing.get("title") or node.get("title") or ""
            company_name = startup.get("name") or ""
            company_slug = startup.get("slug") or ""

            # Location
            location_parts = []
            remote_str = listing.get("remote") or listing.get("remotePolicy") or ""
            if remote_str:
                location_parts.append(str(remote_str))
            loc_names = listing.get("locationNames") or listing.get("locations") or []
            if isinstance(loc_names, list):
                location_parts.extend([str(l) for l in loc_names if l])
            elif isinstance(loc_names, str) and loc_names:
                location_parts.append(loc_names)
            location = ", ".join(location_parts) if location_parts else "Remote"

            # Description / snippet
            description = listing.get("description") or listing.get("descriptionText") or listing.get("snippet") or ""
            if isinstance(description, str) and "<" in description:
                # Strip HTML tags for plain text
                description = re.sub(r'<[^>]+>', ' ', description)
                description = re.sub(r'\s+', ' ', description).strip()

            # Compensation
            comp = listing.get("compensation") or {}
            salary_str = ""
            if comp:
                sal_min = comp.get("min") or comp.get("salaryMin")
                sal_max = comp.get("max") or comp.get("salaryMax")
                currency = comp.get("currency") or "USD"
                if sal_min or sal_max:
                    salary_str = f"{currency} {sal_min or '?'} - {sal_max or '?'}"

            # Date posted
            created_at = listing.get("createdAt") or listing.get("liveStartAt") or node.get("createdAt") or ""
            date_posted = ""
            if created_at:
                try:
                    if isinstance(created_at, (int, float)):
                        date_posted = datetime.utcfromtimestamp(created_at).strftime("%Y-%m-%d")
                    else:
                        date_posted = to_iso_date(str(created_at))
                except Exception:
                    date_posted = str(created_at)[:10]

            # Reference URL
            slug = listing.get("slug") or ""
            if slug and company_slug:
                ref_url = f"https://wellfound.com/jobs/{company_slug}/{slug}"
            elif job_id:
                ref_url = f"https://wellfound.com/jobs?jid={job_id}"
            else:
                ref_url = "https://wellfound.com/jobs"

            # Skills / tags
            skills = []
            for tag in (listing.get("skills") or listing.get("tags") or []):
                if isinstance(tag, dict):
                    skills.append(tag.get("name") or tag.get("displayName") or "")
                elif isinstance(tag, str):
                    skills.append(tag)
            skills = [s for s in skills if s]

            jobs.append({
                "job_id": job_id,
                "title": title,
                "company": company_name,
                "location": location,
                "description": description,
                "salary": salary_str,
                "date_posted": date_posted,
                "ref_url": ref_url,
                "skills": skills,
            })

        return jobs, has_next, total_count

    def scrape(self, config: dict, max_jobs: int = 25) -> list:
        role_desc = config.get("role", config.get("roleTagIds", "Startup roles"))
        print(f"[Wellfound Provider] Starting scrape | Roles: '{role_desc}' | Work Mode: '{config.get('workMode', 'remote')}' | Max: {max_jobs}")

        # Load blacklist
        blacklisted_set = set()
        try:
            db = get_db()
            if db is not None:
                blacklisted_docs = db["blacklisted_companies"].find({}, {"normalized_company": 1})
                blacklisted_set = {doc["normalized_company"] for doc in blacklisted_docs if "normalized_company" in doc}
        except Exception:
            pass

        all_jobs = []
        seen_refs = set()
        page = 1
        max_pages = max(1, (max_jobs + 9) // 10)

        while page <= max_pages and len(all_jobs) < max_jobs:
            print(f"[Wellfound Provider] Fetching page {page}...", flush=True)
            try:
                data = self._fetch_page(config, page)
            except ScraperError:
                if page == 1:
                    raise
                print(f"[Wellfound Provider] Could not fetch page {page}; stopping pagination.")
                break

            if not data:
                break

            # Check for GraphQL errors
            errors = data.get("errors")
            if errors:
                err_msg = errors[0].get("message", str(errors[0])) if errors else "Unknown GraphQL error"
                if page == 1:
                    raise ScraperError("wellfound", f"GraphQL error: {err_msg}")
                print(f"[Wellfound Provider] GraphQL error on page {page}: {err_msg}; stopping.")
                break

            jobs, has_next, total_count = self._extract_jobs_from_response(data)

            if page == 1 and total_count:
                print(f"[Wellfound Provider] Total results available: {total_count}")

            if not jobs:
                print(f"[Wellfound Provider] No jobs on page {page}; stopping.")
                break

            page_added = 0
            for job in jobs:
                if len(all_jobs) >= max_jobs:
                    break

                ref_url = job["ref_url"]
                if ref_url in seen_refs:
                    continue
                seen_refs.add(ref_url)

                company = job["company"] or "Unknown Startup"

                # Blacklist check
                try:
                    if normalize_company_name(company) in blacklisted_set:
                        print(f"  -> [Blacklisted] Skipping '{job['title']}' at '{company}'")
                        continue
                except Exception:
                    pass

                desc_parts = [f"Position: {job['title']} at {company}"]
                if job["location"]:
                    desc_parts.append(f"Location: {job['location']}")
                if job["salary"]:
                    desc_parts.append(f"Compensation: {job['salary']}")
                if job["description"]:
                    desc_parts.append(f"Description:\n{job['description']}")
                if job["skills"]:
                    desc_parts.append(f"Skills: {', '.join(job['skills'])}")

                all_jobs.append({
                    "JobId": f"wf_{job['job_id']}" if job["job_id"] else f"wf_{len(all_jobs)+1}",
                    "Title": job["title"],
                    "Company": company,
                    "Location": job["location"],
                    "ReferenceURL": ref_url,
                    "Description": "\n\n".join(desc_parts),
                    "DatePosted": job["date_posted"],
                    "Source": "wellfound",
                    "Salary": job["salary"],
                    "Skills": job["skills"],
                    "ContactEmail": "",
                })
                page_added += 1
                print(f"  -> [Wellfound] Scraped: {job['title']} at {company}")

            print(f"[Wellfound Provider] Page {page} yielded {page_added} new jobs.")
            if page_added == 0 or not has_next:
                break

            page += 1
            time.sleep(1.5)

        print(f"[Wellfound Provider] Extraction finished. Total jobs: {len(all_jobs)}")
        return all_jobs
