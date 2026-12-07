"""
outreach_writer: deterministic checker, repair -> template fallback, archetype variation, length limits and
"no hardcoded identity". The LLM is always stubbed; nothing touches the network or MongoDB.

    python -m pytest tests/test_outreach_writer.py
    python tests/test_outreach_writer.py
"""
import json
import os
import random
import re
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, ROOT)

import outreach_writer as ow  # noqa: E402

RESUME = ("Senior frontend engineer. At Northwind Labs led a team of 4 and rebuilt the checkout flow in React and "
          "TypeScript, cutting page load from 6s to 2s. Built an inventory dashboard with Node.js and PostgreSQL "
          "used by 120 warehouse staff. Skills: React, Next.js, TypeScript, Node.js, PostgreSQL.")
JOB = {"title": "Frontend Engineer", "company": "Acme", "description": "We need React and TypeScript experience, "
       "performance work on checkout, and Node.js APIs."}
CAND = {"name": "Test Person", "email": "t@example.com", "phone": "+1 555 0100", "linkedin": "https://linkedin.com/in/test",
        "github": "", "resumeContext": RESUME}

GOOD_EMAIL = ("Your job post stresses checkout performance in React and TypeScript. At Northwind Labs I rebuilt the "
              "checkout flow in React and TypeScript and cut page load from 6s to 2s while leading a team of 4. "
              "I also built a Node.js and PostgreSQL inventory dashboard that 120 warehouse staff use daily. "
              "The frontend engineer role at Acme looks like the same kind of problem. Would a short call this "
              "week be useful? My resume is attached and I can walk through the checkout work in detail.")


def reply(message, subject="Checkout performance at Acme", achievement="rebuilt the checkout flow in React and TypeScript, cutting page load from 6s to 2s"):
    return json.dumps({"requirements": ["React", "performance"], "pair": {"requirement": "checkout performance", "achievement": achievement},
                       "subject": subject, "message": message})


class Stub:
    """Scripted LLM: returns the queued replies in order and records the calls."""
    def __init__(self, *replies):
        self.replies = list(replies)
        self.calls = []

    def __call__(self, messages, model, **kw):
        self.calls.append((messages, model))
        if not self.replies:
            raise RuntimeError("no more stub replies")
        r = self.replies.pop(0)
        if isinstance(r, Exception):
            raise r
        return r


def run(kind="email", llm=None, seed=1, **kw):
    kw.setdefault("job", JOB)
    kw.setdefault("candidate", CAND)
    return ow.write_message(kind, rng=random.Random(seed), llm=llm, **kw)


def check(core, kind="email", recent=None, subject="Checkout work"):
    corpus = "\n".join([RESUME, JOB["title"], JOB["company"], JOB["description"]])
    return ow.check_message(kind, core, subject, "Hi there,", "Hi there,\n\n" + core, corpus, recent)


# --- checker --------------------------------------------------------------------------------------------

def test_good_email_passes_checks():
    assert check(GOOD_EMAIL) == []


def test_checker_flags_cliches():
    for phrase in ("I hope this message finds you well.", "I am reaching out about the role.", "I am passionate about React.",
                   "I am writing to apply.", "Kindly consider my profile.", "I would love the opportunity to join."):
        problems = check(phrase + " " + GOOD_EMAIL)
        assert any("banned phrase" in p for p in problems), phrase


def test_checker_flags_em_dash_spam():
    text = GOOD_EMAIL.replace(". ", " — ", 3)
    assert any("em dash" in p for p in check(text))


def test_checker_flags_invented_numbers_and_names():
    assert any("number not in" in p for p in check(GOOD_EMAIL.replace("120", "900")))
    assert any("name not in" in p and "Globex" in p for p in check(GOOD_EMAIL.replace("Northwind Labs", "Globex Corp")))
    assert any("name not in" in p and "Zephyr" in p for p in check(GOOD_EMAIL + " I shipped the Zephyr platform."))
    # numbers that only describe a call are fine
    assert check(GOOD_EMAIL + " Do you have 15 minutes this week?") == []


def test_checker_flags_near_duplicate_and_lengths():
    assert any("near-duplicate" in p for p in check(GOOD_EMAIL, recent=[GOOD_EMAIL.replace("Would", "Could")]))
    assert any("too short" in p for p in check("Short note about React."))
    assert any("too long" in p for p in check("React TypeScript Node.js " * 70))
    assert any("too long" in p for p in check(GOOD_EMAIL, kind="whatsapp"))


def test_first_name_plausibility():
    assert ow.first_name("priya sharma") == "Priya"
    for bad in ("HR Team", "Recruiter", "Talent Acquisition", "hiring", "XYZ", "", "info@acme.com", "R2D2"):
        assert ow.first_name(bad) == "", bad
    rng = random.Random(3)
    assert ow.pick_greeting({"name": "Priya Sharma", "title": "TA"}, "Acme", rng)[0].endswith("Priya,")
    g = ow.pick_greeting({"name": "HR Team"}, "Acme", rng)[0]
    assert "Acme" in g or "there" in g
    assert ow.pick_greeting(None, "Unknown Company", rng)[0] in ("Hi there,", "Hello,")


# --- flow -----------------------------------------------------------------------------------------------

def test_ai_message_passes_and_is_assembled_in_code():
    llm = Stub(reply(GOOD_EMAIL))
    res = run(llm=llm, recruiter={"name": "Priya Sharma", "title": "Talent Partner"})
    assert res["source"] == "ai" and res["checks"] == []
    assert re.match(r"^(Hi|Hello) Priya,", res["body"])
    assert res["body"].rstrip().endswith("+1 555 0100 | https://linkedin.com/in/test")
    assert "Test Person" in res["body"]
    assert res["pair"]["requirement"] and res["pair"]["achievement"]
    assert res["subject"] == "Checkout performance at Acme"
    assert res["archetype"] in ow.ARCHETYPES["email"]
    assert len(llm.calls) == 1 and llm.calls[0][1] == "openai/gpt-oss-120b"
    user_prompt = llm.calls[0][0][1]["content"]
    assert "Talent Partner" in user_prompt and RESUME[:40] in user_prompt


def test_repair_then_success():
    bad = reply("I hope this message finds you well. " + GOOD_EMAIL)
    llm = Stub(bad, reply(GOOD_EMAIL))
    res = run(llm=llm)
    assert res["source"] == "repaired"
    assert len(llm.calls) == 2 and llm.calls[1][1] == "openai/gpt-oss-20b"
    repair_prompt = llm.calls[1][0][-1]["content"]
    assert "banned phrase" in repair_prompt


def test_template_fallback_when_repair_fails_too():
    bad = reply("I hope this message finds you well. " + GOOD_EMAIL)
    res = run(llm=Stub(bad, bad))
    assert res["source"] == "template" and res["checks"]
    assert res["body"] and "Test Person" in res["body"]
    assert "Akash" not in res["body"] and "5Bix" not in res["body"]


def test_template_fallback_on_llm_error_for_every_kind():
    for kind in ow.KINDS:
        res = run(kind, llm=Stub(RuntimeError("boom")), previous={"subject": "Hello", "body": "old body", "sentAt": "2026-01-01"})
        assert res["source"] == "template", kind
        assert res["body"].strip(), kind
        if kind == "linkedin_note":
            assert len(res["body"]) <= 300
        if kind in ("whatsapp", "linkedin_note"):
            assert res["subject"] == ""


def test_duplicate_of_recent_draft_is_rejected():
    res = run(llm=Stub(reply(GOOD_EMAIL), reply(GOOD_EMAIL)), recent_drafts=["Hi Sam,\n\n" + GOOD_EMAIL])
    assert res["source"] == "template"
    assert any("near-duplicate" in c for c in res["checks"])


def test_archetype_and_greeting_variation():
    seen_arch, seen_greet, seen_opener = set(), set(), set()
    for seed in range(40):
        llm = Stub(reply(GOOD_EMAIL))
        res = run(llm=llm, seed=seed)
        seen_arch.add(res["archetype"])
        seen_greet.add(res["body"].split("\n")[0])
        seen_opener.add(re.search(r"OPENER for this message: (.*)", llm.calls[0][0][0]["content"]).group(1))
    assert len(seen_arch) >= 3 and len(seen_greet) >= 2 and len(seen_opener) >= 3


def test_writing_samples_are_style_references_only():
    samples = ["Short and warm. I like plain words and I never over explain things to people.", "tiny", "Another sample in a drier tone, with longer sentences that wander a bit before they stop."]
    llm = Stub(reply(GOOD_EMAIL))
    run(llm=llm, samples=samples)
    prompt = llm.calls[0][0][1]["content"]
    assert "WRITING SAMPLES" in prompt and "Short and warm" in prompt and "tiny" not in prompt
    sys_prompt = llm.calls[0][0][0]["content"]
    assert "ONLY facts" in sys_prompt


def test_followup_uses_previous_and_rejects_copy():
    prev = {"subject": "Checkout performance at Acme", "body": "Hi Sam,\n\n" + GOOD_EMAIL, "sentAt": "2026-10-01"}
    fresh = ("Quick follow-up on my note about checkout performance. One more thing that may help: I built a "
             "Node.js and PostgreSQL inventory dashboard used by 120 warehouse staff, which is close to the API work "
             "in the Acme post. Happy to share a walkthrough if that is useful.")
    llm = Stub(reply(fresh))
    res = run("followup", llm=llm, previous=prev)
    assert res["source"] == "ai" and res["subject"] == "Re: Checkout performance at Acme"
    assert "PREVIOUS MESSAGE" in llm.calls[0][0][1]["content"]
    copied = run("followup", llm=Stub(reply(GOOD_EMAIL), reply(GOOD_EMAIL)), previous=prev)
    assert copied["source"] == "template"


def test_kinds_respect_length_limits():
    word = "React Node.js TypeScript PostgreSQL checkout performance".split()
    for kind, (lo, hi, max_chars) in ow.LIMITS.items():
        ok = " ".join((word * 40)[: (lo + hi) // 2 if not max_chars else 22])
        res = run(kind, llm=Stub(reply(ok)), previous={"subject": "S", "body": "different earlier body entirely", "sentAt": ""})
        if res["source"] != "template":
            core_words = ow.word_count(res["body"])
            assert core_words <= hi + 12
            if max_chars:
                assert len(res["body"]) <= max_chars
        too_long = " ".join((word * 60)[: hi + 30])
        res = run(kind, llm=Stub(reply(too_long), reply(too_long)), previous={"subject": "S", "body": "x", "sentAt": ""})
        assert res["source"] == "template", kind
    # a 300+ character note fails even with few words
    long_note = "React " + "TypeScript " * 25 + "checkout " * 18
    assert run("linkedin_note", llm=Stub(reply(long_note), reply(long_note)))["source"] == "template"


def test_no_hardcoded_identity_in_writer_or_prompt():
    import json
    forbidden = ["5Bix", "DICOM", "KYC"]
    profile_path = os.path.join(ROOT, "profile_config.json")
    if os.path.exists(profile_path):
        with open(profile_path, encoding="utf-8") as f:
            pc = json.load(f)
        for key in ("name", "email", "phone"):
            val = (pc.get(key) or "").strip()
            for part in val.replace("+", " ").split():
                if len(part) >= 5:
                    forbidden.append(part)
    with open(os.path.join(ROOT, "outreach_writer.py"), encoding="utf-8") as f:
        src = f.read()
    for token in forbidden:
        assert token not in src, token
    llm = Stub(reply(GOOD_EMAIL))
    run(llm=llm)
    full_prompt = " ".join(m["content"] for m in llm.calls[0][0])
    for token in forbidden:
        assert token not in full_prompt, token
    with open(os.path.join(ROOT, "dashboard", "src", "app", "lib", "defaultPrompt.ts"), encoding="utf-8") as f:
        ts = f.read()
    for token in forbidden:
        assert token not in ts, token
    import groq_client
    email = groq_client.generate_outreach_email("", "Dev", "Acme", "", company_detail="", profile_config={}, allow_research=False)
    for token in forbidden:
        assert token not in email["body"] and token not in email["subject"], token


def test_custom_config_overrides():
    custom_cfg = {
        "archetypes": {"enabled": ["direct"], "preference": "direct"},
        "opener": {"preference": "achievement"},
        "signature": {
            "signoff": "Warm regards,",
            "includePhone": False,
            "includeLinkedin": True,
            "includeGithub": False,
            "customLinks": [{"label": "Portfolio", "url": "https://example.com/me"}]
        },
        "limits": {
            "email": {"minWords": 20, "maxWords": 300}
        },
        "bannedPhrases": ["custom_forbidden_word"]
    }
    llm = Stub(reply(GOOD_EMAIL))
    res = run(llm=llm, config=custom_cfg)
    assert res["source"] == "ai"
    assert res["archetype"] == "direct"
    assert "Warm regards," in res["body"]
    assert "+1 555 0100" not in res["body"]
    assert "https://linkedin.com/in/test" in res["body"]
    assert "Portfolio: https://example.com/me" in res["body"]


def test_checker_rejects_weak_and_generic_subjects():
    corpus = "\n".join([RESUME, JOB["title"], JOB["company"], JOB["description"]])
    weak_subjects = [
        "Frontend Engineer",
        "Application for Frontend Engineer",
        "Applying to Acme",
        "Interested in Frontend Engineer",
        "My Resume",
        "Frontend Engineer [Acme]",
        "Great React Engineer!",
        "Frontend Engineer — $900k impact",
    ]
    for subj in weak_subjects:
        problems = ow.check_message("email", GOOD_EMAIL, subj, "Hi there,", "Hi there,\n\n" + GOOD_EMAIL, corpus, job=JOB)
        assert problems, f"expected subject to fail: {subj}"

    # Rejects exact repeat of current_subject when generating a new variant
    repeat_problems = ow.check_message(
        "email", GOOD_EMAIL, "Checkout performance at Acme", "Hi there,",
        "Hi there,\n\n" + GOOD_EMAIL, corpus, job=JOB, current_subject="Checkout performance at Acme"
    )
    assert any("repeats" in p for p in repeat_problems)


def test_fallback_subjects_use_verified_skills_and_company():
    cands = ow.build_subject_candidates(JOB, CAND)
    assert len(cands) >= 3
    subjects = [c["subject"] for c in cands]
    assert all(s.lower() != JOB["title"].lower() for s in subjects)
    assert any("React" in s and "Acme" in s for s in subjects)
    filtered = ow.build_subject_candidates(JOB, CAND, current_subject=subjects[0])
    assert all(c["subject"].lower() != subjects[0].lower() for c in filtered)


def test_write_subject_options_ai_repair_and_fallback():
    good_batch = json.dumps({
        "subjects": [
            {"angle": "Proof", "subject": "Cut checkout load 6s to 2s — Frontend Engineer"},
            {"angle": "Stack fit", "subject": "Frontend Engineer (React / TypeScript) @ Acme"},
            {"angle": "Company hook", "subject": "Acme checkout speed — Northwind React lead"},
            {"angle": "Direct", "subject": "Frontend Engineer at Acme — Test Person"},
        ]
    })
    res = ow.write_subject_options(JOB, CAND, llm=Stub(good_batch), config={})
    assert res["source"] == "ai"
    assert len(res["subjects"]) == 4
    assert res["subject"] == res["subjects"][0]["subject"]

    # Weak first batch triggers repair pass; fallback fills if LLM errors
    weak_batch = json.dumps({"subjects": [{"angle": "Weak", "subject": "Frontend Engineer"}]})
    repaired = ow.write_subject_options(JOB, CAND, llm=Stub(weak_batch, good_batch), config={})
    assert repaired["source"] == "repaired" and len(repaired["subjects"]) == 4

    fb = ow.write_subject_options(JOB, CAND, llm=Stub(RuntimeError("offline")), config={})
    assert fb["source"] == "template" and len(fb["subjects"]) >= 3


if __name__ == "__main__":
    failed = 0
    for name, fn in sorted(globals().items()):
        if name.startswith("test_") and callable(fn):
            try:
                fn()
                print(f"ok   {name}")
            except Exception as e:
                failed += 1
                import traceback
                traceback.print_exc()
                print(f"FAIL {name}: {e}")
    sys.exit(1 if failed else 0)
