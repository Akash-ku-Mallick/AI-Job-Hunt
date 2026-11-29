import json
import os
import sys
import unittest
import urllib.parse
from unittest.mock import patch

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, ROOT)

from scraper_engine import registry  # noqa: E402
from scraper_engine.base import ScraperAuthError  # noqa: E402
from scraper_engine.greenhouse_provider import (  # noqa: E402
    GreenhouseProvider,
    build_search_url,
    compose_job_description,
    detect_greenhouse_logout,
    extract_cards_from_dom_html,
    extract_inertia_page_from_html,
    extract_xhr_response_json,
    parse_greenhouse_url,
    parse_job_posts_from_page,
)


SAMPLE_URL = (
    "https://my.greenhouse.io/jobs/search?query=frontend"
    "&date_posted=past_ten_days&salary=more_than_80k"
    "&work_type[]=remote&work_type[]=hybrid&employment_type[]=full_time"
)


class TestGreenhouseProvider(unittest.TestCase):
    def test_provider_registered(self):
        p = registry.get("greenhouse")
        self.assertIsNotNone(p)
        self.assertEqual(p.provider_id, "greenhouse")

    def test_parse_and_build_search_url(self):
        parsed = parse_greenhouse_url(SAMPLE_URL)
        self.assertEqual(parsed["role"], "frontend")
        self.assertEqual(parsed["datePosted"], "past_ten_days")
        self.assertEqual(parsed["salaryBucket"], "more_than_80k")
        self.assertEqual(parsed["workTypes"], ["remote", "hybrid"])
        self.assertEqual(parsed["employmentTypes"], ["full_time"])

        built_p1 = build_search_url(parsed, page=1)
        q1 = urllib.parse.parse_qs(urllib.parse.urlparse(built_p1).query)
        self.assertEqual(q1["query"], ["frontend"])
        self.assertEqual(q1["date_posted"], ["past_ten_days"])
        self.assertEqual(q1["salary"], ["more_than_80k"])
        self.assertEqual(q1["work_type[]"], ["remote", "hybrid"])
        self.assertEqual(q1["employment_type[]"], ["full_time"])
        self.assertNotIn("page", q1)

        # customUrl keeps multi-value array params intact across pages
        built_p2 = build_search_url({"customUrl": SAMPLE_URL}, page=2)
        q2 = urllib.parse.parse_qs(urllib.parse.urlparse(built_p2).query)
        self.assertEqual(q2["work_type[]"], ["remote", "hybrid"])
        self.assertEqual(q2["employment_type[]"], ["full_time"])
        self.assertEqual(q2["page"], ["2"])

    def test_detect_logout_when_redirected_to_sign_in(self):
        self.assertIsNotNone(
            detect_greenhouse_logout(
                {"component": "login", "props": {"currentUserId": None}},
                "https://my.greenhouse.io/jobs/search",
            )
        )
        self.assertIsNotNone(
            detect_greenhouse_logout(None, "https://my.greenhouse.io/users/sign_in")
        )
        self.assertIsNone(
            detect_greenhouse_logout(
                {"component": "JobSearch", "props": {"jobPosts": []}},
                "https://my.greenhouse.io/jobs/search",
            )
        )

    def test_extract_inertia_and_scrape_end_to_end(self):
        payload = {
            "component": "JobSearch",
            "props": {
                "moreResultsAvailable": False,
                "jobPosts": [
                    {
                        "id": 987654,
                        "title": "Senior Frontend Engineer",
                        "companyName": "Acme Corp",
                        "locations": [{"name": "Remote - US"}],
                        "workType": "remote",
                        "firstPublished": "2026-11-25T10:00:00Z",
                        "viewJobPath": "/jobs/987654",
                        "publicUrl": "https://boards.greenhouse.io/acme/jobs/987654",
                        "urlToken": "acme",
                        "payRanges": [{"title": "Base", "min": "$140,000", "max": "$170,000"}],
                    }
                ],
            },
        }
        html = f"<html><body><div id='app' data-page='{json.dumps(payload)}'></div></body></html>"
        extracted = extract_inertia_page_from_html(html)
        self.assertIsNotNone(extracted)
        posts, more = parse_job_posts_from_page(extracted)
        self.assertEqual(len(posts), 1)
        self.assertFalse(more)

        desc, pay = compose_job_description(
            {
                "jobPost": {
                    "introduction": "<p>Intro line</p>",
                    "content": "<ul><li>React</li><li>TypeScript</li></ul>",
                    "pay_range_string": "$140k - $170k",
                }
            },
            posts[0],
        )
        self.assertIn("Intro line", desc)
        self.assertIn("- React", desc)
        self.assertEqual(pay, "$140k - $170k")

        prov = GreenhouseProvider()
        modal_response = {
            "jobPost": {
                "introduction": "<p>Build fast UIs.</p>",
                "content": "<p>Requirements: React &amp; Next.js</p>",
                "pay_range_string": "$140,000 - $170,000",
                "public_url": "https://boards.greenhouse.io/acme/jobs/987654",
            }
        }
        with patch.object(prov, "_open_session", return_value=None), \
             patch.object(prov, "_close_session", return_value=None), \
             patch.object(prov, "_load_blacklisted_companies", return_value=set()), \
             patch.object(prov, "_load_search_page", return_value=payload), \
             patch.object(prov, "_fetch_modal_detail", return_value=modal_response):
            jobs = prov.scrape({"customUrl": SAMPLE_URL}, max_jobs=10)

        self.assertEqual(len(jobs), 1)
        self.assertEqual(jobs[0]["Title"], "Senior Frontend Engineer")
        self.assertEqual(jobs[0]["Company"], "Acme Corp")
        self.assertEqual(jobs[0]["Source"], "greenhouse")
        self.assertEqual(jobs[0]["DatePosted"], "2026-11-25")
        self.assertIn("Requirements: React & Next.js", jobs[0]["Description"])
        self.assertEqual(jobs[0]["Salary"], "$140,000 - $170,000")

    def test_scrape_raises_auth_error_on_login_wall(self):
        prov = GreenhouseProvider()
        with patch.object(prov, "_open_session", return_value=None), \
             patch.object(prov, "_close_session", return_value=None), \
             patch.object(
                 prov,
                 "_load_search_page",
                 side_effect=ScraperAuthError("greenhouse", "login required"),
             ):
            with self.assertRaises(ScraperAuthError):
                prov.scrape({"role": "frontend"}, max_jobs=5)


    def test_xhr_and_dom_fallbacks(self):
        xhr_log = (
            "request_id=abc\n"
            "status=200\n"
            'response_body={"component":"jobs","props":{"jobPosts":[{"id":123,"title":"Frontend Eng"}],"moreResultsAvailable":true}}\n'
        )
        parsed = extract_xhr_response_json(xhr_log)
        self.assertIsNotNone(parsed)
        posts, more = parse_job_posts_from_page(parsed)
        self.assertEqual(len(posts), 1)
        self.assertTrue(more)

        dom_html = (
            '<div data-provides="search-result" data-loading="false">'
            '<a href="/jobs/sumologic/8415608">'
            '<h4 class="section-title">Frontend Software Engineer II</h4>'
            '<p class="body">Sumo Logic</p>'
            '<span class="tag-text">Remote</span>'
            '<span class="tag-text">San Jose, CA</span>'
            "</a></div>"
        )
        cards = extract_cards_from_dom_html(dom_html)
        self.assertEqual(len(cards), 1)
        self.assertEqual(cards[0]["id"], "8415608")
        self.assertEqual(cards[0]["urlToken"], "sumologic")
        self.assertEqual(cards[0]["companyName"], "Sumo Logic")
        self.assertEqual(cards[0]["workType"], "remote")


if __name__ == "__main__":
    unittest.main(verbosity=2)
