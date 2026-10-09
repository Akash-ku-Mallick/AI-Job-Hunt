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


if __name__ == "__main__":
    n = 0
    for name, fn in sorted(globals().items()):
        if name.startswith("test_") and callable(fn):
            fn()
            n += 1
            print("PASS", name)
    print(f"{n} passed")
