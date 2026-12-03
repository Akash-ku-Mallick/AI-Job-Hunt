import os
import tempfile
import unittest
from http.server import ThreadingHTTPServer
import threading
import requests

from reporting.generator import generate_run_report, prune_old_reports
from reporting.tunnel_host import FILENAME_RE, ReportRequestHandler


class ReportingTests(unittest.TestCase):
    def test_generate_report_escapes_html_and_populates_template(self):
        with tempfile.TemporaryDirectory() as tmp:
            res = generate_run_report(
                process_type="automation",
                status="ok",
                headline='Run <script>alert(1)</script> Complete',
                subtitle="Sources: linkedin, greenhouse",
                kpis=[{"label": "Scraped", "value": 42, "tone": "accent"}],
                items=[
                    {
                        "title": "Frontend <Engineer>",
                        "company": "Acme & Co",
                        "location": "Remote",
                        "score": 88,
                        "outcome": "auto_sent",
                        "contactEmail": "hr@acme.example",
                        "reason": "Matched React + Next.js",
                    }
                ],
                errors=["Minor <warning>"],
                trigger="scheduled",
                duration_seconds=125,
                run_id="run-abc",
                reports_dir=tmp,
            )
            self.assertTrue(os.path.isfile(res["filepath"]))
            self.assertRegex(res["filename"], FILENAME_RE)
            with open(res["filepath"], "r", encoding="utf-8") as f:
                body = f.read()
            self.assertIn("Run &lt;script&gt;alert(1)&lt;/script&gt; Complete", body)
            self.assertIn("Frontend &lt;Engineer&gt;", body)
            self.assertIn("Acme &amp; Co", body)
            self.assertIn("Minor &lt;warning&gt;", body)
            self.assertNotIn("<script>alert(1)</script>", body)
            self.assertIn("2m 05s", body)

    def test_prune_old_reports(self):
        with tempfile.TemporaryDirectory() as tmp:
            old_path = os.path.join(tmp, "old-report.html")
            new_path = os.path.join(tmp, "new-report.html")
            with open(old_path, "w", encoding="utf-8") as f:
                f.write("old")
            with open(new_path, "w", encoding="utf-8") as f:
                f.write("new")
            # Set old file mtime 30 days in the past
            os.utime(old_path, (0, 0))
            removed = prune_old_reports(reports_dir=tmp, retention_days=14)
            self.assertEqual(removed, 1)
            self.assertFalse(os.path.exists(old_path))
            self.assertTrue(os.path.exists(new_path))

    def test_static_server_serves_only_reports_and_blocks_traversal(self):
        with tempfile.TemporaryDirectory() as tmp:
            rep = generate_run_report(
                process_type="scraper",
                status="ok",
                headline="Scrape Finished",
                subtitle="Sources: linkedin",
                kpis=[{"label": "Qualified", "value": 5}],
                reports_dir=tmp,
            )

            class LocalHandler(ReportRequestHandler):
                reports_dir = tmp

            srv = ThreadingHTTPServer(("127.0.0.1", 0), LocalHandler)
            port = srv.server_address[1]
            t = threading.Thread(target=srv.serve_forever, daemon=True)
            t.start()
            try:
                ok_resp = requests.get(f"http://127.0.0.1:{port}/r/{rep['filename']}", timeout=5)
                self.assertEqual(ok_resp.status_code, 200)
                self.assertIn("Scrape Finished", ok_resp.text)

                root_resp = requests.get(f"http://127.0.0.1:{port}/", timeout=5)
                self.assertEqual(root_resp.status_code, 404)

                trav_resp = requests.get(f"http://127.0.0.1:{port}/r/../../.env", timeout=5)
                self.assertEqual(trav_resp.status_code, 404)

                # Local /reports index lists generated file without token
                local_idx = requests.get(f"http://127.0.0.1:{port}/reports", timeout=5)
                self.assertEqual(local_idx.status_code, 200)
                self.assertIn(rep["filename"], local_idx.text)

                # Forwarded /reports index rejects missing/bad token
                fwd_denied = requests.get(
                    f"http://127.0.0.1:{port}/reports",
                    headers={"X-Forwarded-For": "1.2.3.4", "Host": "demo.trycloudflare.com"},
                    timeout=5,
                )
                self.assertEqual(fwd_denied.status_code, 403)
            finally:
                srv.shutdown()
                srv.server_close()


if __name__ == "__main__":
    unittest.main()
