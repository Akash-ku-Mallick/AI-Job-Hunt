"""Tests for privacy-scoped email_tracker: ledger matching, AI scoring, and silent-failure sweep."""
import os
import unittest
from datetime import datetime, timedelta
from bson import ObjectId

import email_tracker
from tests.fake_mongo import FakeDB


class TestEmailTracker(unittest.TestCase):
    def setUp(self):
        self.db = FakeDB()
        self.uid = ObjectId()

    def test_silent_failure_days_env_constant(self):
        old = os.environ.get("EMAIL_SILENT_FAILURE_DAYS")
        try:
            os.environ.pop("EMAIL_SILENT_FAILURE_DAYS", None)
            self.assertEqual(email_tracker.silent_failure_days(), 3)
            os.environ["EMAIL_SILENT_FAILURE_DAYS"] = "5"
            self.assertEqual(email_tracker.silent_failure_days(), 5)
        finally:
            if old is None:
                os.environ.pop("EMAIL_SILENT_FAILURE_DAYS", None)
            else:
                os.environ["EMAIL_SILENT_FAILURE_DAYS"] = old

    def test_record_outbound_and_in_thread_append(self):
        tid = email_tracker.record_outbound_email(
            self.db,
            user_id=self.uid,
            from_email="me@gmail.com",
            to_emails=["hr@acme.com"],
            subject="Backend Engineer - Akash",
            body_text="Initial pitch",
            message_id="<jh-001@gmail.com>",
            source="manual",
            company="Acme",
            job_title="Backend Engineer",
            archetype="direct",
            resume_mode="tailored",
        )
        self.assertTrue(tid)
        doc = self.db["email_threads"].find_one({"_id": ObjectId(tid)})
        self.assertEqual(doc["rootMessageId"], "<jh-001@gmail.com>")
        self.assertEqual(doc["archetype"], "direct")
        self.assertEqual(doc["resumeMode"], "tailored")
        self.assertEqual(len(doc["messages"]), 1)

        tid2 = email_tracker.record_outbound_email(
            self.db,
            user_id=self.uid,
            from_email="me@gmail.com",
            to_emails=["hr@acme.com"],
            subject="Re: Backend Engineer - Akash",
            body_text="Follow-up",
            message_id="<jh-002@gmail.com>",
            in_reply_to="<jh-001@gmail.com>",
            source="manual",
        )
        self.assertEqual(tid, tid2)
        doc2 = self.db["email_threads"].find_one({"_id": ObjectId(tid)})
        self.assertEqual(len(doc2["messages"]), 2)
        self.assertIn("<jh-002@gmail.com>", doc2["messageIds"])

    def test_privacy_gate_blocks_personal_mail_and_matches_app_threads(self):
        email_tracker.record_outbound_email(
            self.db,
            user_id=self.uid,
            from_email="me@gmail.com",
            to_emails=["recruiter@targetco.com"],
            subject="Role inquiry",
            body_text="Hello",
            message_id="<jh-100@gmail.com>",
            company="TargetCo",
            job_title="SWE",
        )
        ledger = email_tracker.build_app_sent_ledger(self.db, user_id=self.uid)

        # Unrelated personal emails must NEVER match
        ok, _ = email_tracker.message_matches_ledger(
            ledger,
            from_addr="alerts@mybank.com",
            subject="Monthly statement",
            in_reply_to="<bank-999@mybank.com>",
        )
        self.assertFalse(ok)

        # Unrelated bounce must NOT match
        ok_b, _ = email_tracker.message_matches_ledger(
            ledger,
            from_addr="mailer-daemon@googlemail.com",
            subject="Delivery Status Notification (Failure)",
            failed_recipients=["friend@random.org"],
            embedded_ids=["<other-msg@gmail.com>"],
        )
        self.assertFalse(ok_b)

        # Reply matching In-Reply-To passes
        ok_reply, reason = email_tracker.message_matches_ledger(
            ledger,
            from_addr="someoneelse@targetco.com",
            in_reply_to="<jh-100@gmail.com>",
        )
        self.assertTrue(ok_reply)
        self.assertIn("message_id", reason)

        # Bounce matching tracked recipient passes
        ok_bounce, reason_b = email_tracker.message_matches_ledger(
            ledger,
            from_addr="mailer-daemon@googlemail.com",
            subject="Delivery Status Notification (Failure)",
            failed_recipients=["recruiter@targetco.com"],
        )
        self.assertTrue(ok_bounce)
        self.assertIn("bounce_recipient", reason_b)

    def test_analyze_and_score_thread_outcomes(self):
        bounced_doc = {
            "status": "bounced",
            "company": "Acme",
            "jobTitle": "SWE",
            "delivery": {
                "status": "bounced",
                "category": "policy_blocked",
                "smtpCode": "5.7.1",
                "diagnostic": "Refused by transport rule",
            },
            "messages": [{"direction": "out", "bodyText": "Hi"}],
        }
        res_b = email_tracker.analyze_and_score_thread(bounced_doc)
        self.assertEqual(res_b["outcome"], "BOUNCE_POLICY")
        self.assertEqual(res_b["recommendedAction"], "pivot_linkedin")
        self.assertLess(res_b["score"], 25)

        replied_doc = {
            "status": "sent",
            "company": "Acme",
            "jobTitle": "SWE",
            "messages": [
                {"direction": "out", "subject": "SWE", "bodyText": "Built latency reduction 40%"},
                {"direction": "in", "from": "hr@acme.com", "subject": "Re: SWE", "bodyText": "Can we schedule an interview tomorrow?"},
            ],
        }
        res_r = email_tracker.analyze_and_score_thread(
            replied_doc,
            llm_fn=lambda _m: '{"outcome":"INTERVIEW_INVITE","score":88,"sentiment":"positive","summary":"Invited for interview","whatWorkedOrFailed":"Concrete latency metric worked","recommendedAction":"reply_in_thread","suggestedReply":"Thanks! Happy to join tomorrow at 3 PM."}',
        )
        self.assertEqual(res_r["outcome"], "INTERVIEW_INVITE")
        self.assertEqual(res_r["score"], 88)
        self.assertEqual(res_r["recommendedAction"], "reply_in_thread")

    def test_sweep_silent_failures_respects_threshold(self):
        now = datetime.utcnow()
        job_id = self.db["jobs"].insert_one({
            "userId": self.uid, "Company": "OldCo", "Title": "Dev", "Status": "Outreach Sent"
        }).inserted_id
        # 4 days old -> should become silent_failed (threshold 3)
        tid_old = email_tracker.record_outbound_email(
            self.db, user_id=self.uid, from_email="me@gmail.com", to_emails=["a@oldco.com"],
            subject="Old", body_text="Body", message_id="<old@gmail.com>",
            job_id=job_id, sent_at=now - timedelta(days=4),
        )
        # 1 day old -> must remain sent
        tid_new = email_tracker.record_outbound_email(
            self.db, user_id=self.uid, from_email="me@gmail.com", to_emails=["b@newco.com"],
            subject="New", body_text="Body", message_id="<new@gmail.com>",
            sent_at=now - timedelta(days=1),
        )

        marked = email_tracker.sweep_silent_failures(self.db, user_id=self.uid, days=3, now=now)
        self.assertEqual(marked, 1)

        old_doc = self.db["email_threads"].find_one({"_id": ObjectId(tid_old)})
        new_doc = self.db["email_threads"].find_one({"_id": ObjectId(tid_new)})
        self.assertEqual(old_doc["status"], "silent_failed")
        self.assertEqual(old_doc["aiAnalysis"]["outcome"], "NO_REPLY_SILENT")
        self.assertEqual(new_doc["status"], "sent")
        job_doc = self.db["jobs"].find_one({"_id": job_id})
        self.assertEqual(job_doc["deliveryStatus"], "silent_failed")


if __name__ == "__main__":
    unittest.main()
