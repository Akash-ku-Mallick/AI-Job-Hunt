"""Tests for structured .pipeline_events.jsonl emission from pipeline_events and fast_filter."""
import json
import os
import sys
import tempfile
from unittest.mock import patch

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, ROOT)

from scraper_engine import fast_filter, pipeline_events  # noqa: E402


def test_emit_and_reset_events():
    with tempfile.TemporaryDirectory() as tmp:
        ev_file = os.path.join(tmp, ".pipeline_events.jsonl")
        pipeline_events.reset_events(path=ev_file)
        pipeline_events.emit_pipeline_event(
            "scraping",
            "scrape_start",
            worker_id="scraper-linkedin",
            provider="linkedin",
            path=ev_file,
        )
        pipeline_events.emit_pipeline_event(
            "tier2",
            "tier2_qualified",
            worker_id="llm-1",
            title="Senior Engineer",
            company="Acme",
            score=85,
            path=ev_file,
        )
        with open(ev_file, "r", encoding="utf-8") as f:
            lines = [json.loads(line) for line in f if line.strip()]
        assert len(lines) == 2
        assert lines[0]["seq"] == 1 and lines[0]["workerId"] == "scraper-linkedin"
        assert lines[1]["seq"] == 2 and lines[1]["score"] == 85

        pipeline_events.reset_events(path=ev_file)
        with open(ev_file, "r", encoding="utf-8") as f:
            assert f.read() == ""


def test_fast_filter_emits_tier1_and_tier2_worker_events():
    with tempfile.TemporaryDirectory() as tmp:
        ev_file = os.path.join(tmp, ".pipeline_events.jsonl")
        orig_file = pipeline_events.PIPELINE_EVENTS_FILE
        pipeline_events.PIPELINE_EVENTS_FILE = ev_file
        try:
            pipeline_events.reset_events(path=ev_file)
            jobs = [
                {"Title": "Full Stack Engineer", "Company": "Alpha", "Description": "React Node", "Source": "linkedin"},
                {"Title": "Delivery Driver", "Company": "Beta", "Description": "Van", "Source": "linkedin"},
            ]
            cfg = {"role": "Full Stack Engineer", "minScore": 70, "llmModel": "openai/gpt-oss-120b"}
            with patch.object(fast_filter, "get_blacklisted_companies", return_value=set()):
                passed, rejected = fast_filter.tier1_heuristic_prefilter(jobs, cfg)
            assert len(passed) == 1 and len(rejected) == 1

            def fake_score(**kwargs):
                return {"score": 8, "match_score_pct": 80, "reasoning": "Strong match"}

            with patch.object(fast_filter, "get_match_score", side_effect=fake_score):
                qualified = fast_filter.tier2_parallel_llm_filter(passed, cfg, cv_text="React Node", max_workers=2)
            assert len(qualified) == 1

            with open(ev_file, "r", encoding="utf-8") as f:
                events = [json.loads(line) for line in f if line.strip()]

            actions = [e["action"] for e in events]
            assert "tier1_done" in actions
            assert "tier2_start" in actions
            assert "tier2_eval_start" in actions
            assert "tier2_qualified" in actions
            qual_ev = next(e for e in events if e["action"] == "tier2_qualified")
            assert qual_ev["workerId"] in ("llm-1", "llm-2")
            assert qual_ev["score"] == 80
        finally:
            pipeline_events.PIPELINE_EVENTS_FILE = orig_file


if __name__ == "__main__":
    test_emit_and_reset_events()
    test_fast_filter_emits_tier1_and_tier2_worker_events()
    print("All pipeline_events tests passed!")
