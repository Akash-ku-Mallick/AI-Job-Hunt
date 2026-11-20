"""Offline tests for Indeed multi-target searches (no browser, no network, no DB).

    python tests/test_indeed_targets.py
"""
import os
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, ROOT)

from scraper_engine.indeed_provider import IndeedProvider, indeed_targets, split_locations  # noqa: E402


def test_comma_split_migration():
    assert split_locations("Mohali, Gurugram;Noida / mohali ,") == ["Mohali", "Gurugram", "Noida"]
    t = indeed_targets({"role": "Full Stack Developer", "location": "Mohali, Gurugram, Noida", "salaryMin": "50000"})
    assert [x["location"] for x in t] == ["Mohali", "Gurugram", "Noida"]
    assert all(x["role"] == "Full Stack Developer" and x["salaryMin"] == "50000" for x in t)


def test_explicit_searches_inherit_and_dedupe():
    cfg = {"role": "Dev", "location": "X", "salaryMin": "10", "llmModel": "m",
           "searches": [{"role": "Node", "location": "Pune", "salaryMin": "99"},
                        {"role": "", "location": "Noida, Delhi"},
                        {"role": "node", "location": "pune"}]}
    t = indeed_targets(cfg)
    assert [(x["role"], x["location"]) for x in t] == [("Node", "Pune"), ("Dev", "Noida"), ("Dev", "Delhi")]
    assert t[0]["salaryMin"] == "99" and t[1]["salaryMin"] == "10" and t[1]["llmModel"] == "m"


def test_iteration_budget_dedupe_and_tagging():
    prov = IndeedProvider()
    calls = []
    pages = {"Mohali": ["a", "b", "c", "d"], "Gurugram": ["c", "e", "f"], "Noida": ["g", "h"]}

    def collect(url, location, budget, bl, path, seen):
        calls.append((location, budget))
        out = []
        for k in pages[location]:
            if k not in seen and len(out) < budget:
                seen.add(k)
                out.append({"JobId": k, "Location": location})
        return out, None, None, 1

    prov._collect_pages = collect
    prov._finalize_jobs = lambda raw, *a: raw
    prov._close_session = lambda: None
    cfg = {"role": "FS", "location": "Mohali, Gurugram, Noida", "salaryMin": "5"}
    jobs = prov._scrape_targets(cfg, indeed_targets(cfg), 6, lambda c: False, "x")
    assert [c[0] for c in calls] == ["Mohali", "Gurugram", "Noida"]
    assert calls[0][1] == 2  # 6 jobs over 3 targets
    assert len({j["JobId"] for j in jobs}) == len(jobs) <= 6
    assert all(j["_target"]["role"] == "FS" and j["_target"]["location"] == j["Location"] for j in jobs)


def test_multi_country_disabled_defaults_to_single_domain():
    cfg = {
        "role": "Full Stack Engineer",
        "location": "Remote",
        "multiCountry": {"enabled": False}
    }
    targets = indeed_targets(cfg)
    assert len(targets) == 1
    assert targets[0]["domain"] == "in.indeed.com"
    assert targets[0]["country"] == "in"


def test_multi_country_expansion_and_individual_toggles():
    cfg = {
        "role": "Full Stack Engineer",
        "location": "Remote",
        "multiCountry": {
            "enabled": True,
            "countries": [
                {"code": "in", "name": "India", "domain": "in.indeed.com", "enabled": True},
                {"code": "ae", "name": "United Arab Emirates", "domain": "ae.indeed.com", "enabled": True},
                {"code": "uk", "name": "United Kingdom", "domain": "uk.indeed.com", "enabled": False},
                {"code": "us", "name": "United States", "domain": "www.indeed.com", "enabled": True},
            ]
        }
    }
    targets = indeed_targets(cfg)
    # uk is disabled, so only in, ae, us
    assert len(targets) == 3
    domains = [t["domain"] for t in targets]
    assert domains == ["in.indeed.com", "ae.indeed.com", "www.indeed.com"]
    countries = [t["country"] for t in targets]
    assert countries == ["in", "ae", "us"]


def test_multi_country_target_specific_domain_override():
    cfg = {
        "multiCountry": {
            "enabled": True,
            "countries": [
                {"code": "in", "name": "India", "domain": "in.indeed.com", "enabled": True},
                {"code": "ae", "name": "United Arab Emirates", "domain": "ae.indeed.com", "enabled": True},
            ]
        },
        "searches": [
            {"role": "React Developer", "location": "Remote"},
            {"role": "AI Engineer", "location": "Remote", "domain": "ca.indeed.com", "country": "ca"}
        ]
    }
    targets = indeed_targets(cfg)
    # First search expands to in + ae (2). Second search has explicit domain ca (1). Total = 3
    assert len(targets) == 3
    assert targets[0]["domain"] == "in.indeed.com"
    assert targets[1]["domain"] == "ae.indeed.com"
    assert targets[2]["domain"] == "ca.indeed.com"
    assert targets[2]["role"] == "AI Engineer"


def test_multi_country_search_url_formatting():
    prov = IndeedProvider()
    cfg = {"fromage": "7", "radius": "25"}
    t_ae = {"role": "AI Engineer", "location": "Remote", "domain": "ae.indeed.com"}
    t_uk_blank_loc = {"role": "Full Stack Developer", "location": "", "workMode": "On-site", "domain": "uk.indeed.com"}
    t_us_remote_auto = {"role": "Full Stack Engineer", "location": "", "workMode": "Remote", "domain": "www.indeed.com"}

    url_ae = prov._search_url(cfg, t_ae)
    assert url_ae.startswith("https://ae.indeed.com/jobs?q=AI%20Engineer&l=Remote")
    assert "fromage=7" in url_ae

    url_uk = prov._search_url(cfg, t_uk_blank_loc)
    assert url_uk.startswith("https://uk.indeed.com/jobs?q=Full%20Stack%20Developer&fromage=7")
    assert "&l=" not in url_uk  # Non-remote blank location allows country-wide search

    # autoRemoteLocation injects &l=Remote for remote roles when location is blank
    url_us = prov._search_url(cfg, t_us_remote_auto)
    assert url_us.startswith("https://www.indeed.com/jobs?q=Full%20Stack%20Engineer&l=Remote")


def test_auto_remote_location_configurable():
    prov = IndeedProvider()
    t_remote_blank = {"role": "React Developer", "location": "", "workMode": "Remote", "domain": "in.indeed.com"}

    # Enabled by default: injects &l=Remote
    url_enabled = prov._search_url({"autoRemoteLocation": True}, t_remote_blank)
    assert "&l=Remote" in url_enabled

    # Explicitly disabled in config: leaves &l= omitted
    url_disabled = prov._search_url({"autoRemoteLocation": False}, t_remote_blank)
    assert "&l=" not in url_disabled

    # Explicit location preserves specific location
    t_explicit_loc = {"role": "React Developer", "location": "Bengaluru", "workMode": "Remote", "domain": "in.indeed.com"}
    url_explicit = prov._search_url({"autoRemoteLocation": True}, t_explicit_loc)
    assert "&l=Bengaluru" in url_explicit


if __name__ == "__main__":
    n = 0
    for name, fn in sorted(globals().items()):
        if name.startswith("test_") and callable(fn):
            fn()
            n += 1
            print("PASS", name)
    print(f"{n} passed")
