import os
import sys
import tempfile
import unittest
from unittest.mock import patch

from bson import ObjectId

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, ROOT)
sys.path.insert(0, os.path.join(ROOT, "tests"))

from fake_mongo import FakeDB  # noqa: E402
from hr_finder import agencies  # noqa: E402


class TestAgencyDiscovery(unittest.TestCase):
    def test_starter_agencies_cover_all_five(self):
        slugs = [a["slug"] for a in agencies.STARTER_AGENCIES]
        self.assertEqual(
            slugs,
            ["randstad-india", "manpowergroup-india", "adecco-india", "quess-corp", "ciel-hr"],
        )

    def test_scan_csv_filters_matching_agency_staff(self):
        csv_content = (
            "Priya,Singh,female,none,,Talent Acquisition Consultant @ManpowerGroup,Gurugram India,,,,,gurugram,https://www.linkedin.com/in/priya-singh-123\n"
            "John,Doe,male,none,,Software Engineer at ExampleCo,Noida India,,,,,noida,https://www.linkedin.com/in/john-doe-999\n"
        )
        with tempfile.TemporaryDirectory() as tmp:
            path = os.path.join(tmp, "sample.csv")
            with open(path, "w", encoding="utf-8", newline="") as f:
                f.write(csv_content)
            rows = agencies.scan_csv_agency_contacts(
                "ManpowerGroup India",
                domains=["manpowergroup.com"],
                csv_path=path,
            )
        self.assertEqual(len(rows), 1)
        self.assertEqual(rows[0]["firstName"], "Priya")
        self.assertEqual(rows[0]["linkedinUrl"], "https://www.linkedin.com/in/priya-singh-123")

    def test_discover_agency_contacts_merges_sources_and_dedupes(self):
        db = FakeDB()
        uid = ObjectId()
        aid = ObjectId()

        apollo_people = [
            {
                "apolloId": "ap1",
                "firstName": "Asha",
                "lastName": "Verma",
                "title": "Senior Technical Recruiter",
                "location": "Gurugram, India",
                "linkedinUrl": "https://www.linkedin.com/in/asha-verma-gh",
                "hasEmail": True,
            }
        ]
        web_people = [
            {
                "name": "Rohan Mehta",
                "firstName": "Rohan",
                "lastName": "Mehta",
                "title": "IT Recruitment Consultant",
                "linkedinUrl": "https://www.linkedin.com/in/rohan-mehta-gh",
                "location": "Noida",
            }
        ]

        with patch.object(agencies.apollo, "search_people", return_value=apollo_people), \
             patch.object(agencies.apollo, "reveal", return_value={"email": "asha.verma@randstad.in", "label": "verified"}), \
             patch.object(agencies.apollo, "credits_left", return_value=5), \
             patch.object(agencies.S, "find_people", return_value=(web_people, [])), \
             patch.object(agencies.verify, "_mx", return_value=["mx.randstad.in"]):
            res = agencies.discover_agency_contacts(
                db,
                company_name="Randstad India",
                domains=["randstad.in"],
                general_emails=["careers@randstad.in"],
                locations=["Gurugram"],
                user_id=uid,
                agency_id=aid,
                allow_paid=True,
                max_reveals=2,
                csv_path="",
            )

        self.assertTrue(res["success"])
        self.assertEqual(res["inserted"], 3)  # mailbox + apollo + web
        docs = list(db["hr_contacts"].find({"agencyIds": aid}))
        self.assertEqual(len(docs), 3)
        asha = db["hr_contacts"].find_one({"linkedinUrl": "https://www.linkedin.com/in/asha-verma-gh"})
        self.assertEqual(asha["proEmail"], "asha.verma@randstad.in")
        self.assertEqual(asha["prospectList"], "india-it-agencies")


if __name__ == "__main__":
    unittest.main(verbosity=2)
