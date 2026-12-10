import unittest
from unittest.mock import patch

import groq_client


class FakeResp:
    def __init__(self, status_code, body=None, text="", headers=None):
        self.status_code = status_code
        self._body = body or {}
        self.text = text
        self.headers = headers or {}

    def json(self):
        return self._body

    def raise_for_status(self):
        if self.status_code >= 400:
            raise RuntimeError(f"HTTP {self.status_code}")


class TestOpenRouterClient(unittest.TestCase):
    def test_is_openrouter_model_distinguishes_groq_vs_openrouter(self):
        self.assertTrue(groq_client.is_openrouter_model("openai/gpt-4o-mini"))
        self.assertTrue(groq_client.is_openrouter_model("meta-llama/llama-3.3-70b-instruct"))
        self.assertTrue(groq_client.is_openrouter_model("amazon/nova-micro-v1"))
        self.assertTrue(groq_client.is_openrouter_model("mistralai/mistral-nemo"))
        self.assertTrue(groq_client.is_openrouter_model("qwen/qwen-2.5-72b-instruct"))
        self.assertFalse(groq_client.is_openrouter_model("openai/gpt-oss-120b"))
        self.assertFalse(groq_client.is_openrouter_model("openai/gpt-oss-20b"))
        self.assertFalse(groq_client.is_openrouter_model("qwen/qwen3.8-27b"))

    def test_explicit_openrouter_model_routes_to_openrouter_first(self):
        calls = []

        def fake_post(url, headers=None, json=None, timeout=15):
            calls.append((url, headers, json))
            return FakeResp(200, {"choices": [{"message": {"content": '{"ok": true}'}}]})

        with patch.object(groq_client, "GROQ_API_KEY", "gsk_" + "x" * 30), \
             patch.object(groq_client, "OPENROUTER_API_KEY", "sk-or-v1-" + "y" * 30), \
             patch.object(groq_client.requests, "post", side_effect=fake_post):
            res = groq_client.call_ai_chat(
                [{"role": "user", "content": "hi"}],
                model="meta-llama/llama-3.3-70b-instruct",
            )

        self.assertEqual(res, '{"ok": true}')
        self.assertEqual(len(calls), 1)
        self.assertEqual(calls[0][0], groq_client.OPENROUTER_API_URL)
        self.assertIn("HTTP-Referer", calls[0][1])
        self.assertIn("X-Title", calls[0][1])
        self.assertEqual(calls[0][2]["model"], "meta-llama/llama-3.3-70b-instruct")

    def test_groq_400_falls_back_to_openrouter_before_ollama(self):
        urls = []

        def fake_post(url, headers=None, json=None, timeout=15):
            urls.append((url, json.get("model"), "response_format" in json))
            if url == groq_client.GROQ_API_URL:
                return FakeResp(400, text="json_validate_failed")
            if url == groq_client.OPENROUTER_API_URL:
                if "response_format" in json:
                    return FakeResp(400, text="json_object unsupported")
                return FakeResp(200, {"choices": [{"message": {"content": '{"hooks": []}'}}]})
            raise AssertionError(f"Should not reach Ollama: {url}")

        with patch.object(groq_client, "GROQ_API_KEY", "gsk_" + "x" * 30), \
             patch.object(groq_client, "OPENROUTER_API_KEY", "sk-or-v1-" + "y" * 30), \
             patch.object(groq_client.requests, "post", side_effect=fake_post):
            res = groq_client.call_ai_chat([{"role": "user", "content": "hi"}])

        self.assertEqual(res, '{"hooks": []}')
        self.assertEqual(urls[0][0], groq_client.GROQ_API_URL)
        self.assertEqual(urls[1][0], groq_client.OPENROUTER_API_URL)
        self.assertTrue(urls[1][2])
        self.assertEqual(urls[2][0], groq_client.OPENROUTER_API_URL)
        self.assertFalse(urls[2][2])

    def test_backend_catalog_loads_all_models_as_available(self):
        seeded = []

        class FakeCursor(list):
            def sort(self, _spec):
                return self

        class FakeColl:
            def create_index(self, *_args, **_kwargs):
                return "id_1"

            def count_documents(self, _flt):
                return len(seeded)

            def insert_many(self, docs):
                seeded.extend(docs)

            def find(self, _flt, _proj=None):
                return FakeCursor(seeded)

        class FakeDB(dict):
            def __getitem__(self, key):
                if key == groq_client.AI_MODELS_COLLECTION:
                    return fake_coll
                raise KeyError(key)

        fake_coll = FakeColl()
        models = groq_client.list_available_models(include_all=False, db=FakeDB())
        ids = {m["id"] for m in models}
        self.assertGreaterEqual(len(models), 25)
        self.assertEqual(len(seeded), len(models))
        self.assertTrue(all(m.get("available") is True for m in models))
        self.assertIn("openai/gpt-oss-120b", ids)
        self.assertIn("openai/gpt-4o-mini", ids)
        self.assertIn("meta-llama/llama-3.3-70b-instruct", ids)
        self.assertIn("llama3.2", ids)

    def test_ordered_user_queue_failover_and_usage_logging(self):
        usage_docs = []
        calls = []

        class FakeCursor(list):
            def sort(self, _spec):
                return self

        class FakeModelsColl:
            def create_index(self, *_args, **_kwargs):
                return "id_1"

            def count_documents(self, _flt):
                return len(groq_client.DEFAULT_AI_MODELS)

            def find(self, _flt, _proj=None):
                return FakeCursor(groq_client.DEFAULT_AI_MODELS)

        class FakeUsageColl:
            def insert_one(self, doc):
                usage_docs.append(doc)

        class FakeDB(dict):
            def __getitem__(self, key):
                if key == groq_client.AI_MODELS_COLLECTION:
                    return FakeModelsColl()
                if key == groq_client.AI_USAGE_COLLECTION:
                    return FakeUsageColl()
                raise KeyError(key)

        def fake_post(url, headers=None, json=None, timeout=15):
            calls.append((url, json.get("model")))
            if url == groq_client.GROQ_API_URL:
                return FakeResp(429, text="rate limited")
            if url == groq_client.OPENROUTER_API_URL:
                return FakeResp(200, {
                    "choices": [{"message": {"content": '{"score": 9}'}}],
                    "usage": {"prompt_tokens": 1000, "completion_tokens": 500, "total_tokens": 1500},
                })
            raise AssertionError(f"Unexpected URL: {url}")

        import mongo_client
        fake_db = FakeDB()
        with patch.object(mongo_client, "get_db", return_value=fake_db), \
             patch.object(groq_client, "GROQ_API_KEY", "gsk_" + "x" * 30), \
             patch.object(groq_client, "OPENROUTER_API_KEY", "sk-or-v1-" + "y" * 30), \
             patch.object(groq_client.requests, "post", side_effect=fake_post):
            res = groq_client.call_ai_chat(
                [{"role": "user", "content": "score"}],
                model_queue=["openai/gpt-oss-120b", "openai/gpt-4o-mini"],
                user_id="6aa55c82c856ae7396f4f679",
            )

        self.assertEqual(res, '{"score": 9}')
        self.assertEqual(calls, [
            (groq_client.GROQ_API_URL, "openai/gpt-oss-120b"),
            (groq_client.OPENROUTER_API_URL, "openai/gpt-4o-mini"),
        ])
        self.assertEqual(len(usage_docs), 1)
        self.assertEqual(usage_docs[0]["provider"], "openrouter")
        self.assertEqual(usage_docs[0]["model"], "openai/gpt-4o-mini")
        self.assertEqual(usage_docs[0]["totalTokens"], 1500)
        self.assertAlmostEqual(usage_docs[0]["costUsd"], 0.00045, places=6)

    def test_usage_clamps_negative_tokens_and_creates_index_once(self):
        class FakeColl:
            def __init__(self):
                self.indexes = []
                self.docs = []

            def create_index(self, spec):
                self.indexes.append(spec)

            def insert_one(self, doc):
                self.docs.append(doc)

        coll = FakeColl()

        class FakeDB(dict):
            def __getitem__(self, key):
                if key == groq_client.AI_USAGE_COLLECTION:
                    return coll
                raise KeyError(key)

        prev_flag = groq_client._USAGE_INDEX_DONE
        try:
            groq_client._USAGE_INDEX_DONE = False
            groq_client._record_ai_usage(
                "openrouter",
                "openai/gpt-4o-mini",
                {"prompt_tokens": -10, "completion_tokens": -5},
                db=FakeDB(),
                catalog_by_id={"openai/gpt-4o-mini": {"inputCostPer1M": 0.15, "outputCostPer1M": 0.6}},
            )
            groq_client._record_ai_usage("groq", "openai/gpt-oss-120b", {"total_tokens": 42}, db=FakeDB())
            self.assertEqual(len(coll.indexes), 1)
            self.assertEqual(coll.docs[0]["promptTokens"], 0)
            self.assertEqual(coll.docs[0]["completionTokens"], 0)
            self.assertEqual(coll.docs[0]["costUsd"], 0.0)
            self.assertEqual(coll.docs[1]["totalTokens"], 42)
        finally:
            groq_client._USAGE_INDEX_DONE = prev_flag


if __name__ == "__main__":
    unittest.main()
