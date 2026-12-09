import unittest
from unittest.mock import patch
from campaigns.prospect_scraper import (
    _discover_and_verify_email,
    extract_title_and_company,
    next_run_for_interval,
    normalize_linkedin_url,
    parse_people_search_html,
    parse_post_engagers_html,
    run_due_scheduled_sources,
    scrape_linkedin_source,
    split_person_name,
)
from campaigns import prospect_ai as pai
from campaigns import prospect_scraper as ps
from hr_finder import domains as hr_domains
from hr_finder import verify as hr_verify


PEOPLE_SEARCH_HTML = """
<html><body>
<ul>
  <li class="reusable-search__result-container">
    <span class="entity-result__title-text">
      <a href="https://www.linkedin.com/in/priya-sharma-hr/?miniProfileUrn=urn%3Ali%3Afs_miniProfile%3A123">
        <span aria-hidden="true">Priya Sharma (she/her)</span>
      </a>
    </span>
    <div class="entity-result__primary-subtitle">Senior Talent Acquisition Specialist at Razorpay</div>
    <div class="entity-result__secondary-subtitle">Bengaluru, Karnataka, India</div>
    <div class="entity-result__summary">Actively #hiring Full Stack Engineers across Platform</div>
  </li>
  <li class="reusable-search__result-container">
    <span class="entity-result__title-text">
      <a href="/in/rahul-verma-talent?trk=people_search">
        <span aria-hidden="true">Rahul Verma | SHRM-SCP</span>
      </a>
    </span>
    <div class="entity-result__primary-subtitle">HR Business Partner @ Cred</div>
    <div class="entity-result__secondary-subtitle">Mumbai, India</div>
  </li>
  <li class="reusable-search__result-container">
    <span class="entity-result__title-text">
      <a href="https://www.linkedin.com/in/locked-user">LinkedIn Member</a>
    </span>
  </li>
</ul>
</body></html>
"""

POST_ENGAGER_HTML = """
<html><body>
  <div class="feed-shared-update-v2">
    <div class="update-components-actor__container">
      <a href="https://www.linkedin.com/in/ananya-sen-ta/?trk=feed">
        <span class="update-components-actor__name">Ananya Sen</span>
      </a>
      <span class="update-components-actor__description">Lead Recruiter at Zepto</span>
    </div>
    <div class="feed-shared-update-v2__description">We're hiring Senior Next.js and Node.js engineers in Bengaluru!</div>
    <article class="comments-comment-item">
      <a href="https://www.linkedin.com/in/vikram-bose-hr/">
        <span class="comments-post-meta__name-text">Vikram Bose</span>
      </a>
      <span class="comments-post-meta__headline">Tech Recruiter at Groww</span>
      <div class="comments-comment-item__main-content">Interested in connecting with strong full stack folks.</div>
    </article>
  </div>
</body></html>
"""


class TestProspectScraper(unittest.TestCase):
    def test_url_and_name_normalization(self):
        self.assertEqual(
            normalize_linkedin_url("https://in.linkedin.com/in/jane-doe-123/?miniProfileUrn=xyz"),
            "https://www.linkedin.com/in/jane-doe-123/",
        )
        self.assertEqual(split_person_name("Priya Sharma (she/her)"), ("Priya", "Sharma"))
        self.assertEqual(split_person_name("Rahul Verma | SHRM-SCP"), ("Rahul", "Verma"))
        self.assertEqual(extract_title_and_company("HR Lead at Razorpay"), ("HR Lead", "Razorpay"))
        self.assertEqual(extract_title_and_company("Talent Partner @ Swiggy"), ("Talent Partner", "Swiggy"))

    def test_parse_people_search_html(self):
        rows = parse_people_search_html(PEOPLE_SEARCH_HTML)
        self.assertEqual(len(rows), 2)
        self.assertEqual(rows[0]["firstName"], "Priya")
        self.assertEqual(rows[0]["lastName"], "Sharma")
        self.assertEqual(rows[0]["company_name"], "Razorpay")
        self.assertEqual(rows[0]["job_title"], "Senior Talent Acquisition Specialist")
        self.assertTrue(rows[0]["hiringBadge"])
        self.assertEqual(rows[0]["linkedinUrl"], "https://www.linkedin.com/in/priya-sharma-hr/")

        self.assertEqual(rows[1]["firstName"], "Rahul")
        self.assertEqual(rows[1]["company_name"], "Cred")
        self.assertFalse(rows[1]["hiringBadge"])

    def test_parse_post_engagers_html(self):
        rows = parse_post_engagers_html(POST_ENGAGER_HTML, source_url="https://www.linkedin.com/posts/123")
        self.assertEqual(len(rows), 2)
        self.assertEqual(rows[0]["engagementType"], "post_author")
        self.assertEqual(rows[0]["company_name"], "Zepto")
        self.assertTrue(rows[0]["hiringBadge"])
        self.assertEqual(rows[1]["engagementType"], "commenter")
        self.assertEqual(rows[1]["company_name"], "Groww")

    def test_parse_2026_listitem_dom_ignores_mutuals(self):
        html_2026 = """
        <div role="list">
          <div role="listitem">
            <a href="https://www.linkedin.com/in/nishantsinhatarget/">
              <span>Nishant Kuumaar Nishant Kuumaar • 2nd Director HR @ Ceragon Networks</span>
            </a>
            <a href="https://www.linkedin.com/in/nishantsinhatarget/">Nishant Kuumaar</a>
            <div>• 2nd</div>
            <div>Director HR @ Ceragon Networks - Product R&D and GCC</div>
            <div>Greater Bengaluru Area</div>
            <div>Connect</div>
            <div><a href="https://www.linkedin.com/in/nitesh-kumar-jena/">Nitesh Kumar Jena</a> is a mutual connection</div>
            <div>Director HR at Ceragon Networks since May 2024. #hiring</div>
          </div>
        </div>
        """
        rows = parse_people_search_html(html_2026)
        self.assertEqual(len(rows), 1)
        self.assertEqual(rows[0]["firstName"], "Nishant")
        self.assertEqual(rows[0]["lastName"], "Kuumaar")
        self.assertEqual(rows[0]["job_title"], "Director HR")
        self.assertEqual(rows[0]["company_name"], "Ceragon Networks")
        self.assertEqual(rows[0]["location"], "Greater Bengaluru Area")
        self.assertTrue(rows[0]["hiringBadge"])

    def test_intent_scoring_and_hook(self):
        hot_prospect = {
            "firstName": "Priya",
            "lastName": "Sharma",
            "job_title": "Senior Talent Acquisition Specialist",
            "company_name": "Razorpay",
            "location": "Bengaluru",
            "hiringBadge": True,
        }
        sigs = pai.build_intent_signals(
            hot_prospect,
            source={"sourceType": "people_search", "name": "HR Bengaluru", "url": "https://linkedin.com/..."},
            open_jobs=[{"title": "Full Stack Engineer", "company": "Razorpay", "url": "https://linkedin.com/jobs/1"}],
        )
        temp, icp = pai.score_intent_and_icp(hot_prospect, signals=sigs, open_jobs=[{"title": "Full Stack Engineer"}], email_label="verified")
        self.assertEqual(temp, "hot")
        self.assertGreaterEqual(icp, 80)
        hook = pai.deterministic_hook(hot_prospect, signals=sigs, open_jobs=[{"title": "Full Stack Engineer"}])
        self.assertIn("Razorpay", hook)

    def test_discover_and_verify_email_uses_real_verify_candidates(self):
        updates = []

        class FakeCursor:
            def limit(self, _n):
                return []

        class FakeContacts:
            def find(self, *_args, **_kwargs):
                return FakeCursor()

            def update_one(self, flt, upd):
                updates.append((flt, upd))

        class FakeDB(dict):
            def __getitem__(self, key):
                if key == "hr_contacts":
                    return fake_contacts
                raise KeyError(key)

        fake_contacts = FakeContacts()
        db = FakeDB()
        doc = {
            "_id": "c1",
            "firstName": "Priya",
            "lastName": "Sharma",
            "company_name": "Razorpay",
            "location": "Bengaluru",
        }
        canned_best = {
            "email": "priya.sharma@razorpay.com",
            "label": "verified",
            "verificationStatus": "deliverable",
            "isCatchAll": False,
            "smtpStatus": "250 2.1.5 OK",
        }
        with patch.object(hr_domains, "resolve", return_value=("razorpay.com", "mock", [])), \
             patch.object(hr_verify, "smtp_candidates", return_value=(canned_best, [canned_best])) as mock_smtp, \
             patch.object(hr_verify, "verifalia_enabled", return_value=False):
            label, used = _discover_and_verify_email(db, doc, verify_budget_left=5)

        self.assertEqual(label, "verified")
        self.assertEqual(used, 1)
        mock_smtp.assert_called_once()
        self.assertEqual(len(updates), 1)
        self.assertEqual(updates[0][1]["$set"]["proEmail"], "priya.sharma@razorpay.com")
        self.assertEqual(updates[0][1]["$set"]["verifiedEmail"], "priya.sharma@razorpay.com")

    def test_people_search_cursor_pagination_and_wrap(self):
        class FakeRuns:
            def find(self, *_args, **_kwargs):
                return []

        class FakeDB(dict):
            def __getitem__(self, key):
                if key == "prospect_source_runs":
                    return FakeRuns()
                raise KeyError(key)

        db = FakeDB()
        source = {
            "sourceType": "people_search",
            "url": "https://www.linkedin.com/search/results/people/?keywords=hr",
            "maxPagesPerRun": 2,
            "maxProfilesPerRun": 25,
            "dailyProfileCap": 40,
            "nextPageCursor": 3,
        }
        visited = []

        def fake_nav(u):
            visited.append(u)
            if "page=3" in u:
                return PEOPLE_SEARCH_HTML, u
            return "<html><body>No more matches</body></html>", u

        with patch.object(ps, "_ensure_browser_navigated", side_effect=fake_nav):
            rows, meta = scrape_linkedin_source(db, "u1", source)

        self.assertEqual(len(rows), 2)
        self.assertIn("page=3", visited[0])
        self.assertIn("page=4", visited[1])
        self.assertEqual(meta["startPage"], 3)
        self.assertEqual(meta["nextPageCursor"], 1)  # wrapped on empty page 4

    def test_ai_hooks_chunk_all_prospects_and_use_profile_focus(self):
        user = {"skills": ["Go", "Kubernetes", "gRPC"]}
        fallback = pai.deterministic_hook(
            {"firstName": "A", "company_name": "Acme", "job_title": "Recruiter"},
            user=user,
        )
        self.assertIn("Go, Kubernetes, gRPC", fallback)

        prospects = [
            {"firstName": f"P{i}", "lastName": "HR", "job_title": "Recruiter", "company_name": f"Comp{i}"}
            for i in range(7)
        ]
        calls = []

        def fake_chat(messages, format_json=True, **_kwargs):
            calls.append((format_json, _kwargs.get("reasoning_effort")))
            import json
            payload = json.loads(messages[1]["content"].split("Prospects:\n", 1)[1])
            return json.dumps({
                "hooks": [
                    {"index": item["index"], "hook": f"Specific hook referencing {item['company']} and Go systems."}
                    for item in payload
                ]
            })

        import groq_client
        with patch.object(groq_client, "call_ai_chat", side_effect=fake_chat):
            pai.generate_ai_hooks_batch(prospects, user=user, use_ai=True)

        self.assertEqual(len(calls), 2)  # chunked 5 + 2 instead of cutting off at 12
        self.assertTrue(all(c[1] == "low" for c in calls))
        for i, p in enumerate(prospects):
            self.assertIn(f"Comp{i}", p["aiHook"])

    def test_scheduled_sources_respects_active_run_lock(self):
        from datetime import datetime
        t0 = datetime(2026, 12, 10, 0, 0, 0)
        self.assertIsNotNone(next_run_for_interval("daily", t0))
        self.assertIsNotNone(next_run_for_interval("weekly", t0))
        self.assertIsNone(next_run_for_interval("manual", t0))

        class FakeRuns:
            def find_one(self, _q):
                return {"_id": "running1", "status": "running"}

        class FakeDB(dict):
            def __getitem__(self, key):
                if key == "prospect_source_runs":
                    return FakeRuns()
                raise KeyError(key)

        self.assertIsNone(run_due_scheduled_sources(FakeDB()))


if __name__ == "__main__":
    unittest.main()
