"""
AI outreach-message writer.

write_message() writes one outreach message (cold email, follow-up, LinkedIn note, InMail or WhatsApp) for a
specific job from the candidate's own resume profile. One LLM call picks the job's strongest requirement and
the candidate achievement that matches it; a deterministic checker then rejects clichés, invented facts,
wrong lengths and near-duplicates. A failed check gets one repair call, then falls back to the saved
template (source = "template"). Every result carries `source` ("ai" | "repaired" | "template") so the
automation queue can count AI-written emails.

No candidate identity lives in this file: everything comes from the `candidate` argument.

CLI (used by the dashboard through runPythonJson):
    python outreach_writer.py --kind email --user-id <id> --job-file job.json
job.json: {title, company, description, research?, recruiter?: {name, title}, previous?: {subject, body, sentAt},
           recentDrafts?: [str], currentDraft?: str}
"""
import argparse
import json
import random
import re
import sys

KINDS = ("email", "followup", "linkedin_note", "inmail", "whatsapp", "reply")
ALL_CLI_KINDS = KINDS + ("subjects",)

SUBJECT_BANNED_EXACT = {
    "unknown", "unknown role", "application", "job application", "applying", "resume", "cv",
    "inquiry", "job inquiry", "hello", "hi", "following up", "follow up", "opportunity",
    "job opportunity", "open position", "regarding position", "position", "role",
}

SUBJECT_WEAK_PREFIXES = (
    r"^application\s+(?:for|to)\b",
    r"^applying\s+(?:for|to)\b",
    r"^interested\s+in\b",
    r"^regarding\s+(?:the\s+)?(?:role|position|opening|job)\b",
    r"^inquiry\s+(?:about|for|regarding)\b",
    r"^(?:my\s+)?(?:resume|cv)\b",
)

SUBJECT_TECH_KEYWORDS = [
    ("Next.js", r"\bnext\.?js\b"),
    ("React Native", r"\breact\s+native\b"),
    ("React", r"\breact(?:\.js)?\b"),
    ("TypeScript", r"\btypescript\b"),
    ("JavaScript", r"\bjavascript\b"),
    ("Node.js", r"\bnode\.?js\b"),
    ("Python", r"\bpython\b"),
    ("FastAPI", r"\bfastapi\b"),
    ("Django", r"\bdjango\b"),
    ("PostgreSQL", r"\bpostgres(?:ql)?\b"),
    ("MongoDB", r"\bmongodb\b"),
    ("Redis", r"\bredis\b"),
    ("GraphQL", r"\bgraphql\b"),
    ("Docker", r"\bdocker\b"),
    ("Kubernetes", r"\bkubernetes\b|\bk8s\b"),
    ("AWS", r"\baws\b"),
    ("Go", r"\bgolang\b|\bGo\b"),
    ("Java", r"\bjava\b"),
    ("Spring Boot", r"\bspring\s+boot\b"),
    ("RAG", r"\brag\b"),
    ("LLM", r"\bllms?\b"),
    ("Tailwind", r"\btailwind(?:\s*css)?\b"),
    ("REST APIs", r"\brest(?:ful)?\s+apis?\b"),
    ("Microservices", r"\bmicroservices\b"),
]

WRITER_MODEL = "openai/gpt-oss-120b"
REPAIR_MODEL = "openai/gpt-oss-20b"
TEMPERATURE = 0.8
MAX_TOKENS = 1600
LLM_TIMEOUT = 60
DUPLICATE_JACCARD = 0.6

# (min_words, max_words, max_chars) of the core text, i.e. without greeting and sign-off
LIMITS = {
    "email": (70, 160, None),
    "followup": (25, 80, None),
    "linkedin_note": (12, 70, 300),   # 300 chars apply to the whole note including the greeting
    "inmail": (50, 120, None),
    "whatsapp": (20, 60, None),
    "reply": (15, 120, None),
}

BANNED_PATTERNS = [
    r"hope (this|you).{0,40}(finds?|well)",
    r"reaching out",
    r"reach out",
    r"i am writing to",
    r"i'm writing to",
    r"passionate",
    r"synerg",
    r"esteemed",
    r"kindly",
    r"to whom it may concern",
    r"i would love the opportunity",
    r"i'd love the opportunity",
    r"career opportunities",
    r"dynamic team",
    r"fast-paced",
    r"team player",
    r"results-driven",
    r"leverage my",
    r"valuable asset",
    r"thank you for your time and consideration",
    r"looking forward to hearing from you",
    r"\bdelve\b",
    r"\bthrilled\b",
    r"\bexcited to\b",
]

# name -> instruction, per kind
ARCHETYPES = {
    "email": {
        "direct": "Direct: about 60-80 words. Two plain sentences on why you fit the role (hook pair), then one small ask.",
        "story_led": "Story-led: open with the one achievement from the hook pair as a two-sentence mini story, then tie it to the role.",
        "question_led": "Question-led: open with one specific question about a problem the role/team is solving (from the job description or research), then answer it with the hook pair.",
        "results_first": "Results-first: open with the concrete result from the hook pair, then say which requirement it answers and ask for a short conversation.",
    },
    "followup": {
        "new_angle": "Bring one NEW relevant point not used in the previous message (a different achievement or requirement) and ask if it is useful.",
        "short_nudge": "Very short nudge: two sentences. Refer to the earlier note in a few words and restate the single strongest reason in fresh words.",
        "question_followup": "Ask one specific question about the role or team that shows you read the job description, referencing the earlier note briefly.",
        "easy_out": "Make it easy: mention the earlier note, offer to send anything useful, and say it is fine if the timing is off.",
    },
    "linkedin_note": {
        "direct": "One sentence on the application and one on the best-fit achievement.",
        "curious": "Open with a short specific curiosity about the team's work, then one line of relevant proof.",
        "results_first": "Open with the concrete result, then name the role.",
    },
    "inmail": {
        "direct": "Direct: role, best-fit achievement, one ask.",
        "story_led": "Story-led: open with the achievement in one or two sentences, connect it to the role.",
        "question_led": "Question-led: open with a specific question about the team's problem, answer with the hook pair.",
        "results_first": "Results-first: lead with the result, then the role, then one ask.",
    },
    "whatsapp": {
        "casual_direct": "Casual and direct, like a message to a busy person: who you are, the role, one proof point.",
        "results_first": "Open with the concrete result in one line, then the role.",
        "question_led": "Open with a quick specific question about the role, then one proof point.",
    },
    "reply": {
        "answer_first": "Answer what they asked or said first, plainly, then one helpful next step.",
        "next_step": "Thank them in a few words, then propose one concrete next step (a call slot, a document, an answer).",
    },
}

OPENER_STYLES = {
    "company_work": "Open with something specific about the company's product or work (only from the job description or research).",
    "requirement": "Open with one concrete requirement from the job description and what you did about it.",
    "achievement": "Open with the achievement itself.",
    "intent": "Open by stating plainly which role you applied for or are interested in.",
    "question": "Open with a short, specific question.",
}

KIND_RULES = {
    "email": "Cold email to a recruiter/hiring manager. Core text 70-160 words (target the archetype's length). End with one specific low-pressure ask. Mention the resume is attached only if natural.",
    "followup": "Follow-up email, at most 80 words. Different angle from the previous message, referencing it in a few words. No copy-pasted sentences. Not guilt-tripping.",
    "linkedin_note": "LinkedIn connection note. HARD LIMIT: the whole note including greeting must be at most 300 characters. No links.",
    "inmail": "LinkedIn InMail / direct message, at most 120 words, with a short subject.",
    "whatsapp": "WhatsApp message, at most 60 words, conversational, no subject. Light formatting only.",
    "reply": "Reply in an ongoing email thread to the person's latest message (THEIR REPLY). At most 120 words. Respond to what they actually wrote; never ignore a question. If they declined, accept politely in one or two sentences. Do not repeat the original pitch. "
             "NEVER state facts that are not in the CANDIDATE PROFILE: notice period, salary, current CTC, joining date, "
             "availability or time slots, location preference, visa status. Where the answer needs one, write a short "
             "placeholder in square brackets, e.g. [notice period] or [two time slots], for the candidate to fill in.",
}

NON_NAMES = {
    "hr", "team", "recruiter", "recruitment", "hiring", "talent", "manager", "admin", "info", "careers", "career",
    "jobs", "job", "contact", "support", "hello", "mail", "office", "sales", "staff", "people", "human", "resources",
    "acquisition", "unknown", "there", "sir", "madam", "mr", "mrs", "ms", "dr", "noreply", "no-reply", "apply",
    "applications", "work", "cto", "ceo", "founder", "head", "lead", "director", "company", "linkedin",
}

PROPER_NOUN_WHITELIST = {
    "i", "i'm", "i've", "i'd", "i'll", "hi", "hello", "hey", "thanks", "thank", "best", "regards", "cheers",
    "sincerely", "linkedin", "whatsapp", "cv", "resume", "ps", "monday", "tuesday", "wednesday", "thursday",
    "friday", "saturday", "sunday", "english", "hindi", "ok", "also", "since", "if", "would", "could", "happy",
    "glad", "quick", "api", "apis", "ui", "ux", "ci", "cd", "sql", "html", "css", "http", "rest", "sdk", "cto", "ceo",
    "hr", "ai", "ml", "qa", "saas", "b2b", "b2c", "seo", "kpi", "ios", "pdf", "json", "oop", "just", "meanwhile", "given", "your", "my", "the", "a", "an", "is", "are", "was", "were",
}

SIGNATURE_KINDS = {"email": "full", "followup": "full", "inmail": "name", "whatsapp": "name", "linkedin_note": "none",
                   "reply": "full"}


# --- small helpers --------------------------------------------------------------------------------------

def _s(value):
    return value.strip() if isinstance(value, str) else ""


def _words(text):
    return re.findall(r"[A-Za-z0-9'’&+#.-]+", text or "")


def word_count(text):
    return len(re.findall(r"\b[\w'’+#&-]+\b", text or ""))


def first_name(full_name, company=""):
    """Recruiter first name when it looks like a real given name, else ''."""
    parts = _s(full_name).split()
    if not parts:
        return ""
    # Same rule as hr_finder: a stored name like "Business" (from "WhatsApp Business API") is not a person
    try:
        from hr_finder.extract import is_plausible_person_name
        if not is_plausible_person_name(_s(full_name).title(), company):  # "priya sharma" is fine
            return ""
    except ImportError:
        pass
    cand = parts[0].strip(".,;:()")
    if not re.fullmatch(r"[A-Za-z][A-Za-z'\-]{1,19}", cand):
        return ""
    low = cand.lower()
    if low in NON_NAMES or "@" in full_name.split()[0]:
        return ""
    if cand.isupper() and len(cand) > 1:
        return ""
    if not re.search(r"[aeiouyAEIOUY]", cand):   # "Hr", "Ctr" etc.
        return ""
    return cand[0].upper() + cand[1:]


def company_ok(company):
    c = _s(company)
    return bool(c) and c.lower() not in ("unknown", "unknown company", "target company", "company", "n/a")


def pick_greeting(recruiter, company, rng):
    first = first_name((recruiter or {}).get("name", ""), company)
    if first:
        return rng.choice([f"Hi {first},", f"Hello {first},", f"Hi {first} -"][:2]), first
    if company_ok(company):
        return rng.choice([f"Hi {company} team,", f"Hello {company} team,", f"Hi there,"]), ""
    return rng.choice(["Hi there,", "Hello,"]), ""


def tokens_set(text):
    return set(re.findall(r"[a-z0-9]+", (text or "").lower()))


def jaccard(a, b):
    ta, tb = tokens_set(a), tokens_set(b)
    if not ta or not tb:
        return 0.0
    return len(ta & tb) / len(ta | tb)


def _numbers(text):
    text = re.sub(r"\b\d+\s*-?\s*min(?:ute)?s?\b", " ", text or "", flags=re.I)   # "15-minute call" is a suggestion, not a fact
    return {n.replace(",", "").rstrip(".") for n in re.findall(r"\d[\d,]*(?:\.\d+)?", text)}


def _corpus_words(text):
    out = set()
    for w in re.findall(r"[A-Za-z0-9][A-Za-z0-9&+#.\-']*", text or ""):
        w = re.sub(r"(?:'s|’s)$", "", w).strip(".-'").lower()
        if w:
            out.add(w)
            out.update(re.findall(r"[a-z0-9]+", w))
    return out


# --- deterministic checker -----------------------------------------------------------------------------

def _subject_problems(kind, subject, job=None, corpus="", current_subject="", banned_patterns=None):
    """Validate subject specificity, length, grounding, and anti-cliche rules."""
    problems = []
    if kind in ("whatsapp", "linkedin_note"):
        return problems
    subj = _norm(_s(subject)).strip('"')
    if not subj:
        return ["missing subject"]
    if len(subj) > 100:
        problems.append("subject too long")
    if "!" in subj or re.search(r"[\[\]{}]", subj):
        problems.append("subject contains exclamation mark or unfilled brackets")

    patterns = banned_patterns if banned_patterns is not None else BANNED_PATTERNS
    for pat in patterns:
        m = re.search(pat, subj, flags=re.I)
        if m:
            problems.append(f"subject banned phrase: '{m.group(0).strip()}'")

    low = re.sub(r"\s+", " ", subj.lower()).strip(" .:-—|")
    if low in SUBJECT_BANNED_EXACT:
        problems.append("subject is too generic")
    for pat in SUBJECT_WEAK_PREFIXES:
        if re.search(pat, low, flags=re.I):
            problems.append("subject uses weak generic application phrasing")
            break

    title = _s((job or {}).get("title"))
    if kind not in ("followup", "reply") and title:
        title_norm = re.sub(r"\s+", " ", title.lower()).strip(" .:-—|")
        if low == title_norm:
            problems.append("subject is only the bare job title; add a specific hook, stack match, or outcome")

    if current_subject:
        cur_low = re.sub(r"\s+", " ", _norm(current_subject).lower()).strip(" .:-—|\"")
        if cur_low and (low == cur_low or jaccard(subj, current_subject) >= 0.85):
            problems.append("subject repeats the current subject")

    if corpus:
        known_numbers = _numbers(corpus)
        for n in sorted(_numbers(subj) - known_numbers):
            problems.append(f"subject number not in resume/job/research: {n}")

    return problems


def check_message(kind, core, subject, greeting, full_body, corpus, recent_drafts=None, limits=None, banned_patterns=None, job=None, current_subject=""):
    """Return a list of human-readable failure reasons (empty list = pass). No LLM involved."""
    problems = []
    text = core or ""
    both = f"{subject or ''}\n{text}"

    patterns = banned_patterns if banned_patterns is not None else BANNED_PATTERNS
    for pat in patterns:
        m = re.search(pat, both, flags=re.I)
        if m:
            problems.append(f"banned phrase: '{m.group(0).strip()}'")
    if both.count("—") > 1:
        problems.append("too many em dashes (use at most one)")

    lo, hi, max_chars = (limits or LIMITS)[kind]
    wc = word_count(text)
    if wc < lo:
        problems.append(f"too short: {wc} words (min {lo})")
    if wc > hi:
        problems.append(f"too long: {wc} words (max {hi})")
    if max_chars and len(full_body) > max_chars:
        problems.append(f"too long: {len(full_body)} characters (max {max_chars})")
    problems.extend(_subject_problems(kind, subject, job=job, corpus=corpus, current_subject=current_subject, banned_patterns=patterns))

    # every number must exist in the candidate profile / job / research
    known_numbers = _numbers(corpus)
    for n in sorted(_numbers(text) - known_numbers):
        problems.append(f"number not in resume/job/research: {n}")

    # capitalised names mid-sentence (employers, products, projects) must exist in the sources
    known_words = _corpus_words(corpus)
    seen = set()
    for sentence in re.split(r"[.!?\n]+", text):
        ws = _words(sentence)
        for w in ws[1:]:
            bare = re.sub(r"(?:'s|’s)$", "", w).strip(".-'&")
            low = bare.lower()
            if not bare or low in seen or not bare[0].isupper() or low in PROPER_NOUN_WHITELIST:
                continue
            if len(bare) <= 2:
                continue
            if low in known_words or any(part in known_words for part in re.findall(r"[a-z0-9]+", low)):
                continue
            seen.add(low)
            problems.append(f"name not in resume/job/research: {bare}")

    # the greeting is computed in code; the model must not address a different person
    if re.search(r"^\s*(hi|hello|hey|dear)\b", text, flags=re.I):
        problems.append("message text repeats a greeting")

    # near-duplicates of drafts the user already has
    for other in recent_drafts or []:
        if _s(other) and jaccard(text, other) > DUPLICATE_JACCARD:
            problems.append(f"near-duplicate of an existing draft (similarity {jaccard(text, other):.2f})")
            break
    return problems


# --- prompt --------------------------------------------------------------------------------------------

STYLE_GUIDE = (
    "STYLE: write like a sharp, busy human, not a template. Plain words, short sentences, concrete nouns. "
    "Say what you did and what changed, with real numbers only when they exist in the candidate profile. "
    "One idea per message, one clear ask. No flattery, no filler, no exclamation marks, at most one em dash. "
    "Never use: 'I hope this message finds you well', 'I hope you are well', 'reaching out', 'reach out', "
    "'I am writing to', 'passionate', 'synergy', 'esteemed organization', 'kindly', 'to whom it may concern', "
    "'I would love the opportunity', 'excited to', 'thrilled', 'dynamic team', 'fast-paced', 'team player', "
    "'leverage', 'delve', 'career opportunities'."
)

TRUTH_RULES = (
    "TRUTH: use ONLY facts present in CANDIDATE PROFILE, JOB, RESEARCH or PREVIOUS MESSAGE. Never invent or "
    "round numbers, employers, projects, technologies, degrees or results. Do not claim you used a technology "
    "unless the profile says so. If the profile has no fitting achievement, speak honestly about the closest "
    "real experience."
)


SUBJECT_GUIDE = (
    "SUBJECT CRAFT: write a specific, high-open cold outreach subject line (4-9 words, 22-68 characters). "
    "Pick ONE strong angle grounded in CANDIDATE PROFILE / JOB / RESEARCH: "
    "(a) real metric or work scope + role (e.g. 'Checkout speed 6s->2s — Frontend Engineer'), "
    "(b) role + 1-2 overlapping skills ('Frontend Engineer (React / TypeScript) @ Acme'), or "
    "(c) team/company work hook + role ('Acme checkout performance — Frontend Engineer'). "
    "NEVER output only the bare job title, 'Application for ...', 'Applying for ...', 'Interested in ...', "
    "quotes, brackets, emojis, clickbait, or exclamation marks."
)


def build_messages(kind, job, candidate, recruiter, research, previous, samples, archetype, opener, greeting, rng_note="", limits=None, extra_style="", current_subject=""):
    arche_text = ARCHETYPES[kind][archetype]
    opener_text = OPENER_STYLES[opener]
    lo, hi, max_chars = (limits or LIMITS)[kind]
    user_style = f"\nCUSTOM USER STYLE GUIDELINES:\n{extra_style}\n" if extra_style else ""
    subject_note = (
        ""
        if kind in ("whatsapp", "linkedin_note")
        else f'specific 4-9 word subject following SUBJECT CRAFT{f" (must differ from: {current_subject})" if current_subject else ""}'
    )
    system = (
        "You write outreach messages for a job seeker. You are given the job, the candidate's profile built "
        "from their resume, and optional recruiter details, company research and the candidate's own writing samples.\n\n"
        "PROCESS (do this silently, then output JSON):\n"
        "1. Pick the job's top 2-3 requirements from the description.\n"
        "2. For each, find a concrete achievement that literally exists in the CANDIDATE PROFILE.\n"
        "3. Choose the ONE strongest (requirement, achievement) pair as the hook of the message.\n"
        "4. Use the research hook (if given) and the recruiter's role (if given) to make it specific to them.\n\n"
        f"{TRUTH_RULES}\n{STYLE_GUIDE}\n"
        + (f"{SUBJECT_GUIDE}\n" if kind not in ("whatsapp", "linkedin_note") else "")
        + f"{user_style}\n"
        f"KIND: {KIND_RULES[kind]}\n"
        f"ARCHETYPE for this message: {arche_text}\n"
        f"OPENER for this message: {opener_text}\n"
        f"The greeting line '{greeting}' and the sign-off are added automatically: do NOT write a greeting or sign-off, "
        "and do not write the candidate's name or contact details.\n\n"
        'Return ONLY JSON: {"requirements": [..top 2-3 requirements..], "pair": {"requirement": "...", '
        '"achievement": "the achievement in the profile\'s own words"}, '
        f'"subject": "{subject_note}", '
        '"message": "the message text without greeting or sign-off"}'
    )
    parts = [
        f"JOB TITLE: {_s(job.get('title'))}",
        f"COMPANY: {_s(job.get('company'))}",
        f"JOB DESCRIPTION:\n{_s(job.get('description'))[:3500]}",
        f"CANDIDATE PROFILE:\n{_s(candidate.get('resumeContext'))[:6000] or '(no profile available: stay general and make no specific claims)'}",
    ]
    if _s(research):
        parts.append(f"RESEARCH (company hook):\n{_s(research)[:1200]}")
    if recruiter and (_s(recruiter.get("name")) or _s(recruiter.get("title"))):
        parts.append(f"RECRUITER: {_s(recruiter.get('name'))} ({_s(recruiter.get('title'))})")
    if kind == "followup" and previous:
        parts.append(
            "PREVIOUS MESSAGE (already sent; use a DIFFERENT angle, reference it in a few words, do not reuse its sentences):\n"
            f"Subject: {_s(previous.get('subject'))}\n{_s(previous.get('body'))[:1500]}"
            + (f"\nSent: {previous.get('sentAt')}" if previous.get("sentAt") else "")
        )
    if kind == "reply" and previous:
        if _s(previous.get("ourMessage")):
            parts.append(f"OUR EARLIER MESSAGE IN THIS THREAD:\n{_s(previous.get('ourMessage'))[:1500]}")
        parts.append(
            "THEIR REPLY (the message you are answering):\n"
            f"Subject: {_s(previous.get('subject'))}\n{_s(previous.get('body'))[:2500]}"
        )
    if samples:
        joined = "\n\n".join(f"Sample {i + 1}:\n{s[:900]}" for i, s in enumerate(samples))
        parts.append(
            "CANDIDATE WRITING SAMPLES (imitate the tone, rhythm and formality only; never copy phrases, facts or structure):\n"
            + joined
        )
    limit_line = f"LENGTH: message text {lo}-{hi} words" + (f"; whole note incl. greeting <= {max_chars} characters" if max_chars else "")
    parts.append(limit_line)
    if rng_note:
        parts.append(rng_note)
    return [{"role": "system", "content": system}, {"role": "user", "content": "\n\n".join(parts)}]


def _repair_messages(base_messages, previous_json, problems):
    fixes = "\n".join(f"- {p}" for p in problems)
    return base_messages + [
        {"role": "assistant", "content": previous_json},
        {"role": "user", "content": (
            "That draft failed these checks:\n" + fixes +
            "\nRewrite it so every check passes. Keep to facts in the candidate profile. "
            "Return the same JSON shape (requirements, pair, subject, message)."
        )},
    ]


# --- LLM plumbing --------------------------------------------------------------------------------------

def _default_llm(messages, model, **kw):
    import groq_client
    return groq_client.call_ai_chat(
        messages, format_json=True, temperature=kw.get("temperature", TEMPERATURE), timeout=LLM_TIMEOUT,
        model=model, max_tokens=MAX_TOKENS, reasoning_effort="low",
    )


def _parse(raw):
    try:
        import groq_client
        data = groq_client.safe_parse_json(raw)
    except Exception:
        data = None
    if data is None:
        try:
            data = json.loads(raw)
        except Exception:
            m = re.search(r"\{.*\}", raw or "", flags=re.S)
            data = json.loads(m.group(0)) if m else None
    if isinstance(data, list) and data:
        data = data[0]
    if not isinstance(data, dict):
        raise ValueError("model did not return a JSON object")
    return data


def _norm(t):
    for bad, good in (("‑", "-"), ("‐", "-"), (" ", " "), (" ", " "), ("’", "'"),
                      ("“", '"'), ("”", '"')):
        t = t.replace(bad, good)
    return t


def _clean_core(text, greeting_first=""):
    t = _s(text).replace("\r\n", "\n")
    t = _norm(t)
    lines = t.split("\n")
    # drop a greeting / sign-off the model added despite the instruction
    if lines and re.match(r"^\s*(hi|hello|hey|dear)\b[^\n]{0,60}[,:\-]?\s*$", lines[0], flags=re.I):
        lines = lines[1:]
    while lines and re.match(r"^\s*(best|regards|best regards|thanks|thank you|cheers|sincerely|warm regards)[,!.]?\s*$", lines[-1], flags=re.I):
        lines = lines[:-1]
    t = "\n".join(lines).strip()
    return t


def _signature(kind, candidate, sig_cfg=None):
    name = _s(candidate.get("name"))
    mode = SIGNATURE_KINDS[kind]
    if mode == "none":
        return ""
    if mode == "name":
        return name
    sig_cfg = sig_cfg or {}
    signoff = _s(sig_cfg.get("signoff")) or "Best,"
    include_phone = sig_cfg.get("includePhone", True)
    include_linkedin = sig_cfg.get("includeLinkedin", True)
    include_github = sig_cfg.get("includeGithub", True)
    custom_links = [
        f"{_s(l.get('label'))}: {_s(l.get('url'))}" if isinstance(l, dict) and _s(l.get('url')) else _s(str(l))
        for l in (sig_cfg.get("customLinks") or [])
        if _s(str(l))
    ]

    parts = []
    if include_phone and _s(candidate.get("phone")):
        parts.append(_s(candidate.get("phone")))
    if include_linkedin and _s(candidate.get("linkedin")):
        parts.append(_s(candidate.get("linkedin")))
    if include_github and _s(candidate.get("github")):
        parts.append(_s(candidate.get("github")))
    parts.extend([c for c in custom_links if c])

    contact = " | ".join(parts)
    sig = f"{signoff}\n{name}" if name else signoff
    return sig + (f"\n{contact}" if contact else "")


def assemble(kind, greeting, core, candidate, sig_cfg=None):
    sig = _signature(kind, candidate, sig_cfg)
    body = f"{greeting}\n\n{core}" if kind != "linkedin_note" else f"{greeting} {core}"
    if sig:
        body += f"\n\n{sig}"
    return body


def _extract_shared_skills(job, candidate, limit=3):
    job_blob = f"{_s(job.get('title'))}\n{_s(job.get('description'))}"
    resume_blob = _s((candidate or {}).get("resumeContext"))
    shared = []
    jd_only = []
    for label, pat in SUBJECT_TECH_KEYWORDS:
        flags = 0 if label == "Go" else re.I
        if re.search(pat, job_blob, flags=flags):
            if resume_blob and re.search(pat, resume_blob, flags=flags):
                shared.append(label)
            else:
                jd_only.append(label)
    picks = shared or jd_only
    return picks[:limit]


def build_subject_candidates(job, candidate=None, research="", previous=None, current_subject=""):
    """Deterministic, zero-hallucination email subject options grounded in verified job & profile data."""
    job = job or {}
    candidate = candidate or {}
    raw_title = _s(job.get("title"))
    title = raw_title if raw_title and raw_title.lower() not in ("unknown", "unknown role", "role") else "Software Engineer"
    company = _s(job.get("company"))
    has_company = company_ok(company)
    name = _s(candidate.get("name"))
    skills = _extract_shared_skills(job, candidate, limit=3)

    candidates = []
    prev_subj = _s((previous or {}).get("subject"))
    if prev_subj:
        re_subj = prev_subj if prev_subj.lower().startswith("re:") else f"Re: {prev_subj}"
        candidates.append({"angle": "Thread", "subject": re_subj[:88]})

    if len(skills) >= 2:
        stack_pair = f"{skills[0]} / {skills[1]}"
        subj = f"{title} ({stack_pair})" + (f" at {company}" if has_company and len(f"{title} ({stack_pair}) at {company}") <= 68 else "")
        candidates.append({"angle": "Stack fit", "subject": subj})
        if has_company:
            candidates.append({"angle": "Company hook", "subject": f"{company} {title} — {skills[0]} & {skills[1]} work"[:76]})
    elif len(skills) == 1:
        subj = f"{title} ({skills[0]})" + (f" — {company}" if has_company else "")
        candidates.append({"angle": "Stack fit", "subject": subj[:76]})
        if has_company:
            candidates.append({"angle": "Company hook", "subject": f"{skills[0]} {title} for {company}"[:76]})

    if has_company and name:
        candidates.append({"angle": "Direct", "subject": f"{title} @ {company} — {name}"[:76]})
    elif has_company:
        candidates.append({"angle": "Direct", "subject": f"{company} team — {title} fit"[:76]})
    elif name:
        candidates.append({"angle": "Direct", "subject": f"{title} background — {name}"[:76]})

    if has_company:
        candidates.append({"angle": "Question", "subject": f"Quick note on {company} {title} role"[:76]})
    elif skills:
        candidates.append({"angle": "Background", "subject": f"{skills[0]} background for {title}"[:76]})
    else:
        candidates.append({"angle": "Direct", "subject": f"{title} — relevant project background"[:76]})

    cur_low = re.sub(r"\s+", " ", _norm(_s(current_subject)).lower()).strip(" .:-—|\"")
    out = []
    seen = set()
    for item in candidates:
        s = _norm(item["subject"]).strip()
        k = s.lower()
        if not s or k in seen or (cur_low and k == cur_low):
            continue
        seen.add(k)
        out.append({"angle": item["angle"], "subject": s})
    return out[:4] or [{"angle": "Direct", "subject": f"{title} — relevant background"}]


def build_fallback_subject(job, candidate=None, research="", previous=None, current_subject=""):
    """Return the strongest single deterministic fallback subject line."""
    return build_subject_candidates(job, candidate, research=research, previous=previous, current_subject=current_subject)[0]["subject"]


def _subject_for(kind, model_subject, job, previous, candidate=None, research=""):
    if kind in ("followup", "reply"):
        prev = _s((previous or {}).get("subject"))
        if prev:
            return prev if prev.lower().startswith("re:") else f"Re: {prev}"
        return f"Following up: {_s(job.get('title'))}".strip()
    if kind in ("whatsapp", "linkedin_note"):
        return ""
    cleaned = _norm(_s(model_subject)).strip('"')
    return cleaned or build_fallback_subject(job, candidate=candidate, research=research, previous=previous)


# --- template fallback ---------------------------------------------------------------------------------

def template_message(kind, job, candidate, recruiter, research, previous, greeting):
    title, company = _s(job.get("title")) or "the open role", _s(job.get("company"))
    at = f" at {company}" if company_ok(company) else ""
    name = _s(candidate.get("name"))
    if kind == "email":
        try:
            import groq_client
            first = first_name((recruiter or {}).get("name", ""), company)
            res = groq_client.generate_outreach_email(
                _s(candidate.get("resumeContext")), title, company or "your company", _s(job.get("description")),
                company_detail=_s(research) or "", hiring_manager_name=first or None, profile_config=candidate,
                allow_research=False,
            )
            return res["subject"], res["body"]
        except Exception:
            pass
    if kind == "followup":
        subj = _subject_for("followup", "", job, previous)
        core = f"Following up on my note about the {title} role{at}. I am still very interested and happy to share anything that would help you evaluate my profile."
        return subj, assemble(kind, greeting, core, candidate)
    if kind == "reply":
        subj = _subject_for("reply", "", job, previous)
        core = "Thank you for getting back to me. I am happy to share anything that helps, and I can work around your schedule for a short call."
        return subj, assemble(kind, greeting, core, candidate)
    if kind == "linkedin_note":
        core = f"I applied for the {title} role{at} and would like to connect." + (f" - {name}" if name else "")
        return "", assemble(kind, greeting, core, candidate)
    if kind == "inmail":
        core = f"I applied for the {title} role{at}. My background lines up with the requirements and I would be glad to share details."
        return f"{title}{at}", assemble(kind, greeting, core, candidate)
    if kind == "whatsapp":
        core = f"I applied for the {title} role{at}. Happy to send my resume and answer any questions."
        return "", assemble(kind, greeting, core, candidate)
    core = f"I am applying for the {title} role{at}. My background matches the requirements and I can share more detail on request."
    return build_fallback_subject(job, candidate=candidate, research=research, previous=previous), assemble("email", greeting, core, candidate)


# --- public API ----------------------------------------------------------------------------------------

def load_outreach_config(user_id, db=None):
    """Loads user outreach configuration record from jd_outreach_configs collection."""
    if not user_id:
        return {}
    if db is None:
        try:
            from mongo_client import get_db
            db = get_db()
        except Exception:
            db = None
    if db is None:
        return {}
    try:
        from bson import ObjectId
        oid = ObjectId(str(user_id))
        doc = db["jd_outreach_configs"].find_one({"user_id": oid})
        if not doc:
            doc = db["jd_outreach_configs"].find_one({"user_id": str(user_id)})
        return doc or {}
    except Exception as e:
        print(f"Error loading jd_outreach_configs: {e}", file=sys.stderr)
        return {}


def write_subject_options(job, candidate, recruiter=None, research="", previous=None,
                          current_subject="", current_body="", rng=None, llm=None, config=None):
    """Generate 4 varied, grounded cold-email subject lines with deterministic fallbacks."""
    rng = rng or random.Random()
    llm = llm or _default_llm
    job = job or {}
    candidate = candidate or {}

    if config is None:
        user_id = candidate.get("userId") or candidate.get("user_id")
        if user_id:
            config = load_outreach_config(user_id)
    config = config or {}
    cfg_model = config.get("aiModel") or {}
    writer_model = cfg_model.get("model") or WRITER_MODEL
    try:
        call_temp = float(cfg_model.get("temperature", TEMPERATURE))
    except Exception:
        call_temp = TEMPERATURE

    active_banned = list(BANNED_PATTERNS)
    for p in (config.get("bannedPhrases") or []):
        if p and isinstance(p, str) and p.strip():
            cleaned = p.strip()
            active_banned.append(rf"\b{re.escape(cleaned)}\b" if re.match(r"^\w", cleaned) else re.escape(cleaned))

    corpus = "\n".join([
        _s(candidate.get("resumeContext")), _s(job.get("title")), _s(job.get("company")),
        _s(job.get("description")), _s(research), _s((recruiter or {}).get("name")),
        _s((previous or {}).get("subject")), _s(current_body),
    ])

    system = (
        "You craft high-reply email subject lines for a job seeker reaching out to recruiters or hiring managers.\n"
        f"{TRUTH_RULES}\n{SUBJECT_GUIDE}\n\n"
        "Generate 4 distinct subject lines using 4 different angles:\n"
        "1. Proof — concrete metric, system, or scope from CANDIDATE PROFILE paired with the role\n"
        "2. Stack fit — target role + 1-2 overlapping technologies from JD and resume\n"
        "3. Company hook — specific product, problem, or team context + role\n"
        "4. Direct — concise role @ company + 2-3 word differentiator\n\n"
        'Return ONLY JSON: {"subjects": [{"angle": "Proof|Stack fit|Company hook|Direct", "subject": "..."}]}'
    )
    user_parts = [
        f"JOB TITLE: {_s(job.get('title'))}",
        f"COMPANY: {_s(job.get('company'))}",
        f"JOB DESCRIPTION:\n{_s(job.get('description'))[:2500]}",
        f"CANDIDATE PROFILE:\n{_s(candidate.get('resumeContext'))[:3500] or '(no profile available)'}",
    ]
    if _s(research):
        user_parts.append(f"COMPANY RESEARCH:\n{_s(research)[:1000]}")
    if _s(current_subject):
        user_parts.append(f"CURRENT SUBJECT TO IMPROVE / AVOID REPEATING:\n{current_subject}")
    if _s(current_body):
        user_parts.append(f"EMAIL DRAFT CONTEXT:\n{_s(current_body)[:1200]}")

    messages = [{"role": "system", "content": system}, {"role": "user", "content": "\n\n".join(user_parts)}]

    accepted = []
    seen = set()
    problems = []
    source = "template"
    raw = ""

    for attempt in (0, 1):
        try:
            if attempt == 0:
                raw = llm(messages, writer_model, temperature=call_temp)
            else:
                fix_msg = messages + [
                    {"role": "assistant", "content": raw or "{}"},
                    {"role": "user", "content": "Fix these subject issues:\n" + "\n".join(f"- {p}" for p in problems) + '\nReturn ONLY JSON: {"subjects": [{"angle": "...", "subject": "..."}]}'},
                ]
                raw = llm(fix_msg, REPAIR_MODEL, temperature=call_temp)
            data = _parse(raw)
        except Exception:
            break

        raw_items = data.get("subjects") if isinstance(data.get("subjects"), list) else []
        attempt_problems = []
        for entry in raw_items:
            if isinstance(entry, dict):
                angle = _s(entry.get("angle")) or "AI"
                subj = _norm(_s(entry.get("subject"))).strip('"')
            elif isinstance(entry, str):
                angle = "AI"
                subj = _norm(_s(entry)).strip('"')
            else:
                continue
            errs = _subject_problems("email", subj, job=job, corpus=corpus, current_subject=current_subject, banned_patterns=active_banned)
            if errs:
                attempt_problems.extend(errs)
                continue
            key = subj.lower()
            if key not in seen:
                seen.add(key)
                accepted.append({"angle": angle, "subject": subj})
        if accepted:
            source = "ai" if attempt == 0 else "repaired"
            break
        problems = list(dict.fromkeys(attempt_problems)) or ["no valid subject lines returned"]

    fallbacks = build_subject_candidates(job, candidate, research=research, previous=previous, current_subject=current_subject)
    for fb in fallbacks:
        if len(accepted) >= 4:
            break
        key = fb["subject"].lower()
        if key not in seen:
            seen.add(key)
            accepted.append(fb)

    return {
        "subjects": accepted[:4],
        "subject": accepted[0]["subject"] if accepted else "",
        "source": source,
        "checks": problems if source == "template" else [],
    }


def write_message(kind, job, candidate, recruiter=None, research="", previous=None, samples=None,
                  recent_drafts=None, rng=None, llm=None, config=None, current_subject=""):
    """Write one outreach message. See module docstring. `llm(messages, model)` is injectable for tests."""
    if kind not in KINDS:
        raise ValueError(f"kind must be one of {KINDS}")
    rng = rng or random.Random()
    llm = llm or _default_llm
    job = job or {}
    candidate = candidate or {}
    
    # Resolve user configuration if not explicitly provided
    if config is None:
        user_id = candidate.get("userId") or candidate.get("user_id")
        if user_id:
            config = load_outreach_config(user_id)
    config = config or {}

    # 1. Custom or default limits
    active_limits = dict(LIMITS)
    cfg_limits = config.get("limits") or {}
    for k, v in cfg_limits.items():
        if k in active_limits and isinstance(v, dict):
            min_w = v.get("minWords", active_limits[k][0])
            max_w = v.get("maxWords", active_limits[k][1])
            max_c = v.get("maxChars", active_limits[k][2])
            active_limits[k] = (min_w, max_w, max_c)

    # 2. Custom or default banned patterns
    active_banned = list(BANNED_PATTERNS)
    user_banned = config.get("bannedPhrases")
    if user_banned and isinstance(user_banned, list):
        for p in user_banned:
            if p and isinstance(p, str):
                cleaned = p.strip()
                if cleaned and cleaned not in active_banned:
                    pattern = rf"\b{re.escape(cleaned)}\b" if re.match(r"^\w", cleaned) else re.escape(cleaned)
                    active_banned.append(pattern)

    # 3. Archetype selection
    cfg_arch = config.get("archetypes") or {}
    pref_arch = cfg_arch.get("preference")
    enabled_arch = cfg_arch.get("enabled")
    allowed_archetypes = list(ARCHETYPES[kind].keys())
    if enabled_arch and isinstance(enabled_arch, list):
        valid = [a for a in enabled_arch if a in allowed_archetypes]
        if valid:
            allowed_archetypes = valid
    if pref_arch and pref_arch in allowed_archetypes:
        archetype = pref_arch
    else:
        archetype = rng.choice(allowed_archetypes)

    # 4. Opener style selection
    cfg_opener = (config.get("opener") or {}).get("preference", "auto")
    if cfg_opener in OPENER_STYLES:
        opener = cfg_opener
    else:
        opener = rng.choice(list(OPENER_STYLES.keys()))

    # 5. Model & Temperature overrides
    cfg_model = config.get("aiModel") or {}
    writer_model = cfg_model.get("model") or WRITER_MODEL
    try:
        call_temp = float(cfg_model.get("temperature", TEMPERATURE))
    except Exception:
        call_temp = TEMPERATURE

    # 6. Style guidelines & Signature
    extra_style = config.get("styleGuidelines", "")
    sig_cfg = config.get("signature") or {}

    recent = [d for d in (recent_drafts or []) if _s(d)]
    if kind == "followup" and previous and _s(previous.get("body")):
        recent = recent + [previous["body"]]

    greeting, _first = pick_greeting(recruiter, job.get("company"), rng)
    usable_samples = [s.strip() for s in (samples or []) if isinstance(s, str) and len(s.strip()) > 30]
    chosen = rng.sample(usable_samples, min(2, len(usable_samples))) if usable_samples else []

    corpus = "\n".join([
        _s(candidate.get("resumeContext")), _s(job.get("title")), _s(job.get("company")), _s(job.get("description")),
        _s(research), _s((recruiter or {}).get("name")), _s((recruiter or {}).get("title")),
        _s((previous or {}).get("body")), _s((previous or {}).get("subject")), _s((previous or {}).get("ourMessage")),
    ])
    messages = build_messages(kind, job, candidate, recruiter, research, previous, chosen, archetype, opener, greeting,
                              limits=active_limits, extra_style=extra_style, current_subject=current_subject)

    checks = []
    data = None
    raw = ""
    source = "ai"
    result = None
    for attempt in (0, 1):
        try:
            if attempt == 0:
                raw = llm(messages, writer_model, temperature=call_temp)
            else:
                raw = llm(_repair_messages(messages, raw or "{}", checks), REPAIR_MODEL, temperature=call_temp)
            data = _parse(raw)
        except Exception as e:
            checks = [f"llm error: {str(e)[:160]}"]
            break
        core = _clean_core(data.get("message") or data.get("body"), _first)
        subject = _subject_for(kind, data.get("subject"), job, previous, candidate=candidate, research=research)
        body = assemble(kind, greeting, core, candidate, sig_cfg=sig_cfg)
        problems = check_message(kind, core, subject, greeting, body, corpus, recent,
                                 limits=active_limits, banned_patterns=active_banned,
                                 job=job, current_subject=current_subject)
        pair = data.get("pair") if isinstance(data.get("pair"), dict) else {}
        pair = {"requirement": _s(pair.get("requirement")), "achievement": _s(pair.get("achievement"))}
        if _s(candidate.get("resumeContext")) and pair["achievement"]:
            ach = [w for w in re.findall(r"[a-z]{4,}", pair["achievement"].lower())]
            known = tokens_set(candidate.get("resumeContext"))
            if ach and sum(1 for w in ach if w in known) / len(ach) < 0.4:
                problems.append("hook achievement is not grounded in the resume profile")
        if not problems:
            source = "ai" if attempt == 0 else "repaired"
            result = {"subject": subject, "body": body, "archetype": archetype, "pair": pair, "source": source,
                      "checks": ([] if attempt == 0 else ["repaired: " + "; ".join(checks)])}
            break
        checks = problems

    if result is None:
        subject, body = template_message(kind, job, candidate, recruiter, research, previous, greeting)
        result = {"subject": subject, "body": body, "archetype": "template", "pair": {"requirement": "", "achievement": ""},
                  "source": "template", "checks": checks or ["no AI output"]}
    if kind in ("whatsapp", "linkedin_note"):
        result["subject"] = ""
    return result


# --- CLI -----------------------------------------------------------------------------------------------

def load_candidate(user_doc):
    u = user_doc or {}
    return {
        "name": _s(u.get("name")), "email": _s(u.get("email")), "phone": _s(u.get("phone")),
        "linkedin": _s(u.get("linkedin")), "github": _s(u.get("github")),
        "resumeContext": _s(u.get("resumeContext")),
        "userId": str(u.get("_id")) if u.get("_id") else "",
    }


def load_user(user_id, db=None):
    from bson import ObjectId
    if db is None:
        from mongo_client import get_db
        db = get_db()
    if db is None:
        return None
    try:
        oid = ObjectId(str(user_id))
    except Exception:
        oid = user_id
    return db["users"].find_one({"_id": oid})


def main(argv=None):
    if hasattr(sys.stdout, "reconfigure"):
        try:
            sys.stdout.reconfigure(encoding="utf-8")
        except Exception:
            pass
    ap = argparse.ArgumentParser()
    ap.add_argument("--kind", required=True, choices=ALL_CLI_KINDS)
    ap.add_argument("--user-id", required=True)
    ap.add_argument("--job-file", required=True)
    args = ap.parse_args(argv)
    try:
        with open(args.job_file, "r", encoding="utf-8") as f:
            jf = json.load(f)
        user = load_user(args.user_id)
        if not user:
            print(json.dumps({"success": False, "error": "User not found"}))
            return 1
        recent = list(jf.get("recentDrafts") or [])
        if _s(jf.get("currentDraft")):
            recent.append(jf["currentDraft"])
        cfg = load_outreach_config(args.user_id)
        cand = load_candidate(user)
        cand["userId"] = str(args.user_id)
        job_payload = {"title": jf.get("title", ""), "company": jf.get("company", ""), "description": jf.get("description", "")}
        if args.kind == "subjects":
            res = write_subject_options(
                job_payload,
                cand,
                recruiter=jf.get("recruiter"),
                research=jf.get("research", ""),
                previous=jf.get("previous"),
                current_subject=jf.get("currentSubject", ""),
                current_body=jf.get("currentDraft", ""),
                config=cfg,
            )
        else:
            res = write_message(
                args.kind,
                job_payload,
                cand, recruiter=jf.get("recruiter"), research=jf.get("research", ""),
                previous=jf.get("previous"), samples=user.get("writingSamples") or [], recent_drafts=recent,
                config=cfg,
                current_subject=jf.get("currentSubject", ""),
            )
        print(json.dumps({"success": True, **res}))
        return 0
    except Exception as e:
        print(json.dumps({"success": False, "error": str(e)}))
        return 1


if __name__ == "__main__":
    sys.exit(main())
