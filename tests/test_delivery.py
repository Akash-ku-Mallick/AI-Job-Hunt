"""Tests for delivery intelligence: bounce parsing, classification, and feedback."""
import unittest
from bson import ObjectId

from hr_finder.delivery.bounce import (
    CATEGORY_UNDELIVERABLE,
    CATEGORY_POLICY_BLOCKED,
    CATEGORY_SENDER_BLOCKED,
    CATEGORY_TEMPORARILY_UNAVAILABLE,
    classify_bounce,
    parse_bounce,
)
from hr_finder.delivery.feedback import record_bounce
from tests.fake_mongo import FakeDB


class TestDeliveryIntelligence(unittest.TestCase):

    def test_parse_bounce_google_511(self):
        sample_google_ndr = """
The response from the remote server was:
550 5.1.1 <ashish.punia@vmstraveltech.com>: Recipient address rejected: User unknown in virtual mailbox table
Reporting-MTA: dns; google.com
"""
        info = parse_bounce(sample_google_ndr)
        self.assertEqual(info["recipient"], "ashish.punia@vmstraveltech.com")
        self.assertEqual(info["category"], CATEGORY_UNDELIVERABLE)
        self.assertEqual(info["smtpCode"], "5.1.1")
        self.assertEqual(info["provider"], "google")
        self.assertTrue(info["isMailboxMissing"])
        self.assertFalse(info["isPolicyBlock"])

    def test_parse_bounce_exchange_571_policy(self):
        sample_exchange_ndr = """
Delivery has failed to these recipients or groups:
shraddha.swami@testqtech.com
Diagnostic information for administrators:
Generating server: namprd01.prod.outlook.com
Remote server returned '550 5.7.1 Delivery not authorized, message refused by recipient transport rule'
"""
        info = parse_bounce(sample_exchange_ndr)
        self.assertEqual(info["recipient"], "shraddha.swami@testqtech.com")
        self.assertEqual(info["category"], CATEGORY_POLICY_BLOCKED)
        self.assertEqual(info["smtpCode"], "5.7.1")
        self.assertEqual(info["provider"], "exchange")
        self.assertFalse(info["isMailboxMissing"])
        self.assertTrue(info["isPolicyBlock"])

    def test_parse_bounce_exchange_57606_sender_reputation(self):
        sample_defender_ndr = """
Diagnostic information:
Generating server: mail.protection.outlook.com
Remote server returned '550 5.7.606 Access denied, banned sending IP [209.85.220.41]'
"""
        info = parse_bounce(sample_defender_ndr, fallback_recipient="recruiter@example.com")
        self.assertEqual(info["recipient"], "recruiter@example.com")
        self.assertEqual(info["category"], CATEGORY_SENDER_BLOCKED)
        self.assertEqual(info["smtpCode"], "5.7.606")
        self.assertTrue(info["isSenderReputation"])

    def test_parse_bounce_temporary_greylisting(self):
        sample_temp = "4.2.1 Greylisted, please try again later"
        info = parse_bounce(sample_temp, fallback_recipient="test@example.com")
        self.assertEqual(info["category"], CATEGORY_TEMPORARILY_UNAVAILABLE)

    def test_record_bounce_511_invalidates_pattern_and_suppresses(self):
        db = FakeDB()
        uid = ObjectId()

        # Seed contact
        c_id = db["hr_contacts"].insert_one({
            "firstName": "Ashish",
            "lastName": "Punia",
            "proEmail": "ashish.punia@vmstraveltech.com",
            "emailLabel": "verified",
            "verificationStatus": "deliverable",
            "company_name": "VMS Travel Tech",
            "normalized_company": "vmstraveltech",
            "companyDomain": "vmstraveltech.com",
            "rejectedEmails": [],
            "userId": uid,
        }).inserted_id

        # Seed company_domains with pattern
        cd_id = db["company_domains"].insert_one({
            "normalized_company": "vmstraveltech",
            "domain": "vmstraveltech.com",
            "patterns": [
                {"pattern": "{first}.{last}", "count": 2, "verifiedCount": 1},
                {"pattern": "{first}", "count": 1, "verifiedCount": 0},
            ]
        }).inserted_id

        bounce_info = {
            "recipient": "ashish.punia@vmstraveltech.com",
            "category": CATEGORY_UNDELIVERABLE,
            "smtpCode": "5.1.1",
            "diagnostic": "550 5.1.1 NoSuchUser",
            "provider": "google",
        }

        res = record_bounce(db, bounce_info, user_id=uid)
        self.assertTrue(res["ok"])
        self.assertEqual(res["patternInvalidated"], "{first}.{last}")

        # Check contact update: emailLabel is invalid, rejectedEmails has address, delivery set
        updated_c = db["hr_contacts"].find_one({"_id": c_id})
        self.assertEqual(updated_c["emailLabel"], "invalid")
        self.assertIn("ashish.punia@vmstraveltech.com", updated_c["rejectedEmails"])
        self.assertEqual(updated_c["delivery"]["status"], "failed")
        self.assertEqual(updated_c["delivery"]["category"], CATEGORY_UNDELIVERABLE)
        # Pre-send verification is preserved!
        self.assertEqual(updated_c["verificationStatus"], "deliverable")

        # Check suppression
        supp = db["outreach_suppressions"].find_one({"email": "ashish.punia@vmstraveltech.com"})
        self.assertIsNotNone(supp)
        self.assertEqual(supp["scope"], "exact_email")

        # Check pattern status in company_domains
        updated_cd = db["company_domains"].find_one({"_id": cd_id})
        p0 = next(p for p in updated_cd["patterns"] if p["pattern"] == "{first}.{last}")
        self.assertEqual(p0["status"], "invalidated")
        self.assertEqual(p0.get("bouncedCount"), 1)

    def test_record_bounce_571_preserves_contact_and_flags_domain(self):
        db = FakeDB()
        uid = ObjectId()

        # Seed contact
        c_id = db["hr_contacts"].insert_one({
            "firstName": "Shraddha",
            "lastName": "Swami",
            "proEmail": "shraddha.swami@testqtech.com",
            "emailLabel": "verified",
            "verificationStatus": "deliverable",
            "company_name": "Test Q Tech",
            "normalized_company": "testqtech",
            "companyDomain": "testqtech.com",
            "userId": uid,
        }).inserted_id

        # Seed company_domains
        cd_id = db["company_domains"].insert_one({
            "normalized_company": "testqtech",
            "domain": "testqtech.com",
            "externalMailBlocked": False,
        }).inserted_id

        bounce_info = {
            "recipient": "shraddha.swami@testqtech.com",
            "category": CATEGORY_POLICY_BLOCKED,
            "smtpCode": "5.7.1",
            "diagnostic": "Delivery not authorized by tenant transport rule",
            "provider": "exchange",
        }

        res = record_bounce(db, bounce_info, user_id=uid)
        self.assertTrue(res["ok"])
        self.assertTrue(res["domainPolicyFlagged"])

        # Check contact update: emailLabel is NOT invalid (recipient exists!)
        updated_c = db["hr_contacts"].find_one({"_id": c_id})
        self.assertEqual(updated_c["emailLabel"], "verified")
        self.assertEqual(updated_c["delivery"]["category"], CATEGORY_POLICY_BLOCKED)

        # Check company_domains
        updated_cd = db["company_domains"].find_one({"_id": cd_id})
        self.assertTrue(updated_cd["externalMailBlocked"])

        # Check suppression
        supp = db["outreach_suppressions"].find_one({"domain": "testqtech.com"})
        self.assertIsNotNone(supp)
        self.assertEqual(supp["scope"], "domain_policy")


if __name__ == "__main__":
    unittest.main()
