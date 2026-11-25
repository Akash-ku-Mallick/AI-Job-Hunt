"""Tests for cross-user anonymized market sentiment engine."""
import os
import unittest
from datetime import datetime, timedelta
from bson import ObjectId

import market_sentiment
from tests.fake_mongo import FakeDB


class TestMarketSentiment(unittest.TestCase):
    def setUp(self):
        self.db = FakeDB()

    def test_scrub_pii_removes_email_and_phone(self):
        raw = "Contact jane.doe@acme.com or +91 98765 43210 for interview."
        cleaned = market_sentiment.scrub_pii(raw)
        self.assertNotIn("jane.doe@acme.com", cleaned)
        self.assertNotIn("98765", cleaned)
        self.assertIn("[redacted-email]", cleaned)
        self.assertIn("[redacted-phone]", cleaned)

    def test_responsiveness_score_formula(self):
        score = market_sentiment.compute_responsiveness_score(100.0, 50.0, 20.0, 10.0)
        # 25 + 15 + 7 + 9 = 56.0
        self.assertEqual(score, 56.0)

    def test_k_anonymity_and_consent_filtering(self):
        old_k = os.environ.get("MARKET_SENTIMENT_MIN_COHORT_USERS")
        os.environ["MARKET_SENTIMENT_MIN_COHORT_USERS"] = "3"
        try:
            now = datetime.utcnow()
            # 3 consented users + 1 opted-out user
            u_consented = [ObjectId() for _ in range(3)]
            u_opted_out = ObjectId()
            for uid in u_consented:
                self.db["users"].insert_one({"_id": uid, "analyticsConsent": True})
            self.db["users"].insert_one({"_id": u_opted_out, "analyticsConsent": False})

            # All 3 consented users have Backend jobs -> passes k=3
            for uid in u_consented:
                self.db["jobs"].insert_one({
                    "userId": uid,
                    "Title": "Senior Backend Python Engineer",
                    "Source": "LinkedIn",
                    "Location": "Remote",
                    "Score": 85,
                    "gcc_profile": {"is_foreign_subsidiary_or_gcc": True},
                    "created_at": now,
                })
                self.db["email_threads"].insert_one({
                    "userId": uid,
                    "status": "interview",
                    "jobTitle": "Senior Backend Python Engineer",
                    "aiAnalysis": {"outcome": "INTERVIEW_INVITE", "score": 88, "whatWorkedOrFailed": "Strong Python perf"},
                    "sentAt": now - timedelta(hours=10),
                    "lastInboundAt": now - timedelta(hours=2),
                })

            # Only 1 user has Frontend job -> must be suppressed under k=3!
            self.db["jobs"].insert_one({
                "userId": u_consented[0],
                "Title": "Frontend React Developer",
                "Source": "Indeed",
                "Location": "Bengaluru",
                "Score": 70,
                "created_at": now,
            })

            # Opted-out user's job must be excluded entirely
            self.db["jobs"].insert_one({
                "userId": u_opted_out,
                "Title": "DevOps Engineer",
                "Source": "Naukri",
                "Location": "Onsite",
                "Score": 90,
                "created_at": now,
            })

            self.db["company_domains"].insert_one({"domain": "a.com", "externalMailBlocked": True})
            self.db["company_domains"].insert_one({"domain": "b.com", "externalMailBlocked": False})

            snap = market_sentiment.compute_market_sentiment(
                self.db,
                days=30,
                llm_fn=lambda _m: '{"marketMood":"BULLISH","headline":"Backend GCC hiring strong","keySignals":["High interview rate"]}',
            )
            self.assertEqual(snap["privacy"]["consentedUsers"], 3)
            self.assertEqual(snap["privacy"]["activeCohortUsers"], 3)
            self.assertTrue(snap["privacy"]["kAnonymousSatisfied"])
            self.assertEqual(snap["privacy"]["suppressedLowCohortSegments"], 1)
            self.assertEqual(snap["supply"]["totalJobs"], 4)  # opted-out DevOps excluded
            roles = [r["role"] for r in snap["supply"]["roleFamilies"]]
            self.assertIn("Backend", roles)
            self.assertNotIn("Frontend", roles)
            self.assertEqual(snap["indices"]["policyLockdownRate"], 50.0)
            self.assertEqual(snap["indices"]["medianReplyLatencyHours"], 8.0)
            self.assertEqual(snap["aiDigest"]["marketMood"], "BULLISH")

            sid = market_sentiment.save_snapshot(self.db, snap)
            self.assertTrue(sid)
        finally:
            if old_k is None:
                os.environ.pop("MARKET_SENTIMENT_MIN_COHORT_USERS", None)
            else:
                os.environ["MARKET_SENTIMENT_MIN_COHORT_USERS"] = old_k


if __name__ == "__main__":
    unittest.main()
